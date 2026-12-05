import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import SandboxBookingModal from '../../src/components/booking/SandboxBookingModal';
import HotelBookingModal from '../../src/components/booking/HotelBookingModal';
import { usePaymentStore } from '../../src/stores/payment.store';
import { useBookingStore } from '../../src/stores/booking.store';
import { useAuthStore } from '../../src/stores/auth.store';
import { useThemeStore } from '../../src/stores/theme.store';

describe('TDD RED: Real Payment Card Enforcement for Flights & Hotel Booking Payment Flow', () => {
  const sampleFlight = {
    id: 'flt-vn-101',
    airlineCode: 'VN',
    airlineName: 'Vietnam Airlines',
    flightNumber: 'VN-0101',
    origin: 'SGN',
    destination: 'DAD',
    departureTime: '2026-12-10T08:00:00Z',
    arrivalTime: '2026-12-10T09:20:00Z',
    durationMinutes: 80,
    stops: 0,
    price: { amount: 1500000, currency: 'VND' },
  };

  const sampleHotel = {
    id: 'htl-danang-1',
    name: 'Novotel Danang Premier Han River',
    city: 'Da Nang',
    address: '36 Bach Dang, Da Nang',
    starRating: 5,
    reviewScore: 9.2,
    pricePerNight: 2100000,
    currency: 'VND',
  };

  beforeEach(() => {
    useThemeStore.getState().setThemeMode('light');
    useAuthStore.setState({
      user: {
        id: 'usr-real-1',
        fullName: 'Lê Minh Anh',
        email: 'minhanh@nomadix.vn',
        phoneNumber: '0912345678',
        dateOfBirth: '1998-06-15',
      },
      isAuthenticated: true,
      isGuest: false,
    });
    usePaymentStore.setState({
      cards: [],
      selectedCardId: null,
    });
    useBookingStore.setState({
      bookedTickets: [],
      bookedHotels: [],
    });
  });

  test('RED-PAY-REAL-01: Flight Pay step shows no fake Visa 4242 when cards list is empty and blocks payment until a card is added', () => {
    const onSuccess = jest.fn();
    const { getByTestId, queryByText } = render(
      <SandboxBookingModal
        visible={true}
        flight={sampleFlight}
        initialStep="pay"
        onClose={jest.fn()}
        onBookingSuccess={onSuccess}
      />
    );

    // Must NOT display fake hardcoded Visa 4242 card
    expect(queryByText(/Visa •••• 4242/i)).toBeNull();
    expect(queryByText(/Expires 08\/29/i)).toBeNull();

    // Must show empty-card state & Add Card button
    expect(getByTestId('checkout-no-card-state')).toBeTruthy();
    expect(getByTestId('btn-checkout-add-card')).toBeTruthy();

    // Pressing confirm without a card must NOT complete booking
    fireEvent.press(getByTestId('btn-confirm-booking'));
    expect(onSuccess).not.toHaveBeenCalled();
    expect(useBookingStore.getState().bookedTickets.length).toBe(0);
  });

  test('RED-PAY-REAL-02: Flight Pay step uses saved real card and invokes processCheckoutPayment with real cardLast4', async () => {
    const processSpy = jest.fn().mockResolvedValue({
      transactionReference: 'NX-PAY-FLT-01',
      status: 'SUCCESS',
      cardLast4: '8899',
    });
    usePaymentStore.getState().addCard({
      cardNumber: '4532 1111 2222 8899',
      cardHolder: 'LE MINH ANH',
      expiryDate: '11/29',
      cvv: '321',
      isDefault: true,
    });
    usePaymentStore.setState({ processCheckoutPayment: processSpy });

    const onSuccess = jest.fn();
    const { getByTestId, getByText } = render(
      <SandboxBookingModal
        visible={true}
        flight={sampleFlight}
        initialStep="pay"
        onClose={jest.fn()}
        onBookingSuccess={onSuccess}
      />
    );

    expect(getByText(/8899/)).toBeTruthy();

    fireEvent.press(getByTestId('btn-confirm-booking'));

    await waitFor(() => {
      expect(processSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          bookingType: 'FLIGHT',
          cardLast4: '8899',
        })
      );
      expect(onSuccess).toHaveBeenCalledTimes(1);
    });
  });

  test('RED-HOTEL-PAY-01: HotelBookingModal displays payment section, blocks checkout when no card is saved, and allows adding a card', () => {
    const onConfirm = jest.fn();
    const { getByTestId, queryByText } = render(
      <HotelBookingModal
        visible={true}
        hotel={sampleHotel}
        checkIn="2026-12-10"
        checkOut="2026-12-12"
        guests={2}
        rooms={1}
        onClose={jest.fn()}
        onConfirm={onConfirm}
      />
    );

    expect(getByTestId('hotel-payment-method-card')).toBeTruthy();
    expect(getByTestId('hotel-no-card-state')).toBeTruthy();
    expect(getByTestId('btn-hotel-add-card')).toBeTruthy();
    expect(queryByText(/Visa •••• 4242/i)).toBeNull();

    // Attempting to confirm without a saved card must be blocked
    fireEvent.press(getByTestId('confirm-hotel-booking-btn'));
    expect(onConfirm).not.toHaveBeenCalled();
  });

  test('RED-HOTEL-PAY-02: HotelBookingModal processes payment via usePaymentStore with real saved card before confirming booking', async () => {
    const processSpy = jest.fn().mockResolvedValue({
      transactionReference: 'NX-PAY-HTL-01',
      status: 'SUCCESS',
      cardLast4: '7788',
    });
    usePaymentStore.getState().addCard({
      cardNumber: '5412 3333 4444 7788',
      cardHolder: 'LE MINH ANH',
      expiryDate: '09/28',
      cvv: '456',
      isDefault: true,
    });
    usePaymentStore.setState({ processCheckoutPayment: processSpy });

    const onConfirm = jest.fn();
    const { getByTestId, getByText } = render(
      <HotelBookingModal
        visible={true}
        hotel={sampleHotel}
        checkIn="2026-12-10"
        checkOut="2026-12-12"
        guests={2}
        rooms={1}
        onClose={jest.fn()}
        onConfirm={onConfirm}
      />
    );

    expect(getByText(/7788/)).toBeTruthy();

    fireEvent.press(getByTestId('confirm-hotel-booking-btn'));

    await waitFor(() => {
      expect(processSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          bookingType: 'HOTEL',
          amount: 4200000,
          cardLast4: '7788',
        })
      );
      expect(onConfirm).toHaveBeenCalledWith(
        expect.objectContaining({
          hotelId: 'htl-danang-1',
          paymentReceipt: expect.objectContaining({
            transactionReference: 'NX-PAY-HTL-01',
          }),
        })
      );
    });
  });
});
