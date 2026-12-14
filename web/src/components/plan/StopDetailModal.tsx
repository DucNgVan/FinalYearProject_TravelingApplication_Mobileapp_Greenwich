import React, { useRef, useState } from 'react';
import { X, Camera, Clock, MapPin, CheckCircle2 } from 'lucide-react';
import { StopItem } from '../../stores/itinerary.store';
import { TripMemory, useMemoryStore } from '../../stores/memory.store';

interface Props {
  visible: boolean;
  tripId: string;
  dayNumber: number;
  stop: StopItem | null;
  memories: TripMemory[];
  isViewerReadOnly?: boolean;
  onToggleComplete?: () => void;
  onClose: () => void;
}

export default function StopDetailModal({
  visible,
  tripId,
  dayNumber,
  stop,
  memories,
  isViewerReadOnly = false,
  onToggleComplete,
  onClose,
}: Props) {
  const { uploadAndAddMemory, isUploading } = useMemoryStore();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [caption, setCaption] = useState('');

  if (!visible || !stop) return null;

  const stopMemories = memories.filter(
    (m) => m.stopId === stop.id || (m.locationName && m.locationName === stop.name)
  );

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || '');
      if (!dataUrl) return;
      await uploadAndAddMemory(tripId, {
        fileData: dataUrl,
        stopId: stop.id,
        dayNumber,
        locationName: stop.name,
        caption: caption.trim() || `Checked in at ${stop.name}`,
      });
      setCaption('');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  return (
    <div
      data-testid="web-stop-detail-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[88vh] overflow-y-auto nx-card p-6 space-y-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-wider text-[#0B7A75]">
              Day {dayNumber} · {stop.category || 'Stop'}
            </p>
            <h2 className="text-xl font-extrabold">{stop.name}</h2>
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 mt-1">
              {stop.startTime && (
                <span className="inline-flex items-center gap-1 font-mono font-bold">
                  <Clock className="w-3.5 h-3.5" /> {stop.startTime}
                  {stop.endTime ? ` – ${stop.endTime}` : ''}
                </span>
              )}
              {stop.address && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5" /> {stop.address}
                </span>
              )}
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

        {stop.bestTimeReason && (
          <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs font-semibold text-amber-800 dark:text-amber-200">
            Best Time Tip: {stop.bestTimeReason}
          </div>
        )}

        {/* Single Add Photo Control (TD-114 Parity) */}
        {!isViewerReadOnly && (
          <div className="rounded-2xl bg-[#F5F6F2] dark:bg-[#121316] p-4 space-y-3">
            <input
              type="text"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Optional memory caption..."
              className="w-full h-9 px-3 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-white dark:bg-[#1C1D21] text-xs"
            />
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="hidden"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                data-testid="web-stop-add-photo-btn"
                disabled={isUploading}
                onClick={() => fileInputRef.current?.click()}
                className="flex-1 h-10 px-4 rounded-xl bg-[#0B7A75] hover:bg-[#096460] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5"
              >
                <Camera className="w-4 h-4" />
                <span>{isUploading ? 'Uploading to R2...' : 'Add Photo'}</span>
              </button>
              {onToggleComplete && (
                <button
                  type="button"
                  onClick={onToggleComplete}
                  className={`h-10 px-4 rounded-xl border text-xs font-extrabold inline-flex items-center gap-1.5 ${
                    stop.completed
                      ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700'
                      : 'border-[#E3E6E0] dark:border-[#2A2D35] bg-white dark:bg-[#1C1D21]'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{stop.completed ? 'Completed' : 'Mark Done'}</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Private Stop Check-In Album */}
        <div className="space-y-2.5">
          <div className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
            Squad Check-In Photos ({stopMemories.length})
          </div>
          {stopMemories.length === 0 ? (
            <div className="p-6 rounded-2xl border border-dashed border-[#E3E6E0] dark:border-[#2A2D35] text-center text-xs text-slate-500">
              No private squad photos attached to this stop yet.
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              {stopMemories.map((mem) => (
                <div
                  key={mem.id}
                  className="rounded-xl overflow-hidden border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316]"
                >
                  <img
                    src={mem.photoUri}
                    alt={mem.caption || stop.name}
                    className="w-full h-32 object-cover"
                  />
                  {mem.caption && (
                    <div className="p-2 text-[11px] font-semibold line-clamp-2">{mem.caption}</div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
