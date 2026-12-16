const crypto = require('crypto');
const request = require('supertest');
const app = require('../../src/app');
const { generateAccessToken } = require('../../src/services/token.service');

function signVnpayParams(params, hashSecret) {
  const sortedKeys = Object.keys(params)
    .filter((k) => k.startsWith('vnp_') && k !== 'vnp_SecureHash' && k !== 'vnp_SecureHashType')
    .sort();
  const signData = sortedKeys
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(String(params[k])).replace(/%20/g, '+')}`)
    .join('&');
  return crypto
    .createHmac('sha512', hashSecret)
    .update(Buffer.from(signData, 'utf-8'))
    .digest('hex');
}

describe('TDD RED (TD-153): PCI-DSS Tokenized Payment Cards Vault & Live VNPay Sandbox IPN/Return', () => {
  const originalEnv = { ...process.env };
  const userId = `u-card-${Date.now()}`;
  const userToken = generateAccessToken({
    userId,
    email: 'vnpay.tester@nomadix.app',
    role: 'traveler',
  });

  beforeEach(() => {
    process.env = { ...originalEnv };
    process.env.VNPAY_TMN_CODE = 'TESTTMN1';
    process.env.VNPAY_HASH_SECRET = 'TESTVNPAYSANDBOXSECRETKEY1234567';
    process.env.VNPAY_URL = 'https://sandbox.vnpaytest.vn/paymentv2/vpcpay.html';
    process.env.WEB_APP_URL = 'https://nomadix-web.onrender.com';
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  test('RED-CARD-BE-01: POST /api/v1/payments/cards rejects non-Luhn card numbers and expired cards with 400', async () => {
    const badLuhn = await request(app)
      .post('/api/v1/payments/cards')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        cardNumber: '4242 4242 4242 4241', // Fails Luhn checksum
        holderName: 'NGUYEN VAN DUC',
        expiryDate: '12/29',
      });
    expect(badLuhn.status).toBe(400);
    expect(badLuhn.body.error?.code).toBe('INVALID_CARD_NUMBER');

    const expired = await request(app)
      .post('/api/v1/payments/cards')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        cardNumber: '4242 4242 4242 4242',
        holderName: 'NGUYEN VAN DUC',
        expiryDate: '01/22',
      });
    expect(expired.status).toBe(400);
    expect(expired.body.error?.code).toBe('CARD_EXPIRED');
  });

  test('RED-CARD-BE-02: POST /api/v1/payments/cards stores PCI-DSS tokenized card without PAN/CVV and blocks duplicates with 409', async () => {
    const res = await request(app)
      .post('/api/v1/payments/cards')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        cardNumber: '4242 4242 4242 4242',
        holderName: 'Nguyen Van Duc',
        expiryDate: '12/29',
        cvv: '999', // Even if mistakenly sent, server MUST discard and never store/return CVV
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    const card = res.body.data.card;
    expect(card.id).toBeTruthy();
    expect(card.paymentToken).toMatch(/^tok_nx_/);
    expect(card.brand).toBe('VISA');
    expect(card.last4).toBe('4242');
    expect(card.expiryDate).toBe('12/29');
    expect(card.isDefault).toBe(true);
    // Strict PCI-DSS: NEVER leak full PAN or CVV in response
    expect(JSON.stringify(card)).not.toContain('4242424242424242');
    expect(JSON.stringify(card)).not.toContain('999');
    expect(card.cvv).toBeUndefined();

    // Duplicate card must be rejected with 409
    const dupRes = await request(app)
      .post('/api/v1/payments/cards')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        cardNumber: '4242424242424242',
        holderName: 'Nguyen Van Duc',
        expiryDate: '12/29',
      });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error?.code).toBe('CARD_ALREADY_EXISTS');
  });

  test('RED-CARD-BE-03: GET /cards, PATCH /cards/:id/default, DELETE /cards/:id atomically manage default cards', async () => {
    // Add second valid Luhn Mastercard (5555 5555 5555 4444 passes Luhn)
    const add2 = await request(app)
      .post('/api/v1/payments/cards')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        cardNumber: '5555 5555 5555 4444',
        holderName: 'NGUYEN VAN DUC',
        expiryDate: '08/30',
      });
    expect(add2.status).toBe(201);
    const card2Id = add2.body.data.card.id;
    expect(add2.body.data.card.brand).toBe('MASTERCARD');
    expect(add2.body.data.card.isDefault).toBe(false);

    // Switch default to card2
    const patchRes = await request(app)
      .patch(`/api/v1/payments/cards/${card2Id}/default`)
      .set('Authorization', `Bearer ${userToken}`);
    expect(patchRes.status).toBe(200);

    const listRes = await request(app)
      .get('/api/v1/payments/cards')
      .set('Authorization', `Bearer ${userToken}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.cards).toHaveLength(2);
    expect(listRes.body.data.cards.find((c) => c.id === card2Id)?.isDefault).toBe(true);
    expect(listRes.body.data.cards.filter((c) => c.isDefault)).toHaveLength(1);

    // Delete default card2 -> card1 automatically promoted to default
    const delRes = await request(app)
      .delete(`/api/v1/payments/cards/${card2Id}`)
      .set('Authorization', `Bearer ${userToken}`);
    expect(delRes.status).toBe(200);

    const afterDel = await request(app)
      .get('/api/v1/payments/cards')
      .set('Authorization', `Bearer ${userToken}`);
    expect(afterDel.body.data.cards).toHaveLength(1);
    expect(afterDel.body.data.cards[0].isDefault).toBe(true);
  });

  test('RED-VNPAY-BE-01: POST /api/v1/payments/create-intent (VNPAY) builds signed sandbox.vnpaytest.vn URL with GMT+7 dates, vnp_ExpireDate, ASCII OrderInfo & locale', async () => {
    const res = await request(app)
      .post('/api/v1/payments/create-intent')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        bookingType: 'FLIGHT',
        amount: 1850000,
        currency: 'VND',
        paymentMethod: 'VNPAY',
        locale: 'en',
        description: 'Vietnam Airlines SGN → DAD (VN118)',
      });

    expect(res.status).toBe(201);
    const intent = res.body.data.paymentIntent;
    expect(intent.providerMode).toBe('LIVE');
    expect(intent.checkoutUrl).toContain('https://sandbox.vnpaytest.vn/paymentv2/vpcpay.html?');

    const parsed = new URL(intent.checkoutUrl);
    expect(parsed.searchParams.get('vnp_TmnCode')).toBe('TESTTMN1');
    expect(parsed.searchParams.get('vnp_Locale')).toBe('en');
    expect(parsed.searchParams.get('vnp_ExpireDate')).toMatch(/^\d{14}$/);
    expect(parsed.searchParams.get('vnp_CreateDate')).toMatch(/^\d{14}$/);
    expect(parsed.searchParams.get('vnp_OrderInfo')).not.toContain('→');
    expect(parsed.searchParams.get('vnp_ReturnUrl')).toBe(
      'https://nomadix-web.onrender.com/payment/return'
    );
  });

  test('RED-VNPAY-BE-02: GET /api/v1/payments/webhook (VNPay IPN) enforces HMAC-SHA512 checksum, idempotency (RspCode 02), and confirms receipt (RspCode 00)', async () => {
    const createRes = await request(app)
      .post('/api/v1/payments/create-intent')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        bookingType: 'HOTEL',
        amount: 2500000,
        currency: 'VND',
        paymentMethod: 'VNPAY',
        description: 'Da Nang Resort Stay',
      });
    const ref = createRes.body.data.paymentIntent.transactionReference;

    const ipnParams = {
      vnp_TmnCode: 'TESTTMN1',
      vnp_Amount: '250000000',
      vnp_BankCode: 'NCB',
      vnp_OrderInfo: 'Da Nang Resort Stay',
      vnp_PayDate: '20261216164500',
      vnp_ResponseCode: '00',
      vnp_TransactionNo: '14567890',
      vnp_TransactionStatus: '00',
      vnp_TxnRef: ref,
    };

    // 1. Tampered hash -> RspCode 97
    const badRes = await request(app)
      .get('/api/v1/payments/webhook')
      .query({ ...ipnParams, vnp_SecureHash: 'deadbeef_forged_hash' });
    expect(badRes.status).toBe(200);
    expect(badRes.body.RspCode).toBe('97');

    // 2. Valid HMAC-SHA512 hash -> RspCode 00
    const validHash = signVnpayParams(ipnParams, process.env.VNPAY_HASH_SECRET);
    const okRes = await request(app)
      .get('/api/v1/payments/webhook')
      .query({ ...ipnParams, vnp_SecureHash: validHash });
    expect(okRes.status).toBe(200);
    expect(okRes.body.RspCode).toBe('00');

    // 3. Duplicate IPN replay -> RspCode 02 (idempotent)
    const replayRes = await request(app)
      .get('/api/v1/payments/webhook')
      .query({ ...ipnParams, vnp_SecureHash: validHash });
    expect(replayRes.status).toBe(200);
    expect(replayRes.body.RspCode).toBe('02');

    // 4. Persisted transaction history lists this SUCCESS receipt
    const txRes = await request(app)
      .get('/api/v1/payments/transactions')
      .set('Authorization', `Bearer ${userToken}`);
    expect(txRes.status).toBe(200);
    const found = txRes.body.data.transactions.find((t) => t.transactionReference === ref);
    expect(found).toBeDefined();
    expect(found.status).toBe('SUCCESS');
  });

  test('RED-VNPAY-BE-03: POST /api/v1/payments/vnpay/verify-return validates HMAC-SHA512 signature and returns verified SUCCESS receipt', async () => {
    const createRes = await request(app)
      .post('/api/v1/payments/create-intent')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        bookingType: 'FLIGHT',
        amount: 990000,
        currency: 'VND',
        paymentMethod: 'VNPAY',
        description: 'Flight SGN to DAD',
      });
    const ref = createRes.body.data.paymentIntent.transactionReference;

    const returnParams = {
      vnp_TmnCode: 'TESTTMN1',
      vnp_Amount: '99000000',
      vnp_BankCode: 'NCB',
      vnp_OrderInfo: 'Flight SGN to DAD',
      vnp_ResponseCode: '00',
      vnp_TransactionNo: '14567999',
      vnp_TransactionStatus: '00',
      vnp_TxnRef: ref,
    };

    const badSig = await request(app)
      .post('/api/v1/payments/vnpay/verify-return')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ ...returnParams, vnp_SecureHash: 'bad_hash' });
    expect(badSig.status).toBe(401);

    const validHash = signVnpayParams(returnParams, process.env.VNPAY_HASH_SECRET);
    const okSig = await request(app)
      .post('/api/v1/payments/vnpay/verify-return')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ ...returnParams, vnp_SecureHash: validHash });
    expect(okSig.status).toBe(200);
    expect(okSig.body.data.receipt.status).toBe('SUCCESS');
    expect(okSig.body.data.receipt.transactionReference).toBe(ref);
  });

  test('RED-VNPAY-SEC-01: POST /api/v1/payments/verify blocks unsigned confirmation of LIVE VNPAY intents with 403 VNPAY_SIGNATURE_REQUIRED', async () => {
    const createRes = await request(app)
      .post('/api/v1/payments/create-intent')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        bookingType: 'FLIGHT',
        amount: 1450000,
        currency: 'VND',
        paymentMethod: 'VNPAY',
        description: 'Flight SGN to HAN',
      });
    expect(createRes.status).toBe(201);
    const ref = createRes.body.data.paymentIntent.transactionReference;

    const forgedVerify = await request(app)
      .post('/api/v1/payments/verify')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ transactionReference: ref });

    expect(forgedVerify.status).toBe(403);
    expect(forgedVerify.body.error.code).toBe('VNPAY_SIGNATURE_REQUIRED');

    // Transaction must NOT be marked SUCCESS
    const txRes = await request(app)
      .get('/api/v1/payments/transactions')
      .set('Authorization', `Bearer ${userToken}`);
    const found = txRes.body.data.transactions.find((t) => t.transactionReference === ref);
    expect(found.status).not.toBe('SUCCESS');
  });

  test('RED-VNPAY-LOG-01: LIVE VNPay create-intent, IPN & return log sanitized visibility lines to Application logs without exposing hash secrets', async () => {
    const infoSpy = jest.spyOn(console, 'info').mockImplementation(() => {});
    try {
      const createRes = await request(app)
        .post('/api/v1/payments/create-intent')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          bookingType: 'HOTEL',
          amount: 1200000,
          currency: 'VND',
          paymentMethod: 'VNPAY',
          description: 'Hotel Da Nang Stay',
        });
      const ref = createRes.body.data.paymentIntent.transactionReference;

      const returnParams = {
        vnp_TmnCode: 'TESTTMN1',
        vnp_Amount: '120000000',
        vnp_BankCode: 'NCB',
        vnp_OrderInfo: 'Hotel Da Nang Stay',
        vnp_ResponseCode: '00',
        vnp_TransactionNo: '14889900',
        vnp_TransactionStatus: '00',
        vnp_TxnRef: ref,
      };
      const validHash = signVnpayParams(returnParams, process.env.VNPAY_HASH_SECRET);

      const okRes = await request(app)
        .post('/api/v1/payments/vnpay/verify-return')
        .set('Authorization', `Bearer ${userToken}`)
        .send({ ...returnParams, vnp_SecureHash: validHash });
      expect(okRes.status).toBe(200);

      const combinedLogs = infoSpy.mock.calls.map((args) => args.join(' ')).join('\n');
      expect(combinedLogs).toContain('[VNPay]');
      expect(combinedLogs).toContain(ref);
      expect(combinedLogs).toContain('NCB');
      expect(combinedLogs).not.toContain(process.env.VNPAY_HASH_SECRET);
      expect(combinedLogs).not.toContain(validHash);
    } finally {
      infoSpy.mockRestore();
    }
  });
});
