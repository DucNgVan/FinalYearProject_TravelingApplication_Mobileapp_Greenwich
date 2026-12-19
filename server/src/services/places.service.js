const PlacesProvider = require('../providers/places.provider');
const cacheService = require('./cache.service');
const placeUgcRepository = require('../repositories/placeUgc.repository');
const gamificationService = require('./gamification.service');
const { calculateHaversineDistance } = require('../utils/geo.util');

class PlacesService {
  constructor(options = {}) {
    this.provider = options.provider || new PlacesProvider();
    this.cache = options.cache || cacheService;
    this.defaultTtl = 86400; // 24 hours
  }

  /**
   * Global city autocomplete backed by Open-Meteo + Mapbox Geocoding with Redis cache-aside.
   */
  async searchGlobalCities({ q = '', limit = 12 } = {}) {
    const cleanQ = String(q || '').trim();
    const maxItems = Math.min(25, Math.max(1, Number(limit) || 12));
    const cacheKey = `nomadix:cities:q:${cleanQ.toLowerCase()}:${maxItems}`;

    const cached = await this.cache.get(cacheKey);
    if (Array.isArray(cached) && cached.length > 0) {
      return cached;
    }

    const cities = await this.provider.searchGlobalCities(cleanQ, maxItems);
    if (Array.isArray(cities) && cities.length > 0) {
      await this.cache.set(cacheKey, cities, this.defaultTtl);
    }
    return cities;
  }

  async geocodeCity(cityName) {
    if (typeof this.provider.geocodeCity !== 'function') return null;
    return this.provider.geocodeCity(cityName);
  }

  /**
   * Search places for a city with Cache-Aside pattern
   * @param {{ city: string, category?: string, query?: string }} params 
   * @returns {Promise<Array>} List of UnifiedPlace objects
   */
  async searchPlaces({ city = 'Da Nang', category = 'all', query = '' } = {}) {
    const c = city.toLowerCase().trim();
    const cat = (category || 'all').toLowerCase().trim();
    const cacheKey = `nomadix:places:${c}:${cat}`;

    // 1. Check Cache
    const cachedPlaces = await this.cache.get(cacheKey);
    if (cachedPlaces && Array.isArray(cachedPlaces)) {
      if (query && query.trim() !== '') {
        const q = query.toLowerCase().trim();
        return cachedPlaces.filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            (p.address && p.address.toLowerCase().includes(q))
        );
      }
      return cachedPlaces;
    }

    // 2. Cache Miss: Fetch from Provider
    const places = await this.provider.searchPlaces({
      city,
      category,
      query: '', // fetch complete category dataset for effective caching
    });

    // 3. Populate Cache
    await this.cache.set(cacheKey, places, this.defaultTtl);

    // 4. Filter by query if provided
    if (query && query.trim() !== '') {
      const q = query.toLowerCase().trim();
      return places.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          (p.address && p.address.toLowerCase().includes(q))
      );
    }

    return places;
  }

  /**
   * 3-Tier OnDetour Places Search Engine:
   * Priority 1: Curated Local Vietnam DB (0ms, zero API cost, includes Dish tags)
   * Priority 2: Community UGC Crowdsourced Check-in DB (ranked by popularity)
   * Priority 3: Previously On-Demand Cached External Places
   * Priority 4: External Places API (only on complete miss, auto-cached for reuse)
   */
  async searchPlacesTiered({ city = 'Da Nang', category = 'all', query = '' } = {}) {
    const curatedHits = placeUgcRepository.searchCurated({ city, category, query });
    const ugcHits = await placeUgcRepository.searchUgc({ city, category, query });
    const cachedExternalHits = await placeUgcRepository.searchCachedExternal({ city, category, query });

    const localCombined = [...curatedHits, ...ugcHits, ...cachedExternalHits];

    if (localCombined.length > 0) {
      const primaryTier =
        curatedHits.length > 0
          ? 'CURATED_LOCAL_DB'
          : ugcHits.length > 0
          ? 'COMMUNITY_UGC'
          : 'ON_DEMAND_CACHED';
      return {
        places: localCombined,
        meta: {
          tierUsed: primaryTier,
          externalApiCalled: false,
          counts: {
            curated: curatedHits.length,
            ugc: ugcHits.length,
            cachedExternal: cachedExternalHits.length,
            external: 0,
          },
        },
      };
    }

    // Complete local miss -> Tier 2 On-Demand External Provider + Auto-cache
    const externalResults = await this.searchPlaces({ city, category, query });
    const tagged = await Promise.all(
      (externalResults || []).map((p) =>
        placeUgcRepository.cacheExternalPlace({
          ...p,
          city: p.city || city,
        })
      )
    );

    return {
      places: tagged,
      meta: {
        tierUsed: 'EXTERNAL_ON_DEMAND',
        externalApiCalled: true,
        counts: {
          curated: 0,
          ugc: 0,
          cachedExternal: 0,
          external: tagged.length,
        },
      },
    };
  }

  async createUgcPlace(payload) {
    if (!payload?.name || !String(payload.name).trim()) {
      const err = new Error('Place name is required');
      err.code = 'VALIDATION_ERROR';
      err.statusCode = 400;
      throw err;
    }
    const created = await placeUgcRepository.createUgcPlace(payload);
    if (payload.createdBy) {
      gamificationService.awardSocialXp(payload.createdBy, 'UGC_PLACE_CONTRIBUTED').catch(() => {});
    }
    return { ...created, xpAwarded: 150 };
  }

  async checkInPlace(placeId) {
    const updated = await placeUgcRepository.incrementCheckIn(placeId);
    if (!updated) {
      const err = new Error('Place not found');
      err.code = 'NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }
    return updated;
  }

  async cacheSelectedExternalPlace(payload) {
    if (!payload?.name || !String(payload.name).trim()) {
      const err = new Error('Place name is required');
      err.code = 'VALIDATION_ERROR';
      err.statusCode = 400;
      throw err;
    }
    return placeUgcRepository.cacheExternalPlace(payload);
  }

  /**
   * AI-driven geographic clustering to organize selected places into multi-day itinerary
   * Uses Hierarchical Agglomerative Clustering (HAC) with Haversine distance
   * and Nearest-Neighbor TSP to minimize transit time between stops.
   * 
   * @param {Array} places - Array of selected place objects with lat/lng
   * @param {number} durationDays - Number of days in the trip
   * @returns {{ days: Object }} Itinerary days map with clustered stops
   */
  clusterPlacesIntoDays(places = [], durationDays = 1) {
    const totalDays = Math.max(1, parseInt(durationDays, 10) || 1);
    const days = {};
    for (let d = 1; d <= totalDays; d++) {
      days[d] = [];
    }

    if (!places || places.length === 0) {
      return { days };
    }

    // Clone items
    const items = places.map((p, index) => ({
      ...p,
      originalIndex: index,
      lat: Number(p.lat) || 0,
      lng: Number(p.lng) || 0,
    }));

    // If places count <= durationDays, allocate 1 place per day
    if (items.length <= totalDays) {
      items.forEach((item, idx) => {
        days[idx + 1] = [
          {
            ...item,
            orderIndex: 1,
            transitKm: 0,
            timeSlot: '09:00 - 12:00',
          },
        ];
      });
      return { days };
    }

    // Hierarchical Agglomerative Clustering
    // Initialize each place as an individual cluster
    let clusters = items.map((item) => [item]);

    // Average-linkage distance between two clusters
    const computeClusterDistance = (c1, c2) => {
      let sum = 0;
      let count = 0;
      for (const p1 of c1) {
        for (const p2 of c2) {
          sum += calculateHaversineDistance(
            { lat: p1.lat, lng: p1.lng },
            { lat: p2.lat, lng: p2.lng }
          );
          count++;
        }
      }
      return count > 0 ? sum / count : Infinity;
    };

    const maxPerDay = Math.ceil(items.length / totalDays) + 1;

    while (clusters.length > totalDays) {
      let minDistance = Infinity;
      let bestI = -1;
      let bestJ = -1;

      // Pass 1: Prefer merging closest clusters that stay within balanced daily capacity
      for (let i = 0; i < clusters.length; i++) {
        for (let j = i + 1; j < clusters.length; j++) {
          if (clusters[i].length + clusters[j].length > maxPerDay) continue;
          const dist = computeClusterDistance(clusters[i], clusters[j]);
          if (dist < minDistance) {
            minDistance = dist;
            bestI = i;
            bestJ = j;
          }
        }
      }

      // Pass 2: Fallback if every remaining pair exceeds maxPerDay
      if (bestI === -1 || bestJ === -1) {
        for (let i = 0; i < clusters.length; i++) {
          for (let j = i + 1; j < clusters.length; j++) {
            const dist = computeClusterDistance(clusters[i], clusters[j]);
            if (dist < minDistance) {
              minDistance = dist;
              bestI = i;
              bestJ = j;
            }
          }
        }
      }

      if (bestI === -1 || bestJ === -1) break;

      const mergedCluster = [...clusters[bestI], ...clusters[bestJ]];
      clusters = clusters.filter((_, idx) => idx !== bestI && idx !== bestJ);
      clusters.push(mergedCluster);
    }

    // Final geo-aware balance pass: guarantee no day has severe skew (diff <= 2)
    if (clusters.length > 1 && items.length >= clusters.length * 2) {
      let guard = 0;
      while (guard < 15) {
        guard += 1;
        let maxIdx = 0;
        let minIdx = 0;
        for (let i = 1; i < clusters.length; i++) {
          if (clusters[i].length > clusters[maxIdx].length) maxIdx = i;
          if (clusters[i].length < clusters[minIdx].length) minIdx = i;
        }
        if (clusters[maxIdx].length - clusters[minIdx].length <= 2) break;

        const targetCentroid = {
          lat: clusters[minIdx].reduce((s, p) => s + p.lat, 0) / clusters[minIdx].length,
          lng: clusters[minIdx].reduce((s, p) => s + p.lng, 0) / clusters[minIdx].length,
        };
        let pickIdx = 0;
        let bestDist = Infinity;
        for (let i = 0; i < clusters[maxIdx].length; i++) {
          const d = calculateHaversineDistance(clusters[maxIdx][i], targetCentroid);
          if (d < bestDist) {
            bestDist = d;
            pickIdx = i;
          }
        }
        const [moved] = clusters[maxIdx].splice(pickIdx, 1);
        if (moved) clusters[minIdx].push(moved);
      }
    }

    // Sort clusters by the earliest original index to maintain natural user selection order
    clusters.sort((a, b) => {
      const minA = Math.min(...a.map((x) => x.originalIndex));
      const minB = Math.min(...b.map((x) => x.originalIndex));
      return minA - minB;
    });

    const timeSlots = [
      '08:30 - 11:30',
      '13:30 - 16:30',
      '17:30 - 20:00',
      '20:00 - 22:00',
    ];

    clusters.forEach((cluster, clusterIdx) => {
      const dayNumber = clusterIdx + 1;
      const ordered = this._orderStopsNearestNeighbor(cluster);

      days[dayNumber] = ordered.map((stop, idx) => {
        let transitKm = 0;
        if (idx > 0) {
          transitKm = calculateHaversineDistance(
            { lat: ordered[idx - 1].lat, lng: ordered[idx - 1].lng },
            { lat: stop.lat, lng: stop.lng }
          );
        }

        const cleanStop = { ...stop };
        delete cleanStop.originalIndex;

        return {
          ...cleanStop,
          orderIndex: idx + 1,
          transitKm,
          timeSlot: timeSlots[idx] || `${String(9 + idx * 2).padStart(2, '0')}:00 - ${String(11 + idx * 2).padStart(2, '0')}:00`,
        };
      });
    });

    return { days };
  }

  /**
   * Nearest-Neighbor TSP heuristic to sequence stops within each day
   * @private
   */
  _orderStopsNearestNeighbor(stops) {
    if (stops.length <= 1) return stops;
    const unvisited = [...stops];
    const ordered = [unvisited.shift()];

    while (unvisited.length > 0) {
      const current = ordered[ordered.length - 1];
      let nearestIdx = 0;
      let minDistance = Infinity;

      for (let i = 0; i < unvisited.length; i++) {
        const d = calculateHaversineDistance(
          { lat: current.lat, lng: current.lng },
          { lat: unvisited[i].lat, lng: unvisited[i].lng }
        );
        if (d < minDistance) {
          minDistance = d;
          nearestIdx = i;
        }
      }

      ordered.push(unvisited.splice(nearestIdx, 1)[0]);
    }

    return ordered;
  }
}

module.exports = PlacesService;
