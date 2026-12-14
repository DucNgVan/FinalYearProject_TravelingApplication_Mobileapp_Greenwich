import React, { useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Compass,
  Plane,
  Hotel,
  Map,
  User,
  Bell,
  Sun,
  Moon,
  LogOut,
} from 'lucide-react';
import { useThemeStore } from '../../stores/theme.store';
import { useAuthStore } from '../../stores/auth.store';
import { useNotificationStore, NotificationItem } from '../../stores/notification.store';
import { getInitials, getLevelFrameSpec } from '../../utils/format';
import ServerStatusBanner from '../common/ServerStatusBanner';
import NotificationToastBanner from '../common/NotificationToastBanner';
import NotificationModal from '../common/NotificationModal';

const NAV_ITEMS = [
  { to: '/flights', label: 'Flights', Icon: Plane },
  { to: '/hotels', label: 'Hotels', Icon: Hotel },
  { to: '/explore', label: 'Explore', Icon: Compass, isCenterBrand: true },
  { to: '/plan', label: 'Plan', Icon: Map },
  { to: '/profile', label: 'Profile', Icon: User },
];

interface Props {
  children: React.ReactNode;
  onSelectNotification?: (notif: NotificationItem) => void;
}

export default function AppShell({ children, onSelectNotification }: Props) {
  const { mode, toggleTheme } = useThemeStore();
  const { user, isGuest, logout } = useAuthStore();
  const unreadCount = useNotificationStore((s) => s.unreadCount);
  const [notifOpen, setNotifOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const isDark = mode === 'dark';
  const frame = getLevelFrameSpec(user?.level || 1);

  return (
    <div className="min-h-screen flex bg-[#F5F6F2] dark:bg-[#121316] text-[#0E1B2C] dark:text-white">
      {/* Desktop Left Navigation Rail */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 border-r border-[#E3E6E0] dark:border-[#2A2D35] bg-white dark:bg-[#1C1D21] sticky top-0 h-screen">
        <div className="px-6 py-5 flex items-center gap-3 border-b border-[#EEF0EB] dark:border-[#2A2D35]">
          <div className="w-10 h-10 rounded-2xl bg-[#0E1B2C] dark:bg-white text-white dark:text-[#0E1B2C] flex items-center justify-center font-black text-lg shadow-sm">
            N
          </div>
          <div>
            <div className="text-base font-extrabold tracking-tight">NOMADIX</div>
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Privacy-First Travel Planner
            </div>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1.5" aria-label="Main navigation">
          {NAV_ITEMS.map(({ to, label, Icon }) => {
            const active = location.pathname.startsWith(to);
            return (
              <NavLink
                key={to}
                to={to}
                className={`flex items-center gap-3 px-4 py-3 rounded-2xl text-sm font-bold transition ${
                  active
                    ? 'bg-[#0E1B2C] text-white dark:bg-white dark:text-[#0E1B2C] shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#24262C]'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span>{label}</span>
              </NavLink>
            );
          })}
        </nav>

        {/* Bottom User Card */}
        <div className="p-4 border-t border-[#EEF0EB] dark:border-[#2A2D35]">
          <div className="flex items-center gap-3 px-2">
            <button
              type="button"
              onClick={() => navigate('/profile')}
              className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
            >
              {user?.avatarUrl ? (
                <img
                  src={user.avatarUrl}
                  alt={user.fullName}
                  style={{ borderColor: frame.color }}
                  className="w-9 h-9 rounded-full object-cover border-2"
                />
              ) : (
                <div
                  style={{ borderColor: frame.color }}
                  className="w-9 h-9 rounded-full bg-[#0E1B2C] text-white border-2 flex items-center justify-center text-xs font-extrabold shrink-0"
                >
                  {getInitials(user?.fullName || 'G')}
                </div>
              )}
              <div className="min-w-0">
                <p className="text-xs font-extrabold truncate">{user?.fullName || 'Guest'}</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {isGuest ? 'Guest Mode' : `Lv.${user?.level || 1} · ${frame.label}`}
                </p>
              </div>
            </button>
            <button
              type="button"
              data-testid="web-sidebar-logout-btn"
              onClick={() => {
                logout();
                navigate('/login');
              }}
              aria-label="Log out"
              className="p-2 rounded-xl text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <ServerStatusBanner />

        {/* Top Bar */}
        <header className="sticky top-0 z-30 h-16 px-4 lg:px-8 border-b border-[#E3E6E0] dark:border-[#2A2D35] bg-white/85 dark:bg-[#1C1D21]/85 backdrop-blur-md flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 lg:hidden">
            <div className="w-8 h-8 rounded-xl bg-[#0E1B2C] dark:bg-white text-white dark:text-[#0E1B2C] flex items-center justify-center font-black text-sm">
              N
            </div>
            <span className="font-extrabold text-sm tracking-tight">NOMADIX</span>
          </div>

          <div className="hidden lg:block" />

          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="web-theme-toggle-btn"
              aria-label="Toggle dark mode"
              onClick={toggleTheme}
              className="w-10 h-10 rounded-full border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] flex items-center justify-center hover:opacity-85 transition"
            >
              {isDark ? <Sun className="w-4.5 h-4.5 text-amber-400" /> : <Moon className="w-4.5 h-4.5 text-[#0E1B2C]" />}
            </button>

            <button
              type="button"
              data-testid="web-bell-btn"
              aria-label="Open notifications"
              onClick={() => setNotifOpen(true)}
              className="relative w-10 h-10 rounded-full border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] flex items-center justify-center hover:opacity-85 transition"
            >
              <Bell className="w-4.5 h-4.5 text-[#0E1B2C] dark:text-white" />
              {unreadCount > 0 && (
                <span
                  data-testid="web-bell-unread-badge"
                  className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-extrabold flex items-center justify-center"
                >
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 lg:px-8 py-6 pb-24 lg:pb-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Mobile Web 5-Tab Symmetrical Floating Bottom Dock */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-3 left-3 right-3 z-40 rounded-[26px] border border-[#E3E6E0] dark:border-[#2A2D35] bg-white/95 dark:bg-[#1C1D21]/95 backdrop-blur-md shadow-nav px-2 py-2 flex items-center justify-around"
      >
        {NAV_ITEMS.map(({ to, label, Icon, isCenterBrand }) => {
          const active = location.pathname.startsWith(to);
          return (
            <NavLink
              key={to}
              to={to}
              className={`flex flex-col items-center justify-center flex-1 py-1 gap-1 text-[11px] font-bold ${
                active
                  ? 'text-[#0E1B2C] dark:text-white'
                  : 'text-slate-400 dark:text-slate-500'
              }`}
            >
              {isCenterBrand ? (
                <span
                  className={`w-8 h-8 rounded-xl flex items-center justify-center font-black text-sm ${
                    active
                      ? 'bg-[#0E1B2C] text-white dark:bg-white dark:text-[#0E1B2C]'
                      : 'bg-slate-200 dark:bg-[#2A2D35] text-[#0E1B2C] dark:text-white'
                  }`}
                >
                  N
                </span>
              ) : (
                <Icon className="w-5 h-5" />
              )}
              <span>{label}</span>
            </NavLink>
          );
        })}
      </nav>

      <NotificationToastBanner
        onOpenNotifications={() => setNotifOpen(true)}
        onSelectNotification={onSelectNotification}
      />
      <NotificationModal
        visible={notifOpen}
        onClose={() => setNotifOpen(false)}
        onSelectNotification={onSelectNotification}
      />
    </div>
  );
}
