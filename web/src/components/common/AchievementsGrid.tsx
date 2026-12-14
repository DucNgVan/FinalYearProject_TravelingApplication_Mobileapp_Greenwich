import React from 'react';
import { Award, MapPin, Trophy, Crown, Compass, ShieldCheck } from 'lucide-react';

export interface BadgeItem {
  id?: string;
  badgeId?: string;
  name: string;
  type?: string;
  city?: string | null;
  minLevel?: number | null;
}

interface Props {
  badges?: BadgeItem[];
  frameColor?: string;
}

export default function AchievementsGrid({ badges = [], frameColor = '#10B981' }: Props) {
  const list = Array.isArray(badges) ? badges : [];

  return (
    <div
      data-testid="web-achievements-grid"
      className="nx-card p-5 space-y-4"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-white/10 flex items-center justify-center">
            <Award className="w-5 h-5" style={{ color: frameColor }} />
          </div>
          <div>
            <h3 className="text-base font-extrabold text-[#0E1B2C] dark:text-white">
              Achievements
            </h3>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Verified explorer milestones
            </p>
          </div>
        </div>
        <span className="px-3 py-1 rounded-full text-xs font-extrabold border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#242730]">
          {list.length} earned
        </span>
      </div>

      {list.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#14161B] py-8 px-5 text-center">
          <Trophy className="w-8 h-8 mx-auto text-slate-400 mb-2" />
          <p className="text-sm font-extrabold">No achievements unlocked yet</p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
            Finish journeys with real photos or share public plans (+150 XP) to unlock verified achievements.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {list.map((b, idx) => {
            const type = String(b.type || '').toUpperCase();
            const isCity = type === 'CITY';
            const isLevel = type === 'LEVEL' || Number(b.minLevel) > 0;
            const isCrown = Number(b.minLevel) >= 5;
            const IconComp = isCity ? MapPin : isLevel ? (isCrown ? Crown : Trophy) : Compass;

            const palette = isCity
              ? 'border-sky-200 dark:border-sky-800/60 bg-sky-50/60 dark:bg-sky-950/20 text-sky-700 dark:text-sky-300'
              : isLevel
              ? 'border-amber-200 dark:border-amber-800/60 bg-amber-50/60 dark:bg-amber-950/20 text-amber-700 dark:text-amber-300'
              : 'border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/60 dark:bg-emerald-950/20 text-emerald-700 dark:text-emerald-300';

            return (
              <div
                key={b.id || b.badgeId || idx}
                className={`rounded-2xl border p-4 flex flex-col justify-between min-h-[152px] ${palette}`}
              >
                <div className="flex items-start justify-between">
                  <div className="w-12 h-12 rounded-2xl bg-white/80 dark:bg-black/25 border border-current/25 flex items-center justify-center">
                    <IconComp className="w-6 h-6" />
                  </div>
                  <span className="w-7 h-7 rounded-full bg-white/80 dark:bg-black/25 flex items-center justify-center">
                    <ShieldCheck className="w-4 h-4" />
                  </span>
                </div>
                <div className="mt-3">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider opacity-85">
                    {isCity ? 'CITY ACHIEVEMENT' : isLevel ? 'LEVEL MILESTONE' : 'CULTURAL BADGE'}
                  </div>
                  <div className="text-sm font-extrabold text-[#0E1B2C] dark:text-white mt-0.5">
                    {b.name}
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                    {b.city
                      ? `Verified journey · ${b.city}`
                      : b.minLevel
                      ? `Reached Explorer Level ${b.minLevel}`
                      : 'Verified traveler achievement'}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
