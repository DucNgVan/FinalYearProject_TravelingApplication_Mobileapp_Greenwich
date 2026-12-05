const feedRepository = require('../repositories/feed.repository');

class FeedService {
  async listPosts(options = {}) {
    return feedRepository.listPosts(options);
  }

  async createPost(data) {
    const caption = String(data.caption || '').trim();
    const placeName = String(data.placeName || '').trim();
    if (!caption && (!Array.isArray(data.photos) || data.photos.length === 0)) {
      const err = new Error('Post requires a caption or at least one photo');
      err.code = 'VALIDATION_ERROR';
      err.statusCode = 400;
      throw err;
    }

    return feedRepository.createPost({
      ...data,
      placeName: placeName || 'Vietnam',
      caption,
    });
  }

  async toggleLike(postId, userId) {
    const updated = await feedRepository.toggleLike(postId, userId);
    if (!updated) {
      const err = new Error('Post not found');
      err.code = 'NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }
    return updated;
  }

  async addComment(postId, { authorId, authorName, text }) {
    const cleanText = String(text || '').trim();
    if (!cleanText) {
      const err = new Error('Comment text is required');
      err.code = 'VALIDATION_ERROR';
      err.statusCode = 400;
      throw err;
    }
    const updated = await feedRepository.addComment(postId, {
      authorId,
      authorName,
      text: cleanText,
    });
    if (!updated) {
      const err = new Error('Post not found');
      err.code = 'NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }
    return updated;
  }

  async listTripMemories(tripId) {
    return feedRepository.listMemories(tripId);
  }

  async addTripMemory(tripId, data) {
    const note = String(data.note || '').trim();
    if (!note && !data.photoUri) {
      const err = new Error('Memory requires a photo or note');
      err.code = 'VALIDATION_ERROR';
      err.statusCode = 400;
      throw err;
    }
    const memory = await feedRepository.createMemory(tripId, {
      ...data,
      note,
    });

    if (data.shareToFeed) {
      await feedRepository.createPost({
        authorId: memory.authorId,
        authorName: memory.authorName,
        placeName: memory.locationName,
        address: memory.address,
        lat: memory.lat,
        lng: memory.lng,
        caption: memory.note,
        photos: memory.photoUri ? [memory.photoUri] : [],
      });
    }

    return memory;
  }

  async deleteTripMemory(tripId, memoryId) {
    const deleted = await feedRepository.deleteMemory(tripId, memoryId);
    if (!deleted) {
      const err = new Error('Memory not found');
      err.code = 'NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }
    return { deleted: true };
  }
}

module.exports = new FeedService();
