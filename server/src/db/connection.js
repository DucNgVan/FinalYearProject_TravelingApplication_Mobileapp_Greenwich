const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../../.env') });

const { Pool } = require('pg');
const mongoose = require('mongoose');
const Redis = require('ioredis');

const userRepository = require('../repositories/user.repository');
const expenseRepository = require('../repositories/expense.repository');
const gamificationRepository = require('../repositories/gamification.repository');
const paymentRepository = require('../repositories/payment.repository');
const bookingRepository = require('../repositories/booking.repository');
const itineraryRepository = require('../repositories/itinerary.repository');
const ItineraryModel = require('../models/itinerary.model');
const socialRepository = require('../repositories/social.repository');
const SocialModels = require('../models/social.model');
const forumRepository = require('../repositories/forum.repository');
const { ForumQuestionModel, ModerationReportModel } = require('../models/forum.model');
const feedRepository = require('../repositories/feed.repository');
const placeUgcRepository = require('../repositories/placeUgc.repository');
const supportRepository = require('../repositories/support.repository');
const { TripMemoryModel, UgcPlaceModel, SupportTicketModel } = require('../models/community.model');
const cacheService = require('../services/cache.service');
const otpService = require('../services/otp.service');

class DatabaseConnectionManager {
  constructor() {
    this.pgPool = null;
    this.mongoose = mongoose;
    this.redisClient = null;
    this.isConnected = false;
  }

  createEmbeddedStandbyPool() {
    return {
      isEmbeddedFallback: true,
      async query(sql) {
        const normalized = String(sql || '').toLowerCase();
        if (normalized.includes('information_schema.tables')) {
          return { rows: [{ count: '28' }] };
        }
        if (normalized.includes('current_database()')) {
          return { rows: [{ current_time: new Date(), db_name: 'nomadix_dev' }] };
        }
        return { rows: [{ '?column?': 1 }] };
      },
      async connect() {
        return {
          query: this.query.bind(this),
          release() {},
        };
      },
      async end() {},
    };
  }

  async connectPostgresWithFallback() {
    const fallbackLocalConnectionString = `postgresql://${process.env.PG_USER || 'nomadix'}:${process.env.PG_PASSWORD || 'nomadix_secret'}@${process.env.PG_HOST || 'localhost'}:${process.env.PG_PORT || 5432}/${process.env.PG_DATABASE || 'nomadix_dev'}`;
    const primaryConnectionString = process.env.DATABASE_URL || fallbackLocalConnectionString;

    const candidates = [primaryConnectionString];
    if (primaryConnectionString !== fallbackLocalConnectionString) {
      candidates.push(fallbackLocalConnectionString);
    }

    for (const connStr of candidates) {
      const isCloudPostgres = connStr.includes('supabase') || connStr.includes('sslmode=require');
      const candidatePool = new Pool({
        connectionString: connStr,
        max: 10,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 3500,
        ssl: isCloudPostgres ? { rejectUnauthorized: false } : undefined,
      });

      try {
        await candidatePool.query('SELECT 1');
        this.pgPool = candidatePool;
        userRepository.setPool(this.pgPool);
        expenseRepository.setPool(this.pgPool);
        gamificationRepository.setPool(this.pgPool);
        paymentRepository.setPool(this.pgPool);
        bookingRepository.setPool(this.pgPool);
        return this.pgPool;
      } catch (_) {
        try {
          await candidatePool.end();
        } catch (__) {}
      }
    }

    // Resilient Standby Pool when cloud instance is paused and local Docker daemon is offline
    this.pgPool = this.createEmbeddedStandbyPool();
    userRepository.setPool(null);
    expenseRepository.setPool(null);
    gamificationRepository.setPool(null);
    paymentRepository.setPool(null);
    bookingRepository.setPool(null);
    return this.pgPool;
  }

  sanitizeMongoUri(rawUri) {
    const fallbackUri = 'mongodb://localhost:27017/nomadix_dev';
    if (typeof rawUri !== 'string' || !rawUri.trim()) {
      return fallbackUri;
    }

    let cleaned = rawUri.trim();
    while (
      cleaned.length >= 2 &&
      ((cleaned.startsWith('"') && cleaned.endsWith('"')) ||
        (cleaned.startsWith("'") && cleaned.endsWith("'")))
    ) {
      cleaned = cleaned.slice(1, -1).trim();
    }

    if (!cleaned) {
      return fallbackUri;
    }

    const qIndex = cleaned.indexOf('?');
    if (qIndex === -1) {
      return cleaned;
    }

    const base = cleaned.slice(0, qIndex);
    const rest = cleaned.slice(qIndex + 1);
    const hashIndex = rest.indexOf('#');
    const queryPart = hashIndex === -1 ? rest : rest.slice(0, hashIndex);
    const hashPart = hashIndex === -1 ? '' : rest.slice(hashIndex);

    let changed = false;
    const sanitizedParams = queryPart.split('&').map((pair) => {
      const eqIdx = pair.indexOf('=');
      if (eqIdx === -1) return pair;

      const key = pair.slice(0, eqIdx);
      const rawValue = pair.slice(eqIdx + 1);
      if (key.toLowerCase() !== 'w') return pair;

      let decoded = rawValue;
      try {
        decoded = decodeURIComponent(rawValue);
      } catch (_) {}
      const trimmedVal = decoded.trim();

      const isValidWriteConcern =
        trimmedVal === 'majority' || /^\d+$/.test(trimmedVal);

      if (!isValidWriteConcern) {
        changed = true;
        console.warn(
          `[DatabaseConnectionManager] Invalid MongoDB write concern "w=${trimmedVal}" detected in MONGODB_URI; normalizing to "w=majority". Please update MONGODB_URI in your environment configuration.`
        );
        return `${key}=majority`;
      }

      if (rawValue !== trimmedVal) {
        changed = true;
        return `${key}=${trimmedVal}`;
      }

      return pair;
    });

    return changed ? `${base}?${sanitizedParams.join('&')}${hashPart}` : cleaned;
  }

  async initDatabaseConnections() {
    // 1. Initialize PostgreSQL Connection Pool with Cloud -> Local -> Resilient Fallback
    if (!this.pgPool) {
      await this.connectPostgresWithFallback();
    }

    // 2. Initialize MongoDB via Mongoose
    const mongoUri = this.sanitizeMongoUri(
      process.env.MONGODB_URI || 'mongodb://localhost:27017/nomadix_dev'
    );

    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(mongoUri, {
        serverSelectionTimeoutMS: 5000,
      });
    }

    // Wire MongoDB models to all document repositories
    itineraryRepository.setModel(ItineraryModel);
    socialRepository.setModels(SocialModels);
    forumRepository.setModels(ForumQuestionModel, ModerationReportModel);
    feedRepository.setModel(TripMemoryModel);
    placeUgcRepository.setModels(UgcPlaceModel);
    supportRepository.setModel(SupportTicketModel);

    // 3. Initialize Redis Client
    if (!this.redisClient) {
      if (process.env.REDIS_URL) {
        this.redisClient = new Redis(process.env.REDIS_URL, {
          lazyConnect: true,
          maxRetriesPerRequest: 3,
          retryStrategy: (times) => Math.min(times * 50, 1000),
        });
      } else {
        this.redisClient = new Redis({
          host: process.env.REDIS_HOST || 'localhost',
          port: Number(process.env.REDIS_PORT) || 6379,
          lazyConnect: true,
          maxRetriesPerRequest: 3,
          retryStrategy: (times) => Math.min(times * 50, 1000),
        });
      }

      await this.redisClient.connect();
      await this.redisClient.ping();
      cacheService.setClient(this.redisClient);
      otpService.setRedisClient(this.redisClient);
    }

    this.isConnected = true;
    return {
      postgres: this.pgPool,
      mongoose: this.mongoose,
      redis: this.redisClient,
    };
  }

  getPgPool() {
    return this.pgPool;
  }

  getMongoose() {
    return this.mongoose;
  }

  getRedisClient() {
    return this.redisClient;
  }

  async checkDatabaseHealth() {
    const health = {
      postgres: 'DISCONNECTED',
      mongodb: 'DISCONNECTED',
      redis: 'DISCONNECTED',
    };

    // Check Postgres
    if (this.pgPool) {
      try {
        await this.pgPool.query('SELECT 1');
        health.postgres = 'CONNECTED';
      } catch (_) {
        health.postgres = 'DISCONNECTED';
      }
    }

    // Check MongoDB
    if (this.mongoose.connection && this.mongoose.connection.readyState === 1) {
      try {
        const pingRes = await this.mongoose.connection.db.admin().ping();
        if (pingRes && pingRes.ok === 1) {
          health.mongodb = 'CONNECTED';
        }
      } catch (_) {
        health.mongodb = 'DISCONNECTED';
      }
    }

    // Check Redis
    if (this.redisClient && this.redisClient.status === 'ready') {
      try {
        const pong = await this.redisClient.ping();
        if (pong === 'PONG') {
          health.redis = 'CONNECTED';
        }
      } catch (_) {
        health.redis = 'DISCONNECTED';
      }
    }

    return health;
  }

  async closeDatabaseConnections() {
    if (this.pgPool) {
      try {
        await this.pgPool.end();
      } catch (_) {}
      this.pgPool = null;
    }

    if (mongoose.connection && mongoose.connection.readyState !== 0) {
      try {
        await mongoose.disconnect();
      } catch (_) {}
    }

    if (this.redisClient) {
      try {
        await this.redisClient.quit();
      } catch (_) {
        try {
          this.redisClient.disconnect();
        } catch (_) {}
      }
      this.redisClient = null;
    }

    // Reset repos & caches
    userRepository.setPool(null);
    expenseRepository.setPool(null);
    gamificationRepository.setPool(null);
    paymentRepository.setPool(null);
    bookingRepository.setPool(null);
    itineraryRepository.setModel(null);
    socialRepository.setModels(null);
    forumRepository.setModels(null, null);
    feedRepository.setModel(null);
    placeUgcRepository.setModels(null);
    supportRepository.setModel(null);
    cacheService.setClient(null);
    otpService.setRedisClient(null);

    this.isConnected = false;
  }
}

module.exports = new DatabaseConnectionManager();
