const request = require('supertest');
const app = require('../../src/app');
const tokenService = require('../../src/services/token.service');
const supportRepository = require('../../src/repositories/support.repository');

describe('TDD RED (TD-121): Zero Sample Data Support DB, Complete 7-Category KB, RAG AI Support Chatbox & Anti-Spam Guardrails', () => {
  let userToken;
  let adminToken;
  const userId = `user-ai-sup-${Date.now()}`;

  beforeAll(() => {
    userToken = tokenService.generateAccessToken({
      userId,
      email: 'real.traveler@nomadix.vn',
      fullName: 'Nguyen Van Duc',
      role: 'traveler',
    });
    adminToken = tokenService.generateAccessToken({
      userId: 'admin-ai-sup',
      email: 'support@nomadix.app',
      fullName: 'Lead Agent',
      role: 'ADMIN',
    });
  });

  test('RED-TD121-BE-01: Support repository has ZERO hardcoded sample tickets and GET /api/v1/support/kb returns all 7 categories (>= 20 guides)', async () => {
    const existingMy = await request(app)
      .get('/api/v1/support/tickets/my')
      .set('Authorization', `Bearer ${userToken}`);
    expect(existingMy.status).toBe(200);
    expect(existingMy.body.data).toEqual([]);

    // Ensure legacy sample tickets (ticket-1001, Sarah Jenkins, Alex Wong) do NOT exist
    const sampleCheck = await supportRepository.findTicketById('ticket-1001');
    expect(sampleCheck).toBeFalsy();

    const kbRes = await request(app).get('/api/v1/support/kb');
    expect(kbRes.status).toBe(200);
    expect(kbRes.body.success).toBe(true);
    expect(Array.isArray(kbRes.body.data.categories)).toBe(true);
    expect(kbRes.body.data.categories.length).toBeGreaterThanOrEqual(7);
    expect(Array.isArray(kbRes.body.data.articles)).toBe(true);
    expect(kbRes.body.data.articles.length).toBeGreaterThanOrEqual(20);
  });

  test('RED-TD121-BE-02: POST /api/v1/support/ai-chat answers documented questions (VI & EN) with deflection, detects urgent human-needed cases, and tracks deflection metrics', async () => {
    // 1. Documented question in Vietnamese -> AI deflects with exact KB articles, no live agent spam
    const docRes = await request(app)
      .post('/api/v1/support/ai-chat')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        message: 'Làm sao để mời bạn vào plan và phân quyền viewer chỉ xem?',
        history: [],
      });

    expect(docRes.status).toBe(200);
    expect(docRes.body.success).toBe(true);
    expect(docRes.body.data.reply).toBeTruthy();
    expect(docRes.body.data.resolvedByDocs).toBe(true);
    expect(docRes.body.data.needsHumanAgent).toBe(false);
    expect(Array.isArray(docRes.body.data.suggestedArticles)).toBe(true);
    expect(docRes.body.data.suggestedArticles.length).toBeGreaterThanOrEqual(1);

    // Record user clicking "Solved ✓" -> increments deflection metrics in /admin/stats
    const deflectRes = await request(app)
      .post('/api/v1/support/triage/deflected')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ articleId: docRes.body.data.suggestedArticles[0].id });
    expect(deflectRes.status).toBe(200);

    const statsRes = await request(app)
      .get('/api/v1/support/admin/stats')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(statsRes.status).toBe(200);
    expect(statsRes.body.data.deflectedCount).toBeGreaterThanOrEqual(1);

    // 2. Genuine urgent payment/refund case with PNR -> AI recommends live human escalation
    const urgentRes = await request(app)
      .post('/api/v1/support/ai-chat')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        message: 'My credit card was charged twice for flight PNR VN-99881 and airline cancelled the flight. I need urgent refund!',
        bookingRef: 'VN-99881',
        history: [],
      });

    expect(urgentRes.status).toBe(200);
    expect(urgentRes.body.data.needsHumanAgent).toBe(true);
    expect(urgentRes.body.data.escalationReason).toBeTruthy();
  });

  test('RED-TD121-BE-03: Anti-spam guardrails block duplicate tickets (409), enforce max 3 active open tickets per user (429), and rate-limit message flooding (429)', async () => {
    const spamUserId = `user-spam-${Date.now()}`;
    const spamToken = tokenService.generateAccessToken({
      userId: spamUserId,
      email: 'spam.guard@nomadix.vn',
      fullName: 'Spam Guard Tester',
      role: 'traveler',
    });

    // Ticket 1
    const t1 = await request(app)
      .post('/api/v1/support/tickets')
      .set('Authorization', `Bearer ${spamToken}`)
      .send({
        subject: 'Double charge on flight VN-101',
        category: 'REFUND_REQUEST',
        message: 'Please check duplicate charge on VN-101.',
      });
    expect(t1.status).toBe(201);

    // Duplicate within 10 minutes -> 409 DUPLICATE_TICKET with existingTicketId
    const dup = await request(app)
      .post('/api/v1/support/tickets')
      .set('Authorization', `Bearer ${spamToken}`)
      .send({
        subject: 'Double charge on flight VN-101',
        category: 'REFUND_REQUEST',
        message: 'Please check duplicate charge on VN-101.',
      });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('DUPLICATE_TICKET');
    expect(dup.body.error.existingTicketId).toBe(t1.body.data.id);

    // Ticket 2 & 3 succeed
    const t2 = await request(app)
      .post('/api/v1/support/tickets')
      .set('Authorization', `Bearer ${spamToken}`)
      .send({ subject: 'Hotel voucher missing check-in PIN', category: 'HOTEL_BOOKING', message: 'Hotel desk cannot find booking.' });
    expect(t2.status).toBe(201);

    const t3 = await request(app)
      .post('/api/v1/support/tickets')
      .set('Authorization', `Bearer ${spamToken}`)
      .send({ subject: 'Account 2FA phone change request', category: 'ACCOUNT_ACCESS', message: 'Changed my SIM card abroad.' });
    expect(t3.status).toBe(201);

    // Ticket 4 while 3 are OPEN -> 429 ACTIVE_TICKET_LIMIT
    const t4 = await request(app)
      .post('/api/v1/support/tickets')
      .set('Authorization', `Bearer ${spamToken}`)
      .send({ subject: 'Fourth concurrent live ticket', category: 'GENERAL', message: 'Testing concurrent cap.' });
    expect(t4.status).toBe(429);
    expect(t4.body.error.code).toBe('ACTIVE_TICKET_LIMIT');

    // Message flooding (>12 messages in 60s on ticket 1) -> 429 RATE_LIMITED
    let rateLimited = false;
    for (let i = 0; i < 15; i += 1) {
      const mRes = await request(app)
        .post(`/api/v1/support/tickets/${t1.body.data.id}/messages`)
        .set('Authorization', `Bearer ${spamToken}`)
        .send({ message: `Ping ${i}` });
      if (mRes.status === 429) {
        expect(mRes.body.error.code).toBe('RATE_LIMITED');
        rateLimited = true;
        break;
      }
    }
    expect(rateLimited).toBe(true);
  });
});
