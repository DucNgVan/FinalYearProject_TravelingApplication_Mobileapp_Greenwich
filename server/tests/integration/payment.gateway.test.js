const request = require('supertest');
const app = require('../../src/app');
const { generateAccessToken } = require('../../src/services/token.service');

describe('Integration Test: Payment Checkout Gateway API (/api/v1/payments)', () => {
  const userToken = generateAccessToken({
    userId: 'user-pay-01',
    email: 'payer@nomadix.app',
    role: 'traveler',
  });

  let createdTransactionRef;

  test('RED-PAY-01: POST /api/v1/payments/create-intent initializes payment intent with transactionReference', async () => {
    const res = await request(app)
      .post('/api/v1/payments/create-intent')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        bookingType: 'FLIGHT',
        amount: 2450000,
        currency: 'VND',
        paymentMethod: 'STRIPE',
        cardLast4: '4242',
        description: 'SGN -> DAD Roundtrip Ticket',
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.paymentIntent).toBeDefined();
    expect(res.body.data.paymentIntent.transactionReference).toMatch(/^NX-PAY-/);
    expect(res.body.data.paymentIntent.status).toBe('REQUIRES_CONFIRMATION');
    createdTransactionRef = res.body.data.paymentIntent.transactionReference;
  });

  test('RED-PAY-02: POST /api/v1/payments/create-intent rejects invalid amount or unsupported payment method with 400', async () => {
    const res = await request(app)
      .post('/api/v1/payments/create-intent')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        bookingType: 'HOTEL',
        amount: -500,
        currency: 'VND',
        paymentMethod: 'UNSUPPORTED_COIN',
      });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  test('RED-PAY-03: POST /api/v1/payments/verify confirms transaction and returns SUCCESS receipt', async () => {
    const res = await request(app)
      .post('/api/v1/payments/verify')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        transactionReference: createdTransactionRef,
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.receipt.status).toBe('SUCCESS');
    expect(res.body.data.receipt.paidAt).toBeDefined();
  });
});
