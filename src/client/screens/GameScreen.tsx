import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Chess, type Square as ChessJsSquare } from 'chess.js';
import type { Color, MatchId, PromotionPiece, Square } from '../../shared/types.ts';
import { api } from '../api.ts';
import { BotController } from '../bot/BotController.ts';
import { BOT_PRESETS } from '../bot/protocol.ts';
import {
  boardOrientation,
  capturedPieces,
  findKingSquare,
  needsPromotion,
  turnFromFen,
} from '../chessLogic.ts';
import { Board } from '../components/Board.tsx';
import { PlayerHud } from '../components/PlayerHud.tsx';
import { PromotionSheet } from '../components/PromotionSheet.tsx';
import { ResultCard } from '../components/ResultCard.tsx';
import { builtinAnimSets } from '../animSets.ts';
import { gameReducer, initialGameUiState } from '../gameReducer.ts';
import { useSettings } from '../SettingsContext.tsx';
import { useIdentity } from '../live/IdentityContext.tsx';
import { useLive, useLiveEvent } from '../live/LiveProvider.tsx';
import { BUILD_ID } from '../buildId.ts';
import type { ManifestFile, SpriteManifest } from '../sprites.ts';
import { TEAMS } from '../teams.ts';
import styles from './GameScreen.module.css';

interface GameScreenProps {
  matchId: MatchId;
  onNavigate: (hash: string) => void;
}

export function GameScreen({ matchId, onNavigate }: GameScreenProps) {
  const { settings, updateSettings, isReducedMotion } = useSettings();
  const { auth } = useIdentity();
  const { status: liveStatus } = useLive();
  const [state, dispatch] = useReducer(gameReducer, initialGameUiState);
  const stateRef = useRef(state);
  stateRef.current = state;
  const [manifest, setManifest] = useState<SpriteManifest | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const botRef = useRef<BotController | null>(null);
  const botReadyRef = useRef(false);

  // Load sprite manifest once
  useEffect(() => {
    void fetch(`/assets/sprites/manifest.json?v=${encodeURIComponent(BUILD_ID)}`)
      .then((r) => (r.ok ? (r.json() as Promise<ManifestFile>) : null))
      .then((m) => {
        if (m?.sprites) setManifest(m.sprites);
      })
      .catch(() => {});
  }, []);

  // Load match
  const reloadMatch = useCallback(async () => {
    const res = await api.getMatch(matchId);
    if (!res.ok) {
      dispatch({ type: 'submitFailed', message: res.error.error });
      return;
    }
    dispatch({
      type: 'loaded',
      match: res.value,
      orientation: boardOrientation(res.value, settings, auth?.player.id),
    });
  }, [matchId, settings, auth?.player.id]);

  useEffect(() => {
    void reloadMatch();
  }, [reloadMatch]);

  // Online duels: apply live snapshots pushed by the WebSocket. Server state
  // is the single source of truth; one ply ahead is animated as a move.
  useLiveEvent(
    (msg) => {
      if (msg.type !== 'match' || msg.match.id !== matchId) return;
      const current = stateRef.current.match;
      if (!current) {
        dispatch({ type: 'loaded', match: msg.match, orientation: boardOrientation(msg.match, settings, auth?.player.id) });
        return;
      }
      if (msg.match.updatedAt === current.updatedAt) return;
      const lastMove = msg.match.moves[msg.match.moves.length - 1] ?? null;
      if (lastMove && msg.match.ply === current.ply + 1) {
        dispatch({
          type: 'moveApplied',
          match: msg.match,
          move: lastMove,
          orientation: boardOrientation(msg.match, settings, auth?.player.id),
        });
      } else {
        dispatch({ type: 'loaded', match: msg.match, orientation: boardOrientation(msg.match, settings, auth?.player.id) });
      }
    },
    [matchId, settings, auth?.player.id],
  );

  // Fallback sync: when the live socket is down (or while it reconnects), a
  // light poll keeps online duels moving. Local/bot play never polls.
  const matchModeRef = useRef<'local' | 'bot' | 'online' | null>(null);
  useEffect(() => {
    matchModeRef.current = state.match?.mode ?? null;
  }, [state.match]);
  useEffect(() => {
    if (matchModeRef.current !== 'online') return;
    if (liveStatus === 'online') return;
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') void reloadMatch();
    }, 3500);
    return () => clearInterval(t);
  }, [liveStatus, reloadMatch]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') void reloadMatch();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [reloadMatch]);

  // Consume animQueue sequentially
  const currentAnim = state.animQueue[0] ?? null;
  useEffect(() => {
    if (!currentAnim) return;
    if (currentAnim.kind === 'check' && !isReducedMotion && typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate(40);
    }
    const ms = isReducedMotion
      ? 1
      : currentAnim.kind === 'mate'
        ? 2500
        : currentAnim.kind === 'check'
          ? 600
          : currentAnim.kind === 'draw'
            ? 400
            : 280;
    const t = setTimeout(() => dispatch({ type: 'animDone' }), ms);
    return () => clearTimeout(t);
  }, [currentAnim, isReducedMotion]);

  // Auto-dismiss toast
  useEffect(() => {
    if (!state.error) return;
    const t = setTimeout(() => dispatch({ type: 'clearError' }), 3000);
    return () => clearTimeout(t);
  }, [state.error]);

  const submitMove = useCallback(
    async (from: Square, to: Square, promotion?: PromotionPiece) => {
      if (!state.match) return;
      dispatch({ type: 'submitStart' });
      const res = await api.submitMove(state.match.id, {
        from,
        to,
        ...(promotion ? { promotion } : {}),
        expectedPly: state.match.ply,
      });
      if (!res.ok) {
        dispatch({ type: 'submitFailed', message: res.error.error });
        if (res.error.code === 'illegal_move' || res.error.code === 'stale_ply' || res.error.code === 'match_over' || res.error.code === 'not_found') {
          void reloadMatch();
        }
        return;
      }

      const { match, move } = res.value;
      const moverColor: Color = move.ply % 2 === 1 ? 'w' : 'b';
      const moverTeam = moverColor === 'w' ? match.whiteTeam : match.blackTeam;
      const chessAfter = new Chess(match.fen);
      const movedPiece = chessAfter.get(move.to as ChessJsSquare);
      const charName = movedPiece ? TEAMS[moverTeam].pieces[movedPiece.type].name : 'Piece';
      let msg = `${moverColor === 'w' ? 'White' : 'Black'}: ${charName} to ${move.to}`;
      if (match.status === 'checkmate' && match.winner) {
        msg += `. ${TEAMS[match.winner === 'w' ? match.whiteTeam : match.blackTeam].name} wins!`;
      } else if (chessAfter.inCheck()) {
        msg += '. Check!';
      }
      setAnnouncement(msg);

      dispatch({
        type: 'moveApplied',
        match,
        move,
        orientation: boardOrientation(match, settings),
      });
    },
    [state.match, reloadMatch, settings],
  );

  // Bot turn execution
  useEffect(() => {
    const m = state.match;
    if (!m || m.mode !== 'bot' || m.status !== 'active' || !m.botColor) return;
    if (state.busy || state.animQueue.length > 0) return;
    const turn = turnFromFen(m.fen);
    if (turn !== m.botColor) return;

    let cancelled = false;
    const runBot = async () => {
      try {
        if (!botRef.current) {
          const worker = new Worker('/dist/bot/worker.js', { type: 'module' });
          botRef.current = new BotController(worker);
        }
        if (!botReadyRef.current) {
          // Discover engine script path from /engine/ or fallback
          await botRef.current.init('/engine/stockfish-19-lite-single.js');
          botReadyRef.current = true;
        }
        const preset = settings.botPreset;
        const result = await botRef.current.requestMove(m.fen, preset);
        if (cancelled) return;

        if (result.ok) {
          await submitMove(result.value.from, result.value.to, result.value.promotion ?? undefined);
          return;
        }
      } catch {
        // fallback below
      }

      if (cancelled) return;
      // BOT-S5 random legal move fallback
      const chess = new Chess(m.fen);
      const legal = chess.moves({ verbose: true });
      if (legal.length > 0) {
        const pick = legal[Math.floor(Math.random() * legal.length)]!;
        dispatch({ type: 'submitFailed', message: 'Bot is thinking differently…' });
        await submitMove(pick.from as Square, pick.to as Square, pick.promotion as PromotionPiece | undefined);
      }
    };

    void runBot();
    return () => {
      cancelled = true;
      botRef.current?.cancel();
    };
  }, [state.match, state.busy, state.animQueue.length, settings.botPreset, submitMove]);

  useEffect(() => {
    return () => {
      botRef.current?.dispose();
      botRef.current = null;
      botReadyRef.current = false;
    };
  }, []);

  const match = state.match;
  const turn = match ? turnFromFen(match.fen) : 'w';
  const animating = state.animQueue.length > 0;

  // Online duel identity: which color does the signed-in player own?
  const myColor: Color | null =
    match?.mode === 'online'
      ? match.whitePlayer?.id === auth?.player.id
        ? 'w'
        : match.blackPlayer?.id === auth?.player.id
          ? 'b'
          : null
      : null;
  const iCanMove = match?.mode !== 'online' || (myColor !== null && turn === myColor);

  const handleSquare = (sq: Square) => {
    if (!match || match.status !== 'active' || state.busy || animating) return;
    if (match.mode === 'bot' && match.botColor === turn) return;
    if (!iCanMove) return;

    const chess = new Chess(match.fen);
    const piece = chess.get(sq as ChessJsSquare);

    if (state.selected === sq) {
      dispatch({ type: 'select', square: null });
      return;
    }

    if (state.selected && state.legalTargets.includes(sq)) {
      if (needsPromotion(match.fen, state.selected, sq)) {
        dispatch({ type: 'promotionNeeded', from: state.selected, to: sq });
      } else {
        void submitMove(state.selected, sq);
      }
      return;
    }

    if (piece && piece.color === turn) {
      dispatch({ type: 'select', square: sq });
      return;
    }

    dispatch({ type: 'select', square: null });
  };

  const handleDrop = (from: Square, to: Square) => {
    if (!match || match.status !== 'active' || state.busy || animating) return;
    if (match.mode === 'bot' && match.botColor === turn) return;
    if (!iCanMove) return;

    const chess = new Chess(match.fen);
    const legal = chess.moves({ square: from as ChessJsSquare, verbose: true });
    if (!legal.some((m) => m.to === to)) return;

    if (needsPromotion(match.fen, from, to)) {
      dispatch({ type: 'promotionNeeded', from, to });
    } else {
      void submitMove(from, to);
    }
  };

  const handleResign = async () => {
    if (!match || match.status !== 'active') return;
    if (match.mode === 'online' && !myColor) return;
    const res = await api.resignMatch(match.id, match.mode === 'online' ? (myColor as Color) : turn);
    if (res.ok) {
      dispatch({ type: 'loaded', match: res.value });
    }
  };

  const handleRematch = async () => {
    if (!match || match.mode === 'online') return;
    const res = await api.createMatch(
      match.mode === 'bot'
        ? {
            whiteTeam: match.blackTeam,
            blackTeam: match.whiteTeam,
            mode: 'bot',
            botColor: match.botColor === 'w' ? 'b' : 'w',
            botLevel: match.botLevel ?? BOT_PRESETS[settings.botPreset].skillLevel,
          }
        : {
            whiteTeam: match.blackTeam,
            blackTeam: match.whiteTeam,
            mode: 'local',
          },
    );
    if (res.ok) {
      onNavigate(`#/play/${res.value.id}`);
    }
  };

  const animSets = useMemo(() => builtinAnimSets(), []);
  const checkSquare = useMemo(() => {
    if (!match || match.status !== 'active') return null;
    const chess = new Chess(match.fen);
    return chess.inCheck() ? findKingSquare(match.fen, turn) : null;
  }, [match, turn]);

  if (!match) {
    return (
      <main className={styles.page}>
        <p className={styles.loading}>{state.error ?? 'Loading match…'}</p>
      </main>
    );
  }

  const topColor: Color = state.orientation === 'w' ? 'b' : 'w';
  const bottomColor: Color = state.orientation;
  const topTeam = topColor === 'w' ? match.whiteTeam : match.blackTeam;
  const bottomTeam = bottomColor === 'w' ? match.whiteTeam : match.blackTeam;
  const lastMove = match.moves.length > 0 ? match.moves[match.moves.length - 1]! : null;
  const showResultCard = match.status !== 'active' && !animating;

  return (
    <main
      className={styles.page}
      data-franchise={match.whiteTeam}
      style={
        {
          '--team-white': TEAMS[match.whiteTeam].themeColor,
          '--team-black': TEAMS[match.blackTeam].themeColor,
        } as React.CSSProperties
      }
    >
      <div className={styles.topControls}>
        <button type="button" className={styles.ctrlBtn} onClick={() => onNavigate('#/')}>
          Home
        </button>
        <button
          type="button"
          className={styles.ctrlBtn}
          onClick={() => void updateSettings({ mirrorOpponentHud: !settings.mirrorOpponentHud })}
        >
          Mirror: {settings.mirrorOpponentHud ? 'On' : 'Off'}
        </button>
        <button type="button" className={styles.ctrlBtn} onClick={() => dispatch({ type: 'flip' })}>
          Flip
        </button>
        {match.status === 'active' && (match.mode !== 'online' || myColor !== null) && (
          <button type="button" className={styles.ctrlBtn} onClick={() => void handleResign()}>
            Resign
          </button>
        )}
      </div>

      <PlayerHud
        color={topColor}
        team={topTeam}
        opponentTeam={bottomTeam}
        captured={capturedPieces(match.moves, topColor)}
        isTurn={match.status === 'active' && turn === topColor}
        mirrored={match.mode === 'local' && settings.mirrorOpponentHud}
        playerName={
          match.mode === 'online'
            ? (topColor === 'w' ? match.whitePlayer?.name : match.blackPlayer?.name) ?? null
            : null
        }
        manifest={manifest}
      />

      <div className={styles.boardSlot}>
        <Board
          fen={match.fen}
          orientation={state.orientation}
          whiteTeam={match.whiteTeam}
          blackTeam={match.blackTeam}
          selected={state.selected}
          legalTargets={state.legalTargets}
          lastMove={lastMove ? { from: lastMove.from, to: lastMove.to } : null}
          checkSquare={checkSquare}
          animEvent={currentAnim}
          isDraw={match.status === 'draw' || match.status === 'stalemate'}
          isReducedMotion={isReducedMotion}
          manifest={manifest}
          animSets={animSets}
          onSquare={handleSquare}
          onDrop={handleDrop}
        />

        {showResultCard && (
          <ResultCard
            match={match}
            {...(match.mode === 'online' ? {} : { onRematch: () => void handleRematch() })}
            onHome={() => onNavigate('#/')}
          />
        )}
      </div>

      {match.mode === 'online' && match.status === 'active' && (
        <p className={styles.turnNote} role="status">
          {!iCanMove
            ? `Waiting for ${(turn === 'w' ? match.whitePlayer?.name : match.blackPlayer?.name) ?? 'opponent'}…`
            : liveStatus === 'online'
              ? 'Live — your move'
              : 'Reconnecting… your move'}
        </p>
      )}

      <PlayerHud
        color={bottomColor}
        team={bottomTeam}
        opponentTeam={topTeam}
        captured={capturedPieces(match.moves, bottomColor)}
        isTurn={match.status === 'active' && turn === bottomColor}
        mirrored={false}
        playerName={
          match.mode === 'online'
            ? (bottomColor === 'w' ? match.whitePlayer?.name : match.blackPlayer?.name) ?? null
            : null
        }
        manifest={manifest}
      />

      {state.pendingPromotion && (
        <PromotionSheet
          team={turn === 'w' ? match.whiteTeam : match.blackTeam}
          color={turn}
          manifest={manifest}
          onPick={(p) => {
            const pending = state.pendingPromotion!;
            void submitMove(pending.from, pending.to, p);
          }}
          onCancel={() => dispatch({ type: 'cancelPromotion' })}
        />
      )}

      {state.error && (
        <div className={styles.toast} role="status">
          {state.error}
        </div>
      )}

      <div className={styles.srOnly} aria-live="polite">
        {announcement}
      </div>
    </main>
  );
}
