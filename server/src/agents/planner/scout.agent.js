const PlacesService = require('../../services/places.service');
const { runDiscoveryAgent } = require('./discovery.agent');

const INDOOR_CATEGORIES = new Set([
  'food',
  'drinks',
  'restaurant',
  'cafe',
  'coffee',
  'museum',
  'stay',
  'shopping',
  'mall',
  'spa',
  'culture',
]);

function inferIndoor(place) {
  if (typeof place.isIndoor === 'boolean') return place.isIndoor;
  const cat = String(place.category || '').toLowerCase();
  const name = String(place.name || '').toLowerCase();
  if (INDOOR_CATEGORIES.has(cat)) return true;
  if (
    /museum|bảo tàng|cafe|coffee|cà phê|nhà hàng|restaurant|quán|chợ|market|pagoda|temple|chùa|thánh thất|bửu tòa|nhà thờ|church|cathedral|gallery/.test(
      name
    )
  ) {
    return true;
  }
  return false;
}

function inferEstimatedCost(place) {
  if (typeof place.estimatedCost === 'number' && place.estimatedCost >= 0) {
    return place.estimatedCost;
  }
  const cat = String(place.category || '').toLowerCase();
  if (cat === 'food' || cat === 'restaurant') return 150000;
  if (cat === 'drinks' || cat === 'cafe') return 70000;
  if (cat === 'adventure') return 250000;
  if (cat === 'nature' || cat === 'beach') return 50000;
  return 100000;
}

function normalizeCandidate(p, idx, fallbackCity, mustInclude = false, cityCenter = null) {
  const durMins =
    typeof p.recommendedDurationMinutes === 'number' && p.recommendedDurationMinutes > 0
      ? Math.round(p.recommendedDurationMinutes)
      : typeof p.duration === 'number'
      ? Math.round(p.duration * 60)
      : 90;
  const durationVal =
    typeof p.duration === 'number'
      ? `${p.duration}h`
      : p.suggestedDuration || (typeof p.duration === 'string' ? p.duration : `${Number((durMins / 60).toFixed(1))}h`);
  const verifiedRecently = Boolean(
    p.lastVerifiedAt &&
      Date.now() - new Date(p.lastVerifiedAt).getTime() <= 90 * 24 * 60 * 60 * 1000
  );
  const baseRank =
    Number(p.rankScore) ||
    (mustInclude ? 10 : Number(((Number(p.rating) || 4.5) * 1.9).toFixed(1)));
  const boostedRank = verifiedRecently ? Number(Math.min(10, baseRank + 0.5).toFixed(1)) : baseRank;
  const rawLat = Number(p.lat ?? p.coordinates?.lat ?? p.location?.coordinates?.lat);
  const rawLng = Number(p.lng ?? p.coordinates?.lng ?? p.location?.coordinates?.lng);
  const hasRealCoords =
    Number.isFinite(rawLat) && Number.isFinite(rawLng) && !(rawLat === 0 && rawLng === 0);
  const fallbackLat = Number.isFinite(Number(cityCenter?.lat)) ? Number(cityCenter.lat) : 16.0678;
  const fallbackLng = Number.isFinite(Number(cityCenter?.lng)) ? Number(cityCenter.lng) : 108.2208;
  const resolvedLat = hasRealCoords ? rawLat : fallbackLat;
  const resolvedLng = hasRealCoords ? rawLng : fallbackLng;
  return {
    id: String(p.id || `place-${idx + 1}`),
    name: String(p.name || p.title || 'Travel Stop').trim(),
    city: p.city || fallbackCity,
    category: p.category || 'Sights',
    lat: resolvedLat,
    lng: resolvedLng,
    coordinates: { lat: resolvedLat, lng: resolvedLng },
    address: p.address || '',
    rating: Number(p.rating) || 4.5,
    rankScore: boostedRank,
    bestTimeToVisit: p.bestTimeToVisit || null,
    bestTimeReason: p.bestTimeReason || '',
    recommendedDurationMinutes: durMins,
    estimatedCost: inferEstimatedCost(p),
    isIndoor: inferIndoor(p),
    suggestedDuration: durationVal,
    image: p.image || (Array.isArray(p.verifiedPhotos) && p.verifiedPhotos[0]?.url) || null,
    lastVerifiedAt: p.lastVerifiedAt || null,
    verifiedRecently,
    source: p.source || (mustInclude ? 'USER_WIZARD' : 'LOCAL_DB'),
    mustInclude: Boolean(mustInclude || p.mustInclude),
  };
}

async function runScoutAgent(state, { placesService = null, discoveryFn = null } = {}) {
  const service = placesService || new PlacesService();
  const { city, daysCount = 2, selectedSpots = [], cityCoords = null } = state.input;

  let cityCenter =
    cityCoords && Number.isFinite(Number(cityCoords.lat)) && Number.isFinite(Number(cityCoords.lng))
      ? { lat: Number(cityCoords.lat), lng: Number(cityCoords.lng) }
      : null;
  if (!cityCenter && typeof service.geocodeCity === 'function') {
    try {
      const geo = await service.geocodeCity(city);
      if (geo && Number.isFinite(Number(geo.lat)) && Number.isFinite(Number(geo.lng))) {
        cityCenter = { lat: Number(geo.lat), lng: Number(geo.lng) };
      }
    } catch (_) {}
  }
  if (cityCenter) {
    state.cityCenter = cityCenter;
  }

  const collected = [];
  const seenKeys = new Set();

  const pushUnique = (list, mustInclude = false) => {
    for (const item of list || []) {
      if (!item) continue;
      const idKey = item.id ? String(item.id).toLowerCase().trim() : '';
      const nameKey = item.name ? String(item.name).toLowerCase().trim() : '';
      if (!idKey && !nameKey) continue;
      if ((idKey && seenKeys.has(`id:${idKey}`)) || (nameKey && seenKeys.has(`name:${nameKey}`))) {
        continue;
      }
      if (idKey) seenKeys.add(`id:${idKey}`);
      if (nameKey) seenKeys.add(`name:${nameKey}`);
      collected.push(normalizeCandidate(item, collected.length, city, mustInclude, cityCenter));
    }
  };

  // Priority 0: Spots explicitly selected by the user in Trip Wizard Step 4 (mustInclude = true)
  if (Array.isArray(selectedSpots) && selectedSpots.length > 0) {
    pushUnique(selectedSpots, true);
  }

  // Priority 1: Open-World AI Discovery & Ranking Agent (discovers top real places outside local DB)
  const shouldRunDiscovery =
    typeof discoveryFn === 'function' ||
    (Boolean(process.env.GEMINI_API_KEY) && process.env.NODE_ENV !== 'test');
  if (shouldRunDiscovery) {
    try {
      const fn = typeof discoveryFn === 'function' ? discoveryFn : (s) => runDiscoveryAgent(s);
      const aiDiscovered = await fn(state);
      pushUnique(aiDiscovered || [], false);
    } catch (_) {}
  }

  // Priority 2: Supplement with 3-Tier Local Curated Vietnam DB + External Places
  try {
    const tiered = await service.searchPlacesTiered({ city, category: 'all' });
    pushUnique(tiered?.places || []);
  } catch (_) {}

  const minNeeded = Math.max(8, daysCount * 4);
  if (collected.length < minNeeded) {
    try {
      const searched = await service.searchPlaces({ city, category: 'all' });
      pushUnique(searched || []);
    } catch (_) {}
  }

  return collected.slice(0, 28);
}

module.exports = {
  runScoutAgent,
  normalizeCandidate,
};
