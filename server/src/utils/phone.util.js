/**
 * Phone Number E.164 Normalization Utility
 * Normalizes local Vietnamese (0xxx -> +84xxx) and international (+CCxxx) numbers
 * into canonical E.164 strings for consistent DB lookup and OTP verification.
 */

function normalizePhoneE164(raw, defaultDialCode = '+84') {
  if (!raw) return '';
  const cleaned = String(raw).trim().replace(/[\s\-().]/g, '');
  if (!cleaned) return '';

  if (cleaned.startsWith('+')) {
    const digits = cleaned.slice(1).replace(/\D/g, '');
    return digits ? `+${digits}` : '';
  }

  if (cleaned.startsWith('00')) {
    const digits = cleaned.slice(2).replace(/\D/g, '');
    return digits ? `+${digits}` : '';
  }

  const digitsOnly = cleaned.replace(/\D/g, '');
  if (!digitsOnly) return '';

  if (digitsOnly.startsWith('0')) {
    const cc = String(defaultDialCode || '+84').replace(/[^\d+]/g, '');
    const ccPrefix = cc.startsWith('+') ? cc : `+${cc}`;
    return `${ccPrefix}${digitsOnly.slice(1)}`;
  }

  // Already starts with country code digits like 84912345678
  if (digitsOnly.startsWith('84') && digitsOnly.length >= 10) {
    return `+${digitsOnly}`;
  }

  return `+${digitsOnly}`;
}

function getPhoneLookupCandidates(raw, defaultDialCode = '+84') {
  const set = new Set();
  const trimmed = String(raw || '').trim();
  if (trimmed) set.add(trimmed);

  const e164 = normalizePhoneE164(trimmed, defaultDialCode);
  if (e164) {
    set.add(e164);
    set.add(e164.slice(1)); // without '+'
    if (e164.startsWith('+84') && e164.length >= 11) {
      set.add(`0${e164.slice(3)}`); // local VN format 0xxx
    }
  }
  return Array.from(set);
}

module.exports = {
  normalizePhoneE164,
  getPhoneLookupCandidates,
};
