import React from 'react';
import { render, act } from '@testing-library/react-native';
import apiClient from '../../../src/api/client';
import { useSocialStore } from '../../../src/stores/social.store';
import { useAuthStore } from '../../../src/stores/auth.store';
import { useThemeStore } from '../../../src/stores/theme.store';
import DirectMessageModal from '../../../src/components/social/DirectMessageModal';

jest.mock('../../../src/api/client', () => ({
  __esModule: true,
  default: {
    get: jest.fn(() => Promise.resolve([])),
    post: jest.fn(() => Promise.resolve({})),
    delete: jest.fn(() => Promise.resolve({})),
  },
}));

describe('TD-95 TDD RED: 2-Device Chat Delivery, TempConv Queueing & Live Polling', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useThemeStore.getState().setThemeMode('light');
    useAuthStore.setState({
      user: { id: 'user-a', fullName: 'Alice', email: 'alice@test.com' },
      isAuthenticated: true,
    });
    useSocialStore.setState({
      conversations: [],
      activeConversationId: null,
      directoryUsers: [
        { id: 'user-b', fullName: 'Bob', email: 'bob@test.com', friendshipStatus: 'ACCEPTED' },
      ],
      incomingRequests: [],
      outgoingRequests: [],
      blockedUserIds: [],
      chatError: null,
    });
  });

  test('RED-FE-CHAT-01: sendMessage omits null attachment on TEXT messages and marks deliveryStatus SENT or FAILED clearly on server response', async () => {
    useSocialStore.setState({
      conversations: [
        {
          id: 'conv-real-1',
          title: 'Bob',
          participants: ['user-a', 'user-b'],
          isGroup: false,
          readBy: ['user-a'],
          messages: [],
        },
      ],
      activeConversationId: 'conv-real-1',
    });

    apiClient.post.mockResolvedValueOnce({
      id: 'msg-srv-1',
      senderId: 'user-a',
      content: 'Hi Bob!',
      type: 'TEXT',
      createdAt: new Date().toISOString(),
    });

    await useSocialStore.getState().sendMessage('conv-real-1', {
      content: 'Hi Bob!',
      type: 'TEXT',
      attachment: null,
      senderId: 'user-a',
      senderName: 'Alice',
    });

    const sentPayload = apiClient.post.mock.calls[0][1];
    expect(sentPayload).not.toHaveProperty('attachment');
    const savedMsg = useSocialStore.getState().conversations[0].messages[0];
    expect(savedMsg.deliveryStatus).toBe('SENT');

    // Now simulate server failure -> MUST mark FAILED & populate chatError (never silent swallow!)
    apiClient.post.mockRejectedValueOnce(new Error('Network offline'));
    await useSocialStore.getState().sendMessage('conv-real-1', {
      content: 'Will fail',
      type: 'TEXT',
      senderId: 'user-a',
      senderName: 'Alice',
    });

    const failedMsg = useSocialStore.getState().conversations[0].messages[1];
    expect(failedMsg.deliveryStatus).toBe('FAILED');
    expect(useSocialStore.getState().chatError).toBeTruthy();
  });

  test('RED-FE-CHAT-02: Sending a message immediately after openChatWithAuthor waits for real MongoDB conversationId before posting to /messages', async () => {
    let resolveConvCreate;
    const pendingConv = new Promise((resolve) => {
      resolveConvCreate = resolve;
    });

    apiClient.post.mockImplementation((url) => {
      if (url === '/social/conversations') return pendingConv;
      return Promise.resolve({
        id: 'msg-real-99',
        content: 'First message!',
        type: 'TEXT',
        senderId: 'user-a',
        createdAt: new Date().toISOString(),
      });
    });

    const tempConvId = useSocialStore.getState().openChatWithAuthor({
      authorId: 'user-b',
      authorName: 'Bob',
      currentUserId: 'user-a',
    });

    // User immediately taps Send while POST /social/conversations is still in flight!
    const sendPromise = useSocialStore.getState().sendMessage(tempConvId, {
      content: 'First message!',
      type: 'TEXT',
      senderId: 'user-a',
      senderName: 'Alice',
    });

    // Before conversation creation resolves, /messages MUST NOT be called with tempConvId!
    const prematureCall = apiClient.post.mock.calls.find((c) => c[0].includes('/messages'));
    expect(prematureCall).toBeUndefined();

    // Resolve server conversation creation with real MongoDB ID
    resolveConvCreate({
      id: 'conv-mongo-real-888',
      participants: ['user-a', 'user-b'],
      isGroup: false,
      title: 'Bob',
      messages: [],
    });

    await sendPromise;

    const msgCall = apiClient.post.mock.calls.find((c) => c[0].includes('/messages'));
    expect(msgCall).toBeTruthy();
    expect(msgCall[0]).toBe('/social/conversations/conv-mongo-real-888/messages');
    // Local message MUST be preserved (never wiped by conversation merge!)
    const activeConv = useSocialStore
      .getState()
      .conversations.find((c) => c.id === 'conv-mongo-real-888');
    expect(activeConv.messages.some((m) => m.content === 'First message!')).toBe(true);
  });

  test('RED-FE-CHAT-03: DirectMessageModal polls for live incoming messages while open', () => {
    jest.useFakeTimers();
    try {
      apiClient.get.mockResolvedValue([]);
      render(<DirectMessageModal visible={true} onClose={jest.fn()} embedded={true} />);

      const initialCalls = apiClient.get.mock.calls.filter((c) =>
        String(c[0]).includes('/social/conversations')
      ).length;

      act(() => {
        jest.advanceTimersByTime(6000);
      });

      const afterPollCalls = apiClient.get.mock.calls.filter((c) =>
        String(c[0]).includes('/social/conversations')
      ).length;
      expect(afterPollCalls).toBeGreaterThan(initialCalls);
    } finally {
      jest.useRealTimers();
    }
  });
});
