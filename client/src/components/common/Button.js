import React from 'react';
import { TouchableOpacity, Text, ActivityIndicator, StyleSheet } from 'react-native';
import { colors } from '../../theme/colors';
import { typography } from '../../theme/typography';
import { useThemeStore } from '../../stores/theme.store';

export default function Button({
  title,
  onPress,
  variant = 'primary',
  loading = false,
  disabled = false,
  style,
  textStyle,
  testID,
  accessibilityLabel,
}) {
  const { mode } = useThemeStore();
  const isDark = mode === 'dark';
  const isPrimary = variant === 'primary';
  const isOutline = variant === 'outline';
  const isDisabled = disabled || loading;

  const primaryBg = isDark ? '#FFFFFF' : colors.primary;
  const primaryFg = isDark ? '#0F172A' : '#FFFFFF';
  const outlineAccent = isDark ? '#F8FAFC' : colors.primary;

  const containerStyles = [
    styles.baseButton,
    isPrimary && { backgroundColor: primaryBg },
    isOutline && [styles.outlineButton, { borderColor: outlineAccent }],
    isDisabled && styles.disabledButton,
    style,
  ];

  const titleStyles = [
    styles.baseText,
    isPrimary ? { color: primaryFg } : { color: outlineAccent },
    disabled && styles.disabledText,
    textStyle,
  ];

  return (
    <TouchableOpacity
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || title}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      activeOpacity={0.8}
      onPress={onPress}
      disabled={isDisabled}
      style={containerStyles}
    >
      {loading ? (
        <ActivityIndicator color={isPrimary ? primaryFg : outlineAccent} size="small" />
      ) : (
        <Text style={titleStyles}>{title}</Text>
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  baseButton: {
    height: 50,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    marginVertical: 8,
  },
  outlineButton: {
    backgroundColor: 'transparent',
    borderWidth: 1.5,
  },
  disabledButton: {
    opacity: 0.6,
  },
  baseText: {
    ...typography.button,
  },
  disabledText: {
    color: colors.textMuted,
  },
});
