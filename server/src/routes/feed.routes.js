const express = require('express');
const feedService = require('../services/feed.service');
const { optionalAuthenticate } = require('../middlewares/auth.middleware');

const feedRouter = express.Router();
const memoryRouter = express.Router();

// GET /api/v1/feed
feedRouter.get('/', optionalAuthenticate, async (req, res, next) => {
  try {
    const posts = await feedService.listPosts();
    return res.status(200).json({ success: true, data: posts });
  } catch (err) {
    return next(err);
  }
});

// POST /api/v1/feed
feedRouter.post('/', optionalAuthenticate, async (req, res, next) => {
  try {
    const post = await feedService.createPost({
      ...req.body,
      authorId: req.user?.id || req.body?.authorId || 'guest',
      authorName: req.body?.authorName || req.user?.fullName || 'Nomadix Explorer',
      authorAvatar: req.body?.authorAvatar || req.user?.avatarUrl || null,
    });
    return res.status(201).json({ success: true, data: post });
  } catch (err) {
    return next(err);
  }
});

// POST /api/v1/feed/:postId/like
feedRouter.post('/:postId/like', optionalAuthenticate, async (req, res, next) => {
  try {
    const userId = req.user?.id || req.body?.userId || 'guest';
    const post = await feedService.toggleLike(req.params.postId, userId);
    return res.status(200).json({ success: true, data: post });
  } catch (err) {
    return next(err);
  }
});

// POST /api/v1/feed/:postId/comments
feedRouter.post('/:postId/comments', optionalAuthenticate, async (req, res, next) => {
  try {
    const post = await feedService.addComment(req.params.postId, {
      authorId: req.user?.id || req.body?.authorId || 'guest',
      authorName: req.body?.authorName || req.user?.fullName || 'Nomadix Explorer',
      text: req.body?.text,
    });
    return res.status(201).json({ success: true, data: post });
  } catch (err) {
    return next(err);
  }
});

// GET /api/v1/trips/:tripId/memories
memoryRouter.get('/:tripId/memories', optionalAuthenticate, async (req, res, next) => {
  try {
    const memories = await feedService.listTripMemories(req.params.tripId);
    return res.status(200).json({ success: true, data: memories });
  } catch (err) {
    return next(err);
  }
});

// POST /api/v1/trips/:tripId/memories
memoryRouter.post('/:tripId/memories', optionalAuthenticate, async (req, res, next) => {
  try {
    const memory = await feedService.addTripMemory(req.params.tripId, {
      ...req.body,
      authorId: req.user?.userId || req.user?.id || req.body?.authorId || 'guest',
      authorName: req.body?.authorName || req.user?.fullName || 'Nomadix Explorer',
    });
    return res.status(201).json({ success: true, data: memory });
  } catch (err) {
    return next(err);
  }
});

// PATCH /api/v1/trips/:tripId/memories/:memoryId/privacy (Granular revoke / Opt-in POI toggle)
memoryRouter.patch('/:tripId/memories/:memoryId/privacy', optionalAuthenticate, async (req, res, next) => {
  try {
    const actorUserId = req.user?.userId || req.user?.id || null;
    const updated = await feedService.updateTripMemoryPrivacy(
      req.params.tripId,
      req.params.memoryId,
      req.body || {},
      actorUserId
    );
    return res.status(200).json({ success: true, data: updated });
  } catch (err) {
    return next(err);
  }
});

// DELETE /api/v1/trips/:tripId/memories/:memoryId
memoryRouter.delete('/:tripId/memories/:memoryId', optionalAuthenticate, async (req, res, next) => {
  try {
    const actorUserId = req.user?.userId || req.user?.id || null;
    const result = await feedService.deleteTripMemory(req.params.tripId, req.params.memoryId, actorUserId);
    return res.status(200).json({ success: true, data: result });
  } catch (err) {
    return next(err);
  }
});

module.exports = { feedRouter, memoryRouter };
