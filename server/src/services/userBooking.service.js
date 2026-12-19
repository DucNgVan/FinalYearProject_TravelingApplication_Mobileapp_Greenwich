const bookingRepository = require('../repositories/booking.repository');
const duffelProvider = require('../providers/duffel.provider');

class UserBookingService {
  async listUserBookings(userId) {
    return bookingRepository.listUserBookings(userId);
  }

  async createFlightBooking(userId, payload = {}) {
    if (!payload || typeof payload !== 'object') {
      const err = new Error('Flight booking payload is required');
      err.code = 'INVALID_BOOKING_PAYLOAD';
      err.statusCode = 400;
      throw err;
    }

    let enrichedPayload = { ...payload };
    const offerId = payload.offerId || payload.flight?.id || '';
    const shouldIssueDuffel =
      Boolean(payload.issueDuffelOrder) &&
      typeof offerId === 'string' &&
      offerId.startsWith('off_') &&
      !payload.duffelOrderId &&
      Boolean(process.env.DUFFEL_API_TOKEN);

    if (shouldIssueDuffel) {
      try {
        const providerAmount =
          payload.providerAmount ?? payload.flight?.providerPrice?.amount ?? null;
        const providerCurrency =
          payload.providerCurrency || payload.flight?.providerPrice?.currency || 'USD';
        const duffelPax = (payload.passengers || []).map((p, idx) => {
          const parts = String(p.fullName || 'Nomadix Traveler').trim().split(/\s+/);
          const givenName = parts.slice(0, -1).join(' ') || parts[0] || 'Nomadix';
          const familyName = parts.length > 1 ? parts[parts.length - 1] : parts[0] || 'Traveler';
          return {
            id: p.duffelPassengerId || payload.flight?.passengerIds?.[idx] || `pas_${idx}`,
            given_name: givenName,
            family_name: familyName,
            born_on: p.dob || '1996-01-15',
            gender: String(p.title || '').toUpperCase().startsWith('M') ? 'm' : 'f',
            title: String(p.title || 'mr').toLowerCase().replace(/\./g, ''),
            email: p.email || payload.contactEmail || 'traveler@nomadix.app',
            phone_number: p.phone || payload.contactPhone || '+84901234567',
          };
        });
        if (providerAmount && duffelPax.length > 0) {
          const order = await duffelProvider.createOrder({
            offerId,
            amount: String(providerAmount),
            currency: providerCurrency,
            passengers: duffelPax,
          });
          if (order?.id) {
            enrichedPayload = {
              ...enrichedPayload,
              duffelOrderId: order.id,
              pnr: order.booking_reference || enrichedPayload.pnr,
              conditionsSnapshot: order.conditions ?? enrichedPayload.conditionsSnapshot,
              availableActions: Array.isArray(order.available_actions)
                ? order.available_actions
                : enrichedPayload.availableActions,
              airlineInitiatedChanges: Array.isArray(order.airline_initiated_changes)
                ? order.airline_initiated_changes
                : [],
              sliceIds: Array.isArray(order.slices)
                ? order.slices.map((s) => s.id).filter(Boolean)
                : enrichedPayload.sliceIds,
              providerAmount: parseFloat(order.total_amount) || providerAmount,
              providerCurrency: order.total_currency || providerCurrency,
            };
          }
        }
      } catch (err) {
        if (process.env.NODE_ENV !== 'test') {
          console.warn('[UserBookingService] Live Duffel order issuance skipped:', err.message);
        }
      }
    }

    return bookingRepository.createFlightBooking(userId, enrichedPayload);
  }

  async createHotelBooking(userId, payload = {}) {
    if (!payload || typeof payload !== 'object') {
      const err = new Error('Hotel booking payload is required');
      err.code = 'INVALID_BOOKING_PAYLOAD';
      err.statusCode = 400;
      throw err;
    }
    return bookingRepository.createHotelBooking(userId, payload);
  }

  async updateBookingStatus(userId, bookingId, status) {
    return bookingRepository.updateBookingStatus(userId, bookingId, status);
  }
}

module.exports = new UserBookingService();
