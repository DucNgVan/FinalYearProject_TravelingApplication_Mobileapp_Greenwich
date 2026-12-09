import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import App from '../../App';
import { useAuthStore } from '../../src/stores/auth.store';

describe('Component Test: App 5-Tab Navigation Layout (Flights, Hotels, Explore, Plan, Profile)', () => {
  beforeEach(() => {
    useAuthStore.setState({
      user: { id: 'usr-1', fullName: 'Duc Nguyen', email: 'ducnva.wk@gmail.com' },
      isAuthenticated: true,
      isGuest: false,
    });
  });

  test('RED-FE-APP-01: should render exactly 5 utility bottom tabs in order: Flights, Hotels, Explore, Plan, Profile (no outer Chat tab)', () => {
    const { getByTestId, queryByTestId } = render(<App initialHasCompletedOnboarding={true} />);

    const tabBar = getByTestId('app-bottom-tabbar');
    expect(tabBar).toBeTruthy();

    expect(getByTestId('tab-btn-flights')).toBeTruthy();
    expect(getByTestId('tab-btn-hotels')).toBeTruthy();
    expect(getByTestId('tab-btn-home')).toBeTruthy();
    expect(getByTestId('tab-btn-plan')).toBeTruthy();
    expect(getByTestId('tab-btn-profile')).toBeTruthy();
    expect(queryByTestId('tab-btn-chat')).toBeNull();
    expect(queryByTestId('tab-btn-group')).toBeNull();
  });

  test('RED-FE-APP-02: should default to Explore Blueprint Library screen in the center dock', () => {
    const { getByTestId, getByText } = render(<App initialHasCompletedOnboarding={true} />);

    expect(getByTestId('home-blueprint-library')).toBeTruthy();
    expect(getByText(/NOMADIX/i)).toBeTruthy();
  });

  test('RED-FE-APP-03: should switch between all 5 utility tabs smoothly upon button press', () => {
    const { getByTestId, getAllByText } = render(<App initialHasCompletedOnboarding={true} />);

    fireEvent.press(getByTestId('tab-btn-flights'));
    expect(getByTestId('flight-search-container')).toBeTruthy();

    fireEvent.press(getByTestId('tab-btn-hotels'));
    expect(getAllByText(/Where to stay|Hotels in/i).length).toBeGreaterThan(0);

    fireEvent.press(getByTestId('tab-btn-plan'));
    expect(getByTestId('tab-btn-plan')).toBeTruthy();

    fireEvent.press(getByTestId('tab-btn-profile'));
    expect(getByTestId('profile-root-container')).toBeTruthy();

    fireEvent.press(getByTestId('tab-btn-home'));
    expect(getByTestId('home-blueprint-library')).toBeTruthy();
  });
});
