import { create } from 'zustand';
import apiClient from '../api/client';

const DEFAULT_RATES: Record<string, number> = {
  USD: 1,
  VND: 25450,
  EUR: 0.92,
  GBP: 0.79,
  JPY: 154,
  SGD: 1.34,
  KRW: 1380,
  THB: 34.8,
  AUD: 1.53,
  CHF: 0.88,
};

interface CurrencyState {
  rates: Record<string, number>;
  isLoading: boolean;
  fetchRates: () => Promise<void>;
}

export const useCurrencyStore = create<CurrencyState>((set) => ({
  rates: DEFAULT_RATES,
  isLoading: false,

  fetchRates: async () => {
    set({ isLoading: true });
    try {
      const res = (await apiClient.get('/currency/latest', { params: { base: 'USD' } })) as {
        rates?: Record<string, number>;
      };
      if (res?.rates && typeof res.rates === 'object') {
        set({ rates: { ...DEFAULT_RATES, ...res.rates }, isLoading: false });
        return;
      }
      set({ isLoading: false });
    } catch {
      set({ isLoading: false });
    }
  },
}));
