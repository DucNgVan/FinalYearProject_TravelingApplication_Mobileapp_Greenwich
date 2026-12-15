const request = require('supertest');
const app = require('../../src/app');

describe('Integration Test: Google OAuth 2.0 Auth Endpoint (POST /api/v1/auth/google)', () => {
  test('RED-GOOG-BE-01: should return 400 Bad Request when idToken is missing', async () => {
    const res = await request(app)
      .post('/api/v1/auth/google')
      .send({});

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  test('RED-GOOG-BE-02: should register new user via Google token/profile and return 200 with tokens and user profile', async () => {
    const testGoogleEmail = `google.user.${Date.now()}@gmail.com`;
    const res = await request(app)
      .post('/api/v1/auth/google')
      .send({
        idToken: 'mock-google-id-token-valid',
        profile: {
          email: testGoogleEmail,
          fullName: 'Google Traveler',
          photoUrl: 'https://lh3.googleusercontent.com/a/default-avatar',
        },
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toBeDefined();
    expect(res.body.data.user.email).toBe(testGoogleEmail);
    expect(res.body.data.user.fullName).toBe('Google Traveler');
    expect(res.body.data.user.avatarUrl).toBe('https://lh3.googleusercontent.com/a/default-avatar');
    expect(res.body.data.user.isEmailVerified).toBe(true);
    expect(res.body.data.accessToken).toBeDefined();
    expect(res.body.data.refreshToken).toBeDefined();
  });

  test('RED-GOOG-AVATAR-01: should return user.avatarUrl extracted from picture field', async () => {
    const avatarEmail = `avatar.user.${Date.now()}@gmail.com`;
    const avatarUrl = 'https://lh3.googleusercontent.com/a/ACg8ocK-real-google-photo';
    const res = await request(app)
      .post('/api/v1/auth/google')
      .send({
        idToken: 'mock-google-id-token-avatar',
        profile: {
          email: avatarEmail,
          name: 'Real Google Traveler',
          picture: avatarUrl,
        },
      });

    expect(res.status).toBe(200);
    expect(res.body.data.user.email).toBe(avatarEmail);
    expect(res.body.data.user.fullName).toBe('Real Google Traveler');
    expect(res.body.data.user.avatarUrl).toBe(avatarUrl);
  });

  test('RED-GOOG-UPDATE-02: should preserve existing Nomadix fullName while refreshing uncustomized Google-hosted avatar', async () => {
    const updatingEmail = `update.user.${Date.now()}@gmail.com`;
    // Initial login
    await request(app)
      .post('/api/v1/auth/google')
      .send({
        idToken: 'token-initial',
        profile: {
          email: updatingEmail,
          fullName: 'Initial Name',
          photoUrl: 'https://lh3.googleusercontent.com/old-avatar',
        },
      });

    // Second login with different Google name and updated Google-hosted photo
    const updatedRes = await request(app)
      .post('/api/v1/auth/google')
      .send({
        idToken: 'token-updated',
        profile: {
          email: updatingEmail,
          fullName: 'Different Google Name',
          photoUrl: 'https://lh3.googleusercontent.com/new-avatar',
        },
      });

    expect(updatedRes.status).toBe(200);
    // Existing Nomadix full_name is preserved as Single Source of Truth
    expect(updatedRes.body.data.user.fullName).toBe('Initial Name');
    // Uncustomized Google-hosted avatar can safely refresh to latest Google photo
    expect(updatedRes.body.data.user.avatarUrl).toBe('https://lh3.googleusercontent.com/new-avatar');
  });

  test('RED-SYNC-01: Google login NEVER overwrites custom Nomadix avatarUrl/fullName and returns identical user profile shape as Email/Password login', async () => {
    const syncEmail = `sync.same.${Date.now()}@gmail.com`;
    const password = 'SyncPassword@2026!';

    // 1. Register with email/password
    const regRes = await request(app).post('/api/v1/auth/register').send({
      email: syncEmail,
      password,
      fullName: 'Duc Nomadix Custom',
      phoneNumber: '+84788551709',
    });
    expect(regRes.status).toBe(201);
    const accessToken = regRes.body.data.accessToken;

    // 2. Customize profile with R2 avatar URL
    const customAvatar = 'https://pub-f221d1e71c7047498ed6f79267e39802.r2.dev/avatars/duc-custom.jpg';
    const updRes = await request(app)
      .put('/api/v1/auth/profile')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        fullName: 'Duc Nomadix Custom',
        phoneNumber: '+84788551709',
        avatarUrl: customAvatar,
      });
    expect(updRes.status).toBe(200);
    expect(updRes.body.data.user.avatarUrl).toBe(customAvatar);

    // 3. Log in with Google using the SAME email (Google returns different name & googleusercontent photo)
    const googleRes = await request(app).post('/api/v1/auth/google').send({
      idToken: 'mock-google-sync-token',
      profile: {
        email: syncEmail,
        fullName: 'Google Default Name',
        picture: 'https://lh3.googleusercontent.com/a/ACg8oc-default-google-photo',
      },
    });
    expect(googleRes.status).toBe(200);

    // 4. Log in with Email/Password again
    const passRes = await request(app).post('/api/v1/auth/login').send({
      email: syncEmail,
      password,
    });
    expect(passRes.status).toBe(200);

    // Custom Nomadix name & R2 avatar MUST be preserved across BOTH methods
    expect(googleRes.body.data.user.fullName).toBe('Duc Nomadix Custom');
    expect(googleRes.body.data.user.avatarUrl).toBe(customAvatar);
    expect(passRes.body.data.user.fullName).toBe('Duc Nomadix Custom');
    expect(passRes.body.data.user.avatarUrl).toBe(customAvatar);

    // Canonical user profile fields MUST match 1:1 between Email/Password and Google login
    const canonicalKeys = [
      'id',
      'email',
      'fullName',
      'phoneNumber',
      'phone',
      'dateOfBirth',
      'avatarUrl',
      'role',
      'xp',
      'level',
      'isEmailVerified',
      'socialStatus',
    ];
    for (const key of canonicalKeys) {
      expect(googleRes.body.data.user[key]).toEqual(passRes.body.data.user[key]);
    }
  });

  test('RED-SYNC-02: Existing email/password user with empty avatar gets Google avatar backfilled while keeping their existing fullName', async () => {
    const backfillEmail = `backfill.${Date.now()}@gmail.com`;
    const regRes = await request(app).post('/api/v1/auth/register').send({
      email: backfillEmail,
      password: 'BackfillPassword@2026!',
      fullName: 'My Chosen Name',
    });
    expect(regRes.status).toBe(201);

    const googleRes = await request(app).post('/api/v1/auth/google').send({
      idToken: 'mock-google-backfill',
      profile: {
        email: backfillEmail,
        fullName: 'Google Name Should Not Overwrite',
        picture: 'https://lh3.googleusercontent.com/a/backfill-photo',
      },
    });
    expect(googleRes.status).toBe(200);
    expect(googleRes.body.data.user.fullName).toBe('My Chosen Name');
    expect(googleRes.body.data.user.avatarUrl).toBe('https://lh3.googleusercontent.com/a/backfill-photo');
  });

  test('RED-SYNC-03: GET /api/v1/auth/me requires Bearer token and returns latest canonical user profile from DB', async () => {
    const unauthRes = await request(app).get('/api/v1/auth/me');
    expect(unauthRes.status).toBe(401);

    const meEmail = `me.sync.${Date.now()}@gmail.com`;
    const regRes = await request(app).post('/api/v1/auth/register').send({
      email: meEmail,
      password: 'MePassword@2026!',
      fullName: 'Initial Me User',
    });
    const token = regRes.body.data.accessToken;

    await request(app)
      .put('/api/v1/auth/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({
        fullName: 'Updated On Phone',
        phoneNumber: '+84901234567',
        avatarUrl: 'https://pub-f221d1e71c7047498ed6f79267e39802.r2.dev/avatars/synced.jpg',
      });

    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${token}`);

    expect(meRes.status).toBe(200);
    expect(meRes.body.success).toBe(true);
    expect(meRes.body.data.user.email).toBe(meEmail);
    expect(meRes.body.data.user.fullName).toBe('Updated On Phone');
    expect(meRes.body.data.user.phoneNumber).toBe('+84901234567');
    expect(meRes.body.data.user.avatarUrl).toBe(
      'https://pub-f221d1e71c7047498ed6f79267e39802.r2.dev/avatars/synced.jpg'
    );
    expect(meRes.body.data.user.socialStatus).toBe('ACTIVE');
  });

  test('RED-GOOG-BE-03: should login existing user without duplicate registration error', async () => {
    const fixedGoogleEmail = `fixed.google.${Date.now()}@gmail.com`;

    // 1st login (creates user)
    const firstRes = await request(app)
      .post('/api/v1/auth/google')
      .send({
        idToken: 'mock-google-id-token-1',
        profile: {
          email: fixedGoogleEmail,
          fullName: 'Returning Traveler',
        },
      });
    expect(firstRes.status).toBe(200);
    const userId = firstRes.body.data.user.id;

    // 2nd login with same Google email (should log in successfully)
    const secondRes = await request(app)
      .post('/api/v1/auth/google')
      .send({
        idToken: 'mock-google-id-token-2',
        profile: {
          email: fixedGoogleEmail,
          fullName: 'Returning Traveler',
        },
      });

    expect(secondRes.status).toBe(200);
    expect(secondRes.body.success).toBe(true);
    expect(secondRes.body.data.user.id).toBe(userId);
    expect(secondRes.body.data.user.email).toBe(fixedGoogleEmail);
    expect(secondRes.body.data.accessToken).toBeDefined();
  });
});
