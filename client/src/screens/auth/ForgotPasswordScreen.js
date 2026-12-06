import React, { useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import PhoneNumberInput from '../../components/common/PhoneNumberInput';
import Input from '../../components/common/Input';
import Button from '../../components/common/Button';
import ServerStatusBanner from '../../components/common/ServerStatusBanner';
import { useAuthStore } from '../../stores/auth.store';
import { useConnectivityStore } from '../../stores/connectivity.store';
import { useThemeStore } from '../../stores/theme.store';

export default function ForgotPasswordScreen({ navigation }) {
  const { colors: themeColors, mode } = useThemeStore();
  const isDark = mode === 'dark';

  const {
    requestPasswordReset,
    verifyResetOtp,
    resetPassword,
    isLoading,
    error: storeError,
  } = useAuthStore();
  const serverStatus = useConnectivityStore((s) => s.status);
  const setOfflineFromError = useConnectivityStore((s) => s.setOfflineFromError);

  const [step, setStep] = useState(1); // 1: Phone, 2: OTP, 3: New Password
  const [phoneNumber, setPhoneNumber] = useState('');
  const [otp, setOtp] = useState('');
  const [devOtpHint, setDevOtpHint] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [localError, setLocalError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const handleRequestOtp = async () => {
    if (serverStatus === 'offline') {
      return;
    }
    setLocalError('');
    const digits = String(phoneNumber || '').replace(/\D/g, '');
    if (digits.length < 9) {
      setLocalError('Please enter a valid phone number');
      return;
    }
    try {
      const res = await requestPasswordReset(phoneNumber);
      if (res?.devOtp) setDevOtpHint(String(res.devOtp));
      if (res?.phoneNumber) setPhoneNumber(res.phoneNumber);
      setStep(2);
    } catch (err) {
      if (err?.code === 'SERVER_UNREACHABLE') {
        setOfflineFromError(err.message);
      }
      setLocalError(err?.message || 'Unable to send OTP to this phone number');
    }
  };

  const handleVerifyOtp = async () => {
    setLocalError('');
    if (!otp || otp.trim().length !== 6) {
      setLocalError('Please enter the 6-digit OTP code');
      return;
    }
    try {
      const res = await verifyResetOtp(phoneNumber, otp.trim());
      if (res?.resetToken) {
        setResetToken(res.resetToken);
        setStep(3);
      }
    } catch (err) {
      setLocalError(err?.message || 'Invalid or expired OTP code');
    }
  };

  const handleResetPassword = async () => {
    setLocalError('');
    if (!newPassword || newPassword.length < 8) {
      setLocalError('Password must be at least 8 characters');
      return;
    }
    if (!/[A-Z]/.test(newPassword) || !/[!@#$%^&*(),.?":{}|<>_~`\-+=\\[\]\\/]/.test(newPassword)) {
      setLocalError('Password must include at least 1 uppercase letter and 1 special character');
      return;
    }
    if (newPassword !== confirmPassword) {
      setLocalError('Passwords do not match');
      return;
    }

    try {
      await resetPassword(resetToken, newPassword);
      setSuccessMsg('Password updated! Redirecting to login...');
      navigation.navigate('Login');
    } catch (err) {
      setLocalError(err?.message || 'Failed to reset password');
    }
  };

  const bg = themeColors?.background || (isDark ? '#0D1B2A' : '#F0F6FF');
  const cardBg = themeColors?.card || (isDark ? '#1E293B' : '#FFFFFF');
  const textColor = themeColors?.text || (isDark ? '#FFFFFF' : '#0F172A');
  const mutedColor = themeColors?.textMuted || (isDark ? '#94A3B8' : '#64748B');
  const borderColor = themeColors?.border || (isDark ? '#334155' : '#DCE8F6');

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: bg }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
      <View style={[styles.card, { backgroundColor: cardBg, borderColor }]}>
        <ServerStatusBanner />
        <Text style={[styles.title, { color: textColor }]}>Reset Password</Text>
        <Text style={[styles.subtitle, { color: mutedColor }]}>
          {step === 1 && 'Enter the phone number linked to your account to receive an SMS OTP.'}
          {step === 2 && `Enter the 6-digit verification code sent to ${phoneNumber}.`}
          {step === 3 && 'Create a strong new password for your Nomadix account.'}
        </Text>

        {/* Step Indicator */}
        <View style={styles.stepRow}>
          {[1, 2, 3].map((s) => (
            <View
              key={s}
              style={[
                styles.stepPill,
                {
                  backgroundColor:
                    s <= step
                      ? isDark
                        ? '#FFFFFF'
                        : '#0E1B2C'
                      : isDark
                        ? '#334155'
                        : '#E2E8F0',
                },
              ]}
            />
          ))}
        </View>

        {step === 1 && (
          <View>
            <PhoneNumberInput
              label="Phone Number"
              value={phoneNumber}
              onChangeText={(val) => {
                setPhoneNumber(val);
                if (localError) setLocalError('');
              }}
              error={localError}
            />
            <Button
              testID="fp-request-otp-btn"
              title="Send Verification Code"
              onPress={handleRequestOtp}
              loading={isLoading}
            />
          </View>
        )}

        {step === 2 && (
          <View>
            <View style={styles.devBanner}>
              <Text style={styles.devBannerText}>
                Default Verification Code: {devOtpHint || '123456'} (SMS API pending)
              </Text>
            </View>
            <Input
              testID="fp-otp-input"
              label="6-Digit OTP Code"
              placeholder="Enter 6-digit code"
              value={otp}
              onChangeText={(val) => {
                setOtp(val.replace(/\D/g, '').slice(0, 6));
                if (localError) setLocalError('');
              }}
              keyboardType="number-pad"
              error={localError}
            />
            <Button
              testID="fp-verify-otp-btn"
              title="Verify Code"
              onPress={handleVerifyOtp}
              loading={isLoading}
            />
            <TouchableOpacity
              style={styles.secondaryLink}
              onPress={() => {
                setStep(1);
                setOtp('');
                setLocalError('');
              }}
            >
              <Text style={[styles.secondaryLinkText, { color: mutedColor }]}>
                Change phone number
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {step === 3 && (
          <View>
            <Input
              testID="fp-new-password-input"
              label="New Password"
              placeholder="Min 8 chars, 1 uppercase, 1 special"
              value={newPassword}
              onChangeText={(val) => {
                setNewPassword(val);
                if (localError) setLocalError('');
              }}
              secureTextEntry
            />
            <Input
              testID="fp-confirm-password-input"
              label="Confirm New Password"
              placeholder="Re-enter your new password"
              value={confirmPassword}
              onChangeText={(val) => {
                setConfirmPassword(val);
                if (localError) setLocalError('');
              }}
              secureTextEntry
              error={localError}
            />
            <Button
              testID="fp-submit-reset-btn"
              title="Update Password"
              onPress={handleResetPassword}
              loading={isLoading}
            />
          </View>
        )}

        {storeError && !localError ? (
          <Text style={styles.errorText}>{storeError}</Text>
        ) : null}
        {successMsg ? <Text style={styles.successText}>{successMsg}</Text> : null}

        <TouchableOpacity
          testID="fp-back-login-btn"
          accessibilityRole="button"
          accessibilityLabel="Back to Sign In"
          style={styles.backBtn}
          onPress={() => navigation.navigate('Login')}
        >
          <Text style={[styles.backBtnText, { color: textColor }]}>
            ← Back to Sign In
          </Text>
        </TouchableOpacity>
      </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 22,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 16,
  },
  stepRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 20,
  },
  stepPill: {
    flex: 1,
    height: 4,
    borderRadius: 2,
  },
  devBanner: {
    backgroundColor: '#FEF3C7',
    borderRadius: 10,
    padding: 10,
    marginBottom: 12,
  },
  devBannerText: {
    color: '#92400E',
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
  },
  secondaryLink: {
    marginTop: 12,
    alignItems: 'center',
  },
  secondaryLinkText: {
    fontSize: 13,
    fontWeight: '600',
  },
  errorText: {
    color: '#EF4444',
    fontSize: 13,
    marginTop: 10,
    textAlign: 'center',
  },
  successText: {
    color: '#10B981',
    fontSize: 13,
    fontWeight: '600',
    marginTop: 10,
    textAlign: 'center',
  },
  backBtn: {
    marginTop: 18,
    alignItems: 'center',
  },
  backBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
});
