const request = require('supertest');
const app = require('../../src/app');
const { generateAccessToken } = require('../../src/services/token.service');

describe('Integration Test: Module 6 (Community Q&A Forum) & Module 7 (Admin Content Moderation)', () => {
  const traveler = {
    userId: 'user-traveler-01',
    email: 'traveler@nomadix.app',
    fullName: 'Minh Traveler',
    role: 'traveler',
  };
  const travelerToken = generateAccessToken(traveler);

  const localGuide = {
    userId: 'user-local-02',
    email: 'guide@nomadix.app',
    fullName: 'Linh Local Guide',
    role: 'traveler',
    isVerifiedLocal: true,
  };
  const localGuideToken = generateAccessToken(localGuide);

  const adminUser = {
    userId: 'user-admin-01',
    email: 'admin@nomadix.app',
    fullName: 'System Admin',
    role: 'admin',
  };
  const adminToken = generateAccessToken(adminUser);

  let createdQuestionId;
  let createdAnswerId;
  let createdReportId;

  test('RED-FORUM-01: POST /api/v1/forum/questions creates a city question and GET filters by city', async () => {
    const createRes = await request(app)
      .post('/api/v1/forum/questions')
      .set('Authorization', `Bearer ${travelerToken}`)
      .send({
        city: 'Da Nang',
        title: 'Best time to see Dragon Bridge fire show?',
        content: 'Visiting Da Nang this weekend with my squad. What time should we arrive?',
        tags: ['Nightlife', 'Landmarks'],
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.success).toBe(true);
    expect(createRes.body.data.question).toBeDefined();
    expect(createRes.body.data.question.city).toBe('Da Nang');
    createdQuestionId = createRes.body.data.question.id;

    const listRes = await request(app).get('/api/v1/forum/questions?city=Da%20Nang');
    expect(listRes.status).toBe(200);
    expect(listRes.body.success).toBe(true);
    expect(Array.isArray(listRes.body.data.questions)).toBe(true);
    expect(listRes.body.data.questions.some((q) => q.id === createdQuestionId)).toBe(true);
  });

  test('RED-FORUM-02: POST answer supports Verified Local Guide badge and POST upvote increments count', async () => {
    const ansRes = await request(app)
      .post(`/api/v1/forum/questions/${createdQuestionId}/answers`)
      .set('Authorization', `Bearer ${localGuideToken}`)
      .send({
        content: 'Every Friday, Saturday, and Sunday at sharp 9:00 PM! Arrive at 8:40 PM for best view.',
        isVerifiedLocalGuide: true,
      });

    expect(ansRes.status).toBe(201);
    expect(ansRes.body.success).toBe(true);
    expect(ansRes.body.data.answer.isVerifiedLocalGuide).toBe(true);
    createdAnswerId = ansRes.body.data.answer.id;

    const upvoteRes = await request(app)
      .post(`/api/v1/forum/questions/${createdQuestionId}/answers/${createdAnswerId}/upvote`)
      .set('Authorization', `Bearer ${travelerToken}`);

    expect(upvoteRes.status).toBe(200);
    expect(upvoteRes.body.success).toBe(true);
    expect(upvoteRes.body.data.answer.upvotes).toBeGreaterThanOrEqual(1);
  });

  test('RED-FORUM-03: POST /api/v1/forum/reports creates a PENDING moderation report', async () => {
    const reportRes = await request(app)
      .post('/api/v1/forum/reports')
      .set('Authorization', `Bearer ${travelerToken}`)
      .send({
        targetType: 'QUESTION',
        targetId: createdQuestionId,
        reason: 'Spam / Promotional Link',
        details: 'Contains suspicious external tour promotion.',
      });

    expect(reportRes.status).toBe(201);
    expect(reportRes.body.success).toBe(true);
    expect(reportRes.body.data.report.status).toBe('PENDING');
    createdReportId = reportRes.body.data.report.id;
  });

  test('RED-FORUM-04: Admin can list moderation queue and resolve report with REMOVED action hiding target question', async () => {
    const queueRes = await request(app)
      .get('/api/v1/moderation/reports')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(queueRes.status).toBe(200);
    expect(queueRes.body.success).toBe(true);
    expect(queueRes.body.data.reports.some((r) => r.id === createdReportId)).toBe(true);

    const resolveRes = await request(app)
      .patch(`/api/v1/moderation/reports/${createdReportId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        action: 'REMOVE_CONTENT',
        moderatorNote: 'Confirmed spam policy violation.',
      });

    expect(resolveRes.status).toBe(200);
    expect(resolveRes.body.success).toBe(true);
    expect(resolveRes.body.data.report.status).toBe('RESOLVED_REMOVED');

    // Removed question should no longer appear in public feed
    const publicFeed = await request(app).get('/api/v1/forum/questions?city=Da%20Nang');
    expect(publicFeed.body.data.questions.some((q) => q.id === createdQuestionId)).toBe(false);
  });
});
