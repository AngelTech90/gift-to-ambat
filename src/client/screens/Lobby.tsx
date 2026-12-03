import React, { useEffect, useState } from 'react';
import type { MatchSummaryDTO } from '../../shared/types.ts';
import { api } from '../api.ts';
import { TEAMS } from '../teams.ts';
import styles from './Lobby.module.css';

interface LobbyProps {
  onNavigate: (hash: string) => void;
}

export function Lobby({ onNavigate }: LobbyProps) {
  const [lastActive, setLastActive] = useState<MatchSummaryDTO | null>(null);

  useEffect(() => {
    void api.listMatches(10).then((res) => {
      if (res.ok) {
        const active = res.value.matches.find((m) => m.status === 'active') ?? null;
        setLastActive(active);
      }
    });
  }, []);

  return (
    <main className={styles.page}>
      <div className={styles.header}>
        <h1 className={styles.title}>Nintendo Chess</h1>
        <p className={styles.subtitle}>Pass &amp; Play or vs. Stockfish</p>
      </div>

      <div className={styles.actions}>
        {lastActive && (
          <button
            type="button"
            className={styles.resumeBtn}
            onClick={() => onNavigate(`#/play/${lastActive.id}`)}
          >
            Resume: {TEAMS[lastActive.whiteTeam].name} vs {TEAMS[lastActive.blackTeam].name} (ply {lastActive.ply})
          </button>
        )}

        <button type="button" className={styles.primaryBtn} onClick={() => onNavigate('#/teams?mode=local')}>
          Play a friend
        </button>

        <button type="button" className={styles.secondaryBtn} onClick={() => onNavigate('#/teams?mode=bot')}>
          Play the bot
        </button>

        <button type="button" className={styles.secondaryBtn} onClick={() => onNavigate('#/history')}>
          History
        </button>
      </div>
    </main>
  );
}
