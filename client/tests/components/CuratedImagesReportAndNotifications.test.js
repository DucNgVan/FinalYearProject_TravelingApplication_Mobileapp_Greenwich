import React from 'react';
import { StyleSheet } from 'react-native';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import HotelSearchScreen from '../../src/screens/booking/HotelSearchScreen';
import HomeScreen from '../../src/screens/home/HomeScreen';
import AchievementBadgesGrid from '../../src/components/common/AchievementBadgesGrid';
import { useThemeStore } from '../../src/stores/theme.store';
import { useAuthStore } from '../../src/stores/auth.store';
import { useBlueprintStore } from '../../src/stores/blueprint.store';
import { useBookingStore } from '../../src/stores/booking.store';
import { useNotificationStore } from '../../src/stores/notification.store';
import apiClient from '../../src/api/client';

jest.mock('../../src/api/client', () => ({
  get: jest.fn(),
  post: jest.fn(),
  patch: jest.fn(),
  put: jest.fn(),
  delete: jest.fn(),
  defaults: { baseURL: 'http://localhost:5001/api/v1' },
}));

describe('TDD RED (TD-120): Curated Stay Photos, Spacious Achievement Frame, Public Report ⋯ Menu & Full Multi-Event Notifications', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useThemeStore.getState().setThemeMode('light');
    useNotificationStore.getState().resetNotifications();
    useAuthStore.setState({
      user: {
        id: 'user-me-1',
        fullName: 'Nguyen Van Duc',
        email: 'duc@nomadix.vn',
        role: 'traveler',
      },
      isAuthenticated: true,
      isGuest: false,
    });
  });

  test('RED-TD120-FE-01: Featured Curated Stays render real resort cover photos (no wave/lantern emoji) and AchievementBadgesGrid has a spacious outer frame', () => {
    const hotelView = render(<HotelSearchScreen />);
    const img1 = hotelView.getByTestId('featured-stay-img-featured-1');
    const img2 = hotelView.getByTestId('featured-stay-img-featured-2');

    expect(img1.props.source?.uri).toMatch(/^https:\/\//);
    expect(img2.props.source?.uri).toMatch(/^https:\/\//);
    expect(hotelView.queryByText('🌊')).toBeNull();
    expect(hotelView.queryByText('🏮')).toBeNull();
    hotelView.unmount();

    const badgesView = render(
      <AchievementBadgesGrid
        testID="profile-badges-showcase"
        badges={[
          { id: 'lvl-2', name: 'Trail Scout', type: 'LEVEL', minLevel: 2 },
          { id: 'city-dn', name: 'Da Nang Explorer', type: 'CITY', city: 'Da Nang' },
        ]}
      />
    );
    const outerFrame = badgesView.getByTestId('profile-badges-showcase');
    const flatOuter = StyleSheet.flatten(outerFrame.props.style);
    expect(flatOuter.padding).toBeGreaterThanOrEqual(20);

    const card1 = badgesView.getByTestId('achievement-badge-card-lvl-2');
    const flatCard = StyleSheet.flatten(card1.props.style);
    expect(flatCard.minHeight).toBeGreaterThanOrEqual(160);
    badgesView.unmount();
  });

  test('RED-TD120-FE-02: Public Explore card displays 3-dots menu button (⋯) opening ReportSafetyModal with FAKE_LOCATION & SENSITIVE_CONTENT and submitting to /social/reports', async () => {
    apiClient.post.mockResolvedValue({
      id: 'rep-bp-1',
      targetType: 'BLUEPRINT',
      reason: 'FAKE_LOCATION',
      supportTicket: { id: 'tkt-rep-1', ticketNumber: 'NX-REP-101', category: 'CONTENT_REPORT' },
    });
    apiClient.get.mockResolvedValue({ notifications: [], unreadCount: 0 });

    useBlueprintStore.setState({
      blueprints: [
        {
          id: 'bp-pub-1',
          title: 'Da Nang Hidden Gems',
          destinationCity: 'Da Nang',
          country: 'Vietnam',
          totalDays: 2,
          stopCount: 4,
          tripPace: 'BALANCED',
          privacyLevel: 'PUBLIC_BLUEPRINT_SELECTED_PHOTOS',
          approvedPhotos: [{ id: 'p1', photoUri: 'https://pub-r2.dev/photo1.jpg', locationName: 'My Khe' }],
          author: { id: 'author-99', displayName: 'Tran Minh Anh', level: 2, xp: 400 },
          days: [{ dayNumber: 1, items: [{ id: 's1', name: 'My Khe' }] }],
        },
      ],
      savedIds: [],
      isLoading: false,
      hasLoaded: true,
      fetchBlueprints: jest.fn().mockResolvedValue([]),
    });

    const homeView = render(<HomeScreen />);
    const moreBtn = homeView.getByTestId('blueprint-more-btn-bp-pub-1');
    fireEvent.press(moreBtn);

    await waitFor(() => {
      expect(homeView.getByTestId('report-safety-modal')).toBeTruthy();
    });
    expect(homeView.getByTestId('report-reason-FAKE_LOCATION')).toBeTruthy();
    expect(homeView.getByTestId('report-reason-SENSITIVE_CONTENT')).toBeTruthy();

    fireEvent.press(homeView.getByTestId('report-reason-FAKE_LOCATION'));
    fireEvent.changeText(homeView.getByTestId('report-details-input'), 'Fake restaurant address');
    fireEvent.press(homeView.getByTestId('report-submit-btn'));

    await waitFor(() => {
      expect(apiClient.post).toHaveBeenCalledWith(
        '/social/reports',
        expect.objectContaining({
          targetType: 'BLUEPRINT',
          targetId: 'bp-pub-1',
          reason: 'FAKE_LOCATION',
          details: 'Fake restaurant address',
        })
      );
    });
    homeView.unmount();
  });

  test('RED-TD120-FE-03: Flight booking, Hotel booking, and real-time Chat/Plan/Support notifications populate useNotificationStore, activate live toast banner, and show unread badge on Home bell', async () => {
    apiClient.post.mockResolvedValue({ id: 'srv-notif-1' });
    apiClient.get.mockResolvedValue({ notifications: [], unreadCount: 0 });

    // 1. Flight booking triggers FLIGHT notification + live banner
    useBookingStore.getState().bookFlightSandbox(
      {
        id: 'flt-1',
        airlineCode: 'VN',
        airlineName: 'Vietnam Airlines',
        flightNumber: 'VN-120',
        origin: 'SGN',
        destination: 'DAD',
        price: { amount: 1650000, currency: 'VND' },
      },
      { fullName: 'Nguyen Van Duc' }
    );

    // 2. Hotel booking triggers HOTEL notification
    useBookingStore.getState().bookHotelSandbox(
      {
        id: 'htl-1',
        name: 'Vinpearl Resort & Spa',
        city: 'Da Nang',
        pricePerNight: 1850000,
      },
      { fullName: 'Nguyen Van Duc' },
      '2026-12-20',
      '2026-12-23'
    );

    // 3. Incoming real-time notifications (Chat, Squad Plan Invite, Support Reply)
    const notifStore = useNotificationStore.getState();
    expect(typeof notifStore.handleIncomingNotification).toBe('function');

    notifStore.handleIncomingNotification({
      id: 'rt-chat-1',
      type: 'CHAT',
      title: 'New Message from Tran Minh Anh',
      message: 'Are we meeting at 8am?',
    });
    notifStore.handleIncomingNotification({
      id: 'rt-trip-1',
      type: 'TRIP',
      title: 'Squad Plan Invitation',
      message: 'You were invited to Da Nang Squad Adventure.',
    });
    notifStore.handleIncomingNotification({
      id: 'rt-support-1',
      type: 'SUPPORT',
      title: 'Support Reply · #NX-101',
      message: 'Our team reviewed your ticket.',
    });

    const latest = useNotificationStore.getState();
    const types = latest.notifications.map((n) => n.type);
    expect(types).toContain('FLIGHT');
    expect(types).toContain('HOTEL');
    expect(types).toContain('CHAT');
    expect(types).toContain('TRIP');
    expect(types).toContain('SUPPORT');
    expect(latest.unreadCount).toBeGreaterThanOrEqual(5);
    expect(latest.activeBanner).toBeTruthy();

    // Bell button on HomeScreen displays unread badge count
    useBlueprintStore.setState({
      blueprints: [],
      savedIds: [],
      isLoading: false,
      hasLoaded: true,
      fetchBlueprints: jest.fn().mockResolvedValue([]),
    });
    const homeView = render(<HomeScreen />);
    expect(homeView.getByTestId('home-bell-unread-badge')).toBeTruthy();
    homeView.unmount();
  });
});
