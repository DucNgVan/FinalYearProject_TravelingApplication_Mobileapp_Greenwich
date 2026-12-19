import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import TicketPostBookingModal from '../../src/components/booking/TicketPostBookingModal';
import { useBookingStore } from '../../src/stores/booking.store';

describe('TDD RED (TD-163): Web Flight Date Change (Flow B 3-Step) & Airline-Initiated Change Banner Actions (Flow C)', () => {
  const sampleTicket = {
    id: '550e8400-e29b-41d4-a716-446655440163',
    pnr: 'CH163W',
    duffelOrderId: 'ord_chg_web_163',
    flight: {
      id: 'off_chg_163',
      airlineCode: 'ZZ',
      airlineName: 'Duffel Airways',
      flightNumber: 'ZZ-310',
      origin: 'SGN',
      destination: 'HAN',
      departureTime: '2027-06-10T08:00:00Z',
      arrivalTime: '2027-06-10T10:15:00Z',
      durationMinutes: 135,
      stops: 0,
      cabinClass: 'ECONOMY',
      price: { amount: 3000000, currency: 'VND' },
    },
    passengers: [{ fullName: 'Duc Nguyen', seat: '12A' }],
    totalAmount: 3000000,
    bookedAt: '2026-12-19T00:00:00Z',
    status: 'CONFIRMED',
    postBookingStatus: 'BOOKED',
  };

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('RED-TD163-WEB-01: Supports 3-step Flight Date Change with ancillary warning & payment-first confirmation, and renders Flow C Airline Schedule Change action buttons', async () => {
    const requestChangeMock = vi.fn().mockResolvedValue({
      orderChangeRequestId: 'ocr_web_1',
      ancillariesWarning: true,
      postBookingStatus: 'CHANGE_REQUESTED',
      offers: [
        {
          id: 'oco_web_1',
          expiresAt: new Date(Date.now() + 9 * 60 * 1000).toISOString(),
          changeTotalVnd: 875000,
          penaltyTotalVnd: 375000,
          nomadixChangeFeeVnd: 100000,
          totalPayableVnd: 975000,
          flightNumber: 'ZZ-399',
          departureTime: '2027-06-15T14:00:00Z',
          arrivalTime: '2027-06-15T16:15:00Z',
        },
      ],
    });
    const confirmChangeMock = vi.fn().mockResolvedValue({
      postBookingStatus: 'CHANGED',
      revisionCount: 1,
      ancillariesCheckRequired: true,
    });

    useBookingStore.setState({
      bookedTickets: [sampleTicket as any],
      fetchBookings: vi.fn().mockResolvedValue(null),
      fetchBookingLiveState: vi.fn().mockResolvedValue({
        bookingId: sampleTicket.id,
        postBookingStatus: 'BOOKED',
        availableActions: ['cancel', 'change'],
        voluntaryCancelLocked: false,
        airlineInitiatedChanges: [],
        conditions: {
          refund_before_departure: { allowed: true, penalty_amount: '20.00', penalty_currency: 'USD' },
          change_before_departure: { allowed: true, penalty_amount: '15.00', penalty_currency: 'USD' },
        },
      }),
      requestCancellationQuote: vi.fn(),
      confirmCancellationQuote: vi.fn(),
      submitManualPostBookingRequest: vi.fn(),
      requestOrderChangeOffers: requestChangeMock,
      confirmOrderChangeOffer: confirmChangeMock,
      respondToAirlineChange: vi.fn(),
    } as any);

    const { rerender } = render(
      <TicketPostBookingModal ticket={sampleTicket as any} onClose={vi.fn()} />
    );

    // Switch to Change Flight Date tab when 'change' action is available
    await waitFor(() => {
      expect(screen.getByTestId('web-tab-post-change')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId('web-tab-post-change'));

    fireEvent.change(screen.getByTestId('web-input-change-date'), {
      target: { value: '2027-06-15' },
    });
    fireEvent.click(screen.getByTestId('web-btn-search-change-offers'));

    await waitFor(() => {
      expect(requestChangeMock).toHaveBeenCalledWith(sampleTicket.id, {
        newDepartureDate: '2027-06-15',
      });
      expect(screen.getByTestId('web-change-ancillaries-warning')).toBeInTheDocument();
      expect(screen.getByTestId('web-btn-confirm-change-oco_web_1')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('web-btn-confirm-change-oco_web_1'));
    await waitFor(() => {
      expect(confirmChangeMock).toHaveBeenCalledWith(
        sampleTicket.id,
        expect.objectContaining({
          orderChangeOfferId: 'oco_web_1',
          paymentReceiptRef: expect.any(String),
        })
      );
    });

    // Flow C: Airline-initiated change locks voluntary cancel & exposes Accept / Fee-Free Refund actions
    const respondAirlineMock = vi.fn().mockResolvedValue({ postBookingStatus: 'CHANGED' });
    useBookingStore.setState({
      fetchBookingLiveState: vi.fn().mockResolvedValue({
        bookingId: sampleTicket.id,
        postBookingStatus: 'AIRLINE_CHANGE_PENDING',
        availableActions: [],
        voluntaryCancelLocked: true,
        airlineInitiatedChanges: [
          { id: 'aic_web_1', action_taken: null, added: [{ departures_at: '2027-06-11T10:00:00Z' }] },
        ],
        conditions: { refund_before_departure: null, change_before_departure: null },
      }),
      respondToAirlineChange: respondAirlineMock,
    } as any);

    const changedTicket = { ...sampleTicket, id: '550e8400-e29b-41d4-a716-446655440164' };
    rerender(<TicketPostBookingModal ticket={changedTicket as any} onClose={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByTestId('web-btn-accept-airline-change')).toBeInTheDocument();
      expect(screen.getByTestId('web-btn-involuntary-refund')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('web-btn-accept-airline-change'));
    await waitFor(() => {
      expect(respondAirlineMock).toHaveBeenCalledWith(changedTicket.id, 'aic_web_1', 'ACCEPT');
    });
  });
});
