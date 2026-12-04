import { TEAM_IDS, type PieceType, type TeamId } from '../shared/types.ts';
import { validateStrip, type PieceAnimSet, type StripSpec } from './spriteAnimation.ts';
import { bust } from './buildId.ts';

/**
 * Optional frame-strip animation sets per team/piece. Pieces without an entry
 * keep the static sprite image. States other than `idle` fall back to idle
 * (see spriteAnimation.ts resolveStrip), so strips can be added one at a time.
 */
export type AnimSets = Partial<Record<TeamId, Partial<Record<PieceType, PieceAnimSet>>>>;

const STRIPS: AnimSets = {
  donkeykong: {
    k: { idle: { file: '/assets/anim/donkeykong.k.idle.png', frames: 4, frameW: 256, frameH: 256, fps: 6, loop: true }, walk: { file: '/assets/anim/donkeykong.k.walk.png', frames: 5, frameW: 256, frameH: 256, fps: 8, loop: true } },
    r: { idle: { file: '/assets/anim/donkeykong.r.idle.png', frames: 10, frameW: 256, frameH: 256, fps: 8, loop: true } },
    b: { idle: { file: '/assets/anim/donkeykong.b.idle.png', frames: 4, frameW: 256, frameH: 256, fps: 8, loop: true }, walk: { file: '/assets/anim/donkeykong.b.walk.png', frames: 4, frameW: 256, frameH: 256, fps: 6, loop: true } },
    n: { idle: { file: '/assets/anim/donkeykong.n.idle.png', frames: 2, frameW: 256, frameH: 256, fps: 4, loop: true }, walk: { file: '/assets/anim/donkeykong.n.walk.png', frames: 4, frameW: 256, frameH: 256, fps: 6, loop: true } },
    p: { idle: { file: '/assets/anim/donkeykong.p.idle.png', frames: 3, frameW: 256, frameH: 256, fps: 8, loop: true } },
    q: { idle: { file: '/assets/anim/donkeykong.q.idle.png', frames: 4, frameW: 256, frameH: 256, fps: 4, loop: true } },
  },
  kirby: {
    k: { idle: { file: '/assets/anim/kirby.k.idle.png', frames: 3, frameW: 256, frameH: 256, fps: 6, loop: true }, walk: { file: '/assets/anim/kirby.k.walk.png', frames: 4, frameW: 256, frameH: 256, fps: 8, loop: true } },
    n: { idle: { file: '/assets/anim/kirby.n.idle.png', frames: 4, frameW: 256, frameH: 256, fps: 3, loop: true }, walk: { file: '/assets/anim/kirby.n.walk.png', frames: 2, frameW: 256, frameH: 256, fps: 6, loop: true } },
    r: { idle: { file: '/assets/anim/kirby.r.idle.png', frames: 2, frameW: 256, frameH: 256, fps: 6, loop: true } },
    b: { idle: { file: '/assets/anim/kirby.b.idle.png', frames: 3, frameW: 256, frameH: 256, fps: 3, loop: true } },
    p: { idle: { file: '/assets/anim/kirby.p.idle.png', frames: 2, frameW: 256, frameH: 256, fps: 6, loop: true }, walk: { file: '/assets/anim/kirby.p.walk.png', frames: 2, frameW: 256, frameH: 256, fps: 6, loop: true } },
  },
  mario: {
    k: { idle: { file: '/assets/anim/mario.k.idle.png', frames: 4, frameW: 256, frameH: 256, fps: 10, loop: true }, walk: { file: '/assets/anim/mario.k.walk.png', frames: 3, frameW: 256, frameH: 256, fps: 8, loop: true } },
    q: { idle: { file: '/assets/anim/mario.q.idle.png', frames: 3, frameW: 256, frameH: 256, fps: 6, loop: true }, walk: { file: '/assets/anim/mario.q.walk.png', frames: 4, frameW: 256, frameH: 256, fps: 8, loop: true } },
    r: { idle: { file: '/assets/anim/mario.r.idle.png', frames: 2, frameW: 256, frameH: 256, fps: 6, loop: true } },
    b: { idle: { file: '/assets/anim/mario.b.idle.png', frames: 2, frameW: 256, frameH: 256, fps: 6, loop: true }, walk: { file: '/assets/anim/mario.b.walk.png', frames: 2, frameW: 256, frameH: 256, fps: 6, loop: true } },
    n: { idle: { file: '/assets/anim/mario.n.idle.png', frames: 3, frameW: 256, frameH: 256, fps: 8, loop: true }, walk: { file: '/assets/anim/mario.n.walk.png', frames: 3, frameW: 256, frameH: 256, fps: 8, loop: true } },
    p: { idle: { file: '/assets/anim/mario.p.idle.png', frames: 2, frameW: 256, frameH: 256, fps: 6, loop: true }, walk: { file: '/assets/anim/mario.p.walk.png', frames: 2, frameW: 256, frameH: 256, fps: 6, loop: true } },
  },
  pacman: {
    k: { idle: { file: '/assets/anim/pacman.k.idle.png', frames: 4, frameW: 256, frameH: 256, fps: 10, loop: true } },
    q: { idle: { file: '/assets/anim/pacman.q.idle.png', frames: 2, frameW: 256, frameH: 256, fps: 6, loop: true } },
    r: { idle: { file: '/assets/anim/pacman.r.idle.png', frames: 2, frameW: 256, frameH: 256, fps: 6, loop: true } },
    b: { idle: { file: '/assets/anim/pacman.b.idle.png', frames: 2, frameW: 256, frameH: 256, fps: 6, loop: true } },
    n: { idle: { file: '/assets/anim/pacman.n.idle.png', frames: 2, frameW: 256, frameH: 256, fps: 6, loop: true } },
  },
  sonic: {
    k: { idle: { file: '/assets/anim/sonic.k.idle.png', frames: 3, frameW: 256, frameH: 256, fps: 6, loop: true }, walk: { file: '/assets/anim/sonic.k.walk.png', frames: 8, frameW: 256, frameH: 256, fps: 10, loop: true } },
    q: { idle: { file: '/assets/anim/sonic.q.idle.png', frames: 3, frameW: 256, frameH: 256, fps: 4, loop: true }, walk: { file: '/assets/anim/sonic.q.walk.png', frames: 3, frameW: 256, frameH: 256, fps: 8, loop: true } },
    r: { idle: { file: '/assets/anim/sonic.r.idle.png', frames: 2, frameW: 256, frameH: 256, fps: 4, loop: true } },
    b: { idle: { file: '/assets/anim/sonic.b.idle.png', frames: 5, frameW: 256, frameH: 256, fps: 10, loop: true }, walk: { file: '/assets/anim/sonic.b.walk.png', frames: 4, frameW: 256, frameH: 256, fps: 8, loop: true } },
    n: { idle: { file: '/assets/anim/sonic.n.idle.png', frames: 4, frameW: 256, frameH: 256, fps: 5, loop: true }, walk: { file: '/assets/anim/sonic.n.walk.png', frames: 4, frameW: 256, frameH: 256, fps: 8, loop: true } },
    p: { idle: { file: '/assets/anim/sonic.p.idle.png', frames: 4, frameW: 256, frameH: 256, fps: 4, loop: true }, walk: { file: '/assets/anim/sonic.p.walk.png', frames: 3, frameW: 256, frameH: 256, fps: 7, loop: true } },
  },
  zelda: {
    k: { idle: { file: '/assets/anim/zelda.k.idle.png', frames: 2, frameW: 256, frameH: 256, fps: 3, loop: true }, walk: { file: '/assets/anim/zelda.k.walk.png', frames: 4, frameW: 256, frameH: 256, fps: 8, loop: true } },
    r: { idle: { file: '/assets/anim/zelda.r.idle.png', frames: 5, frameW: 256, frameH: 256, fps: 4, loop: true } },
    b: { idle: { file: '/assets/anim/zelda.b.idle.png', frames: 4, frameW: 256, frameH: 256, fps: 4, loop: true }, walk: { file: '/assets/anim/zelda.b.walk.png', frames: 3, frameW: 256, frameH: 256, fps: 8, loop: true } },
    n: { idle: { file: '/assets/anim/zelda.n.idle.png', frames: 4, frameW: 256, frameH: 256, fps: 4, loop: true } },
    p: { idle: { file: '/assets/anim/zelda.p.idle.png', frames: 4, frameW: 256, frameH: 256, fps: 4, loop: true } },
  },
};

function isTeamId(v: unknown): v is TeamId {
  return typeof v === 'string' && (TEAM_IDS as readonly string[]).includes(v);
}

function isPieceType(v: unknown): v is PieceType {
  return typeof v === 'string' && ['k', 'q', 'r', 'b', 'n', 'p'].includes(v);
}

/**
 * Validates a raw anim-sets structure (e.g. from a generated JSON manifest)
 * with validateStrip, so bad strip metadata fails loudly instead of rendering
 * a broken background. Returns only the entries that pass.
 */
export function loadAnimSets(raw: unknown): { sets: AnimSets; errors: string[] } {
  const sets: AnimSets = {};
  const errors: string[] = [];
  if (typeof raw !== 'object' || raw === null) return { sets, errors: ['anim sets: not an object'] };
  for (const [team, pieces] of Object.entries(raw as Record<string, unknown>)) {
    if (!isTeamId(team) || typeof pieces !== 'object' || pieces === null) {
      errors.push(`${team}: bad team entry`);
      continue;
    }
    for (const [piece, set] of Object.entries(pieces as Record<string, unknown>)) {
      if (!isPieceType(piece) || typeof set !== 'object' || set === null) {
        errors.push(`${team}/${piece}: bad piece entry`);
        continue;
      }
      const s = set as Record<string, unknown>;
      const idle = validateStrip(s.idle, `${team}/${piece}/idle`);
      if (!idle.ok) {
        errors.push(idle.error);
        continue;
      }
      const out: PieceAnimSet = { idle: idle.value as StripSpec };
      for (const state of ['walk', 'attack', 'hurt', 'death'] as const) {
        if (s[state] !== undefined) {
          const v = validateStrip(s[state], `${team}/${piece}/${state}`);
          if (v.ok) out[state] = v.value;
          else errors.push(v.error);
        }
      }
      sets[team] = sets[team] ?? {};
      sets[team]![piece] = out;
    }
  }
  return { sets, errors };
}

/** The built-in strips shipped with the app, URLs cache-busted per build. */
export function builtinAnimSets(): AnimSets {
  const { sets } = loadAnimSets(STRIPS);
  for (const pieces of Object.values(sets)) {
    for (const set of Object.values(pieces ?? {})) {
      if (!set) continue;
      for (const strip of [set.idle, set.walk, set.attack, set.hurt, set.death]) {
        if (strip) strip.file = bust(strip.file);
      }
    }
  }
  return sets;
}
