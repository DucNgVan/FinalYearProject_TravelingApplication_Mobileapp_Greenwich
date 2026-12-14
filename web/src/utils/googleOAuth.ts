import apiClient from '../api/client';

export const GOOGLE_OAUTH_STATE_KEY = 'nomadix_google_oauth_state';

let cachedRemoteClientId = '';

export function getGoogleClientId(): string {
  // Must access import.meta.env.VITE_* statically so Vite replaces it at compile/dev time
  const direct = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) || '';
  return String(direct || cachedRemoteClientId || '').trim();
}

export function getGoogleRedirectUri(origin?: string): string {
  const custom = String(
    (import.meta.env.VITE_GOOGLE_REDIRECT_URI as string | undefined) || ''
  ).trim();
  if (custom) return custom;
  const baseOrigin =
    origin || (typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5173');
  return `${baseOrigin.replace(/\/$/, '')}/auth/google/callback`;
}

export async function resolveGoogleClientId(options?: {
  forceRemote?: boolean;
}): Promise<string> {
  const localId = getGoogleClientId();
  if (localId && !options?.forceRemote) {
    return localId;
  }

  try {
    const res = (await apiClient.get('/auth/google/config')) as {
      clientId?: string;
    };
    const remoteId = String(res?.clientId || '').trim();
    if (remoteId) {
      cachedRemoteClientId = remoteId;
      return remoteId;
    }
  } catch {
    // Fall through to graceful consumer error
  }

  return localId;
}

export function generateOAuthState(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    }
  } catch {
    // Fallback below
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 14)}`;
}

export function buildGoogleAuthUrl(options?: { clientId?: string; origin?: string }): string {
  const clientId = String(options?.clientId ?? getGoogleClientId()).trim();
  if (!clientId) {
    throw new Error(
      'Google Sign-In is temporarily unavailable. Please sign in with email or try again later.'
    );
  }

  const redirectUri = getGoogleRedirectUri(options?.origin);
  const state = generateOAuthState();

  try {
    sessionStorage.setItem(GOOGLE_OAUTH_STATE_KEY, state);
  } catch {
    // Ignore restricted storage environments
  }

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    access_type: 'online',
    prompt: 'select_account',
    state,
  });

  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export async function launchGoogleOAuth(): Promise<void> {
  const clientId = await resolveGoogleClientId();
  const authUrl = buildGoogleAuthUrl({ clientId });
  window.location.assign(authUrl);
}
