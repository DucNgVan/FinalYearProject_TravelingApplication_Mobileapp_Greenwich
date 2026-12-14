const crypto = require('crypto');

const ZERO_DECIMAL_CURRENCIES = new Set(['VND', 'JPY', 'KRW']);

function formatVnpDate(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return (
    date.getFullYear() +
    pad(date.getMonth() + 1) +
    pad(date.getDate()) +
    pad(date.getHours()) +
    pad(date.getMinutes()) +
    pad(date.getSeconds())
  );
}

class PaymentProvider {
  isStripeLive() {
    return Boolean(process.env.STRIPE_SECRET_KEY);
  }

  isVnpayLive() {
    return Boolean(process.env.VNPAY_TMN_CODE && process.env.VNPAY_HASH_SECRET);
  }

  isMomoLive() {
    return Boolean(
      process.env.MOMO_PARTNER_CODE &&
        process.env.MOMO_ACCESS_KEY &&
        process.env.MOMO_SECRET_KEY
    );
  }

  getCapabilities() {
    return {
      gateways: {
        STRIPE: {
          mode: this.isStripeLive() ? 'LIVE' : 'SANDBOX',
          webhookConfigured: Boolean(process.env.STRIPE_WEBHOOK_SECRET),
        },
        CREDIT_CARD: {
          mode: this.isStripeLive() ? 'LIVE' : 'SANDBOX',
          tokenizedOnly: true,
        },
        VNPAY: {
          mode: this.isVnpayLive() ? 'LIVE' : 'SANDBOX',
          signatureAlgorithm: 'HMAC-SHA512',
        },
        MOMO: {
          mode: this.isMomoLive() ? 'LIVE' : 'SANDBOX',
          signatureAlgorithm: 'HMAC-SHA256',
        },
      },
    };
  }

  async createGatewayIntent({
    paymentMethod,
    amount,
    currency = 'VND',
    transactionReference,
    description = 'Nomadix Travel Booking',
    returnUrl = process.env.PAYMENT_RETURN_URL || 'https://nomadix.app/payment/return',
    ipAddress = '127.0.0.1',
  }) {
    const method = String(paymentMethod || 'STRIPE').toUpperCase();
    const curr = String(currency || 'VND').toUpperCase();

    if ((method === 'STRIPE' || method === 'CREDIT_CARD') && this.isStripeLive()) {
      const stripeAmount = ZERO_DECIMAL_CURRENCIES.has(curr)
        ? Math.round(Number(amount))
        : Math.round(Number(amount) * 100);
      const bodyParams = new URLSearchParams({
        amount: String(stripeAmount),
        currency: curr.toLowerCase(),
        description,
        'metadata[transactionReference]': transactionReference,
      });

      const response = await fetch('https://api.stripe.com/v1/payment_intents', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: bodyParams.toString(),
      });

      if (!response.ok) {
        const text = typeof response.text === 'function' ? await response.text() : '';
        throw new Error(`Stripe PaymentIntent failed (${response.status}): ${text}`);
      }

      const data = await response.json();
      return {
        providerMode: 'LIVE',
        gatewayTransactionId: data.id,
        clientSecret: data.client_secret,
        checkoutUrl: null,
      };
    }

    if (method === 'VNPAY' && this.isVnpayLive()) {
      const baseUrl =
        process.env.VNPAY_URL || 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html';
      const vnpParams = {
        vnp_Version: '2.1.0',
        vnp_Command: 'pay',
        vnp_TmnCode: process.env.VNPAY_TMN_CODE,
        vnp_Amount: String(Math.round(Number(amount) * 100)),
        vnp_CurrCode: 'VND',
        vnp_TxnRef: transactionReference,
        vnp_OrderInfo: description,
        vnp_OrderType: 'travel',
        vnp_Locale: 'vn',
        vnp_ReturnUrl: returnUrl,
        vnp_IpAddr: ipAddress,
        vnp_CreateDate: formatVnpDate(),
      };

      const sortedKeys = Object.keys(vnpParams).sort();
      const signData = sortedKeys
        .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(vnpParams[k]).replace(/%20/g, '+')}`)
        .join('&');

      const secureHash = crypto
        .createHmac('sha512', process.env.VNPAY_HASH_SECRET)
        .update(Buffer.from(signData, 'utf-8'))
        .digest('hex');

      return {
        providerMode: 'LIVE',
        gatewayTransactionId: transactionReference,
        clientSecret: null,
        checkoutUrl: `${baseUrl}?${signData}&vnp_SecureHash=${secureHash}`,
      };
    }

    if (method === 'MOMO' && this.isMomoLive()) {
      const partnerCode = process.env.MOMO_PARTNER_CODE;
      const accessKey = process.env.MOMO_ACCESS_KEY;
      const secretKey = process.env.MOMO_SECRET_KEY;
      const endpoint =
        process.env.MOMO_API_URL || 'https://test-payment.momo.vn/v2/gateway/api/create';
      const ipnUrl = process.env.MOMO_IPN_URL || 'https://nomadix.app/api/v1/payments/webhook';
      const requestType = 'captureWallet';
      const extraData = '';
      const momoAmount = String(Math.round(Number(amount)));

      const rawSignature = [
        `accessKey=${accessKey}`,
        `amount=${momoAmount}`,
        `extraData=${extraData}`,
        `ipnUrl=${ipnUrl}`,
        `orderId=${transactionReference}`,
        `orderInfo=${description}`,
        `partnerCode=${partnerCode}`,
        `redirectUrl=${returnUrl}`,
        `requestId=${transactionReference}`,
        `requestType=${requestType}`,
      ].join('&');

      const signature = crypto
        .createHmac('sha256', secretKey)
        .update(rawSignature)
        .digest('hex');

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          partnerCode,
          accessKey,
          requestId: transactionReference,
          amount: momoAmount,
          orderId: transactionReference,
          orderInfo: description,
          redirectUrl: returnUrl,
          ipnUrl,
          extraData,
          requestType,
          signature,
          lang: 'en',
        }),
      });

      if (!response.ok) {
        const text = typeof response.text === 'function' ? await response.text() : '';
        throw new Error(`MoMo gateway failed (${response.status}): ${text}`);
      }

      const data = await response.json();
      return {
        providerMode: 'LIVE',
        gatewayTransactionId: data.requestId || transactionReference,
        clientSecret: null,
        checkoutUrl:
          data.payUrl || `https://pay.nomadix.app/gateway/momo/${transactionReference}`,
      };
    }

    return {
      providerMode: 'SANDBOX',
      gatewayTransactionId: transactionReference,
      clientSecret: `pi_${crypto.randomBytes(12).toString('hex')}_secret_${crypto.randomBytes(8).toString('hex')}`,
      checkoutUrl:
        method === 'VNPAY' || method === 'MOMO'
          ? `https://pay.nomadix.app/gateway/${method.toLowerCase()}/${transactionReference}`
          : null,
    };
  }

  verifyWebhookSignature({ provider = 'STRIPE', payload, signature }) {
    const normalized = String(provider || 'STRIPE').toUpperCase();
    const secretMap = {
      STRIPE: process.env.STRIPE_WEBHOOK_SECRET || process.env.PAYMENT_WEBHOOK_SECRET,
      VNPAY: process.env.VNPAY_HASH_SECRET || process.env.PAYMENT_WEBHOOK_SECRET,
      MOMO: process.env.MOMO_SECRET_KEY || process.env.PAYMENT_WEBHOOK_SECRET,
    };
    const secret = secretMap[normalized] || process.env.PAYMENT_WEBHOOK_SECRET;
    if (!secret || !signature) return false;

    const rawBody = typeof payload === 'string' ? payload : JSON.stringify(payload || {});
    const algo = normalized === 'VNPAY' ? 'sha512' : 'sha256';
    const expected = crypto.createHmac(algo, secret).update(rawBody).digest('hex');

    const sigBuf = Buffer.from(String(signature).trim(), 'utf8');
    const expBuf = Buffer.from(expected, 'utf8');
    if (sigBuf.length !== expBuf.length) return false;
    return crypto.timingSafeEqual(sigBuf, expBuf);
  }
}

module.exports = new PaymentProvider();
