import { create } from 'zustand';
import * as WebBrowser from 'expo-web-browser';
import apiClient, { getAuthToken } from '../api/client';

const DEFAULT_WEB_PAYMENT_RETURN_URL = 'https://nomadix-web.onrender.com/payment/return';
const MOBILE_PAYMENT_RETURN_SCHEME = 'nomadix://payment-return';

function normalizeCardFromServer(card = {}) {
  const brand = String(card.brand || 'VISA').toUpperCase();
  const last4 = String(card.last4 || card.rawNumber || '0000').slice(-4);
  const holder = String(card.holderName || card.cardHolder || 'GUEST TRAVELER').toUpperCase().trim();
  const expiry = card.expiryDate || card.expiry || '12/29';
  return {
    id: card.id,
    paymentToken: card.paymentToken || null,
    cardNumber: card.cardNumber || `•••• •••• •••• ${last4}`,
    last4,
    rawNumber: last4,
    cardHolder: holder,
    holderName: holder,
    expiryDate: expiry,
    cardType: `${brand === 'VISA' ? 'Visa' : brand === 'MASTERCARD' ? 'Mastercard' : brand} · Card`,
    brand,
    isDefault: Boolean(card.isDefault),
    usedFor: 'Flights & hotel bookings',
    gradient:
      brand === 'VISA' || brand === 'NAPAS'
        ? ['#0E1B2C', '#14485A', '#0B7A75']
        : ['#2D1B4E', '#4E1B3D', '#B83280'],
  };
}

function parseQueryParamsFromUrl(url = '') {
  const result = {};
  const qIdx = url.indexOf('?');
  if (qIdx === -1) return result;
  const query = url.slice(qIdx + 1).split('#')[0];
  for (const part of query.split('&')) {
    if (!part) continue;
    const eqIdx = part.indexOf('=');
    const rawKey = eqIdx === -1 ? part : part.slice(0, eqIdx);
    const rawVal = eqIdx === -1 ? '' : part.slice(eqIdx + 1);
    if (rawKey) {
      try {
        result[decodeURIComponent(rawKey)] = decodeURIComponent(rawVal.replace(/\+/g, ' '));
      } catch {
        result[rawKey] = rawVal;
      }
    }
  }
  return result;
}

export function isValidLuhnCard(cardNumber = '') {
  const digits = String(cardNumber || '').replace(/\D/g, '');
  if (digits.length < 13 || digits.length > 19 || /^0+$/.test(digits)) return false;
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

/**
 * Payment Cards & Checkout Store for Nomadix
 * Supports PCI-DSS tokenized Supabase sync, Luhn validation, and live VNPay Sandbox Hosted Checkout
 */
export const usePaymentStore = create((set, get) => ({
  cards: [],
  transactions: [],
  selectedCardId: null,
  isLoadingCards: false,

  getDefaultCard: () => {
    const { cards } = get();
    return cards.find((c) => c.isDefault) || cards[0] || null;
  },

  detectCardBrand: (cardNumber = '') => {
    const clean = cardNumber.replace(/\D/g, '');
    if (/^4/.test(clean)) return 'VISA';
    if (/^(5[1-5]|2[2-7])/.test(clean)) return 'MASTERCARD';
    if (/^35(2[89]|[3-8][0-9])/.test(clean)) return 'JCB';
    if (/^9704/.test(clean)) return 'NAPAS';
    if (/^3[47]/.test(clean)) return 'AMEX';
    return 'GENERIC';
  },

  isValidLuhn: (cardNumber = '') => isValidLuhnCard(cardNumber),

  formatCardNumber: (value = '') => {
    const clean = value.replace(/\D/g, '').slice(0, 19);
    const parts = [];
    for (let i = 0; i < clean.length; i += 4) {
      parts.push(clean.substring(i, i + 4));
    }
    return parts.join(' ');
  },

  formatExpiry: (value = '') => {
    const clean = value.replace(/\D/g, '').slice(0, 4);
    if (clean.length >= 3) {
      return `${clean.slice(0, 2)}/${clean.slice(2, 4)}`;
    }
    return clean;
  },

  fetchCards: async () => {
    if (!getAuthToken()) return get().cards;
    set({ isLoadingCards: true });
    try {
      const res = await apiClient.get('/payments/cards');
      const rawCards = Array.isArray(res?.cards) ? res.cards : [];
      const normalized = rawCards.map(normalizeCardFromServer);
      const def = normalized.find((c) => c.isDefault) || normalized[0] || null;
      set({
        cards: normalized,
        selectedCardId: def?.id || null,
        isLoadingCards: false,
      });
      return normalized;
    } catch {
      set({ isLoadingCards: false });
      return get().cards;
    }
  },

  addCard: ({ cardNumber, cardHolder, expiryDate, isDefault = false }) => {
    const cleanNumber = cardNumber.replace(/\D/g, '');
    const last4 = cleanNumber.slice(-4) || '0000';
    const brand = get().detectCardBrand(cardNumber);
    const maskedNumber = `•••• •••• •••• ${last4}`;
    const id = `card-${Date.now()}`;
    const currentCards = get().cards || [];
    const shouldBeDefault = isDefault || currentCards.length === 0;

    const newCard = {
      id,
      cardNumber: maskedNumber,
      last4,
      rawNumber: last4,
      cardHolder: (cardHolder || 'GUEST TRAVELER').toUpperCase().trim(),
      expiryDate: expiryDate || '12/28',
      cardType: `${brand === 'VISA' ? 'Visa' : brand === 'MASTERCARD' ? 'Mastercard' : brand} · Credit`,
      brand,
      isDefault: shouldBeDefault,
      usedFor: 'Flights & hotel bookings',
      gradient:
        brand === 'VISA' || brand === 'NAPAS'
          ? ['#0E1B2C', '#14485A', '#0B7A75']
          : ['#2D1B4E', '#4E1B3D', '#B83280'],
    };

    set((state) => {
      let updatedCards = state.cards;
      if (shouldBeDefault) {
        updatedCards = updatedCards.map((c) => ({ ...c, isDefault: false }));
      }
      return {
        cards: [...updatedCards, newCard],
        selectedCardId: shouldBeDefault ? id : state.selectedCardId,
      };
    });

    return newCard;
  },

  syncAddCard: async ({ cardNumber, cardHolder, expiryDate, isDefault = false }) => {
    // PCI-DSS: CVV is validated locally on screen and NEVER transmitted to backend
    if (!getAuthToken()) {
      return get().addCard({ cardNumber, cardHolder, expiryDate, isDefault });
    }
    const res = await apiClient.post('/payments/cards', {
      cardNumber,
      holderName: cardHolder,
      expiryDate,
      isDefault,
    });
    const saved = normalizeCardFromServer(res?.card || res);
    set((state) => {
      const base = saved.isDefault
        ? state.cards.map((c) => ({ ...c, isDefault: false }))
        : state.cards;
      return {
        cards: [...base, saved],
        selectedCardId: saved.isDefault ? saved.id : state.selectedCardId,
      };
    });
    return saved;
  },

  setDefaultCard: (id) => {
    set((state) => ({
      cards: state.cards.map((c) => ({
        ...c,
        isDefault: c.id === id,
      })),
      selectedCardId: id,
    }));
  },

  syncSetDefaultCard: async (id) => {
    get().setDefaultCard(id);
    if (!getAuthToken()) return;
    try {
      await apiClient.patch(`/payments/cards/${encodeURIComponent(id)}/default`);
    } catch {
      await get().fetchCards();
    }
  },

  removeCard: (id) => {
    set((state) => {
      const remaining = state.cards.filter((c) => c.id !== id);
      if (remaining.length > 0 && !remaining.some((c) => c.isDefault)) {
        remaining[0].isDefault = true;
      }
      return {
        cards: remaining,
        selectedCardId: remaining[0]?.id || null,
      };
    });
  },

  syncRemoveCard: async (id) => {
    if (!getAuthToken()) {
      get().removeCard(id);
      return;
    }
    await apiClient.delete(`/payments/cards/${encodeURIComponent(id)}`);
    get().removeCard(id);
  },

  processCheckoutPayment: async ({
    bookingType = 'FLIGHT',
    amount,
    currency = 'VND',
    paymentMethod = 'CREDIT_CARD',
    cardLast4 = null,
    description,
    locale = 'vn',
  }) => {
    const normalizedMethod = String(paymentMethod || 'CREDIT_CARD').toUpperCase();
    const defaultCard = get().getDefaultCard();
    const resolvedLast4 = cardLast4 || defaultCard?.last4 || defaultCard?.rawNumber || null;

    if ((normalizedMethod === 'CREDIT_CARD' || normalizedMethod === 'STRIPE') && !resolvedLast4) {
      throw new Error('Please add a payment card before completing checkout.');
    }

    const mobileReturnUrl =
      normalizedMethod === 'VNPAY'
        ? `${DEFAULT_WEB_PAYMENT_RETURN_URL}?mobileReturn=${encodeURIComponent(
            MOBILE_PAYMENT_RETURN_SCHEME
          )}`
        : undefined;

    const intentRes = await apiClient.post('/payments/create-intent', {
      bookingType,
      amount,
      currency,
      paymentMethod: normalizedMethod,
      cardLast4: resolvedLast4,
      description,
      locale,
      ...(mobileReturnUrl ? { returnUrl: mobileReturnUrl } : {}),
    });
    const intent = intentRes?.paymentIntent || intentRes;

    // Live VNPay Hosted Payment Page flow via ASWebAuthenticationSession / Chrome Custom Tabs
    if (
      normalizedMethod === 'VNPAY' &&
      intent?.providerMode === 'LIVE' &&
      intent?.checkoutUrl
    ) {
      const browserRes = await WebBrowser.openAuthSessionAsync(
        intent.checkoutUrl,
        MOBILE_PAYMENT_RETURN_SCHEME
      );
      if (!browserRes || browserRes.type !== 'success' || !browserRes.url) {
        const cancelErr = new Error('VNPay payment was cancelled.');
        cancelErr.code = 'PAYMENT_CANCELLED';
        cancelErr.statusCode = 400;
        throw cancelErr;
      }

      const vnpParams = parseQueryParamsFromUrl(browserRes.url);
      const verifyRes = await apiClient.post('/payments/vnpay/verify-return', vnpParams);
      return verifyRes?.receipt || verifyRes;
    }

    if (intent?.transactionReference) {
      const verifyRes = await apiClient.post('/payments/verify', {
        transactionReference: intent.transactionReference,
      });
      return verifyRes?.receipt || verifyRes;
    }
    return intent;
  },

  resetPayments: () => set({ cards: [], transactions: [], savedCards: [], selectedCardId: null }),
}));
