import { create } from 'zustand';
import apiClient from '../api/client';

const DEFAULT_LANDMARKS = [
  {
    id: 'lm-danang-dragon',
    name: 'Dragon Bridge (Cầu Rồng)',
    city: 'Da Nang',
    latitude: 16.0611,
    longitude: 108.2238,
    geofence_radius_meters: 100,
    description: 'Iconic golden dragon bridge breathing real fire and water.',
    cover_image_url: 'https://images.unsplash.com/photo-1559592413-7cec4d0cae2b?w=800',
    xpReward: 150,
    isCheckedIn: false,
  },
  {
    id: 'lm-danang-marble',
    name: 'Marble Mountains (Ngũ Hành Sơn)',
    city: 'Da Nang',
    latitude: 16.0044,
    longitude: 108.2638,
    geofence_radius_meters: 100,
    description: 'Cluster of five marble and limestone hills with sacred caves.',
    cover_image_url: 'https://images.unsplash.com/photo-1528127269322-539801943592?w=800',
    xpReward: 150,
    isCheckedIn: false,
  },
  {
    id: 'lm-danang-golden-bridge',
    name: 'Golden Bridge (Cầu Vàng)',
    city: 'Da Nang',
    latitude: 15.9950,
    longitude: 107.9967,
    geofence_radius_meters: 100,
    description: 'Pedestrian bridge held by colossal giant stone hands.',
    cover_image_url: 'https://images.unsplash.com/photo-1583417319070-4a69db38a482?w=800',
    xpReward: 200,
    isCheckedIn: false,
  },
  {
    id: 'lm-hoian-bridge',
    name: 'Japanese Covered Bridge (Chùa Cầu)',
    city: 'Hoi An',
    latitude: 15.8771,
    longitude: 108.3262,
    geofence_radius_meters: 100,
    description: '17th-century historic covered bridge with wooden roof.',
    cover_image_url: 'https://images.unsplash.com/photo-1552465011-b4e21bf6e79a?w=800',
    xpReward: 150,
    isCheckedIn: false,
  },
];

const DEFAULT_BADGES = [
  {
    id: 'bg-danang-explorer',
    name: 'Da Nang Explorer',
    city: 'Da Nang',
    icon: '🌉',
    unlocked: false,
    desc: 'Check in at 2 landmarks in Da Nang',
  },
  {
    id: 'bg-hoian-heritage',
    name: 'Hoi An Heritage',
    city: 'Hoi An',
    icon: '🏮',
    unlocked: false,
    desc: 'Check in at historic monuments in Hoi An',
  },
  {
    id: 'bg-hanoi-scholar',
    name: 'Hanoi Scholar',
    city: 'Hanoi',
    icon: '🏛️',
    unlocked: false,
    desc: 'Visit historical sites in Hanoi',
  },
  {
    id: 'bg-national-nomad',
    name: 'Nomad Legend',
    city: 'Việt Nam',
    icon: '👑',
    unlocked: false,
    desc: 'Unlock 4+ regional badges',
  },
];

function calculateLevelFromXp(totalXp) {
  const xp = Number(totalXp) || 0;
  if (xp < 300) return { level: 1, title: 'Novice Explorer', nextLevelXp: 300 };
  if (xp < 700) return { level: 2, title: 'Trail Scout', nextLevelXp: 700 };
  if (xp < 1500) return { level: 3, title: 'Pathfinder', nextLevelXp: 1500 };
  if (xp < 3000) return { level: 4, title: 'Voyager', nextLevelXp: 3000 };
  return { level: 5, title: 'Nomad Legend', nextLevelXp: null };
}

function syncAuthUserStats(patch) {
  try {
    const { useAuthStore } = require('./auth.store');
    if (useAuthStore && typeof useAuthStore.setState === 'function') {
      useAuthStore.setState((state) =>
        state.user ? { user: { ...state.user, ...patch } } : state
      );
    }
  } catch {
    // Safe when auth store is mocked in isolated component tests
  }
}

export const useGamificationStore = create((set, get) => ({
  xp: 0,
  level: 1,
  levelTitle: 'Novice Explorer',
  nextLevelXp: 300,
  levelFrame: { tier: 'SLATE', label: 'Explorer Slate Ring', borderColor: '#94A3B8', hasCrown: false },
  checkinsCount: 0,
  unlockedBadgesCount: 0,
  earnedBadges: [],
  landmarks: DEFAULT_LANDMARKS,
  badges: DEFAULT_BADGES,
  isLoading: false,
  error: null,

  syncXp: ({
    xp,
    level,
    title,
    levelTitle,
    nextLevelXp,
    levelFrame,
    checkinsCount,
    unlockedBadgesCount,
    earnedBadges,
  } = {}) => {
    if (typeof xp !== 'number' || Number.isNaN(xp)) return;
    const derived = calculateLevelFromXp(xp);
    const resolvedLevel = typeof level === 'number' ? level : derived.level;
    const resolvedTitle = levelTitle || title || derived.title;
    const resolvedNext = nextLevelXp !== undefined ? nextLevelXp : derived.nextLevelXp;

    set((state) => ({
      xp,
      level: resolvedLevel,
      levelTitle: resolvedTitle,
      nextLevelXp: resolvedNext,
      levelFrame: levelFrame || state.levelFrame,
      checkinsCount: typeof checkinsCount === 'number' ? checkinsCount : state.checkinsCount,
      unlockedBadgesCount:
        typeof unlockedBadgesCount === 'number' ? unlockedBadgesCount : state.unlockedBadgesCount,
      earnedBadges: Array.isArray(earnedBadges) ? earnedBadges : state.earnedBadges,
    }));

    const userPatch = { xp, level: resolvedLevel };
    if (typeof checkinsCount === 'number') userPatch.checkinsCount = checkinsCount;
    if (typeof unlockedBadgesCount === 'number') userPatch.badgesCount = unlockedBadgesCount;
    syncAuthUserStats(userPatch);
  },

  fetchProfile: async () => {
    try {
      const res = await apiClient.get('/gamification/profile');
      const profile = res?.data?.data || res?.data || res;
      if (profile && typeof profile.xp === 'number') {
        get().syncXp({
          xp: profile.xp,
          level: profile.level,
          title: profile.title,
          nextLevelXp: profile.nextLevelXp,
          levelFrame: profile.levelFrame,
          checkinsCount: profile.checkinsCount,
          unlockedBadgesCount: profile.unlockedBadgesCount,
          earnedBadges: Array.isArray(profile.earnedBadges) ? profile.earnedBadges : undefined,
        });
        return profile;
      }
    } catch {
      // Offline resilient
    }
    return null;
  },

  fetchLandmarks: async (city) => {
    try {
      set({ isLoading: true, error: null });
      const res = await apiClient.get('/gamification/landmarks', { params: { city } });
      const list = Array.isArray(res) ? res : Array.isArray(res?.data) ? res.data : null;
      if (list) {
        set({ landmarks: list });
      }
    } catch {
      // Fallback to offline defaults
    } finally {
      set({ isLoading: false });
    }
  },

  checkInLandmark: async (landmarkId, coords = { latitude: 16.0611, longitude: 108.2238 }) => {
    try {
      set({ isLoading: true });
      const res = await apiClient.post('/gamification/checkin', {
        landmarkId,
        latitude: coords.latitude,
        longitude: coords.longitude,
      });

      const payload = res?.data?.data || res?.data || res;
      if (payload && (typeof payload.newXpTotal === 'number' || typeof payload.xpEarned === 'number')) {
        const { xpEarned, newXpTotal, currentLevel } = payload;
        const resolvedXp =
          typeof newXpTotal === 'number' ? newXpTotal : get().xp + (xpEarned || 150);
        const derived = calculateLevelFromXp(resolvedXp);
        const resolvedLevel = currentLevel?.level || derived.level;
        const resolvedTitle = currentLevel?.title || derived.title;
        const resolvedNext =
          currentLevel?.nextLevelXp !== undefined ? currentLevel.nextLevelXp : derived.nextLevelXp;

        set((state) => ({
          xp: resolvedXp,
          level: resolvedLevel,
          levelTitle: resolvedTitle,
          nextLevelXp: resolvedNext,
          landmarks: state.landmarks.map((l) =>
            l.id === landmarkId ? { ...l, isCheckedIn: true } : l
          ),
        }));
        syncAuthUserStats({ xp: resolvedXp, level: resolvedLevel });
        return payload;
      }
    } catch (e) {
      // Local optimistic check-in fallback
      set((state) => ({
        xp: state.xp + 150,
        landmarks: state.landmarks.map((l) =>
          l.id === landmarkId ? { ...l, isCheckedIn: true } : l
        ),
      }));
    } finally {
      set({ isLoading: false });
    }
  },

  resetGamification: () => {
    set({
      xp: 0,
      level: 1,
      levelTitle: 'Novice Explorer',
      nextLevelXp: 300,
      levelFrame: { tier: 'SLATE', label: 'Explorer Slate Ring', borderColor: '#94A3B8', hasCrown: false },
      checkinsCount: 0,
      unlockedBadgesCount: 0,
      earnedBadges: [],
      landmarks: DEFAULT_LANDMARKS,
      badges: DEFAULT_BADGES,
      isLoading: false,
      error: null,
    });
  },
}));
