const bookingService = require('../../../src/services/booking.service');
const nuiteeProvider = require('../../../src/providers/nuitee.provider');

describe('TDD RED: Hotel Details Multi-Photo Gallery API', () => {
  const originalNuiteeKey = process.env.NUITEE_API_KEY;

  afterEach(() => {
    process.env.NUITEE_API_KEY = originalNuiteeKey;
    jest.restoreAllMocks();
  });

  test('RED-HTL-GAL-BE-01: getHotelDetails normalizes Nuitée hotelImages objects into HD URL strings and returns at least 5 photos', async () => {
    process.env.NUITEE_API_KEY = 'sand_test_key';
    jest.spyOn(nuiteeProvider, 'getHotelDetails').mockResolvedValueOnce({
      id: 'htl-nuitee-01',
      name: 'InterContinental Danang',
      description: 'Luxury beachfront resort',
      images: [
        { urlHd: 'https://cdn.liteapi.travel/hd1.jpg', url: 'https://cdn.liteapi.travel/s1.jpg' },
        { urlHd: 'https://cdn.liteapi.travel/hd2.jpg', url: 'https://cdn.liteapi.travel/s2.jpg' },
      ],
      policies: { checkinStart: '14:00', checkout: '12:00' },
    });

    const details = await bookingService.getHotelDetails('htl-nuitee-01');

    expect(Array.isArray(details.images)).toBe(true);
    expect(details.images.length).toBeGreaterThanOrEqual(5);
    expect(typeof details.images[0]).toBe('string');
    expect(details.images[0]).toBe('https://cdn.liteapi.travel/hd1.jpg');
    expect(details.images[1]).toBe('https://cdn.liteapi.travel/hd2.jpg');
  });

  test('RED-HTL-GAL-BE-02: getHotelDetails gracefully returns a rich multi-photo gallery (>= 5 photos) even when Nuitée key is absent or fails', async () => {
    delete process.env.NUITEE_API_KEY;

    const details = await bookingService.getHotelDetails('htl-fallback-01');

    expect(Array.isArray(details.images)).toBe(true);
    expect(details.images.length).toBeGreaterThanOrEqual(5);
    expect(details.images.every((url) => typeof url === 'string' && url.startsWith('http'))).toBe(true);
  });
});
