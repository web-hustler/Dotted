// Typed client for the Dotted AWS serverless backend (API Gateway + Lambda + DynamoDB + S3).
// When VITE_AWS_API_URL is not configured yet, the app keeps using localStorage seamlessly.

const API_URL = (import.meta.env.VITE_AWS_API_URL as string | undefined)?.trim().replace(/\/$/, '') || null;

export const awsEnv = {
  apiUrl: API_URL,
  region: (import.meta.env.VITE_AWS_REGION as string | undefined)?.trim() || 'ap-south-1',
  userPoolId: (import.meta.env.VITE_AWS_USER_POOL_ID as string | undefined)?.trim() || null,
  userPoolClientId: (import.meta.env.VITE_AWS_USER_POOL_CLIENT_ID as string | undefined)?.trim() || null,
  isConfigured: Boolean(API_URL),
};

export interface AwsProject {
  id: string;
  title: string;
  client: string;
  status: 'needs-you' | 'waiting' | 'approved';
  version: string;
  openPins: number;
  revisionsUsed: number;
  revisionsLimit: number;
  updatedAt: string;
  accent: string;
  archived?: boolean;
}

export interface AwsPin {
  id: string;
  artboardId: string;
  x: number;
  y: number;
  status: 'open' | 'conflict' | 'resolved';
  author: string;
  text: string;
  version: string;
  timestamp: string;
}

export interface AwsComment {
  id: string;
  artboardId: string;
  type: 'text' | 'audio';
  text?: string;
  tag?: 'note' | 'question' | 'urgent';
  duration?: string;
  audioDataUrl?: string;
  author: string;
  timestamp: string;
}

export interface AwsLayer {
  id: string;
  name: string;
  pageName: string;
  source: 'figma' | 'upload';
  sourceUrl?: string;
  figmaNodeId?: string;
  width: number;
  height: number;
  sha256: string;
  order: number;
  createdAt: string;
  imageUrl: string;
}

export interface FigmaStatus {
  configured: boolean;
  connected: boolean;
  accountEmail: string | null;
  accountHandle: string | null;
  updatedAt: string | null;
}

async function request<T>(path: string, init: RequestInit = {}, token?: string | null): Promise<T> {
  if (!awsEnv.apiUrl) {
    throw new Error('AWS backend URL (VITE_AWS_API_URL) is not configured.');
  }
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    ...((init.headers as Record<string, string> | undefined) ?? {}),
  };
  if (token) headers.authorization = `Bearer ${token}`;

  const res = await fetch(`${awsEnv.apiUrl}${path}`, { ...init, headers });
  if (!res.ok) {
    const errText = await res.text().catch(() => res.statusText);
    throw new Error(errText || `HTTP ${res.status}`);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export const awsApi = {
  listProjects: (jwt: string) => request<{ projects: AwsProject[] }>('/projects', { method: 'GET' }, jwt),
  createProject: (jwt: string, body: { title: string; client: string; revisionsLimit?: number; accent?: string }) =>
    request<{ project: AwsProject }>('/projects', { method: 'POST', body: JSON.stringify(body) }, jwt),
  updateProject: (jwt: string, projectId: string, body: { title?: string; status?: string; archived?: boolean }) =>
    request<{ project: AwsProject }>(`/projects/${projectId}`, { method: 'PATCH', body: JSON.stringify(body) }, jwt),
  deleteProject: (jwt: string, projectId: string) =>
    request<void>(`/projects/${projectId}`, { method: 'DELETE' }, jwt),
  listPins: (jwt: string, projectId: string) =>
    request<{ pins: AwsPin[] }>(`/projects/${projectId}/pins`, { method: 'GET' }, jwt),
  createPin: (jwt: string, projectId: string, body: { artboardId: string; x: number; y: number; text: string; author?: string }) =>
    request<{ pin: AwsPin }>(`/projects/${projectId}/pins`, { method: 'POST', body: JSON.stringify(body) }, jwt),
  updatePinStatus: (jwt: string, projectId: string, pinId: string, status: 'open' | 'resolved') =>
    request<{ pin: AwsPin }>(`/projects/${projectId}/pins/${pinId}`, { method: 'PATCH', body: JSON.stringify({ status }) }, jwt),
  deletePin: (jwt: string, projectId: string, pinId: string) =>
    request<void>(`/projects/${projectId}/pins/${pinId}`, { method: 'DELETE' }, jwt),
  listComments: (jwt: string, projectId: string) =>
    request<{ comments: AwsComment[] }>(`/projects/${projectId}/comments`, { method: 'GET' }, jwt),
  createComment: (
    jwt: string,
    projectId: string,
    body: {
      artboardId: string;
      text?: string;
      tag?: string;
      author?: string;
      type?: 'text' | 'audio';
      duration?: string;
      audioDataUrl?: string;
    },
  ) =>
    request<{ comment: AwsComment }>(`/projects/${projectId}/comments`, { method: 'POST', body: JSON.stringify(body) }, jwt),
  deleteComment: (jwt: string, projectId: string, commentId: string) =>
    request<void>(`/projects/${projectId}/comments/${commentId}`, { method: 'DELETE' }, jwt),
  createShareLink: (jwt: string, projectId: string) =>
    request<{ token: string; expiresAt: string }>(`/projects/${projectId}/share-links`, { method: 'POST' }, jwt),
  presignUpload: (jwt: string, projectId: string, body: { fileName: string; contentType: string; size: number }) =>
    request<{ uploadUrl: string; objectKey: string; expiresInSeconds: number }>(
      `/projects/${projectId}/uploads/presign`,
      { method: 'POST', body: JSON.stringify(body) },
      jwt,
    ),
  signDownload: (jwt: string, projectId: string, objectKey: string) =>
    request<{ downloadUrl: string; objectKey: string; expiresInSeconds: number }>(
      `/projects/${projectId}/uploads/sign?key=${encodeURIComponent(objectKey)}`,
      { method: 'GET' },
      jwt,
    ),
  guestGetBoard: (shareToken: string) =>
    request<{
      project: AwsProject | null;
      locked: boolean;
      receipt: { receiptId: string; approverName: string; approverEmail: string; approvedAtUtc: string } | null;
      pins: AwsPin[];
      comments: AwsComment[];
      layers?: AwsLayer[];
    }>(`/guest/${shareToken}`, { method: 'GET' }),
  guestAddComment: (
    shareToken: string,
    body: {
      artboardId: string;
      text?: string;
      authorName: string;
      tag?: 'note' | 'question' | 'urgent';
      type?: 'text' | 'audio';
      duration?: string;
      audioDataUrl?: string;
    },
  ) =>
    request<{ comment: AwsComment }>(`/guest/${shareToken}/comments`, { method: 'POST', body: JSON.stringify(body) }),
  guestAddPin: (shareToken: string, body: { artboardId: string; x: number; y: number; text: string; authorName: string }) =>
    request<{ pin: AwsPin }>(`/guest/${shareToken}/pins`, { method: 'POST', body: JSON.stringify(body) }),
  requestApprovalCode: (shareToken: string, body: { email: string; name?: string }) =>
    request<{ sent: boolean; expiresAt: string }>(
      `/guest/${shareToken}/approve/request-code`,
      { method: 'POST', body: JSON.stringify(body) },
    ),
  confirmApproval: (shareToken: string, body: { code: string; layerFingerprints?: Record<string, string> }) =>
    request<{ receipt: unknown }>(
      `/guest/${shareToken}/approve/confirm`,
      { method: 'POST', body: JSON.stringify(body) },
    ),
  draftAi: (
    jwt: string,
    projectId: string,
    body: { artboardId: string; feedbackText: string; existingNotes?: string[]; aiEnabled?: boolean },
  ) =>
    request<{
      status: string;
      message?: string;
      tasks: Array<{ title: string; clarity: 'Clear' | 'Needs clarification'; layerId: string; sourceQuote: string }>;
      conflicts: Array<{ summary: string; severity: 'Likely' | 'Possible'; quoteA: string; quoteB: string }>;
    }>(`/projects/${projectId}/ai/draft`, { method: 'POST', body: JSON.stringify(body) }, jwt),
  figmaStatus: (jwt: string) =>
    request<FigmaStatus>('/integrations/figma/status', { method: 'GET' }, jwt),
  figmaConnect: (jwt: string) =>
    request<{ authorizeUrl: string }>('/integrations/figma/connect', { method: 'POST' }, jwt),
  figmaDisconnect: (jwt: string) =>
    request<{ connected: boolean }>('/integrations/figma', { method: 'DELETE' }, jwt),
  figmaImport: (jwt: string, projectId: string, body: { url: string; importAllPages: boolean }) =>
    request<{ fileName: string; importedCount: number; totalDiscovered: number; layers: AwsLayer[] }>(
      `/projects/${projectId}/figma/import`,
      { method: 'POST', body: JSON.stringify(body) },
      jwt,
    ),
  listLayers: (jwt: string, projectId: string) =>
    request<{ layers: AwsLayer[] }>(`/projects/${projectId}/layers`, { method: 'GET' }, jwt),
  deleteLayer: (jwt: string, projectId: string, layerId: string) =>
    request<void>(`/projects/${projectId}/layers/${layerId}`, { method: 'DELETE' }, jwt),
};
