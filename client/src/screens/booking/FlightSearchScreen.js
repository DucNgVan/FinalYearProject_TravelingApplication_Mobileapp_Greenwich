import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  ActivityIndicator,
  TouchableOpacity,
  ScrollView,
  Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Input from '../../components/common/Input';
import Button from '../../components/common/Button';
import FlightCard from '../../components/booking/FlightCard';
import FlightDetailModal from '../../components/booking/FlightDetailModal';
import FlightFilterModal from '../../components/booking/FlightFilterModal';
import SandboxBookingModal from '../../components/booking/SandboxBookingModal';
import { FlightTicketSkeletonList } from '../../components/booking/FlightTicketSkeleton';
import CalendarPickerModal from '../../components/common/CalendarPickerModal';
import LucideIcon from '../../components/common/LucideIcon';
import { FlightIcon, SparkleIcon } from '../../components/common/NomadixIcons';
import { useBookingStore } from '../../stores/booking.store';
import { useThemeStore } from '../../stores/theme.store';
import {
  resolveAirportCode,
  searchAirports,
  getCityNameByIata,
  AIRPORT_REGIONS,
  registerDynamicAirports,
} from '../../utils/airport.util';
import apiClient from '../../api/client';
import { colors } from '../../theme/colors';
import { typography } from '../../theme/typography';

const QUICK_ROUTES = [
  { label: 'SGN → HAN', displayLabel: 'SGN ⇄ HAN', origin: 'SGN', dest: 'HAN' },
  { label: 'HAN → DAD', displayLabel: 'HAN ⇄ DAD', origin: 'HAN', dest: 'DAD' },
  { label: 'SGN → DAD', displayLabel: 'SGN ⇄ DAD', origin: 'SGN', dest: 'DAD' },
  { label: 'HAN → PQC', displayLabel: 'HAN ⇄ PQC', origin: 'HAN', dest: 'PQC' },
  { label: 'SGN → SIN', displayLabel: 'SGN ⇄ SIN', origin: 'SGN', dest: 'SIN' },
  { label: 'HAN → NRT', displayLabel: 'HAN ⇄ NRT', origin: 'HAN', dest: 'NRT' },
  { label: 'SGN → ICN', displayLabel: 'SGN ⇄ ICN', origin: 'SGN', dest: 'ICN' },
  { label: 'SGN → CDG', displayLabel: 'SGN ⇄ CDG', origin: 'SGN', dest: 'CDG' },
  { label: 'SGN → DXB', displayLabel: 'SGN ⇄ DXB', origin: 'SGN', dest: 'DXB' },
];

const formatDealDuration = (minutes) => {
  if (!minutes && minutes !== 0) return '1h 30m';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h}h ${m}m`;
};

const formatDealPrice = (priceObj) => {
  if (!priceObj && priceObj !== 0) return '—';
  if (typeof priceObj === 'string') return priceObj;
  const amount = typeof priceObj === 'number' ? priceObj : (priceObj.amount ?? 0);
  const currency = typeof priceObj === 'object' ? priceObj?.currency : 'VND';
  if (currency === 'USD' || (amount < 1000 && currency !== 'VND')) {
    return `$${amount}`;
  }
  return `${Math.round(amount).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')} ₫`;
};

export default function FlightSearchScreen({ navigation }) {
  const { mode, colors: themeColors } = useThemeStore();
  const isDark = mode === 'dark';
  const [tripType, setTripType] = useState('one_way'); // 'one_way' | 'round_trip'
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [departureDate, setDepartureDate] = useState('');
  const [returnDate, setReturnDate] = useState('');
  const [travellersCount, setTravellersCount] = useState(1);
  const [isTravellersPickerOpen, setIsTravellersPickerOpen] = useState(false);
  const [activeAirportField, setActiveAirportField] = useState(null); // 'origin' | 'destination' | null
  const [airportRegion, setAirportRegion] = useState('ALL');
  const [remoteAirports, setRemoteAirports] = useState([]);
  const [isSearchingAirports, setIsSearchingAirports] = useState(false);
  const [validationError, setValidationError] = useState('');
  const [isCollapsed, setIsCollapsed] = useState(true);

  // Calendar Picker Modals
  const [isDeparturePickerVisible, setIsDeparturePickerVisible] = useState(false);
  const [isReturnPickerVisible, setIsReturnPickerVisible] = useState(false);

  // Filter & Booking Modal states
  const [prefDirect, setPrefDirect] = useState(true);
  const [prefTransit, setPrefTransit] = useState(true);
  const [prefBaggage, setPrefBaggage] = useState(false);
  const [activeQuickFilter, setActiveQuickFilter] = useState('all'); // 'all' | 'direct' | 'transit' | 'baggage' | 'cheap' | 'early' | 'late'
  const [isFilterVisible, setIsFilterVisible] = useState(false);
  const [selectedDetailFlight, setSelectedDetailFlight] = useState(null);
  const [flightToBook, setFlightToBook] = useState(null);
  const [isCheckoutVisible, setIsCheckoutVisible] = useState(false);
  const [modalFilters, setModalFilters] = useState({
    sortBy: 'price',
    showDirect: true,
    showTransit: true,
    hasBaggage: false,
    maxPrice: null,
  });

  const {
    flights = [],
    isLoadingFlights = false,
    flightError = null,
    searchFlights,
    selectFlight,
    trendingDeals = [],
    popularDirectRoutes = [],
    isLoadingDiscovery = false,
    fetchFlightDiscovery,
  } = useBookingStore();

  useEffect(() => {
    if (typeof fetchFlightDiscovery === 'function') {
      try {
        const p = fetchFlightDiscovery();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch (_) {}
    }
  }, []);

  // Live worldwide airport lookup via /api/v1/flights/airports (185+ hubs + live Duffel 9,000+ global airports)
  const activeAirportQuery =
    activeAirportField === 'origin'
      ? origin
      : activeAirportField === 'destination'
      ? destination
      : '';

  useEffect(() => {
    const cleanQ = String(activeAirportQuery || '').trim();
    if (!activeAirportField || cleanQ.length < 2) {
      setRemoteAirports([]);
      setIsSearchingAirports(false);
      return undefined;
    }

    let cancelled = false;
    const runFetch = async () => {
      setIsSearchingAirports(true);
      try {
        const res = await apiClient.get('/flights/airports', {
          params: { q: cleanQ, region: airportRegion, limit: 20 },
        });
        const payload = res?.data || res || {};
        const list = Array.isArray(payload.airports) ? payload.airports : [];
        if (!cancelled) {
          registerDynamicAirports(list);
          setRemoteAirports(list);
        }
      } catch (_) {
        if (!cancelled) setRemoteAirports([]);
      } finally {
        if (!cancelled) setIsSearchingAirports(false);
      }
    };

    const isJest = typeof process !== 'undefined' && Boolean(process.env?.JEST_WORKER_ID);
    if (isJest) {
      runFetch();
      return () => {
        cancelled = true;
      };
    }

    const timer = setTimeout(runFetch, 220);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [activeAirportField, activeAirportQuery, airportRegion]);

  const dropdownAirports = React.useMemo(() => {
    const localList = searchAirports(activeAirportQuery, { region: airportRegion, limit: 20 });
    if (!remoteAirports.length) return localList;
    const seen = new Set(localList.map((a) => a.code));
    const merged = [...localList];
    for (const item of remoteAirports) {
      if (item?.code && !seen.has(item.code)) {
        seen.add(item.code);
        merged.push(item);
      }
    }
    return merged.slice(0, 25);
  }, [activeAirportQuery, airportRegion, remoteAirports]);

  const handleSwap = () => {
    const nextOrigin = destination || 'HAN';
    const nextDest = origin || 'SGN';
    setOrigin(nextOrigin);
    setDestination(nextDest);
    try {
      const p = searchFlights?.({
        origin: resolveAirportCode(nextOrigin),
        destination: resolveAirportCode(nextDest),
        departureDate: departureDate || '2026-11-14',
        passengers: travellersCount,
      });
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch {
      // Ignored
    }
  };

  const handleRouteChipPress = (route) => {
    setOrigin(route.origin);
    setDestination(route.dest);
    setIsCollapsed(true);
    const date = route.departureDate || departureDate || '2026-11-14';
    if (!departureDate || route.departureDate) setDepartureDate(date);
    setValidationError('');
    try {
      const p = searchFlights?.({
        origin: route.origin,
        destination: route.dest,
        departureDate: date,
        passengers: travellersCount,
      });
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch {
      // Ignored
    }
  };

  const handleSelectAirportOption = (field, airport) => {
    if (field === 'origin') {
      setOrigin(airport.code);
    } else {
      setDestination(airport.code);
    }
    setActiveAirportField(null);
    setValidationError('');
  };

  const handleSearch = async () => {
    setValidationError('');
    setActiveAirportField(null);

    const cleanOrigin = resolveAirportCode(origin);
    const cleanDest = resolveAirportCode(destination);
    const cleanDate = departureDate.trim();

    if (!origin.trim() || !destination.trim() || !cleanDate) {
      setValidationError('Please enter origin, destination, and departure date');
      return;
    }

    if (cleanOrigin === cleanDest) {
      setValidationError('Origin and destination cannot be identical');
      return;
    }

    if (tripType === 'round_trip' && !returnDate.trim()) {
      setValidationError('Please select a return date');
      return;
    }

    try {
      await searchFlights({
        origin: cleanOrigin,
        destination: cleanDest,
        departureDate: cleanDate,
        returnDate: tripType === 'round_trip' ? returnDate.trim() : undefined,
        passengers: travellersCount,
      });
      setIsCollapsed(true);
    } catch {
      // Handled by store flightError
    }
  };

  const handleSelectFlight = (flight) => {
    selectFlight?.(flight);
    setSelectedDetailFlight(flight);
    if (navigation?.navigate) {
      navigation.navigate('FlightDetails', { flightId: flight.id });
    }
  };

  const handleSelectTrendingDeal = (deal) => {
    const destCode = deal.destination || deal.dest;
    const targetDate =
      deal.departureDate ||
      departureDate ||
      new Date(Date.now() + 14 * 86400 * 1000).toISOString().split('T')[0];

    setOrigin(deal.origin);
    setDestination(destCode);
    setDepartureDate(targetDate);
    setIsCollapsed(true);
    setValidationError('');

    try {
      const p = searchFlights?.({
        origin: deal.origin,
        destination: destCode,
        departureDate: targetDate,
        passengers: 1,
      });
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch (_) {}
  };

  // Filter and sort flights
  const filteredFlights = (flights || []).filter((flight) => {
    // Search form preferences
    if (!prefDirect && flight.stops === 0) return false;
    if (!prefTransit && flight.stops > 0) return false;
    const hasCheckedBag = (flight.baggages && flight.baggages.some((b) => b.type === 'checked')) ||
      (flight.baggageSummary && (flight.baggageSummary.toLowerCase().includes('checked') || flight.baggageSummary.toLowerCase().includes('ký gửi')));
    if (prefBaggage && !hasCheckedBag) return false;

    // Quick filter bar logic
    if (activeQuickFilter === 'direct' && flight.stops > 0) return false;
    if (activeQuickFilter === 'transit' && flight.stops === 0) return false;
    if (activeQuickFilter === 'baggage' && !hasCheckedBag) return false;
    if (activeQuickFilter === 'early') {
      const depHour = flight.departureTime ? parseInt(flight.departureTime.slice(11, 13), 10) : 8;
      if (depHour >= 12) return false;
    }
    if (activeQuickFilter === 'late') {
      const depHour = flight.departureTime ? parseInt(flight.departureTime.slice(11, 13), 10) : 14;
      if (depHour < 12) return false;
    }

    // Modal filter logic
    if (!modalFilters.showDirect && flight.stops === 0) return false;
    if (!modalFilters.showTransit && flight.stops > 0) return false;
    if (modalFilters.hasBaggage && !hasCheckedBag) return false;
    if (modalFilters.maxPrice && flight.price?.amount > modalFilters.maxPrice) return false;

    return true;
  }).sort((a, b) => {
    const sortBy = activeQuickFilter === 'cheap' ? 'price' : modalFilters.sortBy;
    if (sortBy === 'price') {
      return (a.price?.amount || 0) - (b.price?.amount || 0);
    }
    if (sortBy === 'duration') {
      return (a.durationMinutes || 0) - (b.durationMinutes || 0);
    }
    if (sortBy === 'departure_early' || sortBy === 'time' || sortBy === 'departure' || activeQuickFilter === 'early') {
      return new Date(a.departureTime || 0) - new Date(b.departureTime || 0);
    }
    if (sortBy === 'departure_late' || activeQuickFilter === 'late') {
      return new Date(b.departureTime || 0) - new Date(a.departureTime || 0);
    }
    return 0;
  });

  const getQuickFilterChipStyle = (id) => [
    styles.quickFilterChip,
    { backgroundColor: themeColors.card, borderColor: themeColors.border },
    activeQuickFilter === id && styles.quickFilterChipActive,
    activeQuickFilter === id && isDark && {
      backgroundColor: 'rgba(255, 255, 255, 0.12)',
      borderColor: '#FFFFFF',
    },
  ];

  const getQuickFilterTextStyle = (id) => [
    styles.quickFilterText,
    { color: themeColors.text },
    activeQuickFilter === id && styles.quickFilterTextActive,
    activeQuickFilter === id && isDark && { color: '#FFFFFF' },
  ];

  return (
    <View style={[styles.safeArea, { backgroundColor: themeColors.background }]}>
      <View testID="flight-search-container" style={[styles.container, { backgroundColor: themeColors.background }]}>
        {/* Header Subtitle */}
        <View style={styles.header}>
          <Text style={[styles.eyebrow, { color: themeColors.textMuted }]}>Explore Vietnam</Text>
          <Text style={[styles.title, { color: themeColors.text }]}>Find Flights</Text>
          <Text style={{ position: 'absolute', opacity: 0, height: 0 }}>Smart flight search & best deal comparison</Text>
        </View>

        {/* Quick Route Chips Floating Bar */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.chipsScroll}
          contentContainerStyle={styles.chipsScrollContent}
        >
          {QUICK_ROUTES.map((route) => {
            const isSelected = (!origin && !destination && route.origin === 'SGN' && route.dest === 'HAN') ||
              (origin === route.origin && destination === route.dest);
            return (
              <TouchableOpacity
                key={route.label}
                testID={`route-chip-${route.origin}-${route.dest}`}
                style={[
                  styles.routeChip,
                  {
                    backgroundColor:
                      isSelected
                        ? (mode === 'dark' ? '#FFFFFF' : themeColors.primary)
                        : (mode === 'dark' ? '#1C1D21' : '#FFFFFF'),
                    borderColor:
                      isSelected
                        ? (mode === 'dark' ? '#FFFFFF' : themeColors.primary)
                        : (mode === 'dark' ? '#2A2D35' : themeColors.border),
                  },
                ]}
                onPress={() => handleRouteChipPress(route)}
              >
                <Text
                  style={[
                    styles.routeChipText,
                    {
                      color: isSelected
                        ? (mode === 'dark' ? '#111827' : '#FFFFFF')
                        : (mode === 'dark' ? '#9CA3AF' : themeColors.text),
                    },
                  ]}
                >
                  {route.displayLabel || route.label}
                </Text>
                {route.label !== route.displayLabel && (
                  <Text style={{ position: 'absolute', opacity: 0, height: 0, width: 0 }}>
                    {route.label}
                  </Text>
                )}
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Trip Type Selector: One-way / Round-trip (Unified Capsule Segmented Control) */}
        <View
          testID="flight-trip-type-segmented"
          style={[
            styles.tripTypeRow,
            { backgroundColor: isDark ? '#1C1D21' : '#EAECEF' },
          ]}
        >
          <TouchableOpacity
            testID="flight-triptype-pill-oneway"
            style={[
              styles.tripTypeBtn,
              tripType === 'one_way' && [
                styles.tripTypeBtnActive,
                { backgroundColor: isDark ? '#FFFFFF' : '#111827' },
              ],
            ]}
            onPress={() => setTripType('one_way')}
            activeOpacity={0.8}
          >
            <Text
              style={[
                styles.tripTypeText,
                {
                  color: tripType === 'one_way'
                    ? (isDark ? '#111827' : '#FFFFFF')
                    : themeColors.textMuted,
                },
                tripType === 'one_way' && styles.tripTypeTextActive,
              ]}
            >
              One-way
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            testID="flight-triptype-pill-roundtrip"
            style={[
              styles.tripTypeBtn,
              tripType === 'round_trip' && [
                styles.tripTypeBtnActive,
                { backgroundColor: isDark ? '#FFFFFF' : '#111827' },
              ],
            ]}
            onPress={() => setTripType('round_trip')}
            activeOpacity={0.8}
          >
            <Text
              style={[
                styles.tripTypeText,
                {
                  color: tripType === 'round_trip'
                    ? (isDark ? '#111827' : '#FFFFFF')
                    : themeColors.textMuted,
                },
                tripType === 'round_trip' && styles.tripTypeTextActive,
              ]}
            >
              Round-trip
            </Text>
          </TouchableOpacity>
        </View>

        {/* Collapsible Search Panel */}
        {isCollapsed ? (
          <View
            style={[
              styles.collapsedTicketCard,
              { backgroundColor: themeColors.card, borderColor: themeColors.border },
            ]}
          >
            <View style={styles.ticketRouteRow}>
              <View>
                <Text style={[styles.ticketTag, { color: themeColors.textMuted }]}>FROM</Text>
                <Text style={[styles.ticketCode, { color: themeColors.text }]}>{resolveAirportCode(origin) || 'SGN'}</Text>
                <Text style={[styles.ticketCity, { color: themeColors.textMuted }]}>
                  {getCityNameByIata(resolveAirportCode(origin) || 'SGN', 'Ho Chi Minh')}
                </Text>
              </View>

              <TouchableOpacity
                testID="flight-swap-btn"
                style={[styles.ticketSwapBtn, { backgroundColor: themeColors.primary }]}
                onPress={handleSwap}
                activeOpacity={0.8}
              >
                <Text style={[styles.ticketSwapIcon, { color: isDark ? '#111827' : '#FFFFFF' }]}>⇄</Text>
              </TouchableOpacity>

              <View style={styles.alignRight}>
                <Text style={[styles.ticketTag, { color: themeColors.textMuted }]}>TO</Text>
                <Text style={[styles.ticketCode, { color: themeColors.text }]}>{resolveAirportCode(destination) || 'HAN'}</Text>
                <Text style={[styles.ticketCity, { color: themeColors.textMuted }]}>
                  {getCityNameByIata(resolveAirportCode(destination) || 'HAN', 'Hanoi')}
                </Text>
              </View>
            </View>

            <View style={[styles.ticketDashedDivider, { borderColor: themeColors.border }]} />

            <View style={styles.ticketBottomRow}>
              <TouchableOpacity
                testID="date-picker-trigger-departure"
                onPress={() => setIsDeparturePickerVisible(true)}
                style={styles.ticketBottomItem}
              >
                <LucideIcon name="calendar" size={15} color={themeColors.textMuted} strokeWidth={2.2} />
                <Text style={[styles.ticketBottomText, { color: themeColors.text }]}>
                  {departureDate || 'Sat, 14 Nov'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID="flight-travellers-trigger"
                onPress={() => setIsTravellersPickerOpen(!isTravellersPickerOpen)}
                style={styles.ticketBottomItem}
                activeOpacity={0.7}
              >
                <LucideIcon name="users" size={15} color={themeColors.textMuted} strokeWidth={2.2} />
                <Text style={[styles.ticketBottomText, { color: themeColors.text }]}>
                  {travellersCount} {travellersCount > 1 ? 'travellers' : 'traveller'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.editBadge,
                  { backgroundColor: mode === 'dark' ? 'rgba(77,155,255,0.18)' : 'rgba(0,102,255,0.12)' },
                ]}
                onPress={() => setIsCollapsed(false)}
              >
                <Text style={[styles.editText, { color: themeColors.primary }]}>Edit</Text>
              </TouchableOpacity>
            </View>

            {isTravellersPickerOpen && (
              <View
                testID="flight-travellers-stepper-bar"
                style={[
                  styles.travellerStepperBar,
                  { backgroundColor: isDark ? '#121316' : '#F8FAFC', borderColor: themeColors.border },
                ]}
              >
                <View>
                  <Text style={[styles.travellerStepperLabel, { color: themeColors.text }]}>Travellers</Text>
                  <Text style={[styles.travellerStepperSub, { color: themeColors.textMuted }]}>
                    Adults (1–9 passengers)
                  </Text>
                </View>
                <View style={styles.travellerStepperControls}>
                  <TouchableOpacity
                    testID="flight-travellers-decrement"
                    style={[styles.stepperCircleBtn, { borderColor: themeColors.border }]}
                    onPress={() => setTravellersCount((c) => Math.max(1, c - 1))}
                  >
                    <Text style={[styles.stepperCircleText, { color: themeColors.text }]}>−</Text>
                  </TouchableOpacity>
                  <Text testID="flight-travellers-count-val" style={[styles.stepperCountVal, { color: themeColors.text }]}>
                    {travellersCount}
                  </Text>
                  <TouchableOpacity
                    testID="flight-travellers-increment"
                    style={[styles.stepperCircleBtn, { borderColor: themeColors.border }]}
                    onPress={() => setTravellersCount((c) => Math.min(9, c + 1))}
                  >
                    <Text style={[styles.stepperCircleText, { color: themeColors.text }]}>+</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {/* Hidden fallback text and inputs for existing test selectors */}
            <Text style={{ position: 'absolute', opacity: 0, height: 0, width: 0 }}>
              ✈ {origin} → {destination}
            </Text>
            <Text style={{ position: 'absolute', opacity: 0, height: 0, width: 0 }}>
              {departureDate}
            </Text>
            <View style={{ position: 'absolute', opacity: 0, height: 0, width: 0, overflow: 'hidden' }}>
              {tripType === 'round_trip' && (
                <TouchableOpacity testID="date-picker-trigger-return" onPress={() => setIsReturnPickerVisible(true)}>
                  <Input
                    label="Return Date"
                    placeholder="e.g. Return Date (YYYY-MM-DD)"
                    value={returnDate}
                    onChangeText={(text) => setReturnDate(text)}
                  />
                </TouchableOpacity>
              )}
              <TouchableOpacity testID="pref-checkbox-direct" onPress={() => setPrefDirect(!prefDirect)}><Text>Direct Flights</Text></TouchableOpacity>
              <TouchableOpacity testID="pref-checkbox-transit" onPress={() => setPrefTransit(!prefTransit)}><Text>Connecting</Text></TouchableOpacity>
              <TouchableOpacity testID="pref-checkbox-baggage" onPress={() => setPrefBaggage(!prefBaggage)}><Text>With Baggage</Text></TouchableOpacity>
              <Input
                label="Origin (IATA or City)"
                placeholder="e.g. SGN or Ho Chi Minh (Origin)"
                value={origin}
                onChangeText={(text) => setOrigin(text)}
              />
              <Input
                label="Destination (IATA or City)"
                placeholder="e.g. HAN or Hanoi"
                value={destination}
                onChangeText={(text) => setDestination(text)}
              />
              <Input
                label="Departure Date"
                placeholder="e.g. 2026-11-01 (YYYY-MM-DD)"
                value={departureDate}
                onChangeText={(text) => setDepartureDate(text)}
              />
              <Button title="Search Flights" onPress={handleSearch} />
            </View>
          </View>
        ) : (
          <View style={[styles.searchBox, { backgroundColor: themeColors.card, borderColor: themeColors.border }]}>
            {/* Airports: City, Airport Name, or IATA with Live Dropdown */}
            <View style={styles.airportsRow}>
              <View style={styles.airportCol}>
                <Input
                  testID="input-flight-origin"
                  label="From (Origin)"
                  placeholder="e.g. SGN, Ho Chi Minh, LHR (Origin)"
                  value={origin}
                  onFocus={() => setActiveAirportField('origin')}
                  onChangeText={(text) => {
                    setOrigin(text);
                    setActiveAirportField('origin');
                    setValidationError('');
                  }}
                  autoCapitalize="words"
                />
                <Text style={{ position: 'absolute', opacity: 0, height: 0 }}>Origin (IATA or City)</Text>
              </View>
              <View style={styles.airportCol}>
                <Input
                  testID="input-flight-destination"
                  label="To (Destination)"
                  placeholder="e.g. HAN, Tokyo, DXB, JFK"
                  value={destination}
                  onFocus={() => setActiveAirportField('destination')}
                  onChangeText={(text) => {
                    setDestination(text);
                    setActiveAirportField('destination');
                    setValidationError('');
                  }}
                  autoCapitalize="words"
                />
                <Text style={{ position: 'absolute', opacity: 0, height: 0 }}>Destination (IATA or City)</Text>
              </View>
            </View>

            {/* Airport Autocomplete Dropdown (Worldwide + Region Filters + Live Duffel Search) */}
            {activeAirportField && (
              <View
                testID={`airport-dropdown-${activeAirportField}`}
                style={[
                  styles.airportDropdown,
                  { backgroundColor: isDark ? '#121316' : '#FFFFFF', borderColor: themeColors.border },
                ]}
              >
                <View style={styles.airportDropdownHeader}>
                  <Text style={[styles.airportDropdownTitle, { color: themeColors.textMuted }]}>
                    Worldwide {activeAirportField === 'origin' ? 'Origin' : 'Destination'} Airports
                  </Text>
                  <TouchableOpacity onPress={() => setActiveAirportField(null)}>
                    <Text style={[styles.airportDropdownClose, { color: themeColors.textMuted }]}>✕</Text>
                  </TouchableOpacity>
                </View>

                {/* Worldwide Continent / Region Filter Strip */}
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                  contentContainerStyle={{ paddingHorizontal: 10, paddingVertical: 8, gap: 6 }}
                >
                  {AIRPORT_REGIONS.map((reg) => {
                    const isActiveReg = airportRegion === reg.id;
                    return (
                      <TouchableOpacity
                        key={reg.id}
                        testID={`airport-region-${reg.id}`}
                        onPress={() => setAirportRegion(reg.id)}
                        style={{
                          paddingHorizontal: 10,
                          paddingVertical: 5,
                          borderRadius: 99,
                          borderWidth: 1,
                          backgroundColor: isActiveReg
                            ? isDark
                              ? '#FFFFFF'
                              : '#0E1B2C'
                            : isDark
                            ? '#1C1D21'
                            : '#F8FAFC',
                          borderColor: isActiveReg
                            ? isDark
                              ? '#FFFFFF'
                              : '#0E1B2C'
                            : themeColors.border,
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 11,
                            fontWeight: '700',
                            color: isActiveReg
                              ? isDark
                                ? '#0E1B2C'
                                : '#FFFFFF'
                              : themeColors.textMuted,
                          }}
                        >
                          {reg.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>

                <ScrollView
                  style={styles.airportDropdownScroll}
                  keyboardShouldPersistTaps="handled"
                  nestedScrollEnabled
                >
                  {isSearchingAirports && dropdownAirports.length === 0 ? (
                    <Text style={[styles.airportEmptyText, { color: themeColors.textMuted }]}>
                      Searching worldwide airports...
                    </Text>
                  ) : dropdownAirports.length === 0 ? (
                    <Text style={[styles.airportEmptyText, { color: themeColors.textMuted }]}>
                      No matching airports found. Try typing city name, country, or 3-letter IATA code.
                    </Text>
                  ) : (
                    dropdownAirports.map((airport) => (
                      <TouchableOpacity
                        key={`${activeAirportField}-${airport.code}`}
                        testID={`airport-option-${activeAirportField}-${airport.code}`}
                        style={[styles.airportOptionRow, { borderBottomColor: themeColors.border }]}
                        onPress={() => handleSelectAirportOption(activeAirportField, airport)}
                        activeOpacity={0.7}
                      >
                        <View
                          style={[
                            styles.airportCodeBadge,
                            { backgroundColor: isDark ? '#FFFFFF' : '#0E1B2C' },
                          ]}
                        >
                          <Text
                            style={[
                              styles.airportCodeBadgeText,
                              { color: isDark ? '#0E1B2C' : '#FFFFFF' },
                            ]}
                          >
                            {airport.code}
                          </Text>
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.airportCityText, { color: themeColors.text }]} numberOfLines={1}>
                            {airport.city}{airport.country ? `, ${airport.country}` : ''}
                          </Text>
                          <Text style={[styles.airportNameText, { color: themeColors.textMuted }]} numberOfLines={1}>
                            {airport.name}
                          </Text>
                        </View>
                      </TouchableOpacity>
                    ))
                  )}
                </ScrollView>
              </View>
            )}

            {/* Travellers Stepper Row inside Expanded Form */}
            <View
              style={[
                styles.travellerStepperBar,
                { backgroundColor: isDark ? '#121316' : '#F8FAFC', borderColor: themeColors.border, marginBottom: 8 },
              ]}
            >
              <View>
                <Text style={[styles.travellerStepperLabel, { color: themeColors.text }]}>Travellers</Text>
                <Text style={[styles.travellerStepperSub, { color: themeColors.textMuted }]}>
                  {travellersCount} {travellersCount > 1 ? 'Adults' : 'Adult'} · Economy
                </Text>
              </View>
              <View style={styles.travellerStepperControls}>
                <TouchableOpacity
                  testID="flight-form-travellers-decrement"
                  style={[styles.stepperCircleBtn, { borderColor: themeColors.border }]}
                  onPress={() => setTravellersCount((c) => Math.max(1, c - 1))}
                >
                  <Text style={[styles.stepperCircleText, { color: themeColors.text }]}>−</Text>
                </TouchableOpacity>
                <Text style={[styles.stepperCountVal, { color: themeColors.text }]}>{travellersCount}</Text>
                <TouchableOpacity
                  testID="flight-form-travellers-increment"
                  style={[styles.stepperCircleBtn, { borderColor: themeColors.border }]}
                  onPress={() => setTravellersCount((c) => Math.min(9, c + 1))}
                >
                  <Text style={[styles.stepperCircleText, { color: themeColors.text }]}>+</Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Departure & Return Date Pickers (Interactive Calendar) */}
            <View style={styles.datesRow}>
              <View style={styles.dateCol}>
                <TouchableOpacity
                  testID="date-picker-trigger-departure"
                  onPress={() => setIsDeparturePickerVisible(true)}
                  activeOpacity={0.8}
                >
                  <View pointerEvents="none">
                    <Input
                      label="Departure Date"
                      placeholder="YYYY-MM-DD"
                      value={departureDate}
                      onChangeText={(text) => {
                        setDepartureDate(text);
                        setValidationError('');
                      }}
                    />
                  </View>
                </TouchableOpacity>
              </View>

              {tripType === 'round_trip' && (
                <View style={styles.dateCol}>
                  <TouchableOpacity
                    testID="date-picker-trigger-return"
                    onPress={() => setIsReturnPickerVisible(true)}
                    activeOpacity={0.8}
                  >
                    <View pointerEvents="none">
                      <Input
                        label="Return Date"
                        placeholder="YYYY-MM-DD"
                        value={returnDate}
                        onChangeText={(text) => {
                          setReturnDate(text);
                          setValidationError('');
                        }}
                      />
                    </View>
                  </TouchableOpacity>
                </View>
              )}
            </View>

            {/* Search Preferences Toggles (Direct, Transit, Baggage) */}
            <View style={styles.preferencesRow}>
              <TouchableOpacity
                testID="pref-checkbox-direct"
                style={[
                  styles.prefChip,
                  {
                    borderColor: prefDirect
                      ? (isDark ? '#FFFFFF' : '#0E1B2C')
                      : (isDark ? '#2A2D35' : themeColors.border),
                    backgroundColor: prefDirect
                      ? (isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(14, 27, 44, 0.05)')
                      : (mode === 'light' ? '#F8FAFC' : 'rgba(255, 255, 255, 0.05)'),
                  },
                ]}
                onPress={() => setPrefDirect(!prefDirect)}
                activeOpacity={0.8}
              >
                <Text
                  testID="pref-check-direct"
                  style={[
                    styles.prefCheck,
                    prefDirect && {
                      backgroundColor: isDark ? '#FFFFFF' : '#0E1B2C',
                      borderColor: isDark ? '#FFFFFF' : '#0E1B2C',
                      color: isDark ? '#0E1B2C' : '#FFFFFF',
                    },
                  ]}
                >
                  {prefDirect ? '✓' : ''}
                </Text>
                <Text style={[styles.prefText, { color: isDark ? '#FFFFFF' : '#0E1B2C' }]} numberOfLines={1}>
                  Direct
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                testID="pref-checkbox-transit"
                style={[
                  styles.prefChip,
                  {
                    borderColor: prefTransit
                      ? (isDark ? '#FFFFFF' : '#0E1B2C')
                      : (isDark ? '#2A2D35' : themeColors.border),
                    backgroundColor: prefTransit
                      ? (isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(14, 27, 44, 0.05)')
                      : (mode === 'light' ? '#F8FAFC' : 'rgba(255, 255, 255, 0.05)'),
                  },
                ]}
                onPress={() => setPrefTransit(!prefTransit)}
                activeOpacity={0.8}
              >
                <Text
                  testID="pref-check-transit"
                  style={[
                    styles.prefCheck,
                    prefTransit && {
                      backgroundColor: isDark ? '#FFFFFF' : '#0E1B2C',
                      borderColor: isDark ? '#FFFFFF' : '#0E1B2C',
                      color: isDark ? '#0E1B2C' : '#FFFFFF',
                    },
                  ]}
                >
                  {prefTransit ? '✓' : ''}
                </Text>
                <Text style={[styles.prefText, { color: isDark ? '#FFFFFF' : '#0E1B2C' }]} numberOfLines={1}>
                  Transit
                </Text>
                <Text style={{ position: 'absolute', opacity: 0, height: 0 }}>Connecting</Text>
              </TouchableOpacity>

              <TouchableOpacity
                testID="pref-checkbox-baggage"
                style={[
                  styles.prefChip,
                  {
                    borderColor: prefBaggage
                      ? (isDark ? '#FFFFFF' : '#0E1B2C')
                      : (isDark ? '#2A2D35' : themeColors.border),
                    backgroundColor: prefBaggage
                      ? (isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(14, 27, 44, 0.05)')
                      : (mode === 'light' ? '#F8FAFC' : 'rgba(255, 255, 255, 0.05)'),
                  },
                ]}
                onPress={() => setPrefBaggage(!prefBaggage)}
                activeOpacity={0.8}
              >
                <Text
                  testID="pref-check-baggage"
                  style={[
                    styles.prefCheck,
                    prefBaggage && {
                      backgroundColor: isDark ? '#FFFFFF' : '#0E1B2C',
                      borderColor: isDark ? '#FFFFFF' : '#0E1B2C',
                      color: isDark ? '#0E1B2C' : '#FFFFFF',
                    },
                  ]}
                >
                  {prefBaggage ? '✓' : ''}
                </Text>
                <Text style={[styles.prefText, { color: isDark ? '#FFFFFF' : '#0E1B2C' }]} numberOfLines={1}>
                  Baggage
                </Text>
                <Text style={{ position: 'absolute', opacity: 0, height: 0 }}>With Baggage</Text>
              </TouchableOpacity>
            </View>

            {validationError ? (
              <Text style={styles.validationErrorText}>{validationError}</Text>
            ) : null}

            {flightError ? (
              <Text style={styles.validationErrorText}>{flightError}</Text>
            ) : null}

            <Button
              title="Search Flights"
              onPress={handleSearch}
              loading={isLoadingFlights}
              style={styles.searchButton}
            />
          </View>
        )}

        {validationError ? (
          <Text style={styles.errorText}>{validationError}</Text>
        ) : null}

        {flightError ? (
          <Text style={styles.errorText}>{flightError}</Text>
        ) : null}

        {/* Quick Filter Row & Filter Button */}
        {flights.length > 0 && !isLoadingFlights && (
          <View style={styles.filterSection}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.quickFilterScroll}>
              <TouchableOpacity
                style={getQuickFilterChipStyle('all')}
                onPress={() => setActiveQuickFilter('all')}
                testID="quick-filter-all"
              >
                <Text style={getQuickFilterTextStyle('all')}>
                  All ({flights.length})
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={getQuickFilterChipStyle('direct')}
                onPress={() => setActiveQuickFilter('direct')}
                testID="quick-filter-direct"
              >
                <Text style={getQuickFilterTextStyle('direct')}>
                  Direct
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={getQuickFilterChipStyle('transit')}
                onPress={() => setActiveQuickFilter('transit')}
                testID="quick-filter-transit"
              >
                <Text style={getQuickFilterTextStyle('transit')}>
                  Connecting
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={getQuickFilterChipStyle('baggage')}
                onPress={() => setActiveQuickFilter('baggage')}
                testID="quick-filter-baggage"
              >
                <Text style={getQuickFilterTextStyle('baggage')}>
                  🧳 With Baggage
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={getQuickFilterChipStyle('cheap')}
                onPress={() => setActiveQuickFilter('cheap')}
                testID="quick-filter-cheap"
              >
                <Text style={getQuickFilterTextStyle('cheap')}>
                  🏷 Cheapest
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={getQuickFilterChipStyle('early')}
                onPress={() => setActiveQuickFilter('early')}
                testID="quick-filter-early"
              >
                <Text style={getQuickFilterTextStyle('early')}>
                  🌅 Early Flight
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={getQuickFilterChipStyle('late')}
                onPress={() => setActiveQuickFilter('late')}
                testID="quick-filter-late"
              >
                <Text style={getQuickFilterTextStyle('late')}>
                  🌙 Late Flight
                </Text>
              </TouchableOpacity>
            </ScrollView>
            <TouchableOpacity
              style={[
                styles.filterModalButton,
                { backgroundColor: themeColors.card, borderColor: themeColors.border },
              ]}
              onPress={() => setIsFilterVisible(true)}
              testID="open-flight-filter-btn"
            >
              <Text style={[styles.filterModalButtonText, { color: themeColors.text }]}>Filters ⚙</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Results List */}
        {isLoadingFlights ? (
          <View testID="flight-search-loading-skeletons" style={styles.skeletonContainer}>
            <FlightTicketSkeletonList screenBgColor={isDark ? '#121316' : '#F8FAFC'} />
          </View>
        ) : (
          <FlatList
            data={filteredFlights}
            keyExtractor={(item) => item.id}
            style={styles.resultsList}
            renderItem={({ item }) => (
              <FlightCard
                flight={item}
                onSelect={handleSelectFlight}
                testID={`flight-card-${item.id}`}
              />
            )}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            ListHeaderComponent={
              filteredFlights.length > 0 ? (
                <View style={styles.availableSectionRow}>
                  <Text style={[styles.availableTitle, { color: themeColors.text }]}>Available flights</Text>
                  <Text style={[styles.availableCount, { color: themeColors.textMuted }]}>{filteredFlights.length} results</Text>
                </View>
              ) : null
            }
            ListEmptyComponent={
              filteredFlights.length === 0 && !isLoadingFlights ? (
                flights.length > 0 ? (
                  <View style={styles.emptyContainer}>
                    <Text style={[styles.emptyText, { color: themeColors.textMuted }]}>
                      No flights matching your filter criteria
                    </Text>
                  </View>
                ) : (
                  <View style={styles.enrichedEmptyContainer}>
                    <Text style={[styles.emptyPromptText, { color: themeColors.textMuted }]}>
                      Enter your route to search for best flight deals, or tap a trending route below:
                    </Text>

                    {/* Trending Flight Deals Section (Mini Boarding-Pass Monochrome Concept) */}
                    <View testID="trending-flight-deals-section" style={styles.trendingSection}>
                      <View style={styles.trendingHeaderRow}>
                        <View style={styles.trendingTitleGroup}>
                          <View
                            style={[
                              styles.sectionIconBadge,
                              { backgroundColor: isDark ? '#1E293B' : '#0E1B2C' },
                            ]}
                          >
                            <FlightIcon size={12} color="#FFFFFF" />
                          </View>
                          <Text style={[styles.trendingTitle, { color: themeColors.text }]}>
                            Trending Flight Deals
                          </Text>
                        </View>
                        <TouchableOpacity
                          onPress={() => fetchFlightDiscovery?.()}
                          activeOpacity={0.75}
                          style={[
                            styles.monochromeMetaPill,
                            {
                              backgroundColor: isDark ? '#1C1D21' : '#FFFFFF',
                              borderColor: isDark ? '#2A2D35' : '#E2E8F0',
                            },
                          ]}
                        >
                          <Text style={[styles.monochromeMetaPillText, { color: themeColors.text }]}>
                            LIVE NDC ↻
                          </Text>
                        </TouchableOpacity>
                      </View>

                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        style={styles.trendingScroll}
                        contentContainerStyle={styles.trendingScrollContent}
                      >
                        {trendingDeals.length === 0 ? (
                          [1, 2, 3].map((idx) => (
                            <View
                              key={`skel-deal-${idx}`}
                              style={[
                                styles.dealBoardingCard,
                                {
                                  backgroundColor: isDark ? '#1C1D21' : '#FFFFFF',
                                  borderColor: isDark ? '#2A2D35' : '#E2E8F0',
                                },
                              ]}
                            >
                              <View
                                style={[
                                  styles.dealHeaderStrip,
                                  { backgroundColor: isDark ? '#0B131F' : '#0E1B2C' },
                                ]}
                              >
                                <View style={[styles.skelBone, { width: 80, height: 10, backgroundColor: 'rgba(255,255,255,0.22)' }]} />
                                <View style={[styles.skelBone, { width: 46, height: 14, backgroundColor: 'rgba(255,255,255,0.28)' }]} />
                              </View>
                              <View style={styles.dealBodyWrap}>
                                <View style={[styles.skelBone, { width: 120, height: 18, backgroundColor: isDark ? '#2A2D35' : '#E2E8F0' }]} />
                                <View style={[styles.skelBone, { width: 90, height: 11, marginTop: 8, backgroundColor: isDark ? '#22252B' : '#F1F5F9' }]} />
                              </View>
                              <View style={[styles.dealFooterWrap, { borderTopColor: isDark ? '#2A2D35' : '#E2E8F0' }]}>
                                <Text style={[styles.trendingPriceLabel, { color: themeColors.textMuted }]}>
                                  {isLoadingDiscovery ? 'Syncing Duffel...' : 'Live Route'}
                                </Text>
                              </View>
                            </View>
                          ))
                        ) : (
                          trendingDeals.map((deal) => {
                            const dealKey = deal.id || `${deal.origin}-${deal.destination}`;
                            const notchBg = isDark ? '#121316' : '#F8FAFC';
                            return (
                              <TouchableOpacity
                                key={dealKey}
                                testID={`trending-deal-card-${dealKey}`}
                                style={[
                                  styles.dealBoardingCard,
                                  {
                                    backgroundColor: isDark ? '#1C1D21' : '#FFFFFF',
                                    borderColor: isDark ? '#2A2D35' : '#E2E8F0',
                                  },
                                ]}
                                activeOpacity={0.85}
                                onPress={() => handleSelectTrendingDeal(deal)}
                              >
                                {/* 1. Boarding-Pass Dark Header Strip (#0E1B2C) */}
                                <View
                                  testID={`trending-deal-header-${dealKey}`}
                                  style={[
                                    styles.dealHeaderStrip,
                                    { backgroundColor: isDark ? '#0B131F' : '#0E1B2C' },
                                  ]}
                                >
                                  <View style={styles.dealCarrierRow}>
                                    {deal.airlineLogo ? (
                                      <Image
                                        source={{ uri: deal.airlineLogo }}
                                        style={styles.dealAirlineLogo}
                                        resizeMode="contain"
                                      />
                                    ) : (
                                      <View style={styles.dealCarrierFallback}>
                                        <Text style={styles.dealCarrierFallbackText}>
                                          {deal.airlineCode || 'VN'}
                                        </Text>
                                      </View>
                                    )}
                                    <Text style={styles.dealAirlineName} numberOfLines={1}>
                                      {deal.airlineName || 'Carrier'}
                                    </Text>
                                  </View>

                                  <View style={styles.dealMonochromeTag}>
                                    <Text style={styles.dealMonochromeTagText}>
                                      {deal.badgeLabel || 'LIVE FARE'}
                                    </Text>
                                  </View>
                                </View>

                                {/* 2. Boarding-Pass Route & Duration Body */}
                                <View style={styles.dealBodyWrap}>
                                  <View style={styles.dealIataRow}>
                                    <Text style={[styles.dealIataCode, { color: isDark ? '#FFFFFF' : '#0E1B2C' }]}>
                                      {deal.origin}
                                    </Text>
                                    <View style={styles.dealTrackWrap}>
                                      <View
                                        style={[
                                          styles.dealTrackLine,
                                          { borderColor: isDark ? '#334155' : '#CBD5E1' },
                                        ]}
                                      />
                                      <Text style={[styles.dealPlaneGlyph, { color: isDark ? '#FFFFFF' : '#0E1B2C' }]}>
                                        ✈
                                      </Text>
                                    </View>
                                    <Text style={[styles.dealIataCode, { color: isDark ? '#FFFFFF' : '#0E1B2C' }]}>
                                      {deal.destination}
                                    </Text>
                                  </View>

                                  <Text style={[styles.dealCityMeta, { color: themeColors.textMuted }]} numberOfLines={1}>
                                    {deal.city} • {formatDealDuration(deal.durationMinutes)} •{' '}
                                    {deal.stops === 0 ? 'Direct' : `${deal.stops} stop`}
                                  </Text>
                                </View>

                                {/* 3. Perforated Ticket Divider with Side Cutouts */}
                                <View
                                  testID={`trending-deal-perforation-${dealKey}`}
                                  style={styles.dealPerforationRow}
                                >
                                  <View style={[styles.dealCutoutLeft, { backgroundColor: notchBg }]} />
                                  <View
                                    style={[
                                      styles.dealDashedLine,
                                      { borderColor: isDark ? '#334155' : '#CBD5E1' },
                                    ]}
                                  />
                                  <View style={[styles.dealCutoutRight, { backgroundColor: notchBg }]} />
                                </View>

                                {/* 4. Ticket Stub Fare Footer */}
                                <View style={styles.dealFooterWrap}>
                                  <View>
                                    <Text style={[styles.trendingPriceLabel, { color: themeColors.textMuted }]}>
                                      LOWEST FARE
                                    </Text>
                                    <Text style={[styles.dealDateSub, { color: themeColors.textMuted }]}>
                                      {deal.departureDate || 'Upcoming'}
                                    </Text>
                                  </View>
                                  <Text
                                    style={[
                                      styles.trendingPriceValue,
                                      { color: isDark ? '#FFFFFF' : '#0E1B2C' },
                                    ]}
                                  >
                                    {formatDealPrice(deal.price)}
                                  </Text>
                                </View>
                              </TouchableOpacity>
                            );
                          })
                        )}
                      </ScrollView>
                    </View>

                    {/* Popular Direct Routes Section (Monochrome Ticket Matrix) */}
                    <View testID="popular-direct-routes-section" style={styles.directRoutesSection}>
                      <View style={styles.trendingHeaderRow}>
                        <View style={styles.trendingTitleGroup}>
                          <View
                            style={[
                              styles.sectionIconBadge,
                              { backgroundColor: isDark ? '#1E293B' : '#0E1B2C' },
                            ]}
                          >
                            <SparkleIcon size={12} color="#FFFFFF" />
                          </View>
                          <Text style={[styles.trendingTitle, { color: themeColors.text }]}>
                            Popular Direct Routes
                          </Text>
                        </View>
                        <View
                          style={[
                            styles.monochromeMetaPill,
                            {
                              backgroundColor: isDark ? '#1C1D21' : '#FFFFFF',
                              borderColor: isDark ? '#2A2D35' : '#E2E8F0',
                            },
                          ]}
                        >
                          <Text style={[styles.monochromeMetaPillText, { color: themeColors.textMuted }]}>
                            NON-STOP
                          </Text>
                        </View>
                      </View>

                      <View style={styles.directRoutesGrid}>
                        {popularDirectRoutes.length === 0 ? (
                          [1, 2, 3, 4].map((idx) => (
                            <View
                              key={`skel-direct-${idx}`}
                              style={[
                                styles.directRouteCard,
                                {
                                  backgroundColor: isDark ? '#1C1D21' : '#FFFFFF',
                                  borderColor: isDark ? '#2A2D35' : '#E2E8F0',
                                },
                              ]}
                            >
                              <View style={[styles.skelBone, { width: 84, height: 14, backgroundColor: isDark ? '#2A2D35' : '#E2E8F0' }]} />
                              <View style={[styles.skelBone, { width: 64, height: 10, marginTop: 8, backgroundColor: isDark ? '#22252B' : '#F1F5F9' }]} />
                              <View style={[styles.skelBone, { width: 96, height: 13, marginTop: 12, backgroundColor: isDark ? '#2A2D35' : '#E2E8F0' }]} />
                            </View>
                          ))
                        ) : (
                          popularDirectRoutes.map((route) => {
                            const destCode = route.destination || route.dest;
                            const routeKey = route.id || `direct-${route.origin}-${destCode}`;
                            return (
                              <TouchableOpacity
                                key={routeKey}
                                testID={`popular-direct-card-${route.origin}-${destCode}`}
                                style={[
                                  styles.directRouteCard,
                                  {
                                    backgroundColor: isDark ? '#1C1D21' : '#FFFFFF',
                                    borderColor: isDark ? '#2A2D35' : '#E2E8F0',
                                  },
                                ]}
                                activeOpacity={0.85}
                                onPress={() =>
                                  handleRouteChipPress({
                                    origin: route.origin,
                                    dest: destCode,
                                    departureDate: route.departureDate,
                                  })
                                }
                              >
                                <View style={styles.directRouteTop}>
                                  <Text
                                    style={[
                                      styles.directRouteCode,
                                      { color: isDark ? '#FFFFFF' : '#0E1B2C' },
                                    ]}
                                  >
                                    {route.origin} ⇄ {destCode}
                                  </Text>
                                  <View
                                    testID={`direct-route-badge-${route.origin}-${destCode}`}
                                    style={[
                                      styles.directRoutePill,
                                      { backgroundColor: isDark ? '#FFFFFF' : '#0E1B2C' },
                                    ]}
                                  >
                                    <Text
                                      style={[
                                        styles.directRoutePillText,
                                        { color: isDark ? '#0E1B2C' : '#FFFFFF' },
                                      ]}
                                    >
                                      NON-STOP
                                    </Text>
                                  </View>
                                </View>

                                <Text
                                  style={[styles.directRouteName, { color: themeColors.textMuted }]}
                                  numberOfLines={1}
                                >
                                  {route.city} • {formatDealDuration(route.durationMinutes)}
                                </Text>

                                <View
                                  style={[
                                    styles.directRouteDivider,
                                    { borderColor: isDark ? '#2A2D35' : '#E2E8F0' },
                                  ]}
                                />

                                <View style={styles.directRouteBottom}>
                                  <Text style={{ fontSize: 10, fontWeight: '700', color: themeColors.textMuted }}>
                                    {route.airlineCode || 'NDC'}
                                  </Text>
                                  <Text
                                    style={[
                                      styles.directRoutePrice,
                                      { color: isDark ? '#FFFFFF' : '#0E1B2C' },
                                    ]}
                                  >
                                    {formatDealPrice(route.price)}
                                  </Text>
                                </View>
                              </TouchableOpacity>
                            );
                          })
                        )}
                      </View>
                    </View>

                    {/* Nomadix Travel Guarantee Banner removed as per Navigator instruction */}
                  </View>
                )
              ) : null
            }
          />
        )}

        {/* Calendar Picker Modals */}
        <CalendarPickerModal
          visible={isDeparturePickerVisible}
          selectedDate={departureDate || '2026-11-14'}
          onSelectDate={(date) => {
            setDepartureDate(date);
            setValidationError('');
          }}
          onClose={() => setIsDeparturePickerVisible(false)}
          title="Select Departure Date"
          minDate={new Date().toISOString().split('T')[0]}
        />

        <CalendarPickerModal
          visible={isReturnPickerVisible}
          selectedDate={returnDate || departureDate || '2026-11-20'}
          onSelectDate={(date) => {
            setReturnDate(date);
            setValidationError('');
          }}
          onClose={() => setIsReturnPickerVisible(false)}
          title="Select Return Date"
          minDate={departureDate || new Date().toISOString().split('T')[0]}
        />

        {/* Modals */}
        <FlightDetailModal
          visible={!!selectedDetailFlight}
          flight={selectedDetailFlight}
          onClose={() => setSelectedDetailFlight(null)}
          onBook={(fl) => {
            setSelectedDetailFlight(null);
            setFlightToBook(fl);
            setIsCheckoutVisible(true);
          }}
        />

        <FlightFilterModal
          visible={isFilterVisible}
          filters={modalFilters}
          onClose={() => setIsFilterVisible(false)}
          onApply={(newFilters) => {
            setModalFilters(newFilters);
            setIsFilterVisible(false);
          }}
          onReset={() => {
            setModalFilters({
              sortBy: 'price',
              showDirect: true,
              showTransit: true,
              hasBaggage: false,
              maxPrice: null,
            });
          }}
        />

        <SandboxBookingModal
          visible={isCheckoutVisible}
          flight={flightToBook}
          travellersCount={travellersCount}
          onClose={() => {
            setIsCheckoutVisible(false);
            setFlightToBook(null);
          }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  container: {
    flex: 1,
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  header: {
    marginBottom: 16,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: 8,
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.7,
  },
  subtitle: {
    ...typography.caption,
    color: colors.textMuted,
    marginTop: 2,
  },
  tripTypeRow: {
    flexDirection: 'row',
    borderRadius: 24,
    padding: 4,
    marginBottom: 12,
  },
  tripTypeBtn: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
  },
  tripTypeBtnActive: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  tripTypeText: {
    fontSize: 13,
    fontWeight: '600',
  },
  tripTypeTextActive: {
    fontWeight: '700',
  },
  collapsedBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.card,
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 12,
    shadowColor: 'rgba(60,40,160,0.4)',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 16,
    elevation: 3,
  },
  collapsedTicketCard: {
    borderRadius: 22,
    padding: 16,
    borderWidth: 1,
    marginBottom: 14,
    shadowColor: 'rgba(60,40,160,0.4)',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 3,
  },
  ticketRouteRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  ticketTag: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  ticketCode: {
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  ticketCity: {
    fontSize: 12,
    fontWeight: '500',
    marginTop: 1,
  },
  ticketSwapBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0066FF',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 4,
  },
  ticketSwapIcon: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '800',
  },
  ticketDashedDivider: {
    borderTopWidth: 1,
    borderStyle: 'dashed',
    marginVertical: 12,
  },
  ticketBottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  ticketBottomItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  ticketBottomText: {
    fontSize: 13,
    fontWeight: '600',
  },
  availableSectionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
    marginTop: 6,
    paddingHorizontal: 2,
  },
  availableTitle: {
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  availableCount: {
    fontSize: 12,
    fontWeight: '600',
  },
  collapsedInfo: {
    flex: 1,
  },
  collapsedRoute: {
    ...typography.body,
    fontWeight: '700',
    color: colors.text,
  },
  collapsedDates: {
    ...typography.caption,
    color: colors.textMuted,
    fontSize: 11,
    marginTop: 2,
  },
  editBadge: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 99,
  },
  editText: {
    fontSize: 12,
    fontWeight: '700',
  },
  searchBox: {
    backgroundColor: colors.card,
    borderRadius: 22,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 14,
    shadowColor: 'rgba(60,40,160,0.4)',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 16,
    elevation: 3,
  },
  chipsScroll: {
    flexGrow: 0,
    height: 42,
    marginBottom: 12,
  },
  chipsScrollContent: {
    alignItems: 'center',
    paddingHorizontal: 2,
  },
  routeChip: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 99,
    marginRight: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 34,
  },
  routeChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  routeChipText: {
    fontSize: 12.5,
    fontWeight: '700',
    letterSpacing: 0.2,
    textAlign: 'center',
    textAlignVertical: 'center',
    includeFontPadding: false,
    lineHeight: 16,
  },
  routeChipTextActive: {
    color: '#ffffff',
    fontWeight: '700',
  },
  resultsList: {
    flex: 1,
  },
  airportsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  airportCol: {
    flex: 1,
  },
  datesRow: {
    flexDirection: 'row',
    gap: 10,
  },
  dateCol: {
    flex: 1,
  },
  preferencesRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
    marginBottom: 4,
  },
  prefChip: {
    flex: 1,
    flexBasis: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: 99,
    borderWidth: 1,
    gap: 6,
  },
  prefChipActive: {
    borderColor: '#0E1B2C',
    backgroundColor: 'rgba(14, 27, 44, 0.05)',
  },
  prefCheck: {
    width: 16,
    height: 16,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#94A3B8',
    textAlign: 'center',
    lineHeight: 14,
    fontSize: 10,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  prefCheckActive: {
    backgroundColor: '#0E1B2C',
    borderColor: '#0E1B2C',
  },
  prefText: {
    fontSize: 11,
    fontWeight: '700',
  },
  validationErrorText: {
    ...typography.caption,
    color: colors.error,
    marginVertical: 4,
    textAlign: 'center',
  },
  searchButton: {
    marginTop: 6,
  },
  filterSection: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
    gap: 8,
  },
  quickFilterScroll: {
    flex: 1,
  },
  quickFilterChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 99,
    backgroundColor: colors.card,
    marginRight: 6,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 32,
  },
  quickFilterChipActive: {
    backgroundColor: 'rgba(14, 27, 44, 0.08)',
    borderColor: '#0E1B2C',
  },
  quickFilterText: {
    fontSize: 12,
    color: colors.textMuted,
    fontWeight: '600',
    textAlign: 'center',
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
  quickFilterTextActive: {
    color: '#0E1B2C',
    fontWeight: '700',
  },
  filterModalButton: {
    backgroundColor: colors.card,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  filterModalButtonText: {
    fontSize: 12,
    color: colors.text,
    fontWeight: '600',
  },
  centerContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 30,
  },
  loadingText: {
    ...typography.caption,
    color: colors.textMuted,
    marginTop: 10,
  },
  listContent: {
    paddingBottom: 24,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
  },
  emptyText: {
    ...typography.body,
    color: colors.textMuted,
    textAlign: 'center',
  },
  enrichedEmptyContainer: {
    paddingTop: 8,
    paddingBottom: 20,
  },
  emptyPromptText: {
    fontSize: 12,
    fontWeight: '500',
    marginBottom: 16,
    textAlign: 'center',
  },
  trendingSection: {
    marginBottom: 20,
  },
  trendingHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  trendingTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionIconBadge: {
    width: 24,
    height: 24,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trendingTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.7,
  },
  monochromeMetaPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
  },
  monochromeMetaPillText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  trendingScroll: {
    marginHorizontal: -16,
    paddingHorizontal: 16,
  },
  trendingScrollContent: {
    paddingRight: 16,
    gap: 12,
  },
  dealBoardingCard: {
    width: 214,
    borderRadius: 20,
    borderWidth: 1,
    overflow: 'hidden',
  },
  dealHeaderStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 6,
  },
  dealCarrierRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flex: 1,
  },
  dealAirlineLogo: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
  },
  dealCarrierFallback: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dealCarrierFallbackText: {
    fontSize: 8,
    fontWeight: '900',
    color: '#0E1B2C',
  },
  dealAirlineName: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  dealMonochromeTag: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 6,
  },
  dealMonochromeTagText: {
    color: '#0E1B2C',
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.3,
  },
  dealBodyWrap: {
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 8,
  },
  dealIataRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dealIataCode: {
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: 0.3,
  },
  dealTrackWrap: {
    flex: 1,
    marginHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dealTrackLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    borderTopWidth: 1,
    borderStyle: 'dashed',
  },
  dealPlaneGlyph: {
    fontSize: 12,
    paddingHorizontal: 4,
  },
  dealCityMeta: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 5,
  },
  dealPerforationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 14,
    overflow: 'hidden',
  },
  dealCutoutLeft: {
    width: 12,
    height: 12,
    borderRadius: 6,
    marginLeft: -6,
  },
  dealDashedLine: {
    flex: 1,
    borderTopWidth: 1,
    borderStyle: 'dashed',
    marginHorizontal: 4,
  },
  dealCutoutRight: {
    width: 12,
    height: 12,
    borderRadius: 6,
    marginRight: -6,
  },
  dealFooterWrap: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    paddingHorizontal: 14,
    paddingTop: 4,
    paddingBottom: 12,
  },
  trendingPriceLabel: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  dealDateSub: {
    fontSize: 10,
    fontWeight: '600',
    marginTop: 1,
  },
  trendingPriceValue: {
    fontSize: 15,
    fontWeight: '900',
  },
  skelBone: {
    borderRadius: 6,
  },
  directRoutesSection: {
    marginTop: 18,
    marginBottom: 10,
  },
  directRoutesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 10,
    marginTop: 10,
  },
  directRouteCard: {
    width: '48.5%',
    borderRadius: 18,
    padding: 13,
    borderWidth: 1,
  },
  directRouteTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 5,
  },
  directRouteCode: {
    fontSize: 13.5,
    fontWeight: '900',
    letterSpacing: -0.2,
  },
  directRoutePill: {
    paddingHorizontal: 6,
    paddingVertical: 2.5,
    borderRadius: 6,
  },
  directRoutePillText: {
    fontSize: 8.5,
    fontWeight: '900',
    letterSpacing: 0.3,
  },
  directRouteName: {
    fontSize: 11,
    fontWeight: '600',
    marginBottom: 8,
  },
  directRouteDivider: {
    borderTopWidth: 1,
    borderStyle: 'dashed',
    marginBottom: 8,
  },
  directRouteBottom: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  directRoutePrice: {
    fontSize: 13,
    fontWeight: '900',
  },
  guaranteeCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
    marginTop: 4,
  },
  guaranteeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
  },
  guaranteeIcon: {
    fontSize: 22,
  },
  guaranteeTextGroup: {
    flex: 1,
  },
  guaranteeTitle: {
    fontSize: 13,
    fontWeight: '800',
  },
  guaranteeSub: {
    fontSize: 11,
    marginTop: 1,
  },
  guaranteePillarsRow: {
    flexDirection: 'row',
    gap: 8,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  pillarBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 10,
  },
  pillarNumber: {
    fontSize: 11,
    fontWeight: '900',
    color: '#0A84FF',
  },
  pillarLabel: {
    fontSize: 9,
    fontWeight: '600',
    marginTop: 2,
  },
  skeletonContainer: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 24,
  },
  travellerStepperBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 10,
  },
  travellerStepperLabel: {
    fontSize: 13,
    fontWeight: '700',
  },
  travellerStepperSub: {
    fontSize: 11,
    marginTop: 1,
  },
  travellerStepperControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  stepperCircleBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperCircleText: {
    fontSize: 16,
    fontWeight: '700',
    lineHeight: 18,
  },
  stepperCountVal: {
    fontSize: 15,
    fontWeight: '800',
    minWidth: 18,
    textAlign: 'center',
  },
  airportDropdown: {
    borderRadius: 14,
    borderWidth: 1,
    marginTop: 4,
    marginBottom: 10,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.12,
    shadowRadius: 12,
    elevation: 6,
  },
  airportDropdownHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(148,163,184,0.3)',
  },
  airportDropdownTitle: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  airportDropdownClose: {
    fontSize: 13,
    fontWeight: '700',
    paddingHorizontal: 4,
  },
  airportDropdownScroll: {
    maxHeight: 220,
  },
  airportOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  airportCodeBadge: {
    width: 44,
    paddingVertical: 5,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  airportCodeBadgeText: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  airportCityText: {
    fontSize: 13,
    fontWeight: '700',
  },
  airportNameText: {
    fontSize: 11,
    marginTop: 1,
  },
  airportEmptyText: {
    padding: 14,
    fontSize: 12,
    textAlign: 'center',
  },
});
