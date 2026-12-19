import { create } from 'zustand';
import apiClient, { getAuthToken } from '../api/client';
import { useNotificationStore } from './notification.store';

function normalizeMobileTicket(raw = {}) {
  const flt = raw.flight || raw;
  const paxList = Array.isArray(raw.passengers) ? raw.passengers : [];
  const primaryPax = raw.passenger || paxList[0] || { fullName: 'Traveler' };
  const seatObj =
    raw.seat && typeof raw.seat === 'object'
      ? raw.seat
      : { code: typeof raw.seat === 'string' ? raw.seat : primaryPax.seat || '12A', type: 'Standard' };

  return {
    id: raw.id || `tkt-${Date.now()}`,
    pnr: raw.pnr || raw.bookingReference || 'NX0000',
    duffelOrderId: raw.duffelOrderId || null,
    ticketNumber: raw.ticketNumber || `738-${String(Date.now()).slice(-10)}`,
    flightId: raw.flightId || flt.id || raw.id,
    airlineCode: raw.airlineCode || flt.airlineCode || 'VN',
    airlineName: raw.airlineName || flt.airlineName || 'Vietnam Airlines',
    airlineLogo: raw.airlineLogo || flt.airlineLogo || null,
    flightNumber: raw.flightNumber || flt.flightNumber || 'VN-0240',
    origin: raw.origin || flt.origin || 'SGN',
    originCity: raw.originCity || flt.originCity || raw.origin || flt.origin || 'SGN',
    destination: raw.destination || flt.destination || 'DAD',
    destinationCity: raw.destinationCity || flt.destinationCity || raw.destination || flt.destination || 'DAD',
    departureTime: raw.departureTime || flt.departureTime || '',
    arrivalTime: raw.arrivalTime || flt.arrivalTime || '',
    durationMinutes: Number(raw.durationMinutes || flt.durationMinutes || 90),
    stops: Number(raw.stops ?? flt.stops ?? 0),
    aircraft: raw.aircraft || flt.aircraft || 'Airbus A321',
    cabinClass: raw.cabinClass || flt.cabinClass || 'ECONOMY',
    fareTier: raw.fareTier || 'Classic',
    baggageSummary: raw.baggageSummary || flt.baggageSummary || '1 checked bag (20kg) • 1 carry-on (7kg)',
    totalPrice: Number(raw.totalPrice ?? raw.totalAmount ?? flt.price?.amount ?? 0),
    currency: raw.currency || flt.price?.currency || 'VND',
    conditionsSnapshot: raw.conditionsSnapshot ?? flt.conditions ?? null,
    availableActions: Array.isArray(raw.availableActions) ? raw.availableActions : [],
    airlineInitiatedChanges: Array.isArray(raw.airlineInitiatedChanges) ? raw.airlineInitiatedChanges : [],
    postBookingStatus: raw.postBookingStatus || 'BOOKED',
    seat: seatObj,
    ancillaries: Array.isArray(raw.ancillaries) ? raw.ancillaries : [],
    passenger: primaryPax,
    passengers: paxList.length > 0 ? paxList : [primaryPax],
    paymentReceipt: raw.paymentReceipt || (raw.paymentRef ? { transactionReference: raw.paymentRef, status: 'SUCCESS' } : null),
    status: raw.status || 'CONFIRMED',
    bookedAt: raw.bookedAt || new Date().toISOString(),
  };
}

function normalizeMobileHotel(raw = {}) {
  const htl = raw.hotel || raw;
  const checkIn = raw.checkIn || '2026-12-30';
  const checkOut = raw.checkOut || '2027-01-01';
  const nights = Math.max(1, Number(raw.nights || 1));
  return {
    id: raw.id || `stay-${Date.now()}`,
    voucherNumber: raw.voucherNumber || raw.voucherCode || raw.bookingReference || 'HTL-0000',
    hotelId: raw.hotelId || htl.id || raw.id,
    hotelName: raw.hotelName || htl.name || 'Nomadix Partner Hotel',
    city: raw.city || htl.city || 'Da Nang',
    address: raw.address || htl.address || raw.city || 'Da Nang',
    starRating: Number(raw.starRating || htl.starRating || 4),
    reviewScore: Number(raw.reviewScore || htl.reviewScore || 9.0),
    checkIn,
    checkOut,
    nights,
    rooms: Number(raw.rooms || 1),
    guests: Number(raw.guests || 2),
    totalPrice: Number(raw.totalPrice ?? raw.totalAmount ?? 0),
    currency: raw.currency || htl.currency || 'VND',
    thumbnailUrl: raw.thumbnailUrl || htl.thumbnailUrl || htl.heroPhoto || null,
    provider: raw.provider || 'NUITEE',
    guest: raw.guest || { fullName: raw.guestName || 'Guest Traveler', email: '', phone: '' },
    paymentReceipt: raw.paymentReceipt || (raw.paymentRef ? { transactionReference: raw.paymentRef, status: 'SUCCESS' } : null),
    status: raw.status || 'CONFIRMED',
    bookedAt: raw.bookedAt || new Date().toISOString(),
  };
}

export const useBookingStore = create((set, get) => ({
  flights: [],
  hotels: [],
  trendingDeals: [],
  popularDirectRoutes: [],
  isLoadingDiscovery: false,
  isLoadingBookings: false,
  selectedFlight: null,
  selectedHotel: null,
  isLoadingFlights: false,
  isLoadingHotels: false,
  flightError: null,
  hotelError: null,
  bookedTickets: [],
  bookedHotels: [],

  fetchBookings: async () => {
    if (!getAuthToken()) {
      return { bookedTickets: get().bookedTickets, bookedHotels: get().bookedHotels };
    }
    set({ isLoadingBookings: true });
    try {
      const res = await apiClient.get('/bookings');
      const tickets = Array.isArray(res?.bookedTickets)
        ? res.bookedTickets.map(normalizeMobileTicket)
        : [];
      const hotels = Array.isArray(res?.bookedHotels)
        ? res.bookedHotels.map(normalizeMobileHotel)
        : [];
      set({ bookedTickets: tickets, bookedHotels: hotels, isLoadingBookings: false });
      return { bookedTickets: tickets, bookedHotels: hotels };
    } catch {
      set({ isLoadingBookings: false });
      return { bookedTickets: get().bookedTickets, bookedHotels: get().bookedHotels };
    }
  },
  flightFilters: {
    directOnly: false,
    maxPrice: null,
    sortBy: 'price:asc',
  },
  hotelFilters: {
    minRating: 0,
    maxPrice: null,
    sortBy: 'price:asc',
  },

  bookFlightSandbox: (flight, passengerDetails = {}, seat = null, ancillaries = [], customTotal = null, fareTier = 'Classic', paymentReceipt = null) => {
    const carrier = flight.airlineCode || 'VN';
    const randomChars = Math.random().toString(36).substring(2, 8).toUpperCase();
    const pnr = `${carrier}-${randomChars}`;
    const random10 = Math.floor(1000000000 + Math.random() * 9000000000);
    const ticketNumber = `738-${random10}`;

    const ancillariesTotal = Array.isArray(ancillaries)
      ? ancillaries.reduce((sum, item) => sum + (item.price || 0), 0)
      : 0;
    const seatSurcharge = seat?.surcharge || 0;
    const calculatedTotal = customTotal !== null
      ? customTotal
      : (flight.price?.amount || 0) + ancillariesTotal + seatSurcharge;

    const newTicket = {
      id: `tkt-${Date.now()}-${randomChars}`,
      pnr,
      ticketNumber,
      flightId: flight.id,
      airlineCode: flight.airlineCode,
      airlineName: flight.airlineName,
      airlineLogo: flight.airlineLogo,
      flightNumber: flight.flightNumber,
      origin: flight.origin,
      originCity: flight.originCity,
      destination: flight.destination,
      destinationCity: flight.destinationCity,
      departureTime: flight.departureTime,
      arrivalTime: flight.arrivalTime,
      durationMinutes: flight.durationMinutes,
      stops: flight.stops,
      aircraft: flight.aircraft || (flight.flightNumber?.includes('VN-0240') ? 'Airbus A350-900' : 'Airbus A321'),
      cabinClass: flight.cabinClass || 'ECONOMY',
      fareTier: fareTier || 'Classic',
      baggageSummary: flight.baggageSummary,
      totalPrice: calculatedTotal,
      currency: flight.price?.currency || 'VND',
      seat: seat || { code: '12A', type: 'Standard' },
      ancillaries: ancillaries || [],
      passenger: {
        fullName: passengerDetails.fullName || 'Traveler',
        documentId: passengerDetails.documentId || '',
        email: passengerDetails.email || '',
        phone: passengerDetails.phone || '',
        title: passengerDetails.title || 'Mr',
        dob: passengerDetails.dob || '',
      },
      passengers: passengerDetails.allPassengers || undefined,
      paymentReceipt: paymentReceipt || null,
      status: 'CONFIRMED',
      bookedAt: new Date().toISOString(),
    };

    set((state) => ({
      bookedTickets: [newTicket, ...(state.bookedTickets || [])],
    }));

    try {
      useNotificationStore.getState()?.createNotification?.({
        type: 'FLIGHT',
        title: `Flight Confirmed · ${pnr}`,
        message: `${flight.airlineName || carrier} ${flight.flightNumber || ''} (${flight.origin || ''} → ${flight.destination || ''}) is booked.`,
        metadata: { pnr, ticketNumber, flightId: flight.id },
      });
    } catch (_) {}

    if (getAuthToken()) {
      apiClient
        .post('/bookings/flights', {
          pnr,
          ticketNumber,
          paymentRef: paymentReceipt?.transactionReference || null,
          cardLast4: paymentReceipt?.cardLast4 || null,
          totalAmount: calculatedTotal,
          currency: newTicket.currency,
          fareTier: newTicket.fareTier,
          contactEmail: newTicket.passenger.email,
          contactPhone: newTicket.passenger.phone,
          seat: newTicket.seat,
          ancillaries: newTicket.ancillaries,
          flight,
          passengers:
            Array.isArray(passengerDetails.allPassengers) && passengerDetails.allPassengers.length > 0
              ? passengerDetails.allPassengers.map((p) => ({
                  ...p,
                  seat: newTicket.seat?.code || '12A',
                }))
              : [{ ...newTicket.passenger, seat: newTicket.seat?.code || '12A' }],
          bookedAt: newTicket.bookedAt,
        })
        .then((res) => {
          const saved = res?.ticket;
          if (saved?.id) {
            const normalized = normalizeMobileTicket(saved);
            set((state) => ({
              bookedTickets: (state.bookedTickets || []).map((t) =>
                t.id === newTicket.id || t.pnr === pnr ? normalized : t
              ),
            }));
          }
        })
        .catch(() => {});
    }

    return {
      success: true,
      pnr,
      ticketNumber,
      ticket: newTicket,
    };
  },

  bookHotelSandbox: (hotel, guestDetails = {}, checkIn = '2026-11-14', checkOut = '2026-11-17', rooms = 1, paymentReceipt = null) => {
    const randomChars = Math.random().toString(36).substring(2, 8).toUpperCase();
    const voucherNumber = `HTL-${randomChars}`;
    const d1 = new Date(checkIn);
    const d2 = new Date(checkOut);
    const nights = Math.max(1, Math.ceil((d2 - d1) / (1000 * 60 * 60 * 24)) || 1);
    const totalPrice = (hotel.pricePerNight || 1500000) * nights * rooms;

    const newStay = {
      id: `stay-${Date.now()}-${randomChars}`,
      voucherNumber,
      hotelId: hotel.id,
      hotelName: hotel.name,
      city: hotel.city,
      address: hotel.address,
      starRating: hotel.starRating || 4,
      reviewScore: hotel.reviewScore || 9.0,
      checkIn,
      checkOut,
      nights,
      rooms,
      totalPrice,
      currency: hotel.currency || 'VND',
      thumbnailUrl: hotel.thumbnailUrl,
      provider: hotel.provider || 'DUFFEL_STAYS',
      guest: {
        fullName: guestDetails.fullName || 'Guest Traveler',
        email: guestDetails.email || '',
        phone: guestDetails.phone || '',
      },
      paymentReceipt: paymentReceipt || null,
      status: 'CONFIRMED',
      bookedAt: new Date().toISOString(),
    };

    set((state) => ({
      bookedHotels: [newStay, ...(state.bookedHotels || [])],
    }));

    try {
      useNotificationStore.getState()?.createNotification?.({
        type: 'HOTEL',
        title: `Hotel Reserved · ${voucherNumber}`,
        message: `${hotel.name || 'Hotel stay'} (${nights} ${nights === 1 ? 'night' : 'nights'}, ${checkIn} → ${checkOut}) confirmed.`,
        metadata: { voucherNumber, hotelId: hotel.id, checkIn, checkOut },
      });
    } catch (_) {}

    if (getAuthToken()) {
      apiClient
        .post('/bookings/hotels', {
          voucherCode: voucherNumber,
          paymentRef: paymentReceipt?.transactionReference || null,
          cardLast4: paymentReceipt?.cardLast4 || null,
          checkIn,
          checkOut,
          nights,
          rooms,
          guests: Number(guestDetails.guests || 2),
          guestName: newStay.guest.fullName,
          contactEmail: newStay.guest.email,
          contactPhone: newStay.guest.phone,
          totalAmount: totalPrice,
          currency: newStay.currency,
          hotel,
          bookedAt: newStay.bookedAt,
        })
        .then((res) => {
          const saved = res?.stay;
          if (saved?.id) {
            const normalized = normalizeMobileHotel(saved);
            set((state) => ({
              bookedHotels: (state.bookedHotels || []).map((h) =>
                h.id === newStay.id || h.voucherNumber === voucherNumber ? normalized : h
              ),
            }));
          }
        })
        .catch(() => {});
    }

    return {
      success: true,
      voucherNumber,
      stay: newStay,
    };
  },

  refundTicket: (idOrPnr, refundAmount = 0, reason = 'Traveler requested cancellation via Duffel API') => {
    const matched = (get().bookedTickets || []).find((t) => t.id === idOrPnr || t.pnr === idOrPnr);
    set((state) => ({
      bookedTickets: (state.bookedTickets || []).map((t) => {
        if (t.id === idOrPnr || t.pnr === idOrPnr) {
          return {
            ...t,
            status: 'REFUNDED',
            refundAmount,
            refundReason: reason,
            refundedAt: new Date().toISOString(),
          };
        }
        return t;
      }),
    }));
    if (getAuthToken() && matched?.id && !String(matched.id).startsWith('tkt-')) {
      apiClient
        .patch(`/bookings/${encodeURIComponent(matched.id)}/status`, { status: 'REFUNDED' })
        .catch(() => {});
    }
    try {
      useNotificationStore.getState()?.createNotification?.({
        type: 'FLIGHT',
        title: `Flight Refund Requested · ${idOrPnr}`,
        message: refundAmount
          ? `Refund of ${Number(refundAmount).toLocaleString('en-US')} VND is being processed.`
          : 'Your flight ticket cancellation & refund request has been recorded.',
        metadata: { idOrPnr, refundAmount },
      });
    } catch (_) {}
  },

  changeTicketFlight: (idOrPnr, updatedDetails = {}) => {
    set((state) => ({
      bookedTickets: (state.bookedTickets || []).map((t) => {
        if (t.id === idOrPnr || t.pnr === idOrPnr) {
          return {
            ...t,
            ...updatedDetails,
            status: 'CONFIRMED',
            modifiedAt: new Date().toISOString(),
          };
        }
        return t;
      }),
    }));
    try {
      useNotificationStore.getState()?.createNotification?.({
        type: 'FLIGHT',
        title: `Flight Ticket Updated · ${idOrPnr}`,
        message: 'Your flight schedule/details have been updated and re-confirmed.',
        metadata: { idOrPnr },
      });
    } catch (_) {}
  },

  cancelBookedTicket: (idOrPnr) => {
    set((state) => ({
      bookedTickets: (state.bookedTickets || []).filter(
        (t) => t.id !== idOrPnr && t.pnr !== idOrPnr
      ),
    }));
  },

  fetchBookingLiveState: async (bookingId) => {
    const res = await apiClient.get(`/bookings/${encodeURIComponent(bookingId)}/live-state`);
    if (res && res.bookingId) {
      set((state) => ({
        bookedTickets: (state.bookedTickets || []).map((t) =>
          t.id === bookingId
            ? {
                ...t,
                postBookingStatus: res.postBookingStatus || t.postBookingStatus,
                availableActions: Array.isArray(res.availableActions) ? res.availableActions : t.availableActions,
                conditionsSnapshot: res.conditions ?? t.conditionsSnapshot,
                airlineInitiatedChanges: Array.isArray(res.airlineInitiatedChanges)
                  ? res.airlineInitiatedChanges
                  : t.airlineInitiatedChanges,
              }
            : t
        ),
      }));
    }
    return res;
  },

  requestCancellationQuote: async (bookingId) => {
    const res = await apiClient.post(`/bookings/${encodeURIComponent(bookingId)}/cancellations/quote`);
    if (res && res.postBookingStatus) {
      set((state) => ({
        bookedTickets: (state.bookedTickets || []).map((t) =>
          t.id === bookingId ? { ...t, postBookingStatus: res.postBookingStatus } : t
        ),
      }));
    }
    return res;
  },

  confirmCancellationQuote: async (bookingId, cancellationId, { acknowledgedPolicy = false, idempotencyKey = null } = {}) => {
    const idem = idempotencyKey || `mob-cancel-${bookingId}-${cancellationId}`;
    const res = await apiClient.post(
      `/bookings/${encodeURIComponent(bookingId)}/cancellations/${encodeURIComponent(cancellationId)}/confirm`,
      { acknowledgedPolicy },
      { headers: { 'Idempotency-Key': idem } }
    );
    if (res && res.postBookingStatus) {
      set((state) => ({
        bookedTickets: (state.bookedTickets || []).map((t) =>
          t.id === bookingId
            ? {
                ...t,
                postBookingStatus: res.postBookingStatus,
                status:
                  res.postBookingStatus === 'CANCELLED_REFUND_PENDING' ||
                  res.postBookingStatus === 'VOUCHER_ISSUED'
                    ? 'CANCELLED'
                    : res.postBookingStatus === 'REFUNDED'
                    ? 'REFUNDED'
                    : t.status,
              }
            : t
        ),
      }));
    }
    return res;
  },

  submitManualPostBookingRequest: async (bookingId, { requestType = 'PARTIAL_SPLIT_CANCEL', details = '' } = {}) => {
    return apiClient.post(`/bookings/${encodeURIComponent(bookingId)}/manual-request`, {
      requestType,
      details,
    });
  },

  requestOrderChangeOffers: async (bookingId, payload) => {
    const res = await apiClient.post(`/bookings/${encodeURIComponent(bookingId)}/changes/requests`, payload);
    if (res && res.postBookingStatus) {
      set((state) => ({
        bookedTickets: (state.bookedTickets || []).map((t) =>
          t.id === bookingId ? { ...t, postBookingStatus: res.postBookingStatus } : t
        ),
      }));
    }
    return res;
  },

  confirmOrderChangeOffer: async (bookingId, payload = {}) => {
    const idem = payload.idempotencyKey || `mob-chg-${bookingId}-${payload.orderChangeOfferId}`;
    const res = await apiClient.post(
      `/bookings/${encodeURIComponent(bookingId)}/changes/confirm`,
      payload,
      { headers: { 'Idempotency-Key': idem } }
    );
    if (res && res.postBookingStatus) {
      set((state) => ({
        bookedTickets: (state.bookedTickets || []).map((t) =>
          t.id === bookingId
            ? {
                ...t,
                postBookingStatus: res.postBookingStatus,
                ...(res.updatedSchedule?.departureTime ? { departureTime: res.updatedSchedule.departureTime } : {}),
                ...(res.updatedSchedule?.arrivalTime ? { arrivalTime: res.updatedSchedule.arrivalTime } : {}),
                ...(res.updatedSchedule?.flightNumber ? { flightNumber: res.updatedSchedule.flightNumber } : {}),
              }
            : t
        ),
      }));
    }
    return res;
  },

  respondToAirlineChange: async (bookingId, changeId, choice = 'ACCEPT', alternativeDetails = '') => {
    const res = await apiClient.post(
      `/bookings/${encodeURIComponent(bookingId)}/airline-changes/${encodeURIComponent(changeId)}/respond`,
      { choice, alternativeDetails }
    );
    if (res && res.postBookingStatus) {
      set((state) => ({
        bookedTickets: (state.bookedTickets || []).map((t) =>
          t.id === bookingId
            ? {
                ...t,
                postBookingStatus: res.postBookingStatus,
                status: res.postBookingStatus === 'CANCELLED_REFUND_PENDING' ? 'CANCELLED' : t.status,
              }
            : t
        ),
      }));
    }
    return res;
  },

  searchFlights: async (params) => {
    set({ isLoadingFlights: true, flightError: null });
    try {
      const response = await apiClient.get('/flights/search', { params });
      const flightsList = Array.isArray(response)
        ? response
        : (response?.flights || []);
      set({ flights: flightsList, isLoadingFlights: false });
      return response;
    } catch (error) {
      const message = error.message || 'Failed to search flights';
      set({ flightError: message, isLoadingFlights: false, flights: [] });
      throw error;
    }
  },

  fetchFlightDiscovery: async (departureDate) => {
    set({ isLoadingDiscovery: true });
    try {
      const response = departureDate
        ? await apiClient.get('/flights/discovery', { params: { departureDate } })
        : await apiClient.get('/flights/discovery');
      const deals = response?.trendingDeals || response?.data?.trendingDeals || [];
      const directRoutes =
        response?.popularDirectRoutes || response?.data?.popularDirectRoutes || [];
      set({
        trendingDeals: Array.isArray(deals) ? deals : [],
        popularDirectRoutes: Array.isArray(directRoutes) ? directRoutes : [],
        isLoadingDiscovery: false,
      });
      return { trendingDeals: deals, popularDirectRoutes: directRoutes };
    } catch (_) {
      set({ isLoadingDiscovery: false });
      return {
        trendingDeals: get().trendingDeals || [],
        popularDirectRoutes: get().popularDirectRoutes || [],
      };
    }
  },

  searchHotels: async (params) => {
    set({ isLoadingHotels: true, hotelError: null });
    try {
      const cleanParams = { ...params };
      if (cleanParams.city && cleanParams.destination) {
        delete cleanParams.destination;
      }
      const response = await apiClient.get('/hotels/search', { params: cleanParams });
      const hotelsList = Array.isArray(response)
        ? response
        : (response?.hotels || []);
      set({ hotels: hotelsList, isLoadingHotels: false });
      return response;
    } catch (error) {
      const message = error.message || 'Failed to search hotels';
      set({ hotelError: message, isLoadingHotels: false, hotels: [] });
      throw error;
    }
  },

  fetchHotelDetails: async (hotelId) => {
    if (!hotelId) return null;
    try {
      const response = await apiClient.get(`/hotels/${encodeURIComponent(hotelId)}/details`);
      return response?.data || response || null;
    } catch {
      return null;
    }
  },

  setFlightFilters: (filters) => {
    set((state) => ({
      flightFilters: { ...state.flightFilters, ...filters },
    }));
  },

  setHotelFilters: (filters) => {
    set((state) => ({
      hotelFilters: { ...state.hotelFilters, ...filters },
    }));
  },

  selectFlight: (flight) => {
    set({ selectedFlight: flight });
  },

  selectHotel: (hotel) => {
    set({ selectedHotel: hotel });
  },

  clearBookingSelection: () => {
    set({ selectedFlight: null, selectedHotel: null });
  },

  resetBookings: () =>
    set({
      selectedFlight: null,
      selectedHotel: null,
      bookedTickets: [],
      bookedHotels: [],
      myTickets: [],
      myHotelBookings: [],
      flightError: null,
      hotelError: null,
    }),
}));
