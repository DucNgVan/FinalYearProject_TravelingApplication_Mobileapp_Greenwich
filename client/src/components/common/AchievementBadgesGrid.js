import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import LucideIcon from './LucideIcon';

function getBadgeVisuals(bdg, isDark) {
  const type = String(bdg?.type || '').toUpperCase();
  const isCity = type === 'CITY';
  const isLevel = type === 'LEVEL' || Number(bdg?.minLevel) > 0;
  const isCrown = Number(bdg?.minLevel) >= 5;

  if (isCity) {
    return {
      categoryLabel: 'CITY STAMP',
      subtitle: bdg?.city ? `Verified journey · ${bdg.city}` : 'Verified trip & photo stamp',
      iconName: 'map-pin',
      iconColor: isDark ? '#38BDF8' : '#0284C7',
      medallionBg: isDark ? 'rgba(56, 189, 248, 0.16)' : '#E0F2FE',
      medallionRing: isDark ? 'rgba(56, 189, 248, 0.42)' : '#7DD3FC',
      cardBg: isDark ? '#151B26' : '#F8FBFF',
      cardBorder: isDark ? 'rgba(56, 189, 248, 0.28)' : '#CBE4FA',
      tagColor: isDark ? '#7DD3FC' : '#0369A1',
      verifiedBg: isDark ? 'rgba(56, 189, 248, 0.16)' : '#E0F2FE',
    };
  }

  if (isLevel) {
    return {
      categoryLabel: 'LEVEL MILESTONE',
      subtitle: bdg?.minLevel ? `Reached Explorer Level ${bdg.minLevel}` : 'Explorer rank milestone',
      iconName: isCrown ? 'crown' : 'trophy',
      iconColor: isDark ? '#FBBF24' : '#D97706',
      medallionBg: isDark ? 'rgba(245, 158, 11, 0.16)' : '#FEF3C7',
      medallionRing: isDark ? 'rgba(251, 191, 36, 0.45)' : '#FCD34D',
      cardBg: isDark ? '#1F1B14' : '#FFFDF7',
      cardBorder: isDark ? 'rgba(245, 158, 11, 0.3)' : '#FDE68A',
      tagColor: isDark ? '#FCD34D' : '#B45309',
      verifiedBg: isDark ? 'rgba(245, 158, 11, 0.16)' : '#FEF3C7',
    };
  }

  return {
    categoryLabel: 'CULTURAL BADGE',
    subtitle: bdg?.city ? `Checked in · ${bdg.city}` : 'Verified traveler achievement',
    iconName: 'compass',
    iconColor: isDark ? '#34D399' : '#059669',
    medallionBg: isDark ? 'rgba(16, 185, 129, 0.16)' : '#D1FAE5',
    medallionRing: isDark ? 'rgba(52, 211, 153, 0.42)' : '#6EE7B7',
    cardBg: isDark ? '#131F1B' : '#F6FEF9',
    cardBorder: isDark ? 'rgba(16, 185, 129, 0.28)' : '#A7F3D0',
    tagColor: isDark ? '#6EE7B7' : '#047857',
    verifiedBg: isDark ? 'rgba(16, 185, 129, 0.16)' : '#D1FAE5',
  };
}

/**
 * Large Collectible 2-Column Achievements & Verified City Stamps Showcase.
 * Shared across ProfileScreen and TravelerProfileModal (Light & Dark Mode parity).
 */
export default function AchievementBadgesGrid({
  badges = [],
  isDark = false,
  frameColor = '#10B981',
  testID = 'profile-badges-showcase',
  emptyText = 'Finish journeys with photos to unlock verified city stamps, or share plans (+150 XP) to earn Level Milestones.',
  style,
}) {
  const list = Array.isArray(badges) ? badges : [];
  const cardBg = isDark ? '#1C1D21' : '#FFFFFF';
  const borderColor = isDark ? '#2A2D35' : '#E2E8F0';
  const textColor = isDark ? '#FFFFFF' : '#0E1B2C';
  const textMuted = isDark ? '#94A3B8' : '#64748B';

  return (
    <View
      testID={testID}
      style={[
        styles.container,
        {
          backgroundColor: cardBg,
          borderColor,
        },
        style,
      ]}
    >
      {/* Header Row */}
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <View
            style={[
              styles.headerIconWrap,
              {
                backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : '#F1F5F9',
              },
            ]}
          >
            <LucideIcon name="award" size={18} color={frameColor} />
          </View>
          <View>
            <Text style={[styles.headerTitle, { color: textColor }]}>
              Achievements &amp; City Stamps
            </Text>
            <Text style={[styles.headerSub, { color: textMuted }]}>
              Verified explorer milestones
            </Text>
          </View>
        </View>
        <View
          style={[
            styles.countPill,
            {
              backgroundColor: isDark ? '#242730' : '#F1F5F9',
              borderColor: isDark ? '#334155' : '#E2E8F0',
            },
          ]}
        >
          <Text style={[styles.countPillText, { color: textColor }]}>
            {list.length} earned
          </Text>
        </View>
      </View>

      {list.length === 0 ? (
        <View
          style={[
            styles.emptyBox,
            {
              backgroundColor: isDark ? '#14161B' : '#F8FAFC',
              borderColor: isDark ? '#262A34' : '#E2E8F0',
            },
          ]}
        >
          <View
            style={[
              styles.emptyIconCircle,
              { backgroundColor: isDark ? '#1E222B' : '#FFFFFF', borderColor },
            ]}
          >
            <LucideIcon name="trophy" size={22} color={textMuted} />
          </View>
          <Text style={[styles.emptyTitle, { color: textColor }]}>No achievements unlocked yet</Text>
          <Text style={[styles.emptyText, { color: textMuted }]}>{emptyText}</Text>
        </View>
      ) : (
        <View style={styles.grid}>
          {list.map((bdg, idx) => {
            const key = bdg.id || `${bdg.name || 'badge'}-${idx}`;
            const vis = getBadgeVisuals(bdg, isDark);
            return (
              <View
                key={key}
                testID={`achievement-badge-card-${bdg.id || idx}`}
                style={[
                  styles.badgeCard,
                  {
                    backgroundColor: vis.cardBg,
                    borderColor: vis.cardBorder,
                  },
                ]}
              >
                {/* Top Medallion + Verified Check Row */}
                <View style={styles.badgeCardTopRow}>
                  <View
                    style={[
                      styles.medallionOuter,
                      {
                        backgroundColor: vis.medallionBg,
                        borderColor: vis.medallionRing,
                      },
                    ]}
                  >
                    <LucideIcon name={vis.iconName} size={22} color={vis.iconColor} />
                  </View>

                  <View
                    style={[
                      styles.verifiedChip,
                      { backgroundColor: vis.verifiedBg },
                    ]}
                  >
                    <LucideIcon name="shield-check" size={11} color={vis.iconColor} />
                  </View>
                </View>

                {/* Category Micro-Eyebrow */}
                <Text style={[styles.categoryTag, { color: vis.tagColor }]} numberOfLines={1}>
                  {vis.categoryLabel}
                </Text>

                {/* Prominent Badge Name */}
                <Text style={[styles.badgeName, { color: textColor }]} numberOfLines={2}>
                  {bdg.name}
                </Text>

                {/* Descriptive Proof Subtitle */}
                <Text style={[styles.badgeSubtitle, { color: textMuted }]} numberOfLines={2}>
                  {vis.subtitle}
                </Text>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
    marginBottom: 18,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 18,
    gap: 12,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  headerIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  headerSub: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
  },
  countPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 99,
    borderWidth: 1,
  },
  countPillText: {
    fontSize: 12,
    fontWeight: '800',
  },
  emptyBox: {
    borderRadius: 16,
    borderWidth: 1,
    borderStyle: 'dashed',
    paddingVertical: 24,
    paddingHorizontal: 20,
    alignItems: 'center',
    gap: 8,
  },
  emptyIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  emptyText: {
    fontSize: 12.5,
    lineHeight: 18,
    textAlign: 'center',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 14,
  },
  badgeCard: {
    width: '48.2%',
    minHeight: 164,
    borderRadius: 18,
    borderWidth: 1.2,
    padding: 16,
    justifyContent: 'space-between',
    shadowColor: '#0E1B2C',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  badgeCardTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  medallionOuter: {
    width: 52,
    height: 52,
    borderRadius: 16,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  verifiedChip: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  categoryTag: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.7,
    textTransform: 'uppercase',
    marginBottom: 4,
  },
  badgeName: {
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: -0.2,
    lineHeight: 20,
    marginBottom: 5,
  },
  badgeSubtitle: {
    fontSize: 12,
    fontWeight: '500',
    lineHeight: 16,
  },
});
