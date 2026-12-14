import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { formatApiError } from '../../src/api/client';
import { buildInteractiveMapboxHtml } from '../../src/components/map/InteractiveMapboxRouteMap';
import PlanScreen from '../../src/screens/plan/PlanScreen';
import { useAuthStore } from '../../src/stores/auth.store';
import { useItineraryStore } from '../../src/stores/itinerary.store';

describe('TD-138 Mobile RED: Consumer Error Copy, No All-Days, Pure Map View + GPS/Gray Pins, Multi-Assignee Packing, Owner Approval & Kick Editor', () => {
  const sampleTrip = {
    id: 'trip-mob-138',
    title: 'Da Nang Squad Trip',
    destinationCity: 'Da Nang',
    status: 'ACTIVE',
    inviteCode: 'nx138a',
    collaborators: [
      { userId: 'u-owner', fullName: 'Duc Owner', email: 'duc@nomadix.vn', role: 'OWNER', status: 'ACCEPTED' },
      { userId: 'u-ed', fullName: 'Linh Editor', email: 'linh@nomadix.vn', role: 'EDITOR', status: 'ACCEPTED' },
      { userId: 'u-m3', fullName: 'Bao Friend', email: 'bao@nomadix.vn', role: 'VIEWER', status: 'ACCEPTED' },
      {
        userId: 'u-req',
        fullName: 'Nam Requester',
        email: 'nam@nomadix.vn',
        role: 'EDITOR',
        status: 'PENDING',
        joinSource: 'JOIN_REQUEST',
      },
    ],
    packingList: [],
    days: [
      {
        dayIndex: 1,
        dayNumber: 1,
        items: [
          {
            id: 'st-1',
            name: 'Cham Museum',
            category: 'Culture',
            lat: 16.0605,
            lng: 108.2234,
            completed: true,
          },
          {
            id: 'st-2',
            name: 'Dragon Bridge',
            category: 'Landmark',
            lat: 16.0611,
            lng: 108.2275,
            completed: false,
          },
        ],
      },
      {
        dayIndex: 2,
        dayNumber: 2,
        items: [
          {
            id: 'st-3',
            name: 'My Khe Beach',
            category: 'Beach',
            lat: 16.0592,
            lng: 108.2465,
            completed: false,
          },
        ],
      },
    ],
  };

  beforeEach(() => {
    jest.clearAllMocks();
    useAuthStore.setState({
      user: { id: 'u-owner', fullName: 'Duc Owner', email: 'duc@nomadix.vn' },
      isAuthenticated: true,
      accessToken: 'tok-mob-138',
    });
    useItineraryStore.setState({
      trips: [sampleTrip],
      currentTrip: sampleTrip,
      isLoading: false,
      fetchTrips: jest.fn().mockResolvedValue([sampleTrip]),
      fetchPackingList: jest.fn().mockResolvedValue([]),
      addPackingItem: jest.fn().mockResolvedValue({ id: 'p-1', title: 'Power Bank', assignees: ['Duc Owner', 'Linh Editor'] }),
      respondToInvite: jest.fn().mockResolvedValue(sampleTrip),
      removeCollaborator: jest.fn().mockResolvedValue(sampleTrip),
    });
  });

  test('RED-TD138-MOB-01: formatApiError never exposes port 5001, raw LAN IP, or developer backend wording to end users', () => {
    const err = formatApiError({
      message: 'Network Error',
      config: { baseURL: 'http://172.15.144.131:5001/api/v1' },
    });
    expect(err.message).not.toMatch(/5001|172\.15|backend|Wi-Fi/i);
    expect(err.message).toMatch(/internet connection|unable to connect|try again/i);
  });

  test('RED-TD138-MOB-02: buildInteractiveMapboxHtml grays out completed Stop 1 (#94A3B8) and draws GPS route to next uncompleted stop when userLocation is provided', () => {
    const html = buildInteractiveMapboxHtml({
      stops: [
        { id: 'st-1', name: 'Cham Museum', lat: 16.0605, lng: 108.2234, dayNumber: 1, completed: true },
        { id: 'st-2', name: 'Dragon Bridge', lat: 16.0611, lng: 108.2275, dayNumber: 1, completed: false },
      ],
      userLocation: { lat: 16.055, lng: 108.218 },
      mapboxToken: 'pk.test',
    });

    expect(html).toContain('#94A3B8');
    expect(html).toContain('nx-gps-route');
    expect(html).toContain('16.055');
  });

  test('RED-TD138-MOB-03: PlanScreen removes "All Days" pill and Map mode renders pure Map without bottom scrolling stop sheet', () => {
    const { queryByTestId, getByTestId } = render(<PlanScreen />);

    // Switch to Map mode
    fireEvent.press(getByTestId('itinerary-toggle-map-btn'));

    expect(queryByTestId('route-day-pill-all')).toBeNull();
    expect(queryByTestId('map-route-stops-sheet')).toBeNull();
    expect(getByTestId('route-day-pill-1')).toBeTruthy();
  });

  test('RED-TD138-MOB-04: Manage tab allows selecting 2 of 3 squad members simultaneously for a packing item', () => {
    const addPackingMock = useItineraryStore.getState().addPackingItem;
    const { getByTestId, getAllByTestId } = render(<PlanScreen />);

    fireEvent.press(getByTestId('plan-subtab-squad'));
    const openBtns = getAllByTestId('packing-open-add-form-btn');
    fireEvent.press(openBtns[openBtns.length - 1]);

    const inputs = getAllByTestId('packing-input-title');
    fireEvent.changeText(inputs[inputs.length - 1], 'Power Bank');
    const ducChips = getAllByTestId('packing-assignee-chip-Duc Owner');
    fireEvent.press(ducChips[ducChips.length - 1]);
    const linhChips = getAllByTestId('packing-assignee-chip-Linh Editor');
    fireEvent.press(linhChips[linhChips.length - 1]);
    const saveBtns = getAllByTestId('packing-add-item-btn');
    fireEvent.press(saveBtns[saveBtns.length - 1]);

    expect(addPackingMock).toHaveBeenCalledWith(
      'trip-mob-138',
      expect.objectContaining({
        title: 'Power Bank',
        assignees: ['Duc Owner', 'Linh Editor'],
      })
    );
  });

  test('RED-TD138-MOB-05: Manage tab shows Owner Approval (Approve/Reject) for JOIN_REQUEST and Kick button for EDITOR', () => {
    const { getByTestId } = render(<PlanScreen />);

    fireEvent.press(getByTestId('plan-subtab-squad'));

    expect(getByTestId('owner-approve-join-u-req')).toBeTruthy();
    expect(getByTestId('owner-reject-join-u-req')).toBeTruthy();
    expect(getByTestId('member-kick-btn-u-ed')).toBeTruthy();
  });

  test('RED-TD142-MOB-01: buildInteractiveMapboxHtml targets Stop 1 -> advances to Stop 2 -> stops GPS routing when all completed, keeping GPS road leg dashed', () => {
    const htmlStart = buildInteractiveMapboxHtml({
      stops: [
        { id: 'st-1', name: 'Cham Museum', lat: 16.0605, lng: 108.2234, dayNumber: 1, completed: false },
        { id: 'st-2', name: 'Dragon Bridge', lat: 16.0611, lng: 108.2275, dayNumber: 1, completed: false },
      ],
      userLocation: { lat: 16.055, lng: 108.218 },
      mapboxToken: 'pk.test',
    });
    expect(htmlStart).toContain('const NEXT_TARGET_STOP_ID = "st-1"');
    expect(htmlStart).toContain("fetchRoadRoute(gpsLegStops, 'nx-gps-route', '#0284C7', true)");

    const htmlAfterFirst = buildInteractiveMapboxHtml({
      stops: [
        { id: 'st-1', name: 'Cham Museum', lat: 16.0605, lng: 108.2234, dayNumber: 1, completed: true },
        { id: 'st-2', name: 'Dragon Bridge', lat: 16.0611, lng: 108.2275, dayNumber: 1, completed: false },
      ],
      userLocation: { lat: 16.055, lng: 108.218 },
      mapboxToken: 'pk.test',
    });
    expect(htmlAfterFirst).toContain('const NEXT_TARGET_STOP_ID = "st-2"');
    expect(htmlAfterFirst).not.toContain('|| STOPS[0]');

    const htmlAllDone = buildInteractiveMapboxHtml({
      stops: [
        { id: 'st-1', name: 'Cham Museum', lat: 16.0605, lng: 108.2234, dayNumber: 1, completed: true },
        { id: 'st-2', name: 'Dragon Bridge', lat: 16.0611, lng: 108.2275, dayNumber: 1, completed: true },
      ],
      userLocation: { lat: 16.055, lng: 108.218 },
      mapboxToken: 'pk.test',
    });
    expect(htmlAllDone).toContain('const NEXT_TARGET_STOP_ID = null');
  });

  test('RED-TD142-MOB-02: PlanScreen condenses stop card metadata (no duplicate time or verbose Best badge) and renders concise map-next-stop-pill synced with active day', () => {
    const richTrip = {
      ...sampleTrip,
      days: [
        {
          dayIndex: 1,
          dayNumber: 1,
          items: [
            {
              id: 'st-1',
              name: 'Cham Museum',
              category: 'Culture',
              startTime: '08:30',
              endTime: '10:00',
              durationMinutes: 90,
              bestTimeToVisit: 'MORNING',
              lat: 16.0605,
              lng: 108.2234,
              completed: true,
            },
            {
              id: 'st-2',
              name: 'Dragon Bridge',
              category: 'Landmark',
              startTime: '10:30',
              durationMinutes: 60,
              lat: 16.0611,
              lng: 108.2275,
              completed: false,
            },
          ],
        },
        {
          dayIndex: 2,
          dayNumber: 2,
          items: [
            {
              id: 'st-3',
              name: 'My Khe Beach',
              category: 'Beach',
              startTime: '09:00',
              durationMinutes: 120,
              lat: 16.0592,
              lng: 108.2465,
              completed: false,
            },
          ],
        },
      ],
    };

    useItineraryStore.setState({
      trips: [richTrip],
      currentTrip: richTrip,
    });

    const { getByTestId, queryByText, getAllByText } = render(<PlanScreen />);

    // Condensed Stop Card: time shown once (no duplicate 08:30 rail + meta) and no verbose Best badge
    expect(getAllByText(/08:30/).length).toBe(1);
    expect(queryByText(/Best MORNING/i)).toBeNull();

    // Open Map on Day 1 -> next uncompleted stop pill points directly to #2 Dragon Bridge
    fireEvent.press(getByTestId('itinerary-toggle-map-btn'));
    const nextPillDay1 = getByTestId('map-next-stop-pill');
    expect(nextPillDay1).toBeTruthy();
    expect(queryByText(/#2.*Dragon Bridge/i)).toBeTruthy();

    // Go back to List, pick Day 2, re-open Map -> stays synced on Day 2 (#1 My Khe Beach)
    fireEvent.press(getByTestId('itinerary-toggle-map-btn'));
    fireEvent.press(getByTestId('itinerary-day-chip-2'));
    fireEvent.press(getByTestId('itinerary-toggle-map-btn'));
    expect(queryByText(/#1.*My Khe Beach/i)).toBeTruthy();
  });
});
