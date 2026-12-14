const request = require('supertest');
const app = require('../../src/app');

describe('TD-136 Backend RED: POST /api/v1/auth/refresh (Refresh Token Rotation)', () => {
  const credentials = {
    email: 'traveler@nomadix.vn',
    password: 'CorrectPassword2026!',
  };

  test('RED-TD136-BE-01: Valid refreshToken returns 200 with a fresh accessToken, rotated refreshToken, and user profile', async () => {
    const loginRes = await request(app).post('/api/v1/auth/login').send(credentials);
    expect(loginRes.status).toBe(200);
    const oldRefresh = loginRes.body.data.refreshToken;
    expect(oldRefresh).toBeTruthy();

    const refreshRes = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: oldRefresh });

    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.success).toBe(true);
    expect(refreshRes.body.data.accessToken).toBeTruthy();
    expect(refreshRes.body.data.refreshToken).toBeTruthy();
    expect(refreshRes.body.data.refreshToken).not.toBe(oldRefresh);
    expect(refreshRes.body.data.user.email).toBe(credentials.email);

    // Fresh accessToken works immediately on protected endpoints
    const tripsRes = await request(app)
      .get('/api/v1/itineraries')
      .set('Authorization', `Bearer ${refreshRes.body.data.accessToken}`);
    expect(tripsRes.status).toBe(200);
  });

  test('RED-TD136-BE-02: Reusing a rotated/revoked or unknown refreshToken returns 401 INVALID_REFRESH_TOKEN', async () => {
    const loginRes = await request(app).post('/api/v1/auth/login').send(credentials);
    const firstRefresh = loginRes.body.data.refreshToken;

    const okRes = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: firstRefresh });
    expect(okRes.status).toBe(200);

    // Reusing the already-rotated token must fail with 401
    const replayRes = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: firstRefresh });
    expect(replayRes.status).toBe(401);
    expect(replayRes.body.success).toBe(false);
    expect(replayRes.body.error.code).toBe('INVALID_REFRESH_TOKEN');
  });
});
