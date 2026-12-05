/**
 * Unit Test: StayingAPI Hotel Provider (RED Phase)
 * 
 * Verifies StayingAPI integration for cross-platform accommodation search (Booking.com, Airbnb, Vrbo, Google Hotels),
 * schema mapping to UnifiedHotel, currency conversion, error handling, and BookingService integration.
 */

const stayingApiProvider = require('../../../src/providers/stayingapi.provider');

describe('Unit Test: StayingAPI Hotel Provider (RED Phase)', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.clearAllMocks();
  });

  const mockStayingApiResponse = {
    data: [
      {
        id: 'stays_booking_abramovic2',
        platform: 'booking',
        platformListingId: 'abramovic2',
        url: 'https://www.booking.com/hotel/hr/abramovic2.html',
        name: 'Apartments Abramovic 2',
        propertyType: 'apartment',
        location: {
          lat: 16.0748,
          lng: 108.2243,
          city: 'Da Nang',
          address: '36 Bach Dang Street, Da Nang, Vietnam',
        },
        starRating: 4,
        guestRating: 9.4,
        reviewCount: 318,
        amenities: ['wifi', 'air_conditioning', 'pool'],
        images: ['https://images.stayingapi.example/fixtures/booking-abramovic2-1.jpg'],
        price: {
          currency: 'EUR',
          nightlyPrice: 100,
          totalPrice: 300,
          nights: 3,
        },
      },
      {
        id: 'stays_airbnb_42307961',
        platform: 'airbnb',
        platformListingId: '42307961',
        url: 'https://www.airbnb.com/rooms/42307961',
        name: 'Seafront Villa Da Nang',
        propertyType: 'villa',
        location: {
          city: 'Da Nang',
          address: 'My Khe Beach, Da Nang',
        },
        starRating: null,
        guestRating: 4.9,
        images: [],
        price: {
          currency: 'USD',
          nightlyPrice: 120,
          totalPrice: 360,
        },
      },
    ],
    meta: {
      requestId: 'req_01M7ME6J1XWSMSJZFVBAJTJVEQ',
      platforms: ['booking', 'airbnb'],
    },
  };

  test('RED-STAYINGAPI-01: searchHotels should call StayingAPI endpoint with Bearer auth and map to UnifiedHotel', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: jest.fn().mockResolvedValue(mockStayingApiResponse),
    });

    expect(typeof stayingApiProvider.searchHotels).toBe('function');

    const hotels = await stayingApiProvider.searchHotels({
      city: 'Da Nang',
      checkIn: '2026-12-01',
      checkOut: '2026-12-04',
      guests: 2,
      rooms: 1,
    });

    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/v1/search'),
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: expect.stringMatching(/Bearer stay_/),
        }),
      })
    );

    expect(hotels).toHaveLength(2);
    expect(hotels[0]).toMatchObject({
      id: 'stays_booking_abramovic2',
      provider: 'STAYING_API',
      platform: 'booking',
      name: 'Apartments Abramovic 2',
      city: 'Da Nang',
      starRating: 4,
      reviewScore: 9.4,
      currency: 'VND',
    });
    // EUR converted to VND (100 * 27000)
    expect(hotels[0].pricePerNight).toBe(2700000);
    expect(hotels[0].thumbnailUrl).toBe('https://images.stayingapi.example/fixtures/booking-abramovic2-1.jpg');
  });

  test('RED-STAYINGAPI-02: searchHotels should convert USD to VND and handle missing rating and images gracefully', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: jest.fn().mockResolvedValue(mockStayingApiResponse),
    });

    const hotels = await stayingApiProvider.searchHotels({
      city: 'Da Nang',
      checkIn: '2026-12-01',
      checkOut: '2026-12-04',
    });

    const airbnbStay = hotels[1];
    expect(airbnbStay.platform).toBe('airbnb');
    // USD converted to VND (120 * 25000)
    expect(airbnbStay.pricePerNight).toBe(3000000);
    expect(airbnbStay.starRating).toBe(4); // default fallback
    expect(airbnbStay.thumbnailUrl).toMatch(/https:\/\/images\.unsplash\.com/); // fallback image
  });

  test('RED-STAYINGAPI-03: searchHotels should throw error if API key missing or HTTP error returned', async () => {
    const originalKey = process.env.STAYINGAPI_KEY;
    const originalDuffelStays = process.env.DUFFEL_STAYS_API_TOKEN;
    delete process.env.STAYINGAPI_KEY;
    delete process.env.DUFFEL_STAYS_API_TOKEN;

    await expect(
      stayingApiProvider.searchHotels({
        city: 'Da Nang',
        checkIn: '2026-12-01',
        checkOut: '2026-12-04',
      })
    ).rejects.toThrow(/STAYINGAPI_KEY is not configured/);

    process.env.STAYINGAPI_KEY = originalKey;
    process.env.DUFFEL_STAYS_API_TOKEN = originalDuffelStays;

    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 500,
      text: jest.fn().mockResolvedValue('Internal Server Error in StayingAPI'),
    });

    await expect(
      stayingApiProvider.searchHotels({
        city: 'Da Nang',
        checkIn: '2026-12-01',
        checkOut: '2026-12-04',
      })
    ).rejects.toThrow(/StayingAPI returned 500/);
  });

  test('RED-STAYINGAPI-04: BookingService should use stayingApiProvider when STAYINGAPI_KEY is configured and set dataSource STAYING_API_LIVE', async () => {
    const bookingService = require('../../../src/services/booking.service');
    const cacheService = require('../../../src/services/cache.service');
    await cacheService.flush();

    const oldKey = process.env.STAYINGAPI_KEY;
    const oldNuiteeKey = process.env.NUITEE_API_KEY;
    delete process.env.NUITEE_API_KEY;
    process.env.STAYINGAPI_KEY = 'stay_test_dummy';
    const spyStaying = jest.spyOn(stayingApiProvider, 'searchHotels').mockResolvedValueOnce([
      {
        id: 'stay_01',
        provider: 'STAYING_API',
        platform: 'booking',
        name: 'Hilton Da Nang',
        city: 'Da Nang',
        pricePerNight: 2000000,
        currency: 'VND',
        starRating: 5,
        reviewScore: 9.1,
      },
    ]);

    const result = await bookingService.searchHotels({
      city: 'Da Nang',
      checkIn: '2026-12-01',
      checkOut: '2026-12-04',
      guests: 2,
      rooms: 1,
    });

    expect(spyStaying).toHaveBeenCalled();
    expect(result.hotels).toHaveLength(1);
    expect(result.hotels[0].name).toBe('Hilton Da Nang');
    expect(result.meta.dataSource).toBe('STAYING_API_LIVE');

    if (oldKey) {
      process.env.STAYINGAPI_KEY = oldKey;
    } else {
      delete process.env.STAYINGAPI_KEY;
    }
    if (oldNuiteeKey) {
      process.env.NUITEE_API_KEY = oldNuiteeKey;
    }
    spyStaying.mockRestore();
  });
});
