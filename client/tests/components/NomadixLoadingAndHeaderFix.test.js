import React from 'react';
import { StyleSheet } from 'react-native';
import { render } from '@testing-library/react-native';
import LoginScreen from '../../src/screens/auth/LoginScreen';
import SandboxBookingModal from '../../src/components/booking/SandboxBookingModal';
import { useAuthStore } from '../../src/stores/auth.store';
import { useThemeStore } from '../../src/stores/theme.store';

describe('TDD: Unified Loading Screen Cleanup & SandboxBookingModal Header Harmonization', () => {
  const sampleFlight = {
    id: 'flt-vj-1513',
    airline: 'VietJet Air',
    airlineCode: 'VJ',
    flightNumber: 'VJ-1513',
    origin: 'HAN',
    originCity: 'Hà Nội',
    destination: 'DAD',
    destinationCity: 'Đà Nẵng',
    departureTime: '2026-11-14T22:25:00Z',
    arrivalTime: '2026-11-14T23:45:00Z',
    durationMinutes: 80,
    stops: 0,
    price: { amount: 1168290, currency: 'VND' },
    cabinClass: 'ECONOMY',
  };

  beforeEach(() => {
    useThemeStore.getState().setThemeMode('light');
    useAuthStore.setState({
      isLoading: false,
      isAuthenticated: false,
      isGuest: false,
      user: null,
    });
  });

  test('RED-LOGIN-CLEAN-01: LoginScreen renders cleanly on loading state with zero duplicate legacy modal loaders', () => {
    useAuthStore.setState({ isLoading: true });

    const { queryByTestId } = render(<LoginScreen navigation={{ navigate: jest.fn() }} />);

    expect(queryByTestId('nomadix-loading-modal')).toBeNull();
    expect(queryByTestId('airplane-loading-animation')).toBeNull();
  });

  test('RED-HEADER-HARMONIZE-03: SandboxBookingModal header background matches screen background and back/close buttons are 14px rounded rectangles', () => {
    const { getByTestId } = render(
      <SandboxBookingModal
        visible={true}
        flight={sampleFlight}
        initialStep="fare"
        onClose={jest.fn()}
      />
    );

    const header = getByTestId('booking-modal-header');
    const flatHeaderStyle = StyleSheet.flatten(header.props.style);
    expect(flatHeaderStyle.backgroundColor).toBe('#F8FAFC');
    expect(flatHeaderStyle.borderBottomLeftRadius).toBeUndefined();

    const backBtn = getByTestId('btn-booking-prev');
    const flatBackBtnStyle = StyleSheet.flatten(backBtn.props.style);
    expect(flatBackBtnStyle.borderRadius).toBe(14);
    expect(flatBackBtnStyle.borderWidth).toBe(1);

    const closeBtn = getByTestId('btn-booking-close');
    const flatCloseBtnStyle = StyleSheet.flatten(closeBtn.props.style);
    expect(flatCloseBtnStyle.borderRadius).toBe(14);
    expect(flatCloseBtnStyle.borderWidth).toBe(1);
  });
});
