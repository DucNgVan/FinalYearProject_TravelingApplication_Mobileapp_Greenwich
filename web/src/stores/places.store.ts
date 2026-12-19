import { create } from 'zustand';
import apiClient from '../api/client';
import { registerSessionReset } from './auth.store';
import { TripDay } from './itinerary.store';

export interface GlobalCity {
  id: string;
  name: string;
  country: string;
  region?: string;
  countryCode: string;
  code?: string;
  flag: string;
  lat: number;
  lng: number;
  spotsCount?: number;
  source?: string;
}

export interface DiscoveredSpot {
  id: string;
  name: string;
  category?: string;
  rating?: number;
  address?: string;
  lat?: number;
  lng?: number;
  image?: string | null;
  coordinates?: { lat: number; lng: number };
}

export interface AnchorPointInput {
  title: string;
  dayNumber: number;
  time: string;
  durationMinutes?: number;
  lat?: number;
  lng?: number;
}

function normalizeSpot(raw: Record<string, unknown>, idx: number): DiscoveredSpot {
  const lat = Number(raw.lat ?? (raw.coordinates as { lat?: number } | undefined)?.lat);
  const lng = Number(raw.lng ?? (raw.coordinates as { lng?: number } | undefined)?.lng);
  const hasCoords = Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0);
  return {
    id: String(raw.id || `spot-${idx + 1}`),
    name: String(raw.name || raw.title || 'Travel Stop'),
    category: raw.category ? String(raw.category) : 'Attraction',
    rating: Number(raw.rating || 4.6),
    address: raw.address ? String(raw.address) : undefined,
    image: raw.image ? String(raw.image) : null,
    ...(hasCoords ? { lat, lng, coordinates: { lat, lng } } : {}),
  };
}

interface PlacesState {
  cities: GlobalCity[];
  spots: DiscoveredSpot[];
  isSearchingCities: boolean;
  isLoadingSpots: boolean;
  isPlanningAi: boolean;
  activePlanningCity: string;
  error: string | null;
  searchGlobalCities: (query: string, limit?: number) => Promise<GlobalCity[]>;
  searchCitySpots: (city: string) => Promise<DiscoveredSpot[]>;
  generateMultiAgentPlan: (payload: {
    city: string;
    daysCount: number;
    days?: number;
    budgetPerPerson?: number;
    travelMode?: 'solo' | 'group';
    tripPace?: string;
    travelersCount?: number;
    vibes?: string[];
    startDate?: string;
    stayInfo?: { name: string; address?: string; lat?: number; lng?: number } | null;
    selectedSpots?: DiscoveredSpot[];
    anchorPoints?: AnchorPointInput[];
    cityCoords?: { lat: number; lng: number } | null;
    preferencesNote?: string;
  }) => Promise<{ days: TripDay[]; source?: string; aiAgentMeta?: Record<string, unknown>; tripTitle?: string } | null>;
  resetPlaces: () => void;
}

export const usePlacesStore = create<PlacesState>((set) => ({
  cities: [],
  spots: [],
  isSearchingCities: false,
  isLoadingSpots: false,
  isPlanningAi: false,
  activePlanningCity: '',
  error: null,

  resetPlaces: () =>
    set({
      cities: [],
      spots: [],
      isSearchingCities: false,
      isLoadingSpots: false,
      isPlanningAi: false,
      activePlanningCity: '',
      error: null,
    }),

  searchGlobalCities: async (query, limit = 12) => {
    set({ isSearchingCities: true });
    try {
      const res = (await apiClient.get('/places/cities', {
        params: { q: String(query || '').trim(), limit },
      })) as GlobalCity[] | { data?: GlobalCity[]; cities?: GlobalCity[] };
      const list = Array.isArray(res)
        ? res
        : Array.isArray(res?.cities)
        ? res.cities
        : Array.isArray(res?.data)
        ? res.data
        : [];
      set({ cities: list, isSearchingCities: false });
      return list;
    } catch {
      set({ isSearchingCities: false });
      return [];
    }
  },

  searchCitySpots: async (city) => {
    set({ isLoadingSpots: true, error: null });
    try {
      const res = (await apiClient.get('/places/search', {
        params: { city: city.trim() },
      })) as { places?: Record<string, unknown>[] } | Record<string, unknown>[];
      const rawList = Array.isArray(res) ? res : Array.isArray(res?.places) ? res.places : [];
      const list = rawList.map(normalizeSpot);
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
      const canonicalPayload = {
        city: payload.city,
        daysCount: Number(payload.daysCount ?? payload.days ?? 3),
        budgetPerPerson: Number(payload.budgetPerPerson ?? 3000000),
        travelMode: payload.travelMode || ((payload.travelersCount || 1) > 1 ? 'group' : 'solo'),
        travelersCount: Number(payload.travelersCount || 1),
        tripPace: payload.tripPace || 'BALANCED',
        vibes: Array.isArray(payload.vibes) && payload.vibes.length > 0 ? payload.vibes : ['Sights', 'Food'],
        ...(payload.startDate ? { startDate: payload.startDate } : {}),
        stayInfo: payload.stayInfo || null,
        selectedSpots: (payload.selectedSpots || []).map((s) => ({
          id: s.id,
          name: s.name,
          category: s.category || 'Sights',
          lat: s.lat ?? s.coordinates?.lat,
          lng: s.lng ?? s.coordinates?.lng,
          address: s.address || payload.city,
          rating: s.rating || 4.6,
          image: s.image || null,
        })),
        anchorPoints: Array.isArray(payload.anchorPoints) ? payload.anchorPoints : [],
        ...(payload.cityCoords ? { cityCoords: payload.cityCoords } : {}),
        ...(payload.preferencesNote ? { preferencesNote: payload.preferencesNote } : {}),
      };

      const res = (await apiClient.post('/places/multi-agent-plan', canonicalPayload, {
        timeout: 55000,
      })) as {
        days?: TripDay[];
        source?: string;
        tripTitle?: string;
        aiAgentMeta?: Record<string, unknown>;
        data?: { days?: TripDay[]; source?: string; tripTitle?: string; aiAgentMeta?: Record<string, unknown> };
      };
      const unwrapped = res?.days ? res : res?.data || res;
      set({ isPlanningAi: false, activePlanningCity: '' });
      return {
        days: Array.isArray(unwrapped?.days) ? unwrapped.days : [],
        source: unwrapped?.source || 'MULTI_AGENT_AI',
        tripTitle: unwrapped?.tripTitle,
        aiAgentMeta: unwrapped?.aiAgentMeta || { source: unwrapped?.source || 'MULTI_AGENT_AI' },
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
