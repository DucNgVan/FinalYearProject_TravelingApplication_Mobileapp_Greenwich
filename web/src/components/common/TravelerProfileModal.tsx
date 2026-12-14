import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import apiClient from '../../api/client';
import { getInitials, getLevelFrameSpec } from '../../utils/format';
import AchievementsGrid, { BadgeItem } from './AchievementsGrid';

export interface PublicTravelerSeed {
  id?: string | null;
  displayName?: string;
  avatarUrl?: string | null;
  level?: number;
  xp?: number;
  badges?: BadgeItem[];
}

interface Props {
  visible: boolean;
  userId?: string | null;
  initialProfile?: PublicTravelerSeed | null;
  onClose: () => void;
}

export default function TravelerProfileModal({ visible, userId, initialProfile, onClose }: Props) {
  const [profile, setProfile] = useState<{
    displayName: string;
    avatarUrl?: string | null;
    level: number;
    xp: number;
    nextLevelXp: number;
    tripsCount: number;
    checkinsCount: number;
    badgesCount: number;
    earnedBadges: BadgeItem[];
  } | null>(null);

  useEffect(() => {
    if (!visible) return;
    const base = {
      displayName: initialProfile?.displayName || 'Nomadix Traveler',
      avatarUrl: initialProfile?.avatarUrl || null,
      level: Number(initialProfile?.level || 1),
      xp: Number(initialProfile?.xp || 0),
      nextLevelXp: 500,
      tripsCount: 0,
      checkinsCount: 0,
      badgesCount: (initialProfile?.badges || []).length,
      earnedBadges: initialProfile?.badges || [],
    };
    setProfile(base);

    if (userId) {
      apiClient
        .get(`/gamification/users/${encodeURIComponent(userId)}/public-profile`)
        .then((res: unknown) => {
          const data = res as Record<string, unknown>;
          if (data && typeof data === 'object') {
            setProfile({
              displayName: String(data.displayName || base.displayName),
              avatarUrl: (data.avatarUrl as string | null) ?? base.avatarUrl,
              level: Number(data.level || base.level),
              xp: Number(data.xp ?? base.xp),
              nextLevelXp: Number(data.nextLevelXp || 500),
              tripsCount: Number(data.tripsCount || 0),
              checkinsCount: Number(data.checkinsCount || 0),
              badgesCount: Number(data.badgesCount || 0),
              earnedBadges: Array.isArray(data.earnedBadges)
                ? (data.earnedBadges as BadgeItem[])
                : base.earnedBadges,
            });
          }
        })
        .catch(() => {});
    }
  }, [visible, userId, initialProfile]);

  if (!visible || !profile) return null;

  const frame = getLevelFrameSpec(profile.level);
  const progressPct = Math.min(
    100,
    Math.round((profile.xp / Math.max(1, profile.nextLevelXp)) * 100)
  );

  return (
    <div
      data-testid="web-traveler-profile-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[88vh] overflow-y-auto nx-card p-6 space-y-5"
      >
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-4">
            {profile.avatarUrl ? (
              <img
                src={profile.avatarUrl}
                alt={profile.displayName}
                style={{ borderColor: frame.color }}
                className="w-16 h-16 rounded-full object-cover border-[3px]"
              />
            ) : (
              <div
                style={{ borderColor: frame.color }}
                className="w-16 h-16 rounded-full bg-[#0E1B2C] text-white border-[3px] flex items-center justify-center text-xl font-black"
              >
                {getInitials(profile.displayName)}
              </div>
            )}
            <div>
              <h2 className="text-xl font-extrabold">{profile.displayName}</h2>
              <div className="flex items-center gap-2 mt-1">
                <span
                  style={{ color: frame.color, backgroundColor: frame.ringBg }}
                  className="px-2.5 py-0.5 rounded-full text-xs font-extrabold"
                >
                  Lv.{profile.level} · {frame.label}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            data-testid="web-traveler-profile-close"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 dark:bg-[#2A2D35] flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* XP Bar */}
        <div className="rounded-2xl bg-[#F5F6F2] dark:bg-[#121316] p-4 space-y-2">
          <div className="flex justify-between text-xs font-bold">
            <span>Explorer Level {profile.level}</span>
            <span className="font-mono">{profile.xp} XP</span>
          </div>
          <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div
              style={{ width: `${progressPct}%`, backgroundColor: frame.color }}
              className="h-full rounded-full"
            />
          </div>
          <div className="grid grid-cols-3 gap-2 pt-2 text-center">
            <div className="rounded-xl bg-white dark:bg-[#1C1D21] p-2.5">
              <div className="text-base font-extrabold">{profile.tripsCount}</div>
              <div className="text-[11px] text-slate-500">Trips</div>
            </div>
            <div className="rounded-xl bg-white dark:bg-[#1C1D21] p-2.5">
              <div className="text-base font-extrabold">{profile.checkinsCount}</div>
              <div className="text-[11px] text-slate-500">Check-ins</div>
            </div>
            <div className="rounded-xl bg-white dark:bg-[#1C1D21] p-2.5">
              <div className="text-base font-extrabold">{profile.badgesCount}</div>
              <div className="text-[11px] text-slate-500">Badges</div>
            </div>
          </div>
        </div>

        <AchievementsGrid badges={profile.earnedBadges} frameColor={frame.color} />
      </div>
    </div>
  );
}
