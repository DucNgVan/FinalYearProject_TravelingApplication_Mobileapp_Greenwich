const request = require('supertest');
const app = require('../../src/app');

describe('TDD RED (TD-122): Global International Airports Catalog & Live Worldwide Airport Search API', () => {
  test('RED-TD122-BE-01: GET /api/v1/flights/airports returns balanced worldwide international hubs, supports region filters & searches global cities (DXB, FRA, LAX, ZRH, GRU, AKL)', async () => {
    // 1. Default global list includes international hubs beyond Vietnam
    const defaultRes = await request(app).get('/api/v1/flights/airports');
    expect(defaultRes.status).toBe(200);
    expect(defaultRes.body.success).toBe(true);
    expect(defaultRes.body.data.totalCatalogCount).toBeGreaterThanOrEqual(150);

    const defaultCodes = defaultRes.body.data.airports.map((a) => a.code);
    expect(defaultCodes.some((c) => ['LHR', 'CDG', 'DXB', 'JFK', 'SIN', 'NRT'].includes(c))).toBe(true);

    // 2. Filter by region (EUROPE) returns European international hubs
    const euRes = await request(app).get('/api/v1/flights/airports').query({ region: 'EUROPE' });
    expect(euRes.status).toBe(200);
    const euCodes = euRes.body.data.airports.map((a) => a.code);
    expect(euCodes).toEqual(expect.arrayContaining(['LHR', 'CDG', 'FRA', 'AMS']));

    // 3. Query international hubs across all continents
    const queries = [
      { q: 'Dubai', expected: 'DXB' },
      { q: 'Frankfurt', expected: 'FRA' },
      { q: 'Los Angeles', expected: 'LAX' },
      { q: 'Zurich', expected: 'ZRH' },
      { q: 'Sao Paulo', expected: 'GRU' },
      { q: 'Auckland', expected: 'AKL' },
      { q: 'Doha', expected: 'DOH' },
      { q: 'Istanbul', expected: 'IST' },
    ];

    for (const item of queries) {
      const qRes = await request(app).get('/api/v1/flights/airports').query({ q: item.q });
      expect(qRes.status).toBe(200);
      expect(qRes.body.data.airports.some((a) => a.code === item.expected)).toBe(true);
    }
  });
});
