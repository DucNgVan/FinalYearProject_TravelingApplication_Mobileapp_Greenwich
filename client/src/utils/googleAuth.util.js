import * as WebBrowser from 'expo-web-browser';
import { makeRedirectUri } from 'expo-auth-session';

try {
  WebBrowser.maybeCompleteAuthSession();
} catch {
  // Ignored in headless test environments
}

export const GOOGLE_CLIENT_CONFIG = {
  webClientId: process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID || '',
  iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID || '',
  androidClientId: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID || process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID || '',
};

const getGoogleCallbackUrl = () => {
  const explicit = process.env.EXPO_PUBLIC_GOOGLE_REDIRECT_URI;
  if (explicit) return explicit;
  return 'http://localhost:5001/api/v1/auth/google/callback';
};

const parseTokenFromUrl = (url = '') => {
  if (!url) return { accessToken: null, idToken: null, error: null };
  const hashIndex = url.indexOf('#');
  const queryIndex = url.indexOf('?');
  const rawParams =
    hashIndex !== -1
      ? url.slice(hashIndex + 1)
      : queryIndex !== -1
      ? url.slice(queryIndex + 1)
      : '';

  const pairs = rawParams.split('&');
  const map = {};
  for (const pair of pairs) {
    const [k, v] = pair.split('=');
    if (k) {
      map[decodeURIComponent(k)] = v ? decodeURIComponent(v) : '';
    }
  }
  return {
    accessToken: map.access_token || null,
    idToken: map.id_token || null,
    error: map.error_description || map.error || null,
  };
};

/**
 * Real Google OAuth 2.0 hook powered by Expo WebBrowser + Backend OAuth Callback Relay.
 * Uses http://localhost:5001/api/v1/auth/google/callback (accepted by Google Web Client IDs
 * even inside Expo Go on iOS Simulator) and relays the real Google access_token back to the app.
 */
export function useGoogleOAuth() {
  const appReturnUrl = makeRedirectUri({
    scheme: 'nomadix',
    path: 'oauthredirect',
  });
  const callbackUrl = getGoogleCallbackUrl();

  const promptGoogleSignIn = async () => {
    const clientId = GOOGLE_CLIENT_CONFIG.webClientId;
    if (!clientId) {
      throw new Error('Google OAuth Client ID is not configured (EXPO_PUBLIC_GOOGLE_CLIENT_ID).');
    }

    const query = [
      `client_id=${encodeURIComponent(clientId)}`,
      `redirect_uri=${encodeURIComponent(callbackUrl)}`,
      `response_type=token`,
      `scope=${encodeURIComponent('openid profile email')}`,
      `prompt=select_account`,
      `state=${encodeURIComponent(appReturnUrl)}`,
    ].join('&');

    const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?${query}`;
    const result = await WebBrowser.openAuthSessionAsync(authUrl, appReturnUrl);

    if (!result || result.type === 'cancel' || result.type === 'dismiss') {
      return { cancelled: true };
    }

    if (result.type === 'success' && result.url) {
      const { accessToken, idToken, error } = parseTokenFromUrl(result.url);
      if (error) {
        throw new Error(error);
      }
      if (!accessToken && !idToken) {
        throw new Error('Google OAuth did not return an authentication token.');
      }
      return {
        cancelled: false,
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
