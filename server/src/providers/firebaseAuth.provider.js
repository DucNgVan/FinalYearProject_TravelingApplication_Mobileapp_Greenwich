const crypto = require('crypto');

const FIREBASE_IDENTITY_BASE = 'https://identitytoolkit.googleapis.com/v1';

class FirebaseAuthProvider {
  getApiKey() {
    return String(process.env.FIREBASE_API_KEY || '').trim();
  }

  isConfigured() {
    const apiKey = this.getApiKey();
    if (!apiKey) return false;
    if (
      process.env.NODE_ENV === 'test' &&
      !process.env.FIREBASE_EMAIL_VERIFY_TEST_MODE &&
      !(global.fetch && global.fetch._isMockFunction)
    ) {
      return false;
    }
    return true;
  }

  deriveVerificationPassword(email) {
    const normalized = String(email || '').trim().toLowerCase();
    const secret = String(
      process.env.FIREBASE_VERIFY_SECRET ||
        process.env.JWT_ACCESS_SECRET ||
        'nomadix_firebase_verify_default_secret'
    );
    const digest = crypto
      .createHmac('sha256', secret)
      .update(`nomadix-fb-email-verify:${normalized}`)
      .digest('hex')
      .slice(0, 28);
    return `${digest}Nx1!`;
  }

  async _postIdentity(endpoint, body) {
    const apiKey = this.getApiKey();
    if (!apiKey) {
      const err = new Error('Firebase email verification is not configured on the server');
      err.code = 'FIREBASE_NOT_CONFIGURED';
      err.statusCode = 503;
      throw err;
    }

    let response;
    try {
      response = await fetch(
        `${FIREBASE_IDENTITY_BASE}/${endpoint}?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      );
    } catch {
      const err = new Error('Unable to reach Firebase email verification service');
      err.code = 'FIREBASE_UNREACHABLE';
      err.statusCode = 502;
      throw err;
    }

    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }

    return { ok: Boolean(response && response.ok), status: response?.status || 500, payload };
  }

  async _obtainIdToken(email, { allowCreate = true } = {}) {
    const normalizedEmail = String(email || '').trim().toLowerCase();
    const fbPassword = this.deriveVerificationPassword(normalizedEmail);

    if (allowCreate) {
      const signUpRes = await this._postIdentity('accounts:signUp', {
        email: normalizedEmail,
        password: fbPassword,
        returnSecureToken: true,
      });

      if (signUpRes.ok && signUpRes.payload?.idToken) {
        return signUpRes.payload.idToken;
      }

      const signUpCode = signUpRes.payload?.error?.message || '';
      if (!signUpCode.includes('EMAIL_EXISTS')) {
        const err = new Error(
          signUpCode === 'OPERATION_NOT_ALLOWED'
            ? 'Firebase Email/Password sign-in is disabled in Firebase Console'
            : `Failed to initialize Firebase email verification (${signUpCode || signUpRes.status})`
        );
        err.code = 'FIREBASE_AUTH_ERROR';
        err.statusCode = 502;
        throw err;
      }
    }

    const signInRes = await this._postIdentity('accounts:signInWithPassword', {
      email: normalizedEmail,
      password: fbPassword,
      returnSecureToken: true,
    });

    if (signInRes.ok && signInRes.payload?.idToken) {
      return signInRes.payload.idToken;
    }

    const signInCode = signInRes.payload?.error?.message || '';
    const err = new Error(
      signInCode.includes('TOO_MANY_ATTEMPTS')
        ? 'Too many verification attempts. Please wait a few minutes and try again.'
        : 'Unable to check Firebase email verification status. Please request a fresh verification link.'
    );
    err.code = signInCode.includes('TOO_MANY_ATTEMPTS') ? 'OTP_COOLDOWN_ACTIVE' : 'EMAIL_NOT_VERIFIED';
    err.statusCode = signInCode.includes('TOO_MANY_ATTEMPTS') ? 429 : 400;
    throw err;
  }

  async _lookupUser(idToken) {
    const lookupRes = await this._postIdentity('accounts:lookup', { idToken });
    const fbUser = lookupRes.payload?.users?.[0] || null;
    if (!lookupRes.ok || !fbUser) {
      const err = new Error('Unable to verify email status with Firebase');
      err.code = 'FIREBASE_LOOKUP_FAILED';
      err.statusCode = 502;
      throw err;
    }
    return fbUser;
  }

  async sendVerificationEmail(email) {
    const normalizedEmail = String(email || '').trim().toLowerCase();
    const idToken = await this._obtainIdToken(normalizedEmail, { allowCreate: true });
    const fbUser = await this._lookupUser(idToken);

    if (fbUser.emailVerified === true) {
      return {
        sent: true,
        alreadyVerified: true,
        email: normalizedEmail,
        mode: 'FIREBASE_EMAIL_LINK',
        providerMode: 'FIREBASE_LIVE',
      };
    }

    const oobBody = {
      requestType: 'VERIFY_EMAIL',
      idToken,
    };
    const webUrl = String(process.env.WEB_APP_URL || '').trim().replace(/\/+$/, '');
    if (webUrl && /^https?:\/\//i.test(webUrl)) {
      oobBody.continueUrl = `${webUrl}/login`;
    }

    const sendRes = await this._postIdentity('accounts:sendOobCode', oobBody);
    if (!sendRes.ok) {
      const msg = sendRes.payload?.error?.message || '';
      const err = new Error(
        msg.includes('TOO_MANY_ATTEMPTS')
          ? 'Please wait a moment before requesting another verification email.'
          : `Failed to send Firebase verification email (${msg || sendRes.status})`
      );
      err.code = msg.includes('TOO_MANY_ATTEMPTS') ? 'OTP_COOLDOWN_ACTIVE' : 'FIREBASE_SEND_FAILED';
      err.statusCode = msg.includes('TOO_MANY_ATTEMPTS') ? 429 : 502;
      throw err;
    }

    return {
      sent: true,
      alreadyVerified: false,
      email: normalizedEmail,
      mode: 'FIREBASE_EMAIL_LINK',
      providerMode: 'FIREBASE_LIVE',
    };
  }

  async checkEmailVerified(email) {
    const normalizedEmail = String(email || '').trim().toLowerCase();
    const idToken = await this._obtainIdToken(normalizedEmail, { allowCreate: false });
    const fbUser = await this._lookupUser(idToken);
    return {
      verified: Boolean(fbUser.emailVerified === true),
      email: String(fbUser.email || normalizedEmail).trim().toLowerCase(),
    };
  }
}

module.exports = new FirebaseAuthProvider();
