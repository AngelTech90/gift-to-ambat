import type { Database } from 'bun:sqlite';
import type {
  Color,
  MatchDTO,
  MatchMode,
  MatchStatus,
  MatchSummaryDTO,
  MoveDTO,
  PromotionPiece,
  Square,
  TeamId,
} from '../shared/types.ts';

/** Row shape for joined matches queries (players bound for online duels). */
export interface MatchRow {
  id: string;
  white_team: TeamId;
  black_team: TeamId;
  mode: MatchMode;
  bot_color: Color | null;
  bot_level: number | null;
  white_player: string | null;
  black_player: string | null;
  white_player_name?: string | null;
  black_player_name?: string | null;
  status: MatchStatus;
  winner: Color | null;
  fen: string;
  ply: number;
  created_at: number;
  updated_at: number;
}

export interface MoveRow {
  ply: number;
  from_sq: Square;
  to_sq: Square;
  promotion: PromotionPiece | null;
  san: string;
  captured: Exclude<'k' | 'q' | 'r' | 'b' | 'n' | 'p', 'k'> | null;
  fen_after: string;
}

const BASE_COLUMNS = `m.id, m.white_team, m.black_team, m.mode, m.bot_color, m.bot_level,
  m.white_player, m.black_player, pw.name AS white_player_name, pb.name AS black_player_name,
  m.status, m.winner, m.fen, m.ply, m.created_at, m.updated_at`;

const BASE_JOIN = `FROM matches m
  LEFT JOIN players pw ON pw.id = m.white_player
  LEFT JOIN players pb ON pb.id = m.black_player`;

export function summaryFromRow(row: MatchRow): MatchSummaryDTO {
  return {
    id: row.id as MatchDTO['id'],
    whiteTeam: row.white_team,
    blackTeam: row.black_team,
    mode: row.mode,
    botColor: row.bot_color,
    botLevel: row.bot_level,
    whitePlayer: row.white_player
      ? { id: row.white_player, name: row.white_player_name ?? '' }
      : null,
    blackPlayer: row.black_player
      ? { id: row.black_player, name: row.black_player_name ?? '' }
      : null,
    status: row.status,
    winner: row.winner,
    fen: row.fen,
    ply: row.ply,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function loadMatch(db: Database, id: string): MatchDTO | null {
  const row = db
    .query<MatchRow, [string]>(
      `SELECT ${BASE_COLUMNS} ${BASE_JOIN} WHERE m.id = ?`,
    )
    .get(id);
  if (!row) return null;

  const moveRows = db
    .query<MoveRow, [string]>(
      `SELECT ply, from_sq, to_sq, promotion, san, captured, fen_after
       FROM moves WHERE match_id = ? ORDER BY ply ASC`,
    )
    .all(id);

  const moves: MoveDTO[] = moveRows.map((m) => ({
    ply: m.ply,
    from: m.from_sq,
    to: m.to_sq,
    promotion: m.promotion,
    san: m.san,
    captured: m.captured,
    fenAfter: m.fen_after,
  }));

  return {
    ...summaryFromRow(row),
    moves,
  };
}

export interface MatchListFilter {
  /** 'active' | 'finished' | 'all' (default all — keeps the public API stable). */
  status?: 'active' | 'finished' | 'all';
  mode?: MatchMode;
  /** Only matches where this player is white or black (online duels). */
  minePlayerId?: string;
  limit?: number;
}

export function listMatches(db: Database, filter: MatchListFilter = {}): MatchSummaryDTO[] {
  const clauses: string[] = [];
  const params: Array<string | number> = [];

  if (filter.status === 'active') clauses.push(`m.status = 'active'`);
  if (filter.status === 'finished') clauses.push(`m.status != 'active'`);
  if (filter.mode) {
    clauses.push('m.mode = ?');
    params.push(filter.mode);
  }
  if (filter.minePlayerId) {
    clauses.push('(m.white_player = ? OR m.black_player = ?)');
    params.push(filter.minePlayerId, filter.minePlayerId);
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const limit = filter.limit ?? 20;
  params.push(limit);

  const rows = db
    .query<MatchRow, Array<string | number>>(
      `SELECT ${BASE_COLUMNS} ${BASE_JOIN} ${where} ORDER BY m.updated_at DESC LIMIT ?`,
    )
    .all(...params);

  return rows.map(summaryFromRow);
}
