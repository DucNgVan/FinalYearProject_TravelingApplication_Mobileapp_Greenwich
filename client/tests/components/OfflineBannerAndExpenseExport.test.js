import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { Share } from 'react-native';
import PlanScreen from '../../src/screens/plan/PlanScreen';
import apiClient from '../../src/api/client';
import { useAuthStore } from '../../src/stores/auth.store';
import { useItineraryStore } from '../../src/stores/itinerary.store';
import { useExpenseStore } from '../../src/stores/expense.store';
import { useMemoryStore } from '../../src/stores/memory.store';

describe('TD-126 RED: Offline Read-Only Banner & Expense CSV/Report Export UI on PlanScreen', () => {
  const sampleTrip = {
    id: 'trip-p2-ui-1',
    title: 'Da Nang Squad Trip',
    destinationCity: 'Da Nang',
    country: 'Vietnam',
    privacyLevel: 'PRIVATE',
    collaborators: [
      { userId: 'u-p2-owner', fullName: 'Duc Nguyen', role: 'OWNER', status: 'ACCEPTED' },
      { userId: 'u-p2-friend', fullName: 'Minh Tran', role: 'EDITOR', status: 'ACCEPTED' },
    ],
    days: [
      {
        dayIndex: 1,
        dayNumber: 1,
        items: [
          {
            id: 'stop-1',
            name: 'Dragon Bridge',
            category: 'Sights',
            startTime: '09:00',
            durationMinutes: 60,
            lat: 16.0611,
            lng: 108.2275,
          },
        ],
      },
    ],
  };

  beforeEach(() => {
    jest.clearAllMocks();
    useAuthStore.setState({
      user: { id: 'u-p2-owner', fullName: 'Duc Nguyen', email: 'duc@nomadix.app', role: 'traveler' },
      isAuthenticated: true,
      isGuest: false,
      accessToken: 'tok-p2-ui',
    });
    useItineraryStore.setState({
      trips: [sampleTrip],
      currentTrip: sampleTrip,
      isLoading: false,
      isOfflineSnapshot: true,
      lastSyncedAt: '2026-12-13T08:30:00.000Z',
      fetchTrips: jest.fn(),
    });
    useExpenseStore.setState({
      expenses: [
        {
          id: 'exp-1',
          title: 'Seafood Dinner',
          amount: 800000,
          currency: 'VND',
          payerId: 'u-p2-owner',
          category: 'food',
        },
      ],
      summary: { totalTripExpense: 800000, memberBalances: {} },
      settlements: [],
      isLoading: false,
      fetchExpenses: jest.fn(),
      fetchDebts: jest.fn(),
    });
    useMemoryStore.setState({
      memoriesByTrip: { 'trip-p2-ui-1': [] },
      isLoading: false,
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('RED-FE-P2UI-01: PlanScreen renders Offline Read-Only Mode banner when viewing a cached offline snapshot', () => {
    const { getByTestId, getByText } = render(<PlanScreen />);

    expect(getByTestId('offline-readonly-banner')).toBeTruthy();
    expect(getByText(/Offline Read-Only/i)).toBeTruthy();
  });

  test('RED-FE-P2UI-02: PlanScreen Expenses tab renders Export CSV and Export Report buttons triggering expenseStore.exportExpenses and Share.share', async () => {
    const getSpy = jest.spyOn(apiClient, 'get').mockImplementation((url) => {
      if (String(url).includes('/expenses/export')) {
        return Promise.resolve('Title,Category,Payer,Amount\nSeafood Dinner,food,u-p2-owner,800000');
      }
      return Promise.resolve([]);
    });
    const shareSpy = jest.spyOn(Share, 'share').mockResolvedValueOnce({ action: 'sharedAction' });

    const { getByTestId } = render(<PlanScreen />);
    fireEvent.press(getByTestId('plan-subtab-expenses'));

    const csvBtn = getByTestId('expense-export-csv-btn');
    const htmlBtn = getByTestId('expense-export-report-btn');
    expect(csvBtn).toBeTruthy();
    expect(htmlBtn).toBeTruthy();

    fireEvent.press(csvBtn);

    await waitFor(() => {
      expect(getSpy).toHaveBeenCalledWith(
        '/trips/trip-p2-ui-1/expenses/export',
        expect.objectContaining({
          params: { format: 'csv' },
        })
      );
      expect(shareSpy).toHaveBeenCalled();
    });
  });

  test('RED-FE-P2UI-03: expenseStore.exportExpenses returns formatted CSV content and fallback CSV when offline', async () => {
    jest.spyOn(apiClient, 'get').mockRejectedValueOnce(new Error('Offline'));

    const csv = await useExpenseStore.getState().exportExpenses('trip-p2-ui-1', 'csv');
    expect(typeof csv).toBe('string');
    expect(csv).toContain('Seafood Dinner');
    expect(csv).toContain('800000');
  });
});
