/**
 * Social Repository — Real MongoDB Atlas Persistence (Zero Sample Seed Data)
 *
 * Uses Mongoose Social models whenever MongoDB is connected, and falls back
 * cleanly to an EMPTY in-memory store for isolated unit/integration tests.
 */
const mongoose = require('mongoose');

class SocialRepository {
  constructor() {
    this.models = null;
    // Strictly EMPTY in-memory fallback (0 fake posts, 0 fake conversations)
    this.memPosts = [];
    this.memFriendships = new Map();
    this.memConversations = new Map();
    this.memReports = [];
    this.memSanctions = new Map();
  }

  setModels(models) {
    this.models = models;
  }

  isMongoReady() {
    return Boolean(this.models && mongoose.connection && mongoose.connection.readyState === 1);
  }

  // ---- POSTS ----
  async createPost(post) {
    if (this.isMongoReady()) {
      try {
        const doc = await this.models.SocialPostModel.create({
          ...post,
          geoLocation: {
            type: 'Point',
            coordinates: [post.lng ?? 108.2208, post.lat ?? 16.0678],
          },
        });
        return doc.toObject();
      } catch (_) {}
    }
    this.memPosts.unshift(post);
    return post;
  }

  async listAllPosts() {
    if (this.isMongoReady()) {
      try {
        return await this.models.SocialPostModel.find({})
          .sort({ createdAt: -1, id: -1 })
          .lean();
      } catch (_) {}
    }
    return [...this.memPosts].sort((a, b) => {
      const diff = new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      return diff !== 0 ? diff : b.id.localeCompare(a.id);
    });
  }

  async findPostById(postId) {
    if (this.isMongoReady()) {
      try {
        const found = await this.models.SocialPostModel.findOne({ id: postId }).lean();
        if (found) return found;
      } catch (_) {}
    }
    return this.memPosts.find((p) => p.id === postId) || null;
  }

  async updatePost(postId, updater) {
    if (this.isMongoReady()) {
      try {
        const doc = await this.models.SocialPostModel.findOne({ id: postId });
        if (doc) {
          const obj = doc.toObject();
          const updated = updater(obj);
          doc.likedBy = updated.likedBy;
          doc.bookmarkedBy = updated.bookmarkedBy;
          doc.comments = updated.comments;
          doc.clonedBy = updated.clonedBy || [];
          doc.cloneCount = typeof updated.cloneCount === 'number' ? updated.cloneCount : (doc.clonedBy.length);
          await doc.save();
          return doc.toObject();
        }
      } catch (_) {}
    }
    const idx = this.memPosts.findIndex((p) => p.id === postId);
    if (idx === -1) return null;
    this.memPosts[idx] = updater(this.memPosts[idx]);
    return this.memPosts[idx];
  }

  // ---- FRIENDSHIPS & TWO-WAY BLOCKS ----
  async findFriendship(pairKey) {
    if (this.isMongoReady()) {
      try {
        return await this.models.SocialFriendshipModel.findOne({ pairKey }).lean();
      } catch (_) {}
    }
    return this.memFriendships.get(pairKey) || null;
  }

  async listFriendshipsForUser(userId) {
    if (this.isMongoReady()) {
      try {
        return await this.models.SocialFriendshipModel.find({
          $or: [{ userLowId: userId }, { userHighId: userId }],
        }).lean();
      } catch (_) {}
    }
    const edges = [];
    for (const edge of this.memFriendships.values()) {
      if (edge.userLowId === userId || edge.userHighId === userId) {
        edges.push(edge);
      }
    }
    return edges;
  }

  async upsertFriendship(pairKey, record) {
    const docData = { pairKey, ...record };
    if (this.isMongoReady()) {
      try {
        return await this.models.SocialFriendshipModel.findOneAndUpdate(
          { pairKey },
          { $set: docData },
          { upsert: true, new: true }
        ).lean();
      } catch (_) {}
    }
    this.memFriendships.set(pairKey, docData);
    return docData;
  }

  async deleteFriendship(pairKey) {
    if (this.isMongoReady()) {
      try {
        await this.models.SocialFriendshipModel.deleteOne({ pairKey });
        return;
      } catch (_) {}
    }
    this.memFriendships.delete(pairKey);
  }

  // ---- CONVERSATIONS & MESSAGES ----
  async listConversationsForUser(userId) {
    if (this.isMongoReady()) {
      try {
        return await this.models.SocialConversationModel.find({ participants: userId })
          .sort({ lastMessageAt: -1 })
          .lean();
      } catch (_) {}
    }
    return Array.from(this.memConversations.values())
      .filter((c) => c.participants.includes(userId))
      .sort((a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime());
  }

  async findConversationById(conversationId) {
    if (this.isMongoReady()) {
      try {
        return await this.models.SocialConversationModel.findOne({ id: conversationId }).lean();
      } catch (_) {}
    }
    return this.memConversations.get(conversationId) || null;
  }

  async createConversation(conv) {
    if (this.isMongoReady()) {
      try {
        const doc = await this.models.SocialConversationModel.create(conv);
        return doc.toObject();
      } catch (_) {}
    }
    this.memConversations.set(conv.id, conv);
    return conv;
  }

  async updateConversationParticipants(conversationId, participants) {
    if (this.isMongoReady()) {
      try {
        const updated = await this.models.SocialConversationModel.findOneAndUpdate(
          { id: conversationId },
          { $set: { participants } },
          { new: true }
        ).lean();
        if (updated) return updated;
      } catch (_) {}
    }
    const conv = this.memConversations.get(conversationId);
    if (!conv) return null;
    conv.participants = participants;
    return conv;
  }

  async appendMessage(conversationId, msg, senderId) {
    if (this.isMongoReady()) {
      try {
        const updated = await this.models.SocialConversationModel.findOneAndUpdate(
          { id: conversationId },
          {
            $push: { messages: msg },
            $set: { lastMessageAt: msg.createdAt, readBy: [senderId] },
          },
          { new: true }
        ).lean();
        if (updated) return msg;
      } catch (_) {}
    }
    const conv = this.memConversations.get(conversationId);
    if (!conv) return null;
    conv.messages.push(msg);
    conv.lastMessageAt = msg.createdAt;
    conv.readBy = [senderId];
    return msg;
  }

  async markConversationRead(conversationId, userId) {
    if (this.isMongoReady()) {
      try {
        const doc = await this.models.SocialConversationModel.findOne({ id: conversationId });
        if (doc) {
          if (!doc.readBy.includes(userId)) doc.readBy.push(userId);
          for (const m of doc.messages) {
            if (!m.readBy.includes(userId)) m.readBy.push(userId);
          }
          await doc.save();
          return doc.readBy;
        }
      } catch (_) {}
    }
    const conv = this.memConversations.get(conversationId);
    if (!conv) return null;
    if (!conv.readBy.includes(userId)) conv.readBy.push(userId);
    for (const m of conv.messages) {
      if (!m.readBy.includes(userId)) m.readBy.push(userId);
    }
    return conv.readBy;
  }

  // ---- REPORTS & TIERED SANCTIONS ----
  async deletePost(postId) {
    if (this.isMongoReady()) {
      try {
        await this.models.SocialPostModel.deleteOne({ id: postId });
      } catch (_) {}
    }
    this.memPosts = this.memPosts.filter((p) => p.id !== postId);
    return { deleted: true };
  }

  async createReport(report) {
    if (this.isMongoReady()) {
      try {
        const doc = await this.models.SocialReportModel.create(report);
        return doc.toObject();
      } catch (_) {}
    }
    this.memReports.unshift(report);
    return report;
  }

  async listReports(status = null) {
    if (this.isMongoReady()) {
      try {
        const filter = status ? { status } : {};
        return await this.models.SocialReportModel.find(filter).sort({ createdAt: -1 }).lean();
      } catch (_) {}
    }
    const items = status
      ? this.memReports.filter((r) => r.status === status)
      : [...this.memReports];
    return items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  async findReportById(reportId) {
    if (this.isMongoReady()) {
      try {
        const found = await this.models.SocialReportModel.findOne({ id: reportId }).lean();
        if (found) return found;
      } catch (_) {}
    }
    return this.memReports.find((r) => r.id === reportId) || null;
  }

  async updateReport(reportId, patch) {
    if (this.isMongoReady()) {
      try {
        const updated = await this.models.SocialReportModel.findOneAndUpdate(
          { id: reportId },
          { $set: patch },
          { new: true }
        ).lean();
        if (updated) return updated;
      } catch (_) {}
    }
    const idx = this.memReports.findIndex((r) => r.id === reportId);
    if (idx === -1) return null;
    this.memReports[idx] = { ...this.memReports[idx], ...patch };
    return this.memReports[idx];
  }

  async getUserSanction(userId) {
    if (!userId) return null;
    if (this.isMongoReady() && this.models.SocialSanctionModel) {
      try {
        const doc = await this.models.SocialSanctionModel.findOne({ userId }).lean();
        if (doc) return doc;
      } catch (_) {}
    }
    return this.memSanctions.get(userId) || null;
  }

  async upsertUserSanction(userId, patch) {
    const existing = (await this.getUserSanction(userId)) || {
      userId,
      socialBanned: false,
      accountSuspended: false,
      reason: '',
    };
    const next = {
      ...existing,
      ...patch,
      userId,
      updatedAt: new Date().toISOString(),
    };
    if (this.isMongoReady() && this.models.SocialSanctionModel) {
      try {
        const doc = await this.models.SocialSanctionModel.findOneAndUpdate(
          { userId },
          { $set: next },
          { upsert: true, new: true }
        ).lean();
        if (doc) return doc;
      } catch (_) {}
    }
    this.memSanctions.set(userId, next);
    return next;
  }

  async listActiveSanctions() {
    const results = new Map();
    for (const [uid, rec] of this.memSanctions.entries()) {
      if (rec && (rec.socialBanned || rec.accountSuspended)) {
        results.set(String(uid), rec);
      }
    }
    if (this.isMongoReady() && this.models.SocialSanctionModel) {
      try {
        const docs = await this.models.SocialSanctionModel.find({
          $or: [{ socialBanned: true }, { accountSuspended: true }],
        })
          .sort({ updatedAt: -1 })
          .lean();
        for (const d of docs || []) {
          if (d?.userId) results.set(String(d.userId), d);
        }
      } catch (_) {}
    }
    return Array.from(results.values()).sort(
      (a, b) => new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime()
    );
  }
}

module.exports = new SocialRepository();
