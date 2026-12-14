const crypto = require('crypto');

// In-memory store for unit and integration testing without active MongoDB connection
const memoryItineraries = new Map();

function normalizeDoc(doc) {
  if (!doc) return null;
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  const resolvedId = obj._id ? String(obj._id) : obj.id ? String(obj.id) : undefined;
  return {
    ...obj,
    ...(resolvedId ? { id: resolvedId } : {}),
  };
}

class ItineraryRepository {
  constructor(mongooseModel = null) {
    this.model = mongooseModel;
  }

  setModel(mongooseModel) {
    this.model = mongooseModel;
  }

  async create(itineraryData) {
    if (this.model) {
      try {
        // Never pass a 36-char UUID into Mongoose ObjectId _id — let MongoDB generate a valid ObjectId
        const { _id, id: _ignoredId, ...mongoPayload } = itineraryData || {};
        const created = await this.model.create(mongoPayload);
        return normalizeDoc(created);
      } catch (err) {
        if (process.env.NODE_ENV !== 'test') {
          console.warn('[ItineraryRepository] MongoDB create failed, falling back to memory:', err.message);
        }
      }
    }

    const id = crypto.randomUUID();
    const now = new Date();
    const newItinerary = {
      id,
      _id: id,
      ...itineraryData,
      createdAt: now,
      updatedAt: now,
    };

    memoryItineraries.set(id, newItinerary);
    return newItinerary;
  }

  async findById(id) {
    if (this.model) {
      try {
        const doc = await this.model.findById(id);
        return normalizeDoc(doc);
      } catch (err) {
        // Fallback to memory store
      }
    }

    return memoryItineraries.get(id) || null;
  }

  async findByUser(userId) {
    if (this.model) {
      try {
        const query = this.model.find({
          $or: [
            { collaborators: { $elemMatch: { userId, status: { $ne: 'DECLINED' } } } },
            { visibility: 'PUBLIC' },
          ],
        });
        const docs = query && typeof query.sort === 'function'
          ? await query.sort({ createdAt: -1 })
          : await query;
        return (docs || []).map((d) => normalizeDoc(d));
      } catch (err) {
        if (process.env.NODE_ENV !== 'test') {
          console.warn('[ItineraryRepository] MongoDB findByUser failed, falling back to memory:', err.message);
        }
      }
    }

    const results = [];
    for (const item of memoryItineraries.values()) {
      const isMember = item.collaborators?.some(
        (c) => String(c.userId) === String(userId) && c.status !== 'DECLINED'
      );
      if (isMember || item.visibility === 'PUBLIC') {
        results.push(item);
      }
    }
    return results;
  }

  async findByInviteCode(code) {
    const clean = String(code || '').trim().toLowerCase();
    if (!clean) return null;

    if (this.model) {
      try {
        const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const doc = await this.model.findOne({
          inviteCode: new RegExp(`^${escaped}$`, 'i'),
        });
        if (doc) return normalizeDoc(doc);
      } catch (err) {
        if (process.env.NODE_ENV !== 'test') {
          console.warn('[ItineraryRepository] MongoDB findByInviteCode failed:', err.message);
        }
      }
    }

    for (const item of memoryItineraries.values()) {
      if (String(item.inviteCode || '').trim().toLowerCase() === clean) {
        return item;
      }
    }
    return null;
  }

  async update(id, updateData) {
    if (this.model) {
      try {
        const updated = await this.model.findByIdAndUpdate(
          id,
          { ...updateData, updatedAt: new Date() },
          { new: true }
        );
        return normalizeDoc(updated);
      } catch (err) {
        // Fallback to memory store
      }
    }

    const existing = memoryItineraries.get(id);
    if (!existing) return null;

    const merged = {
      ...existing,
      ...updateData,
      updatedAt: new Date(),
    };
    memoryItineraries.set(id, merged);
    return merged;
  }

  async findPublicBlueprints({ city = '', pace = '' } = {}) {
    const normalizeText = (val) =>
      String(val || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[đĐ]/g, 'd')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();

    const cleanCity = normalizeText(city);
    const compactCity = cleanCity.replace(/\s+/g, '');
    const cleanPace = String(pace || '').trim().toUpperCase();

    const matchesFilter = (item) => {
      if (!item) return false;
      const lvl = item.privacyLevel || 'PRIVATE';
      if (lvl === 'PRIVATE') return false;
      if (cleanCity) {
        const destNorm = normalizeText(item.destinationCity || '');
        const titleNorm = normalizeText(item.title || '');
        const destCompact = destNorm.replace(/\s+/g, '');
        const titleCompact = titleNorm.replace(/\s+/g, '');
        const cityMatched =
          destNorm.includes(cleanCity) ||
          titleNorm.includes(cleanCity) ||
          (compactCity.length >= 3 && (destCompact.includes(compactCity) || titleCompact.includes(compactCity)));
        if (!cityMatched) return false;
      }
      if (cleanPace && String(item.tripPace || 'BALANCED').toUpperCase() !== cleanPace) {
        return false;
      }
      return true;
    };

    if (this.model) {
      try {
        const docs = await this.model
          .find({
            privacyLevel: {
              $in: ['PUBLIC_BLUEPRINT_NO_PHOTOS', 'PUBLIC_BLUEPRINT_SELECTED_PHOTOS'],
            },
          })
          .sort({ forkCount: -1, updatedAt: -1 });
        return (docs || []).map((d) => normalizeDoc(d)).filter(matchesFilter);
      } catch (err) {
        if (process.env.NODE_ENV !== 'test') {
          console.warn('[ItineraryRepository] MongoDB findPublicBlueprints failed:', err.message);
        }
      }
    }

    const results = [];
    for (const item of memoryItineraries.values()) {
      if (matchesFilter(item)) results.push(item);
    }
    results.sort((a, b) => (b.forkCount || 0) - (a.forkCount || 0));
    return results;
  }

  async findByRecapToken(token) {
    if (!token) return null;
    if (this.model) {
      try {
        const doc = await this.model.findOne({
          'recapShare.token': token,
          'recapShare.enabled': true,
        });
        if (doc) return normalizeDoc(doc);
      } catch (_) {}
    }

    for (const item of memoryItineraries.values()) {
      if (item.recapShare?.enabled && item.recapShare?.token === token) {
        return item;
      }
    }
    return null;
  }

  async delete(id) {
    if (this.model) {
      try {
        await this.model.findByIdAndDelete(id);
        return true;
      } catch (err) {
        // Fallback to memory store
      }
    }

    return memoryItineraries.delete(id);
  }

  async clear() {
    memoryItineraries.clear();
  }
}

module.exports = new ItineraryRepository();
