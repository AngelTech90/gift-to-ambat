import React from 'react';
import type { MatchDTO } from '../../shared/types.ts';
import { TEAMS } from '../teams.ts';
import styles from './ResultCard.module.css';

interface ResultCardProps {
  match: MatchDTO;
  /** Online duels have no local rematch; omit to hide the button. */
  onRematch?: () => void;
  onHome: () => void;
}

export function ResultCard({ match, onRematch, onHome }: ResultCardProps) {
  const winnerTeam =
    match.winner === 'w' ? TEAMS[match.whiteTeam] : match.winner === 'b' ? TEAMS[match.blackTeam] : null;
  const bg = winnerTeam ? winnerTeam.themeColor : '#475569';

  let heading = 'Draw!';
  let sub = match.status === 'stalemate' ? 'Stalemate' : 'Match drawn';
  if (winnerTeam && match.winner) {
    heading = `${winnerTeam.name} Wins!`;
    sub = `${match.winner === 'w' ? 'White' : 'Black'} by ${match.status}`;
  }

  return (
    <div className={styles.overlay} role="dialog" aria-label="Match result">
      <div className={styles.card} style={{ background: bg }}>
        <h2 className={styles.heading}>{heading}</h2>
        <p className={styles.sub}>{sub}</p>
        <div className={styles.actions}>
          {onRematch && (
            <button type="button" className={styles.btn} onClick={onRematch}>
              Rematch
            </button>
          )}
          <button type="button" className={styles.btn} onClick={onHome}>
            {onRematch ? 'Home' : 'Back to menu'}
          </button>
        </div>
      </div>
    </div>
  );
}
