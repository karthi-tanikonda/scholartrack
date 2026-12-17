import type { ApprovalStatus, MemberRole, ReadingStatus, RelevanceLevel, WorkStatus } from '../types';

const WORK_STATUS_CLASSES: Record<WorkStatus, string> = {
  Pending: 'bg-[#F2EFE9]/90 text-[#5F6670] border-[#DED8CC]',
  'In Progress': 'bg-[#DCE8F5]/90 text-[#2F5375] border-[#BBD1E8]',
  'In Review': 'bg-[#F7EFE1]/90 text-[#8B6229] border-[#E6D5B8]',
  Completed: 'bg-[#EAF2EE]/90 text-[#3F6857] border-[#C6DDD2]',
  Blocked: 'bg-[#F6EAE8]/90 text-[#94483E] border-[#E4C7C2]',
};

const APPROVAL_CLASSES: Record<ApprovalStatus, string> = {
  'Pending Review': 'bg-[#F2EFE9]/90 text-[#5F6670] border-[#DED8CC]',
  Approved: 'bg-[#EAF2EE]/90 text-[#3F6857] border-[#C6DDD2]',
  'Needs Revision': 'bg-[#F6EAE8]/90 text-[#94483E] border-[#E4C7C2]',
};

const READING_CLASSES: Record<ReadingStatus, string> = {
  Unselected: 'bg-[#F2EFE9]/90 text-[#5F6670] border-[#DED8CC]',
  'Need to Read': 'bg-[#F7EFE1]/90 text-[#8B6229] border-[#E6D5B8]',
  Reading: 'bg-[#DCE8F5]/90 text-[#2F5375] border-[#BBD1E8]',
  Reviewed: 'bg-[#EAF2EE]/90 text-[#3F6857] border-[#C6DDD2]',
};

const RELEVANCE_CLASSES: Record<RelevanceLevel, string> = {
  High: 'bg-[#EAF2EE]/90 text-[#3F6857] border-[#C6DDD2]',
  Medium: 'bg-[#F7EFE1]/90 text-[#8B6229] border-[#E6D5B8]',
  Low: 'bg-[#F2EFE9]/90 text-[#5F6670] border-[#DED8CC]',
};

export function WorkStatusBadge({ status }: { status: WorkStatus }) {
  return (
    <span
      className={`inline-flex items-center px-2.5 py-1 text-xs font-medium border rounded-[8px] ui-transition ${
        WORK_STATUS_CLASSES[status] || WORK_STATUS_CLASSES.Pending
      }`}
    >
      {status}
    </span>
  );
}

export function ApprovalBadge({ status }: { status: ApprovalStatus }) {
  return (
    <span
      className={`inline-flex items-center px-2.5 py-1 text-xs font-medium border rounded-[8px] ui-transition ${
        APPROVAL_CLASSES[status] || APPROVAL_CLASSES['Pending Review']
      }`}
    >
      {status}
    </span>
  );
}

export function ReadingStatusBadge({ status }: { status: ReadingStatus }) {
  return (
    <span
      className={`inline-flex items-center px-2.5 py-1 text-xs font-medium border rounded-[8px] ui-transition ${
        READING_CLASSES[status] || READING_CLASSES.Unselected
      }`}
    >
      {status}
    </span>
  );
}

export function RelevanceBadge({ relevance }: { relevance: RelevanceLevel }) {
  return (
    <span
      className={`inline-flex items-center px-2.5 py-1 text-xs font-medium border rounded-[8px] ui-transition ${
        RELEVANCE_CLASSES[relevance] || RELEVANCE_CLASSES.Medium
      }`}
    >
      {relevance} Relevance
    </span>
  );
}

export function RoleBadge({
  role,
  isAdmin,
}: {
  role: MemberRole;
  isAdmin?: boolean | number;
}) {
  const roleLabel =
    role === 'member' ? 'Team Member' : role === 'guide' ? 'Project Guide' : 'Admin Only';
  const roleStyle =
    role === 'guide'
      ? 'bg-[#DCE8F5]/90 text-[#2F5375] border-[#BBD1E8]'
      : role === 'member'
      ? 'bg-[#EAF2EE]/90 text-[#3F6857] border-[#C6DDD2]'
      : 'bg-[#F7EFE1]/90 text-[#8B6229] border-[#E6D5B8]';

  return (
    <span className="inline-flex items-center gap-2">
      <span
        className={`inline-flex items-center px-2.5 py-1 text-xs font-medium border rounded-[8px] ${roleStyle}`}
      >
        {roleLabel}
      </span>
      {Boolean(isAdmin) && (
        <span className="inline-flex items-center px-2.5 py-1 text-xs font-medium border rounded-[8px] bg-[#FAF8F3] text-[#4A7BA7] border-[#D5DFE9]">
          Room Admin
        </span>
      )}
    </span>
  );
}
