import React from 'react';
import { render, fireEvent, act } from '@testing-library/react-native';
import { Modal } from 'react-native';
import MultiAgentLoadingOverlay from '../../src/components/plan/MultiAgentLoadingOverlay';
import TripCardHero from '../../src/components/plan/TripCardHero';
import PlanScreen from '../../src/screens/plan/PlanScreen';
import TripSquadChatCard from '../../src/components/plan/TripSquadChatCard';
import { useItineraryStore } from '../../src/stores/itinerary.store';
import { useAuthStore } from '../../src/stores/auth.store';
import { useThemeStore } from '../../src/stores/theme.store';
import { useMemoryStore } from '../../src/stores/memory.store';
import * as chatSocket from '../../src/realtime/chatSocket';

describe('TDD RED (TD-118): Full-Screen MultiAgentLoadingOverlay, Strict VIEWER UI Lock & Instant Real-Time Sync', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useThemeStore.getState().setThemeMode('light');
  });

  test('RED-TD118-FE-01: MultiAgentLoadingOverlay uses a full-screen opaque native Modal covering status bar and bottom dock', () => {
    const view = render(<MultiAgentLoadingOverlay visible={true} city="Đà Nẵng" />);
    const modal = view.UNSAFE_getByType(Modal);
    expect(modal).toBeTruthy();
    expect(modal.props.visible).toBe(true);
    expect(modal.props.transparent).toBe(false);
    expect(modal.props.statusBarTranslucent).toBe(true);
    expect(view.getByTestId('multi-agent-loading-overlay')).toBeTruthy();
  });

  test('RED-TD118-FE-02: VIEWER role locks Plan Card, Trip Header, Itinerary, Packing Checklist, and Stop Details to strict read-only', () => {
    useAuthStore.setState({
      user: { id: 'user-viewer-1', fullName: 'Viewer Linh', email: 'viewer@nomadix.vn' },
      isAuthenticated: true,
    });

    const mockTogglePacking = jest.fn();
    const mockAddPacking = jest.fn();
    const mockDeletePacking = jest.fn();
    const mockRename = jest.fn();
    const mockDelete = jest.fn();

    const viewerTrip = {
      id: 'trip-viewer-lock-1',
      title: 'Da Nang Squad Trip',
      destinationCity: 'Da Nang',
      daysCount: 2,
      inviteCode: 'nxlock11',
      collaborators: [
        { userId: 'user-owner-1', fullName: 'Owner Duc', email: 'owner@nomadix.vn', role: 'OWNER', status: 'ACCEPTED' },
        { userId: 'user-viewer-1', fullName: 'Viewer Linh', email: 'viewer@nomadix.vn', role: 'VIEWER', status: 'ACCEPTED' },
      ],
      packingList: [
        { id: 'pck-v1', title: 'Passport', category: 'Documents', assignee: 'All Squad', checked: false },
      ],
      days: [
        {
          dayIndex: 1,
          dayNumber: 1,
          items: [
            { id: 'stop-v1', name: 'Dragon Bridge', arrivalTime: '09:00', durationMinutes: 60, lat: 16.0611, lng: 108.2272 },
          ],
        },
      ],
    };

    // 1. TripCardHero hides Rename, Delete, and Share Invite bar for VIEWER
    const cardView = render(
      <TripCardHero trip={viewerTrip} onPress={jest.fn()} onRename={mockRename} onDelete={mockDelete} />
    );
    expect(cardView.queryByTestId('trip-card-rename-btn-trip-viewer-lock-1')).toBeNull();
    expect(cardView.queryByTestId('trip-card-delete-btn-trip-viewer-lock-1')).toBeNull();
    expect(cardView.queryByTestId('trip-card-copy-btn')).toBeNull();
    expect(cardView.getByText('Viewer')).toBeTruthy();

    // 2. PlanScreen Trip Details enforces read-only for VIEWER across Header, Itinerary, Expenses & Manage
    useItineraryStore.setState({
      trips: [viewerTrip],
      currentTrip: viewerTrip,
      fetchTrips: jest.fn().mockResolvedValue([viewerTrip]),
      fetchTripDetails: jest.fn().mockResolvedValue(viewerTrip),
      togglePackingItem: mockTogglePacking,
      addPackingItem: mockAddPacking,
      deletePackingItem: mockDeletePacking,
    });

    const screen = render(<PlanScreen />);

    // Header: shows View Only badge; hides Invite, Privacy & Rename trigger
    expect(screen.getByTestId('viewer-readonly-badge')).toBeTruthy();
    expect(screen.queryByTestId('trip-detail-invite-btn')).toBeNull();
    expect(screen.queryByTestId('plan-privacy-consent-btn')).toBeNull();
    expect(screen.queryByTestId('trip-detail-rename-btn')).toBeNull();

    // Itinerary tab: hides + Add Stop and Swap stop buttons
    expect(screen.queryByTestId('timeline-quick-add-stop-btn')).toBeNull();
    expect(screen.queryByTestId('itinerary-stop-swap-btn-stop-v1')).toBeNull();

    // Manage tab: hides Invite Link, + Invite Friend, + Add Packing Item, Delete Packing; disables toggle
    fireEvent.press(screen.getByTestId('plan-subtab-squad'));
    expect(screen.queryByTestId('squad-invite-link-card')).toBeNull();
    expect(screen.queryByTestId('manage-open-invite-btn')).toBeNull();
    expect(screen.queryByTestId('packing-open-add-form-btn')).toBeNull();
    expect(screen.queryByTestId('packing-delete-btn-pck-v1')).toBeNull();

    fireEvent.press(screen.getByTestId('checklist-item-pck-v1'));
    expect(mockTogglePacking).not.toHaveBeenCalled();

    // Expenses tab: hides + Log Expense button for VIEWER
    fireEvent.press(screen.getByTestId('plan-subtab-expenses'));
    expect(screen.queryByTestId('toggle-add-expense-form-btn')).toBeNull();
  });

  test('RED-TD118-FE-03: Socket pub/sub delivers real-time chat:message to TripSquadChatCard and triggers instant trip:updated store refresh', () => {
    expect(typeof chatSocket.subscribeSocketEvent).toBe('function');
    expect(typeof chatSocket.dispatchSocketEventForTest).toBe('function');

    useAuthStore.setState({
      user: { id: 'user-viewer-1', fullName: 'Viewer Linh', email: 'viewer@nomadix.vn' },
      isAuthenticated: true,
    });

    const trip = {
      id: 'trip-live-socket-1',
      title: 'Hoi An Live Squad',
      collaborators: [
        { userId: 'user-owner-1', fullName: 'Owner Duc', role: 'OWNER', status: 'ACCEPTED' },
        { userId: 'user-viewer-1', fullName: 'Viewer Linh', role: 'VIEWER', status: 'ACCEPTED' },
      ],
    };

    const chatView = render(<TripSquadChatCard trip={trip} fullScreen={true} />);

    // Push a real-time Socket.IO chat:message -> must appear IMMEDIATELY without waiting for polling
    act(() => {
      chatSocket.dispatchSocketEventForTest('chat:message', {
        conversationId: 'trip-chat-trip-live-socket-1',
        message: {
          id: 'tmsg-live-01',
          senderId: 'user-owner-1',
          senderName: 'Owner Duc',
          content: 'Just arrived at Hoi An gate!',
          createdAt: new Date().toISOString(),
        },
      });
    });

    expect(chatView.getByText('Just arrived at Hoi An gate!')).toBeTruthy();

    // Verify trip:updated handler utility refreshes memories & itinerary immediately
    const mockFetchMemories = jest.fn();
    const mockFetchPacking = jest.fn();
    useMemoryStore.setState({ fetchMemories: mockFetchMemories });
    useItineraryStore.setState({
      currentTrip: trip,
      fetchPackingList: mockFetchPacking,
    });

    expect(typeof chatSocket.handleTripRealtimeEvent).toBe('function');
    chatSocket.handleTripRealtimeEvent({
      tripId: 'trip-live-socket-1',
      eventType: 'MEMORY_ADDED',
    });
    expect(mockFetchMemories).toHaveBeenCalledWith('trip-live-socket-1');

    chatSocket.handleTripRealtimeEvent({
      tripId: 'trip-live-socket-1',
      eventType: 'PACKING_UPDATED',
    });
    expect(mockFetchPacking).toHaveBeenCalledWith('trip-live-socket-1');
  });
});
