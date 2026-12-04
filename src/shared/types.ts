export type Brand<T, B extends string> = T & { readonly __brand: B };
export type MatchId = Brand<string, 'MatchId'>;
export type TrackId = Brand<string, 'TrackId'>;

export type TeamId = 'mario' | 'zelda' | 'kirby' | 'sonic' | 'pacman' | 'minecraft' | 'donkeykong';
export type Franchise = 'mario' | 'zelda' | 'kirby' | 'sonic' | 'pacman' | 'minecraft' | 'donkeykong' | 'other';
export type Color = 'w' | 'b';
export type PieceType = 'k' | 'q' | 'r' | 'b' | 'n' | 'p';
export type PromotionPiece = 'q' | 'r' | 'b' | 'n';
export type Square = `${'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g' | 'h'}${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8}`;
export type MatchStatus = 'active' | 'checkmate' | 'stalemate' | 'draw' | 'resigned';
export type MatchMode = 'local' | 'bot' | 'online';

/** Public identity of a registered player (never exposes secrets). */
export interface PlayerPublicDTO {
  id: string;
  name: string;
}

export type BotPreset = 'easy' | 'medium' | 'hard';

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export const TEAM_IDS: readonly TeamId[] = [
  'mario',
  'zelda',
  'kirby',
  'sonic',
  'pacman',
  'minecraft',
  'donkeykong',
] as const;

export const FRANCHISES: readonly Franchise[] = [
  'mario',
  'zelda',
  'kirby',
  'sonic',
  'pacman',
  'minecraft',
  'donkeykong',
  'other',
] as const;

export const PIECE_TYPES: readonly PieceType[] = ['k', 'q', 'r', 'b', 'n', 'p'] as const;

export interface MoveDTO {
  ply: number;
  from: Square;
  to: Square;
  promotion: PromotionPiece | null;
  san: string;
  captured: Exclude<PieceType, 'k'> | null;
  fenAfter: string;
}

export interface MatchDTO {
  id: MatchId;
  whiteTeam: TeamId;
  blackTeam: TeamId;
  mode: MatchMode;
  botColor: Color | null;
  botLevel: number | null;
  /** Online duels only: the registered players bound to each color. */
  whitePlayer?: PlayerPublicDTO | null;
  blackPlayer?: PlayerPublicDTO | null;
  status: MatchStatus;
  winner: Color | null;
  fen: string;
  ply: number;
  moves: MoveDTO[];
  createdAt: number;
  updatedAt: number;
}

export type MatchSummaryDTO = Omit<MatchDTO, 'moves'>;

export type ErrorCode =
  | 'bad_request'
  | 'illegal_move'
  | 'stale_ply'
  | 'match_over'
  | 'not_found'
  | 'method_not_allowed'
  | 'unauthorized'
  | 'forbidden'
  | 'conflict'
  | 'totp_required'
  | 'internal';

export interface ApiError {
  error: string;
  code: ErrorCode;
  fields?: Record<string, string>;
}

export type Result<T, E = ApiError> = { ok: true; value: T } | { ok: false; error: E };

export interface SettingsDTO {
  volume: number;
  lastWhiteTeam: TeamId;
  lastBlackTeam: TeamId;
  lastMode: MatchMode;
  botPreset: BotPreset;
  mirrorOpponentHud: boolean;
  autoFlip: boolean;
  reducedMotion: 'system' | 'on' | 'off';
}

export const DEFAULT_SETTINGS: SettingsDTO = {
  volume: 0.7,
  lastWhiteTeam: 'mario',
  lastBlackTeam: 'zelda',
  lastMode: 'local',
  botPreset: 'medium',
  mirrorOpponentHud: true,
  autoFlip: false,
  reducedMotion: 'system',
};

export interface TrackDTO {
  id: TrackId;
  franchise: Franchise;
  title: string;
  composer: string | null;
  youtubeId: string | null;
  audioFile: string | null;
  favorite: boolean;
}
