import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import ExplorePage from '../../src/pages/explore/ExplorePage';
import ProfilePage from '../../src/pages/profile/ProfilePage';
import { useBlueprintStore } from '../../src/stores/blueprint.store';
import { useAuthStore } from '../../src/stores/auth.store';
import { useGamificationStore } from '../../src/stores/gamification.store';
import { useBookingStore } from '../../src/stores/booking.store';
import { usePaymentStore } from '../../src/stores/payment.store';
import { useCurrencyStore } from '../../src/stores/currency.store';

describe('TDD RED (TD-154): Explore Mouse Drag-to-Scroll & Profile Inline Service Accordion', () => {
  const multiPhotoBp = {
    id: 'bp-drag-1',
    title: 'Da Nang Photo Crawl',
    destinationCity: 'Da Nang',
    country: 'Vietnam',
    totalDays: 2,
    stopCount: 4,
    totalDistanceKm: 12.4,
    tripPace: 'BALANCED',
    budgetRangeLabel: '2.5M VND',
    privacyLevel: 'PUBLIC_BLUEPRINT_SELECTED_PHOTOS',
    approvedPhotos: [
      {
        id: 'ph-1',
        photoUri: 'https://pub-f221d1e71c7047498ed6f79267e39802.r2.dev/social/dn-1.jpg',
        locationName: 'My Khe Beach',
      },
      {
        id: 'ph-2',
        photoUri: 'https://pub-f221d1e71c7047498ed6f79267e39802.r2.dev/social/dn-2.jpg',
        locationName: 'Dragon Bridge',
      },
      {
        id: 'ph-3',
        photoUri: 'https://pub-f221d1e71c7047498ed6f79267e39802.r2.dev/social/dn-3.jpg',
        locationName: 'Ba Na Hills',
      },
    ],
    author: {
      id: 'u-drag-1',
      displayName: 'Duc Nguyen',
      level: 4,
      xp: 1200,
    },
    likesCount: 5,
    savesCount: 2,
    forkCount: 1,
    days: [{ dayNumber: 1, title: 'Day 1', items: [{ id: 's1', name: 'My Khe Beach', category: 'Beach' }] }],
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    useBlueprintStore.setState({
      blueprints: [multiPhotoBp],
      savedBlueprintIds: [],
      isLoading: false,
      isForking: false,
      fetchBlueprints: vi.fn().mockResolvedValue([multiPhotoBp]),
      forkBlueprint: vi.fn().mockResolvedValue({ itinerary: { id: 'fork-1' } }),
      toggleLikeBlueprint: vi.fn(),
      toggleSaveBlueprint: vi.fn(),
    });
    useAuthStore.setState({
      user: {
        id: 'u-prof-acc-1',
        fullName: 'Duc Nguyen',
        email: 'duc@nomadix.app',
        phoneNumber: '+84901234567',
      },
      isAuthenticated: true,
      accessToken: 'tok-acc',
      logout: vi.fn(),
      updateProfile: vi.fn().mockResolvedValue(true),
      fetchCurrentUser: vi.fn().mockResolvedValue(null),
    });
    useGamificationStore.setState({
      level: 3,
      xp: 900,
      nextLevelXp: 1200,
      tripsCount: 2,
      checkinsCount: 6,
      earnedBadges: [],
      fetchProfile: vi.fn().mockResolvedValue(null),
    });
    useBookingStore.setState({
      bookedTickets: [
        {
          id: 'tkt-acc-1',
          pnr: 'NX7788',
          flight: {
            id: 'f1',
            airlineName: 'Vietnam Airlines',
            flightNumber: 'VN 240',
            origin: 'SGN',
            destination: 'DAD',
            departureTime: '2027-04-10T08:00:00Z',
            arrivalTime: '2027-04-10T09:20:00Z',
            durationMinutes: 80,
            stops: 0,
            price: { amount: 1500000, currency: 'VND' },
          },
          passengers: [{ fullName: 'Duc Nguyen', seat: '12A' }],
          totalAmount: 1500000,
          paymentRef: 'PAY-ACC-1',
          bookedAt: '2026-12-16T08:00:00Z',
        },
      ],
      bookedHotels: [
        {
          id: 'hb-acc-1',
          voucherCode: 'NX-HTL-9911',
          hotel: { id: 'h1', name: 'Novotel Danang', city: 'Da Nang', pricePerNight: 2100000 },
          checkIn: '2027-04-10',
          checkOut: '2027-04-12',
          guests: 2,
          rooms: 1,
          guestName: 'Duc Nguyen',
          totalAmount: 4200000,
          paymentRef: 'PAY-ACC-2',
          bookedAt: '2026-12-16T08:05:00Z',
        },
      ],
    });
    usePaymentStore.setState({
      cards: [{ id: 'c-acc-1', brand: 'VISA', last4: '4242', holderName: 'DUC NGUYEN', isDefault: true }],
      fetchCards: vi.fn().mockResolvedValue([]),
    });
    useCurrencyStore.setState({
      rates: { USD: 1, VND: 25400, EUR: 0.92, JPY: 154 },
      fetchRates: vi.fn().mockResolvedValue(null),
    });
  });

  it('RED-EXP-DRAG-01: Explore photo carousel & city chips support mouse drag-to-scroll, disable native image drag, and provide prev/next scroll controls', () => {
    render(
      <MemoryRouter>
        <ExplorePage />
      </MemoryRouter>
    );

    const carousel = screen.getByTestId('web-blueprint-carousel-bp-drag-1');
    Object.defineProperty(carousel, 'scrollLeft', { writable: true, value: 0 });
    Object.defineProperty(carousel, 'scrollWidth', { configurable: true, value: 900 });
    Object.defineProperty(carousel, 'clientWidth', { configurable: true, value: 360 });

    // Images inside carousel must disable native browser drag-ghost
    const imgs = carousel.querySelectorAll('img');
    expect(imgs.length).toBe(3);
    imgs.forEach((img) => {
      expect(img.getAttribute('draggable')).toBe('false');
    });

    // Mouse drag left (clientX 300 -> 150) should increase scrollLeft by ~150px
    fireEvent.mouseDown(carousel, { clientX: 300, button: 0 });
    fireEvent.mouseMove(carousel, { clientX: 150 });
    fireEvent.mouseUp(carousel);
    expect(carousel.scrollLeft).toBeGreaterThan(100);

    // Carousel next button exists for multi-photo cards
    const nextBtn = screen.getByTestId('web-blueprint-carousel-next-bp-drag-1');
    expect(nextBtn).toBeInTheDocument();

    // City chips strip also supports mouse drag-to-scroll
    const cityStrip = screen.getByTestId('web-explore-city-chips');
    Object.defineProperty(cityStrip, 'scrollLeft', { writable: true, value: 0 });
    fireEvent.mouseDown(cityStrip, { clientX: 250, button: 0 });
    fireEvent.mouseMove(cityStrip, { clientX: 130 });
    fireEvent.mouseUp(cityStrip);
    expect(cityStrip.scrollLeft).toBeGreaterThan(80);
  });

  it('RED-PROF-ACC-01: Clicking My Tickets on Profile expands inline directly below the My Tickets row (no detached top card) and toggles closed on second click', () => {
    render(
      <MemoryRouter initialEntries={['/profile']}>
        <ProfilePage />
      </MemoryRouter>
    );

    const ticketsBtn = screen.getByTestId('web-profile-open-tickets');
    fireEvent.click(ticketsBtn);

    const ticketsPanel = screen.getByTestId('web-profile-panel-tickets');
    expect(ticketsPanel).toBeInTheDocument();
    expect(ticketsPanel).toHaveTextContent('NX7788');

    // Must render directly as the immediate next sibling right underneath the clicked My Tickets button
    expect(ticketsBtn.nextElementSibling).toBe(ticketsPanel);

    // Second click collapses it cleanly
    fireEvent.click(ticketsBtn);
    expect(screen.queryByTestId('web-profile-panel-tickets')).toBeNull();
  });

  it('RED-PROF-ACC-02: Clicking My Bookings, Payment Methods, Currency Converter, Account Settings & Legal expands each inline directly underneath its own row', () => {
    render(
      <MemoryRouter initialEntries={['/profile']}>
        <ProfilePage />
      </MemoryRouter>
    );

    const pairs: Array<[string, string]> = [
      ['web-profile-open-bookings', 'web-profile-panel-bookings'],
      ['web-profile-open-cards', 'web-profile-panel-cards'],
      ['web-profile-open-currency', 'web-profile-panel-currency'],
      ['web-profile-open-account', 'web-profile-panel-account'],
      ['web-profile-open-legal', 'web-profile-panel-legal'],
    ];

    for (const [btnTestId, panelTestId] of pairs) {
      const btn = screen.getByTestId(btnTestId);
      fireEvent.click(btn);
      const panel = screen.getByTestId(panelTestId);
      expect(panel).toBeInTheDocument();
      expect(btn.nextElementSibling).toBe(panel);
    }
  });
});
