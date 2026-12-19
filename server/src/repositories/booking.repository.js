const crypto = require('crypto');

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidUuid(val) {
  return typeof val === 'string' && UUID_REGEX.test(val.trim());
}

function splitFullName(fullName = 'Nomadix Traveler') {
  const parts = String(fullName || 'Nomadix Traveler').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { firstName: 'Nomadix', lastName: 'Traveler' };
  if (parts.length === 1) return { firstName: parts[0], lastName: parts[0] };
  return {
    firstName: parts.slice(0, -1).join(' '),
    lastName: parts[parts.length - 1],
  };
}

function normalizeTitle(raw) {
  const upper = String(raw || 'MR').replace(/\./g, '').trim().toUpperCase();
  if (['MR', 'MS', 'MRS', 'MSTR'].includes(upper)) return upper;
  return 'MR';
}

function normalizeCabin(raw) {
  const upper = String(raw || 'ECONOMY').trim().toUpperCase();
  if (['ECONOMY', 'PREMIUM_ECONOMY', 'BUSINESS', 'FIRST'].includes(upper)) return upper;
  return 'ECONOMY';
}

function safeIsoTimestamp(value, fallbackOffsetHours = 0) {
  if (value) {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  }
  return new Date(Date.now() + fallbackOffsetHours * 3600 * 1000).toISOString();
}

function safeDateOnly(value, fallbackOffsetDays = 1) {
  if (value && /^\d{4}-\d{2}-\d{2}/.test(String(value))) {
    return String(value).slice(0, 10);
  }
  if (value) {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
  }
  return new Date(Date.now() + fallbackOffsetDays * 86400 * 1000).toISOString().slice(0, 10);
}

function serializeFlightBooking(bookingRow, flightRow, passengerRows = [], paymentRef = null) {
  const meta = bookingRow.metadata && typeof bookingRow.metadata === 'object' ? bookingRow.metadata : {};
  const amount = Number(bookingRow.total_amount || 0);
  const currency = String(bookingRow.currency || 'VND').trim();
  const passengers = passengerRows.map((p) => {
    const fullName = [p.first_name, p.last_name]
      .filter(Boolean)
      .join(' ')
      .replace(/^(\S+)\s+\1$/i, '$1');
    return {
      fullName: fullName || 'Traveler',
      email: bookingRow.primary_contact_email || '',
      phone: bookingRow.primary_contact_phone || '',
      title: p.title || 'MR',
      seat: p.seat_assignment || '12A',
      ticketNumber: p.ticket_number || null,
      documentId: p.passport_number || '',
      dob: p.date_of_birth ? String(p.date_of_birth).slice(0, 10) : '',
    };
  });

  const primaryPax = passengers[0] || {
    fullName: meta.primaryPassengerName || 'Traveler',
    email: bookingRow.primary_contact_email || '',
    phone: bookingRow.primary_contact_phone || '',
    seat: meta.seatCode || '12A',
    ticketNumber: meta.ticketNumber || null,
    documentId: '',
    dob: '',
  };

  const airlineCode = String(flightRow?.airline_code || meta.airlineCode || 'VN').trim();
  const airlineName = flightRow?.airline_name || meta.airlineName || 'Vietnam Airlines';
  const flightNumber = flightRow?.flight_number || meta.flightNumber || 'VN-0240';
  const origin = String(flightRow?.departure_airport || meta.origin || 'SGN').trim();
  const destination = String(flightRow?.arrival_airport || meta.destination || 'DAD').trim();
  const departureTime = flightRow?.departure_time
    ? new Date(flightRow.departure_time).toISOString()
    : meta.departureTime || new Date().toISOString();
  const arrivalTime = flightRow?.arrival_time
    ? new Date(flightRow.arrival_time).toISOString()
    : meta.arrivalTime || new Date().toISOString();
  const durationMinutes = Number(flightRow?.duration_minutes || meta.durationMinutes || 90);
  const stops = Number(flightRow?.stops_count ?? meta.stops ?? 0);
  const cabinClass = flightRow?.cabin_class || meta.cabinClass || 'ECONOMY';
  const airlineLogo = meta.airlineLogo || `https://images.kiwi.com/airlines/64x64/${airlineCode}.png`;
  const aircraft = meta.aircraft || 'Airbus A321';
  const baggageSummary =
    meta.baggageSummary ||
    `1 checked bag (${flightRow?.baggage_allowance_kg || 20}kg) • 1 carry-on (7kg)`;

  const pnr = bookingRow.external_pnr || bookingRow.booking_reference;
  const ticketNumber = primaryPax.ticketNumber || meta.ticketNumber || `738-${String(bookingRow.id || '').replace(/\D/g, '').slice(0, 10).padEnd(10, '0')}`;
  const resolvedPayRef = paymentRef || meta.paymentRef || '';
  const seatCode = primaryPax.seat || meta.seatCode || '12A';
  const bookedAt = bookingRow.booked_at
    ? new Date(bookingRow.booked_at).toISOString()
    : bookingRow.created_at
    ? new Date(bookingRow.created_at).toISOString()
    : new Date().toISOString();

  const rawConditions =
    bookingRow.conditions_snapshot !== undefined
      ? bookingRow.conditions_snapshot
      : meta.conditionsSnapshot !== undefined
      ? meta.conditionsSnapshot
      : null;
  const conditionsSnapshot =
    rawConditions && typeof rawConditions === 'object'
      ? {
          refund_before_departure:
            rawConditions.refund_before_departure !== undefined
              ? rawConditions.refund_before_departure
              : null,
          change_before_departure:
            rawConditions.change_before_departure !== undefined
              ? rawConditions.change_before_departure
              : null,
        }
      : {
          refund_before_departure: null,
          change_before_departure: null,
        };
  const availableActions = Array.isArray(bookingRow.available_actions)
    ? bookingRow.available_actions
    : Array.isArray(meta.availableActions)
    ? meta.availableActions
    : [];
  const airlineInitiatedChanges = Array.isArray(bookingRow.airline_initiated_changes)
    ? bookingRow.airline_initiated_changes
    : Array.isArray(meta.airlineInitiatedChanges)
    ? meta.airlineInitiatedChanges
    : [];
  const duffelOrderId = bookingRow.duffel_order_id || meta.duffelOrderId || null;
  const postBookingStatus = bookingRow.post_booking_status || meta.postBookingStatus || 'BOOKED';

  return {
    id: bookingRow.id,
    bookingReference: bookingRow.booking_reference,
    pnr,
    duffelOrderId,
    ticketNumber,
    flightId: meta.flightId || flightRow?.id || bookingRow.id,
    airlineCode,
    airlineName,
    airlineLogo,
    flightNumber,
    aircraft,
    origin,
    originCity: meta.originCity || origin,
    destination,
    destinationCity: meta.destinationCity || destination,
    departureTime,
    arrivalTime,
    durationMinutes,
    stops,
    cabinClass,
    fareTier: meta.fareTier || 'Classic',
    baggageSummary,
    totalPrice: amount,
    totalAmount: amount,
    currency,
    providerAmount: Number(meta.providerAmount ?? 0),
    providerCurrency: meta.providerCurrency || 'USD',
    fxRateApplied: Number(meta.fxRateApplied ?? 25000),
    serviceFee: Number(meta.serviceFee ?? 0),
    conditionsSnapshot,
    availableActions,
    airlineInitiatedChanges,
    activeCancellationQuote: meta.activeCancellationQuote || null,
    activeChangeRequest: meta.activeChangeRequest || null,
    revisionCount: Number(bookingRow.revision_count ?? meta.revisionCount ?? 0),
    sliceIds: Array.isArray(meta.sliceIds) ? meta.sliceIds : [],
    seat: { code: seatCode, type: meta.seatType || 'Standard' },
    ancillaries: Array.isArray(meta.ancillaries) ? meta.ancillaries : [],
    passenger: primaryPax,
    passengers: passengers.length > 0 ? passengers : [primaryPax],
    flight: {
      id: meta.flightId || flightRow?.id || bookingRow.id,
      airlineCode,
      airlineName,
      airlineLogo,
      flightNumber,
      aircraft,
      origin,
      originCity: meta.originCity || origin,
      destination,
      destinationCity: meta.destinationCity || destination,
      departureTime,
      arrivalTime,
      durationMinutes,
      stops,
      cabinClass,
      baggageSummary,
      price: { amount, currency },
    },
    paymentRef: resolvedPayRef,
    cardLast4: bookingRow.card_last4 ? String(bookingRow.card_last4).trim() : null,
    paymentReceipt: resolvedPayRef
      ? {
          transactionReference: resolvedPayRef,
          amount,
          currency,
          cardLast4: bookingRow.card_last4 ? String(bookingRow.card_last4).trim() : null,
          status: 'SUCCESS',
        }
      : null,
    status: bookingRow.status || 'CONFIRMED',
    postBookingStatus,
    bookedAt,
  };
}

function serializeHotelBooking(bookingRow, hotelRow, paymentRef = null) {
  const meta = bookingRow.metadata && typeof bookingRow.metadata === 'object' ? bookingRow.metadata : {};
  const amount = Number(bookingRow.total_amount || 0);
  const currency = String(bookingRow.currency || 'VND').trim();
  const nights = Number(hotelRow?.number_of_nights || meta.nights || 1);
  const rooms = Number(hotelRow?.number_of_rooms || meta.rooms || 1);
  const guests = Number(hotelRow?.number_of_guests || meta.guests || 2);
  const hotelName = hotelRow?.hotel_name || meta.hotelName || 'Nomadix Partner Hotel';
  const city = hotelRow?.city || meta.city || 'Da Nang';
  const address = hotelRow?.hotel_address || meta.address || city;
  const checkIn = hotelRow?.check_in_date
    ? String(hotelRow.check_in_date).slice(0, 10)
    : safeDateOnly(meta.checkIn, 1);
  const checkOut = hotelRow?.check_out_date
    ? String(hotelRow.check_out_date).slice(0, 10)
    : safeDateOnly(meta.checkOut, 2);
  const pricePerNight = Number(
    meta.pricePerNight || Math.round(amount / Math.max(1, nights * rooms))
  );
  const voucherCode = bookingRow.external_pnr || bookingRow.booking_reference;
  const guestName = meta.guestName || 'Guest Traveler';
  const resolvedPayRef = paymentRef || meta.paymentRef || '';
  const bookedAt = bookingRow.booked_at
    ? new Date(bookingRow.booked_at).toISOString()
    : bookingRow.created_at
    ? new Date(bookingRow.created_at).toISOString()
    : new Date().toISOString();

  return {
    id: bookingRow.id,
    bookingReference: bookingRow.booking_reference,
    voucherCode,
    voucherNumber: voucherCode,
    hotelId: meta.hotelId || hotelRow?.id || bookingRow.id,
    hotelName,
    city,
    address,
    starRating: Number(meta.starRating || 4),
    reviewScore: Number(meta.reviewScore || 9.0),
    thumbnailUrl: meta.thumbnailUrl || meta.heroPhoto || null,
    heroPhoto: meta.heroPhoto || meta.thumbnailUrl || null,
    checkIn,
    checkOut,
    nights,
    rooms,
    guests,
    roomType: hotelRow?.room_type || meta.roomType || 'Deluxe Room',
    guestName,
    guest: {
      fullName: guestName,
      email: bookingRow.primary_contact_email || '',
      phone: bookingRow.primary_contact_phone || '',
    },
    hotel: {
      id: meta.hotelId || hotelRow?.id || bookingRow.id,
      name: hotelName,
      city,
      address,
      starRating: Number(meta.starRating || 4),
      reviewScore: Number(meta.reviewScore || 9.0),
      pricePerNight,
      currency,
      heroPhoto: meta.heroPhoto || meta.thumbnailUrl || undefined,
      thumbnailUrl: meta.thumbnailUrl || meta.heroPhoto || undefined,
    },
    totalPrice: amount,
    totalAmount: amount,
    currency,
    paymentRef: resolvedPayRef,
    cardLast4: bookingRow.card_last4 ? String(bookingRow.card_last4).trim() : null,
    paymentReceipt: resolvedPayRef
      ? {
          transactionReference: resolvedPayRef,
          amount,
          currency,
          cardLast4: bookingRow.card_last4 ? String(bookingRow.card_last4).trim() : null,
          status: 'SUCCESS',
        }
      : null,
    provider: bookingRow.provider || 'NUITEE',
    status: bookingRow.status || 'CONFIRMED',
    bookedAt,
  };
}

class BookingRepository {
  constructor() {
    this.pool = null;
    this.schemaReady = false;
    this.memoryBookings = new Map(); // id -> { userId, type, booking, flight, hotel, passengers, paymentRef }
    this.memoryLedger = new Map(); // bookingId -> LedgerEntry[]
    this.memoryPostEvents = new Map(); // bookingId -> PostEvent[]
    this.memoryIdempotencyIndex = new Map(); // idempotencyKey -> PostEvent
    this.memoryWebhookIndex = new Map(); // webhookEventId -> PostEvent
  }

  setPool(pool) {
    this.pool = pool;
    this.schemaReady = false;
  }

  async ensureSchema() {
    if (!this.pool || this.schemaReady) return;
    await this.pool.query(`
      ALTER TABLE bookings ALTER COLUMN primary_contact_phone DROP NOT NULL;
      ALTER TABLE bookings
        ADD COLUMN IF NOT EXISTS payment_receipt_id UUID REFERENCES payment_receipts(id) ON DELETE SET NULL,
        ADD COLUMN IF NOT EXISTS card_last4 CHAR(4),
        ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
        ADD COLUMN IF NOT EXISTS duffel_order_id VARCHAR(64),
        ADD COLUMN IF NOT EXISTS post_booking_status VARCHAR(40) NOT NULL DEFAULT 'BOOKED',
        ADD COLUMN IF NOT EXISTS conditions_snapshot JSONB,
        ADD COLUMN IF NOT EXISTS available_actions JSONB NOT NULL DEFAULT '[]'::jsonb,
        ADD COLUMN IF NOT EXISTS airline_initiated_changes JSONB NOT NULL DEFAULT '[]'::jsonb,
        ADD COLUMN IF NOT EXISTS revision_count INT NOT NULL DEFAULT 0;
      ALTER TABLE hotel_bookings
        ALTER COLUMN hotel_address DROP NOT NULL,
        ALTER COLUMN latitude DROP NOT NULL,
        ALTER COLUMN longitude DROP NOT NULL;
      ALTER TABLE booking_passengers
        ALTER COLUMN date_of_birth DROP NOT NULL;
      ALTER TABLE payment_receipts
        ADD COLUMN IF NOT EXISTS booking_id UUID REFERENCES bookings(id) ON DELETE SET NULL;
      CREATE TABLE IF NOT EXISTS booking_financial_ledger (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
        entry_type VARCHAR(40) NOT NULL,
        provider_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
        provider_currency CHAR(3) NOT NULL DEFAULT 'USD',
        customer_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
        customer_currency CHAR(3) NOT NULL DEFAULT 'VND',
        fx_rate_applied NUMERIC(12, 4) NOT NULL DEFAULT 25000,
        service_fee NUMERIC(12, 2) NOT NULL DEFAULT 0,
        gateway_fee NUMERIC(12, 2) NOT NULL DEFAULT 0,
        settlement_status VARCHAR(40) NOT NULL DEFAULT 'RECORDED',
        provider_ref VARCHAR(120),
        notes TEXT,
        metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS booking_post_events (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
        event_type VARCHAR(60) NOT NULL,
        idempotency_key VARCHAR(128) UNIQUE,
        webhook_event_id VARCHAR(128) UNIQUE,
        payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
    `);
    this.schemaReady = true;
  }

  async createFlightBooking(userId, payload) {
    const pnr = String(
      payload.pnr || payload.bookingReference || `NX-${crypto.randomBytes(3).toString('hex').toUpperCase()}`
    ).trim();
    const paymentRef = payload.paymentRef || payload.paymentReceipt?.transactionReference || null;
    const flt = payload.flight || payload;
    const rawPassengers =
      Array.isArray(payload.passengers) && payload.passengers.length > 0
        ? payload.passengers
        : [
            {
              fullName: payload.passenger?.fullName || payload.passengerName || 'Traveler',
              email: payload.passenger?.email || payload.contactEmail || '',
              phone: payload.passenger?.phone || payload.contactPhone || '',
              seat: payload.seat?.code || (typeof payload.seat === 'string' ? payload.seat : '12A'),
              title: payload.passenger?.title || 'MR',
              documentId: payload.passenger?.documentId || '',
              dob: payload.passenger?.dob || null,
            },
          ];

    const contactEmail =
      payload.contactEmail || rawPassengers[0]?.email || payload.passenger?.email || 'traveler@nomadix.app';
    const contactPhone = payload.contactPhone || rawPassengers[0]?.phone || payload.passenger?.phone || null;
    const totalAmount = Math.max(0, Number(payload.totalAmount ?? payload.totalPrice ?? flt?.price?.amount ?? 0));
    const currency = String(payload.currency || flt?.price?.currency || 'VND').toUpperCase().slice(0, 3);
    const cardLast4 = payload.cardLast4 ? String(payload.cardLast4).replace(/\D/g, '').slice(-4) || null : null;
    const ticketNumber =
      payload.ticketNumber || `738-${Math.floor(1000000000 + Math.random() * 9000000000)}`;
    const seatCode =
      rawPassengers[0]?.seat ||
      payload.seat?.code ||
      (typeof payload.seat === 'string' ? payload.seat : '12A');

    const rawCondSource =
      payload.conditionsSnapshot !== undefined
        ? payload.conditionsSnapshot
        : flt?.conditions !== undefined
        ? flt.conditions
        : null;
    const conditionsSnapshot =
      rawCondSource && typeof rawCondSource === 'object'
        ? {
            refund_before_departure:
              rawCondSource.refund_before_departure !== undefined
                ? rawCondSource.refund_before_departure
                : null,
            change_before_departure:
              rawCondSource.change_before_departure !== undefined
                ? rawCondSource.change_before_departure
                : null,
          }
        : {
            refund_before_departure: null,
            change_before_departure: null,
          };
    const availableActions = Array.isArray(payload.availableActions)
      ? payload.availableActions
      : Array.isArray(flt?.availableActions)
      ? flt.availableActions
      : [];
    const airlineInitiatedChanges = Array.isArray(payload.airlineInitiatedChanges)
      ? payload.airlineInitiatedChanges
      : [];
    const duffelOrderId = payload.duffelOrderId || flt?.duffelOrderId || null;
    const postBookingStatus = payload.postBookingStatus || 'BOOKED';
    const providerCurrency = String(
      payload.providerCurrency || flt?.providerPrice?.currency || 'USD'
    )
      .toUpperCase()
      .slice(0, 3);
    const fxRateApplied = Math.max(1, Number(payload.fxRateApplied || flt?.fxRateApplied || 25000));
    const providerAmount = Number(
      payload.providerAmount ??
        flt?.providerPrice?.amount ??
        (currency === 'VND' ? Number((totalAmount / fxRateApplied).toFixed(2)) : totalAmount)
    );
    const serviceFee = Math.max(0, Number(payload.serviceFee ?? 0));
    const gatewayFee = Math.max(0, Number(payload.gatewayFee ?? 0));
    const sliceIds = Array.isArray(payload.sliceIds)
      ? payload.sliceIds
      : Array.isArray(flt?.sliceIds)
      ? flt.sliceIds
      : [];

    const metadata = {
      flightId: flt?.id || payload.flightId || null,
      duffelOrderId,
      postBookingStatus,
      conditionsSnapshot,
      availableActions,
      airlineInitiatedChanges,
      sliceIds,
      providerAmount,
      providerCurrency,
      fxRateApplied,
      serviceFee,
      gatewayFee,
      airlineCode: flt?.airlineCode || payload.airlineCode || 'VN',
      airlineName: flt?.airlineName || payload.airlineName || 'Vietnam Airlines',
      airlineLogo: flt?.airlineLogo || payload.airlineLogo || null,
      flightNumber: flt?.flightNumber || payload.flightNumber || 'VN-0240',
      aircraft: flt?.aircraft || payload.aircraft || 'Airbus A321',
      origin: flt?.origin || payload.origin || 'SGN',
      originCity: flt?.originCity || payload.originCity || flt?.origin || 'SGN',
      destination: flt?.destination || payload.destination || 'DAD',
      destinationCity: flt?.destinationCity || payload.destinationCity || flt?.destination || 'DAD',
      departureTime: safeIsoTimestamp(flt?.departureTime || payload.departureTime, 24),
      arrivalTime: safeIsoTimestamp(flt?.arrivalTime || payload.arrivalTime, 26),
      durationMinutes: Math.max(1, Number(flt?.durationMinutes || payload.durationMinutes || 90)),
      stops: Math.max(0, Number(flt?.stops ?? payload.stops ?? 0)),
      cabinClass: normalizeCabin(flt?.cabinClass || payload.cabinClass),
      fareTier: payload.fareTier || 'Classic',
      baggageSummary: flt?.baggageSummary || payload.baggageSummary || '1 checked bag (20kg) • 1 carry-on (7kg)',
      seatCode,
      seatType: payload.seat?.type || 'Standard',
      ancillaries: Array.isArray(payload.ancillaries) ? payload.ancillaries : [],
      ticketNumber,
      paymentRef,
      primaryPassengerName: rawPassengers[0]?.fullName || 'Traveler',
    };

    if (this.pool && isValidUuid(userId)) {
      await this.ensureSchema();
      const client = await this.pool.connect();
      try {
        await client.query('BEGIN');

        // Idempotency check by booking_reference / external_pnr / paymentRef
        const existingRes = await client.query(
          `SELECT b.*, pr.transaction_reference AS payment_ref
             FROM bookings b
             LEFT JOIN payment_receipts pr ON pr.id = b.payment_receipt_id
            WHERE b.user_id = $1
              AND b.booking_type = 'FLIGHT'
              AND (b.booking_reference = $2 OR ($3::text IS NOT NULL AND b.metadata->>'paymentRef' = $3))
            LIMIT 1`,
          [userId, pnr, paymentRef]
        );
        if (existingRes.rows[0]) {
          const bRow = existingRes.rows[0];
          const [fRes, pRes] = await Promise.all([
            client.query('SELECT * FROM flight_bookings WHERE booking_id = $1 LIMIT 1', [bRow.id]),
            client.query('SELECT * FROM booking_passengers WHERE booking_id = $1', [bRow.id]),
          ]);
          await client.query('COMMIT');
          return {
            created: false,
            ticket: serializeFlightBooking(bRow, fRes.rows[0], pRes.rows, bRow.payment_ref),
          };
        }

        let receiptId = null;
        if (paymentRef) {
          const rRes = await client.query(
            'SELECT id FROM payment_receipts WHERE transaction_reference = $1 LIMIT 1',
            [paymentRef]
          );
          receiptId = rRes.rows[0]?.id || null;
        }

        const bookingId = crypto.randomUUID();
        const bookedAt = safeIsoTimestamp(payload.bookedAt, 0);
        const bookingInsert = await client.query(
          `INSERT INTO bookings (
             id, user_id, booking_reference, booking_type, status,
             total_amount, currency, primary_contact_email, primary_contact_phone,
             provider, external_pnr, payment_receipt_id, card_last4, metadata,
             duffel_order_id, post_booking_status, conditions_snapshot, available_actions,
             airline_initiated_changes, booked_at
           ) VALUES ($1,$2,$3,'FLIGHT',$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14,$15,$16::jsonb,$17::jsonb,$18::jsonb,$19)
           RETURNING *`,
          [
            bookingId,
            userId,
            pnr,
            payload.status || 'CONFIRMED',
            totalAmount,
            currency,
            contactEmail,
            contactPhone,
            payload.provider || 'DUFFEL',
            pnr,
            receiptId,
            cardLast4,
            JSON.stringify(metadata),
            duffelOrderId,
            postBookingStatus,
            JSON.stringify(conditionsSnapshot),
            JSON.stringify(availableActions),
            JSON.stringify(airlineInitiatedChanges),
            bookedAt,
          ]
        );

        const flightInsert = await client.query(
          `INSERT INTO flight_bookings (
             id, booking_id, airline_code, airline_name, flight_number,
             departure_airport, arrival_airport, departure_time, arrival_time,
             duration_minutes, cabin_class, baggage_allowance_kg, stops_count
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
           RETURNING *`,
          [
            crypto.randomUUID(),
            bookingId,
            metadata.airlineCode.slice(0, 10),
            metadata.airlineName.slice(0, 100),
            metadata.flightNumber.slice(0, 20),
            metadata.origin.slice(0, 3),
            metadata.destination.slice(0, 3),
            metadata.departureTime,
            metadata.arrivalTime,
            metadata.durationMinutes,
            metadata.cabinClass,
            20,
            metadata.stops,
          ]
        );

        const insertedPassengers = [];
        for (const pax of rawPassengers) {
          const { firstName, lastName } = splitFullName(pax.fullName || 'Traveler');
          const dob = pax.dob && /^\d{4}-\d{2}-\d{2}/.test(String(pax.dob)) ? String(pax.dob).slice(0, 10) : null;
          const pIns = await client.query(
            `INSERT INTO booking_passengers (
               id, booking_id, passenger_type, title, first_name, last_name,
               date_of_birth, passport_number, ticket_number, seat_assignment
             ) VALUES ($1,$2,'ADULT',$3,$4,$5,$6,$7,$8,$9)
             RETURNING *`,
            [
              crypto.randomUUID(),
              bookingId,
              normalizeTitle(pax.title),
              firstName.slice(0, 50),
              lastName.slice(0, 50),
              dob,
              pax.documentId ? String(pax.documentId).slice(0, 50) : null,
              ticketNumber,
              String(pax.seat || seatCode).slice(0, 10),
            ]
          );
          insertedPassengers.push(pIns.rows[0]);
        }

        if (receiptId) {
          await client.query(
            'UPDATE payment_receipts SET booking_id = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
            [bookingId, receiptId]
          );
        }

        await client.query(
          `INSERT INTO booking_financial_ledger (
             id, booking_id, entry_type, provider_amount, provider_currency,
             customer_amount, customer_currency, fx_rate_applied, service_fee,
             gateway_fee, settlement_status, provider_ref, notes
           ) VALUES ($1,$2,'INITIAL_PURCHASE',$3,$4,$5,$6,$7,$8,$9,'SETTLED',$10,$11)`,
          [
            crypto.randomUUID(),
            bookingId,
            providerAmount,
            providerCurrency,
            totalAmount,
            currency,
            fxRateApplied,
            serviceFee,
            gatewayFee,
            duffelOrderId || pnr,
            'Initial flight booking ledger snapshot',
          ]
        );

        await client.query('COMMIT');
        return {
          created: true,
          ticket: serializeFlightBooking(
            bookingInsert.rows[0],
            flightInsert.rows[0],
            insertedPassengers,
            paymentRef
          ),
        };
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    }

    // In-memory fallback (unit/integration tests without PG pool or non-UUID userId)
    for (const item of this.memoryBookings.values()) {
      if (
        item.userId === userId &&
        item.type === 'FLIGHT' &&
        (item.booking.booking_reference === pnr ||
          (paymentRef && item.paymentRef && item.paymentRef === paymentRef))
      ) {
        return {
          created: false,
          ticket: serializeFlightBooking(item.booking, item.flight, item.passengers, item.paymentRef),
        };
      }
    }

    const bookingId = crypto.randomUUID();
    const bookingRow = {
      id: bookingId,
      user_id: userId,
      booking_reference: pnr,
      booking_type: 'FLIGHT',
      status: payload.status || 'CONFIRMED',
      post_booking_status: postBookingStatus,
      duffel_order_id: duffelOrderId,
      conditions_snapshot: conditionsSnapshot,
      available_actions: availableActions,
      airline_initiated_changes: airlineInitiatedChanges,
      total_amount: totalAmount,
      currency,
      primary_contact_email: contactEmail,
      primary_contact_phone: contactPhone,
      provider: payload.provider || 'DUFFEL',
      external_pnr: pnr,
      card_last4: cardLast4,
      metadata,
      booked_at: safeIsoTimestamp(payload.bookedAt, 0),
      created_at: new Date().toISOString(),
    };
    const flightRow = {
      id: crypto.randomUUID(),
      booking_id: bookingId,
      airline_code: metadata.airlineCode,
      airline_name: metadata.airlineName,
      flight_number: metadata.flightNumber,
      departure_airport: metadata.origin,
      arrival_airport: metadata.destination,
      departure_time: metadata.departureTime,
      arrival_time: metadata.arrivalTime,
      duration_minutes: metadata.durationMinutes,
      cabin_class: metadata.cabinClass,
      baggage_allowance_kg: 20,
      stops_count: metadata.stops,
    };
    const passengerRows = rawPassengers.map((pax) => {
      const { firstName, lastName } = splitFullName(pax.fullName || 'Traveler');
      return {
        id: crypto.randomUUID(),
        booking_id: bookingId,
        title: normalizeTitle(pax.title),
        first_name: firstName,
        last_name: lastName,
        date_of_birth: pax.dob || null,
        passport_number: pax.documentId || null,
        ticket_number: ticketNumber,
        seat_assignment: pax.seat || seatCode,
      };
    });

    this.memoryBookings.set(bookingId, {
      userId,
      type: 'FLIGHT',
      booking: bookingRow,
      flight: flightRow,
      hotel: null,
      passengers: passengerRows,
      paymentRef,
    });

    await this.recordLedgerEntry(bookingId, {
      entryType: 'INITIAL_PURCHASE',
      providerAmount,
      providerCurrency,
      customerAmount: totalAmount,
      customerCurrency: currency,
      fxRateApplied,
      serviceFee,
      gatewayFee,
      settlementStatus: 'SETTLED',
      providerRef: duffelOrderId || pnr,
      notes: 'Initial flight booking ledger snapshot',
    });

    return {
      created: true,
      ticket: serializeFlightBooking(bookingRow, flightRow, passengerRows, paymentRef),
    };
  }

  async createHotelBooking(userId, payload) {
    const voucherCode = String(
      payload.voucherCode ||
        payload.voucherNumber ||
        payload.bookingReference ||
        `NX-HTL-${crypto.randomBytes(3).toString('hex').toUpperCase()}`
    ).trim();
    const paymentRef = payload.paymentRef || payload.paymentReceipt?.transactionReference || null;
    const htl = payload.hotel || payload;
    const checkIn = safeDateOnly(payload.checkIn, 1);
    let checkOut = safeDateOnly(payload.checkOut, 2);
    if (checkOut <= checkIn) {
      const nextDay = new Date(new Date(checkIn).getTime() + 86400 * 1000);
      checkOut = nextDay.toISOString().slice(0, 10);
    }
    const nights = Math.max(
      1,
      Number(
        payload.nights ||
          Math.ceil((new Date(checkOut).getTime() - new Date(checkIn).getTime()) / 86400000) ||
          1
      )
    );
    const rooms = Math.max(1, Number(payload.rooms || 1));
    const guests = Math.max(1, Number(payload.guests || 2));
    const totalAmount = Math.max(
      0,
      Number(payload.totalAmount ?? payload.totalPrice ?? (htl?.pricePerNight || 1500000) * nights * rooms)
    );
    const currency = String(payload.currency || htl?.currency || 'VND').toUpperCase().slice(0, 3);
    const cardLast4 = payload.cardLast4 ? String(payload.cardLast4).replace(/\D/g, '').slice(-4) || null : null;
    const guestName = payload.guestName || payload.guest?.fullName || payload.guestDetails?.fullName || 'Guest Traveler';
    const contactEmail =
      payload.contactEmail || payload.guest?.email || payload.guestDetails?.email || 'traveler@nomadix.app';
    const contactPhone = payload.contactPhone || payload.guest?.phone || payload.guestDetails?.phone || null;

    const metadata = {
      hotelId: htl?.id || payload.hotelId || null,
      hotelName: htl?.name || payload.hotelName || 'Nomadix Partner Hotel',
      city: htl?.city || payload.city || 'Da Nang',
      address: htl?.address || payload.address || htl?.city || 'Da Nang',
      starRating: Number(htl?.starRating || payload.starRating || 4),
      reviewScore: Number(htl?.reviewScore || payload.reviewScore || 9.0),
      pricePerNight: Number(htl?.pricePerNight || Math.round(totalAmount / Math.max(1, nights * rooms))),
      thumbnailUrl: htl?.thumbnailUrl || htl?.heroPhoto || payload.thumbnailUrl || null,
      heroPhoto: htl?.heroPhoto || htl?.thumbnailUrl || payload.heroPhoto || null,
      roomType: payload.roomType || 'Deluxe Room',
      guestName,
      paymentRef,
      nights,
      rooms,
      guests,
    };

    if (this.pool && isValidUuid(userId)) {
      await this.ensureSchema();
      const client = await this.pool.connect();
      try {
        await client.query('BEGIN');

        const existingRes = await client.query(
          `SELECT b.*, pr.transaction_reference AS payment_ref
             FROM bookings b
             LEFT JOIN payment_receipts pr ON pr.id = b.payment_receipt_id
            WHERE b.user_id = $1
              AND b.booking_type = 'HOTEL'
              AND (b.booking_reference = $2 OR ($3::text IS NOT NULL AND b.metadata->>'paymentRef' = $3))
            LIMIT 1`,
          [userId, voucherCode, paymentRef]
        );
        if (existingRes.rows[0]) {
          const bRow = existingRes.rows[0];
          const hRes = await client.query('SELECT * FROM hotel_bookings WHERE booking_id = $1 LIMIT 1', [bRow.id]);
          await client.query('COMMIT');
          return {
            created: false,
            stay: serializeHotelBooking(bRow, hRes.rows[0], bRow.payment_ref),
          };
        }

        let receiptId = null;
        if (paymentRef) {
          const rRes = await client.query(
            'SELECT id FROM payment_receipts WHERE transaction_reference = $1 LIMIT 1',
            [paymentRef]
          );
          receiptId = rRes.rows[0]?.id || null;
        }

        const bookingId = crypto.randomUUID();
        const bookedAt = safeIsoTimestamp(payload.bookedAt, 0);
        const bookingInsert = await client.query(
          `INSERT INTO bookings (
             id, user_id, booking_reference, booking_type, status,
             total_amount, currency, primary_contact_email, primary_contact_phone,
             provider, external_pnr, payment_receipt_id, card_last4, metadata, booked_at
           ) VALUES ($1,$2,$3,'HOTEL',$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14)
           RETURNING *`,
          [
            bookingId,
            userId,
            voucherCode,
            payload.status || 'CONFIRMED',
            totalAmount,
            currency,
            contactEmail,
            contactPhone,
            payload.provider || 'NUITEE',
            voucherCode,
            receiptId,
            cardLast4,
            JSON.stringify(metadata),
            bookedAt,
          ]
        );

        const hotelInsert = await client.query(
          `INSERT INTO hotel_bookings (
             id, booking_id, hotel_name, city, hotel_address,
             latitude, longitude, check_in_date, check_out_date,
             number_of_nights, room_type, number_of_rooms, number_of_guests
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
           RETURNING *`,
          [
            crypto.randomUUID(),
            bookingId,
            metadata.hotelName.slice(0, 150),
            metadata.city.slice(0, 100),
            metadata.address,
            htl?.latitude ?? null,
            htl?.longitude ?? null,
            checkIn,
            checkOut,
            nights,
            metadata.roomType.slice(0, 100),
            rooms,
            guests,
          ]
        );

        if (receiptId) {
          await client.query(
            'UPDATE payment_receipts SET booking_id = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
            [bookingId, receiptId]
          );
        }

        await client.query(
          `INSERT INTO booking_financial_ledger (
             id, booking_id, entry_type, provider_amount, provider_currency,
             customer_amount, customer_currency, fx_rate_applied, service_fee,
             gateway_fee, settlement_status, provider_ref, notes
           ) VALUES ($1,$2,'INITIAL_PURCHASE',$3,$4,$5,$6,$7,0,0,'SETTLED',$8,$9)`,
          [
            crypto.randomUUID(),
            bookingId,
            currency === 'VND' ? Number((totalAmount / 25000).toFixed(2)) : totalAmount,
            currency === 'VND' ? 'USD' : currency,
            totalAmount,
            currency,
            25000,
            voucherCode,
            'Initial hotel booking ledger snapshot',
          ]
        );

        await client.query('COMMIT');
        return {
          created: true,
          stay: serializeHotelBooking(bookingInsert.rows[0], hotelInsert.rows[0], paymentRef),
        };
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    }

    // In-memory fallback
    for (const item of this.memoryBookings.values()) {
      if (
        item.userId === userId &&
        item.type === 'HOTEL' &&
        (item.booking.booking_reference === voucherCode ||
          (paymentRef && item.paymentRef && item.paymentRef === paymentRef))
      ) {
        return {
          created: false,
          stay: serializeHotelBooking(item.booking, item.hotel, item.paymentRef),
        };
      }
    }

    const bookingId = crypto.randomUUID();
    const bookingRow = {
      id: bookingId,
      user_id: userId,
      booking_reference: voucherCode,
      booking_type: 'HOTEL',
      status: payload.status || 'CONFIRMED',
      total_amount: totalAmount,
      currency,
      primary_contact_email: contactEmail,
      primary_contact_phone: contactPhone,
      provider: payload.provider || 'NUITEE',
      external_pnr: voucherCode,
      card_last4: cardLast4,
      metadata,
      booked_at: safeIsoTimestamp(payload.bookedAt, 0),
      created_at: new Date().toISOString(),
    };
    const hotelRow = {
      id: crypto.randomUUID(),
      booking_id: bookingId,
      hotel_name: metadata.hotelName,
      city: metadata.city,
      hotel_address: metadata.address,
      latitude: htl?.latitude ?? null,
      longitude: htl?.longitude ?? null,
      check_in_date: checkIn,
      check_out_date: checkOut,
      number_of_nights: nights,
      room_type: metadata.roomType,
      number_of_rooms: rooms,
      number_of_guests: guests,
    };

    this.memoryBookings.set(bookingId, {
      userId,
      type: 'HOTEL',
      booking: bookingRow,
      flight: null,
      hotel: hotelRow,
      passengers: [],
      paymentRef,
    });

    return {
      created: true,
      stay: serializeHotelBooking(bookingRow, hotelRow, paymentRef),
    };
  }

  async listUserBookings(userId) {
    if (this.pool && isValidUuid(userId)) {
      await this.ensureSchema();
      const bookingsRes = await this.pool.query(
        `SELECT b.*, pr.transaction_reference AS payment_ref
           FROM bookings b
           LEFT JOIN payment_receipts pr ON pr.id = b.payment_receipt_id
          WHERE b.user_id = $1
          ORDER BY COALESCE(b.booked_at, b.created_at) DESC`,
        [userId]
      );
      if (bookingsRes.rows.length === 0) {
        return { bookedTickets: [], bookedHotels: [] };
      }

      const ids = bookingsRes.rows.map((r) => r.id);
      const [flightsRes, hotelsRes, paxRes] = await Promise.all([
        this.pool.query('SELECT * FROM flight_bookings WHERE booking_id = ANY($1::uuid[])', [ids]),
        this.pool.query('SELECT * FROM hotel_bookings WHERE booking_id = ANY($1::uuid[])', [ids]),
        this.pool.query('SELECT * FROM booking_passengers WHERE booking_id = ANY($1::uuid[])', [ids]),
      ]);

      const flightByBooking = new Map(flightsRes.rows.map((r) => [r.booking_id, r]));
      const hotelByBooking = new Map(hotelsRes.rows.map((r) => [r.booking_id, r]));
      const paxByBooking = new Map();
      for (const p of paxRes.rows) {
        if (!paxByBooking.has(p.booking_id)) paxByBooking.set(p.booking_id, []);
        paxByBooking.get(p.booking_id).push(p);
      }

      const bookedTickets = [];
      const bookedHotels = [];
      for (const bRow of bookingsRes.rows) {
        if (bRow.booking_type === 'FLIGHT') {
          bookedTickets.push(
            serializeFlightBooking(
              bRow,
              flightByBooking.get(bRow.id),
              paxByBooking.get(bRow.id) || [],
              bRow.payment_ref
            )
          );
        } else if (bRow.booking_type === 'HOTEL') {
          bookedHotels.push(
            serializeHotelBooking(bRow, hotelByBooking.get(bRow.id), bRow.payment_ref)
          );
        }
      }
      return { bookedTickets, bookedHotels };
    }

    const bookedTickets = [];
    const bookedHotels = [];
    const items = Array.from(this.memoryBookings.values())
      .filter((item) => item.userId === userId)
      .sort((a, b) => new Date(b.booking.booked_at).getTime() - new Date(a.booking.booked_at).getTime());

    for (const item of items) {
      if (item.type === 'FLIGHT') {
        bookedTickets.push(
          serializeFlightBooking(item.booking, item.flight, item.passengers, item.paymentRef)
        );
      } else if (item.type === 'HOTEL') {
        bookedHotels.push(serializeHotelBooking(item.booking, item.hotel, item.paymentRef));
      }
    }
    return { bookedTickets, bookedHotels };
  }

  async updateBookingStatus(userId, bookingId, status) {
    const normalizedStatus = String(status || '').trim().toUpperCase();
    const allowed = ['CONFIRMED', 'CANCELLED', 'REFUNDED'];
    if (!allowed.includes(normalizedStatus)) {
      const err = new Error(`Invalid booking status: ${status}`);
      err.code = 'INVALID_BOOKING_STATUS';
      err.statusCode = 400;
      throw err;
    }

    if (this.pool && isValidUuid(userId) && isValidUuid(bookingId)) {
      await this.ensureSchema();
      const existing = await this.pool.query(
        'SELECT id, user_id, payment_receipt_id FROM bookings WHERE id = $1 LIMIT 1',
        [bookingId]
      );
      if (!existing.rows[0]) {
        const err = new Error('Booking not found');
        err.code = 'BOOKING_NOT_FOUND';
        err.statusCode = 404;
        throw err;
      }
      if (existing.rows[0].user_id !== userId) {
        const err = new Error('You do not have permission to modify this booking');
        err.code = 'BOOKING_FORBIDDEN';
        err.statusCode = 403;
        throw err;
      }

      const upd = await this.pool.query(
        'UPDATE bookings SET status = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2 RETURNING id, status, booking_reference',
        [normalizedStatus, bookingId]
      );
      if (normalizedStatus === 'REFUNDED' && existing.rows[0].payment_receipt_id) {
        await this.pool.query(
          "UPDATE payment_receipts SET status = 'REFUNDED', updated_at = CURRENT_TIMESTAMP WHERE id = $1",
          [existing.rows[0].payment_receipt_id]
        );
      }
      return {
        id: upd.rows[0].id,
        bookingReference: upd.rows[0].booking_reference,
        status: upd.rows[0].status,
      };
    }

    const item = this.memoryBookings.get(bookingId);
    if (!item) {
      const err = new Error('Booking not found');
      err.code = 'BOOKING_NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }
    if (item.userId !== userId) {
      const err = new Error('You do not have permission to modify this booking');
      err.code = 'BOOKING_FORBIDDEN';
      err.statusCode = 403;
      throw err;
    }
    item.booking.status = normalizedStatus;
    return {
      id: item.booking.id,
      bookingReference: item.booking.booking_reference,
      status: normalizedStatus,
    };
  }

  async findBookingById(bookingId) {
    if (this.pool && isValidUuid(bookingId)) {
      await this.ensureSchema();
      const bRes = await this.pool.query(
        `SELECT b.*, pr.transaction_reference AS payment_ref
           FROM bookings b
           LEFT JOIN payment_receipts pr ON pr.id = b.payment_receipt_id
          WHERE b.id = $1 LIMIT 1`,
        [bookingId]
      );
      const bRow = bRes.rows[0];
      if (!bRow) return null;
      if (bRow.booking_type === 'FLIGHT') {
        const [fRes, pRes] = await Promise.all([
          this.pool.query('SELECT * FROM flight_bookings WHERE booking_id = $1 LIMIT 1', [bRow.id]),
          this.pool.query('SELECT * FROM booking_passengers WHERE booking_id = $1', [bRow.id]),
        ]);
        return {
          userId: bRow.user_id,
          type: 'FLIGHT',
          paymentReceiptId: bRow.payment_receipt_id || null,
          record: serializeFlightBooking(bRow, fRes.rows[0], pRes.rows, bRow.payment_ref),
          rawMetadata: bRow.metadata || {},
        };
      }
      const hRes = await this.pool.query('SELECT * FROM hotel_bookings WHERE booking_id = $1 LIMIT 1', [bRow.id]);
      return {
        userId: bRow.user_id,
        type: 'HOTEL',
        paymentReceiptId: bRow.payment_receipt_id || null,
        record: serializeHotelBooking(bRow, hRes.rows[0], bRow.payment_ref),
        rawMetadata: bRow.metadata || {},
      };
    }

    const item = this.memoryBookings.get(bookingId);
    if (item) {
      return {
        userId: item.userId,
        type: item.type,
        paymentReceiptId: null,
        record:
          item.type === 'FLIGHT'
            ? serializeFlightBooking(item.booking, item.flight, item.passengers, item.paymentRef)
            : serializeHotelBooking(item.booking, item.hotel, item.paymentRef),
        rawMetadata: item.booking.metadata || {},
      };
    }

    // Allow PNR / booking_reference / duffel_order_id lookups seamlessly
    if (bookingId && !isValidUuid(bookingId)) {
      return this.findBookingByReference(bookingId);
    }
    return null;
  }

  async listAllBookingsForAdmin({ status = 'ALL', postBookingStatus = 'ALL', search = '', limit = 100 } = {}) {
    const cleanLimit = Math.min(Math.max(Number(limit) || 100, 1), 250);
    const items = [];

    if (this.pool) {
      await this.ensureSchema();
      const bookingsRes = await this.pool.query(
        `SELECT b.*, pr.transaction_reference AS payment_ref
           FROM bookings b
           LEFT JOIN payment_receipts pr ON pr.id = b.payment_receipt_id
          ORDER BY COALESCE(b.updated_at, b.booked_at, b.created_at) DESC
          LIMIT $1`,
        [cleanLimit]
      );

      if (bookingsRes.rows.length > 0) {
        const ids = bookingsRes.rows.map((r) => r.id);
        const [flightsRes, hotelsRes, paxRes] = await Promise.all([
          this.pool.query('SELECT * FROM flight_bookings WHERE booking_id = ANY($1::uuid[])', [ids]),
          this.pool.query('SELECT * FROM hotel_bookings WHERE booking_id = ANY($1::uuid[])', [ids]),
          this.pool.query('SELECT * FROM booking_passengers WHERE booking_id = ANY($1::uuid[])', [ids]),
        ]);
        const flightByBooking = new Map(flightsRes.rows.map((r) => [r.booking_id, r]));
        const hotelByBooking = new Map(hotelsRes.rows.map((r) => [r.booking_id, r]));
        const paxByBooking = new Map();
        for (const p of paxRes.rows) {
          if (!paxByBooking.has(p.booking_id)) paxByBooking.set(p.booking_id, []);
          paxByBooking.get(p.booking_id).push(p);
        }

        for (const bRow of bookingsRes.rows) {
          if (bRow.booking_type === 'FLIGHT') {
            items.push({
              ...serializeFlightBooking(
                bRow,
                flightByBooking.get(bRow.id),
                paxByBooking.get(bRow.id) || [],
                bRow.payment_ref
              ),
              bookingType: 'FLIGHT',
              userId: bRow.user_id,
            });
          } else {
            items.push({
              ...serializeHotelBooking(bRow, hotelByBooking.get(bRow.id), bRow.payment_ref),
              bookingType: 'HOTEL',
              userId: bRow.user_id,
            });
          }
        }
      }
    } else {
      const sorted = Array.from(this.memoryBookings.values()).sort(
        (a, b) =>
          new Date(b.booking.booked_at || b.booking.created_at || 0).getTime() -
          new Date(a.booking.booked_at || a.booking.created_at || 0).getTime()
      );
      for (const entry of sorted.slice(0, cleanLimit)) {
        if (entry.type === 'FLIGHT') {
          items.push({
            ...serializeFlightBooking(entry.booking, entry.flight, entry.passengers, entry.paymentRef),
            bookingType: 'FLIGHT',
            userId: entry.userId,
          });
        } else {
          items.push({
            ...serializeHotelBooking(entry.booking, entry.hotel, entry.paymentRef),
            bookingType: 'HOTEL',
            userId: entry.userId,
          });
        }
      }
    }

    const q = String(search || '').trim().toLowerCase();
    const st = String(status || 'ALL').trim().toUpperCase();
    const pb = String(postBookingStatus || 'ALL').trim().toUpperCase();

    return items.filter((b) => {
      if (st !== 'ALL' && String(b.status || '').toUpperCase() !== st) return false;
      if (pb !== 'ALL' && String(b.postBookingStatus || 'BOOKED').toUpperCase() !== pb) return false;
      if (q) {
        const hay = `${b.id || ''} ${b.bookingReference || ''} ${b.pnr || ''} ${b.duffelOrderId || ''} ${b.airlineName || ''} ${b.hotelName || ''} ${b.passenger?.fullName || ''} ${b.guestName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  async findBookingByReference(refOrOrderId) {
    const cleanRef = String(refOrOrderId || '').trim();
    if (!cleanRef) return null;

    if (this.pool) {
      await this.ensureSchema();
      const bRes = await this.pool.query(
        `SELECT id FROM bookings
          WHERE booking_reference = $1 OR external_pnr = $1 OR duffel_order_id = $1
          ORDER BY created_at DESC LIMIT 1`,
        [cleanRef]
      );
      if (bRes.rows[0]?.id) {
        return this.findBookingById(bRes.rows[0].id);
      }
    }

    for (const [id, item] of this.memoryBookings.entries()) {
      const b = item.booking;
      if (
        b.booking_reference === cleanRef ||
        b.external_pnr === cleanRef ||
        b.duffel_order_id === cleanRef ||
        id === cleanRef
      ) {
        return this.findBookingById(id);
      }
    }
    return null;
  }

  async updatePostBookingState(bookingId, patch = {}) {
    if (this.pool && isValidUuid(bookingId)) {
      await this.ensureSchema();
      const existing = await this.pool.query(
        'SELECT id, metadata, payment_receipt_id FROM bookings WHERE id = $1 LIMIT 1',
        [bookingId]
      );
      if (!existing.rows[0]) return null;

      const mergedMetadata = {
        ...(existing.rows[0].metadata || {}),
        ...(patch.metadata || {}),
      };
      if (patch.postBookingStatus !== undefined) mergedMetadata.postBookingStatus = patch.postBookingStatus;
      if (patch.conditionsSnapshot !== undefined) mergedMetadata.conditionsSnapshot = patch.conditionsSnapshot;
      if (patch.availableActions !== undefined) mergedMetadata.availableActions = patch.availableActions;
      if (patch.airlineInitiatedChanges !== undefined) {
        mergedMetadata.airlineInitiatedChanges = patch.airlineInitiatedChanges;
      }
      if (patch.activeCancellationQuote !== undefined) {
        mergedMetadata.activeCancellationQuote = patch.activeCancellationQuote;
      }
      if (patch.activeChangeRequest !== undefined) {
        mergedMetadata.activeChangeRequest = patch.activeChangeRequest;
      }
      if (patch.sliceIds !== undefined) {
        mergedMetadata.sliceIds = patch.sliceIds;
      }
      if (patch.revisionCount !== undefined) {
        mergedMetadata.revisionCount = patch.revisionCount;
      }
      if (patch.flightSchedule) {
        if (patch.flightSchedule.flightNumber) mergedMetadata.flightNumber = patch.flightSchedule.flightNumber;
        if (patch.flightSchedule.airlineCode) mergedMetadata.airlineCode = patch.flightSchedule.airlineCode;
        if (patch.flightSchedule.airlineName) mergedMetadata.airlineName = patch.flightSchedule.airlineName;
        if (patch.flightSchedule.departureTime) mergedMetadata.departureTime = patch.flightSchedule.departureTime;
        if (patch.flightSchedule.arrivalTime) mergedMetadata.arrivalTime = patch.flightSchedule.arrivalTime;
        if (patch.flightSchedule.durationMinutes) mergedMetadata.durationMinutes = patch.flightSchedule.durationMinutes;
      }

      const sets = ['metadata = $2::jsonb', 'updated_at = CURRENT_TIMESTAMP'];
      const params = [bookingId, JSON.stringify(mergedMetadata)];
      let idx = 3;

      if (patch.status !== undefined) {
        sets.push(`status = $${idx++}`);
        params.push(patch.status);
      }
      if (patch.postBookingStatus !== undefined) {
        sets.push(`post_booking_status = $${idx++}`);
        params.push(patch.postBookingStatus);
      }
      if (patch.conditionsSnapshot !== undefined) {
        sets.push(`conditions_snapshot = $${idx++}::jsonb`);
        params.push(JSON.stringify(patch.conditionsSnapshot));
      }
      if (patch.availableActions !== undefined) {
        sets.push(`available_actions = $${idx++}::jsonb`);
        params.push(JSON.stringify(patch.availableActions));
      }
      if (patch.airlineInitiatedChanges !== undefined) {
        sets.push(`airline_initiated_changes = $${idx++}::jsonb`);
        params.push(JSON.stringify(patch.airlineInitiatedChanges));
      }
      if (patch.duffelOrderId !== undefined) {
        sets.push(`duffel_order_id = $${idx++}`);
        params.push(patch.duffelOrderId);
      }
      if (patch.revisionCount !== undefined) {
        sets.push(`revision_count = $${idx++}`);
        params.push(Number(patch.revisionCount) || 0);
      }

      await this.pool.query(`UPDATE bookings SET ${sets.join(', ')} WHERE id = $1`, params);

      if (patch.flightSchedule) {
        const fs = patch.flightSchedule;
        await this.pool.query(
          `UPDATE flight_bookings
              SET airline_code = COALESCE($2, airline_code),
                  airline_name = COALESCE($3, airline_name),
                  flight_number = COALESCE($4, flight_number),
                  departure_time = COALESCE($5::timestamptz, departure_time),
                  arrival_time = COALESCE($6::timestamptz, arrival_time),
                  duration_minutes = COALESCE($7, duration_minutes)
            WHERE booking_id = $1`,
          [
            bookingId,
            fs.airlineCode || null,
            fs.airlineName || null,
            fs.flightNumber || null,
            fs.departureTime || null,
            fs.arrivalTime || null,
            fs.durationMinutes || null,
          ]
        );
      }

      if (patch.status === 'REFUNDED' && existing.rows[0].payment_receipt_id) {
        await this.pool.query(
          "UPDATE payment_receipts SET status = 'REFUNDED', updated_at = CURRENT_TIMESTAMP WHERE id = $1",
          [existing.rows[0].payment_receipt_id]
        );
      }
      return this.findBookingById(bookingId);
    }

    const item = this.memoryBookings.get(bookingId);
    if (!item) return null;
    if (patch.status !== undefined) item.booking.status = patch.status;
    if (patch.postBookingStatus !== undefined) item.booking.post_booking_status = patch.postBookingStatus;
    if (patch.conditionsSnapshot !== undefined) item.booking.conditions_snapshot = patch.conditionsSnapshot;
    if (patch.availableActions !== undefined) item.booking.available_actions = patch.availableActions;
    if (patch.airlineInitiatedChanges !== undefined) {
      item.booking.airline_initiated_changes = patch.airlineInitiatedChanges;
    }
    if (patch.duffelOrderId !== undefined) item.booking.duffel_order_id = patch.duffelOrderId;
    if (patch.revisionCount !== undefined) item.booking.revision_count = Number(patch.revisionCount) || 0;
    if (patch.flightSchedule && item.flight) {
      const fs = patch.flightSchedule;
      if (fs.airlineCode) item.flight.airline_code = fs.airlineCode;
      if (fs.airlineName) item.flight.airline_name = fs.airlineName;
      if (fs.flightNumber) item.flight.flight_number = fs.flightNumber;
      if (fs.departureTime) item.flight.departure_time = fs.departureTime;
      if (fs.arrivalTime) item.flight.arrival_time = fs.arrivalTime;
      if (fs.durationMinutes) item.flight.duration_minutes = fs.durationMinutes;
    }
    item.booking.metadata = {
      ...(item.booking.metadata || {}),
      ...(patch.metadata || {}),
      ...(patch.postBookingStatus !== undefined ? { postBookingStatus: patch.postBookingStatus } : {}),
      ...(patch.conditionsSnapshot !== undefined ? { conditionsSnapshot: patch.conditionsSnapshot } : {}),
      ...(patch.availableActions !== undefined ? { availableActions: patch.availableActions } : {}),
      ...(patch.airlineInitiatedChanges !== undefined
        ? { airlineInitiatedChanges: patch.airlineInitiatedChanges }
        : {}),
      ...(patch.activeCancellationQuote !== undefined
        ? { activeCancellationQuote: patch.activeCancellationQuote }
        : {}),
      ...(patch.activeChangeRequest !== undefined
        ? { activeChangeRequest: patch.activeChangeRequest }
        : {}),
      ...(patch.sliceIds !== undefined ? { sliceIds: patch.sliceIds } : {}),
      ...(patch.revisionCount !== undefined ? { revisionCount: Number(patch.revisionCount) || 0 } : {}),
      ...(patch.flightSchedule?.departureTime ? { departureTime: patch.flightSchedule.departureTime } : {}),
      ...(patch.flightSchedule?.arrivalTime ? { arrivalTime: patch.flightSchedule.arrivalTime } : {}),
      ...(patch.flightSchedule?.flightNumber ? { flightNumber: patch.flightSchedule.flightNumber } : {}),
    };
    return this.findBookingById(bookingId);
  }

  async recordLedgerEntry(bookingId, entry = {}) {
    const normalized = {
      id: crypto.randomUUID(),
      bookingId,
      entryType: entry.entryType || 'MANUAL_ADJUSTMENT',
      providerAmount: Number(entry.providerAmount ?? 0),
      providerCurrency: String(entry.providerCurrency || 'USD').toUpperCase().slice(0, 3),
      customerAmount: Number(entry.customerAmount ?? 0),
      customerCurrency: String(entry.customerCurrency || 'VND').toUpperCase().slice(0, 3),
      fxRateApplied: Number(entry.fxRateApplied ?? 25000),
      serviceFee: Number(entry.serviceFee ?? 0),
      gatewayFee: Number(entry.gatewayFee ?? 0),
      settlementStatus: entry.settlementStatus || 'RECORDED',
      providerRef: entry.providerRef || null,
      notes: entry.notes || null,
      metadata: entry.metadata || {},
      createdAt: new Date().toISOString(),
    };

    if (this.pool && isValidUuid(bookingId)) {
      await this.ensureSchema();
      const res = await this.pool.query(
        `INSERT INTO booking_financial_ledger (
           id, booking_id, entry_type, provider_amount, provider_currency,
           customer_amount, customer_currency, fx_rate_applied, service_fee,
           gateway_fee, settlement_status, provider_ref, notes, metadata
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb)
         RETURNING *`,
        [
          normalized.id,
          bookingId,
          normalized.entryType,
          normalized.providerAmount,
          normalized.providerCurrency,
          normalized.customerAmount,
          normalized.customerCurrency,
          normalized.fxRateApplied,
          normalized.serviceFee,
          normalized.gatewayFee,
          normalized.settlementStatus,
          normalized.providerRef,
          normalized.notes,
          JSON.stringify(normalized.metadata),
        ]
      );
      const r = res.rows[0];
      return {
        id: r.id,
        bookingId: r.booking_id,
        entryType: r.entry_type,
        providerAmount: Number(r.provider_amount),
        providerCurrency: String(r.provider_currency).trim(),
        customerAmount: Number(r.customer_amount),
        customerCurrency: String(r.customer_currency).trim(),
        fxRateApplied: Number(r.fx_rate_applied),
        serviceFee: Number(r.service_fee),
        gatewayFee: Number(r.gateway_fee),
        settlementStatus: r.settlement_status,
        providerRef: r.provider_ref,
        notes: r.notes,
        metadata: r.metadata || {},
        createdAt: r.created_at,
      };
    }

    if (!this.memoryLedger.has(bookingId)) this.memoryLedger.set(bookingId, []);
    this.memoryLedger.get(bookingId).unshift(normalized);
    return normalized;
  }

  async listLedgerEntries(bookingId) {
    if (this.pool && isValidUuid(bookingId)) {
      await this.ensureSchema();
      const res = await this.pool.query(
        'SELECT * FROM booking_financial_ledger WHERE booking_id = $1 ORDER BY created_at DESC',
        [bookingId]
      );
      return res.rows.map((r) => ({
        id: r.id,
        bookingId: r.booking_id,
        entryType: r.entry_type,
        providerAmount: Number(r.provider_amount),
        providerCurrency: String(r.provider_currency).trim(),
        customerAmount: Number(r.customer_amount),
        customerCurrency: String(r.customer_currency).trim(),
        fxRateApplied: Number(r.fx_rate_applied),
        serviceFee: Number(r.service_fee),
        gatewayFee: Number(r.gateway_fee),
        settlementStatus: r.settlement_status,
        providerRef: r.provider_ref,
        notes: r.notes,
        metadata: r.metadata || {},
        createdAt: r.created_at,
      }));
    }
    return [...(this.memoryLedger.get(bookingId) || [])];
  }

  async recordPostEvent(bookingId, event = {}) {
    const normalized = {
      id: crypto.randomUUID(),
      bookingId,
      eventType: event.eventType || 'STATE_UPDATED',
      idempotencyKey: event.idempotencyKey || null,
      webhookEventId: event.webhookEventId || null,
      payload: event.payload || {},
      createdAt: new Date().toISOString(),
    };

    if (this.pool && isValidUuid(bookingId)) {
      await this.ensureSchema();
      const res = await this.pool.query(
        `INSERT INTO booking_post_events (
           id, booking_id, event_type, idempotency_key, webhook_event_id, payload_json
         ) VALUES ($1,$2,$3,$4,$5,$6::jsonb)
         ON CONFLICT DO NOTHING
         RETURNING *`,
        [
          normalized.id,
          bookingId,
          normalized.eventType,
          normalized.idempotencyKey,
          normalized.webhookEventId,
          JSON.stringify(normalized.payload),
        ]
      );
      const r = res.rows[0];
      if (!r && normalized.idempotencyKey) {
        return this.findPostEventByIdempotencyKey(normalized.idempotencyKey);
      }
      return {
        id: r.id,
        bookingId: r.booking_id,
        eventType: r.event_type,
        idempotencyKey: r.idempotency_key,
        webhookEventId: r.webhook_event_id,
        payload: r.payload_json || {},
        createdAt: r.created_at,
      };
    }

    if (normalized.idempotencyKey && this.memoryIdempotencyIndex.has(normalized.idempotencyKey)) {
      return this.memoryIdempotencyIndex.get(normalized.idempotencyKey);
    }
    if (normalized.webhookEventId && this.memoryWebhookIndex.has(normalized.webhookEventId)) {
      return this.memoryWebhookIndex.get(normalized.webhookEventId);
    }
    if (!this.memoryPostEvents.has(bookingId)) this.memoryPostEvents.set(bookingId, []);
    this.memoryPostEvents.get(bookingId).unshift(normalized);
    if (normalized.idempotencyKey) {
      this.memoryIdempotencyIndex.set(normalized.idempotencyKey, normalized);
    }
    if (normalized.webhookEventId) {
      this.memoryWebhookIndex.set(normalized.webhookEventId, normalized);
    }
    return normalized;
  }

  async findPostEventByWebhookEventId(webhookEventId) {
    const cleanId = String(webhookEventId || '').trim();
    if (!cleanId) return null;

    if (this.pool) {
      await this.ensureSchema();
      const res = await this.pool.query(
        'SELECT * FROM booking_post_events WHERE webhook_event_id = $1 LIMIT 1',
        [cleanId]
      );
      const r = res.rows[0];
      if (r) {
        return {
          id: r.id,
          bookingId: r.booking_id,
          eventType: r.event_type,
          idempotencyKey: r.idempotency_key,
          webhookEventId: r.webhook_event_id,
          payload: r.payload_json || {},
          createdAt: r.created_at,
        };
      }
    }

    return this.memoryWebhookIndex.get(cleanId) || null;
  }

  async findPostEventByIdempotencyKey(idempotencyKey) {
    const cleanKey = String(idempotencyKey || '').trim();
    if (!cleanKey) return null;

    if (this.pool) {
      await this.ensureSchema();
      const res = await this.pool.query(
        'SELECT * FROM booking_post_events WHERE idempotency_key = $1 LIMIT 1',
        [cleanKey]
      );
      const r = res.rows[0];
      if (r) {
        return {
          id: r.id,
          bookingId: r.booking_id,
          eventType: r.event_type,
          idempotencyKey: r.idempotency_key,
          webhookEventId: r.webhook_event_id,
          payload: r.payload_json || {},
          createdAt: r.created_at,
        };
      }
    }

    return this.memoryIdempotencyIndex.get(cleanKey) || null;
  }

  async listPostEvents(bookingId) {
    if (this.pool && isValidUuid(bookingId)) {
      await this.ensureSchema();
      const res = await this.pool.query(
        'SELECT * FROM booking_post_events WHERE booking_id = $1 ORDER BY created_at DESC',
        [bookingId]
      );
      return res.rows.map((r) => ({
        id: r.id,
        bookingId: r.booking_id,
        eventType: r.event_type,
        idempotencyKey: r.idempotency_key,
        webhookEventId: r.webhook_event_id,
        payload: r.payload_json || {},
        createdAt: r.created_at,
      }));
    }
    return [...(this.memoryPostEvents.get(bookingId) || [])];
  }
}

module.exports = new BookingRepository();
