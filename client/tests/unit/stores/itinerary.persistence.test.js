import apiClient from '../../../src/api/client';
import { useItineraryStore } from '../../../src/stores/itinerary.store';
import { useAuthStore } from '../../../src/stores/auth.store';

jest.mock('../../../src/api/client', () => ({
  __esModule: true,
  default: {
    get: jest.fn(),
    post: jest.fn(),
    put: jest.fn(),
    patch: jest.fn(),
    delete: jest.fn(),
  },
  setAuthToken: jest.fn(),
  clearAuthToken: jest.fn(),
}));

describe('TD-98 TDD RED: Itinerary Persistence Across Logout/Relogin', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useItineraryStore.setState({
      trips: [],
      currentTrip: null,
      isLoading: false,
      error: null,
    });
    useAuthStore.setState({
      user: { id: 'user-abc', email: 'duc@nomadix.vn', fullName: 'Nguyen Van Duc' },
      accessToken: 'jwt-token',
      refreshToken: 'refresh-token',
      isAuthenticated: true,
      isGuest: false,
    });
  });

  test('RED-FE-ITIN-01: authStore.logout clears itineraryStore trips, and fetchTrips hydrates persisted MongoDB trips on relogin', async () => {
    useItineraryStore.setState({
      trips: [
        {
          id: '675700000000000000000001',
          title: 'Da Nang Expedition',
          destinationCity: 'Da Nang',
        },
      ],
      currentTrip: { id: '675700000000000000000001', title: 'Da Nang Expedition' },
    });

    // 1. Logout must wipe trips & currentTrip so previous user's plans don't leak
    useAuthStore.getState().logout();
    expect(useItineraryStore.getState().trips).toEqual([]);
    expect(useItineraryStore.getState().currentTrip).toBeNull();

    // 2. Relogin & fetchTrips restores saved MongoDB trips with id + aiAgentMeta
    apiClient.get.mockResolvedValueOnce({
      itineraries: [
        {
          _id: '675700000000000000000001',
          id: '675700000000000000000001',
          title: 'Da Nang Expedition',
          destinationCity: 'Da Nang',
          aiAgentMeta: { source: 'MULTI_AGENT_AI', critiquePassed: true },
          days: [{ dayNumber: 1, items: [{ id: 's1', name: 'Dragon Bridge' }] }],
        },
      ],
    });

    const restored = await useItineraryStore.getState().fetchTrips();
    expect(apiClient.get).toHaveBeenCalledWith('/itineraries');
    expect(restored).toHaveLength(1);
    expect(useItineraryStore.getState().trips).toHaveLength(1);
    expect(useItineraryStore.getState().trips[0].id).toBe('675700000000000000000001');
    expect(useItineraryStore.getState().trips[0].aiAgentMeta.source).toBe('MULTI_AGENT_AI');
  });
});
