import { Router } from 'express';
import type { AppDatabase } from '../db.js';
import crypto from 'node:crypto';
import { logActivity, withImmediateTransaction } from '../db.js';
import { requireAuth, requireGuideWrite, requireTeamAccess } from '../middleware.js';
import { getSeatCounts } from './teams.js';

interface SuggestionItem {
  id: string;
  text: string;
  assignee_id?: number | null;
  due_date?: string | null;
  milestone_id?: number | null;
  converted_task_id?: number | null;
}

export function createMentorRouter(db: AppDatabase): Router {
  const router = Router();

  // Multi-Team Overview & Cross-Team Health across all teams supervised as Project Guide
  router.get('/mentor/overview', requireAuth(db), async (req, res) => {
    const userId = req.user!.id;
    const teams = await db.all<{
      id: number;
      name: string;
      description: string;
      deadline: string;
      max_members: number;
      max_guides: number;
      created_at: string;
      is_room_admin: number;
    }>(
      `SELECT t.*, tm.is_room_admin
       FROM teams t
       JOIN team_memberships tm ON tm.team_id = t.id
       WHERE tm.user_id = ? AND tm.role = 'guide'
       ORDER BY t.deadline ASC, t.id DESC`,
      userId
    );

    const today = new Date().toISOString().slice(0, 10);

    const summary = await Promise.all(
      teams.map(async (team) => {
        const counts = await getSeatCounts(db, team.id);
        const tasks = await db.all<{ status: string; due_date: string | null }>(
          `SELECT status, due_date FROM tasks WHERE team_id = ?`,
          team.id
        );

        const milestones = await db.all<{ status: string; approval_status: string }>(
          `SELECT status, approval_status FROM milestones WHERE team_id = ?`,
          team.id
        );

        const researchStats = await db.get<{ total: number; reviewed: number | null }>(
          `SELECT COUNT(*) AS total,
                  SUM(CASE WHEN status = 'Reviewed' THEN 1 ELSE 0 END) AS reviewed
           FROM research_resources WHERE team_id = ?`,
          team.id
        );

        const lastAct = await db.get<{ created_at: string }>(
          `SELECT created_at FROM activity_logs WHERE team_id = ? ORDER BY id DESC LIMIT 1`,
          team.id
        );

        const totalTasks = tasks.length;
        const completedTasks = tasks.filter((t) => t.status === 'Completed').length;
        const blockedTasks = tasks.filter((t) => t.status === 'Blocked').length;
        const overdueTasks = tasks.filter(
          (t) => t.status !== 'Completed' && t.due_date && t.due_date < today
        ).length;

        const totalMilestones = milestones.length;
        const completedMilestones = milestones.filter((m) => m.status === 'Completed').length;
        const approvedMilestones = milestones.filter(
          (m) => m.approval_status === 'Approved'
        ).length;

        const progressPct =
          totalTasks > 0
            ? Math.round((completedTasks / totalTasks) * 100)
            : totalMilestones > 0
            ? Math.round((completedMilestones / totalMilestones) * 100)
            : 0;

        const milestoneCompletionPct =
          totalMilestones > 0 ? Math.round((completedMilestones / totalMilestones) * 100) : 0;

        return {
          ...team,
          member_count: counts.members,
          guide_count: counts.guides,
          total_tasks: totalTasks,
          completed_tasks: completedTasks,
          blocked_tasks: blockedTasks,
          overdue_tasks: overdueTasks,
          total_milestones: totalMilestones,
          completed_milestones: completedMilestones,
          approved_milestones: approvedMilestones,
          milestone_completion_pct: milestoneCompletionPct,
          progress_pct: progressPct,
          research_count: Number(researchStats?.total ?? 0),
          reviewed_research_count: Number(researchStats?.reviewed ?? 0),
          last_activity_at: lastAct?.created_at ?? team.created_at,
        };
      })
    );

    res.json({ teams: summary });
  });

  // Per-team analytics for Gantt, Donut, Member Contribution + Heatmap, Burndown
  router.get('/teams/:teamId/analytics', requireAuth(db), requireTeamAccess(db), async (req, res) => {
    const teamId = req.membership!.team_id;
    const team = (await db.get<{
      id: number;
      name: string;
      deadline: string;
      created_at: string;
    }>('SELECT * FROM teams WHERE id = ?', teamId))!;

    const today = new Date().toISOString().slice(0, 10);

    const milestones = await db.all<{
      id: number;
      title: string;
      status: string;
      planned_start: string;
      planned_end: string;
      actual_end: string | null;
      approval_status: string;
    }>(`SELECT * FROM milestones WHERE team_id = ? ORDER BY planned_start ASC, id ASC`, teamId);

    const tasks = await db.all<{
      id: number;
      milestone_id: number | null;
      title: string;
      status: string;
      assignee_id: number | null;
      due_date: string | null;
      completed_at: string | null;
      created_at: string;
    }>(
      `SELECT id, milestone_id, title, status, assignee_id, due_date, completed_at, created_at
       FROM tasks WHERE team_id = ?`,
      teamId
    );

    // 1. Gantt data
    const gantt = milestones.map((m) => {
      const mTasks = tasks.filter((t) => t.milestone_id === m.id);
      const doneCount = mTasks.filter((t) => t.status === 'Completed').length;
      const pct =
        m.status === 'Completed'
          ? 100
          : mTasks.length > 0
          ? Math.round((doneCount / mTasks.length) * 100)
          : m.status === 'In Review'
          ? 80
          : m.status === 'In Progress'
          ? 45
          : 0;
      return {
        id: m.id,
        title: m.title,
        status: m.status,
        approval_status: m.approval_status,
        planned_start: m.planned_start,
        planned_end: m.planned_end,
        actual_end: m.actual_end,
        task_total: mTasks.length,
        task_completed: doneCount,
        progress_pct: pct,
      };
    });

    // 2. Task Breakdown Donut
    let completed = 0;
    let blocked = 0;
    let overdue = 0;
    let inProgress = 0;
    let pending = 0;

    for (const t of tasks) {
      if (t.status === 'Completed') {
        completed++;
      } else if (t.status === 'Blocked') {
        blocked++;
      } else if (t.due_date && t.due_date < today) {
        overdue++;
      } else if (t.status === 'In Progress' || t.status === 'In Review') {
        inProgress++;
      } else {
        pending++;
      }
    }

    const donut = [
      { key: 'Completed', label: 'Completed', count: completed, color: '#5E8B7E' },
      { key: 'In Progress', label: 'In Progress', count: inProgress, color: '#4A7BA7' },
      { key: 'Pending', label: 'Pending', count: pending, color: '#94B4D1' },
      { key: 'Overdue', label: 'Overdue', count: overdue, color: '#B98B48' },
      { key: 'Blocked', label: 'Blocked', count: blocked, color: '#B56357' },
    ];

    // 3. Member Contribution Bar Chart
    const members = await db.all<{ id: number; name: string }>(
      `SELECT u.id, u.name
       FROM team_memberships tm
       JOIN users u ON u.id = tm.user_id
       WHERE tm.team_id = ? AND tm.role = 'member'
       ORDER BY u.name ASC`,
      teamId
    );

    const researchRows = await db.all<{
      added_by: number | null;
      reviewed_by: number | null;
      status: string;
      created_at: string;
      updated_at: string;
    }>(
      `SELECT added_by, reviewed_by, status, created_at, updated_at
       FROM research_resources WHERE team_id = ?`,
      teamId
    );

    const checkinRows = await db.all<{ user_id: number; created_at: string }>(
      `SELECT user_id, created_at FROM weekly_checkins WHERE team_id = ?`,
      teamId
    );

    const memberContributions = members.map((m) => ({
      user_id: m.id,
      name: m.name,
      tasks_completed: tasks.filter((t) => t.assignee_id === m.id && t.status === 'Completed').length,
      tasks_assigned: tasks.filter((t) => t.assignee_id === m.id).length,
      papers_reviewed: researchRows.filter(
        (r) => r.reviewed_by === m.id && r.status === 'Reviewed'
      ).length,
      papers_added: researchRows.filter((r) => r.added_by === m.id).length,
      checkins_logged: checkinRows.filter((c) => c.user_id === m.id).length,
    }));

    // Activity Heatmap (past 84 days = 12 weeks)
    const activityRows = await db.all<{ day: string; cnt: number }>(
      `SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS cnt
       FROM activity_logs
       WHERE team_id = ? AND created_at >= date('now', '-83 days')
       GROUP BY day`,
      teamId
    );

    const dayMap = new Map<string, number>();
    for (const r of activityRows) {
      dayMap.set(r.day, Number(r.cnt));
    }
    for (const t of tasks) {
      if (t.completed_at) {
        const d = t.completed_at.slice(0, 10);
        dayMap.set(d, (dayMap.get(d) ?? 0) + 1);
      }
    }

    const heatmap: Array<{ date: string; count: number }> = [];
    const nowDate = new Date();
    for (let i = 83; i >= 0; i--) {
      const d = new Date(nowDate);
      d.setUTCDate(d.getUTCDate() - i);
      const iso = d.toISOString().slice(0, 10);
      heatmap.push({ date: iso, count: dayMap.get(iso) ?? 0 });
    }

    // 4. Burndown Chart
    const startCandidates = [
      team.created_at.slice(0, 10),
      ...milestones.map((m) => m.planned_start.slice(0, 10)),
      ...tasks.map((t) => t.created_at.slice(0, 10)),
    ].filter(Boolean);
    startCandidates.sort();
    const projectStart = startCandidates[0] || today;
    const deadlineDate = team.deadline.slice(0, 10) || today;

    const startMs = new Date(projectStart + 'T00:00:00Z').getTime();
    const endMs = Math.max(
      new Date(deadlineDate + 'T00:00:00Z').getTime(),
      startMs + 7 * 86400000
    );
    const totalPoints = 10;
    const totalScope = tasks.length;

    const burndown: Array<{
      date: string;
      ideal: number;
      actual: number | null;
    }> = [];

    for (let i = 0; i <= totalPoints; i++) {
      const pointMs = startMs + ((endMs - startMs) * i) / totalPoints;
      const pointDate = new Date(pointMs).toISOString().slice(0, 10);
      const ideal = Math.round((totalScope * (1 - i / totalPoints)) * 10) / 10;

      let actual: number | null = null;
      if (pointDate <= today || i === 0) {
        const completedByThen = tasks.filter(
          (t) =>
            t.status === 'Completed' &&
            t.completed_at &&
            t.completed_at.slice(0, 10) <= pointDate
        ).length;
        actual = Math.max(0, totalScope - completedByThen);
      }

      burndown.push({ date: pointDate, ideal, actual });
    }

    res.json({
      team: { id: team.id, name: team.name, deadline: team.deadline },
      gantt,
      donut: { total: tasks.length, segments: donut },
      memberContributions,
      heatmap,
      burndown: {
        start_date: projectStart,
        deadline: deadlineDate,
        total_tasks: totalScope,
        points: burndown,
      },
    });
  });

  // Meeting Minutes (MoM) Tracker
  router.get('/teams/:teamId/minutes', requireAuth(db), requireTeamAccess(db), async (req, res) => {
    const teamId = req.membership!.team_id;
    const rows = await db.all<Record<string, unknown>>(
      `SELECT mm.*, u.name AS creator_name
       FROM meeting_minutes mm
       LEFT JOIN users u ON u.id = mm.created_by
       WHERE mm.team_id = ?
       ORDER BY mm.meeting_date DESC, mm.id DESC`,
      teamId
    );

    const minutes = rows.map((r) => ({
      ...r,
      suggestions: JSON.parse(String(r.suggestions_json || '[]')),
    }));

    res.json({ minutes });
  });

  router.post(
    '/teams/:teamId/minutes',
    requireAuth(db),
    requireTeamAccess(db),
    requireGuideWrite,
    async (req, res) => {
      const teamId = req.membership!.team_id;
      const { meeting_date, attendees, summary, suggestions } = req.body ?? {};

      const trimmedSummary = typeof summary === 'string' ? summary.trim() : '';
      const dateStr = typeof meeting_date === 'string' && meeting_date.trim() ? meeting_date.trim() : '';

      if (!dateStr || !trimmedSummary) {
        res.status(400).json({ error: 'Meeting date and discussion summary are required.' });
        return;
      }

      const normalizedSuggestions: SuggestionItem[] = Array.isArray(suggestions)
        ? suggestions
            .filter((s) => s && typeof s.text === 'string' && s.text.trim())
            .map((s) => ({
              id: typeof s.id === 'string' && s.id ? s.id : crypto.randomUUID(),
              text: s.text.trim(),
              assignee_id: s.assignee_id ? Number(s.assignee_id) : null,
              due_date: typeof s.due_date === 'string' && s.due_date ? s.due_date : null,
              milestone_id: s.milestone_id ? Number(s.milestone_id) : null,
              converted_task_id: null,
            }))
        : [];

      const info = await db.run(
        `INSERT INTO meeting_minutes (team_id, meeting_date, attendees, summary, suggestions_json, created_by)
         VALUES (?, ?, ?, ?, ?, ?)`,
        teamId,
        dateStr,
        typeof attendees === 'string' ? attendees.trim() : '',
        trimmedSummary,
        JSON.stringify(normalizedSuggestions),
        req.user!.id
      );

      const minuteId = info.lastInsertRowid;
      await logActivity(
        db,
        teamId,
        req.user!.id,
        'mom_logged',
        `${req.user!.name} recorded Meeting Minutes for ${dateStr}`,
        'meeting_minutes',
        minuteId
      );

      const created = (await db.get<Record<string, unknown>>(
        `SELECT mm.*, u.name AS creator_name FROM meeting_minutes mm LEFT JOIN users u ON u.id = mm.created_by WHERE mm.id = ?`,
        minuteId
      ))!;

      res.status(201).json({
        minute: { ...created, suggestions: JSON.parse(String(created.suggestions_json || '[]')) },
      });
    }
  );

  // Convert a mentor suggestion inside MoM directly into an assigned task on the team's board
  router.post(
    '/teams/:teamId/minutes/:minuteId/suggestions/:suggestionId/convert',
    requireAuth(db),
    requireTeamAccess(db),
    requireGuideWrite,
    async (req, res) => {
      const teamId = req.membership!.team_id;
      const minuteId = Number(req.params.minuteId);
      const suggestionId = String(req.params.suggestionId);
      const { assignee_id, due_date, milestone_id } = req.body ?? {};

      try {
        const result = await withImmediateTransaction(db, async (tx) => {
          const minute = await tx.get<Record<string, unknown>>(
            'SELECT * FROM meeting_minutes WHERE id = ? AND team_id = ?',
            minuteId,
            teamId
          );

          if (!minute) {
            throw Object.assign(new Error('Meeting Minutes record not found.'), { status: 404 });
          }

          const suggestions = JSON.parse(String(minute.suggestions_json || '[]')) as SuggestionItem[];
          const idx = suggestions.findIndex((s) => s.id === suggestionId);
          if (idx === -1) {
            throw Object.assign(new Error('Suggestion not found.'), { status: 404 });
          }
          if (suggestions[idx].converted_task_id) {
            throw Object.assign(new Error('Suggestion has already been converted to a task.'), {
              status: 409,
            });
          }

          const targetAssignee =
            assignee_id !== undefined && assignee_id !== null && assignee_id !== ''
              ? Number(assignee_id)
              : suggestions[idx].assignee_id ?? null;

          const targetMilestone =
            milestone_id !== undefined && milestone_id !== null && milestone_id !== ''
              ? Number(milestone_id)
              : suggestions[idx].milestone_id ?? null;

          const targetDue =
            typeof due_date === 'string' && due_date
              ? due_date
              : suggestions[idx].due_date ?? null;

          const taskInfo = await tx.run(
            `INSERT INTO tasks
             (team_id, milestone_id, title, description, status, assignee_id, due_date, created_by)
             VALUES (?, ?, ?, ?, 'Pending', ?, ?, ?)`,
            teamId,
            targetMilestone,
            suggestions[idx].text,
            `Converted from Mentor Meeting Minutes (${minute.meeting_date})`,
            targetAssignee,
            targetDue,
            req.user!.id
          );

          const taskId = taskInfo.lastInsertRowid;
          suggestions[idx] = {
            ...suggestions[idx],
            assignee_id: targetAssignee,
            due_date: targetDue,
            milestone_id: targetMilestone,
            converted_task_id: taskId,
          };

          await tx.run(
            'UPDATE meeting_minutes SET suggestions_json = ? WHERE id = ?',
            JSON.stringify(suggestions),
            minuteId
          );

          await logActivity(
            tx,
            teamId,
            req.user!.id,
            'mom_converted_to_task',
            `${req.user!.name} converted mentor suggestion "${suggestions[idx].text}" into a task`,
            'task',
            taskId
          );

          const task = (await tx.get<Record<string, unknown>>(
            `SELECT t.*, u.name AS assignee_name FROM tasks t LEFT JOIN users u ON u.id = t.assignee_id WHERE t.id = ?`,
            taskId
          ))!;

          const updatedMinute = (await tx.get<Record<string, unknown>>(
            `SELECT mm.*, u.name AS creator_name FROM meeting_minutes mm LEFT JOIN users u ON u.id = mm.created_by WHERE mm.id = ?`,
            minuteId
          ))!;

          return {
            task: { ...task, attachment_links: JSON.parse(String(task.attachment_links || '[]')) },
            minute: {
              ...updatedMinute,
              suggestions: JSON.parse(String(updatedMinute.suggestions_json || '[]')),
            },
          };
        });

        res.status(201).json(result);
      } catch (err: unknown) {
        const status = (err as { status?: number })?.status ?? 400;
        const message = err instanceof Error ? err.message : 'Unable to convert suggestion.';
        res.status(status).json({ error: message });
      }
    }
  );

  // Mentor Reviews & Milestone Approval Loop
  router.get('/teams/:teamId/reviews', requireAuth(db), requireTeamAccess(db), async (req, res) => {
    const teamId = req.membership!.team_id;
    const reviews = await db.all(
      `SELECT mr.*, u.name AS author_name
       FROM mentor_reviews mr
       LEFT JOIN users u ON u.id = mr.created_by
       WHERE mr.team_id = ?
       ORDER BY mr.created_at DESC, mr.id DESC`,
      teamId
    );
    res.json({ reviews });
  });

  router.post(
    '/teams/:teamId/reviews',
    requireAuth(db),
    requireTeamAccess(db),
    requireGuideWrite,
    async (req, res) => {
      const teamId = req.membership!.team_id;
      const { target_type, target_id, decision, comment } = req.body ?? {};

      if (target_type !== 'milestone' && target_type !== 'research') {
        res.status(400).json({ error: 'target_type must be milestone or research.' });
        return;
      }
      const targetIdNum = Number(target_id);
      if (!Number.isInteger(targetIdNum) || targetIdNum <= 0) {
        res.status(400).json({ error: 'Valid target_id is required.' });
        return;
      }
      const trimmedComment = typeof comment === 'string' ? comment.trim() : '';
      if (!trimmedComment) {
        res.status(400).json({ error: 'Review comment is required.' });
        return;
      }

      const validDecision = ['Comment', 'Approved', 'Needs Revision'].includes(decision)
        ? decision
        : 'Comment';

      if (target_type === 'milestone') {
        const m = await db.get<{ id: number; title: string }>(
          'SELECT id, title FROM milestones WHERE id = ? AND team_id = ?',
          targetIdNum,
          teamId
        );
        if (!m) {
          res.status(404).json({ error: 'Milestone not found in this workspace.' });
          return;
        }
        if (validDecision === 'Approved' || validDecision === 'Needs Revision') {
          await db.run(
            'UPDATE milestones SET approval_status = ? WHERE id = ?',
            validDecision,
            targetIdNum
          );
        }
        await logActivity(
          db,
          teamId,
          req.user!.id,
          'mentor_review',
          `${req.user!.name} posted mentor review (${validDecision}) on milestone "${m.title}"`,
          'milestone',
          targetIdNum
        );
      } else {
        const r = await db.get<{ id: number; title: string }>(
          'SELECT id, title FROM research_resources WHERE id = ? AND team_id = ?',
          targetIdNum,
          teamId
        );
        if (!r) {
          res.status(404).json({ error: 'Research resource not found in this workspace.' });
          return;
        }
        await logActivity(
          db,
          teamId,
          req.user!.id,
          'mentor_review',
          `${req.user!.name} commented on research resource "${r.title}"`,
          'research',
          targetIdNum
        );
      }

      const info = await db.run(
        `INSERT INTO mentor_reviews (team_id, target_type, target_id, decision, comment, created_by)
         VALUES (?, ?, ?, ?, ?, ?)`,
        teamId,
        target_type,
        targetIdNum,
        validDecision,
        trimmedComment,
        req.user!.id
      );

      const review = await db.get(
        `SELECT mr.*, u.name AS author_name FROM mentor_reviews mr LEFT JOIN users u ON u.id = mr.created_by WHERE mr.id = ?`,
        info.lastInsertRowid
      );

      res.status(201).json({ review });
    }
  );

  // One-Click Status Report Payload
  router.get(
    '/teams/:teamId/status-report',
    requireAuth(db),
    requireTeamAccess(db),
    async (req, res) => {
      const teamId = req.membership!.team_id;
      const today = new Date().toISOString().slice(0, 10);

      const team = (await db.get<Record<string, unknown>>('SELECT * FROM teams WHERE id = ?', teamId))!;
      const roster = await db.all(
        `SELECT u.name, u.email, tm.role, tm.is_room_admin
         FROM team_memberships tm JOIN users u ON u.id = tm.user_id
         WHERE tm.team_id = ? ORDER BY tm.role, u.name`,
        teamId
      );

      const milestones = await db.all(
        `SELECT * FROM milestones WHERE team_id = ? ORDER BY planned_start ASC`,
        teamId
      );

      const tasks = await db.all<Record<string, unknown>>(
        `SELECT t.*, u.name AS assignee_name
         FROM tasks t LEFT JOIN users u ON u.id = t.assignee_id
         WHERE t.team_id = ? ORDER BY t.due_date ASC`,
        teamId
      );

      const overdueTasks = tasks.filter(
        (t) => t.status !== 'Completed' && t.due_date && String(t.due_date) < today
      );

      const recentResearch = await db.all(
        `SELECT r.*, u_add.name AS added_by_name, u_rev.name AS reviewed_by_name
         FROM research_resources r
         LEFT JOIN users u_add ON u_add.id = r.added_by
         LEFT JOIN users u_rev ON u_rev.id = r.reviewed_by
         WHERE r.team_id = ? ORDER BY r.created_at DESC LIMIT 10`,
        teamId
      );

      const recentCheckins = await db.all(
        `SELECT wc.*, u.name AS author_name
         FROM weekly_checkins wc JOIN users u ON u.id = wc.user_id
         WHERE wc.team_id = ? ORDER BY wc.created_at DESC LIMIT 8`,
        teamId
      );

      const recentMinutes = await db.all<Record<string, unknown>>(
        `SELECT mm.*, u.name AS creator_name
         FROM meeting_minutes mm LEFT JOIN users u ON u.id = mm.created_by
         WHERE mm.team_id = ? ORDER BY mm.meeting_date DESC LIMIT 5`,
        teamId
      );

      res.json({
        generated_at: new Date().toISOString(),
        team,
        roster,
        milestones,
        tasks_summary: {
          total: tasks.length,
          completed: tasks.filter((t) => t.status === 'Completed').length,
          in_progress: tasks.filter((t) => t.status === 'In Progress' || t.status === 'In Review').length,
          pending: tasks.filter((t) => t.status === 'Pending').length,
          blocked: tasks.filter((t) => t.status === 'Blocked').length,
          overdue: overdueTasks.length,
        },
        overdue_tasks: overdueTasks,
        recent_research: recentResearch,
        recent_checkins: recentCheckins,
        recent_minutes: recentMinutes.map((m) => ({
          ...m,
          suggestions: JSON.parse(String(m.suggestions_json || '[]')),
        })),
      });
    }
  );

  return router;
}
