const request = require('supertest');
const app = require('../../src/app');

describe('TDD RED (TD-139): Web Google OAuth 2.0 Authorization Code Exchange & Multi-Client Audience Verification', () => {
  const originalFetch = global.fetch;
  const originalWebClientId = process.env.GOOGLE_WEB_CLIENT_ID;
  const originalWebClientSecret = process.env.GOOGLE_WEB_CLIENT_SECRET;
  const originalMobileClientId = process.env.GOOGLE_CLIENT_ID;

  beforeEach(() => {
    global.fetch = jest.fn();
    process.env.GOOGLE_CLIENT_ID =
      '1087387228323-0krktp3url0h8eheeogi7qq31e5ar4f0.apps.googleusercontent.com';
    process.env.GOOGLE_WEB_CLIENT_ID =
      '376382264791-efoi11lasqu9c3cmv43fdpeoehlebaai.apps.googleusercontent.com';
    process.env.GOOGLE_WEB_CLIENT_SECRET = 'test-web-client-secret-only';
  });

  afterEach(() => {
    global.fetch = originalFetch;
    if (originalWebClientId === undefined) delete process.env.GOOGLE_WEB_CLIENT_ID;
    else process.env.GOOGLE_WEB_CLIENT_ID = originalWebClientId;
    if (originalWebClientSecret === undefined) delete process.env.GOOGLE_WEB_CLIENT_SECRET;
    else process.env.GOOGLE_WEB_CLIENT_SECRET = originalWebClientSecret;
    if (originalMobileClientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID = originalMobileClientId;
    jest.clearAllMocks();
  });

  test('RED-GOOG-WEB-BE-01: POST /api/v1/auth/google exchanges authorization code with Google token endpoint using GOOGLE_WEB_CLIENT_ID + GOOGLE_WEB_CLIENT_SECRET and issues Nomadix tokens', async () => {
    const webEmail = `web.google.${Date.now()}@gmail.com`;

    // 1st fetch: POST https://oauth2.googleapis.com/token (code exchange)
    global.fetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        access_token: 'ya29.real-web-access-token',
        id_token: 'eyJhbGciOiJSUzI1NiJ9.web-id-token.sig',
        token_type: 'Bearer',
        expires_in: 3599,
      }),
    });

    // 2nd fetch: token verification against Google
    global.fetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        sub: 'google-web-sub-001',
        email: webEmail,
        email_verified: 'true',
        name: 'Duc Web Traveler',
        picture: 'https://lh3.googleusercontent.com/web-avatar.jpg',
        aud: process.env.GOOGLE_WEB_CLIENT_ID,
      }),
    });

    const res = await request(app).post('/api/v1/auth/google').send({
      code: '4/0AeaYSH_valid_auth_code_123',
      redirectUri: 'http://localhost:5173/auth/google/callback',
    });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.email).toBe(webEmail);
    expect(res.body.data.user.fullName).toBe('Duc Web Traveler');
    expect(res.body.data.user.avatarUrl).toBe('https://lh3.googleusercontent.com/web-avatar.jpg');
    expect(res.body.data.accessToken).toBeTruthy();
    expect(res.body.data.refreshToken).toBeTruthy();

    // Ensure token exchange called Google's official OAuth token endpoint with Web client secret
    expect(global.fetch).toHaveBeenCalledWith(
      'https://oauth2.googleapis.com/token',
      expect.objectContaining({
        method: 'POST',
      })
    );
    const tokenCallBody = String(global.fetch.mock.calls[0][1].body || '');
    expect(tokenCallBody).toContain('code=4%2F0AeaYSH_valid_auth_code_123');
    expect(tokenCallBody).toContain(`client_id=${encodeURIComponent(process.env.GOOGLE_WEB_CLIENT_ID)}`);
    expect(tokenCallBody).toContain('client_secret=test-web-client-secret-only');
    expect(tokenCallBody).toContain(
      `redirect_uri=${encodeURIComponent('http://localhost:5173/auth/google/callback')}`
    );
    expect(tokenCallBody).toContain('grant_type=authorization_code');
  });

  test('RED-GOOG-WEB-BE-02: POST /api/v1/auth/google rejects invalid or expired authorization code with 401 INVALID_GOOGLE_TOKEN', async () => {
    global.fetch.mockResolvedValueOnce({
      ok: false,
      status: 400,
      json: async () => ({
        error: 'invalid_grant',
        error_description: 'Bad Request',
      }),
    });

    const res = await request(app).post('/api/v1/auth/google').send({
      code: 'expired-or-used-code',
      redirectUri: 'http://localhost:5173/auth/google/callback',
    });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.error?.code).toBe('INVALID_GOOGLE_TOKEN');
  });

  test('RED-GOOG-WEB-BE-03: verifyReal accepts Web Client ID audience and rejects foreign unknown aud with 401', async () => {
    // Unknown audience must be rejected
    global.fetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        sub: 'google-foreign-sub',
        email: 'attacker@gmail.com',
        email_verified: 'true',
        name: 'Foreign Client User',
        aud: '999999999999-foreignclient.apps.googleusercontent.com',
      }),
    });

    const badRes = await request(app).post('/api/v1/auth/google').send({
      idToken: 'eyJhbGciOiJSUzI1NiJ9.foreign.sig',
      verifyReal: true,
    });

    expect(badRes.status).toBe(401);
    expect(badRes.body.error?.code).toBe('INVALID_GOOGLE_TOKEN');

    // Web Client ID audience must be accepted alongside Mobile Client ID
    const okEmail = `web.aud.ok.${Date.now()}@gmail.com`;
    global.fetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        sub: 'google-web-aud-ok',
        email: okEmail,
        email_verified: 'true',
        name: 'Web Audience OK',
        aud: process.env.GOOGLE_WEB_CLIENT_ID,
      }),
    });

    const okRes = await request(app).post('/api/v1/auth/google').send({
      idToken: 'eyJhbGciOiJSUzI1NiJ9.web-valid.sig',
      verifyReal: true,
    });

    expect(okRes.status).toBe(200);
    expect(okRes.body.data.user.email).toBe(okEmail);
  });

  test('RED-GOOG-CFG-BE-01: GET /api/v1/auth/google/config returns public GOOGLE_WEB_CLIENT_ID and never exposes clientSecret', async () => {
    const res = await request(app).get('/api/v1/auth/google/config');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.clientId).toBe(process.env.GOOGLE_WEB_CLIENT_ID);
    expect(res.body.data.clientSecret).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toContain('test-web-client-secret-only');
  });

  test('RED-GOOG-MOB-BE-01: GET /api/v1/auth/google/config returns redirectUri derived from WEB_APP_URL for mobile relay', async () => {
    const prevWebUrl = process.env.WEB_APP_URL;
    process.env.WEB_APP_URL = 'https://nomadix-web.onrender.com/';
    try {
      const res = await request(app).get('/api/v1/auth/google/config');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.redirectUri).toBe('https://nomadix-web.onrender.com/auth/google/callback');
    } finally {
      if (prevWebUrl === undefined) delete process.env.WEB_APP_URL;
      else process.env.WEB_APP_URL = prevWebUrl;
    }
  });
});
