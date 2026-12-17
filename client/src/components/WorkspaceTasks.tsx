import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Columns3,
  ExternalLink,
  List,
  MessageSquarePlus,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch } from '../api';
import type {
  AttachmentLink,
  MemberRole,
  MentorReview,
  Milestone,
  RosterMember,
  Task,
  WorkStatus,
} from '../types';
import { ApprovalBadge, WorkStatusBadge } from './Badge';
import { CustomSelect } from './CustomSelect';
import { CustomDatePicker } from './CustomDatePicker';

const CATEGORIES: Array<'All' | WorkStatus> = [
  'All',
  'Pending',
  'In Progress',
  'In Review',
  'Completed',
  'Blocked',
];

const KANBAN_STATUSES: WorkStatus[] = [
  'Pending',
  'In Progress',
  'In Review',
  'Completed',
  'Blocked',
];

interface WorkspaceTasksProps {
  teamId: number;
  myRole: MemberRole;
  milestones: Milestone[];
  tasks: Task[];
  reviews: MentorReview[];
  roster: RosterMember[];
  onRefresh: () => void;
}

export function WorkspaceTasks({
  teamId,
  myRole,
  milestones,
  tasks,
  reviews,
  roster,
  onRefresh,
}: WorkspaceTasksProps) {
  const canEditWork = myRole === 'member';
  const canReviewAsGuide = myRole === 'guide';

  const [viewMode, setViewMode] = useState<'list' | 'kanban'>('list');
  const [statusFilter, setStatusFilter] = useState<'All' | WorkStatus>('All');
  const [error, setError] = useState('');

  // Milestone modal state
  const [milestoneModal, setMilestoneModal] = useState<{
    open: boolean;
    editing: Milestone | null;
  }>({ open: false, editing: null });
  const [mTitle, setMTitle] = useState('');
  const [mDesc, setMDesc] = useState('');
  const [mStatus, setMStatus] = useState<WorkStatus>('Pending');
  const [mStart, setMStart] = useState('');
  const [mEnd, setMEnd] = useState('');
  const [mActualEnd, setMActualEnd] = useState('');

  // Task modal state
  const [taskModal, setTaskModal] = useState<{ open: boolean; editing: Task | null }>({
    open: false,
    editing: null,
  });
  const [tTitle, setTTitle] = useState('');
  const [tDesc, setTDesc] = useState('');
  const [tMilestoneId, setTMilestoneId] = useState<string>('');
  const [tAssigneeId, setTAssigneeId] = useState<string>('');
  const [tStatus, setTStatus] = useState<WorkStatus>('Pending');
  const [tDueDate, setTDueDate] = useState('');
  const [tBlocker, setTBlocker] = useState('');
  const [tDepUrl, setTDepUrl] = useState('');
  const [tAttachments, setTAttachments] = useState<AttachmentLink[]>([]);
  const [newAttLabel, setNewAttLabel] = useState('');
  const [newAttUrl, setNewAttUrl] = useState('');

  // Guide Review Modal
  const [reviewModal, setReviewModal] = useState<Milestone | null>(null);
  const [rDecision, setRDecision] = useState<'Approved' | 'Needs Revision' | 'Comment'>('Approved');
  const [rComment, setRComment] = useState('');

  const teamMembers = useMemo(() => roster.filter((r) => r.role === 'member'), [roster]);

  const statusOptions = useMemo(
    () => KANBAN_STATUSES.map((st) => ({ value: st, label: st })),
    []
  );

  const milestoneOptions = useMemo(
    () => [
      { value: '', label: 'General (No Milestone)' },
      ...milestones.map((m) => ({ value: String(m.id), label: m.title })),
    ],
    [milestones]
  );

  const assigneeOptions = useMemo(
    () => [
      { value: '', label: 'Unassigned' },
      ...teamMembers.map((m) => ({ value: String(m.user_id), label: m.name })),
    ],
    [teamMembers]
  );

  const today = new Date().toISOString().slice(0, 10);

  const filteredTasks = useMemo(() => {
    if (statusFilter === 'All') return tasks;
    return tasks.filter((t) => t.status === statusFilter);
  }, [tasks, statusFilter]);

  const countsByStatus = useMemo(() => {
    const map: Record<string, number> = { All: tasks.length };
    for (const st of KANBAN_STATUSES) map[st] = 0;
    for (const t of tasks) map[t.status] = (map[t.status] ?? 0) + 1;
    return map;
  }, [tasks]);

  const openNewMilestone = () => {
    const todayStr = new Date().toISOString().slice(0, 10);
    const twoWeeks = new Date();
    twoWeeks.setDate(twoWeeks.getDate() + 14);
    setMTitle('');
    setMDesc('');
    setMStatus('Pending');
    setMStart(todayStr);
    setMEnd(twoWeeks.toISOString().slice(0, 10));
    setMActualEnd('');
    setMilestoneModal({ open: true, editing: null });
  };

  const openEditMilestone = (m: Milestone) => {
    setMTitle(m.title);
    setMDesc(m.description);
    setMStatus(m.status);
    setMStart(m.planned_start.slice(0, 10));
    setMEnd(m.planned_end.slice(0, 10));
    setMActualEnd(m.actual_end ? m.actual_end.slice(0, 10) : '');
    setMilestoneModal({ open: true, editing: m });
  };

  const saveMilestone = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const payload = {
        title: mTitle,
        description: mDesc,
        status: mStatus,
        planned_start: mStart,
        planned_end: mEnd,
        actual_end: mActualEnd || null,
      };
      if (milestoneModal.editing) {
        await apiFetch(`/api/teams/${teamId}/milestones/${milestoneModal.editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch(`/api/teams/${teamId}/milestones`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setMilestoneModal({ open: false, editing: null });
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save milestone.');
    }
  };

  const deleteMilestone = async (m: Milestone) => {
    setError('');
    try {
      await apiFetch(`/api/teams/${teamId}/milestones/${m.id}`, { method: 'DELETE' });
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete milestone.');
    }
  };

  const openNewTask = (defaultMilestoneId?: number | null, defaultStatus?: WorkStatus) => {
    setTTitle('');
    setTDesc('');
    setTMilestoneId(defaultMilestoneId ? String(defaultMilestoneId) : '');
    setTAssigneeId('');
    setTStatus(defaultStatus || 'Pending');
    setTDueDate('');
    setTBlocker('');
    setTDepUrl('');
    setTAttachments([]);
    setNewAttLabel('');
    setNewAttUrl('');
    setTaskModal({ open: true, editing: null });
  };

  const openEditTask = (t: Task) => {
    setTTitle(t.title);
    setTDesc(t.description);
    setTMilestoneId(t.milestone_id ? String(t.milestone_id) : '');
    setTAssigneeId(t.assignee_id ? String(t.assignee_id) : '');
    setTStatus(t.status);
    setTDueDate(t.due_date ? t.due_date.slice(0, 10) : '');
    setTBlocker(t.blocker_reason || '');
    setTDepUrl(t.dependency_url || '');
    setTAttachments(t.attachment_links || []);
    setNewAttLabel('');
    setNewAttUrl('');
    setTaskModal({ open: true, editing: t });
  };

  const addAttachmentDraft = () => {
    if (!newAttUrl.trim()) return;
    setTAttachments([
      ...tAttachments,
      { label: newAttLabel.trim() || newAttUrl.trim(), url: newAttUrl.trim() },
    ]);
    setNewAttLabel('');
    setNewAttUrl('');
  };

  const saveTask = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const payload = {
        milestone_id: tMilestoneId ? Number(tMilestoneId) : null,
        title: tTitle,
        description: tDesc,
        status: tStatus,
        blocker_reason: tBlocker,
        dependency_url: tDepUrl,
        assignee_id: tAssigneeId ? Number(tAssigneeId) : null,
        due_date: tDueDate || null,
        attachment_links: tAttachments,
      };
      if (taskModal.editing) {
        await apiFetch(`/api/teams/${teamId}/tasks/${taskModal.editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch(`/api/teams/${teamId}/tasks`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setTaskModal({ open: false, editing: null });
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save task.');
    }
  };

  const quickMoveTask = async (taskId: number, status: WorkStatus) => {
    setError('');
    try {
      await apiFetch(`/api/teams/${teamId}/tasks/${taskId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update task status.');
    }
  };

  const deleteTask = async (taskId: number) => {
    setError('');
    try {
      await apiFetch(`/api/teams/${teamId}/tasks/${taskId}`, { method: 'DELETE' });
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete task.');
    }
  };

  const submitGuideReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewModal) return;
    setError('');
    try {
      await apiFetch(`/api/teams/${teamId}/reviews`, {
        method: 'POST',
        body: JSON.stringify({
          target_type: 'milestone',
          target_id: reviewModal.id,
          decision: rDecision,
          comment: rComment,
        }),
      });
      setReviewModal(null);
      setRComment('');
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit mentor review.');
    }
  };

  const renderTaskCard = (task: Task, compact = false) => {
    const isOverdue = task.status !== 'Completed' && task.due_date && task.due_date < today;
    return (
      <div
        key={task.id}
        className={`bg-[#FFFFFF]/95 border border-[#E4DFD5] rounded-xl ${
          compact ? 'p-4' : 'p-5'
        } hover:border-[#4A7BA7]/60 shadow-[0_2px_10px_-4px_rgba(31,41,55,0.05)] ui-transition space-y-3`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="text-[15px] font-semibold text-[#1F2937] leading-snug">
              {task.title}
            </div>
            {task.description && !compact && (
              <p className="text-sm text-[#5F6670] mt-1 leading-relaxed">{task.description}</p>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <WorkStatusBadge status={task.status} />
            {canEditWork && (
              <>
                <button
                  type="button"
                  onClick={() => openEditTask(task)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#5F6670] hover:text-[#1F2937] bg-[#FAF8F3] border border-[#E4DFD5] hover:border-[#B9C7D6] rounded-lg ui-transition cursor-pointer"
                  title="Edit task"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Edit</span>
                </button>
                <button
                  type="button"
                  onClick={() => deleteTask(task.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#94483E] bg-[#F9EDEB] border border-[#E4C7C2] hover:bg-[#F3DFDC] rounded-lg ui-transition cursor-pointer"
                  title="Delete task"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              </>
            )}
          </div>
        </div>

        {task.status === 'Blocked' && task.blocker_reason && (
          <div className="p-3 bg-[#F6EAE8]/90 border border-[#E4C7C2] rounded-xl text-sm text-[#94483E] flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <span className="font-semibold">Blocker:</span> {task.blocker_reason}
              {task.dependency_url && (
                <a
                  href={task.dependency_url}
                  target="_blank"
                  rel="noreferrer"
                  className="ml-2 underline inline-flex items-center gap-1"
                >
                  Dependency <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-[#5F6670]">
          <div className="flex flex-wrap items-center gap-3">
            <span>
              {task.assignee_name ? (
                <>
                  Assignee: <strong className="text-[#1F2937] font-medium">{task.assignee_name}</strong>
                </>
              ) : (
                'Unassigned'
              )}
            </span>
            {task.due_date && (
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-lg border ${
                  isOverdue
                    ? 'bg-[#F7EFE1] text-[#8B6229] border-[#E6D5B8] font-semibold'
                    : 'bg-[#FAF8F3] border-[#E4DFD5]'
                }`}
              >
                <Calendar className="w-3.5 h-3.5" />
                {task.due_date.slice(0, 10)}
                {isOverdue && ' (Overdue)'}
              </span>
            )}
          </div>

          {canEditWork && (
            <div className="w-40">
              <CustomSelect
                size="sm"
                value={task.status}
                onChange={(val) => quickMoveTask(task.id, val as WorkStatus)}
                options={statusOptions}
                ariaLabel={`Change status for ${task.title}`}
              />
            </div>
          )}
        </div>

        {task.attachment_links && task.attachment_links.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-1">
            {task.attachment_links.map((att, idx) => (
              <a
                key={idx}
                href={att.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium bg-[#DCE8F5]/75 text-[#2F5375] border border-[#BBD1E8] rounded-lg hover:bg-[#DCE8F5] ui-transition"
              >
                <ExternalLink className="w-3.5 h-3.5" /> {att.label}
              </a>
            ))}
          </div>
        )}
      </div>
    );
  };

  const unassignedTasks = filteredTasks.filter((t) => !t.milestone_id);

  return (
    <div className="space-y-6">
      {error && (
        <div className="p-4 text-sm bg-[#F6EAE8] border border-[#E4C7C2] text-[#94483E] rounded-xl">
          {error}
        </div>
      )}

      {/* Header Actions + View Toggle + Category Filter Bar */}
      <div className="glass-surface border border-[#E4DFD5] rounded-2xl p-5 shadow-[0_4px_20px_-6px_rgba(31,41,55,0.06)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex border border-[#E4DFD5] rounded-xl bg-[#FAF8F3] p-1 gap-1">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg ui-transition ${
                viewMode === 'list'
                  ? 'bg-[#FFFFFF] text-[#1F2937] border border-[#E4DFD5] shadow-sm'
                  : 'text-[#5F6670] hover:text-[#1F2937]'
              }`}
            >
              <List className="w-4 h-4" /> Milestone List View
            </button>
            <button
              type="button"
              onClick={() => setViewMode('kanban')}
              className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg ui-transition ${
                viewMode === 'kanban'
                  ? 'bg-[#FFFFFF] text-[#1F2937] border border-[#E4DFD5] shadow-sm'
                  : 'text-[#5F6670] hover:text-[#1F2937]'
              }`}
            >
              <Columns3 className="w-4 h-4" /> Kanban Board View
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {!canEditWork && (
              <span className="text-xs px-3 py-1.5 bg-[#DCE8F5] text-[#2F5375] border border-[#BBD1E8] rounded-lg font-medium">
                {myRole === 'guide'
                  ? 'Project Guide: Read-only on tasks (can review milestones)'
                  : 'Admin Only: Read-only view'}
              </span>
            )}
            {canEditWork && (
              <>
                <button
                  type="button"
                  onClick={openNewMilestone}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#1F2937] bg-[#FAF8F3] border border-[#DDD7CA] hover:bg-[#EFECE4] rounded-[10px] ui-transition"
                >
                  <Plus className="w-4 h-4" /> New Milestone
                </button>
                <button
                  type="button"
                  onClick={() => openNewTask()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#4A7BA7] hover:bg-[#3A658C] rounded-[10px] shadow-sm ui-transition"
                >
                  <Plus className="w-4 h-4" /> New Task
                </button>
              </>
            )}
          </div>
        </div>

        {/* Category Filter Bar */}
        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[#E4DFD5]">
          <span className="text-sm font-medium text-[#5F6670] mr-1">Filter:</span>
          {CATEGORIES.map((cat) => {
            const active = statusFilter === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setStatusFilter(cat)}
                className={`inline-flex items-center gap-2 px-3.5 py-1.5 text-sm font-medium rounded-lg border ui-transition ${
                  active
                    ? 'bg-[#4A7BA7] text-white border-[#4A7BA7] shadow-sm'
                    : 'bg-[#FCFBF8] text-[#5F6670] border-[#E4DFD5] hover:border-[#4A7BA7] hover:text-[#1F2937]'
                }`}
              >
                <span>{cat}</span>
                <span
                  className={`px-2 py-0.5 text-xs rounded-md ${
                    active ? 'bg-[#3A658C] text-white' : 'bg-[#EFECE4] text-[#5F6670]'
                  }`}
                >
                  {countsByStatus[cat] ?? 0}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Milestone List View */}
      {viewMode === 'list' ? (
        <div className="space-y-5">
          {milestones.length === 0 && unassignedTasks.length === 0 && (
            <div className="p-10 text-center glass-surface border border-[#E4DFD5] rounded-2xl text-sm text-[#5F6670]">
              No milestones or tasks yet. Create your first project phase or task to start tracking.
            </div>
          )}

          {milestones.map((m) => {
            const mTasks = filteredTasks.filter((t) => t.milestone_id === m.id);
            const mReviews = reviews.filter((r) => r.target_id === m.id);
            if (statusFilter !== 'All' && mTasks.length === 0 && m.status !== statusFilter) {
              return null;
            }
            return (
              <div
                key={m.id}
                className="glass-surface border border-[#E4DFD5] rounded-2xl overflow-hidden shadow-[0_4px_20px_-6px_rgba(31,41,55,0.06)]"
              >
                <div className="px-6 py-5 bg-[#FAF8F3]/85 border-b border-[#E4DFD5] flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h3 className="text-lg font-semibold text-[#1F2937]">{m.title}</h3>
                      <WorkStatusBadge status={m.status} />
                      <ApprovalBadge status={m.approval_status} />
                    </div>
                    {m.description && (
                      <p className="text-sm text-[#5F6670] leading-relaxed">{m.description}</p>
                    )}
                    <div className="flex flex-wrap items-center gap-5 text-sm text-[#5F6670] pt-1">
                      <span>
                        Planned: <strong className="text-[#1F2937]">{m.planned_start.slice(0, 10)}</strong> →{' '}
                        <strong className="text-[#1F2937]">{m.planned_end.slice(0, 10)}</strong>
                      </span>
                      <span>
                        Actual End:{' '}
                        <strong className="text-[#1F2937]">
                          {m.actual_end ? m.actual_end.slice(0, 10) : 'In progress'}
                        </strong>
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {canReviewAsGuide && (
                      <button
                        type="button"
                        onClick={() => {
                          setReviewModal(m);
                          setRDecision('Approved');
                          setRComment('');
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#DCE8F5] text-[#2F5375] border border-[#BBD1E8] hover:bg-[#CBDCEF] rounded-lg ui-transition"
                      >
                        <MessageSquarePlus className="w-4 h-4" /> Review / Approve
                      </button>
                    )}
                    {canEditWork && (
                      <>
                        <button
                          type="button"
                          onClick={() => openNewTask(m.id)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#1F2937] bg-[#FFFFFF] border border-[#DDD7CA] hover:bg-[#EFECE4] rounded-lg ui-transition"
                        >
                          <Plus className="w-3.5 h-3.5" /> Add Task
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditMilestone(m)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#1F2937] bg-[#FFFFFF] border border-[#DDD7CA] hover:bg-[#FAF8F3] rounded-lg ui-transition cursor-pointer"
                          title="Edit milestone"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteMilestone(m)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#94483E] bg-[#F9EDEB] border border-[#E4C7C2] hover:bg-[#F3DFDC] rounded-lg ui-transition cursor-pointer"
                          title="Delete milestone"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {mReviews.length > 0 && (
                  <div className="px-6 py-3.5 bg-[#DCE8F5]/35 border-b border-[#E4DFD5] space-y-1.5">
                    {mReviews.map((rev) => (
                      <div key={rev.id} className="text-sm text-[#1F2937] flex flex-wrap gap-2">
                        <span className="font-semibold text-[#2F5375]">
                          {rev.author_name || 'Mentor'} ({rev.decision}):
                        </span>
                        <span>{rev.comment}</span>
                        <span className="text-[#5F6670] text-xs ml-auto">{rev.created_at.slice(0, 16)}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="p-5 space-y-3 bg-[#FCFBF8]/65">
                  {mTasks.length === 0 ? (
                    <p className="text-sm text-[#5F6670] italic">
                      No tasks matching current filter in this phase.
                    </p>
                  ) : (
                    mTasks.map((t) => renderTaskCard(t))
                  )}
                </div>
              </div>
            );
          })}

          {unassignedTasks.length > 0 && (
            <div className="glass-surface border border-[#E4DFD5] rounded-2xl overflow-hidden shadow-sm">
              <div className="px-6 py-4 bg-[#FAF8F3] border-b border-[#E4DFD5] text-base font-semibold text-[#1F2937]">
                General / Unphased Tasks
              </div>
              <div className="p-5 space-y-3 bg-[#FCFBF8]/65">
                {unassignedTasks.map((t) => renderTaskCard(t))}
              </div>
            </div>
          )}
        </div>
      ) : (
        /* Kanban Board View */
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4">
          {KANBAN_STATUSES.filter((st) => statusFilter === 'All' || statusFilter === st).map(
            (colStatus) => {
              const colTasks = filteredTasks.filter((t) => t.status === colStatus);
              return (
                <div
                  key={colStatus}
                  className="glass-warm border border-[#E4DFD5] rounded-2xl flex flex-col min-h-[360px] shadow-sm"
                >
                  <div className="px-4 py-3 border-b border-[#E4DFD5] bg-[#FFFFFF]/85 rounded-t-2xl flex items-center justify-between">
                    <WorkStatusBadge status={colStatus} />
                    <span className="text-xs font-semibold text-[#5F6670]">{colTasks.length}</span>
                  </div>
                  <div className="p-3 space-y-3 flex-1">
                    {colTasks.map((t) => renderTaskCard(t, true))}
                    {colTasks.length === 0 && (
                      <div className="text-sm text-[#5F6670] text-center py-8">No tasks</div>
                    )}
                  </div>
                  {canEditWork && (
                    <div className="p-2.5 border-t border-[#E4DFD5]">
                      <button
                        type="button"
                        onClick={() => openNewTask(null, colStatus)}
                        className="w-full py-2 text-xs font-medium text-[#5F6670] hover:text-[#1F2937] hover:bg-[#EFECE4] rounded-lg ui-transition"
                      >
                        + Add to {colStatus}
                      </button>
                    </div>
                  )}
                </div>
              );
            }
          )}
        </div>
      )}

      {/* Milestone Create/Edit Modal */}
      {milestoneModal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F2937]/30 backdrop-blur-sm p-4">
          <div className="w-full max-w-xl glass-surface border border-[#E4DFD5] rounded-2xl shadow-[0_20px_50px_-12px_rgba(31,41,55,0.2)] overflow-hidden">
            <div className="px-6 py-4 bg-[#FAF8F3]/85 border-b border-[#E4DFD5] flex items-center justify-between">
              <h3 className="text-lg font-semibold text-[#1F2937]">
                {milestoneModal.editing ? 'Edit Milestone' : 'New Milestone'}
              </h3>
              <button
                type="button"
                onClick={() => setMilestoneModal({ open: false, editing: null })}
                className="p-1.5 text-[#5F6670] hover:text-[#1F2937] rounded-lg hover:bg-[#EFECE4]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={saveMilestone} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-[#1F2937] mb-1.5">Title *</label>
                <input
                  type="text"
                  required
                  value={mTitle}
                  onChange={(e) => setMTitle(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-[#FCFBF8] border border-[#DDD7CA] rounded-[10px]"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-[#1F2937] mb-1.5">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={mDesc}
                  onChange={(e) => setMDesc(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-[#FCFBF8] border border-[#DDD7CA] rounded-[10px]"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-[#1F2937] mb-1.5">
                    Planned Start *
                  </label>
                  <CustomDatePicker
                    required
                    value={mStart}
                    onChange={setMStart}
                    ariaLabel="Planned Start"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#1F2937] mb-1.5">
                    Planned End *
                  </label>
                  <CustomDatePicker
                    required
                    value={mEnd}
                    onChange={setMEnd}
                    ariaLabel="Planned End"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-[#1F2937] mb-1.5">Status</label>
                  <CustomSelect
                    value={mStatus}
                    onChange={(val) => setMStatus(val as WorkStatus)}
                    options={statusOptions}
                    ariaLabel="Milestone status"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#1F2937] mb-1.5">
                    Actual End (optional)
                  </label>
                  <CustomDatePicker
                    value={mActualEnd}
                    onChange={setMActualEnd}
                    placeholder="In progress..."
                    ariaLabel="Actual End"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-3 pt-3 border-t border-[#E4DFD5]">
                <button
                  type="button"
                  onClick={() => setMilestoneModal({ open: false, editing: null })}
                  className="px-4 py-2 text-sm font-medium bg-[#FAF8F3] border border-[#E4DFD5] rounded-[10px]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-sm font-medium text-white bg-[#4A7BA7] hover:bg-[#3A658C] rounded-[10px]"
                >
                  Save Milestone
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Task Create/Edit Modal */}
      {taskModal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F2937]/30 backdrop-blur-sm p-4">
          <div className="w-full max-w-xl glass-surface border border-[#E4DFD5] rounded-2xl shadow-[0_20px_50px_-12px_rgba(31,41,55,0.2)] overflow-hidden">
            <div className="px-6 py-4 bg-[#FAF8F3]/85 border-b border-[#E4DFD5] flex items-center justify-between">
              <h3 className="text-lg font-semibold text-[#1F2937]">
                {taskModal.editing ? 'Edit Task' : 'New Task'}
              </h3>
              <button
                type="button"
                onClick={() => setTaskModal({ open: false, editing: null })}
                className="p-1.5 text-[#5F6670] hover:text-[#1F2937] rounded-lg hover:bg-[#EFECE4]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={saveTask} className="p-6 space-y-4 max-h-[82vh] overflow-y-auto">
              <div>
                <label className="block text-sm font-medium text-[#1F2937] mb-1.5">
                  Task Title *
                </label>
                <input
                  type="text"
                  required
                  value={tTitle}
                  onChange={(e) => setTTitle(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-[#FCFBF8] border border-[#DDD7CA] rounded-[10px]"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-[#1F2937] mb-1.5">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={tDesc}
                  onChange={(e) => setTDesc(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-[#FCFBF8] border border-[#DDD7CA] rounded-[10px]"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-[#1F2937] mb-1.5">
                    Milestone
                  </label>
                  <CustomSelect
                    value={tMilestoneId}
                    onChange={setTMilestoneId}
                    options={milestoneOptions}
                    ariaLabel="Task milestone"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#1F2937] mb-1.5">
                    Assignee
                  </label>
                  <CustomSelect
                    value={tAssigneeId}
                    onChange={setTAssigneeId}
                    options={assigneeOptions}
                    ariaLabel="Task assignee"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-[#1F2937] mb-1.5">Status</label>
                  <CustomSelect
                    value={tStatus}
                    onChange={(val) => setTStatus(val as WorkStatus)}
                    options={statusOptions}
                    ariaLabel="Task status"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#1F2937] mb-1.5">
                    Due Date
                  </label>
                  <CustomDatePicker
                    value={tDueDate}
                    onChange={setTDueDate}
                    placeholder="Select due date..."
                    ariaLabel="Task Due Date"
                  />
                </div>
              </div>
              {tStatus === 'Blocked' && (
                <div className="p-4 bg-[#F6EAE8] border border-[#E4C7C2] rounded-xl space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#94483E] mb-1">
                      Blocker Reason
                    </label>
                    <input
                      type="text"
                      value={tBlocker}
                      onChange={(e) => setTBlocker(e.target.value)}
                      placeholder="What is blocking this task?"
                      className="w-full px-3 py-2 text-sm bg-[#FFFFFF] border border-[#E4C7C2] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#94483E] mb-1">
                      Dependency Link (optional)
                    </label>
                    <input
                      type="url"
                      value={tDepUrl}
                      onChange={(e) => setTDepUrl(e.target.value)}
                      placeholder="https://..."
                      className="w-full px-3 py-2 text-sm bg-[#FFFFFF] border border-[#E4C7C2] rounded-lg"
                    />
                  </div>
                </div>
              )}

              {/* Deliverables & Attachment Links */}
              <div className="space-y-2.5 pt-1">
                <label className="block text-sm font-medium text-[#1F2937]">
                  Deliverables &amp; Attachment Links
                </label>
                {tAttachments.map((att, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between px-3 py-2 bg-[#FAF8F3] border border-[#E4DFD5] rounded-lg text-xs"
                  >
                    <span className="truncate">
                      <strong>{att.label}</strong> — {att.url}
                    </span>
                    <button
                      type="button"
                      onClick={() => setTAttachments(tAttachments.filter((_, i) => i !== idx))}
                      className="text-[#94483E] ml-2 font-medium"
                    >
                      Remove
                    </button>
                  </div>
                ))}
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={newAttLabel}
                    onChange={(e) => setNewAttLabel(e.target.value)}
                    placeholder="Label (e.g. GitHub PR)"
                    className="w-full sm:w-1/3 px-3 py-2 text-sm bg-[#FCFBF8] border border-[#DDD7CA] rounded-lg"
                  />
                  <input
                    type="url"
                    value={newAttUrl}
                    onChange={(e) => setNewAttUrl(e.target.value)}
                    placeholder="https://..."
                    className="flex-1 px-3 py-2 text-sm bg-[#FCFBF8] border border-[#DDD7CA] rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={addAttachmentDraft}
                    className="px-3.5 py-2 text-xs font-semibold bg-[#DCE8F5] text-[#2F5375] rounded-lg"
                  >
                    Add
                  </button>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-[#E4DFD5]">
                <button
                  type="button"
                  onClick={() => setTaskModal({ open: false, editing: null })}
                  className="px-4 py-2 text-sm font-medium bg-[#FAF8F3] border border-[#E4DFD5] rounded-[10px]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-sm font-medium text-white bg-[#4A7BA7] hover:bg-[#3A658C] rounded-[10px]"
                >
                  Save Task
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Guide Milestone Review Modal */}
      {reviewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F2937]/30 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg glass-surface border border-[#E4DFD5] rounded-2xl shadow-[0_20px_50px_-12px_rgba(31,41,55,0.2)] overflow-hidden">
            <div className="px-6 py-4 bg-[#FAF8F3]/85 border-b border-[#E4DFD5] flex items-center justify-between">
              <h3 className="text-lg font-semibold text-[#1F2937]">
                Review Milestone: {reviewModal.title}
              </h3>
              <button
                type="button"
                onClick={() => setReviewModal(null)}
                className="p-1.5 text-[#5F6670] rounded-lg hover:bg-[#EFECE4]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={submitGuideReview} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-[#1F2937] mb-1.5">Decision</label>
                <CustomSelect
                  value={rDecision}
                  onChange={(val) =>
                    setRDecision(val as 'Approved' | 'Needs Revision' | 'Comment')
                  }
                  options={[
                    { value: 'Approved', label: 'Approve Milestone' },
                    { value: 'Needs Revision', label: 'Request Revision (Needs Revision)' },
                    { value: 'Comment', label: 'Comment Only' },
                  ]}
                  ariaLabel="Mentor review decision"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-[#1F2937] mb-1.5">
                  Mentor Review Notes *
                </label>
                <textarea
                  rows={3}
                  required
                  value={rComment}
                  onChange={(e) => setRComment(e.target.value)}
                  placeholder="Provide specific feedback on deliverables, methodology, or timeline..."
                  className="w-full px-3.5 py-2.5 text-sm bg-[#FCFBF8] border border-[#DDD7CA] rounded-[10px]"
                />
              </div>
              <div className="flex justify-end gap-3 pt-3 border-t border-[#E4DFD5]">
                <button
                  type="button"
                  onClick={() => setReviewModal(null)}
                  className="px-4 py-2 text-sm font-medium bg-[#FAF8F3] border border-[#E4DFD5] rounded-[10px]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-sm font-medium text-white bg-[#4A7BA7] hover:bg-[#3A658C] rounded-[10px]"
                >
                  Submit Review
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
