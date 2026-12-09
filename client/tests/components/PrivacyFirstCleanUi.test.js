import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import App from '../../App';
import HomeScreen from '../../src/screens/home/HomeScreen';
import PlanScreen from '../../src/screens/plan/PlanScreen';
import { useAuthStore } from '../../src/stores/auth.store';
import { useBlueprintStore } from '../../src/stores/blueprint.store';
import { useItineraryStore } from '../../src/stores/itinerary.store';
import { useMemoryStore } from '../../src/stores/memory.store';

describe('TD-105: Privacy-First Clean UI Overhaul (Zero Social Posts, Zero Outer Chat Tab, Private Squad Chat Inside Trip)', () => {
  const sampleBlueprint = {
    id: 'bp-dn-clean-1',
    title: 'Da Nang Coastal & Heritage Escape',
    destinationCity: 'Da Nang',
    country: 'Vietnam',
    totalDays: 3,
    tripPace: 'BALANCED',
    stopCount: 6,
    budgetRangeLabel: '₫3.8M – ₫4.9M',
    forkCount: 7,
    privacyLevel: 'PUBLIC_BLUEPRINT_SELECTED_PHOTOS',
    approvedPhotos: [
      {
        id: 'ph-clean-1',
        photoUri: 'https://pub-f221d1e71c7047498ed6f79267e39802.r2.dev/social/danang-bridge.jpg',
        title: 'Dragon Bridge Dusk',
      },
    ],
    days: [
      {
        dayNumber: 1,
        items: [
          { name: 'My Khe Beach', category: 'NATURE', startTime: '08:00' },
          { name: 'Marble Mountains', category: 'CULTURE', startTime: '14:00' },
        ],
      },
      {
        dayNumber: 2,
        items: [
          { name: 'Ba Na Hills', category: 'ATTRACTION', startTime: '08:30' },
          { name: 'Han River Promenade', category: 'NIGHTLIFE', startTime: '18:00' },
        ],
      },
    ],
  };

  beforeEach(() => {
    jest.clearAllMocks();
    useAuthStore.setState({
      user: { id: 'u-clean-1', fullName: 'Minh Nguyen', email: 'minh@nomadix.app', role: 'traveler' },
      isAuthenticated: true,
      isGuest: false,
      accessToken: 'tok-clean',
    });
    useBlueprintStore.setState({
      blueprints: [sampleBlueprint],
      savedBlueprintIds: [],
      isLoading: false,
      isForking: false,
      error: null,
      fetchBlueprints: jest.fn().mockResolvedValue([sampleBlueprint]),
      forkBlueprint: jest.fn().mockResolvedValue({
        itinerary: { id: 'forked-clean-1', title: 'Da Nang Remix', privacyLevel: 'PRIVATE' },
      }),
    });
  });

  test('RED-UI-PRIV-01: App bottom dock renders 5 utility tabs (Flights, Hotels, Explore, Plan, Profile) and NO outer Chat tab', () => {
    const { getByTestId, queryByTestId } = render(
      <App initialHasCompletedOnboarding={true} initialTab="home" />
    );

    expect(getByTestId('tab-btn-flights')).toBeTruthy();
    expect(getByTestId('tab-btn-hotels')).toBeTruthy();
    expect(getByTestId('tab-btn-home')).toBeTruthy();
    expect(getByTestId('tab-btn-plan')).toBeTruthy();
    expect(getByTestId('tab-btn-profile')).toBeTruthy();

    // Outer open-messaging Chat tab must be completely removed
    expect(queryByTestId('tab-btn-chat')).toBeNull();
  });

  test('RED-UI-PRIV-02: HomeScreen (Explore) renders ONLY the Privacy-First Blueprint Library with search/filters/route preview and ZERO social post feed or + post FAB', async () => {
    const { getByTestId, queryByTestId, getByText, queryByText } = render(
      <HomeScreen onNavigateTab={jest.fn()} onOpenProfile={jest.fn()} />
    );

    // Pure Blueprint Library controls must exist (bulky dark hero banner removed in TD-108)
    expect(getByTestId('home-blueprint-library')).toBeTruthy();
    expect(queryByTestId('blueprint-library-header')).toBeNull();
    expect(getByTestId('blueprint-tab-explore')).toBeTruthy();
    expect(getByTestId('blueprint-tab-saved')).toBeTruthy();
    expect(getByTestId('blueprint-search-input')).toBeTruthy();
    expect(getByTestId('blueprint-card-bp-dn-clean-1')).toBeTruthy();
    expect(getByTestId('blueprint-fork-remix-btn-bp-dn-clean-1')).toBeTruthy();

    // Expandable route preview inside Blueprint card
    fireEvent.press(getByTestId('blueprint-preview-toggle-bp-dn-clean-1'));
    await waitFor(() => {
      expect(getByText(/My Khe Beach/i)).toBeTruthy();
    });

    // Legacy open social network UI must be 100% GONE
    expect(queryByTestId('home-social-feed-list')).toBeNull();
    expect(queryByTestId('hot-planner-list')).toBeNull();
    expect(queryByTestId('home-open-new-post-btn')).toBeNull();
    expect(queryByTestId('home-open-post-composer-btn')).toBeNull();
    expect(queryByTestId('home-social-tab-foryou')).toBeNull();
    expect(queryByText(/Add Friend/i)).toBeNull();
  });

  test('RED-UI-PRIV-03: PlanScreen removes legacy social Share-to-Feed button, keeps Privacy Consent shield, and renders Private Squad Chat inside Manage/Squad tab', () => {
    const trip = {
      id: 'trip-clean-1',
      title: 'Da Nang Squad Trip',
      destinationCity: 'Da Nang',
      country: 'Vietnam',
      privacyLevel: 'PRIVATE',
      collaborators: [
        { userId: 'u-clean-1', fullName: 'Minh Nguyen', role: 'OWNER', status: 'ACCEPTED' },
        { userId: 'u-clean-2', fullName: 'Linh Tran', role: 'EDITOR', status: 'ACCEPTED' },
      ],
      days: [
        {
          dayNumber: 1,
          items: [{ id: 's1', name: 'My Khe Beach', category: 'NATURE', startTime: '08:00' }],
        },
      ],
    };

    useItineraryStore.setState({
      trips: [trip],
      currentTrip: trip,
      isLoading: false,
      fetchTrips: jest.fn(),
    });
    useMemoryStore.setState({ memoriesByTrip: { 'trip-clean-1': [] }, isLoading: false });

    const { getByTestId, queryByTestId } = render(<PlanScreen />);

    // Privacy consent button present; legacy bypass Share-to-Feed button gone
    expect(getByTestId('plan-privacy-consent-btn')).toBeTruthy();
    expect(queryByTestId('plan-share-to-feed-btn')).toBeNull();

    // Switch to dedicated Chat tab inside Trip Details -> Private Squad Chat lives strictly inside the trip
    fireEvent.press(getByTestId('plan-subtab-chat'));
    expect(getByTestId('trip-squad-chat-card')).toBeTruthy();
    expect(getByTestId('trip-squad-chat-input')).toBeTruthy();
    expect(getByTestId('trip-squad-chat-send-btn')).toBeTruthy();
  });
});
