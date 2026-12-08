const { calculateHaversineDistance } = require('../../utils/geo.util');
const {
  parseDurationMinutes,
  getPaceConfig,
  isMealOrRestaurant,
  computeOptimalPathKm,
} = require('./routeOptimizer.agent');

const MAX_LEG_DISTANCE_KM = 35;
const MAX_DAILY_DURATION_MINUTES = 660; // 11 hours max per day (BALANCED default)
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function getWeekdayForTripDay(startDateStr, dayNumber) {
  if (!startDateStr) return null;
  const m = String(startDateStr).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (Number.isNaN(dt.getTime())) return null;
  dt.setUTCDate(dt.getUTCDate() + Math.max(0, Number(dayNumber || 1) - 1));
  return WEEKDAYS[dt.getUTCDay()];
}

function runCriticAgent(state, draft) {
  const issues = [];
  const candidates = Array.isArray(state.candidatePlaces) ? state.candidatePlaces : [];
  const placeMap = new Map(candidates.map((p) => [p.id, p]));
  const hasIndoorOption = candidates.some((p) => p.isIndoor);
  const weatherByDay = new Map((state.weatherForecast || []).map((w) => [w.dayNumber, w]));
  const usedIds = new Set();
  const tripPace = String(state.input?.tripPace || 'BALANCED').toUpperCase();
  const pace = getPaceConfig(tripPace);
  const maxDailyDuration = pace.maxDailyMinutes || MAX_DAILY_DURATION_MINUTES;

  if (!draft || !Array.isArray(draft.days)) {
    return { passed: false, issues: ['Draft itinerary is missing days array.'], totalEstimatedCost: 0 };
  }

  if (draft.days.length !== state.input.daysCount) {
    issues.push(`Expected ${state.input.daysCount} day(s), got ${draft.days.length}.`);
  }

  let totalCost = 0;
  const dayStopCounts = [];

  for (const day of draft.days) {
    const weather = weatherByDay.get(day.dayNumber);
    const weekday = getWeekdayForTripDay(state.input?.startDate, day.dayNumber);
    const stops = Array.isArray(day.stops) ? day.stops : [];
    dayStopCounts.push({ dayNumber: day.dayNumber, count: stops.length });

    let prevPlace = null;
    let prevWasMeal = false;
    let dayDurationMinutes = 0;
    let dayMealCount = 0;
    let dayActualRouteKm = 0;
    const validDayPoints = [];

    // Rule 8a: Pace maximum stops cap per day
    if (stops.length > pace.maxStops) {
      issues.push(
        `Day ${day.dayNumber}: Has ${stops.length} stops, exceeding ${tripPace} pace max (${pace.maxStops} stops/day). Move excess stops to another day.`
      );
    }

    // Rule 8b: Prevent lonely 1-stop days when a real multi-option candidate pool exists
    const effectiveMinStops = tripPace === 'PACKED' ? 3 : 2;
    const hasEnoughForMin = candidates.length >= (state.input.daysCount || 1) * effectiveMinStops + 2;
    if (hasEnoughForMin && stops.length < effectiveMinStops) {
      issues.push(
        `Day ${day.dayNumber}: Only ${stops.length} stop(s), below ${tripPace} minimum (${effectiveMinStops} stops/day). Rebalance stops across days.`
      );
    }

    for (const stop of stops) {
      const realPlace = placeMap.get(stop.placeId);

      // Rule 1: Zero hallucinated places
      if (!realPlace) {
        issues.push(
          `Day ${day.dayNumber}: Hallucinated placeId "${stop.placeId}" is not in CANDIDATE_PLACES.`
        );
        continue;
      }

      // Rule 2: Zero duplicate stops
      if (usedIds.has(stop.placeId)) {
        issues.push(`Day ${day.dayNumber}: Duplicate placeId "${stop.placeId}" (${realPlace.name}).`);
      }
      usedIds.add(stop.placeId);

      totalCost +=
        typeof stop.estimatedCost === 'number'
          ? stop.estimatedCost
          : Number(realPlace.estimatedCost || 0);

      dayDurationMinutes += parseDurationMinutes({
        durationMinutes: stop.durationMinutes,
        duration: stop.duration,
        recommendedDurationMinutes: realPlace.recommendedDurationMinutes,
      });

      const hasCoords =
        typeof realPlace.lat === 'number' &&
        typeof realPlace.lng === 'number' &&
        Number.isFinite(realPlace.lat) &&
        Number.isFinite(realPlace.lng) &&
        !(realPlace.lat === 0 && realPlace.lng === 0);

      if (hasCoords) {
        validDayPoints.push({ lat: realPlace.lat, lng: realPlace.lng, name: realPlace.name });
      }

      // Rule 3: Geographic proximity guard (<= 35km between consecutive stops)
      if (
        prevPlace &&
        typeof prevPlace.lat === 'number' &&
        typeof prevPlace.lng === 'number' &&
        hasCoords
      ) {
        const km = calculateHaversineDistance(
          { lat: prevPlace.lat, lng: prevPlace.lng },
          { lat: realPlace.lat, lng: realPlace.lng }
        );
        dayActualRouteKm += km;
        if (km > MAX_LEG_DISTANCE_KM) {
          issues.push(
            `Day ${day.dayNumber}: "${prevPlace.name}" to "${realPlace.name}" is ${km.toFixed(
              1
            )}km apart (max ${MAX_LEG_DISTANCE_KM}km).`
          );
        }
      }

      // Rule 10: No consecutive restaurants/meals & meal-slot discipline
      const currentIsMeal = isMealOrRestaurant(realPlace);
      if (currentIsMeal) {
        dayMealCount += 1;
        if (prevWasMeal && prevPlace) {
          issues.push(
            `Day ${day.dayNumber}: Consecutive restaurant/dining stops ("${prevPlace.name}" -> "${realPlace.name}") are not allowed. Separate meals with sightseeing/culture/nature stops.`
          );
        }
        const slotUpper = String(stop.timeSlot || '').toUpperCase();
        if (slotUpper === 'AFTERNOON') {
          issues.push(
            `Day ${day.dayNumber}: Sit-down restaurant "${realPlace.name}" should be scheduled in LUNCH or DINNER, not AFTERNOON.`
          );
        }
      }
      prevWasMeal = currentIsMeal;
      prevPlace = realPlace;

      // Rule 4: Weather safety guard on rainy days
      if (weather?.isRainy && !realPlace.isIndoor && hasIndoorOption) {
        issues.push(
          `Day ${day.dayNumber} is rainy (${weather.condition}): replace outdoor stop "${realPlace.name}" with an indoor option.`
        );
      }

      // Rule 5: Best time-slot alignment guard (prevent night/evening attractions in MORNING)
      const bestSlot = String(realPlace.bestTimeToVisit || '').toUpperCase();
      const chosenSlot = String(stop.timeSlot || '').toUpperCase();
      if (bestSlot === 'EVENING' && chosenSlot === 'MORNING') {
        issues.push(
          `Day ${day.dayNumber}: "${realPlace.name}" is best visited in EVENING, move out of MORNING time slot.`
        );
      }

      // Rule 9: Closed-day guard based on trip startDate weekday
      const closedList =
        Array.isArray(stop.closedDays) && stop.closedDays.length > 0
          ? stop.closedDays
          : Array.isArray(realPlace.closedDays)
          ? realPlace.closedDays
          : [];
      if (
        weekday &&
        closedList.some((cd) => String(cd || '').trim().toLowerCase() === weekday.toLowerCase())
      ) {
        issues.push(
          `Day ${day.dayNumber} (${weekday}): "${realPlace.name}" is closed on ${weekday}. Move to another day or replace it.`
        );
      }
    }

    if (dayMealCount > 2) {
      issues.push(
        `Day ${day.dayNumber}: Too many sit-down restaurant/dining stops (${dayMealCount} > max 2: 1 LUNCH + 1 DINNER). Replace extra restaurants with attractions.`
      );
    }

    // Rule 11: Cross-band Anti-Zig-Zag / Backtracking guard
    if (validDayPoints.length >= 4 && dayActualRouteKm > 0) {
      const optimalKm = computeOptimalPathKm(validDayPoints);
      if (optimalKm > 0 && dayActualRouteKm > optimalKm * 1.25 && dayActualRouteKm - optimalKm >= 1.0) {
        issues.push(
          `Day ${day.dayNumber}: Route zig-zag / backtracking detected (${dayActualRouteKm.toFixed(
            1
          )}km vs optimal 1-way sweep ${optimalKm.toFixed(
            1
          )}km). Reorder stops along a single geographic direction.`
        );
      }
    }

    // Rule 6: Realistic daily pacing guard (<= pace maxDailyMinutes)
    if (dayDurationMinutes > maxDailyDuration) {
      issues.push(
        `Day ${day.dayNumber}: Schedule is overpacked (${dayDurationMinutes} minutes > max ${maxDailyDuration} minutes). Reduce stops or duration.`
      );
    }
  }

  // Rule 8c: Cross-day balance guard (never allow 7 vs 1 skew!)
  if (dayStopCounts.length > 1) {
    const counts = dayStopCounts.map((d) => d.count);
    const maxCount = Math.max(...counts);
    const minCount = Math.min(...counts);
    if (maxCount - minCount > 2) {
      issues.push(
        `Severe day imbalance detected (max ${maxCount} stops vs min ${minCount} stops). Distribute stops evenly across all ${dayStopCounts.length} days (difference <= 2).`
      );
    }
  }

  // Rule 7: Budget guard (<= 110% of totalBudget when budget > 0)
  const budgetCap = Number(state.budgetPlan?.totalBudget || 0);
  if (budgetCap > 0 && totalCost > budgetCap * 1.1) {
    issues.push(
      `Total estimated cost ${totalCost} exceeds budget ${budgetCap} (max allowed ${Math.round(
        budgetCap * 1.1
      )}).`
    );
  }

  return {
    passed: issues.length === 0,
    issues,
    totalEstimatedCost: totalCost,
  };
}

module.exports = {
  runCriticAgent,
  getWeekdayForTripDay,
  isMealOrRestaurant,
  MAX_LEG_DISTANCE_KM,
  MAX_DAILY_DURATION_MINUTES,
};
