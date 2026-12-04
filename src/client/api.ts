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
import type {
  AuthResponseDTO,
  ChallengeDTO,
  ChatMessageDTO,
  FriendDTO,
  InboxDTO,
} from '../shared/live.ts';
import { readStoredAuth } from './authStorage.ts';

async function requestJson<T>(url: string, init?: RequestInit): Promise<Result<T, ApiError>> {
  const auth = readStoredAuth();
  try {
    const res = await fetch(url, {
      ...init,
      headers: {
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
        ...(auth ? { Authorization: `Bearer ${auth.token}` } : {}),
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

  listMatches(
    limit = 20,
    filter: { status?: 'active' | 'finished'; mode?: MatchMode; mine?: boolean } = {},
  ): Promise<Result<{ matches: MatchSummaryDTO[] }, ApiError>> {
    const params = new URLSearchParams({ limit: String(limit) });
    if (filter.status) params.set('status', filter.status);
    if (filter.mode) params.set('mode', filter.mode);
    if (filter.mine) params.set('mine', '1');
    return requestJson(`/api/v1/matches?${params.toString()}`);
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

  // ---------- identity ----------

  register(name: string, password: string): Promise<Result<AuthResponseDTO, ApiError>> {
    return requestJson('/api/v1/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, password }),
    });
  },

  login(name: string, password: string, totpCode?: string): Promise<Result<AuthResponseDTO, ApiError>> {
    return requestJson('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ name, password, ...(totpCode ? { totpCode } : {}) }),
    });
  },

  logout(): Promise<Result<{ ok: boolean }, ApiError>> {
    return requestJson('/api/v1/auth/logout', { method: 'POST' });
  },

  me(): Promise<Result<{ player: { id: string; name: string }; totpEnabled: boolean }, ApiError>> {
    return requestJson('/api/v1/auth/me');
  },

  twofaSetup(): Promise<Result<{ secret: string; otpauthUrl: string }, ApiError>> {
    return requestJson('/api/v1/auth/2fa/setup', { method: 'POST' });
  },

  twofaEnable(code: string): Promise<Result<{ totpEnabled: boolean }, ApiError>> {
    return requestJson('/api/v1/auth/2fa/enable', {
      method: 'POST',
      body: JSON.stringify({ code }),
    });
  },

  twofaDisable(code: string): Promise<Result<{ totpEnabled: boolean }, ApiError>> {
    return requestJson('/api/v1/auth/2fa/disable', {
      method: 'POST',
      body: JSON.stringify({ code }),
    });
  },

  // ---------- friends + chat ----------

  listFriends(): Promise<Result<{ friends: FriendDTO[] }, ApiError>> {
    return requestJson('/api/v1/friends');
  },

  listFriendRequests(): Promise<Result<
    { incoming: Array<{ id: string; from: { id: string; name: string }; createdAt: number }>; outgoing: Array<{ id: string; to: { id: string; name: string }; createdAt: number }> },
    ApiError
  >> {
    return requestJson('/api/v1/friends/requests');
  },

  sendFriendRequest(name: string): Promise<Result<{ requestId: string; name: string; already?: boolean }, ApiError>> {
    return requestJson('/api/v1/friends/requests', {
      method: 'POST',
      body: JSON.stringify({ name }),
    });
  },

  acceptFriendRequest(requestId: string): Promise<Result<{ friend: { id: string; name: string } }, ApiError>> {
    return requestJson(`/api/v1/friends/requests/${encodeURIComponent(requestId)}/accept`, { method: 'POST' });
  },

  declineFriendRequest(requestId: string): Promise<Result<{ ok: boolean }, ApiError>> {
    return requestJson(`/api/v1/friends/requests/${encodeURIComponent(requestId)}/decline`, { method: 'POST' });
  },

  unfriend(friendId: string): Promise<Result<{ ok: boolean }, ApiError>> {
    return requestJson(`/api/v1/friends/${encodeURIComponent(friendId)}`, { method: 'DELETE' });
  },

  listFriendMessages(friendId: string, after = 0): Promise<Result<{ messages: ChatMessageDTO[] }, ApiError>> {
    return requestJson(`/api/v1/friends/${encodeURIComponent(friendId)}/messages?after=${after}`);
  },

  sendFriendMessage(friendId: string, body: string): Promise<Result<{ message: ChatMessageDTO }, ApiError>> {
    return requestJson(`/api/v1/friends/${encodeURIComponent(friendId)}/messages`, {
      method: 'POST',
      body: JSON.stringify({ body }),
    });
  },

  markFriendRead(friendId: string): Promise<Result<{ ok: boolean }, ApiError>> {
    return requestJson(`/api/v1/friends/${encodeURIComponent(friendId)}/read`, { method: 'POST' });
  },

  // ---------- inbox ----------

  getInbox(): Promise<Result<InboxDTO, ApiError>> {
    return requestJson('/api/v1/inbox');
  },

  markInboxRead(input: { ids?: string[]; all?: boolean }): Promise<Result<{ unreadCount: number }, ApiError>> {
    return requestJson('/api/v1/inbox/read', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  // ---------- duels ----------

  createChallenge(toId: string): Promise<Result<{ challenge: ChallengeDTO }, ApiError>> {
    return requestJson('/api/v1/challenges', {
      method: 'POST',
      body: JSON.stringify({ toId }),
    });
  },

  getChallenge(challengeId: string): Promise<Result<{ challenge: ChallengeDTO }, ApiError>> {
    return requestJson(`/api/v1/challenges/${encodeURIComponent(challengeId)}`);
  },

  declineChallenge(challengeId: string): Promise<Result<{ challenge: ChallengeDTO }, ApiError>> {
    return requestJson(`/api/v1/challenges/${encodeURIComponent(challengeId)}/decline`, { method: 'POST' });
  },

  startChallenge(
    challengeId: string,
    input: { whiteTeam: TeamId; blackTeam: TeamId; myColor: Color },
  ): Promise<Result<{ match: MatchDTO; challenge: ChallengeDTO }, ApiError>> {
    return requestJson(`/api/v1/challenges/${encodeURIComponent(challengeId)}/start`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  // ---------- settings + music (unchanged) ----------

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
