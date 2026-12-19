const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const cacheService = require('../../../src/services/cache.service');
const otpService = require('../../../src/services/otp.service');
const gamificationRepository = require('../../../src/repositories/gamification.repository');
const databaseManager = require('../../../src/db/connection');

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

  test('RED-DB-MONGO-01: sanitizeMongoUri() trims quotes/whitespace and normalizes malformed write concern (e.g. w=majo) to w=majority without leaking credentials', () => {
    expect(typeof databaseManager.sanitizeMongoUri).toBe('function');

    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const brokenUri =
        ' "mongodb+srv://testuser:TopSecretPass99@nomadix.example.mongodb.net/nomadix?retryWrites=true&w=majo" ';
      const fixedUri = databaseManager.sanitizeMongoUri(brokenUri);

      expect(fixedUri).toBe(
        'mongodb+srv://testuser:TopSecretPass99@nomadix.example.mongodb.net/nomadix?retryWrites=true&w=majority'
      );
      expect(warnSpy).toHaveBeenCalled();
      const warningText = warnSpy.mock.calls.flat().join(' ');
      expect(warningText).toMatch(/w=majo/i);
      expect(warningText).not.toContain('TopSecretPass99');

      warnSpy.mockClear();

      // Valid write concerns and URIs without w should remain untouched without warning
      const validMajority =
        'mongodb+srv://testuser:pass@nomadix.example.mongodb.net/nomadix?retryWrites=true&w=majority';
      const validNumeric = 'mongodb://localhost:27017/nomadix_dev?w=1';
      const validZero = 'mongodb://localhost:27017/nomadix_dev?w=0';
      const noWriteConcern = 'mongodb://localhost:27017/nomadix_dev';

      expect(databaseManager.sanitizeMongoUri(validMajority)).toBe(validMajority);
      expect(databaseManager.sanitizeMongoUri(validNumeric)).toBe(validNumeric);
      expect(databaseManager.sanitizeMongoUri(validZero)).toBe(validZero);
      expect(databaseManager.sanitizeMongoUri(noWriteConcern)).toBe(noWriteConcern);
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      warnSpy.mockRestore();
    }
  });

  test('RED-DB-MONGO-02: initDatabaseConnections() passes sanitized MONGODB_URI to mongoose.connect()', async () => {
    const originalMongoUri = process.env.MONGODB_URI;
    const originalPgPool = databaseManager.pgPool;
    const originalRedisClient = databaseManager.redisClient;
    const originalIsConnected = databaseManager.isConnected;

    const connectSpy = jest.spyOn(mongoose, 'connect').mockResolvedValue(mongoose);
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

    try {
      process.env.MONGODB_URI =
        'mongodb+srv://testuser:Secret123@nomadix.example.mongodb.net/nomadix?retryWrites=true&w=majo';
      databaseManager.pgPool = databaseManager.createEmbeddedStandbyPool();
      databaseManager.redisClient = {
        status: 'ready',
        ping: jest.fn().mockResolvedValue('PONG'),
      };

      await databaseManager.initDatabaseConnections();

      expect(connectSpy).toHaveBeenCalledWith(
        'mongodb+srv://testuser:Secret123@nomadix.example.mongodb.net/nomadix?retryWrites=true&w=majority',
        expect.objectContaining({ serverSelectionTimeoutMS: 5000 })
      );
    } finally {
      process.env.MONGODB_URI = originalMongoUri;
      databaseManager.pgPool = originalPgPool;
      databaseManager.redisClient = originalRedisClient;
      databaseManager.isConnected = originalIsConnected;
      connectSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });
});
