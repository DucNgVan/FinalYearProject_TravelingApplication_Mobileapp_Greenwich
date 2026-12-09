import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import App from '../../App';
import { useAuthStore } from '../../src/stores/auth.store';

describe('Bottom Navigation 5-Tab Layout with Profile (RED Phase)', () => {
  beforeEach(() => {
    useAuthStore.setState({
      user: { id: 'usr-1', fullName: 'Duc Nguyen', email: 'duc@nomadix.app' },
      isAuthenticated: true,
      isGuest: false,
    });
  });

  test('RED-NAV-01: renders 5 balanced utility bottom tabs in order: Flights, Hotels, Explore, Plan, Profile', () => {
    const { getByTestId, queryByTestId } = render(<App initialHasCompletedOnboarding={true} />);

    expect(getByTestId('tab-btn-flights')).toBeTruthy();
    expect(getByTestId('tab-btn-hotels')).toBeTruthy();
    expect(getByTestId('tab-btn-home')).toBeTruthy();
    expect(getByTestId('tab-btn-plan')).toBeTruthy();
    expect(getByTestId('tab-btn-profile')).toBeTruthy();
    expect(queryByTestId('tab-btn-chat')).toBeNull();
  });

  test('RED-NAV-02: pressing Profile tab button in dock opens ProfileScreen', () => {
    const { getByTestId, getAllByText } = render(<App initialHasCompletedOnboarding={true} />);

    fireEvent.press(getByTestId('tab-btn-profile'));
    expect(getByTestId('profile-root-container')).toBeTruthy();
    expect(getAllByText(/Account/i).length).toBeGreaterThan(0);
  });
});
