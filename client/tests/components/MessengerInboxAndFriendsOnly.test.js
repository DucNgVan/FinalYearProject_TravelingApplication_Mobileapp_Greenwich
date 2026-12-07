import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import ChatScreen from '../../src/screens/chat/ChatScreen';
import { useAuthStore } from '../../src/stores/auth.store';
import { useThemeStore } from '../../src/stores/theme.store';
import { useSocialStore } from '../../src/stores/social.store';

describe('TD-92 TDD RED: Messenger Vertical Inbox UI & Strict Friends-Only Messaging', () => {
  beforeEach(() => {
    useThemeStore.getState().setThemeMode('light');
    useAuthStore.setState({
      user: { id: 'u1', fullName: 'Duc Nguyen', email: 'abc@gmail.com' },
      isAuthenticated: true,
      isGuest: false,
    });
    useSocialStore.setState({
      posts: [],
      conversations: [
        {
          id: 'conv-friend-1',
          title: 'Koukkai Pmv',
          isGroup: false,
          participants: ['u1', 'u-friend-1'],
          readBy: ['u-friend-1'], // unread by u1 -> blue dot!
          lastMessageAt: new Date(Date.now() - 2 * 60 * 1000).toISOString(),
          messages: [
            {
              id: 'm1',
              senderId: 'u-friend-1',
              senderName: 'Koukkai Pmv',
              type: 'TEXT',
              content: 'Are we meeting at My Khe Beach at 5pm?',
              readBy: ['u-friend-1'],
              createdAt: new Date(Date.now() - 2 * 60 * 1000).toISOString(),
            },
          ],
        },
        {
          id: 'conv-group-1',
          title: 'Da Nang Squad',
          isGroup: true,
          participants: ['u1', 'u-friend-1', 'u-friend-2'],
          readBy: ['u1', 'u-friend-1'],
          lastMessageAt: new Date(Date.now() - 30 * 60 * 1000).toISOString(),
          messages: [
            {
              id: 'm2',
              senderId: 'u1',
              senderName: 'Duc Nguyen',
              type: 'TEXT',
              content: 'Booked the hotel!',
              readBy: ['u1', 'u-friend-1'],
              createdAt: new Date(Date.now() - 30 * 60 * 1000).toISOString(),
            },
          ],
        },
      ],
      directoryUsers: [
        { id: 'u-friend-1', fullName: 'Koukkai Pmv', email: 'koukkai@nomadix.app', friendshipStatus: 'ACCEPTED' },
        { id: 'u-friend-2', fullName: 'Tam Lien', email: 'tam@nomadix.app', friendshipStatus: 'ACCEPTED' },
        { id: 'u-stranger-3', fullName: 'Nguyen Phuc', email: 'phuc@nomadix.app', friendshipStatus: 'NONE' },
      ],
      incomingRequests: [
        {
          requesterId: 'u-incoming-4',
          requesterName: 'Minh Anh',
          requesterEmail: 'minhanh@nomadix.app',
          status: 'PENDING',
        },
      ],
      outgoingRequests: [],
      activeConversationId: null,
      blockedUserIds: [],
      reportedPostIds: [],
    });
  });

  test('RED-MSG-UI-01: Chats tab displays Messenger-style vertical inbox rows with unread dot, group stacked avatar, tap-to-open thread & back button', () => {
    const { getByTestId, getByText, queryByTestId } = render(<ChatScreen />);

    // Inbox list renders vertically first (NOT auto-trapped inside a single chat thread)
    expect(getByTestId('dm-inbox-list')).toBeTruthy();
    expect(getByTestId('dm-conv-row-conv-friend-1')).toBeTruthy();
    expect(getByTestId('dm-conv-row-conv-group-1')).toBeTruthy();

    // Unread blue indicator dot on unread conversation & stacked group avatar on group row
    expect(getByTestId('dm-unread-dot-conv-friend-1')).toBeTruthy();
    expect(getByTestId('dm-group-stacked-avatar-conv-group-1')).toBeTruthy();

    // Message preview & relative time appear on inbox rows
    expect(getByText(/Are we meeting at My Khe Beach/i)).toBeTruthy();
    expect(getByText(/You: Booked the hotel!/i)).toBeTruthy();

    // Composer is hidden while browsing inbox; tapping a row opens the full conversation thread
    expect(queryByTestId('dm-message-input')).toBeNull();
    fireEvent.press(getByTestId('dm-conv-row-conv-friend-1'));
    expect(getByTestId('dm-thread-view')).toBeTruthy();
    expect(getByTestId('dm-message-input')).toBeTruthy();
    expect(getByTestId('dm-back-to-inbox-btn')).toBeTruthy();

    // Tapping Back returns smoothly to vertical inbox list
    fireEvent.press(getByTestId('dm-back-to-inbox-btn'));
    expect(getByTestId('dm-inbox-list')).toBeTruthy();
  });

  test('RED-MSG-UI-02: Non-friends cannot be messaged directly; user must send/accept Friend Request before Chat unlocks', () => {
    const { getByTestId, queryByTestId, getByText } = render(<ChatScreen />);

    // Switch to Friends tab
    fireEvent.press(getByTestId('dm-tab-friends'));

    // Incoming friend request displays real user name with Accept & Decline buttons
    expect(getByText('Minh Anh')).toBeTruthy();
    expect(getByTestId('dm-accept-friend-u-incoming-4')).toBeTruthy();
    expect(getByTestId('dm-decline-friend-u-incoming-4')).toBeTruthy();

    // Stranger (Nguyen Phuc) has Add Friend ONLY — NO Chat button!
    expect(getByTestId('dm-add-friend-u-stranger-3')).toBeTruthy();
    expect(queryByTestId('dm-start-user-u-stranger-3')).toBeNull();

    // Store guard strictly blocks non-friend DM attempts
    const blockedResult = useSocialStore.getState().openChatWithAuthor({
      authorId: 'u-stranger-3',
      authorName: 'Nguyen Phuc',
      currentUserId: 'u1',
    });
    expect(blockedResult).toBeNull();

    // Sending friend request moves stranger to Requested state (still cannot chat until accepted)
    fireEvent.press(getByTestId('dm-add-friend-u-stranger-3'));
    expect(getByText('Requested')).toBeTruthy();

    // Accepting incoming friend request unlocks Chat for Minh Anh!
    fireEvent.press(getByTestId('dm-accept-friend-u-incoming-4'));
    expect(getByTestId('dm-start-user-u-incoming-4')).toBeTruthy();
  });
});
