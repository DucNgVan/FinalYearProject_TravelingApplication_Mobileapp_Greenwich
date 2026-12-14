const crypto = require('crypto');
const paymentProvider = require('../providers/payment.provider');

const ALLOWED_METHODS = ['STRIPE', 'VNPAY', 'MOMO', 'CREDIT_CARD'];

class PaymentService {
  constructor() {
    this.intents = new Map();
  }

  async createPaymentIntent({
    userId,
    bookingType = 'FLIGHT',
    amount,
    currency = 'VND',
    paymentMethod = 'STRIPE',
    cardLast4 = null,
    description = 'Nomadix Travel Booking',
  }) {
    const numAmount = Number(amount);
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      const err = new Error('Payment amount must be greater than zero');
      err.code = 'INVALID_PAYMENT_AMOUNT';
      err.statusCode = 400;
      throw err;
    }

    const normalizedMethod = String(paymentMethod || '').toUpperCase();
    if (!ALLOWED_METHODS.includes(normalizedMethod)) {
      const err = new Error(`Unsupported payment method: ${paymentMethod}`);
      err.code = 'UNSUPPORTED_PAYMENT_METHOD';
      err.statusCode = 400;
      throw err;
    }

    const cleanCardLast4 = cardLast4 ? String(cardLast4).replace(/\D/g, '').slice(-4) : '';
    if ((normalizedMethod === 'CREDIT_CARD' || normalizedMethod === 'STRIPE') && cleanCardLast4.length !== 4) {
      const err = new Error('A valid saved payment card is required for card checkout');
      err.code = 'PAYMENT_CARD_REQUIRED';
      err.statusCode = 400;
      throw err;
    }

    const transactionReference = `NX-PAY-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const roundedAmount = Math.round(numAmount * 100) / 100;
    const normalizedCurrency = String(currency || 'VND').toUpperCase();

    const gatewayRes = await paymentProvider.createGatewayIntent({
      paymentMethod: normalizedMethod,
      amount: roundedAmount,
      currency: normalizedCurrency,
      transactionReference,
      description,
    });

    const intent = {
      id: crypto.randomUUID(),
      transactionReference,
      userId,
      bookingType,
      amount: roundedAmount,
      currency: normalizedCurrency,
      paymentMethod: normalizedMethod,
      cardLast4: cleanCardLast4 || null,
      description,
      providerMode: gatewayRes.providerMode || 'SANDBOX',
      gatewayTransactionId: gatewayRes.gatewayTransactionId || transactionReference,
      clientSecret: gatewayRes.clientSecret,
      checkoutUrl: gatewayRes.checkoutUrl,
      status: 'REQUIRES_CONFIRMATION',
      createdAt: new Date().toISOString(),
      paidAt: null,
    };

    this.intents.set(transactionReference, intent);
    return intent;
  }

  getCapabilities() {
    return paymentProvider.getCapabilities();
  }

  async handleWebhook({ provider = 'STRIPE', eventType, transactionReference, signature, payload }) {
    const valid = paymentProvider.verifyWebhookSignature({
      provider,
      payload,
      signature,
    });

    if (!valid) {
      const err = new Error('Invalid payment webhook signature');
      err.code = 'INVALID_WEBHOOK_SIGNATURE';
      err.statusCode = 401;
      throw err;
    }

    const normalizedEvent = String(eventType || '').toLowerCase();
    if (
      normalizedEvent.includes('succeeded') ||
      normalizedEvent.includes('paid') ||
      normalizedEvent.includes('success')
    ) {
      const receipt = await this.verifyPayment({ transactionReference });
      return { handled: true, eventType, receipt };
    }

    return { handled: true, eventType, receipt: null };
  }

  async verifyPayment({ transactionReference }) {
    if (!transactionReference || !this.intents.has(transactionReference)) {
      const err = new Error('Payment transaction reference not found');
      err.code = 'PAYMENT_NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }

    const intent = this.intents.get(transactionReference);
    intent.status = 'SUCCESS';
    intent.paidAt = intent.paidAt || new Date().toISOString();
    return {
      transactionReference: intent.transactionReference,
      bookingType: intent.bookingType,
      amount: intent.amount,
      currency: intent.currency,
      paymentMethod: intent.paymentMethod,
      cardLast4: intent.cardLast4,
      status: intent.status,
      paidAt: intent.paidAt,
    };
  }
}

module.exports = new PaymentService();
