const express = require('express');
const { authenticate, optionalAuthenticate } = require('../middlewares/auth.middleware');
const blueprintService = require('../services/blueprint.service');

const router = express.Router();

// GET /api/v1/blueprints — Privacy-sanitized public Blueprint library with Trusted Author + Level Frame + Badges
router.get('/', optionalAuthenticate, async (req, res, next) => {
  try {
    const viewerId = req.user?.userId || req.user?.id || null;
    const data = await blueprintService.listPublicBlueprints({
      city: req.query.city || '',
      pace: req.query.pace || '',
      q: req.query.q || '',
      viewerId,
    });
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return next(err);
  }
});

// POST /api/v1/blueprints/:blueprintId/like — Toggle Like (+20 XP to author, anti-farm)
router.post('/:blueprintId/like', authenticate, async (req, res, next) => {
  try {
    const userId = req.user.userId || req.user.id;
    const data = await blueprintService.toggleLikeBlueprint(userId, req.params.blueprintId);
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return next(err);
  }
});

// POST /api/v1/blueprints/:blueprintId/save — Toggle Save/Bookmark (+30 XP to author, anti-farm)
router.post('/:blueprintId/save', authenticate, async (req, res, next) => {
  try {
    const userId = req.user.userId || req.user.id;
    const data = await blueprintService.toggleSaveBlueprint(userId, req.params.blueprintId);
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return next(err);
  }
});

// POST /api/v1/blueprints/:blueprintId/fork — Fork & Remix with Multi-Agent AI + Live Flight/Hotel Hints (+50 XP to author)
router.post('/:blueprintId/fork', authenticate, async (req, res, next) => {
  try {
    const userId = req.user.userId || req.user.id;
    const data = await blueprintService.forkAndRemixBlueprint(
      userId,
      req.params.blueprintId,
      req.body || {}
    );
    return res.status(201).json({ success: true, data });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
