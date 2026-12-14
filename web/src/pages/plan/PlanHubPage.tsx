import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Plus,
  WifiOff,
  Users,
  User,
  MapPin,
  KeyRound,
  Check,
  X,
  Trash2,
  Pencil,
  Lock,
} from 'lucide-react';
import { TripItinerary, useItineraryStore } from '../../stores/itinerary.store';
import { usePlacesStore } from '../../stores/places.store';
import { useAuthStore } from '../../stores/auth.store';
import TripWizardModal from '../../components/plan/TripWizardModal';
import MultiAgentLoadingOverlay from '../../components/plan/MultiAgentLoadingOverlay';

export default function PlanHubPage() {
  const navigate = useNavigate();
  const authUser = useAuthStore((s) => s.user);
  const {
    trips,
    pendingInvites,
    isLoading,
    isOfflineSnapshot,
    fetchTrips,
    joinByInviteCode,
    respondToInvite,
    updateTripMeta,
    deleteTrip,
    removeCollaborator,
  } = useItineraryStore();
  const { isPlanningAi, activePlanningCity } = usePlacesStore();

  const [tab, setTab] = useState<'ACTIVE' | 'HISTORY'>('ACTIVE');
  const [joinCode, setJoinCode] = useState('');
  const [joinMsg, setJoinMsg] = useState<string | null>(null);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [renamingTrip, setRenamingTrip] = useState<TripItinerary | null>(null);
  const [renameText, setRenameText] = useState('');
  const [deletingTrip, setDeletingTrip] = useState<TripItinerary | null>(null);
  const [leavingTrip, setLeavingTrip] = useState<TripItinerary | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    fetchTrips();
  }, [fetchTrips]);

  const activeTrips = useMemo(
    () => trips.filter((t) => String(t.status || 'ACTIVE').toUpperCase() !== 'COMPLETED'),
    [trips]
  );
  const historyTrips = useMemo(
    () => trips.filter((t) => String(t.status || 'ACTIVE').toUpperCase() === 'COMPLETED'),
    [trips]
  );
  const shownTrips = tab === 'ACTIVE' ? activeTrips : historyTrips;

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim()) return;
    setJoinMsg(null);
    const res = await joinByInviteCode(joinCode.trim());
    if (res) {
      setJoinCode('');
      setJoinMsg(
        res.pendingApproval
          ? `Join request sent for "${res.itinerary.title}"! Waiting for owner approval.`
          : `Joined "${res.itinerary.title}"!`
      );
    } else {
      setJoinMsg('Invalid or expired invite code.');
    }
  };

  const handleSaveRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamingTrip || !renameText.trim()) return;
    await updateTripMeta(renamingTrip.id, { title: renameText.trim() });
    setRenamingTrip(null);
  };

  const handleCopyInvite = (e: React.MouseEvent, tripId: string, inviteCode: string) => {
    e.stopPropagation();
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://nomadix.app';
    const link = `${origin}/join/${inviteCode}`;
    navigator.clipboard?.writeText?.(link).catch(() => {});
    setCopiedId(tripId);
    window.setTimeout(() => setCopiedId((cur) => (cur === tripId ? null : cur)), 2000);
  };

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <MultiAgentLoadingOverlay visible={isPlanningAi} city={activePlanningCity} />

      {/* Offline Read-Only Mode Banner */}
      {isOfflineSnapshot && (
        <div
          data-testid="web-offline-readonly-banner"
          className="rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800 px-4 py-3 flex items-center gap-2.5 text-xs font-bold text-amber-900 dark:text-amber-200"
        >
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>
            Offline Read-Only Mode — Showing your cached itineraries while connection is unavailable.
          </span>
        </div>
      )}

      {/* Clean Mobile-Style Header + Compact Actions */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            YOUR ITINERARIES
          </p>
          <h1 className="text-2xl font-black tracking-tight text-[#0E1B2C] dark:text-white">
            Plan
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <form onSubmit={handleJoinSubmit} className="flex items-center gap-1.5">
            <div className="relative">
              <KeyRound className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                data-testid="web-join-code-input"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value)}
                placeholder="Join code (nx...)"
                className="h-9 pl-8 pr-3 w-36 rounded-full border border-[#E3E6E0] dark:border-[#2A2D35] bg-white dark:bg-[#1C1D21] text-xs font-bold"
              />
            </div>
            <button
              type="submit"
              className="h-9 px-3.5 rounded-full border border-[#E3E6E0] dark:border-[#2A2D35] bg-white dark:bg-[#1C1D21] text-xs font-extrabold hover:border-[#0E1B2C]"
            >
              Join
            </button>
          </form>

          <button
            type="button"
            data-testid="web-new-plan-btn"
            onClick={() => setWizardOpen(true)}
            className="h-9 px-4 rounded-full bg-[#0E1B2C] hover:bg-[#16273E] dark:bg-white dark:text-[#0E1B2C] text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-sm"
          >
            <Plus className="w-4 h-4" />
            <span>New AI Plan</span>
          </button>
        </div>
      </div>

      {joinMsg && <div className="text-xs font-bold text-[#0B7A75] px-1">{joinMsg}</div>}

      {/* Pending Squad Invitations */}
      {pendingInvites.length > 0 && (
        <section className="nx-card p-4 space-y-3 border-emerald-500/30">
          <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#0B7A75]">
            Pending Squad Invitations ({pendingInvites.length})
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {pendingInvites.map((inv) => (
              <div
                key={inv.id}
                className="p-3.5 rounded-2xl bg-[#F5F6F2] dark:bg-[#121316] flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-sm font-extrabold truncate">{inv.title}</div>
                  <div className="text-[11px] text-slate-500">
                    {inv.destinationCity} · Invited by {inv.ownerName || 'Owner'} ({inv.role})
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => respondToInvite(inv.id, 'ACCEPTED')}
                    className="h-8 px-3 rounded-lg bg-[#0B7A75] text-white text-xs font-extrabold inline-flex items-center gap-1"
                  >
                    <Check className="w-3.5 h-3.5" /> Accept
                  </button>
                  <button
                    type="button"
                    onClick={() => respondToInvite(inv.id, 'DECLINED')}
                    className="h-8 px-2.5 rounded-lg bg-slate-200 dark:bg-[#2A2D35] text-xs font-bold"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Full-Width Rounded Active | History Capsule Bar (1:1 Mobile) */}
      <div className="grid grid-cols-2 rounded-full bg-white dark:bg-[#1C1D21] p-1 border border-[#E3E6E0] dark:border-[#2A2D35]">
        <button
          type="button"
          data-testid="web-plan-tab-active"
          onClick={() => setTab('ACTIVE')}
          className={`py-2.5 rounded-full text-xs font-extrabold transition ${
            tab === 'ACTIVE'
              ? 'bg-[#0E1B2C] text-white dark:bg-white dark:text-[#0E1B2C]'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          Active ({activeTrips.length})
        </button>
        <button
          type="button"
          data-testid="web-plan-tab-history"
          onClick={() => setTab('HISTORY')}
          className={`py-2.5 rounded-full text-xs font-extrabold transition ${
            tab === 'HISTORY'
              ? 'bg-[#0E1B2C] text-white dark:bg-white dark:text-[#0E1B2C]'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          History ({historyTrips.length})
        </button>
      </div>

      {/* Perforated Midnight Navy Squad Boarding Pass Cards (1:1 Mobile TripCardHero) */}
      {isLoading && shownTrips.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2].map((n) => (
            <div key={n} className="nx-card h-56 animate-pulse bg-slate-100 dark:bg-[#1C1D21]" />
          ))}
        </div>
      ) : shownTrips.length === 0 ? (
        <div className="nx-card p-10 text-center space-y-2">
          <MapPin className="w-10 h-10 text-slate-300 mx-auto" />
          <h3 className="text-base font-extrabold">
            {tab === 'ACTIVE' ? 'No active plans yet' : 'No completed trips in History'}
          </h3>
          <p className="text-xs text-slate-500">
            Launch our 5-Agent AI Wizard or copy a curated route from Explore.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {shownTrips.map((trip) => {
            const rawCollabs = trip.collaborators || [];
            const acceptedMembers = rawCollabs.filter(
              (c) => c.status !== 'DECLINED' && c.status !== 'PENDING'
            );
            const pendingCount = rawCollabs.filter((c) => c.status === 'PENDING').length;
            const memberCount = Math.max(1, acceptedMembers.length);
            const isSquad = memberCount > 1;
            const totalStops = (trip.days || []).reduce((acc, d) => acc + (d.items?.length || 0), 0);
            const daysCount = trip.days?.length || 1;
            const authEmail = String(authUser?.email || '').toLowerCase();
            const myCollab = rawCollabs.find(
              (c) =>
                (authUser?.id && String(c.userId) === String(authUser.id)) ||
                (authEmail && c.email && String(c.email).toLowerCase() === authEmail)
            );
            const myRole = String(myCollab?.role || '').toUpperCase();
            const isOwner =
              !myCollab ||
              myRole === 'OWNER' ||
              Boolean(authUser?.id && trip.ownerId && String(trip.ownerId) === String(authUser.id));
            const isViewer = myRole === 'VIEWER' && !isOwner;
            const canEdit = !isViewer;
            const accessLabel = isOwner ? 'Owner' : isViewer ? 'Viewer' : 'Editor';
            const isCompleted = String(trip.status || '').toUpperCase() === 'COMPLETED';
            const rawCode = trip.inviteCode?.trim() || `nx${String(trip.id).slice(-4)}`;

            return (
              <div
                key={trip.id}
                data-testid={`web-trip-boarding-card-${trip.id}`}
                onClick={() => navigate(`/plan/${encodeURIComponent(trip.id)}`)}
                className={`rounded-[22px] border overflow-hidden cursor-pointer shadow-sm hover:shadow-md transition ${
                  isCompleted
                    ? 'bg-[#F1F5F9] dark:bg-[#15171C] border-slate-300 dark:border-[#262A34] opacity-85'
                    : 'bg-white dark:bg-[#1C1D21] border-[#E2E8F0] dark:border-[#2A2D35]'
                }`}
              >
                {/* Midnight Navy Boarding Pass Top Strip */}
                <div
                  className={`px-4 py-3.5 flex items-center justify-between gap-2 ${
                    isCompleted ? 'bg-[#334155]' : 'bg-[#0E1B2C]'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 mb-1">
                      <span className="text-[10px] font-extrabold tracking-[0.08em] uppercase text-slate-400">
                        {isCompleted ? 'COMPLETED JOURNEY' : 'NOMADIX SQUAD BOARDING PASS'}
                      </span>
                      {isCompleted && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[9px] font-extrabold">
                          COMPLETED
                        </span>
                      )}
                    </div>
                    <h3 className="text-lg font-extrabold text-white truncate tracking-tight">
                      {trip.title}
                    </h3>
                    <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-extrabold ${
                          isSquad
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-slate-400/20 text-slate-300'
                        }`}
                      >
                        {isSquad ? <Users className="w-3 h-3" /> : <User className="w-3 h-3" />}
                        {isSquad ? `Squad · ${memberCount} People` : 'Solo · 1'}
                      </span>
                      {pendingCount > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[10px] font-bold">
                          +{pendingCount} pending
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Right Actions + NX Badge */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    {canEdit && (
                      <button
                        type="button"
                        aria-label="Rename trip"
                        onClick={(e) => {
                          e.stopPropagation();
                          setRenamingTrip(trip);
                          setRenameText(trip.title);
                        }}
                        className="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 flex items-center justify-center"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {isOwner ? (
                      <button
                        type="button"
                        data-testid={`web-delete-trip-btn-${trip.id}`}
                        aria-label="Delete trip"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDeletingTrip(trip);
                        }}
                        className="w-7 h-7 rounded-lg bg-[#B91C1C]/80 hover:bg-[#991B1B] text-white flex items-center justify-center"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    ) : authUser?.id ? (
                      <button
                        type="button"
                        data-testid={`web-leave-trip-btn-${trip.id}`}
                        aria-label="Leave trip"
                        title="Leave shared trip"
                        onClick={(e) => {
                          e.stopPropagation();
                          setLeavingTrip(trip);
                        }}
                        className="px-2 h-7 rounded-lg bg-white/15 hover:bg-white/25 text-white text-[10px] font-extrabold"
                      >
                        Leave
                      </button>
                    ) : null}
                    <div
                      data-testid={`web-trip-nx-badge-${trip.id}`}
                      className="w-8 h-8 rounded-xl bg-white text-[#0E1B2C] flex items-center justify-center text-xs font-black tracking-tight"
                    >
                      NX
                    </div>
                  </div>
                </div>

                {/* Perforated Dotted Line with Side Cutout Notches */}
                <div className="relative h-4 flex items-center px-3">
                  <span className="w-4 h-4 rounded-full bg-[#F5F6F2] dark:bg-[#121316] border-r border-[#E2E8F0] dark:border-[#2A2D35] -ml-5 shrink-0" />
                  <div className="flex-1 border-t border-dashed border-slate-300 dark:border-slate-700 mx-1" />
                  <span className="w-4 h-4 rounded-full bg-[#F5F6F2] dark:bg-[#121316] border-l border-[#E2E8F0] dark:border-[#2A2D35] -mr-5 shrink-0" />
                </div>

                {/* 4-Column Boarding Pass Stats Row + Invite Strip */}
                <div className="px-4 pb-4 pt-1 space-y-3">
                  <div className="grid grid-cols-4 gap-2 text-left">
                    <div>
                      <div className="text-[9.5px] font-extrabold tracking-wider text-slate-400">
                        DURATION
                      </div>
                      <div className="text-xs font-extrabold text-[#0E1B2C] dark:text-white mt-0.5">
                        {daysCount} Days
                      </div>
                    </div>
                    <div>
                      <div className="text-[9.5px] font-extrabold tracking-wider text-slate-400">
                        SPOTS
                      </div>
                      <div className="text-xs font-extrabold text-[#0E1B2C] dark:text-white mt-0.5">
                        {totalStops} Pinned
                      </div>
                    </div>
                    <div>
                      <div className="text-[9.5px] font-extrabold tracking-wider text-slate-400">
                        SQUAD
                      </div>
                      <div
                        className={`text-xs font-extrabold mt-0.5 ${
                          isSquad ? 'text-sky-600 dark:text-sky-400' : 'text-[#0E1B2C] dark:text-white'
                        }`}
                      >
                        {memberCount === 1 ? '1 Person' : `${memberCount} People`}
                      </div>
                    </div>
                    <div>
                      <div className="text-[9.5px] font-extrabold tracking-wider text-slate-400">
                        ACCESS
                      </div>
                      <div
                        className={`text-xs font-extrabold mt-0.5 ${
                          isViewer ? 'text-slate-500' : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {accessLabel}
                      </div>
                    </div>
                  </div>

                  {/* Invite Link Bar or Read-Only Lock Strip */}
                  {canEdit ? (
                    <div className="flex items-center justify-between gap-2 rounded-xl bg-[#F8FAFC] dark:bg-[#121316] border border-[#E2E8F0] dark:border-[#2A2D35] pl-3 pr-1.5 py-1.5">
                      <span className="text-[11px] font-mono font-semibold text-slate-600 dark:text-slate-400 truncate">
                        nomadix.app/join/{rawCode}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => handleCopyInvite(e, trip.id, rawCode)}
                        className="px-3 py-1 rounded-lg bg-[#0E1B2C] dark:bg-white text-white dark:text-[#0E1B2C] text-[11px] font-extrabold shrink-0"
                      >
                        {copiedId === trip.id ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5 rounded-xl bg-[#F8FAFC] dark:bg-[#121316] border border-[#E2E8F0] dark:border-[#2A2D35] px-3 py-2 text-[11px] font-semibold text-slate-500">
                      <Lock className="w-3.5 h-3.5 shrink-0" />
                      <span>View-only pass · Ask trip owner for edit access</span>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Rename Modal */}
      {renamingTrip && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          onClick={() => setRenamingTrip(null)}
        >
          <form
            onSubmit={handleSaveRename}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm nx-card p-5 space-y-4"
          >
            <h3 className="text-base font-extrabold">Rename Itinerary</h3>
            <input
              type="text"
              value={renameText}
              onChange={(e) => setRenameText(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] text-sm font-bold"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRenamingTrip(null)}
                className="px-3.5 h-9 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 h-9 rounded-xl bg-[#0E1B2C] dark:bg-white text-white dark:text-[#0E1B2C] text-xs font-extrabold"
              >
                Save
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Plan Confirmation Modal */}
      {deletingTrip && (
        <div
          data-testid="web-delete-confirm-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          onClick={() => setDeletingTrip(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm nx-card p-5 space-y-4"
          >
            <h3 className="text-base font-extrabold text-[#0E1B2C] dark:text-white">
              Delete &ldquo;{deletingTrip.title}&rdquo;?
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              This will permanently remove the itinerary and cannot be undone.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                data-testid="web-cancel-delete-trip-btn"
                onClick={() => setDeletingTrip(null)}
                className="px-3.5 h-9 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="web-confirm-delete-trip-btn"
                onClick={async () => {
                  const targetId = deletingTrip.id;
                  setDeletingTrip(null);
                  await deleteTrip(targetId);
                }}
                className="px-4 h-9 rounded-xl bg-[#B91C1C] hover:bg-[#991B1B] text-white text-xs font-extrabold"
              >
                Delete Plan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Leave Shared Trip Confirmation Modal */}
      {leavingTrip && authUser?.id && (
        <div
          data-testid="web-leave-confirm-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          onClick={() => setLeavingTrip(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm nx-card p-5 space-y-4"
          >
            <h3 className="text-base font-extrabold text-[#0E1B2C] dark:text-white">
              Leave &ldquo;{leavingTrip.title}&rdquo;?
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              You will be removed from this shared squad trip. The owner can re-invite you anytime.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setLeavingTrip(null)}
                className="px-3.5 h-9 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="web-confirm-leave-trip-btn"
                onClick={async () => {
                  const targetId = leavingTrip.id;
                  setLeavingTrip(null);
                  await removeCollaborator(targetId, authUser.id);
                  await fetchTrips();
                }}
                className="px-4 h-9 rounded-xl bg-[#B91C1C] hover:bg-[#991B1B] text-white text-xs font-extrabold"
              >
                Leave Trip
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5-Step AI Trip Wizard */}
      <TripWizardModal
        visible={wizardOpen}
        onClose={() => setWizardOpen(false)}
        onCreated={(created) => navigate(`/plan/${encodeURIComponent(created.id)}`)}
      />
    </div>
  );
}
