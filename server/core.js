// Anonymous play statistics: one ingest endpoint and one read-only admin endpoint.
// Storage is any Redis that speaks the Upstash REST pipeline. Every value stored is a count, or a random visitor id.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

const START = '2026-12'; // first month with data
const LIVE_MS = 75_000, SESSION_S = 12 * 3600, DEVICES = 200;
const json = (body, status = 200, headers = {}) => new Response(body === null ? null : JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers },
});

export function redis(env) {
  const url = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL, token = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  return {
    secret: token,
    async run(cmds) {
      const r = await fetch(`${url}/pipeline`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify(cmds) });
      if (!r.ok) throw new Error(`storage ${r.status}`);
      return (await r.json()).map((x) => { if (x.error) throw new Error(x.error); return x.result; });
    },
  };
}

// ---- time buckets, in one fixed zone so days and hours match the owner's clock (India by default)
const zone = (env) => Number(env.STATS_UTC_OFFSET_MINUTES ?? 330);
const p2 = (n) => String(n).padStart(2, '0');
export function bucket(ms, offset) {
  const d = new Date(ms + offset * 60_000);
  return { month: `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}`, day: p2(d.getUTCDate()), hour: p2(d.getUTCHours()), week: d.getUTCDay() };
}

// ---- ingest
const clean = (n, max) => (Number.isFinite(n) ? Math.min(max, Math.max(0, Math.floor(n))) : 0);
const platform = (ua) => (/iPad|Tablet|Android(?!.*Mobile)/i.test(ua) ? 'Tablet' : /Mobi|iPhone|Android/i.test(ua) ? 'Phone' : 'Computer');
const browser = (ua) => (/Edg/.test(ua) ? 'Edge' : /OPR|Opera/.test(ua) ? 'Opera' : /SamsungBrowser/.test(ua) ? 'Samsung Internet'
  : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : 'Other');

export async function track(req, store, env, now = Date.now()) {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const origin = req.headers.get('origin'), host = req.headers.get('host');
  if (origin && host && new URL(origin).host !== host) return json({ error: 'wrong origin' }, 403);
  if (!store) return json(null, 204);
  let b;
  try { const t = await req.text(); if (t.length > 4000) return json({ error: 'too big' }, 413); b = JSON.parse(t); } catch { return json({ error: 'bad json' }, 400); }
  if (!b || typeof b.id !== 'string' || !/^[0-9a-f]{16}$/.test(b.id)) return json({ error: 'bad id' }, 400);
  const k = bucket(now, zone(env)), h = `h:${k.month}`, at = k.day + k.hour, cmds = [];
  if (b.bye) cmds.push(['ZREM', 'live', b.id]); else cmds.push(['ZADD', 'live', now, b.id]);
  const secs = clean(b.s, 60); if (secs) cmds.push(['HINCRBY', h, `${at}T`, secs]);
  const runs = Array.isArray(b.r) ? b.r.slice(0, 20) : []; if (runs.length) cmds.push(['HINCRBY', h, `${at}R`, runs.length]);
  for (const r of runs) if (Array.isArray(r)) { const d = clean(r[0], DEVICES), p = clean(r[1], 100); cmds.push(['HINCRBY', 'play', `${d}:${p >= 100 ? 'W' : Math.floor(p / 10)}`, 1]); }
  if (b.n || b.start) for (const [key, ttl] of [[`uh:${k.month}-${at}`, 3 * 86400], [`ud:${k.month}-${k.day}`, 70 * 86400], [`um:${k.month}`, 800 * 86400]]) cmds.push(['PFADD', key, b.id], ['EXPIRE', key, ttl]);
  if (b.start) {
    const ua = req.headers.get('user-agent') || '', cc = req.headers.get('x-vercel-ip-country') || '';
    cmds.push(['HINCRBY', h, `${at}S`, 1], ['ZREMRANGEBYSCORE', 'live', 0, now - LIVE_MS], ['HINCRBY', 'where', `c:${/^[A-Z]{2}$/.test(cc) ? cc : '??'}`, 1],
      ['HINCRBY', 'where', `p:${platform(ua)}`, 1], ['HINCRBY', 'where', `b:${browser(ua)}`, 1], ['SADD', 'u', b.id]);
  }
  const out = await store.run(cmds);
  if (b.start && out.at(-1) === 1) await store.run([['HINCRBY', h, `${at}N`, 1]]);
  return json(null, 204);
}

// ---- admin
const digest = (s) => createHash('sha256').update(String(s)).digest();
const same = (a, b) => timingSafeEqual(digest(a), digest(b));
const creds = (env) => ({ user: env.ADMIN_USER || 'admin', pass: env.ADMIN_PASS || 'admin' });
const sign = (exp, store, env) => createHmac('sha256', digest(`${store.secret}|${creds(env).user}|${creds(env).pass}`)).update(`admin.${exp}`).digest('hex');
function signedIn(req, store, env, now) {
  const m = /(?:^|;\s*)adm=(\d+)\.([0-9a-f]{64})/.exec(req.headers.get('cookie') || '');
  return !!m && Number(m[1]) > now && same(m[2], sign(m[1], store, env));
}
const cookie = (v, age, req) => `adm=${v}; Path=/api/admin; HttpOnly; SameSite=Strict; Max-Age=${age}${req.url.startsWith('https') ? '; Secure' : ''}`;

export async function admin(req, store, env, now = Date.now()) {
  if (!store) return json({ error: 'No database is connected yet.' }, 503);
  const q = new URL(req.url).searchParams.get('q');
  if (req.method === 'POST' && q === 'login') {
    const ip = createHmac('sha256', store.secret).update(req.headers.get('x-forwarded-for') || 'local').digest('hex').slice(0, 16), key = `try:${ip}`;
    const [n] = await store.run([['INCR', key], ['EXPIRE', key, 900]]);
    if (n > 10) return json({ error: 'Too many attempts. Try again in 15 minutes.' }, 429);
    let b = {}; try { b = JSON.parse((await req.text()).slice(0, 1000)) || {}; } catch { /* falls through to a failed login */ }
    const c = creds(env), okUser = same(b.user ?? '', c.user), okPass = same(b.pass ?? '', c.pass);
    if (!okUser || !okPass) return json({ error: 'That username or password is wrong.' }, 401);
    await store.run([['DEL', key]]);
    const exp = now + SESSION_S * 1000;
    return json({ ok: true }, 200, { 'set-cookie': cookie(`${exp}.${sign(exp, store, env)}`, SESSION_S, req) });
  }
  if (req.method === 'POST' && q === 'logout') return json({ ok: true }, 200, { 'set-cookie': cookie('', 0, req) });
  if (req.method !== 'GET') return json({ error: 'Not found' }, 404);
  if (!signedIn(req, store, env, now)) return json({ error: 'Sign in first.' }, 401);
  if (q === 'live') { const [live] = await store.run([['ZCOUNT', 'live', now - LIVE_MS, '+inf']]); return json({ live }); }
  if (q === 'stats') return json(await stats(new URL(req.url).searchParams.get('by') || 'day', store, env, now));
  return json({ error: 'Not found' }, 404);
}

const pairs = (flat) => { const o = {}; for (let i = 0; flat && i < flat.length; i += 2) o[flat[i]] = Number(flat[i + 1]); return o; };
function monthsUntil(last) {
  const out = []; let [y, m] = START.split('-').map(Number);
  for (; out.length < 600; m++) { if (m > 12) { m = 1; y++; } const k = `${y}-${p2(m)}`; if (k > last) break; out.push(k); }
  return out;
}
/** The buckets a chart shows, oldest first, including empty ones. */
export function slots(by, now, offset) {
  if (by === 'month') {
    const [y, m] = bucket(now, offset).month.split('-').map(Number);
    return Array.from({ length: 12 }, (_, i) => { const d = new Date(Date.UTC(y, m - 12 + i, 1)); return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}`; });
  }
  const [n, step] = by === 'hour' ? [24, 3600_000] : [30, 86400_000];
  return Array.from({ length: n }, (_, i) => { const b = bucket(now - (n - 1 - i) * step, offset); return by === 'hour' ? `${b.month}-${b.day}${b.hour}` : `${b.month}-${b.day}`; });
}
export async function stats(by, store, env, now) {
  if (!['hour', 'day', 'month'].includes(by)) by = 'day';
  const off = zone(env), months = monthsUntil(bucket(now, off).month), keys = slots(by, now, off), pre = { hour: 'uh:', day: 'ud:', month: 'um:' }[by];
  const out = await store.run([['ZCOUNT', 'live', now - LIVE_MS, '+inf'], ['SCARD', 'u'], ['HGETALL', 'play'], ['HGETALL', 'where'],
    ...keys.map((k) => ['PFCOUNT', pre + k]), ...months.map((m) => ['HGETALL', `h:${m}`])]);
  const blank = () => ({ T: 0, R: 0, S: 0, N: 0 }), at = new Map(keys.map((k) => [k, blank()])), all = blank(), today = blank();
  const heat = Array.from({ length: 7 }, () => Array(24).fill(0)), nowB = bucket(now, off), cut = now - 30 * 86400_000;
  months.forEach((m, i) => {
    for (const [f, v] of Object.entries(pairs(out[4 + keys.length + i]))) {
      const day = f.slice(0, 2), hour = f.slice(2, 4), t = f[4]; all[t] += v;
      const s = at.get(by === 'month' ? m : by === 'day' ? `${m}-${day}` : `${m}-${day}${hour}`); if (s) s[t] += v;
      if (m === nowB.month && day === nowB.day) today[t] += v;
      const ms = Date.parse(`${m}-${day}T${hour}:00:00Z`); if (t === 'T' && ms - off * 60_000 >= cut) heat[new Date(ms).getUTCDay()][Number(hour)] += v;
    }
  });
  const where = pairs(out[3]), group = (p) => Object.entries(where).filter(([k]) => k.startsWith(p)).map(([k, v]) => [k.slice(2), v]).sort((a, b) => b[1] - a[1]);
  const shape = (s) => ({ secs: s.T, runs: s.R, sessions: s.S, fresh: s.N });
  return { by, now, weak: creds(env).pass === 'admin', live: out[0], users: out[1], total: shape(all), today: shape(today), heat, play: pairs(out[2]),
    countries: group('c:'), platforms: group('p:'), browsers: group('b:'), series: keys.map((k, i) => ({ k, users: out[4 + i], ...shape(at.get(k)) })) };
}
