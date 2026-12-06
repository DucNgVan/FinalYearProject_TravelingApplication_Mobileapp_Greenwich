import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Modal,
  ScrollView,
  StyleSheet,
} from 'react-native';
import { COUNTRY_CODES, detectCountryFromInput, stripDialCode } from '../../data/countryCodes';
import { useThemeStore } from '../../stores/theme.store';

export default function PhoneNumberInput({
  label = 'Phone Number',
  value = '',
  onChangeText,
  placeholder = '912 345 678 (or type +84...)',
  error = '',
  testID = 'phone-number-text-input',
}) {
  const { colors: themeColors, mode } = useThemeStore();
  const isDark = mode === 'dark';

  const [selectedCountry, setSelectedCountry] = useState(COUNTRY_CODES[0]); // Default: Vietnam 🇻🇳 +84
  const [localInput, setLocalInput] = useState('');
  const [pickerVisible, setPickerVisible] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (!value) {
      setLocalInput('');
      return;
    }
    const detected = detectCountryFromInput(value);
    if (detected) {
      setSelectedCountry(detected);
      const rest = stripDialCode(value, detected.dialCode);
      setLocalInput(rest);
    } else {
      setLocalInput(String(value));
    }
  }, [value]);

  const handleTextChange = (rawText) => {
    const trimmed = String(rawText || '');

    // Auto-detect country flag when user types '+' prefix (e.g., +84, +81, +1)
    if (trimmed.trim().startsWith('+')) {
      const detected = detectCountryFromInput(trimmed);
      if (detected) {
        setSelectedCountry(detected);
        const rest = stripDialCode(trimmed, detected.dialCode).replace(/\D/g, '');
        setLocalInput(rest);
        const e164 = rest ? `${detected.dialCode}${rest}` : detected.dialCode;
        if (typeof onChangeText === 'function') onChangeText(e164);
        return;
      }
      // Still typing dial code (e.g. "+" or "+8")
      setLocalInput(trimmed);
      if (typeof onChangeText === 'function') onChangeText(trimmed);
      return;
    }

    const digits = trimmed.replace(/\D/g, '');
    setLocalInput(digits);
    const subscriber = digits.replace(/^0+/, '');
    const e164 = subscriber ? `${selectedCountry.dialCode}${subscriber}` : '';
    if (typeof onChangeText === 'function') {
      onChangeText(e164);
    }
  };

  const handleSelectCountry = (country) => {
    setSelectedCountry(country);
    setPickerVisible(false);
    setSearchQuery('');
    const digits = stripDialCode(value || localInput, selectedCountry.dialCode).replace(/\D/g, '');
    setLocalInput(digits);
    const e164 = digits ? `${country.dialCode}${digits}` : country.dialCode;
    if (typeof onChangeText === 'function') {
      onChangeText(e164);
    }
  };

  const filteredCountries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return COUNTRY_CODES;
    return COUNTRY_CODES.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.dialCode.includes(q) ||
        c.code.toLowerCase().includes(q)
    );
  }, [searchQuery]);

  const bgColor = themeColors?.card || (isDark ? '#1E293B' : '#FFFFFF');
  const textColor = themeColors?.text || (isDark ? '#FFFFFF' : '#0F172A');
  const mutedColor = themeColors?.textMuted || (isDark ? '#94A3B8' : '#64748B');
  const borderColor = error
    ? '#EF4444'
    : themeColors?.border || (isDark ? '#334155' : '#DCE8F6');

  return (
    <View style={styles.wrapper}>
      {label ? (
        <Text style={[styles.label, { color: textColor }]}>{label}</Text>
      ) : null}

      <View style={[styles.inputRow, { backgroundColor: bgColor, borderColor }]}>
        <TouchableOpacity
          testID="phone-country-selector"
          style={[styles.countryBtn, { borderRightColor: borderColor }]}
          onPress={() => setPickerVisible(true)}
          activeOpacity={0.75}
        >
          <Text testID="phone-country-flag" style={styles.flagText}>
            {selectedCountry.flag}
          </Text>
          <Text style={[styles.dialCodeText, { color: textColor }]}>
            {selectedCountry.dialCode}
          </Text>
          <Text style={[styles.chevron, { color: mutedColor }]}>▾</Text>
        </TouchableOpacity>

        <TextInput
          testID={testID}
          style={[styles.textInput, { color: textColor }]}
          value={localInput}
          onChangeText={handleTextChange}
          placeholder={placeholder}
          placeholderTextColor={mutedColor}
          keyboardType="phone-pad"
          autoCapitalize="none"
        />
      </View>

      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      {pickerVisible && (
        <Modal
          visible={true}
          transparent
          animationType="slide"
          onRequestClose={() => setPickerVisible(false)}
        >
          <View style={styles.modalBackdrop}>
            <View
              style={[
                styles.modalSheet,
                { backgroundColor: bgColor, borderColor },
              ]}
            >
              <View style={[styles.modalHeader, { borderBottomColor: borderColor }]}>
                <Text style={[styles.modalTitle, { color: textColor }]}>
                  Select Country Code
                </Text>
                <TouchableOpacity
                  testID="country-modal-close"
                  onPress={() => setPickerVisible(false)}
                >
                  <Text style={[styles.closeText, { color: mutedColor }]}>Close</Text>
                </TouchableOpacity>
              </View>

              <TextInput
                testID="country-search-input"
                style={[
                  styles.searchInput,
                  {
                    color: textColor,
                    borderColor,
                    backgroundColor: isDark ? '#0F172A' : '#F8FAFC',
                  },
                ]}
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="Search country or dial code (e.g. Vietnam, +84)..."
                placeholderTextColor={mutedColor}
              />

              <ScrollView style={styles.countryList} keyboardShouldPersistTaps="handled">
                {filteredCountries.map((c) => {
                  const isSelected = c.code === selectedCountry.code;
                  return (
                    <TouchableOpacity
                      key={c.code}
                      testID={`country-option-${c.code}`}
                      style={[
                        styles.countryOption,
                        {
                          borderBottomColor: borderColor,
                          backgroundColor: isSelected
                            ? isDark
                              ? '#334155'
                              : '#EFF6FF'
                            : 'transparent',
                        },
                      ]}
                      onPress={() => handleSelectCountry(c)}
                    >
                      <Text style={styles.optionFlag}>{c.flag}</Text>
                      <Text style={[styles.optionName, { color: textColor }]}>
                        {c.name}
                      </Text>
                      <Text style={[styles.optionDial, { color: mutedColor }]}>
                        {c.dialCode}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          </View>
        </Modal>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    marginBottom: 14,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 6,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    height: 48,
    overflow: 'hidden',
  },
  countryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    height: '100%',
    borderRightWidth: 1,
    gap: 5,
  },
  flagText: {
    fontSize: 18,
  },
  dialCodeText: {
    fontSize: 14,
    fontWeight: '700',
  },
  chevron: {
    fontSize: 11,
  },
  textInput: {
    flex: 1,
    paddingHorizontal: 12,
    fontSize: 15,
    height: '100%',
  },
  errorText: {
    color: '#EF4444',
    fontSize: 12,
    marginTop: 4,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    maxHeight: '75%',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: 1,
    paddingBottom: 24,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  closeText: {
    fontSize: 14,
    fontWeight: '600',
  },
  searchInput: {
    margin: 12,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 42,
    fontSize: 14,
  },
  countryList: {
    paddingHorizontal: 12,
  },
  countryOption: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    gap: 10,
  },
  optionFlag: {
    fontSize: 20,
  },
  optionName: {
    flex: 1,
    fontSize: 15,
    fontWeight: '500',
  },
  optionDial: {
    fontSize: 14,
    fontWeight: '700',
  },
});
