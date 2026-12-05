import React from 'react';
import { StyleSheet } from 'react-native';
import { render } from '@testing-library/react-native';
import MyTicketsModal from '../../src/screens/account/MyTicketsModal';
import BoardingPassModal from '../../src/components/booking/BoardingPassModal';
import { useBookingStore } from '../../src/stores/booking.store';
import { useThemeStore } from '../../src/stores/theme.store';

describe('TDD RED: MyTicketsModal Unified Boarding Pass Ticket Format & Accurate City/Time Display', () => {
  const sgnToDadTicket = {
    id: 'tkt-vj-0624',
    pnr: 'VJ-0KGMYC',
    ticketNumber: '738-9911223344',
    airlineCode: 'VJ',
    airlineName: 'VietJet Air',
    flightNumber: 'VJ-0624',
    origin: 'SGN',
    destination: 'DAD',
    departureTime: '2026-12-10T09:15:00Z',
    arrivalTime: '2026-12-10T10:35:00Z',
    durationMinutes: 80,
    stops: 0,
    aircraft: 'Airbus A321',
    cabinClass: 'ECONOMY',
    seat: { code: '14A', type: 'Standard' },
    totalPrice: 1188810,
    currency: 'VND',
    passenger: {
      fullName: 'Nguyễn Văn Đức',
      email: 'ducnva.wk@gmail.com',
    },
    status: 'CONFIRMED',
  };

  beforeEach(() => {
    useThemeStore.getState().setThemeMode('light');
    useBookingStore.setState({
      bookedTickets: [sgnToDadTicket],
    });
  });

  test('RED-TKT-FMT-01: MyTicketsModal renders the unified Perforated Boarding Pass ticket card matching FlightCard design', () => {
    const { getByTestId } = render(
      <MyTicketsModal visible={true} onClose={jest.fn()} />
    );

    expect(getByTestId('ticket-stack-wrapper')).toBeTruthy();
    expect(getByTestId('ticket-stack-front-card')).toBeTruthy();
    expect(getByTestId('flight-ticket-main')).toBeTruthy();
    expect(getByTestId('ticket-perforation-line')).toBeTruthy();
    expect(getByTestId('flight-ticket-stub')).toBeTruthy();
  });

  test('RED-TKT-FMT-02: MyTicketsModal displays accurate Da Nang destination city (never Ha Noi) and real flight time/duration for SGN -> DAD', () => {
    const { getByText, queryByText } = render(
      <MyTicketsModal visible={true} onClose={jest.fn()} />
    );

    expect(getByText('SGN')).toBeTruthy();
    expect(getByText('DAD')).toBeTruthy();
    expect(getByText(/Da Nang|Đà Nẵng/i)).toBeTruthy();
    expect(queryByText(/^Ha Noi$|^Hanoi$/i)).toBeNull();
    expect(getByText(/09:15/)).toBeTruthy();
    expect(getByText(/1h 20m/)).toBeTruthy();
  });

  test('RED-TKT-FMT-03: BoardingPassModal displays accurate Da Nang destination city and Nomadix #0E1B2C dark header theme', () => {
    const { getByText, queryByText, getByTestId } = render(
      <BoardingPassModal
        visible={true}
        ticket={sgnToDadTicket}
        onClose={jest.fn()}
      />
    );

    expect(getByText(/Da Nang|Đà Nẵng/i)).toBeTruthy();
    expect(queryByText(/^Hanoi$|^Ha Noi$/i)).toBeNull();

    const header = getByTestId('boarding-pass-header');
    const headerStyle = StyleSheet.flatten(header.props.style);
    expect(headerStyle.backgroundColor).toBe('#0E1B2C');
  });
});
