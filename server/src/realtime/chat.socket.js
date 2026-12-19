const { Server } = require('socket.io');
const tokenService = require('../services/token.service');

let ioInstance = null;
const userSocketCounts = new Map(); // userId -> active socket count (multi-device safe)

function getOnlineUserIds() {
  return Array.from(userSocketCounts.keys());
}

function broadcastPresence() {
  if (!ioInstance) return;
  ioInstance.emit('presence:update', {
    onlineUserIds: getOnlineUserIds(),
    timestamp: new Date().toISOString(),
  });
}

function extractSocketToken(socket) {
  const fromAuth = socket?.handshake?.auth?.token;
  if (fromAuth && typeof fromAuth === 'string') {
    return fromAuth.replace(/^Bearer\s+/i, '').trim();
  }
  const fromHeader = socket?.handshake?.headers?.authorization;
  if (fromHeader && typeof fromHeader === 'string') {
    return fromHeader.replace(/^Bearer\s+/i, '').trim();
  }
  return '';
}

function attachChatSocket(httpServer) {
  if (ioInstance) {
    try {
      ioInstance.close();
    } catch (_) {}
    ioInstance = null;
  }
  userSocketCounts.clear();

  const io = new Server(httpServer, {
    cors: {
      origin: '*',
      methods: ['GET', 'POST'],
    },
    transports: ['websocket', 'polling'],
  });

  // Strict JWT authentication gate
  io.use((socket, next) => {
    const rawToken = extractSocketToken(socket);
    if (!rawToken) {
      return next(new Error('UNAUTHORIZED: Missing JWT token'));
    }
    try {
      const payload = tokenService.verifyAccessToken(rawToken);
      const userId = payload?.userId || payload?.id || payload?.sub;
      if (!userId) {
        return next(new Error('UNAUTHORIZED: Invalid token payload'));
      }
      socket.userId = String(userId);
      socket.userEmail = payload?.email || '';
      socket.userRole = String(payload?.role || 'traveler').toUpperCase();
      return next();
    } catch (err) {
      return next(new Error('UNAUTHORIZED: Invalid or expired token'));
    }
  });

  io.on('connection', (socket) => {
    const uid = socket.userId;
    socket.join(`user:${uid}`);
    if (socket.userRole === 'ADMIN') {
      socket.join('admin:support');
    }

    const prevCount = userSocketCounts.get(uid) || 0;
    userSocketCounts.set(uid, prevCount + 1);
    broadcastPresence();

    socket.on('chat:join', ({ conversationId } = {}) => {
      if (conversationId && typeof conversationId === 'string') {
        socket.join(`conv:${conversationId}`);
      }
    });

    socket.on('chat:leave', ({ conversationId } = {}) => {
      if (conversationId && typeof conversationId === 'string') {
        socket.leave(`conv:${conversationId}`);
      }
    });

    socket.on('trip:join', ({ tripId } = {}) => {
      if (tripId && typeof tripId === 'string') {
        socket.join(`trip:${tripId}`);
      }
    });

    socket.on('trip:leave', ({ tripId } = {}) => {
      if (tripId && typeof tripId === 'string') {
        socket.leave(`trip:${tripId}`);
      }
    });

    socket.on('chat:typing', ({ conversationId, isTyping = false, userName = '' } = {}) => {
      if (!conversationId || typeof conversationId !== 'string') return;
      socket.to(`conv:${conversationId}`).emit('chat:typing', {
        conversationId,
        userId: uid,
        userName: String(userName || '').trim() || 'Traveler',
        isTyping: Boolean(isTyping),
        timestamp: new Date().toISOString(),
      });
    });

    socket.on('disconnect', () => {
      const current = userSocketCounts.get(uid) || 0;
      if (current <= 1) {
        userSocketCounts.delete(uid);
      } else {
        userSocketCounts.set(uid, current - 1);
      }
      broadcastPresence();
    });
  });

  ioInstance = io;
  return io;
}

function emitNewMessage(conversation, message) {
  if (!ioInstance || !conversation || !message) return;
  const payload = {
    conversationId: conversation.id,
    tripId: conversation.tripId || null,
    conversationTitle: conversation.title || 'Direct Chat',
    isGroup: Boolean(conversation.isGroup),
    participants: conversation.participants || [],
    message,
  };
  const rooms = new Set();
  for (const uid of conversation.participants || []) {
    if (uid) rooms.add(`user:${String(uid)}`);
  }
  if (conversation.tripId) {
    rooms.add(`trip:${String(conversation.tripId)}`);
  }
  if (rooms.size === 0) return;
  let emitter = ioInstance;
  rooms.forEach((room) => {
    emitter = emitter.to(room);
  });
  emitter.emit('chat:message', payload);
}

function emitTripUpdate({
  tripId,
  eventType = 'TRIP_UPDATED',
  participantIds = [],
  actorUserId = null,
  payload = {},
} = {}) {
  if (!ioInstance || !tripId) return;
  const eventBody = {
    tripId: String(tripId),
    eventType,
    actorUserId: actorUserId ? String(actorUserId) : null,
    payload,
    timestamp: new Date().toISOString(),
  };
  const rooms = new Set([`trip:${String(tripId)}`]);
  for (const uid of participantIds || []) {
    if (uid) rooms.add(`user:${String(uid)}`);
  }
  let emitter = ioInstance;
  rooms.forEach((room) => {
    emitter = emitter.to(room);
  });
  emitter.emit('trip:updated', eventBody);
}

function emitConversationRead(conversation, readerUserId, readBy = []) {
  if (!ioInstance || !conversation || !readerUserId) return;
  const payload = {
    conversationId: conversation.id,
    userId: readerUserId,
    readBy,
    readAt: new Date().toISOString(),
  };
  const targets = new Set(conversation.participants || []);
  targets.forEach((uid) => {
    ioInstance.to(`user:${uid}`).emit('chat:read', payload);
  });
}

function emitUserNotification(userId, notification) {
  if (!ioInstance || !userId || !notification) return;
  ioInstance.to(`user:${String(userId)}`).emit('notification:new', {
    ...notification,
    userId: String(userId),
  });
}

function emitSupportReply({ ticketId, ticketNumber = null, userId = null, message = null, ticket = null } = {}) {
  if (!ioInstance || !ticketId || !message) return;
  const payload = {
    ticketId: String(ticketId),
    ticketNumber: ticketNumber || ticket?.ticketNumber || null,
    userId: userId ? String(userId) : null,
    message,
    ticketStatus: ticket?.status || null,
    assignedAgent: ticket?.assignedAgent || null,
    refundStatus: ticket?.refundStatus || null,
    timestamp: new Date().toISOString(),
  };
  const rooms = new Set(['admin:support']);
  if (userId && userId !== 'guest-traveler') {
    rooms.add(`user:${String(userId)}`);
  }
  let emitter = ioInstance;
  rooms.forEach((room) => {
    emitter = emitter.to(room);
  });
  emitter.emit('support:reply', payload);
}

function emitSupportTicketUpdate(ticket, eventType = 'TICKET_UPDATED') {
  if (!ioInstance || !ticket || !ticket.id) return;
  const payload = {
    eventType,
    ticketId: String(ticket.id),
    ticketNumber: ticket.ticketNumber || null,
    status: ticket.status || null,
    refundStatus: ticket.refundStatus || null,
    assignedAgent: ticket.assignedAgent || null,
    ticket,
    timestamp: new Date().toISOString(),
  };
  const rooms = new Set(['admin:support']);
  if (ticket.userId && ticket.userId !== 'guest-traveler') {
    rooms.add(`user:${String(ticket.userId)}`);
  }
  let emitter = ioInstance;
  rooms.forEach((room) => {
    emitter = emitter.to(room);
  });
  emitter.emit('support:ticket_updated', payload);
}

function emitAdminReportUpdate(report, eventType = 'REPORT_UPDATED') {
  if (!ioInstance || !report) return;
  ioInstance.to('admin:support').emit('admin:report_updated', {
    eventType,
    reportId: report.id || null,
    source: report.source || 'SOCIAL',
    targetType: report.targetType || null,
    status: report.status || null,
    report,
    timestamp: new Date().toISOString(),
  });
}

function closeChatSocket() {
  if (ioInstance) {
    try {
      ioInstance.close();
    } catch (_) {}
    ioInstance = null;
  }
  userSocketCounts.clear();
}

module.exports = {
  attachChatSocket,
  closeChatSocket,
  getOnlineUserIds,
  emitNewMessage,
  emitConversationRead,
  emitTripUpdate,
  emitUserNotification,
  emitSupportReply,
  emitSupportTicketUpdate,
  emitAdminReportUpdate,
};
