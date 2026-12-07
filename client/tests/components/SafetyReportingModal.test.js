import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import ReportSafetyModal from '../../src/components/social/ReportSafetyModal';
import ChatScreen from '../../src/screens/chat/ChatScreen';
import { useAuthStore } from '../../src/stores/auth.store';
import { useThemeStore } from '../../src/stores/theme.store';
import { useSocialStore } from '../../src/stores/social.store';

describe('TD-93: Trust & Safety ReportSafetyModal across Content, Users & Conversations', () => {
  beforeEach(() => {
    useThemeStore.getState().setThemeMode('light');
    useAuthStore.setState({
      user: { id: 'u1', fullName: 'Duc Nguyen', email: 'abc@gmail.com' },
      isAuthenticated: true,
      isGuest: false,
    });
    useSocialStore.setState({
      posts: [],
      conversations: [
        {
          id: 'conv-unsafe-01',
          title: 'Bad Actor',
          isGroup: false,
          participants: ['u1', 'u-bad-99'],
          readBy: ['u1'],
          lastMessageAt: new Date().toISOString(),
          messages: [
            {
              id: 'm-threat-1',
              senderId: 'u-bad-99',
              senderName: 'Bad Actor',
              type: 'TEXT',
              content: 'Aggressive threatening message',
              readBy: ['u-bad-99'],
              createdAt: new Date().toISOString(),
            },
          ],
        },
      ],
      directoryUsers: [
        { id: 'u-bad-99', fullName: 'Bad Actor', email: 'bad@nomadix.app', friendshipStatus: 'ACCEPTED' },
      ],
      incomingRequests: [],
      outgoingRequests: [],
      activeConversationId: null,
      blockedUserIds: [],
      reportedPostIds: [],
      submittedReports: [],
    });
  });

  test('RED-SAFE-UI-01: ReportSafetyModal submits reason + details + optional block callback cleanly', () => {
    const onSubmit = jest.fn();
    const { getByTestId } = render(
      <ReportSafetyModal
        visible={true}
        targetType="POST"
        targetLabel="Unsafe Content"
        canBlockUser={true}
        onClose={jest.fn()}
        onSubmit={onSubmit}
      />
    );

    expect(getByTestId('report-safety-modal')).toBeTruthy();
    fireEvent.press(getByTestId('report-reason-THREATS'));
    fireEvent.changeText(getByTestId('report-details-input'), 'Threatening language');
    fireEvent.press(getByTestId('report-submit-btn'));

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        reason: 'THREATS',
        details: 'Threatening language',
      })
    );
  });

  test('RED-SAFE-UI-02: ChatScreen thread header exposes Safety button to report CONVERSATION with optional Also Block User toggle', () => {
    const { getByTestId } = render(<ChatScreen />);

    fireEvent.press(getByTestId('dm-conv-row-conv-unsafe-01'));
    expect(getByTestId('dm-thread-view')).toBeTruthy();

    fireEvent.press(getByTestId('dm-thread-safety-btn'));
    expect(getByTestId('report-safety-modal')).toBeTruthy();

    fireEvent.press(getByTestId('report-reason-HARASSMENT'));
    fireEvent.press(getByTestId('report-also-block-toggle'));
    fireEvent.press(getByTestId('report-submit-btn'));

    const state = useSocialStore.getState();
    expect(
      state.submittedReports.some(
        (r) => r.targetType === 'CONVERSATION' && r.targetId === 'conv-unsafe-01' && r.reason === 'HARASSMENT'
      )
    ).toBe(true);
    expect(state.blockedUserIds).toContain('u-bad-99');
  });
});
