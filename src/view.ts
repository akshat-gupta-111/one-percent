// Turns simulation state into instances, camera and particles. No allocation per frame in the hot paths.
import { Sim, angDiff } from './sim.ts';
import { CABLE_R, Q0, Renderer, type Frame, type Quat } from './gl.ts';
import { CHARGE, DANGER, hex, world, type RGB, type World } from './worlds.ts';

const WHITE = hex('#ffffff'), BLACK = hex('#17132b'), DEEP = hex('#1d8f3d');
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const damp = (r: number, dt: number) => 1 - Math.exp(-r * dt);
const euler = (q: Quat, x: number, y: number, z: number) => {
  const cx = Math.cos(x / 2), sx = Math.sin(x / 2), cy = Math.cos(y / 2), sy = Math.sin(y / 2), cz = Math.cos(z / 2), sz = Math.sin(z / 2);
  q.x = sx * cy * cz + cx * sy * sz; q.y = cx * sy * cz - sx * cy * sz;
  q.z = cx * cy * sz + sx * sy * cz; q.w = cx * cy * cz - sx * sy * sz; return q;
};
const P = 180, FLOAT = 16, LINES = 26;

export class View {
  r: Renderer; reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private f: Frame = { eye: [2, 2.4, -5], look: [0, 1.6, 0], fov: 1, up: 0, bend: [0, 0], roll: 0, pulse: 0, scroll: 0, shade: 1,
    sky: [1, 1, 1], c1: [1, 1, 1], c2: [1, 1, 1] };
  private body: RGB = [0, 0, 0]; private prong: RGB = [0, 0, 0];
  private w: World = world(0);
  private px = new Float32Array(P * 8); private pc: RGB[] = Array(P).fill(WHITE); private pi = 0;
  private fl = Array.from({ length: FLOAT }, (_, i) => ({ a: i * 2.4, r: 9 + (i * 5.3) % 13, z: -20 - i * 11, s: 0.8 + (i * 0.37) % 0.9, w: 0.3 + (i * 0.61) % 0.7 }));
  private ln = Array.from({ length: LINES }, (_, i) => ({ a: i * 1.9, r: 3.4 + (i * 1.7) % 6, z: -i * 5.5 }));
  private tail = new Float32Array(48); private th = 0; private tt = 0;
  private shake = 0; private squash = 0; private t = 0; private kick = 0; private dead = 0; private blinkAt = 2;
  private fx = [0, 0, 0]; private fv = [0, 0, 0]; private spin = 0; private first = true; private green = 0;
  private q1: Quat = { ...Q0 }; private q2: Quat = { ...Q0 };

  constructor(r: Renderer) { this.r = r; this.setWorld(0, true); }

  setWorld(d: number, now = false) {
    this.w = world(d);
    if (now) this.colors(1);
  }
  private colors(k: number) {
    const f = this.f, w = this.w;
    const mix = (a: RGB, b: RGB) => { for (let i = 0; i < 3; i++) a[i] = lerp(a[i], b[i], k); };
    mix(f.sky, w.sky); mix(f.c1, w.cable); mix(f.c2, w.cable2); mix(this.body, w.body); mix(this.prong, w.prong);
  }
  private spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, c: RGB) {
    const o = this.pi * 8, p = this.px; this.pc[this.pi] = c; this.pi = (this.pi + 1) % P;
    p[o] = x; p[o + 1] = y; p[o + 2] = z; p[o + 3] = vx; p[o + 4] = vy; p[o + 5] = vz; p[o + 6] = life; p[o + 7] = size;
  }
  burst(n: number, c: RGB, power: number, side = 0, size = 0.2) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, s = power * (0.4 + Math.random());
      this.spawn(side * 0.7, CABLE_R + 0.7, -0.4, Math.cos(a) * s + side * power, Math.abs(Math.sin(a)) * s + 1, (Math.random() - 0.7) * s * 1.6,
        0.35 + Math.random() * 0.45, size * (0.5 + Math.random()), c);
    }
  }
  cell() { this.squash = 1; this.burst(4, CHARGE, 3.2, 0, 0.13); }
  close(side: number, chain: number) { this.burst(6 + chain, WHITE, 5, side, 0.12); this.kick = Math.max(this.kick, 0.35); }
  smash() { this.shake = 0.5; this.kick = 1; this.burst(16, DANGER, 9, 0, 0.42); this.burst(5, WHITE, 8, 0, 0.2); }
  surge() { this.kick = 1.6; this.burst(26, CHARGE, 9, 0, 0.24); }
  full() { this.kick = 2; for (let i = 0; i < 3; i++) this.burst(22, [CHARGE, WHITE, this.w.prop[1]][i], 11, 0, 0.32); }
  die() {
    this.dead = 0.001; this.shake = 1; this.burst(18, DANGER, 8, 0, 0.34); this.burst(14, WHITE, 7, 0, 0.2);
    this.fx = [0, 0, 0]; this.fv = [(Math.random() < 0.5 ? -1 : 1) * 2.1, 8.5, 5]; this.spin = 0;
  }
  revive() { this.dead = 0; this.kick = 0.8; this.px.fill(0); }

  draw(s: Sim, dt: number) {
    const f = this.f, box = this.r.box, arc = this.r.arc;
    this.t += dt; const t = this.t;
    this.colors(this.first ? 1 : damp(4, dt));
    const surging = s.surge > 0 || s.phase === 'charged';
    this.green = lerp(this.green, surging ? 1 : 0, damp(9, dt));
    const roll = -s.angle;
    f.roll = roll; f.scroll = s.dist % 1452; f.pulse = (s.dist * 1.6) % 46;
    f.shade = this.dead ? Math.max(0, 1 - this.dead * 3) : 1;

    // ---- track
    for (const w of s.walls) {
      const z = s.dist - w.d;
      if (z > 14 || z < -150 || w.smashed) continue;
      const a = s.wallAngle(w), h = 1.35, up = CABLE_R + h / 2 - 0.12;
      arc.put(a, up, z, 1, w.arc * 1.9, h, w.depth, 0.2, DANGER, 0.12, Q0, 0);
      // white "!" badges so danger reads by shape as well as colour
      const n = Math.max(1, Math.round(w.arc / 1.25)), face = z + w.depth / 2;
      for (let i = 0; i < n; i++) {
        const b = a + ((i + 0.5) / n - 0.5) * w.arc;
        box.put(b, up + 0.17, face, 0, 0.19, 0.52, 0.12, 0.06, WHITE, 0.5, Q0, 0);
        box.put(b, up - 0.27, face, 0, 0.2, 0.2, 0.12, 0.06, WHITE, 0.5, Q0, 0);
      }
    }
    for (const c of s.cells) {
      if (c.taken) continue;
      const z = s.dist - c.d; if (z > 8 || z < -120) continue;
      const q = euler(this.q1, 0.35, t * 3 + c.d, 0.35), y = CABLE_R + 0.52;
      box.put(c.a, y, z, 0, 0.36, 0.52, 0.36, 0.1, CHARGE, 0.35, q, 0);
      // cap sits on the cell's tilted axis
      const ux = 2 * (q.x * q.y - q.w * q.z), uy = 1 - 2 * (q.x * q.x + q.z * q.z), uz = 2 * (q.y * q.z + q.w * q.x);
      box.put(c.a, y + uy * 0.31, z + uz * 0.31, 0, 0.16, 0.14, 0.16, 0.05, WHITE, 0.35, q, ux * 0.31);
    }

    // ---- scenery: the device you're charging, floating by
    const move = s.speed * dt, parts = this.w.model, cols = this.w.prop;
    for (const o of this.fl) {
      o.z += move * 0.75;
      if (o.z > 16) { o.z -= 176; o.a = Math.random() * 6.28; o.r = 9 + Math.random() * 13; }
      const q = euler(this.q1, t * o.w * 0.5 + o.a, t * o.w * 0.7, o.a);
      const th = o.a - roll * 0.65;
      for (const p of parts) {
        const x = p[0] * o.s, y = p[1] * o.s, z = p[2] * o.s;
        const ix = 2 * (q.y * z - q.z * y), iy = 2 * (q.z * x - q.x * z), iz = 2 * (q.x * y - q.y * x);
        box.put(th, o.r + y + q.w * iy + q.z * ix - q.x * iz, o.z + z + q.w * iz + q.x * iy - q.y * ix, 0,
          p[3] * o.s, p[4] * o.s, p[5] * o.s, p[6] * o.s, cols[p[7]], 0, q, x + q.w * ix + q.y * iz - q.z * iy);
      }
    }
    const fast = Math.min(1, Math.max(0, (s.speed - 20) / 45));
    if (fast > 0) for (const l of this.ln) {
      l.z += move * 1.25; if (l.z > 8) { l.z -= 143; l.a = Math.random() * 6.28; }
      box.put(l.a - roll * 0.4, l.r, l.z, 0, 0.05, 0.05, 1.5 + fast * 6, 0.025, WHITE, 1, Q0, 0);
    }

    this.hero(s, dt, roll);

    // ---- particles
    const p = this.px;
    if (surging && Math.random() < dt * 70) this.spawn((Math.random() - 0.5) * 0.9, CABLE_R + 0.3 + Math.random() * 0.8, 0.7, 0, 0.5, s.speed * 0.6, 0.4, 0.2, CHARGE);
    for (let i = 0; i < P; i++) {
      const o = i * 8; if (p[o + 6] <= 0) continue;
      p[o + 6] -= dt; p[o + 4] -= 15 * dt;
      p[o] += p[o + 3] * dt; p[o + 1] += p[o + 4] * dt; p[o + 2] += (p[o + 5] + s.speed * 0.25) * dt;
      const z = p[o + 7] * Math.min(1, Math.max(0, p[o + 6]) * 4);
      if (z > 0.01) box.put(-roll, p[o + 1], p[o + 2], 0, z, z, z, z * 0.25, this.pc[i], 0.35, euler(this.q1, t * 7 + i, i, t * 5), p[o]);
    }
    this.camera(s, dt, fast);
    this.r.render(f); this.first = false;
  }

  private hero(s: Sim, dt: number, roll: number) {
    const box = this.r.box, t = this.t, idle = s.phase === 'idle';
    this.squash = Math.max(0, this.squash - dt * 6);
    const g = this.green, c: RGB = [lerp(this.body[0], CHARGE[0], g), lerp(this.body[1], CHARGE[1], g), lerp(this.body[2], CHARGE[2], g)];
    let ox = 0, oy = CABLE_R + 0.52 + Math.sin(t * (idle ? 3 : 13)) * (idle ? 0.05 : 0.035), oz = 0, q: Quat;
    const lean = Math.max(-0.6, Math.min(0.6, s.vel * 0.085));
    if (this.dead) {
      this.dead += dt; this.spin += dt * 9 * Math.exp(-this.dead * 0.8);
      this.fv[1] -= 13 * dt; for (let i = 0; i < 3; i++) this.fx[i] += this.fv[i] * dt;
      ox = this.fx[0]; oy += this.fx[1]; oz = this.fx[2];
      q = euler(this.q2, this.spin, this.spin * 0.7, this.spin * 0.4);
    } else q = euler(this.q2, idle ? 0 : -0.07, idle ? -0.35 + Math.sin(t * 0.9) * 0.2 : -lean * 0.8, -lean);
    const sy = 1 - this.squash * 0.16, sx = 1 + this.squash * 0.12, big = 1 + g * 0.14;
    const part = (x: number, y: number, z: number, a: number, b: number, d: number, rad: number, col: RGB, glow: number) => {
      x *= big; y *= big * sy; z *= big;
      const ix = 2 * (q.y * z - q.z * y), iy = 2 * (q.z * x - q.x * z), iz = 2 * (q.x * y - q.y * x);
      box.put(-roll, oy + y + q.w * iy + q.z * ix - q.x * iz, oz + z + q.w * iz + q.x * iy - q.y * ix, 0,
        a * big * sx, b * big * sy, d * big, rad * big * Math.min(1, sy), col, glow, q, ox + x + q.w * ix + q.y * iz - q.z * iy);
    };
    part(0, 0, 0, 0.98, 0.76, 0.98, 0.3, c, g * 0.3);
    part(0, -0.02, 0.5, 0.56, 0.46, 0.4, 0.18, c, g * 0.3);
    part(-0.2, -0.04, -0.72, 0.13, 0.26, 0.6, 0.05, this.prong, 0);
    part(0.2, -0.04, -0.72, 0.13, 0.26, 0.6, 0.05, this.prong, 0);
    if (t > this.blinkAt + 0.13) this.blinkAt = t + 1.4 + Math.random() * 3;
    const lid = t > this.blinkAt && !this.dead ? 0 : 1, look = Math.max(-0.07, Math.min(0.07, s.vel * 0.02)) + (idle ? Math.sin(t * 0.7) * 0.05 : 0);
    for (const e of [-0.24, 0.24]) {
      part(e, 0.36, -0.2, 0.4, 0.4, 0.4, 0.2, lid === 1 ? WHITE : c, lid === 1 ? 0.45 : 0.1);
      if (lid === 1) part(e + look, 0.37, -0.36, 0.2, this.dead ? 0.08 : 0.22, 0.14, this.dead ? 0.04 : 0.07, BLACK, 0);
    }
    // cord tail lags behind the steering
    this.tt += dt;
    if (this.tt > 1 / 60) { this.tt = 0; this.th = (this.th + 47) % 48; this.tail[this.th] = s.angle; }
    if (!this.dead) for (let i = 1; i <= 9; i++) {
      const a = this.tail[(this.th + i * 2) % 48], w = Math.sin(t * 9 - i * 0.8) * 0.02 * i;
      const k = 0.3 - i * 0.014;
      box.put(s.angle + angDiff(a, s.angle) + w, CABLE_R + 0.45 - i * 0.02, 0.6 + i * 0.23, 0, k, k, 0.34, k / 2.01, i % 2 ? DEEP : CHARGE, 0.15, Q0, 0);
    }
  }

  private camera(s: Sim, dt: number, fast: number) {
    const f = this.f, t = this.t, tall = this.r.aspect < 0.8, m = this.reduced ? 0.25 : 1;
    this.kick = Math.max(0, this.kick - dt * 2.6); this.shake = Math.max(0, this.shake - dt * 2.4);
    let ex: number, ey: number, ez: number, lx = 0, ly: number, lz: number, fov: number, k = 5;
    if (s.phase === 'idle') {
      const o = Math.sin(t * 0.35) * 0.35 * m, d = tall ? 6.4 : 5.6;
      ex = Math.sin(0.5 + o) * d; ez = -Math.cos(0.5 + o) * d; ey = 2.9; ly = tall ? 1.1 : 1.35; lz = 0; fov = tall ? 1 : 0.84; k = 3;
    } else if (this.dead) {
      ex = 2.4 * m; ey = 4.6; ez = 8.4; ly = 2.1; lz = -1; fov = tall ? 1.2 : 0.95; k = 2.5;
    } else {
      ex = Math.max(-1, Math.min(1, s.vel * 0.12)) * 0.6; ey = tall ? 5.7 : 5; ez = tall ? 7.8 : 6.8; ly = 1.2; lz = -11;
      fov = (tall ? 1.25 : 1) + (fast * 0.16 + this.kick * 0.13) * m; k = 6;
    }
    const a = this.first ? 1 : damp(k, dt), e = f.eye, l = f.look;
    e[0] = lerp(e[0], ex, a); e[1] = lerp(e[1], ey, a); e[2] = lerp(e[2], ez, a);
    l[0] = lerp(l[0], lx, a); l[1] = lerp(l[1], ly, a); l[2] = lerp(l[2], lz, a);
    f.fov = lerp(f.fov, fov, this.first ? 1 : damp(7, dt));
    f.up = lerp(f.up, s.phase === 'run' ? -s.vel * 0.016 * m : 0, damp(6, dt));
    const sh = this.shake * this.shake * 0.5 * m;
    e[0] += Math.sin(t * 71) * sh; e[1] += Math.sin(t * 83) * sh;
    const d = s.dist * 0.006, amp = s.phase === 'idle' ? 0.5 : 1;
    f.bend[0] = (Math.sin(d) * 0.0021 + Math.sin(d * 2.3) * 0.0008) * amp * m;
    f.bend[1] = (-0.0011 + Math.sin(d * 0.8 + 1) * 0.0011) * amp * m;
  }
}
