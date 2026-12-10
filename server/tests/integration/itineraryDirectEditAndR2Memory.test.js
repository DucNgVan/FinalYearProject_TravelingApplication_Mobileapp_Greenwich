const request = require('supertest');
const app = require('../../src/app');
const userRepository = require('../../src/repositories/user.repository');
const tokenService = require('../../src/services/token.service');

// Minimal valid 1x1 PNG data URI WITH embedded newlines (reproducing iOS base64 line breaks!)
const TINY_PNG_WITH_NEWLINES =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB\nCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==';

describe('TD-109 Backend RED: Direct Itinerary Stop Editing (Cross-Day Swap / Move & Drop / New Spot Re-Optimize), Bulletproof R2 Memory Upload & 1-Time Unified Consent', () => {
  let ownerId;
  let ownerToken;
  let tripId;

  beforeAll(async () => {
    const email = `td109_owner_${Date.now()}@nomadix.test`;
    const u = await userRepository.create({
      email,
      passwordHash: '$2b$12$dummyhashvalue12345678901234567890123456789012',
      fullName: 'Duc Planner',
      role: 'traveler',
    });
    ownerId = u.id;
    ownerToken = tokenService.generateAccessToken({
      userId: ownerId,
      email,
      role: 'traveler',
    });

    // Create Navigator's exact Da Nang 2-day scenario:
    // Day 1: Cầu Rồng, Mì Quảng Bà Mua, Bán đảo Sơn Trà, Madame Lân Restaurant
    // Day 2: Cầu Thuận Phước, Ngũ Hành Sơn
    const createRes = await request(app)
      .post('/api/v1/itineraries')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        title: 'Da Nang Squad Edit Test',
        destinationCity: 'Da Nang',
        startDate: '2026-12-22',
        endDate: '2026-12-23',
        tripPace: 'BALANCED',
        days: [
          {
            dayNumber: 1,
            dayIndex: 1,
            title: 'Day 1',
            distanceKm: 14.5,
            items: [
              {
                id: 'stop-dragon',
                name: 'Cầu Rồng (Dragon Bridge)',
                category: 'Sights',
                lat: 16.0611,
                lng: 108.2238,
                startTime: '08:30',
                endTime: '10:00',
              },
              {
                id: 'stop-miquang',
                name: 'Mì Quảng Bà Mua',
                category: 'Food',
                lat: 16.0681,
                lng: 108.2209,
                startTime: '11:30',
                endTime: '12:30',
              },
              {
                id: 'stop-sontra',
                name: 'Bán đảo Sơn Trà',
                category: 'Nature',
                lat: 16.1066,
                lng: 108.2775,
                startTime: '14:00',
                endTime: '16:00',
              },
              {
                id: 'stop-madame',
                name: 'Madame Lan Restaurant',
                category: 'Food',
                lat: 16.0748,
                lng: 108.2241,
                startTime: '18:30',
                endTime: '20:00',
              },
            ],
          },
          {
            dayNumber: 2,
            dayIndex: 2,
            title: 'Day 2',
            distanceKm: 11.2,
            items: [
              {
                id: 'stop-thuanphuoc',
                name: 'Cầu Thuận Phước (Suspension Bridge)',
                category: 'Sights',
                lat: 16.0947,
                lng: 108.2211,
                startTime: '08:30',
                endTime: '10:00',
              },
              {
                id: 'stop-marble',
                name: 'Marble Mountains (Ngũ Hành Sơn)',
                category: 'Culture',
                lat: 16.0044,
                lng: 108.2638,
                startTime: '14:00',
                endTime: '16:00',
              },
            ],
          },
        ],
      });

    expect(createRes.status).toBe(201);
    const created = createRes.body.data?.itinerary || createRes.body.data;
    tripId = created?.id || created?._id;
    expect(tripId).toBeTruthy();
  });

  test('RED-TD109-BE-01: POST /api/v1/trips/:tripId/memories accepts photoDataUri (even with iOS base64 newlines) and uploads directly to real HTTPS/R2 storage (never saving file:// or mock cloudinary URL)', async () => {
    const res = await request(app)
      .post(`/api/v1/trips/${tripId}/memories`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        stopId: 'stop-dragon',
        dayNumber: 1,
        photoUri: 'file:///Users/local/simulator/tmp-photo.jpg',
        photoDataUri: TINY_PNG_WITH_NEWLINES,
        note: 'Sunset over Han River',
        locationName: 'Cầu Rồng (Dragon Bridge)',
        city: 'Da Nang',
      });

    expect(res.status).toBe(201);
    const savedPhoto = res.body.data?.photoUri || '';
    expect(savedPhoto).toMatch(/^https?:\/\//i);
    expect(savedPhoto).not.toContain('file://');
    expect(savedPhoto).not.toContain('res.cloudinary.com/nomadix/image/upload/v1/receipts');
    expect(savedPhoto).not.toContain('res.cloudinary.com/nomadix-demo');
  });

  test('RED-TD109-BE-02: GET /alternatives flags Cầu Thuận Phước on Day 2 + nearby corridor spots; PATCH /edit CROSS_DAY_SWAP swaps Cầu Rồng <-> Cầu Thuận Phước and re-optimizes both days with zero duplicates', async () => {
    const altRes = await request(app)
      .get(`/api/v1/itineraries/${tripId}/days/1/alternatives`)
      .query({ stopId: 'stop-dragon', q: 'Thuận Phước' })
      .set('Authorization', `Bearer ${ownerToken}`);

    expect(altRes.status).toBe(200);
    const altData = altRes.body.data;
    expect(Array.isArray(altData?.otherDayStops)).toBe(true);
    expect(
      altData.otherDayStops.some(
        (s) => s.id === 'stop-thuanphuoc' && Number(s.sourceDayNumber) === 2
      )
    ).toBe(true);
    expect(Array.isArray(altData?.nearbyAlternatives)).toBe(true);

    // Execute CROSS_DAY_SWAP: replace stop-dragon (Day 1) with stop-thuanphuoc (Day 2)
    const swapRes = await request(app)
      .patch(`/api/v1/itineraries/${tripId}/days/1/edit`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        action: 'CROSS_DAY_SWAP',
        targetStopId: 'stop-dragon',
        sourceDayNumber: 2,
        sourceStopId: 'stop-thuanphuoc',
      });

    expect(swapRes.status).toBe(200);
    const updatedTrip = swapRes.body.data?.itinerary;
    expect(updatedTrip).toBeTruthy();

    const day1Ids = (updatedTrip.days[0]?.items || []).map((i) => i.id);
    const day2Ids = (updatedTrip.days[1]?.items || []).map((i) => i.id);

    expect(day1Ids).toContain('stop-thuanphuoc');
    expect(day1Ids).not.toContain('stop-dragon');
    expect(day2Ids).toContain('stop-dragon');
    expect(day2Ids).not.toContain('stop-thuanphuoc');

    // Both days must have recalculated startTime & transit/distanceKm
    expect(updatedTrip.days[0].items.every((it) => Boolean(it.startTime))).toBe(true);
    expect(typeof updatedTrip.days[0].distanceKm).toBe('number');
    expect(typeof updatedTrip.days[1].distanceKm).toBe('number');
  });

  test('RED-TD109-BE-03: PATCH /edit SWAP_NEW replaces stop with brand-new place outside plan & re-optimizes; MOVE_AND_DROP moves stop without duplicates; PATCH /privacy stores 1-time allowAnonymousPoiGrounding', async () => {
    // 1. Replace stop-marble on Day 2 with a brand-new place outside the plan (My Khe Beach)
    const newSwapRes = await request(app)
      .patch(`/api/v1/itineraries/${tripId}/days/2/edit`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        action: 'SWAP_NEW',
        targetStopId: 'stop-marble',
        replacementStop: {
          id: 'spot-my-khe-new',
          name: 'My Khe Beach',
          category: 'Nature',
          lat: 16.0596,
          lng: 108.2478,
          description: 'Iconic white-sand beach ideal for sunrise walks.',
        },
      });

    expect(newSwapRes.status).toBe(200);
    const tripAfterNew = newSwapRes.body.data?.itinerary;
    const d2Names = (tripAfterNew.days[1]?.items || []).map((i) => i.name);
    expect(d2Names).toContain('My Khe Beach');
    expect(d2Names).not.toContain('Marble Mountains (Ngũ Hành Sơn)');

    // 2. MOVE_AND_DROP: pull My Khe Beach from Day 2 onto Day 1 replacing stop-sontra (dropping Son Tra)
    const moveDropRes = await request(app)
      .patch(`/api/v1/itineraries/${tripId}/days/1/edit`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        action: 'MOVE_AND_DROP',
        targetStopId: 'stop-sontra',
        sourceDayNumber: 2,
        sourceStopId: 'spot-my-khe-new',
      });

    expect(moveDropRes.status).toBe(200);
    const tripAfterMove = moveDropRes.body.data?.itinerary;
    const d1AfterMove = (tripAfterMove.days[0]?.items || []).map((i) => i.id);
    const d2AfterMove = (tripAfterMove.days[1]?.items || []).map((i) => i.id);
    expect(d1AfterMove).toContain('spot-my-khe-new');
    expect(d1AfterMove).not.toContain('stop-sontra');
    expect(d2AfterMove).not.toContain('spot-my-khe-new');

    // 3. Unified 1-time consent in PATCH /privacy supports allowAnonymousPoiGrounding (OFF by default, opt-in once)
    const consentRes = await request(app)
      .patch(`/api/v1/itineraries/${tripId}/privacy`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        privacyLevel: 'PUBLIC_BLUEPRINT_NO_PHOTOS',
        allowAnonymousPoiGrounding: true,
      });

    expect(consentRes.status).toBe(200);
    expect(consentRes.body.data?.allowAnonymousPoiGrounding).toBe(true);
  });
});
