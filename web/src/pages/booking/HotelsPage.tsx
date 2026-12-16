import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Building2,
  Search,
  Star,
  MapPin,
  X,
  CheckCircle2,
  CreditCard,
  Sparkles,
  MessageSquareQuote,
  Calendar,
  Users,
  SlidersHorizontal,
} from 'lucide-react';
import { UnifiedHotel, useBookingStore } from '../../stores/booking.store';
import { usePaymentStore, PENDING_VNPAY_BOOKING_KEY } from '../../stores/payment.store';
import { useAuthStore } from '../../stores/auth.store';
import { formatVND } from '../../utils/format';

const QUICK_CITIES = ['Da Nang', 'Hoi An', 'Hanoi', 'Da Lat', 'Ho Chi Minh', 'Tokyo', 'Paris'];

const STAY_VIBES = [
  { id: 'vibe-1', label: 'Beachfront', destination: 'Da Nang' },
  { id: 'vibe-2', label: 'Mountain Escape', destination: 'Sapa' },
  { id: 'vibe-3', label: '5-Star Luxury', destination: 'Tokyo' },
  { id: 'vibe-4', label: 'Heritage Villa', destination: 'Hoi An' },
  { id: 'vibe-5', label: 'Eco Glamping', destination: 'Da Lat' },
];

const FEATURED_STAYS: UnifiedHotel[] = [
  {
    id: 'curated-dn-vinpearl',
    name: 'Vinpearl Resort & Spa',
    city: 'Da Nang',
    address: 'Da Nang Bay · Oceanfront',
    starRating: 5,
    reviewScore: 4.9,
    pricePerNight: 1850000,
    currency: 'VND',
    heroPhoto:
      'https://images.unsplash.com/photo-1566073771259-6a8506099945?q=80&w=900&auto=format&fit=crop',
  },
  {
    id: 'curated-ha-anantara',
    name: 'Anantara Resort & Spa',
    city: 'Hoi An',
    address: 'Hoi An Ancient River',
    starRating: 5,
    reviewScore: 4.8,
    pricePerNight: 2400000,
    currency: 'VND',
    heroPhoto:
      'https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?q=80&w=900&auto=format&fit=crop',
  },
];

const NEARBY_GPS_STAYS: (UnifiedHotel & { distance: string })[] = [
  {
    id: 'nearby-1',
    name: 'Vinpearl Resort & Spa Da Nang',
    city: 'Da Nang',
    address: 'Non Nuoc Beach, Da Nang',
    starRating: 5,
    reviewScore: 9.4,
    pricePerNight: 2450000,
    currency: 'VND',
    heroPhoto:
      'https://images.unsplash.com/photo-1566073771259-6a8506099945?q=80&w=800&auto=format&fit=crop',
    distance: '0.8 km from your current GPS location',
  },
  {
    id: 'nearby-2',
    name: 'Novotel Danang Premier Han River',
    city: 'Da Nang',
    address: 'Bach Dang, Da Nang',
    starRating: 5,
    reviewScore: 9.1,
    pricePerNight: 1850000,
    currency: 'VND',
    heroPhoto:
      'https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?q=80&w=800&auto=format&fit=crop',
    distance: '1.2 km from your current GPS location',
  },
  {
    id: 'nearby-3',
    name: 'Haian Beach Hotel & Spa',
    city: 'Da Nang',
    address: 'My Khe Beach, Da Nang',
    starRating: 4,
    reviewScore: 8.9,
    pricePerNight: 1250000,
    currency: 'VND',
    heroPhoto:
      'https://images.unsplash.com/photo-1540541338287-41700207dee6?q=80&w=800&auto=format&fit=crop',
    distance: '2.1 km from your current GPS location',
  },
];

const ROOM_TIERS = [
  { id: 'DELUXE', label: 'Deluxe King Room', multiplier: 1, perks: 'Breakfast included · Free Wi-Fi' },
  { id: 'SUITE', label: 'Panoramic Suite', multiplier: 1.35, perks: 'Ocean/City balcony · Late checkout' },
];

export default function HotelsPage() {
  const navigate = useNavigate();
  const authUser = useAuthStore((s) => s.user);
  const {
    hotels,
    isLoadingHotels,
    error: bookingError,
    searchHotels,
    fetchHotelDetails,
    fetchHotelReviews,
    recordBookedHotel,
  } = useBookingStore();
  const { cards, fetchCards, processCheckoutPayment, isProcessing } = usePaymentStore();

  useEffect(() => {
    fetchCards?.().catch(() => {});
  }, [fetchCards]);

  const [cityQuery, setCityQuery] = useState('Da Nang');
  const [checkIn, setCheckIn] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    return d.toISOString().slice(0, 10);
  });
  const [checkOut, setCheckOut] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 17);
    return d.toISOString().slice(0, 10);
  });
  const [guests, setGuests] = useState(2);
  const [rooms, setRooms] = useState(1);
  const [isSearchExpanded, setIsSearchExpanded] = useState(false);

  // Selected Hotel Modal State
  const [selectedHotel, setSelectedHotel] = useState<UnifiedHotel | null>(null);
  const [galleryPhotos, setGalleryPhotos] = useState<string[]>([]);
  const [activePhotoIdx, setActivePhotoIdx] = useState(0);
  const [description, setDescription] = useState('');
  const [reviews, setReviews] = useState<{ author?: string; score?: number; comment?: string }[]>([]);
  const [roomTier, setRoomTier] = useState('DELUXE');
  const [guestName, setGuestName] = useState(authUser?.fullName || '');
  const [paymentMethod, setPaymentMethod] = useState<'STRIPE' | 'VNPAY'>('STRIPE');
  const [hotelPayError, setHotelPayError] = useState<string | null>(null);
  const [confirmedVoucher, setConfirmedVoucher] = useState<string | null>(null);

  const nights = Math.max(
    1,
    Math.round(
      (new Date(checkOut).getTime() - new Date(checkIn).getTime()) / (1000 * 60 * 60 * 24)
    ) || 1
  );

  const triggerSearch = (cityOverride?: string) => {
    const targetCity = (cityOverride ?? cityQuery).trim() || 'Da Nang';
    setCityQuery(targetCity);
    searchHotels({
      city: targetCity,
      checkIn,
      checkOut,
      guests,
      rooms,
    });
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    triggerSearch();
    setIsSearchExpanded(false);
  };

  const openHotelModal = async (hotel: UnifiedHotel) => {
    setSelectedHotel(hotel);
    setConfirmedVoucher(null);
    setActivePhotoIdx(0);
    setGuestName(authUser?.fullName || 'Traveler');
    const seedPhotos = [hotel.heroPhoto || hotel.thumbnailUrl].filter(Boolean) as string[];
    setGalleryPhotos(seedPhotos);
    setDescription('');
    setReviews([]);

    const [details, rev] = await Promise.all([
      fetchHotelDetails(hotel.id),
      fetchHotelReviews(hotel.id),
    ]);

    if (details?.photos && details.photos.length > 0) {
      setGalleryPhotos(details.photos);
    }
    if (details?.description) {
      setDescription(details.description);
    }
    if (Array.isArray(rev?.reviews)) {
      setReviews(rev.reviews as { author?: string; score?: number; comment?: string }[]);
    }
  };

  const activeRoom = ROOM_TIERS.find((r) => r.id === roomTier) || ROOM_TIERS[0];
  const computedStayTotal = selectedHotel
    ? Math.round((selectedHotel.pricePerNight || 0) * nights * rooms * activeRoom.multiplier)
    : 0;

  const handleConfirmHotelPay = async () => {
    if (!selectedHotel) return;
    setHotelPayError(null);
    const defaultCard = cards.find((c) => c.isDefault) || cards[0];
    try {
      const payRes = await processCheckoutPayment({
        bookingType: 'HOTEL',
        amount: computedStayTotal,
        currency: selectedHotel.currency || 'VND',
        paymentMethod,
        cardLast4: paymentMethod === 'VNPAY' ? undefined : defaultCard?.last4,
        description: `${selectedHotel.name} (${nights} nights)`,
      });

      const voucherCode = `NX-HTL-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
      const hotelDraft = {
        id: `htl-bk-${Date.now()}`,
        voucherCode,
        hotel: selectedHotel,
        checkIn,
        checkOut,
        guests,
        rooms,
        guestName: guestName || authUser?.fullName || 'Traveler',
        totalAmount: computedStayTotal,
        paymentRef: payRes.transactionReference,
        cardLast4: paymentMethod === 'VNPAY' ? undefined : defaultCard?.last4,
        bookedAt: new Date().toISOString(),
      };

      if (payRes.status === 'REDIRECT_REQUIRED' && payRes.checkoutUrl) {
        try {
          sessionStorage.setItem(
            PENDING_VNPAY_BOOKING_KEY,
            JSON.stringify({ kind: 'HOTEL', payload: hotelDraft })
          );
        } catch {
          // ignore
        }
        window.location.assign(payRes.checkoutUrl);
        return;
      }

      recordBookedHotel(hotelDraft);
      setConfirmedVoucher(voucherCode);
    } catch (err: unknown) {
      setHotelPayError((err as Error)?.message || 'Payment failed. Please try again.');
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      {/* 1:1 Mobile Header */}
      <div className="space-y-0.5">
        <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Where to stay
        </p>
        <h1 className="text-2xl font-black tracking-tight text-[#0E1B2C] dark:text-white">
          Hotels in {cityQuery || 'Da Nang'}
        </h1>
      </div>

      {/* Horizontal Quick City Chips (1:1 Mobile) */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {QUICK_CITIES.map((city) => {
          const isSelected = cityQuery.toLowerCase() === city.toLowerCase();
          return (
            <button
              key={city}
              type="button"
              data-testid={`web-hotel-city-chip-${city}`}
              onClick={() => triggerSearch(city)}
              className={`px-4 py-2 rounded-full text-xs font-extrabold whitespace-nowrap border transition ${
                isSelected
                  ? 'bg-[#0E1B2C] text-white border-[#0E1B2C] dark:bg-white dark:text-[#0E1B2C]'
                  : 'bg-white dark:bg-[#1C1D21] border-[#E3E6E0] dark:border-[#2A2D35] text-slate-700 dark:text-slate-300'
              }`}
            >
              {city}
            </button>
          );
        })}
      </div>

      {/* Collapsible Summary Card (1:1 Mobile HotelSearchScreen) */}
      {!isSearchExpanded ? (
        <div
          data-testid="web-hotel-summary-card"
          className="nx-card overflow-hidden divide-y divide-[#E3E6E0] dark:divide-[#2A2D35]"
        >
          <button
            type="button"
            onClick={() => setIsSearchExpanded(true)}
            className="w-full px-4 py-3.5 flex items-center justify-between text-xs hover:bg-slate-50/70 dark:hover:bg-[#22252D] transition"
          >
            <span className="inline-flex items-center gap-2 font-extrabold text-[#0E1B2C] dark:text-white">
              <Calendar className="w-4 h-4 text-slate-500" />
              {nights} night{nights > 1 ? 's' : ''}
            </span>
            <span className="font-semibold text-slate-500 dark:text-slate-400">
              Check-in {checkIn} · Check-out {checkOut}
            </span>
          </button>
          <div className="px-4 py-3 flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2 text-xs font-extrabold text-[#0E1B2C] dark:text-white">
              <Users className="w-4 h-4 text-slate-500" />
              {guests} guests · {rooms} room{rooms > 1 ? 's' : ''}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsSearchExpanded(true)}
                className="h-8 px-3 rounded-full border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] text-xs font-extrabold inline-flex items-center gap-1.5"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Edit
              </button>
              <button
                type="button"
                disabled={isLoadingHotels}
                onClick={() => triggerSearch()}
                className="h-8 px-3.5 rounded-full bg-[#0E1B2C] dark:bg-white text-white dark:text-[#0E1B2C] text-xs font-extrabold inline-flex items-center gap-1.5"
              >
                <Search className="w-3.5 h-3.5" />
                {isLoadingHotels ? 'Searching...' : 'Search Stays'}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSearch} className="nx-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
              Edit Stay Search
            </span>
            <button
              type="button"
              onClick={() => setIsSearchExpanded(false)}
              className="text-xs font-bold text-slate-500 hover:text-[#0E1B2C]"
            >
              Collapse
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 items-end">
            <div className="lg:col-span-2">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                Destination City
              </label>
              <input
                type="text"
                value={cityQuery}
                onChange={(e) => setCityQuery(e.target.value)}
                placeholder="Da Nang, Tokyo, Paris, Zurich..."
                className="w-full h-11 px-3.5 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] text-sm font-bold"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                Check-In
              </label>
              <input
                type="date"
                value={checkIn}
                onChange={(e) => setCheckIn(e.target.value)}
                className="w-full h-11 px-3 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] text-xs font-bold"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                Check-Out
              </label>
              <input
                type="date"
                value={checkOut}
                onChange={(e) => setCheckOut(e.target.value)}
                className="w-full h-11 px-3 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] text-xs font-bold"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Guests
                </label>
                <select
                  value={guests}
                  onChange={(e) => setGuests(Number(e.target.value))}
                  className="w-full h-11 px-2 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] text-xs font-bold"
                >
                  {[1, 2, 3, 4, 6].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Rooms
                </label>
                <select
                  value={rooms}
                  onChange={(e) => setRooms(Number(e.target.value))}
                  className="w-full h-11 px-2 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] text-xs font-bold"
                >
                  {[1, 2, 3].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <button
              type="submit"
              disabled={isLoadingHotels}
              className="h-11 px-4 rounded-xl bg-[#0E1B2C] hover:bg-[#16273E] dark:bg-white dark:text-[#0E1B2C] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5"
            >
              <Search className="w-4 h-4" />
              <span>{isLoadingHotels ? 'Searching...' : 'Search Stays'}</span>
            </button>
          </div>
        </form>
      )}

      {bookingError && (
        <div className="rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 px-4 py-3 text-xs font-bold text-red-700 dark:text-red-300">
          {bookingError}
        </div>
      )}

      {/* Live Search Results */}
      {hotels.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-extrabold text-[#0E1B2C] dark:text-white">
            Available Stays ({hotels.length})
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {hotels.map((hotel) => (
              <div key={hotel.id} className="nx-card overflow-hidden flex flex-col sm:flex-row">
                <div className="sm:w-40 h-44 sm:h-auto shrink-0 bg-slate-200 dark:bg-[#121316]">
                  {hotel.heroPhoto || hotel.thumbnailUrl ? (
                    <img
                      src={hotel.heroPhoto || hotel.thumbnailUrl}
                      alt={hotel.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-slate-400">
                      <Building2 className="w-8 h-8" />
                    </div>
                  )}
                </div>
                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-base font-extrabold leading-snug">{hotel.name}</h3>
                      {hotel.reviewScore && (
                        <span className="px-2 py-0.5 rounded-lg bg-[#0E1B2C] text-white text-xs font-extrabold shrink-0">
                          {hotel.reviewScore}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1 text-amber-500 mt-1">
                      {Array.from({ length: Math.min(5, Math.max(1, hotel.starRating || 4)) }).map(
                        (_, i) => (
                          <Star key={i} className="w-3 h-3 fill-current" />
                        )
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-1.5 flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 shrink-0" /> {hotel.address || hotel.city}
                    </p>
                  </div>
                  <div className="flex items-end justify-between border-t border-[#E3E6E0] dark:border-[#2A2D35] pt-3">
                    <div>
                      <div className="font-mono text-base font-extrabold text-[#0B7A75]">
                        {formatVND(hotel.pricePerNight)}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        per night · {nights} nights stay
                      </div>
                    </div>
                    <button
                      type="button"
                      data-testid={`web-hotel-select-${hotel.id}`}
                      onClick={() => openHotelModal(hotel)}
                      className="px-4 h-9 rounded-xl bg-[#0E1B2C] dark:bg-white text-white dark:text-[#0E1B2C] text-xs font-extrabold"
                    >
                      Select Room
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Explore By Vibe (1:1 Mobile) */}
      <section className="space-y-2.5">
        <h2 className="text-sm font-extrabold text-[#0E1B2C] dark:text-white">Explore By Vibe</h2>
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {STAY_VIBES.map((vibe) => {
            const active = cityQuery.toLowerCase() === vibe.destination.toLowerCase();
            return (
              <button
                key={vibe.id}
                type="button"
                onClick={() => triggerSearch(vibe.destination)}
                className={`px-3.5 py-2 rounded-full text-xs font-bold whitespace-nowrap border transition ${
                  active
                    ? 'bg-[#EBF5FF] dark:bg-[#1E293B] border-[#0E1B2C] dark:border-white text-[#0E1B2C] dark:text-white'
                    : 'bg-white dark:bg-[#1C1D21] border-[#E3E6E0] dark:border-[#2A2D35] text-slate-700 dark:text-slate-300'
                }`}
              >
                {vibe.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Featured Curated Stays (1:1 Mobile 2-col Spotlight) */}
      <section data-testid="web-featured-stays" className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-extrabold text-[#0E1B2C] dark:text-white">
            Featured Curated Stays
          </h2>
          <span className="text-xs font-bold text-[#0B7A75]">All 240+ ›</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {FEATURED_STAYS.map((stay) => (
            <button
              key={stay.id}
              type="button"
              onClick={() => openHotelModal(stay)}
              className="nx-card overflow-hidden text-left group hover:shadow-md transition"
            >
              <div className="relative h-40 overflow-hidden bg-slate-200 dark:bg-[#1A2E44]">
                <img
                  src={stay.heroPhoto}
                  alt={stay.name}
                  className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                />
                <span className="absolute top-2.5 right-2.5 px-2.5 py-0.5 rounded-full bg-[#0E1B2C]/85 text-white text-[11px] font-extrabold">
                  ★ {stay.reviewScore}
                </span>
              </div>
              <div className="p-4 space-y-1">
                <div className="text-sm font-extrabold line-clamp-1">{stay.name}</div>
                <div className="text-xs text-slate-500">{stay.address}</div>
                <div className="font-mono text-sm font-extrabold text-[#0E1B2C] dark:text-white pt-1">
                  {formatVND(stay.pricePerNight)}{' '}
                  <span className="font-sans text-xs font-normal text-slate-500">/ night</span>
                </div>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Nearby Stays Around You (1:1 Mobile GPS Cards) */}
      <section className="space-y-2.5">
        <h2 className="text-sm font-extrabold text-[#0E1B2C] dark:text-white flex items-center gap-1.5">
          <MapPin className="w-4 h-4 text-[#0B7A75]" />
          <span>Nearby Stays Around You (Da Nang)</span>
        </h2>
        <div className="space-y-3">
          {NEARBY_GPS_STAYS.map((stay) => (
            <div
              key={stay.id}
              onClick={() => openHotelModal(stay)}
              className="nx-card p-3 flex items-center gap-3.5 cursor-pointer hover:shadow-md transition"
            >
              <img
                src={stay.heroPhoto}
                alt={stay.name}
                className="w-24 h-24 rounded-2xl object-cover shrink-0"
              />
              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-extrabold truncate">{stay.name}</h3>
                  <span className="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-[10px] font-extrabold shrink-0">
                    ★ {stay.starRating}
                  </span>
                </div>
                <p className="text-[11px] font-bold text-[#0B7A75] dark:text-emerald-400">
                  {stay.distance}
                </p>
                <div className="flex items-center justify-between pt-1">
                  <div className="font-mono text-sm font-extrabold text-[#0E1B2C] dark:text-white">
                    {formatVND(stay.pricePerNight)}{' '}
                    <span className="font-sans text-[11px] font-normal text-slate-500">/ night</span>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openHotelModal(stay);
                    }}
                    className="px-3.5 py-1.5 rounded-xl bg-[#0E1B2C] dark:bg-white text-white dark:text-[#0E1B2C] text-[11px] font-extrabold"
                  >
                    Book Now
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Nomadix Squad Stay Perks Banner (1:1 Mobile) */}
      <div className="rounded-2xl bg-[#F0FDF4] dark:bg-[#142E25] border border-[#DCFCE7] dark:border-[#1E4638] p-4 flex items-center gap-3.5">
        <div className="w-10 h-10 rounded-xl bg-white/80 dark:bg-[#1E4638] flex items-center justify-center shrink-0">
          <Users className="w-5 h-5 text-[#166534] dark:text-[#4ADE80]" />
        </div>
        <div className="min-w-0">
          <div className="text-sm font-extrabold text-[#166534] dark:text-[#4ADE80]">
            Nomadix Squad Stay Perks
          </div>
          <p className="text-xs text-[#2E7D5B] dark:text-[#86EFAC] mt-0.5">
            Book for 3+ squad travelers and unlock free late checkout &amp; automated bill splitting.
          </p>
        </div>
      </div>

      {/* Hotel HD Gallery & Checkout Modal */}
      {selectedHotel && (
        <div
          data-testid="web-hotel-booking-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
          onClick={() => setSelectedHotel(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto nx-card p-6 space-y-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-extrabold uppercase tracking-wider text-[#0B7A75]">
                  {selectedHotel.city || cityQuery} · {nights} nights
                </p>
                <h2 className="text-xl font-extrabold">{selectedHotel.name}</h2>
                <p className="text-xs text-slate-500 mt-0.5">{selectedHotel.address}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedHotel(null)}
                className="w-8 h-8 rounded-full bg-slate-100 dark:bg-[#2A2D35] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {confirmedVoucher ? (
              <div data-testid="web-hotel-voucher-confirmed" className="py-6 text-center space-y-4">
                <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
                <div>
                  <h3 className="text-lg font-extrabold">Stay Confirmed!</h3>
                  <p className="text-xs text-slate-500">
                    Your hotel voucher is saved under Profile → My Bookings.
                  </p>
                </div>
                <div className="mx-auto max-w-md rounded-2xl bg-[#0E1B2C] text-white p-5 text-left space-y-2.5">
                  <div className="flex items-center justify-between text-xs text-emerald-300 font-bold">
                    <span>HOTEL VOUCHER</span>
                    <span className="font-mono font-black">{confirmedVoucher}</span>
                  </div>
                  <div className="text-base font-extrabold">{selectedHotel.name}</div>
                  <div className="text-xs text-slate-300">
                    {checkIn} → {checkOut} ({nights} nights · {rooms} room)
                  </div>
                  <div className="pt-2 border-t border-white/15 flex items-center justify-between text-xs">
                    <span>Guest: {guestName}</span>
                    <span className="font-mono font-bold text-white">
                      {formatVND(computedStayTotal)}
                    </span>
                  </div>
                </div>
                <div className="flex justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedHotel(null);
                      navigate('/profile?modal=bookings');
                    }}
                    className="px-5 h-10 rounded-xl bg-[#0B7A75] text-white text-xs font-extrabold"
                  >
                    Open My Bookings
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedHotel(null)}
                    className="px-4 h-10 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] text-xs font-bold"
                  >
                    Close
                  </button>
                </div>
              </div>
            ) : (
              <>
                {galleryPhotos.length > 0 && (
                  <div data-testid="web-hotel-gallery" className="space-y-2">
                    <div className="h-56 rounded-2xl overflow-hidden bg-slate-200 dark:bg-[#121316]">
                      <img
                        src={galleryPhotos[activePhotoIdx] || galleryPhotos[0]}
                        alt={selectedHotel.name}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    {galleryPhotos.length > 1 && (
                      <div className="flex gap-2 overflow-x-auto pb-1">
                        {galleryPhotos.slice(0, 6).map((url, idx) => (
                          <button
                            key={url}
                            type="button"
                            onClick={() => setActivePhotoIdx(idx)}
                            className={`w-16 h-12 rounded-xl overflow-hidden border-2 shrink-0 ${
                              idx === activePhotoIdx ? 'border-[#0B7A75]' : 'border-transparent'
                            }`}
                          >
                            <img src={url} alt="" className="w-full h-full object-cover" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {description && (
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {description}
                  </p>
                )}

                {reviews.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                      <MessageSquareQuote className="w-3.5 h-3.5 text-[#0B7A75]" /> Verified Guest Reviews
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {reviews.slice(0, 4).map((r, i) => (
                        <div
                          key={i}
                          className="p-3 rounded-xl bg-[#F5F6F2] dark:bg-[#121316] text-xs space-y-1"
                        >
                          <div className="flex items-center justify-between font-bold">
                            <span>{r.author || 'Verified Guest'}</span>
                            {r.score && <span className="text-[#0B7A75]">{r.score}/10</span>}
                          </div>
                          <p className="text-slate-600 dark:text-slate-400 line-clamp-2">
                            {r.comment || 'Great hospitality and prime location.'}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <div className="text-xs font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-[#0B7A75]" /> Select Room Tier
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {ROOM_TIERS.map((tier) => (
                      <button
                        key={tier.id}
                        type="button"
                        onClick={() => setRoomTier(tier.id)}
                        className={`p-3.5 rounded-2xl border text-left transition ${
                          roomTier === tier.id
                            ? 'border-[#0B7A75] bg-emerald-50/50 dark:bg-emerald-950/30'
                            : 'border-[#E3E6E0] dark:border-[#2A2D35]'
                        }`}
                      >
                        <div className="text-xs font-extrabold">{tier.label}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{tier.perks}</div>
                        <div className="font-mono text-xs font-extrabold text-[#0B7A75] mt-1.5">
                          {formatVND(
                            Math.round(selectedHotel.pricePerNight * nights * rooms * tier.multiplier)
                          )}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold mb-1">Lead Guest Full Name</label>
                  <input
                    type="text"
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] text-xs font-bold"
                  />
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                    Payment Method
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('STRIPE')}
                      className={`py-2.5 px-3 rounded-xl text-xs font-extrabold border transition ${
                        paymentMethod === 'STRIPE'
                          ? 'border-[#0B7A75] bg-emerald-50/50 dark:bg-emerald-950/30 text-[#0B7A75]'
                          : 'border-[#E3E6E0] dark:border-[#2A2D35]'
                      }`}
                    >
                      Saved Card / Stripe
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('VNPAY')}
                      className={`py-2.5 px-3 rounded-xl text-xs font-extrabold border transition ${
                        paymentMethod === 'VNPAY'
                          ? 'border-[#0B7A75] bg-emerald-50/50 dark:bg-emerald-950/30 text-[#0B7A75]'
                          : 'border-[#E3E6E0] dark:border-[#2A2D35]'
                      }`}
                    >
                      VNPay (ATM · Visa · QR)
                    </button>
                  </div>
                  {paymentMethod === 'VNPAY' && (
                    <p className="text-[11px] text-slate-500">
                      Redirects to VNPay Sandbox (NCB ATM / Visa / Mastercard / QR) and confirms your stay voucher automatically on return.
                    </p>
                  )}
                  {hotelPayError && (
                    <p className="text-xs font-bold text-red-600 dark:text-red-400">
                      {hotelPayError}
                    </p>
                  )}
                </div>

                <div className="pt-3 border-t border-[#E3E6E0] dark:border-[#2A2D35] flex items-center justify-between">
                  <div>
                    <div className="text-[11px] text-slate-500">Total Stay ({nights} nights)</div>
                    <div className="font-mono text-lg font-extrabold text-[#0B7A75]">
                      {formatVND(computedStayTotal)}
                    </div>
                  </div>
                  <button
                    type="button"
                    data-testid="web-hotel-confirm-pay-btn"
                    disabled={isProcessing}
                    onClick={handleConfirmHotelPay}
                    className="px-5 h-10 rounded-xl bg-[#0B7A75] hover:bg-[#096460] text-white text-xs font-extrabold inline-flex items-center gap-1.5"
                  >
                    <CreditCard className="w-4 h-4" />
                    <span>
                      {isProcessing
                        ? 'Processing...'
                        : paymentMethod === 'VNPAY'
                        ? 'Pay with VNPay'
                        : 'Confirm & Issue Voucher'}
                    </span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
