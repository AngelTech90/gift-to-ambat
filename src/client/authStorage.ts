import type { PlayerPublicDTO } from '../shared/types.ts';

/** Local storage of the session: token + who you are. One file, two consumers. */
export const AUTH_STORAGE_KEY = 'nc.auth.v1';

export interface StoredAuth {
  token: string;
  player: PlayerPublicDTO;
}

export function readStoredAuth(): StoredAuth | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { token?: unknown; player?: unknown };
    if (
      typeof parsed.token === 'string' &&
      parsed.token.length > 0 &&
      parsed.player &&
      typeof parsed.player === 'object' &&
      typeof (parsed.player as PlayerPublicDTO).id === 'string' &&
      typeof (parsed.player as PlayerPublicDTO).name === 'string'
    ) {
      return { token: parsed.token, player: parsed.player as PlayerPublicDTO };
    }
    return null;
  } catch {
    return null;
  }
}

export function writeStoredAuth(auth: StoredAuth | null): void {
  if (typeof localStorage === 'undefined') return;
  if (auth) {
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(auth));
  } else {
    localStorage.removeItem(AUTH_STORAGE_KEY);
  }
}
