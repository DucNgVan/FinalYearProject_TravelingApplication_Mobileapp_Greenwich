const crypto = require('crypto');
const request = require('supertest');
const app = require('../../../src/app');
const { generateAccessToken } = require('../../../src/services/token.service');

describe('TD-126 RED: Payment Gateway Providers (Stripe / VNPay HMAC-SHA512 / MoMo HMAC-SHA256) & Webhooks', () => {
  const originalEnv = { ...process.env };
  const originalFetch = global.fetch;

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.STRIPE_SECRET_KEY;
    delete process.env.STRIPE_WEBHOOK_SECRET;
    delete process.env.VNPAY_TMN_CODE;
    delete process.env.VNPAY_HASH_SECRET;
    delete process.env.MOMO_PARTNER_CODE;
    delete process.env.MOMO_ACCESS_KEY;
    delete process.env.MOMO_SECRET_KEY;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  test('RED-PAY-LIVE-01: paymentProvider calls live Stripe PaymentIntents API when STRIPE_SECRET_KEY is configured', async () => {
    const paymentProvider = require('../../../src/providers/payment.provider');
    process.env.STRIPE_SECRET_KEY = 'sk_test_nomadix_live_adapter';

    const mockFetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        id: 'pi_stripe_live_001',
        client_secret: 'pi_stripe_live_001_secret_xyz',
        status: 'requires_confirmation',
      }),
    });
    global.fetch = mockFetch;

    const res = await paymentProvider.createGatewayIntent({
      paymentMethod: 'STRIPE',
      amount: 1500000,
      currency: 'VND',
      transactionReference: 'NX-PAY-STRIPE-01',
      description: 'Flight SGN-HAN',
    });

    expect(res.providerMode).toBe('LIVE');
    expect(res.gatewayTransactionId).toBe('pi_stripe_live_001');
    expect(res.clientSecret).toBe('pi_stripe_live_001_secret_xyz');
    expect(mockFetch).toHaveBeenCalledWith(
      'https://api.stripe.com/v1/payment_intents',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer sk_test_nomadix_live_adapter',
        }),
      })
    );
  });

  test('RED-PAY-LIVE-02: paymentProvider generates a real HMAC-SHA512 signed VNPay checkout URL when VNPAY_* env vars are set', async () => {
    const paymentProvider = require('../../../src/providers/payment.provider');
    process.env.VNPAY_TMN_CODE = 'NOMADIX01';
    process.env.VNPAY_HASH_SECRET = 'VNPAY_SUPER_SECRET_KEY_2026';

    const res = await paymentProvider.createGatewayIntent({
      paymentMethod: 'VNPAY',
      amount: 2450000,
      currency: 'VND',
      transactionReference: 'NX-PAY-VNP-01',
      description: 'Hotel Da Nang',
    });

    expect(res.providerMode).toBe('LIVE');
    expect(res.checkoutUrl).toContain('vnp_TmnCode=NOMADIX01');
    expect(res.checkoutUrl).toContain('vnp_TxnRef=NX-PAY-VNP-01');
    expect(res.checkoutUrl).toContain('vnp_SecureHash=');
    const parsedUrl = new URL(res.checkoutUrl);
    const secureHash = parsedUrl.searchParams.get('vnp_SecureHash');
    expect(secureHash).toMatch(/^[a-f0-9]{128}$/);
  });

  test('RED-PAY-LIVE-03: paymentProvider signs MoMo requests with HMAC-SHA256 when MOMO_* env vars are set', async () => {
    const paymentProvider = require('../../../src/providers/payment.provider');
    process.env.MOMO_PARTNER_CODE = 'MOMO_NOMADIX';
    process.env.MOMO_ACCESS_KEY = 'momo_access_123';
    process.env.MOMO_SECRET_KEY = 'momo_secret_456';

    const mockFetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        resultCode: 0,
        payUrl: 'https://test-payment.momo.vn/v2/gateway/pay?t=momo_tx_99',
        requestId: 'NX-PAY-MOMO-01',
      }),
    });
    global.fetch = mockFetch;

    const res = await paymentProvider.createGatewayIntent({
      paymentMethod: 'MOMO',
      amount: 890000,
      currency: 'VND',
      transactionReference: 'NX-PAY-MOMO-01',
      description: 'Squad Hotel Split',
    });

    expect(res.providerMode).toBe('LIVE');
    expect(res.checkoutUrl).toBe('https://test-payment.momo.vn/v2/gateway/pay?t=momo_tx_99');
    const [, options] = mockFetch.mock.calls[0];
    const body = JSON.parse(options.body);
    expect(body.signature).toMatch(/^[a-f0-9]{64}$/);
  });

  test('RED-PAY-LIVE-04: GET /api/v1/payments/capabilities reports live vs sandbox mode per payment gateway', async () => {
    const token = generateAccessToken({ userId: 'u-pay-cap', email: 'pay@nomadix.app', role: 'traveler' });
    process.env.VNPAY_TMN_CODE = 'NOMADIX01';
    process.env.VNPAY_HASH_SECRET = 'SECRET123';

    const res = await request(app)
      .get('/api/v1/payments/capabilities')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.gateways.VNPAY.mode).toBe('LIVE');
    expect(res.body.data.gateways.STRIPE.mode).toBe('SANDBOX');
    expect(res.body.data.gateways.MOMO.mode).toBe('SANDBOX');
  });

  test('RED-PAY-LIVE-05: POST /api/v1/payments/webhook rejects forged signatures (401) and marks intent SUCCESS on valid HMAC signature', async () => {
    const token = generateAccessToken({ userId: 'u-pay-hook', email: 'hook@nomadix.app', role: 'traveler' });
    process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test_nomadix_secret';

    const createRes = await request(app)
      .post('/api/v1/payments/create-intent')
      .set('Authorization', `Bearer ${token}`)
      .send({
        bookingType: 'FLIGHT',
        amount: 1200000,
        currency: 'VND',
        paymentMethod: 'STRIPE',
        cardLast4: '9012',
      });
    expect(createRes.status).toBe(201);
    const ref = createRes.body.data.paymentIntent.transactionReference;

    const payload = {
      provider: 'STRIPE',
      eventType: 'payment_intent.succeeded',
      transactionReference: ref,
    };

    const forgedRes = await request(app)
      .post('/api/v1/payments/webhook')
      .set('x-nomadix-signature', 'deadbeef_invalid_sig')
      .send(payload);
    expect(forgedRes.status).toBe(401);

    const validSig = crypto
      .createHmac('sha256', process.env.STRIPE_WEBHOOK_SECRET)
      .update(JSON.stringify(payload))
      .digest('hex');

    const okRes = await request(app)
      .post('/api/v1/payments/webhook')
      .set('x-nomadix-signature', validSig)
      .send(payload);

    expect(okRes.status).toBe(200);
    expect(okRes.body.success).toBe(true);
    expect(okRes.body.data.receipt.status).toBe('SUCCESS');
    expect(okRes.body.data.receipt.transactionReference).toBe(ref);
  });
});
