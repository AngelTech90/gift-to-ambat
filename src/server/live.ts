import type { Database } from 'bun:sqlite';
import type { ServerWebSocket, WebSocketHandler } from 'bun';
import { resolveSession } from './auth.ts';
import type { LiveServerMessage } from '../shared/live.ts';

/**
 * Personal live channel hub (Bun-native WebSocket).
 *
 * Transport-only by design: it never mutates chess state. Moves/resigns keep
 * flowing through the server-authoritative HTTP transaction in app.ts, which
 * calls publishMatch() after commit. Chat/inbox/friends nudges are emitted by
 * the social routes.
 */

export interface WsData {
  playerId: string;
}

export interface LiveHub {
  /** Returns null when the connection was upgraded (fetch must return undefined). */
  handleUpgrade(req: Request, server: { upgrade(req: Request, options: { data: WsData }): boolean }): Response | null;
  websocket: WebSocketHandler<WsData>;
  publish(playerId: string, message: LiveServerMessage): void;
  isOnline(playerId: string): boolean;
}

export function friendsOf(db: Database, playerId: string): string[] {
  const rows = db
    .query<{ requester_id: string; addressee_id: string }, [string, string]>(
      `SELECT requester_id, addressee_id FROM friendships
       WHERE status = 'accepted' AND (requester_id = ? OR addressee_id = ?)`,
    )
    .all(playerId, playerId);
  return rows.map((r) => (r.requester_id === playerId ? r.addressee_id : r.requester_id));
}

export function createLiveHub(db: Database): LiveHub {
  const sockets = new Map<string, Set<ServerWebSocket<WsData>>>();

  function send(ws: ServerWebSocket<WsData>, message: LiveServerMessage): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(message));
    }
  }

  function publish(playerId: string, message: LiveServerMessage): void {
    const set = sockets.get(playerId);
    if (!set || set.size === 0) return;
    const raw = JSON.stringify(message);
    for (const ws of set) {
      if (ws.readyState === WebSocket.OPEN) ws.send(raw);
    }
  }

  function broadcastPresence(playerId: string, online: boolean): void {
    const msg: LiveServerMessage = { type: 'presence', playerId, online };
    for (const friendId of friendsOf(db, playerId)) {
      publish(friendId, msg);
    }
  }

  function countOnline(playerId: string): number {
    return sockets.get(playerId)?.size ?? 0;
  }

  return {
    handleUpgrade(req, server) {
      const url = new URL(req.url);
      if (url.pathname !== '/api/v1/ws') return null;
      const token = url.searchParams.get('token') ?? '';
      const session = resolveSession(db, token);
      if (!session) {
        return new Response(JSON.stringify({ error: 'Invalid token', code: 'unauthorized' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json; charset=utf-8' },
        });
      }
      // Same-origin guard: allow missing Origin (native clients / tests), reject
      // cross-site browser origins at the handshake.
      const origin = req.headers.get('origin');
      if (origin) {
        try {
          const originHost = new URL(origin).host;
          if (originHost !== url.host) {
            return new Response('Forbidden', { status: 403 });
          }
        } catch {
          return new Response('Forbidden', { status: 403 });
        }
      }
      const upgraded = server.upgrade(req, { data: { playerId: session.playerId } });
      return upgraded ? null : new Response('WebSocket upgrade failed', { status: 400 });
    },

    websocket: {
      open(ws) {
        const { playerId } = ws.data;
        let set = sockets.get(playerId);
        if (!set) sockets.set(playerId, (set = new Set()));
        set.add(ws);
        db.query('UPDATE players SET last_seen_at = ? WHERE id = ?').run(Date.now(), playerId);
        const player = db
          .query<{ id: string; name: string }, [string]>('SELECT id, name FROM players WHERE id = ?')
          .get(playerId);
        if (player) {
          send(ws, { type: 'hello', player: { id: player.id, name: player.name }, serverTime: new Date().toISOString() });
        }
        broadcastPresence(playerId, true);
      },

      message(ws, raw) {
        // The live channel is read-only for clients; only pings are accepted.
        try {
          const parsed = JSON.parse(String(raw)) as { type?: unknown; sentAt?: unknown };
          if (parsed.type === 'ping' && typeof parsed.sentAt === 'number') {
            send(ws, { type: 'pong', sentAt: parsed.sentAt, serverTime: new Date().toISOString() });
            return;
          }
        } catch {
          // fall through
        }
        send(ws, { type: 'error', message: 'Unsupported live message' });
      },

      close(ws) {
        const { playerId } = ws.data;
        const set = sockets.get(playerId);
        set?.delete(ws);
        if (set && set.size === 0) {
          sockets.delete(playerId);
        }
        // Stay "online" if another tab/device of the same player is still open.
        if (countOnline(playerId) === 0) {
          db.query('UPDATE players SET last_seen_at = ? WHERE id = ?').run(Date.now(), playerId);
          broadcastPresence(playerId, false);
        }
      },
    },

    publish,
    isOnline: (playerId) => countOnline(playerId) > 0,
  };
}
