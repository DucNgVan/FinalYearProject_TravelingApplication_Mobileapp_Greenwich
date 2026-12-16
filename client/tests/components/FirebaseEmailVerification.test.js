import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';
import RegisterScreen from '../../src/screens/auth/RegisterScreen';
import { useAuthStore } from '../../src/stores/auth.store';

jest.mock('../../src/stores/auth.store');

describe('TDD RED (TD-152): Mobile Firebase Email Verification Flow on RegisterScreen', () => {
  const mockSendOtp = jest.fn();
  const mockVerifyFirebaseEmail = jest.fn();
  const mockRegister = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    useAuthStore.mockReturnValue({
      register: mockRegister,
      sendOtp: mockSendOtp,
      verifyFirebaseEmail: mockVerifyFirebaseEmail,
      loginWithGoogle: jest.fn(),
      isLoading: false,
      error: null,
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('RED-FB-MOB-01: RegisterScreen enters Firebase Email Link modal (no 123456 demo alert), verifies via verifyFirebaseEmail, and registers with emailVerificationToken', async () => {
    mockSendOtp.mockResolvedValueOnce({
      identifier: 'firebase.mobile@gmail.com',
      type: 'email',
      mode: 'FIREBASE_EMAIL_LINK',
      providerMode: 'FIREBASE_LIVE',
      alreadyVerified: false,
      cooldownSeconds: 60,
    });
    mockVerifyFirebaseEmail.mockResolvedValueOnce({
      verified: true,
      email: 'firebase.mobile@gmail.com',
      verificationToken: 'signed-fb-token-mob-123',
    });
    mockRegister.mockResolvedValueOnce({
      user: { id: 'u-fb-1', email: 'firebase.mobile@gmail.com', isEmailVerified: true },
    });

    const { getByPlaceholderText, getByText, getByTestId, queryByText } = render(
      <RegisterScreen />
    );

    fireEvent.changeText(getByPlaceholderText(/họ và tên|full name/i), 'Duc Firebase');
    fireEvent.changeText(getByPlaceholderText(/email/i), 'firebase.mobile@gmail.com');
    fireEvent.changeText(getByPlaceholderText(/mật khẩu|password/i), 'Nomadix@2026!');
    fireEvent.changeText(getByTestId('confirm-password-input'), 'Nomadix@2026!');
    fireEvent.press(getByText(/sign up|đăng ký|register/i));

    // Must NOT show fake 123456 demo OTP alert
    await waitFor(() => {
      expect(getByTestId('firebase-check-verified-btn')).toBeTruthy();
    });
    expect(Alert.alert).not.toHaveBeenCalledWith(
      expect.stringMatching(/demo otp/i),
      expect.any(String),
      expect.anything()
    );
    expect(queryByText(/123456/)).toBeNull();

    // User clicks link in Gmail, then taps "I've Verified My Email"
    fireEvent.press(getByTestId('firebase-check-verified-btn'));

    await waitFor(() => {
      expect(mockVerifyFirebaseEmail).toHaveBeenCalledWith('firebase.mobile@gmail.com');
      expect(mockRegister).toHaveBeenCalledWith(
        expect.objectContaining({
          fullName: 'Duc Firebase',
          email: 'firebase.mobile@gmail.com',
          password: 'Nomadix@2026!',
          emailVerificationToken: 'signed-fb-token-mob-123',
        })
      );
    });
  });
});
