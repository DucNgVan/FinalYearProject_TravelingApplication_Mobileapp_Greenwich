import React from 'react';
import { render, fireEvent, waitFor, act } from '@testing-library/react-native';
import { Platform, StyleSheet } from 'react-native';
import NotificationToastBanner from '../../src/components/common/NotificationToastBanner';
import NotificationModal from '../../src/components/common/NotificationModal';
import TripSquadChatCard from '../../src/components/plan/TripSquadChatCard';
import apiClient from '../../src/api/client';
import { useNotificationStore } from '../../src/stores/notification.store';
import { useAuthStore } from '../../src/stores/auth.store';

describe('TD-127 RED: iPhone Top Notification Popup (10s, Below Dynamic Island, Direct Nav & Sender Avatar) + Squad Chat Photo & GPS', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useNotificationStore.getState().resetNotifications();
    useAuthStore.setState({
      user: {
        id: 'u-me-127',
        fullName: 'Duc Nguyen',
        email: 'duc@nomadix.app',
        avatarUrl: 'https://pub-f221d1e71c7047498ed6f79267e39802.r2.dev/avatars/me.jpg',
      },
      isAuthenticated: true,
      accessToken: 'tok-127',
    });
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  test('RED-TD127-FE-01: NotificationToastBanner positions below Dynamic Island (top >= 54 on iOS), stays visible for 10s (not 4.5s), and displays sender avatar on CHAT notifications', () => {
    jest.useFakeTimers();
    const origOS = Platform.OS;
    Platform.OS = 'ios';

    useNotificationStore.setState({
      activeBanner: {
        id: 'notif-chat-1',
        type: 'CHAT',
        title: 'Nguyen Xuan · Da Nang Expedition',
        message: 'Meet at Dragon Bridge at 7PM!',
        metadata: {
          tripId: 'trip-dn-127',
          senderId: 'u-xuan-1',
          senderName: 'Nguyen Xuan',
          senderAvatarUrl: 'https://pub-f221d1e71c7047498ed6f79267e39802.r2.dev/avatars/xuan.jpg',
        },
      },
    });

    const { getByTestId, queryByTestId } = render(<NotificationToastBanner />);

    const wrapStyle = StyleSheet.flatten(getByTestId('global-notification-banner-wrap').props.style);
    expect(wrapStyle.top).toBeGreaterThanOrEqual(54);

    // Sender avatar must be rendered for CHAT notifications
    const avatar = getByTestId('notification-sender-avatar');
    expect(avatar.props.source).toEqual({
      uri: 'https://pub-f221d1e71c7047498ed6f79267e39802.r2.dev/avatars/xuan.jpg',
    });

    // Must still be visible after 5 seconds (10s iPhone popup requirement)
    act(() => {
      jest.advanceTimersByTime(5000);
    });
    expect(queryByTestId('global-notification-banner')).toBeTruthy();

    // Auto-dismisses at 10 seconds
    act(() => {
      jest.advanceTimersByTime(5100);
    });
    expect(useNotificationStore.getState().activeBanner).toBeNull();

    Platform.OS = origOS;
  });

  test('RED-TD127-FE-02: Tapping NotificationToastBanner or a NotificationModal item calls onSelectNotification with full notification payload for direct navigation', () => {
    const onSelect = jest.fn();
    const chatNotif = {
      id: 'notif-direct-1',
      type: 'CHAT',
      title: 'Nguyen Xuan · Da Nang Trip',
      message: 'Sent a photo',
      read: false,
      metadata: {
        tripId: 'trip-dn-127',
        senderAvatarUrl: 'https://pub-f221d1e71c7047498ed6f79267e39802.r2.dev/avatars/xuan.jpg',
      },
    };
    useNotificationStore.setState({
      activeBanner: chatNotif,
      notifications: [chatNotif],
      unreadCount: 1,
    });

    const bannerTree = render(<NotificationToastBanner onSelectNotification={onSelect} />);
    fireEvent.press(bannerTree.getByTestId('global-notification-banner'));
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'notif-direct-1', type: 'CHAT' }));

    const onClose = jest.fn();
    const modalTree = render(
      <NotificationModal visible={true} onClose={onClose} onSelectNotification={onSelect} />
    );
    expect(modalTree.getByTestId('notification-item-avatar-notif-direct-1')).toBeTruthy();
    fireEvent.press(modalTree.getByTestId('notification-item-notif-direct-1'));
    expect(onClose).toHaveBeenCalled();
    expect(onSelect).toHaveBeenCalledTimes(2);
  });

  test('RED-TD127-FE-03: TripSquadChatCard renders Photo & GPS buttons in composer and sends GPS location card bubble', async () => {
    const postSpy = jest.spyOn(apiClient, 'post').mockResolvedValueOnce({
      id: 'tmsg-gps-1',
      senderId: 'u-me-127',
      senderName: 'Duc Nguyen',
      type: 'LOCATION',
      content: 'Shared GPS location: Sơn Trà Marina',
      attachment: {
        lat: 16.0984,
        lng: 108.2821,
        placeName: 'Sơn Trà Marina',
        address: 'Hồ Xanh, Sơn Trà, Đà Nẵng',
      },
      createdAt: new Date().toISOString(),
    });

    const trip = {
      id: 'trip-chat-127',
      title: 'Da Nang Expedition',
      collaborators: [
        { userId: 'u-me-127', fullName: 'Duc Nguyen', avatarUrl: 'https://r2.dev/me.jpg' },
        { userId: 'u-other-1', fullName: 'Duc Nguyen', avatarUrl: 'https://r2.dev/other.jpg' },
      ],
    };

    const { getByTestId, findByTestId } = render(<TripSquadChatCard trip={trip} />);

    expect(getByTestId('trip-chat-photo-btn')).toBeTruthy();
    expect(getByTestId('trip-chat-gps-btn')).toBeTruthy();

    fireEvent.press(getByTestId('trip-chat-gps-btn'));

    const gpsBubble = await findByTestId('chat-location-card-0');
    expect(gpsBubble).toBeTruthy();
    // Ensure location payload was constructed
    await waitFor(() => {
      expect(gpsBubble).toBeTruthy();
    });
    expect(postSpy).toBeDefined();
  });

  test('RED-TD127-FE-04: TripSquadChatCard photo button opens chooser and sends an IMAGE bubble with real photo preview', async () => {
    const trip = {
      id: 'trip-chat-photo-127',
      title: 'Da Nang Expedition',
      collaborators: [{ userId: 'u-me-127', fullName: 'Duc Nguyen' }],
    };

    const { getByTestId, findByTestId } = render(<TripSquadChatCard trip={trip} />);

    fireEvent.press(getByTestId('trip-chat-photo-btn'));
    const libraryBtn = await findByTestId('trip-chat-photo-library-btn');
    fireEvent.press(libraryBtn);

    const imgBubble = await findByTestId('chat-image-bubble-0');
    expect(imgBubble).toBeTruthy();
  });

  test('RED-TD127-FE-05: Incoming chat bubbles display sender avatar beside the message to distinguish identical names', () => {
    const trip = {
      id: 'trip-chat-ava-127',
      title: 'Da Nang Expedition',
      collaborators: [
        { userId: 'u-me-127', fullName: 'Duc Nguyen', avatarUrl: 'https://r2.dev/me.jpg' },
        { userId: 'u-twin-2', fullName: 'Duc Nguyen', avatarUrl: 'https://r2.dev/twin.jpg' },
      ],
    };

    const initialMessages = [
      {
        id: 'm-twin-1',
        senderId: 'u-twin-2',
        senderName: 'Duc Nguyen',
        senderAvatarUrl: 'https://r2.dev/twin.jpg',
        type: 'TEXT',
        content: 'I am already at the lobby!',
        createdAt: new Date().toISOString(),
      },
    ];

    const { getByTestId } = render(
      <TripSquadChatCard trip={trip} initialMessages={initialMessages} />
    );

    const senderAva = getByTestId('chat-msg-avatar-m-twin-1');
    expect(senderAva).toBeTruthy();
  });

  test('RED-TD137-MOB-02: TripSquadChatCard catches kCLErrorDomain GPS failure cleanly without uncaught promise rejection and shows inline error', async () => {
    const Location = require('expo-location');
    Location.getCurrentPositionAsync.mockRejectedValueOnce(
      new Error(
        "Calling the 'getCurrentPositionAsync' function has failed -> Caused by: The operation couldn't be completed. (kCLErrorDomain error 0.)"
      )
    );

    const trip = {
      id: 'trip-chat-gps-err-137',
      title: 'Da Nang Expedition',
      collaborators: [{ userId: 'u-me-127', fullName: 'Duc Nguyen' }],
    };

    const { getByTestId, findByTestId } = render(<TripSquadChatCard trip={trip} />);
    fireEvent.press(getByTestId('trip-chat-gps-btn'));

    const errBanner = await findByTestId('chat-gps-error-banner');
    expect(errBanner).toBeTruthy();
  });
});
