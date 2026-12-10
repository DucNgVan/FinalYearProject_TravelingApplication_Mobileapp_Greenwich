const feedRepository = require('../repositories/feed.repository');
const placeUgcRepository = require('../repositories/placeUgc.repository');
const itineraryRepository = require('../repositories/itinerary.repository');
const gamificationService = require('./gamification.service');
const socialService = require('./social.service');
const { emitTripUpdate } = require('../realtime/chat.socket');

async function getTripParticipantsAndCheckRole(tripId, actorId, requireEditor = false) {
  if (!tripId) return [];
  try {
    const trip = await itineraryRepository.findById(tripId);
    if (!trip) return [];
    if (requireEditor && actorId && actorId !== 'guest') {
      const member = (trip.collaborators || []).find(
        (c) => c && String(c.userId) === String(actorId) && c.status !== 'DECLINED'
      );
      if (member && member.role === 'VIEWER') {
        const err = new Error('Viewers do not have permission to modify trip photos');
        err.code = 'FORBIDDEN';
        err.statusCode = 403;
        throw err;
      }
    }
    return (trip.collaborators || [])
      .filter((c) => c && c.userId && c.status !== 'DECLINED')
      .map((c) => String(c.userId));
  } catch (err) {
    if (err.statusCode === 403) throw err;
    return [];
  }
}

function isValidHostedPhotoUrl(url) {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!/^https?:\/\//i.test(trimmed)) return false;
  if (trimmed.includes('res.cloudinary.com/nomadix-demo')) return false;
  if (trimmed.includes('res.cloudinary.com/nomadix/image/upload/v1/receipts/')) return false;
  return true;
}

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
    if (!note && !data.photoUri && !data.photoDataUri) {
      const err = new Error('Memory requires a photo or note');
      err.code = 'VALIDATION_ERROR';
      err.statusCode = 400;
      throw err;
    }

    const participantIds = await getTripParticipantsAndCheckRole(tripId, data.authorId, true);

    // Bulletproof Server-Side Cloud Upload: if photoDataUri is provided and photoUri is local/missing,
    // upload directly to Cloudflare R2 (or real storage) so file:// NEVER gets saved to MongoDB!
    let resolvedPhotoUri = data.photoUri || null;
    if (
      typeof data.photoDataUri === 'string' &&
      data.photoDataUri.trim().startsWith('data:image/') &&
      !isValidHostedPhotoUrl(resolvedPhotoUri)
    ) {
      try {
        const uploaded = await socialService.uploadRealMedia({
          userId: data.authorId || 'traveler',
          fileData: data.photoDataUri,
          fileName: `stop_${data.stopId || 'pin'}_${Date.now()}.jpg`,
        });
        if (uploaded?.url && isValidHostedPhotoUrl(uploaded.url)) {
          resolvedPhotoUri = uploaded.url;
        }
      } catch (_) {}
    }

    const { photoDataUri: _omitDataUri, ...cleanData } = data;
    const allowAnonymousPoiPhoto = Boolean(cleanData.allowAnonymousPoiPhoto);
    const memory = await feedRepository.createMemory(tripId, {
      ...cleanData,
      photoUri: resolvedPhotoUri,
      note,
      visibility: cleanData.visibility === 'PUBLIC_BLUEPRINT' ? 'PUBLIC_BLUEPRINT' : 'PRIVATE',
      allowAnonymousPoiPhoto,
    });

    // Pillar 4: Opt-In Anonymous POI Grounding (STRICTLY OFF by default!)
    if (allowAnonymousPoiPhoto && memory.locationName) {
      await placeUgcRepository.recordAnonymousVerifiedPoi({
        name: memory.locationName,
        city: cleanData.city || memory.city || 'Da Nang',
        category: cleanData.category || memory.category || 'Sights',
        address: memory.address || '',
        lat: memory.lat,
        lng: memory.lng,
        photoUrl: memory.photoUri || null,
        verifiedAt: memory.createdAt,
      });
    }

    // Verified City Badge Unlock: real uploaded photo + active trip in that city
    let unlockedCityBadge = null;
    const isRealPhoto =
      typeof memory.photoUri === 'string' &&
      memory.photoUri.trim().length > 0 &&
      !memory.photoUri.includes('res.cloudinary.com/nomadix-demo') &&
      !memory.photoUri.includes('res.cloudinary.com/nomadix/image/upload/v1/receipts/');
    if (isRealPhoto && memory.authorId && memory.authorId !== 'guest') {
      try {
        let resolvedCity = String(cleanData.city || memory.city || '').trim();
        if (!resolvedCity && tripId) {
          const trip = await itineraryRepository.findById(tripId);
          resolvedCity = String(trip?.destinationCity || '').trim();
        }
        if (resolvedCity) {
          unlockedCityBadge = await gamificationService.evaluateCityBadgeForTrip({
            userId: memory.authorId,
            tripId,
            city: resolvedCity,
            hasPhoto: true,
          });
        }
      } catch (_) {}
    }

    const result = unlockedCityBadge ? { ...memory, unlockedCityBadge } : memory;
    emitTripUpdate({
      tripId,
      eventType: 'MEMORY_ADDED',
      participantIds,
      actorUserId: data.authorId || null,
      payload: { memoryId: memory.id, stopId: memory.stopId || null },
    });
    return result;
  }

  async updateTripMemoryPrivacy(tripId, memoryId, patch = {}, actorUserId = null) {
    const participantIds = await getTripParticipantsAndCheckRole(tripId, actorUserId, true);
    const updated = await feedRepository.updateMemoryPrivacy(tripId, memoryId, patch);
    if (!updated) {
      const err = new Error('Memory not found');
      err.code = 'NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }
    if (patch.allowAnonymousPoiPhoto === false && updated.photoUri) {
      await placeUgcRepository.revokeAnonymousPhoto(updated.photoUri);
    } else if (patch.allowAnonymousPoiPhoto === true && updated.locationName) {
      await placeUgcRepository.recordAnonymousVerifiedPoi({
        name: updated.locationName,
        city: updated.city || 'Da Nang',
        category: updated.category || 'Sights',
        address: updated.address || '',
        lat: updated.lat,
        lng: updated.lng,
        photoUrl: updated.photoUri || null,
        verifiedAt: new Date().toISOString(),
      });
    }
    emitTripUpdate({
      tripId,
      eventType: 'MEMORY_PRIVACY_UPDATED',
      participantIds,
      actorUserId,
    });
    return updated;
  }

  async deleteTripMemory(tripId, memoryId, actorUserId = null) {
    const participantIds = await getTripParticipantsAndCheckRole(tripId, actorUserId, true);
    const deleted = await feedRepository.deleteMemory(tripId, memoryId);
    if (!deleted) {
      const err = new Error('Memory not found');
      err.code = 'NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }
    emitTripUpdate({
      tripId,
      eventType: 'MEMORY_DELETED',
      participantIds,
      actorUserId,
    });
    return { deleted: true };
  }
}

module.exports = new FeedService();
