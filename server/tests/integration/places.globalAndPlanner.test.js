const request = require('supertest');
const app = require('../../src/app');

describe('TDD RED (TD-160): Global City Search (/api/v1/places/cities) & Worldwide Multi-Agent Planner GPS Integrity', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  test('RED-GLOB-01: GET /api/v1/places/cities?q=Reykjavik returns real worldwide city results with coordinates, country & flag', async () => {
    global.fetch = jest.fn().mockImplementation(async (url) => {
      const u = String(url);
      if (u.includes('geocoding-api.open-meteo.com')) {
        return {
          ok: true,
          json: async () => ({
            results: [
              {
                id: 3413829,
                name: 'Reykjavik',
                latitude: 64.1466,
                longitude: -21.9426,
                country: 'Iceland',
                country_code: 'IS',
                admin1: 'Capital Region',
                population: 135688,
              },
            ],
          }),
        };
      }
      if (u.includes('api.mapbox.com/geocoding')) {
        return {
          ok: true,
          json: async () => ({
            features: [
              {
                id: 'place.reykjavik',
                text: 'Reykjavik',
                place_name: 'Reykjavik, Capital Region, Iceland',
                center: [-21.9426, 64.1466],
                context: [{ id: 'country.is', text: 'Iceland', short_code: 'is' }],
              },
            ],
          }),
        };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    });

    const res = await request(app).get('/api/v1/places/cities').query({ q: 'Reykjavik' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data.length).toBeGreaterThanOrEqual(1);

    const hit = res.body.data.find((c) => /reykjavik/i.test(c.name));
    expect(hit).toBeTruthy();
    expect(hit.country).toMatch(/iceland/i);
    expect(hit.countryCode).toBe('IS');
    expect(hit.flag).toBe('🇮🇸');
    expect(hit.lat).toBeCloseTo(64.1466, 1);
    expect(hit.lng).toBeCloseTo(-21.9426, 1);
  });

  test('RED-GLOB-02: POST /api/v1/places/multi-agent-plan accepts Web payload (days alias, string anchors, nested coordinates) and returns real Lisbon GPS stops (never Hanoi/Da Nang)', async () => {
    global.fetch = jest.fn().mockImplementation(async (url) => {
      const u = String(url);
      if (u.includes('geocoding-api.open-meteo.com')) {
        return {
          ok: true,
          json: async () => ({
            results: [
              {
                id: 2267057,
                name: 'Lisbon',
                latitude: 38.7223,
                longitude: -9.1393,
                country: 'Portugal',
                country_code: 'PT',
              },
            ],
          }),
        };
      }
      if (u.includes('en.wikipedia.org/w/api.php')) {
        return {
          ok: true,
          json: async () => ({
            query: {
              geosearch: [
                { pageid: 1, title: 'Belem Tower', lat: 38.6916, lon: -9.216, dist: 6500 },
                { pageid: 2, title: 'Praca do Comercio', lat: 38.7078, lon: -9.1366, dist: 1500 },
                { pageid: 3, title: 'Alfama District', lat: 38.7117, lon: -9.1303, dist: 1400 },
                { pageid: 4, title: 'Sao Jorge Castle', lat: 38.7139, lon: -9.1334, dist: 1200 },
                { pageid: 5, title: 'LX Factory', lat: 38.7035, lon: -9.1786, dist: 4100 },
                { pageid: 6, title: 'Time Out Market Lisbon', lat: 38.7069, lon: -9.1459, dist: 1800 },
              ],
            },
          }),
        };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    });

    const res = await request(app)
      .post('/api/v1/places/multi-agent-plan')
      .send({
        city: 'Lisbon',
        days: 2,
        tripPace: 'BALANCED',
        travelersCount: 2,
        startDate: '2027-04-10',
        anchorPoints: ['Sunset Viewpoint 18:00'],
        selectedSpots: [
          {
            id: 'spot-lisbon-1',
            name: 'Praca do Comercio',
            category: 'Sights',
            coordinates: { lat: 38.7078, lng: -9.1366 },
          },
        ],
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data.days)).toBe(true);
    expect(res.body.data.days.length).toBeGreaterThanOrEqual(2);

    const allStops = res.body.data.days.flatMap((d) => d.items || []);
    expect(allStops.length).toBeGreaterThanOrEqual(4);

    for (const stop of allStops) {
      // Every stop MUST have real Lisbon coordinates (around 38.7, -9.1) and BOTH lat/lng + coordinates + location.coordinates
      expect(stop.lat).toBeGreaterThan(38);
      expect(stop.lat).toBeLessThan(39.5);
      expect(stop.lng).toBeLessThan(-8.5);
      expect(stop.lng).toBeGreaterThan(-10);
      expect(stop.coordinates).toEqual({ lat: stop.lat, lng: stop.lng });
      expect(stop.location?.coordinates).toEqual({ lat: stop.lat, lng: stop.lng });
    }
  });
});
