exports.up = async function up(knex) {
  await knex.raw(`
    CREATE TABLE IF NOT EXISTS user_payment_cards (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      payment_token VARCHAR(120) NOT NULL UNIQUE,
      card_fingerprint VARCHAR(64) NOT NULL,
      brand VARCHAR(24) NOT NULL,
      last4 CHAR(4) NOT NULL,
      exp_month SMALLINT NOT NULL CHECK (exp_month BETWEEN 1 AND 12),
      exp_year SMALLINT NOT NULL CHECK (exp_year >= 2024),
      holder_name VARCHAR(120) NOT NULL,
      provider VARCHAR(30) NOT NULL DEFAULT 'TOKENIZED_VAULT',
      is_default BOOLEAN NOT NULL DEFAULT false,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT uq_user_payment_card_fingerprint UNIQUE (user_id, card_fingerprint)
    );
    CREATE INDEX IF NOT EXISTS idx_user_payment_cards_user ON user_payment_cards(user_id);

    CREATE TABLE IF NOT EXISTS payment_receipts (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID REFERENCES users(id) ON DELETE SET NULL,
      transaction_reference VARCHAR(100) NOT NULL UNIQUE,
      booking_type VARCHAR(30) NOT NULL DEFAULT 'FLIGHT',
      payment_method VARCHAR(30) NOT NULL,
      provider_mode VARCHAR(20) NOT NULL DEFAULT 'SANDBOX',
      gateway_transaction_id VARCHAR(120),
      amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
      currency CHAR(3) NOT NULL DEFAULT 'VND',
      card_last4 CHAR(4),
      description VARCHAR(255),
      status VARCHAR(30) NOT NULL DEFAULT 'REQUIRES_CONFIRMATION',
      gateway_response JSONB,
      paid_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_payment_receipts_user ON payment_receipts(user_id);
  `);
};

exports.down = async function down(knex) {
  await knex.raw(`
    DROP TABLE IF EXISTS payment_receipts;
    DROP TABLE IF EXISTS user_payment_cards;
  `);
};
