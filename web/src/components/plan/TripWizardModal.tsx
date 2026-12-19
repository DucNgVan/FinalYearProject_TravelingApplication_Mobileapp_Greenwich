import React, { useEffect, useState } from 'react';
import {
  X,
  Sparkles,
  MapPin,
  Calendar,
  Building2,
  Gauge,
  Check,
  Search,
  Globe,
  Wallet,
  Users,
} from 'lucide-react';
import {
  AnchorPointInput,
  DiscoveredSpot,
  GlobalCity,
  usePlacesStore,
} from '../../stores/places.store';
import { StopItem, TripDay, TripItinerary, useItineraryStore } from '../../stores/itinerary.store';

interface Props {
  visible: boolean;
  onClose: () => void;
  onCreated?: (trip: TripItinerary) => void;
}

const VIBE_OPTIONS = [
  { id: 'Beaches', label: 'Beaches & Nature' },
  { id: 'Food', label: 'Local Food & Dining' },
  { id: 'Culture', label: 'Culture & Landmarks' },
  { id: 'Adventure', label: 'Adventure' },
  { id: 'Nightlife', label: 'Nightlife & Markets' },
  { id: 'Cafes', label: 'Cafes & Chill' },
];

function parseAnchorPointsText(rawText: string): AnchorPointInput[] {
  if (!rawText || !rawText.trim()) return [];
  return rawText
    .split(/[,;\n]+/)
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry): AnchorPointInput | null => {
      const dayMatch = entry.match(/day\s*(\d+)/i);
      const dayNumber = dayMatch ? Math.max(1, Number(dayMatch[1])) : 1;
      const timeMatch = entry.match(/(\d{1,2}:\d{2})/);
      if (!timeMatch) return null;
      const [hh, mm] = timeMatch[1].split(':');
      const normalizedTime = `${String(Number(hh)).padStart(2, '0')}:${mm}`;
      const cleanedTitle = entry
        .replace(/day\s*\d+/i, '')
        .replace(timeMatch[0], '')
        .replace(/[-:@]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      return {
        title: cleanedTitle || 'Fixed Anchor',
        dayNumber,
        time: normalizedTime,
        durationMinutes: 60,
      };
    })
    .filter((x): x is AnchorPointInput => Boolean(x));
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return Number((R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toFixed(1));
}

function hydrateDaysForMapAndDb(rawDays: TripDay[], cityName: string): TripDay[] {
  return rawDays.map((day, dIdx) => {
    const items = (day.items || []).map((item, idx) => {
      const lat = Number(item.lat ?? item.coordinates?.lat ?? (item.location?.coordinates as { lat?: number } | undefined)?.lat);
      const lng = Number(item.lng ?? item.coordinates?.lng ?? (item.location?.coordinates as { lng?: number } | undefined)?.lng);
      const hasCoords = Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0);
      const name = item.name || item.title || `Stop ${idx + 1}`;
      return {
        ...item,
        id: item.id || `stop-${dIdx + 1}-${idx + 1}`,
        name,
        title: item.title || name,
        category: item.category || 'Attraction',
        startTime: item.startTime || `${String(9 + idx * 2).padStart(2, '0')}:00`,
        ...(hasCoords
          ? {
              lat,
              lng,
              coordinates: { lat, lng },
              location: {
                name,
                address: item.address || cityName,
                coordinates: { lat, lng },
              },
            }
          : {}),
      } as StopItem;
    });

    let totalKm = 0;
    const enrichedItems = items.map((item, idx) => {
      if (item.transitToNext && Number(item.transitToNext.distanceKm) > 0) {
        totalKm += Number(item.transitToNext.distanceKm);
        return item;
      }
      const next = items[idx + 1];
      if (
        next &&
        Number.isFinite(Number(item.lat)) &&
        Number.isFinite(Number(item.lng)) &&
        Number.isFinite(Number(next.lat)) &&
        Number.isFinite(Number(next.lng))
      ) {
        const dist = Math.max(0.2, haversineKm(Number(item.lat), Number(item.lng), Number(next.lat), Number(next.lng)));
        const mins = Math.max(5, Math.round((dist / 28) * 60));
        totalKm += dist;
        return {
          ...item,
          transitToNext: {
            mode: dist <= 1.2 ? 'WALKING' : 'DRIVING',
            distanceKm: dist,
            durationMinutes: mins,
          },
        };
      }
      return item;
    });

    return {
      ...day,
      dayNumber: day.dayNumber || dIdx + 1,
      title: day.title || `Day ${day.dayNumber || dIdx + 1} · ${cityName}`,
      distanceKm: Number(day.distanceKm || totalKm.toFixed(1)),
      items: enrichedItems,
    };
  });
}

export default function TripWizardModal({ visible, onClose, onCreated }: Props) {
  const {
    spots,
    cities,
    isSearchingCities,
    searchGlobalCities,
    searchCitySpots,
    generateMultiAgentPlan,
    isLoadingSpots,
  } = usePlacesStore();
  const createTrip = useItineraryStore((s) => s.createTrip);

  const [step, setStep] = useState(1);
  const [city, setCity] = useState('Da Nang');
  const [cityCountry, setCityCountry] = useState('Vietnam');
  const [cityCoords, setCityCoords] = useState<{ lat: number; lng: number } | null>({
    lat: 16.0544,
    lng: 108.2022,
  });
  const [citySuggestions, setCitySuggestions] = useState<GlobalCity[]>([]);
  const [showCityDropdown, setShowCityDropdown] = useState(false);
  const [tripName, setTripName] = useState('');
  const [daysCount, setDaysCount] = useState(3);
  const [startDate, setStartDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 10);
    return d.toISOString().slice(0, 10);
  });
  const [stayMode, setStayMode] = useState<'skip' | 'hotel'>('skip');
  const [hotelName, setHotelName] = useState('');
  const [pace, setPace] = useState<'RELAXED' | 'BALANCED' | 'PACKED'>('BALANCED');
  const [travelMode, setTravelMode] = useState<'solo' | 'group'>('group');
  const [travelers, setTravelers] = useState(2);
  const [budgetPerPerson, setBudgetPerPerson] = useState(3000000);
  const [vibes, setVibes] = useState<string[]>(['Culture', 'Food']);
  const [anchorText, setAnchorText] = useState('');
  const [selectedSpots, setSelectedSpots] = useState<DiscoveredSpot[]>([]);
  const [wizardError, setWizardError] = useState<string | null>(null);

  // Sync live global city suggestions whenever user types in Step 1
  useEffect(() => {
    if (!visible || step !== 1) return undefined;
    const q = city.trim();
    if (!q) {
      Promise.resolve(searchGlobalCities('')).then((list) => {
        if (Array.isArray(list)) setCitySuggestions(list);
      });
      return undefined;
    }

    const run = () => {
      Promise.resolve(searchGlobalCities(q)).then((list) => {
        if (Array.isArray(list)) setCitySuggestions(list);
      });
    };

    if (import.meta.env.MODE === 'test') {
      run();
      return undefined;
    }

    const timer = window.setTimeout(run, 240);
    return () => window.clearTimeout(timer);
  }, [city, visible, step, searchGlobalCities]);

  if (!visible) return null;

  const displayedCities = citySuggestions.length > 0 ? citySuggestions : cities;

  const handleSelectGlobalCity = (item: GlobalCity) => {
    setCity(item.name);
    setCityCountry(item.country || 'International');
    if (Number.isFinite(item.lat) && Number.isFinite(item.lng)) {
      setCityCoords({ lat: item.lat, lng: item.lng });
    } else {
      setCityCoords(null);
    }
    setSelectedSpots([]);
    setShowCityDropdown(false);
  };

  const toggleVibe = (id: string) => {
    setVibes((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleSpot = (spot: DiscoveredSpot) => {
    setSelectedSpots((prev) =>
      prev.some((s) => s.id === spot.id) ? prev.filter((s) => s.id !== spot.id) : [...prev, spot]
    );
  };

  const handleGoStep4 = () => {
    setStep(4);
    if (city.trim()) searchCitySpots(city.trim());
  };

  const handleGenerate = async () => {
    const cleanCity = city.trim() || 'Da Nang';
    const parsedAnchors = parseAnchorPointsText(anchorText);
    const stayInfo =
      stayMode === 'hotel' && hotelName.trim() ? { name: hotelName.trim() } : null;

    setWizardError(null);
    onClose();

    const aiRes = await generateMultiAgentPlan({
      city: cleanCity,
      daysCount,
      budgetPerPerson,
      travelMode,
      travelersCount: travelMode === 'solo' ? 1 : Math.max(1, travelers),
      tripPace: pace,
      vibes: vibes.length > 0 ? vibes : ['Sights', 'Food'],
      startDate,
      stayInfo,
      selectedSpots,
      anchorPoints: parsedAnchors,
      cityCoords,
    });

    const endObj = new Date(startDate);
    endObj.setDate(endObj.getDate() + Math.max(0, daysCount - 1));

    const fallbackStopsSource = selectedSpots.length > 0 ? selectedSpots : spots;
    const rawDays: TripDay[] =
      aiRes?.days && aiRes.days.length > 0
        ? aiRes.days
        : Array.from({ length: daysCount }, (_, dIdx) => ({
            dayNumber: dIdx + 1,
            title: `Day ${dIdx + 1} · ${cleanCity} Highlights`,
            items: fallbackStopsSource
              .filter((_, sIdx) => sIdx % daysCount === dIdx)
              .map((s) => ({
                id: s.id,
                name: s.name,
                category: s.category || 'Attraction',
                lat: s.lat ?? s.coordinates?.lat,
                lng: s.lng ?? s.coordinates?.lng,
                coordinates:
                  s.coordinates ||
                  (s.lat !== undefined && s.lng !== undefined ? { lat: s.lat, lng: s.lng } : undefined),
                address: s.address || cleanCity,
              })),
          }));

    const hydratedDays = hydrateDaysForMapAndDb(rawDays, cleanCity);

    const created = await createTrip({
      title: tripName.trim() || aiRes?.tripTitle || `${cleanCity} ${daysCount}-Day AI Trip`,
      destinationCity: cleanCity,
      country: cityCountry,
      startDate,
      endDate: endObj.toISOString().slice(0, 10),
      daysCount,
      tripPace: pace,
      travelMode,
      travelersCount: travelMode === 'solo' ? 1 : Math.max(1, travelers),
      budgetPerPerson,
      budget: {
        total: budgetPerPerson * (travelMode === 'solo' ? 1 : Math.max(1, travelers)),
        currency: 'VND',
      },
      days: hydratedDays,
      aiAgentMeta: aiRes?.aiAgentMeta || { source: aiRes?.source || 'MULTI_AGENT_AI' },
    });

    if (created) {
      onCreated?.(created);
    } else {
      setWizardError('Could not save itinerary. Please try again.');
    }
  };

  return (
    <div
      data-testid="web-trip-wizard-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto nx-card p-6 space-y-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-wider text-[#0B7A75]">
              5-Step AI Trip Wizard · Worldwide Coverage
            </p>
            <h2 className="text-xl font-extrabold">Build a Multi-Agent Itinerary</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 dark:bg-[#2A2D35] flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {wizardError && (
          <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs font-bold text-rose-700 dark:text-rose-300">
            {wizardError}
          </div>
        )}

        {/* Step Indicator */}
        <div className="grid grid-cols-5 gap-1.5 text-[10px] font-extrabold">
          {['1. Destination', '2. Stay', '3. Pace & Squad', '4. Spots', '5. Launch'].map(
            (label, idx) => {
              const num = idx + 1;
              return (
                <button
                  key={label}
                  type="button"
                  onClick={() => (num === 4 ? handleGoStep4() : setStep(num))}
                  className={`py-2 rounded-xl border transition ${
                    step === num
                      ? 'bg-[#0E1B2C] text-white border-[#0E1B2C] dark:bg-white dark:text-[#0E1B2C]'
                      : step > num
                      ? 'bg-emerald-50 dark:bg-emerald-950/30 text-[#0B7A75] border-emerald-200'
                      : 'bg-[#F5F6F2] dark:bg-[#121316] text-slate-400 border-transparent'
                  }`}
                >
                  {label}
                </button>
              );
            }
          )}
        </div>

        {step === 1 && (
          <div className="space-y-3.5">
            <div className="relative">
              <label className="block text-xs font-bold mb-1 flex items-center gap-1">
                <Globe className="w-3.5 h-3.5 text-[#0B7A75]" /> Destination City (Any place worldwide)
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  data-testid="web-city-search-input"
                  value={city}
                  onFocus={() => setShowCityDropdown(true)}
                  onChange={(e) => {
                    setCity(e.target.value);
                    setCityCoords(null);
                    setShowCityDropdown(true);
                  }}
                  placeholder="Search any city worldwide (Da Nang, Reykjavik, Lisbon, Bali, Cusco...)"
                  className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] text-sm font-bold"
                />
              </div>

              {(showCityDropdown || displayedCities.length > 0) && (
                <div className="mt-2 rounded-2xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-white dark:bg-[#16181D] max-h-48 overflow-y-auto divide-y divide-slate-100 dark:divide-[#262932]">
                  {isSearchingCities && (
                    <div className="px-3.5 py-2.5 text-xs text-slate-500">
                      Searching global destinations...
                    </div>
                  )}
                  {displayedCities.slice(0, 8).map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      data-testid={`web-city-option-${c.name}`}
                      onClick={() => handleSelectGlobalCity(c)}
                      className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-[#1E222B] flex items-center justify-between gap-2 transition"
                    >
                      <div className="min-w-0 flex items-center gap-2.5">
                        <span className="text-base">{c.flag || '🌍'}</span>
                        <div className="min-w-0">
                          <div className="text-xs font-extrabold truncate">{c.name}</div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {[c.region, c.country].filter(Boolean).join(', ')}
                          </div>
                        </div>
                      </div>
                      <span className="text-[10px] font-mono text-[#0B7A75] shrink-0">
                        {Number.isFinite(c.lat) ? `${c.lat.toFixed(1)}, ${c.lng.toFixed(1)}` : 'Global'}
                      </span>
                    </button>
                  ))}
                  {city.trim().length >= 2 &&
                    !displayedCities.some(
                      (c) => c.name.toLowerCase() === city.trim().toLowerCase()
                    ) && (
                      <button
                        type="button"
                        data-testid="web-city-custom-option"
                        onClick={() =>
                          handleSelectGlobalCity({
                            id: `custom-${city.trim().toLowerCase()}`,
                            name: city.trim(),
                            country: 'Worldwide',
                            countryCode: 'GL',
                            flag: '🌍',
                            lat: Number.NaN,
                            lng: Number.NaN,
                          })
                        }
                        className="w-full px-3.5 py-2.5 text-left hover:bg-emerald-50/50 dark:hover:bg-emerald-950/20 flex items-center gap-2 text-xs font-extrabold text-[#0B7A75]"
                      >
                        <MapPin className="w-3.5 h-3.5 shrink-0" />
                        <span>Plan trip for &ldquo;{city.trim()}&rdquo; (Global AI Discovery)</span>
                      </button>
                    )}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold mb-1 flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-[#0B7A75]" /> Start Date
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">Duration (Days)</label>
                <select
                  value={daysCount}
                  onChange={(e) => setDaysCount(Number(e.target.value))}
                  className="w-full h-11 px-3 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] text-xs font-bold"
                >
                  {[1, 2, 3, 4, 5, 6, 7, 10, 14].map((d) => (
                    <option key={d} value={d}>
                      {d} {d === 1 ? 'Day' : 'Days'}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold mb-1">Custom Trip Title (Optional)</label>
              <input
                type="text"
                value={tripName}
                onChange={(e) => setTripName(e.target.value)}
                placeholder="e.g. Summer Coast Squad 2027"
                className="w-full h-10 px-3.5 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] text-xs"
              />
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setStayMode('skip')}
                className={`p-4 rounded-xl border text-left ${
                  stayMode === 'skip'
                    ? 'border-[#0B7A75] bg-emerald-50/40 dark:bg-emerald-950/20'
                    : 'border-[#E3E6E0] dark:border-[#2A2D35]'
                }`}
              >
                <div className="text-xs font-extrabold">Start from City Center</div>
                <div className="text-[11px] text-slate-500 mt-0.5">Skip hotel base hub for now</div>
              </button>
              <button
                type="button"
                onClick={() => setStayMode('hotel')}
                className={`p-4 rounded-xl border text-left ${
                  stayMode === 'hotel'
                    ? 'border-[#0B7A75] bg-emerald-50/40 dark:bg-emerald-950/20'
                    : 'border-[#E3E6E0] dark:border-[#2A2D35]'
                }`}
              >
                <div className="text-xs font-extrabold flex items-center gap-1">
                  <Building2 className="w-3.5 h-3.5 text-[#0B7A75]" /> Pin Base Hotel
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">Closed-loop from your hotel</div>
              </button>
            </div>
            {stayMode === 'hotel' && (
              <input
                type="text"
                value={hotelName}
                onChange={(e) => setHotelName(e.target.value)}
                placeholder={`Hotel name in ${city} (e.g. Grand Central Hotel)`}
                className="w-full h-11 px-3.5 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] text-sm"
              />
            )}
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold mb-1.5 flex items-center gap-1">
                  <Users className="w-3.5 h-3.5 text-[#0B7A75]" /> Travel Style
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['solo', 'group'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => {
                        setTravelMode(m);
                        if (m === 'solo') setTravelers(1);
                        else if (travelers < 2) setTravelers(2);
                      }}
                      className={`py-2 rounded-xl border text-xs font-extrabold capitalize ${
                        travelMode === m
                          ? 'border-[#0B7A75] bg-emerald-50/50 dark:bg-emerald-950/30 text-[#0B7A75]'
                          : 'border-[#E3E6E0] dark:border-[#2A2D35]'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold mb-1.5 flex items-center gap-1">
                  <Wallet className="w-3.5 h-3.5 text-[#0B7A75]" /> Budget / Person (VND)
                </label>
                <input
                  type="number"
                  min={500000}
                  step={500000}
                  value={budgetPerPerson}
                  onChange={(e) => setBudgetPerPerson(Math.max(0, Number(e.target.value)))}
                  className="w-full h-9 px-3 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] text-xs font-bold"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold mb-2 flex items-center gap-1">
                <Gauge className="w-3.5 h-3.5 text-[#0B7A75]" /> Trip Pace
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(['RELAXED', 'BALANCED', 'PACKED'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPace(p)}
                    className={`p-2.5 rounded-xl border text-center text-xs font-extrabold ${
                      pace === p
                        ? 'border-[#0B7A75] bg-emerald-50/50 dark:bg-emerald-950/30 text-[#0B7A75]'
                        : 'border-[#E3E6E0] dark:border-[#2A2D35]'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold mb-2">Interests &amp; Vibes</label>
              <div className="flex flex-wrap gap-1.5">
                {VIBE_OPTIONS.map((v) => {
                  const active = vibes.includes(v.id);
                  return (
                    <button
                      key={v.id}
                      type="button"
                      data-testid={`web-vibe-chip-${v.id}`}
                      onClick={() => toggleVibe(v.id)}
                      className={`px-3 py-1.5 rounded-full text-xs font-bold border transition ${
                        active
                          ? 'bg-[#0E1B2C] text-white border-[#0E1B2C] dark:bg-white dark:text-[#0E1B2C]'
                          : 'bg-[#F5F6F2] dark:bg-[#121316] border-[#E3E6E0] dark:border-[#2A2D35] text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {v.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold mb-1">Travelers</label>
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={travelers}
                  onChange={(e) => setTravelers(Math.max(1, Number(e.target.value)))}
                  className="w-full h-10 px-3 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">Fixed Anchor Points (optional)</label>
                <input
                  type="text"
                  value={anchorText}
                  onChange={(e) => setAnchorText(e.target.value)}
                  placeholder="e.g. Check-in 14:00, Dragon Bridge 20:00"
                  className="w-full h-10 px-3 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] text-xs"
                />
              </div>
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-3">
            <p className="text-xs text-slate-500">
              Select optional must-include spots in <strong>{city}</strong> (our 5-Agent Scout will discover real GPS landmarks automatically).
            </p>
            {isLoadingSpots ? (
              <div className="py-6 text-center text-xs text-slate-500">
                Discovering real places in {city}...
              </div>
            ) : spots.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500">
                No pre-loaded list yet — our Open-World AI Scout will discover top landmarks in <strong>{city}</strong> on launch.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto">
                {spots.map((spot) => {
                  const picked = selectedSpots.some((s) => s.id === spot.id);
                  return (
                    <button
                      key={spot.id}
                      type="button"
                      onClick={() => toggleSpot(spot)}
                      className={`p-3 rounded-xl border text-left flex items-center justify-between ${
                        picked
                          ? 'border-[#0B7A75] bg-emerald-50/40 dark:bg-emerald-950/20'
                          : 'border-[#E3E6E0] dark:border-[#2A2D35]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold truncate">{spot.name}</div>
                        <div className="text-[10px] text-slate-500">
                          {spot.category || 'Attraction'}
                          {spot.rating ? ` · ★ ${spot.rating}` : ''}
                        </div>
                      </div>
                      {picked && <Check className="w-4 h-4 text-[#0B7A75] shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {step === 5 && (
          <div className="rounded-2xl bg-[#F5F6F2] dark:bg-[#121316] p-4 space-y-2 text-xs">
            <div className="font-extrabold text-sm">
              {tripName || `${city} ${daysCount}-Day AI Trip`}
            </div>
            <div>
              Destination: <strong>{city}</strong> ({cityCountry}) · {daysCount} days starting{' '}
              {startDate}
            </div>
            <div>
              Pace: <strong>{pace}</strong> · Travelers:{' '}
              <strong>
                {travelMode === 'solo' ? 1 : travelers} ({travelMode})
              </strong>{' '}
              · Vibes: <strong>{vibes.join(', ') || 'Sights, Food'}</strong>
            </div>
            <div>
              Base Hub:{' '}
              <strong>{stayMode === 'hotel' && hotelName ? hotelName : `${city} City Center`}</strong>
            </div>
            <div>
              Must-Include Spots: <strong>{selectedSpots.length}</strong>
            </div>
          </div>
        )}

        <div className="flex items-center justify-between pt-3 border-t border-[#E3E6E0] dark:border-[#2A2D35]">
          <button
            type="button"
            onClick={() => (step > 1 ? setStep((s) => s - 1) : onClose())}
            className="px-4 h-10 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] text-xs font-bold"
          >
            {step > 1 ? 'Back' : 'Cancel'}
          </button>
          {step < 5 ? (
            <button
              type="button"
              onClick={() => (step === 3 ? handleGoStep4() : setStep((s) => s + 1))}
              className="px-5 h-10 rounded-xl bg-[#0E1B2C] dark:bg-white text-white dark:text-[#0E1B2C] text-xs font-extrabold"
            >
              Next Step
            </button>
          ) : (
            <button
              type="button"
              onClick={handleGenerate}
              className="px-5 h-10 rounded-xl bg-[#0B7A75] hover:bg-[#096460] text-white text-xs font-extrabold inline-flex items-center gap-1.5"
            >
              <Sparkles className="w-4 h-4" />
              <span>Generate with 5-Agent AI</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
