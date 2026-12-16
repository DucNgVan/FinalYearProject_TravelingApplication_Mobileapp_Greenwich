import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import apiClient, { setAuthToken, clearAuthToken } from '../../src/api/client';
import { usePaymentStore } from '../../src/stores/payment.store';
import { useAuthStore } from '../../src/stores/auth.store';
import { useBookingStore } from '../../src/stores/booking.store';
import PaymentReturnPage from '../../src/pages/booking/PaymentReturnPage';

describe('TDD RED (TD-153): Web PCI-DSS Tokenized Cards & Live VNPay Return Relay', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    clearAuthToken();
    useAuthStore.setState({
      user: { id: 'u-web-pay-1', fullName: 'Duc Nguyen', email: 'duc@nomadix.app' },
      accessToken: 'jwt-web-pay',
      isAuthenticated: true,
      isGuest: false,
    });
    usePaymentStore.setState({ cards: [], isProcessing: false });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    clearAuthToken();
  });

  it('RED-CARD-WEB-01: usePaymentStore.fetchCards & syncAddCard talk to /payments/cards without sending CVV and validate Luhn locally', async () => {
    setAuthToken('jwt-web-pay');
    const getSpy = vi.spyOn(apiClient, 'get').mockResolvedValueOnce({
      cards: [
        {
          id: 'web-card-db-1',
          paymentToken: 'tok_nx_web1',
          brand: 'VISA',
          last4: '4242',
          holderName: 'DUC NGUYEN',
          expiryDate: '12/29',
          isDefault: true,
        },
      ],
    });
    const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValueOnce({
      card: {
        id: 'web-card-db-2',
        paymentToken: 'tok_nx_web2',
        brand: 'MASTERCARD',
        last4: '4444',
        holderName: 'DUC NGUYEN',
        expiryDate: '08/30',
        isDefault: false,
      },
    });

    await usePaymentStore.getState().fetchCards();
    expect(getSpy).toHaveBeenCalledWith('/payments/cards');
    expect(usePaymentStore.getState().cards).toHaveLength(1);

    await usePaymentStore.getState().syncAddCard({
      number: '5555 5555 5555 4444',
      holderName: 'Duc Nguyen',
      expiry: '08/30',
    });

    expect(postSpy).toHaveBeenCalledWith(
      '/payments/cards',
      expect.not.objectContaining({ cvv: expect.anything() })
    );
    expect(usePaymentStore.getState().cards).toHaveLength(2);
  });

  it('RED-VNPAY-WEB-01: PaymentReturnPage relays whitelisted mobileReturn deep link and verifies Web VNPay return via POST /payments/vnpay/verify-return', async () => {
    const onMobileRedirect = vi.fn();

    // 1. Mobile relay mode (whitelisted nomadix:// scheme)
    const { unmount } = render(
      <MemoryRouter
        initialEntries={[
          '/payment/return?mobileReturn=nomadix%3A%2F%2Fpayment-return&vnp_TxnRef=NX-PAY-1&vnp_ResponseCode=00&vnp_SecureHash=abc123',
        ]}
      >
        <Routes>
          <Route
            path="/payment/return"
            element={<PaymentReturnPage onMobileRedirect={onMobileRedirect} />}
          />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(onMobileRedirect).toHaveBeenCalledTimes(1);
    });
    expect(onMobileRedirect.mock.calls[0][0]).toMatch(/^nomadix:\/\/payment-return\?/);
    expect(onMobileRedirect.mock.calls[0][0]).toContain('vnp_TxnRef=NX-PAY-1');
    unmount();

    // 2. Web checkout return mode verifies HMAC-SHA512 with backend
    const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValueOnce({
      receipt: {
        transactionReference: 'NX-PAY-WEB-99',
        bookingType: 'FLIGHT',
        amount: 1850000,
        currency: 'VND',
        paymentMethod: 'VNPAY',
        status: 'SUCCESS',
        paidAt: '2026-12-16T09:50:00Z',
      },
    });

    render(
      <MemoryRouter
        initialEntries={[
          '/payment/return?vnp_TxnRef=NX-PAY-WEB-99&vnp_ResponseCode=00&vnp_Amount=185000000&vnp_SecureHash=validhash999',
        ]}
      >
        <Routes>
          <Route path="/payment/return" element={<PaymentReturnPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByTestId('vnpay-return-success')).toBeInTheDocument();
    });
    expect(postSpy).toHaveBeenCalledWith(
      '/payments/vnpay/verify-return',
      expect.objectContaining({
        vnp_TxnRef: 'NX-PAY-WEB-99',
        vnp_ResponseCode: '00',
        vnp_SecureHash: 'validhash999',
      })
    );
  });

  it('RED-BK-SYNC-WEB-01: useBookingStore.fetchBookings loads synced tickets/hotels from GET /bookings and recordBookedTicket/recordBookedHotel persist via POST /bookings/*', async () => {
    setAuthToken('jwt-web-pay');
    useBookingStore.setState({ bookedTickets: [], bookedHotels: [] });

    const getSpy = vi.spyOn(apiClient, 'get').mockResolvedValueOnce({
      bookedTickets: [
        {
          id: 'bk-db-web-1',
          pnr: 'NX-WEB-55',
          flight: {
            id: 'f-1',
            airlineName: 'Vietnam Airlines',
            flightNumber: 'VN-0240',
            origin: 'SGN',
            destination: 'DAD',
            departureTime: '2026-12-30T08:00:00Z',
            arrivalTime: '2026-12-30T09:20:00Z',
            durationMinutes: 80,
            stops: 0,
            price: { amount: 1850000, currency: 'VND' },
          },
          passengers: [{ fullName: 'Duc Nguyen', seat: '12A' }],
          totalAmount: 1850000,
          paymentRef: 'NX-PAY-1',
          bookedAt: '2026-12-16T10:00:00Z',
        },
      ],
      bookedHotels: [
        {
          id: 'bk-db-htl-1',
          voucherCode: 'NX-HTL-77',
          hotel: {
            id: 'h-1',
            name: 'Vinpearl Resort',
            city: 'Da Nang',
            pricePerNight: 1850000,
          },
          checkIn: '2026-12-30',
          checkOut: '2027-01-01',
          guests: 2,
          rooms: 1,
          guestName: 'Duc Nguyen',
          totalAmount: 3700000,
          paymentRef: 'NX-PAY-2',
          bookedAt: '2026-12-16T10:05:00Z',
        },
      ],
    });

    const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValue({ ticket: { id: 'bk-db-web-2' }, stay: { id: 'bk-db-htl-2' } });

    const store = useBookingStore.getState() as unknown as {
      fetchBookings?: () => Promise<unknown>;
      recordBookedTicket: typeof useBookingStore.prototype;
    };
    expect(typeof store.fetchBookings).toBe('function');
    await store.fetchBookings!();

    expect(getSpy).toHaveBeenCalledWith('/bookings');
    expect(useBookingStore.getState().bookedTickets).toHaveLength(1);
    expect(useBookingStore.getState().bookedHotels).toHaveLength(1);

    useBookingStore.getState().recordBookedTicket({
      id: 'tkt-web-sync-1',
      pnr: 'NX-NEW-1',
      flight: {
        id: 'f-2',
        airlineName: 'VietJet Air',
        flightNumber: 'VJ-118',
        origin: 'SGN',
        destination: 'DAD',
        departureTime: '2026-12-30T10:00:00Z',
        arrivalTime: '2026-12-30T11:20:00Z',
        durationMinutes: 80,
        stops: 0,
        price: { amount: 1500000, currency: 'VND' },
      },
      passengers: [{ fullName: 'Duc Nguyen', seat: '14B' }],
      totalAmount: 1500000,
      paymentRef: 'NX-PAY-NEW-1',
      bookedAt: '2026-12-16T11:00:00Z',
    });

    expect(postSpy).toHaveBeenCalledWith(
      '/bookings/flights',
      expect.objectContaining({ pnr: 'NX-NEW-1' })
    );
  });
});
