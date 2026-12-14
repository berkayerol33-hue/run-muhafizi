// Çelik Eldiven — Web Audio ile üretilen sesler (kayıt dosyası yok)
export class Ses {
  constructor() { this.ctx = null; this.on = true; this.crowdLvl = 0.05; this.music = false; }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.out = ctx.createDynamicsCompressor();
    this.out.threshold.value = -14; this.out.ratio.value = 4;
    this.master = ctx.createGain(); this.master.gain.value = 0.9;
    this.master.connect(this.out); this.out.connect(ctx.destination);
    // gürültü tamponu
    const len = ctx.sampleRate * 2, b = ctx.createBuffer(1, len, ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noise = b;
    // kalabalık uğultusu (pembe gürültü)
    const cl = ctx.sampleRate * 4, cb = ctx.createBuffer(2, cl, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const cd = cb.getChannelData(ch); let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < cl; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0526;
        cd[i] = (b0 + b1 + b2 + w * 0.1848) * 0.18;
      }
    }
    const src = ctx.createBufferSource(); src.buffer = cb; src.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 520; bp.Q.value = 0.6;
    this.crowdG = ctx.createGain(); this.crowdG.gain.value = 0;
    src.connect(bp); bp.connect(this.crowdG); this.crowdG.connect(this.master); src.start();
    // tezahürat katmanı
    const src2 = ctx.createBufferSource(); src2.buffer = cb; src2.loop = true; src2.playbackRate.value = 1.3;
    const bp2 = ctx.createBiquadFilter(); bp2.type = 'bandpass'; bp2.frequency.value = 1100; bp2.Q.value = 0.8;
    this.cheerG = ctx.createGain(); this.cheerG.gain.value = 0;
    src2.connect(bp2); bp2.connect(this.cheerG); this.cheerG.connect(this.master); src2.start();
    this.setCrowd(this.crowdLvl);
  }
  get t() { return this.ctx ? this.ctx.currentTime : 0; }
  setListener(p, f, u) {
    if (!this.ctx) return;
    const L = this.ctx.listener;
    if (L.positionX) {
      const t = this.t;
      L.positionX.setTargetAtTime(p.x, t, 0.01); L.positionY.setTargetAtTime(p.y, t, 0.01); L.positionZ.setTargetAtTime(p.z, t, 0.01);
      L.forwardX.setTargetAtTime(f.x, t, 0.01); L.forwardY.setTargetAtTime(f.y, t, 0.01); L.forwardZ.setTargetAtTime(f.z, t, 0.01);
      L.upX.setTargetAtTime(u.x, t, 0.01); L.upY.setTargetAtTime(u.y, t, 0.01); L.upZ.setTargetAtTime(u.z, t, 0.01);
    } else if (L.setPosition) { L.setPosition(p.x, p.y, p.z); L.setOrientation(f.x, f.y, f.z, u.x, u.y, u.z); }
  }
  dest(pos, vol) {
    const g = this.ctx.createGain(); g.gain.value = vol;
    if (pos) {
      const p = this.ctx.createPanner();
      p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 0.6; p.rolloffFactor = 0.8;
      if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; } else p.setPosition(pos.x, pos.y, pos.z);
      g.connect(p); p.connect(this.master);
    } else g.connect(this.master);
    return g;
  }
  nz(to, t0, dur, type, f0, f1, q, a0, rate = 1) {
    const c = this.ctx, s = c.createBufferSource(); s.buffer = this.noise; s.playbackRate.value = rate;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(f0, t0); if (f1) f.frequency.exponentialRampToValueAtTime(f1, t0 + dur); f.Q.value = q;
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(a0, t0 + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    s.connect(f); f.connect(g); g.connect(to); s.start(t0, Math.random() * 1.5); s.stop(t0 + dur + 0.05);
  }
  tone(to, t0, dur, type, f0, f1, a0, attack = 0.004) {
    const c = this.ctx, o = c.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t0); if (f1) o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(a0, t0 + attack); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(to); o.start(t0); o.stop(t0 + dur + 0.05);
  }
  ok() { return this.ctx && this.on; }
  // Yumruk isabeti: kalın tok darbe + deri şaklaması
  hit(pos, power = 0.6, body = false) {
    if (!this.ok()) return; const t = this.t, d = this.dest(pos, 0.9);
    this.tone(d, t, 0.2, 'sine', body ? 95 : 120, 42, 0.9 * power + 0.2);
    this.nz(d, t, 0.13, 'lowpass', body ? 700 : 1100, 180, 0.7, 0.8 * power + 0.2);
    this.nz(d, t, 0.035, 'highpass', 2500, 0, 0.5, 0.35 * power + 0.1);
  }
  block(pos) {
    if (!this.ok()) return; const t = this.t, d = this.dest(pos, 0.7);
    this.nz(d, t, 0.07, 'bandpass', 1700, 900, 1.2, 0.7);
    this.tone(d, t, 0.09, 'triangle', 190, 110, 0.35);
  }
  mitt(pos, perfect) {
    if (!this.ok()) return; const t = this.t, d = this.dest(pos, 0.9);
    this.nz(d, t, 0.05, 'highpass', 1600, 0, 0.7, 0.9);
    this.tone(d, t, 0.11, 'sine', 210, 90, 0.7);
    if (perfect) this.tone(this.dest(null, 0.18), t + 0.02, 0.2, 'sine', 1320, 0, 0.5);
  }
  whoosh(pos) {
    if (!this.ok()) return; const t = this.t, d = this.dest(pos, 0.8);
    this.nz(d, t, 0.26, 'bandpass', 380, 1600, 2.2, 0.55);
  }
  hurt() {
    if (!this.ok()) return; const t = this.t, d = this.dest(null, 0.8);
    this.tone(d, t, 0.32, 'sine', 80, 35, 1);
    this.nz(d, t, 0.18, 'lowpass', 600, 120, 0.6, 0.9);
    this.tone(d, t + 0.02, 0.6, 'sine', 2900, 2700, 0.06, 0.02);
  }
  bell(n = 3) {
    if (!this.ok()) return; const t = this.t, d = this.dest(null, 0.5);
    for (let k = 0; k < n; k++) {
      const t0 = t + k * 0.32;
      [[1, 0.6], [2.76, 0.25], [5.4, 0.14], [8.93, 0.07]].forEach(([m, a]) => this.tone(d, t0, 2.4 - k * 0.3, 'sine', 640 * m, 0, a, 0.002));
      this.nz(d, t0, 0.03, 'highpass', 4000, 0, 0.5, 0.4);
    }
  }
  beep(hi = false) {
    if (!this.ok()) return; const t = this.t, d = this.dest(null, 0.25);
    this.tone(d, t, 0.14, 'square', hi ? 1180 : 760, 0, 0.35);
  }
  click() {
    if (!this.ok()) return; const t = this.t, d = this.dest(null, 0.4);
    this.tone(d, t, 0.06, 'triangle', 900, 600, 0.5);
  }
  thud(pos) {
    if (!this.ok()) return; const t = this.t, d = this.dest(pos, 1);
    this.tone(d, t, 0.45, 'sine', 70, 30, 1);
    this.nz(d, t, 0.35, 'lowpass', 500, 80, 0.5, 0.9);
  }
  setCrowd(v) {
    this.crowdLvl = v;
    if (this.ctx && this.crowdG) this.crowdG.gain.setTargetAtTime(this.on ? v : 0, this.t, 0.5);
  }
  cheer(amount = 0.5, dur = 1.6) {
    if (!this.ok() || !this.cheerG) return; const t = this.t;
    this.cheerG.gain.cancelScheduledValues(t);
    this.cheerG.gain.setTargetAtTime(0.12 * amount, t, 0.08);
    this.cheerG.gain.setTargetAtTime(0, t + dur, 0.6);
    this.crowdG.gain.setTargetAtTime(this.crowdLvl * (1 + amount), t, 0.1);
    this.crowdG.gain.setTargetAtTime(this.crowdLvl, t + dur, 0.8);
  }
  // Antrenman ritmi: basit davul ve bas
  startMusic(bpm = 124) {
    if (!this.ctx || this.music) return;
    this.music = true; this.bpm = bpm; this.nextBeat = this.t + 0.1; this.beatN = 0;
    this.musicG = this.ctx.createGain(); this.musicG.gain.value = 0.3; this.musicG.connect(this.master);
  }
  stopMusic() { this.music = false; if (this.musicG) { this.musicG.gain.setTargetAtTime(0, this.t, 0.2); } }
  tick() {
    if (!this.music || !this.ctx || !this.on) return;
    const spb = 60 / this.bpm / 2, bass = [55, 55, 65.4, 49];
    while (this.nextBeat < this.t + 0.2) {
      const t = this.nextBeat, n = this.beatN, d = this.musicG;
      if (n % 2 === 0) this.tone(d, t, 0.22, 'sine', 140, 45, 0.9);
      if (n % 4 === 2) this.nz(d, t, 0.14, 'bandpass', 1800, 900, 0.8, 0.35);
      this.nz(d, t, 0.03, 'highpass', 7000, 0, 0.6, n % 2 ? 0.22 : 0.12);
      if (n % 2 === 1) this.tone(d, t, spb * 0.9, 'sawtooth', bass[(n >> 3) % 4], 0, 0.08, 0.01);
      this.nextBeat += spb; this.beatN++;
    }
  }
  say(text) {
    try {
      if (!this.on || !window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
      const u = new SpeechSynthesisUtterance(text); u.lang = 'tr-TR'; u.rate = 1.15; u.volume = 0.9;
      speechSynthesis.cancel(); speechSynthesis.speak(u);
    } catch (e) {}
  }
}
