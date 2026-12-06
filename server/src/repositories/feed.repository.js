const crypto = require('crypto');
const mongoose = require('mongoose');

function logMongoWarn(op, err) {
  if (process.env.NODE_ENV !== 'test') {
    console.warn(`[FeedRepository] MongoDB ${op} failed, falling back to memory:`, err.message);
  }
}

class FeedRepository {
  constructor() {
    this.memoryModel = null;
    this.posts = [];
    this.memoriesByTrip = new Map();
  }

  setModel(tripMemoryModel) {
    this.memoryModel = tripMemoryModel || null;
  }

  isMongoReady() {
    return Boolean(
      this.memoryModel && mongoose.connection && mongoose.connection.readyState === 1
    );
  }

  async listPosts({ limit = 50 } = {}) {
    return this.posts.slice(0, limit);
  }

  async findPostById(postId) {
    return this.posts.find((p) => p.id === postId) || null;
  }

  async createPost(payload) {
    const post = {
      id: payload.id || `post-${crypto.randomBytes(6).toString('hex')}`,
      authorId: payload.authorId || 'guest',
      authorName: payload.authorName || 'Nomadix Explorer',
      authorAvatar: payload.authorAvatar || null,
      placeName: payload.placeName || 'Vietnam',
      address: payload.address || '',
      distanceKm: payload.distanceKm ?? null,
      lat: payload.lat ?? null,
      lng: payload.lng ?? null,
      rating: payload.rating ?? 4.8,
      reviewsCount: payload.reviewsCount ?? 1,
      subRatings: payload.subRatings || null,
      caption: payload.caption || '',
      photos: Array.isArray(payload.photos) ? payload.photos.filter(Boolean) : [],
      likedBy: [],
      likesCount: 0,
      comments: [],
      commentsCount: 0,
      createdAt: payload.createdAt || new Date().toISOString(),
    };
    this.posts.unshift(post);
    return post;
  }

  async toggleLike(postId, userId = 'anonymous') {
    const post = await this.findPostById(postId);
    if (!post) return null;

    const uid = String(userId || 'anonymous');
    const idx = post.likedBy.indexOf(uid);
    let liked = false;
    if (idx === -1) {
      post.likedBy.push(uid);
      liked = true;
    } else {
      post.likedBy.splice(idx, 1);
      liked = false;
    }
    post.likesCount = post.likedBy.length;
    return { ...post, liked };
  }

  async addComment(postId, { authorId, authorName, text }) {
    const post = await this.findPostById(postId);
    if (!post) return null;

    const comment = {
      id: `cmt-${crypto.randomBytes(5).toString('hex')}`,
      authorId: authorId || 'guest',
      authorName: authorName || 'Nomadix Explorer',
      text: String(text || '').trim(),
      createdAt: new Date().toISOString(),
    };
    post.comments.push(comment);
    post.commentsCount = post.comments.length;
    return post;
  }

  async listMemories(tripId) {
    const key = String(tripId);
    if (this.isMongoReady()) {
      try {
        return await this.memoryModel.find({ tripId: key }).sort({ createdAt: -1 }).lean();
      } catch (err) {
        logMongoWarn('listMemories', err);
      }
    }
    return this.memoriesByTrip.get(key) || [];
  }

  async createMemory(tripId, payload) {
    const key = String(tripId);
    const memory = {
      id: payload.id || `mem-${crypto.randomBytes(6).toString('hex')}`,
      tripId: key,
      stopId: payload.stopId ? String(payload.stopId) : null,
      dayNumber:
        payload.dayNumber !== undefined && payload.dayNumber !== null
          ? Number(payload.dayNumber)
          : null,
      authorId: payload.authorId || 'guest',
      authorName: payload.authorName || 'Nomadix Explorer',
      photoUri: payload.photoUri || null,
      note: payload.note || '',
      locationName: payload.locationName || 'Pinned GPS Location',
      city: payload.city || '',
      category: payload.category || 'Sights',
      address: payload.address || '',
      lat: payload.lat !== undefined && payload.lat !== null ? Number(payload.lat) : null,
      lng: payload.lng !== undefined && payload.lng !== null ? Number(payload.lng) : null,
      visibility: payload.visibility === 'PUBLIC_BLUEPRINT' ? 'PUBLIC_BLUEPRINT' : 'PRIVATE',
      allowAnonymousPoiPhoto: Boolean(payload.allowAnonymousPoiPhoto),
      poiVerifiedAt: payload.allowAnonymousPoiPhoto ? new Date().toISOString() : null,
      createdAt: payload.createdAt || new Date().toISOString(),
    };

    if (this.isMongoReady()) {
      try {
        const created = await this.memoryModel.create(memory);
        return created.toObject();
      } catch (err) {
        logMongoWarn('createMemory', err);
      }
    }

    if (!this.memoriesByTrip.has(key)) {
      this.memoriesByTrip.set(key, []);
    }
    this.memoriesByTrip.get(key).unshift(memory);
    return memory;
  }

  async updateMemoryPrivacy(tripId, memoryId, patch = {}) {
    const key = String(tripId);
    const updateFields = {};
    if (patch.visibility === 'PRIVATE' || patch.visibility === 'PUBLIC_BLUEPRINT') {
      updateFields.visibility = patch.visibility;
    }
    if (typeof patch.allowAnonymousPoiPhoto === 'boolean') {
      updateFields.allowAnonymousPoiPhoto = patch.allowAnonymousPoiPhoto;
      updateFields.poiVerifiedAt = patch.allowAnonymousPoiPhoto ? new Date().toISOString() : null;
    }

    if (this.isMongoReady()) {
      try {
        const updated = await this.memoryModel
          .findOneAndUpdate({ tripId: key, id: memoryId }, { $set: updateFields }, { new: true })
          .lean();
        if (updated) return updated;
      } catch (err) {
        logMongoWarn('updateMemoryPrivacy', err);
      }
    }

    const list = this.memoriesByTrip.get(key) || [];
    const target = list.find((m) => m.id === memoryId);
    if (!target) return null;
    Object.assign(target, updateFields);
    return target;
  }

  async deleteMemory(tripId, memoryId) {
    const key = String(tripId);
    if (this.isMongoReady()) {
      try {
        const res = await this.memoryModel.deleteOne({ tripId: key, id: memoryId });
        if (res && res.deletedCount > 0) return true;
      } catch (err) {
        logMongoWarn('deleteMemory', err);
      }
    }

    const list = this.memoriesByTrip.get(key) || [];
    const idx = list.findIndex((m) => m.id === memoryId);
    if (idx === -1) return false;
    list.splice(idx, 1);
    return true;
  }
}

module.exports = new FeedRepository();
