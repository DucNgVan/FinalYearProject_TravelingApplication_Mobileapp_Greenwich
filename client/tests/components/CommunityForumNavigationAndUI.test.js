import React from 'react';
import { StyleSheet } from 'react-native';
import { render, fireEvent, act } from '@testing-library/react-native';
import HomeScreen from '../../src/screens/home/HomeScreen';
import PlanScreen from '../../src/screens/plan/PlanScreen';
import ProfileScreen from '../../src/screens/account/ProfileScreen';
import CommunityForumModal from '../../src/components/community/CommunityForumModal';
import { useForumStore } from '../../src/stores/forum.store';
import { useAuthStore } from '../../src/stores/auth.store';
import { useThemeStore } from '../../src/stores/theme.store';
import { useItineraryStore } from '../../src/stores/itinerary.store';
import { useBookingStore } from '../../src/stores/booking.store';
import { useCurrencyStore } from '../../src/stores/currency.store';
import apiClient from '../../src/api/client';

jest.mock('../../src/api/client', () => ({
  get: jest.fn().mockResolvedValue({ questions: [] }),
  post: jest.fn().mockResolvedValue({}),
}));

describe('TDD RED Phase: Community Q&A Forum Navigation, Zero-Mock Store & Flight UI Harmonization', () => {
  beforeEach(() => {
    act(() => {
      useThemeStore.getState().setThemeMode('light');
    });
    useCurrencyStore.setState({ fetchRates: jest.fn() });
    useAuthStore.setState({
      user: {
        id: 'usr-duc-01',
        fullName: 'Nguyen Van Duc',
        email: 'ducnva.wk@gmail.com',
        role: 'LOCAL_GUIDE',
      },
      isAuthenticated: true,
      isGuest: false,
    });
    useBookingStore.setState({ bookedTickets: [], bookedHotels: [] });
  });

  test('RED-FORUM-NAV-01: Renders prominent Community Q&A entry points on HomeScreen, PlanScreen, and dedicated COMMUNITY section in ProfileScreen', () => {
    // 1. HomeScreen has executive Community Q&A card with #0E1B2C header strip and opens modal
    const homeRender = render(<HomeScreen />);
    const homeForumCard = homeRender.getByTestId('home-community-forum-card');
    expect(homeForumCard).toBeTruthy();

    const homeHeaderStrip = homeRender.getByTestId('forum-home-header-strip');
    const stripStyle = StyleSheet.flatten(homeHeaderStrip.props.style);
    expect(stripStyle.backgroundColor).toBe('#0E1B2C');

    fireEvent.press(homeRender.getByTestId('home-open-forum-btn'));
    expect(homeRender.getByTestId('community-forum-modal')).toBeTruthy();
    homeRender.unmount();

    // 2. PlanScreen trip detail view provides a 1-tap Q&A button filtered to the trip destination
    const danangTrip = {
      id: 'trip-danang-qa',
      title: 'Da Nang Expedition',
      destination: 'Da Nang',
      destinationCity: 'Da Nang',
      status: 'Ready',
      days: [{ dayIndex: 1, items: [{ id: 's1', name: 'Dragon Bridge', arrivalTime: '09:00' }] }],
    };
    useItineraryStore.setState({ trips: [danangTrip], currentTrip: danangTrip });

    const planRender = render(<PlanScreen />);
    const planForumBtn = planRender.getByTestId('plan-open-city-forum-btn');
    expect(planForumBtn).toBeTruthy();
    fireEvent.press(planForumBtn);
    expect(planRender.getByTestId('community-forum-modal')).toBeTruthy();
    expect(useForumStore.getState().selectedCity).toBe('Da Nang');
    planRender.unmount();

    // 3. ProfileScreen elevates Community Q&A into its own dedicated COMMUNITY section with #F1F5F9 badge
    const profileRender = render(<ProfileScreen />);
    expect(profileRender.getByText(/^COMMUNITY$/i)).toBeTruthy();
    const forumBadge = profileRender.getByTestId('badge-icon-forum');
    expect(StyleSheet.flatten(forumBadge.props.style).backgroundColor).toBe('#F1F5F9');
    profileRender.unmount();
  });

  test('RED-FORUM-REAL-02: Zero hardcoded sample data by default, calls fetchQuestions() on open, renders clean empty state, and uses real user.fullName', async () => {
    // Store must not contain hardcoded seed questions (q-seed-danang-01 / Minh Nguyen)
    const initialQuestions = useForumStore.getState().questions;
    expect(initialQuestions.some((q) => q.id === 'q-seed-danang-01')).toBe(false);

    const fetchSpy = jest.fn().mockResolvedValue([]);
    const originalFetch = useForumStore.getState().fetchQuestions;
    useForumStore.setState({
      questions: [],
      selectedCity: 'All',
      fetchQuestions: fetchSpy,
    });

    const { getByTestId, getByText, queryByText, unmount } = render(
      <CommunityForumModal visible={true} onClose={jest.fn()} />
    );

    // Must call fetchQuestions automatically when modal opens
    expect(fetchSpy).toHaveBeenCalled();

    // Must render clean empty state with zero fake sample questions
    expect(queryByText(/Minh Nguyen/i)).toBeNull();
    expect(getByTestId('forum-empty-state')).toBeTruthy();
    expect(getByText(/No Questions Yet/i)).toBeTruthy();

    // Tapping empty state CTA opens the Ask form and uses real user.fullName on submit
    fireEvent.press(getByTestId('forum-empty-ask-btn'));
    fireEvent.changeText(getByTestId('forum-question-title-input'), 'Best seafood spot near My Khe Beach?');
    fireEvent.changeText(getByTestId('forum-question-body-input'), 'Going with a squad of 4 tonight.');
    await act(async () => {
      fireEvent.press(getByTestId('forum-submit-question-btn'));
    });

    expect(getByText('Best seafood spot near My Khe Beach?')).toBeTruthy();
    expect(getByText(/Asked by Nguyen Van Duc/i)).toBeTruthy();

    unmount();
    useForumStore.setState({ fetchQuestions: originalFetch });
  });

  test('RED-FORUM-UI-03: Supports keyword search filtering, in-form city selector pills when asking, and #0E1B2C / #121316 theme synchronization', async () => {
    useForumStore.setState({
      selectedCity: 'All',
      questions: [
        {
          id: 'q-real-1',
          city: 'Da Nang',
          title: 'Sunrise coffee near Son Tra Peninsula?',
          content: 'Looking for specialty pour-over open at 6 AM.',
          authorName: 'Lan Tran',
          answers: [],
        },
        {
          id: 'q-real-2',
          city: 'Tokyo',
          title: 'Suica card on iPhone Wallet for Shinkansen?',
          content: 'Can we tap IC card or need separate QR ticket?',
          authorName: 'Kenji Sato',
          answers: [],
        },
      ],
    });

    const { getByTestId, getByText, queryByText, rerender } = render(
      <CommunityForumModal visible={true} onClose={jest.fn()} />
    );

    // Search input filters questions in real time
    const searchInput = getByTestId('forum-search-input');
    fireEvent.changeText(searchInput, 'Suica');
    expect(getByText('Suica card on iPhone Wallet for Shinkansen?')).toBeTruthy();
    expect(queryByText('Sunrise coffee near Son Tra Peninsula?')).toBeNull();

    // Clear search and open Ask form -> select Hoi An city pill directly inside the form
    fireEvent.changeText(searchInput, '');
    fireEvent.press(getByTestId('forum-open-ask-btn'));
    const hoiAnAskChip = getByTestId('forum-ask-city-Hoi An');
    expect(hoiAnAskChip).toBeTruthy();
    fireEvent.press(hoiAnAskChip);

    fireEvent.changeText(getByTestId('forum-question-title-input'), 'Lantern boat ride ticket price?');
    await act(async () => {
      fireEvent.press(getByTestId('forum-submit-question-btn'));
    });

    const posted = useForumStore.getState().questions.find((q) => q.title === 'Lantern boat ride ticket price?');
    expect(posted).toBeTruthy();
    expect(posted.city).toBe('Hoi An');

    // Switch to Dark Mode -> root container uses #121316 Obsidian background
    act(() => {
      useThemeStore.getState().setThemeMode('dark');
    });
    rerender(<CommunityForumModal visible={true} onClose={jest.fn()} />);
    const rootModal = getByTestId('community-forum-modal');
    expect(StyleSheet.flatten(rootModal.props.style).backgroundColor).toBe('#121316');
  });
});
