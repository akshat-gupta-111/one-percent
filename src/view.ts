// Turns simulation state into instances, camera and particles. No allocation per frame in the hot paths.
import { Sim, angDiff, type Wall } from './sim.ts';
import { CABLE_R, Q0, Renderer, type Frame, type Quat } from './gl.ts';
import { CHARGE, DANGER, hex, world, type RGB, type World } from './worlds.ts';
import { Physics, SEA } from './physics.ts';

const WHITE = hex('#ffffff'), BLACK = hex('#17132b'), DEEP = hex('#1d8f3d');
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const damp = (r: number, dt: number) => 1 - Math.exp(-r * dt);
const euler = (q: Quat, x: number, y: number, z: number) => {
  const cx = Math.cos(x / 2), sx = Math.sin(x / 2), cy = Math.cos(y / 2), sy = Math.sin(y / 2), cz = Math.cos(z / 2), sz = Math.sin(z / 2);
  q.x = sx * cy * cz + cx * sy * sz; q.y = cx * sy * cz - sx * cy * sz;
  q.z = cx * cy * sz + sx * sy * cz; q.w = cx * cy * cz - sx * sy * sz; return q;
};
const SHARD = [DANGER, hex('#d9261d'), hex('#ff5b4d')];
const P = 180, FLOAT = 16, LINES = 26;

export class View {
  r: Renderer; reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private f: Frame = { eye: [2, 2.4, -5], look: [0, 1.6, 0], fov: 1, up: 0, bend: [0, 0], roll: 0, pulse: 0, scroll: 0, time: 0, dist: 0,
    amb: [1, 1, 1], sun: [1, 1, 1], gnd: [0, 0, 0], sea: [0, 0, 0], c1: [1, 1, 1], c2: [1, 1, 1], sunEl: 0.1, high: 0.62, glow: [1, 1, 1], disk: [1, 1, 1], num: [1, 1, 1], stars: 0, moon: 0, text: '1%', bump: 1, hot: 0, casters: 0 };
  private body: RGB = [0, 0, 0]; private prong: RGB = [0, 0, 0];
  private w: World = world(0);
  private px = new Float32Array(P * 8); private pc: RGB[] = Array(P).fill(WHITE); private pi = 0;
  private fl = Array.from({ length: FLOAT }, (_, i) => ({ a: i * 2.4, r: 9 + (i * 5.3) % 13, z: -20 - i * 11, s: 0.8 + (i * 0.37) % 0.9, w: 0.3 + (i * 0.61) % 0.7 }));
  private ln = Array.from({ length: LINES }, (_, i) => ({ a: i * 1.9, r: 3.4 + (i * 1.7) % 6, z: -i * 5.5 }));
  private tail = new Float32Array(48); private th = 0; private tt = 0;
  private shake = 0; private squash = 0; private t = 0; private kick = 0; private dead = 0; private blinkAt = 2;
  readonly phys = new Physics(); private bump = 0; private rope = new Float64Array(60); private hp = [0, 0, 0]; private first = true; private green = 0;
  private q1: Quat = { ...Q0 }; private q2: Quat = { ...Q0 };

  constructor(r: Renderer) {
    this.r = r; this.setWorld(0, true);
    this.phys.onSplash = (x, z, power) => this.splash(x, z, power);
  }
  setNum(t: string, bump: boolean, hot: boolean) { this.f.text = t; if (bump) this.bump = 1; this.hotTo = hot ? 1 : 0; }
  private hotTo = 0; private sea!: RGB;

  setWorld(d: number, now = false) {
    this.w = world(d); this.sea = hex(this.w.sky.sea); this.r.paint(this.w.sky);
    if (now) this.colors(1);
  }
  private colors(k: number) { // damp(4) reaches the new hour in about a second
    const f = this.f, w = this.w;
    const mix = (a: RGB, b: RGB) => { for (let i = 0; i < 3; i++) a[i] = lerp(a[i], b[i], k); };
    
    const s = w.sky; f.sunEl = lerp(f.sunEl, s.el, k); f.high = lerp(f.high, s.high, k); f.stars = lerp(f.stars, s.stars, k); f.moon = lerp(f.moon, s.stars === 1 ? 1 : 0, k);
    mix(f.glow, s.glow); mix(f.disk, s.disk); mix(f.num, s.num);
    for (let i = 0; i < 3; i++) {
      f.amb[i] = lerp(f.amb[i], s.amb + s.zen[i] * 0.3 + s.mid[i] * 0.16, k); f.gnd[i] = lerp(f.gnd[i], 0.12 + s.mid[i] * 0.3, k);
      f.sun[i] = lerp(f.sun[i], s.light[i] * (s.stars === 1 ? 0.55 : 0.8), k);
    }
    mix(f.sea, this.sea); mix(f.c1, w.cable); mix(f.c2, w.cable2); mix(this.body, w.body); mix(this.prong, w.prong);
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
  /** Break a wall into real pieces and share the plug's momentum between them. */
  private shatter(w: Wall, s: Sim, power: number) {
    const long = w.depth > 2, nz = long ? Math.min(9, Math.ceil(w.depth / 2)) : 1, na = Math.max(2, Math.min(long ? 2 : 11, Math.round(w.arc / 0.38)));
    const da = w.arc / na, dz = w.depth / nz, R = CABLE_R + 0.55, base = s.wallAngle(w) - s.angle, z0 = s.dist - w.d, tx = s.vel * R;
    for (let i = 0; i < na; i++) for (let k = 0; k < nz; k++) for (let j = 0; j < 2; j++) {
      const a = base + ((i + 0.5) / na - 0.5) * w.arc, r = CABLE_R + 0.32 + j * 0.62, z = z0 + ((k + 0.5) / nz - 0.5) * w.depth;
      const b = this.phys.add(-1, (da * r) / 2 * 0.94, 0.3, (dz / 2) * 0.94, 1.6, 4, (i + j) % 3);
      const sx = Math.sin(a), sy = Math.cos(a); b.p[0] = sx * r; b.p[1] = sy * r; b.p[2] = z; b.q.z = Math.sin(-a / 2); b.q.w = Math.cos(a / 2); b.rest = 0.42;
      const dx = b.p[0], dy = b.p[1] - R, d2 = dx * dx + dy * dy + z * z * 0.3, near = Math.exp(-d2 / 2.2), m = 1 / b.im;
      const J = m * s.speed * power * near;
      // struck on the face nearest the plug, so pieces tumble instead of sliding
      this.phys.impulse(b, -dx * 0.25, -dy * 0.25, dz * 0.4, sx * J * 0.22 + tx * m * near * 0.5, sy * J * 0.25 + m * near * 3, -J);
      this.phys.impulse(b, 0, 0, 0, sx * m * (1.2 + Math.random() * 2), sy * m * (1.2 + Math.random() * 2), 0);
    }
  }
  private splash(x: number, z: number, power: number) {
    const n = Math.round(3 + power * 7);
    for (let i = 0; i < n; i++) { const a = (i / n) * 6.28; this.spawn(x, SEA + 0.1, z, Math.cos(a) * 2 * power, 4 + 6 * power * Math.random(), Math.sin(a) * 2 * power, 0.5 + 0.4 * power, 0.12 + 0.16 * power, WHITE); }
  }
  smash(w: Wall, s: Sim) { this.shake = 0.5; this.kick = 1; this.shatter(w, s, 0.8); this.burst(6, WHITE, 8, 0, 0.16); }
  surge() { this.kick = 1.6; this.burst(26, CHARGE, 9, 0, 0.24); }
  full() { this.kick = 2; for (let i = 0; i < 3; i++) this.burst(22, [CHARGE, WHITE, this.w.prop[1]][i], 11, 0, 0.32); }
  die(w: Wall, s: Sim) {
    this.dead = 0.001; this.shake = 1; w.smashed = true;
    this.shatter(w, s, 0.42); this.burst(12, WHITE, 7, 0, 0.16);
    // The plug is a body now: it meets the wall off centre, so it bounces back with spin.
    const h = this.phys.add(0, 0.49, 0.38, 0.62, 1.3, 1e9, 0), m = 1 / h.im, side = Math.sign(angDiff(s.wallAngle(w), s.angle)) || 1, y = CABLE_R + 0.52;
    h.p[1] = y; h.rest = 0.5; h.v[0] = s.vel * y * 0.6; h.v[1] = 1; h.v[2] = -s.speed;
    this.phys.impulse(h, side * 0.12, -0.14, -0.6, -side * m * 1.6, m * (4.5 + s.speed * 0.05), m * s.speed * 1.16);
    this.hp = [0, y, 0];
    for (let i = 0; i < 10; i++) { this.rope[i * 6] = 0; this.rope[i * 6 + 1] = CABLE_R + 0.45; this.rope[i * 6 + 2] = 0.6 + i * 0.23; for (let k = 0; k < 3; k++) this.rope[i * 6 + 3 + k] = this.rope[i * 6 + k]; }
  }
  revive() { this.dead = 0; this.kick = 0.8; this.px.fill(0); this.phys.clear(); }
  /** The cord: ten points under gravity, held at fixed distances and tied to the plug. */
  private cord(dt: number, scroll: number, ax: number, ay: number, az: number) {
    const o = this.rope, g = 20 * dt * dt;
    for (let i = 0; i < 10; i++) for (let k = 0; k < 3; k++) {
      const c = i * 6 + k, move = (o[c] - o[c + 3]) * 0.985, z = k === 2 ? scroll * dt : 0; o[c + 3] = o[c] + z; o[c] += move + z - (k === 1 ? g : 0);
    }
    for (let it = 0; it < 6; it++) {
      o[0] = ax; o[1] = ay; o[2] = az;
      for (let i = 1; i < 10; i++) {
        const a = (i - 1) * 6, b = i * 6, x = o[b] - o[a], y = o[b + 1] - o[a + 1], z = o[b + 2] - o[a + 2], d = Math.hypot(x, y, z) || 1e-6, e = (d - 0.24) / d, ka = i === 1 ? 0 : 0.5, kb = 1 - ka;
        o[a] += x * e * ka; o[a + 1] += y * e * ka; o[a + 2] += z * e * ka; o[b] -= x * e * kb; o[b + 1] -= y * e * kb; o[b + 2] -= z * e * kb;
        const r = Math.hypot(o[b], o[b + 1]) || 1e-6; if (r < CABLE_R + 0.12) { const f = (CABLE_R + 0.12) / r; o[b] *= f; o[b + 1] *= f; }
      }
    }
  }

  draw(s: Sim, dt: number) {
    const f = this.f, box = this.r.box, arc = this.r.arc;
    this.t += dt; const t = this.t;
    this.colors(this.first ? 1 : damp(4, dt));
    const surging = s.surge > 0 || s.phase === 'charged';
    this.green = lerp(this.green, surging ? 1 : 0, damp(9, dt));
    const roll = -s.angle;
    f.roll = roll; f.scroll = s.dist % 1452; f.pulse = (s.dist * 1.6) % 46;
    f.time = t; f.dist = s.dist; this.bump = Math.max(0, this.bump - dt * 4); f.bump = 1 + this.bump * this.bump * 0.09; f.hot = lerp(f.hot, this.hotTo, damp(9, dt));
    this.phys.step(dt, s.speed);

    // ---- track
    for (const w of s.walls) {
      const z = s.dist - w.d;
      if (z > 14 || z < -150 || w.smashed) continue;
      const a = s.wallAngle(w), h = 1.35, up = CABLE_R + h / 2 - 0.12;
      arc.put(a, up, z, 1, w.arc * 1.9, h, w.depth, 0.2, DANGER, 0.42, Q0, 0);
      // white "!" badges so danger reads by shape as well as colour
      const n = Math.max(1, Math.round(w.arc / 1.25)), face = z + w.depth / 2;
      for (let i = 0; i < n; i++) {
        const b = a + ((i + 0.5) / n - 0.5) * w.arc;
        box.put(b, up + 0.17, face, 0, 0.19, 0.52, 0.12, 0.06, WHITE, 0.85, Q0, 0);
        box.put(b, up - 0.27, face, 0, 0.2, 0.2, 0.12, 0.06, WHITE, 0.85, Q0, 0);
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

    this.hero(s, dt, roll);
    for (let i = 1; i < this.phys.bodies.length; i++) {
      const b = this.phys.bodies[i]; if (!b.on) continue;
      const k = Math.min(1, (b.life - b.age) * 3), hx = b.h[0] * 2 * k, hy = b.h[1] * 2 * k, hz = b.h[2] * 2 * k;
      box.put(-roll, b.p[1], b.p[2], 0, hx, hy, hz, Math.min(hx, hy, hz) * 0.16, SHARD[b.tint], 0.3, b.q, b.p[0]);
    }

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
    f.casters = box.n;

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

    this.camera(s, dt, fast);
    this.r.render(f, dt); this.first = false;
  }

  private hero(s: Sim, dt: number, roll: number) {
    const box = this.r.box, t = this.t, idle = s.phase === 'idle';
    this.squash = Math.max(0, this.squash - dt * 6);
    const g = this.green, c: RGB = [lerp(this.body[0], CHARGE[0], g), lerp(this.body[1], CHARGE[1], g), lerp(this.body[2], CHARGE[2], g)];
    let ox = 0, oy = CABLE_R + 0.52 + Math.sin(t * (idle ? 3 : 13)) * (idle ? 0.05 : 0.035), oz = 0, q: Quat;
    const lean = Math.max(-0.6, Math.min(0.6, s.vel * 0.085));
    if (this.dead) {
      this.dead += dt; const b = this.phys.bodies[0]; q = b.q;
      if (b.on) { this.hp[0] = b.p[0]; this.hp[1] = b.p[1]; this.hp[2] = b.p[2]; }
      ox = b.p[0]; oy = b.p[1]; oz = b.p[2];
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
    part(-0.2, -0.04, -0.72, 0.13, 0.26, 0.6, 0.05, this.prong, -0.9);
    part(0.2, -0.04, -0.72, 0.13, 0.26, 0.6, 0.05, this.prong, -0.9);
    if (t > this.blinkAt + 0.13) this.blinkAt = t + 1.4 + Math.random() * 3;
    const lid = t > this.blinkAt && !this.dead ? 0 : 1, look = Math.max(-0.07, Math.min(0.07, s.vel * 0.02)) + (idle ? Math.sin(t * 0.7) * 0.05 : 0);
    for (const e of [-0.24, 0.24]) {
      part(e, 0.36, -0.2, 0.4, 0.4, 0.4, 0.2, lid === 1 ? WHITE : c, lid === 1 ? 0.45 : 0.1);
      if (lid === 1) part(e + look, 0.37, -0.36, 0.2, this.dead ? 0.08 : 0.22, 0.14, this.dead ? 0.04 : 0.07, BLACK, 0);
    }
    // cord tail lags behind the steering
    this.tt += dt;
    if (this.tt > 1 / 60) { this.tt = 0; this.th = (this.th + 47) % 48; this.tail[this.th] = s.angle; }
    if (this.dead) {
      const zx = 2 * (q.x * q.z + q.y * q.w), zy = 2 * (q.y * q.z - q.x * q.w), zz = 1 - 2 * (q.x * q.x + q.y * q.y); // the plug's back
      if (dt > 0) this.cord(dt, s.speed, ox + zx * 0.65, oy + zy * 0.65, oz + zz * 0.65);
      for (let i = 1; i < 10; i++) { const o = i * 6, k = 0.3 - i * 0.014; box.put(-roll, this.rope[o + 1], this.rope[o + 2], 0, k, k, k, k / 2.01, i % 2 ? DEEP : CHARGE, 0.15, Q0, this.rope[o]); }
    } else for (let i = 1; i <= 9; i++) {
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
      const o = Math.sin(t * 0.35) * 0.35 * m, d = tall ? 6.6 : 5.8;
      ex = Math.sin(0.5 + o) * d; ez = -Math.cos(0.5 + o) * d; ey = 2.35; ly = tall ? 1.25 : 1.55; lz = 0; fov = tall ? 1 : 0.84; k = 3;
    } else if (this.dead) {
      // follow the wreck, but never under the waves
      const h = this.hp, y = Math.max(-1.5, Math.min(6, h[1])), z = Math.max(-14, Math.min(3, h[2]));
      ex = Math.max(-5, Math.min(5, h[0] * 0.6)) + 2.6 * m; ey = y + 3.1; ez = z + 8.6; lx = Math.max(-6, Math.min(6, h[0] * 0.8)); ly = y - 0.4; lz = z - 1; fov = tall ? 1.15 : 0.92; k = 3.2;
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
    f.bend[1] = (0.00045 + Math.sin(d * 0.8 + 1) * 0.00085) * amp * m;
  }
}
