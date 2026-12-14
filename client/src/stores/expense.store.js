import { create } from 'zustand';
import apiClient from '../api/client';

export const useExpenseStore = create((set, get) => ({
  expenses: [],
  debtSummary: null,
  isLoading: false,
  error: null,

  fetchTripExpenses: async (tripId) => {
    set({ isLoading: true, error: null });
    try {
      const data = await apiClient.get(`/trips/${tripId}/expenses`);
      const expenseList = Array.isArray(data) ? data : (data?.expenses || []);
      set({ expenses: expenseList, isLoading: false });
      return expenseList;
    } catch (err) {
      set({ error: err.message || 'Failed to load expenses', isLoading: false });
      throw err;
    }
  },

  addExpense: async (tripId, expensePayload) => {
    set({ isLoading: true, error: null });
    try {
      const createdExpense = await apiClient.post(`/trips/${tripId}/expenses`, expensePayload);
      set((state) => ({
        expenses: [createdExpense, ...state.expenses],
        isLoading: false,
      }));
      // Auto-refresh debt summary after new expense
      await get().fetchDebtSummary(tripId);
      return createdExpense;
    } catch (err) {
      set({ error: err.message || 'Failed to create expense', isLoading: false });
      throw err;
    }
  },

  fetchDebtSummary: async (tripId) => {
    set({ isLoading: true, error: null });
    try {
      const summary = await apiClient.get(`/trips/${tripId}/debts`);
      set({ debtSummary: summary, isLoading: false });
      return summary;
    } catch (err) {
      set({ error: err.message || 'Failed to calculate debt summary', isLoading: false });
      throw err;
    }
  },

  settleDebt: async (tripId, settlementPayload) => {
    set({ isLoading: true, error: null });
    try {
      const result = await apiClient.post(`/trips/${tripId}/debts/settle`, settlementPayload);
      // Re-fetch updated debt summary after settlement
      await get().fetchDebtSummary(tripId);
      set({ isLoading: false });
      return result;
    } catch (err) {
      set({ error: err.message || 'Failed to settle debt', isLoading: false });
      throw err;
    }
  },

  exportExpenses: async (tripId, format = 'csv') => {
    const normalized = String(format || 'csv').toLowerCase() === 'html' ? 'html' : 'csv';
    try {
      const res = await apiClient.get(`/trips/${tripId}/expenses/export`, {
        params: { format: normalized },
      });
      if (typeof res === 'string') return res;
      if (typeof res?.content === 'string') return res.content;
      if (typeof res?.data === 'string') return res.data;
    } catch {
      // Offline fallback from local Zustand expense snapshot
    }

    const list = get().expenses || [];
    const escapeCsv = (val) => {
      let s = val === null || val === undefined ? '' : String(val);
      if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };

    if (normalized === 'html') {
      const rows = list
        .map((e) => `<tr><td>${e.title || 'Expense'}</td><td>${Number(e.amount || 0)} ${e.currency || 'VND'}</td></tr>`)
        .join('');
      return `<!DOCTYPE html><html><body><h1>Nomadix Offline Expense Summary (${tripId})</h1><table>${rows}</table></body></html>`;
    }

    const lines = ['Title,Category,Payer,Amount,Currency'];
    for (const e of list) {
      lines.push(
        [
          escapeCsv(e.title || 'Expense'),
          escapeCsv(e.category || 'other'),
          escapeCsv(e.payerId || e.paidBy || ''),
          escapeCsv(Number(e.amount || 0)),
          escapeCsv(e.currency || 'VND'),
        ].join(',')
      );
    }
    return lines.join('\n');
  },

  resetExpenses: () => set({ expenses: [], debtSummary: null, isLoading: false, error: null }),
}));
