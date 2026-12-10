import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Modal,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
} from 'react-native';
import LucideIcon from '../common/LucideIcon';
import { useThemeStore } from '../../stores/theme.store';

/**
 * Full-Screen Direct Itinerary Swap Modal.
 * Lets travelers replace any stop in Plan Details with:
 *  1) A stop already on another day -> prompts 2 choices: Cross-Day Swap OR Move Here & Remove Old
 *  2) A corridor-ranked nearby alternative (with +detourKm)
 *  3) Any custom searched destination outside the database
 */
export default function SwapStopModal({
  visible = false,
  trip = null,
  targetStop = null,
  dayNumber = 1,
  onFetchAlternatives,
  onCommitEdit,
  onClose,
}) {
  const { mode } = useThemeStore();
  const isDark = mode === 'dark';

  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const [otherDayStops, setOtherDayStops] = useState([]);
  const [nearbyAlternatives, setNearbyAlternatives] = useState([]);
  const [conflictChoiceStop, setConflictChoiceStop] = useState(null);

  const tripId = trip?.id || trip?._id || '';
  const targetStopId = targetStop?.id || '';
  const targetStopName = targetStop?.name || targetStop?.title || 'Selected Stop';

  useEffect(() => {
    if (!visible) return;
    setQuery('');
    setConflictChoiceStop(null);
  }, [visible, targetStopId, dayNumber]);

  useEffect(() => {
    if (!visible || !tripId || typeof onFetchAlternatives !== 'function') return;
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const res = await onFetchAlternatives(tripId, dayNumber, {
          stopId: targetStopId,
          q: query,
        });
        if (!active) return;
        setOtherDayStops(Array.isArray(res?.otherDayStops) ? res.otherDayStops : []);
        setNearbyAlternatives(Array.isArray(res?.nearbyAlternatives) ? res.nearbyAlternatives : []);
      } finally {
        if (active) setLoading(false);
      }
    };
    const timer = setTimeout(load, query ? 180 : 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [visible, tripId, dayNumber, targetStopId, query]);

  if (!visible || !targetStop) return null;

  const sheetBg = isDark ? '#14161B' : '#FFFFFF';
  const surfaceBg = isDark ? '#1E2129' : '#F8FAFC';
  const borderColor = isDark ? '#2B303C' : '#E2E8F0';
  const textColor = isDark ? '#FFFFFF' : '#0E1B2C';
  const mutedColor = isDark ? '#94A3B8' : '#64748B';
  const primaryBg = isDark ? '#FFFFFF' : '#0E1B2C';
  const primaryText = isDark ? '#0E1B2C' : '#FFFFFF';

  const runEdit = async (payload) => {
    if (isApplying || typeof onCommitEdit !== 'function') return;
    setIsApplying(true);
    try {
      await onCommitEdit(tripId, dayNumber, payload);
      setConflictChoiceStop(null);
      onClose?.();
    } finally {
      setIsApplying(false);
    }
  };

  const handleSelectOtherDayStop = (stopItem) => {
    setConflictChoiceStop(stopItem);
  };

  const handleSelectNewStop = (altStop) => {
    runEdit({
      action: 'SWAP_NEW',
      targetStopId,
      replacementStop: altStop,
    });
  };

  const handleCustomQuerySwap = () => {
    const clean = query.trim();
    if (!clean) return;
    runEdit({
      action: 'SWAP_NEW',
      targetStopId,
      replacementStop: {
        name: clean,
        category: targetStop?.category || 'Sights',
        lat: Number(targetStop?.lat ?? targetStop?.location?.coordinates?.lat ?? 16.0678),
        lng: Number(targetStop?.lng ?? targetStop?.location?.coordinates?.lng ?? 108.2208),
      },
    });
  };

  return (
    <Modal
      visible={true}
      transparent={true}
      animationType="slide"
      statusBarTranslucent={true}
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        testID="swap-stop-modal"
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.backdrop}
      >
        <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={onClose} />

        <View style={[styles.sheet, { backgroundColor: sheetBg, borderColor }]}>
          <View style={styles.handleBar} />

          {/* Header */}
          <View style={[styles.header, { borderBottomColor: borderColor }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.eyebrow, { color: mutedColor }]}>
                EDIT DAY {dayNumber} · AUTO-OPTIMIZES MAP
              </Text>
              <Text style={[styles.title, { color: textColor }]} numberOfLines={1}>
                Replace {targetStopName}
              </Text>
            </View>
            <TouchableOpacity
              testID="swap-stop-close-btn"
              accessibilityRole="button"
              accessibilityLabel="Close swap stop"
              onPress={onClose}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              style={[styles.closeBtn, { backgroundColor: surfaceBg, borderColor }]}
            >
              <LucideIcon name="x" size={17} color={textColor} />
            </TouchableOpacity>
          </View>

          {/* Search Input */}
          <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 }}>
            <View style={[styles.searchBox, { backgroundColor: surfaceBg, borderColor }]}>
              <LucideIcon name="search" size={16} color={mutedColor} />
              <TextInput
                testID="swap-stop-search-input"
                value={query}
                onChangeText={setQuery}
                placeholder="Search any place or spot from another day..."
                placeholderTextColor={mutedColor}
                style={[styles.searchInput, { color: textColor }]}
              />
              {query ? (
                <TouchableOpacity onPress={() => setQuery('')}>
                  <LucideIcon name="x" size={15} color={mutedColor} />
                </TouchableOpacity>
              ) : null}
            </View>
          </View>

          {/* Cross-Day Conflict Decision Box */}
          {conflictChoiceStop ? (
            <View
              testID="swap-cross-day-dialog"
              style={[
                styles.conflictBox,
                {
                  backgroundColor: isDark ? '#1B2433' : '#EFF6FF',
                  borderColor: isDark ? '#3B82F6' : '#93C5FD',
                },
              ]}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 6 }}>
                <LucideIcon name="compass" size={16} color="#2563EB" />
                <Text style={{ fontSize: 13.5, fontWeight: '800', color: textColor, flex: 1 }}>
                  {conflictChoiceStop.name} is on Day {conflictChoiceStop.sourceDayNumber}
                </Text>
              </View>
              <Text style={{ fontSize: 12, color: mutedColor, lineHeight: 17, marginBottom: 10 }}>
                Choose how to handle this without duplicating places across your itinerary:
              </Text>

              <TouchableOpacity
                testID="swap-choice-cross-day"
                disabled={isApplying}
                onPress={() =>
                  runEdit({
                    action: 'CROSS_DAY_SWAP',
                    targetStopId,
                    sourceDayNumber: conflictChoiceStop.sourceDayNumber,
                    sourceStopId: conflictChoiceStop.id,
                  })
                }
                activeOpacity={0.85}
                style={[styles.choicePrimaryBtn, { backgroundColor: primaryBg }]}
              >
                <Text style={{ fontSize: 13, fontWeight: '800', color: primaryText }}>
                  Swap Day {dayNumber} ↔ Day {conflictChoiceStop.sourceDayNumber} (Recommended)
                </Text>
                <Text style={{ fontSize: 11, color: isDark ? '#475569' : '#CBD5E1', marginTop: 2 }}>
                  Moves {targetStopName} to Day {conflictChoiceStop.sourceDayNumber} &amp; re-optimizes both routes
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                testID="swap-choice-move-drop"
                disabled={isApplying}
                onPress={() =>
                  runEdit({
                    action: 'MOVE_AND_DROP',
                    targetStopId,
                    sourceDayNumber: conflictChoiceStop.sourceDayNumber,
                    sourceStopId: conflictChoiceStop.id,
                  })
                }
                activeOpacity={0.85}
                style={[styles.choiceSecondaryBtn, { backgroundColor: sheetBg, borderColor }]}
              >
                <Text style={{ fontSize: 12.5, fontWeight: '800', color: textColor }}>
                  Move to Day {dayNumber} &amp; Remove {targetStopName}
                </Text>
              </TouchableOpacity>
            </View>
          ) : null}

          <ScrollView
            style={{ maxHeight: 460 }}
            contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24, gap: 14 }}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {loading ? (
              <View style={{ paddingVertical: 20, alignItems: 'center' }}>
                <ActivityIndicator color={textColor} />
              </View>
            ) : null}

            {/* Group 1: Stops already in OTHER days of this trip */}
            {otherDayStops.length > 0 ? (
              <View style={{ gap: 8 }}>
                <Text style={[styles.sectionHeader, { color: mutedColor }]}>
                  IN YOUR TRIP (OTHER DAYS)
                </Text>
                {otherDayStops.map((st) => (
                  <TouchableOpacity
                    key={`${st.sourceDayNumber}-${st.id}`}
                    testID={`swap-other-day-item-${st.id}`}
                    onPress={() => handleSelectOtherDayStop(st)}
                    activeOpacity={0.8}
                    style={[styles.stopRow, { backgroundColor: surfaceBg, borderColor }]}
                  >
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <View style={styles.otherDayPill}>
                          <Text style={styles.otherDayPillText}>Day {st.sourceDayNumber}</Text>
                        </View>
                        <Text style={[styles.stopName, { color: textColor }]} numberOfLines={1}>
                          {st.name}
                        </Text>
                      </View>
                      <Text style={[styles.stopMeta, { color: mutedColor }]}>
                        {st.category || 'Sights'}
                        {typeof st.detourKm === 'number' ? ` · +${st.detourKm} km corridor` : ''}
                      </Text>
                    </View>
                    <LucideIcon name="arrow-right" size={16} color={mutedColor} />
                  </TouchableOpacity>
                ))}
              </View>
            ) : null}

            {/* Group 2: Nearby Corridor Alternatives (Not in Trip yet) */}
            <View style={{ gap: 8 }}>
              <Text style={[styles.sectionHeader, { color: mutedColor }]}>
                NEARBY ALONG THIS ROUTE
              </Text>
              {nearbyAlternatives.length === 0 && !loading ? (
                <Text style={{ fontSize: 12.5, color: mutedColor }}>
                  No additional nearby suggestions matched. Search any destination above to add it directly.
                </Text>
              ) : (
                nearbyAlternatives.map((alt) => (
                  <TouchableOpacity
                    key={alt.id}
                    testID={`swap-alt-item-${alt.id}`}
                    disabled={isApplying}
                    onPress={() => handleSelectNewStop(alt)}
                    activeOpacity={0.8}
                    style={[styles.stopRow, { backgroundColor: surfaceBg, borderColor }]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.stopName, { color: textColor }]} numberOfLines={1}>
                        {alt.name}
                      </Text>
                      <Text style={[styles.stopMeta, { color: mutedColor }]}>
                        {alt.category || 'Sights'} · +{alt.detourKm ?? 0.8} km
                        {alt.bestTimeToVisit ? ` · Best ${alt.bestTimeToVisit}` : ''}
                      </Text>
                    </View>
                    <View style={[styles.useChip, { backgroundColor: primaryBg }]}>
                      <Text style={{ fontSize: 11.5, fontWeight: '800', color: primaryText }}>
                        Replace
                      </Text>
                    </View>
                  </TouchableOpacity>
                ))
              )}

              {query.trim().length >= 2 ? (
                <TouchableOpacity
                  testID="swap-custom-place-btn"
                  disabled={isApplying}
                  onPress={handleCustomQuerySwap}
                  activeOpacity={0.85}
                  style={[styles.stopRow, { backgroundColor: surfaceBg, borderColor: primaryBg }]}
                >
                  <LucideIcon name="map-pin" size={16} color={textColor} />
                  <Text style={{ flex: 1, fontSize: 13, fontWeight: '700', color: textColor }}>
                    Replace with &quot;{query.trim()}&quot;
                  </Text>
                  <Text style={{ fontSize: 12, fontWeight: '800', color: '#2563EB' }}>Use</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(10, 18, 32, 0.66)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    borderBottomWidth: 0,
    maxHeight: '88%',
    paddingBottom: 16,
  },
  handleBar: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(148,163,184,0.45)',
    alignSelf: 'center',
    marginTop: 10,
    marginBottom: 4,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  eyebrow: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    marginTop: 2,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
  },
  conflictBox: {
    marginHorizontal: 16,
    marginBottom: 10,
    borderRadius: 16,
    borderWidth: 1.5,
    padding: 13,
  },
  choicePrimaryBtn: {
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    marginBottom: 8,
  },
  choiceSecondaryBtn: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    alignItems: 'center',
  },
  sectionHeader: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.9,
  },
  stopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  otherDayPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: 'rgba(37, 99, 235, 0.14)',
  },
  otherDayPillText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#2563EB',
  },
  stopName: {
    fontSize: 13.5,
    fontWeight: '800',
    flexShrink: 1,
  },
  stopMeta: {
    fontSize: 11.5,
    marginTop: 3,
  },
  useChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 10,
  },
});
