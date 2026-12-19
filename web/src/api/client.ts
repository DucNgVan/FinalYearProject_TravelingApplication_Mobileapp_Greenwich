import axios from 'axios';

export function resolveApiBaseUrl(): string {
  const envUrl =
    (import.meta.env.VITE_API_URL as string | undefined) ||
    (import.meta.env.VITE_API_BASE_URL as string | undefined);
  if (envUrl && envUrl.trim()) {
    return envUrl.trim().replace(/\/+$/, '');
  }
  return 'http://localhost:5001/api/v1';
}

export function resolveServerOrigin(apiBaseUrl = resolveApiBaseUrl()): string {
  return String(apiBaseUrl).replace(/\/api\/v1\/?$/, '');
}

const apiClient = axios.create({
  baseURL: resolveApiBaseUrl(),
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
});

let unauthorizedHandler: (() => void) | null = null;
export function registerUnauthorizedHandler(fn: (() => void) | null) {
  unauthorizedHandler = fn;
}

let refreshHandler: (() => Promise<string | null>) | null = null;
let inflightRefresh: Promise<string | null> | null = null;

export function registerRefreshHandler(fn: (() => Promise<string | null>) | null) {
  refreshHandler = fn;
  inflightRefresh = null;
}

export function setAuthToken(token: string | null) {
  if (token) {
    apiClient.defaults.headers.common.Authorization = `Bearer ${token}`;
  } else {
    delete apiClient.defaults.headers.common.Authorization;
  }
}

export function clearAuthToken() {
  delete apiClient.defaults.headers.common.Authorization;
}

apiClient.interceptors.response.use(
  (response) => {
    const body = response?.data;
    if (body && typeof body === 'object' && 'success' in body && 'data' in body) {
      return body.data;
    }
    return body;
  },
  async (error) => {
    const status = error?.response?.status;
    const reqConfig = error?.config as
      | (Record<string, unknown> & {
          url?: string;
          headers?: Record<string, string>;
          _nxRetried?: boolean;
        })
      | undefined;
    const reqUrl = String(reqConfig?.url || '');
    const isAuthRoute =
      reqUrl.includes('/auth/login') ||
      reqUrl.includes('/auth/register') ||
      reqUrl.includes('/auth/refresh');

    if (status === 401 && !isAuthRoute) {
      if (refreshHandler && reqConfig && !reqConfig._nxRetried) {
        reqConfig._nxRetried = true;
        try {
          if (!inflightRefresh) {
            inflightRefresh = Promise.resolve(refreshHandler()).finally(() => {
              inflightRefresh = null;
            });
          }
          const freshToken = await inflightRefresh;
          if (freshToken) {
            setAuthToken(freshToken);
            reqConfig.headers = {
              ...(reqConfig.headers || {}),
              Authorization: `Bearer ${freshToken}`,
            };
            return apiClient.request(reqConfig);
          }
        } catch {
          // Fall through to unauthorizedHandler
        }
      }
      unauthorizedHandler?.();
    }
    const respErr = error?.response?.data?.error;
    if (respErr) {
      const normalized = new Error(respErr.message || 'Request failed') as Error & {
        code?: string;
        statusCode?: number;
        existingTicketId?: string;
        data?: Record<string, unknown>;
      };
      normalized.code = respErr.code || 'API_ERROR';
      normalized.statusCode = error?.response?.status;
      if (respErr.existingTicketId) normalized.existingTicketId = respErr.existingTicketId;
      if (error?.response?.data?.data !== undefined) {
        normalized.data = error.response.data.data;
      }
      return Promise.reject(normalized);
    }

    if (!error?.response) {
      const netErr = new Error(
        'Unable to connect right now. Please check your internet connection and try again.'
      ) as Error & { code?: string };
      netErr.code = 'SERVER_UNREACHABLE';
      return Promise.reject(netErr);
    }

    return Promise.reject(error);
  }
);

export async function probeServerHealth(options: {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
} = {}): Promise<{ ok: boolean; baseUrl: string; latencyMs: number | null; error?: string }> {
  const fetchFn = options.fetchImpl || globalThis.fetch;
  const baseUrl = apiClient.defaults.baseURL || resolveApiBaseUrl();
  const origin = resolveServerOrigin(baseUrl);
  const startedAt = Date.now();

  try {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller
      ? setTimeout(() => controller.abort(), options.timeoutMs || 7000)
      : null;

    const res = await fetchFn(`${origin}/health`, {
      method: 'GET',
      signal: controller?.signal,
    });
    if (timer) clearTimeout(timer);

    if (!res.ok) {
      return {
        ok: false,
        baseUrl,
        latencyMs: null,
        error: `Server responded with HTTP ${res.status}`,
      };
    }

    const body = await res.json().catch(() => ({}));
    if (body?.status === 'UP' || res.ok) {
      return { ok: true, baseUrl, latencyMs: Date.now() - startedAt };
    }
    return { ok: false, baseUrl, latencyMs: null, error: 'Health check failed' };
  } catch (err: unknown) {
    const rawMsg = String((err as Error)?.message || '');
    const isAbort =
      (err as Error)?.name === 'AbortError' || /abort/i.test(rawMsg);
    return {
      ok: false,
      baseUrl,
      latencyMs: null,
      error: isAbort
        ? `Server health check timed out (${origin}). Please ensure backend is running on port 5001.`
        : rawMsg || `Cannot connect to ${origin}`,
    };
  }
}

export default apiClient;
