# WALK-STRIPS — audit + sourcing guide (for the upstream chatbot)

Written 2026-12-04 after integrating `new/` (kirby king/pawn + TeamKingIcon).
Scope: the **walk** animation state — a frame strip a piece plays while it
glides across the board (`WALK_MS = 1350 ms`).

## Audit verdict (verified on disk and in code)

- **Walk strips installed: NONE (0 of 42 slots).** `public/assets/anim/`
  holds only `*.idle.*` strips (23 pieces animated with idle).
- **Walk code support**: `spriteAnimation.ts` already has `'walk'` in
  `AnimState` and falls back to idle when a state is missing;
  `loadAnimSets` already validates and accepts `walk` entries.
- **What is still missing (delivered as `new-2/`, NOT yet applied)**:
  `spriteAnimation.walk.diff` (adds `WALK_MS = 1350`),
  `animSets.walk.diff` (`builtinAnimSets` cache-busts every state — today it
  only busts idle), `PieceSprite.walk.diff` (plays `walk` while gliding),
  `piece-walk.css` (glide timing + 3 footstep bobs). Apply these first — a
  registered walk strip is inert without the PieceSprite change, and its URL
  would not be cache-busted without the animSets change.
- **Fallback is safe**: pieces without a walk strip keep gliding with their
  idle strip (resolveStrip falls back). Nothing breaks if we ship code first.

## Which pieces need walk strips

Walk strips are for pieces that *legibly walk*. Rooks glide by design (the
`new-2` diff names them), and pieces with no themed base sprite yet are out
of scope until TASKS.md covers them.

### Tier 1 — walk-worthy, sheet already on disk in `assets/`

| Team/piece | Character | Walk frames lead (sheet on disk) |
|---|---|---|
| mario/k | Mario | `SMM Mario.png` or `SMW Mario.png` (walk cycle rows) |
| mario/p | Goomba | `SNES - Super Mario World - Enemies & Bosses - Goomba & Bob-Omb.png` (2-frame walk) — re-slice AFTER the T5a feet fix |
| mario/b | Toad | `SMW Toad.png` |
| mario/n | Yoshi | `SMW Yoshi.png` |
| mario/q | Peach | `SMW Peach.png` |
| kirby/k | Kirby | `KSS Kirby.png` (walk cycle rows; current idle is 3f from here) |
| kirby/p | Waddle Dee | `KA Enemies.png` — walk frames sit beside the idle cells used for the pawn (row at y≈659, cells 16×16) |
| kirby/n | Rick | `kirbydl2-rick.png` (walk rows near the Rick-alone row, y≈214) |
| sonic/k | Sonic | `Sonic 3 54410.png` (walk/run frames) |
| sonic/b | Tails | `SNK Tails.png` (the demo's 5-frame walk strip came from here) |
| sonic/q | Amy | `sonicorigins-amy.png` |
| donkeykong/k | Donkey Kong | `DKC GBA Donkey Kong.png` |
| donkeykong/b | Diddy Kong | `DKC GBA Diddy Kong.png` |
| donkeykong/p | Kritter | `DKC GBA Kritter.png` |

### Tier 2 — walk-worthy, needs a quick sheet check

| Team/piece | Character | Lead |
|---|---|---|
| pacman/k | Pac-Man | `Pac-Man NES.png` (classic 2-frame chomp walk) |
| pacman/q, pacman/b, pacman/n | Ms. Pac-Man, Pinky, Inky | Same sheet; ghosts may suit a 2-frame float instead of a walk — either works with the same mechanism |

### Out of scope for walk strips (glide by design / blocked)

- All rooks (`*/r`): Thwomp, Cranky (rocking chair), Dedede-as-rook, Knuckles,
  Blinky — the code exempts them.
- `pacman/p` (cherry) — fruit doesn't walk.
- Minecraft team — no strips at all (glides, by design).
- Placeholder slots (zelda k/r/b/n/p, dk q/n, sonic n/p, kirby b) — need their
  themed base sprite first (see TASKS.md); add idle first, walk later.

## Strip spec

- Files: `public/assets/anim/<team>.<piece>.walk.png` + `.json` (the slicer
  writes the json).
- `loop: true`, seamless (frame N should flow into frame 1 — walk cycles
  repeat while gliding).
- Frame count: 2–6 for retro sheets, ≤8 max. fps 6–10. The strip loops freely;
  playback stops after `WALK_MS` (1350 ms). At 8 fps a 4-frame cycle repeats
  ~2.7× during the glide — fine.
- `targetH` per piece type (same table as the importer): k 220, q 204, r 188,
  b 192, n 192, p 156.
- Measure frame rects with background detection at full resolution; sample the
  bg colour per row (sheets vary per section; KA Enemies is two-tone:
  `#749cd4` + `#546e8c`).

## Finding frame rects (`scripts/find-frames.py`, already in the repo)

Detects sprite frames on a sheet region by background connected components at
full resolution — never eyeball rects on a downscaled overview. It prints one
`x,y,w,h` rect per line (sorted top-to-bottom, left-to-right) and renders a
zoomed overview with a grid + boxes:

```bash
python3 scripts/find-frames.py 'assets/SMW Mario.png' --bg '#93bbec' --region 0,600,300,120 --zoom 3 --out /tmp/overview.png
```

Pick the `--region` (the walk-row area) by looking at the sheet first — the
sheets are bundled under `sheets/` in this handoff. Then verify the picked
rects against the overview before slicing.

## Pipeline (two stages — do not slice straight into `public/`)

```bash
# 1) raw strip (temporary path)
python3 scripts/slice-strip.py '{
  "sheet": "assets/SMW Mario.png",
  "frames": [[x1,y1,w,h],[x2,y2,w,h],[x3,y3,w,h]],
  "bg": ["#93bbec"],
  "out": "/tmp/mario-k-walk-raw.png",
  "fps": 8, "loop": true,
  "publicPath": "/assets/anim/mario.k.walk.png",
  "square": true,
  "flipX": false
}'

# 2) scale + pad to the 256 canvas (pawn targetH 156, king 220, ...)
python3 scripts/build-strips.py '{"jobs": [{"strip": "/tmp/mario-k-walk-raw.png",
  "out": "public/assets/anim/mario.k.walk.png", "targetH": 220, "fps": 8, "loop": true}]}'
```

- **`square: true` is required whenever frame content is not square.**
  Without it the raw strip cell stays rectangular and stage 2 crashes on its
  `frameH == frameW` assertion (`width 60 != 31*1` class of failure). With
  it, the cell is padded square and the pipeline runs end to end.
- **`flipX: true`** mirrors a frame that faces left in the sheet. Walk strips
  must face right. (The slicer gained real `flipX` support after the first
  review round found it missing — verified mirror-identical output.)
- **`key`** (optional): global chroma-key that clears every pixel close to a
  bg colour, not only border-connected ones — for hollow silhouettes where
  the background shows through the sprite.

Register in `src/client/animSets.ts` inside the team's piece set:

```ts
k: {
  idle: { file: '/assets/anim/mario.k.idle.png', frames: 4, frameW: 256, frameH: 256, fps: 10, loop: true },
  walk: { file: '/assets/anim/mario.k.walk.png', frames: 3, frameW: 256, frameH: 256, fps: 8, loop: true },
},
```

Values come from the generated `.json`. `validateStrip` rejects bad metadata,
so copy the numbers exactly.

## Deliverables per piece

1. Sheet reference (on-disk name or URL + source site).
2. Frame rects measured against the bg colour.
3. Sliced + built strip in `public/assets/anim/` (local session runs it).
4. animSets registration snippet.
5. One-line note on risk (two-tone bg, overlapping neighbours, direction —
   strips must face right; slice left-facing sources with `"flipX": true,
   "square": true`).
