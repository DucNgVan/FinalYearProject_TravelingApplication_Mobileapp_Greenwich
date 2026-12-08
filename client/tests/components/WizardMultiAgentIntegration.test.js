import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import apiClient from '../../src/api/client';
import PlanScreen from '../../src/screens/plan/PlanScreen';
import { usePlacesStore } from '../../src/stores/places.store';
import { useItineraryStore } from '../../src/stores/itinerary.store';
import { useThemeStore } from '../../src/stores/theme.store';

jest.mock('../../src/api/client', () => ({
  __esModule: true,
  default: {
    get: jest.fn(() => Promise.resolve([])),
    post: jest.fn(),
  },
}));

describe('TD-97 TDD RED: Unified Trip Wizard -> 5-Agent Multi-Agent Planner Workflow', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useThemeStore.getState().setThemeMode('light');
    usePlacesStore.getState().reset();
    useItineraryStore.setState({
      trips: [],
      currentTrip: null,
      isLoading: false,
      error: null,
    });
  });

  test('RED-FE-MA-WIZ-01: PlanScreen removes standalone AI Agent button and runs 5-Agent Multi-Agent Planner directly from Trip Wizard completion', async () => {
    apiClient.post.mockImplementation((url) => {
      if (url === '/places/multi-agent-plan') {
        return Promise.resolve({
          source: 'MULTI_AGENT_AI',
          tripTitle: 'Da Nang 3-Day Multi-Agent Expedition',
          city: 'Đà Nẵng',
          daysCount: 3,
          budgetPlan: { totalBudget: 2000000, currency: 'VND' },
          days: [
            {
              dayNumber: 1,
              dayIndex: 1,
              title: 'Coastal Icons',
              items: [
                {
                  id: 'spot-dragon-bridge',
                  title: 'Dragon Bridge',
                  name: 'Dragon Bridge',
                  category: 'Sights',
                  lat: 16.0611,
                  lng: 108.2273,
                  timeSlot: 'MORNING',
                  duration: '1.5h',
                  estimatedCost: 0,
                  notes: 'AI optimized riverside start',
                },
              ],
            },
          ],
          tips: ['Carry light rain gear'],
          critique: { passed: true, issues: [], totalEstimatedCost: 0 },
          trace: [
            { step: 'PARALLEL_RESEARCH', placesFound: 14, weatherDays: 3 },
            { step: 'SYNTH_CRITIC_V1', passed: true, issues: [] },
          ],
        });
      }
      return Promise.resolve({ itinerary: null });
    });

    const { queryByTestId, getByTestId } = render(<PlanScreen />);

    // 1. Standalone duplicate AI Agent button must be removed — unified single Trip Wizard flow
    expect(queryByTestId('plan-open-multi-agent-btn')).toBeNull();

    // 2. Open the unified Trip Wizard (+ New Trip) and complete the Wizard workflow
    fireEvent.press(getByTestId('saved-trips-create-new-btn'));
    fireEvent.press(getByTestId('trending-destination-danang'));
    fireEvent.press(getByTestId('when-next-btn'));
    fireEvent.press(getByTestId('preferences-next-btn'));
    fireEvent.press(getByTestId('spots-continue-btn'));
    fireEvent.press(getByTestId('stay-continue-btn'));
    fireEvent.press(getByTestId('invite-share-view-plan-btn'));

    // 3. Completing Wizard must invoke POST /places/multi-agent-plan with full Wizard context
    await waitFor(() => {
      expect(apiClient.post).toHaveBeenCalledWith(
        '/places/multi-agent-plan',
        expect.objectContaining({
          city: expect.any(String),
          daysCount: expect.any(Number),
          budgetPerPerson: expect.any(Number),
          travelMode: expect.stringMatching(/solo|group/),
          selectedSpots: expect.any(Array),
        }),
        expect.any(Object)
      );
    });

    // 4. Generated Multi-Agent itinerary must be persisted into useItineraryStore with aiAgentMeta
    await waitFor(() => {
      const savedTrips = useItineraryStore.getState().trips;
      expect(savedTrips.length).toBeGreaterThanOrEqual(1);
      expect(savedTrips[0].aiAgentMeta).toEqual(
        expect.objectContaining({
          source: 'MULTI_AGENT_AI',
          critiquePassed: true,
        })
      );
    });
  });
});
