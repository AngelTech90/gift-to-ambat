import { describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BotController, type WorkerLike } from '../src/client/bot/BotController.ts';
import {
  BOT_PRESETS,
  parseBestmoveLine,
  parseUciMove,
  type BotRequest,
  type BotResponse,
} from '../src/client/bot/protocol.ts';
import { buildManifest } from '../scripts/build-manifest.ts';
import { copyEngine } from '../scripts/copy-engine.ts';
import { validateCredits } from '../scripts/gen-credits.ts';
import { genPlaceholders } from '../scripts/gen-placeholders.ts';
import { START_FEN } from '../src/shared/types.ts';

class FakeWorker implements WorkerLike {
  private msgListeners: Array<(ev: MessageEvent<BotResponse>) => void> = [];
  sent: BotRequest[] = [];
  terminated = false;

  postMessage(message: BotRequest): void {
    this.sent.push(message);
  }
  addEventListener(type: 'message' | 'error', listener: any): void {
    if (type === 'message') this.msgListeners.push(listener);
  }
  terminate(): void {
    this.terminated = true;
  }
  emit(data: BotResponse): void {
    for (const l of this.msgListeners) {
      l({ data } as MessageEvent<BotResponse>);
    }
  }
}

describe('BOT / ASSET / BUILD Spec Verification', () => {
  test('1. parseUciMove handles valid, promotion, and invalid moves', () => {
    expect(parseUciMove('e2e4')).toEqual({ ok: true, value: { from: 'e2', to: 'e4', promotion: null } });
    expect(parseUciMove('e7e8q')).toEqual({ ok: true, value: { from: 'e7', to: 'e8', promotion: 'q' } });
    expect(parseUciMove('e9e4').ok).toBe(false);
    expect(parseUciMove('e2e4x').ok).toBe(false);
  });

  test('2. parseBestmoveLine handles bestmove, (none), and info lines', () => {
    expect(parseBestmoveLine('bestmove e2e4 ponder e7e5')).toEqual({ ok: true, value: { uci: 'e2e4' } });
    expect(parseBestmoveLine('bestmove (none)')).toEqual({ ok: true, value: 'none' });
    expect(parseBestmoveLine('info depth 3').ok).toBe(false);
  });

  test('3. BOT_PRESETS skill levels are 0..20 and hard is 18', () => {
    expect(BOT_PRESETS.hard.skillLevel).toBe(18);
    for (const p of Object.values(BOT_PRESETS)) {
      expect(p.skillLevel).toBeGreaterThanOrEqual(0);
      expect(p.skillLevel).toBeLessThanOrEqual(20);
    }
  });

  test('4. BotController ignores stale requestId and resolves valid bestmove', async () => {
    const fw = new FakeWorker();
    const ctrl = new BotController(fw);
    const initP = ctrl.init('/engine/fake.js');
    fw.emit({ type: 'ready' });
    await initP;

    const p1 = ctrl.requestMove(START_FEN, 'easy');
    const go1 = fw.sent.find((m) => m.type === 'go') as Extract<BotRequest, { type: 'go' }>;
    // Emit stale id 999 -> ignored
    fw.emit({ type: 'bestmove', requestId: 999, uci: 'a2a3' });
    // Emit matching id -> resolves
    fw.emit({ type: 'bestmove', requestId: go1.requestId, uci: 'e2e4' });
    const res = await p1;
    expect(res).toEqual({ ok: true, value: { from: 'e2', to: 'e4', promotion: null } });
  });

  test('5 & 6. genPlaceholders writes 42 idempotent files; buildManifest fails if one is missing', () => {
    const dir = mkdtempSync(join(tmpdir(), 'nc-sprites-'));
    try {
      const c1 = genPlaceholders(dir);
      expect(c1).toBe(42);
      const hashBefore = createHash('sha256')
        .update(Bun.file(join(dir, 'mario/n.svg')).toString())
        .digest('hex');

      const c2 = genPlaceholders(dir);
      expect(c2).toBe(42);
      const hashAfter = createHash('sha256')
        .update(Bun.file(join(dir, 'mario/n.svg')).toString())
        .digest('hex');
      expect(hashAfter).toBe(hashBefore);

      expect(buildManifest(dir).ok).toBe(true);

      // Cache busting: every sprite URL carries ?v=<generatedAt> so phone
      // browsers refetch sprites whose stable filename kept old content.
      const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
      const generatedAt = manifest.generatedAt;
      expect(manifest.sprites.mario.k.file.endsWith(`?v=${generatedAt}`)).toBe(true);

      unlinkSync(join(dir, 'mario/n.svg'));
      const missingRes = buildManifest(dir);
      expect(missingRes.ok).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('7. copyEngine fails on empty package and succeeds on fake lite-single files', () => {
    const base = mkdtempSync(join(tmpdir(), 'nc-eng-'));
    try {
      const pkg = join(base, 'pkg');
      const out = join(base, 'out');
      mkdirSync(pkg, { recursive: true });
      expect(copyEngine(pkg, out).ok).toBe(false);

      writeFileSync(join(pkg, 'stockfish-99-lite-single.js'), '// js');
      writeFileSync(join(pkg, 'stockfish-99-lite-single.wasm'), 'wasm');
      const okRes = copyEngine(pkg, out);
      expect(okRes.ok).toBe(true);
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  });

  test('8. validateCredits rejects CC-BY entry missing author', () => {
    const res = validateCredits([
      { file: 'mario.glb', author: '', license: 'CC-BY', url: 'https://example.com' },
    ]);
    expect(res.ok).toBe(false);
  });
});
