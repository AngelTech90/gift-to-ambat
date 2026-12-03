import type { Result, TrackDTO } from '../../shared/types.ts';

export type PlayerStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'ended' | 'error';

export type AdapterError = { reason: 'unavailable' | 'blocked' | 'network' };

export interface PlayerAdapter {
  readonly kind: 'youtube' | 'local';
  load(track: TrackDTO): Promise<Result<void, AdapterError>>;
  play(): Promise<void>;
  pause(): void;
  seek(seconds: number): void;
  setVolume(v: number): void;
  getTime(): { position: number; duration: number };
  onStatus(cb: (s: PlayerStatus) => void): () => void;
  destroy(): void;
}

declare global {
  interface Window {
    YT?: {
      Player: new (
        el: HTMLElement | string,
        opts: {
          width?: string | number;
          height?: string | number;
          videoId?: string;
          playerVars?: Record<string, string | number>;
          events?: {
            onReady?: () => void;
            onStateChange?: (e: { data: number }) => void;
            onError?: (e: { data: number }) => void;
          };
        },
      ) => {
        playVideo(): void;
        pauseVideo(): void;
        seekTo(sec: number, allowSeekAhead: boolean): void;
        setVolume(vol: number): void;
        getCurrentTime(): number;
        getDuration(): number;
        destroy(): void;
      };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<boolean> | null = null;

function ensureYouTubeApi(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.YT?.Player) return Promise.resolve(true);
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), 10_000);
    window.onYouTubeIframeAPIReady = () => {
      clearTimeout(timer);
      resolve(true);
    };
    const tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/player_api';
    tag.onerror = () => {
      clearTimeout(timer);
      resolve(false);
    };
    document.head.appendChild(tag);
  });
  return ytApiPromise;
}

export class YouTubeAdapter implements PlayerAdapter {
  readonly kind = 'youtube' as const;
  private containerGetter: () => HTMLElement | null;
  private player: InstanceType<NonNullable<Window['YT']>['Player']> | null = null;
  private listeners = new Set<(s: PlayerStatus) => void>();
  private volume = 0.7;

  constructor(containerGetter: () => HTMLElement | null) {
    this.containerGetter = containerGetter;
  }

  private emit(s: PlayerStatus) {
    for (const cb of this.listeners) cb(s);
  }

  async load(track: TrackDTO): Promise<Result<void, AdapterError>> {
    if (!track.youtubeId) {
      return { ok: false, error: { reason: 'unavailable' } };
    }
    const apiOk = await ensureYouTubeApi();
    if (!apiOk || !window.YT?.Player) {
      return { ok: false, error: { reason: 'network' } };
    }
    const el = this.containerGetter();
    if (!el) {
      return { ok: false, error: { reason: 'unavailable' } };
    }
    this.destroy();
    el.innerHTML = '<div id="yt-player-slot"></div>';
    const slot = el.firstElementChild as HTMLElement;

    return new Promise((resolve) => {
      let settled = false;
      const done = (res: Result<void, AdapterError>) => {
        if (settled) return;
        settled = true;
        resolve(res);
      };

      this.player = new window.YT!.Player(slot, {
        width: '100%',
        height: '100%',
        videoId: track.youtubeId!,
        playerVars: {
          playsinline: 1,
          controls: 0,
          rel: 0,
          enablejsapi: 1,
          origin: location.origin,
        },
        events: {
          onReady: () => {
            this.player?.setVolume(Math.round(this.volume * 100));
            done({ ok: true, value: undefined });
          },
          onStateChange: (e) => {
            if (e.data === 0) this.emit('ended');
            else if (e.data === 1) this.emit('playing');
            else if (e.data === 2) this.emit('paused');
            else if (e.data === 3) this.emit('loading');
          },
          onError: () => {
            this.emit('error');
            done({ ok: false, error: { reason: 'unavailable' } });
          },
        },
      });
    });
  }

  async play(): Promise<void> {
    this.player?.playVideo();
  }

  pause(): void {
    this.player?.pauseVideo();
  }

  seek(seconds: number): void {
    this.player?.seekTo(seconds, true);
  }

  setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    this.player?.setVolume(Math.round(this.volume * 100));
  }

  getTime(): { position: number; duration: number } {
    return {
      position: this.player?.getCurrentTime?.() ?? 0,
      duration: this.player?.getDuration?.() ?? 0,
    };
  }

  onStatus(cb: (s: PlayerStatus) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  destroy(): void {
    try {
      this.player?.destroy();
    } catch {
      // ignore
    }
    this.player = null;
  }
}

export class LocalAudioAdapter implements PlayerAdapter {
  readonly kind = 'local' as const;
  private audio: HTMLAudioElement | null = null;
  private listeners = new Set<(s: PlayerStatus) => void>();
  private volume = 0.7;

  private emit(s: PlayerStatus) {
    for (const cb of this.listeners) cb(s);
  }

  async load(track: TrackDTO): Promise<Result<void, AdapterError>> {
    if (!track.audioFile) {
      return { ok: false, error: { reason: 'unavailable' } };
    }
    this.destroy();
    const audio = new Audio(track.audioFile);
    audio.preload = 'metadata';
    audio.volume = this.volume;
    this.audio = audio;

    audio.addEventListener('playing', () => this.emit('playing'));
    audio.addEventListener('pause', () => {
      if (!audio.ended) this.emit('paused');
    });
    audio.addEventListener('ended', () => this.emit('ended'));
    audio.addEventListener('error', () => this.emit('error'));

    return new Promise((resolve) => {
      const onCanPlay = () => {
        cleanup();
        resolve({ ok: true, value: undefined });
      };
      const onErr = () => {
        cleanup();
        resolve({ ok: false, error: { reason: 'unavailable' } });
      };
      const cleanup = () => {
        audio.removeEventListener('canplay', onCanPlay);
        audio.removeEventListener('error', onErr);
      };
      audio.addEventListener('canplay', onCanPlay);
      audio.addEventListener('error', onErr);
    });
  }

  async play(): Promise<void> {
    await this.audio?.play();
  }

  pause(): void {
    this.audio?.pause();
  }

  seek(seconds: number): void {
    if (this.audio) this.audio.currentTime = seconds;
  }

  setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.audio) this.audio.volume = this.volume;
  }

  getTime(): { position: number; duration: number } {
    return {
      position: this.audio?.currentTime ?? 0,
      duration: Number.isFinite(this.audio?.duration) ? (this.audio?.duration ?? 0) : 0,
    };
  }

  onStatus(cb: (s: PlayerStatus) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  destroy(): void {
    if (this.audio) {
      this.audio.pause();
      this.audio.src = '';
      this.audio = null;
    }
  }
}
