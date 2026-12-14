const request = require('supertest');
const app = require('../../src/app');
const userRepository = require('../../src/repositories/user.repository');
const tokenService = require('../../src/services/token.service');
const itineraryService = require('../../src/services/itinerary.service');
const blueprintService = require('../../src/services/blueprint.service');

describe('TD-127 RED: Explore Accent-Insensitive City & Exact-Email Search + Rich Squad Chat (Photo, GPS & Sender Avatar)', () => {
  let author;
  let member;
  let authorToken;
  let memberToken;
  let daNangTrip;

  beforeAll(async () => {
    const suffix = Date.now();
    author = await userRepository.create({
      email: `author.dn.${suffix}@nomadix.vn`,
      passwordHash: 'hash-author',
      fullName: 'Nguyen Van Duc',
      avatarUrl: 'https://pub-f221d1e71c7047498ed6f79267e39802.r2.dev/avatars/duc.jpg',
    });
    member = await userRepository.create({
      email: `member.dn.${suffix}@nomadix.vn`,
      passwordHash: 'hash-member',
      fullName: 'Nguyen Van Duc', // Deliberately identical display name to verify avatar disambiguation
      avatarUrl: 'https://pub-f221d1e71c7047498ed6f79267e39802.r2.dev/avatars/duc2.jpg',
    });

    authorToken = tokenService.generateAccessToken({
      userId: author.id,
      email: author.email,
      role: 'traveler',
    });
    memberToken = tokenService.generateAccessToken({
      userId: member.id,
      email: member.email,
      role: 'traveler',
    });

    daNangTrip = await itineraryService.createItinerary(author.id, {
      title: 'Khám Phá Đà Nẵng 3N2Đ',
      destinationCity: 'Đà Nẵng',
      startDate: '2027-02-10',
      endDate: '2027-02-12',
      visibility: 'PRIVATE',
    });

    await blueprintService.updateTripPrivacy(author.id, daNangTrip.id, {
      privacyLevel: 'PUBLIC_BLUEPRINT_NO_PHOTOS',
    });

    await request(app)
      .post(`/api/v1/itineraries/${daNangTrip.id}/collaborators`)
      .set('Authorization', `Bearer ${authorToken}`)
      .send({
        email: member.email,
        role: 'EDITOR',
      });
  });

  test('RED-TD127-BE-01: GET /api/v1/blueprints?city=Da Nang matches shared trips stored as Vietnamese "Đà Nẵng" (diacritics + Đ/đ normalized)', async () => {
    const res = await request(app).get('/api/v1/blueprints?city=Da%20Nang');
    expect(res.status).toBe(200);
    const list = Array.isArray(res.body.data) ? res.body.data : [];
    expect(list.some((bp) => bp.id === daNangTrip.id)).toBe(true);
  });

  test('RED-TD127-BE-02: GET /api/v1/blueprints?q=<exact-email> finds the author public plans without leaking email, while partial email prefix returns no email match', async () => {
    // Exact email search works and never exposes email in response JSON
    const exactRes = await request(app).get(
      `/api/v1/blueprints?q=${encodeURIComponent(author.email)}`
    );
    expect(exactRes.status).toBe(200);
    const exactList = Array.isArray(exactRes.body.data) ? exactRes.body.data : [];
    expect(exactList.some((bp) => bp.id === daNangTrip.id)).toBe(true);
    expect(JSON.stringify(exactRes.body.data)).not.toContain(author.email);

    // Partial email prefix must NOT enumerate or autocomplete users by email
    const partialEmail = author.email.slice(0, author.email.indexOf('@') + 2);
    const partialRes = await request(app).get(
      `/api/v1/blueprints?q=${encodeURIComponent(partialEmail)}`
    );
    expect(partialRes.status).toBe(200);
    const partialList = Array.isArray(partialRes.body.data) ? partialRes.body.data : [];
    expect(partialList.some((bp) => bp.id === daNangTrip.id)).toBe(false);
  });

  test('RED-TD127-BE-03: POST /api/v1/trips/:tripId/chat supports IMAGE and LOCATION messages with attachment and persists senderAvatarUrl', async () => {
    const imgRes = await request(app)
      .post(`/api/v1/trips/${daNangTrip.id}/chat`)
      .set('Authorization', `Bearer ${authorToken}`)
      .send({
        type: 'IMAGE',
        content: 'My Khe Beach sunset',
        attachment: {
          url: 'https://pub-f221d1e71c7047498ed6f79267e39802.r2.dev/social/beach.jpg',
        },
      });
    expect(imgRes.status).toBe(201);
    expect(imgRes.body.data.type).toBe('IMAGE');
    expect(imgRes.body.data.attachment.url).toContain('beach.jpg');
    expect(imgRes.body.data.senderAvatarUrl).toBe(author.avatarUrl || author.avatar_url);

    const gpsRes = await request(app)
      .post(`/api/v1/trips/${daNangTrip.id}/chat`)
      .set('Authorization', `Bearer ${authorToken}`)
      .send({
        type: 'LOCATION',
        attachment: {
          lat: 16.0611,
          lng: 108.2275,
          placeName: 'Dragon Bridge',
          address: 'An Hai Tay, Son Tra, Da Nang',
        },
      });
    expect(gpsRes.status).toBe(201);
    expect(gpsRes.body.data.type).toBe('LOCATION');
    expect(gpsRes.body.data.attachment.lat).toBe(16.0611);
    expect(gpsRes.body.data.attachment.placeName).toBe('Dragon Bridge');
  });

  test('RED-TD127-BE-04: Squad Chat notifications include senderAvatarUrl and tripId in metadata so same-name members are visually distinguishable', async () => {
    const notifRes = await request(app)
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${memberToken}`);

    expect(notifRes.status).toBe(200);
    const chatNotif = (notifRes.body.data?.notifications || []).find(
      (n) => n.type === 'CHAT' && n.metadata?.tripId === daNangTrip.id
    );
    expect(chatNotif).toBeDefined();
    expect(chatNotif.metadata.senderAvatarUrl).toBe(author.avatarUrl || author.avatar_url);
    expect(chatNotif.metadata.tripId).toBe(daNangTrip.id);
  });
});
