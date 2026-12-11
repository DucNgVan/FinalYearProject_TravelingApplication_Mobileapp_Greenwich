import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import apiClient from '../../api/client';
import { useThemeStore } from '../../stores/theme.store';
import { getLevelFrameSpec } from '../../utils/levelFrame.util';
import LevelAvatar from './LevelAvatar';
import LucideIcon from './LucideIcon';
import AchievementBadgesGrid from './AchievementBadgesGrid';

function computeXpProgressPercent(xpValue) {
  const numXp = Number(xpValue) || 0;
  const tierFloor =
    numXp >= 3000 ? 3000 : numXp >= 1500 ? 1500 : numXp >= 700 ? 700 : numXp >= 300 ? 300 : 0;
  const tierCap =
    numXp >= 3000 ? 3000 : numXp >= 1500 ? 3000 : numXp >= 700 ? 1500 : numXp >= 300 ? 700 : 300;
  const pct =
    tierCap === tierFloor
      ? 100
      : Math.min(100, Math.max(8, Math.round(((numXp - tierFloor) / (tierCap - tierFloor)) * 100)));
  return `${pct}%`;
}

function sanitizePublicProfile(raw) {
  if (!raw || typeof raw !== 'object') return null;
  // Strictly strip email, phone, DOB & private PII — NEVER render or retain email!
  const badgesList = Array.isArray(raw.earnedBadges)
    ? raw.earnedBadges
    : Array.isArray(raw.badges)
    ? raw.badges
    : [];
  return {
    id: raw.id || raw.userId || null,
    displayName: raw.displayName || raw.fullName || raw.name || 'Nomadix Traveler',
    avatarUrl: raw.avatarUrl || null,
    role: raw.role || 'traveler',
    level: Number(raw.level) || 1,
    levelTitle: raw.levelTitle || raw.title || 'Explorer',
    levelFrame: raw.levelFrame || null,
    xp: Number(raw.xp) || 0,
    tripsCount: Number(raw.tripsCount ?? 0),
    checkinsCount: Number(raw.checkinsCount ?? 0),
    badgesCount: Number(raw.badgesCount ?? badgesList.length),
    earnedBadges: badgesList,
  };
}

/**
 * Public Traveler Profile Sheet opened when tapping any person's avatar across Explore, Squad, or Chat.
 * Displays Level Avatar Frame, Explorer Level + XP Progress Bar, Trips/Check-ins/Badges stats,
 * and large collectible Achievements & City Stamps — strictly WITHOUT exposing email or private PII.
 */
export default function TravelerProfileModal({
  visible = false,
  userId = null,
  initialProfile = null,
  onClose,
}) {
  const { mode } = useThemeStore();
  const isDark = mode === 'dark';

  const sanitizedInitial = useMemo(() => sanitizePublicProfile(initialProfile), [initialProfile]);
  const [remoteProfile, setRemoteProfile] = useState(null);
  const [isLoading, setIsLoading] = useState(false);

  const resolvedUserId = userId || sanitizedInitial?.id || null;

  useEffect(() => {
    if (!visible || !resolvedUserId) {
      setRemoteProfile(null);
      setIsLoading(false);
      return undefined;
    }

    let active = true;
    setIsLoading(true);
    Promise.resolve(
      apiClient.get(`/gamification/users/${encodeURIComponent(String(resolvedUserId))}/public-profile`)
    )
      .then((res) => {
        if (!active) return;
        const data = res?.data || res;
        if (data && typeof data === 'object') {
          setRemoteProfile(sanitizePublicProfile(data));
        }
      })
      .catch(() => {
        // Gracefully keep sanitized initial profile when offline
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [visible, resolvedUserId]);

  if (!visible) return null;

  const profile = remoteProfile || sanitizedInitial || {
    displayName: 'Nomadix Traveler',
    avatarUrl: null,
    role: 'traveler',
    level: 1,
    levelTitle: 'Explorer',
    levelFrame: null,
    xp: 0,
    tripsCount: 0,
    checkinsCount: 0,
    badgesCount: 0,
    earnedBadges: [],
  };

  const frameSpec = getLevelFrameSpec(profile.level, profile.levelFrame);
  const xpProgressPercent = computeXpProgressPercent(profile.xp);
  const earnedBadges = Array.isArray(profile.earnedBadges) ? profile.earnedBadges : [];
  const badgesCount = Math.max(profile.badgesCount || 0, earnedBadges.length);

  const sheetBg = isDark ? '#121316' : '#F8FAFC';
  const cardBg = isDark ? '#1C1D21' : '#FFFFFF';
  const borderColor = isDark ? '#2A2D35' : '#E2E8F0';
  const textColor = isDark ? '#FFFFFF' : '#0E1B2C';
  const textMuted = isDark ? '#94A3B8' : '#64748B';

  return (
    <Modal
      visible={true}
      transparent={true}
      statusBarTranslucent={true}
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          activeOpacity={1}
          onPress={onClose}
        />
        <View
          testID="traveler-profile-modal"
          style={[
            styles.sheet,
            {
              backgroundColor: sheetBg,
              borderColor,
            },
          ]}
        >
          {/* Sheet Header */}
          <View style={[styles.sheetHeader, { borderBottomColor: borderColor }]}>
            <View>
              <Text style={[styles.eyebrow, { color: textMuted }]}>PUBLIC TRAVELER CARD</Text>
              <Text style={[styles.sheetTitle, { color: textColor }]}>Traveler Profile</Text>
            </View>
            <TouchableOpacity
              testID="traveler-profile-close-btn"
              accessibilityRole="button"
              accessibilityLabel="Close traveler profile"
              onPress={onClose}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              style={[
                styles.closeBtn,
                {
                  backgroundColor: cardBg,
                  borderColor,
                },
              ]}
            >
              <LucideIcon name="x" size={18} color={textColor} />
            </TouchableOpacity>
          </View>

          <ScrollView
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            {/* Main Identity & Stats Card (Matches 00.17.36.png — Strictly NO Email!) */}
            <View
              testID="traveler-profile-card"
              style={[
                styles.heroCard,
                {
                  backgroundColor: cardBg,
                  borderColor,
                },
              ]}
            >
              <View style={styles.heroUserRow}>
                <LevelAvatar
                  size={60}
                  level={profile.level}
                  levelFrame={profile.levelFrame}
                  avatarUrl={profile.avatarUrl}
                  name={profile.displayName}
                  isDark={isDark}
                  frameTestID="traveler-profile-avatar-frame"
                />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.heroUserName, { color: textColor }]} numberOfLines={2}>
                    {profile.displayName}
                  </Text>
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: '700',
                      color: frameSpec.borderColor,
                      marginTop: 3,
                    }}
                  >
                    {frameSpec.label}
                  </Text>
                </View>
                <View
                  style={[
                    styles.roleBadgePill,
                    {
                      backgroundColor: isDark ? '#1E293B' : '#F1F5F9',
                      borderColor: isDark ? '#334155' : '#E2E8F0',
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.roleBadgeText,
                      { color: isDark ? '#F1F5F9' : '#0F172A' },
                    ]}
                  >
                    {profile.role || 'traveler'}
                  </Text>
                </View>
              </View>

              {/* Level XP Progress Bar */}
              <View style={styles.levelRow}>
                <Text style={[styles.levelText, { color: isDark ? '#CBD5E1' : '#334155' }]}>
                  Explorer Level {profile.level} • {Number(profile.xp || 0).toLocaleString()} XP
                </Text>
                {isLoading ? (
                  <ActivityIndicator size="small" color={frameSpec.borderColor} />
                ) : null}
              </View>
              <View
                style={[
                  styles.progressBarTrack,
                  { backgroundColor: isDark ? '#2A2D35' : '#E2E8F0' },
                ]}
              >
                <View
                  style={[
                    styles.progressBarFill,
                    {
                      backgroundColor: isDark ? '#FFFFFF' : '#0F172A',
                      width: xpProgressPercent,
                    },
                  ]}
                />
              </View>

              {/* 3 Stat Tiles: Trips | Check-ins | Badges */}
              <View style={styles.heroStatsRow}>
                <View
                  testID="traveler-stat-trips"
                  style={[
                    styles.heroStatBox,
                    {
                      backgroundColor: isDark ? '#121316' : '#F8FAFC',
                      borderColor,
                    },
                  ]}
                >
                  <Text style={[styles.statCount, { color: textColor }]}>{profile.tripsCount}</Text>
                  <Text style={[styles.statSubLabel, { color: textMuted }]}>Trips</Text>
                </View>
                <View
                  testID="traveler-stat-checkins"
                  style={[
                    styles.heroStatBox,
                    {
                      backgroundColor: isDark ? '#121316' : '#F8FAFC',
                      borderColor,
                    },
                  ]}
                >
                  <Text style={[styles.statCount, { color: textColor }]}>{profile.checkinsCount}</Text>
                  <Text style={[styles.statSubLabel, { color: textMuted }]}>Check-ins</Text>
                </View>
                <View
                  testID="traveler-stat-badges"
                  style={[
                    styles.heroStatBox,
                    {
                      backgroundColor: isDark ? '#121316' : '#F8FAFC',
                      borderColor,
                    },
                  ]}
                >
                  <Text style={[styles.statCount, { color: textColor }]}>{badgesCount}</Text>
                  <Text style={[styles.statSubLabel, { color: textMuted }]}>Badges</Text>
                </View>
              </View>
            </View>

            {/* Upgraded Collectible Achievements & City Stamps Grid */}
            <AchievementBadgesGrid
              testID="traveler-profile-badges-showcase"
              badges={earnedBadges}
              isDark={isDark}
              frameColor={frameSpec.borderColor}
              emptyText="This traveler hasn't unlocked public achievements yet."
              style={{ marginBottom: 4 }}
            />
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(10, 15, 28, 0.62)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 32,
  },
  sheet: {
    width: '100%',
    maxWidth: 440,
    maxHeight: '88%',
    borderRadius: 26,
    borderWidth: 1,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.28,
    shadowRadius: 26,
    elevation: 16,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  eyebrow: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
  },
  sheetTitle: {
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: -0.2,
    marginTop: 1,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 22,
  },
  heroCard: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 18,
    marginBottom: 14,
  },
  heroUserRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 16,
  },
  heroUserName: {
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: -0.3,
  },
  roleBadgePill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 99,
    borderWidth: 1,
  },
  roleBadgeText: {
    fontSize: 11.5,
    fontWeight: '800',
    textTransform: 'lowercase',
  },
  levelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  levelText: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  progressBarTrack: {
    height: 7,
    borderRadius: 99,
    overflow: 'hidden',
    marginBottom: 16,
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 99,
  },
  heroStatsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  heroStatBox: {
    flex: 1,
    borderRadius: 16,
    borderWidth: 1,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statCount: {
    fontSize: 19,
    fontWeight: '900',
    marginBottom: 3,
  },
  statSubLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
});
