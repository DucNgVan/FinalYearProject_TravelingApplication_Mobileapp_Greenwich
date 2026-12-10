import fs from 'fs';
import path from 'path';
import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import TripPrivacyConsentModal from '../../src/components/plan/TripPrivacyConsentModal';
import HomeScreen from '../../src/screens/home/HomeScreen';
import PlanScreen from '../../src/screens/plan/PlanScreen';
import AccordionTripWizardModal from '../../src/components/plan/AccordionTripWizardModal';
import { useAuthStore } from '../../src/stores/auth.store';
import { useItineraryStore } from '../../src/stores/itinerary.store';
import { useBlueprintStore } from '../../src/stores/blueprint.store';
import { useThemeStore } from '../../src/stores/theme.store';

describe('TD-113 Frontend RED: Concise Privacy Auto-Close, Pill Explore Bar, Active/History Split, Rename & Delete Plan, Android fontSize Guard', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useThemeStore.getState().setThemeMode('light');
    useAuthStore.setState({
      user: { id: 'u-td113', fullName: 'Duc Navigator', email: 'duc@nomadix.app' },
      isAuthenticated: true,
    });
  });

  test('RED-TD113-FE-01: TripPrivacyConsentModal saves consent and immediately calls onClose to return to Plan Details', () => {
    const onSavePrivacy = jest.fn();
    const onClose = jest.fn();

    const { getByTestId } = render(
      <TripPrivacyConsentModal
        visible={true}
        trip={{
          id: 'trip-113',
          title: 'Da Nang Squad',
          privacyLevel: 'PRIVATE',
          publishedPhotoIds: [],
        }}
        memories={[]}
        onSavePrivacy={onSavePrivacy}
        onClose={onClose}
      />
    );

    fireEvent.press(getByTestId('privacy-option-blueprint-no-photos'));
    fireEvent.press(getByTestId('privacy-save-btn'));

    expect(onSavePrivacy).toHaveBeenCalledWith(
      expect.objectContaining({ privacyLevel: 'PUBLIC_BLUEPRINT_NO_PHOTOS' })
    );
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test('RED-TD113-FE-02: Explore | Saved segmented bar in HomeScreen uses full rounded pill borderRadius (99)', () => {
    useBlueprintStore.setState({
      blueprints: [],
      savedBlueprintIds: [],
      isLoading: false,
      fetchBlueprints: jest.fn().mockResolvedValue([]),
    });

    const { getByTestId } = render(
      <HomeScreen onNavigateTab={jest.fn()} onOpenProfile={jest.fn()} />
    );

    const barStyle = StyleSheet.flatten(getByTestId('blueprint-tabs-bar').props.style);
    const tabStyle = StyleSheet.flatten(getByTestId('blueprint-tab-explore').props.style);
    expect(barStyle.borderRadius).toBeGreaterThanOrEqual(99);
    expect(tabStyle.borderRadius).toBeGreaterThanOrEqual(99);
  });

  test('RED-TD113-FE-03: PlanScreen separates Active and History (darkened COMPLETED cards), supports Rename & Delete, and Wizard Step 1 allows custom Plan Name', async () => {
    const mockDeleteTrip = jest.fn().mockResolvedValue(true);
    const mockUpdateTripMeta = jest.fn().mockResolvedValue({
      id: 'trip-active-1',
      title: 'Da Nang Chill Squad',
    });

    useItineraryStore.setState({
      trips: [
        {
          id: 'trip-active-1',
          title: 'Da Nang Beach Retreat',
          destinationCity: 'Da Nang',
          country: 'Vietnam',
          status: 'Ready',
          progressPercentage: 25,
          days: [{ dayNumber: 1, items: [{ id: 's1', name: 'My Khe Beach' }] }],
        },
        {
          id: 'trip-done-1',
          title: 'Hoi An Lanterns 2026',
          destinationCity: 'Hoi An',
          country: 'Vietnam',
          status: 'COMPLETED',
          progressPercentage: 100,
          days: [{ dayNumber: 1, items: [{ id: 's2', name: 'Ancient Town' }] }],
        },
      ],
      currentTrip: null,
      isLoading: false,
      fetchTrips: jest.fn().mockResolvedValue([]),
      deleteTrip: mockDeleteTrip,
      updateTripMeta: mockUpdateTripMeta,
    });

    const { getByTestId, queryByTestId, getByText } = render(<PlanScreen />);

    // Active | History pill tabs exist
    expect(getByTestId('plan-hub-tab-active')).toBeTruthy();
    expect(getByTestId('plan-hub-tab-history')).toBeTruthy();

    // Active tab shows active trip with its custom title (NOT overwritten as "Da Nang Expedition") and hides completed trip
    expect(getByTestId('trip-hero-card-trip-active-1')).toBeTruthy();
    expect(getByText('Da Nang Beach Retreat')).toBeTruthy();
    expect(queryByTestId('trip-hero-card-trip-done-1')).toBeNull();

    // Rename action opens rename modal and calls updateTripMeta
    fireEvent.press(getByTestId('trip-card-rename-btn-trip-active-1'));
    const renameInput = getByTestId('rename-trip-input');
    fireEvent.changeText(renameInput, 'Da Nang Chill Squad');
    fireEvent.press(getByTestId('rename-trip-save-btn'));
    await waitFor(() => {
      expect(mockUpdateTripMeta).toHaveBeenCalledWith('trip-active-1', {
        title: 'Da Nang Chill Squad',
      });
    });

    // Delete action opens confirmation modal and calls deleteTrip
    fireEvent.press(getByTestId('trip-card-delete-btn-trip-active-1'));
    expect(getByTestId('delete-trip-confirm-modal')).toBeTruthy();
    fireEvent.press(getByTestId('delete-trip-confirm-btn'));
    await waitFor(() => {
      expect(mockDeleteTrip).toHaveBeenCalledWith('trip-active-1');
    });

    // Switching to History shows completed trip with darkened COMPLETED badge
    fireEvent.press(getByTestId('plan-hub-tab-history'));
    expect(getByTestId('trip-hero-card-trip-done-1')).toBeTruthy();
    expect(getByTestId('trip-hero-completed-badge-trip-done-1')).toBeTruthy();
    expect(getByText('Hoi An Lanterns 2026')).toBeTruthy();

    // Wizard Step 1 allows entering a custom Plan Name
    const wizard = render(
      <AccordionTripWizardModal visible={true} onClose={jest.fn()} onComplete={jest.fn()} />
    );
    expect(wizard.getByTestId('wizard-trip-name-input')).toBeTruthy();
  });

  test('RED-TD113-FE-04: Android Fabric guard — zero fontSize <= 0 in client/App.js and client/src/**', () => {
    const clientRoot = path.resolve(__dirname, '../..');
    const walk = (dir, out = []) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (['node_modules', '.expo', 'tests', 'preview'].includes(entry.name)) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full, out);
        else if (/\.(js|jsx|ts|tsx)$/.test(entry.name)) out.push(full);
      }
      return out;
    };
    const files = [path.join(clientRoot, 'App.js'), ...walk(path.join(clientRoot, 'src'))];
    const violations = [];
    for (const filePath of files) {
      const lines = fs.readFileSync(filePath, 'utf8').split('\n');
      lines.forEach((line, idx) => {
        const match = line.match(/fontSize\s*:\s*(-?\d+(?:\.\d+)?)\b/);
        if (match && Number(match[1]) <= 0) {
          violations.push(`${path.relative(clientRoot, filePath)}:${idx + 1} (${line.trim()})`);
        }
      });
    }
    expect(violations).toEqual([]);
  });
});
