import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import PlanScreen from '../../src/screens/plan/PlanScreen';
import TripMemoriesTab from '../../src/components/plan/TripMemoriesTab';
import { useItineraryStore } from '../../src/stores/itinerary.store';
import { useAuthStore } from '../../src/stores/auth.store';
import { useThemeStore } from '../../src/stores/theme.store';
import { useMemoryStore } from '../../src/stores/memory.store';

jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
  requestMediaLibraryPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
  launchCameraAsync: jest.fn(async () => ({
    canceled: false,
    assets: [{ uri: 'file:///mock/danang-checkin.jpg' }],
  })),
  launchImageLibraryAsync: jest.fn(async () => ({
    canceled: false,
    assets: [{ uri: 'file:///mock/danang-gallery.jpg' }],
  })),
}));

jest.mock('expo-location', () => ({
  requestForegroundPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
  getCurrentPositionAsync: jest.fn(async () => ({
    coords: { latitude: 16.0984, longitude: 108.2775 },
  })),
  reverseGeocodeAsync: jest.fn(async () => [
    { name: 'Sơn Trà Marina', street: 'Hoàng Sa', city: 'Da Nang', country: 'Vietnam' },
  ]),
}));

describe('TD-81 / TD-106: PlanScreen 3-Tab Structure (Itinerary+StopPhotos, Expenses, Manage) & Memories Capture', () => {
  const sampleTrip = {
    id: 'trip-4tab-1',
    title: 'Đà Nẵng Chill Trip',
    destinationCity: 'Da Nang',
    days: [
      {
        dayIndex: 1,
        items: [
          { id: 's1', name: 'Sơn Trà Marina', lat: 16.0984, lng: 108.2775, category: 'Cafe' },
        ],
      },
    ],
    collaborators: [{ userId: 'u1', fullName: 'Đức Nguyễn', role: 'OWNER', status: 'ACCEPTED' }],
  };

  beforeEach(() => {
    useThemeStore.getState().setThemeMode('light');
    useAuthStore.setState({
      user: { id: 'u1', fullName: 'Đức Nguyễn', email: 'abc@gmail.com' },
      isAuthenticated: true,
    });
    useItineraryStore.setState({
      trips: [sampleTrip],
      currentTrip: sampleTrip,
      fetchTrips: jest.fn(),
    });
    useMemoryStore.setState({ memoriesByTrip: {}, isLoading: false });
  });

  test('RED-PLAN-4TAB-01: Displays clean 3-tab bar (Itinerary, Expenses, Manage) with Map toggle & inline Stop Photo Check-In inside Itinerary', () => {
    const { getByTestId, queryByTestId, getByText } = render(<PlanScreen />);

    expect(getByTestId('plan-subtab-itinerary')).toBeTruthy();
    expect(getByTestId('plan-subtab-expenses')).toBeTruthy();
    expect(getByTestId('plan-subtab-squad')).toBeTruthy();
    expect(queryByTestId('plan-subtab-memories')).toBeNull();
    expect(getByText(/Manage/i)).toBeTruthy();

    // Tapping Stop Photo button opens StopMemoryModal directly from Itinerary
    fireEvent.press(getByTestId('itinerary-stop-photo-btn-s1'));
    expect(getByTestId('stop-memory-modal')).toBeTruthy();
    fireEvent.press(getByTestId('stop-memory-close-btn'));

    // Map toggle button sits inside Itinerary tab and switches to interactive map view
    const mapToggleBtn = getByTestId('itinerary-toggle-map-btn');
    expect(mapToggleBtn).toBeTruthy();
    fireEvent.press(mapToggleBtn);
    expect(getByTestId('itinerary-route-map-container')).toBeTruthy();

    // Dedicated Chat tab inside Trip Details shows full-height Private Squad Chat
    fireEvent.press(getByTestId('plan-subtab-chat'));
    expect(getByTestId('trip-squad-chat-card')).toBeTruthy();

    // Manage tab shows members & shared packing checklist cleanly without chat clutter
    fireEvent.press(getByTestId('plan-subtab-squad'));
    expect(getByTestId('shared-packing-checklist')).toBeTruthy();
    expect(getByText(/Squad Members/i)).toBeTruthy();
  });

  test('RED-MEM-01: TripMemoriesTab captures real photo, fetches real GPS location, saves note, and renders memory card', async () => {
    const { getByTestId, findByText } = render(<TripMemoriesTab trip={sampleTrip} />);

    expect(getByTestId('trip-memories-tab')).toBeTruthy();

    fireEvent.press(getByTestId('memory-capture-camera-btn'));
    fireEvent.press(getByTestId('memory-fetch-gps-btn'));
    await findByText(/Sơn Trà Marina/i);

    fireEvent.changeText(
      getByTestId('memory-note-input'),
      'Cà phê ngắm biển cực chill tại Sơn Trà!'
    );
    fireEvent.press(getByTestId('memory-save-btn'));

    await waitFor(async () => {
      expect(await findByText(/Cà phê ngắm biển cực chill/i)).toBeTruthy();
      expect(await findByText(/16\.0984/)).toBeTruthy();
    });
  });

  test('RED-MEM-8622-01: TripMemoriesTab renders IMG_8622 dashed-ring camera hero, per-photo Title & Note fields, category pills & Opt-in POI toggle', async () => {
    const { getByTestId, findByText } = render(<TripMemoriesTab trip={sampleTrip} />);

    expect(getByTestId('memory-hero-capture-card')).toBeTruthy();
    expect(getByTestId('memory-camera-dashed-ring')).toBeTruthy();
    expect(getByTestId('memory-pick-gallery-btn')).toBeTruthy();

    fireEvent.press(getByTestId('memory-capture-camera-btn'));
    fireEvent.press(getByTestId('memory-fetch-gps-btn'));
    await findByText(/Sơn Trà Marina/i);

    fireEvent.changeText(getByTestId('memory-title-input'), 'Cà phê chiều Sơn Trà');
    fireEvent.changeText(getByTestId('memory-note-input'), 'View biển xanh mát, chụp ảnh đẹp xuất sắc!');
    fireEvent.press(getByTestId('memory-category-Drinks'));
    expect(getByTestId('memory-ugc-toggle')).toBeTruthy();

    fireEvent.press(getByTestId('memory-save-btn'));

    expect(await findByText('Cà phê chiều Sơn Trà')).toBeTruthy();
    expect(await findByText(/View biển xanh mát/i)).toBeTruthy();
  });
});
