import assert from 'node:assert/strict';
import { admin, bucket, slots, track } from '../server/core.js';
import { memory } from '../server/memory.js';
const store = memory(), env = {}, H = 3600_000, id = (n) => n.toString(16).padStart(16, '0');
const send = (b, now, h = {}) => track(new Request('http://x/api/t', { method: 'POST', body: typeof b === 'string' ? b : JSON.stringify(b), headers: { host: 'x', 'user-agent': 'iPhone Safari', 'x-vercel-ip-country': 'IN', ...h } }), store, env, now);
const ask = (q, now, o = {}) => admin(new Request(`http://x/api/admin?q=${q}`, o), store, env, now);
const now = Date.parse('2027-02-10T20:00:00Z'); // 01:30 on the 11th in India
assert.deepEqual(bucket(now, 330), { month: '2027-02', day: '11', hour: '01', week: 4 });
assert.equal(slots('month', now, 330)[0], '2026-03'); assert.equal(slots('month', now, 330).at(-1), '2027-02');
assert.equal(new Set(slots('hour', now, 330)).size, 24); assert.equal(slots('day', now, 330).at(-1), '2027-02-11');
// Three visitors, one returning, across an hour, a day and a month.
await send({ id: id(1), start: 1 }, now - 40 * 86400_000); await send({ id: id(1), s: 40 }, now - 40 * 86400_000);
await send({ id: id(1), start: 1 }, now); await send({ id: id(2), start: 1 }, now); await send({ id: id(3), start: 1 }, now - 5 * H);
assert.equal((await send({ id: id(1), s: 30, r: [[0, 43], [0, 100], [1, 7]] }, now)).status, 204);
await send({ id: id(2), s: 9999 }, now); // clamped to 60
// Junk is refused.
assert.equal((await send('nope', now)).status, 400); assert.equal((await send({ id: 'x' }, now)).status, 400); assert.equal((await send('null', now)).status, 400);
assert.equal((await send({ id: id(9) }, now, { origin: 'http://evil.test' })).status, 403); assert.equal((await send('x'.repeat(5000), now)).status, 413);
await send({ id: id(2), s: 'NaN', r: 'x' }, now); await send({ id: id(2), r: [null, 5] }, now);
// Locked without a session; wrong passwords fail and are limited; a forged or expired cookie fails.
assert.equal((await ask('stats', now)).status, 401); assert.equal((await ask('live', now)).status, 401);
const login = (user, pass) => ask('login', now, { method: 'POST', body: JSON.stringify({ user, pass }) });
assert.equal((await login('admin', 'no')).status, 401); assert.equal((await login()).status, 401);
const ok = await login('admin', 'admin'); assert.equal(ok.status, 200);
const c = ok.headers.get('set-cookie').split(';')[0], as = (cookie) => ({ headers: { cookie } });
assert.match(ok.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/);
assert.equal((await ask('stats', now, as(c.slice(0, -1) + (c.endsWith('0') ? '1' : '0')))).status, 401); assert.equal((await ask('stats', now + 13 * H, as(c))).status, 401);
for (let i = 0; i < 10; i++) await login('admin', 'x'); assert.equal((await login('admin', 'admin')).status, 429);
const s = await (await ask('stats&by=day', now, as(c))).json();
assert.equal(s.users, 3); assert.equal(s.live, 2); assert.equal(s.total.sessions, 4); assert.equal(s.total.secs, 130); assert.equal(s.total.fresh, 3);
assert.equal(s.today.secs, 90); assert.equal(s.series.length, 30); assert.equal(s.series.at(-1).users, 2); assert.equal(s.series.at(-2).users, 1);
assert.deepEqual([s.play['0:4'], s.play['0:W'], s.play['1:0']], [1, 1, 1]); assert.deepEqual(s.countries, [['IN', 4]]); assert.equal(s.platforms[0][0], 'Phone');
const m = await (await ask('stats&by=month', now, as(c))).json(); assert.equal(m.series.at(-1).secs, 90); assert.equal(m.series.reduce((a, x) => a + x.secs, 0), 130);
const h = await (await ask('stats&by=hour', now, as(c))).json(); assert.equal(h.series.at(-1).secs, 90); assert.equal(h.series.at(-6).users, 1);
assert.equal(h.heat[4][1], 90);
await send({ id: id(2), bye: 1 }, now); assert.equal((await (await ask('live', now, as(c))).json()).live, 1);
assert.equal((await admin(new Request('http://x/api/admin?q=stats'), null, env)).status, 503); assert.equal((await track(new Request('http://x/', { method: 'POST' }), null, env)).status, 204);
console.log('stats ok');
