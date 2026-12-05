import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import PlanScreen from '../../src/screens/plan/PlanScreen';
import { useItineraryStore } from '../../src/stores/itinerary.store';
import { useThemeStore } from '../../src/stores/theme.store';
import { useAuthStore } from '../../src/stores/auth.store';
import { useMemoryStore } from '../../src/stores/memory.store';

describe('TDD RED: PlanScreen 4-Tab Structure (Itinerary+MapToggle, Expenses, Memories GPS Photo, Manage)', () => {
  const sampleTrip = {
    id: 'trip-4tab-danang',
    title: 'Đà Nẵng Expedition',
    destinationCity: 'Đà Nẵng',
    country: 'Việt Nam',
    daysCount: 2,
    days: [
      {
        dayIndex: 1,
        dayNumber: 1,
        date: 'Day 1',
        items: [
          { id: 's1', name: 'My Khe Beach', lat: 16.059, lng: 108.243, duration: '2h' },
          { id: 's2', name: 'Dragon Bridge', lat: 16.061, lng: 108.227, duration: '1.5h' },
        ],
      },
    ],
    collaborators: [{ userId: 'u1', fullName: 'Nguyễn Văn Đức', role: 'OWNER', status: 'ACCEPTED' }],
  };

  beforeEach(() => {
    useMemoryStore.setState({ memoriesByTrip: {} });
    useThemeStore.getState().setThemeMode('light');
    useAuthStore.setState({
      user: { id: 'u1', fullName: 'Nguyễn Văn Đức', email: 'ducnva.wk@gmail.com' },
      isAuthenticated: true,
    });
    useItineraryStore.setState({
      trips: [sampleTrip],
      currentTrip: sampleTrip,
      fetchTrips: jest.fn(),
    });
  });

  test('RED-PLAN-4TAB-01: Displays 4 tabs (Itinerary, Expenses, Memories, Manage) with Map toggle button inside Itinerary tab', () => {
    const { getByTestId, getByText } = render(<PlanScreen />);

    expect(getByTestId('plan-subtab-itinerary')).toBeTruthy();
    expect(getByTestId('plan-subtab-expenses')).toBeTruthy();
    expect(getByTestId('plan-subtab-memories')).toBeTruthy();
    expect(getByTestId('plan-subtab-squad')).toBeTruthy();

    expect(getByText(/Memories/i)).toBeTruthy();
    expect(getByText(/Manage/i)).toBeTruthy();

    // Map toggle button sits inside Itinerary tab and switches to interactive map view
    const mapToggleBtn = getByTestId('itinerary-toggle-map-btn');
    expect(mapToggleBtn).toBeTruthy();
    fireEvent.press(mapToggleBtn);
    expect(getByTestId('itinerary-route-map-container')).toBeTruthy();

    // Manage tab shows members, invite button & packing/packages checklist
    fireEvent.press(getByTestId('plan-subtab-squad'));
    expect(getByTestId('shared-packing-checklist')).toBeTruthy();
    expect(getByText(/Squad Members/i)).toBeTruthy();
  });

  test('RED-MEM-01: Memories tab captures real photo, fetches real GPS location, saves note, and renders memory card', async () => {
    const { getByTestId, findByText } = render(<PlanScreen />);

    fireEvent.press(getByTestId('plan-subtab-memories'));
    expect(getByTestId('trip-memories-tab')).toBeTruthy();

    // Capture photo via expo-image-picker camera mock
    fireEvent.press(getByTestId('memory-capture-camera-btn'));

    // Fetch real GPS location via expo-location mock
    fireEvent.press(getByTestId('memory-fetch-gps-btn'));
    await findByText(/Sơn Trà Marina/i);

    // Enter note and save memory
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

  test('RED-MEM-8622-01: Memories tab renders IMG_8622 dashed-ring camera hero, per-photo Title & Note fields, category pills & UGC place check-in', async () => {
    const { getByTestId, findByText } = render(<PlanScreen />);

    fireEvent.press(getByTestId('plan-subtab-memories'));

    // IMG_8622 hero capture section with dashed ring around camera shutter & library button
    expect(getByTestId('memory-hero-capture-card')).toBeTruthy();
    expect(getByTestId('memory-camera-dashed-ring')).toBeTruthy();
    expect(getByTestId('memory-pick-gallery-btn')).toBeTruthy();

    // Capture photo & GPS
    fireEvent.press(getByTestId('memory-capture-camera-btn'));
    fireEvent.press(getByTestId('memory-fetch-gps-btn'));
    await findByText(/Sơn Trà Marina/i);

    // Fill per-photo Title, Note & select Drinks category + UGC contribute toggle
    fireEvent.changeText(getByTestId('memory-title-input'), 'Cà phê chiều Sơn Trà');
    fireEvent.changeText(getByTestId('memory-note-input'), 'View biển xanh mát, chụp ảnh đẹp xuất sắc!');
    fireEvent.press(getByTestId('memory-category-Drinks'));
    expect(getByTestId('memory-ugc-toggle')).toBeTruthy();

    fireEvent.press(getByTestId('memory-save-btn'));

    expect(await findByText('Cà phê chiều Sơn Trà')).toBeTruthy();
    expect(await findByText(/View biển xanh mát/i)).toBeTruthy();
  });
});
