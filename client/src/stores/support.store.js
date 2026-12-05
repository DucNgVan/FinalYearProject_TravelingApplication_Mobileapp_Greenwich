import { create } from 'zustand';
import apiClient from '../api/client';

const DEFAULT_TICKETS = [
  {
    id: 'ticket-1001',
    ticketNumber: 'TICK-1001',
    subject: 'Flight VN128 Reschedule Request',
    category: 'FLIGHT_BOOKING',
    priority: 'HIGH',
    status: 'OPEN',
    bookingRef: 'PNR-VN128',
    bookingSummary: 'SGN → HAN • Vietnam Airlines VN128',
    refundStatus: 'NONE',
    assignedAgent: null,
    createdAt: '2h ago',
  },
  {
    id: 'ticket-1002',
    ticketNumber: 'TICK-1002',
    subject: 'Novotel Da Nang Early Check-in',
    category: 'HOTEL_BOOKING',
    priority: 'MEDIUM',
    status: 'IN_PROGRESS',
    bookingRef: 'HTL-NVT88',
    bookingSummary: 'Novotel Danang Premier Han River',
    refundStatus: 'NONE',
    assignedAgent: 'Alex Danvers',
    createdAt: '5h ago',
  },
];

const DEFAULT_MESSAGES_BY_TICKET = {
  'ticket-1001': [
    {
      id: 'm1',
      senderRole: 'USER',
      senderName: 'Duc Nguyen',
      message: 'Hello, I need to reschedule flight VN128 from 14:15 to 19:30.',
      createdAt: '2h ago',
    },
    {
      id: 'm2',
      senderRole: 'ADMIN',
      senderName: 'Support Agent Alex',
      message: 'Hi Duc, we are checking seat availability on the 19:30 flight with the carrier.',
      createdAt: '1h ago',
    },
  ],
  'ticket-1002': [
    {
      id: 'm3',
      senderRole: 'USER',
      senderName: 'Duc Nguyen',
      message: 'Can I check in early at 10 AM?',
      createdAt: '5h ago',
    },
    {
      id: 'm4',
      senderRole: 'ADMIN',
      senderName: 'Support Agent Sarah',
      message: 'Your early check-in is confirmed complimentary.',
      createdAt: '3h ago',
    },
  ],
};

function unwrapPayload(res) {
  if (!res) return null;
  if (Array.isArray(res)) return res;
  if (res.id || res.ticketNumber) return res;
  if (res.data !== undefined) return res.data;
  return res;
}

export const useSupportStore = create((set, get) => ({
  tickets: DEFAULT_TICKETS,
  messagesByTicket: DEFAULT_MESSAGES_BY_TICKET,
  activeTicketId: null,
  isLoading: false,
  error: null,

  fetchMyTickets: async () => {
    try {
      set({ isLoading: true });
      const res = await apiClient.get('/support/tickets/my');
      const list = unwrapPayload(res);
      if (Array.isArray(list) && list.length > 0) {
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
      // Offline fallback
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

  createTicket: async (ticketPayload) => {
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

    set((state) => ({
      tickets: [optimisticTicket, ...state.tickets],
      activeTicketId: tempId,
      messagesByTicket: {
        ...state.messagesByTicket,
        [tempId]: initialMessages,
      },
    }));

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
          tickets: state.tickets.map((t) => (t.id === tempId ? mergedTicket : t)),
          activeTicketId: mergedTicket.id,
          messagesByTicket: {
            ...state.messagesByTicket,
            [mergedTicket.id]: syncedMessages,
          },
        }));
        return mergedTicket;
      }
    } catch {
      // Keep optimistic offline ticket
    }

    return optimisticTicket;
  },

  sendMessage: async (ticketId, messageText, senderName = 'Me') => {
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
    } catch {
      // Optimistic offline
    }

    return newMsg;
  },

  resetSupport: () => {
    set({
      tickets: DEFAULT_TICKETS,
      messagesByTicket: DEFAULT_MESSAGES_BY_TICKET,
      activeTicketId: null,
      isLoading: false,
      error: null,
    });
  },
}));
