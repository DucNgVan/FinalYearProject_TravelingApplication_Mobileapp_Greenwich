import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import PlanScreen from '../../src/screens/plan/PlanScreen';
import { useAuthStore } from '../../src/stores/auth.store';
import { useItineraryStore } from '../../src/stores/itinerary.store';
import { useMemoryStore } from '../../src/stores/memory.store';

describe('TD-107 Frontend RED: Dedicated Full-Height Private Squad Chat Tab inside PlanScreen', () => {
  const sampleTrip = {
    id: 'trip-chat-tab-107',
    title: 'Da Lat Pine Retreat',
    destinationCity: 'Da Lat',
    country: 'Vietnam',
    privacyLevel: 'PRIVATE',
    collaborators: [
      { userId: 'u-107-1', fullName: 'Minh Nguyen', role: 'OWNER', status: 'ACCEPTED' },
      { userId: 'u-107-2', fullName: 'Linh Tran', role: 'EDITOR', status: 'ACCEPTED' },
    ],
    days: [
      {
        dayIndex: 1,
        items: [{ id: 's-dl-1', name: 'Xuan Huong Lake', category: 'Nature', startTime: '08:30' }],
      },
    ],
  };

  beforeEach(() => {
    jest.clearAllMocks();
    useAuthStore.setState({
      user: { id: 'u-107-1', fullName: 'Minh Nguyen', email: 'minh@nomadix.app', role: 'traveler' },
      isAuthenticated: true,
      isGuest: false,
      accessToken: 'tok-107',
    });
    useItineraryStore.setState({
      trips: [sampleTrip],
      currentTrip: sampleTrip,
      isLoading: false,
      fetchTrips: jest.fn(),
    });
    useMemoryStore.setState({ memoriesByTrip: {}, isLoading: false });
  });

  test('RED-TCHAT-FE-01: PlanScreen renders 4 balanced tabs (Itinerary | Expenses | Chat | Manage); Chat tab renders dedicated full-height Squad Chat and Manage tab stays uncluttered', () => {
    const { getByTestId, queryByTestId, getByText } = render(<PlanScreen />);

    // 4 clean tabs inside Trip Details
    expect(getByTestId('plan-subtab-itinerary')).toBeTruthy();
    expect(getByTestId('plan-subtab-expenses')).toBeTruthy();
    expect(getByTestId('plan-subtab-chat')).toBeTruthy();
    expect(getByTestId('plan-subtab-squad')).toBeTruthy();
    expect(queryByTestId('plan-subtab-memories')).toBeNull();

    // Tapping dedicated Chat tab renders full-height Private Squad Chat & sends a message
    fireEvent.press(getByTestId('plan-subtab-chat'));
    expect(getByTestId('trip-squad-chat-card')).toBeTruthy();
    expect(getByTestId('trip-squad-chat-input')).toBeTruthy();
    expect(getByTestId('trip-squad-chat-send-btn')).toBeTruthy();

    fireEvent.changeText(getByTestId('trip-squad-chat-input'), 'Meet at coffee shop at 9am!');
    fireEvent.press(getByTestId('trip-squad-chat-send-btn'));
    expect(getByText('Meet at coffee shop at 9am!')).toBeTruthy();

    // Tapping Manage tab shows Invite Link, Squad Members & Packing Checklist WITHOUT embedded chat card
    fireEvent.press(getByTestId('plan-subtab-squad'));
    expect(queryByTestId('trip-squad-chat-card')).toBeNull();
    expect(getByTestId('squad-invite-link-card')).toBeTruthy();
    expect(getByTestId('shared-packing-checklist')).toBeTruthy();
  });
});
