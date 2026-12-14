import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import ProfilePage from '../../src/pages/profile/ProfilePage';
import { useAuthStore } from '../../src/stores/auth.store';
import { useGamificationStore } from '../../src/stores/gamification.store';
import { useBookingStore } from '../../src/stores/booking.store';
import { usePaymentStore } from '../../src/stores/payment.store';
import { useSupportStore } from '../../src/stores/support.store';
import { useCurrencyStore } from '../../src/stores/currency.store';

describe('Phase W5 RED: Profile (Achievements, Tickets, Bookings, Cards, Currency) & 3-Tier RAG AI Help & Support', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({
      user: {
        id: 'u-prof-1',
        fullName: 'Duc Nguyen',
        email: 'duc@nomadix.app',
        phoneNumber: '+84901234567',
      },
      isAuthenticated: true,
      accessToken: 'tok-w5',
      logout: vi.fn(),
      updateProfile: vi.fn().mockResolvedValue(true),
    });
    useGamificationStore.setState({
      level: 4,
      xp: 1250,
      nextLevelXp: 1500,
      tripsCount: 5,
      checkinsCount: 14,
      earnedBadges: [
        { id: 'b-dn', name: 'Da Nang Explorer', type: 'CITY_STAMP', city: 'Da Nang' },
        { id: 'b-lv4', name: 'Trailblazer Lv.4', type: 'LEVEL_MILESTONE' },
      ],
      fetchProfile: vi.fn().mockResolvedValue(null),
    });
    useBookingStore.setState({
      bookedTickets: [
        {
          id: 'tkt-1',
          pnr: 'NX8842',
          flight: {
            id: 'f1',
            airlineName: 'Vietnam Airlines',
            flightNumber: 'VN 118',
            origin: 'SGN',
            destination: 'DAD',
            departureTime: '2027-04-10T08:00:00Z',
            arrivalTime: '2027-04-10T09:25:00Z',
            durationMinutes: 85,
            stops: 0,
            price: { amount: 1850000, currency: 'VND' },
          },
          passengers: [{ fullName: 'Duc Nguyen', seat: '12A' }],
          totalAmount: 1970000,
          paymentRef: 'PAY-1',
          bookedAt: '2026-12-13T08:00:00Z',
        },
      ],
      bookedHotels: [
        {
          id: 'hb-1',
          voucherCode: 'NX-HTL-7721',
          hotel: {
            id: 'h1',
            name: 'InterContinental Danang',
            city: 'Da Nang',
            pricePerNight: 8500000,
          },
          checkIn: '2027-04-10',
          checkOut: '2027-04-13',
          guests: 2,
          rooms: 1,
          guestName: 'Duc Nguyen',
          totalAmount: 25500000,
          paymentRef: 'PAY-2',
          bookedAt: '2026-12-13T08:10:00Z',
        },
      ],
    });
    usePaymentStore.setState({
      cards: [{ id: 'c1', brand: 'Visa', last4: '4242', holderName: 'DUC NGUYEN', isDefault: true }],
    });
    useCurrencyStore.setState({
      rates: { USD: 1, VND: 25400, EUR: 0.92, JPY: 154 },
      fetchRates: vi.fn().mockResolvedValue(null),
    });
    useSupportStore.setState({
      kbArticles: [
        {
          id: 'kb-1',
          category: 'Flights & Hotels',
          title: 'How to view your Boarding Pass PNR',
          summary: 'Open Profile → My Tickets to view your digital boarding pass & PNR.',
        },
      ],
      tickets: [
        {
          id: 'sup-1',
          subject: 'Baggage allowance inquiry',
          category: 'FLIGHT_BOOKING',
          status: 'OPEN',
          messages: [
            { id: 'm1', sender: 'USER', text: 'Can I add 20kg checked bag?', createdAt: '2026-12-13T08:00:00Z' },
          ],
          createdAt: '2026-12-13T08:00:00Z',
        },
      ],
      aiHistory: [],
      error: null,
      fetchKb: vi.fn().mockResolvedValue([]),
      fetchTickets: vi.fn().mockResolvedValue([]),
      askAiSupport: vi.fn().mockResolvedValue({
        answer: 'You can find your Boarding Pass PNR under Profile → My Tickets.',
        guides: [{ id: 'kb-1', title: 'How to view your Boarding Pass PNR' }],
      }),
      markAiDeflected: vi.fn().mockResolvedValue(true),
      createTicket: vi.fn().mockResolvedValue({ ok: false, error: 'Duplicate ticket within 10 minutes.' }),
      sendTicketReply: vi.fn().mockResolvedValue(true),
    });
  });

  it('RED-WEB-W5-01: ProfilePage renders LevelAvatar, "Achievements" grid (never "City Stamps"), Tickets, Bookings, Cards & Currency Converter', () => {
    render(
      <MemoryRouter initialEntries={['/profile']}>
        <ProfilePage />
      </MemoryRouter>
    );

    expect(screen.getByText('Duc Nguyen')).toBeInTheDocument();
    expect(screen.getAllByText('Achievements').length).toBeGreaterThan(0);
    expect(screen.queryByText(/Achievements & City Stamps/i)).toBeNull();
    expect(screen.getByText('Da Nang Explorer')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('web-profile-open-tickets'));
    expect(screen.getByText('NX8842')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('web-profile-open-bookings'));
    expect(screen.getByText('NX-HTL-7721')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('web-profile-open-currency'));
    expect(screen.getByTestId('web-currency-converter')).toBeInTheDocument();
  });

  it('RED-WEB-W5-02: Navigating to /profile?modal=tickets auto-opens My Tickets boarding pass view', () => {
    render(
      <MemoryRouter initialEntries={['/profile?modal=tickets']}>
        <ProfilePage />
      </MemoryRouter>
    );

    expect(screen.getByText('NX8842')).toBeInTheDocument();
    expect(screen.getByText('Vietnam Airlines')).toBeInTheDocument();
  });

  it('RED-WEB-W5-03: 3-Tier Help & Support supports KB search, RAG AI Support Chatbox deflection & Live Tickets anti-spam errors', async () => {
    const askMock = useSupportStore.getState().askAiSupport;
    render(
      <MemoryRouter initialEntries={['/profile?modal=support']}>
        <ProfilePage />
      </MemoryRouter>
    );

    expect(screen.getByTestId('web-help-support-modal')).toBeInTheDocument();
    expect(screen.getByText('How to view your Boarding Pass PNR')).toBeInTheDocument();

    // Switch to AI Assistant Chatbox
    fireEvent.click(screen.getByTestId('web-support-tab-ai'));
    const aiInput = screen.getByTestId('web-support-ai-input');
    fireEvent.change(aiInput, { target: { value: 'Where is my boarding pass?' } });
    fireEvent.submit(aiInput.closest('form')!);

    await waitFor(() => {
      expect(askMock).toHaveBeenCalledWith('Where is my boarding pass?');
    });

    // Switch to Live Tickets and verify anti-spam feedback
    fireEvent.click(screen.getByTestId('web-support-tab-tickets'));
    expect(screen.getByText('Baggage allowance inquiry')).toBeInTheDocument();
    fireEvent.change(screen.getByTestId('web-ticket-subject-input'), {
      target: { value: 'Baggage allowance inquiry' },
    });
    fireEvent.change(screen.getByTestId('web-ticket-message-input'), {
      target: { value: 'Duplicate check' },
    });
    fireEvent.click(screen.getByTestId('web-ticket-submit-btn'));

    await waitFor(() => {
      expect(screen.getByText(/Duplicate ticket/i)).toBeInTheDocument();
    });
  });

  it('RED-WEB-W5-04: Clicking Sign Out calls authStore.logout()', () => {
    const logoutMock = vi.fn();
    useAuthStore.setState({ logout: logoutMock });
    render(
      <MemoryRouter initialEntries={['/profile']}>
        <ProfilePage />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByTestId('web-profile-logout-btn'));
    expect(logoutMock).toHaveBeenCalledTimes(1);
  });
});
