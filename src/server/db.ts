import { Database } from 'bun:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { FRANCHISES, type Franchise } from '../shared/types.ts';

export const LATEST_SCHEMA_VERSION = 3;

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

/**
 * v3 — multiplayer expansion.
 *
 * Rebuilds `matches` following the MIGRATION_V2_SQL pattern (foreign_keys OFF
 * around the whole migration, see openDb): the old CHECK froze mode to
 * local|bot, and the audit contract requires a real table rebuild to widen it
 * to online. The rebuild copies the exact production DDL of v1 and adds:
 *   - mode 'online'
 *   - white_player / black_player referencing players(id)
 *   - stricter cross-column CHECKs for all three modes
 * Then adds the social tables: players, sessions, friendships, challenges,
 * messages, notifications.
 */
export const MIGRATION_V3_SQL = `
CREATE TABLE players (
  id            TEXT PRIMARY KEY NOT NULL,
  name          TEXT NOT NULL COLLATE NOCASE UNIQUE CHECK (length(name) BETWEEN 2 AND 24),
  password_hash TEXT NOT NULL,
  totp_secret   TEXT,
  totp_enabled  INTEGER NOT NULL DEFAULT 0 CHECK (totp_enabled IN (0,1)),
  created_at    INTEGER NOT NULL,
  last_seen_at  INTEGER NOT NULL
);

CREATE TABLE matches_v3 (
  id            TEXT PRIMARY KEY NOT NULL,
  white_team    TEXT NOT NULL CHECK (white_team IN ('mario','zelda','kirby','sonic','pacman','minecraft','donkeykong')),
  black_team    TEXT NOT NULL CHECK (black_team IN ('mario','zelda','kirby','sonic','pacman','minecraft','donkeykong')),
  mode          TEXT NOT NULL CHECK (mode IN ('local','bot','online')),
  bot_color     TEXT CHECK (bot_color IN ('w','b')),
  bot_level     INTEGER CHECK (bot_level BETWEEN 0 AND 20),
  white_player  TEXT REFERENCES players(id) ON DELETE SET NULL,
  black_player  TEXT REFERENCES players(id) ON DELETE SET NULL,
  status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','checkmate','stalemate','draw','resigned')),
  winner        TEXT CHECK (winner IN ('w','b')),
  fen           TEXT NOT NULL,
  ply           INTEGER NOT NULL DEFAULT 0 CHECK (ply >= 0),
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL,
  CHECK ((mode = 'bot' AND bot_color IS NOT NULL AND bot_level IS NOT NULL AND white_player IS NULL AND black_player IS NULL) OR
         (mode = 'online' AND white_player IS NOT NULL AND black_player IS NOT NULL AND bot_color IS NULL AND bot_level IS NULL) OR
         (mode = 'local' AND bot_color IS NULL AND bot_level IS NULL AND white_player IS NULL AND black_player IS NULL)),
  CHECK ((status IN ('checkmate','resigned') AND winner IS NOT NULL) OR
         (status NOT IN ('checkmate','resigned') AND winner IS NULL))
);
INSERT INTO matches_v3 (id, white_team, black_team, mode, bot_color, bot_level, white_player, black_player, status, winner, fen, ply, created_at, updated_at)
  SELECT id, white_team, black_team, mode, bot_color, bot_level, NULL, NULL, status, winner, fen, ply, created_at, updated_at FROM matches;
DROP TABLE matches;
ALTER TABLE matches_v3 RENAME TO matches;
CREATE INDEX idx_matches_updated ON matches (updated_at DESC);

CREATE TABLE sessions (
  token      TEXT PRIMARY KEY NOT NULL,
  player_id  TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_sessions_player ON sessions (player_id);

CREATE TABLE friendships (
  id           TEXT PRIMARY KEY NOT NULL,
  requester_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  addressee_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted')),
  created_at   INTEGER NOT NULL,
  responded_at INTEGER,
  CHECK (requester_id <> addressee_id)
);
CREATE UNIQUE INDEX idx_friendships_pair ON friendships (requester_id, addressee_id);

CREATE TABLE challenges (
  id         TEXT PRIMARY KEY NOT NULL,
  from_id    TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  to_id      TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  status     TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','declined')),
  match_id   TEXT REFERENCES matches(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_challenges_to ON challenges (to_id, status);

CREATE TABLE messages (
  id           TEXT PRIMARY KEY NOT NULL,
  sender_id    TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  recipient_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  body         TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 1000),
  challenge_id TEXT REFERENCES challenges(id) ON DELETE SET NULL,
  created_at   INTEGER NOT NULL,
  read_at      INTEGER
);
CREATE INDEX idx_messages_pair ON messages (sender_id, recipient_id, created_at);

CREATE TABLE notifications (
  id         TEXT PRIMARY KEY NOT NULL,
  player_id  TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL CHECK (kind IN ('friend_request','duel_challenge')),
  payload    TEXT NOT NULL DEFAULT '{}',
  ref_id     TEXT,
  created_at INTEGER NOT NULL,
  read_at    INTEGER
);
CREATE INDEX idx_notifications_player ON notifications (player_id, created_at DESC);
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

  if (currentVersion < 3) {
    // Multiplayer expansion: widen the matches mode CHECK to 'online' (table
    // rebuild, same safe pattern as v2) and create the identity/social tables
    // (players, sessions, friendships, challenges, messages, notifications).
    // Existing local/bot matches are preserved with NULL player bindings.
    const runV3 = db.transaction(() => {
      db.exec(MIGRATION_V3_SQL);
      db.exec('PRAGMA user_version = 3;');
    });
    runV3.immediate();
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
