import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import PhoneNumberInput from '../../src/components/common/PhoneNumberInput';

describe('Phase 4 TDD RED: PhoneNumberInput (+84 auto-flag & Country Dropdown)', () => {
  test('RED-PHONE-01: Typing +84 automatically detects Vietnam flag 🇻🇳 and emits E.164 value', () => {
    const onChangeText = jest.fn();
    const { getByTestId, getByText } = render(
      <PhoneNumberInput value="" onChangeText={onChangeText} />
    );

    const input = getByTestId('phone-number-text-input');
    fireEvent.changeText(input, '+84912345678');

    expect(getByTestId('phone-country-flag').props.children).toContain('🇻🇳');
    expect(getByText('+84')).toBeTruthy();
    expect(onChangeText).toHaveBeenLastCalledWith('+84912345678');
  });

  test('RED-PHONE-02: Typing +81 switches flag to Japan 🇯🇵 automatically', () => {
    const onChangeText = jest.fn();
    const { getByTestId } = render(
      <PhoneNumberInput value="" onChangeText={onChangeText} />
    );

    fireEvent.changeText(getByTestId('phone-number-text-input'), '+819012345678');
    expect(getByTestId('phone-country-flag').props.children).toContain('🇯🇵');
    expect(onChangeText).toHaveBeenLastCalledWith('+819012345678');
  });

  test('RED-PHONE-03: Opening country dropdown allows searching and selecting South Korea 🇰🇷 (+82)', () => {
    const onChangeText = jest.fn();
    const { getByTestId } = render(
      <PhoneNumberInput value="+84912345678" onChangeText={onChangeText} />
    );

    fireEvent.press(getByTestId('phone-country-selector'));
    const searchInput = getByTestId('country-search-input');
    fireEvent.changeText(searchInput, 'Korea');
    fireEvent.press(getByTestId('country-option-KR'));

    expect(getByTestId('phone-country-flag').props.children).toContain('🇰🇷');
    expect(onChangeText).toHaveBeenLastCalledWith('+82912345678');
  });
});
