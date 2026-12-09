const express = require('express');
const { authenticate } = require('../middlewares/auth.middleware');
const recapService = require('../services/recap.service');

const recapApiRouter = express.Router();
const recapPublicRouter = express.Router();

// POST /api/v1/trips/:tripId/recap-link — Create/update interactive shareable Web Recap link
recapApiRouter.post('/:tripId/recap-link', authenticate, async (req, res, next) => {
  try {
    const userId = req.user.userId || req.user.id;
    const baseUrl = process.env.PUBLIC_BASE_URL || `${req.protocol}://${req.get('host')}`;
    const data = await recapService.upsertRecapLink(userId, req.params.tripId, {
      ...(req.body || {}),
      baseUrl,
    });
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return next(err);
  }
});

// DELETE /api/v1/trips/:tripId/recap-link — Instant 1-tap revoke
recapApiRouter.delete('/:tripId/recap-link', authenticate, async (req, res, next) => {
  try {
    const userId = req.user.userId || req.user.id;
    const data = await recapService.revokeRecapLink(userId, req.params.tripId);
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return next(err);
  }
});

// GET /recap/:token — Public interactive HTML Web Recap page (returns 404 immediately once revoked)
recapPublicRouter.get('/:token', async (req, res, next) => {
  try {
    const html = await recapService.renderPublicRecapHtml(req.params.token);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.status(200).send(html);
  } catch (err) {
    if (err.statusCode === 404) {
      return res.status(404).send('<h1>Recap not found or revoked</h1>');
    }
    return next(err);
  }
});

module.exports = {
  recapApiRouter,
  recapPublicRouter,
};
