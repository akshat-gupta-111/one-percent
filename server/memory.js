// Stand-in for Redis in tests and local development. Implements only the commands core.js uses.
export function memory() {
  const db = new Map(), get = (k, make) => { if (!db.has(k)) db.set(k, make()); return db.get(k); };
  const ops = {
    ZADD: (k, s, m) => { get(k, () => new Map()).set(m, Number(s)); return 1; }, ZREM: (k, m) => +!!db.get(k)?.delete(m),
    ZCOUNT: (k, lo) => [...(db.get(k)?.values() || [])].filter((v) => v >= lo).length,
    ZREMRANGEBYSCORE: (k, lo, hi) => { let n = 0; for (const [m, v] of db.get(k) || []) if (v >= lo && v <= hi) { db.get(k).delete(m); n++; } return n; },
    HINCRBY: (k, f, n) => { const h = get(k, () => new Map()); h.set(f, (h.get(f) || 0) + n); return h.get(f); },
    HGETALL: (k) => [...(db.get(k) || [])].flatMap(([f, v]) => [f, String(v)]),
    SADD: (k, m) => { const s = get(k, () => new Set()); if (s.has(m)) return 0; s.add(m); return 1; }, SCARD: (k) => db.get(k)?.size || 0,
    PFADD: (k, m) => ops.SADD(k, m), PFCOUNT: (k) => ops.SCARD(k), EXPIRE: () => 1, DEL: (k) => +db.delete(k),
    INCR: (k) => { db.set(k, (db.get(k) || 0) + 1); return db.get(k); },
  };
  return { secret: 'local-only', run: async (cmds) => cmds.map(([c, ...a]) => ops[c](...a)) };
}
