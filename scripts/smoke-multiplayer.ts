/**
 * Live smoke test against a running dev server: two identities go through
 * register -> friend request -> accept -> chat -> duel challenge -> team pick
 * -> moves -> live WebSocket pushes. Mirrors the in-test integration, but
 * exercises the real HTTP + WS surface on a real port.
 */
const BASE = process.env.BASE ?? 'http://localhost:4310';

async function call(method: string, path: string, body?: unknown, token?: string) {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

interface WsClient {
  ws: WebSocket;
  messages: any[];
  waitFor(pred: (m: any) => boolean, ms?: number): Promise<any>;
}

function openWs(token: string): Promise<WsClient> {
  return new Promise<WsClient>((resolve, reject) => {
    const url = BASE.replace(/^http/, 'ws') + `/api/v1/ws?token=${encodeURIComponent(token)}`;
    const ws = new WebSocket(url);
    const messages: any[] = [];
    const waiters: Array<{ pred: (m: any) => boolean; res: (m: any) => void }> = [];
    ws.onmessage = (e) => {
      try {
        const m = JSON.parse(String(e.data));
        messages.push(m);
        for (let i = 0; i < waiters.length; i++) {
          const waiter = waiters[i]!;
          if (waiter.pred(m)) {
            waiters.splice(i, 1);
            waiter.res(m);
            break;
          }
        }
      } catch {}
    };
    const t = setTimeout(() => reject(new Error('ws open timeout')), 5000);
    ws.onopen = () => {
      clearTimeout(t);
      resolve({
        ws,
        messages,
        waitFor(pred: (m: any) => boolean, ms = 5000) {
          const found = messages.find(pred);
          if (found) return Promise.resolve(found);
          return new Promise((res, rej) => {
            const timer = setTimeout(() => rej(new Error('ws wait timeout')), ms);
            waiters.push({ pred: (m) => (pred(m) ? (clearTimeout(timer), true) : false), res });
          });
        },
      });
    };
    ws.onerror = () => {
      clearTimeout(t);
      reject(new Error('ws error'));
    };
  });
}

function assert(cond: unknown, label: string) {
  if (!cond) throw new Error(`FAILED: ${label}`);
  console.log(`ok - ${label}`);
}

const health = await call('GET', '/api/v1/health');
assert(health.status === 200 && health.data.schema === 3, `health returns schema 3`);

const suffix = Math.floor(Math.random() * 100000);
const alice = await call('POST', '/api/v1/auth/register', { name: `SmokeA${suffix}`, password: 'pass-123' });
assert(alice.status === 201, 'register Alice');
const bob = await call('POST', '/api/v1/auth/register', { name: `SmokeB${suffix}`, password: 'pass-123' });
assert(bob.status === 201, 'register Bob');

const wsA = await openWs(alice.data.token);
const wsB = await openWs(bob.data.token);
await wsA.waitFor((m) => m.type === 'hello');
assert(true, 'WS hello for Alice');
await wsB.waitFor((m) => m.type === 'hello');
assert(true, 'WS hello for Bob');

const fr = await call('POST', '/api/v1/friends/requests', { name: bob.data.player.name }, alice.data.token);
assert(fr.status === 201, 'friend request created');
const accept = await call('POST', `/api/v1/friends/requests/${fr.data.requestId}/accept`, undefined, bob.data.token);
assert(accept.status === 200, 'friend request accepted');
await wsB.waitFor((m) => m.type === 'friends');
assert(true, 'friends nudge pushed');

await call('POST', `/api/v1/friends/${bob.data.player.id}/messages`, { body: 'gl hf' }, alice.data.token);
const chatPush = await wsB.waitFor((m) => m.type === 'chat');
assert(chatPush.message.body === 'gl hf', 'chat push received live');

const ch = await call('POST', '/api/v1/challenges', { toId: bob.data.player.id }, alice.data.token);
assert(ch.status === 201, 'duel challenge created');
await wsA.waitFor((m) => m.type === 'challenge');
assert(true, 'challenge event pushed to challenger');

const started = await call('POST', `/api/v1/challenges/${ch.data.challenge.id}/start`, {
  whiteTeam: 'mario',
  blackTeam: 'zelda',
  myColor: 'b',
}, bob.data.token);
assert(started.status === 201, 'acceptee starts duel with teams');
assert(started.data.match.whitePlayer.id === alice.data.player.id, 'challenger bound to white');
assert(started.data.match.blackPlayer.id === bob.data.player.id, 'acceptee bound to black');
const matchPush = await wsA.waitFor((m) => m.type === 'match');
assert(matchPush.match.mode === 'online', 'match push reached challenger');

const move = await call('POST', `/api/v1/matches/${started.data.match.id}/moves`, { from: 'e2', to: 'e4', expectedPly: 0 }, alice.data.token);
assert(move.status === 200, 'white move accepted');
const movePush = await wsB.waitFor((m) => m.type === 'match' && m.match.ply === 1);
assert(movePush.match.moves.at(-1).san === 'e4', 'move push reached opponent');

const wsDenied = await fetch(`${BASE}/api/v1/ws?token=bad`);
assert(wsDenied.status === 401, 'bad WS token refused');

const spa = await fetch(`${BASE}/#/`);
assert(spa.status === 200, 'SPA served');

wsA.ws.close(1000);
wsB.ws.close(1000);
console.log('\nSMOKE TEST PASSED');
process.exit(0);

export {};
