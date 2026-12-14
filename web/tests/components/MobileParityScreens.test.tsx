import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import HotelsPage from '../../src/pages/booking/HotelsPage';
import FlightsPage from '../../src/pages/booking/FlightsPage';
import PlanHubPage from '../../src/pages/plan/PlanHubPage';
import ProfilePage from '../../src/pages/profile/ProfilePage';
import { useAuthStore } from '../../src/stores/auth.store';
import { useBookingStore } from '../../src/stores/booking.store';
import { usePaymentStore } from '../../src/stores/payment.store';
import { useItineraryStore } from '../../src/stores/itinerary.store';
import { usePlacesStore } from '../../src/stores/places.store';
import { useGamificationStore } from '../../src/stores/gamification.store';
import { useCurrencyStore } from '../../src/stores/currency.store';

describe('TD-135 RED: Web Hotels, Plan Hub, Profile & Flights 1:1 Visual Parity with Mobile', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({
      user: { id: 'u-1', fullName: 'Duc Nguyen', email: 'duc@nomadix.app', role: 'Explorer' },
      isAuthenticated: true,
      accessToken: 'tok-parity',
      logout: vi.fn(),
      updateProfile: vi.fn().mockResolvedValue(true),
    });
    useBookingStore.setState({
      flights: [],
      hotels: [],
      bookedTickets: [],
      bookedHotels: [],
      isLoadingFlights: false,
      isLoadingHotels: false,
      searchFlights: vi.fn().mockResolvedValue([]),
      searchHotels: vi.fn().mockResolvedValue([]),
    });
    usePaymentStore.setState({
      cards: [{ id: 'c1', brand: 'Visa', last4: '4242', holderName: 'DUC NGUYEN', isDefault: true }],
    });
    useItineraryStore.setState({
      trips: [
        {
          id: 'trip-dn-1',
          title: 'Da Nang Expedition',
          destinationCity: 'Da Nang',
          status: 'ACTIVE',
          ownerId: 'u-1',
          inviteCode: 'nx-dn-77',
          collaborators: [
            { userId: 'u-1', fullName: 'Duc Nguyen', role: 'OWNER', status: 'ACCEPTED' },
            { userId: 'u-2', fullName: 'Minh Anh', role: 'EDITOR', status: 'ACCEPTED' },
          ],
          days: [{ dayNumber: 1, title: 'Day 1', items: [{ id: 's1', name: 'My Khe Beach' }] }],
        },
      ],
      pendingInvites: [],
      isLoading: false,
      isOfflineSnapshot: false,
      fetchTrips: vi.fn().mockResolvedValue([]),
    });
    usePlacesStore.setState({ isPlanningAi: false, activePlanningCity: '' });
    useGamificationStore.setState({
      level: 3,
      xp: 820,
      nextLevelXp: 1500,
      tripsCount: 4,
      checkinsCount: 9,
      earnedBadges: [],
      fetchProfile: vi.fn().mockResolvedValue(null),
    });
    useCurrencyStore.setState({
      rates: { USD: 1, VND: 25400 },
      fetchRates: vi.fn().mockResolvedValue(null),
    });
  });

  it('RED-WEB-PARITY-01: HotelsPage matches Mobile HotelSearchScreen (Quick City Chips, Collapsible Summary Card, Explore By Vibe, Nearby Stays & Squad Stay Perks)', () => {
    render(
      <MemoryRouter>
        <HotelsPage />
      </MemoryRouter>
    );

    expect(screen.getByText(/Where to stay/i)).toBeInTheDocument();
    expect(screen.getByTestId('web-hotel-summary-card')).toBeInTheDocument();
    expect(screen.getByTestId('web-hotel-city-chip-Da Nang')).toBeInTheDocument();
    expect(screen.getByText(/Explore By Vibe/i)).toBeInTheDocument();
    expect(screen.getByText(/Nearby Stays Around You/i)).toBeInTheDocument();
    expect(screen.getByText(/Nomadix Squad Stay Perks/i)).toBeInTheDocument();
  });

  it('RED-WEB-PARITY-02: PlanHubPage renders Mobile TripCardHero perforated Squad Boarding Pass cards (DURATION | SPOTS | SQUAD | ACCESS, invite link & NX badge)', () => {
    render(
      <MemoryRouter>
        <PlanHubPage />
      </MemoryRouter>
    );

    expect(screen.getByText(/NOMADIX SQUAD BOARDING PASS/i)).toBeInTheDocument();
    expect(screen.getByTestId('web-trip-boarding-card-trip-dn-1')).toBeInTheDocument();
    expect(screen.getByText('DURATION')).toBeInTheDocument();
    expect(screen.getByText('SPOTS')).toBeInTheDocument();
    expect(screen.getByText('SQUAD')).toBeInTheDocument();
    expect(screen.getByText('ACCESS')).toBeInTheDocument();
    expect(screen.getByText('nomadix.app/join/nx-dn-77')).toBeInTheDocument();
    expect(screen.getByTestId('web-trip-nx-badge-trip-dn-1')).toHaveTextContent('NX');
  });

  it('RED-WEB-PARITY-03: ProfilePage matches Mobile ProfileScreen grouped sections (SERVICES & BOOKINGS, PAYMENT & FINANCE, SYSTEM & SUPPORT, Appearance Light/Dark pill, Log Out)', () => {
    render(
      <MemoryRouter>
        <ProfilePage />
      </MemoryRouter>
    );

    expect(screen.getByText('SERVICES & BOOKINGS')).toBeInTheDocument();
    expect(screen.getByText('PAYMENT & FINANCE')).toBeInTheDocument();
    expect(screen.getByText('SYSTEM & SUPPORT')).toBeInTheDocument();
    expect(screen.getByText('Appearance')).toBeInTheDocument();
    expect(screen.getByText('Light Mode')).toBeInTheDocument();
    expect(screen.getByText('Dark Mode')).toBeInTheDocument();
    expect(screen.getByText('Log Out')).toBeInTheDocument();
  });

  it('RED-WEB-PARITY-04: FlightsPage matches Mobile FlightSearchScreen header (Find Flights) and international Quick Route Chips', () => {
    render(
      <MemoryRouter>
        <FlightsPage />
      </MemoryRouter>
    );

    expect(screen.getByText(/Find Flights/i)).toBeInTheDocument();
    expect(screen.getByTestId('web-flight-quick-route-SGN-DAD')).toBeInTheDocument();
    expect(screen.getByTestId('web-flight-quick-route-SGN-SIN')).toBeInTheDocument();
    expect(screen.getByTestId('web-flight-quick-route-HAN-NRT')).toBeInTheDocument();
  });
});
