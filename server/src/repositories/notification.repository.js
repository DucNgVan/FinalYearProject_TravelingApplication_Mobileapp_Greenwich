const crypto = require('crypto');
const mongoose = require('mongoose');
const { UserNotificationModel } = require('../models/community.model');

const memoryNotifications = [];

function isMongoReady() {
  return mongoose.connection && mongoose.connection.readyState === 1;
}

function normalizeNotification(doc) {
  if (!doc) return null;
  const plain = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  return {
    id: plain.id || String(plain._id || ''),
    userId: String(plain.userId || ''),
    type: plain.type || 'INFO',
    title: plain.title || 'Notification',
    message: plain.message || '',
    read: Boolean(plain.read),
    metadata: plain.metadata || {},
    createdAt: plain.createdAt || new Date().toISOString(),
  };
}

class NotificationRepository {
  async create({ userId, type = 'INFO', title, message, metadata = {} }) {
    const record = {
      id: `notif-${crypto.randomBytes(6).toString('hex')}`,
      userId: String(userId),
      type: String(type || 'INFO').toUpperCase(),
      title: String(title || 'Notification').trim(),
      message: String(message || '').trim(),
      read: false,
      metadata: metadata || {},
      createdAt: new Date().toISOString(),
    };

    if (isMongoReady()) {
      try {
        const created = await UserNotificationModel.create(record);
        return normalizeNotification(created);
      } catch (_) {
        // Fallback to in-memory store
      }
    }

    memoryNotifications.unshift(record);
    if (memoryNotifications.length > 500) {
      memoryNotifications.length = 500;
    }
    return { ...record };
  }

  async listByUser(userId, limit = 50) {
    const uid = String(userId);
    if (isMongoReady()) {
      try {
        const docs = await UserNotificationModel.find({ userId: uid })
          .sort({ createdAt: -1 })
          .limit(limit)
          .lean();
        return docs.map(normalizeNotification);
      } catch (_) {
        // Fallback to in-memory store
      }
    }

    return memoryNotifications
      .filter((n) => n.userId === uid)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, limit)
      .map((n) => ({ ...n }));
  }

  async markRead(userId, notificationId) {
    const uid = String(userId);
    const nid = String(notificationId);
    if (isMongoReady()) {
      try {
        const updated = await UserNotificationModel.findOneAndUpdate(
          { id: nid, userId: uid },
          { $set: { read: true } },
          { new: true }
        ).lean();
        return normalizeNotification(updated);
      } catch (_) {
        // Fallback to in-memory store
      }
    }

    const found = memoryNotifications.find((n) => n.id === nid && n.userId === uid);
    if (!found) return null;
    found.read = true;
    return { ...found };
  }

  async markAllRead(userId) {
    const uid = String(userId);
    if (isMongoReady()) {
      try {
        await UserNotificationModel.updateMany(
          { userId: uid, read: false },
          { $set: { read: true } }
        );
        return true;
      } catch (_) {
        // Fallback to in-memory store
      }
    }

    for (const n of memoryNotifications) {
      if (n.userId === uid) n.read = true;
    }
    return true;
  }

  clearMemory() {
    memoryNotifications.length = 0;
  }
}

module.exports = new NotificationRepository();
