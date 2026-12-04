import type { Database } from 'bun:sqlite';
import {
  bearerToken,
  createSession,
  hashPassword,
  newId,
  publicPlayer,
  resolveSession,
  touchLastSeen,
  validateName,
  validatePassword,
  verifyPassword,
  type Session,
} from './auth.ts';
import { apiError, jsonResponse, readJsonBody } from './http.ts';
import { friendsOf, type LiveHub } from './live.ts';
import { loadMatch } from './matchStore.ts';
import { generateTotpSecret, otpauthUri, verifyTotp } from './totp.ts';
import {
  START_FEN,
  TEAM_IDS,
  type Color,
  type PlayerPublicDTO,
  type TeamId,
} from '../shared/types.ts';
import type {
  ChatMessageDTO,
  ChallengeDTO,
  ChallengeInfoDTO,
  FriendDTO,
  InboxDTO,
  LiveServerMessage,
  NotificationDTO,
} from '../shared/live.ts';

/**
 * Identity + social routes for the duel system:
 *   /api/v1/auth/*       — register/login (scrypt + optional TOTP 2FA), sessions
 *   /api/v1/friends/*    — friend requests, friend list, direct chat
 *   /api/v1/inbox/*      — notifications (friend requests, duel challenges)
 *   /api/v1/challenges/* — duel challenges (acceptee picks teams on start)
 *
 * Every mutating action pushes LiveServerMessage events through the hub.
 */

export interface SocialContext {
  db: Database;
  live: LiveHub | null;
}

interface PlayerFullRow {
  id: string;
  name: string;
  password_hash: string;
  totp_secret: string | null;
  totp_enabled: number;
  created_at: number;
  last_seen_at: number;
}

type Authed = { ok: true; session: Session } | { ok: false; res: Response };

export function routeSocial(
  ctx: SocialContext,
  req: Request,
  pathname: string,
  method: string,
  url: URL,
): Response | Promise<Response> | null {
  if (!pathname.startsWith('/api/v1/')) return null;
  return handle(ctx, req, pathname, method, url);
}

function handle(
  ctx: SocialContext,
  req: Request,
  pathname: string,
  method: string,
  url: URL,
): Response | Promise<Response> | null {
  const { db } = ctx;

  const auth = (): Authed => {
    const token = bearerToken(req);
    if (!token) {
      return { ok: false, res: apiError(401, 'unauthorized', 'Sign in required') };
    }
    const session = resolveSession(db, token);
    if (!session) {
      return { ok: false, res: apiError(401, 'unauthorized', 'Session expired, sign in again') };
    }
    return { ok: true, session };
  };

  // ---------- auth ----------

  if (pathname === '/api/v1/auth/register') {
    if (method !== 'POST') return notAllowed('POST');
    return authRegister(ctx, req);
  }

  if (pathname === '/api/v1/auth/login') {
    if (method !== 'POST') return notAllowed('POST');
    return authLogin(ctx, req);
  }

  if (pathname === '/api/v1/auth/logout') {
    if (method !== 'POST') return notAllowed('POST');
    const token = bearerToken(req);
    if (token) db.query('DELETE FROM sessions WHERE token = ?').run(token);
    return jsonResponse({ ok: true });
  }

  if (pathname === '/api/v1/auth/me') {
    if (method !== 'GET') return notAllowed('GET');
    const a = auth();
    if (!a.ok) return a.res;
    touchLastSeen(db, a.session.playerId);
    const row = playerRow(db, a.session.playerId);
    return jsonResponse({
      player: { id: a.session.playerId, name: a.session.name },
      totpEnabled: row?.totp_enabled === 1,
    });
  }

  if (pathname === '/api/v1/auth/2fa/setup') {
    if (method !== 'POST') return notAllowed('POST');
    const a = auth();
    if (!a.ok) return a.res;
    const secret = generateTotpSecret();
    db.query('UPDATE players SET totp_secret = ?, totp_enabled = 0 WHERE id = ?').run(
      secret,
      a.session.playerId,
    );
    return jsonResponse({ secret, otpauthUrl: otpauthUri(a.session.name, secret) });
  }

  if (pathname === '/api/v1/auth/2fa/enable') {
    if (method !== 'POST') return notAllowed('POST');
    const a = auth();
    if (!a.ok) return a.res;
    return twoFaToggle(ctx, a.session, req, true);
  }

  if (pathname === '/api/v1/auth/2fa/disable') {
    if (method !== 'POST') return notAllowed('POST');
    const a = auth();
    if (!a.ok) return a.res;
    return twoFaToggle(ctx, a.session, req, false);
  }

  // ---------- friends ----------

  if (pathname === '/api/v1/friends') {
    if (method !== 'GET') return notAllowed('GET');
    const a = auth();
    if (!a.ok) return a.res;
    return jsonResponse({ friends: listFriends(ctx, a.session.playerId) });
  }

  if (pathname === '/api/v1/friends/requests') {
    if (method === 'GET') {
      const a = auth();
      if (!a.ok) return a.res;
      return jsonResponse(listRequests(db, a.session.playerId));
    }
    if (method === 'POST') {
      return sendFriendRequest(ctx, req, auth);
    }
    return notAllowed('GET, POST');
  }

  const requestAction = pathname.match(/^\/api\/v1\/friends\/requests\/([^/]+)\/(accept|decline)$/);
  if (requestAction) {
    if (method !== 'POST') return notAllowed('POST');
    return respondFriendRequest(ctx, req, auth, requestAction[1]!, requestAction[2] as 'accept' | 'decline');
  }

  const friendMessages = pathname.match(/^\/api\/v1\/friends\/([^/]+)\/(messages|read)$/);
  if (friendMessages) {
    const friendId = friendMessages[1]!;
    if (friendMessages[2] === 'messages') {
      if (method === 'GET') return listFriendMessages(ctx, req, auth, friendId, url);
      if (method === 'POST') return sendFriendMessage(ctx, req, auth, friendId);
      return notAllowed('GET, POST');
    }
    if (method !== 'POST') return notAllowed('POST');
    return markFriendRead(ctx, auth, friendId);
  }

  const friendDelete = pathname.match(/^\/api\/v1\/friends\/([^/]+)$/);
  if (friendDelete) {
    if (method !== 'DELETE') return notAllowed('DELETE');
    return unfriend(ctx, auth, friendDelete[1]!);
  }

  // ---------- inbox ----------

  if (pathname === '/api/v1/inbox') {
    if (method !== 'GET') return notAllowed('GET');
    const a = auth();
    if (!a.ok) return a.res;
    return jsonResponse(readInbox(db, a.session.playerId));
  }

  if (pathname === '/api/v1/inbox/read') {
    if (method !== 'POST') return notAllowed('POST');
    return markInboxRead(ctx, req, auth);
  }

  // ---------- challenges ----------

  if (pathname === '/api/v1/challenges') {
    if (method !== 'POST') return notAllowed('POST');
    return createChallenge(ctx, req, auth);
  }

  const challengeRoute = pathname.match(/^\/api\/v1\/challenges\/([^/]+)$/);
  if (challengeRoute) {
    if (method !== 'GET') return notAllowed('GET');
    return getChallenge(ctx, auth, challengeRoute[1]!);
  }

  const challengeAction = pathname.match(/^\/api\/v1\/challenges\/([^/]+)\/(decline|start)$/);
  if (challengeAction) {
    if (method !== 'POST') return notAllowed('POST');
    const id = challengeAction[1]!;
    if (challengeAction[2] === 'decline') return declineChallenge(ctx, auth, id);
    return startChallenge(ctx, req, auth, id);
  }

  return null;
}

// ---------------------------------------------------------------- helpers

function notAllowed(allow: string): Response {
  return apiError(405, 'method_not_allowed', 'Method not allowed', undefined, { Allow: allow });
}

function notify(ctx: SocialContext, playerId: string, message: LiveServerMessage): void {
  ctx.live?.publish(playerId, message);
}

function notifyFriendsOf(ctx: SocialContext, playerId: string, message: LiveServerMessage): void {
  for (const friendId of friendsOf(ctx.db, playerId)) {
    ctx.live?.publish(friendId, message);
  }
}

function areFriends(db: Database, a: string, b: string): boolean {
  const row = db
    .query<{ id: string }, [string, string, string, string]>(
      `SELECT id FROM friendships
       WHERE status = 'accepted'
         AND ((requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?))`,
    )
    .get(a, b, b, a);
  return !!row;
}

const MESSAGE_SELECT = `SELECT m.id, m.sender_id, m.recipient_id, m.body, m.challenge_id,
    c.status AS challenge_status, c.match_id AS challenge_match_id,
    m.created_at, m.read_at
  FROM messages m
  LEFT JOIN challenges c ON c.id = m.challenge_id`;

interface MessageJoinRow {
  id: string;
  sender_id: string;
  recipient_id: string;
  body: string;
  challenge_id: string | null;
  challenge_status: string | null;
  challenge_match_id: string | null;
  created_at: number;
  read_at: number | null;
}

function chatMessageFromRow(row: MessageJoinRow): ChatMessageDTO {
  const base: ChatMessageDTO = {
    id: row.id,
    senderId: row.sender_id,
    recipientId: row.recipient_id,
    body: row.body,
    challenge: null,
    createdAt: row.created_at,
    readAt: row.read_at,
  };
  if (row.challenge_id && row.challenge_status) {
    base.challenge = {
      id: row.challenge_id,
      status: row.challenge_status as ChallengeInfoDTO['status'],
      matchId: row.challenge_match_id,
    };
  }
  return base;
}

function playerRow(db: Database, id: string): PlayerFullRow | null {
  return (
    db
      .query<PlayerFullRow, [string]>(
        `SELECT id, name, password_hash, totp_secret, totp_enabled, created_at, last_seen_at
         FROM players WHERE id = ?`,
      )
      .get(id) ?? null
  );
}

function challengeDto(
  db: Database,
  row: { id: string; from_id: string; to_id: string; status: string; match_id: string | null; created_at: number; updated_at: number },
): ChallengeDTO | null {
  const from = db.query<{ id: string; name: string }, [string]>('SELECT id, name FROM players WHERE id = ?').get(row.from_id);
  const to = db.query<{ id: string; name: string }, [string]>('SELECT id, name FROM players WHERE id = ?').get(row.to_id);
  if (!from || !to) return null;
  return {
    id: row.id,
    from: { id: from.id, name: from.name },
    to: { id: to.id, name: to.name },
    status: row.status as ChallengeDTO['status'],
    matchId: row.match_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// ---------------------------------------------------------------- auth

function authRegister(ctx: SocialContext, req: Request): Promise<Response> {
  return (async () => {
    const parsed = await readJsonBody(req);
    if (!parsed.ok) return parsed.res;
    const { db } = ctx;
    const fields: Record<string, string> = {};

    const nameErr = validateName(parsed.data.name);
    if (nameErr) fields.name = nameErr;
    const pwErr = validatePassword(parsed.data.password);
    if (pwErr) fields.password = pwErr;
    if (Object.keys(fields).length > 0) {
      return apiError(400, 'bad_request', 'Validation failed', fields);
    }

    const name = (parsed.data.name as string).trim();
    const id = newId();
    const now = Date.now();

    try {
      db.query(
        `INSERT INTO players (id, name, password_hash, totp_secret, totp_enabled, created_at, last_seen_at)
         VALUES (?, ?, ?, NULL, 0, ?, ?)`,
      ).run(id, name, hashPassword(parsed.data.password as string), now, now);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('UNIQUE')) {
        return apiError(409, 'conflict', 'This name is already taken', {
          name: 'Name already in use — pick another',
        });
      }
      return apiError(500, 'internal', 'Internal error');
    }

    const token = createSession(db, id);
    return jsonResponse({ player: { id, name }, token, totpEnabled: false }, 201);
  })();
}

function authLogin(ctx: SocialContext, req: Request): Promise<Response> {
  return (async () => {
    const parsed = await readJsonBody(req);
    if (!parsed.ok) return parsed.res;
    const { db } = ctx;
    const body = parsed.data;

    if (typeof body.name !== 'string' || typeof body.password !== 'string') {
      return apiError(400, 'bad_request', 'Name and password are required');
    }

    const row = db
      .query<PlayerFullRow, [string]>('SELECT * FROM players WHERE name = ?')
      .get(body.name.trim());
    if (!row || !verifyPassword(body.password, row.password_hash)) {
      return apiError(401, 'unauthorized', 'Wrong name or password');
    }

    if (row.totp_enabled === 1) {
      const code = typeof body.totpCode === 'string' ? body.totpCode : '';
      if (!code.trim()) {
        return apiError(401, 'totp_required', 'Enter your 6-digit authenticator code');
      }
      if (!row.totp_secret || !verifyTotp(row.totp_secret, code)) {
        return apiError(401, 'unauthorized', 'Invalid 2FA code');
      }
    }

    const token = createSession(db, row.id);
    touchLastSeen(db, row.id);
    return jsonResponse({
      player: publicPlayer(row),
      token,
      totpEnabled: row.totp_enabled === 1,
    });
  })();
}

function twoFaToggle(
  ctx: SocialContext,
  session: Session,
  req: Request,
  enable: boolean,
): Promise<Response> {
  return (async () => {
    const parsed = await readJsonBody(req);
    if (!parsed.ok) return parsed.res;
    const { db } = ctx;
    const row = playerRow(db, session.playerId);
    if (!row) return apiError(404, 'not_found', 'Player not found');

    const code = typeof parsed.data.code === 'string' ? parsed.data.code : '';

    if (enable) {
      if (!row.totp_secret) {
        return apiError(400, 'bad_request', 'Request a 2FA secret first (setup)');
      }
      if (!verifyTotp(row.totp_secret, code)) {
        return apiError(400, 'bad_request', 'Invalid code', { code: 'Check your authenticator' });
      }
      db.query('UPDATE players SET totp_enabled = 1 WHERE id = ?').run(session.playerId);
      return jsonResponse({ totpEnabled: true });
    }

    if (row.totp_enabled === 1) {
      if (!row.totp_secret || !verifyTotp(row.totp_secret, code)) {
        return apiError(400, 'bad_request', 'Invalid code', { code: 'Check your authenticator' });
      }
    }
    db.query('UPDATE players SET totp_secret = NULL, totp_enabled = 0 WHERE id = ?').run(
      session.playerId,
    );
    return jsonResponse({ totpEnabled: false });
  })();
}

// ---------------------------------------------------------------- friends

function listFriends(ctx: SocialContext, playerId: string): FriendDTO[] {
  const rows = ctx.db
    .query<{
      id: string;
      name: string;
      last_seen_at: number;
      unread: number;
    }, [string, string, string, string]>(
      `SELECT p.id, p.name, p.last_seen_at,
              (SELECT COUNT(*) FROM messages mm
                WHERE mm.sender_id = p.id AND mm.recipient_id = ? AND mm.read_at IS NULL) AS unread
       FROM friendships f
       JOIN players p ON p.id = (CASE WHEN f.requester_id = ? THEN f.addressee_id ELSE f.requester_id END)
       WHERE f.status = 'accepted' AND (f.requester_id = ? OR f.addressee_id = ?)
       ORDER BY p.name ASC`,
    )
    .all(playerId, playerId, playerId, playerId);

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    online: ctx.live?.isOnline(r.id) ?? false,
    lastSeenAt: r.last_seen_at,
    unread: r.unread,
  }));
}

function listRequests(
  db: Database,
  playerId: string,
): {
  incoming: Array<{ id: string; from: PlayerPublicDTO; createdAt: number }>;
  outgoing: Array<{ id: string; to: PlayerPublicDTO; createdAt: number }>;
} {
  const incoming = db
    .query<{ id: string; pid: string; pname: string; created_at: number }, [string]>(
      `SELECT f.id, p.id AS pid, p.name AS pname, f.created_at
       FROM friendships f JOIN players p ON p.id = f.requester_id
       WHERE f.status = 'pending' AND f.addressee_id = ?
       ORDER BY f.created_at ASC`,
    )
    .all(playerId);
  const outgoing = db
    .query<{ id: string; pid: string; pname: string; created_at: number }, [string]>(
      `SELECT f.id, p.id AS pid, p.name AS pname, f.created_at
       FROM friendships f JOIN players p ON p.id = f.addressee_id
       WHERE f.status = 'pending' AND f.requester_id = ?
       ORDER BY f.created_at ASC`,
    )
    .all(playerId);

  return {
    incoming: incoming.map((r) => ({
      id: r.id,
      from: { id: r.pid, name: r.pname },
      createdAt: r.created_at,
    })),
    outgoing: outgoing.map((r) => ({
      id: r.id,
      to: { id: r.pid, name: r.pname },
      createdAt: r.created_at,
    })),
  };
}

function sendFriendRequest(
  ctx: SocialContext,
  req: Request,
  auth: () => Authed,
): Promise<Response> {
  return (async () => {
    const parsed = await readJsonBody(req);
    if (!parsed.ok) return parsed.res;
    const { db, live } = ctx;

    const a = auth();
    if (!a.ok) return a.res;
    const me = a.session.playerId;

    const nameErr = validateName(parsed.data.name);
    if (nameErr) return apiError(400, 'bad_request', 'Validation failed', { name: nameErr });
    const name = (parsed.data.name as string).trim();

    const target = db
      .query<{ id: string; name: string }, [string]>('SELECT id, name FROM players WHERE name = ?')
      .get(name);
    if (!target) {
      return apiError(404, 'not_found', 'No player with that name — check the spelling');
    }
    if (target.id === me) {
      return apiError(400, 'bad_request', 'You cannot add yourself');
    }

    const existing = db
      .query<{ id: string; status: string }, [string, string, string, string]>(
        `SELECT id, status FROM friendships
         WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)`,
      )
      .get(me, target.id, target.id, me);

    if (existing?.status === 'accepted') {
      return apiError(409, 'conflict', 'You are already friends');
    }
    if (existing?.status === 'pending') {
      return jsonResponse({ already: true, requestId: existing.id, name: target.name }, 200);
    }

    const requestId = newId();
    const now = Date.now();
    db.query(
      `INSERT INTO friendships (id, requester_id, addressee_id, status, created_at)
       VALUES (?, ?, ?, 'pending', ?)`,
    ).run(requestId, me, target.id, now);
    db.query(
      `INSERT INTO notifications (id, player_id, kind, payload, ref_id, created_at)
       VALUES (?, ?, 'friend_request', ?, ?, ?)`,
    ).run(
      newId(),
      target.id,
      JSON.stringify({ requestId, fromId: me, fromName: a.session.name }),
      requestId,
      now,
    );

    live?.publish(target.id, { type: 'inbox' });
    live?.publish(target.id, { type: 'friends' });
    return jsonResponse({ requestId, name: target.name }, 201);
  })();
}

function respondFriendRequest(
  ctx: SocialContext,
  req: Request,
  auth: () => Authed,
  requestId: string,
  action: 'accept' | 'decline',
): Response {
  const { db, live } = ctx;
  const a = auth();
  if (!a.ok) return a.res;
  const me = a.session.playerId;

  const row = db
    .query<{ id: string; requester_id: string; addressee_id: string; status: string }, [string]>(
      'SELECT id, requester_id, addressee_id, status FROM friendships WHERE id = ?',
    )
    .get(requestId);
  if (!row) return apiError(404, 'not_found', 'Friend request not found');
  if (row.addressee_id !== me) return apiError(403, 'forbidden', 'This request is not yours');
  if (row.status !== 'pending') return apiError(409, 'conflict', 'Request already handled');

  const requester = db
    .query<{ id: string; name: string }, [string]>('SELECT id, name FROM players WHERE id = ?')
    .get(row.requester_id);
  if (!requester) return apiError(404, 'not_found', 'Player not found');

  const now = Date.now();
  if (action === 'accept') {
    db.query(`UPDATE friendships SET status = 'accepted', responded_at = ? WHERE id = ?`).run(
      now,
      requestId,
    );
  } else {
    db.query('DELETE FROM friendships WHERE id = ?').run(requestId);
  }

  // The friend-request notification the recipient acted on is now handled.
  db.query('UPDATE notifications SET read_at = ? WHERE ref_id = ? AND player_id = ? AND read_at IS NULL').run(
    now,
    requestId,
    me,
  );

  const friendsMsg: LiveServerMessage = { type: 'friends' };
  live?.publish(me, friendsMsg);
  live?.publish(row.requester_id, friendsMsg);
  return jsonResponse(action === 'accept' ? { friend: requester } : { ok: true });
}

const MESSAGE_LIMIT = 300;

function listFriendMessages(
  ctx: SocialContext,
  req: Request,
  auth: () => Authed,
  friendId: string,
  url: URL,
): Response {
  const { db } = ctx;
  const a = auth();
  if (!a.ok) return a.res;
  const me = a.session.playerId;

  const friend = db.query<{ id: string; name: string }, [string]>('SELECT id, name FROM players WHERE id = ?').get(friendId);
  if (!friend) return apiError(404, 'not_found', 'Player not found');
  if (!areFriends(db, me, friendId)) {
    return apiError(403, 'forbidden', 'You can only chat with accepted friends');
  }

  const afterRaw = Number(url.searchParams.get('after') ?? '0');
  const after = Number.isFinite(afterRaw) && afterRaw >= 0 ? afterRaw : 0;

  const rows = db
    .query<MessageJoinRow, [string, string, string, string, number]>(
      `${MESSAGE_SELECT}
       WHERE ((m.sender_id = ? AND m.recipient_id = ?) OR (m.sender_id = ? AND m.recipient_id = ?))
         AND m.created_at > ?
       ORDER BY m.created_at ASC, m.rowid ASC LIMIT ${MESSAGE_LIMIT}`,
    )
    .all(me, friendId, friendId, me, after);

  return jsonResponse({ messages: rows.map(chatMessageFromRow) });
}

function sendFriendMessage(
  ctx: SocialContext,
  req: Request,
  auth: () => Authed,
  friendId: string,
): Promise<Response> {
  return (async () => {
    const parsed = await readJsonBody(req);
    if (!parsed.ok) return parsed.res;
    const { db, live } = ctx;

    const a = auth();
    if (!a.ok) return a.res;
    const me = a.session.playerId;

    const friend = db
      .query<{ id: string; name: string }, [string]>('SELECT id, name FROM players WHERE id = ?')
      .get(friendId);
    if (!friend) return apiError(404, 'not_found', 'Player not found');
    if (!areFriends(db, me, friendId)) {
      return apiError(403, 'forbidden', 'You can only chat with accepted friends');
    }

    const rawBody = typeof parsed.data.body === 'string' ? parsed.data.body.trim() : '';
    if (rawBody.length < 1 || rawBody.length > 1000) {
      return apiError(400, 'bad_request', 'Validation failed', {
        body: 'Message must be 1-1000 characters',
      });
    }

    const id = newId();
    const now = Date.now();
    db.query(
      `INSERT INTO messages (id, sender_id, recipient_id, body, challenge_id, created_at, read_at)
       VALUES (?, ?, ?, ?, NULL, ?, NULL)`,
    ).run(id, me, friendId, rawBody, now);

    const message: ChatMessageDTO = {
      id,
      senderId: me,
      recipientId: friendId,
      body: rawBody,
      challenge: null,
      createdAt: now,
      readAt: null,
    };
    const chatMsg: LiveServerMessage = { type: 'chat', message };
    live?.publish(me, chatMsg);
    live?.publish(friendId, chatMsg);

    return jsonResponse({ message }, 201);
  })();
}

function markFriendRead(ctx: SocialContext, auth: () => Authed, friendId: string): Response {
  const { db } = ctx;
  const a = auth();
  if (!a.ok) return a.res;
  db.query(
    'UPDATE messages SET read_at = ? WHERE recipient_id = ? AND sender_id = ? AND read_at IS NULL',
  ).run(Date.now(), a.session.playerId, friendId);
  return jsonResponse({ ok: true });
}

function unfriend(ctx: SocialContext, auth: () => Authed, friendId: string): Response {
  const { db, live } = ctx;
  const a = auth();
  if (!a.ok) return a.res;
  const me = a.session.playerId;

  const deleted = db
    .query(
      `DELETE FROM friendships
       WHERE status = 'accepted' AND ((requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?))`,
    )
    .run(me, friendId, friendId, me);
  if (deleted.changes === 0) {
    return apiError(404, 'not_found', 'You are not friends with this player');
  }
  // Pending invitations between the pair are cleaned up too.
  db
    .query(
      `DELETE FROM friendships
       WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)`,
    )
    .run(me, friendId, friendId, me);

  const friendsMsg: LiveServerMessage = { type: 'friends' };
  live?.publish(me, friendsMsg);
  live?.publish(friendId, friendsMsg);
  return jsonResponse({ ok: true });
}

// ---------------------------------------------------------------- inbox

function readInbox(db: Database, playerId: string): InboxDTO {
  const rows = db
    .query<{ id: string; kind: string; payload: string; created_at: number; read_at: number | null }, [string]>(
      `SELECT id, kind, payload, created_at, read_at FROM notifications
       WHERE player_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 50`,
    )
    .all(playerId);

  const notifications: NotificationDTO[] = rows.map((r) => ({
    id: r.id,
    kind: r.kind as NotificationDTO['kind'],
    payload: safeParse(r.payload),
    createdAt: r.created_at,
    readAt: r.read_at,
  }));

  const unread = db
    .query<{ c: number }, [string]>('SELECT COUNT(*) AS c FROM notifications WHERE player_id = ? AND read_at IS NULL')
    .get(playerId);

  return { notifications, unreadCount: unread?.c ?? 0 };
}

function safeParse(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function markInboxRead(ctx: SocialContext, req: Request, auth: () => Authed): Promise<Response> {
  return (async () => {
    const parsed = await readJsonBody(req);
    if (!parsed.ok) return parsed.res;
    const { db } = ctx;

    const a = auth();
    if (!a.ok) return a.res;
    const me = a.session.playerId;
    const now = Date.now();

    if (parsed.data.all === true) {
      db.query('UPDATE notifications SET read_at = ? WHERE player_id = ? AND read_at IS NULL').run(now, me);
    } else if (Array.isArray(parsed.data.ids)) {
      const ids = parsed.data.ids.filter((v): v is string => typeof v === 'string').slice(0, 100);
      for (const id of ids) {
        db.query('UPDATE notifications SET read_at = ? WHERE player_id = ? AND id = ? AND read_at IS NULL').run(
          now,
          me,
          id,
        );
      }
    } else {
      return apiError(400, 'bad_request', 'Provide ids[] or all: true');
    }

    const unread = db
      .query<{ c: number }, [string]>('SELECT COUNT(*) AS c FROM notifications WHERE player_id = ? AND read_at IS NULL')
      .get(me);
    return jsonResponse({ unreadCount: unread?.c ?? 0 });
  })();
}

// ---------------------------------------------------------------- challenges

function createChallenge(ctx: SocialContext, req: Request, auth: () => Authed): Promise<Response> {
  return (async () => {
    const parsed = await readJsonBody(req);
    if (!parsed.ok) return parsed.res;
    const { db, live } = ctx;

    const a = auth();
    if (!a.ok) return a.res;
    const me = a.session.playerId;

    const toId = typeof parsed.data.toId === 'string' ? parsed.data.toId : '';
    if (!toId) {
      return apiError(400, 'bad_request', 'Validation failed', { toId: 'Required' });
    }

    const target = db.query<{ id: string; name: string }, [string]>('SELECT id, name FROM players WHERE id = ?').get(toId);
    if (!target) return apiError(404, 'not_found', 'Player not found');
    if (target.id === me) return apiError(400, 'bad_request', 'You cannot challenge yourself');
    if (!areFriends(db, me, target.id)) {
      return apiError(403, 'forbidden', 'You can only challenge accepted friends');
    }

    const pending = db
      .query<{ id: string }, [string, string, string, string]>(
        `SELECT id FROM challenges WHERE status = 'pending' AND ((from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?))`,
      )
      .get(me, target.id, target.id, me);
    if (pending) {
      return apiError(409, 'conflict', 'A challenge between you is already pending');
    }

    const challengeId = newId();
    const messageId = newId();
    const now = Date.now();

    const created = db.transaction((): ChallengeDTO => {
      db.query(
        `INSERT INTO challenges (id, from_id, to_id, status, match_id, created_at, updated_at)
         VALUES (?, ?, ?, 'pending', NULL, ?, ?)`,
      ).run(challengeId, me, target.id, now, now);
      db.query(
        `INSERT INTO messages (id, sender_id, recipient_id, body, challenge_id, created_at, read_at)
         VALUES (?, ?, ?, 'Duel challenge', ?, ?, NULL)`,
      ).run(messageId, me, target.id, challengeId, now);
      return {
        id: challengeId,
        from: { id: me, name: a.session.name },
        to: { id: target.id, name: target.name },
        status: 'pending',
        matchId: null,
        createdAt: now,
        updatedAt: now,
      };
    }).immediate();

    db.query(
      `INSERT INTO notifications (id, player_id, kind, payload, ref_id, created_at)
       VALUES (?, ?, 'duel_challenge', ?, ?, ?)`,
    ).run(
      newId(),
      target.id,
      JSON.stringify({ challengeId, fromId: me, fromName: a.session.name }),
      challengeId,
      now,
    );

    const challengeMsg: LiveServerMessage = { type: 'challenge', challenge: created };
    live?.publish(me, challengeMsg);
    live?.publish(target.id, challengeMsg);
    const chatMsg: LiveServerMessage = {
      type: 'chat',
      message: {
        id: messageId,
        senderId: me,
        recipientId: target.id,
        body: 'Duel challenge',
        challenge: { id: challengeId, status: 'pending', matchId: null },
        createdAt: now,
        readAt: null,
      },
    };
    live?.publish(me, chatMsg);
    live?.publish(target.id, chatMsg);
    live?.publish(target.id, { type: 'inbox' });

    return jsonResponse({ challenge: created }, 201);
  })();
}

function getChallenge(ctx: SocialContext, auth: () => Authed, id: string): Response {
  const { db } = ctx;
  const a = auth();
  if (!a.ok) return a.res;

  const row = db
    .query<{ id: string; from_id: string; to_id: string; status: string; match_id: string | null; created_at: number; updated_at: number }, [string]>(
      'SELECT * FROM challenges WHERE id = ?',
    )
    .get(id);
  if (!row) return apiError(404, 'not_found', 'Challenge not found');
  if (row.from_id !== a.session.playerId && row.to_id !== a.session.playerId) {
    return apiError(404, 'not_found', 'Challenge not found');
  }
  const dto = challengeDto(db, row);
  if (!dto) return apiError(404, 'not_found', 'Challenge not found');
  return jsonResponse({ challenge: dto });
}

function declineChallenge(ctx: SocialContext, auth: () => Authed, id: string): Response {
  const { db, live } = ctx;
  const a = auth();
  if (!a.ok) return a.res;
  const me = a.session.playerId;

  const row = db
    .query<{ id: string; from_id: string; to_id: string; status: string; match_id: string | null; created_at: number; updated_at: number }, [string]>(
      'SELECT * FROM challenges WHERE id = ?',
    )
    .get(id);
  if (!row) return apiError(404, 'not_found', 'Challenge not found');
  if (row.to_id !== me) return apiError(403, 'forbidden', 'Only the challenged player can decline');
  if (row.status !== 'pending') return apiError(409, 'conflict', 'Challenge already handled');

  const now = Date.now();
  db.query(`UPDATE challenges SET status = 'declined', updated_at = ? WHERE id = ?`).run(now, id);
  db.query('UPDATE notifications SET read_at = ? WHERE ref_id = ? AND player_id = ? AND read_at IS NULL').run(
    now,
    id,
    me,
  );

  const dto = challengeDto(db, { ...row, status: 'declined', updated_at: now });
  if (dto) {
    const msg: LiveServerMessage = { type: 'challenge', challenge: dto };
    live?.publish(row.from_id, msg);
    live?.publish(row.to_id, msg);
  }
  return jsonResponse({ challenge: dto });
}

function startChallenge(ctx: SocialContext, req: Request, auth: () => Authed, id: string): Promise<Response> {
  return (async () => {
    const parsed = await readJsonBody(req);
    if (!parsed.ok) return parsed.res;
    const { db, live } = ctx;

    const a = auth();
    if (!a.ok) return a.res;
    const me = a.session.playerId;

    const row = db
      .query<{ id: string; from_id: string; to_id: string; status: string; match_id: string | null; created_at: number; updated_at: number }, [string]>(
        'SELECT * FROM challenges WHERE id = ?',
      )
      .get(id);
    if (!row) return apiError(404, 'not_found', 'Challenge not found');
    if (row.to_id !== me) {
      return apiError(403, 'forbidden', 'Only the challenged player picks the teams');
    }
    if (row.status === 'declined') return apiError(409, 'conflict', 'Challenge was declined');
    if (row.match_id) return apiError(409, 'conflict', 'Match already created for this challenge');

    const fields: Record<string, string> = {};
    if (typeof parsed.data.whiteTeam !== 'string' || !TEAM_IDS.includes(parsed.data.whiteTeam as TeamId)) {
      fields.whiteTeam = 'Invalid team id';
    }
    if (typeof parsed.data.blackTeam !== 'string' || !TEAM_IDS.includes(parsed.data.blackTeam as TeamId)) {
      fields.blackTeam = 'Invalid team id';
    }
    if (parsed.data.myColor !== 'w' && parsed.data.myColor !== 'b') {
      fields.myColor = 'myColor must be w or b';
    }
    if (Object.keys(fields).length > 0) {
      return apiError(400, 'bad_request', 'Validation failed', fields);
    }

    const whiteTeam = parsed.data.whiteTeam as TeamId;
    const blackTeam = parsed.data.blackTeam as TeamId;
    const myColor = parsed.data.myColor as Color;
    const whitePlayerId = myColor === 'w' ? me : row.from_id;
    const blackPlayerId = myColor === 'w' ? row.from_id : me;
    const matchId = newId();
    const now = Date.now();

    db.transaction(() => {
      db.query(
        `INSERT INTO matches (id, white_team, black_team, mode, bot_color, bot_level, white_player, black_player, status, winner, fen, ply, created_at, updated_at)
         VALUES (?, ?, ?, 'online', NULL, NULL, ?, ?, 'active', NULL, ?, 0, ?, ?)`,
      ).run(matchId, whiteTeam, blackTeam, whitePlayerId, blackPlayerId, START_FEN, now, now);
      db.query(`UPDATE challenges SET status = 'accepted', match_id = ?, updated_at = ? WHERE id = ?`).run(
        matchId,
        now,
        id,
      );
    }).immediate();

    const match = loadMatch(db, matchId);
    const dto = challengeDto(db, { ...row, status: 'accepted', match_id: matchId, updated_at: now });
    if (!match || !dto) return apiError(500, 'internal', 'Internal error');

    const challengeMsg: LiveServerMessage = { type: 'challenge', challenge: dto };
    live?.publish(row.from_id, challengeMsg);
    live?.publish(row.to_id, challengeMsg);
    const matchMsg: LiveServerMessage = { type: 'match', match };
    live?.publish(whitePlayerId, matchMsg);
    live?.publish(blackPlayerId, matchMsg);

    return jsonResponse({ match, challenge: dto }, 201);
  })();
}
