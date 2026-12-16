import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  MapPin,
  Heart,
  Bookmark,
  MoreHorizontal,
  Sparkles,
  CheckCircle2,
  X,
  Compass,
  Award,
  Map as MapIcon,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { useBlueprintStore, PublicBlueprint } from '../../stores/blueprint.store';
import {
  EXACT_EMAIL_REGEX,
  getInitials,
  getLevelFrameSpec,
  normalizeSearchText,
} from '../../utils/format';
import TravelerProfileModal, { PublicTravelerSeed } from '../../components/common/TravelerProfileModal';
import ReportSafetyModal from '../../components/common/ReportSafetyModal';
import HorizontalDragScroll from '../../components/common/HorizontalDragScroll';

const BASE_CITIES = [
  'All',
  'Da Nang',
  'Ha Noi',
  'Ho Chi Minh City',
  'Phu Quoc',
  'Da Lat',
  'Nha Trang',
  'Tokyo',
  'Seoul',
  'Bangkok',
  'Singapore',
  'Paris',
  'Zurich',
];

const PACE_CHIPS = [
  { id: 'ALL', label: 'All Paces' },
  { id: 'RELAXED', label: 'Relaxed (2-3/day)' },
  { id: 'BALANCED', label: 'Balanced (3-4/day)' },
  { id: 'PACKED', label: 'Packed (5-6/day)' },
] as const;

function isValidTravelerPhoto(uri?: string | null): boolean {
  if (!uri || typeof uri !== 'string') return false;
  const trimmed = uri.trim();
  if (!trimmed || trimmed.startsWith('file://')) return false;
  if (trimmed.includes('res.cloudinary.com/nomadix/image/upload/v1/receipts/')) return false;
  return /^https?:\/\//i.test(trimmed) || trimmed.startsWith('data:image/');
}

export default function ExplorePage() {
  const navigate = useNavigate();
  const {
    blueprints,
    savedBlueprintIds,
    isLoading,
    isForking,
    fetchBlueprints,
    toggleLikeBlueprint,
    toggleSaveBlueprint,
    forkBlueprint,
  } = useBlueprintStore();

  const [activeTab, setActiveTab] = useState<'explore' | 'saved'>('explore');
  const [selectedCity, setSelectedCity] = useState('All');
  const [selectedPace, setSelectedPace] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [hiddenIds, setHiddenIds] = useState<string[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [forkStatus, setForkStatus] = useState<string | null>(null);

  const [profileTarget, setProfileTarget] = useState<{
    userId?: string | null;
    seed?: PublicTravelerSeed | null;
  } | null>(null);

  const [reportTarget, setReportTarget] = useState<{
    id: string;
    title: string;
    userId?: string;
  } | null>(null);

  useEffect(() => {
    fetchBlueprints();
  }, [fetchBlueprints]);

  const cityChips = useMemo(() => {
    const list = [...BASE_CITIES];
    const seen = new Set(list.map((c) => normalizeSearchText(c)));
    for (const bp of blueprints) {
      const c = String(bp.destinationCity || '').split(',')[0].trim();
      const norm = normalizeSearchText(c);
      if (c && norm && !seen.has(norm)) {
        seen.add(norm);
        list.push(c);
      }
    }
    return list;
  }, [blueprints]);

  const savedCount = useMemo(
    () =>
      blueprints.filter(
        (b) => !hiddenIds.includes(b.id) && (b.isSavedByMe || savedBlueprintIds.includes(b.id))
      ).length,
    [blueprints, savedBlueprintIds, hiddenIds]
  );

  const handleCitySelect = (city: string) => {
    setSelectedCity(city);
    fetchBlueprints({
      city: city === 'All' ? '' : city,
      pace: selectedPace === 'ALL' ? '' : selectedPace,
      q: searchQuery.trim(),
    });
  };

  const handlePaceSelect = (pace: string) => {
    setSelectedPace(pace);
    fetchBlueprints({
      city: selectedCity === 'All' ? '' : selectedCity,
      pace: pace === 'ALL' ? '' : pace,
      q: searchQuery.trim(),
    });
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = searchQuery.trim();
    fetchBlueprints({
      city: selectedCity === 'All' ? '' : selectedCity,
      pace: selectedPace === 'ALL' ? '' : selectedPace,
      q: trimmed,
    });
  };

  const visibleBlueprints = useMemo(() => {
    const cityNorm = selectedCity === 'All' ? '' : normalizeSearchText(selectedCity);
    const queryNorm = normalizeSearchText(searchQuery);
    const isEmailSearch = EXACT_EMAIL_REGEX.test(searchQuery.trim());

    return blueprints.filter((bp) => {
      if (hiddenIds.includes(bp.id)) return false;

      if (activeTab === 'saved') {
        const saved = Boolean(bp.isSavedByMe || savedBlueprintIds.includes(bp.id));
        if (!saved) return false;
      }

      if (cityNorm) {
        const bpCityNorm = normalizeSearchText(bp.destinationCity);
        const bpTitleNorm = normalizeSearchText(bp.title);
        if (!bpCityNorm.includes(cityNorm) && !bpTitleNorm.includes(cityNorm)) {
          return false;
        }
      }

      if (selectedPace !== 'ALL' && String(bp.tripPace || '').toUpperCase() !== selectedPace) {
        return false;
      }

      if (queryNorm && !isEmailSearch) {
        const stopNames = (bp.days || [])
          .flatMap((d) => d.items || [])
          .map((i) => i.name)
          .join(' ');
        const hay = normalizeSearchText(
          `${bp.title} ${bp.destinationCity} ${bp.country || ''} ${bp.author?.displayName || ''} ${stopNames}`
        );
        if (!hay.includes(queryNorm)) return false;
      }

      return true;
    });
  }, [blueprints, activeTab, savedBlueprintIds, selectedCity, selectedPace, searchQuery, hiddenIds]);

  const handleUsePlan = async (bp: PublicBlueprint) => {
    setForkStatus(`Creating your private copy of "${bp.title}"...`);
    const res = await forkBlueprint(bp.id, {
      destinationCity: bp.destinationCity,
      tripPace: bp.tripPace,
    });
    if (res?.itinerary?.id) {
      setForkStatus(null);
      navigate(`/plan/${encodeURIComponent(res.itinerary.id)}`);
    } else {
      setForkStatus('Plan copied to your Travel Plan workspace!');
      setTimeout(() => setForkStatus(null), 2500);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      {/* Row 1: Rounded Segmented Explore | Saved Pill Bar (1:1 Mobile HomeScreen) */}
      <div className="rounded-full bg-[#ECEFF3] dark:bg-[#1C1D21] p-1 border border-[#E3E6E0] dark:border-[#2A2D35] grid grid-cols-2">
        <button
          type="button"
          data-testid="web-explore-tab-explore"
          onClick={() => setActiveTab('explore')}
          className={`h-10 rounded-full text-xs font-extrabold transition ${
            activeTab === 'explore'
              ? 'bg-[#0E1B2C] text-white dark:bg-white dark:text-[#0E1B2C] shadow-xs'
              : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          Explore
        </button>
        <button
          type="button"
          data-testid="web-explore-tab-saved"
          onClick={() => setActiveTab('saved')}
          className={`h-10 rounded-full text-xs font-extrabold transition ${
            activeTab === 'saved'
              ? 'bg-[#0E1B2C] text-white dark:bg-white dark:text-[#0E1B2C] shadow-xs'
              : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          Saved ({savedCount})
        </button>
      </div>

      {/* Row 2: Clean Single-Line Search Bar (ZERO email autocomplete dropdown!) */}
      <form onSubmit={handleSearchSubmit}>
        <div className="relative flex items-center h-12 rounded-2xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-white dark:bg-[#1C1D21] px-4 gap-2.5 shadow-xs">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            type="text"
            data-testid="web-explore-search-input"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            autoComplete="off"
            placeholder="Search city, plan, or exact email..."
            className="flex-1 bg-transparent text-sm font-medium text-[#0E1B2C] dark:text-white placeholder:text-slate-400 focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => {
                setSearchQuery('');
                fetchBlueprints({
                  city: selectedCity === 'All' ? '' : selectedCity,
                  pace: selectedPace === 'ALL' ? '' : selectedPace,
                });
              }}
              className="text-slate-400 hover:text-slate-600"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </form>

      {/* Row 3: Pace Chips (1:1 Mobile Order, mouse drag-to-scroll enabled) */}
      <HorizontalDragScroll
        data-testid="web-explore-pace-chips"
        className="flex items-center gap-2 pb-0.5"
      >
        {PACE_CHIPS.map((pace) => {
          const active = selectedPace === pace.id;
          return (
            <button
              key={pace.id}
              type="button"
              onClick={() => handlePaceSelect(pace.id)}
              className={`px-3.5 py-2 rounded-full text-xs whitespace-nowrap transition border shrink-0 ${
                active
                  ? 'bg-[#0E1B2C] text-white border-[#0E1B2C] dark:bg-white dark:text-[#0E1B2C] dark:border-white font-extrabold'
                  : 'bg-white dark:bg-[#1C1D21] text-[#0E1B2C] dark:text-slate-200 border-[#E3E6E0] dark:border-[#2A2D35] font-semibold hover:border-slate-400'
              }`}
            >
              {pace.label}
            </button>
          );
        })}
      </HorizontalDragScroll>

      {/* Row 4: City Chips (1:1 Mobile Style, mouse drag-to-scroll enabled) */}
      <HorizontalDragScroll
        data-testid="web-explore-city-chips"
        className="flex items-center gap-2 pb-1"
      >
        {cityChips.map((city) => {
          const slug = normalizeSearchText(city).replace(/\s+/g, '-');
          const active = selectedCity === city;
          return (
            <button
              key={city}
              type="button"
              data-testid={`web-city-chip-${slug}`}
              onClick={() => handleCitySelect(city)}
              className={`px-3 py-1.5 rounded-full text-[11.5px] whitespace-nowrap transition border shrink-0 ${
                active
                  ? 'bg-[#E2E8F0] dark:bg-[#2A2D35] border-[#94A3B8] dark:border-slate-500 text-[#0E1B2C] dark:text-white font-extrabold'
                  : 'bg-transparent border-[#E3E6E0] dark:border-[#2A2D35] text-slate-500 dark:text-slate-400 font-semibold hover:border-slate-400'
              }`}
            >
              {city === 'All' ? 'All Cities' : city}
            </button>
          );
        })}
      </HorizontalDragScroll>

      {forkStatus && (
        <div className="rounded-2xl bg-[#065F46] text-white px-4 py-3 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{forkStatus}</span>
        </div>
      )}

      {/* Feed Cards (1-col Mobile, 2-col Desktop matching iPhone card anatomy) */}
      {isLoading && visibleBlueprints.length === 0 ? (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {[1, 2].map((n) => (
            <div key={n} className="nx-card p-5 h-96 animate-pulse bg-slate-100 dark:bg-[#1C1D21]" />
          ))}
        </div>
      ) : visibleBlueprints.length === 0 ? (
        <div className="nx-card p-10 text-center space-y-2.5">
          <div className="w-14 h-14 rounded-2xl bg-slate-100 dark:bg-[#24262C] mx-auto flex items-center justify-center">
            <Compass className="w-6 h-6 text-[#0E1B2C] dark:text-white" />
          </div>
          <h3 className="text-base font-extrabold">
            {activeTab === 'saved' ? 'No Saved Trips Yet' : 'No Public Trips Found'}
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
            {activeTab === 'saved'
              ? 'Bookmark any verified route in Explore to keep it ready for your next journey.'
              : 'Every trip starts Private by default. Open any trip in Plan, tap Privacy, and opt in to share your itinerary.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
          {visibleBlueprints.map((bp) => {
            const validPhotos = (bp.approvedPhotos || []).filter((p) =>
              isValidTravelerPhoto(p?.photoUri)
            );
            const authorName = bp.author?.displayName || 'Nomadix Traveler';
            const authorLevel = Number(bp.author?.level || 1);
            const frame = getLevelFrameSpec(authorLevel, bp.author?.levelFrame);
            const authorBadges = Array.isArray(bp.author?.badges) ? bp.author.badges.slice(0, 2) : [];
            const isSaved = Boolean(bp.isSavedByMe || savedBlueprintIds.includes(bp.id));
            const isLiked = Boolean(bp.isLikedByMe);
            const isExpanded = expandedId === bp.id;
            const paceUpper = String(bp.tripPace || 'BALANCED').toUpperCase();

            return (
              <article
                key={bp.id}
                className="nx-card p-4 sm:p-5 space-y-3.5 transition hover:shadow-md"
              >
                {/* Card Header: Author + Lv Badge + Gold Micro-Badges + Right Like/Save/⋯ */}
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    data-testid={`web-blueprint-author-${bp.id}`}
                    onClick={() =>
                      setProfileTarget({
                        userId: bp.author?.id || null,
                        seed: {
                          id: bp.author?.id,
                          displayName: authorName,
                          avatarUrl: bp.author?.avatarUrl,
                          level: authorLevel,
                          xp: bp.author?.xp,
                          badges: bp.author?.badges,
                        },
                      })
                    }
                    className="flex items-start gap-3 text-left group min-w-0"
                  >
                    {/* LevelAvatar with bottom Lv.X badge */}
                    <div className="relative shrink-0 pb-1.5">
                      {bp.author?.avatarUrl ? (
                        <img
                          src={bp.author.avatarUrl}
                          alt={authorName}
                          style={{ borderColor: frame.color }}
                          className="w-11 h-11 rounded-full object-cover border-[2.5px]"
                        />
                      ) : (
                        <div
                          style={{ borderColor: frame.color }}
                          className="w-11 h-11 rounded-full bg-[#0B7A75] text-white border-[2.5px] flex items-center justify-center text-sm font-black"
                        >
                          {getInitials(authorName)}
                        </div>
                      )}
                      <span
                        style={{ backgroundColor: frame.color }}
                        className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 px-1.5 py-[1px] rounded-full text-[9px] font-black text-white shadow-xs whitespace-nowrap"
                      >
                        Lv.{authorLevel}
                      </span>
                    </div>

                    <div className="min-w-0">
                      <div className="text-sm font-extrabold leading-tight group-hover:text-[#0B7A75] transition truncate">
                        {authorName}
                      </div>
                      <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-0.5">
                        {frame.label} · Shared Trip
                      </div>
                      {authorBadges.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1.5">
                          {authorBadges.map((b, bIdx) => (
                            <span
                              key={b.id || bIdx}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 text-[10px] font-extrabold"
                            >
                              <Award className="w-2.5 h-2.5" />
                              <span>{b.name}</span>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </button>

                  {/* Right Header Action Pills: Like · Save · ⋯ (1:1 iPhone) */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => toggleLikeBlueprint(bp.id)}
                      className={`h-8 px-2.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1 transition ${
                        isLiked || Number(bp.likesCount || 0) > 0
                          ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400'
                          : 'bg-[#F5F6F2] dark:bg-[#121316] text-slate-500'
                      }`}
                    >
                      <Heart className={`w-3.5 h-3.5 ${isLiked ? 'fill-current' : ''}`} />
                      <span>{bp.likesCount || 0}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleSaveBlueprint(bp.id)}
                      className={`h-8 px-2.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1 transition ${
                        isSaved
                          ? 'bg-[#0E1B2C] text-white dark:bg-white dark:text-[#0E1B2C]'
                          : 'bg-[#F5F6F2] dark:bg-[#121316] text-slate-500'
                      }`}
                    >
                      <Bookmark className={`w-3.5 h-3.5 ${isSaved ? 'fill-current' : ''}`} />
                      <span>{bp.savesCount || 0}</span>
                    </button>

                    <button
                      type="button"
                      data-testid={`web-blueprint-more-${bp.id}`}
                      aria-label="Report or options"
                      onClick={() =>
                        setReportTarget({
                          id: bp.id,
                          title: bp.title,
                          userId: bp.author?.id,
                        })
                      }
                      className="w-8 h-8 rounded-xl bg-[#F5F6F2] dark:bg-[#121316] hover:bg-slate-200/70 dark:hover:bg-[#2A2D35] flex items-center justify-center text-slate-500"
                    >
                      <MoreHorizontal className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Horizontal Peek Real Traveler Photos Carousel (Mouse Drag-to-Scroll + Prev/Next Arrows) */}
                {validPhotos.length > 0 && (
                  <HorizontalDragScroll
                    data-testid={`web-blueprint-carousel-${bp.id}`}
                    showArrows={validPhotos.length > 1}
                    prevTestId={`web-blueprint-carousel-prev-${bp.id}`}
                    nextTestId={`web-blueprint-carousel-next-${bp.id}`}
                    scrollStep={240}
                    className="flex gap-2.5 pb-1"
                  >
                    {validPhotos.map((ph, idx) => (
                      <div
                        key={ph.id || idx}
                        className={`relative rounded-2xl overflow-hidden bg-slate-200 dark:bg-[#121316] shrink-0 ${
                          validPhotos.length === 1 ? 'w-full h-[246px]' : 'w-[228px] h-[246px]'
                        }`}
                      >
                        <img
                          src={ph.photoUri}
                          alt={ph.locationName || bp.title}
                          draggable={false}
                          className="w-full h-full object-cover pointer-events-none select-none"
                        />
                        {validPhotos.length > 1 && (
                          <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-full bg-black/60 backdrop-blur-xs text-white text-[10px] font-extrabold">
                            {idx + 1}/{validPhotos.length}
                          </span>
                        )}
                        {ph.locationName && (
                          <div className="absolute bottom-2.5 left-2.5 right-2.5">
                            <span className="inline-flex items-center gap-1 max-w-full px-2.5 py-1 rounded-full bg-black/60 backdrop-blur-xs text-white text-[10.5px] font-bold truncate">
                              <MapPin className="w-3 h-3 text-emerald-300 shrink-0" />
                              <span className="truncate">{ph.locationName}</span>
                            </span>
                          </div>
                        )}
                      </div>
                    ))}
                  </HorizontalDragScroll>
                )}

                {/* Metadata Row: Solid Dark Pill (2D · BALANCED) + City · Stops (ZERO privacy pill!) */}
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="px-2.5 py-1 rounded-lg bg-[#0E1B2C] dark:bg-white text-white dark:text-[#0E1B2C] text-[10.5px] font-black tracking-wide">
                    {bp.totalDays}D · {paceUpper}
                  </span>
                  <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400 font-semibold">
                    <MapPin className="w-3.5 h-3.5" />
                    <span>
                      {bp.destinationCity} · {bp.stopCount} stops
                    </span>
                  </span>
                </div>

                {/* Bold Title */}
                <h2 className="text-base sm:text-[17px] font-extrabold leading-snug text-[#0E1B2C] dark:text-white">
                  {bp.title}
                </h2>

                {/* Budget Pill + Forks Count */}
                <div className="flex items-center gap-2.5 flex-wrap text-xs">
                  {bp.budgetRangeLabel && (
                    <span className="px-2.5 py-1 rounded-lg bg-[#F1F5F9] dark:bg-[#24262C] text-[#0E1B2C] dark:text-slate-200 text-[11px] font-extrabold">
                      {bp.budgetRangeLabel}
                    </span>
                  )}
                  <span className="text-[11px] font-semibold text-slate-500">
                    {bp.forkCount || 0} forks
                  </span>
                </div>

                {/* Expandable Accordion: Preview Day-by-Day Route */}
                <div className="rounded-2xl bg-[#F5F6F2] dark:bg-[#121316] border border-[#E3E6E0]/70 dark:border-[#2A2D35] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : bp.id)}
                    className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-extrabold text-[#0E1B2C] dark:text-slate-200"
                  >
                    <span className="inline-flex items-center gap-2">
                      <MapIcon className="w-3.5 h-3.5 text-slate-500" />
                      <span>Preview Day-by-Day Route</span>
                    </span>
                    {isExpanded ? (
                      <ChevronUp className="w-4 h-4 text-slate-500" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-500" />
                    )}
                  </button>

                  {isExpanded && (
                    <div className="px-3.5 pb-3.5 pt-1 space-y-2.5 border-t border-[#E3E6E0]/70 dark:border-[#2A2D35]">
                      {(bp.days || []).map((day) => (
                        <div key={day.dayNumber} className="space-y-1">
                          <div className="text-[11px] font-extrabold text-[#0B7A75]">
                            Day {day.dayNumber} {day.title ? `· ${day.title}` : ''}
                          </div>
                          <ul className="space-y-1">
                            {(day.items || []).map((item, sIdx) => (
                              <li
                                key={item.id || sIdx}
                                className="text-xs flex items-center justify-between gap-2"
                              >
                                <span className="font-semibold truncate">
                                  {sIdx + 1}. {item.name}
                                </span>
                                <span className="text-[10px] text-slate-500 shrink-0">
                                  {item.startTime || item.category || ''}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Full-Width Midnight Navy Primary CTA: Use This Plan */}
                <button
                  type="button"
                  disabled={isForking}
                  onClick={() => handleUsePlan(bp)}
                  className="w-full h-11 rounded-2xl bg-[#0E1B2C] dark:bg-white text-white dark:text-[#0E1B2C] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 hover:opacity-90 transition disabled:opacity-60"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Use This Plan</span>
                </button>
              </article>
            );
          })}
        </div>
      )}

      {/* Zero-PII Public Traveler Profile Modal */}
      <TravelerProfileModal
        visible={Boolean(profileTarget)}
        userId={profileTarget?.userId}
        initialProfile={profileTarget?.seed}
        onClose={() => setProfileTarget(null)}
      />

      {/* Trust & Safety Report Modal */}
      <ReportSafetyModal
        visible={Boolean(reportTarget)}
        targetId={reportTarget?.id || ''}
        targetTitle={reportTarget?.title || ''}
        targetUserId={reportTarget?.userId}
        onSubmitted={(id) => setHiddenIds((prev) => [...prev, id])}
        onClose={() => setReportTarget(null)}
      />
    </div>
  );
}
