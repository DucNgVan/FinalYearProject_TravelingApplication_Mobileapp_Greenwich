const crypto = require('crypto');

/**
 * Duffel Travel API Provider (Flights & Stays)
 * Next-Gen Travel Tech API Integration
 */
const CITY_COORDINATES = {
  danang: { latitude: 16.0544, longitude: 108.2022 },
  hanoi: { latitude: 21.0285, longitude: 105.8542 },
  hochiminh: { latitude: 10.8231, longitude: 106.6297 },
  dalat: { latitude: 11.9404, longitude: 108.4583 },
  hoian: { latitude: 15.8801, longitude: 108.3380 },
  phuquoc: { latitude: 10.2899, longitude: 103.9840 },
  nhatrang: { latitude: 12.2388, longitude: 109.1967 },
  tokyo: { latitude: 35.6762, longitude: 139.6503 },
  paris: { latitude: 48.8566, longitude: 2.3522 },
  bangkok: { latitude: 13.7563, longitude: 100.5018 },
  singapore: { latitude: 1.3521, longitude: 103.8198 },
  newyork: { latitude: 40.7128, longitude: -74.0060 },
  london: { latitude: 51.5074, longitude: -0.1278 },
};

class DuffelProvider {
  constructor(apiToken = process.env.DUFFEL_API_TOKEN) {
    this.apiToken = apiToken;
    this.baseUrl = 'https://api.duffel.com';
  }

  /**
   * Search accommodations via Duffel Stays API
   */
  async searchHotels({ city, checkIn, checkOut, guests = 2, rooms = 1 }) {
    const activeToken = process.env.DUFFEL_STAYS_API_TOKEN || this.apiToken;
    if (!activeToken) {
      throw new Error('DUFFEL_API_TOKEN or DUFFEL_STAYS_API_TOKEN is not configured');
    }

    const cleanCityKey = (city || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, '');

    const coords = CITY_COORDINATES[cleanCityKey] || CITY_COORDINATES.danang;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);

    try {
      const guestList = Array.from({ length: parseInt(guests, 10) || 2 }, () => ({ type: 'adult' }));
      const response = await fetch(`${this.baseUrl}/stays/search`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${activeToken}`,
          'Duffel-Version': 'v2',
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Connection: 'close',
        },
        body: JSON.stringify({
          data: {
            rooms: parseInt(rooms, 10) || 1,
            location: {
              geographic_coordinates: coords,
              radius: 20,
            },
            check_in_date: checkIn,
            check_out_date: checkOut,
            guests: guestList,
          },
        }),
        signal: controller.signal,
      });

      clearTimeout(timeout);

      if (!response.ok) {
        const errorBody = await response.text();
        throw new Error(`Duffel Stays API returned ${response.status}: ${errorBody}`);
      }

      const json = await response.json();
      const rawResults = json.data?.results || [];
      return this._mapDuffelStays(rawResults, city);
    } catch (err) {
      clearTimeout(timeout);
      throw err;
    }
  }

  /**
   * Map Duffel Stays results to UnifiedHotel schema
   */
  _mapDuffelStays(results, city) {
    return results.map((item, idx) => {
      const acc = item.accommodation || {};
      const loc = acc.location || {};
      const address = loc.address?.line_one || `${city}, Vietnam`;
      const rating = acc.rating || 4;
      const reviewScore = acc.review_score ? parseFloat((acc.review_score * 2).toFixed(1)) : 9.0;

      let amount = parseFloat(item.cheapest_rate_total_amount || '100');
      if (item.cheapest_rate_currency === 'USD') {
        amount = Math.round(amount * 25000);
      } else if (item.cheapest_rate_currency === 'EUR') {
        amount = Math.round(amount * 27000);
      }

      return {
        id: item.id || acc.id || `duffel-stay-${idx}`,
        provider: 'DUFFEL_STAYS',
        name: acc.name || 'Duffel Stay Hotel',
        city,
        address,
        starRating: rating,
        reviewScore,
        pricePerNight: amount,
        currency: 'VND',
        thumbnailUrl: acc.photos?.[0]?.url || 'https://images.unsplash.com/photo-1566073771259-6a8506099945?w=600',
      };
    });
  }

  /**
   * Search flights via Duffel Offer Requests v2
   */
  async searchFlights({ origin, destination, departureDate, passengers = 1, cabinClass = 'economy' }) {
    if (!this.apiToken) {
      throw new Error('DUFFEL_API_TOKEN is not configured');
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30000);

    try {
      const passengerList = Array.from({ length: passengers }, () => ({ type: 'adult' }));
      const response = await fetch(`${this.baseUrl}/air/offer_requests?return_offers=true`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.apiToken}`,
          'Duffel-Version': 'v2',
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Connection: 'close',
        },
        body: JSON.stringify({
          data: {
            slices: [
              {
                origin: origin.toUpperCase(),
                destination: destination.toUpperCase(),
                departure_date: departureDate,
              },
            ],
            passengers: passengerList,
            cabin_class: cabinClass.toLowerCase(),
          },
        }),
        signal: controller.signal,
      });

      clearTimeout(timeout);

      if (!response.ok) {
        const errorBody = await response.text();
        throw new Error(`Duffel Flight API returned ${response.status}: ${errorBody}`);
      }

      const json = await response.json();
      const rawOffers = json.data?.offers || [];
      return this._mapDuffelOffers(rawOffers, origin, destination);
    } catch (err) {
      clearTimeout(timeout);
      throw err;
    }
  }

  /**
   * Internal mapper from Duffel raw offer to internal schema
   */
  _mapDuffelOffers(offers, origin, destination) {
    const FX_TO_VND = {
      VND: 1,
      USD: 25000,
      EUR: 27000,
      GBP: 32000,
      CHF: 28500,
      SGD: 18800,
      AUD: 16500,
      CAD: 18200,
      JPY: 168,
    };

    return offers.map((offer) => {
      const slice = offer.slices[0];
      const segments = Array.isArray(slice.segments) && slice.segments.length > 0 ? slice.segments : [{}];
      const firstSegment = segments[0];
      const lastSegment = segments[segments.length - 1];
      const owner = offer.owner || {};

      const rawAmount = parseFloat(offer.total_amount) || 0;
      const currency = String(offer.total_currency || 'USD').toUpperCase();
      const rate = FX_TO_VND[currency] || 25400;
      const amount = currency === 'VND' ? Math.round(rawAmount) : Math.round(rawAmount * rate);

      const carrierCode = firstSegment.operating_carrier?.iata_code || owner.iata_code || 'XX';
      const flightNum = `${carrierCode}-${firstSegment.operating_carrier_flight_number || '100'}`;
      const routeSignature = segments
        .map(
          (seg) =>
            `${seg.operating_carrier?.iata_code || owner.iata_code || 'XX'}-${seg.operating_carrier_flight_number || '100'}`
        )
        .join('/');
      const layoverAirports = segments
        .slice(0, -1)
        .map((seg) => seg.destination?.iata_code)
        .filter(Boolean);

      // Baggage summary computation
      const passenger = firstSegment.passengers?.[0];
      const baggages = passenger?.baggages || [];
      const checkedBags = baggages.filter((b) => b.type === 'checked');
      const carryOnBags = baggages.filter((b) => b.type === 'carry_on');
      const baggageSummary = checkedBags.length > 0
        ? `${checkedBags.length} checked bag${checkedBags.length > 1 ? 's' : ''} (${checkedBags.length * 20}kg) • ${carryOnBags.length || 1} carry-on (7kg)`
        : '1 carry-on (7kg)';

      const rawConditions = offer.conditions && typeof offer.conditions === 'object' ? offer.conditions : null;
      const conditions = {
        refund_before_departure:
          rawConditions && rawConditions.refund_before_departure !== undefined
            ? rawConditions.refund_before_departure
            : null,
        change_before_departure:
          rawConditions && rawConditions.change_before_departure !== undefined
            ? rawConditions.change_before_departure
            : null,
      };
      const sliceIds = Array.isArray(offer.slices)
        ? offer.slices.map((s) => s && s.id).filter(Boolean)
        : [];
      const passengerIds = Array.isArray(offer.passengers)
        ? offer.passengers.map((p) => p && p.id).filter(Boolean)
        : [];

      return {
        id: offer.id,
        provider: 'DUFFEL',
        airlineCode: owner.iata_code,
        airlineName: owner.name,
        airlineLogo: `https://images.kiwi.com/airlines/64x64/${owner.iata_code}.png`,
        airlineLogoSvg: owner.logo_symbol_url || `https://assets.duffel.com/img/airlines/for-light-background/full-color-logo/${owner.iata_code}.svg`,
        airlineLogoLockup: owner.logo_lockup_url || null,
        conditionsUrl: owner.conditions_of_carriage_url || null,
        conditions,
        sliceIds,
        passengerIds,
        aircraft: firstSegment.aircraft?.name || 'Airbus A321',
        originAirportName: slice.origin?.name || origin.toUpperCase(),
        destinationAirportName: slice.destination?.name || destination.toUpperCase(),
        originCity: slice.origin?.city_name || origin.toUpperCase(),
        destinationCity: slice.destination?.city_name || destination.toUpperCase(),
        flightNumber: flightNum,
        routeSignature,
        layoverAirports,
        origin: origin.toUpperCase(),
        destination: destination.toUpperCase(),
        departureTime: firstSegment.departing_at,
        arrivalTime: lastSegment.arriving_at || firstSegment.arriving_at,
        durationMinutes: this._parseDuration(slice.duration),
        stops: Math.max(0, segments.length - 1),
        baggageTransfer: segments.length > 1
          ? (offer.is_self_transfer ? 'Self-transfer baggage (Manual)' : 'Automatic baggage transfer')
          : null,
        baggageTransferType: segments.length > 1
          ? (offer.is_self_transfer ? 'manual' : 'automatic')
          : null,
        cabinClass: offer.cabin_class,
        cabinMarketingName: passenger?.cabin_class_marketing_name || 'Economy Standard',
        baggages,
        baggageSummary,
        emissionsKg: offer.total_emissions_kg || null,
        providerPrice: {
          amount: rawAmount,
          currency,
        },
        fxRateApplied: rate,
        price: {
          currency: 'VND',
          amount,
        },
      };
    });
  }

  _parseDuration(isoDuration) {
    const raw = String(isoDuration || '');
    const daysMatch = raw.match(/(\d+)D/);
    const hoursMatch = raw.match(/(\d+)H/);
    const minsMatch = raw.match(/(\d+)M/);
    const days = daysMatch ? parseInt(daysMatch[1], 10) : 0;
    const hours = hoursMatch ? parseInt(hoursMatch[1], 10) : 0;
    const mins = minsMatch ? parseInt(minsMatch[1], 10) : 0;
    return days * 1440 + hours * 60 + mins;
  }

  _getToken() {
    return this.apiToken || process.env.DUFFEL_API_TOKEN || '';
  }

  async _duffelRequest(endpoint, { method = 'GET', body = null, idempotencyKey = null, timeoutMs = 20000 } = {}) {
    const token = this._getToken();
    if (!token) {
      throw new Error('DUFFEL_API_TOKEN is not configured');
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    const headers = {
      Authorization: `Bearer ${token}`,
      'Duffel-Version': 'v2',
      Accept: 'application/json',
      Connection: 'close',
    };
    if (body !== null) {
      headers['Content-Type'] = 'application/json';
    }
    if (idempotencyKey) {
      headers['Idempotency-Key'] = String(idempotencyKey);
    }

    try {
      const response = await fetch(`${this.baseUrl}${endpoint}`, {
        method,
        headers,
        ...(body !== null ? { body: JSON.stringify(body) } : {}),
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (!response.ok) {
        const errorBody = await response.text();
        const err = new Error(`Duffel API ${response.status} on ${method} ${endpoint}: ${errorBody}`);
        err.statusCode = response.status;
        err.providerBody = errorBody;
        throw err;
      }

      const json = await response.json();
      return json?.data ?? json;
    } catch (err) {
      clearTimeout(timeout);
      throw err;
    }
  }

  /**
   * Create a real Duffel Air Order funded via Merchant Balance (Merchant-of-Record model).
   */
  async createOrder({ offerId, amount, currency = 'USD', passengers = [], metadata = {} }) {
    if (!offerId) {
      throw new Error('offerId is required to create a Duffel order');
    }
    return this._duffelRequest('/air/orders', {
      method: 'POST',
      body: {
        data: {
          type: 'instant',
          selected_offers: [offerId],
          payments: [
            {
              type: 'balance',
              amount: String(amount),
              currency: String(currency || 'USD').toUpperCase(),
            },
          ],
          passengers,
          ...(Object.keys(metadata).length > 0 ? { metadata } : {}),
        },
      },
    });
  }

  /**
   * Fetch live Duffel Order (available_actions, conditions, airline_initiated_changes).
   */
  async getOrder(orderId) {
    if (!orderId) {
      throw new Error('orderId is required');
    }
    return this._duffelRequest(`/air/orders/${encodeURIComponent(orderId)}`, {
      method: 'GET',
      timeoutMs: 12000,
    });
  }

  /**
   * Flow A Step 1: Create temporary cancellation quote with expires_at, refund_amount & refund_to.
   */
  async createOrderCancellation(orderId) {
    if (!orderId) {
      throw new Error('orderId is required to quote cancellation');
    }
    return this._duffelRequest('/air/order_cancellations', {
      method: 'POST',
      body: {
        data: {
          order_id: orderId,
        },
      },
    });
  }

  /**
   * Flow A Step 2: Confirm cancellation quote idempotently.
   */
  async confirmOrderCancellation(cancellationId, idempotencyKey = null) {
    if (!cancellationId) {
      throw new Error('cancellationId is required to confirm cancellation');
    }
    return this._duffelRequest(
      `/air/order_cancellations/${encodeURIComponent(cancellationId)}/actions/confirm`,
      {
        method: 'POST',
        body: {},
        idempotencyKey,
      }
    );
  }

  /**
   * Flow B Step 1: Request flight schedule / date change offers for existing Duffel Order.
   */
  async createOrderChangeRequest({ orderId, slicesToRemove = [], slicesToAdd = [] }) {
    if (!orderId) {
      throw new Error('orderId is required to create an order change request');
    }
    return this._duffelRequest('/air/order_change_requests', {
      method: 'POST',
      body: {
        data: {
          order_id: orderId,
          slices: {
            remove: slicesToRemove,
            add: slicesToAdd,
          },
        },
      },
    });
  }

  /**
   * Flow B Step 2: Lock selected order change offer before confirming payment.
   */
  async createOrderChange({ selectedOrderChangeOfferId }) {
    if (!selectedOrderChangeOfferId) {
      throw new Error('selectedOrderChangeOfferId is required');
    }
    return this._duffelRequest('/air/order_changes', {
      method: 'POST',
      body: {
        data: {
          selected_order_change_offer: selectedOrderChangeOfferId,
        },
      },
    });
  }

  /**
   * Flow B Step 3: Confirm an order change (funded via Duffel Merchant Balance when change_total > 0).
   */
  async confirmOrderChange(orderChangeId, { payment = null, idempotencyKey = null } = {}) {
    if (!orderChangeId) {
      throw new Error('orderChangeId is required to confirm order change');
    }
    return this._duffelRequest(
      `/air/order_changes/${encodeURIComponent(orderChangeId)}/actions/confirm`,
      {
        method: 'POST',
        body: {
          ...(payment
            ? {
                data: {
                  payment,
                },
              }
            : {}),
        },
        idempotencyKey,
      }
    );
  }

  /**
   * Flow C: Accept an airline-initiated schedule change on behalf of traveler.
   */
  async acceptAirlineInitiatedChange(changeId) {
    if (!changeId) {
      throw new Error('changeId is required to accept airline-initiated change');
    }
    return this._duffelRequest(
      `/air/airline_initiated_changes/${encodeURIComponent(changeId)}/actions/accept`,
      {
        method: 'POST',
        body: {},
      }
    );
  }

  /**
   * Flow C Webhook Signature Verification (`X-Duffel-Signature: t=<unix>,v1=<hmac-sha256>`).
   */
  verifyWebhookSignature(rawBody = '', signatureHeader = '', secret = process.env.DUFFEL_WEBHOOK_SECRET || '') {
    const cleanSecret = String(secret || '').trim();
    if (!cleanSecret) return false;
    const header = String(signatureHeader || '').trim();
    if (!header) return false;

    const parts = {};
    header.split(',').forEach((segment) => {
      const [k, v] = segment.split('=');
      if (k && v) parts[k.trim()] = v.trim();
    });

    const timestamp = parts.t;
    const v1 = parts.v1;
    if (!timestamp || !v1) return false;

    const bodyText = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody || '');
    const expected = crypto
      .createHmac('sha256', cleanSecret)
      .update(`${timestamp}.${bodyText}`)
      .digest('hex');

    const a = Buffer.from(v1, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }

  /**
   * Search worldwide IATA airports via Duffel Places Suggestions API (9,000+ global airports).
   */
  async searchAirports(query = '') {
    const q = String(query || '').trim();
    if (!q || q.length < 2 || !this.apiToken) return [];

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      const response = await fetch(
        `${this.baseUrl}/places/suggestions?query=${encodeURIComponent(q)}`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${this.apiToken}`,
            'Duffel-Version': 'v2',
            Accept: 'application/json',
          },
          signal: controller.signal,
        }
      );
      clearTimeout(timeout);
      if (!response.ok) return [];
      const json = await response.json();
      const raw = Array.isArray(json?.data) ? json.data : [];

      const airports = [];
      for (const item of raw) {
        if (item?.type === 'airport' && item.iata_code) {
          airports.push({
            code: String(item.iata_code).toUpperCase(),
            city: item.city_name || item.city?.name || item.name || item.iata_code,
            country: item.iata_country_code || '',
            name: item.name || `${item.city_name || item.iata_code} Airport`,
            region: 'GLOBAL',
            source: 'DUFFEL_LIVE',
          });
        } else if (item?.type === 'city' && Array.isArray(item.airports)) {
          for (const sub of item.airports) {
            if (sub?.iata_code) {
              airports.push({
                code: String(sub.iata_code).toUpperCase(),
                city: item.name || sub.city_name || sub.iata_code,
                country: sub.iata_country_code || item.iata_country_code || '',
                name: sub.name || `${item.name} Airport`,
                region: 'GLOBAL',
                source: 'DUFFEL_LIVE',
              });
            }
          }
        }
      }
      return airports;
    } catch (_) {
      clearTimeout(timeout);
      return [];
    }
  }
}

module.exports = new DuffelProvider();
