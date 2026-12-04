# TASKS

Six tasks. Each cites the user's verbatim words (from `USER-REQUEST.md`) and
the verified current state (from `AUDIT.md`). Acceptance criteria are the
definition of done for the local session that applies your payloads.

---

## T1 — Zelda team: themed bishop (user explicit)

> "you didnt added the zelda chess pieces kitby dont have any bishop yet"

Current: `zelda/b.png` is a generic 3D bishop shape, tinted green. Not a
character. Earlier research (`new-specs/SOURCES-RESEARCH.md`) had planned
**Impa** for this slot and marked it a gap ("Not searched yet").

Deliver:
- Official sheet + exact frame for a Zelda-universe bishop character.
- Crop JSON in the `data/sprite-crops.json` schema (see `PIPELINE.md`).
- Candidate list (2–3 options) if the frame quality is poor, so the user picks.

Acceptance: `zelda/b.png` renders a recognisable themed character on the board
and in the fresh contact sheet; background fully keyed; feet on baseline;
manifest regenerated; no regression in `bun test`.

Bonus finding (NOT requested — surface to the user, do not silently do it):
the whole rest of the Zelda team is still generic placeholders too:
`zelda/k`, `zelda/r`, `zelda/n`, `zelda/p` (see AUDIT.md).

---

## T2 — Kirby: smaller king sprite + stand-up animation + pawn options

> "i would like to put kirby with a slightly smaller sprite and leave with
>  an animation like just is stand up in the game or a similar animation
>  that is available i would like to see if theres better options as pawns
>  for kirby"

Three sub-tasks:

### T2a — Kirby king slightly smaller
Current: `kirby/k.png` fills nearly the whole 256 px canvas (target height 220
via `TARGET_HEIGHT.k` in `scripts/import-sprites.ts`). Deliver a number: either
a reduced `targetH` for kirby/k specifically (needs a per-slot override — see
PIPELINE.md §4) or a re-crop with more margin. "Slightly smaller" — suggest
~10–15% reduction, show the user a before/after preview.

### T2b — "stand up" animation
Current: `kirby.k.idle` strip already exists (3 frames, fps 6). The user wants
an animation "like just standing up in the game" — that reads as Kirby's
sleep→wake / stand-up routine (Kirby's Adventure / Kirby Super Star /
Nightmare in Dream Land have it). Deliver: the sheet + frame sequence for a
stand-up loop, sliced with `scripts/slice-strip.py` into a replacement
`/assets/anim/kirby.k.idle.png` (or a new state strip if the local session
wires one). Keep the frame count small (≤8) and loopable if it's an idle.

### T2c — better pawn options
Current pawn: an unrecognisable brown creature (see contact sheet). The
user explicitly wants to **see options** — this is a propose-don't-decide task.
Deliver 2–4 candidates from official sheets (leads in `SOURCES.md`), each with
crop JSON, plus a one-line description. The user picks; the local session
imports the winner.

Acceptance (combined): smaller Kirby approved by user; stand-up strip playing
on the board (idle loop) with no frame bleed; a pawn swap the user chose.

---

## T3 — Donkey Kong: queen + knight + better pawn options

> "DK pieces dont have queen and i would like to see to better options for
>  the pawn of DK like other enemies and DK dont have horses"

- **T3a queen** — `donkeykong/q.png` is a generic 3D queen. Earlier lead:
  Pauline from Arcade Donkey Kong sheets (status was "likely, not confirmed").
  Deliver sheet + crop, or 2 candidates.
- **T3b knight (horse)** — `donkeykong/n.png` is a generic 3D knight. Earlier
  lead: Rambi (status "gap, not checked"). Also consider Expresso / other DKC
  animal buddies if Rambi's sheet is poor.
- **T3c pawn options** — current pawn is a green Kritter crop that reads as an
  unrecognisable green lizard (see contact sheet). User wants **options**:
  propose other DK enemies (e.g. Zinger, Klaptrap, Gnawty, Krusha, Necky) with
  crop JSON each. The user picks.

Acceptance: queen + knight are recognisable DK characters; pawn swapped to the
user's pick; manifest regenerated; tests pass.

---

## T4 — Sonic: knight + pawn

> "sonic pieces dont have horses and dont have pawns"

- **T4a knight** — `sonic/n.png` is a generic 3D knight. Earlier lead: Shadow
  from Sonic Adventure 2: Battle ("playable list confirmed, sheet not opened").
- **T4b pawn** — `sonic/p.png` is a generic 3D pawn. Earlier lead: Chao, marked
  gap ("only a fan rip found" — excluded, so find an official sheet: Sonic
  Adventure 2 Battle chao sections, Sonic Advance games).

Bonus finding (NOT requested): the user believes the Sonic queen is missing,
but `sonic/q.png` is now a real Amy sprite — it was replaced in the last round.
Confirm and tell the user; no work needed unless the Amy sprite looks bad.

Acceptance: knight + pawn are recognisable Sonic characters; manifest
regenerated; tests pass.

---

## T5 — Mario: fix Goomba feet + waving-hello Mario king

> "in the mario pieces the pawns sprites are slightly under the ground like
>  just a little cutted (the gomba dont have his paws visible is just a
>  little adjustment)"

- **T5a Goomba feet** — verified: `mario/p.png` crop cuts the bottom of the
  Goomba; the feet/paws are gone. Fix is a crop-rect adjustment in
  `data/sprite-crops.json` for slot `mario.p` (extend `h` / shift `y` down on
  the SMW Goomba & Bob-Omb sheet, asset 144019), then re-import. Also check the
  2-frame `mario.p.idle` strip has the same problem (it was sliced from the
  same crop) and re-slice if so.
- **T5b waving Mario** — user wants a Mario sprite "more like just saying
  hello or similar" from **any official Mario game**, explicitly not limited
  to Super Mario World. Current king is an SMW walking Mario. Deliver 2–3
  candidates from different games (e.g. Super Mario Maker, SMB3, Mario Bros.
  title screens, SM64 UI art is 3D — prefer 2D sheets) with crop JSON and a
  description of the pose. The user picks.

Acceptance: Goomba shows its feet with no cut at the bottom edge; a
user-approved waving Mario replaces or optionally replaces the king (user
decides whether it replaces the walking one or becomes the new default).

---

## T6 — TeamSelect: animated king icons instead of spheres

> "in options for select tematic pieces befores play with a friend or bot you
>  could add the kings animated sprites as icons for this in place of just
>  that spheres"

Current: `src/client/screens/TeamSelect.tsx` renders
`<img src={\`/assets/sprites/${id}/k.svg\`} ...>` in both carousels (lines ~94
and ~115). Every `k.svg` is a generic radial-gradient sphere placeholder
(`scripts/gen-placeholders.ts`), which is exactly the "spheres" the user sees.
The real king sprites (`k.png`) exist for all teams except zelda, whose king is
still a generic shape (AUDIT.md).

This is a **code task**, not a sourcing task. Deliver:
- A short implementation plan (component change + CSS), considering:
  (a) use the king PNG via the manifest (`src/client/sprites.ts`), with a
  fallback to the sphere SVG when no themed king exists yet (zelda today);
  (b) optionally animate using the existing anim strips
  (`src/client/animSets.ts` — donkeykong, kirby, mario, pacman, sonic kings
  have idle strips) by reusing the `PieceSprite` frame-stepping logic or a
  lightweight CSS `steps()` animation;
  (c) cache-busting: sprites are fetched with `?v=BUILD_ID` — follow
  `src/client/buildId.ts` conventions.
- Note: if T2b's stand-up Kirby strip lands, the Kirby card should show it.

Acceptance: the picker shows each team's real king sprite (animated where a
strip exists), no spheres except as deliberate fallback; no layout break in
the carousel; `bun run typecheck` and `bun test` pass.
