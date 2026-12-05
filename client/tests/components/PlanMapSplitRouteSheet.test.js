import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import PlanScreen from '../../src/screens/plan/PlanScreen';
import { useItineraryStore } from '../../src/stores/itinerary.store';
import { useThemeStore } from '../../src/stores/theme.store';
import { useAuthStore } from '../../src/stores/auth.store';

describe('TDD RED: PlanScreen Split Map-on-Top & Connected Destinations Sheet (Mockup 15.55.52)', () => {
  const sampleTrip = {
    id: 'trip-danang-split-sheet',
    title: 'Da Nang Expedition',
    destinationCity: 'Da Nang',
    country: 'Vietnam',
    daysCount: 2,
    days: [
      {
        dayIndex: 1,
        dayNumber: 1,
        date: 'Day 1',
        totalDistanceKm: 9.4,
        items: [
          {
            id: 'd1-s1',
            name: 'Dragon Bridge',
            categoryName: 'Landmark',
            arrivalTime: '08:30',
            durationMinutes: 60,
            lat: 16.0611,
            lng: 108.2272,
            transitToNext: { distanceKm: 2.3, durationMinutes: 8, mode: 'DRIVING' },
          },
          {
            id: 'd1-s2',
            name: 'My Khe Beach',
            categoryName: 'Beach',
            arrivalTime: '10:00',
            durationMinutes: 90,
            lat: 16.0596,
            lng: 108.2458,
          },
        ],
      },
      {
        dayIndex: 2,
        dayNumber: 2,
        date: 'Day 2',
        totalDistanceKm: 14.2,
        items: [
          {
            id: 'd2-s1',
            name: 'Marble Mountains',
            categoryName: 'Nature',
            arrivalTime: '09:00',
            durationMinutes: 120,
            location: { coordinates: { lat: 16.0033, lng: 108.2633 } },
            transitToNext: { distanceKm: 11.4, durationMinutes: 24, mode: 'DRIVING' },
          },
          {
            id: 'd2-s2',
            name: 'Lady Buddha',
            categoryName: 'Culture',
            arrivalTime: '14:00',
            durationMinutes: 75,
            location: { coordinates: { lat: 16.1003, lng: 108.2775 } },
          },
        ],
      },
    ],
    collaborators: [{ userId: 'u1', fullName: 'Nguyễn Văn Đức', role: 'OWNER', status: 'ACCEPTED' }],
  };

  beforeEach(() => {
    jest.restoreAllMocks();
    useThemeStore.getState().setThemeMode('light');
    useAuthStore.setState({
      user: { id: 'u1', fullName: 'Nguyễn Văn Đức', email: 'ducnva.wk@gmail.com' },
      isAuthenticated: true,
    });
    useItineraryStore.setState({
      trips: [sampleTrip],
      currentTrip: sampleTrip,
      fetchTrips: jest.fn(),
    });
  });

  const openMapTab = (utils) => {
    try {
      fireEvent.press(utils.getByTestId('trip-hero-card-trip-danang-split-sheet'));
    } catch {}
    fireEvent.press(utils.getByTestId('plan-subtab-map'));
  };

  test('RED-MAP-SHEET-01: Top Mapbox route map is paired with floating Origin -> Destination summary card', () => {
    const utils = render(<PlanScreen />);
    openMapTab(utils);

    expect(utils.getByTestId('plan-mapbox-route-image')).toBeTruthy();

    const summaryCard = utils.getByTestId('map-route-summary-card');
    expect(summaryCard).toBeTruthy();
    expect(utils.getByTestId('map-route-origin-name').props.children).toBe('Dragon Bridge');
    expect(utils.getByTestId('map-route-destination-name').props.children).toBe('Lady Buddha');
  });

  test('RED-MAP-SHEET-02: Bottom dark sheet lists connected destination legs with connectors, durations & Directions button', () => {
    const utils = render(<PlanScreen />);
    openMapTab(utils);

    expect(utils.getByTestId('map-route-stops-sheet')).toBeTruthy();
    expect(utils.getByTestId('map-route-leg-1')).toBeTruthy();
    expect(utils.getByTestId('map-route-leg-2')).toBeTruthy();
    expect(utils.getByTestId('map-route-leg-3')).toBeTruthy();
    expect(utils.getByTestId('map-route-leg-4')).toBeTruthy();
    expect(utils.getByTestId('map-route-leg-connector-1')).toBeTruthy();
    expect(utils.getByTestId('map-route-leg-directions-d1-s1')).toBeTruthy();
  });

  test('RED-MAP-SHEET-03: Selecting Day 2 pill filters both floating summary card and connected stops sheet to Day 2 only', () => {
    const utils = render(<PlanScreen />);
    openMapTab(utils);

    fireEvent.press(utils.getByTestId('route-day-pill-2'));

    expect(utils.getByTestId('map-route-origin-name').props.children).toBe('Marble Mountains');
    expect(utils.getByTestId('map-route-destination-name').props.children).toBe('Lady Buddha');
    expect(utils.getByTestId('map-route-leg-1')).toBeTruthy();
    expect(utils.getByTestId('map-route-leg-2')).toBeTruthy();
    expect(utils.queryByTestId('map-route-leg-3')).toBeNull();
    expect(utils.queryByText('Dragon Bridge')).toBeNull();
  });

  test('RED-MAP-SHEET-04: Fetches real street-level route geometry from Mapbox Directions API and embeds it in map URL', async () => {
    const originalFetch = global.fetch;
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        routes: [
          {
            distance: 3400,
            duration: 540,
            geometry: {
              type: 'LineString',
              coordinates: [
                [108.2272, 16.0611],
                [108.2355, 16.0604],
                [108.2458, 16.0596],
              ],
            },
          },
        ],
      }),
    });

    try {
      const utils = render(<PlanScreen />);
      openMapTab(utils);
      fireEvent.press(utils.getByTestId('route-day-pill-1'));

      await waitFor(() => {
        const uri = decodeURIComponent(
          utils.getByTestId('plan-mapbox-route-image')?.props?.source?.uri || ''
        );
        expect(uri).toContain('108.2355,16.0604');
      });
    } finally {
      global.fetch = originalFetch;
    }
  });
});
