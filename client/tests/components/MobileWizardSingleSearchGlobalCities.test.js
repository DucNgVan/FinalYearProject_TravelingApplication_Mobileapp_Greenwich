import React from 'react';
import { render, fireEvent, waitFor, act } from '@testing-library/react-native';
import AccordionTripWizardModal from '../../src/components/plan/AccordionTripWizardModal';
import { usePlacesStore } from '../../src/stores/places.store';

describe('TDD RED (TD-160): Mobile AccordionTripWizardModal Single Global City Search (Any Destination Worldwide)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('RED-MOB-GLOB-01: Step 1 renders single destination search at top and lets travelers pick any worldwide city outside the 42-city mock catalog', async () => {
    const searchGlobalCitiesMock = jest.fn().mockResolvedValue([
      {
        id: 'city-reykjavik-is',
        name: 'Reykjavik',
        country: 'Iceland',
        code: 'IS',
        countryCode: 'IS',
        flag: '🇮🇸',
        lat: 64.1466,
        lng: -21.9426,
        spotsCount: 12,
      },
    ]);

    usePlacesStore.setState({
      places: [],
      globalCities: [],
      isSearchingCities: false,
      fetchPlaces: jest.fn().mockResolvedValue([]),
      searchGlobalCities: searchGlobalCitiesMock,
    });

    const onComplete = jest.fn();
    const { getByTestId, getByText, getAllByText } = render(
      <AccordionTripWizardModal visible={true} onClose={jest.fn()} onComplete={onComplete} />
    );

    // Step 1 uses single destination search input for worldwide destinations
    const destInput = getByTestId('destination-search-input');
    expect(destInput).toBeTruthy();

    await act(async () => {
      fireEvent.changeText(destInput, 'Reykjavik');
    });

    await waitFor(() => {
      expect(searchGlobalCitiesMock).toHaveBeenCalledWith('Reykjavik');
      expect(getByTestId('global-city-result-city-reykjavik-is')).toBeTruthy();
    });

    // Tapping a global city result selects Reykjavik and advances to Step 2 (When?)
    await act(async () => {
      fireEvent.press(getByTestId('global-city-result-city-reykjavik-is'));
    });

    expect(getAllByText(/Reykjavik/i).length).toBeGreaterThanOrEqual(1);
    expect(getByText(/When\?/i)).toBeTruthy();
  });

  test('RED-MOB-GLOB-02: Typing an arbitrary town/island offline still shows 1-tap custom worldwide destination option', async () => {
    usePlacesStore.setState({
      places: [],
      globalCities: [],
      isSearchingCities: false,
      fetchPlaces: jest.fn().mockResolvedValue([]),
      searchGlobalCities: jest.fn().mockResolvedValue([]),
    });

    const { getByTestId, getByText, getAllByText } = render(
      <AccordionTripWizardModal visible={true} onClose={jest.fn()} onComplete={jest.fn()} />
    );

    await act(async () => {
      fireEvent.changeText(getByTestId('destination-search-input'), 'Con Dao Island');
    });

    await waitFor(() => {
      expect(getByTestId('custom-global-destination-btn')).toBeTruthy();
    });

    await act(async () => {
      fireEvent.press(getByTestId('custom-global-destination-btn'));
    });

    expect(getAllByText(/Con Dao Island/i).length).toBeGreaterThanOrEqual(1);
    expect(getByText(/When\?/i)).toBeTruthy();
  });
});
