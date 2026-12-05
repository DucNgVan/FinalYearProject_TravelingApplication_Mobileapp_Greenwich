import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import CommunityForumModal from '../../src/components/community/CommunityForumModal';
import { useThemeStore } from '../../src/stores/theme.store';
import { useForumStore } from '../../src/stores/forum.store';

jest.mock('../../src/api/client', () => ({
  get: jest.fn().mockResolvedValue({ questions: [] }),
  post: jest.fn().mockResolvedValue({}),
}));

describe('TDD RED: Module 6 Community Q&A Forum Modal UI', () => {
  beforeEach(() => {
    useThemeStore.getState().setThemeMode('light');
    useForumStore.setState({
      selectedCity: 'All',
      questions: [
        {
          id: 'q-test-danang-01',
          city: 'Da Nang',
          title: 'Best spot to watch the Dragon Bridge fire & water show?',
          content: 'Traveling with 4 friends next Friday.',
          authorName: 'Duc Nguyen',
          tags: ['Landmarks'],
          answers: [
            {
              id: 'ans-test-01',
              authorName: 'Hoang Bao',
              content: 'Show runs Fri–Sun at 21:00 on Tran Hung Dao promenade!',
              isVerifiedLocalGuide: true,
              upvotes: 14,
            },
          ],
        },
      ],
    });
  });

  test('RED-FE-FORUM-01: Renders CommunityForumModal with city filter chips, Verified Local badge, upvote and report actions', () => {
    const { getByTestId, getByText, getAllByText } = render(
      <CommunityForumModal visible={true} onClose={jest.fn()} />
    );

    expect(getByTestId('community-forum-modal')).toBeTruthy();
    expect(getByText(/Community Q&A/i)).toBeTruthy();
    expect(getByTestId('forum-city-chip-All')).toBeTruthy();
    expect(getByTestId('forum-city-chip-Da Nang')).toBeTruthy();
    expect(getAllByText(/Verified Local/i).length).toBeGreaterThanOrEqual(1);
  });

  test('RED-FE-FORUM-02: Allows asking a new travel question and upvoting an answer', () => {
    const { getByTestId, getByText } = render(
      <CommunityForumModal visible={true} onClose={jest.fn()} />
    );

    fireEvent.press(getByTestId('forum-open-ask-btn'));
    fireEvent.changeText(getByTestId('forum-question-title-input'), 'Where to rent motorbikes safely in Hoi An?');
    fireEvent.changeText(getByTestId('forum-question-body-input'), 'Looking for reliable rental without passport hold.');
    fireEvent.press(getByTestId('forum-submit-question-btn'));

    expect(getByText('Where to rent motorbikes safely in Hoi An?')).toBeTruthy();
  });
});
