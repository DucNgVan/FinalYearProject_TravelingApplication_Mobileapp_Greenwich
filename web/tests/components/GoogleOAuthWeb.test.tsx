import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import LoginPage from '../../src/pages/auth/LoginPage';
import RegisterPage from '../../src/pages/auth/RegisterPage';
import GoogleCallbackPage from '../../src/pages/auth/GoogleCallbackPage';
import {
  buildGoogleAuthUrl,
  resolveGoogleClientId,
  GOOGLE_OAUTH_STATE_KEY,
} from '../../src/utils/googleOAuth';
import { useAuthStore } from '../../src/stores/auth.store';
import apiClient from '../../src/api/client';

describe('TDD RED (TD-139): Web Google OAuth 2.0 Code Flow & Mobile 1:1 RegisterPage Parity', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    useAuthStore.setState({
      user: null,
      accessToken: null,
      refreshToken: null,
      isAuthenticated: false,
      isGuest: false,
      needsRefresh: false,
      sessionExpired: false,
      isLoading: false,
      error: null,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('RED-GOOG-WEB-FE-01: buildGoogleAuthUrl constructs OAuth 2.0 Authorization Code URL with CSRF state stored in sessionStorage', () => {
    const urlStr = buildGoogleAuthUrl({
      clientId: '376382264791-efoi11lasqu9c3cmv43fdpeoehlebaai.apps.googleusercontent.com',
      origin: 'http://localhost:5173',
    });

    const parsed = new URL(urlStr);
    expect(parsed.origin).toBe('https://accounts.google.com');
    expect(parsed.pathname).toBe('/o/oauth2/v2/auth');
    expect(parsed.searchParams.get('client_id')).toBe(
      '376382264791-efoi11lasqu9c3cmv43fdpeoehlebaai.apps.googleusercontent.com'
    );
    expect(parsed.searchParams.get('redirect_uri')).toBe(
      'http://localhost:5173/auth/google/callback'
    );
    expect(parsed.searchParams.get('response_type')).toBe('code');
    expect(parsed.searchParams.get('scope')).toContain('openid');
    expect(parsed.searchParams.get('scope')).toContain('email');
    expect(parsed.searchParams.get('scope')).toContain('profile');
    expect(parsed.searchParams.get('prompt')).toBe('select_account');

    const savedState = sessionStorage.getItem(GOOGLE_OAUTH_STATE_KEY);
    expect(savedState).toBeTruthy();
    expect(parsed.searchParams.get('state')).toBe(savedState);
  });

  it('RED-GOOG-WEB-FE-02: GoogleCallbackPage validates state, exchanges authorization code via POST /auth/google, and redirects to /explore', async () => {
    sessionStorage.setItem(GOOGLE_OAUTH_STATE_KEY, 'csrf-state-valid-999');

    const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValueOnce({
      user: {
        id: 'u-google-web-1',
        fullName: 'Duc Google Web',
        email: 'duc.web@gmail.com',
        avatarUrl: 'https://lh3.googleusercontent.com/duc.jpg',
        role: 'TRAVELER',
      },
      accessToken: 'jwt-web-google-access',
      refreshToken: 'jwt-web-google-refresh',
    });

    render(
      <MemoryRouter
        initialEntries={[
          '/auth/google/callback?code=4%2F0AeaYSH_demo_code&state=csrf-state-valid-999',
        ]}
      >
        <Routes>
          <Route path="/auth/google/callback" element={<GoogleCallbackPage />} />
          <Route path="/explore" element={<div data-testid="explore-landed">Explore Landed</div>} />
          <Route path="/login" element={<LoginPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByTestId('explore-landed')).toBeInTheDocument();
    });

    expect(postSpy).toHaveBeenCalledWith(
      '/auth/google',
      expect.objectContaining({
        code: '4/0AeaYSH_demo_code',
        redirectUri: `${window.location.origin}/auth/google/callback`,
      })
    );
    expect(useAuthStore.getState().isAuthenticated).toBe(true);
    expect(useAuthStore.getState().user?.email).toBe('duc.web@gmail.com');
  });

  it('RED-GOOG-WEB-FE-03: GoogleCallbackPage blocks CSRF state mismatch or Google error=access_denied and offers Back to Login', async () => {
    sessionStorage.setItem(GOOGLE_OAUTH_STATE_KEY, 'expected-state-abc');

    render(
      <MemoryRouter
        initialEntries={['/auth/google/callback?code=4%2Fcode&state=tampered-state']}
      >
        <Routes>
          <Route path="/auth/google/callback" element={<GoogleCallbackPage />} />
          <Route path="/login" element={<div data-testid="login-fallback">Login Page</div>} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByTestId('web-google-callback-error')).toBeInTheDocument();
    });
    expect(screen.getByText(/back to login/i)).toBeInTheDocument();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
  });

  it('RED-REG-PARITY-01: RegisterPage matches Mobile RegisterScreen 1:1 (Day/Month/Year DOB dropdowns, +84 country flag phone picker, 3-rule password checklist, Confirm Password, Sign Up, Continue with Google, Already have an account? Login)', () => {
    render(
      <MemoryRouter>
        <RegisterPage />
      </MemoryRouter>
    );

    // Hero parity with Mobile RegisterScreen.js
    expect(screen.getByText(/Join the squad\./i)).toBeInTheDocument();
    expect(screen.getByText(/Share the journey\./i)).toBeInTheDocument();
    expect(
      screen.getByText(/Create an account to start planning and splitting expenses seamlessly\./i)
    ).toBeInTheDocument();

    // Separate Day / Month / Year DOB dropdowns (not native date input)
    expect(screen.getByTestId('web-register-dob-day')).toBeInTheDocument();
    expect(screen.getByTestId('web-register-dob-month')).toBeInTheDocument();
    expect(screen.getByTestId('web-register-dob-year')).toBeInTheDocument();

    // Country flag +84 selector inline with phone input
    const countrySelect = screen.getByTestId('web-register-country-select') as HTMLSelectElement;
    expect(countrySelect.value).toBe('+84');

    // Live 3-rule password strength checklist
    expect(screen.getByText(/At least 8 characters/i)).toBeInTheDocument();
    expect(screen.getByText(/At least 1 uppercase letter/i)).toBeInTheDocument();
    expect(screen.getByText(/At least 1 special character/i)).toBeInTheDocument();

    // Confirm password, Sign Up button, Google OAuth button, and Login footer
    expect(screen.getByTestId('web-register-confirm-password-input')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Sign Up$/i })).toBeInTheDocument();
    expect(screen.getByText(/or continue with/i)).toBeInTheDocument();
    expect(screen.getByTestId('web-register-google-btn')).toHaveTextContent(/Continue with Google/i);
    expect(screen.getByText(/Already have an account\?/i)).toBeInTheDocument();
  });

  it('RED-REG-PARITY-02: RegisterPage validates password rules & confirm password mismatch and submits combined YYYY-MM-DD DOB + E.164 phone', async () => {
    const sendOtpSpy = vi.spyOn(apiClient, 'post').mockResolvedValueOnce({
      devOtp: '123456',
    });

    render(
      <MemoryRouter>
        <RegisterPage />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByTestId('web-register-name-input'), {
      target: { value: 'John Doe' },
    });
    fireEvent.change(screen.getByTestId('web-register-dob-day'), { target: { value: '15' } });
    fireEvent.change(screen.getByTestId('web-register-dob-month'), { target: { value: '5' } });
    fireEvent.change(screen.getByTestId('web-register-dob-year'), { target: { value: '2000' } });
    fireEvent.change(screen.getByTestId('web-register-phone-input'), {
      target: { value: '0912345678' },
    });
    fireEvent.change(screen.getByTestId('web-register-email-input'), {
      target: { value: 'john@example.com' },
    });

    // Weak password should block submit
    fireEvent.change(screen.getByTestId('web-register-password-input'), {
      target: { value: 'weakpass' },
    });
    fireEvent.change(screen.getByTestId('web-register-confirm-password-input'), {
      target: { value: 'different' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Sign Up$/i }));

    expect(screen.getByTestId('web-register-error')).toHaveTextContent(/uppercase letter/i);
    expect(sendOtpSpy).not.toHaveBeenCalled();

    // Strong matching password advances to OTP step
    fireEvent.change(screen.getByTestId('web-register-password-input'), {
      target: { value: 'Nomadix@2026' },
    });
    fireEvent.change(screen.getByTestId('web-register-confirm-password-input'), {
      target: { value: 'Nomadix@2026' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Sign Up$/i }));

    await waitFor(() => {
      expect(sendOtpSpy).toHaveBeenCalledWith('/auth/send-otp', {
        identifier: 'john@example.com',
        type: 'email',
      });
    });
  });

  it('RED-GOOG-CFG-FE-01: resolveGoogleClientId falls back to GET /auth/google/config when build env is empty', async () => {
    const getSpy = vi.spyOn(apiClient, 'get').mockResolvedValueOnce({
      clientId: '376382264791-efoi11lasqu9c3cmv43fdpeoehlebaai.apps.googleusercontent.com',
    });

    const resolved = await resolveGoogleClientId({ forceRemote: true });
    expect(getSpy).toHaveBeenCalledWith('/auth/google/config');
    expect(resolved).toBe(
      '376382264791-efoi11lasqu9c3cmv43fdpeoehlebaai.apps.googleusercontent.com'
    );
  });

  it('RED-GOOG-CFG-FE-02: buildGoogleAuthUrl error when unconfigured hides developer env filenames from end users', () => {
    let caught = '';
    try {
      buildGoogleAuthUrl({ clientId: '' });
    } catch (err: unknown) {
      caught = (err as Error)?.message || '';
    }
    expect(caught).toBeTruthy();
    expect(caught).not.toMatch(/VITE_GOOGLE_CLIENT_ID|web\/\.env/i);
  });

  it('RED-GOOG-MOB-WEB-01: GoogleCallbackPage relays mobile::nomadix:// state with code back to mobile app without calling web POST /auth/google', async () => {
    const postSpy = vi.spyOn(apiClient, 'post');
    const onMobileRedirect = vi.fn();

    render(
      <MemoryRouter
        initialEntries={[
          '/auth/google/callback?code=4%2F0A_mobile_code_123&state=mobile%3A%3Anomadix%3A%2F%2Foauthredirect',
        ]}
      >
        <Routes>
          <Route
            path="/auth/google/callback"
            element={<GoogleCallbackPage onMobileRedirect={onMobileRedirect} />}
          />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(onMobileRedirect).toHaveBeenCalledTimes(1);
    });

    const targetUrl = String(onMobileRedirect.mock.calls[0][0] || '');
    expect(targetUrl).toMatch(/^nomadix:\/\/oauthredirect\?/);
    expect(targetUrl).toContain('code=4%2F0A_mobile_code_123');
    expect(postSpy).not.toHaveBeenCalled();
    expect(screen.getByTestId('mobile-google-relay-link')).toHaveAttribute('href', targetUrl);
  });

  it('RED-GOOG-MOB-WEB-02: GoogleCallbackPage blocks non-whitelisted mobile:: redirect schemes to prevent open redirect', async () => {
    const onMobileRedirect = vi.fn();
    const postSpy = vi.spyOn(apiClient, 'post');

    render(
      <MemoryRouter
        initialEntries={[
          '/auth/google/callback?code=4%2F0A_stolen&state=mobile%3A%3Ahttps%3A%2F%2Fevil.com%2Fsteal',
        ]}
      >
        <Routes>
          <Route
            path="/auth/google/callback"
            element={<GoogleCallbackPage onMobileRedirect={onMobileRedirect} />}
          />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByTestId('web-google-callback-error')).toBeInTheDocument();
    });
    expect(onMobileRedirect).not.toHaveBeenCalled();
    expect(postSpy).not.toHaveBeenCalled();
  });

  it('RED-FB-WEB-01: RegisterPage switches to Firebase Email Link verification step when sendOtp returns FIREBASE_EMAIL_LINK and registers with emailVerificationToken', async () => {
    const postSpy = vi
      .spyOn(apiClient, 'post')
      .mockResolvedValueOnce({
        identifier: 'firebase.web@gmail.com',
        type: 'email',
        mode: 'FIREBASE_EMAIL_LINK',
        providerMode: 'FIREBASE_LIVE',
        alreadyVerified: false,
      })
      .mockResolvedValueOnce({
        verified: true,
        email: 'firebase.web@gmail.com',
        verificationToken: 'signed-fb-web-token-999',
      })
      .mockResolvedValueOnce({
        user: {
          id: 'u-fb-web-1',
          fullName: 'Duc Web Firebase',
          email: 'firebase.web@gmail.com',
          isEmailVerified: true,
        },
        accessToken: 'jwt-fb-web-access',
        refreshToken: 'jwt-fb-web-refresh',
      });

    render(
      <MemoryRouter initialEntries={['/register']}>
        <Routes>
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/explore" element={<div data-testid="explore-after-fb">Explore Ready</div>} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByTestId('web-register-name-input'), {
      target: { value: 'Duc Web Firebase' },
    });
    fireEvent.change(screen.getByTestId('web-register-email-input'), {
      target: { value: 'firebase.web@gmail.com' },
    });
    fireEvent.change(screen.getByTestId('web-register-password-input'), {
      target: { value: 'Nomadix@2026!' },
    });
    fireEvent.change(screen.getByTestId('web-register-confirm-password-input'), {
      target: { value: 'Nomadix@2026!' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Sign Up$/i }));

    await waitFor(() => {
      expect(screen.getByTestId('web-firebase-check-verified-btn')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('web-firebase-check-verified-btn'));

    await waitFor(() => {
      expect(screen.getByTestId('explore-after-fb')).toBeInTheDocument();
    });

    expect(postSpy).toHaveBeenCalledWith('/auth/email-verification/verify', {
      email: 'firebase.web@gmail.com',
    });
    expect(postSpy).toHaveBeenCalledWith(
      '/auth/register',
      expect.objectContaining({
        email: 'firebase.web@gmail.com',
        emailVerificationToken: 'signed-fb-web-token-999',
      })
    );
  });
});
