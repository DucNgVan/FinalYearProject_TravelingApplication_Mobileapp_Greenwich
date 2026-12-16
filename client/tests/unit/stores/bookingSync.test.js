import apiClient, { setAuthToken, clearAuthToken } from '../../../src/api/client';
import { useBookingStore } from '../../../src/stores/booking.store';

describe('TDD RED (TD-157): Mobile Cross-Platform Bookings Sync (Web <-> Mobile via /api/v1/bookings)', () => {
  beforeEach(() => {
    clearAuthToken();
    useBookingStore.setState({
      bookedTickets: [],
      bookedHotels: [],
    });
  });

  afterEach(() => {
    clearAuthToken();
    jest.restoreAllMocks();
  });

  test('RED-BK-SYNC-MOB-01: fetchBookings hydrates Web-booked flights & hotels from GET /bookings and bookFlightSandbox/bookHotelSandbox persist to server', async () => {
    setAuthToken('jwt-mob-bk-sync');

    const getSpy = jest.spyOn(apiClient, 'get').mockResolvedValueOnce({
      bookedTickets: [
        {
          id: 'bk-pg-flt-1',
          pnr: 'NX7741',
          ticketNumber: '738-9988776655',
          airlineCode: 'VN',
          airlineName: 'Vietnam Airlines',
          flightNumber: 'VN-0240',
          origin: 'SGN',
          originCity: 'Ho Chi Minh City',
          destination: 'DAD',
          destinationCity: 'Da Nang',
          departureTime: '2026-12-30T08:00:00Z',
          arrivalTime: '2026-12-30T09:20:00Z',
          durationMinutes: 80,
          stops: 0,
          totalPrice: 1850000,
          currency: 'VND',
          seat: { code: '12A', type: 'Standard' },
          passenger: { fullName: 'Duc Nguyen', email: 'duc@nomadix.app' },
          status: 'CONFIRMED',
        },
      ],
      bookedHotels: [
        {
          id: 'bk-pg-htl-1',
          voucherNumber: 'NX-HTL-8812',
          hotelName: 'Vinpearl Resort & Spa',
          city: 'Da Nang',
          checkIn: '2026-12-30',
          checkOut: '2027-01-02',
          nights: 3,
          rooms: 1,
          guests: 2,
          totalPrice: 5550000,
          currency: 'VND',
          status: 'CONFIRMED',
        },
      ],
    });

    const postSpy = jest
      .spyOn(apiClient, 'post')
      .mockResolvedValue({ ticket: { id: 'bk-pg-flt-2' }, stay: { id: 'bk-pg-htl-2' } });

    expect(typeof useBookingStore.getState().fetchBookings).toBe('function');
    await useBookingStore.getState().fetchBookings();

    expect(getSpy).toHaveBeenCalledWith('/bookings');
    expect(useBookingStore.getState().bookedTickets).toHaveLength(1);
    expect(useBookingStore.getState().bookedTickets[0].pnr).toBe('NX7741');
    expect(useBookingStore.getState().bookedHotels).toHaveLength(1);
    expect(useBookingStore.getState().bookedHotels[0].voucherNumber).toBe('NX-HTL-8812');

    // Booking on Mobile should persist to backend POST /bookings/flights & /bookings/hotels
    useBookingStore.getState().bookFlightSandbox(
      {
        id: 'flt-mob-1',
        airlineCode: 'VJ',
        airlineName: 'VietJet Air',
        flightNumber: 'VJ-118',
        origin: 'HAN',
        destination: 'SGN',
        departureTime: '2026-12-31T10:00:00Z',
        arrivalTime: '2026-12-31T12:10:00Z',
        durationMinutes: 130,
        stops: 0,
        price: { amount: 1450000, currency: 'VND' },
      },
      { fullName: 'Duc Nguyen', email: 'duc@nomadix.app' }
    );

    expect(postSpy).toHaveBeenCalledWith(
      '/bookings/flights',
      expect.objectContaining({
        totalAmount: 1450000,
      })
    );
  });
});
