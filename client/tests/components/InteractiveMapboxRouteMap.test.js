import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import PlanScreen from '../../src/screens/plan/PlanScreen';
import { useItineraryStore } from '../../src/stores/itinerary.store';
import { useThemeStore } from '../../src/stores/theme.store';
import { useAuthStore } from '../../src/stores/auth.store';

describe('TDD RED: Interactive Mapbox GL JS Route Map & Auto-Resolved Stop Coordinates', () => {
  const realMapboxToken =
    process.env.EXPO_PUBLIC_MAPBOX_TOKEN || 'pk.test_nomadix_mapbox_token_2026';

  beforeEach(() => {
    useThemeStore.getState().setThemeMode('light');
    useAuthStore.setState({
      user: { id: 'u1', fullName: 'Nguyễn Văn Đức', email: 'ducnva.wk@gmail.com' },
      isAuthenticated: true,
    });
  });

  test('RED-INTMAP-01: InteractiveMapboxRouteMap renders Mapbox GL JS v3 WebView with real token, stops & Directions route', () => {
    const InteractiveMapboxRouteMap =
      require('../../src/components/map/InteractiveMapboxRouteMap').default;

    const stops = [
      { id: 's1', name: 'Dragon Bridge', lat: 16.0611, lng: 108.2272, dayIndex: 1 },
      { id: 's2', name: 'My Khe Beach', lat: 16.0596, lng: 108.2458, dayIndex: 1 },
    ];

    const { getByTestId } = render(
      <InteractiveMapboxRouteMap
        stops={stops}
        mapboxToken={realMapboxToken}
        isDark={false}
        onSelectStop={jest.fn()}
      />
    );

    const webView = getByTestId('interactive-mapbox-webview');
    expect(webView).toBeTruthy();
    const html = webView.props?.source?.html || '';
    expect(html).toContain('mapbox-gl.js');
    expect(html).toContain(realMapboxToken);
    expect(html).toContain('Dragon Bridge');
    expect(html).toContain('My Khe Beach');
    expect(html).toContain('directions/v5/mapbox/driving');
  });

  test('RED-INTMAP-02: Tapping a Mapbox marker notifies onSelectStop and expand toggle resizes map height', () => {
    const InteractiveMapboxRouteMap =
      require('../../src/components/map/InteractiveMapboxRouteMap').default;
    const onSelectStop = jest.fn();

    const stops = [
      { id: 's1', name: 'Dragon Bridge', lat: 16.0611, lng: 108.2272, dayIndex: 1 },
      { id: 's2', name: 'My Khe Beach', lat: 16.0596, lng: 108.2458, dayIndex: 1 },
    ];

    const { getByTestId } = render(
      <InteractiveMapboxRouteMap
        stops={stops}
        mapboxToken={realMapboxToken}
        isDark={false}
        onSelectStop={onSelectStop}
      />
    );

    const webView = getByTestId('interactive-mapbox-webview');
    webView.props.onMessage({
      nativeEvent: { data: JSON.stringify({ type: 'SELECT_STOP', stopId: 's2' }) },
    });
    expect(onSelectStop).toHaveBeenCalledWith('s2');

    const expandBtn = getByTestId('btn-toggle-map-expand');
    expect(expandBtn).toBeTruthy();
    fireEvent.press(expandBtn);
    expect(getByTestId('interactive-mapbox-container').props.accessibilityState?.expanded).toBe(true);
  });

  test('RED-INTMAP-03: PlanScreen auto-resolves missing lat/lng coordinates for wizard-created stops by name/catalog and connects them', () => {
    const legacyNoCoordsTrip = {
      id: 'trip-no-coords',
      title: 'Đà Nẵng Expedition',
      destinationCity: 'Đà Nẵng',
      country: 'Việt Nam',
      daysCount: 1,
      days: [
        {
          dayIndex: 1,
          dayNumber: 1,
          date: 'Day 1',
          items: [
            { id: 'spot-my-khe', name: 'My Khe Beach', category: 'Beach' },
            { id: 'spot-marble-mountains', name: 'Marble Mountains (Ngũ Hành Sơn)', category: 'Nature' },
            { id: 'spot-son-tra', name: 'Son Tra Peninsula (Lady Buddha)', category: 'Culture' },
          ],
        },
      ],
      collaborators: [{ userId: 'u1', fullName: 'Nguyễn Văn Đức', role: 'OWNER', status: 'ACCEPTED' }],
    };

    useItineraryStore.setState({
      trips: [legacyNoCoordsTrip],
      currentTrip: legacyNoCoordsTrip,
      fetchTrips: jest.fn(),
    });

    const { getByTestId } = render(<PlanScreen />);
    try {
      fireEvent.press(getByTestId('trip-hero-card-trip-no-coords'));
    } catch {}
    fireEvent.press(getByTestId('plan-subtab-map'));

    const webView = getByTestId('interactive-mapbox-webview');
    const html = webView.props?.source?.html || '';
    expect(html).toContain('108.243');
    expect(html).toContain('16.059');
    expect(html).toContain('108.263');
    expect(html).toContain('16.004');

    const staticUri = decodeURIComponent(
      getByTestId('plan-mapbox-route-image')?.props?.source?.uri || ''
    );
    expect(staticUri).toContain('"type":"LineString"');
    expect(staticUri).toContain('108.243,16.059');
    expect(staticUri).toContain('108.263,16.004');
  });

  test('RED-INTMAP-04: All Days view connects consecutive stops across days even when each day has only 1 stop', () => {
    const singleStopPerDayTrip = {
      id: 'trip-single-per-day',
      title: 'Da Nang Relaxed',
      destinationCity: 'Đà Nẵng',
      daysCount: 2,
      days: [
        {
          dayIndex: 1,
          dayNumber: 1,
          date: 'Day 1',
          items: [{ id: 's1', name: 'My Khe Beach', lat: 16.059, lng: 108.243 }],
        },
        {
          dayIndex: 2,
          dayNumber: 2,
          date: 'Day 2',
          items: [{ id: 's2', name: 'Son Tra Peninsula', lat: 16.102, lng: 108.277 }],
        },
      ],
      collaborators: [{ userId: 'u1', fullName: 'Nguyễn Văn Đức', role: 'OWNER', status: 'ACCEPTED' }],
    };

    useItineraryStore.setState({
      trips: [singleStopPerDayTrip],
      currentTrip: singleStopPerDayTrip,
      fetchTrips: jest.fn(),
    });

    const { getByTestId } = render(<PlanScreen />);
    try {
      fireEvent.press(getByTestId('trip-hero-card-trip-single-per-day'));
    } catch {}
    fireEvent.press(getByTestId('plan-subtab-map'));

    const staticUri = decodeURIComponent(
      getByTestId('plan-mapbox-route-image')?.props?.source?.uri || ''
    );
    expect(staticUri).toContain('"type":"LineString"');
    expect(staticUri).toContain('108.243,16.059');
    expect(staticUri).toContain('108.277,16.102');
  });

  test('RED-INTMAP-05: String durations like "2h" and "1.5h" parse cleanly into minutes and never render NaN', () => {
    const stringDurationTrip = {
      id: 'trip-string-dur',
      title: 'Đà Nẵng Expedition',
      destinationCity: 'Đà Nẵng',
      daysCount: 1,
      days: [
        {
          dayIndex: 1,
          dayNumber: 1,
          date: 'Day 1',
          items: [
            { id: 'sd1', name: 'My Khe Beach', duration: '2h', lat: 16.059, lng: 108.243 },
            { id: 'sd2', name: 'Dragon Bridge', duration: '1.5h', lat: 16.061, lng: 108.227 },
          ],
        },
      ],
      collaborators: [{ userId: 'u1', fullName: 'Nguyễn Văn Đức', role: 'OWNER', status: 'ACCEPTED' }],
    };

    useItineraryStore.setState({
      trips: [stringDurationTrip],
      currentTrip: stringDurationTrip,
      fetchTrips: jest.fn(),
    });

    const { getByTestId, queryByText, getByText } = render(<PlanScreen />);
    try {
      fireEvent.press(getByTestId('trip-hero-card-trip-string-dur'));
    } catch {}
    fireEvent.press(getByTestId('plan-subtab-map'));

    expect(queryByText(/\bNaN\b/)).toBeNull();
    expect(getByText('120')).toBeTruthy();
    expect(getByText('90')).toBeTruthy();
    expect(getByText('3h 30m')).toBeTruthy();
  });

  test('RED-INTMAP-06: InteractiveMapboxRouteMap computes city-level initial center/zoom, calls map.resize(), and positions expand button top-right', () => {
    const { StyleSheet } = require('react-native');
    const InteractiveMapboxRouteMap =
      require('../../src/components/map/InteractiveMapboxRouteMap').default;

    const stops = [
      { id: 's1', name: 'My Khe Beach', lat: 16.059, lng: 108.243, dayIndex: 1 },
      { id: 's2', name: 'Dragon Bridge', lat: 16.061, lng: 108.227, dayIndex: 1 },
      { id: 's3', name: 'Marble Mountains', lat: 16.004, lng: 108.263, dayIndex: 2 },
    ];

    const { getByTestId } = render(
      <InteractiveMapboxRouteMap
        stops={stops}
        mapboxToken={realMapboxToken}
        isDark={false}
        onSelectStop={jest.fn()}
      />
    );

    const html = getByTestId('interactive-mapbox-webview').props?.source?.html || '';
    expect(html).toContain('map.resize()');
    expect(html).toContain('minZoom');

    const expandStyle = StyleSheet.flatten(getByTestId('btn-toggle-map-expand').props.style);
    expect(expandStyle.top).toBeDefined();
    expect(expandStyle.right).toBeDefined();
    expect(expandStyle.bottom).toBeUndefined();
  });

  test('RED-TREK-MAP-01: createCurvedArc generates smooth 80-step Quadratic Bezier curve & computeBearing computes accurate heading', () => {
    const {
      createCurvedArc,
      computeBearing,
    } = require('../../src/components/map/InteractiveMapboxRouteMap');

    expect(typeof createCurvedArc).toBe('function');
    expect(typeof computeBearing).toBe('function');

    const start = [108.2022, 16.0544]; // Da Nang
    const end = [139.6917, 35.6895]; // Tokyo
    const arc = createCurvedArc(start, end, 0.2, 80);

    expect(arc).toHaveLength(81);
    expect(arc[0]).toEqual(start);
    expect(arc[80][0]).toBeCloseTo(end[0], 4);
    expect(arc[80][1]).toBeCloseTo(end[1], 4);

    // Midpoint must deviate from straight midpoint due to curvature
    const straightMidLat = (start[1] + end[1]) / 2;
    expect(Math.abs(arc[40][1] - straightMidLat)).toBeGreaterThan(0.5);

    const bearing = computeBearing(start, end);
    expect(bearing).toBeGreaterThan(30);
    expect(bearing).toBeLessThan(75);
  });

  test('RED-TREK-MAP-02: InteractiveMapboxRouteMap HTML applies noise layer filtering, 2-layer glow/core lines, animated flow, OSRM fallback & bearing vehicle badge', () => {
    const InteractiveMapboxRouteMap =
      require('../../src/components/map/InteractiveMapboxRouteMap').default;

    const stops = [
      { id: 's1', name: 'My Khe Beach', lat: 16.059, lng: 108.243, dayIndex: 1 },
      { id: 's2', name: 'Tokyo Tower', lat: 35.6586, lng: 139.7454, dayIndex: 2 },
    ];

    const { getByTestId } = render(
      <InteractiveMapboxRouteMap
        stops={stops}
        mapboxToken={realMapboxToken}
        isDark={false}
        onSelectStop={jest.fn()}
      />
    );

    const html = getByTestId('interactive-mapbox-webview').props?.source?.html || '';
    expect(html).toContain('filterNoiseLayers');
    expect(html).toContain('poi-label');
    expect(html).toContain('line-blur');
    expect(html).toContain('line-dasharray');
    expect(html).toContain('requestAnimationFrame');
    expect(html).toContain('router.project-osrm.org');
    expect(html).toContain('createCurvedArc');
    expect(html).toContain('nx-pulse');
  });
});
