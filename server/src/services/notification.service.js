const notificationRepository = require('../repositories/notification.repository');
const chatSocket = require('../realtime/chat.socket');
const pushProvider = require('../providers/push.provider');

const VALID_TYPES = new Set([
  'CHAT',
  'FLIGHT',
  'HOTEL',
  'TRIP',
  'SUPPORT',
  'REPORT',
  'EXPENSE',
  'SETTLEMENT',
  'INFO',
]);

class NotificationService {
  async createAndEmitNotification({ userId, type = 'INFO', title, message, metadata = {} }) {
    if (!userId || !title) return null;
    const normalizedType = VALID_TYPES.has(String(type).toUpperCase())
      ? String(type).toUpperCase()
      : 'INFO';

    const saved = await notificationRepository.create({
      userId: String(userId),
      type: normalizedType,
      title,
      message: message || title,
      metadata,
    });

    try {
      chatSocket.emitUserNotification(String(userId), saved);
    } catch (_) {
      // Non-fatal if socket server is not attached in unit tests
    }

    // Dispatch background native Expo Push Notification for registered mobile devices
    try {
      const devices = await notificationRepository.listPushTokensByUser(String(userId));
      if (devices.length > 0) {
        const pushMessages = devices.map((device) => ({
          to: device.token,
          title: saved.title,
          body: saved.message,
          data: {
            notificationId: saved.id,
            type: saved.type,
            ...(saved.metadata || {}),
          },
        }));
        await pushProvider.sendExpoPush(pushMessages);
      }
    } catch (_) {
      // Non-fatal so push delivery outages never block notification persistence
    }

    return saved;
  }

  async registerPushToken({ userId, token, platform = 'unknown', deviceName = '' }) {
    if (!pushProvider.isValidExpoPushToken(token)) {
      const err = new Error('Invalid Expo push token format');
      err.code = 'INVALID_PUSH_TOKEN';
      err.statusCode = 400;
      throw err;
    }

    return notificationRepository.upsertPushToken({
      userId,
      token,
      platform,
      deviceName,
    });
  }

  async unregisterPushToken({ userId, token }) {
    const removed = await notificationRepository.removePushToken({ userId, token });
    return { removed, token: String(token || '').trim() };
  }

  async notifyMany(userIds = [], payload = {}) {
    const uniqueIds = Array.from(
      new Set((Array.isArray(userIds) ? userIds : []).filter(Boolean).map((id) => String(id)))
    );
    const results = [];
    for (const uid of uniqueIds) {
      const item = await this.createAndEmitNotification({
        userId: uid,
        ...payload,
      });
      if (item) results.push(item);
    }
    return results;
  }

  async getUserNotifications(userId, limit = 50) {
    const notifications = await notificationRepository.listByUser(userId, limit);
    const unreadCount = notifications.filter((n) => !n.read).length;
    return { notifications, unreadCount };
  }

  async markAsRead(userId, notificationId) {
    const updated = await notificationRepository.markRead(userId, notificationId);
    const { unreadCount } = await this.getUserNotifications(userId);
    return { notification: updated, unreadCount };
  }

  async markAllAsRead(userId) {
    await notificationRepository.markAllRead(userId);
    return { unreadCount: 0 };
  }
}

module.exports = new NotificationService();
