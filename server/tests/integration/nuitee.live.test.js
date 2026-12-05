require('dotenv').config({ path: require('path').resolve(__dirname, '../../../.env') });
const nuiteeProvider = require('../../src/providers/nuitee.provider');

describe('Integration Test: Nuitée Connect (LiteAPI) Live Sandbox API', () => {
  const token = process.env.NUITEE_API_KEY;

  beforeAll(() => {
    if (!token) {
      console.warn('Skipping live Nuitée test: NUITEE_API_KEY is not configured');
    }
  });

  test('RED-NUITEE-LIVE-01: searches live hotels via Nuitée Connect with sandbox key', async () => {
    if (!token) return;

    const hotels = await nuiteeProvider.searchHotels({
      city: 'Da Nang',
      checkIn: '2026-12-01',
      checkOut: '2026-12-03',
      guests: 2,
    });

    expect(Array.isArray(hotels)).toBe(true);
    expect(hotels.length).toBeGreaterThan(0);

    const first = hotels[0];
    expect(first.provider).toBe('NUITEE');
    expect(first.name).toBeDefined();
    expect(first.pricePerNight).toBeGreaterThan(0);
    expect(first.currency).toBe('VND');
    expect(first.thumbnailUrl).toBeDefined();
    expect(first.starRating).toBeGreaterThanOrEqual(1);
    expect(first.reviewScore).toBeGreaterThan(0);
  }, 25000);

  test('RED-NUITEE-LIVE-02: fetches hotel reviews & sentiment analysis via live sandbox', async () => {
    if (!token) return;

    // Use known sandbox hotel id 'lpe00f4' (Meliá Vinpearl Danang Riverfront)
    const result = await nuiteeProvider.getHotelReviews('lpe00f4', { getSentiment: true });

    expect(result).toBeDefined();
    expect(result.hotelId).toBe('lpe00f4');
    expect(Array.isArray(result.reviews)).toBe(true);
    expect(result.sentiment).toBeDefined();
    expect(Array.isArray(result.sentiment.categories)).toBe(true);
  }, 25000);

  test('RED-NUITEE-LIVE-03: fetches full hotel details & policies via live sandbox', async () => {
    if (!token) return;

    const details = await nuiteeProvider.getHotelDetails('lpe00f4');

    expect(details).toBeDefined();
    expect(details.id).toBe('lpe00f4');
    expect(details.name).toContain('Danang');
    expect(details.policies).toBeDefined();
    expect(details.policies.checkout).toBeDefined();
    expect(Array.isArray(details.images)).toBe(true);
  }, 25000);
});
