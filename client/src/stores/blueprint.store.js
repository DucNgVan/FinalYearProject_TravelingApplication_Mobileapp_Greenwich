import { create } from 'zustand';
import apiClient from '../api/client';
import { useItineraryStore } from './itinerary.store';

export const useBlueprintStore = create((set, get) => ({
  blueprints: [],
  savedBlueprintIds: [],
  recapByTrip: {},
  isLoading: false,
  isForking: false,
  error: null,

  resetBlueprints: () =>
    set({
      blueprints: [],
      savedBlueprintIds: [],
      recapByTrip: {},
      isLoading: false,
      isForking: false,
      error: null,
    }),

  fetchBlueprints: async ({ city = '', pace = '', q = '' } = {}) => {
    set({ isLoading: true, error: null });
    try {
      const params = {};
      if (city) params.city = city;
      if (pace) params.pace = pace;
      if (q && String(q).trim()) params.q = String(q).trim();
      const res = await apiClient.get('/blueprints', { params });
      const list = Array.isArray(res?.data?.data)
        ? res.data.data
        : Array.isArray(res?.data)
        ? res.data
        : Array.isArray(res)
        ? res
        : [];
      set((state) => {
        const remoteSaved = list.filter((b) => b.isSavedByMe).map((b) => b.id);
        const mergedSaved = Array.from(new Set([...remoteSaved, ...(state.savedBlueprintIds || [])]));
        return { blueprints: list, savedBlueprintIds: mergedSaved, isLoading: false };
      });
      return list;
    } catch (err) {
      set({ isLoading: false, error: err?.message || 'Could not load blueprints' });
      return [];
    }
  },

  toggleLikeBlueprint: async (blueprintId) => {
    if (!blueprintId) return null;
    set((state) => ({
      blueprints: (state.blueprints || []).map((b) => {
        if (b.id !== blueprintId) return b;
        const nextLiked = !b.isLikedByMe;
        const currentCount = Number(b.likesCount || 0);
        return {
          ...b,
          isLikedByMe: nextLiked,
          likesCount: Math.max(0, currentCount + (nextLiked ? 1 : -1)),
        };
      }),
    }));
    try {
      const res = await apiClient.post(`/blueprints/${encodeURIComponent(blueprintId)}/like`);
      const data = res?.data?.data || res?.data || res;
      if (data && typeof data.likesCount === 'number') {
        set((state) => ({
          blueprints: (state.blueprints || []).map((b) =>
            b.id === blueprintId
              ? { ...b, isLikedByMe: Boolean(data.liked), likesCount: data.likesCount }
              : b
          ),
        }));
      }
      return data;
    } catch (_) {
      return null;
    }
  },

  toggleSaveBlueprint: async (blueprintId) => {
    if (!blueprintId) return null;
    set((state) => {
      const exists = state.savedBlueprintIds.includes(blueprintId);
      const nextSavedIds = exists
        ? state.savedBlueprintIds.filter((id) => id !== blueprintId)
        : [blueprintId, ...state.savedBlueprintIds];
      return {
        savedBlueprintIds: nextSavedIds,
        blueprints: (state.blueprints || []).map((b) => {
          if (b.id !== blueprintId) return b;
          const currentCount = Number(b.savesCount || 0);
          return {
            ...b,
            isSavedByMe: !exists,
            savesCount: Math.max(0, currentCount + (exists ? -1 : 1)),
          };
        }),
      };
    });
    try {
      const res = await apiClient.post(`/blueprints/${encodeURIComponent(blueprintId)}/save`);
      const data = res?.data?.data || res?.data || res;
      if (data && typeof data.savesCount === 'number') {
        set((state) => ({
          blueprints: (state.blueprints || []).map((b) =>
            b.id === blueprintId
              ? { ...b, isSavedByMe: Boolean(data.saved), savesCount: data.savesCount }
              : b
          ),
        }));
      }
      return data;
    } catch (_) {
      return null;
    }
  },

  updateTripPrivacy: async (
    tripId,
    {
      privacyLevel = 'PRIVATE',
      publishedPhotoIds = [],
      includeAnonymizedExpenses = false,
      allowAnonymousPoiGrounding = false,
    } = {}
  ) => {
    if (!tripId) return null;
    try {
      const res = await apiClient.patch(`/itineraries/${encodeURIComponent(tripId)}/privacy`, {
        privacyLevel,
        publishedPhotoIds,
        includeAnonymizedExpenses: privacyLevel === 'PRIVATE' ? false : Boolean(includeAnonymizedExpenses),
        allowAnonymousPoiGrounding: privacyLevel === 'PRIVATE' ? false : Boolean(allowAnonymousPoiGrounding),
      });
      const updated = res?.data?.data || res?.data || res;
      // Sync local itinerary store immediately
      useItineraryStore.setState((state) => ({
        trips: (state.trips || []).map((t) =>
          (t.id || t._id) === tripId
            ? {
                ...t,
                privacyLevel,
                visibility: privacyLevel === 'PRIVATE' ? 'PRIVATE' : 'PUBLIC',
                publishedPhotoIds:
                  privacyLevel === 'PUBLIC_BLUEPRINT_SELECTED_PHOTOS' ? publishedPhotoIds : [],
                includeAnonymizedExpenses:
                  privacyLevel === 'PRIVATE' ? false : Boolean(includeAnonymizedExpenses),
                allowAnonymousPoiGrounding:
                  privacyLevel === 'PRIVATE' ? false : Boolean(allowAnonymousPoiGrounding),
                anonymizedExpenseSummary: updated?.anonymizedExpenseSummary ?? null,
              }
            : t
        ),
        currentTrip:
          state.currentTrip && (state.currentTrip.id || state.currentTrip._id) === tripId
            ? {
                ...state.currentTrip,
                privacyLevel,
                visibility: privacyLevel === 'PRIVATE' ? 'PRIVATE' : 'PUBLIC',
                publishedPhotoIds:
                  privacyLevel === 'PUBLIC_BLUEPRINT_SELECTED_PHOTOS' ? publishedPhotoIds : [],
                includeAnonymizedExpenses:
                  privacyLevel === 'PRIVATE' ? false : Boolean(includeAnonymizedExpenses),
                allowAnonymousPoiGrounding:
                  privacyLevel === 'PRIVATE' ? false : Boolean(allowAnonymousPoiGrounding),
                anonymizedExpenseSummary: updated?.anonymizedExpenseSummary ?? null,
              }
            : state.currentTrip,
      }));
      // Sync real-time Gamification XP, Level Frame & Badges if share XP was awarded
      try {
        const { useGamificationStore } = require('./gamification.store');
        const gamStore = useGamificationStore.getState?.();
        if (typeof updated?.newXpTotal === 'number') {
          gamStore?.syncXp?.({
            xp: updated.newXpTotal,
            level: updated.currentLevel?.level,
            title: updated.currentLevel?.title,
            nextLevelXp: updated.currentLevel?.nextLevelXp,
            levelFrame: updated.levelFrame,
          });
        }
        if (updated?.xpAwarded > 0 || (updated?.unlockedBadges || []).length > 0) {
          gamStore?.fetchProfile?.();
        }
      } catch (_) {}
      // Refresh public blueprint library cleanly
      get().fetchBlueprints();
      return updated;
    } catch (err) {
      set({ error: err?.message || 'Failed to update privacy settings' });
      return null;
    }
  },

  forkBlueprint: async (
    blueprintId,
    { startDate, originCity = 'SGN', tripPace = 'BALANCED', useAiRemix = true } = {}
  ) => {
    if (!blueprintId) return null;
    set({ isForking: true, error: null });
    try {
      const res = await apiClient.post(
        `/blueprints/${encodeURIComponent(blueprintId)}/fork`,
        { startDate, originCity, tripPace, useAiRemix },
        { timeout: 55000 }
      );
      const data = res?.data?.data || res?.data || res;
      const newTrip = data?.itinerary;
      if (newTrip) {
        useItineraryStore.setState((state) => ({
          trips: [newTrip, ...(state.trips || [])],
          currentTrip: newTrip,
        }));
      }
      if (typeof data?.forkCount === 'number') {
        set((state) => ({
          blueprints: state.blueprints.map((b) =>
            b.id === blueprintId ? { ...b, forkCount: data.forkCount } : b
          ),
        }));
      }
      set({ isForking: false });
      return data;
    } catch (err) {
      set({ isForking: false, error: err?.message || 'Could not fork blueprint' });
      return null;
    }
  },

  createOrUpdateRecapLink: async (
    tripId,
    { includePhotos = false, selectedPhotoIds = [], includeBudget = false } = {}
  ) => {
    if (!tripId) return null;
    try {
      const res = await apiClient.post(`/trips/${encodeURIComponent(tripId)}/recap-link`, {
        includePhotos,
        selectedPhotoIds,
        includeBudget,
      });
      const recap = res?.data?.data || res?.data || res;
      set((state) => ({
        recapByTrip: { ...state.recapByTrip, [String(tripId)]: recap },
      }));
      return recap;
    } catch (err) {
      set({ error: err?.message || 'Could not generate recap link' });
      return null;
    }
  },

  revokeRecapLink: async (tripId) => {
    if (!tripId) return false;
    try {
      await apiClient.delete(`/trips/${encodeURIComponent(tripId)}/recap-link`);
      set((state) => {
        const next = { ...state.recapByTrip };
        delete next[String(tripId)];
        return { recapByTrip: next };
      });
      return true;
    } catch (_) {
      return false;
    }
  },
}));
