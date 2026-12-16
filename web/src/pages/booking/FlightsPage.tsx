import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Plane,
  ArrowLeftRight,
  Search,
  CheckCircle2,
  CreditCard,
  X,
  Plus,
  Users,
  Sparkles,
  RefreshCw,
  Flame,
  ArrowRight,
} from 'lucide-react';
import {
  AIRPORT_REGIONS,
  AirportEntry,
  registerDynamicAirports,
  searchLocalAirports,
} from '../../data/airports';
import {
  FlightDiscoveryDeal,
  PopularDirectRoute,
  UnifiedFlight,
  useBookingStore,
} from '../../stores/booking.store';
import {
  usePaymentStore,
  isValidLuhnCard,
  PENDING_VNPAY_BOOKING_KEY,
} from '../../stores/payment.store';
import { useAuthStore } from '../../stores/auth.store';
import { formatVND } from '../../utils/format';
import apiClient from '../../api/client';
import FlightTicketCard from '../../components/booking/FlightTicketCard';

const QUICK_ROUTES = [
  { label: 'SGN ⇄ HAN', origin: 'SGN', originName: 'Ho Chi Minh City', dest: 'HAN', destName: 'Hanoi' },
  { label: 'HAN ⇄ DAD', origin: 'HAN', originName: 'Hanoi', dest: 'DAD', destName: 'Da Nang' },
  { label: 'SGN ⇄ DAD', origin: 'SGN', originName: 'Ho Chi Minh City', dest: 'DAD', destName: 'Da Nang' },
  { label: 'SGN ⇄ SIN', origin: 'SGN', originName: 'Ho Chi Minh City', dest: 'SIN', destName: 'Singapore' },
  { label: 'HAN ⇄ NRT', origin: 'HAN', originName: 'Hanoi', dest: 'NRT', destName: 'Tokyo' },
  { label: 'SGN ⇄ CDG', origin: 'SGN', originName: 'Ho Chi Minh City', dest: 'CDG', destName: 'Paris' },
  { label: 'SGN ⇄ DXB', origin: 'SGN', originName: 'Ho Chi Minh City', dest: 'DXB', destName: 'Dubai' },
];

const FARE_TIERS = [
  { id: 'SAVER', label: 'Economy Saver', multiplier: 1, perks: '1 cabin bag (7kg) · Standard seat' },
  { id: 'FLEX', label: 'Economy Flex', multiplier: 1.15, perks: '1 checked bag (23kg) · Free date change' },
  { id: 'BUSINESS', label: 'Business Class', multiplier: 1.85, perks: 'Lounge access · 2 checked bags · Priority' },
];

const SEAT_ROWS = [1, 2, 3, 4, 8, 9, 10, 11, 12, 14, 15, 16];
const SEAT_COLS = ['A', 'B', 'C', 'D', 'E', 'F'];
const OCCUPIED_SEATS = new Set(['1B', '3C', '8D', '10E', '12C', '14F']);

const FALLBACK_TRENDING_DEALS: FlightDiscoveryDeal[] = [
  {
    id: 'SGN-DAD',
    origin: 'SGN',
    destination: 'DAD',
    city: 'Da Nang',
    airlineCode: 'VN',
    airlineName: 'Vietnam Airlines',
    badgeLabel: 'HOT DEAL',
    durationMinutes: 85,
    stops: 0,
    price: { amount: 1190000, currency: 'VND' },
  },
  {
    id: 'SGN-BKK',
    origin: 'SGN',
    destination: 'BKK',
    city: 'Bangkok',
    airlineCode: 'VJ',
    airlineName: 'VietJet Air',
    badgeLabel: 'SAVE 24%',
    durationMinutes: 95,
    stops: 0,
    price: { amount: 1850000, currency: 'VND' },
  },
  {
    id: 'HAN-PQC',
    origin: 'HAN',
    destination: 'PQC',
    city: 'Phu Quoc',
    airlineCode: 'QH',
    airlineName: 'Bamboo Airways',
    badgeLabel: 'DIRECT NDC',
    durationMinutes: 125,
    stops: 0,
    price: { amount: 1620000, currency: 'VND' },
  },
  {
    id: 'SGN-NRT',
    origin: 'SGN',
    destination: 'NRT',
    city: 'Tokyo',
    airlineCode: 'NH',
    airlineName: 'ANA All Nippon',
    badgeLabel: 'LIVE FARE',
    durationMinutes: 355,
    stops: 0,
    price: { amount: 7490000, currency: 'VND' },
  },
];

const FALLBACK_DIRECT_ROUTES: PopularDirectRoute[] = [
  {
    id: 'direct-SGN-DAD',
    origin: 'SGN',
    destination: 'DAD',
    city: 'Da Nang',
    airlineCode: 'VN',
    durationMinutes: 85,
    price: { amount: 1190000, currency: 'VND' },
  },
  {
    id: 'direct-HAN-DAD',
    origin: 'HAN',
    destination: 'DAD',
    city: 'Da Nang',
    airlineCode: 'VJ',
    durationMinutes: 80,
    price: { amount: 980000, currency: 'VND' },
  },
  {
    id: 'direct-SGN-PQC',
    origin: 'SGN',
    destination: 'PQC',
    city: 'Phu Quoc',
    airlineCode: 'VN',
    durationMinutes: 65,
    price: { amount: 1050000, currency: 'VND' },
  },
  {
    id: 'direct-HAN-SGN',
    origin: 'HAN',
    destination: 'SGN',
    city: 'Ho Chi Minh City',
    airlineCode: 'QH',
    durationMinutes: 130,
    price: { amount: 1380000, currency: 'VND' },
  },
];

const formatDealDuration = (minutes?: number): string => {
  if (!minutes && minutes !== 0) return '1h 30m';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h}h ${m}m`;
};

const formatDealPrice = (priceObj?: { amount: number; currency: string } | number): string => {
  if (!priceObj && priceObj !== 0) return '—';
  const amount = typeof priceObj === 'number' ? priceObj : priceObj.amount ?? 0;
  const currency = typeof priceObj === 'object' ? priceObj?.currency : 'VND';
  if (currency === 'USD' || (amount < 1000 && currency !== 'VND')) {
    return `$${amount}`;
  }
  return formatVND(amount);
};

export default function FlightsPage() {
  const navigate = useNavigate();
  const authUser = useAuthStore((s) => s.user);
  const {
    flights,
    trendingDeals,
    popularDirectRoutes,
    isLoadingFlights,
    isLoadingDiscovery,
    error: bookingError,
    searchFlights,
    fetchFlightDiscovery,
    recordBookedTicket,
  } = useBookingStore();
  const {
    cards,
    fetchCards,
    addCard,
    syncAddCard,
    processCheckoutPayment,
    isProcessing,
  } = usePaymentStore();

  useEffect(() => {
    fetchFlightDiscovery?.().catch(() => {});
    fetchCards?.().catch(() => {});
  }, [fetchFlightDiscovery, fetchCards]);

  const [tripType, setTripType] = useState<'ONE_WAY' | 'ROUND_TRIP'>('ONE_WAY');
  const [originCode, setOriginCode] = useState('SGN');
  const [originQuery, setOriginQuery] = useState('SGN · Ho Chi Minh City');
  const [destCode, setDestCode] = useState('DAD');
  const [destQuery, setDestQuery] = useState('DAD · Da Nang');
  const [activeAirportField, setActiveAirportField] = useState<'origin' | 'dest' | null>(null);
  const [selectedRegion, setSelectedRegion] = useState('ALL');

  const [departDate, setDepartDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    return d.toISOString().slice(0, 10);
  });
  const [returnDate, setReturnDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 18);
    return d.toISOString().slice(0, 10);
  });
  const [passengers, setPassengers] = useState(1);
  const [cabinClass, setCabinClass] = useState('ECONOMY');

  // Filters: maxPrice MUST default to null (never hide 25M-43M VND long-haul flights!)
  const [stopsFilter, setStopsFilter] = useState<'ALL' | 'DIRECT' | 'ONE_STOP'>('ALL');
  const [sortBy, setSortBy] = useState<'PRICE' | 'DURATION'>('PRICE');
  const [maxPrice, setMaxPrice] = useState<number | null>(null);

  // 4-step Checkout Modal State
  const [selectedFlight, setSelectedFlight] = useState<UnifiedFlight | null>(null);
  const [checkoutStep, setCheckoutStep] = useState<1 | 2 | 3 | 4>(1);
  const [fareTier, setFareTier] = useState('SAVER');
  const [passengerName, setPassengerName] = useState(authUser?.fullName || '');
  const [passengerEmail, setPassengerEmail] = useState(authUser?.email || '');
  const [selectedSeat, setSelectedSeat] = useState('12A');
  const [selectedCardId, setSelectedCardId] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<'STRIPE' | 'VNPAY' | 'MOMO'>('STRIPE');
  const [showAddCard, setShowAddCard] = useState(false);
  const [newCardNumber, setNewCardNumber] = useState('');
  const [newCardHolder, setNewCardHolder] = useState(authUser?.fullName || '');
  const [newCardExpiry, setNewCardExpiry] = useState('12/29');
  const [checkoutPayError, setCheckoutPayError] = useState<string | null>(null);
  const [confirmedPnr, setConfirmedPnr] = useState<string | null>(null);

  const airportSuggestions = useMemo(() => {
    const query = activeAirportField === 'origin' ? originQuery : destQuery;
    return searchLocalAirports(query, selectedRegion);
  }, [activeAirportField, originQuery, destQuery, selectedRegion]);

  const handleAirportInput = (field: 'origin' | 'dest', val: string) => {
    setActiveAirportField(field);
    if (field === 'origin') {
      setOriginQuery(val);
    } else {
      setDestQuery(val);
    }
    if (val.trim().length >= 2) {
      apiClient
        .get('/flights/airports', { params: { q: val.trim() } })
        .then((res: unknown) => {
          const list = Array.isArray((res as { airports?: AirportEntry[] })?.airports)
            ? (res as { airports: AirportEntry[] }).airports
            : [];
          if (list.length > 0) registerDynamicAirports(list);
        })
        .catch(() => {});
    }
  };

  const selectAirport = (field: 'origin' | 'dest', entry: AirportEntry) => {
    if (field === 'origin') {
      setOriginCode(entry.code);
      setOriginQuery(`${entry.code} · ${entry.city}`);
    } else {
      setDestCode(entry.code);
      setDestQuery(`${entry.code} · ${entry.city}`);
    }
    setActiveAirportField(null);
  };

  const handleSwapRoute = () => {
    setOriginCode(destCode);
    setDestCode(originCode);
    setOriginQuery(destQuery);
    setDestQuery(originQuery);
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setActiveAirportField(null);
    searchFlights({
      origin: originCode,
      destination: destCode,
      departureDate: departDate,
      passengers,
      cabinClass,
    });
  };

  const filteredFlights = useMemo(() => {
    return flights
      .filter((f) => {
        if (stopsFilter === 'DIRECT' && f.stops > 0) return false;
        if (stopsFilter === 'ONE_STOP' && f.stops !== 1) return false;
        if (maxPrice !== null && Number(f.price?.amount || 0) > maxPrice) return false;
        return true;
      })
      .sort((a, b) =>
        sortBy === 'DURATION'
          ? (a.durationMinutes || 0) - (b.durationMinutes || 0)
          : (a.price?.amount || 0) - (b.price?.amount || 0)
      );
  }, [flights, stopsFilter, sortBy, maxPrice]);

  const openCheckout = (flight: UnifiedFlight) => {
    setSelectedFlight(flight);
    setCheckoutStep(1);
    setFareTier('SAVER');
    setPassengerName(authUser?.fullName || '');
    setPassengerEmail(authUser?.email || '');
    setSelectedSeat('12A');
    const defaultCard = cards.find((c) => c.isDefault) || cards[0];
    setSelectedCardId(defaultCard?.id || '');
    setConfirmedPnr(null);
  };

  const activeTier = FARE_TIERS.find((t) => t.id === fareTier) || FARE_TIERS[0];
  const seatFee = Number(selectedSeat.replace(/\D/g, '')) <= 4 ? 450000 : 120000;
  const computedTotal = selectedFlight
    ? Math.round(Number(selectedFlight.price?.amount || 0) * activeTier.multiplier * passengers + seatFee)
    : 0;

  const handleConfirmFlightPayment = async () => {
    if (!selectedFlight) return;
    setCheckoutPayError(null);
    const chosenCard = cards.find((c) => c.id === selectedCardId) || cards[0];
    try {
      const payRes = await processCheckoutPayment({
        bookingType: 'FLIGHT',
        amount: computedTotal,
        currency: selectedFlight.price?.currency || 'VND',
        paymentMethod,
        cardLast4: paymentMethod === 'VNPAY' ? undefined : chosenCard?.last4,
        description: `${selectedFlight.airlineName} ${selectedFlight.origin} to ${selectedFlight.destination}`,
      });

      const pnr = `NX${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
      const ticketDraft = {
        id: `tkt-${Date.now()}`,
        pnr,
        flight: selectedFlight,
        passengers: [
          {
            fullName: passengerName || authUser?.fullName || 'Traveler',
            email: passengerEmail || authUser?.email,
            seat: selectedSeat,
          },
        ],
        totalAmount: computedTotal,
        paymentRef: payRes.transactionReference,
        cardLast4: paymentMethod === 'VNPAY' ? undefined : chosenCard?.last4,
        bookedAt: new Date().toISOString(),
      };

      if (payRes.status === 'REDIRECT_REQUIRED' && payRes.checkoutUrl) {
        try {
          sessionStorage.setItem(
            PENDING_VNPAY_BOOKING_KEY,
            JSON.stringify({ kind: 'FLIGHT', payload: ticketDraft })
          );
        } catch {
          // ignore
        }
        window.location.assign(payRes.checkoutUrl);
        return;
      }

      recordBookedTicket(ticketDraft);
      setConfirmedPnr(pnr);
    } catch (err: unknown) {
      setCheckoutPayError((err as Error)?.message || 'Payment failed. Please try again.');
    }
  };

  const handleSelectQuickRoute = (route: (typeof QUICK_ROUTES)[number]) => {
    setOriginCode(route.origin);
    setDestCode(route.dest);
    setOriginQuery(`${route.origin} · ${route.originName}`);
    setDestQuery(`${route.dest} · ${route.destName}`);
    setActiveAirportField(null);
    searchFlights({
      origin: route.origin,
      destination: route.dest,
      departureDate: departDate,
      passengers,
      cabinClass,
    });
  };

  const resolveCityLabel = (code: string, fallbackCity?: string): string => {
    if (fallbackCity) return `${code} · ${fallbackCity}`;
    const matched = searchLocalAirports(code, 'ALL').find((a) => a.code === code);
    return matched ? `${code} · ${matched.city}` : code;
  };

  const handleSelectTrendingDeal = (deal: FlightDiscoveryDeal) => {
    const destCodeVal = deal.destination;
    const targetDate = deal.departureDate || departDate;
    setOriginCode(deal.origin);
    setDestCode(destCodeVal);
    setOriginQuery(resolveCityLabel(deal.origin));
    setDestQuery(resolveCityLabel(destCodeVal, deal.city));
    if (deal.departureDate) setDepartDate(deal.departureDate);
    setActiveAirportField(null);
    searchFlights({
      origin: deal.origin,
      destination: destCodeVal,
      departureDate: targetDate,
      passengers,
      cabinClass,
    });
  };

  const handleSelectPopularRoute = (route: PopularDirectRoute) => {
    const destCodeVal = route.destination || route.dest || 'DAD';
    const targetDate = route.departureDate || departDate;
    setOriginCode(route.origin);
    setDestCode(destCodeVal);
    setOriginQuery(resolveCityLabel(route.origin));
    setDestQuery(resolveCityLabel(destCodeVal, route.city));
    if (route.departureDate) setDepartDate(route.departureDate);
    setActiveAirportField(null);
    searchFlights({
      origin: route.origin,
      destination: destCodeVal,
      departureDate: targetDate,
      passengers,
      cabinClass,
    });
  };

  const visibleTrendingDeals =
    trendingDeals.length > 0 ? trendingDeals : isLoadingDiscovery ? [] : FALLBACK_TRENDING_DEALS;
  const visibleDirectRoutes =
    popularDirectRoutes.length > 0
      ? popularDirectRoutes
      : isLoadingDiscovery
      ? []
      : FALLBACK_DIRECT_ROUTES;

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      {/* 1:1 Mobile FlightSearchScreen Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            BOOKING
          </p>
          <h1 className="text-2xl font-black tracking-tight text-[#0E1B2C] dark:text-white">
            Find Flights
          </h1>
        </div>
        <div className="inline-flex rounded-full bg-white dark:bg-[#1C1D21] p-1 border border-[#E3E6E0] dark:border-[#2A2D35] self-start sm:self-auto">
          {(['ONE_WAY', 'ROUND_TRIP'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setTripType(mode)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-extrabold transition ${
                tripType === mode
                  ? 'bg-[#0E1B2C] text-white dark:bg-white dark:text-[#0E1B2C]'
                  : 'text-slate-500'
              }`}
            >
              {mode === 'ONE_WAY' ? 'One-Way' : 'Round-Trip'}
            </button>
          ))}
        </div>
      </div>

      {/* Horizontal International Quick Route Chips (1:1 Mobile) */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {QUICK_ROUTES.map((route) => {
          const active = originCode === route.origin && destCode === route.dest;
          return (
            <button
              key={route.label}
              type="button"
              data-testid={`web-flight-quick-route-${route.origin}-${route.dest}`}
              onClick={() => handleSelectQuickRoute(route)}
              className={`px-3.5 py-2 rounded-full text-xs font-extrabold whitespace-nowrap border transition ${
                active
                  ? 'bg-[#0E1B2C] text-white border-[#0E1B2C] dark:bg-white dark:text-[#0E1B2C]'
                  : 'bg-white dark:bg-[#1C1D21] border-[#E3E6E0] dark:border-[#2A2D35] text-slate-700 dark:text-slate-300'
              }`}
            >
              {route.label}
            </button>
          );
        })}
      </div>

      {/* Search Card */}
      <form onSubmit={handleSearch} className="nx-card p-5 space-y-4">

        {/* Route Inputs */}
        <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-2.5 items-end relative">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              From (Origin Airport)
            </label>
            <input
              type="text"
              data-testid="web-flight-origin-input"
              value={originQuery}
              onFocus={() => setActiveAirportField('origin')}
              onChange={(e) => handleAirportInput('origin', e.target.value)}
              placeholder="City or IATA (e.g. Zurich, ZRH, SGN)"
              className="w-full h-11 px-3.5 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] text-sm font-bold"
            />
          </div>

          <button
            type="button"
            onClick={handleSwapRoute}
            aria-label="Swap origin and destination"
            className="h-11 w-11 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-white dark:bg-[#1C1D21] flex items-center justify-center hover:bg-slate-100 mx-auto"
          >
            <ArrowLeftRight className="w-4 h-4 text-[#0B7A75]" />
          </button>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              To (Destination Airport)
            </label>
            <input
              type="text"
              data-testid="web-flight-dest-input"
              value={destQuery}
              onFocus={() => setActiveAirportField('dest')}
              onChange={(e) => handleAirportInput('dest', e.target.value)}
              placeholder="City or IATA (e.g. Da Nang, DAD, NRT)"
              className="w-full h-11 px-3.5 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] text-sm font-bold"
            />
          </div>
        </div>

        {/* Live Global Airport Selector Panel */}
        {activeAirportField && (
          <div className="rounded-2xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 overflow-x-auto">
                {AIRPORT_REGIONS.map((reg) => (
                  <button
                    key={reg.id}
                    type="button"
                    onClick={() => setSelectedRegion(reg.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold whitespace-nowrap ${
                      selectedRegion === reg.id
                        ? 'bg-[#0B7A75] text-white'
                        : 'bg-white dark:bg-[#1C1D21] text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {reg.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setActiveAirportField(null)}
                className="text-xs font-bold text-slate-500 hover:text-slate-800"
              >
                Done
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-56 overflow-y-auto">
              {airportSuggestions.map((entry) => (
                <button
                  key={entry.code}
                  type="button"
                  onClick={() => selectAirport(activeAirportField, entry)}
                  className="text-left p-2.5 rounded-xl bg-white dark:bg-[#1C1D21] border border-[#E3E6E0] dark:border-[#2A2D35] hover:border-[#0B7A75] transition"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold">{entry.city}</span>
                    <span className="font-mono text-xs font-black text-[#0B7A75]">{entry.code}</span>
                  </div>
                  <div className="text-[10px] text-slate-500 truncate">
                    {entry.airportName} · {entry.country}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Dates, Passengers, Cabin & Submit */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5 items-end">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Depart
            </label>
            <input
              type="date"
              value={departDate}
              onChange={(e) => setDepartDate(e.target.value)}
              className="w-full h-11 px-3 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] text-xs font-bold"
            />
          </div>
          {tripType === 'ROUND_TRIP' && (
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                Return
              </label>
              <input
                type="date"
                value={returnDate}
                onChange={(e) => setReturnDate(e.target.value)}
                className="w-full h-11 px-3 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] text-xs font-bold"
              />
            </div>
          )}
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Passengers
            </label>
            <select
              value={passengers}
              onChange={(e) => setPassengers(Number(e.target.value))}
              className="w-full h-11 px-3 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] text-xs font-bold"
            >
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <option key={n} value={n}>
                  {n} {n === 1 ? 'Adult' : 'Adults'}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Cabin
            </label>
            <select
              value={cabinClass}
              onChange={(e) => setCabinClass(e.target.value)}
              className="w-full h-11 px-3 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] text-xs font-bold"
            >
              <option value="ECONOMY">Economy</option>
              <option value="PREMIUM_ECONOMY">Premium Economy</option>
              <option value="BUSINESS">Business</option>
              <option value="FIRST">First Class</option>
            </select>
          </div>
          <button
            type="submit"
            disabled={isLoadingFlights}
            className="col-span-2 md:col-span-1 h-11 px-4 rounded-xl bg-[#0E1B2C] hover:bg-[#16273E] dark:bg-white dark:text-[#0E1B2C] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition"
          >
            <Search className="w-4 h-4" />
            <span>{isLoadingFlights ? 'Searching...' : 'Search Flights'}</span>
          </button>
        </div>
      </form>

      {/* Filter & Sort Strip (shown once search results exist, matching Mobile) */}
      {bookingError && (
        <div className="rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 px-4 py-3 text-xs font-bold text-red-700 dark:text-red-300">
          {bookingError}
        </div>
      )}
      {flights.length > 0 && !isLoadingFlights && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            {(['ALL', 'DIRECT', 'ONE_STOP'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStopsFilter(s)}
                className={`px-3 py-1.5 rounded-full text-xs font-extrabold border ${
                  stopsFilter === s
                    ? 'bg-[#0E1B2C] text-white border-[#0E1B2C] dark:bg-white dark:text-[#0E1B2C]'
                    : 'bg-white dark:bg-[#1C1D21] border-[#E3E6E0] dark:border-[#2A2D35] text-slate-600 dark:text-slate-300'
                }`}
              >
                {s === 'ALL' ? 'All Stops' : s === 'DIRECT' ? 'Direct Only' : '1 Stop'}
              </button>
            ))}
            {maxPrice !== null && (
              <button
                type="button"
                onClick={() => setMaxPrice(null)}
                className="px-3 py-1.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800"
              >
                Max {formatVND(maxPrice)} ×
              </button>
            )}
          </div>
          <div className="flex items-center gap-2 text-xs font-bold">
            <span className="text-slate-500">Sort:</span>
            <button
              type="button"
              onClick={() => setSortBy('PRICE')}
              className={`px-2.5 py-1 rounded-lg ${sortBy === 'PRICE' ? 'bg-[#0B7A75] text-white' : 'bg-white dark:bg-[#1C1D21]'}`}
            >
              Cheapest
            </button>
            <button
              type="button"
              onClick={() => setSortBy('DURATION')}
              className={`px-2.5 py-1 rounded-lg ${sortBy === 'DURATION' ? 'bg-[#0B7A75] text-white' : 'bg-white dark:bg-[#1C1D21]'}`}
            >
              Fastest
            </button>
          </div>
        </div>
      )}

      {/* Flight Results OR Pre-Search Live Discovery (Trending Deals & Popular Direct Routes — 1:1 Mobile) */}
      {isLoadingFlights ? (
        <div className="space-y-3" data-testid="web-flights-loading-skeleton">
          {[1, 2, 3].map((idx) => (
            <div
              key={`flt-skel-${idx}`}
              className="nx-card p-5 animate-pulse flex items-center justify-between gap-4"
            >
              <div className="space-y-2.5 flex-1">
                <div className="h-3.5 w-32 rounded bg-slate-200 dark:bg-slate-800" />
                <div className="h-6 w-52 rounded bg-slate-200 dark:bg-slate-800" />
                <div className="h-3 w-40 rounded bg-slate-100 dark:bg-slate-800/70" />
              </div>
              <div className="h-9 w-28 rounded-xl bg-slate-200 dark:bg-slate-800" />
            </div>
          ))}
        </div>
      ) : flights.length > 0 && filteredFlights.length === 0 ? (
        <div className="nx-card p-10 text-center space-y-3">
          <Plane className="w-9 h-9 text-slate-300 mx-auto" />
          <h3 className="text-base font-extrabold text-[#0E1B2C] dark:text-white">
            No flights matching your filter criteria
          </h3>
          <button
            type="button"
            onClick={() => {
              setStopsFilter('ALL');
              setMaxPrice(null);
            }}
            className="px-4 h-9 rounded-xl bg-[#0B7A75] text-white text-xs font-extrabold"
          >
            Reset Filters
          </button>
        </div>
      ) : filteredFlights.length > 0 ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400 px-1">
            <span>Available flights</span>
            <span>{filteredFlights.length} results</span>
          </div>
          {filteredFlights.map((flight) => (
            <FlightTicketCard key={flight.id} flight={flight} onSelect={openCheckout} />
          ))}
        </div>
      ) : (
        <div className="space-y-6 pt-1">
          {/* Section 1: Trending Flight Deals / Hot Deals (Mini Boarding-Pass Cards) */}
          <section data-testid="web-trending-flight-deals" className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-lg bg-[#0E1B2C] dark:bg-[#1E293B] text-white flex items-center justify-center">
                  <Flame className="w-3.5 h-3.5 text-amber-400" />
                </span>
                <div>
                  <h2 className="text-base font-black tracking-tight text-[#0E1B2C] dark:text-white">
                    Trending Flight Deals
                  </h2>
                  <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Hot deals &amp; live lowest fares · click any card to search instantly
                  </p>
                </div>
              </div>
              <button
                type="button"
                data-testid="web-refresh-discovery-btn"
                onClick={() => fetchFlightDiscovery?.()}
                disabled={isLoadingDiscovery}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white dark:bg-[#1C1D21] border border-[#E3E6E0] dark:border-[#2A2D35] text-[11px] font-extrabold tracking-wide text-[#0E1B2C] dark:text-white hover:border-[#0B7A75] transition"
              >
                <RefreshCw className={`w-3 h-3 text-[#0B7A75] ${isLoadingDiscovery ? 'animate-spin' : ''}`} />
                <span>LIVE NDC</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {visibleTrendingDeals.length === 0
                ? [1, 2, 3, 4].map((idx) => (
                    <div
                      key={`skel-deal-${idx}`}
                      className="rounded-2xl overflow-hidden border border-[#E3E6E0] dark:border-[#2A2D35] bg-white dark:bg-[#1C1D21] animate-pulse"
                    >
                      <div className="h-10 bg-[#0E1B2C] dark:bg-[#0B131F] px-4 flex items-center justify-between">
                        <div className="h-3 w-24 rounded bg-white/20" />
                        <div className="h-4 w-16 rounded-full bg-white/25" />
                      </div>
                      <div className="p-4 space-y-3">
                        <div className="h-6 w-40 rounded bg-slate-200 dark:bg-slate-800" />
                        <div className="h-3 w-32 rounded bg-slate-100 dark:bg-slate-800/70" />
                        <div className="pt-3 border-t border-dashed border-slate-200 dark:border-slate-700 flex justify-between">
                          <div className="h-3.5 w-20 rounded bg-slate-200 dark:bg-slate-800" />
                          <div className="h-4 w-24 rounded bg-slate-200 dark:bg-slate-800" />
                        </div>
                      </div>
                    </div>
                  ))
                : visibleTrendingDeals.map((deal) => {
                    const dealKey = deal.id || `${deal.origin}-${deal.destination}`;
                    const badgeText = deal.badgeLabel || 'HOT DEAL';
                    const isHotBadge =
                      badgeText.toUpperCase().includes('HOT') ||
                      badgeText.toUpperCase().includes('SAVE');
                    return (
                      <button
                        key={dealKey}
                        type="button"
                        data-testid={`web-trending-deal-card-${dealKey}`}
                        onClick={() => handleSelectTrendingDeal(deal)}
                        className="group text-left rounded-2xl overflow-hidden border border-[#E3E6E0] dark:border-[#2A2D35] bg-white dark:bg-[#1C1D21] hover:border-[#0B7A75] hover:shadow-md transition-all focus:outline-none focus:ring-2 focus:ring-[#0B7A75]/40"
                      >
                        {/* 1. Boarding-Pass Midnight Header Strip */}
                        <div className="bg-[#0E1B2C] dark:bg-[#0B131F] px-4 py-2.5 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            {deal.airlineLogo ? (
                              <img
                                src={deal.airlineLogo}
                                alt={deal.airlineName || deal.airlineCode || 'Airline'}
                                className="w-5 h-5 rounded bg-white object-contain p-0.5 shrink-0"
                              />
                            ) : (
                              <span className="w-5 h-5 rounded bg-white/15 text-white text-[10px] font-black font-mono flex items-center justify-center shrink-0">
                                {deal.airlineCode || 'VN'}
                              </span>
                            )}
                            <span className="text-xs font-bold text-white/95 truncate">
                              {deal.airlineName || 'Partner Carrier'}
                            </span>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-black tracking-wider uppercase shrink-0 ${
                              isHotBadge
                                ? 'bg-[#0B7A75] text-white'
                                : 'bg-white/15 text-white'
                            }`}
                          >
                            {badgeText}
                          </span>
                        </div>

                        {/* 2. Route & Flight Track Body */}
                        <div className="px-4 pt-4 pb-3 space-y-2">
                          <div className="flex items-center justify-between gap-3">
                            <span className="font-mono text-xl font-black tracking-tight text-[#0E1B2C] dark:text-white">
                              {deal.origin}
                            </span>
                            <div className="flex-1 flex items-center gap-1.5">
                              <span className="flex-1 border-t border-dashed border-slate-300 dark:border-slate-700" />
                              <Plane className="w-3.5 h-3.5 text-[#0B7A75] shrink-0 group-hover:translate-x-0.5 transition-transform" />
                              <span className="flex-1 border-t border-dashed border-slate-300 dark:border-slate-700" />
                            </div>
                            <span className="font-mono text-xl font-black tracking-tight text-[#0E1B2C] dark:text-white">
                              {deal.destination}
                            </span>
                          </div>
                          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 truncate">
                            {deal.city || deal.destination} · {formatDealDuration(deal.durationMinutes)} ·{' '}
                            {deal.stops === 0 || deal.stops === undefined
                              ? 'Direct'
                              : `${deal.stops} stop`}
                          </p>
                        </div>

                        {/* 3. Perforated Ticket Divider with Side Cutouts */}
                        <div className="relative flex items-center px-3">
                          <span className="w-3 h-3 -ml-4.5 rounded-full bg-[#F5F6F2] dark:bg-[#121316] border-r border-[#E3E6E0] dark:border-[#2A2D35]" />
                          <span className="flex-1 border-t border-dashed border-slate-200 dark:border-slate-700/80" />
                          <span className="w-3 h-3 -mr-4.5 rounded-full bg-[#F5F6F2] dark:bg-[#121316] border-l border-[#E3E6E0] dark:border-[#2A2D35]" />
                        </div>

                        {/* 4. Ticket Stub Lowest Fare Footer */}
                        <div className="px-4 py-3 flex items-end justify-between gap-2">
                          <div>
                            <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                              LOWEST FARE
                            </p>
                            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                              {deal.departureDate || departDate}
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="font-mono text-base font-black text-[#0E1B2C] dark:text-white group-hover:text-[#0B7A75] transition-colors">
                              {formatDealPrice(deal.price)}
                            </p>
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-extrabold text-[#0B7A75]">
                              Search deals <ArrowRight className="w-3 h-3" />
                            </span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
            </div>
          </section>

          {/* Section 2: Popular Direct Routes (NON-STOP Matrix) */}
          <section data-testid="web-popular-direct-routes" className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-lg bg-[#0E1B2C] dark:bg-[#1E293B] text-white flex items-center justify-center">
                  <Sparkles className="w-3.5 h-3.5 text-teal-300" />
                </span>
                <div>
                  <h2 className="text-base font-black tracking-tight text-[#0E1B2C] dark:text-white">
                    Popular Direct Routes
                  </h2>
                  <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Fastest non-stop corridors with instant availability
                  </p>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-white dark:bg-[#1C1D21] border border-[#E3E6E0] dark:border-[#2A2D35] text-[10px] font-black tracking-wider text-slate-600 dark:text-slate-300">
                NON-STOP
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {visibleDirectRoutes.length === 0
                ? [1, 2, 3, 4].map((idx) => (
                    <div
                      key={`skel-direct-${idx}`}
                      className="rounded-2xl p-4 border border-[#E3E6E0] dark:border-[#2A2D35] bg-white dark:bg-[#1C1D21] animate-pulse space-y-2.5"
                    >
                      <div className="h-4 w-24 rounded bg-slate-200 dark:bg-slate-800" />
                      <div className="h-3 w-20 rounded bg-slate-100 dark:bg-slate-800/70" />
                      <div className="h-4 w-28 rounded bg-slate-200 dark:bg-slate-800 mt-3" />
                    </div>
                  ))
                : visibleDirectRoutes.map((route) => {
                    const destCodeVal = route.destination || route.dest || 'DAD';
                    const routeKey = route.id || `direct-${route.origin}-${destCodeVal}`;
                    return (
                      <button
                        key={routeKey}
                        type="button"
                        data-testid={`web-popular-direct-card-${route.origin}-${destCodeVal}`}
                        onClick={() => handleSelectPopularRoute(route)}
                        className="group text-left rounded-2xl p-4 border border-[#E3E6E0] dark:border-[#2A2D35] bg-white dark:bg-[#1C1D21] hover:border-[#0B7A75] hover:shadow-sm transition-all space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-sm font-black text-[#0E1B2C] dark:text-white">
                            {route.origin} ⇄ {destCodeVal}
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-[#0E1B2C] dark:bg-white text-white dark:text-[#0E1B2C] text-[9px] font-black tracking-wider">
                            NON-STOP
                          </span>
                        </div>

                        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 truncate">
                          {route.city || destCodeVal} · {formatDealDuration(route.durationMinutes)}
                        </p>

                        <div className="pt-2.5 border-t border-[#E3E6E0] dark:border-[#2A2D35] flex items-center justify-between gap-2">
                          <span className="font-mono text-[11px] font-bold text-slate-400">
                            {route.airlineCode || 'NDC'}
                          </span>
                          <span className="font-mono text-xs font-black text-[#0E1B2C] dark:text-white group-hover:text-[#0B7A75] transition-colors">
                            {formatDealPrice(route.price)}
                          </span>
                        </div>
                      </button>
                    );
                  })}
            </div>
          </section>
        </div>
      )}

      {/* 4-Step Flight Checkout Modal */}
      {selectedFlight && (
        <div
          data-testid="web-flight-checkout-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
          onClick={() => setSelectedFlight(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto nx-card p-6 space-y-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-extrabold uppercase tracking-wider text-[#0B7A75]">
                  {selectedFlight.airlineName} · {selectedFlight.flightNumber}
                </p>
                <h2 className="text-lg font-extrabold">
                  {selectedFlight.origin} → {selectedFlight.destination} Checkout
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedFlight(null)}
                className="w-8 h-8 rounded-full bg-slate-100 dark:bg-[#2A2D35] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {confirmedPnr ? (
              <div className="py-6 text-center space-y-4">
                <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
                <div>
                  <h3 className="text-xl font-extrabold">E-Ticket &amp; Boarding Pass Issued!</h3>
                  <p className="text-xs text-slate-500 mt-1">
                    PNR Reference: <span className="font-mono font-black text-[#0E1B2C] dark:text-white">{confirmedPnr}</span> · Seat {selectedSeat}
                  </p>
                </div>
                <div className="max-w-sm mx-auto rounded-2xl bg-[#0E1B2C] text-white p-4 text-left space-y-2">
                  <div className="flex justify-between text-xs font-bold text-emerald-300">
                    <span>{selectedFlight.airlineName}</span>
                    <span className="font-mono">{confirmedPnr}</span>
                  </div>
                  <div className="flex items-center justify-between text-2xl font-black font-mono">
                    <span>{selectedFlight.origin}</span>
                    <Plane className="w-5 h-5 text-emerald-400" />
                    <span>{selectedFlight.destination}</span>
                  </div>
                  <div className="flex justify-between text-xs text-slate-300 pt-2 border-t border-white/15">
                    <span>{passengerName || authUser?.fullName}</span>
                    <span>Seat {selectedSeat} · {formatVND(computedTotal)}</span>
                  </div>
                </div>
                <div className="flex justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedFlight(null);
                      navigate('/profile?modal=tickets');
                    }}
                    className="px-5 h-10 rounded-xl bg-[#0B7A75] text-white text-xs font-extrabold"
                  >
                    View My Tickets
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedFlight(null)}
                    className="px-4 h-10 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] text-xs font-bold"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* Stepper */}
                <div className="grid grid-cols-4 gap-2 text-[11px] font-extrabold">
                  {['1. Fare', '2. Passenger', '3. A321 Seat', '4. Payment'].map((label, idx) => {
                    const stepNum = (idx + 1) as 1 | 2 | 3 | 4;
                    return (
                      <div
                        key={label}
                        className={`text-center py-2 rounded-xl border ${
                          checkoutStep === stepNum
                            ? 'bg-[#0E1B2C] text-white border-[#0E1B2C] dark:bg-white dark:text-[#0E1B2C]'
                            : checkoutStep > stepNum
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 border-emerald-200'
                            : 'bg-[#F5F6F2] dark:bg-[#121316] text-slate-400 border-transparent'
                        }`}
                      >
                        {label}
                      </div>
                    );
                  })}
                </div>

                {/* Step 1: Fare */}
                {checkoutStep === 1 && (
                  <div className="space-y-2.5">
                    {FARE_TIERS.map((tier) => (
                      <button
                        key={tier.id}
                        type="button"
                        onClick={() => setFareTier(tier.id)}
                        className={`w-full text-left p-4 rounded-2xl border flex items-center justify-between transition ${
                          fareTier === tier.id
                            ? 'border-[#0B7A75] bg-emerald-50/50 dark:bg-emerald-950/20'
                            : 'border-[#E3E6E0] dark:border-[#2A2D35]'
                        }`}
                      >
                        <div>
                          <div className="text-sm font-extrabold">{tier.label}</div>
                          <div className="text-xs text-slate-500 mt-0.5">{tier.perks}</div>
                        </div>
                        <div className="font-mono text-sm font-extrabold text-[#0B7A75]">
                          {formatVND(Number(selectedFlight.price?.amount || 0) * tier.multiplier)}
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {/* Step 2: Passengers */}
                {checkoutStep === 2 && (
                  <div className="space-y-3">
                    <div className="flex items-center gap-2 text-xs font-bold text-[#0B7A75]">
                      <Users className="w-4 h-4" /> Auto-synced from your Nomadix profile
                    </div>
                    <div>
                      <label className="block text-xs font-bold mb-1">Full Name (as on Passport)</label>
                      <input
                        type="text"
                        value={passengerName}
                        onChange={(e) => setPassengerName(e.target.value)}
                        className="w-full h-11 px-3.5 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] text-sm font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold mb-1">E-Ticket Delivery Email</label>
                      <input
                        type="email"
                        value={passengerEmail}
                        onChange={(e) => setPassengerEmail(e.target.value)}
                        className="w-full h-11 px-3.5 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] text-sm font-semibold"
                      />
                    </div>
                  </div>
                )}

                {/* Step 3: Airbus A321 Seat Map */}
                {checkoutStep === 3 && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span>Airbus A321 Cabin · Selected: <strong className="font-mono text-[#0B7A75]">{selectedSeat}</strong></span>
                      <span className="text-slate-500">Seat Fee: {formatVND(seatFee)}</span>
                    </div>
                    <div
                      data-testid="web-seat-map-grid"
                      className="rounded-2xl bg-[#F5F6F2] dark:bg-[#121316] p-4 border border-[#E3E6E0] dark:border-[#2A2D35] space-y-2 max-h-64 overflow-y-auto"
                    >
                      {SEAT_ROWS.map((row) => (
                        <div key={row} className="grid grid-cols-7 gap-1.5 items-center text-center">
                          {SEAT_COLS.slice(0, 3).map((col) => {
                            const code = `${row}${col}`;
                            const taken = OCCUPIED_SEATS.has(code);
                            const active = selectedSeat === code;
                            return (
                              <button
                                key={code}
                                type="button"
                                data-testid={`web-seat-${code}`}
                                disabled={taken}
                                onClick={() => setSelectedSeat(code)}
                                className={`h-8 rounded-lg font-mono text-[11px] font-extrabold transition ${
                                  taken
                                    ? 'bg-slate-200 dark:bg-slate-800 text-slate-400 cursor-not-allowed'
                                    : active
                                    ? 'bg-[#0B7A75] text-white shadow-sm'
                                    : 'bg-white dark:bg-[#1C1D21] border border-[#E3E6E0] dark:border-[#2A2D35] hover:border-[#0B7A75]'
                                }`}
                              >
                                {code}
                              </button>
                            );
                          })}
                          <span className="text-[10px] font-mono font-bold text-slate-400">{row}</span>
                          {SEAT_COLS.slice(3).map((col) => {
                            const code = `${row}${col}`;
                            const taken = OCCUPIED_SEATS.has(code);
                            const active = selectedSeat === code;
                            return (
                              <button
                                key={code}
                                type="button"
                                data-testid={`web-seat-${code}`}
                                disabled={taken}
                                onClick={() => setSelectedSeat(code)}
                                className={`h-8 rounded-lg font-mono text-[11px] font-extrabold transition ${
                                  taken
                                    ? 'bg-slate-200 dark:bg-slate-800 text-slate-400 cursor-not-allowed'
                                    : active
                                    ? 'bg-[#0B7A75] text-white shadow-sm'
                                    : 'bg-white dark:bg-[#1C1D21] border border-[#E3E6E0] dark:border-[#2A2D35] hover:border-[#0B7A75]'
                                }`}
                              >
                                {code}
                              </button>
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Step 4: Payment & Real Saved Cards */}
                {checkoutStep === 4 && (
                  <div className="space-y-4">
                    <div className="flex gap-2">
                      {(['STRIPE', 'VNPAY', 'MOMO'] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setPaymentMethod(m)}
                          className={`flex-1 py-2 rounded-xl text-xs font-extrabold border ${
                            paymentMethod === m
                              ? 'border-[#0B7A75] bg-emerald-50/50 dark:bg-emerald-950/30 text-[#0B7A75]'
                              : 'border-[#E3E6E0] dark:border-[#2A2D35]'
                          }`}
                        >
                          {m === 'STRIPE' ? 'Saved Card / Stripe' : m}
                        </button>
                      ))}
                    </div>

                    {paymentMethod === 'STRIPE' && (
                      <div className="space-y-2">
                        {cards.map((card) => (
                          <button
                            key={card.id}
                            type="button"
                            onClick={() => setSelectedCardId(card.id)}
                            className={`w-full p-3.5 rounded-xl border flex items-center justify-between text-left ${
                              selectedCardId === card.id || (!selectedCardId && card.isDefault)
                                ? 'border-[#0B7A75] bg-emerald-50/40 dark:bg-emerald-950/20'
                                : 'border-[#E3E6E0] dark:border-[#2A2D35]'
                            }`}
                          >
                            <div className="flex items-center gap-3">
                              <CreditCard className="w-5 h-5 text-[#0B7A75]" />
                              <div>
                                <div className="text-xs font-extrabold">
                                  {card.brand} •••• {card.last4}
                                </div>
                                <div className="text-[11px] text-slate-500">{card.holderName}</div>
                              </div>
                            </div>
                            {card.isDefault && (
                              <span className="text-[10px] font-extrabold text-[#0B7A75]">Default</span>
                            )}
                          </button>
                        ))}

                        {!showAddCard ? (
                          <button
                            type="button"
                            onClick={() => setShowAddCard(true)}
                            className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#0B7A75]"
                          >
                            <Plus className="w-3.5 h-3.5" /> Add Payment Card
                          </button>
                        ) : (
                          <div className="p-3 rounded-xl bg-[#F5F6F2] dark:bg-[#121316] space-y-2">
                            <input
                              type="text"
                              value={newCardNumber}
                              onChange={(e) => setNewCardNumber(e.target.value)}
                              placeholder="Card number (e.g. 4242 4242 4242 4242)"
                              className="w-full h-9 px-3 rounded-lg border border-[#E3E6E0] dark:border-[#2A2D35] bg-white dark:bg-[#1C1D21] text-xs"
                            />
                            <input
                              type="text"
                              value={newCardHolder}
                              onChange={(e) => setNewCardHolder(e.target.value)}
                              placeholder="Cardholder Name"
                              className="w-full h-9 px-3 rounded-lg border border-[#E3E6E0] dark:border-[#2A2D35] bg-white dark:bg-[#1C1D21] text-xs"
                            />
                            <input
                              type="text"
                              value={newCardExpiry}
                              onChange={(e) => setNewCardExpiry(e.target.value)}
                              placeholder="Expiry (MM/YY)"
                              maxLength={5}
                              className="w-full h-9 px-3 rounded-lg border border-[#E3E6E0] dark:border-[#2A2D35] bg-white dark:bg-[#1C1D21] text-xs"
                            />
                            <button
                              type="button"
                              onClick={async () => {
                                const candidate = newCardNumber.trim() || '4242424242424242';
                                if (!isValidLuhnCard(candidate)) {
                                  setCheckoutPayError('Invalid card number (Luhn check failed).');
                                  return;
                                }
                                setCheckoutPayError(null);
                                try {
                                  const created =
                                    typeof syncAddCard === 'function'
                                      ? await syncAddCard({
                                          number: candidate,
                                          holderName: newCardHolder || 'TRAVELER',
                                          expiry: newCardExpiry || '12/29',
                                        })
                                      : addCard({
                                          number: candidate,
                                          holderName: newCardHolder || 'TRAVELER',
                                          expiry: newCardExpiry || '12/29',
                                        });
                                  setSelectedCardId(created.id);
                                  setShowAddCard(false);
                                  setNewCardNumber('');
                                } catch (err: unknown) {
                                  setCheckoutPayError((err as Error)?.message || 'Unable to save card.');
                                }
                              }}
                              className="px-3 py-1.5 rounded-lg bg-[#0E1B2C] text-white text-xs font-bold"
                            >
                              Save Card
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {paymentMethod === 'VNPAY' && (
                      <div className="rounded-xl border border-[#0B7A75]/40 bg-emerald-50/40 dark:bg-emerald-950/20 p-3.5 text-xs space-y-1">
                        <div className="font-extrabold text-[#0B7A75]">
                          VNPay Secure Sandbox Checkout
                        </div>
                        <p className="text-slate-600 dark:text-slate-300">
                          Supports domestic ATM/NAPAS (NCB test card), Visa, Mastercard, JCB, and VNPAY-QR. You will return to Nomadix automatically once verified.
                        </p>
                      </div>
                    )}

                    {checkoutPayError && (
                      <div className="text-xs font-bold text-red-600 dark:text-red-400">
                        {checkoutPayError}
                      </div>
                    )}

                    <div className="rounded-xl bg-[#F5F6F2] dark:bg-[#121316] p-3.5 flex items-center justify-between text-xs font-bold">
                      <span>Total Due ({passengers}x · Seat {selectedSeat})</span>
                      <span className="font-mono text-base font-extrabold text-[#0B7A75]">
                        {formatVND(computedTotal)}
                      </span>
                    </div>
                  </div>
                )}

                {/* Modal Footer */}
                <div className="flex items-center justify-between pt-3 border-t border-[#E3E6E0] dark:border-[#2A2D35]">
                  <div>
                    <div className="text-[10px] font-bold uppercase text-slate-500">Total</div>
                    <div className="font-mono text-base font-extrabold text-[#0B7A75]">
                      {formatVND(computedTotal)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {checkoutStep > 1 && (
                      <button
                        type="button"
                        onClick={() => setCheckoutStep((s) => (s - 1) as 1 | 2 | 3 | 4)}
                        className="px-4 h-10 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] text-xs font-bold"
                      >
                        Back
                      </button>
                    )}
                    {checkoutStep < 4 ? (
                      <button
                        type="button"
                        data-testid="web-checkout-next-btn"
                        onClick={() => setCheckoutStep((s) => (s + 1) as 1 | 2 | 3 | 4)}
                        className="px-5 h-10 rounded-xl bg-[#0B7A75] text-white text-xs font-extrabold hover:bg-[#096460]"
                      >
                        Continue
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isProcessing}
                        onClick={handleConfirmFlightPayment}
                        className="px-5 h-10 rounded-xl bg-[#0B7A75] text-white text-xs font-extrabold inline-flex items-center gap-1.5 hover:bg-[#096460]"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>
                          {isProcessing
                            ? 'Authorizing...'
                            : paymentMethod === 'VNPAY'
                            ? 'Proceed to VNPay'
                            : 'Confirm & Issue Ticket'}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
