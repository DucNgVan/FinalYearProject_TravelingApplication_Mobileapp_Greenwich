const crypto = require('crypto');
const bcrypt = require('bcrypt');
const { normalizePhoneE164, getPhoneLookupCandidates } = require('../utils/phone.util');

// In-memory store for unit/integration tests without active database container
const memoryUsers = new Map();
const memoryRefreshTokens = new Map();
const memoryResetTokens = new Map();

// Pre-seed test user for integration login tests
const seedPasswordHash = bcrypt.hashSync('CorrectPassword2026!', 10);
memoryUsers.set('traveler@nomadix.vn', {
  id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
  email: 'traveler@nomadix.vn',
  password_hash: seedPasswordHash,
  full_name: 'Sample Traveler',
  phone_number: '+84900000001',
  role: 'traveler',
  xp: 0,
  level: 1,
  status: 'active',
  created_at: new Date(),
  updated_at: new Date(),
});

// Pre-seed Demo User requested by Navigator: abc@gmail.com / 123
const demoPasswordHash = bcrypt.hashSync('123', 10);
memoryUsers.set('abc@gmail.com', {
  id: 'b1ffcd88-9c0b-4ef8-bb6d-6bb9bd380b22',
  email: 'abc@gmail.com',
  password_hash: demoPasswordHash,
  full_name: 'Nguyễn Văn Đức',
  phone_number: '+84900000002',
  role: 'traveler',
  xp: 1450,
  level: 5,
  status: 'active',
  created_at: new Date(),
  updated_at: new Date(),
});

function logPgWarn(op, err) {
  if (process.env.NODE_ENV !== 'test') {
    console.warn(`[UserRepository] PG ${op} failed, falling back to memory:`, err.message);
  }
}

class UserRepository {
  constructor(pgPool = null) {
    this.pool = pgPool;
  }

  setPool(pgPool) {
    this.pool = pgPool || null;
  }

  hasRealPool() {
    return Boolean(this.pool && !this.pool.isEmbeddedFallback);
  }

  async findByEmail(email) {
    const normalizedEmail = email.toLowerCase().trim();
    if (this.hasRealPool()) {
      try {
        const res = await this.pool.query(
          'SELECT u.*, r.name as role FROM users u JOIN roles r ON u.role_id = r.id WHERE LOWER(u.email) = $1 AND u.deleted_at IS NULL',
          [normalizedEmail]
        );
        if (res.rows[0]) {
          return res.rows[0];
        }
      } catch (err) {
        logPgWarn('findByEmail', err);
      }
    }
    return memoryUsers.get(normalizedEmail) || null;
  }

  async findByPhoneNumber(phoneNumber) {
    const candidates = getPhoneLookupCandidates(phoneNumber);
    if (candidates.length === 0) return null;

    if (this.hasRealPool()) {
      try {
        const res = await this.pool.query(
          "SELECT u.*, r.name as role FROM users u JOIN roles r ON u.role_id = r.id WHERE REGEXP_REPLACE(COALESCE(u.phone_number, ''), '[^0-9+]', '', 'g') = ANY($1::text[]) AND u.deleted_at IS NULL LIMIT 1",
          [candidates]
        );
        if (res.rows[0]) return res.rows[0];
      } catch (err) {
        logPgWarn('findByPhoneNumber', err);
      }
    }

    for (const user of memoryUsers.values()) {
      if (!user.phone_number) continue;
      const userCandidates = getPhoneLookupCandidates(user.phone_number);
      if (candidates.some((c) => userCandidates.includes(c))) {
        return user;
      }
    }
    return null;
  }

  async create({
    email,
    passwordHash,
    fullName,
    phoneNumber = null,
    dateOfBirth = null,
    isEmailVerified = false,
    avatarUrl = null,
    role = 'traveler',
  }) {
    const normalizedEmail = email.toLowerCase().trim();
    const cleanedPhone = phoneNumber ? String(phoneNumber).trim() : null;
    const upperRole = String(role || 'traveler').trim().toUpperCase();
    const resolvedRole = upperRole === 'ADMIN' ? 'ADMIN' : upperRole === 'MODERATOR' ? 'MODERATOR' : 'traveler';
    const roleId = resolvedRole === 'ADMIN' ? 1 : resolvedRole === 'MODERATOR' ? 3 : 2;
    const id = crypto.randomUUID();
    const newUser = {
      id,
      email: normalizedEmail,
      password_hash: passwordHash,
      full_name: fullName,
      phone_number: cleanedPhone,
      date_of_birth: dateOfBirth,
      avatar_url: avatarUrl,
      is_email_verified: isEmailVerified,
      role: resolvedRole,
      xp: 0,
      level: 1,
      status: 'active',
      created_at: new Date(),
      updated_at: new Date(),
    };

    if (this.hasRealPool()) {
      try {
        const res = await this.pool.query(
          `INSERT INTO users (id, email, password_hash, full_name, phone_number, date_of_birth, is_email_verified, role_id, avatar_url)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
           RETURNING id, email, full_name, phone_number, date_of_birth, avatar_url, is_email_verified, role_id, xp, level, status, created_at`,
          [id, normalizedEmail, passwordHash, fullName, cleanedPhone, dateOfBirth, isEmailVerified, roleId, avatarUrl]
        );
        return { ...res.rows[0], role: resolvedRole };
      } catch (err) {
        // Retry without date_of_birth if column migration hasn't run yet
        try {
          const res = await this.pool.query(
            `INSERT INTO users (id, email, password_hash, full_name, phone_number, is_email_verified, role_id, avatar_url)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
             RETURNING id, email, full_name, phone_number, avatar_url, is_email_verified, role_id, xp, level, status, created_at`,
            [id, normalizedEmail, passwordHash, fullName, cleanedPhone, isEmailVerified, roleId, avatarUrl]
          );
          return { ...res.rows[0], role: resolvedRole, date_of_birth: dateOfBirth };
        } catch (err2) {
          logPgWarn('create', err2);
        }
      }
    }

    memoryUsers.set(normalizedEmail, newUser);
    return newUser;
  }

  async updateGoogleProfile(userId, { avatarUrl = null, fullName = null, isEmailVerified = undefined }) {
    if (this.hasRealPool()) {
      try {
        const updates = [];
        const values = [userId];
        let idx = 2;

        if (fullName) {
          updates.push(`full_name = $${idx++}`);
          values.push(fullName);
        }
        if (avatarUrl) {
          updates.push(`avatar_url = $${idx++}`);
          values.push(avatarUrl);
        }
        if (isEmailVerified !== undefined) {
          updates.push(`is_email_verified = $${idx++}`);
          values.push(Boolean(isEmailVerified));
        }

        if (updates.length > 0) {
          const res = await this.pool.query(
            `UPDATE users u
             SET ${updates.join(', ')}, updated_at = NOW()
             FROM roles r
             WHERE u.id = $1 AND u.role_id = r.id
             RETURNING u.*, r.name AS role`,
            values
          );
          if (res.rows[0]) return res.rows[0];
        }
      } catch (err) {
        logPgWarn('updateGoogleProfile', err);
      }
    }

    for (const [key, user] of memoryUsers.entries()) {
      if (user.id === userId) {
        if (fullName) user.full_name = fullName;
        if (avatarUrl) user.avatar_url = avatarUrl;
        if (isEmailVerified !== undefined) user.is_email_verified = Boolean(isEmailVerified);
        user.updated_at = new Date();
        memoryUsers.set(key, user);
        return user;
      }
    }
    return null;
  }

  async findById(userId) {
    if (this.hasRealPool()) {
      try {
        const res = await this.pool.query(
          'SELECT u.*, r.name as role FROM users u JOIN roles r ON u.role_id = r.id WHERE u.id = $1 AND u.deleted_at IS NULL',
          [userId]
        );
        if (res.rows[0]) {
          return res.rows[0];
        }
      } catch (err) {
        logPgWarn('findById', err);
      }
    }
    for (const user of memoryUsers.values()) {
      if (user.id === userId) return user;
    }
    return null;
  }

  async updateProfile(userId, { fullName, phoneNumber, dateOfBirth, avatarUrl }) {
    const cleanedPhone =
      phoneNumber !== undefined ? (phoneNumber ? String(phoneNumber).trim() : null) : undefined;
    const cleanedAvatar =
      avatarUrl !== undefined ? (avatarUrl ? String(avatarUrl).trim() : null) : undefined;

    if (this.hasRealPool()) {
      try {
        const updates = [];
        const values = [userId];
        let idx = 2;

        if (fullName !== undefined) {
          updates.push(`full_name = $${idx++}`);
          values.push(fullName);
        }
        if (cleanedPhone !== undefined) {
          updates.push(`phone_number = $${idx++}`);
          values.push(cleanedPhone);
        }
        if (dateOfBirth !== undefined) {
          updates.push(`date_of_birth = $${idx++}`);
          values.push(dateOfBirth);
        }
        if (cleanedAvatar !== undefined) {
          updates.push(`avatar_url = $${idx++}`);
          values.push(cleanedAvatar);
        }

        if (updates.length > 0) {
          const res = await this.pool.query(
            `UPDATE users u
             SET ${updates.join(', ')}, updated_at = NOW()
             FROM roles r
             WHERE u.id = $1 AND u.role_id = r.id
             RETURNING u.*, r.name AS role`,
            values
          );
          if (res.rows[0]) {
            return {
              ...res.rows[0],
              role: res.rows[0].role || 'traveler',
              date_of_birth: dateOfBirth !== undefined ? dateOfBirth : res.rows[0].date_of_birth,
              avatar_url: cleanedAvatar !== undefined ? cleanedAvatar : res.rows[0].avatar_url,
            };
          }
        }
      } catch (err) {
        logPgWarn('updateProfile', err);
      }
    }

    for (const [key, user] of memoryUsers.entries()) {
      if (user.id === userId) {
        if (fullName !== undefined) user.full_name = fullName;
        if (cleanedPhone !== undefined) user.phone_number = cleanedPhone;
        if (dateOfBirth !== undefined) user.date_of_birth = dateOfBirth;
        if (cleanedAvatar !== undefined) user.avatar_url = cleanedAvatar;
        user.updated_at = new Date();
        memoryUsers.set(key, user);
        return user;
      }
    }
    return null;
  }

  async updatePassword(userId, passwordHash) {
    if (this.hasRealPool()) {
      try {
        const res = await this.pool.query(
          'UPDATE users SET password_hash = $2, updated_at = NOW() WHERE id = $1 AND deleted_at IS NULL RETURNING id, email',
          [userId, passwordHash]
        );
        if (res.rows[0]) return res.rows[0];
      } catch (err) {
        logPgWarn('updatePassword', err);
      }
    }

    for (const [key, user] of memoryUsers.entries()) {
      if (user.id === userId) {
        user.password_hash = passwordHash;
        user.updated_at = new Date();
        memoryUsers.set(key, user);
        return { id: user.id, email: user.email };
      }
    }
    return null;
  }

  async savePasswordResetToken({ userId, tokenHash, expiresAt }) {
    const id = crypto.randomUUID();
    const record = {
      id,
      user_id: userId,
      token_hash: tokenHash,
      is_consumed: false,
      expires_at: expiresAt,
      consumed_at: null,
    };

    if (this.hasRealPool()) {
      try {
        await this.pool.query(
          `INSERT INTO password_reset_tokens (id, user_id, token_hash, is_consumed, expires_at)
           VALUES ($1, $2, $3, false, $4)`,
          [id, userId, tokenHash, expiresAt]
        );
        return record;
      } catch (err) {
        logPgWarn('savePasswordResetToken', err);
      }
    }

    memoryResetTokens.set(tokenHash, record);
    return record;
  }

  async consumePasswordResetToken(tokenHash) {
    if (this.hasRealPool()) {
      try {
        const res = await this.pool.query(
          `UPDATE password_reset_tokens
           SET is_consumed = true, consumed_at = NOW()
           WHERE token_hash = $1 AND is_consumed = false AND expires_at > NOW()
           RETURNING *`,
          [tokenHash]
        );
        if (res.rows[0]) return res.rows[0];
        return null;
      } catch (err) {
        logPgWarn('consumePasswordResetToken', err);
      }
    }

    const record = memoryResetTokens.get(tokenHash);
    if (!record || record.is_consumed) return null;
    if (new Date(record.expires_at).getTime() <= Date.now()) return null;
    record.is_consumed = true;
    record.consumed_at = new Date();
    memoryResetTokens.set(tokenHash, record);
    return record;
  }

  async saveRefreshToken({ userId, tokenHash, expiresAt }) {
    const id = crypto.randomUUID();
    const record = { id, user_id: userId, token_hash: tokenHash, expires_at: expiresAt, is_revoked: false };

    if (this.hasRealPool()) {
      try {
        await this.pool.query(
          'INSERT INTO user_refresh_tokens (id, user_id, token_hash, expires_at) VALUES ($1, $2, $3, $4)',
          [id, userId, tokenHash, expiresAt]
        );
        return record;
      } catch (err) {
        logPgWarn('saveRefreshToken', err);
      }
    }

    memoryRefreshTokens.set(tokenHash, record);
    return record;
  }

  async findValidRefreshToken(tokenHash) {
    if (this.hasRealPool()) {
      try {
        const res = await this.pool.query(
          `SELECT * FROM user_refresh_tokens
           WHERE token_hash = $1 AND is_revoked = false AND expires_at > NOW()
           LIMIT 1`,
          [tokenHash]
        );
        if (res.rows[0]) return res.rows[0];
        return null;
      } catch (err) {
        logPgWarn('findValidRefreshToken', err);
      }
    }

    const rec = memoryRefreshTokens.get(tokenHash);
    if (!rec || rec.is_revoked) return null;
    if (new Date(rec.expires_at).getTime() <= Date.now()) return null;
    return rec;
  }

  async revokeRefreshTokenByHash(tokenHash) {
    if (this.hasRealPool()) {
      try {
        await this.pool.query(
          `UPDATE user_refresh_tokens
           SET is_revoked = true, revoked_at = NOW()
           WHERE token_hash = $1 AND is_revoked = false`,
          [tokenHash]
        );
        return true;
      } catch (err) {
        logPgWarn('revokeRefreshTokenByHash', err);
      }
    }

    const rec = memoryRefreshTokens.get(tokenHash);
    if (rec) {
      rec.is_revoked = true;
      rec.revoked_at = new Date();
      memoryRefreshTokens.set(tokenHash, rec);
    }
    return true;
  }

  async revokeAllRefreshTokens(userId) {
    if (this.hasRealPool()) {
      try {
        await this.pool.query(
          'UPDATE user_refresh_tokens SET is_revoked = true, revoked_at = NOW() WHERE user_id = $1 AND is_revoked = false',
          [userId]
        );
        return true;
      } catch (err) {
        logPgWarn('revokeAllRefreshTokens', err);
      }
    }

    for (const [k, rec] of memoryRefreshTokens.entries()) {
      if (rec.user_id === userId) {
        rec.is_revoked = true;
        rec.revoked_at = new Date();
        memoryRefreshTokens.set(k, rec);
      }
    }
    return true;
  }

  async listRegisteredUsers({ excludeUserId = null, excludeEmail = null, search = '' } = {}) {
    const term = String(search || '').trim().toLowerCase();
    const normExcludeEmail = excludeEmail ? String(excludeEmail).trim().toLowerCase() : null;

    const filterAndMap = (rows) =>
      rows
        .filter((u) => !excludeUserId || u.id !== excludeUserId)
        .filter(
          (u) => !normExcludeEmail || String(u.email || '').trim().toLowerCase() !== normExcludeEmail
        )
        .filter(
          (u) =>
            !term ||
            String(u.full_name || '').toLowerCase().includes(term) ||
            String(u.email || '').toLowerCase().includes(term)
        )
        .map((u) => ({
          id: u.id,
          email: u.email,
          fullName: u.full_name || u.email.split('@')[0],
          phoneNumber: u.phone_number || null,
          avatarUrl: u.avatar_url || null,
          xp: u.xp || 0,
          level: u.level || 1,
        }));

    if (this.hasRealPool()) {
      try {
        const res = await this.pool.query(
          'SELECT id, email, full_name, phone_number, avatar_url, xp, level FROM users WHERE deleted_at IS NULL ORDER BY created_at DESC LIMIT 50'
        );
        if (res.rows && res.rows.length > 0) {
          return filterAndMap(res.rows);
        }
      } catch (err) {
        logPgWarn('listRegisteredUsers', err);
      }
    }

    return filterAndMap(Array.from(memoryUsers.values()));
  }
}

module.exports = new UserRepository();
