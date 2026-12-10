const request = require('supertest');
const app = require('../../src/app');
const itineraryRepository = require('../../src/repositories/itinerary.repository');
const { generateAccessToken } = require('../../src/services/token.service');

describe('TD-107 Backend RED: Private Trip-Scoped Squad Chat API (Collaborators Only)', () => {
  test('RED-TCHAT-BE-01: Trip OWNER and invited MEMBER can exchange private squad messages; non-member outsider is blocked with 403', async () => {
    const ownerToken = generateAccessToken({
      userId: 'u-tchat-owner',
      email: 'owner.chat@nomadix.app',
      role: 'traveler',
    });
    const memberToken = generateAccessToken({
      userId: 'u-tchat-member',
      email: 'member.chat@nomadix.app',
      role: 'traveler',
    });
    const strangerToken = generateAccessToken({
      userId: 'u-tchat-stranger',
      email: 'stranger.chat@nomadix.app',
      role: 'traveler',
    });

    const createdTrip = await itineraryRepository.create({
      title: 'Da Lat Squad Trip',
      destinationCity: 'Da Lat',
      startDate: '2026-12-20',
      endDate: '2026-12-22',
      ownerId: 'u-tchat-owner',
      privacyLevel: 'PRIVATE',
      collaborators: [
        { userId: 'u-tchat-owner', fullName: 'Minh Owner', role: 'OWNER', status: 'ACCEPTED' },
        { userId: 'u-tchat-member', fullName: 'Linh Member', role: 'EDITOR', status: 'ACCEPTED' },
      ],
      days: [],
    });
    const tripId = createdTrip.id || String(createdTrip._id);

    // 1. Owner posts a message to trip squad chat
    const postOwner = await request(app)
      .post(`/api/v1/trips/${tripId}/chat`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ content: 'Everyone meet at hotel lobby at 8:00 AM!' });

    expect(postOwner.status).toBe(201);
    expect(postOwner.body.data.content).toBe('Everyone meet at hotel lobby at 8:00 AM!');
    expect(postOwner.body.data.senderId).toBe('u-tchat-owner');

    // 2. Invited squad member replies and reads full history
    const postMember = await request(app)
      .post(`/api/v1/trips/${tripId}/chat`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ content: 'Got it, bringing rain jackets!' });

    expect(postMember.status).toBe(201);
    expect(postMember.body.data.senderId).toBe('u-tchat-member');

    const getMember = await request(app)
      .get(`/api/v1/trips/${tripId}/chat`)
      .set('Authorization', `Bearer ${memberToken}`);

    expect(getMember.status).toBe(200);
    expect(Array.isArray(getMember.body.data.messages)).toBe(true);
    expect(getMember.body.data.messages.length).toBe(2);
    expect(getMember.body.data.messages[1].content).toBe('Got it, bringing rain jackets!');

    // 3. Stranger NOT in trip collaborators is blocked with 403
    const getStranger = await request(app)
      .get(`/api/v1/trips/${tripId}/chat`)
      .set('Authorization', `Bearer ${strangerToken}`);
    expect(getStranger.status).toBe(403);

    const postStranger = await request(app)
      .post(`/api/v1/trips/${tripId}/chat`)
      .set('Authorization', `Bearer ${strangerToken}`)
      .send({ content: 'Unauthorized outsider message' });
    expect(postStranger.status).toBe(403);
  });
});
