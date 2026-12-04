# Piece animation: base code

Idle loop, CSS walk (glide + hop), attack lunge, hurt shake, and death-then-fade on capture.
Frames come from real game sheets, sliced with `scripts/slice-strip.py`.

## Files

| File | What it is |
|---|---|
| `src/spriteAnimation.ts` | Pure logic: strip spec, fallback to idle, `frameAt`, `validateStrip`, `stripStyle` |
| `src/spriteAnimation.test.ts` | 6 unit tests (Node test runner) |
| `src/piece-animation.css` | Keyframes and classes for motion; reduced-motion override |
| `src/PieceSprite.tsx` | React component: slot / hop / action / frames layers |
| `scripts/slice-strip.py` | Slices frames from a sheet into a horizontal strip PNG + metadata JSON |
| `demo/index.html`, `demo/app.js` | Static demo, no build step |
| `demo/strips/` | Two real strips: Cranky idle (10 frames), Tails walk (5 frames) |

## How the animation works

- **Idle, attack, hurt, death** are strips. The frame layer's `background-position` steps through
  the frames with `steps(N, jump-none)`, so the strip plays with no interpolation between frames.
  One-shot states (attack, hurt, death) hold their last frame.
- **Walk** is not a strip. The slot's `transform` transitions over 220 ms (`cubic-bezier`), and a
  hop arc plays on every move. Changing `offset` triggers both.
- **Attack** lunges the action layer forward. **Hurt** shakes it with a brightness flash.
- **Captured** plays the death strip, then the slot fades to opacity 0.
- **Missing strips fall back to idle.** A piece with only an idle strip still gets the lunge,
  shake and fade. So you can add attack, hurt and death strips one piece at a time.
- **Reduced motion**: all motion is removed and the idle strip shows frame 0.

Layers are separate so motion and frames never compete for one `animation` property.

## Adding a strip

```bash
python3 scripts/slice-strip.py '{
  "sheet": "assets/SNK Tails.png",
  "frames": [[24,660,48,38],[80,660,48,38],[142,660,48,38],[198,660,48,38],[256,660,48,38]],
  "bg": ["#0d4807","#25661a","#22b14c"],
  "out": "public/assets/anim/tails.walk.png",
  "fps": 10,
  "loop": true,
  "publicPath": "/assets/anim/tails.walk.png"
}'
```

Each frame rect should be a few pixels wider than the sprite, so the flood fill has background
to work with. Measure the rects against the background colour (connected components), not by
eye on a downscaled overview.

Then the piece set is:

```ts
const tails: PieceAnimSet = {
  idle: { file: '/assets/anim/tails.walk.png', frames: 5, frameW: 43, frameH: 32, fps: 10, loop: true },
  // attack, hurt, death: add when sliced; missing ones fall back to idle
};
```

The values for `frames`, `frameW`, `frameH`, `fps` and `loop` come from the `.json` the slicer
writes. Check them with `validateStrip` before using them.

## Tests

```bash
node --experimental-strip-types --test src/spriteAnimation.test.ts   # 6 pass
```

Browser checks (Playwright + Chromium, served over HTTP, `demo/index.html`) passed 12 of 12:
idle strip steps through frames; walk glide has a 0.22 s transition and moves the slot; hop
runs on move; attack runs the lunge; hurt runs the shake; capture fades to 0; reduced motion
stops the loop and shows frame 0; no page errors.

## Not tested, or known issues

- **`PieceSprite.tsx` is not run.** The logic and CSS are tested, but this React component was
  not rendered in a React build. Check it in the real app before relying on it.
- **Cranky's strip:** grey-blue patches inside the chair stay opaque. They are enclosed, so the
  flood fill can't reach them. They may be part of the chair's own shading, so check them
  against the sheet.
- **Tails' strip:** a small light-green fragment remains at the left edge of frame 1.
- **Attack, hurt and death** have no real strips yet, so they currently use the idle strip with
  the CSS motion only. Real frames come from the same sheets (Sonic 3, Kirby sets); they need
  slicing.
- **Scale:** `stripStyle` allows integer scales 1..4 only. Frames are not resampled.
- **Bun CSS:** the demo links `piece-animation.css` as a plain global stylesheet. Your Bun
  pipeline's CSS Modules plugin may need the class names kept global, since the classes here are
  `ps-*` and are not scoped.
