const { callGeminiJson } = require('./llm.client');
const { PlannerOutputSchema } = require('./schemas');
const { getPaceConfig, resolveBaseHub } = require('./routeOptimizer.agent');
const { getWeekdayForTripDay } = require('./critic.agent');

const PACE_GUIDELINES = {
  RELAXED:
    'RELAXED (Nghỉ dưỡng / Gia đình): 2-3 main activities/day (max 4 stops/day total). 1 light morning attraction + long midday rest at hotel (12:30-14:30) + relaxing afternoon beach/pool/cafe + evening seafood/stroll.',
  BALANCED:
    'BALANCED (Khám phá cân bằng — Recommended): 3-4 main activities/day (max 5 stops/day total). Apply 2 Must-Go + 1-2 Optional formula: 1 signature morning stop, 1-2 nearby afternoon stops, and 1 evening highlight. Always leave 15-30m rest buffers between stops.',
  PACKED:
    'PACKED (Cường độ cao / Săn ảnh): 5-6 stops/day closely grouped along the SAME corridor/axis; quick 30-45 min photo/sightseeing stops with minimal transit between legs.',
};

async function runSynthesizerAgent(state, { llmClient = callGeminiJson } = {}) {
  const { input, candidatePlaces, weatherForecast, budgetPlan, critique } = state;
  const tripPace = String(input.tripPace || 'BALANCED').toUpperCase();
  const pace = getPaceConfig(tripPace);
  const baseHub = resolveBaseHub(input.stayInfo, input.city, []);

  const dayCalendar = Array.from({ length: input.daysCount }, (_, idx) => ({
    dayNumber: idx + 1,
    weekday: getWeekdayForTripDay(input.startDate, idx + 1) || `Day ${idx + 1}`,
  }));

  const systemPrompt = [
    'You are Nomadix Senior Travel Itinerary Synthesizer Agent.',
    'You MUST obey ALL strict travel engineering rules below:',
    '1. ONLY choose "placeId" values that appear verbatim in CANDIDATE_PLACES. NEVER invent or alter any placeId.',
    '2. Prioritize ALL candidates marked mustInclude=true (chosen by traveler in Trip Wizard) and highest rankScore gems.',
    '3. Do NOT repeat the same placeId across multiple days.',
    `4. STRICT PACE & EVEN DAY DISTRIBUTION (${tripPace}): ${PACE_GUIDELINES[tripPace] || PACE_GUIDELINES.BALANCED}`,
    `   CRITICAL BALANCE RULE: Distribute stops EVENLY across ALL ${input.daysCount} day(s) (${pace.minStops}-${pace.maxStops} stops/day, NEVER overload Day 1 with 6-7 stops while leaving Day 2 with 1 stop; max difference between any two days MUST be <= 2).`,
    `5. CLOSED-LOOP GEO-CLUSTERING (1-WAY ROUTE): EVERY day MUST start from AND return to BASE_HUB ("${baseHub.name}", lat=${baseHub.lat}, lng=${baseHub.lng}). Group stops in the SAME geographic zone/corridor on the SAME day and order them in a smooth 1-way sweep or closed loop with ZERO backtracking.`,
    '6. GOLDEN HOUR (BEST TIME TO VISIT): Beaches, mountains & local morning markets -> MORNING; indoor museums, cafes & air-conditioned venues -> hot midday/AFTERNOON (11:00-14:00); scenic viewpoints, riversides & bridges -> SUNSET (16:30-18:00); night markets & walking streets -> EVENING.',
    '   STRICT DINING DISCIPLINE: NEVER schedule 2 restaurants/dining/food places back-to-back (e.g. NEVER 12:00 Restaurant -> 14:00 Restaurant). Sit-down restaurants belong ONLY in LUNCH or DINNER (max 2 sit-down meals per day: 1 LUNCH + 1 DINNER), ALWAYS separated by sightseeing/culture/nature stops.',
    '7. ANCHOR POINTS FIRST (Tip 1): If ANCHOR_POINTS are provided (e.g. hotel check-in 14:00, show 19:30, flight 16:00), treat them as fixed immovable time anchors and arrange nearby stops cleanly around them.',
    '8. OPENING HOURS & CLOSED DAYS CHECK (Tip 2): Check real opening hours and closedDays of every venue against DAY_CALENDAR weekdays (e.g. do NOT schedule a museum closed on Monday onto a Monday, and avoid midday breaks 11:30-13:30).',
    '9. WEATHER & BUDGET: On days where weather.isRainy is true, strongly prefer isIndoor=true places. Keep total estimatedCost <= budgetPlan.totalBudget.',
    '10. SELF-CORRECTION AUDIT (Tip 3): BEFORE outputting JSON, mentally audit every single day: (a) Is every day balanced within pace limits? (b) Is total duration realistic with 15-30m buffers? (c) Is any leg backtracking or hitting a closed day? Fix any issue before responding.',
    '11. Return ONLY a JSON object with exact shape: { "tripTitle": string, "days": [{ "dayNumber": number, "theme": string, "stops": [{ "placeId": string, "timeSlot": "MORNING"|"LUNCH"|"AFTERNOON"|"SUNSET"|"DINNER"|"EVENING", "duration": string, "durationMinutes": number, "bestTimeToVisit": string, "bestTimeReason": string, "openingHours": string, "isOptional": boolean, "estimatedCost": number, "reason": string }] }], "tips": string[] }.',
  ].join('\n');

  const compactCandidates = candidatePlaces.map((p) => ({
    id: p.id,
    name: p.name,
    category: p.category,
    lat: Number(p.lat.toFixed(4)),
    lng: Number(p.lng.toFixed(4)),
    rating: p.rating,
    rankScore: p.rankScore,
    bestTimeToVisit: p.bestTimeToVisit || undefined,
    bestTimeReason: p.bestTimeReason || undefined,
    openingHours: p.openingHours || undefined,
    closedDays: Array.isArray(p.closedDays) && p.closedDays.length > 0 ? p.closedDays : undefined,
    recommendedDurationMinutes: p.recommendedDurationMinutes || 90,
    estimatedCost: p.estimatedCost,
    isIndoor: p.isIndoor,
    mustInclude: Boolean(p.mustInclude),
  }));

  const userPrompt = JSON.stringify({
    request: {
      city: input.city,
      daysCount: input.daysCount,
      tripPace,
      travelMode: input.travelMode,
      travelersCount: input.travelersCount || 1,
      vibes: input.vibes,
      stayInfo: input.stayInfo || null,
      startDate: input.startDate || null,
      preferencesNote: input.preferencesNote || '',
    },
    BASE_HUB: baseHub,
    DAY_CALENDAR: dayCalendar,
    ANCHOR_POINTS: input.anchorPoints || [],
    budgetPlan,
    weatherForecast,
    CANDIDATE_PLACES: compactCandidates,
    CRITIC_FEEDBACK_TO_FIX: critique?.issues || [],
  });

  const rawJson = await llmClient({ systemPrompt, userPrompt });
  return PlannerOutputSchema.parse(rawJson);
}

module.exports = {
  runSynthesizerAgent,
  PACE_GUIDELINES,
};
