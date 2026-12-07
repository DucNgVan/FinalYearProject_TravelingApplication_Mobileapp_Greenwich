import { io } from 'socket.io-client';
import apiClient, { resolveApiBaseUrl, getAuthToken } from '../api/client';

let activeSocket = null;
const listenersByEvent = new Map();
const joinedTripRooms = new Set();

function emitToSubscribers(eventName, payload) {
  const subs = listenersByEvent.get(eventName);
  if (!subs || subs.size === 0) return;
  subs.forEach((handler) => {
    try {
      handler(payload);
    } catch (_) {
      // Isolate listener errors
    }
  });
}

export function subscribeSocketEvent(eventName, handler) {
  if (!eventName || typeof handler !== 'function') {
    return () => {};
  }
  if (!listenersByEvent.has(eventName)) {
    listenersByEvent.set(eventName, new Set());
  }
  const set = listenersByEvent.get(eventName);
  set.add(handler);
  return () => {
    set.delete(handler);
  };
}

export function dispatchSocketEventForTest(eventName, payload) {
  emitToSubscribers(eventName, payload);
}

export function resolveSocketBaseUrl(apiBaseUrl) {
  const raw =
    apiBaseUrl ||
    apiClient?.defaults?.baseURL ||
    (typeof resolveApiBaseUrl === 'function'
      ? resolveApiBaseUrl()
      : 'http://localhost:5001/api/v1');
  return String(raw || 'http://localhost:5001/api/v1')
    .trim()
    .replace(/\/api\/v1\/?$/i, '')
    .replace(/\/+$/, '');
}

export function isSocketActive() {
  return Boolean(activeSocket && activeSocket.connected);
}

export function connectSocket(options = {}) {
  // Never spawn real TCP sockets during Jest tests
  if (typeof process !== 'undefined' && process.env && process.env.JEST_WORKER_ID) {
    return null;
  }

  const {
    token = typeof getAuthToken === 'function' ? getAuthToken() : null,
    baseUrl = resolveSocketBaseUrl(),
    onConnect,
    onDisconnect,
    onPresence,
    onMessage,
    onRead,
    onTyping,
    onTripUpdate,
    onNotification,
  } = options;
  if (!token) {
    return null;
  }

  if (activeSocket) {
    if (activeSocket.connected) {
      return activeSocket;
    }
    try {
      activeSocket.disconnect();
    } catch (_) {}
    activeSocket = null;
  }

  const socket = io(baseUrl, {
    transports: ['websocket', 'polling'],
    auth: { token },
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1200,
    reconnectionDelayMax: 6000,
    timeout: 10000,
  });

  socket.on('connect', () => {
    // Re-subscribe all tracked trip rooms automatically on connect/reconnect
    joinedTripRooms.forEach((tripId) => {
      socket.emit('trip:join', { tripId });
    });
    if (typeof onConnect === 'function') onConnect();
    emitToSubscribers('connect', { connected: true });
  });

  socket.on('disconnect', () => {
    if (typeof onDisconnect === 'function') onDisconnect();
    emitToSubscribers('disconnect', { connected: false });
  });

  socket.on('presence:update', (payload) => {
    if (typeof onPresence === 'function' && Array.isArray(payload?.onlineUserIds)) {
      onPresence(payload.onlineUserIds);
    }
    emitToSubscribers('presence:update', payload);
  });

  socket.on('chat:message', (payload) => {
    if (typeof onMessage === 'function') onMessage(payload);
    emitToSubscribers('chat:message', payload);
  });

  socket.on('chat:read', (payload) => {
    if (typeof onRead === 'function') onRead(payload);
    emitToSubscribers('chat:read', payload);
  });

  socket.on('chat:typing', (payload) => {
    if (typeof onTyping === 'function') onTyping(payload);
    emitToSubscribers('chat:typing', payload);
  });

  socket.on('trip:updated', (payload) => {
    if (typeof onTripUpdate === 'function') onTripUpdate(payload);
    emitToSubscribers('trip:updated', payload);
  });

  socket.on('notification:new', (payload) => {
    if (typeof onNotification === 'function') onNotification(payload);
    emitToSubscribers('notification:new', payload);
  });

  activeSocket = socket;
  return socket;
}

export function joinConversationRoom(conversationId) {
  if (activeSocket && conversationId) {
    activeSocket.emit('chat:join', { conversationId });
  }
}

export function leaveConversationRoom(conversationId) {
  if (activeSocket && conversationId) {
    activeSocket.emit('chat:leave', { conversationId });
  }
}

export function joinTripRoom(tripId) {
  if (!tripId || tripId === 'active-trip') return;
  const cleanId = String(tripId);
  joinedTripRooms.add(cleanId);
  if (activeSocket && activeSocket.connected) {
    activeSocket.emit('trip:join', { tripId: cleanId });
  }
}

export function leaveTripRoom(tripId) {
  if (!tripId) return;
  const cleanId = String(tripId);
  joinedTripRooms.delete(cleanId);
  if (activeSocket && activeSocket.connected) {
    activeSocket.emit('trip:leave', { tripId: cleanId });
  }
}

export function emitTyping({ conversationId, isTyping = false, userName = '' }) {
  if (activeSocket && activeSocket.connected && conversationId) {
    activeSocket.emit('chat:typing', {
      conversationId,
      isTyping: Boolean(isTyping),
      userName,
    });
  }
}

export function handleTripRealtimeEvent(event) {
  if (!event || !event.tripId) return;
  const tripId = String(event.tripId);
  const eventType = String(event.eventType || 'TRIP_UPDATED').toUpperCase();

  try {
    if (
      eventType === 'MEMORY_ADDED' ||
      eventType === 'MEMORY_DELETED' ||
      eventType === 'MEMORY_PRIVACY_UPDATED'
    ) {
      const { useMemoryStore } = require('../stores/memory.store');
      useMemoryStore.getState?.()?.fetchMemories?.(tripId);
      return;
    }

    if (eventType === 'PACKING_UPDATED') {
      const { useItineraryStore } = require('../stores/itinerary.store');
      useItineraryStore.getState?.()?.fetchPackingList?.(tripId);
      return;
    }

    if (eventType === 'EXPENSE_UPDATED') {
      const { useExpenseStore } = require('../stores/expense.store');
      const expState = useExpenseStore.getState?.();
      expState?.fetchTripExpenses?.(tripId);
      expState?.fetchDebtSummary?.(tripId);
      return;
    }

    const { useItineraryStore } = require('../stores/itinerary.store');
    const itinState = useItineraryStore.getState?.();
    if (!itinState) return;

    if (eventType === 'TRIP_DELETED') {
      if (itinState.currentTrip && String(itinState.currentTrip.id || itinState.currentTrip._id) === tripId) {
        itinState.setCurrentTrip?.(null);
      }
      itinState.fetchTrips?.();
      return;
    }

    itinState.fetchTrips?.();
    if (
      itinState.currentTrip &&
      String(itinState.currentTrip.id || itinState.currentTrip._id) === tripId
    ) {
      itinState.fetchTripDetails?.(tripId);
    }
  } catch (_) {
    // Resilient store sync
  }
}

export function disconnectSocket() {
  joinedTripRooms.clear();
  if (activeSocket) {
    try {
      activeSocket.disconnect();
    } catch (_) {}
    activeSocket = null;
  }
}
