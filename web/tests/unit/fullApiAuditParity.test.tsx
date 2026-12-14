import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import apiClient, { probeServerHealth } from '../../src/api/client';
import AppShell from '../../src/components/layout/AppShell';
import LoginPage from '../../src/pages/auth/LoginPage';
import { useAuthStore } from '../../src/stores/auth.store';
import { useGamificationStore } from '../../src/stores/gamification.store';
import { useItineraryStore } from '../../src/stores/itinerary.store';
import { useExpenseStore } from '../../src/stores/expense.store';
import { useSupportStore } from '../../src/stores/support.store';

describe('TD-131 RED: Shell UI Cleanup, Live Profile Hydration & Full Web API Contract Parity', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({
      user: {
        id: 'u-audit-1',
        fullName: 'Nguyen Van Duc',
        email: 'ducnv1792005@gmail.com',
        level: 3,
        xp: 850,
      },
      isAuthenticated: true,
      isGuest: false,
      accessToken: 'tok-audit',
    });
  });

  it('RED-WEB-AUDIT-01: AppShell removes "Live Sync Active" and "Private by Default · Zero-PII" labels', () => {
    render(
      <MemoryRouter initialEntries={['/profile']}>
        <AppShell>
          <div>Content</div>
        </AppShell>
      </MemoryRouter>
    );

    expect(screen.queryByText(/Live Sync Active/i)).toBeNull();
    expect(screen.queryByText(/Private by Default · Zero-PII/i)).toBeNull();
  });

  it('RED-WEB-AUDIT-02: gamification.store.fetchProfile() hydrates real xp, level, tripsCount, checkinsCount & earnedBadges from backend', async () => {
    vi.spyOn(apiClient, 'get').mockImplementation((url: string) => {
      if (url === '/gamification/profile') {
        return Promise.resolve({
          xp: 920,
          level: 3,
          title: 'Pathfinder',
          nextLevelXp: 1500,
          checkinsCount: 6,
          unlockedBadgesCount: 2,
          earnedBadges: [
            { id: 'bg-level-2', name: 'Trail Scout', type: 'LEVEL' },
            { id: 'bg-city-da-nang', name: 'Da Nang Explorer', type: 'CITY', city: 'Da Nang' },
          ],
        }) as never;
      }
      if (url === '/gamification/users/u-audit-1/public-profile') {
        return Promise.resolve({
          xp: 920,
          level: 3,
          nextLevelXp: 1500,
          tripsCount: 4,
          checkinsCount: 6,
          earnedBadges: [
            { id: 'bg-level-2', name: 'Trail Scout', type: 'LEVEL' },
            { id: 'bg-city-da-nang', name: 'Da Nang Explorer', type: 'CITY', city: 'Da Nang' },
          ],
        }) as never;
      }
      return Promise.resolve({}) as never;
    });

    await useGamificationStore.getState().fetchProfile();
    const g = useGamificationStore.getState();
    expect(g.level).toBe(3);
    expect(g.xp).toBe(920);
    expect(g.tripsCount).toBe(4);
    expect(g.checkinsCount).toBe(6);
    expect(g.earnedBadges.length).toBe(2);
  });

  it('RED-WEB-AUDIT-03: Swap alternatives, single Packing item response, Expenses/Debts response & Support reply match exact backend schemas', async () => {
    // 1. Alternatives unwrap nearbyAlternatives
    vi.spyOn(apiClient, 'get').mockImplementation((url: string) => {
      if (url.includes('/alternatives')) {
        return Promise.resolve({
          tripId: 't1',
          dayNumber: 1,
          nearbyAlternatives: [{ id: 'alt-1', name: 'Linh Ung Pagoda', detourKm: 3.4 }],
          otherDayStops: [],
        }) as never;
      }
      if (url === '/trips/t1/expenses') {
        return Promise.resolve({
          expenses: [{ id: 'e1', title: 'Dinner', amount: 800000, paidByName: 'Duc' }],
        }) as never;
      }
      if (url === '/trips/t1/debts') {
        return Promise.resolve({
          totalExpense: 800000,
          memberBalances: [{ userId: 'u1', name: 'Duc', netBalance: 400000 }],
          settlementPlan: [
            { debtorId: 'u2', debtorName: 'Linh', creditorId: 'u1', creditorName: 'Duc', amount: 400000 },
          ],
        }) as never;
      }
      return Promise.resolve({}) as never;
    });

    const alts = await useItineraryStore.getState().fetchDayAlternatives('t1', 1, 'stop-1');
    expect(alts.length).toBe(1);
    expect(alts[0].name).toBe('Linh Ung Pagoda');
    expect(alts[0].distanceKm).toBe(3.4);

    // 2. Packing list POST returns single created item -> appended into selectedTrip.packingList
    useItineraryStore.setState({
      selectedTrip: { id: 't1', title: 'Trip', destinationCity: 'Da Nang', days: [], packingList: [] },
    });
    const postSpy = vi.spyOn(apiClient, 'post').mockImplementation((url: string) => {
      if (url.includes('/packing-list')) {
        return Promise.resolve({ id: 'pk-new', title: 'Powerbank', category: 'Tech', checked: false }) as never;
      }
      return Promise.resolve({ id: 'ok' }) as never;
    });

    await useItineraryStore.getState().addPackingItem('t1', { name: 'Powerbank', category: 'Tech' });
    expect(useItineraryStore.getState().selectedTrip?.packingList?.length).toBe(1);
    expect(useItineraryStore.getState().selectedTrip?.packingList?.[0].name).toBe('Powerbank');

    // 3. Expenses unwrap totalExpense, memberBalances & settlementPlan + settle sends debtorId/creditorId
    await useExpenseStore.getState().fetchTripExpenses('t1');
    const bal = useExpenseStore.getState().balancesByTrip['t1'];
    expect(bal.totalSpend).toBe(800000);
    expect(bal.settlements.length).toBe(1);
    expect(bal.settlements[0].fromUserId).toBe('u2');
    expect(bal.settlements[0].toUserId).toBe('u1');

    await useExpenseStore
      .getState()
      .recordSettlement('t1', { fromUserId: 'u2', toUserId: 'u1', amount: 400000 });
    expect(postSpy).toHaveBeenCalledWith(
      '/trips/t1/debts/settle',
      expect.objectContaining({ debtorId: 'u2', creditorId: 'u1', amount: 400000 })
    );

    // 4. Support ticket reply sends { message } (not { text })
    await useSupportStore.getState().sendTicketReply('sup-1', 'Thanks agent!');
    expect(postSpy).toHaveBeenCalledWith('/support/tickets/sup-1/messages', {
      message: 'Thanks agent!',
    });
  });

  it('RED-WEB-LOGIN-01: LoginPage matches Nomadix Mobile LoginScreen 1:1 (scenic hero photo, exact tagline, Login / Continue as guest (Viewer) / Sign Up, zero marketing pill)', () => {
    render(
      <MemoryRouter initialEntries={['/login']}>
        <LoginPage />
      </MemoryRouter>
    );

    const heroBg = screen.getByTestId('web-login-hero-bg') as HTMLImageElement;
    expect(heroBg.src).toContain('photo-1528127269322-539801943592');
    expect(screen.getByText('Travel together.')).toBeInTheDocument();
    expect(screen.getByText('Split nothing')).toBeInTheDocument();
    expect(screen.getByText('but joy.')).toBeInTheDocument();
    expect(
      screen.getByText('Flights, stays, shared itineraries and smart expense splitting.')
    ).toBeInTheDocument();
    expect(screen.getByTestId('web-login-submit-btn')).toHaveTextContent(/^Login$/);
    expect(screen.getByText('Continue as guest (Viewer)')).toBeInTheDocument();
    expect(screen.getByText('Sign Up')).toBeInTheDocument();
    expect(screen.queryByText(/Private by Default · Real-Time Mobile/i)).toBeNull();
  });

  it('RED-WEB-LOGIN-02: probeServerHealth never exposes raw "signal is aborted without reason" on timeout', async () => {
    const abortFetch = vi.fn().mockRejectedValue(new Error('signal is aborted without reason'));
    const res = await probeServerHealth({ fetchImpl: abortFetch as unknown as typeof fetch, timeoutMs: 20 });
    expect(res.ok).toBe(false);
    expect(res.error || '').not.toMatch(/signal is aborted/i);
    expect(res.error || '').toMatch(/timed out|unreachable|connect/i);
  });
});
