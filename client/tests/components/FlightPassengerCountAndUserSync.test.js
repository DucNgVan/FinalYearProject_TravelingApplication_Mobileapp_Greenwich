import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import SandboxBookingModal from '../../src/components/booking/SandboxBookingModal';
import HotelBookingModal from '../../src/components/booking/HotelBookingModal';
import FlightSearchScreen from '../../src/screens/booking/FlightSearchScreen';
import { useAuthStore } from '../../src/stores/auth.store';
import { useThemeStore } from '../../src/stores/theme.store';

describe('TDD RED: Flight Traveller Count Enforcement & Auto User Profile Sync', () => {
  const sampleFlight = {
    id: 'flt-vj-624',
    airlineCode: 'VJ',
    airlineName: 'VietJet Air',
    flightNumber: 'VJ-0624',
    origin: 'SGN',
    destination: 'DAD',
    departureTime: '2026-12-10T07:00:00Z',
    arrivalTime: '2026-12-10T08:20:00Z',
    durationMinutes: 80,
    stops: 0,
    price: { amount: 1200000, currency: 'VND' },
  };

  const sampleHotel = {
    id: 'htl-1',
    name: 'Haian Beach Hotel',
    city: 'Da Nang',
    address: '278 Vo Nguyen Giap, Da Nang',
    pricePerNight: 1500000,
  };

  beforeEach(() => {
    useThemeStore.getState().setThemeMode('light');
    useAuthStore.setState({
      user: {
        id: 'usr-100',
        fullName: 'Phạm Hoàng Nam',
        email: 'nam.pham@nomadix.io',
        phoneNumber: '0977888999',
        dateOfBirth: '1997-03-21',
      },
      isAuthenticated: true,
      isGuest: false,
    });
  });

  test('RED-PAX-COUNT-01: When travellersCount is 1, Passengers step shows exactly 1 passenger and does NOT allow adding a 2nd person', () => {
    const { getByTestId, queryByTestId, queryByText } = render(
      <SandboxBookingModal
        visible={true}
        flight={sampleFlight}
        travellersCount={1}
        initialStep="passengers"
        onClose={jest.fn()}
      />
    );

    expect(getByTestId('passenger-passport-card')).toBeTruthy();
    expect(queryByTestId('passenger-passport-card-1')).toBeNull();
    expect(queryByTestId('btn-add-passenger')).toBeNull();
    expect(queryByText(/Traveller 2/i)).toBeNull();
  });

  test('RED-PAX-COUNT-02: When travellersCount is 2, Passengers step renders 2 passenger slots and multiplies total fare by 2', () => {
    const { getByTestId, getByText } = render(
      <SandboxBookingModal
        visible={true}
        flight={sampleFlight}
        travellersCount={2}
        initialStep="passengers"
        onClose={jest.fn()}
      />
    );

    expect(getByTestId('passenger-passport-card')).toBeTruthy();
    expect(getByTestId('passenger-passport-card-1')).toBeTruthy();
    expect(getByText(/Traveller 2/i)).toBeTruthy();
    // Classic tier (1.0x) * 1,200,000 * 2 travellers = 2,400,000₫
    expect(getByText(/2\.400\.000|2,400,000/)).toBeTruthy();
  });

  test('RED-PAX-STEPPER-03: FlightSearchScreen provides interactive traveller count stepper updating displayed count', () => {
    const { getByTestId, getByText } = render(<FlightSearchScreen />);

    // Open traveller picker or tap stepper
    const trigger = getByTestId('flight-travellers-trigger');
    fireEvent.press(trigger);

    const incBtn = getByTestId('flight-travellers-increment');
    fireEvent.press(incBtn);

    expect(getByText(/2 travellers/i)).toBeTruthy();
  });

  test('RED-USER-SYNC-01: HotelBookingModal & SandboxBookingModal auto-sync logged-in user profile and never show mock Alex Rivers', () => {
    const hotelView = render(
      <HotelBookingModal
        visible={true}
        hotel={sampleHotel}
        onClose={jest.fn()}
        onConfirm={jest.fn()}
      />
    );

    expect(hotelView.queryByDisplayValue('Alex Rivers')).toBeNull();
    expect(hotelView.getByDisplayValue('Phạm Hoàng Nam')).toBeTruthy();
    expect(hotelView.getByDisplayValue('nam.pham@nomadix.io')).toBeTruthy();
    expect(hotelView.getByDisplayValue('0977888999')).toBeTruthy();

    // Now update authUser and re-render SandboxBookingModal
    const flightView = render(
      <SandboxBookingModal
        visible={true}
        flight={sampleFlight}
        travellersCount={1}
        initialStep="passengers"
        onClose={jest.fn()}
      />
    );

    expect(flightView.getByText('Phạm Hoàng Nam')).toBeTruthy();
    expect(flightView.getByText('1997-03-21')).toBeTruthy();
    expect(flightView.getByDisplayValue('nam.pham@nomadix.io')).toBeTruthy();
    expect(flightView.getByDisplayValue('0977888999')).toBeTruthy();
  });
});
