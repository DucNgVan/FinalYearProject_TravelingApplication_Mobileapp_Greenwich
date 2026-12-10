const express = require('express');
const itineraryController = require('../controllers/itinerary.controller');
const blueprintService = require('../services/blueprint.service');
const itineraryEditorService = require('../services/itineraryEditor.service');
const { authenticate } = require('../middlewares/auth.middleware');
const {
  validate,
  createItinerarySchema,
  inviteCollaboratorSchema,
  updateStatusSchema,
  updateRoleSchema,
  joinItinerarySchema,
  addStopSchema,
  reorderSchema,
} = require('../middlewares/validate.middleware');

const router = express.Router();

// Base Itinerary CRUD
router.post('/', authenticate, validate(createItinerarySchema), (req, res, next) => {
  itineraryController.create(req, res, next);
});

router.get('/', authenticate, (req, res, next) => {
  itineraryController.getAll(req, res, next);
});

// Registered Traveler Lookup & Join via Real Invite Code (must precede /:id)
router.get('/users/search', authenticate, (req, res, next) => {
  itineraryController.searchUsers(req, res, next);
});

router.post('/join', authenticate, validate(joinItinerarySchema), (req, res, next) => {
  itineraryController.joinByCode(req, res, next);
});

router.get('/:id', authenticate, (req, res, next) => {
  itineraryController.getById(req, res, next);
});

// Privacy-First 3-Level Explicit Consent & Instant 1-Tap Revoke
router.patch('/:id/privacy', authenticate, async (req, res, next) => {
  try {
    const userId = req.user.userId || req.user.id;
    const data = await blueprintService.updateTripPrivacy(userId, req.params.id, req.body || {});
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return next(err);
  }
});

router.patch('/:id', authenticate, (req, res, next) => {
  itineraryController.update(req, res, next);
});

router.delete('/:id', authenticate, (req, res, next) => {
  itineraryController.delete(req, res, next);
});

// Squad Collaboration
router.post(
  '/:id/collaborators',
  authenticate,
  validate(inviteCollaboratorSchema),
  (req, res, next) => {
    itineraryController.invite(req, res, next);
  }
);

router.patch(
  '/:id/collaborators/:userId/status',
  authenticate,
  validate(updateStatusSchema),
  (req, res, next) => {
    itineraryController.updateStatus(req, res, next);
  }
);

router.patch(
  '/:id/collaborators/:userId/role',
  authenticate,
  validate(updateRoleSchema),
  (req, res, next) => {
    itineraryController.updateRole(req, res, next);
  }
);

router.delete(
  '/:id/collaborators/:userId',
  authenticate,
  (req, res, next) => {
    itineraryController.removeCollaborator(req, res, next);
  }
);

// Daily Stops & Reordering
router.post(
  '/:id/days/:dayNumber/items',
  authenticate,
  validate(addStopSchema),
  (req, res, next) => {
    itineraryController.addStop(req, res, next);
  }
);

router.put(
  '/:id/days/:dayNumber/reorder',
  authenticate,
  validate(reorderSchema),
  (req, res, next) => {
    itineraryController.reorder(req, res, next);
  }
);

// Smart Stop Swap Alternatives (Other Days in Trip + Nearby Corridor Places)
router.get('/:id/days/:dayNumber/alternatives', authenticate, async (req, res, next) => {
  try {
    const userId = req.user.userId || req.user.id;
    const data = await itineraryEditorService.getStopAlternatives(
      userId,
      req.params.id,
      req.params.dayNumber,
      { stopId: req.query.stopId || '', q: req.query.q || '' }
    );
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return next(err);
  }
});

// Direct Surgical Day Edit (CROSS_DAY_SWAP | MOVE_AND_DROP | SWAP_NEW | REMOVE | OPTIMIZE_DAY)
router.patch('/:id/days/:dayNumber/edit', authenticate, async (req, res, next) => {
  try {
    const userId = req.user.userId || req.user.id;
    const data = await itineraryEditorService.editTripDay(
      userId,
      req.params.id,
      req.params.dayNumber,
      req.body || {}
    );
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return next(err);
  }
});

// Packing Checklist
router.get('/:id/packing-list', authenticate, (req, res, next) => {
  itineraryController.getPackingList(req, res, next);
});

router.post('/:id/packing-list', authenticate, (req, res, next) => {
  itineraryController.addPackingItem(req, res, next);
});

router.patch('/:id/packing-list/:itemId/toggle', authenticate, (req, res, next) => {
  itineraryController.togglePackingItem(req, res, next);
});

router.delete('/:id/packing-list/:itemId', authenticate, (req, res, next) => {
  itineraryController.deletePackingItem(req, res, next);
});

module.exports = router;
