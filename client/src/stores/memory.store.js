import { create } from 'zustand';
import apiClient from '../api/client';
import { useFeedStore } from './feed.store';

export const useMemoryStore = create((set, get) => ({
  memoriesByTrip: {},
  isLoading: false,

  fetchMemories: async (tripId) => {
    if (!tripId) return;
    const key = String(tripId);
    set({ isLoading: true });
    try {
      const res = await apiClient.get(`/trips/${encodeURIComponent(key)}/memories`);
      const remote = Array.isArray(res?.data) ? res.data : Array.isArray(res) ? res : [];
      if (remote.length > 0) {
        set((state) => {
          const existing = state.memoriesByTrip[key] || [];
          const remoteIds = new Set(remote.map((m) => m.id));
          const localOnly = existing.filter((m) => !remoteIds.has(m.id));
          return {
            memoriesByTrip: {
              ...state.memoriesByTrip,
              [key]: [...localOnly, ...remote],
            },
            isLoading: false,
          };
        });
      } else {
        set({ isLoading: false });
      }
    } catch (_) {
      set({ isLoading: false });
    }
  },

  addMemory: async (tripId, payload) => {
    const key = String(tripId || 'default-trip');
    const optimistic = {
      id: `mem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      tripId: key,
      authorId: payload.authorId || 'u-me',
      authorName: payload.authorName || 'Nomadix Explorer',
      title: String(payload.title || '').trim(),
      category: payload.category || 'Sights',
      photoUri: payload.photoUri || null,
      note: String(payload.note || '').trim(),
      locationName: payload.locationName || 'Pinned GPS Location',
      address: payload.address || '',
      lat: payload.lat !== undefined && payload.lat !== null ? Number(payload.lat) : null,
      lng: payload.lng !== undefined && payload.lng !== null ? Number(payload.lng) : null,
      createdAt: new Date().toISOString(),
    };

    set((state) => ({
      memoriesByTrip: {
        ...state.memoriesByTrip,
        [key]: [optimistic, ...(state.memoriesByTrip[key] || [])],
      },
    }));

    if (payload.shareToFeed) {
      useFeedStore.getState().createPost({
        authorId: optimistic.authorId,
        authorName: optimistic.authorName,
        placeName: optimistic.locationName,
        address: optimistic.address,
        lat: optimistic.lat,
        lng: optimistic.lng,
        caption: optimistic.note,
        photos: optimistic.photoUri ? [optimistic.photoUri] : [],
      });
    }

    apiClient
      .post(`/trips/${encodeURIComponent(key)}/memories`, payload)
      .then((res) => {
        const saved = res?.data || res;
        if (saved?.id) {
          set((state) => ({
            memoriesByTrip: {
              ...state.memoriesByTrip,
              [key]: (state.memoriesByTrip[key] || []).map((m) =>
                m.id === optimistic.id ? saved : m
              ),
            },
          }));
        }
      })
      .catch(() => {});

    return optimistic;
  },

  deleteMemory: async (tripId, memoryId) => {
    const key = String(tripId || 'default-trip');
    set((state) => ({
      memoriesByTrip: {
        ...state.memoriesByTrip,
        [key]: (state.memoriesByTrip[key] || []).filter((m) => m.id !== memoryId),
      },
    }));
    try {
      await apiClient.delete(
        `/trips/${encodeURIComponent(key)}/memories/${encodeURIComponent(memoryId)}`
      );
    } catch (_) {}
  },
}));
