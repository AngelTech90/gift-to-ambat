import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'bun:test';
import {
  boardOrientation,
  capturedPieces,
  deriveAnimEvents,
  legalTargets,
  needsPromotion,
} from '../src/client/chessLogic.ts';
import { gameReducer, initialGameUiState } from '../src/client/gameReducer.ts';
import { TEAMS } from '../src/client/teams.ts';
import { MIGRATION_V1_SQL } from '../src/server/db.ts';
import {
  DEFAULT_SETTINGS,
  PIECE_TYPES,
  START_FEN,
  type MatchDTO,
  type MatchId,
  type MoveDTO,
} from '../src/shared/types.ts';

function makeMatch(overrides: Partial<MatchDTO> = {}): MatchDTO {
  return {
    id: '11111111-1111-4111-8111-111111111111' as MatchId,
    whiteTeam: 'mario',
    blackTeam: 'zelda',
    mode: 'local',
    botColor: null,
    botLevel: null,
    status: 'active',
    winner: null,
    fen: START_FEN,
    ply: 0,
    moves: [],
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  };
}

describe('UI Spec Verification', () => {
  test('1. legalTargets(START_FEN, e2) equals e3, e4', () => {
    expect(legalTargets(START_FEN, 'e2').sort()).toEqual(['e3', 'e4']);
  });

  test('2. legalTargets(START_FEN, e1) equals []', () => {
    expect(legalTargets(START_FEN, 'e1')).toEqual([]);
  });

  test('3. needsPromotion detects promotion on last rank only', () => {
    expect(needsPromotion('8/P7/8/8/8/8/8/k6K w - - 0 1', 'a7', 'a8')).toBe(true);
    expect(needsPromotion(START_FEN, 'e2', 'e4')).toBe(false);
  });

  test('4. deriveAnimEvents for e4 from start', () => {
    const fenAfter = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    const move: MoveDTO = {
      ply: 1,
      from: 'e2',
      to: 'e4',
      promotion: null,
      san: 'e4',
      captured: null,
      fenAfter,
    };
    const next = makeMatch({ fen: fenAfter, ply: 1, moves: [move] });
    expect(deriveAnimEvents(makeMatch(), next, move)).toEqual([
      { kind: 'move', from: 'e2', to: 'e4', piece: 'p', color: 'w' },
    ]);
  });

  test('5. deriveAnimEvents for Qh4# fool\'s mate', () => {
    const fenAfter = 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3';
    const move: MoveDTO = {
      ply: 4,
      from: 'd8',
      to: 'h4',
      promotion: null,
      san: 'Qh4#',
      captured: null,
      fenAfter,
    };
    const next = makeMatch({
      fen: fenAfter,
      ply: 4,
      status: 'checkmate',
      winner: 'b',
      moves: [move],
    });
    const events = deriveAnimEvents(makeMatch(), next, move);
    expect(events[0]?.kind).toBe('move');
    expect(events[1]).toEqual({ kind: 'mate', winner: 'b', kingSquare: 'e1' });
  });

  test('6. deriveAnimEvents for a capture', () => {
    const fenAfter = 'rnbqkbnr/ppp1pppp/8/3P4/8/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2';
    const move: MoveDTO = {
      ply: 3,
      from: 'e4',
      to: 'd5',
      promotion: null,
      san: 'exd5',
      captured: 'p',
      fenAfter,
    };
    const next = makeMatch({ fen: fenAfter, ply: 3, moves: [move] });
    const events = deriveAnimEvents(makeMatch(), next, move);
    expect(events[0]?.kind).toBe('capture');
    if (events[0]?.kind === 'capture') {
      expect(events[0].captured).toBe('p');
    }
  });

  test('7. capturedPieces returns sorted q, p, p', () => {
    const moves: MoveDTO[] = [
      { ply: 1, from: 'e2', to: 'e4', promotion: null, san: 'e4', captured: 'p', fenAfter: START_FEN },
      { ply: 2, from: 'e7', to: 'e5', promotion: null, san: 'e5', captured: null, fenAfter: START_FEN },
      { ply: 3, from: 'd1', to: 'd8', promotion: null, san: 'Qxd8', captured: 'q', fenAfter: START_FEN },
      { ply: 4, from: 'a7', to: 'a6', promotion: null, san: 'a6', captured: null, fenAfter: START_FEN },
      { ply: 5, from: 'd8', to: 'd7', promotion: null, san: 'Qxd7', captured: 'p', fenAfter: START_FEN },
    ];
    expect(capturedPieces(moves, 'w')).toEqual(['q', 'p', 'p']);
  });

  test('8. boardOrientation in bot mode with botColor=w returns b', () => {
    const match = makeMatch({ mode: 'bot', botColor: 'w', botLevel: 10 });
    expect(boardOrientation(match, DEFAULT_SETTINGS)).toBe('b');
  });

  test('9. Reducer moveApplied and submitFailed transitions', () => {
    const loaded = gameReducer(initialGameUiState, { type: 'loaded', match: makeMatch() });
    const selected = gameReducer(loaded, { type: 'select', square: 'e2' });
    expect(selected.selected).toBe('e2');
    expect(selected.legalTargets.length).toBe(2);

    const fenAfter = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    const move: MoveDTO = {
      ply: 1,
      from: 'e2',
      to: 'e4',
      promotion: null,
      san: 'e4',
      captured: null,
      fenAfter,
    };
    const applied = gameReducer(
      { ...selected, busy: true },
      { type: 'moveApplied', match: makeMatch({ fen: fenAfter, ply: 1, moves: [move] }), move },
    );
    expect(applied.selected).toBeNull();
    expect(applied.legalTargets).toEqual([]);
    expect(applied.busy).toBe(false);

    const failed = gameReducer({ ...selected, busy: true }, { type: 'submitFailed', message: 'Network error' });
    expect(failed.error).toBe('Network error');
    expect(failed.busy).toBe(false);
  });

  test('10. TEAMS has 7 keys matching CORE DDL CHECK list, each with 6 non-empty piece names', () => {
    const ddlMatch = MIGRATION_V1_SQL.match(/white_team\s+TEXT\s+NOT\s+NULL\s+CHECK\s*\(white_team\s+IN\s*\(([^)]+)\)\)/);
    expect(ddlMatch).not.toBeNull();
    const ddlKeys = ddlMatch![1]!
      .split(',')
      .map((s) => s.trim().replaceAll("'", ''))
      .sort();

    const teamKeys = Object.keys(TEAMS).sort();
    expect(teamKeys).toEqual(ddlKeys);
    expect(teamKeys.length).toBe(7);

    for (const k of teamKeys) {
      const def = TEAMS[k as keyof typeof TEAMS];
      for (const p of PIECE_TYPES) {
        expect(def.pieces[p].name.trim().length).toBeGreaterThan(0);
      }
    }
  });
});

describe('T14: per-franchise board themes', () => {
  test('wires data-franchise from white team and covers every team', () => {
    const screen = readFileSync(
      new URL('../src/client/screens/GameScreen.tsx', import.meta.url),
      'utf8',
    );
    expect(screen).toContain('data-franchise={match.whiteTeam}');

    const themes = readFileSync(
      new URL('../src/client/styles/board-themes.css', import.meta.url),
      'utf8',
    );
    for (const id of Object.keys(TEAMS)) {
      expect(themes).toContain(`[data-franchise='${id}']`);
    }
    expect(themes).toContain('--board-light');
    expect(themes).toContain('--board-dark');
    expect(themes).toContain('--board-frame');
    expect(themes).toContain('--board-backdrop');

    const board = readFileSync(
      new URL('../src/client/components/Board.module.css', import.meta.url),
      'utf8',
    );
    expect(board).toContain('var(--board-frame');
  });
});
