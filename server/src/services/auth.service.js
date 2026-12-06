const crypto = require('crypto');
const userRepository = require('../repositories/user.repository');
const socialRepository = require('../repositories/social.repository');
const otpService = require('./otp.service');
const { hashPassword, comparePassword } = require('../utils/password.util');
const { generateAccessToken, generateRefreshToken } = require('./token.service');
const { normalizePhoneE164 } = require('../utils/phone.util');

class AuthService {
  async sendOtp({ identifier, type = 'email' }) {
    const result = await otpService.generateAndStoreOtp(identifier, type);
    return {
      identifier: result.identifier,
      type: result.type,
      expiresInSeconds: result.expiresInSeconds,
      cooldownSeconds: result.cooldownSeconds,
      devOtp: process.env.NODE_ENV !== 'production' ? result.otp : undefined,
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

  async register({ email, password, fullName, phoneNumber = null, dateOfBirth = null, otp = null }) {
    const existing = await userRepository.findByEmail(email);
    if (existing) {
      const err = new Error('Email is already registered');
      err.code = 'EMAIL_ALREADY_EXISTS';
      err.statusCode = 409;
      throw err;
    }

    let isEmailVerified = false;
    if (otp) {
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
      user: {
        id: createdUser.id,
        email: createdUser.email,
        fullName: createdUser.full_name,
        phoneNumber: createdUser.phone_number || phoneNumber || null,
        phone: createdUser.phone_number || phoneNumber || null,
        dateOfBirth: createdUser.date_of_birth || dateOfBirth || null,
        role: createdUser.role,
        xp: createdUser.xp,
        level: createdUser.level,
        isEmailVerified: Boolean(createdUser.is_email_verified),
      },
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
      user: {
        id: user.id,
        email: user.email,
        fullName: user.full_name,
        phoneNumber: user.phone_number || null,
        phone: user.phone_number || null,
        dateOfBirth: user.date_of_birth || null,
        role: user.role,
        xp: user.xp,
        level: user.level,
        socialStatus: sanction?.socialBanned ? 'SOCIAL_BANNED' : 'ACTIVE',
      },
      accessToken,
      refreshToken: rawToken,
    };
  }

  async verifyGoogleToken({ idToken, accessToken }) {
    let response;
    try {
      if (accessToken) {
        response = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
      } else if (idToken) {
        response = await fetch(
          `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`
        );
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

    const expectedClientId = process.env.GOOGLE_CLIENT_ID;
    if (idToken && expectedClientId && payload.aud && payload.aud !== expectedClientId) {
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

  async googleAuth({ idToken, accessToken: googleAccessToken = null, profile = null, verifyReal = false }) {
    let email;
    let fullName;
    let avatarUrl;

    const shouldVerifyWithGoogle = Boolean(verifyReal) || Boolean(googleAccessToken) || process.env.NODE_ENV !== 'test';

    if (shouldVerifyWithGoogle) {
      const verified = await this.verifyGoogleToken({ idToken, accessToken: googleAccessToken });
      email = verified.email;
      fullName = verified.fullName;
      avatarUrl = verified.avatarUrl;
    } else {
      email = profile?.email;
      fullName = profile?.fullName || profile?.name;
      avatarUrl = profile?.avatarUrl || profile?.photoUrl || profile?.picture;

      // If profile is not provided in test mode, try decoding JWT idToken payload
      if ((!email || !avatarUrl) && idToken && typeof idToken === 'string' && idToken.includes('.')) {
        try {
          const payloadBase64 = idToken.split('.')[1];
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

    if (!user) {
      // 2. Create user if not exists
      const crypto = require('crypto');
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
      // If user exists, update their profile with latest Google info
      const needsUpdate = (fullName && fullName !== user.full_name) || (avatarUrl && avatarUrl !== user.avatar_url);
      if (needsUpdate) {
        const updated = await userRepository.updateGoogleProfile(user.id, {
          fullName: fullName || user.full_name,
          avatarUrl: avatarUrl || user.avatar_url,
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
      user: {
        id: user.id,
        email: user.email,
        fullName: user.full_name || user.fullName,
        avatarUrl: user.avatar_url || user.avatarUrl || avatarUrl || null,
        role: user.role,
        xp: user.xp || 0,
        level: user.level || 1,
        isEmailVerified: Boolean(user.is_email_verified ?? true),
        authProvider: 'google',
      },
      tokens: {
        accessToken,
        refreshToken: rawToken,
      },
      accessToken,
      refreshToken: rawToken,
    };
  }

  async updateProfile(userId, { fullName, phoneNumber, phone, dateOfBirth }) {
    const resolvedPhone = phoneNumber !== undefined ? phoneNumber : phone;
    const updated = await userRepository.updateProfile(userId, {
      fullName,
      phoneNumber: resolvedPhone,
      dateOfBirth,
    });

    if (!updated) {
      const err = new Error('User not found');
      err.code = 'USER_NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }

    return {
      user: {
        id: updated.id,
        email: updated.email,
        fullName: updated.full_name,
        phoneNumber: updated.phone_number || null,
        phone: updated.phone_number || null,
        dateOfBirth: updated.date_of_birth || null,
        avatarUrl: updated.avatar_url || null,
        role: updated.role || 'traveler',
        xp: updated.xp || 0,
        level: updated.level || 1,
      },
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
