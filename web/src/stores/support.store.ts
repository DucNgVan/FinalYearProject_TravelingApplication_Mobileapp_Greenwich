import { create } from 'zustand';
import apiClient from '../api/client';
import { registerSessionReset } from './auth.store';

export interface KbArticle {
  id: string;
  category: string;
  title: string;
  summary: string;
  steps?: string[];
}

export interface SupportMessage {
  id: string;
  sender?: 'USER' | 'AGENT' | 'SYSTEM' | 'ADMIN';
  senderRole?: string;
  senderName?: string;
  text?: string;
  message?: string;
  createdAt: string;
}

export interface SupportTicket {
  id: string;
  subject: string;
  category: string;
  status: string;
  messages: SupportMessage[];
  createdAt: string;
}

export interface AiChatEntry {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  guides?: { id: string; title: string }[];
  deflected?: boolean;
}

const OFFLINE_KB_FALLBACK: KbArticle[] = [
  {
    id: 'kb-flights-1',
    category: 'Flights & Hotels',
    title: 'How to view your Boarding Pass PNR & Hotel Voucher',
    summary: 'Open Profile → My Tickets or My Bookings to inspect confirmed PNRs and hotel vouchers.',
  },
  {
    id: 'kb-ai-1',
    category: '5-Agent AI Planner',
    title: 'How the 5-Agent AI Planner optimizes daily routes',
    summary: 'Scout, Weather, Budget, Synthesizer & Critic agents verify stops, avoid rain, and prevent zig-zags.',
  },
  {
    id: 'kb-squad-1',
    category: 'Squad & Roles',
    title: 'Difference between Owner, Editor and Viewer roles',
    summary: 'Viewers have read-only itinerary/expense access while keeping private Squad Chat enabled.',
  },
  {
    id: 'kb-expense-1',
    category: 'Bill Splitting',
    title: 'Splitting receipts Equally, By Amount, or By Items & Exporting CSV',
    summary: 'Use the Expenses tab inside any plan to split bills and download CSV/HTML reports.',
  },
  {
    id: 'kb-privacy-1',
    category: 'Memories & Privacy',
    title: 'Private by Default & Instant Revoke for Explore and Web Recaps',
    summary: 'All plans start Private. You choose whether to share Route Only or Selected Photos, and can revoke anytime.',
  },
  {
    id: 'kb-gamification-1',
    category: 'Gamification',
    title: 'Earning XP, Level Frames & Verified City Badges',
    summary: 'Upload real check-in photos at stops or share verified plans to unlock Achievements.',
  },
  {
    id: 'kb-account-1',
    category: 'Account & Notifications',
    title: 'Managing Real-Time Alerts & Offline Read-Only Mode',
    summary: 'Important alerts pop up for 10s with direct navigation, and cached plans work offline.',
  },
];

interface SupportState {
  kbArticles: KbArticle[];
  tickets: SupportTicket[];
  aiHistory: AiChatEntry[];
  isLoading: boolean;
  isAskingAi: boolean;
  error: string | null;
  fetchKb: () => Promise<KbArticle[]>;
  fetchTickets: () => Promise<SupportTicket[]>;
  askAiSupport: (question: string) => Promise<{ answer: string; guides?: { id: string; title: string }[] } | null>;
  markAiDeflected: (entryId: string, question?: string) => Promise<boolean>;
  createTicket: (payload: {
    subject: string;
    category: string;
    message: string;
    bookingRef?: string;
  }) => Promise<{ ok: boolean; error?: string; ticket?: SupportTicket }>;
  sendTicketReply: (ticketId: string, text: string) => Promise<boolean>;
  appendRealtimeTicketReply: (ticketId: string, msg: SupportMessage) => void;
  resetSupport: () => void;
}

export const useSupportStore = create<SupportState>((set, get) => ({
  kbArticles: OFFLINE_KB_FALLBACK,
  tickets: [],
  aiHistory: [],
  isLoading: false,
  isAskingAi: false,
  error: null,

  resetSupport: () =>
    set({
      kbArticles: OFFLINE_KB_FALLBACK,
      tickets: [],
      aiHistory: [],
      isLoading: false,
      isAskingAi: false,
      error: null,
    }),

  fetchKb: async () => {
    try {
      const res = (await apiClient.get('/support/kb')) as { articles?: KbArticle[] } | KbArticle[];
      const list = Array.isArray(res) ? res : Array.isArray(res?.articles) ? res.articles : [];
      if (list.length > 0) {
        set({ kbArticles: list });
        return list;
      }
      return get().kbArticles;
    } catch {
      return get().kbArticles;
    }
  },

  fetchTickets: async () => {
    set({ isLoading: true });
    try {
      const res = (await apiClient.get('/support/tickets/my')) as
        | { tickets?: SupportTicket[] }
        | SupportTicket[];
      const list = Array.isArray(res) ? res : Array.isArray(res?.tickets) ? res.tickets : [];
      set({ tickets: list, isLoading: false });
      return list;
    } catch {
      set({ isLoading: false });
      return get().tickets;
    }
  },

  askAiSupport: async (question) => {
    const q = question.trim();
    if (!q) return null;
    const userMsg: AiChatEntry = { id: `u-${Date.now()}`, role: 'user', text: q };
    set((s) => ({ aiHistory: [...s.aiHistory, userMsg], isAskingAi: true }));

    try {
      const res = (await apiClient.post('/support/ai-chat', { message: q })) as {
        answer?: string;
        reply?: string;
        guides?: { id: string; title: string }[];
      };
      const answer = res?.answer || res?.reply || 'Please check our Knowledge Base guides above.';
      const guides = Array.isArray(res?.guides) ? res.guides : [];
      set((s) => ({
        isAskingAi: false,
        aiHistory: [
          ...s.aiHistory,
          { id: `ai-${Date.now()}`, role: 'assistant', text: answer, guides },
        ],
      }));
      return { answer, guides };
    } catch {
      const fallback =
        'Our AI Support assistant matched your query offline. Check the Knowledge Base or open a Live Ticket if you still need help.';
      set((s) => ({
        isAskingAi: false,
        aiHistory: [...s.aiHistory, { id: `ai-${Date.now()}`, role: 'assistant', text: fallback }],
      }));
      return { answer: fallback, guides: [] };
    }
  },

  markAiDeflected: async (entryId, question = '') => {
    set((s) => ({
      aiHistory: s.aiHistory.map((e) => (e.id === entryId ? { ...e, deflected: true } : e)),
    }));
    try {
      await apiClient.post('/support/triage/deflected', { question });
      return true;
    } catch {
      return false;
    }
  },

  createTicket: async (payload) => {
    set({ error: null });
    try {
      const res = (await apiClient.post('/support/tickets', payload)) as {
        ticket?: SupportTicket;
      };
      const ticket = res?.ticket || (res as unknown as SupportTicket);
      if (ticket?.id) {
        set((s) => ({ tickets: [ticket, ...s.tickets] }));
      }
      return { ok: true, ticket };
    } catch (err: unknown) {
      const msg = (err as Error)?.message || 'Could not create support ticket.';
      set({ error: msg });
      return { ok: false, error: msg };
    }
  },

  sendTicketReply: async (ticketId, text) => {
    try {
      await apiClient.post(`/support/tickets/${encodeURIComponent(ticketId)}/messages`, {
        message: text,
      });
      set((s) => ({
        tickets: s.tickets.map((t) =>
          t.id === ticketId
            ? {
                ...t,
                messages: [
                  ...(t.messages || []),
                  {
                    id: `m-${Date.now()}`,
                    sender: 'USER',
                    senderRole: 'USER',
                    text,
                    message: text,
                    createdAt: new Date().toISOString(),
                  },
                ],
              }
            : t
        ),
      }));
      return true;
    } catch {
      return false;
    }
  },

  appendRealtimeTicketReply: (ticketId, msg) => {
    set((s) => ({
      tickets: s.tickets.map((t) =>
        t.id === ticketId
          ? {
              ...t,
              messages: t.messages.some((m) => m.id === msg.id)
                ? t.messages
                : [...t.messages, msg],
            }
          : t
      ),
    }));
  },
}));

registerSessionReset(() => useSupportStore.getState().resetSupport());
