import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { Database } from 'bun:sqlite';
import type { PlayerPublicDTO } from '../shared/types.ts';

/**
 * Identity + sessions for the duel system.
 * - Passwords: scrypt with per-player random salt ("scrypt$salt$hash").
 * - Sessions: opaque 48-hex tokens stored in the `sessions` table; clients
 *   send `Authorization: Bearer <token>`; the WebSocket uses ?token=...
 */

export const NAME_MIN = 2;
export const NAME_MAX = 24;
export const PASSWORD_MIN = 4;
export const PASSWORD_MAX = 128;

const NAME_RE = /^[A-Za-z0-9](?:[A-Za-z0-9 _.-]*[A-Za-z0-9])?$/;

export interface PlayerRow {
  id: string;
  name: string;
  password_hash: string;
  totp_secret: string | null;
  totp_enabled: number;
  created_at: number;
  last_seen_at: number;
}

export interface Session {
  playerId: string;
  name: string;
}

export function validateName(name: unknown): string | null {
  if (typeof name !== 'string') return 'Name must be a string';
  const trimmed = name.trim();
  if (trimmed.length < NAME_MIN || trimmed.length > NAME_MAX) {
    return `Name must be ${NAME_MIN}-${NAME_MAX} characters`;
  }
  if (!NAME_RE.test(trimmed)) {
    return 'Name may contain letters, numbers, spaces, dots, dashes and underscores';
  }
  return null;
}

export function validatePassword(password: unknown): string | null {
  if (typeof password !== 'string') return 'Password must be a string';
  if (password.length < PASSWORD_MIN || password.length > PASSWORD_MAX) {
    return `Password must be ${PASSWORD_MIN}-${PASSWORD_MAX} characters`;
  }
  return null;
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hash] = parts as [string, string, string];
  const candidate = scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, 'hex');
  if (candidate.length !== expected.length) return false;
  return timingSafeEqual(candidate, expected);
}

export function newToken(): string {
  return randomBytes(24).toString('hex');
}

export function newId(): string {
  return crypto.randomUUID();
}

export function publicPlayer(row: Pick<PlayerRow, 'id' | 'name'>): PlayerPublicDTO {
  return { id: row.id, name: row.name };
}

export function createSession(db: Database, playerId: string): string {
  const token = newToken();
  db.query('INSERT INTO sessions (token, player_id, created_at) VALUES (?, ?, ?)').run(
    token,
    playerId,
    Date.now(),
  );
  // Light housekeeping: drop this player's sessions older than 30 days.
  db.query('DELETE FROM sessions WHERE player_id = ? AND created_at < ?').run(
    playerId,
    Date.now() - 30 * 24 * 60 * 60 * 1000,
  );
  return token;
}

export function resolveSession(db: Database, token: string): Session | null {
  if (!token || token.length > 128) return null;
  const row = db
    .query<{ id: string; name: string }, [string]>(
      `SELECT p.id, p.name FROM sessions s JOIN players p ON p.id = s.player_id WHERE s.token = ?`,
    )
    .get(token);
  if (!row) return null;
  return { playerId: row.id, name: row.name };
}

export function touchLastSeen(db: Database, playerId: string): void {
  db.query('UPDATE players SET last_seen_at = ? WHERE id = ?').run(Date.now(), playerId);
}

/** Extract the bearer token from an Authorization header, or null. */
export function bearerToken(req: Request): string | null {
  const header = req.headers.get('authorization');
  if (!header) return null;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() ?? null;
}
