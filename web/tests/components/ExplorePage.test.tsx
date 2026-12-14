import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import ExplorePage from '../../src/pages/explore/ExplorePage';
import { useBlueprintStore } from '../../src/stores/blueprint.store';

describe('Phase W2 RED: Explore Blueprints Page (Diacritics, Exact-Email Privacy, Zero Status Pill, Use This Plan, Zero-PII Profile & Report)', () => {
  const sampleBp = {
    id: 'bp-web-dn-1',
    title: 'Đà Nẵng Coastal Escape',
    destinationCity: 'Đà Nẵng',
    country: 'Vietnam',
    totalDays: 3,
    stopCount: 6,
    totalDistanceKm: 19.2,
    tripPace: 'BALANCED',
    budgetRangeLabel: '3.5M - 4.8M VND',
    privacyLevel: 'PUBLIC_BLUEPRINT_SELECTED_PHOTOS',
    approvedPhotos: [
      {
        id: 'p1',
        photoUri: 'https://pub-f221d1e71c7047498ed6f79267e39802.r2.dev/social/dn1.jpg',
        locationName: 'My Khe Beach',
      },
    ],
    author: {
      id: 'u-author-web-1',
      displayName: 'Duc Nguyen',
      level: 5,
      xp: 1800,
    },
    likesCount: 12,
    savesCount: 4,
    forkCount: 3,
    days: [{ dayNumber: 1, title: 'Day 1', items: [{ id: 's1', name: 'Dragon Bridge', category: 'Sights' }] }],
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    useBlueprintStore.setState({
      blueprints: [sampleBp],
      savedBlueprintIds: [],
      isLoading: false,
      isForking: false,
      fetchBlueprints: vi.fn().mockResolvedValue([sampleBp]),
      forkBlueprint: vi.fn().mockResolvedValue({ itinerary: { id: 'forked-web-1' } }),
      toggleLikeBlueprint: vi.fn(),
      toggleSaveBlueprint: vi.fn(),
    });
  });

  it('RED-WEB-W2-01: ExplorePage hides privacy status pills and uses "Use This Plan" CTA (zero "Fork & Remix with AI")', () => {
    render(
      <MemoryRouter>
        <ExplorePage />
      </MemoryRouter>
    );

    expect(screen.queryByText(/Route Only/i)).toBeNull();
    expect(screen.queryByText(/Selected Place Photos Only/i)).toBeNull();
    expect(screen.queryByText(/Fork & Remix/i)).toBeNull();
    expect(screen.getByText('Use This Plan')).toBeInTheDocument();
  });

  it('RED-WEB-W2-02: Filtering by "Da Nang" chip or searching "da nang" matches Vietnamese "Đà Nẵng" plans', () => {
    render(
      <MemoryRouter>
        <ExplorePage />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByTestId('web-city-chip-da-nang'));
    expect(screen.getByText('Đà Nẵng Coastal Escape')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('web-city-chip-all'));
    fireEvent.change(screen.getByTestId('web-explore-search-input'), {
      target: { value: 'da nang' },
    });
    expect(screen.getByText('Đà Nẵng Coastal Escape')).toBeInTheDocument();
  });

  it('RED-WEB-W2-03: Exact email search invokes fetchBlueprints({ q }) with zero email autocomplete dropdown', async () => {
    const fetchMock = vi.fn().mockResolvedValue([sampleBp]);
    useBlueprintStore.setState({ fetchBlueprints: fetchMock });

    render(
      <MemoryRouter>
        <ExplorePage />
      </MemoryRouter>
    );

    const input = screen.getByTestId('web-explore-search-input');
    fireEvent.change(input, { target: { value: 'author@nomadix.app' } });
    fireEvent.submit(input.closest('form')!);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(expect.objectContaining({ q: 'author@nomadix.app' }));
    });
    expect(screen.queryByTestId('web-email-dropdown')).toBeNull();
  });

  it('RED-WEB-W2-04: Clicking author opens Zero-PII TravelerProfileModal (no email) and clicking ⋯ opens ReportSafetyModal', () => {
    render(
      <MemoryRouter>
        <ExplorePage />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByTestId('web-blueprint-author-bp-web-dn-1'));
    expect(screen.getByTestId('web-traveler-profile-modal')).toBeInTheDocument();
    expect(screen.getByText('Achievements')).toBeInTheDocument();
    expect(screen.queryByText(/@/)).toBeNull();

    fireEvent.click(screen.getByTestId('web-traveler-profile-close'));
    fireEvent.click(screen.getByTestId('web-blueprint-more-bp-web-dn-1'));
    expect(screen.getByTestId('web-report-safety-modal')).toBeInTheDocument();
    expect(screen.getByText(/Fake Location/i)).toBeInTheDocument();
  });

  it('RED-WEB-EXP-MOBILE-01: ExplorePage follows Mobile HomeScreen UI 1:1 (Explore|Saved pill bar, Pace/City chips, peek photo carousel, 3D·BALANCED badge, Preview Day-by-Day Route, zero hero banner)', () => {
    render(
      <MemoryRouter>
        <ExplorePage />
      </MemoryRouter>
    );

    expect(screen.queryByText(/Discover Verified Real-World Routes/i)).toBeNull();
    expect(screen.getByTestId('web-explore-tab-explore')).toBeInTheDocument();
    expect(screen.getByTestId('web-explore-tab-saved')).toBeInTheDocument();
    expect(screen.getByText('All Paces')).toBeInTheDocument();
    expect(screen.getByText('All Cities')).toBeInTheDocument();
    expect(screen.getByText('3D · BALANCED')).toBeInTheDocument();
    expect(screen.getByText('Preview Day-by-Day Route')).toBeInTheDocument();
    expect(screen.getByTestId('web-blueprint-carousel-bp-web-dn-1')).toBeInTheDocument();

    // Expanding day-by-day preview shows stops inline inside card
    fireEvent.click(screen.getByText('Preview Day-by-Day Route'));
    expect(screen.getByText(/Dragon Bridge/i)).toBeInTheDocument();
  });
});
