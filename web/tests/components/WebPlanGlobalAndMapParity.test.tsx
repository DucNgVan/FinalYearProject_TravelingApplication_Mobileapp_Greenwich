import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import TripWizardModal from '../../src/components/plan/TripWizardModal';
import MapboxRouteMap from '../../src/components/map/MapboxRouteMap';
import { usePlacesStore } from '../../src/stores/places.store';
import { useItineraryStore } from '../../src/stores/itinerary.store';

describe('TDD RED (TD-160): Web TripWizard Global City Search, Exact Multi-Agent Payload & Map Pins/Routes Parity', () => {
  let searchGlobalCitiesMock: ReturnType<typeof vi.fn>;
  let searchCitySpotsMock: ReturnType<typeof vi.fn>;
  let generateMultiAgentPlanMock: ReturnType<typeof vi.fn>;
  let createTripMock: ReturnType<typeof vi.fn>;

  const reykjavikDays = [
    {
      dayNumber: 1,
      title: 'Day 1 • Reykjavik Landmarks',
      distanceKm: 6.4,
      items: [
        {
          id: 'rk-1',
          name: 'Hallgrimskirkja',
          category: 'Culture',
          lat: 64.1417,
          lng: -21.9266,
          startTime: '09:00',
          endTime: '10:30',
        },
        {
          id: 'rk-2',
          name: 'Harpa Concert Hall',
          category: 'Sights',
          lat: 64.1504,
          lng: -21.9326,
          startTime: '11:00',
          endTime: '12:30',
        },
      ],
    },
  ];

  beforeEach(() => {
    vi.restoreAllMocks();
    searchGlobalCitiesMock = vi.fn().mockResolvedValue([
      {
        id: 'city-reykjavik-is',
        name: 'Reykjavik',
        country: 'Iceland',
        countryCode: 'IS',
        flag: '🇮🇸',
        lat: 64.1466,
        lng: -21.9426,
      },
    ]);
    searchCitySpotsMock = vi.fn().mockResolvedValue([
      {
        id: 'rk-1',
        name: 'Hallgrimskirkja',
        category: 'Culture',
        lat: 64.1417,
        lng: -21.9266,
        coordinates: { lat: 64.1417, lng: -21.9266 },
      },
    ]);
    generateMultiAgentPlanMock = vi.fn().mockResolvedValue({
      days: reykjavikDays,
      source: 'MULTI_AGENT_AI',
      aiAgentMeta: { source: 'MULTI_AGENT_AI' },
    });
    createTripMock = vi.fn().mockImplementation(async (payload) => ({
      id: 'trip-rk-1',
      ...payload,
    }));

    usePlacesStore.setState({
      spots: [
        {
          id: 'rk-1',
          name: 'Hallgrimskirkja',
          category: 'Culture',
          lat: 64.1417,
          lng: -21.9266,
          coordinates: { lat: 64.1417, lng: -21.9266 },
        } as any,
      ],
      cities: [],
      isSearchingCities: false,
      isLoadingSpots: false,
      isPlanningAi: false,
      activePlanningCity: '',
      error: null,
      searchGlobalCities: searchGlobalCitiesMock,
      searchCitySpots: searchCitySpotsMock,
      generateMultiAgentPlan: generateMultiAgentPlanMock,
    } as any);

    useItineraryStore.setState({
      createTrip: createTripMock,
    } as any);
  });

  it('RED-WEB-GLOB-01: Searches any global city, sends canonical daysCount + parsed anchor objects + GPS coords to multi-agent AI, and renders map pins & polyline', async () => {
    const onCreated = vi.fn();
    render(<TripWizardModal visible={true} onClose={vi.fn()} onCreated={onCreated} />);

    // Step 1: Global city search autocomplete
    const cityInput = screen.getByTestId('web-city-search-input');
    fireEvent.change(cityInput, { target: { value: 'Reykjavik' } });

    await waitFor(() => {
      expect(searchGlobalCitiesMock).toHaveBeenCalledWith('Reykjavik');
    });

    const suggestion = await screen.findByTestId('web-city-option-Reykjavik');
    fireEvent.click(suggestion);

    // Next -> Step 2 (Stay) -> Step 3 (Squad/Pace/Vibes/Anchors)
    fireEvent.click(screen.getByText(/Next Step/i));
    fireEvent.click(screen.getByText(/Next Step/i));

    // Step 3 must include Vibe/Interest chips & Anchor input
    expect(screen.getByTestId('web-vibe-chip-Food')).toBeTruthy();
    const anchorInput = screen.getByPlaceholderText(/Dragon Bridge 20:00|Check-in 14:00/i);
    fireEvent.change(anchorInput, { target: { value: 'Northern Lights 21:00' } });

    // Next -> Step 4 (Spots) -> Step 5 (Launch)
    fireEvent.click(screen.getByText(/Next Step/i));
    fireEvent.click(screen.getByText(/Next Step/i));

    fireEvent.click(screen.getByText(/Generate with 5-Agent AI/i));

    await waitFor(() => {
      expect(generateMultiAgentPlanMock).toHaveBeenCalledTimes(1);
    });

    const aiPayload = generateMultiAgentPlanMock.mock.calls[0][0];
    // Must send canonical `daysCount` (not broken `days`-only payload)
    expect(aiPayload.daysCount).toBe(3);
    expect(aiPayload.city).toBe('Reykjavik');
    expect(aiPayload.cityCoords).toEqual({ lat: 64.1466, lng: -21.9426 });
    // Anchor points MUST be structured objects matching Zod AnchorPointSchema
    expect(aiPayload.anchorPoints).toEqual([
      expect.objectContaining({ title: 'Northern Lights', dayNumber: 1, time: '21:00' }),
    ]);

    await waitFor(() => {
      expect(createTripMock).toHaveBeenCalledTimes(1);
    });
    const savedTrip = createTripMock.mock.calls[0][0];
    expect(savedTrip.days[0].items[0].coordinates).toEqual({ lat: 64.1417, lng: -21.9266 });
    expect(savedTrip.days[0].items[0].location?.coordinates).toEqual({ lat: 64.1417, lng: -21.9266 });
    expect(savedTrip.days[0].items[0].transitToNext?.distanceKm).toBeGreaterThan(0);

    // MapboxRouteMap renders mapped pins and polyline route for the generated Reykjavik stops
    const { container } = render(
      <MapboxRouteMap
        days={savedTrip.days}
        selectedDayNumber={1}
        destinationCity="Reykjavik"
      />
    );
    expect(screen.getByText(/2 mapped stops/i)).toBeTruthy();
    expect(container.querySelector('polyline')).toBeTruthy();
    expect(container.querySelectorAll('circle').length).toBeGreaterThanOrEqual(2);
  });
});
