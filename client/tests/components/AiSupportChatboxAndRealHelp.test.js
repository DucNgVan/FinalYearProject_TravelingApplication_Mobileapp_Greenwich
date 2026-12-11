import React from 'react';
import { render, fireEvent, waitFor, act } from '@testing-library/react-native';
import HelpSupportModal from '../../src/screens/account/HelpSupportModal';
import { useSupportStore } from '../../src/stores/support.store';
import { useAuthStore } from '../../src/stores/auth.store';
import { useThemeStore } from '../../src/stores/theme.store';
import apiClient from '../../src/api/client';

jest.mock('../../src/api/client', () => ({
  __esModule: true,
  default: {
    get: jest.fn(),
    post: jest.fn(),
    patch: jest.fn(),
  },
}));

describe('TDD RED (TD-121): Zero Sample Support Tickets, Comprehensive 7-Category Docs & AI Support Assistant Chatbox', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useThemeStore.getState().setThemeMode('light');
    useSupportStore.getState().resetSupport();
    useAuthStore.setState({
      user: {
        id: 'user-real-1',
        fullName: 'Nguyen Van Duc',
        email: 'duc@nomadix.vn',
      },
      isAuthenticated: true,
    });
    apiClient.get.mockResolvedValue([]);
  });

  test('RED-TD121-FE-01: HelpSupportModal & useSupportStore contain ZERO sample tickets and display all 7 knowledge categories with instant search', async () => {
    expect(useSupportStore.getState().tickets).toEqual([]);

    const view = render(<HelpSupportModal visible={true} onClose={jest.fn()} />);

    // ZERO legacy fake sample tickets
    expect(view.queryByText(/Flight VN128 Reschedule Request/i)).toBeNull();
    expect(view.queryByText(/Novotel Da Nang Early Check-in/i)).toBeNull();
    expect(view.queryByTestId('support-ticket-item-ticket-1001')).toBeNull();
    expect(view.getByTestId('support-tickets-empty-state')).toBeTruthy();

    // All 7 Help Center knowledge category tabs exist
    expect(view.getByTestId('kb-category-BOOKING')).toBeTruthy();
    expect(view.getByTestId('kb-category-PLANNER')).toBeTruthy();
    expect(view.getByTestId('kb-category-SQUAD')).toBeTruthy();
    expect(view.getByTestId('kb-category-EXPENSES')).toBeTruthy();
    expect(view.getByTestId('kb-category-PRIVACY_EXPLORE')).toBeTruthy();
    expect(view.getByTestId('kb-category-GAMIFICATION')).toBeTruthy();
    expect(view.getByTestId('kb-category-ACCOUNT')).toBeTruthy();

    // Searching filters comprehensive docs immediately
    fireEvent.changeText(view.getByTestId('input-help-search'), 'VIEWER');
    expect(view.getByText(/OWNER, EDITOR & VIEWER/i)).toBeTruthy();

    view.unmount();
  });

  test('RED-TD121-FE-02: AI Support Chatbox deflects documented questions with guides & Solved button, and escalates seamlessly to a real Live Agent ticket only when needed', async () => {
    apiClient.post.mockImplementation((url) => {
      if (url === '/support/ai-chat') {
        return Promise.resolve({
          reply: 'To invite friends and set VIEWER permissions, open Plan -> Manage -> Invite Companion.',
          resolvedByDocs: true,
          needsHumanAgent: false,
          suggestedCategory: 'SQUAD',
          suggestedArticles: [
            {
              id: 'kb-squad-roles',
              title: 'Squad Roles: OWNER, EDITOR & VIEWER Permissions',
              category: 'SQUAD',
              summary: 'Understand who can edit stops, packing lists, and expenses.',
            },
          ],
          quickReplies: ['How do I join with an invite code?'],
        });
      }
      if (url === '/support/triage/deflected') {
        return Promise.resolve({ deflectedCount: 1 });
      }
      if (url === '/support/tickets') {
        return Promise.resolve({
          id: 'ticket-escalated-99',
          ticketNumber: 'TICK-9901',
          subject: 'Escalated from AI Support: Squad permission issue',
          category: 'SQUAD',
          status: 'OPEN',
          messages: [
            {
              id: 'm-esc-1',
              senderRole: 'USER',
              senderName: 'Nguyen Van Duc',
              message: 'AI Summary: Need help with squad access.',
              createdAt: 'Just now',
            },
          ],
        });
      }
      return Promise.resolve({});
    });

    const view = render(<HelpSupportModal visible={true} onClose={jest.fn()} />);

    // Tap prominent AI Support Assistant trigger
    fireEvent.press(view.getByTestId('btn-open-ai-support-chat'));
    expect(view.getByTestId('ai-support-chat-modal')).toBeTruthy();

    // Send a documented question -> AI answers with suggested article & Solved button
    fireEvent.changeText(view.getByTestId('ai-support-input'), 'How does VIEWER permission work?');
    await act(async () => {
      fireEvent.press(view.getByTestId('ai-support-send-btn'));
    });

    await waitFor(() => {
      expect(apiClient.post).toHaveBeenCalledWith(
        '/support/ai-chat',
        expect.objectContaining({
          message: 'How does VIEWER permission work?',
        })
      );
      expect(view.getByTestId('ai-suggested-article-kb-squad-roles')).toBeTruthy();
      expect(view.getByTestId('ai-btn-solved')).toBeTruthy();
    });

    // No live ticket was spammed yet!
    expect(useSupportStore.getState().tickets.length).toBe(0);

    // User clicks "Still need a Live Agent" -> creates ONE real ticket with AI summary & opens LiveSupportChatModal
    await act(async () => {
      fireEvent.press(view.getByTestId('ai-btn-escalate-human'));
    });

    await waitFor(() => {
      expect(apiClient.post).toHaveBeenCalledWith(
        '/support/tickets',
        expect.objectContaining({
          subject: expect.any(String),
        })
      );
      expect(view.getByTestId('live-support-chat-modal')).toBeTruthy();
    });

    view.unmount();
  });
});
