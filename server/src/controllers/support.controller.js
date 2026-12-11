const supportService = require('../services/support.service');
const aiSupportService = require('../services/aiSupport.service');
const tokenService = require('../services/token.service');

class SupportController {
  async createAdminSession(req, res, next) {
    try {
      const agentName = (req.body?.agentName || 'Alex Danvers').trim();
      const agentEmail = (req.body?.agentEmail || 'support.desk@nomadix.app').trim();
      const agent = {
        id: 'agent-desk-01',
        userId: 'agent-desk-01',
        fullName: agentName,
        email: agentEmail,
        role: 'ADMIN',
      };
      const token = tokenService.generateAccessToken(agent);
      return res.status(200).json({
        success: true,
        data: { token, agent },
      });
    } catch (err) {
      next(err);
    }
  }

  async createTicket(req, res, next) {
    try {
      const userId = req.user?.userId || req.user?.id || req.body.userId || 'guest-traveler';
      const userName = req.body.userName || req.user?.fullName || 'Traveler';
      const userEmail = req.body.userEmail || req.user?.email || 'traveler@nomadix.app';

      const ticket = await supportService.createTicket({
        userId,
        userName,
        userEmail,
        subject: req.body.subject,
        category: req.body.category,
        priority: req.body.priority,
        bookingRef: req.body.bookingRef,
        bookingSummary: req.body.bookingSummary,
        refundAmount: req.body.refundAmount,
        message: req.body.message,
      });

      return res.status(201).json({
        success: true,
        data: ticket,
      });
    } catch (err) {
      next(err);
    }
  }

  async getMyTickets(req, res, next) {
    try {
      const userId = req.user?.userId || req.user?.id || req.query.userId;
      const tickets = await supportService.getMyTickets(userId);
      return res.status(200).json({
        success: true,
        data: tickets,
      });
    } catch (err) {
      next(err);
    }
  }

  async getTicketDetails(req, res, next) {
    try {
      const ticket = await supportService.getTicketDetails(req.params.id);
      return res.status(200).json({
        success: true,
        data: ticket,
      });
    } catch (err) {
      next(err);
    }
  }

  async addMessage(req, res, next) {
    try {
      const isAgent =
        req.user?.role === 'ADMIN' ||
        req.user?.role === 'admin' ||
        req.body.senderRole === 'ADMIN';
      const senderRole = isAgent ? 'ADMIN' : 'USER';
      const senderName =
        req.body.senderName ||
        req.user?.fullName ||
        (senderRole === 'ADMIN' ? 'Support Specialist' : 'Traveler');

      const message = await supportService.addMessage({
        ticketId: req.params.id,
        senderRole,
        senderName,
        message: req.body.message,
      });

      return res.status(201).json({
        success: true,
        data: message,
      });
    } catch (err) {
      next(err);
    }
  }

  async getAdminTickets(req, res, next) {
    try {
      const { status, priority, search } = req.query;
      const tickets = await supportService.getAdminTickets({ status, priority, search });
      return res.status(200).json({
        success: true,
        data: tickets,
      });
    } catch (err) {
      next(err);
    }
  }

  async updateTicketStatus(req, res, next) {
    try {
      const { status, priority, assignedAgent, resolutionNotes, refundStatus } = req.body;
      const ticket = await supportService.updateTicketStatus(req.params.id, {
        status,
        priority,
        assignedAgent,
        resolutionNotes,
        refundStatus,
      });
      return res.status(200).json({
        success: true,
        data: ticket,
      });
    } catch (err) {
      next(err);
    }
  }

  async approveRefund(req, res, next) {
    try {
      const agentName = req.user?.fullName || req.body?.agentName || 'Alex Danvers';
      const ticket = await supportService.approveRefund(req.params.id, {
        agentName,
        refundNote: req.body?.refundNote,
      });
      return res.status(200).json({
        success: true,
        data: ticket,
      });
    } catch (err) {
      next(err);
    }
  }

  async getKnowledgeBase(req, res, next) {
    try {
      const { category = 'ALL', q = '' } = req.query || {};
      const data = aiSupportService.getKnowledgeBase({ category, q });
      return res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async aiChat(req, res, next) {
    try {
      const userId = req.user?.userId || req.user?.id || req.ip || 'guest';
      const { message, history = [], bookingRef = null } = req.body || {};
      const data = await aiSupportService.chat({
        userId,
        message,
        history,
        bookingRef,
      });
      return res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async recordDeflection(req, res, next) {
    try {
      const articleId = req.body?.articleId || null;
      const metrics = aiSupportService.recordDeflection(articleId);
      return res.status(200).json({ success: true, data: metrics });
    } catch (err) {
      next(err);
    }
  }

  async getAdminStats(req, res, next) {
    try {
      const stats = await supportService.getAdminStats();
      return res.status(200).json({
        success: true,
        data: stats,
      });
    } catch (err) {
      next(err);
    }
  }
}

module.exports = new SupportController();
