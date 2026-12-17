import ExcelJS from 'exceljs';
import Papa from 'papaparse';
import mammoth from 'mammoth';
import { extractText } from 'unpdf';

export type WorkStatus = 'Pending' | 'In Progress' | 'In Review' | 'Completed' | 'Blocked';
export type ResourceType =
  | 'Research Paper'
  | 'YouTube / Video'
  | 'Website / Article'
  | 'Dataset / Code'
  | 'Book / Docs'
  | 'Other';

export interface RosterEntry {
  user_id: number;
  name: string;
  email: string;
  role: string;
}

export interface MilestoneEntry {
  id: number;
  title: string;
}

export interface ExtractedMilestone {
  title: string;
  description: string;
  status: WorkStatus;
  planned_start: string;
  planned_end: string;
}

export interface ExtractedTask {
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

export interface ExtractedResource {
  resource_type: ResourceType;
  title: string;
  url: string;
  description: string;
  authors: string;
  year_published: number | null;
  status: 'Unselected' | 'Need to Read' | 'Reading' | 'Reviewed';
  research_gap: string;
  relevance: 'High' | 'Medium' | 'Low';
}

export interface ExtractedCheckin {
  week_label: string;
  completed_text: string;
  next_up_text: string;
  blockers_text: string;
}

export interface ExtractedBundle {
  milestones: ExtractedMilestone[];
  tasks: ExtractedTask[];
  research_resources: ExtractedResource[];
  checkins: ExtractedCheckin[];
}

function isoDateOffset(days: number, baseDate = new Date()): string {
  const d = new Date(Date.UTC(baseDate.getUTCFullYear(), baseDate.getUTCMonth(), baseDate.getUTCDate()));
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const MONTH_MAP: Record<string, number> = {
  jan: 0, january: 0,
  feb: 1, february: 1,
  mar: 2, march: 2,
  apr: 3, april: 3,
  may: 4,
  jun: 5, june: 5,
  jul: 6, july: 6,
  aug: 7, august: 7,
  sep: 8, sept: 8, september: 8,
  oct: 9, october: 9,
  nov: 10, november: 10,
  dec: 11, december: 11,
};

const WEEKDAY_MAP: Record<string, number> = {
  sunday: 0, sun: 0,
  monday: 1, mon: 1,
  tuesday: 2, tue: 2, tues: 2,
  wednesday: 3, wed: 3,
  thursday: 4, thu: 4, thurs: 4,
  friday: 5, fri: 5,
  saturday: 6, sat: 6,
};

export function normalizeDateValue(raw: unknown, referenceDate = new Date()): string | null {
  if (!raw) return null;
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return raw.toISOString().slice(0, 10);
  }
  const str = String(raw).trim();
  if (!str) return null;

  // ISO YYYY-MM-DD
  const isoMatch = str.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
  }

  // DD/MM/YYYY or MM/DD/YYYY or DD-MM-YYYY
  const slashMatch = str.match(/\b(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})\b/);
  if (slashMatch) {
    const first = Number(slashMatch[1]);
    const second = Number(slashMatch[2]);
    const year = slashMatch[3];
    // If first > 12 it must be DD/MM/YYYY, otherwise treat <=12 safely
    const month = first > 12 ? second : first;
    const day = first > 12 ? first : second;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  const lower = str.toLowerCase();
  if (/\btoday\b/.test(lower)) return isoDateOffset(0, referenceDate);
  if (/\btomorrow\b/.test(lower)) return isoDateOffset(1, referenceDate);
  if (/\byesterday\b/.test(lower)) return isoDateOffset(-1, referenceDate);
  if (/\bnext week\b/.test(lower)) return isoDateOffset(7, referenceDate);

  const inDaysMatch = lower.match(/\bin\s+(\d+)\s+days?\b/);
  if (inDaysMatch) {
    return isoDateOffset(Number(inDaysMatch[1]), referenceDate);
  }

  // "next Friday", "this Monday", "by Friday"
  const weekdayMatch = lower.match(
    /\b(?:(next|this)\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/
  );
  if (weekdayMatch) {
    const qualifier = weekdayMatch[1];
    const targetDay = WEEKDAY_MAP[weekdayMatch[2]];
    const currentDay = referenceDate.getUTCDay();
    let delta = (targetDay - currentDay + 7) % 7;
    if (delta === 0) delta = 7;
    if (qualifier === 'next' && delta < 7) {
      // If today is Wednesday and user says "next Friday", keep upcoming Friday unless <= 1 day
      if (targetDay <= currentDay) delta += 7;
    }
    return isoDateOffset(delta, referenceDate);
  }

  // "Dec 28", "Dec 28, 2026", "28 December 2026"
  const monthFirst = lower.match(
    /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s*(\d{4}))?\b/
  );
  if (monthFirst) {
    const monthIdx = MONTH_MAP[monthFirst[1]];
    const day = Number(monthFirst[2]);
    let year = monthFirst[3] ? Number(monthFirst[3]) : referenceDate.getUTCFullYear();
    if (!monthFirst[3] && monthIdx < referenceDate.getUTCMonth()) {
      year += 1;
    }
    return `${year}-${String(monthIdx + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }

  const dayFirst = lower.match(
    /\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\s+(\d{4}))?\b/
  );
  if (dayFirst) {
    const day = Number(dayFirst[1]);
    const monthIdx = MONTH_MAP[dayFirst[2]];
    let year = dayFirst[3] ? Number(dayFirst[3]) : referenceDate.getUTCFullYear();
    if (!dayFirst[3] && monthIdx < referenceDate.getUTCMonth()) {
      year += 1;
    }
    return `${year}-${String(monthIdx + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }

  return null;
}

function normalizeWorkStatus(raw: unknown): WorkStatus {
  const s = String(raw || '').toLowerCase();
  if (s.includes('complete') || s.includes('done') || s.includes('finished')) return 'Completed';
  if (s.includes('review')) return 'In Review';
  if (s.includes('block') || s.includes('stuck') || s.includes('hold')) return 'Blocked';
  if (s.includes('progress') || s.includes('working') || s.includes('ongoing') || s.includes('active')) {
    return 'In Progress';
  }
  return 'Pending';
}

function matchAssignee(rawText: string, roster: RosterEntry[]): RosterEntry | null {
  if (!rawText) return null;
  const lower = rawText.toLowerCase();
  // Exact email or full name match first
  for (const r of roster) {
    if (lower.includes(r.email.toLowerCase()) || lower.includes(r.name.toLowerCase())) {
      return r;
    }
  }
  // First name match
  for (const r of roster) {
    const first = r.name.split(/\s+/)[0]?.toLowerCase();
    if (first && first.length >= 2) {
      const rx = new RegExp(`\\b${first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
      if (rx.test(lower)) return r;
    }
  }
  return null;
}

function detectResourceType(url: string, text: string): ResourceType {
  const combined = `${url} ${text}`.toLowerCase();
  if (combined.includes('youtube.com') || combined.includes('youtu.be') || combined.includes('lecture') || combined.includes('video')) {
    return 'YouTube / Video';
  }
  if (combined.includes('github.com') || combined.includes('kaggle.com') || combined.includes('huggingface.co/datasets') || combined.includes('dataset') || combined.includes('repo')) {
    return 'Dataset / Code';
  }
  if (combined.includes('arxiv.org') || combined.includes('doi.org') || combined.includes('ieee') || combined.includes('acm.org') || combined.includes('paper')) {
    return 'Research Paper';
  }
  if (combined.includes('book') || combined.includes('docs') || combined.includes('documentation')) {
    return 'Book / Docs';
  }
  return 'Website / Article';
}

function findField(row: Record<string, unknown>, candidates: string[]): unknown {
  const entries = Object.entries(row);
  for (const cand of candidates) {
    for (const [k, v] of entries) {
      const norm = k.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (norm === cand || norm.includes(cand)) {
        if (v !== undefined && v !== null && String(v).trim() !== '') return v;
      }
    }
  }
  return undefined;
}

export function mapSpreadsheetSheets(
  sheets: Array<{ name: string; rows: Array<Record<string, unknown>> }>,
  roster: RosterEntry[]
): ExtractedBundle {
  const bundle: ExtractedBundle = {
    milestones: [],
    tasks: [],
    research_resources: [],
    checkins: [],
  };

  for (const sheet of sheets) {
    if (!sheet.rows.length) continue;
    const sampleKeys = Object.keys(sheet.rows[0]).map((k) =>
      k.toLowerCase().replace(/[^a-z0-9]/g, '')
    );
    const sheetLower = sheet.name.toLowerCase();

    const looksLikeResources =
      sheetLower.includes('research') ||
      sheetLower.includes('paper') ||
      sheetLower.includes('literature') ||
      sheetLower.includes('resource') ||
      sampleKeys.some((k) =>
        ['url', 'link', 'authors', 'author', 'researchgap', 'doi', 'yearpublished'].includes(k)
      );

    const looksLikeMilestones =
      !looksLikeResources &&
      (sheetLower.includes('milestone') ||
        sheetLower.includes('phase') ||
        (sampleKeys.some((k) => k.includes('plannedstart') || k === 'startdate') &&
          !sampleKeys.some((k) => k === 'task' || k === 'tasktitle')));

    for (const row of sheet.rows) {
      if (looksLikeResources) {
        const title = String(
          findField(row, ['title', 'paper', 'resourcename', 'name', 'topic']) || ''
        ).trim();
        const url = String(findField(row, ['url', 'link', 'doi', 'href']) || '').trim();
        if (!title && !url) continue;
        const resolvedUrl = url || 'https://scholar.google.com';
        const desc = String(
          findField(row, ['description', 'summary', 'notes', 'abstract']) || title
        ).trim();
        const authors = String(findField(row, ['authors', 'author', 'creator', 'source']) || '').trim();
        const rawYear = findField(row, ['yearpublished', 'year']);
        const yearNum = rawYear ? Number(rawYear) : null;
        const gap = String(findField(row, ['researchgap', 'gap', 'takeaway']) || '').trim();
        const rawStatus = String(findField(row, ['status', 'readingstatus']) || '');
        const status = rawStatus.toLowerCase().includes('review')
          ? 'Reviewed'
          : rawStatus.toLowerCase().includes('read')
          ? rawStatus.toLowerCase().includes('need')
            ? 'Need to Read'
            : 'Reading'
          : gap
          ? 'Reviewed'
          : 'Need to Read';

        bundle.research_resources.push({
          resource_type: detectResourceType(resolvedUrl, `${title} ${authors}`),
          title: title || resolvedUrl,
          url: resolvedUrl,
          description: desc || title,
          authors,
          year_published: yearNum && Number.isInteger(yearNum) ? yearNum : null,
          status,
          research_gap: gap || (status === 'Reviewed' ? 'Extracted from uploaded sheet' : ''),
          relevance: 'Medium',
        });
      } else if (looksLikeMilestones) {
        const title = String(
          findField(row, ['title', 'milestone', 'phase', 'name']) || ''
        ).trim();
        if (!title) continue;
        const start =
          normalizeDateValue(findField(row, ['plannedstart', 'startdate', 'start'])) ||
          isoDateOffset(0);
        const end =
          normalizeDateValue(findField(row, ['plannedend', 'enddate', 'end', 'deadline'])) ||
          isoDateOffset(14);
        bundle.milestones.push({
          title,
          description: String(findField(row, ['description', 'summary', 'notes']) || '').trim(),
          status: normalizeWorkStatus(findField(row, ['status', 'state'])),
          planned_start: start,
          planned_end: end,
        });
      } else {
        const title = String(
          findField(row, ['title', 'task', 'tasktitle', 'work', 'deliverable', 'item', 'name']) ||
            ''
        ).trim();
        if (!title) continue;
        const assigneeRaw = String(
          findField(row, ['assignee', 'assignedto', 'owner', 'member', 'person']) || ''
        );
        const matched = matchAssignee(assigneeRaw, roster);
        const milestoneRaw = String(
          findField(row, ['milestone', 'phase', 'milestonetitle']) || ''
        ).trim();
        const dueDate = normalizeDateValue(
          findField(row, ['duedate', 'deadline', 'due', 'targetdate', 'date'])
        );
        const blocker = String(findField(row, ['blocker', 'blockerreason', 'reason']) || '').trim();
        const status = blocker ? 'Blocked' : normalizeWorkStatus(findField(row, ['status', 'state']));
        const linkVal = String(findField(row, ['link', 'url', 'attachment']) || '').trim();

        bundle.tasks.push({
          title,
          description: String(findField(row, ['description', 'details', 'notes']) || '').trim(),
          status,
          blocker_reason: blocker,
          assignee_id: matched?.user_id ?? null,
          assignee_name: matched?.name ?? null,
          due_date: dueDate,
          milestone_title: milestoneRaw || null,
          attachment_url: linkVal || undefined,
        });
      }
    }
  }

  return bundle;
}

export function parseNaturalTextLocally(
  text: string,
  roster: RosterEntry[],
  existingMilestones: MilestoneEntry[],
  referenceDate = new Date()
): ExtractedBundle {
  const bundle: ExtractedBundle = {
    milestones: [],
    tasks: [],
    research_resources: [],
    checkins: [],
  };

  // Split by newlines, bullets, or clear clause boundaries ("and add", "also", periods)
  const rawLines = text
    .split(/\r?\n|(?:\s*[.;]\s+)|(?:\s+\band\s+(?=(?:create|add|make|mark|set|schedule|upload|log|assign)\b))|(?:\s+\balso\s+)/i)
    .map((s) => s.replace(/^[\s\-*•\d.)]+/, '').trim())
    .filter((s) => s.length >= 4);

  for (const clause of rawLines) {
    const lower = clause.toLowerCase();

    // 1. Check for URL / Resource
    const urlMatch = clause.match(/https?:\/\/[^\s,)]+/i);
    if (
      urlMatch ||
      /\b(?:add|save|upload)\s+(?:a\s+)?(?:paper|article|video|youtube|lecture|website|resource|dataset)\b/i.test(
        lower
      )
    ) {
      const rawUrl = urlMatch ? urlMatch[0].replace(/[).,;]+$/, '') : 'https://scholar.google.com';
      let hostLabel = 'resource';
      try {
        hostLabel = new URL(rawUrl).hostname;
      } catch {
        hostLabel = 'link';
      }
      const cleanedTitle = clause
        .replace(/https?:\/\/[^\s,)]+/gi, '')
        .replace(/^(?:add|save|upload|include)\s+(?:a\s+)?(?:research\s+)?(?:paper|article|video|youtube|lecture|website|resource|dataset)\s*(?:called|titled|named|on|about|:)?\s*/i, '')
        .trim();
      const title = cleanedTitle || `Resource (${hostLabel})`;
      bundle.research_resources.push({
        resource_type: detectResourceType(rawUrl, clause),
        title: title.charAt(0).toUpperCase() + title.slice(1),
        url: rawUrl,
        description: clause,
        authors: '',
        year_published: referenceDate.getUTCFullYear(),
        status: 'Need to Read',
        research_gap: '',
        relevance: 'Medium',
      });
      continue;
    }

    // 2. Check for Weekly Check-in
    if (/\b(?:check-?in|weekly update|standup)\b/i.test(lower)) {
      bundle.checkins.push({
        week_label: `Week of ${isoDateOffset(0, referenceDate)}`,
        completed_text: clause,
        next_up_text: 'Continue next scheduled milestone deliverables.',
        blockers_text: lower.includes('block') ? clause : '',
      });
      continue;
    }

    // 3. Check for Milestone creation ("create milestone ...", "new phase ...")
    if (/\b(?:milestone|phase)\b/i.test(lower) && !/\btask\b/i.test(lower)) {
      // Extract date range: "from X to Y" / "starting X until Y"
      let plannedStart = isoDateOffset(0, referenceDate);
      let plannedEnd = isoDateOffset(14, referenceDate);
      const rangeMatch = clause.match(
        /\b(?:from|starting)\s+(.+?)\s+(?:to|until|till|through|-)\s+(.+?)(?:$|\s+(?:and|with|for)\b)/i
      );
      if (rangeMatch) {
        const s = normalizeDateValue(rangeMatch[1], referenceDate);
        const e = normalizeDateValue(rangeMatch[2], referenceDate);
        if (s) plannedStart = s;
        if (e) plannedEnd = e;
      } else {
        const singleDate = normalizeDateValue(clause, referenceDate);
        if (singleDate) plannedEnd = singleDate;
      }

      let title = clause
        .replace(/^(?:create|add|set|make|new)\s+(?:a\s+)?(?:new\s+)?(?:milestone|phase)\s*(?:called|named|titled|:)?\s*/i, '')
        .replace(/\b(?:from|starting)\s+.+$/i, '')
        .replace(/\b(?:due|by|until)\s+.+$/i, '')
        .trim();
      if (!title) title = 'Project Milestone';

      bundle.milestones.push({
        title: title.charAt(0).toUpperCase() + title.slice(1),
        description: '',
        status: normalizeWorkStatus(clause),
        planned_start: plannedStart,
        planned_end: plannedEnd,
      });
      continue;
    }

    // 4. Otherwise treat as a Task / Deliverable
    const assignee = matchAssignee(clause, roster);
    const dueDate = normalizeDateValue(clause, referenceDate);
    const status = normalizeWorkStatus(clause);

    let blockerReason = '';
    if (status === 'Blocked') {
      const blkMatch = clause.match(/\b(?:because(?:\s+of)?|waiting\s+(?:on|for)|due\s+to|blocker:?)\s+(.+)$/i);
      blockerReason = blkMatch ? blkMatch[1].trim() : 'Flagged as blocked';
    }

    let matchedMilestone: string | null = null;
    for (const ms of existingMilestones) {
      if (lower.includes(ms.title.toLowerCase())) {
        matchedMilestone = ms.title;
        break;
      }
    }
    if (!matchedMilestone && bundle.milestones.length > 0) {
      matchedMilestone = bundle.milestones[bundle.milestones.length - 1].title;
    }

    let cleanTitle = clause
      .replace(/^(?:please\s+)?(?:create|add|make|assign|log|set|mark)\s+(?:a\s+)?(?:new\s+)?task\s*(?:called|named|titled|to|for|:)?\s*/i, '')
      .replace(/\b(?:assigned\s+to|assign\s+to|for)\s+[a-z\s']+?(?=\s+(?:to|due|by|before|on|as|in|$))/i, '')
      .replace(/\b(?:due|by|before|deadline(?:\s+is)?)\s+(?:next\s+\w+|this\s+\w+|tomorrow|today|in\s+\d+\s+days?|\d{4}-\d{2}-\d{2}|[a-z]+\s+\d{1,2}(?:,?\s*\d{4})?)\b/gi, '')
      .replace(/\b(?:as\s+)?(?:completed|in\s+progress|in\s+review|pending|blocked)\b.*$/i, '')
      .replace(/^to\s+/i, '')
      .trim();

    if (!cleanTitle) cleanTitle = clause;

    bundle.tasks.push({
      title: cleanTitle.charAt(0).toUpperCase() + cleanTitle.slice(1),
      description: '',
      status,
      blocker_reason: blockerReason,
      assignee_id: assignee?.user_id ?? null,
      assignee_name: assignee?.name ?? null,
      due_date: dueDate,
      milestone_title: matchedMilestone,
    });
  }

  return bundle;
}

async function analyzeWithGemini(
  text: string,
  roster: RosterEntry[],
  existingMilestones: MilestoneEntry[],
  referenceDate = new Date()
): Promise<ExtractedBundle | null> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;

  const todayIso = isoDateOffset(0, referenceDate);
  const prompt = `You are a project planning assistant for ScholarTrack.
Today's date is ${todayIso}.
Team members: ${JSON.stringify(roster.map((r) => ({ id: r.user_id, name: r.name, role: r.role })))}
Existing milestones: ${JSON.stringify(existingMilestones)}

Extract any milestones, tasks, research/learning resources, or weekly check-ins mentioned in the user text below.
Return ONLY valid JSON matching this exact structure:
{
  "milestones": [{ "title": string, "description": string, "status": "Pending"|"In Progress"|"In Review"|"Completed"|"Blocked", "planned_start": "YYYY-MM-DD", "planned_end": "YYYY-MM-DD" }],
  "tasks": [{ "title": string, "description": string, "status": "Pending"|"In Progress"|"In Review"|"Completed"|"Blocked", "blocker_reason": string, "assignee_id": number|null, "assignee_name": string|null, "due_date": "YYYY-MM-DD"|null, "milestone_title": string|null }],
  "research_resources": [{ "resource_type": "Research Paper"|"YouTube / Video"|"Website / Article"|"Dataset / Code"|"Book / Docs"|"Other", "title": string, "url": string, "description": string, "authors": string, "year_published": number|null, "status": "Unselected"|"Need to Read"|"Reading"|"Reviewed", "research_gap": string, "relevance": "High"|"Medium"|"Low" }],
  "checkins": [{ "week_label": string, "completed_text": string, "next_up_text": string, "blockers_text": string }]
}

User text:
${text.slice(0, 12000)}`;

  try {
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
        apiKey
      )}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json' },
        }),
      }
    );
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawJson = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawJson) return null;
    const parsed = JSON.parse(rawJson) as Partial<ExtractedBundle>;
    return {
      milestones: Array.isArray(parsed.milestones) ? parsed.milestones : [],
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
      research_resources: Array.isArray(parsed.research_resources) ? parsed.research_resources : [],
      checkins: Array.isArray(parsed.checkins) ? parsed.checkins : [],
    };
  } catch {
    return null;
  }
}

export async function analyzeTextToActions(
  text: string,
  roster: RosterEntry[],
  existingMilestones: MilestoneEntry[]
): Promise<{ extracted: ExtractedBundle; usedAi: boolean }> {
  const aiResult = await analyzeWithGemini(text, roster, existingMilestones);
  if (aiResult) {
    return { extracted: aiResult, usedAi: true };
  }
  return {
    extracted: parseNaturalTextLocally(text, roster, existingMilestones),
    usedAi: false,
  };
}

export async function extractFromUploadedFile(
  buffer: Buffer,
  fileName: string,
  roster: RosterEntry[],
  existingMilestones: MilestoneEntry[]
): Promise<{
  fileType: string;
  rawPreview: string;
  extracted: ExtractedBundle;
  usedAi: boolean;
}> {
  const ext = fileName.split('.').pop()?.toLowerCase() || '';

  // 1. Excel (.xlsx)
  if (ext === 'xlsx') {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
    const sheets: Array<{ name: string; rows: Array<Record<string, unknown>> }> = [];
    const previewLines: string[] = [];

    workbook.eachSheet((ws) => {
      const headers: string[] = [];
      const rows: Array<Record<string, unknown>> = [];
      previewLines.push(`Sheet: ${ws.name}`);

      ws.eachRow((row, rowNumber) => {
        const vals = (row.values as unknown[]).slice(1);
        if (rowNumber === 1) {
          vals.forEach((v, idx) => headers.push(String(v ?? `Column${idx + 1}`).trim()));
          previewLines.push(headers.join(' | '));
        } else {
          const obj: Record<string, unknown> = {};
          let nonEmpty = false;
          vals.forEach((v, idx) => {
            const key = headers[idx] || `Column${idx + 1}`;
            const cellVal =
              v && typeof v === 'object' && 'text' in v
                ? (v as { text: unknown }).text
                : v && typeof v === 'object' && 'result' in v
                ? (v as { result: unknown }).result
                : v;
            if (cellVal !== undefined && cellVal !== null && String(cellVal).trim() !== '') {
              nonEmpty = true;
            }
            obj[key] = cellVal;
          });
          if (nonEmpty) {
            rows.push(obj);
            if (previewLines.length < 40) {
              previewLines.push(
                headers.map((h) => String(obj[h] ?? '')).join(' | ')
              );
            }
          }
        }
      });

      sheets.push({ name: ws.name, rows });
    });

    const extracted = mapSpreadsheetSheets(sheets, roster);
    return {
      fileType: 'Excel Spreadsheet (.xlsx)',
      rawPreview: previewLines.join('\n').slice(0, 5000),
      extracted,
      usedAi: false,
    };
  }

  // 2. CSV / TSV
  if (ext === 'csv' || ext === 'tsv') {
    const csvText = buffer.toString('utf8');
    const parsed = Papa.parse<Record<string, unknown>>(csvText, {
      header: true,
      skipEmptyLines: true,
    });
    const extracted = mapSpreadsheetSheets([{ name: fileName, rows: parsed.data }], roster);
    return {
      fileType: 'CSV Spreadsheet',
      rawPreview: csvText.slice(0, 5000),
      extracted,
      usedAi: false,
    };
  }

  // 3. Word (.docx)
  let rawText = '';
  let fileType = 'Text Document';
  if (ext === 'docx') {
    const result = await mammoth.extractRawText({ buffer });
    rawText = result.value || '';
    fileType = 'Word Document (.docx)';
  } else if (ext === 'pdf') {
    const result = await extractText(new Uint8Array(buffer), { mergePages: true });
    rawText = Array.isArray(result.text) ? result.text.join('\n') : String(result.text || '');
    fileType = 'PDF Document (.pdf)';
  } else {
    rawText = buffer.toString('utf8');
    fileType = ext ? `${ext.toUpperCase()} Document` : 'Text Document';
  }

  const { extracted, usedAi } = await analyzeTextToActions(rawText, roster, existingMilestones);
  return {
    fileType,
    rawPreview: rawText.trim().slice(0, 5000),
    extracted,
    usedAi,
  };
}
