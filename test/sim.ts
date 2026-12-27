import assert from 'node:assert/strict';
import { Sim, DEVICE_COUNT, angDiff } from '../src/sim.ts';
import { botSteer } from '../src/bot.ts';

const DT = 1 / 120;
function run(device: number, seed: number, steer: (s: Sim) => number, max = 200) {
  const s = new Sim(); s.start(device, seed);
  let t = 0, surges = 0, closes = 0;
  while (s.phase === 'run' && t < max) {
    s.step(DT, steer(s), 0); t += DT;
    for (const e of s.events) { if (e.t === 'surge') surges++; if (e.t === 'close') closes++; }
    s.events.length = 0;
  }
  return { s, t, surges, closes };
}
assert.ok(Math.abs(angDiff(0.1, 6.2) - 0.1832) < 0.01);

const only = process.argv[2]?.split(',').map(Number); // e.g. `node test/sim.ts 0,1,2`
const devices = only ?? Array.from({ length: DEVICE_COUNT + 3 }, (_, i) => i);
console.log('device  bot wins  secs to full  surges  closes  idle dies at');
for (const d of devices) {
  const N = 60; let win = 0, secs = 0, sg = 0, cl = 0, idle = 0;
  for (let i = 0; i < N; i++) {
    const r = run(d, i * 7919 + d, botSteer);
    if (r.s.phase === 'charged') { win++; secs += r.t; sg += r.surges; cl += r.closes; }
    const z = run(d, i * 7919 + d, () => 0);
    assert.equal(z.s.phase, 'dead', 'doing nothing must lose');
    idle += z.t;
  }
  console.log(String(d).padEnd(8), `${win}/${N}`.padEnd(9), (secs / win).toFixed(1).padEnd(13), (sg / win).toFixed(1).padEnd(7), (cl / win).toFixed(1).padEnd(7), (idle / N).toFixed(1) + 's');
  assert.ok(win / N >= 0.8, `device ${d} should be beatable`);
}
// Same seed, same result. Restart fully resets.
const a = run(2, 42, botSteer), b = run(2, 42, botSteer);
assert.equal(a.s.dist, b.s.dist);
a.s.start(0, 1);
assert.deepEqual([a.s.pct, a.s.meter, a.s.surge, a.s.chain, a.s.bonus, a.s.phase], [1, 0, 0, 0, 0, 'run']);
// Finishing a device rolls into the next one at 1%.
const f = run(0, 3, botSteer);
for (let i = 0; i < 400 && f.s.phase === 'charged'; i++) f.s.step(DT, 0, 0);
assert.equal(f.s.device, 1); assert.equal(f.s.phase, 'run');
// Filling the battery in the same step as a hit counts as a win.
const g = new Sim(); g.start(0, 5); g.pct = 100;
g.walls.push({ d: g.dist, depth: 0.9, base: g.angle, arc: 2, spin: 0, osc: 0, margin: 9, done: false, smashed: false });
g.step(DT, 0, 0); assert.equal(g.phase, 'charged');
g.start(0, 5, 0.6); assert.equal(g.meter, 0.6); g.start(0, 5); assert.equal(g.meter, 0);
console.log('sim ok');
