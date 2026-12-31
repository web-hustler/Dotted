// Zero-dependency Amazon Cognito Identity Provider client (USER_PASSWORD_AUTH).
// Uses public App Client ID only (no secret keys ever live in the browser).

const SESSION_KEY = 'dotted.aws.session.v1';

export interface AwsSession {
  email: string;
  idToken: string;
  accessToken: string;
  refreshToken: string;
  expiresAt: number; // epoch ms
}

function getConfig() {
  const region = (import.meta.env.VITE_AWS_REGION as string | undefined)?.trim() || 'ap-south-1';
  const clientId = (import.meta.env.VITE_AWS_USER_POOL_CLIENT_ID as string | undefined)?.trim() || '';
  return {
    region,
    clientId,
    endpoint: `https://cognito-idp.${region}.amazonaws.com/`,
    isConfigured: Boolean(clientId),
  };
}

async function cognitoCall<T>(target: string, payload: Record<string, unknown>): Promise<T> {
  const cfg = getConfig();
  if (!cfg.isConfigured) {
    throw new Error('AWS Cognito client ID is not configured in .env.local');
  }
  const res = await fetch(cfg.endpoint, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-amz-json-1.1',
      'x-amz-target': `AWSCognitoIdentityProviderService.${target}`,
    },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const msg =
      typeof data.message === 'string'
        ? data.message
        : typeof data.__type === 'string'
        ? data.__type.split('#').pop() || 'Authentication error'
        : `HTTP ${res.status}`;
    throw new Error(msg);
  }
  return data as T;
}

export function loadAwsSession(): AwsSession | null {
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as AwsSession;
    if (!s?.idToken || !s?.email) return null;
    return s;
  } catch {
    return null;
  }
}

export function saveAwsSession(session: AwsSession | null): void {
  try {
    if (!session) window.localStorage.removeItem(SESSION_KEY);
    else window.localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // ignore storage errors
  }
}

export async function signUpDesigner(email: string, password: string): Promise<{ userConfirmed: boolean }> {
  const { clientId } = getConfig();
  const res = await cognitoCall<{ UserConfirmed?: boolean }>('SignUp', {
    ClientId: clientId,
    Username: email.trim().toLowerCase(),
    Password: password,
    UserAttributes: [{ Name: 'email', Value: email.trim().toLowerCase() }],
  });
  return { userConfirmed: Boolean(res.UserConfirmed) };
}

export async function confirmDesignerSignUp(email: string, code: string): Promise<void> {
  const { clientId } = getConfig();
  await cognitoCall('ConfirmSignUp', {
    ClientId: clientId,
    Username: email.trim().toLowerCase(),
    ConfirmationCode: code.trim(),
  });
}

export async function signInDesigner(email: string, password: string): Promise<AwsSession> {
  const { clientId } = getConfig();
  const normalized = email.trim().toLowerCase();
  const res = await cognitoCall<{
    AuthenticationResult?: {
      IdToken: string;
      AccessToken: string;
      RefreshToken: string;
      ExpiresIn: number;
    };
  }>('InitiateAuth', {
    AuthFlow: 'USER_PASSWORD_AUTH',
    ClientId: clientId,
    AuthParameters: {
      USERNAME: normalized,
      PASSWORD: password,
    },
  });

  const auth = res.AuthenticationResult;
  if (!auth?.IdToken) {
    throw new Error('Sign in did not return a session token.');
  }

  const session: AwsSession = {
    email: normalized,
    idToken: auth.IdToken,
    accessToken: auth.AccessToken,
    refreshToken: auth.RefreshToken,
    expiresAt: Date.now() + (auth.ExpiresIn ?? 3600) * 1000,
  };
  saveAwsSession(session);
  return session;
}

export async function ensureFreshToken(session: AwsSession): Promise<AwsSession | null> {
  if (session.expiresAt - Date.now() > 60_000) return session;
  try {
    const { clientId } = getConfig();
    const res = await cognitoCall<{
      AuthenticationResult?: {
        IdToken: string;
        AccessToken: string;
        ExpiresIn: number;
      };
    }>('InitiateAuth', {
      AuthFlow: 'REFRESH_TOKEN_AUTH',
      ClientId: clientId,
      AuthParameters: {
        REFRESH_TOKEN: session.refreshToken,
      },
    });
    const auth = res.AuthenticationResult;
    if (!auth?.IdToken) return null;
    const next: AwsSession = {
      ...session,
      idToken: auth.IdToken,
      accessToken: auth.AccessToken,
      expiresAt: Date.now() + (auth.ExpiresIn ?? 3600) * 1000,
    };
    saveAwsSession(next);
    return next;
  } catch {
    saveAwsSession(null);
    return null;
  }
}

export function signOutDesigner(): void {
  saveAwsSession(null);
}

export async function requestPasswordReset(email: string): Promise<void> {
  const { clientId } = getConfig();
  await cognitoCall('ForgotPassword', {
    ClientId: clientId,
    Username: email.trim().toLowerCase(),
  });
}

export async function confirmPasswordReset(email: string, code: string, newPassword: string): Promise<void> {
  const { clientId } = getConfig();
  await cognitoCall('ConfirmForgotPassword', {
    ClientId: clientId,
    Username: email.trim().toLowerCase(),
    ConfirmationCode: code.trim(),
    Password: newPassword,
  });
}
