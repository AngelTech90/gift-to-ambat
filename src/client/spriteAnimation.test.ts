import { describe, expect, test } from 'bun:test';
import {
  frameAt,
  resolveStrip,
  stripFluidStyle,
  stripStyle,
  validateStrip,
  type PieceAnimSet,
  type StripSpec,
} from './spriteAnimation.ts';
import { builtinAnimSets, loadAnimSets } from './animSets.ts';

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
    expect(resolveStrip(set, 'walk').state).toBe('idle'); // walk is CSS-only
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
  test('builtin strips validate and only cover pieces with real strips', () => {
    const sets = builtinAnimSets();
    expect(sets.donkeykong?.r?.idle.file).toBe('/assets/anim/donkeykong.r.idle.png');
    expect(sets.donkeykong?.r?.idle.frames).toBe(10);
    expect(sets.sonic?.b?.idle.file).toBe('/assets/anim/sonic.b.walk.png');
    expect(sets.sonic?.b?.idle.frames).toBe(5);
    expect(sets.mario).toBeUndefined();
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
