import { createClient, type Client, type InValue, type ResultSet } from '@libsql/client';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export interface RunResult {
  changes: number;
  lastInsertRowid: number;
}

export interface QueryRunner {
  get<T = Record<string, unknown>>(sql: string, ...params: InValue[]): Promise<T | undefined>;
  all<T = Record<string, unknown>>(sql: string, ...params: InValue[]): Promise<T[]>;
  run(sql: string, ...params: InValue[]): Promise<RunResult>;
  exec(sql: string): Promise<void>;
}

export interface AppDatabase extends QueryRunner {
  client: Client;
  url: string;
  isLocal: boolean;
  close: () => void;
  enqueueWrite: <T>(fn: () => Promise<T>) => Promise<T>;
}

interface RawExecutor {
  execute(stmt: { sql: string; args: InValue[] }): Promise<ResultSet>;
  executeMultiple(sql: string): Promise<void>;
}

function normalizeArgs(params: InValue[]): InValue[] {
  return params.map((p) => (p === undefined ? null : p));
}

function createQueryRunner(executor: RawExecutor): QueryRunner {
  return {
    async get<T = Record<string, unknown>>(sql: string, ...params: InValue[]): Promise<T | undefined> {
      const res = await executor.execute({ sql, args: normalizeArgs(params) });
      return res.rows[0] as unknown as T | undefined;
    },
    async all<T = Record<string, unknown>>(sql: string, ...params: InValue[]): Promise<T[]> {
      const res = await executor.execute({ sql, args: normalizeArgs(params) });
      return res.rows as unknown as T[];
    },
    async run(sql: string, ...params: InValue[]): Promise<RunResult> {
      const res = await executor.execute({ sql, args: normalizeArgs(params) });
      return {
        changes: res.rowsAffected,
        lastInsertRowid: Number(res.lastInsertRowid ?? 0),
      };
    },
    async exec(sql: string): Promise<void> {
      await executor.executeMultiple(sql);
    },
  };
}

function resolveDatabaseConfig(dbPathOrUrl?: string): {
  url: string;
  authToken?: string;
  isLocal: boolean;
} {
  if (dbPathOrUrl === ':memory:') {
    return { url: ':memory:', isLocal: true };
  }

  if (dbPathOrUrl) {
    if (/^(libsql|https?|wss?|file):/i.test(dbPathOrUrl)) {
      return {
        url: dbPathOrUrl,
        authToken: process.env.TURSO_AUTH_TOKEN || undefined,
        isLocal: dbPathOrUrl.startsWith('file:'),
      };
    }
    const resolved = path.resolve(dbPathOrUrl);
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    return {
      url: pathToFileURL(resolved).href,
      isLocal: true,
    };
  }

  const tursoUrl = process.env.TURSO_DATABASE_URL?.trim();
  if (tursoUrl) {
    return {
      url: tursoUrl,
      authToken: process.env.TURSO_AUTH_TOKEN?.trim() || undefined,
      isLocal: tursoUrl.startsWith('file:') || tursoUrl === ':memory:',
    };
  }

  if (process.env.VERCEL) {
    throw new Error(
      'TURSO_DATABASE_URL environment variable is required when running on Vercel.'
    );
  }

  const defaultPath = path.resolve(process.cwd(), 'data/project_tracker.sqlite');
  fs.mkdirSync(path.dirname(defaultPath), { recursive: true });
  return {
    url: pathToFileURL(defaultPath).href,
    isLocal: true,
  };
}

export async function initDatabase(dbPathOrUrl?: string): Promise<AppDatabase> {
  const { url, authToken, isLocal } = resolveDatabaseConfig(dbPathOrUrl);
  const client = createClient(authToken ? { url, authToken } : { url });
  const runner = createQueryRunner(client);

  let writeChain = Promise.resolve();
  const enqueueWrite = <T>(fn: () => Promise<T>): Promise<T> => {
    const next = writeChain.then(fn, fn);
    writeChain = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  };

  const db: AppDatabase = {
    ...runner,
    client,
    url,
    isLocal,
    close: () => client.close(),
    enqueueWrite,
  };

  if (isLocal) {
    await db.exec('PRAGMA foreign_keys = ON;');
    await db.exec('PRAGMA busy_timeout = 5000;');
    if (url !== ':memory:') {
      await db.exec('PRAGMA journal_mode = WAL;');
    }
  } else {
    await db.run('PRAGMA foreign_keys = ON;');
  }

  await db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS teams (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      deadline TEXT NOT NULL,
      max_members INTEGER NOT NULL CHECK(max_members >= 0),
      max_guides INTEGER NOT NULL CHECK(max_guides >= 0),
      created_by INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS invite_links (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
      role_type TEXT NOT NULL CHECK(role_type IN ('member', 'guide')),
      token TEXT NOT NULL UNIQUE,
      is_active INTEGER NOT NULL DEFAULT 1,
      expires_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(team_id, role_type)
    );

    CREATE TABLE IF NOT EXISTS team_memberships (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL CHECK(role IN ('member', 'guide', 'admin_only')),
      is_room_admin INTEGER NOT NULL DEFAULT 0,
      joined_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(team_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS milestones (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Pending' CHECK(status IN ('Pending', 'In Progress', 'In Review', 'Completed', 'Blocked')),
      planned_start TEXT NOT NULL,
      planned_end TEXT NOT NULL,
      actual_end TEXT,
      approval_status TEXT NOT NULL DEFAULT 'Pending Review' CHECK(approval_status IN ('Pending Review', 'Approved', 'Needs Revision')),
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
      milestone_id INTEGER REFERENCES milestones(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Pending' CHECK(status IN ('Pending', 'In Progress', 'In Review', 'Completed', 'Blocked')),
      blocker_reason TEXT NOT NULL DEFAULT '',
      dependency_url TEXT NOT NULL DEFAULT '',
      assignee_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      due_date TEXT,
      attachment_links TEXT NOT NULL DEFAULT '[]',
      completed_at TEXT,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS research_resources (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
      resource_type TEXT NOT NULL DEFAULT 'Research Paper',
      title TEXT NOT NULL,
      url TEXT NOT NULL,
      description TEXT NOT NULL,
      authors TEXT NOT NULL DEFAULT '',
      year_published INTEGER,
      research_gap TEXT NOT NULL DEFAULT '',
      methodology TEXT NOT NULL DEFAULT '',
      dataset TEXT NOT NULL DEFAULT '',
      results TEXT NOT NULL DEFAULT '',
      limitations TEXT NOT NULL DEFAULT '',
      relevance TEXT NOT NULL DEFAULT 'Medium' CHECK(relevance IN ('High', 'Medium', 'Low')),
      tags TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'Unselected' CHECK(status IN ('Unselected', 'Need to Read', 'Reading', 'Reviewed')),
      notes TEXT NOT NULL DEFAULT '',
      added_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS meeting_minutes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
      meeting_date TEXT NOT NULL,
      attendees TEXT NOT NULL DEFAULT '',
      summary TEXT NOT NULL,
      suggestions_json TEXT NOT NULL DEFAULT '[]',
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS mentor_reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
      target_type TEXT NOT NULL CHECK(target_type IN ('milestone', 'research')),
      target_id INTEGER NOT NULL,
      decision TEXT NOT NULL DEFAULT 'Comment' CHECK(decision IN ('Comment', 'Approved', 'Needs Revision')),
      comment TEXT NOT NULL,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS weekly_checkins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      week_label TEXT NOT NULL,
      completed_text TEXT NOT NULL,
      next_up_text TEXT NOT NULL,
      blockers_text TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS activity_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      action_type TEXT NOT NULL,
      summary TEXT NOT NULL,
      entity_type TEXT,
      entity_id INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_team_memberships_user ON team_memberships(user_id);
    CREATE INDEX IF NOT EXISTS idx_team_memberships_team ON team_memberships(team_id);
    CREATE INDEX IF NOT EXISTS idx_milestones_team ON milestones(team_id);
    CREATE INDEX IF NOT EXISTS idx_tasks_team ON tasks(team_id);
    CREATE INDEX IF NOT EXISTS idx_research_team ON research_resources(team_id);
    CREATE INDEX IF NOT EXISTS idx_activity_team ON activity_logs(team_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_password_reset_hash ON password_reset_tokens(token_hash);
    CREATE INDEX IF NOT EXISTS idx_password_reset_user ON password_reset_tokens(user_id);
  `);

  // Safe migration for existing SQLite files created before resource_type / nullable year_published
  const rrCols = await db.all<{ name: string; notnull: number }>(
    'PRAGMA table_info(research_resources)'
  );
  if (!rrCols.some((c) => c.name === 'resource_type')) {
    await db.exec(
      `ALTER TABLE research_resources ADD COLUMN resource_type TEXT NOT NULL DEFAULT 'Research Paper';`
    );
  }
  const yearCol = rrCols.find((c) => c.name === 'year_published');
  if (yearCol && Number(yearCol.notnull) === 1) {
    await db.exec(`
      PRAGMA foreign_keys = OFF;
      CREATE TABLE research_resources_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
        resource_type TEXT NOT NULL DEFAULT 'Research Paper',
        title TEXT NOT NULL,
        url TEXT NOT NULL,
        description TEXT NOT NULL,
        authors TEXT NOT NULL DEFAULT '',
        year_published INTEGER,
        research_gap TEXT NOT NULL DEFAULT '',
        methodology TEXT NOT NULL DEFAULT '',
        dataset TEXT NOT NULL DEFAULT '',
        results TEXT NOT NULL DEFAULT '',
        limitations TEXT NOT NULL DEFAULT '',
        relevance TEXT NOT NULL DEFAULT 'Medium' CHECK(relevance IN ('High', 'Medium', 'Low')),
        tags TEXT NOT NULL DEFAULT '[]',
        status TEXT NOT NULL DEFAULT 'Unselected' CHECK(status IN ('Unselected', 'Need to Read', 'Reading', 'Reviewed')),
        notes TEXT NOT NULL DEFAULT '',
        added_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      INSERT INTO research_resources_new
        (id, team_id, resource_type, title, url, description, authors, year_published, research_gap, methodology, dataset, results, limitations, relevance, tags, status, notes, added_by, reviewed_by, created_at, updated_at)
      SELECT
        id, team_id, COALESCE(resource_type, 'Research Paper'), title, url, description, authors, year_published, research_gap, methodology, dataset, results, limitations, relevance, tags, status, notes, added_by, reviewed_by, created_at, updated_at
      FROM research_resources;
      DROP TABLE research_resources;
      ALTER TABLE research_resources_new RENAME TO research_resources;
      CREATE INDEX IF NOT EXISTS idx_research_team ON research_resources(team_id);
      PRAGMA foreign_keys = ON;
    `);
  }

  return db;
}

/**
 * Executes a callback inside an exclusive write transaction.
 * Local SQLite transactions are serialized through enqueueWrite and both local/remote
 * retry on transient SQLITE_BUSY contention.
 */
export async function withImmediateTransaction<T>(
  db: AppDatabase,
  fn: (tx: QueryRunner) => Promise<T>
): Promise<T> {
  const runTx = async (): Promise<T> => {
    const maxAttempts = 5;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const tx = await db.client.transaction('write');
        const txRunner = createQueryRunner(tx);
        try {
          const result = await fn(txRunner);
          await tx.commit();
          return result;
        } catch (err) {
          try {
            await tx.rollback();
          } catch {
            // ignore rollback error if transaction already closed
          }
          throw err;
        } finally {
          tx.close();
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('SQLITE_BUSY') && attempt < maxAttempts) {
          await new Promise((r) => setTimeout(r, attempt * 20));
          continue;
        }
        throw err;
      }
    }
    throw new Error('Failed to acquire database write lock');
  };

  return db.isLocal ? db.enqueueWrite(runTx) : runTx();
}

export async function logActivity(
  db: QueryRunner,
  teamId: number,
  userId: number | null,
  actionType: string,
  summary: string,
  entityType?: string,
  entityId?: number
): Promise<void> {
  await db.run(
    `INSERT INTO activity_logs (team_id, user_id, action_type, summary, entity_type, entity_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, datetime('now'))`,
    teamId,
    userId,
    actionType,
    summary,
    entityType ?? null,
    entityId ?? null
  );
}
