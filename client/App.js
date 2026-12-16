import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  StatusBar,
  ActivityIndicator,
  AppState,
  Platform,
  Linking,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import OnboardingScreen from './src/screens/onboarding/OnboardingScreen';
import LoginScreen from './src/screens/auth/LoginScreen';
import RegisterScreen from './src/screens/auth/RegisterScreen';
import ForgotPasswordScreen from './src/screens/auth/ForgotPasswordScreen';
import FlightSearchScreen from './src/screens/booking/FlightSearchScreen';
import HotelSearchScreen from './src/screens/booking/HotelSearchScreen';
import BookScreen from './src/screens/booking/BookScreen';
import HomeScreen from './src/screens/home/HomeScreen';
import PlanScreen from './src/screens/plan/PlanScreen';
import GroupScreen from './src/screens/group/GroupScreen';
import ProfileScreen from './src/screens/account/ProfileScreen';
import {
  FlightIcon,
  HotelIcon,
  PlanIcon,
  ProfileIcon,
} from './src/components/common/NomadixIcons';
import { useAuthStore } from './src/stores/auth.store';
import { useThemeStore } from './src/stores/theme.store';
import { useConnectivityStore } from './src/stores/connectivity.store';
import { useBlueprintStore } from './src/stores/blueprint.store';
import { useItineraryStore } from './src/stores/itinerary.store';
import { useGamificationStore } from './src/stores/gamification.store';
import { useMemoryStore } from './src/stores/memory.store';
import { useNotificationStore } from './src/stores/notification.store';
import { useBookingStore } from './src/stores/booking.store';
import ServerStatusBanner from './src/components/common/ServerStatusBanner';
import NotificationToastBanner from './src/components/common/NotificationToastBanner';
import NotificationModal from './src/components/common/NotificationModal';
import NomadixLoadingScreen from './src/components/common/NomadixLoadingScreen';
import {
  connectSocket,
  disconnectSocket,
  subscribeSocketEvent,
  handleTripRealtimeEvent,
} from './src/realtime/chatSocket';
import { requestExpoPushTokenSafe } from './src/utils/pushNotifications.util';

export default function App({ initialHasCompletedOnboarding = false, initialTab = null }) {
  const { isAuthenticated, isGuest, accessToken } = useAuthStore();
  const { mode, colors: themeColors } = useThemeStore();
  const [hasCompletedOnboarding, setHasCompletedOnboarding] = useState(initialHasCompletedOnboarding);
  const [activeTab, setActiveTab] = useState(initialTab || (isGuest ? 'flights' : 'home'));
  const [authScreen, setAuthScreen] = useState('login'); // 'login' | 'register' | 'forgot-password'
  const prevAuthRef = useRef(Boolean(isAuthenticated));
  const [isPreloadingHome, setIsPreloadingHome] = useState(false);
  const [globalNotifVisible, setGlobalNotifVisible] = useState(false);

  useEffect(() => {
    if (typeof process !== 'undefined' && process.env?.JEST_WORKER_ID) return;
    useConnectivityStore.getState().checkServerConnection();
  }, []);

  useEffect(() => {
    if (!prevAuthRef.current && isAuthenticated) {
      prevAuthRef.current = true;
      setIsPreloadingHome(true);
      let active = true;
      let timeoutId = null;

      const preloadPromises = [
        Promise.resolve(useBlueprintStore.getState?.()?.fetchBlueprints?.()),
        Promise.resolve(useItineraryStore.getState?.()?.fetchTrips?.()),
        Promise.resolve(useGamificationStore.getState?.()?.fetchProfile?.()),
        Promise.resolve(useBookingStore.getState?.()?.fetchBookings?.()),
      ];
      if (!(typeof process !== 'undefined' && process.env?.JEST_WORKER_ID)) {
        Promise.resolve(useNotificationStore.getState?.()?.fetchNotifications?.()).catch(() => {});
        Promise.resolve(requestExpoPushTokenSafe())
          .then((pushToken) => {
            if (pushToken) {
              return useNotificationStore
                .getState?.()
                ?.registerPushToken?.(pushToken, Platform?.OS || 'unknown');
            }
            return null;
          })
          .catch(() => {});

        // Trigger upcoming Flight / Hotel heads-up alert if user has a booking starting within 48 hours
        try {
          const bookingState = useBookingStore.getState?.();
          const nowMs = Date.now();
          const windowMs = 48 * 60 * 60 * 1000;
          const upcomingFlight = (bookingState?.bookedTickets || []).find((t) => {
            const dep = t?.departureTime ? new Date(t.departureTime).getTime() : NaN;
            return Number.isFinite(dep) && dep > nowMs && dep - nowMs <= windowMs;
          });
          if (upcomingFlight) {
            useNotificationStore.getState?.()?.addNotification?.({
              id: `upcoming-flight-${upcomingFlight.id || upcomingFlight.pnr || 'next'}`,
              type: 'FLIGHT',
              title: `Upcoming Flight · ${upcomingFlight.origin || ''} → ${upcomingFlight.destination || ''}`,
              message: `${upcomingFlight.airlineName || 'Flight'} departs soon. Tap to view boarding pass.`,
              metadata: { pnr: upcomingFlight.pnr || upcomingFlight.id },
            });
          } else {
            const upcomingStay = (bookingState?.bookedHotels || []).find((h) => {
              const checkIn = h?.checkIn ? new Date(h.checkIn).getTime() : NaN;
              return Number.isFinite(checkIn) && checkIn > nowMs && checkIn - nowMs <= windowMs;
            });
            if (upcomingStay) {
              useNotificationStore.getState?.()?.addNotification?.({
                id: `upcoming-hotel-${upcomingStay.id || 'next'}`,
                type: 'HOTEL',
                title: `Upcoming Check-In · ${upcomingStay.hotelName || upcomingStay.name || 'Hotel'}`,
                message: `Your stay starts soon. Tap to review booking details.`,
                metadata: { bookingId: upcomingStay.id },
              });
            }
          }
        } catch {
          // Non-fatal
        }
      }
      const isJestEnv = typeof process !== 'undefined' && Boolean(process.env?.JEST_WORKER_ID);
      let minTimerId = null;
      const minDisplay = isJestEnv
        ? Promise.resolve()
        : new Promise((resolve) => {
            minTimerId = setTimeout(resolve, 1400);
            if (minTimerId && typeof minTimerId.unref === 'function') minTimerId.unref();
          });

      const safetyTimer = new Promise((resolve) => {
        timeoutId = setTimeout(resolve, 5000);
        if (timeoutId && typeof timeoutId.unref === 'function') timeoutId.unref();
      });

      Promise.race([Promise.all([Promise.allSettled(preloadPromises), minDisplay]), safetyTimer]).finally(() => {
        if (timeoutId) clearTimeout(timeoutId);
        if (minTimerId) clearTimeout(minTimerId);
        if (active) setIsPreloadingHome(false);
      });

      return () => {
        active = false;
        if (timeoutId) clearTimeout(timeoutId);
        if (minTimerId) clearTimeout(minTimerId);
      };
    }

    if (prevAuthRef.current && !isAuthenticated) {
      prevAuthRef.current = false;
      setIsPreloadingHome(false);
    }
    return undefined;
  }, [isAuthenticated]);

  // Global Real-Time WebSocket Sync across Squad Devices + Foreground Resume Sync
  useEffect(() => {
    if (typeof process !== 'undefined' && process.env?.JEST_WORKER_ID) return undefined;

    if (!isAuthenticated) {
      disconnectSocket();
      return undefined;
    }

    connectSocket({ token: accessToken || undefined });
    const unsubTrip = subscribeSocketEvent('trip:updated', (evt) => {
      handleTripRealtimeEvent(evt);
    });
    const unsubNotif = subscribeSocketEvent('notification:new', (evt) => {
      useNotificationStore.getState?.()?.handleIncomingNotification?.(evt);
    });

    const appStateSub = AppState?.addEventListener?.('change', (nextState) => {
      if (nextState === 'active') {
        connectSocket({ token: accessToken || undefined });
        const itinState = useItineraryStore.getState?.();
        itinState?.fetchTrips?.();
        useNotificationStore.getState?.()?.fetchNotifications?.();
        const activeTripId = itinState?.currentTrip?.id || itinState?.currentTrip?._id;
        if (activeTripId) {
          itinState?.fetchTripDetails?.(activeTripId);
          useMemoryStore.getState?.()?.fetchMemories?.(activeTripId);
        }
      }
    });

    const handleJoinDeepLink = async (rawUrl) => {
      const m = String(rawUrl || '').match(/\/join\/([a-zA-Z0-9_-]+)/i);
      if (!m || !m[1]) return;
      const code = m[1];
      try {
        await useItineraryStore.getState?.()?.joinTripByCode?.(code);
        useNotificationStore.getState?.()?.addNotification?.({
          id: `join-req-${code}-${Date.now()}`,
          type: 'TRIP',
          title: 'Join Request Sent',
          message: `Waiting for trip owner approval for code ${code}.`,
          metadata: { inviteCode: code },
        });
        setActiveTab('plan');
      } catch (_) {}
    };

    Linking?.getInitialURL?.().then(handleJoinDeepLink).catch(() => {});
    const linkSub = Linking?.addEventListener?.('url', (evt) => handleJoinDeepLink(evt?.url));

    return () => {
      unsubTrip?.();
      unsubNotif?.();
      appStateSub?.remove?.();
      linkSub?.remove?.();
    };
  }, [isAuthenticated, accessToken]);

  const isJustAuthenticated = !prevAuthRef.current && Boolean(isAuthenticated);
  const showPostLoginLoader = isPreloadingHome || isJustAuthenticated;

  const authNavigation = {
    navigate: (screen) => {
      if (screen === 'Register' || screen === 'register') {
        setAuthScreen('register');
      } else if (screen === 'ForgotPassword' || screen === 'forgot-password') {
        setAuthScreen('forgot-password');
      } else if (screen === 'Onboarding') {
        setHasCompletedOnboarding(false);
      } else {
        setAuthScreen('login');
      }
    },
  };

  const isDark = mode === 'dark';

  // Pre-Login Flow: 3 Onboarding Tabs (Book, Plan, Split)
  if (!isAuthenticated && !isGuest && !hasCompletedOnboarding) {
    return (
      <SafeAreaProvider>
        <SafeAreaView
          style={[styles.container, { backgroundColor: isDark ? '#07122B' : '#F8FAFC' }]}
          edges={['top', 'bottom']}
        >
          <StatusBar
            barStyle={isDark ? 'light-content' : 'dark-content'}
            backgroundColor={isDark ? '#07122B' : '#F8FAFC'}
          />
          <ServerStatusBanner compact autoCheck={false} />
          <OnboardingScreen
            onComplete={() => setHasCompletedOnboarding(true)}
            onSkip={() => setHasCompletedOnboarding(true)}
            onLogin={() => {
              setHasCompletedOnboarding(true);
              setAuthScreen('login');
            }}
          />
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  // Auth Flow: Login, Register, or Forgot Password
  if (!isAuthenticated && !isGuest && hasCompletedOnboarding) {
    return (
      <SafeAreaProvider>
        <SafeAreaView
          style={[styles.container, { backgroundColor: '#0F172A' }]}
          edges={[]}
        >
          <StatusBar barStyle="light-content" translucent={true} backgroundColor="transparent" />
          {authScreen === 'register' ? (
            <RegisterScreen navigation={authNavigation} />
          ) : authScreen === 'forgot-password' ? (
            <ForgotPasswordScreen navigation={authNavigation} />
          ) : (
            <LoginScreen navigation={authNavigation} />
          )}
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  // Post-Login Preloader: Midnight Minimal Editorial screen while Home data resolves
  if (showPostLoginLoader) {
    return (
      <SafeAreaProvider>
        <NomadixLoadingScreen
          testID="app-post-login-loader"
          message="Preparing your journeys..."
        />
      </SafeAreaProvider>
    );
  }

  const handleSelectNotification = (notif) => {
    if (!notif) return;
    const type = String(notif.type || 'INFO').toUpperCase();
    const meta = notif.metadata || {};
    const setTarget = useNotificationStore.getState?.()?.setPendingNavigationTarget;

    if (type === 'CHAT') {
      if (meta.tripId) {
        setTarget?.({ screen: 'plan', tripId: meta.tripId, subTab: 'chat' });
        setActiveTab('plan');
        return;
      }
      setActiveTab('plan');
      return;
    }

    if (type === 'TRIP') {
      setTarget?.({ screen: 'plan', tripId: meta.tripId || null, subTab: 'itinerary' });
      setActiveTab('plan');
      return;
    }

    if (type === 'EXPENSE' || type === 'SETTLEMENT') {
      setTarget?.({ screen: 'plan', tripId: meta.tripId || null, subTab: 'expense' });
      setActiveTab('plan');
      return;
    }

    if (type === 'FLIGHT') {
      const tickets = useBookingStore.getState?.()?.bookedTickets || [];
      if (tickets.length > 0 || meta.pnr || meta.bookingId) {
        setTarget?.({ screen: 'profile', modal: 'tickets', pnr: meta.pnr || null });
        setActiveTab('profile');
      } else {
        setActiveTab('flights');
      }
      return;
    }

    if (type === 'HOTEL') {
      const hotels = useBookingStore.getState?.()?.bookedHotels || [];
      if (hotels.length > 0 || meta.bookingId) {
        setTarget?.({ screen: 'profile', modal: 'bookings', bookingId: meta.bookingId || null });
        setActiveTab('profile');
      } else {
        setActiveTab('hotels');
      }
      return;
    }

    if (type === 'SUPPORT' || type === 'REPORT') {
      setTarget?.({ screen: 'profile', modal: 'support', ticketId: meta.ticketId || null });
      setActiveTab('profile');
      return;
    }

    setGlobalNotifVisible(true);
  };

  // Main Privacy-First Travel Utility Flow: 5 Symmetrical Tabs (Flights, Hotels, Explore, Plan, Profile)
  const renderActiveScreen = () => {
    switch (activeTab) {
      case 'flights':
        return <FlightSearchScreen />;
      case 'hotels':
        return <HotelSearchScreen />;
      case 'book':
        return <BookScreen initialSegment="flights" />;
      case 'plan':
        return <PlanScreen />;
      case 'home':
      case 'explore':
        return (
          <HomeScreen
            onNavigateTab={(tab) => setActiveTab(tab)}
            onOpenProfile={() => setActiveTab('profile')}
            onSelectNotification={handleSelectNotification}
          />
        );
      case 'group':
        return <GroupScreen />;
      case 'profile':
      case 'account':
        return (
          <ProfileScreen
            onLogout={() => {
              setActiveTab('home');
              setAuthScreen('login');
            }}
          />
        );
      default:
        return (
          <HomeScreen
            onNavigateTab={(tab) => setActiveTab(tab)}
            onOpenProfile={() => setActiveTab('profile')}
            onSelectNotification={handleSelectNotification}
          />
        );
    }
  };

  const isFlightsActive = activeTab === 'flights' || activeTab === 'book';
  const isHotelsActive = activeTab === 'hotels';
  const isExploreActive = activeTab === 'home' || activeTab === 'explore';
  const isPlanActive = activeTab === 'plan' || activeTab === 'group';
  const isProfileActive = activeTab === 'profile' || activeTab === 'account';

  const activeIconColor = isDark ? '#FFFFFF' : '#0F172A';
  const inactiveIconColor = isDark ? '#94A3B8' : '#64748B';

  return (
    <SafeAreaProvider
      testID="app-root-safe-area-provider"
      style={[styles.container, { backgroundColor: isDark ? '#121316' : (themeColors.background || '#F8FAFC') }]}
    >
      <SafeAreaView
        testID="app-root-safe-area"
        style={[styles.container, { backgroundColor: isDark ? '#121316' : (themeColors.background || '#F8FAFC') }]}
        edges={['top', 'bottom']}
      >
        <StatusBar
          barStyle={isDark ? 'light-content' : 'dark-content'}
          backgroundColor={isDark ? '#121316' : (themeColors.background || '#F8FAFC')}
        />

        <ServerStatusBanner compact autoCheck={false} />

        {/* Main Screen Content */}
        <View style={styles.screenContainer}>{renderActiveScreen()}</View>

        {/* Bottom Navigation Dock: 5 Symmetrical Travel Utility Tabs (Flights, Hotels, Explore, Plan, Profile) */}
        <View
          testID="app-bottom-tabbar"
          style={[
            styles.bottomBar,
            {
              backgroundColor: isDark ? '#1C1D21' : '#FFFFFF',
              borderColor: isDark ? '#2A2D35' : '#E2E8F0',
            },
          ]}
        >
          {/* Left 1: Flights */}
          <TouchableOpacity
            testID="tab-btn-flights"
            accessibilityRole="tab"
            accessibilityLabel="Flights"
            accessibilityState={{ selected: isFlightsActive }}
            style={styles.tabButton}
            onPress={() => setActiveTab('flights')}
            activeOpacity={0.75}
            hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
          >
            <FlightIcon
              testID="lucide-icon-plane"
              color={isFlightsActive ? activeIconColor : inactiveIconColor}
              size={20}
            />
            <Text
              testID="tab-label-flights"
              style={[
                styles.tabLabel,
                { color: isFlightsActive ? activeIconColor : inactiveIconColor },
                isFlightsActive && styles.tabLabelActive,
              ]}
            >
              Flights
            </Text>
          </TouchableOpacity>

          {/* Left 2: Hotels */}
          <TouchableOpacity
            testID="tab-btn-hotels"
            accessibilityRole="tab"
            accessibilityLabel="Hotels"
            accessibilityState={{ selected: isHotelsActive }}
            style={styles.tabButton}
            onPress={() => setActiveTab('hotels')}
            activeOpacity={0.75}
            hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
          >
            <HotelIcon
              testID="lucide-icon-hotel"
              color={isHotelsActive ? activeIconColor : inactiveIconColor}
              size={20}
            />
            <Text
              testID="tab-label-hotels"
              style={[
                styles.tabLabel,
                { color: isHotelsActive ? activeIconColor : inactiveIconColor },
                isHotelsActive && styles.tabLabelActive,
              ]}
            >
              Hotels
            </Text>
          </TouchableOpacity>

          {/* Center: Explore (Privacy-First Blueprint Library) */}
          <View testID="tab-col-home" style={styles.centerHomeColumn}>
            <TouchableOpacity
              testID="tab-btn-home"
              accessibilityRole="tab"
              accessibilityLabel="Explore Blueprints"
              accessibilityState={{ selected: isExploreActive }}
              style={styles.centerHomeButton}
              onPress={() => setActiveTab('home')}
              activeOpacity={0.8}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            >
              <View
                testID="center-home-logo-n"
                style={[
                  styles.centerHomeNBadge,
                  {
                    backgroundColor: isExploreActive
                      ? (isDark ? '#FFFFFF' : '#0E1B2C')
                      : (isDark ? '#2A2D35' : '#E2E8F0'),
                  },
                ]}
              >
                <Text
                  style={[
                    styles.centerHomeNText,
                    {
                      color: isExploreActive
                        ? (isDark ? '#0E1B2C' : '#FFFFFF')
                        : (isDark ? '#CBD5E1' : '#334155'),
                    },
                  ]}
                >
                  N
                </Text>
              </View>
              <Text
                testID="tab-label-home"
                style={[
                  styles.centerHomeLabel,
                  { color: isExploreActive ? activeIconColor : inactiveIconColor },
                  isExploreActive && styles.tabLabelActive,
                ]}
              >
                Explore
              </Text>
            </TouchableOpacity>
          </View>

          {/* Right 1: Plan */}
          <TouchableOpacity
            testID="tab-btn-plan"
            accessibilityRole="tab"
            accessibilityLabel="Plan"
            accessibilityState={{ selected: isPlanActive }}
            style={styles.tabButton}
            onPress={() => setActiveTab('plan')}
            activeOpacity={0.75}
            hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
          >
            <PlanIcon
              testID="lucide-icon-map"
              color={isPlanActive ? activeIconColor : inactiveIconColor}
              size={20}
            />
            <Text
              testID="tab-label-plan"
              style={[
                styles.tabLabel,
                { color: isPlanActive ? activeIconColor : inactiveIconColor },
                isPlanActive && styles.tabLabelActive,
              ]}
            >
              Plan
            </Text>
          </TouchableOpacity>

          {/* Right 2: Profile */}
          <TouchableOpacity
            testID="tab-btn-profile"
            accessibilityRole="tab"
            accessibilityLabel="Profile"
            accessibilityState={{ selected: isProfileActive }}
            style={styles.tabButton}
            onPress={() => setActiveTab('profile')}
            activeOpacity={0.75}
            hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
          >
            <ProfileIcon
              testID="lucide-icon-users"
              color={isProfileActive ? activeIconColor : inactiveIconColor}
              size={20}
            />
            <Text
              testID="tab-label-profile"
              style={[
                styles.tabLabel,
                { color: isProfileActive ? activeIconColor : inactiveIconColor },
                isProfileActive && styles.tabLabelActive,
              ]}
            >
              Profile
            </Text>
          </TouchableOpacity>
        </View>

        <NotificationToastBanner
          onOpenNotifications={() => setGlobalNotifVisible(true)}
          onSelectNotification={handleSelectNotification}
        />
        {globalNotifVisible && (
          <NotificationModal
            visible={true}
            onClose={() => setGlobalNotifVisible(false)}
            onSelectNotification={handleSelectNotification}
          />
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  screenContainer: {
    flex: 1,
  },
  bottomBar: {
    flexDirection: 'row',
    borderWidth: 1,
    marginHorizontal: 12,
    marginBottom: 8,
    marginTop: 4,
    paddingTop: 8,
    paddingBottom: 8,
    paddingHorizontal: 6,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'space-around',
    shadowColor: '#0E1B2C',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 14,
    elevation: 8,
  },
  tabButton: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 2,
    gap: 4,
  },
  tabLabel: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.1,
    marginTop: 4,
  },
  tabLabelActive: {
    fontWeight: '800',
  },
  centerHomeColumn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerHomeButton: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  centerHomeNBadge: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerHomeNText: {
    fontSize: 15,
    fontWeight: '900',
    letterSpacing: -0.3,
  },
  centerHomeLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
});
