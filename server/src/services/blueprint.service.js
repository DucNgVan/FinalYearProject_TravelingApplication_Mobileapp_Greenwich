const itineraryRepository = require('../repositories/itinerary.repository');
const feedRepository = require('../repositories/feed.repository');
const expenseRepository = require('../repositories/expense.repository');
const userRepository = require('../repositories/user.repository');
const placeUgcRepository = require('../repositories/placeUgc.repository');
const itineraryService = require('./itinerary.service');
const bookingService = require('./booking.service');
const gamificationService = require('./gamification.service');
const { runMultiAgentPlanner } = require('../agents/planner/orchestrator');

const VALID_PRIVACY_LEVELS = new Set([
  'PRIVATE',
  'PUBLIC_BLUEPRINT_NO_PHOTOS',
  'PUBLIC_BLUEPRINT_SELECTED_PHOTOS',
]);

const CITY_TO_IATA = {
  'da nang': 'DAD',
  'đà nẵng': 'DAD',
  'ha noi': 'HAN',
  hanoi: 'HAN',
  'ho chi minh': 'SGN',
  'ho chi minh city': 'SGN',
  saigon: 'SGN',
  'phu quoc': 'PQC',
  'nha trang': 'CXR',
  'da lat': 'DLI',
  hue: 'HUI',
  tokyo: 'HND',
  seoul: 'ICN',
  bangkok: 'BKK',
  singapore: 'SIN',
};

function createHttpError(statusCode, code, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  return err;
}

function formatBudgetRange(totalBudget) {
  const amt = Number(totalBudget?.total ?? totalBudget ?? 0);
  if (!Number.isFinite(amt) || amt <= 0) return 'Flexible Budget';
  const lowM = Math.max(0.5, Number(((amt * 0.85) / 1_000_000).toFixed(1)));
  const highM = Number(((amt * 1.15) / 1_000_000).toFixed(1));
  return `${lowM}M - ${highM}M VND`;
}

function addDaysIso(dateStr, offsetDays) {
  const base = dateStr && /^\d{4}-\d{2}-\d{2}/.test(dateStr)
    ? new Date(`${dateStr.slice(0, 10)}T00:00:00Z`)
    : new Date();
  if (Number.isNaN(base.getTime())) return new Date().toISOString().slice(0, 10);
  base.setUTCDate(base.getUTCDate() + offsetDays);
  return base.toISOString().slice(0, 10);
}

function inferIata(cityName) {
  const key = String(cityName || '').trim().toLowerCase();
  for (const [k, iata] of Object.entries(CITY_TO_IATA)) {
    if (key.includes(k)) return iata;
  }
  return 'DAD';
}

function getTripOwnerId(trip) {
  if (!trip) return null;
  if (trip.ownerId) return String(trip.ownerId);
  const ownerCollab = (trip.collaborators || []).find((c) => c && c.role === 'OWNER');
  if (ownerCollab?.userId) return String(ownerCollab.userId);
  if (trip.collaborators?.[0]?.userId) return String(trip.collaborators[0].userId);
  return null;
}

function isValidPublicPhotoUrl(url) {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.includes('res.cloudinary.com/nomadix-demo')) return false;
  if (trimmed.includes('res.cloudinary.com/nomadix/image/upload/v1/receipts/')) return false;
  return /^https?:\/\//i.test(trimmed) || /^data:image\//i.test(trimmed);
}

function formatCompactVnd(amount) {
  const num = Number(amount) || 0;
  if (num <= 0) return 'Flexible Budget';
  if (num >= 1_000_000) {
    return `~${Number((num / 1_000_000).toFixed(1))}M VND / person`;
  }
  return `~${Math.round(num / 1000)}K VND / person`;
}

async function computeAnonymizedExpenseSummary(tripId, rawTravelersCount = 1) {
  const expenses = await expenseRepository.findExpensesByTrip(tripId);
  if (!Array.isArray(expenses) || expenses.length === 0) {
    return null;
  }

  let totalAmount = 0;
  const catTotals = new Map();
  let currency = 'VND';

  for (const exp of expenses) {
    const amt = Number(exp?.amount || 0);
    if (!Number.isFinite(amt) || amt <= 0) continue;
    totalAmount += amt;
    if (exp.currency) currency = exp.currency;
    const cat = String(exp.category || 'other').toLowerCase().trim() || 'other';
    catTotals.set(cat, (catTotals.get(cat) || 0) + amt);
  }

  if (totalAmount <= 0) return null;

  const travelersCount = Math.max(1, Number(rawTravelersCount) || 1);
  const perPersonEstimate = Math.round(totalAmount / travelersCount);
  const categoryBreakdown = Array.from(catTotals.entries())
    .map(([category, amount]) => ({
      category,
      amount: Math.round(amount),
      percent: Math.round((amount / totalAmount) * 100),
    }))
    .sort((a, b) => b.amount - a.amount);

  return {
    isVerifiedActualSpend: true,
    totalAmount: Math.round(totalAmount),
    perPersonEstimate,
    currency,
    expenseCount: expenses.length,
    travelersCount,
    categoryBreakdown,
  };
}

function normalizeSearchText(val) {
  return String(val || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const EXACT_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

class BlueprintService {
  async assertOwnerOrEditor(userId, tripId) {
    const trip = await itineraryRepository.findById(tripId);
    if (!trip) {
      throw createHttpError(404, 'NOT_FOUND', 'Itinerary not found');
    }
    const member = (trip.collaborators || []).find(
      (c) => String(c.userId) === String(userId) && c.status !== 'DECLINED'
    );
    if (!member || (member.role !== 'OWNER' && member.role !== 'EDITOR')) {
      throw createHttpError(403, 'FORBIDDEN', 'Only trip owners or editors can change privacy settings');
    }
    return trip;
  }

  /**
   * Pillar 1: 3-level Explicit Consent, Opt-In Anonymized Expenses & 1-Tap Instant Revoke to PRIVATE
   */
  async updateTripPrivacy(
    userId,
    tripId,
    {
      privacyLevel = 'PRIVATE',
      publishedPhotoIds = [],
      includeAnonymizedExpenses,
      allowAnonymousPoiGrounding,
    } = {}
  ) {
    if (!VALID_PRIVACY_LEVELS.has(privacyLevel)) {
      throw createHttpError(
        400,
        'INVALID_PRIVACY_LEVEL',
        'privacyLevel must be PRIVATE, PUBLIC_BLUEPRINT_NO_PHOTOS, or PUBLIC_BLUEPRINT_SELECTED_PHOTOS'
      );
    }

    const trip = await this.assertOwnerOrEditor(userId, tripId);
    const cleanPhotoIds =
      privacyLevel === 'PUBLIC_BLUEPRINT_SELECTED_PHOTOS' && Array.isArray(publishedPhotoIds)
        ? Array.from(new Set(publishedPhotoIds.map((id) => String(id).trim()).filter(Boolean)))
        : [];

    const resolvedIncludeExpenses =
      privacyLevel === 'PRIVATE'
        ? false
        : typeof includeAnonymizedExpenses === 'boolean'
        ? includeAnonymizedExpenses
        : Boolean(trip.includeAnonymizedExpenses);

    const resolvedAllowPoi =
      privacyLevel === 'PRIVATE'
        ? false
        : typeof allowAnonymousPoiGrounding === 'boolean'
        ? allowAnonymousPoiGrounding
        : Boolean(trip.allowAnonymousPoiGrounding);

    let anonymizedExpenseSummary = null;
    if (privacyLevel !== 'PRIVATE' && resolvedIncludeExpenses) {
      const memberCount = Math.max(
        Number(trip.travelersCount || 0),
        (trip.collaborators || []).filter((c) => c && c.status !== 'DECLINED').length,
        1
      );
      anonymizedExpenseSummary = await computeAnonymizedExpenseSummary(tripId, memberCount);
    }

    const consentEntry = {
      privacyLevel,
      publishedPhotoCount: cleanPhotoIds.length,
      includeAnonymizedExpenses: resolvedIncludeExpenses,
      allowAnonymousPoiGrounding: resolvedAllowPoi,
      updatedBy: userId,
      timestamp: new Date().toISOString(),
    };

    const isPublishingPublic = privacyLevel !== 'PRIVATE';
    const shouldAwardShareXp = isPublishingPublic && !trip.shareXpAwarded;

    const updated = await itineraryRepository.update(tripId, {
      privacyLevel,
      visibility: privacyLevel === 'PRIVATE' ? 'PRIVATE' : 'PUBLIC',
      publishedPhotoIds: cleanPhotoIds,
      includeAnonymizedExpenses: resolvedIncludeExpenses,
      allowAnonymousPoiGrounding: resolvedAllowPoi,
      anonymizedExpenseSummary,
      ...(shouldAwardShareXp ? { shareXpAwarded: true } : {}),
      consentHistory: [...(trip.consentHistory || []), consentEntry],
    });

    // Synchronize individual TripMemory visibility & 1-time POI grounding consent
    const memories = await feedRepository.listMemories(tripId);
    const allowedSet = new Set(cleanPhotoIds);
    let hasRealPhoto = false;
    for (const mem of memories || []) {
      const validPhoto = isValidPublicPhotoUrl(mem.photoUri);
      if (validPhoto) hasRealPhoto = true;
      const targetVis =
        privacyLevel === 'PUBLIC_BLUEPRINT_SELECTED_PHOTOS' && allowedSet.has(mem.id)
          ? 'PUBLIC_BLUEPRINT'
          : 'PRIVATE';
      const patch = {};
      if (mem.visibility !== targetVis) patch.visibility = targetVis;
      if (typeof allowAnonymousPoiGrounding === 'boolean' || privacyLevel === 'PRIVATE') {
        const targetPoi = resolvedAllowPoi && validPhoto;
        if (Boolean(mem.allowAnonymousPoiPhoto) !== targetPoi) {
          patch.allowAnonymousPoiPhoto = targetPoi;
          if (targetPoi && mem.locationName) {
            await placeUgcRepository.recordAnonymousVerifiedPoi({
              name: mem.locationName,
              city: mem.city || trip.destinationCity || 'Da Nang',
              category: mem.category || 'Sights',
              address: mem.address || '',
              lat: mem.lat,
              lng: mem.lng,
              photoUrl: mem.photoUri,
              verifiedAt: mem.createdAt || new Date().toISOString(),
            });
          } else if (!targetPoi && mem.photoUri) {
            await placeUgcRepository.revokeAnonymousPhoto(mem.photoUri);
          }
        }
      }
      if (Object.keys(patch).length > 0) {
        await feedRepository.updateMemoryPrivacy(tripId, mem.id, patch);
      }
    }

    // Gamification: Award PLAN_SHARED XP once per trip + evaluate Level & City Badges
    const ownerId = getTripOwnerId(trip) || String(userId);
    let xpResult = null;
    const unlockedBadges = [];
    if (shouldAwardShareXp && ownerId) {
      xpResult = await gamificationService.awardSocialXp(ownerId, 'PLAN_SHARED');
      if (Array.isArray(xpResult?.unlockedBadges)) {
        unlockedBadges.push(...xpResult.unlockedBadges);
      }
    }
    if (hasRealPhoto && ownerId && trip.destinationCity) {
      const cityBadge = await gamificationService.evaluateCityBadgeForTrip({
        userId: ownerId,
        tripId,
        city: trip.destinationCity,
        hasPhoto: true,
      });
      if (cityBadge) unlockedBadges.push(cityBadge);
    }

    return {
      id: updated.id || String(updated._id),
      privacyLevel: updated.privacyLevel,
      visibility: updated.visibility,
      publishedPhotoIds: updated.publishedPhotoIds || [],
      includeAnonymizedExpenses: Boolean(updated.includeAnonymizedExpenses),
      allowAnonymousPoiGrounding: Boolean(updated.allowAnonymousPoiGrounding),
      anonymizedExpenseSummary: updated.anonymizedExpenseSummary || null,
      revokedToPrivate: privacyLevel === 'PRIVATE',
      xpAwarded: xpResult?.xpEarned || 0,
      newXpTotal: xpResult?.newXpTotal ?? null,
      currentLevel: xpResult?.currentLevel || null,
      levelFrame: xpResult?.levelFrame || null,
      unlockedBadges,
    };
  }

  /**
   * Pillar 2: Sanitized Blueprint Library (Trusted Public Author + Level Frame + Badges, ZERO private PII or squad lists)
   */
  async listPublicBlueprints({ city = '', pace = '', q = '', viewerId = null } = {}) {
    const trimmedQ = String(q || '').trim();
    const isEmailQuery = trimmedQ.includes('@');
    let exactEmailOwnerId = null;

    if (isEmailQuery) {
      if (!EXACT_EMAIL_REGEX.test(trimmedQ)) {
        // Strict email privacy: never match or enumerate users on partial email prefixes
        return [];
      }
      try {
        const matchedUser = await userRepository.findByEmail(trimmedQ.toLowerCase());
        if (!matchedUser?.id) return [];
        exactEmailOwnerId = String(matchedUser.id);
      } catch (_) {
        return [];
      }
    }

    const rawTrips = await itineraryRepository.findPublicBlueprints({ city, pace });
    const sanitized = [];
    const normQ = !isEmailQuery && trimmedQ ? normalizeSearchText(trimmedQ) : '';
    const compactQ = normQ.replace(/\s+/g, '');

    for (const trip of rawTrips || []) {
      const tripId = trip.id || String(trip._id);
      const privacyLevel = trip.privacyLevel || 'PRIVATE';
      if (privacyLevel === 'PRIVATE') continue;

      const ownerId = getTripOwnerId(trip);
      if (exactEmailOwnerId && String(ownerId || '') !== exactEmailOwnerId) {
        continue;
      }

      let approvedPhotos = [];
      if (
        privacyLevel === 'PUBLIC_BLUEPRINT_SELECTED_PHOTOS' &&
        Array.isArray(trip.publishedPhotoIds) &&
        trip.publishedPhotoIds.length > 0
      ) {
        const allowedSet = new Set(trip.publishedPhotoIds);
        const memories = await feedRepository.listMemories(tripId);
        approvedPhotos = (memories || [])
          .filter((m) => allowedSet.has(m.id) && isValidPublicPhotoUrl(m.photoUri))
          .map((m) => ({
            id: m.id,
            photoUri: m.photoUri,
            title: m.title || m.locationName || trip.destinationCity,
            locationName: m.locationName || trip.destinationCity,
            note: m.note || '',
            lat: m.lat ?? null,
            lng: m.lng ?? null,
          }));
      }

      // Compute fresh anonymized expense reference ONLY when user explicitly opted in
      let anonymizedExpenseSummary = null;
      if (trip.includeAnonymizedExpenses) {
        const memberCount = Math.max(
          Number(trip.travelersCount || 0),
          (trip.collaborators || []).filter((c) => c && c.status !== 'DECLINED').length,
          1
        );
        anonymizedExpenseSummary =
          (await computeAnonymizedExpenseSummary(tripId, memberCount)) ||
          trip.anonymizedExpenseSummary ||
          null;
      }

      // Resolve Public Trust Profile of blueprint author (NO email, NO phone, NO squad collaborators)
      let authorRec = null;
      if (ownerId) {
        try {
          authorRec = await userRepository.findById(ownerId);
        } catch (_) {
          authorRec = null;
        }
      }
      const author = await gamificationService.getPublicTrustProfile(ownerId, authorRec);

      if (normQ) {
        const stopNames = (trip.days || [])
          .flatMap((d) => (d.items || []).map((it) => it.name || it.title || ''))
          .join(' ');
        const haystack = normalizeSearchText(
          `${trip.title || ''} ${trip.destinationCity || ''} ${trip.country || ''} ${author?.displayName || ''} ${stopNames}`
        );
        const compactHaystack = haystack.replace(/\s+/g, '');
        if (
          !haystack.includes(normQ) &&
          !(compactQ.length >= 3 && compactHaystack.includes(compactQ))
        ) {
          continue;
        }
      }

      const days = (trip.days || []).map((d, dIdx) => ({
        dayNumber: d.dayNumber || d.dayIndex || dIdx + 1,
        title: d.title || `Day ${dIdx + 1}`,
        distanceKm: Number(d.distanceKm || 0),
        startPoint: d.startPoint || null,
        endPoint: d.endPoint || null,
        items: (d.items || []).map((it, idx) => ({
          id: it.id || `bp-item-${dIdx}-${idx}`,
          name: it.name || it.title || 'Travel Stop',
          category: it.category || 'Sights',
          startTime: it.startTime || it.time || '',
          endTime: it.endTime || '',
          duration: it.duration || '1.5h',
          lat: Number(it.lat ?? it.location?.coordinates?.lat ?? 0),
          lng: Number(it.lng ?? it.location?.coordinates?.lng ?? 0),
          address: it.address || it.location?.address || '',
        })),
      }));

      const stopCount = days.reduce((sum, d) => sum + d.items.length, 0);
      const totalDistanceKm = Number(
        days.reduce((sum, d) => sum + (Number(d.distanceKm) || 0), 0).toFixed(1)
      );

      const likedBy = Array.isArray(trip.likedBy) ? trip.likedBy : [];
      const savedBy = Array.isArray(trip.savedBy) ? trip.savedBy : [];
      const viewerStr = viewerId ? String(viewerId) : null;

      // Strictly strip collaborators, author email/phone, packingList & raw personal expenses!
      sanitized.push({
        id: tripId,
        title: trip.title,
        destinationCity: trip.destinationCity,
        country: trip.country || 'Vietnam',
        coverImage: trip.coverImage || null,
        totalDays: trip.totalDays || days.length || 1,
        stopCount,
        totalDistanceKm,
        tripPace: trip.tripPace || 'BALANCED',
        budgetRangeLabel: anonymizedExpenseSummary
          ? formatCompactVnd(anonymizedExpenseSummary.perPersonEstimate)
          : formatBudgetRange(trip.budget),
        anonymizedExpenseSummary,
        privacyLevel,
        approvedPhotos,
        author,
        likesCount: likedBy.length,
        savesCount: savedBy.length,
        isLikedByMe: viewerStr ? likedBy.includes(viewerStr) : false,
        isSavedByMe: viewerStr ? savedBy.includes(viewerStr) : false,
        forkCount: Number(trip.forkCount || 0),
        days,
      });
    }

    return sanitized;
  }

  /**
   * Toggle Like on a Public Blueprint (+20 XP to author once per distinct non-author liker)
   */
  async toggleLikeBlueprint(userId, blueprintId) {
    const trip = await itineraryRepository.findById(blueprintId);
    if (!trip || (trip.privacyLevel || 'PRIVATE') === 'PRIVATE') {
      throw createHttpError(404, 'BLUEPRINT_NOT_FOUND', 'Public blueprint not found');
    }

    const actorId = String(userId);
    const likedBy = Array.isArray(trip.likedBy) ? [...trip.likedBy] : [];
    const likeXpAwardedUsers = Array.isArray(trip.likeXpAwardedUsers)
      ? [...trip.likeXpAwardedUsers]
      : [];
    const idx = likedBy.indexOf(actorId);
    let liked = false;
    let authorXpAwarded = 0;

    if (idx >= 0) {
      likedBy.splice(idx, 1);
      liked = false;
    } else {
      likedBy.push(actorId);
      liked = true;
      const ownerId = getTripOwnerId(trip);
      if (ownerId && ownerId !== actorId && !likeXpAwardedUsers.includes(actorId)) {
        likeXpAwardedUsers.push(actorId);
        const xpRes = await gamificationService.awardSocialXp(ownerId, 'BLUEPRINT_LIKE_RECEIVED');
        authorXpAwarded = xpRes?.xpEarned || 0;
      }
    }

    await itineraryRepository.update(blueprintId, {
      likedBy,
      likeXpAwardedUsers,
    });

    return {
      blueprintId,
      liked,
      likesCount: likedBy.length,
      authorXpAwarded,
    };
  }

  /**
   * Toggle Save (Bookmark) on a Public Blueprint (+30 XP to author once per distinct non-author saver)
   */
  async toggleSaveBlueprint(userId, blueprintId) {
    const trip = await itineraryRepository.findById(blueprintId);
    if (!trip || (trip.privacyLevel || 'PRIVATE') === 'PRIVATE') {
      throw createHttpError(404, 'BLUEPRINT_NOT_FOUND', 'Public blueprint not found');
    }

    const actorId = String(userId);
    const savedBy = Array.isArray(trip.savedBy) ? [...trip.savedBy] : [];
    const saveXpAwardedUsers = Array.isArray(trip.saveXpAwardedUsers)
      ? [...trip.saveXpAwardedUsers]
      : [];
    const idx = savedBy.indexOf(actorId);
    let saved = false;
    let authorXpAwarded = 0;

    if (idx >= 0) {
      savedBy.splice(idx, 1);
      saved = false;
    } else {
      savedBy.push(actorId);
      saved = true;
      const ownerId = getTripOwnerId(trip);
      if (ownerId && ownerId !== actorId && !saveXpAwardedUsers.includes(actorId)) {
        saveXpAwardedUsers.push(actorId);
        const xpRes = await gamificationService.awardSocialXp(ownerId, 'BLUEPRINT_SAVE_RECEIVED');
        authorXpAwarded = xpRes?.xpEarned || 0;
      }
    }

    await itineraryRepository.update(blueprintId, {
      savedBy,
      saveXpAwardedUsers,
    });

    return {
      blueprintId,
      saved,
      savesCount: savedBy.length,
      authorXpAwarded,
    };
  }

  /**
   * Pillar 2 Core Value: Fork & Remix Blueprint with Multi-Agent AI + Live Flight/Hotel Pricing Refresh
   */
  async forkAndRemixBlueprint(
    userId,
    blueprintId,
    { startDate, originCity = 'SGN', tripPace, useAiRemix = true } = {}
  ) {
    const sourceTrip = await itineraryRepository.findById(blueprintId);
    if (!sourceTrip || (sourceTrip.privacyLevel || 'PRIVATE') === 'PRIVATE') {
      throw createHttpError(404, 'BLUEPRINT_NOT_FOUND', 'Public blueprint not found or revoked to private');
    }

    const totalDays = Math.max(1, Number(sourceTrip.totalDays || sourceTrip.days?.length || 2));
    const newStart = startDate && /^\d{4}-\d{2}-\d{2}/.test(startDate)
      ? startDate.slice(0, 10)
      : addDaysIso(null, 14);
    const newEnd = addDaysIso(newStart, Math.max(0, totalDays - 1));
    const resolvedPace = tripPace || sourceTrip.tripPace || 'BALANCED';

    // Extract blueprint skeleton stops as mustInclude spots for AI remix
    const blueprintSpots = (sourceTrip.days || []).flatMap((d) =>
      (d.items || []).map((it, idx) => ({
        id: it.id || `fork-spot-${idx}`,
        name: it.name || it.title || 'Travel Stop',
        category: it.category || 'Sights',
        lat: Number(it.lat ?? it.location?.coordinates?.lat ?? 16.0678),
        lng: Number(it.lng ?? it.location?.coordinates?.lng ?? 108.2208),
        address: it.address || it.location?.address || sourceTrip.destinationCity,
      }))
    );

    let remixedDays = (sourceTrip.days || []).map((d, dIdx) => ({
      ...d,
      dayNumber: dIdx + 1,
      dayIndex: dIdx + 1,
      date: addDaysIso(newStart, dIdx),
    }));
    let aiAgentMeta = null;

    if (useAiRemix) {
      try {
        const aiPlan = await runMultiAgentPlanner({
          city: sourceTrip.destinationCity,
          daysCount: totalDays,
          tripPace: resolvedPace,
          startDate: newStart,
          budgetPerPerson: Number(sourceTrip.budgetPerPerson || sourceTrip.budget?.total || 3000000),
          selectedSpots: blueprintSpots.slice(0, 18),
        });
        if (aiPlan && Array.isArray(aiPlan.days) && aiPlan.days.length > 0) {
          remixedDays = aiPlan.days.map((d, dIdx) => ({
            ...d,
            date: addDaysIso(newStart, dIdx),
          }));
          aiAgentMeta = {
            source: aiPlan.source,
            critiquePassed: Boolean(aiPlan.critique?.passed),
            forkedFromBlueprintId: blueprintId,
          };
        }
      } catch (_) {}
    }

    // Refresh live flight (Duffel/Fallback) & hotel rates for the new travel dates
    const destIata = inferIata(sourceTrip.destinationCity);
    const originIata = String(originCity || 'SGN').trim().toUpperCase().slice(0, 3);
    let flightHint = null;
    let hotelHint = null;
    try {
      const [flightRes, hotelRes] = await Promise.all([
        originIata !== destIata
          ? bookingService
              .searchFlights({
                origin: originIata,
                destination: destIata,
                departureDate: newStart,
                passengers: 1,
              })
              .catch(() => null)
          : Promise.resolve(null),
        bookingService
          .searchHotels({
            city: sourceTrip.destinationCity,
            checkIn: newStart,
            checkOut: newEnd,
            guests: 1,
          })
          .catch(() => null),
      ]);
      const cheapestFlight = flightRes?.flights?.[0] || flightRes?.data?.[0] || null;
      const cheapestHotel = hotelRes?.hotels?.[0] || hotelRes?.data?.[0] || null;
      if (cheapestFlight) {
        flightHint = {
          airline: cheapestFlight.airline || cheapestFlight.carrierName || 'Carrier',
          route: `${originIata} -> ${destIata}`,
          priceVnd: cheapestFlight.price || cheapestFlight.totalPrice || 0,
          departureDate: newStart,
        };
      }
      if (cheapestHotel) {
        hotelHint = {
          name: cheapestHotel.name,
          pricePerNightVnd: cheapestHotel.pricePerNight || cheapestHotel.price || 0,
          checkIn: newStart,
          checkOut: newEnd,
        };
      }
    } catch (_) {}

    // Create brand-new trip STRICTLY PRIVATE by default for the remixing user!
    const createdTrip = await itineraryService.createItinerary(userId, {
      title: `${sourceTrip.title} (My Remix)`,
      destinationCity: sourceTrip.destinationCity,
      country: sourceTrip.country || 'Vietnam',
      startDate: newStart,
      endDate: newEnd,
      daysCount: totalDays,
      visibility: 'PRIVATE',
      tripPace: resolvedPace,
      budget: sourceTrip.budget,
      budgetPerPerson: sourceTrip.budgetPerPerson || 0,
      days: remixedDays,
      aiAgentMeta,
    });

    const nextForkCount = Number(sourceTrip.forkCount || 0) + 1;
    const actorId = String(userId);
    const forkedBy = Array.isArray(sourceTrip.forkedBy) ? [...sourceTrip.forkedBy] : [];
    const forkXpAwardedUsers = Array.isArray(sourceTrip.forkXpAwardedUsers)
      ? [...sourceTrip.forkXpAwardedUsers]
      : [];
    if (!forkedBy.includes(actorId)) forkedBy.push(actorId);

    const ownerId = getTripOwnerId(sourceTrip);
    let authorXpAwarded = 0;
    if (ownerId && ownerId !== actorId && !forkXpAwardedUsers.includes(actorId)) {
      forkXpAwardedUsers.push(actorId);
      const xpRes = await gamificationService.awardSocialXp(ownerId, 'BLUEPRINT_FORK_RECEIVED');
      authorXpAwarded = xpRes?.xpEarned || 0;
    }

    await itineraryRepository.update(blueprintId, {
      forkCount: nextForkCount,
      forkedBy,
      forkXpAwardedUsers,
    });
    await itineraryRepository.update(createdTrip.id, {
      privacyLevel: 'PRIVATE',
      forkedFromId: blueprintId,
    });

    return {
      itinerary: {
        ...createdTrip,
        privacyLevel: 'PRIVATE',
        forkedFromId: blueprintId,
      },
      forkCount: nextForkCount,
      authorXpAwarded,
      liveTravelRefresh: {
        startDate: newStart,
        endDate: newEnd,
        flightHint,
        hotelHint,
      },
    };
  }
}

module.exports = new BlueprintService();
