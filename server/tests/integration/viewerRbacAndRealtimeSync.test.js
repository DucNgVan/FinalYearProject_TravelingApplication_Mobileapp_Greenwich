const http = require('http');
const request = require('supertest');
const { io: createClient } = require('socket.io-client');
const app = require('../../src/app');
const userRepository = require('../../src/repositories/user.repository');
const tokenService = require('../../src/services/token.service');
const { attachChatSocket, closeChatSocket } = require('../../src/realtime/chat.socket');

describe('TDD RED (TD-118): Strict VIEWER RBAC & Real-Time WebSocket Trip Sync', () => {
  let owner;
  let viewer;
  let ownerToken;
  let viewerToken;
  let tripId;
  let ownerPackingItemId;

  beforeAll(async () => {
    const suffix = Date.now();
    owner = await userRepository.create({
      email: `td118_owner_${suffix}@nomadix.vn`,
      passwordHash: 'hash-owner',
      fullName: 'Owner Duc',
    });
    viewer = await userRepository.create({
      email: `td118_viewer_${suffix}@nomadix.vn`,
      passwordHash: 'hash-viewer',
      fullName: 'Viewer Linh',
    });

    ownerToken = tokenService.generateAccessToken({ userId: owner.id, email: owner.email, role: 'traveler' });
    viewerToken = tokenService.generateAccessToken({ userId: viewer.id, email: viewer.email, role: 'traveler' });

    const createRes = await request(app)
      .post('/api/v1/itineraries')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        title: 'Da Nang RBAC Plan',
        destinationCity: 'Da Nang',
        startDate: '2026-12-20',
        endDate: '2026-12-22',
        visibility: 'PRIVATE',
        days: [
          {
            dayNumber: 1,
            dayIndex: 1,
            items: [
              { id: 'stop-rbac-1', name: 'Dragon Bridge', lat: 16.0611, lng: 108.2272 },
            ],
          },
        ],
      });
    tripId = createRes.body.data.itinerary.id || createRes.body.data.itinerary._id;

    // Invite & accept viewer
    await request(app)
      .post(`/api/v1/itineraries/${tripId}/collaborators`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ email: viewer.email, role: 'VIEWER' });

    await request(app)
      .patch(`/api/v1/itineraries/${tripId}/collaborators/${viewer.id}/status`)
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ status: 'ACCEPTED' });

    // Owner adds 1 packing item
    const addPackRes = await request(app)
      .post(`/api/v1/itineraries/${tripId}/packing-list`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ title: 'Power Bank', category: 'Electronics', assignee: 'Owner Duc' });
    ownerPackingItemId = addPackRes.body.data.id;
  });

  test('RED-TD118-BE-01: VIEWER can read trip & packing list, but is strictly blocked (403) from renaming, editing packing, editing stops, or uploading memories', async () => {
    // 1. Viewer CAN read trip and packing list
    const readTripRes = await request(app)
      .get(`/api/v1/itineraries/${tripId}`)
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(readTripRes.status).toBe(200);

    const readPackRes = await request(app)
      .get(`/api/v1/itineraries/${tripId}/packing-list`)
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(readPackRes.status).toBe(200);
    expect(readPackRes.body.data).toHaveLength(1);

    // 2. Viewer CANNOT rename trip
    const renameRes = await request(app)
      .patch(`/api/v1/itineraries/${tripId}`)
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ title: 'Hacked Title' });
    expect(renameRes.status).toBe(403);

    // 3. Viewer CANNOT add packing item
    const addPackRes = await request(app)
      .post(`/api/v1/itineraries/${tripId}/packing-list`)
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ title: 'Unauthorized Item', category: 'General' });
    expect(addPackRes.status).toBe(403);

    // 4. Viewer CANNOT toggle packing item
    const togglePackRes = await request(app)
      .patch(`/api/v1/itineraries/${tripId}/packing-list/${ownerPackingItemId}/toggle`)
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(togglePackRes.status).toBe(403);

    // 5. Viewer CANNOT delete packing item
    const deletePackRes = await request(app)
      .delete(`/api/v1/itineraries/${tripId}/packing-list/${ownerPackingItemId}`)
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(deletePackRes.status).toBe(403);

    // 6. Viewer CANNOT edit stops
    const editStopRes = await request(app)
      .patch(`/api/v1/itineraries/${tripId}/days/1/edit`)
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ action: 'REMOVE', targetStopId: 'stop-rbac-1' });
    expect(editStopRes.status).toBe(403);

    // 7. Viewer CANNOT add trip memory photo
    const memRes = await request(app)
      .post(`/api/v1/trips/${tripId}/memories`)
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ note: 'Viewer trying to add photo', stopId: 'stop-rbac-1' });
    expect(memRes.status).toBe(403);
  });

  test('RED-TD118-BE-02: Real-time Socket.IO pushes chat:message and trip:updated (MEMORY_ADDED & PACKING_UPDATED) instantaneously across squad devices', async () => {
    const httpServer = http.createServer(app);
    const ioServer = attachChatSocket(httpServer);
    await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
    const { port } = httpServer.address();
    const baseUrl = `http://127.0.0.1:${port}`;

    let viewerSocket = null;
    try {
      viewerSocket = createClient(baseUrl, {
        transports: ['websocket'],
        reconnection: false,
        auth: { token: viewerToken },
      });

      await new Promise((resolve, reject) => {
        viewerSocket.on('connect', resolve);
        viewerSocket.on('connect_error', reject);
      });

      viewerSocket.emit('trip:join', { tripId });
      await new Promise((r) => setTimeout(r, 50));

      const waitEvent = (eventName, predicate, timeoutMs = 1500) =>
        new Promise((resolve, reject) => {
          const timer = setTimeout(() => {
            viewerSocket.off(eventName, handler);
            reject(new Error(`Timeout waiting for ${eventName}`));
          }, timeoutMs);
          function handler(payload) {
            if (!predicate || predicate(payload)) {
              clearTimeout(timer);
              viewerSocket.off(eventName, handler);
              resolve(payload);
            }
          }
          viewerSocket.on(eventName, handler);
        });

      // 1. Instant Squad Chat push
      const chatEvtPromise = waitEvent('chat:message', (p) => p?.message?.content === 'Meet at lobby 8AM!');
      const chatRes = await request(app)
        .post(`/api/v1/trips/${tripId}/chat`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ content: 'Meet at lobby 8AM!' });
      expect(chatRes.status).toBe(201);
      const chatEvt = await chatEvtPromise;
      expect(chatEvt.message.content).toBe('Meet at lobby 8AM!');

      // 2. Instant Packing Update push
      const packEvtPromise = waitEvent(
        'trip:updated',
        (p) => p?.tripId === tripId && p?.eventType === 'PACKING_UPDATED'
      );
      const packRes = await request(app)
        .post(`/api/v1/itineraries/${tripId}/packing-list`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ title: 'Rain Jacket', category: 'Gear' });
      expect(packRes.status).toBe(201);
      const packEvt = await packEvtPromise;
      expect(packEvt.tripId).toBe(tripId);

      // 3. Instant Photo Memory push
      const memEvtPromise = waitEvent(
        'trip:updated',
        (p) => p?.tripId === tripId && p?.eventType === 'MEMORY_ADDED'
      );
      const memRes = await request(app)
        .post(`/api/v1/trips/${tripId}/memories`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          stopId: 'stop-rbac-1',
          dayNumber: 1,
          note: 'Sunset view at Dragon Bridge!',
          photoUri: 'https://pub-f221d1e71c7047498ed6f79267e39802.r2.dev/test.jpg',
        });
      expect(memRes.status).toBe(201);
      const memEvt = await memEvtPromise;
      expect(memEvt.tripId).toBe(tripId);
    } finally {
      if (viewerSocket) viewerSocket.disconnect();
      if (typeof closeChatSocket === 'function') closeChatSocket();
      else if (ioServer) ioServer.close();
      await new Promise((resolve) => httpServer.close(resolve));
    }
  });
});
