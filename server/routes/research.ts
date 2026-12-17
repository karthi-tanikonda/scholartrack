import { Router } from 'express';
import type { AppDatabase } from '../db.js';
import { logActivity } from '../db.js';
import { requireAuth, requireTeamAccess } from '../middleware.js';

const VALID_READING_STATUS = ['Unselected', 'Need to Read', 'Reading', 'Reviewed'] as const;
const VALID_RELEVANCE = ['High', 'Medium', 'Low'] as const;
const VALID_RESOURCE_TYPES = [
  'Research Paper',
  'YouTube / Video',
  'Website / Article',
  'Dataset / Code',
  'Book / Docs',
  'Other',
] as const;

function sanitizeTags(raw: unknown): string {
  if (Array.isArray(raw)) {
    return JSON.stringify(
      raw
        .map((t) => String(t).trim())
        .filter((t) => t.length > 0)
        .slice(0, 12)
    );
  }
  if (typeof raw === 'string') {
    return JSON.stringify(
      raw
        .split(',')
        .map((t) => t.trim())
        .filter((t) => t.length > 0)
        .slice(0, 12)
    );
  }
  return '[]';
}

export function createResearchRouter(db: AppDatabase): Router {
  const router = Router();

  router.get(
    '/teams/:teamId/research',
    requireAuth(db),
    requireTeamAccess(db),
    async (req, res) => {
      const teamId = req.membership!.team_id;
      const rows = await db.all<Record<string, unknown>>(
        `SELECT r.*,
                u_add.name AS added_by_name,
                u_rev.name AS reviewed_by_name
         FROM research_resources r
         LEFT JOIN users u_add ON u_add.id = r.added_by
         LEFT JOIN users u_rev ON u_rev.id = r.reviewed_by
         WHERE r.team_id = ?
         ORDER BY r.updated_at DESC, r.id DESC`,
        teamId
      );

      const resources = rows.map((r) => ({
        ...r,
        resource_type: r.resource_type || 'Research Paper',
        tags: JSON.parse(String(r.tags || '[]')),
      }));

      const reviews = await db.all(
        `SELECT mr.*, u.name AS author_name
         FROM mentor_reviews mr
         LEFT JOIN users u ON u.id = mr.created_by
         WHERE mr.team_id = ? AND mr.target_type = 'research'
         ORDER BY mr.created_at DESC`,
        teamId
      );

      res.json({ resources, reviews });
    }
  );

  router.post(
    '/teams/:teamId/research',
    requireAuth(db),
    requireTeamAccess(db),
    async (req, res) => {
      const teamId = req.membership!.team_id;
      const {
        resource_type,
        title,
        url,
        description,
        authors,
        year_published,
        research_gap,
        methodology,
        dataset,
        results,
        limitations,
        relevance,
        tags,
        status,
        notes,
        reviewed_by,
      } = req.body ?? {};

      const nextType = VALID_RESOURCE_TYPES.includes(resource_type)
        ? resource_type
        : 'Research Paper';
      const trimmedTitle = typeof title === 'string' ? title.trim() : '';
      const trimmedUrl = typeof url === 'string' ? url.trim() : '';
      const trimmedDesc = typeof description === 'string' ? description.trim() : '';
      const trimmedAuthors = typeof authors === 'string' ? authors.trim() : '';
      const trimmedGap = typeof research_gap === 'string' ? research_gap.trim() : '';
      const nextStatus = VALID_READING_STATUS.includes(status) ? status : 'Unselected';
      const nextRelevance = VALID_RELEVANCE.includes(relevance) ? relevance : 'Medium';

      if (!trimmedTitle || !trimmedUrl || !trimmedDesc) {
        res.status(400).json({
          error: 'Title, Resource Link/URL, and Description/Summary are required.',
        });
        return;
      }

      if (nextType === 'Research Paper' && !trimmedAuthors) {
        res.status(400).json({
          error: 'Author(s) are required for Research Paper resources.',
        });
        return;
      }

      let yearNum: number | null = null;
      if (year_published !== undefined && year_published !== null && year_published !== '') {
        const parsedYear = Number(year_published);
        if (!Number.isInteger(parsedYear) || parsedYear < 1900 || parsedYear > 2100) {
          res.status(400).json({ error: 'Year Published must be a valid 4-digit year.' });
          return;
        }
        yearNum = parsedYear;
      } else if (nextType === 'Research Paper') {
        yearNum = new Date().getFullYear();
      }

      if (nextStatus === 'Reviewed' && !trimmedGap) {
        res.status(400).json({
          error: 'Research Gap / Key Takeaway is required when marking a resource as Reviewed.',
        });
        return;
      }

      let resolvedReviewer: number | null = null;
      if (nextStatus === 'Reviewed') {
        if (reviewed_by !== undefined && reviewed_by !== null && reviewed_by !== '') {
          resolvedReviewer = Number(reviewed_by);
        } else {
          resolvedReviewer = req.user!.id;
        }
      }

      const info = await db.run(
        `INSERT INTO research_resources
         (team_id, resource_type, title, url, description, authors, year_published, research_gap, methodology, dataset, results, limitations, relevance, tags, status, notes, added_by, reviewed_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))`,
        teamId,
        nextType,
        trimmedTitle,
        trimmedUrl,
        trimmedDesc,
        trimmedAuthors,
        yearNum,
        trimmedGap,
        typeof methodology === 'string' ? methodology.trim() : '',
        typeof dataset === 'string' ? dataset.trim() : '',
        typeof results === 'string' ? results.trim() : '',
        typeof limitations === 'string' ? limitations.trim() : '',
        nextRelevance,
        sanitizeTags(tags),
        nextStatus,
        typeof notes === 'string' ? notes.trim() : '',
        req.user!.id,
        resolvedReviewer
      );

      const resourceId = info.lastInsertRowid;
      await logActivity(
        db,
        teamId,
        req.user!.id,
        'research_added',
        `${req.user!.name} added ${nextType.toLowerCase()} "${trimmedTitle}"`,
        'research',
        resourceId
      );

      const created = (await db.get<Record<string, unknown>>(
        `SELECT r.*, u_add.name AS added_by_name, u_rev.name AS reviewed_by_name
         FROM research_resources r
         LEFT JOIN users u_add ON u_add.id = r.added_by
         LEFT JOIN users u_rev ON u_rev.id = r.reviewed_by
         WHERE r.id = ?`,
        resourceId
      ))!;

      res.status(201).json({
        resource: { ...created, tags: JSON.parse(String(created.tags || '[]')) },
      });
    }
  );

  router.patch(
    '/teams/:teamId/research/:resourceId',
    requireAuth(db),
    requireTeamAccess(db),
    async (req, res) => {
      const teamId = req.membership!.team_id;
      const resourceId = Number(req.params.resourceId);
      const existing = await db.get<Record<string, unknown>>(
        'SELECT * FROM research_resources WHERE id = ? AND team_id = ?',
        resourceId,
        teamId
      );

      if (!existing) {
        res.status(404).json({ error: 'Resource not found in this workspace.' });
        return;
      }

      const body = req.body ?? {};
      const nextType =
        body.resource_type !== undefined && VALID_RESOURCE_TYPES.includes(body.resource_type)
          ? body.resource_type
          : String(existing.resource_type || 'Research Paper');
      const nextTitle =
        typeof body.title === 'string' && body.title.trim()
          ? body.title.trim()
          : String(existing.title);
      const nextUrl =
        typeof body.url === 'string' && body.url.trim() ? body.url.trim() : String(existing.url);
      const nextDesc =
        typeof body.description === 'string' && body.description.trim()
          ? body.description.trim()
          : String(existing.description);
      const nextAuthors =
        typeof body.authors === 'string'
          ? body.authors.trim()
          : String(existing.authors || '');

      let nextYear: number | null =
        existing.year_published !== null && existing.year_published !== undefined
          ? Number(existing.year_published)
          : null;
      if (body.year_published !== undefined) {
        if (body.year_published === null || body.year_published === '') {
          nextYear = null;
        } else {
          const parsedYear = Number(body.year_published);
          if (!Number.isInteger(parsedYear) || parsedYear < 1900 || parsedYear > 2100) {
            res.status(400).json({ error: 'Year Published must be a valid 4-digit year.' });
            return;
          }
          nextYear = parsedYear;
        }
      }

      const nextGap =
        typeof body.research_gap === 'string'
          ? body.research_gap.trim()
          : String(existing.research_gap || '');
      const nextStatus =
        body.status !== undefined && VALID_READING_STATUS.includes(body.status)
          ? body.status
          : String(existing.status);
      const nextRelevance =
        body.relevance !== undefined && VALID_RELEVANCE.includes(body.relevance)
          ? body.relevance
          : String(existing.relevance);

      if (nextStatus === 'Reviewed' && !nextGap) {
        res.status(400).json({
          error: 'Research Gap / Key Takeaway is required when marking a resource as Reviewed.',
        });
        return;
      }

      let nextReviewedBy = existing.reviewed_by as number | null;
      if (nextStatus !== 'Reviewed') {
        nextReviewedBy = null;
      } else if (body.reviewed_by !== undefined) {
        nextReviewedBy = body.reviewed_by ? Number(body.reviewed_by) : req.user!.id;
      } else if (!nextReviewedBy) {
        nextReviewedBy = req.user!.id;
      }

      await db.run(
        `UPDATE research_resources
         SET resource_type = ?, title = ?, url = ?, description = ?, authors = ?, year_published = ?, research_gap = ?,
             methodology = ?, dataset = ?, results = ?, limitations = ?, relevance = ?, tags = ?,
             status = ?, notes = ?, reviewed_by = ?, updated_at = datetime('now')
         WHERE id = ? AND team_id = ?`,
        nextType,
        nextTitle,
        nextUrl,
        nextDesc,
        nextAuthors,
        nextYear,
        nextGap,
        typeof body.methodology === 'string' ? body.methodology.trim() : String(existing.methodology || ''),
        typeof body.dataset === 'string' ? body.dataset.trim() : String(existing.dataset || ''),
        typeof body.results === 'string' ? body.results.trim() : String(existing.results || ''),
        typeof body.limitations === 'string' ? body.limitations.trim() : String(existing.limitations || ''),
        nextRelevance,
        body.tags !== undefined ? sanitizeTags(body.tags) : String(existing.tags || '[]'),
        nextStatus,
        typeof body.notes === 'string' ? body.notes.trim() : String(existing.notes || ''),
        nextReviewedBy,
        resourceId,
        teamId
      );

      await logActivity(
        db,
        teamId,
        req.user!.id,
        'research_updated',
        `${req.user!.name} updated "${nextTitle}" (${nextStatus})`,
        'research',
        resourceId
      );

      const updated = (await db.get<Record<string, unknown>>(
        `SELECT r.*, u_add.name AS added_by_name, u_rev.name AS reviewed_by_name
         FROM research_resources r
         LEFT JOIN users u_add ON u_add.id = r.added_by
         LEFT JOIN users u_rev ON u_rev.id = r.reviewed_by
         WHERE r.id = ?`,
        resourceId
      ))!;

      res.json({
        resource: { ...updated, tags: JSON.parse(String(updated.tags || '[]')) },
      });
    }
  );

  router.delete(
    '/teams/:teamId/research/:resourceId',
    requireAuth(db),
    requireTeamAccess(db),
    async (req, res) => {
      const teamId = req.membership!.team_id;
      const resourceId = Number(req.params.resourceId);
      const existing = await db.get<{ id: number; title: string }>(
        'SELECT id, title FROM research_resources WHERE id = ? AND team_id = ?',
        resourceId,
        teamId
      );

      if (!existing) {
        res.status(404).json({ error: 'Resource not found in this workspace.' });
        return;
      }

      await db.run(
        'DELETE FROM research_resources WHERE id = ? AND team_id = ?',
        resourceId,
        teamId
      );
      await logActivity(
        db,
        teamId,
        req.user!.id,
        'research_deleted',
        `${req.user!.name} removed resource "${existing.title}"`,
        'research',
        resourceId
      );
      res.json({ ok: true });
    }
  );

  return router;
}
