import { create } from 'zustand';
import apiClient from '../api/client';
import { hasValidPrivateSession } from './auth.store';

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  message: string;
  read: boolean;
  metadata?: Record<string, unknown>;
  createdAt?: string;
  timestamp?: string;
}

export interface PendingNavTarget {
  screen: 'plan' | 'profile' | 'flights' | 'hotels' | 'explore';
  tripId?: string | null;
  subTab?: string | null;
  modal?: 'tickets' | 'bookings' | 'support' | null;
  ticketId?: string | null;
}

function formatRelative(iso?: string): string {
  if (!iso) return 'Just now';
  const ms = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(ms) || ms < 45_000) return 'Just now';
  const mins = Math.floor(ms / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

function normalize(raw: Partial<NotificationItem> = {}): NotificationItem {
  return {
    id: raw.id || `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type: String(raw.type || 'INFO').toUpperCase(),
    title: raw.title || 'Notification',
    message: raw.message || '',
    read: Boolean(raw.read),
    metadata: raw.metadata || {},
    createdAt: raw.createdAt || new Date().toISOString(),
    timestamp: raw.timestamp || formatRelative(raw.createdAt),
  };
}

interface NotificationState {
  notifications: NotificationItem[];
  unreadCount: number;
  activeBanner: NotificationItem | null;
  isLoading: boolean;
  pendingNavigationTarget: PendingNavTarget | null;
  fetchNotifications: () => Promise<NotificationItem[]>;
  addNotification: (item: Partial<NotificationItem>, showBanner?: boolean) => NotificationItem;
  handleIncomingNotification: (payload: Partial<NotificationItem>) => NotificationItem | null;
  createNotification: (payload: Partial<NotificationItem>) => NotificationItem;
  markAsRead: (id: string) => void;
  markAllAsRead: () => void;
  dismissBanner: () => void;
  setPendingNavigationTarget: (target: PendingNavTarget | null) => void;
  clearPendingNavigationTarget: () => void;
  resetNotifications: () => void;
}

export const useNotificationStore = create<NotificationState>((set, get) => ({
  notifications: [],
  unreadCount: 0,
  activeBanner: null,
  isLoading: false,
  pendingNavigationTarget: null,

  dismissBanner: () => set({ activeBanner: null }),

  setPendingNavigationTarget: (target) => set({ pendingNavigationTarget: target || null }),
  clearPendingNavigationTarget: () => set({ pendingNavigationTarget: null }),

  fetchNotifications: async () => {
    if (!hasValidPrivateSession()) {
      set({ isLoading: false });
      return get().notifications;
    }
    set({ isLoading: true });
    try {
      const res = (await apiClient.get('/notifications')) as {
        notifications?: Partial<NotificationItem>[];
      };
      const list = Array.isArray(res?.notifications) ? res.notifications.map(normalize) : [];
      set({
        notifications: list,
        unreadCount: list.filter((n) => !n.read).length,
        isLoading: false,
      });
      return list;
    } catch {
      set({ isLoading: false });
      return get().notifications;
    }
  },

  addNotification: (raw, showBanner = true) => {
    const item = normalize({ read: false, ...raw });
    set((state) => {
      if (state.notifications.some((n) => n.id === item.id)) return state;
      const updated = [item, ...state.notifications].slice(0, 100);
      return {
        notifications: updated,
        unreadCount: updated.filter((n) => !n.read).length,
        activeBanner: showBanner ? item : state.activeBanner,
      };
    });
    return item;
  },

  handleIncomingNotification: (payload) => {
    if (!payload || (!payload.title && !payload.message)) return null;
    return get().addNotification({ ...payload, read: false, timestamp: 'Just now' }, true);
  },

  createNotification: (payload) => {
    const optimistic = get().addNotification(
      { ...payload, id: payload.id || `local-${Date.now()}`, read: false, timestamp: 'Just now' },
      true
    );
    apiClient
      .post('/notifications', {
        type: optimistic.type,
        title: optimistic.title,
        message: optimistic.message,
        metadata: optimistic.metadata || {},
      })
      .catch(() => {});
    return optimistic;
  },

  markAsRead: (id) => {
    set((state) => {
      const updated = state.notifications.map((n) => (n.id === id ? { ...n, read: true } : n));
      return {
        notifications: updated,
        unreadCount: updated.filter((n) => !n.read).length,
        activeBanner: state.activeBanner?.id === id ? null : state.activeBanner,
      };
    });
    if (id && !String(id).startsWith('local-')) {
      apiClient.patch(`/notifications/${encodeURIComponent(id)}/read`).catch(() => {});
    }
  },

  markAllAsRead: () => {
    set((state) => ({
      notifications: state.notifications.map((n) => ({ ...n, read: true })),
      unreadCount: 0,
      activeBanner: null,
    }));
    apiClient.patch('/notifications/read-all').catch(() => {});
  },

  resetNotifications: () =>
    set({
      notifications: [],
      unreadCount: 0,
      activeBanner: null,
      isLoading: false,
      pendingNavigationTarget: null,
    }),
}));
