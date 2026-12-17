import { Router } from 'express';
import type { AppDatabase } from '../db.js';
import { logActivity, withImmediateTransaction } from '../db.js';
import { requireAuth, requireTeamAccess } from '../middleware.js';
import { getSeatCounts } from './teams.js';

const VALID_WORK_STATUSES = ['Pending', 'In Progress', 'In Review', 'Completed', 'Blocked'];
const VALID_APPROVAL_STATUSES = ['Pending Review', 'Approved', 'Needs Revision'];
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

function safeJsonArray(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

export function createTransferRouter(db: AppDatabase): Router {
  const router = Router();

  // Export complete workspace data as a self-contained JSON document
  router.get('/teams/:teamId/export', requireAuth(db), requireTeamAccess(db), async (req, res) => {
    const teamId = req.membership!.team_id;
    const team = (await db.get<Record<string, unknown>>(
      'SELECT * FROM teams WHERE id = ?',
      teamId
    ))!;

    const roster = await db.all(
      `SELECT tm.user_id, u.name, u.email, tm.role, tm.is_room_admin, tm.joined_at
       FROM team_memberships tm
       JOIN users u ON u.id = tm.user_id
       WHERE tm.team_id = ?
       ORDER BY tm.joined_at ASC`,
      teamId
    );

    const milestones = await db.all(
      'SELECT * FROM milestones WHERE team_id = ? ORDER BY id ASC',
      teamId
    );

    const taskRows = await db.all<Record<string, unknown>>(
      `SELECT t.*, u.email AS assignee_email, u.name AS assignee_name
       FROM tasks t
       LEFT JOIN users u ON u.id = t.assignee_id
       WHERE t.team_id = ?
       ORDER BY t.id ASC`,
      teamId
    );
    const tasks = taskRows.map((t) => ({
      ...t,
      attachment_links: safeJsonArray(t.attachment_links),
    }));

    const resourceRows = await db.all<Record<string, unknown>>(
      `SELECT r.*,
              ua.email AS added_by_email, ua.name AS added_by_name,
              ur.email AS reviewed_by_email, ur.name AS reviewed_by_name
       FROM research_resources r
       LEFT JOIN users ua ON ua.id = r.added_by
       LEFT JOIN users ur ON ur.id = r.reviewed_by
       WHERE r.team_id = ?
       ORDER BY r.id ASC`,
      teamId
    );
    const research_resources = resourceRows.map((r) => ({
      ...r,
      tags: safeJsonArray(r.tags),
    }));

    const weekly_checkins = await db.all(
      `SELECT wc.*, u.email AS author_email, u.name AS author_name
       FROM weekly_checkins wc
       JOIN users u ON u.id = wc.user_id
       WHERE wc.team_id = ?
       ORDER BY wc.id ASC`,
      teamId
    );

    const minuteRows = await db.all<Record<string, unknown>>(
      `SELECT mm.*, u.email AS creator_email, u.name AS creator_name
       FROM meeting_minutes mm
       LEFT JOIN users u ON u.id = mm.created_by
       WHERE mm.team_id = ?
       ORDER BY mm.id ASC`,
      teamId
    );
    const meeting_minutes = minuteRows.map((m) => ({
      ...m,
      suggestions: safeJsonArray(m.suggestions_json),
    }));

    const mentor_reviews = await db.all(
      `SELECT mr.*, u.email AS author_email, u.name AS author_name
       FROM mentor_reviews mr
       LEFT JOIN users u ON u.id = mr.created_by
       WHERE mr.team_id = ?
       ORDER BY mr.id ASC`,
      teamId
    );

    const activity_logs = await db.all(
      `SELECT al.*, u.email AS actor_email, u.name AS actor_name
       FROM activity_logs al
       LEFT JOIN users u ON u.id = al.user_id
       WHERE al.team_id = ?
       ORDER BY al.id ASC`,
      teamId
    );

    const slug = String(team.name || 'workspace')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const dateStamp = new Date().toISOString().slice(0, 10);

    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${slug || 'workspace'}-export-${dateStamp}.json"`
    );
    res.json({
      schema_version: '1.0',
      exported_at: new Date().toISOString(),
      exported_by: req.user,
      team,
      roster,
      milestones,
      tasks,
      research_resources,
      weekly_checkins,
      meeting_minutes,
      mentor_reviews,
      activity_logs,
    });
  });

  // Upload exported JSON document back to update / sync workspace records atomically
  router.post('/teams/:teamId/import', requireAuth(db), requireTeamAccess(db), async (req, res) => {
    const teamId = req.membership!.team_id;
    if (req.membership!.role !== 'member' && !req.membership!.is_room_admin) {
      res.status(403).json({
        error: 'Only Team Members or Room Admins can import updates to the workspace.',
      });
      return;
    }

    const payload = req.body;
    if (!payload || typeof payload !== 'object' || payload.schema_version !== '1.0') {
      res.status(400).json({
        error: 'Invalid workspace document. Please upload a valid ScholarTrack v1.0 JSON export.',
      });
      return;
    }

    try {
      const summary = await withImmediateTransaction(db, async (tx) => {
        const rosterRows = await tx.all<{ user_id: number; email: string }>(
          `SELECT tm.user_id, LOWER(u.email) AS email
           FROM team_memberships tm JOIN users u ON u.id = tm.user_id
           WHERE tm.team_id = ?`,
          teamId
        );

        const validUserIds = new Set(rosterRows.map((r) => Number(r.user_id)));
        const emailToUserId = new Map(rosterRows.map((r) => [r.email, Number(r.user_id)]));

        const resolveTeamUser = (idVal: unknown, emailVal: unknown): number | null => {
          if (typeof emailVal === 'string' && emailVal.trim()) {
            const found = emailToUserId.get(emailVal.trim().toLowerCase());
            if (found) return found;
          }
          const numId = Number(idVal);
          if (Number.isInteger(numId) && validUserIds.has(numId)) {
            return numId;
          }
          return null;
        };

        const counts = await getSeatCounts(tx, teamId);
        let teamUpdated = false;
        if (payload.team && typeof payload.team === 'object') {
          const currentTeam = (await tx.get<Record<string, unknown>>(
            'SELECT * FROM teams WHERE id = ?',
            teamId
          ))!;
          const nextName =
            typeof payload.team.name === 'string' && payload.team.name.trim()
              ? payload.team.name.trim()
              : String(currentTeam.name);
          const nextDesc =
            typeof payload.team.description === 'string'
              ? payload.team.description.trim()
              : String(currentTeam.description || '');
          const nextDeadline =
            typeof payload.team.deadline === 'string' && payload.team.deadline.trim()
              ? payload.team.deadline.trim()
              : String(currentTeam.deadline);

          const rawMaxM = Number(payload.team.max_members);
          const nextMaxMembers =
            Number.isInteger(rawMaxM) && rawMaxM >= counts.members
              ? rawMaxM
              : Number(currentTeam.max_members);

          const rawMaxG = Number(payload.team.max_guides);
          const nextMaxGuides =
            Number.isInteger(rawMaxG) && rawMaxG >= counts.guides
              ? rawMaxG
              : Number(currentTeam.max_guides);

          await tx.run(
            `UPDATE teams SET name = ?, description = ?, deadline = ?, max_members = ?, max_guides = ? WHERE id = ?`,
            nextName,
            nextDesc,
            nextDeadline,
            nextMaxMembers,
            nextMaxGuides,
            teamId
          );
          teamUpdated = true;
        }

        const stats = {
          teamUpdated,
          milestonesUpdated: 0,
          milestonesAdded: 0,
          tasksUpdated: 0,
          tasksAdded: 0,
          resourcesUpdated: 0,
          resourcesAdded: 0,
          checkinsUpdated: 0,
          checkinsAdded: 0,
          minutesUpdated: 0,
          minutesAdded: 0,
        };

        // 1. Upsert Milestones
        const milestoneIdMap = new Map<number, number>();
        if (Array.isArray(payload.milestones)) {
          for (const m of payload.milestones) {
            if (!m || typeof m !== 'object' || !String(m.title || '').trim()) continue;
            const title = String(m.title).trim();
            const desc = typeof m.description === 'string' ? m.description.trim() : '';
            const status = VALID_WORK_STATUSES.includes(m.status) ? m.status : 'Pending';
            const plannedStart = String(m.planned_start || new Date().toISOString().slice(0, 10));
            const plannedEnd = String(m.planned_end || plannedStart);
            const actualEnd = m.actual_end ? String(m.actual_end) : null;
            const approval = VALID_APPROVAL_STATUSES.includes(m.approval_status)
              ? m.approval_status
              : 'Pending Review';

            const origId = Number(m.id);
            const existing =
              Number.isInteger(origId) && origId > 0
                ? await tx.get(
                    'SELECT id FROM milestones WHERE id = ? AND team_id = ?',
                    origId,
                    teamId
                  )
                : undefined;

            if (existing) {
              await tx.run(
                `UPDATE milestones
                 SET title = ?, description = ?, status = ?, planned_start = ?, planned_end = ?, actual_end = ?, approval_status = ?
                 WHERE id = ? AND team_id = ?`,
                title,
                desc,
                status,
                plannedStart,
                plannedEnd,
                actualEnd,
                approval,
                origId,
                teamId
              );
              milestoneIdMap.set(origId, origId);
              stats.milestonesUpdated++;
            } else {
              const info = await tx.run(
                `INSERT INTO milestones
                 (team_id, title, description, status, planned_start, planned_end, actual_end, approval_status, created_by)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                teamId,
                title,
                desc,
                status,
                plannedStart,
                plannedEnd,
                actualEnd,
                approval,
                req.user!.id
              );
              const newId = info.lastInsertRowid;
              if (Number.isInteger(origId) && origId > 0) milestoneIdMap.set(origId, newId);
              stats.milestonesAdded++;
            }
          }
        }

        // 2. Upsert Tasks
        if (Array.isArray(payload.tasks)) {
          for (const t of payload.tasks) {
            if (!t || typeof t !== 'object' || !String(t.title || '').trim()) continue;
            const title = String(t.title).trim();
            const desc = typeof t.description === 'string' ? t.description.trim() : '';
            const status = VALID_WORK_STATUSES.includes(t.status) ? t.status : 'Pending';
            const blocker = typeof t.blocker_reason === 'string' ? t.blocker_reason.trim() : '';
            const depUrl = typeof t.dependency_url === 'string' ? t.dependency_url.trim() : '';
            const dueDate = t.due_date ? String(t.due_date) : null;
            const completedAt =
              status === 'Completed'
                ? t.completed_at
                  ? String(t.completed_at)
                  : new Date().toISOString()
                : null;
            const attachments = JSON.stringify(safeJsonArray(t.attachment_links));
            const assigneeId = resolveTeamUser(t.assignee_id, t.assignee_email);

            let milestoneId: number | null = null;
            const rawMid = Number(t.milestone_id);
            if (Number.isInteger(rawMid) && rawMid > 0) {
              if (milestoneIdMap.has(rawMid)) {
                milestoneId = milestoneIdMap.get(rawMid)!;
              } else {
                const mExists = await tx.get(
                  'SELECT id FROM milestones WHERE id = ? AND team_id = ?',
                  rawMid,
                  teamId
                );
                if (mExists) milestoneId = rawMid;
              }
            }

            const origId = Number(t.id);
            const existing =
              Number.isInteger(origId) && origId > 0
                ? await tx.get(
                    'SELECT id FROM tasks WHERE id = ? AND team_id = ?',
                    origId,
                    teamId
                  )
                : undefined;

            if (existing) {
              await tx.run(
                `UPDATE tasks
                 SET milestone_id = ?, title = ?, description = ?, status = ?, blocker_reason = ?, dependency_url = ?, assignee_id = ?, due_date = ?, attachment_links = ?, completed_at = ?
                 WHERE id = ? AND team_id = ?`,
                milestoneId,
                title,
                desc,
                status,
                blocker,
                depUrl,
                assigneeId,
                dueDate,
                attachments,
                completedAt,
                origId,
                teamId
              );
              stats.tasksUpdated++;
            } else {
              await tx.run(
                `INSERT INTO tasks
                 (team_id, milestone_id, title, description, status, blocker_reason, dependency_url, assignee_id, due_date, attachment_links, completed_at, created_by)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                teamId,
                milestoneId,
                title,
                desc,
                status,
                blocker,
                depUrl,
                assigneeId,
                dueDate,
                attachments,
                completedAt,
                req.user!.id
              );
              stats.tasksAdded++;
            }
          }
        }

        // 3. Upsert Research & Literature Resources
        if (Array.isArray(payload.research_resources)) {
          for (const r of payload.research_resources) {
            if (!r || typeof r !== 'object' || !String(r.title || '').trim() || !String(r.url || '').trim()) {
              continue;
            }
            const rType = VALID_RESOURCE_TYPES.includes(r.resource_type)
              ? r.resource_type
              : 'Research Paper';
            const title = String(r.title).trim();
            const url = String(r.url).trim();
            const desc = typeof r.description === 'string' ? r.description.trim() : '';
            const authors = typeof r.authors === 'string' ? r.authors.trim() : '';
            const yearNum =
              r.year_published !== null && r.year_published !== undefined && r.year_published !== ''
                ? Number(r.year_published)
                : null;
            const gap = typeof r.research_gap === 'string' ? r.research_gap.trim() : '';
            const status = VALID_READING_STATUSES.includes(r.status) ? r.status : 'Unselected';
            const relevance = VALID_RELEVANCE.includes(r.relevance) ? r.relevance : 'Medium';
            const tags = JSON.stringify(
              safeJsonArray(r.tags).map((x) => String(x).trim()).filter(Boolean)
            );
            const reviewedBy =
              status === 'Reviewed'
                ? resolveTeamUser(r.reviewed_by, r.reviewed_by_email) ?? req.user!.id
                : null;

            const origId = Number(r.id);
            const existing =
              Number.isInteger(origId) && origId > 0
                ? await tx.get(
                    'SELECT id FROM research_resources WHERE id = ? AND team_id = ?',
                    origId,
                    teamId
                  )
                : undefined;

            if (existing) {
              await tx.run(
                `UPDATE research_resources
                 SET resource_type = ?, title = ?, url = ?, description = ?, authors = ?, year_published = ?, research_gap = ?,
                     methodology = ?, dataset = ?, results = ?, limitations = ?, relevance = ?, tags = ?, status = ?, notes = ?, reviewed_by = ?, updated_at = datetime('now')
                 WHERE id = ? AND team_id = ?`,
                rType,
                title,
                url,
                desc,
                authors,
                yearNum,
                gap,
                typeof r.methodology === 'string' ? r.methodology.trim() : '',
                typeof r.dataset === 'string' ? r.dataset.trim() : '',
                typeof r.results === 'string' ? r.results.trim() : '',
                typeof r.limitations === 'string' ? r.limitations.trim() : '',
                relevance,
                tags,
                status,
                typeof r.notes === 'string' ? r.notes.trim() : '',
                reviewedBy,
                origId,
                teamId
              );
              stats.resourcesUpdated++;
            } else {
              const addedBy = resolveTeamUser(r.added_by, r.added_by_email) ?? req.user!.id;
              await tx.run(
                `INSERT INTO research_resources
                 (team_id, resource_type, title, url, description, authors, year_published, research_gap, methodology, dataset, results, limitations, relevance, tags, status, notes, added_by, reviewed_by, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))`,
                teamId,
                rType,
                title,
                url,
                desc,
                authors,
                yearNum,
                gap,
                typeof r.methodology === 'string' ? r.methodology.trim() : '',
                typeof r.dataset === 'string' ? r.dataset.trim() : '',
                typeof r.results === 'string' ? r.results.trim() : '',
                typeof r.limitations === 'string' ? r.limitations.trim() : '',
                relevance,
                tags,
                status,
                typeof r.notes === 'string' ? r.notes.trim() : '',
                addedBy,
                reviewedBy
              );
              stats.resourcesAdded++;
            }
          }
        }

        // 4. Upsert Weekly Check-ins
        if (Array.isArray(payload.weekly_checkins)) {
          for (const c of payload.weekly_checkins) {
            if (!c || typeof c !== 'object' || !String(c.completed_text || '').trim()) continue;
            const authorId = resolveTeamUser(c.user_id, c.author_email) ?? req.user!.id;
            const weekLabel = String(c.week_label || 'Imported Check-in').trim();
            const completedText = String(c.completed_text).trim();
            const nextUpText = String(c.next_up_text || '').trim();
            const blockersText = String(c.blockers_text || '').trim();

            const origId = Number(c.id);
            const existing =
              Number.isInteger(origId) && origId > 0
                ? await tx.get(
                    'SELECT id FROM weekly_checkins WHERE id = ? AND team_id = ?',
                    origId,
                    teamId
                  )
                : undefined;

            if (existing) {
              await tx.run(
                `UPDATE weekly_checkins SET week_label = ?, completed_text = ?, next_up_text = ?, blockers_text = ? WHERE id = ? AND team_id = ?`,
                weekLabel,
                completedText,
                nextUpText,
                blockersText,
                origId,
                teamId
              );
              stats.checkinsUpdated++;
            } else {
              await tx.run(
                `INSERT INTO weekly_checkins (team_id, user_id, week_label, completed_text, next_up_text, blockers_text) VALUES (?, ?, ?, ?, ?, ?)`,
                teamId,
                authorId,
                weekLabel,
                completedText,
                nextUpText,
                blockersText
              );
              stats.checkinsAdded++;
            }
          }
        }

        // 5. Upsert Meeting Minutes
        if (Array.isArray(payload.meeting_minutes)) {
          for (const mom of payload.meeting_minutes) {
            if (!mom || typeof mom !== 'object' || !String(mom.summary || '').trim()) continue;
            const meetingDate = String(mom.meeting_date || new Date().toISOString().slice(0, 10));
            const attendees = typeof mom.attendees === 'string' ? mom.attendees.trim() : '';
            const summary = String(mom.summary).trim();
            const sugJson = JSON.stringify(
              safeJsonArray(mom.suggestions ?? mom.suggestions_json)
            );
            const creatorId = resolveTeamUser(mom.created_by, mom.creator_email) ?? req.user!.id;

            const origId = Number(mom.id);
            const existing =
              Number.isInteger(origId) && origId > 0
                ? await tx.get(
                    'SELECT id FROM meeting_minutes WHERE id = ? AND team_id = ?',
                    origId,
                    teamId
                  )
                : undefined;

            if (existing) {
              await tx.run(
                `UPDATE meeting_minutes SET meeting_date = ?, attendees = ?, summary = ?, suggestions_json = ? WHERE id = ? AND team_id = ?`,
                meetingDate,
                attendees,
                summary,
                sugJson,
                origId,
                teamId
              );
              stats.minutesUpdated++;
            } else {
              await tx.run(
                `INSERT INTO meeting_minutes (team_id, meeting_date, attendees, summary, suggestions_json, created_by) VALUES (?, ?, ?, ?, ?, ?)`,
                teamId,
                meetingDate,
                attendees,
                summary,
                sugJson,
                creatorId
              );
              stats.minutesAdded++;
            }
          }
        }

        await logActivity(
          tx,
          teamId,
          req.user!.id,
          'workspace_imported',
          `${req.user!.name} synced workspace data from exported document (${stats.milestonesUpdated + stats.milestonesAdded} milestones, ${stats.tasksUpdated + stats.tasksAdded} tasks, ${stats.resourcesUpdated + stats.resourcesAdded} resources)`,
          'team',
          teamId
        );

        return stats;
      });

      res.json({ ok: true, summary });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to import workspace data.';
      res.status(400).json({ error: msg });
    }
  });

  return router;
}
