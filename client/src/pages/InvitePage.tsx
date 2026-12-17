import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Lock, Users } from 'lucide-react';
import { ApiError, apiFetch } from '../api';
import type { User } from '../types';

interface InvitePreview {
  team_id: number;
  team_name: string;
  team_description: string;
  deadline: string;
  role_type: 'member' | 'guide';
  is_active: boolean;
  used_seats: number;
  max_seats: number;
  is_full: boolean;
  existing_role: string | null;
}

interface InvitePageProps {
  user: User | null;
  onJoined: () => Promise<void>;
}

export function InvitePage({ user, onJoined }: InvitePageProps) {
  const { roleType, token } = useParams();
  const navigate = useNavigate();

  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [joinedInfo, setJoinedInfo] = useState<{
    teamId: number;
    teamName: string;
    status: string;
  } | null>(null);

  const attemptedRedeem = useRef(false);
  const invitePath = `/invite/${roleType}/${token}`;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    apiFetch<{ invite: InvitePreview }>(`/api/invites/${roleType}/${token}`)
      .then((res) => {
        if (!cancelled) setPreview(res.invite);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load invitation.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [roleType, token]);

  useEffect(() => {
    if (!user || !preview || attemptedRedeem.current) return;
    attemptedRedeem.current = true;

    apiFetch<{ status: string; teamId: number; teamName: string; role: string }>(
      `/api/invites/${roleType}/${token}/redeem`,
      { method: 'POST' }
    )
      .then(async (res) => {
        sessionStorage.removeItem('pending_invite_path');
        setJoinedInfo({ teamId: res.teamId, teamName: res.teamName, status: res.status });
        await onJoined();
        setTimeout(() => {
          navigate(`/teams/${res.teamId}`, { replace: true });
        }, 700);
      })
      .catch((err) => {
        sessionStorage.removeItem('pending_invite_path');
        if (err instanceof ApiError) {
          setError(err.message);
        } else {
          setError(err instanceof Error ? err.message : 'Unable to complete enrollment.');
        }
      });
  }, [user, preview, roleType, token, navigate, onJoined]);

  const handleAuthRedirect = (mode: 'login' | 'signup') => {
    sessionStorage.setItem('pending_invite_path', invitePath);
    navigate(`/auth?mode=${mode}&invite=${encodeURIComponent(invitePath)}`);
  };

  const roleLabel = roleType === 'guide' ? 'Project Guide (Mentor)' : 'Team Member';

  return (
    <div className="min-h-screen flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-xl glass-surface border border-[#E4DFD5] rounded-2xl shadow-[0_20px_50px_-12px_rgba(31,41,55,0.16)] overflow-hidden">
        <div className="px-7 py-5 bg-[#FAF8F3]/85 border-b border-[#E4DFD5] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img src="/logo-mark.png" alt="ScholarTrack" className="w-10 h-10 object-contain" />
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-[#4A7BA7]">
                ScholarTrack Workspace Invitation
              </div>
              <h1 className="text-xl font-semibold text-[#1F2937] mt-0.5">
                Join as {roleLabel}
              </h1>
            </div>
          </div>
          <Users className="w-6 h-6 text-[#4A7BA7]" />
        </div>

        <div className="p-7 space-y-5">
          {loading ? (
            <div className="text-sm text-[#5F6670] py-8 text-center">
              Verifying invitation token...
            </div>
          ) : joinedInfo ? (
            <div className="p-5 bg-[#EAF2EE] border border-[#C6DDD2] rounded-xl flex items-start gap-3 text-sm text-[#3F6857]">
              <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">
                  {joinedInfo.status === 'already_member'
                    ? `You are already enrolled in ${joinedInfo.teamName}.`
                    : `Successfully joined ${joinedInfo.teamName}!`}
                </div>
                <div className="text-xs mt-1">Redirecting you to the project workspace...</div>
              </div>
            </div>
          ) : (
            <>
              {preview && (
                <div className="p-5 bg-[#FCFBF8] border border-[#E4DFD5] rounded-xl space-y-2.5">
                  <div className="text-lg font-semibold text-[#1F2937]">
                    {preview.team_name}
                  </div>
                  {preview.team_description && (
                    <p className="text-sm text-[#5F6670]">{preview.team_description}</p>
                  )}
                  <div className="pt-2 flex flex-wrap gap-4 text-xs text-[#5F6670]">
                    <span>
                      Assigned Role: <strong className="text-[#1F2937]">{roleLabel}</strong>
                    </span>
                    <span>
                      Seats:{' '}
                      <strong className="text-[#1F2937]">
                        {preview.used_seats}/{preview.max_seats}
                      </strong>
                    </span>
                    <span>
                      Deadline:{' '}
                      <strong className="text-[#1F2937]">{preview.deadline.slice(0, 10)}</strong>
                    </span>
                  </div>
                </div>
              )}

              {error ? (
                <div className="p-4 bg-[#F6EAE8] border border-[#E4C7C2] rounded-xl flex items-start gap-3 text-sm text-[#94483E]">
                  <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold">Enrollment Blocked</div>
                    <div className="text-xs mt-1">{error}</div>
                  </div>
                </div>
              ) : preview && !preview.is_active ? (
                <div className="p-4 bg-[#F7EFE1] border border-[#E6D5B8] rounded-xl flex items-start gap-3 text-sm text-[#8B6229]">
                  <Lock className="w-5 h-5 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold">Invite Link Paused</div>
                    <div className="text-xs mt-1">
                      This invite link is currently paused by the Room Admin.
                    </div>
                  </div>
                </div>
              ) : preview && preview.is_full && (!user || !preview.existing_role) ? (
                <div className="p-4 bg-[#F6EAE8] border border-[#E4C7C2] rounded-xl flex items-start gap-3 text-sm text-[#94483E]">
                  <Lock className="w-5 h-5 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold">
                      This invite link has reached its maximum capacity.
                    </div>
                    <div className="text-xs mt-1">
                      All {preview.max_seats} {roleType} seats are currently occupied. Ask the Room
                      Admin to adjust the seat cap or free a seat.
                    </div>
                  </div>
                </div>
              ) : null}

              {!user && preview && preview.is_active && !preview.is_full && (
                <div className="space-y-3 pt-1">
                  <p className="text-sm text-[#5F6670]">
                    Sign in or create an account to claim your seat. Your invitation will be
                    completed automatically after authentication.
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => handleAuthRedirect('login')}
                      className="py-2.5 text-sm font-medium text-[#1F2937] bg-[#FAF8F3] border border-[#E4DFD5] hover:bg-[#EFECE4] rounded-[10px] ui-transition"
                    >
                      Sign In to Join
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAuthRedirect('signup')}
                      className="py-2.5 text-sm font-medium text-white bg-[#4A7BA7] hover:bg-[#3A658C] rounded-[10px] ui-transition"
                    >
                      Create Account &amp; Join
                    </button>
                  </div>
                </div>
              )}

              <div className="pt-3 border-t border-[#E4DFD5] flex justify-end">
                <Link
                  to="/"
                  className="text-sm font-medium text-[#4A7BA7] hover:underline"
                >
                  Return to Dashboard
                </Link>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
