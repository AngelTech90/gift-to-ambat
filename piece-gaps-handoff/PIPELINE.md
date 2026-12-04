# PIPELINE — exact commands and conventions

All commands run from the repo root (`/home/goldentiger/gift-to-ambat`).
Runtime is Bun for TS, python3 + PIL + numpy for image work. The receiving
model prepares payloads; the local session runs these.

## 1. Static piece sprites (crop → import)

Edit `data/sprite-crops.json` (schema per slot):

```json
{ "sheet": "Sheet Name.png", "x": 11, "y": 17, "w": 16, "h": 18,
  "bg": ["#009e00", "#00c0c0"], "flipX": false }
```

- `sheet` resolves under `assets/`. Omit `bg` to keep the sheet's alpha.
- A slot is only (re)imported when a crop entry exists — adding an entry is
  what replaces a 3D-render placeholder (ASSET-S6 behaviour).

Run:

```bash
bun run scripts/import-sprites.ts
```

Per slot: crop → optional flip → flood-fill background removal from the crop
borders → alpha trim → nearest-neighbor upscale → 256×256 canvas, sprite
baseline anchored at 90% height. Output lands in
`public/assets/sprites/<team>/<piece>.png`.

Default target heights (`TARGET_HEIGHT` in `scripts/import-sprites.ts`):

| piece | k | q | r | b | n | p |
|---|---|---|---|---|---|---|
| targetH px | 220 | 204 | 188 | 192 | 192 | 156 |

## 2. Frame strips (animation)

Slice with:

```bash
python3 scripts/slice-strip.py '{
  "sheet": "assets/KSS Kirby.png",
  "frames": [[62,26,20,25], [88,26,20,25]],
  "bg": ["#7c80e0"],
  "out": "public/assets/anim/kirby.k.idle.png",
  "fps": 6, "loop": true,
  "publicPath": "/assets/anim/kirby.k.idle.png"
}'
```

- Each frame rect should be a few px wider than the sprite so the flood fill
  has background to work with.
- Frame rects are measured against the sheet's background colour
  (connected-component detection at full resolution), never by eye on a
  downscaled overview.
- The slicer writes a `.json` next to the strip with
  frames/frameW/frameH/fps/loop — validate with `validateStrip` before use.

Register the strip in `src/client/animSets.ts` (hardcoded `STRIPS` map, e.g.
`kirby.k: { idle: { file, frames, frameW, frameH, fps, loop } }`). Entries are
validated at load; bad ones are dropped silently-ish, so check the console.

`scripts/build-strips.py` (jobs JSON `[{strip,out,targetH,fps,loop}]`) scales
raw strips to the 256 canvas — used when the raw cell needs integer scaling.

## 3. Background-colour rules (hard-learned)

- Backgrounds vary per row/section on the same sheet (KA Enemies: #546e8c vs
  #546eb4; Knuckles sheet: two teals). Always sample the actual pixel before
  slicing.
- Flood fill tolerance: sum of absolute RGB channel diffs ≤ 48.
- DKC GBA sprites can have background-coloured channels separating limbs →
  flood fill creates islands. Fix: narrow the crop to the connected body.
- Enclosed regions stay opaque (flood fill can't reach them) — check whether
  they're real shading before fighting them (Cranky's chair precedent).

## 4. Known pipeline gap (needed by T2a)

`CropSpec` has no per-slot `targetH` — sizes are global per piece type. T2a
("Kirby slightly smaller") needs a small change in
`scripts/import-sprites.ts`: accept an optional `targetH` on the slot and use
it over the default. Plan for it; don't hack the global table.

## 5. Manifest, placeholders, cache-busting

```bash
bun run assets        # gen-placeholders + build-manifest + copy-engine
```

- Never hand-edit `public/assets/sprites/manifest.json`; it is generated and
  stamps every sprite URL with `?v=<generatedAt>`.
- After replacing sprites, regenerate the manifest so the `?v=` changes —
  phone browsers otherwise keep the old image (HTML is no-store, assets are
  the cached part; see commit c87f35f).

## 6. Fetching new sheets

`scripts/sr-fetch.py` downloads Spriters sheets through the user's Chrome
CDP. Run **ONE job per invocation** — a shared tab cross-navigates and aborts
queued jobs. Site search returns nothing useful; find asset URLs with an
external web search and feed the direct URLs.

## 7. Verification

```bash
bun test              # includes asset-pipeline gates in tests/bot-assets.test.ts
bun run typecheck
```

Visual check — fresh contact sheet (already at
`piece-gaps-handoff/contact-sheet-current.png`; regenerate after imports):

```bash
python3 - <<'EOF'
from PIL import Image, ImageDraw
teams=['donkeykong','kirby','mario','pacman','sonic','zelda','minecraft']
pieces=['k','q','r','b','n','p']
CELL,LABEL,COLS=200,18,6
sheet=Image.new('RGB',(COLS*CELL,len(teams)*(CELL+LABEL)),(24,24,24))
d=ImageDraw.Draw(sheet)
for r,t in enumerate(teams):
    for c,p in enumerate(pieces):
        x,y=c*CELL,r*(CELL+LABEL)
        im=Image.open(f'public/assets/sprites/{t}/{p}.png').convert('RGBA').resize((CELL-8,CELL-8),Image.NEAREST)
        bg=Image.new('RGBA',im.size,(60,60,60,255)); bg.alpha_composite(im)
        sheet.paste(bg.convert('RGB'),(x+4,y+LABEL+2))
        d.text((x+6,y+3),f'{t}/{p}',fill=(255,255,120))
sheet.save('/tmp/fresh-contact-sheet.png')
EOF
```

Placeholder detection helper: generic 3D renders have 1500+ unique colours
(smooth gradients); pixel sprites <600. Use it to spot leftovers, then confirm
visually.

Deploy (only when the user asks): `DEPLOY.md`, fly.io. Verify staleness by
sha256 remote-vs-local — past deploys shipped placeholders because
`.dockerignore` excluded the sprites dir.
