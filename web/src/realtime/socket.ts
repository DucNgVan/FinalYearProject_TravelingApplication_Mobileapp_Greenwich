import { io, Socket } from 'socket.io-client';
import { resolveServerOrigin } from '../api/client';

type EventHandler = (payload: unknown) => void;

let socketInstance: Socket | null = null;
const listeners = new Map<string, Set<EventHandler>>();

function isTestEnv() {
  return (
    typeof import.meta !== 'undefined' &&
    Boolean((import.meta as unknown as { env?: Record<string, string> })?.env?.VITEST)
  );
}

export function isSocketActive(): boolean {
  return Boolean(socketInstance && socketInstance.connected);
}

export function connectSocket(token?: string | null) {
  if (isTestEnv() || !token) return null;
  if (socketInstance && socketInstance.connected) return socketInstance;

  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
  }

  const origin = resolveServerOrigin();
  socketInstance = io(origin, {
    auth: { token },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: 10,
    reconnectionDelay: 1500,
  });

  for (const [eventName, set] of listeners.entries()) {
    for (const fn of set) {
      socketInstance.on(eventName, fn);
    }
  }

  return socketInstance;
}

export function disconnectSocket() {
  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
  }
}

export function joinTripRoom(tripId: string) {
  if (!tripId || !socketInstance) return;
  socketInstance.emit('trip:join', { tripId });
}

export function leaveTripRoom(tripId: string) {
  if (!tripId || !socketInstance) return;
  socketInstance.emit('trip:leave', { tripId });
}

export function emitSocketEvent(eventName: string, payload?: unknown) {
  if (!eventName || !socketInstance) return;
  socketInstance.emit(eventName, payload);
}

export function subscribeSocketEvent(eventName: string, handler: EventHandler): () => void {
  if (!listeners.has(eventName)) {
    listeners.set(eventName, new Set());
  }
  listeners.get(eventName)!.add(handler);
  if (socketInstance) {
    socketInstance.on(eventName, handler);
  }
  return () => {
    listeners.get(eventName)?.delete(handler);
    if (socketInstance) {
      socketInstance.off(eventName, handler);
    }
  };
}
