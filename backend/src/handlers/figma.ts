import crypto from 'node:crypto';
import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { DeleteCommand, GetCommand, PutCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { GetParametersCommand, SSMClient } from '@aws-sdk/client-ssm';
import { ddb, getTableName, keys } from '../lib/dynamo.js';
import { json, parseJsonBody } from '../lib/http.js';

const ssm = new SSMClient({});
const s3 = new S3Client({});

const FIGMA_API = 'https://api.figma.com/v1';
const FIGMA_OAUTH_AUTHORIZE = 'https://www.figma.com/oauth';
const FIGMA_OAUTH_TOKEN = 'https://api.figma.com/v1/oauth/token';
const MAX_FRAMES_PER_IMPORT = 40;
const IMAGE_BATCH_SIZE = 20;

interface FigmaConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

interface StoredFigmaIntegration {
  PK: string;
  SK: string;
  accessToken: string;
  refreshToken?: string;
  expiresAt?: string;
  accountId?: string;
  accountEmail?: string;
  accountHandle?: string;
  updatedAt: string;
}

interface FigmaNode {
  id: string;
  name: string;
  type: string;
  absoluteBoundingBox?: { x: number; y: number; width: number; height: number };
  children?: FigmaNode[];
}

export interface StoredLayer {
  id: string;
  projectId: string;
  ownerId: string;
  name: string;
  pageName: string;
  source: 'figma' | 'upload';
  sourceUrl?: string;
  figmaFileKey?: string;
  figmaNodeId?: string;
  width: number;
  height: number;
  s3Key: string;
  sha256: string;
  order: number;
  createdAt: string;
}

function getOwnerId(event: APIGatewayProxyEventV2): string | null {
  const ctx = event.requestContext as { authorizer?: { jwt?: { claims?: Record<string, unknown> } } };
  const sub = ctx.authorizer?.jwt?.claims?.sub;
  return typeof sub === 'string' && sub.length > 0 ? sub : null;
}

function sha256Hex(input: string | Buffer): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

function redirect(url: string): APIGatewayProxyResultV2 {
  return {
    statusCode: 302,
    headers: { location: url },
    body: '',
  };
}

async function loadFigmaConfig(): Promise<FigmaConfig | null> {
  try {
    const res = await ssm.send(
      new GetParametersCommand({
        Names: ['/dotted/FIGMA_CLIENT_ID', '/dotted/FIGMA_CLIENT_SECRET', '/dotted/FIGMA_REDIRECT_URI'],
        WithDecryption: true,
      }),
    );
    const map = new Map<string, string>();
    (res.Parameters ?? []).forEach((p) => {
      if (p.Name && p.Value) map.set(p.Name, p.Value.trim());
    });
    const clientId = map.get('/dotted/FIGMA_CLIENT_ID');
    const clientSecret = map.get('/dotted/FIGMA_CLIENT_SECRET');
    const redirectUri = map.get('/dotted/FIGMA_REDIRECT_URI');
    if (!clientId || !clientSecret || !redirectUri) return null;
    return { clientId, clientSecret, redirectUri };
  } catch {
    return null;
  }
}

export function parseFigmaUrl(rawUrl: string): { fileKey: string; nodeId: string | null } | null {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }
  const host = parsed.hostname.toLowerCase();
  if (!host.endsWith('figma.com')) return null;

  // Supports /file/<key>/..., /design/<key>/..., /proto/<key>/..., /board/<key>/...
  const match = parsed.pathname.match(/\/(?:file|design|proto|board)\/([a-zA-Z0-9]+)/);
  if (!match?.[1]) return null;

  const rawNode = parsed.searchParams.get('node-id');
  const nodeId = rawNode ? rawNode.replace('-', ':') : null;
  return { fileKey: match[1], nodeId };
}

async function refreshAccessTokenIfNeeded(
  ownerId: string,
  integration: StoredFigmaIntegration,
  cfg: FigmaConfig,
): Promise<string> {
  if (integration.expiresAt) {
    const expiresMs = Date.parse(integration.expiresAt);
    if (!Number.isNaN(expiresMs) && expiresMs - Date.now() > 60_000) {
      return integration.accessToken;
    }
  }
  if (!integration.refreshToken) return integration.accessToken;

  const res = await fetch(FIGMA_OAUTH_TOKEN, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      refresh_token: integration.refreshToken,
      grant_type: 'refresh_token',
    }),
  });
  if (!res.ok) return integration.accessToken;

  const data = (await res.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
  };
  if (!data.access_token) return integration.accessToken;

  const next: StoredFigmaIntegration = {
    ...integration,
    accessToken: data.access_token,
    refreshToken: data.refresh_token || integration.refreshToken,
    expiresAt: data.expires_in ? new Date(Date.now() + data.expires_in * 1000).toISOString() : integration.expiresAt,
    updatedAt: new Date().toISOString(),
  };
  await ddb.send(new PutCommand({ TableName: getTableName(), Item: next }));
  return next.accessToken;
}

async function signLayer(bucket: string, layer: StoredLayer) {
  const imageUrl = await getSignedUrl(
    s3,
    new GetObjectCommand({ Bucket: bucket, Key: layer.s3Key }),
    { expiresIn: 3600 },
  );
  return {
    id: layer.id,
    name: layer.name,
    pageName: layer.pageName,
    source: layer.source,
    sourceUrl: layer.sourceUrl,
    figmaNodeId: layer.figmaNodeId,
    width: layer.width,
    height: layer.height,
    sha256: layer.sha256,
    order: layer.order,
    createdAt: layer.createdAt,
    imageUrl,
  };
}

function extractFrames(
  documentNode: FigmaNode,
  targetNodeId: string | null,
  importAllPages: boolean,
): Array<{ id: string; name: string; pageName: string; width: number; height: number }> {
  const results: Array<{ id: string; name: string; pageName: string; width: number; height: number }> = [];
  const pages = (documentNode.children ?? []).filter((c) => c.type === 'CANVAS');

  const isExportableFrame = (n: FigmaNode) =>
    n.type === 'FRAME' || n.type === 'COMPONENT' || n.type === 'COMPONENT_SET' || n.type === 'SECTION';

  for (const page of pages) {
    const pageName = page.name || 'Page';
    const children = page.children ?? [];

    for (const child of children) {
      if (!importAllPages && targetNodeId && child.id !== targetNodeId) {
        // Also check inside sections if user linked a nested frame
        if (child.type === 'SECTION' && child.children) {
          const nested = child.children.find((s) => s.id === targetNodeId);
          if (nested) {
            results.push({
              id: nested.id,
              name: nested.name || 'Frame',
              pageName,
              width: Math.max(1, Math.round(nested.absoluteBoundingBox?.width ?? 1440)),
              height: Math.max(1, Math.round(nested.absoluteBoundingBox?.height ?? 900)),
            });
          }
        }
        continue;
      }

      if (isExportableFrame(child)) {
        if (child.type === 'SECTION' && child.children && child.children.length > 0 && importAllPages) {
          for (const nested of child.children) {
            if (isExportableFrame(nested)) {
              results.push({
                id: nested.id,
                name: nested.name || 'Frame',
                pageName: `${pageName} / ${child.name}`,
                width: Math.max(1, Math.round(nested.absoluteBoundingBox?.width ?? 1440)),
                height: Math.max(1, Math.round(nested.absoluteBoundingBox?.height ?? 900)),
              });
            }
          }
        } else {
          results.push({
            id: child.id,
            name: child.name || 'Frame',
            pageName,
            width: Math.max(1, Math.round(child.absoluteBoundingBox?.width ?? 1440)),
            height: Math.max(1, Math.round(child.absoluteBoundingBox?.height ?? 900)),
          });
        }
      }
    }
  }

  return results.slice(0, MAX_FRAMES_PER_IMPORT);
}

export async function handler(event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
  const method = event.requestContext.http.method;
  const rawPath = event.rawPath || event.requestContext.http.path || '';
  const allowedOrigin = (process.env.ALLOWED_ORIGIN || 'http://127.0.0.1:5173').replace(/\/$/, '');
  const bucket = process.env.UPLOADS_BUCKET;
  const tableName = getTableName();

  // ---- 1. Public OAuth Callback: GET /integrations/figma/callback ----
  if (method === 'GET' && rawPath.endsWith('/integrations/figma/callback')) {
    const code = event.queryStringParameters?.code;
    const state = event.queryStringParameters?.state;
    const oauthErr = event.queryStringParameters?.error;

    if (oauthErr || !code || !state) {
      return redirect(`${allowedOrigin}/?figma=error&reason=${encodeURIComponent(oauthErr || 'missing_code')}`);
    }

    const cfg = await loadFigmaConfig();
    if (!cfg) {
      return redirect(`${allowedOrigin}/?figma=error&reason=not_configured`);
    }

    const stateHash = sha256Hex(state);
    const stateRes = await ddb.send(new GetCommand({ TableName: tableName, Key: keys.oauthState(stateHash) }));
    const stateItem = stateRes.Item as { ownerId?: string; expiresAt?: string } | undefined;
    if (!stateItem?.ownerId || !stateItem.expiresAt || Date.parse(stateItem.expiresAt) < Date.now()) {
      return redirect(`${allowedOrigin}/?figma=error&reason=invalid_state`);
    }
    await ddb.send(new DeleteCommand({ TableName: tableName, Key: keys.oauthState(stateHash) }));

    try {
      const tokenRes = await fetch(FIGMA_OAUTH_TOKEN, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: cfg.clientId,
          client_secret: cfg.clientSecret,
          redirect_uri: cfg.redirectUri,
          code,
          grant_type: 'authorization_code',
        }),
      });
      if (!tokenRes.ok) {
        return redirect(`${allowedOrigin}/?figma=error&reason=token_exchange_failed`);
      }
      const tokenData = (await tokenRes.json()) as {
        access_token?: string;
        refresh_token?: string;
        expires_in?: number;
        user_id?: string | number;
      };
      if (!tokenData.access_token) {
        return redirect(`${allowedOrigin}/?figma=error&reason=no_access_token`);
      }

      // Fetch Figma account identity so the user sees which account is linked
      let accountEmail: string | undefined;
      let accountHandle: string | undefined;
      let accountId = tokenData.user_id ? String(tokenData.user_id) : undefined;
      try {
        const meRes = await fetch(`${FIGMA_API}/me`, {
          headers: { authorization: `Bearer ${tokenData.access_token}` },
        });
        if (meRes.ok) {
          const me = (await meRes.json()) as { id?: string; email?: string; handle?: string };
          accountId = me.id || accountId;
          accountEmail = me.email;
          accountHandle = me.handle;
        }
      } catch {
        // Non-fatal
      }

      const item: StoredFigmaIntegration = {
        ...keys.figmaIntegration(stateItem.ownerId),
        accessToken: tokenData.access_token,
        refreshToken: tokenData.refresh_token,
        expiresAt: tokenData.expires_in
          ? new Date(Date.now() + tokenData.expires_in * 1000).toISOString()
          : undefined,
        accountId,
        accountEmail,
        accountHandle,
        updatedAt: new Date().toISOString(),
      };
      await ddb.send(new PutCommand({ TableName: tableName, Item: item }));
      return redirect(`${allowedOrigin}/?view=dashboard&figma=connected`);
    } catch {
      return redirect(`${allowedOrigin}/?figma=error&reason=unexpected`);
    }
  }

  // All remaining routes require a signed-in Cognito designer
  const ownerId = getOwnerId(event);
  if (!ownerId) return json(401, { error: 'Unauthorized' });

  // ---- 2. Connection status: GET /integrations/figma/status ----
  if (method === 'GET' && rawPath.endsWith('/integrations/figma/status')) {
    const [cfg, existing] = await Promise.all([
      loadFigmaConfig(),
      ddb.send(new GetCommand({ TableName: tableName, Key: keys.figmaIntegration(ownerId) })),
    ]);
    const item = existing.Item as StoredFigmaIntegration | undefined;
    return json(200, {
      configured: Boolean(cfg),
      connected: Boolean(item?.accessToken),
      accountEmail: item?.accountEmail ?? null,
      accountHandle: item?.accountHandle ?? null,
      updatedAt: item?.updatedAt ?? null,
    });
  }

  // ---- 3. Start OAuth: POST /integrations/figma/connect ----
  if (method === 'POST' && rawPath.endsWith('/integrations/figma/connect')) {
    const cfg = await loadFigmaConfig();
    if (!cfg) {
      return json(412, {
        error: 'Figma OAuth app is not configured on the server yet.',
        setupRequired: true,
        missingParams: ['/dotted/FIGMA_CLIENT_ID', '/dotted/FIGMA_CLIENT_SECRET', '/dotted/FIGMA_REDIRECT_URI'],
      });
    }
    const rawState = crypto.randomBytes(24).toString('base64url');
    await ddb.send(
      new PutCommand({
        TableName: tableName,
        Item: {
          ...keys.oauthState(sha256Hex(rawState)),
          ownerId,
          expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
        },
      }),
    );
    const params = new URLSearchParams({
      client_id: cfg.clientId,
      redirect_uri: cfg.redirectUri,
      scope: 'file_content:read',
      state: rawState,
      response_type: 'code',
    });
    return json(200, { authorizeUrl: `${FIGMA_OAUTH_AUTHORIZE}?${params.toString()}` });
  }

  // ---- 4. Disconnect Figma: DELETE /integrations/figma ----
  if (method === 'DELETE' && rawPath.endsWith('/integrations/figma')) {
    await ddb.send(new DeleteCommand({ TableName: tableName, Key: keys.figmaIntegration(ownerId) }));
    return json(200, { connected: false });
  }

  // ---- Project-scoped routes ----
  const projectId = event.pathParameters?.projectId;
  if (!projectId) return json(400, { error: 'projectId is required' });
  if (!bucket) return json(500, { error: 'UPLOADS_BUCKET missing' });

  const projectRes = await ddb.send(
    new GetCommand({ TableName: tableName, Key: keys.project(ownerId, projectId) }),
  );
  if (!projectRes.Item) return json(404, { error: 'Project not found' });

  // ---- 5. List project layers: GET /projects/{projectId}/layers ----
  if (method === 'GET' && rawPath.endsWith('/layers')) {
    const res = await ddb.send(
      new QueryCommand({
        TableName: tableName,
        KeyConditionExpression: 'PK = :pk AND begins_with(SK, :prefix)',
        ExpressionAttributeValues: { ':pk': `PROJECT#${projectId}`, ':prefix': 'LAYER#' },
      }),
    );
    const items = ((res.Items ?? []) as StoredLayer[]).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    const layers = await Promise.all(items.map((l) => signLayer(bucket, l)));
    return json(200, { layers });
  }

  // ---- 6. Delete a layer: DELETE /projects/{projectId}/layers/{layerId} ----
  if (method === 'DELETE' && event.pathParameters?.layerId) {
    const layerId = event.pathParameters.layerId;
    await ddb.send(new DeleteCommand({ TableName: tableName, Key: keys.layer(projectId, layerId) }));
    return json(204, {});
  }

  // ---- 7. Import Figma file/frames as immutable 2x PNG snapshots ----
  if (method === 'POST' && rawPath.endsWith('/figma/import')) {
    const body = parseJsonBody<{ url?: string; importAllPages?: boolean }>(event.body);
    const parsedUrl = body?.url ? parseFigmaUrl(body.url) : null;
    if (!parsedUrl) {
      return json(400, { error: 'Paste a valid Figma file or frame URL (figma.com/design/... or figma.com/file/...).' });
    }

    const [cfg, intRes] = await Promise.all([
      loadFigmaConfig(),
      ddb.send(new GetCommand({ TableName: tableName, Key: keys.figmaIntegration(ownerId) })),
    ]);
    if (!cfg) {
      return json(412, { error: 'Figma OAuth app is not configured on the server yet.', setupRequired: true });
    }
    const integration = intRes.Item as StoredFigmaIntegration | undefined;
    if (!integration?.accessToken) {
      return json(401, { error: 'Connect your Figma account first.', needsFigmaAuth: true });
    }

    const accessToken = await refreshAccessTokenIfNeeded(ownerId, integration, cfg);
    const authHeaders = { authorization: `Bearer ${accessToken}` };

    // Fetch file structure (pages + top-level frames)
    const fileRes = await fetch(`${FIGMA_API}/files/${encodeURIComponent(parsedUrl.fileKey)}?depth=3`, {
      headers: authHeaders,
    });
    if (fileRes.status === 401 || fileRes.status === 403) {
      return json(403, { error: 'Figma rejected access to this file. Reconnect Figma or check file permissions.' });
    }
    if (!fileRes.ok) {
      return json(502, { error: `Figma API returned HTTP ${fileRes.status} while reading file structure.` });
    }

    const fileJson = (await fileRes.json()) as { name?: string; document?: FigmaNode };
    if (!fileJson.document) {
      return json(502, { error: 'Figma file response did not include document pages.' });
    }

    const importAllPages = body?.importAllPages ?? !parsedUrl.nodeId;
    const frames = extractFrames(fileJson.document, parsedUrl.nodeId, importAllPages);
    if (frames.length === 0) {
      return json(404, { error: 'No top-level frames found in this Figma link.' });
    }

    // Export 2x PNG render URLs from Figma in batches
    const renderedUrls = new Map<string, string>();
    for (let i = 0; i < frames.length; i += IMAGE_BATCH_SIZE) {
      const batch = frames.slice(i, i + IMAGE_BATCH_SIZE);
      const idsParam = batch.map((f) => f.id).join(',');
      const imgRes = await fetch(
        `${FIGMA_API}/images/${encodeURIComponent(parsedUrl.fileKey)}?ids=${encodeURIComponent(idsParam)}&format=png&scale=2`,
        { headers: authHeaders },
      );
      if (!imgRes.ok) {
        return json(502, { error: `Figma image export failed (HTTP ${imgRes.status}).` });
      }
      const imgJson = (await imgRes.json()) as { images?: Record<string, string | null> };
      for (const [id, url] of Object.entries(imgJson.images ?? {})) {
        if (url) renderedUrls.set(id, url);
      }
    }

    // Check existing layer count for stable ordering
    const existingRes = await ddb.send(
      new QueryCommand({
        TableName: tableName,
        KeyConditionExpression: 'PK = :pk AND begins_with(SK, :prefix)',
        ExpressionAttributeValues: { ':pk': `PROJECT#${projectId}`, ':prefix': 'LAYER#' },
        Select: 'COUNT',
      }),
    );
    const startOrder = existingRes.Count ?? 0;

    // Download each PNG snapshot, compute SHA-256 fingerprint, store in private S3 & DynamoDB
    const createdLayers: StoredLayer[] = [];
    for (let i = 0; i < frames.length; i++) {
      const frame = frames[i];
      const pngUrl = renderedUrls.get(frame.id);
      if (!pngUrl) continue;

      const dlRes = await fetch(pngUrl);
      if (!dlRes.ok) continue;
      const bytes = Buffer.from(await dlRes.arrayBuffer());
      const sha256 = sha256Hex(bytes);

      const layerId = `fig-${crypto.randomBytes(6).toString('hex')}`;
      const safeFrameName = frame.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 60) || 'frame';
      const s3Key = `${ownerId}/${projectId}/figma/${parsedUrl.fileKey}/${layerId}-${safeFrameName}.png`;

      await s3.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: s3Key,
          Body: bytes,
          ContentType: 'image/png',
          Metadata: { sha256, figmaFileKey: parsedUrl.fileKey, figmaNodeId: frame.id },
        }),
      );

      const stored: StoredLayer = {
        id: layerId,
        projectId,
        ownerId,
        name: frame.name,
        pageName: frame.pageName,
        source: 'figma',
        sourceUrl: body?.url,
        figmaFileKey: parsedUrl.fileKey,
        figmaNodeId: frame.id,
        width: frame.width,
        height: frame.height,
        s3Key,
        sha256,
        order: startOrder + i,
        createdAt: new Date().toISOString(),
      };
      await ddb.send(
        new PutCommand({
          TableName: tableName,
          Item: { ...keys.layer(projectId, layerId), ...stored },
        }),
      );
      createdLayers.push(stored);
    }

    const signed = await Promise.all(createdLayers.map((l) => signLayer(bucket, l)));
    return json(201, {
      fileName: fileJson.name || 'Figma file',
      importedCount: signed.length,
      totalDiscovered: frames.length,
      layers: signed,
    });
  }

  return json(404, { error: 'Not found' });
}
