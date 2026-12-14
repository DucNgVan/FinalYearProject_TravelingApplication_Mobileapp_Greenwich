import React, { useEffect, useState } from 'react';
import { X, Shield, Link2, Trash2, CheckCircle2 } from 'lucide-react';
import { TripItinerary, useItineraryStore } from '../../stores/itinerary.store';
import { TripMemory } from '../../stores/memory.store';

interface Props {
  visible: boolean;
  trip: TripItinerary;
  memories: TripMemory[];
  onClose: () => void;
}

const LEVELS = [
  {
    id: 'PRIVATE' as const,
    label: 'Private by Default',
    desc: 'Visible only to you & invited squad members.',
  },
  {
    id: 'PUBLIC_BLUEPRINT_NO_PHOTOS' as const,
    label: 'Public Route Only',
    desc: 'Share itinerary structure on Explore; all personal photos stay hidden.',
  },
  {
    id: 'PUBLIC_BLUEPRINT_SELECTED_PHOTOS' as const,
    label: 'Public Route + Selected Photos',
    desc: 'Share itinerary & only the photos you explicitly tick below.',
  },
];

export default function TripPrivacyConsentModal({ visible, trip, memories, onClose }: Props) {
  const { updatePrivacy, generateRecapLink, revokeRecapLink } = useItineraryStore();

  const [level, setLevel] = useState<
    'PRIVATE' | 'PUBLIC_BLUEPRINT_NO_PHOTOS' | 'PUBLIC_BLUEPRINT_SELECTED_PHOTOS'
  >(trip.privacyLevel || 'PRIVATE');
  const [selectedPhotoIds, setSelectedPhotoIds] = useState<string[]>(trip.publishedPhotoIds || []);
  const [allowPoiGrounding, setAllowPoiGrounding] = useState<boolean>(
    Boolean(trip.allowAnonymousPoiGrounding)
  );
  const [includeExpenses, setIncludeExpenses] = useState<boolean>(
    Boolean(trip.includeAnonymizedExpenses)
  );
  const [recapUrl, setRecapUrl] = useState<string>(trip.recapShare?.shareUrl || '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setLevel(trip.privacyLevel || 'PRIVATE');
    setSelectedPhotoIds(trip.publishedPhotoIds || []);
    setAllowPoiGrounding(Boolean(trip.allowAnonymousPoiGrounding));
    setIncludeExpenses(Boolean(trip.includeAnonymizedExpenses));
    setRecapUrl(trip.recapShare?.active ? trip.recapShare.shareUrl || '' : '');
  }, [visible, trip]);

  if (!visible) return null;

  const togglePhoto = (id: string) => {
    setSelectedPhotoIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSave = async () => {
    setSaving(true);
    await updatePrivacy(trip.id, {
      privacyLevel: level,
      publishedPhotoIds: level === 'PUBLIC_BLUEPRINT_SELECTED_PHOTOS' ? selectedPhotoIds : [],
      allowAnonymousPoiGrounding: allowPoiGrounding,
      includeAnonymizedExpenses: includeExpenses,
    });
    setSaving(false);
    onClose();
  };

  const handleGenerateRecap = async () => {
    const res = await generateRecapLink(trip.id, {
      includePhotos: selectedPhotoIds.length > 0,
      includeBudget: includeExpenses,
    });
    if (res?.shareUrl) setRecapUrl(res.shareUrl);
  };

  const handleRevokeRecap = async () => {
    await revokeRecapLink(trip.id);
    setRecapUrl('');
  };

  return (
    <div
      data-testid="web-privacy-consent-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto nx-card p-6 space-y-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <Shield className="w-5 h-5 text-[#0B7A75]" />
            <div>
              <h2 className="text-lg font-extrabold">Privacy &amp; Sharing Consent</h2>
              <p className="text-xs text-slate-500">Zero-PII · Revoke anytime in 1 click.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 dark:bg-[#2A2D35] flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 3-Tier Consent Radio */}
        <div className="space-y-2">
          {LEVELS.map((opt) => (
            <label
              key={opt.id}
              className={`block p-3.5 rounded-xl border cursor-pointer transition ${
                level === opt.id
                  ? 'border-[#0B7A75] bg-emerald-50/40 dark:bg-emerald-950/20'
                  : 'border-[#E3E6E0] dark:border-[#2A2D35]'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <input
                  type="radio"
                  name="privacy-level"
                  checked={level === opt.id}
                  onChange={() => setLevel(opt.id)}
                />
                <span className="text-xs font-extrabold">{opt.label}</span>
              </div>
              <p className="text-[11px] text-slate-500 mt-1 pl-6">{opt.desc}</p>
            </label>
          ))}
        </div>

        {/* Selective Photos Picker */}
        {level === 'PUBLIC_BLUEPRINT_SELECTED_PHOTOS' && memories.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-bold">
              <span>Approved Public Photos ({selectedPhotoIds.length}/{memories.length})</span>
              <button
                type="button"
                onClick={() =>
                  setSelectedPhotoIds(
                    selectedPhotoIds.length === memories.length ? [] : memories.map((m) => m.id)
                  )
                }
                className="text-[#0B7A75] font-extrabold"
              >
                {selectedPhotoIds.length === memories.length ? 'Clear All' : 'Select All'}
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {memories.map((m) => {
                const picked = selectedPhotoIds.includes(m.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => togglePhoto(m.id)}
                    className={`relative rounded-xl overflow-hidden border-2 ${
                      picked ? 'border-[#0B7A75]' : 'border-transparent opacity-70'
                    }`}
                  >
                    <img src={m.photoUri} alt="" className="w-full h-20 object-cover" />
                    {picked && (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 bg-[#0E1B2C] rounded-full absolute top-1.5 right-1.5" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Opt-In Granular Toggles (Strictly OFF by Default) */}
        <div className="space-y-2.5 pt-2 border-t border-[#E3E6E0] dark:border-[#2A2D35]">
          <label className="flex items-start justify-between gap-3 text-xs cursor-pointer">
            <div>
              <div className="font-extrabold">Allow Anonymous POI Grounding</div>
              <div className="text-[11px] text-slate-500">
                Help verify real landmarks for future travelers (zero user ID or EXIF).
              </div>
            </div>
            <input
              type="checkbox"
              data-testid="web-privacy-poi-toggle"
              checked={allowPoiGrounding}
              onChange={(e) => setAllowPoiGrounding(e.target.checked)}
              className="mt-1"
            />
          </label>

          <label className="flex items-start justify-between gap-3 text-xs cursor-pointer">
            <div>
              <div className="font-extrabold">Share Anonymized Spend Range</div>
              <div className="text-[11px] text-slate-500">
                Show aggregated budget range without receipts or member names.
              </div>
            </div>
            <input
              type="checkbox"
              checked={includeExpenses}
              onChange={(e) => setIncludeExpenses(e.target.checked)}
              className="mt-1"
            />
          </label>
        </div>

        {/* Interactive Web Recap Link */}
        <div className="rounded-2xl bg-[#F5F6F2] dark:bg-[#121316] p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold flex items-center gap-1.5">
              <Link2 className="w-4 h-4 text-[#0B7A75]" /> Interactive Web Recap Link
            </span>
            {recapUrl ? (
              <button
                type="button"
                onClick={handleRevokeRecap}
                className="text-[11px] font-extrabold text-red-600 inline-flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" /> Revoke
              </button>
            ) : (
              <button
                type="button"
                data-testid="web-recap-generate-btn"
                onClick={handleGenerateRecap}
                className="px-3 py-1 rounded-lg bg-[#0E1B2C] text-white text-[11px] font-extrabold"
              >
                Generate Link
              </button>
            )}
          </div>
          {recapUrl && (
            <div className="p-2.5 rounded-xl bg-white dark:bg-[#1C1D21] border border-[#E3E6E0] dark:border-[#2A2D35] font-mono text-[11px] break-all text-[#0B7A75]">
              {recapUrl}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 h-10 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] text-xs font-bold"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="px-5 h-10 rounded-xl bg-[#0B7A75] hover:bg-[#096460] text-white text-xs font-extrabold"
          >
            {saving ? 'Saving...' : 'Save Privacy'}
          </button>
        </div>
      </div>
    </div>
  );
}
