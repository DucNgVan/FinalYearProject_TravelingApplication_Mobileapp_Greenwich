import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import ProfilePage from '../../src/pages/profile/ProfilePage';
import { useAuthStore } from '../../src/stores/auth.store';
import { useGamificationStore } from '../../src/stores/gamification.store';
import { useBookingStore } from '../../src/stores/booking.store';
import { usePaymentStore } from '../../src/stores/payment.store';
import { useCurrencyStore } from '../../src/stores/currency.store';

describe('TDD RED (TD-159): Web Profile My Tickets Post-Booking 2-Step Cancel & Manual Split Modal', () => {
  const sampleTicket = {
    id: '550e8400-e29b-41d4-a716-446655440099',
    pnr: 'ZZWEB9',
    duffelOrderId: 'ord_web_001',
    flight: {
      id: 'off_web_1',
      airlineCode: 'ZZ',
      airlineName: 'Duffel Airways',
      flightNumber: 'ZZ-205',
      origin: 'SGN',
      destination: 'HAN',
      departureTime: '2027-03-10T08:00:00Z',
      arrivalTime: '2027-03-10T10:15:00Z',
      durationMinutes: 135,
      stops: 0,
      cabinClass: 'ECONOMY',
      price: { amount: 3000000, currency: 'VND' },
    },
    passengers: [{ fullName: 'Duc Nguyen', seat: '14A' }],
    totalAmount: 3000000,
    bookedAt: '2026-12-18T00:00:00Z',
    status: 'CONFIRMED',
    postBookingStatus: 'BOOKED',
  };

  let fetchLiveStateMock: ReturnType<typeof vi.fn>;
  let requestQuoteMock: ReturnType<typeof vi.fn>;
  let confirmQuoteMock: ReturnType<typeof vi.fn>;
  let manualSplitMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.restoreAllMocks();
    fetchLiveStateMock = vi.fn().mockResolvedValue({
      bookingId: sampleTicket.id,
      postBookingStatus: 'BOOKED',
      availableActions: ['cancel'],
      voluntaryCancelLocked: false,
      airlineInitiatedChanges: [],
      conditions: {
        refund_before_departure: null,
        change_before_departure: null,
      },
    });
    requestQuoteMock = vi.fn().mockResolvedValue({
      cancellationId: 'ore_web_quote_1',
      expiresAt: new Date(Date.now() + 9 * 60 * 1000).toISOString(),
      providerRefundAmount: 0,
      providerRefundCurrency: 'USD',
      estimatedCustomerRefundVnd: 0,
      nomadixServiceFeeRetained: 125000,
      refundTo: 'voucher',
      postBookingStatus: 'CANCEL_QUOTED',
    });
    confirmQuoteMock = vi.fn().mockResolvedValue({
      postBookingStatus: 'VOUCHER_ISSUED',
      refundTo: 'voucher',
    });
    manualSplitMock = vi.fn().mockResolvedValue({
      ticketId: 'ticket-web-split-1',
      ticketNumber: 'TICK-1120',
    });

    useAuthStore.setState({
      user: {
        id: 'u-web-pb-1',
        fullName: 'Duc Nguyen',
        email: 'duc@nomadix.app',
      },
      isAuthenticated: true,
      accessToken: 'tok-web',
      logout: vi.fn(),
      updateProfile: vi.fn().mockResolvedValue(true),
      fetchCurrentUser: vi.fn().mockResolvedValue(null),
    });
    useGamificationStore.setState({
      level: 3,
      xp: 900,
      nextLevelXp: 1200,
      tripsCount: 2,
      checkinsCount: 6,
      earnedBadges: [],
      fetchProfile: vi.fn().mockResolvedValue(null),
    });
    useBookingStore.setState({
      bookedTickets: [sampleTicket as any],
      bookedHotels: [],
      fetchBookings: vi.fn().mockResolvedValue(null),
      fetchBookingLiveState: fetchLiveStateMock,
      requestCancellationQuote: requestQuoteMock,
      confirmCancellationQuote: confirmQuoteMock,
      submitManualPostBookingRequest: manualSplitMock,
    } as any);
    usePaymentStore.setState({
      cards: [],
      fetchCards: vi.fn().mockResolvedValue([]),
    });
    useCurrencyStore.setState({
      rates: { VND: 1, USD: 25400 },
      fetchLiveRates: vi.fn().mockResolvedValue(null),
    } as any);
  });

  it('RED-PB-WEB-01: Opens Post-Booking Modal from Profile My Tickets, runs 2-step Quote->Confirm with voucher ack, and routes split request to Back-Office', async () => {
    render(
      <MemoryRouter>
        <ProfilePage />
      </MemoryRouter>
    );

    // Expand My Tickets accordion
    fireEvent.click(screen.getByTestId('web-profile-open-tickets'));

    // Click Manage / Refund on the booked ticket
    const manageBtn = screen.getByTestId(`web-ticket-manage-${sampleTicket.id}`);
    fireEvent.click(manageBtn);

    await waitFor(() => {
      expect(fetchLiveStateMock).toHaveBeenCalledWith(sampleTicket.id);
      expect(screen.getAllByText(/Subject to airline fare rules/i).length).toBeGreaterThanOrEqual(2);
    });

    // Request cancellation quote
    fireEvent.click(screen.getByTestId('web-btn-request-cancel-quote'));
    await waitFor(() => {
      expect(requestQuoteMock).toHaveBeenCalledWith(sampleTicket.id);
      expect(screen.getByTestId('web-cancel-quote-countdown')).toBeTruthy();
    });

    // Confirm disabled until voucher/zero ack checkbox is ticked
    const confirmBtn = screen.getByTestId('web-btn-confirm-cancel-quote') as HTMLButtonElement;
    expect(confirmBtn.disabled).toBe(true);

    fireEvent.click(screen.getByTestId('web-checkbox-ack-zero-or-voucher'));
    expect(confirmBtn.disabled).toBe(false);

    fireEvent.click(confirmBtn);
    await waitFor(() => {
      expect(confirmQuoteMock).toHaveBeenCalledWith(
        sampleTicket.id,
        'ore_web_quote_1',
        expect.objectContaining({ acknowledgedPolicy: true })
      );
    });

    // Partial split button routes ticket to Back-Office
    fireEvent.click(screen.getByTestId('web-btn-request-partial-split'));
    await waitFor(() => {
      expect(manualSplitMock).toHaveBeenCalledWith(
        sampleTicket.id,
        expect.objectContaining({ requestType: 'PARTIAL_SPLIT_CANCEL' })
      );
    });
  });
});
