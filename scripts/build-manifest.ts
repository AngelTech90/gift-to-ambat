import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PIECE_TYPES, TEAM_IDS, type PieceType, type TeamId } from '../src/shared/types.ts';
import type { ManifestFile, SpriteEntry, SpriteManifest } from '../src/client/sprites.ts';

const EXTS = ['.webp', '.png', '.svg'] as const;

export function buildManifest(
  spritesDir = join(process.cwd(), 'public/assets/sprites'),
): { ok: true; manifest: ManifestFile } | { ok: false; missing: string[] } {
  const missing: string[] = [];
  const sprites = {} as SpriteManifest;

  for (const teamId of TEAM_IDS) {
    const teamSprites = {} as Record<PieceType, SpriteEntry>;
    for (const piece of PIECE_TYPES) {
      let foundExt: string | null = null;
      for (const ext of EXTS) {
        if (existsSync(join(spritesDir, teamId, `${piece}${ext}`))) {
          foundExt = ext;
          break;
        }
      }
      if (!foundExt) {
        missing.push(`${teamId}/${piece}`);
        continue;
      }
      teamSprites[piece] = {
        file: `/assets/sprites/${teamId}/${piece}${foundExt}`,
        w: 256,
        h: 256,
        anchorY: 0.9,
      };
    }
    sprites[teamId as TeamId] = teamSprites;
  }

  if (missing.length > 0) {
    return { ok: false, missing };
  }

  const manifest: ManifestFile = {
    version: 1,
    generatedAt: Date.now(),
    sprites,
  };
  writeFileSync(join(spritesDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  return { ok: true, manifest };
}

if (import.meta.main) {
  const res = buildManifest();
  if (!res.ok) {
    console.error(`Missing sprite files for slots: ${res.missing.join(', ')}`);
    process.exit(2);
  }
  console.log('Built public/assets/sprites/manifest.json (42/42 slots)');
}
