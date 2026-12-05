const request = require('supertest');
const app = require('../../src/app');

describe('Integration Test: GET /api/v1/flights/discovery (Real Live Flight Deals & Direct Routes)', () => {
  test('RED-FLT-DISC-BE-01: Aggregates real flight offers into trendingDeals and non-stop popularDirectRoutes with Cache-Aside', async () => {
    const res = await request(app).get('/api/v1/flights/discovery');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toBeDefined();

    const { trendingDeals, popularDirectRoutes } = res.body.data;
    expect(Array.isArray(trendingDeals)).toBe(true);
    expect(trendingDeals.length).toBeGreaterThan(0);

    const firstDeal = trendingDeals[0];
    expect(firstDeal.origin).toBeDefined();
    expect(firstDeal.destination).toBeDefined();
    expect(firstDeal.city).toBeDefined();
    expect(firstDeal.airlineName).toBeDefined();
    expect(firstDeal.durationMinutes).toBeGreaterThan(0);
    expect(firstDeal.departureDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(firstDeal.price).toBeDefined();
    expect(typeof firstDeal.price.amount).toBe('number');
    expect(firstDeal.price.amount).toBeGreaterThan(0);

    expect(Array.isArray(popularDirectRoutes)).toBe(true);
    expect(popularDirectRoutes.length).toBeGreaterThan(0);
    popularDirectRoutes.forEach((route) => {
      expect(route.stops).toBe(0);
      expect(route.origin).toBeDefined();
      expect(route.destination).toBeDefined();
      expect(typeof route.price.amount).toBe('number');
    });

    // Second request hits Redis / Memory Cache-Aside in <10ms
    const cachedRes = await request(app).get('/api/v1/flights/discovery');
    expect(cachedRes.status).toBe(200);
    expect(cachedRes.body.meta.cached).toBe(true);
  });
});
