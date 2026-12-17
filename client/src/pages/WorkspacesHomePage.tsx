import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Calendar, Plus, Trash2, Users } from 'lucide-react';
import { apiFetch } from '../api';
import type { TeamSummary } from '../types';
import { RoleBadge } from '../components/Badge';
import { CreateRoomModal } from '../components/CreateRoomModal';
import { DeleteRoomModal } from '../components/DeleteRoomModal';

interface WorkspacesHomePageProps {
  teams: TeamSummary[];
  onRefreshTeams: () => Promise<void>;
}

export function WorkspacesHomePage({ teams, onRefreshTeams }: WorkspacesHomePageProps) {
  const navigate = useNavigate();
  const [showCreate, setShowCreate] = useState(false);
  const [roomToDelete, setRoomToDelete] = useState<TeamSummary | null>(null);
  const [deletingRoom, setDeletingRoom] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const handleConfirmDeleteRoom = async () => {
    if (!roomToDelete) return;
    setDeletingRoom(true);
    setDeleteError('');
    try {
      await apiFetch(`/api/teams/${roomToDelete.id}`, { method: 'DELETE' });
      setRoomToDelete(null);
      await onRefreshTeams();
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Unable to delete project room.');
    } finally {
      setDeletingRoom(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E4DFD5] pb-5">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-[#4A7BA7]">
            Workspace Directory
          </div>
          <h1 className="text-3xl font-semibold text-[#1F2937] mt-1">My Project Rooms</h1>
          <p className="text-base text-[#5F6670] mt-1">
            Select a workspace to manage milestones, research literature, check-ins, and room
            invites.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreate(true)}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#4A7BA7] hover:bg-[#3A658C] rounded-[10px] shadow-sm ui-transition"
        >
          <Plus className="w-4 h-4" /> Create Project Room
        </button>
      </div>

      {teams.length === 0 ? (
        <div className="p-12 text-center glass-surface border border-[#E4DFD5] rounded-2xl space-y-4">
          <h2 className="text-xl font-semibold text-[#1F2937]">No Project Rooms Yet</h2>
          <p className="text-sm text-[#5F6670] max-w-md mx-auto">
            Create a new Project Room to generate capacity-locked invite links for your team and
            project guide, or open an invite link shared with you.
          </p>
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#4A7BA7] hover:bg-[#3A658C] rounded-[10px] ui-transition"
          >
            <Plus className="w-4 h-4" /> Create Your First Project Room
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {teams.map((t) => (
            <div
              key={t.id}
              className="glass-surface border border-[#E4DFD5] rounded-2xl p-7 flex flex-col justify-between space-y-5 hover:border-[#4A7BA7] shadow-[0_4px_24px_-6px_rgba(31,41,55,0.06)] ui-transition"
            >
              <div className="space-y-3.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <h2 className="text-xl font-semibold text-[#1F2937] leading-snug">{t.name}</h2>
                  <RoleBadge role={t.my_role} isAdmin={t.my_is_room_admin} />
                </div>

                {t.description && (
                  <p className="text-sm text-[#5F6670] line-clamp-2 leading-relaxed">
                    {t.description}
                  </p>
                )}

                <div className="space-y-1.5">
                  <div className="flex justify-between text-sm">
                    <span className="text-[#5F6670]">Task Completion</span>
                    <span className="font-semibold text-[#1F2937]">
                      {t.completed_tasks}/{t.total_tasks} ({t.progress_pct}%)
                    </span>
                  </div>
                  <div className="h-2.5 bg-[#EFECE4] rounded-full overflow-hidden">
                    <div
                      style={{ width: `${t.progress_pct}%` }}
                      className="h-full bg-[#4A7BA7] rounded-full ui-transition"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-3 text-xs text-[#5F6670] pt-1">
                  <span className="inline-flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-[#4A7BA7]" />
                    Members {t.member_count}/{t.max_members} · Guides {t.guide_count}/{t.max_guides}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="w-4 h-4 text-[#4A7BA7]" />
                    Due {t.deadline.slice(0, 10)}
                  </span>
                </div>
              </div>

              <div className="pt-4 border-t border-[#E4DFD5] flex items-center justify-between">
                <span className="text-xs text-[#5F6670]">
                  {t.overdue_tasks > 0 ? (
                    <span className="text-[#94483E] font-semibold">
                      {t.overdue_tasks} overdue tasks
                    </span>
                  ) : (
                    'No overdue tasks'
                  )}
                </span>
                <div className="flex items-center gap-3">
                  {(Boolean(t.my_is_room_admin) || t.my_role === 'guide') && (
                    <button
                      type="button"
                      onClick={() => {
                        setDeleteError('');
                        setRoomToDelete(t);
                      }}
                      title="Delete project room"
                      aria-label={`Delete ${t.name}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-[#94483E] bg-[#F9EDEB] border border-[#E4C7C2] hover:bg-[#F3DFDC] ui-transition cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>Delete</span>
                    </button>
                  )}
                  <Link
                    to={`/teams/${t.id}`}
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#4A7BA7] hover:text-[#3A658C]"
                  >
                    Enter Workspace <ArrowRight className="w-4 h-4" />
                  </Link>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {showCreate && (
        <CreateRoomModal
          onClose={() => setShowCreate(false)}
          onCreated={async (teamId) => {
            setShowCreate(false);
            await onRefreshTeams();
            navigate(`/teams/${teamId}`);
          }}
        />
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
