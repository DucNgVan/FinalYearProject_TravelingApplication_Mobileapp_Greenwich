import { create } from 'zustand';
import apiClient from '../api/client';

/**
 * Payment Cards Store for Nomadix
 * Supports card validation, formatting, brand detection, and default selection
 */
export const usePaymentStore = create((set, get) => ({
  cards: [],
  selectedCardId: null,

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

  formatCardNumber: (value = '') => {
    const clean = value.replace(/\D/g, '').slice(0, 16);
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

  addCard: ({ cardNumber, cardHolder, expiryDate, cvv, isDefault = false }) => {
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
      gradient: brand === 'VISA' 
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

  setDefaultCard: (id) => {
    set((state) => ({
      cards: state.cards.map((c) => ({
        ...c,
        isDefault: c.id === id,
      })),
      selectedCardId: id,
    }));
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

  processCheckoutPayment: async ({ bookingType = 'FLIGHT', amount, currency = 'VND', paymentMethod = 'CREDIT_CARD', cardLast4 = null, description }) => {
    const defaultCard = get().getDefaultCard();
    const resolvedLast4 = cardLast4 || defaultCard?.last4 || defaultCard?.rawNumber || null;

    if ((paymentMethod === 'CREDIT_CARD' || paymentMethod === 'STRIPE') && !resolvedLast4) {
      throw new Error('Please add a payment card before completing checkout.');
    }

    const intentRes = await apiClient.post('/payments/create-intent', {
      bookingType,
      amount,
      currency,
      paymentMethod,
      cardLast4: resolvedLast4,
      description,
    });
    const intent = intentRes?.paymentIntent || intentRes;
    if (intent?.transactionReference) {
      const verifyRes = await apiClient.post('/payments/verify', {
        transactionReference: intent.transactionReference,
      });
      return verifyRes?.receipt || verifyRes;
    }
    return intent;
  },

  resetPayments: () => set({ cards: [], savedCards: [], selectedCardId: null }),
}));
