import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Shield,
  Clock,
  ArrowLeftRight,
  RotateCcw,
  CheckCircle2,
  Circle,
  Camera,
  Eye,
  MapPin,
} from 'lucide-react';
import { StopItem, useItineraryStore } from '../../stores/itinerary.store';
import { useMemoryStore } from '../../stores/memory.store';
import { useAuthStore } from '../../stores/auth.store';
import { joinTripRoom, leaveTripRoom, subscribeSocketEvent } from '../../realtime/socket';
import MapboxRouteMap from '../../components/map/MapboxRouteMap';
import SwapStopModal from '../../components/plan/SwapStopModal';
import StopDetailModal from '../../components/plan/StopDetailModal';
import TripPrivacyConsentModal from '../../components/plan/TripPrivacyConsentModal';
import ExpensesTab from '../../components/plan/ExpensesTab';
import SquadChatTab from '../../components/plan/SquadChatTab';
import ManageTab from '../../components/plan/ManageTab';

type SubTab = 'itinerary' | 'expenses' | 'chat' | 'manage';

export default function PlanDetailPage() {
  const { tripId = '' } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const authUser = useAuthStore((s) => s.user);
  const {
    selectedTrip,
    trips,
    lastUndoSnapshot,
    selectTrip,
    toggleStopCompleted,
    undoLastStopEdit,
  } = useItineraryStore();
  const { memoriesByTrip, fetchTripMemories } = useMemoryStore();

  const trip = useMemo(() => {
    if (selectedTrip && (!tripId || selectedTrip.id === tripId)) return selectedTrip;
    return trips.find((t) => t.id === tripId) || selectedTrip;
  }, [selectedTrip, trips, tripId]);

  const initialTab = (searchParams.get('tab') as SubTab) || 'itinerary';
  const [activeTab, setActiveTab] = useState<SubTab>(
    ['itinerary', 'expenses', 'chat', 'manage'].includes(initialTab) ? initialTab : 'itinerary'
  );
  const [selectedDayNumber, setSelectedDayNumber] = useState(1);
  const [itineraryViewMode, setItineraryViewMode] = useState<'split' | 'map'>('split');
  const [userGpsLocation, setUserGpsLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsStatus, setGpsStatus] = useState<'idle' | 'locating' | 'active' | 'denied' | 'unavailable'>('idle');
  const [swapTarget, setSwapTarget] = useState<{ stop: StopItem; dayNumber: number } | null>(null);
  const [detailTarget, setDetailTarget] = useState<{ stop: StopItem; dayNumber: number } | null>(
    null
  );
  const [privacyOpen, setPrivacyOpen] = useState(false);

  useEffect(() => {
    const paramTab = searchParams.get('tab') as SubTab | null;
    if (paramTab && ['itinerary', 'expenses', 'chat', 'manage'].includes(paramTab)) {
      setActiveTab(paramTab);
    }
  }, [searchParams]);

  useEffect(() => {
    if (!tripId) return undefined;
    selectTrip(tripId);
    fetchTripMemories(tripId);
    joinTripRoom(tripId);
    const unsub = subscribeSocketEvent('trip:updated', (evt) => {
      const payload = evt as { tripId?: string };
      if (payload?.tripId === tripId) {
        selectTrip(tripId);
        fetchTripMemories(tripId);
      }
    });
    return () => {
      leaveTripRoom(tripId);
      unsub();
    };
  }, [tripId, selectTrip, fetchTripMemories]);

  const requestGpsLocation = React.useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsStatus('unavailable');
      return;
    }
    setGpsStatus('locating');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (Number.isFinite(pos.coords.latitude) && Number.isFinite(pos.coords.longitude)) {
          setUserGpsLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
          setGpsStatus('active');
        }
      },
      (err) => {
        setGpsStatus(err?.code === 1 ? 'denied' : 'unavailable');
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 15000 }
    );
  }, []);

  // Live GPS tracking (initial fix + watchPosition) for synchronized GPS -> Next Stop routing
  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return undefined;
    requestGpsLocation();
    let watchId: number | null = null;
    if (typeof navigator.geolocation.watchPosition === 'function') {
      watchId = navigator.geolocation.watchPosition(
        (pos) => {
          if (Number.isFinite(pos.coords.latitude) && Number.isFinite(pos.coords.longitude)) {
            setUserGpsLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
            setGpsStatus('active');
          }
        },
        () => {},
        { enableHighAccuracy: false, maximumAge: 20000, timeout: 10000 }
      );
    }
    return () => {
      if (watchId !== null && typeof navigator.geolocation.clearWatch === 'function') {
        navigator.geolocation.clearWatch(watchId);
      }
    };
  }, [requestGpsLocation]);

  if (!trip) {
    return (
      <div className="nx-card p-8 text-center space-y-3">
        <h2 className="text-lg font-extrabold">Itinerary not found</h2>
        <button
          type="button"
          onClick={() => navigate('/plan')}
          className="px-4 h-10 rounded-xl bg-[#0E1B2C] text-white text-xs font-extrabold"
        >
          Back to Plans
        </button>
      </div>
    );
  }

  const authEmail = String(authUser?.email || '').toLowerCase();
  const myCollab = (trip.collaborators || []).find(
    (c) =>
      (authUser?.id && String(c.userId) === String(authUser.id)) ||
      (authEmail && c.email && String(c.email).toLowerCase() === authEmail)
  );
  const myRole = String(myCollab?.role || '').toUpperCase();
  const isOwnerSelf =
    Boolean(authUser?.id && trip.ownerId && String(trip.ownerId) === String(authUser.id)) ||
    myRole === 'OWNER';
  const isViewerReadOnly = myRole === 'VIEWER' && !isOwnerSelf;
  const tripMemories = memoriesByTrip[trip.id] || [];
  const activeDay =
    trip.days.find((d) => d.dayNumber === selectedDayNumber) || trip.days[0];

  const switchTab = (next: SubTab) => {
    setActiveTab(next);
    setSearchParams(next === 'itinerary' ? {} : { tab: next }, { replace: true });
  };

  return (
    <div className="space-y-5">
      {/* Minimalist Plan Details Header (STRICTLY NO RED DELETE BUTTON!) */}
      <div className="nx-card p-4 lg:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => navigate('/plan')}
            className="w-9 h-9 rounded-full bg-[#F5F6F2] dark:bg-[#121316] border border-[#E3E6E0] dark:border-[#2A2D35] flex items-center justify-center shrink-0 hover:border-[#0B7A75]"
            aria-label="Back to Plan Hub"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg lg:text-xl font-extrabold truncate">{trip.title}</h1>
              {isViewerReadOnly && (
                <span className="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200 text-[10px] font-extrabold inline-flex items-center gap-1">
                  <Eye className="w-3 h-3" /> View Only
                </span>
              )}
            </div>
            <p className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-[#0B7A75]" /> {trip.destinationCity} ·{' '}
              {trip.days.length} Days · {trip.tripPace || 'BALANCED'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {!isViewerReadOnly && (
            <button
              type="button"
              data-testid="web-plan-privacy-btn"
              onClick={() => setPrivacyOpen(true)}
              className="h-9 px-3.5 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] text-xs font-extrabold inline-flex items-center gap-1.5 hover:border-[#0B7A75]"
            >
              <Shield className="w-4 h-4 text-[#0B7A75]" />
              <span>Privacy &amp; Share</span>
            </button>
          )}
        </div>
      </div>

      {/* 4 Inner Workspace Tabs */}
      <div className="inline-flex rounded-2xl bg-white dark:bg-[#1C1D21] p-1 border border-[#E3E6E0] dark:border-[#2A2D35] overflow-x-auto max-w-full">
        {(
          [
            { id: 'itinerary', label: 'Itinerary' },
            { id: 'expenses', label: 'Expenses' },
            { id: 'chat', label: 'Chat' },
            { id: 'manage', label: 'Manage' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            data-testid={`web-plan-subtab-${t.id}`}
            onClick={() => switchTab(t.id)}
            className={`px-4 py-2 rounded-xl text-xs font-extrabold transition whitespace-nowrap ${
              activeTab === t.id
                ? 'bg-[#0E1B2C] text-white dark:bg-white dark:text-[#0E1B2C]'
                : 'text-slate-500 hover:text-[#0E1B2C] dark:hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: ITINERARY (Split View or Pure Map-Only View) */}
      {activeTab === 'itinerary' && (
        <div className="space-y-4">
          {/* Top Bar: Day 1 / Day 2 Pills (NO All Days) + List/Map Mode Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {trip.days.map((d) => (
                <button
                  key={d.dayNumber}
                  type="button"
                  onClick={() => setSelectedDayNumber(d.dayNumber)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-extrabold whitespace-nowrap border transition ${
                    (activeDay?.dayNumber || 1) === d.dayNumber
                      ? 'bg-[#0E1B2C] text-white border-[#0E1B2C] dark:bg-white dark:text-[#0E1B2C]'
                      : 'bg-white dark:bg-[#1C1D21] border-[#E3E6E0] dark:border-[#2A2D35] text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Day {d.dayNumber}
                </button>
              ))}
            </div>

            <div className="inline-flex rounded-full bg-white dark:bg-[#1C1D21] p-1 border border-[#E3E6E0] dark:border-[#2A2D35]">
              <button
                type="button"
                data-testid="web-itinerary-view-list"
                onClick={() => setItineraryViewMode('split')}
                className={`px-3.5 py-1 rounded-full text-xs font-extrabold transition ${
                  itineraryViewMode === 'split'
                    ? 'bg-[#0E1B2C] text-white dark:bg-white dark:text-[#0E1B2C]'
                    : 'text-slate-500'
                }`}
              >
                List
              </button>
              <button
                type="button"
                data-testid="web-itinerary-view-map"
                onClick={() => setItineraryViewMode('map')}
                className={`px-3.5 py-1 rounded-full text-xs font-extrabold transition ${
                  itineraryViewMode === 'map'
                    ? 'bg-[#0E1B2C] text-white dark:bg-white dark:text-[#0E1B2C]'
                    : 'text-slate-500'
                }`}
              >
                Map
              </button>
            </div>
          </div>

          {itineraryViewMode === 'map' ? (
            <MapboxRouteMap
              days={trip.days}
              selectedDayNumber={activeDay?.dayNumber || 1}
              destinationCity={trip.destinationCity}
              userLocation={userGpsLocation}
              gpsStatus={gpsStatus}
              onRequestGps={requestGpsLocation}
              fullHeight={true}
              onSelectStop={(stop, dayNumber) => setDetailTarget({ stop, dayNumber })}
            />
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Left Column: Undo + Timeline Cards */}
              <div className="lg:col-span-5 space-y-4">
                {/* Undo Direct Edit Bar */}
                {lastUndoSnapshot && !isViewerReadOnly && (
                  <div className="rounded-xl bg-[#0E1B2C] text-white px-4 py-2.5 flex items-center justify-between text-xs font-bold">
                    <span>Route updated &amp; re-optimized.</span>
                    <button
                      type="button"
                      data-testid="web-stop-undo-btn"
                      onClick={() => undoLastStopEdit()}
                      className="px-2.5 py-1 rounded-lg bg-[#0B7A75] text-white font-extrabold inline-flex items-center gap-1"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Undo
                    </button>
                  </div>
                )}

                {/* Stops List */}
                <div className="space-y-3">
                  {(activeDay?.items || []).map((stop, idx) => {
                    const stopPhotos = tripMemories.filter(
                      (m) => m.stopId === stop.id || m.locationName === stop.name
                    );

                    return (
                      <div
                        key={stop.id}
                        className={`nx-card p-4 space-y-3 transition ${
                          stop.completed
                            ? 'opacity-70 border-slate-200 dark:border-slate-800'
                            : 'hover:border-[#0B7A75]/60'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            data-testid={`web-stop-card-${stop.id}`}
                            onClick={() =>
                              setDetailTarget({ stop, dayNumber: activeDay?.dayNumber || 1 })
                            }
                            className="flex items-start gap-3 text-left flex-1 min-w-0"
                          >
                            <div
                              className={`w-7 h-7 rounded-full font-mono text-xs font-black flex items-center justify-center shrink-0 mt-0.5 ${
                                stop.completed
                                  ? 'bg-slate-400 text-white'
                                  : 'bg-[#0E1B2C] text-white'
                              }`}
                            >
                              {idx + 1}
                            </div>
                            <div className="min-w-0">
                              <div
                                className={`text-sm font-extrabold leading-snug ${
                                  stop.completed ? 'line-through text-slate-400' : ''
                                }`}
                              >
                                {stop.name}
                              </div>
                              <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-slate-500 mt-0.5">
                                <span>{stop.category || 'Attraction'}</span>
                                {stop.startTime && (
                                  <span className="inline-flex items-center gap-1 font-mono">
                                    <Clock className="w-3 h-3 text-[#0B7A75]" /> {stop.startTime}
                                    {stop.endTime ? `–${stop.endTime}` : ''}
                                  </span>
                                )}
                              </div>
                            </div>
                          </button>

                          {!isViewerReadOnly && (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                data-testid={`web-swap-stop-btn-${stop.id}`}
                                onClick={() =>
                                  setSwapTarget({ stop, dayNumber: activeDay?.dayNumber || 1 })
                                }
                                className="px-2.5 py-1.5 rounded-lg bg-[#F5F6F2] dark:bg-[#121316] border border-[#E3E6E0] dark:border-[#2A2D35] text-[11px] font-extrabold inline-flex items-center gap-1 hover:border-[#0B7A75]"
                              >
                                <ArrowLeftRight className="w-3 h-3 text-[#0B7A75]" /> Swap
                              </button>
                              <button
                                type="button"
                                aria-label="Toggle stop completed"
                                onClick={() =>
                                  toggleStopCompleted(trip.id, activeDay?.dayNumber || 1, stop.id)
                                }
                                className="p-1.5 text-slate-400 hover:text-emerald-600"
                              >
                                {stop.completed ? (
                                  <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                                ) : (
                                  <Circle className="w-5 h-5" />
                                )}
                              </button>
                            </div>
                          )}
                        </div>

                        {/* Inline Check-In Photo Strip */}
                        {stopPhotos.length > 0 && (
                          <div className="flex items-center gap-2 pt-1">
                            {stopPhotos.slice(0, 4).map((p) => (
                              <img
                                key={p.id}
                                src={p.photoUri}
                                alt=""
                                className="w-11 h-11 rounded-lg object-cover border border-[#E3E6E0] dark:border-[#2A2D35]"
                              />
                            ))}
                            <span className="text-[11px] font-bold text-[#0B7A75] inline-flex items-center gap-1">
                              <Camera className="w-3 h-3" /> {stopPhotos.length}
                            </span>
                          </div>
                        )}

                        {stop.transitToNext && Number(stop.transitToNext.distanceKm) > 0 && (
                          <div className="pt-2 border-t border-dashed border-[#E3E6E0] dark:border-[#2A2D35] flex items-center justify-between text-[11px] font-bold text-slate-500">
                            <span>
                              Next leg · {Number(stop.transitToNext.distanceKm).toFixed(1)} km (
                              {stop.transitToNext.mode === 'WALKING' ? 'Walk' : 'Drive'})
                            </span>
                            <span className="font-mono text-[#0B7A75]">
                              ~{stop.transitToNext.durationMinutes || 10} min
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Right Column: Sticky Mapbox GL v3 Route Map */}
              <div className="lg:col-span-7 lg:sticky lg:top-6">
                <MapboxRouteMap
                  days={trip.days}
                  selectedDayNumber={activeDay?.dayNumber || 1}
                  destinationCity={trip.destinationCity}
                  userLocation={userGpsLocation}
                  gpsStatus={gpsStatus}
                  onRequestGps={requestGpsLocation}
                  onSelectStop={(stop, dayNumber) => setDetailTarget({ stop, dayNumber })}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {activeTab === 'expenses' && (
        <ExpensesTab trip={trip} isViewerReadOnly={isViewerReadOnly} />
      )}
      {activeTab === 'chat' && <SquadChatTab trip={trip} />}
      {activeTab === 'manage' && (
        <ManageTab
          trip={trip}
          isViewerReadOnly={isViewerReadOnly}
          onTripDeletedOrLeft={() => navigate('/plan')}
        />
      )}

      {/* Modals */}
      <SwapStopModal
        visible={Boolean(swapTarget)}
        tripId={trip.id}
        dayNumber={swapTarget?.dayNumber || 1}
        stop={swapTarget?.stop || null}
        allDays={trip.days}
        onClose={() => setSwapTarget(null)}
      />

      <StopDetailModal
        visible={Boolean(detailTarget)}
        tripId={trip.id}
        dayNumber={detailTarget?.dayNumber || 1}
        stop={detailTarget?.stop || null}
        memories={tripMemories}
        isViewerReadOnly={isViewerReadOnly}
        onToggleComplete={
          detailTarget
            ? () => toggleStopCompleted(trip.id, detailTarget.dayNumber, detailTarget.stop.id)
            : undefined
        }
        onClose={() => setDetailTarget(null)}
      />

      <TripPrivacyConsentModal
        visible={privacyOpen}
        trip={trip}
        memories={tripMemories}
        onClose={() => setPrivacyOpen(false)}
      />
    </div>
  );
}
