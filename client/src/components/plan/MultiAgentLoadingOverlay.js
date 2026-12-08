import React, { useEffect, useState, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Animated,
  ActivityIndicator,
  Modal,
  StatusBar,
} from 'react-native';
import { useThemeStore } from '../../stores/theme.store';

const AGENT_STAGES = [
  {
    id: 'discovery',
    title: 'Discovery & Ranking Agent',
    subtitle: 'Searching top tourist attractions, local dining & hidden gems...',
  },
  {
    id: 'weather',
    title: 'Weather & Budget Agent',
    subtitle: 'Checking live forecast & balancing your daily spending cap...',
  },
  {
    id: 'timing',
    title: 'Timing & Duration Agent',
    subtitle: 'Matching ideal visiting hours & realistic stay durations...',
  },
  {
    id: 'geo',
    title: 'Geo-Route Optimizer',
    subtitle: 'Clustering nearby locations & minimizing transit distance...',
  },
  {
    id: 'critic',
    title: 'Critic Verifier',
    subtitle: 'Auditing GPS coordinates, pacing & zero-overlap schedule...',
  },
];

export default function MultiAgentLoadingOverlay({ visible = false, city = 'your destination' }) {
  const { mode } = useThemeStore();
  const [activeStageIdx, setActiveStageIdx] = useState(0);
  const pulseAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!visible) {
      setActiveStageIdx(0);
      return undefined;
    }

    setActiveStageIdx(0);
    const stageTimer = setInterval(() => {
      setActiveStageIdx((prev) => (prev < AGENT_STAGES.length - 1 ? prev + 1 : prev));
    }, 2200);

    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.08, duration: 750, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 750, useNativeDriver: true }),
      ])
    );
    pulseLoop.start();

    return () => {
      clearInterval(stageTimer);
      pulseLoop.stop();
    };
  }, [visible, pulseAnim]);

  if (!visible) return null;

  const isDark = mode === 'dark';
  const backdropBg = isDark ? '#0B0D12' : '#F8FAFC';
  const cardBg = isDark ? '#161922' : '#FFFFFF';
  const borderColor = isDark ? '#262B38' : '#E2E8F0';
  const textColor = isDark ? '#FFFFFF' : '#0E1B2C';
  const textMuted = isDark ? '#94A3B8' : '#64748B';
  const accentBg = isDark ? '#FFFFFF' : '#0E1B2C';
  const accentText = isDark ? '#0E1B2C' : '#FFFFFF';
  const progressPercent = `${Math.round(((activeStageIdx + 1) / AGENT_STAGES.length) * 100)}%`;

  return (
    <Modal
      visible={true}
      transparent={false}
      statusBarTranslucent={true}
      presentationStyle="overFullScreen"
      animationType="fade"
      onRequestClose={() => {}}
    >
      <StatusBar
        barStyle={isDark ? 'light-content' : 'dark-content'}
        backgroundColor={backdropBg}
        translucent={true}
      />
      <View
        testID="multi-agent-loading-overlay"
        style={[styles.overlay, { backgroundColor: backdropBg }]}
      >
        <View style={[styles.card, { backgroundColor: cardBg, borderColor }]}>
          <Animated.View
            style={[
              styles.logoBadge,
              { backgroundColor: accentBg, transform: [{ scale: pulseAnim }] },
            ]}
          >
            <Text style={[styles.logoGlyph, { color: accentText }]}>N</Text>
          </Animated.View>

          <Text style={[styles.eyebrow, { color: textMuted }]}>AI MULTI-AGENT PLANNER</Text>
          <Text style={[styles.headline, { color: textColor }]}>
            Crafting your {city} itinerary
          </Text>
          <Text style={[styles.subheadline, { color: textMuted }]}>
            Searching live destinations, optimizing routes & best visiting hours
          </Text>

          {/* Progress Bar */}
          <View style={[styles.progressTrack, { backgroundColor: isDark ? '#2A2D35' : '#E2E8F0' }]}>
            <View
              style={[
                styles.progressFill,
                { backgroundColor: accentBg, width: progressPercent },
              ]}
            />
          </View>

          {/* 5 Live Agent Pipeline Steps */}
          <View style={styles.stepsList}>
            {AGENT_STAGES.map((stage, idx) => {
              const isDone = idx < activeStageIdx;
              const isActive = idx === activeStageIdx;
              return (
                <View
                  key={stage.id}
                  testID={`ma-loading-stage-${stage.id}`}
                  style={[
                    styles.stepRow,
                    {
                      backgroundColor: isActive
                        ? isDark
                          ? '#24262C'
                          : '#F1F5F9'
                        : 'transparent',
                      borderColor: isActive ? borderColor : 'transparent',
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.statusCircle,
                      {
                        backgroundColor: isDone
                          ? '#10B981'
                          : isActive
                          ? accentBg
                          : isDark
                          ? '#2A2D35'
                          : '#E2E8F0',
                      },
                    ]}
                  >
                    {isDone ? (
                      <Text style={styles.checkText}>✓</Text>
                    ) : isActive ? (
                      <ActivityIndicator size="small" color={accentText} />
                    ) : (
                      <Text style={[styles.stepNum, { color: textMuted }]}>{idx + 1}</Text>
                    )}
                  </View>

                  <View style={{ flex: 1 }}>
                    <Text
                      style={[
                        styles.stepTitle,
                        {
                          color: isDone || isActive ? textColor : textMuted,
                        },
                      ]}
                    >
                      {stage.title}
                    </Text>
                    <Text style={[styles.stepSub, { color: textMuted }]} numberOfLines={2}>
                      {stage.subtitle}
                    </Text>
                  </View>
                </View>
              );
            })}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingVertical: 32,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    borderRadius: 24,
    borderWidth: 1,
    padding: 22,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.16,
    shadowRadius: 24,
    elevation: 10,
  },
  logoBadge: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  logoGlyph: {
    fontSize: 24,
    fontWeight: '900',
  },
  eyebrow: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginBottom: 4,
  },
  headline: {
    fontSize: 19,
    fontWeight: '900',
    textAlign: 'center',
  },
  subheadline: {
    fontSize: 12.5,
    textAlign: 'center',
    marginTop: 4,
    marginBottom: 16,
  },
  progressTrack: {
    width: '100%',
    height: 6,
    borderRadius: 999,
    overflow: 'hidden',
    marginBottom: 16,
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
  },
  stepsList: {
    width: '100%',
    gap: 8,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 14,
    borderWidth: 1,
  },
  statusCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '900',
  },
  stepNum: {
    fontSize: 12,
    fontWeight: '800',
  },
  stepTitle: {
    fontSize: 13,
    fontWeight: '800',
  },
  stepSub: {
    fontSize: 11,
    marginTop: 1,
    lineHeight: 15,
  },
});
