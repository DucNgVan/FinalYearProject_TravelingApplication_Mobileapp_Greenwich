const STORAGE_PREFIX = 'nomadix_offline_trips_v1:';
const memoryCache = new Map();

function getWebStorage() {
  try {
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // Ignore restricted storage contexts
  }
  return null;
}

function cacheKey(userId) {
  return `${STORAGE_PREFIX}${String(userId || 'anonymous')}`;
}

export async function saveOfflineTripsSnapshot(userId, trips = []) {
  if (!userId) return null;
  const key = cacheKey(userId);
  const payload = {
    userId: String(userId),
    savedAt: new Date().toISOString(),
    trips: Array.isArray(trips) ? trips : [],
  };

  memoryCache.set(key, payload);
  const webStorage = getWebStorage();
  if (webStorage) {
    try {
      webStorage.setItem(key, JSON.stringify(payload));
    } catch {
      // Ignore quota errors
    }
  }
  return payload;
}

export async function loadOfflineTripsSnapshot(userId) {
  if (!userId) return null;
  const key = cacheKey(userId);

  if (memoryCache.has(key)) {
    return memoryCache.get(key);
  }

  const webStorage = getWebStorage();
  if (webStorage) {
    try {
      const raw = webStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.trips)) {
          memoryCache.set(key, parsed);
          return parsed;
        }
      }
    } catch {
      // Ignore malformed JSON
    }
  }

  return null;
}

export async function clearOfflineCacheForUser(userId) {
  if (!userId) return;
  const key = cacheKey(userId);
  memoryCache.delete(key);
  const webStorage = getWebStorage();
  if (webStorage) {
    try {
      webStorage.removeItem(key);
    } catch {
      // Ignore
    }
  }
}

export async function clearAllOfflineCaches() {
  memoryCache.clear();
  const webStorage = getWebStorage();
  if (webStorage) {
    try {
      const keysToRemove = [];
      for (let i = 0; i < webStorage.length; i += 1) {
        const k = webStorage.key(i);
        if (k && k.startsWith(STORAGE_PREFIX)) keysToRemove.push(k);
      }
      keysToRemove.forEach((k) => webStorage.removeItem(k));
    } catch {
      // Ignore
    }
  }
}
