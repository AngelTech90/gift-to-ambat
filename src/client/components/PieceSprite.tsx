import React, { useEffect, useState, type CSSProperties } from 'react';
import type { Color, PieceType, TeamId } from '../../shared/types.ts';
import type { SpriteManifest } from '../sprites.ts';
import type { PieceAnimSet } from '../spriteAnimation.ts';
import { ONE_SHOT_STATES, WALK_MS, pieceStripState, resolveStrip, stripFluidStyle } from '../spriteAnimation.ts';
import { TEAMS } from '../teams.ts';
import styles from './PieceSprite.module.css';
import './piece-animation.css';
import './piece-walk.css'; // must come after piece-animation.css (overrides its walk timing)

/** Board-square units: where this piece starts gliding from (its origin square). */
export interface EnterOffset {
  dx: number;
  dy: number;
}

interface PieceSpriteProps {
  team: TeamId;
  piece: PieceType;
  color: Color;
  variant: 'normal' | 'dark';
  manifest: SpriteManifest | null;
  selected?: boolean;
  idleDelayMs?: number;
  className?: string | undefined;
  /** Frame-strip set for this piece, or null to use the static sprite image. */
  anim?: PieceAnimSet | null;
  /** Set while this square is a move destination: glide in from the origin square. */
  enter?: EnterOffset | null;
  /** 'attack' lunges the mover, 'hurt' shakes the piece in check. */
  action?: 'attack' | 'hurt' | null;
  /** Changes on every board event, restarting one-shot animations. */
  eventId?: number;
  /** True on the capture ghost: death strip plays, then the piece fades out. */
  captured?: boolean;
  isReducedMotion?: boolean;
}

const PIECE_ROLE: Record<PieceType, string> = {
  k: 'king',
  q: 'queen',
  r: 'rook',
  b: 'bishop',
  n: 'knight',
  p: 'pawn',
};

export function PieceSprite({
  team,
  piece,
  color,
  variant,
  manifest,
  selected = false,
  idleDelayMs,
  className,
  anim = null,
  enter = null,
  action = null,
  eventId = 0,
  captured = false,
  isReducedMotion = false,
}: PieceSpriteProps) {
  const charName = TEAMS[team].pieces[piece].name;
  const colorLabel = color === 'w' ? 'White' : 'Black';
  const src = manifest?.[team]?.[piece]?.file ?? `/assets/sprites/${team}/${piece}.svg`;

  // Mount with the enter offset, then drop it one frame later so the slot's
  // transform transition glides the piece into place.
  const [atOrigin, setAtOrigin] = useState(enter !== null);
  useEffect(() => {
    if (!enter) {
      setAtOrigin(false);
      return;
    }
    setAtOrigin(true);
    const raf = requestAnimationFrame(() => setAtOrigin(false));
    return () => cancelAnimationFrame(raf);
  }, [enter?.dx, enter?.dy, eventId]); // eslint-disable-line react-hooks/exhaustive-deps

  // A moved piece is "walking" for WALK_MS: the slot glides (CSS transition) and
  // its walk strip plays. Pieces with no walk strip keep idle (resolveStrip falls
  // back), so rooks, Minecraft pieces etc. just glide.
  const [walking, setWalking] = useState(false);
  useEffect(() => {
    if (!enter || isReducedMotion || captured) {
      setWalking(false);
      return;
    }
    setWalking(true);
    const t = window.setTimeout(() => setWalking(false), WALK_MS);
    return () => window.clearTimeout(t);
  }, [enter?.dx, enter?.dy, eventId, isReducedMotion, captured]); // eslint-disable-line react-hooks/exhaustive-deps

  const dx = atOrigin && enter ? enter.dx : 0;
  const dy = atOrigin && enter ? enter.dy : 0;

  const resolved = anim ? resolveStrip(anim, captured ? 'death' : pieceStripState(walking, action)) : null;
  const strip = resolved?.strip ?? null;
  const actionClass = !captured && action === 'attack' ? 'ps-lunge' : !captured && action === 'hurt' ? 'ps-shake' : '';
  // Restart one-shot playback (action motion, non-looping strips) per event;
  // looping idle strips keep playing untouched.
  const needsRestart = actionClass !== '' || (resolved !== null && ONE_SHOT_STATES.includes(resolved.state));

  let frameStyle: CSSProperties | null = null;
  if (strip) {
    const s = stripFluidStyle(strip);
    if (isReducedMotion) {
      // App-level reduced motion: keep the pose (frame 0), drop the playback.
      const { animationName: _a, animationDuration: _d, animationTimingFunction: _t, animationIterationCount: _i, animationFillMode: _f, ...staticStyle } = s;
      frameStyle = staticStyle as CSSProperties;
    } else {
      frameStyle = s as CSSProperties;
    }
  }

  const wrapClasses = [
    styles.wrap,
    selected ? styles.selected : styles.idle,
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  const slotStyle = { '--ps-dx': `${dx}`, '--ps-dy': `${dy}`, '--ps-walk-ms': `${WALK_MS}ms` } as CSSProperties;
  const hopKey = `hop-${eventId}`;
  const actionKey = `action-${action ?? 'none'}-${eventId}`;
  const layerKey = needsRestart ? actionKey : 'static';

  return (
    <div
      className={wrapClasses}
      style={!selected && idleDelayMs !== undefined ? { animationDelay: `${idleDelayMs}ms` } : undefined}
    >
      <div className={`ps-slot${captured ? ' ps-captured' : ''}${walking ? ' ps-walking' : ''}`} style={slotStyle}>
        <div key={hopKey} className={enter && !isReducedMotion ? 'ps-hop' : undefined}>
          <div key={layerKey} className={`ps-action${actionClass ? ` ${actionClass}` : ''}`}>
            {frameStyle ? (
              <div
                className={`ps-frames${variant === 'dark' ? ` ${styles.dark}` : ''}`}
                style={frameStyle}
                aria-hidden="true"
              />
            ) : (
              <>
                <span
                  className={`${styles.baseRing} ${color === 'w' ? styles.whiteRing : styles.blackRing}`}
                  aria-hidden="true"
                />
                <img
                  src={src}
                  alt={`${colorLabel} ${charName} (${PIECE_ROLE[piece]})`}
                  draggable={false}
                  className={`${styles.img} ${variant === 'dark' ? styles.dark : ''}`}
                />
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
