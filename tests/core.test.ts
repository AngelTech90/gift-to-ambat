import { describe, expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { LATEST_SCHEMA_VERSION, openDb, seedTracks } from '../src/server/db.ts';
import { createFetchHandler } from '../src/server/app.ts';
import { START_FEN, type MatchDTO } from '../src/shared/types.ts';

function makeApp() {
  const db = openDb(':memory:');
  const publicDir = join(process.cwd(), 'public');
  const fetch = createFetchHandler(db, publicDir);
  return { db, fetch };
}

async function reqJson(
  fetch: (req: Request) => Promise<Response>,
  method: string,
  path: string,
  body?: unknown,
) {
  const init: RequestInit = { method };
  if (body !== undefined) {
    init.headers = { 'Content-Type': 'application/json' };
    init.body = JSON.stringify(body);
  }
  const res = await fetch(new Request(`http://localhost${path}`, init));
  const data = await res.json();
  return { status: res.status, data };
}

describe('CORE Spec Verification', () => {
  test('1. migrate on fresh DB sets user_version=LATEST, foreign_keys=1; user_version=99 throws db_newer_than_app', () => {
    const db = openDb(':memory:');
    const uv = db.query<{ user_version: number }, []>('PRAGMA user_version').get();
    const fk = db.query<{ foreign_keys: number }, []>('PRAGMA foreign_keys').get();
    expect(uv?.user_version).toBe(LATEST_SCHEMA_VERSION);
    expect(fk?.foreign_keys).toBe(1);
    db.close();

    const newer = new Database(':memory:');
    newer.exec('PRAGMA user_version = 99;');
    expect(() => {
      const { migrate } = require('../src/server/db.ts');
      migrate(newer);
    }).toThrow('db_newer_than_app');
    newer.close();
  });

  test('schema v2: an existing v1 DB gains the donkeykong franchise; tracks and favorites survive', () => {
    // Recreate the v1 schema exactly as shipped before the DK playlist.
    const dir = mkdtempSync(join(tmpdir(), 'nc-migrate-'));
    const dbPath = join(dir, 'chess.db');
    const raw = new Database(dbPath);
    raw.exec(`CREATE TABLE tracks (
      id TEXT PRIMARY KEY NOT NULL,
      franchise TEXT NOT NULL CHECK (franchise IN ('mario','zelda','kirby','sonic','pacman','minecraft','other')),
      title TEXT NOT NULL,
      composer TEXT,
      youtube_id TEXT CHECK (youtube_id IS NULL OR length(youtube_id) = 11),
      audio_file TEXT,
      sort INTEGER NOT NULL
    );`);
    raw.exec(`CREATE TABLE favorites (
      track_id TEXT PRIMARY KEY NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
      created_at INTEGER NOT NULL
    );`);
    raw.exec("INSERT INTO tracks (id, franchise, title, sort) VALUES ('old-track', 'mario', 'Old', 1);");
    raw.exec("INSERT INTO favorites (track_id, created_at) VALUES ('old-track', 123);");
    raw.exec('PRAGMA user_version = 1;');
    raw.close();

    const db = openDb(dbPath);
    const uv = db.query<{ user_version: number }, []>('PRAGMA user_version').get();
    expect(uv?.user_version).toBe(LATEST_SCHEMA_VERSION);
    // Old data survives the rebuild.
    const old = db.query<{ id: string }, [string]>('SELECT id FROM tracks WHERE id = ?').get('old-track');
    expect(old?.id).toBe('old-track');
    const fav = db.query<{ track_id: string }, []>('SELECT track_id FROM favorites').get();
    expect(fav?.track_id).toBe('old-track');
    // The new CHECK accepts donkeykong tracks.
    db.exec("INSERT INTO tracks (id, franchise, title, sort) VALUES ('dk', 'donkeykong', 'DK', 2);");
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });

  test('2. POST /matches with same team on both sides succeeds with START_FEN, ply=0, active', async () => {
    const { fetch } = makeApp();
    const { status, data } = await reqJson(fetch, 'POST', '/api/v1/matches', {
      whiteTeam: 'mario',
      blackTeam: 'mario',
      mode: 'local',
    });
    expect(status).toBe(201);
    expect(data.fen).toBe(START_FEN);
    expect(data.ply).toBe(0);
    expect(data.status).toBe('active');
  });

  test('3. POST /matches with mode=bot and no botLevel returns 400 with fields.botLevel', async () => {
    const { fetch } = makeApp();
    const { status, data } = await reqJson(fetch, 'POST', '/api/v1/matches', {
      whiteTeam: 'mario',
      blackTeam: 'zelda',
      mode: 'bot',
      botColor: 'b',
    });
    expect(status).toBe(400);
    expect(data.fields?.botLevel).toBeDefined();
  });

  test('4. POST /matches with invalid whiteTeam returns 400 with fields.whiteTeam', async () => {
    const { fetch } = makeApp();
    const { status, data } = await reqJson(fetch, 'POST', '/api/v1/matches', {
      whiteTeam: 'luigi',
      blackTeam: 'zelda',
      mode: 'local',
    });
    expect(status).toBe(400);
    expect(data.fields?.whiteTeam).toBeDefined();
  });

  test('5. Fool\'s mate ends in checkmate with winner=b, ply=4, san=Qh4#', async () => {
    const { fetch } = makeApp();
    const created = await reqJson(fetch, 'POST', '/api/v1/matches', {
      whiteTeam: 'mario',
      blackTeam: 'zelda',
      mode: 'local',
    });
    const id = created.data.id;
    const moves = [
      { from: 'f2', to: 'f3', expectedPly: 0 },
      { from: 'e7', to: 'e5', expectedPly: 1 },
      { from: 'g2', to: 'g4', expectedPly: 2 },
      { from: 'd8', to: 'h4', expectedPly: 3 },
    ];
    let last: any;
    for (const m of moves) {
      last = await reqJson(fetch, 'POST', `/api/v1/matches/${id}/moves`, m);
      expect(last.status).toBe(200);
    }
    expect(last.data.match.status).toBe('checkmate');
    expect(last.data.match.winner).toBe('b');
    expect(last.data.match.ply).toBe(4);
    expect(last.data.move.san).toBe('Qh4#');
  });

  test('6. Illegal move e2e5 returns 400 illegal_move and does not persist', async () => {
    const { db, fetch } = makeApp();
    const created = await reqJson(fetch, 'POST', '/api/v1/matches', {
      whiteTeam: 'mario',
      blackTeam: 'zelda',
      mode: 'local',
    });
    const id = created.data.id;
    const { status, data } = await reqJson(fetch, 'POST', `/api/v1/matches/${id}/moves`, {
      from: 'e2',
      to: 'e5',
      expectedPly: 0,
    });
    expect(status).toBe(400);
    expect(data.code).toBe('illegal_move');
    const count = db.query<{ c: number }, []>('SELECT COUNT(*) AS c FROM moves').get();
    expect(count?.c).toBe(0);
  });

  test('7. Stale expectedPly returns 409 stale_ply', async () => {
    const { fetch } = makeApp();
    const created = await reqJson(fetch, 'POST', '/api/v1/matches', {
      whiteTeam: 'mario',
      blackTeam: 'zelda',
      mode: 'local',
    });
    const { status, data } = await reqJson(fetch, 'POST', `/api/v1/matches/${created.data.id}/moves`, {
      from: 'e2',
      to: 'e4',
      expectedPly: 5,
    });
    expect(status).toBe(409);
    expect(data.code).toBe('stale_ply');
  });

  test('8. Move after checkmate returns 409 match_over and leaves moves unchanged', async () => {
    const { db, fetch } = makeApp();
    const created = await reqJson(fetch, 'POST', '/api/v1/matches', {
      whiteTeam: 'mario',
      blackTeam: 'zelda',
      mode: 'local',
    });
    const id = created.data.id;
    for (const [from, to, expectedPly] of [
      ['f2', 'f3', 0],
      ['e7', 'e5', 1],
      ['g2', 'g4', 2],
      ['d8', 'h4', 3],
    ] as const) {
      await reqJson(fetch, 'POST', `/api/v1/matches/${id}/moves`, { from, to, expectedPly });
    }
    const { status, data } = await reqJson(fetch, 'POST', `/api/v1/matches/${id}/moves`, {
      from: 'a2',
      to: 'a3',
      expectedPly: 4,
    });
    expect(status).toBe(409);
    expect(data.code).toBe('match_over');
    const count = db.query<{ c: number }, []>('SELECT COUNT(*) AS c FROM moves').get();
    expect(count?.c).toBe(4);
  });

  test('9. Pawn promotion required on last rank', async () => {
    const { fetch } = makeApp();
    const created = await reqJson(fetch, 'POST', '/api/v1/matches', {
      whiteTeam: 'mario',
      blackTeam: 'zelda',
      mode: 'local',
    });
    const id = created.data.id;
    const seq = [
      ['a2', 'a4', 0],
      ['b7', 'b5', 1],
      ['a4', 'b5', 2],
      ['a7', 'a6', 3],
      ['b5', 'a6', 4],
      ['b8', 'c6', 5],
      ['a6', 'a7', 6],
      ['c6', 'b8', 7],
    ] as const;
    for (const [from, to, expectedPly] of seq) {
      const r = await reqJson(fetch, 'POST', `/api/v1/matches/${id}/moves`, { from, to, expectedPly });
      expect(r.status).toBe(200);
    }
    const noPromo = await reqJson(fetch, 'POST', `/api/v1/matches/${id}/moves`, {
      from: 'a7',
      to: 'b8',
      expectedPly: 8,
    });
    expect(noPromo.status).toBe(400);
    expect(noPromo.data.code).toBe('illegal_move');

    const withPromo = await reqJson(fetch, 'POST', `/api/v1/matches/${id}/moves`, {
      from: 'a7',
      to: 'b8',
      promotion: 'q',
      expectedPly: 8,
    });
    expect(withPromo.status).toBe(200);
    expect(withPromo.data.move.san).toMatch(/=Q[+#]?$/);
  });

  test('10. Capture records captured piece', async () => {
    const { fetch } = makeApp();
    const created = await reqJson(fetch, 'POST', '/api/v1/matches', {
      whiteTeam: 'mario',
      blackTeam: 'zelda',
      mode: 'local',
    });
    const id = created.data.id;
    await reqJson(fetch, 'POST', `/api/v1/matches/${id}/moves`, { from: 'e2', to: 'e4', expectedPly: 0 });
    await reqJson(fetch, 'POST', `/api/v1/matches/${id}/moves`, { from: 'd7', to: 'd5', expectedPly: 1 });
    const cap = await reqJson(fetch, 'POST', `/api/v1/matches/${id}/moves`, { from: 'e4', to: 'd5', expectedPly: 2 });
    expect(cap.status).toBe(200);
    expect(cap.data.move.captured).toBe('p');
  });

  test('11. Threefold repetition yields status=draw, winner=null', async () => {
    const { fetch } = makeApp();
    const created = await reqJson(fetch, 'POST', '/api/v1/matches', {
      whiteTeam: 'mario',
      blackTeam: 'zelda',
      mode: 'local',
    });
    const id = created.data.id;
    const cycle = [
      ['g1', 'f3'],
      ['g8', 'f6'],
      ['f3', 'g1'],
      ['f6', 'g8'],
    ] as const;
    let ply = 0;
    let last: any;
    for (let rep = 0; rep < 2; rep++) {
      for (const [from, to] of cycle) {
        last = await reqJson(fetch, 'POST', `/api/v1/matches/${id}/moves`, { from, to, expectedPly: ply });
        expect(last.status).toBe(200);
        ply++;
      }
    }
    expect(last.data.match.status).toBe('draw');
    expect(last.data.match.winner).toBeNull();
  });

  test('12. Resign updates status=resigned, winner=opposite; second resign returns 409', async () => {
    const { fetch } = makeApp();
    const created = await reqJson(fetch, 'POST', '/api/v1/matches', {
      whiteTeam: 'mario',
      blackTeam: 'zelda',
      mode: 'local',
    });
    const id = created.data.id;
    const r1 = await reqJson(fetch, 'POST', `/api/v1/matches/${id}/resign`, { color: 'w' });
    expect(r1.status).toBe(200);
    expect(r1.data.status).toBe('resigned');
    expect(r1.data.winner).toBe('b');

    const r2 = await reqJson(fetch, 'POST', `/api/v1/matches/${id}/resign`, { color: 'b' });
    expect(r2.status).toBe(409);
  });

  test('13. Settings PUT validation and persistence', async () => {
    const { fetch } = makeApp();
    const bad = await reqJson(fetch, 'PUT', '/api/v1/settings', { volume: 2 });
    expect(bad.status).toBe(400);
    expect(bad.data.fields?.volume).toBeDefined();

    const good = await reqJson(fetch, 'PUT', '/api/v1/settings', { volume: 0.3 });
    expect(good.status).toBe(200);
    expect(good.data.volume).toBe(0.3);

    const getRes = await reqJson(fetch, 'GET', '/api/v1/settings');
    expect(getRes.status).toBe(200);
    expect(getRes.data.volume).toBe(0.3);
  });

  test('14. seedTracks is idempotent and preserves favorites', async () => {
    const { db, fetch } = makeApp();
    const playlist = {
      version: 1 as const,
      tracks: [
        { id: 't1', franchise: 'mario' as const, title: 'Track 1', youtubeId: 'NTa6Xbzfq1U', sort: 1 },
        { id: 't2', franchise: 'zelda' as const, title: 'Track 2', youtubeId: 'cGufy1PAeTU', sort: 2 },
      ],
    };
    seedTracks(db, playlist);
    await reqJson(fetch, 'PUT', '/api/v1/tracks/t1/favorite', { favorite: true });
    seedTracks(db, playlist);

    const tracksCount = db.query<{ c: number }, []>('SELECT COUNT(*) AS c FROM tracks').get()?.c;
    const favCount = db.query<{ c: number }, []>('SELECT COUNT(*) AS c FROM favorites').get()?.c;
    expect(tracksCount).toBe(2);
    expect(favCount).toBe(1);
  });

  test('15. Path traversal returns 404; SPA route returns 200 index.html', async () => {
    const { fetch } = makeApp();
    const r1 = await fetch({ url: 'http://localhost/../../etc/passwd', method: 'GET', headers: new Headers() } as Request);
    expect(r1.status).toBe(404);
    const r2 = await fetch({ url: 'http://localhost/%2e%2e/secret', method: 'GET', headers: new Headers() } as Request);
    expect(r2.status).toBe(404);

    const spa = await fetch(new Request('http://localhost/play/abc'));
    expect(spa.status).toBe(200);
    const body = await spa.text();
    const expected = readFileSync(join(process.cwd(), 'public/index.html'), 'utf8');
    expect(body).toBe(expected);
  });

  test('16. Concurrent POST .../moves with same expectedPly yields one 200 and one 409', async () => {
    const { fetch } = makeApp();
    const created = await reqJson(fetch, 'POST', '/api/v1/matches', {
      whiteTeam: 'mario',
      blackTeam: 'zelda',
      mode: 'local',
    });
    const id = created.data.id;
    const [a, b] = await Promise.all([
      reqJson(fetch, 'POST', `/api/v1/matches/${id}/moves`, { from: 'e2', to: 'e4', expectedPly: 0 }),
      reqJson(fetch, 'POST', `/api/v1/matches/${id}/moves`, { from: 'd2', to: 'd4', expectedPly: 0 }),
    ]);
    const statuses = [a.status, b.status].sort((x, y) => x - y);
    expect(statuses).toEqual([200, 409]);
  });

  test('17. Starting server with unwritable CHESS_DB_PATH exits 1 with single stderr line', async () => {
    const proc = Bun.spawn([process.execPath, 'run', 'src/server/index.ts'], {
      cwd: process.cwd(),
      env: { ...process.env, CHESS_DB_PATH: '/proc/1/invalid/chess.db', PORT: '0' },
      stdout: 'pipe',
      stderr: 'pipe',
    });
    const code = await proc.exited;
    const stderr = await new Response(proc.stderr).text();
    expect(code).toBe(1);
    expect(stderr.trim().split('\n').length).toBe(1);
  });
});

describe('static asset cache policy', () => {
  test('assets revalidate instead of immutable caching (stale-deploy bug)', async () => {
    const db = openDb(':memory:');
    const handler = createFetchHandler(db, 'public');
    const res = await handler(new Request('http://localhost/dist/main.css'));
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-cache');
  });

  test('the HTML document is never cached (phone browsers must see every deploy)', async () => {
    const db = openDb(':memory:');
    const handler = createFetchHandler(db, 'public');
    const res = await handler(new Request('http://localhost/'));
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });
});
