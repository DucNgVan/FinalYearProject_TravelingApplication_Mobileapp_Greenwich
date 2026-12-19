import { create } from 'zustand';
import apiClient from '../api/client';
import { hasValidPrivateSession, registerSessionReset, useAuthStore } from './auth.store';
import { loadOfflineTripsSnapshot, saveOfflineTripsSnapshot } from '../utils/offlineCache';

export interface StopItem {
  id: string;
  name: string;
  title?: string;
  category?: string;
  startTime?: string;
  endTime?: string;
  notes?: string;
  address?: string;
  rating?: number;
  photoUrl?: string;
  bestTimeToVisit?: string;
  bestTimeReason?: string;
  recommendedDurationMinutes?: number;
  completed?: boolean;
  lat?: number;
  lng?: number;
  coordinates?: { lat: number; lng: number };
  location?: {
    name?: string;
    address?: string;
    coordinates?: { lat?: number; lng?: number } | [number, number];
  };
  transitToNext?: {
    distanceKm?: number;
    durationMinutes?: number;
    mode?: string;
    isRushHour?: boolean;
  };
}

export interface TripDay {
  dayNumber: number;
  title?: string;
  date?: string;
  distanceKm?: number;
  startPoint?: { name: string; lat?: number; lng?: number };
  endPoint?: { name: string; lat?: number; lng?: number };
  items: StopItem[];
}

export interface Collaborator {
  userId: string;
  fullName?: string;
  email?: string;
  avatarUrl?: string | null;
  role: 'OWNER' | 'EDITOR' | 'VIEWER';
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED';
  joinSource?: 'OWNER_INVITE' | 'JOIN_REQUEST';
}

export interface PackingItem {
  id: string;
  name: string;
  title?: string;
  category?: string;
  packed: boolean;
  checked?: boolean;
  assignedTo?: string;
  assignee?: string;
  assignees?: string[];
}

export interface TripItinerary {
  id: string;
  title: string;
  destinationCity: string;
  status?: 'ACTIVE' | 'COMPLETED';
  startDate?: string;
  endDate?: string;
  tripPace?: string;
  privacyLevel?: 'PRIVATE' | 'PUBLIC_BLUEPRINT_NO_PHOTOS' | 'PUBLIC_BLUEPRINT_SELECTED_PHOTOS';
  publishedPhotoIds?: string[];
  allowAnonymousPoiGrounding?: boolean;
  includeAnonymizedExpenses?: boolean;
  recapShare?: { token?: string; shareUrl?: string; active?: boolean };
  ownerId?: string;
  inviteCode?: string;
  collaborators?: Collaborator[];
  packingList?: PackingItem[];
  aiAgentMeta?: Record<string, unknown>;
  days: TripDay[];
}

export interface PendingInvite {
  id: string;
  title: string;
  destinationCity: string;
  ownerName?: string;
  role: 'EDITOR' | 'VIEWER';
}

export interface AlternativeSpot {
  id: string;
  name: string;
  category?: string;
  distanceKm?: number;
  coordinates?: { lat: number; lng: number };
  rating?: number;
}

function normalizePackingItem(raw: Record<string, unknown>): PackingItem {
  return {
    id: String(raw.id || raw._id || `pk-${Date.now()}`),
    name: String(raw.name || raw.title || 'Item'),
    title: String(raw.title || raw.name || 'Item'),
    category: String(raw.category || 'Essentials'),
    packed: Boolean(raw.packed ?? raw.checked ?? false),
    checked: Boolean(raw.checked ?? raw.packed ?? false),
    assignedTo: raw.assignedTo ? String(raw.assignedTo) : raw.assignee ? String(raw.assignee) : undefined,
  };
}

function normalizeStopItem(raw: Record<string, unknown>, idx: number): StopItem {
  const loc = raw.location as
    | { name?: string; address?: string; lat?: number; lng?: number; coordinates?: { lat?: number; lng?: number } | [number, number] }
    | undefined;
  const coordsObj = raw.coordinates as { lat?: number; lng?: number } | undefined;

  let lat = Number(raw.lat ?? coordsObj?.lat);
  let lng = Number(raw.lng ?? coordsObj?.lng);
  if ((!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) && loc?.coordinates) {
    if (Array.isArray(loc.coordinates) && loc.coordinates.length >= 2) {
      lng = Number(loc.coordinates[0]);
      lat = Number(loc.coordinates[1]);
    } else if (!Array.isArray(loc.coordinates)) {
      lat = Number(loc.coordinates.lat);
      lng = Number(loc.coordinates.lng);
    }
  }
  if ((!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) && loc) {
    lat = Number(loc.lat);
    lng = Number(loc.lng);
  }
  const hasCoords = Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0);
  const name = String(raw.name || raw.title || `Stop ${idx + 1}`);

  return {
    ...(raw as unknown as StopItem),
    id: String(raw.id || raw._id || `stop-${idx + 1}`),
    name,
    title: String(raw.title || name),
    startTime: raw.startTime ? String(raw.startTime) : raw.time ? String(raw.time) : undefined,
    ...(hasCoords
      ? {
          lat,
          lng,
          coordinates: { lat, lng },
          location: {
            name: loc?.name || name,
            address: loc?.address || (raw.address ? String(raw.address) : ''),
            coordinates: { lat, lng },
          },
        }
      : {}),
  };
}

function normalizeTrip(raw: Record<string, unknown>): TripItinerary {
  const id = String(raw.id || raw._id || `trip-${Date.now()}`);
  const rawDays = Array.isArray(raw.days) ? (raw.days as Record<string, unknown>[]) : [];
  const days: TripDay[] = rawDays.map((d, dIdx) => ({
    ...(d as unknown as TripDay),
    dayNumber: Number(d.dayNumber ?? d.dayIndex ?? dIdx + 1),
    items: Array.isArray(d.items)
      ? (d.items as Record<string, unknown>[]).map((it, idx) => normalizeStopItem(it, idx))
      : [],
  }));
  return {
    ...(raw as unknown as TripItinerary),
    id,
    days,
    collaborators: Array.isArray(raw.collaborators) ? (raw.collaborators as Collaborator[]) : [],
    packingList: Array.isArray(raw.packingList)
      ? (raw.packingList as Record<string, unknown>[]).map(normalizePackingItem)
      : [],
  };
}

interface ItineraryState {
  trips: TripItinerary[];
  pendingInvites: PendingInvite[];
  selectedTrip: TripItinerary | null;
  isLoading: boolean;
  isOfflineSnapshot: boolean;
  error: string | null;
  lastUndoSnapshot: TripItinerary | null;
  fetchTrips: () => Promise<TripItinerary[]>;
  selectTrip: (tripId: string) => Promise<TripItinerary | null>;
  createTrip: (payload: Record<string, unknown>) => Promise<TripItinerary | null>;
  updateTripMeta: (tripId: string, patch: Partial<TripItinerary>) => Promise<TripItinerary | null>;
  deleteTrip: (tripId: string) => Promise<boolean>;
  joinByInviteCode: (
    inviteCode: string
  ) => Promise<{ itinerary: TripItinerary; pendingApproval: boolean; alreadyMember?: boolean } | null>;
  respondToInvite: (
    tripId: string,
    status: 'ACCEPTED' | 'DECLINED',
    targetUserId?: string
  ) => Promise<boolean>;
  inviteCollaborator: (tripId: string, email: string, role: 'EDITOR' | 'VIEWER') => Promise<{ ok: boolean; error?: string }>;
  updateCollaboratorRole: (tripId: string, userId: string, role: 'EDITOR' | 'VIEWER') => Promise<boolean>;
  removeCollaborator: (tripId: string, userId: string) => Promise<boolean>;
  addPackingItem: (
    tripId: string,
    item: { name: string; category?: string; assignees?: string[]; assignee?: string }
  ) => Promise<boolean>;
  togglePackingItem: (tripId: string, itemId: string, packed: boolean) => Promise<boolean>;
  deletePackingItem: (tripId: string, itemId: string) => Promise<boolean>;
  toggleStopCompleted: (tripId: string, dayNumber: number, stopId: string) => Promise<void>;
  fetchDayAlternatives: (tripId: string, dayNumber: number, stopId?: string) => Promise<AlternativeSpot[]>;
  editDayStop: (
    tripId: string,
    dayNumber: number,
    payload: {
      action: 'CROSS_DAY_SWAP' | 'MOVE_AND_DROP' | 'SWAP_NEW' | 'REMOVE' | 'OPTIMIZE_DAY';
      stopId?: string;
      targetStopId?: string;
      replacementSpot?: Record<string, unknown>;
      replacementStop?: Record<string, unknown>;
      targetDayNumber?: number;
      sourceDayNumber?: number;
      sourceStopId?: string;
    }
  ) => Promise<TripItinerary | null>;
  undoLastStopEdit: () => Promise<TripItinerary | null>;
  updatePrivacy: (
    tripId: string,
    payload: {
      privacyLevel: 'PRIVATE' | 'PUBLIC_BLUEPRINT_NO_PHOTOS' | 'PUBLIC_BLUEPRINT_SELECTED_PHOTOS';
      publishedPhotoIds?: string[];
      allowAnonymousPoiGrounding?: boolean;
      includeAnonymizedExpenses?: boolean;
    }
  ) => Promise<TripItinerary | null>;
  generateRecapLink: (
    tripId: string,
    options?: { includePhotos?: boolean; includeBudget?: boolean }
  ) => Promise<{ shareUrl: string; token: string } | null>;
  revokeRecapLink: (tripId: string) => Promise<boolean>;
  resetItineraries: () => void;
}

export const useItineraryStore = create<ItineraryState>((set, get) => ({
  trips: [],
  pendingInvites: [],
  selectedTrip: null,
  isLoading: false,
  isOfflineSnapshot: false,
  error: null,
  lastUndoSnapshot: null,

  resetItineraries: () =>
    set({
      trips: [],
      pendingInvites: [],
      selectedTrip: null,
      isLoading: false,
      isOfflineSnapshot: false,
      error: null,
      lastUndoSnapshot: null,
    }),

  fetchTrips: async () => {
    if (!hasValidPrivateSession()) {
      set({ isLoading: false });
      return get().trips;
    }
    set({ isLoading: true, error: null });
    const uid = useAuthStore.getState().user?.id;
    try {
      const res = (await apiClient.get('/itineraries')) as
        | TripItinerary[]
        | { itineraries?: Record<string, unknown>[]; pendingInvites?: PendingInvite[] };
      const rawList = Array.isArray(res)
        ? (res as unknown as Record<string, unknown>[])
        : Array.isArray(res?.itineraries)
        ? res.itineraries
        : [];
      const normalized = rawList.map(normalizeTrip);

      const pending: PendingInvite[] = [];
      const activeOrHist: TripItinerary[] = [];
      for (const t of normalized) {
        const me = (t.collaborators || []).find((c) => c.userId === uid);
        if (me && me.status === 'PENDING' && t.ownerId !== uid) {
          pending.push({
            id: t.id,
            title: t.title,
            destinationCity: t.destinationCity,
            ownerName:
              (t.collaborators || []).find((c) => c.role === 'OWNER')?.fullName || 'Squad Owner',
            role: me.role === 'VIEWER' ? 'VIEWER' : 'EDITOR',
          });
        } else {
          activeOrHist.push(t);
        }
      }

      if (uid) {
        saveOfflineTripsSnapshot(uid, activeOrHist);
      }

      set((state) => ({
        trips: activeOrHist,
        pendingInvites: pending,
        isLoading: false,
        isOfflineSnapshot: false,
        selectedTrip: state.selectedTrip
          ? activeOrHist.find((x) => x.id === state.selectedTrip?.id) || state.selectedTrip
          : null,
      }));
      return activeOrHist;
    } catch (err: unknown) {
      const snap = uid ? loadOfflineTripsSnapshot<TripItinerary>(uid) : null;
      const cached = snap?.trips || null;
      if (cached && cached.length > 0) {
        set({
          trips: cached,
          isLoading: false,
          isOfflineSnapshot: true,
          error: null,
        });
        return cached;
      }
      set({
        isLoading: false,
        error: (err as Error)?.message || 'Failed to load itineraries',
      });
      return get().trips;
    }
  },

  selectTrip: async (tripId) => {
    const existing = get().trips.find((t) => t.id === tripId);
    if (existing) set({ selectedTrip: existing });
    try {
      const res = (await apiClient.get(`/itineraries/${encodeURIComponent(tripId)}`)) as Record<
        string,
        unknown
      >;
      const normalized = normalizeTrip((res?.itinerary as Record<string, unknown>) || res);
      set((s) => ({
        selectedTrip: normalized,
        trips: s.trips.some((t) => t.id === normalized.id)
          ? s.trips.map((t) => (t.id === normalized.id ? normalized : t))
          : [normalized, ...s.trips],
      }));
      return normalized;
    } catch {
      return existing || get().selectedTrip;
    }
  },

  createTrip: async (payload) => {
    try {
      const res = (await apiClient.post('/itineraries', payload)) as Record<string, unknown>;
      const created = normalizeTrip((res?.itinerary as Record<string, unknown>) || res);
      set((s) => ({
        trips: [created, ...s.trips],
        selectedTrip: created,
      }));
      return created;
    } catch (err: unknown) {
      set({ error: (err as Error)?.message || 'Could not create trip' });
      return null;
    }
  },

  updateTripMeta: async (tripId, patch) => {
    try {
      const res = (await apiClient.patch(`/itineraries/${encodeURIComponent(tripId)}`, patch)) as Record<
        string,
        unknown
      >;
      const updated = normalizeTrip((res?.itinerary as Record<string, unknown>) || { ...get().selectedTrip, ...patch, id: tripId });
      set((s) => ({
        trips: s.trips.map((t) => (t.id === tripId ? { ...t, ...updated } : t)),
        selectedTrip: s.selectedTrip?.id === tripId ? { ...s.selectedTrip, ...updated } : s.selectedTrip,
      }));
      return updated;
    } catch {
      set((s) => ({
        trips: s.trips.map((t) => (t.id === tripId ? { ...t, ...patch } : t)),
        selectedTrip: s.selectedTrip?.id === tripId ? { ...s.selectedTrip, ...patch } : s.selectedTrip,
      }));
      return get().selectedTrip;
    }
  },

  deleteTrip: async (tripId) => {
    try {
      await apiClient.delete(`/itineraries/${encodeURIComponent(tripId)}`);
      set((s) => ({
        trips: s.trips.filter((t) => t.id !== tripId),
        selectedTrip: s.selectedTrip?.id === tripId ? null : s.selectedTrip,
      }));
      return true;
    } catch {
      return false;
    }
  },

  joinByInviteCode: async (inviteCode) => {
    try {
      const res = (await apiClient.post('/itineraries/join', {
        inviteCode: inviteCode.trim(),
      })) as Record<string, unknown>;
      const pendingApproval = Boolean(res?.pendingApproval);
      const alreadyMember = Boolean(res?.alreadyMember);
      const joined = normalizeTrip((res?.itinerary as Record<string, unknown>) || res);
      if (!pendingApproval) {
        set((s) => ({
          trips: s.trips.some((t) => t.id === joined.id)
            ? s.trips.map((t) => (t.id === joined.id ? joined : t))
            : [joined, ...s.trips],
        }));
      }
      return { itinerary: joined, pendingApproval, alreadyMember };
    } catch (err: unknown) {
      set({ error: (err as Error)?.message || 'Invalid invite code' });
      return null;
    }
  },

  respondToInvite: async (tripId, status, targetUserId) => {
    try {
      const uid = targetUserId || useAuthStore.getState().user?.id || 'me';
      const res = (await apiClient.patch(
        `/itineraries/${encodeURIComponent(tripId)}/collaborators/${encodeURIComponent(uid)}/status`,
        { status }
      )) as { collaborators?: Collaborator[] };
      const isOwnerReview = Boolean(targetUserId && targetUserId !== useAuthStore.getState().user?.id);
      if (isOwnerReview) {
        const nextCollabs = Array.isArray(res?.collaborators) ? res.collaborators : null;
        set((s) => ({
          trips: s.trips.map((t) =>
            t.id === tripId
              ? {
                  ...t,
                  collaborators:
                    nextCollabs ||
                    (t.collaborators || []).map((c) =>
                      c.userId === uid ? { ...c, status } : c
                    ),
                }
              : t
          ),
          selectedTrip:
            s.selectedTrip?.id === tripId
              ? {
                  ...s.selectedTrip,
                  collaborators:
                    nextCollabs ||
                    (s.selectedTrip.collaborators || []).map((c) =>
                      c.userId === uid ? { ...c, status } : c
                    ),
                }
              : s.selectedTrip,
        }));
      } else {
        set((s) => ({
          pendingInvites: s.pendingInvites.filter((p) => p.id !== tripId),
        }));
        if (status === 'ACCEPTED') {
          await get().fetchTrips();
        }
      }
      return true;
    } catch {
      return false;
    }
  },

  inviteCollaborator: async (tripId, email, role) => {
    try {
      const res = (await apiClient.post(`/itineraries/${encodeURIComponent(tripId)}/collaborators`, {
        email: email.trim(),
        role,
      })) as { collaborators?: Collaborator[] };
      if (Array.isArray(res?.collaborators)) {
        set((s) => ({
          trips: s.trips.map((t) =>
            t.id === tripId ? { ...t, collaborators: res.collaborators } : t
          ),
          selectedTrip:
            s.selectedTrip?.id === tripId
              ? { ...s.selectedTrip, collaborators: res.collaborators }
              : s.selectedTrip,
        }));
      }
      return { ok: true };
    } catch (err: unknown) {
      return { ok: false, error: (err as Error)?.message || 'Could not invite member' };
    }
  },

  updateCollaboratorRole: async (tripId, userId, role) => {
    try {
      const res = (await apiClient.patch(
        `/itineraries/${encodeURIComponent(tripId)}/collaborators/${encodeURIComponent(userId)}/role`,
        { role }
      )) as { collaborators?: Collaborator[] };
      const apply = (list?: Collaborator[]) =>
        Array.isArray(res?.collaborators)
          ? res.collaborators
          : (list || []).map((c) => (c.userId === userId ? { ...c, role } : c));
      set((s) => ({
        trips: s.trips.map((t) => (t.id === tripId ? { ...t, collaborators: apply(t.collaborators) } : t)),
        selectedTrip:
          s.selectedTrip?.id === tripId
            ? { ...s.selectedTrip, collaborators: apply(s.selectedTrip.collaborators) }
            : s.selectedTrip,
      }));
      return true;
    } catch {
      return false;
    }
  },

  removeCollaborator: async (tripId, userId) => {
    try {
      await apiClient.delete(
        `/itineraries/${encodeURIComponent(tripId)}/collaborators/${encodeURIComponent(userId)}`
      );
      set((s) => ({
        trips: s.trips.map((t) =>
          t.id === tripId
            ? { ...t, collaborators: (t.collaborators || []).filter((c) => c.userId !== userId) }
            : t
        ),
        selectedTrip:
          s.selectedTrip?.id === tripId
            ? {
                ...s.selectedTrip,
                collaborators: (s.selectedTrip.collaborators || []).filter(
                  (c) => c.userId !== userId
                ),
              }
            : s.selectedTrip,
      }));
      return true;
    } catch {
      return false;
    }
  },

  addPackingItem: async (tripId, item) => {
    try {
      const assignees =
        Array.isArray(item.assignees) && item.assignees.length > 0
          ? item.assignees
          : item.assignee
          ? [item.assignee]
          : ['All Squad'];
      const res = (await apiClient.post(
        `/itineraries/${encodeURIComponent(tripId)}/packing-list`,
        {
          title: item.name,
          name: item.name,
          category: item.category,
          assignees,
          assignee: assignees.join(', '),
        }
      )) as Record<string, unknown>;
      const rawList = Array.isArray(res?.packingList)
        ? (res.packingList as Record<string, unknown>[]).map(normalizePackingItem)
        : null;
      const singleCreated =
        !rawList && res && (res.id || res._id || res.title || res.name)
          ? normalizePackingItem(res)
          : null;

      set((s) => {
        if (s.selectedTrip?.id !== tripId) return s;
        const nextList = rawList
          ? rawList
          : singleCreated
          ? [...(s.selectedTrip.packingList || []), singleCreated]
          : s.selectedTrip.packingList || [];
        return {
          selectedTrip: { ...s.selectedTrip, packingList: nextList },
        };
      });
      return true;
    } catch {
      return false;
    }
  },

  togglePackingItem: async (tripId, itemId, packed) => {
    try {
      await apiClient.patch(
        `/itineraries/${encodeURIComponent(tripId)}/packing-list/${encodeURIComponent(itemId)}/toggle`,
        { checked: packed }
      );
      set((s) => ({
        selectedTrip:
          s.selectedTrip?.id === tripId
            ? {
                ...s.selectedTrip,
                packingList: (s.selectedTrip.packingList || []).map((p) =>
                  p.id === itemId ? { ...p, packed, checked: packed } : p
                ),
              }
            : s.selectedTrip,
      }));
      return true;
    } catch {
      return false;
    }
  },

  deletePackingItem: async (tripId, itemId) => {
    try {
      await apiClient.delete(
        `/itineraries/${encodeURIComponent(tripId)}/packing-list/${encodeURIComponent(itemId)}`
      );
      set((s) => ({
        selectedTrip:
          s.selectedTrip?.id === tripId
            ? {
                ...s.selectedTrip,
                packingList: (s.selectedTrip.packingList || []).filter((p) => p.id !== itemId),
              }
            : s.selectedTrip,
      }));
      return true;
    } catch {
      return false;
    }
  },

  toggleStopCompleted: async (tripId, dayNumber, stopId) => {
    const trip = get().selectedTrip;
    if (!trip || trip.id !== tripId) return;
    const updatedDays = trip.days.map((d) =>
      d.dayNumber !== dayNumber
        ? d
        : {
            ...d,
            items: d.items.map((it) => (it.id === stopId ? { ...it, completed: !it.completed } : it)),
          }
    );
    const total = updatedDays.reduce((acc, d) => acc + d.items.length, 0);
    const done = updatedDays.reduce(
      (acc, d) => acc + d.items.filter((i) => i.completed).length,
      0
    );
    const allDone = total > 0 && done === total;
    const nextTrip: TripItinerary = {
      ...trip,
      days: updatedDays,
      status: allDone ? 'COMPLETED' : trip.status,
    };
    set((s) => ({
      selectedTrip: nextTrip,
      trips: s.trips.map((t) => (t.id === tripId ? nextTrip : t)),
    }));
    try {
      await apiClient.patch(`/itineraries/${encodeURIComponent(tripId)}`, {
        days: updatedDays,
        ...(allDone ? { status: 'COMPLETED', progressPercentage: 100 } : {}),
      });
    } catch {
      // keep optimistic
    }
  },

  fetchDayAlternatives: async (tripId, dayNumber, stopId) => {
    try {
      const res = (await apiClient.get(
        `/itineraries/${encodeURIComponent(tripId)}/days/${dayNumber}/alternatives`,
        { params: stopId ? { stopId } : {} }
      )) as
        | {
            nearbyAlternatives?: (AlternativeSpot & { detourKm?: number })[];
            alternatives?: (AlternativeSpot & { detourKm?: number })[];
          }
        | (AlternativeSpot & { detourKm?: number })[];
      const rawList = Array.isArray(res)
        ? res
        : Array.isArray(res?.nearbyAlternatives)
        ? res.nearbyAlternatives
        : Array.isArray(res?.alternatives)
        ? res.alternatives
        : [];
      return rawList.map((a) => ({
        ...a,
        distanceKm: a.distanceKm ?? a.detourKm,
      }));
    } catch {
      return [];
    }
  },

  editDayStop: async (tripId, dayNumber, payload) => {
    const prev = get().selectedTrip ? structuredClone(get().selectedTrip) : null;
    const body = {
      action: payload.action,
      targetStopId: payload.targetStopId || payload.stopId || '',
      sourceDayNumber: payload.sourceDayNumber ?? payload.targetDayNumber ?? null,
      sourceStopId: payload.sourceStopId || '',
      replacementStop: payload.replacementStop || payload.replacementSpot || null,
    };
    try {
      const res = (await apiClient.patch(
        `/itineraries/${encodeURIComponent(tripId)}/days/${dayNumber}/edit`,
        body
      )) as Record<string, unknown>;
      const updated = normalizeTrip((res?.itinerary as Record<string, unknown>) || res);
      set((s) => ({
        lastUndoSnapshot: prev,
        selectedTrip: updated,
        trips: s.trips.map((t) => (t.id === tripId ? updated : t)),
      }));
      return updated;
    } catch {
      set({ lastUndoSnapshot: prev });
      return prev;
    }
  },

  undoLastStopEdit: async () => {
    const snap = get().lastUndoSnapshot;
    if (!snap) return null;
    set((s) => ({
      selectedTrip: snap,
      trips: s.trips.map((t) => (t.id === snap.id ? snap : t)),
      lastUndoSnapshot: null,
    }));
    try {
      await apiClient.patch(`/itineraries/${encodeURIComponent(snap.id)}`, { days: snap.days });
    } catch {
      // non-fatal
    }
    return snap;
  },

  updatePrivacy: async (tripId, payload) => {
    try {
      const res = (await apiClient.patch(
        `/itineraries/${encodeURIComponent(tripId)}/privacy`,
        payload
      )) as Record<string, unknown>;
      const updated = normalizeTrip(
        (res?.itinerary as Record<string, unknown>) || { ...get().selectedTrip, ...payload, id: tripId }
      );
      set((s) => ({
        selectedTrip: updated,
        trips: s.trips.map((t) => (t.id === tripId ? updated : t)),
      }));
      return updated;
    } catch {
      set((s) => ({
        selectedTrip: s.selectedTrip ? { ...s.selectedTrip, ...payload } : null,
      }));
      return get().selectedTrip;
    }
  },

  generateRecapLink: async (tripId, options = { includePhotos: false, includeBudget: false }) => {
    try {
      const res = (await apiClient.post(
        `/trips/${encodeURIComponent(tripId)}/recap-link`,
        options
      )) as { shareUrl?: string; shareToken?: string; token?: string };
      const token = res?.shareToken || res?.token || Math.random().toString(36).slice(2, 10);
      const shareUrl = res?.shareUrl || `${window.location.origin}/recap/${token}`;
      set((s) => ({
        selectedTrip:
          s.selectedTrip?.id === tripId
            ? { ...s.selectedTrip, recapShare: { token, shareUrl, active: true } }
            : s.selectedTrip,
      }));
      return { shareUrl, token };
    } catch {
      return null;
    }
  },

  revokeRecapLink: async (tripId) => {
    try {
      await apiClient.delete(`/trips/${encodeURIComponent(tripId)}/recap-link`);
      set((s) => ({
        selectedTrip:
          s.selectedTrip?.id === tripId
            ? { ...s.selectedTrip, recapShare: { active: false } }
            : s.selectedTrip,
      }));
      return true;
    } catch {
      return false;
    }
  },
}));

registerSessionReset(() => useItineraryStore.getState().resetItineraries());
