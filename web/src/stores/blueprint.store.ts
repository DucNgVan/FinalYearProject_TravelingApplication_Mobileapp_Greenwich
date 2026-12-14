import { create } from 'zustand';
import apiClient from '../api/client';
import { registerSessionReset } from './auth.store';

export interface BlueprintPhoto {
  id: string;
  photoUri: string;
  title?: string;
  locationName?: string;
  note?: string;
}

export interface PublicBlueprint {
  id: string;
  title: string;
  destinationCity: string;
  country?: string;
  coverImage?: string | null;
  totalDays: number;
  stopCount: number;
  totalDistanceKm: number;
  tripPace: string;
  budgetRangeLabel?: string;
  anonymizedExpenseSummary?: {
    isVerifiedActualSpend?: boolean;
    totalAmount?: number;
    perPersonEstimate?: number;
    currency?: string;
    categoryBreakdown?: { category: string; amount: number; percent: number }[];
  } | null;
  privacyLevel: string;
  approvedPhotos?: BlueprintPhoto[];
  author?: {
    id?: string;
    displayName?: string;
    avatarUrl?: string | null;
    level?: number;
    xp?: number;
    levelFrame?: { tier?: string; label?: string; color?: string };
    badges?: { id?: string; name: string; type?: string; city?: string }[];
  };
  likesCount?: number;
  savesCount?: number;
  isLikedByMe?: boolean;
  isSavedByMe?: boolean;
  forkCount?: number;
  days?: {
    dayNumber: number;
    title?: string;
    items: { id: string; name: string; category?: string; startTime?: string }[];
  }[];
}

interface BlueprintState {
  blueprints: PublicBlueprint[];
  savedBlueprintIds: string[];
  isLoading: boolean;
  isForking: boolean;
  error: string | null;
  fetchBlueprints: (params?: { city?: string; pace?: string; q?: string }) => Promise<PublicBlueprint[]>;
  toggleLikeBlueprint: (id: string) => Promise<void>;
  toggleSaveBlueprint: (id: string) => Promise<void>;
  forkBlueprint: (id: string, options?: Record<string, unknown>) => Promise<{ itinerary?: { id: string } } | null>;
  resetBlueprints: () => void;
}

export const useBlueprintStore = create<BlueprintState>((set, get) => ({
  blueprints: [],
  savedBlueprintIds: [],
  isLoading: false,
  isForking: false,
  error: null,

  resetBlueprints: () =>
    set({
      blueprints: [],
      savedBlueprintIds: [],
      isLoading: false,
      isForking: false,
      error: null,
    }),

  fetchBlueprints: async ({ city = '', pace = '', q = '' } = {}) => {
    set({ isLoading: true, error: null });
    try {
      const params: Record<string, string> = {};
      if (city) params.city = city;
      if (pace) params.pace = pace;
      if (q && q.trim()) params.q = q.trim();
      const res = (await apiClient.get('/blueprints', { params })) as PublicBlueprint[];
      const list = Array.isArray(res) ? res : [];
      set((state) => {
        const remoteSaved = list.filter((b) => b.isSavedByMe).map((b) => b.id);
        return {
          blueprints: list,
          savedBlueprintIds: Array.from(new Set([...remoteSaved, ...state.savedBlueprintIds])),
          isLoading: false,
        };
      });
      return list;
    } catch (err: unknown) {
      set({ isLoading: false, error: (err as Error)?.message || 'Failed to load blueprints' });
      return get().blueprints;
    }
  },

  toggleLikeBlueprint: async (id) => {
    set((state) => ({
      blueprints: state.blueprints.map((b) => {
        if (b.id !== id) return b;
        const next = !b.isLikedByMe;
        return {
          ...b,
          isLikedByMe: next,
          likesCount: Math.max(0, Number(b.likesCount || 0) + (next ? 1 : -1)),
        };
      }),
    }));
    try {
      await apiClient.post(`/blueprints/${encodeURIComponent(id)}/like`);
    } catch {
      // Non-fatal
    }
  },

  toggleSaveBlueprint: async (id) => {
    set((state) => {
      const already = state.savedBlueprintIds.includes(id);
      return {
        savedBlueprintIds: already
          ? state.savedBlueprintIds.filter((x) => x !== id)
          : [id, ...state.savedBlueprintIds],
        blueprints: state.blueprints.map((b) =>
          b.id === id
            ? {
                ...b,
                isSavedByMe: !already,
                savesCount: Math.max(0, Number(b.savesCount || 0) + (already ? -1 : 1)),
              }
            : b
        ),
      };
    });
    try {
      await apiClient.post(`/blueprints/${encodeURIComponent(id)}/save`);
    } catch {
      // Non-fatal
    }
  },

  forkBlueprint: async (id, options = {}) => {
    set({ isForking: true, error: null });
    try {
      const res = (await apiClient.post(
        `/blueprints/${encodeURIComponent(id)}/fork`,
        options
      )) as { itinerary?: { id: string } };
      set((state) => ({
        isForking: false,
        blueprints: state.blueprints.map((b) =>
          b.id === id ? { ...b, forkCount: Number(b.forkCount || 0) + 1 } : b
        ),
      }));
      return res;
    } catch (err: unknown) {
      set({ isForking: false, error: (err as Error)?.message || 'Could not copy plan' });
      return null;
    }
  },
}));

registerSessionReset(() => useBlueprintStore.getState().resetBlueprints());
