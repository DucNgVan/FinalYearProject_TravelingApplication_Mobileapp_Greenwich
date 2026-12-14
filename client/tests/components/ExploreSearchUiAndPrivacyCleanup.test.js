import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import HomeScreen from '../../src/screens/home/HomeScreen';
import PlanScreen from '../../src/screens/plan/PlanScreen';
import AchievementBadgesGrid from '../../src/components/common/AchievementBadgesGrid';
import { useAuthStore } from '../../src/stores/auth.store';
import { useBlueprintStore } from '../../src/stores/blueprint.store';
import { useItineraryStore } from '../../src/stores/itinerary.store';
import { useMemoryStore } from '../../src/stores/memory.store';

describe('TD-127 RED: Explore City Diacritics & Email Search Privacy, UI Cleanup (Use This Plan, Achievements, No Status Pill, No Detail Delete, No Email Dropdown)', () => {
  const daNangBlueprint = {
    id: 'bp-dn-accent-1',
    title: 'Đà Nẵng Coastal Escape',
    destinationCity: 'Đà Nẵng',
    country: 'Vietnam',
    totalDays: 3,
    stopCount: 6,
    totalDistanceKm: 18.4,
    tripPace: 'BALANCED',
    budgetRangeLabel: '3.2M - 4.5M VND',
    privacyLevel: 'PUBLIC_BLUEPRINT_NO_PHOTOS',
    approvedPhotos: [],
    author: {
      id: 'u-author-1',
      displayName: 'Duc Nguyen',
      level: 4,
      levelFrame: { tier: 'GOLD', color: '#F59E0B', label: 'Trailblazer' },
    },
    likesCount: 5,
    savesCount: 2,
    forkCount: 1,
    days: [{ dayNumber: 1, items: [{ id: 's1', name: 'My Khe Beach' }] }],
  };

  beforeEach(() => {
    jest.clearAllMocks();
    useAuthStore.setState({
      user: { id: 'u-owner-127', fullName: 'Duc Nguyen', email: 'duc@nomadix.app', role: 'traveler' },
      isAuthenticated: true,
      isGuest: false,
      accessToken: 'tok-127',
    });
    useBlueprintStore.setState({
      blueprints: [daNangBlueprint],
      savedBlueprintIds: [],
      isLoading: false,
      isForking: false,
      fetchBlueprints: jest.fn().mockResolvedValue([daNangBlueprint]),
      forkBlueprint: jest.fn().mockResolvedValue({ itinerary: { id: 'forked-1' } }),
    });
  });

  test('RED-TD127-FE-06: HomeScreen Explore hides privacy status pills ("Route Only · Photos Hidden" / "Selected Place Photos Only") and renames CTA to "Use This Plan"', () => {
    const { queryByText, queryByTestId, getByText } = render(<HomeScreen />);

    expect(queryByText('Route Only · Photos Hidden')).toBeNull();
    expect(queryByText('Selected Place Photos Only')).toBeNull();
    expect(queryByTestId('blueprint-privacy-badge-bp-dn-accent-1')).toBeNull();

    expect(queryByText('Fork & Remix with AI')).toBeNull();
    expect(getByText('Use This Plan')).toBeTruthy();
  });

  test('RED-TD127-FE-07: Selecting "Da Nang" city chip or searching "da nang" on Explore matches blueprints saved with Vietnamese "Đà Nẵng"', () => {
    const { getByTestId, getByText } = render(<HomeScreen />);

    fireEvent.press(getByTestId('blueprint-city-chip-da-nang'));
    expect(getByText('Đà Nẵng Coastal Escape')).toBeTruthy();

    fireEvent.press(getByTestId('blueprint-city-chip-all'));
    fireEvent.changeText(getByTestId('blueprint-search-input'), 'da nang');
    expect(getByText('Đà Nẵng Coastal Escape')).toBeTruthy();
  });

  test('RED-TD127-FE-08: Explore search supports searching by exact email via backend query WITHOUT rendering any email autocomplete dropdown', async () => {
    const fetchMock = jest.fn().mockResolvedValue([daNangBlueprint]);
    useBlueprintStore.setState({ fetchBlueprints: fetchMock });

    const { getByTestId, queryByTestId } = render(<HomeScreen />);
    const searchInput = getByTestId('blueprint-search-input');

    fireEvent.changeText(searchInput, 'author@nomadix.app');
    fireEvent(searchInput, 'submitEditing');

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.objectContaining({ q: 'author@nomadix.app' })
      );
    });
    expect(queryByTestId('explore-email-suggestions')).toBeNull();
  });

  test('RED-TD127-FE-09: AchievementBadgesGrid title displays strictly "Achievements" (removing "& City Stamps")', () => {
    const { getByText, queryByText } = render(<AchievementBadgesGrid badges={[]} />);

    expect(getByText('Achievements')).toBeTruthy();
    expect(queryByText(/City Stamps/i)).toBeNull();
  });

  test('RED-TD127-FE-10: PlanScreen Trip Details header removes red Delete (trash) button while keeping Privacy and Invite buttons', () => {
    const sampleTrip = {
      id: 'trip-detail-clean-127',
      title: 'Da Nang Escape',
      destinationCity: 'Đà Nẵng',
      collaborators: [
        { userId: 'u-owner-127', fullName: 'Duc Nguyen', role: 'OWNER', status: 'ACCEPTED' },
      ],
      days: [{ dayIndex: 1, dayNumber: 1, items: [] }],
    };
    useItineraryStore.setState({
      trips: [sampleTrip],
      currentTrip: sampleTrip,
      isLoading: false,
      fetchTrips: jest.fn(),
    });
    useMemoryStore.setState({ memoriesByTrip: {}, isLoading: false });

    const { queryByTestId, getByTestId } = render(<PlanScreen />);

    expect(queryByTestId('trip-detail-delete-btn')).toBeNull();
    expect(getByTestId('plan-privacy-consent-btn')).toBeTruthy();
    expect(getByTestId('trip-detail-invite-btn')).toBeTruthy();
  });

  test('RED-TD127-FE-11: PlanScreen Invite Squad Member modal NEVER renders an email suggestion dropdown for email privacy', async () => {
    const sampleTrip = {
      id: 'trip-invite-priv-127',
      title: 'Da Nang Escape',
      destinationCity: 'Đà Nẵng',
      collaborators: [
        { userId: 'u-owner-127', fullName: 'Duc Nguyen', role: 'OWNER', status: 'ACCEPTED' },
      ],
      days: [{ dayIndex: 1, dayNumber: 1, items: [] }],
    };
    const searchSpy = jest.fn().mockResolvedValue([
      { id: 'u-secret', fullName: 'Secret User', email: 'secret.person@nomadix.app' },
    ]);
    useItineraryStore.setState({
      trips: [sampleTrip],
      currentTrip: sampleTrip,
      isLoading: false,
      fetchTrips: jest.fn(),
      searchInvitableUsers: searchSpy,
    });
    useMemoryStore.setState({ memoriesByTrip: {}, isLoading: false });

    const { getByTestId, queryByTestId, queryByText } = render(<PlanScreen />);

    fireEvent.press(getByTestId('trip-detail-invite-btn'));
    fireEvent.changeText(getByTestId('invite-email-input'), 'secret');

    await new Promise((r) => setTimeout(r, 300));
    expect(queryByTestId('invite-user-suggestions')).toBeNull();
    expect(queryByText('secret.person@nomadix.app')).toBeNull();
    expect(searchSpy).not.toHaveBeenCalled();
  });
});
