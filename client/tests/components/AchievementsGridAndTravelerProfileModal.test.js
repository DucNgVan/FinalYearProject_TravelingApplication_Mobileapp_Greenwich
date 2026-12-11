import React from 'react';
import { render, fireEvent, waitFor, within } from '@testing-library/react-native';
import ProfileScreen from '../../src/screens/account/ProfileScreen';
import HomeScreen from '../../src/screens/home/HomeScreen';
import PlanScreen from '../../src/screens/plan/PlanScreen';
import { useAuthStore } from '../../src/stores/auth.store';
import { useGamificationStore } from '../../src/stores/gamification.store';
import { useBlueprintStore } from '../../src/stores/blueprint.store';
import { useItineraryStore } from '../../src/stores/itinerary.store';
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

describe('TDD RED (TD-119): Large Collectible Achievements Grid & Tap-Avatar Public Traveler Profile Modal (No Email)', () => {
  const sampleBadges = [
    { id: 'lvl-2', name: 'Trail Scout', type: 'LEVEL', minLevel: 2, badgeTier: 'PATHFINDER' },
    { id: 'city-da-nang', name: 'Da Nang Explorer', type: 'CITY', city: 'Da Nang', badgeTier: 'CITY_EXPLORER' },
  ];

  beforeEach(() => {
    jest.clearAllMocks();
    useThemeStore.getState().setThemeMode('light');
    useAuthStore.setState({
      user: {
        id: 'user-me-1',
        fullName: 'Nguyen Van Duc',
        email: 'ducnv1792005@gmail.com',
        role: 'traveler',
        xp: 640,
        level: 2,
      },
      isAuthenticated: true,
      isGuest: false,
    });
    useGamificationStore.setState({
      xp: 640,
      level: 2,
      levelTitle: 'Pathfinder',
      levelFrame: { level: 2, label: 'Pathfinder Emerald Ring', borderColor: '#10B981' },
      checkinsCount: 0,
      unlockedBadgesCount: 2,
      earnedBadges: sampleBadges,
      fetchProfile: jest.fn().mockResolvedValue({}),
      fetchLandmarks: jest.fn().mockResolvedValue([]),
    });
  });

  test('RED-TD119-FE-01: ProfileScreen renders upgraded large 2-column collectible Achievement & City Stamp cards instead of cramped tiny pills', () => {
    const view = render(<ProfileScreen />);
    expect(view.getByTestId('profile-badges-showcase')).toBeTruthy();

    // Large collectible badge cards with medallion + category tag + verified footer
    const levelCard = view.getByTestId('achievement-badge-card-lvl-2');
    const cityCard = view.getByTestId('achievement-badge-card-city-da-nang');
    expect(levelCard).toBeTruthy();
    expect(cityCard).toBeTruthy();
    expect(view.getByText('Trail Scout')).toBeTruthy();
    expect(view.getByText('Da Nang Explorer')).toBeTruthy();
    expect(view.getByText('LEVEL MILESTONE')).toBeTruthy();
    expect(view.getByText('CITY STAMP')).toBeTruthy();
  });

  test('RED-TD119-FE-02: TravelerProfileModal displays full profile card (LevelAvatar, Frame, XP bar, Trips/Check-ins/Badges, Achievements) and strictly hides email', async () => {
    let TravelerProfileModal;
    try {
      TravelerProfileModal = require('../../src/components/common/TravelerProfileModal').default;
    } catch (_) {
      TravelerProfileModal = null;
    }
    expect(typeof TravelerProfileModal).toBe('function');

    apiClient.get.mockResolvedValueOnce({
      id: 'user-author-9',
      displayName: 'Nguyen Van Duc',
      role: 'traveler',
      xp: 640,
      level: 2,
      levelTitle: 'Pathfinder',
      levelFrame: { level: 2, label: 'Pathfinder Emerald Ring', borderColor: '#10B981' },
      tripsCount: 3,
      checkinsCount: 0,
      badgesCount: 2,
      earnedBadges: sampleBadges,
    });

    const view = render(
      <TravelerProfileModal
        visible={true}
        userId="user-author-9"
        initialProfile={{
          id: 'user-author-9',
          displayName: 'Nguyen Van Duc',
          email: 'leaked-private@gmail.com',
          level: 2,
          xp: 640,
        }}
        onClose={jest.fn()}
      />
    );

    await waitFor(() => {
      expect(view.getByTestId('traveler-profile-card')).toBeTruthy();
      expect(view.getByTestId('traveler-stat-trips')).toBeTruthy();
      expect(view.getByTestId('traveler-stat-checkins')).toBeTruthy();
      expect(view.getByTestId('traveler-stat-badges')).toBeTruthy();
    });

    expect(view.getByText('Nguyen Van Duc')).toBeTruthy();
    expect(view.getByText(/Pathfinder Emerald Ring/i)).toBeTruthy();
    expect(view.getByText(/Explorer Level 2 • 640 XP/i)).toBeTruthy();
    expect(view.getByText('Trail Scout')).toBeTruthy();
    expect(view.getByText('Da Nang Explorer')).toBeTruthy();

    // STRICTLY NO EMAIL displayed anywhere
    expect(view.queryByText(/leaked-private@gmail\.com/i)).toBeNull();
    expect(view.queryByText(/@/)).toBeNull();
  });

  test('RED-TD119-FE-03: Tapping an author avatar on Explore or a squad member avatar on Plan Manage opens TravelerProfileModal without email', async () => {
    apiClient.get.mockImplementation((url) => {
      if (String(url).includes('/public-profile')) {
        return Promise.resolve({
          id: 'author-42',
          displayName: 'Tran Minh Anh',
          role: 'traveler',
          xp: 750,
          level: 3,
          levelTitle: 'Horizon Seeker',
          levelFrame: { level: 3, label: 'Horizon Sapphire Ring', borderColor: '#3B82F6' },
          tripsCount: 4,
          checkinsCount: 2,
          badgesCount: 2,
          earnedBadges: sampleBadges,
        });
      }
      return Promise.resolve([]);
    });

    useBlueprintStore.setState({
      blueprints: [
        {
          id: 'bp-tap-1',
          title: 'Hoi An Lantern Walk',
          destinationCity: 'Hoi An',
          country: 'Vietnam',
          totalDays: 2,
          stopCount: 4,
          tripPace: 'BALANCED',
          privacyLevel: 'PUBLIC_BLUEPRINT_NO_PHOTOS',
          approvedPhotos: [],
          author: {
            id: 'author-42',
            displayName: 'Tran Minh Anh',
            level: 3,
            xp: 750,
            levelTitle: 'Horizon Seeker',
            badges: sampleBadges,
          },
          days: [{ dayNumber: 1, items: [{ id: 's1', name: 'Japanese Bridge' }] }],
        },
      ],
      savedIds: [],
      isLoading: false,
      hasLoaded: true,
      fetchBlueprints: jest.fn().mockResolvedValue([]),
    });

    const homeView = render(<HomeScreen />);
    const authorTrigger = homeView.getByTestId('blueprint-author-trigger-bp-tap-1');
    fireEvent.press(authorTrigger);

    await waitFor(() => {
      expect(homeView.getByTestId('traveler-profile-card')).toBeTruthy();
    });
    expect(homeView.queryByText(/@/)).toBeNull();
    homeView.unmount();

    // Also verify tapping a squad member avatar in Plan -> Manage opens TravelerProfileModal
    const squadTrip = {
      id: 'trip-tap-member-1',
      title: 'Da Nang Squad',
      destinationCity: 'Da Nang',
      collaborators: [
        { userId: 'user-me-1', fullName: 'Nguyen Van Duc', email: 'ducnv1792005@gmail.com', role: 'OWNER', status: 'ACCEPTED' },
        { userId: 'author-42', fullName: 'Tran Minh Anh', email: 'anh@nomadix.vn', role: 'EDITOR', status: 'ACCEPTED' },
      ],
      packingList: [],
      days: [{ dayIndex: 1, items: [{ id: 's1', name: 'Dragon Bridge' }] }],
    };
    useItineraryStore.setState({
      trips: [squadTrip],
      currentTrip: squadTrip,
      fetchTrips: jest.fn().mockResolvedValue([squadTrip]),
      fetchTripDetails: jest.fn().mockResolvedValue(squadTrip),
      fetchPackingList: jest.fn().mockResolvedValue([]),
      fetchPendingInvites: jest.fn().mockResolvedValue([]),
    });

    const planView = render(<PlanScreen />);
    fireEvent.press(planView.getByTestId('plan-subtab-squad'));
    fireEvent.press(planView.getByTestId('squad-member-avatar-btn-author-42'));

    await waitFor(() => {
      expect(planView.getByTestId('traveler-profile-card')).toBeTruthy();
    });
    const profileModalCard = within(planView.getByTestId('traveler-profile-card'));
    expect(profileModalCard.getByText('Tran Minh Anh')).toBeTruthy();
    expect(profileModalCard.queryByText(/anh@nomadix\.vn/i)).toBeNull();
    expect(profileModalCard.queryByText(/@/)).toBeNull();
    planView.unmount();
  });
});
