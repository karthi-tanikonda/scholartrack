import { useState } from 'react';
import { Check, Copy, KeyRound, Pause, Play, RefreshCw, Trash2, Users } from 'lucide-react';
import { apiFetch } from '../api';
import type { InviteLink, RosterMember, TeamSummary } from '../types';
import { RoleBadge } from './Badge';
import { CustomDatePicker } from './CustomDatePicker';
import { DeleteRoomModal } from './DeleteRoomModal';

interface RoomAdminPanelProps {
  team: TeamSummary;
  roster: RosterMember[];
  inviteLinks: InviteLink[];
  isRoomAdmin: boolean;
  canDeleteRoom?: boolean;
  currentUserId: number;
  onRefresh: () => void;
  onDeleted?: () => Promise<void>;
}

export function RoomAdminPanel({
  team,
  roster,
  inviteLinks,
  isRoomAdmin,
  canDeleteRoom = isRoomAdmin,
  currentUserId,
  onRefresh,
  onDeleted,
}: RoomAdminPanelProps) {
  const [copiedRole, setCopiedRole] = useState<string | null>(null);
  const [copiedResetId, setCopiedResetId] = useState<number | null>(null);
  const [maxMembers, setMaxMembers] = useState(team.max_members);
  const [maxGuides, setMaxGuides] = useState(team.max_guides);
  const [deadline, setDeadline] = useState(team.deadline.slice(0, 10));
  const [savingSettings, setSavingSettings] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
  const [showDeleteRoom, setShowDeleteRoom] = useState(false);
  const [deletingRoom, setDeletingRoom] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const handleConfirmDeleteRoom = async () => {
    setDeletingRoom(true);
    setDeleteError('');
    try {
      await apiFetch(`/api/teams/${team.id}`, { method: 'DELETE' });
      setShowDeleteRoom(false);
      if (onDeleted) {
        await onDeleted();
      }
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Unable to delete project room.');
    } finally {
      setDeletingRoom(false);
    }
  };

  const copyLink = async (link: InviteLink) => {
    const fullUrl = `${window.location.origin}/invite/${link.role_type}/${link.token}`;
    await navigator.clipboard.writeText(fullUrl);
    setCopiedRole(link.role_type);
    setTimeout(() => setCopiedRole(null), 1800);
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setSavingSettings(true);
    try {
      await apiFetch(`/api/teams/${team.id}/settings`, {
        method: 'PATCH',
        body: JSON.stringify({
          max_members: Number(maxMembers),
          max_guides: Number(maxGuides),
          deadline,
        }),
      });
      setFeedback({ type: 'ok', msg: 'Room capacity & deadline updated.' });
      onRefresh();
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Failed to update settings.',
      });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleRegenerate = async (roleType: 'member' | 'guide') => {
    setFeedback(null);
    setBusyAction(`regen-${roleType}`);
    try {
      await apiFetch(`/api/teams/${team.id}/invites/${roleType}/regenerate`, {
        method: 'POST',
      });
      setFeedback({
        type: 'ok',
        msg: `Regenerated ${roleType} invite link. Previous link is now invalid.`,
      });
      onRefresh();
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Unable to regenerate link.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleTogglePause = async (link: InviteLink) => {
    setFeedback(null);
    setBusyAction(`pause-${link.role_type}`);
    try {
      await apiFetch(`/api/teams/${team.id}/invites/${link.role_type}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: !link.is_active }),
      });
      setFeedback({
        type: 'ok',
        msg: `${link.role_type === 'member' ? 'Member' : 'Guide'} invite link ${
          link.is_active ? 'paused' : 'resumed'
        }.`,
      });
      onRefresh();
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Unable to update invite status.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleRemoveUser = async (member: RosterMember) => {
    setFeedback(null);
    setBusyAction(`rm-${member.id}`);
    try {
      await apiFetch(`/api/teams/${team.id}/members/${member.id}`, {
        method: 'DELETE',
      });
      setFeedback({
        type: 'ok',
        msg: `Removed ${member.name}. Seat is now freed for a replacement.`,
      });
      onRefresh();
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Unable to remove user.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleCopyResetLink = async (member: RosterMember) => {
    setFeedback(null);
    setBusyAction(`reset-${member.id}`);
    try {
      const res = await apiFetch<{ resetUrl: string; userName: string }>(
        `/api/teams/${team.id}/members/${member.id}/reset-link`,
        { method: 'POST' }
      );
      try {
        await navigator.clipboard.writeText(res.resetUrl);
        setCopiedResetId(member.id);
        setTimeout(() => setCopiedResetId(null), 2200);
        setFeedback({
          type: 'ok',
          msg: `Copied 15-minute one-time password reset link for ${res.userName}.`,
        });
      } catch {
        setFeedback({
          type: 'ok',
          msg: `Generated 15-minute reset link for ${res.userName}: ${res.resetUrl}`,
        });
      }
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Unable to generate reset link.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          className={`p-4 text-sm border rounded-xl ${
            feedback.type === 'ok'
              ? 'bg-[#EAF2EE] border-[#C6DDD2] text-[#3F6857]'
              : 'bg-[#F6EAE8] border-[#E4C7C2] text-[#94483E]'
          }`}
        >
          {feedback.msg}
        </div>
      )}

      {/* Live Seat Counters */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-5 glass-surface border border-[#E4DFD5] rounded-2xl shadow-sm">
          <div className="text-xs font-semibold text-[#5F6670] uppercase tracking-wider">
            Team Member Seats
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-semibold text-[#1F2937]">
              Members: {team.member_count}/{team.max_members}
            </span>
            <span className="text-xs px-2.5 py-1 bg-[#DCE8F5] text-[#2F5375] rounded-lg font-medium">
              {Math.max(0, team.max_members - team.member_count)} open
            </span>
          </div>
        </div>

        <div className="p-5 glass-surface border border-[#E4DFD5] rounded-2xl shadow-sm">
          <div className="text-xs font-semibold text-[#5F6670] uppercase tracking-wider">
            Project Guide Seats
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-semibold text-[#1F2937]">
              Guides: {team.guide_count}/{team.max_guides}
            </span>
            <span className="text-xs px-2.5 py-1 bg-[#DCE8F5] text-[#2F5375] rounded-lg font-medium">
              {Math.max(0, team.max_guides - team.guide_count)} open
            </span>
          </div>
        </div>

        <div className="p-5 glass-surface border border-[#E4DFD5] rounded-2xl shadow-sm">
          <div className="text-xs font-semibold text-[#5F6670] uppercase tracking-wider">
            Submission Deadline
          </div>
          <div className="mt-2 text-2xl font-semibold text-[#1F2937]">
            {team.deadline.slice(0, 10)}
          </div>
        </div>
      </div>

      {isRoomAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Dual Invite Links */}
          <div className="lg:col-span-2 glass-surface border border-[#E4DFD5] rounded-2xl p-6 space-y-4 shadow-sm">
            <div>
              <h3 className="text-lg font-semibold text-[#1F2937]">
                Capacity-Locked Dual Invite Links
              </h3>
              <p className="text-sm text-[#5F6670] mt-0.5">
                Links automatically enforce exact seat limits inside atomic transactions and lock when
                capacity is reached.
              </p>
            </div>

            {inviteLinks.map((link) => {
              const isMember = link.role_type === 'member';
              const used = isMember ? team.member_count : team.guide_count;
              const cap = isMember ? team.max_members : team.max_guides;
              const isFull = used >= cap;
              const fullUrl = `${window.location.origin}/invite/${link.role_type}/${link.token}`;

              return (
                <div
                  key={link.id}
                  className="p-4 bg-[#FCFBF8] border border-[#E4DFD5] rounded-xl space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="text-sm font-semibold text-[#1F2937]">
                        {isMember ? 'Team Member Invite Link' : 'Project Guide Invite Link'}
                      </span>
                      <span
                        className={`text-xs px-2.5 py-0.5 border rounded-lg font-medium ${
                          !link.is_active
                            ? 'bg-[#F7EFE1] text-[#8B6229] border-[#E6D5B8]'
                            : isFull
                            ? 'bg-[#F6EAE8] text-[#94483E] border-[#E4C7C2]'
                            : 'bg-[#EAF2EE] text-[#3F6857] border-[#C6DDD2]'
                        }`}
                      >
                        {!link.is_active ? 'Paused' : isFull ? 'Full (Auto-Locked)' : 'Active'}
                      </span>
                    </div>
                    <span className="text-xs font-medium text-[#5F6670]">
                      {used}/{cap} seats occupied
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={fullUrl}
                      className="flex-1 min-w-[220px] px-3 py-2 text-xs font-mono-code bg-[#FFFFFF] border border-[#E4DFD5] rounded-lg text-[#1F2937]"
                    />
                    <button
                      type="button"
                      onClick={() => copyLink(link)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#4A7BA7] hover:bg-[#3A658C] rounded-lg ui-transition"
                    >
                      {copiedRole === link.role_type ? (
                        <>
                          <Check className="w-3.5 h-3.5" /> Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" /> Copy
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={busyAction === `pause-${link.role_type}`}
                      onClick={() => handleTogglePause(link)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#1F2937] bg-[#FFFFFF] border border-[#DDD7CA] hover:bg-[#FAF8F3] rounded-lg ui-transition"
                    >
                      {link.is_active ? (
                        <>
                          <Pause className="w-3.5 h-3.5" /> Pause
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5" /> Resume
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={busyAction === `regen-${link.role_type}`}
                      onClick={() => handleRegenerate(link.role_type)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#1F2937] bg-[#FFFFFF] border border-[#DDD7CA] hover:bg-[#FAF8F3] rounded-lg ui-transition"
                    >
                      <RefreshCw className="w-3.5 h-3.5" /> Regenerate
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Seat Cap & Deadline Adjustment */}
          <form
            onSubmit={handleSaveSettings}
            className="glass-surface border border-[#E4DFD5] rounded-2xl p-6 space-y-4 shadow-sm"
          >
            <div>
              <h3 className="text-lg font-semibold text-[#1F2937]">Seat Caps &amp; Deadline</h3>
              <p className="text-sm text-[#5F6670] mt-0.5">
                Adjust maximum capacity (cannot go below occupied seats).
              </p>
            </div>
            <div>
              <label className="block text-sm font-medium text-[#1F2937] mb-1.5">
                Max Team Members (min {team.member_count})
              </label>
              <input
                type="number"
                min={team.member_count}
                max={100}
                value={maxMembers}
                onChange={(e) => setMaxMembers(Number(e.target.value))}
                className="w-full px-3.5 py-2 text-sm bg-[#FCFBF8] border border-[#DDD7CA] rounded-[10px] focus:outline-none focus:border-[#4A7BA7]"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-[#1F2937] mb-1.5">
                Max Project Guides (min {team.guide_count})
              </label>
              <input
                type="number"
                min={team.guide_count}
                max={50}
                value={maxGuides}
                onChange={(e) => setMaxGuides(Number(e.target.value))}
                className="w-full px-3.5 py-2 text-sm bg-[#FCFBF8] border border-[#DDD7CA] rounded-[10px] focus:outline-none focus:border-[#4A7BA7]"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-[#1F2937] mb-1.5">
                Target Submission Deadline
              </label>
              <CustomDatePicker
                required
                value={deadline}
                onChange={setDeadline}
                ariaLabel="Target Submission Deadline"
              />
            </div>
            <button
              type="submit"
              disabled={savingSettings}
              className="w-full px-4 py-2.5 text-sm font-medium text-white bg-[#4A7BA7] hover:bg-[#3A658C] rounded-[10px] ui-transition disabled:opacity-60"
            >
              {savingSettings ? 'Saving...' : 'Update Room Settings'}
            </button>
          </form>
        </div>
      )}

      {/* Room Roster */}
      <div className="glass-surface border border-[#E4DFD5] rounded-2xl overflow-hidden shadow-sm">
        <div className="px-6 py-4 border-b border-[#E4DFD5] bg-[#FAF8F3]/85 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Users className="w-4 h-4 text-[#4A7BA7]" />
            <h3 className="text-base font-semibold text-[#1F2937]">
              Workspace Roster ({roster.length})
            </h3>
          </div>
        </div>
        <div className="divide-y divide-[#E4DFD5]">
          {roster.map((m) => (
            <div
              key={m.id}
              className="px-6 py-4 flex flex-wrap items-center justify-between gap-3 hover:bg-[#FCFBF8] ui-transition"
            >
              <div>
                <div className="text-sm font-semibold text-[#1F2937]">
                  {m.name}{' '}
                  {m.user_id === currentUserId && (
                    <span className="text-xs text-[#5F6670] font-normal">(You)</span>
                  )}
                </div>
                <div className="text-xs text-[#5F6670] mt-0.5">{m.email}</div>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <RoleBadge role={m.role} isAdmin={m.is_room_admin} />
                {isRoomAdmin && (
                  <button
                    type="button"
                    disabled={busyAction === `reset-${m.id}`}
                    onClick={() => handleCopyResetLink(m)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#2F5375] bg-[#DCE8F5] border border-[#BBD1E8] rounded-[4px] hover:bg-[#C9DCEF] ui-transition disabled:opacity-60"
                    title="Generate 15-minute one-time reset link and copy to clipboard"
                  >
                    {copiedResetId === m.id ? (
                      <>
                        <Check className="w-3.5 h-3.5" /> Copied Reset Link
                      </>
                    ) : (
                      <>
                        <KeyRound className="w-3.5 h-3.5" /> Copy Reset Link
                      </>
                    )}
                  </button>
                )}
                {isRoomAdmin && !(m.user_id === currentUserId && m.is_room_admin) && (
                  <button
                    type="button"
                    disabled={busyAction === `rm-${m.id}`}
                    onClick={() => handleRemoveUser(m)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#94483E] bg-[#F6EAE8] border border-[#E4C7C2] rounded-[4px] hover:bg-[#EED9D5] ui-transition"
                    title="Remove user and free seat"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Remove
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {(isRoomAdmin || canDeleteRoom) && (
        <div className="p-6 bg-[#FCFBF8] border border-[#E4C7C2] rounded-2xl flex flex-wrap items-center justify-between gap-4 shadow-sm">
          <div>
            <h3 className="text-base font-semibold text-[#94483E]">Delete Project Room</h3>
            <p className="text-sm text-[#5F6670] mt-0.5">
              Permanently remove <strong>{team.name}</strong> and all milestones, tasks, resources,
              and invite links.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setDeleteError('');
              setShowDeleteRoom(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#B45343] hover:bg-[#994234] rounded-[10px] ui-transition cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            <span>Delete Project Room</span>
          </button>
        </div>
      )}

      {showDeleteRoom && (
        <DeleteRoomModal
          teamName={team.name}
          busy={deletingRoom}
          error={deleteError}
          onCancel={() => !deletingRoom && setShowDeleteRoom(false)}
          onConfirm={handleConfirmDeleteRoom}
        />
      )}
    </div>
  );
}
