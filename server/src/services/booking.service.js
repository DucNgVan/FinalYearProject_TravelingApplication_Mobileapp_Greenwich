const mockProvider = require('../providers/mock.provider');
const duffelProvider = require('../providers/duffel.provider');
const stayingApiProvider = require('../providers/stayingapi.provider');
const nuiteeProvider = require('../providers/nuitee.provider');
const googleProvider = require('../providers/google.provider');
const normalizerService = require('./normalizer.service');
const cacheService = require('./cache.service');

class BookingService {
  /**
   * Search and aggregate flights
   */
  async searchFlights(query) {
    const {
      origin,
      destination,
      departureDate,
      passengers = 1,
      cabinClass = 'ECONOMY',
      directOnly,
      maxPrice,
      sortBy,
    } = query;

    const cacheKey = cacheService.getFlightKey({
      origin,
      destination,
      departureDate,
      passengers,
      cabinClass,
    });

    // 1. Check Redis / Memory Cache
    const cachedData = await cacheService.get(cacheKey);
    if (cachedData) {
      const filtered = this._filterAndSortFlights(cachedData, { directOnly, maxPrice, sortBy });
      return {
        flights: filtered,
        meta: {
          totalResults: filtered.length,
          cached: true,
          dataSource: 'CACHE',
        },
      };
    }

    // 2. Fetch from External Provider with Mock Fallback
    let rawOffers = [];
    let dataSource = 'MOCK_FALLBACK';

    if (process.env.DUFFEL_API_TOKEN && process.env.NODE_ENV !== 'test') {
      try {
        rawOffers = await duffelProvider.searchFlights({
          origin,
          destination,
          departureDate,
          passengers: parseInt(passengers, 10),
          cabinClass,
        });
        dataSource = 'DUFFEL_LIVE';
      } catch (err) {
        // Fallback gracefully to mock provider
        rawOffers = await mockProvider.searchFlights({
          origin,
          destination,
          departureDate,
          passengers: parseInt(passengers, 10),
          cabinClass,
        });
        dataSource = 'MOCK_FALLBACK';
      }
    } else {
      rawOffers = await mockProvider.searchFlights({
        origin,
        destination,
        departureDate,
        passengers: parseInt(passengers, 10),
        cabinClass,
      });
    }

    // 3. Normalize and Deduplicate
    const normalized = rawOffers.map((f) => normalizerService.normalizeFlight(f));
    const deduplicated = normalizerService.deduplicateFlights(normalized);

    // 4. Store in Cache (TTL: 1800s / 30m)
    await cacheService.set(cacheKey, deduplicated, 1800);

    // 5. Apply filters & sorting
    const filtered = this._filterAndSortFlights(deduplicated, { directOnly, maxPrice, sortBy });

    return {
      flights: filtered,
      meta: {
        totalResults: filtered.length,
        cached: false,
        dataSource,
      },
    };
  }

  /**
   * Aggregate real live flight deals & popular non-stop corridors with Redis Cache-Aside
   */
  async getFlightDiscovery(options = {}) {
    const departureDate =
      options.departureDate ||
      new Date(Date.now() + 14 * 86400 * 1000).toISOString().split('T')[0];

    const discoveryCacheKey = `nomadix:flight:discovery:${departureDate}`;
    const cachedDiscovery = await cacheService.get(discoveryCacheKey);
    if (cachedDiscovery) {
      return {
        ...cachedDiscovery,
        meta: {
          cached: true,
          departureDate,
          dataSource: 'CACHE',
        },
      };
    }

    const trendingCorridors = [
      { origin: 'SGN', destination: 'DAD', city: 'Da Nang' },
      { origin: 'SGN', destination: 'BKK', city: 'Bangkok' },
      { origin: 'HAN', destination: 'PQC', city: 'Phu Quoc' },
      { origin: 'SGN', destination: 'NRT', city: 'Tokyo' },
    ];

    const directCorridors = [
      { origin: 'SGN', destination: 'DAD', city: 'Da Nang' },
      { origin: 'HAN', destination: 'DAD', city: 'Da Nang' },
      { origin: 'SGN', destination: 'PQC', city: 'Phu Quoc' },
      { origin: 'HAN', destination: 'SGN', city: 'Ho Chi Minh' },
    ];

    const uniqueMap = new Map();
    [...trendingCorridors, ...directCorridors].forEach((c) => {
      uniqueMap.set(`${c.origin}-${c.destination}`, c);
    });
    const allCorridors = Array.from(uniqueMap.values());

    const routeResults = new Map();
    let liveSource = 'MOCK_FALLBACK';

    await Promise.allSettled(
      allCorridors.map(async (c) => {
        const res = await this.searchFlights({
          origin: c.origin,
          destination: c.destination,
          departureDate,
          passengers: 1,
          cabinClass: 'ECONOMY',
          sortBy: 'price:asc',
        });
        if (res?.meta?.dataSource === 'DUFFEL_LIVE') {
          liveSource = 'DUFFEL_LIVE';
        }
        routeResults.set(`${c.origin}-${c.destination}`, res?.flights || []);
      })
    );

    const trendingDeals = [];
    trendingCorridors.forEach((c) => {
      const key = `${c.origin}-${c.destination}`;
      const offers = routeResults.get(key) || [];
      if (offers.length === 0) return;

      const cheapest = offers[0];
      const avgAmount =
        offers.reduce((sum, o) => sum + (o.price?.amount || 0), 0) / offers.length;
      const cheapestAmount = cheapest.price?.amount || 0;
      const savingsPct =
        avgAmount > cheapestAmount * 1.05
          ? Math.min(45, Math.round(((avgAmount - cheapestAmount) / avgAmount) * 100))
          : 0;

      trendingDeals.push({
        id: key,
        origin: c.origin,
        destination: c.destination,
        city: c.city,
        airlineCode: cheapest.airlineCode,
        airlineName: cheapest.airlineName,
        airlineLogo: cheapest.airlineLogo,
        flightNumber: cheapest.flightNumber,
        durationMinutes: cheapest.durationMinutes,
        stops: cheapest.stops,
        departureDate,
        price: cheapest.price,
        offersCount: offers.length,
        badgeLabel:
          savingsPct >= 5
            ? `SAVE ${savingsPct}%`
            : cheapest.stops === 0
            ? 'DIRECT NDC'
            : 'LIVE FARE',
      });
    });

    const popularDirectRoutes = [];
    directCorridors.forEach((c) => {
      const key = `${c.origin}-${c.destination}`;
      const offers = routeResults.get(key) || [];
      const directOffers = offers.filter((o) => o.stops === 0);
      if (directOffers.length === 0) return;

      const bestDirect = directOffers[0];
      popularDirectRoutes.push({
        id: `direct-${key}`,
        origin: c.origin,
        destination: c.destination,
        city: c.city,
        airlineCode: bestDirect.airlineCode,
        airlineName: bestDirect.airlineName,
        airlineLogo: bestDirect.airlineLogo,
        flightNumber: bestDirect.flightNumber,
        durationMinutes: bestDirect.durationMinutes,
        stops: 0,
        offersCount: directOffers.length,
        departureDate,
        price: bestDirect.price,
      });
    });

    const payload = { trendingDeals, popularDirectRoutes };
    await cacheService.set(discoveryCacheKey, payload, 3600);

    return {
      ...payload,
      meta: {
        cached: false,
        departureDate,
        dataSource: liveSource,
      },
    };
  }

  /**
   * Search and aggregate hotels
   */
  async searchHotels(query) {
    const {
      city: rawCity,
      destination: rawDestination,
      checkIn,
      checkOut,
      guests = 2,
      rooms = 1,
      minRating,
      maxPrice,
      sortBy,
    } = query;

    const city = rawCity || rawDestination;

    const nights = Math.max(
      1,
      Math.ceil((new Date(checkOut) - new Date(checkIn)) / (1000 * 60 * 60 * 24))
    );

    const cacheKey = cacheService.getHotelKey({
      city,
      checkIn,
      checkOut,
      guests,
      rooms,
    });

    // 1. Check Cache
    const cachedData = await cacheService.get(cacheKey);
    if (cachedData) {
      const filtered = this._filterAndSortHotels(cachedData, { minRating, maxPrice, sortBy });
      return {
        hotels: filtered,
        meta: {
          totalResults: filtered.length,
          cached: true,
          dataSource: 'CACHE',
        },
      };
    }

    // 2. Fetch from Live Nuitée Connect, StayingAPI, or Duffel Stays API with Resilient Mock Fallback
    let rawHotels = [];
    let dataSource = 'MOCK_HOTEL_PROVIDER';

    const hasNuiteeKey = Boolean(process.env.NUITEE_API_KEY);
    const hasStayingApiKey = Boolean(
      process.env.STAYINGAPI_KEY ||
      (process.env.DUFFEL_STAYS_API_TOKEN && process.env.DUFFEL_STAYS_API_TOKEN.startsWith('stay_'))
    );

    if (hasNuiteeKey) {
      try {
        rawHotels = await nuiteeProvider.searchHotels({
          city,
          checkIn,
          checkOut,
          guests: parseInt(guests, 10),
          rooms: parseInt(rooms, 10),
        });
        if (rawHotels && rawHotels.length > 0) {
          dataSource = 'NUITEE_LIVE';
        }
      } catch {
        // Fallback gracefully
      }
    }

    if (!rawHotels || rawHotels.length === 0) {
      if (hasStayingApiKey) {
        try {
          rawHotels = await stayingApiProvider.searchHotels({
            city,
            checkIn,
            checkOut,
            guests: parseInt(guests, 10),
            rooms: parseInt(rooms, 10),
          });
          if (rawHotels && rawHotels.length > 0) {
            dataSource = 'STAYING_API_LIVE';
          }
        } catch {
          // Fallback gracefully
        }
      } else {
        try {
          rawHotels = await duffelProvider.searchHotels({
            city,
            checkIn,
            checkOut,
            guests: parseInt(guests, 10),
            rooms: parseInt(rooms, 10),
          });
          if (rawHotels && rawHotels.length > 0) {
            dataSource = 'DUFFEL_STAYS_LIVE';
          }
        } catch {
          // Fallback gracefully
        }
      }
    }

    if (!rawHotels || rawHotels.length === 0) {
      rawHotels = await mockProvider.searchHotels({
        city,
        checkIn,
        checkOut,
        guests: parseInt(guests, 10),
        rooms: parseInt(rooms, 10),
      });
      dataSource = 'MOCK_HOTEL_PROVIDER';
    }

    // 3. Normalize
    const normalized = (rawHotels || []).map((h) => normalizerService.normalizeHotel(h, nights));

    // 4. Store in Cache (TTL: 3600s / 60m)
    if (normalized.length > 0) {
      await cacheService.set(cacheKey, normalized, 3600);
    }

    // 5. Filter and Sort
    const filtered = this._filterAndSortHotels(normalized, { minRating, maxPrice, sortBy });

    return {
      hotels: filtered,
      meta: {
        totalResults: filtered.length,
        cached: false,
        dataSource,
      },
    };
  }

  _filterAndSortFlights(flights, { directOnly, maxPrice, sortBy }) {
    let result = [...flights];

    if (directOnly === true || directOnly === 'true') {
      result = result.filter((f) => f.stops === 0);
    }

    if (maxPrice) {
      const ceiling = parseFloat(maxPrice);
      if (!isNaN(ceiling)) {
        result = result.filter((f) => f.price.amount <= ceiling);
      }
    }

    if (sortBy === 'price:asc') {
      result.sort((a, b) => a.price.amount - b.price.amount);
    } else if (sortBy === 'price:desc') {
      result.sort((a, b) => b.price.amount - a.price.amount);
    } else if (sortBy === 'duration:asc') {
      result.sort((a, b) => a.durationMinutes - b.durationMinutes);
    }

    return result;
  }

  _filterAndSortHotels(hotels, { minRating, maxPrice, sortBy }) {
    let result = [...hotels];

    if (minRating) {
      const minStars = parseFloat(minRating);
      if (!isNaN(minStars)) {
        result = result.filter((h) => h.starRating >= minStars);
      }
    }

    if (maxPrice) {
      const ceiling = parseFloat(maxPrice);
      if (!isNaN(ceiling)) {
        result = result.filter((h) => h.pricePerNight <= ceiling);
      }
    }

    if (sortBy === 'price:asc') {
      result.sort((a, b) => a.pricePerNight - b.pricePerNight);
    } else if (sortBy === 'price:desc') {
      result.sort((a, b) => b.pricePerNight - a.pricePerNight);
    } else if (sortBy === 'rating:desc') {
      result.sort((a, b) => b.reviewScore - a.reviewScore);
    }

    return result;
  }

  /**
   * Fetch reviews & AI sentiment analysis for a hotel
   */
  async getHotelReviews(hotelId, options) {
    if (process.env.NUITEE_API_KEY) {
      return nuiteeProvider.getHotelReviews(hotelId, options);
    }
    return {
      hotelId,
      reviews: [],
      sentiment: { categories: [], pros: [], cons: [] },
    };
  }

  /**
   * Fetch full hotel details & HD image gallery (normalized to HD URL strings with multi-photo enrichment)
   */
  async getHotelDetails(hotelId) {
    const CURATED_GALLERY_FALLBACKS = [
      'https://images.unsplash.com/photo-1566073771259-6a8506099945?q=80&w=1000&auto=format&fit=crop',
      'https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?q=80&w=1000&auto=format&fit=crop',
      'https://images.unsplash.com/photo-1590490360182-c33d57733427?q=80&w=1000&auto=format&fit=crop',
      'https://images.unsplash.com/photo-1540541338287-41700207dee6?q=80&w=1000&auto=format&fit=crop',
      'https://images.unsplash.com/photo-1571896349842-33c89424de2d?q=80&w=1000&auto=format&fit=crop',
      'https://images.unsplash.com/photo-1578683010236-d716f9a3f461?q=80&w=1000&auto=format&fit=crop',
      'https://images.unsplash.com/photo-1551882547-ff40c63fe5fa?q=80&w=1000&auto=format&fit=crop',
    ];

    let rawDetails = null;
    if (process.env.NUITEE_API_KEY) {
      try {
        rawDetails = await nuiteeProvider.getHotelDetails(hotelId);
      } catch {
        rawDetails = null;
      }
    }

    const extracted = [];
    if (rawDetails && Array.isArray(rawDetails.images)) {
      for (const img of rawDetails.images) {
        const url = typeof img === 'string' ? img : (img?.urlHd || img?.url || null);
        if (url && typeof url === 'string' && !extracted.includes(url)) {
          extracted.push(url);
        }
      }
    }

    for (const fallbackUrl of CURATED_GALLERY_FALLBACKS) {
      if (extracted.length >= 6) break;
      if (!extracted.includes(fallbackUrl)) {
        extracted.push(fallbackUrl);
      }
    }

    const cleanDescription = String(rawDetails?.description || '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    return {
      id: rawDetails?.id || hotelId,
      name: rawDetails?.name || 'Hotel',
      description:
        cleanDescription ||
        'Modern luxury accommodation with panoramic views, signature dining, outdoor pool, and 24-hour concierge service.',
      city: rawDetails?.city || '',
      country: rawDetails?.country || '',
      address: rawDetails?.address || '',
      starRating: rawDetails?.starRating || 5,
      reviewScore: rawDetails?.reviewScore || 9.2,
      reviewCount: rawDetails?.reviewCount || 120,
      policies: rawDetails?.policies || {
        checkinStart: '02:00 PM',
        checkout: '12:00 PM',
        importantInfo: 'Valid passport or national ID required at check-in.',
      },
      images: extracted.slice(0, 12),
      coordinates: rawDetails?.coordinates || null,
      amenities: rawDetails?.amenities || ['Free Wi-Fi', 'Pool', 'Spa & Wellness', 'Airport Shuttle'],
    };
  }
}

module.exports = new BookingService();
