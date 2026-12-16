import React, { useEffect, useRef, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import { isJwtExpired, useAuthStore } from './stores/auth.store';
import { useConnectivityStore } from './stores/connectivity.store';
import { useNotificationStore, NotificationItem } from './stores/notification.store';
import { useBlueprintStore } from './stores/blueprint.store';
import { useItineraryStore } from './stores/itinerary.store';
import { useGamificationStore } from './stores/gamification.store';
import { useBookingStore } from './stores/booking.store';
import { connectSocket, disconnectSocket, subscribeSocketEvent } from './realtime/socket';
import AppShell from './components/layout/AppShell';
import NomadixLoadingScreen from './components/common/NomadixLoadingScreen';
import LoginPage from './pages/auth/LoginPage';
import RegisterPage from './pages/auth/RegisterPage';
import ForgotPasswordPage from './pages/auth/ForgotPasswordPage';
import GoogleCallbackPage from './pages/auth/GoogleCallbackPage';
import ExplorePage from './pages/explore/ExplorePage';
import FlightsPage from './pages/booking/FlightsPage';
import HotelsPage from './pages/booking/HotelsPage';
import PaymentReturnPage from './pages/booking/PaymentReturnPage';
import PlanHubPage from './pages/plan/PlanHubPage';
import PlanDetailPage from './pages/plan/PlanDetailPage';
import JoinTripPage, { PENDING_JOIN_CODE_KEY } from './pages/plan/JoinTripPage';
import ProfilePage from './pages/profile/ProfilePage';

function AuthenticatedApp() {
  const { isAuthenticated, isGuest, accessToken, needsRefresh, refreshSession } = useAuthStore();
  const checkServerConnection = useConnectivityStore((s) => s.checkServerConnection);
  const fetchNotifications = useNotificationStore((s) => s.fetchNotifications);
  const handleIncomingNotification = useNotificationStore((s) => s.handleIncomingNotification);
  const setPendingNavigationTarget = useNotificationStore((s) => s.setPendingNavigationTarget);
  const navigate = useNavigate();

  const prevAuthRef = useRef(Boolean(isAuthenticated));
  const [isPreloading, setIsPreloading] = useState(false);
  const [preloadProgress, setPreloadProgress] = useState(14);

  useEffect(() => {
    checkServerConnection();
  }, [checkServerConnection]);

  // Silent startup refresh if saved JWT expired while refreshToken is still valid
  useEffect(() => {
    if (needsRefresh) {
      refreshSession();
    }
  }, [needsRefresh, refreshSession]);

  // Post-Login Animated Preloader (1:1 parity with Mobile App.js)
  useEffect(() => {
    if (!prevAuthRef.current && isAuthenticated) {
      prevAuthRef.current = true;
      setIsPreloading(true);
      setPreloadProgress(18);
      let active = true;

      const tick = window.setInterval(() => {
        setPreloadProgress((p) => (p >= 90 ? 90 : p + 8));
      }, 180);

      const tasks = [
        Promise.resolve(useBlueprintStore.getState().fetchBlueprints?.()),
        Promise.resolve(useItineraryStore.getState().fetchTrips?.()),
        Promise.resolve(useGamificationStore.getState().fetchProfile?.()),
        Promise.resolve(useBookingStore.getState().fetchBookings?.()),
      ];
      const minDisplay = new Promise((r) => window.setTimeout(r, 1400));
      const maxWait = new Promise((r) => window.setTimeout(r, 5000));

      Promise.race([Promise.all([Promise.allSettled(tasks), minDisplay]), maxWait]).finally(() => {
        window.clearInterval(tick);
        if (!active) return;
        setPreloadProgress(100);
        window.setTimeout(() => {
          if (active) setIsPreloading(false);
        }, 200);
      });

      return () => {
        active = false;
        window.clearInterval(tick);
      };
    }

    if (prevAuthRef.current && !isAuthenticated) {
      prevAuthRef.current = false;
      setIsPreloading(false);
    }
    return undefined;
  }, [isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated || isGuest || needsRefresh || !accessToken || isJwtExpired(accessToken)) {
      disconnectSocket();
      return undefined;
    }

    // Complete any share-link join saved before login
    try {
      const pendingJoin = localStorage.getItem(PENDING_JOIN_CODE_KEY);
      if (pendingJoin) {
        localStorage.removeItem(PENDING_JOIN_CODE_KEY);
        navigate(`/join/${encodeURIComponent(pendingJoin)}`, { replace: true });
      }
    } catch {
      // ignore
    }

    fetchNotifications();
    connectSocket(accessToken);
    const unsubNotif = subscribeSocketEvent('notification:new', (evt) => {
      handleIncomingNotification(evt as Partial<NotificationItem>);
    });

    return () => {
      unsubNotif();
    };
  }, [isAuthenticated, isGuest, needsRefresh, accessToken, fetchNotifications, handleIncomingNotification]);

  const handleSelectNotification = (notif: NotificationItem) => {
    const type = String(notif.type || 'INFO').toUpperCase();
    const meta = (notif.metadata || {}) as Record<string, string>;

    if (type === 'CHAT') {
      if (meta.tripId) {
        setPendingNavigationTarget({ screen: 'plan', tripId: meta.tripId, subTab: 'chat' });
        navigate(`/plan/${encodeURIComponent(meta.tripId)}?tab=chat`);
        return;
      }
      navigate('/plan');
      return;
    }

    if (type === 'TRIP') {
      if (meta.tripId) {
        setPendingNavigationTarget({ screen: 'plan', tripId: meta.tripId, subTab: 'itinerary' });
        navigate(`/plan/${encodeURIComponent(meta.tripId)}`);
        return;
      }
      navigate('/plan');
      return;
    }

    if (type === 'EXPENSE' || type === 'SETTLEMENT') {
      if (meta.tripId) {
        setPendingNavigationTarget({ screen: 'plan', tripId: meta.tripId, subTab: 'expense' });
        navigate(`/plan/${encodeURIComponent(meta.tripId)}?tab=expenses`);
        return;
      }
      navigate('/plan');
      return;
    }

    if (type === 'FLIGHT') {
      setPendingNavigationTarget({ screen: 'profile', modal: 'tickets' });
      navigate('/profile?modal=tickets');
      return;
    }

    if (type === 'HOTEL') {
      setPendingNavigationTarget({ screen: 'profile', modal: 'bookings' });
      navigate('/profile?modal=bookings');
      return;
    }

    if (type === 'SUPPORT' || type === 'REPORT') {
      setPendingNavigationTarget({
        screen: 'profile',
        modal: 'support',
        ticketId: meta.ticketId || null,
      });
      navigate('/profile?modal=support');
    }
  };

  if (!isAuthenticated) {
    return (
      <Routes>
        <Route path="/loading" element={<NomadixLoadingScreen loopPreview />} />
        <Route path="/auth/google/callback" element={<GoogleCallbackPage />} />
        <Route path="/payment/return" element={<PaymentReturnPage />} />
        <Route path="/join/:inviteCode" element={<JoinTripPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }

  if (isPreloading || needsRefresh) {
    return (
      <NomadixLoadingScreen
        progress={needsRefresh ? 45 : preloadProgress}
        message={
          needsRefresh
            ? 'Refreshing your travel session...'
            : 'Preparing your journeys...'
        }
      />
    );
  }

  return (
    <Routes>
      <Route path="/loading" element={<NomadixLoadingScreen loopPreview />} />
      <Route path="/auth/google/callback" element={<GoogleCallbackPage />} />
      <Route path="/payment/return" element={<PaymentReturnPage />} />
      <Route
        path="*"
        element={
          <AppShell onSelectNotification={handleSelectNotification}>
            <Routes>
              <Route path="/explore" element={<ExplorePage />} />
              <Route path="/flights" element={<FlightsPage />} />
              <Route path="/hotels" element={<HotelsPage />} />
              <Route path="/plan" element={<PlanHubPage />} />
              <Route path="/plan/:tripId" element={<PlanDetailPage />} />
              <Route path="/join/:inviteCode" element={<JoinTripPage />} />
              <Route path="/profile" element={<ProfilePage />} />
              <Route path="*" element={<Navigate to="/explore" replace />} />
            </Routes>
          </AppShell>
        }
      />
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthenticatedApp />
    </BrowserRouter>
  );
}
