// Anonymous play stats: a random id, active seconds and finished runs. Sent every 40 s and when the page is left.
const off = import.meta.env.PROD && navigator.webdriver || new URLSearchParams(location.search).has('bot')
  || (navigator as unknown as { globalPrivacyControl?: boolean }).globalPrivacyControl === true;
const BEAT = 40;
let id = '', secs = 0, since = 0, hour = -1, input = performance.now(), gone = false, runs: [number, number][] = [];
try { id = localStorage.getItem('one-percent-id') || ''; } catch { /* private mode: counted as a new visitor */ }
if (!/^[0-9a-f]{16}$/.test(id)) {
  id = [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('');
  if (!off) try { localStorage.setItem('one-percent-id', id); } catch { /* fine */ }
}
const post = (extra: object) => {
  const h = new Date().getHours(), n = h !== hour ? 1 : 0; hour = h;
  const body = JSON.stringify({ id, s: secs, r: runs, n, ...extra }); secs = since = 0; runs = [];
  if (!navigator.sendBeacon?.('/api/t', body)) void fetch('/api/t', { method: 'POST', body, keepalive: true }).catch(() => {});
};
export function run(device: number, pct: number) { if (!off) runs.push([device, pct]); }
/** `playing` says whether a run is in progress; menus only count while someone is touching them. */
export function start(playing: () => boolean) {
  if (off) return;
  post({ start: 1 });
  for (const e of ['pointerdown', 'pointermove', 'keydown']) addEventListener(e, () => { input = performance.now(); }, { passive: true });
  setInterval(() => {
    if (document.hidden || !(playing() || performance.now() - input < 30_000)) return;
    gone = false; secs++; if (++since >= BEAT) post({});
  }, 1000);
  const leave = () => { if (!gone) { gone = true; post({ bye: 1 }); } };
  addEventListener('pagehide', leave);
  document.addEventListener('visibilitychange', () => { if (document.hidden) leave(); else { gone = false; post({}); } });
}
