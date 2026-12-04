# piece-gaps-handoff — sprite gap research + UI prep bundle

Handoff bundle for an upstream chatbot/model. Your job is the **upfront work**:
source official sprite sheets, pick exact frames, compute crop rectangles, and
produce ready-to-run import payloads for the six tasks in `TASKS.md`. You do
**not** commit, push, or deploy. You deliver: sheet URLs/downloads, crop JSON,
slicing payload JSON, and a short report per task.

## Ground rules (carried over from earlier rounds — non-negotiable)

1. **Official game sheets only.** The Spriters Resource "Custom / Edited"
   sections are fan remakes and are excluded. Same rule as
   `new-specs/SOURCES-RESEARCH.md`.
2. **Never paraphrase the user's asks.** Quote them verbatim from
   `USER-REQUEST.md` when writing specs or reports.
3. **Verify before trusting.** `AUDIT.md` was verified by viewing the live PNGs
   on 2026-12-03. Re-check any slot you touch (`contact-sheet-current.png` is a
   fresh render of all 42 slots from the live files).
4. **Measure crops against the sheet, not by eye.** Use connected-component
   background detection at full resolution (see `PIPELINE.md` — this is how
   the earlier T12 crop fixes were done).
5. Fill `credits.json` author fields from the sheet page before anything ships.
6. Do not run `bun run assets` / build / commit. Prepare payloads; the local
   session applies and verifies them.

## File index

| File | What it is |
|---|---|
| `README.md` | This file — rules and workflow for the receiving model |
| `USER-REQUEST.md` | The user's request, verbatim, unedited |
| `TASKS.md` | The 6 tasks: verbatim quotes, current state, acceptance criteria |
| `AUDIT.md` | Verified state of all 42 piece slots + repo architecture map |
| `SOURCES.md` | Source leads per task: local sheets already on disk + web leads |
| `PIPELINE.md` | Exact commands: import, slice strips, manifest, cache-busting, tests |
| `contact-sheet-current.png` | Fresh contact sheet of all 42 slots (generated from the live PNGs) |
| `code/` | Read-only snapshot of the repo files the tasks touch (paths preserved). The live repo is canonical — never edit the snapshot. Note: `code/tests/bot-assets.test.ts.txt` is renamed with a `.txt` suffix so `bun test` does not collect the snapshot |
| `code/reference/` | Previous-round research: `SOURCES-RESEARCH.md`, `credits.json`, the animation-system README |
| `WALK-STRIPS.md` | Walk-strip audit (none installed) + sourcing guide for the chatbot |
| `sheets/` | Tier-1/2 sprite sheets copied from the repo's `assets/` so the chatbot can measure frame rects offline (no network needed) |

## Suggested workflow for the receiving model

1. Read `USER-REQUEST.md`, then `TASKS.md`, then `AUDIT.md`.
2. For each task, work the leads in `SOURCES.md`: locate the sheet, download
   it (PNG, full resolution), and identify the exact frame(s).
3. Compute crop rects with the background-colour method described in
   `PIPELINE.md` (never eyeball a downscaled overview).
4. Deliver per task: (a) sheet file + where it came from, (b) crop JSON in the
   `data/sprite-crops.json` schema, (c) strip-slicing JSON when the task wants
   animation, (d) notes on risk (palette, background colour, overlapping
   sprites on the sheet).
5. Flag anything that needs a product decision back to the user (e.g. "which
   DK enemy do you prefer for the pawn") instead of deciding silently.
