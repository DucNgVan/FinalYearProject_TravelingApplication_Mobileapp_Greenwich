const crypto = require('crypto');
const mongoose = require('mongoose');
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

function logMongoWarn(op, err) {
  if (process.env.NODE_ENV !== 'test') {
    console.warn(`[PlaceUgcRepository] MongoDB ${op} failed, using memory fallback:`, err.message);
  }
}

class PlaceUgcRepository {
  constructor() {
    this.ugcModel = null;
    this.ugcPlaces = [];
    this.cachedExternalPlaces = [];
  }

  setModels(ugcPlaceModel) {
    this.ugcModel = ugcPlaceModel || null;
  }

  isMongoReady() {
    return Boolean(this.ugcModel && mongoose.connection && mongoose.connection.readyState === 1);
  }

  searchCurated({ city = '', category = 'all', query = '' } = {}) {
    return CURATED_VIETNAM_PLACES.filter(
      (p) => matchesCity(p, city) && matchesCategory(p, category) && matchesQuery(p, query)
    ).sort((a, b) => (b.checkInCount || 0) - (a.checkInCount || 0));
  }

  async searchUgc({ city = '', category = 'all', query = '' } = {}) {
    if (this.isMongoReady()) {
      try {
        const docs = await this.ugcModel
          .find({ source: 'COMMUNITY_UGC' })
          .sort({ checkInCount: -1 })
          .lean();
        return docs.filter(
          (p) => matchesCity(p, city) && matchesCategory(p, category) && matchesQuery(p, query)
        );
      } catch (err) {
        logMongoWarn('searchUgc', err);
      }
    }
    return this.ugcPlaces
      .filter(
        (p) => matchesCity(p, city) && matchesCategory(p, category) && matchesQuery(p, query)
      )
      .sort((a, b) => (b.checkInCount || 0) - (a.checkInCount || 0));
  }

  async searchCachedExternal({ city = '', category = 'all', query = '' } = {}) {
    if (this.isMongoReady()) {
      try {
        const docs = await this.ugcModel
          .find({ source: 'ON_DEMAND_CACHED' })
          .sort({ checkInCount: -1 })
          .lean();
        return docs.filter(
          (p) => matchesCity(p, city) && matchesCategory(p, category) && matchesQuery(p, query)
        );
      } catch (err) {
        logMongoWarn('searchCachedExternal', err);
      }
    }
    return this.cachedExternalPlaces.filter(
      (p) => matchesCity(p, city) && matchesCategory(p, category) && matchesQuery(p, query)
    );
  }

  async createUgcPlace(payload) {
    const validCategories = ['Sights', 'Drinks', 'Restaurant'];
    const rawCat = String(payload.category || 'Sights').trim();
    const category =
      validCategories.find((c) => c.toLowerCase() === rawCat.toLowerCase()) || rawCat || 'Sights';

    const lat = Number(payload.lat) || 16.0678;
    const lng = Number(payload.lng) || 108.2208;
    const place = {
      id: payload.id || `ugc-${crypto.randomBytes(6).toString('hex')}`,
      name: String(payload.name || '').trim(),
      city: String(payload.city || 'Da Nang').trim(),
      category,
      address: String(payload.address || '').trim(),
      lat,
      lng,
      geoLocation: { type: 'Point', coordinates: [lng, lat] },
      rating: Number(payload.rating) || 4.8,
      openingHours: payload.openingHours || 'Community verified',
      signatureDishes: Array.isArray(payload.signatureDishes) ? payload.signatureDishes : [],
      authorName: payload.authorName || 'Anonymous Verified Traveler',
      checkInCount: 1,
      lastVerifiedAt: payload.lastVerifiedAt || null,
      verifiedPhotoCount: Array.isArray(payload.verifiedPhotos) ? payload.verifiedPhotos.length : 0,
      verifiedPhotos: Array.isArray(payload.verifiedPhotos) ? payload.verifiedPhotos : [],
      source: 'COMMUNITY_UGC',
      createdAt: new Date().toISOString(),
    };

    if (this.isMongoReady()) {
      try {
        const created = await this.ugcModel.create(place);
        return created.toObject();
      } catch (err) {
        logMongoWarn('createUgcPlace', err);
      }
    }

    this.ugcPlaces.unshift(place);
    return place;
  }

  /**
   * Opt-In Anonymous POI Grounding: records an anonymized live photo + GPS + timestamp
   * to confirm the venue is currently active for map users & Multi-Agent AI.
   */
  async recordAnonymousVerifiedPoi({ name, city, category, address, lat, lng, photoUrl, verifiedAt }) {
    const cleanName = String(name || '').trim();
    if (!cleanName) return null;
    const stamp = verifiedAt || new Date().toISOString();
    const photoEntry = photoUrl ? { url: photoUrl, verifiedAt: stamp } : null;

    if (this.isMongoReady()) {
      try {
        const existing = await this.ugcModel.findOne({
          name: { $regex: new RegExp(`^${cleanName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') },
        });
        if (existing) {
          existing.lastVerifiedAt = stamp;
          existing.checkInCount = (existing.checkInCount || 0) + 1;
          if (photoEntry) {
            existing.verifiedPhotos = [photoEntry, ...(existing.verifiedPhotos || [])].slice(0, 12);
            existing.verifiedPhotoCount = existing.verifiedPhotos.length;
          }
          await existing.save();
          return existing.toObject();
        }
      } catch (err) {
        logMongoWarn('recordAnonymousVerifiedPoi', err);
      }
    }

    const memExisting = this.ugcPlaces.find(
      (p) => String(p.name || '').toLowerCase() === cleanName.toLowerCase()
    );
    if (memExisting) {
      memExisting.lastVerifiedAt = stamp;
      memExisting.checkInCount = (memExisting.checkInCount || 0) + 1;
      if (photoEntry) {
        memExisting.verifiedPhotos = [photoEntry, ...(memExisting.verifiedPhotos || [])].slice(0, 12);
        memExisting.verifiedPhotoCount = memExisting.verifiedPhotos.length;
      }
      return memExisting;
    }

    return this.createUgcPlace({
      name: cleanName,
      city: city || 'Da Nang',
      category: category || 'Sights',
      address: address || city || '',
      lat,
      lng,
      authorName: 'Anonymous Verified Traveler',
      lastVerifiedAt: stamp,
      verifiedPhotos: photoEntry ? [photoEntry] : [],
    });
  }

  async revokeAnonymousPhoto(photoUrl) {
    if (!photoUrl) return;
    if (this.isMongoReady()) {
      try {
        await this.ugcModel.updateMany(
          { 'verifiedPhotos.url': photoUrl },
          { $pull: { verifiedPhotos: { url: photoUrl } } }
        );
      } catch (_) {}
    }
    for (const p of this.ugcPlaces) {
      if (Array.isArray(p.verifiedPhotos)) {
        p.verifiedPhotos = p.verifiedPhotos.filter((vp) => vp.url !== photoUrl);
        p.verifiedPhotoCount = p.verifiedPhotos.length;
      }
    }
  }

  async incrementCheckIn(placeId) {
    if (this.isMongoReady()) {
      try {
        const updated = await this.ugcModel
          .findOneAndUpdate({ id: placeId }, { $inc: { checkInCount: 1 } }, { new: true })
          .lean();
        if (updated) return updated;
      } catch (err) {
        logMongoWarn('incrementCheckIn', err);
      }
    }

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

  async cacheExternalPlace(payload) {
    const lat = Number(payload.lat) || 0;
    const lng = Number(payload.lng) || 0;
    const place = {
      id: payload.id || `ext-${crypto.randomBytes(6).toString('hex')}`,
      name: String(payload.name || '').trim(),
      city: String(payload.city || '').trim(),
      category: payload.category || 'Sights',
      address: String(payload.address || '').trim(),
      lat,
      lng,
      geoLocation: { type: 'Point', coordinates: [lng, lat] },
      rating: Number(payload.rating) || 4.6,
      openingHours: payload.openingHours || '',
      signatureDishes: Array.isArray(payload.signatureDishes) ? payload.signatureDishes : [],
      checkInCount: 1,
      source: 'ON_DEMAND_CACHED',
      createdAt: new Date().toISOString(),
    };

    if (this.isMongoReady()) {
      try {
        const existing = await this.ugcModel
          .findOne({ $or: [{ id: place.id }, { name: place.name, source: 'ON_DEMAND_CACHED' }] })
          .lean();
        if (existing) return existing;
        const created = await this.ugcModel.create(place);
        return created.toObject();
      } catch (err) {
        logMongoWarn('cacheExternalPlace', err);
      }
    }

    const existing = this.cachedExternalPlaces.find(
      (p) =>
        (payload.id && p.id === payload.id) ||
        normalizeText(p.name) === normalizeText(payload.name)
    );
    if (existing) return existing;
    this.cachedExternalPlaces.unshift(place);
    return place;
  }
}

module.exports = new PlaceUgcRepository();
