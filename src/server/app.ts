import type { Database } from 'bun:sqlite';
import { existsSync, statSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { Chess } from 'chess.js';
import {
  DEFAULT_SETTINGS,
  FRANCHISES,
  START_FEN,
  TEAM_IDS,
  type ApiError,
  type BotPreset,
  type Color,
  type ErrorCode,
  type Franchise,
  type MatchDTO,
  type MatchId,
  type MatchMode,
  type MatchStatus,
  type MatchSummaryDTO,
  type MoveDTO,
  type PromotionPiece,
  type SettingsDTO,
  type Square,
  type TeamId,
  type TrackDTO,
  type TrackId,
} from '../shared/types.ts';
import { apiError, jsonResponse, readJsonBody } from './http.ts';
import { bearerToken, resolveSession } from './auth.ts';
import { loadMatch, listMatches, summaryFromRow, type MatchRow } from './matchStore.ts';
import { routeSocial, type SocialContext } from './social.ts';
import type { LiveHub, WsData } from './live.ts';
import type { ServerWebSocket } from 'bun';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SQUARE_RE = /^[a-h][1-8]$/;
const PROMO_SET = new Set<string>(['q', 'r', 'b', 'n']);
const BODY_LIMIT = 4096;

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.wasm': 'application/wasm',
  '.mp3': 'audio/mpeg',
  '.ico': 'image/x-icon',
};

interface TrackRow {
  id: string;
  franchise: Franchise;
  title: string;
  composer: string | null;
  youtube_id: string | null;
  audio_file: string | null;
  favorite: number;
}

function readSettings(db: Database): SettingsDTO {
  const rows = db.query<{ key: string; value: string }, []>('SELECT key, value FROM settings').all();
  const out: SettingsDTO = { ...DEFAULT_SETTINGS };
  for (const r of rows) {
    switch (r.key) {
      case 'volume': {
        const n = Number(r.value);
        if (Number.isFinite(n) && n >= 0 && n <= 1) out.volume = n;
        break;
      }
      case 'lastWhiteTeam':
        if (TEAM_IDS.includes(r.value as TeamId)) out.lastWhiteTeam = r.value as TeamId;
        break;
      case 'lastBlackTeam':
        if (TEAM_IDS.includes(r.value as TeamId)) out.lastBlackTeam = r.value as TeamId;
        break;
      case 'lastMode':
        if (r.value === 'local' || r.value === 'bot') out.lastMode = r.value;
        break;
      case 'botPreset':
        if (r.value === 'easy' || r.value === 'medium' || r.value === 'hard') out.botPreset = r.value;
        break;
      case 'mirrorOpponentHud':
        out.mirrorOpponentHud = r.value === '1';
        break;
      case 'autoFlip':
        out.autoFlip = r.value === '1';
        break;
      case 'reducedMotion':
        if (r.value === 'system' || r.value === 'on' || r.value === 'off') out.reducedMotion = r.value;
        break;
    }
  }
  return out;
}

function isPawnReachingLastRank(chess: Chess, from: Square, to: Square): boolean {
  const piece = chess.get(from);
  if (!piece || piece.type !== 'p') return false;
  const rank = to[1];
  return (piece.color === 'w' && rank === '8') || (piece.color === 'b' && rank === '1');
}

export function createFetchHandler(db: Database, publicDir: string, live?: LiveHub | null) {
  const resolvedPublicDir = resolve(publicDir);
  const socialCtx: SocialContext = { db, live: live ?? null };

  return async function handleFetch(req: Request, server?: { upgrade(req: Request, options: { data: WsData }): boolean }): Promise<Response | undefined> {
    try {
      const url = new URL(req.url);
      const pathname = url.pathname;
      const method = req.method.toUpperCase();

      // --- API routes ---
      if (pathname.startsWith('/api/')) {
        if (pathname === '/api/v1/health') {
          if (method !== 'GET') return apiError(405, 'method_not_allowed', 'Method not allowed', undefined, { Allow: 'GET' });
          return jsonResponse({ ok: true, schema: 3 });
        }

        // Live WebSocket channel: handled by the hub (returns null when upgraded).
        if (pathname === '/api/v1/ws' && live) {
          if (method !== 'GET') return apiError(405, 'method_not_allowed', 'Method not allowed', undefined, { Allow: 'GET' });
          if (!server) return apiError(500, 'internal', 'WebSocket upgrade unavailable');
          const upgraded = live.handleUpgrade(req, server);
          if (upgraded) return upgraded;
          return undefined; // upgraded — Bun requires no Response here
        }

        // Identity + social routes (auth, friends, chat, inbox, challenges).
        const social = routeSocial(socialCtx, req, pathname, method, url);
        if (social) return await social;

        if (pathname === '/api/v1/matches') {
          if (method === 'GET') {
            const limitRaw = url.searchParams.get('limit');
            let limit = 20;
            if (limitRaw !== null) {
              const parsed = Number(limitRaw);
              if (!Number.isInteger(parsed) || parsed < 1 || parsed > 50) {
                return apiError(400, 'bad_request', 'Invalid limit', { limit: 'Must be an integer between 1 and 50' });
              }
              limit = parsed;
            }

            const statusParam = url.searchParams.get('status');
            let status: 'active' | 'finished' | 'all' = 'all';
            if (statusParam === 'active' || statusParam === 'finished' || statusParam === 'all') {
              status = statusParam;
            } else if (statusParam !== null) {
              return apiError(400, 'bad_request', 'Invalid status', { status: 'Must be active, finished, or all' });
            }

            const modeParam = url.searchParams.get('mode');
            let mode: MatchMode | undefined;
            if (modeParam === 'local' || modeParam === 'bot' || modeParam === 'online') {
              mode = modeParam;
            } else if (modeParam !== null) {
              return apiError(400, 'bad_request', 'Invalid mode', { mode: 'Must be local, bot, or online' });
            }

            let minePlayerId: string | undefined;
            if (url.searchParams.get('mine') === '1') {
              const token = bearerToken(req);
              const session = token ? resolveSession(db, token) : null;
              if (!session) {
                return apiError(401, 'unauthorized', 'Sign in required for mine=1');
              }
              minePlayerId = session.playerId;
            }

            const filter: Parameters<typeof listMatches>[1] = { status, limit };
            if (mode) filter.mode = mode;
            if (minePlayerId) filter.minePlayerId = minePlayerId;

            return jsonResponse({ matches: listMatches(db, filter) });
          }

          if (method === 'POST') {
            const parsed = await readJsonBody(req);
            if (!parsed.ok) return parsed.res;
            const body = parsed.data as Record<string, unknown>;
            const fields: Record<string, string> = {};

            if (typeof body.whiteTeam !== 'string' || !TEAM_IDS.includes(body.whiteTeam as TeamId)) {
              fields.whiteTeam = 'Invalid team id';
            }
            if (typeof body.blackTeam !== 'string' || !TEAM_IDS.includes(body.blackTeam as TeamId)) {
              fields.blackTeam = 'Invalid team id';
            }
            if (body.mode !== 'local' && body.mode !== 'bot') {
              fields.mode = 'Mode must be local or bot';
            }

            if (body.mode === 'bot') {
              if (body.botColor !== 'w' && body.botColor !== 'b') {
                fields.botColor = 'botColor must be w or b in bot mode';
              }
              if (typeof body.botLevel !== 'number' || !Number.isInteger(body.botLevel) || body.botLevel < 0 || body.botLevel > 20) {
                fields.botLevel = 'botLevel must be an integer 0..20';
              }
            } else if (body.mode === 'local') {
              if (body.botColor !== undefined && body.botColor !== null) {
                fields.botColor = 'botColor is forbidden in local mode';
              }
              if (body.botLevel !== undefined && body.botLevel !== null) {
                fields.botLevel = 'botLevel is forbidden in local mode';
              }
            }

            if (Object.keys(fields).length > 0) {
              return apiError(400, 'bad_request', 'Validation failed', fields);
            }

            const id = crypto.randomUUID();
            const now = Date.now();
            const botColor = body.mode === 'bot' ? (body.botColor as Color) : null;
            const botLevel = body.mode === 'bot' ? (body.botLevel as number) : null;

            db.query(
              `INSERT INTO matches (id, white_team, black_team, mode, bot_color, bot_level, status, winner, fen, ply, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, 'active', NULL, ?, 0, ?, ?)`,
            ).run(id, body.whiteTeam as string, body.blackTeam as string, body.mode as string, botColor, botLevel, START_FEN, now, now);

            const created = loadMatch(db, id);
            return jsonResponse(created, 201);
          }

          return apiError(405, 'method_not_allowed', 'Method not allowed', undefined, { Allow: 'GET, POST' });
        }

        const matchMoveMatch = pathname.match(/^\/api\/v1\/matches\/([^/]+)\/moves$/);
        if (matchMoveMatch) {
          if (method !== 'POST') return apiError(405, 'method_not_allowed', 'Method not allowed', undefined, { Allow: 'POST' });
          const id = matchMoveMatch[1]!;
          if (!UUID_RE.test(id)) return apiError(404, 'not_found', 'Match not found');

          const parsed = await readJsonBody(req);
          if (!parsed.ok) return parsed.res;
          const body = parsed.data as Record<string, unknown>;
          const fields: Record<string, string> = {};

          if (typeof body.from !== 'string' || !SQUARE_RE.test(body.from)) {
            fields.from = 'Invalid square';
          }
          if (typeof body.to !== 'string' || !SQUARE_RE.test(body.to)) {
            fields.to = 'Invalid square';
          }
          if (body.promotion !== undefined && body.promotion !== null) {
            if (typeof body.promotion !== 'string' || !PROMO_SET.has(body.promotion)) {
              fields.promotion = 'Invalid promotion piece';
            }
          }
          if (typeof body.expectedPly !== 'number' || !Number.isInteger(body.expectedPly) || body.expectedPly < 0) {
            fields.expectedPly = 'expectedPly must be an integer >= 0';
          }
          if (Object.keys(fields).length > 0) {
            return apiError(400, 'bad_request', 'Validation failed', fields);
          }

          const from = body.from as Square;
          const to = body.to as Square;
          const promotion = (body.promotion ?? null) as PromotionPiece | null;
          const expectedPly = body.expectedPly as number;

          // Online duels: the session must belong to the side to move.
          // Local/bot play stays unauthenticated, exactly as before.
          const callerSession = bearerToken(req) ? resolveSession(db, bearerToken(req)!) : null;

          const txResult = db
            .transaction((): { ok: true; match: MatchDTO; move: MoveDTO } | { ok: false; status: number; code: ErrorCode; message: string } => {
              const row = db
                .query<{ mode: MatchMode; status: MatchStatus; ply: number; white_player: string | null; black_player: string | null }, [string]>(
                  'SELECT mode, status, ply, white_player, black_player FROM matches WHERE id = ?',
                )
                .get(id);
              if (!row) return { ok: false, status: 404, code: 'not_found', message: 'Match not found' };
              if (row.status !== 'active') return { ok: false, status: 409, code: 'match_over', message: 'Match is already over' };
              if (row.ply !== expectedPly) return { ok: false, status: 409, code: 'stale_ply', message: 'Stale ply' };

              if (row.mode === 'online') {
                if (!callerSession) {
                  return { ok: false, status: 401, code: 'unauthorized', message: 'Sign in to play this duel' };
                }
                const myColor: Color | null =
                  row.white_player === callerSession.playerId ? 'w' : row.black_player === callerSession.playerId ? 'b' : null;
                if (!myColor) {
                  return { ok: false, status: 403, code: 'forbidden', message: 'You are not a player in this duel' };
                }
                const turnColor: Color = row.ply % 2 === 0 ? 'w' : 'b';
                if (myColor !== turnColor) {
                  return { ok: false, status: 403, code: 'forbidden', message: 'Not your turn' };
                }
              }

              const prevMoves = db
                .query<{ from_sq: Square; to_sq: Square; promotion: PromotionPiece | null }, [string]>(
                  'SELECT from_sq, to_sq, promotion FROM moves WHERE match_id = ? ORDER BY ply ASC',
                )
                .all(id);

              const chess = new Chess();
              for (const pm of prevMoves) {
                chess.move(pm.promotion ? { from: pm.from_sq, to: pm.to_sq, promotion: pm.promotion } : { from: pm.from_sq, to: pm.to_sq });
              }

              const needsPromo = isPawnReachingLastRank(chess, from, to);
              if (needsPromo && !promotion) {
                return { ok: false, status: 400, code: 'illegal_move', message: 'Promotion piece required' };
              }
              if (!needsPromo && promotion) {
                return { ok: false, status: 400, code: 'illegal_move', message: 'Promotion not allowed on this move' };
              }

              let applied;
              try {
                applied = chess.move(promotion ? { from, to, promotion } : { from, to });
              } catch {
                return { ok: false, status: 400, code: 'illegal_move', message: 'Illegal move' };
              }

              const newPly = row.ply + 1;
              const fenAfter = chess.fen();
              const mover = applied.color as Color;
              let nextStatus: MatchStatus = 'active';
              let nextWinner: Color | null = null;
              if (chess.isCheckmate()) {
                nextStatus = 'checkmate';
                nextWinner = mover;
              } else if (chess.isStalemate()) {
                nextStatus = 'stalemate';
              } else if (chess.isDraw()) {
                nextStatus = 'draw';
              }

              const now = Date.now();
              const captured = applied.captured && applied.captured !== 'k' ? (applied.captured as Exclude<'p' | 'n' | 'b' | 'r' | 'q', 'k'>) : null;

              db.query(
                `INSERT INTO moves (match_id, ply, from_sq, to_sq, promotion, san, captured, fen_after, created_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              ).run(id, newPly, from, to, promotion, applied.san, captured, fenAfter, now);

              const upd = db
                .query(
                  `UPDATE matches SET fen = ?, ply = ply + 1, status = ?, winner = ?, updated_at = ?
                   WHERE id = ? AND ply = ? AND status = 'active'`,
                )
                .run(fenAfter, nextStatus, nextWinner, now, id, expectedPly);

              if (upd.changes !== 1) {
                throw new Error('concurrent_stale_ply');
              }

              const match = loadMatch(db, id)!;
              const move = match.moves[match.moves.length - 1]!;
              return { ok: true, match, move };
            })
            .immediate();

          if (!txResult.ok) {
            return apiError(txResult.status, txResult.code, txResult.message);
          }

          // Push the committed state to both duel players over the live channel.
          if (live && txResult.match.mode === 'online') {
            const whiteId = txResult.match.whitePlayer?.id;
            const blackId = txResult.match.blackPlayer?.id;
            for (const pid of [whiteId, blackId]) {
              if (pid) live.publish(pid, { type: 'match', match: txResult.match });
            }
          }

          return jsonResponse({ match: txResult.match, move: txResult.move }, 200);
        }

        const matchResignMatch = pathname.match(/^\/api\/v1\/matches\/([^/]+)\/resign$/);
        if (matchResignMatch) {
          if (method !== 'POST') return apiError(405, 'method_not_allowed', 'Method not allowed', undefined, { Allow: 'POST' });
          const id = matchResignMatch[1]!;
          if (!UUID_RE.test(id)) return apiError(404, 'not_found', 'Match not found');

          const parsed = await readJsonBody(req);
          if (!parsed.ok) return parsed.res;
          const body = parsed.data as Record<string, unknown>;
          if (body.color !== 'w' && body.color !== 'b') {
            return apiError(400, 'bad_request', 'Invalid color', { color: 'Must be w or b' });
          }

          const winner: Color = body.color === 'w' ? 'b' : 'w';

          // Online duels: only the session owner of that color may resign.
          const resignSession = bearerToken(req) ? resolveSession(db, bearerToken(req)!) : null;

          const rowForAuth = db
            .query<{ mode: MatchMode; white_player: string | null; black_player: string | null }, [string]>(
              'SELECT mode, white_player, black_player FROM matches WHERE id = ?',
            )
            .get(id);
          if (!rowForAuth) return apiError(404, 'not_found', 'Match not found');
          if (rowForAuth.mode === 'online') {
            if (!resignSession) {
              return apiError(401, 'unauthorized', 'Sign in to resign this duel');
            }
            const myColor: Color | null =
              rowForAuth.white_player === resignSession.playerId
                ? 'w'
                : rowForAuth.black_player === resignSession.playerId
                  ? 'b'
                  : null;
            if (!myColor) {
              return apiError(403, 'forbidden', 'You are not a player in this duel');
            }
            if (body.color !== myColor) {
              return apiError(403, 'forbidden', 'You can only resign your own color');
            }
          }

          const txResult = db
            .transaction((): { ok: true; match: MatchDTO } | { ok: false; status: number; code: ErrorCode; message: string } => {
              const row = db.query<{ status: MatchStatus }, [string]>('SELECT status FROM matches WHERE id = ?').get(id);
              if (!row) return { ok: false, status: 404, code: 'not_found', message: 'Match not found' };
              if (row.status !== 'active') return { ok: false, status: 409, code: 'match_over', message: 'Match is already over' };

              const now = Date.now();
              db.query(`UPDATE matches SET status = 'resigned', winner = ?, updated_at = ? WHERE id = ? AND status = 'active'`).run(
                winner,
                now,
                id,
              );
              return { ok: true, match: loadMatch(db, id)! };
            })
            .immediate();

          if (!txResult.ok) {
            return apiError(txResult.status, txResult.code, txResult.message);
          }

          if (live && txResult.match.mode === 'online') {
            const whiteId = txResult.match.whitePlayer?.id;
            const blackId = txResult.match.blackPlayer?.id;
            for (const pid of [whiteId, blackId]) {
              if (pid) live.publish(pid, { type: 'match', match: txResult.match });
            }
          }

          return jsonResponse(txResult.match, 200);
        }

        const matchGetMatch = pathname.match(/^\/api\/v1\/matches\/([^/]+)$/);
        if (matchGetMatch) {
          if (method !== 'GET') return apiError(405, 'method_not_allowed', 'Method not allowed', undefined, { Allow: 'GET' });
          const id = matchGetMatch[1]!;
          if (!UUID_RE.test(id)) return apiError(404, 'not_found', 'Match not found');
          const match = loadMatch(db, id);
          if (!match) return apiError(404, 'not_found', 'Match not found');
          return jsonResponse(match, 200);
        }

        if (pathname === '/api/v1/settings') {
          if (method === 'GET') {
            return jsonResponse(readSettings(db), 200);
          }
          if (method === 'PUT') {
            const parsed = await readJsonBody(req);
            if (!parsed.ok) return parsed.res;
            const body = parsed.data as Record<string, unknown>;
            const fields: Record<string, string> = {};
            const updates: Array<[string, string]> = [];

            for (const [k, v] of Object.entries(body)) {
              switch (k) {
                case 'volume':
                  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1) {
                    fields.volume = 'Must be a number between 0 and 1';
                  } else {
                    updates.push([k, String(v)]);
                  }
                  break;
                case 'lastWhiteTeam':
                case 'lastBlackTeam':
                  if (typeof v !== 'string' || !TEAM_IDS.includes(v as TeamId)) {
                    fields[k] = 'Invalid team id';
                  } else {
                    updates.push([k, v]);
                  }
                  break;
                case 'lastMode':
                  if (v !== 'local' && v !== 'bot') {
                    fields.lastMode = 'Must be local or bot';
                  } else {
                    updates.push([k, v]);
                  }
                  break;
                case 'botPreset':
                  if (v !== 'easy' && v !== 'medium' && v !== 'hard') {
                    fields.botPreset = 'Must be easy, medium, or hard';
                  } else {
                    updates.push([k, v]);
                  }
                  break;
                case 'mirrorOpponentHud':
                case 'autoFlip':
                  if (typeof v !== 'boolean') {
                    fields[k] = 'Must be a boolean';
                  } else {
                    updates.push([k, v ? '1' : '0']);
                  }
                  break;
                case 'reducedMotion':
                  if (v !== 'system' && v !== 'on' && v !== 'off') {
                    fields.reducedMotion = 'Must be system, on, or off';
                  } else {
                    updates.push([k, v]);
                  }
                  break;
                default:
                  fields[k] = 'Unknown setting key';
              }
            }

            if (Object.keys(fields).length > 0) {
              return apiError(400, 'bad_request', 'Invalid settings', fields);
            }

            const stmt = db.query(
              'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
            );
            db.transaction(() => {
              for (const [k, val] of updates) {
                stmt.run(k, val);
              }
            }).immediate();

            return jsonResponse(readSettings(db), 200);
          }
          return apiError(405, 'method_not_allowed', 'Method not allowed', undefined, { Allow: 'GET, PUT' });
        }

        if (pathname === '/api/v1/tracks') {
          if (method !== 'GET') return apiError(405, 'method_not_allowed', 'Method not allowed', undefined, { Allow: 'GET' });
          const franchise = url.searchParams.get('franchise');
          let rows: TrackRow[];
          if (franchise && franchise !== '') {
            if (!FRANCHISES.includes(franchise as Franchise)) {
              return apiError(400, 'bad_request', 'Invalid franchise', { franchise: 'Unknown franchise' });
            }
            rows = db
              .query<TrackRow, [string]>(
                `SELECT t.id, t.franchise, t.title, t.composer, t.youtube_id, t.audio_file,
                        CASE WHEN f.track_id IS NOT NULL THEN 1 ELSE 0 END AS favorite
                 FROM tracks t
                 LEFT JOIN favorites f ON f.track_id = t.id
                 WHERE t.franchise = ?
                 ORDER BY t.sort ASC`,
              )
              .all(franchise);
          } else {
            rows = db
              .query<TrackRow, []>(
                `SELECT t.id, t.franchise, t.title, t.composer, t.youtube_id, t.audio_file,
                        CASE WHEN f.track_id IS NOT NULL THEN 1 ELSE 0 END AS favorite
                 FROM tracks t
                 LEFT JOIN favorites f ON f.track_id = t.id
                 ORDER BY t.sort ASC`,
              )
              .all();
          }
          const tracks: TrackDTO[] = rows.map((r) => ({
            id: r.id as TrackId,
            franchise: r.franchise,
            title: r.title,
            composer: r.composer,
            youtubeId: r.youtube_id,
            audioFile: r.audio_file,
            favorite: r.favorite === 1,
          }));
          return jsonResponse({ tracks }, 200);
        }

        const favMatch = pathname.match(/^\/api\/v1\/tracks\/([^/]+)\/favorite$/);
        if (favMatch) {
          if (method !== 'PUT') return apiError(405, 'method_not_allowed', 'Method not allowed', undefined, { Allow: 'PUT' });
          const trackId = decodeURIComponent(favMatch[1]!);
          const parsed = await readJsonBody(req);
          if (!parsed.ok) return parsed.res;
          const body = parsed.data as Record<string, unknown>;
          if (typeof body.favorite !== 'boolean') {
            return apiError(400, 'bad_request', 'Invalid favorite flag', { favorite: 'Must be a boolean' });
          }

          const track = db.query<{ id: string }, [string]>('SELECT id FROM tracks WHERE id = ?').get(trackId);
          if (!track) {
            return apiError(404, 'not_found', 'Track not found');
          }

          if (body.favorite) {
            db.query('INSERT OR IGNORE INTO favorites (track_id, created_at) VALUES (?, ?)').run(trackId, Date.now());
          } else {
            db.query('DELETE FROM favorites WHERE track_id = ?').run(trackId);
          }
          return jsonResponse({ id: trackId, favorite: body.favorite }, 200);
        }

        return apiError(404, 'not_found', 'API route not found');
      }

      // --- Static files & SPA fallback ---
      if (method !== 'GET' && method !== 'HEAD') {
        return apiError(405, 'method_not_allowed', 'Method not allowed', undefined, { Allow: 'GET, HEAD' });
      }

      let decodedPath: string;
      try {
        const rawPath = req.url.replace(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\/[^/?#]*/, '').split(/[?#]/)[0] ?? '';
        if (rawPath.includes('..') || decodeURIComponent(rawPath).includes('..')) {
          return new Response('Not found', { status: 404 });
        }
        decodedPath = decodeURIComponent(pathname);
      } catch {
        return new Response('Not found', { status: 404 });
      }

      if (decodedPath.includes('..')) {
        return new Response('Not found', { status: 404 });
      }

      const relPath = decodedPath.replace(/^\/+/, '');
      const candidate = resolve(resolvedPublicDir, relPath);
      if (candidate !== resolvedPublicDir && !candidate.startsWith(resolvedPublicDir + sep)) {
        return new Response('Not found', { status: 404 });
      }

      if (relPath !== '' && existsSync(candidate) && statSync(candidate).isFile()) {
        const ext = extname(candidate).toLowerCase();
        return new Response(Bun.file(candidate), {
          headers: {
            'Content-Type': MIME_TYPES[ext] ?? 'application/octet-stream',
            // Filenames are stable (no content hash), so browsers must revalidate
            // instead of caching assets for a year — otherwise deploys go stale.
            'Cache-Control': 'no-cache',
          },
        });
      }

      // If path has a file extension and was not found on disk, return 404
      if (extname(decodedPath) !== '') {
        return new Response('Not found', { status: 404 });
      }

      const indexPath = join(resolvedPublicDir, 'index.html');
      if (!existsSync(indexPath)) {
        return new Response('Not found', { status: 404 });
      }
      return new Response(Bun.file(indexPath), {
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          // The HTML document must never be cached: it carries the build-stamped
          // asset URLs, so a cached document means a stale deploy on phone
          // browsers that ignore revalidation hints.
          'Cache-Control': 'no-store',
        },
      });
    } catch (err) {
      console.error('[api] internal error on', req.method, new URL(req.url).pathname, err);
      return apiError(500, 'internal', 'Internal error');
    }
  };
}
