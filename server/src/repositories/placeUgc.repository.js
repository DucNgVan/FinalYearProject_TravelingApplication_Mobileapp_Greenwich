const crypto = require('crypto');
const { CURATED_VIETNAM_PLACES } = require('../data/curatedVietnamPlaces');

function normalizeText(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .trim();
}

function matchesCity(place, targetCity) {
  if (!targetCity || normalizeText(targetCity) === 'all') return true;
  const target = normalizeText(targetCity);
  const placeCity = normalizeText(place.city);
  if (placeCity.includes(target) || target.includes(placeCity)) return true;
  if (Array.isArray(place.cityAliases)) {
    return place.cityAliases.some((a) => {
      const na = normalizeText(a);
      return na.includes(target) || target.includes(na);
    });
  }
  return false;
}

function matchesCategory(place, category) {
  if (!category || normalizeText(category) === 'all') return true;
  const target = normalizeText(category);
  const pCat = normalizeText(place.category);
  return pCat === target || pCat.includes(target) || target.includes(pCat);
}

function matchesQuery(place, query) {
  if (!query || !String(query).trim()) return true;
  const q = normalizeText(query);
  const haystack = normalizeText(
    [
      place.name,
      place.address,
      place.city,
      place.category,
      ...(Array.isArray(place.signatureDishes) ? place.signatureDishes : []),
    ].join(' ')
  );
  return haystack.includes(q);
}

class PlaceUgcRepository {
  constructor() {
    this.ugcPlaces = [];
    this.cachedExternalPlaces = [];
  }

  searchCurated({ city = '', category = 'all', query = '' } = {}) {
    return CURATED_VIETNAM_PLACES.filter(
      (p) => matchesCity(p, city) && matchesCategory(p, category) && matchesQuery(p, query)
    ).sort((a, b) => (b.checkInCount || 0) - (a.checkInCount || 0));
  }

  searchUgc({ city = '', category = 'all', query = '' } = {}) {
    return this.ugcPlaces
      .filter(
        (p) => matchesCity(p, city) && matchesCategory(p, category) && matchesQuery(p, query)
      )
      .sort((a, b) => (b.checkInCount || 0) - (a.checkInCount || 0));
  }

  searchCachedExternal({ city = '', category = 'all', query = '' } = {}) {
    return this.cachedExternalPlaces.filter(
      (p) => matchesCity(p, city) && matchesCategory(p, category) && matchesQuery(p, query)
    );
  }

  createUgcPlace(payload) {
    const validCategories = ['Sights', 'Drinks', 'Restaurant'];
    const rawCat = String(payload.category || 'Sights').trim();
    const category =
      validCategories.find((c) => c.toLowerCase() === rawCat.toLowerCase()) || rawCat || 'Sights';

    const place = {
      id: payload.id || `ugc-${crypto.randomBytes(6).toString('hex')}`,
      name: String(payload.name || '').trim(),
      city: String(payload.city || 'Da Nang').trim(),
      category,
      address: String(payload.address || '').trim(),
      lat: Number(payload.lat),
      lng: Number(payload.lng),
      rating: Number(payload.rating) || 4.8,
      openingHours: payload.openingHours || 'Community verified',
      signatureDishes: Array.isArray(payload.signatureDishes) ? payload.signatureDishes : [],
      authorName: payload.authorName || 'Nomadix Explorer',
      checkInCount: 1,
      source: 'COMMUNITY_UGC',
      createdAt: new Date().toISOString(),
    };
    this.ugcPlaces.unshift(place);
    return place;
  }

  incrementCheckIn(placeId) {
    const ugc = this.ugcPlaces.find((p) => p.id === placeId);
    if (ugc) {
      ugc.checkInCount = (ugc.checkInCount || 0) + 1;
      return ugc;
    }
    const curated = CURATED_VIETNAM_PLACES.find((p) => p.id === placeId);
    if (curated) {
      curated.checkInCount = (curated.checkInCount || 0) + 1;
      return curated;
    }
    const cached = this.cachedExternalPlaces.find((p) => p.id === placeId);
    if (cached) {
      cached.checkInCount = (cached.checkInCount || 0) + 1;
      return cached;
    }
    return null;
  }

  cacheExternalPlace(payload) {
    const existing = this.cachedExternalPlaces.find(
      (p) =>
        (payload.id && p.id === payload.id) ||
        normalizeText(p.name) === normalizeText(payload.name)
    );
    if (existing) return existing;

    const place = {
      id: payload.id || `ext-${crypto.randomBytes(6).toString('hex')}`,
      name: String(payload.name || '').trim(),
      city: String(payload.city || '').trim(),
      category: payload.category || 'Sights',
      address: String(payload.address || '').trim(),
      lat: Number(payload.lat) || 0,
      lng: Number(payload.lng) || 0,
      rating: Number(payload.rating) || 4.6,
      openingHours: payload.openingHours || '',
      signatureDishes: Array.isArray(payload.signatureDishes) ? payload.signatureDishes : [],
      checkInCount: 1,
      source: 'ON_DEMAND_CACHED',
      cachedAt: new Date().toISOString(),
    };
    this.cachedExternalPlaces.unshift(place);
    return place;
  }
}

module.exports = new PlaceUgcRepository();
