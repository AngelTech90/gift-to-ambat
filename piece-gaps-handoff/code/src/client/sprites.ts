import type { PieceType, TeamId } from '../shared/types.ts';

export interface SpriteEntry {
  file: string;
  w: number;
  h: number;
  anchorY: number;
}

export type SpriteManifest = Record<TeamId, Record<PieceType, SpriteEntry>>;

export interface ManifestFile {
  version: 1;
  generatedAt: number;
  sprites: SpriteManifest;
}
