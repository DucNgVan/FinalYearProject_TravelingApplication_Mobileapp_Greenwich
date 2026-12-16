const crypto = require('crypto');

function sanitizeCardDigits(cardNumber = '') {
  return String(cardNumber || '').replace(/\D/g, '');
}

/**
 * ISO/IEC 7812 Luhn checksum validation for 13-19 digit PANs
 */
function isValidLuhn(cardNumber = '') {
  const digits = sanitizeCardDigits(cardNumber);
  if (digits.length < 13 || digits.length > 19) return false;
  if (/^0+$/.test(digits)) return false;

  let sum = 0;
  let shouldDouble = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let d = Number(digits[i]);
    if (shouldDouble) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

function detectCardBrand(cardNumber = '') {
  const digits = sanitizeCardDigits(cardNumber);
  if (/^4/.test(digits)) return 'VISA';
  if (/^(5[1-5]|2[2-7])/.test(digits)) return 'MASTERCARD';
  if (/^35(2[89]|[3-8][0-9])/.test(digits)) return 'JCB';
  if (/^9704/.test(digits)) return 'NAPAS';
  if (/^3[47]/.test(digits)) return 'AMEX';
  return 'GENERIC';
}

function parseAndValidateExpiry(expiryDate = '', now = new Date()) {
  const raw = String(expiryDate || '').trim();
  const match = raw.match(/^(\d{1,2})\s*\/\s*(\d{2}|\d{4})$/);
  if (!match) {
    return { valid: false, code: 'INVALID_EXPIRY_DATE', message: 'Expiry date must use MM/YY format' };
  }

  const expMonth = Number(match[1]);
  let expYear = Number(match[2]);
  if (match[2].length === 2) {
    expYear += 2000;
  }

  if (!Number.isInteger(expMonth) || expMonth < 1 || expMonth > 12) {
    return { valid: false, code: 'INVALID_EXPIRY_DATE', message: 'Expiry month must be between 01 and 12' };
  }

  const currentYear = now.getUTCFullYear();
  const currentMonth = now.getUTCMonth() + 1;
  if (expYear < currentYear || (expYear === currentYear && expMonth < currentMonth)) {
    return { valid: false, code: 'CARD_EXPIRED', message: 'This payment card has expired' };
  }

  const formatted = `${String(expMonth).padStart(2, '0')}/${String(expYear).slice(-2)}`;
  return { valid: true, expMonth, expYear, formatted };
}

function computeCardFingerprint(userId, cardNumber) {
  const digits = sanitizeCardDigits(cardNumber);
  const secret = String(
    process.env.CARD_FINGERPRINT_SECRET ||
      process.env.JWT_ACCESS_SECRET ||
      'nomadix_card_fingerprint_secret'
  );
  return crypto
    .createHmac('sha256', secret)
    .update(`${String(userId || '')}:${digits}`)
    .digest('hex');
}

function generatePaymentToken() {
  return `tok_nx_${crypto.randomBytes(16).toString('hex')}`;
}

module.exports = {
  sanitizeCardDigits,
  isValidLuhn,
  detectCardBrand,
  parseAndValidateExpiry,
  computeCardFingerprint,
  generatePaymentToken,
};
