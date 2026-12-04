import React, { useMemo, useState } from 'react';
import type { TeamId } from '../../shared/types.ts';
import { builtinAnimSets } from '../animSets.ts';
import { resolveKingIcon, sphereUrl } from '../kingIcon.ts';
import type { SpriteManifest } from '../sprites.ts';
import { stripFluidStyle } from '../spriteAnimation.ts';
import '../components/piece-animation.css'; // global `ps-strip` keyframes used by stripFluidStyle
import styles from './KingIcon.module.css';

interface KingIconProps {
  team: TeamId;
  /** Accessible name (the team name). */
  alt: string;
  /** Pass the caller's size class (TeamSelect: styles.teamImg). */
  className?: string | undefined;
  manifest?: SpriteManifest | null;
  /** Wire to the app's reduced-motion setting; the CSS media query covers the OS setting. */
  reducedMotion?: boolean;
}

// Built once: validates the strips and stamps their URLs with ?v=BUILD_ID.
let cachedAnims: ReturnType<typeof builtinAnimSets> | null = null;
function anims() {
  return (cachedAnims ??= builtinAnimSets());
}

export function KingIcon({ team, alt, className, manifest = null, reducedMotion = false }: KingIconProps) {
  const source = useMemo(() => resolveKingIcon(team, anims(), manifest), [team, manifest]);
  // If the themed PNG 404s, fall back to the sphere once rather than show a broken image.
  const [broken, setBroken] = useState(false);
  const frameStyle = useMemo(() => {
    if (source.kind !== 'strip') return undefined;
    const style = stripFluidStyle(source.strip) as React.CSSProperties;
    if (reducedMotion) {
      for (const k of ['animationName', 'animationDuration', 'animationTimingFunction', 'animationIterationCount', 'animationFillMode']) {
        delete (style as Record<string, unknown>)[k];
      }
    }
    return style;
  }, [source, reducedMotion]);

  if (source.kind === 'strip' && !broken) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`${styles.icon} ${className ?? ''}`}
      >
        <div
          className={`${styles.frames} ${'ps-frames'}`}
          style={frameStyle}
          aria-hidden="true"
        />
      </div>
    );
  }

  const src = source.kind === 'png' && !broken ? source.src : sphereUrl(team);
  const isSphere = source.kind === 'sphere' || broken;
  return (
    <img
      src={src}
      alt={alt}
      draggable={false}
      className={`${styles.img} ${isSphere ? styles.sphere : ''} ${className ?? ''}`}
      onError={() => setBroken(true)}
    />
  );
}
