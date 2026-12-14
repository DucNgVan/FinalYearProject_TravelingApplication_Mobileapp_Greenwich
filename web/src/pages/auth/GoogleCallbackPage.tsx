import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowLeft } from 'lucide-react';
import NomadixLoadingScreen from '../../components/common/NomadixLoadingScreen';
import { useAuthStore } from '../../stores/auth.store';
import { GOOGLE_OAUTH_STATE_KEY, getGoogleRedirectUri } from '../../utils/googleOAuth';
import { PENDING_JOIN_CODE_KEY } from '../plan/JoinTripPage';

export default function GoogleCallbackPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const loginWithGoogle = useAuthStore((s) => s.loginWithGoogle);
  const handledRef = useRef(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (handledRef.current) return;
    handledRef.current = true;

    const run = async () => {
      const searchParams = new URLSearchParams(location.search || '');
      const hashParams = new URLSearchParams((location.hash || '').replace(/^#/, ''));

      const oauthError = searchParams.get('error') || hashParams.get('error');
      if (oauthError) {
        const desc = searchParams.get('error_description') || hashParams.get('error_description');
        setErrorMsg(
          oauthError === 'access_denied'
            ? 'Google sign-in was cancelled. You can try again anytime.'
            : desc || 'Google sign-in could not be completed.'
        );
        return;
      }

      const code = searchParams.get('code');
      const returnedState = searchParams.get('state') || hashParams.get('state');
      const hashAccessToken = hashParams.get('access_token');
      const hashIdToken = hashParams.get('id_token');

      let expectedState: string | null = null;
      try {
        expectedState = sessionStorage.getItem(GOOGLE_OAUTH_STATE_KEY);
        sessionStorage.removeItem(GOOGLE_OAUTH_STATE_KEY);
      } catch {
        expectedState = null;
      }

      if (expectedState && returnedState !== expectedState) {
        setErrorMsg('Security check failed (state mismatch). Please sign in with Google again.');
        return;
      }

      if (!code && !hashAccessToken && !hashIdToken) {
        setErrorMsg('Missing Google authorization response. Please try signing in again.');
        return;
      }

      try {
        if (code) {
          await loginWithGoogle({
            code,
            redirectUri: getGoogleRedirectUri(),
          });
        } else {
          await loginWithGoogle({
            idToken: hashIdToken || undefined,
            accessToken: hashAccessToken || undefined,
          });
        }

        let nextRoute = '/explore';
        try {
          const pendingJoin = localStorage.getItem(PENDING_JOIN_CODE_KEY);
          if (pendingJoin) {
            localStorage.removeItem(PENDING_JOIN_CODE_KEY);
            nextRoute = `/join/${encodeURIComponent(pendingJoin)}`;
          }
        } catch {
          // ignore
        }

        navigate(nextRoute, { replace: true });
      } catch (err: unknown) {
        setErrorMsg(
          (err as Error)?.message || 'Unable to verify your Google account. Please try again.'
        );
      }
    };

    run();
  }, [location.hash, location.search, loginWithGoogle, navigate]);

  if (!errorMsg) {
    return (
      <NomadixLoadingScreen
        progress={68}
        message="Completing Google Sign-In..."
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#0F172A] flex items-center justify-center p-6">
      <div
        data-testid="web-google-callback-error"
        className="w-full max-w-md rounded-[28px] bg-white dark:bg-[#1C1D21] border border-slate-200 dark:border-[#2A2D35] p-8 shadow-2xl text-center space-y-5"
      >
        <div className="w-12 h-12 mx-auto rounded-2xl bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 flex items-center justify-center">
          <AlertCircle className="w-6 h-6" />
        </div>
        <div className="space-y-2">
          <h1 className="text-xl font-black text-[#0F172A] dark:text-white">
            Google Sign-In Failed
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{errorMsg}</p>
        </div>
        <Link
          to="/login"
          className="inline-flex items-center justify-center gap-2 w-full h-12 rounded-[18px] bg-[#0F172A] dark:bg-white text-white dark:text-[#0F172A] font-extrabold text-sm hover:opacity-90 transition"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Login
        </Link>
      </div>
    </div>
  );
}
