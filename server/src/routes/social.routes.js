const express = require('express');
const { z } = require('zod');
const { authenticate, optionalAuthenticate } = require('../middlewares/auth.middleware');
const socialService = require('../services/social.service');

const router = express.Router();

const presignSchema = z.object({
  mimeType: z.string().min(3),
  sizeBytes: z.number().positive(),
  fileName: z.string().max(255).optional(),
});

const uploadMediaSchema = z.object({
  fileName: z.string().max(255).optional(),
  fileData: z.string().optional().default(''),
});

const createPostSchema = z.object({
  caption: z.string().min(1).max(3000),
  category: z.enum(['Food', 'Sights', 'Stay', 'Adventure', 'Drinks', 'Restaurant']).default('Sights'),
  rating: z.number().min(1).max(5).optional(),
  privacy: z.enum(['PUBLIC', 'FRIENDS_ONLY', 'PRIVATE']).default('PUBLIC'),
  city: z.string().min(1).max(120).default('Đà Nẵng'),
  placeName: z.string().min(1).max(180).default('Việt Nam'),
  placeId: z.string().optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  authorName: z.string().max(120).optional(),
  media: z
    .array(
      z.object({
        url: z.string().min(1),
        width: z.number().optional(),
        height: z.number().optional(),
      })
    )
    .max(10)
    .default([]),
});

const commentSchema = z.object({
  body: z.string().min(1).max(1500),
});

const friendRequestSchema = z.object({
  targetUserId: z.string().min(1),
});

const friendAcceptSchema = z.object({
  requesterUserId: z.string().min(1),
});

const reportSchema = z.object({
  targetType: z.enum(['POST', 'COMMENT', 'USER', 'MESSAGE']),
  targetId: z.string().min(1),
  reason: z.enum(['SPAM', 'HARASSMENT', 'NUDITY', 'VIOLENCE', 'MISINFORMATION', 'OTHER']),
  details: z.string().max(1000).optional(),
});

const createConversationSchema = z.object({
  participantIds: z.array(z.string().min(1)).min(1),
  isGroup: z.boolean().optional().default(false),
  title: z.string().max(140).optional(),
  tripId: z.string().max(64).optional(),
});

const sendMessageSchema = z.object({
  type: z.enum(['TEXT', 'IMAGE', 'LOCATION_CARD', 'POST_CARD']).default('TEXT'),
  content: z.string().max(4000).optional().default(''),
  senderName: z.string().max(120).optional(),
  attachment: z.record(z.string(), z.any()).optional(),
});

function validateBody(schema) {
  return (req, res, next) => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
        },
      });
    }
    req.validatedBody = parsed.data;
    next();
  };
}

// 0. Real Registered Users Directory (for Friend Graph & 1-1 Direct Messaging)
router.get('/users', optionalAuthenticate, async (req, res, next) => {
  try {
    const data = await socialService.listDirectoryUsers(
      req.user?.userId || null,
      req.query.q || ''
    );
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

// 1. Direct-to-S3 Presigned URL & Real Cloudinary Media Upload
router.post('/media/presign', authenticate, validateBody(presignSchema), (req, res, next) => {
  try {
    const data = socialService.createPresignedMediaUpload({
      userId: req.user.userId,
      ...req.validatedBody,
    });
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

router.post('/media/upload', authenticate, validateBody(uploadMediaSchema), async (req, res, next) => {
  try {
    const data = await socialService.uploadRealMedia({
      userId: req.user.userId,
      ...req.validatedBody,
    });
    res.status(201).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

// 2. Hybrid News Feed with Cursor-based Pagination (Real DB)
router.get('/feed', optionalAuthenticate, async (req, res, next) => {
  try {
    const data = await socialService.getFeed({
      viewerId: req.user?.userId || null,
      limit: req.query.limit,
      cursor: req.query.cursor,
      city: req.query.city,
      category: req.query.category,
    });
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

// 3. Geo-Trending (5/20/50km radius + Time-Decay Score + Privacy/Block Guard)
router.get('/trending', optionalAuthenticate, async (req, res, next) => {
  try {
    const lat = req.query.lat !== undefined ? Number(req.query.lat) : 16.0678;
    const lng = req.query.lng !== undefined ? Number(req.query.lng) : 108.2208;
    const data = await socialService.getGeoTrending({
      viewerId: req.user?.userId || null,
      lat,
      lng,
      radiusKm: req.query.radiusKm || 20,
      category: req.query.category,
      limit: req.query.limit,
    });
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

// 4. Saved / Bookmarks Collection
router.get('/bookmarks', authenticate, async (req, res, next) => {
  try {
    const data = await socialService.getBookmarks(req.user.userId);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

// 5. Create Travel Post (+120 XP Gamification Reward + AI Moderation)
router.post('/posts', authenticate, validateBody(createPostSchema), async (req, res, next) => {
  try {
    const data = await socialService.createPost(req.user, req.validatedBody);
    res.status(201).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

// 6. Like / Comment / Bookmark Interactions
router.post('/posts/:postId/like', authenticate, async (req, res, next) => {
  try {
    const data = await socialService.toggleLike(req.user.userId, req.params.postId);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/posts/:postId/comments',
  authenticate,
  validateBody(commentSchema),
  async (req, res, next) => {
    try {
      const data = await socialService.addComment(req.user, req.params.postId, req.validatedBody.body);
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }
);

router.post('/posts/:postId/bookmark', authenticate, async (req, res, next) => {
  try {
    const data = await socialService.toggleBookmark(req.user.userId, req.params.postId);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

// 7. Canonical Friend Graph & Two-Way Block
router.post('/friends/request', authenticate, validateBody(friendRequestSchema), async (req, res, next) => {
  try {
    const data = await socialService.sendFriendRequest(req.user.userId, req.validatedBody.targetUserId);
    res.status(201).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

router.post('/friends/accept', authenticate, validateBody(friendAcceptSchema), async (req, res, next) => {
  try {
    const data = await socialService.acceptFriendRequest(req.user.userId, req.validatedBody.requesterUserId);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

router.delete('/friends/:targetUserId', authenticate, async (req, res, next) => {
  try {
    const data = await socialService.removeFriendship(req.user.userId, req.params.targetUserId);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

router.get('/friends', authenticate, async (req, res, next) => {
  try {
    const data = await socialService.listFriends(req.user.userId);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

router.post('/blocks', authenticate, validateBody(friendRequestSchema), async (req, res, next) => {
  try {
    const data = await socialService.blockUser(req.user.userId, req.validatedBody.targetUserId);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

// 8. Content Safety Report (App Store / Google Play UGC Compliance)
router.post('/reports', authenticate, validateBody(reportSchema), async (req, res, next) => {
  try {
    const data = await socialService.createReport(req.user.userId, req.validatedBody);
    res.status(201).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

// 9. Direct Messaging (1-1 & Group Chat + Location/Post Cards + Read Receipts)
router.get('/conversations', authenticate, async (req, res, next) => {
  try {
    const data = await socialService.listConversations(req.user.userId);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

router.post('/conversations', authenticate, validateBody(createConversationSchema), async (req, res, next) => {
  try {
    const data = await socialService.createConversation(req.user.userId, req.validatedBody);
    res.status(201).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/conversations/:conversationId/messages',
  authenticate,
  validateBody(sendMessageSchema),
  async (req, res, next) => {
    try {
      const data = await socialService.sendMessage(
        req.user.userId,
        req.params.conversationId,
        req.validatedBody
      );
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }
);

router.post('/conversations/:conversationId/read', authenticate, async (req, res, next) => {
  try {
    const data = await socialService.markConversationRead(req.user.userId, req.params.conversationId);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
