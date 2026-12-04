import React, { useCallback, useEffect, useState } from 'react';
import type { MatchSummaryDTO } from '../../shared/types.ts';
import { api } from '../api.ts';
import { TEAMS } from '../teams.ts';
import { useLiveEvent } from '../live/LiveProvider.tsx';
import { useIdentity } from '../live/IdentityContext.tsx';
import styles from './DuelsScreen.module.css';

interface DuelsScreenProps {
  onNavigate: (hash: string) => void;
}

type Tab = 'friends' | 'bot';

/**
 * "Active duels" — the continue-anywhere screen. Only unfinished games live
 * here: online duels against friends and in-progress bot duels, each with its
 * own tab. History keeps the finished ones.
 */
export function DuelsScreen({ onNavigate }: DuelsScreenProps) {
  const { auth } = useIdentity();
  const [tab, setTab] = useState<Tab>('friends');
  const [onlineDuels, setOnlineDuels] = useState<MatchSummaryDTO[]>([]);
  const [botDuels, setBotDuels] = useState<MatchSummaryDTO[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const [onlineRes, botRes] = await Promise.all([
      api.listMatches(50, { status: 'active', mode: 'online', mine: true }),
      api.listMatches(50, { status: 'active', mode: 'bot' }),
    ]);
    if (onlineRes.ok) setOnlineDuels(onlineRes.value.matches);
    if (botRes.ok) setBotDuels(botRes.value.matches);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, 6000);
    return () => clearInterval(t);
  }, [load]);

  useLiveEvent(
    (msg) => {
      if (msg.type === 'match' || msg.type === 'challenge') void load();
    },
    [load],
  );

  const opponentOf = (m: MatchSummaryDTO): string | null => {
    if (!auth) return null;
    if (m.whitePlayer?.id === auth.player.id) return m.blackPlayer?.name ?? null;
    if (m.blackPlayer?.id === auth.player.id) return m.whitePlayer?.name ?? null;
    return null;
  };

  const rows: MatchSummaryDTO[] = tab === 'friends' ? onlineDuels : botDuels;

  return (
    <main className={styles.page}>
      <div className={styles.topBar}>
        <button type="button" className={styles.backBtn} onClick={() => onNavigate('#/')}>
          ← Back
        </button>
        <h1 className={styles.heading}>Active duels</h1>
      </div>

      <div className={styles.tabs} role="tablist" aria-label="Active duel types">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'friends'}
          className={tab === 'friends' ? styles.tabActive : styles.tab}
          onClick={() => setTab('friends')}
        >
          Friends {onlineDuels.length > 0 && <span className={styles.tabBadge}>{onlineDuels.length}</span>}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'bot'}
          className={tab === 'bot' ? styles.tabActive : styles.tab}
          onClick={() => setTab('bot')}
        >
          Bot {botDuels.length > 0 && <span className={styles.tabBadge}>{botDuels.length}</span>}
        </button>
      </div>

      {loading && <p className={styles.empty}>Loading…</p>}
      {!loading && rows.length === 0 && (
        <p className={styles.empty}>
          {tab === 'friends'
            ? 'No active duels. Challenge a friend from the chat!'
            : 'No bot duel in progress. Start one below.'}
        </p>
      )}

      <div className={styles.list}>
        {rows.map((m) => {
          const opponent = opponentOf(m);
          const myTurn = m.ply % 2 === 0 ? 'w' : 'b';
          return (
            <button key={m.id} type="button" className={styles.item} onClick={() => onNavigate(`#/play/${m.id}`)}>
              <div>
                <div className={styles.teams}>
                  <strong>{TEAMS[m.whiteTeam].name}</strong> vs <strong>{TEAMS[m.blackTeam].name}</strong>
                </div>
                <div className={styles.meta}>
                  {m.mode === 'online' ? `vs ${opponent ?? 'friend'}` : `Bot (lvl ${m.botLevel ?? '?'})`} · ply {m.ply} ·{' '}
                  {myTurn === 'w' ? 'White' : 'Black'} to move
                </div>
              </div>
              <span className={styles.resume}>Resume →</span>
            </button>
          );
        })}
      </div>

      {tab === 'bot' && (
        <button type="button" className={styles.newBotBtn} onClick={() => onNavigate('#/teams?mode=bot')}>
          New bot duel
        </button>
      )}
      {tab === 'friends' && (
        <button type="button" className={styles.newBotBtn} onClick={() => onNavigate('#/friends')}>
          Challenge a friend
        </button>
      )}
    </main>
  );
}
