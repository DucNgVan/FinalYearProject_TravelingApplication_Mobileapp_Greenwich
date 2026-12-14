import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import MapboxRouteMap from '../../src/components/map/MapboxRouteMap';
import PlanHubPage from '../../src/pages/plan/PlanHubPage';
import ManageTab from '../../src/components/plan/ManageTab';
import ExpensesTab from '../../src/components/plan/ExpensesTab';
import ProfilePage from '../../src/pages/profile/ProfilePage';
import { useAuthStore } from '../../src/stores/auth.store';
import { useItineraryStore, TripItinerary } from '../../src/stores/itinerary.store';
import { useExpenseStore } from '../../src/stores/expense.store';
import { useGamificationStore } from '../../src/stores/gamification.store';
import { useCurrencyStore } from '../../src/stores/currency.store';

describe('TD-143 Web RED: Map GPS Control, Plan Delete/Leave, Expense Exact Split + Errors, Avatar Upload & Deep Crimson Logout', () => {
  const ownerTrip: TripItinerary = {
    id: 'trip-own-143',
    title: 'Da Nang Squad Trip',
    destinationCity: 'Da Nang',
    status: 'ACTIVE',
    inviteCode: 'nx143w',
    collaborators: [
      { userId: 'u-143', fullName: 'Duc Owner', email: 'duc@nomadix.vn', role: 'OWNER', status: 'ACCEPTED' },
      { userId: 'u-peer', fullName: 'Linh Peer', email: 'linh@nomadix.vn', role: 'EDITOR', status: 'ACCEPTED' },
    ],
    packingList: [],
    days: [
      {
        dayNumber: 1,
        items: [
          {
            id: 's-1',
            name: 'Cham Museum',
            category: 'Culture',
            completed: false,
            coordinates: { lat: 16.0605, lng: 108.2234 },
          },
        ],
      },
    ],
  };

  const viewerTrip: TripItinerary = {
    ...ownerTrip,
    id: 'trip-view-143',
    title: 'Shared Viewer Trip',
    collaborators: [
      { userId: 'u-other-owner', fullName: 'Other Owner', role: 'OWNER', status: 'ACCEPTED' },
      { userId: 'u-143', fullName: 'Duc Viewer', email: 'duc@nomadix.vn', role: 'VIEWER', status: 'ACCEPTED' },
    ],
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({
      user: { id: 'u-143', fullName: 'Duc Owner', email: 'duc@nomadix.vn', avatarUrl: null },
      isAuthenticated: true,
      isGuest: false,
      accessToken: 'tok-web-143',
      updateProfile: vi.fn().mockResolvedValue({
        id: 'u-143',
        fullName: 'Duc Owner',
        email: 'duc@nomadix.vn',
        avatarUrl: 'https://cdn.nomadix.app/avatars/web-143.jpg',
      }),
      logout: vi.fn(),
    });
    useItineraryStore.setState({
      trips: [ownerTrip, viewerTrip],
      pendingInvites: [],
      selectedTrip: ownerTrip,
      isLoading: false,
      fetchTrips: vi.fn().mockResolvedValue([ownerTrip, viewerTrip]),
      deleteTrip: vi.fn().mockResolvedValue(true),
      removeCollaborator: vi.fn().mockResolvedValue(true),
    });
    useExpenseStore.setState({
      expensesByTrip: { 'trip-own-143': [] },
      balancesByTrip: { 'trip-own-143': { totalSpend: 0, netBalances: [], settlements: [] } },
      isLoading: false,
      fetchTripExpenses: vi.fn().mockResolvedValue([]),
      addTripExpense: vi.fn().mockResolvedValue({ ok: false, error: 'Split amounts must match total' }),
    });
    useGamificationStore.setState({
      level: 2,
      xp: 350,
      nextLevelXp: 500,
      tripsCount: 2,
      checkinsCount: 1,
      earnedBadges: [],
      fetchProfile: vi.fn().mockResolvedValue(undefined),
    });
    useCurrencyStore.setState({
      rates: { USD: 1, VND: 25400 },
      fetchRates: vi.fn().mockResolvedValue(undefined),
    });
  });

  it('RED-TD143-WEB-01: MapboxRouteMap exposes GPS locate button and live GPS active indicator', () => {
    const onRequestGps = vi.fn();
    render(
      <MapboxRouteMap
        days={ownerTrip.days}
        selectedDayNumber={1}
        destinationCity="Da Nang"
        userLocation={{ lat: 16.055, lng: 108.218 }}
        onRequestGps={onRequestGps}
      />
    );

    const gpsBtn = screen.getByTestId('web-map-gps-btn');
    expect(gpsBtn).toBeInTheDocument();
    expect(gpsBtn).toHaveTextContent(/GPS/i);
    fireEvent.click(gpsBtn);
    expect(onRequestGps).toHaveBeenCalledTimes(1);
  });

  it('RED-TD143-WEB-02: PlanHub confirms before deleting Owner plan, Manage supports Leave Trip for Viewer and Delete Plan for Owner, and ExpensesTab surfaces exact split & error banner', async () => {
    const deleteMock = useItineraryStore.getState().deleteTrip;
    const removeMock = useItineraryStore.getState().removeCollaborator;

    render(
      <MemoryRouter>
        <PlanHubPage />
      </MemoryRouter>
    );

    // Owner delete opens confirmation modal rather than deleting instantly
    const delBtn = screen.getByTestId('web-delete-trip-btn-trip-own-143');
    fireEvent.click(delBtn);
    expect(deleteMock).not.toHaveBeenCalled();
    const confirmBtn = screen.getByTestId('web-confirm-delete-trip-btn');
    fireEvent.click(confirmBtn);
    expect(deleteMock).toHaveBeenCalledWith('trip-own-143');

    // Viewer in ManageTab sees clear view-only notice and Leave Trip button
    const { rerender } = render(
      <MemoryRouter>
        <ManageTab trip={viewerTrip} isViewerReadOnly={true} />
      </MemoryRouter>
    );
    expect(screen.getByTestId('web-viewer-access-notice')).toBeInTheDocument();
    const leaveBtn = screen.getByTestId('web-leave-trip-btn');
    fireEvent.click(leaveBtn);
    expect(removeMock).toHaveBeenCalledWith('trip-view-143', 'u-143');

    // Owner in ManageTab sees Delete Plan action in Trip Management card
    rerender(
      <MemoryRouter>
        <ManageTab trip={ownerTrip} isViewerReadOnly={false} />
      </MemoryRouter>
    );
    expect(screen.getByTestId('web-manage-delete-trip-btn')).toBeInTheDocument();

    // ExpensesTab sends customSplits on EXACT and surfaces error message when failing
    const addExpMock = useExpenseStore.getState().addTripExpense;
    render(<ExpensesTab trip={ownerTrip} isViewerReadOnly={false} />);
    fireEvent.click(screen.getByTestId('web-add-expense-btn'));
    fireEvent.change(screen.getByTestId('web-expense-title-input'), {
      target: { value: 'Dinner' },
    });
    fireEvent.change(screen.getByTestId('web-expense-amount-input'), {
      target: { value: '300000' },
    });
    fireEvent.click(screen.getByTestId('web-split-mode-exact'));
    fireEvent.submit(screen.getByTestId('web-expense-title-input').closest('form')!);

    await waitFor(() => {
      expect(addExpMock).toHaveBeenCalledWith(
        'trip-own-143',
        expect.objectContaining({
          splitStrategy: 'exact',
          customSplits: expect.any(Array),
        })
      );
      expect(screen.getByTestId('web-expense-error-banner')).toHaveTextContent(/Split amounts must match total/i);
    });
  });

  it('RED-TD143-WEB-03: ProfilePage allows uploading a new avatar image and styles Log Out with refined deep crimson', async () => {
    const updateMock = useAuthStore.getState().updateProfile;

    // Mock FileReader so file upload resolves synchronously in jsdom
    const origFileReader = globalThis.FileReader;
    class MockFileReader {
      result = 'data:image/png;base64,AAAA';
      onload: null | (() => void) = null;
      readAsDataURL() {
        if (this.onload) this.onload();
      }
    }
    // @ts-expect-error test mock
    globalThis.FileReader = MockFileReader;

    try {
      render(
        <MemoryRouter>
          <ProfilePage />
        </MemoryRouter>
      );

      const fileInput = screen.getByTestId('web-avatar-file-input');
      const file = new File(['img'], 'avatar.png', { type: 'image/png' });
      fireEvent.change(fileInput, { target: { files: [file] } });

      await waitFor(() => {
        expect(updateMock).toHaveBeenCalledWith(
          expect.objectContaining({
            avatarFileData: expect.stringMatching(/^data:image\//),
          })
        );
      });

      const logoutBtn = screen.getByTestId('web-profile-logout-btn');
      expect(logoutBtn.className).toContain('bg-[#B91C1C]');
      expect(logoutBtn.className).toContain('text-white');
      expect(logoutBtn.className).not.toContain('bg-red-50');
    } finally {
      globalThis.FileReader = origFileReader;
    }
  });
});
