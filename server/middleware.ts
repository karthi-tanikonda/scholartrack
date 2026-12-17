import type { Request, Response, NextFunction } from 'express';
import type { AppDatabase } from './db.js';
import { SESSION_COOKIE_NAME, verifySessionToken } from './auth.js';

export interface AuthUser {
  id: number;
  name: string;
  email: string;
}

export interface TeamMembership {
  id: number;
  team_id: number;
  user_id: number;
  role: 'member' | 'guide' | 'admin_only';
  is_room_admin: number;
  joined_at: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      membership?: TeamMembership;
    }
  }
}

export function extractToken(req: Request): string | null {
  const cookieToken = req.cookies?.[SESSION_COOKIE_NAME];
  if (typeof cookieToken === 'string' && cookieToken.length > 0) {
    return cookieToken;
  }
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return null;
}

export function requireAuth(db: AppDatabase) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const token = extractToken(req);
      if (!token) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const payload = verifySessionToken(token);
      if (!payload) {
        res.status(401).json({ error: 'Invalid or expired session.' });
        return;
      }
      const user = await db.get<AuthUser>(
        'SELECT id, name, email FROM users WHERE id = ?',
        payload.userId
      );
      if (!user) {
        res.status(401).json({ error: 'Account not found.' });
        return;
      }
      req.user = user;
      next();
    } catch (err) {
      next(err);
    }
  };
}

export function requireTeamAccess(db: AppDatabase) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const teamId = Number(req.params.teamId);
      if (!Number.isInteger(teamId) || teamId <= 0) {
        res.status(400).json({ error: 'Invalid team ID.' });
        return;
      }
      const membership = await db.get<TeamMembership>(
        'SELECT id, team_id, user_id, role, is_room_admin, joined_at FROM team_memberships WHERE team_id = ? AND user_id = ?',
        teamId,
        req.user.id
      );

      if (!membership) {
        res.status(403).json({ error: 'You do not have access to this project room.' });
        return;
      }
      req.membership = membership;
      next();
    } catch (err) {
      next(err);
    }
  };
}

export function requireMemberWrite(req: Request, res: Response, next: NextFunction): void {
  if (!req.membership) {
    res.status(403).json({ error: 'Team membership required.' });
    return;
  }
  if (req.membership.role !== 'member') {
    res.status(403).json({
      error: 'Read-only access: only Team Members can modify milestones, tasks, check-ins, or research resources.',
    });
    return;
  }
  next();
}

export function requireGuideWrite(req: Request, res: Response, next: NextFunction): void {
  if (!req.membership) {
    res.status(403).json({ error: 'Team membership required.' });
    return;
  }
  if (req.membership.role !== 'guide') {
    res.status(403).json({
      error: 'Project Guide access required for mentor reviews, approvals, and meeting minutes.',
    });
    return;
  }
  next();
}

export function requireRoomAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!req.membership || !req.membership.is_room_admin) {
    res.status(403).json({ error: 'Room Admin permissions required.' });
    return;
  }
  next();
}
