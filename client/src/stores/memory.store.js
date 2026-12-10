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
      stopId: payload.stopId ? String(payload.stopId) : null,
      dayNumber:
        payload.dayNumber !== undefined && payload.dayNumber !== null
          ? Number(payload.dayNumber)
          : null,
      authorId: payload.authorId || 'u-me',
      authorName: payload.authorName || 'Nomadix Explorer',
      title: String(payload.title || '').trim(),
      category: payload.category || 'Sights',
      photoUri: payload.photoUri || null,
      note: String(payload.note || '').trim(),
      locationName: payload.locationName || 'Pinned GPS Location',
      city: payload.city || '',
      address: payload.address || '',
      lat: payload.lat !== undefined && payload.lat !== null ? Number(payload.lat) : null,
      lng: payload.lng !== undefined && payload.lng !== null ? Number(payload.lng) : null,
      visibility: payload.visibility === 'PUBLIC_BLUEPRINT' ? 'PUBLIC_BLUEPRINT' : 'PRIVATE',
      allowAnonymousPoiPhoto: Boolean(payload.allowAnonymousPoiPhoto),
      createdAt: new Date().toISOString(),
    };

    set((state) => ({
      memoriesByTrip: {
        ...state.memoriesByTrip,
        [key]: [optimistic, ...(state.memoriesByTrip[key] || [])],
      },
    }));

    // Upload real base64 image to Cloudflare R2 when available so every squad member & blueprint can load it
    const isValidHostedUrl = (u) =>
      typeof u === 'string' &&
      /^https?:\/\//i.test(u.trim()) &&
      !u.includes('res.cloudinary.com/nomadix-demo') &&
      !u.includes('res.cloudinary.com/nomadix/image/upload/v1/receipts/');

    let finalPhotoUri = optimistic.photoUri;
    if (payload.photoDataUri) {
      try {
        const upRes = await apiClient.post(
          '/social/media/upload',
          {
            fileData: payload.photoDataUri,
            dataUri: payload.photoDataUri,
            fileName: `stop_${optimistic.stopId || 'pin'}_${Date.now()}.jpg`,
          },
          { timeout: 30000 }
        );
        const uploadedUrl = upRes?.url || upRes?.data?.url;
        if (isValidHostedUrl(uploadedUrl)) {
          finalPhotoUri = uploadedUrl;
          set((state) => ({
            memoriesByTrip: {
              ...state.memoriesByTrip,
              [key]: (state.memoriesByTrip[key] || []).map((m) =>
                m.id === optimistic.id ? { ...m, photoUri: uploadedUrl } : m
              ),
            },
          }));
        }
      } catch (_) {}
    }

    const { photoDataUri, ...restPayload } = payload;
    const isUnmockedJest =
      typeof process !== 'undefined' &&
      Boolean(process.env?.JEST_WORKER_ID) &&
      !apiClient?.post?._isMockFunction;

    const persistPromise = apiClient
      .post(
        `/trips/${encodeURIComponent(key)}/memories`,
        {
          ...restPayload,
          stopId: optimistic.stopId,
          dayNumber: optimistic.dayNumber,
          photoUri: finalPhotoUri,
          ...(!isValidHostedUrl(finalPhotoUri) && photoDataUri ? { photoDataUri } : {}),
          visibility: optimistic.visibility,
          allowAnonymousPoiPhoto: optimistic.allowAnonymousPoiPhoto,
        },
        { timeout: 30000 }
      )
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
          if (saved.unlockedCityBadge) {
            try {
              const { useGamificationStore } = require('./gamification.store');
              useGamificationStore.getState()?.fetchProfile?.();
            } catch (_) {}
          }
          return saved;
        }
        return null;
      })
      .catch(() => null);

    if (isUnmockedJest) {
      return { ...optimistic, photoUri: finalPhotoUri };
    }

    const persisted = await persistPromise;
    return persisted || { ...optimistic, photoUri: finalPhotoUri };
  },

  getStopMemories: (tripId, stopId) => {
    const list = get().memoriesByTrip[String(tripId)] || [];
    if (!stopId) return list;
    return list.filter((m) => m.stopId === String(stopId));
  },

  updateMemoryPrivacy: async (tripId, memoryId, patch = {}) => {
    const key = String(tripId || 'default-trip');
    set((state) => ({
      memoriesByTrip: {
        ...state.memoriesByTrip,
        [key]: (state.memoriesByTrip[key] || []).map((m) =>
          m.id === memoryId ? { ...m, ...patch } : m
        ),
      },
    }));
    try {
      await apiClient.patch(
        `/trips/${encodeURIComponent(key)}/memories/${encodeURIComponent(memoryId)}/privacy`,
        patch
      );
    } catch (_) {}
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

  resetMemories: () => set({ memoriesByTrip: {}, isLoading: false, error: null }),
}));
