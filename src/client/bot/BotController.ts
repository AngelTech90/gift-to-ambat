import type { BotPreset, Result } from '../../shared/types.ts';
import { BOT_PRESETS, parseUciMove, type BotRequest, type BotResponse, type UciMove } from './protocol.ts';

export interface WorkerLike {
  postMessage(message: BotRequest): void;
  addEventListener(type: 'message', listener: (ev: MessageEvent<BotResponse>) => void): void;
  addEventListener(type: 'error', listener: (ev: ErrorEvent) => void): void;
  terminate(): void;
}

export class BotController {
  private worker: WorkerLike;
  private state: 'uninit' | 'starting' | 'idle' | 'thinking' = 'uninit';
  private nextRequestId = 1;
  private activeRequestId: number | null = null;
  private initResolve: (() => void) | null = null;
  private initReject: ((err: Error) => void) | null = null;
  private moveResolve: ((res: Result<UciMove, string>) => void) | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(worker: WorkerLike) {
    this.worker = worker;
    this.worker.addEventListener('message', (ev) => this.handleMessage(ev.data));
    this.worker.addEventListener('error', (ev) => {
      const msg = ev.message || 'Worker error';
      if (this.state === 'starting' && this.initReject) {
        this.initReject(new Error(msg));
        this.initResolve = null;
        this.initReject = null;
        this.state = 'uninit';
      } else if (this.state === 'thinking') {
        this.finishMove({ ok: false, error: msg });
      }
    });
  }

  private clearTimer() {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private finishMove(res: Result<UciMove, string>) {
    this.clearTimer();
    const resolve = this.moveResolve;
    this.moveResolve = null;
    this.activeRequestId = null;
    this.state = 'idle';
    resolve?.(res);
  }

  private handleMessage(msg: BotResponse) {
    if (msg.type === 'ready') {
      if (this.state === 'starting') {
        this.state = 'idle';
        this.initResolve?.();
        this.initResolve = null;
        this.initReject = null;
      }
      return;
    }

    if (msg.type === 'error') {
      if (this.state === 'starting') {
        this.state = 'uninit';
        this.initReject?.(new Error(msg.message));
        this.initResolve = null;
        this.initReject = null;
      } else if (this.state === 'thinking' && (msg.requestId === null || msg.requestId === this.activeRequestId)) {
        this.finishMove({ ok: false, error: msg.message });
      }
      return;
    }

    if (this.state !== 'thinking' || msg.requestId !== this.activeRequestId) {
      return;
    }

    if (msg.type === 'nomove') {
      this.finishMove({ ok: false, error: 'No legal move' });
      return;
    }

    if (msg.type === 'bestmove') {
      this.finishMove(parseUciMove(msg.uci));
    }
  }

  init(enginePath: string): Promise<void> {
    if (this.state !== 'uninit') {
      return Promise.resolve();
    }
    this.state = 'starting';
    return new Promise((resolve, reject) => {
      this.initResolve = resolve;
      this.initReject = reject;
      this.worker.postMessage({ type: 'init', enginePath });
    });
  }

  requestMove(fen: string, preset: BotPreset): Promise<Result<UciMove, string>> {
    if (this.state !== 'idle') {
      return Promise.resolve({ ok: false, error: 'Bot is not idle' });
    }
    const cfg = BOT_PRESETS[preset];
    const skillLevel = Math.max(0, Math.min(20, cfg.skillLevel));
    const requestId = this.nextRequestId++;
    this.activeRequestId = requestId;
    this.state = 'thinking';

    return new Promise((resolve) => {
      this.moveResolve = resolve;
      this.timer = setTimeout(() => {
        if (this.activeRequestId === requestId && this.state === 'thinking') {
          this.worker.postMessage({ type: 'stop', requestId });
          this.finishMove({ ok: false, error: 'Bot search timed out' });
        }
      }, cfg.movetimeMs + 5000);

      this.worker.postMessage({
        type: 'go',
        requestId,
        fen,
        skillLevel,
        movetimeMs: cfg.movetimeMs,
      });
    });
  }

  cancel(): void {
    if (this.state === 'thinking' && this.activeRequestId !== null) {
      this.worker.postMessage({ type: 'stop', requestId: this.activeRequestId });
      this.finishMove({ ok: false, error: 'Cancelled' });
    }
  }

  dispose(): void {
    this.clearTimer();
    this.moveResolve = null;
    this.initResolve = null;
    this.initReject = null;
    this.activeRequestId = null;
    this.state = 'uninit';
    this.worker.terminate();
  }
}
