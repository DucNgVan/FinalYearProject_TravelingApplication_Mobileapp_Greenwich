import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import App from '../../App';
import HomeScreen from '../../src/screens/home/HomeScreen';
import PlanScreen from '../../src/screens/plan/PlanScreen';
import { useAuthStore } from '../../src/stores/auth.store';
import { useThemeStore } from '../../src/stores/theme.store';
import { useBlueprintStore } from '../../src/stores/blueprint.store';
import { useItineraryStore } from '../../src/stores/itinerary.store';

describe('TD-90 / TD-105: Privacy-First 5-Tab Navigation (Flights, Hotels, Explore, Plan, Profile) & Blueprint Fork Loop', () => {
  beforeEach(() => {
    useThemeStore.getState().setThemeMode('light');
    useAuthStore.setState({
      user: { id: 'u1', fullName: 'Nguyen Van Duc', email: 'abc@gmail.com' },
      isAuthenticated: true,
      isGuest: false,
    });
    useBlueprintStore.setState({
      blueprints: [],
      savedBlueprintIds: [],
      isLoading: false,
      isForking: false,
      fetchBlueprints: jest.fn().mockResolvedValue([]),
      forkBlueprint: jest.fn(),
    });
    useItineraryStore.setState({
      trips: [],
      currentTrip: null,
      isLoading: false,
      error: null,
    });
  });

  test('RED-NAV3-01: App renders 5 travel utility tabs (Flights, Hotels, Explore, Plan, Profile) and removes outer Chat tab', () => {
    const { getByTestId, queryByTestId, getAllByText } = render(
      <App initialHasCompletedOnboarding={true} initialTab="home" />
    );

    expect(getByTestId('tab-btn-flights')).toBeTruthy();
    expect(getByTestId('tab-btn-hotels')).toBeTruthy();
    expect(getByTestId('tab-btn-home')).toBeTruthy();
    expect(getByTestId('tab-btn-plan')).toBeTruthy();
    expect(getByTestId('tab-btn-profile')).toBeTruthy();
    expect(queryByTestId('tab-btn-chat')).toBeNull();

    fireEvent.press(getByTestId('tab-btn-flights'));
    expect(getByTestId('flight-search-container')).toBeTruthy();

    fireEvent.press(getByTestId('tab-btn-hotels'));
    expect(getAllByText(/Where to stay|Hotels in/i).length).toBeGreaterThan(0);
  });

  test('RED-NAV3-02: HomeScreen shows Explore | Saved Blueprint tabs and 1-tap Fork & Remix with AI clones template & navigates to Plan', async () => {
    const onNavigateTab = jest.fn();
    const mockFork = jest.fn().mockResolvedValue({
      itinerary: {
        id: 'forked-bp-01',
        title: 'Da Nang 3D2N Coastal Loop (Remix)',
        privacyLevel: 'PRIVATE',
      },
    });

    useBlueprintStore.setState({
      blueprints: [
        {
          id: 'bp-coastal-01',
          title: 'Da Nang 3D2N Coastal Loop',
          destinationCity: 'Da Nang',
          totalDays: 3,
          tripPace: 'BALANCED',
          stopCount: 3,
          budgetRangeLabel: '₫3.2M – ₫4.5M',
          forkCount: 12,
          privacyLevel: 'PUBLIC_BLUEPRINT_NO_PHOTOS',
          approvedPhotos: [],
          days: [
            {
              dayNumber: 1,
              items: [{ name: 'My Khe Beach', startTime: '08:00' }],
            },
          ],
        },
      ],
      forkBlueprint: mockFork,
    });

    const { getByTestId, getByText } = render(<HomeScreen onNavigateTab={onNavigateTab} />);

    expect(getByTestId('blueprint-tab-explore')).toBeTruthy();
    expect(getByTestId('blueprint-tab-saved')).toBeTruthy();
    expect(getByText('Da Nang 3D2N Coastal Loop')).toBeTruthy();

    fireEvent.press(getByTestId('blueprint-fork-remix-btn-bp-coastal-01'));

    await waitFor(() => {
      expect(mockFork).toHaveBeenCalledWith('bp-coastal-01', expect.objectContaining({ tripPace: 'BALANCED' }));
      expect(onNavigateTab).toHaveBeenCalledWith('plan');
    });
  });

  test('RED-NAV3-03: PlanScreen opens 3-level Explicit Privacy Consent Modal instead of bypassing to a public social feed', () => {
    const sampleTrip = {
      id: 'trip-share-01',
      title: 'Phu Quoc Island Escape',
      destinationCity: 'Phu Quoc',
      privacyLevel: 'PRIVATE',
      days: [
        {
          dayIndex: 1,
          title: 'Day 1',
          items: [{ id: 's1', title: 'Sao Beach', category: 'Nature', duration: '2h', lat: 10.056, lng: 104.034 }],
        },
      ],
      collaborators: [{ userId: 'u1', role: 'OWNER', status: 'ACCEPTED' }],
    };

    useItineraryStore.setState({
      trips: [sampleTrip],
      currentTrip: sampleTrip,
    });

    const { getByTestId, queryByTestId } = render(<PlanScreen />);

    expect(queryByTestId('plan-share-to-feed-btn')).toBeNull();
    const privacyBtn = getByTestId('plan-privacy-consent-btn');
    expect(privacyBtn).toBeTruthy();

    fireEvent.press(privacyBtn);
    expect(getByTestId('trip-privacy-consent-modal')).toBeTruthy();
  });
});
