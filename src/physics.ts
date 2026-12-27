// Small rigid-body solver: boxes with mass, inertia, friction and spin, against the cable, the sea and each other.
// Positions are relative to the camera's spot on the track; velocities are relative to the track itself.
export const CABLE = 1.15, SEA = -7;
const G = 20, MAXB = 90;

export interface Body {
  on: boolean; age: number; life: number; tint: number;
  p: Float64Array; v: Float64Array; w: Float64Array; q: { x: number; y: number; z: number; w: number };
  h: Float64Array; im: number; ii: Float64Array; r: number; wet: boolean; rest: number;
}
const cx = new Float64Array(3), ax = [new Float64Array(3), new Float64Array(3), new Float64Array(3)];

export class Physics {
  bodies: Body[] = Array.from({ length: MAXB }, () => ({ on: false, age: 0, life: 0, tint: 0, p: new Float64Array(3), v: new Float64Array(3), w: new Float64Array(3),
    q: { x: 0, y: 0, z: 0, w: 1 }, h: new Float64Array(3), im: 1, ii: new Float64Array(3), r: 1, wet: false, rest: 0.4 }));
  private i = 1; // slot 0 is reserved for the hero
  onSplash: (x: number, z: number, power: number) => void = () => {};
  onHit: (power: number) => void = () => {};

  add(slot: number, hx: number, hy: number, hz: number, density: number, life: number, tint: number): Body {
    const b = this.bodies[slot < 0 ? this.i : slot];
    if (slot < 0) this.i = 1 + (this.i % (MAXB - 1));
    b.on = true; b.age = 0; b.life = life; b.tint = tint; b.wet = false;
    b.h[0] = hx; b.h[1] = hy; b.h[2] = hz; b.r = Math.cbrt(hx * hy * hz) * 1.05;
    b.v.fill(0); b.w.fill(0); b.q.x = b.q.y = b.q.z = 0; b.q.w = 1;
    const m = 8 * hx * hy * hz * density; b.im = 1 / m;
    b.ii[0] = 3 / (m * (hy * hy + hz * hz)); b.ii[1] = 3 / (m * (hx * hx + hz * hz)); b.ii[2] = 3 / (m * (hx * hx + hy * hy));
    return b;
  }
  clear() { for (const b of this.bodies) b.on = false; }

  private axes(b: Body) {
    const { x, y, z, w } = b.q;
    ax[0][0] = 1 - 2 * (y * y + z * z); ax[0][1] = 2 * (x * y + z * w); ax[0][2] = 2 * (x * z - y * w);
    ax[1][0] = 2 * (x * y - z * w); ax[1][1] = 1 - 2 * (x * x + z * z); ax[1][2] = 2 * (y * z + x * w);
    ax[2][0] = 2 * (x * z + y * w); ax[2][1] = 2 * (y * z - x * w); ax[2][2] = 1 - 2 * (x * x + y * y);
  }
  /** World inverse inertia times a vector. Needs axes(b) first. */
  private inv(b: Body, x: number, y: number, z: number, o: Float64Array) {
    o[0] = o[1] = o[2] = 0;
    for (let i = 0; i < 3; i++) { const a = ax[i], k = (a[0] * x + a[1] * y + a[2] * z) * b.ii[i]; o[0] += a[0] * k; o[1] += a[1] * k; o[2] += a[2] * k; }
  }
  /** Push at a point given relative to the body's centre: moves it and spins it. */
  impulse(b: Body, rx: number, ry: number, rz: number, jx: number, jy: number, jz: number) {
    this.axes(b); this.kick(b, rx, ry, rz, jx, jy, jz);
  }
  private kick(b: Body, rx: number, ry: number, rz: number, jx: number, jy: number, jz: number) {
    b.v[0] += jx * b.im; b.v[1] += jy * b.im; b.v[2] += jz * b.im;
    this.inv(b, ry * jz - rz * jy, rz * jx - rx * jz, rx * jy - ry * jx, cx);
    b.w[0] += cx[0]; b.w[1] += cx[1]; b.w[2] += cx[2];
  }
  private contact(b: Body, rx: number, ry: number, rz: number, nx: number, ny: number, bounce: number, mu: number) {
    const vx = b.v[0] + b.w[1] * rz - b.w[2] * ry, vy = b.v[1] + b.w[2] * rx - b.w[0] * rz, vz = b.v[2] + b.w[0] * ry - b.w[1] * rx;
    const vn = vx * nx + vy * ny; if (vn >= 0) return 0;
    const mass = (dx: number, dy: number, dz: number) => {
      const tx = ry * dz - rz * dy, ty = rz * dx - rx * dz, tz = rx * dy - ry * dx; this.inv(b, tx, ty, tz, cx);
      return 1 / (b.im + tx * cx[0] + ty * cx[1] + tz * cx[2]);
    };
    const jn = -(1 + (vn < -1.2 ? bounce : 0)) * vn * mass(nx, ny, 0);
    this.kick(b, rx, ry, rz, nx * jn, ny * jn, 0);
    const tx = vx - vn * nx, ty = vy - vn * ny, tl = Math.hypot(tx, ty, vz);
    if (tl > 1e-4) { const x = tx / tl, y = ty / tl, z = vz / tl, jt = -Math.min(mu * jn, tl * mass(x, y, z)); this.kick(b, rx, ry, rz, x * jt, y * jt, z * jt); }
    return -vn;
  }

  step(dt: number, scroll: number) {
    const n = Math.max(1, Math.ceil(dt * 120)); for (let i = 0; i < n; i++) this.sub(dt / n, scroll);
  }
  private sub(dt: number, scroll: number) {
    const B = this.bodies;
    for (const b of B) {
      if (!b.on) continue;
      b.age += dt; if (b.age > b.life || b.p[2] > 16) { b.on = false; continue; }
      b.v[1] -= G * dt;
      const drag = Math.exp(-dt * (b.wet ? 3 : 0.12)), spin = Math.exp(-dt * (b.wet ? 2.5 : 0.35));
      for (let i = 0; i < 3; i++) { b.v[i] *= drag; b.w[i] = Math.max(-28, Math.min(28, b.w[i] * spin)); b.p[i] += b.v[i] * dt; }
      b.p[2] += scroll * dt;
      const q = b.q, h = dt / 2, [x, y, z] = b.w, qx = q.x, qy = q.y, qz = q.z, qw = q.w;
      q.x += h * (x * qw + y * qz - z * qy); q.y += h * (y * qw + z * qx - x * qz); q.z += h * (z * qw + x * qy - y * qx); q.w -= h * (x * qx + y * qy + z * qz);
      const l = 1 / Math.hypot(q.x, q.y, q.z, q.w); q.x *= l; q.y *= l; q.z *= l; q.w *= l;

      // The cable, treated as its tangent plane under the body: boxes land, tip and slide off the curve.
      const r = Math.hypot(b.p[0], b.p[1]) || 1e-6, reach = b.h[0] + b.h[1] + b.h[2];
      this.axes(b);
      if (r < CABLE + reach) {
        const nx = b.p[0] / r, ny = b.p[1] / r; let deep = 0, hit = 0;
        for (let c = 0; c < 8; c++) {
          const a = c & 1 ? b.h[0] : -b.h[0], d = c & 2 ? b.h[1] : -b.h[1], e = c & 4 ? b.h[2] : -b.h[2];
          const rx = ax[0][0] * a + ax[1][0] * d + ax[2][0] * e, ry = ax[0][1] * a + ax[1][1] * d + ax[2][1] * e, rz = ax[0][2] * a + ax[1][2] * d + ax[2][2] * e;
          const pen = CABLE - (r + rx * nx + ry * ny);
          if (pen > 0) { deep = Math.max(deep, pen); hit = Math.max(hit, this.contact(b, rx, ry, rz, nx, ny, b.rest, 0.45)); }
        }
        if (deep > 0) { const k = Math.min(deep, 0.25) * 0.6; b.p[0] += nx * k; b.p[1] += ny * k; }
        if (b === B[0] && hit > 2.5) this.onHit(hit);
      }
      // The sea: a splash, then buoyancy and drag.
      if (b.p[1] < SEA) {
        if (!b.wet) { b.wet = true; this.onSplash(b.p[0], b.p[2], Math.min(1, Math.hypot(b.v[0], b.v[1], b.v[2]) / 14) * Math.min(1.6, b.r * 2.4)); b.v[1] *= 0.35; }
        b.v[1] += Math.min(1, (SEA - b.p[1]) * 1.6) * G * 1.5 * dt;
      }
    }
    // Pieces knock each other about: equal and opposite impulses.
    for (let i = 0; i < B.length; i++) {
      const a = B[i]; if (!a.on || a.wet) continue;
      for (let j = i + 1; j < B.length; j++) {
        const b = B[j]; if (!b.on || b.wet) continue;
        const x = b.p[0] - a.p[0], y = b.p[1] - a.p[1], z = b.p[2] - a.p[2], s = a.r + b.r, d2 = x * x + y * y + z * z;
        if (d2 >= s * s || d2 < 1e-9) continue;
        const d = Math.sqrt(d2), nx = x / d, ny = y / d, nz = z / d, im = a.im + b.im;
        const push = Math.min(0.05, (s - d) * 0.3) / im;
        a.p[0] -= nx * push * a.im; a.p[1] -= ny * push * a.im; a.p[2] -= nz * push * a.im;
        b.p[0] += nx * push * b.im; b.p[1] += ny * push * b.im; b.p[2] += nz * push * b.im;
        const vn = (b.v[0] - a.v[0]) * nx + (b.v[1] - a.v[1]) * ny + (b.v[2] - a.v[2]) * nz; if (vn >= 0) continue;
        const J = (-1.3 * vn) / im;
        a.v[0] -= nx * J * a.im; a.v[1] -= ny * J * a.im; a.v[2] -= nz * J * a.im;
        b.v[0] += nx * J * b.im; b.v[1] += ny * J * b.im; b.v[2] += nz * J * b.im;
      }
    }
  }
}
