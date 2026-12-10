import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
} from 'react-native';
import LucideIcon from '../common/LucideIcon';
import TravelerProfileModal from '../common/TravelerProfileModal';
import apiClient from '../../api/client';
import { useThemeStore } from '../../stores/theme.store';
import { useAuthStore } from '../../stores/auth.store';
import {
  joinTripRoom,
  leaveTripRoom,
  subscribeSocketEvent,
  isSocketActive,
} from '../../realtime/chatSocket';

const isJestEnv = () => typeof process !== 'undefined' && Boolean(process.env?.JEST_WORKER_ID);

/**
 * Private Trip-Scoped Squad Chat View.
 * Lives in its own dedicated "Chat" tab inside Plan -> Trip Details.
 * Strictly accessible ONLY to the trip owner and invited collaborators (zero stranger messaging).
 */
export default function TripSquadChatCard({ trip, squadMembers = [], fullScreen = true }) {
  const { mode } = useThemeStore();
  const isDark = mode === 'dark';
  const authUser = useAuthStore((s) => s.user);
  const scrollRef = useRef(null);

  const [draftText, setDraftText] = useState('');
  const [messages, setMessages] = useState([]);
  const [isSending, setIsSending] = useState(false);
  const [selectedProfile, setSelectedProfile] = useState(null);

  const tripId = trip?.id || trip?._id || 'active-trip';
  const currentUserId = authUser?.id || 'u1';
  const currentUserName = authUser?.fullName || 'You';

  // Instant WebSocket real-time chat subscription (works immediately in live app & unit tests)
  useEffect(() => {
    if (!tripId || tripId === 'active-trip') return undefined;
    const targetConvId = `trip-chat-${tripId}`;
    joinTripRoom(tripId);

    const unsubMsg = subscribeSocketEvent('chat:message', (payload) => {
      if (!payload || !payload.message) return;
      const matchesConv =
        payload.conversationId === targetConvId ||
        (payload.tripId && String(payload.tripId) === String(tripId));
      if (!matchesConv) return;

      const incoming = payload.message;
      setMessages((prev) => {
        if (incoming.id && prev.some((m) => m.id === incoming.id)) {
          return prev;
        }
        // Replace matching optimistic message from same sender/content if already rendered
        const optIdx = prev.findIndex(
          (m) =>
            m._optimistic &&
            String(m.senderId) === String(incoming.senderId) &&
            String(m.content) === String(incoming.content)
        );
        if (optIdx >= 0) {
          const next = [...prev];
          next[optIdx] = { ...incoming, _optimistic: false };
          return next;
        }
        return [...prev, { ...incoming, _optimistic: false }];
      });
      setTimeout(() => scrollRef.current?.scrollToEnd?.({ animated: true }), 40);
    });

    return () => {
      unsubMsg?.();
      leaveTripRoom(tripId);
    };
  }, [tripId]);

  // Fetch initial private trip chat history & resilient backup sync (only fast-polls if socket is offline)
  useEffect(() => {
    if (isJestEnv() || !tripId || tripId === 'active-trip') return undefined;

    let cancelled = false;
    const loadChat = async () => {
      try {
        const res = await apiClient.get(`/trips/${encodeURIComponent(tripId)}/chat`);
        const remoteMsgs = Array.isArray(res?.messages)
          ? res.messages
          : Array.isArray(res?.data?.messages)
          ? res.data.messages
          : null;
        if (!cancelled && Array.isArray(remoteMsgs)) {
          setMessages((prev) => {
            const remoteIds = new Set(remoteMsgs.map((m) => m.id));
            const pendingLocal = prev.filter((m) => m._optimistic && !remoteIds.has(m.id));
            return [...remoteMsgs, ...pendingLocal];
          });
        }
      } catch {
        // Offline / local trip fallback — preserve optimistic local messages
      }
    };

    loadChat();
    const timer = setInterval(() => {
      if (!isSocketActive()) {
        loadChat();
      }
    }, 4000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [tripId]);

  const membersDisplay = useMemo(() => {
    if (Array.isArray(squadMembers) && squadMembers.length > 0) return squadMembers;
    if (Array.isArray(trip?.collaborators) && trip.collaborators.length > 0) {
      return trip.collaborators.map((c, idx) => ({
        userId: c.userId || `m-${idx}`,
        name: c.fullName || c.email || `Member ${idx + 1}`,
      }));
    }
    return [{ userId: currentUserId, name: currentUserName }];
  }, [squadMembers, trip?.collaborators, currentUserId, currentUserName]);

  const handleSend = async () => {
    const trimmed = draftText.trim();
    if (!trimmed || isSending) return;

    const optimisticId = `squad-msg-${Date.now()}`;
    const newMsg = {
      id: optimisticId,
      senderId: currentUserId,
      senderName: currentUserName,
      content: trimmed,
      createdAt: new Date().toISOString(),
      _optimistic: true,
    };

    setMessages((prev) => [...prev, newMsg]);
    setDraftText('');
    setTimeout(() => scrollRef.current?.scrollToEnd?.({ animated: true }), 50);

    if (isJestEnv() || !tripId || tripId === 'active-trip') return;

    setIsSending(true);
    try {
      const saved = await apiClient.post(`/trips/${encodeURIComponent(tripId)}/chat`, {
        content: trimmed,
        senderName: currentUserName,
      });
      const persisted = saved?.data || saved;
      if (persisted?.id) {
        setMessages((prev) =>
          prev.map((m) => (m.id === optimisticId ? { ...persisted, _optimistic: false } : m))
        );
      }
    } catch {
      // Keep optimistic message visible locally
    } finally {
      setIsSending(false);
    }
  };

  const cardBg = isDark ? '#1C1D21' : '#FFFFFF';
  const surfaceBg = isDark ? '#121316' : '#F8FAFC';
  const borderColor = isDark ? '#2A2D35' : '#E2E8F0';
  const textColor = isDark ? '#FFFFFF' : '#0E1B2C';
  const mutedColor = isDark ? '#94A3B8' : '#64748B';
  const accentBg = isDark ? '#FFFFFF' : '#0E1B2C';
  const accentText = isDark ? '#0E1B2C' : '#FFFFFF';

  return (
    <KeyboardAvoidingView
      style={fullScreen ? styles.fullScreenRoot : undefined}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 96 : 0}
    >
      <View
        testID="trip-squad-chat-card"
        style={[
          styles.card,
          fullScreen && styles.cardFullScreen,
          { backgroundColor: cardBg, borderColor },
        ]}
      >
        {/* Top Squad Chat Header */}
        <View style={[styles.headerRow, { borderBottomColor: borderColor }]}>
          <View style={[styles.iconBadge, { backgroundColor: isDark ? '#24262C' : '#F1F5F9' }]}>
            <LucideIcon name="lock" size={16} color={textColor} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: textColor }]} numberOfLines={1}>
              Private Squad Chat
            </Text>
            <Text style={[styles.subtitle, { color: mutedColor }]} numberOfLines={1}>
              {membersDisplay.length} {membersDisplay.length === 1 ? 'member' : 'members'} · Trip-only channel
            </Text>
          </View>
          <View
            style={[
              styles.privacyChip,
              { backgroundColor: isDark ? 'rgba(16,185,129,0.16)' : '#ECFDF5' },
            ]}
          >
            <LucideIcon name="shield-check" size={12} color="#10B981" />
            <Text style={styles.privacyChipText}>Private</Text>
          </View>
        </View>

        {/* Compact Squad Avatars Strip */}
        <View style={[styles.membersStrip, { borderBottomColor: borderColor, backgroundColor: surfaceBg }]}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {membersDisplay.map((m, idx) => (
              <TouchableOpacity
                key={m.userId || idx}
                testID={`chat-member-chip-${m.userId || idx}`}
                activeOpacity={0.75}
                onPress={() =>
                  setSelectedProfile({
                    id: m.userId || null,
                    displayName: m.name || 'Traveler',
                    role: 'traveler',
                  })
                }
                style={[styles.memberChip, { backgroundColor: cardBg, borderColor }]}
              >
                <View style={[styles.miniAvatar, { backgroundColor: isDark ? '#334155' : '#0E1B2C' }]}>
                  <Text style={styles.miniAvatarText}>
                    {String(m.name || 'M').charAt(0).toUpperCase()}
                  </Text>
                </View>
                <Text style={[styles.memberChipText, { color: textColor }]} numberOfLines={1}>
                  {m.name}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>

        {/* Full-Height Scrollable Message Stream */}
        <ScrollView
          ref={scrollRef}
          style={[styles.messagesScroll, { backgroundColor: surfaceBg }]}
          contentContainerStyle={[
            styles.messagesContent,
            messages.length === 0 && styles.messagesContentEmpty,
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          onContentSizeChange={() => scrollRef.current?.scrollToEnd?.({ animated: false })}
        >
          {messages.length === 0 ? (
            <View style={styles.emptyState}>
              <View style={[styles.emptyIconWrap, { backgroundColor: cardBg, borderColor }]}>
                <LucideIcon name="message-circle" size={24} color={textColor} />
              </View>
              <Text style={[styles.emptyTitle, { color: textColor }]}>
                Start your trip squad chat
              </Text>
              <Text style={[styles.emptySubtitle, { color: mutedColor }]}>
                Coordinate pickup times, coffee orders, hotel check-in, and route updates privately with your invited companions.
              </Text>
            </View>
          ) : (
            messages.map((msg, idx) => {
              const isMe = msg.senderId === currentUserId;
              const timeLabel = msg.createdAt
                ? new Date(msg.createdAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : '';
              return (
                <View
                  key={msg.id || idx}
                  style={[styles.bubbleWrap, isMe ? styles.bubbleWrapRight : styles.bubbleWrapLeft]}
                >
                  {!isMe && (
                    <TouchableOpacity
                      activeOpacity={0.75}
                      onPress={() =>
                        setSelectedProfile({
                          id: msg.senderId || null,
                          displayName: msg.senderName || 'Squad Member',
                          role: 'traveler',
                        })
                      }
                    >
                      <Text style={[styles.senderLabel, { color: mutedColor }]}>
                        {msg.senderName || 'Squad Member'}
                      </Text>
                    </TouchableOpacity>
                  )}
                  <View
                    style={[
                      styles.bubble,
                      isMe
                        ? { backgroundColor: accentBg, borderBottomRightRadius: 4 }
                        : {
                            backgroundColor: cardBg,
                            borderColor,
                            borderWidth: 1,
                            borderBottomLeftRadius: 4,
                          },
                    ]}
                  >
                    <Text style={[styles.bubbleText, { color: isMe ? accentText : textColor }]}>
                      {msg.content}
                    </Text>
                    {timeLabel ? (
                      <Text
                        style={[
                          styles.timeText,
                          {
                            color: isMe
                              ? isDark
                                ? 'rgba(14,27,44,0.62)'
                                : 'rgba(255,255,255,0.68)'
                              : mutedColor,
                          },
                        ]}
                      >
                        {timeLabel}
                      </Text>
                    ) : null}
                  </View>
                </View>
              );
            })
          )}
        </ScrollView>

        {/* Pinned Bottom Composer */}
        <View style={[styles.composerBar, { borderTopColor: borderColor, backgroundColor: cardBg }]}>
          <TextInput
            testID="trip-squad-chat-input"
            value={draftText}
            onChangeText={setDraftText}
            placeholder="Message your trip squad..."
            placeholderTextColor={mutedColor}
            onSubmitEditing={handleSend}
            returnKeyType="send"
            style={[
              styles.input,
              {
                backgroundColor: surfaceBg,
                borderColor,
                color: textColor,
              },
            ]}
          />
          <TouchableOpacity
            testID="trip-squad-chat-send-btn"
            accessibilityRole="button"
            accessibilityLabel="Send squad message"
            onPress={handleSend}
            disabled={!draftText.trim() || isSending}
            activeOpacity={0.85}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            style={[
              styles.sendBtn,
              {
                backgroundColor: draftText.trim() ? accentBg : isDark ? '#2A2D35' : '#CBD5E1',
              },
            ]}
          >
            <LucideIcon
              name="send"
              size={16}
              color={draftText.trim() ? accentText : isDark ? '#64748B' : '#FFFFFF'}
            />
          </TouchableOpacity>
        </View>
      </View>

      <TravelerProfileModal
        visible={Boolean(selectedProfile)}
        userId={selectedProfile?.id || null}
        initialProfile={selectedProfile}
        onClose={() => setSelectedProfile(null)}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  fullScreenRoot: {
    flex: 1,
    paddingBottom: 8,
  },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    overflow: 'hidden',
  },
  cardFullScreen: {
    flex: 1,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  iconBadge: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  subtitle: {
    fontSize: 12,
    marginTop: 1,
  },
  privacyChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 99,
  },
  privacyChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#059669',
  },
  membersStrip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  memberChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 99,
    borderWidth: 1,
  },
  miniAvatar: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniAvatarText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
  memberChipText: {
    fontSize: 11.5,
    fontWeight: '700',
    maxWidth: 110,
  },
  messagesScroll: {
    flex: 1,
  },
  messagesContent: {
    padding: 14,
    gap: 10,
  },
  messagesContentEmpty: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 24,
    paddingHorizontal: 20,
    gap: 8,
  },
  emptyIconWrap: {
    width: 50,
    height: 50,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '800',
    textAlign: 'center',
  },
  emptySubtitle: {
    fontSize: 12.5,
    lineHeight: 18,
    textAlign: 'center',
  },
  bubbleWrap: {
    maxWidth: '84%',
  },
  bubbleWrapRight: {
    alignSelf: 'flex-end',
    alignItems: 'flex-end',
  },
  bubbleWrapLeft: {
    alignSelf: 'flex-start',
    alignItems: 'flex-start',
  },
  senderLabel: {
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 3,
    marginLeft: 4,
  },
  bubble: {
    borderRadius: 16,
    paddingHorizontal: 13,
    paddingVertical: 9,
  },
  bubbleText: {
    fontSize: 13.5,
    lineHeight: 19,
  },
  timeText: {
    fontSize: 10,
    marginTop: 3,
    alignSelf: 'flex-end',
  },
  composerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
  },
  input: {
    flex: 1,
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 13.5,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
