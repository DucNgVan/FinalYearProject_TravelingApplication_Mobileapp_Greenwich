const gamificationRepository = require('../../../src/repositories/gamification.repository');

describe('TD-137 Backend RED: GamificationRepository checkins SQL matches real PG schema', () => {
  const validUserId = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
  const validLandmarkId = 'b1ffcd88-9c0b-4ef8-bb6d-6bb9bd380b22';

  afterEach(() => {
    gamificationRepository.setPool(null);
  });

  test('RED-TD137-BE-01: getUserCheckins queries latitude and longitude (never non-existent user_latitude/user_longitude)', async () => {
    const queries = [];
    const mockPool = {
      isEmbeddedFallback: false,
      query: jest.fn(async (sql, params) => {
        queries.push({ sql, params });
        if (/user_latitude|user_longitude/i.test(sql)) {
          throw new Error('column "user_latitude" does not exist');
        }
        return {
          rows: [
            {
              id: 'chk-1',
              userId: validUserId,
              landmarkId: validLandmarkId,
              latitude: 16.0611,
              longitude: 108.2238,
              distanceMeters: 22.5,
              verifiedAt: '2026-12-13T10:00:00.000Z',
            },
          ],
        };
      }),
    };

    gamificationRepository.setPool(mockPool);
    const rows = await gamificationRepository.getUserCheckins(validUserId);

    expect(mockPool.query).toHaveBeenCalledTimes(1);
    expect(queries[0].sql).not.toMatch(/user_latitude|user_longitude/i);
    expect(queries[0].sql).toMatch(/\blatitude\b/i);
    expect(queries[0].sql).toMatch(/\blongitude\b/i);
    expect(rows).toHaveLength(1);
    expect(rows[0].latitude).toBe(16.0611);
  });

  test('RED-TD137-BE-02: recordCheckin inserts latitude, longitude, and photo_url matching checkins DDL', async () => {
    const queries = [];
    const mockPool = {
      isEmbeddedFallback: false,
      query: jest.fn(async (sql, params) => {
        queries.push({ sql, params });
        if (/user_latitude|user_longitude/i.test(sql)) {
          throw new Error('column "user_latitude" does not exist');
        }
        return { rows: [] };
      }),
    };

    gamificationRepository.setPool(mockPool);
    await gamificationRepository.recordCheckin({
      userId: validUserId,
      landmarkId: validLandmarkId,
      latitude: 16.0611,
      longitude: 108.2238,
      distanceMeters: 15,
      photoUrl: 'https://pub-r2.dev/checkin.jpg',
    });

    expect(mockPool.query).toHaveBeenCalledTimes(1);
    expect(queries[0].sql).not.toMatch(/user_latitude|user_longitude/i);
    expect(queries[0].sql).toMatch(/\blatitude\b/i);
    expect(queries[0].sql).toMatch(/\blongitude\b/i);
    expect(queries[0].sql).toMatch(/\bphoto_url\b/i);
  });
});
