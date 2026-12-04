import { Chess, type Square as ChessJsSquare } from 'chess.js';
import type { Color, MatchDTO, MoveDTO, PieceType, SettingsDTO, Square } from '../shared/types.ts';

export type AnimEvent =
  | { kind: 'move'; from: Square; to: Square; piece: PieceType; color: Color }
  | { kind: 'capture'; from: Square; to: Square; captured: PieceType; capturedColor: Color }
  | { kind: 'check'; kingSquare: Square }
  | { kind: 'mate'; winner: Color; kingSquare: Square }
  | { kind: 'draw' };

export function legalTargets(fen: string, from: Square): Square[] {
  const chess = new Chess(fen);
  const moves = chess.moves({ square: from as ChessJsSquare, verbose: true });
  return moves.map((m) => m.to as Square);
}

export function needsPromotion(fen: string, from: Square, to: Square): boolean {
  const chess = new Chess(fen);
  const piece = chess.get(from as ChessJsSquare);
  if (!piece || piece.type !== 'p') return false;
  const targetRank = to[1];
  if (!((piece.color === 'w' && targetRank === '8') || (piece.color === 'b' && targetRank === '1'))) {
    return false;
  }
  const legal = chess.moves({ square: from as ChessJsSquare, verbose: true });
  return legal.some((m) => m.to === to && m.promotion !== undefined);
}

export function findKingSquare(fen: string, color: Color): Square {
  const chess = new Chess(fen);
  const board = chess.board();
  for (let r = 0; r < 8; r++) {
    const row = board[r];
    if (!row) continue;
    for (let c = 0; c < 8; c++) {
      const sq = row[c];
      if (sq && sq.type === 'k' && sq.color === color) {
        return sq.square as Square;
      }
    }
  }
  return 'e1';
}

export function deriveAnimEvents(_prev: MatchDTO | null, next: MatchDTO, move: MoveDTO): AnimEvent[] {
  const events: AnimEvent[] = [];
  const chessAfter = new Chess(next.fen);
  const moverColor: Color = move.ply % 2 === 1 ? 'w' : 'b';
  const opponentColor: Color = moverColor === 'w' ? 'b' : 'w';

  if (move.captured) {
    events.push({
      kind: 'capture',
      from: move.from,
      to: move.to,
      captured: move.captured,
      capturedColor: opponentColor,
    });
  } else {
    const movedPiece = chessAfter.get(move.to as ChessJsSquare);
    events.push({
      kind: 'move',
      from: move.from,
      to: move.to,
      piece: (movedPiece?.type ?? 'p') as PieceType,
      color: moverColor,
    });
  }

  if (next.status === 'checkmate' && next.winner) {
    const loserColor: Color = next.winner === 'w' ? 'b' : 'w';
    events.push({
      kind: 'mate',
      winner: next.winner,
      kingSquare: findKingSquare(next.fen, loserColor),
    });
  } else if (next.status === 'stalemate' || next.status === 'draw') {
    events.push({ kind: 'draw' });
  } else if (chessAfter.inCheck()) {
    events.push({
      kind: 'check',
      kingSquare: findKingSquare(next.fen, opponentColor),
    });
  }

  return events;
}

const PIECE_ORDER: Record<PieceType, number> = {
  q: 0,
  r: 1,
  b: 2,
  n: 3,
  p: 4,
  k: 5,
};

export function capturedPieces(moves: MoveDTO[], by: Color): PieceType[] {
  const list: PieceType[] = [];
  for (const m of moves) {
    const mover: Color = m.ply % 2 === 1 ? 'w' : 'b';
    if (mover === by && m.captured) {
      list.push(m.captured);
    }
  }
  return list.sort((a, b) => PIECE_ORDER[a] - PIECE_ORDER[b]);
}

export function boardOrientation(match: MatchDTO, settings: SettingsDTO, myPlayerId?: string): Color {
  if (match.mode === 'bot' && match.botColor) {
    return match.botColor === 'w' ? 'b' : 'w';
  }
  if (match.mode === 'online') {
    // Online duels: play from your own color when you are a participant.
    if (myPlayerId && myPlayerId === match.blackPlayer?.id) return 'b';
    if (myPlayerId && myPlayerId === match.whitePlayer?.id) return 'w';
    return 'w';
  }
  if (match.mode === 'local' && settings.autoFlip) {
    const turn = match.fen.split(' ')[1];
    return turn === 'b' ? 'b' : 'w';
  }
  return 'w';
}

export interface BoardCell {
  square: Square;
  piece: { type: PieceType; color: Color } | null;
}

export function getBoardCells(fen: string, orientation: Color): BoardCell[] {
  const chess = new Chess(fen);
  const files = orientation === 'w' ? ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] : ['h', 'g', 'f', 'e', 'd', 'c', 'b', 'a'];
  const ranks = orientation === 'w' ? [8, 7, 6, 5, 4, 3, 2, 1] : [1, 2, 3, 4, 5, 6, 7, 8];
  const cells: BoardCell[] = [];
  for (const rank of ranks) {
    for (const file of files) {
      const square = `${file}${rank}` as Square;
      const p = chess.get(square as ChessJsSquare);
      cells.push({
        square,
        piece: p ? { type: p.type as PieceType, color: p.color as Color } : null,
      });
    }
  }
  return cells;
}

export function turnFromFen(fen: string): Color {
  return fen.split(' ')[1] === 'b' ? 'b' : 'w';
}
