# SOURCES — leads per task

Two source tiers:
- **On disk** — sheets already in `assets/` in the repo (some also packed in
  `sheets-for-chatbot.zip` from the previous round). No network needed.
- **Web lead** — to be located/confirmed on The Spriters Resource. Official
  game sections only; "Custom / Edited" fan sections are excluded.

Rule carried over from `new-specs/SOURCES-RESEARCH.md`: measure crops against
the sheet's background colour with connected-component detection, never by eye
on a downscaled overview.

## Previous research outcome (memory, observation id 644 — authoritative)

Earlier sessions researched the gaps. Outcome at the time of the last round:

| Slot | Outcome |
|---|---|
| zelda k/r/n/p | **researched — no official source found** (do not re-tell the user they were never looked at) |
| zelda b (Impa) | **not searched yet** (the one genuine open search) |
| kirby b (Adeleine) | no official sheet found; only fan customs (excluded) |
| sonic n (Shadow) | conflicting notes: earlier draft said SA2 sheet located but unopened; last session recorded "no source found". Re-verify before trusting either |
| sonic p (Chao) | only a fan rip found (excluded) |
| dk n (Rambi), dk q (Pauline) | no source found in earlier rounds |

## Sheets already on disk (`assets/`)

| Sheet | Useful for |
|---|---|
| `ALttP Link Parts.png` | Bonus (zelda king lead, sheet 58952) — one re-check before treating as dead |
| `ALttP Zelda Maidens.png` | T1: check for Impa here before searching the web |
| `DK Arcade Amstrad.png` | T3a: Pauline — port quality caution; prefer arcade/Game Boy art |
| `DKC GBA Kritter.png` | T3c: current pawn source; check for other Kremling frames |
| `DKC GBA Donkey Kong.png`, `DKC GBA Diddy Kong.png`, `DKC GBA Cranky Cabin.png` | Reference: Frario DKC GBA sheets already in use |
| `KA Enemies.png` | T2c: Kirby pawn candidates (Waddle Dee, Waddle Doo, Sir Kibble, Blade Knight, Noddy) |
| `KA King Dedede.png`, `KA Meta Knight.png` | Reference: kirby rook/queen sources |
| `KSS Kirby.png` | T2a/T2b: current king crop (62,26 20×25) and possible stand-up frames |
| `kirbydl2-rick.png` | Reference: kirby knight source |
| `SMM Mario.png` | T5b: Super Mario Maker Mario — check for a wave/greeting pose |
| `SMW Mario.png` | Reference: current king look |
| `SNES - Super Mario World - Enemies & Bosses - Goomba & Bob-Omb.png` | T5a: re-crop Goomba with feet (current 11,17 16×18 cuts them) |
| `SMW Peach.png`, `SMW Toad.png`, `SMW Yoshi.png` | Reference: mario team |
| `SMB3 Enemies 25685.png` | T5b alternative (SMB3-era Mario poses, low odds) |
| `Sonic 3 54410.png`, `SNK Tails.png`, `SNK Knuckles.png`, `sonicorigins-amy.png` | Reference: sonic team (Amy already imported) |
| `Pac-Man NES.png`, `Ms Pac-Man Lynx.png` | Reference: pacman team |
| `OGA Steve.png` (+ `minecraft-wiki/`) | Reference: minecraft team (CC0 OGA) |

`sheets-for-chatbot.zip` (repo root) is an older snapshot of the same idea:
several of these sheets + `sprite-crops.json` + `import-sprites.py`.

## Per-task leads

### T1 — Zelda bishop (Impa) — the one slot not searched yet
1. First check `ALttP Zelda Maidens.png` (on disk) — maidens/NPC sheets
   sometimes include Impa-adjacent art.
2. Web: Spriters Resource → A Link to the Past character/NPC sections;
   Oracle of Ages/Seasons (Impa appears, 2D); Minish Cap NPCs. Prefer 2D
   official art over OoT 3D renders.
3. Fallback: another Zelda elder/sage from an official 2D game.

### T2a — Kirby smaller king
No new source. Same `KSS Kirby.png` crop, smaller target height. Current
`targetH` for kings is 220 (`scripts/import-sprites.ts`); suggest 190–200 and
show a before/after. Needs the per-slot override described in PIPELINE §4.

### T2b — Kirby stand-up animation
1. Web: Kirby Super Star playable sheets (26 listed in earlier research) —
   look for the sleep→wake / stand-up routine.
2. Alternates: Kirby's Adventure (NES) and Nightmare in Dream Land (GBA)
   playable sheets.
3. Deliverable: ≤8 frames, loopable if idle, slice payload for
   `scripts/slice-strip.py`. Current `kirby.k.idle` is 3 frames from KSS.

### T2c — Kirby pawn candidates
Start with `KA Enemies.png` (on disk). Deliver 2–4 candidates with crop JSON
and a one-line description each. The user picks (they explicitly asked to see
options).

### T3a — DK queen (Pauline)
1. Web: Spriters Resource → Donkey Kong arcade sections; Game Boy Donkey Kong
   (1994) has cleaner Pauline art than the Amstrad port on disk.
2. Fallback: Candy Kong from the Frario DKC GBA sheets (same submitter as the
   existing dk pieces).

### T3b — DK knight (Rambi)
1. Web: DKC GBA sheets by Frario (same submitter as on-disk dk sheets) —
   Rambi; alternates: Expresso, Frogy, Winky.
2. First check the on-disk DKC GBA sheets for animal-buddy frames.

### T3c — DK pawn candidates
1. On disk: `DKC GBA Kritter.png` — other Kremling frames.
2. Web: DKC GBA enemy sheets (Zinger, Klaptrap, Gnawty, Krusha, Necky).
Deliver 2–4 candidates. The user picks.

### T4a — Sonic knight (Shadow)
Status is conflicting (see table above). Re-verify: Spriters Resource →
Sonic Adventure 2: Battle playable-character sheets. If genuinely absent, try
Sonic Battle (GBA) and Sonic Origins sections.

### T4b — Sonic pawn (Chao)
Earlier rounds found only a fan rip (excluded). Web leads: Sonic Adventure 2:
Battle Chao Garden sections; Sonic Advance 1/2/3 chao sections (official GBA).
Target: a neutral/normal Chao idle frame.

### T5a — Goomba feet fix
On disk: `SNES - Super Mario World - Enemies & Bosses - Goomba & Bob-Omb.png`.
Current crop `mario.p`: x=11 y=17 w=16 h=18, bg #009e00/#00c0c0. Extend the
rect downward so the feet are inside (measure with background detection), then
re-import and re-slice the `mario.p.idle` strip (2 frames) from the corrected
rects.

### T5b — waving Mario
1. On disk: `SMM Mario.png` — search for a greeting/wave frame first.
2. Web: Super Mario Maker 1/2 UI or directional pose sheets; Mario & Luigi:
   Superstar Saga (GBA) has many expressive talking/greeting poses, official.
3. Deliver 2–3 candidates from different games with crops + pose description.
   The user picks whether it replaces the walking king.

### T6 — TeamSelect icons
No sourcing — code task (TASKS.md). Uses existing king PNGs and anim strips.

### Untasked bonus (only if the user says yes)
- zelda k/r/n/p: researched, no source found. New angles if ever reopened:
  Minish Cap, Oracle games, Four Swords — but treat as closed unless the user
  reopens it. Optional one-time re-check of `ALttP Link Parts.png` for the
  king slot.
- kirby b (Adeleine): closed as fan-only. Alternatives if reopened: Gooey or
  Ribbon from official sheets.
