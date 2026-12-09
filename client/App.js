import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  StatusBar,
  ActivityIndicator,
  AppState,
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
import ServerStatusBanner from './src/components/common/ServerStatusBanner';
import NotificationToastBanner from './src/components/common/NotificationToastBanner';
import NotificationModal from './src/components/common/NotificationModal';
import {
  connectSocket,
  disconnectSocket,
  subscribeSocketEvent,
  handleTripRealtimeEvent,
} from './src/realtime/chatSocket';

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
      ];
      if (!(typeof process !== 'undefined' && process.env?.JEST_WORKER_ID)) {
        Promise.resolve(useNotificationStore.getState?.()?.fetchNotifications?.()).catch(() => {});
      }
      const safetyTimer = new Promise((resolve) => {
        timeoutId = setTimeout(resolve, 8000);
        if (timeoutId && typeof timeoutId.unref === 'function') timeoutId.unref();
      });

      Promise.race([Promise.allSettled(preloadPromises), safetyTimer]).finally(() => {
        if (timeoutId) clearTimeout(timeoutId);
        if (active) setIsPreloadingHome(false);
      });

      return () => {
        active = false;
        if (timeoutId) clearTimeout(timeoutId);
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

    return () => {
      unsubTrip?.();
      unsubNotif?.();
      appStateSub?.remove?.();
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

  // Post-Login Preloader: hold cleanly until Explore feed & trips are confirmed loaded
  if (showPostLoginLoader) {
    return (
      <SafeAreaProvider>
        <SafeAreaView
          testID="app-post-login-loader"
          style={[
            styles.container,
            {
              backgroundColor: isDark ? '#0B0D12' : '#0E1B2C',
              alignItems: 'center',
              justifyContent: 'center',
              paddingHorizontal: 28,
            },
          ]}
          edges={['top', 'bottom']}
        >
          <StatusBar barStyle="light-content" backgroundColor={isDark ? '#0B0D12' : '#0E1B2C'} />
          <View
            style={{
              width: 60,
              height: 60,
              borderRadius: 18,
              backgroundColor: '#FFFFFF',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 16,
            }}
          >
            <Text style={{ fontSize: 28, fontWeight: '900', color: '#0E1B2C' }}>N</Text>
          </View>
          <Text
            style={{
              fontSize: 18,
              fontWeight: '900',
              color: '#FFFFFF',
              letterSpacing: 1.6,
              marginBottom: 18,
            }}
          >
            NOMADIX
          </Text>
          <ActivityIndicator size="large" color="#34D399" />
          <Text
            style={{
              fontSize: 13.5,
              fontWeight: '600',
              color: '#CBD5E1',
              marginTop: 14,
              textAlign: 'center',
            }}
          >
            Loading your Explore feed &amp; trips...
          </Text>
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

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

        <NotificationToastBanner onOpenNotifications={() => setGlobalNotifVisible(true)} />
        {globalNotifVisible && (
          <NotificationModal
            visible={true}
            onClose={() => setGlobalNotifVisible(false)}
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
