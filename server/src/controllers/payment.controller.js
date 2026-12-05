const paymentService = require('../services/payment.service');

class PaymentController {
  async createIntent(req, res, next) {
    try {
      const paymentIntent = await paymentService.createPaymentIntent({
        ...req.body,
        userId: req.user?.userId || 'guest',
      });
      res.status(201).json({
        success: true,
        data: { paymentIntent },
      });
    } catch (err) {
      next(err);
    }
  }

  async verifyPayment(req, res, next) {
    try {
      const receipt = await paymentService.verifyPayment({
        transactionReference: req.body.transactionReference,
        userId: req.user?.userId,
      });
      res.status(200).json({
        success: true,
        data: { receipt },
      });
    } catch (err) {
      next(err);
    }
  }
}

module.exports = new PaymentController();
