const crypto = require('crypto');
const paymentProvider = require('../providers/payment.provider');
const paymentRepository = require('../repositories/payment.repository');
const {
  sanitizeCardDigits,
  isValidLuhn,
  detectCardBrand,
  parseAndValidateExpiry,
  computeCardFingerprint,
  generatePaymentToken,
} = require('../utils/card.util');

const ALLOWED_METHODS = ['STRIPE', 'VNPAY', 'MOMO', 'CREDIT_CARD'];

class PaymentService {
  constructor() {
    this.intents = new Map();
  }

  async listCards(userId) {
    return paymentRepository.listCardsByUser(userId);
  }

  async addCard(userId, { cardNumber, holderName, cardHolder, expiryDate, expiry, isDefault = false }) {
    // Strictly ignore & never persist prohibited PCI-DSS fields (cvv/cvc/pin/full PAN)
    const digits = sanitizeCardDigits(cardNumber);
    if (!isValidLuhn(digits)) {
      const err = new Error('Invalid card number (failed Luhn checksum verification)');
      err.code = 'INVALID_CARD_NUMBER';
      err.statusCode = 400;
      throw err;
    }

    const resolvedHolder = String(holderName || cardHolder || '').trim();
    if (resolvedHolder.length < 2) {
      const err = new Error('Cardholder name is required');
      err.code = 'INVALID_CARD_HOLDER';
      err.statusCode = 400;
      throw err;
    }

    const expiryCheck = parseAndValidateExpiry(expiryDate || expiry);
    if (!expiryCheck.valid) {
      const err = new Error(expiryCheck.message);
      err.code = expiryCheck.code;
      err.statusCode = 400;
      throw err;
    }

    const cardFingerprint = computeCardFingerprint(userId, digits);
    const existing = await paymentRepository.findCardByFingerprint(userId, cardFingerprint);
    if (existing) {
      const err = new Error('This card is already saved to your account');
      err.code = 'CARD_ALREADY_EXISTS';
      err.statusCode = 409;
      throw err;
    }

    const brand = detectCardBrand(digits);
    const last4 = digits.slice(-4);
    const paymentToken = generatePaymentToken();

    return paymentRepository.createCard({
      userId,
      paymentToken,
      cardFingerprint,
      brand,
      last4,
      expMonth: expiryCheck.expMonth,
      expYear: expiryCheck.expYear,
      holderName: resolvedHolder.toUpperCase(),
      provider: 'TOKENIZED_VAULT',
      isDefault: Boolean(isDefault),
    });
  }

  async setDefaultCard(userId, cardId) {
    const updated = await paymentRepository.setDefaultCard(userId, cardId);
    if (!updated) {
      const err = new Error('Payment card not found');
      err.code = 'CARD_NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }
    return updated;
  }

  async removeCard(userId, cardId) {
    const deleted = await paymentRepository.deleteCard(userId, cardId);
    if (!deleted) {
      const err = new Error('Payment card not found');
      err.code = 'CARD_NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }
    return { deleted: true, cardId };
  }

  async listTransactions(userId) {
    return paymentRepository.listReceiptsByUser(userId);
  }

  async createPaymentIntent({
    userId,
    bookingType = 'FLIGHT',
    amount,
    currency = 'VND',
    paymentMethod = 'STRIPE',
    cardLast4 = null,
    description = 'Nomadix Travel Booking',
    returnUrl = null,
    ipAddress = '127.0.0.1',
    locale = 'vn',
    bankCode = null,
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
      returnUrl,
      ipAddress,
      locale,
      bankCode,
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
    await paymentRepository.saveReceipt(intent);
    if (normalizedMethod === 'VNPAY' && intent.providerMode === 'LIVE') {
      console.info(
        `[VNPay] Intent created ref=${transactionReference} type=${bookingType} amount=${roundedAmount} ${normalizedCurrency} mode=LIVE`
      );
    }
    return intent;
  }

  getCapabilities() {
    return paymentProvider.getCapabilities();
  }

  async handleVnpayIpn(queryParams = {}) {
    if (!paymentProvider.verifyVnpayParams(queryParams)) {
      console.info(
        `[VNPay] IPN rejected ref=${String(queryParams.vnp_TxnRef || 'unknown')} reason=INVALID_CHECKSUM`
      );
      return { RspCode: '97', Message: 'Invalid Checksum' };
    }

    const txnRef = String(queryParams.vnp_TxnRef || '').trim();
    const record = (await paymentRepository.findReceiptByRef(txnRef)) || this.intents.get(txnRef);
    if (!record) {
      return { RspCode: '01', Message: 'Order Not Found' };
    }

    const expectedVnpAmount = Math.round(Number(record.amount) * 100);
    const receivedVnpAmount = Number(queryParams.vnp_Amount);
    if (Number.isFinite(receivedVnpAmount) && receivedVnpAmount !== expectedVnpAmount) {
      return { RspCode: '04', Message: 'Invalid Amount' };
    }

    if (record.status === 'SUCCESS') {
      return { RspCode: '02', Message: 'Order already confirmed' };
    }

    const responseCode = String(queryParams.vnp_ResponseCode || '');
    const txnStatus = String(queryParams.vnp_TransactionStatus || responseCode);
    const isSuccess = responseCode === '00' && txnStatus === '00';
    const nextStatus = isSuccess ? 'SUCCESS' : 'FAILED';
    const paidAt = isSuccess ? new Date().toISOString() : null;

    await paymentRepository.updateReceiptStatus(txnRef, {
      status: nextStatus,
      gatewayTransactionId: queryParams.vnp_TransactionNo || record.gatewayTransactionId,
      gatewayResponse: queryParams,
      paidAt,
    });
    if (this.intents.has(txnRef)) {
      const mem = this.intents.get(txnRef);
      mem.status = nextStatus;
      mem.paidAt = paidAt || mem.paidAt;
    }

    console.info(
      `[VNPay] IPN ${nextStatus} ref=${txnRef} code=${responseCode} bank=${queryParams.vnp_BankCode || 'N/A'} vnpTxn=${queryParams.vnp_TransactionNo || 'N/A'}`
    );

    return { RspCode: '00', Message: 'Confirm Success' };
  }

  async verifyVnpayReturn(queryParams = {}) {
    if (!paymentProvider.verifyVnpayParams(queryParams)) {
      console.info(
        `[VNPay] Return rejected ref=${String(queryParams.vnp_TxnRef || 'unknown')} reason=INVALID_SIGNATURE`
      );
      const err = new Error('Invalid VNPay payment signature');
      err.code = 'INVALID_VNPAY_SIGNATURE';
      err.statusCode = 401;
      throw err;
    }

    const txnRef = String(queryParams.vnp_TxnRef || '').trim();
    const record = (await paymentRepository.findReceiptByRef(txnRef)) || this.intents.get(txnRef);
    if (!record) {
      const err = new Error('Payment transaction reference not found');
      err.code = 'PAYMENT_NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }

    const responseCode = String(queryParams.vnp_ResponseCode || '');
    if (responseCode !== '00') {
      await paymentRepository.updateReceiptStatus(txnRef, {
        status: 'FAILED',
        gatewayTransactionId: queryParams.vnp_TransactionNo || record.gatewayTransactionId,
        gatewayResponse: queryParams,
      });
      console.info(
        `[VNPay] Return FAILED ref=${txnRef} code=${responseCode} bank=${queryParams.vnp_BankCode || 'N/A'}`
      );
      const err = new Error(
        responseCode === '24'
          ? 'VNPay payment was cancelled by the user.'
          : `VNPay payment failed (Code ${responseCode}).`
      );
      err.code = 'VNPAY_PAYMENT_FAILED';
      err.statusCode = 400;
      throw err;
    }

    const paidAt = record.paidAt || new Date().toISOString();
    const updated =
      (await paymentRepository.updateReceiptStatus(txnRef, {
        status: 'SUCCESS',
        gatewayTransactionId: queryParams.vnp_TransactionNo || record.gatewayTransactionId,
        gatewayResponse: queryParams,
        paidAt,
      })) || { ...record, status: 'SUCCESS', paidAt };

    if (this.intents.has(txnRef)) {
      const mem = this.intents.get(txnRef);
      mem.status = 'SUCCESS';
      mem.paidAt = paidAt;
    }

    console.info(
      `[VNPay] Return SUCCESS ref=${txnRef} amount=${updated.amount} ${updated.currency} bank=${queryParams.vnp_BankCode || 'N/A'} vnpTxn=${queryParams.vnp_TransactionNo || 'N/A'}`
    );

    return {
      transactionReference: updated.transactionReference,
      bookingType: updated.bookingType,
      amount: updated.amount,
      currency: updated.currency,
      paymentMethod: updated.paymentMethod,
      cardLast4: updated.cardLast4,
      gatewayTransactionId: updated.gatewayTransactionId,
      bankCode: queryParams.vnp_BankCode || null,
      status: 'SUCCESS',
      paidAt: updated.paidAt,
    };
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
      const receipt = await this.verifyPayment({
        transactionReference,
        allowVerifiedWebhook: true,
      });
      return { handled: true, eventType, receipt };
    }

    return { handled: true, eventType, receipt: null };
  }

  async verifyPayment({ transactionReference, allowVerifiedWebhook = false }) {
    const record =
      (await paymentRepository.findReceiptByRef(transactionReference)) ||
      this.intents.get(transactionReference);

    if (!transactionReference || !record) {
      const err = new Error('Payment transaction reference not found');
      err.code = 'PAYMENT_NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }

    if (
      !allowVerifiedWebhook &&
      record.paymentMethod === 'VNPAY' &&
      record.providerMode === 'LIVE' &&
      record.status !== 'SUCCESS'
    ) {
      const err = new Error(
        'Live VNPay transactions require HMAC-SHA512 verification via VNPay return or IPN.'
      );
      err.code = 'VNPAY_SIGNATURE_REQUIRED';
      err.statusCode = 403;
      throw err;
    }

    const paidAt = record.paidAt || new Date().toISOString();
    await paymentRepository.updateReceiptStatus(transactionReference, {
      status: 'SUCCESS',
      paidAt,
    });
    if (this.intents.has(transactionReference)) {
      const mem = this.intents.get(transactionReference);
      mem.status = 'SUCCESS';
      mem.paidAt = paidAt;
    }

    return {
      transactionReference: record.transactionReference,
      bookingType: record.bookingType,
      amount: record.amount,
      currency: record.currency,
      paymentMethod: record.paymentMethod,
      cardLast4: record.cardLast4,
      status: 'SUCCESS',
      paidAt,
    };
  }
}

module.exports = new PaymentService();
