import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
} from 'react-native';
import { useThemeStore } from '../../stores/theme.store';
import { useForumStore } from '../../stores/forum.store';
import { useAuthStore } from '../../stores/auth.store';
import LucideIcon from '../common/LucideIcon';
import { ForumIcon } from '../common/NomadixIcons';

const DEFAULT_FORUM_CITIES = [
  'All',
  'Da Nang',
  'Hoi An',
  'Hanoi',
  'Ho Chi Minh City',
  'Tokyo',
  'Paris',
  'Bangkok',
];

const ASK_CITIES = [
  'Da Nang',
  'Hoi An',
  'Hanoi',
  'Ho Chi Minh City',
  'Tokyo',
  'Paris',
  'Bangkok',
];

export default function CommunityForumModal({ visible = false, onClose }) {
  const { mode } = useThemeStore();
  const isDark = mode === 'dark';
  const { user } = useAuthStore();

  const {
    questions,
    selectedCity,
    setSelectedCity,
    fetchQuestions,
    askQuestion,
    addAnswer,
    upvoteAnswer,
    reportContent,
    reportedIds,
  } = useForumStore();

  const [searchQuery, setSearchQuery] = useState('');
  const [isAskExpanded, setIsAskExpanded] = useState(false);
  const [questionCity, setQuestionCity] = useState(
    selectedCity && selectedCity !== 'All' ? selectedCity : 'Da Nang'
  );
  const [questionTitle, setQuestionTitle] = useState('');
  const [questionBody, setQuestionBody] = useState('');
  const [replyingQuestionId, setReplyingQuestionId] = useState(null);
  const [replyText, setReplyText] = useState('');

  useEffect(() => {
    if (visible && typeof fetchQuestions === 'function') {
      const p = fetchQuestions(selectedCity);
      if (p && typeof p.catch === 'function') {
        p.catch(() => {});
      }
    }
  }, [visible, selectedCity]);

  useEffect(() => {
    if (selectedCity && selectedCity !== 'All') {
      setQuestionCity(selectedCity);
    }
  }, [selectedCity]);

  const cityFilterOptions = useMemo(() => {
    if (
      selectedCity &&
      !DEFAULT_FORUM_CITIES.some((c) => c.toLowerCase() === selectedCity.toLowerCase())
    ) {
      return ['All', selectedCity, ...DEFAULT_FORUM_CITIES.slice(1)];
    }
    return DEFAULT_FORUM_CITIES;
  }, [selectedCity]);

  const askCityOptions = useMemo(() => {
    if (
      questionCity &&
      !ASK_CITIES.some((c) => c.toLowerCase() === questionCity.toLowerCase())
    ) {
      return [questionCity, ...ASK_CITIES];
    }
    return ASK_CITIES;
  }, [questionCity]);

  if (!visible) return null;

  const bg = isDark ? '#121316' : '#F8FAFC';
  const cardBg = isDark ? '#1C1D21' : '#FFFFFF';
  const textColor = isDark ? '#FFFFFF' : '#0E1B2C';
  const textMuted = isDark ? '#94A3B8' : '#64748B';
  const borderColor = isDark ? '#2A2D35' : '#E2E8F0';
  const stripBg = isDark ? '#0B131F' : '#0E1B2C';

  const currentAuthorName = user?.fullName || user?.name || 'Traveler';
  const isUserVerifiedLocal = Boolean(
    user?.isVerifiedLocal || user?.role === 'LOCAL_GUIDE' || user?.role === 'guide'
  );

  const visibleQuestions = (questions || []).filter((q) => {
    const matchesCity =
      selectedCity === 'All' ||
      (q.city || '').toLowerCase() === selectedCity.toLowerCase();
    if (!matchesCity) return false;

    const kw = searchQuery.trim().toLowerCase();
    if (!kw) return true;

    const inTitle = (q.title || '').toLowerCase().includes(kw);
    const inContent = (q.content || '').toLowerCase().includes(kw);
    const inCity = (q.city || '').toLowerCase().includes(kw);
    const inAnswers = (q.answers || []).some((a) =>
      (a.content || '').toLowerCase().includes(kw)
    );
    return inTitle || inContent || inCity || inAnswers;
  });

  const handleSubmitQuestion = async () => {
    if (!questionTitle.trim()) return;
    const targetCity = questionCity || (selectedCity !== 'All' ? selectedCity : 'Da Nang');
    await askQuestion({
      city: targetCity,
      title: questionTitle,
      content: questionBody,
      authorName: currentAuthorName,
    });
    setQuestionTitle('');
    setQuestionBody('');
    setIsAskExpanded(false);
  };

  const handleSubmitReply = async (qId) => {
    if (!replyText.trim()) return;
    await addAnswer(qId, {
      content: replyText,
      authorName: currentAuthorName,
      isVerifiedLocalGuide: isUserVerifiedLocal,
    });
    setReplyText('');
    setReplyingQuestionId(null);
  };

  return (
    <View testID="community-forum-modal" style={[styles.fullPageOverlay, { backgroundColor: bg }]}>
      {/* Executive Header */}
      <View style={[styles.headerRow, { borderBottomColor: borderColor, backgroundColor: bg }]}>
        <TouchableOpacity
          testID="forum-close-btn"
          style={[styles.backBtn, { backgroundColor: cardBg, borderColor }]}
          onPress={onClose}
          activeOpacity={0.75}
        >
          <LucideIcon name="arrow-left" size={18} color={textColor} />
        </TouchableOpacity>

        <View style={{ flex: 1, marginHorizontal: 12 }}>
          <Text style={[styles.eyebrow, { color: textMuted }]}>VERIFIED TRAVELERS & GUIDES</Text>
          <Text style={[styles.headerTitle, { color: textColor }]}>Community Q&A</Text>
        </View>

        <TouchableOpacity
          testID="forum-open-ask-btn"
          style={[
            styles.askHeaderBtn,
            { backgroundColor: isDark ? '#FFFFFF' : '#0E1B2C' },
          ]}
          onPress={() => setIsAskExpanded((prev) => !prev)}
          activeOpacity={0.85}
        >
          <Text style={[styles.askHeaderBtnText, { color: isDark ? '#0E1B2C' : '#FFFFFF' }]}>
            {isAskExpanded ? 'Cancel' : '+ Ask'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Keyword Search Bar */}
      <View style={styles.searchSection}>
        <View
          style={[
            styles.searchBox,
            { backgroundColor: cardBg, borderColor },
          ]}
        >
          <LucideIcon name="search" size={16} color={textMuted} />
          <TextInput
            testID="forum-search-input"
            style={[styles.searchInput, { color: textColor }]}
            placeholder="Search destination tips, transport, food..."
            placeholderTextColor={textMuted}
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery('')} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Text style={{ fontSize: 13, fontWeight: '700', color: textMuted }}>✕</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* City Filter Chips */}
      <View style={{ paddingBottom: 10 }}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.cityChipsRow}
        >
          {cityFilterOptions.map((city) => {
            const isActive = selectedCity.toLowerCase() === city.toLowerCase();
            return (
              <TouchableOpacity
                key={city}
                testID={`forum-city-chip-${city}`}
                style={[
                  styles.cityChip,
                  {
                    backgroundColor: isActive
                      ? isDark
                        ? '#FFFFFF'
                        : '#0E1B2C'
                      : cardBg,
                    borderColor: isActive
                      ? isDark
                        ? '#FFFFFF'
                        : '#0E1B2C'
                      : borderColor,
                  },
                ]}
                onPress={() => setSelectedCity(city)}
                activeOpacity={0.8}
              >
                <Text
                  style={[
                    styles.cityChipText,
                    {
                      color: isActive
                        ? isDark
                          ? '#0E1B2C'
                          : '#FFFFFF'
                        : textColor,
                    },
                  ]}
                >
                  {city}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Collapsible Ask Question Form with Flight #0E1B2C Header Strip */}
        {isAskExpanded && (
          <View style={[styles.executiveFormCard, { backgroundColor: cardBg, borderColor }]}>
            <View style={[styles.executiveHeaderStrip, { backgroundColor: stripBg }]}>
              <ForumIcon size={16} color="#FFFFFF" />
              <View style={{ marginLeft: 8 }}>
                <Text style={styles.stripTitle}>ASK THE COMMUNITY</Text>
                <Text style={styles.stripSubtitle}>
                  Posting as {currentAuthorName}
                </Text>
              </View>
            </View>

            <View style={styles.formBody}>
              <Text style={[styles.fieldLabel, { color: textMuted }]}>DESTINATION CITY</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.askCitiesRow}
              >
                {askCityOptions.map((city) => {
                  const active = questionCity.toLowerCase() === city.toLowerCase();
                  return (
                    <TouchableOpacity
                      key={city}
                      testID={`forum-ask-city-${city}`}
                      style={[
                        styles.askCityChip,
                        {
                          backgroundColor: active
                            ? isDark
                              ? '#FFFFFF'
                              : '#0E1B2C'
                            : isDark
                            ? '#121316'
                            : '#F1F5F9',
                          borderColor: active
                            ? isDark
                              ? '#FFFFFF'
                              : '#0E1B2C'
                            : borderColor,
                        },
                      ]}
                      onPress={() => setQuestionCity(city)}
                      activeOpacity={0.8}
                    >
                      <Text
                        style={[
                          styles.askCityChipText,
                          {
                            color: active
                              ? isDark
                                ? '#0E1B2C'
                                : '#FFFFFF'
                              : textColor,
                          },
                        ]}
                      >
                        {city}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              <Text style={[styles.fieldLabel, { color: textMuted, marginTop: 10 }]}>
                QUESTION TITLE
              </Text>
              <TextInput
                testID="forum-question-title-input"
                style={[
                  styles.input,
                  {
                    backgroundColor: isDark ? '#121316' : '#F8FAFC',
                    borderColor,
                    color: textColor,
                  },
                ]}
                placeholder="e.g. Best sunrise viewpoint in Da Nang?"
                placeholderTextColor={textMuted}
                value={questionTitle}
                onChangeText={setQuestionTitle}
              />

              <Text style={[styles.fieldLabel, { color: textMuted }]}>DETAILS (OPTIONAL)</Text>
              <TextInput
                testID="forum-question-body-input"
                style={[
                  styles.input,
                  {
                    backgroundColor: isDark ? '#121316' : '#F8FAFC',
                    borderColor,
                    color: textColor,
                    minHeight: 76,
                    textAlignVertical: 'top',
                  },
                ]}
                multiline
                placeholder="Share your travel dates, squad size, or preferences..."
                placeholderTextColor={textMuted}
                value={questionBody}
                onChangeText={setQuestionBody}
              />

              <TouchableOpacity
                testID="forum-submit-question-btn"
                style={[
                  styles.submitBtn,
                  { backgroundColor: isDark ? '#FFFFFF' : '#0E1B2C' },
                ]}
                onPress={handleSubmitQuestion}
                activeOpacity={0.85}
              >
                <Text style={[styles.submitBtnText, { color: isDark ? '#0E1B2C' : '#FFFFFF' }]}>
                  Post Question
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* Authentic Empty State (Zero Sample Data) */}
        {visibleQuestions.length === 0 ? (
          <View testID="forum-empty-state" style={[styles.emptyCard, { backgroundColor: cardBg, borderColor }]}>
            <View
              style={[
                styles.emptyIconCircle,
                { backgroundColor: isDark ? '#121316' : '#F1F5F9', borderColor },
              ]}
            >
              <ForumIcon size={28} color={textColor} />
            </View>
            <Text style={[styles.emptyTitle, { color: textColor }]}>No Questions Yet</Text>
            <Text style={[styles.emptySubtitle, { color: textMuted }]}>
              {searchQuery.trim()
                ? `No community discussions match "${searchQuery.trim()}". Try another keyword or start a new thread.`
                : selectedCity !== 'All'
                ? `Be the first traveler to ask verified local guides about ${selectedCity}.`
                : 'Ask verified local guides and fellow squad travelers for authentic tips, routes, and hidden gems.'}
            </Text>
            {!isAskExpanded && (
              <TouchableOpacity
                testID="forum-empty-ask-btn"
                style={[
                  styles.emptyAskBtn,
                  { backgroundColor: isDark ? '#FFFFFF' : '#0E1B2C' },
                ]}
                onPress={() => setIsAskExpanded(true)}
                activeOpacity={0.85}
              >
                <Text style={[styles.emptyAskBtnText, { color: isDark ? '#0E1B2C' : '#FFFFFF' }]}>
                  + Ask First Question
                </Text>
              </TouchableOpacity>
            )}
          </View>
        ) : (
          /* Questions & Verified Answers Feed */
          visibleQuestions.map((q) => {
            const isReported = reportedIds.includes(q.id);
            const answersList = q.answers || [];
            return (
              <View key={q.id} style={[styles.card, { backgroundColor: cardBg, borderColor }]}>
                <View style={styles.questionTopMeta}>
                  <View
                    style={[
                      styles.cityTagBadge,
                      { backgroundColor: isDark ? '#FFFFFF' : '#0E1B2C' },
                    ]}
                  >
                    <Text
                      style={[
                        styles.cityTagText,
                        { color: isDark ? '#0E1B2C' : '#FFFFFF' },
                      ]}
                    >
                      {q.city}
                    </Text>
                  </View>
                  <Text style={[styles.authorMeta, { color: textMuted }]}>
                    Asked by {q.authorName || 'Traveler'}
                  </Text>
                  <TouchableOpacity
                    testID={`forum-report-btn-${q.id}`}
                    style={{ marginLeft: 'auto' }}
                    onPress={() => reportContent({ targetType: 'QUESTION', targetId: q.id })}
                  >
                    <Text
                      style={{
                        fontSize: 11,
                        fontWeight: '700',
                        color: isReported ? '#EF4444' : textMuted,
                      }}
                    >
                      {isReported ? 'Reported' : 'Report'}
                    </Text>
                  </TouchableOpacity>
                </View>

                <Text style={[styles.questionTitle, { color: textColor }]}>{q.title}</Text>
                {q.content ? (
                  <Text style={[styles.questionBody, { color: textMuted }]}>{q.content}</Text>
                ) : null}

                {/* Answers List */}
                {answersList.map((ans) => (
                  <View
                    key={ans.id}
                    style={[
                      styles.answerBox,
                      {
                        backgroundColor: isDark ? '#121316' : '#F8FAFC',
                        borderColor,
                      },
                    ]}
                  >
                    <View style={styles.answerHeaderRow}>
                      <Text style={[styles.answerAuthor, { color: textColor }]}>
                        {ans.authorName}
                      </Text>
                      {ans.isVerifiedLocalGuide && (
                        <View style={styles.verifiedLocalBadge}>
                          <Text style={styles.verifiedLocalBadgeText}>✓ Verified Local</Text>
                        </View>
                      )}
                    </View>
                    <Text style={[styles.answerText, { color: isDark ? '#CBD5E1' : '#334155' }]}>
                      {ans.content}
                    </Text>
                    <TouchableOpacity
                      testID={`forum-upvote-btn-${ans.id}`}
                      style={[styles.upvotePill, { borderColor, backgroundColor: cardBg }]}
                      onPress={() => upvoteAnswer(q.id, ans.id)}
                      activeOpacity={0.75}
                    >
                      <Text style={[styles.upvotePillText, { color: textColor }]}>
                        ▲ Helpful ({ans.upvotes || 0})
                      </Text>
                    </TouchableOpacity>
                  </View>
                ))}

                {/* Reply Toggle / Input */}
                {replyingQuestionId === q.id ? (
                  <View style={{ marginTop: 12 }}>
                    <TextInput
                      testID={`forum-reply-input-${q.id}`}
                      style={[
                        styles.input,
                        {
                          backgroundColor: isDark ? '#121316' : '#F8FAFC',
                          borderColor,
                          color: textColor,
                        },
                      ]}
                      placeholder="Write a helpful tip..."
                      placeholderTextColor={textMuted}
                      value={replyText}
                      onChangeText={setReplyText}
                    />
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      <TouchableOpacity
                        style={[
                          styles.cancelReplyBtn,
                          { borderColor, backgroundColor: isDark ? '#121316' : '#F8FAFC' },
                        ]}
                        onPress={() => {
                          setReplyingQuestionId(null);
                          setReplyText('');
                        }}
                      >
                        <Text style={[styles.cancelReplyText, { color: textMuted }]}>Cancel</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        testID={`forum-submit-reply-btn-${q.id}`}
                        style={[
                          styles.submitBtn,
                          {
                            flex: 1,
                            backgroundColor: isDark ? '#FFFFFF' : '#0E1B2C',
                            paddingVertical: 10,
                          },
                        ]}
                        onPress={() => handleSubmitReply(q.id)}
                      >
                        <Text
                          style={[
                            styles.submitBtnText,
                            { color: isDark ? '#0E1B2C' : '#FFFFFF' },
                          ]}
                        >
                          Submit Answer
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ) : (
                  <TouchableOpacity
                    testID={`forum-reply-toggle-${q.id}`}
                    style={styles.writeAnswerRow}
                    onPress={() => setReplyingQuestionId(q.id)}
                  >
                    <Text style={{ fontSize: 12, fontWeight: '800', color: textColor }}>
                      + Write an Answer
                    </Text>
                    <Text style={{ fontSize: 11, fontWeight: '600', color: textMuted }}>
                      {answersList.length} {answersList.length === 1 ? 'reply' : 'replies'}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            );
          })
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  fullPageOverlay: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    zIndex: 110,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyebrow: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  askHeaderBtn: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 14,
  },
  askHeaderBtnText: {
    fontSize: 12,
    fontWeight: '800',
  },
  searchSection: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
  },
  searchBox: {
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    fontWeight: '500',
    paddingVertical: 0,
  },
  cityChipsRow: {
    paddingHorizontal: 16,
    gap: 8,
  },
  cityChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 99,
    borderWidth: 1,
  },
  cityChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingBottom: 80,
  },
  executiveFormCard: {
    borderRadius: 22,
    borderWidth: 1,
    overflow: 'hidden',
    marginBottom: 14,
  },
  executiveHeaderStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  stripTitle: {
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
  formBody: {
    padding: 16,
  },
  fieldLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginBottom: 6,
  },
  askCitiesRow: {
    gap: 6,
    paddingBottom: 2,
  },
  askCityChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 99,
    borderWidth: 1,
  },
  askCityChipText: {
    fontSize: 11,
    fontWeight: '700',
  },
  card: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 16,
    marginBottom: 14,
  },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    marginBottom: 10,
  },
  submitBtn: {
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitBtnText: {
    fontSize: 13,
    fontWeight: '800',
  },
  cancelReplyBtn: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelReplyText: {
    fontSize: 12,
    fontWeight: '700',
  },
  emptyCard: {
    borderRadius: 24,
    borderWidth: 1,
    paddingVertical: 40,
    paddingHorizontal: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  emptyIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '800',
    marginBottom: 6,
    textAlign: 'center',
  },
  emptySubtitle: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    marginBottom: 18,
  },
  emptyAskBtn: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 14,
  },
  emptyAskBtnText: {
    fontSize: 13,
    fontWeight: '800',
  },
  questionTopMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  cityTagBadge: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 8,
  },
  cityTagText: {
    fontSize: 10,
    fontWeight: '800',
  },
  authorMeta: {
    fontSize: 11,
    fontWeight: '600',
  },
  questionTitle: {
    fontSize: 15,
    fontWeight: '800',
    marginBottom: 4,
  },
  questionBody: {
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 10,
  },
  answerBox: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    marginTop: 8,
  },
  answerHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  answerAuthor: {
    fontSize: 12,
    fontWeight: '800',
  },
  verifiedLocalBadge: {
    backgroundColor: 'rgba(16, 185, 129, 0.15)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
  },
  verifiedLocalBadgeText: {
    color: '#10B981',
    fontSize: 10,
    fontWeight: '800',
  },
  answerText: {
    fontSize: 12.5,
    lineHeight: 18,
    marginBottom: 8,
  },
  upvotePill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  upvotePillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  writeAnswerRow: {
    marginTop: 12,
    paddingTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});
