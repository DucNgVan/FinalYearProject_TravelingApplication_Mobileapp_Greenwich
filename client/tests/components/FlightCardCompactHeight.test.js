import React from 'react';
import { StyleSheet } from 'react-native';
import { render, act } from '@testing-library/react-native';
import FlightCard from '../../src/components/booking/FlightCard';
import HotelCard from '../../src/components/booking/HotelCard';
import MyTicketsModal from '../../src/screens/account/MyTicketsModal';
import { useThemeStore } from '../../src/stores/theme.store';
import { useBookingStore } from '../../src/stores/booking.store';
import { useAuthStore } from '../../src/stores/auth.store';

describe('TDD RED (TD-156): Responsive Flexible Proportions for FlightCard, MyTicketsModal & HotelCard', () => {
  const sampleFlight = {
    id: 'flt-vj-1513',
    airline: 'VietJet Air',
    airlineCode: 'VJ',
    flightNumber: 'VJ-1513',
    aircraft: 'Airbus A321',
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
    availableSeats: 30,
    baggageSummary: '1 kiện ký gửi (20kg) • 1 kiện xách tay (7kg)',
  };

  const connectingFlight = {
    ...sampleFlight,
    id: 'flt-vn-0216',
    airlineName: 'Vietnam Airlines',
    aircraft: 'Boeing 787',
    flightNumber: 'VN-0216',
    origin: 'SGN',
    originCity: 'Ho Chi Minh City',
    destination: 'DAD',
    destinationCity: 'Da Nang',
    durationMinutes: 280,
    stops: 1,
    price: { amount: 5613300, currency: 'VND' },
  };

  beforeEach(() => {
    useThemeStore.getState().setThemeMode('light');
  });

  test('RED-CARD-HEIGHT-01: perforationWrapper must be absolutely positioned to prevent Yoga height stretch', () => {
    const { getByTestId } = render(<FlightCard flight={sampleFlight} />);

    const perforationLine = getByTestId('ticket-perforation-line');
    const flatWrapperStyle = StyleSheet.flatten(perforationLine.props.style);

    expect(flatWrapperStyle.position).toBe('absolute');
    expect(flatWrapperStyle.top).toBe(0);
    expect(flatWrapperStyle.bottom).toBe(0);
  });

  test('RED-CARD-NOTCH-02: perforation notches use theme background color (#F8FAFC in light, #121316 in dark)', () => {
    useThemeStore.getState().setThemeMode('light');
    const { getByTestId, rerender } = render(<FlightCard flight={sampleFlight} />);

    const perforationLine = getByTestId('ticket-perforation-line');
    const notchTop = perforationLine.props.children[0];
    const flatNotchStyle = StyleSheet.flatten(notchTop.props.style);
    expect(flatNotchStyle.backgroundColor).toBe('#F8FAFC');

    act(() => {
      useThemeStore.getState().setThemeMode('dark');
    });
    rerender(<FlightCard flight={sampleFlight} />);

    const darkPerforationLine = getByTestId('ticket-perforation-line');
    const darkNotchTop = darkPerforationLine.props.children[0];
    const darkNotchStyle = StyleSheet.flatten(darkNotchTop.props.style);
    expect(darkNotchStyle.backgroundColor).toBe('#121316');
  });

  test('RED-RESP-FLT-01: FlightCard removes rigid maxHeight clipping, aligns marginHorizontal=0, and uses flexible 28% stub/perforation proportions', () => {
    const { getByTestId, getByText } = render(
      <FlightCard flight={connectingFlight} testID="test-flight-card" />
    );

    const card = getByTestId('test-flight-card');
    const flatCardStyle = StyleSheet.flatten(card.props.style);

    // Must align flush with search container and NEVER clip 1-stop baggage transfer text via maxHeight
    expect(flatCardStyle.marginHorizontal).toBe(0);
    expect(flatCardStyle.maxHeight).toBeUndefined();
    expect(getByText('Automatic baggage transfer')).toBeTruthy();

    // Right stub & header date use flexible percentage width ('28%') instead of rigid 108px
    const stubStyle = StyleSheet.flatten(getByTestId('flight-ticket-stub').props.style);
    const headerDateStyle = StyleSheet.flatten(getByTestId('ticket-header-date').props.style);
    const perfStyle = StyleSheet.flatten(getByTestId('ticket-perforation-line').props.style);

    expect(stubStyle.width).toBe('28%');
    expect(headerDateStyle.width).toBe('28%');
    expect(perfStyle.right).toBe('28%');

    // Origin city text must not be artificially capped at maxWidth: 80
    const originCityStyle = StyleSheet.flatten(getByText('Ho Chi Minh City').props.style);
    expect(originCityStyle.maxWidth).toBeUndefined();
  });

  test('RED-RESP-TKT-01: MyTicketsModal uses flexible 28% stub/perforation and HotelCard header/footer flex cleanly on narrow screens', () => {
    useAuthStore.setState({ user: { id: 'u-tkt-1', fullName: 'Duc Nguyen' } });
    useBookingStore.setState({
      bookedTickets: [
        {
          id: 'tkt-resp-1',
          pnr: 'NX-9922',
          airlineName: 'Vietnam Airlines',
          flightNumber: 'VN-0216',
          origin: 'SGN',
          originCity: 'Ho Chi Minh City',
          destination: 'DAD',
          destinationCity: 'Da Nang',
          departureTime: '2026-12-30T16:00:00Z',
          arrivalTime: '2026-12-30T20:40:00Z',
          durationMinutes: 280,
          totalPrice: 5613300,
          currency: 'VND',
          status: 'CONFIRMED',
        },
      ],
    });

    const { getByTestId } = render(<MyTicketsModal visible={true} onClose={jest.fn()} />);
    const ticketStubStyle = StyleSheet.flatten(getByTestId('flight-ticket-stub').props.style);
    const ticketPerfStyle = StyleSheet.flatten(getByTestId('ticket-perforation-line').props.style);

    expect(ticketStubStyle.width).toBe('28%');
    expect(ticketPerfStyle.right).toBe('28%');

    const { getByTestId: getHotelById, getByText: getHotelText } = render(
      <HotelCard
        testID="hotel-resp-card"
        hotel={{
          id: 'h-resp-1',
          name: 'InterContinental Danang Sun Peninsula Resort',
          address: 'Bai Bac, Son Tra Peninsula, Da Nang',
          type: 'BEACHFRONT LUXURY RESORT',
          starRating: 5,
          reviewScore: 9.6,
          pricePerNight: 8500000,
          stayNights: 3,
          totalPrice: 25500000,
        }}
      />
    );

    const headerStrip = getHotelById('hotel-top-header-strip');
    const headerTypeStyle = StyleSheet.flatten(headerStrip.props.children[0].props.style);
    expect(headerTypeStyle.flex).toBe(1);
    expect(getHotelText(/25,500,000/)).toBeTruthy();
  });
});
