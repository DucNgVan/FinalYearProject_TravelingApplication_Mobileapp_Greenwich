const express = require('express');
const router = express.Router();
const authController = require('../controllers/auth.controller');
const { authenticate } = require('../middlewares/auth.middleware');
const {
  validate,
  registerSchema,
  loginSchema,
  refreshTokenSchema,
  googleAuthSchema,
  updateProfileSchema,
  sendOtpSchema,
  verifyOtpSchema,
  emailVerificationSchema,
  forgotPasswordRequestSchema,
  forgotPasswordVerifySchema,
  forgotPasswordResetSchema,
} = require('../middlewares/validate.middleware');

router.post('/send-otp', validate(sendOtpSchema), (req, res, next) => {
  authController.sendOtp(req, res, next);
});

router.post('/verify-otp', validate(verifyOtpSchema), (req, res, next) => {
  authController.verifyOtp(req, res, next);
});

router.post('/email-verification/send', validate(emailVerificationSchema), (req, res, next) => {
  authController.sendEmailVerification(req, res, next);
});

router.post('/email-verification/verify', validate(emailVerificationSchema), (req, res, next) => {
  authController.verifyEmailVerification(req, res, next);
});

router.post('/register', validate(registerSchema), (req, res, next) => {
  authController.register(req, res, next);
});

router.post('/login', validate(loginSchema), (req, res, next) => {
  authController.login(req, res, next);
});

router.post('/refresh', validate(refreshTokenSchema), (req, res, next) => {
  authController.refreshToken(req, res, next);
});

router.get('/google/config', (req, res) => {
  const clientId = String(process.env.GOOGLE_WEB_CLIENT_ID || '').trim();
  const webOrigin = String(process.env.WEB_APP_URL || 'http://localhost:5173')
    .trim()
    .replace(/\/+$/, '');
  const redirectUri = `${webOrigin}/auth/google/callback`;
  return res.status(200).json({
    success: true,
    data: {
      clientId,
      redirectUri,
      configured: Boolean(clientId),
    },
  });
});

router.post('/google', validate(googleAuthSchema), (req, res, next) => {
  authController.googleAuth(req, res, next);
});

router.get('/google/callback', (req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Content-Security-Policy', "default-src 'self' 'unsafe-inline';");
  return res.status(200).send(`<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Nomadix — Completing Google Sign-In</title>
</head>
<body style="font-family:-apple-system,sans-serif;background:#0E1B2C;color:#fff;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;">
  <div style="text-align:center;padding:24px;">
    <h2 style="margin:0 0 8px;">Signing in to Nomadix...</h2>
    <p style="opacity:0.75;font-size:14px;">Returning to app automatically.</p>
  </div>
  <script>
    (function () {
      var hash = window.location.hash || '';
      var search = window.location.search || '';
      var params = new URLSearchParams(hash.replace(/^#/, '') || search.replace(/^\\?/, ''));
      var rawState = params.get('state');
      var target = 'nomadix://oauthredirect';
      if (rawState) {
        try {
          var decoded = decodeURIComponent(rawState);
          if (/^(exp|exps|nomadix):\\/\\//i.test(decoded)) {
            target = decoded;
          }
        } catch (e) {}
      }
      var sep = hash ? '' : (search ? '' : '');
      window.location.replace(target + (hash || search));
    })();
  </script>
</body>
</html>`);
});

router.get('/me', authenticate, (req, res, next) => {
  authController.getMe(req, res, next);
});

router.put('/profile', authenticate, validate(updateProfileSchema), (req, res, next) => {
  authController.updateProfile(req, res, next);
});

router.post(
  '/forgot-password/request',
  validate(forgotPasswordRequestSchema),
  (req, res, next) => authController.requestPasswordReset(req, res, next)
);

router.post(
  '/forgot-password/verify',
  validate(forgotPasswordVerifySchema),
  (req, res, next) => authController.verifyPasswordResetOtp(req, res, next)
);

router.post(
  '/forgot-password/reset',
  validate(forgotPasswordResetSchema),
  (req, res, next) => authController.resetPassword(req, res, next)
);

module.exports = router;
