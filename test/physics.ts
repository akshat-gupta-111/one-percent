import assert from 'node:assert/strict';
import { Physics, CABLE, SEA } from '../src/physics.ts';
const mom = (p: Physics, k: number) => p.bodies.reduce((s, b) => s + (b.on ? b.v[k] / b.im : 0), 0);
// Two pieces colliding conserve momentum.
let p = new Physics();
const a = p.add(-1, .3, .3, .3, 1, 9, 0), b = p.add(-1, .5, .4, .3, 1, 9, 0);
a.p.set([-2, 9, 0]); a.v[0] = 8; b.p.set([0, 9, 0]);
const m0 = mom(p, 0); p.step(0.3, 0);
assert.ok(b.v[0] > 0.5, 'momentum passes to the struck piece');
assert.ok(Math.abs(mom(p, 0) / m0 - 1) < 0.05, 'sideways momentum is conserved');
// An off-centre hit spins, a centred one does not.
const c = p.add(-1, .5, .4, .5, 1, 9, 0); p.impulse(c, 0, 0, 0, 0, 0, 5); assert.equal(Math.hypot(...c.w), 0);
p.impulse(c, .4, 0, 0, 0, 0, 5); assert.ok(Math.abs(c.w[1]) > 1);
// Chaos test: never NaN, never inside the cable, never gains energy, ends in the sea.
for (let run = 0; run < 30; run++) {
  p = new Physics(); let splashes = 0; p.onSplash = () => splashes++;
  for (let i = 0; i < 60; i++) {
    const s = p.add(i ? -1 : 0, .1 + Math.random() * .4, .1 + Math.random() * .3, .1 + Math.random() * .4, 1, 99, 0), t = Math.random() * 6.3;
    s.p.set([Math.sin(t) * 2.4, Math.cos(t) * 2.4, -Math.random() * 6]); s.v.set([(Math.random() - .5) * 20, Math.random() * 12, -Math.random() * 40]); s.w.set([Math.random() * 20, 0, 9]);
  }
  const e = () => p.bodies.reduce((s, b) => s + (b.on ? (0.5 * (b.v[0] ** 2 + b.v[1] ** 2 + b.v[2] ** 2) + 20 * b.p[1]) / b.im : 0), 0);
  const e0 = e();
  for (let k = 0; k < 300; k++) {
    p.step(1 / 60, 0);
    for (const x of p.bodies) if (x.on) {
      assert.ok(Number.isFinite(x.p[0] + x.p[1] + x.p[2] + x.q.w + x.w[0]), 'finite');
      assert.ok(Math.hypot(x.p[0], x.p[1]) > CABLE * 0.8, 'outside the cable');
    }
    if (k === 20) assert.ok(e() < e0 * 1.1, 'no free energy');
  }
  assert.ok(splashes > 30 && p.bodies.some((x) => x.on && x.p[1] < SEA + 1), 'debris reaches the sea');
}
const t = performance.now(); p = new Physics();
for (let i = 0; i < 80; i++) { const s = p.add(-1, .3, .3, .3, 1, 99, 0); s.p.set([(i % 9) - 4, 4 + i % 5, -i / 5]); }
for (let i = 0; i < 120; i++) p.step(1 / 60, 0);
console.log(`physics ok, ${((performance.now() - t) / 120).toFixed(3)} ms per frame with 80 pieces`);
