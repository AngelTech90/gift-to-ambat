import { TEAM_IDS, type PieceType, type TeamId } from '../shared/types.ts';
import { validateStrip, type PieceAnimSet, type StripSpec } from './spriteAnimation.ts';

/**
 * Optional frame-strip animation sets per team/piece. Pieces without an entry
 * keep the static sprite image. States other than `idle` fall back to idle
 * (see spriteAnimation.ts resolveStrip), so strips can be added one at a time.
 */
export type AnimSets = Partial<Record<TeamId, Partial<Record<PieceType, PieceAnimSet>>>>;

const STRIPS: AnimSets = {
  donkeykong: {
    r: {
      idle: { file: '/assets/anim/donkeykong.r.idle.png', frames: 10, frameW: 42, frameH: 42, fps: 8, loop: true },
    },
  },
  sonic: {
    b: {
      idle: { file: '/assets/anim/sonic.b.walk.png', frames: 5, frameW: 43, frameH: 43, fps: 10, loop: true },
    },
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

/** The built-in strips shipped with the app. */
export function builtinAnimSets(): AnimSets {
  return loadAnimSets(STRIPS).sets;
}
