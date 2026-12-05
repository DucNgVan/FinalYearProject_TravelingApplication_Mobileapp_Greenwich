import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import HotelBookingModal from '../../src/components/booking/HotelBookingModal';
import { useBookingStore } from '../../src/stores/booking.store';
import { usePaymentStore } from '../../src/stores/payment.store';
import { useAuthStore } from '../../src/stores/auth.store';
import { useThemeStore } from '../../src/stores/theme.store';

describe('TDD RED: Hotel Details Multi-Photo Gallery & Booking Confirmation Step', () => {
  const sampleHotel = {
    id: 'htl-danang-lux',
    name: 'InterContinental Danang Sun Peninsula Resort',
    city: 'Da Nang',
    address: 'Bai Bac, Son Tra Peninsula, Da Nang',
    starRating: 5,
    reviewScore: 9.6,
    pricePerNight: 4500000,
    currency: 'VND',
    thumbnailUrl: 'https://images.unsplash.com/photo-1566073771259-6a8506099945?w=800',
  };

  beforeEach(() => {
    useThemeStore.getState().setThemeMode('light');
    useAuthStore.setState({
      user: {
        id: 'u1',
        fullName: 'Nguyễn Văn Đức',
        email: 'ducnva.wk@gmail.com',
        phoneNumber: '0912345678',
      },
      isAuthenticated: true,
    });
    usePaymentStore.setState({
      cards: [],
      selectedCardId: null,
      processCheckoutPayment: jest.fn().mockResolvedValue({
        transactionReference: 'NX-PAY-HTL-999',
        status: 'SUCCESS',
        cardLast4: '8899',
      }),
    });
    usePaymentStore.getState().addCard({
      cardNumber: '4532 1111 2222 8899',
      cardHolder: 'NGUYEN VAN DUC',
      expiryDate: '12/29',
      cvv: '321',
      isDefault: true,
    });
    useBookingStore.setState({
      fetchHotelDetails: jest.fn().mockResolvedValue({
        id: 'htl-danang-lux',
        description: 'Oceanfront luxury resort nestled in Son Tra Peninsula.',
        images: [
          'https://images.unsplash.com/photo-1566073771259-6a8506099945?w=800',
          'https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?w=800',
          'https://images.unsplash.com/photo-1540541338287-41700207dee6?w=800',
          'https://images.unsplash.com/photo-1590490360182-c33d57733427?w=800',
          'https://images.unsplash.com/photo-1571896349842-33c89424de2d?w=800',
        ],
        policies: { checkinStart: '14:00', checkout: '12:00' },
      }),
    });
  });

  test('RED-HTL-GAL-FE-01: HotelBookingModal fetches details from API, renders multi-photo gallery, and switches hero image on thumbnail press', async () => {
    const { getByTestId, getByText } = render(
      <HotelBookingModal
        visible={true}
        hotel={sampleHotel}
        checkIn="2026-12-10"
        checkOut="2026-12-12"
        guests={2}
        rooms={1}
        onClose={jest.fn()}
        onConfirm={jest.fn()}
      />
    );

    await waitFor(() => {
      expect(getByTestId('hotel-photo-gallery')).toBeTruthy();
      expect(getByTestId('hotel-gallery-thumb-1')).toBeTruthy();
      expect(getByTestId('hotel-gallery-thumb-4')).toBeTruthy();
    });

    // Tapping thumbnail 2 updates counter to "3 / 5" and switches main hero photo
    fireEvent.press(getByTestId('hotel-gallery-thumb-2'));
    expect(getByTestId('hotel-gallery-counter').props.children.join('')).toContain('3 / 5');
    expect(getByText(/Oceanfront luxury resort/i)).toBeTruthy();
  });

  test('RED-HTL-CONFIRM-FE-01: After paying for hotel, HotelBookingModal shows confirmation screen with voucher & Done button', async () => {
    const onClose = jest.fn();
    const onConfirm = jest.fn();
    const { getByTestId, getByText, findByTestId } = render(
      <HotelBookingModal
        visible={true}
        hotel={sampleHotel}
        checkIn="2026-12-10"
        checkOut="2026-12-12"
        guests={2}
        rooms={1}
        onClose={onClose}
        onConfirm={onConfirm}
      />
    );

    fireEvent.press(getByTestId('confirm-hotel-booking-btn'));

    const confirmedScreen = await findByTestId('hotel-booking-confirmed-screen');
    expect(confirmedScreen).toBeTruthy();
    expect(getByText(/Hotel Booking Confirmed/i)).toBeTruthy();
    expect(getByText(/^HTL-/)).toBeTruthy();
    expect(getByText(/NX-PAY-HTL-999/)).toBeTruthy();

    fireEvent.press(getByTestId('btn-hotel-confirmed-done'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
