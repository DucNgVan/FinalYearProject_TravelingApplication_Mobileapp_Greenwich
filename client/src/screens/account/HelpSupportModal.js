import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Alert,
} from 'react-native';
import { useThemeStore } from '../../stores/theme.store';
import { useSupportStore } from '../../stores/support.store';
import { useBookingStore } from '../../stores/booking.store';
import { useAuthStore } from '../../stores/auth.store';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  SupportIcon,
  TicketIcon,
  SearchArrowIcon,
} from '../../components/common/NomadixIcons';
import { REDESIGN_THEME } from '../../theme/designTokens';
import LiveSupportChatModal from '../../components/support/LiveSupportChatModal';

export default function HelpSupportModal({ visible, onClose, onOpenTicketSupport }) {
  const { mode } = useThemeStore();
  const isDark = mode === 'dark';
  const { user } = useAuthStore();
  const { tickets, fetchMyTickets, createTicket } = useSupportStore();

  const rawTickets = useBookingStore((state) => state.bookedTickets);
  const bookedFlights = Array.isArray(rawTickets)
    ? rawTickets
    : Array.isArray(rawTickets?.bookedTickets)
    ? rawTickets.bookedTickets
    : [];
  const rawHotels = useBookingStore((state) => state.bookedHotels);
  const bookedHotels = Array.isArray(rawHotels)
    ? rawHotels
    : Array.isArray(rawHotels?.bookedHotels)
    ? rawHotels.bookedHotels
    : [];

  const [searchQuery, setSearchQuery] = useState('');
  const [expandedFaq, setExpandedFaq] = useState(null);
  const [liveChatVisible, setLiveChatVisible] = useState(false);
  const [activeChatTicketId, setActiveChatTicketId] = useState('ticket-1001');
  const [isComposerOpen, setIsComposerOpen] = useState(false);
  const [selectedBookingRef, setSelectedBookingRef] = useState('GENERAL');
  const [inquiryMessage, setInquiryMessage] = useState('');

  useEffect(() => {
    if (visible && typeof fetchMyTickets === 'function') {
      const p = fetchMyTickets();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {});
      }
    }
  }, [visible]);

  const bookingOptions = useMemo(() => {
    const opts = [];
    bookedFlights.forEach((f) => {
      const ref = f.pnr || f.id;
      if (ref) {
        opts.push({
          ref,
          label: `✈ ${ref} (${f.origin || 'SGN'} → ${f.destination || 'HAN'})`,
          summary: `${f.origin || 'SGN'} → ${f.destination || 'HAN'} • ${f.airlineName || 'Flight'}`,
          category: 'FLIGHT_BOOKING',
        });
      }
    });
    bookedHotels.forEach((h) => {
      const ref = h.bookingReference || h.id;
      if (ref) {
        opts.push({
          ref,
          label: `🏨 ${ref} (${h.hotelName || h.name || 'Stay'})`,
          summary: `${h.hotelName || h.name || 'Hotel Reservation'}`,
          category: 'HOTEL_BOOKING',
        });
      }
    });
    opts.push({
      ref: 'GENERAL',
      label: 'General Travel Inquiry',
      summary: 'General customer support assistance',
      category: 'GENERAL',
    });
    return opts;
  }, [bookedFlights, bookedHotels]);

  if (!visible) return null;

  const bg = isDark ? '#121316' : '#F8FAFC';
  const cardBg = isDark ? '#1C1D21' : '#FFFFFF';
  const textColor = isDark ? '#FFFFFF' : (REDESIGN_THEME.dark || '#0E1B2C');
  const textMuted = isDark ? '#94A3B8' : (REDESIGN_THEME.textMuted || '#5B6776');
  const borderColor = isDark ? '#2A2D35' : (REDESIGN_THEME.border || '#E3E6E0');
  const inputBg = isDark ? '#121316' : '#FAFAFA';
  const stripBg = isDark ? '#0B131F' : '#0E1B2C';

  const faqs = [
    {
      id: 'faq-1',
      question: 'How do I change or refund my flight ticket?',
      answer:
        'Go to "My Tickets" or tap "Ticket Support & Refunds" directly in Nomadix. Our platform securely connects with Duffel API and airline partners (Vietnam Airlines, VietJet) to check fare rules and calculate cancellation or change quotes in real time.',
    },
    {
      id: 'faq-2',
      question: 'Can I cancel my hotel reservation?',
      answer:
        'Cancellation terms depend on the hotel and room package chosen. If your stay includes "Free Cancellation", you can cancel directly in "My Bookings" up to 24 hours prior to check-in for a full 100% refund.',
    },
    {
      id: 'faq-3',
      question: 'How does the Squad expense splitting algorithm work?',
      answer:
        'Nomadix uses an O(N log N) Greedy Minimum Cash-Flow Reduction algorithm to condense dozens of tangled debts into the absolute minimum number of direct payments (at most N-1 transactions), maintaining exact net balance accuracy.',
    },
    {
      id: 'faq-4',
      question: 'Is my payment information secure?',
      answer:
        'All card transactions are tokenized with end-to-end PCI-DSS Level 1 compliant encryption. Nomadix never stores your CVV/CVC code on our servers, ensuring bank-grade financial security.',
    },
  ];

  const filteredFaqs = searchQuery.trim()
    ? faqs.filter(
        (f) =>
          f.question.toLowerCase().includes(searchQuery.toLowerCase()) ||
          f.answer.toLowerCase().includes(searchQuery.toLowerCase())
      )
    : faqs;

  const handleChannelPress = (channelName, detail) => {
    Alert.alert(channelName, detail);
  };

  const handleSubmitBookingInquiry = async () => {
    if (!inquiryMessage.trim()) return;
    const chosen =
      bookingOptions.find((o) => o.ref === selectedBookingRef) ||
      bookingOptions[bookingOptions.length - 1];
    const hasRef = chosen.ref !== 'GENERAL';

    const created = await createTicket({
      userName: user?.fullName || user?.name || 'Traveler',
      userEmail: user?.email || 'traveler@nomadix.app',
      subject: hasRef
        ? `Assistance with Booking ${chosen.ref}`
        : 'Customer Support Inquiry',
      category: chosen.category,
      priority: hasRef ? 'HIGH' : 'MEDIUM',
      bookingRef: hasRef ? chosen.ref : null,
      bookingSummary: chosen.summary,
      message: inquiryMessage.trim(),
    });

    setInquiryMessage('');
    setIsComposerOpen(false);
    if (created?.id) {
      setActiveChatTicketId(created.id);
    }
    setLiveChatVisible(true);
  };

  return (
    <View testID="subscreen-help" style={[styles.container, { backgroundColor: bg }]}>
      <View testID="help-support-modal" style={{ position: 'absolute', width: 0, height: 0, opacity: 0 }} />
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          testID="btn-close-help-support"
          onPress={onClose}
          style={[styles.backBtn, { backgroundColor: isDark ? '#1C1D21' : '#FFFFFF', borderColor }]}
          activeOpacity={0.7}
        >
          <ChevronLeftIcon size={20} color={textColor} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: textColor }]}>Help & Support</Text>
        <View style={{ width: 44 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Search Bar */}
        <View style={[styles.searchBox, { backgroundColor: inputBg, borderColor }]}>
          <SearchArrowIcon size={18} color={textMuted} />
          <TextInput
            testID="input-help-search"
            style={[styles.searchInput, { color: textColor }]}
            placeholder="Search help topics or questions..."
            placeholderTextColor={textMuted}
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
        </View>

        {/* 1. FAQs Knowledge Base Section (Tier 0 Self-Service First) */}
        <Text style={[styles.sectionTitle, { color: textMuted }]}>FREQUENTLY ASKED QUESTIONS (FAQ)</Text>
        <View style={[styles.card, { backgroundColor: cardBg, borderColor }]}>
          {filteredFaqs.map((faq) => {
            const isExpanded = expandedFaq === faq.id;
            return (
              <View key={faq.id} style={styles.faqItem}>
                <TouchableOpacity
                  testID={`faq-toggle-${faq.id}`}
                  style={styles.faqHeader}
                  onPress={() => setExpandedFaq(isExpanded ? null : faq.id)}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.faqQuestion, { color: textColor, flex: 1, paddingRight: 8 }]}>
                    {faq.question}
                  </Text>
                  <Text style={{ color: textColor, fontSize: 16, fontWeight: '800' }}>
                    {isExpanded ? '−' : '+'}
                  </Text>
                </TouchableOpacity>

                {isExpanded && (
                  <View style={styles.faqBody}>
                    <Text style={[styles.faqAnswer, { color: textMuted }]}>{faq.answer}</Text>
                  </View>
                )}
              </View>
            );
          })}
        </View>

        {/* 2. Booking.com-Style My Support Requests & Live Booking Desk (Tier 1 Omnichannel) */}
        <View
          testID="my-support-tickets-section"
          style={[styles.executiveCard, { backgroundColor: cardBg, borderColor }]}
        >
          <View style={[styles.executiveHeaderStrip, { backgroundColor: stripBg }]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.stripEyebrow}>MY SUPPORT REQUESTS</Text>
              <Text style={styles.stripSubtitle}>2-Way Live Booking & Refund Desk</Text>
            </View>
            <TouchableOpacity
              testID="btn-new-booking-inquiry"
              style={styles.newInquiryBtn}
              onPress={() => setIsComposerOpen((prev) => !prev)}
              activeOpacity={0.85}
            >
              <Text style={styles.newInquiryBtnText}>
                {isComposerOpen ? 'Cancel' : '+ New Inquiry'}
              </Text>
            </TouchableOpacity>
          </View>

          <View style={{ padding: 14 }}>
            {isComposerOpen && (
              <View
                style={[
                  styles.composerBox,
                  { backgroundColor: isDark ? '#121316' : '#F8FAFC', borderColor },
                ]}
              >
                <Text style={[styles.composerLabel, { color: textMuted }]}>
                  ATTACH BOOKING / RESERVATION (PNR)
                </Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 6, paddingBottom: 10 }}
                >
                  {bookingOptions.map((opt) => {
                    const active = selectedBookingRef === opt.ref;
                    return (
                      <TouchableOpacity
                        key={opt.ref}
                        testID={`support-booking-chip-${opt.ref}`}
                        style={[
                          styles.bookingChip,
                          {
                            backgroundColor: active
                              ? isDark
                                ? '#FFFFFF'
                                : '#0E1B2C'
                              : cardBg,
                            borderColor: active
                              ? isDark
                                ? '#FFFFFF'
                                : '#0E1B2C'
                              : borderColor,
                          },
                        ]}
                        onPress={() => setSelectedBookingRef(opt.ref)}
                        activeOpacity={0.8}
                      >
                        <Text
                          style={[
                            styles.bookingChipText,
                            {
                              color: active
                                ? isDark
                                  ? '#0E1B2C'
                                  : '#FFFFFF'
                                : textColor,
                            },
                          ]}
                        >
                          {opt.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>

                <TextInput
                  testID="input-booking-inquiry-message"
                  style={[
                    styles.composerInput,
                    {
                      backgroundColor: cardBg,
                      borderColor,
                      color: textColor,
                    },
                  ]}
                  multiline
                  placeholder="Describe your flight, hotel, or refund request..."
                  placeholderTextColor={textMuted}
                  value={inquiryMessage}
                  onChangeText={setInquiryMessage}
                />

                <TouchableOpacity
                  testID="btn-submit-booking-inquiry"
                  style={[
                    styles.submitInquiryBtn,
                    { backgroundColor: isDark ? '#FFFFFF' : '#0E1B2C' },
                  ]}
                  onPress={handleSubmitBookingInquiry}
                  activeOpacity={0.85}
                >
                  <Text
                    style={[
                      styles.submitInquiryBtnText,
                      { color: isDark ? '#0E1B2C' : '#FFFFFF' },
                    ]}
                  >
                    Submit to Live Agent Desk
                  </Text>
                </TouchableOpacity>
              </View>
            )}

            {(tickets || []).slice(0, 4).map((t) => {
              const badgeText =
                t.refundStatus === 'APPROVED'
                  ? 'REFUND APPROVED'
                  : (t.status || 'OPEN').replace('_', ' ');
              const isDone = t.refundStatus === 'APPROVED' || t.status === 'RESOLVED';
              return (
                <TouchableOpacity
                  key={t.id}
                  testID={`support-ticket-item-${t.id}`}
                  style={[
                    styles.ticketRowItem,
                    {
                      backgroundColor: isDark ? '#121316' : '#F8FAFC',
                      borderColor,
                    },
                  ]}
                  onPress={() => {
                    setActiveChatTicketId(t.id);
                    setLiveChatVisible(true);
                  }}
                  activeOpacity={0.8}
                >
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Text style={[styles.ticketNumText, { color: textColor }]}>
                        {t.ticketNumber || t.id}
                      </Text>
                      {t.bookingRef ? (
                        <View
                          style={[
                            styles.pnrMiniBadge,
                            { backgroundColor: isDark ? '#1E293B' : '#E2E8F0' },
                          ]}
                        >
                          <Text style={[styles.pnrMiniBadgeText, { color: textColor }]}>
                            {t.bookingRef}
                          </Text>
                        </View>
                      ) : null}
                      <View
                        style={[
                          styles.statusMiniBadge,
                          {
                            backgroundColor: isDone
                              ? 'rgba(16, 185, 129, 0.16)'
                              : 'rgba(245, 158, 11, 0.16)',
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.statusMiniBadgeText,
                            { color: isDone ? '#10B981' : '#D97706' },
                          ]}
                        >
                          {badgeText}
                        </Text>
                      </View>
                    </View>
                    <Text style={[styles.ticketSubjectText, { color: textColor }]} numberOfLines={1}>
                      {t.subject}
                    </Text>
                    {t.assignedAgent ? (
                      <Text style={{ fontSize: 11, color: textMuted, marginTop: 2 }}>
                        Specialist: {t.assignedAgent}
                      </Text>
                    ) : null}
                  </View>
                  <ChevronRightIcon size={16} color={textMuted} />
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* 3. Still Need Help Escalation Card (Revealed after FAQ) */}
        <View style={[styles.escalationCard, { backgroundColor: cardBg, borderColor }]}>
          <Text style={[styles.escalationEyebrow, { color: textMuted }]}>UNRESOLVED ISSUE?</Text>
          <Text style={[styles.escalationTitle, { color: textColor }]}>
            Couldn't find what you're looking for?
          </Text>
          <Text style={[styles.escalationSubtitle, { color: textMuted }]}>
            If our knowledge base did not resolve your inquiry, connect directly with our 24/7 dedicated support desk.
          </Text>

          <TouchableOpacity
            testID="btn-escalate-live-chat"
            style={[styles.escalateBtn, { backgroundColor: isDark ? '#FFFFFF' : '#0E1B2C' }]}
            onPress={() => {
              setActiveChatTicketId('ticket-1001');
              setLiveChatVisible(true);
            }}
            activeOpacity={0.8}
          >
            <Text style={[styles.escalateBtnText, { color: isDark ? '#0E1B2C' : '#FFFFFF' }]}>
              Chat with Live Support Agent
            </Text>
          </TouchableOpacity>
        </View>

        {/* 4. Dedicated Ticket & Refunds Card */}
        <TouchableOpacity
          testID="btn-support-ticket-link"
          style={[styles.ticketSupportCard, { backgroundColor: cardBg, borderColor }]}
          onPress={() => {
            if (onOpenTicketSupport) {
              onOpenTicketSupport();
            } else {
              Alert.alert('Ticket Support', 'Opening ticket change and refund center');
            }
          }}
          activeOpacity={0.8}
        >
          <View
            style={[
              styles.channelIconBadge,
              { backgroundColor: isDark ? '#1E293B' : '#F1F5F9' },
            ]}
          >
            <TicketIcon size={20} color={textColor} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.ticketSupportTitle, { color: textColor }]}>
              Ticket Support & Refunds Center
            </Text>
            <Text style={[styles.ticketSupportSub, { color: textMuted }]}>
              Request itinerary changes, refunds or emergency help
            </Text>
          </View>
          <ChevronRightIcon size={18} color={textMuted} />
        </TouchableOpacity>

        {/* 5. Direct Channels */}
        <Text style={[styles.sectionTitle, { color: textMuted }]}>DIRECT SUPPORT CHANNELS</Text>
        <View style={[styles.card, { backgroundColor: cardBg, borderColor }]}>
          <TouchableOpacity
            testID="btn-support-chat"
            style={styles.channelRow}
            onPress={() => {
              setActiveChatTicketId(tickets?.[0]?.id || 'ticket-1001');
              setLiveChatVisible(true);
            }}
            activeOpacity={0.7}
          >
            <View
              style={[
                styles.channelIconBadge,
                { backgroundColor: isDark ? '#1E293B' : '#F1F5F9' },
              ]}
            >
              <SupportIcon size={20} color={textColor} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.channelTitle, { color: textColor }]}>24/7 Live Chat</Text>
              <Text style={[styles.channelSub, { color: textMuted }]}>
                Connect directly with an on-duty specialist
              </Text>
            </View>
            <ChevronRightIcon size={18} color={textMuted} />
          </TouchableOpacity>

          <TouchableOpacity
            testID="btn-support-hotline"
            style={styles.channelRow}
            onPress={() => handleChannelPress('Hotline Support', 'Calling 24/7 Helpline: 1900 6868')}
            activeOpacity={0.7}
          >
            <View
              style={[
                styles.channelIconBadge,
                { backgroundColor: isDark ? '#1E293B' : '#F1F5F9' },
              ]}
            >
              <Text style={{ fontSize: 16 }}>📞</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.channelTitle, { color: textColor }]}>Hotline Support</Text>
              <Text style={[styles.channelSub, { color: textColor, fontWeight: '800' }]}>
                1900 6868
              </Text>
            </View>
            <ChevronRightIcon size={18} color={textMuted} />
          </TouchableOpacity>

          <TouchableOpacity
            testID="btn-support-email"
            style={styles.channelRow}
            onPress={() =>
              handleChannelPress(
                'Email Support',
                'Send email to support@nomadix.app (Response in 2-4 hrs)'
              )
            }
            activeOpacity={0.7}
          >
            <View
              style={[
                styles.channelIconBadge,
                { backgroundColor: isDark ? '#1E293B' : '#F1F5F9' },
              ]}
            >
              <Text style={{ fontSize: 16 }}>✉️</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.channelTitle, { color: textColor }]}>Email Support</Text>
              <Text style={[styles.channelSub, { color: textMuted }]}>support@nomadix.app</Text>
            </View>
            <ChevronRightIcon size={18} color={textMuted} />
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* Live Support Chat Modal */}
      <LiveSupportChatModal
        visible={liveChatVisible}
        ticketId={activeChatTicketId}
        onClose={() => setLiveChatVisible(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    zIndex: 100,
  },
  header: {
    height: 56,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingBottom: 80,
  },
  searchBox: {
    height: 48,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    marginTop: 6,
    gap: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    fontWeight: '500',
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginTop: 22,
    marginBottom: 8,
    paddingLeft: 4,
  },
  card: {
    borderRadius: 20,
    padding: 12,
    borderWidth: 1,
  },
  executiveCard: {
    borderRadius: 22,
    borderWidth: 1,
    overflow: 'hidden',
    marginTop: 18,
  },
  executiveHeaderStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  stripEyebrow: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.9,
  },
  stripSubtitle: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 11,
    fontWeight: '500',
    marginTop: 1,
  },
  newInquiryBtn: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  newInquiryBtnText: {
    color: '#0E1B2C',
    fontSize: 11,
    fontWeight: '800',
  },
  composerBox: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
    marginBottom: 12,
  },
  composerLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.7,
    marginBottom: 8,
  },
  bookingChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 99,
    borderWidth: 1,
  },
  bookingChipText: {
    fontSize: 11,
    fontWeight: '700',
  },
  composerInput: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    minHeight: 68,
    textAlignVertical: 'top',
    marginBottom: 10,
  },
  submitInquiryBtn: {
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitInquiryBtnText: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  ticketRowItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 8,
    gap: 8,
  },
  ticketNumText: {
    fontSize: 11,
    fontWeight: '800',
  },
  pnrMiniBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  pnrMiniBadgeText: {
    fontSize: 10,
    fontWeight: '800',
  },
  statusMiniBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  statusMiniBadgeText: {
    fontSize: 9,
    fontWeight: '800',
  },
  ticketSubjectText: {
    fontSize: 13,
    fontWeight: '700',
    marginTop: 4,
  },
  escalationCard: {
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    marginTop: 16,
  },
  escalationEyebrow: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
  },
  escalationTitle: {
    fontSize: 15,
    fontWeight: '800',
    marginTop: 4,
  },
  escalationSubtitle: {
    fontSize: 12.5,
    lineHeight: 18,
    marginTop: 4,
    marginBottom: 14,
  },
  escalateBtn: {
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  escalateBtnText: {
    fontSize: 13,
    fontWeight: '800',
  },
  channelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    gap: 12,
  },
  channelIconBadge: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  channelTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  channelSub: {
    fontSize: 12,
    marginTop: 2,
  },
  ticketSupportCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 20,
    borderWidth: 1,
    marginTop: 16,
    gap: 12,
  },
  ticketSupportTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  ticketSupportSub: {
    fontSize: 11,
    marginTop: 2,
  },
  faqItem: {
    paddingVertical: 12,
  },
  faqHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  faqQuestion: {
    fontSize: 14,
    fontWeight: '700',
    lineHeight: 20,
  },
  faqBody: {
    marginTop: 8,
    paddingTop: 8,
  },
  faqAnswer: {
    fontSize: 13,
    lineHeight: 19,
  },
});
