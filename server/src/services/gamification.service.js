const gamificationRepository = require('../repositories/gamification.repository');
const userRepository = require('../repositories/user.repository');
const itineraryRepository = require('../repositories/itinerary.repository');
const { calculateHaversineDistance } = require('../utils/geo.util');

const SOCIAL_XP_REWARDS = {
  POST_CREATED: 120,
  PLAN_SHARED: 150,
  PLAN_CLONED_RECEIVED: 40,
  BLUEPRINT_LIKE_RECEIVED: 20,
  BLUEPRINT_SAVE_RECEIVED: 30,
  BLUEPRINT_FORK_RECEIVED: 50,
  LIKE_RECEIVED: 15,
  COMMENT_ADDED: 25,
  BOOKMARK_RECEIVED: 20,
  UGC_PLACE_CONTRIBUTED: 150,
};

const LEVEL_FRAMES = {
  1: {
    tier: 'SLATE',
    label: 'Explorer Slate Ring',
    borderColor: '#94A3B8',
    accentColor: '#475569',
    ringWidth: 2,
    hasCrown: false,
  },
  2: {
    tier: 'EMERALD',
    label: 'Pathfinder Emerald Ring',
    borderColor: '#10B981',
    accentColor: '#059669',
    ringWidth: 2.5,
    hasCrown: false,
  },
  3: {
    tier: 'SAPPHIRE',
    label: 'Curator Sapphire Frame',
    borderColor: '#3B82F6',
    accentColor: '#1D4ED8',
    ringWidth: 3,
    hasCrown: false,
  },
  4: {
    tier: 'GOLD',
    label: 'Royal Gold Frame',
    borderColor: '#F59E0B',
    accentColor: '#B45309',
    ringWidth: 3.5,
    hasCrown: false,
  },
  5: {
    tier: 'LEGEND',
    label: 'Obsidian Crown Gold Frame',
    borderColor: '#D97706',
    accentColor: '#FBBF24',
    ringWidth: 4,
    hasCrown: true,
  },
};

const LEVEL_MILESTONE_BADGES = [
  { id: 'bg-level-2', name: 'Trail Scout', type: 'LEVEL', minLevel: 2, badgeTier: 'EXPLORER' },
  { id: 'bg-level-3', name: 'Verified Curator', type: 'LEVEL', minLevel: 3, badgeTier: 'EXPERT' },
  { id: 'bg-level-4', name: 'Master Navigator', type: 'LEVEL', minLevel: 4, badgeTier: 'MASTER' },
  { id: 'bg-level-5', name: 'Nomad Legend', type: 'LEVEL', minLevel: 5, badgeTier: 'LEGEND' },
];

const KNOWN_CITY_BADGES = {
  'da nang': { id: 'bg-city-da-nang', name: 'Da Nang Explorer', city: 'Da Nang', badgeTier: 'EXPLORER' },
  'hoi an': { id: 'bg-city-hoi-an', name: 'Hoi An Lantern', city: 'Hoi An', badgeTier: 'EXPLORER' },
  'ha noi': { id: 'bg-city-ha-noi', name: 'Hanoi Heritage', city: 'Hanoi', badgeTier: 'EXPLORER' },
  hanoi: { id: 'bg-city-ha-noi', name: 'Hanoi Heritage', city: 'Hanoi', badgeTier: 'EXPLORER' },
  'ho chi minh': { id: 'bg-city-ho-chi-minh', name: 'Saigon Navigator', city: 'Ho Chi Minh City', badgeTier: 'EXPLORER' },
  'ho chi minh city': { id: 'bg-city-ho-chi-minh', name: 'Saigon Navigator', city: 'Ho Chi Minh City', badgeTier: 'EXPLORER' },
  saigon: { id: 'bg-city-ho-chi-minh', name: 'Saigon Navigator', city: 'Ho Chi Minh City', badgeTier: 'EXPLORER' },
  'phu quoc': { id: 'bg-city-phu-quoc', name: 'Phu Quoc Islander', city: 'Phu Quoc', badgeTier: 'EXPLORER' },
  'da lat': { id: 'bg-city-da-lat', name: 'Da Lat Highland', city: 'Da Lat', badgeTier: 'EXPLORER' },
  'nha trang': { id: 'bg-city-nha-trang', name: 'Nha Trang Voyager', city: 'Nha Trang', badgeTier: 'EXPLORER' },
  hue: { id: 'bg-city-hue', name: 'Hue Imperial', city: 'Hue', badgeTier: 'EXPLORER' },
};

function stripDiacritics(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .trim();
}

function buildCityBadgeSpec(rawCity) {
  const cleaned = stripDiacritics(rawCity);
  if (!cleaned) return null;
  const lower = cleaned.toLowerCase();
  for (const [key, spec] of Object.entries(KNOWN_CITY_BADGES)) {
    if (lower === key || lower.includes(key)) {
      return { ...spec, type: 'CITY' };
    }
  }
  const slug = lower.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  if (!slug) return null;
  const displayCity = cleaned.replace(/\s+/g, ' ');
  return {
    id: `bg-city-${slug}`,
    name: `${displayCity} Explorer`,
    city: displayCity,
    badgeTier: 'EXPLORER',
    type: 'CITY',
  };
}

class GamificationService {
  calculateDistance(lat1, lon1, lat2, lon2) {
    const km = calculateHaversineDistance(
      { lat: Number(lat1), lng: Number(lon1) },
      { lat: Number(lat2), lng: Number(lon2) }
    );
    return Math.round(km * 1000); // meters
  }

  calculateLevel(totalXp) {
    const xp = Number(totalXp) || 0;
    if (xp < 300) {
      return { level: 1, title: 'Novice Explorer', nextLevelXp: 300 };
    }
    if (xp < 700) {
      return { level: 2, title: 'Trail Scout', nextLevelXp: 700 };
    }
    if (xp < 1500) {
      return { level: 3, title: 'Pathfinder', nextLevelXp: 1500 };
    }
    if (xp < 3000) {
      return { level: 4, title: 'Voyager', nextLevelXp: 3000 };
    }
    return { level: 5, title: 'Nomad Legend', nextLevelXp: null };
  }

  async getLandmarks({ city, userId }) {
    const landmarks = await gamificationRepository.getLandmarks(city);
    let userCheckins = [];
    if (userId) {
      userCheckins = await gamificationRepository.getUserCheckins(userId);
    }
    const checkedInIds = new Set(userCheckins.map((c) => c.landmarkId));

    return landmarks.map((l) => ({
      ...l,
      isCheckedIn: checkedInIds.has(l.id),
    }));
  }

  async checkIn({ userId, landmarkId, latitude, longitude }) {
    const landmark = await gamificationRepository.findLandmarkById(landmarkId);
    if (!landmark) {
      const err = new Error('Cultural landmark not found');
      err.code = 'NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }

    const distanceMeters = this.calculateDistance(
      latitude,
      longitude,
      landmark.latitude,
      landmark.longitude
    );

    const radius = landmark.geofence_radius_meters || 100;
    if (distanceMeters > radius) {
      const err = new Error(
        `GPS location is outside geofence radius for ${landmark.name} (${distanceMeters}m away, max allowed is ${radius}m).`
      );
      err.code = 'GEOFENCE_OUT_OF_RANGE';
      err.statusCode = 422;
      throw err;
    }

    // Record verified check-in
    await gamificationRepository.recordCheckin({
      userId,
      landmarkId,
      latitude,
      longitude,
      distanceMeters,
    });

    const xpReward = landmark.xp_reward || 150;
    let newXpTotal = await gamificationRepository.addXp(userId, xpReward);

    // Check for badge unlocks
    const userCheckins = await gamificationRepository.getUserCheckins(userId);
    const badges = await gamificationRepository.getBadges();
    let newBadgeUnlocked = null;

    for (const badge of badges) {
      const cityCheckins = userCheckins.filter(
        (c) => badge.city === 'Việt Nam' || badge.city.toLowerCase() === landmark.city.toLowerCase()
      );
      if (cityCheckins.length >= badge.required_checkins) {
        const unlocked = await gamificationRepository.unlockBadge(userId, badge.id);
        if (unlocked) {
          newBadgeUnlocked = badge;
          if (badge.xp_bonus > 0) {
            newXpTotal = await gamificationRepository.addXp(userId, badge.xp_bonus);
          }
        }
      }
    }

    const currentLevel = this.calculateLevel(newXpTotal);

    return {
      success: true,
      landmark,
      distanceMeters,
      xpEarned: xpReward,
      newXpTotal,
      currentLevel,
      newBadgeUnlocked,
    };
  }

  getLevelFrame(level) {
    const lvl = Math.min(5, Math.max(1, Number(level) || 1));
    return { level: lvl, ...(LEVEL_FRAMES[lvl] || LEVEL_FRAMES[1]) };
  }

  async evaluateAndUnlockLevelBadges(userId, xp) {
    if (!userId) return [];
    const levelInfo = this.calculateLevel(xp);
    const newlyUnlocked = [];
    for (const badge of LEVEL_MILESTONE_BADGES) {
      if (levelInfo.level >= badge.minLevel) {
        const res = await gamificationRepository.unlockDynamicBadge(userId, badge);
        if (res) newlyUnlocked.push(res);
      }
    }
    return newlyUnlocked;
  }

  async evaluateCityBadgeForTrip({ userId, tripId = null, city = '', hasPhoto = false } = {}) {
    if (!userId || !hasPhoto || !city) return null;
    const spec = buildCityBadgeSpec(city);
    if (!spec) return null;
    const unlocked = await gamificationRepository.unlockDynamicBadge(userId, {
      ...spec,
      tripId,
    });
    return unlocked || { ...spec, tripId, unlocked: true };
  }

  async getAllUserEarnedBadges(userId) {
    if (!userId) return [];
    const [pgBadges, dynamicBadges] = await Promise.all([
      gamificationRepository.getUserBadges(userId),
      gamificationRepository.getUserDynamicBadges(userId),
    ]);
    const byId = new Map();
    for (const b of pgBadges || []) {
      byId.set(b.id, {
        id: b.id,
        name: b.name,
        type: b.type || 'LANDMARK',
        city: b.city || null,
        badgeTier: b.badge_tier || b.badgeTier || 'EXPLORER',
        unlocked: true,
      });
    }
    for (const b of dynamicBadges || []) {
      byId.set(b.id, {
        id: b.id,
        name: b.name,
        type: b.type || 'CITY',
        city: b.city || null,
        badgeTier: b.badgeTier || b.badge_tier || 'EXPLORER',
        minLevel: b.minLevel ?? null,
        tripId: b.tripId || null,
        unlocked: true,
        unlockedAt: b.unlockedAt || null,
      });
    }
    return Array.from(byId.values());
  }

  async getBadges(userId) {
    const allBadges = await gamificationRepository.getBadges();
    const earned = userId ? await this.getAllUserEarnedBadges(userId) : [];
    const unlockedIds = new Set(earned.map((b) => b.id));

    const staticMapped = allBadges.map((badge) => ({
      ...badge,
      type: badge.type || 'LANDMARK',
      unlocked: unlockedIds.has(badge.id),
    }));

    const levelMapped = LEVEL_MILESTONE_BADGES.map((badge) => ({
      ...badge,
      badge_tier: badge.badgeTier,
      unlocked: unlockedIds.has(badge.id),
    }));

    const existingIds = new Set([
      ...staticMapped.map((b) => b.id),
      ...levelMapped.map((b) => b.id),
    ]);
    const cityEarned = earned.filter((b) => !existingIds.has(b.id));

    return [...staticMapped, ...levelMapped, ...cityEarned];
  }

  async getUserProfile(userId) {
    const xp = await gamificationRepository.getUserXp(userId);
    const levelInfo = this.calculateLevel(xp);
    await this.evaluateAndUnlockLevelBadges(userId, xp);
    const [checkins, earnedBadges] = await Promise.all([
      gamificationRepository.getUserCheckins(userId),
      this.getAllUserEarnedBadges(userId),
    ]);

    return {
      xp,
      level: levelInfo.level,
      title: levelInfo.title,
      nextLevelXp: levelInfo.nextLevelXp,
      levelFrame: this.getLevelFrame(levelInfo.level),
      checkinsCount: checkins.length,
      unlockedBadgesCount: earnedBadges.length,
      earnedBadges,
    };
  }

  async getPublicTrustProfile(userId, userRec = null) {
    const profile = userId
      ? await this.getUserProfile(userId)
      : {
          xp: 0,
          level: 1,
          title: 'Novice Explorer',
          nextLevelXp: 300,
          levelFrame: this.getLevelFrame(1),
          checkinsCount: 0,
          unlockedBadgesCount: 0,
          earnedBadges: [],
        };

    let tripsCount = 0;
    if (userId) {
      try {
        const userTrips = await itineraryRepository.findByUser(userId);
        tripsCount = Array.isArray(userTrips)
          ? userTrips.filter((t) =>
              Array.isArray(t?.collaborators)
                ? t.collaborators.some(
                    (c) => String(c.userId) === String(userId) && c.status !== 'DECLINED'
                  )
                : false
            ).length
          : 0;
      } catch (_) {
        tripsCount = 0;
      }
    }

    const displayName =
      userRec?.full_name || userRec?.fullName || 'Verified Nomadix Traveler';
    const mappedBadges = (profile.earnedBadges || []).slice(0, 12).map((b) => ({
      id: b.id,
      name: b.name,
      type: b.type,
      city: b.city || null,
      badgeTier: b.badgeTier || 'EXPLORER',
      minLevel: b.minLevel ?? null,
      unlockedAt: b.unlockedAt || null,
    }));

    // Strictly sanitized public traveler profile — NEVER expose email, phone, DOB, or private trips!
    return {
      id: userId || 'author',
      displayName,
      avatarUrl: userRec?.avatar_url || userRec?.avatarUrl || null,
      role: userRec?.role || 'traveler',
      xp: profile.xp,
      level: profile.level,
      levelTitle: profile.title,
      nextLevelXp: profile.nextLevelXp ?? null,
      levelFrame: profile.levelFrame,
      tripsCount,
      checkinsCount: Number(profile.checkinsCount || 0),
      badgesCount: mappedBadges.length,
      badges: mappedBadges.slice(0, 6),
      earnedBadges: mappedBadges,
    };
  }

  async getPublicUserProfile(targetUserId) {
    const cleanId = String(targetUserId || '').trim();
    if (!cleanId) {
      const err = new Error('User ID is required');
      err.statusCode = 400;
      err.code = 'VALIDATION_ERROR';
      throw err;
    }
    let userRec = null;
    try {
      userRec = await userRepository.findById(cleanId);
    } catch (_) {
      userRec = null;
    }
    return this.getPublicTrustProfile(cleanId, userRec);
  }

  async awardSocialXp(userId, actionType) {
    const xpEarned = SOCIAL_XP_REWARDS[actionType] || 0;
    if (!userId || xpEarned <= 0) {
      return {
        xpEarned: 0,
        newXpTotal: 0,
        currentLevel: this.calculateLevel(0),
        levelFrame: this.getLevelFrame(1),
        unlockedBadges: [],
      };
    }
    const newXpTotal = await gamificationRepository.addXp(userId, xpEarned);
    const currentLevel = this.calculateLevel(newXpTotal);
    const unlockedBadges = await this.evaluateAndUnlockLevelBadges(userId, newXpTotal);
    return {
      success: true,
      actionType,
      xpEarned,
      newXpTotal,
      currentLevel,
      levelFrame: this.getLevelFrame(currentLevel.level),
      unlockedBadges,
    };
  }
}

GamificationService.SOCIAL_XP_REWARDS = SOCIAL_XP_REWARDS;

module.exports = new GamificationService();
