import React, { useState } from 'react';
import { X, Sparkles, MapPin, Calendar, Building2, Gauge, Check } from 'lucide-react';
import { DiscoveredSpot, usePlacesStore } from '../../stores/places.store';
import { TripItinerary, useItineraryStore } from '../../stores/itinerary.store';

interface Props {
  visible: boolean;
  onClose: () => void;
  onCreated?: (trip: TripItinerary) => void;
}

export default function TripWizardModal({ visible, onClose, onCreated }: Props) {
  const { spots, searchCitySpots, generateMultiAgentPlan, isLoadingSpots } = usePlacesStore();
  const createTrip = useItineraryStore((s) => s.createTrip);

  const [step, setStep] = useState(1);
  const [city, setCity] = useState('Da Nang');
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
  const [travelers, setTravelers] = useState(2);
  const [anchorText, setAnchorText] = useState('');
  const [selectedSpots, setSelectedSpots] = useState<DiscoveredSpot[]>([]);

  if (!visible) return null;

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
    const anchors = anchorText
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean);
    const stayInfo =
      stayMode === 'hotel' && hotelName.trim() ? { name: hotelName.trim() } : null;

    onClose();
    const aiRes = await generateMultiAgentPlan({
      city: city.trim() || 'Da Nang',
      days: daysCount,
      tripPace: pace,
      travelersCount: travelers,
      startDate,
      stayInfo,
      selectedSpots,
      anchorPoints: anchors,
    });

    const endObj = new Date(startDate);
    endObj.setDate(endObj.getDate() + Math.max(1, daysCount - 1));

    const created = await createTrip({
      title: tripName.trim() || `${city.trim()} ${daysCount}-Day AI Trip`,
      destinationCity: city.trim() || 'Da Nang',
      startDate,
      endDate: endObj.toISOString().slice(0, 10),
      tripPace: pace,
      days: aiRes?.days?.length
        ? aiRes.days
        : [
            {
              dayNumber: 1,
              title: `${city} Highlights`,
              items: selectedSpots.map((s) => ({
                id: s.id,
                name: s.name,
                category: s.category || 'Attraction',
                coordinates: s.coordinates,
              })),
            },
          ],
      aiAgentMeta: aiRes?.aiAgentMeta || { source: aiRes?.source || 'MULTI_AGENT_AI' },
    });

    if (created) onCreated?.(created);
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
              5-Step AI Trip Wizard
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

        {/* Step Indicator */}
        <div className="grid grid-cols-5 gap-1.5 text-[10px] font-extrabold">
          {['1. City', '2. Stay', '3. Pace', '4. Spots', '5. Launch'].map((label, idx) => {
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
          })}
        </div>

        {step === 1 && (
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-bold mb-1 flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-[#0B7A75]" /> Destination City
              </label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Da Nang, Tokyo, Paris, Zurich..."
                className="w-full h-11 px-3.5 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] text-sm font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">Custom Trip Name (Optional)</label>
              <input
                type="text"
                value={tripName}
                onChange={(e) => setTripName(e.target.value)}
                placeholder="e.g. Summer Coast Squad 2027"
                className="w-full h-11 px-3.5 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] text-sm"
              />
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
                  {[1, 2, 3, 4, 5, 7].map((d) => (
                    <option key={d} value={d}>
                      {d} {d === 1 ? 'Day' : 'Days'}
                    </option>
                  ))}
                </select>
              </div>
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
                placeholder="Hotel name (e.g. InterContinental Danang)"
                className="w-full h-11 px-3.5 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] text-sm"
              />
            )}
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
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
                    className={`p-3 rounded-xl border text-center text-xs font-extrabold ${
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
                <label className="block text-xs font-bold mb-1">Fixed Anchor Points (comma-separated)</label>
                <input
                  type="text"
                  value={anchorText}
                  onChange={(e) => setAnchorText(e.target.value)}
                  placeholder="e.g. Dragon Bridge 20:00"
                  className="w-full h-10 px-3 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] text-xs"
                />
              </div>
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-3">
            <p className="text-xs text-slate-500">
              Select optional must-include spots in <strong>{city}</strong> (our Scout Agent will discover &amp; rank additional landmarks automatically).
            </p>
            {isLoadingSpots ? (
              <div className="py-6 text-center text-xs text-slate-500">Discovering spots...</div>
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
                        <div className="text-[10px] text-slate-500">{spot.category || 'Attraction'}</div>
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
            <div className="font-extrabold text-sm">{tripName || `${city} ${daysCount}-Day AI Trip`}</div>
            <div>Destination: <strong>{city}</strong> · {daysCount} days starting {startDate}</div>
            <div>Pace: <strong>{pace}</strong> · Travelers: <strong>{travelers}</strong></div>
            <div>Base Hub: <strong>{stayMode === 'hotel' && hotelName ? hotelName : `${city} City Center`}</strong></div>
            <div>Must-Include Spots: <strong>{selectedSpots.length}</strong></div>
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
