import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import HelpSupportModal from '../../src/components/support/HelpSupportModal';
import TicketPostBookingModal from '../../src/components/booking/TicketPostBookingModal';
import { useSupportStore } from '../../src/stores/support.store';
import { useBookingStore } from '../../src/stores/booking.store';
import apiClient from '../../src/api/client';

const socketListeners: Record<string, Array<(payload: unknown) => void>> = {};

vi.mock('../../src/realtime/socket', () => ({
  subscribeSocketEvent: (event: string, cb: (payload: unknown) => void) => {
    if (!socketListeners[event]) socketListeners[event] = [];
    socketListeners[event].push(cb);
    return () => {
      socketListeners[event] = (socketListeners[event] || []).filter((fn) => fn !== cb);
    };
  },
}));

describe('TDD RED (TD-161): Web HelpSupportModal Real-Time Booking-Linked Tickets & Quote Expiry Refresh', () => {
  const sampleTicket = {
    id: '550e8400-e29b-41d4-a716-446655440161',
    pnr: 'VN161X',
    duffelOrderId: 'ord_td161_web',
    flight: {
      id: 'off_161',
      airlineCode: 'VN',
      airlineName: 'Vietnam Airlines',
      flightNumber: 'VN-240',
      origin: 'SGN',
      destination: 'HAN',
      departureTime: '2027-05-01T08:00:00Z',
      arrivalTime: '2027-05-01T10:15:00Z',
      durationMinutes: 135,
      stops: 0,
      cabinClass: 'ECONOMY',
      price: { amount: 2400000, currency: 'VND' },
    },
    passengers: [{ fullName: 'Duc Nguyen', seat: '12A' }],
    totalAmount: 2400000,
    bookedAt: '2026-12-18T00:00:00Z',
    status: 'CONFIRMED',
    postBookingStatus: 'BOOKED',
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    Object.keys(socketListeners).forEach((k) => delete socketListeners[k]);
    useBookingStore.setState({
      bookedTickets: [sampleTicket as any],
      bookedHotels: [],
      fetchBookings: vi.fn().mockResolvedValue(null),
    } as any);
  });

  it('RED-TD161-WEB-01: HelpSupportModal attaches real Booking PNR, sends REFUND_REQUEST, jumps to initialTicketId, and receives live support:reply updates', async () => {
    const createTicketMock = vi.fn().mockResolvedValue({
      ok: true,
      ticket: {
        id: 'ticket-live-161',
        ticketNumber: 'TICK-1610',
        subject: 'Refund VN161X',
        category: 'REFUND_REQUEST',
        status: 'OPEN',
        bookingRef: 'VN161X',
        refundAmount: 2400000,
        refundStatus: 'REQUESTED',
        messages: [
          {
            id: 'm-init',
            senderRole: 'USER',
            senderName: 'Duc Nguyen',
            message: 'Please help refund my flight.',
            createdAt: '2026-12-18T09:00:00Z',
          },
        ],
        createdAt: '2026-12-18T09:00:00Z',
      },
    });
    const syncTicketMock = vi.fn().mockResolvedValue(null);

    useSupportStore.setState({
      kbArticles: [],
      tickets: [
        {
          id: 'ticket-existing-161',
          ticketNumber: 'TICK-1099',
          subject: 'Existing PNR Support',
          category: 'REFUND_REQUEST',
          status: 'IN_PROGRESS',
          bookingRef: 'VN161X',
          assignedAgent: 'Alex Danvers',
          messages: [
            {
              id: 'm-0',
              senderRole: 'USER',
              senderName: 'Duc Nguyen',
              message: 'Hello support!',
              createdAt: '2026-12-18T08:00:00Z',
            },
          ],
          createdAt: '2026-12-18T08:00:00Z',
        } as any,
      ],
      aiHistory: [],
      isLoading: false,
      isAskingAi: false,
      error: null,
      fetchKb: vi.fn().mockResolvedValue([]),
      fetchTickets: vi.fn().mockResolvedValue([]),
      syncTicketDetails: syncTicketMock,
      askAiSupport: vi.fn().mockResolvedValue(null),
      markAiDeflected: vi.fn().mockResolvedValue(true),
      createTicket: createTicketMock,
      sendTicketReply: vi.fn().mockResolvedValue(true),
    } as any);

    render(
      <HelpSupportModal
        visible={true}
        initialTicketId="ticket-existing-161"
        onClose={vi.fn()}
      />
    );

    // Opening with initialTicketId jumps straight to Live Tickets tab and syncs details
    await waitFor(() => {
      expect(screen.getByTestId('web-ticket-booking-select')).toBeInTheDocument();
      expect(syncTicketMock).toHaveBeenCalledWith('ticket-existing-161');
    });

    // Select linked Booking PNR & REFUND_REQUEST category
    fireEvent.change(screen.getByTestId('web-ticket-booking-select'), {
      target: { value: 'VN161X' },
    });
    fireEvent.change(screen.getByTestId('web-ticket-category-select'), {
      target: { value: 'REFUND_REQUEST' },
    });
    fireEvent.change(screen.getByTestId('web-ticket-subject-input'), {
      target: { value: 'Refund VN161X' },
    });
    fireEvent.change(screen.getByTestId('web-ticket-message-input'), {
      target: { value: 'Please help refund my flight.' },
    });
    fireEvent.click(screen.getByTestId('web-ticket-submit-btn'));

    await waitFor(() => {
      expect(createTicketMock).toHaveBeenCalledWith(
        expect.objectContaining({
          subject: 'Refund VN161X',
          category: 'REFUND_REQUEST',
          bookingRef: 'VN161X',
          refundAmount: 2400000,
        })
      );
    });

    // Live Socket.IO support:reply from Admin updates message stream immediately
    const replyHandlers = socketListeners['support:reply'] || [];
    expect(replyHandlers.length).toBeGreaterThan(0);
    replyHandlers.forEach((fn) =>
      fn({
        ticketId: 'ticket-existing-161',
        message: {
          id: 'm-admin-live',
          senderRole: 'ADMIN',
          senderName: 'Alex Danvers (Support Desk)',
          message: 'Approved your refund for VN161X!',
          createdAt: '2026-12-18T09:05:00Z',
        },
      })
    );

    await waitFor(() => {
      expect(screen.getByText(/Approved your refund for VN161X!/i)).toBeInTheDocument();
    });
  });

  it('RED-TD161-WEB-02: apiClient preserves error.data.refreshedQuote on 409 QUOTE_EXPIRED and TicketPostBookingModal seamlessly swaps in the refreshed quote', async () => {
    const refreshedQuote = {
      cancellationId: 'ore_refreshed_161',
      expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
      providerRefundAmount: 95,
      providerRefundCurrency: 'USD',
      estimatedCustomerRefundVnd: 2225000,
      nomadixServiceFeeRetained: 150000,
      refundTo: 'balance',
      postBookingStatus: 'CANCEL_QUOTED',
    };

    // Exercise the actual Axios response error interceptor directly
    const interceptorHandlers = (apiClient.interceptors.response as any).handlers || [];
    const rejectHandler = interceptorHandlers.find((h: any) => typeof h?.rejected === 'function')?.rejected;
    expect(typeof rejectHandler).toBe('function');

    let caughtErr: any = null;
    try {
      await rejectHandler({
        config: { url: '/bookings/123/cancellations/ore_old/confirm' },
        response: {
          status: 409,
          data: {
            success: false,
            error: {
              code: 'QUOTE_EXPIRED',
              message: 'Cancellation quote expired. A fresh quote has been generated.',
            },
            data: { refreshedQuote },
          },
        },
      });
    } catch (err) {
      caughtErr = err;
    }

    expect(caughtErr).toBeTruthy();
    expect(caughtErr.code).toBe('QUOTE_EXPIRED');
    expect(caughtErr.data?.refreshedQuote?.cancellationId).toBe('ore_refreshed_161');

    // Verify TicketPostBookingModal accepts the normalized error (caughtErr.data.refreshedQuote)
    useBookingStore.setState({
      bookedTickets: [sampleTicket as any],
      fetchBookings: vi.fn().mockResolvedValue(null),
      fetchBookingLiveState: vi.fn().mockResolvedValue({
        bookingId: sampleTicket.id,
        postBookingStatus: 'BOOKED',
        availableActions: ['cancel'],
        voluntaryCancelLocked: false,
        airlineInitiatedChanges: [],
        conditions: { refund_before_departure: null, change_before_departure: null },
      }),
      requestCancellationQuote: vi.fn().mockResolvedValue({
        cancellationId: 'ore_old_161',
        expiresAt: new Date(Date.now() + 60 * 1000).toISOString(),
        providerRefundAmount: 90,
        providerRefundCurrency: 'USD',
        estimatedCustomerRefundVnd: 2100000,
        nomadixServiceFeeRetained: 150000,
        refundTo: 'balance',
        postBookingStatus: 'CANCEL_QUOTED',
      }),
      confirmCancellationQuote: vi.fn().mockRejectedValueOnce(caughtErr),
      submitManualPostBookingRequest: vi.fn(),
    } as any);

    render(<TicketPostBookingModal ticket={sampleTicket as any} onClose={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByTestId('web-btn-request-cancel-quote')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId('web-btn-request-cancel-quote'));
    await waitFor(() => {
      expect(screen.getByTestId('web-btn-confirm-cancel-quote')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId('web-btn-confirm-cancel-quote'));

    await waitFor(() => {
      expect(screen.getByText(/fresh quote has been loaded/i)).toBeInTheDocument();
    });
  });
});
