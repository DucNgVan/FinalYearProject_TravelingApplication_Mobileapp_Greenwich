import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import PlanScreen from '../../src/screens/plan/PlanScreen';
import { useAuthStore } from '../../src/stores/auth.store';
import { useItineraryStore } from '../../src/stores/itinerary.store';
import { useMemoryStore } from '../../src/stores/memory.store';
import { computeSmartBillSplit } from '../../src/utils/expenseSplit.util';

describe('TD-106 Frontend RED: Clean Header, No Sticky Footer, 3 Tabs, Stop-Attached Squad Photos & Smart 3-Mode Bill Splitting', () => {
  const sampleTrip = {
    id: 'trip-hanoi-106',
    title: 'Ha Noi Weekend Squad',
    destinationCity: 'Ha Noi',
    country: 'Vietnam',
    privacyLevel: 'PRIVATE',
    collaborators: [
      { userId: 'u-minh', fullName: 'Minh Nguyen', role: 'OWNER', status: 'ACCEPTED' },
      { userId: 'u-linh', fullName: 'Linh Tran', role: 'EDITOR', status: 'ACCEPTED' },
      { userId: 'u-huy', fullName: 'Huy Le', role: 'EDITOR', status: 'ACCEPTED' },
    ],
    days: [
      {
        dayIndex: 1,
        dayNumber: 1,
        distanceKm: 4.5,
        items: [
          {
            id: 'stop-hk-1',
            name: 'Hoan Kiem Lake',
            category: 'Sights',
            startTime: '08:30',
            durationMinutes: 60,
            lat: 21.0285,
            lng: 105.8542,
          },
          {
            id: 'stop-cafe-2',
            name: 'Cafe Giang',
            category: 'Cafe',
            startTime: '10:00',
            durationMinutes: 45,
            lat: 21.0321,
            lng: 105.8534,
          },
        ],
      },
    ],
  };

  beforeEach(() => {
    jest.clearAllMocks();
    useAuthStore.setState({
      user: { id: 'u-linh', fullName: 'Linh Tran', email: 'linh@nomadix.app', role: 'traveler' },
      isAuthenticated: true,
      isGuest: false,
      accessToken: 'tok-106',
    });
    useItineraryStore.setState({
      trips: [sampleTrip],
      currentTrip: sampleTrip,
      isLoading: false,
      fetchTrips: jest.fn(),
    });
    useMemoryStore.setState({
      memoriesByTrip: { 'trip-hanoi-106': [] },
      isLoading: false,
    });
  });

  test('RED-UI-PLAN-01: PlanScreen removes sticky bottom bar (Re-Pick Spots / Start Trip), removes standalone Memories tab (3 clean tabs: Itinerary | Expenses | Manage), and renders compact icon-only Back header', () => {
    const { getByTestId, queryByTestId, queryByText } = render(<PlanScreen />);

    // Sticky bottom footer must be completely removed
    expect(queryByTestId('itinerary-sticky-footer')).toBeNull();
    expect(queryByTestId('itinerary-repick-spots-btn')).toBeNull();
    expect(queryByTestId('itinerary-start-trip-btn')).toBeNull();

    // Standalone Memories tab removed -> clean 3-tab bar (Itinerary | Expenses | Manage)
    expect(getByTestId('plan-subtab-itinerary')).toBeTruthy();
    expect(getByTestId('plan-subtab-expenses')).toBeTruthy();
    expect(getByTestId('plan-subtab-squad')).toBeTruthy();
    expect(queryByTestId('plan-subtab-memories')).toBeNull();

    // Compact header: icon-only circular Back button (no bulky "All Trips" text squeezing the title)
    expect(getByTestId('trip-detail-back-btn')).toBeTruthy();
    expect(queryByText('All Trips')).toBeNull();
    expect(getByTestId('plan-privacy-consent-btn')).toBeTruthy();
    expect(getByTestId('trip-detail-invite-btn')).toBeTruthy();
  });

  test('RED-UI-PLAN-02: Tapping a stop card OR checking off completion opens StopMemoryModal where both squad members & owners can snap/pick private photos (POI opt-in OFF by default)', async () => {
    const { getByTestId, queryByTestId } = render(<PlanScreen />);

    // 1. Checking off stop completion prompts StopMemoryModal with single Add Photo trigger + Skip option
    fireEvent.press(getByTestId('itinerary-stop-checkbox-stop-hk-1'));
    expect(getByTestId('stop-memory-modal')).toBeTruthy();
    expect(getByTestId('stop-memory-add-photo-btn')).toBeTruthy();
    expect(queryByTestId('stop-memory-camera-btn')).toBeNull();
    expect(queryByTestId('stop-memory-gallery-btn')).toBeNull();
    fireEvent.press(getByTestId('stop-memory-add-photo-btn'));
    expect(getByTestId('stop-photo-source-popup')).toBeTruthy();
    expect(getByTestId('stop-memory-camera-btn')).toBeTruthy();
    expect(getByTestId('stop-memory-gallery-btn')).toBeTruthy();
    fireEvent.press(getByTestId('stop-photo-source-cancel-btn'));
    expect(getByTestId('stop-memory-skip-btn')).toBeTruthy();

    // TD-109: Per-photo POI toggle is cleanly removed from StopMemoryModal and unified into 1-time TripPrivacyConsentModal
    expect(queryByTestId('stop-memory-optin-poi-toggle')).toBeNull();

    // Dismiss via Skip
    fireEvent.press(getByTestId('stop-memory-skip-btn'));
    expect(queryByTestId('stop-memory-modal')).toBeNull();

    // 2. Tapping the stop card directly also opens StopMemoryModal so any member can view/add photos anytime
    fireEvent.press(getByTestId('itinerary-stop-card-press-stop-cafe-2'));
    await waitFor(() => {
      expect(getByTestId('stop-memory-modal')).toBeTruthy();
    });
  });

  test('RED-UI-BILL-03: Expenses form provides real Camera & Gallery receipt triggers + 3 split modes (Equal | By Amount | By Items) with exact math', () => {
    // 1. Utility math check for By Items (unequal cafe drinks + shared snack + tax/tip)
    expect(typeof computeSmartBillSplit).toBe('function');
    const itemized = computeSmartBillSplit({
      mode: 'itemized',
      items: [
        { name: 'Matcha Latte', price: 65000, assignedTo: ['u-minh'] },
        { name: 'Black Coffee', price: 35000, assignedTo: ['u-linh'] },
        { name: 'Shared Cake', price: 90000, assignedTo: ['u-minh', 'u-linh', 'u-huy'] },
      ],
      taxTipAmount: 19000,
    });
    expect(itemized.totalAmount).toBe(209000);
    expect(itemized.splits.find((s) => s.userId === 'u-minh')?.splitAmount).toBe(104500);
    expect(itemized.splits.find((s) => s.userId === 'u-linh')?.splitAmount).toBe(71500);
    expect(itemized.splits.find((s) => s.userId === 'u-huy')?.splitAmount).toBe(33000);

    // 2. UI controls inside Expenses tab
    const { getByTestId } = render(<PlanScreen />);
    fireEvent.press(getByTestId('plan-subtab-expenses'));
    fireEvent.press(getByTestId('toggle-add-expense-form-btn'));

    // Real Camera & Photo Library buttons for receipt capture
    expect(getByTestId('expense-receipt-camera-btn')).toBeTruthy();
    expect(getByTestId('expense-receipt-gallery-btn')).toBeTruthy();

    // 3 split mode pills: Equal | By Amount | By Items
    expect(getByTestId('expense-split-mode-equal')).toBeTruthy();
    expect(getByTestId('expense-split-mode-exact')).toBeTruthy();
    expect(getByTestId('expense-split-mode-itemized')).toBeTruthy();

    // Switching to By Amount shows per-member custom ₫ inputs
    fireEvent.press(getByTestId('expense-split-mode-exact'));
    expect(getByTestId('expense-exact-input-u-minh')).toBeTruthy();
    expect(getByTestId('expense-exact-input-u-linh')).toBeTruthy();

    // Switching to By Items shows itemized line-item builder
    fireEvent.press(getByTestId('expense-split-mode-itemized'));
    expect(getByTestId('expense-item-name-input')).toBeTruthy();
    expect(getByTestId('expense-item-price-input')).toBeTruthy();
    expect(getByTestId('expense-add-line-item-btn')).toBeTruthy();
  });
});
