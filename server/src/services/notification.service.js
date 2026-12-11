const notificationRepository = require('../repositories/notification.repository');
const chatSocket = require('../realtime/chat.socket');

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

    return saved;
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
