const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const userRepository = require('../repositories/user.repository');
const socialRepository = require('../repositories/social.repository');
const socialService = require('./social.service');
const otpService = require('./otp.service');
const firebaseAuthProvider = require('../providers/firebaseAuth.provider');
const { hashPassword, comparePassword } = require('../utils/password.util');
const { generateAccessToken, generateRefreshToken, hashToken } = require('./token.service');
const { normalizePhoneE164 } = require('../utils/phone.util');

function getEmailVerifyJwtSecret() {
  return process.env.JWT_ACCESS_SECRET || 'nomadix_default_access_secret_key';
}

function signEmailVerificationToken(email) {
  return jwt.sign(
    {
      purpose: 'email_verification',
      email: String(email || '').trim().toLowerCase(),
    },
    getEmailVerifyJwtSecret(),
    { expiresIn: '15m' }
  );
}

function verifyEmailVerificationToken(token, expectedEmail) {
  try {
    const decoded = jwt.verify(String(token || '').trim(), getEmailVerifyJwtSecret());
    if (decoded?.purpose !== 'email_verification') return false;
    return (
      String(decoded.email || '').trim().toLowerCase() ===
      String(expectedEmail || '').trim().toLowerCase()
    );
  } catch {
    return false;
  }
}

function isGoogleHostedAvatar(url) {
  if (!url || typeof url !== 'string') return false;
  return /^https?:\/\/[^/]*googleusercontent\.com\//i.test(url.trim());
}

function serializeAuthUser(user, { sanction = null, authProvider = undefined } = {}) {
  const phoneVal = user.phone_number || user.phoneNumber || user.phone || null;
  const dobVal = user.date_of_birth || user.dateOfBirth || null;
  const avatarVal = user.avatar_url || user.avatarUrl || null;
  return {
    id: user.id,
    email: user.email,
    fullName: user.full_name || user.fullName || '',
    phoneNumber: phoneVal,
    phone: phoneVal,
    dateOfBirth: dobVal,
    avatarUrl: avatarVal,
    role: user.role || 'traveler',
    xp: Number(user.xp || 0),
    level: Number(user.level || 1),
    isEmailVerified: Boolean(user.is_email_verified ?? user.isEmailVerified ?? false),
    socialStatus: sanction?.socialBanned ? 'SOCIAL_BANNED' : 'ACTIVE',
    ...(authProvider ? { authProvider } : {}),
  };
}

class AuthService {
  async sendOtp({ identifier, type = 'email' }) {
    const normalizedId = String(identifier || '').trim().toLowerCase();

    if (type === 'email' && firebaseAuthProvider.isConfigured()) {
      return this.sendFirebaseEmailVerification({ email: normalizedId });
    }

    const result = await otpService.generateAndStoreOtp(identifier, type);
    return {
      identifier: result.identifier,
      type: result.type,
      mode: 'OTP',
      providerMode: result.providerMode || 'SANDBOX',
      expiresInSeconds: result.expiresInSeconds,
      cooldownSeconds: result.cooldownSeconds,
      devOtp: process.env.NODE_ENV !== 'production' ? result.otp : undefined,
    };
  }

  async sendFirebaseEmailVerification({ email }) {
    const normalizedEmail = String(email || '').trim().toLowerCase();
    if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      const err = new Error('Invalid email format');
      err.code = 'INVALID_EMAIL';
      err.statusCode = 400;
      throw err;
    }

    const existing = await userRepository.findByEmail(normalizedEmail);
    if (existing) {
      const err = new Error('Email is already registered');
      err.code = 'EMAIL_ALREADY_EXISTS';
      err.statusCode = 409;
      throw err;
    }

    // Cooldown protection (60s) via Redis/memory OTP store before hitting Firebase
    const cooldownKey = `fbemail:${normalizedEmail}`;
    const existingCooldown = await otpService._getEntry(cooldownKey);
    const now = Date.now();
    if (existingCooldown && existingCooldown.cooldownUntil && existingCooldown.cooldownUntil > now) {
      const waitSeconds = Math.ceil((existingCooldown.cooldownUntil - now) / 1000);
      const err = new Error(
        `Please wait ${waitSeconds}s before requesting another verification email`
      );
      err.code = 'OTP_COOLDOWN_ACTIVE';
      err.statusCode = 429;
      throw err;
    }

    const fbRes = await firebaseAuthProvider.sendVerificationEmail(normalizedEmail);
    const cooldownSeconds = 60;
    const expiresInSeconds = 900;
    await otpService._setEntry(
      cooldownKey,
      {
        type: 'firebase_email',
        cooldownUntil: now + cooldownSeconds * 1000,
        expiresAt: now + expiresInSeconds * 1000,
      },
      expiresInSeconds
    );

    return {
      identifier: normalizedEmail,
      email: normalizedEmail,
      type: 'email',
      mode: 'FIREBASE_EMAIL_LINK',
      providerMode: fbRes.providerMode || 'FIREBASE_LIVE',
      alreadyVerified: Boolean(fbRes.alreadyVerified),
      expiresInSeconds,
      cooldownSeconds,
    };
  }

  async verifyFirebaseEmail({ email }) {
    const normalizedEmail = String(email || '').trim().toLowerCase();
    if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      const err = new Error('Invalid email format');
      err.code = 'INVALID_EMAIL';
      err.statusCode = 400;
      throw err;
    }

    const check = await firebaseAuthProvider.checkEmailVerified(normalizedEmail);
    if (!check.verified) {
      const err = new Error(
        'Email has not been verified yet. Please open your inbox (or Spam folder) and click the Firebase verification link first.'
      );
      err.code = 'EMAIL_NOT_VERIFIED';
      err.statusCode = 400;
      throw err;
    }

    const verificationToken = signEmailVerificationToken(normalizedEmail);
    return {
      verified: true,
      email: normalizedEmail,
      verificationToken,
      expiresInSeconds: 900,
    };
  }

  async verifyOtp({ identifier, otp }) {
    const isValid = await otpService.verifyOtp(identifier, otp);
    if (!isValid) {
      const err = new Error('Mã OTP không hợp lệ hoặc đã hết hạn (Invalid or expired OTP)');
      err.code = 'INVALID_OTP';
      err.statusCode = 400;
      throw err;
    }
    return { verified: true };
  }

  async register({
    email,
    password,
    fullName,
    phoneNumber = null,
    dateOfBirth = null,
    otp = null,
    emailVerificationToken = null,
  }) {
    const existing = await userRepository.findByEmail(email);
    if (existing) {
      const err = new Error('Email is already registered');
      err.code = 'EMAIL_ALREADY_EXISTS';
      err.statusCode = 409;
      throw err;
    }

    let isEmailVerified = false;
    if (emailVerificationToken) {
      const validToken = verifyEmailVerificationToken(emailVerificationToken, email);
      if (!validToken) {
        const err = new Error(
          'Email verification token is invalid or expired. Please verify your email again.'
        );
        err.code = 'INVALID_EMAIL_VERIFICATION';
        err.statusCode = 400;
        throw err;
      }
      isEmailVerified = true;
    } else if (otp) {
      const isOtpValid = await otpService.verifyOtp(email, otp);
      if (!isOtpValid) {
        const err = new Error('Mã OTP xác thực không đúng hoặc đã hết hạn (Invalid or expired OTP)');
        err.code = 'INVALID_OTP';
        err.statusCode = 400;
        throw err;
      }
      isEmailVerified = true;
    }

    const passwordHash = await hashPassword(password);
    const createdUser = await userRepository.create({
      email,
      passwordHash,
      fullName,
      phoneNumber,
      dateOfBirth,
      isEmailVerified,
    });

    const { rawToken, tokenHash } = generateRefreshToken();
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days
    await userRepository.saveRefreshToken({
      userId: createdUser.id,
      tokenHash,
      expiresAt,
    });

    const accessToken = generateAccessToken({
      userId: createdUser.id,
      email: createdUser.email,
      role: createdUser.role,
    });

    return {
      user: serializeAuthUser(
        {
          ...createdUser,
          phone_number: createdUser.phone_number || phoneNumber || null,
          date_of_birth: createdUser.date_of_birth || dateOfBirth || null,
        }
      ),
      accessToken,
      refreshToken: rawToken,
    };
  }

  async login({ email, password }) {
    const user = await userRepository.findByEmail(email);
    if (!user) {
      const err = new Error('Invalid email or password');
      err.code = 'INVALID_CREDENTIALS';
      err.statusCode = 401;
      throw err;
    }

    const isMatch = await comparePassword(password, user.password_hash);
    if (!isMatch) {
      const err = new Error('Invalid email or password');
      err.code = 'INVALID_CREDENTIALS';
      err.statusCode = 401;
      throw err;
    }

    // Tier 3 Enforcement Check: Full Account Suspension blocks login; SOCIAL_BAN still allows login for Tickets/Bookings!
    const sanction = await socialRepository.getUserSanction(user.id);
    if (sanction?.accountSuspended || user.is_active === false) {
      const err = new Error('Your account has been suspended due to a severe safety violation. Contact support for existing booking records.');
      err.code = 'ACCOUNT_SUSPENDED';
      err.statusCode = 403;
      throw err;
    }

    const { rawToken, tokenHash } = generateRefreshToken();
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    await userRepository.saveRefreshToken({
      userId: user.id,
      tokenHash,
      expiresAt,
    });

    const accessToken = generateAccessToken({
      userId: user.id,
      email: user.email,
      role: user.role,
    });

    return {
      user: serializeAuthUser(user, { sanction }),
      accessToken,
      refreshToken: rawToken,
    };
  }

  async getCurrentUser(userId) {
    const user = await userRepository.findById(userId);
    if (!user || user.is_active === false) {
      const err = new Error('User not found');
      err.code = 'USER_NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }

    const sanction = await socialRepository.getUserSanction(user.id);
    return {
      user: serializeAuthUser(user, { sanction }),
    };
  }

  async refreshAccessToken({ refreshToken }) {
    const cleaned = String(refreshToken || '').trim();
    if (!cleaned) {
      const err = new Error('Refresh token is required');
      err.code = 'INVALID_REFRESH_TOKEN';
      err.statusCode = 401;
      throw err;
    }

    const tokenHash = hashToken(cleaned);
    const stored = await userRepository.findValidRefreshToken(tokenHash);
    if (!stored) {
      const err = new Error('Invalid, revoked, or expired refresh token');
      err.code = 'INVALID_REFRESH_TOKEN';
      err.statusCode = 401;
      throw err;
    }

    const user = await userRepository.findById(stored.user_id);
    if (!user || user.is_active === false) {
      await userRepository.revokeRefreshTokenByHash(tokenHash);
      const err = new Error('Account no longer active');
      err.code = 'INVALID_REFRESH_TOKEN';
      err.statusCode = 401;
      throw err;
    }

    const sanction = await socialRepository.getUserSanction(user.id);
    if (sanction?.accountSuspended) {
      await userRepository.revokeAllRefreshTokens(user.id);
      const err = new Error('Your account has been suspended.');
      err.code = 'ACCOUNT_SUSPENDED';
      err.statusCode = 403;
      throw err;
    }

    // Rotate refresh token (revoke old token, issue new 7-day token)
    await userRepository.revokeRefreshTokenByHash(tokenHash);
    const { rawToken: nextRefreshToken, tokenHash: nextHash } = generateRefreshToken();
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    await userRepository.saveRefreshToken({
      userId: user.id,
      tokenHash: nextHash,
      expiresAt,
    });

    const accessToken = generateAccessToken({
      userId: user.id,
      email: user.email,
      role: user.role || 'traveler',
    });

    return {
      user: serializeAuthUser(user, { sanction }),
      accessToken,
      refreshToken: nextRefreshToken,
    };
  }

  async exchangeGoogleAuthCode({ code, redirectUri }) {
    const clientId = String(
      process.env.GOOGLE_WEB_CLIENT_ID || process.env.GOOGLE_CLIENT_ID || ''
    ).trim();
    const clientSecret = String(
      process.env.GOOGLE_WEB_CLIENT_SECRET || process.env.GOOGLE_CLIENT_SECRET || ''
    ).trim();

    if (!clientId || !clientSecret) {
      const err = new Error('Google Web OAuth is not configured on the server');
      err.code = 'GOOGLE_OAUTH_NOT_CONFIGURED';
      err.statusCode = 500;
      throw err;
    }

    const params = new URLSearchParams({
      code: String(code || '').trim(),
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: String(redirectUri || 'http://localhost:5173/auth/google/callback').trim(),
      grant_type: 'authorization_code',
    });

    let response;
    try {
      response = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params.toString(),
      });
    } catch {
      const err = new Error('Unable to reach Google OAuth token service');
      err.code = 'INVALID_GOOGLE_TOKEN';
      err.statusCode = 401;
      throw err;
    }

    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }

    if (!response || !response.ok || (!payload?.id_token && !payload?.access_token)) {
      const err = new Error(
        payload?.error_description || 'Invalid or expired Google authorization code'
      );
      err.code = 'INVALID_GOOGLE_TOKEN';
      err.statusCode = 401;
      throw err;
    }

    return {
      idToken: payload.id_token || null,
      accessToken: payload.access_token || null,
    };
  }

  async verifyGoogleToken({ idToken, accessToken }) {
    let response;
    try {
      if (idToken) {
        response = await fetch(
          `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`
        );
      } else if (accessToken) {
        response = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
      }
    } catch (networkErr) {
      const err = new Error('Unable to reach Google OAuth verification service');
      err.code = 'INVALID_GOOGLE_TOKEN';
      err.statusCode = 401;
      throw err;
    }

    if (!response || !response.ok) {
      const err = new Error('Invalid or expired Google authentication token');
      err.code = 'INVALID_GOOGLE_TOKEN';
      err.statusCode = 401;
      throw err;
    }

    const payload = await response.json();
    if (!payload || !payload.email) {
      const err = new Error('Google token missing verified email');
      err.code = 'INVALID_GOOGLE_TOKEN';
      err.statusCode = 401;
      throw err;
    }

    const allowedClientIds = [
      process.env.GOOGLE_CLIENT_ID,
      process.env.GOOGLE_WEB_CLIENT_ID,
    ]
      .map((cid) => String(cid || '').trim())
      .filter(Boolean);

    if (idToken && allowedClientIds.length > 0 && payload.aud && !allowedClientIds.includes(payload.aud)) {
      const err = new Error('Google token audience mismatch');
      err.code = 'INVALID_GOOGLE_TOKEN';
      err.statusCode = 401;
      throw err;
    }

    return {
      email: payload.email,
      fullName: payload.name || payload.given_name || payload.email.split('@')[0],
      avatarUrl: payload.picture || null,
      isEmailVerified: payload.email_verified === true || payload.email_verified === 'true',
    };
  }

  async googleAuth({
    idToken = null,
    accessToken: googleAccessToken = null,
    code = null,
    redirectUri = null,
    profile = null,
    verifyReal = false,
  }) {
    let resolvedIdToken = idToken;
    let resolvedAccessToken = googleAccessToken;

    if (code) {
      const exchanged = await this.exchangeGoogleAuthCode({ code, redirectUri });
      resolvedIdToken = exchanged.idToken;
      resolvedAccessToken = exchanged.accessToken;
    }

    let email;
    let fullName;
    let avatarUrl;

    const shouldVerifyWithGoogle =
      Boolean(code) ||
      Boolean(verifyReal) ||
      Boolean(resolvedAccessToken) ||
      process.env.NODE_ENV !== 'test';

    if (shouldVerifyWithGoogle) {
      const verified = await this.verifyGoogleToken({
        idToken: resolvedIdToken,
        accessToken: resolvedAccessToken,
      });
      email = verified.email;
      fullName = verified.fullName;
      avatarUrl = verified.avatarUrl;
    } else {
      email = profile?.email;
      fullName = profile?.fullName || profile?.name;
      avatarUrl = profile?.avatarUrl || profile?.photoUrl || profile?.picture;

      // If profile is not provided in test mode, try decoding JWT idToken payload
      if ((!email || !avatarUrl) && resolvedIdToken && typeof resolvedIdToken === 'string' && resolvedIdToken.includes('.')) {
        try {
          const payloadBase64 = resolvedIdToken.split('.')[1];
          const decoded = JSON.parse(Buffer.from(payloadBase64, 'base64').toString('utf8'));
          email = email || decoded.email;
          fullName = fullName || decoded.name || decoded.given_name;
          avatarUrl = avatarUrl || decoded.picture;
        } catch {
          // Fallback
        }
      }

      if (!email) {
        email = `google.user.${Date.now()}@gmail.com`;
      }
      if (!fullName) {
        fullName = email.split('@')[0] || 'Google Traveler';
      }
    }

    // 1. Check if user already exists
    let user = await userRepository.findByEmail(email);
    let sanction = null;

    if (!user) {
      // 2. Create user if not exists
      const randomPassword = crypto.randomBytes(16).toString('hex') + 'Aa1!';
      const passwordHash = await hashPassword(randomPassword);
      user = await userRepository.create({
        email,
        passwordHash,
        fullName,
        phoneNumber: null,
        isEmailVerified: true,
        avatarUrl,
      });
    } else {
      sanction = await socialRepository.getUserSanction(user.id);
      if (sanction?.accountSuspended || user.is_active === false) {
        const err = new Error(
          'Your account has been suspended due to a severe safety violation. Contact support for existing booking records.'
        );
        err.code = 'ACCOUNT_SUSPENDED';
        err.statusCode = 403;
        throw err;
      }

      // Single Source of Truth (TD-151): NEVER overwrite existing Nomadix fullName or custom uploaded avatarUrl!
      // Only backfill missing name/avatar (or refresh uncustomized Google-hosted avatar) & mark email verified.
      const existingName = String(user.full_name || '').trim();
      const existingAvatar = String(user.avatar_url || '').trim();
      const nextFullName = !existingName && fullName ? fullName : null;
      const shouldSyncAvatar =
        Boolean(avatarUrl) &&
        (!existingAvatar || (isGoogleHostedAvatar(existingAvatar) && avatarUrl !== existingAvatar));
      const nextAvatarUrl = shouldSyncAvatar ? avatarUrl : null;
      const shouldVerifyEmail = !user.is_email_verified;

      if (nextFullName || nextAvatarUrl || shouldVerifyEmail) {
        const updated = await userRepository.updateGoogleProfile(user.id, {
          fullName: nextFullName,
          avatarUrl: nextAvatarUrl,
          isEmailVerified: shouldVerifyEmail ? true : undefined,
        });
        if (updated) {
          user = { ...user, ...updated };
        }
      }
    }

    // 3. Issue refresh token
    const { rawToken, tokenHash } = generateRefreshToken();
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    await userRepository.saveRefreshToken({
      userId: user.id,
      tokenHash,
      expiresAt,
    });

    // 4. Issue access token
    const accessToken = generateAccessToken({
      userId: user.id,
      email: user.email,
      role: user.role,
    });

    return {
      user: serializeAuthUser(user, { sanction, authProvider: 'google' }),
      tokens: {
        accessToken,
        refreshToken: rawToken,
      },
      accessToken,
      refreshToken: rawToken,
    };
  }

  async updateProfile(
    userId,
    { fullName, phoneNumber, phone, dateOfBirth, avatarUrl, avatarFileData, baseUrl = '' }
  ) {
    const resolvedPhone = phoneNumber !== undefined ? phoneNumber : phone;
    let resolvedAvatarUrl = avatarUrl;

    if (typeof avatarFileData === 'string' && avatarFileData.trim().length > 0) {
      if (!/^data:image\/(png|jpe?g|webp|gif|heic|heif);base64,/i.test(avatarFileData.trim())) {
        const err = new Error('Avatar must be a valid PNG, JPEG, WebP, or GIF image');
        err.code = 'INVALID_AVATAR_IMAGE';
        err.statusCode = 400;
        throw err;
      }
      const uploaded = await socialService.uploadRealMedia({
        userId,
        fileData: avatarFileData.trim(),
        fileName: `avatar-${userId}.jpg`,
        baseUrl,
      });
      if (uploaded?.url) {
        resolvedAvatarUrl = uploaded.url;
      }
    }

    const updated = await userRepository.updateProfile(userId, {
      fullName,
      phoneNumber: resolvedPhone,
      dateOfBirth,
      avatarUrl: resolvedAvatarUrl,
    });

    if (!updated) {
      const err = new Error('User not found');
      err.code = 'USER_NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }

    const sanction = await socialRepository.getUserSanction(updated.id);
    return {
      user: serializeAuthUser(updated, { sanction }),
    };
  }

  async requestPasswordReset({ phoneNumber }) {
    const normalizedPhone = normalizePhoneE164(phoneNumber);
    if (!normalizedPhone || normalizedPhone.length < 10) {
      const err = new Error('Please enter a valid phone number');
      err.code = 'INVALID_PHONE_NUMBER';
      err.statusCode = 400;
      throw err;
    }

    const user = await userRepository.findByPhoneNumber(normalizedPhone);
    if (!user) {
      const err = new Error('No account found with this phone number');
      err.code = 'PHONE_NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }

    const otpKey = `pwdreset:${normalizedPhone}`;
    const result = await otpService.generateAndStoreOtp(otpKey, 'phone');

    return {
      phoneNumber: normalizedPhone,
      expiresInSeconds: result.expiresInSeconds,
      cooldownSeconds: result.cooldownSeconds,
      devOtp: process.env.NODE_ENV !== 'production' ? result.otp : undefined,
    };
  }

  async verifyPasswordResetOtp({ phoneNumber, otp }) {
    const normalizedPhone = normalizePhoneE164(phoneNumber);
    const user = await userRepository.findByPhoneNumber(normalizedPhone);
    if (!user) {
      const err = new Error('Invalid or expired OTP code');
      err.code = 'INVALID_OTP';
      err.statusCode = 400;
      throw err;
    }

    const otpKey = `pwdreset:${normalizedPhone}`;
    const isValid = await otpService.verifyOtp(otpKey, otp);
    if (!isValid) {
      const err = new Error('Invalid or expired OTP code');
      err.code = 'INVALID_OTP';
      err.statusCode = 400;
      throw err;
    }

    const rawResetToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawResetToken).digest('hex');
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000); // 15 minutes

    await userRepository.savePasswordResetToken({
      userId: user.id,
      tokenHash,
      expiresAt,
    });

    return {
      verified: true,
      resetToken: rawResetToken,
      expiresInSeconds: 900,
    };
  }

  async resetPassword({ resetToken, newPassword }) {
    const pwd = String(newPassword || '');
    if (pwd.length < 8 || !/[A-Z]/.test(pwd) || !/[!@#$%^&*(),.?":{}|<>_~`\-+=\\[\]\\/]/.test(pwd)) {
      const err = new Error(
        'Password must be at least 8 characters and include 1 uppercase letter and 1 special character'
      );
      err.code = 'WEAK_PASSWORD';
      err.statusCode = 400;
      throw err;
    }

    const tokenHash = crypto.createHash('sha256').update(String(resetToken || '')).digest('hex');
    const consumed = await userRepository.consumePasswordResetToken(tokenHash);
    if (!consumed) {
      const err = new Error('Reset token is invalid, expired, or already used');
      err.code = 'INVALID_RESET_TOKEN';
      err.statusCode = 400;
      throw err;
    }

    const passwordHash = await hashPassword(pwd);
    await userRepository.updatePassword(consumed.user_id, passwordHash);
    await userRepository.revokeAllRefreshTokens(consumed.user_id);

    return {
      reset: true,
      message: 'Password has been reset successfully. Please sign in with your new password.',
    };
  }
}

module.exports = new AuthService();
