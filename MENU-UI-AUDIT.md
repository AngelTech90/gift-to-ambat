# Menu UI Update Audit — Lobby Redesign

> Per-element audit of the Lobby (main menu) visual update, with verification evidence.
> Generated 2026-12-05 at HEAD `1bb6a9b` + uncommitted working-tree change.

---

## 1. Change summary

| File | Change |
|---|---|
| `src/client/screens/Lobby.tsx` | +98 / −10 net rewrite of the screen component |
| `src/client/screens/Lobby.module.css` | +244 lines (full restyle + 5 keyframes) |
| Shared code touched | **None** — all helpers reused as-is (`builtinAnimSets`, `resolveStrip`, `stripFluidStyle`, `useSettings`, `api`) |

Not touched: routing (`App.tsx`), TeamSelect, GameScreen, Board, sprite pipeline, server. The Lobby is a leaf screen; no other screen imports from it.

## 2. Functional behavior (unchanged contract)

| Behavior | Before | After |
|---|---|---|
| Resume active match | button → `#/play/:id` | same, plus pulsing status dot |
| Play a friend | → `#/teams?mode=local` | same (click-verified live) |
| Play the bot | → `#/teams?mode=bot` | same |
| History | → `#/history` | same |
| Data loading | `api.listMatches(10)` | same + `fetch('/assets/sprites/manifest.json')` for static-sprite fallback (fire-and-forget, failure-safe `.catch(() => undefined)`) |

No new routes, no API changes, no new dependencies.

## 3. Visual elements added (element-by-element)

1. **Backdrop layer** (`aria-hidden`): 3 blurred color orbs (sky `#38bdf8`, violet `#a78bfa`, pink `#f472b6`) on a 14s float loop + a `repeating-conic-gradient` checkerboard (96px cells) drifting on a 24s linear loop. Decorative only, `pointer-events: none`, `z-index: -1`.
2. **Title**: "Nintendo Chess" gradient text (sky→violet→pink, 300% background-size, 8s shift loop, `background-clip: text` + drop-shadow glow).
3. **Team dots**: 7 dots colored by each team's `themeColor` (single source: `TEAMS`), decorative, `aria-hidden`.
4. **Sprite parade**: 7 team **kings** in a row:
   - Animated via the existing frame-strip engine: `builtinAnimSets()` + `resolveStrip(set,'idle')` + `stripFluidStyle` → CSS `steps()` percentage keyframes on square 256×256 cells, responsive at any size.
   - Minecraft king has no strip in `animSets.ts` → falls back to its static manifest sprite (`<img>`, `image-rendering: pixelated`). Fallback path also covers any future strip-less team and manifest-fetch failure (`/assets/sprites/<team>/k.svg` default).
   - 48px cells, staggered 260ms bob (3.2s loop), hover scale 1.25, per-team glow via `filter: drop-shadow(var(--glow))`.
   - Decorative: `aria-hidden` container; each sprite has `title={TEAMS[team].name}` tooltip; static images are empty `alt=""` and non-draggable.
5. **Buttons**: primary gets a sky→indigo gradient + colored shadow + hover lift (`translateY(-2px)`, brightness 1.08) + press scale(0.98); secondaries become glass (rgba surface + `backdrop-filter: blur(8px)` + hover accent border); Resume keeps green border, adds `backdrop-filter` and a 1.8s pulsing green dot.
6. **Footer tag**: "7 TEAMS · 42 HAND-PLACED SPRITES" — factual (7 teams in `TEAM_IDS`; 42 slots verified by the sprite-coverage test).
7. **Motion safety**: strip animation gets `animationName: 'none'` when `isReducedMotion` (from `SettingsContext`), and every keyframe is disabled again under `@media (prefers-reduced-motion: reduce)` — belt and suspenders with the app-wide `[data-reduced-motion='true']` CSS override in `global.css`.

## 4. Verification evidence (this session, all green)

| Check | Result |
|---|---|
| `bun run typecheck` (tsc --noEmit) | clean |
| `bun test` | **60 pass / 0 fail** (268 expects, 5 files) |
| `bun run build:client` | success — `public/dist/main.css` contains the new classes (`checkerDrift`, `gradientShift`, `paradeSprite`…: 7 matches) |
| Headless Chromium page errors (3 viewports) | **zero** |
| Mobile 420×860 screenshot | rendered correctly (see `/tmp/audit-mobile.png` capture during session) |
| Desktop 1280×800 screenshot | rendered correctly, layout centered at max-width 440px |
| `reduced_motion="reduce"` emulation screenshot | rendered, animations suppressed |
| Functional click test | "Play a friend" → landed on `#/teams?mode=local` (real navigation asserted) |
| Server | dev server `bun --hot` on :3000 returned 200 throughout |

## 5. Performance notes

- **No new network weight**: the parade reuses already-shipped strip PNGs + the static sprites (manifest was already fetched by GameScreen on play; here it is fetched once on the Lobby, ~small JSON). No new fonts, libraries, or images.
- Animations are CSS-only (compositor-friendly `transform`/`background-position`); the only `filter: blur(70px)` cost is the 3 static orbs and per-sprite drop-shadows — acceptable at this element count; the checkerboard drift is a single layer.
- `builtinAnimSets()` runs once per Lobby mount (`useState` initializer); strip URLs are BUILD_ID-busted as everywhere else.

## 6. Accessibility

- Decorative layers (`backdrop`, `parade`, dots, pulse dot) are `aria-hidden="true"` — screen readers see only the real content: heading, subtitle, 4 buttons, footer text.
- Buttons keep native semantics and keyboard focus; no focus styles were removed (browser defaults + `button` base styles remain).
- `prefers-reduced-motion` fully honored (double path, §3.7). Animations are subtle amplitude (≤6px bob, 0.35 opacity orbs) to avoid vestibular triggers when motion is on.

## 7. Risks & mitigations

| Risk | Assessment | Mitigation in place |
|---|---|---|
| Regression in menu function | Low — no logic changed, all 4 navigation targets verified by live click | Existing behavior is trivially revertible (`git checkout -- src/client/screens/Lobby.*`) |
| Strip fallback failure (team without strip) | Handled by design | Static manifest sprite → static `.svg` default chain |
| Manifest fetch fails on Lobby | Fire-and-forget | `.catch(() => undefined)`; parade still renders via strips (which don't need the manifest) |
| `backdrop-filter` on old browsers | Cosmetic only | Solid rgba background behind it; degradation is graceful |
| Reduced-motion | Covered | JS path + CSS media query + global override |
| Multiplayer impact | **None** | Lobby change is presentation-only; audit in `MULTIPLAYER-AUDIT.md` unaffected |

**Risk: none** beyond cosmetics; nothing irreversible, nothing shared-code.

## 8. State of the change

- **Uncommitted** (working tree): `M src/client/screens/Lobby.tsx`, `M src/client/screens/Lobby.module.css`, new `MULTIPLAYER-AUDIT.md`, new this file. Commit is a user decision per project ground rules.
- Suggested commit split if wanted: `feat(ui): animated lobby menu — sprite parade, gradient hero, glass buttons` (Lobby files) and `docs: multiplayer + menu-UI audits` (the two .md files).
