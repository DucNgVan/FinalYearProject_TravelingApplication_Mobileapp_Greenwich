import React, { useMemo, useState } from 'react';
import {
  Users,
  KeyRound,
  Copy,
  Check,
  UserPlus,
  Trash2,
  PackageCheck,
  Plus,
  Link2,
  UserCheck,
  X,
  Lock,
  LogOut,
} from 'lucide-react';
import { TripItinerary, useItineraryStore } from '../../stores/itinerary.store';
import { useAuthStore } from '../../stores/auth.store';
import { colorForUser, getInitials } from '../../utils/format';
import TravelerProfileModal, { PublicTravelerSeed } from '../common/TravelerProfileModal';

interface Props {
  trip: TripItinerary;
  isViewerReadOnly: boolean;
  onTripDeletedOrLeft?: () => void;
}

export default function ManageTab({ trip, isViewerReadOnly, onTripDeletedOrLeft }: Props) {
  const authUser = useAuthStore((s) => s.user);
  const {
    inviteCollaborator,
    updateCollaboratorRole,
    removeCollaborator,
    deleteTrip,
    respondToInvite,
    addPackingItem,
    togglePackingItem,
    deletePackingItem,
  } = useItineraryStore();

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'EDITOR' | 'VIEWER'>('EDITOR');
  const [inviteFeedback, setInviteFeedback] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const [packingName, setPackingName] = useState('');
  const [packingCat, setPackingCat] = useState('Essentials');
  const [selectedAssignees, setSelectedAssignees] = useState<string[]>([]);

  const [profileTarget, setProfileTarget] = useState<{
    userId?: string | null;
    seed?: PublicTravelerSeed;
  } | null>(null);

  // Detect OWNER accurately from BOTH collaborators array (MongoDB schema) & optional trip.ownerId
  const allCollabs = trip.collaborators || [];
  const authEmail = String(authUser?.email || '').toLowerCase();
  const isOwner =
    Boolean(authUser?.id && trip.ownerId && String(trip.ownerId) === String(authUser.id)) ||
    allCollabs.some(
      (c) =>
        ((authUser?.id && String(c.userId) === String(authUser.id)) ||
          (authEmail && c.email && String(c.email).toLowerCase() === authEmail)) &&
        String(c.role || '').toUpperCase() === 'OWNER'
    );

  const pendingJoinRequests = allCollabs.filter(
    (c) => c.status === 'PENDING' && c.joinSource === 'JOIN_REQUEST'
  );
  const members = allCollabs.filter(
    (c) => c.status !== 'DECLINED' && !(c.status === 'PENDING' && c.joinSource === 'JOIN_REQUEST')
  );
  const packingList = trip.packingList || [];

  const assigneeOptions = useMemo(() => {
    const names = members
      .map((m) => m.fullName || m.email || 'Squad Member')
      .filter((v, i, arr) => Boolean(v) && arr.indexOf(v) === i);
    if (!names.includes('All Squad')) names.push('All Squad');
    return names;
  }, [members]);

  const toggleAssignee = (name: string) => {
    setSelectedAssignees((prev) => {
      if (name === 'All Squad') return ['All Squad'];
      const withoutAll = prev.filter((x) => x !== 'All Squad');
      if (withoutAll.includes(name)) return withoutAll.filter((x) => x !== name);
      return [...withoutAll, name];
    });
  };

  const shareLinkUrl =
    trip.inviteCode && typeof window !== 'undefined'
      ? `${window.location.origin}/join/${encodeURIComponent(trip.inviteCode)}`
      : trip.inviteCode
      ? `/join/${encodeURIComponent(trip.inviteCode)}`
      : '';

  const handleCopyCode = () => {
    if (!trip.inviteCode) return;
    navigator.clipboard?.writeText(trip.inviteCode).catch(() => {});
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const handleCopyShareLink = () => {
    if (!shareLinkUrl) return;
    navigator.clipboard?.writeText(shareLinkUrl).catch(() => {});
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 1800);
  };

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    setInviteFeedback(null);
    const res = await inviteCollaborator(trip.id, inviteEmail.trim(), inviteRole);
    if (res.ok) {
      setInviteEmail('');
      setInviteFeedback('Invitation sent!');
    } else {
      setInviteFeedback(res.error || 'Could not invite user.');
    }
  };

  const handleAddPacking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!packingName.trim()) return;
    const chosen = selectedAssignees.length > 0 ? selectedAssignees : ['All Squad'];
    const ok = await addPackingItem(trip.id, {
      name: packingName.trim(),
      category: packingCat,
      assignees: chosen,
      assignee: chosen.join(', '),
    });
    if (ok) {
      setPackingName('');
      setSelectedAssignees([]);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Left: Share Link, Owner Join Approval Queue & Squad Roster */}
      <div className="lg:col-span-6 space-y-5">
        {/* Owner Approval Queue for Join Requests (Share Link & Invite Code) */}
        {isOwner && pendingJoinRequests.length > 0 && (
          <div
            data-testid="web-owner-join-requests"
            className="nx-card p-5 space-y-3 border-emerald-500/40 bg-emerald-50/40 dark:bg-emerald-950/20"
          >
            <div className="flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-[#0B7A75]" />
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#0B7A75]">
                Join Requests Pending Your Approval ({pendingJoinRequests.length})
              </h3>
            </div>
            <p className="text-[11px] text-slate-500">
              Travelers joining via Share Link or Invite Code wait here until you approve.
            </p>
            <div className="space-y-2">
              {pendingJoinRequests.map((req) => (
                <div
                  key={req.userId}
                  className="p-3 rounded-2xl bg-white dark:bg-[#1C1D21] border border-[#E3E6E0] dark:border-[#2A2D35] flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold truncate">
                      {req.fullName || 'Traveler'}
                    </div>
                    <div className="text-[10px] font-semibold text-amber-600">
                      Requested to join · Pending approval
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      data-testid={`web-approve-join-${req.userId}`}
                      onClick={() => respondToInvite(trip.id, 'ACCEPTED', req.userId)}
                      className="h-8 px-3 rounded-lg bg-[#0B7A75] hover:bg-[#096460] text-white text-xs font-extrabold inline-flex items-center gap-1"
                    >
                      <Check className="w-3.5 h-3.5" /> Approve
                    </button>
                    <button
                      type="button"
                      data-testid={`web-reject-join-${req.userId}`}
                      onClick={() => respondToInvite(trip.id, 'DECLINED', req.userId)}
                      className="h-8 px-2.5 rounded-lg bg-slate-200 dark:bg-[#2A2D35] text-xs font-bold inline-flex items-center gap-1"
                    >
                      <X className="w-3.5 h-3.5" /> Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Clear View-Only Access Explanation for VIEWER */}
        {isViewerReadOnly && (
          <div
            data-testid="web-viewer-access-notice"
            className="nx-card p-4 border-amber-300/70 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200"
          >
            <Lock className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <div className="font-extrabold">View-Only Access</div>
              <p className="mt-0.5 font-medium opacity-90">
                Ask the trip owner to switch your role to Editor to invite members, edit packing, or log expenses.
              </p>
            </div>
          </div>
        )}

        {/* Invite Code, Share Link & Exact-Email Invite */}
        {!isViewerReadOnly && (
          <div className="nx-card p-5 space-y-4">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-[#0B7A75]" />
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                    Share Link &amp; Invite Code (Owner Approval Required)
                  </h3>
                </div>
                {trip.inviteCode && (
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="px-3 py-1 rounded-lg bg-[#F5F6F2] dark:bg-[#121316] border border-[#E3E6E0] dark:border-[#2A2D35] font-mono text-xs font-black text-[#0B7A75] inline-flex items-center gap-1.5"
                  >
                    <span>{trip.inviteCode}</span>
                    {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                )}
              </div>

              {shareLinkUrl && (
                <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#F5F6F2] dark:bg-[#121316] border border-[#E3E6E0] dark:border-[#2A2D35]">
                  <span className="text-[11px] font-mono text-slate-600 dark:text-slate-300 truncate flex items-center gap-1.5">
                    <Link2 className="w-3.5 h-3.5 text-[#0B7A75] shrink-0" />
                    {shareLinkUrl}
                  </span>
                  <button
                    type="button"
                    data-testid="web-copy-share-link-btn"
                    onClick={handleCopyShareLink}
                    className="px-3 py-1 rounded-lg bg-[#0E1B2C] dark:bg-white text-white dark:text-[#0E1B2C] text-[11px] font-extrabold shrink-0"
                  >
                    {copiedLink ? 'Copied Link' : 'Share Link'}
                  </button>
                </div>
              )}
            </div>

            {/* Privacy rule: exact email entry ONLY — ZERO autocomplete dropdown */}
            <form
              onSubmit={handleInviteSubmit}
              className="space-y-2.5 pt-2 border-t border-[#E3E6E0] dark:border-[#2A2D35]"
            >
              <label className="block text-xs font-extrabold flex items-center gap-1.5">
                <UserPlus className="w-4 h-4 text-[#0B7A75]" /> Invite by Exact Email
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="email"
                  data-testid="web-invite-email-input"
                  autoComplete="off"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="Enter exact registered email..."
                  className="flex-1 h-10 px-3 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] text-xs font-semibold"
                />
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as 'EDITOR' | 'VIEWER')}
                  className="h-10 px-2.5 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] text-xs font-bold"
                >
                  <option value="EDITOR">Editor</option>
                  <option value="VIEWER">Viewer</option>
                </select>
                <button
                  type="submit"
                  className="h-10 px-4 rounded-xl bg-[#0B7A75] hover:bg-[#096460] text-white text-xs font-extrabold"
                >
                  Invite
                </button>
              </div>
              {inviteFeedback && (
                <p className="text-[11px] font-bold text-[#0B7A75]">{inviteFeedback}</p>
              )}
            </form>
          </div>
        )}

        {/* Squad Roster */}
        <div className="nx-card p-5 space-y-3">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
            <Users className="w-4 h-4 text-[#0B7A75]" /> Squad Members ({members.length})
          </h3>
          <div className="space-y-2.5">
            {members.map((m) => (
              <div
                key={m.userId}
                className="p-3 rounded-2xl bg-[#F5F6F2] dark:bg-[#121316] flex items-center justify-between gap-2"
              >
                <button
                  type="button"
                  onClick={() =>
                    setProfileTarget({
                      userId: m.userId,
                      seed: {
                        id: m.userId,
                        displayName: m.fullName || 'Traveler',
                        avatarUrl: m.avatarUrl,
                      },
                    })
                  }
                  className="flex items-center gap-2.5 text-left min-w-0"
                >
                  {m.avatarUrl ? (
                    <img
                      src={m.avatarUrl}
                      alt={m.fullName || ''}
                      className="w-9 h-9 rounded-full object-cover"
                    />
                  ) : (
                    <div
                      style={{ backgroundColor: colorForUser(m.fullName || m.userId) }}
                      className="w-9 h-9 rounded-full text-white text-xs font-black flex items-center justify-center shrink-0"
                    >
                      {getInitials(m.fullName || 'U')}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold truncate">
                      {m.fullName || 'Squad Member'}
                    </div>
                    <div className="text-[10px] font-bold text-slate-500">
                      {m.role} · {m.status}
                    </div>
                  </div>
                </button>

                {isOwner && m.role !== 'OWNER' && !isViewerReadOnly && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <select
                      aria-label="Member role"
                      value={m.role}
                      onChange={(e) =>
                        updateCollaboratorRole(
                          trip.id,
                          m.userId,
                          e.target.value as 'EDITOR' | 'VIEWER'
                        )
                      }
                      className="h-8 px-2 rounded-lg border border-[#E3E6E0] dark:border-[#2A2D35] bg-white dark:bg-[#1C1D21] text-[11px] font-bold"
                    >
                      <option value="EDITOR">EDITOR</option>
                      <option value="VIEWER">VIEWER</option>
                    </select>
                    <button
                      type="button"
                      data-testid={`web-kick-member-${m.userId}`}
                      aria-label={`Kick ${m.fullName || 'member'}`}
                      onClick={() => removeCollaborator(trip.id, m.userId)}
                      className="h-8 px-2.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 hover:bg-red-100 text-red-600 dark:text-red-400 text-[11px] font-extrabold inline-flex items-center gap-1"
                    >
                      <Trash2 className="w-3 h-3" /> Kick
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
        {/* Trip Actions: Delete Plan (Owner) or Leave Trip (Invited Member/Viewer) */}
        <div className="nx-card p-5 space-y-3 border-red-200/70 dark:border-red-900/50">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
            Trip Management
          </h3>
          {isOwner ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Permanently delete this itinerary and remove access for all squad members.
              </p>
              <button
                type="button"
                data-testid="web-manage-delete-trip-btn"
                onClick={() => setConfirmDeleteOpen(true)}
                className="h-9 px-4 rounded-xl bg-[#B91C1C] hover:bg-[#991B1B] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shrink-0 transition"
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete Plan
              </button>
            </div>
          ) : authUser?.id ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Remove yourself from this shared squad trip.
              </p>
              <button
                type="button"
                data-testid="web-leave-trip-btn"
                onClick={async () => {
                  const ok = await removeCollaborator(trip.id, authUser.id);
                  if (ok) onTripDeletedOrLeft?.();
                }}
                className="h-9 px-4 rounded-xl bg-[#B91C1C] hover:bg-[#991B1B] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shrink-0 transition"
              >
                <LogOut className="w-3.5 h-3.5" /> Leave Trip
              </button>
            </div>
          ) : null}
        </div>
      </div>

      {/* Right: Real DB Collaborative Packing Checklist with Multi-Assignee Selection */}
      <div className="lg:col-span-6 nx-card p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
            <PackageCheck className="w-4 h-4 text-[#0B7A75]" /> Collaborative Packing Checklist (
            {packingList.filter((p) => p.packed).length}/{packingList.length})
          </h3>
        </div>

        {!isViewerReadOnly && (
          <form onSubmit={handleAddPacking} className="space-y-3">
            <div className="flex gap-2">
              <input
                type="text"
                data-testid="web-add-packing-input"
                value={packingName}
                onChange={(e) => setPackingName(e.target.value)}
                placeholder="Add gear, documents, clothing..."
                className="flex-1 h-10 px-3 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] text-xs font-semibold"
              />
              <select
                value={packingCat}
                onChange={(e) => setPackingCat(e.target.value)}
                className="h-10 px-2.5 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] text-xs font-bold"
              >
                <option value="Essentials">Essentials</option>
                <option value="Tech">Tech</option>
                <option value="Clothing">Clothing</option>
                <option value="Health">Health</option>
              </select>
              <button
                type="submit"
                className="h-10 px-3.5 rounded-xl bg-[#0E1B2C] dark:bg-white text-white dark:text-[#0E1B2C] text-xs font-extrabold inline-flex items-center gap-1"
              >
                <Plus className="w-4 h-4" /> Add
              </button>
            </div>

            {/* Multi-Assignee Member Selector (pick 1, 2 of 3, or All Squad) */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold text-slate-500">
                Assign to (select multiple):
              </div>
              <div className="flex flex-wrap gap-1.5">
                {assigneeOptions.map((name) => {
                  const selected = selectedAssignees.includes(name);
                  return (
                    <button
                      key={name}
                      type="button"
                      data-testid={`web-packing-assignee-${name}`}
                      onClick={() => toggleAssignee(name)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold border transition ${
                        selected
                          ? 'bg-[#0E1B2C] text-white border-[#0E1B2C] dark:bg-white dark:text-[#0E1B2C]'
                          : 'bg-[#F5F6F2] dark:bg-[#121316] border-[#E3E6E0] dark:border-[#2A2D35] text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {selected ? `✓ ${name}` : name}
                    </button>
                  );
                })}
              </div>
            </div>
          </form>
        )}

        {packingList.length === 0 ? (
          <p className="text-xs text-slate-500 py-6 text-center">
            No items in your trip packing list yet.
          </p>
        ) : (
          <div className="space-y-2">
            {packingList.map((item) => {
              const assigneeLabel =
                Array.isArray(item.assignees) && item.assignees.length > 0
                  ? item.assignees.join(', ')
                  : item.assignee || item.assignedTo || '';
              return (
                <div
                  key={item.id}
                  className="p-3 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] flex items-center justify-between gap-2"
                >
                  <label className="flex items-center gap-2.5 text-xs font-bold cursor-pointer flex-1 min-w-0">
                    <input
                      type="checkbox"
                      disabled={isViewerReadOnly}
                      checked={Boolean(item.packed)}
                      onChange={() => togglePackingItem(trip.id, item.id, !item.packed)}
                    />
                    <div className="min-w-0 flex-1">
                      <span className={item.packed ? 'line-through text-slate-400' : ''}>
                        {item.name}
                      </span>
                      <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                        {item.category && (
                          <span className="px-2 py-0.5 rounded-md bg-[#F5F6F2] dark:bg-[#121316] text-[10px] font-bold text-slate-500">
                            {item.category}
                          </span>
                        )}
                        {assigneeLabel && (
                          <span className="text-[10px] font-bold text-[#0B7A75]">
                            {assigneeLabel}
                          </span>
                        )}
                      </div>
                    </div>
                  </label>
                  {!isViewerReadOnly && (
                    <button
                      type="button"
                      aria-label="Delete packing item"
                      onClick={() => deletePackingItem(trip.id, item.id)}
                      className="w-7 h-7 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-600 flex items-center justify-center"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {confirmDeleteOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          onClick={() => setConfirmDeleteOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm nx-card p-5 space-y-4"
          >
            <h3 className="text-base font-extrabold">Delete &ldquo;{trip.title}&rdquo;?</h3>
            <p className="text-xs text-slate-500">
              This action permanently deletes the plan and cannot be undone.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(false)}
                className="px-3.5 h-9 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="web-manage-confirm-delete-btn"
                onClick={async () => {
                  setConfirmDeleteOpen(false);
                  const ok = await deleteTrip(trip.id);
                  if (ok) onTripDeletedOrLeft?.();
                }}
                className="px-4 h-9 rounded-xl bg-[#B91C1C] hover:bg-[#991B1B] text-white text-xs font-extrabold"
              >
                Delete Plan
              </button>
            </div>
          </div>
        </div>
      )}

      <TravelerProfileModal
        visible={Boolean(profileTarget)}
        userId={profileTarget?.userId}
        initialProfile={profileTarget?.seed}
        onClose={() => setProfileTarget(null)}
      />
    </div>
  );
}
