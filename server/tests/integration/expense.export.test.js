const request = require('supertest');
const app = require('../../src/app');
const { generateAccessToken } = require('../../src/services/token.service');

describe('TD-126 RED: Group Expense Export (CSV with Formula Injection Protection & Printable HTML/PDF Report)', () => {
  let token;
  let tripId;

  beforeAll(async () => {
    token = generateAccessToken({
      userId: 'u-exp-owner',
      email: 'exp-owner@nomadix.app',
      role: 'traveler',
    });
    tripId = `trip-export-${Date.now()}`;

    await request(app)
      .post(`/api/v1/trips/${tripId}/expenses`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        payerId: 'u-exp-owner',
        title: '=CMD("calc") Seafood Dinner',
        amount: 900000,
        currency: 'VND',
        category: 'food',
        splitStrategy: 'equal',
        participants: ['u-exp-owner', 'u-exp-friend-1', 'u-exp-friend-2'],
      });

    await request(app)
      .post(`/api/v1/trips/${tripId}/expenses`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        payerId: 'u-exp-friend-1',
        title: 'Airport Taxi, Grab Car',
        amount: 300000,
        currency: 'VND',
        category: 'transport',
        splitStrategy: 'equal',
        participants: ['u-exp-owner', 'u-exp-friend-1', 'u-exp-friend-2'],
      });
  });

  test('RED-EXP-EXPORT-01: GET /api/v1/trips/:tripId/expenses/export?format=csv returns RFC-4180 CSV attachment with summary and Greedy settlement rows', async () => {
    const res = await request(app)
      .get(`/api/v1/trips/${tripId}/expenses/export?format=csv`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.headers['content-disposition']).toContain(`nomadix-expenses-${tripId}.csv`);
    expect(res.text).toContain('Title,Category,Payer,Amount,Currency,Split Strategy');
    expect(res.text).toContain('"Airport Taxi, Grab Car"');
    expect(res.text).toContain('SETTLEMENT PLAN');
    expect(res.text).toContain('u-exp-friend-2');
    expect(res.text).toContain('400000');
  });

  test('RED-EXP-EXPORT-02: CSV export neutralizes spreadsheet formula injection prefixes (=, +, -, @)', async () => {
    const res = await request(app)
      .get(`/api/v1/trips/${tripId}/expenses/export?format=csv`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    // Must escape leading '=' with single quote so Excel/Sheets cannot execute formulas
    expect(res.text).toContain("'=CMD");
    expect(res.text).not.toMatch(/^=CMD/m);
  });

  test('RED-EXP-EXPORT-03: GET /api/v1/trips/:tripId/expenses/export?format=html returns printable HTML/PDF expense report with net balances and settlements', async () => {
    const res = await request(app)
      .get(`/api/v1/trips/${tripId}/expenses/export?format=html`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/html');
    expect(res.text).toContain('<!DOCTYPE html>');
    expect(res.text).toContain('Nomadix');
    expect(res.text).toContain('1,200,000');
    expect(res.text).toContain('u-exp-owner');
    expect(res.text).toContain('u-exp-friend-2');
    // HTML must escape dangerous characters
    expect(res.text).not.toContain('<script>');
  });

  test('RED-EXP-EXPORT-04: Rejects unsupported export format with 400 UNSUPPORTED_EXPORT_FORMAT', async () => {
    const res = await request(app)
      .get(`/api/v1/trips/${tripId}/expenses/export?format=xlsx`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('UNSUPPORTED_EXPORT_FORMAT');
  });
});
