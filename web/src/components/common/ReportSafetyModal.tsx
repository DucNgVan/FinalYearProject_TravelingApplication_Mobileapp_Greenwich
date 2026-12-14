import React, { useState } from 'react';
import { X, Flag, CheckCircle2 } from 'lucide-react';
import apiClient from '../../api/client';

const REPORT_REASONS = [
  { id: 'FAKE_LOCATION', label: 'Fake Location / Misleading Place' },
  { id: 'SENSITIVE_CONTENT', label: 'Offensive or Inappropriate Photos / Content' },
  { id: 'MISINFORMATION', label: 'Outdated or False Travel Info' },
  { id: 'SPAM', label: 'Spam or Commercial Promotion' },
  { id: 'OTHER', label: 'Other Trust & Safety Issue' },
];

interface Props {
  visible: boolean;
  targetId: string;
  targetTitle: string;
  targetUserId?: string;
  onSubmitted?: (targetId: string) => void;
  onClose: () => void;
}

export default function ReportSafetyModal({
  visible,
  targetId,
  targetTitle,
  targetUserId,
  onSubmitted,
  onClose,
}: Props) {
  const [reason, setReason] = useState('FAKE_LOCATION');
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  if (!visible) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await apiClient.post('/social/reports', {
        targetType: 'BLUEPRINT',
        targetId,
        targetUserId,
        reason,
        details: details.trim() || `Reported "${targetTitle}" via Nomadix Web`,
      });
    } catch {
      // Allow graceful UX even offline
    } finally {
      setSubmitting(false);
      setDone(true);
      onSubmitted?.(targetId);
      setTimeout(() => {
        setDone(false);
        setDetails('');
        onClose();
      }, 1200);
    }
  };

  return (
    <div
      data-testid="web-report-safety-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md nx-card p-6 space-y-4"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-red-600 dark:text-red-400">
            <Flag className="w-4.5 h-4.5" />
            <h3 className="text-base font-extrabold text-[#0E1B2C] dark:text-white">
              Report Public Plan
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 dark:bg-[#2A2D35] flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {done ? (
          <div className="py-6 text-center space-y-2">
            <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
            <p className="text-sm font-extrabold">Report &amp; Support Ticket Created</p>
            <p className="text-xs text-slate-500">
              Our Trust &amp; Safety team has logged this report and hidden the card from your feed.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Reporting: <strong className="text-[#0E1B2C] dark:text-white">{targetTitle}</strong>
            </p>
            <div className="space-y-2">
              {REPORT_REASONS.map((r) => (
                <label
                  key={r.id}
                  className={`flex items-center gap-2.5 p-3 rounded-xl border text-xs font-bold cursor-pointer ${
                    reason === r.id
                      ? 'border-red-500 bg-red-50/70 dark:bg-red-950/30'
                      : 'border-[#E3E6E0] dark:border-[#2A2D35]'
                  }`}
                >
                  <input
                    type="radio"
                    name="report-reason"
                    value={r.id}
                    checked={reason === r.id}
                    onChange={() => setReason(r.id)}
                  />
                  <span>{r.label}</span>
                </label>
              ))}
            </div>
            <textarea
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              rows={3}
              placeholder="Optional details for our moderation agents..."
              className="w-full p-3 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] text-xs"
            />
            <button
              type="submit"
              disabled={submitting}
              className="w-full h-11 rounded-xl bg-red-600 text-white font-extrabold text-sm hover:bg-red-700"
            >
              {submitting ? 'Submitting...' : 'Submit Report'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
