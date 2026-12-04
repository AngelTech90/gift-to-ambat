import React, { useEffect, useState } from 'react';
import type { MatchSummaryDTO } from '../../shared/types.ts';
import { api } from '../api.ts';
import { TEAMS } from '../teams.ts';
import { useIdentity } from '../live/IdentityContext.tsx';
import styles from './History.module.css';

interface HistoryProps {
  onNavigate: (hash: string) => void;
}

/**
 * History shows finished games only (duels and bot games). Games still in
 * progress live on the "Active duels" screen, not here.
 */
export function History({ onNavigate }: HistoryProps) {
  const { auth } = useIdentity();
  const [matches, setMatches] = useState<MatchSummaryDTO[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void api.listMatches(30, { status: 'finished' }).then((res) => {
      if (res.ok) setMatches(res.value.matches);
      setLoading(false);
    });
  }, []);

  const labelFor = (m: MatchSummaryDTO): string => {
    if (m.mode === 'bot') return `Bot (lvl ${m.botLevel ?? '?'})`;
    if (m.mode === 'online' && auth) {
      const opponent =
        m.whitePlayer?.id === auth.player.id ? m.blackPlayer?.name : m.whitePlayer?.name;
      return `Duel vs ${opponent ?? 'friend'}`;
    }
    return 'Pass & Play';
  };

  return (
    <main className={styles.page}>
      <div className={styles.topBar}>
        <button type="button" className={styles.backBtn} onClick={() => onNavigate('#/')}>
          ← Back
        </button>
        <h1 className={styles.heading}>History</h1>
      </div>

      {loading && <p className={styles.empty}>Loading…</p>}
      {!loading && matches.length === 0 && <p className={styles.empty}>No finished games yet.</p>}

      <div className={styles.list}>
        {matches.map((m) => (
          <button
            key={m.id}
            type="button"
            className={styles.item}
            onClick={() => onNavigate(`#/play/${m.id}`)}
          >
            <div>
              <div>
                <strong>{TEAMS[m.whiteTeam].name}</strong> vs <strong>{TEAMS[m.blackTeam].name}</strong>
              </div>
              <div className={styles.meta}>
                {labelFor(m)} · {m.ply} ply ·{' '}
                {m.winner
                  ? `${m.winner === 'w' ? TEAMS[m.whiteTeam].name : TEAMS[m.blackTeam].name} wins (${m.status})`
                  : m.status}
              </div>
            </div>
            <span>View →</span>
          </button>
        ))}
      </div>
    </main>
  );
}
