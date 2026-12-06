import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { colors } from '../../theme/colors';
import { useThemeStore } from '../../stores/theme.store';
import LucideIcon from './LucideIcon';

const CATEGORY_CONFIG = {
  flights: {
    bg: colors.sky50 || '#F0F9FF',
    darkBg: '#1E293B',
    color: colors.sky500 || '#0EA5E9',
    icon: 'plane',
  },
  hotels: {
    bg: colors.orange50 || '#FFF7ED',
    darkBg: '#1E293B',
    color: colors.orange500 || '#F97316',
    icon: 'hotel',
  },
  home: {
    bg: colors.amber50 || '#FFFBEB',
    darkBg: '#1E293B',
    color: colors.amber400 || '#FBBF24',
    icon: 'zap',
  },
  plan: {
    bg: colors.planBadgeBg || '#F1F5F9',
    darkBg: '#1E293B',
    color: colors.planBadge || '#475569',
    icon: 'map',
  },
  group: {
    bg: colors.emerald50 || '#ECFDF5',
    darkBg: '#1E293B',
    color: colors.emerald500 || '#2E7D5B',
    icon: 'users',
  },
};

export default function CategoryBadge({
  category = 'flights',
  label,
  onPress,
  size = 48,
  style,
}) {
  const { mode, colors: themeColors } = useThemeStore();
  const isDark = mode === 'dark';
  const config = CATEGORY_CONFIG[category] || CATEGORY_CONFIG.flights;
  const Container = onPress ? TouchableOpacity : View;

  return (
    <Container
      style={[styles.container, style]}
      onPress={onPress}
      activeOpacity={0.7}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={label || category}
      testID={`category-badge-${category}`}
    >
      <View
        testID={`category-badge-circle-${category}`}
        style={[
          styles.circle,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: isDark ? config.darkBg : config.bg,
          },
        ]}
      >
        <LucideIcon name={config.icon} size={Math.round(size * 0.45)} color={config.color} />
      </View>
      {label ? (
        <Text
          style={[
            styles.label,
            { color: themeColors?.text || (isDark ? '#F8FAFC' : colors.slate800 || '#1E293B') },
          ]}
        >
          {label}
        </Text>
      ) : null}
    </Container>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  circle: {
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
  },
});
