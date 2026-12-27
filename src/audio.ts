// Everything you hear is synthesised, so there is nothing to download.
// The beat gains a layer as the battery fills: you hear yourself getting closer.
const PENTA = [0, 2, 4, 7, 9];
const BASS = [0, -1, 0, 0, -1, 0, 7, -1, 5, -1, 5, 5, -1, 4, 2, -1];
const ARP = [0, 2, 4, 3, 1, 4, 2, 3];
export class Audio {
  muted = false;
  private ac?: AudioContext; private out!: GainNode; private music!: GainNode; private lp!: BiquadFilterNode; private noise!: AudioBuffer;
  private next = 0; private step = 0; private on = false; private lvl = 0; private root = 0; private bpm = 122; private hot = false;

  /** Must be called from a user gesture. */
  unlock() {
    if (this.ac) { if (this.ac.state !== 'running') void this.ac.resume(); return; }
    const C = window.AudioContext; if (!C) return;
    const ac = (this.ac = new C({ latencyHint: 'interactive' }));
    const comp = ac.createDynamicsCompressor(); comp.connect(ac.destination);
    this.out = ac.createGain(); this.out.gain.value = this.muted ? 0 : 0.8; this.out.connect(comp);
    this.lp = ac.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 9000; this.lp.connect(this.out);
    this.music = ac.createGain(); this.music.gain.value = 0.55; this.music.connect(this.lp);
    this.noise = ac.createBuffer(1, ac.sampleRate * 0.4, ac.sampleRate);
    const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  setMuted(m: boolean) { this.muted = m; if (this.ac) this.out.gain.setTargetAtTime(m ? 0 : 0.8, this.ac.currentTime, 0.03); }
  suspend() { void this.ac?.suspend(); }
  resume() { void this.ac?.resume(); }
  play(device: number, root: number) {
    this.root = root; this.bpm = 120 + Math.min(device, 14) * 3;
    if (!this.ac) return;
    this.lp.frequency.cancelScheduledValues(0); this.lp.frequency.setTargetAtTime(9000, this.ac.currentTime, 0.05);
    if (!this.on) { this.next = this.ac.currentTime + 0.05; this.step = 0; }
    this.on = true;
  }
  stop() { this.on = false; }
  /** Called once per frame; schedules a little ahead so frame drops never glitch the beat. */
  tick(pct: number, surge: boolean) {
    this.lvl = pct; this.hot = surge;
    if (!this.ac || !this.on || this.ac.state !== 'running') return;
    const len = 60 / this.bpm / 4;
    if (this.next < this.ac.currentTime - 0.3) this.next = this.ac.currentTime + 0.02;
    while (this.next < this.ac.currentTime + 0.12) { this.beat(this.step, this.next, len); this.step++; this.next += len; }
  }
  private hz(n: number, oct: number) { return 55 * 2 ** (oct + (n + this.root) / 12); }
  private beat(i: number, t: number, len: number) {
    const s = i % 16, L = this.lvl, hot = this.hot;
    if (s % 4 === 0) this.drop(150, 45, t, 0.16, 0.75, this.music);
    if (L > 8 || hot) { const b = BASS[s]; if (b >= 0) this.tone(this.hz(b, 0), t, len * 1.5, 0.3, 'sawtooth', this.music, 420 + L * 9); }
    if ((L > 22 || hot) && s % 4 === 2) this.hiss(t, 0.05, 0.16, 8000);
    if ((L > 40 || hot) && s % 8 === 4) this.hiss(t, 0.13, 0.3, 1800);
    if (L > 58 || hot) { const k = ARP[i % 8]; this.tone(this.hz(PENTA[k], hot ? 4 : 3), t, len * 0.9, 0.09, 'square', this.music, 2600); }
    if (L > 80 && s % 2) this.hiss(t, 0.03, 0.09, 10000);
  }
  private tone(f: number, t: number, d: number, g: number, type: OscillatorType, to: AudioNode, cut = 0) {
    const ac = this.ac!, o = ac.createOscillator(), a = ac.createGain();
    o.type = type; o.frequency.value = f;
    a.gain.setValueAtTime(0.0001, t); a.gain.linearRampToValueAtTime(g, t + 0.006); a.gain.exponentialRampToValueAtTime(0.0008, t + d);
    if (cut) { const l = ac.createBiquadFilter(); l.type = 'lowpass'; l.frequency.value = cut; o.connect(l).connect(a); } else o.connect(a);
    a.connect(to); o.start(t); o.stop(t + d + 0.02);
  }
  private drop(f0: number, f1: number, t: number, d: number, g: number, to: AudioNode, type: OscillatorType = 'sine') {
    const ac = this.ac!, o = ac.createOscillator(), a = ac.createGain(); o.type = type;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + d);
    a.gain.setValueAtTime(g, t); a.gain.exponentialRampToValueAtTime(0.001, t + d); o.connect(a).connect(to); o.start(t); o.stop(t + d + 0.02);
  }
  private hiss(t: number, d: number, g: number, f: number) {
    const ac = this.ac!, n = ac.createBufferSource(), h = ac.createBiquadFilter(), a = ac.createGain();
    n.buffer = this.noise; h.type = f > 5000 ? 'highpass' : 'bandpass'; h.frequency.value = f;
    a.gain.setValueAtTime(g, t); a.gain.exponentialRampToValueAtTime(0.001, t + d);
    n.connect(h).connect(a).connect(this.lp); n.start(t); n.stop(t + d);
  }
  private get now() { return this.ac!.currentTime; }
  private get ok() { return !!this.ac && !this.muted; }
  cell(n: number) { if (!this.ok) return; const k = Math.min(n - 1, 14); this.tone(this.hz(PENTA[k % 5] + 12 * Math.floor(k / 5), 3), this.now, 0.16, 0.2, 'triangle', this.out); }
  close(chain: number) { if (!this.ok) return; this.hiss(this.now, 0.16, 0.35, 2600); this.tone(this.hz(PENTA[chain % 5] + 12, 3), this.now + 0.03, 0.2, 0.16, 'square', this.out, 3000); }
  smash() { if (!this.ok) return; this.hiss(this.now, 0.22, 0.6, 900); this.drop(220, 50, this.now, 0.2, 0.5, this.out); }
  surge() { if (!this.ok) return; this.drop(180, 1500, this.now, 0.35, 0.18, this.out, 'sawtooth'); }
  full() { if (!this.ok) return; [0, 4, 7, 12, 16].forEach((n, i) => this.tone(this.hz(n, 3), this.now + i * 0.085, 0.5, 0.2, 'triangle', this.out)); }
  die() {
    if (!this.ac) return; this.on = false;
    this.lp.frequency.setTargetAtTime(200, this.now, 0.1);
    if (!this.ok) return; this.hiss(this.now, 0.3, 0.7, 700); this.drop(420, 55, this.now, 0.7, 0.4, this.out, 'triangle');
  }
}
