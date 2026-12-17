import { Router } from 'express';
import type { AppDatabase } from '../db.js';
import {
  SESSION_COOKIE_NAME,
  buildResetBaseUrl,
  createPasswordResetToken,
  createSessionToken,
  hashPassword,
  hashResetToken,
  verifyPassword,
} from '../auth.js';
import { withImmediateTransaction } from '../db.js';
import { requireAuth } from '../middleware.js';

export function createAuthRouter(db: AppDatabase): Router {
  const router = Router();

  router.post('/signup', async (req, res) => {
    const { name, email, password, confirmPassword } = req.body ?? {};
    const trimmedName = typeof name === 'string' ? name.trim() : '';
    const trimmedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const rawPassword = typeof password === 'string' ? password : '';

    if (!trimmedName || trimmedName.length < 2) {
      res.status(400).json({ error: 'Name must be at least 2 characters.' });
      return;
    }
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      res.status(400).json({ error: 'A valid email address is required.' });
      return;
    }
    if (rawPassword.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }
    if (confirmPassword !== undefined && confirmPassword !== rawPassword) {
      res.status(400).json({ error: 'Passwords do not match.' });
      return;
    }

    const existing = await db.get('SELECT id FROM users WHERE email = ?', trimmedEmail);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const passwordHash = hashPassword(rawPassword);
    const info = await db.run(
      'INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)',
      trimmedName,
      trimmedEmail,
      passwordHash
    );

    const user = {
      id: Number(info.lastInsertRowid),
      name: trimmedName,
      email: trimmedEmail,
    };

    const token = createSessionToken(user);
    res.cookie(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: req.secure,
      path: '/',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    res.status(201).json({ user, token });
  });

  router.post('/login', async (req, res) => {
    const { email, password } = req.body ?? {};
    const trimmedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const rawPassword = typeof password === 'string' ? password : '';

    if (!trimmedEmail || !rawPassword) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const userRow = await db.get<{
      id: number;
      name: string;
      email: string;
      password_hash: string;
    }>('SELECT id, name, email, password_hash FROM users WHERE email = ?', trimmedEmail);

    if (!userRow || !verifyPassword(rawPassword, userRow.password_hash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const user = { id: Number(userRow.id), name: userRow.name, email: userRow.email };
    const token = createSessionToken(user);
    res.cookie(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: req.secure,
      path: '/',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    res.json({ user, token });
  });

  router.post('/logout', (req, res) => {
    res.clearCookie(SESSION_COOKIE_NAME, { path: '/', secure: req.secure, sameSite: 'lax' });
    res.json({ ok: true });
  });

  router.get('/me', requireAuth(db), (req, res) => {
    res.json({ user: req.user });
  });

  router.post('/forgot-password', async (req, res) => {
    const { email } = req.body ?? {};
    const trimmedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';

    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }

    const userRow = await db.get<{ id: number; name: string; email: string }>(
      'SELECT id, name, email FROM users WHERE email = ?',
      trimmedEmail
    );

    if (userRow) {
      const { rawToken } = await createPasswordResetToken(db, Number(userRow.id), 15);
      const baseUrl = buildResetBaseUrl(
        typeof req.headers.origin === 'string' ? req.headers.origin : undefined,
        req.get('host'),
        req.protocol
      );
      const resetUrl = `${baseUrl}/reset-password/${rawToken}`;

      const hasSmtp = Boolean(process.env.SMTP_HOST && process.env.SMTP_USER);
      if (!hasSmtp) {
        console.log(`[Password Reset] Reset URL for ${userRow.email}: ${resetUrl}`);
      }
    }

    res.json({
      message: 'If an account exists, a reset link has been sent.',
    });
  });

  router.get('/reset-password/:token', async (req, res) => {
    const rawToken = String(req.params.token || '');
    if (!rawToken) {
      res.status(400).json({ valid: false, error: 'Invalid password reset token.' });
      return;
    }

    const tokenHash = hashResetToken(rawToken);
    const row = await db.get<{
      id: number;
      expires_at: string;
      used_at: string | null;
      email: string;
    }>(
      `SELECT prt.id, prt.expires_at, prt.used_at, u.email
       FROM password_reset_tokens prt
       JOIN users u ON u.id = prt.user_id
       WHERE prt.token_hash = ?`,
      tokenHash
    );

    if (!row || row.used_at || row.expires_at <= new Date().toISOString()) {
      res.status(400).json({
        valid: false,
        error: 'This password reset link is invalid, already used, or has expired.',
      });
      return;
    }

    res.json({ valid: true, email: row.email });
  });

  router.post('/reset-password/:token', async (req, res) => {
    const rawToken = String(req.params.token || '');
    const { password } = req.body ?? {};
    const newPassword = typeof password === 'string' ? password : '';

    if (newPassword.length < 6) {
      res.status(400).json({ error: 'New password must be at least 6 characters.' });
      return;
    }

    const tokenHash = hashResetToken(rawToken);
    const nowIso = new Date().toISOString();

    try {
      await withImmediateTransaction(db, async (tx) => {
        const row = await tx.get<{
          id: number;
          user_id: number;
          expires_at: string;
          used_at: string | null;
        }>(
          `SELECT id, user_id, expires_at, used_at
           FROM password_reset_tokens
           WHERE token_hash = ?`,
          tokenHash
        );

        if (!row || row.used_at || row.expires_at <= nowIso) {
          throw Object.assign(
            new Error('This password reset link is invalid, already used, or has expired.'),
            { status: 400 }
          );
        }

        const nextHash = hashPassword(newPassword);
        await tx.run('UPDATE users SET password_hash = ? WHERE id = ?', nextHash, row.user_id);
        await tx.run(
          `UPDATE password_reset_tokens
           SET used_at = ?
           WHERE user_id = ? AND used_at IS NULL`,
          nowIso,
          row.user_id
        );
      });

      res.json({ ok: true, message: 'Password updated successfully.' });
    } catch (err: unknown) {
      const status = (err as { status?: number })?.status ?? 400;
      const message = err instanceof Error ? err.message : 'Unable to reset password.';
      res.status(status).json({ error: message });
    }
  });

  return router;
}
