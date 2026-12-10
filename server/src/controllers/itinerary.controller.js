const itineraryService = require('../services/itinerary.service');

class ItineraryController {
  async create(req, res, next) {
    try {
      const userId = req.user.userId || req.user.id;
      const trip = await itineraryService.createItinerary(userId, req.body);
      return res.status(201).json({
        success: true,
        data: {
          itinerary: trip,
        },
      });
    } catch (err) {
      next(err);
    }
  }

  async getAll(req, res, next) {
    try {
      const userId = req.user.userId || req.user.id;
      const trips = await itineraryService.getUserItineraries(userId);
      return res.status(200).json({
        success: true,
        data: {
          itineraries: trips,
        },
      });
    } catch (err) {
      next(err);
    }
  }

  async searchUsers(req, res, next) {
    try {
      const userId = req.user.userId || req.user.id;
      const users = await itineraryService.searchInvitableUsers(userId, req.query.q || '');
      return res.status(200).json({
        success: true,
        data: { users },
      });
    } catch (err) {
      next(err);
    }
  }

  async joinByCode(req, res, next) {
    try {
      const userId = req.user.userId || req.user.id;
      const result = await itineraryService.joinByInviteCode(userId, req.body.inviteCode);
      return res.status(200).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  async getById(req, res, next) {
    try {
      const userId = req.user.userId || req.user.id;
      const trip = await itineraryService.getItineraryById(req.params.id, userId);
      return res.status(200).json({
        success: true,
        data: {
          itinerary: trip,
        },
      });
    } catch (err) {
      next(err);
    }
  }

  async invite(req, res, next) {
    try {
      const userId = req.user.userId || req.user.id;
      const result = await itineraryService.inviteCollaborator(
        req.params.id,
        userId,
        req.body
      );
      return res.status(200).json({
        success: true,
        data: {
          collaborators: result.collaborators,
          itinerary: result.itinerary,
        },
      });
    } catch (err) {
      next(err);
    }
  }

  async updateStatus(req, res, next) {
    try {
      const callerUserId = req.user.userId || req.user.id;
      const result = await itineraryService.updateCollaboratorStatus(
        req.params.id,
        req.params.userId,
        req.body.status,
        callerUserId
      );
      return res.status(200).json({
        success: true,
        data: {
          collaborators: result.collaborators,
          itinerary: result.itinerary,
        },
      });
    } catch (err) {
      next(err);
    }
  }

  async updateRole(req, res, next) {
    try {
      const callerUserId = req.user.userId || req.user.id;
      const result = await itineraryService.updateCollaboratorRole(
        req.params.id,
        callerUserId,
        req.params.userId,
        req.body.role
      );
      return res.status(200).json({
        success: true,
        data: {
          collaborators: result.collaborators,
          itinerary: result.itinerary,
        },
      });
    } catch (err) {
      next(err);
    }
  }

  async removeCollaborator(req, res, next) {
    try {
      const callerUserId = req.user.userId || req.user.id;
      const result = await itineraryService.removeCollaborator(
        req.params.id,
        callerUserId,
        req.params.userId
      );
      return res.status(200).json({
        success: true,
        data: {
          collaborators: result.collaborators,
          itinerary: result.itinerary,
        },
      });
    } catch (err) {
      next(err);
    }
  }

  async addStop(req, res, next) {
    try {
      const userId = req.user.userId || req.user.id;
      const updated = await itineraryService.addStop(
        req.params.id,
        userId,
        req.params.dayNumber,
        req.body
      );
      return res.status(201).json({
        success: true,
        data: {
          itinerary: updated,
        },
      });
    } catch (err) {
      next(err);
    }
  }

  async reorder(req, res, next) {
    try {
      const userId = req.user.userId || req.user.id;
      const updated = await itineraryService.reorderStops(
        req.params.id,
        userId,
        req.params.dayNumber,
        req.body.itemIds
      );
      return res.status(200).json({
        success: true,
        data: {
          itinerary: updated,
        },
      });
    } catch (err) {
      next(err);
    }
  }

  async update(req, res, next) {
    try {
      const userId = req.user.userId || req.user.id;
      const updated = await itineraryService.updateItineraryMeta(
        req.params.id,
        userId,
        req.body || {}
      );
      return res.status(200).json({
        success: true,
        data: {
          itinerary: updated,
        },
      });
    } catch (err) {
      next(err);
    }
  }

  async delete(req, res, next) {
    try {
      const userId = req.user.userId || req.user.id;
      await itineraryService.deleteItinerary(req.params.id, userId);
      return res.status(200).json({
        success: true,
        data: {
          message: 'Itinerary deleted successfully',
        },
      });
    } catch (err) {
      next(err);
    }
  }

  async getPackingList(req, res, next) {
    try {
      const userId = req.user.userId || req.user.id;
      const items = await itineraryService.getPackingList(req.params.id, userId);
      return res.status(200).json({
        success: true,
        data: items,
      });
    } catch (err) {
      next(err);
    }
  }

  async addPackingItem(req, res, next) {
    try {
      const userId = req.user.userId || req.user.id;
      const item = await itineraryService.addPackingItem(req.params.id, req.body, userId);
      return res.status(201).json({
        success: true,
        data: item,
      });
    } catch (err) {
      next(err);
    }
  }

  async togglePackingItem(req, res, next) {
    try {
      const userId = req.user.userId || req.user.id;
      const item = await itineraryService.togglePackingItem(req.params.id, req.params.itemId, userId);
      return res.status(200).json({
        success: true,
        data: item,
      });
    } catch (err) {
      next(err);
    }
  }

  async deletePackingItem(req, res, next) {
    try {
      const userId = req.user.userId || req.user.id;
      const result = await itineraryService.deletePackingItem(req.params.id, req.params.itemId, userId);
      return res.status(200).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }
}

module.exports = new ItineraryController();
