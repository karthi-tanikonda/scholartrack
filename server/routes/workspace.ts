import { Router } from 'express';
import type { AppDatabase } from '../db.js';
import { logActivity } from '../db.js';
import { requireAuth, requireMemberWrite, requireTeamAccess } from '../middleware.js';

const VALID_STATUSES = ['Pending', 'In Progress', 'In Review', 'Completed', 'Blocked'] as const;

function sanitizeAttachments(raw: unknown): string {
  if (!Array.isArray(raw)) return '[]';
  const cleaned = raw
    .filter(
      (item): item is { label?: string; url: string } =>
        Boolean(item && typeof item === 'object' && typeof (item as { url?: unknown }).url === 'string' && (item as { url: string }).url.trim())
    )
    .map((item) => ({
      label: typeof item.label === 'string' && item.label.trim() ? item.label.trim() : item.url.trim(),
      url: item.url.trim(),
    }));
  return JSON.stringify(cleaned);
}

export function createWorkspaceRouter(db: AppDatabase): Router {
  const router = Router();

  // Milestones + tasks + reviews
  router.get(
    '/teams/:teamId/milestones',
    requireAuth(db),
    requireTeamAccess(db),
    async (req, res) => {
      const teamId = req.membership!.team_id;
      const milestones = await db.all(
        `SELECT m.*, u.name AS creator_name
         FROM milestones m
         LEFT JOIN users u ON u.id = m.created_by
         WHERE m.team_id = ?
         ORDER BY m.planned_start ASC, m.id ASC`,
        teamId
      );

      const tasks = await db.all<Record<string, unknown>>(
        `SELECT t.*, u.name AS assignee_name
         FROM tasks t
         LEFT JOIN users u ON u.id = t.assignee_id
         WHERE t.team_id = ?
         ORDER BY t.id ASC`,
        teamId
      );

      const parsedTasks = tasks.map((t) => ({
        ...t,
        attachment_links: JSON.parse(String(t.attachment_links || '[]')),
      }));

      const reviews = await db.all(
        `SELECT mr.*, u.name AS author_name
         FROM mentor_reviews mr
         LEFT JOIN users u ON u.id = mr.created_by
         WHERE mr.team_id = ? AND mr.target_type = 'milestone'
         ORDER BY mr.created_at DESC`,
        teamId
      );

      res.json({ milestones, tasks: parsedTasks, reviews });
    }
  );

  router.post(
    '/teams/:teamId/milestones',
    requireAuth(db),
    requireTeamAccess(db),
    requireMemberWrite,
    async (req, res) => {
      const teamId = req.membership!.team_id;
      const { title, description, status, planned_start, planned_end, actual_end } = req.body ?? {};
      const trimmedTitle = typeof title === 'string' ? title.trim() : '';
      const nextStatus = VALID_STATUSES.includes(status) ? status : 'Pending';

      if (!trimmedTitle) {
        res.status(400).json({ error: 'Milestone title is required.' });
        return;
      }
      if (!planned_start || !planned_end) {
        res.status(400).json({ error: 'Planned start and planned end dates are required.' });
        return;
      }

      const resolvedActualEnd =
        actual_end || (nextStatus === 'Completed' ? new Date().toISOString().slice(0, 10) : null);

      const info = await db.run(
        `INSERT INTO milestones (team_id, title, description, status, planned_start, planned_end, actual_end, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        teamId,
        trimmedTitle,
        typeof description === 'string' ? description.trim() : '',
        nextStatus,
        String(planned_start),
        String(planned_end),
        resolvedActualEnd,
        req.user!.id
      );

      const milestoneId = info.lastInsertRowid;
      await logActivity(
        db,
        teamId,
        req.user!.id,
        'milestone_created',
        `${req.user!.name} added milestone "${trimmedTitle}"`,
        'milestone',
        milestoneId
      );

      const milestone = await db.get('SELECT * FROM milestones WHERE id = ?', milestoneId);
      res.status(201).json({ milestone });
    }
  );

  router.patch(
    '/teams/:teamId/milestones/:milestoneId',
    requireAuth(db),
    requireTeamAccess(db),
    requireMemberWrite,
    async (req, res) => {
      const teamId = req.membership!.team_id;
      const milestoneId = Number(req.params.milestoneId);
      const existing = await db.get<Record<string, unknown>>(
        'SELECT * FROM milestones WHERE id = ? AND team_id = ?',
        milestoneId,
        teamId
      );

      if (!existing) {
        res.status(404).json({ error: 'Milestone not found in this workspace.' });
        return;
      }

      const { title, description, status, planned_start, planned_end, actual_end } = req.body ?? {};
      const nextStatus = status !== undefined && VALID_STATUSES.includes(status) ? status : String(existing.status);
      const nextTitle = typeof title === 'string' && title.trim() ? title.trim() : String(existing.title);
      const nextDesc = typeof description === 'string' ? description.trim() : String(existing.description);
      const nextPlannedStart = planned_start ? String(planned_start) : String(existing.planned_start);
      const nextPlannedEnd = planned_end ? String(planned_end) : String(existing.planned_end);

      let nextActualEnd = existing.actual_end as string | null;
      if (actual_end !== undefined) {
        nextActualEnd = actual_end ? String(actual_end) : null;
      } else if (nextStatus === 'Completed' && !nextActualEnd) {
        nextActualEnd = new Date().toISOString().slice(0, 10);
      } else if (nextStatus !== 'Completed' && existing.status === 'Completed') {
        nextActualEnd = null;
      }

      await db.run(
        `UPDATE milestones
         SET title = ?, description = ?, status = ?, planned_start = ?, planned_end = ?, actual_end = ?
         WHERE id = ? AND team_id = ?`,
        nextTitle,
        nextDesc,
        nextStatus,
        nextPlannedStart,
        nextPlannedEnd,
        nextActualEnd,
        milestoneId,
        teamId
      );

      await logActivity(
        db,
        teamId,
        req.user!.id,
        'milestone_updated',
        `${req.user!.name} updated milestone "${nextTitle}" (${nextStatus})`,
        'milestone',
        milestoneId
      );

      const milestone = await db.get('SELECT * FROM milestones WHERE id = ?', milestoneId);
      res.json({ milestone });
    }
  );

  router.delete(
    '/teams/:teamId/milestones/:milestoneId',
    requireAuth(db),
    requireTeamAccess(db),
    requireMemberWrite,
    async (req, res) => {
      const teamId = req.membership!.team_id;
      const milestoneId = Number(req.params.milestoneId);
      const existing = await db.get<{ id: number; title: string }>(
        'SELECT id, title FROM milestones WHERE id = ? AND team_id = ?',
        milestoneId,
        teamId
      );

      if (!existing) {
        res.status(404).json({ error: 'Milestone not found in this workspace.' });
        return;
      }

      await db.run('DELETE FROM milestones WHERE id = ? AND team_id = ?', milestoneId, teamId);
      await logActivity(
        db,
        teamId,
        req.user!.id,
        'milestone_deleted',
        `${req.user!.name} removed milestone "${existing.title}"`,
        'milestone',
        milestoneId
      );
      res.json({ ok: true });
    }
  );

  // Tasks CRUD
  router.get('/teams/:teamId/tasks', requireAuth(db), requireTeamAccess(db), async (req, res) => {
    const teamId = req.membership!.team_id;
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : '';
    const rows =
      statusFilter && VALID_STATUSES.includes(statusFilter as (typeof VALID_STATUSES)[number])
        ? await db.all<Record<string, unknown>>(
            `SELECT t.*, u.name AS assignee_name
             FROM tasks t
             LEFT JOIN users u ON u.id = t.assignee_id
             WHERE t.team_id = ? AND t.status = ?
             ORDER BY t.id DESC`,
            teamId,
            statusFilter
          )
        : await db.all<Record<string, unknown>>(
            `SELECT t.*, u.name AS assignee_name
             FROM tasks t
             LEFT JOIN users u ON u.id = t.assignee_id
             WHERE t.team_id = ?
             ORDER BY t.id DESC`,
            teamId
          );

    const tasks = rows.map((t) => ({
      ...t,
      attachment_links: JSON.parse(String(t.attachment_links || '[]')),
    }));

    res.json({ tasks });
  });

  router.post(
    '/teams/:teamId/tasks',
    requireAuth(db),
    requireTeamAccess(db),
    requireMemberWrite,
    async (req, res) => {
      const teamId = req.membership!.team_id;
      const {
        milestone_id,
        title,
        description,
        status,
        blocker_reason,
        dependency_url,
        assignee_id,
        due_date,
        attachment_links,
      } = req.body ?? {};

      const trimmedTitle = typeof title === 'string' ? title.trim() : '';
      if (!trimmedTitle) {
        res.status(400).json({ error: 'Task title is required.' });
        return;
      }

      const nextStatus = VALID_STATUSES.includes(status) ? status : 'Pending';
      let resolvedMilestoneId: number | null = null;
      if (milestone_id !== undefined && milestone_id !== null && milestone_id !== '') {
        const mid = Number(milestone_id);
        const mRow = await db.get(
          'SELECT id FROM milestones WHERE id = ? AND team_id = ?',
          mid,
          teamId
        );
        if (!mRow) {
          res.status(400).json({ error: 'Selected milestone does not belong to this workspace.' });
          return;
        }
        resolvedMilestoneId = mid;
      }

      let resolvedAssigneeId: number | null = null;
      if (assignee_id !== undefined && assignee_id !== null && assignee_id !== '') {
        const aid = Number(assignee_id);
        const memRow = await db.get(
          'SELECT user_id FROM team_memberships WHERE team_id = ? AND user_id = ?',
          teamId,
          aid
        );
        if (!memRow) {
          res.status(400).json({ error: 'Assignee must belong to this team.' });
          return;
        }
        resolvedAssigneeId = aid;
      }

      const completedAt = nextStatus === 'Completed' ? new Date().toISOString() : null;
      const attachmentsJson = sanitizeAttachments(attachment_links);

      const info = await db.run(
        `INSERT INTO tasks
         (team_id, milestone_id, title, description, status, blocker_reason, dependency_url, assignee_id, due_date, attachment_links, completed_at, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        teamId,
        resolvedMilestoneId,
        trimmedTitle,
        typeof description === 'string' ? description.trim() : '',
        nextStatus,
        typeof blocker_reason === 'string' ? blocker_reason.trim() : '',
        typeof dependency_url === 'string' ? dependency_url.trim() : '',
        resolvedAssigneeId,
        due_date ? String(due_date) : null,
        attachmentsJson,
        completedAt,
        req.user!.id
      );

      const taskId = info.lastInsertRowid;
      await logActivity(
        db,
        teamId,
        req.user!.id,
        'task_created',
        `${req.user!.name} created task "${trimmedTitle}" (${nextStatus})`,
        'task',
        taskId
      );

      const created = (await db.get<Record<string, unknown>>(
        `SELECT t.*, u.name AS assignee_name FROM tasks t LEFT JOIN users u ON u.id = t.assignee_id WHERE t.id = ?`,
        taskId
      ))!;

      res.status(201).json({
        task: { ...created, attachment_links: JSON.parse(String(created.attachment_links || '[]')) },
      });
    }
  );

  router.patch(
    '/teams/:teamId/tasks/:taskId',
    requireAuth(db),
    requireTeamAccess(db),
    requireMemberWrite,
    async (req, res) => {
      const teamId = req.membership!.team_id;
      const taskId = Number(req.params.taskId);
      const existing = await db.get<Record<string, unknown>>(
        'SELECT * FROM tasks WHERE id = ? AND team_id = ?',
        taskId,
        teamId
      );

      if (!existing) {
        res.status(404).json({ error: 'Task not found in this workspace.' });
        return;
      }

      const {
        milestone_id,
        title,
        description,
        status,
        blocker_reason,
        dependency_url,
        assignee_id,
        due_date,
        attachment_links,
      } = req.body ?? {};

      const nextTitle =
        typeof title === 'string' && title.trim() ? title.trim() : String(existing.title);
      const nextDesc =
        typeof description === 'string' ? description.trim() : String(existing.description);
      const nextStatus =
        status !== undefined && VALID_STATUSES.includes(status) ? status : String(existing.status);
      const nextBlocker =
        typeof blocker_reason === 'string'
          ? blocker_reason.trim()
          : String(existing.blocker_reason || '');
      const nextDep =
        typeof dependency_url === 'string'
          ? dependency_url.trim()
          : String(existing.dependency_url || '');

      let nextMilestoneId = existing.milestone_id as number | null;
      if (milestone_id !== undefined) {
        if (milestone_id === null || milestone_id === '') {
          nextMilestoneId = null;
        } else {
          const mid = Number(milestone_id);
          const mRow = await db.get(
            'SELECT id FROM milestones WHERE id = ? AND team_id = ?',
            mid,
            teamId
          );
          if (!mRow) {
            res.status(400).json({ error: 'Selected milestone does not belong to this workspace.' });
            return;
          }
          nextMilestoneId = mid;
        }
      }

      let nextAssigneeId = existing.assignee_id as number | null;
      if (assignee_id !== undefined) {
        if (assignee_id === null || assignee_id === '') {
          nextAssigneeId = null;
        } else {
          const aid = Number(assignee_id);
          const memRow = await db.get(
            'SELECT user_id FROM team_memberships WHERE team_id = ? AND user_id = ?',
            teamId,
            aid
          );
          if (!memRow) {
            res.status(400).json({ error: 'Assignee must belong to this team.' });
            return;
          }
          nextAssigneeId = aid;
        }
      }

      const nextDueDate =
        due_date !== undefined ? (due_date ? String(due_date) : null) : (existing.due_date as string | null);

      const nextAttachments =
        attachment_links !== undefined
          ? sanitizeAttachments(attachment_links)
          : String(existing.attachment_links || '[]');

      let nextCompletedAt = existing.completed_at as string | null;
      if (nextStatus === 'Completed' && existing.status !== 'Completed') {
        nextCompletedAt = new Date().toISOString();
      } else if (nextStatus !== 'Completed') {
        nextCompletedAt = null;
      }

      await db.run(
        `UPDATE tasks
         SET milestone_id = ?, title = ?, description = ?, status = ?, blocker_reason = ?, dependency_url = ?, assignee_id = ?, due_date = ?, attachment_links = ?, completed_at = ?
         WHERE id = ? AND team_id = ?`,
        nextMilestoneId,
        nextTitle,
        nextDesc,
        nextStatus,
        nextBlocker,
        nextDep,
        nextAssigneeId,
        nextDueDate,
        nextAttachments,
        nextCompletedAt,
        taskId,
        teamId
      );

      const actionLabel =
        nextStatus === 'Completed' && existing.status !== 'Completed'
          ? `${req.user!.name} completed task "${nextTitle}"`
          : `${req.user!.name} updated task "${nextTitle}" (${nextStatus})`;
      await logActivity(
        db,
        teamId,
        req.user!.id,
        nextStatus === 'Completed' ? 'task_completed' : 'task_updated',
        actionLabel,
        'task',
        taskId
      );

      const updated = (await db.get<Record<string, unknown>>(
        `SELECT t.*, u.name AS assignee_name FROM tasks t LEFT JOIN users u ON u.id = t.assignee_id WHERE t.id = ?`,
        taskId
      ))!;

      res.json({
        task: { ...updated, attachment_links: JSON.parse(String(updated.attachment_links || '[]')) },
      });
    }
  );

  router.delete(
    '/teams/:teamId/tasks/:taskId',
    requireAuth(db),
    requireTeamAccess(db),
    requireMemberWrite,
    async (req, res) => {
      const teamId = req.membership!.team_id;
      const taskId = Number(req.params.taskId);
      const existing = await db.get<{ id: number; title: string }>(
        'SELECT id, title FROM tasks WHERE id = ? AND team_id = ?',
        taskId,
        teamId
      );

      if (!existing) {
        res.status(404).json({ error: 'Task not found in this workspace.' });
        return;
      }

      await db.run('DELETE FROM tasks WHERE id = ? AND team_id = ?', taskId, teamId);
      await logActivity(
        db,
        teamId,
        req.user!.id,
        'task_deleted',
        `${req.user!.name} deleted task "${existing.title}"`,
        'task',
        taskId
      );
      res.json({ ok: true });
    }
  );

  // Weekly Check-ins
  router.get(
    '/teams/:teamId/checkins',
    requireAuth(db),
    requireTeamAccess(db),
    async (req, res) => {
      const teamId = req.membership!.team_id;
      const checkins = await db.all(
        `SELECT wc.*, u.name AS author_name
         FROM weekly_checkins wc
         JOIN users u ON u.id = wc.user_id
         WHERE wc.team_id = ?
         ORDER BY wc.created_at DESC, wc.id DESC`,
        teamId
      );
      res.json({ checkins });
    }
  );

  router.post(
    '/teams/:teamId/checkins',
    requireAuth(db),
    requireTeamAccess(db),
    requireMemberWrite,
    async (req, res) => {
      const teamId = req.membership!.team_id;
      const { week_label, completed_text, next_up_text, blockers_text } = req.body ?? {};
      const weekLabel =
        typeof week_label === 'string' && week_label.trim()
          ? week_label.trim()
          : `Week of ${new Date().toISOString().slice(0, 10)}`;
      const completedText = typeof completed_text === 'string' ? completed_text.trim() : '';
      const nextUpText = typeof next_up_text === 'string' ? next_up_text.trim() : '';
      const blockersText = typeof blockers_text === 'string' ? blockers_text.trim() : '';

      if (!completedText || !nextUpText) {
        res.status(400).json({ error: 'Completed and Next Up fields are required.' });
        return;
      }

      const info = await db.run(
        `INSERT INTO weekly_checkins (team_id, user_id, week_label, completed_text, next_up_text, blockers_text)
         VALUES (?, ?, ?, ?, ?, ?)`,
        teamId,
        req.user!.id,
        weekLabel,
        completedText,
        nextUpText,
        blockersText
      );

      const checkinId = info.lastInsertRowid;
      await logActivity(
        db,
        teamId,
        req.user!.id,
        'checkin_logged',
        `${req.user!.name} logged weekly check-in (${weekLabel})`,
        'weekly_checkin',
        checkinId
      );

      const checkin = await db.get(
        `SELECT wc.*, u.name AS author_name FROM weekly_checkins wc JOIN users u ON u.id = wc.user_id WHERE wc.id = ?`,
        checkinId
      );
      res.status(201).json({ checkin });
    }
  );

  // Activity Feed
  router.get(
    '/teams/:teamId/activity',
    requireAuth(db),
    requireTeamAccess(db),
    async (req, res) => {
      const teamId = req.membership!.team_id;
      const logs = await db.all(
        `SELECT al.*, u.name AS actor_name
         FROM activity_logs al
         LEFT JOIN users u ON u.id = al.user_id
         WHERE al.team_id = ?
         ORDER BY al.created_at DESC, al.id DESC
         LIMIT 100`,
        teamId
      );
      res.json({ activity: logs });
    }
  );

  return router;
}
