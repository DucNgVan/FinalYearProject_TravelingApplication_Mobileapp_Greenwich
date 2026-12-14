import React, { useEffect, useState } from 'react';

interface NomadixLoadingScreenProps {
  progress?: number;
  message?: string;
  loopPreview?: boolean;
}

const CRITERIA = ['Plan Together', 'Split Fairly', 'Privacy First'] as const;

/**
 * Midnight Minimal Editorial Loading Screen (1:1 parity with Mobile).
 * Ultra-lightweight: zero heavy SVGs, pure GPU opacity & transform animations.
 */
export default function NomadixLoadingScreen({
  progress,
  message = 'Preparing your journeys...',
  loopPreview = false,
}: NomadixLoadingScreenProps) {
  const [autoProgress, setAutoProgress] = useState(14);

  useEffect(() => {
    if (typeof progress === 'number') return undefined;
    const timer = window.setInterval(() => {
      setAutoProgress((prev) => {
        if (prev >= 94) return loopPreview ? 10 : 94;
        return Math.min(94, prev + 4);
      });
    }, 90);
    return () => window.clearInterval(timer);
  }, [progress, loopPreview]);

  const rawPct = typeof progress === 'number' ? progress : autoProgress;
  const pct = Math.max(0, Math.min(100, Math.round(rawPct)));
  const ratio = Number((pct / 100).toFixed(4));

  return (
    <div
      data-testid="nomadix-loading-screen"
      role="status"
      aria-live="polite"
      aria-label="Loading Nomadix"
      className="min-h-screen w-full bg-[#0E1B2C] text-white flex flex-col items-center justify-center px-6 py-10 select-none"
    >
      <div className="w-full max-w-sm flex flex-col items-center text-center nx-anim-fade-up">
        {/* Minimal Brand Emblem + Breathing Halo */}
        <div className="relative w-[76px] h-[76px] flex items-center justify-center mb-5">
          <span
            aria-hidden="true"
            className="absolute w-[60px] h-[60px] rounded-[20px] border-[1.5px] border-[#0B7A75] nx-anim-breath"
          />
          <div
            data-testid="nomadix-brand-emblem"
            className="relative w-[58px] h-[58px] rounded-[18px] bg-white text-[#0E1B2C] flex items-center justify-center text-[28px] font-black tracking-tight shadow-xl"
          >
            N
          </div>
        </div>

        {/* Brand Name & Editorial Tagline */}
        <h1 className="text-[22px] font-black tracking-[0.38em] text-white mb-2.5 pl-[0.38em]">
          NOMADIX
        </h1>
        <p className="text-[13.5px] font-semibold text-slate-300 mb-5">
          Travel Together. Split Nothing But Joy.
        </p>

        {/* 3 Core App Criteria */}
        <div
          data-testid="nomadix-loading-criteria"
          className="inline-flex flex-wrap items-center justify-center gap-2 px-4 py-2 rounded-full bg-white/[0.05] border border-white/[0.09] mb-9"
        >
          {CRITERIA.map((label, idx) => (
            <React.Fragment key={label}>
              {idx > 0 && (
                <span aria-hidden="true" className="w-1 h-1 rounded-full bg-[#0B7A75]" />
              )}
              <span className="text-[11px] font-bold tracking-wide text-slate-400">{label}</span>
            </React.Fragment>
          ))}
        </div>

        {/* Ultra-Thin 3px Progress Track (Pure GPU scaleX) */}
        <div className="w-[220px] flex flex-col items-center">
          <div
            data-testid="nomadix-loading-progress-bar"
            className="w-full h-[3px] rounded-full bg-white/15 overflow-hidden"
          >
            <div
              data-testid="nomadix-loading-progress-fill"
              style={{
                transform: `scaleX(${ratio})`,
                transformOrigin: 'left center',
              }}
              className="w-full h-full rounded-full bg-[#0B7A75] transition-transform duration-200 ease-out"
            />
          </div>
          <p className="mt-3.5 text-xs font-semibold text-slate-400">{message}</p>
        </div>
      </div>
    </div>
  );
}
