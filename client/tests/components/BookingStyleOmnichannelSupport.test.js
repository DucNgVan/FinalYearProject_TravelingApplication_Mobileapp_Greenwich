import React from 'react';
import { render, fireEvent, waitFor, act } from '@testing-library/react-native';
import HelpSupportModal from '../../src/screens/account/HelpSupportModal';
import LiveSupportChatModal from '../../src/components/support/LiveSupportChatModal';
import { useSupportStore } from '../../src/stores/support.store';
import { useBookingStore } from '../../src/stores/booking.store';
import { useAuthStore } from '../../src/stores/auth.store';
import apiClient from '../../src/api/client';

jest.mock('../../src/api/client', () => ({
  __esModule: true,
  default: {
    get: jest.fn(),
    post: jest.fn(),
    patch: jest.fn(),
  },
}));

describe('TDD RED Phase: Booking.com-Style Omnichannel Mobile Support & 2-Way Live Agent Sync', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useSupportStore.getState().resetSupport();
    useAuthStore.setState({
      user: {
        id: 'usr-duc-01',
        fullName: 'Nguyen Van Duc',
        email: 'ducnva.wk@gmail.com',
      },
      isAuthenticated: true,
    });
    useBookingStore.setState({
      bookedTickets: [
        {
          id: 'flt-booked-01',
          pnr: 'VN-992K',
          origin: 'SGN',
          destination: 'DAD',
          airlineName: 'Vietnam Airlines',
          flightNumber: 'VN-124',
          totalPrice: 1850000,
        },
      ],
      bookedHotels: [],
    });
  });

  test('RED-OMNI-FE-01: HelpSupportModal displays My Support Requests inbox and creates a Booking-linked ticket with PNR', async () => {
    apiClient.get.mockResolvedValue([]);
    apiClient.post.mockResolvedValue({
      id: 'ticket-live-992',
      ticketNumber: 'TICK-9920',
      subject: 'Assistance with Booking VN-992K',
      category: 'FLIGHT_BOOKING',
      priority: 'HIGH',
      status: 'OPEN',
      bookingRef: 'VN-992K',
      bookingSummary: 'SGN → DAD • Vietnam Airlines',
      messages: [
        {
          id: 'm-init-1',
          senderRole: 'USER',
          senderName: 'Nguyen Van Duc',
          message: 'Need wheelchair assistance at SGN gate.',
          createdAt: 'Just now',
        },
      ],
    });

    const { getByTestId, getAllByText } = render(
      <HelpSupportModal visible={true} onClose={jest.fn()} />
    );

    // Displays My Support Requests inbox section
    expect(getByTestId('my-support-tickets-section')).toBeTruthy();

    // Opens context-aware Booking Inquiry composer and selects real booked flight PNR VN-992K
    fireEvent.press(getByTestId('btn-new-booking-inquiry'));
    const pnrChip = getByTestId('support-booking-chip-VN-992K');
    expect(pnrChip).toBeTruthy();
    fireEvent.press(pnrChip);

    fireEvent.changeText(
      getByTestId('input-booking-inquiry-message'),
      'Need wheelchair assistance at SGN gate.'
    );

    await act(async () => {
      fireEvent.press(getByTestId('btn-submit-booking-inquiry'));
    });

    expect(apiClient.post).toHaveBeenCalledWith(
      '/support/tickets',
      expect.objectContaining({
        bookingRef: 'VN-992K',
      })
    );

    // Opens LiveSupportChatModal directly on the newly created ticket with PNR banner
    expect(getByTestId('live-support-chat-modal')).toBeTruthy();
    expect(getByTestId('chat-booking-ref-banner')).toBeTruthy();
    expect(getAllByText(/VN-992K/i).length).toBeGreaterThanOrEqual(1);
  });

  test('RED-OMNI-FE-02: LiveSupportChatModal syncs real-time agent replies, assigned specialist name, bookingRef banner, and REFUND APPROVED status', async () => {
    apiClient.get.mockResolvedValue({
      id: 'ticket-live-889',
      ticketNumber: 'TICK-8890',
      subject: 'Refund Request for Flight SGN → HAN',
      status: 'RESOLVED',
      refundStatus: 'APPROVED',
      assignedAgent: 'Alex Danvers',
      bookingRef: 'PNR-VN889',
      bookingSummary: 'SGN → HAN • Vietnam Airlines',
      messages: [
        {
          id: 'm-u1',
          senderRole: 'USER',
          senderName: 'Nguyen Van Duc',
          message: 'Requesting refund due to 3h delay.',
          createdAt: '10:05',
        },
        {
          id: 'm-a1',
          senderRole: 'ADMIN',
          senderName: 'Alex Danvers (Lead Specialist)',
          message: 'Refund of 1,700,000 VND for PNR-VN889 has been approved and dispatched.',
          createdAt: '10:07',
        },
      ],
    });

    const { getByTestId, getByText } = render(
      <LiveSupportChatModal
        visible={true}
        ticketId="ticket-live-889"
        onClose={jest.fn()}
      />
    );

    await waitFor(() => {
      expect(apiClient.get).toHaveBeenCalledWith('/support/tickets/ticket-live-889');
      expect(getByTestId('chat-booking-ref-banner')).toBeTruthy();
      expect(getByTestId('chat-ticket-status-badge')).toBeTruthy();
      expect(getByText(/REFUND APPROVED/i)).toBeTruthy();
      expect(
        getByText('Refund of 1,700,000 VND for PNR-VN889 has been approved and dispatched.')
      ).toBeTruthy();
    });
  });
});
