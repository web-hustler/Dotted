import crypto from 'node:crypto';
import type { APIGatewayProxyEventV2WithJWTAuthorizer, APIGatewayProxyResultV2 } from 'aws-lambda';
import { GetCommand } from '@aws-sdk/lib-dynamodb';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { ddb, getTableName, keys } from '../lib/dynamo.js';
import { getDesignerId, json, parseJsonBody } from '../lib/http.js';

const s3 = new S3Client({});
const ALLOWED_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'audio/webm', 'audio/mp4', 'audio/mpeg']);
const MAX_BYTES = 15 * 1024 * 1024; // 15 MB

export async function handler(event: APIGatewayProxyEventV2WithJWTAuthorizer): Promise<APIGatewayProxyResultV2> {
  const ownerId = getDesignerId(event);
  if (!ownerId) return json(401, { error: 'Unauthorized' });

  const projectId = event.pathParameters?.projectId;
  if (!projectId) return json(400, { error: 'projectId is required' });

  const bucket = process.env.UPLOADS_BUCKET;
  if (!bucket) return json(500, { error: 'UPLOADS_BUCKET missing' });

  const project = await ddb.send(
    new GetCommand({ TableName: getTableName(), Key: keys.project(ownerId, projectId) }),
  );
  if (!project.Item) return json(404, { error: 'Project not found' });

  const method = event.requestContext.http.method;

  // GET /projects/{projectId}/uploads/sign?key=... — short-lived signed download URL
  if (method === 'GET') {
    const objectKey = event.queryStringParameters?.key?.trim();
    const expectedPrefix = `${ownerId}/${projectId}/`;
    if (!objectKey || !objectKey.startsWith(expectedPrefix)) {
      return json(403, { error: 'Invalid object key' });
    }
    const downloadUrl = await getSignedUrl(
      s3,
      new GetObjectCommand({ Bucket: bucket, Key: objectKey }),
      { expiresIn: 900 },
    );
    return json(200, { downloadUrl, objectKey, expiresInSeconds: 900 });
  }

  // POST /projects/{projectId}/uploads/presign — short-lived signed upload URL
  const body = parseJsonBody<{ fileName?: string; contentType?: string; size?: number }>(event.body);
  if (!body?.fileName || !body.contentType || typeof body.size !== 'number') {
    return json(400, { error: 'fileName, contentType, and size are required' });
  }
  if (!ALLOWED_TYPES.has(body.contentType)) {
    return json(400, { error: 'Unsupported file type' });
  }
  if (body.size <= 0 || body.size > MAX_BYTES) {
    return json(400, { error: 'File must be between 1 byte and 15 MB' });
  }

  const safeName = body.fileName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
  const objectKey = `${ownerId}/${projectId}/${crypto.randomBytes(6).toString('hex')}-${safeName}`;

  const uploadUrl = await getSignedUrl(
    s3,
    new PutObjectCommand({
      Bucket: bucket,
      Key: objectKey,
      ContentType: body.contentType,
      ContentLength: body.size,
    }),
    { expiresIn: 300 },
  );

  return json(200, { uploadUrl, objectKey, expiresInSeconds: 300 });
}
