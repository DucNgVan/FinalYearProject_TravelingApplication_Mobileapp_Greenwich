const request = require('supertest');
const app = require('../../src/app');
const userRepository = require('../../src/repositories/user.repository');
const { generateAccessToken } = require('../../src/services/token.service');

describe('TDD RED (TD-117): Real Squad Collaboration, Invite Codes & DB Packing Checklist', () => {
  let ownerUser;
  let friendBUser;
  let friendCUser;
  let outsiderUser;

  let ownerToken;
  let friendBToken;
  let friendCToken;
  let outsiderToken;

  let tripId;
  let inviteCode;

  beforeAll(async () => {
    const suffix = Date.now();
    ownerUser = await userRepository.create({
      email: `owner-${suffix}@nomadix.vn`,
      passwordHash: 'hash-owner',
      fullName: 'Nguyen Van Duc',
    });
    friendBUser = await userRepository.create({
      email: `friendb-${suffix}@nomadix.vn`,
      passwordHash: 'hash-b',
      fullName: 'Tran Minh Anh',
    });
    friendCUser = await userRepository.create({
      email: `friendc-${suffix}@nomadix.vn`,
      passwordHash: 'hash-c',
      fullName: 'Le Quoc Bao',
    });
    outsiderUser = await userRepository.create({
      email: `outsider-${suffix}@nomadix.vn`,
      passwordHash: 'hash-out',
      fullName: 'Stranger User',
    });

    ownerToken = generateAccessToken({ userId: ownerUser.id, email: ownerUser.email, role: 'traveler' });
    friendBToken = generateAccessToken({ userId: friendBUser.id, email: friendBUser.email, role: 'traveler' });
    friendCToken = generateAccessToken({ userId: friendCUser.id, email: friendCUser.email, role: 'traveler' });
    outsiderToken = generateAccessToken({ userId: outsiderUser.id, email: outsiderUser.email, role: 'traveler' });
  });

  test('RED-TD117-BE-01: Create trip generates real inviteCode + empty packingList, and real email invites validate registered users', async () => {
    const createRes = await request(app)
      .post('/api/v1/itineraries')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        title: 'Da Nang Real Squad Trip',
        destinationCity: 'Da Nang',
        startDate: '2026-12-20',
        endDate: '2026-12-23',
        visibility: 'PRIVATE',
      });

    expect(createRes.status).toBe(201);
    const trip = createRes.body.data.itinerary;
    tripId = trip.id || trip._id;
    inviteCode = trip.inviteCode;

    // Real persisted inviteCode and zero sample packing items
    expect(typeof inviteCode).toBe('string');
    expect(inviteCode).toMatch(/^nx[a-z0-9]{6,}$/i);
    expect(Array.isArray(trip.packingList)).toBe(true);
    expect(trip.packingList).toHaveLength(0);

    // Owner collaborator enriched with real profile
    expect(trip.collaborators[0]).toEqual(
      expect.objectContaining({
        userId: ownerUser.id,
        email: ownerUser.email,
        fullName: 'Nguyen Van Duc',
        role: 'OWNER',
        status: 'ACCEPTED',
      })
    );

    // Search registered users excludes caller and finds Friend B
    const searchRes = await request(app)
      .get(`/api/v1/itineraries/users/search?q=${encodeURIComponent('Tran Minh Anh')}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data.users).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: friendBUser.id, email: friendBUser.email, fullName: 'Tran Minh Anh' }),
      ])
    );
    expect(searchRes.body.data.users.some((u) => u.id === ownerUser.id)).toBe(false);

    // Unregistered email must be rejected with 404 USER_NOT_FOUND
    const unknownRes = await request(app)
      .post(`/api/v1/itineraries/${tripId}/collaborators`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ email: 'not-registered-anywhere@nomadix.vn', role: 'EDITOR' });
    expect(unknownRes.status).toBe(404);
    expect(unknownRes.body.error.code).toBe('USER_NOT_FOUND');

    // Inviting self must be rejected with 400 CANNOT_INVITE_SELF
    const selfRes = await request(app)
      .post(`/api/v1/itineraries/${tripId}/collaborators`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ email: ownerUser.email, role: 'EDITOR' });
    expect(selfRes.status).toBe(400);
    expect(selfRes.body.error.code).toBe('CANNOT_INVITE_SELF');

    // Inviting registered Friend B succeeds with enriched profile
    const inviteRes = await request(app)
      .post(`/api/v1/itineraries/${tripId}/collaborators`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ email: friendBUser.email, role: 'EDITOR' });
    expect(inviteRes.status).toBe(200);
    expect(inviteRes.body.data.collaborators).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          userId: friendBUser.id,
          email: friendBUser.email,
          fullName: 'Tran Minh Anh',
          role: 'EDITOR',
          status: 'PENDING',
        }),
      ])
    );
  });

  test('RED-TD117-BE-02: Invited friend accepts/declines and another friend joins via real inviteCode', async () => {
    // Friend B sees the pending trip in GET /itineraries
    const listB = await request(app)
      .get('/api/v1/itineraries')
      .set('Authorization', `Bearer ${friendBToken}`);
    expect(listB.status).toBe(200);
    const pendingTrip = listB.body.data.itineraries.find((t) => (t.id || t._id) === tripId);
    expect(pendingTrip).toBeTruthy();

    // Friend B accepts invitation
    const acceptRes = await request(app)
      .patch(`/api/v1/itineraries/${tripId}/collaborators/${friendBUser.id}/status`)
      .set('Authorization', `Bearer ${friendBToken}`)
      .send({ status: 'ACCEPTED' });
    expect(acceptRes.status).toBe(200);
    expect(acceptRes.body.data.itinerary.travelersCount).toBe(2);
    expect(acceptRes.body.data.itinerary.travelMode).toBe('group');

    // Friend C joins using full invite link -> waits for Owner approval (TD-138), then Owner approves
    const joinRes = await request(app)
      .post('/api/v1/itineraries/join')
      .set('Authorization', `Bearer ${friendCToken}`)
      .send({ inviteCode: `https://nomadix.app/join/${inviteCode}` });
    expect(joinRes.status).toBe(200);
    expect(joinRes.body.data.pendingApproval).toBe(true);
    expect(joinRes.body.data.itinerary.travelersCount).toBe(2);

    const approveCRes = await request(app)
      .patch(`/api/v1/itineraries/${tripId}/collaborators/${friendCUser.id}/status`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ status: 'ACCEPTED' });
    expect(approveCRes.status).toBe(200);
    expect(approveCRes.body.data.itinerary.travelersCount).toBe(3);
    expect(approveCRes.body.data.itinerary.collaborators).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          userId: friendCUser.id,
          email: friendCUser.email,
          fullName: 'Le Quoc Bao',
          status: 'ACCEPTED',
        }),
      ])
    );

    // Invalid invite code returns 404
    const badJoinRes = await request(app)
      .post('/api/v1/itineraries/join')
      .set('Authorization', `Bearer ${outsiderToken}`)
      .send({ inviteCode: 'nxINVALID999' });
    expect(badJoinRes.status).toBe(404);
    expect(badJoinRes.body.error.code).toBe('INVALID_INVITE_CODE');

    // Invite Outsider then Outsider declines -> trip disappears from Outsider's GET /itineraries
    await request(app)
      .post(`/api/v1/itineraries/${tripId}/collaborators`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ email: outsiderUser.email, role: 'VIEWER' });

    const declineRes = await request(app)
      .patch(`/api/v1/itineraries/${tripId}/collaborators/${outsiderUser.id}/status`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .send({ status: 'DECLINED' });
    expect(declineRes.status).toBe(200);

    const listOutsider = await request(app)
      .get('/api/v1/itineraries')
      .set('Authorization', `Bearer ${outsiderToken}`);
    expect(listOutsider.body.data.itineraries.some((t) => (t.id || t._id) === tripId)).toBe(false);
  });

  test('RED-TD117-BE-03: Owner updates role / removes member, member leaves trip, and packing-list enforces real DB CRUD + squad auth', async () => {
    // Owner changes Friend B role to VIEWER
    const roleRes = await request(app)
      .patch(`/api/v1/itineraries/${tripId}/collaborators/${friendBUser.id}/role`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ role: 'VIEWER' });
    expect(roleRes.status).toBe(200);
    const updatedB = roleRes.body.data.collaborators.find((c) => c.userId === friendBUser.id);
    expect(updatedB.role).toBe('VIEWER');

    // Non-owner cannot change roles
    const forbiddenRoleRes = await request(app)
      .patch(`/api/v1/itineraries/${tripId}/collaborators/${friendCUser.id}/role`)
      .set('Authorization', `Bearer ${friendBToken}`)
      .send({ role: 'VIEWER' });
    expect(forbiddenRoleRes.status).toBe(403);

    // Squad member can add, toggle, read, and delete real DB packing items; outsider blocked with 403
    const addPackRes = await request(app)
      .post(`/api/v1/itineraries/${tripId}/packing-list`)
      .set('Authorization', `Bearer ${friendCToken}`)
      .send({ title: 'Portable WiFi Router', category: 'Electronics', assignee: 'Le Quoc Bao' });
    expect(addPackRes.status).toBe(201);
    const createdItemId = addPackRes.body.data.id;

    const outsiderPackRes = await request(app)
      .get(`/api/v1/itineraries/${tripId}/packing-list`)
      .set('Authorization', `Bearer ${outsiderToken}`);
    expect(outsiderPackRes.status).toBe(403);

    const togglePackRes = await request(app)
      .patch(`/api/v1/itineraries/${tripId}/packing-list/${createdItemId}/toggle`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(togglePackRes.status).toBe(200);
    expect(togglePackRes.body.data.checked).toBe(true);

    const deletePackRes = await request(app)
      .delete(`/api/v1/itineraries/${tripId}/packing-list/${createdItemId}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(deletePackRes.status).toBe(200);

    const listPackRes = await request(app)
      .get(`/api/v1/itineraries/${tripId}/packing-list`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(listPackRes.status).toBe(200);
    expect(listPackRes.body.data).toHaveLength(0);

    // Owner removes Friend B
    const removeBRes = await request(app)
      .delete(`/api/v1/itineraries/${tripId}/collaborators/${friendBUser.id}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(removeBRes.status).toBe(200);
    expect(removeBRes.body.data.collaborators.some((c) => c.userId === friendBUser.id)).toBe(false);

    // Friend C leaves trip themselves
    const leaveCRes = await request(app)
      .delete(`/api/v1/itineraries/${tripId}/collaborators/${friendCUser.id}`)
      .set('Authorization', `Bearer ${friendCToken}`);
    expect(leaveCRes.status).toBe(200);
    expect(leaveCRes.body.data.collaborators.some((c) => c.userId === friendCUser.id)).toBe(false);
    expect(leaveCRes.body.data.itinerary.travelersCount).toBe(1);
  });
});
