const http = require('http');
const request = require('supertest');
const { io: createClient } = require('socket.io-client');
const app = require('../../src/app');
const userRepository = require('../../src/repositories/user.repository');
const tokenService = require('../../src/services/token.service');

describe('TD-102 TDD RED: Socket.IO Real-Time Chat Gateway (JWT Auth, Presence, Typing, Instant Message & Read Receipts)', () => {
  test('RED-SOCK-01: chat.socket rejects unauthenticated sockets, broadcasts presence & typing, and pushes instant chat:message & chat:read events across 2 devices', async () => {
    const { attachChatSocket, closeChatSocket } = require('../../src/realtime/chat.socket');

    const httpServer = http.createServer(app);
    const ioServer = attachChatSocket(httpServer);

    await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
    const { port } = httpServer.address();
    const baseUrl = `http://127.0.0.1:${port}`;

    let sockUnauth = null;
    let sockA = null;
    let sockB = null;

    try {
      const emailA = `sock_a_${Date.now()}@nomadix.test`;
      const emailB = `sock_b_${Date.now()}@nomadix.test`;
      const uA = await userRepository.create({
        email: emailA,
        passwordHash: '$2b$12$dummyhashvalue123456789012345678901234567890123456789012',
        fullName: 'Socket Alice',
        role: 'traveler',
      });
      const uB = await userRepository.create({
        email: emailB,
        passwordHash: '$2b$12$dummyhashvalue123456789012345678901234567890123456789012',
        fullName: 'Socket Bob',
        role: 'traveler',
      });
      const tokenA = tokenService.generateAccessToken({ userId: uA.id, email: emailA, role: 'traveler' });
      const tokenB = tokenService.generateAccessToken({ userId: uB.id, email: emailB, role: 'traveler' });

      // 1. Unauthenticated socket MUST be rejected
      const unauthErr = await new Promise((resolve) => {
        sockUnauth = createClient(baseUrl, {
          transports: ['websocket'],
          reconnection: false,
          auth: {},
        });
        sockUnauth.on('connect_error', (err) => resolve(err));
        sockUnauth.on('connect', () => resolve(null));
      });
      expect(unauthErr).toBeTruthy();

      // Make Alice & Bob friends & create a conversation
      await request(app)
        .post('/api/v1/social/friends/request')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ targetUserId: uB.id });
      await request(app)
        .post('/api/v1/social/friends/accept')
        .set('Authorization', `Bearer ${tokenB}`)
        .send({ requesterUserId: uA.id });

      const convRes = await request(app)
        .post('/api/v1/social/conversations')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ participantIds: [uB.id], isGroup: false, title: 'Socket Bob' });
      expect(convRes.status).toBe(201);
      const convId = convRes.body.data.id;

      // 2. Connect Device A & Device B with valid JWTs
      sockA = createClient(baseUrl, { transports: ['websocket'], reconnection: false, auth: { token: tokenA } });
      sockB = createClient(baseUrl, { transports: ['websocket'], reconnection: false, auth: { token: tokenB } });

      const presenceSeenByB = new Promise((resolve) => {
        sockB.on('presence:update', (payload) => {
          if (Array.isArray(payload?.onlineUserIds) && payload.onlineUserIds.includes(uA.id) && payload.onlineUserIds.includes(uB.id)) {
            resolve(payload.onlineUserIds);
          }
        });
      });

      await Promise.all([
        new Promise((resolve) => sockA.on('connect', resolve)),
        new Promise((resolve) => sockB.on('connect', resolve)),
      ]);

      const onlineIds = await presenceSeenByB;
      expect(onlineIds).toContain(uA.id);
      expect(onlineIds).toContain(uB.id);

      // Join conversation room on both sockets
      sockA.emit('chat:join', { conversationId: convId });
      sockB.emit('chat:join', { conversationId: convId });
      await new Promise((r) => setTimeout(r, 80));

      // 3. Typing indicator from Device A -> instantly arrives on Device B
      const typingPromise = new Promise((resolve) => {
        sockB.once('chat:typing', (payload) => resolve(payload));
      });
      sockA.emit('chat:typing', { conversationId: convId, isTyping: true, userName: 'Socket Alice' });
      const typingEvt = await typingPromise;
      expect(typingEvt).toMatchObject({
        conversationId: convId,
        userId: uA.id,
        isTyping: true,
      });

      // 4. Device A posts message via REST -> Device B receives instant Socket.IO `chat:message`!
      const incomingMsgPromise = new Promise((resolve) => {
        sockB.once('chat:message', (payload) => resolve(payload));
      });
      const sendRes = await request(app)
        .post(`/api/v1/social/conversations/${convId}/messages`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ type: 'TEXT', content: 'Instant Socket Hello!', senderName: 'Socket Alice' });
      expect(sendRes.status).toBe(201);

      const liveMsgEvt = await incomingMsgPromise;
      expect(liveMsgEvt.conversationId).toBe(convId);
      expect(liveMsgEvt.message.content).toBe('Instant Socket Hello!');

      // 5. Device B marks conversation read -> Device A receives instant `chat:read` receipt!
      const readEvtPromise = new Promise((resolve) => {
        sockA.once('chat:read', (payload) => resolve(payload));
      });
      const readRes = await request(app)
        .post(`/api/v1/social/conversations/${convId}/read`)
        .set('Authorization', `Bearer ${tokenB}`);
      expect(readRes.status).toBe(200);

      const liveReadEvt = await readEvtPromise;
      expect(liveReadEvt).toMatchObject({
        conversationId: convId,
        userId: uB.id,
      });
    } finally {
      if (sockUnauth) sockUnauth.disconnect();
      if (sockA) sockA.disconnect();
      if (sockB) sockB.disconnect();
      if (typeof closeChatSocket === 'function') closeChatSocket();
      else if (ioServer) ioServer.close();
      await new Promise((resolve) => httpServer.close(resolve));
    }
  });
});
