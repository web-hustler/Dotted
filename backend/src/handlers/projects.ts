import crypto from 'node:crypto';
import type { APIGatewayProxyEventV2WithJWTAuthorizer, APIGatewayProxyResultV2 } from 'aws-lambda';
import { GetCommand, PutCommand, QueryCommand, UpdateCommand, DeleteCommand } from '@aws-sdk/lib-dynamodb';
import { ddb, getTableName, keys } from '../lib/dynamo.js';
import { getDesignerId, json, parseJsonBody } from '../lib/http.js';

interface CreateProjectBody {
  title?: string;
  client?: string;
  revisionsLimit?: number;
  accent?: string;
}

export async function handler(event: APIGatewayProxyEventV2WithJWTAuthorizer): Promise<APIGatewayProxyResultV2> {
  const ownerId = getDesignerId(event);
  if (!ownerId) return json(401, { error: 'Unauthorized' });

  const table = getTableName();
  const method = event.requestContext.http.method;
  const projectId = event.pathParameters?.projectId;

  // LIST projects owned by this designer
  if (method === 'GET' && !projectId) {
    const res = await ddb.send(
      new QueryCommand({
        TableName: table,
        KeyConditionExpression: 'PK = :pk AND begins_with(SK, :prefix)',
        ExpressionAttributeValues: {
          ':pk': `OWNER#${ownerId}`,
          ':prefix': 'PROJECT#',
        },
      }),
    );
    return json(200, { projects: res.Items ?? [] });
  }

  // CREATE project (writes owner index item + project meta item)
  if (method === 'POST' && !projectId) {
    const body = parseJsonBody<CreateProjectBody>(event.body);
    const title = body?.title?.trim();
    const client = body?.client?.trim();
    if (!title || !client) return json(400, { error: 'title and client are required' });

    const id = `proj-${crypto.randomBytes(6).toString('hex')}`;
    const now = new Date().toISOString();
    const item = {
      id,
      ownerId,
      title,
      client,
      status: 'needs-you',
      version: 'V1',
      openPins: 0,
      revisionsUsed: 0,
      revisionsLimit: Math.max(1, Math.min(20, Number(body?.revisionsLimit ?? 2))),
      accent: body?.accent ?? '#6366F1',
      updatedAt: now,
      createdAt: now,
    };

    await ddb.send(new PutCommand({ TableName: table, Item: { ...keys.project(ownerId, id), ...item } }));
    await ddb.send(new PutCommand({ TableName: table, Item: { ...keys.projectMeta(id), ...item } }));
    return json(201, { project: item });
  }

  if (!projectId) return json(404, { error: 'Not found' });

  // Verify ownership on single-project routes
  const existing = await ddb.send(
    new GetCommand({ TableName: table, Key: keys.project(ownerId, projectId) }),
  );
  if (!existing.Item) return json(404, { error: 'Project not found' });

  if (method === 'GET') {
    return json(200, { project: existing.Item });
  }

  if (method === 'PATCH') {
    const body = parseJsonBody<{ title?: string; status?: string; archived?: boolean }>(event.body);
    const now = new Date().toISOString();
    const res = await ddb.send(
      new UpdateCommand({
        TableName: table,
        Key: keys.project(ownerId, projectId),
        UpdateExpression: 'SET #updatedAt = :u, #title = :t, #status = :s, #archived = :a',
        ExpressionAttributeNames: {
          '#updatedAt': 'updatedAt',
          '#title': 'title',
          '#status': 'status',
          '#archived': 'archived',
        },
        ExpressionAttributeValues: {
          ':u': now,
          ':t': body?.title?.trim() || existing.Item.title,
          ':s': body?.status || existing.Item.status,
          ':a': typeof body?.archived === 'boolean' ? body.archived : Boolean(existing.Item.archived),
        },
        ReturnValues: 'ALL_NEW',
      }),
    );
    return json(200, { project: res.Attributes });
  }

  if (method === 'DELETE') {
    await ddb.send(new DeleteCommand({ TableName: table, Key: keys.project(ownerId, projectId) }));
    return json(204, {});
  }

  return json(405, { error: 'Method not allowed' });
}
