import React from 'react';
import { View, Text, TouchableOpacity, Modal, StyleSheet } from 'react-native';
import LucideIcon from '../common/LucideIcon';
import { useThemeStore } from '../../stores/theme.store';

/**
 * Compact celebratory modal shown right after the traveler checks off 100% of stops
 * in a single itinerary day (when additional days remain in the trip).
 */
export default function DayCompletionModal({
  visible = false,
  dayNumber = 1,
  totalDays = 2,
  stopsCompleted = 0,
  distanceKm = 0,
  photosCount = 0,
  destinationCity = '',
  onContinueNextDay,
  onClose,
}) {
  const { mode } = useThemeStore();
  if (!visible) return null;

  const isDark = mode === 'dark';
  const cardBg = isDark ? '#181A20' : '#FFFFFF';
  const surfaceBg = isDark ? '#22252D' : '#F8FAFC';
  const borderColor = isDark ? '#2E323D' : '#E2E8F0';
  const textColor = isDark ? '#FFFFFF' : '#0E1B2C';
  const textMuted = isDark ? '#94A3B8' : '#64748B';
  const primaryBg = isDark ? '#FFFFFF' : '#0E1B2C';
  const primaryText = isDark ? '#0E1B2C' : '#FFFFFF';
  const hasNextDay = dayNumber < totalDays;

  return (
    <Modal
      visible={true}
      transparent={true}
      animationType="fade"
      statusBarTranslucent={true}
      onRequestClose={onClose}
    >
      <View testID="day-completion-modal" style={styles.backdrop}>
        <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={onClose} />
        <View style={[styles.card, { backgroundColor: cardBg, borderColor }]}>
        <View
          style={[
            styles.trophyRing,
            { backgroundColor: isDark ? 'rgba(16,185,129,0.18)' : '#ECFDF5' },
          ]}
        >
          <LucideIcon name="trophy" size={28} color="#10B981" />
        </View>

        <Text style={[styles.eyebrow, { color: '#059669' }]}>
          DAY MILESTONE ACHIEVED
        </Text>
        <Text style={[styles.title, { color: textColor }]}>
          Day {dayNumber} Complete!
        </Text>
        <Text style={[styles.subtitle, { color: textMuted }]}>
          Great pacing{destinationCity ? ` in ${destinationCity}` : ''}. You checked off every stop scheduled for Day {dayNumber}.
        </Text>

        <View style={styles.statsRow}>
          <View style={[styles.statPill, { backgroundColor: surfaceBg, borderColor }]}>
            <Text style={[styles.statVal, { color: textColor }]}>{stopsCompleted}</Text>
            <Text style={[styles.statLabel, { color: textMuted }]}>Stops</Text>
          </View>
          <View style={[styles.statPill, { backgroundColor: surfaceBg, borderColor }]}>
            <Text style={[styles.statVal, { color: textColor }]}>
              {Number(distanceKm || 0).toFixed(1)} km
            </Text>
            <Text style={[styles.statLabel, { color: textMuted }]}>Route</Text>
          </View>
          <View style={[styles.statPill, { backgroundColor: surfaceBg, borderColor }]}>
            <Text style={[styles.statVal, { color: textColor }]}>{photosCount}</Text>
            <Text style={[styles.statLabel, { color: textMuted }]}>Photos</Text>
          </View>
        </View>

        <View style={styles.actions}>
          {hasNextDay ? (
            <TouchableOpacity
              testID="day-completion-next-day-btn"
              accessibilityRole="button"
              onPress={() => onContinueNextDay && onContinueNextDay(dayNumber + 1)}
              activeOpacity={0.85}
              style={[styles.primaryBtn, { backgroundColor: primaryBg }]}
            >
              <Text style={[styles.primaryBtnText, { color: primaryText }]}>
                Continue to Day {dayNumber + 1}
              </Text>
              <LucideIcon name="arrow-right" size={16} color={primaryText} />
            </TouchableOpacity>
          ) : null}

          <TouchableOpacity
            testID="day-completion-stay-btn"
            accessibilityRole="button"
            onPress={onClose}
            activeOpacity={0.8}
            style={[styles.secondaryBtn, { backgroundColor: surfaceBg, borderColor }]}
          >
            <Text style={[styles.secondaryBtnText, { color: textColor }]}>
              Stay on Day {dayNumber}
            </Text>
          </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(10, 18, 32, 0.72)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 22,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 26,
    borderWidth: 1,
    padding: 22,
    alignItems: 'center',
  },
  trophyRing: {
    width: 62,
    height: 62,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  eyebrow: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 1.1,
    marginBottom: 4,
  },
  title: {
    fontSize: 21,
    fontWeight: '800',
    letterSpacing: -0.3,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    marginTop: 6,
  },
  statsRow: {
    flexDirection: 'row',
    gap: 8,
    width: '100%',
    marginTop: 16,
  },
  statPill: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 10,
    alignItems: 'center',
  },
  statVal: {
    fontSize: 15,
    fontWeight: '800',
  },
  statLabel: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2,
  },
  actions: {
    width: '100%',
    gap: 8,
    marginTop: 18,
  },
  primaryBtn: {
    minHeight: 48,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryBtnText: {
    fontSize: 14,
    fontWeight: '800',
  },
  secondaryBtn: {
    minHeight: 44,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
});
