const crypto = require('crypto');
const itineraryRepository = require('../repositories/itinerary.repository');
const userRepository = require('../repositories/user.repository');
const { calculateHaversineDistance, estimateTransitTime } = require('../utils/geo.util');
const { emitTripUpdate } = require('../realtime/chat.socket');
const notificationService = require('./notification.service');

function getTripParticipantIds(trip, extraIds = []) {
  const set = new Set();
  if (trip?.ownerId) set.add(String(trip.ownerId));
  if (Array.isArray(trip?.collaborators)) {
    for (const c of trip.collaborators) {
      if (c && c.userId && c.status !== 'DECLINED') {
        set.add(String(c.userId));
      }
    }
  }
  for (const id of extraIds || []) {
    if (id) set.add(String(id));
  }
  return Array.from(set);
}

function generateInviteCode() {
  return `nx${crypto.randomBytes(4).toString('hex')}`;
}

function normalizeInviteCode(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  const withoutQuery = trimmed.split('?')[0].split('#')[0].replace(/\/+$/, '');
  const parts = withoutQuery.split('/');
  return String(parts[parts.length - 1] || '').trim().toLowerCase();
}

function countAcceptedMembers(collaborators = []) {
  if (!Array.isArray(collaborators) || collaborators.length === 0) return 1;
  const accepted = collaborators.filter(
    (c) => c && c.status !== 'DECLINED' && c.status !== 'PENDING'
  );
  return Math.max(1, accepted.length);
}

async function enrichCollaborators(collaborators = []) {
  if (!Array.isArray(collaborators)) return [];
  return Promise.all(
    collaborators.map(async (collab) => {
      if (!collab) return collab;
      const base = { ...collab };
      if ((!base.fullName || !base.email) && base.userId) {
        try {
          const user = await userRepository.findById(base.userId);
          if (user) {
            if (!base.fullName && user.full_name) base.fullName = user.full_name;
            if (!base.email && user.email) base.email = user.email;
            if (!base.avatarUrl && user.avatar_url) base.avatarUrl = user.avatar_url;
          }
        } catch (_) {
          // Non-fatal profile lookup fallback
        }
      }
      return base;
    })
  );
}

function createHttpError(statusCode, code, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  return err;
}

class ItineraryService {
  async hydrateTrip(trip) {
    if (!trip) return null;
    const tripId = trip.id || (trip._id ? String(trip._id) : null);
    let inviteCode = trip.inviteCode;
    if (!inviteCode) {
      inviteCode = generateInviteCode();
      if (tripId) {
        try {
          await itineraryRepository.update(tripId, { inviteCode });
        } catch (_) {
          // Best-effort lazy backfill
        }
      }
    }
    const collaborators = await enrichCollaborators(trip.collaborators || []);
    const packingList = Array.isArray(trip.packingList) ? trip.packingList : [];
    return {
      ...trip,
      inviteCode,
      collaborators,
      packingList,
    };
  }

  assertSquadAccess(trip, callerUserId) {
    if (!callerUserId) return;
    const isMember = trip.collaborators?.some(
      (c) => String(c.userId) === String(callerUserId) && c.status !== 'DECLINED'
    );
    if (!isMember) {
      throw createHttpError(403, 'FORBIDDEN', 'Only squad members can access this trip resource');
    }
  }

  assertEditorAccess(trip, callerUserId) {
    if (!callerUserId) return;
    const member = trip.collaborators?.find(
      (c) => String(c.userId) === String(callerUserId) && c.status !== 'DECLINED'
    );
    if (!member || (member.role !== 'OWNER' && member.role !== 'EDITOR')) {
      throw createHttpError(403, 'FORBIDDEN', 'Viewers do not have permission to modify this trip');
    }
  }

  async createItinerary(userIdOrData, dataPayload) {
    let userId = userIdOrData;
    let data = dataPayload;
    if (typeof userIdOrData === 'object' && !dataPayload) {
      data = userIdOrData;
      userId = data.userId || 'anonymous-user';
    }
    const {
      title,
      destinationCity,
      destination,
      startDate,
      endDate,
      visibility = 'PRIVATE',
      budget,
      country,
      coverImage,
      daysCount,
      travelMode,
      travelersCount,
      budgetPerPerson,
      status = 'Ready',
      days: incomingDays,
      packingList: incomingPackingList,
      aiAgentMeta = null,
    } = data;
    const dest = destinationCity || destination || 'Da Nang';

    const start = new Date(startDate);
    const end = new Date(endDate);

    if (end < start) {
      throw createHttpError(
        400,
        'VALIDATION_ERROR',
        'Validation Error: endDate must be greater than or equal to startDate'
      );
    }

    const totalDays = daysCount || Math.max(1, Math.ceil((end - start) / (1000 * 60 * 60 * 24)) + 1);

    let days = [];
    if (Array.isArray(incomingDays) && incomingDays.length > 0) {
      days = incomingDays;
    } else {
      for (let i = 1; i <= totalDays; i++) {
        const dayDate = new Date(start);
        dayDate.setDate(start.getDate() + (i - 1));
        days.push({
          dayNumber: i,
          date: dayDate.toISOString().split('T')[0],
          items: [],
        });
      }
    }

    let ownerProfile = null;
    try {
      ownerProfile = await userRepository.findById(userId);
    } catch (_) {
      ownerProfile = null;
    }

    const collaborators = [
      {
        userId,
        email: ownerProfile?.email || '',
        fullName: ownerProfile?.full_name || '',
        avatarUrl: ownerProfile?.avatar_url || null,
        role: 'OWNER',
        status: 'ACCEPTED',
        joinedAt: new Date(),
      },
    ];

    const normalizedBudget =
      typeof budget === 'number'
        ? { total: budget, currency: 'VND' }
        : (budget || { total: 0, currency: 'VND' });

    const newTrip = await itineraryRepository.create({
      title,
      destinationCity: dest,
      startDate,
      endDate,
      totalDays,
      visibility,
      privacyLevel: 'PRIVATE',
      publishedPhotoIds: [],
      forkCount: 0,
      tripPace: data.tripPace || 'BALANCED',
      recapShare: null,
      budget: normalizedBudget,
      country: country || 'Việt Nam',
      coverImage: coverImage || null,
      travelMode: travelMode || 'solo',
      travelersCount: travelersCount || 1,
      budgetPerPerson: budgetPerPerson || 0,
      status,
      inviteCode: generateInviteCode(),
      collaborators,
      days,
      packingList: Array.isArray(incomingPackingList) ? incomingPackingList : [],
      ...(aiAgentMeta ? { aiAgentMeta } : {}),
    });

    return this.hydrateTrip(newTrip);
  }

  async getUserItineraries(userId) {
    const trips = await itineraryRepository.findByUser(userId);
    return Promise.all((trips || []).map((t) => this.hydrateTrip(t)));
  }

  async getItineraryById(id, userId) {
    const trip = await itineraryRepository.findById(id);
    if (!trip) {
      throw createHttpError(404, 'NOT_FOUND', 'Itinerary not found');
    }

    if (trip.visibility === 'PRIVATE') {
      const myMember = trip.collaborators?.find(
        (c) => String(c.userId) === String(userId) && c.status !== 'DECLINED'
      );
      if (!myMember) {
        throw createHttpError(403, 'FORBIDDEN', 'You do not have permission to view this itinerary');
      }
      if (myMember.status === 'PENDING' && myMember.joinSource === 'JOIN_REQUEST') {
        throw createHttpError(
          403,
          'PENDING_OWNER_APPROVAL',
          'Your join request is waiting for the trip owner to approve'
        );
      }
    }

    return this.hydrateTrip(trip);
  }

  async searchInvitableUsers(callerUserId, query = '') {
    return userRepository.listRegisteredUsers({
      excludeUserId: callerUserId,
      search: query,
    });
  }

  async inviteCollaborator(itineraryId, callerUserId, { userId, email, role = 'VIEWER' }) {
    const trip = await itineraryRepository.findById(itineraryId);
    if (!trip) {
      throw createHttpError(404, 'NOT_FOUND', 'Itinerary not found');
    }

    // Verify caller role (must be OWNER or EDITOR)
    const callerMember = trip.collaborators?.find(
      (c) => String(c.userId) === String(callerUserId) && c.status !== 'DECLINED'
    );
    if (!callerMember || (callerMember.role !== 'OWNER' && callerMember.role !== 'EDITOR')) {
      throw createHttpError(403, 'FORBIDDEN', 'Only OWNER or EDITOR can invite collaborators');
    }

    let targetUserId = userId ? String(userId) : null;
    let targetEmail = email ? String(email).trim().toLowerCase() : '';
    let targetFullName = '';
    let targetAvatarUrl = null;

    if (!targetUserId && targetEmail) {
      const user = await userRepository.findByEmail(targetEmail);
      if (!user) {
        throw createHttpError(
          404,
          'USER_NOT_FOUND',
          `No Nomadix account found with email ${targetEmail}`
        );
      }
      targetUserId = String(user.id);
      targetEmail = user.email || targetEmail;
      targetFullName = user.full_name || '';
      targetAvatarUrl = user.avatar_url || null;
    } else if (targetUserId) {
      try {
        const user = await userRepository.findById(targetUserId);
        if (user) {
          targetEmail = user.email || targetEmail;
          targetFullName = user.full_name || '';
          targetAvatarUrl = user.avatar_url || null;
        }
      } catch (_) {
        // Optional enrichment for direct userId invites
      }
    }

    if (!targetUserId) {
      throw createHttpError(400, 'VALIDATION_ERROR', 'Either userId or email is required');
    }

    if (String(targetUserId) === String(callerUserId)) {
      throw createHttpError(400, 'CANNOT_INVITE_SELF', 'You cannot invite yourself to this trip');
    }

    const nextCollaborators = Array.isArray(trip.collaborators)
      ? trip.collaborators.map((c) => ({ ...c }))
      : [];

    const existingIndex = nextCollaborators.findIndex(
      (c) => String(c.userId) === String(targetUserId)
    );
    if (existingIndex >= 0) {
      if (nextCollaborators[existingIndex].role === 'OWNER') {
        throw createHttpError(400, 'CANNOT_MODIFY_OWNER', 'Cannot modify trip owner membership');
      }
      if (nextCollaborators[existingIndex].status === 'ACCEPTED') {
        throw createHttpError(
          409,
          'ALREADY_COLLABORATOR',
          'This traveler is already a member of this trip'
        );
      }
      nextCollaborators[existingIndex] = {
        ...nextCollaborators[existingIndex],
        role,
        status: 'PENDING',
        joinSource: 'OWNER_INVITE',
        email: targetEmail || nextCollaborators[existingIndex].email || '',
        fullName: targetFullName || nextCollaborators[existingIndex].fullName || '',
        avatarUrl: targetAvatarUrl || nextCollaborators[existingIndex].avatarUrl || null,
      };
    } else {
      nextCollaborators.push({
        userId: targetUserId,
        email: targetEmail,
        fullName: targetFullName,
        avatarUrl: targetAvatarUrl,
        role,
        status: 'PENDING',
        joinSource: 'OWNER_INVITE',
        joinedAt: new Date(),
      });
    }

    const updated = await itineraryRepository.update(itineraryId, {
      collaborators: nextCollaborators,
      travelMode: 'group',
    });

    const hydrated = await this.hydrateTrip(updated);
    emitTripUpdate({
      tripId: itineraryId,
      eventType: 'COLLABORATOR_INVITED',
      participantIds: getTripParticipantIds(hydrated, [targetUserId]),
      actorUserId: callerUserId,
    });
    try {
      const inviterRec = await userRepository.findById(callerUserId);
      const inviterName = inviterRec?.full_name || 'A squad owner';
      await notificationService.createAndEmitNotification({
        userId: targetUserId,
        type: 'TRIP',
        title: 'Squad Plan Invitation',
        message: `${inviterName} invited you to join "${hydrated.title || 'Travel Plan'}" as ${role}.`,
        metadata: { tripId: itineraryId, role, inviterId: callerUserId },
      });
    } catch (_) {
      // Non-fatal notification delivery error
    }
    return {
      collaborators: hydrated.collaborators,
      itinerary: hydrated,
    };
  }

  async updateCollaboratorStatus(itineraryId, targetUserId, status, callerUserId = null) {
    const trip = await itineraryRepository.findById(itineraryId);
    if (!trip) {
      throw createHttpError(404, 'NOT_FOUND', 'Itinerary not found');
    }

    const nextCollaborators = Array.isArray(trip.collaborators)
      ? trip.collaborators.map((c) => ({ ...c }))
      : [];

    const member = nextCollaborators.find((c) => String(c.userId) === String(targetUserId));
    if (!member) {
      throw createHttpError(404, 'NOT_FOUND', 'User is not a collaborator on this trip');
    }

    if (callerUserId) {
      const caller = nextCollaborators.find((c) => String(c.userId) === String(callerUserId));
      const isSelf = String(callerUserId) === String(targetUserId);
      const isOwner = caller && caller.role === 'OWNER';
      if (member.joinSource === 'JOIN_REQUEST' && status === 'ACCEPTED' && !isOwner) {
        throw createHttpError(
          403,
          'OWNER_APPROVAL_REQUIRED',
          'Only the trip owner can approve join requests'
        );
      }
      if (!isSelf && !isOwner) {
        throw createHttpError(
          403,
          'FORBIDDEN',
          'Only the invited user or trip owner can update invitation status'
        );
      }
    }

    member.status = status;
    const acceptedCount = countAcceptedMembers(nextCollaborators);

    const updated = await itineraryRepository.update(itineraryId, {
      collaborators: nextCollaborators,
      travelersCount: acceptedCount,
      travelMode: acceptedCount > 1 ? 'group' : 'solo',
    });

    const hydrated = await this.hydrateTrip(updated);
    emitTripUpdate({
      tripId: itineraryId,
      eventType: 'COLLABORATOR_STATUS_UPDATED',
      participantIds: getTripParticipantIds(hydrated, [targetUserId]),
      actorUserId: callerUserId || targetUserId,
    });
    try {
      const recipients = getTripParticipantIds(hydrated).filter(
        (uid) => String(uid) !== String(callerUserId || targetUserId)
      );
      if (recipients.length > 0) {
        const actorName = member.fullName || member.email || 'A traveler';
        await notificationService.notifyMany(recipients, {
          type: 'TRIP',
          title: status === 'ACCEPTED' ? 'Squad Member Joined' : 'Squad Invite Updated',
          message:
            status === 'ACCEPTED'
              ? `${actorName} accepted your invitation to "${hydrated.title || 'Travel Plan'}".`
              : `${actorName} updated invitation status to ${status} for "${hydrated.title || 'Travel Plan'}".`,
          metadata: { tripId: itineraryId, targetUserId, status },
        });
      }
    } catch (_) {}
    return {
      collaborators: hydrated.collaborators,
      itinerary: hydrated,
    };
  }

  async joinByInviteCode(callerUserId, rawCode) {
    const normalizedCode = normalizeInviteCode(rawCode);
    if (!normalizedCode) {
      throw createHttpError(400, 'INVALID_INVITE_CODE', 'Invite code is required');
    }

    const trip = await itineraryRepository.findByInviteCode(normalizedCode);
    if (!trip) {
      throw createHttpError(404, 'INVALID_INVITE_CODE', 'Invalid or expired invite code');
    }

    const tripId = trip.id || String(trip._id);
    const nextCollaborators = Array.isArray(trip.collaborators)
      ? trip.collaborators.map((c) => ({ ...c }))
      : [];

    const existingIndex = nextCollaborators.findIndex(
      (c) => String(c.userId) === String(callerUserId)
    );

    if (existingIndex >= 0 && nextCollaborators[existingIndex].status === 'ACCEPTED') {
      const hydrated = await this.hydrateTrip(trip);
      return { itinerary: hydrated, alreadyMember: true, pendingApproval: false };
    }

    if (
      existingIndex >= 0 &&
      nextCollaborators[existingIndex].status === 'PENDING' &&
      nextCollaborators[existingIndex].joinSource === 'JOIN_REQUEST'
    ) {
      const hydrated = await this.hydrateTrip(trip);
      return { itinerary: hydrated, alreadyMember: false, pendingApproval: true };
    }

    let userProfile = null;
    try {
      userProfile = await userRepository.findById(callerUserId);
    } catch (_) {
      userProfile = null;
    }

    // Both Share Link & Invite Code require Owner approval (status: PENDING, joinSource: JOIN_REQUEST)
    if (existingIndex >= 0) {
      nextCollaborators[existingIndex] = {
        ...nextCollaborators[existingIndex],
        email: userProfile?.email || nextCollaborators[existingIndex].email || '',
        fullName: userProfile?.full_name || nextCollaborators[existingIndex].fullName || '',
        avatarUrl: userProfile?.avatar_url || nextCollaborators[existingIndex].avatarUrl || null,
        status: 'PENDING',
        joinSource: 'JOIN_REQUEST',
        joinedAt: new Date(),
      };
    } else {
      nextCollaborators.push({
        userId: String(callerUserId),
        email: userProfile?.email || '',
        fullName: userProfile?.full_name || '',
        avatarUrl: userProfile?.avatar_url || null,
        role: 'EDITOR',
        status: 'PENDING',
        joinSource: 'JOIN_REQUEST',
        joinedAt: new Date(),
      });
    }

    const acceptedCount = countAcceptedMembers(nextCollaborators);
    const updated = await itineraryRepository.update(tripId, {
      collaborators: nextCollaborators,
      travelersCount: acceptedCount,
      travelMode: acceptedCount > 1 ? 'group' : 'solo',
    });

    const hydrated = await this.hydrateTrip(updated);
    const ownerIds = nextCollaborators
      .filter((c) => c.role === 'OWNER' && c.userId)
      .map((c) => String(c.userId));
    emitTripUpdate({
      tripId,
      eventType: 'COLLABORATOR_JOIN_REQUESTED',
      participantIds: [...new Set([...ownerIds, String(callerUserId)])],
      actorUserId: callerUserId,
    });
    try {
      const recipients = ownerIds.filter((uid) => String(uid) !== String(callerUserId));
      if (recipients.length > 0) {
        const joinerName = userProfile?.full_name || userProfile?.email || 'A traveler';
        await notificationService.notifyMany(recipients, {
          type: 'TRIP',
          title: 'Join Request Pending Approval',
          message: `${joinerName} requested to join "${hydrated.title || 'Travel Plan'}". Open Manage to approve or reject.`,
          metadata: { tripId, requesterId: callerUserId, action: 'APPROVE_JOIN' },
        });
      }
    } catch (_) {}
    return { itinerary: hydrated, alreadyMember: false, pendingApproval: true };
  }

  async updateCollaboratorRole(itineraryId, callerUserId, targetUserId, role) {
    if (role !== 'EDITOR' && role !== 'VIEWER') {
      throw createHttpError(400, 'VALIDATION_ERROR', 'Role must be EDITOR or VIEWER');
    }

    const trip = await itineraryRepository.findById(itineraryId);
    if (!trip) {
      throw createHttpError(404, 'NOT_FOUND', 'Itinerary not found');
    }

    const nextCollaborators = Array.isArray(trip.collaborators)
      ? trip.collaborators.map((c) => ({ ...c }))
      : [];

    const caller = nextCollaborators.find((c) => String(c.userId) === String(callerUserId));
    if (!caller || caller.role !== 'OWNER') {
      throw createHttpError(403, 'FORBIDDEN', 'Only trip OWNER can change member roles');
    }

    const member = nextCollaborators.find((c) => String(c.userId) === String(targetUserId));
    if (!member) {
      throw createHttpError(404, 'NOT_FOUND', 'Collaborator not found on this trip');
    }
    if (member.role === 'OWNER') {
      throw createHttpError(400, 'CANNOT_MODIFY_OWNER', 'Cannot change role of trip OWNER');
    }

    member.role = role;
    const updated = await itineraryRepository.update(itineraryId, {
      collaborators: nextCollaborators,
    });
    const hydrated = await this.hydrateTrip(updated);
    emitTripUpdate({
      tripId: itineraryId,
      eventType: 'COLLABORATOR_ROLE_UPDATED',
      participantIds: getTripParticipantIds(hydrated, [targetUserId]),
      actorUserId: callerUserId,
    });
    return {
      collaborators: hydrated.collaborators,
      itinerary: hydrated,
    };
  }

  async removeCollaborator(itineraryId, callerUserId, targetUserId) {
    const trip = await itineraryRepository.findById(itineraryId);
    if (!trip) {
      throw createHttpError(404, 'NOT_FOUND', 'Itinerary not found');
    }

    const nextCollaborators = Array.isArray(trip.collaborators)
      ? trip.collaborators.map((c) => ({ ...c }))
      : [];

    const caller = nextCollaborators.find((c) => String(c.userId) === String(callerUserId));
    const target = nextCollaborators.find((c) => String(c.userId) === String(targetUserId));

    if (!target) {
      throw createHttpError(404, 'NOT_FOUND', 'Collaborator not found on this trip');
    }

    const isOwner = caller && caller.role === 'OWNER';
    const isSelf = String(callerUserId) === String(targetUserId);
    if (!isOwner && !isSelf) {
      throw createHttpError(
        403,
        'FORBIDDEN',
        'Only the trip OWNER or the member themselves can remove membership'
      );
    }

    if (target.role === 'OWNER') {
      throw createHttpError(
        400,
        'CANNOT_REMOVE_OWNER',
        'Trip owner cannot be removed. Delete the trip instead.'
      );
    }

    const filtered = nextCollaborators.filter((c) => String(c.userId) !== String(targetUserId));
    const acceptedCount = countAcceptedMembers(filtered);

    const updated = await itineraryRepository.update(itineraryId, {
      collaborators: filtered,
      travelersCount: acceptedCount,
      travelMode: acceptedCount > 1 ? 'group' : 'solo',
    });

    const hydrated = await this.hydrateTrip(updated);
    emitTripUpdate({
      tripId: itineraryId,
      eventType: 'COLLABORATOR_REMOVED',
      participantIds: getTripParticipantIds(hydrated, [targetUserId]),
      actorUserId: callerUserId,
    });
    return {
      collaborators: hydrated.collaborators,
      itinerary: hydrated,
    };
  }

  async addStop(itineraryId, callerUserId, dayNumber, stopData) {
    const trip = await itineraryRepository.findById(itineraryId);
    if (!trip) {
      const err = new Error('Itinerary not found');
      err.code = 'NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }

    const callerMember = trip.collaborators?.find((c) => c.userId === callerUserId);
    if (!callerMember || (callerMember.role !== 'OWNER' && callerMember.role !== 'EDITOR')) {
      const err = new Error('Viewers do not have permission to edit itinerary items');
      err.code = 'FORBIDDEN';
      err.statusCode = 403;
      throw err;
    }

    const parsed = parseInt(dayNumber, 10);
    const day = trip.days.find((d) => d.dayNumber === parsed) || (parsed === 0 ? trip.days[0] : null);
    if (!day) {
      const err = new Error('Specified day does not exist in itinerary');
      err.code = 'NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }

    const newStopId = crypto.randomUUID();
    const orderIndex = day.items.length;

    if (day.items.length > 0) {
      const prevStop = day.items[day.items.length - 1];
      if (prevStop.location?.coordinates && stopData.location?.coordinates) {
        const distKm = calculateHaversineDistance(
          prevStop.location.coordinates,
          stopData.location.coordinates
        );
        prevStop.transitToNext = {
          mode: 'DRIVING',
          distanceMeters: Math.round(distKm * 1000),
          durationMinutes: estimateTransitTime(distKm, 'DRIVING'),
        };
      }
    }

    day.items.push({
      id: newStopId,
      orderIndex,
      ...stopData,
    });

    const updated = await itineraryRepository.update(itineraryId, {
      days: trip.days,
    });

    emitTripUpdate({
      tripId: itineraryId,
      eventType: 'ITINERARY_UPDATED',
      participantIds: getTripParticipantIds(trip),
      actorUserId: callerUserId,
    });

    return updated;
  }

  async reorderStops(itineraryId, callerUserId, dayNumber, itemIds) {
    const trip = await itineraryRepository.findById(itineraryId);
    if (!trip) {
      const err = new Error('Itinerary not found');
      err.code = 'NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }

    const callerMember = trip.collaborators?.find((c) => c.userId === callerUserId);
    if (!callerMember || (callerMember.role !== 'OWNER' && callerMember.role !== 'EDITOR')) {
      const err = new Error('Viewers do not have permission to edit itinerary items');
      err.code = 'FORBIDDEN';
      err.statusCode = 403;
      throw err;
    }

    const parsed = parseInt(dayNumber, 10);
    const day = trip.days.find((d) => d.dayNumber === parsed) || (parsed === 0 ? trip.days[0] : null);
    if (!day) {
      const err = new Error('Specified day does not exist in itinerary');
      err.code = 'NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }

    const itemMap = new Map(day.items.map((item) => [item.id, item]));
    const reordered = itemIds.map((id) => itemMap.get(id)).filter(Boolean);

    for (let i = 0; i < reordered.length; i++) {
      reordered[i].orderIndex = i;
      if (i < reordered.length - 1) {
        const current = reordered[i];
        const next = reordered[i + 1];
        if (current.location?.coordinates && next.location?.coordinates) {
          const distKm = calculateHaversineDistance(
            current.location.coordinates,
            next.location.coordinates
          );
          current.transitToNext = {
            mode: 'DRIVING',
            distanceMeters: Math.round(distKm * 1000),
            durationMinutes: estimateTransitTime(distKm, 'DRIVING'),
          };
        }
      } else {
        delete reordered[i].transitToNext;
      }
    }

    day.items = reordered;

    const updated = await itineraryRepository.update(itineraryId, {
      days: trip.days,
    });

    emitTripUpdate({
      tripId: itineraryId,
      eventType: 'ITINERARY_UPDATED',
      participantIds: getTripParticipantIds(trip),
      actorUserId: callerUserId,
    });

    return updated;
  }

  async updateItineraryMeta(itineraryId, callerUserId, { title, status, progressPercentage } = {}) {
    const trip = await itineraryRepository.findById(itineraryId);
    if (!trip) {
      const err = new Error('Itinerary not found');
      err.code = 'NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }

    const callerMember = trip.collaborators?.find(
      (c) => String(c.userId) === String(callerUserId) && c.status !== 'DECLINED'
    );
    if (!callerMember || (callerMember.role !== 'OWNER' && callerMember.role !== 'EDITOR')) {
      const err = new Error('Only trip owners or editors can update trip details');
      err.code = 'FORBIDDEN';
      err.statusCode = 403;
      throw err;
    }

    const patch = {};
    if (title !== undefined) {
      const cleanTitle = typeof title === 'string' ? title.trim() : '';
      if (!cleanTitle || cleanTitle.length > 120) {
        const err = new Error('Trip title must be between 1 and 120 characters');
        err.code = 'INVALID_TITLE';
        err.statusCode = 400;
        throw err;
      }
      patch.title = cleanTitle;
    }

    if (status !== undefined) {
      const allowed = new Set(['Ready', 'LIVE', 'Draft', 'COMPLETED']);
      if (!allowed.has(status)) {
        const err = new Error('Invalid trip status');
        err.code = 'INVALID_STATUS';
        err.statusCode = 400;
        throw err;
      }
      patch.status = status;
      if (status === 'COMPLETED') {
        patch.completedAt = new Date().toISOString();
        if (progressPercentage === undefined) patch.progressPercentage = 100;
      }
    }

    if (progressPercentage !== undefined) {
      const pct = Math.max(0, Math.min(100, Math.round(Number(progressPercentage) || 0)));
      patch.progressPercentage = pct;
    }

    if (Object.keys(patch).length === 0) {
      return trip;
    }

    const updated = await itineraryRepository.update(itineraryId, patch);
    emitTripUpdate({
      tripId: itineraryId,
      eventType: 'TRIP_META_UPDATED',
      participantIds: getTripParticipantIds(trip),
      actorUserId: callerUserId,
    });
    return updated;
  }

  async deleteItinerary(itineraryId, callerUserId) {
    const trip = await itineraryRepository.findById(itineraryId);
    if (!trip) {
      const err = new Error('Itinerary not found');
      err.code = 'NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }

    const callerMember = trip.collaborators?.find(
      (c) => String(c.userId) === String(callerUserId)
    );
    if (!callerMember || callerMember.role !== 'OWNER') {
      const err = new Error('Only the OWNER can delete this itinerary');
      err.code = 'FORBIDDEN';
      err.statusCode = 403;
      throw err;
    }

    const participants = getTripParticipantIds(trip);
    await itineraryRepository.delete(itineraryId);
    emitTripUpdate({
      tripId: itineraryId,
      eventType: 'TRIP_DELETED',
      participantIds: participants,
      actorUserId: callerUserId,
    });
    return true;
  }

  async getPackingList(tripId, callerUserId = null) {
    const trip = await itineraryRepository.findById(tripId);
    if (!trip) {
      throw createHttpError(404, 'NOT_FOUND', 'Itinerary not found');
    }
    this.assertSquadAccess(trip, callerUserId);
    return Array.isArray(trip.packingList) ? trip.packingList : [];
  }

  async addPackingItem(tripId, itemData, callerUserId = null) {
    const trip = await itineraryRepository.findById(tripId);
    if (!trip) {
      throw createHttpError(404, 'NOT_FOUND', 'Itinerary not found');
    }
    this.assertEditorAccess(trip, callerUserId);

    const cleanTitle = String(itemData?.title || '').trim();
    if (!cleanTitle) {
      throw createHttpError(400, 'VALIDATION_ERROR', 'Packing item title is required');
    }

    const rawAssignees = Array.isArray(itemData?.assignees)
      ? [...new Set(itemData.assignees.map((a) => String(a || '').trim()).filter(Boolean))]
      : [];
    const formattedAssignee =
      rawAssignees.length > 0
        ? rawAssignees.join(', ')
        : String(itemData?.assignee || 'All Squad').trim() || 'All Squad';
    const normalizedAssignees =
      rawAssignees.length > 0
        ? rawAssignees
        : formattedAssignee === 'All Squad'
        ? ['All Squad']
        : formattedAssignee.split(',').map((s) => s.trim()).filter(Boolean);

    const newItem = {
      id: itemData.id || `pck-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
      title: cleanTitle,
      category: itemData.category || 'General',
      assignee: formattedAssignee,
      assignees: normalizedAssignees,
      checked: !!itemData.checked,
      createdAt: new Date().toISOString(),
    };

    const currentList = Array.isArray(trip.packingList) ? [...trip.packingList] : [];
    currentList.push(newItem);

    await itineraryRepository.update(tripId, { packingList: currentList });
    emitTripUpdate({
      tripId,
      eventType: 'PACKING_UPDATED',
      participantIds: getTripParticipantIds(trip),
      actorUserId: callerUserId,
    });
    return newItem;
  }

  async togglePackingItem(tripId, itemId, callerUserId = null) {
    const trip = await itineraryRepository.findById(tripId);
    if (!trip) {
      throw createHttpError(404, 'NOT_FOUND', 'Itinerary not found');
    }
    this.assertEditorAccess(trip, callerUserId);

    const currentList = Array.isArray(trip.packingList) ? [...trip.packingList] : [];
    const itemIndex = currentList.findIndex((i) => String(i.id) === String(itemId));
    if (itemIndex === -1) {
      throw createHttpError(404, 'NOT_FOUND', 'Packing item not found');
    }

    currentList[itemIndex] = {
      ...currentList[itemIndex],
      checked: !currentList[itemIndex].checked,
    };

    await itineraryRepository.update(tripId, { packingList: currentList });
    emitTripUpdate({
      tripId,
      eventType: 'PACKING_UPDATED',
      participantIds: getTripParticipantIds(trip),
      actorUserId: callerUserId,
    });
    return currentList[itemIndex];
  }

  async deletePackingItem(tripId, itemId, callerUserId = null) {
    const trip = await itineraryRepository.findById(tripId);
    if (!trip) {
      throw createHttpError(404, 'NOT_FOUND', 'Itinerary not found');
    }
    this.assertEditorAccess(trip, callerUserId);

    const currentList = Array.isArray(trip.packingList) ? [...trip.packingList] : [];
    const filteredList = currentList.filter((i) => String(i.id) !== String(itemId));

    await itineraryRepository.update(tripId, { packingList: filteredList });
    emitTripUpdate({
      tripId,
      eventType: 'PACKING_UPDATED',
      participantIds: getTripParticipantIds(trip),
      actorUserId: callerUserId,
    });
    return { success: true, deletedId: itemId };
  }
}

module.exports = new ItineraryService();
