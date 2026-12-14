const crypto = require('crypto');
const mongoose = require('mongoose');
const { UserNotificationModel, UserPushTokenModel } = require('../models/community.model');

const memoryNotifications = [];
const memoryPushTokens = new Map(); // token -> { userId, token, platform, deviceName, updatedAt }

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

  async upsertPushToken({ userId, token, platform = 'unknown', deviceName = '' }) {
    const cleanToken = String(token || '').trim();
    const record = {
      userId: String(userId),
      token: cleanToken,
      platform: ['ios', 'android', 'web'].includes(String(platform).toLowerCase())
        ? String(platform).toLowerCase()
        : 'unknown',
      deviceName: String(deviceName || '').trim(),
      updatedAt: new Date().toISOString(),
    };

    if (isMongoReady() && UserPushTokenModel) {
      try {
        const doc = await UserPushTokenModel.findOneAndUpdate(
          { token: cleanToken },
          { $set: record },
          { upsert: true, new: true }
        ).lean();
        return {
          userId: String(doc.userId),
          token: doc.token,
          platform: doc.platform,
          deviceName: doc.deviceName || '',
          updatedAt: doc.updatedAt,
        };
      } catch (_) {
        // Fallback to memory map
      }
    }

    memoryPushTokens.set(cleanToken, record);
    return { ...record };
  }

  async removePushToken({ userId, token }) {
    const cleanToken = String(token || '').trim();
    const uid = String(userId);
    let removed = false;

    if (isMongoReady() && UserPushTokenModel) {
      try {
        const res = await UserPushTokenModel.deleteOne({ userId: uid, token: cleanToken });
        removed = Boolean(res?.deletedCount > 0);
      } catch (_) {
        // Fallback to memory map
      }
    }

    const existing = memoryPushTokens.get(cleanToken);
    if (existing && existing.userId === uid) {
      memoryPushTokens.delete(cleanToken);
      removed = true;
    }

    return removed;
  }

  async listPushTokensByUser(userId) {
    const uid = String(userId);
    if (isMongoReady() && UserPushTokenModel) {
      try {
        const docs = await UserPushTokenModel.find({ userId: uid }).lean();
        return docs.map((d) => ({
          userId: String(d.userId),
          token: d.token,
          platform: d.platform || 'unknown',
          deviceName: d.deviceName || '',
          updatedAt: d.updatedAt,
        }));
      } catch (_) {
        // Fallback to memory map
      }
    }

    return Array.from(memoryPushTokens.values())
      .filter((t) => t.userId === uid)
      .map((t) => ({ ...t }));
  }

  clearMemory() {
    memoryNotifications.length = 0;
    memoryPushTokens.clear();
  }
}

module.exports = new NotificationRepository();
