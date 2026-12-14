import { create } from 'zustand';
import apiClient from '../api/client';
import { registerSessionReset } from './auth.store';
import { TripDay } from './itinerary.store';

export interface DiscoveredSpot {
  id: string;
  name: string;
  category?: string;
  rating?: number;
  address?: string;
  coordinates?: { lat: number; lng: number };
}

interface PlacesState {
  spots: DiscoveredSpot[];
  isLoadingSpots: boolean;
  isPlanningAi: boolean;
  activePlanningCity: string;
  error: string | null;
  searchCitySpots: (city: string) => Promise<DiscoveredSpot[]>;
  generateMultiAgentPlan: (payload: {
    city: string;
    days: number;
    tripPace?: string;
    travelersCount?: number;
    startDate?: string;
    stayInfo?: { name: string; address?: string } | null;
    selectedSpots?: DiscoveredSpot[];
    anchorPoints?: string[];
  }) => Promise<{ days: TripDay[]; source?: string; aiAgentMeta?: Record<string, unknown> } | null>;
  resetPlaces: () => void;
}

export const usePlacesStore = create<PlacesState>((set) => ({
  spots: [],
  isLoadingSpots: false,
  isPlanningAi: false,
  activePlanningCity: '',
  error: null,

  resetPlaces: () =>
    set({
      spots: [],
      isLoadingSpots: false,
      isPlanningAi: false,
      activePlanningCity: '',
      error: null,
    }),

  searchCitySpots: async (city) => {
    set({ isLoadingSpots: true, error: null });
    try {
      const res = (await apiClient.get('/places/search', {
        params: { city: city.trim() },
      })) as { places?: DiscoveredSpot[] } | DiscoveredSpot[];
      const list = Array.isArray(res) ? res : Array.isArray(res?.places) ? res.places : [];
      set({ spots: list, isLoadingSpots: false });
      return list;
    } catch (err: unknown) {
      set({ isLoadingSpots: false, error: (err as Error)?.message || 'Failed to search places' });
      return [];
    }
  },

  generateMultiAgentPlan: async (payload) => {
    set({ isPlanningAi: true, activePlanningCity: payload.city, error: null });
    try {
      const res = (await apiClient.post('/places/multi-agent-plan', payload, {
        timeout: 55000,
      })) as { days?: TripDay[]; source?: string; aiAgentMeta?: Record<string, unknown> };
      set({ isPlanningAi: false, activePlanningCity: '' });
      return {
        days: Array.isArray(res?.days) ? res.days : [],
        source: res?.source || 'MULTI_AGENT_AI',
        aiAgentMeta: res?.aiAgentMeta || {},
      };
    } catch (err: unknown) {
      set({
        isPlanningAi: false,
        activePlanningCity: '',
        error: (err as Error)?.message || 'AI planner timed out',
      });
      return null;
    }
  },
}));

registerSessionReset(() => usePlacesStore.getState().resetPlaces());
