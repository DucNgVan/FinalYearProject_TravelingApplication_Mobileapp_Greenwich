const request = require('supertest');
const app = require('../../src/app');

describe('TDD RED: Real Google OAuth Verification, Profile Persistence & Real Card Enforcement', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    global.fetch = jest.fn();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    jest.clearAllMocks();
  });

  test('RED-GOOG-REAL-01: POST /api/v1/auth/google with verifyReal rejects invalid/forged Google token with 401', async () => {
    global.fetch.mockResolvedValueOnce({
      ok: false,
      status: 400,
      json: async () => ({ error_description: 'Invalid Value' }),
    });

    const res = await request(app)
      .post('/api/v1/auth/google')
      .send({
        idToken: 'forged-invalid-google-token',
        verifyReal: true,
      });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.error?.code).toBe('INVALID_GOOGLE_TOKEN');
  });

  test('RED-GOOG-REAL-02: POST /api/v1/auth/google verifies real Google idToken/accessToken against Google API and ignores spoofed profile', async () => {
    const verifiedEmail = `verified.real.${Date.now()}@gmail.com`;
    global.fetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        sub: 'google-sub-999',
        email: verifiedEmail,
        email_verified: 'true',
        name: 'Verified Google User',
        picture: 'https://lh3.googleusercontent.com/verified-avatar',
        aud: process.env.GOOGLE_CLIENT_ID || '1087387228323-0krktp3url0h8eheeogi7qq31e5ar4f0.apps.googleusercontent.com',
      }),
    });

    const res = await request(app)
      .post('/api/v1/auth/google')
      .send({
        idToken: 'eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.real-google-token.sig',
        verifyReal: true,
        profile: {
          email: 'spoofed@evil.com',
          fullName: 'Spoofed Attacker',
        },
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.email).toBe(verifiedEmail);
    expect(res.body.data.user.fullName).toBe('Verified Google User');
    expect(res.body.data.user.avatarUrl).toBe('https://lh3.googleusercontent.com/verified-avatar');
  });

  test('RED-PROFILE-PUT-01: PUT /api/v1/auth/profile persists updated fullName, phoneNumber, and dateOfBirth', async () => {
    const email = `profile.sync.${Date.now()}@example.com`;
    const regRes = await request(app)
      .post('/api/v1/auth/register')
      .send({
        email,
        password: 'Password1!',
        fullName: 'Old Name',
        phoneNumber: '0900000001',
        dateOfBirth: '1999-01-01',
      });

    expect(regRes.status).toBe(201);
    const token = regRes.body.data.accessToken;

    const updateRes = await request(app)
      .put('/api/v1/auth/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({
        fullName: 'Updated Traveler Name',
        phoneNumber: '0988777666',
        dateOfBirth: '2001-05-20',
      });

    expect(updateRes.status).toBe(200);
    expect(updateRes.body.success).toBe(true);
    expect(updateRes.body.data.user.fullName).toBe('Updated Traveler Name');
    expect(updateRes.body.data.user.phoneNumber).toBe('0988777666');
    expect(updateRes.body.data.user.dateOfBirth).toBe('2001-05-20');

    // Re-login to verify persisted values
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password: 'Password1!' });

    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.user.fullName).toBe('Updated Traveler Name');
    expect(loginRes.body.data.user.phoneNumber).toBe('0988777666');
    expect(loginRes.body.data.user.dateOfBirth).toBe('2001-05-20');
  });

  test('RED-PAY-CARD-BE-01: POST /api/v1/payments/create-intent rejects CREDIT_CARD checkout without a real 4-digit cardLast4', async () => {
    const email = `pay.card.${Date.now()}@example.com`;
    const regRes = await request(app)
      .post('/api/v1/auth/register')
      .send({
        email,
        password: 'Password1!',
        fullName: 'Card Tester',
      });
    const token = regRes.body.data.accessToken;

    const res = await request(app)
      .post('/api/v1/payments/create-intent')
      .set('Authorization', `Bearer ${token}`)
      .send({
        bookingType: 'HOTEL',
        amount: 2500000,
        currency: 'VND',
        paymentMethod: 'CREDIT_CARD',
      });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error?.code).toBe('PAYMENT_CARD_REQUIRED');
  });

  test('RED-GOOG-CB-01: GET /api/v1/auth/google/callback returns 200 HTML relay redirecting OAuth token back to mobile app', async () => {
    const res = await request(app).get('/api/v1/auth/google/callback');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/html/i);
    expect(res.text).toContain('nomadix://oauthredirect');
    expect(res.text).toContain('window.location.hash');
  });
});
