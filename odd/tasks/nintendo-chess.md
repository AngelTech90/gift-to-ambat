# Nintendo Chess (gift-to-ambat)
Target: `/home/goldentiger/gift-to-ambat` (deployed live at https://gift-to-ambat.fly.dev)
Original specs: `/home/goldentiger/practice-worklab/gift-to-ambat/specs/nintendo-chess.spec-{core,ui,music,bot-assets-build}.md`
New specs (2D sprite direction): `/home/goldentiger/gift-to-ambat/new-specs/{SOURCES-RESEARCH.md, credits.json}`

## Specs
- S1 (CORE-S1..S9): Bun.serve on 0.0.0.0:3000, SQLite WAL+FK+busy_timeout+user_version=1 migrations, server-side chess.js move validation + expectedPly compare-and-set, immutable terminal states, settings & favorites persistence, traversal-safe static serving. DONE.
- S2 (UI-S1..S11): Mobile-first portrait, hash routing, tap+drag input, 2D sprite pieces from manifest, mirror HUD/autoFlip, CSS-only animations + reduced motion, promotion sheet, result card, accessibility. DONE (validated headless).
- S3 (MUSIC-S1..S9): playlist.json seeded, PlayerAdapter (YouTube+Local), pure queue (shuffle/repeat/skip unavailable), MiniPlayer + PlayerSheet, persisted volume. DONE.
- S4 (BOT/ASSET/BUILD): Stockfish lite worker + presets + fallback, scripts pipeline, bun build --compile, Dockerfile + fly.toml (region ewr), deployed. DONE.
- S5 (NEW, user 2026-12-03): Replace generic pieces with REAL 16-bit game sprites (SMW, ALttP, Kirby, Sonic, Pac-Man, DKC, Minecraft) sourced from Spriters Resource; board gets per-franchise ambient themes. IN PROGRESS.

## Tasks
- T1..T7 (CORE/UI/MUSIC/BOT/BUILD): DONE, deployed on Fly.io (region ewr, volume app_storage at /data/chess.db).
- T8 [S5]: Custom CSS Modules bundler plugin (scripts/build-client.ts) — DONE. Bun's bundler drops class maps; our plugin scopes classes Component_class_hash and injects the map. Fixed the broken UI.
- T9 [S5]: 3D procedural sprite renderer (scripts/sprite-renderer-main.ts + render-sprites.ts, headless Chromium/Playwright) — DONE but SUPERSEDED by 2D pixel sprites per user decision.
- T10 [S5]: 2D sheet import pipeline (scripts/import-sprites.py + import-sprites.ts, data/sprite-crops.json) — DONE pipeline, crop map partially verified.
- T11 [S5]: Download sheets from Spriters Resource via user's Chrome CDP (scripts/sr-fetch.py) — 14 sheets fetched into assets/ (see assets/ dir). DONE.
- T12 [S5]: Verify each crop in data/sprite-crops.json against the sheet and fix coordinates. IN PROGRESS — see Handoff Notes.
- T13 [S5]: Remaining 11 gap slots (Impa, Adeleine, Rick, Amy, Chao, Rambi, Alex, Iron Golem, Villager, Horse, Creeper) keep 3D procedural renders until sheets found. PENDING.
- T14 [S5]: Per-franchise board themes (ambient look per selected team). DONE — CSS custom props keyed by data-franchise on GameScreen root (franchise = white team, UI-S14 default), sourced from external chatbot draft (claude-chatbot-files/) and adapted to real module class names. Wired: src/client/styles/board-themes.css, Board.module.css frame token, GameScreen.module.css page backdrop. Tests: ui.test.ts T14 wiring check (RED->GREEN), 41/41 suite, typecheck clean (incl. pre-existing render-sprites.ts outfile fix), build:client ok.
- T15 [S5]: Rebuild main.css + redeploy after all sprites finalized. PENDING.

## Handoff Notes (where we left off)
- **CDP is the only working download path.** scripts/sr-fetch.py connects to user's real Chrome at 127.0.0.1:9222 (user started it with `google-chrome --remote-debugging-port=9222 --user-data-dir=$HOME/.chrome-cdp-9222`). If Cloudflare re-challenges, the tab is visible to the user — they click the checkbox.
- **Crop map state**: data/sprite-crops.json currently has verified+fixed crops for: mario/k (SMM Mario 3,100,30x30), mario/q (Peach 278,73,25x31), mario/p (Goomba 11,17,16x18 bg #009e00,#00c0c0), mario/r (Thwomp 402,676,32x34 bg #a058c0), mario/b (Toad 22,2016 UNVERIFIED), mario/n (Yoshi 172,68,28x32 UNVERIFIED), kirby/k (KSS Kirby 116,24,38x36), kirby/q (Meta Knight 130,92,26x26 UNVERIFIED), kirby/r (King Dedede 58,438,38x38), sonic/k (25,248,32x40), sonic/r (Knuckles 33,292,36x36), sonic/b (Tails 8,662,38x32), pacman k/r/b/n (506,y,34x28 bg #404040 — NES sheet, blinky row y160 pinky y190 inky y218), pacman/p (cherry 504,130,20x26), donkeykong/k (DK 2,0,38x40), donkeykong/b (Diddy 3,2,36x40 UNVERIFIED), donkeykong/r (Cranky 50,30,30x36), donkeykong/p (Kritter 0,143,40x40), minecraft/k (Steve 19,0,11x64 bg #ffffff), zelda/q (Zelda maiden 10,72,20x24).
- **LAST ACTION when stopped**: hunting Waddle Dee's exact frame in KA Enemies.png (kirby/p). Tried multiple rows; the "Power Palette"/"secret star buttons" text areas kept appearing. Waddle Dee candidates exist in KA Enemies around (270-320, 155-185) — pink-purple and yellow round sprites with palette swatches beside them at y≈155-185. The sheet has two-color-palette swatch blocks NEXT to sprites, which confuse auto-detection; crop generously and let flood-fill from borders handle the swatches, or crop tighter with bg known.
- **Import command**: `export PATH="$HOME/.bun/bin:$PATH"; cd /home/goldentiger/gift-to-ambat && bun run scripts/import-sprites.ts` — only processes slots present in sprite-crops.json, leaves others untouched. Output lines "ok <path> (WxH, xN)" tell you the trimmed size and upscale factor; if WxH looks wrong (e.g. huge like 2820x188) the crop caught multiple sprites.
- **Verify workflow**: render candidate crop to /tmp via python PIL (zoom + grid overlay, scripts inline in session), read the image, adjust x/y/w/h in sprite-crops.json, re-run import. Batch re-verify all 22 imported sprites with the contact-sheet snippet (composites public/assets/sprites/*/*.png cropped by getbbox).
- **Known sheet coordinate traps**: (1) overview images are DOWNSCALED — never map coordinates from them; zoom with the `zoom()` helper instead. (2) Sheets have text labels and palette swatch blocks that look like sprites; flood-fill from borders with 2-3 bg colors handles cell backgrounds but not swatch blocks adjacent to the sprite. (3) Sonic sheets: the green "Gameplay & Cutscene Sprites" text row sits right above the idle row — crop below y≈245. (4) pacman NES sheet: ghosts are in 5 colored rows starting y≈160; blinky y160, pinky y190, inky y218; cherry at y130 (check: the cherry sprite at x504 y130 is 20x26). (5) OGA Steve.png: sprite is only ~11px wide in a 320x64 sheet with big white gaps — bg #ffffff knockout works.
- **Board themes (T14)**: not started. Idea from user: per-franchise ambient themes for the board — e.g. Mario = green hills/blocks, Zelda = dark dungeon, Kirby = pastel stars, Sonic = checkered GHZ style, Pac-Man = dark maze with dots, Minecraft = grass/dirt, DK = jungle. Implement as CSS custom props + optional subtle background pattern per team on the GameScreen root, toggled by whiteTeam/blackTeam selection.
- **Deployment**: `fly deploy` from /home/goldentiger/gift-to-ambat picks up new public/assets. Deploy again after T12/T13/T14.
- **Dockerfile builds assets at image build time** (`bun run build` = assets + client + server), so sheets under assets/ must stay in the repo (they are in .dockerignore? NO — assets/ IS included in the build context intentionally).
- **Test status**: bun test 40/40 passing as of last run. Typecheck clean.

## Log
- L1: User request: "code and deploy the project using the specs and the references"
- L2: Fly.io region bos deprecated → changed to ewr (fly.toml), volume created, deployed successfully.
- L3: User reported UI broken (screenshot). Root cause: Bun bundler drops CSS Modules class maps. Fixed with custom plugin. Verified headless via Playwright (lobby + board correct, no horizontal overflow 320/360/390px).
- L4: User: "The most core part is that the 3d sprites in the chess pieces" → built 3D procedural renderer + GLB pipeline.
- L5: User redirected: real game sprites (16-bit, SMW/ALttP/Kirby/Sonic/etc.) are far more authentic than 3D stand-ins; board also needs per-franchise ambient themes. Pivot accepted.
- L6: User supplied SOURCES-RESEARCH.md + credits.json in new-specs/ mapping 31 slots to Spriters Resource URLs.
- L7: Spriters Resource blocked by Cloudflare for all automated clients (curl, headless chromium, headed firefox). User offered Chrome CDP — worked immediately. 14 sheets downloaded.
- L8: Import pipeline processes crops via flood-fill bg removal + nearest-neighbor upscale. Mario/k verified pixel-perfect. Remaining crops need coordinate verification (many were mapped from downscaled overviews — wrong).
- L9 (current): User stopped the session during Waddle Dee hunt. State saved in this document.
- L10: T12 resumed and mostly finished: kirby p/k/q/r, mario b/n/r, pacman x6, dk/b+k verified pixel-correct; contact sheet (sprite-contact-sheet.png) audited by external chatbot which flagged mario/q bg box, sonic/k label bar, pacman/k closed mouth — all three fixed (commit a840f0b). T14 wired from chatbot draft and verified (tests + typecheck + build). T12 remaining: dk/p, dk/r fragments; minecraft/k, sonic/b, zelda/q crops. sheets-for-chatbot.zip prepared for handoff.
