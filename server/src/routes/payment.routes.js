const express = require('express');
const router = express.Router();
const paymentController = require('../controllers/payment.controller');
const { authenticate } = require('../middlewares/auth.middleware');

router.get('/capabilities', authenticate, (req, res, next) =>
  paymentController.getCapabilities(req, res, next)
);

router.get('/cards', authenticate, (req, res, next) =>
  paymentController.listCards(req, res, next)
);

router.post('/cards', authenticate, (req, res, next) =>
  paymentController.addCard(req, res, next)
);

router.patch('/cards/:cardId/default', authenticate, (req, res, next) =>
  paymentController.setDefaultCard(req, res, next)
);

router.delete('/cards/:cardId', authenticate, (req, res, next) =>
  paymentController.removeCard(req, res, next)
);

router.get('/transactions', authenticate, (req, res, next) =>
  paymentController.listTransactions(req, res, next)
);

router.post('/create-intent', authenticate, (req, res, next) =>
  paymentController.createIntent(req, res, next)
);

router.post('/verify', authenticate, (req, res, next) =>
  paymentController.verifyPayment(req, res, next)
);

router.post('/vnpay/verify-return', authenticate, (req, res, next) =>
  paymentController.verifyVnpayReturn(req, res, next)
);

// VNPay Server-to-Server IPN (GET query params with HMAC-SHA512 vnp_SecureHash)
router.get('/webhook', (req, res, next) =>
  paymentController.handleVnpayIpn(req, res, next)
);

// Stripe / MoMo POST Webhook
router.post('/webhook', (req, res, next) =>
  paymentController.handleWebhook(req, res, next)
);

module.exports = router;
