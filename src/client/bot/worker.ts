/// <reference lib="webworker" />
import { parseBestmoveLine, type BotRequest, type BotResponse } from './protocol.ts';

let engineWorker: Worker | null = null;
let currentRequestId: number | null = null;
let ready = false;
let initialized = false;

function post(msg: BotResponse) {
  self.postMessage(msg);
}

function sendUci(cmd: string) {
  engineWorker?.postMessage(cmd);
}

self.addEventListener('message', (ev: MessageEvent<BotRequest>) => {
  const req = ev.data;
  if (req.type === 'init') {
    if (initialized) {
      if (ready) post({ type: 'ready' });
      return;
    }
    initialized = true;
    try {
      engineWorker = new Worker(req.enginePath);
      engineWorker.addEventListener('message', (e: MessageEvent<string>) => {
        const line = typeof e.data === 'string' ? e.data : String(e.data);
        if (line === 'uciok') {
          sendUci('isready');
          return;
        }
        if (line === 'readyok') {
          ready = true;
          sendUci('ucinewgame');
          post({ type: 'ready' });
          return;
        }
        if (line.startsWith('bestmove ') && currentRequestId !== null) {
          const id = currentRequestId;
          currentRequestId = null;
          const parsed = parseBestmoveLine(line);
          if (!parsed.ok) {
            post({ type: 'error', requestId: id, message: parsed.error });
          } else if (parsed.value === 'none') {
            post({ type: 'nomove', requestId: id });
          } else {
            post({ type: 'bestmove', requestId: id, uci: parsed.value.uci });
          }
        }
      });
      engineWorker.addEventListener('error', (err) => {
        post({ type: 'error', requestId: currentRequestId, message: err.message || 'Stockfish worker error' });
      });
      sendUci('uci');
    } catch (err) {
      post({ type: 'error', requestId: null, message: err instanceof Error ? err.message : String(err) });
    }
    return;
  }

  if (req.type === 'go') {
    currentRequestId = req.requestId;
    sendUci(`setoption name Skill Level value ${req.skillLevel}`);
    sendUci(`position fen ${req.fen}`);
    sendUci(`go movetime ${req.movetimeMs}`);
    return;
  }

  if (req.type === 'stop') {
    if (currentRequestId === req.requestId) {
      currentRequestId = null;
      sendUci('stop');
    }
  }
});
