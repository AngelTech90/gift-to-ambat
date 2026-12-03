import type { TrackDTO, TrackId } from '../../shared/types.ts';

export interface QueueState {
  tracks: TrackDTO[];
  order: number[];
  cursor: number;
  shuffle: boolean;
  repeat: 'off' | 'all' | 'one';
  unavailable: ReadonlySet<TrackId>;
}

export type QueueAction =
  | { type: 'setTracks'; tracks: TrackDTO[]; keepCurrent: boolean; seed?: number }
  | { type: 'jump'; trackId: TrackId }
  | { type: 'next' }
  | { type: 'prev' }
  | { type: 'ended' }
  | { type: 'toggleShuffle'; seed: number }
  | { type: 'setRepeat'; repeat: QueueState['repeat'] }
  | { type: 'markUnavailable'; trackId: TrackId };

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seededShuffle(n: number, seed: number, pinFirst: number | null): number[] {
  const arr = Array.from({ length: n }, (_, i) => i);
  if (n <= 1) return arr;

  const rand = mulberry32(seed);
  if (pinFirst !== null && pinFirst >= 0 && pinFirst < n) {
    const rest = arr.filter((x) => x !== pinFirst);
    for (let i = rest.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const tmp = rest[i]!;
      rest[i] = rest[j]!;
      rest[j] = tmp;
    }
    return [pinFirst, ...rest];
  }

  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = tmp;
  }
  return arr;
}

export function createInitialQueue(tracks: TrackDTO[] = []): QueueState {
  return {
    tracks,
    order: tracks.map((_, i) => i),
    cursor: 0,
    shuffle: false,
    repeat: 'all',
    unavailable: new Set(),
  };
}

export function currentTrack(state: QueueState): TrackDTO | null {
  if (state.tracks.length === 0 || state.order.length === 0) return null;
  if (state.cursor < 0 || state.cursor >= state.order.length) return null;
  const idx = state.order[state.cursor];
  if (idx === undefined) return null;
  const track = state.tracks[idx] ?? null;
  if (!track || state.unavailable.has(track.id)) return null;
  return track;
}

function findNextAvailableCursor(
  state: QueueState,
  startCursor: number,
  step: 1 | -1,
  allowWrap: boolean,
): number | null {
  const len = state.order.length;
  if (len === 0) return null;
  for (let offset = 1; offset <= len; offset++) {
    const raw = startCursor + step * offset;
    if (!allowWrap && (raw < 0 || raw >= len)) return null;
    const c = ((raw % len) + len) % len;
    const idx = state.order[c];
    if (idx !== undefined) {
      const t = state.tracks[idx];
      if (t && !state.unavailable.has(t.id)) {
        return c;
      }
    }
  }
  return null;
}

export function reduceQueue(state: QueueState, action: QueueAction): QueueState {
  switch (action.type) {
    case 'setTracks': {
      const prev = currentTrack(state);
      const nextTracks = action.tracks;
      let nextCursor = 0;
      let pin: number | null = null;
      if (action.keepCurrent && prev) {
        const foundIdx = nextTracks.findIndex((t) => t.id === prev.id);
        if (foundIdx >= 0) {
          pin = foundIdx;
        }
      }
      const order = state.shuffle
        ? seededShuffle(nextTracks.length, action.seed ?? 1, pin)
        : nextTracks.map((_, i) => i);
      if (pin !== null && !state.shuffle) {
        nextCursor = pin;
      }
      return {
        ...state,
        tracks: nextTracks,
        order,
        cursor: nextTracks.length === 0 ? 0 : nextCursor,
      };
    }

    case 'jump': {
      const idx = state.tracks.findIndex((t) => t.id === action.trackId);
      if (idx < 0) return state;
      const c = state.order.indexOf(idx);
      if (c < 0) return state;
      return { ...state, cursor: c };
    }

    case 'next': {
      const nextC = findNextAvailableCursor(state, state.cursor, 1, state.repeat === 'all');
      if (nextC === null) {
        return { ...state, cursor: -1 };
      }
      return { ...state, cursor: nextC };
    }

    case 'prev': {
      const prevC = findNextAvailableCursor(state, state.cursor, -1, state.repeat === 'all');
      if (prevC === null) {
        return { ...state, cursor: 0 };
      }
      return { ...state, cursor: prevC };
    }

    case 'ended': {
      if (state.repeat === 'one') {
        return state;
      }
      const nextC = findNextAvailableCursor(state, state.cursor, 1, state.repeat === 'all');
      if (nextC === null) {
        return { ...state, cursor: -1 };
      }
      return { ...state, cursor: nextC };
    }

    case 'toggleShuffle': {
      const nextShuffle = !state.shuffle;
      const curIdx = state.order[state.cursor] ?? null;
      if (nextShuffle) {
        const order = seededShuffle(state.tracks.length, action.seed, curIdx);
        return { ...state, shuffle: true, order, cursor: 0 };
      }
      const order = state.tracks.map((_, i) => i);
      return {
        ...state,
        shuffle: false,
        order,
        cursor: curIdx !== null && curIdx >= 0 ? curIdx : 0,
      };
    }

    case 'setRepeat':
      return { ...state, repeat: action.repeat };

    case 'markUnavailable': {
      const nextSet = new Set(state.unavailable);
      nextSet.add(action.trackId);
      return { ...state, unavailable: nextSet };
    }
  }
}
