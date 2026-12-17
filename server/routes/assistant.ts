import { Router } from 'express';
import multer from 'multer';
import type { AppDatabase, QueryRunner } from '../db.js';
import { logActivity, withImmediateTransaction } from '../db.js';
import { requireAuth, requireTeamAccess } from '../middleware.js';
import {
  analyzeTextToActions,
  extractFromUploadedFile,
  type ExtractedBundle,
  type MilestoneEntry,
  type RosterEntry,
} from '../services/extractor.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

const VALID_WORK_STATUSES = ['Pending', 'In Progress', 'In Review', 'Completed', 'Blocked'];
const VALID_READING_STATUSES = ['Unselected', 'Need to Read', 'Reading', 'Reviewed'];
const VALID_RELEVANCE = ['High', 'Medium', 'Low'];
const VALID_RESOURCE_TYPES = [
  'Research Paper',
  'YouTube / Video',
  'Website / Article',
  'Dataset / Code',
  'Book / Docs',
  'Other',
];

async function getTeamContext(
  runner: QueryRunner,
  teamId: number
): Promise<{ roster: RosterEntry[]; milestones: MilestoneEntry[] }> {
  const roster = await runner.all<RosterEntry>(
    `SELECT tm.user_id, u.name, u.email, tm.role
     FROM team_memberships tm
     JOIN users u ON u.id = tm.user_id
     WHERE tm.team_id = ?`,
    teamId
  );

  const milestones = await runner.all<MilestoneEntry>(
    'SELECT id, title FROM milestones WHERE team_id = ? ORDER BY id ASC',
    teamId
  );

  return { roster, milestones };
}

export function createAssistantRouter(db: AppDatabase): Router {
  const router = Router();

  router.post(
    '/teams/:teamId/extract-document',
    requireAuth(db),
    requireTeamAccess(db),
    upload.single('file'),
    async (req, res) => {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'Please select a file (.xlsx, .csv, .docx, .pdf, or .txt).' });
        return;
      }

      const teamId = req.membership!.team_id;
      const { roster, milestones } = await getTeamContext(db, teamId);

      try {
        const result = await extractFromUploadedFile(
          file.buffer,
          file.originalname,
          roster,
          milestones
        );
        res.json({
          fileName: file.originalname,
          ...result,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to parse uploaded document.';
        res.status(400).json({ error: msg });
      }
    }
  );

  router.post(
    '/teams/:teamId/analyze-voice',
    requireAuth(db),
    requireTeamAccess(db),
    async (req, res) => {
      const { transcript } = req.body ?? {};
      const cleaned = typeof transcript === 'string' ? transcript.trim() : '';
      if (!cleaned || cleaned.length < 3) {
        res.status(400).json({ error: 'Please provide a spoken or typed project request.' });
        return;
      }

      const teamId = req.membership!.team_id;
      const { roster, milestones } = await getTeamContext(db, teamId);
      const { extracted, usedAi } = await analyzeTextToActions(cleaned, roster, milestones);

      res.json({
        transcript: cleaned,
        extracted,
        usedAi,
      });
    }
  );

  router.post(
    '/teams/:teamId/apply-extracted',
    requireAuth(db),
    requireTeamAccess(db),
    async (req, res) => {
      const teamId = req.membership!.team_id;
      const body = (req.body ?? {}) as Partial<ExtractedBundle> & { source?: string };
      const source = body.source === 'voice' ? 'voice' : 'document';

      const milestonesIn = Array.isArray(body.milestones) ? body.milestones : [];
      const tasksIn = Array.isArray(body.tasks) ? body.tasks : [];
      const resourcesIn = Array.isArray(body.research_resources) ? body.research_resources : [];
      const checkinsIn = Array.isArray(body.checkins) ? body.checkins : [];

      if (
        (milestonesIn.length > 0 || tasksIn.length > 0 || checkinsIn.length > 0) &&
        req.membership!.role !== 'member'
      ) {
        res.status(403).json({
          error:
            'Only Team Members can create milestones, tasks, or check-ins. (You can still import resources.)',
        });
        return;
      }

      const createdCounts = await withImmediateTransaction(db, async (tx) => {
        const { roster, milestones: existingMilestones } = await getTeamContext(tx, teamId);
        const validMemberIds = new Set(roster.map((r) => Number(r.user_id)));
        const milestoneMap = new Map<string, number>();
        for (const em of existingMilestones) {
          milestoneMap.set(em.title.trim().toLowerCase(), Number(em.id));
        }

        let milestonesCreated = 0;
        let tasksCreated = 0;
        let resourcesCreated = 0;
        let checkinsCreated = 0;

        for (const m of milestonesIn) {
          const title = typeof m.title === 'string' ? m.title.trim() : '';
          if (!title) continue;
          const status = VALID_WORK_STATUSES.includes(m.status) ? m.status : 'Pending';
          const plannedStart = m.planned_start || new Date().toISOString().slice(0, 10);
          const plannedEnd = m.planned_end || plannedStart;
          const actualEnd = status === 'Completed' ? new Date().toISOString().slice(0, 10) : null;

          const info = await tx.run(
            `INSERT INTO milestones (team_id, title, description, status, planned_start, planned_end, actual_end, created_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            teamId,
            title,
            typeof m.description === 'string' ? m.description.trim() : '',
            status,
            plannedStart,
            plannedEnd,
            actualEnd,
            req.user!.id
          );

          milestoneMap.set(title.toLowerCase(), info.lastInsertRowid);
          milestonesCreated++;
        }

        for (const t of tasksIn) {
          const title = typeof t.title === 'string' ? t.title.trim() : '';
          if (!title) continue;
          const status = VALID_WORK_STATUSES.includes(t.status) ? t.status : 'Pending';
          const milestoneId =
            t.milestone_title && milestoneMap.has(t.milestone_title.trim().toLowerCase())
              ? milestoneMap.get(t.milestone_title.trim().toLowerCase())!
              : null;
          const assigneeId =
            t.assignee_id && validMemberIds.has(Number(t.assignee_id))
              ? Number(t.assignee_id)
              : null;
          const completedAt = status === 'Completed' ? new Date().toISOString() : null;
          const attachments = t.attachment_url
            ? JSON.stringify([{ label: 'Imported Link', url: t.attachment_url }])
            : '[]';

          await tx.run(
            `INSERT INTO tasks
             (team_id, milestone_id, title, description, status, blocker_reason, assignee_id, due_date, attachment_links, completed_at, created_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            teamId,
            milestoneId,
            title,
            typeof t.description === 'string' ? t.description.trim() : '',
            status,
            typeof t.blocker_reason === 'string' ? t.blocker_reason.trim() : '',
            assigneeId,
            t.due_date || null,
            attachments,
            completedAt,
            req.user!.id
          );
          tasksCreated++;
        }

        for (const r of resourcesIn) {
          const title = typeof r.title === 'string' ? r.title.trim() : '';
          const url = typeof r.url === 'string' ? r.url.trim() : '';
          if (!title || !url) continue;

          const rType = VALID_RESOURCE_TYPES.includes(r.resource_type)
            ? r.resource_type
            : 'Website / Article';
          const gap = typeof r.research_gap === 'string' ? r.research_gap.trim() : '';
          const status =
            VALID_READING_STATUSES.includes(r.status) && !(r.status === 'Reviewed' && !gap)
              ? r.status
              : 'Need to Read';
          const relevance = VALID_RELEVANCE.includes(r.relevance) ? r.relevance : 'Medium';
          const reviewedBy = status === 'Reviewed' ? req.user!.id : null;

          await tx.run(
            `INSERT INTO research_resources
             (team_id, resource_type, title, url, description, authors, year_published, research_gap, relevance, status, added_by, reviewed_by, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))`,
            teamId,
            rType,
            title,
            url,
            typeof r.description === 'string' && r.description.trim() ? r.description.trim() : title,
            typeof r.authors === 'string' ? r.authors.trim() : '',
            r.year_published ? Number(r.year_published) : null,
            gap,
            relevance,
            status,
            req.user!.id,
            reviewedBy
          );
          resourcesCreated++;
        }

        for (const c of checkinsIn) {
          const completed = typeof c.completed_text === 'string' ? c.completed_text.trim() : '';
          if (!completed) continue;
          await tx.run(
            `INSERT INTO weekly_checkins (team_id, user_id, week_label, completed_text, next_up_text, blockers_text)
             VALUES (?, ?, ?, ?, ?, ?)`,
            teamId,
            req.user!.id,
            typeof c.week_label === 'string' && c.week_label.trim()
              ? c.week_label.trim()
              : `Week of ${new Date().toISOString().slice(0, 10)}`,
            completed,
            typeof c.next_up_text === 'string' && c.next_up_text.trim()
              ? c.next_up_text.trim()
              : 'Continue scheduled tasks.',
            typeof c.blockers_text === 'string' ? c.blockers_text.trim() : ''
          );
          checkinsCreated++;
        }

        const label = source === 'voice' ? 'voice assistant' : 'uploaded document';
        await logActivity(
          tx,
          teamId,
          req.user!.id,
          source === 'voice' ? 'voice_command_applied' : 'document_extracted_import',
          `${req.user!.name} added ${milestonesCreated} milestones, ${tasksCreated} tasks, ${resourcesCreated} resources via ${label}`,
          'team',
          teamId
        );

        return {
          milestonesCreated,
          tasksCreated,
          resourcesCreated,
          checkinsCreated,
        };
      });

      res.status(201).json({ ok: true, created: createdCounts });
    }
  );

  return router;
}
