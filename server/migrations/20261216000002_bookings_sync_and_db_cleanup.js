/**
 * TD-157: Normalize existing 3NF booking tables for real cross-platform Web & Mobile persistence,
 * link payment_receipts <-> bookings, and drop 13 zero-row / zero-reference redundant tables
 * (eliminating payment_transactions <-> payment_receipts and trip_members <-> MongoDB overlap).
 */
exports.up = async function up(knex) {
  await knex.raw(`
    -- 1. Normalize existing 3NF bookings tables for cross-platform Flight & Hotel sync
    ALTER TABLE bookings
      ALTER COLUMN primary_contact_phone DROP NOT NULL;

    ALTER TABLE bookings
      ADD COLUMN IF NOT EXISTS payment_receipt_id UUID REFERENCES payment_receipts(id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS card_last4 CHAR(4),
      ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

    ALTER TABLE flight_bookings
      DROP CONSTRAINT IF EXISTS flight_bookings_cabin_class_check;
    ALTER TABLE flight_bookings
      ADD CONSTRAINT flight_bookings_cabin_class_check
      CHECK (cabin_class IN ('ECONOMY', 'PREMIUM_ECONOMY', 'BUSINESS', 'FIRST'));

    ALTER TABLE hotel_bookings
      ALTER COLUMN hotel_address DROP NOT NULL,
      ALTER COLUMN latitude DROP NOT NULL,
      ALTER COLUMN longitude DROP NOT NULL;

    ALTER TABLE booking_passengers
      ALTER COLUMN date_of_birth DROP NOT NULL,
      DROP CONSTRAINT IF EXISTS booking_passengers_traveler_profile_id_fkey,
      DROP COLUMN IF EXISTS traveler_profile_id;

    ALTER TABLE payment_receipts
      ADD COLUMN IF NOT EXISTS booking_id UUID REFERENCES bookings(id) ON DELETE SET NULL;

    CREATE INDEX IF NOT EXISTS idx_bookings_user_created ON bookings(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_payment_receipts_booking ON payment_receipts(booking_id);

    -- 2. Drop 13 verified zero-row, zero-reference overlapping/unused tables
    DROP TABLE IF EXISTS payment_transactions;
    DROP TABLE IF EXISTS trip_members;
    DROP TABLE IF EXISTS quiz_attempts;
    DROP TABLE IF EXISTS quiz_questions;
    DROP TABLE IF EXISTS quizzes;
    DROP TABLE IF EXISTS affiliate_outbound_clicks;
    DROP TABLE IF EXISTS saved_offers;
    DROP TABLE IF EXISTS traveler_profiles;
    DROP TABLE IF EXISTS user_oauth_accounts;
    DROP TABLE IF EXISTS user_preferences;
    DROP TABLE IF EXISTS auth_audit_logs;
    DROP TABLE IF EXISTS role_permissions;
    DROP TABLE IF EXISTS permissions;
  `);
};

exports.down = async function down(knex) {
  await knex.raw(`
    ALTER TABLE payment_receipts DROP COLUMN IF EXISTS booking_id;
    ALTER TABLE bookings
      DROP COLUMN IF EXISTS payment_receipt_id,
      DROP COLUMN IF EXISTS card_last4,
      DROP COLUMN IF EXISTS metadata;
  `);
};
