import fs from 'fs';
import path from 'path';
import React from 'react';
import { render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import apiClient from '../../src/api/client';
import { useAuthStore } from '../../src/stores/auth.store';
import { useItineraryStore } from '../../src/stores/itinerary.store';
import { useMemoryStore } from '../../src/stores/memory.store';
import { useExpenseStore } from '../../src/stores/expense.store';
import { useBlueprintStore } from '../../src/stores/blueprint.store';
import { usePaymentStore } from '../../src/stores/payment.store';
import { useBookingStore } from '../../src/stores/booking.store';
import { useNotificationStore } from '../../src/stores/notification.store';
import { useGamificationStore } from '../../src/stores/gamification.store';
import HomeScreen from '../../src/screens/home/HomeScreen';

const clientRoot = path.resolve(__dirname, '../..');

function walkSrc(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', '.expo', 'tests', 'preview'].includes(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkSrc(full, out);
    else if (/\.(js|jsx|ts|tsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

describe('TD-116 RED: Full QA Audit Remediation (Batch 1 + Batch 2)', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('RED-TD116-01 (BUG-01): itineraryStore.addStop calls canonical POST /itineraries/:id/days/:dayNumber/items with addStopSchema payload and syncs currentTrip & trips', async () => {
    const initialTrip = {
      id: 'trip-qa-1',
      destinationCity: 'Da Nang',
      days: [{ dayNumber: 1, dayIndex: 1, items: [] }],
    };
    useItineraryStore.setState({
      trips: [initialTrip],
      currentTrip: initialTrip,
      isLoading: false,
      error: null,
    });

    const serverUpdatedTrip = {
      ...initialTrip,
      days: [
        {
          dayNumber: 1,
          dayIndex: 1,
          items: [
            {
              id: 'stop-new-1',
              title: 'My Khe Beach',
              name: 'My Khe Beach',
              startTime: '08:30',
            },
          ],
        },
      ],
    };

    const postSpy = jest.spyOn(apiClient, 'post').mockResolvedValueOnce({
      itinerary: serverUpdatedTrip,
    });

    await useItineraryStore.getState().addStop('trip-qa-1', {
      dayIndex: 1,
      name: 'My Khe Beach',
      arrivalTime: '08:30',
      durationMinutes: 90,
    });

    expect(postSpy).toHaveBeenCalledWith(
      '/itineraries/trip-qa-1/days/1/items',
      expect.objectContaining({
        title: 'My Khe Beach',
        location: expect.objectContaining({
          name: 'My Khe Beach',
          address: expect.any(String),
          coordinates: expect.objectContaining({
            lat: expect.any(Number),
            lng: expect.any(Number),
          }),
        }),
      })
    );
    expect(useItineraryStore.getState().currentTrip.days[0].items.length).toBe(1);
    expect(useItineraryStore.getState().trips[0].days[0].items.length).toBe(1);
  });

  test('RED-TD116-02 (BUG-02): authStore.logout() clears all private session stores (memories, expenses, blueprints, payments, bookings)', () => {
    useMemoryStore.setState({
      memoriesByTrip: { 'trip-priv-1': [{ id: 'm1', photoUri: 'https://r2.dev/private.jpg' }] },
    });
    useExpenseStore.setState({
      expenses: [{ id: 'e1', title: 'Private Dinner', amount: 500000 }],
      debtSummary: { totalExpenses: 500000 },
    });
    useBlueprintStore.setState({
      savedBlueprintIds: ['bp-1'],
      recapByTrip: { 'trip-priv-1': { token: 'secret-recap' } },
    });
    usePaymentStore.setState({
      savedCards: [{ id: 'card-1', last4: '4242', brand: 'Visa' }],
    });
    useBookingStore.setState({
      myTickets: [{ id: 'tkt-1', pnr: 'NX999' }],
      myHotelBookings: [{ id: 'htl-1', hotelName: 'Secret Resort' }],
    });

    useAuthStore.getState().logout();

    expect(useMemoryStore.getState().memoriesByTrip).toEqual({});
    expect(useExpenseStore.getState().expenses).toEqual([]);
    expect(useExpenseStore.getState().debtSummary).toBeNull();
    expect(useBlueprintStore.getState().savedBlueprintIds).toEqual([]);
    expect(useBlueprintStore.getState().recapByTrip).toEqual({});
    expect(usePaymentStore.getState().savedCards).toEqual([]);
    expect(useBookingStore.getState().myTickets).toEqual([]);
    expect(useBookingStore.getState().myHotelBookings).toEqual([]);
  });

  test('RED-TD116-03 (BUG-04): Every <LucideIcon name="..." /> used in client/ is registered in LucideIcon.js (no silent fallback to Home icon)', () => {
    const lucidePath = path.join(clientRoot, 'src/components/common/LucideIcon.js');
    const lucideSrc = fs.readFileSync(lucidePath, 'utf8');
    const block = lucideSrc.match(/ICON_COMPONENTS\s*=\s*\{([\s\S]*?)\};/);
    const defined = new Set();
    for (const m of block[1].matchAll(/['"]?([a-z0-9-]+)['"]?\s*:/g)) {
      defined.add(m[1]);
    }

    const files = [path.join(clientRoot, 'App.js'), ...walkSrc(path.join(clientRoot, 'src'))];
    const missing = [];
    for (const f of files) {
      const txt = fs.readFileSync(f, 'utf8');
      for (const m of txt.matchAll(/<LucideIcon[^>]*name=['"]([a-z0-9-]+)['"]/g)) {
        if (!defined.has(m[1])) {
          missing.push(`${path.relative(clientRoot, f)} -> ${m[1]}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });

  test('RED-TD116-04 (BUG-05): Zero relative fetch("/api/...") calls in React Native client source', () => {
    const files = [path.join(clientRoot, 'App.js'), ...walkSrc(path.join(clientRoot, 'src'))];
    const badFetches = [];
    for (const f of files) {
      const lines = fs.readFileSync(f, 'utf8').split('\n');
      lines.forEach((l, idx) => {
        if (/\bfetch\(\s*['"`]\/api\//.test(l)) {
          badFetches.push(`${path.relative(clientRoot, f)}:${idx + 1}`);
        }
      });
    }
    expect(badFetches).toEqual([]);
  });

  test('RED-TD116-05 (BUG-07): Zero fake sample notifications or pre-unlocked badges by default', () => {
    useNotificationStore.getState().resetNotifications();
    expect(useNotificationStore.getState().notifications).toEqual([]);
    expect(useNotificationStore.getState().unreadCount).toBe(0);

    useGamificationStore.getState().resetGamification();
    const badges = useGamificationStore.getState().badges || [];
    const falselyUnlocked = badges.filter((b) => b.unlocked === true);
    expect(falselyUnlocked).toEqual([]);
  });

  test('RED-TD116-06 (BUG-06 & UX-01/02/03): Rounded City filter pills, zero Khai Tri fallback, iOS Modal visibility guards, and KeyboardAvoidingView on StopMemoryModal & SwapStopModal', () => {
    // 1. Explore City filter chips use pill borderRadius >= 99
    useBlueprintStore.setState({
      blueprints: [],
      savedBlueprintIds: [],
      isLoading: false,
      fetchBlueprints: jest.fn().mockResolvedValue([]),
    });
    const { getByTestId } = render(
      <HomeScreen onNavigateTab={jest.fn()} onOpenProfile={jest.fn()} />
    );
    const cityChipStyle = StyleSheet.flatten(getByTestId('blueprint-city-chip-da-nang').props.style);
    expect(cityChipStyle.borderRadius).toBeGreaterThanOrEqual(99);

    // 2. Zero hardcoded 'Khai Tri' fallback string in PlanScreen.js
    const planSrc = fs.readFileSync(path.join(clientRoot, 'src/screens/plan/PlanScreen.js'), 'utf8');
    expect(planSrc).not.toContain('Khai Tri');

    // 3. StopMemoryModal & SwapStopModal wrap forms in KeyboardAvoidingView
    const stopMemSrc = fs.readFileSync(
      path.join(clientRoot, 'src/components/plan/StopMemoryModal.js'),
      'utf8'
    );
    const swapSrc = fs.readFileSync(
      path.join(clientRoot, 'src/components/plan/SwapStopModal.js'),
      'utf8'
    );
    expect(stopMemSrc).toContain('KeyboardAvoidingView');
    expect(swapSrc).toContain('KeyboardAvoidingView');

    // 4. Key standalone modal components guard against mounting hidden <Modal> on iOS 27 Fabric
    const guardedModals = [
      'src/components/booking/SandboxBookingModal.js',
      'src/components/booking/SeatMapSelector.js',
      'src/components/booking/TicketSupportModal.js',
      'src/components/common/DobDropdownPicker.js',
      'src/components/common/PhoneNumberInput.js',
      'src/components/gamification/CulturalBadgesModal.js',
      'src/components/plan/GetDirectionsModal.js',
      'src/components/plan/PlanMapDiscovery.js',
    ];
    const unguarded = [];
    for (const rel of guardedModals) {
      const txt = fs.readFileSync(path.join(clientRoot, rel), 'utf8');
      const hasDynamicVisible = [...txt.matchAll(/<Modal\b[^>]*>/g)].some(
        (m) => /visible=\{/.test(m[0]) && !/visible=\{true\}/.test(m[0])
      );
      const hasGuard = /if\s*\(\s*!visible\b/.test(txt);
      if (hasDynamicVisible && !hasGuard) {
        unguarded.push(rel);
      }
    }
    expect(unguarded).toEqual([]);
  });
});
