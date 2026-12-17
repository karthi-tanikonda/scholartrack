import type { MemberRole, RosterMember, WorkStatus } from '../types';
import { CustomDatePicker } from './CustomDatePicker';
import { CustomSelect } from './CustomSelect';

export interface PreviewMilestone {
  included: boolean;
  title: string;
  description: string;
  status: WorkStatus;
  planned_start: string;
  planned_end: string;
}

export interface PreviewTask {
  included: boolean;
  title: string;
  description: string;
  status: WorkStatus;
  blocker_reason: string;
  assignee_id: number | null;
  assignee_name: string | null;
  due_date: string | null;
  milestone_title: string | null;
  attachment_url?: string;
}

export interface PreviewResource {
  included: boolean;
  resource_type:
    | 'Research Paper'
    | 'YouTube / Video'
    | 'Website / Article'
    | 'Dataset / Code'
    | 'Book / Docs'
    | 'Other';
  title: string;
  url: string;
  description: string;
  authors: string;
  year_published: number | null;
  status: 'Unselected' | 'Need to Read' | 'Reading' | 'Reviewed';
  research_gap: string;
  relevance: 'High' | 'Medium' | 'Low';
}

export interface PreviewCheckin {
  included: boolean;
  week_label: string;
  completed_text: string;
  next_up_text: string;
  blockers_text: string;
}

export interface PreviewBundle {
  milestones: PreviewMilestone[];
  tasks: PreviewTask[];
  research_resources: PreviewResource[];
  checkins: PreviewCheckin[];
}

interface ExtractedPreviewEditorProps {
  bundle: PreviewBundle;
  onChange: (next: PreviewBundle) => void;
  roster: RosterMember[];
  myRole: MemberRole;
}

const WORK_STATUS_OPTIONS = ['Pending', 'In Progress', 'In Review', 'Completed', 'Blocked'].map(
  (s) => ({ value: s, label: s })
);

export function ExtractedPreviewEditor({
  bundle,
  onChange,
  roster,
  myRole,
}: ExtractedPreviewEditorProps) {
  const isMember = myRole === 'member';
  const assigneeOptions = [
    { value: '', label: 'Unassigned' },
    ...roster
      .filter((r) => r.role === 'member')
      .map((r) => ({ value: String(r.user_id), label: r.name })),
  ];

  const totalItems =
    bundle.milestones.length +
    bundle.tasks.length +
    bundle.research_resources.length +
    bundle.checkins.length;

  if (totalItems === 0) {
    return (
      <div className="p-6 text-center bg-[#FAF8F3] border border-[#E4DFD5] rounded-xl text-sm text-[#5F6670]">
        No structured milestones, tasks, or resources were detected yet. Try refining your text or
        uploading a formatted sheet/document.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {!isMember &&
        (bundle.milestones.length > 0 ||
          bundle.tasks.length > 0 ||
          bundle.checkins.length > 0) && (
          <div className="p-3 bg-[#F7EFE1] border border-[#E6D5B8] rounded-xl text-xs text-[#8B6229]">
            Note: Your current role is read-only for tasks and milestones—only Team Members can
            commit tasks/milestones, while anyone can import resources.
          </div>
        )}

      {/* Milestones */}
      {bundle.milestones.length > 0 && (
        <div className="space-y-2">
          <div className="text-xs font-semibold uppercase tracking-wider text-[#5F6670]">
            Milestones ({bundle.milestones.filter((m) => m.included).length}/
            {bundle.milestones.length})
          </div>
          {bundle.milestones.map((m, idx) => (
            <div
              key={idx}
              className="p-3.5 bg-[#FCFBF8] border border-[#E4DFD5] rounded-xl space-y-2.5"
            >
              <div className="flex items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={m.included}
                  disabled={!isMember}
                  onChange={(e) => {
                    const next = [...bundle.milestones];
                    next[idx] = { ...m, included: e.target.checked };
                    onChange({ ...bundle, milestones: next });
                  }}
                  className="accent-[#4A7BA7]"
                />
                <input
                  type="text"
                  value={m.title}
                  onChange={(e) => {
                    const next = [...bundle.milestones];
                    next[idx] = { ...m, title: e.target.value };
                    onChange({ ...bundle, milestones: next });
                  }}
                  className="flex-1 px-3 py-1.5 text-sm font-medium bg-[#FFFFFF] border border-[#DDD7CA] rounded-lg"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pl-6">
                <CustomDatePicker
                  size="sm"
                  value={m.planned_start}
                  onChange={(val) => {
                    const next = [...bundle.milestones];
                    next[idx] = { ...m, planned_start: val };
                    onChange({ ...bundle, milestones: next });
                  }}
                  ariaLabel="Milestone planned start"
                />
                <CustomDatePicker
                  size="sm"
                  value={m.planned_end}
                  onChange={(val) => {
                    const next = [...bundle.milestones];
                    next[idx] = { ...m, planned_end: val };
                    onChange({ ...bundle, milestones: next });
                  }}
                  ariaLabel="Milestone planned end"
                />
                <CustomSelect
                  size="sm"
                  value={m.status}
                  onChange={(val) => {
                    const next = [...bundle.milestones];
                    next[idx] = { ...m, status: val as WorkStatus };
                    onChange({ ...bundle, milestones: next });
                  }}
                  options={WORK_STATUS_OPTIONS}
                  ariaLabel="Milestone status"
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Tasks */}
      {bundle.tasks.length > 0 && (
        <div className="space-y-2">
          <div className="text-xs font-semibold uppercase tracking-wider text-[#5F6670]">
            Tasks ({bundle.tasks.filter((t) => t.included).length}/{bundle.tasks.length})
          </div>
          {bundle.tasks.map((t, idx) => (
            <div
              key={idx}
              className="p-3.5 bg-[#FCFBF8] border border-[#E4DFD5] rounded-xl space-y-2.5"
            >
              <div className="flex items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={t.included}
                  disabled={!isMember}
                  onChange={(e) => {
                    const next = [...bundle.tasks];
                    next[idx] = { ...t, included: e.target.checked };
                    onChange({ ...bundle, tasks: next });
                  }}
                  className="accent-[#4A7BA7]"
                />
                <input
                  type="text"
                  value={t.title}
                  onChange={(e) => {
                    const next = [...bundle.tasks];
                    next[idx] = { ...t, title: e.target.value };
                    onChange({ ...bundle, tasks: next });
                  }}
                  className="flex-1 px-3 py-1.5 text-sm font-medium bg-[#FFFFFF] border border-[#DDD7CA] rounded-lg"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pl-6">
                <CustomSelect
                  size="sm"
                  value={t.status}
                  onChange={(val) => {
                    const next = [...bundle.tasks];
                    next[idx] = { ...t, status: val as WorkStatus };
                    onChange({ ...bundle, tasks: next });
                  }}
                  options={WORK_STATUS_OPTIONS}
                  ariaLabel="Task status"
                />
                <CustomSelect
                  size="sm"
                  value={t.assignee_id ? String(t.assignee_id) : ''}
                  onChange={(val) => {
                    const next = [...bundle.tasks];
                    next[idx] = {
                      ...t,
                      assignee_id: val ? Number(val) : null,
                      assignee_name:
                        roster.find((r) => String(r.user_id) === val)?.name || null,
                    };
                    onChange({ ...bundle, tasks: next });
                  }}
                  options={assigneeOptions}
                  ariaLabel="Task assignee"
                />
                <CustomDatePicker
                  size="sm"
                  value={t.due_date || ''}
                  onChange={(val) => {
                    const next = [...bundle.tasks];
                    next[idx] = { ...t, due_date: val || null };
                    onChange({ ...bundle, tasks: next });
                  }}
                  placeholder="Due date..."
                  ariaLabel="Task due date"
                />
              </div>
              {t.milestone_title && (
                <div className="pl-6 text-xs text-[#4A7BA7]">
                  Linked milestone: <strong>{t.milestone_title}</strong>
                </div>
              )}
              {t.blocker_reason && (
                <div className="pl-6 text-xs text-[#94483E]">
                  Blocker: {t.blocker_reason}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Resources */}
      {bundle.research_resources.length > 0 && (
        <div className="space-y-2">
          <div className="text-xs font-semibold uppercase tracking-wider text-[#5F6670]">
            Resources ({bundle.research_resources.filter((r) => r.included).length}/
            {bundle.research_resources.length})
          </div>
          {bundle.research_resources.map((r, idx) => (
            <div
              key={idx}
              className="p-3.5 bg-[#FCFBF8] border border-[#E4DFD5] rounded-xl space-y-2"
            >
              <div className="flex items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={r.included}
                  onChange={(e) => {
                    const next = [...bundle.research_resources];
                    next[idx] = { ...r, included: e.target.checked };
                    onChange({ ...bundle, research_resources: next });
                  }}
                  className="accent-[#4A7BA7]"
                />
                <input
                  type="text"
                  value={r.title}
                  onChange={(e) => {
                    const next = [...bundle.research_resources];
                    next[idx] = { ...r, title: e.target.value };
                    onChange({ ...bundle, research_resources: next });
                  }}
                  className="flex-1 px-3 py-1.5 text-sm font-medium bg-[#FFFFFF] border border-[#DDD7CA] rounded-lg"
                />
                <span className="text-xs px-2.5 py-1 bg-[#DCE8F5] text-[#2F5375] rounded-lg shrink-0">
                  {r.resource_type}
                </span>
              </div>
              <div className="pl-6 text-xs text-[#5F6670] truncate">{r.url}</div>
            </div>
          ))}
        </div>
      )}

      {/* Check-ins */}
      {bundle.checkins.length > 0 && (
        <div className="space-y-2">
          <div className="text-xs font-semibold uppercase tracking-wider text-[#5F6670]">
            Weekly Check-ins ({bundle.checkins.filter((c) => c.included).length}/
            {bundle.checkins.length})
          </div>
          {bundle.checkins.map((c, idx) => (
            <div
              key={idx}
              className="p-3.5 bg-[#FCFBF8] border border-[#E4DFD5] rounded-xl flex items-start gap-2.5 text-sm"
            >
              <input
                type="checkbox"
                checked={c.included}
                disabled={!isMember}
                onChange={(e) => {
                  const next = [...bundle.checkins];
                  next[idx] = { ...c, included: e.target.checked };
                  onChange({ ...bundle, checkins: next });
                }}
                className="mt-1 accent-[#4A7BA7]"
              />
              <div className="space-y-1">
                <div className="text-xs font-semibold text-[#2F5375]">{c.week_label}</div>
                <div className="text-xs text-[#1F2937]">{c.completed_text}</div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
