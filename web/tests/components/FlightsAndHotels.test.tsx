import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import FlightsPage from '../../src/pages/booking/FlightsPage';
import HotelsPage from '../../src/pages/booking/HotelsPage';
import { useBookingStore } from '../../src/stores/booking.store';
import { usePaymentStore } from '../../src/stores/payment.store';
import { useAuthStore } from '../../src/stores/auth.store';

describe('Phase W2 RED: Global Flights (186+ Airports, Multi-Leg, 4-Step Checkout) & Global Hotels (Gallery, Reviews & Voucher)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({
      user: { id: 'u-book-1', fullName: 'Duc Nguyen', email: 'duc@nomadix.app' },
      isAuthenticated: true,
      accessToken: 'tok-book',
    });
    usePaymentStore.setState({
      cards: [{ id: 'card-1', brand: 'Visa', last4: '4242', holderName: 'DUC NGUYEN', isDefault: true }],
    });
    useBookingStore.setState({
      flights: [
        {
          id: 'flt-zrh-dad-1',
          airlineCode: 'SQ',
          airlineName: 'Singapore Airlines',
          flightNumber: 'SQ 345',
          origin: 'ZRH',
          destination: 'DAD',
          departureTime: '2027-02-15T10:30:00Z',
          arrivalTime: '2027-02-16T11:45:00Z',
          durationMinutes: 1515,
          stops: 1,
          layoverAirports: ['SIN'],
          price: { amount: 32500000, currency: 'VND' },
          baggageSummary: '1 checked · 1 cabin',
        },
      ],
      hotels: [
        {
          id: 'htl-dn-1',
          name: 'InterContinental Danang Sun Peninsula',
          city: 'Da Nang',
          starRating: 5,
          reviewScore: 9.4,
          pricePerNight: 8500000,
          totalPrice: 25500000,
          currency: 'VND',
          heroPhoto: 'https://images.unsplash.com/photo-1566073771259-6a8506099945?w=800',
          address: 'Bai Bac, Son Tra Peninsula, Da Nang',
        },
      ],
      bookedTickets: [],
      bookedHotels: [],
      isLoadingFlights: false,
      isLoadingDiscovery: false,
      isLoadingHotels: false,
      searchFlights: vi.fn().mockResolvedValue([]),
      fetchFlightDiscovery: vi.fn().mockResolvedValue({ trendingDeals: [], popularDirectRoutes: [] }),
      searchHotels: vi.fn().mockResolvedValue([]),
      fetchHotelDetails: vi.fn().mockResolvedValue({
        photos: [
          'https://images.unsplash.com/photo-1566073771259-6a8506099945?w=800',
          'https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?w=800',
        ],
        description: 'Luxury beachfront peninsula resort.',
      }),
      fetchHotelReviews: vi.fn().mockResolvedValue({ reviews: [], sentiment: null }),
    });
  });

  it('RED-WEB-W2-05: FlightsPage supports international airports (ZRH Zurich) with region filters and displays long-haul flights without hidden price cap', () => {
    render(
      <MemoryRouter>
        <FlightsPage />
      </MemoryRouter>
    );

    const originInput = screen.getByTestId('web-flight-origin-input');
    fireEvent.focus(originInput);
    fireEvent.change(originInput, { target: { value: 'Zurich' } });
    expect(screen.getAllByText(/Zurich/i).length).toBeGreaterThan(0);

    // Long-haul 32.5M VND flight must be visible by default (no hidden 10M domestic cap)
    expect(screen.getByText('Singapore Airlines')).toBeInTheDocument();
    expect(screen.getByText(/32,500,000/)).toBeInTheDocument();
  });

  it('RED-WEB-W2-06: FlightsPage opens 4-step Flight Checkout Modal (Fare -> Passengers -> A321 Seat Map -> Saved Card Payment)', () => {
    render(
      <MemoryRouter>
        <FlightsPage />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByTestId('web-flight-select-flt-zrh-dad-1'));
    expect(screen.getByTestId('web-flight-checkout-modal')).toBeInTheDocument();

    // Step 1 -> Step 2 (Passengers auto-synced from authUser)
    fireEvent.click(screen.getByTestId('web-checkout-next-btn'));
    expect(screen.getByDisplayValue('Duc Nguyen')).toBeInTheDocument();

    // Step 2 -> Step 3 (Airbus A321 Seat Map)
    fireEvent.click(screen.getByTestId('web-checkout-next-btn'));
    expect(screen.getByTestId('web-seat-map-grid')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('web-seat-12A'));

    // Step 3 -> Step 4 (Real Saved Card Checkout)
    fireEvent.click(screen.getByTestId('web-checkout-next-btn'));
    expect(screen.getByText(/4242/)).toBeInTheDocument();
  });

  it('RED-WEB-W2-07: HotelsPage displays Featured Curated Stays with real cover images and opens HD Gallery + Booking modal', async () => {
    render(
      <MemoryRouter>
        <HotelsPage />
      </MemoryRouter>
    );

    expect(screen.getByTestId('web-featured-stays')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('web-hotel-select-htl-dn-1'));

    await waitFor(() => {
      expect(screen.getByTestId('web-hotel-booking-modal')).toBeInTheDocument();
    });
    expect(screen.getByTestId('web-hotel-gallery')).toBeInTheDocument();
  });

  it('RED-WEB-W2-08: Completing Hotel Checkout displays Hotel Booking Confirmed voucher screen', async () => {
    render(
      <MemoryRouter>
        <HotelsPage />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByTestId('web-hotel-select-htl-dn-1'));
    await waitFor(() => {
      expect(screen.getByTestId('web-hotel-confirm-pay-btn')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId('web-hotel-confirm-pay-btn'));

    await waitFor(() => {
      expect(screen.getByTestId('web-hotel-voucher-confirmed')).toBeInTheDocument();
    });
  });

  it('RED-TD145-WEB-01: FlightsPage pre-search screen fetches live discovery and displays Trending Flight Deals (Hot Deals) & Popular Direct Routes', async () => {
    const fetchDiscoveryMock = vi.fn().mockResolvedValue({ trendingDeals: [], popularDirectRoutes: [] });
    const searchFlightsMock = vi.fn().mockResolvedValue([]);

    useBookingStore.setState({
      flights: [],
      isLoadingFlights: false,
      isLoadingDiscovery: false,
      searchFlights: searchFlightsMock,
      fetchFlightDiscovery: fetchDiscoveryMock,
      trendingDeals: [
        {
          id: 'deal-sgn-dad',
          origin: 'SGN',
          destination: 'DAD',
          city: 'Da Nang',
          airlineCode: 'VN',
          airlineName: 'Vietnam Airlines',
          badgeLabel: 'HOT DEAL',
          durationMinutes: 85,
          stops: 0,
          departureDate: '2027-02-20',
          price: { amount: 1190000, currency: 'VND' },
        },
      ],
      popularDirectRoutes: [
        {
          id: 'direct-han-dad',
          origin: 'HAN',
          destination: 'DAD',
          city: 'Da Nang',
          airlineCode: 'VJ',
          durationMinutes: 80,
          departureDate: '2027-02-22',
          price: { amount: 980000, currency: 'VND' },
        },
      ],
    });

    render(
      <MemoryRouter>
        <FlightsPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(fetchDiscoveryMock).toHaveBeenCalled();
    });

    // Replaces blank empty card with Mobile-parity discovery sections
    expect(screen.queryByText(/Ready to search live global flights/i)).not.toBeInTheDocument();
    expect(screen.getByTestId('web-trending-flight-deals')).toBeInTheDocument();
    expect(screen.getByTestId('web-popular-direct-routes')).toBeInTheDocument();
    expect(screen.getByText('HOT DEAL')).toBeInTheDocument();

    // Clicking a Trending Deal card populates route & triggers live search
    fireEvent.click(screen.getByTestId('web-trending-deal-card-deal-sgn-dad'));
    expect(searchFlightsMock).toHaveBeenCalledWith(
      expect.objectContaining({
        origin: 'SGN',
        destination: 'DAD',
        departureDate: '2027-02-20',
      })
    );

    // Clicking a Popular Direct Route card triggers live search
    fireEvent.click(screen.getByTestId('web-popular-direct-card-HAN-DAD'));
    expect(searchFlightsMock).toHaveBeenCalledWith(
      expect.objectContaining({
        origin: 'HAN',
        destination: 'DAD',
      })
    );
  });
});
