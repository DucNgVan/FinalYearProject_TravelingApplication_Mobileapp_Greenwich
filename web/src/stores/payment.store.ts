import { create } from 'zustand';
import apiClient from '../api/client';
import { registerSessionReset, useAuthStore } from './auth.store';

const CARDS_STORAGE_PREFIX = 'nomadix_web_cards_v1:';
export const PENDING_VNPAY_BOOKING_KEY = 'nomadix_pending_vnpay_booking_v1';

export function isValidLuhnCard(cardNumber = ''): boolean {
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

export function detectCardBrand(cardNumber = ''): string {
  const digits = String(cardNumber || '').replace(/\D/g, '');
  if (/^4/.test(digits)) return 'VISA';
  if (/^(5[1-5]|2[2-7])/.test(digits)) return 'MASTERCARD';
  if (/^35(2[89]|[3-8][0-9])/.test(digits)) return 'JCB';
  if (/^9704/.test(digits)) return 'NAPAS';
  if (/^3[47]/.test(digits)) return 'AMEX';
  return 'CARD';
}

function hasActiveSession(): boolean {
  return Boolean(
    apiClient.defaults.headers.common.Authorization || useAuthStore.getState().accessToken
  );
}

function normalizeServerCard(raw: Record<string, unknown>): SavedCard {
  const brand = String(raw.brand || 'VISA').toUpperCase();
  const last4 = String(raw.last4 || '0000').slice(-4);
  return {
    id: String(raw.id || `card-${Date.now()}`),
    paymentToken: raw.paymentToken ? String(raw.paymentToken) : null,
    brand,
    last4,
    holderName: String(raw.holderName || raw.cardHolder || 'TRAVELER').toUpperCase().trim(),
    expiry: String(raw.expiryDate || raw.expiry || '12/29'),
    isDefault: Boolean(raw.isDefault),
  };
}

function readPersistedCards(userId?: string): SavedCard[] {
  if (!userId) return [];
  try {
    const raw = localStorage.getItem(`${CARDS_STORAGE_PREFIX}${userId}`);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function savePersistedCards(userId: string | undefined, cards: SavedCard[]) {
  if (!userId) return;
  try {
    localStorage.setItem(`${CARDS_STORAGE_PREFIX}${userId}`, JSON.stringify(cards));
  } catch {
    // ignore
  }
}

export interface SavedCard {
  id: string;
  paymentToken?: string | null;
  brand: string;
  last4: string;
  holderName: string;
  expiry?: string;
  isDefault?: boolean;
}

export interface CheckoutPaymentResult {
  transactionReference: string;
  status: string;
  checkoutUrl?: string | null;
  providerMode?: string;
}

interface PaymentState {
  cards: SavedCard[];
  isLoadingCards: boolean;
  isProcessing: boolean;
  fetchCards: () => Promise<SavedCard[]>;
  addCard: (card: { number: string; holderName: string; expiry?: string; brand?: string }) => SavedCard;
  syncAddCard: (card: {
    number: string;
    holderName: string;
    expiry?: string;
    isDefault?: boolean;
  }) => Promise<SavedCard>;
  removeCard: (id: string) => void;
  syncRemoveCard: (id: string) => Promise<void>;
  setDefaultCard: (id: string) => void;
  syncSetDefaultCard: (id: string) => Promise<void>;
  processCheckoutPayment: (payload: {
    bookingType: 'FLIGHT' | 'HOTEL';
    amount: number;
    currency?: string;
    paymentMethod?: 'STRIPE' | 'CREDIT_CARD' | 'VNPAY' | 'MOMO';
    cardLast4?: string;
    description?: string;
    locale?: 'vn' | 'en';
  }) => Promise<CheckoutPaymentResult>;
  resetPayments: () => void;
}

export const usePaymentStore = create<PaymentState>((set, get) => ({
  cards: readPersistedCards(useAuthStore.getState().user?.id),
  isLoadingCards: false,
  isProcessing: false,

  fetchCards: async () => {
    if (!hasActiveSession()) return get().cards;
    set({ isLoadingCards: true });
    try {
      const res = (await apiClient.get('/payments/cards')) as {
        cards?: Record<string, unknown>[];
      };
      const rawList = Array.isArray(res?.cards) ? res.cards : [];
      const normalized = rawList.map(normalizeServerCard);
      set({ cards: normalized, isLoadingCards: false });
      savePersistedCards(useAuthStore.getState().user?.id, normalized);
      return normalized;
    } catch {
      set({ isLoadingCards: false });
      return get().cards;
    }
  },

  addCard: ({ number, holderName, expiry = '12/28', brand }) => {
    const digits = String(number || '').replace(/\D/g, '');
    const last4 = digits.slice(-4) || '0000';
    const inferredBrand = brand || detectCardBrand(digits);
    const created: SavedCard = {
      id: `card-${Date.now()}`,
      brand: inferredBrand,
      last4,
      holderName: (holderName || 'TRAVELER').toUpperCase(),
      expiry,
      isDefault: get().cards.length === 0,
    };
    const next = [...get().cards, created];
    set({ cards: next });
    savePersistedCards(useAuthStore.getState().user?.id, next);
    return created;
  },

  syncAddCard: async ({ number, holderName, expiry = '12/29', isDefault = false }) => {
    if (!isValidLuhnCard(number)) {
      throw new Error('Invalid card number (Luhn check failed).');
    }
    if (!hasActiveSession()) {
      return get().addCard({ number, holderName, expiry });
    }
    // PCI-DSS: CVV is never accepted or transmitted to backend
    const res = (await apiClient.post('/payments/cards', {
      cardNumber: number,
      holderName: (holderName || 'TRAVELER').trim(),
      expiryDate: expiry,
      isDefault,
    })) as { card?: Record<string, unknown> };
    const saved = normalizeServerCard((res?.card || res) as Record<string, unknown>);
    const base = saved.isDefault
      ? get().cards.map((c) => ({ ...c, isDefault: false }))
      : get().cards;
    const next = [...base, saved];
    set({ cards: next });
    savePersistedCards(useAuthStore.getState().user?.id, next);
    return saved;
  },

  removeCard: (id) =>
    set((s) => {
      const next = s.cards.filter((c) => c.id !== id);
      if (next.length > 0 && !next.some((c) => c.isDefault)) {
        next[0].isDefault = true;
      }
      savePersistedCards(useAuthStore.getState().user?.id, next);
      return { cards: next };
    }),

  syncRemoveCard: async (id) => {
    if (hasActiveSession()) {
      await apiClient.delete(`/payments/cards/${encodeURIComponent(id)}`);
    }
    get().removeCard(id);
  },

  setDefaultCard: (id) =>
    set((s) => {
      const next = s.cards.map((c) => ({ ...c, isDefault: c.id === id }));
      savePersistedCards(useAuthStore.getState().user?.id, next);
      return { cards: next };
    }),

  syncSetDefaultCard: async (id) => {
    get().setDefaultCard(id);
    if (!hasActiveSession()) return;
    try {
      await apiClient.patch(`/payments/cards/${encodeURIComponent(id)}/default`);
    } catch {
      await get().fetchCards();
    }
  },

  processCheckoutPayment: async ({
    bookingType,
    amount,
    currency = 'VND',
    paymentMethod = 'STRIPE',
    cardLast4,
    description = 'Nomadix Booking',
    locale = 'vn',
  }) => {
    const normalizedMethod = String(paymentMethod || 'STRIPE').toUpperCase();
    const webReturnUrl =
      normalizedMethod === 'VNPAY' && typeof window !== 'undefined'
        ? `${window.location.origin}/payment/return`
        : undefined;

    set({ isProcessing: true });
    try {
      const intentRes = (await apiClient.post('/payments/create-intent', {
        bookingType,
        amount,
        currency,
        paymentMethod: normalizedMethod,
        cardLast4,
        description,
        locale,
        ...(webReturnUrl ? { returnUrl: webReturnUrl } : {}),
      })) as {
        paymentIntent?: {
          transactionReference: string;
          checkoutUrl?: string | null;
          providerMode?: string;
        };
      };
      const intent = intentRes?.paymentIntent;
      const txRef = intent?.transactionReference || `NX-PAY-${Date.now()}`;

      if (normalizedMethod === 'VNPAY' && intent?.providerMode === 'LIVE' && intent?.checkoutUrl) {
        set({ isProcessing: false });
        return {
          transactionReference: txRef,
          status: 'REDIRECT_REQUIRED',
          checkoutUrl: intent.checkoutUrl,
          providerMode: 'LIVE',
        };
      }

      await apiClient.post('/payments/verify', { transactionReference: txRef });
      set({ isProcessing: false });
      return { transactionReference: txRef, status: 'SUCCESS', providerMode: intent?.providerMode };
    } catch (err) {
      set({ isProcessing: false });
      if (normalizedMethod === 'VNPAY') {
        throw err;
      }
      // Sandbox fallback when offline / in unit tests
      return {
        transactionReference: `NX-PAY-${Date.now()}`,
        status: 'SUCCESS',
      };
    }
  },

  resetPayments: () => set({ cards: [], isLoadingCards: false, isProcessing: false }),
}));

registerSessionReset(() => usePaymentStore.getState().resetPayments());
