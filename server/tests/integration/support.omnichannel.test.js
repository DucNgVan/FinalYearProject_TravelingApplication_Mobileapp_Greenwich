const request = require('supertest');
const app = require('../../src/app');

describe('Integration Test: Booking.com-Style Omnichannel Support & Web Agent Console', () => {
  let agentToken;
  let createdTicketId;

  test('RED-OMNI-BE-01: Serves 3-Column Agent Console at GET /admin, issues Agent Session JWT, and executes 2-way Booking-linked Ticket + Refund workflow', async () => {
    // 1. Web Agent Console is served directly at GET /admin
    const adminHtmlRes = await request(app).get('/admin');
    expect(adminHtmlRes.status).toBe(200);
    expect(adminHtmlRes.text).toContain('Booking & Customer Inspector');
    expect(adminHtmlRes.text).toContain('Quick Macros');

    // 2. Agent Shift Session Login issues ADMIN JWT
    const sessionRes = await request(app)
      .post('/api/v1/support/admin/session')
      .send({ agentName: 'Alex Danvers', agentCode: 'NOMADIX-CS' });

    expect(sessionRes.status).toBe(200);
    expect(sessionRes.body.success).toBe(true);
    expect(sessionRes.body.data.token).toBeDefined();
    expect(sessionRes.body.data.agent.role).toBe('ADMIN');
    agentToken = sessionRes.body.data.token;

    // 3. Traveler submits a Booking-linked Support & Refund Inquiry (works with or without auth token)
    const createRes = await request(app)
      .post('/api/v1/support/tickets')
      .send({
        userName: 'Nguyen Van Duc',
        userEmail: 'ducnva.wk@gmail.com',
        subject: 'Refund Request for Flight SGN → HAN',
        category: 'REFUND_REQUEST',
        priority: 'HIGH',
        bookingRef: 'PNR-VN889',
        bookingSummary: 'SGN → HAN • Vietnam Airlines VN-0240',
        refundAmount: 1700000,
        message: 'Flight delayed over 3 hours, requesting full refund to Visa card.',
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.data.bookingRef).toBe('PNR-VN889');
    expect(createRes.body.data.refundStatus).toBe('REQUESTED');
    createdTicketId = createRes.body.data.id;

    // 4. Agent Console fetches queue and sees bookingRef, refundAmount, and embedded messages
    const queueRes = await request(app)
      .get('/api/v1/support/admin/tickets')
      .set('Authorization', `Bearer ${agentToken}`);

    expect(queueRes.status).toBe(200);
    const queuedTicket = queueRes.body.data.find((t) => t.id === createdTicketId);
    expect(queuedTicket).toBeDefined();
    expect(queuedTicket.bookingRef).toBe('PNR-VN889');
    expect(Array.isArray(queuedTicket.messages)).toBe(true);
    expect(queuedTicket.messages.length).toBeGreaterThanOrEqual(1);

    // 5. Agent claims ticket & sends live 2-way reply
    const claimRes = await request(app)
      .patch(`/api/v1/support/admin/tickets/${createdTicketId}/status`)
      .set('Authorization', `Bearer ${agentToken}`)
      .send({ status: 'IN_PROGRESS', assignedAgent: 'Alex Danvers' });

    expect(claimRes.status).toBe(200);
    expect(claimRes.body.data.assignedAgent).toBe('Alex Danvers');

    const replyRes = await request(app)
      .post(`/api/v1/support/tickets/${createdTicketId}/messages`)
      .set('Authorization', `Bearer ${agentToken}`)
      .send({ message: 'Verified airline delay on PNR-VN889. Processing your 1,700,000 VND refund now.' });

    expect(replyRes.status).toBe(201);
    expect(replyRes.body.data.senderRole).toBe('ADMIN');

    // 6. Customer Mobile App polls GET /api/v1/support/tickets/:id and receives Agent's reply
    const customerSyncRes = await request(app).get(`/api/v1/support/tickets/${createdTicketId}`);
    expect(customerSyncRes.status).toBe(200);
    expect(customerSyncRes.body.data.assignedAgent).toBe('Alex Danvers');
    expect(
      customerSyncRes.body.data.messages.some(
        (m) => m.senderRole === 'ADMIN' && m.message.includes('PNR-VN889')
      )
    ).toBe(true);

    // 7. Agent clicks 1-Click Approve Refund -> sets refundStatus APPROVED & status RESOLVED + system receipt message
    const refundRes = await request(app)
      .post(`/api/v1/support/admin/tickets/${createdTicketId}/refund`)
      .set('Authorization', `Bearer ${agentToken}`)
      .send({ refundNote: 'Approved 100% carrier delay waiver.' });

    expect(refundRes.status).toBe(200);
    expect(refundRes.body.data.refundStatus).toBe('APPROVED');
    expect(refundRes.body.data.status).toBe('RESOLVED');
  });
});
