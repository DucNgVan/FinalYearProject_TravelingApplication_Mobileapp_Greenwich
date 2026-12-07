import React from 'react';
import fs from 'fs';
import path from 'path';
import { render } from '@testing-library/react-native';
import HomeScreen from '../../src/screens/home/HomeScreen';
import PlanScreen from '../../src/screens/plan/PlanScreen';
import ProfileScreen from '../../src/screens/account/ProfileScreen';
import { useAuthStore } from '../../src/stores/auth.store';
import { useThemeStore } from '../../src/stores/theme.store';
import { useItineraryStore } from '../../src/stores/itinerary.store';

describe('TD-91 TDD RED: Complete Removal of Q&A Forum from Mobile Client', () => {
  beforeEach(() => {
    useThemeStore.getState().setThemeMode('light');
    useAuthStore.setState({
      user: { id: 'u1', fullName: 'Nguyen Van Duc', email: 'abc@gmail.com' },
      isAuthenticated: true,
      isGuest: false,
    });
    useItineraryStore.setState({
      trips: [
        {
          id: 'trip-qa-check-1',
          title: 'Da Nang Retreat',
          destinationCity: 'Da Nang',
          startDate: '2026-12-20',
          endDate: '2026-12-22',
          days: [{ dayIndex: 1, title: 'Day 1', items: [] }],
          collaborators: [{ userId: 'u1', role: 'OWNER', status: 'ACCEPTED' }],
        },
      ],
      currentTrip: {
        id: 'trip-qa-check-1',
        title: 'Da Nang Retreat',
        destinationCity: 'Da Nang',
        startDate: '2026-12-20',
        endDate: '2026-12-22',
        days: [{ dayIndex: 1, title: 'Day 1', items: [] }],
        collaborators: [{ userId: 'u1', role: 'OWNER', status: 'ACCEPTED' }],
      },
    });
  });

  test('RED-NO-QA-01: PlanScreen, ProfileScreen, and HomeScreen render ZERO Q&A buttons, links, or forum cards', () => {
    const planView = render(<PlanScreen />);
    expect(planView.queryByTestId('plan-open-city-forum-btn')).toBeNull();
    expect(planView.queryByText('Q&A')).toBeNull();
    // Privacy Consent & Invite remain intact (legacy social feed Share button removed per TD-105)
    expect(planView.getByTestId('plan-privacy-consent-btn')).toBeTruthy();
    expect(planView.queryByTestId('plan-share-to-feed-btn')).toBeNull();
    expect(planView.getByTestId('trip-detail-invite-btn')).toBeTruthy();

    const profileView = render(<ProfileScreen />);
    expect(profileView.queryByText(/Community Q&A Forum/i)).toBeNull();
    expect(profileView.queryByTestId('profile-community-forum-btn')).toBeNull();

    const homeView = render(<HomeScreen />);
    expect(homeView.queryByText(/COMMUNITY Q&A FORUM/i)).toBeNull();
    expect(homeView.queryByText(/Open Q&A Forum/i)).toBeNull();
  });

  test('RED-NO-QA-02: CommunityForumModal.js and forum.store.js are removed and no screen imports CommunityForumModal', () => {
    const clientSrc = path.resolve(__dirname, '../../src');
    expect(fs.existsSync(path.join(clientSrc, 'components/community/CommunityForumModal.js'))).toBe(false);
    expect(fs.existsSync(path.join(clientSrc, 'stores/forum.store.js'))).toBe(false);

    const screenFiles = [
      path.join(clientSrc, 'screens/home/HomeScreen.js'),
      path.join(clientSrc, 'screens/plan/PlanScreen.js'),
      path.join(clientSrc, 'screens/account/ProfileScreen.js'),
    ];
    for (const file of screenFiles) {
      const content = fs.readFileSync(file, 'utf8');
      expect(content).not.toContain('CommunityForumModal');
      expect(content).not.toContain('useForumStore');
    }
  });
});
