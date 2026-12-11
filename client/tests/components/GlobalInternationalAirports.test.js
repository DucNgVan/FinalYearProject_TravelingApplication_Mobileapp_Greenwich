import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import FlightSearchScreen from '../../src/screens/booking/FlightSearchScreen';
import {
  POPULAR_AIRPORTS,
  AIRPORT_REGIONS,
  searchAirports,
  resolveAirportCode,
  getCityNameByIata,
} from '../../src/utils/airport.util';
import { useThemeStore } from '../../src/stores/theme.store';
import apiClient from '../../src/api/client';

jest.mock('../../src/api/client', () => ({
  __esModule: true,
  default: {
    get: jest.fn(),
    post: jest.fn(),
  },
}));

describe('TDD RED (TD-122): Global International Airports Directory & FlightSearchScreen Worldwide Dropdown', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useThemeStore.getState().setThemeMode('light');
    apiClient.get.mockResolvedValue({ airports: [] });
  });

  test('RED-TD122-FE-01: Airport catalog covers >=150 global international airports across all 6 regions and default dropdown is NOT restricted to Vietnam', () => {
    expect(POPULAR_AIRPORTS.length).toBeGreaterThanOrEqual(150);
    expect(Array.isArray(AIRPORT_REGIONS)).toBe(true);
    expect(AIRPORT_REGIONS.length).toBeGreaterThanOrEqual(6);

    // Default empty search MUST include global international hubs (not just 8 Vietnam domestic airports!)
    const defaultList = searchAirports('');
    const nonVietnamDefaults = defaultList.filter((a) => a.country !== 'Vietnam');
    expect(nonVietnamDefaults.length).toBeGreaterThanOrEqual(5);

    // Worldwide city & Vietnamese alias resolution across all continents
    expect(resolveAirportCode('Dubai')).toBe('DXB');
    expect(resolveAirportCode('Frankfurt')).toBe('FRA');
    expect(resolveAirportCode('Zurich')).toBe('ZRH');
    expect(resolveAirportCode('Los Angeles')).toBe('LAX');
    expect(resolveAirportCode('Rome')).toBe('FCO');
    expect(resolveAirportCode('Toronto')).toBe('YYZ');
    expect(resolveAirportCode('Istanbul')).toBe('IST');
    expect(resolveAirportCode('Auckland')).toBe('AKL');
    expect(resolveAirportCode('Sao Paulo')).toBe('GRU');
    expect(resolveAirportCode('Thụy Sĩ')).toBe('ZRH');

    expect(getCityNameByIata('DXB')).toBe('Dubai');
    expect(getCityNameByIata('FRA')).toBe('Frankfurt');
    expect(getCityNameByIata('LAX')).toBe('Los Angeles');
  });

  test('RED-TD122-FE-02: FlightSearchScreen airport dropdown exposes region filters (Europe/Americas/Asia/etc.), live worldwide API lookup, and international airport selection', async () => {
    apiClient.get.mockResolvedValue({
      airports: [
        {
          code: 'KEF',
          city: 'Reykjavik',
          country: 'Iceland',
          name: 'Keflavik International Airport',
          region: 'EUROPE',
        },
      ],
    });

    const view = render(<FlightSearchScreen />);

    // Expand search panel if collapsed
    const editBtn = view.queryByText('Edit');
    if (editBtn) {
      fireEvent.press(editBtn);
    }

    const destInput = view.getByTestId('input-flight-destination');
    fireEvent(destInput, 'focus');

    // Region filter pills inside dropdown
    expect(view.getByTestId('airport-region-ALL')).toBeTruthy();
    expect(view.getByTestId('airport-region-EUROPE')).toBeTruthy();
    expect(view.getByTestId('airport-region-AMERICAS')).toBeTruthy();
    expect(view.getByTestId('airport-region-ASIA')).toBeTruthy();

    // Filter Europe -> shows LHR / CDG / FRA
    fireEvent.press(view.getByTestId('airport-region-EUROPE'));
    expect(view.getByTestId('airport-option-destination-LHR')).toBeTruthy();
    expect(view.getByTestId('airport-option-destination-FRA')).toBeTruthy();

    // Typing an uncommon global airport triggers live backend /flights/airports lookup and displays KEF
    fireEvent.press(view.getByTestId('airport-region-ALL'));
    fireEvent.changeText(destInput, 'Reykjavik');

    await waitFor(() => {
      expect(apiClient.get).toHaveBeenCalledWith(
        '/flights/airports',
        expect.objectContaining({ params: expect.objectContaining({ q: 'Reykjavik' }) })
      );
      expect(view.getByTestId('airport-option-destination-KEF')).toBeTruthy();
    });

    view.unmount();
  });
});
