import fs from 'node:fs';
import path from 'node:path';
import { initDatabase } from './db.js';
import { seedIfEmpty } from './seed.js';
import { createApp } from './app.js';

const envPath = path.resolve(process.cwd(), '.env');
if (fs.existsSync(envPath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envPath);
}

const port = Number(process.env.PORT || 3001);

async function start(): Promise<void> {
  const db = await initDatabase(process.env.DB_PATH);
  await seedIfEmpty(db);

  const app = createApp(db);

  app.listen(port, '0.0.0.0', () => {
    const mode = db.isLocal ? 'local SQLite' : 'Turso Cloud libSQL';
    console.log(`ScholarTrack API listening on http://0.0.0.0:${port} (${mode})`);
  });
}

start().catch((err) => {
  console.error('Failed to start ScholarTrack server:', err);
  process.exit(1);
});
