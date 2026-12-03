import React from 'react';
import type { Color, PromotionPiece, TeamId } from '../../shared/types.ts';
import type { SpriteManifest } from '../sprites.ts';
import { TEAMS } from '../teams.ts';
import styles from './PromotionSheet.module.css';

interface PromotionSheetProps {
  team: TeamId;
  color: Color;
  manifest: SpriteManifest | null;
  onPick: (piece: PromotionPiece) => void;
  onCancel: () => void;
}

const PROMO_OPTIONS: readonly PromotionPiece[] = ['q', 'r', 'b', 'n'];

export function PromotionSheet({ team, manifest, onPick, onCancel }: PromotionSheetProps) {
  const def = TEAMS[team];

  return (
    <div className={styles.backdrop} role="dialog" aria-modal="true" aria-label="Promote pawn">
      <div className={styles.sheet}>
        <h3 className={styles.title}>Promote Pawn</h3>
        <div className={styles.grid}>
          {PROMO_OPTIONS.map((p) => (
            <button key={p} type="button" className={styles.option} onClick={() => onPick(p)}>
              <img
                src={manifest?.[team]?.[p]?.file ?? `/assets/sprites/${team}/${p}.svg`}
                alt={def.pieces[p].name}
                className={styles.optionImg}
                draggable={false}
              />
              <span className={styles.optionName}>{def.pieces[p].name}</span>
            </button>
          ))}
        </div>
        <button type="button" className={styles.cancelBtn} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
