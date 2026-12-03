import React from 'react';
import type { Color, PieceType, TeamId } from '../../shared/types.ts';
import type { SpriteManifest } from '../sprites.ts';
import { TEAMS } from '../teams.ts';
import styles from './PieceSprite.module.css';

interface PieceSpriteProps {
  team: TeamId;
  piece: PieceType;
  color: Color;
  variant: 'normal' | 'dark';
  manifest: SpriteManifest | null;
  selected?: boolean;
  idleDelayMs?: number;
  className?: string | undefined;
}

const PIECE_ROLE: Record<PieceType, string> = {
  k: 'king',
  q: 'queen',
  r: 'rook',
  b: 'bishop',
  n: 'knight',
  p: 'pawn',
};

export function PieceSprite({
  team,
  piece,
  color,
  variant,
  manifest,
  selected = false,
  idleDelayMs,
  className,
}: PieceSpriteProps) {
  const charName = TEAMS[team].pieces[piece].name;
  const colorLabel = color === 'w' ? 'White' : 'Black';
  const src = manifest?.[team]?.[piece]?.file ?? `/assets/sprites/${team}/${piece}.svg`;

  const wrapClasses = [
    styles.wrap,
    selected ? styles.selected : styles.idle,
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      className={wrapClasses}
      style={!selected && idleDelayMs !== undefined ? { animationDelay: `${idleDelayMs}ms` } : undefined}
    >
      <span className={`${styles.baseRing} ${color === 'w' ? styles.whiteRing : styles.blackRing}`} aria-hidden="true" />
      <img
        src={src}
        alt={`${colorLabel} ${charName} (${PIECE_ROLE[piece]})`}
        draggable={false}
        className={`${styles.img} ${variant === 'dark' ? styles.dark : ''}`}
      />
    </div>
  );
}
