import { create } from 'zustand';
import apiClient from '../api/client';
import {
  saveOfflineTripsSnapshot,
  loadOfflineTripsSnapshot,
} from '../utils/offlineCache.util';

function getCurrentAuthUserId() {
  try {
    const { useAuthStore } = require('./auth.store');
    return useAuthStore.getState?.()?.user?.id || null;
  } catch {
    return null;
  }
}

export const useItineraryStore = create((set, get) => ({
  trips: [],
  currentTrip: null,
  isLoading: false,
  error: null,
  isOfflineSnapshot: false,
  lastSyncedAt: null,

  fetchTrips: async () => {
    set({ isLoading: true, error: null });
    const userId = getCurrentAuthUserId();
    try {
      const data = await apiClient.get('/itineraries');
      const rawList = Array.isArray(data) ? data : (data?.itineraries || []);
      const tripsList = rawList.map((t) => ({
        ...t,
        id: t.id || (t._id ? String(t._id) : undefined),
      }));
      const syncedAt = new Date().toISOString();
      if (userId) {
        await saveOfflineTripsSnapshot(userId, tripsList);
      }
      set((state) => {
        // Keep only unsaved local-only fallback trips so server deletions/declines sync cleanly
        const existingLocalTrips = (state.trips || []).filter((localT) => {
          const localId = String(localT.id || localT._id || '');
          return localId.startsWith('trip-') && !tripsList.some((r) => String(r.id || r._id) === localId);
        });
        const combined = [...tripsList, ...existingLocalTrips];
        const activeId = state.currentTrip ? String(state.currentTrip.id || state.currentTrip._id) : null;
        const refreshedCurrent = activeId
          ? combined.find((t) => String(t.id || t._id) === activeId) || state.currentTrip
          : null;
        return {
          trips: combined,
          currentTrip: refreshedCurrent,
          isLoading: false,
          isOfflineSnapshot: false,
          lastSyncedAt: syncedAt,
        };
      });
      return tripsList;
    } catch (err) {
      if (userId) {
        const cached = await loadOfflineTripsSnapshot(userId);
        if (cached && Array.isArray(cached.trips) && cached.trips.length > 0) {
          set((state) => {
            const activeId = state.currentTrip ? String(state.currentTrip.id || state.currentTrip._id) : null;
            const cachedCurrent = activeId
              ? cached.trips.find((t) => String(t.id || t._id) === activeId) || state.currentTrip
              : state.currentTrip;
            return {
              trips: cached.trips,
              currentTrip: cachedCurrent,
              isLoading: false,
              error: err.message || 'Offline mode: showing cached itineraries',
              isOfflineSnapshot: true,
              lastSyncedAt: cached.savedAt || state.lastSyncedAt,
            };
          });
          return cached.trips;
        }
      }
      set({ error: err.message || 'Failed to load trips', isLoading: false });
      return get().trips || [];
    }
  },

  fetchTripDetails: async (tripId) => {
    set({ isLoading: true, error: null });
    try {
      const res = await apiClient.get(`/itineraries/${tripId}`);
      const raw = res?.itinerary || res;
      const trip = raw ? { ...raw, id: raw.id || (raw._id ? String(raw._id) : tripId) } : raw;
      set((state) => ({
        currentTrip: trip,
        trips: trip
          ? (state.trips || []).map((t) => (String(t.id || t._id) === String(trip.id) ? trip : t))
          : state.trips,
        isLoading: false,
      }));
      return trip;
    } catch (err) {
      set({ error: err.message || 'Failed to load itinerary details', isLoading: false });
      return get().currentTrip || null;
    }
  },

  createTrip: async (payload) => {
    set({ isLoading: true, error: null });
    const localFallbackTrip = {
      id: payload.id || `trip-${Date.now()}`,
      ...payload,
      createdAt: new Date().toISOString(),
    };
    try {
      const res = await apiClient.post('/itineraries', payload);
      const createdTrip = res?.itinerary || res || localFallbackTrip;
      set((state) => ({
        trips: [createdTrip, ...(state.trips || []).filter((t) => (t.id || t._id) !== (createdTrip.id || createdTrip._id))],
        currentTrip: createdTrip,
        isLoading: false,
      }));
      return createdTrip;
    } catch (err) {
      // Offline/Guest fallback: keep trip active in local state!
      set((state) => ({
        trips: [localFallbackTrip, ...(state.trips || []).filter((t) => (t.id || t._id) !== localFallbackTrip.id)],
        currentTrip: localFallbackTrip,
        isLoading: false,
      }));
      return localFallbackTrip;
    }
  },

  addStop: async (tripId, stopPayload = {}) => {
    set({ isLoading: true, error: null });
    try {
      const dayNumber = Math.max(1, Number(stopPayload.dayNumber ?? stopPayload.dayIndex ?? 1) || 1);
      const stopTitle = String(stopPayload.title || stopPayload.name || 'New Stop').trim();
      const currentTripState = get().currentTrip;
      const fallbackCity =
        stopPayload.address ||
        currentTripState?.destinationCity ||
        currentTripState?.destination ||
        'Vietnam';
      const lat = Number(stopPayload.lat ?? stopPayload.location?.coordinates?.lat ?? 16.0678);
      const lng = Number(stopPayload.lng ?? stopPayload.location?.coordinates?.lng ?? 108.2208);

      const requestDto = {
        title: stopTitle,
        activityType: stopPayload.activityType || 'ATTRACTION',
        startTime: stopPayload.startTime || stopPayload.arrivalTime || '09:00',
        ...(stopPayload.endTime ? { endTime: stopPayload.endTime } : {}),
        ...(stopPayload.notes ? { notes: stopPayload.notes } : {}),
        location: stopPayload.location || {
          name: stopTitle,
          address: fallbackCity,
          coordinates: {
            lat: Number.isFinite(lat) ? lat : 16.0678,
            lng: Number.isFinite(lng) ? lng : 108.2208,
          },
        },
      };

      const res = await apiClient.post(
        `/itineraries/${encodeURIComponent(tripId)}/days/${dayNumber}/items`,
        requestDto
      );
      const updatedItinerary = res?.itinerary || res?.data?.itinerary || null;

      if (updatedItinerary && Array.isArray(updatedItinerary.days)) {
        const normalized = {
          ...updatedItinerary,
          id: updatedItinerary.id || (updatedItinerary._id ? String(updatedItinerary._id) : tripId),
        };
        set((state) => ({
          currentTrip:
            state.currentTrip && String(state.currentTrip.id || state.currentTrip._id) === String(tripId)
              ? normalized
              : state.currentTrip,
          trips: (state.trips || []).map((t) =>
            String(t.id || t._id) === String(tripId) ? normalized : t
          ),
          isLoading: false,
        }));
        return normalized;
      }

      const addedItem = {
        ...(res || {}),
        name: res?.name || res?.title || stopTitle,
        title: res?.title || res?.name || stopTitle,
        arrivalTime: res?.arrivalTime || res?.startTime || requestDto.startTime,
        durationMinutes: res?.durationMinutes || stopPayload.durationMinutes || 60,
      };
      set((state) => {
        if (!state.currentTrip) return { isLoading: false };
        const updatedDays = (state.currentTrip.days || []).map((day, idx) => {
          const dNum = Number(day.dayNumber ?? day.dayIndex ?? idx + 1);
          if (dNum === dayNumber) {
            return {
              ...day,
              items: [...(day.items || []), addedItem],
            };
          }
          return day;
        });
        const nextTrip = { ...state.currentTrip, days: updatedDays };
        return {
          currentTrip: nextTrip,
          trips: (state.trips || []).map((t) =>
            String(t.id || t._id) === String(tripId) ? nextTrip : t
          ),
          isLoading: false,
        };
      });
      return addedItem;
    } catch (err) {
      set({ error: err.message || 'Failed to add stop', isLoading: false });
      throw err;
    }
  },

  inviteCompanion: async (tripId, { email, userId, role }) => {
    set({ isLoading: true, error: null });
    try {
      const payload = {
        ...(email ? { email } : {}),
        ...(userId ? { userId } : {}),
        role,
      };
      const res = await apiClient.post(`/itineraries/${tripId}/collaborators`, payload);
      const returnedList = Array.isArray(res?.collaborators)
        ? res.collaborators
        : Array.isArray(res?.data?.collaborators)
        ? res.data.collaborators
        : null;
      const returnedItinerary = res?.itinerary || res?.data?.itinerary || null;

      set((state) => {
        const applyUpdate = (tripObj) => {
          if (!tripObj) return tripObj;
          if (returnedItinerary && (returnedItinerary.id || returnedItinerary._id)) {
            return {
              ...tripObj,
              ...returnedItinerary,
              id: returnedItinerary.id || String(returnedItinerary._id) || tripObj.id,
              collaborators: returnedList || returnedItinerary.collaborators || tripObj.collaborators || [],
            };
          }
          const nextCollaborators = returnedList
            ? returnedList
            : [...(tripObj.collaborators || []), res];
          return {
            ...tripObj,
            collaborators: nextCollaborators,
          };
        };

        const nextCurrent =
          state.currentTrip && String(state.currentTrip.id || state.currentTrip._id) === String(tripId)
            ? applyUpdate(state.currentTrip)
            : state.currentTrip;

        const nextTrips = (state.trips || []).map((t) =>
          String(t.id || t._id) === String(tripId) ? applyUpdate(t) : t
        );

        return {
          currentTrip: nextCurrent,
          trips: nextTrips,
          isLoading: false,
        };
      });
      return returnedList || res;
    } catch (err) {
      const message =
        err?.response?.data?.error?.message ||
        err?.message ||
        'Failed to invite companion';
      set({ error: message, isLoading: false });
      throw new Error(message);
    }
  },

  searchInvitableUsers: async (query = '') => {
    try {
      const res = await apiClient.get('/itineraries/users/search', {
        params: { q: String(query || '').trim() },
      });
      const users = res?.users || res?.data?.users || (Array.isArray(res) ? res : []);
      return Array.isArray(users) ? users : [];
    } catch (_) {
      return [];
    }
  },

  respondToInvite: async (tripId, userId, status, { isOwnerAction = false } = {}) => {
    set({ isLoading: true, error: null });
    try {
      const res = await apiClient.patch(
        `/itineraries/${encodeURIComponent(tripId)}/collaborators/${encodeURIComponent(userId)}/status`,
        { status }
      );
      const returnedCollabs = res?.collaborators || res?.data?.collaborators || null;
      const returnedTrip = res?.itinerary || res?.data?.itinerary || null;

      set((state) => {
        if (status === 'DECLINED' && !isOwnerAction) {
          return {
            trips: (state.trips || []).filter((t) => String(t.id || t._id) !== String(tripId)),
            currentTrip:
              state.currentTrip && String(state.currentTrip.id || state.currentTrip._id) === String(tripId)
                ? null
                : state.currentTrip,
            isLoading: false,
          };
        }

        const mergeTrip = (t) => {
          if (returnedTrip) {
            return {
              ...t,
              ...returnedTrip,
              id: returnedTrip.id || String(returnedTrip._id || tripId),
              collaborators: returnedCollabs || returnedTrip.collaborators || t.collaborators,
            };
          }
          return {
            ...t,
            collaborators: returnedCollabs || (t.collaborators || []).map((c) =>
              String(c.userId) === String(userId) ? { ...c, status } : c
            ),
          };
        };

        return {
          trips: (state.trips || []).map((t) =>
            String(t.id || t._id) === String(tripId) ? mergeTrip(t) : t
          ),
          currentTrip:
            state.currentTrip && String(state.currentTrip.id || state.currentTrip._id) === String(tripId)
              ? mergeTrip(state.currentTrip)
              : state.currentTrip,
          isLoading: false,
        };
      });
      return res;
    } catch (err) {
      const message =
        err?.response?.data?.error?.message ||
        err?.message ||
        'Failed to respond to invitation';
      set({ error: message, isLoading: false });
      throw new Error(message);
    }
  },

  joinTripByCode: async (inviteCode) => {
    set({ isLoading: true, error: null });
    try {
      const res = await apiClient.post('/itineraries/join', { inviteCode: String(inviteCode || '').trim() });
      const pendingApproval = Boolean(res?.pendingApproval ?? res?.data?.pendingApproval);
      const rawTrip = res?.itinerary || res?.data?.itinerary || res;
      const joinedTrip = rawTrip
        ? {
            ...rawTrip,
            id: rawTrip.id || (rawTrip._id ? String(rawTrip._id) : undefined),
            pendingApproval,
          }
        : null;
      if (joinedTrip && joinedTrip.id && !pendingApproval) {
        set((state) => ({
          trips: [
            joinedTrip,
            ...(state.trips || []).filter((t) => String(t.id || t._id) !== String(joinedTrip.id)),
          ],
          currentTrip: joinedTrip,
          isLoading: false,
        }));
      } else {
        set({ isLoading: false });
      }
      return joinedTrip;
    } catch (err) {
      const message =
        err?.response?.data?.error?.message ||
        err?.message ||
        'Invalid or expired invite code';
      set({ error: message, isLoading: false });
      throw new Error(message);
    }
  },

  updateCollaboratorRole: async (tripId, memberUserId, role) => {
    set({ isLoading: true, error: null });
    try {
      const res = await apiClient.patch(
        `/itineraries/${encodeURIComponent(tripId)}/collaborators/${encodeURIComponent(memberUserId)}/role`,
        { role }
      );
      const returnedCollabs = res?.collaborators || res?.data?.collaborators || null;
      const returnedTrip = res?.itinerary || res?.data?.itinerary || null;

      set((state) => {
        const mergeTrip = (t) => ({
          ...t,
          ...(returnedTrip || {}),
          id: t.id || String(t._id || tripId),
          collaborators: returnedCollabs || returnedTrip?.collaborators || (t.collaborators || []).map((c) =>
            String(c.userId) === String(memberUserId) ? { ...c, role } : c
          ),
        });
        return {
          trips: (state.trips || []).map((t) =>
            String(t.id || t._id) === String(tripId) ? mergeTrip(t) : t
          ),
          currentTrip:
            state.currentTrip && String(state.currentTrip.id || state.currentTrip._id) === String(tripId)
              ? mergeTrip(state.currentTrip)
              : state.currentTrip,
          isLoading: false,
        };
      });
      return res;
    } catch (err) {
      const message =
        err?.response?.data?.error?.message ||
        err?.message ||
        'Failed to update member role';
      set({ error: message, isLoading: false });
      throw new Error(message);
    }
  },

  removeCollaborator: async (tripId, memberUserId, { isSelf = false } = {}) => {
    set({ isLoading: true, error: null });
    try {
      const res = await apiClient.delete(
        `/itineraries/${encodeURIComponent(tripId)}/collaborators/${encodeURIComponent(memberUserId)}`
      );
      const returnedCollabs = res?.collaborators || res?.data?.collaborators || null;
      const returnedTrip = res?.itinerary || res?.data?.itinerary || null;

      set((state) => {
        if (isSelf) {
          return {
            trips: (state.trips || []).filter((t) => String(t.id || t._id) !== String(tripId)),
            currentTrip:
              state.currentTrip && String(state.currentTrip.id || state.currentTrip._id) === String(tripId)
                ? null
                : state.currentTrip,
            isLoading: false,
          };
        }
        const mergeTrip = (t) => ({
          ...t,
          ...(returnedTrip || {}),
          id: t.id || String(t._id || tripId),
          collaborators: returnedCollabs || returnedTrip?.collaborators || (t.collaborators || []).filter(
            (c) => String(c.userId) !== String(memberUserId)
          ),
        });
        return {
          trips: (state.trips || []).map((t) =>
            String(t.id || t._id) === String(tripId) ? mergeTrip(t) : t
          ),
          currentTrip:
            state.currentTrip && String(state.currentTrip.id || state.currentTrip._id) === String(tripId)
              ? mergeTrip(state.currentTrip)
              : state.currentTrip,
          isLoading: false,
        };
      });
      return res;
    } catch (err) {
      const message =
        err?.response?.data?.error?.message ||
        err?.message ||
        'Failed to remove member';
      set({ error: message, isLoading: false });
      throw new Error(message);
    }
  },

  applyAiPlan: (tripId, aiPlanDays) => {
    set((state) => {
      if (!state.currentTrip) return state;

      let newDays = [];
      if (aiPlanDays && typeof aiPlanDays === 'object') {
        const keys = Object.keys(aiPlanDays);
        newDays = keys.map((key) => {
          const dayIndex = parseInt(key, 10);
          const rawStops = aiPlanDays[key] || [];
          const items = rawStops.map((stop, sIdx) => ({
            id: stop.id || `stop-${dayIndex}-${sIdx + 1}`,
            name: stop.name,
            arrivalTime: stop.timeSlot?.split(' - ')?.[0] || '09:00',
            durationMinutes: 90,
            transitToNext: {
              mode: 'DRIVING',
              distanceKm: stop.transitKm || 2.5,
              durationMinutes: 15,
            },
          }));
          return {
            dayIndex,
            date: state.currentTrip.startDate || '2026-10-15',
            items,
          };
        });
      }

      const updatedTrip = {
        ...state.currentTrip,
        days: newDays.length > 0 ? newDays : state.currentTrip.days,
      };

      const updatedTrips = state.trips.map((t) =>
        t.id === tripId ? updatedTrip : t
      );

      return {
        currentTrip: updatedTrip,
        trips: updatedTrips,
      };
    });
  },

  setCurrentTrip: (trip) => {
    set({ currentTrip: trip });
  },

  resetItineraries: () => {
    set({
      trips: [],
      currentTrip: null,
      isLoading: false,
      error: null,
      isOfflineSnapshot: false,
      lastSyncedAt: null,
    });
  },

  fetchPackingList: async (tripId) => {
    if (!tripId) return [];
    try {
      const res = await apiClient.get(`/itineraries/${encodeURIComponent(tripId)}/packing-list`);
      const items = Array.isArray(res) ? res : (Array.isArray(res?.data) ? res.data : []);
      set((state) => {
        const apply = (t) => ({ ...t, packingList: items });
        return {
          currentTrip:
            state.currentTrip && String(state.currentTrip.id || state.currentTrip._id) === String(tripId)
              ? apply(state.currentTrip)
              : state.currentTrip,
          trips: (state.trips || []).map((t) =>
            String(t.id || t._id) === String(tripId) ? apply(t) : t
          ),
        };
      });
      return items;
    } catch (_) {
      return [];
    }
  },

  addPackingItem: async (tripId, itemData) => {
    const tempId = itemData.id || `pck-${Date.now()}`;
    const assigneesList = Array.isArray(itemData.assignees) && itemData.assignees.length > 0
      ? itemData.assignees
      : [itemData.assignee || 'All Squad'];
    const newItem = {
      id: tempId,
      title: String(itemData.title || '').trim(),
      category: itemData.category || 'General',
      assignee: assigneesList.join(', '),
      assignees: assigneesList,
      checked: !!itemData.checked,
    };
    if (!newItem.title) return null;

    set((state) => {
      const apply = (t) => {
        const currentList = Array.isArray(t.packingList) ? [...t.packingList] : [];
        return { ...t, packingList: [...currentList, newItem] };
      };
      return {
        currentTrip:
          state.currentTrip && String(state.currentTrip.id || state.currentTrip._id) === String(tripId)
            ? apply(state.currentTrip)
            : state.currentTrip,
        trips: (state.trips || []).map((t) =>
          String(t.id || t._id) === String(tripId) ? apply(t) : t
        ),
      };
    });

    try {
      const saved = await apiClient.post(`/itineraries/${encodeURIComponent(tripId)}/packing-list`, newItem);
      const persisted = saved?.data || saved;
      if (persisted && persisted.id && persisted.id !== tempId) {
        set((state) => {
          const replaceItem = (t) => ({
            ...t,
            packingList: (t.packingList || []).map((it) => (it.id === tempId ? persisted : it)),
          });
          return {
            currentTrip:
              state.currentTrip && String(state.currentTrip.id || state.currentTrip._id) === String(tripId)
                ? replaceItem(state.currentTrip)
                : state.currentTrip,
            trips: (state.trips || []).map((t) =>
              String(t.id || t._id) === String(tripId) ? replaceItem(t) : t
            ),
          };
        });
      }
      return persisted || newItem;
    } catch (_) {
      return newItem;
    }
  },

  togglePackingItem: async (tripId, itemId) => {
    set((state) => {
      const apply = (t) => {
        if (!Array.isArray(t.packingList)) return t;
        return {
          ...t,
          packingList: t.packingList.map((item) =>
            String(item.id) === String(itemId) ? { ...item, checked: !item.checked } : item
          ),
        };
      };
      return {
        currentTrip:
          state.currentTrip && String(state.currentTrip.id || state.currentTrip._id) === String(tripId)
            ? apply(state.currentTrip)
            : state.currentTrip,
        trips: (state.trips || []).map((t) =>
          String(t.id || t._id) === String(tripId) ? apply(t) : t
        ),
      };
    });
    try {
      await apiClient.patch(
        `/itineraries/${encodeURIComponent(tripId)}/packing-list/${encodeURIComponent(itemId)}/toggle`
      );
    } catch (_) {
      // offline/fallback tolerant
    }
  },

  deletePackingItem: async (tripId, itemId) => {
    set((state) => {
      const apply = (t) => ({
        ...t,
        packingList: (t.packingList || []).filter((item) => String(item.id) !== String(itemId)),
      });
      return {
        currentTrip:
          state.currentTrip && String(state.currentTrip.id || state.currentTrip._id) === String(tripId)
            ? apply(state.currentTrip)
            : state.currentTrip,
        trips: (state.trips || []).map((t) =>
          String(t.id || t._id) === String(tripId) ? apply(t) : t
        ),
      };
    });
    try {
      await apiClient.delete(
        `/itineraries/${encodeURIComponent(tripId)}/packing-list/${encodeURIComponent(itemId)}`
      );
    } catch (_) {
      // offline/fallback tolerant
    }
  },

  fetchStopAlternatives: async (tripId, dayNumber, { stopId = '', q = '' } = {}) => {
    const fallbackLocal = () => {
      const state = get();
      const trip =
        (state.currentTrip && (state.currentTrip.id || state.currentTrip._id) === tripId
          ? state.currentTrip
          : (state.trips || []).find((t) => (t.id || t._id) === tripId)) || null;
      const days = Array.isArray(trip?.days) ? trip.days : [];
      const cleanQ = String(q || '').trim().toLowerCase();
      const otherDayStops = [];
      days.forEach((d, idx) => {
        const dNum = Number(d.dayNumber || d.dayIndex || idx + 1);
        if (dNum === Number(dayNumber)) return;
        (d.items || []).forEach((it, sIdx) => {
          const nm = String(it.name || it.title || '');
          if (!cleanQ || nm.toLowerCase().includes(cleanQ)) {
            otherDayStops.push({
              ...it,
              id: it.id || `stop-${sIdx + 1}`,
              sourceDayNumber: dNum,
              detourKm: 1.4,
            });
          }
        });
      });
      return { tripId, dayNumber: Number(dayNumber), targetStopId: stopId, otherDayStops, nearbyAlternatives: [] };
    };

    if (!tripId) return fallbackLocal();
    try {
      const res = await apiClient.get(
        `/itineraries/${encodeURIComponent(tripId)}/days/${Number(dayNumber)}/alternatives`,
        { params: { stopId, q } }
      );
      const data = res?.data?.data || res?.data || res;
      if (data && (Array.isArray(data.otherDayStops) || Array.isArray(data.nearbyAlternatives))) {
        return data;
      }
      return fallbackLocal();
    } catch (_) {
      return fallbackLocal();
    }
  },

  editItineraryDay: async (tripId, dayNumber, payload = {}) => {
    if (!tripId) return null;
    try {
      const res = await apiClient.patch(
        `/itineraries/${encodeURIComponent(tripId)}/days/${Number(dayNumber)}/edit`,
        payload
      );
      const data = res?.data?.data || res?.data || res;
      const updatedTrip = data?.itinerary;
      if (updatedTrip) {
        const resolvedId = updatedTrip.id || updatedTrip._id || tripId;
        const normalized = { ...updatedTrip, id: resolvedId };
        set((state) => ({
          currentTrip:
            state.currentTrip && (state.currentTrip.id || state.currentTrip._id) === tripId
              ? normalized
              : state.currentTrip,
          trips: (state.trips || []).map((t) =>
            (t.id || t._id) === tripId ? normalized : t
          ),
        }));
      }
      return data;
    } catch (_) {
      return null;
    }
  },

  updateTripMeta: async (tripId, patch = {}) => {
    if (!tripId) return null;
    const cleanPatch = {};
    if (typeof patch.title === 'string' && patch.title.trim()) {
      cleanPatch.title = patch.title.trim();
    }
    if (typeof patch.status === 'string' && patch.status.trim()) {
      cleanPatch.status = patch.status.trim();
    }
    if (typeof patch.progressPercentage === 'number') {
      cleanPatch.progressPercentage = Math.max(0, Math.min(100, Math.round(patch.progressPercentage)));
    }
    if (Object.keys(cleanPatch).length === 0) return null;

    // Optimistic local state update
    set((state) => ({
      trips: (state.trips || []).map((t) =>
        String(t.id || t._id) === String(tripId) ? { ...t, ...cleanPatch } : t
      ),
      currentTrip:
        state.currentTrip && String(state.currentTrip.id || state.currentTrip._id) === String(tripId)
          ? { ...state.currentTrip, ...cleanPatch }
          : state.currentTrip,
    }));

    try {
      const res = await apiClient.patch(`/itineraries/${encodeURIComponent(tripId)}`, cleanPatch);
      const updated = res?.data?.itinerary || res?.itinerary || res?.data || res;
      if (updated && (updated.id || updated._id)) {
        const normalized = { ...updated, id: updated.id || String(updated._id) };
        set((state) => ({
          trips: (state.trips || []).map((t) =>
            String(t.id || t._id) === String(tripId) ? { ...t, ...normalized } : t
          ),
          currentTrip:
            state.currentTrip && String(state.currentTrip.id || state.currentTrip._id) === String(tripId)
              ? { ...state.currentTrip, ...normalized }
              : state.currentTrip,
        }));
      }
      try {
        const { useBlueprintStore } = require('./blueprint.store');
        useBlueprintStore.getState?.()?.fetchBlueprints?.();
      } catch (_) {}
      return updated || cleanPatch;
    } catch (_) {
      return cleanPatch;
    }
  },

  deleteTrip: async (tripId) => {
    if (!tripId) return false;
    set((state) => ({
      trips: (state.trips || []).filter((t) => String(t.id || t._id) !== String(tripId)),
      currentTrip:
        state.currentTrip && String(state.currentTrip.id || state.currentTrip._id) === String(tripId)
          ? null
          : state.currentTrip,
    }));
    try {
      await apiClient.delete(`/itineraries/${encodeURIComponent(tripId)}`);
      try {
        const { useBlueprintStore } = require('./blueprint.store');
        useBlueprintStore.getState?.()?.fetchBlueprints?.();
      } catch (_) {}
      return true;
    } catch (_) {
      return true;
    }
  },
}));
