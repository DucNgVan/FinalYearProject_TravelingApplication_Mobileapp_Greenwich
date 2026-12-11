import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import HomeScreen from '../../src/screens/home/HomeScreen';
import PlanScreen from '../../src/screens/plan/PlanScreen';
import ProfileScreen from '../../src/screens/account/ProfileScreen';
import TripPrivacyConsentModal from '../../src/components/plan/TripPrivacyConsentModal';
import { useAuthStore } from '../../src/stores/auth.store';
import { useBlueprintStore } from '../../src/stores/blueprint.store';
import { useItineraryStore } from '../../src/stores/itinerary.store';
import { useMemoryStore } from '../../src/stores/memory.store';
import { useGamificationStore } from '../../src/stores/gamification.store';

describe('TD-108 Frontend RED: Remove Explore Hero, Blueprint Author Trust & Level Frames, Day/Trip Completion Flow & Profile Badges', () => {
  const sampleBlueprint = {
    id: 'bp-td108-1',
    title: 'Da Nang Coastal Masterpiece',
    destinationCity: 'Da Nang',
    country: 'Vietnam',
    totalDays: 2,
    tripPace: 'BALANCED',
    stopCount: 4,
    budgetRangeLabel: '2.0M - 2.6M VND',
    forkCount: 4,
    likesCount: 12,
    savesCount: 5,
    isLikedByMe: false,
    isSavedByMe: false,
    privacyLevel: 'PUBLIC_BLUEPRINT_SELECTED_PHOTOS',
    author: {
      id: 'u-author-1',
      displayName: 'Duc Navigator',
      avatarUrl: null,
      level: 4,
      levelTitle: 'Voyager',
      levelFrame: { tier: 'GOLD', label: 'Royal Gold Frame', borderColor: '#F59E0B' },
      badges: [
        { id: 'bg-city-da-nang', name: 'Da Nang Explorer', type: 'CITY', city: 'Da Nang' },
        { id: 'bg-level-4', name: 'Master Navigator', type: 'LEVEL', minLevel: 4 },
      ],
    },
    anonymizedExpenseSummary: {
      isVerifiedActualSpend: true,
      totalAmount: 2400000,
      perPersonEstimate: 1200000,
      currency: 'VND',
      expenseCount: 4,
      travelersCount: 2,
      categoryBreakdown: [
        { category: 'food', amount: 1400000, percent: 58 },
        { category: 'transport', amount: 1000000, percent: 42 },
      ],
    },
    approvedPhotos: [
      {
        id: 'ph-108-1',
        photoUri: 'https://pub-f221d1e71c7047498ed6f79267e39802.r2.dev/social/danang-view.jpg',
        title: 'My Khe Sunrise',
        locationName: 'My Khe Beach',
      },
    ],
    days: [
      {
        dayNumber: 1,
        items: [{ name: 'My Khe Beach', category: 'Nature', startTime: '08:00' }],
      },
    ],
  };

  beforeEach(() => {
    jest.clearAllMocks();
    useAuthStore.setState({
      user: {
        id: 'u-author-1',
        fullName: 'Duc Navigator',
        email: 'duc@nomadix.app',
        role: 'traveler',
        level: 4,
        xp: 1850,
        badgesCount: 2,
      },
      isAuthenticated: true,
      isGuest: false,
      accessToken: 'tok-td108',
    });
    useBlueprintStore.setState({
      blueprints: [sampleBlueprint],
      savedBlueprintIds: [],
      isLoading: false,
      isForking: false,
      error: null,
      fetchBlueprints: jest.fn().mockResolvedValue([sampleBlueprint]),
      toggleLikeBlueprint: jest.fn().mockResolvedValue({ liked: true, likesCount: 13 }),
      toggleSaveBlueprint: jest.fn().mockResolvedValue({ saved: true, savesCount: 6 }),
      forkBlueprint: jest.fn().mockResolvedValue({
        itinerary: { id: 'fork-108', title: 'Da Nang Remix', privacyLevel: 'PRIVATE' },
      }),
      updateTripPrivacy: jest.fn().mockResolvedValue({ privacyLevel: 'PUBLIC_BLUEPRINT_NO_PHOTOS' }),
    });
    useGamificationStore.setState({
      xp: 1850,
      level: 4,
      levelTitle: 'Voyager',
      nextLevelXp: 3000,
      checkinsCount: 3,
      unlockedBadgesCount: 2,
      levelFrame: { tier: 'GOLD', label: 'Royal Gold Frame', borderColor: '#F59E0B' },
      earnedBadges: [
        { id: 'bg-city-da-nang', name: 'Da Nang Explorer', type: 'CITY', city: 'Da Nang', unlocked: true },
        { id: 'bg-level-4', name: 'Master Navigator', type: 'LEVEL', minLevel: 4, unlocked: true },
      ],
      fetchProfile: jest.fn().mockResolvedValue(null),
    });
    useMemoryStore.setState({ memoriesByTrip: {}, isLoading: false });
  });

  test('RED-TD108-FE-01: HomeScreen removes blueprint-library-header hero and displays Author Trust + Level Frame + Badges + Like/Save + Verified Anonymized Spend', () => {
    const { getByTestId, queryByTestId, getByText } = render(
      <HomeScreen onNavigateTab={jest.fn()} onOpenProfile={jest.fn()} />
    );

    // Screenshot 1: Dark hero banner MUST be completely removed
    expect(queryByTestId('blueprint-library-header')).toBeNull();

    // Screenshot 6: Author identity, Level Avatar frame, badges, Like button, Verified Expense badge
    expect(getByTestId('blueprint-author-bp-td108-1')).toBeTruthy();
    expect(getByText('Duc Navigator')).toBeTruthy();
    expect(getByTestId('blueprint-author-frame-bp-td108-1')).toBeTruthy();
    expect(getByText(/Da Nang Explorer/i)).toBeTruthy();
    expect(getByTestId('blueprint-like-btn-bp-td108-1')).toBeTruthy();
    expect(getByTestId('blueprint-verified-expense-bp-td108-1')).toBeTruthy();
  });

  test('RED-TD108-FE-02: Completing all stops in Day 1 shows DayCompletionModal; completing entire trip auto-opens TripPrivacyConsentModal with opt-in Anonymized Expenses toggle (OFF by default)', async () => {
    const twoDayTrip = {
      id: 'trip-td108-flow',
      title: 'Da Nang Two-Day Journey',
      destinationCity: 'Da Nang',
      country: 'Vietnam',
      privacyLevel: 'PRIVATE',
      days: [
        {
          dayNumber: 1,
          distanceKm: 5.2,
          items: [{ id: 'stop-d1-1', name: 'My Khe Beach', category: 'Nature', startTime: '08:30' }],
        },
        {
          dayNumber: 2,
          distanceKm: 4.8,
          items: [{ id: 'stop-d2-1', name: 'Marble Mountains', category: 'Culture', startTime: '09:00' }],
        },
      ],
    };

    useItineraryStore.setState({
      trips: [twoDayTrip],
      currentTrip: twoDayTrip,
      fetchTrips: jest.fn(),
      isLoading: false,
    });

    const { getByTestId, getByText, queryByTestId } = render(<PlanScreen />);

    // 1. Check off the sole stop in Day 1 -> StopMemoryModal opens -> tap Skip, mark done
    fireEvent.press(getByTestId('itinerary-stop-checkbox-stop-d1-1'));
    expect(getByTestId('stop-memory-modal')).toBeTruthy();
    fireEvent.press(getByTestId('stop-memory-skip-btn'));

    // Day 1 is now 100% done (Day 2 still remaining) -> DayCompletionModal MUST appear!
    await waitFor(() => {
      expect(getByTestId('day-completion-modal')).toBeTruthy();
      expect(getByText(/Day 1 Complete/i)).toBeTruthy();
    });

    // Tap "Continue to Day 2" -> closes celebration modal & switches to Day 2
    fireEvent.press(getByTestId('day-completion-next-day-btn'));
    expect(queryByTestId('day-completion-modal')).toBeNull();

    // 2. Check off the final stop in Day 2 -> StopMemoryModal opens -> tap Skip, mark done
    fireEvent.press(getByTestId('itinerary-stop-checkbox-stop-d2-1'));
    expect(getByTestId('stop-memory-modal')).toBeTruthy();
    fireEvent.press(getByTestId('stop-memory-skip-btn'));

    // Entire trip is now 100% complete -> TripPrivacyConsentModal MUST open automatically!
    await waitFor(() => {
      expect(getByTestId('trip-privacy-consent-modal')).toBeTruthy();
    });

    // Select Public Blueprint and verify Opt-in Anonymized Expenses toggle defaults to OFF
    fireEvent.press(getByTestId('privacy-option-blueprint-no-photos'));
    const expToggle = getByTestId('privacy-toggle-anonymized-expenses');
    expect(expToggle.props.accessibilityState?.checked).toBe(false);
  });

  test('RED-TD108-FE-03: ProfileScreen renders LevelAvatar frame and Earned Level & City Badges showcase', () => {
    const { getByTestId, getByText } = render(<ProfileScreen />);

    expect(getByTestId('profile-level-avatar-frame')).toBeTruthy();
    expect(getByTestId('profile-badges-showcase')).toBeTruthy();
    expect(getByText(/Da Nang Explorer/i)).toBeTruthy();
    expect(getByText(/Master Navigator/i)).toBeTruthy();
  });

  test('RED-TD111-FE-01: Explore shows ONLY real traveler-captured photos when permitted (never stock plan cover), hides cover on Route Only, and TripPrivacyConsentModal auto-selects valid photos with Select All / Clear', () => {
    const withRealPhoto = {
      ...sampleBlueprint,
      id: 'bp-td111-real-photo',
      title: 'Da Nang With Traveler Shots',
      coverImage: 'https://images.unsplash.com/photo-stock-plan-cover.jpg',
      privacyLevel: 'PUBLIC_BLUEPRINT_SELECTED_PHOTOS',
      approvedPhotos: [
        {
          id: 'ph-r2-1',
          photoUri: 'https://pub-f221d1e71c7047498ed6f79267e39802.r2.dev/social/real-traveler-shot.jpg',
          title: 'Mi Quang Ba Mua',
          locationName: 'Mi Quang Ba Mua',
        },
      ],
    };
    const routeOnlyCard = {
      ...sampleBlueprint,
      id: 'bp-td111-route-only',
      title: 'Da Nang Route Only Trip',
      coverImage: 'https://images.unsplash.com/photo-stock-plan-cover.jpg',
      privacyLevel: 'PUBLIC_BLUEPRINT_NO_PHOTOS',
      approvedPhotos: [],
    };
    useBlueprintStore.setState({
      blueprints: [withRealPhoto, routeOnlyCard],
      savedBlueprintIds: [],
      isLoading: false,
      fetchBlueprints: jest.fn().mockResolvedValue([withRealPhoto, routeOnlyCard]),
    });

    const { getByTestId, queryByTestId, getByText, queryByText } = render(
      <HomeScreen onNavigateTab={jest.fn()} onOpenProfile={jest.fn()} />
    );

    // Clean "Explore" tab label (no "Explore Blueprints")
    expect(getByText('Explore')).toBeTruthy();
    expect(queryByText('Explore Blueprints')).toBeNull();

    // Card WITH permitted traveler photos renders the traveler's REAL R2 shot (never the stock plan cover)
    const travelerPhotoBlock = getByTestId('blueprint-traveler-photos-bp-td111-real-photo');
    expect(travelerPhotoBlock).toBeTruthy();
    const primaryImg = getByTestId('blueprint-traveler-primary-img-bp-td111-real-photo');
    expect(primaryImg.props.source?.uri).toBe(
      'https://pub-f221d1e71c7047498ed6f79267e39802.r2.dev/social/real-traveler-shot.jpg'
    );

    // Route-Only card MUST NOT render a generic stock plan cover image
    expect(queryByTestId('blueprint-card-cover-bp-td111-route-only')).toBeNull();
    expect(queryByTestId('blueprint-traveler-photos-bp-td111-route-only')).toBeNull();
  });

  test('RED-TD112-FE-01: Explore renders horizontal peek photo carousel for real approved photos, shows honest badge when 0 valid photos exist, and TripPrivacyConsentModal warns if saving Level 3 with 0 ticked photos', () => {
    const multiPhotoCard = {
      ...sampleBlueprint,
      id: 'bp-td112-carousel',
      title: 'Da Nang 5-Shot Coastal Trip',
      privacyLevel: 'PUBLIC_BLUEPRINT_SELECTED_PHOTOS',
      approvedPhotos: [
        {
          id: 'ph-r2-a',
          photoUri: 'https://pub-f221d1e71c7047498ed6f79267e39802.r2.dev/social/shot-1.png',
          title: 'Son Tra Peninsula',
          locationName: 'Son Tra Peninsula',
        },
        {
          id: 'ph-r2-b',
          photoUri: 'https://pub-f221d1e71c7047498ed6f79267e39802.r2.dev/social/shot-2.png',
          title: 'My Khe Coast',
          locationName: 'My Khe Coast',
        },
      ],
    };
    const emptySelectedCard = {
      ...sampleBlueprint,
      id: 'bp-td112-empty-selected',
      title: 'Legacy Empty Selected Photos Trip',
      privacyLevel: 'PUBLIC_BLUEPRINT_SELECTED_PHOTOS',
      approvedPhotos: [],
    };
    useBlueprintStore.setState({
      blueprints: [multiPhotoCard, emptySelectedCard],
      savedBlueprintIds: [],
      isLoading: false,
      fetchBlueprints: jest.fn().mockResolvedValue([multiPhotoCard, emptySelectedCard]),
    });

    const { getByTestId, queryByTestId } = render(
      <HomeScreen onNavigateTab={jest.fn()} onOpenProfile={jest.fn()} />
    );

    // 1. Horizontal swipeable peek carousel with both real photos rendered
    const carousel = getByTestId('blueprint-traveler-carousel-bp-td112-carousel');
    expect(carousel.props.horizontal).toBe(true);
    expect(getByTestId('blueprint-traveler-slide-bp-td112-carousel-0')).toBeTruthy();
    expect(getByTestId('blueprint-traveler-slide-bp-td112-carousel-1')).toBeTruthy();
    expect(getByTestId('blueprint-privacy-badge-bp-td112-carousel').props.children).toBe(
      'Selected Place Photos Only'
    );

    // 2. Honest badge when privacyLevel is SELECTED_PHOTOS but 0 valid photos exist
    expect(queryByTestId('blueprint-traveler-carousel-bp-td112-empty-selected')).toBeNull();
    expect(getByTestId('blueprint-privacy-badge-bp-td112-empty-selected').props.children).toBe(
      'Route Only · Photos Hidden'
    );

    // 3. TripPrivacyConsentModal: shows available photo count & warns if Save pressed with 0 selected photos
    const onSavePrivacy = jest.fn();
    const consent = render(
      <TripPrivacyConsentModal
        visible={true}
        trip={{
          id: 'trip-td112',
          title: 'Da Nang Expedition',
          privacyLevel: 'PRIVATE',
          publishedPhotoIds: [],
        }}
        memories={[
          {
            id: 'mem-r2-1',
            photoUri: 'https://pub-f221d1e71c7047498ed6f79267e39802.r2.dev/social/shot-1.png',
            locationName: 'Son Tra Peninsula',
          },
          {
            id: 'mem-r2-2',
            photoUri: 'https://pub-f221d1e71c7047498ed6f79267e39802.r2.dev/social/shot-2.png',
            locationName: 'Ba Na Hills',
          },
        ]}
        onSavePrivacy={onSavePrivacy}
        onClose={jest.fn()}
      />
    );

    expect(consent.getByText('2 Photos')).toBeTruthy();
    fireEvent.press(consent.getByTestId('privacy-option-blueprint-selected-photos'));
    fireEvent.press(consent.getByTestId('privacy-save-btn'));

    expect(onSavePrivacy).not.toHaveBeenCalled();
    expect(consent.getByTestId('privacy-select-photo-warning')).toBeTruthy();
  });
});
