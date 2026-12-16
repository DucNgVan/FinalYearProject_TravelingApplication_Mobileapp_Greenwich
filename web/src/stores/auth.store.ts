import { create } from 'zustand';
import apiClient, {
  setAuthToken,
  clearAuthToken,
  registerUnauthorizedHandler,
  registerRefreshHandler,
} from '../api/client';
import { disconnectSocket } from '../realtime/socket';
import { clearAllOfflineCaches } from '../utils/offlineCache';
import { useNotificationStore } from './notification.store';

export interface AuthUser {
  id: string;
  fullName: string;
  email: string;
  role?: string;
  phoneNumber?: string;
  phone?: string;
  dateOfBirth?: string;
  avatarUrl?: string | null;
  xp?: number;
  level?: number;
}

const SESSION_KEY = 'nomadix_web_auth_v1';

// Registry allowing feature stores (W2-W5) to register automatic privacy wipe on logout
const logoutResetCallbacks = new Set<() => void>();
export function registerSessionReset(fn: () => void) {
  logoutResetCallbacks.add(fn);
}

export function isJwtExpired(token: string | null | undefined, leewaySeconds = 30): boolean {
  if (!token || !String(token).trim()) return true;
  const parts = String(token).split('.');
  if (parts.length !== 3) return false; // Non-JWT test stub token
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const decoded = JSON.parse(atob(padded)) as { exp?: number };
    if (typeof decoded?.exp !== 'number') return false;
    return decoded.exp * 1000 <= Date.now() + leewaySeconds * 1000;
  } catch {
    return true;
  }
}

export function hasValidPrivateSession(): boolean {
  const st = useAuthStore.getState();
  if (!st.isAuthenticated || st.isGuest) return false;
  if (!st.accessToken) return false;
  return !isJwtExpired(st.accessToken);
}

function loadSavedSession(): {
  user: AuthUser | null;
  accessToken: string | null;
  refreshToken: string | null;
  isAuthenticated: boolean;
  isGuest: boolean;
  needsRefresh: boolean;
} {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) {
      return {
        user: null,
        accessToken: null,
        refreshToken: null,
        isAuthenticated: false,
        isGuest: false,
        needsRefresh: false,
      };
    }
    const parsed = JSON.parse(raw);
    const isGuest = Boolean(parsed?.isGuest);
    if (isGuest) {
      clearAuthToken();
      return {
        user: parsed?.user || null,
        accessToken: null,
        refreshToken: null,
        isAuthenticated: Boolean(parsed?.isAuthenticated && parsed?.user),
        isGuest: true,
        needsRefresh: false,
      };
    }

    const savedAccess = parsed?.accessToken || null;
    const savedRefresh = parsed?.refreshToken || null;

    if (savedAccess && isJwtExpired(savedAccess)) {
      clearAuthToken();
      if (savedRefresh && parsed?.user) {
        return {
          user: parsed.user,
          accessToken: null,
          refreshToken: savedRefresh,
          isAuthenticated: true,
          isGuest: false,
          needsRefresh: true,
        };
      }
      localStorage.removeItem(SESSION_KEY);
      return {
        user: null,
        accessToken: null,
        refreshToken: null,
        isAuthenticated: false,
        isGuest: false,
        needsRefresh: false,
      };
    }

    if (savedAccess) {
      setAuthToken(savedAccess);
    }
    return {
      user: parsed?.user || null,
      accessToken: savedAccess,
      refreshToken: savedRefresh,
      isAuthenticated: Boolean(parsed?.isAuthenticated && parsed?.user && savedAccess),
      isGuest: false,
      needsRefresh: false,
    };
  } catch {
    return {
      user: null,
      accessToken: null,
      refreshToken: null,
      isAuthenticated: false,
      isGuest: false,
      needsRefresh: false,
    };
  }
}

function persistSession(state: {
  user: AuthUser | null;
  accessToken: string | null;
  refreshToken: string | null;
  isAuthenticated: boolean;
  isGuest: boolean;
}) {
  try {
    if (!state.isAuthenticated) {
      localStorage.removeItem(SESSION_KEY);
      return;
    }
    localStorage.setItem(SESSION_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage errors
  }
}

interface AuthState {
  user: AuthUser | null;
  accessToken: string | null;
  refreshToken: string | null;
  isAuthenticated: boolean;
  isGuest: boolean;
  needsRefresh: boolean;
  sessionExpired: boolean;
  isLoading: boolean;
  error: string | null;
  refreshSession: () => Promise<string | null>;
  login: (email: string, password: string) => Promise<unknown>;
  register: (payload: {
    fullName: string;
    email: string;
    password: string;
    phoneNumber?: string;
    dateOfBirth?: string;
    otp?: string;
    emailVerificationToken?: string;
  }) => Promise<unknown>;
  sendOtp: (identifier: string, type?: 'email' | 'phone') => Promise<unknown>;
  verifyOtp: (identifier: string, otp: string) => Promise<boolean>;
  verifyFirebaseEmail: (email: string) => Promise<{
    verified: boolean;
    email: string;
    verificationToken: string;
  }>;
  loginWithGoogle: (payload: {
    code?: string;
    redirectUri?: string;
    idToken?: string;
    accessToken?: string;
  }) => Promise<unknown>;
  updateProfile: (
    patch: Partial<AuthUser> & { avatarFileData?: string }
  ) => Promise<AuthUser | null>;
  fetchCurrentUser: () => Promise<AuthUser | null>;
  syncUserStats: (patch: Partial<AuthUser>) => void;
  continueAsGuest: () => void;
  logout: () => void;
  clearError: () => void;
}

const initial = loadSavedSession();

export const useAuthStore = create<AuthState>((set, get) => ({
  ...initial,
  sessionExpired: false,
  isLoading: false,
  error: null,

  clearError: () => set({ error: null }),

  refreshSession: async () => {
    const { refreshToken, isGuest } = get();
    if (isGuest || !refreshToken) {
      if (get().needsRefresh) {
        get().logout();
      }
      return null;
    }
    try {
      const data = (await apiClient.post('/auth/refresh', { refreshToken })) as {
        user?: AuthUser;
        accessToken?: string;
        refreshToken?: string;
      };
      const nextAccess = data?.accessToken || null;
      const nextRefresh = data?.refreshToken || refreshToken;
      if (!nextAccess) {
        get().logout();
        return null;
      }
      setAuthToken(nextAccess);
      const mergedUser = data?.user ? { ...(get().user || {}), ...data.user } : get().user;
      const nextState = {
        user: mergedUser,
        accessToken: nextAccess,
        refreshToken: nextRefresh,
        isAuthenticated: true,
        isGuest: false,
      };
      persistSession(nextState);
      set({ ...nextState, needsRefresh: false, sessionExpired: false, error: null });
      return nextAccess;
    } catch {
      get().logout();
      return null;
    }
  },

  syncUserStats: (patch) => {
    const current = get().user;
    if (!current) return;
    const merged = { ...current, ...patch };
    set({ user: merged });
    persistSession({
      user: merged,
      accessToken: get().accessToken,
      refreshToken: get().refreshToken,
      isAuthenticated: get().isAuthenticated,
      isGuest: get().isGuest,
    });
  },

  continueAsGuest: () => {
    const guestState = {
      user: {
        id: `guest-${Date.now()}`,
        fullName: 'Guest Traveler',
        email: 'guest@nomadix.app',
        role: 'VIEWER',
      },
      accessToken: null,
      refreshToken: null,
      isAuthenticated: true,
      isGuest: true,
    };
    persistSession(guestState);
    set({ ...guestState, isLoading: false, error: null });
  },

  login: async (email, password) => {
    set({ isLoading: true, error: null });
    try {
      const data = (await apiClient.post('/auth/login', {
        email: email.trim(),
        password,
      })) as {
        user?: AuthUser & { phone_number?: string; date_of_birth?: string; avatar_url?: string };
        accessToken?: string;
        refreshToken?: string;
        tokens?: { accessToken?: string; refreshToken?: string };
      };

      const accessToken = data?.accessToken || data?.tokens?.accessToken || null;
      const refreshToken = data?.refreshToken || data?.tokens?.refreshToken || null;
      if (accessToken) setAuthToken(accessToken);

      const rawUser = data?.user || null;
      const mergedUser: AuthUser | null = rawUser
        ? {
            ...rawUser,
            phoneNumber: rawUser.phoneNumber || rawUser.phone || rawUser.phone_number,
            phone: rawUser.phone || rawUser.phoneNumber || rawUser.phone_number,
            dateOfBirth: rawUser.dateOfBirth || rawUser.date_of_birth,
            avatarUrl: rawUser.avatarUrl || rawUser.avatar_url || null,
          }
        : null;

      const nextState = {
        user: mergedUser,
        accessToken,
        refreshToken,
        isAuthenticated: true,
        isGuest: false,
      };
      persistSession(nextState);
      set({ ...nextState, needsRefresh: false, sessionExpired: false, isLoading: false, error: null });
      return data;
    } catch (err: unknown) {
      const msg = (err as Error)?.message || 'Invalid email or password';
      set({ isLoading: false, error: msg });
      throw err;
    }
  },

  register: async (payload) => {
    set({ isLoading: true, error: null });
    try {
      const data = (await apiClient.post('/auth/register', {
        ...payload,
        role: 'TRAVELER',
      })) as {
        user?: AuthUser;
        accessToken?: string;
        refreshToken?: string;
        tokens?: { accessToken?: string; refreshToken?: string };
      };
      const accessToken = data?.accessToken || data?.tokens?.accessToken || null;
      const refreshToken = data?.refreshToken || data?.tokens?.refreshToken || null;
      if (accessToken) setAuthToken(accessToken);

      const nextState = {
        user: data?.user || null,
        accessToken,
        refreshToken,
        isAuthenticated: true,
        isGuest: false,
      };
      persistSession(nextState);
      set({ ...nextState, needsRefresh: false, sessionExpired: false, isLoading: false, error: null });
      return data;
    } catch (err: unknown) {
      const msg = (err as Error)?.message || 'Registration failed';
      set({ isLoading: false, error: msg });
      throw err;
    }
  },

  sendOtp: async (identifier, type = 'email') => {
    return apiClient.post('/auth/send-otp', { identifier, type });
  },

  verifyOtp: async (identifier, otp) => {
    await apiClient.post('/auth/verify-otp', { identifier, otp });
    return true;
  },

  verifyFirebaseEmail: async (email) => {
    return (await apiClient.post('/auth/email-verification/verify', { email })) as {
      verified: boolean;
      email: string;
      verificationToken: string;
    };
  },

  loginWithGoogle: async ({ code, redirectUri, idToken, accessToken }) => {
    set({ isLoading: true, error: null });
    try {
      const data = (await apiClient.post('/auth/google', {
        ...(code ? { code } : {}),
        ...(redirectUri ? { redirectUri } : {}),
        ...(idToken ? { idToken } : {}),
        ...(accessToken ? { accessToken } : {}),
      })) as {
        user?: AuthUser & { phone_number?: string; date_of_birth?: string; avatar_url?: string };
        accessToken?: string;
        refreshToken?: string;
        tokens?: { accessToken?: string; refreshToken?: string };
      };
      const jwt = data?.accessToken || data?.tokens?.accessToken || null;
      const refresh = data?.refreshToken || data?.tokens?.refreshToken || null;
      if (jwt) setAuthToken(jwt);

      const rawUser = data?.user || null;
      const mergedUser: AuthUser | null = rawUser
        ? {
            ...rawUser,
            phoneNumber: rawUser.phoneNumber || rawUser.phone || rawUser.phone_number,
            phone: rawUser.phone || rawUser.phoneNumber || rawUser.phone_number,
            dateOfBirth: rawUser.dateOfBirth || rawUser.date_of_birth,
            avatarUrl: rawUser.avatarUrl || rawUser.avatar_url || null,
          }
        : null;

      const nextState = {
        user: mergedUser,
        accessToken: jwt,
        refreshToken: refresh,
        isAuthenticated: true,
        isGuest: false,
      };
      persistSession(nextState);
      set({ ...nextState, needsRefresh: false, sessionExpired: false, isLoading: false, error: null });
      return data;
    } catch (err: unknown) {
      set({ isLoading: false, error: (err as Error)?.message || 'Google sign-in failed' });
      throw err;
    }
  },

  fetchCurrentUser: async () => {
    const { accessToken, isGuest } = get();
    if (isGuest || !accessToken) return get().user;
    try {
      const res = (await apiClient.get('/auth/me')) as {
        user?: AuthUser & { phone_number?: string; date_of_birth?: string; avatar_url?: string };
      };
      const rawUser = res?.user;
      if (!rawUser) return get().user;
      const phoneVal = rawUser.phoneNumber || rawUser.phone || rawUser.phone_number;
      const merged: AuthUser = {
        ...(get().user || ({} as AuthUser)),
        ...rawUser,
        phoneNumber: phoneVal,
        phone: phoneVal,
        dateOfBirth: rawUser.dateOfBirth || rawUser.date_of_birth,
        avatarUrl: rawUser.avatarUrl ?? rawUser.avatar_url ?? null,
      };
      set({ user: merged });
      persistSession({
        user: merged,
        accessToken: get().accessToken,
        refreshToken: get().refreshToken,
        isAuthenticated: get().isAuthenticated,
        isGuest: get().isGuest,
      });
      return merged;
    } catch {
      return get().user;
    }
  },

  updateProfile: async (patch) => {
    const current = get().user;
    if (!current) return null;
    const prevUser = current;
    const { avatarFileData, ...displayPatch } = patch;
    const optimistic: AuthUser = {
      ...current,
      ...displayPatch,
      ...(avatarFileData && !displayPatch.avatarUrl ? { avatarUrl: avatarFileData } : {}),
    };
    set({ user: optimistic });
    persistSession({
      user: optimistic,
      accessToken: get().accessToken,
      refreshToken: get().refreshToken,
      isAuthenticated: get().isAuthenticated,
      isGuest: get().isGuest,
    });
    if (!get().isGuest) {
      try {
        const res = (await apiClient.put(
          '/auth/profile',
          patch,
          avatarFileData ? { timeout: 45000 } : undefined
        )) as { user?: AuthUser };
        const updated = res?.user ? { ...optimistic, ...res.user } : optimistic;
        set({ user: updated });
        persistSession({
          user: updated,
          accessToken: get().accessToken,
          refreshToken: get().refreshToken,
          isAuthenticated: get().isAuthenticated,
          isGuest: get().isGuest,
        });
        return updated;
      } catch (err) {
        if (avatarFileData) {
          set({ user: prevUser });
          persistSession({
            user: prevUser,
            accessToken: get().accessToken,
            refreshToken: get().refreshToken,
            isAuthenticated: get().isAuthenticated,
            isGuest: get().isGuest,
          });
          throw err;
        }
        return optimistic;
      }
    }
    return optimistic;
  },

  logout: () => {
    disconnectSocket();
    clearAuthToken();
    clearAllOfflineCaches();
    useNotificationStore.getState().resetNotifications();
    logoutResetCallbacks.forEach((resetFn) => {
      try {
        resetFn();
      } catch {
        // Safe fallback
      }
    });
    try {
      localStorage.removeItem(SESSION_KEY);
    } catch {
      // Ignore
    }
    set({
      user: null,
      accessToken: null,
      refreshToken: null,
      isAuthenticated: false,
      isGuest: false,
      needsRefresh: false,
      sessionExpired: false,
      isLoading: false,
      error: null,
    });
  },
}));

registerRefreshHandler(() => useAuthStore.getState().refreshSession());

registerUnauthorizedHandler(() => {
  const st = useAuthStore.getState();
  if (st.isAuthenticated && !st.isGuest) {
    useAuthStore.setState({ sessionExpired: true });
  }
});
