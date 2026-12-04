/**
 * Piece animation logic (pure, no DOM).
 *
 * Each piece has a set of frame strips: horizontal PNGs with equal-sized
 * frames side by side. `idle` is required; other states are optional and
 * fall back to idle. Walking is not a strip: it is a CSS transform
 * transition on the slot (see piece-animation.css).
 */

export type AnimState = 'idle' | 'walk' | 'attack' | 'hurt' | 'death';

/** How long a moved piece glides/walks across the board (CSS transition + walk strip). */
export const WALK_MS = 1350;

/** States that play once and hold their last frame. */
export const ONE_SHOT_STATES: ReadonlyArray<AnimState> = ['attack', 'hurt', 'death'];

export interface StripSpec {
  file: string;     // URL of the horizontal strip PNG
  frames: number;   // >= 1
  frameW: number;   // source pixels, > 0
  frameH: number;   // source pixels, > 0
  fps: number;      // 1..24
  loop: boolean;
}

export interface PieceAnimSet {
  idle: StripSpec;
  walk?: StripSpec;
  attack?: StripSpec;
  hurt?: StripSpec;
  death?: StripSpec;
}

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };

/** Which strip plays for a requested state. Missing states fall back to idle. */
export function resolveStrip(
  set: PieceAnimSet,
  state: AnimState,
): { state: AnimState; strip: StripSpec } {
  const strip = set[state];
  if (strip) return { state, strip };
  return { state: 'idle', strip: set.idle };
}

/**
 * Which anim state a live (non-captured) piece renders.
 * Priority: walking wins over action — the mover glides across the board, so it
 * must show its walk cycle; the attack lunge is CSS motion on top of the strip
 * (`ps-lunge`), not a strip replacement. Most pieces have no attack strip yet,
 * so letting `action` win silently downgrades every move to the idle pose.
 */
export function pieceStripState(walking: boolean, action: 'attack' | 'hurt' | null): AnimState {
  if (walking) return 'walk';
  return action ?? 'idle';
}

/** Frame index at a given time. Pure, so it can be tested without a DOM. */
export function frameAt(timeMs: number, fps: number, frames: number, loop: boolean): number {
  if (frames <= 1) return 0;
  const raw = Math.floor((timeMs / 1000) * fps);
  if (loop) return ((raw % frames) + frames) % frames;
  return Math.min(raw, frames - 1);
}

function isInt(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v);
}

/** Validates a strip entry from a generated manifest. */
export function validateStrip(raw: unknown, label: string): Result<StripSpec> {
  if (typeof raw !== 'object' || raw === null) return { ok: false, error: `${label}: not an object` };
  const r = raw as Record<string, unknown>;
  if (typeof r.file !== 'string' || r.file.length === 0) return { ok: false, error: `${label}: missing file` };
  if (!isInt(r.frames) || r.frames < 1) return { ok: false, error: `${label}: frames must be an integer >= 1` };
  if (!isInt(r.frameW) || r.frameW < 1) return { ok: false, error: `${label}: frameW must be an integer >= 1` };
  if (!isInt(r.frameH) || r.frameH < 1) return { ok: false, error: `${label}: frameH must be an integer >= 1` };
  if (!isInt(r.fps) || r.fps < 1 || r.fps > 24) return { ok: false, error: `${label}: fps must be 1..24` };
  if (typeof r.loop !== 'boolean') return { ok: false, error: `${label}: loop must be boolean` };
  return {
    ok: true,
    value: { file: r.file, frames: r.frames, frameW: r.frameW, frameH: r.frameH, fps: r.fps, loop: r.loop },
  };
}

/**
 * App variant for square-cell strips: the frame layer fills its container and the
 * strip scales with it, so no integer scale is needed on a responsive board.
 *
 * Background math: the strip image is `frames` container widths wide, so
 * background-position-x at p% sits at -(p/100)·(frames-1) cells. steps(N, jump-none)
 * hits exactly p = i/(frames-1) for i = 0..frames-1 — one clean stop per frame.
 * The keyframes (piece-animation.css) run 0% → var(--ps-end) = 100%.
 */
export function stripFluidStyle(strip: StripSpec): Record<string, string> {
  if (strip.frames < 1) throw new Error('frames must be >= 1');
  return {
    width: '100%',
    height: '100%',
    backgroundImage: `url("${strip.file}")`,
    backgroundSize: `${strip.frames * 100}% 100%`,
    '--ps-end': '100%',
    animationName: 'ps-strip',
    animationDuration: `${strip.frames / strip.fps}s`,
    animationTimingFunction: strip.frames > 1 ? `steps(${strip.frames}, jump-none)` : 'step-end',
    animationIterationCount: strip.loop ? 'infinite' : '1',
    animationFillMode: strip.loop ? 'none' : 'forwards',
  };
}

/** Inline style for the frame layer. `scale` must be an integer (pixel art). */
export function stripStyle(strip: StripSpec, scale: number): Record<string, string> {
  if (!Number.isInteger(scale) || scale < 1 || scale > 4) throw new Error('scale must be an integer 1..4');
  const cellW = strip.frameW * scale;
  const cellH = strip.frameH * scale;
  const stripW = cellW * strip.frames;
  const durationS = strip.frames / strip.fps;
  // Last frame sits at (frames - 1) cells. steps(N, jump-none) yields exactly N positions.
  return {
    width: `${cellW}px`,
    height: `${cellH}px`,
    backgroundImage: `url("${strip.file}")`,
    backgroundSize: `${stripW}px ${cellH}px`,
    '--ps-end': `${-(strip.frames - 1) * cellW}px`,
    animationName: 'ps-strip',
    animationDuration: `${durationS}s`,
    animationTimingFunction: strip.frames > 1 ? `steps(${strip.frames}, jump-none)` : 'step-end',
    animationIterationCount: strip.loop ? 'infinite' : '1',
    animationFillMode: strip.loop ? 'none' : 'forwards',
  };
}
