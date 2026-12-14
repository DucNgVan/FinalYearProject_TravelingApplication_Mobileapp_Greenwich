const crypto = require('crypto');

/**
 * Normalizer & Deduplication Service for Heterogeneous Booking Data
 */
function normalizeEnglishBaggageText(text) {
  if (!text || typeof text !== 'string') return text;
  return text
    .replace(/kiện ký gửi/gi, 'checked bag')
    .replace(/ký gửi/gi, 'checked')
    .replace(/kiện xách tay/gi, 'carry-on')
    .replace(/xách tay/gi, 'carry-on')
    .replace(/Tự chuyển hành lý\s*\(Thủ công\)/gi, 'Self-transfer baggage (Manual)')
    .replace(/Chuyển hành lý tự động/gi, 'Automatic baggage transfer');
}

class NormalizerService {
  /**
   * Normalize raw flight offer to UnifiedFlight schema
   */
  normalizeFlight(raw) {
    let durationMinutes = raw.durationMinutes;
    if (typeof durationMinutes !== 'number' && typeof raw.duration === 'string') {
      const daysMatch = raw.duration.match(/(\d+)D/);
      const hoursMatch = raw.duration.match(/(\d+)H/);
      const minsMatch = raw.duration.match(/(\d+)M/);
      const days = daysMatch ? parseInt(daysMatch[1], 10) : 0;
      const hours = hoursMatch ? parseInt(hoursMatch[1], 10) : 0;
      const mins = minsMatch ? parseInt(minsMatch[1], 10) : 0;
      durationMinutes = days * 1440 + hours * 60 + mins;
    }

    const airlineCode = (raw.airlineCode || 'VN').toUpperCase();
    const fallbackLogo = `https://images.kiwi.com/airlines/64x64/${airlineCode}.png`;
    const aircraft = raw.aircraft || (raw.flightNumber?.includes('VN-0240') ? 'Airbus A350-900' : 'Airbus A321');
    const baggageSummary = normalizeEnglishBaggageText(
      raw.baggageSummary || '1 checked bag (20kg) • 1 carry-on (7kg)'
    );

    return {
      id: raw.id || crypto.randomUUID(),
      provider: raw.provider || 'UNKNOWN',
      airlineCode,
      airlineName: raw.airlineName || 'Airline Partner',
      airlineLogo: raw.airlineLogo || fallbackLogo,
      airlineLogoSvg: raw.airlineLogoSvg || null,
      airlineLogoLockup: raw.airlineLogoLockup || null,
      conditionsUrl: raw.conditionsUrl || null,
      aircraft,
      originAirportName: raw.originAirportName || raw.origin || '',
      destinationAirportName: raw.destinationAirportName || raw.destination || '',
      originCity: raw.originCity || '',
      destinationCity: raw.destinationCity || '',
      flightNumber: raw.flightNumber || 'VN-000',
      routeSignature: raw.routeSignature || null,
      layoverAirports: Array.isArray(raw.layoverAirports) ? raw.layoverAirports : [],
      origin: (raw.origin || '').toUpperCase(),
      destination: (raw.destination || '').toUpperCase(),
      departureTime: raw.departureTime,
      arrivalTime: raw.arrivalTime,
      durationMinutes: durationMinutes || 90,
      stops: typeof raw.stops === 'number' ? raw.stops : 0,
      baggageTransfer: normalizeEnglishBaggageText(
        raw.baggageTransfer ||
          (typeof raw.stops === 'number' && raw.stops > 0
            ? raw.baggageTransferType === 'manual' || raw.selfTransfer
              ? 'Self-transfer baggage (Manual)'
              : 'Automatic baggage transfer'
            : null)
      ),
      baggageTransferType: raw.baggageTransferType || (typeof raw.stops === 'number' && raw.stops > 0
        ? (raw.selfTransfer ? 'manual' : 'automatic')
        : null),
      cabinClass: (raw.cabinClass || 'ECONOMY').toUpperCase(),
      cabinMarketingName: raw.cabinMarketingName || (raw.cabinClass || 'ECONOMY').toUpperCase(),
      baggages: raw.baggages || [],
      baggageSummary,
      emissionsKg: raw.emissionsKg || null,
      price: {
        currency: 'VND',
        amount: Math.round(raw.price?.amount || 0),
      },
    };
  }

  /**
   * Deduplicate identical flights across multiple providers or fare tiers, favoring lowest price.
   * Uses full routeSignature + arrivalTime + stops so distinct multi-leg connecting itineraries
   * sharing the same first leg are preserved.
   */
  deduplicateFlights(flights) {
    const flightMap = new Map();

    for (const flight of flights) {
      const legKey = flight.routeSignature || flight.flightNumber;
      const key = `${flight.airlineCode}_${legKey}_${flight.departureTime}_${flight.arrivalTime || ''}_${flight.stops || 0}`;
      const existing = flightMap.get(key);

      if (!existing || flight.price.amount < existing.price.amount) {
        flightMap.set(key, flight);
      }
    }

    return Array.from(flightMap.values());
  }

  /**
   * Normalize raw hotel listing to UnifiedHotel schema
   */
  normalizeHotel(raw, nights = 1) {
    const pricePerNight = Math.round(raw.pricePerNight || 0);
    const calculatedNights = Math.max(1, nights);

    return {
      id: raw.id || crypto.randomUUID(),
      provider: raw.provider || 'HOTEL_PROVIDER',
      platform: raw.platform || null,
      name: raw.name,
      propertyType: raw.propertyType || 'hotel',
      city: raw.city,
      address: raw.address,
      starRating: raw.starRating || 3,
      reviewScore: raw.reviewScore || 8.0,
      reviewCount: raw.reviewCount || 100,
      pricePerNight,
      currency: 'VND',
      thumbnailUrl: raw.thumbnailUrl || raw.heroPhoto || null,
      heroPhoto: raw.heroPhoto || raw.thumbnailUrl || null,
      images: raw.images || (raw.thumbnailUrl ? [raw.thumbnailUrl] : []),
      amenities: raw.amenities || [],
      url: raw.url || null,
      nights: calculatedNights,
      totalPrice: pricePerNight * calculatedNights,
      coordinates: raw.coordinates || null,
      availableRooms: raw.availableRooms || [],
      description: raw.description || '',
    };
  }
}

module.exports = new NormalizerService();
