const EXPO_TOKEN_REGEX = /^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9\-_:.+]+\]$/;

export function isValidExpoPushToken(token) {
  return typeof token === 'string' && EXPO_TOKEN_REGEX.test(token.trim());
}

/**
 * Safely requests an Expo Push Token on real native builds when expo-notifications is present.
 * Returns null gracefully on simulators, web, Expo Go without push config, or Jest tests.
 */
export async function requestExpoPushTokenSafe() {
  if (typeof process !== 'undefined' && process.env?.JEST_WORKER_ID) {
    return null;
  }

  try {
    // Dynamic check so Expo Go / bare runtime never throws if expo-notifications isn't linked
    const moduleName = 'expo-notifications';
    const Notifications = globalThis?.__NOMADIX_NOTIFICATIONS__ || (() => {
      try {
        // eslint-disable-next-line no-eval
        return require(moduleName);
      } catch {
        return null;
      }
    })();

    if (!Notifications || typeof Notifications.getPermissionsAsync !== 'function') {
      return null;
    }

    const existing = await Notifications.getPermissionsAsync();
    let finalStatus = existing?.status;
    if (finalStatus !== 'granted' && typeof Notifications.requestPermissionsAsync === 'function') {
      const requested = await Notifications.requestPermissionsAsync();
      finalStatus = requested?.status;
    }
    if (finalStatus !== 'granted') {
      return null;
    }

    if (typeof Notifications.getExpoPushTokenAsync !== 'function') {
      return null;
    }
    const tokenResponse = await Notifications.getExpoPushTokenAsync();
    const token = tokenResponse?.data || null;
    return isValidExpoPushToken(token) ? token : null;
  } catch {
    return null;
  }
}
