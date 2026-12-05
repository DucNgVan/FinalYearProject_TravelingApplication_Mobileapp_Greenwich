/**
 * StayingAPI Hotel Provider Adapter
 * 
 * Aggregates accommodation deals across Booking.com, Airbnb, Vrbo, and Google Hotels
 * via StayingAPI (https://api.stayingapi.com/v1) and normalizes them into Nomadix's UnifiedHotel schema.
 */

const FALLBACK_HOTEL_IMAGE = 'https://images.unsplash.com/photo-1566073771259-6a8506099945?w=600';

class StayingApiProvider {
  constructor() {
    this.baseUrl = process.env.STAYINGAPI_BASE_URL || 'https://api.stayingapi.com/v1';
    this.ratesToVnd = {
      EUR: 27000,
      USD: 25000,
      GBP: 31000,
      SGD: 19000,
      JPY: 165,
      VND: 1,
    };
  }

  /**
   * Convert external currency amounts into VND integers
   */
  convertPriceToVnd(amount, currency = 'EUR') {
    const curr = (currency || 'EUR').toUpperCase();
    const rate = this.ratesToVnd[curr] || 25000;
    return Math.round((Number(amount) || 0) * rate);
  }

  /**
   * Search accommodation offers via StayingAPI
   * 
   * @param {Object} query
   * @param {string} query.city - Destination city or address
   * @param {string} query.checkIn - Check-in date (YYYY-MM-DD)
   * @param {string} query.checkOut - Check-out date (YYYY-MM-DD)
   * @param {number} [query.guests=2] - Number of adult guests
   * @param {number} [query.rooms=1] - Number of rooms
   * @returns {Promise<Array<Object>>} Normalized UnifiedHotel list
   */
  async searchHotels(query) {
    const apiKey = process.env.STAYINGAPI_KEY || process.env.DUFFEL_STAYS_API_TOKEN;
    if (!apiKey) {
      throw new Error('STAYINGAPI_KEY is not configured');
    }

    const { city, checkIn, checkOut, guests = 2 } = query;
    const locationQuery = city && (city.includes(',') || /vietnam|vn/i.test(city))
      ? city
      : `${city},VN`;

    const url = new URL(`${this.baseUrl}/search`);
    url.searchParams.set('location', locationQuery);
    url.searchParams.set('checkIn', checkIn);
    url.searchParams.set('checkOut', checkOut);
    url.searchParams.set('adults', String(guests || 2));

    const response = await fetch(url.toString(), {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
        Connection: 'close',
      },
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`StayingAPI returned ${response.status}: ${errorText}`);
    }

    const data = await response.json();
    const properties = Array.isArray(data?.data) ? data.data : [];

    return properties.map((property) => this._mapToUnifiedHotel(property, city));
  }

  /**
   * Map StayingAPI property entity to Nomadix UnifiedHotel schema
   */
  _mapToUnifiedHotel(property, searchCity) {
    const rawCurrency = property.price?.currency || 'EUR';
    const rawNightly = property.price?.nightlyPrice != null
      ? property.price.nightlyPrice
      : (property.price?.totalPrice && property.price?.nights
          ? property.price.totalPrice / property.price.nights
          : 100);

    const pricePerNight = this.convertPriceToVnd(rawNightly, rawCurrency);
    const images = Array.isArray(property.images) && property.images.length > 0
      ? property.images
      : [FALLBACK_HOTEL_IMAGE];

    return {
      id: property.id,
      provider: 'STAYING_API',
      platform: property.platform || 'booking',
      platformListingId: property.platformListingId || property.id,
      name: property.name,
      propertyType: property.propertyType || 'hotel',
      city: property.location?.city || searchCity,
      address: property.location?.address || `${searchCity}, Vietnam`,
      starRating: property.starRating != null ? property.starRating : 4,
      reviewScore: property.guestRating != null ? property.guestRating : 9.0,
      reviewCount: property.reviewCount || 100,
      amenities: Array.isArray(property.amenities) && property.amenities.length > 0
        ? property.amenities
        : ['wifi', 'air_conditioning'],
      thumbnailUrl: images[0] || FALLBACK_HOTEL_IMAGE,
      heroPhoto: images[0] || FALLBACK_HOTEL_IMAGE,
      images,
      currency: 'VND',
      pricePerNight,
      url: property.url || '',
      coordinates: property.location?.lat && property.location?.lng
        ? { lat: property.location.lat, lng: property.location.lng }
        : null,
    };
  }
}

module.exports = new StayingApiProvider();
