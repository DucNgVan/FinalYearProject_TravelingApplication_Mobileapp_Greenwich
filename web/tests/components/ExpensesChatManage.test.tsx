import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import ExpensesTab from '../../src/components/plan/ExpensesTab';
import SquadChatTab from '../../src/components/plan/SquadChatTab';
import ManageTab from '../../src/components/plan/ManageTab';
import { useExpenseStore } from '../../src/stores/expense.store';
import { useItineraryStore } from '../../src/stores/itinerary.store';
import { useAuthStore } from '../../src/stores/auth.store';

describe('Phase W4 RED: Group Expenses (3-Mode Split + Export), Rich Squad Chat (Avatars + Photo + GPS) & Manage Tab (DB Packing + Zero Email Dropdown + VIEWER RBAC)', () => {
  const sampleTrip = {
    id: 'trip-w4-1',
    title: 'Da Nang Squad Trip',
    destinationCity: 'Da Nang',
    ownerId: 'u-owner-1',
    inviteCode: 'nx-dn-999',
    collaborators: [
      {
        userId: 'u-owner-1',
        fullName: 'Duc Nguyen',
        role: 'OWNER' as const,
        status: 'ACCEPTED' as const,
      },
      {
        userId: 'u-mate-2',
        fullName: 'Linh Tran',
        role: 'EDITOR' as const,
        status: 'ACCEPTED' as const,
        avatarUrl: 'https://pub-f221d1e71c7047498ed6f79267e39802.r2.dev/social/linh.jpg',
      },
    ],
    packingList: [
      { id: 'pk-1', name: 'GoPro Camera', category: 'Tech', packed: false },
    ],
    days: [],
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({
      user: { id: 'u-owner-1', fullName: 'Duc Nguyen', email: 'duc@nomadix.app' },
      isAuthenticated: true,
      accessToken: 'tok-w4',
    });
    useItineraryStore.setState({
      selectedTrip: sampleTrip,
      trips: [sampleTrip],
      inviteCollaborator: vi.fn().mockResolvedValue({ ok: true }),
      updateCollaboratorRole: vi.fn().mockResolvedValue(true),
      removeCollaborator: vi.fn().mockResolvedValue(true),
      addPackingItem: vi.fn().mockResolvedValue(true),
      togglePackingItem: vi.fn().mockResolvedValue(true),
      deletePackingItem: vi.fn().mockResolvedValue(true),
    });
    useExpenseStore.setState({
      expensesByTrip: {
        'trip-w4-1': [
          {
            id: 'exp-1',
            tripId: 'trip-w4-1',
            title: 'Seafood Dinner My Khe',
            amount: 1200000,
            currency: 'VND',
            category: 'FOOD',
            paidByUserId: 'u-owner-1',
            paidByName: 'Duc Nguyen',
            splitType: 'EQUAL',
            createdAt: '2026-12-12T12:00:00Z',
          },
        ],
      },
      balancesByTrip: {
        'trip-w4-1': {
          totalSpend: 1200000,
          netBalances: [
            { userId: 'u-owner-1', name: 'Duc Nguyen', netBalance: 600000 },
            { userId: 'u-mate-2', name: 'Linh Tran', netBalance: -600000 },
          ],
          settlements: [
            {
              fromUserId: 'u-mate-2',
              fromName: 'Linh Tran',
              toUserId: 'u-owner-1',
              toName: 'Duc Nguyen',
              amount: 600000,
            },
          ],
        },
      },
      messagesByTrip: {
        'trip-w4-1': [
          {
            id: 'msg-1',
            tripId: 'trip-w4-1',
            senderId: 'u-mate-2',
            senderName: 'Linh Tran',
            senderAvatarUrl: 'https://pub-f221d1e71c7047498ed6f79267e39802.r2.dev/social/linh.jpg',
            type: 'TEXT',
            content: 'Meet at Dragon Bridge at 7pm!',
            createdAt: '2026-12-13T08:00:00Z',
          },
          {
            id: 'msg-2',
            tripId: 'trip-w4-1',
            senderId: 'u-mate-2',
            senderName: 'Linh Tran',
            type: 'LOCATION',
            content: 'My Khe Beach Entrance',
            attachment: { lat: 16.0592, lng: 108.2465, placeName: 'My Khe Beach' },
            createdAt: '2026-12-13T08:05:00Z',
          },
        ],
      },
      isLoading: false,
      fetchTripExpenses: vi.fn().mockResolvedValue([]),
      addTripExpense: vi.fn().mockResolvedValue(true),
      recordSettlement: vi.fn().mockResolvedValue(true),
      exportTripExpenses: vi.fn().mockResolvedValue(true),
      fetchTripChat: vi.fn().mockResolvedValue([]),
      sendTripMessage: vi.fn().mockResolvedValue(true),
    });
  });

  it('RED-WEB-W4-01: ExpensesTab supports 3-Mode Split (Equal | By Amount | By Items), Greedy settlements & CSV/HTML Export', async () => {
    const exportMock = vi.fn().mockResolvedValue(true);
    useExpenseStore.setState({ exportTripExpenses: exportMock });

    render(
      <MemoryRouter>
        <ExpensesTab trip={sampleTrip} isViewerReadOnly={false} />
      </MemoryRouter>
    );

    expect(screen.getByText('Seafood Dinner My Khe')).toBeInTheDocument();
    expect(screen.getByText(/Linh Tran/)).toBeInTheDocument();
    expect(screen.getByText(/600,000/)).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('web-export-csv-btn'));
    fireEvent.click(screen.getByTestId('web-export-html-btn'));
    expect(exportMock).toHaveBeenCalledWith('trip-w4-1', 'csv');
    expect(exportMock).toHaveBeenCalledWith('trip-w4-1', 'html');

    fireEvent.click(screen.getByTestId('web-add-expense-btn'));
    expect(screen.getByTestId('web-split-mode-equal')).toBeInTheDocument();
    expect(screen.getByTestId('web-split-mode-exact')).toBeInTheDocument();
    expect(screen.getByTestId('web-split-mode-itemized')).toBeInTheDocument();
  });

  it('RED-WEB-W4-02: SquadChatTab displays sender avatars beside incoming bubbles, GPS Pin card, Photo button & GPS button', async () => {
    const sendMock = vi.fn().mockResolvedValue(true);
    useExpenseStore.setState({ sendTripMessage: sendMock });

    render(
      <MemoryRouter>
        <SquadChatTab trip={sampleTrip} />
      </MemoryRouter>
    );

    expect(screen.getByTestId('web-chat-avatar-msg-1')).toBeInTheDocument();
    expect(screen.getByText('Meet at Dragon Bridge at 7pm!')).toBeInTheDocument();
    expect(screen.getByTestId('web-chat-location-msg-2')).toBeInTheDocument();
    expect(screen.getByTestId('web-chat-photo-btn')).toBeInTheDocument();
    expect(screen.getByTestId('web-chat-gps-btn')).toBeInTheDocument();

    const input = screen.getByTestId('web-chat-text-input');
    fireEvent.change(input, { target: { value: 'On my way!' } });
    fireEvent.submit(input.closest('form')!);

    await waitFor(() => {
      expect(sendMock).toHaveBeenCalledWith('trip-w4-1', expect.objectContaining({
        type: 'TEXT',
        content: 'On my way!',
      }));
    });
  });

  it('RED-WEB-W4-03: ManageTab displays real Invite Code, DB Packing Checklist, Exact-Email Invite with ZERO email dropdown', async () => {
    const inviteMock = vi.fn().mockResolvedValue({ ok: true });
    useItineraryStore.setState({ inviteCollaborator: inviteMock });

    render(
      <MemoryRouter>
        <ManageTab trip={sampleTrip} isViewerReadOnly={false} />
      </MemoryRouter>
    );

    expect(screen.getByText('nx-dn-999')).toBeInTheDocument();
    expect(screen.getByText('GoPro Camera')).toBeInTheDocument();

    const emailInput = screen.getByTestId('web-invite-email-input');
    fireEvent.change(emailInput, { target: { value: 'friend@nomadix.app' } });
    expect(screen.queryByTestId('web-email-dropdown')).toBeNull();

    fireEvent.submit(emailInput.closest('form')!);
    await waitFor(() => {
      expect(inviteMock).toHaveBeenCalledWith('trip-w4-1', 'friend@nomadix.app', 'EDITOR');
    });
  });

  it('RED-WEB-W4-04: Strict VIEWER RBAC hides Expense/Invite/Packing mutation controls while keeping Squad Chat active', () => {
    render(
      <MemoryRouter>
        <>
          <ExpensesTab trip={sampleTrip} isViewerReadOnly={true} />
          <ManageTab trip={sampleTrip} isViewerReadOnly={true} />
          <SquadChatTab trip={sampleTrip} />
        </>
      </MemoryRouter>
    );

    expect(screen.queryByTestId('web-add-expense-btn')).toBeNull();
    expect(screen.queryByTestId('web-invite-email-input')).toBeNull();
    expect(screen.queryByTestId('web-add-packing-input')).toBeNull();
    expect(screen.getByTestId('web-chat-text-input')).toBeInTheDocument();
  });
});
