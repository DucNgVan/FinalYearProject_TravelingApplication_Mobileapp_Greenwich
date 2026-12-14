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
  error: string | null;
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
  error: null,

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
    const nextTickets = [ticket, ...get().bookedTickets];
    set({ bookedTickets: nextTickets });
    savePersistedBookings(useAuthStore.getState().user?.id, nextTickets, get().bookedHotels);
    useNotificationStore.getState().createNotification({
      type: 'FLIGHT',
      title: `Flight Confirmed · ${ticket.flight.origin} → ${ticket.flight.destination}`,
      message: `${ticket.flight.airlineName} (${ticket.pnr}) booked successfully.`,
      metadata: { pnr: ticket.pnr, bookingId: ticket.id },
    });
  },

  recordBookedHotel: (stay) => {
    const nextHotels = [stay, ...get().bookedHotels];
    set({ bookedHotels: nextHotels });
    savePersistedBookings(useAuthStore.getState().user?.id, get().bookedTickets, nextHotels);
    useNotificationStore.getState().createNotification({
      type: 'HOTEL',
      title: `Hotel Confirmed · ${stay.hotel.name}`,
      message: `Voucher ${stay.voucherCode} (${stay.checkIn} → ${stay.checkOut}) ready.`,
      metadata: { bookingId: stay.id, voucherCode: stay.voucherCode },
    });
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
      error: null,
    }),
}));

registerSessionReset(() => useBookingStore.getState().resetBookings());
