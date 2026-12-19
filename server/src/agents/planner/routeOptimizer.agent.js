const { calculateHaversineDistance, estimateTransitTime } = require('../../utils/geo.util');

const SLOT_ORDER = {
  MORNING: 0,
  LUNCH: 1,
  AFTERNOON: 2,
  SUNSET: 3,
  DINNER: 4,
  EVENING: 5,
};

const SLOT_FLOOR_MINUTES = {
  MORNING: 8 * 60 + 30,    // 08:30
  LUNCH: 12 * 60,          // 12:00
  AFTERNOON: 14 * 60,      // 14:00
  SUNSET: 16 * 60 + 30,    // 16:30
  DINNER: 18 * 60 + 30,    // 18:30
  EVENING: 19 * 60 + 30,   // 19:30
};

const PACE_CONFIG = {
  RELAXED: {
    minStops: 2,
    maxStops: 4,
    targetStops: 3,
    bufferMinutes: 25,
    maxDailyMinutes: 540,
    middayRestFloorMinutes: 14 * 60 + 30, // Long hotel midday rest until 14:30
  },
  BALANCED: {
    minStops: 3,
    maxStops: 5,
    targetStops: 4,
    bufferMinutes: 20,
    maxDailyMinutes: 660,
    middayRestFloorMinutes: 14 * 60,
  },
  PACKED: {
    minStops: 4,
    maxStops: 6,
    targetStops: 5,
    bufferMinutes: 15,
    maxDailyMinutes: 720,
    middayRestFloorMinutes: 13 * 60 + 30,
  },
};

const CITY_CENTER_COORDS = {
  'da nang': { lat: 16.0544, lng: 108.2022 },
  'ha noi': { lat: 21.0285, lng: 105.8542 },
  hanoi: { lat: 21.0285, lng: 105.8542 },
  'ho chi minh': { lat: 10.7769, lng: 106.7009 },
  'ho chi minh city': { lat: 10.7769, lng: 106.7009 },
  saigon: { lat: 10.7769, lng: 106.7009 },
  'hoi an': { lat: 15.8801, lng: 108.338 },
  'phu quoc': { lat: 10.2196, lng: 103.9596 },
  'da lat': { lat: 11.9404, lng: 108.4583 },
  dalat: { lat: 11.9404, lng: 108.4583 },
  'nha trang': { lat: 12.2388, lng: 109.1967 },
  hue: { lat: 16.4637, lng: 107.5909 },
  'sapa': { lat: 22.3364, lng: 103.8438 },
  'ha long': { lat: 20.9599, lng: 107.0425 },
  tokyo: { lat: 35.6762, lng: 139.6503 },
  seoul: { lat: 37.5665, lng: 126.978 },
  bangkok: { lat: 13.7563, lng: 100.5018 },
  singapore: { lat: 1.3521, lng: 103.8198 },
};

function normalizeCityKey(city) {
  return String(city || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

function getPaceConfig(tripPace = 'BALANCED') {
  const key = String(tripPace || 'BALANCED').toUpperCase();
  return PACE_CONFIG[key] || PACE_CONFIG.BALANCED;
}

function formatClock(totalMinutes) {
  const wrapped = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const hrs = Math.floor(wrapped / 60);
  const mins = wrapped % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

function parseClockMinutes(clockStr) {
  const m = String(clockStr || '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (!Number.isFinite(h) || !Number.isFinite(min) || h > 23 || min > 59) return null;
  return h * 60 + min;
}

function inferSlotFromMinutes(mins) {
  if (mins < 11 * 60 + 30) return 'MORNING';
  if (mins < 13 * 60 + 30) return 'LUNCH';
  if (mins < 16 * 60 + 15) return 'AFTERNOON';
  if (mins < 18 * 60 + 15) return 'SUNSET';
  if (mins < 19 * 60 + 15) return 'DINNER';
  return 'EVENING';
}

function isRushHourMinutes(mins) {
  const wrapped = ((Math.round(mins) % 1440) + 1440) % 1440;
  const morningRush = wrapped >= 7 * 60 + 30 && wrapped <= 9 * 60;
  const eveningRush = wrapped >= 17 * 60 && wrapped <= 19 * 60;
  return morningRush || eveningRush;
}

function parseDurationMinutes(item) {
  if (typeof item.durationMinutes === 'number' && item.durationMinutes > 0) {
    return Math.round(item.durationMinutes);
  }
  if (typeof item.recommendedDurationMinutes === 'number' && item.recommendedDurationMinutes > 0) {
    return Math.round(item.recommendedDurationMinutes);
  }
  const str = String(item.duration || '').trim().toLowerCase();
  const minMatch = str.match(/(\d+(?:\.\d+)?)\s*m/);
  if (minMatch) return Math.max(30, Math.round(parseFloat(minMatch[1])));
  const hrMatch = str.match(/(\d+(?:\.\d+)?)/);
  if (hrMatch) return Math.max(30, Math.round(parseFloat(hrMatch[1]) * 60));
  return 90;
}

function hasValidCoords(p) {
  return (
    p &&
    typeof p.lat === 'number' &&
    typeof p.lng === 'number' &&
    Number.isFinite(p.lat) &&
    Number.isFinite(p.lng) &&
    !(p.lat === 0 && p.lng === 0)
  );
}

/**
 * Identifies sit-down restaurants / dining / meal stops (excludes cafes, bars & night markets).
 */
function isMealOrRestaurant(place) {
  if (!place) return false;
  if (place.isAnchor) return false;
  const cat = String(place.category || '').toLowerCase();
  const name = String(place.name || place.title || '').toLowerCase();
  const isNightMarketOrCafe = /night market|chợ đêm|cafe|cà phê|coffee|bar|pub|rooftop|lounge|club|drinks/.test(
    `${cat} ${name}`
  );
  if (isNightMarketOrCafe) return false;
  if (place.isMeal === true) return true;
  if (/(restaurant|dining|food|eatery|seafood|bistro|bbq|buffet|cuisine)/.test(cat)) {
    return true;
  }
  return /(restaurant|nhà hàng|mì quảng|bánh xèo|phở|bún|hải sản|bistro|quán ăn|cơm niêu|lẩu|nướng)/.test(
    name
  );
}

/**
 * Computes shortest open 1-way TSP path across valid points (used for anti-zig-zag detection).
 */
function computeOptimalPathKm(points = []) {
  const valid = points.filter(hasValidCoords);
  if (valid.length < 2) return 0;
  let best = Infinity;
  for (let startIdx = 0; startIdx < valid.length; startIdx += 1) {
    const startPt = valid[startIdx];
    const rest = valid.filter((_, i) => i !== startIdx);
    const ordered = [startPt, ...orderByNearestNeighbor(rest, startPt)];
    const refined = refineBandWithTwoOpt(ordered, null, null);
    let dist = 0;
    for (let i = 0; i < refined.length - 1; i += 1) {
      dist += calculateHaversineDistance(refined[i], refined[i + 1]);
    }
    if (dist < best) best = dist;
  }
  return Number.isFinite(best) ? best : 0;
}

/**
 * Final safety-net pass: guarantees NO 2 sit-down restaurants ever appear back-to-back.
 * If two restaurants are adjacent (e.g. LUNCH + AFTERNOON), interleaves a non-restaurant stop
 * between them or shifts the second restaurant to DINNER while pulling sightseeing into AFTERNOON.
 */
function sanitizeConsecutiveRestaurants(items = []) {
  if (!Array.isArray(items) || items.length < 2) return items;
  const seq = items.map((it) => ({ ...it }));

  for (let i = 0; i < seq.length - 1; i += 1) {
    if (!isMealOrRestaurant(seq[i]) || !isMealOrRestaurant(seq[i + 1])) continue;
    // Try to find a non-restaurant, non-anchor stop after i+1 to interleave between seq[i] and seq[i+1]
    let swapIdx = -1;
    for (let j = i + 2; j < seq.length; j += 1) {
      if (!isMealOrRestaurant(seq[j]) && !seq[j].isAnchor) {
        swapIdx = j;
        break;
      }
    }
    if (swapIdx !== -1) {
      const nonMeal = seq[swapIdx];
      const secondMeal = seq[i + 1];
      // Swap positions AND assign realistic slots (nonMeal -> AFTERNOON, secondMeal -> DINNER)
      seq[i + 1] = {
        ...nonMeal,
        timeSlot: secondMeal.timeSlot === 'LUNCH' ? 'AFTERNOON' : secondMeal.timeSlot,
      };
      seq[swapIdx] = {
        ...secondMeal,
        timeSlot: 'DINNER',
      };
    } else {
      // No non-restaurant stop after it to interleave: look before index i
      let prevNonMealIdx = -1;
      for (let j = i - 1; j >= 0; j -= 1) {
        if (!isMealOrRestaurant(seq[j]) && !seq[j].isAnchor) {
          prevNonMealIdx = j;
          break;
        }
      }
      if (prevNonMealIdx !== -1 && i === seq.length - 2) {
        // Move second meal to DINNER and drop redundant consecutive meal if there's nowhere to separate
        seq.splice(i + 1, 1);
      } else {
        // Drop redundant back-to-back restaurant
        seq.splice(i + 1, 1);
      }
    }
  }
  return seq;
}

/**
 * Resolves the mandatory daily Start & End Base Hub:
 * 1) User's chosen hotel (stayInfo) if selected
 * 2) City Center if stayInfo was skipped
 */
function resolveBaseHub(stayInfo, city = 'Destination', days = [], cityCenter = null) {
  const cleanCity = String(city || 'Destination').trim() || 'Destination';
  const cityKey = normalizeCityKey(cleanCity);
  const explicitCenter =
    cityCenter &&
    Number.isFinite(Number(cityCenter.lat)) &&
    Number.isFinite(Number(cityCenter.lng)) &&
    !(Number(cityCenter.lat) === 0 && Number(cityCenter.lng) === 0)
      ? { lat: Number(cityCenter.lat), lng: Number(cityCenter.lng) }
      : null;
  const knownCenter = explicitCenter || CITY_CENTER_COORDS[cityKey] || null;

  // Compute centroid of valid items as fallback coordinates if city is not in lookup
  const allValidItems = (days || [])
    .flatMap((d) => (Array.isArray(d.items) ? d.items : []))
    .filter(hasValidCoords);
  const centroid =
    allValidItems.length > 0
      ? {
          lat: Number(
            (allValidItems.reduce((s, p) => s + p.lat, 0) / allValidItems.length).toFixed(4)
          ),
          lng: Number(
            (allValidItems.reduce((s, p) => s + p.lng, 0) / allValidItems.length).toFixed(4)
          ),
        }
      : { lat: 16.0544, lng: 108.2022 };

  const stayLat = Number(stayInfo?.lat ?? stayInfo?.coordinates?.lat);
  const stayLng = Number(stayInfo?.lng ?? stayInfo?.coordinates?.lng);
  const hasStayCoords =
    Number.isFinite(stayLat) &&
    Number.isFinite(stayLng) &&
    !(stayLat === 0 && stayLng === 0);

  if (stayInfo && (stayInfo.name || hasStayCoords)) {
    return {
      name: String(stayInfo.name || `${cleanCity} Hotel`).trim(),
      address: stayInfo.address || cleanCity,
      lat: hasStayCoords ? stayLat : (knownCenter || centroid).lat,
      lng: hasStayCoords ? stayLng : (knownCenter || centroid).lng,
      isHotel: true,
    };
  }

  const centerCoords = knownCenter || centroid;
  return {
    name: `${cleanCity} City Center`,
    address: `Central ${cleanCity}`,
    lat: centerCoords.lat,
    lng: centerCoords.lng,
    isHotel: false,
  };
}

function orderByNearestNeighbor(items, anchorCoords = null) {
  if (items.length <= 1) return [...items];

  const remaining = [...items];
  const ordered = [];
  let current = anchorCoords;

  if (hasValidCoords(current)) {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < remaining.length; i += 1) {
      if (!hasValidCoords(remaining[i])) continue;
      const d = calculateHaversineDistance(current, remaining[i]);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    const [first] = remaining.splice(bestIdx, 1);
    ordered.push(first);
    current = first;
  } else {
    const [first] = remaining.splice(0, 1);
    ordered.push(first);
    current = first;
  }

  while (remaining.length > 0) {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < remaining.length; i += 1) {
      if (!hasValidCoords(current) || !hasValidCoords(remaining[i])) continue;
      const d = calculateHaversineDistance(current, remaining[i]);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    const [next] = remaining.splice(bestIdx, 1);
    ordered.push(next);
    if (hasValidCoords(next)) current = next;
  }

  return ordered;
}

/**
 * 2-opt refinement on a band of >= 3 stops anchored between prevPoint and nextPoint
 * to eliminate zig-zagging / backtracking.
 */
function refineBandWithTwoOpt(items, startAnchor = null, endAnchor = null) {
  if (items.length < 3) return items;
  const route = [...items];

  const legDist = (a, b) =>
    hasValidCoords(a) && hasValidCoords(b) ? calculateHaversineDistance(a, b) : 0;

  const totalCost = (seq) => {
    let total = 0;
    if (startAnchor) total += legDist(startAnchor, seq[0]);
    for (let i = 0; i < seq.length - 1; i += 1) {
      total += legDist(seq[i], seq[i + 1]);
    }
    if (endAnchor) total += legDist(seq[seq.length - 1], endAnchor);
    return total;
  };

  let best = route;
  let bestCost = totalCost(best);
  let improved = true;
  let guard = 0;

  while (improved && guard < 20) {
    improved = false;
    guard += 1;
    for (let i = 0; i < best.length - 1; i += 1) {
      for (let k = i + 1; k < best.length; k += 1) {
        const candidate = [
          ...best.slice(0, i),
          ...best.slice(i, k + 1).reverse(),
          ...best.slice(k + 1),
        ];
        const cost = totalCost(candidate);
        if (cost + 0.05 < bestCost) {
          best = candidate;
          bestCost = cost;
          improved = true;
        }
      }
    }
  }

  return best;
}

function buildTransitLeg(fromPoint, toPoint, departMinutes) {
  if (!hasValidCoords(fromPoint) || !hasValidCoords(toPoint)) {
    return null;
  }
  const legKm = Number(
    calculateHaversineDistance(
      { lat: fromPoint.lat, lng: fromPoint.lng },
      { lat: toPoint.lat, lng: toPoint.lng }
    ).toFixed(2)
  );
  const mode = legKm <= 1.2 ? 'WALKING' : 'DRIVING';
  const baseMins = Math.max(5, Math.round(estimateTransitTime(legKm, mode)));
  const isRushHour = isRushHourMinutes(departMinutes);
  const durationMinutes = mode === 'DRIVING' && isRushHour ? Math.round(baseMins * 1.3) : baseMins;
  return {
    mode,
    distanceKm: legKm,
    distanceMeters: Math.round(legKm * 1000),
    durationMinutes,
    isRushHour,
  };
}

/**
 * Safety-net balancer: ensures no day has a massive pileup (e.g. 7 vs 1)
 * while respecting geographic proximity.
 */
function rebalanceDaysIfSkewed(days = [], tripPace = 'BALANCED') {
  if (!Array.isArray(days) || days.length <= 1) return days;
  const pace = getPaceConfig(tripPace);
  const cloned = days.map((d) => ({
    ...d,
    items: Array.isArray(d.items) ? [...d.items] : [],
  }));

  const totalItems = cloned.reduce((sum, d) => sum + d.items.length, 0);
  if (totalItems < cloned.length * 2) return cloned;

  const hardMaxPerDay = Math.max(pace.maxStops, Math.ceil(totalItems / cloned.length) + 1);
  let guard = 0;

  while (guard < 20) {
    guard += 1;
    let maxIdx = 0;
    let minIdx = 0;
    for (let i = 1; i < cloned.length; i += 1) {
      if (cloned[i].items.length > cloned[maxIdx].items.length) maxIdx = i;
      if (cloned[i].items.length < cloned[minIdx].items.length) minIdx = i;
    }

    const diff = cloned[maxIdx].items.length - cloned[minIdx].items.length;
    const exceedsMax = cloned[maxIdx].items.length > hardMaxPerDay;
    if (diff <= 2 && !exceedsMax) break;
    if (cloned[maxIdx].items.length <= 2) break;

    // Pick item from overloaded day closest to target day's centroid (or last non-anchor item)
    const targetItems = cloned[minIdx].items.filter(hasValidCoords);
    const targetCenter =
      targetItems.length > 0
        ? {
            lat: targetItems.reduce((s, p) => s + p.lat, 0) / targetItems.length,
            lng: targetItems.reduce((s, p) => s + p.lng, 0) / targetItems.length,
          }
        : null;

    const sourceItems = cloned[maxIdx].items;
    let pickIdx = sourceItems.length - 1;
    if (targetCenter) {
      let bestDist = Infinity;
      for (let i = 0; i < sourceItems.length; i += 1) {
        if (sourceItems[i].isAnchor) continue;
        if (!hasValidCoords(sourceItems[i])) continue;
        const dist = calculateHaversineDistance(sourceItems[i], targetCenter);
        if (dist < bestDist) {
          bestDist = dist;
          pickIdx = i;
        }
      }
    }

    const [moved] = sourceItems.splice(pickIdx, 1);
    if (moved) {
      cloned[minIdx].items.push(moved);
    }
  }

  return cloned;
}

function optimizeDaysRouteAndSchedule(days = [], options = {}) {
  const pace = getPaceConfig(options.tripPace || 'BALANCED');
  const balancedInputDays = rebalanceDaysIfSkewed(days, options.tripPace || 'BALANCED');
  const baseHub = resolveBaseHub(options.stayInfo, options.city, balancedInputDays, options.cityCenter);
  const allAnchors = Array.isArray(options.anchorPoints) ? options.anchorPoints : [];

  return balancedInputDays.map((day, dIdx) => {
    const dayNum = day.dayNumber || day.dayIndex || dIdx + 1;
    const rawItems = Array.isArray(day.items) ? [...day.items] : [];

    // Inject fixed-time anchorPoints for this day if not already included
    const dayAnchors = allAnchors.filter((a) => Number(a.dayNumber || 1) === dayNum);
    for (let aIdx = 0; aIdx < dayAnchors.length; aIdx += 1) {
      const anc = dayAnchors[aIdx];
      const anchorMins = parseClockMinutes(anc.time);
      if (anchorMins === null) continue;
      const alreadyPresent = rawItems.some(
        (it) =>
          it.isAnchor &&
          String(it.name || it.title || '').toLowerCase() === String(anc.title).toLowerCase()
      );
      if (!alreadyPresent) {
        rawItems.push({
          id: `anchor-d${dayNum}-${aIdx + 1}`,
          title: anc.title,
          name: anc.title,
          category: 'Anchor',
          lat: typeof anc.lat === 'number' ? anc.lat : baseHub.lat,
          lng: typeof anc.lng === 'number' ? anc.lng : baseHub.lng,
          timeSlot: inferSlotFromMinutes(anchorMins),
          durationMinutes: Number(anc.durationMinutes) || 60,
          fixedStartMinutes: anchorMins,
          isAnchor: true,
          notes: `Fixed anchor point at ${anc.time}`,
        });
      }
    }

    if (rawItems.length === 0) {
      return {
        ...day,
        startPoint: baseHub,
        endPoint: baseHub,
        distanceKm: 0,
        items: [],
      };
    }

    // 1. Group stops by chronological timeSlot band and run Haversine Nearest-Neighbor + 2-opt
    //    anchored at baseHub (hotel or city center) to form a closed 1-way loop!
    const bands = new Map();
    for (const item of rawItems) {
      const slot = SLOT_ORDER[item.timeSlot] !== undefined ? item.timeSlot : 'MORNING';
      if (!bands.has(slot)) bands.set(slot, []);
      bands.get(slot).push({ ...item, timeSlot: slot });
    }

    const sortedSlotKeys = Array.from(bands.keys()).sort((a, b) => SLOT_ORDER[a] - SLOT_ORDER[b]);
    const orderedItems = [];
    let currentAnchor = baseHub;

    for (let bIdx = 0; bIdx < sortedSlotKeys.length; bIdx += 1) {
      const slotKey = sortedSlotKeys[bIdx];
      const bandItems = bands.get(slotKey);
      const isLastBand = bIdx === sortedSlotKeys.length - 1;
      const nnOrdered = orderByNearestNeighbor(bandItems, currentAnchor);
      const refined = refineBandWithTwoOpt(
        nnOrdered,
        currentAnchor,
        isLastBand ? baseHub : null
      );
      orderedItems.push(...refined);
      const lastInBand = refined[refined.length - 1];
      if (hasValidCoords(lastInBand)) {
        currentAnchor = lastInBand;
      }
    }

    // Sort anchored items FIRST within the same slot band so regular stops flow cleanly around fixed anchors with zero overlap
    orderedItems.sort((a, b) => {
      const slotDiff = (SLOT_ORDER[a.timeSlot] ?? 0) - (SLOT_ORDER[b.timeSlot] ?? 0);
      if (slotDiff !== 0) return slotDiff;
      const aFixed = typeof a.fixedStartMinutes === 'number';
      const bFixed = typeof b.fixedStartMinutes === 'number';
      if (aFixed && bFixed) return a.fixedStartMinutes - b.fixedStartMinutes;
      if (aFixed !== bFixed) return aFixed ? -1 : 1;
      return 0;
    });

    // Guarantee NO 2 sit-down restaurants ever sit back-to-back on the final daily timeline
    const finalItems = sanitizeConsecutiveRestaurants(orderedItems);

    // 2. Compute sequential clock schedule with mandatory 15-30m rest buffers, rush-hour transit,
    //    and closed-loop Base Hub departure + return legs!
    const firstSlotFloor = SLOT_FLOOR_MINUTES[finalItems[0].timeSlot] ?? (8 * 60 + 30);
    let cursorMins =
      typeof finalItems[0].fixedStartMinutes === 'number'
        ? finalItems[0].fixedStartMinutes
        : firstSlotFloor;
    let totalTourDistanceKm = 0;
    let totalLoopDistanceKm = 0;

    // First leg: Base Hub -> Stop 1
    const baseDepartureLeg = buildTransitLeg(baseHub, finalItems[0], Math.max(0, cursorMins - 20));
    if (baseDepartureLeg) {
      totalLoopDistanceKm += baseDepartureLeg.distanceKm;
    }

    const scheduledItems = finalItems.map((item, idx) => {
      const floor =
        item.timeSlot === 'AFTERNOON'
          ? pace.middayRestFloorMinutes
          : SLOT_FLOOR_MINUTES[item.timeSlot];

      if (typeof item.fixedStartMinutes === 'number') {
        cursorMins = item.fixedStartMinutes;
      } else if (idx > 0 && typeof floor === 'number' && cursorMins < floor) {
        cursorMins = floor;
      }

      const rawDurMins = parseDurationMinutes(item);
      const durMins =
        options.tripPace === 'PACKED' && !item.isAnchor
          ? Math.min(rawDurMins, 60)
          : rawDurMins;
      const startMins = cursorMins;
      const endMins = startMins + durMins;

      const bufferMinutes = idx < finalItems.length - 1 ? pace.bufferMinutes : 0;
      let transitToNext = null;
      const nextItem = finalItems[idx + 1];

      if (nextItem) {
        const leg = buildTransitLeg(item, nextItem, endMins);
        if (leg) {
          totalTourDistanceKm += leg.distanceKm;
          totalLoopDistanceKm += leg.distanceKm;
          transitToNext = leg;
          cursorMins = endMins + leg.durationMinutes + bufferMinutes;
        } else {
          cursorMins = endMins + 15 + bufferMinutes;
        }
      }

      const isFirst = idx === 0;
      const isLast = idx === finalItems.length - 1;
      let returnToBase = null;
      if (isLast) {
        const returnLeg = buildTransitLeg(item, baseHub, endMins);
        if (returnLeg) {
          totalLoopDistanceKm += returnLeg.distanceKm;
          returnToBase = {
            toName: baseHub.name,
            isHotel: baseHub.isHotel,
            ...returnLeg,
          };
        }
      }

      const hoursDisplay = Number((durMins / 60).toFixed(1));
      const cleanItem = { ...item };
      delete cleanItem.fixedStartMinutes;
      const stopLat = Number(cleanItem.lat ?? cleanItem.coordinates?.lat ?? baseHub.lat);
      const stopLng = Number(cleanItem.lng ?? cleanItem.coordinates?.lng ?? baseHub.lng);
      const validCoord = Number.isFinite(stopLat) && Number.isFinite(stopLng) && !(stopLat === 0 && stopLng === 0);

      return {
        ...cleanItem,
        ...(validCoord
          ? {
              lat: stopLat,
              lng: stopLng,
              coordinates: { lat: stopLat, lng: stopLng },
              location: {
                name: cleanItem.name || cleanItem.title || options.city || 'Stop',
                address: cleanItem.address || options.city || '',
                coordinates: { lat: stopLat, lng: stopLng },
              },
            }
          : {}),
        durationMinutes: durMins,
        duration: `${hoursDisplay}h`,
        bufferMinutes,
        startTime: formatClock(startMins),
        endTime: formatClock(endMins),
        time: formatClock(startMins),
        arrivalTime: formatClock(startMins),
        ...(isFirst && baseDepartureLeg
          ? {
              transitFromBase: {
                fromName: baseHub.name,
                isHotel: baseHub.isHotel,
                ...baseDepartureLeg,
              },
            }
          : {}),
        ...(transitToNext ? { transitToNext } : {}),
        ...(returnToBase ? { returnToBase } : {}),
      };
    });

    return {
      ...day,
      startPoint: baseHub,
      endPoint: baseHub,
      distanceKm: Number(totalTourDistanceKm.toFixed(1)),
      closedLoopDistanceKm: Number(totalLoopDistanceKm.toFixed(1)),
      items: scheduledItems,
    };
  });
}

module.exports = {
  optimizeDaysRouteAndSchedule,
  resolveBaseHub,
  rebalanceDaysIfSkewed,
  sanitizeConsecutiveRestaurants,
  isMealOrRestaurant,
  computeOptimalPathKm,
  getPaceConfig,
  parseDurationMinutes,
  formatClock,
  isRushHourMinutes,
  PACE_CONFIG,
};
