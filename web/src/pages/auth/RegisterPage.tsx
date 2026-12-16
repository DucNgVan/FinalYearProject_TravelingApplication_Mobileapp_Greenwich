import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Circle, Eye, EyeOff } from 'lucide-react';
import { useAuthStore } from '../../stores/auth.store';
import ServerStatusBanner from '../../components/common/ServerStatusBanner';
import { launchGoogleOAuth } from '../../utils/googleOAuth';

const HERO_BG_URL =
  'https://images.unsplash.com/photo-1528127269322-539801943592?q=80&w=1400&auto=format&fit=crop';

const COUNTRY_CODES = [
  { code: 'VN', name: 'Vietnam', dialCode: '+84', flag: '🇻🇳' },
  { code: 'US', name: 'United States', dialCode: '+1', flag: '🇺🇸' },
  { code: 'GB', name: 'United Kingdom', dialCode: '+44', flag: '🇬🇧' },
  { code: 'JP', name: 'Japan', dialCode: '+81', flag: '🇯🇵' },
  { code: 'KR', name: 'South Korea', dialCode: '+82', flag: '🇰🇷' },
  { code: 'SG', name: 'Singapore', dialCode: '+65', flag: '🇸🇬' },
  { code: 'TH', name: 'Thailand', dialCode: '+66', flag: '🇹🇭' },
  { code: 'AU', name: 'Australia', dialCode: '+61', flag: '🇦🇺' },
  { code: 'FR', name: 'France', dialCode: '+33', flag: '🇫🇷' },
  { code: 'DE', name: 'Germany', dialCode: '+49', flag: '🇩🇪' },
  { code: 'CN', name: 'China', dialCode: '+86', flag: '🇨🇳' },
  { code: 'TW', name: 'Taiwan', dialCode: '+886', flag: '🇹🇼' },
  { code: 'HK', name: 'Hong Kong', dialCode: '+852', flag: '🇭🇰' },
  { code: 'MY', name: 'Malaysia', dialCode: '+60', flag: '🇲🇾' },
  { code: 'ID', name: 'Indonesia', dialCode: '+62', flag: '🇮🇩' },
  { code: 'PH', name: 'Philippines', dialCode: '+63', flag: '🇵🇭' },
  { code: 'IN', name: 'India', dialCode: '+91', flag: '🇮🇳' },
  { code: 'CA', name: 'Canada', dialCode: '+1', flag: '🇨🇦' },
  { code: 'IT', name: 'Italy', dialCode: '+39', flag: '🇮🇹' },
  { code: 'ES', name: 'Spain', dialCode: '+34', flag: '🇪🇸' },
  { code: 'NL', name: 'Netherlands', dialCode: '+31', flag: '🇳🇱' },
  { code: 'CH', name: 'Switzerland', dialCode: '+41', flag: '🇨🇭' },
  { code: 'NZ', name: 'New Zealand', dialCode: '+64', flag: '🇳🇿' },
  { code: 'AE', name: 'UAE', dialCode: '+971', flag: '🇦🇪' },
  { code: 'LA', name: 'Laos', dialCode: '+856', flag: '🇱🇦' },
  { code: 'KH', name: 'Cambodia', dialCode: '+855', flag: '🇰🇭' },
];

const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);
const MONTHS = [
  { value: 1, label: 'January' },
  { value: 2, label: 'February' },
  { value: 3, label: 'March' },
  { value: 4, label: 'April' },
  { value: 5, label: 'May' },
  { value: 6, label: 'June' },
  { value: 7, label: 'July' },
  { value: 8, label: 'August' },
  { value: 9, label: 'September' },
  { value: 10, label: 'October' },
  { value: 11, label: 'November' },
  { value: 12, label: 'December' },
];
const CURRENT_YEAR = new Date().getFullYear();
const YEARS = Array.from({ length: 80 }, (_, i) => CURRENT_YEAR - 10 - i);

const SPECIAL_REGEX = /[!@#$%^&*(),.?":{}|<>_~`\-+=\\[\]\\/]/;

export default function RegisterPage() {
  const { register, sendOtp, verifyOtp, verifyFirebaseEmail, isLoading, error, clearError } =
    useAuthStore();
  const [fullName, setFullName] = useState('');
  const [dobDay, setDobDay] = useState('');
  const [dobMonth, setDobMonth] = useState('');
  const [dobYear, setDobYear] = useState('');
  const [dialCode, setDialCode] = useState('+84');
  const [phoneLocal, setPhoneLocal] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [showConfirmPass, setShowConfirmPass] = useState(false);

  const [otpStep, setOtpStep] = useState(false);
  const [verificationMode, setVerificationMode] = useState<'OTP' | 'FIREBASE_EMAIL_LINK'>('OTP');
  const [otpCode, setOtpCode] = useState('');
  const [devOtpHint, setDevOtpHint] = useState('123456');
  const [resendNotice, setResendNotice] = useState('');
  const [localError, setLocalError] = useState('');
  const navigate = useNavigate();

  // Password Strength Criteria matching Mobile RegisterScreen.js
  const hasLength = password.length >= 8;
  const hasUppercase = /[A-Z]/.test(password);
  const hasSpecial = SPECIAL_REGEX.test(password);

  const combinedDob = useMemo(() => {
    if (!dobDay || !dobMonth || !dobYear) return undefined;
    return `${dobYear}-${String(dobMonth).padStart(2, '0')}-${String(dobDay).padStart(2, '0')}`;
  }, [dobDay, dobMonth, dobYear]);

  const combinedPhone = useMemo(() => {
    const raw = phoneLocal.trim();
    if (!raw) return undefined;
    if (raw.startsWith('+')) return raw.replace(/\s+/g, '');
    const digits = raw.replace(/\D/g, '').replace(/^0+/, '');
    if (!digits) return undefined;
    return `${dialCode}${digits}`;
  }, [dialCode, phoneLocal]);

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError('');
    clearError();

    if (fullName.trim().length < 2) {
      setLocalError('Full name must be at least 2 characters.');
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email.trim())) {
      setLocalError('Please enter a valid email address.');
      return;
    }

    if (!hasLength) {
      setLocalError('Password must be at least 8 characters.');
      return;
    }
    if (!hasUppercase) {
      setLocalError('Password must contain at least 1 uppercase letter.');
      return;
    }
    if (!hasSpecial) {
      setLocalError('Password must contain at least 1 special character.');
      return;
    }
    if (!confirmPassword || confirmPassword !== password) {
      setLocalError('Passwords do not match.');
      return;
    }

    try {
      const res = (await sendOtp(email.trim(), 'email')) as
        | { devOtp?: string; mode?: string }
        | undefined;
      if (res?.mode === 'FIREBASE_EMAIL_LINK') {
        setVerificationMode('FIREBASE_EMAIL_LINK');
        setResendNotice('');
      } else {
        setVerificationMode('OTP');
        if (res?.devOtp) setDevOtpHint(res.devOtp);
      }
      setOtpStep(true);
    } catch (err: unknown) {
      setLocalError((err as Error)?.message || 'Could not send verification email');
    }
  };

  const handleVerifyFirebaseEmail = async () => {
    setLocalError('');
    setResendNotice('');
    clearError();
    try {
      const verifyRes = await verifyFirebaseEmail(email.trim());
      await register({
        fullName: fullName.trim(),
        email: email.trim(),
        password,
        phoneNumber: combinedPhone,
        dateOfBirth: combinedDob,
        emailVerificationToken: verifyRes.verificationToken,
      });
      navigate('/explore');
    } catch (err: unknown) {
      setLocalError(
        (err as Error)?.message ||
          'Email has not been verified yet. Please click the verification link in your inbox first.'
      );
    }
  };

  const handleResendFirebaseEmail = async () => {
    setLocalError('');
    setResendNotice('');
    try {
      await sendOtp(email.trim(), 'email');
      setResendNotice(`Verification link resent to ${email.trim()}.`);
    } catch (err: unknown) {
      setLocalError((err as Error)?.message || 'Please wait before resending.');
    }
  };

  const handleCompleteRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError('');
    clearError();
    try {
      await verifyOtp(email.trim(), otpCode.trim());
      await register({
        fullName: fullName.trim(),
        email: email.trim(),
        password,
        phoneNumber: combinedPhone,
        dateOfBirth: combinedDob,
        otp: otpCode.trim(),
      });
      navigate('/explore');
    } catch (err: unknown) {
      setLocalError((err as Error)?.message || 'Verification failed');
    }
  };

  const handleGoogleSignUp = async () => {
    setLocalError('');
    try {
      await launchGoogleOAuth();
    } catch (err: unknown) {
      setLocalError(
        (err as Error)?.message ||
          'Google Sign-In is temporarily unavailable. Please try again later.'
      );
    }
  };

  const displayError = localError || error;

  const selectClass =
    'w-full h-11 px-3 rounded-2xl border border-slate-200 dark:border-[#2A2D35] bg-[#F8FAFC] dark:bg-[#121316] text-xs font-semibold text-[#0F172A] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0F172A]/20 dark:focus:ring-white/25';

  const inputClass =
    'w-full h-11 px-4 rounded-2xl border border-slate-200 dark:border-[#2A2D35] bg-[#F8FAFC] dark:bg-[#121316] text-sm text-[#0F172A] dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0F172A]/20 dark:focus:ring-white/25';

  return (
    <div className="min-h-screen relative flex flex-col bg-[#0F172A] overflow-hidden">
      {/* Full-Bleed Scenic Hero Background — 1:1 with Mobile RegisterScreen.js */}
      <img
        src={HERO_BG_URL}
        alt="Nomadix Scenic Landscape"
        className="absolute inset-0 w-full h-full object-cover"
      />
      <div className="absolute inset-0 bg-[#0F172A]/85" />

      <div className="relative z-10 flex-1 flex flex-col justify-between lg:justify-center">
        <div className="w-full max-w-6xl mx-auto flex-1 lg:flex-none flex flex-col justify-between lg:grid lg:grid-cols-12 lg:items-center lg:gap-12 lg:px-10 lg:py-8">
          {/* Hero Section matching Mobile RegisterScreen.js */}
          <div className="px-6 pt-10 pb-5 lg:p-0 lg:col-span-5 space-y-5">
            <div className="w-12 h-12 rounded-2xl bg-white text-[#0F172A] flex items-center justify-center font-black text-2xl shadow-lg">
              N
            </div>

            <div className="space-y-0.5">
              <h1 className="text-[34px] lg:text-[48px] font-black text-white tracking-tight leading-[1.12]">
                <span className="block">Join the squad.</span>
                <span className="block">Share the journey.</span>
              </h1>
              <p className="text-[13px] lg:text-base font-medium text-slate-300 pt-3 max-w-sm leading-relaxed">
                Create an account to start planning and splitting expenses seamlessly.
              </p>
            </div>
          </div>

          {/* Form Card — Bottom Sheet on Mobile Web, Elevated Card on Desktop */}
          <div className="lg:col-span-7 w-full lg:max-w-[460px] lg:ml-auto">
            <div className="bg-white dark:bg-[#1C1D21] border border-slate-200/80 dark:border-[#2A2D35] border-b-0 lg:border-b rounded-t-[32px] lg:rounded-[32px] px-6 pt-6 pb-8 lg:p-7 shadow-2xl space-y-3.5">
              <ServerStatusBanner />

              {displayError && (
                <div
                  data-testid="web-register-error"
                  className="rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 px-3.5 py-2.5 text-xs font-semibold text-red-700 dark:text-red-300 text-center"
                >
                  {displayError}
                </div>
              )}

              {!otpStep ? (
                <>
                  <form onSubmit={handleRequestOtp} className="space-y-3">
                    {/* 1. Full Name */}
                    <div>
                      <label className="block text-xs font-bold mb-1 text-[#0F172A] dark:text-slate-200">
                        Full Name
                      </label>
                      <input
                        data-testid="web-register-name-input"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Full Name (e.g. John Doe)"
                        className={inputClass}
                      />
                    </div>

                    {/* 2. Date of Birth (Day / Month / Year dropdowns matching Mobile DobDropdownPicker) */}
                    <div>
                      <label className="block text-xs font-bold mb-1 text-[#0F172A] dark:text-slate-200">
                        Date of Birth
                      </label>
                      <div className="grid grid-cols-3 gap-2">
                        <select
                          aria-label="Birth Day"
                          data-testid="web-register-dob-day"
                          value={dobDay}
                          onChange={(e) => setDobDay(e.target.value)}
                          className={selectClass}
                        >
                          <option value="">Day</option>
                          {DAYS.map((d) => (
                            <option key={d} value={String(d)}>
                              {String(d).padStart(2, '0')}
                            </option>
                          ))}
                        </select>

                        <select
                          aria-label="Birth Month"
                          data-testid="web-register-dob-month"
                          value={dobMonth}
                          onChange={(e) => setDobMonth(e.target.value)}
                          className={selectClass}
                        >
                          <option value="">Month</option>
                          {MONTHS.map((m) => (
                            <option key={m.value} value={String(m.value)}>
                              {m.label}
                            </option>
                          ))}
                        </select>

                        <select
                          aria-label="Birth Year"
                          data-testid="web-register-dob-year"
                          value={dobYear}
                          onChange={(e) => setDobYear(e.target.value)}
                          className={selectClass}
                        >
                          <option value="">Year</option>
                          {YEARS.map((y) => (
                            <option key={y} value={String(y)}>
                              {y}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* 3. Phone Number with inline Country Flag & Dial Code matching Mobile PhoneNumberInput */}
                    <div>
                      <label className="block text-xs font-bold mb-1 text-[#0F172A] dark:text-slate-200">
                        Phone Number
                      </label>
                      <div className="flex items-center h-11 rounded-2xl border border-slate-200 dark:border-[#2A2D35] bg-[#F8FAFC] dark:bg-[#121316] overflow-hidden focus-within:ring-2 focus-within:ring-[#0F172A]/20 dark:focus-within:ring-white/25">
                        <select
                          aria-label="Country Dial Code"
                          data-testid="web-register-country-select"
                          value={dialCode}
                          onChange={(e) => setDialCode(e.target.value)}
                          className="h-full pl-3 pr-2 bg-transparent border-r border-slate-200 dark:border-[#2A2D35] text-xs font-bold text-[#0F172A] dark:text-white focus:outline-none shrink-0"
                        >
                          {COUNTRY_CODES.map((c) => (
                            <option key={`${c.code}-${c.dialCode}`} value={c.dialCode}>
                              {c.flag} {c.dialCode}
                            </option>
                          ))}
                        </select>
                        <input
                          data-testid="web-register-phone-input"
                          type="tel"
                          value={phoneLocal}
                          onChange={(e) => setPhoneLocal(e.target.value)}
                          placeholder="Phone Number (e.g. +84 912 345 678)"
                          className="flex-1 h-full px-3 bg-transparent text-sm text-[#0F172A] dark:text-white placeholder:text-slate-400 focus:outline-none"
                        />
                      </div>
                    </div>

                    {/* 4. Email Address */}
                    <div>
                      <label className="block text-xs font-bold mb-1 text-[#0F172A] dark:text-slate-200">
                        Email Address
                      </label>
                      <input
                        data-testid="web-register-email-input"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="Enter your email (e.g. alex@example.com)"
                        className={inputClass}
                      />
                    </div>

                    {/* 5. Password + 3-Rule Live Strength Checklist */}
                    <div>
                      <label className="block text-xs font-bold mb-1 text-[#0F172A] dark:text-slate-200">
                        Password
                      </label>
                      <div className="relative">
                        <input
                          data-testid="web-register-password-input"
                          type={showPass ? 'text' : 'password'}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Enter your password (e.g. ••••••••)"
                          className={`${inputClass} pr-10`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPass((v) => !v)}
                          aria-label="Toggle password visibility"
                          className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                        >
                          {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>

                      <div className="mt-2 space-y-1 pl-0.5">
                        {[
                          { met: hasLength, label: 'At least 8 characters' },
                          { met: hasUppercase, label: 'At least 1 uppercase letter' },
                          { met: hasSpecial, label: 'At least 1 special character' },
                        ].map((rule) => (
                          <div
                            key={rule.label}
                            className={`flex items-center gap-1.5 text-[11px] font-medium ${
                              rule.met
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {rule.met ? (
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            ) : (
                              <Circle className="w-3.5 h-3.5 shrink-0" />
                            )}
                            <span>{rule.label}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* 6. Confirm Password */}
                    <div>
                      <label className="block text-xs font-bold mb-1 text-[#0F172A] dark:text-slate-200">
                        Confirm Password
                      </label>
                      <div className="relative">
                        <input
                          data-testid="web-register-confirm-password-input"
                          type={showConfirmPass ? 'text' : 'password'}
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Re-enter to confirm (e.g. ••••••••)"
                          className={`${inputClass} pr-10`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirmPass((v) => !v)}
                          aria-label="Toggle confirm password visibility"
                          className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                        >
                          {showConfirmPass ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    <button
                      type="submit"
                      data-testid="web-register-submit-btn"
                      disabled={isLoading}
                      className="w-full h-12 rounded-[18px] bg-[#0F172A] dark:bg-white text-white dark:text-[#0F172A] font-extrabold text-sm hover:opacity-90 disabled:opacity-60 transition mt-1"
                    >
                      {isLoading ? 'Sending OTP...' : 'Sign Up'}
                    </button>
                  </form>

                  {/* Social Login Divider matching Mobile RegisterScreen.js */}
                  <div className="flex items-center gap-3 py-0.5">
                    <div className="h-px flex-1 bg-slate-200 dark:bg-[#2A2D35]" />
                    <span className="text-[11px] font-semibold text-slate-500">
                      or continue with
                    </span>
                    <div className="h-px flex-1 bg-slate-200 dark:bg-[#2A2D35]" />
                  </div>

                  <button
                    type="button"
                    data-testid="web-register-google-btn"
                    onClick={handleGoogleSignUp}
                    className="w-full h-11 rounded-2xl border border-slate-200 dark:border-[#2A2D35] bg-[#F8FAFC] dark:bg-[#121316] font-bold text-[13px] text-[#1E293B] dark:text-white flex items-center justify-center gap-2 hover:bg-slate-100 dark:hover:bg-[#24262C] transition"
                  >
                    <span className="font-black text-sm text-[#EA4335]">G</span>
                    <span>Continue with Google</span>
                  </button>

                  <p className="pt-1 text-center text-xs text-slate-500 dark:text-slate-400">
                    Already have an account?{' '}
                    <Link
                      to="/login"
                      className="font-extrabold text-[#0F172A] dark:text-white hover:underline"
                    >
                      Login
                    </Link>
                  </p>
                </>
              ) : verificationMode === 'FIREBASE_EMAIL_LINK' ? (
                <div className="space-y-4">
                  <button
                    type="button"
                    onClick={() => setOtpStep(false)}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-[#0F172A] dark:hover:text-white"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Back to Details
                  </button>

                  <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 p-4 space-y-2">
                    <div className="flex items-center gap-2 text-xs font-extrabold text-emerald-900 dark:text-emerald-200">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>Firebase Verification Link Sent</span>
                    </div>
                    <p className="text-xs text-emerald-800 dark:text-emerald-300 leading-relaxed">
                      We sent a real verification email to <strong>{email.trim()}</strong>.
                      <br />
                      1. Open your inbox (or Spam folder) and click the Firebase link.
                      <br />
                      2. Come back here and click the button below to finish creating your account.
                    </p>
                  </div>

                  {resendNotice && (
                    <div className="rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 px-3 py-2 text-xs font-semibold text-blue-700 dark:text-blue-300">
                      {resendNotice}
                    </div>
                  )}

                  <button
                    type="button"
                    data-testid="web-firebase-check-verified-btn"
                    onClick={handleVerifyFirebaseEmail}
                    disabled={isLoading}
                    className="w-full h-12 rounded-[18px] bg-[#0F172A] dark:bg-white text-white dark:text-[#0F172A] font-extrabold text-sm hover:opacity-90 disabled:opacity-60 transition"
                  >
                    {isLoading ? 'Verifying...' : "I've Verified My Email"}
                  </button>

                  <button
                    type="button"
                    onClick={handleResendFirebaseEmail}
                    disabled={isLoading}
                    className="w-full h-10 rounded-2xl border border-slate-200 dark:border-[#2A2D35] text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1E2028] transition"
                  >
                    Resend Verification Link
                  </button>
                </div>
              ) : (
                <form onSubmit={handleCompleteRegister} className="space-y-4">
                  <button
                    type="button"
                    onClick={() => setOtpStep(false)}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-[#0F172A] dark:hover:text-white"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Back to Details
                  </button>

                  <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 p-3.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>Demo OTP ready: {devOtpHint}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setOtpCode(devOtpHint)}
                      className="px-2.5 py-1 rounded-full bg-emerald-700 text-white text-[11px] font-bold"
                    >
                      Auto-fill
                    </button>
                  </div>

                  <div>
                    <label className="block text-xs font-bold mb-1 text-[#0F172A] dark:text-slate-200">
                      6-Digit Verification Code
                    </label>
                    <input
                      data-testid="web-register-otp-input"
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value)}
                      placeholder="123456"
                      maxLength={6}
                      className="w-full h-12 px-4 rounded-2xl border border-slate-200 dark:border-[#2A2D35] bg-[#F8FAFC] dark:bg-[#121316] text-center font-mono text-xl tracking-[0.4em] font-bold text-[#0F172A] dark:text-white"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={isLoading}
                    className="w-full h-12 rounded-[18px] bg-[#0F172A] dark:bg-white text-white dark:text-[#0F172A] font-extrabold text-sm hover:opacity-90 disabled:opacity-60 transition"
                  >
                    {isLoading ? 'Creating account...' : 'Verify & Create Account'}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
