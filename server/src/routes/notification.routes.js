const express = require('express');
const router = express.Router();
const { authenticate } = require('../middlewares/auth.middleware');
const notificationService = require('../services/notification.service');

// GET /api/v1/notifications — List persisted notifications for logged-in user
router.get('/', authenticate, async (req, res, next) => {
  try {
    const userId = req.user?.userId || req.user?.id;
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
    const data = await notificationService.getUserNotifications(userId, limit);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/notifications — Persist & broadcast client-originated booking/system notification (e.g. Flight / Hotel)
router.post('/', authenticate, async (req, res, next) => {
  try {
    const userId = req.user?.userId || req.user?.id;
    const { type = 'INFO', title, message, metadata = {} } = req.body || {};
    if (!title || !String(title).trim()) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Notification title is required' },
      });
    }
    const created = await notificationService.createAndEmitNotification({
      userId,
      type,
      title: String(title).trim(),
      message: String(message || title).trim(),
      metadata,
    });
    res.status(201).json({ success: true, data: created });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/v1/notifications/read-all — Mark every notification as read
router.patch('/read-all', authenticate, async (req, res, next) => {
  try {
    const userId = req.user?.userId || req.user?.id;
    const data = await notificationService.markAllAsRead(userId);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/v1/notifications/:id/read — Mark a single notification as read
router.patch('/:id/read', authenticate, async (req, res, next) => {
  try {
    const userId = req.user?.userId || req.user?.id;
    const data = await notificationService.markAsRead(userId, req.params.id);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
