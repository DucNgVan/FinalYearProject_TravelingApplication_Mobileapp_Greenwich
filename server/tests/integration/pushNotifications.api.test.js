const request = require('supertest');
const app = require('../../src/app');
const { generateAccessToken } = require('../../src/services/token.service');
const notificationService = require('../../src/services/notification.service');

describe('TD-126 RED: Native Push Notifications (Expo Push API + Device Token Registry)', () => {
  const originalFetch = global.fetch;
  let userToken;
  const userId = `u-push-${Date.now()}`;

  beforeAll(() => {
    userToken = generateAccessToken({
      userId,
      email: 'push@nomadix.app',
      role: 'traveler',
    });
  });

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  test('RED-PUSH-01: POST /api/v1/notifications/push-token registers a valid Expo push token and rejects malformed tokens (400)', async () => {
    const badRes = await request(app)
      .post('/api/v1/notifications/push-token')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ token: 'not-a-valid-token', platform: 'ios' });
    expect(badRes.status).toBe(400);

    const okRes = await request(app)
      .post('/api/v1/notifications/push-token')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        token: 'ExponentPushToken[NomadixTestToken001]',
        platform: 'ios',
        deviceName: 'iPhone 16 Pro',
      });
    expect(okRes.status).toBe(201);
    expect(okRes.body.success).toBe(true);
    expect(okRes.body.data.token).toBe('ExponentPushToken[NomadixTestToken001]');
    expect(okRes.body.data.platform).toBe('ios');
  });

  test('RED-PUSH-02: notificationService.createAndEmitNotification automatically dispatches Expo Push payload for registered device tokens', async () => {
    const pushProvider = require('../../src/providers/push.provider');
    const spy = jest.spyOn(pushProvider, 'sendExpoPush').mockResolvedValue({
      sent: 1,
      failed: 0,
      tickets: [{ status: 'ok', id: 'expo-ticket-001' }],
    });

    const created = await notificationService.createAndEmitNotification({
      userId,
      type: 'FLIGHT',
      title: 'Flight Confirmed',
      message: 'Your flight ZRH -> DAD is ticketed!',
      metadata: { pnr: 'NX8899' },
    });

    expect(created).toBeTruthy();
    expect(spy).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({
          to: 'ExponentPushToken[NomadixTestToken001]',
          title: 'Flight Confirmed',
          body: 'Your flight ZRH -> DAD is ticketed!',
        }),
      ])
    );
  });

  test('RED-PUSH-03: pushProvider.sendExpoPush calls Expo Push REST endpoint with proper headers and batch payload', async () => {
    const pushProvider = require('../../src/providers/push.provider');
    const mockFetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ data: [{ status: 'ok', id: 'ticket-abc' }] }),
    });
    global.fetch = mockFetch;

    const result = await pushProvider.sendExpoPush([
      {
        to: 'ExponentPushToken[NomadixBatch001]',
        title: 'Squad Chat',
        body: 'Meet at 08:00',
        data: { tripId: 'trip-1' },
      },
    ]);

    expect(result.sent).toBe(1);
    expect(mockFetch).toHaveBeenCalledWith(
      'https://exp.host/--/api/v2/push/send',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'Content-Type': 'application/json',
        }),
      })
    );
  });

  test('RED-PUSH-04: DELETE /api/v1/notifications/push-token unregisters the device token cleanly', async () => {
    const delRes = await request(app)
      .delete('/api/v1/notifications/push-token')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ token: 'ExponentPushToken[NomadixTestToken001]' });

    expect(delRes.status).toBe(200);
    expect(delRes.body.success).toBe(true);
    expect(delRes.body.data.removed).toBe(true);
  });
});
