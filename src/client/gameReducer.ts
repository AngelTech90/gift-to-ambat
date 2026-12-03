import type { Color, MatchDTO, MoveDTO, Square } from '../shared/types.ts';
import { deriveAnimEvents, legalTargets, type AnimEvent } from './chessLogic.ts';

export interface GameUiState {
  match: MatchDTO | null;
  selected: Square | null;
  legalTargets: Square[];
  pendingPromotion: { from: Square; to: Square } | null;
  busy: boolean;
  animQueue: AnimEvent[];
  orientation: Color;
  error: string | null;
}

export type GameAction =
  | { type: 'loaded'; match: MatchDTO; orientation?: Color }
  | { type: 'select'; square: Square | null }
  | { type: 'promotionNeeded'; from: Square; to: Square }
  | { type: 'cancelPromotion' }
  | { type: 'submitStart' }
  | { type: 'moveApplied'; match: MatchDTO; move: MoveDTO; orientation?: Color }
  | { type: 'submitFailed'; message: string }
  | { type: 'clearError' }
  | { type: 'animDone' }
  | { type: 'flip' };

export const initialGameUiState: GameUiState = {
  match: null,
  selected: null,
  legalTargets: [],
  pendingPromotion: null,
  busy: false,
  animQueue: [],
  orientation: 'w',
  error: null,
};

export function gameReducer(state: GameUiState, action: GameAction): GameUiState {
  switch (action.type) {
    case 'loaded':
      return {
        ...state,
        match: action.match,
        selected: null,
        legalTargets: [],
        pendingPromotion: null,
        busy: false,
        orientation: action.orientation ?? state.orientation,
        error: null,
      };

    case 'select': {
      if (!state.match || action.square === null) {
        return { ...state, selected: null, legalTargets: [], pendingPromotion: null };
      }
      return {
        ...state,
        selected: action.square,
        legalTargets: legalTargets(state.match.fen, action.square),
        pendingPromotion: null,
      };
    }

    case 'promotionNeeded':
      return {
        ...state,
        pendingPromotion: { from: action.from, to: action.to },
      };

    case 'cancelPromotion':
      return {
        ...state,
        pendingPromotion: null,
        selected: null,
        legalTargets: [],
      };

    case 'submitStart':
      return {
        ...state,
        busy: true,
        pendingPromotion: null,
        error: null,
      };

    case 'moveApplied': {
      const events = deriveAnimEvents(state.match, action.match, action.move);
      return {
        ...state,
        match: action.match,
        selected: null,
        legalTargets: [],
        pendingPromotion: null,
        busy: false,
        animQueue: [...state.animQueue, ...events],
        orientation: action.orientation ?? state.orientation,
      };
    }

    case 'submitFailed':
      return {
        ...state,
        busy: false,
        pendingPromotion: null,
        selected: null,
        legalTargets: [],
        error: action.message,
      };

    case 'clearError':
      return { ...state, error: null };

    case 'animDone':
      return {
        ...state,
        animQueue: state.animQueue.slice(1),
      };

    case 'flip':
      return {
        ...state,
        orientation: state.orientation === 'w' ? 'b' : 'w',
      };
  }
}
