import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import ForgotPasswordScreen from '../../src/screens/auth/ForgotPasswordScreen';
import { useAuthStore } from '../../src/stores/auth.store';

describe('Phase 4 TDD RED: ForgotPasswordScreen (Phone OTP Reset Flow)', () => {
  const mockNavigation = { navigate: jest.fn(), goBack: jest.fn() };

  beforeEach(() => {
    jest.clearAllMocks();
    useAuthStore.setState({
      isLoading: false,
      error: null,
      requestPasswordReset: jest.fn(async () => ({
        phoneNumber: '+84912345678',
        devOtp: '654321',
        expiresInSeconds: 300,
      })),
      verifyResetOtp: jest.fn(async () => ({
        resetToken: 'reset-tok-1234567890abcdef',
      })),
      resetPassword: jest.fn(async () => ({
        message: 'Password updated successfully',
      })),
    });
  });

  test('RED-FP-01: Completes 3-step phone password reset (Phone -> OTP -> New Password)', async () => {
    const { getByTestId, findByTestId } = render(
      <ForgotPasswordScreen navigation={mockNavigation} />
    );

    // Step 1: Enter phone with +84
    fireEvent.changeText(getByTestId('phone-number-text-input'), '+84912345678');
    fireEvent.press(getByTestId('fp-request-otp-btn'));

    // Step 2: Enter OTP
    const otpInput = await findByTestId('fp-otp-input');
    fireEvent.changeText(otpInput, '654321');
    fireEvent.press(getByTestId('fp-verify-otp-btn'));

    // Step 3: Set new password
    const newPwdInput = await findByTestId('fp-new-password-input');
    const confirmPwdInput = getByTestId('fp-confirm-password-input');
    fireEvent.changeText(newPwdInput, 'StrongPass1!');
    fireEvent.changeText(confirmPwdInput, 'StrongPass1!');
    fireEvent.press(getByTestId('fp-submit-reset-btn'));

    await waitFor(() => {
      expect(useAuthStore.getState().resetPassword).toHaveBeenCalledWith(
        'reset-tok-1234567890abcdef',
        'StrongPass1!'
      );
      expect(mockNavigation.navigate).toHaveBeenCalledWith('Login');
    });
  });
});
