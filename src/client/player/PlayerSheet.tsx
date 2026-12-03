import React, { useState } from 'react';
import type { TeamId } from '../../shared/types.ts';
import { TEAMS } from '../teams.ts';
import { usePlayer, type PlaylistFilter } from './PlayerProvider.tsx';
import styles from './PlayerSheet.module.css';

const FILTER_CHIPS: Array<{ id: PlaylistFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'favorites', label: 'Favorites' },
  { id: 'mario', label: 'Mario' },
  { id: 'zelda', label: 'Zelda' },
  { id: 'kirby', label: 'Kirby' },
  { id: 'sonic', label: 'Sonic' },
  { id: 'pacman', label: 'Pac-Man' },
  { id: 'minecraft', label: 'Minecraft' },
  { id: 'other', label: 'Other' },
];

export function PlayerSheet() {
  const {
    status,
    track,
    position,
    duration,
    volume,
    queue,
    filter,
    sheetOpen,
    setSheetOpen,
    play,
    pause,
    next,
    prev,
    seek,
    setVolume,
    toggleShuffle,
    setRepeat,
    setFilter,
    toggleFavorite,
    ytContainerRef,
  } = usePlayer();

  const [draftPos, setDraftPos] = useState<number | null>(null);
  const accentColor =
    track && track.franchise !== 'other' ? TEAMS[track.franchise as TeamId].themeColor : '#38bdf8';

  const cycleRepeat = () => {
    const nextMode = queue.repeat === 'off' ? 'all' : queue.repeat === 'all' ? 'one' : 'off';
    setRepeat(nextMode);
  };

  return (
    <div
      className={sheetOpen ? styles.backdrop : styles.hiddenBackdrop}
      role="dialog"
      aria-modal={sheetOpen}
      aria-label="Music player"
      onClick={(e) => {
        if (e.target === e.currentTarget) setSheetOpen(false);
      }}
    >
      <div className={styles.sheet} style={{ '--sheet-accent': accentColor } as React.CSSProperties}>
        <div className={styles.handleRow}>
          <div className={styles.handle} aria-hidden="true" />
          <button type="button" className={styles.closeBtn} onClick={() => setSheetOpen(false)}>
            Close
          </button>
        </div>

        <div ref={ytContainerRef} className={styles.ytBox} />

        <div>
          <strong>{track ? track.title : 'No playable tracks'}</strong>
          {track?.composer && <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>{track.composer}</div>}
        </div>

        <input
          type="range"
          min={0}
          max={Math.max(1, Math.floor(duration))}
          value={draftPos ?? Math.floor(position)}
          className={styles.scrubber}
          aria-label="Seek track"
          onInput={(e) => setDraftPos(Number((e.target as HTMLInputElement).value))}
          onChange={(e) => {
            const v = Number((e.target as HTMLInputElement).value);
            setDraftPos(null);
            seek(v);
          }}
        />

        <div className={styles.controls}>
          <button
            type="button"
            className={`${styles.ctrlBtn} ${queue.shuffle ? styles.activeBtn : ''}`}
            onClick={toggleShuffle}
            aria-label="Toggle shuffle"
          >
            🔀
          </button>
          <button type="button" className={styles.ctrlBtn} onClick={prev} aria-label="Previous track">
            ⏮
          </button>
          <button
            type="button"
            className={styles.ctrlBtn}
            onClick={() => (status === 'playing' ? pause() : void play())}
            aria-label={status === 'playing' ? 'Pause' : 'Play'}
          >
            {status === 'playing' ? '⏸' : '▶'}
          </button>
          <button type="button" className={styles.ctrlBtn} onClick={next} aria-label="Next track">
            ⏭
          </button>
          <button
            type="button"
            className={`${styles.ctrlBtn} ${queue.repeat !== 'off' ? styles.activeBtn : ''}`}
            onClick={cycleRepeat}
            aria-label="Cycle repeat"
          >
            {queue.repeat === 'one' ? '🔂' : '🔁'}
          </button>
          {track && (
            <button
              type="button"
              className={`${styles.ctrlBtn} ${track.favorite ? styles.activeBtn : ''}`}
              onClick={() => void toggleFavorite(track.id)}
              aria-label="Toggle favorite"
            >
              {track.favorite ? '♥' : '♡'}
            </button>
          )}
        </div>

        <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.82rem' }}>
          Volume
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={volume}
            onChange={(e) => setVolume(Number(e.target.value))}
            style={{ flex: 1 }}
          />
        </label>

        <div className={styles.chips}>
          {FILTER_CHIPS.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`${styles.chip} ${filter === c.id ? styles.activeBtn : ''}`}
              onClick={() => setFilter(c.id)}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div className={styles.queueList}>
          {queue.tracks.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`${styles.queueItem} ${track?.id === t.id ? styles.queueCurrent : ''}`}
              onClick={() => void play(t.id)}
            >
              <span>{t.title}</span>
              <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                {queue.unavailable.has(t.id) ? 'Unavailable' : t.franchise}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
