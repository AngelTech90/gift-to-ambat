import type { TeamId } from '../shared/types.ts';
import type { AnimSets } from './animSets.ts';
import { bust } from './buildId.ts';
import type { SpriteManifest } from './sprites.ts';
import type { StripSpec } from './spriteAnimation.ts';

/**
 * Teams whose king is still a generic 3D placeholder. The team picker keeps
 * the old sphere icon for these on purpose (a tinted chess shape in the
 * carousel looks worse than the sphere). Remove a team from this set the
 * moment its themed king lands. Today: zelda only (AUDIT.md).
 */
export const PLACEHOLDER_KINGS: ReadonlySet<TeamId> = new Set<TeamId>(['zelda']);

export type KingIconSource =
  | { kind: 'strip'; strip: StripSpec }
  | { kind: 'png'; src: string }
  | { kind: 'sphere'; src: string };

export function sphereUrl(team: TeamId): string {
  return bust(`/assets/sprites/${team}/k.svg`);
}

/**
 * What the team picker draws for a team's king:
 *  1. placeholder king      -> the sphere SVG (deliberate fallback)
 *  2. king has an idle strip -> animated strip (kirby's stand-up strip lands here for free)
 *  3. otherwise              -> the static king sprite (manifest URL if known, else k.png)
 * Pure: no DOM, so it is unit-testable.
 */
export function resolveKingIcon(
  team: TeamId,
  anims: AnimSets,
  manifest: SpriteManifest | null = null,
): KingIconSource {
  if (PLACEHOLDER_KINGS.has(team)) return { kind: 'sphere', src: sphereUrl(team) };
  const strip = anims[team]?.k?.idle;
  if (strip) return { kind: 'strip', strip };
  const fromManifest = manifest?.[team]?.k?.file;
  return { kind: 'png', src: fromManifest ?? bust(`/assets/sprites/${team}/k.png`) };
}
