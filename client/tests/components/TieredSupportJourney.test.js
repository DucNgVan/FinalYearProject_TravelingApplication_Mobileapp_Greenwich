import React from 'react';
import { render, fireEvent, waitFor, act } from '@testing-library/react-native';
import HelpSupportModal from '../../src/screens/account/HelpSupportModal';
import { useSupportStore } from '../../src/stores/support.store';
import apiClient from '../../src/api/client';

jest.mock('../../src/api/client', () => ({
  __esModule: true,
  default: {
    get: jest.fn().mockResolvedValue([]),
    post: jest.fn(),
    patch: jest.fn(),
  },
}));

describe('Frontend Test: Tiered Support Journey (FAQ Self-Service -> AI Support Triage -> Live Chat Escalation)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useSupportStore.getState().resetSupport();
  });

  it('RED-SUP-TIER-01: renders comprehensive FAQ knowledge base first and provides escalation button', () => {
    const { getByTestId, getByText } = render(
      <HelpSupportModal visible={true} onClose={jest.fn()} />
    );

    // FAQ section is visible
    expect(getByTestId('faq-toggle-faq-1')).toBeTruthy();
    expect(getByText(/How do I change or refund my flight ticket/i)).toBeTruthy();

    // Escalation trigger exists after FAQs
    const escalateBtn = getByTestId('btn-escalate-live-chat');
    expect(escalateBtn).toBeTruthy();
  });

  it('RED-SUP-TIER-02: tapping escalation trigger routes through AI Support Triage first, then creates real ticket & opens LiveSupportChatModal', async () => {
    apiClient.post.mockImplementation((url) => {
      if (url === '/support/ai-chat') {
        return Promise.resolve({
          reply: 'This looks urgent. Connect to a Live Agent below.',
          resolvedByDocs: false,
          needsHumanAgent: true,
          suggestedArticles: [],
          quickReplies: [],
        });
      }
      if (url === '/support/tickets') {
        return Promise.resolve({
          id: 'ticket-real-live-1',
          ticketNumber: 'TICK-1001',
          subject: 'Live Support: I need manual agent verification',
          status: 'OPEN',
          messages: [],
        });
      }
      return Promise.resolve({});
    });

    const { getByTestId, getByPlaceholderText } = render(
      <HelpSupportModal visible={true} onClose={jest.fn()} />
    );

    // Trigger escalation -> opens Tier-1 AI Support Chatbox first (prevents spam)
    fireEvent.press(getByTestId('btn-escalate-live-chat'));
    expect(getByTestId('ai-support-chat-modal')).toBeTruthy();

    // Ask AI an urgent issue -> AI approves Live Agent handoff
    fireEvent.changeText(getByTestId('ai-support-input'), 'I need manual agent verification for my booking');
    await act(async () => {
      fireEvent.press(getByTestId('ai-support-send-btn'));
    });

    await act(async () => {
      fireEvent.press(getByTestId('ai-btn-escalate-human'));
    });

    // Live human chat modal opens on the real created ticket
    expect(getByTestId('live-support-chat-modal')).toBeTruthy();
    expect(getByTestId('btn-send-live-chat')).toBeTruthy();

    const chatInput = getByPlaceholderText(/Type your message|Nhập tin nhắn/i);
    fireEvent.changeText(chatInput, 'Here is my passport copy reference');
    fireEvent.press(getByTestId('btn-send-live-chat'));

    await waitFor(() => {
      const messages = useSupportStore.getState().messagesByTicket['ticket-real-live-1'] || [];
      expect(
        messages.some((m) => m.message === 'Here is my passport copy reference')
      ).toBe(true);
    });
  });
});
