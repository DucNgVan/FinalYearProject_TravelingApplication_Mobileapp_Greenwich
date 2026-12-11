import { create } from 'zustand';
import apiClient from '../api/client';
import { useNotificationStore } from './notification.store';

export const useBookingStore = create((set, get) => ({
  flights: [],
  hotels: [],
  trendingDeals: [],
  popularDirectRoutes: [],
  isLoadingDiscovery: false,
  selectedFlight: null,
  selectedHotel: null,
  isLoadingFlights: false,
  isLoadingHotels: false,
  flightError: null,
  hotelError: null,
  bookedTickets: [],
  bookedHotels: [],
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

    return {
      success: true,
      voucherNumber,
      stay: newStay,
    };
  },

  refundTicket: (idOrPnr, refundAmount = 0, reason = 'Traveler requested cancellation via Duffel API') => {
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
