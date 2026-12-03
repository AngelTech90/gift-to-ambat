import type {
  ApiError,
  Color,
  Franchise,
  MatchDTO,
  MatchMode,
  MatchSummaryDTO,
  MoveDTO,
  PromotionPiece,
  Result,
  SettingsDTO,
  Square,
  TeamId,
  TrackDTO,
} from '../shared/types.ts';

async function requestJson<T>(url: string, init?: RequestInit): Promise<Result<T, ApiError>> {
  try {
    const res = await fetch(url, {
      ...init,
      headers: {
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
        ...(init?.headers ?? {}),
      },
    });
    const data = await res.json();
    if (!res.ok) {
      return { ok: false, error: data as ApiError };
    }
    return { ok: true, value: data as T };
  } catch {
    return {
      ok: false,
      error: { code: 'internal', error: 'Network error' },
    };
  }
}

export const api = {
  health(): Promise<Result<{ ok: boolean; schema: number }, ApiError>> {
    return requestJson('/api/v1/health');
  },

  createMatch(input: {
    whiteTeam: TeamId;
    blackTeam: TeamId;
    mode: MatchMode;
    botColor?: Color;
    botLevel?: number;
  }): Promise<Result<MatchDTO, ApiError>> {
    return requestJson('/api/v1/matches', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  listMatches(limit = 20): Promise<Result<{ matches: MatchSummaryDTO[] }, ApiError>> {
    return requestJson(`/api/v1/matches?limit=${limit}`);
  },

  getMatch(id: string): Promise<Result<MatchDTO, ApiError>> {
    return requestJson(`/api/v1/matches/${encodeURIComponent(id)}`);
  },

  submitMove(
    matchId: string,
    input: { from: Square; to: Square; promotion?: PromotionPiece; expectedPly: number },
  ): Promise<Result<{ match: MatchDTO; move: MoveDTO }, ApiError>> {
    return requestJson(`/api/v1/matches/${encodeURIComponent(matchId)}/moves`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  resignMatch(matchId: string, color: Color): Promise<Result<MatchDTO, ApiError>> {
    return requestJson(`/api/v1/matches/${encodeURIComponent(matchId)}/resign`, {
      method: 'POST',
      body: JSON.stringify({ color }),
    });
  },

  getSettings(): Promise<Result<SettingsDTO, ApiError>> {
    return requestJson('/api/v1/settings');
  },

  updateSettings(patch: Partial<SettingsDTO>): Promise<Result<SettingsDTO, ApiError>> {
    return requestJson('/api/v1/settings', {
      method: 'PUT',
      body: JSON.stringify(patch),
    });
  },

  listTracks(franchise?: Franchise): Promise<Result<{ tracks: TrackDTO[] }, ApiError>> {
    const q = franchise ? `?franchise=${encodeURIComponent(franchise)}` : '';
    return requestJson(`/api/v1/tracks${q}`);
  },

  setFavorite(trackId: string, favorite: boolean): Promise<Result<{ id: string; favorite: boolean }, ApiError>> {
    return requestJson(`/api/v1/tracks/${encodeURIComponent(trackId)}/favorite`, {
      method: 'PUT',
      body: JSON.stringify({ favorite }),
    });
  },
};
