const request = require('supertest');
const app = require('../../src/app');
const { generateAccessToken } = require('../../src/services/token.service');
const duffelProvider = require('../../src/providers/duffel.provider');
const bookingRepository = require('../../src/repositories/booking.repository');
const supportRepository = require('../../src/repositories/support.repository');

describe('TDD RED (TD-159): Post-Booking Duffel Flow A (Quote->Confirm), State Machine, Ledger & Back-Office Sync', () => {
  const userId = `u-pb-${Date.now()}`;
  const userToken = generateAccessToken({
    userId,
    email: 'traveler.pb@nomadix.app',
    fullName: 'Nguyen Van Duc',
    role: 'traveler',
  });
  const adminToken = generateAccessToken({
    userId: 'agent-desk-01',
    email: 'support.desk@nomadix.app',
    fullName: 'Linh Tran',
    role: 'ADMIN',
  });

  afterEach(() => {
    jest.restoreAllMocks();
    delete process.env.AIRLINE_ONLINE_SELF_SERVICE_BLOCKLIST;
  });

  async function seedFlightBooking(overrides = {}) {
    const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const payload = {
      pnr: `ZZ${suffix.slice(-5)}`,
      paymentRef: `NX-PAY-PB-${suffix}`,
      totalAmount: 3000000,
      currency: 'VND',
      provider: 'DUFFEL',
      duffelOrderId: overrides.duffelOrderId || `ord_test_${suffix}`,
      providerAmount: 115.0,
      providerCurrency: 'USD',
      fxRateApplied: 25000,
      serviceFee: 125000,
      conditionsSnapshot: overrides.conditionsSnapshot ?? {
        refund_before_departure: { allowed: true, penalty_amount: '15.00', penalty_currency: 'USD' },
        change_before_departure: null,
      },
      availableActions: overrides.availableActions ?? ['cancel', 'change'],
      airlineInitiatedChanges: overrides.airlineInitiatedChanges ?? [],
      flight: {
        id: `off_${suffix}`,
        airlineCode: overrides.airlineCode || 'ZZ',
        airlineName: overrides.airlineName || 'Duffel Airways',
        flightNumber: `${overrides.airlineCode || 'ZZ'}-101`,
        origin: 'SGN',
        destination: 'HAN',
        departureTime: '2027-02-15T08:00:00Z',
        arrivalTime: '2027-02-15T10:10:00Z',
        durationMinutes: 130,
        stops: 0,
        cabinClass: 'ECONOMY',
      },
      passengers: [
        { fullName: 'Nguyen Van Duc', email: 'traveler.pb@nomadix.app', seat: '12A' },
      ],
      ...overrides,
    };

    const res = await request(app)
      .post('/api/v1/bookings/flights')
      .set('Authorization', `Bearer ${userToken}`)
      .send(payload);
    expect(res.status).toBe(201);
    return res.body.data.ticket;
  }

  test('RED-PB-01: Live-state sync enforces available_actions, preserves null conditions, locks voluntary cancel on airline_initiated_changes and airline blocklist', async () => {
    const ticket = await seedFlightBooking({
      conditionsSnapshot: {
        refund_before_departure: null,
        change_before_departure: null,
      },
      availableActions: ['cancel', 'change'],
    });

    expect(ticket.conditionsSnapshot).toEqual({
      refund_before_departure: null,
      change_before_departure: null,
    });
    expect(ticket.postBookingStatus).toBe('BOOKED');

    // Case A: Duffel reports pending airline_initiated_changes -> MUST lock voluntary cancel
    jest.spyOn(duffelProvider, 'getOrder').mockResolvedValueOnce({
      id: ticket.duffelOrderId,
      available_actions: ['cancel', 'change'],
      conditions: { refund_before_departure: null, change_before_departure: null },
      airline_initiated_changes: [
        { id: 'aic_001', action_taken: null, added: [], removed: [] },
      ],
    });

    const liveRes = await request(app)
      .get(`/api/v1/bookings/${ticket.id}/live-state`)
      .set('Authorization', `Bearer ${userToken}`);

    expect(liveRes.status).toBe(200);
    expect(liveRes.body.data.postBookingStatus).toBe('AIRLINE_CHANGE_PENDING');
    expect(liveRes.body.data.voluntaryCancelLocked).toBe(true);
    expect(liveRes.body.data.availableActions).not.toContain('cancel');
    expect(liveRes.body.data.conditions.refund_before_departure).toBeNull();

    // Case B: Airline code in blocklist disables self-service cancel/change
    process.env.AIRLINE_ONLINE_SELF_SERVICE_BLOCKLIST = 'VJ,BL';
    const lccTicket = await seedFlightBooking({
      airlineCode: 'VJ',
      airlineName: 'Vietjet Air',
      availableActions: ['cancel', 'change'],
    });
    jest.spyOn(duffelProvider, 'getOrder').mockResolvedValueOnce({
      id: lccTicket.duffelOrderId,
      available_actions: ['cancel', 'change'],
      conditions: { refund_before_departure: null, change_before_departure: null },
      airline_initiated_changes: [],
    });

    const lccLive = await request(app)
      .get(`/api/v1/bookings/${lccTicket.id}/live-state`)
      .set('Authorization', `Bearer ${userToken}`);

    expect(lccLive.status).toBe(200);
    expect(lccLive.body.data.selfServiceDisabledByAirlinePolicy).toBe(true);
    expect(lccLive.body.data.availableActions).toEqual([]);
  });

  test('RED-PB-02: Flow A 2-Step Cancel (Quote -> Confirm) enforces expires_at re-quote, idempotency key, and breakdown transparency', async () => {
    const ticket = await seedFlightBooking();
    const futureExpiry = new Date(Date.now() + 10 * 60 * 1000).toISOString();

    jest.spyOn(duffelProvider, 'getOrder').mockResolvedValue({
      id: ticket.duffelOrderId,
      available_actions: ['cancel', 'change'],
      conditions: ticket.conditionsSnapshot,
      airline_initiated_changes: [],
    });

    jest.spyOn(duffelProvider, 'createOrderCancellation').mockResolvedValueOnce({
      id: 'ore_quote_01',
      order_id: ticket.duffelOrderId,
      refund_amount: '100.00',
      refund_currency: 'USD',
      refund_to: 'balance',
      expires_at: futureExpiry,
    });

    // Step 1: Quote
    const quoteRes = await request(app)
      .post(`/api/v1/bookings/${ticket.id}/cancellations/quote`)
      .set('Authorization', `Bearer ${userToken}`)
      .send();

    expect(quoteRes.status).toBe(200);
    expect(quoteRes.body.data.cancellationId).toBe('ore_quote_01');
    expect(quoteRes.body.data.expiresAt).toBe(futureExpiry);
    expect(quoteRes.body.data.refundTo).toBe('balance');
    expect(quoteRes.body.data.providerRefundAmount).toBe(100);
    expect(quoteRes.body.data.providerRefundCurrency).toBe('USD');
    expect(quoteRes.body.data.nomadixServiceFeeRetained).toBe(125000);
    expect(quoteRes.body.data.estimatedCustomerRefundVnd).toBeGreaterThan(0);
    expect(quoteRes.body.data.postBookingStatus).toBe('CANCEL_QUOTED');

    // Step 2: Confirm with Idempotency-Key (double-click must only hit Duffel once)
    const confirmSpy = jest
      .spyOn(duffelProvider, 'confirmOrderCancellation')
      .mockResolvedValueOnce({
        id: 'ore_quote_01',
        order_id: ticket.duffelOrderId,
        confirmed_at: new Date().toISOString(),
        refund_amount: '100.00',
        refund_currency: 'USD',
        refund_to: 'balance',
      });

    const idemKey = `idem-cancel-${Date.now()}`;
    const confirm1 = await request(app)
      .post(`/api/v1/bookings/${ticket.id}/cancellations/ore_quote_01/confirm`)
      .set('Authorization', `Bearer ${userToken}`)
      .set('Idempotency-Key', idemKey)
      .send({ acknowledgedPolicy: true });

    expect(confirm1.status).toBe(200);
    expect(confirm1.body.data.postBookingStatus).toBe('CANCELLED_REFUND_PENDING');
    expect(confirm1.body.data.refundTo).toBe('balance');
    expect(confirmSpy).toHaveBeenCalledTimes(1);

    // Second duplicate call with same Idempotency-Key MUST replay without hitting Duffel again
    const confirm2 = await request(app)
      .post(`/api/v1/bookings/${ticket.id}/cancellations/ore_quote_01/confirm`)
      .set('Authorization', `Bearer ${userToken}`)
      .set('Idempotency-Key', idemKey)
      .send({ acknowledgedPolicy: true });

    expect(confirm2.status).toBe(200);
    expect(confirm2.body.data.idempotentReplay).toBe(true);
    expect(confirmSpy).toHaveBeenCalledTimes(1);

    // Step 3: Expired quote returns 409 QUOTE_EXPIRED with fresh refreshedQuote
    const ticket2 = await seedFlightBooking();
    const pastExpiry = new Date(Date.now() - 60 * 1000).toISOString();
    const refreshedExpiry = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    jest
      .spyOn(duffelProvider, 'createOrderCancellation')
      .mockResolvedValueOnce({
        id: 'ore_expired_01',
        order_id: ticket2.duffelOrderId,
        refund_amount: '90.00',
        refund_currency: 'USD',
        refund_to: 'balance',
        expires_at: pastExpiry,
      })
      .mockResolvedValueOnce({
        id: 'ore_fresh_02',
        order_id: ticket2.duffelOrderId,
        refund_amount: '88.00',
        refund_currency: 'USD',
        refund_to: 'balance',
        expires_at: refreshedExpiry,
      });

    await request(app)
      .post(`/api/v1/bookings/${ticket2.id}/cancellations/quote`)
      .set('Authorization', `Bearer ${userToken}`)
      .send();

    const expiredConfirm = await request(app)
      .post(`/api/v1/bookings/${ticket2.id}/cancellations/ore_expired_01/confirm`)
      .set('Authorization', `Bearer ${userToken}`)
      .set('Idempotency-Key', `idem-exp-${Date.now()}`)
      .send({ acknowledgedPolicy: true });

    expect(expiredConfirm.status).toBe(409);
    expect(expiredConfirm.body.error.code).toBe('QUOTE_EXPIRED');
    expect(expiredConfirm.body.data.refreshedQuote.cancellationId).toBe('ore_fresh_02');
  });

  test('RED-PB-03: Duffel confirm error escalates to MANUAL_REVIEW + Back-Office ticket; Admin approveRefund syncs booking to REFUNDED + Ledger entry', async () => {
    const ticket = await seedFlightBooking();
    const futureExpiry = new Date(Date.now() + 10 * 60 * 1000).toISOString();

    jest.spyOn(duffelProvider, 'getOrder').mockResolvedValue({
      id: ticket.duffelOrderId,
      available_actions: ['cancel'],
      conditions: ticket.conditionsSnapshot,
      airline_initiated_changes: [],
    });
    jest.spyOn(duffelProvider, 'createOrderCancellation').mockResolvedValueOnce({
      id: 'ore_fail_01',
      order_id: ticket.duffelOrderId,
      refund_amount: '100.00',
      refund_currency: 'USD',
      refund_to: 'balance',
      expires_at: futureExpiry,
    });
    jest
      .spyOn(duffelProvider, 'confirmOrderCancellation')
      .mockRejectedValueOnce(new Error('Duffel API 422: order already checked in with airline'));

    await request(app)
      .post(`/api/v1/bookings/${ticket.id}/cancellations/quote`)
      .set('Authorization', `Bearer ${userToken}`)
      .send();

    const failedRes = await request(app)
      .post(`/api/v1/bookings/${ticket.id}/cancellations/ore_fail_01/confirm`)
      .set('Authorization', `Bearer ${userToken}`)
      .set('Idempotency-Key', `idem-fail-${Date.now()}`)
      .send({ acknowledgedPolicy: true });

    expect(failedRes.status).toBe(202);
    expect(failedRes.body.data.postBookingStatus).toBe('MANUAL_REVIEW');
    expect(failedRes.body.data.supportTicketId).toBeTruthy();

    // Verify audit event logged + Back-Office ticket created
    const auditEvents = await bookingRepository.listPostEvents(ticket.id);
    expect(auditEvents.some((e) => e.eventType === 'MANUAL_REVIEW_ESCALATED')).toBe(true);

    const createdTicket = await supportRepository.findTicketById(failedRes.body.data.supportTicketId);
    expect(createdTicket).toBeTruthy();
    expect(createdTicket.priority).toBe('URGENT');
    expect(createdTicket.bookingRef).toBe(ticket.pnr);

    // Admin approves refund on Back-Office -> MUST sync booking to REFUNDED + write Internal Ledger
    const approveRes = await request(app)
      .post(`/api/v1/support/admin/tickets/${createdTicket.id}/refund`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ agentName: 'Linh Tran', refundNote: 'Confirmed balance credit from Duffel' });

    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.refundStatus).toBe('APPROVED');

    const refreshedList = await request(app)
      .get('/api/v1/bookings')
      .set('Authorization', `Bearer ${userToken}`);
    const updatedBooking = refreshedList.body.data.bookedTickets.find((t) => t.id === ticket.id);
    expect(updatedBooking.status).toBe('REFUNDED');
    expect(updatedBooking.postBookingStatus).toBe('REFUNDED');

    const ledgerEntries = await bookingRepository.listLedgerEntries(ticket.id);
    expect(ledgerEntries.some((entry) => entry.entryType === 'REFUND_DISPATCHED')).toBe(true);
  });

  test('RED-PB-04: POST /api/v1/bookings/:id/manual-request routes partial passenger/leg split to Back-Office with order_id & PNR', async () => {
    const ticket = await seedFlightBooking();

    const splitRes = await request(app)
      .post(`/api/v1/bookings/${ticket.id}/manual-request`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        requestType: 'PARTIAL_SPLIT_CANCEL',
        details: 'Cancel only passenger #2 on return leg',
      });

    expect(splitRes.status).toBe(201);
    expect(splitRes.body.data.ticketId).toBeTruthy();
    expect(splitRes.body.data.bookingReference).toBe(ticket.pnr);
    expect(splitRes.body.data.duffelOrderId).toBe(ticket.duffelOrderId);
  });
});
