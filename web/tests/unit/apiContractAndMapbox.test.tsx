import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import apiClient from '../../src/api/client';
import FlightsPage from '../../src/pages/booking/FlightsPage';
import HotelsPage from '../../src/pages/booking/HotelsPage';
import MapboxRouteMap, {
  extractStopCoords,
  fetchRoadRouteGeometry,
  snapPolylineToStops,
} from '../../src/components/map/MapboxRouteMap';
import { useBookingStore } from '../../src/stores/booking.store';
import { useCurrencyStore } from '../../src/stores/currency.store';
import { useSupportStore } from '../../src/stores/support.store';
import { useExpenseStore } from '../../src/stores/expense.store';
import { useItineraryStore } from '../../src/stores/itinerary.store';
import { usePlacesStore } from '../../src/stores/places.store';
import { useAuthStore } from '../../src/stores/auth.store';

describe('TD-129 RED: Web API Contract Parity (Flights, Hotels, Currency, Support, Expenses, Packing, Places) & MongoDB Mapbox Coords', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({
      user: { id: 'u-fix-1', fullName: 'Duc Nguyen', email: 'duc@nomadix.app' },
      isAuthenticated: true,
      accessToken: 'tok-fix',
    });
  });

  it('RED-WEB-FIX-01: FlightsPage sends passengers (never adults/returnDate) and HotelsPage sends guests (never adults)', () => {
    const searchFlightsMock = vi.fn().mockResolvedValue([]);
    const searchHotelsMock = vi.fn().mockResolvedValue([]);
    useBookingStore.setState({
      flights: [],
      hotels: [],
      searchFlights: searchFlightsMock,
      searchHotels: searchHotelsMock,
    });

    const { unmount } = render(
      <MemoryRouter>
        <FlightsPage />
      </MemoryRouter>
    );
    fireEvent.click(screen.getByText('Search Flights'));
    expect(searchFlightsMock).toHaveBeenCalledTimes(1);
    const flightParams = searchFlightsMock.mock.calls[0][0];
    expect(flightParams).toHaveProperty('passengers');
    expect(flightParams).not.toHaveProperty('adults');
    expect(flightParams).not.toHaveProperty('returnDate');
    unmount();

    render(
      <MemoryRouter>
        <HotelsPage />
      </MemoryRouter>
    );
    fireEvent.click(screen.getByText('Search Stays'));
    expect(searchHotelsMock).toHaveBeenCalledTimes(1);
    const hotelParams = searchHotelsMock.mock.calls[0][0];
    expect(hotelParams).toHaveProperty('guests');
    expect(hotelParams).not.toHaveProperty('adults');
  });

  it('RED-WEB-FIX-02: MapboxRouteMap extracts MongoDB stop.location.coordinates.{lat,lng} and displays mapped stop count', () => {
    const mongoStop = {
      id: 'st-mongo-1',
      name: 'My Khe Beach',
      category: 'beaches',
      location: {
        name: 'My Khe Beach',
        address: 'Da Nang',
        coordinates: { lat: 16.0592, lng: 108.2465 },
      },
    };

    const coords = extractStopCoords(mongoStop);
    expect(coords).toEqual({ lat: 16.0592, lng: 108.2465 });

    render(
      <MapboxRouteMap
        days={[{ dayNumber: 1, distanceKm: 4.1, items: [mongoStop] }]}
        selectedDayNumber={1}
        destinationCity="Đà Nẵng"
      />
    );
    expect(screen.getByText(/1 mapped stops/i)).toBeInTheDocument();
  });

  it('RED-WEB-FIX-03: All stores call exact Express backend endpoints (/currency/latest, /support/tickets/my, /debts, /packing-list/:id/toggle, /collaborators/:uid/status, /places/search)', async () => {
    const getSpy = vi.spyOn(apiClient, 'get').mockResolvedValue({} as never);
    const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValue({} as never);
    const patchSpy = vi.spyOn(apiClient, 'patch').mockResolvedValue({} as never);

    await useCurrencyStore.getState().fetchRates();
    expect(getSpy).toHaveBeenCalledWith('/currency/latest', { params: { base: 'USD' } });

    await useSupportStore.getState().fetchTickets();
    expect(getSpy).toHaveBeenCalledWith('/support/tickets/my');

    await useExpenseStore.getState().fetchTripExpenses('trip-1');
    expect(getSpy).toHaveBeenCalledWith('/trips/trip-1/debts');
    expect(getSpy).toHaveBeenCalledWith('/trips/trip-1/debts/settlement-plan');

    await useExpenseStore
      .getState()
      .recordSettlement('trip-1', { fromUserId: 'u2', toUserId: 'u1', amount: 100000 });
    expect(postSpy).toHaveBeenCalledWith(
      '/trips/trip-1/debts/settle',
      expect.objectContaining({ amount: 100000 })
    );

    await useItineraryStore.getState().togglePackingItem('trip-1', 'pk-1', true);
    expect(patchSpy).toHaveBeenCalledWith('/itineraries/trip-1/packing-list/pk-1/toggle', {
      checked: true,
    });

    await useItineraryStore.getState().respondToInvite('trip-1', 'ACCEPTED');
    expect(patchSpy).toHaveBeenCalledWith('/itineraries/trip-1/collaborators/u-fix-1/status', {
      status: 'ACCEPTED',
    });

    await usePlacesStore.getState().searchCitySpots('Da Nang');
    expect(getSpy).toHaveBeenCalledWith('/places/search', { params: { city: 'Da Nang' } });
  });

  it('RED-WEB-MAP-ROAD-01: fetchRoadRouteGeometry fetches real street routing via Mapbox Directions API, falls back to OSRM, and snaps polyline to stop pins', async () => {
    const stops = [
      { lng: 108.2633, lat: 16.0033 },
      { lng: 108.227, lat: 16.061 },
      { lng: 108.2465, lat: 16.0592 },
    ];
    const roadCoords: [number, number][] = [
      [108.263, 16.003],
      [108.245, 16.032],
      [108.2272, 16.0609],
      [108.2462, 16.0591],
    ];

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        routes: [{ geometry: { coordinates: roadCoords } }],
      }),
    });

    const result = await fetchRoadRouteGeometry(stops, 'pk.test-token', fetchMock as unknown as typeof fetch);
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('api.mapbox.com/directions/v5/mapbox/driving/108.2633,16.0033;108.227,16.061;108.2465,16.0592')
    );
    expect(result[0]).toEqual([108.2633, 16.0033]);
    expect(result[result.length - 1]).toEqual([108.2465, 16.0592]);

    const snapped = snapPolylineToStops(
      [
        [108.26, 16.0],
        [108.24, 16.05],
      ],
      stops
    );
    expect(snapped[0]).toEqual([108.2633, 16.0033]);
    expect(snapped[snapped.length - 1]).toEqual([108.2465, 16.0592]);

    // OSRM fallback when Mapbox Directions fails
    const osrmFallbackFetch = vi
      .fn()
      .mockResolvedValueOnce({ ok: false })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ routes: [{ geometry: { coordinates: roadCoords } }] }),
      });
    const fallbackRes = await fetchRoadRouteGeometry(
      stops,
      'pk.test-token',
      osrmFallbackFetch as unknown as typeof fetch
    );
    expect(osrmFallbackFetch).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('router.project-osrm.org/route/v1/driving/')
    );
    expect(fallbackRes.length).toBeGreaterThanOrEqual(4);
  });
});
