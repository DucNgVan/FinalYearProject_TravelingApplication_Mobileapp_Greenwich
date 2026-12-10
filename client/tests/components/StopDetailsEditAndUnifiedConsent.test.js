import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { Modal } from 'react-native';
import PlanScreen from '../../src/screens/plan/PlanScreen';
import StopMemoryModal from '../../src/components/plan/StopMemoryModal';
import DayCompletionModal from '../../src/components/plan/DayCompletionModal';
import TripPrivacyConsentModal from '../../src/components/plan/TripPrivacyConsentModal';
import { useAuthStore } from '../../src/stores/auth.store';
import { useItineraryStore } from '../../src/stores/itinerary.store';
import { useMemoryStore } from '../../src/stores/memory.store';
import { useBlueprintStore } from '../../src/stores/blueprint.store';

describe('TD-109 Frontend RED: Full-Screen Native Modals, Editorial Stop Detail Sheet, Inline Stop Photos, Direct Swap Editing & 1-Time Unified Consent', () => {
  const sampleTrip = {
    id: 'trip-td109-1',
    title: 'Da Nang Direct Edit Trip',
    destinationCity: 'Da Nang',
    country: 'Vietnam',
    privacyLevel: 'PRIVATE',
    days: [
      {
        dayNumber: 1,
        distanceKm: 12.4,
        items: [
          {
            id: 'stop-dragon',
            name: 'Cầu Rồng (Dragon Bridge)',
            category: 'Sights',
            startTime: '08:30',
            endTime: '10:00',
            duration: '1.5h',
            description: 'Iconic golden dragon-shaped bridge spanning the Han River.',
            photoUrl: 'https://images.unsplash.com/photo-1559592413-7cec4d0cae2b?w=800',
            lat: 16.0611,
            lng: 108.2238,
          },
          {
            id: 'stop-miquang',
            name: 'Mì Quảng Bà Mua',
            category: 'Food',
            startTime: '11:30',
            endTime: '12:30',
            duration: '1h',
            lat: 16.0681,
            lng: 108.2209,
          },
        ],
      },
      {
        dayNumber: 2,
        distanceKm: 9.8,
        items: [
          {
            id: 'stop-thuanphuoc',
            name: 'Cầu Thuận Phước (Suspension Bridge)',
            category: 'Sights',
            startTime: '08:30',
            endTime: '10:00',
            duration: '1.5h',
            lat: 16.0947,
            lng: 108.2211,
          },
        ],
      },
    ],
  };

  beforeEach(() => {
    jest.clearAllMocks();
    useAuthStore.setState({
      user: { id: 'u-109', fullName: 'Duc Navigator', email: 'duc@nomadix.app', role: 'traveler' },
      isAuthenticated: true,
      isGuest: false,
      accessToken: 'tok-109',
    });
    useItineraryStore.setState({
      trips: [sampleTrip],
      currentTrip: sampleTrip,
      fetchTrips: jest.fn(),
      fetchStopAlternatives: jest.fn().mockResolvedValue({
        otherDayStops: [
          {
            id: 'stop-thuanphuoc',
            name: 'Cầu Thuận Phước (Suspension Bridge)',
            category: 'Sights',
            sourceDayNumber: 2,
            lat: 16.0947,
            lng: 108.2211,
          },
        ],
        nearbyAlternatives: [
          {
            id: 'alt-mykhe',
            name: 'My Khe Beach',
            category: 'Nature',
            detourKm: 1.2,
            bestTimeToVisit: 'MORNING',
            lat: 16.0596,
            lng: 108.2478,
          },
        ],
      }),
      editItineraryDay: jest.fn().mockResolvedValue({
        itinerary: sampleTrip,
        savedKm: 2.4,
      }),
      isLoading: false,
    });
    useMemoryStore.setState({
      memoriesByTrip: {
        'trip-td109-1': [
          {
            id: 'mem-inline-1',
            tripId: 'trip-td109-1',
            stopId: 'stop-dragon',
            dayNumber: 1,
            authorName: 'Duc Navigator',
            photoUri: 'https://pub-f221d1e71c7047498ed6f79267e39802.r2.dev/social/dragon.jpg',
            note: 'Great view',
            locationName: 'Cầu Rồng (Dragon Bridge)',
          },
        ],
      },
      isLoading: false,
    });
    useBlueprintStore.setState({
      blueprints: [],
      savedBlueprintIds: [],
      recapByTrip: {},
      updateTripPrivacy: jest.fn().mockResolvedValue({ privacyLevel: 'PUBLIC_BLUEPRINT_NO_PHOTOS' }),
    });
  });

  test('RED-TD109-FE-01: StopMemoryModal (Stop Detail Sheet) renders inside full-screen native Modal with place hero photo & description on top, user photos grid below, Swap button, and ZERO per-photo POI toggle', () => {
    const { UNSAFE_getAllByType, getByTestId, queryByTestId, getByText } = render(
      <StopMemoryModal
        visible={true}
        trip={sampleTrip}
        stop={sampleTrip.days[0].items[0]}
        dayNumber={1}
        onSwapStop={jest.fn()}
        onClose={jest.fn()}
      />
    );

    // Must render inside a full-screen React Native Modal (no half-screen cut-off!)
    expect(UNSAFE_getAllByType(Modal).length).toBeGreaterThanOrEqual(1);

    // Top section: place cover image & concise place summary
    expect(getByTestId('stop-detail-hero-photo')).toBeTruthy();
    expect(getByTestId('stop-detail-description')).toBeTruthy();
    expect(getByText(/Iconic golden dragon-shaped bridge/i)).toBeTruthy();

    // Direct Swap Stop CTA & User Check-In Photos Grid below
    expect(getByTestId('stop-detail-swap-btn')).toBeTruthy();
    expect(getByTestId('stop-detail-user-photos-grid')).toBeTruthy();

    // TD-114: Single "Add Photo" button opens Camera/Library chooser popup (no dual Camera + Library buttons in bar)
    expect(getByTestId('stop-memory-add-photo-btn')).toBeTruthy();
    expect(queryByTestId('stop-memory-camera-btn')).toBeNull();
    expect(queryByTestId('stop-memory-gallery-btn')).toBeNull();
    fireEvent.press(getByTestId('stop-memory-add-photo-btn'));
    expect(getByTestId('stop-photo-source-popup')).toBeTruthy();
    expect(getByTestId('stop-memory-camera-btn')).toBeTruthy();
    expect(getByTestId('stop-memory-gallery-btn')).toBeTruthy();

    // Screenshot 7: Per-photo POI opt-in toggle MUST be removed!
    expect(queryByTestId('stop-memory-optin-poi-toggle')).toBeNull();
  });

  test('RED-TD109-FE-02: PlanScreen displays inline mini check-in thumbnails under stop card & Swap button opens SwapStopModal with Cross-Day conflict choices (Swap Day 1 <-> Day 2 vs Move & Remove)', async () => {
    const { getByTestId, getByText } = render(<PlanScreen />);

    // Screenshot 6: Miniature user check-in photo strip directly under stop card
    expect(getByTestId('stop-inline-photos-stop-dragon')).toBeTruthy();

    // Direct Swap button right on stop card opens SwapStopModal
    fireEvent.press(getByTestId('itinerary-stop-swap-btn-stop-dragon'));

    await waitFor(() => {
      expect(getByTestId('swap-stop-modal')).toBeTruthy();
      expect(getByText(/Cầu Thuận Phước/i)).toBeTruthy();
    });

    // Tapping Cầu Thuận Phước (from Day 2) presents 2 clear choices: Cross-Day Swap vs Move & Remove
    fireEvent.press(getByTestId('swap-other-day-item-stop-thuanphuoc'));

    await waitFor(() => {
      expect(getByTestId('swap-choice-cross-day')).toBeTruthy();
      expect(getByTestId('swap-choice-move-drop')).toBeTruthy();
    });
  });

  test('RED-TD109-FE-03: DayCompletionModal and TripPrivacyConsentModal render inside full-screen native Modal with unified 1-time POI Grounding consent toggle (OFF by default)', () => {
    const dayRender = render(
      <DayCompletionModal
        visible={true}
        dayNumber={1}
        totalDays={2}
        stopsCompleted={2}
        distanceKm={12.4}
        photosCount={1}
        onContinueNextDay={jest.fn()}
        onClose={jest.fn()}
      />
    );
    expect(dayRender.UNSAFE_getAllByType(Modal).length).toBeGreaterThanOrEqual(1);

    const consentRender = render(
      <TripPrivacyConsentModal
        visible={true}
        trip={sampleTrip}
        memories={[]}
        isTripCompletionPrompt={true}
        onSavePrivacy={jest.fn()}
        onClose={jest.fn()}
      />
    );
    expect(consentRender.UNSAFE_getAllByType(Modal).length).toBeGreaterThanOrEqual(1);

    // Unified 1-time consent for Map & AI POI data lives ONCE inside TripPrivacyConsentModal (default OFF)
    fireEvent.press(consentRender.getByTestId('privacy-option-blueprint-no-photos'));
    const unifiedPoiToggle = consentRender.getByTestId('privacy-toggle-poi-grounding');
    expect(unifiedPoiToggle.props.accessibilityState?.checked).toBe(false);
  });
});
