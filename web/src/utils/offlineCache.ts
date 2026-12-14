const STORAGE_PREFIX = 'nomadix_web_offline_trips_v1:';

export interface OfflineTripsSnapshot<T = Record<string, unknown>> {
  userId: string;
  savedAt: string;
  trips: T[];
}

function keyFor(userId: string) {
  return `${STORAGE_PREFIX}${String(userId)}`;
}

export function saveOfflineTripsSnapshot<T = Record<string, unknown>>(
  userId: string,
  trips: T[]
): OfflineTripsSnapshot<T> | null {
  if (!userId) return null;
  const payload: OfflineTripsSnapshot<T> = {
    userId: String(userId),
    savedAt: new Date().toISOString(),
    trips: Array.isArray(trips) ? trips : [],
  };
  try {
    localStorage.setItem(keyFor(userId), JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
  return payload;
}

export function loadOfflineTripsSnapshot<T = Record<string, unknown>>(
  userId: string
): OfflineTripsSnapshot<T> | null {
  if (!userId) return null;
  try {
    const raw = localStorage.getItem(keyFor(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.trips)) {
      return parsed;
    }
  } catch {
    // Ignore malformed JSON
  }
  return null;
}

export function clearAllOfflineCaches() {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k && k.startsWith(STORAGE_PREFIX)) keys.push(k);
    }
    keys.forEach((k) => localStorage.removeItem(k));
  } catch {
    // Ignore
  }
}
