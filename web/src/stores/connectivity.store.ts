import { create } from 'zustand';
import { probeServerHealth, resolveApiBaseUrl } from '../api/client';

interface ConnectivityState {
  status: 'idle' | 'checking' | 'online' | 'offline';
  activeBaseUrl: string;
  latencyMs: number | null;
  lastError: string | null;
  checkServerConnection: (options?: {
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
  }) => Promise<{ ok: boolean; baseUrl: string; latencyMs: number | null; error?: string }>;
  markOnline: (latencyMs?: number | null) => void;
  setOfflineFromError: (message?: string) => void;
}

export const useConnectivityStore = create<ConnectivityState>((set) => ({
  status: 'idle',
  activeBaseUrl: resolveApiBaseUrl(),
  latencyMs: null,
  lastError: null,

  markOnline: (latencyMs = null) =>
    set({ status: 'online', latencyMs, lastError: null }),

  setOfflineFromError: (message) =>
    set({
      status: 'offline',
      latencyMs: null,
      lastError: message || 'Cannot reach Nomadix API server on port 5001.',
    }),

  checkServerConnection: async (options = {}) => {
    set({ status: 'checking' });
    const result = await probeServerHealth(options);
    if (result.ok) {
      set({
        status: 'online',
        activeBaseUrl: result.baseUrl,
        latencyMs: result.latencyMs,
        lastError: null,
      });
    } else {
      set({
        status: 'offline',
        activeBaseUrl: result.baseUrl,
        latencyMs: null,
        lastError: result.error || 'Server unreachable',
      });
    }
    return result;
  },
}));
