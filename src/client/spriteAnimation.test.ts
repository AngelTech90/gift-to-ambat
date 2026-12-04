import { describe, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import {
  frameAt,
  pieceStripState,
  resolveStrip,
  stripFluidStyle,
  stripStyle,
  validateStrip,
  type PieceAnimSet,
  type StripSpec,
} from './spriteAnimation.ts';
import { builtinAnimSets, loadAnimSets } from './animSets.ts';
import { bust } from './buildId.ts';

const idle: StripSpec = { file: '/a/idle.png', frames: 4, frameW: 16, frameH: 16, fps: 8, loop: true };
const attack: StripSpec = { file: '/a/attack.png', frames: 3, frameW: 16, frameH: 16, fps: 12, loop: false };
const set: PieceAnimSet = { idle, attack };

describe('spriteAnimation (chatbot base code)', () => {
  test('frameAt loops and clamps', () => {
    expect(frameAt(0, 8, 4, true)).toBe(0);
    expect(frameAt(125, 8, 4, true)).toBe(1);
    expect(frameAt(500, 8, 4, true)).toBe(0); // wraps
    expect(frameAt(500, 8, 4, false)).toBe(3); // clamps
    expect(frameAt(999, 8, 1, true)).toBe(0); // single frame
  });

  test('resolveStrip falls back to idle for missing states', () => {
    expect(resolveStrip(set, 'attack').state).toBe('attack');
    const hurt = resolveStrip(set, 'hurt');
    expect(hurt.state).toBe('idle');
    expect(hurt.strip).toBe(idle);
    expect(resolveStrip(set, 'walk').state).toBe('idle'); // set has no walk strip -> idle fallback
  });

  test('pieceStripState: walking wins over the attack lunge (mover glides on its walk cycle)', () => {
    // A moving piece gets action='attack' for the CSS lunge, but its strip must
    // be the walk cycle while gliding — no piece ships an attack strip today,
    // so any other priority downgrades every move to the idle pose.
    expect(pieceStripState(true, 'attack')).toBe('walk');
    expect(pieceStripState(true, 'hurt')).toBe('walk');
    expect(pieceStripState(true, null)).toBe('walk');
    // After the glide, the one-shot action state (or idle) takes over.
    expect(pieceStripState(false, 'attack')).toBe('attack');
    expect(pieceStripState(false, 'hurt')).toBe('hurt');
    expect(pieceStripState(false, null)).toBe('idle');
  });

  test('validateStrip accepts a valid entry and rejects bad ones', () => {
    expect(validateStrip(idle, 'x').ok).toBe(true);
    expect(validateStrip({ ...idle, frames: 0 }, 'x').ok).toBe(false);
    expect(validateStrip({ ...idle, fps: 40 }, 'x').ok).toBe(false);
    expect(validateStrip({ ...idle, loop: 'yes' }, 'x').ok).toBe(false);
    const bad = validateStrip({ ...idle, file: '' }, 'piece');
    expect(!bad.ok && bad.error.includes('piece')).toBe(true);
  });

  test('stripStyle: looping strip uses steps(N) and infinite iterations', () => {
    const s = stripStyle(idle, 2);
    expect(s.width).toBe('32px');
    expect(s.height).toBe('32px');
    expect(s.backgroundSize).toBe('128px 32px'); // 4 frames * 32px
    expect(s['--ps-end']).toBe('-96px'); // (4-1) * 32px
    expect(s.animationTimingFunction).toBe('steps(4, jump-none)');
    expect(s.animationIterationCount).toBe('infinite');
    expect(s.animationDuration).toBe('0.5s'); // 4 frames / 8 fps
  });

  test('stripStyle: one-shot strip holds its last frame', () => {
    const s = stripStyle(attack, 1);
    expect(s.animationIterationCount).toBe('1');
    expect(s.animationFillMode).toBe('forwards');
  });

  test('stripStyle rejects non-integer scale', () => {
    expect(() => stripStyle(idle, 1.5)).toThrow();
    expect(() => stripStyle(idle, 5)).toThrow();
  });
});

describe('stripFluidStyle (app variant, square-cell strips)', () => {
  test('fills the container and ends at 100% background position', () => {
    const s = stripFluidStyle(idle);
    expect(s.width).toBe('100%');
    expect(s.height).toBe('100%');
    expect(s.backgroundSize).toBe('400% 100%'); // 4 square cells across
    expect(s['--ps-end']).toBe('100%');
    expect(s.animationTimingFunction).toBe('steps(4, jump-none)');
    expect(s.animationIterationCount).toBe('infinite');
    expect(s.animationDuration).toBe('0.5s');
  });

  test('one-shot fluid strip holds its last frame', () => {
    const s = stripFluidStyle(attack);
    expect(s.animationIterationCount).toBe('1');
    expect(s.animationFillMode).toBe('forwards');
  });

  test('single-frame strip has no interpolation', () => {
    const s = stripFluidStyle({ ...idle, frames: 1 });
    expect(s.animationTimingFunction).toBe('step-end');
    expect(s.backgroundSize).toBe('100% 100%');
  });

  test('rejects an empty strip', () => {
    expect(() => stripFluidStyle({ ...idle, frames: 0 })).toThrow();
  });
});

describe('animSets', () => {
  test('builtin strips validate and cover every sliced piece', () => {
    const sets = builtinAnimSets();
    // Mario team is fully animated (all 6 pieces); URLs are cache-busted.
    for (const p of ['k', 'q', 'r', 'b', 'n', 'p'] as const) {
      expect(sets.mario?.[p]?.idle.file).toBe(bust(`/assets/anim/mario.${p}.idle.png`));
    }
    expect(sets.donkeykong?.r?.idle.frames).toBe(10);
    expect(sets.donkeykong?.k?.idle.frames).toBe(4);
    expect(sets.sonic?.b?.idle.frames).toBe(5);
    expect(sets.sonic?.k?.idle.frames).toBe(3);
    expect(sets.pacman?.k?.idle.frames).toBe(4);
    expect(sets.kirby?.k?.idle.frames).toBe(3);
    // S6 gap-slot stand-ins (user-approved): Shadow/Chao, Pauline/Rambi,
    // the Zelda team (Link, Goron, Impa, Guard, Deku Scrub), fan-made Adeleine.
    expect(sets.sonic?.n?.idle.frames).toBe(4);
    expect(sets.sonic?.n?.walk?.frames).toBe(4);
    expect(sets.sonic?.p?.walk?.frames).toBe(3);
    expect(sets.donkeykong?.q?.idle?.frames).toBe(4);
    expect(sets.donkeykong?.n?.walk?.frames).toBe(4);
    expect(sets.kirby?.b?.idle?.frames).toBe(3);
    expect(sets.zelda?.k?.idle?.frames).toBe(2);
    expect(sets.zelda?.k?.walk?.frames).toBe(4);
    expect(sets.zelda?.r?.idle?.frames).toBe(5);
    expect(sets.zelda?.b?.idle?.frames).toBe(4);
    expect(sets.zelda?.n?.idle?.frames).toBe(4);
    expect(sets.zelda?.p?.idle?.frames).toBe(4);
    // Teams without sliced strips stay unanimated.
    expect(sets.minecraft).toBeUndefined();
  });

  test('every builtin strip file exists on disk with matching frame count', () => {
    const sets = builtinAnimSets();
    const errors: string[] = [];
    for (const [team, pieces] of Object.entries(sets)) {
      for (const [piece, set] of Object.entries(pieces!)) {
        const file = set!.idle.file.replace(/\?v=.*$/, '').replace('/assets/', 'public/assets/');
        if (!existsSync(file)) {
          errors.push(`${file}: missing`);
          continue;
        }
        const img = readFileSync(file);
        // PNG width / (256 canvas) must equal the declared frame count.
        const w = img.readUInt32BE(16);
        if (w !== set!.idle.frames * 256) errors.push(`${file}: width ${w} != ${set!.idle.frames}*256`);
        const meta = JSON.parse(readFileSync(file.replace('.png', '.json'), 'utf8'));
        if (meta.frames !== set!.idle.frames || meta.fps !== set!.idle.fps) errors.push(`${file}: meta mismatch`);
      }
    }
    expect(errors).toEqual([]);
  });

  test('loadAnimSets rejects bad entries and keeps good ones', () => {
    const { sets, errors } = loadAnimSets({
      sonic: {
        b: { idle: { file: '/x.png', frames: 5, frameW: 43, frameH: 43, fps: 10, loop: true } },
        k: { idle: { file: '', frames: 1, frameW: 1, frameH: 1, fps: 1, loop: true } },
      },
      notateam: { k: { idle: { file: '/y.png', frames: 1, frameW: 1, frameH: 1, fps: 1, loop: true } } },
    });
    expect(sets.sonic?.b?.idle.file).toBe('/x.png');
    expect(sets.sonic?.k).toBeUndefined();
    expect((sets as Record<string, unknown>).notateam).toBeUndefined();
    expect(errors.length).toBe(2);
  });

  test('loadAnimSets keeps optional one-shot states and drops invalid ones', () => {
    const good = { file: '/a.png', frames: 3, frameW: 8, frameH: 8, fps: 6, loop: false };
    const { sets, errors } = loadAnimSets({
      mario: { k: { idle: good, attack: good, hurt: { ...good, fps: 99 } } },
    });
    expect(sets.mario?.k?.attack?.frames).toBe(3);
    expect(sets.mario?.k?.hurt).toBeUndefined();
    expect(errors.length).toBe(1);
  });
});
