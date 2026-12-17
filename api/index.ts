import express from 'express';
import { initDatabase } from '../server/db.js';
import { seedIfEmpty } from '../server/seed.js';
import { createApp } from '../server/app.js';

const app = express();
let innerAppPromise: Promise<express.Express> | null = null;

function getInnerApp(): Promise<express.Express> {
  if (!innerAppPromise) {
    innerAppPromise = (async () => {
      const db = await initDatabase();
      await seedIfEmpty(db);
      return createApp(db);
    })().catch((err) => {
      innerAppPromise = null;
      throw err;
    });
  }
  return innerAppPromise;
}

app.use((req, res, next) => {
  getInnerApp()
    .then((innerApp) => innerApp(req, res, next))
    .catch(next);
});

export default app;
