import crypto from 'node:crypto';
import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { GetCommand, PutCommand, QueryCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { ddb, getTableName, keys } from '../lib/dynamo.js';
import { generateShareToken, sha256Hex } from '../lib/crypto.js';
import { json, parseJsonBody } from '../lib/http.js';

const s3 = new S3Client({});

// Handles:
// 1. Designer creating a hashed magic link (POST /projects/{projectId}/share-links — JWT protected)
// 2. Designer revoking a share link (DELETE /projects/{projectId}/share-links/{linkId} — JWT protected)
// 3. Guest reading/commenting/pinning via magic link (GET/POST /guest/{token}... — SHA-256 hash validated)
export async function handler(event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
  const table = getTableName();
  const method = event.requestContext.http.method;
  const projectIdParam = event.pathParameters?.projectId;
  const linkIdParam = event.pathParameters?.linkId;
  const token = event.pathParameters?.token;

  // Designer creates a hashed, expiring magic link
  if (projectIdParam && method === 'POST') {
    const rawToken = generateShareToken();
    const tokenHash = sha256Hex(rawToken);
    const linkId = tokenHash.slice(0, 16);
    const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();

    await ddb.send(
      new PutCommand({
        TableName: table,
        Item: {
          ...keys.shareLinkHash(tokenHash),
          linkId,
          projectId: projectIdParam,
          revoked: false,
          expiresAt,
          createdAt: new Date().toISOString(),
        },
      }),
    );

    return json(201, { token: rawToken, linkId, expiresAt });
  }

  // Designer revokes a magic link by token hash
  if (projectIdParam && linkIdParam && method === 'DELETE') {
    await ddb.send(
      new UpdateCommand({
        TableName: table,
        Key: keys.shareLinkHash(linkIdParam),
        UpdateExpression: 'SET revoked = :r',
        ExpressionAttributeValues: { ':r': true },
      }),
    );
    return json(204, {});
  }

  // Guest validates token
  if (!token) return json(401, { error: 'Missing share token' });
  const linkRes = await ddb.send(
    new GetCommand({ TableName: table, Key: keys.shareLinkHash(sha256Hex(token)) }),
  );
  const link = linkRes.Item;
  if (!link || link.revoked || new Date(String(link.expiresAt)).getTime() < Date.now()) {
    return json(403, { error: 'This review link is invalid or expired.' });
  }

  const projectId = String(link.projectId);

  if (method === 'GET') {
    const [metaRes, pinsRes, commentsRes, layersRes] = await Promise.all([
      ddb.send(new GetCommand({ TableName: table, Key: keys.projectMeta(projectId) })),
      ddb.send(
        new QueryCommand({
          TableName: table,
          KeyConditionExpression: 'PK = :pk AND begins_with(SK, :prefix)',
          ExpressionAttributeValues: { ':pk': `PROJECT#${projectId}`, ':prefix': 'PIN#' },
        }),
      ),
      ddb.send(
        new QueryCommand({
          TableName: table,
          KeyConditionExpression: 'PK = :pk AND begins_with(SK, :prefix)',
          ExpressionAttributeValues: { ':pk': `PROJECT#${projectId}`, ':prefix': 'COMMENT#' },
        }),
      ),
      ddb.send(
        new QueryCommand({
          TableName: table,
          KeyConditionExpression: 'PK = :pk AND begins_with(SK, :prefix)',
          ExpressionAttributeValues: { ':pk': `PROJECT#${projectId}`, ':prefix': 'LAYER#' },
        }),
      ),
    ]);

    const bucket = process.env.UPLOADS_BUCKET;
    const rawLayers = ((layersRes.Items ?? []) as Array<Record<string, unknown>>).sort(
      (a, b) => Number(a.order ?? 0) - Number(b.order ?? 0),
    );
    const layers = bucket
      ? await Promise.all(
          rawLayers.map(async (l) => {
            const s3Key = String(l.s3Key ?? '');
            const imageUrl = s3Key
              ? await getSignedUrl(s3, new GetObjectCommand({ Bucket: bucket, Key: s3Key }), { expiresIn: 3600 })
              : '';
            return {
              id: String(l.id ?? ''),
              name: String(l.name ?? 'Frame'),
              pageName: String(l.pageName ?? 'Page'),
              source: l.source === 'upload' ? 'upload' : 'figma',
              sourceUrl: typeof l.sourceUrl === 'string' ? l.sourceUrl : undefined,
              figmaNodeId: typeof l.figmaNodeId === 'string' ? l.figmaNodeId : undefined,
              width: Number(l.width ?? 1440),
              height: Number(l.height ?? 900),
              sha256: String(l.sha256 ?? ''),
              order: Number(l.order ?? 0),
              createdAt: String(l.createdAt ?? ''),
              imageUrl,
            };
          }),
        )
      : [];

    const version = String(metaRes.Item?.version ?? 'V1');
    const lockRes = await ddb.send(
      new GetCommand({ TableName: table, Key: keys.approvalLock(projectId, version) }),
    );

    return json(200, {
      project: metaRes.Item ?? null,
      locked: Boolean(lockRes.Item),
      receipt: lockRes.Item ?? null,
      pins: pinsRes.Items ?? [],
      comments: commentsRes.Items ?? [],
      layers,
    });
  }

  // Block guest mutations on locked versions
  const metaRes = await ddb.send(new GetCommand({ TableName: table, Key: keys.projectMeta(projectId) }));
  const version = String(metaRes.Item?.version ?? 'V1');
  const lockRes = await ddb.send(
    new GetCommand({ TableName: table, Key: keys.approvalLock(projectId, version) }),
  );
  if (lockRes.Item) {
    return json(409, { error: 'This version is approved and locked.' });
  }

  if (method === 'POST' && event.rawPath.endsWith('/comments')) {
    const body = parseJsonBody<{
      artboardId?: string;
      text?: string;
      authorName?: string;
      tag?: string;
      type?: 'text' | 'audio';
      duration?: string;
      audioDataUrl?: string;
    }>(event.body);
    const isAudio = body?.type === 'audio' && Boolean(body.audioDataUrl);
    if (!body?.artboardId || !body.authorName?.trim() || (!isAudio && !body.text?.trim())) {
      return json(400, { error: 'artboardId, authorName, and text or audio are required' });
    }
    if (isAudio && body.audioDataUrl && body.audioDataUrl.length > 260_000) {
      return json(400, { error: 'Audio clip is too large to save inline. Try a shorter note.' });
    }
    const allowedTags = new Set(['note', 'question', 'urgent']);
    const tag = body.tag && allowedTags.has(body.tag) ? body.tag : 'note';
    const commentId = `c-${crypto.randomBytes(6).toString('hex')}`;
    const item = {
      id: commentId,
      artboardId: body.artboardId,
      type: isAudio ? 'audio' : 'text',
      text: body.text?.trim() || (isAudio ? 'Audio note' : ''),
      tag,
      duration: isAudio ? body.duration : undefined,
      audioDataUrl: isAudio ? body.audioDataUrl : undefined,
      author: `${body.authorName.trim()} (Client)`,
      timestamp: new Date().toISOString(),
    };
    await ddb.send(new PutCommand({ TableName: table, Item: { ...keys.comment(projectId, commentId), ...item } }));
    return json(201, { comment: item });
  }

  if (method === 'POST' && event.rawPath.endsWith('/pins')) {
    const body = parseJsonBody<{ artboardId?: string; x?: number; y?: number; text?: string; authorName?: string }>(event.body);
    if (!body?.artboardId || typeof body.x !== 'number' || typeof body.y !== 'number' || !body.authorName?.trim()) {
      return json(400, { error: 'artboardId, x, y, and authorName are required' });
    }
    const pinId = `pin-${crypto.randomBytes(6).toString('hex')}`;
    const item = {
      id: pinId,
      artboardId: body.artboardId,
      x: Math.max(0, Math.min(100, body.x)),
      y: Math.max(0, Math.min(100, body.y)),
      status: 'open',
      author: `${body.authorName.trim()} (Client)`,
      text: body.text?.trim() || 'Client pin feedback',
      version,
      timestamp: new Date().toISOString(),
    };
    await ddb.send(new PutCommand({ TableName: table, Item: { ...keys.pin(projectId, pinId), ...item } }));
    return json(201, { pin: item });
  }

  return json(405, { error: 'Method not allowed' });
}
