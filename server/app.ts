import express, { type NextFunction, type Request, type Response } from 'express';
import cookieParser from 'cookie-parser';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { AppDatabase } from './db.js';
import { createAuthRouter } from './routes/auth.js';
import { createTeamsRouter } from './routes/teams.js';
import { createWorkspaceRouter } from './routes/workspace.js';
import { createResearchRouter } from './routes/research.js';
import { createMentorRouter } from './routes/mentor.js';
import { createTransferRouter } from './routes/transfer.js';
import { createAssistantRouter } from './routes/assistant.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function createApp(db: AppDatabase): express.Express {
  const app = express();
  app.set('trust proxy', 1);

  app.use(express.json({ limit: '10mb' }));
  app.use(cookieParser());

  app.get('/api/health', async (_req, res) => {
    try {
      await db.get('SELECT 1 AS ok');
      res.json({ ok: true, mode: db.isLocal ? 'local' : 'turso' });
    } catch {
      res.status(503).json({ ok: false });
    }
  });

  app.use('/api/auth', createAuthRouter(db));
  app.use('/api', createTeamsRouter(db));
  app.use('/api', createWorkspaceRouter(db));
  app.use('/api', createResearchRouter(db));
  app.use('/api', createMentorRouter(db));
  app.use('/api', createTransferRouter(db));
  app.use('/api', createAssistantRouter(db));

  // Serve built frontend in production if available
  const clientDist = path.resolve(__dirname, '../dist/client');
  if (fs.existsSync(path.join(clientDist, 'index.html'))) {
    app.use(express.static(clientDist));
    app.get(/^(?!\/api).*/, (_req, res) => {
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('Unhandled API error:', err);
    if (res.headersSent) return;
    res.status(500).json({ error: 'Internal server error.' });
  });

  return app;
}
