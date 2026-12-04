import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { LiveServerMessage } from '../../shared/live.ts';
import { readStoredAuth } from '../authStorage.ts';
import { useIdentity } from './IdentityContext.tsx';

/**
 * Live channel: one authenticated WebSocket per device, auto-reconnecting with
 * exponential backoff and a 25s keepalive ping. Components subscribe to typed
 * server events (match / chat / challenge / inbox / friends / presence).
 * The WebSocket is transport-only — every action still goes through REST and
 * the server-authoritative transactions.
 */

export type LiveStatus = 'offline' | 'connecting' | 'online' | 'reconnecting';

interface LiveContextValue {
  status: LiveStatus;
  subscribe: (handler: (message: LiveServerMessage) => void) => () => void;
}

const LiveContext = createContext<LiveContextValue>({
  status: 'offline',
  subscribe: () => () => {},
});

const PING_INTERVAL_MS = 25_000;
const MAX_BACKOFF_MS = 15_000;

export function LiveProvider({ children }: { children: React.ReactNode }) {
  const { auth } = useIdentity();
  const [status, setStatus] = useState<LiveStatus>('offline');
  const socketRef = useRef<WebSocket | null>(null);
  const retryRef = useRef(0);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const closedByUsRef = useRef(false);
  const handlersRef = useRef(new Set<(message: LiveServerMessage) => void>());
  const [nonce, setNonce] = useState(0); // reconnect trigger for auth changes

  const dispatch = useCallback((message: LiveServerMessage) => {
    for (const handler of handlersRef.current) {
      try {
        handler(message);
      } catch {
        // one bad subscriber must not kill the channel
      }
    }
  }, []);

  const clearTimers = useCallback(() => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (pingTimerRef.current) {
      clearInterval(pingTimerRef.current);
      pingTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!auth) {
      closedByUsRef.current = true;
      socketRef.current?.close(1000, 'logout');
      socketRef.current = null;
      clearTimers();
      setStatus('offline');
      return;
    }
    setNonce((n) => n + 1);
  }, [auth, clearTimers]);

  useEffect(() => {
    if (nonce === 0 || !auth) return;

    closedByUsRef.current = false;
    let disposed = false;

    const connect = () => {
      if (disposed) return;
      const stored = readStoredAuth();
      if (!stored) return;

      const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${location.host}/api/v1/ws?token=${encodeURIComponent(stored.token)}`;
      setStatus(retryRef.current > 0 ? 'reconnecting' : 'connecting');
      const socket = new WebSocket(url);
      socketRef.current = socket;

      socket.onopen = () => {
        retryRef.current = 0;
        setStatus('online');
        pingTimerRef.current = setInterval(() => {
          if (socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ type: 'ping', sentAt: Date.now() }));
          }
        }, PING_INTERVAL_MS);
      };

      socket.onmessage = (event) => {
        try {
          dispatch(JSON.parse(String(event.data)) as LiveServerMessage);
        } catch {
          // ignore malformed frames
        }
      };

      socket.onclose = () => {
        if (pingTimerRef.current) {
          clearInterval(pingTimerRef.current);
          pingTimerRef.current = null;
        }
        if (closedByUsRef.current || disposed) return;
        setStatus('offline');
        const delay = Math.min(1000 * 2 ** retryRef.current, MAX_BACKOFF_MS);
        retryRef.current += 1;
        reconnectTimerRef.current = setTimeout(connect, delay);
      };

      socket.onerror = () => socket.close();
    };

    connect();

    // Instant reconnect when the tab becomes visible again (phones lock the
    // radio and drop the socket; backoff alone can feel slow afterwards).
    const onVisible = () => {
      if (
        document.visibilityState === 'visible' &&
        socketRef.current?.readyState !== WebSocket.OPEN &&
        socketRef.current?.readyState !== WebSocket.CONNECTING
      ) {
        clearTimers();
        retryRef.current = 0;
        connect();
      }
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', onVisible);
      clearTimers();
      closedByUsRef.current = true;
      socketRef.current?.close(1000, 'navigation');
      socketRef.current = null;
      setStatus('offline');
    };
  }, [nonce, auth, dispatch, clearTimers]);

  const subscribe = useCallback((handler: (message: LiveServerMessage) => void) => {
    handlersRef.current.add(handler);
    return () => {
      handlersRef.current.delete(handler);
    };
  }, []);

  return <LiveContext.Provider value={{ status, subscribe }}>{children}</LiveContext.Provider>;
}

export function useLive(): LiveContextValue {
  return useContext(LiveContext);
}

/** Subscribe to selected live event types with a stable callback. */
export function useLiveEvent(handler: (message: LiveServerMessage) => void, deps: unknown[]): void {
  const { subscribe } = useLive();
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    return subscribe((message) => ref.current(message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subscribe, ...deps]);
}
