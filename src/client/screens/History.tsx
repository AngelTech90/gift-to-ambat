import React, { useEffect, useState } from 'react';
import type { MatchSummaryDTO } from '../../shared/types.ts';
import { api } from '../api.ts';
import { TEAMS } from '../teams.ts';
import styles from './History.module.css';

interface HistoryProps {
  onNavigate: (hash: string) => void;
}

export function History({ onNavigate }: HistoryProps) {
  const [matches, setMatches] = useState<MatchSummaryDTO[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void api.listMatches(20).then((res) => {
      if (res.ok) setMatches(res.value.matches);
      setLoading(false);
    });
  }, []);

  return (
    <main className={styles.page}>
      <div className={styles.topBar}>
        <button type="button" className={styles.backBtn} onClick={() => onNavigate('#/')}>
          ← Back
        </button>
        <h1 className={styles.heading}>Match History</h1>
      </div>

      {loading && <p className={styles.empty}>Loading…</p>}
      {!loading && matches.length === 0 && <p className={styles.empty}>No matches played yet.</p>}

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
                {m.mode === 'bot' ? `Bot (lvl ${m.botLevel})` : 'Local'} · {m.ply} ply · {m.status}
              </div>
            </div>
            <span>{m.status === 'active' ? 'Resume →' : 'View →'}</span>
          </button>
        ))}
      </div>
    </main>
  );
}
