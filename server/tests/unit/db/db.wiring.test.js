const fs = require('fs');
const path = require('path');
const cacheService = require('../../../src/services/cache.service');
const otpService = require('../../../src/services/otp.service');
const gamificationRepository = require('../../../src/repositories/gamification.repository');

describe('Phase 1 TDD RED: Redis Cache/OTP Wiring, PG Gamification Persistence & Migration', () => {
  afterEach(() => {
    if (typeof cacheService.setClient === 'function') cacheService.setClient(null);
    if (typeof otpService.setRedisClient === 'function') otpService.setRedisClient(null);
    gamificationRepository.setPool(null);
    otpService.clearAll();
  });

  test('RED-DB-01: CacheService exposes setClient() and reads/writes through Redis with TTL', async () => {
    expect(typeof cacheService.setClient).toBe('function');
    const store = new Map();
    const mockRedis = {
      status: 'ready',
      set: jest.fn(async (k, v) => {
        store.set(k, v);
        return 'OK';
      }),
      get: jest.fn(async (k) => store.get(k) || null),
      flushdb: jest.fn(async () => store.clear()),
    };

    cacheService.setClient(mockRedis);
    await cacheService.set('nomadix:test:key', { ok: true }, 120);
    const val = await cacheService.get('nomadix:test:key');

    expect(mockRedis.set).toHaveBeenCalledWith('nomadix:test:key', JSON.stringify({ ok: true }), 'EX', 120);
    expect(mockRedis.get).toHaveBeenCalledWith('nomadix:test:key');
    expect(val).toEqual({ ok: true });
  });

  test('RED-DB-02: OtpService exposes setRedisClient() and stores/verifies OTP with Redis TTL', async () => {
    expect(typeof otpService.setRedisClient).toBe('function');
    const store = new Map();
    const mockRedis = {
      status: 'ready',
      set: jest.fn(async (k, v) => {
        store.set(k, v);
        return 'OK';
      }),
      get: jest.fn(async (k) => store.get(k) || null),
      del: jest.fn(async (k) => store.delete(k)),
    };

    otpService.setRedisClient(mockRedis);
    const generated = await otpService.generateAndStoreOtp('+84912345678', 'phone');
    expect(mockRedis.set).toHaveBeenCalled();

    const verified = await otpService.verifyOtp('+84912345678', generated.otp);
    expect(verified).toBe(true);
    expect(mockRedis.del).toHaveBeenCalled();
  });

  test('RED-DB-03: GamificationRepository persists checkins, XP, and unlocked badges to PostgreSQL pool', async () => {
    const queries = [];
    const mockPool = {
      query: jest.fn(async (sql, params) => {
        queries.push({ sql: String(sql), params });
        if (/SELECT\s+xp\s+FROM\s+users/i.test(sql)) {
          return { rows: [{ xp: 300 }] };
        }
        if (/UPDATE\s+users\s+SET\s+xp/i.test(sql)) {
          return { rows: [{ xp: 450 }] };
        }
        return { rows: [] };
      }),
    };

    gamificationRepository.setPool(mockPool);

    await gamificationRepository.recordCheckin({
      userId: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
      landmarkId: 'lm-danang-dragon',
      latitude: 16.0611,
      longitude: 108.2238,
      distanceMeters: 25,
    });
    const newXp = await gamificationRepository.addXp('a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11', 150);
    await gamificationRepository.unlockBadge('a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11', 'bg-danang-explorer');

    expect(queries.some((q) => /INSERT\s+INTO\s+checkins/i.test(q.sql))).toBe(true);
    expect(queries.some((q) => /UPDATE\s+users\s+SET\s+xp/i.test(q.sql))).toBe(true);
    expect(queries.some((q) => /INSERT\s+INTO\s+user_badges/i.test(q.sql))).toBe(true);
    expect(newXp).toBe(450);
  });

  test('RED-DB-04: Migration for users.date_of_birth and phone_number index exists', () => {
    const migPath = path.resolve(
      __dirname,
      '../../../migrations/20261206000001_add_user_dob_and_phone_index.js'
    );
    expect(fs.existsSync(migPath)).toBe(true);
    const mig = require(migPath);
    expect(typeof mig.up).toBe('function');
    expect(typeof mig.down).toBe('function');
  });
});
