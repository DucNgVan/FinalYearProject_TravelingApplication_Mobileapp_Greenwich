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

describe('TD-100 TDD RED: Trip Pace Selector & Anchor Points in Trip Wizard', () => {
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

  test('RED-FE-PACE-01: Step 3 allows choosing Trip Pace (RELAXED/BALANCED/PACKED) + Anchor Points and forwards them to /places/multi-agent-plan', async () => {
    apiClient.post.mockImplementation((url) => {
      if (url === '/places/multi-agent-plan') {
        return Promise.resolve({
          source: 'MULTI_AGENT_AI',
          tripTitle: 'Balanced Da Nang Closed Loop',
          city: 'Đà Nẵng',
          daysCount: 3,
          days: [
            {
              dayNumber: 1,
              dayIndex: 1,
              title: 'Coastal Loop',
              distanceKm: 11.2,
              startPoint: { name: 'Da Nang City Center', lat: 16.0544, lng: 108.2022, isHotel: false },
              endPoint: { name: 'Da Nang City Center', lat: 16.0544, lng: 108.2022, isHotel: false },
              items: [
                {
                  id: 's1',
                  name: 'My Khe Beach',
                  category: 'Nature',
                  lat: 16.0596,
                  lng: 108.2478,
                  timeSlot: 'MORNING',
                  startTime: '08:30',
                  endTime: '10:00',
                  durationMinutes: 90,
                  bufferMinutes: 20,
                },
              ],
            },
          ],
          critique: { passed: true, issues: [], totalEstimatedCost: 0 },
          trace: [],
        });
      }
      return Promise.resolve({ itinerary: null });
    });

    const { getByTestId } = render(<PlanScreen />);

    fireEvent.press(getByTestId('saved-trips-create-new-btn'));
    fireEvent.press(getByTestId('trending-destination-danang'));
    fireEvent.press(getByTestId('when-next-btn'));

    // Step 3: Select RELAXED pace & enter fixed-time Anchor Point
    fireEvent.press(getByTestId('wizard-pace-relaxed'));
    fireEvent.changeText(
      getByTestId('wizard-anchor-input'),
      'Check-in Hotel 14:00, AO Show 19:30'
    );

    fireEvent.press(getByTestId('preferences-next-btn'));
    fireEvent.press(getByTestId('spots-continue-btn'));
    fireEvent.press(getByTestId('stay-continue-btn'));
    fireEvent.press(getByTestId('invite-share-view-plan-btn'));

    await waitFor(
      () => {
        const call = apiClient.post.mock.calls.find((c) => c[0] === '/places/multi-agent-plan');
        expect(call).toBeTruthy();
        expect(call[1].tripPace).toBe('RELAXED');
        expect(Array.isArray(call[1].anchorPoints)).toBe(true);
        expect(call[1].anchorPoints.length).toBeGreaterThanOrEqual(2);
        expect(call[1].anchorPoints[0]).toMatchObject({ time: '14:00' });
        expect(call[1].anchorPoints[1]).toMatchObject({ time: '19:30' });
      },
      { timeout: 5000 }
    );
  });
});
