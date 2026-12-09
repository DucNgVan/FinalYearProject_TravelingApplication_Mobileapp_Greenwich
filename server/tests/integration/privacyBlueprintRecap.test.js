const request = require('supertest');
const app = require('../../src/app');
const userRepository = require('../../src/repositories/user.repository');
const tokenService = require('../../src/services/token.service');
const placeUgcRepository = require('../../src/repositories/placeUgc.repository');
const { runScoutAgent } = require('../../src/agents/planner/scout.agent');

describe('TD-103 TDD RED: Privacy-First Trip Utility, Blueprint Library, Interactive Web Recap & Opt-In POI Grounding', () => {
  let tokenAuthor;
  let tokenRemixer;
  let authorId;
  let remixerId;
  let tripId;
  let landscapeMemId;
  let portraitMemId;

  beforeAll(async () => {
    const emailAuthor = `priv_author_${Date.now()}@nomadix.test`;
    const emailRemixer = `priv_remixer_${Date.now()}@nomadix.test`;
    const u1 = await userRepository.create({
      email: emailAuthor,
      passwordHash: '$2b$12$dummyhashvalue123456789012345678901234567890123456789012',
      fullName: 'Secret Author Name',
      role: 'traveler',
    });
    const u2 = await userRepository.create({
      email: emailRemixer,
      passwordHash: '$2b$12$dummyhashvalue123456789012345678901234567890123456789012',
      fullName: 'Blueprint Remixer',
      role: 'traveler',
    });
    authorId = u1.id;
    remixerId = u2.id;
    tokenAuthor = tokenService.generateAccessToken({ userId: authorId, email: emailAuthor, role: 'traveler' });
    tokenRemixer = tokenService.generateAccessToken({ userId: remixerId, email: emailRemixer, role: 'traveler' });

    // Create a new trip -> MUST be Private by Default
    const createRes = await request(app)
      .post('/api/v1/itineraries')
      .set('Authorization', `Bearer ${tokenAuthor}`)
      .send({
        title: 'Da Nang Coastal Escape',
        destinationCity: 'Da Nang',
        startDate: '2026-12-14',
        endDate: '2026-12-15',
        budget: 4500000,
        days: [
          {
            dayNumber: 1,
            dayIndex: 1,
            title: 'Son Tra & Beaches',
            distanceKm: 9.2,
            items: [
              {
                id: 'st-1',
                name: 'My Khe Beach',
                category: 'Nature',
                lat: 16.0596,
                lng: 108.2478,
                startTime: '08:30',
                endTime: '10:00',
                location: { name: 'My Khe Beach', address: 'Da Nang', coordinates: { lat: 16.0596, lng: 108.2478 } },
              },
              {
                id: 'st-2',
                name: 'Museum of Cham Sculpture',
                category: 'Culture',
                lat: 16.0606,
                lng: 108.2234,
                startTime: '14:00',
                endTime: '15:30',
                location: { name: 'Museum of Cham Sculpture', address: 'Da Nang', coordinates: { lat: 16.0606, lng: 108.2234 } },
              },
            ],
          },
        ],
      });

    expect(createRes.status).toBe(201);
    const createdObj = createRes.body.data?.itinerary || createRes.body.data;
    tripId = createdObj?.id || createdObj?._id;
    expect(tripId).toBeTruthy();

    // Upload 2 private trip memories: 1 landscape photo, 1 personal portrait photo
    const mem1Res = await request(app)
      .post(`/api/v1/trips/${tripId}/memories`)
      .set('Authorization', `Bearer ${tokenAuthor}`)
      .send({
        photoUri: 'https://pub-f221d1e71c7047498ed6f79267e39802.r2.dev/landscape-beach.jpg',
        note: 'Sunrise view at My Khe',
        locationName: 'My Khe Beach',
        lat: 16.0596,
        lng: 108.2478,
      });
    landscapeMemId = mem1Res.body.data.id;

    const mem2Res = await request(app)
      .post(`/api/v1/trips/${tripId}/memories`)
      .set('Authorization', `Bearer ${tokenAuthor}`)
      .send({
        photoUri: 'https://pub-f221d1e71c7047498ed6f79267e39802.r2.dev/private-portrait.jpg',
        note: 'Family selfie portrait',
        locationName: 'Hotel Lobby',
        lat: 16.061,
        lng: 108.246,
      });
    portraitMemId = mem2Res.body.data.id;
  });

  test('RED-PRIV-01: Private by Default -> 3-level Explicit Consent (NO_PHOTOS vs SELECTED_PHOTOS) -> 1-tap Instant Revoke to PRIVATE', async () => {
    // 1. Private by Default: MUST NOT appear in public Blueprint library
    const initialList = await request(app).get('/api/v1/blueprints');
    expect(initialList.status).toBe(200);
    expect((initialList.body.data || []).some((b) => b.id === tripId)).toBe(false);

    // 2. Explicit Consent Level 2: PUBLIC_BLUEPRINT_NO_PHOTOS (route & budget range ONLY, ZERO photos, ZERO traveler names/collaborators)
    const level2Res = await request(app)
      .patch(`/api/v1/itineraries/${tripId}/privacy`)
      .set('Authorization', `Bearer ${tokenAuthor}`)
      .send({ privacyLevel: 'PUBLIC_BLUEPRINT_NO_PHOTOS' });
    expect(level2Res.status).toBe(200);

    const listAfterL2 = await request(app).get('/api/v1/blueprints');
    const bp2 = (listAfterL2.body.data || []).find((b) => b.id === tripId);
    expect(bp2).toBeTruthy();
    expect(bp2.privacyLevel).toBe('PUBLIC_BLUEPRINT_NO_PHOTOS');
    expect(bp2.approvedPhotos).toEqual([]);
    expect(bp2.collaborators).toBeUndefined();
    expect(bp2.author?.displayName).toBe('Secret Author Name');
    expect(bp2.author?.email).toBeUndefined();
    expect(JSON.stringify(bp2)).not.toContain('@nomadix.test');

    // 3. Explicit Consent Level 3: PUBLIC_BLUEPRINT_SELECTED_PHOTOS (ONLY user-ticked landscape photo; portrait stays strictly private!)
    const level3Res = await request(app)
      .patch(`/api/v1/itineraries/${tripId}/privacy`)
      .set('Authorization', `Bearer ${tokenAuthor}`)
      .send({
        privacyLevel: 'PUBLIC_BLUEPRINT_SELECTED_PHOTOS',
        publishedPhotoIds: [landscapeMemId],
      });
    expect(level3Res.status).toBe(200);

    const listAfterL3 = await request(app).get('/api/v1/blueprints');
    const bp3 = (listAfterL3.body.data || []).find((b) => b.id === tripId);
    expect(bp3.approvedPhotos).toHaveLength(1);
    expect(bp3.approvedPhotos[0].id).toBe(landscapeMemId);
    expect(bp3.approvedPhotos[0].photoUri).toContain('landscape-beach.jpg');
    expect(JSON.stringify(bp3)).not.toContain('private-portrait.jpg');

    // 4. Instant 1-tap Revoke back to PRIVATE -> immediately disappears from Blueprint library!
    const revokeRes = await request(app)
      .patch(`/api/v1/itineraries/${tripId}/privacy`)
      .set('Authorization', `Bearer ${tokenAuthor}`)
      .send({ privacyLevel: 'PRIVATE' });
    expect(revokeRes.status).toBe(200);

    const listAfterRevoke = await request(app).get('/api/v1/blueprints');
    expect((listAfterRevoke.body.data || []).some((b) => b.id === tripId)).toBe(false);
  });

  test('RED-PRIV-02: Fork & Remix with AI clones a public Blueprint into a PRIVATE trip with new dates + live flight/hotel hints & increments forkCount', async () => {
    // Publish blueprint again
    await request(app)
      .patch(`/api/v1/itineraries/${tripId}/privacy`)
      .set('Authorization', `Bearer ${tokenAuthor}`)
      .send({ privacyLevel: 'PUBLIC_BLUEPRINT_NO_PHOTOS' });

    const forkRes = await request(app)
      .post(`/api/v1/blueprints/${tripId}/fork`)
      .set('Authorization', `Bearer ${tokenRemixer}`)
      .send({
        startDate: '2027-01-20',
        originCity: 'SGN',
        tripPace: 'BALANCED',
        useAiRemix: false, // fast deterministic remix in test while still refreshing travel hints
      });

    expect(forkRes.status).toBe(201);
    const forkedTrip = forkRes.body.data.itinerary;
    expect(forkedTrip).toBeTruthy();
    expect(forkedTrip.id).not.toBe(tripId);
    // Cloned trip MUST start strictly PRIVATE by default!
    expect(forkedTrip.privacyLevel).toBe('PRIVATE');
    expect(forkedTrip.startDate).toBe('2027-01-20');
    expect(forkRes.body.data.liveTravelRefresh).toBeDefined();
    expect(forkRes.body.data.forkCount).toBeGreaterThanOrEqual(1);
  });

  test('RED-PRIV-03: Private-First Group Web Recap link respects includePhotos & includeBudget toggles and returns 404 immediately after revoke', async () => {
    // Enable recap with ONLY landscape photo and budget HIDDEN (includeBudget: false)
    const createLinkRes = await request(app)
      .post(`/api/v1/trips/${tripId}/recap-link`)
      .set('Authorization', `Bearer ${tokenAuthor}`)
      .send({
        includePhotos: true,
        selectedPhotoIds: [landscapeMemId],
        includeBudget: false,
      });

    expect(createLinkRes.status).toBe(200);
    const { shareToken, recapUrl } = createLinkRes.body.data;
    expect(shareToken).toBeTruthy();
    expect(recapUrl).toContain(`/recap/${shareToken}`);

    // Fetch public interactive Web Recap HTML
    const htmlRes = await request(app).get(`/recap/${shareToken}`);
    expect(htmlRes.status).toBe(200);
    expect(htmlRes.text).toContain('Da Nang Coastal Escape');
    expect(htmlRes.text).toContain('landscape-beach.jpg');
    // Portrait photo & private budget MUST NOT leak!
    expect(htmlRes.text).not.toContain('private-portrait.jpg');
    expect(htmlRes.text).not.toContain('4,500,000');

    // Revoke link -> MUST immediately return 404
    const delRes = await request(app)
      .delete(`/api/v1/trips/${tripId}/recap-link`)
      .set('Authorization', `Bearer ${tokenAuthor}`);
    expect(delRes.status).toBe(200);

    const afterRevokeHtml = await request(app).get(`/recap/${shareToken}`);
    expect(afterRevokeHtml.status).toBe(404);
  });

  test('RED-PRIV-04: Opt-In Anonymous POI Grounding stays OFF by default; when explicitly opted-in, feeds anonymous verified place into UgcPlace & boosts ScoutAgent priority', async () => {
    const privateVenueName = `Hidden Secret Spot ${Date.now()}`;
    const optInVenueName = `Verified Live Cafe ${Date.now()}`;

    // 1. Default check-in (allowAnonymousPoiPhoto omitted / false) -> MUST NOT enter public UgcPlace
    await request(app)
      .post(`/api/v1/trips/${tripId}/memories`)
      .set('Authorization', `Bearer ${tokenAuthor}`)
      .send({
        photoUri: 'https://pub-f221d1e71c7047498ed6f79267e39802.r2.dev/private-only.jpg',
        locationName: privateVenueName,
        city: 'Da Nang',
        category: 'Drinks',
        lat: 16.065,
        lng: 108.225,
      });

    const ugcAfterPrivate = await placeUgcRepository.searchUgc({ city: 'Da Nang' });
    expect(ugcAfterPrivate.some((p) => p.name === privateVenueName)).toBe(false);

    // 2. Explicit Opt-In check-in (allowAnonymousPoiPhoto: true) -> enters UgcPlace ANONYMOUSLY with GPS + timestamp!
    const optInRes = await request(app)
      .post(`/api/v1/trips/${tripId}/memories`)
      .set('Authorization', `Bearer ${tokenAuthor}`)
      .send({
        photoUri: 'https://pub-f221d1e71c7047498ed6f79267e39802.r2.dev/verified-cafe.jpg',
        locationName: optInVenueName,
        city: 'Da Nang',
        category: 'Drinks',
        lat: 16.066,
        lng: 108.226,
        allowAnonymousPoiPhoto: true,
      });
    expect(optInRes.status).toBe(201);

    const ugcAfterOptIn = await placeUgcRepository.searchUgc({ city: 'Da Nang' });
    const verifiedPlace = ugcAfterOptIn.find((p) => p.name === optInVenueName);
    expect(verifiedPlace).toBeTruthy();
    expect(verifiedPlace.lastVerifiedAt).toBeTruthy();
    // Author identity MUST be anonymized!
    expect(verifiedPlace.authorName).not.toContain('Secret Author Name');

    // 3. ScoutAgent recognizes recently verified POI and prioritizes it
    const candidates = await runScoutAgent(
      {
        input: { city: 'Da Nang', daysCount: 2, vibes: ['Drinks', 'Sights'], selectedSpots: [] },
      },
      { discoveryFn: async () => [] }
    );
    const scouted = candidates.find((c) => c.name === optInVenueName);
    expect(scouted).toBeTruthy();
    expect(scouted.verifiedRecently).toBe(true);
  });
});
