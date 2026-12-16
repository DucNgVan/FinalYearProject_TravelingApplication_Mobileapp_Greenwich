import { create } from 'zustand';
import apiClient from '../api/client';
import { registerSessionReset, useAuthStore } from './auth.store';
import { useNotificationStore } from './notification.store';

const BOOKINGS_STORAGE_PREFIX = 'nomadix_web_bookings_v1:';

function readPersistedBookings(userId?: string): {
  bookedTickets: BookedTicket[];
  bookedHotels: BookedHotel[];
} {
  if (!userId) return { bookedTickets: [], bookedHotels: [] };
  try {
    const raw = localStorage.getItem(`${BOOKINGS_STORAGE_PREFIX}${userId}`);
    if (!raw) return { bookedTickets: [], bookedHotels: [] };
    const parsed = JSON.parse(raw);
    return {
      bookedTickets: Array.isArray(parsed?.bookedTickets) ? parsed.bookedTickets : [],
      bookedHotels: Array.isArray(parsed?.bookedHotels) ? parsed.bookedHotels : [],
    };
  } catch {
    return { bookedTickets: [], bookedHotels: [] };
  }
}

function savePersistedBookings(
  userId: string | undefined,
  bookedTickets: BookedTicket[],
  bookedHotels: BookedHotel[]
) {
  if (!userId) return;
  try {
    localStorage.setItem(
      `${BOOKINGS_STORAGE_PREFIX}${userId}`,
      JSON.stringify({ bookedTickets, bookedHotels })
    );
  } catch {
    // ignore storage quota
  }
}

export interface UnifiedFlight {
  id: string;
  airlineCode?: string;
  airlineName: string;
  airlineLogo?: string;
  flightNumber: string;
  origin: string;
  destination: string;
  originCity?: string;
  destinationCity?: string;
  departureTime: string;
  arrivalTime: string;
  durationMinutes: number;
  stops: number;
  layoverAirports?: string[];
  aircraft?: string;
  cabinClass?: string;
  seatsLeft?: number;
  baggageSummary?: string;
  baggageTransfer?: string | null;
  baggageTransferType?: string | null;
  emissionsKg?: number;
  price: { amount: number; currency: string };
}

export interface FlightDiscoveryDeal {
  id: string;
  origin: string;
  destination: string;
  city?: string;
  airlineCode?: string;
  airlineName?: string;
  airlineLogo?: string;
  flightNumber?: string;
  badgeLabel?: string;
  durationMinutes?: number;
  stops?: number;
  offersCount?: number;
  departureDate?: string;
  price: { amount: number; currency: string } | number;
}

export interface PopularDirectRoute {
  id?: string;
  origin: string;
  destination?: string;
  dest?: string;
  city?: string;
  airlineCode?: string;
  airlineName?: string;
  airlineLogo?: string;
  durationMinutes?: number;
  stops?: number;
  offersCount?: number;
  departureDate?: string;
  price: { amount: number; currency: string } | number;
}

export interface UnifiedHotel {
  id: string;
  name: string;
  city?: string;
  address?: string;
  starRating?: number;
  reviewScore?: number;
  pricePerNight: number;
  totalPrice?: number;
  currency?: string;
  heroPhoto?: string;
  thumbnailUrl?: string;
  amenities?: string[];
}

export interface BookedTicket {
  id: string;
  pnr: string;
  flight: UnifiedFlight;
  passengers: { fullName: string; email?: string; seat?: string }[];
  totalAmount: number;
  paymentRef: string;
  cardLast4?: string;
  bookedAt: string;
}

export interface BookedHotel {
  id: string;
  voucherCode: string;
  hotel: UnifiedHotel;
  checkIn: string;
  checkOut: string;
  guests: number;
  rooms: number;
  guestName: string;
  totalAmount: number;
  paymentRef: string;
  cardLast4?: string;
  bookedAt: string;
}

interface BookingState {
  flights: UnifiedFlight[];
  hotels: UnifiedHotel[];
  trendingDeals: FlightDiscoveryDeal[];
  popularDirectRoutes: PopularDirectRoute[];
  bookedTickets: BookedTicket[];
  bookedHotels: BookedHotel[];
  isLoadingFlights: boolean;
  isLoadingDiscovery: boolean;
  isLoadingHotels: boolean;
  isLoadingBookings: boolean;
  error: string | null;
  fetchBookings: () => Promise<{ bookedTickets: BookedTicket[]; bookedHotels: BookedHotel[] }>;
  searchFlights: (params: Record<string, string | number>) => Promise<UnifiedFlight[]>;
  fetchFlightDiscovery: (departureDate?: string) => Promise<{
    trendingDeals: FlightDiscoveryDeal[];
    popularDirectRoutes: PopularDirectRoute[];
  }>;
  searchHotels: (params: Record<string, string | number>) => Promise<UnifiedHotel[]>;
  fetchHotelDetails: (hotelId: string) => Promise<{ photos?: string[]; description?: string } | null>;
  fetchHotelReviews: (hotelId: string) => Promise<{ reviews?: unknown[]; sentiment?: unknown } | null>;
  recordBookedTicket: (ticket: BookedTicket) => void;
  recordBookedHotel: (stay: BookedHotel) => void;
  resetBookings: () => void;
}

const initialSavedBookings = readPersistedBookings(useAuthStore.getState().user?.id);

function hasActiveSession(): boolean {
  return Boolean(
    apiClient.defaults.headers.common.Authorization || useAuthStore.getState().accessToken
  );
}

function normalizeServerTicket(raw: Record<string, unknown>): BookedTicket {
  const flt = (raw.flight || raw) as Record<string, unknown>;
  const amount = Number(raw.totalAmount ?? raw.totalPrice ?? 0);
  const currency = String(raw.currency || (flt.price as { currency?: string })?.currency || 'VND');
  const rawPax = Array.isArray(raw.passengers) ? (raw.passengers as BookedTicket['passengers']) : [];
  const primaryPax = raw.passenger as { fullName?: string; email?: string } | undefined;
  const seatObj = raw.seat as { code?: string } | string | undefined;
  const seatCode = typeof seatObj === 'string' ? seatObj : seatObj?.code || '12A';

  return {
    id: String(raw.id || `tkt-${Date.now()}`),
    pnr: String(raw.pnr || raw.bookingReference || 'NX0000'),
    flight: {
      id: String(flt.id || raw.flightId || raw.id || 'flt'),
      airlineCode: flt.airlineCode ? String(flt.airlineCode) : undefined,
      airlineName: String(flt.airlineName || raw.airlineName || 'Vietnam Airlines'),
      airlineLogo: flt.airlineLogo ? String(flt.airlineLogo) : undefined,
      flightNumber: String(flt.flightNumber || raw.flightNumber || 'VN-0240'),
      origin: String(flt.origin || raw.origin || 'SGN'),
      destination: String(flt.destination || raw.destination || 'DAD'),
      originCity: flt.originCity ? String(flt.originCity) : undefined,
      destinationCity: flt.destinationCity ? String(flt.destinationCity) : undefined,
      departureTime: String(flt.departureTime || raw.departureTime || ''),
      arrivalTime: String(flt.arrivalTime || raw.arrivalTime || ''),
      durationMinutes: Number(flt.durationMinutes || raw.durationMinutes || 90),
      stops: Number(flt.stops ?? raw.stops ?? 0),
      aircraft: flt.aircraft ? String(flt.aircraft) : undefined,
      cabinClass: flt.cabinClass ? String(flt.cabinClass) : undefined,
      baggageSummary: flt.baggageSummary ? String(flt.baggageSummary) : undefined,
      price: { amount, currency },
    },
    passengers:
      rawPax.length > 0
        ? rawPax
        : [{ fullName: primaryPax?.fullName || 'Traveler', email: primaryPax?.email, seat: seatCode }],
    totalAmount: amount,
    paymentRef: String(raw.paymentRef || ''),
    cardLast4: raw.cardLast4 ? String(raw.cardLast4) : undefined,
    bookedAt: String(raw.bookedAt || new Date().toISOString()),
  };
}

function normalizeServerHotel(raw: Record<string, unknown>): BookedHotel {
  const htl = (raw.hotel || raw) as Record<string, unknown>;
  const amount = Number(raw.totalAmount ?? raw.totalPrice ?? 0);
  const nights = Math.max(1, Number(raw.nights || 1));
  const rooms = Math.max(1, Number(raw.rooms || 1));
  const guests = Math.max(1, Number(raw.guests || 2));
  const guestObj = raw.guest as { fullName?: string } | undefined;

  return {
    id: String(raw.id || `htl-${Date.now()}`),
    voucherCode: String(raw.voucherCode || raw.voucherNumber || raw.bookingReference || 'NX-HTL'),
    hotel: {
      id: String(htl.id || raw.hotelId || raw.id || 'htl'),
      name: String(htl.name || raw.hotelName || 'Partner Hotel'),
      city: htl.city ? String(htl.city) : raw.city ? String(raw.city) : undefined,
      address: htl.address ? String(htl.address) : raw.address ? String(raw.address) : undefined,
      starRating: Number(htl.starRating || raw.starRating || 4),
      reviewScore: Number(htl.reviewScore || raw.reviewScore || 9.0),
      pricePerNight: Number(htl.pricePerNight || Math.round(amount / Math.max(1, nights * rooms))),
      currency: String(htl.currency || raw.currency || 'VND'),
      heroPhoto: (htl.heroPhoto || raw.heroPhoto || htl.thumbnailUrl || raw.thumbnailUrl) as string | undefined,
      thumbnailUrl: (htl.thumbnailUrl || raw.thumbnailUrl || htl.heroPhoto || raw.heroPhoto) as string | undefined,
    },
    checkIn: String(raw.checkIn || ''),
    checkOut: String(raw.checkOut || ''),
    guests,
    rooms,
    guestName: String(raw.guestName || guestObj?.fullName || 'Traveler'),
    totalAmount: amount,
    paymentRef: String(raw.paymentRef || ''),
    cardLast4: raw.cardLast4 ? String(raw.cardLast4) : undefined,
    bookedAt: String(raw.bookedAt || new Date().toISOString()),
  };
}

export const useBookingStore = create<BookingState>((set, get) => ({
  flights: [],
  hotels: [],
  trendingDeals: [],
  popularDirectRoutes: [],
  bookedTickets: initialSavedBookings.bookedTickets,
  bookedHotels: initialSavedBookings.bookedHotels,
  isLoadingFlights: false,
  isLoadingDiscovery: false,
  isLoadingHotels: false,
  isLoadingBookings: false,
  error: null,

  fetchBookings: async () => {
    if (!hasActiveSession()) {
      return { bookedTickets: get().bookedTickets, bookedHotels: get().bookedHotels };
    }
    set({ isLoadingBookings: true });
    try {
      const res = (await apiClient.get('/bookings')) as {
        bookedTickets?: Record<string, unknown>[];
        bookedHotels?: Record<string, unknown>[];
      };
      const tickets = Array.isArray(res?.bookedTickets)
        ? res.bookedTickets.map(normalizeServerTicket)
        : [];
      const hotels = Array.isArray(res?.bookedHotels)
        ? res.bookedHotels.map(normalizeServerHotel)
        : [];
      set({ bookedTickets: tickets, bookedHotels: hotels, isLoadingBookings: false });
      savePersistedBookings(useAuthStore.getState().user?.id, tickets, hotels);
      return { bookedTickets: tickets, bookedHotels: hotels };
    } catch {
      set({ isLoadingBookings: false });
      return { bookedTickets: get().bookedTickets, bookedHotels: get().bookedHotels };
    }
  },

  searchFlights: async (params) => {
    set({ isLoadingFlights: true, error: null });
    try {
      const res = (await apiClient.get('/flights/search', { params })) as {
        flights?: UnifiedFlight[];
      };
      const list = Array.isArray(res?.flights) ? res.flights : Array.isArray(res) ? res : [];
      set({ flights: list, isLoadingFlights: false });
      return list;
    } catch (err: unknown) {
      set({ isLoadingFlights: false, error: (err as Error)?.message || 'Flight search failed' });
      return [];
    }
  },

  fetchFlightDiscovery: async (departureDate) => {
    set({ isLoadingDiscovery: true });
    try {
      const res = (await apiClient.get(
        '/flights/discovery',
        departureDate ? { params: { departureDate } } : undefined
      )) as {
        trendingDeals?: FlightDiscoveryDeal[];
        popularDirectRoutes?: PopularDirectRoute[];
        data?: {
          trendingDeals?: FlightDiscoveryDeal[];
          popularDirectRoutes?: PopularDirectRoute[];
        };
      };
      const deals = Array.isArray(res?.trendingDeals)
        ? res.trendingDeals
        : Array.isArray(res?.data?.trendingDeals)
        ? res.data.trendingDeals
        : [];
      const directRoutes = Array.isArray(res?.popularDirectRoutes)
        ? res.popularDirectRoutes
        : Array.isArray(res?.data?.popularDirectRoutes)
        ? res.data.popularDirectRoutes
        : [];
      set({
        trendingDeals: deals,
        popularDirectRoutes: directRoutes,
        isLoadingDiscovery: false,
      });
      return { trendingDeals: deals, popularDirectRoutes: directRoutes };
    } catch {
      set({ isLoadingDiscovery: false });
      return {
        trendingDeals: get().trendingDeals,
        popularDirectRoutes: get().popularDirectRoutes,
      };
    }
  },

  searchHotels: async (params) => {
    set({ isLoadingHotels: true, error: null });
    try {
      const res = (await apiClient.get('/hotels/search', { params })) as {
        hotels?: UnifiedHotel[];
      };
      const list = Array.isArray(res?.hotels) ? res.hotels : Array.isArray(res) ? res : [];
      set({ hotels: list, isLoadingHotels: false });
      return list;
    } catch (err: unknown) {
      set({ isLoadingHotels: false, error: (err as Error)?.message || 'Hotel search failed' });
      return [];
    }
  },

  fetchHotelDetails: async (hotelId) => {
    try {
      return (await apiClient.get(`/hotels/${encodeURIComponent(hotelId)}/details`)) as {
        photos?: string[];
        description?: string;
      };
    } catch {
      return null;
    }
  },

  fetchHotelReviews: async (hotelId) => {
    try {
      return (await apiClient.get(`/hotels/${encodeURIComponent(hotelId)}/reviews`)) as {
        reviews?: unknown[];
        sentiment?: unknown;
      };
    } catch {
      return null;
    }
  },

  recordBookedTicket: (ticket) => {
    const existing = get().bookedTickets;
    const deduped = existing.filter(
      (t) => t.id !== ticket.id && !(ticket.pnr && t.pnr === ticket.pnr)
    );
    const nextTickets = [ticket, ...deduped];
    set({ bookedTickets: nextTickets });
    savePersistedBookings(useAuthStore.getState().user?.id, nextTickets, get().bookedHotels);
    useNotificationStore.getState().createNotification({
      type: 'FLIGHT',
      title: `Flight Confirmed · ${ticket.flight.origin} → ${ticket.flight.destination}`,
      message: `${ticket.flight.airlineName} (${ticket.pnr}) booked successfully.`,
      metadata: { pnr: ticket.pnr, bookingId: ticket.id },
    });

    if (hasActiveSession()) {
      apiClient
        .post('/bookings/flights', {
          pnr: ticket.pnr,
          paymentRef: ticket.paymentRef,
          cardLast4: ticket.cardLast4,
          totalAmount: ticket.totalAmount,
          currency: ticket.flight?.price?.currency || 'VND',
          contactEmail: ticket.passengers?.[0]?.email || useAuthStore.getState().user?.email,
          flight: ticket.flight,
          passengers: ticket.passengers,
          bookedAt: ticket.bookedAt,
        })
        .then((res: unknown) => {
          const saved = (res as { ticket?: Record<string, unknown> })?.ticket;
          if (saved?.id) {
            const normalized = normalizeServerTicket(saved);
            const updated = get().bookedTickets.map((t) =>
              t.id === ticket.id || t.pnr === ticket.pnr ? normalized : t
            );
            set({ bookedTickets: updated });
            savePersistedBookings(useAuthStore.getState().user?.id, updated, get().bookedHotels);
          }
        })
        .catch(() => {});
    }
  },

  recordBookedHotel: (stay) => {
    const existing = get().bookedHotels;
    const deduped = existing.filter(
      (h) => h.id !== stay.id && !(stay.voucherCode && h.voucherCode === stay.voucherCode)
    );
    const nextHotels = [stay, ...deduped];
    set({ bookedHotels: nextHotels });
    savePersistedBookings(useAuthStore.getState().user?.id, get().bookedTickets, nextHotels);
    useNotificationStore.getState().createNotification({
      type: 'HOTEL',
      title: `Hotel Confirmed · ${stay.hotel.name}`,
      message: `Voucher ${stay.voucherCode} (${stay.checkIn} → ${stay.checkOut}) ready.`,
      metadata: { bookingId: stay.id, voucherCode: stay.voucherCode },
    });

    if (hasActiveSession()) {
      apiClient
        .post('/bookings/hotels', {
          voucherCode: stay.voucherCode,
          paymentRef: stay.paymentRef,
          cardLast4: stay.cardLast4,
          checkIn: stay.checkIn,
          checkOut: stay.checkOut,
          guests: stay.guests,
          rooms: stay.rooms,
          guestName: stay.guestName,
          contactEmail: useAuthStore.getState().user?.email,
          totalAmount: stay.totalAmount,
          currency: stay.hotel?.currency || 'VND',
          hotel: stay.hotel,
          bookedAt: stay.bookedAt,
        })
        .then((res: unknown) => {
          const saved = (res as { stay?: Record<string, unknown> })?.stay;
          if (saved?.id) {
            const normalized = normalizeServerHotel(saved);
            const updated = get().bookedHotels.map((h) =>
              h.id === stay.id || h.voucherCode === stay.voucherCode ? normalized : h
            );
            set({ bookedHotels: updated });
            savePersistedBookings(useAuthStore.getState().user?.id, get().bookedTickets, updated);
          }
        })
        .catch(() => {});
    }
  },

  resetBookings: () =>
    set({
      flights: [],
      hotels: [],
      trendingDeals: [],
      popularDirectRoutes: [],
      bookedTickets: [],
      bookedHotels: [],
      isLoadingFlights: false,
      isLoadingDiscovery: false,
      isLoadingHotels: false,
      isLoadingBookings: false,
      error: null,
    }),
}));

registerSessionReset(() => useBookingStore.getState().resetBookings());
