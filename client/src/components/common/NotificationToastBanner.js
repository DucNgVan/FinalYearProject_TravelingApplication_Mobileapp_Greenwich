import React, { useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useNotificationStore } from '../../stores/notification.store';
import { useThemeStore } from '../../stores/theme.store';
import LucideIcon from './LucideIcon';

function getBannerMeta(type) {
  switch (String(type || 'INFO').toUpperCase()) {
    case 'CHAT':
      return { icon: 'message-circle', color: '#0284C7', bg: 'rgba(2, 132, 199, 0.14)' };
    case 'FLIGHT':
      return { icon: 'plane', color: '#2563EB', bg: 'rgba(37, 99, 235, 0.14)' };
    case 'HOTEL':
      return { icon: 'hotel', color: '#7C3AED', bg: 'rgba(124, 58, 237, 0.14)' };
    case 'TRIP':
      return { icon: 'users', color: '#059669', bg: 'rgba(5, 150, 105, 0.14)' };
    case 'SUPPORT':
      return { icon: 'message-square', color: '#D97706', bg: 'rgba(217, 119, 6, 0.14)' };
    case 'REPORT':
      return { icon: 'shield-check', color: '#DC2626', bg: 'rgba(220, 38, 38, 0.14)' };
    case 'EXPENSE':
      return { icon: 'wallet', color: '#0F766E', bg: 'rgba(15, 118, 110, 0.14)' };
    case 'SETTLEMENT':
      return { icon: 'check', color: '#16A34A', bg: 'rgba(22, 163, 74, 0.14)' };
    default:
      return { icon: 'bell', color: '#0E1B2C', bg: 'rgba(14, 27, 44, 0.1)' };
  }
}

export default function NotificationToastBanner({ onOpenNotifications }) {
  const activeBanner = useNotificationStore((s) => s.activeBanner);
  const dismissBanner = useNotificationStore((s) => s.dismissBanner);
  const markAsRead = useNotificationStore((s) => s.markAsRead);
  const { mode } = useThemeStore();
  const isDark = mode === 'dark';

  useEffect(() => {
    if (!activeBanner) return undefined;
    const timer = setTimeout(() => {
      dismissBanner();
    }, 4500);
    if (timer && typeof timer.unref === 'function') timer.unref();
    return () => clearTimeout(timer);
  }, [activeBanner?.id, dismissBanner]);

  if (!activeBanner) return null;

  const meta = getBannerMeta(activeBanner.type);

  return (
    <View pointerEvents="box-none" style={styles.wrap}>
      <TouchableOpacity
        testID="global-notification-banner"
        activeOpacity={0.9}
        onPress={() => {
          if (activeBanner.id) markAsRead(activeBanner.id);
          dismissBanner();
          if (typeof onOpenNotifications === 'function') {
            onOpenNotifications();
          }
        }}
        style={[
          styles.card,
          {
            backgroundColor: isDark ? '#1C1D21' : '#FFFFFF',
            borderColor: isDark ? '#334155' : '#E2E8F0',
          },
        ]}
      >
        <View style={[styles.iconWrap, { backgroundColor: meta.bg }]}>
          <LucideIcon name={meta.icon} size={18} color={meta.color} />
        </View>
        <View style={styles.textCol}>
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
    top: 10,
    left: 14,
    right: 14,
    zIndex: 9999,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 18,
    borderWidth: 1,
    shadowColor: '#0E1B2C',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.16,
    shadowRadius: 16,
    elevation: 10,
  },
  iconWrap: {
    width: 38,
    height: 38,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textCol: {
    flex: 1,
  },
  title: {
    fontSize: 13.5,
    fontWeight: '800',
    marginBottom: 2,
  },
  message: {
    fontSize: 12,
    lineHeight: 16,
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
