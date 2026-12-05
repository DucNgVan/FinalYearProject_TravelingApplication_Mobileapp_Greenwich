const request = require('supertest');
const app = require('../../src/app');
const duffelProvider = require('../../src/providers/duffel.provider');

describe('Integration Test: GET /api/v1/hotels/search (TDD RED Phase)', () => {
  const getFutureDate = (daysAhead) => {
    const d = new Date();
    d.setDate(d.getDate() + daysAhead);
    return d.toISOString().split('T')[0];
  };

  const validCheckIn = getFutureDate(7);
  const validCheckOut = getFutureDate(10); // 3 nights

  beforeEach(() => {
    jest.spyOn(duffelProvider, 'searchHotels').mockResolvedValue([
      {
        id: 'duffel-acc-01',
        provider: 'DUFFEL_STAYS',
        name: 'Vinpearl Luxury Da Nang',
        city: 'Da Nang',
        address: 'Truong Sa, Da Nang',
        starRating: 5,
        reviewScore: 9.4,
        pricePerNight: 2800000,
        currency: 'VND',
        thumbnailUrl: 'https://images.unsplash.com/photo-1566073771259-6a8506099945?w=600',
      },
      {
        id: 'duffel-acc-02',
        provider: 'DUFFEL_STAYS',
        name: 'Novotel Danang Premier',
        city: 'Da Nang',
        address: 'Bach Dang, Da Nang',
        starRating: 4,
        reviewScore: 8.8,
        pricePerNight: 1750000,
        currency: 'VND',
        thumbnailUrl: 'https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?w=600',
      },
    ]);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('RED-BK-10: should return 200 OK with hotel options for valid query parameters', async () => {
    const res = await request(app)
      .get('/api/v1/hotels/search')
      .query({
        city: 'DaNang',
        checkIn: validCheckIn,
        checkOut: validCheckOut,
        guests: 2,
        rooms: 1,
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.hotels).toBeInstanceOf(Array);
    expect(res.body.data.hotels.length).toBeGreaterThan(0);

    const firstHotel = res.body.data.hotels[0];
    expect(firstHotel.name).toBeDefined();
    expect(firstHotel.pricePerNight).toBeGreaterThan(0);
    expect(firstHotel.totalPrice).toBe(firstHotel.pricePerNight * 3);
    expect(firstHotel.nights).toBe(3);
  });

  test('RED-BK-11: should return 400 Bad Request when checkOut is earlier than or equal to checkIn', async () => {
    const res = await request(app)
      .get('/api/v1/hotels/search')
      .query({
        city: 'DaNang',
        checkIn: validCheckIn,
        checkOut: validCheckIn, // 0 nights
        guests: 2,
        rooms: 1,
      });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.message).toMatch(/checkOut|after/i);
  });

  test('RED-BK-12: should return 400 Bad Request when guests exceed capacity (maximum 4 guests per room)', async () => {
    const res = await request(app)
      .get('/api/v1/hotels/search')
      .query({
        city: 'DaNang',
        checkIn: validCheckIn,
        checkOut: validCheckOut,
        guests: 6, // 6 guests in 1 room exceeds 4
        rooms: 1,
      });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.message).toMatch(/capacity|room|guest/i);
  });

  test('should filter hotels by minRating and maxPrice', async () => {
    const res = await request(app)
      .get('/api/v1/hotels/search')
      .query({
        city: 'DaNang',
        checkIn: validCheckIn,
        checkOut: validCheckOut,
        guests: 2,
        rooms: 1,
        minRating: 4,
        maxPrice: 3000000,
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    const { hotels } = res.body.data;
    hotels.forEach((hotel) => {
      expect(hotel.starRating).toBeGreaterThanOrEqual(4);
      expect(hotel.pricePerNight).toBeLessThanOrEqual(3000000);
    });
  });

  test('RED-BK-HOTEL-REV-01: GET /api/v1/hotels/:hotelId/reviews should return 200 OK with hotel reviews and AI sentiment', async () => {
    const res = await request(app).get('/api/v1/hotels/lpe00f4/reviews');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toBeDefined();
    expect(res.body.data.hotelId).toBe('lpe00f4');
    expect(res.body.data.reviews).toBeInstanceOf(Array);
  });

  test('RED-BK-HOTEL-DET-01: GET /api/v1/hotels/:hotelId/details should return 200 OK with hotel details and policies', async () => {
    const res = await request(app).get('/api/v1/hotels/lpe00f4/details');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toBeDefined();
    expect(res.body.data.id).toBe('lpe00f4');
  });
});
