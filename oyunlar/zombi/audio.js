// Son Mevzi — Web Audio ile kodla üretilen, uzamsal (HRTF) sesler. Dış ses dosyası yok.
const R = (a, b) => a + Math.random() * (b - a);

export class Sound {
  constructor() { this.ctx = null; this.on = true; this.vol = 0.9; this.lowHp = 0; }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = this.ctx = new AC();
    this.master = c.createGain(); this.master.gain.value = this.on ? this.vol : 0;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.2;
    this.master.connect(comp); comp.connect(c.destination);
    // yankı: gürültüden üretilmiş dürtü yanıtı + açık hava yansıması
    this.verb = c.createConvolver(); this.verb.buffer = this.impulse(2.2, 2.6);
    this.verbIn = c.createGain(); this.verbIn.gain.value = 0.32; this.verbIn.connect(this.verb); this.verb.connect(this.master);
    const echo = c.createDelay(1); echo.delayTime.value = 0.32; const fb = c.createGain(); fb.gain.value = 0.28; const elp = c.createBiquadFilter(); elp.type = 'lowpass'; elp.frequency.value = 1400;
    this.echoIn = c.createGain(); this.echoIn.gain.value = 0.22; this.echoIn.connect(echo); echo.connect(elp); elp.connect(fb); fb.connect(echo); elp.connect(this.master);
    this.noiseBuf = this.makeNoise(2);
    this.ambience();
  }
  setOn(v) { this.on = v; if (this.master) this.master.gain.setTargetAtTime(v ? this.vol : 0, this.ctx.currentTime, 0.05); }
  makeNoise(sec) { const c = this.ctx, b = c.createBuffer(1, c.sampleRate * sec, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; }
  impulse(sec, decay) {
    const c = this.ctx, n = c.sampleRate * sec, b = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay); }
    return b;
  }
  listen(p, f, u) {
    if (!this.ctx) return; const L = this.ctx.listener, t = this.ctx.currentTime;
    if (L.positionX) {
      L.positionX.setTargetAtTime(p.x, t, 0.01); L.positionY.setTargetAtTime(p.y, t, 0.01); L.positionZ.setTargetAtTime(p.z, t, 0.01);
      L.forwardX.setTargetAtTime(f.x, t, 0.01); L.forwardY.setTargetAtTime(f.y, t, 0.01); L.forwardZ.setTargetAtTime(f.z, t, 0.01);
      L.upX.setTargetAtTime(u.x, t, 0.01); L.upY.setTargetAtTime(u.y, t, 0.01); L.upZ.setTargetAtTime(u.z, t, 0.01);
    } else { L.setPosition(p.x, p.y, p.z); L.setOrientation(f.x, f.y, f.z, u.x, u.y, u.z); }
  }
  // çıkış düğümü: konum verilirse HRTF panner
  out(pos, wet = 0, gain = 1, ref = 1.5) {
    const c = this.ctx, g = c.createGain(); g.gain.value = gain;
    if (pos) {
      const p = c.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = ref; p.rolloffFactor = 1.1; p.maxDistance = 80;
      if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; } else p.setPosition(pos.x, pos.y, pos.z);
      g.connect(p); p.connect(this.master); if (wet) { const w = c.createGain(); w.gain.value = wet; p.connect(w); w.connect(this.verbIn); w.connect(this.echoIn); }
    } else { g.connect(this.master); if (wet) { const w = c.createGain(); w.gain.value = wet; g.connect(w); w.connect(this.verbIn); w.connect(this.echoIn); } }
    return g;
  }
  env(g, t, a, peak, dec) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); }
  nz(dst, t, dur, type, f0, f1, q, peak, a = 0.002) {
    const c = this.ctx, s = c.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(f0, t); if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur); f.Q.value = q;
    const g = c.createGain(); this.env(g, t, a, peak, dur);
    s.connect(f); f.connect(g); g.connect(dst); s.start(t, Math.random()); s.stop(t + a + dur + 0.05);
  }
  tn(dst, t, type, f0, f1, dur, peak, a = 0.002) {
    const c = this.ctx, o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = c.createGain(); this.env(g, t, a, peak, dur); o.connect(g); g.connect(dst); o.start(t); o.stop(t + a + dur + 0.05);
  }
  // ----- silahlar -----
  shot(kind, pos) {
    if (!this.ctx || !this.on) return; const t = this.ctx.currentTime;
    if (kind === 'shotgun') {
      const o = this.out(pos, 1.0, 1.0);
      this.nz(o, t, 0.45, 'lowpass', 2400, 300, 0.7, 1.4);
      this.nz(o, t, 0.07, 'highpass', 2500, 0, 0.7, 1.0);
      this.tn(o, t, 'sine', 110, 38, 0.32, 1.3);
    } else if (kind === 'rifle') {
      const o = this.out(pos, 0.9, 0.95);
      this.nz(o, t, 0.06, 'highpass', 1800, 0, 0.6, 1.2);
      this.nz(o, t, 0.28, 'lowpass', 3000, 400, 0.8, 1.0);
      this.tn(o, t, 'sine', 140, 45, 0.2, 1.0);
    } else if (kind === 'smg') {
      const o = this.out(pos, 0.6, 0.8);
      this.nz(o, t, 0.05, 'highpass', 1500, 0, 0.6, 0.9);
      this.nz(o, t, 0.14, 'bandpass', 1600, 500, 0.8, 0.8);
      this.tn(o, t, 'sine', 170, 60, 0.11, 0.7);
    } else {
      const o = this.out(pos, 0.75, 0.9);
      this.nz(o, t, 0.05, 'highpass', 1300, 0, 0.6, 1.0);
      this.nz(o, t, 0.18, 'bandpass', 2200, 600, 0.7, 0.9);
      this.tn(o, t, 'sine', 160, 55, 0.14, 0.9);
    }
    // mekanik tık (sürgü)
    const m = this.out(pos, 0, 0.25); this.nz(m, t + 0.03, 0.03, 'bandpass', 4200, 0, 3, 0.6);
  }
  dry(pos) { if (!this.ctx || !this.on) return; const t = this.ctx.currentTime, o = this.out(pos, 0, 0.6); this.nz(o, t, 0.025, 'bandpass', 3500, 0, 4, 0.8); this.tn(o, t, 'square', 1800, 900, 0.02, 0.15); }
  clack(pos, pitch = 1, vol = 0.7) { // metal çarpma (şarjör takma, sürgü)
    if (!this.ctx || !this.on) return; const t = this.ctx.currentTime, o = this.out(pos, 0.08, vol);
    this.nz(o, t, 0.05, 'bandpass', 2600 * pitch, 0, 2.5, 1.0); this.tn(o, t, 'triangle', 900 * pitch, 500 * pitch, 0.05, 0.4);
  }
  magOut(pos) { this.clack(pos, 0.8, 0.5); if (!this.ctx) return; const t = this.ctx.currentTime, o = this.out(pos, 0, 0.3); this.nz(o, t + 0.02, 0.12, 'bandpass', 1200, 600, 2, 0.5); }
  magIn(pos) { this.clack(pos, 1.0, 0.8); if (!this.ctx) return; const t = this.ctx.currentTime, o = this.out(pos, 0, 0.5); this.nz(o, t + 0.04, 0.04, 'bandpass', 3800, 0, 3, 0.8); }
  rack(pos) {
    if (!this.ctx || !this.on) return; const t = this.ctx.currentTime, o = this.out(pos, 0.05, 0.8);
    this.nz(o, t, 0.06, 'bandpass', 2000, 900, 2, 0.8); this.nz(o, t + 0.11, 0.05, 'bandpass', 3000, 0, 3, 1.0); this.tn(o, t + 0.11, 'triangle', 1200, 700, 0.04, 0.3);
  }
  pump(pos, back) {
    if (!this.ctx || !this.on) return; const t = this.ctx.currentTime, o = this.out(pos, 0.05, 0.85);
    this.nz(o, t, 0.08, 'bandpass', back ? 1400 : 2200, back ? 700 : 1100, 1.8, 0.9); this.tn(o, t + 0.05, 'triangle', back ? 600 : 900, 400, 0.05, 0.3);
  }
  shellIn(pos) { if (!this.ctx || !this.on) return; const t = this.ctx.currentTime, o = this.out(pos, 0, 0.6); this.nz(o, t, 0.04, 'bandpass', 1800, 0, 2, 0.8); this.nz(o, t + 0.05, 0.03, 'bandpass', 3200, 0, 3, 0.5); }
  casing(pos, shell) { // yere düşen kovan
    if (!this.ctx || !this.on) return; const t = this.ctx.currentTime, o = this.out(pos, 0, 0.25);
    const f = shell ? 900 : 4200;
    for (let i = 0; i < 3; i++) this.tn(o, t + i * R(0.05, 0.09), 'sine', f * R(0.9, 1.15), f * 0.98, 0.06, 0.4 / (i + 1));
  }
  // ----- vuruşlar -----
  flesh(pos, head) {
    if (!this.ctx || !this.on) return; const t = this.ctx.currentTime, o = this.out(pos, 0.05, head ? 1.0 : 0.7);
    this.nz(o, t, head ? 0.18 : 0.1, 'bandpass', head ? 700 : 900, 250, 1.5, 1.0); this.tn(o, t, 'sine', 120, 50, 0.1, 0.8);
    if (head) this.nz(o, t + 0.01, 0.08, 'highpass', 2500, 0, 0.8, 0.6);
  }
  ricochet(pos) { if (!this.ctx || !this.on) return; const t = this.ctx.currentTime, o = this.out(pos, 0.1, 0.35); this.nz(o, t, 0.05, 'bandpass', 3000, 0, 2, 0.8); if (Math.random() < 0.3) this.tn(o, t, 'sine', R(2500, 4000), R(900, 1600), 0.25, 0.25); }
  wood(pos) { if (!this.ctx || !this.on) return; const t = this.ctx.currentTime, o = this.out(pos, 0.08, 0.6); this.nz(o, t, 0.06, 'bandpass', 900, 0, 2, 1.0); this.tn(o, t, 'triangle', 240, 140, 0.08, 0.5); }
  // ----- zombiler -----
  groan(pos, kind = 'walker') {
    if (!this.ctx || !this.on) return; const c = this.ctx, t = c.currentTime;
    const dur = kind === 'runner' ? R(0.5, 0.9) : kind === 'brute' ? R(1.2, 1.8) : R(0.9, 1.6);
    const o = this.out(pos, 0.2, kind === 'brute' ? 1.1 : 0.75, 2);
    const f0 = kind === 'runner' ? R(170, 240) : kind === 'brute' ? R(55, 75) : R(85, 130);
    const src = c.createOscillator(); src.type = 'sawtooth'; src.frequency.setValueAtTime(f0, t);
    src.frequency.linearRampToValueAtTime(f0 * R(0.75, 1.25), t + dur * 0.5); src.frequency.linearRampToValueAtTime(f0 * R(0.6, 0.9), t + dur);
    const vib = c.createOscillator(); vib.frequency.value = R(5, 9); const vg = c.createGain(); vg.gain.value = f0 * 0.05; vib.connect(vg); vg.connect(src.frequency);
    const nzs = c.createBufferSource(); nzs.buffer = this.noiseBuf; nzs.loop = true; const ng = c.createGain(); ng.gain.value = kind === 'runner' ? 0.7 : 0.35;
    const mix = c.createGain(); mix.gain.value = 1; src.connect(mix); nzs.connect(ng); ng.connect(mix);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.5, t + dur * 0.2); g.gain.linearRampToValueAtTime(0.35, t + dur * 0.7); g.gain.linearRampToValueAtTime(0.0001, t + dur);
    // biçimlendiriciler ("ööh", "aah")
    const forms = Math.random() < 0.5 ? [[600, 7], [1000, 9], [2400, 12]] : [[400, 7], [800, 9], [2600, 12]];
    for (const [ff, q] of forms) { const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = ff * (kind === 'runner' ? 1.25 : kind === 'brute' ? 0.8 : 1); bp.Q.value = q; mix.connect(bp); bp.connect(g); }
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 500; mix.connect(lp); lp.connect(g);
    g.connect(o);
    src.start(t); vib.start(t); nzs.start(t, Math.random()); src.stop(t + dur + 0.1); vib.stop(t + dur + 0.1); nzs.stop(t + dur + 0.1);
  }
  swipe(pos) { if (!this.ctx || !this.on) return; const t = this.ctx.currentTime, o = this.out(pos, 0, 0.7); this.nz(o, t, 0.2, 'bandpass', 600, 1800, 1.2, 0.8, 0.05); }
  plankBreak(pos) {
    if (!this.ctx || !this.on) return; const t = this.ctx.currentTime, o = this.out(pos, 0.15, 1.0, 2);
    this.nz(o, t, 0.25, 'bandpass', 1400, 400, 1.2, 1.0); this.tn(o, t, 'triangle', 180, 90, 0.15, 0.8);
    for (let i = 0; i < 4; i++) this.nz(o, t + R(0.02, 0.18), 0.03, 'bandpass', R(1500, 3500), 0, 3, 0.6);
  }
  hammer(pos) { if (!this.ctx || !this.on) return; const t = this.ctx.currentTime, o = this.out(pos, 0.1, 0.8); for (let i = 0; i < 2; i++) { this.tn(o, t + i * 0.16, 'triangle', 320, 200, 0.07, 0.8); this.nz(o, t + i * 0.16, 0.04, 'bandpass', 2400, 0, 2, 0.6); } }
  hurt() {
    if (!this.ctx || !this.on) return; const t = this.ctx.currentTime, o = this.out(null, 0, 0.9);
    this.tn(o, t, 'sine', 90, 40, 0.3, 1.0); this.nz(o, t, 0.2, 'lowpass', 600, 200, 0.7, 0.9);
  }
  heartbeat() {
    if (!this.ctx || !this.on) return; const t = this.ctx.currentTime, o = this.out(null, 0, 0.6);
    this.tn(o, t, 'sine', 60, 40, 0.12, 0.9); this.tn(o, t + 0.22, 'sine', 55, 38, 0.14, 0.7);
  }
  // ----- arayüz / round -----
  ui(ok = true) { if (!this.ctx || !this.on) return; const t = this.ctx.currentTime, o = this.out(null, 0, 0.4); if (ok) { this.tn(o, t, 'sine', 880, 0, 0.08, 0.5); this.tn(o, t + 0.07, 'sine', 1320, 0, 0.12, 0.4); } else { this.tn(o, t, 'square', 180, 150, 0.18, 0.25); } }
  buy() { if (!this.ctx || !this.on) return; const t = this.ctx.currentTime, o = this.out(null, 0.1, 0.5); this.clack(null, 0.7, 0.6); [660, 990, 1320].forEach((f, i) => this.tn(o, t + 0.1 + i * 0.07, 'triangle', f, 0, 0.25, 0.4)); }
  upgrade() { if (!this.ctx || !this.on) return; const t = this.ctx.currentTime, o = this.out(null, 0.3, 0.6); this.nz(o, t, 0.4, 'bandpass', 300, 3000, 1.5, 0.6, 0.1); [523, 659, 784, 1046].forEach((f, i) => this.tn(o, t + 0.25 + i * 0.09, 'sine', f, 0, 0.5, 0.35)); }
  roundStart() {
    if (!this.ctx || !this.on) return; const c = this.ctx, t = c.currentTime, o = this.out(null, 0.6, 0.9);
    this.tn(o, t, 'sine', 55, 30, 2.5, 1.2, 0.02); this.nz(o, t, 1.2, 'lowpass', 300, 60, 0.7, 0.9);
    [110, 116.5, 164.8].forEach(f => this.tn(o, t + 0.1, 'sawtooth', f, f * 0.98, 3.2, 0.09, 0.8));
    this.tn(o, t + 0.05, 'triangle', 220, 0, 2.0, 0.4); // çan
  }
  roundEnd() { if (!this.ctx || !this.on) return; const t = this.ctx.currentTime, o = this.out(null, 0.6, 0.7); [196, 247, 294].forEach((f, i) => this.tn(o, t + i * 0.25, 'triangle', f, 0, 2.2, 0.35, 0.01)); }
  gameOver() { if (!this.ctx || !this.on) return; const t = this.ctx.currentTime, o = this.out(null, 0.7, 0.9); [147, 139, 131, 98].forEach((f, i) => this.tn(o, t + i * 0.5, 'sawtooth', f, f * 0.97, 1.6, 0.12, 0.3)); this.tn(o, t, 'sine', 50, 25, 4, 1.0); }
  // ----- ortam -----
  ambience() {
    const c = this.ctx, t = c.currentTime;
    // rüzgâr
    const w = c.createBufferSource(); w.buffer = this.noiseBuf; w.loop = true;
    const wf = c.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 380; wf.Q.value = 0.6;
    const wg = c.createGain(); wg.gain.value = 0.07;
    const lfo = c.createOscillator(); lfo.frequency.value = 0.07; const lg = c.createGain(); lg.gain.value = 220; lfo.connect(lg); lg.connect(wf.frequency);
    const lfo2 = c.createOscillator(); lfo2.frequency.value = 0.11; const lg2 = c.createGain(); lg2.gain.value = 0.04; lfo2.connect(lg2); lg2.connect(wg.gain);
    w.connect(wf); wf.connect(wg); wg.connect(this.master); w.start(t); lfo.start(t); lfo2.start(t);
    // floresan vızıltısı (sundurmadan)
    const hum = c.createOscillator(); hum.type = 'sawtooth'; hum.frequency.value = 100; const hf = c.createBiquadFilter(); hf.type = 'bandpass'; hf.frequency.value = 200; hf.Q.value = 3;
    const hg = this.out({ x: 0, y: 4.3, z: 0 }, 0, 0.018, 1); hum.connect(hf); hf.connect(hg); hum.start(t);
    this.humGain = hg;
    // cırcır böcekleri
    this.cricketT = 0;
  }
  tick(dt) {
    if (!this.ctx || !this.on) return;
    this.cricketT -= dt;
    if (this.cricketT < 0) {
      this.cricketT = R(0.6, 2.4); const t = this.ctx.currentTime, a = Math.random() * 6.28, d = R(15, 30);
      const o = this.out({ x: Math.cos(a) * d, y: 0.2, z: Math.sin(a) * d }, 0, 0.12, 4);
      const n = 2 + (Math.random() * 3 | 0); for (let i = 0; i < n; i++) this.tn(o, t + i * 0.07, 'sine', R(4300, 4600), 0, 0.04, 0.3);
    }
  }
}
