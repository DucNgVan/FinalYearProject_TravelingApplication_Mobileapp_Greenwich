require('dotenv').config({ path: require('path').resolve(__dirname, '../../../.env') });
const stayingApiProvider = require('../../src/providers/stayingapi.provider');

describe('Integration Test: StayingAPI Live Sandbox API', () => {
  const token = process.env.STAYINGAPI_KEY || process.env.DUFFEL_STAYS_API_TOKEN;

  beforeAll(() => {
    if (!token) {
      console.warn('Skipping live StayingAPI test: STAYINGAPI_KEY is not configured');
    }
  });

  test('RED-STAYINGAPI-LIVE-01: searches live hotels via StayingAPI with user sandbox key', async () => {
    if (!token) return;

    const checkIn = new Date(Date.now() + 14 * 86400 * 1000).toISOString().split('T')[0];
    const checkOut = new Date(Date.now() + 17 * 86400 * 1000).toISOString().split('T')[0];

    const hotels = await stayingApiProvider.searchHotels({
      city: 'Da Nang',
      checkIn,
      checkOut,
      guests: 2,
    });

    expect(Array.isArray(hotels)).toBe(true);
    expect(hotels.length).toBeGreaterThan(0);

    const first = hotels[0];
    expect(first.provider).toBe('STAYING_API');
    expect(first.platform).toBeDefined();
    expect(first.name).toBeDefined();
    expect(first.pricePerNight).toBeGreaterThan(0);
    expect(first.currency).toBe('VND');
    expect(first.thumbnailUrl).toBeDefined();
    expect(first.starRating).toBeGreaterThanOrEqual(1);
    expect(first.reviewScore).toBeGreaterThan(0);
  }, 25000);
});
