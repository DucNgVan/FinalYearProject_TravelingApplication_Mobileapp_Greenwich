import React, { useState, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useSupportStore } from '../../stores/support.store';
import { useThemeStore } from '../../stores/theme.store';
import { useAuthStore } from '../../stores/auth.store';
import { subscribeSocketEvent } from '../../realtime/chatSocket';

export default function LiveSupportChatModal({ visible, ticketId = null, onClose }) {
  const { colors: themeColors, mode } = useThemeStore();
  const isDark = mode === 'dark';
  const { user } = useAuthStore();

  const { tickets, messagesByTicket, sendMessage, syncTicketDetails, error: storeError } = useSupportStore();
  const activeTicket = ticketId ? (tickets || []).find((t) => t.id === ticketId) || null : null;

  const messages = (ticketId && messagesByTicket[ticketId]) || [];

  const [inputText, setInputText] = useState('');

  useEffect(() => {
    if (!visible || !ticketId || typeof syncTicketDetails !== 'function') return undefined;

    const p = syncTicketDetails(ticketId);
    if (p && typeof p.catch === 'function') {
      p.catch(() => {});
    }

    const unsubNotif = subscribeSocketEvent('notification:new', (evt) => {
      if (evt?.type === 'SUPPORT' && (!evt?.metadata?.ticketId || evt.metadata.ticketId === ticketId)) {
        const synced = syncTicketDetails(ticketId);
        if (synced && typeof synced.catch === 'function') synced.catch(() => {});
      }
    });

    const unsubSupportReply = subscribeSocketEvent('support:reply', (evt) => {
      if (!evt?.ticketId || evt.ticketId === ticketId) {
        const synced = syncTicketDetails(ticketId);
        if (synced && typeof synced.catch === 'function') synced.catch(() => {});
      }
    });

    const unsubSupportUpdate = subscribeSocketEvent('support:ticket_updated', (evt) => {
      if (!evt?.ticketId || evt.ticketId === ticketId) {
        const synced = syncTicketDetails(ticketId);
        if (synced && typeof synced.catch === 'function') synced.catch(() => {});
      }
    });

    if (process.env.NODE_ENV !== 'test') {
      const interval = setInterval(() => {
        const poll = syncTicketDetails(ticketId);
        if (poll && typeof poll.catch === 'function') {
          poll.catch(() => {});
        }
      }, 6000);
      return () => {
        unsubNotif?.();
        unsubSupportReply?.();
        unsubSupportUpdate?.();
        clearInterval(interval);
      };
    }
    return () => {
      unsubNotif?.();
      unsubSupportReply?.();
      unsubSupportUpdate?.();
    };
  }, [visible, ticketId]);

  if (!visible || !ticketId) return null;

  const handleSend = () => {
    if (!inputText.trim()) return;
    const senderName = user?.fullName || user?.name || 'Me';
    sendMessage(ticketId, inputText.trim(), senderName);
    setInputText('');
  };

  const agentDisplayName = activeTicket?.assignedAgent || 'Nomadix Support Desk';
  const agentInitials = agentDisplayName
    .split(' ')
    .map((w) => w[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);

  const statusLabel =
    activeTicket?.refundStatus === 'APPROVED'
      ? 'REFUND APPROVED'
      : activeTicket?.status
      ? activeTicket.status.replace('_', ' ')
      : 'ACTIVE';

  const statusBg =
    activeTicket?.refundStatus === 'APPROVED' || activeTicket?.status === 'RESOLVED'
      ? 'rgba(16, 185, 129, 0.16)'
      : activeTicket?.status === 'IN_PROGRESS'
      ? 'rgba(56, 189, 248, 0.16)'
      : 'rgba(245, 158, 11, 0.16)';

  const statusTextCol =
    activeTicket?.refundStatus === 'APPROVED' || activeTicket?.status === 'RESOLVED'
      ? '#10B981'
      : activeTicket?.status === 'IN_PROGRESS'
      ? '#0284C7'
      : '#D97706';

  return (
    <Modal visible={visible} animationType="slide" transparent={true} onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.keyboardAvoid}
      >
        <View style={styles.backdrop} testID="live-support-chat-modal">
          <View
            style={[
              styles.container,
              {
                backgroundColor: isDark ? '#1C1D21' : '#FFFFFF',
                borderColor: isDark ? '#2A2D35' : '#E5E7EB',
              },
            ]}
          >
            {/* Header */}
            <View style={[styles.header, { borderBottomColor: isDark ? '#2A2D35' : '#E5E7EB' }]}>
              <View style={styles.agentInfoRow}>
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>{agentInitials || 'AD'}</Text>
                  <View style={styles.onlineBadge} />
                </View>
                <View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text style={[styles.agentName, { color: isDark ? '#FFFFFF' : '#111827' }]}>
                      {agentDisplayName}
                    </Text>
                    <View
                      testID="chat-ticket-status-badge"
                      style={[styles.statusPill, { backgroundColor: statusBg }]}
                    >
                      <Text style={[styles.statusPillText, { color: statusTextCol }]}>
                        {statusLabel}
                      </Text>
                    </View>
                  </View>
                  <Text style={styles.agentStatus}>
                    ● {activeTicket?.ticketNumber ? `${activeTicket.ticketNumber} • ` : ''}24/7 Omnichannel Support Desk
                  </Text>
                </View>
              </View>

              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <TouchableOpacity
                  testID="btn-sync-live-chat"
                  onPress={() => syncTicketDetails?.(ticketId)}
                  style={[styles.closeBtn, { backgroundColor: isDark ? '#2A2D35' : '#F3F4F6' }]}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.closeText, { color: isDark ? '#D1D5DB' : '#0E1B2C' }]}>↻</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={onClose}
                  style={[styles.closeBtn, { backgroundColor: isDark ? '#2A2D35' : '#F3F4F6' }]}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.closeText, { color: isDark ? '#D1D5DB' : '#4B5563' }]}>✕</Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Booking.com-Style Linked Reservation / PNR Context Banner */}
            {activeTicket?.bookingRef ? (
              <View
                testID="chat-booking-ref-banner"
                style={[
                  styles.bookingRefBanner,
                  { backgroundColor: isDark ? '#0B131F' : '#0E1B2C' },
                ]}
              >
                <View style={styles.bookingRefPill}>
                  <Text style={styles.bookingRefPillText}>{activeTicket.bookingRef}</Text>
                </View>
                <Text style={styles.bookingRefSummary} numberOfLines={1}>
                  {activeTicket.bookingSummary || activeTicket.subject}
                </Text>
              </View>
            ) : null}

            {/* Messages Scroll View */}
            <ScrollView style={styles.messagesList} showsVerticalScrollIndicator={false}>
              {messages.length === 0 ? (
                <View style={{ paddingVertical: 28, alignItems: 'center' }}>
                  <Text style={{ fontSize: 13, fontWeight: '700', color: themeColors.textMuted, textAlign: 'center' }}>
                    Your ticket is in the priority queue. A Nomadix specialist will respond here shortly — you will also receive a live notification.
                  </Text>
                </View>
              ) : null}
              {messages.map((item, idx) => {
                const isUser = item.senderRole === 'USER';
                return (
                  <View
                    key={item.id || idx}
                    style={[
                      styles.messageBubbleWrapper,
                      isUser ? styles.userBubbleAlign : styles.agentBubbleAlign,
                    ]}
                  >
                    {!isUser && (
                      <Text style={[styles.senderNameLabel, { color: themeColors.textMuted }]}>
                        {item.senderName || 'Support Specialist'}
                      </Text>
                    )}
                    <View
                      style={[
                        styles.messageBubble,
                        isUser
                          ? [
                              styles.userBubble,
                              { backgroundColor: isDark ? '#FFFFFF' : '#0E1B2C' },
                            ]
                          : [
                              styles.agentBubble,
                              {
                                backgroundColor: isDark ? '#22252B' : '#F1F5F9',
                                borderColor: isDark ? '#2A2D35' : '#E2E8F0',
                              },
                            ],
                      ]}
                    >
                      <Text
                        style={[
                          styles.messageText,
                          {
                            color: isUser
                              ? isDark
                                ? '#0E1B2C'
                                : '#FFFFFF'
                              : isDark
                              ? '#FFFFFF'
                              : '#111827',
                          },
                        ]}
                      >
                        {item.message}
                      </Text>
                    </View>
                    <Text style={[styles.timestamp, { color: themeColors.textMuted }]}>
                      {item.createdAt || 'Just now'}
                    </Text>
                  </View>
                );
              })}
            </ScrollView>

            {storeError ? (
              <View style={{ paddingHorizontal: 16, paddingVertical: 6, backgroundColor: 'rgba(239,68,68,0.1)' }}>
                <Text style={{ fontSize: 11.5, fontWeight: '700', color: '#EF4444' }}>{storeError}</Text>
              </View>
            ) : null}

            {/* Bottom Message Input Bar */}
            <View
              style={[
                styles.inputBar,
                {
                  borderTopColor: isDark ? '#2A2D35' : '#E5E7EB',
                  backgroundColor: isDark ? '#1C1D21' : '#FFFFFF',
                },
              ]}
            >
              <TextInput
                placeholder="Type your message to support..."
                placeholderTextColor={themeColors.textMuted}
                value={inputText}
                onChangeText={setInputText}
                style={[
                  styles.textInput,
                  {
                    backgroundColor: isDark ? '#121316' : '#F8FAFC',
                    color: isDark ? '#FFFFFF' : '#111827',
                    borderColor: isDark ? '#2A2D35' : '#E2E8F0',
                  },
                ]}
              />

              <TouchableOpacity
                testID="btn-send-live-chat"
                onPress={handleSend}
                style={[
                  styles.sendBtn,
                  { backgroundColor: isDark ? '#FFFFFF' : '#0E1B2C' },
                ]}
                activeOpacity={0.8}
              >
                <Text style={[styles.sendBtnText, { color: isDark ? '#0E1B2C' : '#FFFFFF' }]}>➤</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  keyboardAvoid: {
    flex: 1,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  container: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    height: '88%',
    borderWidth: 1,
    borderBottomWidth: 0,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  agentInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#0E1B2C',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  avatarText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 13,
  },
  onlineBadge: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#10B981',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  agentName: {
    fontSize: 14,
    fontWeight: '800',
  },
  statusPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  statusPillText: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  agentStatus: {
    fontSize: 11,
    color: '#10B981',
    fontWeight: '600',
    marginTop: 2,
  },
  bookingRefBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 9,
    gap: 10,
  },
  bookingRefPill: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  bookingRefPillText: {
    color: '#0E1B2C',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  bookingRefSummary: {
    flex: 1,
    color: 'rgba(255,255,255,0.88)',
    fontSize: 11.5,
    fontWeight: '600',
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: {
    fontSize: 13,
    fontWeight: '800',
  },
  messagesList: {
    flex: 1,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  messageBubbleWrapper: {
    marginBottom: 12,
    maxWidth: '82%',
  },
  userBubbleAlign: {
    alignSelf: 'flex-end',
    alignItems: 'flex-end',
  },
  agentBubbleAlign: {
    alignSelf: 'flex-start',
    alignItems: 'flex-start',
  },
  senderNameLabel: {
    fontSize: 10,
    marginBottom: 3,
    marginLeft: 4,
    fontWeight: '700',
  },
  messageBubble: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 18,
  },
  userBubble: {
    borderBottomRightRadius: 4,
  },
  agentBubble: {
    borderBottomLeftRadius: 4,
    borderWidth: 1,
  },
  messageText: {
    fontSize: 13,
    lineHeight: 18,
  },
  timestamp: {
    fontSize: 10,
    marginTop: 4,
    marginHorizontal: 4,
  },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderTopWidth: 1,
    gap: 8,
  },
  textInput: {
    flex: 1,
    height: 42,
    borderRadius: 21,
    paddingHorizontal: 16,
    fontSize: 13,
    borderWidth: 1,
  },
  sendBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnText: {
    fontSize: 16,
    fontWeight: '800',
  },
});
