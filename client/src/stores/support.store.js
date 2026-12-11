import { create } from 'zustand';
import apiClient from '../api/client';
import { SUPPORT_KB_CATEGORIES, SUPPORT_KB_ARTICLES } from '../data/supportKnowledgeBase';

function unwrapPayload(res) {
  if (!res) return null;
  if (Array.isArray(res)) return res;
  if (res.id || res.ticketNumber || res.reply !== undefined || res.categories) return res;
  if (res.data !== undefined) return res.data;
  return res;
}

export const useSupportStore = create((set, get) => ({
  tickets: [],
  messagesByTicket: {},
  kbCategories: SUPPORT_KB_CATEGORIES,
  kbArticles: SUPPORT_KB_ARTICLES,
  activeTicketId: null,
  isLoading: false,
  isAiThinking: false,
  error: null,

  fetchKnowledgeBase: async () => {
    try {
      const res = await apiClient.get('/support/kb');
      const payload = unwrapPayload(res);
      if (payload && Array.isArray(payload.articles) && payload.articles.length > 0) {
        set({
          kbCategories: Array.isArray(payload.categories) && payload.categories.length > 0
            ? payload.categories
            : SUPPORT_KB_CATEGORIES,
          kbArticles: payload.articles,
        });
      }
    } catch {
      // Keep bundled offline-first Knowledge Base
    }
  },

  fetchMyTickets: async () => {
    try {
      set({ isLoading: true, error: null });
      const res = await apiClient.get('/support/tickets/my');
      const list = unwrapPayload(res);
      if (Array.isArray(list)) {
        set((state) => {
          const nextMsgs = { ...state.messagesByTicket };
          list.forEach((t) => {
            if (Array.isArray(t.messages)) {
              nextMsgs[t.id] = t.messages;
            }
          });
          return { tickets: list, messagesByTicket: nextMsgs };
        });
      }
    } catch {
      // Keep current state offline
    } finally {
      set({ isLoading: false });
    }
  },

  syncTicketDetails: async (ticketId) => {
    if (!ticketId) return null;
    try {
      const res = await apiClient.get(`/support/tickets/${ticketId}`);
      const detail = unwrapPayload(res);
      if (detail && detail.id) {
        set((state) => {
          const exists = state.tickets.some((t) => t.id === detail.id);
          const nextTickets = exists
            ? state.tickets.map((t) => (t.id === detail.id ? { ...t, ...detail } : t))
            : [detail, ...state.tickets];
          const nextMsgs = Array.isArray(detail.messages)
            ? { ...state.messagesByTicket, [detail.id]: detail.messages }
            : state.messagesByTicket;
          return {
            tickets: nextTickets,
            messagesByTicket: nextMsgs,
          };
        });
        return detail;
      }
    } catch {
      // Offline fallback
    }
    return get().tickets.find((t) => t.id === ticketId) || null;
  },

  askAiSupport: async ({ message, history = [], bookingRef = null }) => {
    set({ isAiThinking: true, error: null });
    try {
      const res = await apiClient.post('/support/ai-chat', {
        message,
        history,
        bookingRef: bookingRef || undefined,
      });
      const data = unwrapPayload(res);
      set({ isAiThinking: false });
      return data;
    } catch (err) {
      const msg =
        err?.response?.data?.error?.message ||
        err?.message ||
        'AI Support Assistant is temporarily unavailable.';
      set({ isAiThinking: false, error: msg });
      throw err;
    }
  },

  markDeflected: async (articleId = null) => {
    try {
      await apiClient.post('/support/triage/deflected', { articleId });
    } catch {
      // Non-fatal analytics call
    }
  },

  createTicket: async (ticketPayload) => {
    set({ error: null });
    const tempId = `ticket-${Date.now()}`;
    const tempTicketNumber = `TICK-${Math.floor(1000 + Math.random() * 9000)}`;
    const numericRefund = Number(ticketPayload.refundAmount) || 0;

    const initialMessages = ticketPayload.message
      ? [
          {
            id: `msg-${Date.now()}`,
            senderRole: 'USER',
            senderName: ticketPayload.userName || 'Me',
            message: ticketPayload.message,
            createdAt: 'Just now',
          },
        ]
      : [];

    const optimisticTicket = {
      id: tempId,
      ticketNumber: tempTicketNumber,
      subject: ticketPayload.subject,
      category: ticketPayload.category || 'GENERAL',
      priority: ticketPayload.priority || 'MEDIUM',
      status: 'OPEN',
      bookingRef: ticketPayload.bookingRef || null,
      bookingSummary: ticketPayload.bookingSummary || null,
      refundAmount: numericRefund,
      refundStatus:
        ticketPayload.category === 'REFUND_REQUEST' || numericRefund > 0
          ? 'REQUESTED'
          : 'NONE',
      assignedAgent: null,
      createdAt: 'Just now',
    };

    try {
      const res = await apiClient.post('/support/tickets', ticketPayload);
      const serverTicket = unwrapPayload(res);
      if (serverTicket && serverTicket.id) {
        const mergedTicket = {
          ...optimisticTicket,
          ...serverTicket,
          subject: serverTicket.subject || optimisticTicket.subject,
          status: serverTicket.status || optimisticTicket.status,
          bookingRef:
            serverTicket.bookingRef !== undefined
              ? serverTicket.bookingRef
              : optimisticTicket.bookingRef,
        };
        const syncedMessages = Array.isArray(serverTicket.messages)
          ? serverTicket.messages
          : initialMessages;

        set((state) => ({
          tickets: [
            mergedTicket,
            ...state.tickets.filter((t) => t.id !== mergedTicket.id),
          ],
          activeTicketId: mergedTicket.id,
          messagesByTicket: {
            ...state.messagesByTicket,
            [mergedTicket.id]: syncedMessages,
          },
        }));
        return mergedTicket;
      }
    } catch (err) {
      const status = err?.response?.status;
      const errBody = err?.response?.data?.error;
      if (status === 409 && errBody?.existingTicketId) {
        set({ error: errBody.message || 'Duplicate ticket detected.' });
        return {
          duplicate: true,
          id: errBody.existingTicketId,
          error: errBody.message,
        };
      }
      if (status === 429 || status === 400) {
        const errMsg = errBody?.message || 'Unable to open support ticket right now.';
        set({ error: errMsg });
        return { error: errMsg, code: errBody?.code || 'RATE_LIMITED' };
      }
      // Network/offline fallback in dev/tests -> keep optimistic ticket
    }

    set((state) => ({
      tickets: [optimisticTicket, ...state.tickets],
      activeTicketId: tempId,
      messagesByTicket: {
        ...state.messagesByTicket,
        [tempId]: initialMessages,
      },
    }));
    return optimisticTicket;
  },

  sendMessage: async (ticketId, messageText, senderName = 'Me') => {
    if (!ticketId || !String(messageText || '').trim()) return null;
    set({ error: null });
    const newMsg = {
      id: `msg-${Date.now()}`,
      senderRole: 'USER',
      senderName,
      message: messageText,
      createdAt: 'Just now',
    };

    set((state) => {
      const currentList = state.messagesByTicket[ticketId] || [];
      return {
        messagesByTicket: {
          ...state.messagesByTicket,
          [ticketId]: [...currentList, newMsg],
        },
      };
    });

    try {
      await apiClient.post(`/support/tickets/${ticketId}/messages`, {
        message: messageText,
        senderName,
      });
    } catch (err) {
      const status = err?.response?.status;
      if (status === 429) {
        const errMsg =
          err?.response?.data?.error?.message ||
          'Sending messages too fast. Please wait a moment.';
        set((state) => ({
          error: errMsg,
          messagesByTicket: {
            ...state.messagesByTicket,
            [ticketId]: (state.messagesByTicket[ticketId] || []).filter((m) => m.id !== newMsg.id),
          },
        }));
        return { error: errMsg, rateLimited: true };
      }
    }

    return newMsg;
  },

  resetSupport: () => {
    set({
      tickets: [],
      messagesByTicket: {},
      kbCategories: SUPPORT_KB_CATEGORIES,
      kbArticles: SUPPORT_KB_ARTICLES,
      activeTicketId: null,
      isLoading: false,
      isAiThinking: false,
      error: null,
    });
  },
}));
