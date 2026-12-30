import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { GetCommand, PutCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { SESClient, SendEmailCommand } from '@aws-sdk/client-ses';
import { ddb, getTableName, keys } from '../lib/dynamo.js';
import { generateOtpCode, generateReceiptId, sha256Hex } from '../lib/crypto.js';
import { json, parseJsonBody } from '../lib/http.js';

const ses = new SESClient({});

export async function handler(event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
  const table = getTableName();
  const token = event.pathParameters?.token;
  if (!token) return json(401, { error: 'Missing share token' });

  const linkRes = await ddb.send(
    new GetCommand({ TableName: table, Key: keys.shareLinkHash(sha256Hex(token)) }),
  );
  const link = linkRes.Item;
  if (!link || link.revoked || new Date(String(link.expiresAt)).getTime() < Date.now()) {
    return json(403, { error: 'Invalid or expired review link' });
  }

  const projectId = String(link.projectId);
  const metaRes = await ddb.send(new GetCommand({ TableName: table, Key: keys.projectMeta(projectId) }));
  const version = String(metaRes.Item?.version ?? 'V1');

  // Step 1: Request 6-digit OTP via Amazon SES
  if (event.rawPath.endsWith('/request-code')) {
    const body = parseJsonBody<{ email?: string; name?: string }>(event.body);
    const email = body?.email?.trim().toLowerCase();
    if (!email || !email.includes('@')) return json(400, { error: 'Valid email is required' });

    const code = generateOtpCode();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

    await ddb.send(
      new PutCommand({
        TableName: table,
        Item: {
          ...keys.approvalOtp(projectId, version),
          email,
          name: body?.name?.trim() || email,
          codeHash: sha256Hex(code),
          attempts: 0,
          expiresAt,
        },
      }),
    );

    const fromEmail = process.env.SES_FROM_EMAIL;
    if (fromEmail) {
      await ses.send(
        new SendEmailCommand({
          Source: fromEmail,
          Destination: { ToAddresses: [email] },
          Message: {
            Subject: { Data: `Dotted approval code: ${code}` },
            Body: {
              Text: {
                Data: `Your one-time Approval Receipt code for version ${version} is ${code}. It expires in 10 minutes.`,
              },
            },
          },
        }),
      );
    }

    return json(200, { sent: true, expiresAt });
  }

  // Step 2: Confirm OTP & atomically lock the version (first successful approval wins)
  if (event.rawPath.endsWith('/confirm')) {
    const body = parseJsonBody<{ code?: string; layerFingerprints?: Record<string, string> }>(event.body);
    const otpRes = await ddb.send(
      new GetCommand({ TableName: table, Key: keys.approvalOtp(projectId, version) }),
    );
    const otp = otpRes.Item;
    if (!otp || new Date(String(otp.expiresAt)).getTime() < Date.now()) {
      return json(400, { error: 'Code expired. Request a new code.' });
    }
    if (Number(otp.attempts ?? 0) >= 5) {
      return json(429, { error: 'Too many attempts. Request a new code.' });
    }

    if (sha256Hex(body?.code?.trim() ?? '') !== otp.codeHash) {
      await ddb.send(
        new UpdateCommand({
          TableName: table,
          Key: keys.approvalOtp(projectId, version),
          UpdateExpression: 'SET attempts = if_not_exists(attempts, :z) + :one',
          ExpressionAttributeValues: { ':z': 0, ':one': 1 },
        }),
      );
      return json(403, { error: 'Invalid code' });
    }

    const receiptId = generateReceiptId();
    const approvedAtUtc = new Date().toISOString();

    try {
      await ddb.send(
        new PutCommand({
          TableName: table,
          Item: {
            ...keys.approvalLock(projectId, version),
            receiptId,
            projectId,
            version,
            approverName: otp.name,
            approverEmail: otp.email,
            approvedAtUtc,
            layerFingerprints: body?.layerFingerprints ?? {},
          },
          ConditionExpression: 'attribute_not_exists(PK)',
        }),
      );
    } catch {
      return json(409, { error: 'This version has already been approved and locked.' });
    }

    return json(200, {
      receipt: {
        receiptId,
        projectId,
        version,
        approverName: otp.name,
        approverEmail: otp.email,
        approvedAtUtc,
      },
    });
  }

  return json(404, { error: 'Not found' });
}
