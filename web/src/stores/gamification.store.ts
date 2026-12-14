import { create } from 'zustand';
import apiClient from '../api/client';
import { hasValidPrivateSession, registerSessionReset, useAuthStore } from './auth.store';
import { BadgeItem } from '../components/common/AchievementsGrid';

interface GamificationState {
  level: number;
  xp: number;
  nextLevelXp: number | null;
  levelTitle: string;
  tripsCount: number;
  checkinsCount: number;
  earnedBadges: BadgeItem[];
  isLoading: boolean;
  fetchProfile: () => Promise<void>;
  resetGamification: () => void;
}

export const useGamificationStore = create<GamificationState>((set, get) => ({
  level: 1,
  xp: 0,
  nextLevelXp: 300,
  levelTitle: 'Explorer',
  tripsCount: 0,
  checkinsCount: 0,
  earnedBadges: [],
  isLoading: false,

  resetGamification: () =>
    set({
      level: 1,
      xp: 0,
      nextLevelXp: 300,
      levelTitle: 'Explorer',
      tripsCount: 0,
      checkinsCount: 0,
      earnedBadges: [],
      isLoading: false,
    }),

  fetchProfile: async () => {
    if (!hasValidPrivateSession()) {
      set({ isLoading: false });
      return;
    }
    set({ isLoading: true });
    const authUser = useAuthStore.getState().user;
    const uid = authUser?.id;

    try {
      const [privRes, pubRes] = await Promise.all([
        apiClient
          .get('/gamification/profile')
          .then((r) => r as unknown as Record<string, unknown>)
          .catch(() => null),
        uid && !String(uid).startsWith('guest-')
          ? apiClient
              .get(`/gamification/users/${encodeURIComponent(uid)}/public-profile`)
              .then((r) => r as unknown as Record<string, unknown>)
              .catch(() => null)
          : Promise.resolve(null),
      ]);

      const merged = { ...(pubRes || {}), ...(privRes || {}) } as Record<string, unknown>;
      const hasData = Boolean(privRes || pubRes);

      if (hasData) {
        const xp = Number(merged.xp ?? authUser?.xp ?? get().xp ?? 0);
        const level = Number(merged.level ?? authUser?.level ?? get().level ?? 1);
        const rawNext = merged.nextLevelXp !== undefined ? merged.nextLevelXp : pubRes?.nextLevelXp;
        const nextLevelXp = rawNext === null ? null : Number(rawNext || 500);
        const tripsCount = Number(pubRes?.tripsCount ?? merged.tripsCount ?? get().tripsCount ?? 0);
        const checkinsCount = Number(merged.checkinsCount ?? pubRes?.checkinsCount ?? 0);
        const earnedBadges = Array.isArray(merged.earnedBadges)
          ? (merged.earnedBadges as BadgeItem[])
          : Array.isArray(pubRes?.earnedBadges)
          ? (pubRes.earnedBadges as BadgeItem[])
          : Array.isArray(merged.badges)
          ? (merged.badges as BadgeItem[])
          : [];

        set({
          level,
          xp,
          nextLevelXp,
          levelTitle: String(merged.title || merged.levelTitle || 'Explorer'),
          tripsCount,
          checkinsCount,
          earnedBadges,
          isLoading: false,
        });

        useAuthStore.getState().syncUserStats?.({ xp, level });
        return;
      }

      // Fallback cleanly to logged-in authUser stats when offline
      if (authUser && (authUser.level || authUser.xp)) {
        set({
          level: Number(authUser.level || get().level || 1),
          xp: Number(authUser.xp ?? get().xp ?? 0),
          isLoading: false,
        });
        return;
      }

      set({ isLoading: false });
    } catch {
      set({ isLoading: false });
    }
  },
}));

registerSessionReset(() => useGamificationStore.getState().resetGamification());
