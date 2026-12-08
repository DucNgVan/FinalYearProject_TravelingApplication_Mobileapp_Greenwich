const request = require('supertest');
const app = require('../../src/app');

describe('TD-96 TDD RED: POST /api/v1/places/multi-agent-plan API Endpoint', () => {
  const originalGeminiKey = process.env.GEMINI_API_KEY;

  beforeEach(() => {
    // Isolate integration test from real network calls by forcing algorithmic fallback path
    delete process.env.GEMINI_API_KEY;
  });

  afterAll(() => {
    if (originalGeminiKey) process.env.GEMINI_API_KEY = originalGeminiKey;
  });

  test('RED-MA-API-01: rejects invalid input with 400 and returns 200 with structured days, critique & agent trace on valid request', async () => {
    const badRes = await request(app)
      .post('/api/v1/places/multi-agent-plan')
      .send({ city: '', daysCount: 0 });
    expect(badRes.status).toBe(400);
    expect(badRes.body.success).toBe(false);

    const okRes = await request(app)
      .post('/api/v1/places/multi-agent-plan')
      .send({
        city: 'Da Nang',
        daysCount: 2,
        budgetPerPerson: 3500000,
        travelMode: 'group',
        vibes: ['Food', 'Sights'],
        preferencesNote: 'Prefer scenic coastal spots and local street food',
      });

    expect(okRes.status).toBe(200);
    expect(okRes.body.success).toBe(true);
    expect(okRes.body.data).toMatchObject({
      tripTitle: expect.any(String),
      source: expect.stringMatching(/MULTI_AGENT_AI|ALGORITHMIC_FALLBACK/),
      days: expect.any(Array),
      trace: expect.any(Array),
    });
    expect(okRes.body.data.days.length).toBeGreaterThanOrEqual(1);
    expect(okRes.body.data.days[0].items.length).toBeGreaterThanOrEqual(1);
    expect(okRes.body.data.trace.length).toBeGreaterThanOrEqual(2);
  });
});
