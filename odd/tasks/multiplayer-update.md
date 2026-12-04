# Multiplayer Update Integration (new-5 payload)

Integrating the chatbot's executed multiplayer update (new-5/nintendo-chess,
353 files) into the real working tree: accounts+TOTP, social (friends/chat/
challenges/inbox), WS live hub, v3 migration, menu reorg on top of the
uncommitted Lobby redesign.

## Specs

S1 — User request (verbatim): "read the new-5 dir in the root of project for
start the update alongside the tasks for the UI and pokemon theme integration
we set up".

S2 — Owner decisions (DECISIONS.md, verbatim): "1. Pokémon lobby: DROPPED.
Style the duel entry to match the existing Nintendo Chess Lobby
(src/client/screens/Lobby.tsx + .module.css — see MENU-UI-AUDIT.md). Zero new
assets, license-safe. 2. Identity: Accounts, not anonymous tokens. Implement
unique name + password accounts (SQLite-enforced), optional TOTP 2FA.
Per-match seat tokens remain ONLY as the WebSocket transport credential
(SHA-256-hashed server-side as scaffolded)."

S3 — Must preserve (integration-checklist.json, verbatim): "existing
server-authoritative chess.js move transaction", "CSS Modules custom Bun
build plugin", "existing hash router", "reduced-motion settings", "existing
local and bot modes".

S4 — Music playlist and live data/chess.db must remain in the repo tree
(payload excludes them by design); sprite sheets and anim strips are
identical and must not regress.

S5 — Verification: typecheck clean; full bun test green (payload baseline
71/72 with the single failure being the missing public/dist artifact);
`bun run build` succeeds; scripts/smoke-multiplayer.ts passes against the dev
server; no page errors on Lobby/Auth/Duels screens.

## Tasks

T1 S1 — Create this feature doc + Engram mirror (route: docs; commit: with
baseline).
T2 S1,S4 — Feature branch + baseline commit of the uncommitted Lobby redesign
and the three audit docs (route: git).
T3 S1-S4 — Overlay the new-5 payload: 19 modified files, 24 new files,
bun.lock, tsconfig.json, public/index.html; skip DECISIONS.md and the payload's
regenerated manifest (ours regenerates at build) (route: filesystem).
T4 S3,S5 — bun install, typecheck, bun run build, bun test expect 72/72
(route: verify).
T5 S5 — Runtime: dev server + scripts/smoke-multiplayer.ts + headless
screenshots of Lobby/Auth/Duels/Friends (route: verify).
T6 S2-S5 — Work-unit commits on the feature branch recording T1–T5 evidence
(route: git).

## Log

L1 — 2026-12-05, user: "read the new-5 dir in the root of project for start
the update alongside the tasks for the UI and pokemon theme integration we
set up". Clarified: the recorded decision S2 dropped the Pokémon lobby; the
payload contains no Pokémon code and follows S2. Pokémon-as-team-8 (TEAM-THEME
-AUDIT Part A) remains an optional separate future decision, not part of this
integration.
L2 — 2026-12-05, payload audit: v3 migration rebuilds matches (mode online,
white_player/black_player) and adds players/sessions/friendships/challenges/
messages/notifications; server gains auth.ts/totp.ts/social.ts/live.ts/
matchStore.ts/http.ts; client gains live/IdentityContext+LiveProvider,
AuthScreen/DuelsScreen/FriendsScreen/ChatScreen/InboxScreen, authStorage.ts;
scripts gain smoke-multiplayer.ts, e2e-ui-check.py, visual-check.py; tests
gain multiplayer.test.ts. Payload suite 71/72 (single failure = missing
public/dist artifact, environmental).
