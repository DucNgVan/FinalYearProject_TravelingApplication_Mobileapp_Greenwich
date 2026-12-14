import React, { useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Image,
} from 'react-native';
import { useNotificationStore } from '../../stores/notification.store';
import { useThemeStore } from '../../stores/theme.store';
import LucideIcon from './LucideIcon';

function getNotificationIconSpec(type, isDark) {
  switch (String(type || 'INFO').toUpperCase()) {
    case 'CHAT':
      return { name: 'message-circle', color: '#0284C7', bg: isDark ? 'rgba(2,132,199,0.18)' : '#E0F2FE' };
    case 'FLIGHT':
      return { name: 'plane', color: '#2563EB', bg: isDark ? 'rgba(37,99,235,0.18)' : '#EFF6FF' };
    case 'HOTEL':
      return { name: 'hotel', color: '#7C3AED', bg: isDark ? 'rgba(124,58,237,0.18)' : '#F3E8FF' };
    case 'TRIP':
      return { name: 'users', color: '#059669', bg: isDark ? 'rgba(5,150,105,0.18)' : '#ECFDF5' };
    case 'SUPPORT':
      return { name: 'message-square', color: '#D97706', bg: isDark ? 'rgba(217,119,6,0.18)' : '#FEF3C7' };
    case 'REPORT':
      return { name: 'shield-check', color: '#DC2626', bg: isDark ? 'rgba(220,38,38,0.18)' : '#FEE2E2' };
    case 'EXPENSE':
      return { name: 'wallet', color: '#0F766E', bg: isDark ? 'rgba(15,118,110,0.18)' : '#CCFBF1' };
    case 'SETTLEMENT':
      return { name: 'check', color: '#16A34A', bg: isDark ? 'rgba(22,163,74,0.18)' : '#DCFCE7' };
    default:
      return { name: 'bell', color: isDark ? '#E2E8F0' : '#0E1B2C', bg: isDark ? '#2A2D35' : '#F1F5F9' };
  }
}

export default function NotificationModal({ visible, onClose, onSelectNotification }) {
  const { colors: themeColors, mode } = useThemeStore();
  const isDark = mode === 'dark';
  const { notifications, unreadCount, markAllAsRead, markAsRead, fetchNotifications } = useNotificationStore();

  useEffect(() => {
    if (visible && typeof fetchNotifications === 'function') {
      if (!(typeof process !== 'undefined' && process.env?.JEST_WORKER_ID)) {
        fetchNotifications();
      }
    }
  }, [visible, fetchNotifications]);

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={true}
      onRequestClose={onClose}
    >
      <View style={styles.backdrop} testID="notification-modal">
        <View
          style={[
            styles.container,
            {
              backgroundColor: isDark ? '#1C1D21' : '#FFFFFF',
              borderColor: isDark ? '#2A2D35' : '#E5E7EB',
            },
          ]}
        >
          {/* Header */}
          <View style={[styles.header, { borderBottomColor: isDark ? '#2A2D35' : '#E5E7EB' }]}>
            <View style={styles.headerTitleRow}>
              <Text style={[styles.title, { color: isDark ? '#FFFFFF' : '#111827' }]}>
                Notifications
              </Text>
              {unreadCount > 0 && (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{unreadCount}</Text>
                </View>
              )}
            </View>

            <View style={styles.headerActions}>
              <TouchableOpacity
                testID="btn-mark-all-read"
                onPress={markAllAsRead}
                style={styles.markReadBtn}
                activeOpacity={0.7}
              >
                <Text style={[styles.markReadText, { color: themeColors.primary || '#0284C7' }]}>
                  Mark all as read
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={onClose}
                style={[styles.closeBtn, { backgroundColor: isDark ? '#2A2D35' : '#F3F4F6' }]}
                activeOpacity={0.7}
              >
                <Text style={[styles.closeText, { color: isDark ? '#D1D5DB' : '#4B5563' }]}>✕</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Notifications List */}
          <ScrollView style={styles.list} showsVerticalScrollIndicator={false}>
            {notifications.length === 0 ? (
              <View style={styles.emptyContainer}>
                <Text style={[styles.emptyText, { color: isDark ? '#9CA3AF' : '#6B7280' }]}>
                  No notifications yet
                </Text>
              </View>
            ) : (
              notifications.map((item) => (
                <TouchableOpacity
                  key={item.id}
                  testID={`notification-item-${item.id}`}
                  style={[
                    styles.item,
                    {
                      backgroundColor: item.read
                        ? 'transparent'
                        : isDark
                        ? '#22252B'
                        : '#F0F9FF',
                      borderBottomColor: isDark ? '#2A2D35' : '#F3F4F6',
                    },
                  ]}
                  onPress={() => {
                    markAsRead(item.id);
                    if (typeof onClose === 'function') onClose();
                    if (typeof onSelectNotification === 'function') {
                      onSelectNotification(item);
                    }
                  }}
                  activeOpacity={0.7}
                >
                  {(() => {
                    const isChat = String(item.type || '').toUpperCase() === 'CHAT';
                    const senderAvatarUrl =
                      item.metadata?.senderAvatarUrl || item.senderAvatarUrl || null;
                    if (isChat) {
                      const initials = String(
                        item.metadata?.senderName || item.title || 'U'
                      )
                        .trim()
                        .slice(0, 2)
                        .toUpperCase();
                      return senderAvatarUrl ? (
                        <Image
                          testID={`notification-item-avatar-${item.id}`}
                          source={{ uri: senderAvatarUrl }}
                          style={styles.itemAvatarImg}
                        />
                      ) : (
                        <View
                          testID={`notification-item-avatar-${item.id}`}
                          style={[styles.itemIconContainer, { backgroundColor: '#0E1B2C' }]}
                        >
                          <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '800' }}>
                            {initials}
                          </Text>
                        </View>
                      );
                    }
                    const iconSpec = getNotificationIconSpec(item.type, isDark);
                    return (
                      <View style={[styles.itemIconContainer, { backgroundColor: iconSpec.bg }]}>
                        <LucideIcon name={iconSpec.name} size={18} color={iconSpec.color} />
                      </View>
                    );
                  })()}
                  <View style={styles.itemContent}>
                    <View style={styles.itemHeader}>
                      <Text
                        style={[
                          styles.itemTitle,
                          {
                            color: isDark ? '#FFFFFF' : '#111827',
                            fontWeight: item.read ? '500' : '700',
                          },
                        ]}
                      >
                        {item.title}
                      </Text>
                      <Text style={[styles.timestamp, { color: isDark ? '#9CA3AF' : '#6B7280' }]}>
                        {item.timestamp}
                      </Text>
                    </View>
                    <Text
                      style={[
                        styles.message,
                        { color: isDark ? '#D1D5DB' : '#4B5563' },
                      ]}
                      numberOfLines={2}
                    >
                      {item.message}
                    </Text>
                  </View>
                  {!item.read && <View style={styles.unreadDot} />}
                </TouchableOpacity>
              ))
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  container: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '80%',
    minHeight: 380,
    borderWidth: 1,
    borderBottomWidth: 0,
    paddingBottom: 24,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 16,
    borderBottomWidth: 1,
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
  },
  badge: {
    backgroundColor: '#EF4444',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 10,
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  markReadBtn: {
    paddingVertical: 4,
    paddingHorizontal: 6,
  },
  markReadText: {
    fontSize: 13,
    fontWeight: '600',
  },
  closeBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: {
    fontSize: 13,
    fontWeight: '700',
  },
  list: {
    flex: 1,
  },
  emptyContainer: {
    padding: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    fontSize: 14,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    gap: 12,
  },
  itemIconContainer: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  itemAvatarImg: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#E2E8F0',
  },
  itemIcon: {
    fontSize: 18,
  },
  itemContent: {
    flex: 1,
  },
  itemHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  itemTitle: {
    fontSize: 14,
  },
  timestamp: {
    fontSize: 11,
  },
  message: {
    fontSize: 13,
    lineHeight: 18,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#0284C7',
    marginLeft: 6,
  },
});
