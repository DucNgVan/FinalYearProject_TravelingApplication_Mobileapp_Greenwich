const request = require('supertest');
const app = require('../../src/app');

describe('TDD RED: 3-Tier OnDetour Places Engine (Curated VN DB -> UGC Check-in -> On-Demand Cache)', () => {
  test('RED-TIER-01: GET /api/v1/places/discover hits Tier 1 Curated Vietnam DB (with signatureDishes) without external API call', async () => {
    const res = await request(app)
      .get('/api/v1/places/discover')
      .query({ city: 'Da Nang', query: 'Mì Quảng' });

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.meta.tierUsed).toBe('CURATED_LOCAL_DB');
    expect(res.body.meta.externalApiCalled).toBe(false);
    expect(res.body.data.length).toBeGreaterThanOrEqual(1);
    expect(res.body.data[0].source).toBe('CURATED_LOCAL_DB');
    expect(Array.isArray(res.body.data[0].signatureDishes)).toBe(true);
    expect(res.body.data[0].signatureDishes.join(' ')).toMatch(/Mì Quảng/i);
  });

  test('RED-TIER-02: POST /api/v1/places/ugc creates crowdsourced hidden gem, checkin increments popularity, and discover serves it before external API', async () => {
    const createRes = await request(app)
      .post('/api/v1/places/ugc')
      .send({
        name: 'Tiệm Cà Phê Góc Nhỏ Sơn Trà',
        city: 'Da Nang',
        category: 'Drinks',
        address: '12 Hoàng Sa, Sơn Trà, Đà Nẵng',
        lat: 16.1012,
        lng: 108.2764,
        signatureDishes: ['Cà Phê Muối', 'Trà Đào Cam Sả'],
        authorName: 'Nguyễn Văn Đức',
      });

    expect(createRes.statusCode).toBe(201);
    expect(createRes.body.success).toBe(true);
    const placeId = createRes.body.data.id;
    expect(createRes.body.data.source).toBe('COMMUNITY_UGC');
    expect(createRes.body.data.checkInCount).toBe(1);

    // Check-in increments popularity counter
    const checkinRes = await request(app)
      .post(`/api/v1/places/${placeId}/checkin`)
      .send({ userId: 'u2' });
    expect(checkinRes.statusCode).toBe(200);
    expect(checkinRes.body.data.checkInCount).toBe(2);

    // Subsequent discover finds this UGC hidden gem without calling external API
    const searchRes = await request(app)
      .get('/api/v1/places/discover')
      .query({ city: 'Da Nang', query: 'Góc Nhỏ Sơn Trà' });

    expect(searchRes.statusCode).toBe(200);
    expect(searchRes.body.meta.externalApiCalled).toBe(false);
    expect(searchRes.body.data.some((p) => p.id === placeId && p.source === 'COMMUNITY_UGC')).toBe(true);
  });

  test('RED-TIER-03: POST /api/v1/places/cache-select persists an external place into local DB so future queries avoid external API calls', async () => {
    const cacheRes = await request(app)
      .post('/api/v1/places/cache-select')
      .send({
        id: 'ext-kyoto-arabica',
        name: '% Arabica Kyoto Higashiyama',
        city: 'Kyoto',
        category: 'Drinks',
        address: '87-5 Hoshinocho, Higashiyama Ward, Kyoto',
        lat: 34.9983,
        lng: 135.7785,
        openingHours: '09:00 - 18:00',
      });

    expect(cacheRes.statusCode).toBe(201);
    expect(cacheRes.body.data.source).toBe('ON_DEMAND_CACHED');

    const discoverRes = await request(app)
      .get('/api/v1/places/discover')
      .query({ city: 'Kyoto', query: 'Arabica Kyoto' });

    expect(discoverRes.statusCode).toBe(200);
    expect(discoverRes.body.meta.externalApiCalled).toBe(false);
    expect(discoverRes.body.data.some((p) => p.name.includes('Arabica Kyoto'))).toBe(true);
  });
});
