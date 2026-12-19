const supportRepository = require('../repositories/support.repository');
const notificationService = require('./notification.service');
const aiSupportService = require('./aiSupport.service');
const chatSocket = require('../realtime/chat.socket');

const MAX_ACTIVE_OPEN_TICKETS = 3;
const DUPLICATE_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const MSG_RATE_LIMIT_MAX = 12;
const MSG_RATE_LIMIT_WINDOW_MS = 60 * 1000;

class SupportService {
  constructor() {
    this.messageRateBuckets = new Map();
  }

  async createTicket({
    userId,
    userName,
    userEmail,
    subject,
    category,
    priority,
    bookingRef,
    bookingSummary,
    refundAmount,
    message,
  }) {
    if (!subject) {
      const err = new Error('Ticket subject is required');
      err.code = 'VALIDATION_ERROR';
      err.statusCode = 400;
      throw err;
    }

    // Anti-spam guardrails for authenticated real travelers (never block automated CONTENT_REPORT safety filings)
    const isContentReport = String(category || '').toUpperCase() === 'CONTENT_REPORT';
    if (userId && userId !== 'guest-traveler' && !isContentReport) {
      const existingTickets = await supportRepository.getTickets({
        userId,
        includeMessages: true,
      });
      const activeTickets = existingTickets.filter(
        (t) => t.status === 'OPEN' || t.status === 'IN_PROGRESS'
      );

      // 1. Block duplicate ticket submission within 10 minutes
      const cleanSubj = String(subject).trim().toLowerCase();
      const cleanMsg = String(message || '').trim().toLowerCase();
      const now = Date.now();
      const duplicate = activeTickets.find((t) => {
        const age = now - new Date(t.createdAt || 0).getTime();
        if (Number.isNaN(age) || age > DUPLICATE_WINDOW_MS) return false;
        const sameSubj = String(t.subject || '').trim().toLowerCase() === cleanSubj;
        const firstMsg = String(t.messages?.[0]?.message || '').trim().toLowerCase();
        const sameMsg = !cleanMsg || firstMsg === cleanMsg;
        return sameSubj && sameMsg;
      });
      if (duplicate) {
        const err = new Error(
          `You already have an active ticket (${duplicate.ticketNumber || duplicate.id}) for this issue. Continue chatting there instead of opening a duplicate.`
        );
        err.code = 'DUPLICATE_TICKET';
        err.statusCode = 409;
        err.existingTicketId = duplicate.id;
        throw err;
      }

      // 2. Cap concurrent open/in-progress tickets per traveler to protect agent queue
      if (activeTickets.length >= MAX_ACTIVE_OPEN_TICKETS) {
        const err = new Error(
          `You already have ${MAX_ACTIVE_OPEN_TICKETS} active support requests open. Please continue in an existing conversation or wait for one to be resolved.`
        );
        err.code = 'ACTIVE_TICKET_LIMIT';
        err.statusCode = 429;
        throw err;
      }
    }

    const created = await supportRepository.createTicket({
      userId,
      userName,
      userEmail,
      subject,
      category,
      priority,
      bookingRef,
      bookingSummary,
      refundAmount,
      message,
    });

    aiSupportService.recordEscalation();

    try {
      chatSocket.emitSupportTicketUpdate(created, 'TICKET_CREATED');
    } catch (_) {}

    if (userId) {
      try {
        const isReport = String(category || '').toUpperCase() === 'CONTENT_REPORT';
        await notificationService.createAndEmitNotification({
          userId,
          type: isReport ? 'REPORT' : 'SUPPORT',
          title: isReport
            ? `Report Submitted · ${created.ticketNumber}`
            : `Support Ticket Opened · ${created.ticketNumber}`,
          message: isReport
            ? `Thanks for keeping Nomadix safe. Our Trust & Safety team is reviewing "${subject}".`
            : `We received your request "${subject}" and will respond shortly.`,
          metadata: { ticketId: created.id, ticketNumber: created.ticketNumber, category: created.category },
        });
      } catch (_) {}
    }

    return created;
  }

  async getMyTickets(userId) {
    return await supportRepository.getTickets({ userId, includeMessages: true });
  }

  async getTicketDetails(ticketId) {
    const ticket = await supportRepository.findTicketById(ticketId);
    if (!ticket) {
      const err = new Error('Support ticket not found');
      err.code = 'NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }
    const messages = await supportRepository.getMessagesByTicket(ticket.id);
    return { ...ticket, messages };
  }

  async addMessage({ ticketId, senderRole, senderName, message }) {
    if (!message || !message.trim()) {
      const err = new Error('Message content cannot be empty');
      err.code = 'VALIDATION_ERROR';
      err.statusCode = 400;
      throw err;
    }

    const ticket = await supportRepository.findTicketById(ticketId);
    if (!ticket) {
      const err = new Error('Support ticket not found');
      err.code = 'NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }

    if (senderRole === 'USER') {
      const bucketKey = `${ticket.id}:USER`;
      const now = Date.now();
      const hits = (this.messageRateBuckets.get(bucketKey) || []).filter(
        (ts) => now - ts < MSG_RATE_LIMIT_WINDOW_MS
      );
      if (hits.length >= MSG_RATE_LIMIT_MAX) {
        const err = new Error('You are sending messages too quickly. Please wait a moment before replying again.');
        err.code = 'RATE_LIMITED';
        err.statusCode = 429;
        throw err;
      }
      hits.push(now);
      this.messageRateBuckets.set(bucketKey, hits);
    }

    if (senderRole === 'USER' && ticket.status === 'RESOLVED') {
      await supportRepository.updateTicket(ticket.id, { status: 'IN_PROGRESS' });
    } else if (senderRole === 'ADMIN') {
      const agentUpdates = {};
      if (ticket.status === 'OPEN') agentUpdates.status = 'IN_PROGRESS';
      if (!ticket.assignedAgent && senderName) agentUpdates.assignedAgent = senderName;
      if (Object.keys(agentUpdates).length > 0) {
        await supportRepository.updateTicket(ticket.id, agentUpdates);
      }
    }

    const savedMsg = await supportRepository.addMessage({
      ticketId: ticket.id,
      senderRole,
      senderName,
      message,
    });

    const latestTicket = (await supportRepository.findTicketById(ticket.id)) || ticket;
    try {
      chatSocket.emitSupportReply({
        ticketId: ticket.id,
        ticketNumber: latestTicket.ticketNumber || ticket.ticketNumber,
        userId: latestTicket.userId || ticket.userId,
        message: savedMsg,
        ticket: latestTicket,
      });
      chatSocket.emitSupportTicketUpdate(latestTicket, 'MESSAGE_ADDED');
    } catch (_) {}

    if (senderRole === 'ADMIN' && ticket.userId) {
      try {
        await notificationService.createAndEmitNotification({
          userId: ticket.userId,
          type: 'SUPPORT',
          title: `Support Reply · ${ticket.ticketNumber || ticket.id}`,
          message: `${senderName || 'Nomadix Support'}: ${String(message).trim().slice(0, 130)}`,
          metadata: { ticketId: ticket.id, ticketNumber: ticket.ticketNumber },
        });
      } catch (_) {}
    }

    return savedMsg;
  }

  async getTicketMessages(ticketId) {
    const ticket = await supportRepository.findTicketById(ticketId);
    if (!ticket) {
      const err = new Error('Support ticket not found');
      err.code = 'NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }
    return await supportRepository.getMessagesByTicket(ticket.id);
  }

  async updateTicketStatus(ticketId, { status, priority, assignedAgent, resolutionNotes, refundStatus }) {
    const ticket = await supportRepository.findTicketById(ticketId);
    if (!ticket) {
      const err = new Error('Support ticket not found');
      err.code = 'NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }

    const updates = {};
    if (status) updates.status = status;
    if (priority) updates.priority = priority;
    if (assignedAgent !== undefined) updates.assignedAgent = assignedAgent;
    if (resolutionNotes !== undefined) updates.resolutionNotes = resolutionNotes;
    if (refundStatus !== undefined) updates.refundStatus = refundStatus;

    const updated = await supportRepository.updateTicket(ticket.id, updates);
    const messages = await supportRepository.getMessagesByTicket(ticket.id);
    const fullUpdated = { ...updated, messages };

    try {
      chatSocket.emitSupportTicketUpdate(fullUpdated, 'STATUS_UPDATED');
    } catch (_) {}

    if (status && ticket.userId) {
      try {
        await notificationService.createAndEmitNotification({
          userId: ticket.userId,
          type: 'SUPPORT',
          title: `Ticket ${status} · ${ticket.ticketNumber || ticket.id}`,
          message: resolutionNotes || `Your support ticket "${ticket.subject}" is now ${status}.`,
          metadata: { ticketId: ticket.id, ticketNumber: ticket.ticketNumber, status },
        });
      } catch (_) {}
    }

    return fullUpdated;
  }

  async approveRefund(ticketId, { agentName = 'Support Specialist', refundNote } = {}) {
    const ticket = await supportRepository.findTicketById(ticketId);
    if (!ticket) {
      const err = new Error('Support ticket not found');
      err.code = 'NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }

    const formattedAmt = ticket.refundAmount
      ? `${Number(ticket.refundAmount).toLocaleString('en-US')} VND`
      : 'full eligible amount';
    const refTag = ticket.bookingRef ? ` for booking ${ticket.bookingRef}` : '';

    const refundReceiptMsg = await supportRepository.addMessage({
      ticketId: ticket.id,
      senderRole: 'ADMIN',
      senderName: `${agentName} (Finance & Refunds)`,
      message: `Refund of ${formattedAmt}${refTag} has been approved and dispatched to your original payment method.${refundNote ? ` Note: ${refundNote}` : ''}`,
    });

    const updated = await supportRepository.updateTicket(ticket.id, {
      refundStatus: 'APPROVED',
      status: 'RESOLVED',
      assignedAgent: ticket.assignedAgent || agentName,
      resolutionNotes: refundNote || 'Refund approved by specialist',
    });

    // Synchronize PostgreSQL bookings + Internal Financial Ledger when linked to a reservation
    if (ticket.bookingRef) {
      try {
        const postBookingService = require('./postBooking.service');
        await postBookingService.syncAdminRefundApproved({
          bookingRef: ticket.bookingRef,
          refundAmount: ticket.refundAmount,
          agentName,
          refundNote,
        });
      } catch (_) {}
    }

    const messages = await supportRepository.getMessagesByTicket(ticket.id);
    const fullRefunded = { ...updated, messages };
    try {
      chatSocket.emitSupportReply({
        ticketId: ticket.id,
        ticketNumber: updated.ticketNumber || ticket.ticketNumber,
        userId: updated.userId || ticket.userId,
        message: refundReceiptMsg,
        ticket: fullRefunded,
      });
      chatSocket.emitSupportTicketUpdate(fullRefunded, 'REFUND_APPROVED');
    } catch (_) {}
    if (ticket.userId) {
      try {
        await notificationService.createAndEmitNotification({
          userId: ticket.userId,
          type: 'SUPPORT',
          title: `Refund Approved · ${ticket.ticketNumber || ticket.id}`,
          message: `Refund of ${formattedAmt}${refTag} has been approved and dispatched.`,
          metadata: { ticketId: ticket.id, ticketNumber: ticket.ticketNumber, refundStatus: 'APPROVED' },
        });
      } catch (_) {}
    }
    return fullRefunded;
  }

  async getAdminTickets(filters) {
    return await supportRepository.getTickets({ ...filters, includeMessages: true });
  }

  async getAdminStats() {
    const baseStats = await supportRepository.getStats();
    const aiMetrics = aiSupportService.getMetrics();
    return {
      ...baseStats,
      ...aiMetrics,
    };
  }
}

module.exports = new SupportService();
