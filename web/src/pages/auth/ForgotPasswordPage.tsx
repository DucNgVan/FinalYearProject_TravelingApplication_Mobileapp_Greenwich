import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, CheckCircle2 } from 'lucide-react';
import apiClient from '../../api/client';
import ServerStatusBanner from '../../components/common/ServerStatusBanner';

const COUNTRY_CODES = [
  { code: '+84', label: '🇻🇳 Vietnam (+84)' },
  { code: '+1', label: '🇺🇸 United States (+1)' },
  { code: '+44', label: '🇬🇧 United Kingdom (+44)' },
  { code: '+65', label: '🇸🇬 Singapore (+65)' },
  { code: '+81', label: '🇯🇵 Japan (+81)' },
  { code: '+82', label: '🇰🇷 South Korea (+82)' },
  { code: '+61', label: '🇦🇺 Australia (+61)' },
  { code: '+33', label: '🇫🇷 France (+33)' },
  { code: '+49', label: '🇩🇪 Germany (+49)' },
  { code: '+41', label: '🇨🇭 Switzerland (+41)' },
];

export default function ForgotPasswordPage() {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [countryCode, setCountryCode] = useState('+84');
  const [phoneLocal, setPhoneLocal] = useState('');
  const [otp, setOtp] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const navigate = useNavigate();

  const fullPhone = `${countryCode}${phoneLocal.replace(/^0+/, '').replace(/\D/g, '')}`;

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!phoneLocal.trim()) {
      setError('Please enter your phone number.');
      return;
    }
    setLoading(true);
    try {
      await apiClient.post('/auth/forgot-password/request', { phoneNumber: fullPhone });
      setStep(2);
    } catch (err: unknown) {
      setError((err as Error)?.message || 'Could not send reset code');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = (await apiClient.post('/auth/forgot-password/verify', {
        phoneNumber: fullPhone,
        otp: otp.trim(),
      })) as { resetToken?: string };
      setResetToken(res?.resetToken || '');
      setStep(3);
    } catch (err: unknown) {
      setError((err as Error)?.message || 'Invalid verification code');
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters.');
      return;
    }
    setLoading(true);
    try {
      await apiClient.post('/auth/forgot-password/reset', {
        resetToken,
        newPassword,
      });
      setDone(true);
      setTimeout(() => navigate('/login'), 1400);
    } catch (err: unknown) {
      setError((err as Error)?.message || 'Could not reset password');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen relative flex flex-col bg-[#0F172A] overflow-hidden">
      <img
        src="https://images.unsplash.com/photo-1528127269322-539801943592?q=80&w=1400&auto=format&fit=crop"
        alt=""
        className="absolute inset-0 w-full h-full object-cover"
      />
      <div className="absolute inset-0 bg-[#0F172A]/85" />
      <div className="relative z-10 flex-1 flex flex-col">
        <ServerStatusBanner />
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="w-full max-w-md nx-card p-7 sm:p-9">
          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-[#0E1B2C] dark:hover:text-white mb-5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Sign In
          </Link>

          <h1 className="text-2xl font-extrabold text-[#0E1B2C] dark:text-white">
            Reset Password
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 mb-6">
            Step {step} of 3 · Verify via your registered phone number
          </p>

          {error && (
            <div className="mb-4 rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 px-3.5 py-2.5 text-xs font-semibold text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          {done ? (
            <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 p-5 text-center space-y-2">
              <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
              <p className="text-sm font-extrabold">Password updated!</p>
              <p className="text-xs text-slate-500">Redirecting to sign in...</p>
            </div>
          ) : step === 1 ? (
            <form onSubmit={handleRequestOtp} className="space-y-4">
              <div>
                <label className="block text-xs font-bold mb-1.5">Phone Number</label>
                <div className="flex gap-2">
                  <select
                    data-testid="web-country-code-select"
                    value={countryCode}
                    onChange={(e) => setCountryCode(e.target.value)}
                    className="h-11 px-2.5 rounded-2xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] text-xs font-bold"
                  >
                    {COUNTRY_CODES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <input
                    data-testid="web-forgot-phone-input"
                    type="tel"
                    value={phoneLocal}
                    onChange={(e) => setPhoneLocal(e.target.value)}
                    placeholder="912 345 678"
                    className="flex-1 h-11 px-3.5 rounded-2xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] text-sm"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full h-12 rounded-2xl bg-[#0E1B2C] dark:bg-white text-white dark:text-[#0E1B2C] font-extrabold text-sm"
              >
                {loading ? 'Sending OTP...' : 'Send Verification Code'}
              </button>
            </form>
          ) : step === 2 ? (
            <form onSubmit={handleVerifyOtp} className="space-y-4">
              <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold text-amber-800 dark:text-amber-300">
                <span>Default Code (SMS Sandbox): 123456</span>
                <button
                  type="button"
                  onClick={() => setOtp('123456')}
                  className="px-2 py-0.5 rounded-full bg-amber-700 text-white text-[11px]"
                >
                  Fill
                </button>
              </div>
              <input
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
                placeholder="Enter 6-digit OTP"
                maxLength={6}
                className="w-full h-12 px-4 rounded-2xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] text-center font-mono text-xl tracking-[0.4em]"
              />
              <button
                type="submit"
                disabled={loading}
                className="w-full h-12 rounded-2xl bg-[#0E1B2C] dark:bg-white text-white dark:text-[#0E1B2C] font-extrabold text-sm"
              >
                {loading ? 'Verifying...' : 'Verify Code'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleResetPassword} className="space-y-4">
              <div>
                <label className="block text-xs font-bold mb-1.5">New Password</label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="At least 8 characters"
                  className="w-full h-11 px-3.5 rounded-2xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full h-12 rounded-2xl bg-[#0E1B2C] dark:bg-white text-white dark:text-[#0E1B2C] font-extrabold text-sm"
              >
                {loading ? 'Updating...' : 'Save New Password'}
              </button>
            </form>
          )}
          </div>
        </div>
      </div>
    </div>
  );
}
