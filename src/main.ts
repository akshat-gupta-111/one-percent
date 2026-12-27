import { Sim } from './sim.ts';
import { LEVELS, Renderer } from './gl.ts';
import { View } from './view.ts';
import { Audio } from './audio.ts';
import { WORLDS, deviceName, world } from './worlds.ts';
import { quip } from './copy.ts';
import * as track from './stats.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const KEY = 'one-percent';
interface Save { open: number; pick: number; best: Record<string, number>; muted: boolean; runs: number; tries: Record<string, number[]> }
const save: Save = { open: 0, pick: 0, best: {}, muted: false, runs: 0, tries: {} };
try { Object.assign(save, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { /* private mode or damaged save */ }
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* still playable */ } };

const sim = new Sim(), audio = new Audio();
audio.muted = save.muted;
let view: View, renderer: Renderer;
let screen: 'title' | 'run' | 'over' | 'paused' = 'title';
const fill = $('fill'), flash = $('flash'), calls = $('calls');
const touch = matchMedia('(pointer: coarse)').matches;
let session = 0, diedAt = 0, slow = 1, prevBest = 0, shown = '', shownFill = -1, hot = false, carry = 0, overTimer = 0, passed = false, close = false;

function setScreen(s: typeof screen) { screen = s; document.body.dataset.screen = s; }
function paint(d: number) {
  document.querySelector('meta[name=theme-color]')!.setAttribute('content', world(d).sky.sea);
  const css = document.documentElement.style; css.setProperty('--bg', world(d).sky.sea); css.setProperty('--bg2', world(d).sky.sea);
  $('clock').textContent = world(d).sky.time;
  view.setWorld(d); $('device').textContent = deviceName(d);
  const b = save.best[d] || 0; $('best').textContent = b >= 100 ? 'Charged before' : b > 1 ? `Best ${b}%` : '';
}
function setNum(t: string, bump = false) { if (t !== shown || bump) { shown = t; view.setNum(t, bump, hot); } }
// Pooled callouts: four elements, transform and opacity only.
const pool = Array.from({ length: 4 }, () => calls.appendChild(document.createElement('div'))); let pi = 0;
function call(text: string, big = false) {
  const e = pool[pi++ % pool.length]; e.textContent = text;
  const k = big ? 1.3 : 1;
  e.animate([{ opacity: 0, transform: `translate(-50%,18px) scale(${0.6 * k})` }, { opacity: 1, transform: `translate(-50%,0) scale(${1.08 * k})`, offset: 0.16 },
    { opacity: 1, transform: `translate(-50%,-4px) scale(${k})`, offset: 0.6 }, { opacity: 0, transform: `translate(-50%,-30px) scale(${k})` }], { duration: big ? 1500 : 800, easing: 'ease-out' });
}
const buzz = (p: number | number[]) => { if (touch) navigator.vibrate?.(p); };
function doFlash(o: number, ms: number) { flash.animate([{ opacity: view.reduced ? o * 0.3 : o }, { opacity: 0 }], { duration: ms, easing: 'ease-out' }); }

function begin(d = save.pick) {
  if (d !== save.pick) carry = 0; // the head start belongs to the device you lost
  clearTimeout(overTimer); audio.unlock();
  save.pick = d; save.runs++; session++; store();
  prevBest = save.best[d] || 0; slow = 1; drag = 0; ptr = -1; passed = close = false;
  sim.start(d, (Math.random() * 2 ** 32) >>> 0, carry); carry = 0; sim.events.length = 0;
  view.revive(); paint(d); audio.play(d, world(d).root); setScreen('run'); setNum('1%', true);
  (document.activeElement as HTMLElement | null)?.blur();
  if (save.runs <= 3) call(touch ? 'Drag to spin' : 'Drag or use ← →', false);
}
function home() { sim.idle(); view.revive(); audio.stop(); paint(save.pick); setNum('1%'); devices(); setScreen('title'); }
function devices() {
  document.querySelectorAll('[data-devices]').forEach((nav) => {
    nav.replaceChildren();
    const last = Math.max(WORLDS.length, save.open + 2);
    for (let d = Math.max(0, save.open - 12); d < last; d++) {
      if (d > save.open + 1) break; // show one locked device ahead: a visible next goal
      const b = document.createElement('button');
      b.textContent = deviceName(d); b.disabled = d > save.open;
      if (d === save.pick) b.setAttribute('aria-current', 'true');
      b.onclick = () => { if (screen === 'title') { save.pick = d; store(); paint(d); devices(); } else begin(d); };
      nav.append(b);
    }
    nav.querySelector('[aria-current]')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  });
}

let power: { level: number; charging: boolean } | null = null;
(navigator as unknown as { getBattery?: () => Promise<{ level: number; charging: boolean }> }).getBattery?.().then((b) => { power = b; }, () => {});
function note(): string {
  if (session === 25) return 'That’s 25 runs. Drink some water. The cable will wait.';
  if (!power || power.level === 1 && power.charging) return '';
  const l = Math.round(power.level * 100), it = touch ? 'phone' : 'computer';
  if (l <= 20 && !power.charging) return `Your actual ${it} is at ${l}%. Go plug that one in.`;
  return session === 2 || session % 7 === 0 ? `Your actual ${it} is at ${l}%${power.charging ? ' and charging. Show-off.' : '. Just so you know.'}` : '';
}
function keepBest() { const d = sim.device, p = Math.floor(sim.pct); if (p > (save.best[d] || 0)) { save.best[d] = p; store(); } }
function over() {
  const d = sim.device, p = Math.floor(sim.pct), w = world(d), lap = deviceName(d).slice(w.name.length);
  keepBest(); track.run(d, p);
  // Losing is never wasted: the further you got, the more fast charge you restart with.
  carry = Math.min(0.9, 0.2 + p * 0.0075);
  const tries = ((save.tries[d] ||= []).push(p), save.tries[d] = save.tries[d].slice(-10));
  save.pick = d; store();
  $('boost').textContent = `Next run starts with ${Math.round(carry * 100)}% of a fast charge.`;
  const top = Math.max(...tries), chart = $('tries');
  chart.replaceChildren(...tries.map((v, i) => { const e = document.createElement('i'); e.style.setProperty('--h', String(Math.max(0.08, v / Math.max(top, 25)))); if (v === top) e.className = 'peak'; else if (i === tries.length - 1) e.className = 'now'; return e; }));
  chart.hidden = tries.length < 2; chart.setAttribute('aria-label', `Your last ${tries.length} tries: ${tries.join('%, ')}%`);
  $('deadline').textContent = `${w.name}${lap}${w.dead.slice(w.name.length)} at ${p}%`;
  const off = prevBest - p;
  $('quip').textContent = prevBest > 1 && prevBest < 100 && p > prevBest ? `New best. That’s ${p - prevBest}% past your old one.`
    : p >= 88 ? `${100 - p}% short. ${quip(d, p)}` : off > 0 && off <= 8 && prevBest < 100 ? `${off}% off your best. ${quip(d, p)}` : quip(d, p);
  $('note').textContent = note();
  const g = $('gfill'), b = $('gbest'), best = save.best[d] || 0;
  g.className = p <= 20 ? 'low' : '';
  $('gauge').setAttribute('aria-label', `Reached ${p}%. Best ${best}%.`);
  b.style.transform = `translateX(${Math.min(98, best)}%)`; b.style.visibility = prevBest > p ? 'visible' : 'hidden';
  devices(); setScreen('over');
  g.animate([{ transform: 'scaleX(0)' }, { transform: `scaleX(${p / 100})` }], { duration: 500, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'forwards' });
}

function handle() {
  for (const e of sim.events) switch (e.t) {
    case 'cell': audio.cell(e.n); view.cell(); break;
    case 'close': audio.close(e.chain); view.close(e.side, e.chain); call(e.chain > 1 ? `Close call ×${e.chain}` : 'Close call'); setNum(shown, true); buzz(8); break;
    case 'smash': audio.smash(); view.smash(e.w, sim); setNum(shown, true); buzz(20); break;
    case 'surge': audio.surge(); view.surge(); call('Fast charge', true); doFlash(0.35, 300); buzz([15, 30, 15]); break;
    case 'surgeEnd': break;
    case 'full': {
      audio.full(); view.full(); setNum('100%', true); call('Fully charged', true); doFlash(0.7, 500); buzz([20, 40, 60]);
      track.run(e.device, 100); save.best[e.device] = 100; save.open = Math.max(save.open, e.device + 1); save.pick = e.device + 1; store();
      setTimeout(() => { if (sim.phase === 'charged') { paint(sim.device + 1); audio.play(sim.device + 1, world(sim.device + 1).root); call(`Next: ${deviceName(sim.device + 1)}, ${world(sim.device + 1).sky.time}`); } }, 1100);
      break;
    }
    case 'next': prevBest = save.best[e.device] || 0; passed = close = false; setNum('1%', true); if (sim.bonus > 1) call(`${sim.bonus} in a row`); break;
    case 'die':
      audio.die(); view.die(e.w, sim); doFlash(0.8, 260); buzz(90); slow = 0.1; diedAt = performance.now();
      overTimer = window.setTimeout(over, 950); break;
  }
  sim.events.length = 0;
}

// ---- input
let drag = 0, ptr = -1, px = 0; const keys = new Set<string>();
const L = ['ArrowLeft', 'KeyA'], R = ['ArrowRight', 'KeyD'];
let bot: ((s: Sim) => number) | null = null;
const steer = () => (bot ? bot(sim) : (R.some((k) => keys.has(k)) ? 1 : 0) - (L.some((k) => keys.has(k)) ? 1 : 0));
addEventListener('pointerdown', (e) => {
  if ((e.target as Element).closest('button,nav')) return;
  if (screen === 'run') { if (ptr !== -1) return; ptr = e.pointerId; px = e.clientX; }
  else if (sim.phase === 'dead' && screen === 'over' && performance.now() - diedAt > 900) { begin(); ptr = e.pointerId; px = e.clientX; }
});
addEventListener('pointermove', (e) => {
  if (e.pointerId !== ptr || screen !== 'run') return;
  drag += ((e.clientX - px) * 5) / Math.min(innerWidth, 620); px = e.clientX;
});
const lift = (e: PointerEvent) => { if (e.pointerId === ptr) ptr = -1; };
addEventListener('pointerup', lift); addEventListener('pointercancel', lift);
addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (L.includes(e.code) || R.includes(e.code)) {
    if (screen === 'run') e.preventDefault();
    keys.add(e.code); return;
  }
  if (e.repeat) return;
  if (e.code === 'Escape' || e.code === 'KeyP') { if (screen === 'run') pause(); else if (screen === 'paused') resume(); }
  if (e.code === 'KeyM') toggleMute();
  const onButton = (document.activeElement as Element | null)?.closest('button');
  if ((e.code === 'Space' || e.code === 'Enter') && !onButton) {
    e.preventDefault();
    if (screen === 'title' || screen === 'over') begin(); else if (screen === 'run' && sim.phase === 'dead' && performance.now() - diedAt > 250) { over(); begin(); } // no need to wait for the wreck
    else if (screen === 'paused') resume();
  }
});
addEventListener('keyup', (e) => keys.delete(e.code));
function pause() { if (screen !== 'run' || sim.phase === 'dead') return; setScreen('paused'); audio.suspend(); keys.clear(); ptr = -1; }
function resume() { if (screen !== 'paused') return; setScreen('run'); audio.resume(); last = 0; slow = Math.min(slow, 0.12); } // time eases back in
addEventListener('blur', () => { keys.clear(); if (!bot) pause(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) { pause(); audio.suspend(); } else if (screen !== 'paused') audio.resume(); });
function toggleMute() { save.muted = !save.muted; audio.setMuted(save.muted); $('mute').setAttribute('aria-pressed', String(save.muted)); store(); }

$('play').onclick = () => begin(); $('retry').onclick = () => begin();
$('mute').onclick = (e) => { toggleMute(); if (e.detail) $('mute').blur(); }; $('pause').onclick = pause; $('resume').onclick = resume;
$('quit').onclick = () => { if (sim.phase === 'run') keepBest(); audio.resume(); home(); };
$('share').onclick = async () => {
  const text = `${$('deadline').textContent}. Can you keep yours alive?`, url = location.origin + '/';
  try {
    if (navigator.share && touch) await navigator.share({ text, url });
    else { await navigator.clipboard.writeText(`${text} ${url}`); $('share').textContent = 'Copied'; setTimeout(() => ($('share').textContent = 'Share'), 1600); }
  } catch { /* closed the share sheet */ }
};

// ---- loop: per-frame state lives in plain objects; the DOM is touched only when a value changes
let last = 0, acc = 0, frames = 0, redraw = false, before = 0, from = 0, locked = false;
const stats = { fps: 0, worst: 0, js: 0 };
function frame(now: number) {
  requestAnimationFrame(frame);
  const raw = last ? (now - last) / 1000 : 1 / 60; last = now;
  const t0 = performance.now();
  if (screen === 'paused') { if (redraw) { redraw = false; view.draw(sim, 0); } return; }
  const dt = Math.min(0.05, raw) * slow;
  if (slow < 1) slow = Math.min(1, slow + raw * (slow < 0.3 ? 0.8 : 2.4));
  const n = Math.max(1, Math.ceil(dt * 120)), st = steer();
  for (let i = 0; i < n; i++) { sim.step(dt / n, st, i ? 0 : drag); if (!i) drag = 0; }
  if (sim.events.length) handle();
  if (screen === 'run') {
    if (sim.phase === 'run') {
      const p = Math.floor(sim.pct); setNum(`${p}%`);
      if (!passed && prevBest > 5 && prevBest < 100 && p > prevBest) { passed = true; call('New best'); setNum(shown, true); audio.full(); }
      if (!close && p >= 90) { close = true; call('10% to go'); }
    }
    const h = sim.surge > 0 || sim.phase === 'charged';
    if (h !== hot) { hot = h; view.setNum(shown, false, h); }
    const f = Math.round((sim.surge > 0 ? sim.surge / 4.2 : sim.meter) * 100) / 100;
    if (f !== shownFill) { shownFill = f; fill.style.transform = `scaleX(${f})`; }
    audio.tick(sim.pct, sim.surge > 0);
  } else if (hot) { hot = false; view.setNum(shown, false, false); }
  view.draw(sim, dt);
  // If a device can't hold 50 fps, lower resolution instead of dropping frames.
  stats.js = stats.js * 0.95 + (performance.now() - t0) * 0.05;
  if (raw < 0.2) { acc += raw; frames++; stats.worst = Math.max(stats.worst, raw); }
  if (frames >= 60) {
    stats.fps = frames / acc;
    const lv = renderer.level;
    if (!locked && lv - from >= 2 && stats.fps < before * 1.08) { // two cuts, no gain: the rate is capped (low power mode), so give the looks back
      renderer.level = from; renderer.resize(); locked = true;
    } else if (!locked && stats.fps < 50 && lv < LEVELS.length - 1) {
      if (lv === from || stats.fps >= before * 1.08) { from = lv; before = stats.fps; }
      renderer.level++; renderer.resize();
    }
    frames = acc = 0;
  }
}

try {
  renderer = new Renderer($<HTMLCanvasElement>('c')); view = new View(renderer);
  renderer.resize(); void document.fonts.load('99px Bagel', '0123456789%').then(() => renderer.glyphs()); addEventListener('resize', () => { renderer.resize(); redraw = true; });
  $('mute').setAttribute('aria-pressed', String(save.muted));
  if (!touch) $('how').textContent = 'Spin around the cable with the arrow keys or by dragging. Dodge the red, grab the green, get to 100%.';
  save.pick = Math.min(save.pick, save.open); home();
  requestAnimationFrame(frame);
  track.start(() => screen === 'run');
  const q = new URLSearchParams(location.search); // ?bot plays itself, for testing
  if (q.has('bot')) void import('./bot.ts').then((m) => { bot = m.botSteer; Object.assign(window, { game: { sim, stats, renderer, view, begin, save } }); });
} catch (e) {
  console.error(e);
  $('title').innerHTML = '<h1>This browser can’t draw 3D</h1><p>The game needs WebGL 2. Try the latest Chrome, Safari, Firefox or Edge.</p>';
}
