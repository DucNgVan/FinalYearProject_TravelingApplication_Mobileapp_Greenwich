const express = require('express');
const router = express.Router();
const paymentController = require('../controllers/payment.controller');
const { authenticate } = require('../middlewares/auth.middleware');

router.post('/create-intent', authenticate, (req, res, next) =>
  paymentController.createIntent(req, res, next)
);

router.post('/verify', authenticate, (req, res, next) =>
  paymentController.verifyPayment(req, res, next)
);

module.exports = router;
