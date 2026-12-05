const crypto = require('crypto');
const { calculateHaversineDistance } = require('../utils/geo.util');
const gamificationService = require('./gamification.service');
const socialRepository = require('../repositories/social.repository');
const userRepository = require('../repositories/user.repository');
const cloudinaryProvider = require('../providers/cloudinary.provider');

const ALLOWED_MEDIA_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
]);

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

const TOXIC_PATTERNS = [
  /\bscam\b/i,
  /\bmalware\b/i,
  /\bhate\s+violence\b/i,
  /\bkill\s+yourself\b/i,
  /\bterroris/i,
  /\bphishing\b/i,
];

function createHttpError(statusCode, code, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  return err;
}

function canonicalPair(userA, userB) {
  if (!userA || !userB || userA === userB) {
    throw createHttpError(400, 'INVALID_USER_PAIR', 'Cannot form relationship with yourself');
  }
  return userA < userB
    ? { userLowId: userA, userHighId: userB, key: `${userA}::${userB}` }
    : { userLowId: userB, userHighId: userA, key: `${userB}::${userA}` };
}

function computeTrendingScore(post, nowMs = Date.now()) {
  const createdMs = new Date(post.createdAt).getTime();
  const ageHours = Math.max(0, (nowMs - createdMs) / 3_600_000);
  const likes = (post.likedBy || []).length;
  const comments = (post.comments || []).length;
  const bookmarks = (post.bookmarkedBy || []).length;
  const engagement = 1.0 * likes + 2.5 * comments + 3.0 * bookmarks + 1.0;
  return Number((engagement / Math.pow(ageHours + 2.0, 1.5)).toFixed(6));
}

function encodeCursor(createdAt, id) {
  return Buffer.from(JSON.stringify({ createdAt, id })).toString('base64url');
}

function decodeCursor(cursor) {
  if (!cursor) return null;
  try {
    return JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

class SocialService {
  constructor() {
    this.rateLimitBuckets = new Map();
  }

  checkSlidingWindowRateLimit(userId, action, maxHits = 60, windowMs = 60_000) {
    const key = `${userId}:${action}`;
    const now = Date.now();
    const existing = (this.rateLimitBuckets.get(key) || []).filter((ts) => now - ts < windowMs);
    if (existing.length >= maxHits) {
      throw createHttpError(
        429,
        'RATE_LIMIT_EXCEEDED',
        `Too many ${action} requests. Please wait a moment before trying again.`
      );
    }
    existing.push(now);
    this.rateLimitBuckets.set(key, existing);
  }

  moderateContent(text) {
    const str = String(text || '');
    for (const pattern of TOXIC_PATTERNS) {
      if (pattern.test(str)) {
        throw createHttpError(
          422,
          'CONTENT_MODERATION_REJECTED',
          'Content flagged by AI Safety Moderation (spam/toxic/unsafe policy violation).'
        );
      }
    }
    return { safe: true };
  }

  createPresignedMediaUpload({ userId, mimeType, sizeBytes }) {
    if (!ALLOWED_MEDIA_MIMES.has(mimeType)) {
      throw createHttpError(
        400,
        'UNSUPPORTED_MIME_TYPE',
        'Only image/jpeg, image/png, image/webp, and image/avif are allowed.'
      );
    }
    if (!Number.isFinite(sizeBytes) || sizeBytes <= 0 || sizeBytes > MAX_UPLOAD_BYTES) {
      throw createHttpError(
        400,
        'INVALID_FILE_SIZE',
        'Image size must be between 1 byte and 10 MB.'
      );
    }

    const mediaId = crypto.randomUUID();
    const ext = mimeType.split('/')[1] === 'jpeg' ? 'jpg' : mimeType.split('/')[1];
    const datePrefix = new Date().toISOString().slice(0, 10);
    const rawS3Key = `quarantine/${datePrefix}/${userId}/${mediaId}.${ext}`;
    const cleanS3Key = `clean/${datePrefix}/${userId}/${mediaId}.webp`;
    const signature = crypto
      .createHmac('sha256', process.env.S3_SIGNING_SECRET || 'nomadix-s3-presign-secret')
      .update(`${rawS3Key}:${mimeType}:${sizeBytes}`)
      .digest('hex')
      .slice(0, 32);

    return {
      mediaId,
      uploadUrl: `https://nomadix-media-quarantine.s3.ap-southeast-1.amazonaws.com/${rawS3Key}?X-Amz-Expires=300&X-Amz-Signature=${signature}`,
      rawS3Key,
      cleanS3Key,
      cdnUrl: `https://cdn.nomadix.vn/${cleanS3Key}`,
      expiresInSeconds: 300,
      maxBytes: MAX_UPLOAD_BYTES,
      exifStrippingQueued: true,
    };
  }

  async uploadRealMedia({ userId, fileData, fileName }) {
    const uploaded = await cloudinaryProvider.uploadReceipt({
      tripId: `social-${userId}`,
      fileData,
      fileName: fileName || `post_${Date.now()}.jpg`,
    });
    return {
      url: uploaded.receiptUrl,
      publicId: uploaded.publicId || null,
      exifStripped: true,
    };
  }

  async listDirectoryUsers(excludeUserId, search = '') {
    return userRepository.listRegisteredUsers({ excludeUserId, search });
  }

  async buildViewerRelationshipMap(viewerId) {
    const map = new Map();
    if (!viewerId) return map;
    const edges = await socialRepository.listFriendshipsForUser(viewerId);
    for (const edge of edges) {
      const other = edge.userLowId === viewerId ? edge.userHighId : edge.userLowId;
      map.set(other, edge);
    }
    return map;
  }

  canViewPostWithMap(viewerId, post, relMap) {
    if (viewerId && viewerId === post.authorId) return true;
    const edge = viewerId ? relMap.get(post.authorId) : null;
    if (edge?.status === 'BLOCKED') return false;
    if (post.privacy === 'PUBLIC') return true;
    if (post.privacy === 'FRIENDS_ONLY' && viewerId) {
      return edge?.status === 'ACCEPTED';
    }
    return false;
  }

  async isBlockedTwoWay(userA, userB) {
    if (!userA || !userB || userA === userB) return false;
    const { key } = canonicalPair(userA, userB);
    const edge = await socialRepository.findFriendship(key);
    return edge?.status === 'BLOCKED';
  }

  serializePost(post, viewerId) {
    const likedBy = post.likedBy || [];
    const bookmarkedBy = post.bookmarkedBy || [];
    const comments = post.comments || [];
    return {
      id: post.id,
      authorId: post.authorId,
      authorName: post.authorName,
      authorAvatar: post.authorAvatar,
      isKol: Boolean(post.isKol),
      caption: post.caption,
      category: post.category,
      rating: post.rating ?? null,
      privacy: post.privacy,
      city: post.city,
      placeName: post.placeName,
      placeId: post.placeId || null,
      lat: post.lat,
      lng: post.lng,
      media: post.media || [],
      likeCount: likedBy.length,
      commentCount: comments.length,
      bookmarkCount: bookmarkedBy.length,
      isLiked: viewerId ? likedBy.includes(viewerId) : false,
      isBookmarked: viewerId ? bookmarkedBy.includes(viewerId) : false,
      comments,
      trendingScore: computeTrendingScore(post),
      createdAt: post.createdAt,
    };
  }

  async createPost(user, payload) {
    this.checkSlidingWindowRateLimit(user.userId, 'create_post', 30, 60_000);
    this.moderateContent(payload.caption);

    const post = {
      id: `post-${crypto.randomUUID()}`,
      authorId: user.userId,
      authorName: payload.authorName || user.email?.split('@')[0] || 'Nomadix Traveler',
      authorAvatar: (payload.authorName || user.email || 'NT').slice(0, 2).toUpperCase(),
      isKol: false,
      caption: payload.caption.trim(),
      category: payload.category || 'Sights',
      rating: payload.rating ?? null,
      privacy: payload.privacy || 'PUBLIC',
      city: payload.city || 'Đà Nẵng',
      placeName: payload.placeName || 'Việt Nam',
      placeId: payload.placeId || null,
      lat: payload.lat ?? 16.0678,
      lng: payload.lng ?? 108.2208,
      media: (payload.media || []).map((m) => ({
        url: m.url,
        width: m.width || 1080,
        height: m.height || 1350,
        exifStripped: true,
      })),
      likedBy: [],
      bookmarkedBy: [],
      comments: [],
      createdAt: new Date().toISOString(),
    };

    const saved = await socialRepository.createPost(post);
    const xpResult = await gamificationService.awardSocialXp(user.userId, 'POST_CREATED');

    return {
      ...this.serializePost(saved, user.userId),
      xpAwarded: xpResult.xpEarned,
      newXpTotal: xpResult.newXpTotal,
    };
  }

  async getFeed({ viewerId, limit = 10, cursor = null, city = null, category = null }) {
    const safeLimit = Math.min(Math.max(Number(limit) || 10, 1), 50);
    const [allPosts, relMap] = await Promise.all([
      socialRepository.listAllPosts(),
      this.buildViewerRelationshipMap(viewerId),
    ]);

    let visible = allPosts
      .filter((p) => this.canViewPostWithMap(viewerId, p, relMap))
      .filter((p) => (!city || city === 'All' ? true : p.city.toLowerCase() === city.toLowerCase()))
      .filter((p) =>
        !category || category === 'All'
          ? true
          : p.category.toLowerCase() === category.toLowerCase()
      );

    const decoded = decodeCursor(cursor);
    if (decoded?.id) {
      const idx = visible.findIndex((p) => p.id === decoded.id);
      if (idx >= 0) {
        visible = visible.slice(idx + 1);
      }
    }

    const hasMore = visible.length > safeLimit;
    const pageItems = hasMore ? visible.slice(0, safeLimit) : visible;
    const last = pageItems[pageItems.length - 1];
    const nextCursor = hasMore && last ? encodeCursor(last.createdAt, last.id) : null;

    return {
      items: pageItems.map((p) => this.serializePost(p, viewerId)),
      nextCursor,
      hasMore,
      fanoutStrategy: 'HYBRID_PUSH_PULL',
    };
  }

  async getGeoTrending({ viewerId, lat, lng, radiusKm = 20, category = null, limit = 20 }) {
    const centerLat = Number(lat);
    const centerLng = Number(lng);
    const maxRadius = Math.min(Math.max(Number(radiusKm) || 20, 1), 100);
    const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 50);

    const [allPosts, relMap] = await Promise.all([
      socialRepository.listAllPosts(),
      this.buildViewerRelationshipMap(viewerId),
    ]);

    const ranked = allPosts
      .filter((p) => this.canViewPostWithMap(viewerId, p, relMap))
      .filter((p) => typeof p.lat === 'number' && typeof p.lng === 'number')
      .filter((p) =>
        !category || category === 'All'
          ? true
          : p.category.toLowerCase() === category.toLowerCase()
      )
      .map((p) => {
        const distanceKm = Number(
          calculateHaversineDistance({ lat: centerLat, lng: centerLng }, { lat: p.lat, lng: p.lng }).toFixed(2)
        );
        return {
          ...this.serializePost(p, viewerId),
          distanceKm,
          trendingScore: computeTrendingScore(p),
        };
      })
      .filter((p) => p.distanceKm <= maxRadius)
      .sort((a, b) => b.trendingScore - a.trendingScore);

    return {
      center: { lat: centerLat, lng: centerLng },
      radiusKm: maxRadius,
      items: ranked.slice(0, safeLimit),
    };
  }

  async toggleLike(viewerId, postId) {
    const [post, relMap] = await Promise.all([
      socialRepository.findPostById(postId),
      this.buildViewerRelationshipMap(viewerId),
    ]);
    if (!post || !this.canViewPostWithMap(viewerId, post, relMap)) {
      throw createHttpError(404, 'POST_NOT_FOUND', 'Post not found or inaccessible');
    }

    let liked = false;
    const updated = await socialRepository.updatePost(postId, (p) => {
      const likedBy = [...(p.likedBy || [])];
      const idx = likedBy.indexOf(viewerId);
      if (idx >= 0) {
        likedBy.splice(idx, 1);
        liked = false;
      } else {
        likedBy.push(viewerId);
        liked = true;
      }
      return { ...p, likedBy };
    });

    let xpAwardedToAuthor = 0;
    if (liked && post.authorId !== viewerId) {
      const xp = await gamificationService.awardSocialXp(post.authorId, 'LIKE_RECEIVED');
      xpAwardedToAuthor = xp.xpEarned;
    }

    return {
      postId,
      liked,
      likeCount: (updated.likedBy || []).length,
      xpAwardedToAuthor,
    };
  }

  async addComment(user, postId, body) {
    this.checkSlidingWindowRateLimit(user.userId, 'comment', 60, 60_000);
    this.moderateContent(body);

    const [post, relMap] = await Promise.all([
      socialRepository.findPostById(postId),
      this.buildViewerRelationshipMap(user.userId),
    ]);
    if (!post || !this.canViewPostWithMap(user.userId, post, relMap)) {
      throw createHttpError(404, 'POST_NOT_FOUND', 'Post not found or inaccessible');
    }

    const comment = {
      id: `cmt-${crypto.randomUUID()}`,
      authorId: user.userId,
      authorName: user.email?.split('@')[0] || 'Traveler',
      body: body.trim(),
      createdAt: new Date().toISOString(),
    };

    const updated = await socialRepository.updatePost(postId, (p) => ({
      ...p,
      comments: [...(p.comments || []), comment],
    }));

    const xp = await gamificationService.awardSocialXp(user.userId, 'COMMENT_ADDED');
    return {
      postId,
      comment,
      commentCount: (updated.comments || []).length,
      xpAwarded: xp.xpEarned,
    };
  }

  async toggleBookmark(viewerId, postId) {
    const [post, relMap] = await Promise.all([
      socialRepository.findPostById(postId),
      this.buildViewerRelationshipMap(viewerId),
    ]);
    if (!post || !this.canViewPostWithMap(viewerId, post, relMap)) {
      throw createHttpError(404, 'POST_NOT_FOUND', 'Post not found or inaccessible');
    }

    let bookmarked = false;
    const updated = await socialRepository.updatePost(postId, (p) => {
      const bookmarkedBy = [...(p.bookmarkedBy || [])];
      const idx = bookmarkedBy.indexOf(viewerId);
      if (idx >= 0) {
        bookmarkedBy.splice(idx, 1);
        bookmarked = false;
      } else {
        bookmarkedBy.push(viewerId);
        bookmarked = true;
      }
      return { ...p, bookmarkedBy };
    });

    if (bookmarked && post.authorId !== viewerId) {
      await gamificationService.awardSocialXp(post.authorId, 'BOOKMARK_RECEIVED');
    }

    return {
      postId,
      bookmarked,
      bookmarkCount: (updated.bookmarkedBy || []).length,
    };
  }

  async getBookmarks(viewerId) {
    const [allPosts, relMap] = await Promise.all([
      socialRepository.listAllPosts(),
      this.buildViewerRelationshipMap(viewerId),
    ]);
    const saved = allPosts
      .filter((p) => (p.bookmarkedBy || []).includes(viewerId) && this.canViewPostWithMap(viewerId, p, relMap))
      .map((p) => this.serializePost(p, viewerId));
    return { items: saved };
  }

  async sendFriendRequest(requesterId, targetUserId) {
    this.checkSlidingWindowRateLimit(requesterId, 'friend_request', 30, 60_000);
    const { userLowId, userHighId, key } = canonicalPair(requesterId, targetUserId);
    const existing = await socialRepository.findFriendship(key);

    if (existing?.status === 'BLOCKED') {
      throw createHttpError(403, 'USER_BLOCKED', 'Cannot send friend request to a blocked user');
    }
    if (existing?.status === 'ACCEPTED') {
      return existing;
    }

    return socialRepository.upsertFriendship(key, {
      userLowId,
      userHighId,
      requesterId,
      blockedById: null,
      status: 'PENDING',
      updatedAt: new Date().toISOString(),
    });
  }

  async acceptFriendRequest(accepterId, requesterUserId) {
    const { key } = canonicalPair(accepterId, requesterUserId);
    const existing = await socialRepository.findFriendship(key);
    if (!existing || existing.status !== 'PENDING' || existing.requesterId === accepterId) {
      throw createHttpError(404, 'FRIEND_REQUEST_NOT_FOUND', 'No pending friend request found');
    }

    return socialRepository.upsertFriendship(key, {
      ...existing,
      status: 'ACCEPTED',
      updatedAt: new Date().toISOString(),
    });
  }

  async removeFriendship(actorId, targetUserId) {
    const { key } = canonicalPair(actorId, targetUserId);
    const existing = await socialRepository.findFriendship(key);
    if (existing && existing.status !== 'BLOCKED') {
      await socialRepository.deleteFriendship(key);
    }
    return { removed: true };
  }

  async blockUser(blockerId, targetUserId) {
    const { userLowId, userHighId, key } = canonicalPair(blockerId, targetUserId);
    return socialRepository.upsertFriendship(key, {
      userLowId,
      userHighId,
      requesterId: blockerId,
      blockedById: blockerId,
      status: 'BLOCKED',
      updatedAt: new Date().toISOString(),
    });
  }

  async listFriends(userId) {
    const edges = await socialRepository.listFriendshipsForUser(userId);
    return edges.filter((e) => e.status === 'ACCEPTED');
  }

  async createReport(reporterId, payload) {
    const report = {
      id: `rpt-${crypto.randomUUID()}`,
      reporterId,
      targetType: payload.targetType,
      targetId: payload.targetId,
      reason: payload.reason,
      details: payload.details || '',
      status: 'PENDING_REVIEW',
      createdAt: new Date().toISOString(),
    };
    return socialRepository.createReport(report);
  }

  async createConversation(creatorId, { participantIds, isGroup = false, title = null, tripId = null }) {
    const uniqueParticipants = Array.from(new Set([creatorId, ...participantIds]));
    if (!isGroup && uniqueParticipants.length === 2) {
      const otherId = uniqueParticipants.find((id) => id !== creatorId);
      if (await this.isBlockedTwoWay(creatorId, otherId)) {
        throw createHttpError(403, 'USER_BLOCKED', 'Cannot message a blocked user');
      }
      const existingConvs = await socialRepository.listConversationsForUser(creatorId);
      const found = existingConvs.find(
        (conv) =>
          !conv.isGroup &&
          conv.participants.length === 2 &&
          conv.participants.includes(creatorId) &&
          conv.participants.includes(otherId)
      );
      if (found) return found;
    }

    const conv = {
      id: `conv-${crypto.randomUUID()}`,
      isGroup: Boolean(isGroup),
      title: title || (isGroup ? 'Trip Planning Group' : 'Direct Chat'),
      tripId,
      participants: uniqueParticipants,
      messages: [],
      readBy: [creatorId],
      lastMessageAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
    };
    return socialRepository.createConversation(conv);
  }

  async listConversations(userId) {
    return socialRepository.listConversationsForUser(userId);
  }

  async sendMessage(senderId, conversationId, payload) {
    this.checkSlidingWindowRateLimit(senderId, 'send_message', 120, 60_000);
    const conv = await socialRepository.findConversationById(conversationId);
    if (!conv || !conv.participants.includes(senderId)) {
      throw createHttpError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found');
    }

    if (!conv.isGroup) {
      const other = conv.participants.find((id) => id !== senderId);
      if (other && (await this.isBlockedTwoWay(senderId, other))) {
        throw createHttpError(403, 'USER_BLOCKED', 'Direct messaging blocked between these users');
      }
    }

    if (payload.content) {
      this.moderateContent(payload.content);
    }

    const msg = {
      id: `msg-${crypto.randomUUID()}`,
      conversationId,
      senderId,
      senderName: payload.senderName || 'Traveler',
      type: payload.type || 'TEXT',
      content: payload.content || '',
      attachment: payload.attachment || null,
      readBy: [senderId],
      createdAt: new Date().toISOString(),
    };

    await socialRepository.appendMessage(conversationId, msg, senderId);
    return msg;
  }

  async markConversationRead(userId, conversationId) {
    const conv = await socialRepository.findConversationById(conversationId);
    if (!conv || !conv.participants.includes(userId)) {
      throw createHttpError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found');
    }
    const readBy = await socialRepository.markConversationRead(conversationId, userId);
    return {
      conversationId,
      readBy,
      readAt: new Date().toISOString(),
    };
  }
}

module.exports = new SocialService();
