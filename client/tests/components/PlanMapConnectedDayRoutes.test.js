import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import PlanScreen from '../../src/screens/plan/PlanScreen';
import { useItineraryStore } from '../../src/stores/itinerary.store';
import { useThemeStore } from '../../src/stores/theme.store';
import { useAuthStore } from '../../src/stores/auth.store';

describe('TDD RED: PlanScreen Mapbox Connected Day-by-Day Route Lines & Clean Squad UI', () => {
  const sampleTrip = {
    id: 'trip-danang-route',
    title: 'Da Nang Expedition',
    destinationCity: 'Da Nang',
    country: 'Vietnam',
    daysCount: 2,
    days: [
      {
        dayIndex: 1,
        dayNumber: 1,
        date: 'Day 1',
        items: [
          { id: 's1', title: 'Dragon Bridge', lat: 16.0611, lng: 108.2272 },
          { id: 's2', title: 'My Khe Beach', lat: 16.0596, lng: 108.2458 },
        ],
      },
      {
        dayIndex: 2,
        dayNumber: 2,
        date: 'Day 2',
        items: [
          { id: 's3', title: 'Marble Mountains', lat: 16.0033, lng: 108.2633 },
          { id: 's4', title: 'Lady Buddha', lat: 16.1003, lng: 108.2775 },
        ],
      },
    ],
    collaborators: [{ userId: 'u1', role: 'OWNER', status: 'ACCEPTED' }],
  };

  beforeEach(() => {
    useThemeStore.getState().setThemeMode('light');
    useAuthStore.setState({
      user: {
        id: 'u1',
        fullName: 'Nguyễn Văn Đức',
        email: 'ducnva.wk@gmail.com',
      },
      isAuthenticated: true,
    });
    useItineraryStore.setState({
      trips: [sampleTrip],
      currentTrip: sampleTrip,
      fetchTrips: jest.fn(),
    });
  });

  test('RED-MAP-ROUTE-01: Mapbox static route URL includes GeoJSON LineString connecting stops per day with real token', () => {
    const { getByTestId } = render(<PlanScreen />);

    try {
      fireEvent.press(getByTestId('trip-hero-card-trip-danang-route'));
    } catch {}
    fireEvent.press(getByTestId('plan-subtab-map'));

    const mapImg = getByTestId('plan-mapbox-route-image');
    const uri = mapImg?.props?.source?.uri || '';

    expect(uri).toContain('api.mapbox.com/styles/v1/mapbox/');
    expect(uri).toContain('geojson(');
    expect(decodeURIComponent(uri)).toContain('"type":"LineString"');
    expect(decodeURIComponent(uri)).toContain('108.2272,16.0611');
    expect(decodeURIComponent(uri)).toContain('108.2458,16.0596');
    expect(uri).toContain('access_token=');
  });

  test('RED-MAP-ROUTE-02: Mapbox static route URL also reads MongoDB nested location.coordinates.lat/lng stops', () => {
    const mongoTrip = {
      ...sampleTrip,
      id: 'trip-mongo-nested',
      days: [
        {
          dayIndex: 1,
          dayNumber: 1,
          date: 'Day 1',
          items: [
            {
              id: 'm1',
              title: 'Han River Bridge',
              location: { name: 'Han River Bridge', coordinates: { lat: 16.0721, lng: 108.2268 } },
            },
            {
              id: 'm2',
              title: 'Son Tra Peninsula',
              location: { name: 'Son Tra Peninsula', coordinates: { lat: 16.1125, lng: 108.2741 } },
            },
          ],
        },
      ],
    };
    useItineraryStore.setState({
      trips: [mongoTrip],
      currentTrip: mongoTrip,
      fetchTrips: jest.fn(),
    });

    const { getByTestId } = render(<PlanScreen />);
    try {
      fireEvent.press(getByTestId('trip-hero-card-trip-mongo-nested'));
    } catch {}
    fireEvent.press(getByTestId('plan-subtab-map'));

    const mapImg = getByTestId('plan-mapbox-route-image');
    const uri = decodeURIComponent(mapImg?.props?.source?.uri || '');

    expect(uri).toContain('"type":"LineString"');
    expect(uri).toContain('108.2268,16.0721');
    expect(uri).toContain('108.2741,16.1125');
  });

  test('RED-SQUAD-CLEAN-01: Squad tab displays real logged-in owner name (never blank/U) and removes fake Alex/Sarah checklist assignees', () => {
    const { getByTestId, getByText, queryByText } = render(<PlanScreen />);

    try {
      fireEvent.press(getByTestId('trip-hero-card-trip-danang-route'));
    } catch {}
    fireEvent.press(getByTestId('plan-subtab-squad'));

    // Collaborator with only userId/role must resolve to logged-in user fullName
    expect(getByText('Nguyễn Văn Đức')).toBeTruthy();

    // Fake hardcoded names Alex and Sarah must be eradicated from packing checklist
    expect(queryByText(/Alex\s*•/i)).toBeNull();
    expect(queryByText(/Sarah\s*•/i)).toBeNull();
  });
});
