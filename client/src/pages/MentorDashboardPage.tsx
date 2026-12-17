import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  BookOpen,
  Clock,
  Trash2,
  Users,
} from 'lucide-react';
import { apiFetch } from '../api';
import type { MentorOverviewTeam, TeamSummary } from '../types';
import { RoleBadge } from '../components/Badge';
import { DeleteRoomModal } from '../components/DeleteRoomModal';

interface MentorDashboardPageProps {
  mode: 'overview' | 'health';
  allTeams?: TeamSummary[];
  onRefreshTeams?: () => Promise<void>;
}

export function MentorDashboardPage({
  mode,
  allTeams = [],
  onRefreshTeams,
}: MentorDashboardPageProps) {
  const [teams, setTeams] = useState<MentorOverviewTeam[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [roomToDelete, setRoomToDelete] = useState<{ id: number; name: string } | null>(null);
  const [deletingRoom, setDeletingRoom] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const handleConfirmDeleteRoom = async () => {
    if (!roomToDelete) return;
    setDeletingRoom(true);
    setDeleteError('');
    try {
      await apiFetch(`/api/teams/${roomToDelete.id}`, { method: 'DELETE' });
      const deletedId = roomToDelete.id;
      setRoomToDelete(null);
      setTeams((prev) => prev.filter((item) => item.id !== deletedId));
      await onRefreshTeams?.();
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Unable to delete project room.');
    } finally {
      setDeletingRoom(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    apiFetch<{ teams: MentorOverviewTeam[] }>('/api/mentor/overview')
      .then((res) => {
        if (!cancelled) setTeams(res.teams);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to load mentor view.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const healthSorted = [...teams].sort(
    (a, b) => b.overdue_tasks - a.overdue_tasks || a.milestone_completion_pct - b.milestone_completion_pct
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E4DFD5] pb-5">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-[#4A7BA7]">
            Project Guide Console
          </div>
          <h1 className="text-3xl font-semibold text-[#1F2937] mt-1">
            {mode === 'overview'
              ? 'Multi-Team Overview Dashboard'
              : 'Cross-Team Health & Comparison View'}
          </h1>
          <p className="text-base text-[#5F6670] mt-1">
            {mode === 'overview'
              ? 'Monitor progress, overdue deliverables, and recent activity across all supervised teams.'
              : 'Compare milestone completion rates and overdue risks side-by-side across your mentored teams.'}
          </p>
        </div>

        <div className="inline-flex border border-[#E4DFD5] rounded-xl bg-[#FAF8F3] p-1 gap-1">
          <Link
            to="/mentor"
            className={`px-4 py-2 text-sm font-medium rounded-lg ui-transition ${
              mode === 'overview'
                ? 'bg-[#FFFFFF] text-[#1F2937] border border-[#E4DFD5] shadow-sm'
                : 'text-[#5F6670] hover:text-[#1F2937]'
            }`}
          >
            Team Cards Overview
          </Link>
          <Link
            to="/mentor/health"
            className={`px-4 py-2 text-sm font-medium rounded-lg ui-transition ${
              mode === 'health'
                ? 'bg-[#FFFFFF] text-[#1F2937] border border-[#E4DFD5] shadow-sm'
                : 'text-[#5F6670] hover:text-[#1F2937]'
            }`}
          >
            Cross-Team Health View
          </Link>
          {allTeams.length > 0 && (
            <Link
              to="/workspaces"
              className="px-4 py-2 text-sm font-medium rounded-lg text-[#5F6670] hover:text-[#1F2937] ui-transition"
            >
              All Project Rooms ({allTeams.length})
            </Link>
          )}
        </div>
      </div>

      {error && (
        <div className="p-4 text-sm bg-[#F6EAE8] border border-[#E4C7C2] text-[#94483E] rounded-xl">
          {error}
        </div>
      )}

      {loading ? (
        <div className="p-10 text-center text-sm text-[#5F6670] glass-surface border border-[#E4DFD5] rounded-2xl">
          Loading supervised teams...
        </div>
      ) : teams.length === 0 ? (
        <div className="p-10 text-center glass-surface border border-[#E4DFD5] rounded-2xl space-y-2">
          <div className="text-base font-semibold text-[#1F2937]">
            You are not supervising any teams as a Project Guide yet.
          </div>
          <p className="text-sm text-[#5F6670]">
            Join a workspace via a Project Guide invite link or create a room and choose "Join as
            Project Guide".
          </p>
        </div>
      ) : mode === 'overview' ? (
        /* Multi-Team Overview Grid */
        <div className="space-y-8">
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {teams.map((t) => {
            const hasOverdue = t.overdue_tasks > 0;
            return (
              <div
                key={t.id}
                className="glass-surface border border-[#E4DFD5] rounded-2xl p-7 flex flex-col justify-between space-y-5 hover:border-[#4A7BA7] shadow-[0_4px_24px_-6px_rgba(31,41,55,0.06)] ui-transition"
              >
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="text-xl font-semibold text-[#1F2937] leading-snug">
                      {t.name}
                    </h2>
                    {hasOverdue ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold bg-[#F6EAE8] text-[#94483E] border border-[#E4C7C2] rounded-lg shrink-0">
                        <AlertTriangle className="w-3.5 h-3.5" /> {t.overdue_tasks} Overdue
                      </span>
                    ) : (
                      <span className="px-2.5 py-1 text-xs font-medium bg-[#EAF2EE] text-[#3F6857] border border-[#C6DDD2] rounded-lg shrink-0">
                        On Track
                      </span>
                    )}
                  </div>

                  {t.description && (
                    <p className="text-sm text-[#5F6670] line-clamp-2 leading-relaxed">
                      {t.description}
                    </p>
                  )}

                  {/* Overall Progress */}
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-sm">
                      <span className="text-[#5F6670]">Overall Progress</span>
                      <span className="font-semibold text-[#1F2937]">{t.progress_pct}%</span>
                    </div>
                    <div className="h-2.5 bg-[#EFECE4] rounded-full overflow-hidden">
                      <div
                        style={{ width: `${t.progress_pct}%` }}
                        className="h-full bg-[#4A7BA7] rounded-full ui-transition"
                      />
                    </div>
                  </div>

                  {/* Metadata Grid */}
                  <div className="grid grid-cols-2 gap-3 pt-1 text-xs">
                    <div className="p-3 bg-[#FAF8F3] border border-[#E4DFD5] rounded-xl">
                      <div className="text-[#5F6670] flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-[#4A7BA7]" /> Team Size
                      </div>
                      <div className="font-semibold text-sm text-[#1F2937] mt-1">
                        {t.member_count}/{t.max_members} Members
                      </div>
                    </div>
                    <div className="p-3 bg-[#FAF8F3] border border-[#E4DFD5] rounded-xl">
                      <div className="text-[#5F6670] flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-[#4A7BA7]" /> Last Activity
                      </div>
                      <div className="font-semibold text-sm text-[#1F2937] mt-1 truncate">
                        {t.last_activity_at.slice(0, 10)}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="pt-4 border-t border-[#E4DFD5] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Link
                      to={`/teams/${t.id}?tab=analytics`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#DCE8F5] text-[#2F5375] rounded-lg hover:bg-[#CBDCEF] ui-transition"
                    >
                      <BarChart3 className="w-3.5 h-3.5" /> Charts
                    </Link>
                    <Link
                      to={`/teams/${t.id}?tab=research`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#FAF8F3] border border-[#E4DFD5] text-[#1F2937] rounded-lg hover:bg-[#EFECE4] ui-transition"
                    >
                      <BookOpen className="w-3.5 h-3.5" /> Papers ({t.research_count})
                    </Link>
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setDeleteError('');
                        setRoomToDelete({ id: t.id, name: t.name });
                      }}
                      title="Delete project room"
                      aria-label={`Delete ${t.name}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-[#94483E] bg-[#F9EDEB] border border-[#E4C7C2] hover:bg-[#F3DFDC] ui-transition cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>Delete</span>
                    </button>
                    <Link
                      to={`/teams/${t.id}`}
                      className="inline-flex items-center gap-1 text-sm font-semibold text-[#4A7BA7] hover:text-[#3A658C]"
                    >
                      Open Room <ArrowRight className="w-4 h-4" />
                    </Link>
                  </div>
                </div>
              </div>
            );
          })}
          </div>

          {(() => {
            const guideIds = new Set(teams.map((gt) => gt.id));
            const otherRooms = allTeams.filter((item) => !guideIds.has(item.id));
            if (otherRooms.length === 0) return null;
            return (
              <div className="space-y-4 pt-4 border-t border-[#E4DFD5]">
                <div>
                  <h2 className="text-lg font-semibold text-[#1F2937]">
                    Other Rooms You Belong To ({otherRooms.length})
                  </h2>
                  <p className="text-sm text-[#5F6670]">
                    Rooms where your role is Team Member or Admin Only (not enrolled as Project Guide).
                  </p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
                  {otherRooms.map((r) => (
                    <div
                      key={r.id}
                      className="glass-surface border border-[#E4DFD5] rounded-2xl p-7 flex flex-col justify-between space-y-4 hover:border-[#4A7BA7] shadow-[0_4px_24px_-6px_rgba(31,41,55,0.06)] ui-transition"
                    >
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <h3 className="text-xl font-semibold text-[#1F2937] leading-snug">
                            {r.name}
                          </h3>
                          <RoleBadge role={r.my_role} isAdmin={r.my_is_room_admin} />
                        </div>
                        {r.description && (
                          <p className="text-sm text-[#5F6670] line-clamp-2 leading-relaxed">
                            {r.description}
                          </p>
                        )}
                        <div className="space-y-1.5">
                          <div className="flex justify-between text-sm">
                            <span className="text-[#5F6670]">Overall Progress</span>
                            <span className="font-semibold text-[#1F2937]">{r.progress_pct}%</span>
                          </div>
                          <div className="h-2.5 bg-[#EFECE4] rounded-full overflow-hidden">
                            <div
                              style={{ width: `${r.progress_pct}%` }}
                              className="h-full bg-[#4A7BA7] rounded-full ui-transition"
                            />
                          </div>
                        </div>
                      </div>
                      <div className="pt-4 border-t border-[#E4DFD5] flex items-center justify-between">
                        <span className="text-xs text-[#5F6670]">
                          Members {r.member_count}/{r.max_members} · Guides {r.guide_count}/{r.max_guides}
                        </span>
                        <div className="flex items-center gap-3">
                          {Boolean(r.my_is_room_admin) && (
                            <button
                              type="button"
                              onClick={() => {
                                setDeleteError('');
                                setRoomToDelete({ id: r.id, name: r.name });
                              }}
                              title="Delete project room"
                              aria-label={`Delete ${r.name}`}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-[#94483E] bg-[#F9EDEB] border border-[#E4C7C2] hover:bg-[#F3DFDC] ui-transition cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                              <span>Delete</span>
                            </button>
                          )}
                          <Link
                            to={`/teams/${r.id}`}
                            className="inline-flex items-center gap-1 text-sm font-semibold text-[#4A7BA7] hover:text-[#3A658C]"
                          >
                            Open Room <ArrowRight className="w-4 h-4" />
                          </Link>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}
        </div>
      ) : (
        /* Cross-Team Health View */
        <div className="space-y-6">
          <div className="glass-surface border border-[#E4DFD5] rounded-2xl p-6 space-y-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-semibold text-[#1F2937]">
                  Milestone Completion &amp; Overdue Comparison
                </h2>
                <p className="text-sm text-[#5F6670]">
                  Teams sorted by overdue risk and milestone completion percentage
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs text-[#5F6670]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 bg-[#4A7BA7] rounded-sm" /> Milestone Completion %
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 bg-[#B56357] rounded-sm" /> Overdue Alert
                </span>
              </div>
            </div>

            <div className="space-y-3">
              {healthSorted.map((t) => (
                <div
                  key={t.id}
                  className="p-4 bg-[#FCFBF8] border border-[#E4DFD5] rounded-xl grid grid-cols-1 md:grid-cols-12 gap-3 items-center"
                >
                  <div className="md:col-span-4">
                    <Link
                      to={`/teams/${t.id}`}
                      className="text-base font-semibold text-[#1F2937] hover:text-[#4A7BA7]"
                    >
                      {t.name}
                    </Link>
                    <div className="text-xs text-[#5F6670] mt-0.5">
                      Deadline: {t.deadline.slice(0, 10)} · {t.completed_milestones}/
                      {t.total_milestones} milestones
                    </div>
                  </div>

                  <div className="md:col-span-6 space-y-1">
                    <div className="h-4 bg-[#EFECE4] rounded-full overflow-hidden">
                      <div
                        style={{ width: `${t.milestone_completion_pct}%` }}
                        className="h-full bg-[#4A7BA7] rounded-full ui-transition"
                      />
                    </div>
                  </div>

                  <div className="md:col-span-2 flex items-center justify-end gap-2 text-xs">
                    <span className="font-semibold text-sm text-[#1F2937]">
                      {t.milestone_completion_pct}%
                    </span>
                    {t.overdue_tasks > 0 ? (
                      <span className="px-2.5 py-1 bg-[#F6EAE8] text-[#94483E] border border-[#E4C7C2] rounded-lg font-semibold">
                        {t.overdue_tasks} overdue
                      </span>
                    ) : (
                      <span className="px-2.5 py-1 bg-[#EAF2EE] text-[#3F6857] border border-[#C6DDD2] rounded-lg">
                        0 overdue
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Summary Comparison Table */}
          <div className="glass-surface border border-[#E4DFD5] rounded-2xl overflow-x-auto shadow-sm">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-[#FAF8F3] border-b border-[#E4DFD5] text-xs text-[#5F6670] uppercase tracking-wider">
                  <th className="py-3.5 px-5 font-semibold">Project Team</th>
                  <th className="py-3.5 px-3 font-semibold">Members</th>
                  <th className="py-3.5 px-3 font-semibold">Milestone Completion</th>
                  <th className="py-3.5 px-3 font-semibold">Tasks (Done / Total)</th>
                  <th className="py-3.5 px-3 font-semibold">Overdue</th>
                  <th className="py-3.5 px-3 font-semibold">Blocked</th>
                  <th className="py-3.5 px-3 font-semibold">Papers Reviewed</th>
                  <th className="py-3.5 px-5 font-semibold text-right">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4DFD5]">
                {healthSorted.map((t) => (
                  <tr key={t.id} className="hover:bg-[#FCFBF8] ui-transition">
                    <td className="py-3.5 px-5 font-semibold text-[#1F2937]">{t.name}</td>
                    <td className="py-3.5 px-3 text-[#5F6670]">
                      {t.member_count}/{t.max_members}
                    </td>
                    <td className="py-3.5 px-3 font-medium text-[#1F2937]">
                      {t.milestone_completion_pct}% ({t.completed_milestones}/{t.total_milestones})
                    </td>
                    <td className="py-3.5 px-3 text-[#5F6670]">
                      {t.completed_tasks}/{t.total_tasks} ({t.progress_pct}%)
                    </td>
                    <td className="py-3.5 px-3">
                      {t.overdue_tasks > 0 ? (
                        <span className="px-2.5 py-1 text-xs bg-[#F6EAE8] text-[#94483E] border border-[#E4C7C2] rounded-lg font-semibold">
                          {t.overdue_tasks}
                        </span>
                      ) : (
                        <span className="text-[#3F6857]">0</span>
                      )}
                    </td>
                    <td className="py-3.5 px-3 text-[#5F6670]">{t.blocked_tasks}</td>
                    <td className="py-3.5 px-3 text-[#5F6670]">
                      {t.reviewed_research_count}/{t.research_count}
                    </td>
                    <td className="py-3.5 px-5 text-right">
                      <Link
                        to={`/teams/${t.id}?tab=analytics`}
                        className="text-[#4A7BA7] font-semibold hover:underline"
                      >
                        View Charts →
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {roomToDelete && (
        <DeleteRoomModal
          teamName={roomToDelete.name}
          busy={deletingRoom}
          error={deleteError}
          onCancel={() => !deletingRoom && setRoomToDelete(null)}
          onConfirm={handleConfirmDeleteRoom}
        />
      )}
    </div>
  );
}
