import { Database } from 'bun:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { FRANCHISES, type Franchise } from '../shared/types.ts';

export const LATEST_SCHEMA_VERSION = 2;

export const MIGRATION_V1_SQL = `
CREATE TABLE matches (
  id          TEXT PRIMARY KEY NOT NULL,
  white_team  TEXT NOT NULL CHECK (white_team IN ('mario','zelda','kirby','sonic','pacman','minecraft','donkeykong')),
  black_team  TEXT NOT NULL CHECK (black_team IN ('mario','zelda','kirby','sonic','pacman','minecraft','donkeykong')),
  mode        TEXT NOT NULL CHECK (mode IN ('local','bot')),
  bot_color   TEXT CHECK (bot_color IN ('w','b')),
  bot_level   INTEGER CHECK (bot_level BETWEEN 0 AND 20),
  status      TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','checkmate','stalemate','draw','resigned')),
  winner      TEXT CHECK (winner IN ('w','b')),
  fen         TEXT NOT NULL,
  ply         INTEGER NOT NULL DEFAULT 0 CHECK (ply >= 0),
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL,
  CHECK ((mode = 'bot' AND bot_color IS NOT NULL AND bot_level IS NOT NULL) OR
         (mode = 'local' AND bot_color IS NULL AND bot_level IS NULL)),
  CHECK ((status IN ('checkmate','resigned') AND winner IS NOT NULL) OR
         (status NOT IN ('checkmate','resigned') AND winner IS NULL))
);
CREATE INDEX idx_matches_updated ON matches (updated_at DESC);

CREATE TABLE moves (
  match_id   TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  ply        INTEGER NOT NULL CHECK (ply >= 1),
  from_sq    TEXT NOT NULL CHECK (from_sq GLOB '[a-h][1-8]'),
  to_sq      TEXT NOT NULL CHECK (to_sq GLOB '[a-h][1-8]'),
  promotion  TEXT CHECK (promotion IN ('q','r','b','n')),
  san        TEXT NOT NULL,
  captured   TEXT CHECK (captured IN ('p','n','b','r','q')),
  fen_after  TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (match_id, ply)
);

CREATE TABLE settings (
  key   TEXT PRIMARY KEY NOT NULL CHECK (key IN ('volume','lastWhiteTeam','lastBlackTeam','lastMode','botPreset','mirrorOpponentHud','autoFlip','reducedMotion')),
  value TEXT NOT NULL
);

CREATE TABLE tracks (
  id         TEXT PRIMARY KEY NOT NULL,
  franchise  TEXT NOT NULL CHECK (franchise IN ('mario','zelda','kirby','sonic','pacman','minecraft','other')),
  title      TEXT NOT NULL,
  composer   TEXT,
  youtube_id TEXT CHECK (youtube_id IS NULL OR length(youtube_id) = 11),
  audio_file TEXT,
  sort       INTEGER NOT NULL
);

CREATE TABLE favorites (
  track_id   TEXT PRIMARY KEY NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL
);

`;

export const MIGRATION_V2_SQL = `
CREATE TABLE tracks_v2 (
  id         TEXT PRIMARY KEY NOT NULL,
  franchise  TEXT NOT NULL CHECK (franchise IN ('mario','zelda','kirby','sonic','pacman','minecraft','donkeykong','other')),
  title      TEXT NOT NULL,
  composer   TEXT,
  youtube_id TEXT CHECK (youtube_id IS NULL OR length(youtube_id) = 11),
  audio_file TEXT,
  sort       INTEGER NOT NULL
);
INSERT INTO tracks_v2 SELECT id, franchise, title, composer, youtube_id, audio_file, sort FROM tracks;
DROP TABLE tracks;
ALTER TABLE tracks_v2 RENAME TO tracks;
`;


export function migrate(db: Database): void {
  const row = db.query<{ user_version: number }, []>('PRAGMA user_version').get();
  const currentVersion = row?.user_version ?? 0;

  if (currentVersion > LATEST_SCHEMA_VERSION) {
    throw new Error('db_newer_than_app');
  }

  if (currentVersion < 1) {
    const runV1 = db.transaction(() => {
      db.exec(MIGRATION_V1_SQL);
      db.exec('PRAGMA user_version = 1;');
    });
    runV1.immediate();
  }

  if (currentVersion < 2) {
    // The v1 schema froze the music franchise list into a CHECK constraint;
    // rebuild the tracks table so 'donkeykong' tracks can be seeded. Runs
    // with foreign_keys OFF (see openDb) so favorites rows are not cascaded
    // away when the old table is dropped.
    const runV2 = db.transaction(() => {
      db.exec(MIGRATION_V2_SQL);
      db.exec('PRAGMA user_version = 2;');
    });
    runV2.immediate();
  }
}

export function openDb(dbPath: string): Database {
  if (dbPath !== ':memory:') {
    mkdirSync(dirname(dbPath), { recursive: true });
  }
  const db = new Database(dbPath);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
  // Migrations run with foreign_keys disabled so table rebuilds cannot
  // cascade-delete dependent rows; normal operation re-enables them.
  db.exec('PRAGMA foreign_keys = OFF;');
  migrate(db);
  db.exec('PRAGMA foreign_keys = ON;');
  return db;
}

export interface PlaylistEntryInput {
  id: string;
  franchise: Franchise;
  title: string;
  composer?: string | null;
  youtubeId?: string | null;
  audioFile?: string | null;
  sort: number;
}

export interface PlaylistFileInput {
  version: 1;
  tracks: PlaylistEntryInput[];
}

export function validatePlaylist(raw: unknown): { ok: true; value: PlaylistFileInput } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Playlist must be an object' };
  }
  const obj = raw as Record<string, unknown>;
  if (obj.version !== 1) {
    return { ok: false, error: 'Playlist version must be 1' };
  }
  if (!Array.isArray(obj.tracks)) {
    return { ok: false, error: 'Playlist tracks must be an array' };
  }
  const seenIds = new Set<string>();
  const tracks: PlaylistEntryInput[] = [];
  for (let i = 0; i < obj.tracks.length; i++) {
    const t = obj.tracks[i] as Record<string, unknown> | null;
    if (!t || typeof t !== 'object') {
      return { ok: false, error: `Track ${i} must be an object` };
    }
    if (typeof t.id !== 'string' || t.id.trim() === '') {
      return { ok: false, error: `Track ${i} missing id` };
    }
    if (seenIds.has(t.id)) {
      return { ok: false, error: `Duplicate track id: ${t.id}` };
    }
    seenIds.add(t.id);

    if (typeof t.franchise !== 'string' || !FRANCHISES.includes(t.franchise as Franchise)) {
      return { ok: false, error: `Track ${t.id} has invalid franchise` };
    }
    if (typeof t.title !== 'string' || t.title.trim() === '') {
      return { ok: false, error: `Track ${t.id} missing title` };
    }
    if (t.youtubeId !== undefined && t.youtubeId !== null) {
      if (typeof t.youtubeId !== 'string' || t.youtubeId.length !== 11) {
        return { ok: false, error: `Track ${t.id} youtubeId must be 11 characters` };
      }
    }
    if (t.audioFile !== undefined && t.audioFile !== null && typeof t.audioFile !== 'string') {
      return { ok: false, error: `Track ${t.id} audioFile must be a string` };
    }
    if (typeof t.sort !== 'number' || !Number.isInteger(t.sort)) {
      return { ok: false, error: `Track ${t.id} sort must be a finite integer` };
    }
    tracks.push({
      id: t.id,
      franchise: t.franchise as Franchise,
      title: t.title,
      composer: typeof t.composer === 'string' ? t.composer : null,
      youtubeId: typeof t.youtubeId === 'string' ? t.youtubeId : null,
      audioFile: typeof t.audioFile === 'string' ? t.audioFile : null,
      sort: t.sort,
    });
  }
  return { ok: true, value: { version: 1, tracks } };
}

export function seedTracks(db: Database, playlist: PlaylistFileInput): void {
  const stmt = db.query(
    `INSERT INTO tracks (id, franchise, title, composer, youtube_id, audio_file, sort)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       franchise = excluded.franchise,
       title = excluded.title,
       composer = excluded.composer,
       youtube_id = excluded.youtube_id,
       audio_file = excluded.audio_file,
       sort = excluded.sort`,
  );

  const tx = db.transaction(() => {
    for (const track of playlist.tracks) {
      if (!track.youtubeId && !track.audioFile) {
        console.error(`Skipping track "${track.id}": neither youtubeId nor audioFile provided`);
        continue;
      }
      stmt.run(
        track.id,
        track.franchise,
        track.title,
        track.composer ?? null,
        track.youtubeId ?? null,
        track.audioFile ?? null,
        track.sort,
      );
    }
  });
  tx.immediate();
}
