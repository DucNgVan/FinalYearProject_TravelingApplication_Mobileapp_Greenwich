import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import TripPrivacyConsentModal from '../../src/components/plan/TripPrivacyConsentModal';
import TripMemoriesTab from '../../src/components/plan/TripMemoriesTab';
import HomeScreen from '../../src/screens/home/HomeScreen';
import { useThemeStore } from '../../src/stores/theme.store';
import { useAuthStore } from '../../src/stores/auth.store';
import { useMemoryStore } from '../../src/stores/memory.store';
import { useBlueprintStore } from '../../src/stores/blueprint.store';

jest.mock('../../src/api/client', () => ({
  __esModule: true,
  default: {
    get: jest.fn(() => Promise.resolve([])),
    post: jest.fn(() => Promise.resolve({})),
    patch: jest.fn(() => Promise.resolve({})),
    delete: jest.fn(() => Promise.resolve({})),
  },
}));

describe('TD-103 TDD RED: Privacy-First Trip Consent Modal, Opt-In Memories & Blueprint Explore Library', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useThemeStore.getState().setThemeMode('light');
    useAuthStore.setState({
      user: { id: 'u1', fullName: 'Explorer Alice', email: 'alice@nomadix.app' },
      isAuthenticated: true,
    });
    useMemoryStore.setState({
      memoriesByTrip: {
        'trip-1': [
          {
            id: 'mem-landscape',
            tripId: 'trip-1',
            photoUri: 'https://pub-f221d1e71c7047498ed6f79267e39802.r2.dev/beach.jpg',
            locationName: 'My Khe Beach',
            note: 'Golden sunrise',
            visibility: 'PRIVATE',
            allowAnonymousPoiPhoto: false,
            createdAt: '2026-12-09T09:00:00.000Z',
          },
          {
            id: 'mem-portrait',
            tripId: 'trip-1',
            photoUri: 'https://pub-f221d1e71c7047498ed6f79267e39802.r2.dev/selfie.jpg',
            locationName: 'Hotel Lobby',
            note: 'Personal portrait',
            visibility: 'PRIVATE',
            allowAnonymousPoiPhoto: false,
            createdAt: '2026-12-09T10:00:00.000Z',
          },
        ],
      },
      fetchMemories: jest.fn(),
    });
  });

  test('RED-FE-PRIV-01: TripPrivacyConsentModal shows 3 explicit privacy levels, selective photo picker, instant Revoke to Private & Web Recap toggles', () => {
    const onSavePrivacy = jest.fn();
    const { getByTestId } = render(
      <TripPrivacyConsentModal
        visible={true}
        trip={{
          id: 'trip-1',
          title: 'Da Nang Escape',
          destinationCity: 'Da Nang',
          privacyLevel: 'PRIVATE',
          publishedPhotoIds: [],
        }}
        memories={useMemoryStore.getState().memoriesByTrip['trip-1']}
        onSavePrivacy={onSavePrivacy}
        onClose={jest.fn()}
      />
    );

    expect(getByTestId('privacy-option-private')).toBeTruthy();
    expect(getByTestId('privacy-option-blueprint-no-photos')).toBeTruthy();
    expect(getByTestId('privacy-option-blueprint-selected-photos')).toBeTruthy();

    // Pick Level 3 and selectively tick ONLY landscape photo (keeping portrait private!)
    fireEvent.press(getByTestId('privacy-option-blueprint-selected-photos'));
    fireEvent.press(getByTestId('privacy-photo-toggle-mem-landscape'));
    fireEvent.press(getByTestId('privacy-save-btn'));

    expect(onSavePrivacy).toHaveBeenCalledWith(
      expect.objectContaining({
        privacyLevel: 'PUBLIC_BLUEPRINT_SELECTED_PHOTOS',
        publishedPhotoIds: ['mem-landscape'],
      })
    );

    // Web Recap controls must be accessible with privacy toggles
    expect(getByTestId('recap-toggle-photos')).toBeTruthy();
    expect(getByTestId('recap-toggle-budget')).toBeTruthy();
  });

  test('RED-FE-PRIV-02: TripMemoriesTab defaults anonymous POI opt-in toggle to OFF (Private by Default)', () => {
    const { getByTestId } = render(
      <TripMemoriesTab trip={{ id: 'trip-1', title: 'Da Nang Escape', destinationCity: 'Da Nang' }} />
    );

    const optInToggle = getByTestId('memory-optin-poi-toggle');
    expect(optInToggle).toBeTruthy();
    expect(optInToggle.props.accessibilityState?.checked).toBe(false);
  });

  test('RED-FE-PRIV-03: HomeScreen acts as Privacy-First Blueprint Library with Fork & Remix with AI and zero Add Friend / Follow social clutter', () => {
    useBlueprintStore.setState({
      blueprints: [
        {
          id: 'bp-dn-1',
          title: 'Da Nang 3-Day Balanced Coastal Blueprint',
          destinationCity: 'Da Nang',
          totalDays: 3,
          stopCount: 11,
          tripPace: 'BALANCED',
          budgetRangeLabel: '3M - 4.5M VND',
          privacyLevel: 'PUBLIC_BLUEPRINT_NO_PHOTOS',
          approvedPhotos: [],
          forkCount: 14,
          days: [{ dayNumber: 1, title: 'Son Tra Loop', items: [{ id: 's1', name: 'My Khe Beach' }] }],
        },
      ],
      savedBlueprintIds: [],
      isLoading: false,
      fetchBlueprints: jest.fn(),
    });

    const { getByTestId, queryByTestId, queryByText } = render(<HomeScreen onNavigate={jest.fn()} />);

    expect(getByTestId('home-blueprint-library')).toBeTruthy();
    expect(queryByTestId('blueprint-library-header')).toBeNull();
    expect(getByTestId('blueprint-fork-remix-btn-bp-dn-1')).toBeTruthy();
    // Traditional open social network clutter MUST NOT exist on Explore Blueprints
    expect(queryByText('Add Friend')).toBeNull();
    expect(queryByText('Follow')).toBeNull();
  });
});
