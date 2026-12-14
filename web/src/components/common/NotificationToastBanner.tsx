import React, { useEffect } from 'react';
import {
  Bell,
  Plane,
  Hotel,
  Users,
  MessageCircle,
  MessageSquare,
  ShieldCheck,
  Wallet,
  Check,
  X,
} from 'lucide-react';
import { useNotificationStore, NotificationItem } from '../../stores/notification.store';
import { getInitials, colorForUser } from '../../utils/format';

const POPUP_DURATION_MS = 10000;

function getMeta(type: string) {
  switch (String(type || 'INFO').toUpperCase()) {
    case 'CHAT':
      return { label: 'MESSAGES', Icon: MessageCircle, color: 'text-sky-600', bg: 'bg-sky-500/15' };
    case 'FLIGHT':
      return { label: 'FLIGHT ALERT', Icon: Plane, color: 'text-blue-600', bg: 'bg-blue-500/15' };
    case 'HOTEL':
      return { label: 'HOTEL STAY', Icon: Hotel, color: 'text-violet-600', bg: 'bg-violet-500/15' };
    case 'TRIP':
      return { label: 'SQUAD PLAN', Icon: Users, color: 'text-emerald-600', bg: 'bg-emerald-500/15' };
    case 'SUPPORT':
      return { label: 'SUPPORT REPLY', Icon: MessageSquare, color: 'text-amber-600', bg: 'bg-amber-500/15' };
    case 'REPORT':
      return { label: 'TRUST & SAFETY', Icon: ShieldCheck, color: 'text-red-600', bg: 'bg-red-500/15' };
    case 'EXPENSE':
      return { label: 'EXPENSES', Icon: Wallet, color: 'text-teal-600', bg: 'bg-teal-500/15' };
    case 'SETTLEMENT':
      return { label: 'SETTLEMENT', Icon: Check, color: 'text-green-600', bg: 'bg-green-500/15' };
    default:
      return { label: 'NOMADIX', Icon: Bell, color: 'text-slate-700 dark:text-slate-200', bg: 'bg-slate-500/15' };
  }
}

interface Props {
  onSelectNotification?: (notif: NotificationItem) => void;
  onOpenNotifications?: () => void;
}

export default function NotificationToastBanner({
  onSelectNotification,
  onOpenNotifications,
}: Props) {
  const activeBanner = useNotificationStore((s) => s.activeBanner);
  const dismissBanner = useNotificationStore((s) => s.dismissBanner);
  const markAsRead = useNotificationStore((s) => s.markAsRead);

  useEffect(() => {
    if (!activeBanner) return undefined;
    const timer = setTimeout(() => {
      dismissBanner();
    }, POPUP_DURATION_MS);
    return () => clearTimeout(timer);
  }, [activeBanner?.id, dismissBanner]);

  if (!activeBanner) return null;

  const meta = getMeta(activeBanner.type);
  const IconComp = meta.Icon;
  const isChat = String(activeBanner.type || '').toUpperCase() === 'CHAT';
  const senderAvatarUrl =
    (activeBanner.metadata?.senderAvatarUrl as string | undefined) || null;
  const senderName =
    (activeBanner.metadata?.senderName as string | undefined) ||
    String(activeBanner.title || 'U').split('·')[0].trim();

  return (
    <div
      data-testid="web-notification-banner-wrap"
      className="fixed top-4 left-1/2 -translate-x-1/2 md:left-auto md:translate-x-0 md:right-5 z-50 w-[calc(100%-24px)] max-w-[400px]"
    >
      <div
        role="button"
        tabIndex={0}
        data-testid="web-notification-banner"
        onClick={() => {
          const picked = activeBanner;
          if (picked.id) markAsRead(picked.id);
          dismissBanner();
          if (onSelectNotification) onSelectNotification(picked);
          else if (onOpenNotifications) onOpenNotifications();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            const picked = activeBanner;
            if (picked.id) markAsRead(picked.id);
            dismissBanner();
            if (onSelectNotification) onSelectNotification(picked);
          }
        }}
        className="flex items-center gap-3 rounded-[22px] border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-[#1C1D21]/95 backdrop-blur-md px-4 py-3 shadow-popup cursor-pointer hover:scale-[1.01] transition"
      >
        {isChat ? (
          <div className="relative shrink-0 w-11 h-11">
            {senderAvatarUrl ? (
              <img
                data-testid="web-notif-sender-avatar"
                src={senderAvatarUrl}
                alt={senderName}
                className="w-11 h-11 rounded-full object-cover bg-slate-200"
              />
            ) : (
              <div
                data-testid="web-notif-sender-avatar"
                style={{ backgroundColor: colorForUser(senderName) }}
                className="w-11 h-11 rounded-full flex items-center justify-center text-white text-sm font-extrabold"
              >
                {getInitials(senderName)}
              </div>
            )}
            <span className="absolute -bottom-0.5 -right-0.5 w-4.5 h-4.5 p-0.5 rounded-full bg-sky-500 text-white border-2 border-white dark:border-[#1C1D21] flex items-center justify-center">
              <MessageCircle className="w-2.5 h-2.5" />
            </span>
          </div>
        ) : (
          <div className={`w-10 h-10 rounded-2xl shrink-0 flex items-center justify-center ${meta.bg}`}>
            <IconComp className={`w-5 h-5 ${meta.color}`} />
          </div>
        )}

        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2 mb-0.5">
            <span className={`text-[10px] font-extrabold tracking-wider ${meta.color}`}>
              {meta.label}
            </span>
            <span className="text-[10px] font-semibold text-slate-400">now</span>
          </div>
          <p className="text-[13.5px] font-extrabold text-[#0E1B2C] dark:text-white truncate">
            {activeBanner.title}
          </p>
          <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
            {activeBanner.message}
          </p>
        </div>

        <button
          type="button"
          data-testid="web-notification-banner-close"
          aria-label="Dismiss notification"
          onClick={(e) => {
            e.stopPropagation();
            dismissBanner();
          }}
          className="w-7 h-7 rounded-full bg-slate-100 dark:bg-[#2A2D35] flex items-center justify-center text-slate-500 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
