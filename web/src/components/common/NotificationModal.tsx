import React, { useEffect } from 'react';
import {
  X,
  Bell,
  Plane,
  Hotel,
  Users,
  MessageCircle,
  MessageSquare,
  ShieldCheck,
  Wallet,
  Check,
} from 'lucide-react';
import { useNotificationStore, NotificationItem } from '../../stores/notification.store';
import { getInitials, colorForUser } from '../../utils/format';

function getIcon(type: string) {
  switch (String(type || 'INFO').toUpperCase()) {
    case 'CHAT':
      return { Icon: MessageCircle, color: 'text-sky-600', bg: 'bg-sky-500/15' };
    case 'FLIGHT':
      return { Icon: Plane, color: 'text-blue-600', bg: 'bg-blue-500/15' };
    case 'HOTEL':
      return { Icon: Hotel, color: 'text-violet-600', bg: 'bg-violet-500/15' };
    case 'TRIP':
      return { Icon: Users, color: 'text-emerald-600', bg: 'bg-emerald-500/15' };
    case 'SUPPORT':
      return { Icon: MessageSquare, color: 'text-amber-600', bg: 'bg-amber-500/15' };
    case 'REPORT':
      return { Icon: ShieldCheck, color: 'text-red-600', bg: 'bg-red-500/15' };
    case 'EXPENSE':
      return { Icon: Wallet, color: 'text-teal-600', bg: 'bg-teal-500/15' };
    case 'SETTLEMENT':
      return { Icon: Check, color: 'text-green-600', bg: 'bg-green-500/15' };
    default:
      return { Icon: Bell, color: 'text-slate-600 dark:text-slate-300', bg: 'bg-slate-500/15' };
  }
}

interface Props {
  visible: boolean;
  onClose: () => void;
  onSelectNotification?: (notif: NotificationItem) => void;
}

export default function NotificationModal({ visible, onClose, onSelectNotification }: Props) {
  const { notifications, unreadCount, markAsRead, markAllAsRead, fetchNotifications } =
    useNotificationStore();

  useEffect(() => {
    if (visible) {
      fetchNotifications();
    }
  }, [visible, fetchNotifications]);

  if (!visible) return null;

  return (
    <div
      data-testid="web-notification-modal"
      className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md h-full bg-white dark:bg-[#1C1D21] border-l border-slate-200 dark:border-[#2A2D35] flex flex-col shadow-2xl"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-[#2A2D35]">
          <div className="flex items-center gap-2.5">
            <h2 className="text-lg font-extrabold text-[#0E1B2C] dark:text-white">Notifications</h2>
            {unreadCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-red-500 text-white text-[11px] font-bold">
                {unreadCount}
              </span>
            )}
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={markAllAsRead}
              className="text-xs font-bold text-sky-600 dark:text-sky-400 hover:underline"
            >
              Mark all read
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close notifications"
              className="w-8 h-8 rounded-full bg-slate-100 dark:bg-[#2A2D35] flex items-center justify-center text-slate-500 dark:text-slate-300"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-[#2A2D35]">
          {notifications.length === 0 ? (
            <div className="py-20 text-center px-6">
              <Bell className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-600 mb-3" />
              <p className="text-sm font-bold text-slate-500 dark:text-slate-400">
                No notifications yet
              </p>
              <p className="text-xs text-slate-400 mt-1">
                Flight alerts, hotel stays, squad messages, and support replies appear here in real time.
              </p>
            </div>
          ) : (
            notifications.map((item) => {
              const isChat = String(item.type || '').toUpperCase() === 'CHAT';
              const senderAvatarUrl =
                (item.metadata?.senderAvatarUrl as string | undefined) || null;
              const senderName =
                (item.metadata?.senderName as string | undefined) || item.title;
              const { Icon, color, bg } = getIcon(item.type);

              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`web-notif-item-${item.id}`}
                  onClick={() => {
                    markAsRead(item.id);
                    onClose();
                    onSelectNotification?.(item);
                  }}
                  className={`w-full text-left flex items-start gap-3 px-5 py-3.5 transition hover:bg-slate-50 dark:hover:bg-[#24262C] ${
                    item.read ? '' : 'bg-sky-50/60 dark:bg-sky-950/20'
                  }`}
                >
                  {isChat ? (
                    senderAvatarUrl ? (
                      <img
                        src={senderAvatarUrl}
                        alt={senderName}
                        className="w-10 h-10 rounded-full object-cover shrink-0 bg-slate-200"
                      />
                    ) : (
                      <div
                        style={{ backgroundColor: colorForUser(senderName) }}
                        className="w-10 h-10 rounded-full shrink-0 flex items-center justify-center text-white text-xs font-extrabold"
                      >
                        {getInitials(senderName)}
                      </div>
                    )
                  ) : (
                    <div className={`w-10 h-10 rounded-2xl shrink-0 flex items-center justify-center ${bg}`}>
                      <Icon className={`w-4.5 h-4.5 ${color}`} />
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[13.5px] font-bold text-[#0E1B2C] dark:text-white truncate">
                        {item.title}
                      </p>
                      <span className="text-[11px] text-slate-400 shrink-0">{item.timestamp}</span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 mt-0.5">
                      {item.message}
                    </p>
                  </div>
                  {!item.read && <span className="w-2 h-2 rounded-full bg-sky-500 mt-2 shrink-0" />}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
