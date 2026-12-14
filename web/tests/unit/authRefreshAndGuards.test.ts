import { describe, it, expect, beforeEach, vi } from 'vitest';
import apiClient, { registerRefreshHandler } from '../../src/api/client';
import { isJwtExpired, useAuthStore } from '../../src/stores/auth.store';
import { useItineraryStore } from '../../src/stores/itinerary.store';
import { useNotificationStore } from '../../src/stores/notification.store';
import { useGamificationStore } from '../../src/stores/gamification.store';

function makeJwtWithExp(expSeconds: number): string {
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = btoa(JSON.stringify({ userId: 'u-1', exp: expSeconds }));
  return `${header}.${payload}.sig`;
}

describe('TD-136 Web RED: Pre-Flight JWT Expiry Check, Guest Private-API Guard & Silent 401 Refresh', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('RED-TD136-WEB-01: isJwtExpired accurately detects past vs future JWT tokens', () => {
    const expiredJwt = makeJwtWithExp(Math.floor(Date.now() / 1000) - 120);
    const validJwt = makeJwtWithExp(Math.floor(Date.now() / 1000) + 600);

    expect(isJwtExpired(expiredJwt)).toBe(true);
    expect(isJwtExpired(validJwt)).toBe(false);
    expect(isJwtExpired(null)).toBe(true);
    expect(isJwtExpired('')).toBe(true);
  });

  it('RED-TD136-WEB-02: Guest mode or missing/expired JWT never fires 401 requests to /itineraries, /notifications, or /gamification/profile', async () => {
    const getSpy = vi.spyOn(apiClient, 'get').mockResolvedValue([]);

    // Guest mode (no JWT)
    useAuthStore.setState({
      user: { id: 'guest-1', fullName: 'Guest Traveler', email: 'guest@nomadix.app', role: 'VIEWER' },
      accessToken: null,
      refreshToken: null,
      isAuthenticated: true,
      isGuest: true,
    });

    await useItineraryStore.getState().fetchTrips();
    await useNotificationStore.getState().fetchNotifications();
    await useGamificationStore.getState().fetchProfile();

    expect(getSpy).not.toHaveBeenCalled();

    // Expired JWT without refresh token
    const expiredJwt = makeJwtWithExp(Math.floor(Date.now() / 1000) - 60);
    useAuthStore.setState({
      user: { id: 'u-exp', fullName: 'Expired User', email: 'exp@nomadix.app' },
      accessToken: expiredJwt,
      refreshToken: null,
      isAuthenticated: true,
      isGuest: false,
    });

    await useItineraryStore.getState().fetchTrips();
    await useNotificationStore.getState().fetchNotifications();
    await useGamificationStore.getState().fetchProfile();

    expect(getSpy).not.toHaveBeenCalled();
  });

  it('RED-TD136-WEB-03: Axios 401 interceptor invokes registered silent refresh handler and retries the original request once', async () => {
    const freshToken = makeJwtWithExp(Math.floor(Date.now() / 1000) + 900);
    const refreshMock = vi.fn().mockResolvedValue(freshToken);
    registerRefreshHandler(refreshMock);

    let callCount = 0;
    const originalAdapter = apiClient.defaults.adapter;
    apiClient.defaults.adapter = async (config) => {
      callCount += 1;
      if (callCount === 1) {
        const err = Object.assign(new Error('Request failed with status code 401'), {
          config,
          response: {
            status: 401,
            data: { success: false, error: { code: 'UNAUTHORIZED', message: 'Token expired' } },
          },
        });
        throw err;
      }
      return {
        data: { success: true, data: { items: ['recovered-trip'] } },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      };
    };

    try {
      const result = (await apiClient.get('/itineraries')) as { items?: string[] };
      expect(refreshMock).toHaveBeenCalledTimes(1);
      expect(callCount).toBe(2);
      expect(result.items).toEqual(['recovered-trip']);
    } finally {
      apiClient.defaults.adapter = originalAdapter;
      registerRefreshHandler(null);
    }
  });
});
