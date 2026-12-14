import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import apiClient, {
  resolveApiBaseUrl,
  probeAndResolveServer,
  formatApiError,
} from '../../src/api/client';
import { useConnectivityStore } from '../../src/stores/connectivity.store';
import { useAuthStore } from '../../src/stores/auth.store';
import LoginScreen from '../../src/screens/auth/LoginScreen';

jest.mock('../../src/stores/auth.store');

describe('TD-104: Pre-Flight Server Connectivity Guard & RN 0.88 Auto-IP Resolution', () => {
  const mockLogin = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    useAuthStore.mockReturnValue({
      login: mockLogin,
      loginWithGoogle: jest.fn(),
      continueAsGuest: jest.fn(),
      isLoading: false,
      error: null,
    });
    if (useConnectivityStore && useConnectivityStore.setState) {
      useConnectivityStore.setState({
        status: 'idle',
        activeBaseUrl: 'http://192.168.1.26:5001/api/v1',
        lastError: null,
        latencyMs: null,
        lastCheckedAt: null,
      });
    }
  });

  test('RED-CONN-01: resolveApiBaseUrl extracts LAN IP from Expo exp:// URI & hostUri when scriptURL is undefined', () => {
    expect(resolveApiBaseUrl('http://172.15.144.183:5001/api/v1', 'exp://192.168.1.26:8081')).toBe(
      'http://192.168.1.26:5001/api/v1'
    );
    expect(resolveApiBaseUrl('http://172.15.144.183:5001/api/v1', '192.168.1.26:8081')).toBe(
      'http://192.168.1.26:5001/api/v1'
    );
  });

  test('RED-CONN-02: probeAndResolveServer auto-fails over from stale IP to live server and marks store online/offline', async () => {
    expect(typeof probeAndResolveServer).toBe('function');

    const mockFetch = jest.fn(async (url) => {
      if (url === 'http://172.15.144.183:5001/health') {
        throw new Error('timeout of 2500ms exceeded');
      }
      if (url === 'http://192.168.1.26:5001/health') {
        return {
          ok: true,
          status: 200,
          json: async () => ({ status: 'UP' }),
        };
      }
      throw new Error('Network request failed');
    });

    const result = await probeAndResolveServer({
      candidates: ['http://172.15.144.183:5001/api/v1', 'http://192.168.1.26:5001/api/v1'],
      timeoutMs: 2500,
      fetchImpl: mockFetch,
    });

    expect(result.ok).toBe(true);
    expect(result.baseUrl).toBe('http://192.168.1.26:5001/api/v1');
    expect(apiClient.defaults.baseURL).toBe('http://192.168.1.26:5001/api/v1');

    // When all candidates fail -> returns ok: false with clear offline message
    const failFetch = jest.fn(async () => {
      throw new Error('Network request failed');
    });
    const offlineState = await useConnectivityStore.getState().checkServerConnection({
      candidates: ['http://172.15.144.183:5001/api/v1'],
      timeoutMs: 2500,
      fetchImpl: failFetch,
    });

    expect(offlineState.ok).toBe(false);
    expect(useConnectivityStore.getState().status).toBe('offline');
    expect(useConnectivityStore.getState().lastError).toMatch(/unable to connect|cannot connect|unreachable/i);
  });

  test('RED-CONN-03: LoginScreen immediately shows ServerStatusBanner BEFORE typing when server is offline and blocks 10s hang', async () => {
    useConnectivityStore.setState({
      status: 'offline',
      activeBaseUrl: 'http://172.15.144.183:5001/api/v1',
      lastError: 'Cannot connect to Nomadix server (http://172.15.144.183:5001)',
      latencyMs: null,
    });

    const { getByTestId, getByPlaceholderText, getByText } = render(
      <LoginScreen navigation={{ navigate: jest.fn() }} />
    );

    // Banner must be visible IMMEDIATELY before typing anything
    const banner = getByTestId('server-status-banner');
    expect(banner).toBeTruthy();
    expect(getByText(/connection unavailable/i)).toBeTruthy();
    expect(getByTestId('server-retry-btn')).toBeTruthy();

    // Filling form & pressing Login must NOT fire a hanging login() while offline
    fireEvent.changeText(getByPlaceholderText(/email/i), 'nguyenvanduc179555@gmail.com');
    fireEvent.changeText(getByPlaceholderText(/password/i), 'Secret123!');
    fireEvent.press(getByTestId('login-submit-button'));

    await waitFor(() => {
      expect(mockLogin).not.toHaveBeenCalled();
    });
  });

  test('RED-CONN-04: formatApiError converts ECONNABORTED / timeout into clear server connection error instead of raw timeout 10000ms', () => {
    expect(typeof formatApiError).toBe('function');

    const formatted = formatApiError({
      code: 'ECONNABORTED',
      message: 'timeout of 10000ms exceeded',
      config: { baseURL: 'http://172.15.144.183:5001/api/v1' },
    });

    expect(formatted.code).toBe('SERVER_UNREACHABLE');
    expect(formatted.message).toMatch(/unable to connect/i);
    expect(formatted.message).not.toMatch(/timeout of 10000ms exceeded|port 5001|172\.15/i);
  });
});
