import React, { useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Animated, Easing, StatusBar } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const TRACK_WIDTH = 220;
const CRITERIA = ['Plan Together', 'Split Fairly', 'Privacy First'];

/**
 * Midnight Minimal Editorial Loading Screen (1:1 parity with Web).
 * Ultra-lightweight: zero heavy SVGs, 100% pure GPU native-driver animations.
 */
export default function NomadixLoadingScreen({
  message = 'Preparing your journeys...',
  testID = 'app-post-login-loader',
}) {
  const isJest = typeof process !== 'undefined' && Boolean(process.env?.JEST_WORKER_ID);
  const fadeAnim = useRef(new Animated.Value(isJest ? 1 : 0)).current;
  const breathAnim = useRef(new Animated.Value(0)).current;
  const progressAnim = useRef(new Animated.Value(isJest ? 0.45 : 0.08)).current;

  useEffect(() => {
    if (isJest) return undefined;

    const entrance = Animated.timing(fadeAnim, {
      toValue: 1,
      duration: 280,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });

    const progress = Animated.timing(progressAnim, {
      toValue: 0.94,
      duration: 1500,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });

    const breath = Animated.loop(
      Animated.sequence([
        Animated.timing(breathAnim, {
          toValue: 1,
          duration: 1300,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(breathAnim, {
          toValue: 0,
          duration: 1300,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );

    entrance.start();
    progress.start();
    breath.start();

    return () => {
      entrance.stop();
      progress.stop();
      breath.stop();
    };
  }, [breathAnim, fadeAnim, isJest, progressAnim]);

  const ringScale = breathAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.32],
  });
  const ringOpacity = breathAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.36, 0],
  });

  // Pure native-driver translateX (never drives layout width)
  const fillTranslateX = progressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [-TRACK_WIDTH, 0],
  });

  return (
    <SafeAreaView testID={testID} style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="#0E1B2C" />

      <Animated.View style={[styles.centerStack, { opacity: fadeAnim }]}>
        {/* Minimal Brand Emblem + Breathing Halo */}
        <View style={styles.emblemWrap}>
          <Animated.View
            style={[
              styles.breathingRing,
              {
                opacity: ringOpacity,
                transform: [{ scale: ringScale }],
              },
            ]}
          />
          <View testID="nomadix-mobile-brand-emblem" style={styles.emblemBox}>
            <Text style={styles.emblemLetter}>N</Text>
          </View>
        </View>

        {/* Brand Name & Editorial Tagline */}
        <Text style={styles.brandName}>NOMADIX</Text>
        <Text style={styles.tagline}>Travel Together. Split Nothing But Joy.</Text>

        {/* 3 Core App Criteria */}
        <View testID="nomadix-mobile-criteria" style={styles.criteriaRow}>
          {CRITERIA.map((label, idx) => (
            <React.Fragment key={label}>
              {idx > 0 ? <View style={styles.criteriaDot} /> : null}
              <Text style={styles.criteriaText}>{label}</Text>
            </React.Fragment>
          ))}
        </View>

        {/* Ultra-Thin 3px Progress Track */}
        <View style={styles.progressWrap}>
          <View testID="nomadix-mobile-loading-bar" style={styles.barTrack}>
            <Animated.View
              style={[
                styles.barFill,
                { transform: [{ translateX: fillTranslateX }] },
              ]}
            />
          </View>
          <Text style={styles.statusMessage}>{message}</Text>
        </View>
      </Animated.View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0E1B2C',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  centerStack: {
    width: '100%',
    maxWidth: 340,
    alignItems: 'center',
  },
  emblemWrap: {
    width: 76,
    height: 76,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  breathingRing: {
    position: 'absolute',
    width: 60,
    height: 60,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: '#0B7A75',
  },
  emblemBox: {
    width: 58,
    height: 58,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.28,
    shadowRadius: 16,
    elevation: 8,
  },
  emblemLetter: {
    fontSize: 28,
    fontWeight: '900',
    color: '#0E1B2C',
    letterSpacing: -0.5,
  },
  brandName: {
    fontSize: 22,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: 6,
    marginBottom: 10,
  },
  tagline: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#CBD5E1',
    textAlign: 'center',
    marginBottom: 18,
  },
  criteriaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 99,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.09)',
    marginBottom: 34,
  },
  criteriaDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#0B7A75',
  },
  criteriaText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#94A3B8',
    letterSpacing: 0.4,
  },
  progressWrap: {
    width: TRACK_WIDTH,
    alignItems: 'center',
  },
  barTrack: {
    width: TRACK_WIDTH,
    height: 3,
    borderRadius: 99,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    overflow: 'hidden',
  },
  barFill: {
    width: TRACK_WIDTH,
    height: '100%',
    borderRadius: 99,
    backgroundColor: '#0B7A75',
  },
  statusMessage: {
    marginTop: 14,
    fontSize: 12,
    fontWeight: '600',
    color: '#94A3B8',
    textAlign: 'center',
  },
});
