import React from 'react';
import { render, fireEvent, waitFor, act } from '@testing-library/react-native';
import apiClient from '../../src/api/client';
import MultiAgentLoadingOverlay from '../../src/components/plan/MultiAgentLoadingOverlay';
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

describe('TD-99 TDD RED: Full-Screen Multi-Agent Loading Overlay & Rich Timing/Transit Integration', () => {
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

  test('RED-FE-MA-LOAD-01: MultiAgentLoadingOverlay renders 5 live agent stages + destination city when visible and returns null when hidden', () => {
    const hidden = render(<MultiAgentLoadingOverlay visible={false} city="Da Nang" />);
    expect(hidden.queryByTestId('multi-agent-loading-overlay')).toBeNull();

    const shown = render(<MultiAgentLoadingOverlay visible={true} city="Da Nang" />);
    expect(shown.getByTestId('multi-agent-loading-overlay')).toBeTruthy();
    expect(shown.getByText(/Da Nang/i)).toBeTruthy();
    expect(shown.getByText(/Discovery & Ranking Agent/i)).toBeTruthy();
    expect(shown.getByText(/Geo-Route Optimizer/i)).toBeTruthy();
    expect(shown.getByText(/Critic Verifier/i)).toBeTruthy();
  });

  test('RED-FE-MA-LOAD-02: PlanScreen displays MultiAgentLoadingOverlay while generating and persists startTime, endTime, durationMinutes, bestTimeToVisit & real transitToNext', async () => {
    let resolveMultiAgent;
    const pendingMultiAgent = new Promise((resolve) => {
      resolveMultiAgent = resolve;
    });

    apiClient.post.mockImplementation((url) => {
      if (url === '/places/multi-agent-plan') {
        return pendingMultiAgent;
      }
      return Promise.resolve({ itinerary: null });
    });

    const { getByTestId, queryByTestId } = render(<PlanScreen />);

    fireEvent.press(getByTestId('saved-trips-create-new-btn'));
    fireEvent.press(getByTestId('trending-destination-danang'));
    fireEvent.press(getByTestId('when-next-btn'));
    fireEvent.press(getByTestId('preferences-next-btn'));
    fireEvent.press(getByTestId('spots-continue-btn'));
    fireEvent.press(getByTestId('stay-continue-btn'));
    fireEvent.press(getByTestId('invite-share-view-plan-btn'));

    // While AI Agents are searching & ranking, full-screen loading overlay must be visible
    await waitFor(
      () => {
        expect(getByTestId('multi-agent-loading-overlay')).toBeTruthy();
      },
      { timeout: 5000 }
    );

    // Resolve Multi-Agent response with rich timing, bestTimeToVisit, rankScore & real transit
    await act(async () => {
      resolveMultiAgent({
        source: 'MULTI_AGENT_AI',
        tripTitle: 'Da Nang AI Ranked & Optimized Route',
        city: 'Đà Nẵng',
        daysCount: 3,
        days: [
          {
            dayNumber: 1,
            dayIndex: 1,
            title: 'Son Tra & Riverside Gems',
            distanceKm: 7.4,
            items: [
              {
                id: 'ai-disc-1',
                title: 'Linh Ung Pagoda',
                name: 'Linh Ung Pagoda',
                category: 'Sights',
                lat: 16.1003,
                lng: 108.2777,
                timeSlot: 'MORNING',
                startTime: '08:30',
                endTime: '10:00',
                duration: '1.5h',
                durationMinutes: 90,
                bestTimeToVisit: 'MORNING',
                bestTimeReason: 'Cool breeze and panoramic morning bay views',
                rankScore: 9.7,
                estimatedCost: 0,
                notes: 'Top ranked scenic viewpoint',
                transitToNext: { mode: 'DRIVING', distanceKm: 7.4, durationMinutes: 16 },
              },
            ],
          },
        ],
        tips: ['Visit Linh Ung before 10:00 for clear views'],
        critique: { passed: true, issues: [], totalEstimatedCost: 0 },
        trace: [{ step: 'OPEN_WORLD_DISCOVERY', discoveredCount: 15 }],
      });
    });

    await waitFor(
      () => {
        expect(queryByTestId('multi-agent-loading-overlay')).toBeNull();
        const saved = useItineraryStore.getState().trips[0];
        expect(saved?.days?.[0]?.distanceKm).toBe(7.4);
      },
      { timeout: 5000 }
    );

    const saved = useItineraryStore.getState().trips[0];
    expect(saved.days[0].items[0]).toMatchObject({
      startTime: '08:30',
      endTime: '10:00',
      durationMinutes: 90,
      bestTimeToVisit: 'MORNING',
      rankScore: 9.7,
      transitToNext: { mode: 'DRIVING', distanceKm: 7.4, durationMinutes: 16 },
    });
  });
});
