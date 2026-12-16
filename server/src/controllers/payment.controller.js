const paymentService = require('../services/payment.service');

class PaymentController {
  async listCards(req, res, next) {
    try {
      const cards = await paymentService.listCards(req.user.userId);
      res.status(200).json({
        success: true,
        data: { cards },
      });
    } catch (err) {
      next(err);
    }
  }

  async addCard(req, res, next) {
    try {
      const card = await paymentService.addCard(req.user.userId, req.body);
      res.status(201).json({
        success: true,
        data: { card },
      });
    } catch (err) {
      next(err);
    }
  }

  async setDefaultCard(req, res, next) {
    try {
      const card = await paymentService.setDefaultCard(req.user.userId, req.params.cardId);
      res.status(200).json({
        success: true,
        data: { card },
      });
    } catch (err) {
      next(err);
    }
  }

  async removeCard(req, res, next) {
    try {
      const result = await paymentService.removeCard(req.user.userId, req.params.cardId);
      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  async listTransactions(req, res, next) {
    try {
      const transactions = await paymentService.listTransactions(req.user.userId);
      res.status(200).json({
        success: true,
        data: { transactions },
      });
    } catch (err) {
      next(err);
    }
  }

  async createIntent(req, res, next) {
    try {
      const ipAddress =
        req.headers['x-forwarded-for'] || req.ip || req.socket?.remoteAddress || '127.0.0.1';
      const paymentIntent = await paymentService.createPaymentIntent({
        ...req.body,
        ipAddress,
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

  async verifyVnpayReturn(req, res, next) {
    try {
      const params = req.body && Object.keys(req.body).length > 0 ? req.body : req.query;
      const receipt = await paymentService.verifyVnpayReturn(params);
      res.status(200).json({
        success: true,
        data: { receipt },
      });
    } catch (err) {
      next(err);
    }
  }

  async getCapabilities(req, res, next) {
    try {
      const data = paymentService.getCapabilities();
      res.status(200).json({
        success: true,
        data,
      });
    } catch (err) {
      next(err);
    }
  }

  async handleVnpayIpn(req, res, next) {
    try {
      const result = await paymentService.handleVnpayIpn(req.query);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  }

  async handleWebhook(req, res, next) {
    try {
      const signature =
        req.headers['x-nomadix-signature'] ||
        req.headers['stripe-signature'] ||
        req.body?.signature ||
        '';
      const data = await paymentService.handleWebhook({
        provider: req.body?.provider || 'STRIPE',
        eventType: req.body?.eventType || req.body?.type || '',
        transactionReference: req.body?.transactionReference,
        signature,
        payload: req.body,
      });
      res.status(200).json({
        success: true,
        data,
      });
    } catch (err) {
      next(err);
    }
  }
}

module.exports = new PaymentController();
