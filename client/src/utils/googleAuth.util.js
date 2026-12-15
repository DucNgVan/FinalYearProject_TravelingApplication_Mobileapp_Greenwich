import * as WebBrowser from 'expo-web-browser';
import { makeRedirectUri } from 'expo-auth-session';
import apiClient, { getActiveApiBaseUrl } from '../api/client';

try {
  WebBrowser.maybeCompleteAuthSession();
} catch {
  // Ignored in headless test environments
}

const DEFAULT_WEB_GOOGLE_REDIRECT_URI = 'https://nomadix-web.onrender.com/auth/google/callback';
const MOBILE_STATE_PREFIX = 'mobile::';

let cachedRemoteConfig = null;

function readPublicEnv(key, inlinedFallback) {
  if (typeof process !== 'undefined' && process.env) {
    if (Object.prototype.hasOwnProperty.call(process.env, key)) {
      return String(process.env[key] || '').trim();
    }
    if (process.env.NODE_ENV === 'test') {
      return '';
    }
  }
  return String(inlinedFallback || '').trim();
}

const getEnvGoogleClientId = () =>
  readPublicEnv('EXPO_PUBLIC_GOOGLE_CLIENT_ID', process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID);

const getEnvGoogleRedirectUri = () =>
  readPublicEnv('EXPO_PUBLIC_GOOGLE_REDIRECT_URI', process.env.EXPO_PUBLIC_GOOGLE_REDIRECT_URI);

export const GOOGLE_CLIENT_CONFIG = {
  get webClientId() {
    return getEnvGoogleClientId() || cachedRemoteConfig?.clientId || '';
  },
  get iosClientId() {
    return (
      readPublicEnv(
        'EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID',
        process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID
      ) ||
      getEnvGoogleClientId() ||
      cachedRemoteConfig?.clientId ||
      ''
    );
  },
  get androidClientId() {
    return (
      readPublicEnv(
        'EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID',
        process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID
      ) ||
      getEnvGoogleClientId() ||
      cachedRemoteConfig?.clientId ||
      ''
    );
  },
};

export const getGoogleCallbackUrl = () => {
  const explicit = getEnvGoogleRedirectUri();
  if (explicit) return explicit;
  if (cachedRemoteConfig?.redirectUri) return cachedRemoteConfig.redirectUri;

  const activeBase = String(
    (typeof getActiveApiBaseUrl === 'function' ? getActiveApiBaseUrl() : '') ||
      readPublicEnv('EXPO_PUBLIC_API_URL', process.env.EXPO_PUBLIC_API_URL) ||
      ''
  )
    .trim()
    .replace(/\/+$/, '');

  if (/^https:\/\//i.test(activeBase)) {
    return DEFAULT_WEB_GOOGLE_REDIRECT_URI;
  }
  if (activeBase) {
    return `${activeBase}/auth/google/callback`;
  }
  return 'http://localhost:5001/api/v1/auth/google/callback';
};

export const parseTokenFromUrl = (url = '') => {
  if (!url) return { code: null, accessToken: null, idToken: null, error: null };
  const map = {};
  const parseSegment = (segment = '') => {
    if (!segment) return;
    for (const pair of segment.split('&')) {
      if (!pair) continue;
      const eqIdx = pair.indexOf('=');
      const rawKey = eqIdx === -1 ? pair : pair.slice(0, eqIdx);
      const rawVal = eqIdx === -1 ? '' : pair.slice(eqIdx + 1);
      if (rawKey) {
        try {
          map[decodeURIComponent(rawKey)] = decodeURIComponent(rawVal.replace(/\+/g, ' '));
        } catch {
          map[rawKey] = rawVal;
        }
      }
    }
  };

  const hashIndex = url.indexOf('#');
  const queryIndex = url.indexOf('?');

  if (queryIndex !== -1) {
    const queryEnd = hashIndex !== -1 && hashIndex > queryIndex ? hashIndex : url.length;
    parseSegment(url.slice(queryIndex + 1, queryEnd));
  }
  if (hashIndex !== -1) {
    parseSegment(url.slice(hashIndex + 1));
  }

  return {
    code: map.code || null,
    accessToken: map.access_token || null,
    idToken: map.id_token || null,
    error: map.error_description || map.error || null,
    errorCode: map.error || null,
  };
};

async function resolveGoogleOAuthConfig() {
  const envClientId = getEnvGoogleClientId();
  const envRedirectUri = getEnvGoogleRedirectUri();

  if (envClientId) {
    return {
      clientId: envClientId,
      redirectUri: envRedirectUri || cachedRemoteConfig?.redirectUri || getGoogleCallbackUrl(),
    };
  }

  try {
    const remote = await apiClient.get('/auth/google/config', { timeout: 12000 });
    const remoteClientId = String(remote?.clientId || '').trim();
    const remoteRedirectUri = String(remote?.redirectUri || '').trim();
    if (remoteClientId || remoteRedirectUri) {
      cachedRemoteConfig = {
        clientId: remoteClientId || cachedRemoteConfig?.clientId || '',
        redirectUri: remoteRedirectUri || cachedRemoteConfig?.redirectUri || '',
      };
    }
  } catch {
    // Fall back to local/default config below
  }

  return {
    clientId: envClientId || cachedRemoteConfig?.clientId || '',
    redirectUri: envRedirectUri || cachedRemoteConfig?.redirectUri || getGoogleCallbackUrl(),
  };
}

function warmUpBackendNonBlocking() {
  if (typeof process !== 'undefined' && process.env?.NODE_ENV === 'test') {
    return;
  }
  try {
    const activeBase = String(
      (typeof getActiveApiBaseUrl === 'function' ? getActiveApiBaseUrl() : '') ||
        readPublicEnv('EXPO_PUBLIC_API_URL', process.env.EXPO_PUBLIC_API_URL) ||
        ''
    )
      .trim()
      .replace(/\/api\/v1\/?$/i, '')
      .replace(/\/+$/, '');
    if (activeBase && typeof fetch === 'function') {
      fetch(`${activeBase}/health`).catch(() => {});
    }
  } catch {
    // Best-effort wake-up for Render cold starts
  }
}

/**
 * Real Google OAuth 2.0 hook powered by Expo WebBrowser (ASWebAuthenticationSession / Custom Tabs)
 * + Production Web OAuth Callback Relay (https://nomadix-web.onrender.com/auth/google/callback)
 * returning an Authorization Code back to nomadix://oauthredirect.
 */
export function useGoogleOAuth() {
  const appReturnUrl = makeRedirectUri({
    scheme: 'nomadix',
    path: 'oauthredirect',
  });
  const callbackUrl = getGoogleCallbackUrl();

  const promptGoogleSignIn = async () => {
    warmUpBackendNonBlocking();

    const { clientId, redirectUri } = await resolveGoogleOAuthConfig();
    if (!clientId) {
      throw new Error('Google Sign-In is currently unavailable. Please try again later.');
    }

    const useAuthCodeWebRelay = !/\/api\/v1\/auth\/google\/callback$/i.test(redirectUri);
    const stateValue = useAuthCodeWebRelay
      ? `${MOBILE_STATE_PREFIX}${appReturnUrl}`
      : appReturnUrl;

    const queryParams = [
      `client_id=${encodeURIComponent(clientId)}`,
      `redirect_uri=${encodeURIComponent(redirectUri)}`,
      `response_type=${useAuthCodeWebRelay ? 'code' : 'token'}`,
      `scope=${encodeURIComponent('openid email profile')}`,
      `prompt=select_account`,
      `state=${encodeURIComponent(stateValue)}`,
    ];
    if (useAuthCodeWebRelay) {
      queryParams.push('access_type=online');
    }

    const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?${queryParams.join('&')}`;
    const result = await WebBrowser.openAuthSessionAsync(authUrl, appReturnUrl);

    if (!result || result.type === 'cancel' || result.type === 'dismiss') {
      return { cancelled: true };
    }

    if (result.type === 'success' && result.url) {
      const { code, accessToken, idToken, error, errorCode } = parseTokenFromUrl(result.url);
      if (errorCode === 'access_denied') {
        return { cancelled: true };
      }
      if (error) {
        throw new Error(error);
      }
      if (!code && !accessToken && !idToken) {
        throw new Error('Google OAuth did not return an authentication token.');
      }
      return {
        cancelled: false,
        code,
        redirectUri,
        idToken,
        accessToken,
      };
    }

    return { cancelled: true };
  };

  return {
    redirectUri: callbackUrl,
    appReturnUrl,
    isReady: Boolean(GOOGLE_CLIENT_CONFIG.webClientId),
    promptGoogleSignIn,
  };
}
