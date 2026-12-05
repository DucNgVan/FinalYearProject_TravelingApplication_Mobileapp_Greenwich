import React, { useState, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  TextInput,
  ScrollView,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useThemeStore } from '../../stores/theme.store';
import { useSocialStore } from '../../stores/social.store';
import { useAuthStore } from '../../stores/auth.store';
import LucideIcon from '../common/LucideIcon';

export default function DirectMessageModal({ visible, onClose }) {
  const { mode } = useThemeStore();
  const { user } = useAuthStore();
  const conversations = useSocialStore((s) => s.conversations);
  const directoryUsers = useSocialStore((s) => s.directoryUsers);
  const activeConversationId = useSocialStore((s) => s.activeConversationId);
  const userLocation = useSocialStore((s) => s.userLocation);
  const setActiveConversation = useSocialStore((s) => s.setActiveConversation);
  const fetchConversations = useSocialStore((s) => s.fetchConversations);
  const fetchDirectoryUsers = useSocialStore((s) => s.fetchDirectoryUsers);
  const openChatWithAuthor = useSocialStore((s) => s.openChatWithAuthor);
  const sendMessage = useSocialStore((s) => s.sendMessage);

  const [draft, setDraft] = useState('');
  const [isTyping, setIsTyping] = useState(false);

  useEffect(() => {
    if (visible) {
      fetchConversations();
      fetchDirectoryUsers();
    }
  }, [visible]);

  const isDark = mode === 'dark';
  const bg = isDark ? '#121316' : '#F8FAFC';
  const cardBg = isDark ? '#1C1D21' : '#FFFFFF';
  const textColor = isDark ? '#FFFFFF' : '#0E1B2C';
  const textMuted = isDark ? '#94A3B8' : '#64748B';
  const borderColor = isDark ? '#2A2D35' : '#E2E8F0';
  const accentBg = isDark ? '#FFFFFF' : '#0E1B2C';
  const accentText = isDark ? '#0E1B2C' : '#FFFFFF';

  const currentUserId = user?.id || 'u1';
  const activeConv =
    conversations.find((c) => c.id === activeConversationId) || conversations[0] || null;

  const handleSendText = () => {
    if (!draft.trim() || !activeConv) return;
    sendMessage(activeConv.id, {
      type: 'TEXT',
      content: draft.trim(),
      senderId: currentUserId,
      senderName: user?.fullName || 'Explorer',
    });
    setDraft('');
    setIsTyping(false);
  };

  const handleSendLocationCard = () => {
    if (!activeConv) return;
    sendMessage(activeConv.id, {
      type: 'LOCATION_CARD',
      content: 'Shared my current GPS location.',
      attachment: {
        placeName: 'Current GPS Location',
        city: 'Vietnam',
        lat: userLocation.lat,
        lng: userLocation.lng,
      },
      senderId: currentUserId,
      senderName: user?.fullName || 'Explorer',
    });
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        testID="dm-modal-container"
        style={styles.backdrop}
      >
        <View style={[styles.sheet, { backgroundColor: bg, borderColor }]}>
          {/* Header */}
          <View style={[styles.header, { borderBottomColor: borderColor, backgroundColor: cardBg }]}>
            <View>
              <Text style={[styles.headerTitle, { color: textColor }]}>Messages</Text>
              <Text style={[styles.headerSub, { color: textMuted }]}>
                Direct & Group Trip Chat
              </Text>
            </View>
            <TouchableOpacity
              testID="dm-close-btn"
              onPress={onClose}
              style={[styles.closeBtn, { borderColor, backgroundColor: bg }]}
            >
              <LucideIcon name="x" size={16} color={textColor} />
            </TouchableOpacity>
          </View>

          {/* Registered Users Directory (Start 1-1 Chat) */}
          {directoryUsers.length > 0 && (
            <View style={[styles.directoryWrap, { borderBottomColor: borderColor, backgroundColor: cardBg }]}>
              <Text style={[styles.directoryLabel, { color: textMuted }]}>
                START A CONVERSATION
              </Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.directoryRow}>
                {directoryUsers.map((u) => (
                  <TouchableOpacity
                    key={u.id}
                    testID={`dm-start-user-${u.id}`}
                    style={[styles.userPill, { borderColor, backgroundColor: bg }]}
                    onPress={() =>
                      openChatWithAuthor({
                        authorId: u.id,
                        authorName: u.fullName || u.email,
                      })
                    }
                  >
                    <View style={[styles.userAvatarMini, { backgroundColor: accentBg }]}>
                      <Text style={[styles.userAvatarMiniText, { color: accentText }]}>
                        {(u.fullName || u.email || 'U').slice(0, 1).toUpperCase()}
                      </Text>
                    </View>
                    <Text style={[styles.userPillName, { color: textColor }]} numberOfLines={1}>
                      {u.fullName || u.email}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          )}

          {/* Active Conversation Tabs */}
          {conversations.length > 0 && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.convTabsRow}
              style={[styles.convTabsWrap, { borderBottomColor: borderColor }]}
            >
              {conversations.map((conv) => {
                const active = activeConv?.id === conv.id;
                return (
                  <TouchableOpacity
                    key={conv.id}
                    testID={`dm-conv-tab-${conv.id}`}
                    style={[
                      styles.convChip,
                      {
                        backgroundColor: active ? accentBg : cardBg,
                        borderColor: active ? accentBg : borderColor,
                      },
                    ]}
                    onPress={() => setActiveConversation(conv.id)}
                  >
                    <Text
                      style={[
                        styles.convChipText,
                        { color: active ? accentText : textColor },
                      ]}
                    >
                      {conv.title}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          )}

          {/* Message Thread or Clean Empty State */}
          <ScrollView style={styles.messagesScroll} contentContainerStyle={styles.messagesContent}>
            {!activeConv ? (
              <View style={styles.emptyChatBox}>
                <View style={[styles.emptyIconCircle, { backgroundColor: cardBg, borderColor }]}>
                  <LucideIcon name="message-circle" size={26} color={textMuted} />
                </View>
                <Text style={[styles.emptyChatTitle, { color: textColor }]}>
                  No conversations yet
                </Text>
                <Text style={[styles.emptyChatSub, { color: textMuted }]}>
                  Select a member above or tap Message on any post to start chatting.
                </Text>
              </View>
            ) : (activeConv.messages || []).length === 0 ? (
              <View style={styles.emptyChatBox}>
                <Text style={[styles.emptyChatTitle, { color: textColor }]}>
                  Start chatting with {activeConv.title}
                </Text>
                <Text style={[styles.emptyChatSub, { color: textMuted }]}>
                  Send a message or tap the pin icon to share a live GPS location card.
                </Text>
              </View>
            ) : (
              (activeConv.messages || []).map((msg) => {
                const isMe = msg.senderId === currentUserId || msg.senderId === 'u1';
                return (
                  <View
                    key={msg.id}
                    style={[
                      styles.bubble,
                      isMe
                        ? { alignSelf: 'flex-end', backgroundColor: '#0E1B2C' }
                        : { alignSelf: 'flex-start', backgroundColor: cardBg, borderColor, borderWidth: 1 },
                    ]}
                  >
                    {!isMe && (
                      <Text style={[styles.senderLabel, { color: textMuted }]}>{msg.senderName}</Text>
                    )}

                    {msg.type === 'LOCATION_CARD' && msg.attachment && (
                      <View style={styles.locationCard}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <LucideIcon name="map-pin" size={14} color="#F97316" />
                          <Text style={styles.locationCardTitle}>{msg.attachment.placeName}</Text>
                        </View>
                        <Text style={styles.locationCardSub}>
                          {msg.attachment.city || 'Location'} • GPS Pin
                        </Text>
                      </View>
                    )}

                    {msg.content ? (
                      <Text style={[styles.msgText, { color: isMe ? '#FFFFFF' : textColor }]}>
                        {msg.content}
                      </Text>
                    ) : null}

                    <Text
                      style={[
                        styles.receiptText,
                        { color: isMe ? '#94A3B8' : textMuted },
                      ]}
                    >
                      {isMe ? 'Seen' : 'Delivered'}
                    </Text>
                  </View>
                );
              })
            )}

            {isTyping && (
              <Text style={[styles.typingText, { color: textMuted }]}>Typing...</Text>
            )}
          </ScrollView>

          {/* Composer Bar */}
          <View style={[styles.composerRow, { borderTopColor: borderColor, backgroundColor: cardBg }]}>
            <TouchableOpacity
              testID="dm-attach-location-btn"
              style={[styles.locBtn, { borderColor, opacity: activeConv ? 1 : 0.4 }]}
              onPress={handleSendLocationCard}
              disabled={!activeConv}
            >
              <LucideIcon name="map-pin" size={18} color={textColor} />
            </TouchableOpacity>
            <TextInput
              testID="dm-message-input"
              style={[styles.input, { color: textColor, borderColor, backgroundColor: bg }]}
              placeholder={
                activeConv
                  ? `Message ${activeConv.title}...`
                  : 'Select a member above to start chatting...'
              }
              placeholderTextColor={textMuted}
              value={draft}
              editable={Boolean(activeConv)}
              onChangeText={(txt) => {
                setDraft(txt);
                setIsTyping(txt.trim().length > 0);
              }}
            />
            <TouchableOpacity
              testID="dm-send-btn"
              style={[styles.sendBtn, { backgroundColor: accentBg, opacity: activeConv ? 1 : 0.4 }]}
              onPress={handleSendText}
              disabled={!activeConv}
            >
              <LucideIcon name="send" size={16} color={accentText} />
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'flex-end',
  },
  sheet: {
    height: '86%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '800',
  },
  headerSub: {
    fontSize: 12,
    marginTop: 2,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  directoryWrap: {
    paddingTop: 10,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  directoryLabel: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.7,
    paddingHorizontal: 16,
    marginBottom: 8,
  },
  directoryRow: {
    paddingHorizontal: 16,
    gap: 8,
  },
  userPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 99,
    borderWidth: 1,
    maxWidth: 180,
  },
  userAvatarMini: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  userAvatarMiniText: {
    fontSize: 11,
    fontWeight: '800',
  },
  userPillName: {
    fontSize: 12.5,
    fontWeight: '700',
    flexShrink: 1,
  },
  convTabsWrap: {
    maxHeight: 54,
    borderBottomWidth: 1,
  },
  convTabsRow: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 8,
  },
  convChip: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 99,
    borderWidth: 1,
  },
  convChipText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  messagesScroll: {
    flex: 1,
  },
  messagesContent: {
    padding: 16,
    gap: 10,
    flexGrow: 1,
  },
  emptyChatBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
    paddingHorizontal: 28,
  },
  emptyIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  emptyChatTitle: {
    fontSize: 15.5,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 6,
  },
  emptyChatSub: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  bubble: {
    maxWidth: '82%',
    borderRadius: 16,
    padding: 12,
  },
  senderLabel: {
    fontSize: 11,
    fontWeight: '800',
    marginBottom: 4,
  },
  locationCard: {
    backgroundColor: 'rgba(249,115,22,0.12)',
    borderRadius: 10,
    padding: 8,
    marginBottom: 6,
    borderWidth: 1,
    borderColor: 'rgba(249,115,22,0.35)',
  },
  locationCardTitle: {
    color: '#F97316',
    fontSize: 12.5,
    fontWeight: '800',
  },
  locationCardSub: {
    color: '#94A3B8',
    fontSize: 11,
    marginTop: 2,
  },
  msgText: {
    fontSize: 14,
    lineHeight: 20,
  },
  receiptText: {
    fontSize: 10,
    marginTop: 4,
    textAlign: 'right',
    fontWeight: '700',
  },
  typingText: {
    fontSize: 12,
    fontStyle: 'italic',
    marginLeft: 4,
  },
  composerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    paddingBottom: 20,
    borderTopWidth: 1,
  },
  locBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  sendBtn: {
    width: 42,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
