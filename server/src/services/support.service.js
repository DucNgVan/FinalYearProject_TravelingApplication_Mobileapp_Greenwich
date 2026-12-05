const supportRepository = require('../repositories/support.repository');

class SupportService {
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

    return await supportRepository.createTicket({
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

    return await supportRepository.addMessage({
      ticketId: ticket.id,
      senderRole,
      senderName,
      message,
    });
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
    return { ...updated, messages };
  }

  async approveRefund(ticketId, { agentName = 'Alex Danvers', refundNote } = {}) {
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

    await supportRepository.addMessage({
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

    const messages = await supportRepository.getMessagesByTicket(ticket.id);
    return { ...updated, messages };
  }

  async getAdminTickets(filters) {
    return await supportRepository.getTickets({ ...filters, includeMessages: true });
  }

  async getAdminStats() {
    return await supportRepository.getStats();
  }
}

module.exports = new SupportService();
