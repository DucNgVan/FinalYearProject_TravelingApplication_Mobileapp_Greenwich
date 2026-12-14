import { create } from 'zustand';
import apiClient from '../api/client';
import { registerSessionReset } from './auth.store';

export interface TripExpense {
  id: string;
  tripId: string;
  title: string;
  amount: number;
  currency?: string;
  category?: string;
  paidByUserId?: string;
  paidByName?: string;
  splitType?: 'EQUAL' | 'EXACT' | 'ITEMIZED';
  receiptUrl?: string | null;
  createdAt?: string;
}

export interface NetBalance {
  userId: string;
  name: string;
  netBalance: number;
}

export interface SettlementTransfer {
  fromUserId: string;
  fromName: string;
  toUserId: string;
  toName: string;
  amount: number;
}

export interface TripBalanceSummary {
  totalSpend: number;
  netBalances: NetBalance[];
  settlements: SettlementTransfer[];
}

export interface SquadChatMessage {
  id: string;
  tripId: string;
  senderId: string;
  senderName: string;
  senderAvatarUrl?: string | null;
  type: 'TEXT' | 'IMAGE' | 'LOCATION';
  content: string;
  attachment?: {
    url?: string;
    lat?: number;
    lng?: number;
    placeName?: string;
    address?: string;
  } | null;
  createdAt: string;
}

interface ExpenseAndChatState {
  expensesByTrip: Record<string, TripExpense[]>;
  balancesByTrip: Record<string, TripBalanceSummary>;
  messagesByTrip: Record<string, SquadChatMessage[]>;
  isLoading: boolean;
  fetchTripExpenses: (tripId: string) => Promise<TripExpense[]>;
  addTripExpense: (
    tripId: string,
    payload: Record<string, unknown>
  ) => Promise<boolean | { ok: boolean; error?: string }>;
  recordSettlement: (
    tripId: string,
    payload: { fromUserId: string; toUserId: string; amount: number }
  ) => Promise<boolean>;
  exportTripExpenses: (tripId: string, format: 'csv' | 'html') => Promise<boolean>;
  fetchTripChat: (tripId: string) => Promise<SquadChatMessage[]>;
  sendTripMessage: (
    tripId: string,
    payload: {
      type: 'TEXT' | 'IMAGE' | 'LOCATION';
      content: string;
      attachment?: Record<string, unknown> | null;
      fileData?: string;
    }
  ) => Promise<boolean>;
  handleIncomingChatMessage: (tripId: string, msg: SquadChatMessage) => void;
  resetExpensesAndChat: () => void;
}

function triggerBrowserDownload(content: string, filename: string, mime: string) {
  if (typeof window === 'undefined' || typeof Blob === 'undefined') return;
  try {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch {
    // non-fatal in headless jsdom
  }
}

export const useExpenseStore = create<ExpenseAndChatState>((set, get) => ({
  expensesByTrip: {},
  balancesByTrip: {},
  messagesByTrip: {},
  isLoading: false,

  resetExpensesAndChat: () =>
    set({
      expensesByTrip: {},
      balancesByTrip: {},
      messagesByTrip: {},
      isLoading: false,
    }),

  fetchTripExpenses: async (tripId) => {
    set({ isLoading: true });
    try {
      const [expRes, debtRes, planRes] = await Promise.all([
        apiClient.get(`/trips/${encodeURIComponent(tripId)}/expenses`),
        apiClient.get(`/trips/${encodeURIComponent(tripId)}/debts`).catch(() => null),
        apiClient
          .get(`/trips/${encodeURIComponent(tripId)}/debts/settlement-plan`)
          .catch(() => null),
      ]);
      const expData = expRes as unknown;
      const rawList = Array.isArray(expData)
        ? (expData as TripExpense[])
        : Array.isArray((expData as { expenses?: TripExpense[] })?.expenses)
        ? (expData as { expenses: TripExpense[] }).expenses
        : [];
      const debtObj = (debtRes || {}) as Record<string, unknown>;
      const planObj = (planRes || {}) as Record<string, unknown>;
      const totalSpend =
        Number(
          debtObj.totalExpense ??
            debtObj.totalTripExpense ??
            debtObj.totalSpend ??
            debtObj.totalExpenses
        ) || rawList.reduce((acc, e) => acc + Number(e.amount || 0), 0);
      const rawBalances = Array.isArray(debtObj.memberBalances)
        ? debtObj.memberBalances
        : Array.isArray(debtObj.netBalances)
        ? debtObj.netBalances
        : Array.isArray(debtObj.balances)
        ? debtObj.balances
        : [];
      const netBalances: NetBalance[] = (rawBalances as Record<string, unknown>[]).map((b) => ({
        userId: String(b.userId || b.id || ''),
        name: String(b.name || b.fullName || b.userId || 'Member'),
        netBalance: Number(b.netBalance ?? b.balance ?? 0),
      }));

      const rawSettlements = Array.isArray(planObj.settlementPlan)
        ? planObj.settlementPlan
        : Array.isArray(planObj.settlements)
        ? planObj.settlements
        : Array.isArray(planObj.transfers)
        ? planObj.transfers
        : Array.isArray(debtObj.settlementPlan)
        ? debtObj.settlementPlan
        : Array.isArray(debtObj.simplifiedSettlements)
        ? debtObj.simplifiedSettlements
        : Array.isArray(debtObj.settlements)
        ? debtObj.settlements
        : [];
      const settlements: SettlementTransfer[] = (rawSettlements as Record<string, unknown>[]).map(
        (tr) => ({
          fromUserId: String(tr.fromUserId || tr.debtorId || ''),
          fromName: String(tr.fromName || tr.debtorName || tr.debtorId || 'Member'),
          toUserId: String(tr.toUserId || tr.creditorId || ''),
          toName: String(tr.toName || tr.creditorName || tr.creditorId || 'Member'),
          amount: Number(tr.amount || 0),
        })
      );

      set((s) => ({
        isLoading: false,
        expensesByTrip: { ...s.expensesByTrip, [tripId]: rawList },
        balancesByTrip: {
          ...s.balancesByTrip,
          [tripId]: {
            totalSpend,
            netBalances,
            settlements,
          },
        },
      }));
      return rawList;
    } catch {
      set({ isLoading: false });
      return get().expensesByTrip[tripId] || [];
    }
  },

  addTripExpense: async (tripId, payload) => {
    try {
      let receiptUrl = payload.receiptUrl as string | undefined;
      if (payload.receiptFileData) {
        try {
          const up = (await apiClient.post('/social/media/upload', {
            fileData: payload.receiptFileData,
            folder: `nomadix/receipts/${tripId}`,
          })) as { url?: string; mediaUrl?: string };
          receiptUrl = up?.url || up?.mediaUrl;
        } catch {
          // continue without receipt URL if upload offline
        }
      }
      const { receiptFileData: _drop, ...clean } = payload;
      await apiClient.post(`/trips/${encodeURIComponent(tripId)}/expenses`, {
        ...clean,
        ...(receiptUrl ? { receiptUrl } : {}),
      });
      await get().fetchTripExpenses(tripId);
      return { ok: true };
    } catch (err: unknown) {
      const e = err as { message?: string; error?: { message?: string } };
      return {
        ok: false,
        error: e?.message || e?.error?.message || 'Could not save expense. Please check split amounts.',
      };
    }
  },

  recordSettlement: async (tripId, payload) => {
    try {
      await apiClient.post(`/trips/${encodeURIComponent(tripId)}/debts/settle`, {
        debtorId: payload.fromUserId,
        creditorId: payload.toUserId,
        amount: payload.amount,
      });
      await get().fetchTripExpenses(tripId);
      return true;
    } catch {
      return false;
    }
  },

  exportTripExpenses: async (tripId, format) => {
    try {
      const res = await apiClient.get(
        `/trips/${encodeURIComponent(tripId)}/expenses/export`,
        {
          params: { format },
          responseType: 'text',
        }
      );
      const body = typeof res === 'string' ? res : JSON.stringify(res);
      triggerBrowserDownload(
        body,
        `nomadix-expenses-${tripId}.${format}`,
        format === 'csv' ? 'text/csv;charset=utf-8' : 'text/html;charset=utf-8'
      );
      return true;
    } catch {
      // Offline CSV/HTML fallback from local store
      const list = get().expensesByTrip[tripId] || [];
      const rows = [
        'Title,Category,Amount,Currency,Paid By,Date',
        ...list.map((e) =>
          [
            `"${String(e.title || '').replace(/"/g, '""')}"`,
            e.category || 'GENERAL',
            e.amount,
            e.currency || 'VND',
            `"${String(e.paidByName || '').replace(/"/g, '""')}"`,
            e.createdAt || '',
          ].join(',')
        ),
      ].join('\n');
      triggerBrowserDownload(
        format === 'csv' ? rows : `<html><body><pre>${rows}</pre></body></html>`,
        `nomadix-expenses-${tripId}.${format}`,
        format === 'csv' ? 'text/csv;charset=utf-8' : 'text/html;charset=utf-8'
      );
      return true;
    }
  },

  fetchTripChat: async (tripId) => {
    try {
      const res = (await apiClient.get(`/trips/${encodeURIComponent(tripId)}/chat`)) as
        | SquadChatMessage[]
        | { messages?: SquadChatMessage[] };
      const list = Array.isArray(res)
        ? res
        : Array.isArray(res?.messages)
        ? res.messages
        : [];
      set((s) => ({
        messagesByTrip: { ...s.messagesByTrip, [tripId]: list },
      }));
      return list;
    } catch {
      return get().messagesByTrip[tripId] || [];
    }
  },

  sendTripMessage: async (tripId, { type, content, attachment, fileData }) => {
    try {
      let resolvedAttachment = attachment || undefined;
      if (type === 'IMAGE' && fileData) {
        const up = (await apiClient.post('/social/media/upload', {
          fileData,
          folder: `nomadix/chat/${tripId}`,
        })) as { url?: string; mediaUrl?: string };
        const url = up?.url || up?.mediaUrl || fileData;
        resolvedAttachment = { url };
      }
      const res = (await apiClient.post(`/trips/${encodeURIComponent(tripId)}/chat`, {
        type,
        content,
        ...(resolvedAttachment ? { attachment: resolvedAttachment } : {}),
      })) as { message?: SquadChatMessage } | SquadChatMessage;
      const created =
        (res as { message?: SquadChatMessage })?.message || (res as SquadChatMessage);
      if (created?.id) {
        get().handleIncomingChatMessage(tripId, created);
      }
      return true;
    } catch {
      return false;
    }
  },

  handleIncomingChatMessage: (tripId, msg) => {
    set((s) => {
      const existing = s.messagesByTrip[tripId] || [];
      if (existing.some((m) => m.id === msg.id)) return s;
      return {
        messagesByTrip: {
          ...s.messagesByTrip,
          [tripId]: [...existing, msg],
        },
      };
    });
  },
}));

registerSessionReset(() => useExpenseStore.getState().resetExpensesAndChat());
