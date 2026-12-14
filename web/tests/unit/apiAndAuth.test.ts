import { describe, it, expect, beforeEach, vi } from 'vitest';
import apiClient, {
  setAuthToken,
  clearAuthToken,
  probeServerHealth,
} from '../../src/api/client';
import { useAuthStore } from '../../src/stores/auth.store';
import { useConnectivityStore } from '../../src/stores/connectivity.store';
import {
  saveOfflineTripsSnapshot,
  loadOfflineTripsSnapshot,
} from '../../src/utils/offlineCache';

describe('Phase W1 RED: Web API Client, Connectivity Probe & Privacy Logout Hygiene', () => {
  beforeEach(() => {
    localStorage.clear();
    clearAuthToken();
    vi.restoreAllMocks();
  });

  it('RED-WEB-W1-01: setAuthToken attaches Bearer JWT header on apiClient and clearAuthToken removes it', () => {
    setAuthToken('jwt-web-token-123');
    expect(apiClient.defaults.headers.common.Authorization).toBe('Bearer jwt-web-token-123');
    clearAuthToken();
    expect(apiClient.defaults.headers.common.Authorization).toBeUndefined();
  });

  it('RED-WEB-W1-02: probeServerHealth detects online /health UP status and marks connectivityStore offline on failure', async () => {
    const okFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ status: 'UP' }),
    });
    const okRes = await probeServerHealth({ fetchImpl: okFetch as unknown as typeof fetch });
    expect(okRes.ok).toBe(true);

    const failFetch = vi.fn().mockRejectedValue(new Error('ECONNREFUSED'));
    const failRes = await useConnectivityStore
      .getState()
      .checkServerConnection({ fetchImpl: failFetch as unknown as typeof fetch });
    expect(failRes.ok).toBe(false);
    expect(useConnectivityStore.getState().status).toBe('offline');
  });

  it('RED-WEB-W1-03: authStore.login stores user + token and persists session cleanly', async () => {
    vi.spyOn(apiClient, 'post').mockResolvedValueOnce({
      user: {
        id: 'u-web-1',
        fullName: 'Duc Nguyen',
        email: 'duc@nomadix.app',
        role: 'TRAVELER',
      },
      accessToken: 'web-access-jwt',
      refreshToken: 'web-refresh-jwt',
    });

    await useAuthStore.getState().login('duc@nomadix.app', 'Password123!');
    const state = useAuthStore.getState();
    expect(state.isAuthenticated).toBe(true);
    expect(state.user?.fullName).toBe('Duc Nguyen');
    expect(state.accessToken).toBe('web-access-jwt');
  });

  it('RED-WEB-W1-04: authStore.logout wipes session token AND user-scoped localStorage offline trip snapshots', () => {
    saveOfflineTripsSnapshot('u-web-1', [{ id: 'trip-1', title: 'Private Da Nang Trip' }]);
    expect(loadOfflineTripsSnapshot('u-web-1')?.trips).toHaveLength(1);

    useAuthStore.setState({
      user: { id: 'u-web-1', fullName: 'Duc Nguyen', email: 'duc@nomadix.app' },
      accessToken: 'tok-1',
      isAuthenticated: true,
    });

    useAuthStore.getState().logout();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(useAuthStore.getState().user).toBeNull();
    expect(loadOfflineTripsSnapshot('u-web-1')).toBeNull();
  });
});
