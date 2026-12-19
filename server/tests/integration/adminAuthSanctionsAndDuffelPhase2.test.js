const crypto = require('crypto');
const request = require('supertest');
const app = require('../../src/app');
const { generateAccessToken } = require('../../src/services/token.service');
const duffelProvider = require('../../src/providers/duffel.provider');
const userRepository = require('../../src/repositories/user.repository');
const socialRepository = require('../../src/repositories/social.repository');
const { hashPassword } = require('../../src/utils/password.util');

describe('TDD RED (TD-163): Admin Auth Gate, User Sanctions/Unban, Duffel Flow B (3-Step Change) & Flow C (Signed Webhook)', () => {
  const userId = `u-td163-${Date.now()}`;
  const offenderId = `u-off-163-${Date.now()}`;
  const userToken = generateAccessToken({
    userId,
    email: 'traveler.td163@nomadix.app',
    fullName: 'Nguyen Van Duc',
    role: 'traveler',
  });
  const offenderToken = generateAccessToken({
    userId: offenderId,
    email: 'offender.td163@nomadix.app',
    fullName: 'Blocked User',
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
    delete process.env.DUFFEL_WEBHOOK_SECRET;
  });

  async function seedDuffelFlightBooking(overrides = {}) {
    const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const res = await request(app)
      .post('/api/v1/bookings/flights')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        pnr: `CH${suffix.slice(-4)}`,
        paymentRef: `NX-PAY-163-${suffix}`,
        totalAmount: 3000000,
        currency: 'VND',
        provider: 'DUFFEL',
        duffelOrderId: overrides.duffelOrderId || `ord_chg_${suffix}`,
        providerAmount: 115.0,
        providerCurrency: 'USD',
        fxRateApplied: 25000,
        serviceFee: 125000,
        conditionsSnapshot: {
          refund_before_departure: { allowed: true, penalty_amount: '20.00', penalty_currency: 'USD' },
          change_before_departure: { allowed: true, penalty_amount: '15.00', penalty_currency: 'USD' },
        },
        availableActions: ['cancel', 'change'],
        airlineInitiatedChanges: [],
        flight: {
          id: `off_chg_${suffix}`,
          airlineCode: 'ZZ',
          airlineName: 'Duffel Airways',
          flightNumber: 'ZZ-310',
          origin: 'SGN',
          destination: 'HAN',
          departureTime: '2027-06-10T08:00:00Z',
          arrivalTime: '2027-06-10T10:15:00Z',
          durationMinutes: 135,
          stops: 0,
          cabinClass: 'ECONOMY',
          sliceIds: ['sli_old_001'],
        },
        passengers: [{ fullName: 'Nguyen Van Duc', email: 'traveler.td163@nomadix.app', seat: '12A' }],
        ...overrides,
      });
    expect(res.status).toBe(201);
    return res.body.data.ticket;
  }

  test('RED-TD163-01: /api/v1/support/admin/session enforces Admin Auth Gate (Passcode or ADMIN role account) and /admin serves Sign-In, Sign-Out & Sanctions UI', async () => {
    // 1. Missing credentials rejected with 401
    const noCreds = await request(app)
      .post('/api/v1/support/admin/session')
      .send({ agentName: 'Alex Danvers' });
    expect(noCreds.status).toBe(401);

    // 2. Wrong passcode rejected with 401
    const badCode = await request(app)
      .post('/api/v1/support/admin/session')
      .send({ agentName: 'Alex Danvers', agentCode: 'WRONG-CODE' });
    expect(badCode.status).toBe(401);

    // 3. Regular traveler account rejected with 403
    const pwHash = await hashPassword('TravelPass123!');
    await userRepository.create({
      fullName: 'Regular Traveler',
      email: 'regular.163@nomadix.app',
      passwordHash: pwHash,
      role: 'traveler',
    }).catch(() => {});

    const nonAdminLogin = await request(app)
      .post('/api/v1/support/admin/session')
      .send({ email: 'regular.163@nomadix.app', password: 'TravelPass123!' });
    expect(nonAdminLogin.status).toBe(403);

    // 4. Valid shift passcode succeeds with ADMIN token
    const codeOk = await request(app)
      .post('/api/v1/support/admin/session')
      .send({ agentName: 'Linh Tran', agentCode: 'NOMADIX-CS' });
    expect(codeOk.status).toBe(200);
    expect(codeOk.body.data.token).toBeTruthy();
    expect(codeOk.body.data.agent.role).toBe('ADMIN');

    // 5. Real ADMIN account email+password succeeds
    await userRepository.create({
      fullName: 'Ops Supervisor',
      email: 'ops.admin163@nomadix.app',
      passwordHash: pwHash,
      role: 'ADMIN',
    }).catch(() => {});
    const adminAcctOk = await request(app)
      .post('/api/v1/support/admin/session')
      .send({ email: 'ops.admin163@nomadix.app', password: 'TravelPass123!' });
    expect(adminAcctOk.status).toBe(200);
    expect(adminAcctOk.body.data.agent.role).toBe('ADMIN');

    // 6. /admin HTML includes Login Gate, Sign Out & Sanctions/Unban controls
    const htmlRes = await request(app).get('/admin');
    expect(htmlRes.status).toBe(200);
    expect(htmlRes.text).toContain('admin-login-screen');
    expect(htmlRes.text).toContain('Sign Out');
    expect(htmlRes.text).toContain('/support/admin/sanctions');
    expect(htmlRes.text).toContain('Restore Account');
  });

  test('RED-TD163-02: Admin can list active Social/Account Sanctions and Lift/Unban accounts via /api/v1/support/admin/sanctions', async () => {
    const pwHash = await hashPassword('OffenderPass123!');
    const offender = await userRepository.create({
      fullName: 'Offender User',
      email: 'offender.unban163@nomadix.app',
      passwordHash: pwHash,
      role: 'traveler',
    });

    await socialRepository.upsertUserSanction(offender.id, {
      socialBanned: true,
      accountSuspended: true,
      reason: 'Suspended pending appeal review',
      updatedBy: 'agent-desk-01',
    });

    // Blocked login while suspended
    const blockedRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'offender.unban163@nomadix.app', password: 'OffenderPass123!' });
    expect(blockedRes.status).toBe(403);

    // Admin lists active sanctions
    const listRes = await request(app)
      .get('/api/v1/support/admin/sanctions')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(listRes.status).toBe(200);
    expect(Array.isArray(listRes.body.data.sanctions)).toBe(true);
    expect(listRes.body.data.sanctions.some((s) => s.userId === offender.id && s.accountSuspended)).toBe(true);

    // Admin lifts ban -> user can login again cleanly
    const liftRes = await request(app)
      .post(`/api/v1/support/admin/sanctions/${encodeURIComponent(offender.id)}/lift`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ scope: 'LIFT_ALL', note: 'Appeal verified & approved' });
    expect(liftRes.status).toBe(200);
    expect(liftRes.body.data.socialBanned).toBe(false);
    expect(liftRes.body.data.accountSuspended).toBe(false);

    const restoredLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'offender.unban163@nomadix.app', password: 'OffenderPass123!' });
    expect(restoredLogin.status).toBe(200);
  });

  test('RED-TD163-03: Duffel Flow B 3-Step Flight Change enforces payment-first rule, voids held payment on offer expiry, warns ancillaries, updates schedule + revisionCount, and prevents double-click duplicates', async () => {
    const ticket = await seedDuffelFlightBooking();
    const futureExpiry = new Date(Date.now() + 10 * 60 * 1000).toISOString();

    jest.spyOn(duffelProvider, 'getOrder').mockResolvedValue({
      id: ticket.duffelOrderId,
      available_actions: ['cancel', 'change'],
      slices: [{ id: 'sli_old_001' }],
      conditions: {
        refund_before_departure: { allowed: true, penalty_amount: '20.00', penalty_currency: 'USD' },
        change_before_departure: { allowed: true, penalty_amount: '15.00', penalty_currency: 'USD' },
      },
      airline_initiated_changes: [],
    });

    jest.spyOn(duffelProvider, 'createOrderChangeRequest').mockResolvedValue({
      id: 'ocr_test_001',
      order_id: ticket.duffelOrderId,
      order_change_offers: [
        {
          id: 'oco_valid_001',
          change_total_amount: '35.00',
          change_total_currency: 'USD',
          penalty_total_amount: '15.00',
          penalty_total_currency: 'USD',
          new_total_amount: '150.00',
          new_total_currency: 'USD',
          expires_at: futureExpiry,
          slices: {
            add: [
              {
                origin: { iata_code: 'SGN' },
                destination: { iata_code: 'HAN' },
                segments: [
                  {
                    departing_at: '2027-06-15T14:00:00Z',
                    arriving_at: '2027-06-15T16:15:00Z',
                    marketing_carrier: { iata_code: 'ZZ', name: 'Duffel Airways' },
                    marketing_carrier_flight_number: '399',
                  },
                ],
              },
            ],
          },
        },
        {
          id: 'oco_expired_001',
          change_total_amount: '20.00',
          change_total_currency: 'USD',
          penalty_total_amount: '15.00',
          penalty_total_currency: 'USD',
          new_total_amount: '135.00',
          new_total_currency: 'USD',
          expires_at: new Date(Date.now() - 60 * 1000).toISOString(),
        },
      ],
    });

    // Step 1: Request Order Change Options
    const reqRes = await request(app)
      .post(`/api/v1/bookings/${ticket.id}/changes/requests`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ newDepartureDate: '2027-06-15', cabinClass: 'ECONOMY' });

    expect(reqRes.status).toBe(200);
    expect(reqRes.body.data.postBookingStatus).toBe('CHANGE_REQUESTED');
    expect(reqRes.body.data.ancillariesWarning).toBe(true);
    expect(Array.isArray(reqRes.body.data.offers)).toBe(true);
    expect(reqRes.body.data.offers.length).toBeGreaterThanOrEqual(2);

    // Step 2a: Payment-First enforcement -> positive changeTotalVnd without paymentReceiptRef MUST return 402
    const unpaidRes = await request(app)
      .post(`/api/v1/bookings/${ticket.id}/changes/confirm`)
      .set('Authorization', `Bearer ${userToken}`)
      .set('Idempotency-Key', `idem-unpaid-${Date.now()}`)
      .send({ orderChangeOfferId: 'oco_valid_001' });

    expect(unpaidRes.status).toBe(402);
    expect(unpaidRes.body.error.code).toBe('PAYMENT_REQUIRED');

    // Step 2b: Offer expired after payment held -> MUST void payment in ledger & return 409 OFFER_EXPIRED
    const expiredRes = await request(app)
      .post(`/api/v1/bookings/${ticket.id}/changes/confirm`)
      .set('Authorization', `Bearer ${userToken}`)
      .set('Idempotency-Key', `idem-exp-${Date.now()}`)
      .send({ orderChangeOfferId: 'oco_expired_001', paymentReceiptRef: 'NX-PAY-DIFF-EXP' });

    expect(expiredRes.status).toBe(409);
    expect(expiredRes.body.error.code).toBe('OFFER_EXPIRED');
    expect(expiredRes.body.data.paymentVoided).toBe(true);

    // Step 3: Valid Offer + Payment Receipt -> creates & confirms change, updates schedule & revisionCount
    const createChgSpy = jest.spyOn(duffelProvider, 'createOrderChange').mockResolvedValueOnce({
      id: 'och_confirmed_001',
      order_id: ticket.duffelOrderId,
    });
    const confirmChgSpy = jest.spyOn(duffelProvider, 'confirmOrderChange').mockResolvedValueOnce({
      id: 'och_confirmed_001',
      order_id: ticket.duffelOrderId,
      confirmed_at: new Date().toISOString(),
    });

    const idemKey = `idem-ok-${Date.now()}`;
    const confirmRes = await request(app)
      .post(`/api/v1/bookings/${ticket.id}/changes/confirm`)
      .set('Authorization', `Bearer ${userToken}`)
      .set('Idempotency-Key', idemKey)
      .send({ orderChangeOfferId: 'oco_valid_001', paymentReceiptRef: 'NX-PAY-DIFF-001' });

    expect(confirmRes.status).toBe(200);
    expect(confirmRes.body.data.postBookingStatus).toBe('CHANGED');
    expect(confirmRes.body.data.revisionCount).toBeGreaterThanOrEqual(1);
    expect(confirmRes.body.data.ancillariesCheckRequired).toBe(true);
    expect(createChgSpy).toHaveBeenCalledTimes(1);
    expect(confirmChgSpy).toHaveBeenCalledTimes(1);

    // Replay same Idempotency-Key -> zero duplicate Duffel calls
    const replayRes = await request(app)
      .post(`/api/v1/bookings/${ticket.id}/changes/confirm`)
      .set('Authorization', `Bearer ${userToken}`)
      .set('Idempotency-Key', idemKey)
      .send({ orderChangeOfferId: 'oco_valid_001', paymentReceiptRef: 'NX-PAY-DIFF-001' });

    expect(replayRes.status).toBe(200);
    expect(replayRes.body.data.idempotentReplay).toBe(true);
    expect(confirmChgSpy).toHaveBeenCalledTimes(1);
  });

  test('RED-TD163-04: Flow C Duffel Signed Webhook verifies HMAC signature, deduplicates webhook_event_id, locks voluntary cancel, and lets customer respond (ACCEPT / INVOLUNTARY_REFUND)', async () => {
    const ticket = await seedDuffelFlightBooking();
    process.env.DUFFEL_WEBHOOK_SECRET = 'whsec_td163_secret';

    const webhookPayload = JSON.stringify({
      id: 'ev_duffel_aic_163',
      type: 'air.airline_initiated_change.created',
      data: {
        id: 'aic_wh_163',
        order_id: ticket.duffelOrderId,
        action_taken: null,
        available_actions: ['accept', 'cancel'],
        added: [{ departures_at: '2027-06-11T11:30:00Z' }],
        removed: [{ departures_at: '2027-06-10T08:00:00Z' }],
      },
    });

    // 1. Invalid signature rejected with 401
    const badSigRes = await request(app)
      .post('/api/v1/webhooks/duffel')
      .set('Content-Type', 'application/json')
      .set('X-Duffel-Signature', 't=1700000000,v1=deadbeef')
      .send(webhookPayload);
    expect(badSigRes.status).toBe(401);

    // 2. Valid HMAC-SHA256 signature accepted -> updates booking state & locks voluntary cancel
    const ts = Math.floor(Date.now() / 1000);
    const sigHex = crypto
      .createHmac('sha256', 'whsec_td163_secret')
      .update(`${ts}.${webhookPayload}`)
      .digest('hex');

    const okSigRes = await request(app)
      .post('/api/v1/webhooks/duffel')
      .set('Content-Type', 'application/json')
      .set('X-Duffel-Signature', `t=${ts},v1=${sigHex}`)
      .send(webhookPayload);
    expect(okSigRes.status).toBe(200);
    expect(okSigRes.body.data.postBookingStatus).toBe('AIRLINE_CHANGE_PENDING');

    // Duplicate webhook_event_id retry -> deduplicated idempotently
    const dupRes = await request(app)
      .post('/api/v1/webhooks/duffel')
      .set('Content-Type', 'application/json')
      .set('X-Duffel-Signature', `t=${ts},v1=${sigHex}`)
      .send(webhookPayload);
    expect(dupRes.status).toBe(200);
    expect(dupRes.body.data.duplicateWebhook).toBe(true);

    // Customer live-state now locks voluntary cancel
    const liveAfterWh = await request(app)
      .get(`/api/v1/bookings/${ticket.id}/live-state`)
      .set('Authorization', `Bearer ${userToken}`);
    expect(liveAfterWh.status).toBe(200);
    expect(liveAfterWh.body.data.voluntaryCancelLocked).toBe(true);

    // 3. Customer accepts airline-initiated schedule change -> calls Duffel & sets CHANGED
    jest.spyOn(duffelProvider, 'acceptAirlineInitiatedChange').mockResolvedValueOnce({
      id: 'aic_wh_163',
      action_taken: 'accepted',
    });

    const acceptRes = await request(app)
      .post(`/api/v1/bookings/${ticket.id}/airline-changes/aic_wh_163/respond`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ choice: 'ACCEPT' });

    expect(acceptRes.status).toBe(200);
    expect(acceptRes.body.data.postBookingStatus).toBe('CHANGED');
  });
});
