import React, { createContext, useCallback, useContext, useEffect, useReducer, useRef, useState } from 'react';
import type { Franchise, TrackDTO, TrackId } from '../../shared/types.ts';
import { api } from '../api.ts';
import { useSettings } from '../SettingsContext.tsx';
import { LocalAudioAdapter, YouTubeAdapter, type PlayerAdapter, type PlayerStatus } from './adapters.ts';
import { createInitialQueue, currentTrack, reduceQueue, type QueueState } from './queue.ts';

export type PlaylistFilter = 'all' | 'favorites' | Franchise;

interface PlayerContextValue {
  status: PlayerStatus;
  track: TrackDTO | null;
  position: number;
  duration: number;
  volume: number;
  queue: QueueState;
  filter: PlaylistFilter;
  sheetOpen: boolean;
  setSheetOpen: (open: boolean) => void;
  play: (trackId?: TrackId) => Promise<void>;
  pause: () => void;
  next: () => void;
  prev: () => void;
  seek: (seconds: number) => void;
  setVolume: (v: number) => void;
  toggleShuffle: () => void;
  setRepeat: (r: QueueState['repeat']) => void;
  setFilter: (f: PlaylistFilter) => void;
  toggleFavorite: (trackId: TrackId) => Promise<void>;
  ytContainerRef: React.RefObject<HTMLDivElement | null>;
}

const PlayerContext = createContext<PlayerContextValue | null>(null);

export interface PlayerProviderProps {
  children: React.ReactNode;
  adapterFactory?: (track: TrackDTO) => PlayerAdapter;
}

export function PlayerProvider({ children, adapterFactory }: PlayerProviderProps) {
  const { settings, updateSettings } = useSettings();
  const [allTracks, setAllTracks] = useState<TrackDTO[]>([]);
  const [filter, setFilterState] = useState<PlaylistFilter>('all');
  const [queue, dispatchQueue] = useReducer(reduceQueue, undefined, () => createInitialQueue([]));
  const [status, setStatus] = useState<PlayerStatus>('idle');
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(settings.volume);
  const [sheetOpen, setSheetOpen] = useState(false);

  const ytContainerRef = useRef<HTMLDivElement | null>(null);
  const adapterRef = useRef<PlayerAdapter | null>(null);
  const unsubRef = useRef<(() => void) | null>(null);
  const volTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeTrack = currentTrack(queue);

  useEffect(() => {
    setVolumeState(settings.volume);
    adapterRef.current?.setVolume(settings.volume);
  }, [settings.volume]);

  useEffect(() => {
    void api.listTracks().then((res) => {
      if (res.ok) {
        setAllTracks(res.value.tracks);
        dispatchQueue({ type: 'setTracks', tracks: res.value.tracks, keepCurrent: false });
      }
    });
  }, []);

  const applyFilter = useCallback(
    (nextFilter: PlaylistFilter, source: TrackDTO[]) => {
      const filtered =
        nextFilter === 'all'
          ? source
          : nextFilter === 'favorites'
            ? source.filter((t) => t.favorite)
            : source.filter((t) => t.franchise === nextFilter);
      dispatchQueue({ type: 'setTracks', tracks: filtered, keepCurrent: true, seed: Date.now() });
    },
    [],
  );

  const setFilter = useCallback(
    (f: PlaylistFilter) => {
      setFilterState(f);
      applyFilter(f, allTracks);
    },
    [allTracks, applyFilter],
  );

  const loadAndPlay = useCallback(
    async (target: TrackDTO | null) => {
      if (!target) {
        adapterRef.current?.destroy();
        adapterRef.current = null;
        setStatus('idle');
        return;
      }

      unsubRef.current?.();
      adapterRef.current?.destroy();

      const adapter = adapterFactory
        ? adapterFactory(target)
        : target.audioFile
          ? new LocalAudioAdapter()
          : new YouTubeAdapter(() => ytContainerRef.current);

      adapterRef.current = adapter;
      adapter.setVolume(volume);
      setStatus('loading');

      unsubRef.current = adapter.onStatus((s) => {
        setStatus(s);
        if (s === 'ended') {
          dispatchQueue({ type: 'ended' });
        }
      });

      const res = await adapter.load(target);
      if (!res.ok) {
        setStatus('error');
        dispatchQueue({ type: 'markUnavailable', trackId: target.id });
        setTimeout(() => {
          dispatchQueue({ type: 'next' });
        }, 800);
        return;
      }
      await adapter.play();
    },
    [adapterFactory, volume],
  );

  // When cursor/track changes while already playing/loading/ended, auto-advance
  const prevTrackIdRef = useRef<TrackId | null>(null);
  useEffect(() => {
    const id = activeTrack?.id ?? null;
    if (id !== prevTrackIdRef.current) {
      prevTrackIdRef.current = id;
      if (status === 'playing' || status === 'loading' || status === 'ended' || status === 'error') {
        void loadAndPlay(activeTrack);
      }
    }
  }, [activeTrack, status, loadAndPlay]);

  // Poll position every 500ms while playing
  useEffect(() => {
    if (status !== 'playing') return;
    const t = setInterval(() => {
      const tm = adapterRef.current?.getTime();
      if (tm) {
        setPosition(tm.position);
        setDuration(tm.duration);
      }
    }, 500);
    return () => clearInterval(t);
  }, [status]);

  const play = useCallback(
    async (trackId?: TrackId) => {
      if (trackId) {
        dispatchQueue({ type: 'jump', trackId });
        const target = queue.tracks.find((t) => t.id === trackId) ?? null;
        await loadAndPlay(target);
        return;
      }
      if (status === 'paused' && adapterRef.current) {
        await adapterRef.current.play();
        return;
      }
      await loadAndPlay(activeTrack);
    },
    [queue.tracks, status, activeTrack, loadAndPlay],
  );

  const pause = useCallback(() => {
    adapterRef.current?.pause();
  }, []);

  const next = useCallback(() => {
    dispatchQueue({ type: 'next' });
  }, []);

  const prev = useCallback(() => {
    dispatchQueue({ type: 'prev' });
  }, []);

  const seek = useCallback((seconds: number) => {
    adapterRef.current?.seek(seconds);
    setPosition(seconds);
  }, []);

  const setVolume = useCallback(
    (v: number) => {
      const clamped = Math.max(0, Math.min(1, v));
      setVolumeState(clamped);
      adapterRef.current?.setVolume(clamped);
      if (volTimerRef.current) clearTimeout(volTimerRef.current);
      volTimerRef.current = setTimeout(() => {
        void updateSettings({ volume: clamped });
      }, 400);
    },
    [updateSettings],
  );

  const toggleShuffle = useCallback(() => {
    dispatchQueue({ type: 'toggleShuffle', seed: Date.now() });
  }, []);

  const setRepeat = useCallback((r: QueueState['repeat']) => {
    dispatchQueue({ type: 'setRepeat', repeat: r });
  }, []);

  const toggleFavorite = useCallback(
    async (trackId: TrackId) => {
      const target = allTracks.find((t) => t.id === trackId);
      if (!target) return;
      const nextFav = !target.favorite;
      const res = await api.setFavorite(trackId, nextFav);
      if (res.ok) {
        const updated = allTracks.map((t) => (t.id === trackId ? { ...t, favorite: nextFav } : t));
        setAllTracks(updated);
        applyFilter(filter, updated);
      }
    },
    [allTracks, filter, applyFilter],
  );

  useEffect(() => {
    return () => {
      unsubRef.current?.();
      adapterRef.current?.destroy();
    };
  }, []);

  return (
    <PlayerContext.Provider
      value={{
        status,
        track: activeTrack,
        position,
        duration,
        volume,
        queue,
        filter,
        sheetOpen,
        setSheetOpen,
        play,
        pause,
        next,
        prev,
        seek,
        setVolume,
        toggleShuffle,
        setRepeat,
        setFilter,
        toggleFavorite,
        ytContainerRef,
      }}
    >
      {children}
    </PlayerContext.Provider>
  );
}

export function usePlayer() {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error('usePlayer must be used inside PlayerProvider');
  return ctx;
}
