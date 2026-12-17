import { useState } from 'react';
import { Check, Copy, X } from 'lucide-react';
import { apiFetch } from '../api';
import type { InviteLink, TeamSummary } from '../types';
import { CustomDatePicker } from './CustomDatePicker';

interface CreateRoomModalProps {
  onClose: () => void;
  onCreated: (teamId: number) => void;
}

export function CreateRoomModal({ onClose, onCreated }: CreateRoomModalProps) {
  const defaultDeadline = (() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return d.toISOString().slice(0, 10);
  })();

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [deadline, setDeadline] = useState(defaultDeadline);
  const [maxMembers, setMaxMembers] = useState(4);
  const [maxGuides, setMaxGuides] = useState(1);
  const [adminRole, setAdminRole] = useState<'member' | 'guide' | 'admin_only'>('member');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const [createdResult, setCreatedResult] = useState<{
    team: TeamSummary;
    inviteLinks: InviteLink[];
  } | null>(null);
  const [copiedRole, setCopiedRole] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await apiFetch<{ team: TeamSummary; inviteLinks: InviteLink[] }>('/api/teams', {
        method: 'POST',
        body: JSON.stringify({
          name,
          description,
          deadline,
          max_members: Number(maxMembers),
          max_guides: Number(maxGuides),
          admin_role: adminRole,
        }),
      });
      setCreatedResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create project room.');
    } finally {
      setSubmitting(false);
    }
  };

  const copyLink = async (link: InviteLink) => {
    const fullUrl = `${window.location.origin}/invite/${link.role_type}/${link.token}`;
    await navigator.clipboard.writeText(fullUrl);
    setCopiedRole(link.role_type);
    setTimeout(() => setCopiedRole(null), 1800);
  };

  const remainingMembers = adminRole === 'member' ? Math.max(0, maxMembers - 1) : maxMembers;
  const remainingGuides = adminRole === 'guide' ? Math.max(0, maxGuides - 1) : maxGuides;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F2937]/30 backdrop-blur-sm p-4">
      <div className="w-full max-w-2xl glass-surface border border-[#E4DFD5] rounded-2xl shadow-[0_20px_50px_-12px_rgba(31,41,55,0.22)] overflow-hidden ui-transition">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E4DFD5] bg-[#FAF8F3]/85">
          <div>
            <h2 className="text-xl font-semibold text-[#1F2937]">
              {createdResult ? 'Project Room Created' : 'Create Project Room'}
            </h2>
            <p className="text-sm text-[#5F6670] mt-0.5">
              {createdResult
                ? 'Share the capacity-locked invite links below with your team and mentor.'
                : 'Configure seat limits, target submission deadline, and your own role.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (createdResult) {
                onCreated(createdResult.team.id);
              } else {
                onClose();
              }
            }}
            className="p-2 text-[#5F6670] hover:text-[#1F2937] hover:bg-[#EFECE4] rounded-lg ui-transition"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!createdResult ? (
          <form onSubmit={handleSubmit} className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
            {error && (
              <div className="p-3.5 text-sm bg-[#F6EAE8] border border-[#E4C7C2] text-[#94483E] rounded-xl">
                {error}
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-[#1F2937] mb-1.5">
                Project / Team Name *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Autonomous Drone Navigation Benchmark"
                className="w-full px-3.5 py-2.5 text-sm bg-[#FCFBF8] border border-[#DDD7CA] rounded-[10px] focus:outline-none focus:border-[#4A7BA7]"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-[#1F2937] mb-1.5">
                Project Description
              </label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Brief summary of research goals and deliverables..."
                className="w-full px-3.5 py-2.5 text-sm bg-[#FCFBF8] border border-[#DDD7CA] rounded-[10px] focus:outline-none focus:border-[#4A7BA7]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-medium text-[#1F2937] mb-1.5">
                  Target Deadline *
                </label>
                <CustomDatePicker
                  required
                  value={deadline}
                  onChange={setDeadline}
                  ariaLabel="Target Deadline"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-[#1F2937] mb-1.5">
                  Max Team Members
                </label>
                <input
                  type="number"
                  min={adminRole === 'member' ? 1 : 0}
                  max={100}
                  required
                  value={maxMembers}
                  onChange={(e) => setMaxMembers(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 text-sm bg-[#FCFBF8] border border-[#DDD7CA] rounded-[10px] focus:outline-none focus:border-[#4A7BA7]"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-[#1F2937] mb-1.5">
                  Max Project Guides
                </label>
                <input
                  type="number"
                  min={adminRole === 'guide' ? 1 : 0}
                  max={50}
                  required
                  value={maxGuides}
                  onChange={(e) => setMaxGuides(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 text-sm bg-[#FCFBF8] border border-[#DDD7CA] rounded-[10px] focus:outline-none focus:border-[#4A7BA7]"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-[#1F2937] mb-2">
                Your Role in This Room *
              </label>
              <div className="space-y-2.5">
                {[
                  {
                    value: 'member' as const,
                    title: 'Join as Team Member',
                    desc: `Occupies 1 of ${maxMembers} member seats (${remainingMembers} open via invite link) while retaining Admin controls.`,
                  },
                  {
                    value: 'guide' as const,
                    title: 'Join as Project Guide (Mentor)',
                    desc: `Occupies 1 of ${maxGuides} guide seats (${remainingGuides} open via invite link) and adds room to your Multi-Team Dashboard.`,
                  },
                  {
                    value: 'admin_only' as const,
                    title: 'Admin Only',
                    desc: 'Manages room settings, invite links, and seat caps without occupying a member or guide seat.',
                  },
                ].map((opt) => (
                  <label
                    key={opt.value}
                    className={`flex items-start gap-3 p-4 border rounded-xl cursor-pointer ui-transition ${
                      adminRole === opt.value
                        ? 'bg-[#DCE8F5]/60 border-[#4A7BA7]'
                        : 'bg-[#FCFBF8] border-[#E4DFD5] hover:border-[#B9C7D6]'
                    }`}
                  >
                    <input
                      type="radio"
                      name="admin_role"
                      value={opt.value}
                      checked={adminRole === opt.value}
                      onChange={() => {
                        setAdminRole(opt.value);
                        if (opt.value === 'member' && maxMembers < 1) setMaxMembers(1);
                        if (opt.value === 'guide' && maxGuides < 1) setMaxGuides(1);
                      }}
                      className="mt-1 accent-[#4A7BA7]"
                    />
                    <div>
                      <div className="text-sm font-semibold text-[#1F2937]">{opt.title}</div>
                      <div className="text-xs text-[#5F6670] mt-0.5">{opt.desc}</div>
                    </div>
                  </label>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-3 border-t border-[#E4DFD5]">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 text-sm font-medium text-[#5F6670] bg-[#FAF8F3] border border-[#E4DFD5] rounded-[10px] hover:bg-[#EFECE4] ui-transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2.5 text-sm font-medium text-white bg-[#4A7BA7] hover:bg-[#3A658C] rounded-[10px] disabled:opacity-60 ui-transition"
              >
                {submitting ? 'Creating Room...' : 'Create Room & Generate Invites'}
              </button>
            </div>
          </form>
        ) : (
          <div className="p-6 space-y-4">
            <div className="p-4 bg-[#EAF2EE] border border-[#C6DDD2] rounded-xl text-sm text-[#3F6857]">
              Workspace <strong>{createdResult.team.name}</strong> is ready. Dual capacity-enforced
              invite links have been generated.
            </div>

            {createdResult.inviteLinks.map((link) => {
              const fullUrl = `${window.location.origin}/invite/${link.role_type}/${link.token}`;
              const isMemberLink = link.role_type === 'member';
              const seatsAvailable = isMemberLink ? remainingMembers : remainingGuides;
              const cap = isMemberLink ? maxMembers : maxGuides;
              return (
                <div
                  key={link.id}
                  className="p-4 bg-[#FCFBF8] border border-[#E4DFD5] rounded-xl space-y-2.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-[#1F2937]">
                      {isMemberLink ? 'Team Member Invite Link' : 'Project Guide Invite Link'}
                    </span>
                    <span className="text-xs px-2.5 py-1 bg-[#DCE8F5] text-[#2F5375] rounded-lg font-medium">
                      {seatsAvailable} of {cap} seats open
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={fullUrl}
                      className="flex-1 px-3 py-2 text-xs font-mono-code bg-[#FFFFFF] border border-[#E4DFD5] rounded-lg text-[#1F2937]"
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
                  </div>
                </div>
              );
            })}

            <div className="flex justify-end pt-3 border-t border-[#E4DFD5]">
              <button
                type="button"
                onClick={() => onCreated(createdResult.team.id)}
                className="px-5 py-2.5 text-sm font-medium text-white bg-[#4A7BA7] hover:bg-[#3A658C] rounded-[10px] ui-transition"
              >
                Open Project Workspace
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
