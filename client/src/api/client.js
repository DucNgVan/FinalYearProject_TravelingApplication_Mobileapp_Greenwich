import axios from 'axios';
import { NativeModules, Platform } from 'react-native';

let authToken = null;

export const setAuthToken = (token) => {
  authToken = token;
};

export const getAuthToken = () => authToken;

export const clearAuthToken = () => {
  authToken = null;
};

const isJestEnv = () => typeof process !== 'undefined' && Boolean(process.env?.JEST_WORKER_ID);

/**
 * Extracts a usable LAN/localhost host from HTTP(S), exp://, exps://, or bare host:port strings.
 * Ignores remote Expo relay hosts (*.exp.direct / *.exp.host) because port 5001 is not proxied there.
 */
export const extractHostFromUri = (rawUri) => {
  if (!rawUri || typeof rawUri !== 'string') return null;
  const trimmed = rawUri.trim();
  if (!trimmed) return null;

  let host = null;
  const schemeMatch = trimmed.match(/^(?:https?|exps?):\/\/([^/:?#]+)/i);
  if (schemeMatch && schemeMatch[1]) {
    host = schemeMatch[1];
  } else {
    // Handles Expo Constants.expoConfig.hostUri e.g. "192.168.1.26:8081"
    const bareMatch = trimmed.match(/^([a-zA-Z0-9.-]+)(?::\d+)?(?:\/.*)?$/);
    if (bareMatch && bareMatch[1]) {
      host = bareMatch[1];
    }
  }

  if (!host) return null;
  if (host.endsWith('.exp.direct') || host.endsWith('.exp.host')) {
    return null;
  }
  return host;
};

/**
 * Reads Metro/Expo host URI across classic React Native, RN 0.88 Bridgeless (getConstants),
 * and Expo SDK 58 (expo-constants hostUri / debuggerHost / linkingUri).
 */
export const detectRuntimeScriptUri = () => {
  try {
    if (typeof NativeModules !== 'undefined' && NativeModules?.SourceCode) {
      const directUrl = NativeModules.SourceCode.scriptURL;
      if (directUrl) return directUrl;
      if (typeof NativeModules.SourceCode.getConstants === 'function') {
        const constantsUrl = NativeModules.SourceCode.getConstants()?.scriptURL;
        if (constantsUrl) return constantsUrl;
      }
    }
  } catch {
    // Ignore native module access errors in tests/bridgeless fallback
  }

  if (!isJestEnv()) {
    try {
      const ConstantsMod = require('expo-constants');
      const Constants = ConstantsMod?.default || ConstantsMod;
      const expoHostUri =
        Constants?.expoConfig?.hostUri ||
        Constants?.manifest2?.extra?.expoGo?.debuggerHost ||
        Constants?.manifest?.debuggerHost ||
        Constants?.linkingUri ||
        null;
      if (expoHostUri) return expoHostUri;
    } catch {
      // expo-constants optional fallback
    }
  }

  return null;
};

export const resolveApiBaseUrl = (
  envUrl = process.env.EXPO_PUBLIC_API_URL,
  scriptURL
) => {
  const effectiveScriptURL = arguments.length >= 2 ? scriptURL : detectRuntimeScriptUri();

  // If explicitly overridden to a remote HTTPS or tunnel URL (e.g. localtunnel, ngrok, cloudflare)
  if (
    envUrl &&
    (envUrl.startsWith('https://') ||
      envUrl.includes('.loca.lt') ||
      envUrl.includes('ngrok') ||
      envUrl.includes('trycloudflare.com'))
  ) {
    return envUrl;
  }

  // Auto-detect Metro/Expo server IP (supports http://, exp://, and Expo hostUri "ip:8081")
  const detectedHost = extractHostFromUri(effectiveScriptURL);
  if (detectedHost) {
    let host = detectedHost;
    if (host === 'localhost' || host === '127.0.0.1') {
      host = Platform.OS === 'android' ? '10.0.2.2' : 'localhost';
    }
    return `http://${host}:5001/api/v1`;
  }

  // If environment URL is provided, use it directly without hardcoded exclusions
  if (envUrl) {
    return envUrl;
  }

  // Default fallback
  return 'http://192.168.1.106:5001/api/v1';
};

export const toServerOrigin = (apiBaseUrl) =>
  String(apiBaseUrl || '')
    .trim()
    .replace(/\/api\/v1\/?$/i, '')
    .replace(/\/+$/, '');

export const toHealthUrl = (apiBaseUrl) => `${toServerOrigin(apiBaseUrl)}/health`;

export const getCandidateApiBaseUrls = () => {
  const candidates = [];
  const pushUnique = (url) => {
    if (!url || typeof url !== 'string') return;
    const normalized = url.trim().replace(/\/+$/, '');
    if (normalized && !candidates.includes(normalized)) {
      candidates.push(normalized);
    }
  };

  // 1. Freshly detected runtime Metro/Expo host (highest priority — beats stale Metro .env cache!)
  const runtimeUri = detectRuntimeScriptUri();
  const runtimeHost = extractHostFromUri(runtimeUri);
  if (runtimeHost) {
    const host =
      runtimeHost === 'localhost' || runtimeHost === '127.0.0.1'
        ? Platform.OS === 'android'
          ? '10.0.2.2'
          : 'localhost'
        : runtimeHost;
    pushUnique(`http://${host}:5001/api/v1`);
  }

  // 2. Active apiClient baseURL
  pushUnique(apiClient?.defaults?.baseURL);

  // 3. Configured EXPO_PUBLIC_API_URL
  pushUnique(process.env.EXPO_PUBLIC_API_URL);

  // 4. Local Simulator / Emulator fallbacks
  if (Platform.OS === 'android') {
    pushUnique('http://10.0.2.2:5001/api/v1');
    pushUnique('http://localhost:5001/api/v1');
  } else {
    pushUnique('http://localhost:5001/api/v1');
    pushUnique('http://127.0.0.1:5001/api/v1');
  }

  return candidates;
};

const fetchWithTimeout = async (url, timeoutMs, fetchImpl) => {
  const fn = fetchImpl || global.fetch;
  if (typeof fn !== 'function') {
    throw new Error('fetch is not available');
  }

  let timerId = null;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;

  try {
    const fetchPromise = fn(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      ...(controller ? { signal: controller.signal } : {}),
    });

    const timeoutPromise = new Promise((_, reject) => {
      timerId = setTimeout(() => {
        try {
          controller?.abort?.();
        } catch {
          // Ignore abort errors
        }
        reject(new Error(`Server health check timed out after ${timeoutMs}ms`));
      }, timeoutMs);
    });

    const response = await Promise.race([fetchPromise, timeoutPromise]);
    return response;
  } finally {
    if (timerId) clearTimeout(timerId);
  }
};

/**
 * Fast pre-flight /health probe across candidate API URLs (default 2500ms per attempt).
 * Automatically switches apiClient.defaults.baseURL to the first reachable backend server.
 */
export const probeAndResolveServer = async ({
  candidates = null,
  timeoutMs = 2500,
  fetchImpl = null,
} = {}) => {
  const list = Array.isArray(candidates) && candidates.length > 0
    ? candidates
    : getCandidateApiBaseUrls();

  const tried = [];
  let lastFailureReason = 'Network request failed';

  for (const baseUrl of list) {
    const healthUrl = toHealthUrl(baseUrl);
    tried.push(baseUrl);
    const startedAt = Date.now();

    try {
      const response = await fetchWithTimeout(healthUrl, timeoutMs, fetchImpl);
      if (response && response.ok) {
        let payload = null;
        try {
          payload = typeof response.json === 'function' ? await response.json() : null;
        } catch {
          payload = null;
        }
        apiClient.defaults.baseURL = baseUrl;
        return {
          ok: true,
          baseUrl,
          healthUrl,
          latencyMs: Date.now() - startedAt,
          health: payload,
          tried,
        };
      }
      lastFailureReason = `HTTP ${response?.status || 'ERROR'}`;
    } catch (err) {
      lastFailureReason = err?.message || 'Network request failed';
    }
  }

  const primaryOrigin = toServerOrigin(list[0] || apiClient.defaults.baseURL);
  if (typeof __DEV__ !== 'undefined' && __DEV__) {
    console.warn(`[Nomadix Connectivity] Health check unreachable: ${primaryOrigin} (${lastFailureReason})`);
  }
  return {
    ok: false,
    baseUrl: list[0] || apiClient.defaults.baseURL,
    healthUrl: toHealthUrl(list[0] || apiClient.defaults.baseURL),
    latencyMs: null,
    tried,
    error: 'Unable to connect right now. Please check your internet connection and try again.',
    reason: lastFailureReason,
  };
};

export const formatApiError = (error) => {
  if (error?.response?.data?.error) {
    const errorPayload = error.response.data.error;
    return {
      status: error.response.status || 500,
      code: errorPayload.code || 'UNKNOWN_ERROR',
      message: errorPayload.message || 'An unexpected error occurred',
      details: errorPayload.details || [],
    };
  }

  const rawCode = String(error?.code || '');
  const rawMessage = String(error?.message || 'Network request failed');
  const isUnreachableOrTimeout =
    rawCode === 'ECONNABORTED' ||
    rawCode === 'ERR_NETWORK' ||
    rawCode === 'ETIMEDOUT' ||
    /timeout of \d+ms exceeded/i.test(rawMessage) ||
    /^network error$/i.test(rawMessage.trim());

  if (isUnreachableOrTimeout) {
    const serverOrigin = toServerOrigin(error?.config?.baseURL || apiClient?.defaults?.baseURL);
    if (typeof __DEV__ !== 'undefined' && __DEV__) {
      console.warn(`[Nomadix API] Request unreachable: ${serverOrigin}`);
    }
    return {
      status: 503,
      code: 'SERVER_UNREACHABLE',
      message: 'Unable to connect right now. Please check your internet connection and try again.',
      details: [],
    };
  }

  return {
    status: error?.response?.status || 500,
    code: 'NETWORK_ERROR',
    message: rawMessage || 'Network request failed',
    details: [],
  };
};

const DEFAULT_BASE_URL = resolveApiBaseUrl();

const apiClient = axios.create({
  baseURL: DEFAULT_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 10000,
});

// Request Interceptor: Injects Bearer token when available
apiClient.interceptors.request.use(
  (config) => {
    const token = getAuthToken();
    if (token) {
      config.headers = config.headers || {};
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response Interceptor: Unwraps standard backend { success: true, data } envelope
apiClient.interceptors.response.use(
  (response) => {
    if (response.data && response.data.success && response.data.data !== undefined) {
      return response.data.data;
    }
    return response.data;
  },
  (error) => Promise.reject(formatApiError(error))
);

export default apiClient;
