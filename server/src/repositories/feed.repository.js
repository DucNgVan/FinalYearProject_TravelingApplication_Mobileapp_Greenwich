const crypto = require('crypto');

class FeedRepository {
  constructor() {
    this.posts = [];
    this.memoriesByTrip = new Map();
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
    return this.memoriesByTrip.get(String(tripId)) || [];
  }

  async createMemory(tripId, payload) {
    const key = String(tripId);
    if (!this.memoriesByTrip.has(key)) {
      this.memoriesByTrip.set(key, []);
    }
    const memory = {
      id: payload.id || `mem-${crypto.randomBytes(6).toString('hex')}`,
      tripId: key,
      authorId: payload.authorId || 'guest',
      authorName: payload.authorName || 'Nomadix Explorer',
      photoUri: payload.photoUri || null,
      note: payload.note || '',
      locationName: payload.locationName || 'Pinned GPS Location',
      address: payload.address || '',
      lat: payload.lat !== undefined && payload.lat !== null ? Number(payload.lat) : null,
      lng: payload.lng !== undefined && payload.lng !== null ? Number(payload.lng) : null,
      createdAt: payload.createdAt || new Date().toISOString(),
    };
    const list = this.memoriesByTrip.get(key);
    list.unshift(memory);
    return memory;
  }

  async deleteMemory(tripId, memoryId) {
    const key = String(tripId);
    const list = this.memoriesByTrip.get(key) || [];
    const idx = list.findIndex((m) => m.id === memoryId);
    if (idx === -1) return false;
    list.splice(idx, 1);
    return true;
  }
}

module.exports = new FeedRepository();
