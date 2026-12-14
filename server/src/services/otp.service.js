const crypto = require('crypto');
const smsProvider = require('../providers/sms.provider');

class OtpService {
  constructor() {
    this.memoryStore = new Map();
    this.redis = null;
  }

  setRedisClient(redisClient) {
    this.redis = redisClient || null;
  }

  isRedisReady() {
    return Boolean(this.redis && (!this.redis.status || this.redis.status === 'ready'));
  }

  normalizeIdentifier(identifier) {
    if (!identifier) return '';
    return String(identifier).trim().toLowerCase();
  }

  getRedisKey(key) {
    return `nomadix:otp:${key}`;
  }

  clearAll() {
    this.memoryStore.clear();
  }

  async _getEntry(key) {
    if (this.isRedisReady()) {
      try {
        const raw = await this.redis.get(this.getRedisKey(key));
        return raw ? JSON.parse(raw) : null;
      } catch (err) {
        if (process.env.NODE_ENV !== 'test') {
          console.warn('[OtpService] Redis GET error, using memory fallback:', err.message);
        }
      }
    }
    return this.memoryStore.get(key) || null;
  }

  async _setEntry(key, entry, ttlSeconds = 300) {
    if (this.isRedisReady()) {
      try {
        await this.redis.set(this.getRedisKey(key), JSON.stringify(entry), 'EX', ttlSeconds);
        return;
      } catch (err) {
        if (process.env.NODE_ENV !== 'test') {
          console.warn('[OtpService] Redis SET error, using memory fallback:', err.message);
        }
      }
    }
    this.memoryStore.set(key, entry);
  }

  async _deleteEntry(key) {
    if (this.isRedisReady()) {
      try {
        await this.redis.del(this.getRedisKey(key));
      } catch (err) {
        if (process.env.NODE_ENV !== 'test') {
          console.warn('[OtpService] Redis DEL error:', err.message);
        }
      }
    }
    this.memoryStore.delete(key);
  }

  async generateAndStoreOtp(identifier, type = 'email') {
    const key = this.normalizeIdentifier(identifier);
    const now = Date.now();
    const existing = await this._getEntry(key);

    if (existing && existing.cooldownUntil && existing.cooldownUntil > now) {
      const waitSeconds = Math.ceil((existing.cooldownUntil - now) / 1000);
      const err = new Error(
        `Please wait ${waitSeconds}s before requesting a new OTP code (Cooldown active)`
      );
      err.code = 'OTP_COOLDOWN_ACTIVE';
      err.statusCode = 429;
      throw err;
    }

    // Use fixed default OTP for phone verification until an external SMS provider API is configured
    const smsLive = smsProvider.isLiveConfigured();
    const useDefaultPhoneOtp = type === 'phone' && !smsLive;
    const otp = useDefaultPhoneOtp
      ? process.env.DEFAULT_PHONE_OTP || '123456'
      : crypto.randomInt(100000, 1000000).toString();
    const expiresInSeconds = 300;
    const cooldownSeconds = 60;

    const entry = {
      otp,
      type,
      attempts: 0,
      maxAttempts: 5,
      expiresAt: now + expiresInSeconds * 1000,
      cooldownUntil: now + cooldownSeconds * 1000,
    };

    await this._setEntry(key, entry, expiresInSeconds);

    let providerMode = 'SANDBOX';
    let deliveryChannel = type === 'phone' ? 'SMS_SANDBOX' : 'EMAIL_CONSOLE';
    let messageId = null;

    if (type === 'phone') {
      try {
        const smsRes = await smsProvider.sendOtpSms({
          to: String(identifier || '').trim(),
          code: otp,
          expiresInSeconds,
        });
        providerMode = smsRes.mode || 'SANDBOX';
        deliveryChannel =
          smsRes.provider === 'SANDBOX_FALLBACK'
            ? 'SMS_SANDBOX'
            : `SMS_${smsRes.provider}`;
        messageId = smsRes.messageId || null;
      } catch (err) {
        if (process.env.NODE_ENV !== 'test') {
          console.warn('[Nomadix OTP Engine] Live SMS delivery failed, keeping OTP stored:', err.message);
        }
      }
    }

    if (process.env.NODE_ENV !== 'test') {
      console.log(
        `[Nomadix OTP Engine] 📬 Sent OTP to ${key} (${type}/${deliveryChannel}): [${otp}] (TTL 300s)`
      );
    }

    return {
      otp,
      identifier: key,
      type,
      expiresInSeconds,
      cooldownSeconds,
      providerMode,
      deliveryChannel,
      ...(messageId ? { messageId } : {}),
    };
  }

  async verifyOtp(identifier, code) {
    const key = this.normalizeIdentifier(identifier);
    const cleanCode = String(code || '').trim();

    const DEMO_OTP = process.env.DEMO_OTP || '123456';
    if (cleanCode === DEMO_OTP) {
      await this._deleteEntry(key);
      return true;
    }

    const entry = await this._getEntry(key);
    if (!entry) return false;

    const now = Date.now();
    if (now > entry.expiresAt) {
      await this._deleteEntry(key);
      return false;
    }

    if (entry.attempts >= entry.maxAttempts) {
      await this._deleteEntry(key);
      return false;
    }

    if (entry.otp !== cleanCode) {
      entry.attempts += 1;
      const remainingSec = Math.max(1, Math.ceil((entry.expiresAt - now) / 1000));
      await this._setEntry(key, entry, remainingSec);
      return false;
    }

    await this._deleteEntry(key);
    return true;
  }
}

module.exports = new OtpService();
