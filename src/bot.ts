import { angDiff, TAU, PLAYER_HALF, type Sim } from './sim.ts';
/** Plays with keyboard input only and limited sight, so it proves tracks are humanly beatable. */
export function botSteer(s: Sim, sight = 0.85): number {
  const ahead = s.walls.filter((w) => !w.done && w.d - w.depth / 2 - s.dist < s.speed * sight).slice(0, 5);
  if (!ahead.length) return 0;
  let best = 0, bestCost = 1e9;
  for (let i = -30; i <= 30; i++) {
    const off = (i / 60) * TAU;
    let cost = Math.abs(off);
    ahead.forEach((w, k) => {
      const m = Math.abs(angDiff(s.angle + off, w.base)) - w.arc / 2 - PLAYER_HALF;
      if (m < 0.18) cost += (k < 2 && w.d < ahead[0].d + ahead[0].depth + 1 ? 100 : 6 / (k + 1)) * (1 + 0.18 - m);
    });
    if (cost < bestCost) { bestCost = cost; best = off; }
  }
  return Math.abs(best) < 0.06 ? 0 : Math.max(-1, Math.min(1, best * 5));
}
