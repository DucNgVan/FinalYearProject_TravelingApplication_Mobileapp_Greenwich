const crypto = require('crypto');
const itineraryRepository = require('../repositories/itinerary.repository');
const placeUgcRepository = require('../repositories/placeUgc.repository');
const { CURATED_VIETNAM_PLACES } = require('../data/curatedVietnamPlaces');
const { calculateHaversineDistance, estimateTransitTime } = require('../utils/geo.util');
const { emitTripUpdate } = require('../realtime/chat.socket');
const {
  optimizeDaysRouteAndSchedule,
  parseDurationMinutes,
  formatClock,
  isRushHourMinutes,
} = require('../agents/planner/routeOptimizer.agent');

function createHttpError(statusCode, code, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  return err;
}

function stripAccents(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

function extractCoords(item) {
  const lat = Number(item?.lat ?? item?.location?.coordinates?.lat ?? 0);
  const lng = Number(item?.lng ?? item?.location?.coordinates?.lng ?? 0);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) {
    return null;
  }
  return { lat, lng };
}

function inferTimeSlot(stop) {
  if (stop?.timeSlot && ['MORNING', 'LUNCH', 'AFTERNOON', 'SUNSET', 'EVENING'].includes(stop.timeSlot)) {
    return stop.timeSlot;
  }
  const best = String(stop?.bestTimeToVisit || '').toUpperCase();
  if (['MORNING', 'LUNCH', 'AFTERNOON', 'SUNSET', 'EVENING'].includes(best)) return best;
  const cat = String(stop?.category || '').toLowerCase();
  const name = stripAccents(stop?.name || stop?.title || '');
  if (name.includes('cho dem') || name.includes('night market') || name.includes('bar')) return 'EVENING';
  if (name.includes('cau rong') || name.includes('dragon bridge') || name.includes('sunset')) return 'SUNSET';
  if (cat.includes('food') || cat.includes('restaurant')) return 'LUNCH';
  return 'MORNING';
}

function normalizeEditableStop(raw, fallbackCity = '') {
  const coords = extractCoords(raw) || { lat: 16.0678, lng: 108.2208 };
  const name = String(raw?.name || raw?.title || 'Travel Stop').trim();
  const id = String(raw?.id || `stop-${crypto.randomBytes(4).toString('hex')}`);
  const durationMinutes = Number(raw?.durationMinutes || parseDurationMinutes(raw || {}) || 90);
  return {
    ...raw,
    id,
    name,
    title: name,
    category: raw?.category || raw?.categoryName || 'Sights',
    lat: coords.lat,
    lng: coords.lng,
    location: {
      name,
      address: raw?.address || raw?.location?.address || fallbackCity || '',
      coordinates: { lat: coords.lat, lng: coords.lng },
    },
    description: raw?.description || raw?.notes || '',
    photoUrl: raw?.photoUrl || raw?.image || raw?.coverImage || null,
    rating: Number(raw?.rating || 4.7),
    bestTimeToVisit: raw?.bestTimeToVisit || inferTimeSlot(raw),
    timeSlot: inferTimeSlot(raw),
    durationMinutes,
    duration: `${Number((durationMinutes / 60).toFixed(1))}h`,
  };
}

function computeCorridorDetourKm(candidate, prevPoint, nextPoint, replacedPoint) {
  const candCoords = extractCoords(candidate);
  if (!candCoords) return 2.5;
  if (prevPoint && nextPoint) {
    const baseDist = calculateHaversineDistance(prevPoint, nextPoint);
    const viaCand =
      calculateHaversineDistance(prevPoint, candCoords) +
      calculateHaversineDistance(candCoords, nextPoint);
    return Number(Math.max(0, viaCand - baseDist).toFixed(1));
  }
  const anchor = replacedPoint || prevPoint || nextPoint;
  if (anchor) {
    return Number(calculateHaversineDistance(anchor, candCoords).toFixed(1));
  }
  return 1.5;
}

function recalculateDayPreservingOrder(day) {
  const items = Array.isArray(day?.items) ? [...day.items] : [];
  if (items.length === 0) {
    return { ...day, distanceKm: 0, items: [] };
  }

  let cursorMins = 8 * 60 + 30;
  let totalTourKm = 0;

  const updated = items.map((item, idx) => {
    const durMins = Math.max(30, Number(item.durationMinutes || parseDurationMinutes(item || {}) || 90));
    const startMins = cursorMins;
    const endMins = startMins + durMins;
    let transitToNext = null;

    if (idx < items.length - 1) {
      const fromC = extractCoords(item);
      const toC = extractCoords(items[idx + 1]);
      if (fromC && toC) {
        const legKm = Number(calculateHaversineDistance(fromC, toC).toFixed(2));
        totalTourKm += legKm;
        const mode = legKm <= 1.2 ? 'WALKING' : 'DRIVING';
        const baseMins = Math.max(5, Math.round(estimateTransitTime(legKm, mode)));
        const isRushHour = isRushHourMinutes(endMins);
        const durationMinutes =
          mode === 'DRIVING' && isRushHour ? Math.round(baseMins * 1.3) : baseMins;
        transitToNext = {
          mode,
          distanceKm: legKm,
          distanceMeters: Math.round(legKm * 1000),
          durationMinutes,
          isRushHour,
        };
        cursorMins = endMins + durationMinutes + 15;
      } else {
        cursorMins = endMins + 20;
      }
    }

    return {
      ...item,
      orderIndex: idx,
      durationMinutes: durMins,
      duration: `${Number((durMins / 60).toFixed(1))}h`,
      startTime: formatClock(startMins),
      endTime: formatClock(endMins),
      time: formatClock(startMins),
      arrivalTime: formatClock(startMins),
      ...(transitToNext ? { transitToNext } : {}),
    };
  });

  return {
    ...day,
    distanceKm: Number(totalTourKm.toFixed(1)),
    items: updated,
  };
}

class ItineraryEditorService {
  async assertEditorAccess(userId, tripId) {
    const trip = await itineraryRepository.findById(tripId);
    if (!trip) {
      throw createHttpError(404, 'NOT_FOUND', 'Itinerary not found');
    }
    const uid = String(userId || '');
    const isOwnerField = trip.ownerId && String(trip.ownerId) === uid;
    const member = (trip.collaborators || []).find(
      (c) => c && String(c.userId) === uid && c.status !== 'DECLINED'
    );
    if (!isOwnerField && (!member || (member.role !== 'OWNER' && member.role !== 'EDITOR'))) {
      throw createHttpError(403, 'FORBIDDEN', 'Only trip owners or editors can modify this itinerary');
    }
    return trip;
  }

  /**
   * Returns 2 clean groups for Direct Stop Swap:
   *  1) otherDayStops — stops already on OTHER days in the same trip (for Cross-Day Swap or Move & Drop)
   *  2) nearbyAlternatives — corridor-ranked places in the same city NOT yet in the trip
   */
  async getStopAlternatives(userId, tripId, dayNumber, { stopId = '', q = '' } = {}) {
    const trip = await this.assertEditorAccess(userId, tripId);
    const targetDayNum = Number(dayNumber) || 1;
    const days = Array.isArray(trip.days) ? trip.days : [];
    const targetDay =
      days.find((d, idx) => Number(d.dayNumber || d.dayIndex || idx + 1) === targetDayNum) ||
      days[targetDayNum - 1];

    const targetItems = Array.isArray(targetDay?.items) ? targetDay.items : [];
    const targetIdx = targetItems.findIndex(
      (it, idx) => String(it.id || `stop-${idx + 1}`) === String(stopId)
    );
    const replacedStop = targetIdx >= 0 ? targetItems[targetIdx] : null;
    const prevPoint = targetIdx > 0 ? extractCoords(targetItems[targetIdx - 1]) : null;
    const nextPoint =
      targetIdx >= 0 && targetIdx < targetItems.length - 1
        ? extractCoords(targetItems[targetIdx + 1])
        : null;
    const replacedPoint = replacedStop ? extractCoords(replacedStop) : null;

    const cleanQ = stripAccents(q);
    const allTripNames = new Set();
    const allTripIds = new Set();
    const otherDayStops = [];

    days.forEach((d, dIdx) => {
      const dNum = Number(d.dayNumber || d.dayIndex || dIdx + 1);
      (d.items || []).forEach((it, sIdx) => {
        const sid = String(it.id || `stop-${sIdx + 1}`);
        const sName = String(it.name || it.title || '').trim();
        allTripIds.add(sid);
        if (sName) allTripNames.add(stripAccents(sName));

        if (dNum !== targetDayNum) {
          const matchesQ =
            !cleanQ ||
            stripAccents(sName).includes(cleanQ) ||
            stripAccents(it.category || '').includes(cleanQ);
          if (matchesQ) {
            otherDayStops.push({
              ...normalizeEditableStop(it, trip.destinationCity),
              sourceDayNumber: dNum,
              detourKm: computeCorridorDetourKm(it, prevPoint, nextPoint, replacedPoint),
            });
          }
        }
      });
    });

    // Pool of external candidate places in the destination city (Curated VN + Community UGC)
    const cleanCityKey = stripAccents(trip.destinationCity || '');
    const curated = (CURATED_VIETNAM_PLACES || []).filter((p) => {
      if (!cleanCityKey) return true;
      const pCity = stripAccents(p.city || '');
      const aliases = (p.cityAliases || []).map(stripAccents);
      return (
        pCity.includes(cleanCityKey) ||
        cleanCityKey.includes(pCity) ||
        aliases.some((a) => a.includes(cleanCityKey) || cleanCityKey.includes(a))
      );
    });
    let ugc = [];
    try {
      ugc = (await placeUgcRepository.findByCity(trip.destinationCity || '')) || [];
    } catch (_) {
      ugc = [];
    }

    const seenCandidateNames = new Set();
    const nearbyAlternatives = [];

    for (const raw of [...curated, ...ugc]) {
      const name = String(raw?.name || raw?.title || '').trim();
      const normName = stripAccents(name);
      if (!normName || seenCandidateNames.has(normName)) continue;
      if (allTripNames.has(normName) || (raw.id && allTripIds.has(String(raw.id)))) continue;

      if (
        cleanQ &&
        !normName.includes(cleanQ) &&
        !stripAccents(raw.category || '').includes(cleanQ) &&
        !stripAccents(raw.description || '').includes(cleanQ)
      ) {
        continue;
      }

      seenCandidateNames.add(normName);
      const norm = normalizeEditableStop(raw, trip.destinationCity);
      nearbyAlternatives.push({
        ...norm,
        detourKm: computeCorridorDetourKm(norm, prevPoint, nextPoint, replacedPoint),
      });
    }

    nearbyAlternatives.sort((a, b) => a.detourKm - b.detourKm);

    return {
      tripId,
      dayNumber: targetDayNum,
      targetStopId: stopId,
      otherDayStops,
      nearbyAlternatives: nearbyAlternatives.slice(0, 12),
    };
  }

  /**
   * Executes surgical Day editing with instant deterministic route re-optimization (< 50ms):
   *  - CROSS_DAY_SWAP: swaps targetStop (Day N) <-> sourceStop (Day M), re-optimizes BOTH days
   *  - MOVE_AND_DROP: moves sourceStop (Day M) into Day N replacing targetStop (dropping old stop), re-optimizes BOTH days
   *  - SWAP_NEW: replaces targetStop (Day N) with brand-new replacementStop outside plan, re-optimizes Day N
   *  - REMOVE: removes targetStop from Day N, re-optimizes Day N
   *  - OPTIMIZE_DAY: re-optimizes Day N order & clock
   */
  async editTripDay(
    userId,
    tripId,
    dayNumber,
    {
      action = 'SWAP_NEW',
      targetStopId = '',
      sourceDayNumber = null,
      sourceStopId = '',
      replacementStop = null,
      preserveOrder = false,
    } = {}
  ) {
    const trip = await this.assertEditorAccess(userId, tripId);
    const targetDayNum = Number(dayNumber) || 1;
    const days = (Array.isArray(trip.days) ? trip.days : []).map((d, idx) => ({
      ...d,
      dayNumber: Number(d.dayNumber || d.dayIndex || idx + 1),
      dayIndex: Number(d.dayIndex || d.dayNumber || idx + 1),
      items: Array.isArray(d.items) ? d.items.map((it) => ({ ...it })) : [],
    }));

    const targetDayIdx = days.findIndex((d) => d.dayNumber === targetDayNum);
    if (targetDayIdx < 0) {
      throw createHttpError(404, 'DAY_NOT_FOUND', `Day ${targetDayNum} not found in itinerary`);
    }

    const beforeKm = Number(days[targetDayIdx].distanceKm || 0);
    const affectedDayIndices = new Set([targetDayIdx]);
    const warnings = [];

    const findStopIndex = (dayObj, sid) =>
      (dayObj.items || []).findIndex(
        (it, idx) => String(it.id || `stop-${idx + 1}`) === String(sid)
      );

    if (action === 'CROSS_DAY_SWAP' || action === 'MOVE_AND_DROP') {
      const srcDayNum = Number(sourceDayNumber);
      const srcDayIdx = days.findIndex((d) => d.dayNumber === srcDayNum);
      if (srcDayIdx < 0) {
        throw createHttpError(404, 'SOURCE_DAY_NOT_FOUND', `Source Day ${srcDayNum} not found`);
      }

      const tgtItemIdx = findStopIndex(days[targetDayIdx], targetStopId);
      const srcItemIdx = findStopIndex(days[srcDayIdx], sourceStopId);
      if (tgtItemIdx < 0) {
        throw createHttpError(404, 'TARGET_STOP_NOT_FOUND', 'Target stop not found on selected day');
      }
      if (srcItemIdx < 0) {
        throw createHttpError(404, 'SOURCE_STOP_NOT_FOUND', 'Source stop not found on other day');
      }

      const oldTargetStop = days[targetDayIdx].items[tgtItemIdx];
      const movingStop = days[srcDayIdx].items[srcItemIdx];

      days[targetDayIdx].items[tgtItemIdx] = {
        ...movingStop,
        timeSlot: oldTargetStop.timeSlot || inferTimeSlot(movingStop),
      };

      if (action === 'CROSS_DAY_SWAP') {
        days[srcDayIdx].items[srcItemIdx] = {
          ...oldTargetStop,
          timeSlot: movingStop.timeSlot || inferTimeSlot(oldTargetStop),
        };
      } else {
        // MOVE_AND_DROP: remove movingStop from source day and drop oldTargetStop
        days[srcDayIdx].items.splice(srcItemIdx, 1);
        if (days[srcDayIdx].items.length < 2) {
          warnings.push(
            `Day ${srcDayNum} now has only ${days[srcDayIdx].items.length} stop(s). Consider adding a nearby gem.`
          );
        }
      }

      affectedDayIndices.add(srcDayIdx);
    } else if (action === 'SWAP_NEW') {
      if (!replacementStop || (!replacementStop.name && !replacementStop.title)) {
        throw createHttpError(400, 'VALIDATION_ERROR', 'replacementStop with name is required');
      }
      const tgtItemIdx = findStopIndex(days[targetDayIdx], targetStopId);
      if (tgtItemIdx < 0) {
        throw createHttpError(404, 'TARGET_STOP_NOT_FOUND', 'Target stop not found on selected day');
      }
      const oldStop = days[targetDayIdx].items[tgtItemIdx];
      const normalized = normalizeEditableStop(replacementStop, trip.destinationCity);
      days[targetDayIdx].items[tgtItemIdx] = {
        ...normalized,
        timeSlot: preserveOrder ? oldStop.timeSlot || normalized.timeSlot : normalized.timeSlot,
      };
    } else if (action === 'REMOVE') {
      const tgtItemIdx = findStopIndex(days[targetDayIdx], targetStopId);
      if (tgtItemIdx >= 0) {
        days[targetDayIdx].items.splice(tgtItemIdx, 1);
      }
    } else if (action !== 'OPTIMIZE_DAY') {
      throw createHttpError(400, 'INVALID_ACTION', `Unsupported edit action: ${action}`);
    }

    // Re-optimize each affected day cleanly with deterministic routeOptimizer (< 30ms!)
    for (const dIdx of affectedDayIndices) {
      if (preserveOrder && dIdx === targetDayIdx && action !== 'OPTIMIZE_DAY') {
        days[dIdx] = recalculateDayPreservingOrder(days[dIdx]);
      } else {
        const [optimized] = optimizeDaysRouteAndSchedule([days[dIdx]], {
          city: trip.destinationCity,
          tripPace: trip.tripPace || 'BALANCED',
          stayInfo: days[dIdx].startPoint?.isHotel ? days[dIdx].startPoint : null,
        });
        if (optimized) {
          days[dIdx] = optimized;
        }
      }

      if (Number(days[dIdx].distanceKm || 0) > 35) {
        warnings.push(
          `Day ${days[dIdx].dayNumber} route is ${days[dIdx].distanceKm} km — consider moving a far stop to another day.`
        );
      }
    }

    const afterKm = Number(days[targetDayIdx].distanceKm || 0);
    const savedKm = Number((beforeKm - afterKm).toFixed(1));

    const updated = await itineraryRepository.update(tripId, { days });
    const participantIds = (trip.collaborators || [])
      .filter((c) => c && c.userId && c.status !== 'DECLINED')
      .map((c) => String(c.userId));
    emitTripUpdate({
      tripId,
      eventType: 'ITINERARY_UPDATED',
      participantIds,
      actorUserId: userId,
    });

    return {
      itinerary: updated,
      action,
      affectedDays: Array.from(affectedDayIndices).map((idx) => days[idx].dayNumber),
      savedKm,
      warnings,
    };
  }
}

module.exports = new ItineraryEditorService();
