import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { ApiError } from '../../shared/types.ts';
import { api } from '../api.ts';
import { readStoredAuth, writeStoredAuth, type StoredAuth } from '../authStorage.ts';

/**
 * Identity gate state: who is logged in on this device, with login/register/
 * logout. The session token lives in localStorage and is attached to every
 * API call by api.ts.
 */

export type AuthResult =
  | { ok: true; player: { id: string; name: string } }
  | { ok: false; error: ApiError };

export interface IdentityValue {
  auth: StoredAuth | null;
  login: (name: string, password: string, totpCode?: string) => Promise<AuthResult>;
  register: (name: string, password: string) => Promise<AuthResult>;
  logout: () => Promise<void>;
  refreshMe: () => Promise<void>;
}

const IdentityContext = createContext<IdentityValue>({
  auth: null,
  login: async () => ({ ok: false, error: { code: 'internal', error: 'not ready' } }),
  register: async () => ({ ok: false, error: { code: 'internal', error: 'not ready' } }),
  logout: async () => {},
  refreshMe: async () => {},
});

export function IdentityProvider({ children }: { children: React.ReactNode }) {
  const [auth, setAuth] = useState<StoredAuth | null>(() => readStoredAuth());

  useEffect(() => {
    writeStoredAuth(auth);
  }, [auth]);

  const login = useCallback(async (name: string, password: string, totpCode?: string): Promise<AuthResult> => {
    const res = await api.login(name, password, totpCode);
    if (!res.ok) return { ok: false, error: res.error };
    const next: StoredAuth = { token: res.value.token, player: res.value.player };
    // Write synchronously BEFORE state updates: children fetch in mount effects,
    // which run before this provider's effect, so storage must be ready first.
    writeStoredAuth(next);
    setAuth(next);
    return { ok: true, player: res.value.player };
  }, []);

  const register = useCallback(async (name: string, password: string): Promise<AuthResult> => {
    const res = await api.register(name, password);
    if (!res.ok) return { ok: false, error: res.error };
    const next: StoredAuth = { token: res.value.token, player: res.value.player };
    writeStoredAuth(next);
    setAuth(next);
    return { ok: true, player: res.value.player };
  }, []);

  const logout = useCallback(async () => {
    await api.logout();
    writeStoredAuth(null);
    setAuth(null);
  }, []);

  // If the stored session was revoked server-side, drop the local state.
  const refreshMe = useCallback(async () => {
    const res = await api.me();
    if (res.ok) {
      setAuth((prev) => (prev ? { ...prev, player: res.value.player } : prev));
    } else if (res.error.code === 'unauthorized') {
      setAuth(null);
    }
  }, []);

  return (
    <IdentityContext.Provider value={{ auth, login, register, logout, refreshMe }}>
      {children}
    </IdentityContext.Provider>
  );
}

export function useIdentity(): IdentityValue {
  return useContext(IdentityContext);
}
