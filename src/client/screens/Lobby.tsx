import React, { useEffect, useState, type CSSProperties } from 'react';
import type { MatchSummaryDTO, TeamId } from '../../shared/types.ts';
import { api } from '../api.ts';
import { builtinAnimSets, type AnimSets } from '../animSets.ts';
import { resolveStrip, stripFluidStyle, type StripSpec } from '../spriteAnimation.ts';
import { TEAMS } from '../teams.ts';
import type { SpriteManifest } from '../sprites.ts';
import { useSettings } from '../SettingsContext.tsx';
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
  const [lastActive, setLastActive] = useState<MatchSummaryDTO | null>(null);
  const [anim] = useState<AnimSets>(() => builtinAnimSets());
  const [manifest, setManifest] = useState<SpriteManifest | null>(null);

  useEffect(() => {
    void api.listMatches(10).then((res) => {
      if (res.ok) {
        const active = res.value.matches.find((m) => m.status === 'active') ?? null;
        setLastActive(active);
      }
    });
  }, []);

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
        <p className={styles.subtitle}>Pass &amp; Play or vs. Stockfish</p>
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
        {lastActive && (
          <button
            type="button"
            className={styles.resumeBtn}
            onClick={() => onNavigate(`#/play/${lastActive.id}`)}
          >
            <span className={styles.resumePulse} aria-hidden="true" />
            Resume: {TEAMS[lastActive.whiteTeam].name} vs {TEAMS[lastActive.blackTeam].name} (ply{' '}
            {lastActive.ply})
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

      <p className={styles.footerTag}>7 teams · 42 hand-placed sprites</p>
    </main>
  );
}
