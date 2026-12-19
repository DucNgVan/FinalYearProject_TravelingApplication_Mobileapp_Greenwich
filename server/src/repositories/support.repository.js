const mongoose = require('mongoose');

function logMongoWarn(op, err) {
  if (process.env.NODE_ENV !== 'test') {
    console.warn(`[SupportRepository] MongoDB ${op} failed, using memory fallback:`, err.message);
  }
}

class SupportRepository {
  constructor() {
    this.ticketModel = null;
    this.tickets = [];
    this.messages = [];
    this.ticketCounter = 1001;
  }

  setModel(supportTicketModel) {
    this.ticketModel = supportTicketModel || null;
  }

  isMongoReady() {
    return Boolean(
      this.ticketModel && mongoose.connection && mongoose.connection.readyState === 1
    );
  }

  async generateNextTicketNumber() {
    let maxExisting = this.ticketCounter - 1;

    for (const t of this.tickets) {
      const m = String(t?.ticketNumber || '').match(/^TICK-(\d+)$/i);
      if (m) {
        const n = Number(m[1]);
        if (Number.isFinite(n) && n > maxExisting) maxExisting = n;
      }
    }

    if (this.isMongoReady()) {
      try {
        const docs = await this.ticketModel
          .find({ ticketNumber: /^TICK-\d+$/i })
          .select('ticketNumber')
          .lean();
        for (const d of docs || []) {
          const m = String(d?.ticketNumber || '').match(/^TICK-(\d+)$/i);
          if (m) {
            const n = Number(m[1]);
            if (Number.isFinite(n) && n > maxExisting) maxExisting = n;
          }
        }
      } catch (err) {
        logMongoWarn('generateNextTicketNumber', err);
      }
    }

    const nextNum = Math.max(1001, this.ticketCounter, maxExisting + 1);
    this.ticketCounter = nextNum + 1;
    return `TICK-${nextNum}`;
  }

  async createTicket(data) {
    const id = data.id || `ticket-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const ticketNumber = await this.generateNextTicketNumber();
    const normalizedCategory =
      String(data.category || 'GENERAL').trim().toUpperCase() === 'PAYMENT_REFUND'
        ? 'REFUND_REQUEST'
        : String(data.category || 'GENERAL').trim().toUpperCase();
    const numericRefund = Number(data.refundAmount) || 0;
    const isRefundCategory = normalizedCategory === 'REFUND_REQUEST' || numericRefund > 0;
    const now = new Date().toISOString();

    const initialMessages = data.message
      ? [
          {
            id: `msg-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
            ticketId: id,
            senderRole: 'USER',
            senderName: data.userName || 'Valued Traveler',
            message: data.message,
            createdAt: now,
          },
        ]
      : [];

    const newTicket = {
      id,
      ticketNumber,
      userId: data.userId || 'guest-traveler',
      userName: data.userName || 'Valued Traveler',
      userEmail: data.userEmail || 'traveler@nomadix.app',
      subject: data.subject,
      category: normalizedCategory,
      priority: data.priority || (isRefundCategory ? 'HIGH' : 'MEDIUM'),
      status: 'OPEN',
      bookingRef: data.bookingRef || null,
      bookingSummary: data.bookingSummary || null,
      refundAmount: numericRefund,
      refundStatus: data.refundStatus || (isRefundCategory ? 'REQUESTED' : 'NONE'),
      assignedAgent: data.assignedAgent || null,
      resolutionNotes: null,
      messages: initialMessages,
      createdAt: now,
      updatedAt: now,
    };

    if (this.isMongoReady()) {
      try {
        const created = await this.ticketModel.create(newTicket);
        return created.toObject();
      } catch (err) {
        logMongoWarn('createTicket', err);
      }
    }

    const { messages: _m, ...ticketMeta } = newTicket;
    this.tickets.unshift(ticketMeta);
    if (initialMessages.length) {
      this.messages.push(initialMessages[0]);
    }
    return newTicket;
  }

  async findTicketById(id) {
    if (this.isMongoReady()) {
      try {
        return await this.ticketModel
          .findOne({ $or: [{ id }, { ticketNumber: id }] })
          .lean();
      } catch (err) {
        logMongoWarn('findTicketById', err);
      }
    }
    return this.tickets.find((t) => t.id === id || t.ticketNumber === id);
  }

  async getTickets({ userId, status, priority, search, includeMessages = false } = {}) {
    let result;
    if (this.isMongoReady()) {
      try {
        const filter = {};
        if (userId) filter.userId = userId;
        if (priority && priority !== 'ALL') filter.priority = priority;
        result = await this.ticketModel.find(filter).sort({ createdAt: -1 }).lean();
      } catch (err) {
        logMongoWarn('getTickets', err);
      }
    }

    if (!result) {
      result = [...this.tickets];
      if (userId) result = result.filter((t) => t.userId === userId);
      if (priority && priority !== 'ALL') result = result.filter((t) => t.priority === priority);
    }

    if (status && status !== 'ALL') {
      if (status === 'REFUND') {
        result = result.filter(
          (t) =>
            t.category === 'REFUND_REQUEST' ||
            t.refundStatus === 'REQUESTED' ||
            t.refundStatus === 'APPROVED'
        );
      } else {
        result = result.filter((t) => t.status === status);
      }
    }

    if (search) {
      const q = search.toLowerCase();
      result = result.filter(
        (t) =>
          (t.ticketNumber || '').toLowerCase().includes(q) ||
          (t.subject || '').toLowerCase().includes(q) ||
          (t.userName || '').toLowerCase().includes(q) ||
          (t.bookingRef || '').toLowerCase().includes(q)
      );
    }

    if (includeMessages) {
      return Promise.all(
        result.map(async (t) => ({
          ...t,
          messages: Array.isArray(t.messages) ? t.messages : await this.getMessagesByTicket(t.id),
        }))
      );
    }
    return result;
  }

  async updateTicket(id, updates) {
    const updatedAt = new Date().toISOString();
    if (this.isMongoReady()) {
      try {
        const updated = await this.ticketModel
          .findOneAndUpdate(
            { $or: [{ id }, { ticketNumber: id }] },
            { $set: { ...updates, updatedAt } },
            { new: true }
          )
          .lean();
        if (updated) return updated;
      } catch (err) {
        logMongoWarn('updateTicket', err);
      }
    }

    const ticket = await this.findTicketById(id);
    if (!ticket) return null;
    Object.assign(ticket, updates, { updatedAt });
    return ticket;
  }

  async addMessage({ ticketId, senderRole, senderName, message }) {
    const newMsg = {
      id: `msg-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      ticketId,
      senderRole: senderRole || 'USER',
      senderName: senderName || 'User',
      message,
      createdAt: new Date().toISOString(),
    };

    if (this.isMongoReady()) {
      try {
        const updated = await this.ticketModel
          .findOneAndUpdate(
            { $or: [{ id: ticketId }, { ticketNumber: ticketId }] },
            { $push: { messages: newMsg }, $set: { updatedAt: newMsg.createdAt } },
            { new: true }
          )
          .lean();
        if (updated) return newMsg;
      } catch (err) {
        logMongoWarn('addMessage', err);
      }
    }

    this.messages.push(newMsg);
    await this.updateTicket(ticketId, { updatedAt: newMsg.createdAt });
    return newMsg;
  }

  async getMessagesByTicket(ticketId) {
    if (this.isMongoReady()) {
      try {
        const doc = await this.findTicketById(ticketId);
        if (doc && Array.isArray(doc.messages)) return doc.messages;
      } catch (err) {
        logMongoWarn('getMessagesByTicket', err);
      }
    }
    return this.messages.filter((m) => m.ticketId === ticketId);
  }

  async getStats() {
    const all = await this.getTickets({});
    const totalTickets = all.length;
    const openTickets = all.filter((t) => t.status === 'OPEN').length;
    const inProgressTickets = all.filter((t) => t.status === 'IN_PROGRESS').length;
    const resolvedTickets = all.filter((t) => t.status === 'RESOLVED').length;
    const pendingRefunds = all.filter(
      (t) =>
        (t.category === 'REFUND_REQUEST' || t.refundStatus === 'REQUESTED') &&
        t.status !== 'RESOLVED' &&
        t.refundStatus !== 'APPROVED'
    ).length;

    return {
      totalTickets,
      openTickets,
      inProgressTickets,
      resolvedTickets,
      pendingRefunds,
    };
  }
}

module.exports = new SupportRepository();
