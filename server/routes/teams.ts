import { Router } from 'express';
import type { AppDatabase, QueryRunner } from '../db.js';
import {
  buildResetBaseUrl,
  createPasswordResetToken,
  generateInviteToken,
  verifySessionToken,
} from '../auth.js';
import { logActivity, withImmediateTransaction } from '../db.js';
import { extractToken, requireAuth, requireRoomAdmin, requireTeamAccess } from '../middleware.js';

interface TeamRow {
  id: number;
  name: string;
  description: string;
  deadline: string;
  max_members: number;
  max_guides: number;
  created_by: number;
  created_at: string;
}

interface InviteRow {
  id: number;
  team_id: number;
  role_type: 'member' | 'guide';
  token: string;
  is_active: number;
  expires_at: string | null;
  created_at: string;
  team_name: string;
  team_description: string;
  deadline: string;
  max_members: number;
  max_guides: number;
}

export async function getSeatCounts(
  runner: QueryRunner,
  teamId: number
): Promise<{ members: number; guides: number }> {
  const rows = await runner.all<{ role: string; cnt: number }>(
    `SELECT role, COUNT(*) as cnt FROM team_memberships WHERE team_id = ? GROUP BY role`,
    teamId
  );

  let members = 0;
  let guides = 0;
  for (const r of rows) {
    if (r.role === 'member') members = Number(r.cnt);
    if (r.role === 'guide') guides = Number(r.cnt);
  }
  return { members, guides };
}

export function createTeamsRouter(db: AppDatabase): Router {
  const router = Router();

  // List teams current user belongs to
  router.get('/teams', requireAuth(db), async (req, res) => {
    const userId = req.user!.id;
    const rows = await db.all<
      TeamRow & { my_role: string; my_is_room_admin: number; my_joined_at: string }
    >(
      `SELECT t.*, tm.role AS my_role, tm.is_room_admin AS my_is_room_admin, tm.joined_at AS my_joined_at
       FROM teams t
       JOIN team_memberships tm ON tm.team_id = t.id
       WHERE tm.user_id = ?
       ORDER BY t.created_at DESC`,
      userId
    );

    const enriched = await Promise.all(
      rows.map(async (row) => {
        const counts = await getSeatCounts(db, row.id);
        const taskStats = await db.get<{
          total_tasks: number;
          completed_tasks: number | null;
          overdue_tasks: number | null;
        }>(
          `SELECT
             COUNT(*) AS total_tasks,
             SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END) AS completed_tasks,
             SUM(CASE WHEN status != 'Completed' AND due_date IS NOT NULL AND due_date < date('now') THEN 1 ELSE 0 END) AS overdue_tasks
           FROM tasks WHERE team_id = ?`,
          row.id
        );

        const totalTasks = Number(taskStats?.total_tasks ?? 0);
        const completedTasks = Number(taskStats?.completed_tasks ?? 0);
        const overdueTasks = Number(taskStats?.overdue_tasks ?? 0);

        const lastActivity = await db.get<{ created_at: string }>(
          `SELECT created_at FROM activity_logs WHERE team_id = ? ORDER BY id DESC LIMIT 1`,
          row.id
        );

        return {
          ...row,
          member_count: counts.members,
          guide_count: counts.guides,
          total_tasks: totalTasks,
          completed_tasks: completedTasks,
          overdue_tasks: overdueTasks,
          progress_pct: totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0,
          last_activity_at: lastActivity?.created_at ?? row.created_at,
        };
      })
    );

    res.json({ teams: enriched });
  });

  // Create a new Project Room with Admin self-role selection & dual invite links
  router.post('/teams', requireAuth(db), async (req, res) => {
    const user = req.user!;
    const { name, description, deadline, max_members, max_guides, admin_role } = req.body ?? {};

    const trimmedName = typeof name === 'string' ? name.trim() : '';
    const trimmedDesc = typeof description === 'string' ? description.trim() : '';
    const trimmedDeadline = typeof deadline === 'string' ? deadline.trim() : '';
    const maxMembers = Number(max_members);
    const maxGuides = Number(max_guides);
    const adminRole = admin_role as 'member' | 'guide' | 'admin_only';

    if (!trimmedName || trimmedName.length < 2) {
      res.status(400).json({ error: 'Project / Team Name must be at least 2 characters.' });
      return;
    }
    if (!trimmedDeadline) {
      res.status(400).json({ error: 'Target Submission Deadline is required.' });
      return;
    }
    if (!Number.isInteger(maxMembers) || maxMembers < 0 || maxMembers > 100) {
      res.status(400).json({ error: 'Number of Team Members must be an integer between 0 and 100.' });
      return;
    }
    if (!Number.isInteger(maxGuides) || maxGuides < 0 || maxGuides > 50) {
      res.status(400).json({ error: 'Number of Project Guides must be an integer between 0 and 50.' });
      return;
    }
    if (!['member', 'guide', 'admin_only'].includes(adminRole)) {
      res.status(400).json({ error: 'Invalid admin self-role selection.' });
      return;
    }
    if (adminRole === 'member' && maxMembers < 1) {
      res.status(400).json({
        error: 'max_members must be at least 1 when joining as a Team Member.',
      });
      return;
    }
    if (adminRole === 'guide' && maxGuides < 1) {
      res.status(400).json({
        error: 'max_guides must be at least 1 when joining as a Project Guide.',
      });
      return;
    }

    const result = await withImmediateTransaction(db, async (tx) => {
      const teamInfo = await tx.run(
        `INSERT INTO teams (name, description, deadline, max_members, max_guides, created_by)
         VALUES (?, ?, ?, ?, ?, ?)`,
        trimmedName,
        trimmedDesc,
        trimmedDeadline,
        maxMembers,
        maxGuides,
        user.id
      );

      const teamId = teamInfo.lastInsertRowid;

      await tx.run(
        `INSERT INTO team_memberships (team_id, user_id, role, is_room_admin)
         VALUES (?, ?, ?, 1)`,
        teamId,
        user.id,
        adminRole
      );

      const memberToken = generateInviteToken();
      const guideToken = generateInviteToken();

      await tx.run(
        `INSERT INTO invite_links (team_id, role_type, token, is_active) VALUES (?, 'member', ?, 1)`,
        teamId,
        memberToken
      );

      await tx.run(
        `INSERT INTO invite_links (team_id, role_type, token, is_active) VALUES (?, 'guide', ?, 1)`,
        teamId,
        guideToken
      );

      await logActivity(
        tx,
        teamId,
        user.id,
        'room_created',
        `${user.name} created workspace "${trimmedName}" (${adminRole.replace('_', ' ')})`,
        'team',
        teamId
      );

      const team = (await tx.get<TeamRow>('SELECT * FROM teams WHERE id = ?', teamId))!;
      const membership = await tx.get(
        'SELECT * FROM team_memberships WHERE team_id = ? AND user_id = ?',
        teamId,
        user.id
      );
      const inviteLinks = await tx.all(
        'SELECT * FROM invite_links WHERE team_id = ? ORDER BY role_type',
        teamId
      );

      return { team, membership, inviteLinks };
    });

    res.status(201).json(result);
  });

  // Get team details, roster, seat counts, and admin invite links
  router.get('/teams/:teamId', requireAuth(db), requireTeamAccess(db), async (req, res) => {
    const teamId = req.membership!.team_id;
    const team = await db.get<TeamRow>('SELECT * FROM teams WHERE id = ?', teamId);
    if (!team) {
      res.status(404).json({ error: 'Project room not found.' });
      return;
    }

    const counts = await getSeatCounts(db, teamId);
    const roster = await db.all(
      `SELECT tm.id, tm.user_id, tm.role, tm.is_room_admin, tm.joined_at, u.name, u.email
       FROM team_memberships tm
       JOIN users u ON u.id = tm.user_id
       WHERE tm.team_id = ?
       ORDER BY tm.is_room_admin DESC, tm.role ASC, tm.joined_at ASC`,
      teamId
    );

    const inviteLinks = req.membership!.is_room_admin
      ? await db.all('SELECT * FROM invite_links WHERE team_id = ? ORDER BY role_type', teamId)
      : [];

    res.json({
      team: {
        ...team,
        member_count: counts.members,
        guide_count: counts.guides,
      },
      membership: req.membership,
      roster,
      inviteLinks,
    });
  });

  // Admin: update room settings & seat caps
  router.patch(
    '/teams/:teamId/settings',
    requireAuth(db),
    requireTeamAccess(db),
    requireRoomAdmin,
    async (req, res) => {
      const teamId = req.membership!.team_id;
      const { name, description, deadline, max_members, max_guides } = req.body ?? {};

      try {
        const updated = await withImmediateTransaction(db, async (tx) => {
          const current = (await tx.get<TeamRow>('SELECT * FROM teams WHERE id = ?', teamId))!;
          const counts = await getSeatCounts(tx, teamId);

          const nextName = typeof name === 'string' && name.trim() ? name.trim() : current.name;
          const nextDesc =
            typeof description === 'string' ? description.trim() : current.description;
          const nextDeadline =
            typeof deadline === 'string' && deadline.trim() ? deadline.trim() : current.deadline;
          const nextMaxMembers =
            max_members !== undefined ? Number(max_members) : current.max_members;
          const nextMaxGuides =
            max_guides !== undefined ? Number(max_guides) : current.max_guides;

          if (!Number.isInteger(nextMaxMembers) || nextMaxMembers < counts.members) {
            throw Object.assign(
              new Error(
                `Cannot set Team Member cap below current occupied seats (${counts.members}).`
              ),
              { status: 409 }
            );
          }
          if (!Number.isInteger(nextMaxGuides) || nextMaxGuides < counts.guides) {
            throw Object.assign(
              new Error(
                `Cannot set Project Guide cap below current occupied seats (${counts.guides}).`
              ),
              { status: 409 }
            );
          }

          await tx.run(
            `UPDATE teams SET name = ?, description = ?, deadline = ?, max_members = ?, max_guides = ? WHERE id = ?`,
            nextName,
            nextDesc,
            nextDeadline,
            nextMaxMembers,
            nextMaxGuides,
            teamId
          );

          await logActivity(
            tx,
            teamId,
            req.user!.id,
            'room_settings_updated',
            `${req.user!.name} updated room settings (Members cap: ${nextMaxMembers}, Guides cap: ${nextMaxGuides})`,
            'team',
            teamId
          );

          return (await tx.get<TeamRow>('SELECT * FROM teams WHERE id = ?', teamId))!;
        });

        const counts = await getSeatCounts(db, teamId);
        res.json({
          team: { ...updated, member_count: counts.members, guide_count: counts.guides },
        });
      } catch (err: unknown) {
        const status = (err as { status?: number })?.status ?? 400;
        const message = err instanceof Error ? err.message : 'Unable to update settings.';
        res.status(status).json({ error: message });
      }
    }
  );

  // Admin: regenerate invite link token
  router.post(
    '/teams/:teamId/invites/:roleType/regenerate',
    requireAuth(db),
    requireTeamAccess(db),
    requireRoomAdmin,
    async (req, res) => {
      const teamId = req.membership!.team_id;
      const roleType = req.params.roleType;
      if (roleType !== 'member' && roleType !== 'guide') {
        res.status(400).json({ error: 'Invalid invite role type.' });
        return;
      }

      const newToken = generateInviteToken();
      await db.run(
        `UPDATE invite_links SET token = ?, created_at = datetime('now') WHERE team_id = ? AND role_type = ?`,
        newToken,
        teamId,
        roleType
      );

      await logActivity(
        db,
        teamId,
        req.user!.id,
        'invite_regenerated',
        `${req.user!.name} regenerated the ${roleType} invite link`,
        'invite',
        teamId
      );

      const link = await db.get(
        'SELECT * FROM invite_links WHERE team_id = ? AND role_type = ?',
        teamId,
        roleType
      );
      res.json({ inviteLink: link });
    }
  );

  // Admin: pause or resume invite link
  router.patch(
    '/teams/:teamId/invites/:roleType',
    requireAuth(db),
    requireTeamAccess(db),
    requireRoomAdmin,
    async (req, res) => {
      const teamId = req.membership!.team_id;
      const roleType = req.params.roleType;
      if (roleType !== 'member' && roleType !== 'guide') {
        res.status(400).json({ error: 'Invalid invite role type.' });
        return;
      }
      const { is_active } = req.body ?? {};
      const activeFlag = is_active ? 1 : 0;

      await db.run(
        `UPDATE invite_links SET is_active = ? WHERE team_id = ? AND role_type = ?`,
        activeFlag,
        teamId,
        roleType
      );

      await logActivity(
        db,
        teamId,
        req.user!.id,
        activeFlag ? 'invite_resumed' : 'invite_paused',
        `${req.user!.name} ${activeFlag ? 'resumed' : 'paused'} the ${roleType} invite link`,
        'invite',
        teamId
      );

      const link = await db.get(
        'SELECT * FROM invite_links WHERE team_id = ? AND role_type = ?',
        teamId,
        roleType
      );
      res.json({ inviteLink: link });
    }
  );

  // Admin: remove a member or guide (automatically frees 1 seat)
  router.delete(
    '/teams/:teamId/members/:membershipId',
    requireAuth(db),
    requireTeamAccess(db),
    requireRoomAdmin,
    async (req, res) => {
      const teamId = req.membership!.team_id;
      const membershipId = Number(req.params.membershipId);
      if (!Number.isInteger(membershipId) || membershipId <= 0) {
        res.status(400).json({ error: 'Invalid membership ID.' });
        return;
      }

      const target = await db.get<{
        id: number;
        user_id: number;
        role: string;
        is_room_admin: number;
        name: string;
      }>(
        `SELECT tm.*, u.name FROM team_memberships tm JOIN users u ON u.id = tm.user_id
         WHERE tm.id = ? AND tm.team_id = ?`,
        membershipId,
        teamId
      );

      if (!target) {
        res.status(404).json({ error: 'Membership record not found.' });
        return;
      }
      if (target.user_id === req.user!.id && target.is_room_admin) {
        res.status(400).json({ error: 'Room Admin cannot remove themselves from the workspace.' });
        return;
      }

      await db.run(
        'DELETE FROM team_memberships WHERE id = ? AND team_id = ?',
        membershipId,
        teamId
      );

      await logActivity(
        db,
        teamId,
        req.user!.id,
        'member_removed',
        `${req.user!.name} removed ${target.name} (${target.role}) from the room`,
        'team_membership',
        membershipId
      );

      const counts = await getSeatCounts(db, teamId);
      res.json({ ok: true, seatCounts: counts });
    }
  );

  // Admin or Project Guide: permanently delete a project room and all its isolated workspace data
  router.delete(
    '/teams/:teamId',
    requireAuth(db),
    requireTeamAccess(db),
    async (req, res) => {
      if (!req.membership!.is_room_admin && req.membership!.role !== 'guide') {
        res.status(403).json({
          error: 'Only Room Admins or Project Guides can delete a project room.',
        });
        return;
      }

      const teamId = req.membership!.team_id;
      const existing = await db.get<{ id: number; name: string }>(
        'SELECT id, name FROM teams WHERE id = ?',
        teamId
      );

      if (!existing) {
        res.status(404).json({ error: 'Project room not found.' });
        return;
      }

      await withImmediateTransaction(db, async (tx) => {
        await tx.run('DELETE FROM activity_logs WHERE team_id = ?', teamId);
        await tx.run('DELETE FROM weekly_checkins WHERE team_id = ?', teamId);
        await tx.run('DELETE FROM mentor_reviews WHERE team_id = ?', teamId);
        await tx.run('DELETE FROM meeting_minutes WHERE team_id = ?', teamId);
        await tx.run('DELETE FROM research_resources WHERE team_id = ?', teamId);
        await tx.run('DELETE FROM tasks WHERE team_id = ?', teamId);
        await tx.run('DELETE FROM milestones WHERE team_id = ?', teamId);
        await tx.run('DELETE FROM invite_links WHERE team_id = ?', teamId);
        await tx.run('DELETE FROM team_memberships WHERE team_id = ?', teamId);
        await tx.run('DELETE FROM teams WHERE id = ?', teamId);
      });

      res.json({ ok: true, deletedTeamId: teamId });
    }
  );

  // Admin: generate a 15-minute one-time password reset URL for a member/guide in this room
  router.post(
    '/teams/:teamId/members/:membershipId/reset-link',
    requireAuth(db),
    requireTeamAccess(db),
    requireRoomAdmin,
    async (req, res) => {
      const teamId = req.membership!.team_id;
      const membershipId = Number(req.params.membershipId);
      if (!Number.isInteger(membershipId) || membershipId <= 0) {
        res.status(400).json({ error: 'Invalid membership ID.' });
        return;
      }

      const target = await db.get<{
        id: number;
        user_id: number;
        role: string;
        name: string;
        email: string;
      }>(
        `SELECT tm.id, tm.user_id, tm.role, u.name, u.email
         FROM team_memberships tm
         JOIN users u ON u.id = tm.user_id
         WHERE tm.id = ? AND tm.team_id = ?`,
        membershipId,
        teamId
      );

      if (!target) {
        res.status(404).json({ error: 'Member not found in this workspace.' });
        return;
      }

      const { rawToken, expiresAt } = await createPasswordResetToken(db, target.user_id, 15);
      const baseUrl = buildResetBaseUrl(
        typeof req.headers.origin === 'string' ? req.headers.origin : undefined,
        req.get('host'),
        req.protocol
      );
      const resetUrl = `${baseUrl}/reset-password/${rawToken}`;

      await logActivity(
        db,
        teamId,
        req.user!.id,
        'admin_reset_link_generated',
        `${req.user!.name} generated a backup password reset link for ${target.name}`,
        'team_membership',
        membershipId
      );

      res.json({
        resetUrl,
        expiresAt,
        userName: target.name,
        email: target.email,
      });
    }
  );

  // Public invite preview (supports both logged-out and logged-in users)
  router.get('/invites/:roleType/:token', async (req, res) => {
    const roleType = String(req.params.roleType);
    const token = String(req.params.token);
    if (roleType !== 'member' && roleType !== 'guide') {
      res.status(400).json({ error: 'Invalid invite role type.' });
      return;
    }

    const invite = await db.get<InviteRow>(
      `SELECT il.*, t.name AS team_name, t.description AS team_description, t.deadline, t.max_members, t.max_guides
       FROM invite_links il
       JOIN teams t ON t.id = il.team_id
       WHERE il.token = ? AND il.role_type = ?`,
      token,
      roleType
    );

    if (!invite) {
      res.status(404).json({ error: 'This invite link is invalid or has been regenerated.' });
      return;
    }

    const counts = await getSeatCounts(db, invite.team_id);
    const usedSeats = roleType === 'member' ? counts.members : counts.guides;
    const maxSeats = roleType === 'member' ? invite.max_members : invite.max_guides;
    const isFull = usedSeats >= maxSeats;

    let existingRole: string | null = null;
    const sessionToken = extractToken(req);
    if (sessionToken) {
      const payload = verifySessionToken(sessionToken);
      if (payload) {
        const mem = await db.get<{ role: string }>(
          'SELECT role FROM team_memberships WHERE team_id = ? AND user_id = ?',
          invite.team_id,
          payload.userId
        );
        existingRole = mem?.role ?? null;
      }
    }

    res.json({
      invite: {
        team_id: invite.team_id,
        team_name: invite.team_name,
        team_description: invite.team_description,
        deadline: invite.deadline,
        role_type: invite.role_type,
        is_active: Boolean(invite.is_active),
        used_seats: usedSeats,
        max_seats: maxSeats,
        is_full: isFull,
        existing_role: existingRole,
      },
    });
  });

  // Atomic invite redemption
  router.post('/invites/:roleType/:token/redeem', requireAuth(db), async (req, res) => {
    const roleType = String(req.params.roleType);
    const token = String(req.params.token);
    const user = req.user!;

    if (roleType !== 'member' && roleType !== 'guide') {
      res.status(400).json({ error: 'Invalid invite role type.' });
      return;
    }

    try {
      const result = await withImmediateTransaction(db, async (tx) => {
        const invite = await tx.get<InviteRow>(
          `SELECT il.*, t.name AS team_name, t.description AS team_description, t.deadline, t.max_members, t.max_guides
           FROM invite_links il
           JOIN teams t ON t.id = il.team_id
           WHERE il.token = ? AND il.role_type = ?`,
          token,
          roleType
        );

        if (!invite) {
          throw Object.assign(
            new Error('This invite link is invalid or has been regenerated.'),
            { status: 404 }
          );
        }

        const existing = await tx.get<{ id: number; role: string; is_room_admin: number }>(
          'SELECT id, role, is_room_admin FROM team_memberships WHERE team_id = ? AND user_id = ?',
          invite.team_id,
          user.id
        );

        if (existing) {
          if (existing.role === roleType) {
            return {
              status: 'already_member' as const,
              teamId: invite.team_id,
              teamName: invite.team_name,
              role: existing.role,
            };
          }
          const existingLabel =
            existing.role === 'guide'
              ? 'a Project Guide'
              : existing.role === 'member'
              ? 'a Team Member'
              : 'Room Admin Only';
          throw Object.assign(
            new Error(
              `Role collision: You are already enrolled in "${invite.team_name}" as ${existingLabel}. A user cannot hold both a Member seat and a Guide seat in the same team.`
            ),
            { status: 409, code: 'ROLE_COLLISION' }
          );
        }

        if (!invite.is_active) {
          throw Object.assign(
            new Error('This invite link is currently paused by the Room Admin.'),
            { status: 403, code: 'LINK_PAUSED' }
          );
        }

        if (invite.expires_at && new Date(invite.expires_at).getTime() < Date.now()) {
          throw Object.assign(new Error('This invite link has expired.'), {
            status: 410,
            code: 'LINK_EXPIRED',
          });
        }

        const row = await tx.get<{ cnt: number }>(
          'SELECT COUNT(*) AS cnt FROM team_memberships WHERE team_id = ? AND role = ?',
          invite.team_id,
          roleType
        );

        const usedSeats = Number(row?.cnt ?? 0);
        const maxSeats = roleType === 'member' ? invite.max_members : invite.max_guides;

        if (usedSeats >= maxSeats) {
          throw Object.assign(
            new Error('This invite link has reached its maximum capacity.'),
            { status: 409, code: 'CAPACITY_FULL' }
          );
        }

        await tx.run(
          `INSERT INTO team_memberships (team_id, user_id, role, is_room_admin)
           VALUES (?, ?, ?, 0)`,
          invite.team_id,
          user.id,
          roleType
        );

        await logActivity(
          tx,
          invite.team_id,
          user.id,
          'member_joined',
          `${user.name} joined as ${roleType === 'member' ? 'Team Member' : 'Project Guide'} via invite link`,
          'team',
          invite.team_id
        );

        return {
          status: 'joined' as const,
          teamId: invite.team_id,
          teamName: invite.team_name,
          role: roleType,
        };
      });

      res.json(result);
    } catch (err: unknown) {
      const status = (err as { status?: number })?.status ?? 400;
      const code = (err as { code?: string })?.code;
      const message = err instanceof Error ? err.message : 'Unable to redeem invite link.';
      res.status(status).json({ error: message, code });
    }
  });

  return router;
}
