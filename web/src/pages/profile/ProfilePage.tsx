import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  User,
  Camera,
  CreditCard,
  Ticket,
  Building2,
  ArrowLeftRight,
  Headphones,
  LogOut,
  Plus,
  Trash2,
  Plane,
  ChevronRight,
  ShieldCheck,
} from 'lucide-react';
import { useAuthStore } from '../../stores/auth.store';
import { useGamificationStore } from '../../stores/gamification.store';
import { useBookingStore } from '../../stores/booking.store';
import { usePaymentStore, isValidLuhnCard } from '../../stores/payment.store';
import { useCurrencyStore } from '../../stores/currency.store';
import { useThemeStore } from '../../stores/theme.store';
import { useNotificationStore } from '../../stores/notification.store';
import { formatVND, getInitials, getLevelFrameSpec } from '../../utils/format';
import AchievementsGrid from '../../components/common/AchievementsGrid';
import HelpSupportModal from '../../components/support/HelpSupportModal';
import TicketPostBookingModal from '../../components/booking/TicketPostBookingModal';
import type { BookedTicket } from '../../stores/booking.store';

type ProfilePanel = null | 'account' | 'cards' | 'tickets' | 'bookings' | 'currency' | 'legal';

export default function ProfilePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, sessionExpired, updateProfile, fetchCurrentUser, logout } = useAuthStore();
  const {
    level,
    xp,
    nextLevelXp,
    tripsCount,
    checkinsCount,
    earnedBadges,
    fetchProfile,
  } = useGamificationStore();
  const { bookedTickets, bookedHotels, fetchBookings } = useBookingStore();
  const {
    cards,
    fetchCards,
    addCard,
    syncAddCard,
    removeCard,
    syncRemoveCard,
    setDefaultCard,
    syncSetDefaultCard,
  } = usePaymentStore();
  const { rates, fetchRates } = useCurrencyStore();
  const { mode: theme, toggleTheme } = useThemeStore();
  const pendingNavigationTarget = useNotificationStore((s) => s.pendingNavigationTarget);
  const clearPendingNavigationTarget = useNotificationStore((s) => s.clearPendingNavigationTarget);

  const initialModal = searchParams.get('modal');
  const [activePanel, setActivePanel] = useState<ProfilePanel>(
    initialModal === 'tickets'
      ? 'tickets'
      : initialModal === 'bookings'
      ? 'bookings'
      : null
  );
  const [supportOpen, setSupportOpen] = useState(initialModal === 'support');
  const [supportInitialTicketId, setSupportInitialTicketId] = useState<string | null>(
    pendingNavigationTarget?.modal === 'support' ? pendingNavigationTarget?.ticketId || null : null
  );
  const [managingTicket, setManagingTicket] = useState<BookedTicket | null>(null);

  // Account Settings & Avatar state
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [phoneNumber, setPhoneNumber] = useState(user?.phoneNumber || '');
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const avatarFileInputRef = useRef<HTMLInputElement | null>(null);
  const accountRowRef = useRef<HTMLDivElement | null>(null);

  // Add Card state (CVV is validated locally only — never sent to server per PCI-DSS)
  const [cardNum, setCardNum] = useState('');
  const [cardHolder, setCardHolder] = useState(user?.fullName || '');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');
  const [cardError, setCardError] = useState<string | null>(null);
  const [cardSaving, setCardSaving] = useState(false);

  // Currency Converter state
  const [convAmount, setConvAmount] = useState('100');
  const [fromCurr, setFromCurr] = useState('USD');
  const [toCurr, setToCurr] = useState('VND');

  useEffect(() => {
    if (typeof fetchCurrentUser === 'function') {
      fetchCurrentUser();
    }
    if (typeof fetchCards === 'function') {
      fetchCards();
    }
    if (typeof fetchBookings === 'function') {
      fetchBookings();
    }
    fetchProfile();
    fetchRates();
  }, [user?.id, fetchCurrentUser, fetchCards, fetchBookings, fetchProfile, fetchRates]);

  useEffect(() => {
    setFullName(user?.fullName || '');
    setPhoneNumber(user?.phoneNumber || user?.phone || '');
    setCardHolder(user?.fullName || '');
  }, [user?.fullName, user?.phoneNumber, user?.phone]);

  useEffect(() => {
    const m = searchParams.get('modal');
    if (m === 'tickets') setActivePanel('tickets');
    else if (m === 'bookings') setActivePanel('bookings');
    else if (m === 'support') {
      if (pendingNavigationTarget?.modal === 'support' && pendingNavigationTarget?.ticketId) {
        setSupportInitialTicketId(pendingNavigationTarget.ticketId);
        clearPendingNavigationTarget?.();
      }
      setSupportOpen(true);
    }
  }, [searchParams, pendingNavigationTarget, clearPendingNavigationTarget]);

  const frame = getLevelFrameSpec(level);
  const progressPct =
    nextLevelXp === null
      ? 100
      : Math.min(100, Math.round((xp / Math.max(1, nextLevelXp)) * 100));
  const convertedValue =
    (Number(convAmount || 0) / (rates[fromCurr] || 1)) * (rates[toCurr] || 1);

  const defaultCard = cards.find((c) => c.isDefault) || cards[0] || null;
  const latestTicket = bookedTickets[0] || null;
  const ticketSubtitle = latestTicket
    ? `${latestTicket.flight.origin} → ${latestTicket.flight.destination} · PNR ${latestTicket.pnr}`
    : 'No active flight tickets';
  const latestStay = bookedHotels[0] || null;
  const hotelSubtitle = latestStay
    ? `${bookedHotels.length} upcoming stay${bookedHotels.length > 1 ? 's' : ''} · ${latestStay.hotel.name}`
    : 'No active hotel bookings';
  const cardSubtitle = defaultCard
    ? `${defaultCard.brand} •••• ${defaultCard.last4} · ${defaultCard.isDefault ? 'Default card' : 'Saved'}`
    : 'No saved cards · Tap to add';

  const handleAvatarSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAvatarUploading(true);
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || '');
      try {
        if (dataUrl.startsWith('data:image/')) {
          await updateProfile({ avatarFileData: dataUrl });
          setSavedNotice('Profile photo updated!');
          setTimeout(() => setSavedNotice(null), 2500);
        }
      } catch (err: unknown) {
        setSavedNotice(
          (err as Error)?.message || 'Failed to upload profile photo. Please try again.'
        );
        setTimeout(() => setSavedNotice(null), 3500);
      } finally {
        setAvatarUploading(false);
      }
    };
    reader.onerror = () => setAvatarUploading(false);
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await updateProfile({
      fullName: fullName.trim(),
      phoneNumber: phoneNumber.trim(),
    });
    if (ok) {
      setSavedNotice('Account settings saved!');
      setTimeout(() => setSavedNotice(null), 2500);
    }
  };

  const openPanel = (panel: ProfilePanel) => {
    setActivePanel((cur) => (cur === panel ? null : panel));
    if (searchParams.get('modal')) setSearchParams({}, { replace: true });
  };

  const handleHeaderEditAccount = () => {
    setActivePanel('account');
    if (searchParams.get('modal')) setSearchParams({}, { replace: true });
    if (typeof accountRowRef.current?.scrollIntoView === 'function') {
      accountRowRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-5 pb-6">
      {sessionExpired && (
        <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800 px-4 py-3 flex items-center justify-between gap-3 text-xs font-bold text-amber-900 dark:text-amber-200">
          <span>Your 15-minute access session expired. Sign in again to refresh live private data.</span>
          <button
            type="button"
            onClick={() => logout()}
            className="px-3 py-1.5 rounded-lg bg-[#0E1B2C] text-white text-xs font-extrabold shrink-0"
          >
            Sign In Again
          </button>
        </div>
      )}

      {/* 1:1 Mobile Profile Header */}
      <div className="flex items-end justify-between">
        <div>
          <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            ACCOUNT
          </p>
          <h1 className="text-2xl font-black tracking-tight text-[#0E1B2C] dark:text-white">
            Profile
          </h1>
        </div>
        <button
          type="button"
          onClick={handleHeaderEditAccount}
          aria-label="Edit account settings"
          className="w-10 h-10 rounded-full border border-[#E3E6E0] dark:border-[#2A2D35] bg-white dark:bg-[#1C1D21] flex items-center justify-center hover:bg-slate-50 dark:hover:bg-[#24262E] transition"
        >
          <User className="w-4 h-4 text-[#0E1B2C] dark:text-white" />
        </button>
      </div>

      {/* 1:1 Mobile Refined Hero Personal Card (Avatar + Level XP + 3 Stat Boxes Combined) */}
      <div className="rounded-[22px] bg-white dark:bg-[#1C1D21] border border-[#E2E8F0] dark:border-[#2A2D35] p-5 space-y-4 shadow-sm">
        <input
          ref={avatarFileInputRef}
          data-testid="web-avatar-file-input"
          type="file"
          accept="image/*"
          onChange={handleAvatarSelected}
          className="hidden"
        />
        {savedNotice && activePanel !== 'account' && (
          <div className="text-xs font-bold text-[#0B7A75] dark:text-emerald-400">{savedNotice}</div>
        )}
        <div className="flex items-center gap-3.5">
          <button
            type="button"
            data-testid="web-avatar-upload-btn"
            onClick={() => avatarFileInputRef.current?.click()}
            disabled={avatarUploading}
            aria-label="Update profile photo"
            title="Click to update profile photo"
            className="relative group shrink-0 rounded-full focus:outline-none focus:ring-2 focus:ring-[#0B7A75]"
          >
            {user?.avatarUrl ? (
              <img
                src={user.avatarUrl}
                alt={user.fullName}
                style={{ borderColor: frame.color }}
                className="w-14 h-14 rounded-full object-cover border-[3px]"
              />
            ) : (
              <div
                style={{ borderColor: frame.color }}
                className="w-14 h-14 rounded-full bg-[#0E1B2C] text-white border-[3px] flex items-center justify-center text-lg font-black"
              >
                {getInitials(user?.fullName || 'N')}
              </div>
            )}
            <span className="absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full bg-[#0E1B2C] dark:bg-white text-white dark:text-[#0E1B2C] border-2 border-white dark:border-[#1C1D21] flex items-center justify-center shadow-sm group-hover:scale-105 transition">
              <Camera className="w-3 h-3" />
            </span>
          </button>

          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-extrabold truncate text-[#0E1B2C] dark:text-white">
              {user?.fullName || 'Nomadix Traveler'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{user?.email}</p>
            <p style={{ color: frame.color }} className="text-[11px] font-extrabold mt-0.5">
              {frame.label}
            </p>
          </div>

          <span className="px-3 py-1 rounded-full bg-[#F1F5F9] dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] text-xs font-extrabold text-[#0F172A] dark:text-slate-100 shrink-0">
            {user?.role || 'Explorer'}
          </span>
        </div>

        {/* Explorer Level & XP Bar */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs font-bold text-slate-600 dark:text-slate-300">
            <span>
              Explorer Level {level} • {xp.toLocaleString()} XP
            </span>
            <span className="font-mono text-[11px] text-slate-500">{progressPct}%</span>
          </div>
          <div className="h-2 rounded-full bg-[#E2E8F0] dark:bg-[#2A2D35] overflow-hidden">
            <div
              style={{ width: `${progressPct}%` }}
              className="h-full rounded-full bg-[#0F172A] dark:bg-white transition-all"
            />
          </div>
        </div>

        {/* 3 Compact Stat Boxes Inside Hero Card */}
        <div className="grid grid-cols-3 gap-2.5 pt-0.5 text-center">
          <div className="rounded-2xl bg-[#F8FAFC] dark:bg-[#121316] border border-[#E2E8F0] dark:border-[#2A2D35] py-3 px-2">
            <div className="text-lg font-black text-[#0E1B2C] dark:text-white">{tripsCount}</div>
            <div className="text-[11px] font-semibold text-slate-500">Trips</div>
          </div>
          <div className="rounded-2xl bg-[#F8FAFC] dark:bg-[#121316] border border-[#E2E8F0] dark:border-[#2A2D35] py-3 px-2">
            <div className="text-lg font-black text-[#0E1B2C] dark:text-white">{checkinsCount}</div>
            <div className="text-[11px] font-semibold text-slate-500">Check-ins</div>
          </div>
          <div className="rounded-2xl bg-[#F8FAFC] dark:bg-[#121316] border border-[#E2E8F0] dark:border-[#2A2D35] py-3 px-2">
            <div className="text-lg font-black text-[#0E1B2C] dark:text-white">
              {earnedBadges.length}
            </div>
            <div className="text-[11px] font-semibold text-slate-500">Badges</div>
          </div>
        </div>
      </div>

      {/* Achievements 2-Column Collectible Showcase (1:1 Mobile, strictly titled "Achievements") */}
      <div className="rounded-[22px] bg-white dark:bg-[#1C1D21] border border-[#E2E8F0] dark:border-[#2A2D35] p-5 shadow-sm">
        <AchievementsGrid badges={earnedBadges} frameColor={frame.color} />
      </div>

      {/* Region 1: SERVICES & BOOKINGS (Inline Accordion Expansion Directly Beneath Each Row) */}
      <section className="space-y-2">
        <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 px-1">
          SERVICES &amp; BOOKINGS
        </h3>
        <div className="rounded-[22px] bg-white dark:bg-[#1C1D21] border border-[#E2E8F0] dark:border-[#2A2D35] divide-y divide-[#F1F5F9] dark:divide-[#262932] overflow-hidden">
          <div>
            <button
              type="button"
              data-testid="web-profile-open-tickets"
              aria-expanded={activePanel === 'tickets'}
              onClick={() => openPanel('tickets')}
              className="w-full px-4 py-3.5 flex items-center gap-3.5 text-left hover:bg-slate-50 dark:hover:bg-[#22252D] transition"
            >
              <div className="w-10 h-10 rounded-xl bg-[#F1F5F9] dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] flex items-center justify-center shrink-0">
                <Ticket className="w-4.5 h-4.5 text-[#0F172A] dark:text-white" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-extrabold text-[#0E1B2C] dark:text-white">My Tickets</div>
                <div className="text-xs text-slate-500 truncate">{ticketSubtitle}</div>
              </div>
              {bookedTickets.length > 0 && (
                <span className="px-2.5 py-1 rounded-full bg-[#0F172A] dark:bg-[#1E293B] text-white text-[11px] font-extrabold shrink-0">
                  {bookedTickets.length} active
                </span>
              )}
              <ChevronRight
                className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ${
                  activePanel === 'tickets' ? 'rotate-90 text-[#0B7A75]' : ''
                }`}
              />
            </button>
            {activePanel === 'tickets' && (
              <div
                data-testid="web-profile-panel-tickets"
                className="px-4 py-4 bg-[#F8FAFC] dark:bg-[#16181D] border-t border-[#E2E8F0]/80 dark:border-[#2A2D35]"
              >
                {bookedTickets.length === 0 ? (
                  <p className="text-xs text-slate-500">No booked flights yet.</p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    {bookedTickets.map((tkt) => (
                      <div
                        key={tkt.id}
                        className="rounded-2xl bg-[#0E1B2C] text-white p-5 space-y-3 border border-white/10"
                      >
                        <div className="flex items-center justify-between text-xs font-bold text-emerald-300">
                          <span>{tkt.flight.airlineName}</span>
                          <span className="font-mono font-black">{tkt.pnr}</span>
                        </div>
                        <div className="flex items-center justify-between font-mono text-2xl font-black">
                          <span>{tkt.flight.origin}</span>
                          <Plane className="w-5 h-5 text-emerald-400" />
                          <span>{tkt.flight.destination}</span>
                        </div>
                        <div className="pt-2 border-t border-white/15 flex items-center justify-between text-xs text-slate-300">
                          <span>
                            {tkt.passengers?.[0]?.fullName} · Seat {tkt.passengers?.[0]?.seat || '12A'}
                          </span>
                          <span className="font-mono font-bold text-white">
                            {formatVND(tkt.totalAmount)}
                          </span>
                        </div>
                        <div className="pt-2 flex items-center justify-between gap-2">
                          <span className="px-2 py-0.5 rounded-full bg-white/10 text-[10px] font-mono font-bold text-emerald-200">
                            {tkt.postBookingStatus || tkt.status || 'BOOKED'}
                          </span>
                          <button
                            type="button"
                            data-testid={`web-ticket-manage-${tkt.id}`}
                            onClick={() => setManagingTicket(tkt)}
                            className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-[11px] font-extrabold transition"
                          >
                            Manage / Refund
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div>
            <button
              type="button"
              data-testid="web-profile-open-bookings"
              aria-expanded={activePanel === 'bookings'}
              onClick={() => openPanel('bookings')}
              className="w-full px-4 py-3.5 flex items-center gap-3.5 text-left hover:bg-slate-50 dark:hover:bg-[#22252D] transition"
            >
              <div className="w-10 h-10 rounded-xl bg-[#F1F5F9] dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] flex items-center justify-center shrink-0">
                <Building2 className="w-4.5 h-4.5 text-[#0F172A] dark:text-white" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-extrabold text-[#0E1B2C] dark:text-white">
                  My Bookings
                </div>
                <div className="text-xs text-slate-500 truncate">{hotelSubtitle}</div>
              </div>
              <ChevronRight
                className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ${
                  activePanel === 'bookings' ? 'rotate-90 text-[#0B7A75]' : ''
                }`}
              />
            </button>
            {activePanel === 'bookings' && (
              <div
                data-testid="web-profile-panel-bookings"
                className="px-4 py-4 bg-[#F8FAFC] dark:bg-[#16181D] border-t border-[#E2E8F0]/80 dark:border-[#2A2D35]"
              >
                {bookedHotels.length === 0 ? (
                  <p className="text-xs text-slate-500">No booked hotel stays yet.</p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    {bookedHotels.map((stay) => (
                      <div
                        key={stay.id}
                        className="p-4 rounded-2xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-white dark:bg-[#121316] space-y-2"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-extrabold text-[#0B7A75]">CONFIRMED VOUCHER</span>
                          <span className="font-mono text-xs font-black">{stay.voucherCode}</span>
                        </div>
                        <div className="text-sm font-extrabold">{stay.hotel.name}</div>
                        <div className="text-xs text-slate-500">
                          {stay.checkIn} → {stay.checkOut} · Guest: {stay.guestName}
                        </div>
                        <div className="font-mono text-sm font-extrabold text-[#0B7A75]">
                          {formatVND(stay.totalAmount)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Region 2: PAYMENT & FINANCE (Inline Accordion Expansion Directly Beneath Each Row) */}
      <section className="space-y-2">
        <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 px-1">
          PAYMENT &amp; FINANCE
        </h3>
        <div className="rounded-[22px] bg-white dark:bg-[#1C1D21] border border-[#E2E8F0] dark:border-[#2A2D35] divide-y divide-[#F1F5F9] dark:divide-[#262932] overflow-hidden">
          <div>
            <button
              type="button"
              data-testid="web-profile-open-cards"
              aria-expanded={activePanel === 'cards'}
              onClick={() => openPanel('cards')}
              className="w-full px-4 py-3.5 flex items-center gap-3.5 text-left hover:bg-slate-50 dark:hover:bg-[#22252D] transition"
            >
              <div className="w-10 h-10 rounded-xl bg-[#F1F5F9] dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] flex items-center justify-center shrink-0">
                <CreditCard className="w-4.5 h-4.5 text-[#0F172A] dark:text-white" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-extrabold text-[#0E1B2C] dark:text-white">
                  Payment Methods
                </div>
                <div className="text-xs text-slate-500 truncate">{cardSubtitle}</div>
              </div>
              <ChevronRight
                className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ${
                  activePanel === 'cards' ? 'rotate-90 text-[#0B7A75]' : ''
                }`}
              />
            </button>
            {activePanel === 'cards' && (
              <div
                data-testid="web-profile-panel-cards"
                className="px-4 py-4 bg-[#F8FAFC] dark:bg-[#16181D] border-t border-[#E2E8F0]/80 dark:border-[#2A2D35] space-y-3"
              >
                {cards.map((c) => (
                  <div
                    key={c.id}
                    className="p-3.5 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-white dark:bg-[#1C1D21] flex items-center justify-between"
                  >
                    <div className="flex items-center gap-3">
                      <CreditCard className="w-5 h-5 text-[#0B7A75]" />
                      <div>
                        <div className="text-xs font-extrabold">
                          {c.brand} •••• {c.last4}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {c.holderName}
                          {c.expiry ? ` · Exp ${c.expiry}` : ''}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {!c.isDefault && (
                        <button
                          type="button"
                          onClick={() =>
                            typeof syncSetDefaultCard === 'function'
                              ? syncSetDefaultCard(c.id)
                              : setDefaultCard(c.id)
                          }
                          className="text-[11px] font-bold text-[#0B7A75]"
                        >
                          Set Default
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label="Remove card"
                        onClick={() =>
                          typeof syncRemoveCard === 'function'
                            ? syncRemoveCard(c.id)
                            : removeCard(c.id)
                        }
                        className="p-1.5 text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
                {cardError && (
                  <div className="text-xs font-bold text-red-600 dark:text-red-400">{cardError}</div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-[#E3E6E0] dark:border-[#2A2D35]">
                  <input
                    type="text"
                    value={cardNum}
                    onChange={(e) => {
                      setCardNum(e.target.value);
                      setCardError(null);
                    }}
                    placeholder="Card number (13-19 digits)"
                    className="h-10 px-3 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-white dark:bg-[#121316] text-xs"
                  />
                  <input
                    type="text"
                    value={cardHolder}
                    onChange={(e) => setCardHolder(e.target.value)}
                    placeholder="Cardholder Name"
                    className="h-10 px-3 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-white dark:bg-[#121316] text-xs"
                  />
                  <input
                    type="text"
                    value={cardExpiry}
                    onChange={(e) => setCardExpiry(e.target.value)}
                    placeholder="Expiry (MM/YY)"
                    maxLength={5}
                    className="h-10 px-3 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-white dark:bg-[#121316] text-xs"
                  />
                  <div className="flex gap-2">
                    <input
                      type="password"
                      value={cardCvv}
                      onChange={(e) => setCardCvv(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="CVV (local check)"
                      maxLength={4}
                      className="flex-1 h-10 px-3 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-white dark:bg-[#121316] text-xs"
                    />
                    <button
                      type="button"
                      disabled={cardSaving}
                      onClick={async () => {
                        const cleanNum = cardNum.replace(/\D/g, '');
                        if (!cleanNum || !isValidLuhnCard(cleanNum)) {
                          setCardError('Please enter a valid card number (Luhn check failed).');
                          return;
                        }
                        const exp = cardExpiry.trim() || '12/29';
                        if (!/^(0[1-9]|1[0-2])\/\d{2}$/.test(exp)) {
                          setCardError('Expiry must be in MM/YY format.');
                          return;
                        }
                        if (cardCvv && (cardCvv.length < 3 || cardCvv.length > 4)) {
                          setCardError('CVV must be 3 or 4 digits.');
                          return;
                        }
                        setCardError(null);
                        setCardSaving(true);
                        try {
                          if (typeof syncAddCard === 'function') {
                            await syncAddCard({
                              number: cardNum,
                              holderName: cardHolder || user?.fullName || 'TRAVELER',
                              expiry: exp,
                            });
                          } else {
                            addCard({
                              number: cardNum,
                              holderName: cardHolder || user?.fullName || 'TRAVELER',
                              expiry: exp,
                            });
                          }
                          setCardNum('');
                          setCardExpiry('');
                          setCardCvv('');
                        } catch (err: unknown) {
                          setCardError((err as Error)?.message || 'Unable to save payment card.');
                        } finally {
                          setCardSaving(false);
                        }
                      }}
                      className="h-10 px-4 rounded-xl bg-[#0E1B2C] dark:bg-white text-white dark:text-[#0E1B2C] text-xs font-extrabold inline-flex items-center gap-1 shrink-0"
                    >
                      <Plus className="w-4 h-4" /> {cardSaving ? 'Saving...' : 'Add Card'}
                    </button>
                  </div>
                </div>
                <p className="text-[11px] text-slate-500">
                  PCI-DSS Tokenized Vault: only card brand, last 4 digits, and token are stored. CVV is never transmitted or saved.
                </p>
              </div>
            )}
          </div>

          <div>
            <button
              type="button"
              data-testid="web-profile-open-currency"
              aria-expanded={activePanel === 'currency'}
              onClick={() => openPanel('currency')}
              className="w-full px-4 py-3.5 flex items-center gap-3.5 text-left hover:bg-slate-50 dark:hover:bg-[#22252D] transition"
            >
              <div className="w-10 h-10 rounded-xl bg-[#F1F5F9] dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] flex items-center justify-center shrink-0">
                <ArrowLeftRight className="w-4.5 h-4.5 text-[#0F172A] dark:text-white" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-extrabold text-[#0E1B2C] dark:text-white">
                  Currency Converter
                </div>
                <div className="text-xs text-slate-500 truncate">
                  Live exchange rates (USD, VND, EUR, JPY)
                </div>
              </div>
              <ChevronRight
                className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ${
                  activePanel === 'currency' ? 'rotate-90 text-[#0B7A75]' : ''
                }`}
              />
            </button>
            {activePanel === 'currency' && (
              <div
                data-testid="web-profile-panel-currency"
                className="px-4 py-4 bg-[#F8FAFC] dark:bg-[#16181D] border-t border-[#E2E8F0]/80 dark:border-[#2A2D35]"
              >
                <div data-testid="web-currency-converter" className="space-y-3">
                  <div className="grid grid-cols-3 gap-2.5">
                    <input
                      type="number"
                      value={convAmount}
                      onChange={(e) => setConvAmount(e.target.value)}
                      className="h-11 px-3 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-white dark:bg-[#121316] font-mono text-sm font-bold"
                    />
                    <select
                      value={fromCurr}
                      onChange={(e) => setFromCurr(e.target.value)}
                      className="h-11 px-3 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-white dark:bg-[#121316] text-xs font-extrabold"
                    >
                      {Object.keys(rates).map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                    <select
                      value={toCurr}
                      onChange={(e) => setToCurr(e.target.value)}
                      className="h-11 px-3 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-white dark:bg-[#121316] text-xs font-extrabold"
                    >
                      {Object.keys(rates).map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                  <div className="p-4 rounded-2xl bg-white dark:bg-[#121316] border border-[#E3E6E0] dark:border-[#2A2D35] font-mono text-xl font-extrabold text-[#0B7A75]">
                    {Number(convAmount || 0).toLocaleString('en-US')} {fromCurr} ={' '}
                    {convertedValue.toLocaleString('en-US', { maximumFractionDigits: 2 })} {toCurr}
                  </div>
                </div>
              </div>
            )}
          </div>

          <div ref={accountRowRef}>
            <button
              type="button"
              data-testid="web-profile-open-account"
              aria-expanded={activePanel === 'account'}
              onClick={() => openPanel('account')}
              className="w-full px-4 py-3.5 flex items-center gap-3.5 text-left hover:bg-slate-50 dark:hover:bg-[#22252D] transition"
            >
              <div className="w-10 h-10 rounded-xl bg-[#F1F5F9] dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] flex items-center justify-center shrink-0">
                <User className="w-4.5 h-4.5 text-[#0F172A] dark:text-white" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-extrabold text-[#0E1B2C] dark:text-white">
                  Account Settings
                </div>
                <div className="text-xs text-slate-500 truncate">
                  Personal details, security &amp; password
                </div>
              </div>
              <ChevronRight
                className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ${
                  activePanel === 'account' ? 'rotate-90 text-[#0B7A75]' : ''
                }`}
              />
            </button>
            {activePanel === 'account' && (
              <div
                data-testid="web-profile-panel-account"
                className="px-4 py-4 bg-[#F8FAFC] dark:bg-[#16181D] border-t border-[#E2E8F0]/80 dark:border-[#2A2D35]"
              >
                <form onSubmit={handleSaveAccount} className="space-y-3.5 max-w-lg">
                  {savedNotice && <div className="text-xs font-bold text-emerald-600">{savedNotice}</div>}
                  <div className="flex items-center gap-3 pb-1">
                    {user?.avatarUrl ? (
                      <img
                        src={user.avatarUrl}
                        alt={user.fullName}
                        className="w-12 h-12 rounded-full object-cover border-2 border-[#0B7A75]"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-full bg-[#0E1B2C] text-white flex items-center justify-center text-sm font-black">
                        {getInitials(user?.fullName || 'N')}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => avatarFileInputRef.current?.click()}
                      disabled={avatarUploading}
                      className="h-9 px-3.5 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-white dark:bg-[#121316] text-xs font-extrabold inline-flex items-center gap-1.5 hover:border-[#0B7A75]"
                    >
                      <Camera className="w-3.5 h-3.5 text-[#0B7A75]" />
                      <span>{avatarUploading ? 'Uploading...' : 'Change Profile Photo'}</span>
                    </button>
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1">Full Name</label>
                    <input
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-white dark:bg-[#121316] text-xs font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1">Phone Number</label>
                    <input
                      type="tel"
                      value={phoneNumber}
                      onChange={(e) => setPhoneNumber(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-white dark:bg-[#121316] text-xs font-semibold"
                    />
                  </div>
                  <button
                    type="submit"
                    className="h-10 px-5 rounded-xl bg-[#0E1B2C] dark:bg-white text-white dark:text-[#0E1B2C] text-xs font-extrabold"
                  >
                    Save Changes
                  </button>
                </form>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Region 3: SYSTEM & SUPPORT */}
      <section className="space-y-2">
        <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 px-1">
          SYSTEM &amp; SUPPORT
        </h3>
        <div className="rounded-[22px] bg-white dark:bg-[#1C1D21] border border-[#E2E8F0] dark:border-[#2A2D35] divide-y divide-[#F1F5F9] dark:divide-[#262932] overflow-hidden">
          <button
            type="button"
            data-testid="web-profile-open-support"
            onClick={() => setSupportOpen(true)}
            className="w-full px-4 py-3.5 flex items-center gap-3.5 text-left hover:bg-slate-50 dark:hover:bg-[#22252D] transition"
          >
            <div className="w-10 h-10 rounded-xl bg-[#F1F5F9] dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] flex items-center justify-center shrink-0">
              <Headphones className="w-4.5 h-4.5 text-[#0F172A] dark:text-white" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-extrabold text-[#0E1B2C] dark:text-white">
                Help &amp; Support · Ticket Support &amp; Refunds
              </div>
              <div className="text-xs text-slate-500 truncate">
                24/7 hotline 1900 6868, AI assistant &amp; refunds
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
          </button>

          <div>
            <button
              type="button"
              data-testid="web-profile-open-legal"
              aria-expanded={activePanel === 'legal'}
              onClick={() => openPanel('legal')}
              className="w-full px-4 py-3.5 flex items-center gap-3.5 text-left hover:bg-slate-50 dark:hover:bg-[#22252D] transition"
            >
              <div className="w-10 h-10 rounded-xl bg-[#F1F5F9] dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4.5 h-4.5 text-[#0F172A] dark:text-white" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-extrabold text-[#0E1B2C] dark:text-white">
                  Legal &amp; Privacy
                </div>
                <div className="text-xs text-slate-500 truncate">
                  Terms of service, GDPR &amp; data rights
                </div>
              </div>
              <ChevronRight
                className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ${
                  activePanel === 'legal' ? 'rotate-90 text-[#0B7A75]' : ''
                }`}
              />
            </button>
            {activePanel === 'legal' && (
              <div
                data-testid="web-profile-panel-legal"
                className="px-4 py-4 bg-[#F8FAFC] dark:bg-[#16181D] border-t border-[#E2E8F0]/80 dark:border-[#2A2D35] text-xs text-slate-600 dark:text-slate-300 space-y-2 leading-relaxed"
              >
                <p>
                  <strong>Privacy-First Architecture:</strong> All itineraries, memories, and squad
                  chat messages default to Private. Public Explore sharing requires your explicit
                  consent and can be revoked instantaneously.
                </p>
                <p>
                  <strong>Email &amp; PII Protection:</strong> Public traveler cards strictly exclude
                  email addresses, phone numbers, and private receipt data.
                </p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Appearance Switcher Card (1:1 Mobile Light Mode | Dark Mode Segmented Pill) */}
      <div className="rounded-[22px] bg-white dark:bg-[#1C1D21] border border-[#E2E8F0] dark:border-[#2A2D35] p-4 space-y-3">
        <div className="text-sm font-extrabold text-[#0E1B2C] dark:text-white">Appearance</div>
        <div className="grid grid-cols-2 rounded-full bg-[#EAECEF] dark:bg-[#121316] p-1">
          <button
            type="button"
            onClick={() => theme !== 'light' && toggleTheme()}
            className={`py-2 rounded-full text-xs font-extrabold transition ${
              theme === 'light'
                ? 'bg-[#111827] text-white shadow-sm'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            Light Mode
          </button>
          <button
            type="button"
            onClick={() => theme !== 'dark' && toggleTheme()}
            className={`py-2 rounded-full text-xs font-extrabold transition ${
              theme === 'dark'
                ? 'bg-white text-[#111827] shadow-sm'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            Dark Mode
          </button>
        </div>
      </div>

      {/* Full-Width Refined Deep Crimson Log Out Button (Harmonized with Nomadix Palette) */}
      <button
        type="button"
        data-testid="web-profile-logout-btn"
        onClick={() => logout()}
        className="w-full h-12 rounded-2xl bg-[#B91C1C] hover:bg-[#991B1B] dark:bg-[#991B1B] dark:hover:bg-[#7F1D1D] text-white text-sm font-extrabold inline-flex items-center justify-center gap-2 shadow-sm transition"
      >
        <LogOut className="w-4 h-4" />
        <span>Log Out</span>
      </button>

      <HelpSupportModal
        visible={supportOpen}
        initialTicketId={supportInitialTicketId}
        onClose={() => {
          setSupportOpen(false);
          setSupportInitialTicketId(null);
          if (searchParams.get('modal') === 'support') setSearchParams({}, { replace: true });
        }}
      />

      <TicketPostBookingModal
        ticket={managingTicket}
        onClose={() => setManagingTicket(null)}
      />
    </div>
  );
}
