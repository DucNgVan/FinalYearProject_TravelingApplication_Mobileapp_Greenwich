const fs = require('fs');
const path = require('path');
const request = require('supertest');
const app = require('../../src/app');
const { generateAccessToken } = require('../../src/services/token.service');
const chatSocket = require('../../src/realtime/chat.socket');

describe('TDD RED (TD-161): Refund PNR/Legacy Resilience, Admin Bookings & Ledger API, Support Socket.IO Realtime & UI/UX Pro Max Admin Console', () => {
  const userId = `u-td161-${Date.now()}`;
  const userToken = generateAccessToken({
    userId,
    email: 'traveler.td161@nomadix.app',
    fullName: 'Minh Anh',
    role: 'traveler',
  });
  const adminToken = generateAccessToken({
    userId: 'agent-desk-01',
    email: 'support.desk@nomadix.app',
    fullName: 'Alex Danvers',
    role: 'ADMIN',
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  async function seedLegacyFlightBooking(overrides = {}) {
    const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const pnr = overrides.pnr || `NX${suffix.slice(-5)}`;
    const res = await request(app)
      .post('/api/v1/bookings/flights')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        pnr,
        paymentRef: `NX-PAY-161-${suffix}`,
        totalAmount: 2650000,
        currency: 'VND',
        provider: 'DUFFEL',
        duffelOrderId: null,
        serviceFee: 150000,
        availableActions: [],
        conditionsSnapshot: {
          refund_before_departure: null,
          change_before_departure: null,
        },
        flight: {
          id: `off_legacy_${suffix}`,
          airlineCode: 'VN',
          airlineName: 'Vietnam Airlines',
          flightNumber: 'VN-240',
          origin: 'SGN',
          destination: 'HAN',
          departureTime: '2027-04-01T08:00:00Z',
          arrivalTime: '2027-04-01T10:15:00Z',
          durationMinutes: 135,
          stops: 0,
          cabinClass: 'ECONOMY',
        },
        passengers: [{ fullName: 'Minh Anh', email: 'traveler.td161@nomadix.app', seat: '11A' }],
        ...overrides,
      });
    expect(res.status).toBe(201);
    return res.body.data.ticket;
  }

  test('RED-TD161-01: Legacy CONFIRMED flight booking without duffelOrderId & PNR reference lookup supports Quote -> Confirm cancellation cleanly', async () => {
    const ticket = await seedLegacyFlightBooking();
    expect(ticket.pnr).toBeTruthy();

    // Lookup live-state & request cancellation quote using PNR instead of UUID
    const liveRes = await request(app)
      .get(`/api/v1/bookings/${encodeURIComponent(ticket.pnr)}/live-state`)
      .set('Authorization', `Bearer ${userToken}`);

    expect(liveRes.status).toBe(200);
    expect(liveRes.body.data.availableActions).toContain('cancel');

    const quoteRes = await request(app)
      .post(`/api/v1/bookings/${encodeURIComponent(ticket.pnr)}/cancellations/quote`)
      .set('Authorization', `Bearer ${userToken}`);

    expect(quoteRes.status).toBe(200);
    expect(quoteRes.body.data.cancellationId).toBeTruthy();
    expect(quoteRes.body.data.postBookingStatus).toBe('CANCEL_QUOTED');

    const confirmRes = await request(app)
      .post(
        `/api/v1/bookings/${encodeURIComponent(ticket.pnr)}/cancellations/${encodeURIComponent(
          quoteRes.body.data.cancellationId
        )}/confirm`
      )
      .set('Authorization', `Bearer ${userToken}`)
      .set('Idempotency-Key', `idem-td161-${Date.now()}`)
      .send({ acknowledgedPolicy: true });

    expect(confirmRes.status).toBe(200);
    expect(['CANCELLED_REFUND_PENDING', 'REFUNDED', 'VOUCHER_ISSUED']).toContain(
      confirmRes.body.data.postBookingStatus
    );
  });

  test('RED-TD161-02: Admin Back-Office Booking & Internal Ledger endpoints list real bookings, return full ledger/audit, reconcile refunds, and block non-ADMIN users', async () => {
    const ticket = await seedLegacyFlightBooking();

    // Non-admin traveler MUST be blocked with 403
    const forbiddenRes = await request(app)
      .get('/api/v1/support/admin/bookings')
      .set('Authorization', `Bearer ${userToken}`);
    expect(forbiddenRes.status).toBe(403);

    // Admin lists all bookings
    const listRes = await request(app)
      .get('/api/v1/support/admin/bookings')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(listRes.status).toBe(200);
    expect(Array.isArray(listRes.body.data)).toBe(true);
    expect(listRes.body.data.some((b) => b.bookingReference === ticket.pnr || b.id === ticket.id)).toBe(true);

    // Admin fetches full booking + ledger + audit by PNR
    const detailRes = await request(app)
      .get(`/api/v1/support/admin/bookings/${encodeURIComponent(ticket.pnr)}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.data.booking.id).toBe(ticket.id);
    expect(Array.isArray(detailRes.body.data.ledgerEntries)).toBe(true);
    expect(Array.isArray(detailRes.body.data.auditEvents)).toBe(true);

    // Admin reconciles customer refund disbursement -> sets REFUNDED & records CUSTOMER_REFUND_DISPATCHED
    const reconcileRes = await request(app)
      .post(`/api/v1/support/admin/bookings/${encodeURIComponent(ticket.pnr)}/reconcile`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        action: 'COMPLETE_REFUND',
        refundAmountVnd: 2250000,
        note: 'Dispatched back to customer Visa card via Back-Office reconciliation',
      });

    expect(reconcileRes.status).toBe(200);
    expect(reconcileRes.body.data.booking.postBookingStatus).toBe('REFUNDED');
    expect(reconcileRes.body.data.booking.status).toBe('REFUNDED');
    expect(
      reconcileRes.body.data.ledgerEntries.some(
        (e) => e.entryType === 'CUSTOMER_REFUND_DISPATCHED' && Number(e.amountVnd) === 2250000
      )
    ).toBe(true);
  });

  test('RED-TD161-03: Support normalizes PAYMENT_REFUND -> REFUND_REQUEST and emits real-time Socket.IO events (support:reply & support:ticket_updated)', async () => {
    expect(typeof chatSocket.emitSupportReply).toBe('function');
    expect(typeof chatSocket.emitSupportTicketUpdate).toBe('function');

    const replySpy = jest.spyOn(chatSocket, 'emitSupportReply').mockImplementation(() => {});
    const updateSpy = jest.spyOn(chatSocket, 'emitSupportTicketUpdate').mockImplementation(() => {});

    // Create ticket using legacy Web category PAYMENT_REFUND
    const createRes = await request(app)
      .post('/api/v1/support/tickets')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        subject: 'Refund inquiry for SGN-HAN ticket',
        category: 'PAYMENT_REFUND',
        bookingRef: 'PNR-WEB-991',
        bookingSummary: 'SGN -> HAN • Vietnam Airlines',
        refundAmount: 1950000,
        message: 'Please check my refund status.',
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.data.category).toBe('REFUND_REQUEST');
    expect(createRes.body.data.refundStatus).toBe('REQUESTED');
    expect(updateSpy).toHaveBeenCalled();

    const ticketId = createRes.body.data.id;

    // Admin replies -> emits real-time support:reply to traveler & admin desk
    const msgRes = await request(app)
      .post(`/api/v1/support/tickets/${ticketId}/messages`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ message: 'Checking your PNR-WEB-991 refund right now!' });

    expect(msgRes.status).toBe(201);
    expect(replySpy).toHaveBeenCalledWith(
      expect.objectContaining({
        ticketId,
        userId,
        message: expect.objectContaining({
          senderRole: 'ADMIN',
          message: 'Checking your PNR-WEB-991 refund right now!',
        }),
      })
    );
  });

  test('RED-TD161-04: Redesigned /admin matches Nomadix Web UI/UX Pro Max palette, provides 3 real workspaces, auto-401 refresh, Socket.IO, zero emoji UI icons, and mirrors client/preview/admin.html', async () => {
    const res = await request(app).get('/admin');
    expect(res.status).toBe(200);
    const html = res.text;

    // Exact Nomadix Web Design Tokens (Light Warm Alabaster + Dark Surface + Midnight Navy + Pine Teal)
    expect(html).toContain('#F5F6F2');
    expect(html).toContain('#0E1B2C');
    expect(html).toContain('#0B7A75');
    expect(html).toContain('#121316');
    expect(html).toContain('#1C1D21');

    // Preserves backwards-compatible Support Desk identifiers & adds 3 job-specific workspaces
    expect(html).toContain('Booking & Customer Inspector');
    expect(html).toContain('Quick Macros');
    expect(html).toContain('Support Inbox');
    expect(html).toContain('Refunds & Bookings');
    expect(html).toContain('Social & Safety Reports');

    // Resilient real-time operations: auto-refresh on 401 + Socket.IO client + real Admin Bookings API
    expect(html).toContain('adminFetch');
    expect(html).toContain('/socket.io/socket.io.js');
    expect(html).toContain('/support/admin/bookings');

    // UI/UX Pro Max Rule: ZERO emoji icons in Admin UI
    expect(html).not.toMatch(/🙋|💳|✈|🏨|✅|➤/);

    // Mirror parity between server/public/admin.html and client/preview/admin.html
    const serverAdminPath = path.resolve(__dirname, '../../public/admin.html');
    const previewAdminPath = path.resolve(__dirname, '../../../client/preview/admin.html');
    expect(fs.readFileSync(serverAdminPath, 'utf8')).toBe(fs.readFileSync(previewAdminPath, 'utf8'));
  });
});
