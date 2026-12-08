const { callGeminiJson } = require('./llm.client');

function slugify(str) {
  return String(str || 'spot')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);
}

async function geocodeWithMapbox(placeName, city) {
  const token = process.env.MAPBOX_ACCESS_TOKEN;
  if (!token || !placeName) return null;
  try {
    const q = encodeURIComponent(`${placeName}, ${city}`);
    const url = `https://api.mapbox.com/geocoding/v5/mapbox.places/${q}.json?limit=1&access_token=${encodeURIComponent(
      token
    )}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) return null;
      const data = await res.json();
      const feat = data?.features?.[0];
      if (Array.isArray(feat?.center) && feat.center.length === 2) {
        return {
          lng: Number(feat.center[0]),
          lat: Number(feat.center[1]),
          address: feat.place_name || '',
        };
      }
    } finally {
      clearTimeout(timer);
    }
  } catch (_) {}
  return null;
}

const VALID_BEST_TIMES = new Set(['MORNING', 'LUNCH', 'AFTERNOON', 'SUNSET', 'DINNER', 'EVENING']);

function normalizeBestTime(raw) {
  const upper = String(raw || 'MORNING').trim().toUpperCase();
  if (VALID_BEST_TIMES.has(upper)) return upper;
  if (/NIGHT|LATE|FIRE|BAR|MARKET/.test(upper)) return 'EVENING';
  if (/SUNSET|GOLDEN/.test(upper)) return 'SUNSET';
  if (/LUNCH|NOON|MIDDAY/.test(upper)) return 'LUNCH';
  if (/DINNER/.test(upper)) return 'DINNER';
  if (/AFTERNOON/.test(upper)) return 'AFTERNOON';
  return 'MORNING';
}

async function runDiscoveryAgent(state, { llmClient = callGeminiJson, geocodeFn = geocodeWithMapbox } = {}) {
  const {
    city,
    daysCount = 3,
    tripPace = 'BALANCED',
    vibes = ['Sights', 'Food'],
    preferencesNote = '',
  } = state.input;
  const targetCount = Math.min(20, Math.max(12, daysCount * 5));

  const systemPrompt = [
    'You are Nomadix Open-World Travel Discovery & Ranking Agent.',
    `Search and discover the top ${targetCount} REAL, famous, and authentic places for tourists visiting ${city}.`,
    'Include a geographically diverse mix across distinct zones/corridors of the city: iconic landmarks, beaches/mountains/morning local markets, indoor museums & cafes ideal for hot midday (11:00-14:00) or rainy days (at least 4 indoor places), golden-hour sunset viewpoints/riversides/bridges (16:30-18:00), authentic local restaurants, and evening walking streets/night markets.',
    'For EVERY place, provide accurate real-world GPS coordinates (lat, lng), realistic recommendedDurationMinutes (30-45 for quick photo stops, 60 for meals/cafes, 90-120 for museums/landmarks, 180-240 for major mountain/theme parks), bestTimeToVisit ("MORNING"|"LUNCH"|"AFTERNOON"|"SUNSET"|"DINNER"|"EVENING"), bestTimeReason (why that golden hour is best), openingHours (e.g. "07:00-17:30" or "08:00-11:30, 13:30-17:00"), closedDays (array of English weekday names if closed, e.g. ["Monday"], or [] if open daily), rankScore (1.0-10.0), estimatedCost in VND, and isIndoor boolean.',
    'Return ONLY a valid JSON object: { "places": [{ "name": string, "category": "Sights"|"Food"|"Nature"|"Adventure"|"Drinks"|"Culture", "address": string, "lat": number, "lng": number, "rating": number, "rankScore": number, "bestTimeToVisit": "MORNING"|"LUNCH"|"AFTERNOON"|"SUNSET"|"DINNER"|"EVENING", "bestTimeReason": string, "openingHours": string, "closedDays": string[], "recommendedDurationMinutes": number, "estimatedCost": number, "isIndoor": boolean }] }.',
  ].join('\n');

  const userPrompt = JSON.stringify({
    city,
    daysCount,
    tripPace,
    vibes,
    preferencesNote,
    alreadySelectedByUser: (state.input.selectedSpots || []).map((s) => s.name),
  });

  const raw = await llmClient({
    systemPrompt,
    userPrompt,
    enableSearchGrounding: true,
    timeoutMs: 28000,
  });

  const list = Array.isArray(raw?.places) ? raw.places : Array.isArray(raw) ? raw : [];
  const normalized = [];

  for (let idx = 0; idx < list.length; idx += 1) {
    const item = list[idx];
    if (!item || !item.name) continue;

    let lat = Number(item.lat);
    let lng = Number(item.lng);
    let address = String(item.address || `${city}`).trim();

    if ((!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) && geocodeFn) {
      const geo = await geocodeFn(item.name, city);
      if (geo) {
        lat = geo.lat;
        lng = geo.lng;
        if (!address || address === city) address = geo.address || address;
      }
    }

    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

    const durMins = Math.min(360, Math.max(30, Math.round(Number(item.recommendedDurationMinutes) || 90)));
    const rankScore = Number(Math.min(10, Math.max(1, Number(item.rankScore) || Number(item.rating) * 2 || 8.5)).toFixed(1));
    const closedDays = Array.isArray(item.closedDays)
      ? item.closedDays.map((d) => String(d || '').trim()).filter(Boolean)
      : [];

    normalized.push({
      id: `ai-disc-${slugify(item.name)}-${idx + 1}`,
      name: String(item.name).trim(),
      city,
      category: item.category || 'Sights',
      address,
      lat,
      lng,
      rating: Number(item.rating) || 4.6,
      rankScore,
      bestTimeToVisit: normalizeBestTime(item.bestTimeToVisit),
      bestTimeReason: String(item.bestTimeReason || '').trim(),
      openingHours: String(item.openingHours || '08:00-21:00').trim(),
      closedDays,
      recommendedDurationMinutes: durMins,
      suggestedDuration: `${Number((durMins / 60).toFixed(1))}h`,
      estimatedCost: Math.max(0, Number(item.estimatedCost) || 100000),
      isIndoor: Boolean(item.isIndoor),
      source: 'AI_DISCOVERY',
    });
  }

  // Rank descending by rankScore, then rating
  normalized.sort((a, b) => {
    if (b.rankScore !== a.rankScore) return b.rankScore - a.rankScore;
    return (b.rating || 0) - (a.rating || 0);
  });

  return normalized;
}

module.exports = {
  runDiscoveryAgent,
  geocodeWithMapbox,
  normalizeBestTime,
};
