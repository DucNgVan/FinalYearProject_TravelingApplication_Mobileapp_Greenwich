import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  TextInput,
  ScrollView,
  RefreshControl,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  Image,
} from 'react-native';
import { useThemeStore } from '../../stores/theme.store';
import { useSocialStore } from '../../stores/social.store';
import { useAuthStore } from '../../stores/auth.store';
import LucideIcon from '../common/LucideIcon';
import ReportSafetyModal from './ReportSafetyModal';
import TravelerProfileModal from '../common/TravelerProfileModal';

function formatRelativeTime(isoString) {
  if (!isoString) return 'now';
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(isoString).getTime()) / 1000));
  if (diffSec < 60) return 'now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  const days = Math.floor(hrs / 24);
  return `${days}d`;
}

function getInitials(name) {
  const clean = String(name || 'T').trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

export default function DirectMessageModal({ visible = true, onClose, embedded = false }) {
  const { mode } = useThemeStore();
  const { user } = useAuthStore();
  const conversations = useSocialStore((s) => s.conversations);
  const directoryUsers = useSocialStore((s) => s.directoryUsers);
  const incomingRequests = useSocialStore((s) => s.incomingRequests);
  const outgoingRequests = useSocialStore((s) => s.outgoingRequests);
  const activeConversationId = useSocialStore((s) => s.activeConversationId);
  const userLocation = useSocialStore((s) => s.userLocation);
  const setActiveConversation = useSocialStore((s) => s.setActiveConversation);
  const fetchConversations = useSocialStore((s) => s.fetchConversations);
  const fetchDirectoryUsers = useSocialStore((s) => s.fetchDirectoryUsers);
  const fetchFriendRequests = useSocialStore((s) => s.fetchFriendRequests);
  const openChatWithAuthor = useSocialStore((s) => s.openChatWithAuthor);
  const createGroupConversation = useSocialStore((s) => s.createGroupConversation);
  const leaveGroupConversation = useSocialStore((s) => s.leaveGroupConversation);
  const sendFriendRequest = useSocialStore((s) => s.sendFriendRequest);
  const acceptFriendRequest = useSocialStore((s) => s.acceptFriendRequest);
  const declineFriendRequest = useSocialStore((s) => s.declineFriendRequest);
  const cancelOrRemoveFriend = useSocialStore((s) => s.cancelOrRemoveFriend);
  const markConversationRead = useSocialStore((s) => s.markConversationRead);
  const sendMessage = useSocialStore((s) => s.sendMessage);
  const submitReport = useSocialStore((s) => s.submitReport);
  const blockedUserIds = useSocialStore((s) => s.blockedUserIds) || [];
  const chatError = useSocialStore((s) => s.chatError);
  const clearChatError = useSocialStore((s) => s.clearChatError);
  const isLoadingChat = useSocialStore((s) => s.isLoadingChat);
  const onlineUserIds = useSocialStore((s) => s.onlineUserIds) || [];
  const typingByConversation = useSocialStore((s) => s.typingByConversation) || {};
  const isSocketConnected = useSocialStore((s) => s.isSocketConnected);
  const connectChatSocket = useSocialStore((s) => s.connectChatSocket);
  const joinChatRoom = useSocialStore((s) => s.joinChatRoom);
  const leaveChatRoom = useSocialStore((s) => s.leaveChatRoom);
  const emitTypingStatus = useSocialStore((s) => s.emitTypingStatus);

  const threadScrollRef = useRef(null);
  const [activeTab, setActiveTab] = useState('chats'); // 'chats' | 'friends' | 'group'
  const [searchQuery, setSearchQuery] = useState('');
  const [draft, setDraft] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [groupTitle, setGroupTitle] = useState('');
  const [selectedGroupIds, setSelectedGroupIds] = useState([]);
  const [groupError, setGroupError] = useState('');
  const [reportTarget, setReportTarget] = useState(null);
  const [selectedPeerProfile, setSelectedPeerProfile] = useState(null);

  useEffect(() => {
    if (!visible) return undefined;
    fetchConversations();
    fetchDirectoryUsers();
    if (typeof fetchFriendRequests === 'function') fetchFriendRequests();
    if (typeof connectChatSocket === 'function') connectChatSocket();

    // Resilient fallback sync (10s when Socket.IO is live, 2.5s when disconnected)
    const intervalMs = isSocketConnected ? 10000 : 2500;
    const pollTimer = setInterval(() => {
      fetchConversations({ silent: true });
    }, intervalMs);

    return () => clearInterval(pollTimer);
  }, [visible, isSocketConnected]);

  const isDark = mode === 'dark';
  const bg = isDark ? '#121316' : '#FFFFFF';
  const surfaceBg = isDark ? '#1C1D21' : '#F8FAFC';
  const cardBg = isDark ? '#1C1D21' : '#FFFFFF';
  const textColor = isDark ? '#FFFFFF' : '#0E1B2C';
  const textMuted = isDark ? '#94A3B8' : '#64748B';
  const borderColor = isDark ? '#2A2D35' : '#E2E8F0';
  const accentBg = isDark ? '#FFFFFF' : '#0E1B2C';
  const accentText = isDark ? '#0E1B2C' : '#FFFFFF';

  const currentUserId = user?.id || 'u1';
  const currentUserEmail = String(user?.email || '').trim().toLowerCase();

  // Strictly filter out current user (by BOTH id & email) so you can NEVER message or befriend yourself
  const otherUsers = useMemo(
    () =>
      (directoryUsers || []).filter((u) => {
        if (!u || !u.id) return false;
        if (u.id === currentUserId) return false;
        if (currentUserEmail && String(u.email || '').trim().toLowerCase() === currentUserEmail) {
          return false;
        }
        return true;
      }),
    [directoryUsers, currentUserId, currentUserEmail]
  );

  // Filter out any legacy invalid self-only conversations & sort newest-first (Messenger inbox order)
  const validConversations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (conversations || [])
      .filter((c) => {
        const others = (c.participants || []).filter((id) => id !== currentUserId);
        if (others.length < 1) return false;
        if (!c.isGroup && others.some((id) => blockedUserIds.includes(id))) return false;
        return true;
      })
      .filter((c) => {
        if (!q) return true;
        const lastMsg = (c.messages || [])[(c.messages || []).length - 1];
        return (
          String(c.title || '').toLowerCase().includes(q) ||
          String(lastMsg?.content || '').toLowerCase().includes(q)
        );
      })
      .sort(
        (a, b) =>
          new Date(b.lastMessageAt || b.createdAt || 0).getTime() -
          new Date(a.lastMessageAt || a.createdAt || 0).getTime()
      );
  }, [conversations, currentUserId, searchQuery]);

  // Only open thread view when activeConversationId explicitly points to a valid conversation
  const openConv = useMemo(
    () =>
      activeConversationId
        ? (conversations || []).find((c) => c.id === activeConversationId) || null
        : null,
    [conversations, activeConversationId]
  );

  // Join/leave active Socket.IO conversation room for instant typing & thread updates
  useEffect(() => {
    if (!visible || !openConv?.id) return undefined;
    if (typeof joinChatRoom === 'function') joinChatRoom(openConv.id);
    return () => {
      if (typeof leaveChatRoom === 'function') leaveChatRoom(openConv.id);
    };
  }, [visible, openConv?.id]);

  // Auto-mark incoming messages as read & auto-scroll thread to newest message
  const openConvMsgCount = openConv?.messages?.length || 0;
  useEffect(() => {
    if (!visible || !openConv) return;
    const msgs = openConv.messages || [];
    const lastMsg = msgs[msgs.length - 1];
    const hasUnreadIncoming =
      lastMsg &&
      lastMsg.senderId !== currentUserId &&
      !(openConv.readBy || []).includes(currentUserId);
    if (hasUnreadIncoming) {
      markConversationRead(openConv.id, currentUserId);
    }
    if (threadScrollRef.current?.scrollToEnd) {
      threadScrollRef.current.scrollToEnd({ animated: true });
    }
  }, [visible, openConv?.id, openConvMsgCount]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return otherUsers;
    if (q.includes('@')) {
      // Privacy-first email search: require EXACT full email match (zero partial email prefix leakage)
      return otherUsers.filter(
        (u) => String(u.email || '').trim().toLowerCase() === q
      );
    }
    return otherUsers.filter((u) =>
      String(u.fullName || '').toLowerCase().includes(q)
    );
  }, [otherUsers, searchQuery]);

  const friendsList = useMemo(
    () => filteredUsers.filter((u) => u.friendshipStatus === 'ACCEPTED'),
    [filteredUsers]
  );
  const allFriends = useMemo(
    () => otherUsers.filter((u) => u.friendshipStatus === 'ACCEPTED'),
    [otherUsers]
  );
  const pendingSentList = useMemo(
    () => filteredUsers.filter((u) => u.friendshipStatus === 'PENDING_SENT'),
    [filteredUsers]
  );
  const discoverList = useMemo(
    () =>
      filteredUsers.filter(
        (u) =>
          u.friendshipStatus !== 'ACCEPTED' &&
          u.friendshipStatus !== 'PENDING_SENT' &&
          u.friendshipStatus !== 'BLOCKED'
      ),
    [filteredUsers]
  );

  const handleOpenFriendChat = (targetUser) => {
    if (!targetUser || targetUser.id === currentUserId) return;
    if (targetUser.friendshipStatus !== 'ACCEPTED') return;
    const convId = openChatWithAuthor({
      authorId: targetUser.id,
      authorName: targetUser.fullName || targetUser.email,
      currentUserId,
    });
    if (convId) {
      setActiveTab('chats');
      markConversationRead(convId, currentUserId);
    }
  };

  const handleOpenInboxRow = (conv) => {
    setActiveConversation(conv.id);
    markConversationRead(conv.id, currentUserId);
  };

  const handleBackToInbox = () => {
    setActiveConversation(null);
    setDraft('');
    setIsTyping(false);
  };

  const handleToggleGroupMember = (userId) => {
    if (userId === currentUserId) return;
    setGroupError('');
    setSelectedGroupIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  };

  const handleCreateGroup = () => {
    if (selectedGroupIds.length < 2) {
      setGroupError('Select at least 2 friends to create a group chat.');
      return;
    }
    const createdId = createGroupConversation({
      title: groupTitle.trim() || 'Trip Squad Group',
      memberIds: selectedGroupIds,
      currentUserId,
    });
    if (createdId) {
      setGroupTitle('');
      setSelectedGroupIds([]);
      setGroupError('');
      setActiveTab('chats');
    }
  };

  const handleSendText = () => {
    if (!draft.trim() || !openConv) return;
    sendMessage(openConv.id, {
      type: 'TEXT',
      content: draft.trim(),
      senderId: currentUserId,
      senderName: user?.fullName || 'Explorer',
    });
    if (typeof emitTypingStatus === 'function') {
      emitTypingStatus({
        conversationId: openConv.id,
        isTyping: false,
        userName: user?.fullName || 'Explorer',
      });
    }
    setDraft('');
    setIsTyping(false);
  };

  const handleSendLocationCard = () => {
    if (!openConv) return;
    sendMessage(openConv.id, {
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

  if (!visible) return null;

  const isThreadOpen = activeTab === 'chats' && Boolean(openConv);

  const renderInboxAvatar = (conv) => {
    if (conv.isGroup) {
      const profiles = conv.participantProfiles || [];
      const initialsA = getInitials(profiles[0]?.fullName || conv.title);
      const initialsB = getInitials(profiles[1]?.fullName || 'SQ');
      return (
        <View testID={`dm-group-stacked-avatar-${conv.id}`} style={styles.groupAvatarBox}>
          <View
            style={[
              styles.groupAvatarBack,
              { backgroundColor: isDark ? '#334155' : '#CBD5E1', borderColor: bg },
            ]}
          >
            <Text style={[styles.groupAvatarText, { color: isDark ? '#FFFFFF' : '#0F172A' }]}>
              {initialsA}
            </Text>
          </View>
          <View
            style={[
              styles.groupAvatarFront,
              { backgroundColor: accentBg, borderColor: bg },
            ]}
          >
            <Text style={[styles.groupAvatarText, { color: accentText }]}>{initialsB}</Text>
          </View>
        </View>
      );
    }

    const avatarUrl = conv.participantProfiles?.[0]?.avatarUrl || null;
    return (
      <View style={styles.avatarWrap}>
        {avatarUrl ? (
          <Image source={{ uri: avatarUrl }} style={styles.avatarImage} />
        ) : (
          <View
            style={[
              styles.avatarCircle,
              { backgroundColor: isDark ? '#2A2D35' : '#0E1B2C' },
            ]}
          >
            <Text style={styles.avatarInitials}>{getInitials(conv.title)}</Text>
          </View>
        )}
        {(() => {
          const otherIds = (conv.participants || []).filter((id) => id !== currentUserId);
          const isOtherOnline =
            !isSocketConnected || otherIds.some((id) => onlineUserIds.includes(id));
          return (
            <View
              style={[
                styles.onlineDot,
                {
                  borderColor: bg,
                  backgroundColor: isOtherOnline ? '#22C55E' : '#94A3B8',
                },
              ]}
            />
          );
        })()}
      </View>
    );
  };

  const content = (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      testID={embedded ? 'chat-screen-root' : 'dm-modal-container'}
      style={embedded ? [styles.embeddedContainer, { backgroundColor: bg }] : styles.backdrop}
    >
      <View
        style={[
          embedded ? styles.embeddedSheet : styles.sheet,
          { backgroundColor: bg, borderColor },
        ]}
      >
        {/* THREAD VIEW (Opened when tapping any saved conversation row) */}
        {isThreadOpen ? (
          <View testID="dm-thread-view" style={{ flex: 1 }}>
            {/* Thread Header with Back Arrow */}
            <View style={[styles.threadHeader, { borderBottomColor: borderColor, backgroundColor: cardBg }]}>
              <TouchableOpacity
                testID="dm-back-to-inbox-btn"
                accessibilityRole="button"
                accessibilityLabel="Back to conversations"
                onPress={handleBackToInbox}
                style={[styles.backBtn, { borderColor, backgroundColor: surfaceBg }]}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <LucideIcon name="arrow-left" size={18} color={textColor} />
              </TouchableOpacity>

              {openConv.isGroup ? (
                <View style={styles.threadHeaderMeta}>
                  <Text style={[styles.threadTitle, { color: textColor }]} numberOfLines={1}>
                    {openConv.title}
                  </Text>
                  <Text style={[styles.threadSub, { color: textMuted }]}>
                    {`Group · ${(openConv.participants || []).length} members`}
                  </Text>
                </View>
              ) : (
                <TouchableOpacity
                  testID="dm-thread-peer-profile-btn"
                  activeOpacity={0.75}
                  style={styles.threadHeaderMeta}
                  onPress={() => {
                    const otherId = (openConv.participants || []).find((id) => id !== currentUserId) || null;
                    const peerMeta = (openConv.participantProfiles || []).find((p) => p && String(p.id) !== String(currentUserId)) || {};
                    setSelectedPeerProfile({
                      id: otherId,
                      displayName: openConv.title || peerMeta.fullName || 'Traveler',
                      avatarUrl: peerMeta.avatarUrl || null,
                      role: 'traveler',
                    });
                  }}
                >
                  <Text style={[styles.threadTitle, { color: textColor }]} numberOfLines={1}>
                    {openConv.title}
                  </Text>
                  <Text style={[styles.threadSub, { color: textMuted }]}>
                    Friend · Active now
                  </Text>
                </TouchableOpacity>
              )}

              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <TouchableOpacity
                  testID="dm-thread-safety-btn"
                  accessibilityRole="button"
                  accessibilityLabel="Report or block conversation"
                  onPress={() => {
                    const otherId = (openConv.participants || []).find((id) => id !== currentUserId) || null;
                    setReportTarget({
                      targetType: 'CONVERSATION',
                      targetId: openConv.id,
                      targetUserId: !openConv.isGroup ? otherId : null,
                      targetLabel: openConv.title,
                    });
                  }}
                  style={[styles.backBtn, { borderColor, backgroundColor: surfaceBg }]}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <LucideIcon name="shield-check" size={17} color="#F59E0B" />
                </TouchableOpacity>

                {openConv.isGroup ? (
                  <TouchableOpacity
                    testID="dm-leave-group-btn"
                    onPress={() => {
                      leaveGroupConversation(openConv.id, currentUserId);
                      setActiveConversation(null);
                    }}
                  >
                    <Text style={styles.leaveGroupText}>Leave</Text>
                  </TouchableOpacity>
                ) : !embedded ? (
                  <TouchableOpacity
                    testID="dm-close-btn"
                    accessibilityRole="button"
                    accessibilityLabel="Close messages"
                    onPress={onClose}
                    style={[styles.closeBtn, { borderColor, backgroundColor: surfaceBg }]}
                  >
                    <LucideIcon name="x" size={16} color={textColor} />
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>

            {/* Message Thread Stream */}
            <ScrollView
              ref={threadScrollRef}
              style={styles.messagesScroll}
              contentContainerStyle={styles.messagesContent}
              onContentSizeChange={() => threadScrollRef.current?.scrollToEnd?.({ animated: false })}
            >
              {(openConv.messages || []).length === 0 ? (
                <View style={styles.emptyChatBox}>
                  <Text style={[styles.emptyChatTitle, { color: textColor }]}>
                    Start chatting with {openConv.title}
                  </Text>
                  <Text style={[styles.emptyChatSub, { color: textMuted }]}>
                    Send a message or share a live GPS pin below.
                  </Text>
                </View>
              ) : (
                (openConv.messages || []).map((msg) => {
                  const isMe = msg.senderId === currentUserId;
                  const seenByOther = (msg.readBy || []).some((id) => id !== currentUserId);
                  return (
                    <View
                      key={msg.id}
                      style={[
                        styles.bubble,
                        isMe
                          ? { alignSelf: 'flex-end', backgroundColor: '#0E1B2C' }
                          : {
                              alignSelf: 'flex-start',
                              backgroundColor: surfaceBg,
                              borderColor,
                              borderWidth: 1,
                            },
                      ]}
                    >
                      {!isMe && openConv.isGroup && (
                        <Text style={[styles.senderLabel, { color: textMuted }]}>{msg.senderName}</Text>
                      )}

                      {msg.type === 'LOCATION_CARD' && msg.attachment && (
                        <View style={styles.locationCard}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            <LucideIcon name="map-pin" size={14} color="#F97316" />
                            <Text style={styles.locationCardTitle}>{msg.attachment.placeName}</Text>
                          </View>
                          <Text style={styles.locationCardSub}>
                            {msg.attachment.city || 'Location'} · GPS Pin
                          </Text>
                        </View>
                      )}

                      {msg.content ? (
                        <Text style={[styles.msgText, { color: isMe ? '#FFFFFF' : textColor }]}>
                          {msg.content}
                        </Text>
                      ) : null}

                      {isMe && (
                        <Text
                          style={[
                            styles.receiptText,
                            { color: seenByOther ? '#38BDF8' : '#94A3B8' },
                          ]}
                        >
                          {m.deliveryStatus === 'FAILED'
                            ? '! Failed'
                            : m.deliveryStatus === 'SENDING'
                            ? 'Sending...'
                            : seenByOther
                            ? '✓✓ Read'
                            : '✓ Sent'}
                        </Text>
                      )}
                    </View>
                  );
                })
              )}

              {(() => {
                const remoteTyping = openConv?.id ? typingByConversation[openConv.id] : null;
                if (remoteTyping && remoteTyping.isTyping && remoteTyping.userId !== currentUserId) {
                  return (
                    <Text style={[styles.typingText, { color: textMuted }]}>
                      {remoteTyping.userName || 'Traveler'} is typing...
                    </Text>
                  );
                }
                if (isTyping) {
                  return <Text style={[styles.typingText, { color: textMuted }]}>Typing...</Text>;
                }
                return null;
              })()}
            </ScrollView>

            {chatError ? (
              <TouchableOpacity
                testID="dm-chat-error-banner"
                onPress={() => clearChatError && clearChatError()}
                style={{
                  backgroundColor: '#FEF2F2',
                  borderTopWidth: 1,
                  borderTopColor: '#FECACA',
                  paddingHorizontal: 14,
                  paddingVertical: 8,
                }}
              >
                <Text style={{ color: '#B91C1C', fontSize: 12, fontWeight: '700' }}>
                  {chatError} (Tap to dismiss)
                </Text>
              </TouchableOpacity>
            ) : null}

            {/* Bottom Composer */}
            <View style={[styles.composerBar, { backgroundColor: cardBg, borderTopColor: borderColor }]}>
              <TouchableOpacity
                testID="dm-attach-location-btn"
                onPress={handleSendLocationCard}
                style={[styles.attachBtn, { borderColor, backgroundColor: surfaceBg }]}
              >
                <LucideIcon name="map-pin" size={18} color={textColor} />
              </TouchableOpacity>
              <TextInput
                testID="dm-message-input"
                value={draft}
                onChangeText={(txt) => {
                  setDraft(txt);
                  const nowTyping = txt.trim().length > 0;
                  setIsTyping(nowTyping);
                  if (openConv?.id && typeof emitTypingStatus === 'function') {
                    emitTypingStatus({
                      conversationId: openConv.id,
                      isTyping: nowTyping,
                      userName: user?.fullName || 'Explorer',
                    });
                  }
                }}
                placeholder="Write a message..."
                placeholderTextColor={textMuted}
                style={[styles.input, { color: textColor, backgroundColor: surfaceBg, borderColor }]}
                returnKeyType="send"
                onSubmitEditing={handleSendText}
              />
              <TouchableOpacity
                testID="dm-send-btn"
                onPress={handleSendText}
                disabled={!draft.trim()}
                style={[
                  styles.sendBtn,
                  { backgroundColor: accentBg, opacity: draft.trim() ? 1 : 0.45 },
                ]}
              >
                <LucideIcon name="send" size={16} color={accentText} />
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          /* MASTER VIEW: Messenger Inbox | Friends | + New Group */
          <View style={{ flex: 1 }}>
            {/* Top Header */}
            <View style={[styles.header, { borderBottomColor: borderColor, backgroundColor: bg }]}>
              <View>
                <Text style={[styles.headerTitle, { color: textColor }]}>Chats</Text>
                <Text style={[styles.headerSub, { color: textMuted }]}>
                  Friends-only direct & squad messaging
                </Text>
              </View>
              {!embedded && (
                <TouchableOpacity
                  testID="dm-close-btn"
                  accessibilityRole="button"
                  accessibilityLabel="Close messages"
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  onPress={onClose}
                  style={[styles.closeBtn, { borderColor, backgroundColor: surfaceBg }]}
                >
                  <LucideIcon name="x" size={16} color={textColor} />
                </TouchableOpacity>
              )}
            </View>

            {/* Segmented Pill Tabs: Chats | Friends | + New Group */}
            <View style={[styles.tabBar, { backgroundColor: bg, borderBottomColor: borderColor }]}>
              {[
                { id: 'chats', label: `Chats (${validConversations.length})`, testID: 'dm-tab-chats' },
                {
                  id: 'friends',
                  label: `Friends${incomingRequests.length > 0 ? ` (${incomingRequests.length})` : ''}`,
                  testID: 'dm-tab-friends',
                },
                { id: 'group', label: '+ New Group', testID: 'dm-tab-group' },
              ].map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <TouchableOpacity
                    key={tab.id}
                    testID={tab.testID}
                    style={[
                      styles.tabPill,
                      {
                        backgroundColor: active ? accentBg : surfaceBg,
                        borderColor: active ? accentBg : borderColor,
                      },
                    ]}
                    onPress={() => {
                      setActiveTab(tab.id);
                      if (tab.id !== 'chats') setActiveConversation(null);
                    }}
                  >
                    <Text style={[styles.tabPillText, { color: active ? accentText : textColor }]}>
                      {tab.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Search Input (for Chats & Friends) */}
            {(activeTab === 'chats' || activeTab === 'friends') && (
              <View style={[styles.searchBarWrap, { backgroundColor: bg }]}>
                <View style={[styles.searchInputBox, { backgroundColor: surfaceBg, borderColor }]}>
                  <LucideIcon name="search" size={15} color={textMuted} />
                  <TextInput
                    testID="dm-search-input"
                    value={searchQuery}
                    onChangeText={setSearchQuery}
                    placeholder={
                      activeTab === 'chats' ? 'Search conversations...' : 'Search travelers or friends...'
                    }
                    placeholderTextColor={textMuted}
                    style={[styles.searchInput, { color: textColor }]}
                  />
                </View>
              </View>
            )}

            {/* TAB 1: MESSENGER-STYLE VERTICAL CONVERSATION INBOX */}
            {activeTab === 'chats' && (
              <ScrollView
                testID="dm-inbox-list"
                style={styles.messagesScroll}
                contentContainerStyle={styles.inboxContent}
                refreshControl={
                  <RefreshControl
                    refreshing={Boolean(isLoadingChat)}
                    onRefresh={() => {
                      fetchConversations();
                      fetchDirectoryUsers();
                      if (typeof fetchFriendRequests === 'function') fetchFriendRequests();
                    }}
                  />
                }
              >
                {validConversations.length === 0 ? (
                  <View style={styles.emptyChatBox}>
                    <View style={[styles.emptyIconCircle, { backgroundColor: surfaceBg, borderColor }]}>
                      <LucideIcon name="message-circle" size={26} color={textMuted} />
                    </View>
                    <Text style={[styles.emptyChatTitle, { color: textColor }]}>
                      No conversations yet
                    </Text>
                    <Text style={[styles.emptyChatSub, { color: textMuted }]}>
                      Connect with travelers in the Friends tab first. Once accepted, tap Chat to start messaging.
                    </Text>
                  </View>
                ) : (
                  validConversations.map((conv) => {
                    const messages = conv.messages || [];
                    const lastMsg = messages[messages.length - 1] || null;
                    const isUnread = !(conv.readBy || []).includes(currentUserId);
                    const lastFromMe = lastMsg && lastMsg.senderId === currentUserId;
                    const seenByOther =
                      lastFromMe && (lastMsg.readBy || []).some((id) => id !== currentUserId);
                    const relTime = formatRelativeTime(
                      lastMsg?.createdAt || conv.lastMessageAt || conv.createdAt
                    );

                    let previewText = 'Start a conversation';
                    if (lastMsg) {
                      const rawBody =
                        lastMsg.type === 'LOCATION_CARD'
                          ? 'Sent a location pin.'
                          : lastMsg.content || 'Sent an attachment.';
                      previewText = lastFromMe ? `You: ${rawBody}` : rawBody;
                    }

                    return (
                      <TouchableOpacity
                        key={conv.id}
                        testID={`dm-conv-row-${conv.id}`}
                        accessibilityRole="button"
                        accessibilityLabel={`Conversation with ${conv.title}`}
                        style={styles.inboxRow}
                        onPress={() => handleOpenInboxRow(conv)}
                        activeOpacity={0.72}
                      >
                        {renderInboxAvatar(conv)}

                        <View style={styles.inboxTextCol}>
                          <Text
                            style={[
                              styles.inboxName,
                              { color: textColor },
                              isUnread && styles.inboxNameUnread,
                            ]}
                            numberOfLines={1}
                          >
                            {conv.title}
                          </Text>
                          <View style={styles.inboxPreviewRow}>
                            <Text
                              style={[
                                styles.inboxPreviewText,
                                { color: isUnread ? textColor : textMuted },
                                isUnread && styles.inboxPreviewUnread,
                              ]}
                              numberOfLines={1}
                            >
                              {previewText}
                            </Text>
                            <Text style={[styles.inboxTimeDot, { color: textMuted }]}>
                              {' '}· {relTime}
                            </Text>
                          </View>
                        </View>

                        {/* Right status indicator: Blue unread dot OR mini seen badge */}
                        <View style={styles.inboxRightCol}>
                          {isUnread ? (
                            <View
                              testID={`dm-unread-dot-${conv.id}`}
                              style={styles.messengerUnreadDot}
                            />
                          ) : seenByOther ? (
                            <View
                              testID={`dm-seen-badge-${conv.id}`}
                              style={[
                                styles.seenMiniAvatar,
                                { backgroundColor: isDark ? '#334155' : '#CBD5E1' },
                              ]}
                            >
                              <Text style={[styles.seenMiniText, { color: textColor }]}>
                                {getInitials(conv.title).slice(0, 1)}
                              </Text>
                            </View>
                          ) : null}
                        </View>
                      </TouchableOpacity>
                    );
                  })
                )}
              </ScrollView>
            )}

            {/* TAB 2: FRIENDS & REQUESTS (Strict Friends-Only Messaging) */}
            {activeTab === 'friends' && (
              <ScrollView style={styles.messagesScroll} contentContainerStyle={styles.friendsContent}>
                {/* Incoming Friend Requests */}
                {incomingRequests.length > 0 && (
                  <View style={styles.sectionBlock}>
                    <Text style={[styles.sectionTitle, { color: textMuted }]}>
                      INCOMING FRIEND REQUESTS ({incomingRequests.length})
                    </Text>
                    {incomingRequests.map((req) => {
                      const displayName = req.requesterName || req.requesterEmail || 'Traveler';
                      return (
                        <View
                          key={req.requesterId}
                          style={[styles.contactRow, { backgroundColor: surfaceBg, borderColor }]}
                        >
                          <TouchableOpacity
                            style={styles.contactLeft}
                            activeOpacity={0.75}
                            onPress={() =>
                              setSelectedPeerProfile({
                                id: req.requesterId || null,
                                displayName,
                                role: 'traveler',
                              })
                            }
                          >
                            <View style={[styles.userAvatarMini, { backgroundColor: accentBg }]}>
                              <Text style={[styles.userAvatarMiniText, { color: accentText }]}>
                                {getInitials(displayName)}
                              </Text>
                            </View>
                            <View style={{ flex: 1 }}>
                              <Text style={[styles.contactName, { color: textColor }]} numberOfLines={1}>
                                {displayName}
                              </Text>
                              {req.requesterEmail ? (
                                <Text style={[styles.contactSub, { color: textMuted }]} numberOfLines={1}>
                                  {req.requesterEmail}
                                </Text>
                              ) : null}
                            </View>
                          </TouchableOpacity>
                          <View style={styles.contactActions}>
                            <TouchableOpacity
                              testID={`dm-accept-friend-${req.requesterId}`}
                              style={[styles.actionSmallBtn, { backgroundColor: accentBg }]}
                              onPress={() => acceptFriendRequest(req.requesterId)}
                            >
                              <Text style={[styles.actionSmallText, { color: accentText }]}>Accept</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              testID={`dm-decline-friend-${req.requesterId}`}
                              style={[styles.actionSmallBtn, { backgroundColor: bg, borderWidth: 1, borderColor }]}
                              onPress={() => declineFriendRequest(req.requesterId)}
                            >
                              <Text style={[styles.actionSmallText, { color: textMuted }]}>Decline</Text>
                            </TouchableOpacity>
                          </View>
                        </View>
                      );
                    })}
                  </View>
                )}

                {/* Accepted Friends (ONLY group allowed to open Chat!) */}
                <View style={styles.sectionBlock}>
                  <Text style={[styles.sectionTitle, { color: textMuted }]}>
                    FRIENDS ({friendsList.length})
                  </Text>
                  {friendsList.length === 0 ? (
                    <Text style={[styles.emptyHint, { color: textMuted }]}>
                      No friends yet. Send a friend request below — once accepted, you can chat anytime.
                    </Text>
                  ) : (
                    friendsList.map((u) => (
                      <View
                        key={u.id}
                        style={[styles.contactRow, { backgroundColor: surfaceBg, borderColor }]}
                      >
                        <TouchableOpacity
                          style={styles.contactLeft}
                          activeOpacity={0.75}
                          onPress={() =>
                            setSelectedPeerProfile({
                              id: u.id || null,
                              displayName: u.fullName || 'Traveler',
                              avatarUrl: u.avatarUrl || null,
                              role: 'traveler',
                            })
                          }
                        >
                          <View style={[styles.userAvatarMini, { backgroundColor: accentBg }]}>
                            <Text style={[styles.userAvatarMiniText, { color: accentText }]}>
                              {getInitials(u.fullName || u.email)}
                            </Text>
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={[styles.contactName, { color: textColor }]} numberOfLines={1}>
                              {u.fullName || u.email}
                            </Text>
                            <Text style={[styles.contactSub, { color: textMuted }]} numberOfLines={1}>
                              Friend · Connected
                            </Text>
                          </View>
                        </TouchableOpacity>
                        <View style={styles.contactActions}>
                          <TouchableOpacity
                            testID={`dm-start-user-${u.id}`}
                            style={[styles.actionSmallBtn, { backgroundColor: accentBg }]}
                            onPress={() => handleOpenFriendChat(u)}
                          >
                            <Text style={[styles.actionSmallText, { color: accentText }]}>Chat</Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            testID={`dm-unfriend-${u.id}`}
                            style={[styles.actionSmallBtn, { backgroundColor: bg, borderWidth: 1, borderColor }]}
                            onPress={() => cancelOrRemoveFriend(u.id)}
                          >
                            <Text style={[styles.actionSmallText, { color: textMuted }]}>Remove</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    ))
                  )}
                </View>

                {/* Outgoing Pending Friend Requests */}
                {pendingSentList.length > 0 && (
                  <View style={styles.sectionBlock}>
                    <Text style={[styles.sectionTitle, { color: textMuted }]}>
                      SENT REQUESTS ({pendingSentList.length})
                    </Text>
                    {pendingSentList.map((u) => (
                      <View
                        key={u.id}
                        style={[styles.contactRow, { backgroundColor: surfaceBg, borderColor }]}
                      >
                        <TouchableOpacity
                          style={styles.contactLeft}
                          activeOpacity={0.75}
                          onPress={() =>
                            setSelectedPeerProfile({
                              id: u.id || null,
                              displayName: u.fullName || 'Traveler',
                              avatarUrl: u.avatarUrl || null,
                              role: 'traveler',
                            })
                          }
                        >
                          <View style={[styles.userAvatarMini, { backgroundColor: isDark ? '#334155' : '#E2E8F0' }]}>
                            <Text style={[styles.userAvatarMiniText, { color: textColor }]}>
                              {getInitials(u.fullName || u.email)}
                            </Text>
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={[styles.contactName, { color: textColor }]} numberOfLines={1}>
                              {u.fullName || u.email}
                            </Text>
                            <Text style={[styles.contactSub, { color: textMuted }]} numberOfLines={1}>
                              Requested
                            </Text>
                          </View>
                        </TouchableOpacity>
                        <TouchableOpacity
                          testID={`dm-cancel-friend-${u.id}`}
                          style={[styles.actionSmallBtn, { backgroundColor: bg, borderWidth: 1, borderColor }]}
                          onPress={() => cancelOrRemoveFriend(u.id)}
                        >
                          <Text style={[styles.actionSmallText, { color: textMuted }]}>Cancel</Text>
                        </TouchableOpacity>
                      </View>
                    ))}
                  </View>
                )}

                {/* Discover Travelers (STRICTLY Add Friend ONLY — NO direct Chat button) */}
                <View style={styles.sectionBlock}>
                  <Text style={[styles.sectionTitle, { color: textMuted }]}>
                    DISCOVER TRAVELERS ({discoverList.length})
                  </Text>
                  {discoverList.length === 0 ? (
                    <Text style={[styles.emptyHint, { color: textMuted }]}>
                      No new travelers found.
                    </Text>
                  ) : (
                    discoverList.map((u) => (
                      <View
                        key={u.id}
                        style={[styles.contactRow, { backgroundColor: surfaceBg, borderColor }]}
                      >
                        <TouchableOpacity
                          style={styles.contactLeft}
                          activeOpacity={0.75}
                          onPress={() =>
                            setSelectedPeerProfile({
                              id: u.id || null,
                              displayName: u.fullName || 'Traveler',
                              avatarUrl: u.avatarUrl || null,
                              role: 'traveler',
                            })
                          }
                        >
                          <View style={[styles.userAvatarMini, { backgroundColor: isDark ? '#334155' : '#E2E8F0' }]}>
                            <Text style={[styles.userAvatarMiniText, { color: textColor }]}>
                              {getInitials(u.fullName || u.email)}
                            </Text>
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={[styles.contactName, { color: textColor }]} numberOfLines={1}>
                              {u.fullName || u.email}
                            </Text>
                            <Text style={[styles.contactSub, { color: textMuted }]} numberOfLines={1}>
                              Nomadix Traveler · Tap to connect
                            </Text>
                          </View>
                        </TouchableOpacity>
                        <View style={styles.contactActions}>
                          <TouchableOpacity
                            testID={`dm-add-friend-${u.id}`}
                            style={[styles.actionSmallBtn, { backgroundColor: accentBg }]}
                            onPress={() => sendFriendRequest(u.id)}
                          >
                            <Text style={[styles.actionSmallText, { color: accentText }]}>+ Add Friend</Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            testID={`dm-report-user-${u.id}`}
                            style={[styles.actionSmallBtn, { backgroundColor: bg, borderWidth: 1, borderColor }]}
                            onPress={() =>
                              setReportTarget({
                                targetType: 'USER',
                                targetId: u.id,
                                targetUserId: u.id,
                                targetLabel: u.fullName || u.email,
                              })
                            }
                          >
                            <Text style={[styles.actionSmallText, { color: '#F59E0B' }]}>Report</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    ))
                  )}
                </View>
              </ScrollView>
            )}

            {/* TAB 3: NEW GROUP CHAT (Accepted Friends Only — Min 2 Friends) */}
            {activeTab === 'group' && (
              <ScrollView style={styles.messagesScroll} contentContainerStyle={styles.friendsContent}>
                <Text style={[styles.sectionTitle, { color: textMuted }]}>GROUP NAME</Text>
                <TextInput
                  testID="dm-group-title-input"
                  style={[
                    styles.groupTitleInput,
                    { color: textColor, backgroundColor: surfaceBg, borderColor },
                  ]}
                  value={groupTitle}
                  onChangeText={setGroupTitle}
                  placeholder="e.g. Da Nang Summer Crew"
                  placeholderTextColor={textMuted}
                />

                <Text style={[styles.sectionTitle, { color: textMuted, marginTop: 14 }]}>
                  SELECT FRIENDS (MIN 2 FRIENDS · {selectedGroupIds.length} SELECTED)
                </Text>

                {allFriends.length < 2 ? (
                  <Text style={[styles.emptyHint, { color: textMuted }]}>
                    You need at least 2 accepted friends to create a group chat. Add friends in the Friends tab first.
                  </Text>
                ) : (
                  allFriends.map((u) => {
                    const selected = selectedGroupIds.includes(u.id);
                    return (
                      <TouchableOpacity
                        key={u.id}
                        testID={`dm-group-member-${u.id}`}
                        style={[
                          styles.contactRow,
                          {
                            backgroundColor: surfaceBg,
                            borderColor: selected ? accentBg : borderColor,
                          },
                        ]}
                        onPress={() => handleToggleGroupMember(u.id)}
                      >
                        <View style={styles.contactLeft}>
                          <View style={[styles.userAvatarMini, { backgroundColor: accentBg }]}>
                            <Text style={[styles.userAvatarMiniText, { color: accentText }]}>
                              {getInitials(u.fullName || u.email)}
                            </Text>
                          </View>
                          <Text style={[styles.contactName, { color: textColor }]}>
                            {u.fullName || u.email}
                          </Text>
                        </View>
                        <View
                          style={[
                            styles.checkbox,
                            {
                              backgroundColor: selected ? accentBg : 'transparent',
                              borderColor: selected ? accentBg : borderColor,
                            },
                          ]}
                        >
                          {selected && <Text style={{ color: accentText, fontWeight: '800' }}>✓</Text>}
                        </View>
                      </TouchableOpacity>
                    );
                  })
                )}

                {groupError ? <Text style={styles.groupErrorText}>{groupError}</Text> : null}

                <TouchableOpacity
                  testID="dm-create-group-btn"
                  style={[
                    styles.createGroupBtn,
                    { backgroundColor: accentBg, opacity: selectedGroupIds.length >= 2 ? 1 : 0.45 },
                  ]}
                  onPress={handleCreateGroup}
                >
                  <Text style={[styles.createGroupBtnText, { color: accentText }]}>
                    Create Group Chat ({selectedGroupIds.length + 1} members)
                  </Text>
                </TouchableOpacity>
              </ScrollView>
            )}
          </View>
        )}
      </View>

      {/* Trust & Safety Reporting Modal (Conversation & User) */}
      {Boolean(reportTarget) && (
        <ReportSafetyModal
          visible={true}
          targetType={reportTarget.targetType}
          targetLabel={reportTarget.targetLabel}
          canBlockUser={Boolean(reportTarget.targetUserId)}
          onClose={() => setReportTarget(null)}
          onSubmit={({ reason, details, alsoBlock }) => {
            submitReport({
              targetType: reportTarget.targetType,
              targetId: reportTarget.targetId,
              targetUserId: reportTarget.targetUserId,
              reason,
              details,
              alsoBlock,
            });
            setReportTarget(null);
            if (alsoBlock) {
              setActiveConversation(null);
            }
          }}
        />
      )}
      <TravelerProfileModal
        visible={Boolean(selectedPeerProfile)}
        userId={selectedPeerProfile?.id || null}
        initialProfile={selectedPeerProfile}
        onClose={() => setSelectedPeerProfile(null)}
      />
    </KeyboardAvoidingView>
  );

  if (embedded) {
    return content;
  }

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      {content}
    </Modal>
  );
}

const styles = StyleSheet.create({
  embeddedContainer: {
    flex: 1,
  },
  embeddedSheet: {
    flex: 1,
    overflow: 'hidden',
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'flex-end',
  },
  sheet: {
    height: '88%',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderWidth: 1,
    overflow: 'hidden',
  },
  header: {
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: -0.4,
  },
  headerSub: {
    fontSize: 12,
    marginTop: 2,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabBar: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
    paddingBottom: 10,
    borderBottomWidth: 1,
  },
  tabPill: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
  },
  tabPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  searchBarWrap: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 6,
  },
  searchInputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    height: 40,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    paddingVertical: 0,
  },
  inboxContent: {
    paddingHorizontal: 16,
    paddingVertical: 6,
  },
  inboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    gap: 12,
  },
  avatarWrap: {
    position: 'relative',
    width: 54,
    height: 54,
  },
  avatarCircle: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImage: {
    width: 54,
    height: 54,
    borderRadius: 27,
  },
  avatarInitials: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '800',
  },
  onlineDot: {
    position: 'absolute',
    right: 1,
    bottom: 1,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#22C55E',
    borderWidth: 2.5,
  },
  groupAvatarBox: {
    width: 54,
    height: 54,
    position: 'relative',
  },
  groupAvatarBack: {
    position: 'absolute',
    top: 2,
    right: 2,
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  groupAvatarFront: {
    position: 'absolute',
    bottom: 2,
    left: 2,
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  groupAvatarText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  inboxTextCol: {
    flex: 1,
    justifyContent: 'center',
    gap: 3,
  },
  inboxName: {
    fontSize: 15.5,
    fontWeight: '600',
    letterSpacing: -0.1,
  },
  inboxNameUnread: {
    fontWeight: '800',
  },
  inboxPreviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  inboxPreviewText: {
    fontSize: 13.5,
    flexShrink: 1,
  },
  inboxPreviewUnread: {
    fontWeight: '700',
  },
  inboxTimeDot: {
    fontSize: 13,
  },
  inboxRightCol: {
    width: 24,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  messengerUnreadDot: {
    width: 11,
    height: 11,
    borderRadius: 6,
    backgroundColor: '#2563EB',
  },
  seenMiniAvatar: {
    width: 17,
    height: 17,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  seenMiniText: {
    fontSize: 9,
    fontWeight: '800',
  },
  threadHeader: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  threadHeaderMeta: {
    flex: 1,
  },
  threadTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  threadSub: {
    fontSize: 11.5,
    marginTop: 1,
  },
  leaveGroupText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#EF4444',
  },
  messagesScroll: {
    flex: 1,
  },
  messagesContent: {
    padding: 16,
    gap: 10,
  },
  emptyChatBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 44,
    paddingHorizontal: 24,
    gap: 8,
  },
  emptyIconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyChatTitle: {
    fontSize: 15,
    fontWeight: '800',
    textAlign: 'center',
  },
  emptyChatSub: {
    fontSize: 12.5,
    textAlign: 'center',
    lineHeight: 18,
  },
  bubble: {
    maxWidth: '82%',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  senderLabel: {
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 4,
  },
  locationCard: {
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderRadius: 10,
    padding: 8,
    marginBottom: 6,
  },
  locationCardTitle: {
    color: '#F97316',
    fontSize: 12.5,
    fontWeight: '800',
  },
  locationCardSub: {
    color: '#CBD5E1',
    fontSize: 11,
    marginTop: 2,
  },
  msgText: {
    fontSize: 14,
    lineHeight: 20,
  },
  receiptText: {
    fontSize: 10,
    fontWeight: '700',
    marginTop: 4,
    alignSelf: 'flex-end',
  },
  typingText: {
    fontSize: 11.5,
    fontStyle: 'italic',
    marginLeft: 6,
  },
  composerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
    borderTopWidth: 1,
  },
  attachBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 9,
    fontSize: 13.5,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  friendsContent: {
    padding: 16,
    gap: 16,
  },
  sectionBlock: {
    gap: 8,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  emptyHint: {
    fontSize: 12.5,
    lineHeight: 18,
  },
  contactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
    gap: 10,
  },
  contactLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  userAvatarMini: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  userAvatarMiniText: {
    fontSize: 13,
    fontWeight: '800',
  },
  contactName: {
    fontSize: 14,
    fontWeight: '700',
  },
  contactSub: {
    fontSize: 11.5,
    marginTop: 1,
  },
  contactActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  actionSmallBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  actionSmallText: {
    fontSize: 12,
    fontWeight: '700',
  },
  groupTitleInput: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14,
    marginTop: 4,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  groupErrorText: {
    color: '#EF4444',
    fontSize: 12,
    fontWeight: '600',
  },
  createGroupBtn: {
    marginTop: 10,
    paddingVertical: 13,
    borderRadius: 14,
    alignItems: 'center',
  },
  createGroupBtnText: {
    fontSize: 14,
    fontWeight: '800',
  },
});
