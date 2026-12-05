import React, { useCallback, useEffect, useState, type CSSProperties } from 'react';
import type { MatchSummaryDTO, TeamId } from '../../shared/types.ts';
import { api } from '../api.ts';
import { builtinAnimSets, type AnimSets } from '../animSets.ts';
import { resolveStrip, stripFluidStyle, type StripSpec } from '../spriteAnimation.ts';
import { TEAMS } from '../teams.ts';
import type { SpriteManifest } from '../sprites.ts';
import { useSettings } from '../SettingsContext.tsx';
import { useLiveEvent } from '../live/LiveProvider.tsx';
import { useIdentity } from '../live/IdentityContext.tsx';
import styles from './Lobby.module.css';

interface LobbyProps {
  onNavigate: (hash: string) => void;
}

/** One animated team sprite for the lobby parade. */
function ParadeSprite({
  team,
  anim,
  manifest,
  isReducedMotion,
  delayMs,
}: {
  team: TeamId;
  anim: AnimSets;
  manifest: SpriteManifest | null;
  isReducedMotion: boolean;
  delayMs: number;
}) {
  const set = anim[team]?.k ?? null;
  const strip: StripSpec | null = set ? resolveStrip(set, 'idle').strip : null;
  const src = manifest?.[team]?.k?.file ?? `/assets/sprites/${team}/k.svg`;

  const stripStyle = strip
    ? isReducedMotion
      ? { ...stripFluidStyle(strip), animationName: 'none' }
      : stripFluidStyle(strip)
    : null;

  return (
    <div
      className={styles.paradeSprite}
      style={{ '--glow': TEAMS[team].themeColor, animationDelay: `${delayMs}ms` } as CSSProperties}
      title={TEAMS[team].name}
    >
      {stripStyle ? (
        <div className={styles.strip} style={stripStyle} />
      ) : (
        <img src={src} alt="" className={styles.staticSprite} draggable={false} />
      )}
    </div>
  );
}

export function Lobby({ onNavigate }: LobbyProps) {
  const { isReducedMotion } = useSettings();
  const { auth, logout } = useIdentity();
  const [activeDuels, setActiveDuels] = useState<MatchSummaryDTO[]>([]);
  const [unreadInbox, setUnreadInbox] = useState(0);
  const [anim] = useState<AnimSets>(() => builtinAnimSets());
  const [manifest, setManifest] = useState<SpriteManifest | null>(null);

  const refreshBadges = useCallback(async () => {
    if (!auth) {
      setActiveDuels([]);
      setUnreadInbox(0);
      return;
    }
    const [activeRes, inboxRes] = await Promise.all([
      api.listMatches(20, { status: 'active', mine: true }),
      api.getInbox(),
    ]);
    if (activeRes.ok) {
      setActiveDuels(activeRes.value.matches);
    } else if (activeRes.error.code === 'unauthorized') {
      setActiveDuels([]);
    }
    if (inboxRes.ok) setUnreadInbox(inboxRes.value.unreadCount);
    else if (inboxRes.error.code === 'unauthorized') setUnreadInbox(0);
  }, [auth]);

  useEffect(() => {
    void refreshBadges();
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') void refreshBadges();
    }, 8000);
    return () => clearInterval(t);
  }, [refreshBadges]);

  // Live nudges keep the badges honest without waiting for the next poll.
  useLiveEvent((msg) => {
    if (msg.type === 'inbox' || msg.type === 'match' || msg.type === 'challenge') {
      void refreshBadges();
    }
  }, [refreshBadges]);

  useEffect(() => {
    let cancelled = false;
    void fetch('/assets/sprites/manifest.json')
      .then((r) => (r.ok ? r.json() : null))
      .then((raw: unknown) => {
        if (cancelled || !raw || typeof raw !== 'object') return;
        const sprites = (raw as { sprites?: SpriteManifest }).sprites;
        if (sprites) setManifest(sprites);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const teamIds = Object.keys(TEAMS) as TeamId[];
  const activeCount = activeDuels.length;

  return (
    <main className={styles.page}>
      <div className={styles.backdrop} aria-hidden="true">
        <div className={`${styles.orb} ${styles.orbA}`} />
        <div className={`${styles.orb} ${styles.orbB}`} />
        <div className={`${styles.orb} ${styles.orbC}`} />
        <div className={styles.checker} />
      </div>

      <div className={styles.header}>
        <h1 className={styles.title}>Nintendo Chess</h1>
        <p className={styles.subtitle}>Duel friends online, pass &amp; play, or fight Stockfish</p>
        <div className={styles.teamDots} aria-hidden="true">
          {teamIds.map((id) => (
            <span key={id} className={styles.teamDot} style={{ background: TEAMS[id].themeColor }} />
          ))}
        </div>
      </div>

      <div className={styles.parade} aria-hidden="true">
        {teamIds.map((id, i) => (
          <ParadeSprite
            key={id}
            team={id}
            anim={anim}
            manifest={manifest}
            isReducedMotion={isReducedMotion}
            delayMs={i * 260}
          />
        ))}
      </div>

      <div className={styles.actions}>
        <button type="button" className={activeCount > 0 ? styles.resumeBtn : styles.secondaryBtn} onClick={() => onNavigate('#/duels')}>
          {activeCount > 0 && <span className={styles.resumePulse} aria-hidden="true" />}
          Active duels
          {activeCount > 0 && <span className={styles.counter}>{activeCount}</span>}
        </button>

        <button type="button" className={styles.primaryBtn} onClick={() => onNavigate('#/friends')}>
          Duel a friend
        </button>

        <button type="button" className={styles.secondaryBtn} onClick={() => onNavigate('#/inbox')}>
          Inbox
          {unreadInbox > 0 && <span className={styles.counterRed}>{unreadInbox}</span>}
        </button>

        <button type="button" className={styles.secondaryBtn} onClick={() => onNavigate('#/teams?mode=local')}>
          Pass &amp; play
        </button>

        <button type="button" className={styles.secondaryBtn} onClick={() => onNavigate('#/teams?mode=bot')}>
          Play the bot
        </button>

        <button type="button" className={styles.secondaryBtn} onClick={() => onNavigate('#/history')}>
          History
        </button>
      </div>

      <p className={styles.footerTag}>7 teams · 42 hand-placed sprites</p>
      <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', fontSize: '0.85rem', opacity: 0.9 }}>
        {auth ? (
          <>
            <span>Signed in as <strong>{auth.player.name}</strong></span>
            <button type="button" className={styles.secondaryBtn} style={{ padding: '0.35rem 0.75rem', width: 'auto' }} onClick={() => void logout()}>
              Sign out
            </button>
          </>
        ) : (
          <button type="button" className={styles.secondaryBtn} style={{ padding: '0.35rem 0.75rem', width: 'auto' }} onClick={() => onNavigate('#/auth')}>
            Sign in for online play
          </button>
        )}
      </div>
    </main>
  );
}
