/**
 * Deliverable 3.4 — Real-Time Direct Messaging Gateway (Socket.io + Redis Pub/Sub)
 *
 * Supports:
 *  - 1-1 Direct Chat & Group Trip Planning Chat rooms.
 *  - Rich Travel Payloads: TEXT, IMAGE, LOCATION_CARD (GPS spot pin), POST_CARD (shared post).
 *  - Multi-server horizontal scaling via Redis Pub/Sub channel fan-out.
 *  - Real-time Typing Indicators (typing:start / typing:stop) & Read Receipts (message:read).
 *  - Mandatory Two-Way Block check before delivering any direct message.
 */

export type ChatMessageType = 'TEXT' | 'IMAGE' | 'LOCATION_CARD' | 'POST_CARD';

export interface ChatMessagePayload {
  id: string;
  conversationId: string;
  senderId: string;
  type: ChatMessageType;
  content: string;
  attachment?: {
    placeName?: string;
    city?: string;
    lat?: number;
    lng?: number;
    postId?: string;
    imageUrl?: string;
  };
  createdAt: string;
  readBy: string[];
}

export interface RedisPubSubAdapter {
  publish(channel: string, message: string): Promise<number>;
  subscribe(channel: string, onMessage: (raw: string) => void): Promise<void>;
}

export interface SocketServerLike {
  to(room: string): { emit(event: string, payload: unknown): void };
}

export interface ChatBlockChecker {
  isBlockedTwoWay(userA: string, userB: string): Promise<boolean>;
}

export class TravelChatGateway {
  private readonly channelPrefix = 'nomadix:chat:conv:';

  constructor(
    private readonly io: SocketServerLike,
    private readonly redisPubSub: RedisPubSubAdapter,
    private readonly blockChecker: ChatBlockChecker
  ) {}

  public getRoomKey(conversationId: string): string {
    return `conv:${conversationId}`;
  }

  public async subscribeConversationAcrossNodes(conversationId: string): Promise<void> {
    const channel = `${this.channelPrefix}${conversationId}`;
    await this.redisPubSub.subscribe(channel, (raw) => {
      const parsed = JSON.parse(raw) as { event: string; payload: unknown };
      this.io.to(this.getRoomKey(conversationId)).emit(parsed.event, parsed.payload);
    });
  }

  public async handleSendMessage(params: {
    message: ChatMessagePayload;
    recipientIds: string[];
  }): Promise<ChatMessagePayload> {
    const { message, recipientIds } = params;

    // Enforce Two-Way Block for direct 1-1 conversations
    if (recipientIds.length === 1) {
      const blocked = await this.blockChecker.isBlockedTwoWay(message.senderId, recipientIds[0]);
      if (blocked) {
        throw new Error('CHAT_BLOCKED: Direct messaging is disabled between blocked accounts.');
      }
    }

    const channel = `${this.channelPrefix}${message.conversationId}`;
    await this.redisPubSub.publish(
      channel,
      JSON.stringify({ event: 'message:new', payload: message })
    );

    return message;
  }

  public async emitTypingIndicator(params: {
    conversationId: string;
    userId: string;
    isTyping: boolean;
  }): Promise<void> {
    const channel = `${this.channelPrefix}${params.conversationId}`;
    await this.redisPubSub.publish(
      channel,
      JSON.stringify({
        event: params.isTyping ? 'typing:start' : 'typing:stop',
        payload: {
          conversationId: params.conversationId,
          userId: params.userId,
          at: new Date().toISOString(),
        },
      })
    );
  }

  public async emitReadReceipt(params: {
    conversationId: string;
    userId: string;
    lastReadMessageId: string;
  }): Promise<void> {
    const channel = `${this.channelPrefix}${params.conversationId}`;
    await this.redisPubSub.publish(
      channel,
      JSON.stringify({
        event: 'message:read',
        payload: {
          conversationId: params.conversationId,
          userId: params.userId,
          lastReadMessageId: params.lastReadMessageId,
          readAt: new Date().toISOString(),
        },
      })
    );
  }
}
