import { create } from 'zustand';
import apiClient, { probeAndResolveServer, toServerOrigin } from '../api/client';

let inflightProbe = null;

export const useConnectivityStore = create((set, get) => ({
  status: 'idle', // 'idle' | 'checking' | 'online' | 'offline'
  activeBaseUrl: apiClient?.defaults?.baseURL || '',
  lastError: null,
  latencyMs: null,
  lastCheckedAt: null,

  setOfflineFromError: (errorMessage, baseUrl = null) => {
    const targetUrl = baseUrl || apiClient?.defaults?.baseURL || get().activeBaseUrl;
    set({
      status: 'offline',
      activeBaseUrl: targetUrl,
      lastError:
        errorMessage ||
        `Cannot connect to Nomadix server (${toServerOrigin(targetUrl)}). Check that the backend is running on port 5001.`,
      latencyMs: null,
      lastCheckedAt: Date.now(),
    });
  },

  markOnline: (baseUrl = null, latencyMs = null) => {
    set({
      status: 'online',
      activeBaseUrl: baseUrl || apiClient?.defaults?.baseURL || get().activeBaseUrl,
      lastError: null,
      latencyMs,
      lastCheckedAt: Date.now(),
    });
  },

  checkServerConnection: async (options = {}) => {
    const hasCustomOverrides = Boolean(options?.candidates || options?.fetchImpl);
    if (inflightProbe && !hasCustomOverrides) {
      return inflightProbe;
    }

    set({ status: 'checking' });

    const run = async () => {
      const result = await probeAndResolveServer(options);
      if (result.ok) {
        set({
          status: 'online',
          activeBaseUrl: result.baseUrl,
          lastError: null,
          latencyMs: result.latencyMs,
          lastCheckedAt: Date.now(),
        });
      } else {
        set({
          status: 'offline',
          activeBaseUrl: result.baseUrl,
          lastError: result.error,
          latencyMs: null,
          lastCheckedAt: Date.now(),
        });
      }
      return result;
    };

    const promise = run().finally(() => {
      if (inflightProbe === promise) {
        inflightProbe = null;
      }
    });

    if (!hasCustomOverrides) {
      inflightProbe = promise;
    }
    return promise;
  },
}));
