const request = require('supertest');
const app = require('../../src/app');
const { generateAccessToken } = require('../../src/services/token.service');

describe('TDD RED (TD-157): Cross-Platform Bookings Persistence (/api/v1/bookings) on PostgreSQL', () => {
  const userAId = `u-bk-a-${Date.now()}`;
  const userBId = `u-bk-b-${Date.now()}`;
  const tokenA = generateAccessToken({ userId: userAId, email: 'userA@nomadix.app', role: 'traveler' });
  const tokenB = generateAccessToken({ userId: userBId, email: 'userB@nomadix.app', role: 'traveler' });

  test('RED-BK-SYNC-BE-01: POST /api/v1/bookings/flights & /hotels persist idempotently and GET /api/v1/bookings isolates by authenticated user', async () => {
    const flightPayload = {
      pnr: `NX-SYNC-${Date.now().toString().slice(-4)}`,
      ticketNumber: '738-1234567890',
      paymentRef: `NX-PAY-FLT-${Date.now()}`,
      cardLast4: '4242',
      totalAmount: 1850000,
      currency: 'VND',
      fareTier: 'Classic',
      contactEmail: 'userA@nomadix.app',
      contactPhone: '0901234567',
      flight: {
        id: 'flt-vn-240',
        airlineCode: 'VN',
        airlineName: 'Vietnam Airlines',
        airlineLogo: 'https://images.kiwi.com/airlines/64x64/VN.png',
        flightNumber: 'VN-0240',
        aircraft: 'Airbus A321',
        origin: 'SGN',
        originCity: 'Ho Chi Minh City',
        destination: 'DAD',
        destinationCity: 'Da Nang',
        departureTime: '2026-12-30T08:00:00Z',
        arrivalTime: '2026-12-30T09:20:00Z',
        durationMinutes: 80,
        stops: 0,
        cabinClass: 'ECONOMY',
        baggageSummary: '1 checked bag (20kg) • 1 carry-on (7kg)',
      },
      passengers: [
        {
          fullName: 'Nguyen Van Duc',
          email: 'userA@nomadix.app',
          seat: '12A',
        },
      ],
    };

    const createFlt = await request(app)
      .post('/api/v1/bookings/flights')
      .set('Authorization', `Bearer ${tokenA}`)
      .send(flightPayload);

    expect(createFlt.status).toBe(201);
    expect(createFlt.body.success).toBe(true);
    expect(createFlt.body.data.ticket.pnr).toBe(flightPayload.pnr);
    expect(createFlt.body.data.ticket.origin).toBe('SGN');
    expect(createFlt.body.data.ticket.destination).toBe('DAD');

    // Idempotent duplicate POST with same PNR returns same record without duplicating
    const dupFlt = await request(app)
      .post('/api/v1/bookings/flights')
      .set('Authorization', `Bearer ${tokenA}`)
      .send(flightPayload);
    expect([200, 201]).toContain(dupFlt.status);
    expect(dupFlt.body.data.ticket.id).toBe(createFlt.body.data.ticket.id);

    const hotelPayload = {
      voucherCode: `NX-HTL-${Date.now().toString().slice(-4)}`,
      paymentRef: `NX-PAY-HTL-${Date.now()}`,
      cardLast4: '4242',
      checkIn: '2026-12-30',
      checkOut: '2027-01-02',
      nights: 3,
      rooms: 1,
      guests: 2,
      roomType: 'Deluxe King Room',
      guestName: 'Nguyen Van Duc',
      contactEmail: 'userA@nomadix.app',
      totalAmount: 5550000,
      currency: 'VND',
      hotel: {
        id: 'htl-dn-1',
        name: 'Vinpearl Resort & Spa Da Nang',
        city: 'Da Nang',
        address: 'Non Nuoc Beach, Da Nang',
        starRating: 5,
        reviewScore: 9.4,
        pricePerNight: 1850000,
        thumbnailUrl: 'https://images.unsplash.com/photo-1566073771259-6a8506099945',
      },
    };

    const createHtl = await request(app)
      .post('/api/v1/bookings/hotels')
      .set('Authorization', `Bearer ${tokenA}`)
      .send(hotelPayload);

    expect(createHtl.status).toBe(201);
    expect(createHtl.body.data.stay.voucherCode).toBe(hotelPayload.voucherCode);
    expect(createHtl.body.data.stay.hotelName).toBe('Vinpearl Resort & Spa Da Nang');

    // User A fetches synced bookings -> sees 1 flight (not duplicated) + 1 hotel
    const listA = await request(app)
      .get('/api/v1/bookings')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(listA.status).toBe(200);
    expect(listA.body.data.bookedTickets).toHaveLength(1);
    expect(listA.body.data.bookedHotels).toHaveLength(1);

    // User B fetches bookings -> strictly isolated (0 tickets, 0 hotels)
    const listB = await request(app)
      .get('/api/v1/bookings')
      .set('Authorization', `Bearer ${tokenB}`);
    expect(listB.status).toBe(200);
    expect(listB.body.data.bookedTickets).toHaveLength(0);
    expect(listB.body.data.bookedHotels).toHaveLength(0);
  });

  test('RED-BK-SYNC-BE-02: PATCH /api/v1/bookings/:bookingId/status updates status for owner and blocks other users with 403', async () => {
    const createRes = await request(app)
      .post('/api/v1/bookings/flights')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        pnr: `NX-REF-${Date.now().toString().slice(-4)}`,
        totalAmount: 1200000,
        currency: 'VND',
        contactEmail: 'userA@nomadix.app',
        flight: {
          airlineCode: 'VJ',
          airlineName: 'VietJet Air',
          flightNumber: 'VJ-118',
          origin: 'HAN',
          destination: 'DAD',
          departureTime: '2026-12-31T08:00:00Z',
          arrivalTime: '2026-12-31T09:20:00Z',
          durationMinutes: 80,
          stops: 0,
        },
        passengers: [{ fullName: 'Nguyen Van Duc', seat: '8C' }],
      });

    expect(createRes.status).toBe(201);
    const bookingId = createRes.body.data.ticket.id;

    // Outsider cannot cancel/refund User A's booking
    const forbiddenRes = await request(app)
      .patch(`/api/v1/bookings/${bookingId}/status`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ status: 'REFUNDED' });
    expect(forbiddenRes.status).toBe(403);

    // Owner updates booking status to REFUNDED
    const okRes = await request(app)
      .patch(`/api/v1/bookings/${bookingId}/status`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ status: 'REFUNDED' });
    expect(okRes.status).toBe(200);
    expect(okRes.body.data.status).toBe('REFUNDED');
  });
});
