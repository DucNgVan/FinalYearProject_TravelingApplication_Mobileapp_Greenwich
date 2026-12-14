const otpService = require('../../../src/services/otp.service');

describe('TD-126 RED: SMS OTP Provider Adapter (Twilio / HTTP Webhook / Sandbox Fallback)', () => {
  const originalEnv = { ...process.env };
  const originalFetch = global.fetch;

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.SMS_PROVIDER;
    delete process.env.TWILIO_ACCOUNT_SID;
    delete process.env.TWILIO_AUTH_TOKEN;
    delete process.env.TWILIO_FROM_NUMBER;
    delete process.env.SMS_PROVIDER_API_KEY;
    delete process.env.SMS_PROVIDER_URL;
    otpService.clearAll();
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  test('RED-SMS-01: smsProvider dispatches live Twilio Messages API with Basic Auth and E.164 recipient when TWILIO_* env vars are set', async () => {
    const smsProvider = require('../../../src/providers/sms.provider');
    process.env.SMS_PROVIDER = 'twilio';
    process.env.TWILIO_ACCOUNT_SID = 'AC_test_sid_123';
    process.env.TWILIO_AUTH_TOKEN = 'twilio_secret_token_456';
    process.env.TWILIO_FROM_NUMBER = '+15005550006';

    const mockFetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({ sid: 'SM_test_999', status: 'queued' }),
    });
    global.fetch = mockFetch;

    const result = await smsProvider.sendOtpSms({
      to: '+84912345678',
      code: '482910',
      expiresInSeconds: 300,
    });

    expect(result.delivered).toBe(true);
    expect(result.mode).toBe('LIVE');
    expect(result.provider).toBe('TWILIO');
    expect(result.messageId).toBe('SM_test_999');
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, options] = mockFetch.mock.calls[0];
    expect(url).toBe('https://api.twilio.com/2010-04-01/Accounts/AC_test_sid_123/Messages.json');
    expect(options.method).toBe('POST');
    expect(options.headers.Authorization).toMatch(/^Basic /);
    expect(String(options.body)).toContain('To=%2B84912345678');
    expect(String(options.body)).toContain('482910');
  });

  test('RED-SMS-02: smsProvider dispatches live HTTP webhook SMS when SMS_PROVIDER_API_KEY and SMS_PROVIDER_URL are configured', async () => {
    const smsProvider = require('../../../src/providers/sms.provider');
    process.env.SMS_PROVIDER_API_KEY = 'esms_live_key_789';
    process.env.SMS_PROVIDER_URL = 'https://sms.example.vn/v1/send';

    const mockFetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ id: 'msg-esms-01', accepted: true }),
    });
    global.fetch = mockFetch;

    const result = await smsProvider.sendOtpSms({
      to: '+84987654321',
      code: '739104',
      expiresInSeconds: 300,
    });

    expect(result.delivered).toBe(true);
    expect(result.mode).toBe('LIVE');
    expect(result.provider).toBe('HTTP_WEBHOOK');
    expect(mockFetch).toHaveBeenCalledWith(
      'https://sms.example.vn/v1/send',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer esms_live_key_789',
        }),
      })
    );
  });

  test('RED-SMS-03: smsProvider cleanly returns SANDBOX mode without throwing when no live SMS credentials exist', async () => {
    const smsProvider = require('../../../src/providers/sms.provider');

    const result = await smsProvider.sendOtpSms({
      to: '+84901234567',
      code: '123456',
      expiresInSeconds: 300,
    });

    expect(result.delivered).toBe(false);
    expect(result.mode).toBe('SANDBOX');
    expect(result.provider).toBe('SANDBOX_FALLBACK');
  });

  test('RED-SMS-04: otpService.generateAndStoreOtp invokes smsProvider for phone OTPs and returns deliveryChannel + providerMode', async () => {
    const smsProvider = require('../../../src/providers/sms.provider');
    process.env.TWILIO_ACCOUNT_SID = 'AC_otp_live';
    process.env.TWILIO_AUTH_TOKEN = 'tok_otp_live';
    process.env.TWILIO_FROM_NUMBER = '+15005550006';

    const spy = jest.spyOn(smsProvider, 'sendOtpSms').mockResolvedValue({
      delivered: true,
      mode: 'LIVE',
      provider: 'TWILIO',
      messageId: 'SM_live_otp',
    });

    const res = await otpService.generateAndStoreOtp('+84909998877', 'phone');

    expect(spy).toHaveBeenCalledWith(
      expect.objectContaining({
        to: '+84909998877',
        code: expect.stringMatching(/^\d{6}$/),
      })
    );
    expect(res.providerMode).toBe('LIVE');
    expect(res.deliveryChannel).toBe('SMS_TWILIO');
  });
});
