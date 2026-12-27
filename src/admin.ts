import { WORLDS, deviceName } from './worlds.ts';
interface Sum { secs: number; runs: number; sessions: number; fresh: number }
type Point = Sum & { k: string; users: number };
interface Stats { by: By; weak: boolean; now: number; live: number; users: number; total: Sum; today: Sum; heat: number[][]; play: Record<string, number>;
  countries: [string, number][]; platforms: [string, number][]; browsers: [string, number][]; series: Point[] }
type By = 'hour' | 'day' | 'month';
const $ = (id: string) => document.getElementById(id)!;
const el = (tag: string, text = '', cls = '') => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; };
const num = (n: number) => n.toLocaleString('en-IN');
const dur = (s: number) => (s < 60 ? `${Math.round(s)}s` : s < 3600 ? `${Math.floor(s / 60)}m ${Math.round(s % 60)}s` : `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`);
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const clock = (h: number) => `${h % 12 || 12} ${h < 12 ? 'am' : 'pm'}`;
const name = (k: string, by: By, long = false) => {
  const y = k.slice(0, 4), m = MON[Number(k.slice(5, 7)) - 1], d = Number(k.slice(8, 10)), h = Number(k.slice(10, 12));
  return by === 'month' ? (long ? `${m} ${y}` : m) : by === 'day' ? `${d} ${m}` : long ? `${d} ${m}, ${clock(h)} to ${clock((h + 1) % 24)}` : clock(h);
};
let by: By = 'day', data: Stats | null = null, asTable = false, seq = 0;

async function api(q: string, body?: object): Promise<Response> {
  return fetch(`/api/admin?q=${q}`, body ? { method: 'POST', body: JSON.stringify(body) } : undefined);
}
function gate(msg = '') { $('app').hidden = true; $('gate').hidden = false; $('err').textContent = msg; data = null; }

async function load() {
  const mine = ++seq;
  try {
    const r = await api(`stats&by=${by}`); if (mine !== seq) return;
    if (r.status === 401) return gate();
    const j = await r.json(); if (!r.ok) { if (!data) gate(j.error); else $('fresh').textContent = j.error; return; }
    data = j; $('gate').hidden = true; $('app').hidden = false; render();
  } catch { if (data) $('fresh').textContent = 'Offline. Showing the last numbers.'; else gate('Couldn’t reach the server. Check your connection.'); }
}
async function pulse() {
  if (document.hidden || !data) return;
  try { const r = await api('live'); if (r.ok) $('live').textContent = num((await r.json()).live); else if (r.status === 401) gate('Your session ended. Sign in again.'); } catch { /* next pulse */ }
}

// ---- tooltip, shared by hover and keyboard focus
const tip = $('tip');
function hint(e: Element, value: string, label: string) {
  const show = () => {
    tip.replaceChildren(el('b', value), el('span', label)); tip.hidden = false;
    const r = e.getBoundingClientRect(), t = tip.getBoundingClientRect(), x = Math.max(8, Math.min(innerWidth - t.width - 8, r.left + r.width / 2 - t.width / 2));
    tip.style.transform = `translate(${x}px,${r.top - t.height - 8 < 4 ? r.bottom + 8 : r.top - t.height - 8}px)`;
  };
  const hide = () => { tip.hidden = true; };
  e.addEventListener('pointerenter', show); e.addEventListener('pointerleave', hide); e.addEventListener('focus', show); e.addEventListener('blur', hide);
}
addEventListener('scroll', () => { tip.hidden = true; }, { passive: true });

const NS = 'http://www.w3.org/2000/svg';
const svg = (tag: string, a: Record<string, string | number>, text = '') => { const e = document.createElementNS(NS, tag); for (const k in a) e.setAttribute(k, String(a[k])); if (text) e.textContent = text; return e; };
/** Clean axis steps; time axes step in seconds, minutes or hours. */
function scale(max: number, time: boolean): number[] {
  const steps = time ? [10, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 10800, 18000, 36000, 72000, 180000, 360000, 720000, 1800000, 3600000] : [1, 2, 5, 10, 20, 50, 100, 200, 500, 1e3, 2e3, 5e3, 1e4, 2e4, 5e4, 1e5, 2e5, 5e5, 1e6];
  const s = steps.find((v) => max / v <= 4) ?? max / 4, n = Math.max(1, Math.ceil(max / s)); return Array.from({ length: n + 1 }, (_, i) => i * s);
}
const tickName = (v: number, time: boolean) => (!time ? num(v) : v === 0 ? '0' : v < 60 ? `${v}s` : v < 3600 ? `${v / 60}m` : `${v / 3600}h`);
function columns(box: HTMLElement, pts: Point[], get: (p: Point) => number, time: boolean, H: number) {
  const W = Math.max(260, box.clientWidth), L = 42, B = 24, T = 20, P = 16, vals = pts.map(get), max = Math.max(...vals);
  if (!max) { box.replaceChildren(el('p', 'Nothing yet in this period.', 'none')); return; }
  const ticks = scale(max, time), top = ticks.at(-1)!, y = (v: number) => T + (H - T - B) * (1 - v / top), band = (W - L - P) / pts.length, w = Math.min(24, band - 2), peak = vals.lastIndexOf(max);
  const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, height: H, role: 'group' });
  for (const t of ticks) s.append(svg('line', { x1: L, x2: W, y1: y(t), y2: y(t), stroke: '#2f2b55' }), svg('text', { x: L - 8, y: y(t) + 4, 'text-anchor': 'end' }, tickName(t, time)));
  const every = Math.ceil(52 / band), say = (v: number) => (time ? dur(v) : num(v));
  pts.forEach((p, i) => {
    const x = L + band * i + (band - w) / 2, v = vals[i], g = svg('g', { tabindex: 0, role: 'img', 'aria-label': `${name(p.k, by, true)}: ${say(v)}` });
    g.append(svg('rect', { class: 'hit', x: L + band * i, y: T, width: band, height: H - T - B }));
    if (v) { const h = Math.max(1.5, y(0) - y(v)), r = Math.min(4, w / 2, h); g.append(svg('path', { class: 'col', d: `M${x},${y(0)}v${-(h - r)}q0,${-r} ${r},${-r}h${w - 2 * r}q${r},0 ${r},${r}v${h - r}z` })); }
    if (i === peak) s.append(svg('text', { class: 'v', x: Math.min(W - 18, Math.max(L + 18, x + w / 2)), y: y(v) - 6, 'text-anchor': 'middle' }, say(v)));
    if ((pts.length - 1 - i) % every === 0) s.append(svg('text', { x: L + band * (i + 0.5), y: H - 6, 'text-anchor': 'middle' }, name(p.k, by)));
    hint(g, say(v), name(p.k, by, true)); s.append(g);
  });
  box.replaceChildren(s);
}
function table(head: string[], rows: string[][]) {
  const t = el('table'), h = el('tr'), wrap = el('div', '', 'scroll'); head.forEach((x) => h.append(el('th', x))); t.append(h);
  rows.forEach((r) => { const tr = el('tr'); r.forEach((x) => tr.append(el('td', x))); t.append(tr); }); wrap.append(t); return wrap;
}
function rows(box: HTMLElement, list: [string, number, string][]) {
  const max = Math.max(...list.map((x) => x[1]), 1), d = el('div', '', 'rows');
  if (!list.some((x) => x[1])) { box.replaceChildren(el('p', 'Nothing yet.', 'none')); return; }
  for (const [n, v, label] of list) { const r = el('div'), track = el('span'), i = el('i'); i.style.cssText = `display:block;width:${(v / max) * 100}%;min-width:${v ? 2 : 0}px`; track.append(i); r.append(el('span', n), track, el('b', label)); d.append(r); }
  box.replaceChildren(d);
}

function charts(s: Stats) {
  const box = $('charts');
  if (asTable) {
    const a = el('article'); a.append(el('h2', 'All numbers'), el('p', 'Newest first'));
    a.append(table(['When', 'Time spent', 'Players', 'New players', 'Visits', 'Runs'], [...s.series].reverse().map((p) => [name(p.k, s.by, true), dur(p.secs), num(p.users), num(p.fresh), num(p.sessions), num(p.runs)])));
    return box.replaceChildren(a);
  }
  const list: [string, string, (p: Point) => number, boolean, number][] = [
    ['Time spent', 'Total time everyone spent in the game', (p) => p.secs, true, 260], ['Players', 'Different people who opened the game', (p) => p.users, false, 190],
    ['New players', 'People seen for the first time', (p) => p.fresh, false, 190], ['Runs', 'Attempts finished or crashed', (p) => p.runs, false, 190], ['Visits', 'Times the game was opened', (p) => p.sessions, false, 190]];
  const holds = list.map(([t, d]) => { const a = el('article'), h = el('div'); a.append(el('h2', `${t} per ${s.by}`), el('p', d), h); return [a, h] as const; });
  box.replaceChildren(...holds.map((x) => x[0]));
  list.forEach(([, , get, time, h], i) => columns(holds[i][1], s.series, get, time, h));
}
function render() {
  const s = data!, t = s.total; by = s.by; $('weak').hidden = !s.weak;
  $('live').textContent = num(s.live);
  $('fresh').textContent = `Updated ${new Date(s.now).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
  const tiles: [string, string, string][] = [['Total players', num(s.users), `${num(s.today.fresh)} new today`], ['Total time spent', dur(t.secs), `${dur(s.today.secs)} today`],
    ['Runs', num(t.runs), `${num(s.today.runs)} today`], ['Visits', num(t.sessions), `${num(s.today.sessions)} today`],
    ['Time per player', dur(s.users ? t.secs / s.users : 0), 'on average'], ['Time per visit', dur(t.sessions ? t.secs / t.sessions : 0), 'on average'],
    ['Runs per visit', (t.sessions ? t.runs / t.sessions : 0).toFixed(1), 'on average'], ['Came back', `${t.sessions ? Math.round((1 - t.fresh / t.sessions) * 100) : 0}%`, 'of visits are returning']];
  $('tiles').replaceChildren(...tiles.map(([a, b, c]) => { const d = el('div'), v = el('dd', b); v.append(el('small', c)); d.append(el('dt', a), v); return d; }));
  document.querySelectorAll<HTMLElement>('[data-by]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.by === s.by)));
  $('span').textContent = { hour: 'Last 24 hours, India time', day: 'Last 30 days, India time', month: 'Last 12 months, India time' }[s.by];
  charts(s);
  // weekday by hour: one hue, darker to brighter
  const heat = el('div', '', 'heat'), top = Math.max(...s.heat.flat()); heat.append(el('span'));
  for (let h = 0; h < 24; h++) heat.append(el('span', h % 6 ? '' : clock(h).replace(' ', '')));
  for (const d of [1, 2, 3, 4, 5, 6, 0]) { heat.append(el('span', DAY[d])); s.heat[d].forEach((v, h) => { const c = el('i'); if (v) c.style.background = `color-mix(in oklab, #2fd158 ${Math.round(22 + 78 * (v / top))}%, #2a2650)`; c.tabIndex = -1; hint(c, dur(v), `${DAY[d]}, ${clock(h)}`); heat.append(c); }); }
  $('heat').replaceChildren(top ? heat : el('p', 'Nothing yet.', 'none'));
  const runs = new Map<number, [number, number]>(), ends = Array<number>(10).fill(0);
  for (const [k, v] of Object.entries(s.play)) { const [d, e] = k.split(':'), r = runs.get(+d) || [0, 0]; r[0] += v; if (e === 'W') r[1] += v; else ends[+e] += v; runs.set(+d, r); }
  const last = Math.max(WORLDS.length - 1, ...runs.keys());
  rows($('play'), Array.from({ length: Math.min(last + 1, 30) }, (_, d) => { const [n, w] = runs.get(d) || [0, 0]; return [deviceName(d), n, n ? `${num(n)} (${Math.round((w / n) * 100)}% charged)` : '0']; }));
  rows($('ends'), ends.map((v, i) => [`${i * 10} to ${i * 10 + 9}%`, v, num(v)]));
  const region = new Intl.DisplayNames(['en'], { type: 'region' }), land = (c: string) => { try { return c === '??' ? 'Unknown' : region.of(c) || c; } catch { return c; } };
  rows($('countries'), s.countries.slice(0, 10).map(([c, v]) => [land(c), v, num(v)]));
  const tech = $('tech'), a = el('div'), b = el('div'); b.style.marginTop = '22px'; rows(a, s.platforms.map(([n, v]) => [n, v, num(v)])); if (s.browsers.length) rows(b, s.browsers.map(([n, v]) => [n, v, num(v)])); tech.replaceChildren(a, b);
}

$('login').addEventListener('submit', async (e) => {
  e.preventDefault(); const f = new FormData(e.target as HTMLFormElement); $('err').textContent = '';
  try {
    const r = await api('login', { user: f.get('user'), pass: f.get('pass') }), j = await r.json();
    if (!r.ok) { $('err').textContent = j.error; return; }
    (e.target as HTMLFormElement).reset(); await load();
  } catch { $('err').textContent = 'Couldn’t reach the server. Check your connection.'; }
});
$('out').onclick = async () => { await api('logout', {}); gate(); };
document.querySelectorAll<HTMLElement>('[data-by]').forEach((b) => { b.onclick = () => { by = b.dataset.by as By; void load(); }; });
$('table').onclick = () => { asTable = !asTable; $('table').textContent = asTable ? 'Show as charts' : 'Show as table'; $('table').setAttribute('aria-pressed', String(asTable)); if (data) charts(data); };
let rt = 0; addEventListener('resize', () => { clearTimeout(rt); rt = window.setTimeout(() => { if (data) charts(data); }, 120); });
setInterval(pulse, 10_000); setInterval(() => { if (!document.hidden && data) void load(); }, 60_000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && data) void load(); });
void load();
