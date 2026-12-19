const { PlannerInputSchema } = require('./schemas');
const { callGeminiJson } = require('./llm.client');
const { runScoutAgent } = require('./scout.agent');
const { runWeatherAgent } = require('./weather.agent');
const { runBudgetAgent } = require('./budget.agent');
const { runSynthesizerAgent } = require('./synthesizer.agent');
const { runCriticAgent } = require('./critic.agent');
const { optimizeDaysRouteAndSchedule, getPaceConfig } = require('./routeOptimizer.agent');
const PlacesService = require('../../services/places.service');
const cacheService = require('../../services/cache.service');

const MAX_CRITIC_ITERATIONS = 2;
const CACHE_TTL_SECONDS = 1800;

function createValidationError(zodError) {
  const err = new Error(
    zodError.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')
  );
  err.statusCode = 400;
  err.code = 'VALIDATION_ERROR';
  return err;
}

function buildCacheKey(input) {
  const cityKey = input.city.toLowerCase().replace(/\s+/g, '_');
  const paceKey = String(input.tripPace || 'BALANCED').toLowerCase();
  const vibesKey = [...(input.vibes || [])].sort().join(',').toLowerCase();
  const spotsKey = (input.selectedSpots || [])
    .map((s) => s.id)
    .sort()
    .join(',')
    .slice(0, 80);
  const anchorsKey = (input.anchorPoints || [])
    .map((a) => `${a.dayNumber}@${a.time}:${a.title}`)
    .sort()
    .join('|')
    .slice(0, 60);
  const stayKey = String(input.stayInfo?.name || 'center').toLowerCase().slice(0, 30);
  const startKey = String(input.startDate || '').slice(0, 10);
  const noteKey = String(input.preferencesNote || '').trim().toLowerCase().slice(0, 40);
  return `nomadix:multiagent:v2:${cityKey}:${input.daysCount}:${paceKey}:${input.budgetPerPerson}:${input.travelMode}:${startKey}:${stayKey}:${vibesKey}:${spotsKey}:${anchorsKey}:${noteKey}`;
}

function hydrateDaysFromDraft(draft, candidatePlaces) {
  const placeMap = new Map(candidatePlaces.map((p) => [p.id, p]));
  return (draft.days || []).map((day, dIdx) => ({
    dayNumber: day.dayNumber || dIdx + 1,
    dayIndex: day.dayNumber || dIdx + 1,
    title: day.theme || `Day ${day.dayNumber || dIdx + 1}`,
    items: (day.stops || [])
      .filter((s) => placeMap.has(s.placeId))
      .map((s) => {
        const real = placeMap.get(s.placeId);
        return {
          id: real.id,
          title: real.name,
          name: real.name,
          category: real.category,
          lat: real.lat,
          lng: real.lng,
          address: real.address || '',
          rating: real.rating,
          rankScore: real.rankScore || null,
          image: real.image || null,
          source: real.source || 'LOCAL_DB',
          timeSlot: s.timeSlot || real.bestTimeToVisit || 'MORNING',
          bestTimeToVisit: s.bestTimeToVisit || real.bestTimeToVisit || s.timeSlot || 'MORNING',
          bestTimeReason: s.bestTimeReason || real.bestTimeReason || '',
          openingHours: s.openingHours || real.openingHours || '',
          closedDays: Array.isArray(real.closedDays) ? real.closedDays : [],
          isOptional: Boolean(s.isOptional),
          duration: s.duration || real.suggestedDuration || '1.5h',
          durationMinutes: s.durationMinutes || real.recommendedDurationMinutes || 90,
          estimatedCost:
            typeof s.estimatedCost === 'number' ? s.estimatedCost : real.estimatedCost,
          notes: s.reason || real.bestTimeReason || '',
        };
      }),
  }));
}

function buildAlgorithmicFallback(state, trace) {
  const placesService = new PlacesService();
  const pace = getPaceConfig(state.input.tripPace || 'BALANCED');
  const maxStops = Math.min(state.candidatePlaces.length, state.input.daysCount * pace.targetStops);
  const chosen = state.candidatePlaces.slice(0, Math.max(1, maxStops));
  const clustered = placesService.clusterPlacesIntoDays(chosen, state.input.daysCount);
  const rawDays = clustered?.days;
  const clusteredDays = Array.isArray(rawDays)
    ? rawDays
    : rawDays && typeof rawDays === 'object'
    ? Object.keys(rawDays)
        .sort((a, b) => Number(a) - Number(b))
        .map((dayNum) => ({
          dayNumber: Number(dayNum),
          items: Array.isArray(rawDays[dayNum]) ? rawDays[dayNum] : [],
        }))
        .filter((d) => d.items.length > 0)
    : [];
  const slots = ['MORNING', 'LUNCH', 'AFTERNOON', 'SUNSET', 'DINNER', 'EVENING'];

  const days = clusteredDays.map((d, dIdx) => ({
    dayNumber: d.dayNumber || dIdx + 1,
    dayIndex: d.dayNumber || dIdx + 1,
    title: `Day ${d.dayNumber || dIdx + 1} • ${state.input.city} Route`,
    items: (d.items || []).map((item, sIdx) => ({
      id: item.id,
      title: item.name || item.title,
      name: item.name || item.title,
      category: item.category || 'Sights',
      lat: item.lat,
      lng: item.lng,
      address: item.address || '',
      rating: item.rating || 4.5,
      image: item.image || null,
      timeSlot: item.bestTimeToVisit || slots[sIdx % slots.length],
      bestTimeToVisit: item.bestTimeToVisit || slots[sIdx % slots.length],
      bestTimeReason: item.bestTimeReason || '',
      openingHours: item.openingHours || '',
      duration: item.suggestedDuration || '1.5h',
      durationMinutes: item.recommendedDurationMinutes || 90,
      estimatedCost: item.estimatedCost ?? 100000,
      notes: 'Geographically clustered into a balanced 1-way loop.',
    })),
  }));

  const optimizedFallbackDays = optimizeDaysRouteAndSchedule(days, {
    city: state.input.city,
    tripPace: state.input.tripPace || 'BALANCED',
    stayInfo: state.input.stayInfo,
    anchorPoints: state.input.anchorPoints || [],
    cityCenter: state.cityCenter || state.input.cityCoords || null,
  });

  const totalEstimatedCost = optimizedFallbackDays.reduce(
    (sum, day) => sum + day.items.reduce((s, it) => s + (Number(it.estimatedCost) || 0), 0),
    0
  );

  return {
    source: 'ALGORITHMIC_FALLBACK',
    tripTitle: `${state.input.city} ${state.input.daysCount}-Day Smart Route`,
    city: state.input.city,
    daysCount: state.input.daysCount,
    tripPace: state.input.tripPace || 'BALANCED',
    budgetPlan: state.budgetPlan,
    weatherForecast: state.weatherForecast,
    days: optimizedFallbackDays,
    tips: [
      'Stops are balanced across days and grouped into closed 1-way loops starting and ending at your base hub.',
    ],
    critique: {
      passed: true,
      issues: [],
      totalEstimatedCost,
    },
    trace,
  };
}

async function runMultiAgentPlanner(rawInput, options = {}) {
  const parsed = PlannerInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw createValidationError(parsed.error);
  }
  const input = parsed.data;
  const cacheKey = buildCacheKey(input);

  if (!options.bypassCache) {
    try {
      const cached = await cacheService.get(cacheKey);
      if (cached && Array.isArray(cached.days) && cached.days.length > 0) {
        return { ...cached, cached: true };
      }
    } catch (_) {}
  }

  const trace = [];
  const state = {
    input,
    candidatePlaces: [],
    weatherForecast: [],
    budgetPlan: null,
    critique: null,
  };

  // STAGE 1: Parallel Specialist Research (Scout + Weather + Budget)
  const scoutFn = options.scoutFn || ((s) => runScoutAgent(s));
  const weatherFn = options.weatherFn || ((s) => runWeatherAgent(s));
  const budgetFn = options.budgetFn || ((s) => runBudgetAgent(s));

  const [places, weather, budget] = await Promise.all([
    scoutFn(state),
    weatherFn(state),
    Promise.resolve(budgetFn(state)),
  ]);

  state.candidatePlaces = Array.isArray(places) ? places : [];
  state.weatherForecast = Array.isArray(weather) ? weather : [];
  state.budgetPlan = budget;

  trace.push({
    step: 'PARALLEL_RESEARCH',
    agents: ['ScoutAgent', 'WeatherAgent', 'BudgetAgent'],
    placesFound: state.candidatePlaces.length,
    weatherDays: state.weatherForecast.length,
    tripPace: input.tripPace,
    dailyBudgetCap: budget?.dailyActivityAndFoodCap || 0,
  });

  if (state.candidatePlaces.length === 0) {
    return buildAlgorithmicFallback(state, trace);
  }

  // STAGE 2: Synthesizer + Critic Reflection Loop (max 2 iterations)
  const llmClient = options.llmClient || callGeminiJson;
  let bestDraft = null;
  let bestCritique = null;

  try {
    for (let attempt = 1; attempt <= MAX_CRITIC_ITERATIONS; attempt += 1) {
      const draft = await runSynthesizerAgent(state, { llmClient });
      const critique = runCriticAgent(state, draft);
      state.critique = critique;

      if (!bestDraft || critique.passed || critique.issues.length < (bestCritique?.issues?.length ?? Infinity)) {
        bestDraft = draft;
        bestCritique = critique;
      }

      trace.push({
        step: `SYNTH_CRITIC_V${attempt}`,
        agents: ['SynthesizerAgent', 'CriticAgent'],
        passed: critique.passed,
        issues: critique.issues,
        totalEstimatedCost: critique.totalEstimatedCost,
      });

      if (critique.passed) break;
    }
  } catch (err) {
    trace.push({
      step: 'FALLBACK_HAC',
      reason: err.message || 'LLM unavailable',
    });
    return buildAlgorithmicFallback(state, trace);
  }

  // STAGE 3: Grounded Hydration + Closed-Loop Geo-Route & Clock Schedule Optimization
  const hydratedDays = hydrateDaysFromDraft(bestDraft, state.candidatePlaces);
  const nonEmptyStops = hydratedDays.reduce((acc, d) => acc + d.items.length, 0);
  if (nonEmptyStops === 0) {
    trace.push({ step: 'FALLBACK_HAC', reason: 'Zero valid grounded stops after hydration' });
    return buildAlgorithmicFallback(state, trace);
  }

  const optimizedDays = optimizeDaysRouteAndSchedule(hydratedDays, {
    city: input.city,
    tripPace: input.tripPace,
    stayInfo: input.stayInfo,
    anchorPoints: input.anchorPoints || [],
    cityCenter: state.cityCenter || input.cityCoords || null,
  });
  trace.push({
    step: 'ROUTE_CLOCK_OPTIMIZED',
    agents: ['RouteOptimizerAgent'],
    baseHub: optimizedDays[0]?.startPoint?.name || `${input.city} City Center`,
    totalDistanceKm: Number(
      optimizedDays.reduce((sum, d) => sum + (Number(d.distanceKm) || 0), 0).toFixed(1)
    ),
  });

  const result = {
    source: 'MULTI_AGENT_AI',
    tripTitle: bestDraft.tripTitle,
    city: input.city,
    daysCount: input.daysCount,
    tripPace: input.tripPace,
    budgetPlan: state.budgetPlan,
    weatherForecast: state.weatherForecast,
    days: optimizedDays,
    tips: bestDraft.tips || [],
    critique: bestCritique,
    trace,
    cached: false,
  };

  if (!options.bypassCache) {
    try {
      await cacheService.set(cacheKey, result, CACHE_TTL_SECONDS);
    } catch (_) {}
  }

  return result;
}

module.exports = {
  runMultiAgentPlanner,
  buildCacheKey,
};
