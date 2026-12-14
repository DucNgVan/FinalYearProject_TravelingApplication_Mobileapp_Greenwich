import apiClient from '../../../src/api/client';
import { useAuthStore } from '../../../src/stores/auth.store';
import { useItineraryStore } from '../../../src/stores/itinerary.store';
import { useNotificationStore } from '../../../src/stores/notification.store';
import {
  saveOfflineTripsSnapshot,
  loadOfflineTripsSnapshot,
  clearAllOfflineCaches,
} from '../../../src/utils/offlineCache.util';
import {
  requestExpoPushTokenSafe,
  isValidExpoPushToken,
} from '../../../src/utils/pushNotifications.util';

describe('TD-126 RED: Offline Read-Only Itinerary Cache & Native Expo Push Registration', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    await clearAllOfflineCaches();
    useAuthStore.setState({
      user: { id: 'u-offline-1', fullName: 'Minh Explorer', email: 'minh@nomadix.app' },
      isAuthenticated: true,
      accessToken: 'tok-offline-1',
    });
    useItineraryStore.setState({
      trips: [],
      currentTrip: null,
      isLoading: false,
      error: null,
      isOfflineSnapshot: false,
      lastSyncedAt: null,
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('RED-FE-OFFLINE-01: offlineCache.util persists user-scoped trip snapshots and isolates different accounts', async () => {
    await saveOfflineTripsSnapshot('u-offline-1', [
      { id: 'trip-cached-1', title: 'Da Nang Offline Trip', destinationCity: 'Da Nang', days: [] },
    ]);

    const ownSnapshot = await loadOfflineTripsSnapshot('u-offline-1');
    const otherSnapshot = await loadOfflineTripsSnapshot('u-other-user');

    expect(ownSnapshot).toBeTruthy();
    expect(ownSnapshot.trips).toHaveLength(1);
    expect(ownSnapshot.trips[0].title).toBe('Da Nang Offline Trip');
    expect(ownSnapshot.savedAt).toBeTruthy();
    expect(otherSnapshot).toBeNull();
  });

  test('RED-FE-OFFLINE-02: itineraryStore.fetchTrips hydrates cached read-only trips and sets isOfflineSnapshot=true when backend is unreachable', async () => {
    // 1. Online fetch succeeds -> caches snapshot
    jest.spyOn(apiClient, 'get').mockResolvedValueOnce({
      itineraries: [
        { id: 'trip-sync-1', title: 'Kyoto Autumn Plan', destinationCity: 'Kyoto', days: [] },
      ],
    });

    await useItineraryStore.getState().fetchTrips();
    expect(useItineraryStore.getState().isOfflineSnapshot).toBe(false);
    expect(useItineraryStore.getState().lastSyncedAt).toBeTruthy();

    // 2. Reset in-memory trips then simulate network outage
    useItineraryStore.setState({ trips: [], currentTrip: null });
    jest.spyOn(apiClient, 'get').mockRejectedValueOnce(new Error('Network Error'));

    const hydrated = await useItineraryStore.getState().fetchTrips();
    expect(hydrated).toHaveLength(1);
    expect(hydrated[0].title).toBe('Kyoto Autumn Plan');
    expect(useItineraryStore.getState().isOfflineSnapshot).toBe(true);
  });

  test('RED-FE-OFFLINE-03: authStore.logout() wipes persisted offline trip snapshots for privacy hygiene', async () => {
    await saveOfflineTripsSnapshot('u-offline-1', [
      { id: 'trip-secret-1', title: 'Secret Private Trip' },
    ]);

    useAuthStore.getState().logout();
    // Wait microtask queue for async wipe
    await new Promise((r) => setTimeout(r, 10));

    const remaining = await loadOfflineTripsSnapshot('u-offline-1');
    expect(remaining).toBeNull();
  });

  test('RED-FE-OFFLINE-04: pushNotifications.util validates Expo tokens and notificationStore registers/unregisters push tokens via API', async () => {
    expect(isValidExpoPushToken('ExponentPushToken[abc123XYZ]')).toBe(true);
    expect(isValidExpoPushToken('invalid-token')).toBe(false);

    const safeToken = await requestExpoPushTokenSafe();
    expect(safeToken === null || typeof safeToken === 'string').toBe(true);

    const postSpy = jest.spyOn(apiClient, 'post').mockResolvedValueOnce({
      token: 'ExponentPushToken[MobileDevice001]',
      platform: 'ios',
    });
    const delSpy = jest.spyOn(apiClient, 'delete').mockResolvedValueOnce({ removed: true });

    const reg = await useNotificationStore
      .getState()
      .registerPushToken('ExponentPushToken[MobileDevice001]', 'ios');
    expect(postSpy).toHaveBeenCalledWith(
      '/notifications/push-token',
      expect.objectContaining({
        token: 'ExponentPushToken[MobileDevice001]',
        platform: 'ios',
      })
    );
    expect(reg.registered).toBe(true);
    expect(useNotificationStore.getState().registeredPushToken).toBe(
      'ExponentPushToken[MobileDevice001]'
    );

    await useNotificationStore.getState().unregisterPushToken();
    expect(delSpy).toHaveBeenCalledWith(
      '/notifications/push-token',
      expect.objectContaining({
        data: { token: 'ExponentPushToken[MobileDevice001]' },
      })
    );
    expect(useNotificationStore.getState().registeredPushToken).toBeNull();
  });
});
