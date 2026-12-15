import * as WebBrowser from 'expo-web-browser';
import { makeRedirectUri } from 'expo-auth-session';
import apiClient from '../../../src/api/client';

jest.mock('expo-web-browser', () => ({
  maybeCompleteAuthSession: jest.fn(),
  openAuthSessionAsync: jest.fn(),
}));

jest.mock('expo-auth-session', () => ({
  makeRedirectUri: jest.fn(() => 'nomadix://oauthredirect'),
}));

jest.mock('../../../src/api/client', () => ({
  __esModule: true,
  default: {
    get: jest.fn(),
    defaults: { baseURL: 'https://nomadix-api-yz9y.onrender.com/api/v1' },
  },
  getActiveApiBaseUrl: jest.fn(() => 'https://nomadix-api-yz9y.onrender.com/api/v1'),
}));

describe('TDD RED (TD-150): Mobile Production Google OAuth 2.0 Code Flow + Web Relay', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...originalEnv };
    makeRedirectUri.mockReturnValue('nomadix://oauthredirect');
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  test('RED-GOOG-MOB-01: useGoogleOAuth uses production Web relay redirect_uri (never localhost:5001) with response_type=code and returns { code, redirectUri }', async () => {
    process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID =
      '376382264791-efoi11lasqu9c3cmv43fdpeoehlebaai.apps.googleusercontent.com';
    process.env.EXPO_PUBLIC_GOOGLE_REDIRECT_URI =
      'https://nomadix-web.onrender.com/auth/google/callback';
    process.env.EXPO_PUBLIC_API_URL = 'https://nomadix-api-yz9y.onrender.com/api/v1';

    WebBrowser.openAuthSessionAsync.mockResolvedValueOnce({
      type: 'success',
      url: 'nomadix://oauthredirect?code=4%2F0A_iphone_code_777',
    });

    const { useGoogleOAuth } = require('../../../src/utils/googleAuth.util');
    const { promptGoogleSignIn } = useGoogleOAuth();
    const res = await promptGoogleSignIn();

    expect(WebBrowser.openAuthSessionAsync).toHaveBeenCalledTimes(1);
    const [authUrl, returnUrl] = WebBrowser.openAuthSessionAsync.mock.calls[0];
    expect(returnUrl).toBe('nomadix://oauthredirect');

    const parsed = new URL(authUrl);
    expect(parsed.origin).toBe('https://accounts.google.com');
    expect(parsed.searchParams.get('client_id')).toBe(
      '376382264791-efoi11lasqu9c3cmv43fdpeoehlebaai.apps.googleusercontent.com'
    );
    expect(parsed.searchParams.get('redirect_uri')).toBe(
      'https://nomadix-web.onrender.com/auth/google/callback'
    );
    expect(authUrl).not.toContain('localhost:5001');
    expect(parsed.searchParams.get('response_type')).toBe('code');
    expect(parsed.searchParams.get('state')).toBe('mobile::nomadix://oauthredirect');

    expect(res).toEqual(
      expect.objectContaining({
        cancelled: false,
        code: '4/0A_iphone_code_777',
        redirectUri: 'https://nomadix-web.onrender.com/auth/google/callback',
      })
    );
  });

  test('RED-GOOG-MOB-03: useGoogleOAuth fetches live clientId and redirectUri from GET /auth/google/config when redirect env is unset', async () => {
    delete process.env.EXPO_PUBLIC_GOOGLE_REDIRECT_URI;
    delete process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID;
    process.env.EXPO_PUBLIC_API_URL = 'https://nomadix-api-yz9y.onrender.com/api/v1';

    apiClient.get.mockResolvedValueOnce({
      clientId: '376382264791-efoi11lasqu9c3cmv43fdpeoehlebaai.apps.googleusercontent.com',
      redirectUri: 'https://nomadix-web.onrender.com/auth/google/callback',
      configured: true,
    });

    WebBrowser.openAuthSessionAsync.mockResolvedValueOnce({
      type: 'success',
      url: 'nomadix://oauthredirect?code=4%2F0A_remote_cfg_code',
    });

    const { useGoogleOAuth } = require('../../../src/utils/googleAuth.util');
    const { promptGoogleSignIn } = useGoogleOAuth();
    const res = await promptGoogleSignIn();

    expect(apiClient.get).toHaveBeenCalledWith('/auth/google/config', expect.any(Object));
    expect(res).toEqual(
      expect.objectContaining({
        cancelled: false,
        code: '4/0A_remote_cfg_code',
        redirectUri: 'https://nomadix-web.onrender.com/auth/google/callback',
      })
    );
  });
});
