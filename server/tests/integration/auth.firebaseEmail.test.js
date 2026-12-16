const request = require('supertest');
const app = require('../../src/app');
const otpService = require('../../src/services/otp.service');

describe('TDD RED (TD-152): Real Firebase Auth Email Verification Integration', () => {
  const originalFetch = global.fetch;
  const originalFirebaseKey = process.env.FIREBASE_API_KEY;

  beforeEach(() => {
    otpService.clearAll();
    global.fetch = jest.fn();
    process.env.FIREBASE_API_KEY = 'AIzaSyTestFirebaseKey123456';
  });

  afterEach(() => {
    global.fetch = originalFetch;
    if (originalFirebaseKey === undefined) delete process.env.FIREBASE_API_KEY;
    else process.env.FIREBASE_API_KEY = originalFirebaseKey;
    jest.clearAllMocks();
  });

  test('RED-FB-EMAIL-01: POST /api/v1/auth/send-otp (type=email) uses Firebase Auth REST to send real verification link, omits devOtp, and blocks existing emails with 409', async () => {
    const newEmail = `fb.verify.${Date.now()}@gmail.com`;

    // 1. accounts:signUp
    global.fetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        idToken: 'fb-id-token-001',
        email: newEmail,
        localId: 'fb-uid-001',
      }),
    });
    // 2. accounts:lookup (not yet verified)
    global.fetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        users: [{ localId: 'fb-uid-001', email: newEmail, emailVerified: false }],
      }),
    });
    // 3. accounts:sendOobCode (VERIFY_EMAIL)
    global.fetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ email: newEmail }),
    });

    const res = await request(app).post('/api/v1/auth/send-otp').send({
      identifier: newEmail,
      type: 'email',
    });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.mode).toBe('FIREBASE_EMAIL_LINK');
    expect(res.body.data.providerMode).toBe('FIREBASE_LIVE');
    expect(res.body.data.devOtp).toBeUndefined();
    expect(res.body.data.alreadyVerified).toBe(false);

    // Must have called Firebase Identity Toolkit endpoints
    expect(global.fetch.mock.calls[0][0]).toContain('identitytoolkit.googleapis.com/v1/accounts:signUp');
    expect(global.fetch.mock.calls[2][0]).toContain('identitytoolkit.googleapis.com/v1/accounts:sendOobCode');
    const oobBody = JSON.parse(global.fetch.mock.calls[2][1].body);
    expect(oobBody.requestType).toBe('VERIFY_EMAIL');
    expect(oobBody.idToken).toBe('fb-id-token-001');

    // Already-registered email must be rejected with 409 before hitting Firebase
    const conflictRes = await request(app).post('/api/v1/auth/send-otp').send({
      identifier: 'abc@gmail.com',
      type: 'email',
    });
    expect(conflictRes.status).toBe(409);
    expect(conflictRes.body.error?.code).toBe('EMAIL_ALREADY_EXISTS');
  });

  test('RED-FB-EMAIL-02: POST /api/v1/auth/email-verification/verify returns 400 EMAIL_NOT_VERIFIED when Firebase emailVerified is still false', async () => {
    const unverifiedEmail = `fb.pending.${Date.now()}@gmail.com`;

    // 1. accounts:signInWithPassword
    global.fetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ idToken: 'fb-id-token-unverified', email: unverifiedEmail }),
    });
    // 2. accounts:lookup -> emailVerified: false
    global.fetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        users: [{ email: unverifiedEmail, emailVerified: false }],
      }),
    });

    const res = await request(app).post('/api/v1/auth/email-verification/verify').send({
      email: unverifiedEmail,
    });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error?.code).toBe('EMAIL_NOT_VERIFIED');
  });

  test('RED-FB-EMAIL-03: POST /api/v1/auth/email-verification/verify issues signed verificationToken when Firebase confirms emailVerified=true, and POST /api/v1/auth/register verifies it', async () => {
    const verifiedEmail = `fb.confirmed.${Date.now()}@gmail.com`;

    // 1. accounts:signInWithPassword
    global.fetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ idToken: 'fb-id-token-verified', email: verifiedEmail }),
    });
    // 2. accounts:lookup -> emailVerified: true
    global.fetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        users: [{ email: verifiedEmail, emailVerified: true }],
      }),
    });

    const verifyRes = await request(app).post('/api/v1/auth/email-verification/verify').send({
      email: verifiedEmail,
    });

    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.success).toBe(true);
    expect(verifyRes.body.data.verified).toBe(true);
    expect(verifyRes.body.data.verificationToken).toBeTruthy();

    // Forged / mismatched emailVerificationToken must fail with 400
    const badRegRes = await request(app).post('/api/v1/auth/register').send({
      fullName: 'Hacker User',
      email: `different.${Date.now()}@gmail.com`,
      password: 'ValidPassword@2026!',
      emailVerificationToken: verifyRes.body.data.verificationToken,
    });
    expect(badRegRes.status).toBe(400);
    expect(badRegRes.body.error?.code).toBe('INVALID_EMAIL_VERIFICATION');

    // Matching email + valid emailVerificationToken succeeds with isEmailVerified: true
    const okRegRes = await request(app).post('/api/v1/auth/register').send({
      fullName: 'Verified Firebase Traveler',
      email: verifiedEmail,
      password: 'ValidPassword@2026!',
      emailVerificationToken: verifyRes.body.data.verificationToken,
    });
    expect(okRegRes.status).toBe(201);
    expect(okRegRes.body.success).toBe(true);
    expect(okRegRes.body.data.user.email).toBe(verifiedEmail);
    expect(okRegRes.body.data.user.isEmailVerified).toBe(true);
  });
});
