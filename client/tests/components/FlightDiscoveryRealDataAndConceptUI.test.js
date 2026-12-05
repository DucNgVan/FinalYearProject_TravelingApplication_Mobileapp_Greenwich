import React from 'react';
import { StyleSheet } from 'react-native';
import { render, fireEvent, waitFor, act } from '@testing-library/react-native';
import FlightSearchScreen from '../../src/screens/booking/FlightSearchScreen';
import { useBookingStore } from '../../src/stores/booking.store';
import { useThemeStore } from '../../src/stores/theme.store';
import apiClient from '../../src/api/client';

jest.mock('../../src/api/client', () => ({
  __esModule: true,
  default: {
    get: jest.fn(),
    post: jest.fn(),
  },
}));

describe('TDD RED Phase: Flight Discovery Real API Data & Boarding-Pass Monochrome Concept UI', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    act(() => {
      useThemeStore.getState().setThemeMode('light');
    });
    useBookingStore.setState({
      flights: [],
      isLoadingFlights: false,
      flightError: null,
    });
  });

  test('RED-FLT-DISC-FE-01: Eliminates hardcoded mock prices (₫690,000 / ₫1,250,000), fetches live /flights/discovery data on mount, and searches tapped route', async () => {
    apiClient.get.mockImplementation((url) => {
      if (url === '/flights/discovery') {
        return Promise.resolve({
          trendingDeals: [
            {
              id: 'SGN-DAD',
              origin: 'SGN',
              destination: 'DAD',
              city: 'Da Nang',
              airlineCode: 'VN',
              airlineName: 'Vietnam Airlines',
              airlineLogo: 'https://images.kiwi.com/airlines/64x64/VN.png',
              flightNumber: 'VN-124',
              durationMinutes: 80,
              stops: 0,
              departureDate: '2026-12-16',
              price: { amount: 1420000, currency: 'VND' },
              badgeLabel: 'SAVE 18%',
            },
          ],
          popularDirectRoutes: [
            {
              id: 'direct-SGN-DAD',
              origin: 'SGN',
              destination: 'DAD',
              city: 'Da Nang',
              airlineCode: 'VN',
              airlineName: 'Vietnam Airlines',
              durationMinutes: 80,
              stops: 0,
              offersCount: 5,
              departureDate: '2026-12-16',
              price: { amount: 1420000, currency: 'VND' },
            },
          ],
        });
      }
      if (url === '/flights/search') {
        return Promise.resolve({ flights: [] });
      }
      return Promise.resolve({});
    });

    const { queryByText, getByTestId, getAllByText } = render(<FlightSearchScreen />);

    // Hardcoded fake strings must never be rendered
    expect(queryByText('₫690,000')).toBeNull();
    expect(queryByText('₫1,250,000')).toBeNull();
    expect(queryByText('₫3,420,000')).toBeNull();

    await waitFor(() => {
      expect(apiClient.get).toHaveBeenCalledWith('/flights/discovery');
      expect(getByTestId('trending-deal-card-SGN-DAD')).toBeTruthy();
      expect(getAllByText(/1,420,000/).length).toBeGreaterThanOrEqual(1);
      expect(getAllByText(/Vietnam Airlines/i).length).toBeGreaterThanOrEqual(1);
    });

    // Tapping live deal triggers real flight search with exact route & departureDate
    await act(async () => {
      fireEvent.press(getByTestId('trending-deal-card-SGN-DAD'));
    });

    expect(apiClient.get).toHaveBeenCalledWith(
      '/flights/search',
      expect.objectContaining({
        params: expect.objectContaining({
          origin: 'SGN',
          destination: 'DAD',
          departureDate: '2026-12-16',
        }),
      })
    );
  });

  test('RED-FLT-DISC-FE-02: Enforces strict Boarding-Pass #0E1B2C Monochrome concept and removes all cartoon emojis & rainbow tags', async () => {
    apiClient.get.mockResolvedValue({
      trendingDeals: [
        {
          id: 'SGN-BKK',
          origin: 'SGN',
          destination: 'BKK',
          city: 'Bangkok',
          airlineCode: 'VJ',
          airlineName: 'VietJet Air',
          flightNumber: 'VJ-801',
          durationMinutes: 95,
          stops: 0,
          departureDate: '2026-12-16',
          price: { amount: 1890000, currency: 'VND' },
          badgeLabel: 'LOWEST NDC',
        },
      ],
      popularDirectRoutes: [
        {
          id: 'direct-HAN-DAD',
          origin: 'HAN',
          destination: 'DAD',
          city: 'Da Nang',
          airlineCode: 'VN',
          airlineName: 'Vietnam Airlines',
          durationMinutes: 85,
          stops: 0,
          offersCount: 4,
          departureDate: '2026-12-16',
          price: { amount: 1350000, currency: 'VND' },
        },
      ],
    });

    const { queryByText, getByTestId } = render(<FlightSearchScreen />);

    await waitFor(() => {
      expect(getByTestId('trending-deal-header-SGN-BKK')).toBeTruthy();
    });

    // Zero cartoon emojis allowed in Trending & Popular sections
    expect(queryByText(/🔥/)).toBeNull();
    expect(queryByText(/🏖️/)).toBeNull();
    expect(queryByText(/🛕/)).toBeNull();
    expect(queryByText(/🏝️/)).toBeNull();
    expect(queryByText(/⚡/)).toBeNull();

    // Boarding-pass dark header strip uses #0E1B2C in Light Mode
    const headerStrip = getByTestId('trending-deal-header-SGN-BKK');
    expect(StyleSheet.flatten(headerStrip.props.style).backgroundColor).toBe('#0E1B2C');

    // Perforated boarding pass divider exists on deal card
    expect(getByTestId('trending-deal-perforation-SGN-BKK')).toBeTruthy();

    // Popular Direct Route badge uses crisp #0E1B2C monochrome pill (not pastel green)
    const directBadge = getByTestId('direct-route-badge-HAN-DAD');
    expect(StyleSheet.flatten(directBadge.props.style).backgroundColor).toBe('#0E1B2C');
  });
});
