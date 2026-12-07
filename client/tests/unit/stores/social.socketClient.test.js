import { useSocialStore } from '../../../src/stores/social.store';
import { resolveSocketBaseUrl } from '../../../src/realtime/chatSocket';

describe('TD-102 TDD RED: Frontend Socket.IO Client Store Handlers (Instant Message, Read Receipt, Typing & Online Presence)', () => {
  beforeEach(() => {
    useSocialStore.setState({
      conversations: [
        {
          id: 'conv-rt-1',
          title: 'Bob',
          participants: ['user-a', 'user-b'],
          isGroup: false,
          readBy: ['user-a'],
          lastMessageAt: '2026-12-09T10:00:00.000Z',
          messages: [
            {
              id: 'msg-1',
              senderId: 'user-a',
              senderName: 'Alice',
              type: 'TEXT',
              content: 'Hey Bob',
              createdAt: '2026-12-09T10:00:00.000Z',
            },
          ],
        },
      ],
      activeConversationId: 'conv-rt-1',
      onlineUserIds: [],
      typingByConversation: {},
      isSocketConnected: false,
    });
  });

  test('RED-FE-SOCK-01: resolveSocketBaseUrl strips /api/v1 and useSocialStore handles instant messages (deduped), read receipts, typing & online presence', () => {
    expect(resolveSocketBaseUrl('http://192.168.1.55:5001/api/v1')).toBe('http://192.168.1.55:5001');
    expect(resolveSocketBaseUrl('https://nomadix.onrender.com/api/v1/')).toBe('https://nomadix.onrender.com');

    const store = useSocialStore.getState();

    // 1. Instant incoming message appended without duplicates
    store.handleIncomingSocketMessage({
      conversationId: 'conv-rt-1',
      message: {
        id: 'msg-live-2',
        senderId: 'user-b',
        senderName: 'Bob',
        type: 'TEXT',
        content: 'Live from Device B!',
        createdAt: '2026-12-09T10:00:05.000Z',
      },
    });
    // Send duplicate event -> MUST NOT duplicate message!
    store.handleIncomingSocketMessage({
      conversationId: 'conv-rt-1',
      message: {
        id: 'msg-live-2',
        senderId: 'user-b',
        senderName: 'Bob',
        type: 'TEXT',
        content: 'Live from Device B!',
        createdAt: '2026-12-09T10:00:05.000Z',
      },
    });

    const convAfterMsg = useSocialStore.getState().conversations.find((c) => c.id === 'conv-rt-1');
    expect(convAfterMsg.messages).toHaveLength(2);
    expect(convAfterMsg.messages[1].content).toBe('Live from Device B!');

    // 2. Instant read receipt updates readBy
    store.handleSocketReadReceipt({ conversationId: 'conv-rt-1', userId: 'user-b' });
    const convAfterRead = useSocialStore.getState().conversations.find((c) => c.id === 'conv-rt-1');
    expect(convAfterRead.readBy).toContain('user-b');

    // 3. Typing indicator updates typingByConversation
    store.handleSocketTyping({
      conversationId: 'conv-rt-1',
      userId: 'user-b',
      userName: 'Bob',
      isTyping: true,
    });
    expect(useSocialStore.getState().typingByConversation['conv-rt-1']).toMatchObject({
      userId: 'user-b',
      userName: 'Bob',
      isTyping: true,
    });

    // 4. Online presence update
    store.setOnlineUserIds(['user-a', 'user-b']);
    expect(useSocialStore.getState().onlineUserIds).toEqual(['user-a', 'user-b']);
  });
});
