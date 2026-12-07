import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import DirectMessageModal from '../../src/components/social/DirectMessageModal';
import { useSocialStore } from '../../src/stores/social.store';
import { useAuthStore } from '../../src/stores/auth.store';

describe('Phase 5 TDD RED: WhatsApp-Style Direct & Group Chat UI (Zero Self-DM)', () => {
  beforeEach(() => {
    useAuthStore.setState({
      user: { id: 'user-me-001', fullName: 'Duc Nguyen', email: 'abc@gmail.com' },
      isAuthenticated: true,
    });
    useSocialStore.setState({
      conversations: [],
      directoryUsers: [
        { id: 'user-me-001', fullName: 'Duc Nguyen', email: 'abc@gmail.com', friendshipStatus: 'NONE' },
        { id: 'user-bob-002', fullName: 'Bob Tran', email: 'bob@nomadix.vn', friendshipStatus: 'ACCEPTED' },
        { id: 'user-linh-003', fullName: 'Linh Le', email: 'linh@nomadix.vn', friendshipStatus: 'ACCEPTED' },
      ],
      incomingRequests: [],
      activeConversationId: null,
      fetchConversations: jest.fn(),
      fetchDirectoryUsers: jest.fn(),
      fetchFriendRequests: jest.fn(),
    });
  });

  test('RED-WA-UI-01: openChatWithAuthor strictly blocks messaging yourself', () => {
    const result = useSocialStore.getState().openChatWithAuthor({
      authorId: 'user-me-001',
      authorName: 'Duc Nguyen',
      currentUserId: 'user-me-001',
    });

    expect(result).toBeNull();
    expect(useSocialStore.getState().conversations).toHaveLength(0);
  });

  test('RED-WA-UI-02: DirectMessageModal excludes current user, renders Chats/Friends/New Group tabs, and creates multi-member group', () => {
    const { getByTestId, queryByTestId } = render(
      <DirectMessageModal visible={true} onClose={jest.fn()} />
    );

    // Must have WhatsApp-style tabs: Chats, Friends, New Group
    expect(getByTestId('dm-tab-chats')).toBeTruthy();
    expect(getByTestId('dm-tab-friends')).toBeTruthy();
    expect(getByTestId('dm-tab-group')).toBeTruthy();

    // Switch to Friends tab: MUST NOT show myself (user-me-001)
    fireEvent.press(getByTestId('dm-tab-friends'));
    expect(queryByTestId('dm-start-user-user-me-001')).toBeNull();
    expect(getByTestId('dm-start-user-user-bob-002')).toBeTruthy();

    // Switch to New Group tab and create a 3-person group (Me + Bob + Linh)
    fireEvent.press(getByTestId('dm-tab-group'));
    fireEvent.changeText(getByTestId('dm-group-title-input'), 'Hoi An Crew');
    fireEvent.press(getByTestId('dm-group-member-user-bob-002'));
    fireEvent.press(getByTestId('dm-group-member-user-linh-003'));
    fireEvent.press(getByTestId('dm-create-group-btn'));

    const convs = useSocialStore.getState().conversations;
    expect(convs.some((c) => c.isGroup && c.title === 'Hoi An Crew')).toBe(true);
  });
});
