const request = require('supertest');
const app = require('../../src/app');
const otpService = require('../../src/services/otp.service');
const userRepository = require('../../src/repositories/user.repository');

describe('Phase 3 TDD RED: Phone Number Password Reset Flow (E.164 + OTP + Reset Token)', () => {
  const testEmail = `reset.phone.${Date.now()}@nomadix.vn`;
  const testPhoneLocal = '0912345678';
  const testPhoneE164 = '+84912345678';
  const oldPassword = 'OldPassword1!';
  const newPassword = 'NewPassword9@';

  beforeAll(async () => {
    otpService.clearAll();
    const res = await request(app).post('/api/v1/auth/register').send({
      email: testEmail,
      password: oldPassword,
      fullName: 'Phone Reset Tester',
      phoneNumber: testPhoneE164,
    });
    expect(res.status).toBe(201);
  });

  beforeEach(() => {
    otpService.clearAll();
  });

  test('RED-RESET-01: Request -> Verify OTP -> Reset Password using E.164 or local VN phone number, revoking old sessions and enforcing single-use token', async () => {
    // Step 1: Request reset OTP using local VN format (0912345678 -> normalized to +84912345678)
    const reqRes = await request(app)
      .post('/api/v1/auth/forgot-password/request')
      .send({ phoneNumber: testPhoneLocal });

    expect(reqRes.status).toBe(200);
    expect(reqRes.body.success).toBe(true);
    expect(reqRes.body.data.phoneNumber).toBe(testPhoneE164);
    expect(reqRes.body.data.devOtp).toMatch(/^\d{6}$/);

    // Step 2: Verify OTP -> receives single-use resetToken
    const verifyRes = await request(app)
      .post('/api/v1/auth/forgot-password/verify')
      .send({
        phoneNumber: testPhoneE164,
        otp: reqRes.body.data.devOtp,
      });

    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.success).toBe(true);
    expect(typeof verifyRes.body.data.resetToken).toBe('string');
    expect(verifyRes.body.data.resetToken.length).toBeGreaterThanOrEqual(24);

    // Step 3: Reset Password with resetToken
    const resetRes = await request(app)
      .post('/api/v1/auth/forgot-password/reset')
      .send({
        resetToken: verifyRes.body.data.resetToken,
        newPassword,
      });

    expect(resetRes.status).toBe(200);
    expect(resetRes.body.success).toBe(true);

    // Replay of same resetToken MUST fail (single-use)
    const replayRes = await request(app)
      .post('/api/v1/auth/forgot-password/reset')
      .send({
        resetToken: verifyRes.body.data.resetToken,
        newPassword: 'AnotherPassword2@',
      });
    expect(replayRes.status).toBe(400);

    // Login with old password MUST fail
    const oldLoginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: testEmail, password: oldPassword });
    expect(oldLoginRes.status).toBe(401);

    // Login with NEW password MUST succeed
    const newLoginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: testEmail, password: newPassword });
    expect(newLoginRes.status).toBe(200);
    expect(newLoginRes.body.data.accessToken).toBeTruthy();
  });

  test('RED-RESET-02: Unknown phone returns 404, invalid OTP returns 400, weak password returns 400', async () => {
    const notFound = await request(app)
      .post('/api/v1/auth/forgot-password/request')
      .send({ phoneNumber: '+84999888777' });
    expect(notFound.status).toBe(404);

    const badOtp = await request(app)
      .post('/api/v1/auth/forgot-password/verify')
      .send({ phoneNumber: testPhoneE164, otp: '000000' });
    expect(badOtp.status).toBe(400);

    const weakPwd = await request(app)
      .post('/api/v1/auth/forgot-password/reset')
      .send({ resetToken: 'some-token-value-1234567890', newPassword: 'weak' });
    expect(weakPwd.status).toBe(400);
  });

  test('RED-RESET-03: UserRepository supports findByPhoneNumber and updatePassword', async () => {
    expect(typeof userRepository.findByPhoneNumber).toBe('function');
    expect(typeof userRepository.updatePassword).toBe('function');
    const found = await userRepository.findByPhoneNumber(testPhoneE164);
    expect(found).toBeTruthy();
    expect(found.email).toBe(testEmail);
  });

  test('RED-RESET-DEFAULT-OTP-01: Uses fixed default OTP 123456 for phone verification until SMS_PROVIDER_API_KEY is configured', async () => {
    const prevKey = process.env.SMS_PROVIDER_API_KEY;
    delete process.env.SMS_PROVIDER_API_KEY;
    try {
      const reqRes = await request(app)
        .post('/api/v1/auth/forgot-password/request')
        .send({ phoneNumber: testPhoneE164 });
      expect(reqRes.status).toBe(200);
      expect(reqRes.body.data.devOtp).toBe('123456');

      const verifyRes = await request(app)
        .post('/api/v1/auth/forgot-password/verify')
        .send({ phoneNumber: testPhoneE164, otp: '123456' });
      expect(verifyRes.status).toBe(200);
      expect(verifyRes.body.data.resetToken).toBeTruthy();
    } finally {
      if (prevKey !== undefined) process.env.SMS_PROVIDER_API_KEY = prevKey;
    }
  });

  test('RED-RESET-PHONE-WHITESPACE-01: PG lookup strips whitespace/dashes so "+84 788551709" matches "+84788551709"', async () => {
    const queries = [];
    const mockPool = {
      query: jest.fn(async (sql, params) => {
        queries.push({ sql: String(sql), params });
        return {
          rows: [
            {
              id: 'u-space-phone',
              email: 'ducnv1792005@gmail.com',
              phone_number: '+84 788551709',
              role: 'traveler',
            },
          ],
        };
      }),
    };

    userRepository.setPool(mockPool);
    try {
      const found = await userRepository.findByPhoneNumber('+84788551709');
      expect(found).toBeTruthy();
      expect(queries.length).toBe(1);
      expect(queries[0].sql).toMatch(/REGEXP_REPLACE/i);
    } finally {
      userRepository.setPool(null);
    }
  });
});
