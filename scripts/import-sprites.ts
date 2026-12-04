/**
 * 2D sprite import pipeline (16-bit sheets -> piece sprites), TS orchestrator.
 *
 * Reads data/sprite-crops.json, resolves sheet paths under assets/, and hands
 * the slots to scripts/import-sprites.py (PIL/numpy image work).
 *
 * Slots already rendered by the 3D/2D pipelines are left untouched unless a
 * crop entry exists for them, so sourced characters replace placeholders
 * simply by adding a mapping entry (ASSET-S6 behaviour).
 */

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PIECE_TYPES, TEAM_IDS, type PieceType, type TeamId } from '../src/shared/types.ts';

const ROOT = process.cwd();
const CANVAS = 256;
const BASELINE = Math.round(CANVAS * 0.9);

const TARGET_HEIGHT: Record<PieceType, number> = {
  k: 220,
  q: 204,
  r: 188,
  b: 192,
  n: 192,
  p: 156,
};

interface CropSpec {
  sheet: string;
  x: number;
  y: number;
  w: number;
  h: number;
  bg?: string | string[];
  flipX?: boolean;
  /** Optional per-slot override of TARGET_HEIGHT[piece] (e.g. kirby/k smaller). */
  targetH?: number;
}

type CropMap = Partial<Record<TeamId, Partial<Record<PieceType, CropSpec>>>>;

async function main() {
  const mapPath = join(ROOT, 'data/sprite-crops.json');
  if (!existsSync(mapPath)) {
    console.error(`Missing ${mapPath}`);
    process.exit(1);
  }
  const map = JSON.parse(readFileSync(mapPath, 'utf8')) as CropMap;

  const slots: Array<Record<string, unknown>> = [];
  for (const teamId of TEAM_IDS) {
    for (const piece of PIECE_TYPES) {
      const spec = map[teamId]?.[piece];
      if (!spec) continue;
      const sheetPath = join(ROOT, 'assets', spec.sheet);
      if (!existsSync(sheetPath)) continue; // sheet not downloaded yet; keep current sprite
      slots.push({
        out: join(ROOT, 'public/assets/sprites', teamId, `${piece}.png`),
        sheet: sheetPath,
        x: spec.x,
        y: spec.y,
        w: spec.w,
        h: spec.h,
        bg: spec.bg,
        flipX: spec.flipX,
        targetH: spec.targetH ?? TARGET_HEIGHT[piece],
      });
    }
  }

  if (slots.length === 0) {
    console.log('No sheet crops mapped yet; nothing to import.');
    return;
  }

  const proc = Bun.spawnSync(
    ['python3', join(ROOT, 'scripts/import-sprites.py'), JSON.stringify({ canvas: CANVAS, baseline: BASELINE, slots })],
    { stdout: 'inherit', stderr: 'inherit' },
  );
  if (proc.exitCode !== 0) process.exit(proc.exitCode ?? 1);
}

main();
