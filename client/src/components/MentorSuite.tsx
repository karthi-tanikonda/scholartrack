import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRightCircle,
  CheckCircle2,
  ClipboardList,
  FileText,
  Plus,
  Printer,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch } from '../api';
import type {
  MeetingMinute,
  MemberRole,
  Milestone,
  RosterMember,
} from '../types';
import { ApprovalBadge, WorkStatusBadge } from './Badge';
import { CustomSelect } from './CustomSelect';
import { CustomDatePicker } from './CustomDatePicker';

interface SuggestionDraft {
  text: string;
  assignee_id: string;
  due_date: string;
  milestone_id: string;
}

interface StatusReportPayload {
  generated_at: string;
  team: {
    id: number;
    name: string;
    description: string;
    deadline: string;
  };
  roster: Array<{ name: string; email: string; role: string; is_room_admin: number }>;
  milestones: Milestone[];
  tasks_summary: {
    total: number;
    completed: number;
    in_progress: number;
    pending: number;
    blocked: number;
    overdue: number;
  };
  overdue_tasks: Array<{ id: number; title: string; due_date: string; assignee_name?: string; status: string }>;
  recent_research: Array<{
    id: number;
    title: string;
    authors: string;
    year_published: number;
    status: string;
    added_by_name?: string;
    research_gap: string;
  }>;
  recent_checkins: Array<{
    id: number;
    author_name: string;
    week_label: string;
    completed_text: string;
    next_up_text: string;
    blockers_text: string;
  }>;
  recent_minutes: MeetingMinute[];
}

interface MentorSuiteProps {
  teamId: number;
  myRole: MemberRole;
  minutes: MeetingMinute[];
  milestones: Milestone[];
  roster: RosterMember[];
  onRefresh: () => void;
}

export function MentorSuite({
  teamId,
  myRole,
  minutes,
  milestones,
  roster,
  onRefresh,
}: MentorSuiteProps) {
  const isGuide = myRole === 'guide';
  const teamMembers = useMemo(() => roster.filter((r) => r.role === 'member'), [roster]);

  const assigneeOptions = useMemo(
    () => [
      { value: '', label: 'Assignee (optional)' },
      ...teamMembers.map((m) => ({ value: String(m.user_id), label: m.name })),
    ],
    [teamMembers]
  );

  const milestoneOptions = useMemo(
    () => [
      { value: '', label: 'Milestone...' },
      ...milestones.map((m) => ({ value: String(m.id), label: m.title })),
    ],
    [milestones]
  );

  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [showMoMForm, setShowMoMForm] = useState(false);

  const [meetingDate, setMeetingDate] = useState(new Date().toISOString().slice(0, 10));
  const [attendees, setAttendees] = useState('');
  const [summary, setSummary] = useState('');
  const [suggestions, setSuggestions] = useState<SuggestionDraft[]>([
    { text: '', assignee_id: '', due_date: '', milestone_id: '' },
  ]);

  const [reportModal, setReportModal] = useState<StatusReportPayload | null>(null);
  const [loadingReport, setLoadingReport] = useState(false);

  const addSuggestionRow = () => {
    setSuggestions([
      ...suggestions,
      { text: '', assignee_id: '', due_date: '', milestone_id: '' },
    ]);
  };

  const updateSuggestion = (idx: number, patch: Partial<SuggestionDraft>) => {
    setSuggestions(suggestions.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  };

  const handleCreateMoM = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setFeedback('');
    try {
      const cleaned = suggestions
        .filter((s) => s.text.trim())
        .map((s) => ({
          text: s.text.trim(),
          assignee_id: s.assignee_id ? Number(s.assignee_id) : null,
          due_date: s.due_date || null,
          milestone_id: s.milestone_id ? Number(s.milestone_id) : null,
        }));

      await apiFetch(`/api/teams/${teamId}/minutes`, {
        method: 'POST',
        body: JSON.stringify({
          meeting_date: meetingDate,
          attendees,
          summary,
          suggestions: cleaned,
        }),
      });

      setShowMoMForm(false);
      setSummary('');
      setAttendees('');
      setSuggestions([{ text: '', assignee_id: '', due_date: '', milestone_id: '' }]);
      setFeedback('Meeting Minutes recorded.');
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save Meeting Minutes.');
    }
  };

  const handleConvertToTask = async (minuteId: number, suggestionId: string) => {
    setError('');
    setFeedback('');
    try {
      await apiFetch(
        `/api/teams/${teamId}/minutes/${minuteId}/suggestions/${suggestionId}/convert`,
        {
          method: 'POST',
          body: JSON.stringify({}),
        }
      );
      setFeedback('Mentor suggestion converted into an assigned task on the team board.');
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to convert suggestion.');
    }
  };

  const openStatusReport = async () => {
    setLoadingReport(true);
    setError('');
    try {
      const data = await apiFetch<StatusReportPayload>(`/api/teams/${teamId}/status-report`);
      setReportModal(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate status report.');
    } finally {
      setLoadingReport(false);
    }
  };

  return (
    <div className="space-y-6">
      {error && (
        <div className="p-4 text-sm bg-[#F6EAE8] border border-[#E4C7C2] text-[#94483E] rounded-xl">
          {error}
        </div>
      )}
      {feedback && (
        <div className="p-4 text-sm bg-[#EAF2EE] border border-[#C6DDD2] text-[#3F6857] rounded-xl">
          {feedback}
        </div>
      )}

      {/* Action Header */}
      <div className="glass-surface border border-[#E4DFD5] rounded-2xl p-5 shadow-[0_4px_20px_-6px_rgba(31,41,55,0.06)] flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-lg font-semibold text-[#1F2937]">
            Mentor Meeting Minutes (MoM) &amp; Status Reporting
          </h3>
          <p className="text-sm text-[#5F6670] mt-0.5">
            Record mentor review sessions, convert suggestions directly to tasks, and export
            weekly status reports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={openStatusReport}
            disabled={loadingReport}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-[#1F2937] bg-[#FAF8F3] border border-[#DDD7CA] hover:bg-[#DCE8F5] hover:border-[#BBD1E8] rounded-[10px] ui-transition"
          >
            <FileText className="w-4 h-4 text-[#4A7BA7]" />
            {loadingReport ? 'Preparing Report...' : 'One-Click Status Report'}
          </button>

          {isGuide && (
            <button
              type="button"
              onClick={() => setShowMoMForm(!showMoMForm)}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#4A7BA7] hover:bg-[#3A658C] rounded-[10px] shadow-sm ui-transition"
            >
              <Plus className="w-4 h-4" /> Record Meeting Minutes
            </button>
          )}
        </div>
      </div>

      {/* Create MoM Form (Guide only) */}
      {showMoMForm && isGuide && (
        <form
          onSubmit={handleCreateMoM}
          className="glass-surface border border-[#E4DFD5] rounded-2xl p-6 space-y-5 shadow-sm"
        >
          <div className="flex items-center justify-between border-b border-[#E4DFD5] pb-3">
            <h4 className="text-base font-semibold text-[#1F2937]">New Meeting Minutes Entry</h4>
            <button
              type="button"
              onClick={() => setShowMoMForm(false)}
              className="text-sm text-[#5F6670] hover:text-[#1F2937]"
            >
              Close
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-[#1F2937] mb-1.5">
                Review / Meeting Date *
              </label>
              <CustomDatePicker
                required
                value={meetingDate}
                onChange={setMeetingDate}
                ariaLabel="Review / Meeting Date"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-[#1F2937] mb-1.5">Attendees</label>
              <input
                type="text"
                value={attendees}
                onChange={(e) => setAttendees(e.target.value)}
                placeholder="e.g., Dr. Vance, Alice, Marcus"
                className="w-full px-3.5 py-2.5 text-sm bg-[#FCFBF8] border border-[#DDD7CA] rounded-[10px]"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-[#1F2937] mb-1.5">
              Discussion Summary *
            </label>
            <textarea
              rows={3}
              required
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Key findings, blockers discussed, and architectural decisions..."
              className="w-full px-3.5 py-2.5 text-sm bg-[#FCFBF8] border border-[#DDD7CA] rounded-[10px]"
            />
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-sm font-medium text-[#1F2937]">
                Mentor Suggestions &amp; Action Items (Convertible to Tasks)
              </label>
              <button
                type="button"
                onClick={addSuggestionRow}
                className="text-sm font-medium text-[#4A7BA7] hover:underline"
              >
                + Add Suggestion
              </button>
            </div>

            {suggestions.map((sug, idx) => (
              <div
                key={idx}
                className="p-3.5 bg-[#FAF8F3] border border-[#E4DFD5] rounded-xl grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center"
              >
                <input
                  type="text"
                  value={sug.text}
                  onChange={(e) => updateSuggestion(idx, { text: e.target.value })}
                  placeholder="Actionable mentor suggestion..."
                  className="sm:col-span-5 px-3 py-2 text-sm bg-[#FFFFFF] border border-[#DDD7CA] rounded-lg"
                />
                <div className="sm:col-span-3">
                  <CustomSelect
                    size="sm"
                    value={sug.assignee_id}
                    onChange={(val) => updateSuggestion(idx, { assignee_id: val })}
                    options={assigneeOptions}
                    ariaLabel="Suggested assignee"
                  />
                </div>
                <div className="sm:col-span-2">
                  <CustomSelect
                    size="sm"
                    value={sug.milestone_id}
                    onChange={(val) => updateSuggestion(idx, { milestone_id: val })}
                    options={milestoneOptions}
                    ariaLabel="Suggested milestone"
                  />
                </div>
                <div className="sm:col-span-2 flex items-center gap-1.5">
                  <CustomDatePicker
                    size="sm"
                    className="flex-1 min-w-0"
                    value={sug.due_date}
                    onChange={(val) => updateSuggestion(idx, { due_date: val })}
                    placeholder="Due date"
                    ariaLabel="Suggestion due date"
                  />
                  {suggestions.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setSuggestions(suggestions.filter((_, i) => i !== idx))}
                      title="Remove suggestion"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#94483E] bg-[#F9EDEB] border border-[#E4C7C2] hover:bg-[#F3DFDC] rounded-lg cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remove</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-3 pt-3 border-t border-[#E4DFD5]">
            <button
              type="button"
              onClick={() => setShowMoMForm(false)}
              className="px-4 py-2 text-sm bg-[#FAF8F3] border border-[#E4DFD5] rounded-[10px]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 text-sm font-medium text-white bg-[#4A7BA7] hover:bg-[#3A658C] rounded-[10px]"
            >
              Save Meeting Minutes
            </button>
          </div>
        </form>
      )}

      {/* MoM List */}
      {minutes.length === 0 ? (
        <div className="p-10 text-center glass-surface border border-[#E4DFD5] rounded-2xl text-sm text-[#5F6670]">
          No Meeting Minutes recorded yet.
        </div>
      ) : (
        <div className="space-y-5">
          {minutes.map((mom) => (
            <div
              key={mom.id}
              className="glass-surface border border-[#E4DFD5] rounded-2xl overflow-hidden shadow-[0_4px_20px_-6px_rgba(31,41,55,0.06)]"
            >
              <div className="px-6 py-4 bg-[#FAF8F3]/85 border-b border-[#E4DFD5] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <ClipboardList className="w-4 h-4 text-[#4A7BA7]" />
                  <span className="text-base font-semibold text-[#1F2937]">
                    Review Session · {mom.meeting_date}
                  </span>
                </div>
                <span className="text-xs text-[#5F6670]">
                  Recorded by {mom.creator_name || 'Guide'}
                  {mom.attendees ? ` · Attendees: ${mom.attendees}` : ''}
                </span>
              </div>

              <div className="p-6 space-y-4">
                <p className="text-sm text-[#1F2937] leading-relaxed">{mom.summary}</p>

                {mom.suggestions && mom.suggestions.length > 0 && (
                  <div className="space-y-2.5">
                    <div className="text-xs font-semibold uppercase tracking-wider text-[#5F6670]">
                      Mentor Suggestions &amp; Action Items
                    </div>
                    {mom.suggestions.map((sug) => {
                      const assignee = teamMembers.find((m) => m.user_id === sug.assignee_id);
                      const converted = Boolean(sug.converted_task_id);

                      return (
                        <div
                          key={sug.id}
                          className="p-4 bg-[#FCFBF8] border border-[#E4DFD5] rounded-xl flex flex-wrap items-center justify-between gap-3"
                        >
                          <div className="space-y-1">
                            <div className="text-sm font-medium text-[#1F2937]">{sug.text}</div>
                            <div className="text-xs text-[#5F6670] flex flex-wrap gap-3">
                              {assignee && <span>Suggested Assignee: {assignee.name}</span>}
                              {sug.due_date && <span>Due: {sug.due_date}</span>}
                            </div>
                          </div>

                          {converted ? (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#EAF2EE] text-[#3F6857] border border-[#C6DDD2] rounded-lg">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Converted to Task #
                              {sug.converted_task_id}
                            </span>
                          ) : isGuide ? (
                            <button
                              type="button"
                              onClick={() => handleConvertToTask(mom.id, sug.id)}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#DCE8F5] text-[#2F5375] border border-[#BBD1E8] hover:bg-[#4A7BA7] hover:text-white rounded-lg ui-transition"
                            >
                              <ArrowRightCircle className="w-4 h-4" /> Convert to Task
                            </button>
                          ) : (
                            <span className="text-xs text-[#5F6670]">Pending Mentor Conversion</span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* One-Click Print-Ready Status Report Modal */}
      {reportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F2937]/30 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="w-full max-w-4xl bg-[#FFFFFF] border border-[#E4DFD5] rounded-2xl shadow-[0_24px_60px_-12px_rgba(31,41,55,0.22)] overflow-hidden print-container my-6">
            <div className="px-6 py-4 bg-[#FAF8F3] border-b border-[#E4DFD5] flex items-center justify-between no-print">
              <h3 className="text-lg font-semibold text-[#1F2937]">
                Weekly Status Report Preview
              </h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#4A7BA7] hover:bg-[#3A658C] rounded-lg"
                >
                  <Printer className="w-4 h-4" /> Print / Save as PDF
                </button>
                <button
                  type="button"
                  onClick={() => setReportModal(null)}
                  className="p-1.5 text-[#5F6670] hover:text-[#1F2937] rounded-lg hover:bg-[#EFECE4]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-8 space-y-6 max-h-[80vh] overflow-y-auto print:max-h-none">
              <div className="border-b border-[#E4DFD5] pb-4 flex flex-wrap justify-between gap-4">
                <div>
                  <div className="text-xs uppercase tracking-wider text-[#4A7BA7] font-semibold">
                    Academic Project Weekly Review Summary
                  </div>
                  <h2 className="text-2xl font-semibold text-[#1F2937] mt-1">
                    {reportModal.team.name}
                  </h2>
                  <p className="text-sm text-[#5F6670] mt-1">{reportModal.team.description}</p>
                </div>
                <div className="text-right text-xs text-[#5F6670] space-y-1">
                  <div>
                    Target Deadline:{' '}
                    <strong className="text-[#1F2937]">{reportModal.team.deadline.slice(0, 10)}</strong>
                  </div>
                  <div>Generated: {reportModal.generated_at.slice(0, 16).replace('T', ' ')}</div>
                </div>
              </div>

              {/* KPI Summary */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                {[
                  { label: 'Total Tasks', val: reportModal.tasks_summary.total },
                  { label: 'Completed', val: reportModal.tasks_summary.completed },
                  { label: 'In Progress', val: reportModal.tasks_summary.in_progress },
                  { label: 'Blocked', val: reportModal.tasks_summary.blocked },
                  { label: 'Overdue', val: reportModal.tasks_summary.overdue },
                ].map((kpi) => (
                  <div
                    key={kpi.label}
                    className="p-3.5 bg-[#FAF8F3] border border-[#E4DFD5] rounded-xl"
                  >
                    <div className="text-[11px] text-[#5F6670] uppercase font-medium">
                      {kpi.label}
                    </div>
                    <div className="text-2xl font-semibold text-[#1F2937] mt-0.5">{kpi.val}</div>
                  </div>
                ))}
              </div>

              {/* Overdue Alerts */}
              {reportModal.overdue_tasks.length > 0 && (
                <div className="p-4 bg-[#F7EFE1] border border-[#E6D5B8] rounded-xl space-y-2">
                  <div className="flex items-center gap-1.5 text-sm font-semibold text-[#8B6229]">
                    <AlertCircle className="w-4 h-4" /> Overdue Task Alerts (
                    {reportModal.overdue_tasks.length})
                  </div>
                  <ul className="list-disc pl-5 text-sm text-[#1F2937] space-y-1">
                    {reportModal.overdue_tasks.map((t) => (
                      <li key={t.id}>
                        <strong>{t.title}</strong> — Due {t.due_date?.slice(0, 10)} (
                        {t.assignee_name || 'Unassigned'}, {t.status})
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Milestones */}
              <div className="space-y-2">
                <h4 className="text-base font-semibold text-[#1F2937]">
                  Milestone Progress &amp; Approvals
                </h4>
                <table className="w-full text-left border-collapse text-sm border border-[#E4DFD5]">
                  <thead>
                    <tr className="bg-[#FAF8F3] border-b border-[#E4DFD5] text-xs">
                      <th className="py-2.5 px-3">Milestone</th>
                      <th className="py-2.5 px-3">Planned Window</th>
                      <th className="py-2.5 px-3">Work Status</th>
                      <th className="py-2.5 px-3">Mentor Approval</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E4DFD5]">
                    {reportModal.milestones.map((m) => (
                      <tr key={m.id}>
                        <td className="py-2.5 px-3 font-medium text-[#1F2937]">{m.title}</td>
                        <td className="py-2.5 px-3 text-xs text-[#5F6670]">
                          {m.planned_start.slice(0, 10)} → {m.planned_end.slice(0, 10)}
                        </td>
                        <td className="py-2.5 px-3">
                          <WorkStatusBadge status={m.status} />
                        </td>
                        <td className="py-2.5 px-3">
                          <ApprovalBadge status={m.approval_status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Recent Research Papers */}
              <div className="space-y-2">
                <h4 className="text-base font-semibold text-[#1F2937]">
                  Recently Added Research Literature ({reportModal.recent_research.length})
                </h4>
                <div className="divide-y divide-[#E4DFD5] border border-[#E4DFD5] rounded-xl">
                  {reportModal.recent_research.map((r) => (
                    <div key={r.id} className="p-3.5 text-sm space-y-0.5">
                      <div className="font-semibold text-[#1F2937]">
                        {r.title} ({r.year_published}) — <span className="text-[#4A7BA7]">{r.status}</span>
                      </div>
                      <div className="text-xs text-[#5F6670]">
                        {r.authors} · Added by {r.added_by_name || 'Member'}
                      </div>
                      <div className="text-xs text-[#1F2937] pt-0.5">
                        <strong>Gap:</strong> {r.research_gap}
                      </div>
                    </div>
                  ))}
                  {reportModal.recent_research.length === 0 && (
                    <div className="p-4 text-sm text-[#5F6670]">No research papers added yet.</div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
