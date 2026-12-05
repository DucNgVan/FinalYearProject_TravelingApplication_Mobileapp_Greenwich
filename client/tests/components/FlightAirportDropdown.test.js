import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import FlightSearchScreen from '../../src/screens/booking/FlightSearchScreen';
import { useThemeStore } from '../../src/stores/theme.store';
import { useBookingStore } from '../../src/stores/booking.store';

describe('TDD RED: Flight Search City/Airport Autocomplete Dropdown', () => {
  beforeEach(() => {
    useThemeStore.getState().setThemeMode('light');
    useBookingStore.setState({
      flights: [],
      isLoadingFlights: false,
      flightError: null,
      trendingDeals: [],
      popularDirectRoutes: [],
    });
  });

  test('RED-AIRPORT-DD-01: Typing a city or airport name in From (Origin) shows matching dropdown options and selects IATA code', () => {
    const { getByText, getByTestId, queryByTestId } = render(<FlightSearchScreen />);

    // Expand search form
    fireEvent.press(getByText('Edit'));

    const originInput = getByTestId('input-flight-origin');
    fireEvent(originInput, 'focus');
    fireEvent.changeText(originInput, 'Noi Bai');

    // Dropdown must appear with HAN - Noi Bai International Airport
    expect(getByTestId('airport-dropdown-origin')).toBeTruthy();
    const hanOption = getByTestId('airport-option-origin-HAN');
    expect(hanOption).toBeTruthy();

    fireEvent.press(hanOption);

    // Dropdown closes and origin resolves to HAN
    expect(queryByTestId('airport-dropdown-origin')).toBeNull();
    expect(originInput.props.value).toMatch(/HAN/);
  });

  test('RED-AIRPORT-DD-02: Typing an international or domestic city name in To (Destination) shows dropdown options including Tokyo/Da Nang', () => {
    const { getByText, getByTestId } = render(<FlightSearchScreen />);

    fireEvent.press(getByText('Edit'));

    const destInput = getByTestId('input-flight-destination');
    fireEvent(destInput, 'focus');
    fireEvent.changeText(destInput, 'Tokyo');

    expect(getByTestId('airport-dropdown-destination')).toBeTruthy();
    const nrtOption = getByTestId('airport-option-destination-NRT');
    expect(nrtOption).toBeTruthy();

    fireEvent.press(nrtOption);
    expect(destInput.props.value).toMatch(/NRT/);
  });
});
