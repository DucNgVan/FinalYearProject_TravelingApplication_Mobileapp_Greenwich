import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import TripCardHero from '../../src/components/plan/TripCardHero';
import PlanScreen from '../../src/screens/plan/PlanScreen';
import { useItineraryStore } from '../../src/stores/itinerary.store';
import { useAuthStore } from '../../src/stores/auth.store';
import { useThemeStore } from '../../src/stores/theme.store';
import apiClient from '../../src/api/client';

jest.mock('../../src/api/client', () => ({
  get: jest.fn(),
  post: jest.fn(),
  patch: jest.fn(),
  put: jest.fn(),
  delete: jest.fn(),
  defaults: { baseURL: 'http://localhost:5001/api/v1' },
}));

describe('TDD RED (TD-117): Real Manage DB, Real Squad Invite & Plan Card Member Count', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useThemeStore.getState().setThemeMode('light');
    useAuthStore.setState({
      user: { id: 'user-owner-1', fullName: 'Nguyen Van Duc', email: 'duc@nomadix.vn' },
      isAuthenticated: true,
    });
  });

  test('RED-TD117-FE-01: TripCardHero displays clear member count badge and SQUAD stat to distinguish Solo vs Squad plans', () => {
    const soloTrip = {
      id: 'trip-solo-1',
      title: 'Da Nang Solo Escape',
      destinationCity: 'Da Nang',
      daysCount: 2,
      inviteCode: 'nxsolo99',
      collaborators: [
        { userId: 'user-owner-1', fullName: 'Nguyen Van Duc', role: 'OWNER', status: 'ACCEPTED' },
      ],
      days: [{ dayIndex: 1, items: [{ id: 's1', name: 'My Khe' }] }],
    };

    const squadTrip = {
      id: 'trip-squad-3',
      title: 'Da Nang Squad Trip',
      destinationCity: 'Da Nang',
      daysCount: 3,
      inviteCode: 'nxsquad3',
      collaborators: [
        { userId: 'user-owner-1', fullName: 'Nguyen Van Duc', role: 'OWNER', status: 'ACCEPTED' },
        { userId: 'user-2', fullName: 'Tran Minh Anh', role: 'EDITOR', status: 'ACCEPTED' },
        { userId: 'user-3', fullName: 'Le Quoc Bao', role: 'VIEWER', status: 'ACCEPTED' },
        { userId: 'user-4', fullName: 'Pham Gia Huy', role: 'EDITOR', status: 'PENDING' },
      ],
      days: [{ dayIndex: 1, items: [{ id: 's1', name: 'Dragon Bridge' }] }],
    };

    const soloView = render(<TripCardHero trip={soloTrip} onPress={jest.fn()} />);
    expect(soloView.getByTestId('trip-card-member-pill-trip-solo-1')).toBeTruthy();
    expect(soloView.getByText(/Solo · 1/i)).toBeTruthy();
    expect(soloView.getByTestId('trip-card-squad-count-trip-solo-1')).toBeTruthy();
    expect(soloView.getByText('1 Person')).toBeTruthy();
    expect(soloView.getByText(/nomadix\.app\/join\/nxsolo99/i)).toBeTruthy();

    const squadView = render(<TripCardHero trip={squadTrip} onPress={jest.fn()} />);
    expect(squadView.getByTestId('trip-card-member-pill-trip-squad-3')).toBeTruthy();
    expect(squadView.getByText(/Squad · 3 People/i)).toBeTruthy();
    expect(squadView.getByText(/\+1 pending/i)).toBeTruthy();
    expect(squadView.getByTestId('trip-card-squad-count-trip-squad-3')).toBeTruthy();
    expect(squadView.getByText('3 People')).toBeTruthy();
    expect(squadView.getByText(/nomadix\.app\/join\/nxsquad3/i)).toBeTruthy();
  });

  test('RED-TD117-FE-02: Manage tab renders ZERO hardcoded sample packing items and binds Add/Toggle/Delete directly to DB store actions', async () => {
    const mockAddPacking = jest.fn().mockResolvedValue({});
    const mockTogglePacking = jest.fn().mockResolvedValue({});
    const mockDeletePacking = jest.fn().mockResolvedValue({});
    const mockFetchPacking = jest.fn().mockResolvedValue([]);

    const emptyPackingTrip = {
      id: 'trip-real-manage-1',
      title: 'Hoi An Trip',
      destinationCity: 'Hoi An',
      inviteCode: 'nxhoian1',
      daysCount: 2,
      collaborators: [
        { userId: 'user-owner-1', fullName: 'Nguyen Van Duc', email: 'duc@nomadix.vn', role: 'OWNER', status: 'ACCEPTED' },
      ],
      packingList: [],
      days: [{ dayIndex: 1, items: [{ id: 's1', name: 'Ancient Town' }] }],
    };

    useItineraryStore.setState({
      trips: [emptyPackingTrip],
      currentTrip: emptyPackingTrip,
      fetchTrips: jest.fn().mockResolvedValue([emptyPackingTrip]),
      fetchTripDetails: jest.fn().mockResolvedValue(emptyPackingTrip),
      fetchPackingList: mockFetchPacking,
      addPackingItem: mockAddPacking,
      togglePackingItem: mockTogglePacking,
      deletePackingItem: mockDeletePacking,
    });

    const screen = render(<PlanScreen />);
    fireEvent.press(screen.getByTestId('plan-subtab-squad'));

    // ZERO sample items hardcoded in Manage tab
    expect(screen.queryByText(/Passport & Travel Documents/i)).toBeNull();
    expect(screen.queryByText(/Sunscreen SPF 50\+/i)).toBeNull();
    expect(screen.queryByText(/Power Bank & Charging Cables/i)).toBeNull();
    expect(screen.queryByText(/First Aid & Pain Relief/i)).toBeNull();
    expect(screen.getByTestId('packing-empty-state')).toBeTruthy();

    // Add real packing item -> invokes store addPackingItem
    fireEvent.press(screen.getByTestId('packing-open-add-form-btn'));
    fireEvent.changeText(screen.getByTestId('packing-input-title'), 'Raincoat');
    fireEvent.press(screen.getByTestId('packing-add-item-btn'));
    expect(mockAddPacking).toHaveBeenCalledWith(
      'trip-real-manage-1',
      expect.objectContaining({ title: 'Raincoat' })
    );

    // When DB has a real item, toggle & delete call store actions
    const tripWithDbItem = {
      ...emptyPackingTrip,
      packingList: [
        { id: 'db-pck-1', title: 'Travel Pillow', category: 'Personal', assignee: 'All Squad', checked: false },
      ],
    };
    useItineraryStore.setState({
      trips: [tripWithDbItem],
      currentTrip: tripWithDbItem,
    });

    const screenWithItem = render(<PlanScreen />);
    fireEvent.press(screenWithItem.getByTestId('plan-subtab-squad'));

    expect(screenWithItem.getByText('Travel Pillow')).toBeTruthy();
    fireEvent.press(screenWithItem.getByTestId('checklist-item-db-pck-1'));
    expect(mockTogglePacking).toHaveBeenCalledWith('trip-real-manage-1', 'db-pck-1');

    fireEvent.press(screenWithItem.getByTestId('packing-delete-btn-db-pck-1'));
    expect(mockDeletePacking).toHaveBeenCalledWith('trip-real-manage-1', 'db-pck-1');
  });

  test('RED-TD117-FE-03: inviteCompanion unwraps backend { collaborators } array, Invite modal displays errors, and Plan Hub renders Pending Invitations + Join by Code', async () => {
    // 1. Store unwraps real backend envelope { collaborators: [...] } cleanly into currentTrip & trips
    const baseTrip = {
      id: 'trip-sync-1',
      title: 'Phu Quoc Trip',
      destinationCity: 'Phu Quoc',
      collaborators: [
        { userId: 'user-owner-1', fullName: 'Nguyen Van Duc', email: 'duc@nomadix.vn', role: 'OWNER', status: 'ACCEPTED' },
      ],
      days: [],
    };
    useItineraryStore.setState({ trips: [baseTrip], currentTrip: baseTrip, error: null });

    apiClient.post.mockResolvedValueOnce({
      collaborators: [
        baseTrip.collaborators[0],
        {
          userId: 'user-friend-2',
          fullName: 'Tran Minh Anh',
          email: 'anh@nomadix.vn',
          role: 'EDITOR',
          status: 'PENDING',
        },
      ],
    });

    await useItineraryStore.getState().inviteCompanion('trip-sync-1', {
      email: 'anh@nomadix.vn',
      role: 'EDITOR',
    });

    const updatedState = useItineraryStore.getState();
    expect(updatedState.currentTrip.collaborators).toHaveLength(2);
    expect(updatedState.currentTrip.collaborators[1].fullName).toBe('Tran Minh Anh');
    expect(updatedState.currentTrip.collaborators[1].email).toBe('anh@nomadix.vn');
    expect(updatedState.trips[0].collaborators).toHaveLength(2);

    // 2. Invite Modal shows real error message when backend rejects
    const failingInvite = jest.fn().mockRejectedValueOnce(
      new Error('No Nomadix account found with email ghost@nomadix.vn')
    );
    useItineraryStore.setState({
      trips: [baseTrip],
      currentTrip: baseTrip,
      inviteCompanion: failingInvite,
      searchInvitableUsers: jest.fn().mockResolvedValue([]),
      fetchTrips: jest.fn().mockResolvedValue([baseTrip]),
      fetchTripDetails: jest.fn().mockResolvedValue(baseTrip),
    });

    const detailScreen = render(<PlanScreen />);
    fireEvent.press(detailScreen.getByTestId('trip-detail-invite-btn'));
    fireEvent.changeText(detailScreen.getByPlaceholderText('e.g. friend@example.com'), 'ghost@nomadix.vn');
    fireEvent.press(detailScreen.getByText('Send Invite'));

    await waitFor(() => {
      expect(detailScreen.getByTestId('invite-modal-error')).toBeTruthy();
      expect(detailScreen.getByText(/No Nomadix account found/i)).toBeTruthy();
    });

    // 3. Plan Hub shows Pending Squad Invitations (Accept/Decline) + Join by Invite Code modal
    const mockRespondInvite = jest.fn().mockResolvedValue({});
    const mockJoinByCode = jest.fn().mockResolvedValue({ id: 'trip-joined-9', title: 'Sapa Trip' });

    const invitedTrip = {
      id: 'trip-pending-77',
      title: 'Nha Trang Beach Squad',
      destinationCity: 'Nha Trang',
      daysCount: 3,
      collaborators: [
        { userId: 'other-owner', fullName: 'Tran Minh Anh', email: 'anh@nomadix.vn', role: 'OWNER', status: 'ACCEPTED' },
        { userId: 'user-owner-1', fullName: 'Nguyen Van Duc', email: 'duc@nomadix.vn', role: 'EDITOR', status: 'PENDING' },
      ],
      days: [],
    };

    useItineraryStore.setState({
      trips: [invitedTrip],
      currentTrip: null,
      fetchTrips: jest.fn().mockResolvedValue([invitedTrip]),
      respondToInvite: mockRespondInvite,
      joinTripByCode: mockJoinByCode,
    });

    const hubScreen = render(<PlanScreen />);
    expect(hubScreen.getByTestId('pending-invites-section')).toBeTruthy();
    fireEvent.press(hubScreen.getByTestId('accept-invite-btn-trip-pending-77'));
    expect(mockRespondInvite).toHaveBeenCalledWith('trip-pending-77', 'user-owner-1', 'ACCEPTED');

    fireEvent.press(hubScreen.getByTestId('plan-hub-open-join-btn'));
    expect(hubScreen.getByTestId('join-trip-modal')).toBeTruthy();
    fireEvent.changeText(hubScreen.getByTestId('join-trip-code-input'), 'nxsapa88');
    fireEvent.press(hubScreen.getByTestId('join-trip-submit-btn'));
    await waitFor(() => {
      expect(mockJoinByCode).toHaveBeenCalledWith('nxsapa88');
    });
  });
});
