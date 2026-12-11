const request = require('supertest');
const app = require('../../src/app');
const userRepository = require('../../src/repositories/user.repository');
const tokenService = require('../../src/services/token.service');
const itineraryService = require('../../src/services/itinerary.service');
const supportService = require('../../src/services/support.service');
const chatSocket = require('../../src/realtime/chat.socket');

describe('TDD RED (TD-120): Blueprint Reports (Fake Location / Offensive Content) & Multi-Event Notifications System', () => {
  let owner;
  let member;
  let ownerToken;
  let memberToken;
  let adminToken;
  let trip;

  beforeAll(async () => {
    const suffix = Date.now();
    owner = await userRepository.create({
      email: `owner-notif-${suffix}@nomadix.vn`,
      passwordHash: 'hash-owner',
      fullName: 'Nguyen Van Duc',
    });
    member = await userRepository.create({
      email: `member-notif-${suffix}@nomadix.vn`,
      passwordHash: 'hash-member',
      fullName: 'Tran Minh Anh',
    });

    ownerToken = tokenService.generateAccessToken({
      userId: owner.id,
      email: owner.email,
      role: 'traveler',
    });
    memberToken = tokenService.generateAccessToken({
      userId: member.id,
      email: member.email,
      role: 'traveler',
    });
    adminToken = tokenService.generateAccessToken({
      userId: 'admin-agent-1',
      email: 'support@nomadix.app',
      role: 'admin',
    });

    trip = await itineraryService.createItinerary(owner.id, {
      title: 'Da Nang Squad Adventure',
      destinationCity: 'Da Nang',
      startDate: '2026-12-20',
      endDate: '2026-12-22',
      visibility: 'PRIVATE',
    });
  });

  test('RED-TD120-BE-01: POST /api/v1/social/reports accepts targetType BLUEPRINT with FAKE_LOCATION / SENSITIVE_CONTENT and creates a linked support ticket + confirmation notification', async () => {
    const res = await request(app)
      .post('/api/v1/social/reports')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        targetType: 'BLUEPRINT',
        targetId: trip.id,
        targetUserId: owner.id,
        reason: 'FAKE_LOCATION',
        details: 'Pinned cafe does not exist at this address and photos are misleading.',
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.targetType).toBe('BLUEPRINT');
    expect(res.body.data.reason).toBe('FAKE_LOCATION');
    expect(res.body.data.supportTicket).toBeDefined();
    expect(res.body.data.supportTicket.category).toBe('CONTENT_REPORT');
    expect(res.body.data.supportTicket.ticketNumber).toBeTruthy();

    // Reporter receives a persisted notification confirming report ticket
    const notifRes = await request(app)
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${memberToken}`);

    expect(notifRes.status).toBe(200);
    expect(notifRes.body.data.notifications.some((n) => n.type === 'SUPPORT' || n.type === 'REPORT')).toBe(true);
  });

  test('RED-TD120-BE-02: Squad Invite, Trip Chat, Support Ticket Admin Reply & Flight/Hotel notifications persist, emit Socket notification:new, and support read/read-all', async () => {
    const emitSpy = jest.spyOn(chatSocket, 'emitUserNotification');

    // 1. Invite member to squad plan -> member gets TRIP notification
    const inviteRes = await request(app)
      .post(`/api/v1/itineraries/${trip.id}/collaborators`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ email: member.email, role: 'EDITOR' });
    expect([200, 201]).toContain(inviteRes.status);

    // 2. Owner sends Squad Chat message -> member gets CHAT notification
    const chatRes = await request(app)
      .post(`/api/v1/trips/${trip.id}/chat`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ content: 'Meet at My Khe Beach at 8am!', senderName: owner.fullName });
    expect([200, 201]).toContain(chatRes.status);

    // 3. Member opens Support Ticket and Admin replies -> member gets SUPPORT notification
    const ticket = await supportService.createTicket({
      userId: member.id,
      userName: member.fullName,
      userEmail: member.email,
      subject: 'Flight refund inquiry',
      category: 'FLIGHT_SUPPORT',
      message: 'Please check my booking status.',
    });
    const adminReplyRes = await request(app)
      .post(`/api/v1/support/tickets/${ticket.id}/messages`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ message: 'Your flight refund has been processed!', senderRole: 'ADMIN', senderName: 'Nomadix Support' });
    expect([200, 201]).toContain(adminReplyRes.status);

    // 4. Client persists Flight & Hotel booking notifications via POST /api/v1/notifications
    const flightNotifRes = await request(app)
      .post('/api/v1/notifications')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        type: 'FLIGHT',
        title: 'Flight Ticket Confirmed',
        message: 'PNR VN-998822 · SGN → DAD confirmed.',
      });
    expect(flightNotifRes.status).toBe(201);

    const hotelNotifRes = await request(app)
      .post('/api/v1/notifications')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        type: 'HOTEL',
        title: 'Hotel Reservation Confirmed',
        message: 'Vinpearl Resort & Spa · 3 nights reserved.',
      });
    expect(hotelNotifRes.status).toBe(201);

    // Verify member's notification inbox contains ALL 5 event categories
    const listRes = await request(app)
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${memberToken}`);
    expect(listRes.status).toBe(200);

    const types = listRes.body.data.notifications.map((n) => n.type);
    expect(types).toContain('TRIP');
    expect(types).toContain('CHAT');
    expect(types).toContain('SUPPORT');
    expect(types).toContain('FLIGHT');
    expect(types).toContain('HOTEL');
    expect(listRes.body.data.unreadCount).toBeGreaterThanOrEqual(5);

    // Real-time Socket.IO notification:new was emitted
    expect(emitSpy).toHaveBeenCalled();

    // Mark single notification read
    const firstId = listRes.body.data.notifications[0].id;
    const readOneRes = await request(app)
      .patch(`/api/v1/notifications/${firstId}/read`)
      .set('Authorization', `Bearer ${memberToken}`);
    expect(readOneRes.status).toBe(200);

    // Mark all read -> unreadCount becomes 0
    const readAllRes = await request(app)
      .patch('/api/v1/notifications/read-all')
      .set('Authorization', `Bearer ${memberToken}`);
    expect(readAllRes.status).toBe(200);
    expect(readAllRes.body.data.unreadCount).toBe(0);

    emitSpy.mockRestore();
  });
});
