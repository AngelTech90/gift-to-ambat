import React, { useState } from 'react';
import { TEAM_IDS, type BotPreset, type Color, type Franchise, type MatchMode, type TeamId } from '../../shared/types.ts';
import { api } from '../api.ts';
import { BOT_PRESETS } from '../bot/protocol.ts';
import { usePlayer } from '../player/PlayerProvider.tsx';
import { useSettings } from '../SettingsContext.tsx';
import { TEAMS } from '../teams.ts';
import { KingIcon } from './KingIcon.tsx';
import styles from './TeamSelect.module.css';

interface TeamSelectProps {
  mode: MatchMode;
  onNavigate: (hash: string) => void;
}

function teamToFranchise(team: TeamId): Franchise {
  return team === 'donkeykong' ? 'other' : team;
}

export function TeamSelect({ mode, onNavigate }: TeamSelectProps) {
  const { settings, updateSettings } = useSettings();
  const { setFilter } = usePlayer();
  const [whiteTeam, setWhiteTeam] = useState<TeamId>(settings.lastWhiteTeam);
  const [blackTeam, setBlackTeam] = useState<TeamId>(settings.lastBlackTeam);
  const [preset, setPreset] = useState<BotPreset>(settings.botPreset);
  const [botColor, setBotColor] = useState<Color>('b');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pickWhite = (t: TeamId) => {
    setWhiteTeam(t);
    setFilter(teamToFranchise(t));
  };

  const pickBlack = (t: TeamId) => {
    setBlackTeam(t);
    setFilter(teamToFranchise(t));
  };

  const handleStart = async () => {
    setSubmitting(true);
    setError(null);
    await updateSettings({
      lastWhiteTeam: whiteTeam,
      lastBlackTeam: blackTeam,
      lastMode: mode,
      botPreset: preset,
    });

    const res = await api.createMatch(
      mode === 'bot'
        ? {
            whiteTeam,
            blackTeam,
            mode: 'bot',
            botColor,
            botLevel: BOT_PRESETS[preset].skillLevel,
          }
        : {
            whiteTeam,
            blackTeam,
            mode: 'local',
          },
    );
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error.error);
      return;
    }
    onNavigate(`#/play/${res.value.id}`);
  };

  return (
    <main className={styles.page}>
      <div className={styles.topBar}>
        <button type="button" className={styles.backBtn} onClick={() => onNavigate('#/')}>
          ← Back
        </button>
        <h1 className={styles.heading}>{mode === 'bot' ? 'VS Stockfish Bot' : 'Pass & Play Duel'}</h1>
      </div>

      <section>
        <h2 className={styles.sectionTitle}>White Team ({TEAMS[whiteTeam].name})</h2>
        <div className={styles.carousel}>
          {TEAM_IDS.map((id) => {
            const def = TEAMS[id];
            return (
              <button
                key={id}
                type="button"
                className={`${styles.teamCard} ${whiteTeam === id ? styles.teamSelected : ''}`}
                style={{ '--card-color': def.themeColor } as React.CSSProperties}
                onClick={() => pickWhite(id)}
              >
                <KingIcon team={id} alt={def.name} className={styles.teamImg} reducedMotion={settings.reducedMotion === 'on'} />
                <span className={styles.teamName}>{def.name}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section>
        <h2 className={styles.sectionTitle}>Black Team ({TEAMS[blackTeam].name})</h2>
        <div className={styles.carousel}>
          {TEAM_IDS.map((id) => {
            const def = TEAMS[id];
            return (
              <button
                key={id}
                type="button"
                className={`${styles.teamCard} ${blackTeam === id ? styles.teamSelected : ''}`}
                style={{ '--card-color': def.themeColor } as React.CSSProperties}
                onClick={() => pickBlack(id)}
              >
                <KingIcon team={id} alt={def.name} className={styles.teamImg} reducedMotion={settings.reducedMotion === 'on'} />
                <span className={styles.teamName}>{def.name}</span>
              </button>
            );
          })}
        </div>
      </section>

      {mode === 'bot' && (
        <>
          <section>
            <h2 className={styles.sectionTitle}>Bot Difficulty</h2>
            <div className={styles.row}>
              {(['easy', 'medium', 'hard'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  className={`${styles.chip} ${preset === p ? styles.chipActive : ''}`}
                  onClick={() => setPreset(p)}
                >
                  {p.toUpperCase()}
                </button>
              ))}
            </div>
          </section>

          <section>
            <h2 className={styles.sectionTitle}>Bot Plays</h2>
            <div className={styles.row}>
              <button
                type="button"
                className={`${styles.chip} ${botColor === 'b' ? styles.chipActive : ''}`}
                onClick={() => setBotColor('b')}
              >
                Black (Default)
              </button>
              <button
                type="button"
                className={`${styles.chip} ${botColor === 'w' ? styles.chipActive : ''}`}
                onClick={() => setBotColor('w')}
              >
                White
              </button>
            </div>
          </section>
        </>
      )}

      {error && <p className={styles.err}>{error}</p>}

      <button type="button" className={styles.startBtn} disabled={submitting} onClick={() => void handleStart()}>
        {submitting ? 'Starting…' : 'Start Match'}
      </button>
    </main>
  );
}
