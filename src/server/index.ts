import { existsSync, readFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { openDb, seedTracks, validatePlaylist } from './db.ts';
import { createFetchHandler } from './app.ts';
import { createLiveHub, type WsData } from './live.ts';

function resolveDataFile(relPath: string): string {
  const fromCwd = resolve(process.cwd(), relPath);
  if (existsSync(fromCwd)) return fromCwd;
  const fromExe = resolve(dirname(process.execPath), '..', relPath);
  if (existsSync(fromExe)) return fromExe;
  const fromExeSame = resolve(dirname(process.execPath), relPath);
  if (existsSync(fromExeSame)) return fromExeSame;
  return fromCwd;
}

function getLanIp(): string | null {
  const nets = networkInterfaces();
  for (const entries of Object.values(nets)) {
    if (!entries) continue;
    for (const net of entries) {
      if (net.family === 'IPv4' && !net.internal) {
        return net.address;
      }
    }
  }
  return null;
}

function main(): void {
  const port = Number(process.env.PORT ?? 3000);
  const dbPath = process.env.CHESS_DB_PATH ?? process.env.DB_PATH ?? './data/chess.db';
  const publicDir = resolveDataFile('public');
  const playlistPath = resolveDataFile('data/playlist.json');

  const db = openDb(dbPath);

  if (existsSync(playlistPath)) {
    const raw = JSON.parse(readFileSync(playlistPath, 'utf8'));
    const validated = validatePlaylist(raw);
    if (!validated.ok) {
      throw new Error(`Invalid playlist: ${validated.error}`);
    }
    seedTracks(db, validated.value);
  }

  const live = createLiveHub(db);
  const handler = createFetchHandler(db, publicDir, live);
  const server = Bun.serve<WsData>({
    port,
    hostname: '0.0.0.0',
    fetch: handler,
    // Live WebSocket channel: authenticated, push-only for clients.
    websocket: { ...live.websocket, idleTimeout: 96 },
  });

  const lanIp = getLanIp();
  console.log(`Nintendo Chess listening on http://0.0.0.0:${server.port} (db: ${dbPath})`);
  if (lanIp) {
    console.log(`Open http://${lanIp}:${server.port} on your phone`);
  }

  const shutdown = () => {
    server.stop(true);
    db.close();
    process.exit(0);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

try {
  main();
} catch (err) {
  const msg = err instanceof Error ? err.message : String(err);
  console.error(`Startup failed: ${msg}`);
  process.exit(1);
}
