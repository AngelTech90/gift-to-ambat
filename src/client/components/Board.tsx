import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { Color, PieceType, Square, TeamId } from '../../shared/types.ts';
import { getBoardCells, type AnimEvent } from '../chessLogic.ts';
import type { SpriteManifest } from '../sprites.ts';
import type { AnimSets } from '../animSets.ts';
import { TEAMS } from '../teams.ts';
import { PieceSprite } from './PieceSprite.tsx';
import styles from './Board.module.css';

interface BoardProps {
  fen: string;
  orientation: Color;
  whiteTeam: TeamId;
  blackTeam: TeamId;
  selected: Square | null;
  legalTargets: Square[];
  lastMove: { from: Square; to: Square } | null;
  checkSquare: Square | null;
  animEvent: AnimEvent | null;
  isDraw: boolean;
  isReducedMotion: boolean;
  manifest: SpriteManifest | null;
  animSets: AnimSets;
  onSquare: (sq: Square) => void;
  onDrop: (from: Square, to: Square) => void;
}

/** Display-space column/row (0..7) of a square for the given orientation. */
function displayPos(sq: Square, orientation: Color): { col: number; row: number } {
  const file = sq.charCodeAt(0) - 97;
  const rank = Number(sq[1]) - 1;
  return orientation === 'w' ? { col: file, row: 7 - rank } : { col: 7 - file, row: rank };
}

interface CaptureGhost {
  square: Square;
  team: TeamId;
  piece: PieceType;
  color: Color;
}

const GHOST_MS = 800;

const PIECE_ROLE: Record<PieceType, string> = {
  k: 'king',
  q: 'queen',
  r: 'rook',
  b: 'bishop',
  n: 'knight',
  p: 'pawn',
};

function squareHash(sq: Square): number {
  return (sq.charCodeAt(0) * 31 + sq.charCodeAt(1) * 17) % 1200;
}

function isDarkSquare(sq: Square): boolean {
  const file = sq.charCodeAt(0) - 97;
  const rank = Number(sq[1]) - 1;
  return (file + rank) % 2 === 0;
}

const BURST_ANGLES = [0, 60, 120, 180, 240, 300];
const CONFETTI_COLORS = ['#ef4444', '#facc15', '#22c55e', '#38bdf8', '#f472b6', '#a855f7'];

export function Board({
  fen,
  orientation,
  whiteTeam,
  blackTeam,
  selected,
  legalTargets,
  lastMove,
  checkSquare,
  animEvent,
  isDraw,
  isReducedMotion,
  manifest,
  animSets,
  onSquare,
  onDrop,
}: BoardProps) {
  const cells = useMemo(() => getBoardCells(fen, orientation), [fen, orientation]);
  const legalSet = useMemo(() => new Set(legalTargets), [legalTargets]);
  const [focusedSq, setFocusedSq] = useState<Square>('e2');
  const dragFromRef = useRef<Square | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);

  const isMirror = whiteTeam === blackTeam;

  // Event counter: changes on every board event so one-shot animations replay.
  const [eventId, setEventId] = useState(0);
  useEffect(() => {
    setEventId((e) => e + 1);
  }, [animEvent]);

  // Capture ghost: the captured piece stays on its square, plays its death
  // strip (or just fades) while the board already shows the mover. The timer
  // lives in its own effect so a following animEvent cannot cancel it.
  const [ghost, setGhost] = useState<CaptureGhost | null>(null);
  useEffect(() => {
    if (animEvent?.kind !== 'capture' || isReducedMotion) return;
    setGhost({
      square: animEvent.to,
      team: animEvent.capturedColor === 'w' ? whiteTeam : blackTeam,
      piece: animEvent.captured,
      color: animEvent.capturedColor,
    });
  }, [animEvent, isReducedMotion, whiteTeam, blackTeam]);
  useEffect(() => {
    if (!ghost) return undefined;
    const t = setTimeout(() => setGhost(null), GHOST_MS);
    return () => clearTimeout(t);
  }, [ghost]);

  const squareFromPoint = (clientX: number, clientY: number): Square | null => {
    const el = document.elementFromPoint(clientX, clientY);
    const cell = el?.closest<HTMLElement>('[data-square]');
    return (cell?.dataset.square as Square | undefined) ?? null;
  };

  const handlePointerDown = (sq: Square, hasPiece: boolean, e: React.PointerEvent) => {
    setFocusedSq(sq);
    if (hasPiece) {
      dragFromRef.current = sq;
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    } else {
      dragFromRef.current = null;
    }
  };

  const handlePointerUp = (sq: Square, e: React.PointerEvent) => {
    const from = dragFromRef.current;
    dragFromRef.current = null;
    const dropSq = squareFromPoint(e.clientX, e.clientY) ?? sq;
    if (from && dropSq && from !== dropSq) {
      onDrop(from, dropSq);
    } else {
      onSquare(sq);
    }
  };

  const confettiItems = useMemo(() => {
    if (animEvent?.kind !== 'mate' || isReducedMotion) return [];
    return Array.from({ length: 30 }, (_, i) => ({
      left: `${(i * 37) % 100}%`,
      dx: `${((i % 7) - 3) * 28}px`,
      rot: `${((i * 73) % 360) + 180}deg`,
      delay: `${(i % 10) * 60}ms`,
      color: CONFETTI_COLORS[i % CONFETTI_COLORS.length]!,
    }));
  }, [animEvent, isReducedMotion]);

  return (
    <div className={styles.boardWrap}>
      <div
        ref={boardRef}
        role="grid"
        aria-label="Chess board"
        className={`${styles.board} ${isDraw ? styles.drawBoard : ''}`}
      >
        {cells.map(({ square, piece }) => {
          const dark = isDarkSquare(square);
          const isSelected = selected === square;
          const isLegal = legalSet.has(square);
          const isLast = lastMove?.from === square || lastMove?.to === square;
          const isCheck =
            checkSquare === square || (animEvent?.kind === 'check' && animEvent.kingSquare === square);

          const teamId = piece ? (piece.color === 'w' ? whiteTeam : blackTeam) : null;
          const charName = piece && teamId ? TEAMS[teamId].pieces[piece.type].name : '';
          const ariaLabel = piece
            ? `${square}, ${piece.color === 'w' ? 'White' : 'Black'} ${charName} (${PIECE_ROLE[piece.type]})`
            : `${square}, empty`;

          // Move animation: the arriving piece glides in from its origin square
          // and lunges; the piece left in check shakes.
          const isArrival =
            !isReducedMotion &&
            (animEvent?.kind === 'move' || animEvent?.kind === 'capture') &&
            animEvent.to === square;
          let enter = null;
          let action: 'attack' | 'hurt' | null = null;
          if (isArrival && animEvent) {
            const from = displayPos(animEvent.from, orientation);
            const to = displayPos(animEvent.to, orientation);
            enter = { dx: from.col - to.col, dy: from.row - to.row };
            action = 'attack';
          } else if (!isReducedMotion && checkSquare === square) {
            action = 'hurt';
          }

          const showBurst = animEvent?.kind === 'capture' && animEvent.to === square && !isReducedMotion;
          const isWinnerKing =
            animEvent?.kind === 'mate' && piece?.type === 'k' && piece.color === animEvent.winner && !isReducedMotion;

          const sqClasses = [
            styles.square,
            dark ? styles.darkSq : '',
            isSelected ? styles.selectedSq : '',
            isLast ? styles.lastMoveSq : '',
            isCheck ? styles.checkSq : '',
          ]
            .filter(Boolean)
            .join(' ');

          return (
            <button
              key={square}
              type="button"
              role="gridcell"
              data-square={square}
              tabIndex={focusedSq === square ? 0 : -1}
              aria-label={ariaLabel}
              className={sqClasses}
              onFocus={() => setFocusedSq(square)}
              onPointerDown={(e) => handlePointerDown(square, Boolean(piece), e)}
              onPointerUp={(e) => handlePointerUp(square, e)}
            >
              {ghost && ghost.square === square && (
                <PieceSprite
                  key={`ghost-${eventId}`}
                  team={ghost.team}
                  piece={ghost.piece}
                  color={ghost.color}
                  variant={isMirror && ghost.color === 'b' ? 'dark' : 'normal'}
                  manifest={manifest}
                  anim={animSets[ghost.team]?.[ghost.piece] ?? null}
                  eventId={eventId}
                  captured
                  isReducedMotion={isReducedMotion}
                />
              )}
              {piece && teamId && (
                <PieceSprite
                  team={teamId}
                  piece={piece.type}
                  color={piece.color}
                  variant={isMirror && piece.color === 'b' ? 'dark' : 'normal'}
                  manifest={manifest}
                  selected={isSelected}
                  idleDelayMs={squareHash(square)}
                  className={isWinnerKing ? styles.winnerBounce : undefined}
                  anim={animSets[teamId]?.[piece.type] ?? null}
                  enter={enter}
                  action={action}
                  eventId={eventId}
                  isReducedMotion={isReducedMotion}
                />
              )}
              {isLegal && !piece && <span className={styles.legalDot} aria-hidden="true" />}
              {isLegal && piece && <span className={styles.captureRing} aria-hidden="true" />}
              {showBurst && (
                <span
                  className={styles.captureBurst}
                  style={{ '--burst-color': TEAMS[whiteTeam].themeColor } as React.CSSProperties}
                  aria-hidden="true"
                >
                  {BURST_ANGLES.map((deg) => {
                    const rad = (deg * Math.PI) / 180;
                    return (
                      <span
                        key={deg}
                        className={styles.burstDot}
                        style={
                          {
                            '--bx': `${Math.round(Math.cos(rad) * 28)}px`,
                            '--by': `${Math.round(Math.sin(rad) * 28)}px`,
                          } as React.CSSProperties
                        }
                      />
                    );
                  })}
                </span>
              )}
              {(square[1] === (orientation === 'w' ? '1' : '8') || square[0] === (orientation === 'w' ? 'a' : 'h')) && (
                <span className={styles.coord} aria-hidden="true">
                  {square}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {confettiItems.length > 0 && (
        <div className={styles.confettiLayer} aria-hidden="true">
          {confettiItems.map((c, idx) => (
            <span
              key={idx}
              className={styles.confetti}
              style={
                {
                  left: c.left,
                  background: c.color,
                  animationDelay: c.delay,
                  '--dx': c.dx,
                  '--rot': c.rot,
                } as React.CSSProperties
              }
            />
          ))}
        </div>
      )}
    </div>
  );
}
