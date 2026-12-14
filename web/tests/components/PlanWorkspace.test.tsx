import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import PlanHubPage from '../../src/pages/plan/PlanHubPage';
import PlanDetailPage from '../../src/pages/plan/PlanDetailPage';
import { useItineraryStore } from '../../src/stores/itinerary.store';
import { usePlacesStore } from '../../src/stores/places.store';
import { useMemoryStore } from '../../src/stores/memory.store';
import { useAuthStore } from '../../src/stores/auth.store';

describe('Phase W3 RED: Plan Hub, 5-Agent AI Wizard, Mapbox GL Split-Screen, Swap + Undo, Stop Details & Privacy Consent', () => {
  const activeTrip = {
    id: 'trip-w3-dn',
    title: 'Da Nang Coastal Escape',
    destinationCity: 'Da Nang',
    status: 'ACTIVE' as const,
    startDate: '2027-03-10',
    endDate: '2027-03-12',
    tripPace: 'BALANCED',
    privacyLevel: 'PRIVATE' as const,
    allowAnonymousPoiGrounding: false,
    includeAnonymizedExpenses: false,
    ownerId: 'u-owner-1',
    inviteCode: 'nx-dn-999',
    collaborators: [
      { userId: 'u-owner-1', fullName: 'Duc Nguyen', role: 'OWNER' as const, status: 'ACCEPTED' as const },
      { userId: 'u-mate-2', fullName: 'Linh Tran', role: 'EDITOR' as const, status: 'ACCEPTED' as const },
    ],
    days: [
      {
        dayNumber: 1,
        title: 'Coast & Bridges',
        distanceKm: 12.4,
        items: [
          {
            id: 'stop-1',
            name: 'My Khe Beach',
            category: 'Beach',
            startTime: '08:30',
            endTime: '10:30',
            coordinates: { lat: 16.0592, lng: 108.2465 },
            completed: false,
          },
          {
            id: 'stop-2',
            name: 'Dragon Bridge',
            category: 'Landmark',
            startTime: '17:30',
            endTime: '19:00',
            coordinates: { lat: 16.061, lng: 108.227 },
            completed: false,
          },
        ],
      },
      {
        dayNumber: 2,
        title: 'Marble & Peninsula',
        distanceKm: 18.1,
        items: [
          {
            id: 'stop-3',
            name: 'Marble Mountains',
            category: 'Sights',
            startTime: '09:00',
            endTime: '11:30',
            coordinates: { lat: 16.0033, lng: 108.2633 },
            completed: false,
          },
        ],
      },
    ],
  };

  const completedTrip = {
    ...activeTrip,
    id: 'trip-w3-hist',
    title: 'Hanoi Heritage Archive',
    destinationCity: 'Ha Noi',
    status: 'COMPLETED' as const,
    collaborators: [
      { userId: 'u-owner-1', fullName: 'Duc Nguyen', role: 'OWNER' as const, status: 'ACCEPTED' as const },
    ],
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({
      user: { id: 'u-owner-1', fullName: 'Duc Nguyen', email: 'duc@nomadix.app' },
      isAuthenticated: true,
      accessToken: 'tok-w3',
    });
    usePlacesStore.setState({
      spots: [
        { id: 'alt-1', name: 'Son Tra Linh Ung Pagoda', category: 'Culture', coordinates: { lat: 16.1003, lng: 108.2778 } },
      ],
      isPlanningAi: false,
      activePlanningCity: '',
      searchCitySpots: vi.fn().mockResolvedValue([]),
      generateMultiAgentPlan: vi.fn().mockResolvedValue({ days: activeTrip.days, source: 'MULTI_AGENT_AI' }),
    });
    useMemoryStore.setState({
      memoriesByTrip: {
        'trip-w3-dn': [
          {
            id: 'mem-1',
            tripId: 'trip-w3-dn',
            stopId: 'stop-1',
            dayNumber: 1,
            photoUri: 'https://pub-f221d1e71c7047498ed6f79267e39802.r2.dev/social/dn1.jpg',
            caption: 'Morning waves at My Khe',
            authorName: 'Duc Nguyen',
          },
        ],
      },
      isUploading: false,
      fetchTripMemories: vi.fn().mockResolvedValue([]),
      uploadAndAddMemory: vi.fn().mockResolvedValue(null),
    });
    useItineraryStore.setState({
      trips: [activeTrip, completedTrip],
      pendingInvites: [
        {
          id: 'trip-inv-1',
          title: 'Tokyo Ramen Squad',
          destinationCity: 'Tokyo',
          ownerName: 'Minh Le',
          role: 'EDITOR',
        },
      ],
      selectedTrip: activeTrip,
      isLoading: false,
      isOfflineSnapshot: true,
      lastUndoSnapshot: null,
      fetchTrips: vi.fn().mockResolvedValue([activeTrip, completedTrip]),
      selectTrip: vi.fn().mockResolvedValue(activeTrip),
      createTrip: vi.fn().mockResolvedValue(activeTrip),
      updateTripMeta: vi.fn().mockResolvedValue(activeTrip),
      deleteTrip: vi.fn().mockResolvedValue(true),
      joinByInviteCode: vi.fn().mockResolvedValue(activeTrip),
      respondToInvite: vi.fn().mockResolvedValue(true),
      fetchDayAlternatives: vi.fn().mockResolvedValue([
        { id: 'alt-1', name: 'Son Tra Linh Ung Pagoda', category: 'Culture', distanceKm: 4.2 },
      ]),
      editDayStop: vi.fn().mockImplementation(async () => {
        useItineraryStore.setState({ lastUndoSnapshot: activeTrip });
        return activeTrip;
      }),
      undoLastStopEdit: vi.fn().mockResolvedValue(activeTrip),
      updatePrivacy: vi.fn().mockResolvedValue(activeTrip),
      generateRecapLink: vi.fn().mockResolvedValue({ shareUrl: 'https://nomadix.app/recap/abc123', token: 'abc123' }),
      revokeRecapLink: vi.fn().mockResolvedValue(true),
    });
  });

  it('RED-WEB-W3-01: PlanHubPage shows Active vs History split, Pending Invites, Join Code, Offline Read-Only Banner & Solo/Squad badges', () => {
    render(
      <MemoryRouter>
        <PlanHubPage />
      </MemoryRouter>
    );

    expect(screen.getByTestId('web-offline-readonly-banner')).toBeInTheDocument();
    expect(screen.getByText('Da Nang Coastal Escape')).toBeInTheDocument();
    expect(screen.getByText(/Squad · 2/i)).toBeInTheDocument();
    expect(screen.getByText('Tokyo Ramen Squad')).toBeInTheDocument();
    expect(screen.getByTestId('web-join-code-input')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('web-plan-tab-history'));
    expect(screen.getByText('Hanoi Heritage Archive')).toBeInTheDocument();
    expect(screen.getByText(/Solo · 1/i)).toBeInTheDocument();
  });

  it('RED-WEB-W3-02: PlanHubPage opens 5-Step AI Trip Wizard and shows Full-Screen 5-Agent AI Loading Overlay when isPlanningAi is true', () => {
    usePlacesStore.setState({ isPlanningAi: true, activePlanningCity: 'Da Nang' });
    render(
      <MemoryRouter>
        <PlanHubPage />
      </MemoryRouter>
    );

    expect(screen.getByTestId('web-multi-agent-overlay')).toBeInTheDocument();
    expect(screen.getByText(/Scout/i)).toBeInTheDocument();

    act(() => {
      usePlacesStore.setState({ isPlanningAi: false });
    });
    fireEvent.click(screen.getByTestId('web-new-plan-btn'));
    expect(screen.getByTestId('web-trip-wizard-modal')).toBeInTheDocument();
  });

  it('RED-WEB-W3-03: PlanDetailPage renders Desktop Split-Screen with MapboxRouteMap and NEVER renders a Delete button in Plan Details header', () => {
    render(
      <MemoryRouter initialEntries={['/plan/trip-w3-dn']}>
        <Routes>
          <Route path="/plan/:tripId" element={<PlanDetailPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByTestId('web-mapbox-route-map')).toBeInTheDocument();
    expect(screen.getAllByText('My Khe Beach').length).toBeGreaterThan(0);
    expect(screen.queryByTestId('web-plan-detail-delete-btn')).toBeNull();
  });

  it('RED-WEB-W3-04: Clicking Swap opens SwapStopModal and applying a swap displays Undo bar', async () => {
    render(
      <MemoryRouter initialEntries={['/plan/trip-w3-dn']}>
        <Routes>
          <Route path="/plan/:tripId" element={<PlanDetailPage />} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.click(screen.getByTestId('web-swap-stop-btn-stop-1'));
    await waitFor(() => {
      expect(screen.getByTestId('web-swap-stop-modal')).toBeInTheDocument();
    });

    await waitFor(() => {
      expect(screen.getByText('Son Tra Linh Ung Pagoda')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId('web-swap-apply-alt-1'));

    await waitFor(() => {
      expect(screen.getByTestId('web-stop-undo-btn')).toBeInTheDocument();
    });
  });

  it('RED-WEB-W3-05: Clicking a stop opens StopDetailModal with single Add Photo button and check-in gallery', () => {
    render(
      <MemoryRouter initialEntries={['/plan/trip-w3-dn']}>
        <Routes>
          <Route path="/plan/:tripId" element={<PlanDetailPage />} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.click(screen.getByTestId('web-stop-card-stop-1'));
    expect(screen.getByTestId('web-stop-detail-modal')).toBeInTheDocument();
    expect(screen.getByTestId('web-stop-add-photo-btn')).toBeInTheDocument();
    expect(screen.getByText('Morning waves at My Khe')).toBeInTheDocument();
  });

  it('RED-WEB-W3-06: Privacy Shield opens TripPrivacyConsentModal with POI grounding OFF by default and Web Recap generator', async () => {
    render(
      <MemoryRouter initialEntries={['/plan/trip-w3-dn']}>
        <Routes>
          <Route path="/plan/:tripId" element={<PlanDetailPage />} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.click(screen.getByTestId('web-plan-privacy-btn'));
    expect(screen.getByTestId('web-privacy-consent-modal')).toBeInTheDocument();
    const poiToggle = screen.getByTestId('web-privacy-poi-toggle') as HTMLInputElement;
    expect(poiToggle.checked).toBe(false);

    fireEvent.click(screen.getByTestId('web-recap-generate-btn'));
    await waitFor(() => {
      expect(screen.getByText(/nomadix\.app\/recap\/abc123/i)).toBeInTheDocument();
    });
  });
});
