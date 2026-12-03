import React from 'react';
import { usePlayer } from './PlayerProvider.tsx';
import styles from './MiniPlayer.module.css';

export function MiniPlayer() {
  const { status, track, play, pause, next, setSheetOpen } = usePlayer();

  return (
    <div className={styles.bar} role="region" aria-label="Music mini player">
      <button type="button" className={styles.info} onClick={() => setSheetOpen(true)}>
        <span className={styles.art} aria-hidden="true">
          ♪
        </span>
        <span className={styles.title}>{track ? track.title : 'No playable tracks'}</span>
      </button>

      <div className={styles.controls}>
        <button
          type="button"
          className={styles.btn}
          aria-label={status === 'playing' ? 'Pause' : 'Play'}
          onClick={() => {
            if (status === 'playing') {
              pause();
            } else {
              // MUSIC-S8: first playback initiated while sheet visible
              if (status === 'idle') setSheetOpen(true);
              void play();
            }
          }}
        >
          {status === 'playing' ? '⏸' : '▶'}
        </button>
        <button type="button" className={styles.btn} aria-label="Next track" onClick={next}>
          ⏭
        </button>
      </div>
    </div>
  );
}
