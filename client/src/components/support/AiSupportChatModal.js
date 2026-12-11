import React, { useState, useRef } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
} from 'react-native';
import LucideIcon from '../common/LucideIcon';
import { useThemeStore } from '../../stores/theme.store';
import { useSupportStore } from '../../stores/support.store';
import { useAuthStore } from '../../stores/auth.store';

const STARTER_PROMPTS = [
  'How do I change or refund a flight ticket?',
  'How to invite friends & set VIEWER role?',
  'How does Squad bill splitting work?',
  'How to report a fake Explore post?',
];

export default function AiSupportChatModal({
  visible = false,
  bookingOptions = [],
  onClose,
  onEscalateToHuman,
}) {
  const { mode } = useThemeStore();
  const isDark = mode === 'dark';
  const { user } = useAuthStore();
  const { askAiSupport, markDeflected, createTicket, isAiThinking } = useSupportStore();
  const scrollRef = useRef(null);

  const [selectedRef, setSelectedRef] = useState('GENERAL');
  const [inputText, setInputText] = useState('');
  const [expandedArticleId, setExpandedArticleId] = useState(null);
  const [escalating, setEscalating] = useState(false);
  const [solvedNotice, setSolvedNotice] = useState('');
  const [escalateError, setEscalateError] = useState('');
  const [messages, setMessages] = useState([
    {
      id: 'ai-welcome',
      role: 'assistant',
      content:
        'Hi! I am the Nomadix AI Support Assistant. Ask me anything about flights, hotels, AI Trip Planner, Squad roles, bill splitting, or privacy — I answer instantly from our official guides and connect you to a Live Specialist when truly needed.',
      suggestedArticles: [],
      quickReplies: STARTER_PROMPTS,
      resolvedByDocs: false,
      needsHumanAgent: false,
    },
  ]);

  if (!visible) return null;

  const bg = isDark ? '#121316' : '#F8FAFC';
  const cardBg = isDark ? '#1C1D21' : '#FFFFFF';
  const textColor = isDark ? '#FFFFFF' : '#0E1B2C';
  const textMuted = isDark ? '#94A3B8' : '#64748B';
  const borderColor = isDark ? '#2A2D35' : '#E2E8F0';
  const accentBg = isDark ? '#FFFFFF' : '#0E1B2C';
  const accentText = isDark ? '#0E1B2C' : '#FFFFFF';

  const userTurns = messages.filter((m) => m.role === 'user');
  const lastAiMsg = [...messages].reverse().find((m) => m.role === 'assistant');
  const canEscalateNow =
    userTurns.length > 0 &&
    (Boolean(lastAiMsg?.needsHumanAgent) || userTurns.length >= 1);

  const handleSend = async (overrideText = null) => {
    const clean = String(overrideText !== null ? overrideText : inputText).trim();
    if (!clean || isAiThinking) return;

    setSolvedNotice('');
    setEscalateError('');
    if (overrideText === null) setInputText('');

    const userMsg = {
      id: `ai-u-${Date.now()}`,
      role: 'user',
      content: clean,
    };
    const nextHistory = [...messages, userMsg].map((m) => ({
      role: m.role,
      content: m.content,
    }));
    setMessages((prev) => [...prev, userMsg]);

    try {
      const bookingRef = selectedRef !== 'GENERAL' ? selectedRef : null;
      const result = await askAiSupport({
        message: clean,
        history: nextHistory.slice(-8),
        bookingRef,
      });

      const aiMsg = {
        id: `ai-r-${Date.now()}`,
        role: 'assistant',
        content:
          result?.reply ||
          'I checked our documentation — please try clarifying your question or escalate to a Live Specialist if this is urgent.',
        suggestedArticles: Array.isArray(result?.suggestedArticles)
          ? result.suggestedArticles
          : [],
        quickReplies: Array.isArray(result?.quickReplies) ? result.quickReplies : [],
        resolvedByDocs: Boolean(result?.resolvedByDocs),
        needsHumanAgent: Boolean(result?.needsHumanAgent),
        escalationReason: result?.escalationReason || null,
        suggestedCategory: result?.suggestedCategory || 'GENERAL',
      };
      setMessages((prev) => [...prev, aiMsg]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `ai-err-${Date.now()}`,
          role: 'assistant',
          content:
            err?.response?.data?.error?.message ||
            'Could not reach AI Support right now. You can browse our guides or connect to a Live Specialist below.',
          suggestedArticles: [],
          quickReplies: [],
          resolvedByDocs: false,
          needsHumanAgent: true,
          suggestedCategory: 'GENERAL',
        },
      ]);
    }
  };

  const handleMarkSolved = async (articleId = null) => {
    await markDeflected(articleId);
    setSolvedNotice('Glad that solved your issue! You can close this chat or ask another question anytime.');
  };

  const handleEscalate = async () => {
    if (escalating) return;
    setEscalating(true);
    setEscalateError('');
    try {
      const chosen = (bookingOptions || []).find((o) => o.ref === selectedRef);
      const hasRef = chosen && chosen.ref !== 'GENERAL';
      const userQuestions = userTurns.map((m) => m.content).join(' | ');
      const shortTopic = (userTurns[userTurns.length - 1]?.content || 'Travel Support Request').slice(0, 64);

      const created = await createTicket({
        userName: user?.fullName || user?.name || 'Traveler',
        userEmail: user?.email || 'traveler@nomadix.app',
        subject: hasRef
          ? `Live Support (${chosen.ref}): ${shortTopic}`
          : `Live Support: ${shortTopic}`,
        category: hasRef ? chosen.category : lastAiMsg?.suggestedCategory || 'GENERAL',
        priority: lastAiMsg?.needsHumanAgent || hasRef ? 'HIGH' : 'MEDIUM',
        bookingRef: hasRef ? chosen.ref : null,
        bookingSummary: chosen?.summary || 'Escalated after Nomadix AI Support triage',
        message: `[AI Triage Summary] Traveler questions: ${userQuestions}`,
      });

      if (created?.error && !created?.duplicate) {
        setEscalateError(created.error);
        return;
      }

      const targetTicketId = created?.id;
      if (targetTicketId && typeof onEscalateToHuman === 'function') {
        onEscalateToHuman(targetTicketId);
      }
    } finally {
      setEscalating(false);
    }
  };

  return (
    <Modal
      visible={true}
      animationType="slide"
      transparent={true}
      statusBarTranslucent={true}
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.backdrop}
      >
        <View
          testID="ai-support-chat-modal"
          style={[styles.sheet, { backgroundColor: bg, borderColor }]}
        >
          {/* Header */}
          <View style={[styles.header, { backgroundColor: cardBg, borderBottomColor: borderColor }]}>
            <View style={styles.headerLeft}>
              <View style={[styles.aiAvatar, { backgroundColor: isDark ? '#1E293B' : '#0E1B2C' }]}>
                <LucideIcon name="sparkles" size={18} color="#38BDF8" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.headerTitle, { color: textColor }]} numberOfLines={1}>
                  Nomadix AI Support
                </Text>
                <Text style={[styles.headerSub, { color: '#10B981' }]} numberOfLines={1}>
                  Instant 24/7 Official Docs Assistant
                </Text>
              </View>
            </View>
            <TouchableOpacity
              testID="ai-support-close-btn"
              accessibilityRole="button"
              accessibilityLabel="Close AI support chat"
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: bg, borderColor }]}
            >
              <LucideIcon name="x" size={16} color={textColor} />
            </TouchableOpacity>
          </View>

          {/* Optional Attached Booking Context Bar */}
          {Array.isArray(bookingOptions) && bookingOptions.length > 1 ? (
            <View style={[styles.refBar, { backgroundColor: cardBg, borderBottomColor: borderColor }]}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {bookingOptions.map((opt) => {
                  const active = selectedRef === opt.ref;
                  return (
                    <TouchableOpacity
                      key={opt.ref}
                      onPress={() => setSelectedRef(opt.ref)}
                      style={[
                        styles.refChip,
                        {
                          backgroundColor: active ? accentBg : bg,
                          borderColor: active ? accentBg : borderColor,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          fontSize: 11,
                          fontWeight: '700',
                          color: active ? accentText : textColor,
                        }}
                      >
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          ) : null}

          {/* Conversation Stream */}
          <ScrollView
            ref={scrollRef}
            style={styles.stream}
            contentContainerStyle={styles.streamContent}
            showsVerticalScrollIndicator={false}
            onContentSizeChange={() => scrollRef.current?.scrollToEnd?.({ animated: true })}
          >
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <View
                  key={msg.id}
                  style={[styles.msgBlock, isUser ? styles.msgRight : styles.msgLeft]}
                >
                  <View
                    style={[
                      styles.bubble,
                      isUser
                        ? { backgroundColor: accentBg, borderBottomRightRadius: 4 }
                        : {
                            backgroundColor: cardBg,
                            borderColor,
                            borderWidth: 1,
                            borderBottomLeftRadius: 4,
                          },
                    ]}
                  >
                    <Text style={[styles.bubbleText, { color: isUser ? accentText : textColor }]}>
                      {msg.content}
                    </Text>
                  </View>

                  {/* Grounded Knowledge Base Reference Cards */}
                  {!isUser && Array.isArray(msg.suggestedArticles) && msg.suggestedArticles.length > 0 ? (
                    <View style={styles.articlesWrap}>
                      {msg.suggestedArticles.map((art) => {
                        const isOpen = expandedArticleId === art.id;
                        return (
                          <TouchableOpacity
                            key={art.id}
                            testID={`ai-suggested-article-${art.id}`}
                            activeOpacity={0.8}
                            onPress={() => setExpandedArticleId(isOpen ? null : art.id)}
                            style={[styles.articleCard, { backgroundColor: cardBg, borderColor }]}
                          >
                            <View style={styles.articleCardRow}>
                              <LucideIcon name="shield-check" size={14} color="#0284C7" />
                              <Text style={[styles.articleTitle, { color: textColor }]} numberOfLines={2}>
                                {art.title}
                              </Text>
                            </View>
                            {art.summary ? (
                              <Text style={[styles.articleSummary, { color: textMuted }]} numberOfLines={isOpen ? 6 : 2}>
                                {art.summary}
                              </Text>
                            ) : null}
                            {isOpen && Array.isArray(art.steps) && art.steps.length > 0 ? (
                              <View style={{ marginTop: 6, gap: 3 }}>
                                {art.steps.map((st, idx) => (
                                  <Text key={idx} style={[styles.articleStep, { color: textColor }]}>
                                    {idx + 1}. {st}
                                  </Text>
                                ))}
                              </View>
                            ) : null}
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  ) : null}

                  {/* Quick Reply Suggestions */}
                  {!isUser && Array.isArray(msg.quickReplies) && msg.quickReplies.length > 0 ? (
                    <View style={styles.quickWrap}>
                      {msg.quickReplies.map((qr, idx) => (
                        <TouchableOpacity
                          key={`${msg.id}-qr-${idx}`}
                          onPress={() => handleSend(qr)}
                          style={[styles.quickChip, { backgroundColor: cardBg, borderColor }]}
                        >
                          <Text style={[styles.quickChipText, { color: textColor }]}>{qr}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  ) : null}
                </View>
              );
            })}

            {isAiThinking ? (
              <View style={[styles.thinkingRow, { backgroundColor: cardBg, borderColor }]}>
                <ActivityIndicator size="small" color={isDark ? '#38BDF8' : '#0E1B2C'} />
                <Text style={{ fontSize: 12, fontWeight: '600', color: textMuted }}>
                  Checking official Nomadix guides...
                </Text>
              </View>
            ) : null}

            {/* Smart Deflection & Human Escalation Action Panel (ONLY after user interacts with AI) */}
            {canEscalateNow && !isAiThinking ? (
              <View style={[styles.triageActionBox, { backgroundColor: cardBg, borderColor }]}>
                {solvedNotice ? (
                  <View style={styles.solvedBanner}>
                    <LucideIcon name="check" size={15} color="#10B981" />
                    <Text style={{ flex: 1, fontSize: 12, fontWeight: '700', color: '#059669' }}>
                      {solvedNotice}
                    </Text>
                  </View>
                ) : (
                  <>
                    <Text style={[styles.triageHint, { color: textMuted }]}>
                      {lastAiMsg?.needsHumanAgent
                        ? 'This request qualifies for Priority Live Agent support.'
                        : 'Did the AI guide resolve your question?'}
                    </Text>
                    <View style={styles.triageBtnRow}>
                      {!lastAiMsg?.needsHumanAgent ? (
                        <TouchableOpacity
                          testID="ai-btn-solved"
                          onPress={() =>
                            handleMarkSolved(lastAiMsg?.suggestedArticles?.[0]?.id || null)
                          }
                          style={[
                            styles.solvedBtn,
                            {
                              backgroundColor: isDark ? 'rgba(16,185,129,0.16)' : '#ECFDF5',
                              borderColor: isDark ? '#059669' : '#A7F3D0',
                            },
                          ]}
                        >
                          <LucideIcon name="check" size={14} color="#059669" />
                          <Text style={{ fontSize: 12, fontWeight: '800', color: '#059669' }}>
                            Solved
                          </Text>
                        </TouchableOpacity>
                      ) : null}

                      <TouchableOpacity
                        testID="ai-btn-escalate-human"
                        disabled={escalating}
                        onPress={handleEscalate}
                        style={[
                          styles.escalateHumanBtn,
                          lastAiMsg?.needsHumanAgent
                            ? { backgroundColor: accentBg, borderColor: accentBg }
                            : { backgroundColor: bg, borderColor },
                        ]}
                      >
                        <LucideIcon
                          name="users"
                          size={14}
                          color={lastAiMsg?.needsHumanAgent ? accentText : textColor}
                        />
                        <Text
                          style={{
                            fontSize: 12,
                            fontWeight: '800',
                            color: lastAiMsg?.needsHumanAgent ? accentText : textColor,
                          }}
                        >
                          {escalating
                            ? 'Connecting...'
                            : lastAiMsg?.needsHumanAgent
                            ? 'Connect to Live Agent'
                            : 'Still need a Live Agent'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </>
                )}

                {escalateError ? (
                  <Text style={{ fontSize: 11.5, fontWeight: '700', color: '#EF4444', marginTop: 8 }}>
                    {escalateError}
                  </Text>
                ) : null}
              </View>
            ) : null}
          </ScrollView>

          {/* Bottom Composer */}
          <View style={[styles.inputBar, { backgroundColor: cardBg, borderTopColor: borderColor }]}>
            <TextInput
              testID="ai-support-input"
              value={inputText}
              onChangeText={setInputText}
              placeholder="Ask about bookings, AI plans, squad, bills..."
              placeholderTextColor={textMuted}
              style={[styles.input, { backgroundColor: bg, borderColor, color: textColor }]}
              onSubmitEditing={() => handleSend()}
              returnKeyType="send"
            />
            <TouchableOpacity
              testID="ai-support-send-btn"
              disabled={!inputText.trim() || isAiThinking}
              onPress={() => handleSend()}
              style={[
                styles.sendBtn,
                {
                  backgroundColor: accentBg,
                  opacity: !inputText.trim() || isAiThinking ? 0.45 : 1,
                },
              ]}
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
    backgroundColor: 'rgba(10, 15, 28, 0.55)',
    justifyContent: 'flex-end',
  },
  sheet: {
    height: '90%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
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
    gap: 10,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  aiAvatar: {
    width: 38,
    height: 38,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 15.5,
    fontWeight: '800',
  },
  headerSub: {
    fontSize: 11.5,
    fontWeight: '700',
    marginTop: 1,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  refBar: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  refChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 99,
    borderWidth: 1,
  },
  stream: {
    flex: 1,
  },
  streamContent: {
    padding: 16,
    gap: 12,
    paddingBottom: 24,
  },
  msgBlock: {
    maxWidth: '90%',
    gap: 8,
  },
  msgRight: {
    alignSelf: 'flex-end',
    alignItems: 'flex-end',
  },
  msgLeft: {
    alignSelf: 'flex-start',
    alignItems: 'flex-start',
  },
  bubble: {
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  bubbleText: {
    fontSize: 13.5,
    lineHeight: 20,
    fontWeight: '500',
  },
  articlesWrap: {
    width: '100%',
    gap: 8,
  },
  articleCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
  },
  articleCardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  articleTitle: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '800',
  },
  articleSummary: {
    fontSize: 11.5,
    lineHeight: 16,
  },
  articleStep: {
    fontSize: 11.5,
    lineHeight: 17,
    fontWeight: '500',
  },
  quickWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  quickChip: {
    borderRadius: 99,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  quickChipText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  thinkingRow: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
  },
  triageActionBox: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 13,
    marginTop: 4,
  },
  triageHint: {
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 10,
  },
  triageBtnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  solvedBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
  },
  escalateHumanBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
  },
  solvedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderTopWidth: 1,
  },
  input: {
    flex: 1,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    paddingHorizontal: 16,
    fontSize: 13.5,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
