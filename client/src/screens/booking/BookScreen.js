import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import FlightSearchScreen from './FlightSearchScreen';
import HotelSearchScreen from './HotelSearchScreen';
import { FlightIcon, HotelIcon } from '../../components/common/NomadixIcons';
import { useThemeStore } from '../../stores/theme.store';

export default function BookScreen({ initialSegment = 'flights' }) {
  const { mode, colors: themeColors } = useThemeStore();
  const isDark = mode === 'dark';
  const [segment, setSegment] = useState(initialSegment === 'hotels' ? 'hotels' : 'flights');

  useEffect(() => {
    if (initialSegment === 'flights' || initialSegment === 'hotels') {
      setSegment(initialSegment);
    }
  }, [initialSegment]);

  const bg = isDark ? '#121316' : (themeColors.background || '#F8FAFC');
  const barBg = isDark ? '#1C1D21' : '#E2E8F0';
  const activeBg = isDark ? '#FFFFFF' : '#0E1B2C';
  const activeText = isDark ? '#0E1B2C' : '#FFFFFF';
  const inactiveText = isDark ? '#94A3B8' : '#475569';

  return (
    <View testID="book-screen-root" style={[styles.container, { backgroundColor: bg }]}>
      {/* Unified Booking Segmented Control: Flights | Hotels */}
      <View style={[styles.segmentWrap, { backgroundColor: bg }]}>
        <View style={[styles.segmentBar, { backgroundColor: barBg }]}>
          <TouchableOpacity
            testID="book-segment-flights"
            accessibilityRole="tab"
            accessibilityLabel="Flights"
            accessibilityState={{ selected: segment === 'flights' }}
            style={[
              styles.segmentBtn,
              segment === 'flights' && { backgroundColor: activeBg },
            ]}
            onPress={() => setSegment('flights')}
            activeOpacity={0.8}
          >
            <FlightIcon
              size={15}
              color={segment === 'flights' ? activeText : inactiveText}
            />
            <Text
              style={[
                styles.segmentText,
                { color: segment === 'flights' ? activeText : inactiveText },
              ]}
            >
              Flights
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            testID="book-segment-hotels"
            accessibilityRole="tab"
            accessibilityLabel="Hotels"
            accessibilityState={{ selected: segment === 'hotels' }}
            style={[
              styles.segmentBtn,
              segment === 'hotels' && { backgroundColor: activeBg },
            ]}
            onPress={() => setSegment('hotels')}
            activeOpacity={0.8}
          >
            <HotelIcon
              size={15}
              color={segment === 'hotels' ? activeText : inactiveText}
            />
            <Text
              style={[
                styles.segmentText,
                { color: segment === 'hotels' ? activeText : inactiveText },
              ]}
            >
              Hotels
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Active Booking Engine */}
      <View
        testID={segment === 'flights' ? 'book-flights-view' : 'book-hotels-view'}
        style={styles.content}
      >
        {segment === 'flights' ? <FlightSearchScreen /> : <HotelSearchScreen />}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  segmentWrap: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 6,
  },
  segmentBar: {
    flexDirection: 'row',
    borderRadius: 999,
    padding: 4,
  },
  segmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 999,
  },
  segmentText: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  content: {
    flex: 1,
  },
});
