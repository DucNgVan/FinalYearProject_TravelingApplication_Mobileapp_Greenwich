const express = require('express');
const crypto = require('crypto');
const mongoose = require('mongoose');
const { authenticate } = require('../middlewares/auth.middleware');
const itineraryRepository = require('../repositories/itinerary.repository');
const userRepository = require('../repositories/user.repository');
const { SocialConversationModel } = require('../models/social.model');
const { emitNewMessage } = require('../realtime/chat.socket');
const notificationService = require('../services/notification.service');

const router = express.Router();

// Dual-mode in-memory store for tests when MongoDB is not connected
const memoryTripChats = new Map();

function isMongoReady() {
  return mongoose.connection && mongoose.connection.readyState === 1;
}

function getAllowedParticipantIds(trip) {
  const ids = new Set();
  if (!trip) return ids;
  if (trip.ownerId) ids.add(String(trip.ownerId));
  if (Array.isArray(trip.collaborators)) {
    for (const c of trip.collaborators) {
      if (c && c.status !== 'DECLINED' && c.userId) {
        ids.add(String(c.userId));
      }
    }
  }
  return ids;
}

async function authorizeSquadMember(req, tripId) {
  const userId = String(req.user?.userId || req.user?.id || '');
  const userEmail = String(req.user?.email || '').toLowerCase().trim();
  const trip = await itineraryRepository.findById(tripId);

  if (trip) {
    const allowedIds = getAllowedParticipantIds(trip);
    const hasEmailMatch =
      userEmail &&
      Array.isArray(trip.collaborators) &&
      trip.collaborators.some(
        (c) =>
          c &&
          c.status !== 'DECLINED' &&
          c.email &&
          String(c.email).toLowerCase().trim() === userEmail
      );

    if (allowedIds.size > 0 && !allowedIds.has(userId) && !hasEmailMatch) {
      const err = new Error('Only invited squad members can access this private trip chat');
      err.statusCode = 403;
      err.code = 'TRIP_CHAT_FORBIDDEN';
      throw err;
    }

    allowedIds.add(userId);
    return { trip, participantIds: Array.from(allowedIds), userId };
  }

  return { trip: null, participantIds: [userId], userId };
}

async function loadOrCreateTripChat(tripId, trip, participantIds) {
  const convId = `trip-chat-${tripId}`;
  const title = trip?.title ? `${trip.title} Squad` : 'Private Trip Squad Chat';

  if (isMongoReady()) {
    try {
      let doc = await SocialConversationModel.findOne({ id: convId }).lean();
      if (!doc) {
        const nowIso = new Date().toISOString();
        const created = await SocialConversationModel.create({
          id: convId,
          isGroup: true,
          title,
          tripId,
          adminIds: [participantIds[0] || 'owner'],
          participants: participantIds,
          readBy: participantIds,
          lastMessageAt: nowIso,
          createdAt: nowIso,
          messages: [],
        });
        doc = created.toObject();
      }
      return doc;
    } catch (_) {
      // Fallback to memory below
    }
  }

  if (!memoryTripChats.has(convId)) {
    memoryTripChats.set(convId, {
      id: convId,
      tripId,
      isGroup: true,
      title,
      participants: participantIds,
      messages: [],
      lastMessageAt: new Date().toISOString(),
    });
  }
  const existing = memoryTripChats.get(convId);
  existing.participants = Array.from(new Set([...(existing.participants || []), ...participantIds]));
  return existing;
}

// GET /api/v1/trips/:tripId/chat
router.get('/:tripId/chat', authenticate, async (req, res, next) => {
  try {
    const { tripId } = req.params;
    const { trip, participantIds } = await authorizeSquadMember(req, tripId);
    const conv = await loadOrCreateTripChat(tripId, trip, participantIds);

    return res.status(200).json({
      success: true,
      data: {
        conversationId: conv.id,
        tripId,
        title: conv.title,
        participants: conv.participants || participantIds,
        messages: Array.isArray(conv.messages) ? conv.messages : [],
      },
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/v1/trips/:tripId/chat
router.post('/:tripId/chat', authenticate, async (req, res, next) => {
  try {
    const { tripId } = req.params;
    const rawType = String(req.body?.type || req.body?.messageType || 'TEXT').trim().toUpperCase();
    const allowedTypes = new Set(['TEXT', 'IMAGE', 'LOCATION', 'LOCATION_CARD']);
    const msgType = allowedTypes.has(rawType) ? rawType : 'TEXT';
    const rawAttachment = req.body?.attachment && typeof req.body.attachment === 'object'
      ? { ...req.body.attachment }
      : null;

    if (msgType === 'IMAGE' && !rawAttachment?.url && req.body?.mediaUrl) {
      if (rawAttachment) rawAttachment.url = req.body.mediaUrl;
    }

    let content = String(req.body?.content || '').trim();
    if (msgType === 'TEXT' && !content) {
      const err = new Error('Message content is required');
      err.statusCode = 400;
      err.code = 'VALIDATION_ERROR';
      throw err;
    }
    if (msgType === 'IMAGE') {
      const photoUrl = rawAttachment?.url || req.body?.mediaUrl;
      if (!photoUrl) {
        const err = new Error('Photo attachment URL is required for IMAGE messages');
        err.statusCode = 400;
        err.code = 'VALIDATION_ERROR';
        throw err;
      }
      if (!content) content = 'Shared a photo';
    }
    if (msgType === 'LOCATION' || msgType === 'LOCATION_CARD') {
      const lat = Number(rawAttachment?.lat);
      const lng = Number(rawAttachment?.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
        const err = new Error('Valid GPS coordinates (lat, lng) are required for LOCATION messages');
        err.statusCode = 400;
        err.code = 'VALIDATION_ERROR';
        throw err;
      }
      if (!content) {
        content = rawAttachment?.placeName
          ? `Shared location: ${rawAttachment.placeName}`
          : `Shared GPS location (${lat.toFixed(4)}, ${lng.toFixed(4)})`;
      }
    }

    const { trip, participantIds, userId } = await authorizeSquadMember(req, tripId);
    const conv = await loadOrCreateTripChat(tripId, trip, participantIds);

    let senderName = req.body?.senderName || req.user?.fullName || null;
    let senderAvatarUrl = req.body?.senderAvatarUrl || null;
    try {
      const userRec = await userRepository.findById(userId);
      if (!senderName) {
        senderName = userRec?.full_name || userRec?.fullName || req.user?.email?.split('@')[0] || 'Squad Member';
      }
      if (!senderAvatarUrl) {
        senderAvatarUrl = userRec?.avatar_url || userRec?.avatarUrl || null;
      }
    } catch (_) {
      if (!senderName) {
        senderName = req.user?.email?.split('@')[0] || 'Squad Member';
      }
    }

    const message = {
      id: `tmsg-${crypto.randomBytes(6).toString('hex')}`,
      conversationId: conv.id,
      senderId: userId,
      senderName,
      senderAvatarUrl,
      type: msgType,
      content,
      attachment: rawAttachment,
      readBy: [userId],
      createdAt: new Date().toISOString(),
    };

    let savedToMongo = false;
    if (isMongoReady()) {
      try {
        await SocialConversationModel.updateOne(
          { id: conv.id },
          {
            $push: { messages: message },
            $addToSet: { participants: { $each: participantIds } },
            $set: { lastMessageAt: message.createdAt },
          }
        );
        savedToMongo = true;
      } catch (_) {
        // Fallback to memory below
      }
    }

    if (!savedToMongo || memoryTripChats.has(conv.id)) {
      if (!memoryTripChats.has(conv.id)) {
        memoryTripChats.set(conv.id, {
          id: conv.id,
          tripId,
          isGroup: true,
          title: conv.title,
          participants: participantIds,
          messages: Array.isArray(conv.messages) ? [...conv.messages] : [],
          lastMessageAt: message.createdAt,
        });
      }
      const mem = memoryTripChats.get(conv.id);
      mem.messages.push(message);
      mem.lastMessageAt = message.createdAt;
    }

    emitNewMessage(
      {
        id: conv.id,
        tripId,
        title: conv.title,
        isGroup: true,
        participants: participantIds,
      },
      message
    );

    const recipients = (participantIds || []).filter((uid) => String(uid) !== String(userId));
    if (recipients.length > 0) {
      const previewMessage =
        msgType === 'IMAGE'
          ? `Sent a photo${content && content !== 'Shared a photo' ? `: ${content}` : ''}`
          : msgType === 'LOCATION' || msgType === 'LOCATION_CARD'
          ? content
          : content.slice(0, 140);

      await notificationService.notifyMany(recipients, {
        type: 'CHAT',
        title: `${senderName} · ${trip?.title || 'Squad Chat'}`,
        message: previewMessage.slice(0, 140),
        metadata: {
          tripId,
          conversationId: conv.id,
          senderId: userId,
          senderName,
          senderAvatarUrl,
          messageId: message.id,
          messageType: msgType,
        },
      });
    }

    return res.status(201).json({
      success: true,
      data: message,
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
