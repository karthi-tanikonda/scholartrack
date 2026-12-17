export interface User {
  id: number;
  name: string;
  email: string;
}

export type MemberRole = 'member' | 'guide' | 'admin_only';
export type WorkStatus = 'Pending' | 'In Progress' | 'In Review' | 'Completed' | 'Blocked';
export type ApprovalStatus = 'Pending Review' | 'Approved' | 'Needs Revision';
export type ReadingStatus = 'Unselected' | 'Need to Read' | 'Reading' | 'Reviewed';
export type RelevanceLevel = 'High' | 'Medium' | 'Low';

export interface TeamSummary {
  id: number;
  name: string;
  description: string;
  deadline: string;
  max_members: number;
  max_guides: number;
  created_by: number;
  created_at: string;
  my_role: MemberRole;
  my_is_room_admin: number;
  my_joined_at: string;
  member_count: number;
  guide_count: number;
  total_tasks: number;
  completed_tasks: number;
  overdue_tasks: number;
  progress_pct: number;
  last_activity_at: string;
}

export interface RosterMember {
  id: number;
  user_id: number;
  role: MemberRole;
  is_room_admin: number;
  joined_at: string;
  name: string;
  email: string;
}

export interface InviteLink {
  id: number;
  team_id: number;
  role_type: 'member' | 'guide';
  token: string;
  is_active: number;
  expires_at: string | null;
  created_at: string;
}

export interface AttachmentLink {
  label: string;
  url: string;
}

export interface Milestone {
  id: number;
  team_id: number;
  title: string;
  description: string;
  status: WorkStatus;
  planned_start: string;
  planned_end: string;
  actual_end: string | null;
  approval_status: ApprovalStatus;
  created_by: number | null;
  creator_name?: string;
  created_at: string;
}

export interface Task {
  id: number;
  team_id: number;
  milestone_id: number | null;
  title: string;
  description: string;
  status: WorkStatus;
  blocker_reason: string;
  dependency_url: string;
  assignee_id: number | null;
  assignee_name?: string | null;
  due_date: string | null;
  attachment_links: AttachmentLink[];
  completed_at: string | null;
  created_by: number | null;
  created_at: string;
}

export type ResourceType =
  | 'Research Paper'
  | 'YouTube / Video'
  | 'Website / Article'
  | 'Dataset / Code'
  | 'Book / Docs'
  | 'Other';

export interface ResearchResource {
  id: number;
  team_id: number;
  resource_type: ResourceType;
  title: string;
  url: string;
  description: string;
  authors: string;
  year_published: number | null;
  research_gap: string;
  methodology: string;
  dataset: string;
  results: string;
  limitations: string;
  relevance: RelevanceLevel;
  tags: string[];
  status: ReadingStatus;
  notes: string;
  added_by: number | null;
  added_by_name?: string | null;
  reviewed_by: number | null;
  reviewed_by_name?: string | null;
  created_at: string;
  updated_at: string;
}

export interface MentorReview {
  id: number;
  team_id: number;
  target_type: 'milestone' | 'research';
  target_id: number;
  decision: 'Comment' | 'Approved' | 'Needs Revision';
  comment: string;
  created_by: number | null;
  author_name?: string | null;
  created_at: string;
}

export interface SuggestionItem {
  id: string;
  text: string;
  assignee_id?: number | null;
  due_date?: string | null;
  milestone_id?: number | null;
  converted_task_id?: number | null;
}

export interface MeetingMinute {
  id: number;
  team_id: number;
  meeting_date: string;
  attendees: string;
  summary: string;
  suggestions: SuggestionItem[];
  created_by: number | null;
  creator_name?: string | null;
  created_at: string;
}

export interface WeeklyCheckin {
  id: number;
  team_id: number;
  user_id: number;
  author_name: string;
  week_label: string;
  completed_text: string;
  next_up_text: string;
  blockers_text: string;
  created_at: string;
}

export interface ActivityLog {
  id: number;
  team_id: number;
  user_id: number | null;
  actor_name: string | null;
  action_type: string;
  summary: string;
  entity_type: string | null;
  entity_id: number | null;
  created_at: string;
}

export interface MentorOverviewTeam {
  id: number;
  name: string;
  description: string;
  deadline: string;
  max_members: number;
  max_guides: number;
  member_count: number;
  guide_count: number;
  total_tasks: number;
  completed_tasks: number;
  blocked_tasks: number;
  overdue_tasks: number;
  total_milestones: number;
  completed_milestones: number;
  approved_milestones: number;
  milestone_completion_pct: number;
  progress_pct: number;
  research_count: number;
  reviewed_research_count: number;
  last_activity_at: string;
}

export interface TeamAnalytics {
  team: { id: number; name: string; deadline: string };
  gantt: Array<{
    id: number;
    title: string;
    status: WorkStatus;
    approval_status: ApprovalStatus;
    planned_start: string;
    planned_end: string;
    actual_end: string | null;
    task_total: number;
    task_completed: number;
    progress_pct: number;
  }>;
  donut: {
    total: number;
    segments: Array<{
      key: string;
      label: string;
      count: number;
      color: string;
    }>;
  };
  memberContributions: Array<{
    user_id: number;
    name: string;
    tasks_completed: number;
    tasks_assigned: number;
    papers_reviewed: number;
    papers_added: number;
    checkins_logged: number;
  }>;
  heatmap: Array<{ date: string; count: number }>;
  burndown: {
    start_date: string;
    deadline: string;
    total_tasks: number;
    points: Array<{ date: string; ideal: number; actual: number | null }>;
  };
}
