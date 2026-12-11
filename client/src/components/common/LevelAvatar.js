import React from 'react';
import { View, Text, Image, StyleSheet } from 'react-native';
import LucideIcon from './LucideIcon';
import { getLevelFrameSpec } from '../../utils/levelFrame.util';

/**
 * Prestige Framed Avatar displaying the traveler's earned Level Frame (Lv.1 -> Lv.5)
 * consistently across ProfileScreen and public Explore Blueprint Cards.
 */
export default function LevelAvatar({
  size = 44,
  level = 1,
  levelFrame = null,
  avatarUrl = null,
  name = 'Traveler',
  isDark = false,
  showLevelPill = true,
  testID,
  frameTestID,
  imageTestID,
  initialTestID,
}) {
  const spec = getLevelFrameSpec(level, levelFrame);
  const outerSize = size + (spec.level >= 3 ? 10 : 6);
  const initial = String(name || 'T').trim().charAt(0).toUpperCase() || 'T';

  return (
    <View style={styles.root}>
      {spec.hasCrown ? (
        <View style={styles.crownWrap}>
          <LucideIcon name="crown" size={Math.max(11, Math.round(size * 0.24))} color="#F59E0B" />
        </View>
      ) : null}

      <View
        testID={frameTestID || 'level-avatar-frame'}
        accessibilityLabel={`${spec.label} Level ${spec.level}`}
        style={[
          styles.outerRing,
          {
            width: outerSize,
            height: outerSize,
            borderRadius: outerSize / 2,
            borderWidth: spec.ringWidth,
            borderColor: spec.borderColor,
            backgroundColor: spec.outerRingColor,
          },
        ]}
      >
        <View
          testID={testID}
          style={[
            styles.innerCircle,
            {
              width: size,
              height: size,
              borderRadius: size / 2,
              backgroundColor: isDark ? '#1E293B' : '#0F172A',
              borderColor: isDark ? '#121316' : '#FFFFFF',
            },
          ]}
        >
          {avatarUrl ? (
            <Image
              testID={imageTestID}
              source={{ uri: avatarUrl }}
              style={styles.avatarImage}
              resizeMode="cover"
            />
          ) : (
            <Text
              testID={initialTestID}
              style={[
                styles.initialText,
                { fontSize: Math.max(13, Math.round(size * 0.4)) },
              ]}
            >
              {initial}
            </Text>
          )}
        </View>
      </View>

      {showLevelPill ? (
        <View
          style={[
            styles.levelPill,
            {
              backgroundColor: spec.badgeBg,
              borderColor: isDark ? '#1C1D21' : '#FFFFFF',
            },
          ]}
        >
          <Text style={[styles.levelPillText, { color: spec.badgeText }]}>
            Lv.{spec.level}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  crownWrap: {
    position: 'absolute',
    top: -10,
    zIndex: 4,
  },
  outerRing: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  innerCircle: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: 2,
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  initialText: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  levelPill: {
    marginTop: -9,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 99,
    borderWidth: 1.5,
    zIndex: 3,
  },
  levelPillText: {
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.2,
  },
});
