import React from 'react';
import { render } from '@testing-library/react-native';
import FlightSearchScreen from '../../src/screens/booking/FlightSearchScreen';
import { useBookingStore } from '../../src/stores/booking.store';
import { useThemeStore } from '../../src/stores/theme.store';

describe('TDD RED (TD-123): Long-Haul International Flights (>10M VND) Display Without Hidden Domestic Price Cap', () => {
  beforeEach(() => {
    useThemeStore.getState().setThemeMode('light');
    useBookingStore.setState({
      flights: [
        {
          id: 'flt-zz-1',
          airlineCode: 'ZZ',
          airlineName: 'Duffel Airways',
          flightNumber: 'ZZ-4541',
          origin: 'ZRH',
          destination: 'DAD',
          departureTime: '2026-12-20T14:42:00',
          arrivalTime: '2026-12-21T09:49:00',
          durationMinutes: 787,
          stops: 0,
          price: { currency: 'VND', amount: 9735390 },
        },
        {
          id: 'flt-lh-1',
          airlineCode: 'LH',
          airlineName: 'Lufthansa',
          flightNumber: 'LX-0176',
          origin: 'ZRH',
          destination: 'DAD',
          departureTime: '2026-12-20T22:40:00',
          arrivalTime: '2026-12-22T15:55:00',
          durationMinutes: 2115,
          stops: 1,
          price: { currency: 'VND', amount: 25408080 },
        },
        {
          id: 'flt-ek-1',
          airlineCode: 'EK',
          airlineName: 'Emirates',
          flightNumber: 'EK-0088',
          origin: 'ZRH',
          destination: 'DAD',
          departureTime: '2026-12-20T15:25:00',
          arrivalTime: '2026-12-21T20:10:00',
          durationMinutes: 1365,
          stops: 1,
          price: { currency: 'VND', amount: 29500000 },
        },
        {
          id: 'flt-sq-1',
          airlineCode: 'SQ',
          airlineName: 'Singapore Airlines',
          flightNumber: 'SQ-0345',
          origin: 'ZRH',
          destination: 'DAD',
          departureTime: '2026-12-20T10:15:00',
          arrivalTime: '2026-12-21T10:55:00',
          durationMinutes: 1120,
          stops: 1,
          price: { currency: 'VND', amount: 42724530 },
        },
      ],
      isLoadingFlights: false,
      flightError: null,
      fetchFlightDiscovery: jest.fn().mockResolvedValue({ trendingDeals: [], popularDirectRoutes: [] }),
    });
  });

  test('RED-TD123-FE-01: FlightSearchScreen displays ALL 4 international ZRH -> DAD flights including 25M-42M VND carriers instead of silently filtering them out at 10M VND', () => {
    const view = render(<FlightSearchScreen />);

    expect(view.getByText('4 results')).toBeTruthy();
    expect(view.getByText('Duffel Airways')).toBeTruthy();
    expect(view.getByText('Lufthansa')).toBeTruthy();
    expect(view.getByText('Emirates')).toBeTruthy();
    expect(view.getByText('Singapore Airlines')).toBeTruthy();

    view.unmount();
  });
});
