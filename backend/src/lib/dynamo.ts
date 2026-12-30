import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';

const client = new DynamoDBClient({});
export const ddb = DynamoDBDocumentClient.from(client, {
  marshallOptions: { removeUndefinedValues: true },
});

export function getTableName(): string {
  const name = process.env.TABLE_NAME;
  if (!name) throw new Error('TABLE_NAME env var is missing');
  return name;
}

// Single-table key builders (keeps DynamoDB serverless & $0 idle)
export const keys = {
  project: (ownerId: string, projectId: string) => ({
    PK: `OWNER#${ownerId}`,
    SK: `PROJECT#${projectId}`,
  }),
  projectMeta: (projectId: string) => ({
    PK: `PROJECT#${projectId}`,
    SK: 'META',
  }),
  pin: (projectId: string, pinId: string) => ({
    PK: `PROJECT#${projectId}`,
    SK: `PIN#${pinId}`,
  }),
  comment: (projectId: string, commentId: string) => ({
    PK: `PROJECT#${projectId}`,
    SK: `COMMENT#${commentId}`,
  }),
  shareLinkHash: (tokenHash: string) => ({
    PK: `SHARE#${tokenHash}`,
    SK: 'META',
  }),
  approvalOtp: (projectId: string, version: string) => ({
    PK: `PROJECT#${projectId}`,
    SK: `OTP#${version}`,
  }),
  approvalLock: (projectId: string, version: string) => ({
    PK: `PROJECT#${projectId}`,
    SK: `LOCK#${version}`,
  }),
  layer: (projectId: string, layerId: string) => ({
    PK: `PROJECT#${projectId}`,
    SK: `LAYER#${layerId}`,
  }),
  figmaIntegration: (ownerId: string) => ({
    PK: `OWNER#${ownerId}`,
    SK: 'INTEGRATION#FIGMA',
  }),
  oauthState: (stateHash: string) => ({
    PK: `OAUTH_STATE#${stateHash}`,
    SK: 'FIGMA',
  }),
};
