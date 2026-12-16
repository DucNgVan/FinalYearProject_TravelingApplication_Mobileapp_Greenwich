const crypto = require('crypto');

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const memoryCards = new Map(); // userId -> Card[]
const memoryReceipts = new Map(); // transactionReference -> Receipt

function isUuid(val) {
  return typeof val === 'string' && UUID_REGEX.test(val.trim());
}

function logPgWarn(op, err) {
  if (process.env.NODE_ENV !== 'test') {
    console.warn(`[PaymentRepository] PG ${op} failed, falling back to memory:`, err.message);
  }
}

function formatCardDto(row) {
  const expMonth = Number(row.exp_month ?? row.expMonth ?? 12);
  const expYear = Number(row.exp_year ?? row.expYear ?? 2029);
  const expiryDate = `${String(expMonth).padStart(2, '0')}/${String(expYear).slice(-2)}`;
  const last4 = String(row.last4 || '').trim();
  const brand = String(row.brand || 'VISA').toUpperCase();
  return {
    id: row.id,
    paymentToken: row.payment_token || row.paymentToken,
    brand,
    last4,
    cardNumber: `•••• •••• •••• ${last4}`,
    holderName: row.holder_name || row.holderName,
    cardHolder: row.holder_name || row.holderName,
    expMonth,
    expYear,
    expiryDate,
    expiry: expiryDate,
    provider: row.provider || 'TOKENIZED_VAULT',
    isDefault: Boolean(row.is_default ?? row.isDefault),
    createdAt: row.created_at || row.createdAt || new Date().toISOString(),
  };
}

function formatReceiptDto(row) {
  return {
    id: row.id,
    userId: row.user_id || row.userId || null,
    transactionReference: row.transaction_reference || row.transactionReference,
    bookingType: row.booking_type || row.bookingType || 'FLIGHT',
    paymentMethod: row.payment_method || row.paymentMethod,
    providerMode: row.provider_mode || row.providerMode || 'SANDBOX',
    gatewayTransactionId: row.gateway_transaction_id || row.gatewayTransactionId || null,
    amount: Number(row.amount || 0),
    currency: String(row.currency || 'VND').trim(),
    cardLast4: row.card_last4 ? String(row.card_last4).trim() : row.cardLast4 || null,
    description: row.description || null,
    status: row.status,
    gatewayResponse: row.gateway_response || row.gatewayResponse || null,
    paidAt: row.paid_at || row.paidAt || null,
    createdAt: row.created_at || row.createdAt || new Date().toISOString(),
  };
}

class PaymentRepository {
  constructor(pgPool = null) {
    this.pool = pgPool;
    this.schemaEnsured = false;
  }

  setPool(pgPool) {
    this.pool = pgPool || null;
    this.schemaEnsured = false;
  }

  hasRealPool() {
    return Boolean(this.pool && !this.pool.isEmbeddedFallback);
  }

  async ensureSchema() {
    if (!this.hasRealPool() || this.schemaEnsured) return;
    try {
      await this.pool.query(`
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
      this.schemaEnsured = true;
    } catch (err) {
      logPgWarn('ensureSchema', err);
    }
  }

  async listCardsByUser(userId) {
    if (this.hasRealPool() && isUuid(userId)) {
      await this.ensureSchema();
      try {
        const res = await this.pool.query(
          `SELECT * FROM user_payment_cards
           WHERE user_id = $1
           ORDER BY is_default DESC, created_at ASC`,
          [userId]
        );
        return res.rows.map(formatCardDto);
      } catch (err) {
        logPgWarn('listCardsByUser', err);
      }
    }
    const list = memoryCards.get(userId) || [];
    return [...list]
      .sort((a, b) => Number(Boolean(b.isDefault)) - Number(Boolean(a.isDefault)))
      .map(formatCardDto);
  }

  async findCardByFingerprint(userId, fingerprint) {
    if (this.hasRealPool() && isUuid(userId)) {
      await this.ensureSchema();
      try {
        const res = await this.pool.query(
          `SELECT * FROM user_payment_cards WHERE user_id = $1 AND card_fingerprint = $2 LIMIT 1`,
          [userId, fingerprint]
        );
        return res.rows[0] ? formatCardDto(res.rows[0]) : null;
      } catch (err) {
        logPgWarn('findCardByFingerprint', err);
      }
    }
    const list = memoryCards.get(userId) || [];
    const match = list.find((c) => c.cardFingerprint === fingerprint);
    return match ? formatCardDto(match) : null;
  }

  async createCard({
    userId,
    paymentToken,
    cardFingerprint,
    brand,
    last4,
    expMonth,
    expYear,
    holderName,
    provider = 'TOKENIZED_VAULT',
    isDefault = false,
  }) {
    if (this.hasRealPool() && isUuid(userId)) {
      await this.ensureSchema();
      const client = await this.pool.connect();
      try {
        await client.query('BEGIN');
        const countRes = await client.query(
          `SELECT COUNT(*)::int AS cnt FROM user_payment_cards WHERE user_id = $1`,
          [userId]
        );
        const shouldBeDefault = Boolean(isDefault) || Number(countRes.rows[0]?.cnt || 0) === 0;
        if (shouldBeDefault) {
          await client.query(
            `UPDATE user_payment_cards SET is_default = false, updated_at = NOW() WHERE user_id = $1`,
            [userId]
          );
        }
        const insertRes = await client.query(
          `INSERT INTO user_payment_cards
            (user_id, payment_token, card_fingerprint, brand, last4, exp_month, exp_year, holder_name, provider, is_default)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
           RETURNING *`,
          [
            userId,
            paymentToken,
            cardFingerprint,
            brand,
            last4,
            expMonth,
            expYear,
            holderName,
            provider,
            shouldBeDefault,
          ]
        );
        await client.query('COMMIT');
        return formatCardDto(insertRes.rows[0]);
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        if (err.code === '23505') {
          const dupErr = new Error('This card is already saved to your account');
          dupErr.code = 'CARD_ALREADY_EXISTS';
          dupErr.statusCode = 409;
          throw dupErr;
        }
        logPgWarn('createCard', err);
      } finally {
        client.release();
      }
    }

    const list = memoryCards.get(userId) || [];
    const shouldBeDefault = Boolean(isDefault) || list.length === 0;
    const nextList = shouldBeDefault
      ? list.map((c) => ({ ...c, isDefault: false, is_default: false }))
      : [...list];

    const record = {
      id: crypto.randomUUID(),
      userId,
      paymentToken,
      cardFingerprint,
      brand,
      last4,
      expMonth,
      expYear,
      holderName,
      provider,
      isDefault: shouldBeDefault,
      createdAt: new Date().toISOString(),
    };
    nextList.push(record);
    memoryCards.set(userId, nextList);
    return formatCardDto(record);
  }

  async setDefaultCard(userId, cardId) {
    if (this.hasRealPool() && isUuid(userId) && isUuid(cardId)) {
      await this.ensureSchema();
      const client = await this.pool.connect();
      try {
        await client.query('BEGIN');
        const check = await client.query(
          `SELECT id FROM user_payment_cards WHERE id = $1 AND user_id = $2`,
          [cardId, userId]
        );
        if (!check.rows[0]) {
          await client.query('ROLLBACK');
          return null;
        }
        await client.query(
          `UPDATE user_payment_cards SET is_default = false, updated_at = NOW() WHERE user_id = $1`,
          [userId]
        );
        const upd = await client.query(
          `UPDATE user_payment_cards SET is_default = true, updated_at = NOW() WHERE id = $1 AND user_id = $2 RETURNING *`,
          [cardId, userId]
        );
        await client.query('COMMIT');
        return upd.rows[0] ? formatCardDto(upd.rows[0]) : null;
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        logPgWarn('setDefaultCard', err);
      } finally {
        client.release();
      }
    }

    const list = memoryCards.get(userId) || [];
    const target = list.find((c) => c.id === cardId);
    if (!target) return null;
    const next = list.map((c) => ({ ...c, isDefault: c.id === cardId }));
    memoryCards.set(userId, next);
    return formatCardDto(next.find((c) => c.id === cardId));
  }

  async deleteCard(userId, cardId) {
    if (this.hasRealPool() && isUuid(userId) && isUuid(cardId)) {
      await this.ensureSchema();
      const client = await this.pool.connect();
      try {
        await client.query('BEGIN');
        const del = await client.query(
          `DELETE FROM user_payment_cards WHERE id = $1 AND user_id = $2 RETURNING *`,
          [cardId, userId]
        );
        if (!del.rows[0]) {
          await client.query('ROLLBACK');
          return false;
        }
        if (del.rows[0].is_default) {
          await client.query(
            `UPDATE user_payment_cards
             SET is_default = true, updated_at = NOW()
             WHERE id = (
               SELECT id FROM user_payment_cards
               WHERE user_id = $1
               ORDER BY created_at ASC
               LIMIT 1
             )`,
            [userId]
          );
        }
        await client.query('COMMIT');
        return true;
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        logPgWarn('deleteCard', err);
      } finally {
        client.release();
      }
    }

    const list = memoryCards.get(userId) || [];
    const existed = list.some((c) => c.id === cardId);
    if (!existed) return false;
    const remaining = list.filter((c) => c.id !== cardId);
    if (remaining.length > 0 && !remaining.some((c) => c.isDefault)) {
      remaining[0] = { ...remaining[0], isDefault: true };
    }
    memoryCards.set(userId, remaining);
    return true;
  }

  async saveReceipt(intent) {
    if (this.hasRealPool()) {
      await this.ensureSchema();
      try {
        const dbUserId = isUuid(intent.userId) ? intent.userId : null;
        const res = await this.pool.query(
          `INSERT INTO payment_receipts
            (user_id, transaction_reference, booking_type, payment_method, provider_mode, gateway_transaction_id, amount, currency, card_last4, description, status, gateway_response, paid_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
           ON CONFLICT (transaction_reference) DO UPDATE SET
            status = EXCLUDED.status,
            gateway_transaction_id = COALESCE(EXCLUDED.gateway_transaction_id, payment_receipts.gateway_transaction_id),
            gateway_response = COALESCE(EXCLUDED.gateway_response, payment_receipts.gateway_response),
            paid_at = COALESCE(EXCLUDED.paid_at, payment_receipts.paid_at),
            updated_at = NOW()
           RETURNING *`,
          [
            dbUserId,
            intent.transactionReference,
            intent.bookingType || 'FLIGHT',
            intent.paymentMethod,
            intent.providerMode || 'SANDBOX',
            intent.gatewayTransactionId || null,
            intent.amount,
            intent.currency || 'VND',
            intent.cardLast4 || null,
            intent.description ? String(intent.description).slice(0, 255) : null,
            intent.status || 'REQUIRES_CONFIRMATION',
            intent.gatewayResponse ? JSON.stringify(intent.gatewayResponse) : null,
            intent.paidAt || null,
          ]
        );
        if (res.rows[0]) {
          const dto = formatReceiptDto(res.rows[0]);
          memoryReceipts.set(intent.transactionReference, { ...intent, ...dto });
          return dto;
        }
      } catch (err) {
        logPgWarn('saveReceipt', err);
      }
    }

    const stored = {
      ...intent,
      id: intent.id || crypto.randomUUID(),
      createdAt: intent.createdAt || new Date().toISOString(),
    };
    memoryReceipts.set(intent.transactionReference, stored);
    return formatReceiptDto(stored);
  }

  async findReceiptByRef(transactionReference) {
    if (!transactionReference) return null;
    if (this.hasRealPool()) {
      await this.ensureSchema();
      try {
        const res = await this.pool.query(
          `SELECT * FROM payment_receipts WHERE transaction_reference = $1 LIMIT 1`,
          [transactionReference]
        );
        if (res.rows[0]) return formatReceiptDto(res.rows[0]);
      } catch (err) {
        logPgWarn('findReceiptByRef', err);
      }
    }
    const found = memoryReceipts.get(transactionReference);
    return found ? formatReceiptDto(found) : null;
  }

  async updateReceiptStatus(transactionReference, { status, gatewayTransactionId = null, gatewayResponse = null, paidAt = null }) {
    if (this.hasRealPool()) {
      await this.ensureSchema();
      try {
        const res = await this.pool.query(
          `UPDATE payment_receipts
           SET status = $2,
               gateway_transaction_id = COALESCE($3, gateway_transaction_id),
               gateway_response = COALESCE($4, gateway_response),
               paid_at = COALESCE($5, paid_at),
               updated_at = NOW()
           WHERE transaction_reference = $1
           RETURNING *`,
          [
            transactionReference,
            status,
            gatewayTransactionId,
            gatewayResponse ? JSON.stringify(gatewayResponse) : null,
            paidAt,
          ]
        );
        if (res.rows[0]) {
          const dto = formatReceiptDto(res.rows[0]);
          const prev = memoryReceipts.get(transactionReference) || {};
          memoryReceipts.set(transactionReference, { ...prev, ...dto });
          return dto;
        }
      } catch (err) {
        logPgWarn('updateReceiptStatus', err);
      }
    }

    const prev = memoryReceipts.get(transactionReference);
    if (!prev) return null;
    const next = {
      ...prev,
      status,
      gatewayTransactionId: gatewayTransactionId || prev.gatewayTransactionId,
      gatewayResponse: gatewayResponse || prev.gatewayResponse,
      paidAt: paidAt || prev.paidAt,
    };
    memoryReceipts.set(transactionReference, next);
    return formatReceiptDto(next);
  }

  async listReceiptsByUser(userId) {
    if (this.hasRealPool() && isUuid(userId)) {
      await this.ensureSchema();
      try {
        const res = await this.pool.query(
          `SELECT * FROM payment_receipts
           WHERE user_id = $1
           ORDER BY created_at DESC
           LIMIT 50`,
          [userId]
        );
        return res.rows.map(formatReceiptDto);
      } catch (err) {
        logPgWarn('listReceiptsByUser', err);
      }
    }
    return Array.from(memoryReceipts.values())
      .filter((r) => r.userId === userId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map(formatReceiptDto);
  }
}

module.exports = new PaymentRepository();
