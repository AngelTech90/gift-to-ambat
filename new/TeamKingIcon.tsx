import React, { useState } from 'react';
import type { TeamId } from '../../shared/types.ts';
import { builtinAnimSets } from '../animSets.ts';
import { bust } from '../buildId.ts';
import { stripFluidStyle } from '../spriteAnimation.ts';
import { TEAMS } from '../teams.ts';
import '../components/piece-animation.css'; // defines the ps-strip keyframes
import styles from './TeamKingIcon.module.css';

// Built once: strips are validated and their URLs are already ?v=BUILD_ID stamped.
const ANIM = builtinAnimSets();

interface TeamKingIconProps {
  team: TeamId;
  alt?: string;
  className?: string;
  /** Wire to the app's reduced-motion setting; the CSS media query also covers the OS setting. */
  reducedMotion?: boolean;
}

/**
 * Team picker icon: the team's king sprite, animated with its idle strip when
 * one exists. Falls back to the static k.png, then to the generic k.svg sphere
 * if the PNG fails to load.
 */
export function TeamKingIcon({ team, alt, className, reducedMotion = false }: TeamKingIconProps) {
  const [pngFailed, setPngFailed] = useState(false);
  const label = alt ?? TEAMS[team].name;
  const strip = ANIM[team]?.k?.idle ?? null;
  const cls = [styles.icon, className ?? ''].filter(Boolean).join(' ');

  if (strip) {
    const s = stripFluidStyle(strip);
    if (reducedMotion) {
      // Keep frame 0, drop the playback.
      for (const k of ['animationName', 'animationDuration', 'animationTimingFunction', 'animationIterationCount', 'animationFillMode']) {
        delete s[k];
      }
    }
    return (
      <span className={cls} role="img" aria-label={label}>
        <span className={styles.frames} style={s as React.CSSProperties} aria-hidden="true" />
      </span>
    );
  }

  const ext = pngFailed ? 'svg' : 'png';
  return (
    <span className={cls}>
      <img
        src={bust(`/assets/sprites/${team}/k.${ext}`)}
        alt={label}
        className={styles.img}
        draggable={false}
        onError={() => setPngFailed(true)}
      />
    </span>
  );
}
