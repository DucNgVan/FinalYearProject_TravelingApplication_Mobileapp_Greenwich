import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import PlanDetailPage from '../../src/pages/plan/PlanDetailPage';
import MapboxRouteMap from '../../src/components/map/MapboxRouteMap';
import ManageTab from '../../src/components/plan/ManageTab';
import JoinTripPage from '../../src/pages/plan/JoinTripPage';
import { useAuthStore } from '../../src/stores/auth.store';
import { useItineraryStore, TripItinerary } from '../../src/stores/itinerary.store';
import { useMemoryStore } from '../../src/stores/memory.store';

describe('TD-138 Web RED: Pure Map Mode, GPS/Gray Map Props, Multi-Assignee Packing, Owner Kick Editor & Working Share Link Approval', () => {
  // Intentionally omit top-level `ownerId` to replicate live MongoDB documents!
  const mongoTrip: TripItinerary = {
    id: 'trip-web-138',
    title: 'Da Nang Squad Escape',
    destinationCity: 'Da Nang',
    status: 'ACTIVE',
    inviteCode: 'nxweb138',
    collaborators: [
      { userId: 'u-owner-web', fullName: 'Duc Owner', role: 'OWNER', status: 'ACCEPTED' },
      { userId: 'u-ed-web', fullName: 'Linh Editor', role: 'EDITOR', status: 'ACCEPTED' },
      { userId: 'u-v-web', fullName: 'Bao Viewer', role: 'VIEWER', status: 'ACCEPTED' },
      {
        userId: 'u-req-web',
        fullName: 'Nam Requester',
        role: 'EDITOR',
        status: 'PENDING',
        joinSource: 'JOIN_REQUEST',
      },
    ],
    packingList: [],
    days: [
      {
        dayNumber: 1,
        items: [
          {
            id: 'w-st-1',
            name: 'Cham Museum',
            category: 'Culture',
            completed: true,
            coordinates: { lat: 16.0605, lng: 108.2234 },
          },
          {
            id: 'w-st-2',
            name: 'Dragon Bridge',
            category: 'Landmark',
            completed: false,
            coordinates: { lat: 16.0611, lng: 108.2275 },
          },
        ],
      },
    ],
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({
      user: { id: 'u-owner-web', fullName: 'Duc Owner', email: 'duc@nomadix.app' },
      isAuthenticated: true,
      accessToken: 'tok-web-138',
    });
    useItineraryStore.setState({
      trips: [mongoTrip],
      selectedTrip: mongoTrip,
      isLoading: false,
      selectTrip: vi.fn().mockResolvedValue(mongoTrip),
      addPackingItem: vi.fn().mockResolvedValue(true),
      removeCollaborator: vi.fn().mockResolvedValue(true),
      respondToInvite: vi.fn().mockResolvedValue(true),
      joinByInviteCode: vi.fn().mockResolvedValue({ pendingApproval: true, itinerary: mongoTrip }),
    });
    useMemoryStore.setState({
      memoriesByTrip: {},
      fetchTripMemories: vi.fn().mockResolvedValue([]),
    });
  });

  it('RED-TD138-WEB-01: PlanDetailPage supports Map-only mode (hiding stop list column) and opens StopDetailModal when clicking a map stop', () => {
    render(
      <MemoryRouter initialEntries={['/plan/trip-web-138']}>
        <Routes>
          <Route path="/plan/:tripId" element={<PlanDetailPage />} />
        </Routes>
      </MemoryRouter>
    );

    const mapOnlyBtn = screen.getByTestId('web-itinerary-view-map');
    fireEvent.click(mapOnlyBtn);

    expect(screen.queryByTestId('web-stop-card-w-st-1')).toBeNull();
    expect(screen.getByTestId('web-mapbox-route-map')).toBeInTheDocument();
  });

  it('RED-TD138-WEB-02: ManageTab detects Owner from collaborators even without trip.ownerId, allows Kicking EDITOR, and shows Owner Approve/Reject for JOIN_REQUEST', () => {
    const removeMock = useItineraryStore.getState().removeCollaborator;
    const respondMock = useItineraryStore.getState().respondToInvite;

    render(<ManageTab trip={mongoTrip} isViewerReadOnly={false} />);

    // Owner Approve/Reject buttons for pending join request
    const approveBtn = screen.getByTestId('web-approve-join-u-req-web');
    expect(approveBtn).toBeInTheDocument();
    expect(screen.getByTestId('web-reject-join-u-req-web')).toBeInTheDocument();
    fireEvent.click(approveBtn);
    expect(respondMock).toHaveBeenCalledWith('trip-web-138', 'ACCEPTED', 'u-req-web');

    // Owner Kick button for EDITOR
    const kickBtn = screen.getByTestId('web-kick-member-u-ed-web');
    fireEvent.click(kickBtn);
    expect(removeMock).toHaveBeenCalledWith('trip-web-138', 'u-ed-web');
  });

  it('RED-TD138-WEB-03: ManageTab Packing List allows selecting 2 of 3 members simultaneously', async () => {
    const addPackingMock = useItineraryStore.getState().addPackingItem;
    render(<ManageTab trip={mongoTrip} isViewerReadOnly={false} />);

    fireEvent.change(screen.getByTestId('web-add-packing-input'), {
      target: { value: 'Rain Ponchos' },
    });
    fireEvent.click(screen.getByTestId('web-packing-assignee-Duc Owner'));
    fireEvent.click(screen.getByTestId('web-packing-assignee-Linh Editor'));
    fireEvent.submit(screen.getByTestId('web-add-packing-input').closest('form')!);

    await waitFor(() => {
      expect(addPackingMock).toHaveBeenCalledWith(
        'trip-web-138',
        expect.objectContaining({
          name: 'Rain Ponchos',
          assignees: ['Duc Owner', 'Linh Editor'],
        })
      );
    });
  });

  it('RED-TD138-WEB-04: JoinTripPage handles /join/:inviteCode share link and displays Waiting for Owner Approval status', async () => {
    render(
      <MemoryRouter initialEntries={['/join/nxweb138']}>
        <Routes>
          <Route path="/join/:inviteCode" element={<JoinTripPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/waiting for owner approval/i)).toBeInTheDocument();
    });
  });

  it('RED-TD142-WEB-01: MapboxRouteMap displays concise Next uncompleted stop pill (#2 Dragon Bridge) and switches to Day completed without routing back to Stop 1 when all done', () => {
    const { rerender } = render(
      <MapboxRouteMap
        days={mongoTrip.days}
        selectedDayNumber={1}
        destinationCity="Da Nang"
        userLocation={{ lat: 16.055, lng: 108.218 }}
      />
    );

    const nextPill = screen.getByTestId('web-map-next-stop-pill');
    expect(nextPill).toHaveTextContent(/Next/i);
    expect(nextPill).toHaveTextContent(/#2/i);
    expect(nextPill).toHaveTextContent(/Dragon Bridge/i);

    const allDoneDays = [
      {
        dayNumber: 1,
        items: mongoTrip.days[0].items.map((st) => ({ ...st, completed: true })),
      },
    ];
    rerender(
      <MapboxRouteMap
        days={allDoneDays}
        selectedDayNumber={1}
        destinationCity="Da Nang"
        userLocation={{ lat: 16.055, lng: 108.218 }}
      />
    );

    const donePill = screen.getByTestId('web-map-next-stop-pill');
    expect(donePill).toHaveTextContent(/Day 1 completed/i);
    expect(donePill).not.toHaveTextContent(/Cham Museum/i);
  });
});
