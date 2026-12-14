import { create } from 'zustand';
import apiClient from '../api/client';
import { isValidExpoPushToken } from '../utils/pushNotifications.util';

const DEFAULT_NOTIFICATIONS = [];

function formatRelativeTimestamp(isoOrLabel) {
  if (!isoOrLabel) return 'Just now';
  const str = String(isoOrLabel);
  if (!str.includes('T') && !str.includes('-')) return str;
  const ms = Date.now() - new Date(str).getTime();
  if (Number.isNaN(ms) || ms < 45_000) return 'Just now';
  const mins = Math.floor(ms / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

function normalizeNotificationItem(raw = {}) {
  return {
    id: raw.id || `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: raw.title || 'Notification',
    message: raw.message || '',
    type: String(raw.type || 'INFO').toUpperCase(),
    read: Boolean(raw.read),
    metadata: raw.metadata || {},
    createdAt: raw.createdAt || new Date().toISOString(),
    timestamp: raw.timestamp || formatRelativeTimestamp(raw.createdAt),
  };
}

export const useNotificationStore = create((set, get) => ({
  notifications: DEFAULT_NOTIFICATIONS,
  unreadCount: 0,
  activeBanner: null,
  isLoading: false,
  registeredPushToken: null,
  pendingNavigationTarget: null,

  setPendingNavigationTarget: (target) => {
    set({ pendingNavigationTarget: target || null });
  },

  clearPendingNavigationTarget: () => {
    set({ pendingNavigationTarget: null });
  },

  dismissBanner: () => {
    set({ activeBanner: null });
  },

  fetchNotifications: async () => {
    set({ isLoading: true });
    try {
      const res = await apiClient.get('/notifications');
      const payload = res?.data || res || {};
      const list = Array.isArray(payload.notifications)
        ? payload.notifications.map(normalizeNotificationItem)
        : [];
      set({
        notifications: list,
        unreadCount: list.filter((n) => !n.read).length,
        isLoading: false,
      });
      return list;
    } catch (_) {
      set({ isLoading: false });
      return get().notifications;
    }
  },

  markAllAsRead: () => {
    set((state) => ({
      notifications: state.notifications.map((n) => ({ ...n, read: true })),
      unreadCount: 0,
      activeBanner: null,
    }));
    Promise.resolve(apiClient.patch?.('/notifications/read-all')).catch(() => {});
  },

  markAsRead: (id) => {
    set((state) => {
      const updated = state.notifications.map((n) =>
        n.id === id ? { ...n, read: true } : n
      );
      return {
        notifications: updated,
        unreadCount: updated.filter((n) => !n.read).length,
        activeBanner: state.activeBanner?.id === id ? null : state.activeBanner,
      };
    });
    if (id && !String(id).startsWith('local-')) {
      Promise.resolve(apiClient.patch?.(`/notifications/${encodeURIComponent(id)}/read`)).catch(
        () => {}
      );
    }
  },

  addNotification: (notification, options = {}) => {
    const { showBanner = true } = options;
    const newItem = normalizeNotificationItem({
      read: false,
      ...notification,
    });
    set((state) => {
      if (state.notifications.some((n) => n.id === newItem.id)) {
        return state;
      }
      const updated = [newItem, ...state.notifications].slice(0, 100);
      return {
        notifications: updated,
        unreadCount: updated.filter((n) => !n.read).length,
        activeBanner: showBanner ? newItem : state.activeBanner,
      };
    });
    return newItem;
  },

  handleIncomingNotification: (payload) => {
    if (!payload || (!payload.title && !payload.message)) return null;
    return get().addNotification(
      {
        ...payload,
        read: false,
        timestamp: 'Just now',
      },
      { showBanner: true }
    );
  },

  createNotification: (notification) => {
    const tempId = notification?.id || `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const optimistic = get().addNotification(
      {
        ...notification,
        id: tempId,
        read: false,
        timestamp: 'Just now',
      },
      { showBanner: true }
    );

    // Best-effort persist to MongoDB backend so notification survives app restarts
    Promise.resolve(
      apiClient.post?.('/notifications', {
        type: optimistic.type,
        title: optimistic.title,
        message: optimistic.message,
        metadata: optimistic.metadata || {},
      })
    )
      .then((res) => {
        const persisted = res?.data || res;
        if (persisted?.id && persisted.id !== tempId) {
          set((state) => {
            const withoutDup = state.notifications.filter((n) => n.id !== persisted.id);
            const replaced = withoutDup.map((n) =>
              n.id === tempId ? normalizeNotificationItem({ ...n, ...persisted }) : n
            );
            return {
              notifications: replaced,
              unreadCount: replaced.filter((n) => !n.read).length,
            };
          });
        }
      })
      .catch(() => {});

    return optimistic;
  },

  registerPushToken: async (token, platform = 'unknown', deviceName = '') => {
    if (!isValidExpoPushToken(token)) {
      return { registered: false, reason: 'INVALID_PUSH_TOKEN' };
    }
    const cleanToken = token.trim();
    try {
      await apiClient.post('/notifications/push-token', {
        token: cleanToken,
        platform,
        deviceName,
      });
      set({ registeredPushToken: cleanToken });
      return { registered: true, token: cleanToken, platform };
    } catch (err) {
      return { registered: false, error: err?.message || 'Push registration failed' };
    }
  },

  unregisterPushToken: async (explicitToken = null) => {
    const tokenToRemove = explicitToken || get().registeredPushToken;
    set({ registeredPushToken: null });
    if (!tokenToRemove) return { removed: false };
    try {
      await apiClient.delete('/notifications/push-token', {
        data: { token: tokenToRemove },
      });
      return { removed: true };
    } catch {
      return { removed: false };
    }
  },

  resetNotifications: () => {
    set({
      notifications: DEFAULT_NOTIFICATIONS,
      unreadCount: 0,
      activeBanner: null,
      isLoading: false,
      registeredPushToken: null,
      pendingNavigationTarget: null,
    });
  },
}));
