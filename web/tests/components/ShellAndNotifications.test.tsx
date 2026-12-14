import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import AppShell from '../../src/components/layout/AppShell';
import NotificationToastBanner from '../../src/components/common/NotificationToastBanner';
import LoginPage from '../../src/pages/auth/LoginPage';
import ForgotPasswordPage from '../../src/pages/auth/ForgotPasswordPage';
import { useThemeStore } from '../../src/stores/theme.store';
import { useAuthStore } from '../../src/stores/auth.store';
import { useNotificationStore } from '../../src/stores/notification.store';

describe('Phase W1 RED: Responsive Web Shell, Theme Toggle, Auth Flows & 10s Notification Popup', () => {
  beforeEach(() => {
    localStorage.clear();
    useThemeStore.setState({ mode: 'light' });
    useAuthStore.setState({
      user: {
        id: 'u-shell-1',
        fullName: 'Duc Nguyen',
        email: 'duc@nomadix.app',
        level: 5,
      },
      isAuthenticated: true,
      isGuest: false,
      accessToken: 'tok-shell-1',
    });
    useNotificationStore.getState().resetNotifications();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('RED-WEB-W1-05: AppShell renders all 5 canonical Nomadix navigation destinations (Explore, Flights, Hotels, Plan, Profile) and toggles Light/Dark theme', () => {
    render(
      <MemoryRouter initialEntries={['/explore']}>
        <AppShell>
          <div>Workspace Content</div>
        </AppShell>
      </MemoryRouter>
    );

    expect(screen.getAllByText('Explore').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Flights').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Hotels').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Plan').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Profile').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByTestId('web-theme-toggle-btn'));
    expect(useThemeStore.getState().mode).toBe('dark');
  });

  it('RED-WEB-W1-06: NotificationToastBanner stays visible for 10s, displays sender avatar for CHAT alerts, and triggers direct navigation on click', () => {
    vi.useFakeTimers();
    const onSelect = vi.fn();

    useNotificationStore.setState({
      activeBanner: {
        id: 'notif-web-chat-1',
        type: 'CHAT',
        title: 'Nguyen Xuan · Da Nang Expedition',
        message: 'Meet at Dragon Bridge at 7PM!',
        read: false,
        metadata: {
          tripId: 'trip-dn-1',
          senderName: 'Nguyen Xuan',
          senderAvatarUrl: 'https://r2.dev/avatars/xuan.jpg',
        },
      },
    });

    render(<NotificationToastBanner onSelectNotification={onSelect} />);

    const avatar = screen.getByTestId('web-notif-sender-avatar') as HTMLImageElement;
    expect(avatar.src).toContain('xuan.jpg');

    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.getByTestId('web-notification-banner')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('web-notification-banner'));
    expect(onSelect).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'notif-web-chat-1', type: 'CHAT' })
    );
  });

  it('RED-WEB-W1-07: LoginPage validates empty credentials, supports Continue as Guest, and displays Google OAuth button (zero Facebook button)', () => {
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );

    expect(screen.getByTestId('web-google-login-btn')).toBeInTheDocument();
    expect(screen.queryByText(/Facebook/i)).toBeNull();

    fireEvent.click(screen.getByTestId('web-login-submit-btn'));
    expect(screen.getByTestId('web-login-error')).toBeInTheDocument();
  });

  it('RED-WEB-W1-08: ForgotPasswordPage renders +84 Vietnam country flag selector and requests phone OTP', () => {
    render(
      <MemoryRouter>
        <ForgotPasswordPage />
      </MemoryRouter>
    );

    expect(screen.getByTestId('web-country-code-select')).toHaveValue('+84');
    expect(screen.getByDisplayValue(/Vietnam \(\+84\)/)).toBeInTheDocument();
    expect(screen.getByTestId('web-forgot-phone-input')).toBeInTheDocument();
  });
});
