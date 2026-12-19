const crypto = require('crypto');
const supportService = require('../services/support.service');
const aiSupportService = require('../services/aiSupport.service');
const tokenService = require('../services/token.service');
const postBookingService = require('../services/postBooking.service');
const socialService = require('../services/social.service');
const forumService = require('../services/forum.service');
const supportRepository = require('../repositories/support.repository');
const userRepository = require('../repositories/user.repository');
const { comparePassword } = require('../utils/password.util');

function safeEqualStrings(a, b) {
  const hashA = crypto.createHash('sha256').update(String(a || '')).digest();
  const hashB = crypto.createHash('sha256').update(String(b || '')).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function ensureAdminRole(req) {
  const role = String(req.user?.role || '').trim().toUpperCase();
  if (role !== 'ADMIN') {
    const err = new Error('Administrator access required');
    err.code = 'FORBIDDEN';
    err.statusCode = 403;
    throw err;
  }
}

class SupportController {
  async createAdminSession(req, res, next) {
    try {
      const email = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');
      const suppliedCode = String(req.body?.agentCode || req.body?.passcode || '').trim();

      // Method 1: Authenticate via real PostgreSQL account with role === 'ADMIN'
      if (email && password) {
        const user = await userRepository.findByEmail(email);
        if (!user || !user.password_hash) {
          const err = new Error('Invalid administrator credentials');
          err.code = 'INVALID_ADMIN_CREDENTIALS';
          err.statusCode = 401;
          throw err;
        }
        const ok = await comparePassword(password, user.password_hash);
        if (!ok) {
          const err = new Error('Invalid administrator credentials');
          err.code = 'INVALID_ADMIN_CREDENTIALS';
          err.statusCode = 401;
          throw err;
        }
        const role = String(user.role || '').trim().toUpperCase();
        if (role !== 'ADMIN') {
          const err = new Error('This account does not have Administrator privileges');
          err.code = 'FORBIDDEN';
          err.statusCode = 403;
          throw err;
        }

        const agent = {
          id: user.id,
          userId: user.id,
          fullName: user.full_name || 'Nomadix Admin',
          email: user.email,
          role: 'ADMIN',
        };
        const token = tokenService.generateAccessToken(agent);
        return res.status(200).json({ success: true, data: { token, agent } });
      }

      // Method 2: Authenticate via Shift Passcode (`ADMIN_CONSOLE_PASSCODE`)
      if (suppliedCode) {
        const expectedCode = String(process.env.ADMIN_CONSOLE_PASSCODE || 'NOMADIX-CS').trim();
        if (!safeEqualStrings(suppliedCode, expectedCode)) {
          const err = new Error('Invalid Admin Shift Passcode');
          err.code = 'INVALID_ADMIN_CREDENTIALS';
          err.statusCode = 401;
          throw err;
        }

        const agentName = String(req.body?.agentName || 'Alex Danvers').trim() || 'Alex Danvers';
        const agentEmail = String(req.body?.agentEmail || 'support.desk@nomadix.app').trim();
        const agent = {
          id: 'agent-desk-01',
          userId: 'agent-desk-01',
          fullName: agentName,
          email: agentEmail,
          role: 'ADMIN',
        };
        const token = tokenService.generateAccessToken(agent);
        return res.status(200).json({ success: true, data: { token, agent } });
      }

      const err = new Error('Administrator email/password or valid shift passcode is required');
      err.code = 'ADMIN_AUTH_REQUIRED';
      err.statusCode = 401;
      throw err;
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

  async listAdminBookings(req, res, next) {
    try {
      ensureAdminRole(req);
      const { status = 'ALL', postBookingStatus = 'ALL', search = '', limit = 100 } = req.query || {};
      const bookings = await postBookingService.listAdminBookings({
        status,
        postBookingStatus,
        search,
        limit,
      });
      return res.status(200).json({
        success: true,
        data: bookings,
      });
    } catch (err) {
      next(err);
    }
  }

  async getAdminBookingDetail(req, res, next) {
    try {
      ensureAdminRole(req);
      const data = await postBookingService.getAdminBookingDetail(req.params.refOrId);
      return res.status(200).json({
        success: true,
        data,
      });
    } catch (err) {
      next(err);
    }
  }

  async reconcileAdminBooking(req, res, next) {
    try {
      ensureAdminRole(req);
      const agentName = req.user?.fullName || req.body?.agentName || 'Alex Danvers';
      const data = await postBookingService.adminReconcileBooking(req.params.refOrId, {
        action: req.body?.action || 'COMPLETE_REFUND',
        refundAmountVnd: req.body?.refundAmountVnd,
        agentName,
        note: req.body?.note || '',
      });
      return res.status(200).json({
        success: true,
        data,
      });
    } catch (err) {
      next(err);
    }
  }

  async listAdminUnifiedReports(req, res, next) {
    try {
      ensureAdminRole(req);
      const sourceFilter = String(req.query?.source || 'ALL').trim().toUpperCase();
      const statusFilter = String(req.query?.status || 'ALL').trim().toUpperCase();

      const [socialResult, forumReports] = await Promise.all([
        socialService.listReports().catch(() => ({ items: [] })),
        forumService.listModerationReports().catch(() => []),
      ]);

      const socialNormalized = (socialResult?.items || []).map((r) => ({
        id: r.id,
        source: 'SOCIAL',
        targetType: r.targetType,
        targetId: r.targetId,
        targetUserId: r.targetUserId || null,
        reason: r.reason,
        details: r.details || '',
        status: r.status || 'PENDING_REVIEW',
        normalizedStatus: r.status === 'PENDING_REVIEW' || r.status === 'PENDING' ? 'PENDING' : 'RESOLVED',
        action: r.action || null,
        resolutionNote: r.resolutionNote || '',
        reporterName: r.reporterName || 'Nomadix Traveler',
        reporterEmail: r.reporterEmail || '',
        targetUserName: r.targetUserName || null,
        targetUserEmail: r.targetUserEmail || null,
        targetPreview: r.targetPreview || null,
        createdAt: r.createdAt,
        resolvedAt: r.resolvedAt || null,
      }));

      const forumNormalized = (forumReports || []).map((r) => ({
        id: r.id,
        source: 'FORUM',
        targetType: r.targetType || 'QUESTION',
        targetId: r.targetId,
        targetUserId: null,
        reason: r.reason,
        details: r.details || '',
        status: r.status || 'PENDING',
        normalizedStatus: r.status === 'PENDING' ? 'PENDING' : 'RESOLVED',
        action: r.action || null,
        resolutionNote: r.moderatorNote || '',
        reporterName: r.reporterName || 'Community Member',
        reporterEmail: '',
        targetUserName: null,
        targetUserEmail: null,
        targetPreview: {
          type: r.targetType || 'QUESTION',
          title: `${r.targetType || 'Forum'} #${r.targetId}`,
        },
        createdAt: r.createdAt,
        resolvedAt: r.resolvedAt || null,
      }));

      const combined = [...socialNormalized, ...forumNormalized].sort(
        (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
      );

      const summary = {
        total: combined.length,
        pending: combined.filter((r) => r.normalizedStatus === 'PENDING').length,
        socialPending: socialNormalized.filter((r) => r.normalizedStatus === 'PENDING').length,
        forumPending: forumNormalized.filter((r) => r.normalizedStatus === 'PENDING').length,
      };

      const filtered = combined.filter((r) => {
        if (sourceFilter !== 'ALL' && r.source !== sourceFilter) return false;
        if (statusFilter !== 'ALL' && r.normalizedStatus !== statusFilter) return false;
        return true;
      });

      return res.status(200).json({
        success: true,
        data: {
          reports: filtered,
          summary,
        },
      });
    } catch (err) {
      next(err);
    }
  }

  async resolveAdminUnifiedReport(req, res, next) {
    try {
      ensureAdminRole(req);
      const source = String(req.params.source || 'SOCIAL').trim().toUpperCase();
      const reportId = req.params.reportId;
      const action = String(req.body?.action || '').trim().toUpperCase();
      const resolutionNote = String(req.body?.resolutionNote || req.body?.moderatorNote || '').trim();
      const moderatorId = req.user?.userId || req.user?.id || 'agent-desk-01';

      let updated;
      if (source === 'SOCIAL') {
        updated = await socialService.resolveReport(moderatorId, reportId, {
          action,
          resolutionNote,
        });
      } else if (source === 'FORUM') {
        updated = await forumService.resolveModerationReport({
          reportId,
          moderatorId,
          action,
          moderatorNote: resolutionNote,
        });
      } else {
        const err = new Error(`Unsupported report source: ${source}`);
        err.code = 'INVALID_SOURCE';
        err.statusCode = 400;
        throw err;
      }

      // Close any auto-generated CONTENT_REPORT ticket linked to this targetId so Support Inbox stays clean
      if (updated?.targetId) {
        try {
          const allTickets = await supportRepository.getTickets({});
          const linkedTickets = (allTickets || []).filter(
            (t) =>
              t.category === 'CONTENT_REPORT' &&
              t.bookingRef === updated.targetId &&
              t.status !== 'RESOLVED'
          );
          await Promise.all(
            linkedTickets.map((t) =>
              supportService.updateTicketStatus(t.id, {
                status: 'RESOLVED',
                assignedAgent: req.user?.fullName || 'Trust & Safety',
                resolutionNotes: resolutionNote || `Moderation action taken: ${action}`,
              })
            )
          );
        } catch (_) {}
      }

      return res.status(200).json({
        success: true,
        data: { ...updated, source },
      });
    } catch (err) {
      next(err);
    }
  }

  async listAdminSanctions(req, res, next) {
    try {
      ensureAdminRole(req);
      const sanctions = await socialService.listSanctionedUsers();
      return res.status(200).json({
        success: true,
        data: { sanctions },
      });
    } catch (err) {
      next(err);
    }
  }

  async liftAdminSanction(req, res, next) {
    try {
      ensureAdminRole(req);
      const adminId = req.user?.userId || req.user?.id || 'agent-desk-01';
      const data = await socialService.liftUserSanction(adminId, req.params.userId, {
        scope: req.body?.scope || 'LIFT_ALL',
        note: req.body?.note || '',
      });
      return res.status(200).json({
        success: true,
        data,
      });
    } catch (err) {
      next(err);
    }
  }
}

module.exports = new SupportController();
