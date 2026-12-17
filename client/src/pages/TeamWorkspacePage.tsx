import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  BookOpen,
  Calendar,
  CheckSquare,
  ClipboardList,
  Download,
  FileSpreadsheet,
  Mic,
  Plus,
  Settings,
} from 'lucide-react';
import { apiFetch } from '../api';
import type {
  ActivityLog,
  InviteLink,
  MeetingMinute,
  MemberRole,
  MentorReview,
  Milestone,
  ResearchResource,
  RosterMember,
  Task,
  TeamAnalytics as TeamAnalyticsData,
  TeamSummary,
  User,
  WeeklyCheckin,
} from '../types';
import { RoleBadge } from '../components/Badge';
import { WorkspaceTasks } from '../components/WorkspaceTasks';
import { ResearchRepository } from '../components/ResearchRepository';
import { TeamAnalytics } from '../components/TeamAnalytics';
import { MentorSuite } from '../components/MentorSuite';
import { RoomAdminPanel } from '../components/RoomAdminPanel';
import { DataTransferModal } from '../components/DataTransferModal';
import { DocumentUploadModal } from '../components/DocumentUploadModal';
import { VoiceAssistantModal } from '../components/VoiceAssistantModal';

type TabKey = 'tasks' | 'research' | 'analytics' | 'checkins' | 'mentor' | 'admin';

interface TeamWorkspacePageProps {
  user: User;
  onRefreshTeams: () => Promise<void>;
}

export function TeamWorkspacePage({ user, onRefreshTeams }: TeamWorkspacePageProps) {
  const navigate = useNavigate();
  const { teamId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const numericTeamId = Number(teamId);

  const tabParam = searchParams.get('tab') as TabKey | null;
  const activeTab: TabKey =
    tabParam && ['tasks', 'research', 'analytics', 'checkins', 'mentor', 'admin'].includes(tabParam)
      ? tabParam
      : 'tasks';

  const setTab = (next: TabKey) => {
    setSearchParams({ tab: next });
  };

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [team, setTeam] = useState<TeamSummary | null>(null);
  const [membership, setMembership] = useState<{ role: MemberRole; is_room_admin: number } | null>(
    null
  );
  const [roster, setRoster] = useState<RosterMember[]>([]);
  const [inviteLinks, setInviteLinks] = useState<InviteLink[]>([]);

  const [milestones, setMilestones] = useState<Milestone[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [milestoneReviews, setMilestoneReviews] = useState<MentorReview[]>([]);

  const [research, setResearch] = useState<ResearchResource[]>([]);
  const [researchReviews, setResearchReviews] = useState<MentorReview[]>([]);

  const [analytics, setAnalytics] = useState<TeamAnalyticsData | null>(null);
  const [minutes, setMinutes] = useState<MeetingMinute[]>([]);
  const [checkins, setCheckins] = useState<WeeklyCheckin[]>([]);
  const [activity, setActivity] = useState<ActivityLog[]>([]);

  // Check-in form state
  const [weekLabel, setWeekLabel] = useState(
    `Week of ${new Date().toISOString().slice(0, 10)}`
  );
  const [completedText, setCompletedText] = useState('');
  const [nextUpText, setNextUpText] = useState('');
  const [blockersText, setBlockersText] = useState('');
  const [postingCheckin, setPostingCheckin] = useState(false);
  const [showDataModal, setShowDataModal] = useState(false);
  const [showDocUploadModal, setShowDocUploadModal] = useState(false);
  const [showVoiceModal, setShowVoiceModal] = useState(false);

  const loadWorkspace = useCallback(async () => {
    if (!Number.isInteger(numericTeamId) || numericTeamId <= 0) return;
    setError('');
    try {
      const [teamRes, mileRes, resRes, anaRes, minRes, chkRes, actRes] = await Promise.all([
        apiFetch<{
          team: TeamSummary;
          membership: { role: MemberRole; is_room_admin: number };
          roster: RosterMember[];
          inviteLinks: InviteLink[];
        }>(`/api/teams/${numericTeamId}`),
        apiFetch<{ milestones: Milestone[]; tasks: Task[]; reviews: MentorReview[] }>(
          `/api/teams/${numericTeamId}/milestones`
        ),
        apiFetch<{ resources: ResearchResource[]; reviews: MentorReview[] }>(
          `/api/teams/${numericTeamId}/research`
        ),
        apiFetch<TeamAnalyticsData>(`/api/teams/${numericTeamId}/analytics`),
        apiFetch<{ minutes: MeetingMinute[] }>(`/api/teams/${numericTeamId}/minutes`),
        apiFetch<{ checkins: WeeklyCheckin[] }>(`/api/teams/${numericTeamId}/checkins`),
        apiFetch<{ activity: ActivityLog[] }>(`/api/teams/${numericTeamId}/activity`),
      ]);

      setTeam(teamRes.team);
      setMembership(teamRes.membership);
      setRoster(teamRes.roster);
      setInviteLinks(teamRes.inviteLinks);

      setMilestones(mileRes.milestones);
      setTasks(mileRes.tasks);
      setMilestoneReviews(mileRes.reviews);

      setResearch(resRes.resources);
      setResearchReviews(resRes.reviews);

      setAnalytics(anaRes);
      setMinutes(minRes.minutes);
      setCheckins(chkRes.checkins);
      setActivity(actRes.activity);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load project workspace.');
    } finally {
      setLoading(false);
    }
  }, [numericTeamId]);

  useEffect(() => {
    setLoading(true);
    loadWorkspace();
  }, [loadWorkspace]);

  const handleRefreshAll = async () => {
    await Promise.all([loadWorkspace(), onRefreshTeams()]);
  };

  const handleSubmitCheckin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPostingCheckin(true);
    setError('');
    try {
      await apiFetch(`/api/teams/${numericTeamId}/checkins`, {
        method: 'POST',
        body: JSON.stringify({
          week_label: weekLabel,
          completed_text: completedText,
          next_up_text: nextUpText,
          blockers_text: blockersText,
        }),
      });
      setCompletedText('');
      setNextUpText('');
      setBlockersText('');
      await handleRefreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to log weekly check-in.');
    } finally {
      setPostingCheckin(false);
    }
  };

  if (loading) {
    return (
      <div className="p-10 text-center text-sm text-[#5F6670] glass-surface border border-[#E4DFD5] rounded-2xl">
        Loading project workspace...
      </div>
    );
  }

  if (error || !team || !membership) {
    return (
      <div className="p-6 bg-[#F6EAE8] border border-[#E4C7C2] text-[#94483E] rounded-2xl text-sm">
        {error || 'Workspace not found.'}
      </div>
    );
  }

  const tabs: Array<{ key: TabKey; label: string; icon: React.ReactNode }> = [
    {
      key: 'tasks',
      label: `Milestones & Tasks (${tasks.length})`,
      icon: <CheckSquare className="w-4 h-4" />,
    },
    {
      key: 'research',
      label: `Research Repository (${research.length})`,
      icon: <BookOpen className="w-4 h-4" />,
    },
    {
      key: 'analytics',
      label: 'Charts & Progress',
      icon: <BarChart3 className="w-4 h-4" />,
    },
    {
      key: 'checkins',
      label: `Check-ins & Activity (${checkins.length})`,
      icon: <Activity className="w-4 h-4" />,
    },
    {
      key: 'mentor',
      label: `Mentor MoM & Report (${minutes.length})`,
      icon: <ClipboardList className="w-4 h-4" />,
    },
    {
      key: 'admin',
      label: membership.is_room_admin ? 'Room Admin & Invites' : 'Roster & Seats',
      icon: <Settings className="w-4 h-4" />,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Workspace Header */}
      <div className="glass-surface border border-[#E4DFD5] rounded-2xl p-6 shadow-[0_4px_24px_-6px_rgba(31,41,55,0.06)] space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-3xl font-semibold text-[#1F2937]">{team.name}</h1>
              <RoleBadge role={membership.role} isAdmin={membership.is_room_admin} />
            </div>
            {team.description && (
              <p className="text-base text-[#5F6670] max-w-3xl leading-relaxed">
                {team.description}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 text-xs text-[#5F6670]">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#FAF8F3] border border-[#E4DFD5] rounded-lg">
              <Calendar className="w-3.5 h-3.5 text-[#4A7BA7]" />
              Deadline: <strong className="text-[#1F2937]">{team.deadline.slice(0, 10)}</strong>
            </span>
            <span className="px-3 py-1.5 bg-[#FAF8F3] border border-[#E4DFD5] rounded-lg">
              Members: <strong className="text-[#1F2937]">{team.member_count}/{team.max_members}</strong>
            </span>
            <span className="px-3 py-1.5 bg-[#FAF8F3] border border-[#E4DFD5] rounded-lg">
              Guides: <strong className="text-[#1F2937]">{team.guide_count}/{team.max_guides}</strong>
            </span>
            <button
              type="button"
              onClick={() => setShowVoiceModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#4A7BA7] text-white hover:bg-[#3A658C] rounded-lg font-medium ui-transition"
            >
              <Mic className="w-3.5 h-3.5" /> Voice Assistant
            </button>
            <button
              type="button"
              onClick={() => setShowDocUploadModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#FAF8F3] text-[#1F2937] border border-[#DDD7CA] hover:bg-[#DCE8F5]/60 hover:border-[#4A7BA7] rounded-lg font-medium ui-transition"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#4A7BA7]" /> Upload Previous Work
            </button>
            <button
              type="button"
              onClick={() => setShowDataModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#DCE8F5] text-[#2F5375] border border-[#BBD1E8] hover:bg-[#CBDCEF] rounded-lg font-medium ui-transition"
            >
              <Download className="w-3.5 h-3.5" /> Export / Import
            </button>
          </div>
        </div>

        {/* Workspace Tab Bar */}
        <div className="flex flex-wrap gap-2 pt-4 border-t border-[#E4DFD5]">
          {tabs.map((tab) => {
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setTab(tab.key)}
                className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-[10px] border ui-transition ${
                  active
                    ? 'bg-[#4A7BA7] text-white border-[#4A7BA7] shadow-sm'
                    : 'bg-[#FCFBF8] text-[#5F6670] border-[#E4DFD5] hover:border-[#4A7BA7] hover:text-[#1F2937]'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab Content */}
      {activeTab === 'tasks' && (
        <WorkspaceTasks
          teamId={numericTeamId}
          myRole={membership.role}
          milestones={milestones}
          tasks={tasks}
          reviews={milestoneReviews}
          roster={roster}
          onRefresh={handleRefreshAll}
        />
      )}

      {activeTab === 'research' && (
        <ResearchRepository
          teamId={numericTeamId}
          myRole={membership.role}
          currentUser={user}
          resources={research}
          reviews={researchReviews}
          roster={roster}
          onRefresh={handleRefreshAll}
        />
      )}

      {activeTab === 'analytics' && analytics && <TeamAnalytics analytics={analytics} />}

      {activeTab === 'checkins' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Weekly Check-ins Column */}
          <div className="lg:col-span-7 space-y-5">
            {membership.role === 'member' && (
              <form
                onSubmit={handleSubmitCheckin}
                className="glass-surface border border-[#E4DFD5] rounded-2xl p-6 space-y-4 shadow-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-lg font-semibold text-[#1F2937]">Log Weekly Check-in</h3>
                  <input
                    type="text"
                    value={weekLabel}
                    onChange={(e) => setWeekLabel(e.target.value)}
                    className="px-3 py-1.5 text-sm bg-[#FCFBF8] border border-[#DDD7CA] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#1F2937] mb-1.5">
                    Completed This Week *
                  </label>
                  <textarea
                    rows={2}
                    required
                    value={completedText}
                    onChange={(e) => setCompletedText(e.target.value)}
                    placeholder="Key tasks, experiments, or paper reviews completed..."
                    className="w-full px-3.5 py-2.5 text-sm bg-[#FCFBF8] border border-[#DDD7CA] rounded-[10px]"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#1F2937] mb-1.5">
                    Next Up *
                  </label>
                  <textarea
                    rows={2}
                    required
                    value={nextUpText}
                    onChange={(e) => setNextUpText(e.target.value)}
                    placeholder="Planned deliverables for the upcoming week..."
                    className="w-full px-3.5 py-2.5 text-sm bg-[#FCFBF8] border border-[#DDD7CA] rounded-[10px]"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#1F2937] mb-1.5">
                    Blockers (optional)
                  </label>
                  <input
                    type="text"
                    value={blockersText}
                    onChange={(e) => setBlockersText(e.target.value)}
                    placeholder="Any dependencies or mentor help needed?"
                    className="w-full px-3.5 py-2.5 text-sm bg-[#FCFBF8] border border-[#DDD7CA] rounded-[10px]"
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={postingCheckin}
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#4A7BA7] hover:bg-[#3A658C] rounded-[10px] ui-transition"
                  >
                    <Plus className="w-4 h-4" />
                    {postingCheckin ? 'Submitting...' : 'Post Check-in'}
                  </button>
                </div>
              </form>
            )}

            <div className="glass-surface border border-[#E4DFD5] rounded-2xl overflow-hidden shadow-sm">
              <div className="px-6 py-4 bg-[#FAF8F3]/85 border-b border-[#E4DFD5]">
                <h3 className="text-base font-semibold text-[#1F2937]">
                  Weekly Check-in Timeline ({checkins.length})
                </h3>
              </div>
              <div className="divide-y divide-[#E4DFD5]">
                {checkins.length === 0 ? (
                  <div className="p-8 text-sm text-[#5F6670] text-center">
                    No weekly check-ins logged yet.
                  </div>
                ) : (
                  checkins.map((c) => (
                    <div key={c.id} className="p-5 space-y-2 text-sm">
                      <div className="flex items-center justify-between">
                        <div className="font-semibold text-[#1F2937]">
                          {c.author_name}{' '}
                          <span className="ml-2 px-2.5 py-0.5 text-xs bg-[#DCE8F5] text-[#2F5375] rounded-lg font-medium">
                            {c.week_label}
                          </span>
                        </div>
                        <span className="text-xs text-[#5F6670]">{c.created_at.slice(0, 16)}</span>
                      </div>
                      <div>
                        <span className="font-semibold text-[#3F6857]">Completed: </span>
                        <span className="text-[#1F2937]">{c.completed_text}</span>
                      </div>
                      <div>
                        <span className="font-semibold text-[#2F5375]">Next Up: </span>
                        <span className="text-[#1F2937]">{c.next_up_text}</span>
                      </div>
                      {c.blockers_text && (
                        <div className="p-3 bg-[#F6EAE8] border border-[#E4C7C2] rounded-xl text-xs text-[#94483E]">
                          <strong>Blockers:</strong> {c.blockers_text}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Automatic Activity Feed Column */}
          <div className="lg:col-span-5">
            <div className="glass-surface border border-[#E4DFD5] rounded-2xl overflow-hidden shadow-sm">
              <div className="px-6 py-4 bg-[#FAF8F3]/85 border-b border-[#E4DFD5]">
                <h3 className="text-base font-semibold text-[#1F2937]">
                  Workspace Activity Feed
                </h3>
              </div>
              <div className="divide-y divide-[#E4DFD5] max-h-[640px] overflow-y-auto">
                {activity.length === 0 ? (
                  <div className="p-8 text-sm text-[#5F6670] text-center">No activity yet.</div>
                ) : (
                  activity.map((a) => (
                    <div key={a.id} className="px-5 py-3.5 text-sm space-y-1">
                      <div className="text-[#1F2937]">{a.summary}</div>
                      <div className="text-xs text-[#5F6670] flex justify-between">
                        <span>{a.action_type.replace(/_/g, ' ')}</span>
                        <span>{a.created_at.slice(0, 16)}</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'mentor' && (
        <MentorSuite
          teamId={numericTeamId}
          myRole={membership.role}
          minutes={minutes}
          milestones={milestones}
          roster={roster}
          onRefresh={handleRefreshAll}
        />
      )}

      {activeTab === 'admin' && (
        <RoomAdminPanel
          team={team}
          roster={roster}
          inviteLinks={inviteLinks}
          isRoomAdmin={Boolean(membership.is_room_admin)}
          canDeleteRoom={Boolean(membership.is_room_admin) || membership.role === 'guide'}
          currentUserId={user.id}
          onRefresh={handleRefreshAll}
          onDeleted={async () => {
            await onRefreshTeams();
            navigate('/');
          }}
        />
      )}

      {showDataModal && (
        <DataTransferModal
          teamId={numericTeamId}
          teamName={team.name}
          canImport={membership.role === 'member' || Boolean(membership.is_room_admin)}
          onClose={() => setShowDataModal(false)}
          onImported={handleRefreshAll}
        />
      )}

      {showDocUploadModal && (
        <DocumentUploadModal
          teamId={numericTeamId}
          myRole={membership.role}
          roster={roster}
          onClose={() => setShowDocUploadModal(false)}
          onApplied={handleRefreshAll}
        />
      )}

      {showVoiceModal && (
        <VoiceAssistantModal
          teamId={numericTeamId}
          myRole={membership.role}
          roster={roster}
          onClose={() => setShowVoiceModal(false)}
          onApplied={handleRefreshAll}
        />
      )}
    </div>
  );
}
