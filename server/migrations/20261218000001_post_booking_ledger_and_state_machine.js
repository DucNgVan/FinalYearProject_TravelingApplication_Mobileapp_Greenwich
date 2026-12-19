/**
 * TD-159: Post-Booking Duffel State Machine, Internal Financial Ledger (NUMERIC 12,2),
 * and Audit / Idempotency / Webhook Event Log on PostgreSQL 16.
 */
exports.up = async function up(knex) {
  await knex.raw(`
    -- 1. Extend bookings with Duffel order ID, explicit post-booking State Machine,
    --    verbatim conditions snapshot (nullable), real-time available_actions, and airline changes.
    ALTER TABLE bookings
      ADD COLUMN IF NOT EXISTS duffel_order_id VARCHAR(64),
      ADD COLUMN IF NOT EXISTS post_booking_status VARCHAR(40) NOT NULL DEFAULT 'BOOKED',
      ADD COLUMN IF NOT EXISTS conditions_snapshot JSONB,
      ADD COLUMN IF NOT EXISTS available_actions JSONB NOT NULL DEFAULT '[]'::jsonb,
      ADD COLUMN IF NOT EXISTS airline_initiated_changes JSONB NOT NULL DEFAULT '[]'::jsonb,
      ADD COLUMN IF NOT EXISTS revision_count INT NOT NULL DEFAULT 0;

    ALTER TABLE bookings
      DROP CONSTRAINT IF EXISTS bookings_post_booking_status_check;
    ALTER TABLE bookings
      ADD CONSTRAINT bookings_post_booking_status_check
      CHECK (
        post_booking_status IN (
          'BOOKED',
          'CANCEL_QUOTED',
          'CHANGE_REQUESTED',
          'AIRLINE_CHANGE_PENDING',
          'PROCESSING_CONFIRM',
          'CHANGED',
          'CANCELLED_REFUND_PENDING',
          'REFUNDED',
          'VOUCHER_ISSUED',
          'MANUAL_REVIEW'
        )
      );

    CREATE INDEX IF NOT EXISTS idx_bookings_duffel_order_id ON bookings(duffel_order_id);
    CREATE INDEX IF NOT EXISTS idx_bookings_post_status ON bookings(post_booking_status);

    -- 2. Internal Financial Ledger separating provider cost, customer charge, FX rate, service fee & gateway fee
    CREATE TABLE IF NOT EXISTS booking_financial_ledger (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
      entry_type VARCHAR(40) NOT NULL CHECK (
        entry_type IN (
          'INITIAL_PURCHASE',
          'CANCEL_QUOTE',
          'REFUND_PENDING_PROVIDER',
          'REFUND_DISPATCHED',
          'VOUCHER_ISSUED',
          'CHANGE_DIFF_COLLECTED',
          'MANUAL_ADJUSTMENT'
        )
      ),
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

    CREATE INDEX IF NOT EXISTS idx_booking_ledger_booking_created
      ON booking_financial_ledger(booking_id, created_at DESC);

    -- 3. Post-Booking Audit, Idempotency & Webhook Deduplication Log
    CREATE TABLE IF NOT EXISTS booking_post_events (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
      event_type VARCHAR(60) NOT NULL,
      idempotency_key VARCHAR(128) UNIQUE,
      webhook_event_id VARCHAR(128) UNIQUE,
      payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_booking_post_events_booking_created
      ON booking_post_events(booking_id, created_at DESC);
  `);
};

exports.down = async function down(knex) {
  await knex.raw(`
    DROP TABLE IF EXISTS booking_post_events;
    DROP TABLE IF EXISTS booking_financial_ledger;
    ALTER TABLE bookings
      DROP CONSTRAINT IF EXISTS bookings_post_booking_status_check,
      DROP COLUMN IF EXISTS duffel_order_id,
      DROP COLUMN IF EXISTS post_booking_status,
      DROP COLUMN IF EXISTS conditions_snapshot,
      DROP COLUMN IF EXISTS available_actions,
      DROP COLUMN IF EXISTS airline_initiated_changes,
      DROP COLUMN IF EXISTS revision_count;
  `);
};
