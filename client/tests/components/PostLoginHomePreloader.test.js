import React from 'react';
import { render, waitFor, act } from '@testing-library/react-native';
import App from '../../App';
import HomeScreen from '../../src/screens/home/HomeScreen';
import { useAuthStore } from '../../src/stores/auth.store';
import { useBlueprintStore } from '../../src/stores/blueprint.store';
import { useItineraryStore } from '../../src/stores/itinerary.store';
import { useGamificationStore } from '../../src/stores/gamification.store';
import { useThemeStore } from '../../src/stores/theme.store';

describe('TD-115 Frontend RED: Post-Login Full-Screen Home Preloader & Explore Loading State', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useThemeStore.getState().setThemeMode('light');
  });

  test('RED-TD115-FE-01: Transitioning isAuthenticated false -> true shows app-post-login-loader until Explore data resolves, then reveals HomeScreen', async () => {
    let resolveBlueprints;
    const pendingBlueprintsPromise = new Promise((resolve) => {
      resolveBlueprints = resolve;
    });

    const mockFetchBlueprints = jest.fn(() => pendingBlueprintsPromise);
    const mockFetchTrips = jest.fn().mockResolvedValue([]);
    const mockFetchProfile = jest.fn().mockResolvedValue({});

    useAuthStore.setState({
      user: null,
      token: null,
      isAuthenticated: false,
      isGuest: false,
    });
    useBlueprintStore.setState({
      blueprints: [],
      savedBlueprintIds: [],
      isLoading: false,
      fetchBlueprints: mockFetchBlueprints,
    });
    useItineraryStore.setState({
      trips: [],
      currentTrip: null,
      isLoading: false,
      fetchTrips: mockFetchTrips,
    });
    useGamificationStore.setState({
      fetchProfile: mockFetchProfile,
    });

    const { getByTestId, queryByTestId } = render(<App initialHasCompletedOnboarding={true} />);

    // Initially on Login screen (not authenticated)
    expect(queryByTestId('app-post-login-loader')).toBeNull();
    expect(queryByTestId('home-blueprint-library')).toBeNull();

    // Simulate successful login transition
    act(() => {
      useAuthStore.setState({
        user: { id: 'u-login-1', fullName: 'Duc Traveler', email: 'duc@nomadix.app' },
        token: 'jwt-valid',
        isAuthenticated: true,
        isGuest: false,
      });
    });

    // Must hold on full-screen preloader while Home/Explore data is still fetching
    await waitFor(() => {
      expect(getByTestId('app-post-login-loader')).toBeTruthy();
      expect(getByTestId('nomadix-mobile-brand-emblem')).toBeTruthy();
      expect(getByTestId('nomadix-mobile-criteria')).toBeTruthy();
      expect(getByTestId('nomadix-mobile-loading-bar')).toBeTruthy();
    });
    expect(queryByTestId('home-blueprint-library')).toBeNull();
    expect(mockFetchBlueprints).toHaveBeenCalled();

    // Resolve Explore data -> loader disappears and HomeScreen mounts with ready data
    await act(async () => {
      useBlueprintStore.setState({
        blueprints: [
          {
            id: 'bp-preloaded-1',
            title: 'Da Nang Preloaded Trip',
            destinationCity: 'Da Nang',
            totalDays: 2,
            stopCount: 5,
            tripPace: 'BALANCED',
            privacyLevel: 'PUBLIC_BLUEPRINT_NO_PHOTOS',
            approvedPhotos: [],
            days: [],
          },
        ],
        isLoading: false,
      });
      resolveBlueprints([{ id: 'bp-preloaded-1' }]);
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(queryByTestId('app-post-login-loader')).toBeNull();
      expect(getByTestId('home-blueprint-library')).toBeTruthy();
      expect(getByTestId('blueprint-card-bp-preloaded-1')).toBeTruthy();
    });
  });

  test('RED-TD115-FE-02: HomeScreen renders home-explore-loading instead of No Shared Trips Found while initial blueprints are still loading', () => {
    useAuthStore.setState({
      user: { id: 'u-1', fullName: 'Duc Traveler', email: 'duc@nomadix.app' },
      isAuthenticated: true,
    });
    useBlueprintStore.setState({
      blueprints: [],
      savedBlueprintIds: [],
      isLoading: true,
      fetchBlueprints: jest.fn(() => new Promise(() => {})),
    });

    const { getByTestId, queryByText } = render(
      <HomeScreen onNavigateTab={jest.fn()} onOpenProfile={jest.fn()} />
    );

    expect(getByTestId('home-explore-loading')).toBeTruthy();
    expect(queryByText('No Shared Trips Found')).toBeNull();
  });

  test('RED-TD144-MOB-01: NomadixLoadingScreen is Midnight Minimal Editorial (zero react-native-svg, pure native translateX, brand + 3 criteria) and legacy loaders are deleted', () => {
    const fs = require('fs');
    const path = require('path');
    const loadingPath = path.resolve(__dirname, '../../src/components/common/NomadixLoadingScreen.js');
    const airplanePath = path.resolve(__dirname, '../../src/components/common/AirplaneLoader.js');
    const modalPath = path.resolve(__dirname, '../../src/components/common/NomadixLoadingModal.js');
    const loginPath = path.resolve(__dirname, '../../src/screens/auth/LoginScreen.js');

    const src = fs.readFileSync(loadingPath, 'utf8');
    const loginSrc = fs.readFileSync(loginPath, 'utf8');

    // Pure lightweight native driver (zero layout width animation, zero react-native-svg)
    expect(src).not.toMatch(/react-native-svg/);
    expect(src).not.toMatch(/\{\s*width:\s*fillWidth\s*\}/);
    expect(src).not.toMatch(/useNativeDriver:\s*false/);
    expect(src).toMatch(/translateX:\s*fillTranslateX/);

    // Brand name, tagline & 3 core criteria
    expect(src).toMatch(/NOMADIX/);
    expect(src).toMatch(/Travel Together\. Split Nothing But Joy\./);
    expect(src).toMatch(/Plan Together/);
    expect(src).toMatch(/Split Fairly/);
    expect(src).toMatch(/Privacy First/);

    // Legacy loaders completely removed & LoginScreen free of duplicate modal loader
    expect(fs.existsSync(airplanePath)).toBe(false);
    expect(fs.existsSync(modalPath)).toBe(false);
    expect(loginSrc).not.toMatch(/NomadixLoadingModal/);
  });
});
