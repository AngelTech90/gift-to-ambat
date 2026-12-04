import { describe, expect, test } from 'bun:test';
import type { Database } from 'bun:sqlite';
import { LATEST_SCHEMA_VERSION, openDb } from '../src/server/db.ts';
import { createFetchHandler } from '../src/server/app.ts';
import { createLiveHub } from '../src/server/live.ts';
import { currentTotpCode } from '../src/server/totp.ts';
import type { LiveServerMessage } from '../src/shared/live.ts';
import { START_FEN, type MatchDTO } from '../src/shared/types.ts';

/**
 * Multiplayer expansion spec: identity (name+password+optional 2FA),
 * friend requests, chat, inbox notifications, duel challenges, turn
 * ownership on online matches, and the live WebSocket channel.
 */

interface TestApp {
  db: Database;
  fetch: (req: Request, server?: unknown) => Promise<Response | undefined>;
}

function makeApp(withLive = false): TestApp & { port?: number | undefined; close?: (() => void) | undefined } {
  const db = openDb(':memory:');
  const live = withLive ? createLiveHub(db) : null;
  const handler = createFetchHandler(db, joinPublic(), live);
  let server: ReturnType<typeof Bun.serve> | null = null;
  if (withLive && live) {
    server = Bun.serve({
      port: 0,
      fetch: handler,
      websocket: { ...live.websocket, idleTimeout: 90 },
    });
  }
  const fetch = (req: Request) => handler(req, server ?? undefined) as Promise<Response | undefined>;
  return {
    db,
    fetch,
    port: server?.port,
    close: server ? () => server!.stop(true) : undefined,
  };
}

function joinPublic(): string {
  // Tests only hit /api routes; public dir is irrelevant but must exist.
  return process.cwd() + '/public';
}

async function reqJson(
  app: TestApp,
  method: string,
  path: string,
  body?: unknown,
  token?: string,
): Promise<{ status: number; data: any }> {
  const init: RequestInit = { method };
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers['Authorization'] = `Bearer ${token}`;
  init.headers = headers;
  if (body !== undefined) init.body = JSON.stringify(body);
  const res = await app.fetch(new Request(`http://localhost${path}`, init));
  if (!res) throw new Error('no response');
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

async function register(app: TestApp, name: string, password = 'pass-123'): Promise<{ id: string; token: string; name: string }> {
  const res = await reqJson(app, 'POST', '/api/v1/auth/register', { name, password });
  expect(res.status).toBe(201);
  return { id: res.data.player.id, token: res.data.token, name: res.data.player.name };
}

async function makeFriends(
  app: TestApp,
  a: { id: string; token: string; name: string },
  b: { id: string; token: string; name: string },
): Promise<void> {
  const req = await reqJson(app, 'POST', '/api/v1/friends/requests', { name: b.name }, a.token);
  expect(req.status).toBe(201);
  const inbox = await reqJson(app, 'GET', '/api/v1/inbox', undefined, b.token);
  const notification = inbox.data.notifications.find(
    (n: any) => n.kind === 'friend_request' && n.payload.requestId === req.data.requestId,
  );
  expect(notification).toBeDefined();
  const accepted = await reqJson(app, 'POST', `/api/v1/friends/requests/${req.data.requestId}/accept`, undefined, b.token);
  expect(accepted.status).toBe(200);
}

/** WS client wrapper that buffers every message from creation (race-safe). */
interface WsClient {
  ws: WebSocket;
  messages: LiveServerMessage[];
  waitFor(predicate: (msg: LiveServerMessage) => boolean, timeoutMs?: number): Promise<LiveServerMessage>;
}

function openWs(port: number, token: string): Promise<WsClient> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://localhost:${port}/api/v1/ws?token=${encodeURIComponent(token)}`);
    const messages: LiveServerMessage[] = [];
    const waiters: Array<{ predicate: (m: LiveServerMessage) => boolean; resolve: (m: LiveServerMessage) => void }> = [];

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(String(event.data)) as LiveServerMessage;
        messages.push(msg);
        for (let i = 0; i < waiters.length; i++) {
          if (waiters[i]!.predicate(msg)) {
            const waiter = waiters.splice(i, 1)[0]!;
            waiter.resolve(msg);
            break;
          }
        }
      } catch {
        // ignore malformed frames
      }
    };

    const timer = setTimeout(() => reject(new Error('ws open timeout')), 4000);
    ws.onopen = () => {
      clearTimeout(timer);
      resolve({
        ws,
        messages,
        waitFor(predicate, timeoutMs = 4000) {
          const found = messages.find(predicate);
          if (found) return Promise.resolve(found);
          return new Promise((res, rej) => {
            const t = setTimeout(() => rej(new Error('timeout waiting for ws message')), timeoutMs);
            waiters.push({
              predicate: (m) => {
                if (predicate(m)) {
                  clearTimeout(t);
                  return true;
                }
                return false;
              },
              resolve: res,
            });
          });
        },
      });
    };
    ws.onerror = () => {
      clearTimeout(timer);
      reject(new Error('ws open error'));
    };
  });
}

describe('MULTIPLAYER: identity + auth', () => {
  test('register creates unique case-insensitive names; duplicate returns 409 conflict', async () => {
    const app = makeApp();
    const a = await register(app, 'Mario');
    expect(a.name).toBe('Mario');

    const dup = await reqJson(app, 'POST', '/api/v1/auth/register', { name: 'mario', password: 'x123' });
    expect(dup.status).toBe(409);
    expect(dup.data.code).toBe('conflict');

    const bad = await reqJson(app, 'POST', '/api/v1/auth/register', { name: 'x', password: 'x123' });
    expect(bad.status).toBe(400);
    expect(bad.data.fields?.name).toBeDefined();
    app.close?.();
  });

  test('login requires the password; me reflects the session; logout invalidates the token', async () => {
    const app = makeApp();
    const a = await register(app, 'Luigi', 'secret-pw');

    const wrong = await reqJson(app, 'POST', '/api/v1/auth/login', { name: 'luigi', password: 'nope' });
    expect(wrong.status).toBe(401);

    const login = await reqJson(app, 'POST', '/api/v1/auth/login', { name: 'LUIGI', password: 'secret-pw' });
    expect(login.status).toBe(200);
    expect(login.data.player.id).toBe(a.id);
    expect(login.data.token).not.toBe(a.token);

    const me = await reqJson(app, 'GET', '/api/v1/auth/me', undefined, login.data.token);
    expect(me.status).toBe(200);
    expect(me.data.player.name).toBe('Luigi');

    const noAuth = await reqJson(app, 'GET', '/api/v1/auth/me');
    expect(noAuth.status).toBe(401);

    await reqJson(app, 'POST', '/api/v1/auth/logout', undefined, login.data.token);
    const afterLogout = await reqJson(app, 'GET', '/api/v1/auth/me', undefined, login.data.token);
    expect(afterLogout.status).toBe(401);
    app.close?.();
  });

  test('optional 2FA: setup -> enable -> login demands code -> code works -> disable', async () => {
    const app = makeApp();
    const a = await register(app, 'Zelda', 'pw-1234');

    const setup = await reqJson(app, 'POST', '/api/v1/auth/2fa/setup', undefined, a.token);
    expect(setup.status).toBe(200);
    expect(setup.data.secret).toBeDefined();
    expect(setup.data.otpauthUrl).toContain('otpauth://totp/');

    const badEnable = await reqJson(app, 'POST', '/api/v1/auth/2fa/enable', { code: '000000' }, a.token);
    expect(badEnable.status).toBe(400);

    const code = currentTotpCode(setup.data.secret);
    const enable = await reqJson(app, 'POST', '/api/v1/auth/2fa/enable', { code }, a.token);
    expect(enable.status).toBe(200);
    expect(enable.data.totpEnabled).toBe(true);

    const noCode = await reqJson(app, 'POST', '/api/v1/auth/login', { name: 'Zelda', password: 'pw-1234' });
    expect(noCode.status).toBe(401);
    expect(noCode.data.code).toBe('totp_required');

    const withCode = await reqJson(app, 'POST', '/api/v1/auth/login', {
      name: 'Zelda',
      password: 'pw-1234',
      totpCode: currentTotpCode(setup.data.secret),
    });
    expect(withCode.status).toBe(200);

    const wrongCode = await reqJson(app, 'POST', '/api/v1/auth/login', {
      name: 'Zelda',
      password: 'pw-1234',
      totpCode: '999999',
    });
    expect(wrongCode.status).toBe(401);

    const disable = await reqJson(app, 'POST', '/api/v1/auth/2fa/disable', { code: currentTotpCode(setup.data.secret) }, withCode.data.token);
    expect(disable.status).toBe(200);
    expect(disable.data.totpEnabled).toBe(false);

    const plainLogin = await reqJson(app, 'POST', '/api/v1/auth/login', { name: 'Zelda', password: 'pw-1234' });
    expect(plainLogin.status).toBe(200);
    app.close?.();
  });
});

describe('MULTIPLAYER: friends + chat + inbox', () => {
  test('friend request lands in the inbox; accept makes both sides friends; unfriend cleans up', async () => {
    const app = makeApp();
    const a = await register(app, 'Samus');
    const b = await register(app, 'Kirby');

    const unknown = await reqJson(app, 'POST', '/api/v1/friends/requests', { name: 'Nobody' }, a.token);
    expect(unknown.status).toBe(404);

    const selfAdd = await reqJson(app, 'POST', '/api/v1/friends/requests', { name: 'Samus' }, a.token);
    expect(selfAdd.status).toBe(400);

    await makeFriends(app, a, b);

    const friendsA = await reqJson(app, 'GET', '/api/v1/friends', undefined, a.token);
    expect(friendsA.data.friends).toHaveLength(1);
    expect(friendsA.data.friends[0].name).toBe('Kirby');

    const friendsB = await reqJson(app, 'GET', '/api/v1/friends', undefined, b.token);
    expect(friendsB.data.friends[0].name).toBe('Samus');

    const unfriended = await reqJson(app, 'DELETE', `/api/v1/friends/${b.id}`, undefined, a.token);
    expect(unfriended.status).toBe(200);
    const after = await reqJson(app, 'GET', '/api/v1/friends', undefined, a.token);
    expect(after.data.friends).toHaveLength(0);
    app.close?.();
  });

  test('chat: messages flow to friends only; unread badge clears after read', async () => {
    const app = makeApp();
    const a = await register(app, 'Fox');
    const b = await register(app, 'Falco');
    await makeFriends(app, a, b);

    const sent = await reqJson(app, 'POST', `/api/v1/friends/${b.id}/messages`, { body: 'gg ez' }, a.token);
    expect(sent.status).toBe(201);
    expect(sent.data.message.body).toBe('gg ez');

    const unread = await reqJson(app, 'GET', '/api/v1/friends', undefined, b.token);
    expect(unread.data.friends[0].unread).toBe(1);

    const thread = await reqJson(app, 'GET', `/api/v1/friends/${a.id}/messages`, undefined, b.token);
    expect(thread.status).toBe(200);
    expect(thread.data.messages).toHaveLength(1);
    expect(thread.data.messages[0].body).toBe('gg ez');

    // Explicit read receipt clears the badge.
    await reqJson(app, 'POST', `/api/v1/friends/${a.id}/read`, undefined, b.token);
    const afterRead = await reqJson(app, 'GET', '/api/v1/friends', undefined, b.token);
    expect(afterRead.data.friends[0].unread).toBe(0);

    const longBody = 'x'.repeat(1001);
    const tooLong = await reqJson(app, 'POST', `/api/v1/friends/${b.id}/messages`, { body: longBody }, a.token);
    expect(tooLong.status).toBe(400);
    app.close?.();
  });

  test('inbox marks all read; unreadCount updates', async () => {
    const app = makeApp();
    const a = await register(app, 'Ness');
    const b = await register(app, 'Lucas');

    await reqJson(app, 'POST', '/api/v1/friends/requests', { name: b.name }, a.token);
    const before = await reqJson(app, 'GET', '/api/v1/inbox', undefined, b.token);
    expect(before.data.unreadCount).toBe(1);

    const read = await reqJson(app, 'POST', '/api/v1/inbox/read', { all: true }, b.token);
    expect(read.status).toBe(200);
    expect(read.data.unreadCount).toBe(0);

    const after = await reqJson(app, 'GET', '/api/v1/inbox', undefined, b.token);
    expect(after.data.unreadCount).toBe(0);
    expect(after.data.notifications[0].readAt).not.toBeNull();
    app.close?.();
  });
});

describe('MULTIPLAYER: duels', () => {
  async function duelSetup(app: TestApp) {
    const challenger = await register(app, 'Challenger');
    const acceptee = await register(app, 'Acceptee');
    await makeFriends(app, challenger, acceptee);

    const created = await reqJson(app, 'POST', '/api/v1/challenges', { toId: acceptee.id }, challenger.token);
    expect(created.status).toBe(201);
    const challengeId = created.data.challenge.id as string;

    // The challenge also shows up as a chat message with live status.
    const thread = await reqJson(app, 'GET', `/api/v1/friends/${challenger.id}/messages`, undefined, acceptee.token);
    expect(thread.data.messages).toHaveLength(1);
    expect(thread.data.messages[0].challenge?.id).toBe(challengeId);
    expect(thread.data.messages[0].challenge?.status).toBe('pending');

    // ...and as an inbox notification for the acceptee.
    const inbox = await reqJson(app, 'GET', '/api/v1/inbox', undefined, acceptee.token);
    const duelNote = inbox.data.notifications.find((n: any) => n.kind === 'duel_challenge');
    expect(duelNote).toBeDefined();

    return { challenger, acceptee, challengeId };
  }

  test('challenge -> decline flow updates the chat bubble status', async () => {
    const app = makeApp();
    const { challenger, acceptee, challengeId } = await duelSetup(app);

    const declined = await reqJson(app, 'POST', `/api/v1/challenges/${challengeId}/decline`, undefined, acceptee.token);
    expect(declined.status).toBe(200);
    expect(declined.data.challenge.status).toBe('declined');

    const thread = await reqJson(app, 'GET', `/api/v1/friends/${acceptee.id}/messages`, undefined, challenger.token);
    expect(thread.data.messages[0].challenge?.status).toBe('declined');
    app.close?.();
  });

  test('acceptee starts the duel with teams; match binds both players and shows in mine=1', async () => {
    const app = makeApp();
    const { challenger, acceptee, challengeId } = await duelSetup(app);

    const notYours = await reqJson(app, 'POST', `/api/v1/challenges/${challengeId}/start`, {
      whiteTeam: 'mario',
      blackTeam: 'zelda',
      myColor: 'b',
    }, challenger.token);
    expect(notYours.status).toBe(403);

    const started = await reqJson(app, 'POST', `/api/v1/challenges/${challengeId}/start`, {
      whiteTeam: 'mario',
      blackTeam: 'zelda',
      myColor: 'b',
    }, acceptee.token);
    expect(started.status).toBe(201);
    const match = started.data.match as MatchDTO;
    expect(match.mode).toBe('online');
    expect(match.whitePlayer?.id).toBe(challenger.id);
    expect(match.blackPlayer?.id).toBe(acceptee.id);
    expect(match.fen).toBe(START_FEN);

    const mine = await reqJson(app, 'GET', '/api/v1/matches?status=active&mode=online&mine=1', undefined, acceptee.token);
    expect(mine.status).toBe(200);
    expect(mine.data.matches).toHaveLength(1);
    expect(mine.data.matches[0].blackPlayer.name).toBe('Acceptee');

    const mineNoAuth = await reqJson(app, 'GET', '/api/v1/matches?mine=1');
    expect(mineNoAuth.status).toBe(401);
    app.close?.();
  });

  test('turn ownership: outsider, wrong turn, and wrong resign color are rejected', async () => {
    const app = makeApp();
    const { challenger, acceptee, challengeId } = await duelSetup(app);

    // Acceptee picks WHITE; challenger is BLACK.
    const started = await reqJson(app, 'POST', `/api/v1/challenges/${challengeId}/start`, {
      whiteTeam: 'kirby',
      blackTeam: 'sonic',
      myColor: 'w',
    }, acceptee.token);
    const match = started.data.match as MatchDTO;
    const matchId = match.id;

    const outsider = await register(app, 'Outsider');
    const sneaky = await reqJson(app, 'POST', `/api/v1/matches/${matchId}/moves`, {
      from: 'e2',
      to: 'e4',
      expectedPly: 0,
    }, outsider.token);
    expect(sneaky.status).toBe(403);
    expect(sneaky.data.code).toBe('forbidden');

    // Black (challenger) tries to move on ply 0 (white to move).
    const wrongTurn = await reqJson(app, 'POST', `/api/v1/matches/${matchId}/moves`, {
      from: 'e7',
      to: 'e5',
      expectedPly: 0,
    }, challenger.token);
    expect(wrongTurn.status).toBe(403);
    expect(wrongTurn.data.error).toBe('Not your turn');

    // No token at all.
    const anon = await reqJson(app, 'POST', `/api/v1/matches/${matchId}/moves`, { from: 'e2', to: 'e4', expectedPly: 0 });
    expect(anon.status).toBe(401);

    // White (acceptee) moves legally.
    const whiteMove = await reqJson(app, 'POST', `/api/v1/matches/${matchId}/moves`, {
      from: 'e2',
      to: 'e4',
      expectedPly: 0,
    }, acceptee.token);
    expect(whiteMove.status).toBe(200);

    // Now black (challenger) is on turn and moves.
    const blackMove = await reqJson(app, 'POST', `/api/v1/matches/${matchId}/moves`, {
      from: 'e7',
      to: 'e5',
      expectedPly: 1,
    }, challenger.token);
    expect(blackMove.status).toBe(200);

    // White tries to resign on behalf of black.
    const badResign = await reqJson(app, 'POST', `/api/v1/matches/${matchId}/resign`, { color: 'b' }, acceptee.token);
    expect(badResign.status).toBe(403);

    // Black resigns their own color.
    const resign = await reqJson(app, 'POST', `/api/v1/matches/${matchId}/resign`, { color: 'b' }, challenger.token);
    expect(resign.status).toBe(200);
    expect(resign.data.status).toBe('resigned');
    expect(resign.data.winner).toBe('w');

    // Finished duel is out of active, visible in finished.
    const active = await reqJson(app, 'GET', '/api/v1/matches?status=active&mode=online&mine=1', undefined, challenger.token);
    expect(active.data.matches).toHaveLength(0);
    const finished = await reqJson(app, 'GET', '/api/v1/matches?status=finished', undefined, challenger.token);
    expect(finished.data.matches.some((m: any) => m.id === matchId)).toBe(true);
    app.close?.();
  });
});

describe('MULTIPLAYER: live WebSocket channel', () => {
  test('two clients receive chat + match pushes in real time', async () => {
    const app = makeApp(true);
    expect(app.port).toBeDefined();
    const challenger = await register(app, 'LiveW');
    const acceptee = await register(app, 'LiveB');
    await makeFriends(app, challenger, acceptee);

    const wsA = await openWs(app.port!, challenger.token);
    const wsB = await openWs(app.port!, acceptee.token);

    // hello snapshots on connect
    const helloA = await wsA.waitFor((m) => m.type === 'hello');
    expect(helloA).toBeDefined();

    // Presence: B coming online notifies A (they are friends).
    const presence = await wsA.waitFor((m) => m.type === 'presence' && m.playerId === acceptee.id);
    expect(presence).toBeDefined();

    // Chat push: A sends a message over HTTP, B receives it live.
    const chatPromise = wsB.waitFor((m) => m.type === 'chat');
    await reqJson(app, 'POST', `/api/v1/friends/${acceptee.id}/messages`, { body: 'ready?' }, challenger.token);
    const chatMsg = await chatPromise;
    expect(chatMsg.type === 'chat' && chatMsg.message.body).toBe('ready?');

    // Duel push: challenge -> both receive the challenge event; acceptee starts -> both receive match.
    const challengePromiseA = wsA.waitFor((m) => m.type === 'challenge');
    await reqJson(app, 'POST', '/api/v1/challenges', { toId: acceptee.id }, challenger.token);
    const challengeEvent = await challengePromiseA;
    expect(challengeEvent.type === 'challenge' && challengeEvent.challenge.status).toBe('pending');

    const matchPromiseA = wsA.waitFor((m) => m.type === 'match');
    const matchPromiseB = wsB.waitFor((m) => m.type === 'match');
    await reqJson(app, 'POST', `/api/v1/challenges/${challengeEvent.type === 'challenge' ? challengeEvent.challenge.id : ''}/start`, {
      whiteTeam: 'mario',
      blackTeam: 'kirby',
      myColor: 'b',
    }, acceptee.token);
    const matchA = await matchPromiseA;
    const matchB = await matchPromiseB;
    expect(matchA.type === 'match' && matchA.match.mode).toBe('online');

    // Move push: A (white) moves over HTTP, B receives the committed snapshot.
    const startedMatch = (matchA as { type: 'match'; match: MatchDTO }).match;
    const movePromiseB = wsB.waitFor((m) => m.type === 'match' && m.match.ply === 1);
    const moved = await reqJson(app, 'POST', `/api/v1/matches/${startedMatch.id}/moves`, {
      from: 'e2',
      to: 'e4',
      expectedPly: 0,
    }, challenger.token);
    expect(moved.status).toBe(200);
    const moveMsg = await movePromiseB;
    expect(moveMsg.type === 'match' && moveMsg.match.moves.at(-1)?.san).toBe('e4');

    // Ping/pong keeps the socket alive.
    const pongPromise = wsB.waitFor((m) => m.type === 'pong');
    wsB.ws.send(JSON.stringify({ type: 'ping', sentAt: 12345 }));
    const pong = await pongPromise;
    expect(pong.type === 'pong' && pong.sentAt).toBe(12345);

    // Bad token is refused at the HTTP layer.
    const badRes = await fetch(`http://localhost:${app.port}/api/v1/ws?token=garbage`);
    expect(badRes.status).toBe(401);

    wsA.ws.close(1000);
    wsB.ws.close(1000);
    app.close?.();
  });

  test('inbox + friends nudges are pushed for social events', async () => {
    const app = makeApp(true);
    const a = await register(app, 'NudgeA');
    const b = await register(app, 'NudgeB');
    const wsB = await openWs(app.port!, b.token);

    await reqJson(app, 'POST', '/api/v1/friends/requests', { name: b.name }, a.token);
    const inboxNudge = await wsB.waitFor((m) => m.type === 'inbox');
    expect(inboxNudge).toBeDefined();
    const friendsNudge = await wsB.waitFor((m) => m.type === 'friends');
    expect(friendsNudge).toBeDefined();
    wsB.ws.close(1000);
    app.close?.();
  });
});

describe('MULTIPLAYER: schema', () => {
  test('LATEST_SCHEMA_VERSION is 3 and fresh DBs get the social tables', () => {
    expect(LATEST_SCHEMA_VERSION).toBe(3);
    const db = openDb(':memory:');
    for (const table of ['players', 'sessions', 'friendships', 'challenges', 'messages', 'notifications']) {
      const row = db
        .query<{ name: string }, [string]>("SELECT name FROM sqlite_master WHERE type='table' AND name = ?")
        .get(table);
      expect(row?.name).toBe(table);
    }
    db.close();
  });
});
