import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { useAuthStore } from '../../stores/auth.store';
import ServerStatusBanner from '../../components/common/ServerStatusBanner';
import { launchGoogleOAuth } from '../../utils/googleOAuth';

const HERO_BG_URL =
  'https://images.unsplash.com/photo-1528127269322-539801943592?q=80&w=1400&auto=format&fit=crop';

export default function LoginPage() {
  const { login, continueAsGuest, isLoading, error, clearError } = useAuthStore();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [localError, setLocalError] = useState('');
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError('');
    clearError();
    if (!email.trim() || !password.trim()) {
      setLocalError('Please enter both your email and password.');
      return;
    }
    try {
      await login(email, password);
      navigate('/explore');
    } catch (err: unknown) {
      setLocalError((err as Error)?.message || 'Login failed');
    }
  };

  const handleGoogleOAuth = async () => {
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

  return (
    <div className="min-h-screen relative flex flex-col bg-[#0F172A] overflow-hidden">
      {/* Full-Bleed Scenic Hero Background matching Mobile LoginScreen.js */}
      <img
        data-testid="web-login-hero-bg"
        src={HERO_BG_URL}
        alt="Nomadix Scenic Landscape"
        className="absolute inset-0 w-full h-full object-cover"
      />
      <div className="absolute inset-0 bg-[#0F172A]/85" />

      <div className="relative z-10 flex-1 flex flex-col justify-between lg:justify-center">
        <div className="w-full max-w-6xl mx-auto flex-1 lg:flex-none flex flex-col justify-between lg:grid lg:grid-cols-12 lg:items-center lg:gap-12 lg:px-10 lg:py-10">
          {/* Hero Section — 1:1 with Mobile LoginScreen.js */}
          <div className="px-6 pt-12 pb-6 lg:p-0 lg:col-span-6 space-y-5">
            <div className="w-12 h-12 rounded-2xl bg-white text-[#0F172A] flex items-center justify-center font-black text-2xl shadow-lg">
              N
            </div>

            <div className="space-y-0.5">
              <h1 className="text-[36px] lg:text-[52px] font-black text-white tracking-tight leading-[1.12]">
                <span className="block">Travel together.</span>
                <span className="block">Split nothing</span>
                <span className="block">but joy.</span>
              </h1>
              <p className="text-[13px] lg:text-base font-medium text-slate-300 pt-3 max-w-sm leading-relaxed">
                Flights, stays, shared itineraries and smart expense splitting.
              </p>
            </div>
          </div>

          {/* Form Card — Bottom Sheet on Mobile Web, Elevated Card on Desktop */}
          <div className="lg:col-span-6 w-full lg:max-w-[440px] lg:ml-auto">
            <div className="bg-white dark:bg-[#1C1D21] border border-slate-200/80 dark:border-[#2A2D35] border-b-0 lg:border-b rounded-t-[32px] lg:rounded-[32px] px-6 pt-6 pb-9 lg:p-8 shadow-2xl space-y-4">
              <ServerStatusBanner />

              {displayError && (
                <div
                  data-testid="web-login-error"
                  className="rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 px-3.5 py-2.5 text-xs font-semibold text-red-700 dark:text-red-300 text-center"
                >
                  {displayError}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-bold mb-1.5 text-[#0F172A] dark:text-slate-200">
                    Email Address
                  </label>
                  <input
                    data-testid="web-login-email-input"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Enter your email (e.g. traveler@example.com)"
                    className="w-full h-12 px-4 rounded-2xl border border-slate-200 dark:border-[#2A2D35] bg-[#F8FAFC] dark:bg-[#121316] text-sm text-[#0F172A] dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0F172A]/20 dark:focus:ring-white/25"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold mb-1.5 text-[#0F172A] dark:text-slate-200">
                    Password
                  </label>
                  <div className="relative">
                    <input
                      data-testid="web-login-password-input"
                      type={showPass ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password (e.g. ••••••••)"
                      className="w-full h-12 pl-4 pr-11 rounded-2xl border border-slate-200 dark:border-[#2A2D35] bg-[#F8FAFC] dark:bg-[#121316] text-sm text-[#0F172A] dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0F172A]/20 dark:focus:ring-white/25"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass((v) => !v)}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                      aria-label="Toggle password visibility"
                    >
                      {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="flex justify-end -mt-1">
                  <Link
                    to="/forgot-password"
                    className="text-[13px] font-semibold text-[#0F172A] dark:text-slate-200 hover:underline"
                  >
                    Forgot Password?
                  </Link>
                </div>

                <button
                  type="submit"
                  data-testid="web-login-submit-btn"
                  disabled={isLoading}
                  className="w-full h-12 rounded-[18px] bg-[#0F172A] dark:bg-white text-white dark:text-[#0F172A] font-extrabold text-sm hover:opacity-90 disabled:opacity-60 transition"
                >
                  {isLoading ? 'Logging in...' : 'Login'}
                </button>
              </form>

              {/* Social Login Divider matching Mobile */}
              <div className="flex items-center gap-3 py-0.5">
                <div className="h-px flex-1 bg-slate-200 dark:bg-[#2A2D35]" />
                <span className="text-[11px] font-semibold text-slate-500">or continue with</span>
                <div className="h-px flex-1 bg-slate-200 dark:bg-[#2A2D35]" />
              </div>

              <button
                type="button"
                data-testid="web-google-login-btn"
                onClick={handleGoogleOAuth}
                className="w-full h-11 rounded-2xl border border-slate-200 dark:border-[#2A2D35] bg-[#F8FAFC] dark:bg-[#121316] font-bold text-[13px] text-[#1E293B] dark:text-white flex items-center justify-center gap-2 hover:bg-slate-100 dark:hover:bg-[#24262C] transition"
              >
                <span className="font-black text-sm text-[#EA4335]">G</span>
                <span>Continue with Google</span>
              </button>

              <button
                type="button"
                data-testid="web-guest-btn"
                onClick={() => {
                  continueAsGuest();
                  navigate('/explore');
                }}
                className="w-full h-11 rounded-[18px] border border-slate-300 dark:border-[#2A2D35] bg-transparent font-bold text-[13px] text-[#0F172A] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#24262C] transition"
              >
                Continue as guest (Viewer)
              </button>

              <p className="pt-1 text-center text-xs text-slate-500 dark:text-slate-400">
                Don&apos;t have an account?{' '}
                <Link
                  to="/register"
                  className="font-extrabold text-[#0F172A] dark:text-white hover:underline"
                >
                  Sign Up
                </Link>
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
