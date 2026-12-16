import { create } from 'zustand';
import apiClient, {
  setAuthToken,
  clearAuthToken,
  registerRefreshHandler,
} from '../api/client';

function syncGamificationFromUser(user) {
  if (!user || typeof user.xp !== 'number') return;
  try {
    const { useGamificationStore } = require('./gamification.store');
    useGamificationStore.getState().syncXp({
      xp: user.xp,
      level: user.level,
    });
  } catch {
    // Safe fallback
  }
}

function resetSessionStores() {
  const resets = [
    () => require('./social.store').useSocialStore.getState().resetSocialState?.(),
    () => require('./gamification.store').useGamificationStore.getState().resetGamification?.(),
    () => require('./itinerary.store').useItineraryStore.getState().resetItineraries?.(),
    () => require('./memory.store').useMemoryStore.getState().resetMemories?.(),
    () => require('./expense.store').useExpenseStore.getState().resetExpenses?.(),
    () => require('./blueprint.store').useBlueprintStore.getState().resetBlueprints?.(),
    () => require('./payment.store').usePaymentStore.getState().resetPayments?.(),
    () => require('./booking.store').useBookingStore.getState().resetBookings?.(),
    () => require('./notification.store').useNotificationStore.getState().resetNotifications?.(),
    () => require('./support.store').useSupportStore.getState().resetSupport?.(),
  ];
  for (const runReset of resets) {
    try {
      runReset();
    } catch {
      // Safe fallback
    }
  }
}

function notifyConnectivity(isOnline, errMessage = null) {
  try {
    const { useConnectivityStore } = require('./connectivity.store');
    if (isOnline) {
      useConnectivityStore.getState().markOnline();
    } else {
      useConnectivityStore.getState().setOfflineFromError(errMessage);
    }
  } catch {
    // Safe fallback
  }
}

export const useAuthStore = create((set, get) => ({
  user: null,
  accessToken: null,
  refreshToken: null,
  isAuthenticated: false,
  isLoading: false,
  error: null,
  isGuest: false,

  continueAsGuest: () => {
    set({
      user: {
        id: 'guest-' + Date.now(),
        fullName: 'Guest Traveler',
        email: 'guest@nomadix.app',
        role: 'Viewer',
      },
      isAuthenticated: true,
      isGuest: true,
      isLoading: false,
      error: null,
    });
  },

  login: async (email, password) => {
    set({ isLoading: true, error: null });
    try {
      const data = await apiClient.post('/auth/login', { email, password });
      const accessToken = data.accessToken || data.tokens?.accessToken || null;
      const refreshToken = data.refreshToken || data.tokens?.refreshToken || null;

      if (accessToken) {
        setAuthToken(accessToken);
      }

      const rawUser = data.user || null;
      const phoneVal = rawUser ? (rawUser.phoneNumber || rawUser.phone) : null;
      const dobVal = rawUser ? (rawUser.dateOfBirth || rawUser.date_of_birth) : null;
      const mergedUser = rawUser ? {
        ...rawUser,
        ...(phoneVal ? { phone: phoneVal, phoneNumber: phoneVal } : {}),
        ...(dobVal ? { dateOfBirth: dobVal } : {}),
      } : null;

      set({
        user: mergedUser,
        accessToken,
        refreshToken,
        isAuthenticated: true,
        isLoading: false,
      });
      syncGamificationFromUser(mergedUser);
      notifyConnectivity(true);

      return data;
    } catch (err) {
      if (err?.code === 'SERVER_UNREACHABLE') {
        notifyConnectivity(false, err.message);
      }
      set({ error: err.message || 'Login failed', isLoading: false });
      throw err;
    }
  },

  loginWithGoogle: async ({
    code,
    redirectUri,
    idToken,
    accessToken,
    profile = null,
    verifyReal,
  } = {}) => {
    set({ isLoading: true, error: null });
    try {
      const payload = {};
      if (code) payload.code = code;
      if (redirectUri) payload.redirectUri = redirectUri;
      if (idToken) payload.idToken = idToken;
      if (accessToken) payload.accessToken = accessToken;
      if (profile) payload.profile = profile;
      if (verifyReal !== undefined) payload.verifyReal = verifyReal;

      const data = await apiClient.post('/auth/google', payload);
      const jwtAccessToken = data.accessToken || data.tokens?.accessToken || null;
      const refreshToken = data.refreshToken || data.tokens?.refreshToken || null;

      if (jwtAccessToken) {
        setAuthToken(jwtAccessToken);
      }

      const rawUser = data.user || null;
      const phoneVal = rawUser ? rawUser.phoneNumber || rawUser.phone : null;
      const dobVal = rawUser ? rawUser.dateOfBirth || rawUser.date_of_birth : null;
      const mergedUser = rawUser
        ? {
            ...rawUser,
            ...(phoneVal ? { phone: phoneVal, phoneNumber: phoneVal } : {}),
            ...(dobVal ? { dateOfBirth: dobVal } : {}),
          }
        : null;

      set({
        user: mergedUser,
        accessToken: jwtAccessToken,
        refreshToken,
        isAuthenticated: true,
        isGuest: false,
        isLoading: false,
      });
      syncGamificationFromUser(mergedUser);
      notifyConnectivity(true);

      return data;
    } catch (err) {
      if (err?.code === 'SERVER_UNREACHABLE') {
        notifyConnectivity(false, err.message);
      }
      set({ error: err.message || 'Google login failed', isLoading: false });
      throw err;
    }
  },

  sendOtp: async (identifier, type = 'email') => {
    set({ isLoading: true, error: null });
    try {
      const data = await apiClient.post('/auth/send-otp', { identifier, type });
      set({ isLoading: false });
      return data;
    } catch (err) {
      set({ error: err.message || 'Failed to send OTP', isLoading: false });
      throw err;
    }
  },

  verifyOtp: async (identifier, otp) => {
    set({ isLoading: true, error: null });
    try {
      const data = await apiClient.post('/auth/verify-otp', { identifier, otp });
      set({ isLoading: false });
      return data;
    } catch (err) {
      set({ error: err.message || 'Invalid OTP code', isLoading: false });
      throw err;
    }
  },

  verifyFirebaseEmail: async (email) => {
    set({ isLoading: true, error: null });
    try {
      const data = await apiClient.post('/auth/email-verification/verify', { email });
      set({ isLoading: false });
      return data;
    } catch (err) {
      set({
        error: err.message || 'Email has not been verified yet',
        isLoading: false,
      });
      throw err;
    }
  },

  requestPasswordReset: async (phoneNumber) => {
    set({ isLoading: true, error: null });
    try {
      const data = await apiClient.post('/auth/forgot-password/request', { phoneNumber });
      set({ isLoading: false });
      return data;
    } catch (err) {
      set({ error: err.message || 'Unable to send reset code', isLoading: false });
      throw err;
    }
  },

  verifyResetOtp: async (phoneNumber, otp) => {
    set({ isLoading: true, error: null });
    try {
      const data = await apiClient.post('/auth/forgot-password/verify', { phoneNumber, otp });
      set({ isLoading: false });
      return data;
    } catch (err) {
      set({ error: err.message || 'Invalid or expired OTP', isLoading: false });
      throw err;
    }
  },

  resetPassword: async (resetToken, newPassword) => {
    set({ isLoading: true, error: null });
    try {
      const data = await apiClient.post('/auth/forgot-password/reset', {
        resetToken,
        newPassword,
      });
      set({ isLoading: false });
      return data;
    } catch (err) {
      set({ error: err.message || 'Password reset failed', isLoading: false });
      throw err;
    }
  },

  register: async ({
    fullName,
    dateOfBirth,
    phoneNumber,
    email,
    password,
    otp,
    emailVerificationToken,
  }) => {
    set({ isLoading: true, error: null });
    try {
      const payload = { fullName, email, password };
      if (dateOfBirth) payload.dateOfBirth = dateOfBirth;
      if (phoneNumber) payload.phoneNumber = phoneNumber;
      if (otp) payload.otp = otp;
      if (emailVerificationToken) payload.emailVerificationToken = emailVerificationToken;
      const data = await apiClient.post('/auth/register', payload);
      const accessToken = data.accessToken || data.tokens?.accessToken || null;
      const refreshToken = data.refreshToken || data.tokens?.refreshToken || null;

      if (accessToken) {
        setAuthToken(accessToken);
      }

      const rawUser = data.user || null;
      const phoneVal = rawUser ? (rawUser.phoneNumber || rawUser.phone || phoneNumber) : phoneNumber;
      const dobVal = rawUser ? (rawUser.dateOfBirth || rawUser.date_of_birth || dateOfBirth) : dateOfBirth;
      const mergedUser = rawUser ? {
        ...rawUser,
        ...(phoneVal ? { phone: phoneVal, phoneNumber: phoneVal } : {}),
        ...(dobVal ? { dateOfBirth: dobVal } : {}),
      } : null;

      set({
        user: mergedUser,
        accessToken,
        refreshToken,
        isAuthenticated: true,
        isLoading: false,
      });
      syncGamificationFromUser(mergedUser);

      return data;
    } catch (err) {
      set({ error: err.message || 'Registration failed', isLoading: false });
      throw err;
    }
  },

  refreshSession: async () => {
    const { refreshToken, isGuest } = get();
    if (!refreshToken || isGuest) return null;
    try {
      const data = await apiClient.post('/auth/refresh', { refreshToken });
      const nextAccess = data?.accessToken || data?.tokens?.accessToken || null;
      const nextRefresh = data?.refreshToken || data?.tokens?.refreshToken || refreshToken;
      if (!nextAccess) return null;

      setAuthToken(nextAccess);
      set((state) => ({
        accessToken: nextAccess,
        refreshToken: nextRefresh,
        user: data?.user ? { ...state.user, ...data.user } : state.user,
      }));
      return nextAccess;
    } catch {
      return null;
    }
  },

  fetchCurrentUser: async () => {
    const { accessToken, isGuest } = get();
    if (!accessToken || isGuest) return get().user;
    try {
      const res = await apiClient.get('/auth/me');
      const rawUser = res?.user || null;
      if (!rawUser) return get().user;
      const phoneVal = rawUser.phoneNumber || rawUser.phone || rawUser.phone_number || null;
      const dobVal = rawUser.dateOfBirth || rawUser.date_of_birth || null;
      const avatarVal = rawUser.avatarUrl ?? rawUser.avatar_url ?? null;
      const mergedUser = {
        ...(get().user || {}),
        ...rawUser,
        phone: phoneVal,
        phoneNumber: phoneVal,
        dateOfBirth: dobVal,
        avatarUrl: avatarVal,
      };
      set({ user: mergedUser });
      syncGamificationFromUser(mergedUser);
      return mergedUser;
    } catch {
      return get().user;
    }
  },

  updateProfile: async (updates) => {
    const { avatarFileData, ...rest } = updates || {};
    const prevUser = get().user;
    const normalized = {
      ...rest,
      ...(rest?.phone && !rest?.phoneNumber ? { phoneNumber: rest.phone } : {}),
      ...(rest?.phoneNumber && !rest?.phone ? { phone: rest.phoneNumber } : {}),
      ...(avatarFileData && !rest?.avatarUrl ? { avatarUrl: avatarFileData } : {}),
    };
    set((state) => ({
      user: state.user ? { ...state.user, ...normalized } : normalized,
    }));

    const { accessToken, isGuest } = get();
    if (accessToken && !isGuest) {
      try {
        const payload = {
          ...(normalized.fullName !== undefined ? { fullName: normalized.fullName } : {}),
          ...(normalized.phoneNumber !== undefined || normalized.phone !== undefined
            ? { phoneNumber: normalized.phoneNumber || normalized.phone }
            : {}),
          ...(normalized.dateOfBirth !== undefined ? { dateOfBirth: normalized.dateOfBirth } : {}),
          ...(rest.avatarUrl !== undefined ? { avatarUrl: rest.avatarUrl } : {}),
          ...(avatarFileData ? { avatarFileData } : {}),
        };
        const res = await apiClient.put(
          '/auth/profile',
          payload,
          avatarFileData ? { timeout: 45000 } : undefined
        );
        if (res?.user) {
          set((state) => ({
            user: { ...state.user, ...res.user },
          }));
          return res.user;
        }
      } catch (err) {
        if (avatarFileData) {
          // Never silently pretend an avatar upload succeeded when backend rejected/timed out
          set({ user: prevUser });
          throw err;
        }
        // Keep optimistic local update for offline text edits
      }
    }
    return get().user;
  },

  changePassword: async (currentPassword, newPassword) => {
    return true;
  },

  logout: () => {
    try {
      const notifStore = require('./notification.store').useNotificationStore;
      if (notifStore?.getState?.()?.registeredPushToken) {
        Promise.resolve(notifStore.getState().unregisterPushToken?.()).catch(() => {});
      }
    } catch {
      // Safe fallback
    }
    try {
      const { clearAllOfflineCaches } = require('../utils/offlineCache.util');
      Promise.resolve(clearAllOfflineCaches()).catch(() => {});
    } catch {
      // Safe fallback
    }
    clearAuthToken();
    resetSessionStores();
    set({
      user: null,
      accessToken: null,
      refreshToken: null,
      isAuthenticated: false,
      isGuest: false,
      isLoading: false,
      error: null,
    });
  },
}));

if (typeof registerRefreshHandler === 'function') {
  registerRefreshHandler(() => useAuthStore.getState().refreshSession());
}
