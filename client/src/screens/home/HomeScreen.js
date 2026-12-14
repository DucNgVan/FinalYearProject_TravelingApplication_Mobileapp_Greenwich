import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Image,
  Modal,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import { useThemeStore } from '../../stores/theme.store';
import { useAuthStore } from '../../stores/auth.store';
import { useItineraryStore } from '../../stores/itinerary.store';
import { useCurrencyStore } from '../../stores/currency.store';
import { useBlueprintStore } from '../../stores/blueprint.store';
import { useNotificationStore } from '../../stores/notification.store';
import apiClient from '../../api/client';
import NotificationModal from '../../components/common/NotificationModal';
import LucideIcon from '../../components/common/LucideIcon';
import LevelAvatar from '../../components/common/LevelAvatar';
import TravelerProfileModal from '../../components/common/TravelerProfileModal';
import ReportSafetyModal from '../../components/social/ReportSafetyModal';
import {
  SwapIcon,
  BellIcon,
} from '../../components/common/NomadixIcons';
import { REDESIGN_THEME } from '../../theme/designTokens';

const SUPPORTED_CURRENCIES = [
  { code: 'USD', name: 'US Dollar', symbol: '$' },
  { code: 'VND', name: 'Vietnamese Dong', symbol: '₫' },
  { code: 'EUR', name: 'Euro', symbol: '€' },
  { code: 'JPY', name: 'Japanese Yen', symbol: '¥' },
  { code: 'GBP', name: 'British Pound', symbol: '£' },
  { code: 'AUD', name: 'Australian Dollar', symbol: 'A$' },
  { code: 'CAD', name: 'Canadian Dollar', symbol: 'C$' },
  { code: 'CHF', name: 'Swiss Franc', symbol: 'CHF' },
  { code: 'SGD', name: 'Singapore Dollar', symbol: 'S$' },
  { code: 'THB', name: 'Thai Baht', symbol: '฿' },
  { code: 'KRW', name: 'South Korean Won', symbol: '₩' },
  { code: 'CNY', name: 'Chinese Yuan', symbol: '¥' },
];

const GPS_WEATHER_DATA = {
  city: 'Da Nang',
  locationLabel: 'GPS Location',
  temp: '28°C',
  condition: 'Sunny',
  icon: '☀️',
  highLow: 'High 29° • Low 23°',
  humidity: '65%',
  forecast: [
    { day: 'Today', date: 'Fri', temp: '28°', highLow: '29° / 23°', icon: '☀️', condition: 'Sunny' },
    { day: 'Tomorrow', date: 'Sat', temp: '29°', highLow: '30° / 24°', icon: '⛅', condition: 'Partly Cloudy' },
    { day: 'Sun', date: 'Sun', temp: '26°', highLow: '27° / 22°', icon: '🌧️', condition: 'Showers' },
    { day: 'Mon', date: 'Mon', temp: '28°', highLow: '29° / 23°', icon: '🌤️', condition: 'Pleasant' },
  ],
};

const normalizeSearchText = (val) =>
  String(val || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u0110\u0111]/g, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

const EXACT_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function HomeScreen({ onNavigateTab, onOpenProfile, onSelectNotification }) {
  const { colors: themeColors, mode } = useThemeStore();
  const { user } = useAuthStore();
  const trips = useItineraryStore((state) => state.trips) || [];
  const { getRate, convert, fetchRates, isLive } = useCurrencyStore();

  const [activeSegment, setActiveSegment] = useState('planned'); // 'planned' | 'archived' | 'completed'
  const [fromAmount, setFromAmount] = useState('100');
  const [fromCurrency, setFromCurrency] = useState('EUR');
  const [toCurrency, setToCurrency] = useState('USD');
  const [currencyModalVisible, setCurrencyModalVisible] = useState(false);
  const [selectingCurrencyTarget, setSelectingCurrencyTarget] = useState('from'); // 'from' | 'to'
  const [convertFormModalVisible, setConvertFormModalVisible] = useState(false);
  const [modalAmount, setModalAmount] = useState('100');
  const [inlinePickerTarget, setInlinePickerTarget] = useState(null); // null | 'from' | 'to'
  const [weatherData, setWeatherData] = useState(GPS_WEATHER_DATA);
  const [notifModalVisible, setNotifModalVisible] = useState(false);
  const [activeTravelerProfile, setActiveTravelerProfile] = useState(null);

  // Pillar 2: Privacy-First Blueprint Library State (GitHub / Notion Templates + Fork & Remix with AI)
  const blueprints = useBlueprintStore((state) => state.blueprints) || [];
  const savedBlueprintIds = useBlueprintStore((state) => state.savedBlueprintIds) || [];
  const isLoadingBlueprints = useBlueprintStore((state) => state.isLoading);
  const isForkingBlueprint = useBlueprintStore((state) => state.isForking);
  const fetchBlueprints = useBlueprintStore((state) => state.fetchBlueprints);
  const forkBlueprint = useBlueprintStore((state) => state.forkBlueprint);
  const toggleLikeBlueprint = useBlueprintStore((state) => state.toggleLikeBlueprint);
  const toggleSaveBlueprint = useBlueprintStore((state) => state.toggleSaveBlueprint);

  const unreadNotifications = useNotificationStore((state) => state.unreadCount) || 0;
  const fetchNotifications = useNotificationStore((state) => state.fetchNotifications);
  const addLocalNotification = useNotificationStore((state) => state.addNotification);

  const [activeBlueprintTab, setActiveBlueprintTab] = useState('explore'); // 'explore' | 'saved'
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPace, setSelectedPace] = useState('ALL'); // 'ALL' | 'RELAXED' | 'BALANCED' | 'PACKED'
  const [selectedCity, setSelectedCity] = useState('ALL');
  const [expandedBlueprintId, setExpandedBlueprintId] = useState(null);
  const [brokenPhotoIds, setBrokenPhotoIds] = useState(() => new Set());
  const [forkToast, setForkToast] = useState('');
  const [reportBlueprintTarget, setReportBlueprintTarget] = useState(null);
  const [reportedBlueprintIds, setReportedBlueprintIds] = useState(() => new Set());

  const handleSubmitBlueprintReport = async ({ reason, details, alsoBlock }) => {
    const target = reportBlueprintTarget;
    if (!target) return;
    try {
      const res = await apiClient.post('/social/reports', {
        targetType: 'BLUEPRINT',
        targetId: target.id,
        targetUserId: target.authorId || undefined,
        alsoBlockUserId: alsoBlock && target.authorId ? target.authorId : undefined,
        reason,
        details: details || undefined,
      });
      const payload = res?.data || res || {};
      const ticketNumber = payload?.supportTicket?.ticketNumber || '';
      setReportedBlueprintIds((prev) => {
        const next = new Set(prev);
        next.add(target.id);
        return next;
      });
      setForkToast(
        ticketNumber
          ? `Report sent · Support Ticket ${ticketNumber} created.`
          : 'Report submitted to Trust & Safety team.'
      );
      setTimeout(() => setForkToast(''), 3800);
      if (typeof addLocalNotification === 'function') {
        addLocalNotification({
          type: 'REPORT',
          title: ticketNumber ? `Report Submitted · ${ticketNumber}` : 'Report Submitted',
          message: `We received your report regarding "${target.title || 'Public Trip'}".`,
        });
      }
      if (typeof fetchNotifications === 'function') {
        fetchNotifications();
      }
    } catch (_) {
      setForkToast('Could not submit report right now. Please try again.');
      setTimeout(() => setForkToast(''), 3200);
    }
  };

  const [emailSearchApplied, setEmailSearchApplied] = useState(false);

  const handleBlueprintSearchSubmit = () => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      if (emailSearchApplied && typeof fetchBlueprints === 'function') {
        setEmailSearchApplied(false);
        fetchBlueprints();
      }
      return;
    }
    if (EXACT_EMAIL_REGEX.test(trimmed) && typeof fetchBlueprints === 'function') {
      setEmailSearchApplied(true);
      fetchBlueprints({ q: trimmed });
    }
  };

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed && emailSearchApplied && typeof fetchBlueprints === 'function') {
      setEmailSearchApplied(false);
      fetchBlueprints();
      return undefined;
    }
    if (EXACT_EMAIL_REGEX.test(trimmed) && typeof fetchBlueprints === 'function') {
      const timer = setTimeout(() => {
        setEmailSearchApplied(true);
        fetchBlueprints({ q: trimmed });
      }, 300);
      if (timer && typeof timer.unref === 'function') timer.unref();
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [searchQuery]);

  const exploreCityChips = (() => {
    const defaults = ['ALL', 'Da Nang', 'Ha Noi', 'Ho Chi Minh City', 'Phu Quoc', 'Da Lat', 'Hoi An'];
    const seen = new Set(defaults.map((c) => normalizeSearchText(c).replace(/\s+/g, '')));
    const combined = [...defaults];
    for (const bp of blueprints || []) {
      const rawCity = String(bp?.destinationCity || '').trim();
      if (!rawCity) continue;
      const key = normalizeSearchText(rawCity).replace(/\s+/g, '');
      if (key && !seen.has(key)) {
        seen.add(key);
        combined.push(rawCity);
      }
    }
    return combined;
  })();

  const filteredBlueprints = (() => {
    const rawQ = searchQuery.trim();
    const isEmailInput = rawQ.includes('@');
    const isExactEmail = EXACT_EMAIL_REGEX.test(rawQ);
    const normQ = !isEmailInput ? normalizeSearchText(rawQ) : '';
    const compactQ = normQ.replace(/\s+/g, '');
    const normCity = selectedCity !== 'ALL' ? normalizeSearchText(selectedCity) : '';
    const compactCity = normCity.replace(/\s+/g, '');

    return blueprints.filter((bp) => {
      if (reportedBlueprintIds.has(bp.id)) {
        return false;
      }
      if (activeBlueprintTab === 'saved' && !savedBlueprintIds.includes(bp.id)) {
        return false;
      }
      if (selectedPace !== 'ALL' && String(bp.tripPace || 'BALANCED').toUpperCase() !== selectedPace) {
        return false;
      }
      if (normCity) {
        const destNorm = normalizeSearchText(bp.destinationCity || '');
        const titleNorm = normalizeSearchText(bp.title || '');
        const destCompact = destNorm.replace(/\s+/g, '');
        const titleCompact = titleNorm.replace(/\s+/g, '');
        const cityMatched =
          destNorm.includes(normCity) ||
          titleNorm.includes(normCity) ||
          (compactCity.length >= 3 && (destCompact.includes(compactCity) || titleCompact.includes(compactCity)));
        if (!cityMatched) return false;
      }
      if (isEmailInput && !isExactEmail) {
        // Strict email privacy: never return partial email prefix matches
        return false;
      }
      if (normQ) {
        const stopNames = (bp.days || [])
          .flatMap((d) => (d.items || []).map((it) => it.name || it.title || ''))
          .join(' ');
        const hay = normalizeSearchText(
          `${bp.title || ''} ${bp.destinationCity || ''} ${bp.country || ''} ${bp.author?.displayName || ''} ${stopNames}`
        );
        const hayCompact = hay.replace(/\s+/g, '');
        if (!hay.includes(normQ) && !(compactQ.length >= 3 && hayCompact.includes(compactQ))) {
          return false;
        }
      }
      return true;
    });
  })();

  const handleForkBlueprint = async (bp) => {
    const forked = await forkBlueprint(bp.id, {
      tripPace: bp.tripPace || 'BALANCED',
    });
    if (forked?.itinerary) {
      setForkToast('Forked into a Private trip & remixed with Multi-Agent AI!');
      setTimeout(() => setForkToast(''), 3200);
      if (typeof onNavigateTab === 'function') {
        onNavigateTab('plan');
      }
    }
  };

  useEffect(() => {
    fetchRates('USD');
    if (typeof fetchBlueprints === 'function' && blueprints.length === 0 && !isLoadingBlueprints) {
      fetchBlueprints();
    }
    const loadWeather = async () => {
      try {
        const res = await apiClient.get('/weather/forecast', { params: { city: 'Da Nang' } });
        const weatherPayload = res?.data?.data || res?.data || res;
        if (weatherPayload && (weatherPayload.temp || weatherPayload.forecast)) {
          setWeatherData((prev) => ({
            ...prev,
            ...weatherPayload,
            city: weatherPayload.city || prev.city,
            temp: weatherPayload.temp || prev.temp,
            condition: weatherPayload.condition || prev.condition,
            icon: weatherPayload.icon || prev.icon,
            forecast: weatherPayload.forecast || prev.forecast,
          }));
        }
      } catch (e) {
        // Resilient fallback to offline GPS_WEATHER_DATA
      }
    };
    loadWeather();
  }, []);

  // Real-time Exchange rate logic powered by CurrencyRateAPI
  const rate = getRate(fromCurrency, toCurrency);
  const exchangeRate = typeof rate === 'number' && !isNaN(rate)
    ? (rate >= 100 ? Math.round(rate).toLocaleString() : rate.toFixed(4))
    : '1.0';

  const convertedAmount = (() => {
    const raw = convert(fromAmount, fromCurrency, toCurrency);
    const num = parseFloat(raw);
    if (isNaN(num)) return '0.00';
    if (toCurrency === 'VND' || toCurrency === 'JPY' || toCurrency === 'KRW') {
      return Math.round(num).toLocaleString();
    }
    return raw;
  })();

  const modalConvertedAmount = (() => {
    const raw = convert(modalAmount, fromCurrency, toCurrency);
    const num = parseFloat(raw);
    if (isNaN(num)) return '0.00';
    if (toCurrency === 'VND' || toCurrency === 'JPY' || toCurrency === 'KRW') {
      return Math.round(num).toLocaleString();
    }
    return raw;
  })();

  const handleSwapCurrency = () => {
    const temp = fromCurrency;
    setFromCurrency(toCurrency);
    setToCurrency(temp);
  };

  const isDark = mode === 'dark';
  const bg = isDark ? '#121316' : '#F8FAFC';
  const cardBg = isDark ? '#1C1D21' : '#FFFFFF';
  const textColor = isDark ? '#FFFFFF' : (REDESIGN_THEME.dark || '#0E1B2C');
  const textMuted = isDark ? '#94A3B8' : (REDESIGN_THEME.textMuted || '#5B6776');
  const borderColor = isDark ? '#2A2D35' : (REDESIGN_THEME.border || '#E3E6E0');

  const activeTrip = trips.length > 0 ? trips[0] : null;

  return (
    <View style={[styles.container, { backgroundColor: bg }]}>
      <ScrollView
        style={[styles.container, { backgroundColor: bg }]}
        contentContainerStyle={styles.contentContainer}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={Boolean(isLoadingBlueprints)}
            onRefresh={() => {
              fetchBlueprints?.();
            }}
            tintColor={textColor}
          />
        }
      >
      {/* 1. Executive Clean Header: Brand Lockup + Notifications */}
      <View style={styles.headerRow}>
        <View style={styles.brandContainer}>
          <View style={[styles.brandLogoIcon, { backgroundColor: isDark ? '#FFFFFF' : '#0E1B2C' }]}>
            <Text style={[styles.brandLogoGlyph, { color: isDark ? '#0E1B2C' : '#FFFFFF' }]}>N</Text>
          </View>
          <View>
            <Text style={[styles.brandTitle, { color: textColor }]}>NOMADIX</Text>
            <Text style={[styles.brandSubtitle, { color: textMuted }]}>Privacy-First Travel Planner</Text>
          </View>
        </View>

        <View style={styles.headerActions}>
          <TouchableOpacity
            testID="home-bell-btn"
            accessibilityRole="button"
            accessibilityLabel="Notifications"
            style={[styles.iconButton, { backgroundColor: cardBg, borderColor, position: 'relative' }]}
            onPress={() => setNotifModalVisible(true)}
            activeOpacity={0.75}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <BellIcon size={19} color={textColor} />
            {unreadNotifications > 0 ? (
              <View
                testID="home-bell-unread-badge"
                style={{
                  position: 'absolute',
                  top: -3,
                  right: -3,
                  minWidth: 18,
                  height: 18,
                  borderRadius: 9,
                  backgroundColor: '#EF4444',
                  alignItems: 'center',
                  justifyContent: 'center',
                  paddingHorizontal: 4,
                  borderWidth: 1.5,
                  borderColor: cardBg,
                }}
              >
                <Text style={{ color: '#FFFFFF', fontSize: 10, fontWeight: '800' }}>
                  {unreadNotifications > 99 ? '99+' : unreadNotifications}
                </Text>
              </View>
            ) : null}
          </TouchableOpacity>
        </View>
      </View>

      {/* VISIBLE EXPLORE VIEW: Clean Privacy-First Blueprint Library (Direct to Tabs & Cards) */}
      <View testID="home-blueprint-library" style={{ marginTop: 2 }}>
        {/* Segmented Capsule: Explore | Saved */}
        <View
          testID="blueprint-tabs-bar"
          style={[
            styles.feedTopTabsRow,
            { backgroundColor: isDark ? '#1C1D21' : '#E2E8F0', marginBottom: 12 },
          ]}
        >
          {[
            { id: 'explore', label: 'Explore' },
            { id: 'saved', label: `Saved (${savedBlueprintIds.length})` },
          ].map((tab) => {
            const active = activeBlueprintTab === tab.id;
            return (
              <TouchableOpacity
                key={tab.id}
                testID={`blueprint-tab-${tab.id}`}
                accessibilityRole="tab"
                accessibilityLabel={tab.label}
                accessibilityState={{ selected: active }}
                style={[
                  styles.feedTopTabBtn,
                  { minHeight: 40 },
                  active && [
                    styles.feedTopTabBtnActive,
                    { backgroundColor: isDark ? '#FFFFFF' : '#0E1B2C' },
                  ],
                ]}
                onPress={() => setActiveBlueprintTab(tab.id)}
                activeOpacity={0.8}
              >
                <Text
                  style={[
                    styles.feedTopTabText,
                    {
                      color: active
                        ? (isDark ? '#0E1B2C' : '#FFFFFF')
                        : (isDark ? '#94A3B8' : '#475569'),
                    },
                    active && styles.feedTopTabTextActive,
                  ]}
                >
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Search Input */}
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            height: 46,
            borderRadius: 15,
            borderWidth: 1,
            borderColor,
            backgroundColor: cardBg,
            paddingHorizontal: 14,
            gap: 10,
            marginBottom: 10,
          }}
        >
          <LucideIcon name="search" size={17} color={textMuted} />
          <TextInput
            testID="blueprint-search-input"
            value={searchQuery}
            onChangeText={setSearchQuery}
            onSubmitEditing={handleBlueprintSearchSubmit}
            returnKeyType="search"
            autoCapitalize="none"
            placeholder="Search city, plan, or exact email..."
            placeholderTextColor={textMuted}
            style={{ flex: 1, fontSize: 13.5, color: textColor }}
          />
          {searchQuery ? (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              onPress={() => setSearchQuery('')}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <LucideIcon name="x" size={16} color={textMuted} />
            </TouchableOpacity>
          ) : null}
        </View>

        {/* Pace & Destination Filter Chips */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, paddingVertical: 2 }}
          style={{ marginBottom: 8 }}
        >
          {[
            { id: 'ALL', label: 'All Paces' },
            { id: 'RELAXED', label: 'Relaxed (2-3/day)' },
            { id: 'BALANCED', label: 'Balanced (3-4/day)' },
            { id: 'PACKED', label: 'Packed (5-6/day)' },
          ].map((pace) => {
            const active = selectedPace === pace.id;
            return (
              <TouchableOpacity
                key={pace.id}
                testID={`blueprint-pace-chip-${pace.id.toLowerCase()}`}
                onPress={() => setSelectedPace(pace.id)}
                activeOpacity={0.8}
                style={{
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                  borderRadius: 99,
                  borderWidth: 1,
                  backgroundColor: active ? (isDark ? '#FFFFFF' : '#0E1B2C') : cardBg,
                  borderColor: active ? (isDark ? '#FFFFFF' : '#0E1B2C') : borderColor,
                }}
              >
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: active ? '800' : '600',
                    color: active ? (isDark ? '#0E1B2C' : '#FFFFFF') : textColor,
                  }}
                >
                  {pace.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, paddingVertical: 2 }}
          style={{ marginBottom: 14 }}
        >
          {exploreCityChips.map((city) => {
            const active = selectedCity === city;
            return (
              <TouchableOpacity
                key={city}
                testID={`blueprint-city-chip-${normalizeSearchText(city).replace(/\s+/g, '-')}`}
                onPress={() => setSelectedCity(city)}
                activeOpacity={0.8}
                style={{
                  paddingHorizontal: 12,
                  paddingVertical: 6,
                  borderRadius: 99,
                  borderWidth: 1,
                  backgroundColor: active ? (isDark ? '#24262C' : '#E2E8F0') : 'transparent',
                  borderColor: active ? (isDark ? '#475569' : '#94A3B8') : borderColor,
                }}
              >
                <Text
                  style={{
                    fontSize: 11.5,
                    fontWeight: active ? '800' : '600',
                    color: active ? textColor : textMuted,
                  }}
                >
                  {city === 'ALL' ? 'All Cities' : city}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {forkToast ? (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
              backgroundColor: '#065F46',
              paddingHorizontal: 14,
              paddingVertical: 11,
              borderRadius: 14,
              marginBottom: 12,
            }}
          >
            <LucideIcon name="check" size={16} color="#FFFFFF" />
            <Text style={{ color: '#FFFFFF', fontSize: 12.5, fontWeight: '700', flex: 1 }}>
              {forkToast}
            </Text>
          </View>
        ) : null}

        {/* Blueprint Cards List, Loading State, or Clean Empty State */}
        {isLoadingBlueprints && blueprints.length === 0 ? (
          <View
            testID="home-explore-loading"
            style={{
              backgroundColor: cardBg,
              borderColor,
              borderWidth: 1,
              borderRadius: 22,
              padding: 30,
              alignItems: 'center',
              gap: 12,
            }}
          >
            <ActivityIndicator size="small" color={isDark ? '#FFFFFF' : '#0E1B2C'} />
            <Text style={{ fontSize: 13.5, fontWeight: '700', color: textMuted }}>
              Loading Explore trips...
            </Text>
          </View>
        ) : filteredBlueprints.length === 0 ? (
          <View
            testID="blueprint-empty-state"
            style={{
              backgroundColor: cardBg,
              borderColor,
              borderWidth: 1,
              borderRadius: 22,
              padding: 26,
              alignItems: 'center',
              gap: 10,
            }}
          >
            <View
              style={{
                width: 54,
                height: 54,
                borderRadius: 18,
                backgroundColor: isDark ? '#24262C' : '#F1F5F9',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <LucideIcon name="compass" size={24} color={textColor} />
            </View>
            <Text style={{ fontSize: 16, fontWeight: '800', color: textColor, textAlign: 'center' }}>
              {activeBlueprintTab === 'saved'
                ? 'No Saved Trips Yet'
                : 'No Public Trips Found'}
            </Text>
            <Text style={{ fontSize: 12.5, color: textMuted, textAlign: 'center', lineHeight: 18 }}>
              {activeBlueprintTab === 'saved'
                ? 'Bookmark any verified route in Explore to keep it ready for your next journey.'
                : 'Every trip starts Private by default. Open any trip in Plan, tap Privacy, and opt in to share your itinerary.'}
            </Text>
            <TouchableOpacity
              testID="blueprint-open-my-trips-btn"
              onPress={() => onNavigateTab && onNavigateTab('plan')}
              activeOpacity={0.85}
              style={{
                marginTop: 6,
                paddingHorizontal: 20,
                paddingVertical: 12,
                borderRadius: 14,
                backgroundColor: isDark ? '#FFFFFF' : '#0E1B2C',
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <LucideIcon name="map" size={15} color={isDark ? '#0E1B2C' : '#FFFFFF'} />
              <Text style={{ fontSize: 13, fontWeight: '800', color: isDark ? '#0E1B2C' : '#FFFFFF' }}>
                Open My Trips
              </Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View testID="blueprint-cards-list" style={{ gap: 14, marginBottom: 16 }}>
            {filteredBlueprints.map((bp) => {
              const isSavedBp = Boolean(bp.isSavedByMe || savedBlueprintIds.includes(bp.id));
              const isLikedBp = Boolean(bp.isLikedByMe);
              const isExpanded = expandedBlueprintId === bp.id;
              const daysList = Array.isArray(bp.days) ? bp.days : [];
              const validPhotos = (Array.isArray(bp.approvedPhotos) ? bp.approvedPhotos : []).filter(
                (ph) =>
                  ph &&
                  typeof ph.photoUri === 'string' &&
                  ph.photoUri.trim().length > 0 &&
                  !ph.photoUri.includes('res.cloudinary.com/nomadix-demo') &&
                  !ph.photoUri.includes('res.cloudinary.com/nomadix/image/upload/v1/receipts/')
              );
              const hasSelectedPhotos =
                bp.privacyLevel === 'PUBLIC_BLUEPRINT_SELECTED_PHOTOS' && validPhotos.length > 0;
              const authorInfo = bp.author || {
                displayName: 'Verified Nomadix Traveler',
                level: 1,
                levelTitle: 'Novice Explorer',
                badges: [],
              };
              const authorBadges = Array.isArray(authorInfo.badges) ? authorInfo.badges.slice(0, 2) : [];
              const expenseSummary = bp.anonymizedExpenseSummary;

              return (
                <View
                  key={bp.id}
                  testID={`blueprint-card-${bp.id}`}
                  style={{
                    backgroundColor: cardBg,
                    borderColor,
                    borderWidth: 1,
                    borderRadius: 22,
                    padding: 16,
                    gap: 11,
                    shadowColor: '#0E1B2C',
                    shadowOffset: { width: 0, height: 4 },
                    shadowOpacity: isDark ? 0.25 : 0.05,
                    shadowRadius: 12,
                    elevation: 3,
                  }}
                >
                  {/* Author Trust Header (Shared By + Level Frame + Verified Badges) */}
                  <View
                    testID={`blueprint-author-${bp.id}`}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      paddingBottom: 10,
                      borderBottomWidth: 1,
                      borderBottomColor: borderColor,
                    }}
                  >
                    <TouchableOpacity
                      testID={`blueprint-author-trigger-${bp.id}`}
                      accessibilityRole="button"
                      accessibilityLabel={`View ${authorInfo.displayName || 'Traveler'} profile`}
                      activeOpacity={0.75}
                      onPress={() =>
                        setActiveTravelerProfile({
                          id: authorInfo.id || null,
                          displayName: authorInfo.displayName || 'Verified Nomadix Traveler',
                          avatarUrl: authorInfo.avatarUrl || null,
                          role: authorInfo.role || 'traveler',
                          level: authorInfo.level || 1,
                          levelTitle: authorInfo.levelTitle || 'Explorer',
                          levelFrame: authorInfo.levelFrame || null,
                          xp: authorInfo.xp || 0,
                          tripsCount: authorInfo.tripsCount ?? 1,
                          checkinsCount: authorInfo.checkinsCount ?? 0,
                          badgesCount: authorInfo.badgesCount ?? authorBadges.length,
                          earnedBadges: authorInfo.earnedBadges || authorBadges,
                        })
                      }
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}
                    >
                      <LevelAvatar
                        size={36}
                        level={authorInfo.level || 1}
                        levelFrame={authorInfo.levelFrame || null}
                        avatarUrl={authorInfo.avatarUrl || null}
                        name={authorInfo.displayName || 'Traveler'}
                        isDark={isDark}
                        frameTestID={`blueprint-author-frame-${bp.id}`}
                      />
                      <View style={{ flex: 1 }}>
                        <Text
                          style={{ fontSize: 13.5, fontWeight: '800', color: textColor }}
                          numberOfLines={1}
                        >
                          {authorInfo.displayName || 'Verified Nomadix Traveler'}
                        </Text>
                        <Text style={{ fontSize: 11, fontWeight: '600', color: textMuted, marginTop: 1 }}>
                          {authorInfo.levelTitle || 'Explorer'} · Shared Trip
                        </Text>
                        {authorBadges.length > 0 ? (
                          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 4 }}>
                            {authorBadges.map((bdg) => (
                              <View
                                key={bdg.id || bdg.name}
                                style={{
                                  flexDirection: 'row',
                                  alignItems: 'center',
                                  gap: 3,
                                  paddingHorizontal: 7,
                                  paddingVertical: 2.5,
                                  borderRadius: 99,
                                  backgroundColor:
                                    bdg.type === 'CITY'
                                      ? isDark
                                        ? 'rgba(59,130,246,0.18)'
                                        : '#EFF6FF'
                                      : isDark
                                      ? 'rgba(245,158,11,0.18)'
                                      : '#FFFBEB',
                                }}
                              >
                                <LucideIcon
                                  name={bdg.type === 'CITY' ? 'map-pin' : 'award'}
                                  size={10}
                                  color={bdg.type === 'CITY' ? '#2563EB' : '#D97706'}
                                />
                                <Text
                                  style={{
                                    fontSize: 10,
                                    fontWeight: '700',
                                    color: bdg.type === 'CITY' ? '#2563EB' : '#B45309',
                                  }}
                                >
                                  {bdg.name}
                                </Text>
                              </View>
                            ))}
                          </View>
                        ) : null}
                      </View>
                    </TouchableOpacity>

                    {/* Engagement Controls: Like & Save */}
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <TouchableOpacity
                        testID={`blueprint-like-btn-${bp.id}`}
                        accessibilityRole="button"
                        accessibilityLabel={isLikedBp ? 'Unlike blueprint' : 'Like blueprint'}
                        onPress={() => toggleLikeBlueprint?.(bp.id)}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 4,
                          paddingHorizontal: 9,
                          height: 36,
                          borderRadius: 11,
                          backgroundColor: isLikedBp
                            ? isDark
                              ? 'rgba(225,29,72,0.18)'
                              : '#FFF1F2'
                            : isDark
                            ? '#24262C'
                            : '#F1F5F9',
                        }}
                      >
                        <LucideIcon
                          name="heart"
                          size={15}
                          color={isLikedBp ? '#E11D48' : textMuted}
                        />
                        <Text
                          style={{
                            fontSize: 11.5,
                            fontWeight: '700',
                            color: isLikedBp ? '#E11D48' : textMuted,
                          }}
                        >
                          {bp.likesCount || 0}
                        </Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        testID={`blueprint-save-btn-${bp.id}`}
                        accessibilityRole="button"
                        accessibilityLabel={isSavedBp ? 'Remove saved blueprint' : 'Save blueprint'}
                        onPress={() => toggleSaveBlueprint?.(bp.id)}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 4,
                          paddingHorizontal: 9,
                          height: 36,
                          borderRadius: 11,
                          backgroundColor: isSavedBp
                            ? isDark
                              ? '#FFFFFF'
                              : '#0E1B2C'
                            : isDark
                            ? '#24262C'
                            : '#F1F5F9',
                        }}
                      >
                        <LucideIcon
                          name="bookmark"
                          size={15}
                          color={isSavedBp ? (isDark ? '#0E1B2C' : '#FFFFFF') : textMuted}
                        />
                        {typeof bp.savesCount === 'number' && bp.savesCount > 0 ? (
                          <Text
                            style={{
                              fontSize: 11.5,
                              fontWeight: '700',
                              color: isSavedBp ? (isDark ? '#0E1B2C' : '#FFFFFF') : textMuted,
                            }}
                          >
                            {bp.savesCount}
                          </Text>
                        ) : null}
                      </TouchableOpacity>

                      <TouchableOpacity
                        testID={`blueprint-more-btn-${bp.id}`}
                        accessibilityRole="button"
                        accessibilityLabel={`Report ${bp.title || 'public trip'}`}
                        onPress={() =>
                          setReportBlueprintTarget({
                            id: bp.id,
                            title: bp.title || bp.destinationCity || 'Public Trip',
                            authorId: authorInfo.id || null,
                          })
                        }
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        style={{
                          width: 34,
                          height: 36,
                          borderRadius: 11,
                          alignItems: 'center',
                          justifyContent: 'center',
                          backgroundColor: isDark ? '#24262C' : '#F1F5F9',
                        }}
                      >
                        <LucideIcon name="more-horizontal" size={16} color={textMuted} />
                      </TouchableOpacity>
                    </View>
                  </View>

                  {/* Real Traveler-Captured Horizontal Peek Photo Carousel (ONLY when author opted in!) */}
                  {validPhotos.length > 0 && (
                    <View testID={`blueprint-traveler-photos-${bp.id}`}>
                      <ScrollView
                        testID={`blueprint-traveler-carousel-${bp.id}`}
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        decelerationRate="fast"
                        snapToInterval={validPhotos.length > 1 ? 236 : undefined}
                        contentContainerStyle={{ gap: 8, flexGrow: 1 }}
                      >
                        {validPhotos.map((ph, idx) => {
                          const isBroken = brokenPhotoIds.has(ph.id);
                          const caption = ph.title || ph.locationName || '';
                          return (
                            <View
                              key={ph.id || `${bp.id}-ph-${idx}`}
                              testID={`blueprint-traveler-slide-${bp.id}-${idx}`}
                              style={{
                                width: validPhotos.length === 1 ? '100%' : 228,
                                height: 246,
                                borderRadius: 16,
                                overflow: 'hidden',
                                backgroundColor: isDark ? '#121316' : '#E2E8F0',
                                position: 'relative',
                                alignItems: 'center',
                                justifyContent: 'center',
                              }}
                            >
                              {!isBroken ? (
                                <Image
                                  testID={
                                    idx === 0
                                      ? `blueprint-traveler-primary-img-${bp.id}`
                                      : `blueprint-traveler-img-${bp.id}-${idx}`
                                  }
                                  source={{ uri: ph.photoUri }}
                                  style={StyleSheet.absoluteFill}
                                  resizeMode="cover"
                                  onError={() => {
                                    setBrokenPhotoIds((prev) => {
                                      const next = new Set(prev);
                                      next.add(ph.id);
                                      return next;
                                    });
                                  }}
                                />
                              ) : (
                                <LucideIcon name="image" size={26} color={textMuted} />
                              )}

                              {validPhotos.length > 1 ? (
                                <View
                                  style={{
                                    position: 'absolute',
                                    top: 10,
                                    right: 10,
                                    paddingHorizontal: 8,
                                    paddingVertical: 3.5,
                                    borderRadius: 99,
                                    backgroundColor: 'rgba(14,27,44,0.68)',
                                  }}
                                >
                                  <Text style={{ fontSize: 10.5, fontWeight: '800', color: '#FFFFFF' }}>
                                    {idx + 1}/{validPhotos.length}
                                  </Text>
                                </View>
                              ) : null}

                              {caption ? (
                                <View
                                  style={{
                                    position: 'absolute',
                                    left: 10,
                                    right: 10,
                                    bottom: 10,
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    gap: 5,
                                    paddingHorizontal: 10,
                                    paddingVertical: 5,
                                    borderRadius: 10,
                                    backgroundColor: 'rgba(14,27,44,0.68)',
                                  }}
                                >
                                  <LucideIcon name="map-pin" size={11} color="#34D399" />
                                  <Text
                                    style={{ fontSize: 11.5, fontWeight: '700', color: '#FFFFFF', flex: 1 }}
                                    numberOfLines={1}
                                  >
                                    {caption}
                                  </Text>
                                </View>
                              ) : null}
                            </View>
                          );
                        })}
                      </ScrollView>
                    </View>
                  )}

                  {/* Clean Route Meta Row (No stock plan cover image!) */}
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <View
                      style={{
                        paddingHorizontal: 9,
                        paddingVertical: 4,
                        borderRadius: 8,
                        backgroundColor: isDark ? '#FFFFFF' : '#0E1B2C',
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 10.5,
                          fontWeight: '800',
                          color: isDark ? '#0E1B2C' : '#FFFFFF',
                          letterSpacing: 0.4,
                        }}
                      >
                        {bp.totalDays || daysList.length || 1}D · {bp.tripPace || 'BALANCED'}
                      </Text>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                      <LucideIcon name="map-pin" size={12} color={textMuted} />
                      <Text style={{ fontSize: 12, fontWeight: '700', color: textMuted }}>
                        {bp.destinationCity} · {bp.stopCount || 0} stops
                      </Text>
                    </View>
                  </View>

                  {/* Title */}
                  <Text style={{ fontSize: 17, fontWeight: '800', color: textColor, letterSpacing: -0.2 }}>
                    {bp.title}
                  </Text>

                  {/* Verified Anonymized Expense Reference & Forks Strip (Privacy Status Pill Hidden per UX Spec) */}
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    {expenseSummary?.isVerifiedActualSpend ? (
                      <View
                        testID={`blueprint-verified-expense-${bp.id}`}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 4,
                          paddingHorizontal: 9,
                          paddingVertical: 4,
                          borderRadius: 99,
                          backgroundColor: isDark ? 'rgba(59,130,246,0.18)' : '#EFF6FF',
                        }}
                      >
                        <LucideIcon name="wallet" size={11} color="#2563EB" />
                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#2563EB' }}>
                          Verified Spend · {bp.budgetRangeLabel}
                        </Text>
                      </View>
                    ) : (
                      <View
                        style={{
                          paddingHorizontal: 9,
                          paddingVertical: 4,
                          borderRadius: 99,
                          backgroundColor: isDark ? '#24262C' : '#F1F5F9',
                        }}
                      >
                        <Text style={{ fontSize: 11, fontWeight: '700', color: textColor }}>
                          {bp.budgetRangeLabel || 'Flexible Budget'}
                        </Text>
                      </View>
                    )}

                    <Text style={{ fontSize: 11.5, fontWeight: '600', color: textMuted }}>
                      {bp.forkCount || 0} forks
                    </Text>
                  </View>

                  {/* Compact Anonymized Expense Category Breakdown (when opted in) */}
                  {expenseSummary?.isVerifiedActualSpend &&
                  Array.isArray(expenseSummary.categoryBreakdown) &&
                  expenseSummary.categoryBreakdown.length > 0 ? (
                    <View
                      style={{
                        flexDirection: 'row',
                        flexWrap: 'wrap',
                        gap: 6,
                        paddingHorizontal: 10,
                        paddingVertical: 8,
                        borderRadius: 12,
                        backgroundColor: isDark ? '#121316' : '#F8FAFC',
                        borderWidth: 1,
                        borderColor,
                      }}
                    >
                      {expenseSummary.categoryBreakdown.slice(0, 4).map((cat) => (
                        <Text
                          key={cat.category}
                          style={{ fontSize: 11, fontWeight: '600', color: textMuted }}
                        >
                          {String(cat.category).charAt(0).toUpperCase() + String(cat.category).slice(1)}{' '}
                          <Text style={{ color: textColor, fontWeight: '800' }}>{cat.percent}%</Text>
                        </Text>
                      ))}
                      <Text style={{ fontSize: 10.5, color: textMuted }}>
                        · Anonymized ref
                      </Text>
                    </View>
                  ) : null}

                  {/* Expandable Day-by-Day Route Preview */}
                  <TouchableOpacity
                    testID={`blueprint-preview-toggle-${bp.id}`}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: isExpanded }}
                    onPress={() => setExpandedBlueprintId(isExpanded ? null : bp.id)}
                    activeOpacity={0.75}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      paddingHorizontal: 12,
                      paddingVertical: 10,
                      borderRadius: 12,
                      backgroundColor: isDark ? '#121316' : '#F8FAFC',
                      borderWidth: 1,
                      borderColor,
                    }}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                      <LucideIcon name="map" size={14} color={textColor} />
                      <Text style={{ fontSize: 12.5, fontWeight: '700', color: textColor }}>
                        {isExpanded ? 'Hide Route Preview' : 'Preview Day-by-Day Route'}
                      </Text>
                    </View>
                    <LucideIcon
                      name={isExpanded ? 'chevron-up' : 'chevron-down'}
                      size={16}
                      color={textMuted}
                    />
                  </TouchableOpacity>

                  {isExpanded && (
                    <View
                      testID={`blueprint-route-preview-${bp.id}`}
                      style={{
                        borderRadius: 14,
                        backgroundColor: isDark ? '#121316' : '#F8FAFC',
                        borderWidth: 1,
                        borderColor,
                        padding: 12,
                        gap: 10,
                      }}
                    >
                      {daysList.length === 0 ? (
                        <Text style={{ fontSize: 12, color: textMuted }}>
                          Route skeleton ready to remix with Multi-Agent AI.
                        </Text>
                      ) : (
                        daysList.map((d, dIdx) => (
                          <View key={d.dayNumber || dIdx} style={{ gap: 5 }}>
                            <Text style={{ fontSize: 11, fontWeight: '800', color: textMuted, letterSpacing: 0.6 }}>
                              DAY {d.dayNumber || dIdx + 1}
                            </Text>
                            {(d.items || []).map((st, sIdx) => (
                              <View
                                key={`${dIdx}-${sIdx}`}
                                style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
                              >
                                <View
                                  style={{
                                    width: 6,
                                    height: 6,
                                    borderRadius: 3,
                                    backgroundColor: isDark ? '#FFFFFF' : '#0E1B2C',
                                  }}
                                />
                                {st.startTime ? (
                                  <Text style={{ fontSize: 11.5, fontWeight: '700', color: textMuted, width: 42 }}>
                                    {st.startTime}
                                  </Text>
                                ) : null}
                                <Text style={{ fontSize: 12.5, fontWeight: '600', color: textColor, flex: 1 }} numberOfLines={1}>
                                  {st.name || st.title}
                                </Text>
                              </View>
                            ))}
                          </View>
                        ))
                      )}
                    </View>
                  )}

                  {/* Primary Action CTA: Use This Plan */}
                  <TouchableOpacity
                    testID={`blueprint-fork-remix-btn-${bp.id}`}
                    accessibilityRole="button"
                    accessibilityLabel={`Use this plan ${bp.title}`}
                    disabled={isForkingBlueprint}
                    onPress={() => handleForkBlueprint(bp)}
                    activeOpacity={0.85}
                    style={{
                      minHeight: 46,
                      borderRadius: 14,
                      backgroundColor: isDark ? '#FFFFFF' : '#0E1B2C',
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 8,
                    }}
                  >
                    <LucideIcon name="copy" size={15} color={isDark ? '#0E1B2C' : '#FFFFFF'} />
                    <Text style={{ fontSize: 13.5, fontWeight: '800', color: isDark ? '#0E1B2C' : '#FFFFFF' }}>
                      {isForkingBlueprint ? 'Preparing your plan...' : 'Use This Plan'}
                    </Text>
                  </TouchableOpacity>
                </View>
              );
            })}
          </View>
        )}
      </View>

      {/* Hidden offscreen legacy compatibility anchor (never intercepts iOS touches) */}
      <View
        style={{ position: 'absolute', left: -9999, top: -9999, opacity: 0, height: 1, width: 1, overflow: 'hidden', zIndex: -10 }}
      >
      {/* 2. Hero Trip Card (Live Plan when trips > 0, Curated Suggestion when trips === 0) */}
      {activeTrip ? (
        <View testID="hero-trip-card" style={styles.heroCardContainer}>
          <View style={[styles.heroCardBg, { overflow: 'hidden' }]}>
            <Image
              source={{ uri: activeTrip.coverImage || 'https://images.unsplash.com/photo-1560969184-10fe8719e047?q=80&w=1000&auto=format&fit=crop' }}
              style={[StyleSheet.absoluteFill, { borderRadius: 24 }]}
              resizeMode="cover"
            />
            <View style={styles.heroOverlay}>
              <View style={styles.heroTopActions}>
                <View style={styles.recentBadge}>
                  <Text style={styles.recentBadgeText}>RECENT</Text>
                </View>

                <View style={styles.heroActionPills}>
                  <TouchableOpacity
                    style={styles.glassPillBtn}
                    activeOpacity={0.7}
                    onPress={() => onNavigateTab && onNavigateTab('plan')}
                  >
                    <Text style={styles.glassPillIcon}>Edit</Text>
                  </TouchableOpacity>
                </View>
              </View>

              <View style={styles.heroBottomContent}>
                <Text style={styles.heroTripTitle}>{activeTrip.title || 'Danang Expedition 2026'}</Text>
                <View style={styles.heroMetadataRow}>
                  <View style={styles.heroMetaPill}>
                    <LucideIcon name="calendar" size={13} color="#FFFFFF" strokeWidth={2.2} />
                    <Text style={styles.heroMetaText}>{activeTrip.days?.length || 1} days</Text>
                  </View>
                  <View style={styles.heroMetaPill}>
                    <Text style={styles.heroMetaText}>
                      {activeTrip.days?.reduce((sum, d) => sum + (d.items?.length || 0), 0) || 8} destinations
                    </Text>
                  </View>
                  <View style={styles.heroMetaPill}>
                    <LucideIcon name="users" size={13} color="#FFFFFF" strokeWidth={2.2} />
                    <Text style={styles.heroMetaText}>{activeTrip.collaborators?.length || 3} travelers</Text>
                  </View>
                </View>
              </View>
            </View>
          </View>
        </View>
      ) : (
        <View testID="hero-suggestion-card" style={styles.heroCardContainer}>
          <View style={[styles.heroCardBg, { overflow: 'hidden' }]}>
            <Image
              source={{ uri: 'https://images.unsplash.com/photo-1559592413-7cec4d0cae2b?q=80&w=1000&auto=format&fit=crop' }}
              style={[StyleSheet.absoluteFill, { borderRadius: 24 }]}
              resizeMode="cover"
            />
            <View style={styles.heroOverlay}>
              <View style={styles.heroTopActions}>
                <View style={[styles.recentBadge, { backgroundColor: '#2E7D5B' }]}>
                  <Text style={[styles.recentBadgeText, { color: '#FFFFFF' }]}>FEATURED EXPEDITION</Text>
                </View>

                <View style={styles.heroActionPills}>
                  <TouchableOpacity
                    style={[styles.glassPillBtn, { backgroundColor: '#FFFFFF', paddingHorizontal: 12 }]}
                    activeOpacity={0.8}
                    onPress={() => onNavigateTab && onNavigateTab('plan')}
                  >
                    <Text style={[styles.glassPillIcon, { color: '#0E1B2C', fontWeight: '800' }]}>+ Plan This Trip</Text>
                  </TouchableOpacity>
                </View>
              </View>

              <View style={styles.heroBottomContent}>
                <Text style={styles.heroTripTitle}>Da Nang & Hoi An 2026</Text>
                <View style={styles.heroMetadataRow}>
                  <View style={styles.heroMetaPill}>
                    <LucideIcon name="calendar" size={13} color="#FFFFFF" strokeWidth={2.2} />
                    <Text style={styles.heroMetaText}>3 days</Text>
                  </View>
                  <View style={styles.heroMetaPill}>
                    <Text style={styles.heroMetaText}>8 destinations</Text>
                  </View>
                  <View style={styles.heroMetaPill}>
                    <LucideIcon name="users" size={13} color="#FFFFFF" strokeWidth={2.2} />
                    <Text style={styles.heroMetaText}>3 travelers</Text>
                  </View>
                </View>
              </View>
            </View>
          </View>
        </View>
      )}

      {/* 3. Segmented Filter Pills: Planned, Archived, Completed (High-Contrast Flight-Style Capsule) */}
      <View
        testID="home-segmented-container"
        style={[styles.segmentedContainer, { backgroundColor: isDark ? '#1C1D21' : '#E2E8F0' }]}
      >
        <TouchableOpacity
          testID="segmented-pill-planned"
          style={[
            styles.segmentPill,
            activeSegment === 'planned' && [
              styles.segmentPillActive,
              { backgroundColor: isDark ? '#FFFFFF' : '#111827' },
            ],
          ]}
          onPress={() => setActiveSegment('planned')}
        >
          <Text
            style={[
              styles.segmentPillText,
              {
                color: activeSegment === 'planned'
                  ? (isDark ? '#111827' : '#FFFFFF')
                  : (isDark ? '#94A3B8' : '#64748B'),
              },
              activeSegment === 'planned' && styles.segmentPillTextActive,
            ]}
          >
            Planned
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          testID="segmented-pill-archived"
          style={[
            styles.segmentPill,
            activeSegment === 'archived' && [
              styles.segmentPillActive,
              { backgroundColor: isDark ? '#FFFFFF' : '#111827' },
            ],
          ]}
          onPress={() => setActiveSegment('archived')}
        >
          <Text
            style={[
              styles.segmentPillText,
              {
                color: activeSegment === 'archived'
                  ? (isDark ? '#111827' : '#FFFFFF')
                  : (isDark ? '#94A3B8' : '#64748B'),
              },
              activeSegment === 'archived' && styles.segmentPillTextActive,
            ]}
          >
            Archived
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          testID="segmented-pill-completed"
          style={[
            styles.segmentPill,
            activeSegment === 'completed' && [
              styles.segmentPillActive,
              { backgroundColor: isDark ? '#FFFFFF' : '#111827' },
            ],
          ]}
          onPress={() => setActiveSegment('completed')}
        >
          <Text
            style={[
              styles.segmentPillText,
              {
                color: activeSegment === 'completed'
                  ? (isDark ? '#111827' : '#FFFFFF')
                  : (isDark ? '#94A3B8' : '#64748B'),
              },
              activeSegment === 'completed' && styles.segmentPillTextActive,
            ]}
          >
            Completed
          </Text>
        </TouchableOpacity>
      </View>

      {/* 4. Currency Converter Widget with Flight-Card Dark Header Strip (#0E1B2C) */}
      <View
        testID="currency-converter-widget"
        style={[
          styles.executiveCardWrapper,
          {
            backgroundColor: cardBg,
            borderColor,
          },
        ]}
      >
        {/* Dark Header Strip */}
        <View
          testID="currency-header-strip"
          style={[
            styles.executiveHeaderStrip,
            { backgroundColor: isDark ? '#0B131F' : '#0E1B2C' },
          ]}
        >
          <View style={styles.headerStripLeft}>
            <SwapIcon size={15} color="#FFFFFF" />
            <View style={{ marginLeft: 8 }}>
              <Text style={styles.headerStripTitle}>CURRENCY EXCHANGE</Text>
              <Text style={styles.headerStripSubtitle}>Real-Time FX Rates</Text>
            </View>
          </View>
        </View>

        {/* Card Body */}
        <View style={styles.executiveCardBody}>
          <View style={styles.converterInputsRow}>
            {/* FROM Box */}
            <View
              style={[
                styles.currencyBox,
                { backgroundColor: isDark ? '#121316' : '#F8FAFC', borderColor },
              ]}
            >
              <TouchableOpacity
                testID="currency-from-box"
                style={{ flex: 1 }}
                onPress={() => {
                  setModalAmount(fromAmount);
                  setInlinePickerTarget(null);
                  setConvertFormModalVisible(true);
                }}
                activeOpacity={0.85}
              >
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={styles.currencyBoxLabel}>FROM</Text>
                  <Text style={{ fontSize: 9, color: textMuted, fontWeight: '700' }}>✎ TAP</Text>
                </View>
                <TextInput
                  testID="currency-from-input"
                  value={fromAmount}
                  onChangeText={setFromAmount}
                  keyboardType="numeric"
                  style={[styles.currencyAmountInput, { color: textColor }]}
                />
              </TouchableOpacity>
              <TouchableOpacity
                testID="currency-from-select"
                style={styles.currencyBadge}
                onPress={() => {
                  setSelectingCurrencyTarget('from');
                  setCurrencyModalVisible(true);
                }}
                activeOpacity={0.7}
              >
                <Text style={[styles.currencyBadgeText, { color: textColor }]}>{fromCurrency}</Text>
                <Text style={{ fontSize: 10, color: textMuted, marginLeft: 2 }}>▾</Text>
              </TouchableOpacity>
            </View>

            {/* Swap Button with Outline SwapIcon */}
            <TouchableOpacity
              testID="currency-swap-btn"
              style={[styles.swapButton, { backgroundColor: isDark ? '#334155' : '#0E1B2C' }]}
              onPress={handleSwapCurrency}
              activeOpacity={0.8}
            >
              <SwapIcon size={18} color="#FFFFFF" />
            </TouchableOpacity>

            {/* TO Box */}
            <View
              style={[
                styles.currencyBox,
                { backgroundColor: isDark ? '#121316' : '#F8FAFC', borderColor },
              ]}
            >
              <Text style={styles.currencyBoxLabel}>TO</Text>
              <Text style={[styles.currencyAmountInput, { color: textColor }]}>
                {convertedAmount}
              </Text>
              <TouchableOpacity
                testID="currency-to-select"
                style={styles.currencyBadge}
                onPress={() => {
                  setSelectingCurrencyTarget('to');
                  setCurrencyModalVisible(true);
                }}
                activeOpacity={0.7}
              >
                <Text style={[styles.currencyBadgeText, { color: textColor }]}>{toCurrency}</Text>
                <Text style={{ fontSize: 10, color: textMuted, marginLeft: 2 }}>▾</Text>
              </TouchableOpacity>
            </View>
          </View>

          <Text style={[styles.exchangeRateFormula, { color: textMuted }]}>
            1 {fromCurrency} = {exchangeRate} {toCurrency}
          </Text>
        </View>
      </View>

      {/* 5. Travel Radar & Weather Widget with Flight-Card Dark Header Strip (#0E1B2C) */}
      <View
        testID="home-travel-radar-widget"
        style={[
          styles.executiveCardWrapper,
          {
            backgroundColor: cardBg,
            borderColor,
            marginTop: 16,
          },
        ]}
      >
        <View testID="gps-weather-card">
          {/* Dark Header Strip */}
          <View
            testID="weather-header-strip"
            style={[
              styles.executiveHeaderStrip,
              { backgroundColor: isDark ? '#0B131F' : '#0E1B2C' },
            ]}
          >
            <View style={styles.headerStripLeft}>
              <Text style={{ fontSize: 16 }}>📍</Text>
              <View style={{ marginLeft: 6 }}>
                <Text style={styles.headerStripTitle}>TRAVEL RADAR & WEATHER</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 1 }}>
                  <Text style={[styles.headerStripSubtitle, { fontWeight: '700', color: '#FFFFFF' }]}>
                    {weatherData.city}
                  </Text>
                  <Text style={styles.headerStripSubtitle}>
                    • GPS Location • Humidity {weatherData.humidity || '65%'}
                  </Text>
                </View>
              </View>
            </View>
            <View testID="weather-temp-badge" style={styles.headerStripBadge}>
              <Text style={styles.headerStripBadgeText}>
                {weatherData.icon} {weatherData.temp} • {weatherData.condition}
              </Text>
            </View>
          </View>

          {/* 3-4 Day Forecast Row */}
          <View style={styles.executiveCardBody}>
            <View style={styles.forecastRow}>
              {(weatherData.forecast || []).map((fc, idx) => (
                <View
                  key={fc.day || idx}
                  testID={`weather-forecast-day-${idx}`}
                  style={[
                    styles.forecastCard,
                    {
                      backgroundColor: isDark ? '#121316' : '#F8FAFC',
                      borderColor,
                    },
                    idx === 0 && { borderColor: isDark ? '#475569' : '#0E1B2C', borderWidth: 1.5 },
                  ]}
                >
                  <Text
                    style={[
                      styles.forecastDayText,
                      { color: idx === 0 ? (isDark ? '#FFFFFF' : '#0E1B2C') : textMuted },
                    ]}
                  >
                    {fc.day}
                  </Text>
                  <Text style={styles.forecastIcon}>{fc.icon}</Text>
                  <Text style={[styles.forecastTemp, { color: textColor }]}>{fc.temp}</Text>
                  <Text style={[styles.forecastCondition, { color: textMuted }]} numberOfLines={1}>
                    {fc.condition}
                  </Text>
                  <Text style={[styles.forecastHighLow, { color: textMuted }]}>
                    {fc.highLow || fc.temp}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        </View>
      </View>

      {/* 6. Collections Card with Flight-Card Dark Header Strip (#0E1B2C) */}
      <View
        testID="collections-card"
        style={[
          styles.executiveCardWrapper,
          {
            backgroundColor: cardBg,
            borderColor,
            marginTop: 16,
          },
        ]}
      >
        <View
          testID="collections-header-strip"
          style={[
            styles.executiveHeaderStrip,
            { backgroundColor: isDark ? '#0B131F' : '#0E1B2C' },
          ]}
        >
          <View style={styles.headerStripLeft}>
            <LucideIcon name="bookmark" size={14} color="#FFFFFF" strokeWidth={2.4} />
            <View style={{ marginLeft: 8 }}>
              <Text style={styles.headerStripTitle}>COLLECTIONS</Text>
              <Text style={styles.headerStripSubtitle}>Expedition Archive</Text>
            </View>
          </View>
          <View style={styles.headerStripBadge}>
            <Text style={styles.headerStripBadgeText}>1 Explored</Text>
          </View>
        </View>

        <View style={styles.executiveCardBody}>
          <TouchableOpacity
            testID="collection-item-card"
            style={[
              styles.collectionItemCard,
              { backgroundColor: isDark ? '#161920' : '#0E1B2C' },
            ]}
            activeOpacity={0.85}
            onPress={() => onNavigateTab && onNavigateTab('plan')}
          >
            <View style={styles.collectionTextGroup}>
              <Text style={styles.collectionTitle}>Tokyo 2025</Text>
              <Text style={styles.collectionSubtitle}>Explored Itinerary</Text>
            </View>
            <View testID="home-explored-badge" style={styles.cleanCountBadge}>
              <Text style={styles.cleanCountBadgeText}>8</Text>
            </View>
          </TouchableOpacity>
        </View>
      </View>
      </View>
      </ScrollView>

      {/* Currency Selection Modal (Outside ScrollView & Conditionally Rendered for iOS Touch Safety) */}
      {currencyModalVisible && (
      <Modal
        testID="currency-picker-modal"
        visible={true}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setCurrencyModalVisible(false)}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setCurrencyModalVisible(false)}
        >
          <View
            style={[
              styles.currencyModalCard,
              { backgroundColor: isDark ? '#1C1D21' : '#FFFFFF', borderColor },
            ]}
          >
            <View style={[styles.currencyModalHeader, { borderBottomColor: borderColor }]}>
              <Text style={[styles.currencyModalTitle, { color: textColor }]}>
                Select {selectingCurrencyTarget === 'from' ? 'Source (FROM)' : 'Target (TO)'} Currency
              </Text>
              <TouchableOpacity
                onPress={() => setCurrencyModalVisible(false)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Text style={{ fontSize: 16, color: textMuted, fontWeight: '700' }}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView style={{ maxHeight: 320 }} showsVerticalScrollIndicator={false}>
              {SUPPORTED_CURRENCIES.map((c) => {
                const isSelected = selectingCurrencyTarget === 'from'
                  ? fromCurrency === c.code
                  : toCurrency === c.code;

                return (
                  <TouchableOpacity
                    key={c.code}
                    testID={`currency-option-${c.code}`}
                    style={[
                      styles.currencyModalOption,
                      isSelected && { backgroundColor: isDark ? '#2A2D35' : '#F1F5F9' },
                    ]}
                    onPress={() => {
                      if (selectingCurrencyTarget === 'from') {
                        setFromCurrency(c.code);
                      } else {
                        setToCurrency(c.code);
                      }
                      setCurrencyModalVisible(false);
                    }}
                    activeOpacity={0.7}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                      <Text style={[styles.currencyOptionCode, { color: textColor }]}>{c.code}</Text>
                      <Text style={[styles.currencyOptionName, { color: textMuted }]}>
                        {c.name} ({c.symbol})
                      </Text>
                    </View>
                    {isSelected && (
                      <Text style={{ color: '#0B7A75', fontWeight: '800' }}>✓</Text>
                    )}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        </TouchableOpacity>
      </Modal>
      )}

      {/* Dedicated Currency Exchange Form Modal (Outside ScrollView & Conditionally Rendered) */}
      {convertFormModalVisible && (
      <Modal
        testID="currency-converter-form-modal"
        visible={true}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setConvertFormModalVisible(false)}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setConvertFormModalVisible(false)}
        >
          <View
            style={[
              styles.converterFormCard,
              { backgroundColor: isDark ? '#1C1D21' : '#FFFFFF', borderColor },
            ]}
          >
            {/* Modal Header */}
            <View style={[styles.currencyModalHeader, { borderBottomColor: borderColor }]}>
              <View>
                <Text style={[styles.currencyModalTitle, { color: textColor }]}>
                  Currency Exchange Form
                </Text>
                <Text style={{ fontSize: 12, color: textMuted, marginTop: 2 }}>
                  Enter amount & convert in real-time
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setConvertFormModalVisible(false)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Text style={{ fontSize: 18, color: textMuted, fontWeight: '700' }}>✕</Text>
              </TouchableOpacity>
            </View>

            {/* Currency Selector Row with Swap in Form */}
            <View style={styles.modalCurrencyPickerRow}>
              <TouchableOpacity
                testID="modal-currency-from-btn"
                style={[
                  styles.modalCurrencyBtn,
                  { borderColor, backgroundColor: inlinePickerTarget === 'from' ? (isDark ? '#2A2D35' : '#E2E8F0') : (isDark ? '#121316' : '#F8FAFC') },
                ]}
                onPress={() => {
                  setInlinePickerTarget(inlinePickerTarget === 'from' ? null : 'from');
                }}
              >
                <Text style={styles.modalCurrencyBtnLabel}>FROM</Text>
                <Text style={[styles.modalCurrencyBtnCode, { color: textColor }]}>{fromCurrency} ▾</Text>
              </TouchableOpacity>

              <TouchableOpacity
                testID="modal-currency-swap-btn"
                style={styles.modalSwapBtn}
                onPress={handleSwapCurrency}
                activeOpacity={0.8}
              >
                <SwapIcon size={18} color="#FFFFFF" />
              </TouchableOpacity>

              <TouchableOpacity
                testID="modal-currency-to-btn"
                style={[
                  styles.modalCurrencyBtn,
                  { borderColor, backgroundColor: inlinePickerTarget === 'to' ? (isDark ? '#2A2D35' : '#E2E8F0') : (isDark ? '#121316' : '#F8FAFC') },
                ]}
                onPress={() => {
                  setInlinePickerTarget(inlinePickerTarget === 'to' ? null : 'to');
                }}
              >
                <Text style={styles.modalCurrencyBtnLabel}>TO</Text>
                <Text style={[styles.modalCurrencyBtnCode, { color: textColor }]}>{toCurrency} ▾</Text>
              </TouchableOpacity>
            </View>

            {/* Inline Currency Selector (avoids modal stacking collision) */}
            {inlinePickerTarget && (
              <View testID="inline-currency-selector" style={[styles.inlineCurrencySelector, { borderColor, backgroundColor: isDark ? '#121316' : '#F8FAFC' }]}>
                <Text style={[styles.inlineSelectorTitle, { color: textMuted }]}>
                  Select {inlinePickerTarget === 'from' ? 'Source (FROM)' : 'Target (TO)'} Currency:
                </Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.inlineChipsScroll}>
                  {SUPPORTED_CURRENCIES.map((c) => {
                    const isSelected = inlinePickerTarget === 'from' ? fromCurrency === c.code : toCurrency === c.code;
                    return (
                      <TouchableOpacity
                        key={c.code}
                        testID={`inline-currency-option-${c.code}`}
                        style={[
                          styles.inlineCurrencyChip,
                          { borderColor },
                          isSelected
                            ? { backgroundColor: '#0B7A75', borderColor: '#0B7A75' }
                            : { backgroundColor: isDark ? '#1C1D21' : '#FFFFFF' },
                        ]}
                        onPress={() => {
                          if (inlinePickerTarget === 'from') {
                            setFromCurrency(c.code);
                          } else {
                            setToCurrency(c.code);
                          }
                          setInlinePickerTarget(null);
                        }}
                        activeOpacity={0.7}
                      >
                        <Text style={[styles.inlineChipCode, { color: isSelected ? '#FFFFFF' : textColor }]}>
                          {c.code}
                        </Text>
                        <Text style={[styles.inlineChipSymbol, { color: isSelected ? 'rgba(255,255,255,0.85)' : textMuted }]}>
                          {c.symbol}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </View>
            )}

            {/* Big Amount Input Field */}
            <Text style={[styles.modalFieldLabel, { color: textMuted }]}>
              ENTER AMOUNT ({fromCurrency})
            </Text>
            <View style={[styles.modalBigInputWrap, { backgroundColor: isDark ? '#121316' : '#F8FAFC', borderColor }]}>
              <Text style={[styles.modalInputSymbol, { color: textColor }]}>
                {SUPPORTED_CURRENCIES.find((c) => c.code === fromCurrency)?.symbol || '$'}
              </Text>
              <TextInput
                testID="modal-currency-amount-input"
                value={modalAmount}
                onChangeText={setModalAmount}
                keyboardType="numeric"
                style={[styles.modalBigAmountInput, { color: textColor }]}
                placeholder="0"
                placeholderTextColor={textMuted}
              />
            </View>

            {/* Quick Preset Amount Chips */}
            <View style={styles.presetChipsRow}>
              {[50, 100, 500, 1000, 5000].map((amt) => {
                const isSelected = modalAmount === String(amt);
                return (
                  <TouchableOpacity
                    key={amt}
                    testID={`preset-amount-${amt}`}
                    style={[
                      styles.presetChip,
                      { borderColor },
                      isSelected
                        ? { backgroundColor: '#0E1B2C', borderColor: '#0E1B2C' }
                        : { backgroundColor: isDark ? '#121316' : '#F1F5F9' },
                    ]}
                    onPress={() => setModalAmount(String(amt))}
                    activeOpacity={0.7}
                  >
                    <Text
                      style={[
                        styles.presetChipText,
                        isSelected ? { color: '#FFFFFF' } : { color: textColor },
                      ]}
                    >
                      {amt >= 1000 ? `${amt / 1000}k` : amt}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Conversion Result Live Preview Box */}
            <View
              testID="modal-conversion-preview"
              style={[
                styles.modalPreviewBox,
                { backgroundColor: isDark ? '#142E25' : '#E8F5E9', borderColor: isDark ? '#1E4A3B' : '#C8E6C9' },
              ]}
            >
              <Text style={[styles.modalPreviewLabel, { color: isDark ? '#A7F3D0' : '#166534' }]}>
                YOU WILL RECEIVE APPROXIMATELY
              </Text>
              <Text style={[styles.modalPreviewAmount, { color: isDark ? '#34D399' : '#15803D' }]}>
                {modalConvertedAmount} {toCurrency}
              </Text>
              <Text style={[styles.modalPreviewFormula, { color: isDark ? '#A7F3D0' : '#2E7D5B' }]}>
                1 {fromCurrency} = {exchangeRate} {toCurrency}
              </Text>
            </View>

            {/* Action Buttons */}
            <TouchableOpacity
              testID="modal-apply-amount-btn"
              style={[styles.modalApplyBtn, { backgroundColor: '#0E1B2C' }]}
              onPress={() => {
                setFromAmount(modalAmount);
                setConvertFormModalVisible(false);
              }}
              activeOpacity={0.85}
            >
              <Text style={styles.modalApplyBtnText}>Apply & Convert</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>
      )}

      {notifModalVisible && (
        <NotificationModal
          visible={true}
          onClose={() => setNotifModalVisible(false)}
          onSelectNotification={onSelectNotification}
        />
      )}

      <TravelerProfileModal
        visible={Boolean(activeTravelerProfile)}
        userId={activeTravelerProfile?.id || null}
        initialProfile={activeTravelerProfile}
        onClose={() => setActiveTravelerProfile(null)}
      />

      <ReportSafetyModal
        visible={Boolean(reportBlueprintTarget)}
        targetType="BLUEPRINT"
        targetLabel={reportBlueprintTarget?.title || ''}
        canBlockUser={Boolean(reportBlueprintTarget?.authorId && reportBlueprintTarget.authorId !== user?.id)}
        onClose={() => setReportBlueprintTarget(null)}
        onSubmit={handleSubmitBlueprintReport}
      />

    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  contentContainer: {
    paddingHorizontal: 16,
    paddingTop: 18,
    paddingBottom: 96,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  brandContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  brandLogoIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandLogoGlyph: {
    fontSize: 20,
    fontWeight: '800',
  },
  brandTitle: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: 1,
  },
  brandSubtitle: {
    fontSize: 12,
    fontWeight: '500',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconButton: {
    width: 42,
    height: 42,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroCardContainer: {
    height: 190,
    borderRadius: 24,
    overflow: 'hidden',
    marginBottom: 16,
  },
  heroCardBg: {
    width: '100%',
    height: '100%',
  },
  heroOverlay: {
    flex: 1,
    padding: 18,
    justifyContent: 'space-between',
    backgroundColor: 'rgba(14, 27, 44, 0.45)',
    borderRadius: 24,
  },
  heroTopActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  recentBadge: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 99,
  },
  recentBadgeText: {
    color: '#0E1B2C',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
  },
  heroActionPills: {
    flexDirection: 'row',
    gap: 6,
  },
  glassPillBtn: {
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 99,
  },
  glassPillIcon: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  heroBottomContent: {},
  heroTripTitle: {
    fontSize: 26,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: -0.5,
  },
  heroMetadataRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
  },
  heroMetaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 99,
  },
  heroMetaText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  segmentedContainer: {
    flexDirection: 'row',
    borderRadius: 99,
    padding: 4,
    marginBottom: 16,
  },
  segmentPill: {
    flex: 1,
    height: 38,
    borderRadius: 99,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentPillActive: {
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  segmentPillText: {
    fontSize: 14,
    fontWeight: '600',
  },
  segmentPillTextActive: {
    fontWeight: '800',
  },
  cardContainer: {
    borderRadius: 24,
    padding: 16,
    borderWidth: 1,
  },
  executiveCardWrapper: {
    borderRadius: 22,
    borderWidth: 1,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowOffset: { width: 0, height: 3 },
    shadowRadius: 8,
    elevation: 2,
  },
  executiveHeaderStrip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  headerStripLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  headerStripTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.6,
  },
  headerStripSubtitle: {
    fontSize: 10,
    fontWeight: '500',
    color: '#94A3B8',
    marginTop: 1,
  },
  headerStripBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 99,
  },
  headerStripBadgeText: {
    color: '#F1F5F9',
    fontSize: 11,
    fontWeight: '700',
  },
  gpsRadarPill: {
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  gpsRadarPillText: {
    color: '#CBD5E1',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  executiveCardBody: {
    padding: 16,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  liveCurrencyBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 99,
    marginLeft: 8,
  },
  liveCurrencyDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#10B981',
    marginRight: 5,
  },
  liveCurrencyBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  cardSectionLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  converterInputsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  currencyBox: {
    flex: 1,
    borderRadius: 20,
    padding: 12,
    borderWidth: 1,
  },
  currencyBoxLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: '#94A3B8',
    letterSpacing: 0.5,
  },
  currencyAmountInput: {
    fontSize: 18,
    fontWeight: '800',
    marginVertical: 4,
    height: 28,
    padding: 0,
  },
  currencyBadge: {
    alignSelf: 'flex-start',
  },
  currencyBadgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  swapButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exchangeRateFormula: {
    fontSize: 12,
    marginTop: 10,
    fontWeight: '500',
  },
  gpsWeatherHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 8,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  gpsCityTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  gpsCitySub: {
    fontSize: 12,
    fontWeight: '600',
  },
  gpsWeatherHighLow: {
    fontSize: 11,
    fontWeight: '500',
    marginTop: 3,
  },
  gpsCurrentTemp: {
    fontSize: 20,
    fontWeight: '900',
  },
  gpsCurrentCondition: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2,
  },
  forecastRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
  },
  forecastCard: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 4,
    borderRadius: 16,
    borderWidth: 1,
  },
  forecastDayText: {
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 2,
  },
  forecastIcon: {
    fontSize: 20,
    marginVertical: 4,
  },
  forecastTemp: {
    fontSize: 14,
    fontWeight: '800',
  },
  forecastCondition: {
    fontSize: 9,
    fontWeight: '600',
    marginTop: 2,
    textAlign: 'center',
  },
  forecastHighLow: {
    fontSize: 9,
    fontWeight: '500',
    marginTop: 2,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  currencyModalCard: {
    width: '100%',
    maxHeight: 460,
    borderRadius: 24,
    padding: 20,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 8,
  },
  currencyModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: 14,
    borderBottomWidth: 1,
  },
  currencyModalTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  currencyModalOption: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 12,
    marginVertical: 2,
  },
  currencyOptionCode: {
    fontSize: 15,
    fontWeight: '800',
    width: 48,
  },
  currencyOptionName: {
    fontSize: 13,
    fontWeight: '500',
  },
  converterFormCard: {
    width: '92%',
    maxHeight: 560,
    borderRadius: 24,
    padding: 20,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.18,
    shadowRadius: 16,
    elevation: 10,
  },
  modalCurrencyPickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginVertical: 14,
    gap: 8,
  },
  modalCurrencyBtn: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
  },
  modalCurrencyBtnLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: '#94A3B8',
    marginBottom: 2,
  },
  modalCurrencyBtnCode: {
    fontSize: 14,
    fontWeight: '800',
  },
  modalSwapBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#0E1B2C',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalFieldLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
    marginBottom: 6,
  },
  modalBigInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 14,
    height: 54,
  },
  modalInputSymbol: {
    fontSize: 22,
    fontWeight: '800',
    marginRight: 8,
  },
  modalBigAmountInput: {
    flex: 1,
    fontSize: 22,
    fontWeight: '800',
    height: 50,
  },
  presetChipsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginVertical: 12,
    gap: 6,
  },
  presetChip: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  presetChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  modalPreviewBox: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    marginVertical: 10,
    alignItems: 'center',
  },
  modalPreviewLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  modalPreviewAmount: {
    fontSize: 22,
    fontWeight: '900',
    marginBottom: 2,
  },
  modalPreviewFormula: {
    fontSize: 11,
    fontWeight: '600',
  },
  modalApplyBtn: {
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 6,
  },
  modalApplyBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  collectionItemCard: {
    borderRadius: 20,
    paddingHorizontal: 18,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  collectionTextGroup: {},
  collectionTitle: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '800',
  },
  collectionSubtitle: {
    color: 'rgba(255, 255, 255, 0.85)',
    fontSize: 12,
    marginTop: 2,
  },
  cleanCountBadge: {
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 99,
  },
  cleanCountBadgeText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  inlineCurrencySelector: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 10,
    marginTop: 8,
    marginBottom: 4,
  },
  inlineSelectorTitle: {
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 8,
    textTransform: 'uppercase',
  },
  inlineChipsScroll: {
    gap: 8,
    paddingRight: 8,
  },
  inlineCurrencyChip: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  inlineChipCode: {
    fontSize: 13,
    fontWeight: '800',
  },
  inlineChipSymbol: {
    fontSize: 12,
    fontWeight: '600',
  },
  forumCardDesc: {
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '500',
    marginBottom: 12,
  },
  forumCityPillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 14,
  },
  forumCityPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 99,
    borderWidth: 1,
  },
  forumCityPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  forumOpenBtn: {
    height: 44,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  forumOpenBtnText: {
    fontSize: 13,
    fontWeight: '800',
  },
  // Social Travel Feed (IMG_8621 Style) & Inline Q&A Forum Styles
  newPostHeaderBtn: {
    height: 36,
    paddingHorizontal: 12,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  newPostHeaderBtnText: {
    fontSize: 12,
    fontWeight: '800',
  },
  feedTopTabBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 22,
    borderBottomWidth: 1,
    marginTop: 4,
  },
  feedTopTabsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 99,
    padding: 4,
    marginBottom: 14,
  },
  feedTopTabBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 99,
    alignItems: 'center',
    justifyContent: 'center',
  },
  feedTopTabBtnActive: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  feedTopTabText: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  feedTopTabTextActive: {
    fontWeight: '800',
  },
  feedSearchInput: {
    marginTop: 12,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13.5,
  },
  feedEmptyCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 26,
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
  },
  feedEmptyTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  feedEmptyDesc: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  feedEmptyCta: {
    marginTop: 6,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 12,
  },
  feedEmptyCtaText: {
    fontSize: 13,
    fontWeight: '800',
  },
  feedPostCard: {
    padding: 16,
    borderRadius: 20,
    borderWidth: 1,
    marginBottom: 14,
  },
  feedPostAuthorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  feedAuthorAvatarImg: {
    width: 40,
    height: 40,
    borderRadius: 20,
    marginRight: 10,
  },
  feedAuthorAvatarFallback: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  feedAuthorAvatarText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  feedAuthorName: {
    fontSize: 14.5,
    fontWeight: '800',
  },
  feedPostDate: {
    fontSize: 11.5,
    marginTop: 1,
  },
  feedLocationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 2,
  },
  feedPlaceName: {
    fontSize: 14,
    fontWeight: '800',
    flexShrink: 1,
  },
  feedRatingText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#F59E0B',
  },
  feedAddressText: {
    fontSize: 12,
    fontStyle: 'italic',
    marginBottom: 8,
  },
  feedCaptionText: {
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 8,
  },
  feedSubRatingsText: {
    fontSize: 12,
    marginBottom: 10,
  },
  feedPhotosRow: {
    gap: 8,
    paddingBottom: 10,
  },
  feedPhotoItem: {
    width: 248,
    height: 300,
    borderRadius: 14,
  },
  feedActionsBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
    paddingTop: 10,
    marginTop: 6,
    borderTopWidth: 1,
  },
  feedActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
  },
  feedActionIcon: {
    fontSize: 20,
    lineHeight: 22,
  },
  feedActionCount: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  qaInlineHero: {
    borderRadius: 18,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 12,
  },
  qaInlineEyebrow: {
    color: '#94A3B8',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.7,
    marginBottom: 3,
  },
  qaInlineTitle: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '900',
    marginBottom: 3,
  },
  qaInlineSub: {
    color: '#CBD5E1',
    fontSize: 12,
    lineHeight: 17,
  },
  qaInlineAskBtn: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 12,
  },
  qaInlineAskBtnText: {
    color: '#0E1B2C',
    fontSize: 12.5,
    fontWeight: '800',
  },
  qaCityFilterRow: {
    gap: 8,
    paddingBottom: 12,
  },
  qaCityChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 99,
    borderWidth: 1,
  },
  qaCityChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  qaQuestionCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    marginBottom: 10,
  },
  qaQuestionMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  qaQuestionCity: {
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  qaQuestionAuthor: {
    fontSize: 11,
  },
  qaQuestionTitle: {
    fontSize: 14.5,
    fontWeight: '800',
    marginBottom: 4,
  },
  qaQuestionBody: {
    fontSize: 12.5,
    lineHeight: 18,
    marginBottom: 6,
  },
  qaQuestionAnswers: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  feedModalSheet: {
    width: '92%',
    borderRadius: 22,
    borderWidth: 1,
    overflow: 'hidden',
  },
  feedComposerInput: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13.5,
  },
  feedComposerGpsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  feedComposerPhotoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  feedPublishBtn: {
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 4,
  },
  feedCommentRow: {
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  feedCommentAuthor: {
    fontSize: 12.5,
    fontWeight: '800',
    marginBottom: 2,
  },
  feedCommentText: {
    fontSize: 13.5,
    lineHeight: 19,
  },
  feedCommentInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderTopWidth: 1,
  },
  feedCommentInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13.5,
  },
  feedCommentSubmitBtn: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 12,
  },
  xpBanner: {
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: 'rgba(16,185,129,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.4)',
  },
  xpBannerText: {
    color: '#10B981',
    fontSize: 12,
    fontWeight: '800',
  },
  kolBadge: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#F59E0B',
    backgroundColor: 'rgba(245,158,11,0.14)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  categoryBadge: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#38BDF8',
    backgroundColor: 'rgba(56,189,248,0.14)',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  moreBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  safetyMenu: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 8,
    marginBottom: 8,
    flexDirection: 'row',
    gap: 14,
  },
  safetyMenuItem: {
    paddingVertical: 4,
  },
  modalBackdropCenter: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  chatCountDot: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#F97316',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  chatCountDotText: {
    color: '#FFFFFF',
    fontSize: 9.5,
    fontWeight: '900',
  },
  removePhotoChip: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: 'rgba(0,0,0,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fabButton: {
    position: 'absolute',
    right: 20,
    bottom: 20,
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 50,
    shadowColor: '#0E1B2C',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.28,
    shadowRadius: 10,
    elevation: 8,
  },
  emptyIconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  sharedPlanCard: {
    marginTop: 10,
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
    gap: 8,
  },
  sharedPlanHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sharedPlanMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    flex: 1,
  },
  sharedPlanBadge: {
    fontSize: 10.5,
    fontWeight: '800',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    overflow: 'hidden',
    letterSpacing: 0.3,
  },
  sharedPlanStat: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  sharedPlanCloneCount: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  sharedPlanTitle: {
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  sharedPlanStopsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  sharedPlanStopChip: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 4,
    maxWidth: '48%',
  },
  sharedPlanStopText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  usePlanBtn: {
    marginTop: 4,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  usePlanBtnText: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
});
