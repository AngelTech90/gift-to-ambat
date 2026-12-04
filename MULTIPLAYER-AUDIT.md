# Multiplayer Audit — Nintendo Chess (`gift-to-ambat`)

> Full project radiography prepared as the base for adding multiplayer.
> Generated 2026-12-05 at HEAD `1bb6a9b` (main). Live: https://gift-to-ambat.fly.dev

---

## 1. Stack

| Layer | Technology | Notes |
|---|---|---|
| Runtime | Bun 1.x | server, bundler, test runner, SQLite (`bun:sqlite`) |
| Language | TypeScript (strict, `exactOptionalPropertyTypes`) | `tsc --noEmit` typecheck |
| UI | React 19 | hash-based routing, no router lib |
| Chess engine | `chess.js ^1.4` | **both client and server** (server validates moves) |
| Bot | Stockfish ^19 (WASM) | runs **client-side** in a Web Worker |
| Styling | CSS Modules + global CSS custom props | custom Bun plugin in `scripts/build-client.ts` (Bun drops CSS-module class maps; plugin scopes `Component_class_hash` and injects the map) |
| Persistence | SQLite file (`CHESS_DB_PATH`) | schema-migrated v1→v2 |
| Deploy | Fly.io (region `ewr`), Dockerfile `oven/bun:1.1-alpine` | volume `app_storage` → `/data` |

## 2. Repository map

```
src/
  shared/types.ts      # the contract layer: DTOs, TeamId/Franchise enums, START_FEN, Result<T,E>
  server/
    index.ts           # Bun.serve bootstrap, static file serving, SPA fallback
    app.ts             # ALL HTTP routing (~690 lines, manual pathname matching)
    db.ts              # SQLite schema, migrations (LATEST_SCHEMA_VERSION=2)
  client/
    App.tsx            # hash router: #/ (lobby), #/teams?mode=local|bot, #/play/:id, #/history
    api.ts             # typed fetch wrapper returning Result<T, ApiError>
    gameReducer.ts     # client match state machine
    chessLogic.ts      # client-side legal-move helpers (chess.js)
    teams.ts           # 7 team definitions (names, themeColor, piece character names)
    animSets.ts        # per-team/piece frame-strip registry (idle/walk), built-in STRIPS
    spriteAnimation.ts # strip engine: resolveStrip, pieceStripState, stripFluidStyle, validateStrip
    sprites.ts         # SpriteManifest types (manifest.json per build)
    buildId.ts         # BUILD_ID cache-busting (define-injected; git fallback)
    bot/               # BotController, protocol, worker (Stockfish)
    player/            # music player (MiniPlayer, PlayerProvider, PlayerSheet, queue)
    screens/           # Lobby, TeamSelect, GameScreen, History, KingIcon
    components/        # Board, PieceSprite, PlayerHud, PromotionSheet, ResultCard + CSS
public/
  assets/sprites/      # manifest.json + 42 piece sprites (all real 2D now)
  assets/anim/         # frame strips (*.idle.png / *.walk.png + .json sidecars)
  index.html           # BUILD_ID placeholder-stamped, served no-store
assets/                # source sprite sheets (official rips)
scripts/               # build-client, build-manifest, import-sprites, slice-strip, sr-fetch (CDP), etc.
data/                  # sprite-crops.json (crop map for the sheet pipeline)
tests/                 # bun tests: core, bot-assets, music, ui (+ src/client/spriteAnimation.test.ts)
```

## 3. HTTP API (all under `/api/v1`)

| Method | Route | Purpose |
|---|---|---|
| GET | `/health` | liveness, returns `{ ok: true, schema: 1 }` |
| GET | `/matches?limit=1..50` | match list (summaries) |
| POST | `/matches` | create match (`whiteTeam`, `blackTeam`, `mode`, `botColor`, `botLevel`) |
| GET | `/matches/:id` | full match incl. move list |
| POST | `/matches/:id/moves` | apply a move — **server re-validates with chess.js against stored FEN**, ply-guard (`stale_ply`), `illegal_move`, `match_over` |
| POST | `/matches/:id/resign` | resign by `color` |
| GET/PUT | `/settings` | single-user settings row (volume, last teams, botPreset, reducedMotion…) |
| GET | `/tracks?franchise=` | music playlist |
| POST/DELETE | `/tracks/:id/favorite` | favorite toggle |

Error envelope: `{ error, code, fields? }` with `ErrorCode` union (`bad_request`, `illegal_move`, `stale_ply`, `match_over`, `not_found`, `method_not_allowed`, `internal`). All handlers return `Result<T, ApiError>` shapes client-side.

**Key multiplayer fact:** moves are already **server-authoritative** — the server replays stored moves through chess.js inside an immediate transaction and rejects stale/illegal ones. The client renders server state (`fen`, `moves[]`, `ply`). This is the single most important property for multiplayer: a transport layer can be bolted on without changing the rules engine.

## 4. Database schema (SQLite)

- `matches` — id (UUID), white_team/black_team (CHECK enum of 7 teams), mode (`local|bot`), bot_color/bot_level, status (`active|checkmate|stalemate|draw|resigned`), winner, fen, ply, timestamps. CHECK: bot mode requires bot_color+bot_level; terminal status requires winner.
- `moves` — (match_id, ply) PK, from_sq/to_sq GLOB `[a-h][1-8]`, promotion, san, captured, fen_after. CHECKs mirror DTOs.
- `settings` — single-row key/value-ish settings table.
- `tracks`, `favorites`, `tracks_v2` — music playlist (v2 migration added `donkeykong` franchise to the CHECK via table rebuild with `foreign_keys OFF`).

Migrations: `MIGRATION_V2_SQL` pattern in `db.ts`, `LATEST_SCHEMA_VERSION` guard. Multiplayer will need **v3** (e.g. `players`, `match_players`, presence, or a `revision` column for optimistic concurrency).

## 5. Client architecture

- **Routing**: hash-only (`parseHash` in App.tsx). No history API — deep links like `#/play/<uuid>` already work and are shareable.
- **GameScreen** loads match via `api.getMatch`, drives `gameReducer`, applies user moves locally through chess.js *optimistically*, then POSTs; server response is the source of truth. Bot moves come from the Stockfish worker; board animations (glide/walk/attack/capture-ghost) run on `PieceSprite` + strip engine.
- **TeamSelect**: 7 franchises × carousel pickers (white/black), KingIcon animated kings.
- **SettingsContext**: exposes `settings` + `updateSettings` + `isReducedMotion` (respects system + manual override; global CSS kills animations under `[data-reduced-motion='true']`).
- **Music player**: Provider wraps the whole app; MiniPlayer docked bottom (uses `--mini-player-h`).

## 6. Sprite/animation pipeline (recently completed, S6)

- All **42 slots** (7 teams × 6 piece types) are real 2D sprites; no 3D renders remain.
- `data/sprite-crops.json` → `scripts/import-sprites.ts` (Python knockout, per-slot targetH) → `public/assets/sprites/`.
- Walk/idle strips: `scripts/slice-strip.py` (`square: true` required, `flipX`, `key/tol` chroma mode) → `public/assets/anim/*.idle|walk.png` → registered in `src/client/animSets.ts` with frames/fps metadata; coverage is asserted by tests.
- Cache-busting: `bust()` (BUILD_ID) on strip URLs; manifest regenerated per build with per-sprite `?v=` stamps; HTML served `no-store`.
- ⚠️ Re-running `bun run import` re-imports ALL slots and can silently regress sprites — check `git diff` before committing rewrites.

## 7. Build & deploy

- `bun run build` = assets (placeholders, manifest, engine copy) + client bundle (`public/dist/`) + server compile (`dist/nintendo-chess`).
- Bun-plugin gotcha: CSS Modules need the custom plugin in `scripts/build-client.ts`; do not replace with vanilla bundling.
- Fly: `fly.toml` — internal port 3000, volume at `/data` (`CHESS_DB_PATH=/data/chess.db`), auto stop/start machines.
- Verify live deploys by **content**, not BUILD_ID stamp: sha256 remote vs local of key assets + grep bundle for distinctive strings; stamps can go stale.

## 8. Tests & quality gates

- `bun test`: **60 pass / 0 fail** (268 expects) across `tests/core|bot-assets|music|ui` + `spriteAnimation.test.ts`.
- `bun run typecheck`: clean.
- No e2e framework; visual verification done via Playwright (Python) headless screenshots (this session: new Lobby verified, zero page errors).

## 9. Multiplayer insertion analysis (the reason for this audit)

### What multiplayer can reuse as-is
1. **Server-authoritative move application** (§3) — transport-agnostic; a WS layer can call the same transaction logic.
2. **DTO contract layer** (`shared/types.ts`) — one file to extend with lobby/room/session types.
3. **Hash deep-links** `#/play/:id` — a room link is already a shareable URL.
4. **Match persistence** — games survive disconnects today (resume card on Lobby).
5. **Settings + reduced-motion + audio** — player-local, untouched by multiplayer.

### Gaps multiplayer must close
1. **No user identity** — no auth, no player table; white/black are just team enums. Need at minimum a lightweight identity (nickname + client token, or device id) and `match_players`.
2. **No polling/push of match state** — client currently fetches on load and after own moves. Two clients on one match never sync. Options: WebSocket (Bun supports WS natively in `Bun.serve`) or SSE + POST, or short-poll `GET /matches/:id?since=ply`.
3. **Turn ownership not enforced** — server validates legality but not *who* may move (both local players share one client). Multiplayer needs "color → session" binding; the `stale_ply` guard helps but isn't identity.
4. **`mode: 'local' | 'bot'`** — enum will need `'online'` (DB CHECK migration v3, same pattern as the v2 tracks rebuild).
5. **Optimistic local apply** — fine for pass-&-play; online should render server-confirmed state only (or keep optimism with rollback on `stale_ply`/`illegal_move`).
6. **Single SQLite writer** — OK at gift scale; SQLite WAL + immediate transactions already used. No Postgres needed for 2-player casual.
7. **Bot worker is client-side** — no conflict with server multiplayer, but bot-vs-online semantics should stay disjoint (`mode` discriminates).
8. **Presence/lobby** — no rooms concept; simplest path: "challenge link" = create match with `mode:'online'` + share `#/play/:id`; second visitor claims a color (needs a claim endpoint + identity).

### Suggested phase order
1. **v3 migration**: add `mode='online'` + `claimedWhite`/`claimedBlack` tokens (or players table).
2. **Sync loop**: SSE stream of match changes (or WS channel per match id) pushing `MatchDTO` after every accepted move — reuse existing loadMatch.
3. **Claim/identity**: minimal — first visitor claims white, link owner black; store a random token in localStorage.
4. **UI**: TeamSelect gains an "Online" path; GameScreen shows opponent-connected/present state; Lobby gets "Create online match" + copy-link.
5. **Hardening**: reconnect (client refetches on focus — pattern exists), stale-tab detection, spectator mode (read-only GET already supports it).

## 10. Known operational notes (from session history)

- Spriters Resource only fetchable via user's Chrome CDP (`scripts/sr-fetch.py`, port 9222).
- `oven/bun:1.1-alpine` has no git — BUILD_ID git fallback must stay try/catch.
- SQLite enum CHECKs bake into the DB — every enum extension needs a real migration (foreign_keys OFF during rebuild).
- `data/` volume on Fly persists the DB; never run destructive migrations without backup.
- Commit/push/deploy remain explicit user decisions (never auto-deploy).
