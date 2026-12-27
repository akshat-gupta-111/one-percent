// Pure game logic: no DOM, no WebGL. Deterministic for a given seed + input.
export const TAU = Math.PI * 2;
export const DEVICE_COUNT = 9;
export const PLAYER_HALF = 0.2; // forgiving: smaller than the body looks
const CLOSE = 0.34;
export const KEY_TURN = 4.6; // rad/s with a key held
const MAX_TURN = 11; // rad/s ceiling for drag input

export interface Wall {
  d: number; depth: number; base: number; arc: number;
  spin: number; osc: number; // both settle to zero on arrival, so `base` is always what you face
  margin: number; done: boolean; smashed: boolean;
}
export interface Cell { d: number; a: number; taken: boolean }
export type Ev =
  | { t: 'cell'; a: number; n: number }
  | { t: 'close'; chain: number; side: number }
  | { t: 'smash'; a: number; w: Wall }
  | { t: 'surge' } | { t: 'surgeEnd' }
  | { t: 'die'; w: Wall }
  | { t: 'full'; device: number } | { t: 'next'; device: number };

export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let x = Math.imul(s ^ (s >>> 15), 1 | s);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}
export const angDiff = (a: number, b: number) => {
  const d = (((a - b) % TAU) + TAU + Math.PI) % TAU;
  return d - Math.PI;
};
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export type Phase = 'idle' | 'run' | 'charged' | 'dead';

export class Sim {
  phase: Phase = 'idle';
  device = 0;
  pct = 1;
  dist = 0;
  speed = 8;
  angle = 0;
  target = 0;
  vel = 0;
  keyVel = 0;
  meter = 0;
  surge = 0;
  grace = 0;
  chain = 0;
  chainT = 0;
  streak = 0;
  streakT = 0;
  bonus = 0; // devices finished without dying this run
  timer = 0;
  walls: Wall[] = [];
  cells: Cell[] = [];
  events: Ev[] = [];
  private rand = rng(1);
  private cursor = 0;
  private path = 0;
  private last = -1;

  /** carry: how much of a fast charge survives from the last run (0..1). */
  start(device: number, seed: number, carry = 0) {
    this.rand = rng(seed);
    this.device = device;
    this.pct = 1;
    this.angle = this.target = angDiff(this.angle, 0);
    this.vel = this.keyVel = this.meter = this.surge = this.chain = this.chainT = 0;
    this.streak = this.streakT = this.bonus = this.timer = 0;
    this.grace = 0; this.meter = clamp(carry, 0, 0.95);
    this.speed = this.cruise();
    this.phase = 'run';
    this.clearTrack(1.5);
  }
  idle() {
    this.phase = 'idle';
    this.walls.length = this.cells.length = 0;
    this.surge = this.meter = 0;
  }
  difficulty() { return clamp(this.device * 0.095 + this.pct * 0.0016, 0, 0.82); }
  cruise() { return Math.min(48, 23 + this.device * 2.1 + this.pct * 0.08); }
  wallAngle(w: Wall) {
    const rel = Math.max(0, w.d - this.dist);
    return w.base + w.spin * rel + (w.osc ? w.osc * Math.sin(rel * 0.13) : 0);
  }
  private clearTrack(sec: number) {
    this.walls.length = this.cells.length = 0;
    this.cursor = this.dist + this.speed * sec;
    this.path = this.angle;
    this.last = -1;
  }

  private wall(d: number, base: number, arc: number, depth = 0.9, spin = 0, osc = 0) {
    this.walls.push({ d, base, arc, depth, spin, osc, margin: 9, done: false, smashed: false });
  }
  private trail(d0: number, a0: number, d1: number, a1: number) {
    const n = Math.floor((d1 - d0 - 3) / 2.6);
    for (let i = 0; i < n; i++) {
      const d = d0 + 3 + i * 2.6;
      const k = clamp((d - d0) / ((d1 - d0) * 0.8), 0, 1);
      this.cells.push({ d, a: a0 + (a1 - a0) * k * k * (3 - 2 * k), taken: false });
    }
  }
  private generate() {
    const r = this.rand;
    while (this.cursor < this.dist + 170) {
      const df = this.difficulty();
      const v = this.cruise();
      const gap = v * (1.02 - 0.42 * df + r() * 0.25);
      const from = this.cursor, p = this.path;
      const d = from + gap;
      const dir = r() < 0.5 ? -1 : 1;
      const reach = KEY_TURN * (gap / v) * 0.55; // always leaves slack for reaction time
      const max = this.device === 0 && this.pct < 12 ? 1 : Math.min(5, 2 + this.device); // ease the first few in
      let kind = Math.floor(r() * (max + 1));
      if (kind === this.last) kind = Math.floor(r() * (max + 1));
      this.last = kind;
      let np = p, end = d;
      const spin = this.device >= 1 && r() < 0.35 + df * 0.3 ? dir * (0.02 + 0.03 * df) : 0;
      if (kind === 0) { // one notification right in your lane
        const arc = 1.5 + r() * 0.9;
        np = p + dir * Math.min(arc / 2 + 0.42, reach);
        this.wall(d, np - dir * (arc / 2 + 0.42), arc, 0.9, spin);
      } else if (kind === 1) { // pair
        const arc = 1.3 + 0.5 * df;
        np = p + dir * Math.min(1.57, reach);
        this.wall(d, np + 1.57, arc, 0.9, spin);
        this.wall(d, np - 1.57, arc, 0.9, spin);
      } else if (kind === 2) { // ring with one gap
        const g = 2.5 - 0.95 * df;
        np = p + dir * reach * (0.35 + 0.6 * r());
        this.wall(d, np + Math.PI, TAU - g, 0.9, spin);
      } else if (kind === 3) { // sweeping arc
        const arc = 2.4 + df;
        np = p + dir * reach * 0.7;
        this.wall(d, np + Math.PI, arc, 0.9, 0, dir * (0.7 + 0.5 * df));
      } else if (kind === 4) { // staircase
        const n = 4 + Math.floor(r() * 3), sp = v * (0.42 - 0.1 * df);
        const turn = KEY_TURN * (sp / v) * 0.42;
        let a = p + dir * reach * 0.3, z = d;
        this.trail(from, p, d, a);
        for (let i = 0; i < n; i++) {
          this.wall(z, a + Math.PI, TAU - (2.5 - 0.6 * df), 0.7);
          if (i < n - 1) { a += dir * turn; z += sp; this.cells.push({ d: z - sp / 2, a: a - dir * turn / 2, taken: false }); }
        }
        np = a; end = z;
      } else { // long rails
        const depth = v * 0.55;
        np = p + dir * reach * 0.6;
        this.wall(d + depth / 2, np + 1.35, 1.1, depth);
        this.wall(d + depth / 2, np - 1.35, 1.1, depth);
        for (let z = d + 1; z < d + depth; z += 2.6) this.cells.push({ d: z, a: np, taken: false });
        end = d + depth;
      }
      if (kind !== 4) this.trail(from, p, d, np);
      this.cursor = end;
      this.path = np;
    }
  }

  private gain(v: number) {
    if (this.phase !== 'run') return;
    this.pct = Math.min(100, this.pct + v / (1 + Math.min(this.device, 10) * 0.09));
  }
  private fill(v: number) { if (this.surge <= 0) this.meter = Math.min(1, this.meter + v); }

  /** steer: -1..1 from keys. drag: radians moved since the last step. */
  step(dt: number, steer: number, drag: number) {
    const live = this.phase === 'run' || this.phase === 'charged';
    if (live) {
      this.keyVel += (steer * KEY_TURN - this.keyVel) * Math.min(1, dt * 22);
      this.target += this.keyVel * dt + drag;
      const want = (this.target - this.angle) * Math.min(1, dt * 30);
      const move = clamp(want, -MAX_TURN * dt, MAX_TURN * dt);
      this.angle += move;
      this.vel += (move / dt - this.vel) * Math.min(1, dt * 18);
    } else this.vel *= Math.exp(-dt * 6);

    const goal = this.phase === 'dead' ? 0 : this.phase === 'idle' ? 8
      : this.cruise() * (this.surge > 0 ? 1.5 : this.phase === 'charged' ? 1.7 : 1);
    this.speed += (goal - this.speed) * Math.min(1, dt * (this.phase === 'dead' ? 16 : 3.5));
    this.dist += this.speed * dt;
    if (!live) return;

    if (this.phase === 'charged') {
      this.timer -= dt;
      if (this.timer <= 0) {
        this.device++; this.pct = 1; this.phase = 'run';
        this.clearTrack(1.1);
        this.events.push({ t: 'next', device: this.device });
      }
      return;
    }

    this.generate();
    this.gain(0.6 * dt);
    if (this.chainT > 0 && (this.chainT -= dt) <= 0) this.chain = 0;
    if (this.streakT > 0 && (this.streakT -= dt) <= 0) this.streak = 0;
    if (this.grace > 0) this.grace -= dt;
    if (this.surge > 0 && (this.surge -= dt) <= 0) {
      this.surge = 0; this.grace = 0.9; this.events.push({ t: 'surgeEnd' });
    }

    const magnet = this.surge > 0 ? 1.1 : 0.42;
    for (const c of this.cells) {
      if (c.taken) continue;
      const rel = c.d - this.dist;
      if (rel > 1) continue;
      if (rel > -1 && Math.abs(angDiff(c.a, this.angle)) < magnet) {
        c.taken = true;
        this.streak++; this.streakT = 0.9;
        this.gain(0.62); this.fill(0.026);
        this.events.push({ t: 'cell', a: c.a, n: this.streak });
      }
    }

    for (const w of this.walls) {
      if (w.done) continue;
      const rel = w.d - this.dist, h = w.depth / 2;
      if (rel - h > 0.4) continue;
      const diff = angDiff(this.angle, this.wallAngle(w));
      if (rel + h > -0.4) {
        const m = Math.abs(diff) - w.arc / 2;
        if (m < PLAYER_HALF) {
          if (this.surge > 0 || this.grace > 0 || this.pct >= 100) {
            w.done = w.smashed = true; this.gain(1.1);
            this.events.push({ t: 'smash', a: this.angle, w });
            continue;
          }
          this.phase = 'dead'; this.chain = 0;
          this.events.push({ t: 'die', w });
          return;
        }
        w.margin = Math.min(w.margin, m);
      } else {
        w.done = true;
        if (w.margin < PLAYER_HALF + CLOSE && this.surge <= 0) {
          this.chain = Math.min(9, this.chain + 1); this.chainT = 4;
          this.gain(0.9 + 0.35 * this.chain); this.fill(0.09);
          this.events.push({ t: 'close', chain: this.chain, side: diff > 0 ? -1 : 1 });
        }
      }
    }
    if (this.meter >= 1) { this.meter = 0; this.surge = 4.2; this.events.push({ t: 'surge' }); }
    while (this.walls.length && this.walls[0].d + this.walls[0].depth < this.dist - 12) this.walls.shift();
    while (this.cells.length && this.cells[0].d < this.dist - 8) this.cells.shift();

    if (this.pct >= 100) {
      this.phase = 'charged'; this.timer = 2.4; this.bonus++;
      this.surge = 0; this.meter = 0; this.walls.length = this.cells.length = 0;
      this.events.push({ t: 'full', device: this.device });
    }
  }
}
