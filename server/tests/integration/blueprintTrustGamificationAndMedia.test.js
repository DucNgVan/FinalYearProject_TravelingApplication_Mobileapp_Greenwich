const request = require('supertest');
const app = require('../../src/app');
const userRepository = require('../../src/repositories/user.repository');
const tokenService = require('../../src/services/token.service');

// Minimal valid 1x1 transparent PNG data URI for media upload verification
const TINY_PNG_DATA_URI =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==';

describe('TD-108 Backend RED: Real Media Upload (dataUri/fileData), Anonymized Expense Reference, Author Trust, Blueprint XP & Level/City Badges', () => {
  let authorId;
  let fanId;
  let authorToken;
  let fanToken;
  let tripId;
  const authorEmail = `td108_author_${Date.now()}@nomadix.test`;
  const fanEmail = `td108_fan_${Date.now()}@nomadix.test`;

  beforeAll(async () => {
    const uAuthor = await userRepository.create({
      email: authorEmail,
      passwordHash: '$2b$12$dummyhashvalue12345678901234567890123456789012',
      fullName: 'Duc Navigator',
      role: 'traveler',
    });
    const uFan = await userRepository.create({
      email: fanEmail,
      passwordHash: '$2b$12$dummyhashvalue12345678901234567890123456789012',
      fullName: 'Lan Traveler',
      role: 'traveler',
    });
    authorId = uAuthor.id;
    fanId = uFan.id;
    authorToken = tokenService.generateAccessToken({
      userId: authorId,
      email: authorEmail,
      role: 'traveler',
    });
    fanToken = tokenService.generateAccessToken({
      userId: fanId,
      email: fanEmail,
      role: 'traveler',
    });

    // Create a 2-day Da Nang trip (Private by Default)
    const createRes = await request(app)
      .post('/api/v1/itineraries')
      .set('Authorization', `Bearer ${authorToken}`)
      .send({
        title: 'Da Nang Verified Adventure',
        destinationCity: 'Da Nang',
        startDate: '2026-12-20',
        endDate: '2026-12-21',
        travelersCount: 2,
        budget: 4000000,
        days: [
          {
            dayNumber: 1,
            dayIndex: 1,
            title: 'Coastal Morning',
            distanceKm: 8.5,
            items: [
              {
                id: 'dn-stop-1',
                name: 'My Khe Beach',
                category: 'Nature',
                lat: 16.0596,
                lng: 108.2478,
                startTime: '08:00',
                endTime: '10:00',
              },
            ],
          },
          {
            dayNumber: 2,
            dayIndex: 2,
            title: 'Heritage Finale',
            distanceKm: 6.0,
            items: [
              {
                id: 'dn-stop-2',
                name: 'Marble Mountains',
                category: 'Culture',
                lat: 16.0044,
                lng: 108.2638,
                startTime: '09:00',
                endTime: '11:00',
              },
            ],
          },
        ],
      });

    expect(createRes.status).toBe(201);
    const createdTrip = createRes.body.data?.itinerary || createRes.body.data;
    tripId = createdTrip?.id || createdTrip?._id;
    expect(tripId).toBeTruthy();
  });

  test('RED-TD108-BE-01: POST /api/v1/social/media/upload accepts both dataUri and fileData and never returns dead nomadix-demo mock URL', async () => {
    const uploadViaDataUri = await request(app)
      .post('/api/v1/social/media/upload')
      .set('Authorization', `Bearer ${authorToken}`)
      .send({
        dataUri: TINY_PNG_DATA_URI,
        fileName: 'stop_check_1.png',
      });

    expect(uploadViaDataUri.status).toBe(201);
    expect(uploadViaDataUri.body.data?.url).toBeTruthy();
    expect(uploadViaDataUri.body.data.url).not.toContain('res.cloudinary.com/nomadix-demo');
    expect(['CLOUDFLARE_R2', 'CLOUDINARY', 'LOCAL_DISK']).toContain(
      uploadViaDataUri.body.data.provider
    );
  });

  test('RED-TD108-BE-02: Opt-in includeAnonymizedExpenses summarizes real trip_expenses without leaking payer names, splits, or receipts', async () => {
    // Log 2 real expenses on the trip (food + transport = 2,000,000 VND for 2 travelers)
    const exp1 = await request(app)
      .post(`/api/v1/trips/${tripId}/expenses`)
      .set('Authorization', `Bearer ${authorToken}`)
      .send({
        title: 'Private Seafood Dinner with Secret Receipt',
        amount: 1400000,
        currency: 'VND',
        category: 'food',
        splitStrategy: 'equal',
        participants: [authorId, fanId],
        receiptUrl: 'https://private.example.com/secret-receipt-1.jpg',
        notes: 'Secret note mentioning Duc paid for Lan',
      });
    expect(exp1.status).toBe(201);

    const exp2 = await request(app)
      .post(`/api/v1/trips/${tripId}/expenses`)
      .set('Authorization', `Bearer ${authorToken}`)
      .send({
        title: 'Airport Grab Ride',
        amount: 600000,
        currency: 'VND',
        category: 'transport',
        splitStrategy: 'equal',
        participants: [authorId, fanId],
      });
    expect(exp2.status).toBe(201);

    // Publish Blueprint WITH includeAnonymizedExpenses = true
    const pubRes = await request(app)
      .patch(`/api/v1/itineraries/${tripId}/privacy`)
      .set('Authorization', `Bearer ${authorToken}`)
      .send({
        privacyLevel: 'PUBLIC_BLUEPRINT_NO_PHOTOS',
        includeAnonymizedExpenses: true,
      });
    expect(pubRes.status).toBe(200);
    expect(pubRes.body.data?.includeAnonymizedExpenses).toBe(true);

    const listRes = await request(app).get('/api/v1/blueprints');
    expect(listRes.status).toBe(200);
    const bp = (listRes.body.data || []).find((b) => b.id === tripId);
    expect(bp).toBeTruthy();
    expect(bp.anonymizedExpenseSummary).toBeTruthy();
    expect(bp.anonymizedExpenseSummary.isVerifiedActualSpend).toBe(true);
    expect(bp.anonymizedExpenseSummary.totalAmount).toBe(2000000);
    expect(bp.anonymizedExpenseSummary.perPersonEstimate).toBe(1000000);
    expect(bp.anonymizedExpenseSummary.categoryBreakdown.length).toBeGreaterThanOrEqual(2);

    // Zero PII / personal expense details may leak!
    const serialized = JSON.stringify(bp);
    expect(serialized).not.toContain('secret-receipt-1.jpg');
    expect(serialized).not.toContain('Secret note mentioning Duc');
    expect(serialized).not.toContain('Private Seafood Dinner');
    expect(serialized).not.toContain(authorEmail);
    expect(serialized).not.toContain('collaborators');

    // Turning includeAnonymizedExpenses OFF must immediately clear anonymizedExpenseSummary
    const offRes = await request(app)
      .patch(`/api/v1/itineraries/${tripId}/privacy`)
      .set('Authorization', `Bearer ${authorToken}`)
      .send({
        privacyLevel: 'PUBLIC_BLUEPRINT_NO_PHOTOS',
        includeAnonymizedExpenses: false,
      });
    expect(offRes.status).toBe(200);

    const listAfterOff = await request(app).get('/api/v1/blueprints');
    const bpOff = (listAfterOff.body.data || []).find((b) => b.id === tripId);
    expect(bpOff.anonymizedExpenseSummary).toBeNull();
  });

  test('RED-TD108-BE-03: Blueprint exposes public Author + Level Frame + Badges; Share/Like/Save/Fork award anti-farm XP, Level Badges, and Verified City Badge (trip + photo)', async () => {
    // 1. Upload a real photo memory on the Da Nang trip -> MUST unlock Da Nang Verified City Badge!
    const memRes = await request(app)
      .post(`/api/v1/trips/${tripId}/memories`)
      .set('Authorization', `Bearer ${authorToken}`)
      .send({
        stopId: 'dn-stop-1',
        dayNumber: 1,
        photoUri: 'https://pub-f221d1e71c7047498ed6f79267e39802.r2.dev/social/danang-verified.jpg',
        note: 'Sunrise at My Khe Beach',
        locationName: 'My Khe Beach',
        city: 'Da Nang',
      });
    expect(memRes.status).toBe(201);

    // Ensure author earned Da Nang City Badge
    const profileAfterPhoto = await request(app)
      .get('/api/v1/gamification/profile')
      .set('Authorization', `Bearer ${authorToken}`);
    expect(profileAfterPhoto.status).toBe(200);
    const earnedAfterPhoto = profileAfterPhoto.body.data?.earnedBadges || [];
    expect(
      earnedAfterPhoto.some(
        (b) => b.type === 'CITY' && String(b.city || b.name).toLowerCase().includes('da nang')
      )
    ).toBe(true);

    // Author already received +150 XP from first publish in BE-02; toggling Private -> Public again MUST NOT farm extra share XP!
    const xpBeforeRelist = profileAfterPhoto.body.data?.xp || 0;
    expect(xpBeforeRelist).toBeGreaterThanOrEqual(150);

    await request(app)
      .patch(`/api/v1/itineraries/${tripId}/privacy`)
      .set('Authorization', `Bearer ${authorToken}`)
      .send({ privacyLevel: 'PRIVATE' });

    await request(app)
      .patch(`/api/v1/itineraries/${tripId}/privacy`)
      .set('Authorization', `Bearer ${authorToken}`)
      .send({
        privacyLevel: 'PUBLIC_BLUEPRINT_SELECTED_PHOTOS',
        publishedPhotoIds: [memRes.body.data.id],
      });

    const profileAfterRelist = await request(app)
      .get('/api/v1/gamification/profile')
      .set('Authorization', `Bearer ${authorToken}`);
    expect(profileAfterRelist.body.data?.xp).toBe(xpBeforeRelist);

    // 2. Fan Likes blueprint (+20 XP), Saves blueprint (+30 XP), and Forks blueprint (+50 XP)
    // Repeated unlike/like by same fan must NOT farm extra XP!
    const likeRes = await request(app)
      .post(`/api/v1/blueprints/${tripId}/like`)
      .set('Authorization', `Bearer ${fanToken}`);
    expect(likeRes.status).toBe(200);
    expect(likeRes.body.data?.liked).toBe(true);
    expect(likeRes.body.data?.likesCount).toBe(1);

    // Toggle off and back on -> still 0 extra XP
    await request(app)
      .post(`/api/v1/blueprints/${tripId}/like`)
      .set('Authorization', `Bearer ${fanToken}`);
    await request(app)
      .post(`/api/v1/blueprints/${tripId}/like`)
      .set('Authorization', `Bearer ${fanToken}`);

    const saveRes = await request(app)
      .post(`/api/v1/blueprints/${tripId}/save`)
      .set('Authorization', `Bearer ${fanToken}`);
    expect(saveRes.status).toBe(200);
    expect(saveRes.body.data?.saved).toBe(true);
    expect(saveRes.body.data?.savesCount).toBe(1);

    const forkRes = await request(app)
      .post(`/api/v1/blueprints/${tripId}/fork`)
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ startDate: '2026-12-28', useAiRemix: false });
    expect(forkRes.status).toBe(201);

    // Check Author's updated XP: +150 (share) + 20 (like) + 30 (save) + 50 (fork) = +250 XP minimum (+ any city badge bonus >= 300 XP -> Level 2 + Level Badge!)
    const finalAuthorProfile = await request(app)
      .get('/api/v1/gamification/profile')
      .set('Authorization', `Bearer ${authorToken}`);
    expect(finalAuthorProfile.status).toBe(200);
    expect(finalAuthorProfile.body.data?.xp).toBe(xpBeforeRelist + 100);
    expect(finalAuthorProfile.body.data?.levelFrame).toBeTruthy();

    // Check GET /api/v1/blueprints exposes trusted public Author info (name, level, levelFrame, badges, likesCount, savesCount) and ZERO private email
    const bpListRes = await request(app)
      .get('/api/v1/blueprints')
      .set('Authorization', `Bearer ${fanToken}`);
    const bp = (bpListRes.body.data || []).find((b) => b.id === tripId);
    expect(bp).toBeTruthy();
    expect(bp.author).toBeTruthy();
    expect(bp.author.displayName).toBe('Duc Navigator');
    expect(bp.author.levelFrame).toBeTruthy();
    expect(Array.isArray(bp.author.badges)).toBe(true);
    expect(bp.author.email).toBeUndefined();
    expect(bp.likesCount).toBe(1);
    expect(bp.savesCount).toBe(1);
    expect(bp.isLikedByMe).toBe(true);
    expect(bp.isSavedByMe).toBe(true);
  });
});
