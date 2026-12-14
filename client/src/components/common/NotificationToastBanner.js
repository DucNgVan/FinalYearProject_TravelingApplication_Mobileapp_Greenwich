import React, { useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Image, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNotificationStore } from '../../stores/notification.store';
import { useThemeStore } from '../../stores/theme.store';
import LucideIcon from './LucideIcon';

const POPUP_DURATION_MS = 10000; // 10 seconds iPhone-style heads-up banner

function getBannerMeta(type) {
  switch (String(type || 'INFO').toUpperCase()) {
    case 'CHAT':
      return {
        label: 'MESSAGES',
        icon: 'message-circle',
        color: '#0284C7',
        bg: 'rgba(2, 132, 199, 0.14)',
      };
    case 'FLIGHT':
      return {
        label: 'FLIGHT ALERT',
        icon: 'plane',
        color: '#2563EB',
        bg: 'rgba(37, 99, 235, 0.14)',
      };
    case 'HOTEL':
      return {
        label: 'HOTEL STAY',
        icon: 'hotel',
        color: '#7C3AED',
        bg: 'rgba(124, 58, 237, 0.14)',
      };
    case 'TRIP':
      return {
        label: 'SQUAD PLAN',
        icon: 'users',
        color: '#059669',
        bg: 'rgba(5, 150, 105, 0.14)',
      };
    case 'SUPPORT':
      return {
        label: 'SUPPORT REPLY',
        icon: 'message-square',
        color: '#D97706',
        bg: 'rgba(217, 119, 6, 0.14)',
      };
    case 'REPORT':
      return {
        label: 'TRUST & SAFETY',
        icon: 'shield-check',
        color: '#DC2626',
        bg: 'rgba(220, 38, 38, 0.14)',
      };
    case 'EXPENSE':
      return {
        label: 'EXPENSES',
        icon: 'wallet',
        color: '#0F766E',
        bg: 'rgba(15, 118, 110, 0.14)',
      };
    case 'SETTLEMENT':
      return {
        label: 'SETTLEMENT',
        icon: 'check',
        color: '#16A34A',
        bg: 'rgba(22, 163, 74, 0.14)',
      };
    default:
      return {
        label: 'NOMADIX',
        icon: 'bell',
        color: '#0E1B2C',
        bg: 'rgba(14, 27, 44, 0.1)',
      };
  }
}

function getInitials(name = 'U') {
  const parts = String(name || 'U').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default function NotificationToastBanner({
  onOpenNotifications,
  onSelectNotification,
}) {
  const activeBanner = useNotificationStore((s) => s.activeBanner);
  const dismissBanner = useNotificationStore((s) => s.dismissBanner);
  const markAsRead = useNotificationStore((s) => s.markAsRead);
  const { mode } = useThemeStore();
  const isDark = mode === 'dark';
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (!activeBanner) return undefined;
    const timer = setTimeout(() => {
      dismissBanner();
    }, POPUP_DURATION_MS);
    if (timer && typeof timer.unref === 'function') timer.unref();
    return () => clearTimeout(timer);
  }, [activeBanner?.id, dismissBanner]);

  if (!activeBanner) return null;

  const meta = getBannerMeta(activeBanner.type);
  const isChat = String(activeBanner.type || '').toUpperCase() === 'CHAT';
  const senderAvatarUrl =
    activeBanner.metadata?.senderAvatarUrl || activeBanner.senderAvatarUrl || null;
  const senderDisplayName =
    activeBanner.metadata?.senderName ||
    String(activeBanner.title || 'U').split('·')[0].trim();

  // Safely float below iPhone Dynamic Island / Status Bar (minimum 56px on iOS)
  const topOffset = Math.max(
    (insets?.top || 0) + 8,
    Platform.OS === 'ios' ? 56 : 16
  );

  return (
    <View
      testID="global-notification-banner-wrap"
      pointerEvents="box-none"
      style={[styles.wrap, { top: topOffset }]}
    >
      <TouchableOpacity
        testID="global-notification-banner"
        activeOpacity={0.92}
        onPress={() => {
          const selected = activeBanner;
          if (selected?.id) markAsRead(selected.id);
          dismissBanner();
          if (typeof onSelectNotification === 'function') {
            onSelectNotification(selected);
          } else if (typeof onOpenNotifications === 'function') {
            onOpenNotifications();
          }
        }}
        style={[
          styles.card,
          {
            backgroundColor: isDark ? 'rgba(28, 29, 33, 0.97)' : 'rgba(255, 255, 255, 0.98)',
            borderColor: isDark ? '#334155' : '#E2E8F0',
          },
        ]}
      >
        {isChat ? (
          <View style={styles.avatarContainer}>
            {senderAvatarUrl ? (
              <Image
                testID="notification-sender-avatar"
                source={{ uri: senderAvatarUrl }}
                style={styles.avatarImage}
              />
            ) : (
              <View
                testID="notification-sender-avatar"
                style={[styles.avatarFallback, { backgroundColor: '#0E1B2C' }]}
              >
                <Text style={styles.avatarInitials}>{getInitials(senderDisplayName)}</Text>
              </View>
            )}
            <View style={[styles.chatMiniBadge, { borderColor: isDark ? '#1C1D21' : '#FFFFFF' }]}>
              <LucideIcon name="message-circle" size={10} color="#FFFFFF" />
            </View>
          </View>
        ) : (
          <View style={[styles.iconWrap, { backgroundColor: meta.bg }]}>
            <LucideIcon name={meta.icon} size={18} color={meta.color} />
          </View>
        )}

        <View style={styles.textCol}>
          <View style={styles.metaRow}>
            <Text style={[styles.eyebrow, { color: meta.color }]} numberOfLines={1}>
              {meta.label}
            </Text>
            <Text style={[styles.nowLabel, { color: isDark ? '#94A3B8' : '#64748B' }]}>
              now
            </Text>
          </View>
          <Text
            style={[styles.title, { color: isDark ? '#FFFFFF' : '#0E1B2C' }]}
            numberOfLines={1}
          >
            {activeBanner.title}
          </Text>
          <Text
            style={[styles.message, { color: isDark ? '#CBD5E1' : '#475569' }]}
            numberOfLines={2}
          >
            {activeBanner.message}
          </Text>
        </View>

        <TouchableOpacity
          testID="global-notification-banner-close"
          accessibilityRole="button"
          accessibilityLabel="Dismiss notification"
          onPress={dismissBanner}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          style={[styles.closeBtn, { backgroundColor: isDark ? '#2A2D35' : '#F1F5F9' }]}
        >
          <LucideIcon name="x" size={14} color={isDark ? '#CBD5E1' : '#64748B'} />
        </TouchableOpacity>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 12,
    right: 12,
    zIndex: 9999,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 22,
    borderWidth: 1,
    shadowColor: '#0E1B2C',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.2,
    shadowRadius: 20,
    elevation: 12,
  },
  avatarContainer: {
    width: 42,
    height: 42,
    position: 'relative',
  },
  avatarImage: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#E2E8F0',
  },
  avatarFallback: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  chatMiniBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#0284C7',
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textCol: {
    flex: 1,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  eyebrow: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  nowLabel: {
    fontSize: 10.5,
    fontWeight: '600',
  },
  title: {
    fontSize: 13.5,
    fontWeight: '800',
    marginBottom: 2,
  },
  message: {
    fontSize: 12.2,
    lineHeight: 16.5,
    fontWeight: '500',
  },
  closeBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
