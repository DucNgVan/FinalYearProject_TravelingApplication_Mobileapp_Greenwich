import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  BookOpen,
  Bot,
  Headphones,
  Search,
  Send,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { SupportMessage, SupportTicket, useSupportStore } from '../../stores/support.store';
import { useBookingStore } from '../../stores/booking.store';
import { subscribeSocketEvent } from '../../realtime/socket';

interface Props {
  visible: boolean;
  onClose: () => void;
  initialTab?: SupportTab;
  initialTicketId?: string | null;
}

type SupportTab = 'kb' | 'ai' | 'tickets';

export default function HelpSupportModal({
  visible,
  onClose,
  initialTab,
  initialTicketId = null,
}: Props) {
  const {
    kbArticles,
    tickets,
    aiHistory,
    isAskingAi,
    fetchKb,
    fetchTickets,
    syncTicketDetails,
    askAiSupport,
    markAiDeflected,
    createTicket,
    sendTicketReply,
    appendRealtimeTicketReply,
    upsertRealtimeTicket,
  } = useSupportStore();
  const bookedTickets = useBookingStore((s) => s.bookedTickets);
  const bookedHotels = useBookingStore((s) => s.bookedHotels);

  const [tab, setTab] = useState<SupportTab>(
    initialTicketId ? 'tickets' : initialTab || 'kb'
  );
  const [kbQuery, setKbQuery] = useState('');
  const [aiQuestion, setAiQuestion] = useState('');

  // Live Tickets state
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState('FLIGHT_BOOKING');
  const [selectedBookingRef, setSelectedBookingRef] = useState('GENERAL');
  const [message, setMessage] = useState('');
  const [ticketError, setTicketError] = useState<string | null>(null);
  const [ticketSuccess, setTicketSuccess] = useState<string | null>(null);
  const [activeTicketId, setActiveTicketId] = useState<string | null>(initialTicketId);
  const [replyText, setReplyText] = useState('');

  const bookingOptions = useMemo(() => {
    const opts: Array<{
      ref: string;
      label: string;
      summary: string;
      amount: number;
      defaultCategory: string;
    }> = [];
    (bookedTickets || []).forEach((t) => {
      const ref = t.pnr || t.id;
      if (ref) {
        opts.push({
          ref,
          label: `Flight ${ref} (${t.flight?.origin || 'SGN'} -> ${t.flight?.destination || 'HAN'})`,
          summary: `${t.flight?.origin || 'SGN'} -> ${t.flight?.destination || 'HAN'} · ${t.flight?.airlineName || 'Flight'}`,
          amount: Number(t.totalAmount || 0),
          defaultCategory: 'FLIGHT_BOOKING',
        });
      }
    });
    (bookedHotels || []).forEach((h) => {
      const ref = h.voucherCode || h.id;
      if (ref) {
        opts.push({
          ref,
          label: `Hotel ${ref} (${h.hotel?.name || 'Stay'})`,
          summary: `${h.hotel?.name || 'Hotel Reservation'} · ${h.hotel?.city || ''}`,
          amount: Number(h.totalAmount || 0),
          defaultCategory: 'HOTEL_BOOKING',
        });
      }
    });
    return opts;
  }, [bookedTickets, bookedHotels]);

  useEffect(() => {
    if (!visible) return;
    if (initialTicketId) {
      setTab('tickets');
      setActiveTicketId(initialTicketId);
    } else if (initialTab) {
      setTab(initialTab);
    }
  }, [visible, initialTicketId, initialTab]);

  useEffect(() => {
    if (!visible) return undefined;
    fetchKb();
    fetchTickets();
    const unsubReply = subscribeSocketEvent('support:reply', (evt) => {
      const data = evt as {
        ticketId?: string;
        message?: SupportMessage;
        ticketStatus?: string | null;
        assignedAgent?: string | null;
        refundStatus?: string | null;
      };
      if (data?.ticketId && data?.message) {
        appendRealtimeTicketReply(data.ticketId, data.message, {
          ticketStatus: data.ticketStatus,
          assignedAgent: data.assignedAgent,
          refundStatus: data.refundStatus,
        });
      }
    });
    const unsubUpdate = subscribeSocketEvent('support:ticket_updated', (evt) => {
      const data = evt as { ticket?: Partial<SupportTicket> & { id: string } };
      if (data?.ticket?.id && typeof upsertRealtimeTicket === 'function') {
        upsertRealtimeTicket(data.ticket);
      }
    });
    return () => {
      unsubReply();
      unsubUpdate();
    };
  }, [visible, fetchKb, fetchTickets, appendRealtimeTicketReply, upsertRealtimeTicket]);

  const effectiveTicketId = activeTicketId || tickets[0]?.id || null;

  useEffect(() => {
    if (!visible || tab !== 'tickets' || !effectiveTicketId) return undefined;
    if (typeof syncTicketDetails === 'function') {
      syncTicketDetails(effectiveTicketId);
    }
    if (import.meta.env.MODE === 'test') return undefined;
    const poll = window.setInterval(() => {
      if (typeof syncTicketDetails === 'function') {
        syncTicketDetails(effectiveTicketId);
      }
    }, 5000);
    return () => window.clearInterval(poll);
  }, [visible, tab, effectiveTicketId, syncTicketDetails]);

  const filteredKb = useMemo(() => {
    const q = kbQuery.trim().toLowerCase();
    if (!q) return kbArticles;
    return kbArticles.filter((a) =>
      `${a.category} ${a.title} ${a.summary}`.toLowerCase().includes(q)
    );
  }, [kbArticles, kbQuery]);

  if (!visible) return null;

  const handleAskAi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiQuestion.trim()) return;
    const q = aiQuestion.trim();
    setAiQuestion('');
    await askAiSupport(q);
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !message.trim()) return;
    setTicketError(null);
    setTicketSuccess(null);
    const chosenBooking =
      selectedBookingRef !== 'GENERAL'
        ? bookingOptions.find((o) => o.ref === selectedBookingRef) || null
        : null;
    const isRefund = category === 'REFUND_REQUEST';
    const res = await createTicket({
      subject: subject.trim(),
      category,
      message: message.trim(),
      ...(chosenBooking
        ? {
            bookingRef: chosenBooking.ref,
            bookingSummary: chosenBooking.summary,
            refundAmount: isRefund ? chosenBooking.amount : 0,
            priority: isRefund ? 'HIGH' : 'MEDIUM',
          }
        : {}),
    });
    if (res.ok) {
      setSubject('');
      setMessage('');
      setSelectedBookingRef('GENERAL');
      if (res.ticket?.id) {
        setActiveTicketId(res.ticket.id);
      }
      setTicketSuccess(
        `Live Support Ticket ${res.ticket?.ticketNumber ? `(${res.ticket.ticketNumber}) ` : ''}created! Agents will reply in real time.`
      );
    } else {
      setTicketError(res.error || 'Could not submit ticket.');
    }
  };

  const selectedTicket = tickets.find((t) => t.id === effectiveTicketId) || tickets[0] || null;

  return (
    <div
      data-testid="web-help-support-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl max-h-[90vh] flex flex-col nx-card overflow-hidden"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#E3E6E0] dark:border-[#2A2D35] flex items-center justify-between">
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#0B7A75]">
              3-Tier Support Hub
            </p>
            <h2 className="text-lg font-extrabold">Help &amp; Support Center</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 dark:bg-[#2A2D35] flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 3-Tier Switcher */}
        <div className="px-6 pt-3 pb-2 border-b border-[#E3E6E0] dark:border-[#2A2D35] flex gap-2 overflow-x-auto">
          <button
            type="button"
            data-testid="web-support-tab-kb"
            onClick={() => setTab('kb')}
            className={`px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 ${
              tab === 'kb'
                ? 'bg-[#0E1B2C] text-white dark:bg-white dark:text-[#0E1B2C]'
                : 'bg-[#F5F6F2] dark:bg-[#121316] text-slate-600 dark:text-slate-300'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" /> 1. Knowledge Base
          </button>
          <button
            type="button"
            data-testid="web-support-tab-ai"
            onClick={() => setTab('ai')}
            className={`px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 ${
              tab === 'ai'
                ? 'bg-[#0B7A75] text-white'
                : 'bg-[#F5F6F2] dark:bg-[#121316] text-slate-600 dark:text-slate-300'
            }`}
          >
            <Bot className="w-3.5 h-3.5" /> 2. RAG AI Support Chat
          </button>
          <button
            type="button"
            data-testid="web-support-tab-tickets"
            onClick={() => setTab('tickets')}
            className={`px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 ${
              tab === 'tickets'
                ? 'bg-[#0E1B2C] text-white dark:bg-white dark:text-[#0E1B2C]'
                : 'bg-[#F5F6F2] dark:bg-[#121316] text-slate-600 dark:text-slate-300'
            }`}
          >
            <Headphones className="w-3.5 h-3.5" /> 3. Live Tickets ({tickets.length})
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {/* TIER 1: KNOWLEDGE BASE */}
          {tab === 'kb' && (
            <div className="space-y-4">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={kbQuery}
                  onChange={(e) => setKbQuery(e.target.value)}
                  placeholder="Search 7 categories (Flights, AI Planner, Bill Split, Privacy...)"
                  className="w-full h-10 pl-10 pr-3 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] text-xs font-medium"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {filteredKb.map((art) => (
                  <div
                    key={art.id}
                    className="p-4 rounded-2xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2]/60 dark:bg-[#121316]/60 space-y-1.5"
                  >
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#0B7A75]">
                      {art.category}
                    </span>
                    <h4 className="text-xs font-extrabold leading-snug">{art.title}</h4>
                    <p className="text-[11px] text-slate-500 leading-relaxed">{art.summary}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TIER 2: RAG AI SUPPORT CHATBOX */}
          {tab === 'ai' && (
            <div className="space-y-4">
              <div className="rounded-2xl bg-[#F5F6F2] dark:bg-[#121316] p-4 min-h-[240px] max-h-[340px] overflow-y-auto space-y-3">
                {aiHistory.length === 0 ? (
                  <p className="text-xs text-slate-500 text-center py-8">
                    Ask our RAG AI Support Assistant anything about Nomadix (bookings, boarding passes, refunds, bill splitting, or privacy).
                  </p>
                ) : (
                  aiHistory.map((entry) => (
                    <div
                      key={entry.id}
                      className={`flex flex-col ${
                        entry.role === 'user' ? 'items-end' : 'items-start'
                      }`}
                    >
                      <div
                        className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-xs space-y-2 ${
                          entry.role === 'user'
                            ? 'bg-[#0E1B2C] text-white'
                            : 'bg-white dark:bg-[#1C1D21] border border-[#E3E6E0] dark:border-[#2A2D35]'
                        }`}
                      >
                        <p className="leading-relaxed">{entry.text}</p>
                        {entry.role === 'assistant' && !entry.deflected && (
                          <div className="flex items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => markAiDeflected(entry.id)}
                              className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-[10px] font-extrabold inline-flex items-center gap-1"
                            >
                              <CheckCircle2 className="w-3 h-3" /> Solved!
                            </button>
                            <button
                              type="button"
                              onClick={() => setTab('tickets')}
                              className="text-[10px] font-bold text-[#0B7A75] hover:underline"
                            >
                              Still need a Live Agent →
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>

              <form onSubmit={handleAskAi} className="flex gap-2">
                <input
                  type="text"
                  data-testid="web-support-ai-input"
                  value={aiQuestion}
                  onChange={(e) => setAiQuestion(e.target.value)}
                  placeholder="Ask AI Support (e.g. Where is my boarding pass?)"
                  className="flex-1 h-10 px-3.5 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] text-xs font-medium"
                />
                <button
                  type="submit"
                  disabled={isAskingAi}
                  className="h-10 px-4 rounded-xl bg-[#0B7A75] text-white text-xs font-extrabold inline-flex items-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{isAskingAi ? 'Thinking...' : 'Ask AI'}</span>
                </button>
              </form>
            </div>
          )}

          {/* TIER 3: LIVE SUPPORT TICKETS */}
          {tab === 'tickets' && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
              <form onSubmit={handleCreateTicket} className="md:col-span-5 space-y-3">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                  Open New Live Ticket
                </h4>
                {ticketError && (
                  <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-xs font-bold text-red-700 dark:text-red-300 flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{ticketError}</span>
                  </div>
                )}
                {ticketSuccess && (
                  <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                    {ticketSuccess}
                  </div>
                )}
                <select
                  data-testid="web-ticket-booking-select"
                  value={selectedBookingRef}
                  onChange={(e) => setSelectedBookingRef(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] text-xs font-bold"
                >
                  <option value="GENERAL">No linked booking (General inquiry)</option>
                  {bookingOptions.map((opt) => (
                    <option key={opt.ref} value={opt.ref}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  data-testid="web-ticket-subject-input"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Subject (e.g. Flight date change)"
                  className="w-full h-10 px-3 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] text-xs font-semibold"
                />
                <select
                  data-testid="web-ticket-category-select"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] text-xs font-bold"
                >
                  <option value="FLIGHT_BOOKING">Flight Booking</option>
                  <option value="HOTEL_BOOKING">Hotel Booking</option>
                  <option value="REFUND_REQUEST">Payment / Refund Request</option>
                  <option value="TECHNICAL">Technical Issue</option>
                </select>
                <textarea
                  data-testid="web-ticket-message-input"
                  rows={3}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Describe your issue & PNR/Voucher if applicable..."
                  className="w-full p-3 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] text-xs"
                />
                <button
                  type="submit"
                  data-testid="web-ticket-submit-btn"
                  className="w-full h-10 rounded-xl bg-[#0E1B2C] text-white text-xs font-extrabold"
                >
                  Submit Live Ticket
                </button>
              </form>

              <div className="md:col-span-7 space-y-3">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                  Your Tickets ({tickets.length})
                </h4>
                {tickets.length === 0 ? (
                  <p className="text-xs text-slate-500 py-6 text-center">
                    No support tickets opened yet.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {tickets.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setActiveTicketId(t.id)}
                        className={`w-full text-left p-3 rounded-xl border transition ${
                          selectedTicket?.id === t.id
                            ? 'border-[#0B7A75] bg-emerald-50/40 dark:bg-emerald-950/20'
                            : 'border-[#E3E6E0] dark:border-[#2A2D35]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            {t.ticketNumber && (
                              <span className="text-[10px] font-mono font-extrabold text-[#0B7A75] mr-1.5">
                                {t.ticketNumber}
                              </span>
                            )}
                            <span className="text-xs font-extrabold truncate">{t.subject}</span>
                          </div>
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-[#2A2D35] text-[10px] font-extrabold shrink-0">
                            {t.refundStatus === 'APPROVED' ? 'REFUND APPROVED' : t.status}
                          </span>
                        </div>
                        {(t.bookingRef || t.assignedAgent) && (
                          <div className="flex items-center gap-2 mt-1 text-[10px] text-slate-500">
                            {t.bookingRef && (
                              <span className="font-mono font-bold text-[#0E1B2C] dark:text-slate-300">
                                PNR: {t.bookingRef}
                              </span>
                            )}
                            {t.assignedAgent && <span>· Agent: {t.assignedAgent}</span>}
                          </div>
                        )}
                      </button>
                    ))}

                    {selectedTicket && (
                      <div className="rounded-xl bg-[#F5F6F2] dark:bg-[#121316] p-3 space-y-2">
                        <div className="max-h-44 overflow-y-auto space-y-1.5">
                          {(selectedTicket.messages || []).map((m) => (
                            <div key={m.id} className="text-xs">
                              <strong className="text-[#0B7A75]">
                                {m.senderName || m.senderRole || m.sender || 'USER'}:
                              </strong>{' '}
                              {m.message || m.text}
                            </div>
                          ))}
                        </div>
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (!replyText.trim()) return;
                            sendTicketReply(selectedTicket.id, replyText.trim());
                            setReplyText('');
                          }}
                          className="flex gap-1.5"
                        >
                          <input
                            type="text"
                            value={replyText}
                            onChange={(e) => setReplyText(e.target.value)}
                            placeholder="Reply to agent..."
                            className="flex-1 h-9 px-3 rounded-lg border border-[#E3E6E0] dark:border-[#2A2D35] bg-white dark:bg-[#1C1D21] text-xs"
                          />
                          <button
                            type="submit"
                            className="px-3 h-9 rounded-lg bg-[#0B7A75] text-white text-xs font-extrabold"
                          >
                            Send
                          </button>
                        </form>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
