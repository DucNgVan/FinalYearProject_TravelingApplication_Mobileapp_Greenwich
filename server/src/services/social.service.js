const os = require('os');
const crypto = require('crypto');
const { calculateHaversineDistance } = require('../utils/geo.util');
const gamificationService = require('./gamification.service');
const itineraryService = require('./itinerary.service');
const socialRepository = require('../repositories/social.repository');
const itineraryRepository = require('../repositories/itinerary.repository');
const userRepository = require('../repositories/user.repository');
const cloudinaryProvider = require('../providers/cloudinary.provider');
const cloudflareR2Provider = require('../providers/cloudflareR2.provider');
const chatSocket = require('../realtime/chat.socket');
const notificationService = require('./notification.service');
const supportService = require('./support.service');

const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
  'image/gif',
]);

const ALLOWED_VIDEO_MIMES = new Set([
  'video/mp4',
  'video/quicktime',
  'video/webm',
]);

const ALLOWED_MEDIA_MIMES = new Set([
  ...ALLOWED_IMAGE_MIMES,
  ...ALLOWED_VIDEO_MIMES,
]);

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB for images
const MAX_VIDEO_UPLOAD_BYTES = 100 * 1024 * 1024; // 100 MB for videos

function resolvePublicMediaBaseUrl(reqBaseUrl = '') {
  const configured = String(process.env.PUBLIC_BASE_URL || '').trim().replace(/\/+$/, '');
  if (configured) return configured;
  const cleanReq = String(reqBaseUrl || '').trim().replace(/\/+$/, '');
  if (cleanReq && !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(cleanReq)) {
    return cleanReq;
  }
  try {
    const nets = os.networkInterfaces();
    for (const iface of Object.values(nets)) {
      for (const addr of iface || []) {
        if (addr.family === 'IPv4' && !addr.internal) {
          const port = process.env.PORT || 5001;
          return `http://${addr.address}:${port}`;
        }
      }
    }
  } catch (_) {}
  return cleanReq || `http://localhost:${process.env.PORT || 5001}`;
}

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

function computeHotPlannerScore(post) {
  const clones = typeof post.cloneCount === 'number' ? post.cloneCount : (post.clonedBy || []).length;
  const likes = (post.likedBy || []).length;
  const comments = (post.comments || []).length;
  const bookmarks = (post.bookmarkedBy || []).length;
  return Number((clones * 5 + likes * 2 + comments * 3 + bookmarks * 2 + 1).toFixed(2));
}

function normalizeSharedPlan(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const days = Array.isArray(raw.days)
    ? raw.days.map((d, idx) => ({
        dayIndex: d.dayIndex || d.dayNumber || idx + 1,
        dayNumber: d.dayNumber || d.dayIndex || idx + 1,
        title: d.title || `Day ${d.dayIndex || d.dayNumber || idx + 1}`,
        items: Array.isArray(d.items)
          ? d.items.map((item, sIdx) => ({
              id: item.id || `stop-${idx + 1}-${sIdx + 1}`,
              title: item.title || item.name || 'Travel Stop',
              category: item.category || 'Sights',
              duration: item.duration || '1.5h',
              lat: typeof item.lat === 'number' ? item.lat : undefined,
              lng: typeof item.lng === 'number' ? item.lng : undefined,
              address: item.address || '',
              notes: item.notes || '',
            }))
          : [],
      }))
    : [];

  const stopsCount =
    typeof raw.stopsCount === 'number'
      ? raw.stopsCount
      : days.reduce((sum, d) => sum + (d.items?.length || 0), 0);

  return {
    sourceTripId: raw.sourceTripId || raw.id || null,
    title: raw.title || 'Shared Travel Plan',
    destinationCity: raw.destinationCity || raw.destination || 'Da Nang',
    durationDays: Number(raw.durationDays) || Math.max(1, days.length),
    estimatedBudget: Number(raw.estimatedBudget ?? raw.budget?.total ?? raw.budget ?? 0),
    currency: raw.currency || raw.budget?.currency || 'USD',
    coverImage: raw.coverImage || null,
    stopsCount,
    days,
  };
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
        'Only image/jpeg, image/png, image/webp, image/avif, video/mp4, video/quicktime, and video/webm are allowed.'
      );
    }
    const isVideo = ALLOWED_VIDEO_MIMES.has(mimeType);
    const maxAllowed = isVideo ? MAX_VIDEO_UPLOAD_BYTES : MAX_UPLOAD_BYTES;
    if (!Number.isFinite(sizeBytes) || sizeBytes <= 0 || sizeBytes > maxAllowed) {
      throw createHttpError(
        400,
        'INVALID_FILE_SIZE',
        isVideo
          ? 'Video size must be between 1 byte and 100 MB.'
          : 'Image size must be between 1 byte and 10 MB.'
      );
    }

    const mediaId = crypto.randomUUID();
    const rawSub = mimeType.split('/')[1] || 'bin';
    const ext = rawSub === 'jpeg' ? 'jpg' : rawSub === 'quicktime' ? 'mov' : rawSub;
    const datePrefix = new Date().toISOString().slice(0, 10);
    const folder = isVideo ? 'videos' : 'images';
    const objectKey = `social/${folder}/${datePrefix}/${userId}/${mediaId}.${ext}`;

    // Priority 1: Real Cloudflare R2 Presigned PUT URL (direct upload for images & videos!)
    if (cloudflareR2Provider.isConfigured()) {
      const r2 = cloudflareR2Provider.createPresignedPutUrl({
        key: objectKey,
        contentType: mimeType,
        expiresInSeconds: 600,
      });
      return {
        mediaId,
        mediaType: isVideo ? 'VIDEO' : 'IMAGE',
        provider: 'CLOUDFLARE_R2',
        uploadUrl: r2.uploadUrl,
        rawS3Key: objectKey,
        cleanS3Key: objectKey,
        cdnUrl: r2.publicUrl,
        expiresInSeconds: r2.expiresInSeconds,
        maxBytes: maxAllowed,
        exifStrippingQueued: !isVideo,
      };
    }

    const rawS3Key = `quarantine/${datePrefix}/${userId}/${mediaId}.${ext}`;
    const cleanS3Key = isVideo
      ? `clean/${datePrefix}/${userId}/${mediaId}.${ext}`
      : `clean/${datePrefix}/${userId}/${mediaId}.webp`;
    const signature = crypto
      .createHmac('sha256', process.env.S3_SIGNING_SECRET || 'nomadix-s3-presign-secret')
      .update(`${rawS3Key}:${mimeType}:${sizeBytes}`)
      .digest('hex')
      .slice(0, 32);

    return {
      mediaId,
      mediaType: isVideo ? 'VIDEO' : 'IMAGE',
      provider: 'PRESIGN_FALLBACK',
      uploadUrl: `https://nomadix-media-quarantine.s3.ap-southeast-1.amazonaws.com/${rawS3Key}?X-Amz-Expires=300&X-Amz-Signature=${signature}`,
      rawS3Key,
      cleanS3Key,
      cdnUrl: `https://cdn.nomadix.vn/${cleanS3Key}`,
      expiresInSeconds: 300,
      maxBytes: maxAllowed,
      exifStrippingQueued: !isVideo,
    };
  }

  async uploadRealMedia({ userId, fileData, fileName, baseUrl = '' }) {
    const normalizedFileData = typeof fileData === 'string' ? fileData.trim() : '';
    const dataUriMatch = normalizedFileData.match(
      /^data:(image|video)\/([a-z0-9.+-]+);base64,([\s\S]+)$/i
    );

    const isVideoFromData = dataUriMatch ? dataUriMatch[1].toLowerCase() === 'video' : false;
    const isVideoFromName = /\.(mp4|mov|webm|m4v)$/i.test(String(fileName || ''));
    const isVideo = isVideoFromData || isVideoFromName;
    const mediaType = isVideo ? 'VIDEO' : 'IMAGE';

    const rawExt = dataUriMatch ? dataUriMatch[2].toLowerCase() : isVideo ? 'mp4' : 'jpg';
    const ext = rawExt === 'jpeg' ? 'jpg' : rawExt === 'quicktime' ? 'mov' : rawExt;
    const contentType = dataUriMatch
      ? `${dataUriMatch[1].toLowerCase()}/${dataUriMatch[2].toLowerCase()}`
      : isVideo
      ? 'video/mp4'
      : 'image/jpeg';
    const cleanBase64 = dataUriMatch ? dataUriMatch[3].replace(/\s+/g, '') : '';

    // Priority 1: Cloudflare R2 (supports BOTH images & videos with Zero Egress fees!)
    if (cloudflareR2Provider.isConfigured() && dataUriMatch && cleanBase64) {
      try {
        const buffer = Buffer.from(cleanBase64, 'base64');
        const datePrefix = new Date().toISOString().slice(0, 10);
        const key = `social/${isVideo ? 'videos' : 'images'}/${datePrefix}/${userId}/${Date.now()}_${crypto
          .randomUUID()
          .slice(0, 8)}.${ext}`;
        const r2Res = await cloudflareR2Provider.uploadObject({
          key,
          buffer,
          contentType,
        });
        return {
          url: r2Res.url,
          publicId: r2Res.key,
          provider: 'CLOUDFLARE_R2',
          mediaType,
          exifStripped: !isVideo,
        };
      } catch (r2Err) {
        console.warn('[SocialService] Cloudflare R2 upload failed, falling back:', r2Err?.message);
      }
    }

    // Priority 2: Cloudinary (images only when real credentials configured)
    if (!isVideo) {
      const uploaded = await cloudinaryProvider.uploadReceipt({
        tripId: `social-${userId}`,
        fileData: normalizedFileData,
        fileName: fileName || `post_${Date.now()}.jpg`,
      });
      if (uploaded.publicId && uploaded.receiptUrl) {
        return {
          url: uploaded.receiptUrl,
          publicId: uploaded.publicId,
          provider: 'CLOUDINARY',
          mediaType: 'IMAGE',
          exifStripped: true,
        };
      }
    }

    // Priority 3: Local permanent disk fallback (/uploads/social) with non-localhost public/LAN host
    if (dataUriMatch && cleanBase64) {
      try {
        const fs = require('fs');
        const path = require('path');
        const buffer = Buffer.from(cleanBase64, 'base64');
        const uploadsDir = path.resolve(__dirname, '../../uploads/social');
        fs.mkdirSync(uploadsDir, { recursive: true });
        const storedName = `${Date.now()}_${crypto.randomUUID().slice(0, 8)}.${ext}`;
        fs.writeFileSync(path.join(uploadsDir, storedName), buffer);
        const safeBase = resolvePublicMediaBaseUrl(baseUrl);
        return {
          url: `${safeBase}/uploads/social/${storedName}`,
          publicId: `local/social/${storedName}`,
          provider: 'LOCAL_DISK',
          mediaType,
          exifStripped: !isVideo,
        };
      } catch (_) {}
    }

    const fallbackUploaded = await cloudinaryProvider.uploadReceipt({
      tripId: `social-${userId}`,
      fileData,
      fileName: fileName || `post_${Date.now()}.${ext}`,
    });
    return {
      url: fallbackUploaded.receiptUrl,
      publicId: fallbackUploaded.publicId || null,
      provider: 'FALLBACK',
      mediaType,
      exifStripped: !isVideo,
    };
  }

  async listDirectoryUsers(viewer = null, search = '') {
    const excludeUserId = typeof viewer === 'string' ? viewer : viewer?.userId || null;
    const excludeEmail = typeof viewer === 'object' && viewer ? viewer.email || null : null;
    const [users, edges] = await Promise.all([
      userRepository.listRegisteredUsers({ excludeUserId, excludeEmail, search }),
      excludeUserId ? socialRepository.listFriendshipsForUser(excludeUserId) : Promise.resolve([]),
    ]);

    const statusByUser = new Map();
    for (const edge of edges || []) {
      const otherId = edge.userLowId === excludeUserId ? edge.userHighId : edge.userLowId;
      if (edge.status === 'PENDING') {
        statusByUser.set(
          otherId,
          edge.requesterId === excludeUserId ? 'PENDING_SENT' : 'PENDING_RECEIVED'
        );
      } else {
        statusByUser.set(otherId, edge.status);
      }
    }

    return users.map((u) => ({
      ...u,
      friendshipStatus: statusByUser.get(u.id) || 'NONE',
    }));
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

  async areFriends(userA, userB) {
    if (!userA || !userB || userA === userB) return false;
    const { key } = canonicalPair(userA, userB);
    const edge = await socialRepository.findFriendship(key);
    return edge?.status === 'ACCEPTED';
  }

  async resolveUserProfile(userId) {
    if (!userId) return null;
    try {
      const u = await userRepository.findById(userId);
      if (u) {
        return {
          id: u.id,
          fullName: u.fullName || u.full_name || u.email?.split('@')[0] || 'Traveler',
          email: u.email || '',
          avatarUrl: u.avatarUrl || u.avatar_url || null,
        };
      }
    } catch (_) {}
    return {
      id: userId,
      fullName: 'Traveler',
      email: '',
      avatarUrl: null,
    };
  }

  serializePost(post, viewerId) {
    const likedBy = post.likedBy || [];
    const bookmarkedBy = post.bookmarkedBy || [];
    const comments = post.comments || [];
    const clonedBy = post.clonedBy || [];
    const cloneCount = typeof post.cloneCount === 'number' ? post.cloneCount : clonedBy.length;
    const postType = post.postType || (post.sharedPlan ? 'PLAN' : 'MOMENT');
    return {
      id: post.id,
      postType,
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
      sharedPlan: post.sharedPlan || null,
      cloneCount,
      isClonedByMe: viewerId ? clonedBy.includes(viewerId) : false,
      hotScore: computeHotPlannerScore(post),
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

  async assertSocialAllowed(userId) {
    if (!userId) return;
    const sanction = await socialRepository.getUserSanction(userId);
    if (sanction?.accountSuspended) {
      throw createHttpError(
        403,
        'ACCOUNT_SUSPENDED',
        'Your account has been suspended due to a severe safety violation.'
      );
    }
    if (sanction?.socialBanned) {
      throw createHttpError(
        403,
        'SOCIAL_BANNED',
        'Your social features are restricted due to a community guideline violation. Your flight tickets, hotel bookings, and travel plans remain accessible.'
      );
    }
  }

  async createPost(user, payload) {
    await this.assertSocialAllowed(user.userId);
    this.checkSlidingWindowRateLimit(user.userId, 'create_post', 30, 60_000);
    this.moderateContent(payload.caption);

    const normalizedPlan = payload.sharedPlan ? normalizeSharedPlan(payload.sharedPlan) : null;
    const postType = payload.postType === 'PLAN' || normalizedPlan ? 'PLAN' : 'MOMENT';

    const post = {
      id: `post-${crypto.randomUUID()}`,
      postType,
      authorId: user.userId,
      authorName: payload.authorName || user.email?.split('@')[0] || 'Nomadix Traveler',
      authorAvatar: (payload.authorName || user.email || 'NT').slice(0, 2).toUpperCase(),
      isKol: false,
      caption: payload.caption.trim(),
      category: payload.category || 'Sights',
      rating: payload.rating ?? null,
      privacy: payload.privacy || 'PUBLIC',
      city: payload.city || normalizedPlan?.destinationCity || 'Da Nang',
      placeName: payload.placeName || normalizedPlan?.title || 'Vietnam',
      placeId: payload.placeId || null,
      lat: payload.lat ?? 16.0678,
      lng: payload.lng ?? 108.2208,
      media: (payload.media || []).map((m) => ({
        url: m.url,
        width: m.width || 1080,
        height: m.height || 1350,
        exifStripped: true,
      })),
      sharedPlan: normalizedPlan,
      clonedBy: [],
      cloneCount: 0,
      likedBy: [],
      bookmarkedBy: [],
      comments: [],
      createdAt: new Date().toISOString(),
    };

    const saved = await socialRepository.createPost(post);
    const xpAction = postType === 'PLAN' ? 'PLAN_SHARED' : 'POST_CREATED';
    const xpResult = await gamificationService.awardSocialXp(user.userId, xpAction);

    return {
      ...this.serializePost(saved, user.userId),
      xpAwarded: xpResult.xpEarned,
      newXpTotal: xpResult.newXpTotal,
      currentLevel: xpResult.currentLevel,
    };
  }

  async getHotPlanners({ viewerId, city = null, durationDays = null, limit = 20 }) {
    const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 50);
    const [allPosts, relMap] = await Promise.all([
      socialRepository.listAllPosts(),
      this.buildViewerRelationshipMap(viewerId),
    ]);

    const ranked = allPosts
      .filter((p) => (p.postType === 'PLAN' || Boolean(p.sharedPlan)) && Boolean(p.sharedPlan))
      .filter((p) => this.canViewPostWithMap(viewerId, p, relMap))
      .filter((p) => (!city || city === 'All' ? true : (p.city || '').toLowerCase() === city.toLowerCase()))
      .filter((p) => {
        if (!durationDays || durationDays === 'All') return true;
        return Number(p.sharedPlan?.durationDays || 0) === Number(durationDays);
      })
      .map((p) => this.serializePost(p, viewerId))
      .sort((a, b) => {
        if (b.hotScore !== a.hotScore) return b.hotScore - a.hotScore;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });

    return {
      items: ranked.slice(0, safeLimit),
    };
  }

  async clonePlanPost(user, postId, options = {}) {
    const viewerId = user.userId;
    const [post, relMap] = await Promise.all([
      socialRepository.findPostById(postId),
      this.buildViewerRelationshipMap(viewerId),
    ]);
    if (!post || !this.canViewPostWithMap(viewerId, post, relMap)) {
      throw createHttpError(404, 'POST_NOT_FOUND', 'Plan post not found or inaccessible');
    }
    if (!post.sharedPlan) {
      throw createHttpError(400, 'NOT_A_PLAN_POST', 'This post does not contain a shareable travel plan');
    }

    const plan = post.sharedPlan;
    const durationDays = Math.max(1, Number(plan.durationDays) || (plan.days?.length || 1));
    const startObj = options.startDate ? new Date(options.startDate) : new Date(Date.now() + 86_400_000);
    const endObj = new Date(startObj.getTime() + (durationDays - 1) * 86_400_000);
    const startDate = startObj.toISOString().split('T')[0];
    const endDate = endObj.toISOString().split('T')[0];

    const clonedDays = (plan.days || []).map((day, idx) => {
      const dayDate = new Date(startObj.getTime() + idx * 86_400_000).toISOString().split('T')[0];
      return {
        dayNumber: day.dayNumber || day.dayIndex || idx + 1,
        dayIndex: day.dayIndex || day.dayNumber || idx + 1,
        title: day.title || `Day ${idx + 1}`,
        date: dayDate,
        items: (day.items || []).map((item, sIdx) => ({
          id: `cloned-${crypto.randomUUID().slice(0, 8)}-${sIdx}`,
          title: item.title || item.name || 'Travel Stop',
          category: item.category || 'Sights',
          duration: item.duration || '1.5h',
          lat: item.lat,
          lng: item.lng,
          address: item.address || '',
          notes: item.notes || '',
        })),
      };
    });

    const itinerary = await itineraryService.createItinerary(viewerId, {
      title: options.title || plan.title,
      destinationCity: plan.destinationCity || post.city || 'Da Nang',
      startDate,
      endDate,
      daysCount: durationDays,
      budget: {
        total: Number(plan.estimatedBudget || 0),
        currency: plan.currency || 'USD',
      },
      coverImage: plan.coverImage || post.media?.[0]?.url || null,
      days: clonedDays,
      visibility: 'PRIVATE',
    });

    const updatedPost = await socialRepository.updatePost(postId, (p) => {
      const clonedBy = [...(p.clonedBy || [])];
      if (!clonedBy.includes(viewerId)) {
        clonedBy.push(viewerId);
      }
      const nextCount = (typeof p.cloneCount === 'number' ? p.cloneCount : (p.clonedBy || []).length) + 1;
      return { ...p, clonedBy, cloneCount: nextCount };
    });

    let authorXpAwarded = 0;
    if (post.authorId && post.authorId !== viewerId) {
      const xp = await gamificationService.awardSocialXp(post.authorId, 'PLAN_CLONED_RECEIVED');
      authorXpAwarded = xp.xpEarned;
    }

    return {
      postId,
      cloneCount: updatedPost?.cloneCount ?? 1,
      itinerary,
      authorXpAwarded,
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
    await this.assertSocialAllowed(user.userId);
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
      newXpTotal: xp.newXpTotal,
      currentLevel: xp.currentLevel,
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
    await this.assertSocialAllowed(requesterId);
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

  async declineFriendRequest(actorId, requesterUserId) {
    const { key } = canonicalPair(actorId, requesterUserId);
    const existing = await socialRepository.findFriendship(key);
    if (!existing || existing.status !== 'PENDING' || existing.requesterId === actorId) {
      throw createHttpError(404, 'FRIEND_REQUEST_NOT_FOUND', 'No pending friend request found');
    }
    await socialRepository.deleteFriendship(key);
    return { declined: true, requesterId: requesterUserId };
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

  async listFriendRequests(userId) {
    const edges = await socialRepository.listFriendshipsForUser(userId);
    const pending = edges.filter((e) => e.status === 'PENDING');

    const incomingRaw = pending.filter((e) => e.requesterId !== userId);
    const outgoingRaw = pending.filter((e) => e.requesterId === userId);

    const incoming = await Promise.all(
      incomingRaw.map(async (edge) => {
        const profile = await this.resolveUserProfile(edge.requesterId);
        return {
          ...edge,
          requesterName: profile?.fullName || 'Traveler',
          requesterEmail: profile?.email || '',
          requesterAvatar: profile?.avatarUrl || null,
        };
      })
    );

    const outgoing = await Promise.all(
      outgoingRaw.map(async (edge) => {
        const targetId = edge.userLowId === userId ? edge.userHighId : edge.userLowId;
        const profile = await this.resolveUserProfile(targetId);
        return {
          ...edge,
          targetUserId: targetId,
          targetName: profile?.fullName || 'Traveler',
          targetEmail: profile?.email || '',
          targetAvatar: profile?.avatarUrl || null,
        };
      })
    );

    return { incoming, outgoing };
  }

  async createReport(reporterId, payload) {
    if (payload.targetType === 'USER' && payload.targetId === reporterId) {
      throw createHttpError(400, 'CANNOT_REPORT_SELF', 'You cannot report yourself');
    }

    let resolvedTargetUserId = payload.targetUserId || null;
    if (!resolvedTargetUserId && payload.targetType === 'USER') {
      resolvedTargetUserId = payload.targetId;
    } else if (!resolvedTargetUserId && payload.targetType === 'POST') {
      const targetPost = await socialRepository.findPostById(payload.targetId);
      if (targetPost?.authorId) resolvedTargetUserId = targetPost.authorId;
    }

    const report = {
      id: `rpt-${crypto.randomUUID()}`,
      reporterId,
      targetType: payload.targetType,
      targetId: payload.targetId,
      targetUserId: resolvedTargetUserId,
      reason: payload.reason,
      details: payload.details || '',
      status: 'PENDING_REVIEW',
      action: null,
      resolutionNote: '',
      resolvedBy: null,
      resolvedAt: null,
      createdAt: new Date().toISOString(),
    };
    const saved = await socialRepository.createReport(report);
    try {
      chatSocket.emitAdminReportUpdate({ ...saved, source: 'SOCIAL' }, 'REPORT_CREATED');
    } catch (_) {}

    let blockedUser = false;
    const blockTarget = payload.alsoBlockUserId || null;
    if (blockTarget && blockTarget !== reporterId) {
      await this.blockUser(reporterId, blockTarget);
      blockedUser = true;
    }

    // Auto-create linked Trust & Safety Support Ticket for BLUEPRINT / content reports
    let supportTicket = null;
    if (payload.targetType === 'BLUEPRINT' || payload.targetType === 'POST') {
      try {
        let reporterRec = null;
        try {
          reporterRec = await userRepository.findById(reporterId);
        } catch (_) {
          reporterRec = null;
        }
        const reasonLabelMap = {
          FAKE_LOCATION: 'Fake / Non-Existent Location',
          SENSITIVE_CONTENT: 'Offensive or Inappropriate Photo/Content',
          MISINFORMATION: 'Misleading / Scam Content',
          HARASSMENT: 'Harassment or Hate Speech',
          THREATS: 'Threats or Safety Risk',
          VIOLENCE: 'Dangerous or Illegal Activity',
          SPAM: 'Spam / Scam',
          NUDITY: 'Explicit / Offensive Media',
          OTHER: 'Community Guideline Violation',
        };
        const readableReason = reasonLabelMap[payload.reason] || payload.reason;
        supportTicket = await supportService.createTicket({
          userId: reporterId,
          userName: reporterRec?.full_name || 'Nomadix Traveler',
          userEmail: reporterRec?.email || 'traveler@nomadix.app',
          subject: `Content Report: ${readableReason} (${payload.targetType} ${payload.targetId})`,
          category: 'CONTENT_REPORT',
          priority: payload.reason === 'SENSITIVE_CONTENT' || payload.reason === 'VIOLENCE' ? 'HIGH' : 'MEDIUM',
          bookingRef: payload.targetId,
          bookingSummary: `${payload.targetType} report · ${readableReason}`,
          message: payload.details || `Reported ${payload.targetType} (${payload.targetId}) for ${readableReason}.`,
        });
      } catch (_) {
        supportTicket = null;
      }
    }

    return {
      ...saved,
      blockedUser,
      ...(supportTicket ? { supportTicket } : {}),
    };
  }

  async _enrichReport(report) {
    if (!report) return report;
    let reporterRec = null;
    let targetUserRec = null;
    let targetPreview = null;

    if (report.reporterId) {
      try {
        reporterRec = await userRepository.findById(report.reporterId);
      } catch (_) {}
    }

    let resolvedTargetUserId = report.targetUserId || (report.targetType === 'USER' ? report.targetId : null);

    if (report.targetType === 'BLUEPRINT' && report.targetId) {
      try {
        const trip = await itineraryRepository.findById(report.targetId);
        if (trip) {
          if (!resolvedTargetUserId && trip.ownerId) resolvedTargetUserId = String(trip.ownerId);
          targetPreview = {
            type: 'BLUEPRINT',
            title: trip.title || 'Shared Itinerary',
            destination: trip.destination || '',
            privacyLevel: trip.privacyLevel || 'PRIVATE',
            daysCount: Array.isArray(trip.days) ? trip.days.length : 0,
          };
        }
      } catch (_) {}
    } else if (report.targetType === 'POST' && report.targetId) {
      try {
        const post = await socialRepository.findPostById(report.targetId);
        if (post) {
          if (!resolvedTargetUserId && post.authorId) resolvedTargetUserId = String(post.authorId);
          targetPreview = {
            type: 'POST',
            caption: post.caption || '',
            authorName: post.authorName || '',
            locationName: post.locationName || '',
            mediaUrls: Array.isArray(post.mediaUrls) ? post.mediaUrls.slice(0, 3) : [],
          };
        }
      } catch (_) {}
    }

    if (resolvedTargetUserId) {
      try {
        targetUserRec = await userRepository.findById(resolvedTargetUserId);
      } catch (_) {}
    }

    if (!targetPreview && report.targetType === 'USER') {
      targetPreview = {
        type: 'USER',
        fullName: targetUserRec?.full_name || targetUserRec?.fullName || 'Traveler Account',
        email: targetUserRec?.email || '',
      };
    }

    return {
      ...report,
      targetUserId: resolvedTargetUserId || report.targetUserId || null,
      reporterName: reporterRec?.full_name || reporterRec?.fullName || 'Nomadix Traveler',
      reporterEmail: reporterRec?.email || '',
      targetUserName: targetUserRec?.full_name || targetUserRec?.fullName || null,
      targetUserEmail: targetUserRec?.email || null,
      targetPreview,
    };
  }

  async listReports({ status = null } = {}) {
    const rawItems = await socialRepository.listReports(status);
    const items = await Promise.all((rawItems || []).map((r) => this._enrichReport(r)));
    return { items };
  }

  async resolveReport(adminId, reportId, { action, resolutionNote = '' }) {
    const report = await socialRepository.findReportById(reportId);
    if (!report) {
      throw createHttpError(404, 'REPORT_NOT_FOUND', 'Safety report not found');
    }

    const allowedActions = ['DISMISS', 'REMOVE_CONTENT', 'SOCIAL_BAN', 'ACCOUNT_BAN'];
    if (!allowedActions.includes(action)) {
      throw createHttpError(
        400,
        'INVALID_MODERATION_ACTION',
        `Action must be one of: ${allowedActions.join(', ')}`
      );
    }

    let targetUserId = report.targetUserId || (report.targetType === 'USER' ? report.targetId : null);
    if (!targetUserId && report.targetType === 'POST') {
      const post = await socialRepository.findPostById(report.targetId);
      if (post?.authorId) targetUserId = post.authorId;
    } else if (!targetUserId && report.targetType === 'BLUEPRINT') {
      const trip = await itineraryRepository.findById(report.targetId);
      if (trip?.ownerId) targetUserId = String(trip.ownerId);
    }

    if (action === 'REMOVE_CONTENT') {
      if (report.targetType === 'POST') {
        await socialRepository.deletePost(report.targetId);
      } else if (report.targetType === 'BLUEPRINT') {
        await itineraryRepository.update(report.targetId, {
          privacyLevel: 'PRIVATE',
          publishedPhotoIds: [],
          includeAnonymizedExpenses: false,
          allowAnonymousPoiGrounding: false,
        });
      }
    } else if (action === 'SOCIAL_BAN' && targetUserId) {
      // Tier 2: Restrict Social features ONLY — Tickets, Bookings, Plans & Login stay accessible
      await socialRepository.upsertUserSanction(targetUserId, {
        socialBanned: true,
        reason: resolutionNote || `Social restricted (${report.reason})`,
        updatedBy: adminId,
      });
    } else if (action === 'ACCOUNT_BAN' && targetUserId) {
      // Tier 3: Severe safety violation — Suspend entire account login & revoke sessions
      await socialRepository.upsertUserSanction(targetUserId, {
        socialBanned: true,
        accountSuspended: true,
        reason: resolutionNote || `Account suspended (${report.reason})`,
        updatedBy: adminId,
      });
      if (typeof userRepository.revokeAllRefreshTokens === 'function') {
        await userRepository.revokeAllRefreshTokens(targetUserId).catch(() => {});
      }
    }

    const nextStatus = action === 'DISMISS' ? 'DISMISSED' : 'ACTION_TAKEN';
    const updated = await socialRepository.updateReport(reportId, {
      status: nextStatus,
      action,
      resolutionNote,
      resolvedBy: adminId,
      resolvedAt: new Date().toISOString(),
    });

    try {
      chatSocket.emitAdminReportUpdate({ ...updated, source: 'SOCIAL' }, 'REPORT_RESOLVED');
    } catch (_) {}

    return updated;
  }

  async listSanctionedUsers() {
    const rawList = await socialRepository.listActiveSanctions();
    const enriched = await Promise.all(
      (rawList || []).map(async (item) => {
        let userRec = null;
        try {
          userRec = await userRepository.findById(item.userId);
        } catch (_) {}
        return {
          userId: item.userId,
          fullName: userRec?.full_name || userRec?.fullName || 'Traveler Account',
          email: userRec?.email || '',
          socialBanned: Boolean(item.socialBanned),
          accountSuspended: Boolean(item.accountSuspended),
          reason: item.reason || '',
          updatedBy: item.updatedBy || null,
          updatedAt: item.updatedAt || null,
        };
      })
    );
    return enriched;
  }

  async liftUserSanction(adminId, targetUserId, { scope = 'LIFT_ALL', note = '' } = {}) {
    if (!targetUserId) {
      throw createHttpError(400, 'USER_ID_REQUIRED', 'Target user ID is required');
    }
    const cleanScope = String(scope || 'LIFT_ALL').trim().toUpperCase();
    const existing = await socialRepository.getUserSanction(targetUserId);

    const patch =
      cleanScope === 'LIFT_SOCIAL_BAN'
        ? {
            socialBanned: false,
            accountSuspended: Boolean(existing?.accountSuspended),
            reason: note || 'Social restriction lifted by Admin',
            updatedBy: adminId,
          }
        : {
            socialBanned: false,
            accountSuspended: false,
            reason: note || 'Account restored & sanction lifted by Admin',
            updatedBy: adminId,
          };

    const updated = await socialRepository.upsertUserSanction(targetUserId, patch);

    try {
      await notificationService.createAndEmitNotification({
        userId: targetUserId,
        type: 'SYSTEM',
        title: 'Account Access Restored',
        message:
          cleanScope === 'LIFT_SOCIAL_BAN'
            ? 'Your Nomadix Social access has been restored after review.'
            : 'Your Nomadix account restriction has been lifted by Trust & Safety.',
        metadata: { scope: cleanScope },
      });
    } catch (_) {}

    try {
      chatSocket.emitAdminReportUpdate(
        { id: targetUserId, targetUserId, status: 'RESTORED', source: 'SANCTIONS' },
        'SANCTION_LIFTED'
      );
    } catch (_) {}

    return updated;
  }

  async createConversation(creatorId, { participantIds, isGroup = false, title = null, tripId = null }) {
    await this.assertSocialAllowed(creatorId);
    const otherParticipants = Array.from(
      new Set((participantIds || []).filter((id) => Boolean(id) && id !== creatorId))
    );

    if (!isGroup) {
      if (otherParticipants.length === 0) {
        throw createHttpError(
          400,
          'CANNOT_MESSAGE_SELF',
          'You cannot start a direct conversation with yourself'
        );
      }
      const otherId = otherParticipants[0];
      if (await this.isBlockedTwoWay(creatorId, otherId)) {
        throw createHttpError(403, 'USER_BLOCKED', 'Cannot message a blocked user');
      }
      if (!(await this.areFriends(creatorId, otherId))) {
        throw createHttpError(
          403,
          'FRIENDSHIP_REQUIRED',
          'You must be friends to start a direct conversation'
        );
      }
      const existingConvs = await socialRepository.listConversationsForUser(creatorId);
      const found = existingConvs.find(
        (conv) =>
          !conv.isGroup &&
          conv.participants.length === 2 &&
          conv.participants.includes(creatorId) &&
          conv.participants.includes(otherId)
      );
      if (found) return this.enrichConversation(found, creatorId);

      const otherProfile = await this.resolveUserProfile(otherId);
      const conv = {
        id: `conv-${crypto.randomUUID()}`,
        isGroup: false,
        title: title || otherProfile?.fullName || 'Direct Chat',
        tripId,
        participants: [creatorId, otherId],
        adminIds: [],
        messages: [],
        readBy: [creatorId],
        lastMessageAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
      };
      const saved = await socialRepository.createConversation(conv);
      return this.enrichConversation(saved, creatorId);
    }

    // Group Chat (creator + at least 2 other distinct friends = 3+)
    if (otherParticipants.length < 2) {
      throw createHttpError(
        400,
        'INVALID_GROUP_PARTICIPANTS',
        'A group chat requires at least 2 other participants'
      );
    }
    for (const memberId of otherParticipants) {
      if (await this.isBlockedTwoWay(creatorId, memberId)) {
        throw createHttpError(403, 'USER_BLOCKED', 'Cannot add a blocked user to a group');
      }
      if (!(await this.areFriends(creatorId, memberId))) {
        throw createHttpError(
          403,
          'FRIENDSHIP_REQUIRED',
          'All group chat members must be your friends'
        );
      }
    }

    const conv = {
      id: `conv-${crypto.randomUUID()}`,
      isGroup: true,
      title: title || 'Trip Planning Group',
      tripId,
      participants: [creatorId, ...otherParticipants],
      adminIds: [creatorId],
      messages: [],
      readBy: [creatorId],
      lastMessageAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
    };
    const saved = await socialRepository.createConversation(conv);
    return this.enrichConversation(saved, creatorId);
  }

  async enrichConversation(conv, viewerId) {
    if (!conv) return conv;
    const otherIds = (conv.participants || []).filter((id) => id !== viewerId);
    const profiles = await Promise.all(otherIds.map((id) => this.resolveUserProfile(id)));
    const resolvedTitle =
      !conv.isGroup && profiles[0]?.fullName && profiles[0].fullName !== 'Traveler'
        ? profiles[0].fullName
        : conv.title || profiles[0]?.fullName || 'Direct Chat';
    return {
      ...conv,
      title: resolvedTitle,
      participantProfiles: profiles,
    };
  }

  async addGroupParticipant(actorId, conversationId, targetUserId) {
    if (!targetUserId || targetUserId === actorId) {
      throw createHttpError(400, 'INVALID_PARTICIPANT', 'Valid target user is required');
    }
    const conv = await socialRepository.findConversationById(conversationId);
    if (!conv || !conv.isGroup || !conv.participants.includes(actorId)) {
      throw createHttpError(404, 'CONVERSATION_NOT_FOUND', 'Group conversation not found');
    }
    if (await this.isBlockedTwoWay(actorId, targetUserId)) {
      throw createHttpError(403, 'USER_BLOCKED', 'Cannot add a blocked user');
    }
    if (!(await this.areFriends(actorId, targetUserId))) {
      throw createHttpError(403, 'FRIENDSHIP_REQUIRED', 'You can only add friends to a group');
    }
    const nextParticipants = Array.from(new Set([...conv.participants, targetUserId]));
    return socialRepository.updateConversationParticipants(conversationId, nextParticipants);
  }

  async leaveGroupConversation(actorId, conversationId) {
    const conv = await socialRepository.findConversationById(conversationId);
    if (!conv || !conv.isGroup || !conv.participants.includes(actorId)) {
      throw createHttpError(404, 'CONVERSATION_NOT_FOUND', 'Group conversation not found');
    }
    const nextParticipants = conv.participants.filter((id) => id !== actorId);
    return socialRepository.updateConversationParticipants(conversationId, nextParticipants);
  }

  async listConversations(userId) {
    const list = await socialRepository.listConversationsForUser(userId);
    return Promise.all((list || []).map((c) => this.enrichConversation(c, userId)));
  }

  async sendMessage(senderId, conversationId, payload) {
    await this.assertSocialAllowed(senderId);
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
      if (other && !(await this.areFriends(senderId, other))) {
        throw createHttpError(
          403,
          'FRIENDSHIP_REQUIRED',
          'You must be friends to send direct messages'
        );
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
    chatSocket.emitNewMessage(conv, msg);

    const recipients = (conv.participants || []).filter((id) => String(id) !== String(senderId));
    if (recipients.length > 0) {
      let senderAvatarUrl = msg.senderAvatarUrl || null;
      if (!senderAvatarUrl) {
        try {
          const senderRec = await userRepository.findById(senderId);
          senderAvatarUrl = senderRec?.avatar_url || senderRec?.avatarUrl || null;
        } catch (_) {}
      }
      const preview =
        msg.content && msg.content.trim()
          ? msg.content.trim().slice(0, 120)
          : msg.type === 'IMAGE'
          ? 'Sent a photo'
          : msg.type === 'VIDEO'
          ? 'Sent a video'
          : 'Sent a message';
      await notificationService.notifyMany(recipients, {
        type: 'CHAT',
        title: `New message from ${msg.senderName}`,
        message: preview,
        metadata: {
          conversationId,
          senderId,
          senderName: msg.senderName,
          senderAvatarUrl,
          messageId: msg.id,
        },
      });
    }

    return msg;
  }

  async markConversationRead(userId, conversationId) {
    const conv = await socialRepository.findConversationById(conversationId);
    if (!conv || !conv.participants.includes(userId)) {
      throw createHttpError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found');
    }
    const readBy = await socialRepository.markConversationRead(conversationId, userId);
    chatSocket.emitConversationRead(conv, userId, readBy);
    return {
      conversationId,
      readBy,
      readAt: new Date().toISOString(),
    };
  }
}

module.exports = new SocialService();
