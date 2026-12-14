const request = require('supertest');
const app = require('../../src/app');

// Minimal valid 1x1 transparent PNG data URI
const TINY_PNG_DATA_URI =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

describe('TD-143 Backend RED: Profile Avatar Upload/Persistence & Web Exact Expense Payload', () => {
  let token;
  let userId;

  beforeAll(async () => {
    const loginRes = await request(app).post('/api/v1/auth/login').send({
      email: 'traveler@nomadix.vn',
      password: 'CorrectPassword2026!',
    });
    expect(loginRes.status).toBe(200);
    token = loginRes.body.data.accessToken;
    userId = loginRes.body.data.user.id;
  });

  test('RED-TD143-BE-01: PUT /api/v1/auth/profile uploads avatarFileData and persists avatarUrl cleanly', async () => {
    const uploadRes = await request(app)
      .put('/api/v1/auth/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({
        avatarFileData: TINY_PNG_DATA_URI,
      });

    expect(uploadRes.status).toBe(200);
    expect(uploadRes.body.success).toBe(true);
    expect(typeof uploadRes.body.data.user.avatarUrl).toBe('string');
    expect(uploadRes.body.data.user.avatarUrl.length).toBeGreaterThan(8);

    const directUrl = 'https://cdn.nomadix.app/avatars/u-custom-143.jpg';
    const urlRes = await request(app)
      .put('/api/v1/auth/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({
        avatarUrl: directUrl,
      });

    expect(urlRes.status).toBe(200);
    expect(urlRes.body.data.user.avatarUrl).toBe(directUrl);

    // Re-login confirms avatar_url persisted
    const reLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'traveler@nomadix.vn',
      password: 'CorrectPassword2026!',
    });
    expect(reLogin.status).toBe(200);
    expect(reLogin.body.data.user.avatarUrl).toBe(directUrl);
  });

  test('RED-TD143-BE-02: POST /api/v1/trips/:tripId/expenses handles EXACT split when both participants and splits arrays are sent (Web payload)', async () => {
    const friendId = '00000000-0000-4000-8000-000000000143';
    const res = await request(app)
      .post('/api/v1/trips/trip-exact-web-143/expenses')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Seafood Dinner',
        amount: 300000,
        currency: 'VND',
        category: 'FOOD',
        splitStrategy: 'exact',
        payerId: userId,
        participants: [userId, friendId],
        splits: [
          { userId, amount: 200000 },
          { userId: friendId, amount: 100000 },
        ],
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.expense.title).toBe('Seafood Dinner');
    expect(res.body.data.expense.splits).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ userId, splitAmount: 200000 }),
        expect.objectContaining({ userId: friendId, splitAmount: 100000 }),
      ])
    );
  });
});
