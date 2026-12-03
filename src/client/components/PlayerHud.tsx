import React from 'react';
import type { Color, PieceType, TeamId } from '../../shared/types.ts';
import type { SpriteManifest } from '../sprites.ts';
import { TEAMS } from '../teams.ts';
import styles from './PlayerHud.module.css';

interface PlayerHudProps {
  color: Color;
  team: TeamId;
  opponentTeam: TeamId;
  captured: PieceType[];
  isTurn: boolean;
  mirrored: boolean;
  manifest: SpriteManifest | null;
}

export function PlayerHud({
  color,
  team,
  opponentTeam,
  captured,
  isTurn,
  mirrored,
  manifest,
}: PlayerHudProps) {
  const def = TEAMS[team];
  const kingSrc = manifest?.[team]?.k?.file ?? `/assets/sprites/${team}/k.svg`;

  return (
    <div
      className={`${styles.hud} ${isTurn ? styles.active : ''} ${mirrored ? styles.mirrored : ''}`}
      style={{ '--hud-team': def.themeColor } as React.CSSProperties}
    >
      <div className={styles.identity}>
        {isTurn && <span className={styles.turnDot} aria-label="Active turn" />}
        <img src={kingSrc} alt={def.name} className={styles.avatar} draggable={false} />
        <span className={styles.name}>
          {def.name} ({color === 'w' ? 'White' : 'Black'})
        </span>
      </div>
      <div className={styles.captured} aria-label="Captured pieces">
        {captured.map((p, idx) => (
          <img
            key={`${p}-${idx}`}
            src={manifest?.[opponentTeam]?.[p]?.file ?? `/assets/sprites/${opponentTeam}/${p}.svg`}
            alt={TEAMS[opponentTeam].pieces[p].name}
            className={styles.capImg}
            draggable={false}
          />
        ))}
      </div>
    </div>
  );
}
