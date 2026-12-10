const request = require('supertest');
const app = require('../../src/app');
const userRepository = require('../../src/repositories/user.repository');
const tokenService = require('../../src/services/token.service');

describe('TD-113 Backend RED: Itinerary Rename, Completed Status & Full Deletion Lifecycle', () => {
  let ownerId;
  let ownerToken;
  let outsiderToken;
  let tripId;

  beforeAll(async () => {
    const ownerEmail = `td113_owner_${Date.now()}@nomadix.test`;
    const owner = await userRepository.create({
      email: ownerEmail,
      passwordHash: '$2b$12$dummyhashvalue12345678901234567890123456789012',
      fullName: 'Duc Owner',
      role: 'traveler',
    });
    ownerId = owner.id;
    ownerToken = tokenService.generateAccessToken({
      userId: ownerId,
      email: ownerEmail,
      role: 'traveler',
    });

    const outsiderEmail = `td113_outsider_${Date.now()}@nomadix.test`;
    const outsider = await userRepository.create({
      email: outsiderEmail,
      passwordHash: '$2b$12$dummyhashvalue12345678901234567890123456789012',
      fullName: 'Stranger Viewer',
      role: 'traveler',
    });
    outsiderToken = tokenService.generateAccessToken({
      userId: outsider.id,
      email: outsiderEmail,
      role: 'traveler',
    });

    const createRes = await request(app)
      .post('/api/v1/itineraries')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        title: 'Da Nang Initial Trip',
        destinationCity: 'Da Nang',
        startDate: '2026-12-20',
        endDate: '2026-12-21',
        days: [{ dayNumber: 1, dayIndex: 1, title: 'Day 1', items: [] }],
      });

    tripId = createRes.body?.data?.itinerary?.id || createRes.body?.data?.itinerary?._id;
  });

  test('RED-TD113-BE-01: PATCH /api/v1/itineraries/:id lets OWNER rename title and mark status COMPLETED, rejects empty title (400), and blocks outsider (403)', async () => {
    // Empty title must return 400
    const badRes = await request(app)
      .patch(`/api/v1/itineraries/${tripId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ title: '   ' });
    expect(badRes.status).toBe(400);

    // Outsider must be blocked with 403
    const forbidRes = await request(app)
      .patch(`/api/v1/itineraries/${tripId}`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .send({ title: 'Hacked Trip Name' });
    expect(forbidRes.status).toBe(403);

    // Owner updates title and marks COMPLETED
    const okRes = await request(app)
      .patch(`/api/v1/itineraries/${tripId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        title: 'Da Nang Summer Squad 2026',
        status: 'COMPLETED',
        progressPercentage: 100,
      });

    expect(okRes.status).toBe(200);
    const updated = okRes.body?.data?.itinerary;
    expect(updated?.title).toBe('Da Nang Summer Squad 2026');
    expect(updated?.status).toBe('COMPLETED');
    expect(updated?.progressPercentage).toBe(100);
  });

  test('RED-TD113-BE-02: DELETE /api/v1/itineraries/:id removes trip from owner itineraries and public blueprints', async () => {
    // Publish first so we confirm deletion also clears Explore
    await request(app)
      .patch(`/api/v1/itineraries/${tripId}/privacy`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ privacyLevel: 'PUBLIC_BLUEPRINT_NO_PHOTOS' });

    const delRes = await request(app)
      .delete(`/api/v1/itineraries/${tripId}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(delRes.status).toBe(200);

    const listRes = await request(app)
      .get('/api/v1/itineraries')
      .set('Authorization', `Bearer ${ownerToken}`);
    const ids = (listRes.body?.data?.itineraries || []).map((t) => String(t.id || t._id));
    expect(ids).not.toContain(String(tripId));

    const bpRes = await request(app).get('/api/v1/blueprints');
    const bpIds = (bpRes.body?.data || []).map((b) => String(b.id));
    expect(bpIds).not.toContain(String(tripId));
  });
});
