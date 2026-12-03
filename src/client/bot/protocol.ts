import type { BotPreset, PromotionPiece, Result, Square } from '../../shared/types.ts';

export type BotRequest =
  | { type: 'init'; enginePath: string }
  | { type: 'go'; requestId: number; fen: string; skillLevel: number; movetimeMs: number }
  | { type: 'stop'; requestId: number };

export type BotResponse =
  | { type: 'ready' }
  | { type: 'bestmove'; requestId: number; uci: string }
  | { type: 'nomove'; requestId: number }
  | { type: 'error'; requestId: number | null; message: string };

export const BOT_PRESETS = {
  easy: { skillLevel: 2, movetimeMs: 300 },
  medium: { skillLevel: 10, movetimeMs: 600 },
  hard: { skillLevel: 18, movetimeMs: 1000 },
} as const satisfies Record<BotPreset, { skillLevel: number; movetimeMs: number }>;

export interface UciMove {
  from: Square;
  to: Square;
  promotion: PromotionPiece | null;
}

const UCI_RE = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/;

export function parseUciMove(uci: string): Result<UciMove, string> {
  const m = UCI_RE.exec(uci.trim());
  if (!m) {
    return { ok: false, error: `Invalid UCI move: ${uci}` };
  }
  return {
    ok: true,
    value: {
      from: m[1] as Square,
      to: m[2] as Square,
      promotion: (m[3] as PromotionPiece | undefined) ?? null,
    },
  };
}

export function parseBestmoveLine(line: string): Result<{ uci: string } | 'none', string> {
  const trimmed = line.trim();
  if (!trimmed.startsWith('bestmove ')) {
    return { ok: false, error: 'Not a bestmove line' };
  }
  const parts = trimmed.split(/\s+/);
  const token = parts[1];
  if (!token) {
    return { ok: false, error: 'Missing move token' };
  }
  if (token === '(none)' || token === 'none') {
    return { ok: true, value: 'none' };
  }
  return { ok: true, value: { uci: token } };
}
