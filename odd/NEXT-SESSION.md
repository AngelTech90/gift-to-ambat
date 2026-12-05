# NEXT SESSION — gift-to-ambat (Nintendo Chess)

Saved 2026-12-05 before compaction. Read this first, then
`odd/tasks/multiplayer-update.md` (specs S1-S5, tasks T1-T6, Log L1-L2)
and recent Engram records: `gift-to-ambat-multiplayer-prep`,
`odd/multiplayer-update/tasks`.

## State at save time

- Branch: `feature/multiplayer-update` (created from `main` @ `1bb6a9b`).
- Commits on branch:
  - `22f5b83` feat(ui): animated lobby menu + project audits
  - `1eeaa40` feat(multiplayer): accounts, social, WS live hub + v3 migration
- Working tree: clean except untracked `new-4/`, `new-5/`,
  `nintendo-chess-repo.zip` (upstream payload artifacts).
- No git remote configured yet (`git remote -v` empty). `gh` authenticated as
  `AngelTech90` (https).
- Dev server may be running on :3000 (`bun --hot run src/server/index.ts`,
  logs `/tmp/gta-dev.log`). Stop it before copying `data/chess.db` — the WAL
  must be checkpointed for a consistent copy.
- `data/chess.db` is at schema v2; v3 migration runs at boot.

## Verified gates (last run, all green)

- `bun run typecheck` clean
- `bun run build` clean (assets + engine + client 21 CSS chunks + server bin)
- `bun test` **144 pass / 0 fail** (12 files, 836 expects)
- `BASE=http://localhost:3000 bun run scripts/smoke-multiplayer.ts`
  **SMOKE TEST PASSED** — 19/19 (health schema 3, register x2, WS hello x2,
  friend request/accept, friends nudge push, live chat push, challenge
  create+push, accept duel with teams, white/black binding, match push,
  white move accepted, move push to opponent, bad WS token refused, SPA)

## Applied decisions (owner, 2026-12-05)

1. Pokémon lobby DROPPED — duel entry styled on the existing Nintendo Chess
   Lobby. Zero new assets, license-safe.
2. Identity = unique name + password accounts (SQLite-enforced, scrypt) with
   optional TOTP 2FA. Per-match seat tokens remain ONLY as the WS transport
   credential (SHA-256-hashed server-side).

## Work in flight when saved (instructions 1-4)

1. Ship prep: create remote + push branch + open PR.
2. Deploy check: rehearse v3 migration on a copy of `data/chess.db`; check
   `flyctl` availability. No deploy without explicit `fly deploy` order.
3. Product polish, chosen target: **guest access regression** — `Gate` in
   `src/client/App.tsx` currently forces `AuthScreen` before anything, so
   pass-&-play, bot play and history now require an account. Fix: render the
   Lobby for guests, allow `teams?mode=local|bot`, `play/:id`, `history`;
   gate only `duels|friends|chat|inbox`; add Sign in / Sign out affordance in
   the Lobby.
4. Cleanup: fold `close-out.md` content into `odd/tasks/multiplayer-update.md`
   and delete it; ignore/remove payload artifacts (`new-*/`,
   `nintendo-chess-repo.zip`).

## Resume rules

- Commit only work-unit commits on `feature/multiplayer-update`; push/PR are
  owner-authorized for this pass, deploy is NOT.
- Never replace the server-authoritative chess.js move transaction.
- Keep the Bun CSS Modules plugin in `scripts/build-client.ts`.
- After any client change: typecheck + build + full `bun test`; for UI flows
  take headless screenshots and check zero page errors.
- `bun` is not on PATH for npm scripts: `export PATH="$HOME/.bun/bin:$PATH"`.
- Do not delete `public/assets/music/` (109 MB, gitignored) or the live DB.
