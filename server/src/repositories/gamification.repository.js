const crypto = require('crypto');
const mongoose = require('mongoose');
const { UserGamificationBadgeModel } = require('../models/community.model');

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isMongoReady() {
  return Boolean(mongoose.connection && mongoose.connection.readyState === 1);
}

const DEFAULT_LANDMARKS = [
  {
    id: 'lm-danang-dragon',
    name: 'Dragon Bridge (Cầu Rồng)',
    city: 'Da Nang',
    country: 'Việt Nam',
    latitude: 16.0611,
    longitude: 108.2238,
    geofence_radius_meters: 100,
    description: 'Iconic golden dragon bridge breathing real fire and water every weekend at 21:00.',
    cover_image_url: 'https://images.unsplash.com/photo-1559592413-7cec4d0cae2b?w=800',
    xp_reward: 150,
  },
  {
    id: 'lm-danang-marble',
    name: 'Marble Mountains (Ngũ Hành Sơn)',
    city: 'Da Nang',
    country: 'Việt Nam',
    latitude: 16.0044,
    longitude: 108.2638,
    geofence_radius_meters: 100,
    description: 'Cluster of five marble and limestone hills named after the five elements.',
    cover_image_url: 'https://images.unsplash.com/photo-1528127269322-539801943592?w=800',
    xp_reward: 150,
  },
  {
    id: 'lm-danang-golden-bridge',
    name: 'Golden Bridge (Cầu Vàng Ba Na)',
    city: 'Da Nang',
    country: 'Việt Nam',
    latitude: 15.995,
    longitude: 107.9967,
    geofence_radius_meters: 100,
    description: 'World-famous 150-meter-long pedestrian bridge held by giant stone hands.',
    cover_image_url: 'https://images.unsplash.com/photo-1583417319070-4a69db38a482?w=800',
    xp_reward: 200,
  },
  {
    id: 'lm-hoian-bridge',
    name: 'Japanese Covered Bridge (Chùa Cầu)',
    city: 'Hoi An',
    country: 'Việt Nam',
    latitude: 15.8771,
    longitude: 108.3262,
    geofence_radius_meters: 100,
    description: '17th-century footbridge featuring traditional Japanese architectural elegance.',
    cover_image_url: 'https://images.unsplash.com/photo-1552465011-b4e21bf6e79a?w=800',
    xp_reward: 150,
  },
  {
    id: 'lm-hanoi-temple',
    name: 'Temple of Literature (Văn Miếu)',
    city: 'Hanoi',
    country: 'Việt Nam',
    latitude: 21.0293,
    longitude: 105.836,
    geofence_radius_meters: 100,
    description: "Vietnam's first national university founded in 1070 dedicated to Confucius.",
    cover_image_url: 'https://images.unsplash.com/photo-1509042239860-f550ce710b93?w=800',
    xp_reward: 150,
  },
];

const DEFAULT_BADGES = [
  {
    id: 'bg-danang-explorer',
    name: 'Da Nang Explorer',
    city: 'Da Nang',
    badge_tier: 'EXPLORER',
    badge_icon_url: '🌉',
    required_checkins: 2,
    xp_bonus: 300,
  },
  {
    id: 'bg-hoian-heritage',
    name: 'Hoi An Heritage Master',
    city: 'Hoi An',
    badge_tier: 'EXPERT',
    badge_icon_url: '🏮',
    required_checkins: 1,
    xp_bonus: 300,
  },
  {
    id: 'bg-hanoi-scholar',
    name: 'Hanoi Cultural Scholar',
    city: 'Hanoi',
    badge_tier: 'MASTER',
    badge_icon_url: '🏛️',
    required_checkins: 1,
    xp_bonus: 300,
  },
  {
    id: 'bg-national-nomad',
    name: 'Nomad Legend',
    city: 'Việt Nam',
    badge_tier: 'MASTER',
    badge_icon_url: '👑',
    required_checkins: 4,
    xp_bonus: 500,
  },
];

function logDbWarn(op, err) {
  if (process.env.NODE_ENV !== 'test') {
    console.warn(`[GamificationRepository] PG ${op} failed, using fallback:`, err.message);
  }
}

class GamificationRepository {
  constructor(pgPool = null) {
    this.pool = pgPool;
    this.landmarks = [...DEFAULT_LANDMARKS];
    this.badges = [...DEFAULT_BADGES];
    this.checkins = [];
    this.userBadges = [];
    this.dynamicUserBadges = new Map();
    this.userXp = new Map();
  }

  setPool(pgPool) {
    this.pool = pgPool || null;
  }

  hasRealPool() {
    return Boolean(this.pool && !this.pool.isEmbeddedFallback);
  }

  async getLandmarks(city) {
    if (this.hasRealPool()) {
      try {
        let query = 'SELECT * FROM landmarks WHERE is_active = true';
        const params = [];
        if (city) {
          query += ' AND city ILIKE $1';
          params.push(city);
        }
        const res = await this.pool.query(query, params);
        if (res.rows.length > 0) return res.rows;
      } catch (err) {
        logDbWarn('getLandmarks', err);
      }
    }
    if (city) {
      return this.landmarks.filter((l) => l.city.toLowerCase() === city.toLowerCase());
    }
    return this.landmarks;
  }

  async findLandmarkById(id) {
    if (this.hasRealPool() && UUID_REGEX.test(String(id || ''))) {
      try {
        const res = await this.pool.query('SELECT * FROM landmarks WHERE id = $1', [id]);
        if (res.rows[0]) return res.rows[0];
      } catch (err) {
        logDbWarn('findLandmarkById', err);
      }
    }
    return this.landmarks.find((l) => l.id === id);
  }

  async recordCheckin({ userId, landmarkId, latitude, longitude, distanceMeters, photoUrl = '' }) {
    const id = crypto.randomUUID();
    const verifiedAt = new Date().toISOString();
    const record = {
      id,
      userId,
      landmarkId,
      latitude,
      longitude,
      distanceMeters,
      photoUrl: String(photoUrl || ''),
      verifiedAt,
    };

    if (this.hasRealPool() && UUID_REGEX.test(String(userId || ''))) {
      try {
        await this.pool.query(
          `INSERT INTO checkins (id, user_id, landmark_id, latitude, longitude, distance_meters, photo_url, verified_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [id, userId, landmarkId, latitude, longitude, distanceMeters, record.photoUrl, verifiedAt]
        );
        return record;
      } catch (err) {
        logDbWarn('recordCheckin', err);
      }
    }

    this.checkins.push(record);
    return record;
  }

  async getUserCheckins(userId) {
    if (this.hasRealPool() && UUID_REGEX.test(String(userId || ''))) {
      try {
        const res = await this.pool.query(
          `SELECT id, user_id AS "userId", landmark_id AS "landmarkId",
                  latitude, longitude,
                  distance_meters AS "distanceMeters", photo_url AS "photoUrl",
                  verified_at AS "verifiedAt"
           FROM checkins WHERE user_id = $1 ORDER BY verified_at DESC`,
          [userId]
        );
        if (res.rows) return res.rows;
      } catch (err) {
        logDbWarn('getUserCheckins', err);
      }
    }
    return this.checkins.filter((c) => c.userId === userId);
  }

  async getUserXp(userId) {
    if (this.hasRealPool() && UUID_REGEX.test(String(userId || ''))) {
      try {
        const res = await this.pool.query(
          'SELECT xp FROM users WHERE id = $1 AND deleted_at IS NULL',
          [userId]
        );
        if (res.rows && res.rows[0]) {
          return Number(res.rows[0].xp) || 0;
        }
      } catch (err) {
        logDbWarn('getUserXp', err);
      }
    }
    return this.userXp.get(userId) || 0;
  }

  async addXp(userId, amount) {
    const delta = Number(amount) || 0;
    if (this.hasRealPool() && UUID_REGEX.test(String(userId || ''))) {
      try {
        const res = await this.pool.query(
          `UPDATE users
           SET xp = GREATEST(0, COALESCE(xp, 0) + $2),
               level = CASE
                 WHEN GREATEST(0, COALESCE(xp, 0) + $2) < 300 THEN 1
                 WHEN GREATEST(0, COALESCE(xp, 0) + $2) < 700 THEN 2
                 WHEN GREATEST(0, COALESCE(xp, 0) + $2) < 1500 THEN 3
                 WHEN GREATEST(0, COALESCE(xp, 0) + $2) < 3000 THEN 4
                 ELSE 5
               END,
               updated_at = NOW()
           WHERE id = $1
           RETURNING xp`,
          [userId, delta]
        );
        if (res.rows && res.rows[0]) {
          const updated = Number(res.rows[0].xp) || 0;
          this.userXp.set(userId, updated);
          return updated;
        }
      } catch (err) {
        logDbWarn('addXp', err);
      }
    }
    const current = this.userXp.get(userId) || 0;
    const updated = Math.max(0, current + delta);
    this.userXp.set(userId, updated);
    return updated;
  }

  async getBadges() {
    if (this.hasRealPool()) {
      try {
        const res = await this.pool.query('SELECT * FROM badges');
        if (res.rows && res.rows.length > 0) return res.rows;
      } catch (err) {
        logDbWarn('getBadges', err);
      }
    }
    return this.badges;
  }

  async getUserBadges(userId) {
    if (this.hasRealPool() && UUID_REGEX.test(String(userId || ''))) {
      try {
        const res = await this.pool.query(
          `SELECT b.* FROM user_badges ub
           JOIN badges b ON ub.badge_id = b.id
           WHERE ub.user_id = $1`,
          [userId]
        );
        if (res.rows && res.rows.length > 0) return res.rows;
      } catch (err) {
        logDbWarn('getUserBadges', err);
      }
    }
    const unlockedIds = this.userBadges
      .filter((ub) => ub.userId === userId)
      .map((ub) => ub.badgeId);
    return this.badges.filter((b) => unlockedIds.includes(b.id));
  }

  async unlockBadge(userId, badgeId) {
    if (this.hasRealPool() && UUID_REGEX.test(String(userId || ''))) {
      try {
        const id = crypto.randomUUID();
        const unlockedAt = new Date().toISOString();
        const res = await this.pool.query(
          `INSERT INTO user_badges (id, user_id, badge_id, unlocked_at)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT DO NOTHING
           RETURNING id`,
          [id, userId, badgeId, unlockedAt]
        );
        return { id, userId, badgeId, unlockedAt, inserted: Boolean(res.rows?.length) };
      } catch (err) {
        logDbWarn('unlockBadge', err);
      }
    }
    const already = this.userBadges.some((ub) => ub.userId === userId && ub.badgeId === badgeId);
    if (!already) {
      const newUnlock = {
        id: `ub-${Date.now()}`,
        userId,
        badgeId,
        unlockedAt: new Date().toISOString(),
      };
      this.userBadges.push(newUnlock);
      return newUnlock;
    }
    return null;
  }

  async unlockDynamicBadge(userId, badgeObj) {
    if (!userId || !badgeObj?.id) return null;
    const key = String(userId);
    const unlockedAt = new Date().toISOString();
    const normalized = {
      id: String(badgeObj.id),
      badgeId: String(badgeObj.id),
      name: badgeObj.name,
      type: badgeObj.type || 'CITY',
      city: badgeObj.city || null,
      badgeTier: badgeObj.badgeTier || badgeObj.badge_tier || 'EXPLORER',
      minLevel: badgeObj.minLevel ?? null,
      tripId: badgeObj.tripId || null,
      unlocked: true,
      unlockedAt,
    };

    if (isMongoReady()) {
      try {
        const existing = await UserGamificationBadgeModel.findOne({
          userId: key,
          badgeId: normalized.badgeId,
        }).lean();
        if (existing) return null;
        await UserGamificationBadgeModel.create({
          userId: key,
          badgeId: normalized.badgeId,
          name: normalized.name,
          type: normalized.type,
          city: normalized.city,
          badgeTier: normalized.badgeTier,
          minLevel: normalized.minLevel,
          tripId: normalized.tripId,
          unlockedAt,
        });
      } catch (err) {
        if (err && err.code === 11000) return null;
      }
    }

    const list = this.dynamicUserBadges.get(key) || [];
    if (list.some((b) => b.id === normalized.id)) {
      return null;
    }
    list.push(normalized);
    this.dynamicUserBadges.set(key, list);
    return normalized;
  }

  async getUserDynamicBadges(userId) {
    if (!userId) return [];
    const key = String(userId);
    if (isMongoReady()) {
      try {
        const docs = await UserGamificationBadgeModel.find({ userId: key })
          .sort({ unlockedAt: -1 })
          .lean();
        if (Array.isArray(docs) && docs.length > 0) {
          return docs.map((d) => ({
            id: d.badgeId,
            name: d.name,
            type: d.type || 'CITY',
            city: d.city || null,
            badge_tier: d.badgeTier || 'EXPLORER',
            badgeTier: d.badgeTier || 'EXPLORER',
            minLevel: d.minLevel ?? null,
            tripId: d.tripId || null,
            unlocked: true,
            unlockedAt: d.unlockedAt,
          }));
        }
      } catch (_) {}
    }
    return [...(this.dynamicUserBadges.get(key) || [])];
  }
}

module.exports = new GamificationRepository();
