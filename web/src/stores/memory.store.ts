import { create } from 'zustand';
import apiClient from '../api/client';
import { registerSessionReset } from './auth.store';

export interface TripMemory {
  id: string;
  tripId: string;
  stopId?: string;
  dayNumber?: number;
  photoUri: string;
  caption?: string;
  locationName?: string;
  authorName?: string;
  createdAt?: string;
}

interface MemoryState {
  memoriesByTrip: Record<string, TripMemory[]>;
  isUploading: boolean;
  fetchTripMemories: (tripId: string) => Promise<TripMemory[]>;
  uploadAndAddMemory: (
    tripId: string,
    payload: {
      fileData: string;
      stopId?: string;
      dayNumber?: number;
      locationName?: string;
      caption?: string;
    }
  ) => Promise<TripMemory | null>;
  resetMemories: () => void;
}

export const useMemoryStore = create<MemoryState>((set, get) => ({
  memoriesByTrip: {},
  isUploading: false,

  resetMemories: () => set({ memoriesByTrip: {}, isUploading: false }),

  fetchTripMemories: async (tripId) => {
    try {
      const res = (await apiClient.get(`/trips/${encodeURIComponent(tripId)}/memories`)) as
        | TripMemory[]
        | { memories?: TripMemory[] };
      const list = Array.isArray(res) ? res : Array.isArray(res?.memories) ? res.memories : [];
      set((s) => ({
        memoriesByTrip: { ...s.memoriesByTrip, [tripId]: list },
      }));
      return list;
    } catch {
      return get().memoriesByTrip[tripId] || [];
    }
  },

  uploadAndAddMemory: async (tripId, { fileData, stopId, dayNumber, locationName, caption }) => {
    set({ isUploading: true });
    try {
      let photoUri = fileData;
      try {
        const upRes = (await apiClient.post('/social/media/upload', {
          fileData,
          folder: 'nomadix/memories',
        })) as { url?: string; mediaUrl?: string };
        photoUri = upRes?.url || upRes?.mediaUrl || fileData;
      } catch {
        // Server addTripMemory also handles base64 upload to R2
      }

      const res = (await apiClient.post(`/trips/${encodeURIComponent(tripId)}/memories`, {
        photoUri,
        fileData,
        stopId,
        dayNumber,
        locationName,
        caption,
        allowAnonymousPoiPhoto: false,
      })) as { memory?: TripMemory } | TripMemory;

      const created: TripMemory = (res as { memory?: TripMemory })?.memory || (res as TripMemory);
      set((s) => ({
        isUploading: false,
        memoriesByTrip: {
          ...s.memoriesByTrip,
          [tripId]: [created, ...(s.memoriesByTrip[tripId] || [])],
        },
      }));
      return created;
    } catch {
      set({ isUploading: false });
      return null;
    }
  },
}));

registerSessionReset(() => useMemoryStore.getState().resetMemories());
