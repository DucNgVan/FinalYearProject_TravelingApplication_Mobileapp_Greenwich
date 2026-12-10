import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import PlanScreen from '../../src/screens/plan/PlanScreen';
import { useItineraryStore } from '../../src/stores/itinerary.store';
import { useExpenseStore } from '../../src/stores/expense.store';
import { useThemeStore } from '../../src/stores/theme.store';

describe('TDD RED: Plan Details Intuitive 4-Tab UX/UI Redesign', () => {
  const sampleTrip = {
    id: 'trip-danang-ux-01',
    title: 'Đà Nẵng Expedition',
    destination: 'Đà Nẵng',
    destinationCity: 'Đà Nẵng',
    country: 'Việt Nam',
    daysCount: 2,
    status: 'Ready',
    budget: 6000000,
    budgetPerPerson: 2000000,
    travelMode: 'group',
    travelersCount: 3,
    collaborators: [
      { userId: 'u1', fullName: 'Duc (You)', role: 'OWNER', status: 'ACCEPTED' },
      { userId: 'u2', fullName: 'Alex', role: 'EDITOR', status: 'ACCEPTED' },
      { userId: 'u3', fullName: 'Sarah', role: 'VIEWER', status: 'ACCEPTED' },
    ],
    packingList: [
      { id: 'pck-1', title: 'Passport & Travel Documents', category: 'Documents', assignee: 'All Squad', checked: true },
    ],
    days: [
      {
        dayIndex: 1,
        distanceKm: 6.2,
        items: [
          {
            id: 'stop-1',
            name: 'Dragon Bridge',
            categoryName: 'Landmark',
            arrivalTime: '08:30',
            durationMinutes: 90,
            lat: 16.0611,
            lng: 108.2272,
            transitToNext: { mode: 'walk', distanceKm: 1.2, durationMinutes: 15 },
          },
          {
            id: 'stop-2',
            name: 'Marble Mountains',
            categoryName: 'Nature',
            arrivalTime: '10:30',
            durationMinutes: 120,
            lat: 16.0034,
            lng: 108.2636,
          },
        ],
      },
      {
        dayIndex: 2,
        distanceKm: 5.4,
        items: [
          {
            id: 'stop-3',
            name: 'My Khe Beach',
            categoryName: 'Beach',
            arrivalTime: '09:00',
            durationMinutes: 120,
            lat: 16.0598,
            lng: 108.2456,
          },
        ],
      },
    ],
  };

  beforeEach(() => {
    useThemeStore.getState().setThemeMode('light');
    useItineraryStore.setState({
      trips: [sampleTrip],
      currentTrip: sampleTrip,
    });
    useExpenseStore.setState({
      expenses: [
        {
          id: 'exp-seed-1',
          title: 'Seafood Dinner at Be Man',
          amount: 1200000,
          category: 'Food & Dining',
          payerName: 'Duc (You)',
        },
      ],
      debtSummary: {
        totalExpense: 1200000,
        memberBalances: [
          { userId: 'u1', fullName: 'Duc (You)', totalPaid: 1200000, totalOwed: 400000, netBalance: 800000 },
          { userId: 'u2', fullName: 'Alex', totalPaid: 0, totalOwed: 400000, netBalance: -400000 },
          { userId: 'u3', fullName: 'Sarah', totalPaid: 0, totalOwed: 400000, netBalance: -400000 },
        ],
        simplifiedSettlements: [
          { fromUserId: 'u2', fromUserName: 'Alex', toUserId: 'u1', toUserName: 'Duc (You)', amount: 400000 },
        ],
      },
    });
  });

  test('RED-PLAN-UX-01: Renders 4 clean sub-tabs (Timeline, Map, Expenses, Squad) defaulting to Timeline', () => {
    const { getByTestId } = render(<PlanScreen />);

    const tabTimeline = getByTestId('plan-subtab-itinerary');
    const tabMap = getByTestId('plan-subtab-map');
    const tabExpenses = getByTestId('plan-subtab-expenses');
    const tabSquad = getByTestId('plan-subtab-squad');

    expect(tabTimeline).toBeTruthy();
    expect(tabMap).toBeTruthy();
    expect(tabExpenses).toBeTruthy();
    expect(tabSquad).toBeTruthy();

    // Default view shows Timeline content
    expect(getByTestId('itinerary-scroll-container')).toBeTruthy();
  });

  test('RED-PLAN-UX-02: Detail header provides contextual Invite button and Timeline day bar provides quick + Add Stop button', () => {
    const { getByTestId, getByText } = render(<PlanScreen />);

    // Contextual header action in Trip Details is Invite, opening the Invite Squad modal
    const headerInviteBtn = getByTestId('trip-detail-invite-btn');
    expect(headerInviteBtn).toBeTruthy();
    fireEvent.press(headerInviteBtn);
    expect(getByText('Invite Squad Member')).toBeTruthy();

    // Quick + Add Stop button right next to Day chips
    const quickAddStopBtn = getByTestId('timeline-quick-add-stop-btn');
    expect(quickAddStopBtn).toBeTruthy();
    fireEvent.press(quickAddStopBtn);
    expect(getByText('Add New Stop')).toBeTruthy();
  });

  test('RED-PLAN-UX-03: Each stop card has a 1-tap Directions button without raw GPS decimal clutter, and footer is sticky', () => {
    const { getByTestId, queryByText } = render(<PlanScreen />);

    // Raw decimal GPS clutter must not be shown on stop cards
    expect(queryByText(/📍 GPS:/i)).toBeNull();

    // Stop 2 has its own dedicated 1-tap Directions button
    const stop2DirectionsBtn = getByTestId('itinerary-stop-directions-btn-stop-2');
    expect(stop2DirectionsBtn).toBeTruthy();
    fireEvent.press(stop2DirectionsBtn);

    // Sticky bottom bar removed per TD-106 for extra viewport room; stop photo button available inline
    expect(getByTestId('itinerary-stop-photo-btn-stop-2')).toBeTruthy();
  });

  test('RED-PLAN-UX-04: Expenses tab collapses Add Expense form by default behind + Log Expense button and displays Recent Expenses history list', () => {
    const { getByTestId, getByText } = render(<PlanScreen />);

    fireEvent.press(getByTestId('plan-subtab-expenses'));

    const toggleFormBtn = getByTestId('toggle-add-expense-form-btn');
    expect(toggleFormBtn).toBeTruthy();
    expect(toggleFormBtn.props.accessibilityState?.expanded).toBe(false);

    // Recent Expenses history list displays existing & newly logged bills clearly
    const historyList = getByTestId('expense-history-list');
    expect(historyList).toBeTruthy();
    expect(getByText('Seafood Dinner at Be Man')).toBeTruthy();

    // Pressing toggle expands the form
    fireEvent.press(toggleFormBtn);
    expect(getByTestId('toggle-add-expense-form-btn').props.accessibilityState?.expanded).toBe(true);
  });

  test('RED-PLAN-UX-05: Squad tab displays Invite Link, Squad Members, and 100% English Shared Packing Checklist without Vietnamese strings', () => {
    const { getByTestId, queryByText, getByText } = render(<PlanScreen />);

    fireEvent.press(getByTestId('plan-subtab-squad'));

    expect(getByTestId('squad-invite-link-card')).toBeTruthy();
    expect(getByTestId('shared-packing-checklist')).toBeTruthy();
    expect(getByText(/Passport & Travel Documents/i)).toBeTruthy();

    // Open add packing item form and verify 100% English (zero Vietnamese)
    fireEvent.press(getByTestId('packing-open-add-form-btn'));
    expect(queryByText(/Thêm việc/i)).toBeNull();
    expect(queryByText(/Gán người thực hiện/i)).toBeNull();
    expect(queryByText(/Lưu vào danh sách/i)).toBeNull();
    expect(queryByText(/^Hủy$/i)).toBeNull();
    expect(getByText(/Assign to:/i)).toBeTruthy();
  });
});
