const crypto = require('crypto');
const duffelProvider = require('../providers/duffel.provider');
const bookingRepository = require('../repositories/booking.repository');
const cacheService = require('./cache.service');
const supportService = require('./support.service');
const notificationService = require('./notification.service');

const FX_TO_VND = {
  VND: 1,
  USD: 25000,
  EUR: 27000,
  GBP: 32000,
  CHF: 28500,
  SGD: 18800,
  AUD: 16500,
  CAD: 18200,
  JPY: 168,
};

const LIVE_STATE_CACHE_TTL_SECONDS = 20;
const NOMADIX_CHANGE_SERVICE_FEE_VND = 100000;

function extractScheduleFromDuffelSlice(slice, fallbackTicket = {}) {
  const segs = Array.isArray(slice?.segments) ? slice.segments : [];
  const firstSeg = segs[0] || {};
  const lastSeg = segs[segs.length - 1] || firstSeg;
  const dep = firstSeg.departing_at || slice?.departures_at || null;
  const arr = lastSeg.arriving_at || slice?.arriving_at || null;
  const carrierCode = firstSeg.marketing_carrier?.iata_code || fallbackTicket.airlineCode || null;
  const carrierName = firstSeg.marketing_carrier?.name || fallbackTicket.airlineName || null;
  const num = firstSeg.marketing_carrier_flight_number;
  const flightNumber = num ? (carrierCode ? `${carrierCode}-${num}` : String(num)) : null;

  let durationMinutes = null;
  if (dep && arr) {
    const ms = new Date(arr).getTime() - new Date(dep).getTime();
    if (ms > 0) durationMinutes = Math.round(ms / 60000);
  }

  return {
    ...(dep ? { departureTime: dep } : {}),
    ...(arr ? { arrivalTime: arr } : {}),
    ...(carrierCode ? { airlineCode: carrierCode } : {}),
    ...(carrierName ? { airlineName: carrierName } : {}),
    ...(flightNumber ? { flightNumber } : {}),
    ...(durationMinutes ? { durationMinutes } : {}),
  };
}

function getAirlineSelfServiceBlocklist() {
  const raw = String(process.env.AIRLINE_ONLINE_SELF_SERVICE_BLOCKLIST || '').trim();
  if (!raw) return new Set();
  return new Set(
    raw
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean)
  );
}

function convertToVnd(amount, currency = 'USD', fallbackRate = 25000) {
  const numeric = Number(amount) || 0;
  if (numeric <= 0) return 0;
  const code = String(currency || 'USD').toUpperCase();
  if (code === 'VND') return Math.round(numeric);
  const rate = FX_TO_VND[code] || Number(fallbackRate) || 25000;
  return Math.round(numeric * rate);
}

function normalizeConditions(raw) {
  if (!raw || typeof raw !== 'object') {
    return {
      refund_before_departure: null,
      change_before_departure: null,
    };
  }
  return {
    refund_before_departure:
      raw.refund_before_departure !== undefined ? raw.refund_before_departure : null,
    change_before_departure:
      raw.change_before_departure !== undefined ? raw.change_before_departure : null,
  };
}

function hasPendingAirlineChanges(changes = []) {
  if (!Array.isArray(changes) || changes.length === 0) return false;
  return changes.some((chg) => !chg?.action_taken);
}

class PostBookingService {
  _liveCacheKey(bookingId) {
    return `nomadix:booking:live:${bookingId}`;
  }

  async _invalidateLiveCache(bookingId) {
    try {
      await cacheService.set(this._liveCacheKey(bookingId), null, 1);
    } catch (_) {}
  }

  async _loadOwnedBooking(userId, bookingId) {
    const found = await bookingRepository.findBookingById(bookingId);
    if (!found) {
      const err = new Error('Booking not found');
      err.code = 'BOOKING_NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }
    if (found.userId !== userId) {
      const err = new Error('You do not have permission to access this booking');
      err.code = 'BOOKING_FORBIDDEN';
      err.statusCode = 403;
      throw err;
    }
    return found;
  }

  /**
   * Real-time sync of Duffel Order state (`available_actions`, `conditions`, `airline_initiated_changes`)
   * with short Redis cache (20s), airline blocklist policy, and voluntary-cancel lock guard.
   */
  async getLiveBookingState(userId, bookingId, { forceRefresh = false } = {}) {
    const found = await this._loadOwnedBooking(userId, bookingId);
    const ticket = found.record;
    const resolvedId = ticket.id;
    const cacheKey = this._liveCacheKey(resolvedId);

    if (!forceRefresh) {
      const cached = await cacheService.get(cacheKey);
      if (cached && cached.bookingId === resolvedId) {
        return cached;
      }
    }

    let rawActions = Array.isArray(ticket.availableActions) ? [...ticket.availableActions] : [];
    let conditions = normalizeConditions(ticket.conditionsSnapshot);
    let airlineChanges = Array.isArray(ticket.airlineInitiatedChanges)
      ? [...ticket.airlineInitiatedChanges]
      : [];
    let postBookingStatus = ticket.postBookingStatus || 'BOOKED';
    let sliceIds = Array.isArray(ticket.sliceIds) ? [...ticket.sliceIds] : [];

    // Sync directly with Duffel Order when duffelOrderId is present
    if (ticket.duffelOrderId) {
      try {
        const remoteOrder = await duffelProvider.getOrder(ticket.duffelOrderId);
        if (remoteOrder) {
          if (Array.isArray(remoteOrder.available_actions)) {
            rawActions = [...remoteOrder.available_actions];
          }
          if (remoteOrder.conditions !== undefined) {
            conditions = normalizeConditions(remoteOrder.conditions);
          }
          if (
            Array.isArray(remoteOrder.airline_initiated_changes) &&
            remoteOrder.airline_initiated_changes.length > 0
          ) {
            airlineChanges = [...remoteOrder.airline_initiated_changes];
          }
          if (Array.isArray(remoteOrder.slices) && remoteOrder.slices.length > 0) {
            sliceIds = remoteOrder.slices.map((s) => s.id).filter(Boolean);
          }
        }
      } catch (err) {
        // Resilient fallback to last persisted snapshot if Duffel is offline or token absent in sandbox
        await bookingRepository.recordPostEvent(resolvedId, {
          eventType: 'LIVE_SYNC_FALLBACK',
          payload: { reason: err.message, duffelOrderId: ticket.duffelOrderId },
        });
      }
    } else if (
      rawActions.length === 0 &&
      String(ticket.status || '').toUpperCase() === 'CONFIRMED' &&
      postBookingStatus === 'BOOKED'
    ) {
      // Legacy pre-TD-159 / local sandbox bookings without a Duffel order_id retain self-service cancel quote capability
      rawActions = ['cancel'];
    }

    const voluntaryCancelLocked = hasPendingAirlineChanges(airlineChanges);
    if (voluntaryCancelLocked) {
      postBookingStatus = 'AIRLINE_CHANGE_PENDING';
      rawActions = rawActions.filter((act) => act !== 'cancel');
    }

    const blocklist = getAirlineSelfServiceBlocklist();
    const airlineCode = String(ticket.airlineCode || ticket.flight?.airlineCode || '').toUpperCase();
    const selfServiceDisabledByAirlinePolicy = Boolean(airlineCode && blocklist.has(airlineCode));
    if (selfServiceDisabledByAirlinePolicy) {
      rawActions = [];
    }

    // Lock cancel/change actions on terminal or manual-review states
    if (['REFUNDED', 'VOUCHER_ISSUED', 'CANCELLED_REFUND_PENDING', 'MANUAL_REVIEW'].includes(postBookingStatus)) {
      rawActions = [];
    }

    await bookingRepository.updatePostBookingState(resolvedId, {
      postBookingStatus,
      conditionsSnapshot: conditions,
      availableActions: rawActions,
      airlineInitiatedChanges: airlineChanges,
      sliceIds,
    });

    const liveState = {
      bookingId: resolvedId,
      bookingReference: ticket.pnr || ticket.bookingReference,
      duffelOrderId: ticket.duffelOrderId || null,
      airlineCode,
      status: ticket.status,
      postBookingStatus,
      availableActions: rawActions,
      voluntaryCancelLocked,
      selfServiceDisabledByAirlinePolicy,
      conditions,
      airlineInitiatedChanges: airlineChanges,
      activeCancellationQuote: ticket.activeCancellationQuote || null,
      revisionCount: Number(ticket.revisionCount || 0),
      sliceIds,
      syncedAt: new Date().toISOString(),
    };

    await cacheService.set(cacheKey, liveState, LIVE_STATE_CACHE_TTL_SECONDS);
    return liveState;
  }

  /**
   * Flow A — Step 1: Create temporary cancellation quote with expires_at & transparent fee breakdown.
   */
  async createCancellationQuote(userId, bookingId) {
    const found = await this._loadOwnedBooking(userId, bookingId);
    const ticket = found.record;
    const resolvedId = ticket.id;
    const liveState = await this.getLiveBookingState(userId, resolvedId, { forceRefresh: true });

    if (liveState.voluntaryCancelLocked) {
      const err = new Error(
        'Voluntary cancellation is locked because the airline initiated a schedule change. Please use the airline-change options to avoid unfair penalties.'
      );
      err.code = 'AIRLINE_CHANGE_LOCKED';
      err.statusCode = 409;
      throw err;
    }

    if (liveState.selfServiceDisabledByAirlinePolicy || !liveState.availableActions.includes('cancel')) {
      const err = new Error(
        'Online self-service cancellation is not enabled for this booking. Please submit a support request to Nomadix Back-Office.'
      );
      err.code = 'CANCEL_NOT_AVAILABLE';
      err.statusCode = 409;
      throw err;
    }

    let rawQuote;
    if (ticket.duffelOrderId) {
      rawQuote = await duffelProvider.createOrderCancellation(ticket.duffelOrderId);
    } else {
      // Fallback quote for local mock orders that were booked without a Duffel order_id
      const providerTotal = Number(ticket.providerAmount || 0) || Number((ticket.totalAmount / 25000).toFixed(2));
      const estimatedRefundProvider = Number((providerTotal * 0.85).toFixed(2));
      rawQuote = {
        id: `ore_local_${crypto.randomBytes(5).toString('hex')}`,
        order_id: ticket.bookingReference,
        refund_amount: String(estimatedRefundProvider),
        refund_currency: ticket.providerCurrency || 'USD',
        refund_to: 'balance',
        expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
      };
    }

    const providerRefundAmount = Number(parseFloat(rawQuote.refund_amount || '0').toFixed(2));
    const providerRefundCurrency = String(
      rawQuote.refund_currency || ticket.providerCurrency || 'USD'
    ).toUpperCase();
    const refundTo = String(rawQuote.refund_to || 'balance').toLowerCase();
    const fxRate = Number(ticket.fxRateApplied || FX_TO_VND[providerRefundCurrency] || 25000);
    const grossRefundVnd = convertToVnd(providerRefundAmount, providerRefundCurrency, fxRate);
    const nomadixServiceFeeRetained = Math.max(0, Number(ticket.serviceFee || 0));
    const estimatedCustomerRefundVnd =
      providerRefundAmount <= 0 ? 0 : Math.max(0, grossRefundVnd - nomadixServiceFeeRetained);
    const requiresZeroOrVoucherAck = estimatedCustomerRefundVnd === 0 || refundTo === 'voucher';

    const quoteSnapshot = {
      cancellationId: rawQuote.id,
      duffelOrderId: rawQuote.order_id || ticket.duffelOrderId || null,
      expiresAt: rawQuote.expires_at || new Date(Date.now() + 10 * 60 * 1000).toISOString(),
      providerRefundAmount,
      providerRefundCurrency,
      grossRefundVnd,
      nomadixServiceFeeRetained,
      estimatedCustomerRefundVnd,
      refundTo,
      refundTimeline:
        refundTo === 'voucher'
          ? 'Issued as airline credit/voucher upon confirmation'
          : '3-7 business days after Back-Office reconciliation',
      requiresZeroOrVoucherAck,
      quotedAt: new Date().toISOString(),
    };

    await bookingRepository.updatePostBookingState(resolvedId, {
      postBookingStatus: 'CANCEL_QUOTED',
      activeCancellationQuote: quoteSnapshot,
    });

    await bookingRepository.recordLedgerEntry(resolvedId, {
      entryType: 'CANCEL_QUOTE',
      providerAmount: providerRefundAmount,
      providerCurrency: providerRefundCurrency,
      customerAmount: estimatedCustomerRefundVnd,
      customerCurrency: 'VND',
      fxRateApplied: fxRate,
      serviceFee: nomadixServiceFeeRetained,
      settlementStatus: 'QUOTED',
      providerRef: rawQuote.id,
      notes: `Cancellation quote (${refundTo}) expires at ${quoteSnapshot.expiresAt}`,
    });

    await bookingRepository.recordPostEvent(resolvedId, {
      eventType: 'CANCEL_QUOTE_CREATED',
      payload: quoteSnapshot,
    });

    await this._invalidateLiveCache(resolvedId);

    return {
      ...quoteSnapshot,
      postBookingStatus: 'CANCEL_QUOTED',
    };
  }

  /**
   * Flow A — Step 2: Confirm cancellation quote with Idempotency-Key, expires_at guard,
   * automatic re-quote on expiry, and graceful escalation to MANUAL_REVIEW + Back-Office ticket on failure.
   */
  async confirmCancellationQuote(
    userId,
    bookingId,
    cancellationId,
    { idempotencyKey = null, acknowledgedPolicy = false, userName = 'Traveler', userEmail = '' } = {}
  ) {
    const found = await this._loadOwnedBooking(userId, bookingId);
    const ticket = found.record;
    const resolvedId = ticket.id;

    // 1. Idempotency replay protection (prevents double-click duplicate Duffel confirms)
    const cleanIdemKey = idempotencyKey ? String(idempotencyKey).trim() : null;
    if (cleanIdemKey) {
      const existingEvent = await bookingRepository.findPostEventByIdempotencyKey(cleanIdemKey);
      if (existingEvent && existingEvent.bookingId === resolvedId) {
        return {
          ...existingEvent.payload,
          idempotentReplay: true,
        };
      }
    }

    if (hasPendingAirlineChanges(ticket.airlineInitiatedChanges)) {
      const err = new Error('Voluntary cancellation is locked due to pending airline-initiated change.');
      err.code = 'AIRLINE_CHANGE_LOCKED';
      err.statusCode = 409;
      throw err;
    }

    const activeQuote = ticket.activeCancellationQuote;
    if (activeQuote && activeQuote.cancellationId === cancellationId && activeQuote.expiresAt) {
      const expiryMs = new Date(activeQuote.expiresAt).getTime();
      if (!Number.isNaN(expiryMs) && Date.now() > expiryMs) {
        // Automatically fetch a fresh quote so the UI can seamlessly show updated figures
        const refreshedQuote = await this.createCancellationQuote(userId, resolvedId);
        const err = new Error('Cancellation quote expired. A fresh quote has been generated.');
        err.code = 'QUOTE_EXPIRED';
        err.statusCode = 409;
        err.data = { refreshedQuote };
        throw err;
      }
    }

    if (activeQuote?.requiresZeroOrVoucherAck && !acknowledgedPolicy) {
      const err = new Error(
        'Please explicitly acknowledge the zero-refund or voucher-only airline policy before confirming.'
      );
      err.code = 'POLICY_ACK_REQUIRED';
      err.statusCode = 400;
      throw err;
    }

    // Enter PROCESSING_CONFIRM
    await bookingRepository.updatePostBookingState(resolvedId, {
      postBookingStatus: 'PROCESSING_CONFIRM',
    });

    try {
      let confirmed;
      if (ticket.duffelOrderId && !String(cancellationId).startsWith('ore_local_')) {
        confirmed = await duffelProvider.confirmOrderCancellation(cancellationId, cleanIdemKey);
      } else {
        confirmed = {
          id: cancellationId,
          order_id: ticket.duffelOrderId || ticket.bookingReference,
          confirmed_at: new Date().toISOString(),
          refund_amount: String(activeQuote?.providerRefundAmount ?? 0),
          refund_currency: activeQuote?.providerRefundCurrency || ticket.providerCurrency || 'USD',
          refund_to: activeQuote?.refundTo || 'balance',
        };
      }

      const refundTo = String(confirmed.refund_to || activeQuote?.refundTo || 'balance').toLowerCase();
      const providerRefundAmount = Number(
        parseFloat(confirmed.refund_amount ?? activeQuote?.providerRefundAmount ?? 0).toFixed(2)
      );
      const providerRefundCurrency = String(
        confirmed.refund_currency || activeQuote?.providerRefundCurrency || 'USD'
      ).toUpperCase();
      const fxRate = Number(ticket.fxRateApplied || FX_TO_VND[providerRefundCurrency] || 25000);
      const estimatedCustomerRefundVnd =
        activeQuote?.estimatedCustomerRefundVnd ??
        Math.max(0, convertToVnd(providerRefundAmount, providerRefundCurrency, fxRate) - Number(ticket.serviceFee || 0));

      const nextPostStatus = refundTo === 'voucher' ? 'VOUCHER_ISSUED' : 'CANCELLED_REFUND_PENDING';
      const ledgerType = refundTo === 'voucher' ? 'VOUCHER_ISSUED' : 'REFUND_PENDING_PROVIDER';

      await bookingRepository.updatePostBookingState(resolvedId, {
        status: 'CANCELLED',
        postBookingStatus: nextPostStatus,
        availableActions: [],
        activeCancellationQuote: null,
      });

      await bookingRepository.recordLedgerEntry(resolvedId, {
        entryType: ledgerType,
        providerAmount: providerRefundAmount,
        providerCurrency: providerRefundCurrency,
        customerAmount: estimatedCustomerRefundVnd,
        customerCurrency: 'VND',
        fxRateApplied: fxRate,
        serviceFee: Number(ticket.serviceFee || 0),
        settlementStatus: refundTo === 'voucher' ? 'VOUCHER_ISSUED' : 'REFUND_PENDING_PROVIDER',
        providerRef: confirmed.id || cancellationId,
        notes: `Duffel cancellation confirmed (refund_to: ${refundTo})`,
      });

      let financeTicketId = null;
      if (refundTo === 'balance' && estimatedCustomerRefundVnd > 0) {
        try {
          const financeTicket = await supportService.createTicket({
            userId,
            userName: userName || ticket.passenger?.fullName || 'Traveler',
            userEmail: userEmail || ticket.passenger?.email || 'traveler@nomadix.app',
            subject: `Refund Reconciliation · ${ticket.pnr}`,
            category: 'REFUND_REQUEST',
            priority: 'HIGH',
            bookingRef: ticket.pnr,
            bookingSummary: `${ticket.origin} → ${ticket.destination} • ${ticket.airlineName} (Order: ${ticket.duffelOrderId || 'LOCAL'} | State: ${nextPostStatus})`,
            refundAmount: estimatedCustomerRefundVnd,
            message: `Duffel cancellation ${cancellationId} confirmed (${providerRefundAmount} ${providerRefundCurrency} credited to Merchant Balance). Pending Finance disbursement of ${estimatedCustomerRefundVnd.toLocaleString('en-US')} VND to customer.`,
          });
          financeTicketId = financeTicket?.id || null;
        } catch (_) {}
      }

      const resultPayload = {
        bookingId: ticket.id,
        bookingReference: ticket.pnr,
        cancellationId: confirmed.id || cancellationId,
        confirmedAt: confirmed.confirmed_at || new Date().toISOString(),
        postBookingStatus: nextPostStatus,
        refundTo,
        providerRefundAmount,
        providerRefundCurrency,
        estimatedCustomerRefundVnd,
        financeTicketId,
        escalatedToManualReview: false,
      };

      await bookingRepository.recordPostEvent(resolvedId, {
        eventType: 'CANCEL_CONFIRMED',
        idempotencyKey: cleanIdemKey,
        payload: resultPayload,
      });

      await this._invalidateLiveCache(resolvedId);

      try {
        await notificationService.createAndEmitNotification({
          userId,
          type: 'FLIGHT',
          title:
            refundTo === 'voucher'
              ? `Airline Voucher Issued · ${ticket.pnr}`
              : `Flight Cancelled · Refund Pending (${ticket.pnr})`,
          message:
            refundTo === 'voucher'
              ? `Your flight ${ticket.pnr} was cancelled and airline credit was issued.`
              : `Cancellation confirmed. Refund of ${estimatedCustomerRefundVnd.toLocaleString('en-US')} VND is queued for disbursement.`,
          metadata: { bookingId: ticket.id, pnr: ticket.pnr, postBookingStatus: nextPostStatus },
        });
      } catch (_) {}

      return resultPayload;
    } catch (providerErr) {
      // Graceful Fallback: NEVER dump raw provider failure; escalate cleanly to MANUAL_REVIEW + Back-Office
      await bookingRepository.updatePostBookingState(resolvedId, {
        postBookingStatus: 'MANUAL_REVIEW',
        availableActions: [],
      });

      let supportTicket = null;
      try {
        supportTicket = await supportService.createTicket({
          userId,
          userName: userName || ticket.passenger?.fullName || 'Traveler',
          userEmail: userEmail || ticket.passenger?.email || 'traveler@nomadix.app',
          subject: `[MANUAL_REVIEW] Flight Cancellation Failed · ${ticket.pnr}`,
          category: 'REFUND_REQUEST',
          priority: 'URGENT',
          bookingRef: ticket.pnr,
          bookingSummary: `${ticket.origin} → ${ticket.destination} • ${ticket.airlineName} (Order: ${ticket.duffelOrderId || 'LOCAL'} | State: MANUAL_REVIEW)`,
          refundAmount: activeQuote?.estimatedCustomerRefundVnd || ticket.totalAmount || 0,
          message: `Automated Duffel cancellation confirm (${cancellationId}) failed and escalated to MANUAL_REVIEW. Order ID: ${ticket.duffelOrderId || 'N/A'}. Provider Error: ${providerErr.message}`,
        });
      } catch (_) {}

      const escalationPayload = {
        bookingId: ticket.id,
        bookingReference: ticket.pnr,
        duffelOrderId: ticket.duffelOrderId || null,
        cancellationId,
        postBookingStatus: 'MANUAL_REVIEW',
        escalatedToManualReview: true,
        supportTicketId: supportTicket?.id || null,
        supportTicketNumber: supportTicket?.ticketNumber || null,
        slaMessage:
          'This booking requires specialist verification with the airline. Our Back-Office team has been notified and will respond within 2 hours.',
      };

      await bookingRepository.recordPostEvent(resolvedId, {
        eventType: 'MANUAL_REVIEW_ESCALATED',
        idempotencyKey: cleanIdemKey,
        payload: {
          ...escalationPayload,
          providerError: providerErr.message,
          providerStatus: providerErr.statusCode || null,
        },
      });

      await this._invalidateLiveCache(resolvedId);
      return escalationPayload;
    }
  }

  /**
   * Blind-Spot Handler: Partial passenger / single-leg split, name correction, or airline-locked manual requests.
   * Routes directly into Nomadix Omnichannel Back-Office attaching order_id & booking_reference.
   */
  async createManualPostBookingRequest(
    userId,
    bookingId,
    { requestType = 'PARTIAL_SPLIT_CANCEL', details = '', userName = 'Traveler', userEmail = '' } = {}
  ) {
    const found = await this._loadOwnedBooking(userId, bookingId);
    const ticket = found.record;
    const cleanType = String(requestType || 'PARTIAL_SPLIT_CANCEL').toUpperCase();

    const subjectLabelMap = {
      PARTIAL_SPLIT_CANCEL: 'Partial Passenger / Single-Leg Cancellation',
      PARTIAL_SPLIT_CHANGE: 'Partial Passenger / Single-Leg Change',
      NAME_CORRECTION: 'Passenger Name Correction',
      AIRLINE_CHANGE_ASSIST: 'Airline Schedule Change Assistance',
      MANUAL_REFUND: 'Manual Refund Request',
    };
    const label = subjectLabelMap[cleanType] || 'Manual Post-Booking Assistance';

    const supportTicket = await supportService.createTicket({
      userId,
      userName: userName || ticket.passenger?.fullName || 'Traveler',
      userEmail: userEmail || ticket.passenger?.email || 'traveler@nomadix.app',
      subject: `${label} · ${ticket.pnr}`,
      category: cleanType.includes('CANCEL') || cleanType.includes('REFUND') ? 'REFUND_REQUEST' : 'FLIGHT_BOOKING',
      priority: 'HIGH',
      bookingRef: ticket.pnr,
      bookingSummary: `${ticket.origin} → ${ticket.destination} • ${ticket.airlineName} (Order: ${ticket.duffelOrderId || 'LOCAL'} | State: ${ticket.postBookingStatus || 'BOOKED'})`,
      refundAmount: cleanType.includes('CANCEL') || cleanType.includes('REFUND') ? ticket.totalAmount : 0,
      message: `[${cleanType}] Order ID: ${ticket.duffelOrderId || 'N/A'} | PNR: ${ticket.pnr}. Request: ${details || 'Customer requested manual Back-Office assistance.'}`,
    });

    await bookingRepository.recordPostEvent(ticket.id, {
      eventType: 'MANUAL_REQUEST_CREATED',
      payload: {
        requestType: cleanType,
        details,
        supportTicketId: supportTicket.id,
        supportTicketNumber: supportTicket.ticketNumber,
      },
    });

    return {
      ticketId: supportTicket.id,
      ticketNumber: supportTicket.ticketNumber,
      bookingId: ticket.id,
      bookingReference: ticket.pnr,
      duffelOrderId: ticket.duffelOrderId || null,
      requestType: cleanType,
    };
  }

  /**
   * Synchronizes Back-Office Admin "Approve & Dispatch Refund" into PostgreSQL bookings + Internal Ledger.
   */
  async syncAdminRefundApproved({ bookingRef, bookingId, refundAmount = 0, agentName = 'Support Specialist', refundNote = '' } = {}) {
    const target = bookingId
      ? await bookingRepository.findBookingById(bookingId)
      : await bookingRepository.findBookingByReference(bookingRef);
    if (!target) return null;

    const ticket = target.record;
    const customerRefund = Number(refundAmount || ticket.totalAmount || 0);
    const fxRate = Number(ticket.fxRateApplied || 25000);
    const providerCurrency = ticket.providerCurrency || 'USD';
    const providerRefund =
      providerCurrency === 'VND' ? customerRefund : Number((customerRefund / fxRate).toFixed(2));

    await bookingRepository.updatePostBookingState(ticket.id, {
      status: 'REFUNDED',
      postBookingStatus: 'REFUNDED',
      availableActions: [],
      activeCancellationQuote: null,
    });

    await bookingRepository.recordLedgerEntry(ticket.id, {
      entryType: 'REFUND_DISPATCHED',
      providerAmount: providerRefund,
      providerCurrency,
      customerAmount: customerRefund,
      customerCurrency: ticket.currency || 'VND',
      fxRateApplied: fxRate,
      serviceFee: Number(ticket.serviceFee || 0),
      settlementStatus: 'DISPATCHED',
      providerRef: ticket.duffelOrderId || ticket.pnr,
      notes: `Disbursed by ${agentName}${refundNote ? ` — ${refundNote}` : ''}`,
    });

    await bookingRepository.recordPostEvent(ticket.id, {
      eventType: 'ADMIN_REFUND_DISPATCHED',
      payload: {
        agentName,
        refundAmount: customerRefund,
        refundNote,
      },
    });

    await this._invalidateLiveCache(ticket.id);
    return ticket.id;
  }

  async getBookingAudit(userId, bookingId) {
    const found = await this._loadOwnedBooking(userId, bookingId);
    const resolvedId = found.record.id;
    const [events, ledger] = await Promise.all([
      bookingRepository.listPostEvents(resolvedId),
      bookingRepository.listLedgerEntries(resolvedId),
    ]);
    return { events, ledger };
  }

  async listAdminBookings(filters = {}) {
    return bookingRepository.listAllBookingsForAdmin(filters);
  }

  async getAdminBookingDetail(refOrId) {
    const found =
      (await bookingRepository.findBookingById(refOrId)) ||
      (await bookingRepository.findBookingByReference(refOrId));
    if (!found) {
      const err = new Error('Booking not found');
      err.code = 'BOOKING_NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }

    const booking = found.record;
    const [rawLedger, auditEvents] = await Promise.all([
      bookingRepository.listLedgerEntries(booking.id),
      bookingRepository.listPostEvents(booking.id),
    ]);

    const ledgerEntries = rawLedger.map((entry) => ({
      ...entry,
      amountVnd: Number(entry.customerAmount || 0),
    }));

    return {
      booking: {
        ...booking,
        bookingType: found.type,
        userId: found.userId,
      },
      ledgerEntries,
      auditEvents,
    };
  }

  async adminReconcileBooking(
    refOrId,
    { action = 'COMPLETE_REFUND', refundAmountVnd = 0, agentName = 'Support Specialist', note = '' } = {}
  ) {
    const found =
      (await bookingRepository.findBookingById(refOrId)) ||
      (await bookingRepository.findBookingByReference(refOrId));
    if (!found) {
      const err = new Error('Booking not found');
      err.code = 'BOOKING_NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }

    const booking = found.record;
    const cleanAction = String(action || 'COMPLETE_REFUND').trim().toUpperCase();
    const fxRate = Number(booking.fxRateApplied || 25000);
    const providerCurrency = booking.providerCurrency || 'USD';

    if (cleanAction === 'COMPLETE_REFUND') {
      const finalRefundVnd = Math.max(0, Number(refundAmountVnd || booking.totalAmount || 0));
      const providerRefund =
        providerCurrency === 'VND' ? finalRefundVnd : Number((finalRefundVnd / fxRate).toFixed(2));

      await bookingRepository.updatePostBookingState(booking.id, {
        status: 'REFUNDED',
        postBookingStatus: 'REFUNDED',
        availableActions: [],
        activeCancellationQuote: null,
      });

      await bookingRepository.recordLedgerEntry(booking.id, {
        entryType: 'CUSTOMER_REFUND_DISPATCHED',
        providerAmount: providerRefund,
        providerCurrency,
        customerAmount: finalRefundVnd,
        customerCurrency: booking.currency || 'VND',
        fxRateApplied: fxRate,
        serviceFee: Number(booking.serviceFee || 0),
        settlementStatus: 'DISPATCHED',
        providerRef: booking.duffelOrderId || booking.pnr || booking.bookingReference,
        notes: `Reconciled by ${agentName}${note ? ` — ${note}` : ''}`,
      });

      await bookingRepository.recordPostEvent(booking.id, {
        eventType: 'ADMIN_REFUND_RECONCILED',
        payload: {
          action: cleanAction,
          agentName,
          refundAmountVnd: finalRefundVnd,
          note,
        },
      });

      if (found.userId) {
        try {
          await notificationService.createAndEmitNotification({
            userId: found.userId,
            type: found.type === 'HOTEL' ? 'HOTEL' : 'FLIGHT',
            title: `Refund Dispatched · ${booking.pnr || booking.bookingReference}`,
            message: `Your refund of ${finalRefundVnd.toLocaleString('en-US')} VND has been reconciled and sent to your payment method.`,
            metadata: {
              bookingId: booking.id,
              pnr: booking.pnr || booking.bookingReference,
              postBookingStatus: 'REFUNDED',
            },
          });
        } catch (_) {}
      }
    } else if (cleanAction === 'ISSUE_VOUCHER') {
      await bookingRepository.updatePostBookingState(booking.id, {
        status: 'CANCELLED',
        postBookingStatus: 'VOUCHER_ISSUED',
        availableActions: [],
        activeCancellationQuote: null,
      });

      await bookingRepository.recordLedgerEntry(booking.id, {
        entryType: 'VOUCHER_ISSUED',
        providerAmount: 0,
        providerCurrency,
        customerAmount: 0,
        customerCurrency: booking.currency || 'VND',
        fxRateApplied: fxRate,
        serviceFee: Number(booking.serviceFee || 0),
        settlementStatus: 'VOUCHER_ISSUED',
        providerRef: booking.duffelOrderId || booking.pnr || booking.bookingReference,
        notes: `Airline voucher confirmed by ${agentName}${note ? ` — ${note}` : ''}`,
      });

      await bookingRepository.recordPostEvent(booking.id, {
        eventType: 'ADMIN_VOUCHER_ISSUED',
        payload: { action: cleanAction, agentName, note },
      });
    } else if (cleanAction === 'RESOLVE_MANUAL_REVIEW') {
      await bookingRepository.updatePostBookingState(booking.id, {
        postBookingStatus: 'BOOKED',
        availableActions: booking.duffelOrderId ? booking.availableActions || [] : ['cancel'],
      });

      await bookingRepository.recordPostEvent(booking.id, {
        eventType: 'ADMIN_MANUAL_REVIEW_RESOLVED',
        payload: { action: cleanAction, agentName, note },
      });
    } else {
      const err = new Error(`Unsupported reconciliation action: ${cleanAction}`);
      err.code = 'INVALID_ACTION';
      err.statusCode = 400;
      throw err;
    }

    await this._invalidateLiveCache(booking.id);
    return this.getAdminBookingDetail(booking.id);
  }

  /**
   * Flow B — Step 1: Request flight schedule / date change offers (Request -> Select Offer -> Pay -> Confirm).
   */
  async requestOrderChangeOffers(
    userId,
    bookingId,
    { newDepartureDate, origin = null, destination = null, cabinClass = null, slicesToRemove = null } = {}
  ) {
    if (!newDepartureDate) {
      const err = new Error('newDepartureDate is required (YYYY-MM-DD)');
      err.code = 'VALIDATION_ERROR';
      err.statusCode = 400;
      throw err;
    }

    const found = await this._loadOwnedBooking(userId, bookingId);
    const ticket = found.record;
    const resolvedId = ticket.id;
    const liveState = await this.getLiveBookingState(userId, resolvedId, { forceRefresh: true });

    if (liveState.selfServiceDisabledByAirlinePolicy || !liveState.availableActions.includes('change')) {
      const err = new Error(
        'Online flight date/time modification is not permitted for this booking. Please submit a specialist request to Nomadix Back-Office.'
      );
      err.code = 'CHANGE_NOT_AVAILABLE';
      err.statusCode = 409;
      throw err;
    }

    const removeIds =
      Array.isArray(slicesToRemove) && slicesToRemove.length > 0
        ? slicesToRemove
        : Array.isArray(liveState.sliceIds) && liveState.sliceIds.length > 0
        ? [liveState.sliceIds[0]]
        : [`sli_${ticket.pnr || 'primary'}`];

    const addSpecs = [
      {
        origin: String(origin || ticket.origin || 'SGN').toUpperCase(),
        destination: String(destination || ticket.destination || 'HAN').toUpperCase(),
        departure_date: String(newDepartureDate).slice(0, 10),
        cabin_class: String(cabinClass || ticket.cabinClass || 'economy').toLowerCase(),
      },
    ];

    let rawChangeReq;
    if (ticket.duffelOrderId) {
      rawChangeReq = await duffelProvider.createOrderChangeRequest({
        orderId: ticket.duffelOrderId,
        slicesToRemove: removeIds.map((id) => ({ slice_id: id })),
        slicesToAdd: addSpecs,
      });
    } else {
      rawChangeReq = {
        id: `ocr_local_${crypto.randomBytes(4).toString('hex')}`,
        order_id: ticket.bookingReference,
        order_change_offers: [
          {
            id: `oco_local_${crypto.randomBytes(4).toString('hex')}`,
            change_total_amount: '25.00',
            change_total_currency: ticket.providerCurrency || 'USD',
            penalty_total_amount: '15.00',
            penalty_total_currency: ticket.providerCurrency || 'USD',
            new_total_amount: '140.00',
            new_total_currency: ticket.providerCurrency || 'USD',
            expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
            slices: {
              add: [
                {
                  segments: [
                    {
                      departing_at: `${addSpecs[0].departure_date}T10:30:00Z`,
                      arriving_at: `${addSpecs[0].departure_date}T12:45:00Z`,
                      marketing_carrier: {
                        iata_code: ticket.airlineCode || 'VN',
                        name: ticket.airlineName || 'Vietnam Airlines',
                      },
                      marketing_carrier_flight_number: '248',
                    },
                  ],
                },
              ],
            },
          },
        ],
      };
    }

    const fxRate = Number(ticket.fxRateApplied || FX_TO_VND[ticket.providerCurrency || 'USD'] || 25000);
    const mappedOffers = (rawChangeReq?.order_change_offers || []).map((o) => {
      const changeTotalProvider = Number(parseFloat(o.change_total_amount || '0').toFixed(2));
      const changeTotalCurrency = String(o.change_total_currency || ticket.providerCurrency || 'USD').toUpperCase();
      const penaltyTotalProvider = Number(parseFloat(o.penalty_total_amount || '0').toFixed(2));
      const newTotalProvider = Number(parseFloat(o.new_total_amount || '0').toFixed(2));

      const changeTotalVnd = convertToVnd(changeTotalProvider, changeTotalCurrency, fxRate);
      const penaltyTotalVnd = convertToVnd(penaltyTotalProvider, o.penalty_total_currency || changeTotalCurrency, fxRate);
      const newTotalVnd = convertToVnd(newTotalProvider, o.new_total_currency || changeTotalCurrency, fxRate);
      const nomadixChangeFeeVnd = changeTotalVnd > 0 ? NOMADIX_CHANGE_SERVICE_FEE_VND : 0;
      const totalPayableVnd = changeTotalVnd > 0 ? changeTotalVnd + nomadixChangeFeeVnd : 0;

      const schedule = extractScheduleFromDuffelSlice(o.slices?.add?.[0], ticket);
      return {
        id: o.id,
        expiresAt: o.expires_at || new Date(Date.now() + 10 * 60 * 1000).toISOString(),
        changeTotalProvider,
        changeTotalCurrency,
        changeTotalVnd,
        penaltyTotalVnd,
        newTotalVnd,
        nomadixChangeFeeVnd,
        totalPayableVnd,
        ...schedule,
      };
    });

    const changeRequestSnapshot = {
      orderChangeRequestId: rawChangeReq.id,
      requestedDate: addSpecs[0].departure_date,
      offers: mappedOffers,
      requestedAt: new Date().toISOString(),
    };

    await bookingRepository.updatePostBookingState(resolvedId, {
      postBookingStatus: 'CHANGE_REQUESTED',
      activeChangeRequest: changeRequestSnapshot,
    });

    await bookingRepository.recordPostEvent(resolvedId, {
      eventType: 'ORDER_CHANGE_REQUESTED',
      payload: {
        orderChangeRequestId: rawChangeReq.id,
        offersCount: mappedOffers.length,
        requestedDate: addSpecs[0].departure_date,
      },
    });

    await this._invalidateLiveCache(resolvedId);

    return {
      bookingId: resolvedId,
      orderChangeRequestId: rawChangeReq.id,
      postBookingStatus: 'CHANGE_REQUESTED',
      ancillariesWarning: true,
      ancillariesMessage:
        'Extra services (checked baggage, paid seats, meals) may not carry over automatically to the new flight. We will re-check order ancillaries after confirmation.',
      offers: mappedOffers,
    };
  }

  /**
   * Flow B — Step 2 & 3: Payment-First enforcement, offer expiry auto-void, Duffel change confirmation,
   * schedule revision increment & Idempotency-Key guard.
   */
  async confirmOrderChangeOffer(
    userId,
    bookingId,
    { orderChangeOfferId, paymentReceiptRef = null, idempotencyKey = null, userName = 'Traveler', userEmail = '' } = {}
  ) {
    if (!orderChangeOfferId) {
      const err = new Error('orderChangeOfferId is required');
      err.code = 'VALIDATION_ERROR';
      err.statusCode = 400;
      throw err;
    }

    const found = await this._loadOwnedBooking(userId, bookingId);
    const ticket = found.record;
    const resolvedId = ticket.id;

    // 1. Idempotency protection
    const cleanIdemKey = idempotencyKey ? String(idempotencyKey).trim() : null;
    if (cleanIdemKey) {
      const existingEvent = await bookingRepository.findPostEventByIdempotencyKey(cleanIdemKey);
      if (existingEvent && existingEvent.bookingId === resolvedId) {
        return {
          ...existingEvent.payload,
          idempotentReplay: true,
        };
      }
    }

    const activeOffers = ticket.activeChangeRequest?.offers || [];
    const selectedOffer = activeOffers.find((o) => o.id === orderChangeOfferId);
    if (!selectedOffer) {
      const err = new Error('Selected flight change offer was not found or is no longer active.');
      err.code = 'CHANGE_OFFER_NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }

    const amountDueVnd = Number(selectedOffer.totalPayableVnd || 0);

    // 2. Payment-First Rule: never mutate airline PNR before customer fare difference is paid
    if (amountDueVnd > 0 && (!paymentReceiptRef || !String(paymentReceiptRef).trim())) {
      const err = new Error(
        `Fare difference of ${amountDueVnd.toLocaleString('en-US')} VND must be paid before confirming the flight change.`
      );
      err.code = 'PAYMENT_REQUIRED';
      err.statusCode = 402;
      throw err;
    }

    // 3. Offer Expiry Check -> Auto-void any held payment to prevent charging for expired fare
    if (selectedOffer.expiresAt) {
      const expiryMs = new Date(selectedOffer.expiresAt).getTime();
      if (!Number.isNaN(expiryMs) && Date.now() > expiryMs) {
        const paymentVoided = Boolean(paymentReceiptRef && amountDueVnd > 0);
        if (paymentVoided) {
          await bookingRepository.recordLedgerEntry(resolvedId, {
            entryType: 'CHANGE_PAYMENT_VOIDED',
            providerAmount: 0,
            providerCurrency: selectedOffer.changeTotalCurrency || 'USD',
            customerAmount: amountDueVnd,
            customerCurrency: 'VND',
            fxRateApplied: Number(ticket.fxRateApplied || 25000),
            serviceFee: 0,
            settlementStatus: 'VOIDED',
            providerRef: String(paymentReceiptRef),
            notes: `Auto-voided held change payment (${paymentReceiptRef}) because offer ${orderChangeOfferId} expired`,
          });
          await bookingRepository.recordPostEvent(resolvedId, {
            eventType: 'CHANGE_PAYMENT_VOIDED',
            payload: { orderChangeOfferId, paymentReceiptRef, amountDueVnd },
          });
        }
        const err = new Error(
          paymentVoided
            ? 'The flight change offer expired during checkout. Your held payment has been voided automatically.'
            : 'The selected flight change offer has expired. Please request fresh offers.'
        );
        err.code = 'OFFER_EXPIRED';
        err.statusCode = 409;
        err.data = { paymentVoided, expiredOfferId: orderChangeOfferId };
        throw err;
      }
    }

    await bookingRepository.updatePostBookingState(resolvedId, {
      postBookingStatus: 'PROCESSING_CONFIRM',
    });

    try {
      let confirmedChange;
      if (ticket.duffelOrderId && !String(orderChangeOfferId).startsWith('oco_local_')) {
        const createdChange = await duffelProvider.createOrderChange({
          selectedOrderChangeOfferId: orderChangeOfferId,
        });
        const paymentObj =
          selectedOffer.changeTotalProvider > 0
            ? {
                type: 'balance',
                amount: String(selectedOffer.changeTotalProvider),
                currency: selectedOffer.changeTotalCurrency || 'USD',
              }
            : null;
        confirmedChange = await duffelProvider.confirmOrderChange(createdChange.id, {
          payment: paymentObj,
          idempotencyKey: cleanIdemKey,
        });
      } else {
        confirmedChange = {
          id: `och_local_${crypto.randomBytes(4).toString('hex')}`,
          order_id: ticket.bookingReference,
          confirmed_at: new Date().toISOString(),
        };
      }

      // Post-change order inspection for ancillaries / new available actions
      let updatedOrder = null;
      if (ticket.duffelOrderId) {
        updatedOrder = await duffelProvider.getOrder(ticket.duffelOrderId).catch(() => null);
      }

      const nextRevisionCount = Number(ticket.revisionCount || 0) + 1;
      const schedulePatch = {
        ...(selectedOffer.flightNumber ? { flightNumber: selectedOffer.flightNumber } : {}),
        ...(selectedOffer.airlineCode ? { airlineCode: selectedOffer.airlineCode } : {}),
        ...(selectedOffer.airlineName ? { airlineName: selectedOffer.airlineName } : {}),
        ...(selectedOffer.departureTime ? { departureTime: selectedOffer.departureTime } : {}),
        ...(selectedOffer.arrivalTime ? { arrivalTime: selectedOffer.arrivalTime } : {}),
        ...(selectedOffer.durationMinutes ? { durationMinutes: selectedOffer.durationMinutes } : {}),
      };

      await bookingRepository.updatePostBookingState(resolvedId, {
        status: 'CONFIRMED',
        postBookingStatus: 'CHANGED',
        revisionCount: nextRevisionCount,
        activeChangeRequest: null,
        availableActions: Array.isArray(updatedOrder?.available_actions)
          ? updatedOrder.available_actions
          : ticket.availableActions || ['cancel', 'change'],
        conditionsSnapshot:
          updatedOrder?.conditions !== undefined
            ? normalizeConditions(updatedOrder.conditions)
            : ticket.conditionsSnapshot,
        flightSchedule: Object.keys(schedulePatch).length > 0 ? schedulePatch : null,
      });

      await bookingRepository.recordLedgerEntry(resolvedId, {
        entryType: 'ORDER_CHANGE_CONFIRMED',
        providerAmount: selectedOffer.changeTotalProvider || 0,
        providerCurrency: selectedOffer.changeTotalCurrency || 'USD',
        customerAmount: amountDueVnd,
        customerCurrency: 'VND',
        fxRateApplied: Number(ticket.fxRateApplied || 25000),
        serviceFee: Number(selectedOffer.nomadixChangeFeeVnd || 0),
        settlementStatus: 'SETTLED',
        providerRef: confirmedChange.id || orderChangeOfferId,
        notes: `Flight date changed (rev #${nextRevisionCount})${paymentReceiptRef ? ` · Payment ${paymentReceiptRef}` : ''}`,
      });

      const resultPayload = {
        bookingId: resolvedId,
        bookingReference: ticket.pnr,
        orderChangeId: confirmedChange.id || orderChangeOfferId,
        confirmedAt: confirmedChange.confirmed_at || new Date().toISOString(),
        postBookingStatus: 'CHANGED',
        revisionCount: nextRevisionCount,
        ancillariesCheckRequired: true,
        updatedSchedule: schedulePatch,
        totalPayableVnd: amountDueVnd,
        escalatedToManualReview: false,
      };

      await bookingRepository.recordPostEvent(resolvedId, {
        eventType: 'ORDER_CHANGE_CONFIRMED',
        idempotencyKey: cleanIdemKey,
        payload: resultPayload,
      });

      await this._invalidateLiveCache(resolvedId);

      try {
        await notificationService.createAndEmitNotification({
          userId,
          type: 'FLIGHT',
          title: `Flight Rescheduled · ${ticket.pnr}`,
          message: `Your flight ${ticket.pnr} has been updated (Revision #${nextRevisionCount}). Please verify checked baggage & seat assignments.`,
          metadata: { bookingId: resolvedId, pnr: ticket.pnr, postBookingStatus: 'CHANGED' },
        });
      } catch (_) {}

      return resultPayload;
    } catch (providerErr) {
      await bookingRepository.updatePostBookingState(resolvedId, {
        postBookingStatus: 'MANUAL_REVIEW',
        availableActions: [],
      });

      if (paymentReceiptRef && amountDueVnd > 0) {
        await bookingRepository.recordLedgerEntry(resolvedId, {
          entryType: 'CHANGE_PAYMENT_REFUND_PENDING',
          providerAmount: 0,
          providerCurrency: selectedOffer.changeTotalCurrency || 'USD',
          customerAmount: amountDueVnd,
          customerCurrency: 'VND',
          fxRateApplied: Number(ticket.fxRateApplied || 25000),
          serviceFee: 0,
          settlementStatus: 'REFUND_PENDING',
          providerRef: String(paymentReceiptRef),
          notes: `Change confirmation failed; refund/void required for ${paymentReceiptRef}`,
        });
      }

      let supportTicket = null;
      try {
        supportTicket = await supportService.createTicket({
          userId,
          userName: userName || ticket.passenger?.fullName || 'Traveler',
          userEmail: userEmail || ticket.passenger?.email || 'traveler@nomadix.app',
          subject: `[MANUAL_REVIEW] Flight Change Failed · ${ticket.pnr}`,
          category: 'FLIGHT_BOOKING',
          priority: 'URGENT',
          bookingRef: ticket.pnr,
          bookingSummary: `${ticket.origin} -> ${ticket.destination} • ${ticket.airlineName} (Order: ${ticket.duffelOrderId || 'LOCAL'} | State: MANUAL_REVIEW)`,
          refundAmount: amountDueVnd,
          message: `Order change (${orderChangeOfferId}) failed during confirm. Order ID: ${ticket.duffelOrderId || 'N/A'} | Payment Ref: ${paymentReceiptRef || 'N/A'}. Provider Error: ${providerErr.message}`,
        });
      } catch (_) {}

      const escalation = {
        bookingId: resolvedId,
        bookingReference: ticket.pnr,
        postBookingStatus: 'MANUAL_REVIEW',
        escalatedToManualReview: true,
        supportTicketId: supportTicket?.id || null,
        supportTicketNumber: supportTicket?.ticketNumber || null,
        slaMessage:
          'We could not finalize the schedule change automatically. Our Back-Office desk has been alerted and will resolve or refund within 2 hours.',
      };

      await bookingRepository.recordPostEvent(resolvedId, {
        eventType: 'ORDER_CHANGE_MANUAL_REVIEW',
        idempotencyKey: cleanIdemKey,
        payload: { ...escalation, providerError: providerErr.message },
      });

      await this._invalidateLiveCache(resolvedId);
      return escalation;
    }
  }

  /**
   * Flow C: Signed Duffel Webhook Ingestion (HMAC verification, webhook_event_id dedup,
   * automatic voluntary-cancel lock & traveler alert).
   */
  async handleDuffelWebhook({ rawBody = '', signatureHeader = '', payload = {} } = {}) {
    const secret = process.env.DUFFEL_WEBHOOK_SECRET || '';
    if (secret || signatureHeader) {
      const valid = duffelProvider.verifyWebhookSignature(rawBody, signatureHeader, secret);
      if (!valid) {
        const err = new Error('Invalid Duffel webhook signature');
        err.code = 'INVALID_WEBHOOK_SIGNATURE';
        err.statusCode = 401;
        throw err;
      }
    }

    const webhookEventId = String(payload?.id || '').trim();
    const eventType = String(payload?.type || '').trim();
    const eventData = payload?.data || {};
    const orderId = eventData.order_id || eventData.order?.id || eventData.id || null;

    if (!orderId) {
      return { ignored: true, reason: 'MISSING_ORDER_ID', eventType };
    }

    if (webhookEventId) {
      const existingEvent = await bookingRepository.findPostEventByWebhookEventId(webhookEventId);
      if (existingEvent) {
        return {
          bookingId: existingEvent.bookingId,
          duplicateWebhook: true,
          webhookEventId,
          eventType,
        };
      }
    }

    const found = await bookingRepository.findBookingByReference(orderId);
    if (!found) {
      return { ignored: true, reason: 'ORDER_NOT_FOUND', orderId, eventType };
    }

    const ticket = found.record;
    const resolvedId = ticket.id;

    if (eventType.includes('airline_initiated_change')) {
      const existingChanges = Array.isArray(ticket.airlineInitiatedChanges)
        ? [...ticket.airlineInitiatedChanges]
        : [];
      const incomingChange = {
        id: eventData.id || `aic_${Date.now()}`,
        order_id: orderId,
        action_taken: eventData.action_taken || null,
        available_actions: Array.isArray(eventData.available_actions)
          ? eventData.available_actions
          : ['accept', 'cancel'],
        added: Array.isArray(eventData.added) ? eventData.added : [],
        removed: Array.isArray(eventData.removed) ? eventData.removed : [],
      };
      const mergedChanges = [
        incomingChange,
        ...existingChanges.filter((c) => c.id !== incomingChange.id),
      ];
      const lockedActions = (ticket.availableActions || []).filter((a) => a !== 'cancel');

      await bookingRepository.updatePostBookingState(resolvedId, {
        postBookingStatus: 'AIRLINE_CHANGE_PENDING',
        airlineInitiatedChanges: mergedChanges,
        availableActions: lockedActions,
      });

      await bookingRepository.recordPostEvent(resolvedId, {
        eventType: 'WEBHOOK_AIRLINE_CHANGE_RECEIVED',
        webhookEventId: webhookEventId || null,
        payload: { eventType, changeId: incomingChange.id, orderId },
      });

      await this._invalidateLiveCache(resolvedId);

      if (found.userId) {
        try {
          await notificationService.createAndEmitNotification({
            userId: found.userId,
            type: 'FLIGHT',
            title: `Airline Schedule Change · ${ticket.pnr}`,
            message: `The airline updated your flight ${ticket.pnr}. Open My Tickets to accept the new time or request a fee-free involuntary refund.`,
            metadata: {
              bookingId: resolvedId,
              pnr: ticket.pnr,
              changeId: incomingChange.id,
              postBookingStatus: 'AIRLINE_CHANGE_PENDING',
            },
          });
        } catch (_) {}
      }

      return {
        bookingId: resolvedId,
        bookingReference: ticket.pnr,
        postBookingStatus: 'AIRLINE_CHANGE_PENDING',
        voluntaryCancelLocked: true,
        changeId: incomingChange.id,
        duplicateWebhook: false,
      };
    }

    await bookingRepository.recordPostEvent(resolvedId, {
      eventType: `WEBHOOK_${eventType || 'DUFFEL_EVENT'}`,
      webhookEventId: webhookEventId || null,
      payload: eventData,
    });

    await this._invalidateLiveCache(resolvedId);
    return {
      bookingId: resolvedId,
      postBookingStatus: ticket.postBookingStatus || 'BOOKED',
      duplicateWebhook: false,
    };
  }

  /**
   * Flow C Customer Choice: Accept new schedule, Request free alternative, or Request fee-free involuntary refund.
   */
  async respondToAirlineChange(
    userId,
    bookingId,
    changeId,
    { choice = 'ACCEPT', alternativeDetails = '', userName = 'Traveler', userEmail = '' } = {}
  ) {
    const found = await this._loadOwnedBooking(userId, bookingId);
    const ticket = found.record;
    const resolvedId = ticket.id;
    const cleanChoice = String(choice || 'ACCEPT').trim().toUpperCase();

    const changes = Array.isArray(ticket.airlineInitiatedChanges)
      ? [...ticket.airlineInitiatedChanges]
      : [];
    const targetIdx = changes.findIndex((c) => c.id === changeId);
    const targetChange = targetIdx >= 0 ? changes[targetIdx] : changes[0] || { id: changeId };

    if (cleanChoice === 'ACCEPT') {
      if (ticket.duffelOrderId && changeId) {
        await duffelProvider.acceptAirlineInitiatedChange(changeId);
      }

      const nextChanges = changes.map((c) =>
        c.id === (targetChange?.id || changeId) ? { ...c, action_taken: 'accepted' } : c
      );
      const nextRevision = Number(ticket.revisionCount || 0) + 1;
      const newSchedule = extractScheduleFromDuffelSlice(targetChange?.added?.[0], ticket);

      await bookingRepository.updatePostBookingState(resolvedId, {
        status: 'CONFIRMED',
        postBookingStatus: 'CHANGED',
        revisionCount: nextRevision,
        airlineInitiatedChanges: nextChanges,
        availableActions: ['cancel', 'change'],
        flightSchedule: Object.keys(newSchedule).length > 0 ? newSchedule : null,
      });

      await bookingRepository.recordPostEvent(resolvedId, {
        eventType: 'AIRLINE_CHANGE_ACCEPTED',
        payload: { changeId: targetChange?.id || changeId, revisionCount: nextRevision },
      });

      await this._invalidateLiveCache(resolvedId);

      return {
        bookingId: resolvedId,
        bookingReference: ticket.pnr,
        choice: cleanChoice,
        postBookingStatus: 'CHANGED',
        revisionCount: nextRevision,
        updatedSchedule: newSchedule,
      };
    }

    if (cleanChoice === 'INVOLUNTARY_REFUND' || cleanChoice === 'REQUEST_ALTERNATIVE') {
      const nextChanges = changes.map((c) =>
        c.id === (targetChange?.id || changeId) ? { ...c, action_taken: cleanChoice.toLowerCase() } : c
      );
      const isRefund = cleanChoice === 'INVOLUNTARY_REFUND';
      const nextPostStatus = isRefund ? 'CANCELLED_REFUND_PENDING' : 'MANUAL_REVIEW';

      await bookingRepository.updatePostBookingState(resolvedId, {
        ...(isRefund ? { status: 'CANCELLED' } : {}),
        postBookingStatus: nextPostStatus,
        airlineInitiatedChanges: nextChanges,
        availableActions: [],
      });

      let supportTicket = null;
      try {
        supportTicket = await supportService.createTicket({
          userId,
          userName: userName || ticket.passenger?.fullName || 'Traveler',
          userEmail: userEmail || ticket.passenger?.email || 'traveler@nomadix.app',
          subject: isRefund
            ? `Involuntary Full Refund (Airline Schedule Change) · ${ticket.pnr}`
            : `Involuntary Reroute / Alternative Flight Request · ${ticket.pnr}`,
          category: isRefund ? 'REFUND_REQUEST' : 'FLIGHT_BOOKING',
          priority: 'URGENT',
          bookingRef: ticket.pnr,
          bookingSummary: `${ticket.origin} -> ${ticket.destination} • ${ticket.airlineName} (Order: ${ticket.duffelOrderId || 'LOCAL'} | State: ${nextPostStatus})`,
          refundAmount: isRefund ? ticket.totalAmount : 0,
          message: isRefund
            ? `Customer selected fee-free INVOLUNTARY_REFUND for airline-initiated change ${changeId} on ${ticket.pnr}.`
            : `Customer requested alternative flight under airline schedule change ${changeId}. Preferences: ${alternativeDetails || 'Any same-day flight'}`,
        });
      } catch (_) {}

      await bookingRepository.recordPostEvent(resolvedId, {
        eventType: isRefund ? 'AIRLINE_CHANGE_INVOLUNTARY_REFUND' : 'AIRLINE_CHANGE_ALTERNATIVE_REQUESTED',
        payload: {
          changeId: targetChange?.id || changeId,
          supportTicketId: supportTicket?.id || null,
          supportTicketNumber: supportTicket?.ticketNumber || null,
        },
      });

      await this._invalidateLiveCache(resolvedId);

      return {
        bookingId: resolvedId,
        bookingReference: ticket.pnr,
        choice: cleanChoice,
        postBookingStatus: nextPostStatus,
        supportTicketId: supportTicket?.id || null,
        supportTicketNumber: supportTicket?.ticketNumber || null,
      };
    }

    const err = new Error(`Unsupported airline change choice: ${cleanChoice}`);
    err.code = 'INVALID_CHOICE';
    err.statusCode = 400;
    throw err;
  }
}

module.exports = new PostBookingService();
