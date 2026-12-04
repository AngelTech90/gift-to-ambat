import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  createInitialQueue,
  currentTrack,
  reduceQueue,
  seededShuffle,
} from '../src/client/player/queue.ts';
import { validatePlaylist } from '../src/server/db.ts';
import type { TrackDTO, TrackId } from '../src/shared/types.ts';

function makeTracks(n: number): TrackDTO[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `t${i + 1}` as TrackId,
    franchise: i % 2 === 0 ? 'mario' : 'zelda',
    title: `Track ${i + 1}`,
    composer: null,
    youtubeId: 'NTa6Xbzfq1U',
    audioFile: null,
    favorite: false,
  }));
}

describe('MUSIC Spec Verification', () => {
  test('1. seededShuffle is deterministic permutation and pins first element', () => {
    const a = seededShuffle(10, 42, null);
    const b = seededShuffle(10, 42, null);
    expect(a).toEqual(b);
    expect([...a].sort((x, y) => x - y)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);

    const pinned = seededShuffle(10, 42, 3);
    expect(pinned[0]).toBe(3);
  });

  test('2. reduceQueue next on last item with repeat=off vs repeat=all', () => {
    const tracks = makeTracks(2);
    let q: import('../src/client/player/queue.ts').QueueState = {
      ...createInitialQueue(tracks),
      repeat: 'off',
      cursor: 1,
    };
    q = reduceQueue(q, { type: 'next' });
    expect(currentTrack(q)).toBeNull();

    let qAll: import('../src/client/player/queue.ts').QueueState = {
      ...createInitialQueue(tracks),
      repeat: 'all',
      cursor: 1,
    };
    qAll = reduceQueue(qAll, { type: 'next' });
    expect(currentTrack(qAll)?.id).toBe('t1' as TrackId);
  });

  test('3. reduceQueue ended with repeat=one keeps cursor unchanged', () => {
    const tracks = makeTracks(3);
    const q = { ...createInitialQueue(tracks), repeat: 'one' as const, cursor: 1 };
    const next = reduceQueue(q, { type: 'ended' });
    expect(next.cursor).toBe(1);
  });

  test('4. markUnavailable skips unavailable tracks and returns null when all unavailable', () => {
    const tracks = makeTracks(2);
    let q = createInitialQueue(tracks);
    q = reduceQueue(q, { type: 'markUnavailable', trackId: 't1' as TrackId });
    q = reduceQueue(q, { type: 'next' });
    expect(currentTrack(q)?.id).toBe('t2' as TrackId);

    q = reduceQueue(q, { type: 'markUnavailable', trackId: 't2' as TrackId });
    expect(currentTrack(q)).toBeNull();
  });

  test('5. setTracks with keepCurrent=true preserves current track when present', () => {
    const tracks = makeTracks(4);
    let q = { ...createInitialQueue(tracks), cursor: 2 }; // t3
    expect(currentTrack(q)?.id).toBe('t3' as TrackId);

    const filtered = tracks.filter((t) => t.franchise === 'mario'); // t1, t3
    q = reduceQueue(q, { type: 'setTracks', tracks: filtered, keepCurrent: true });
    expect(currentTrack(q)?.id).toBe('t3' as TrackId);
  });

  test('6. validatePlaylist rejects duplicate id, short youtubeId, accepts valid minimal file', () => {
    const dup = validatePlaylist({
      version: 1,
      tracks: [
        { id: 'a', franchise: 'mario', title: 'A', youtubeId: 'NTa6Xbzfq1U', sort: 1 },
        { id: 'a', franchise: 'mario', title: 'B', youtubeId: 'NTa6Xbzfq1U', sort: 2 },
      ],
    });
    expect(dup.ok).toBe(false);
    if (!dup.ok) expect(dup.error).toContain('a');

    const badYt = validatePlaylist({
      version: 1,
      tracks: [{ id: 'a', franchise: 'mario', title: 'A', youtubeId: 'abc', sort: 1 }],
    });
    expect(badYt.ok).toBe(false);

    const good = validatePlaylist({
      version: 1,
      tracks: [{ id: 'a', franchise: 'mario', title: 'A', youtubeId: 'NTa6Xbzfq1U', sort: 1 }],
    });
    expect(good.ok).toBe(true);
  });

  test('the shipped data/playlist.json validates (server must boot)', () => {
    const raw = readFileSync(join(import.meta.dir, '..', 'data', 'playlist.json'), 'utf8');
    const res = validatePlaylist(JSON.parse(raw));
    expect(res.ok).toBe(true);
  });
});
