import crypto from 'node:crypto';
import type { APIGatewayProxyEventV2WithJWTAuthorizer, APIGatewayProxyResultV2 } from 'aws-lambda';
import { DeleteCommand, GetCommand, PutCommand, QueryCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { ddb, getTableName, keys } from '../lib/dynamo.js';
import { getDesignerId, json, parseJsonBody } from '../lib/http.js';

export async function handler(event: APIGatewayProxyEventV2WithJWTAuthorizer): Promise<APIGatewayProxyResultV2> {
  const ownerId = getDesignerId(event);
  if (!ownerId) return json(401, { error: 'Unauthorized' });

  const table = getTableName();
  const projectId = event.pathParameters?.projectId;
  if (!projectId) return json(400, { error: 'projectId is required' });

  // Strict designer isolation check
  const project = await ddb.send(
    new GetCommand({ TableName: table, Key: keys.project(ownerId, projectId) }),
  );
  if (!project.Item) return json(404, { error: 'Project not found' });

  const method = event.requestContext.http.method;
  const path = event.rawPath;
  const version = String(project.Item.version ?? 'V1');

  // Reject edits if this version is immutably locked
  const assertUnlocked = async () => {
    const lock = await ddb.send(
      new GetCommand({ TableName: table, Key: keys.approvalLock(projectId, version) }),
    );
    return !lock.Item;
  };

  if (path.endsWith('/pins') && method === 'GET') {
    const res = await ddb.send(
      new QueryCommand({
        TableName: table,
        KeyConditionExpression: 'PK = :pk AND begins_with(SK, :prefix)',
        ExpressionAttributeValues: { ':pk': `PROJECT#${projectId}`, ':prefix': 'PIN#' },
      }),
    );
    return json(200, { pins: res.Items ?? [] });
  }

  if (path.endsWith('/pins') && method === 'POST') {
    if (!(await assertUnlocked())) return json(409, { error: 'Version is locked and approved' });
    const body = parseJsonBody<{ artboardId?: string; x?: number; y?: number; text?: string; author?: string }>(event.body);
    if (!body?.artboardId || typeof body.x !== 'number' || typeof body.y !== 'number') {
      return json(400, { error: 'artboardId, x, and y are required' });
    }
    const pinId = `pin-${crypto.randomBytes(6).toString('hex')}`;
    const item = {
      id: pinId,
      artboardId: body.artboardId,
      x: Math.max(0, Math.min(100, body.x)),
      y: Math.max(0, Math.min(100, body.y)),
      status: 'open',
      author: body.author ?? 'Designer',
      text: body.text?.trim() ?? '',
      version,
      timestamp: new Date().toISOString(),
    };
    await ddb.send(new PutCommand({ TableName: table, Item: { ...keys.pin(projectId, pinId), ...item } }));
    return json(201, { pin: item });
  }

  if (event.pathParameters?.pinId && method === 'PATCH') {
    if (!(await assertUnlocked())) return json(409, { error: 'Version is locked and approved' });
    const body = parseJsonBody<{ status?: string }>(event.body);
    const res = await ddb.send(
      new UpdateCommand({
        TableName: table,
        Key: keys.pin(projectId, event.pathParameters.pinId),
        UpdateExpression: 'SET #status = :s',
        ExpressionAttributeNames: { '#status': 'status' },
        ExpressionAttributeValues: { ':s': body?.status === 'resolved' ? 'resolved' : 'open' },
        ReturnValues: 'ALL_NEW',
      }),
    );
    return json(200, { pin: res.Attributes });
  }

  if (event.pathParameters?.pinId && method === 'DELETE') {
    if (!(await assertUnlocked())) return json(409, { error: 'Version is locked and approved' });
    await ddb.send(
      new DeleteCommand({
        TableName: table,
        Key: keys.pin(projectId, event.pathParameters.pinId),
      }),
    );
    return json(204, {});
  }

  if (path.endsWith('/comments') && method === 'GET') {
    const res = await ddb.send(
      new QueryCommand({
        TableName: table,
        KeyConditionExpression: 'PK = :pk AND begins_with(SK, :prefix)',
        ExpressionAttributeValues: { ':pk': `PROJECT#${projectId}`, ':prefix': 'COMMENT#' },
      }),
    );
    return json(200, { comments: res.Items ?? [] });
  }

  if (path.endsWith('/comments') && method === 'POST') {
    if (!(await assertUnlocked())) return json(409, { error: 'Version is locked and approved' });
    const body = parseJsonBody<{
      artboardId?: string;
      text?: string;
      tag?: string;
      author?: string;
      type?: 'text' | 'audio';
      duration?: string;
      audioDataUrl?: string;
    }>(event.body);
    const isAudio = body?.type === 'audio' && Boolean(body.audioDataUrl);
    if (!body?.artboardId || (!isAudio && !body.text?.trim())) {
      return json(400, { error: 'artboardId and text or audio are required' });
    }
    if (isAudio && body.audioDataUrl && body.audioDataUrl.length > 260_000) {
      return json(400, { error: 'Audio clip is too large to save inline. Try a shorter note.' });
    }
    const commentId = `c-${crypto.randomBytes(6).toString('hex')}`;
    const item = {
      id: commentId,
      artboardId: body.artboardId,
      type: isAudio ? 'audio' : 'text',
      text: body.text?.trim() || (isAudio ? 'Deck intro audio' : ''),
      tag: body.tag ?? 'note',
      duration: isAudio ? body.duration : undefined,
      audioDataUrl: isAudio ? body.audioDataUrl : undefined,
      author: body.author ?? 'Designer',
      timestamp: new Date().toISOString(),
    };
    await ddb.send(new PutCommand({ TableName: table, Item: { ...keys.comment(projectId, commentId), ...item } }));
    return json(201, { comment: item });
  }

  if (event.pathParameters?.commentId && method === 'DELETE') {
    if (!(await assertUnlocked())) return json(409, { error: 'Version is locked and approved' });
    await ddb.send(new DeleteCommand({ TableName: table, Key: keys.comment(projectId, event.pathParameters.commentId) }));
    return json(204, {});
  }

  return json(405, { error: 'Method not allowed' });
}
