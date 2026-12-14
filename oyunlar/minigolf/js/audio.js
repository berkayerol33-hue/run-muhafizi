// Web Audio ile üretilen sesler: vuruş, duvar, delik, su, ortam (dalga, ağustos böceği, martı).
export class Sound {
  constructor() { this.ctx = null; this.on = true; }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext; if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain(); this.master.gain.value = 0.9; this.master.connect(this.ctx.destination);
    const n = this.ctx.sampleRate * 2, b = this.ctx.createBuffer(1, n, this.ctx.sampleRate), d = b.getChannelData(0);
    let last = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = w; }
    this.noise = b;
    const bn = this.ctx.createBuffer(1, n, this.ctx.sampleRate), dd = bn.getChannelData(0); last = 0;
    for (let i = 0; i < n; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; dd[i] = last * 3.5; }
    this.brown = bn;
  }
  // 3B konumlu çıkış
  out(pos) {
    const c = this.ctx;
    if (!pos || !c.createPanner) return this.master;
    const p = c.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 1.2; p.rolloffFactor = 1;
    if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; } else p.setPosition(pos.x, pos.y, pos.z);
    p.connect(this.master); return p;
  }
  listener(pos, fwd, up) {
    if (!this.ctx) return; const L = this.ctx.listener;
    if (L.positionX) {
      const t = this.ctx.currentTime;
      L.positionX.setTargetAtTime(pos.x, t, 0.02); L.positionY.setTargetAtTime(pos.y, t, 0.02); L.positionZ.setTargetAtTime(pos.z, t, 0.02);
      L.forwardX.setTargetAtTime(fwd.x, t, 0.02); L.forwardY.setTargetAtTime(fwd.y, t, 0.02); L.forwardZ.setTargetAtTime(fwd.z, t, 0.02);
      L.upX.setTargetAtTime(up.x, t, 0.02); L.upY.setTargetAtTime(up.y, t, 0.02); L.upZ.setTargetAtTime(up.z, t, 0.02);
    } else if (L.setPosition) { L.setPosition(pos.x, pos.y, pos.z); L.setOrientation(fwd.x, fwd.y, fwd.z, up.x, up.y, up.z); }
  }
  tone(freq, dur, vol, type = 'sine', pos, t0 = 0, slide = 0) {
    if (!this.ctx || !this.on) return; const c = this.ctx, t = c.currentTime + t0;
    const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.out(pos)); o.start(t); o.stop(t + dur + 0.02);
  }
  burst(dur, vol, filt, freq, q, pos, t0 = 0, buf) {
    if (!this.ctx || !this.on) return; const c = this.ctx, t = c.currentTime + t0;
    const s = c.createBufferSource(); s.buffer = buf || this.noise; s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = c.createBiquadFilter(); f.type = filt; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.out(pos)); s.start(t, Math.random()); s.stop(t + dur + 0.05);
    return f;
  }
  putt(speed, pos) {
    const v = Math.min(1, 0.25 + speed / 4);
    this.tone(1250, 0.05, 0.35 * v, 'triangle', pos, 0, 0.6);
    this.tone(520, 0.08, 0.25 * v, 'sine', pos, 0, 0.8);
    this.burst(0.04, 0.4 * v, 'bandpass', 3200, 1.2, pos);
  }
  wall(speed, pos) { const v = Math.min(1, speed / 2.5); this.tone(260 + Math.random() * 40, 0.09, 0.28 * v + 0.05, 'triangle', pos, 0, 0.7); this.burst(0.05, 0.2 * v, 'bandpass', 900, 2, pos); }
  stone(speed, pos) { const v = Math.min(1, speed / 2.5); this.tone(700, 0.05, 0.25 * v + 0.05, 'square', pos, 0, 0.5); this.burst(0.04, 0.25 * v, 'highpass', 2500, 1, pos); }
  cup(pos) {
    for (let i = 0; i < 4; i++) { this.tone(1700 + i * 230, 0.05, 0.22 - i * 0.04, 'triangle', pos, 0.02 + i * 0.06 + Math.random() * 0.02, 0.8); this.burst(0.03, 0.15, 'bandpass', 4000, 3, pos, 0.02 + i * 0.06); }
    this.tone(180, 0.18, 0.25, 'sine', pos, 0.05, 0.6);
  }
  lip(pos) { this.tone(1500, 0.04, 0.15, 'triangle', pos); }
  splash(pos) { const f = this.burst(0.7, 0.6, 'lowpass', 2500, 0.7, pos); if (f) f.frequency.exponentialRampToValueAtTime(300, this.ctx.currentTime + 0.6); this.burst(0.25, 0.25, 'bandpass', 1200, 2, pos, 0.05); }
  chime(notes, gap = 0.11, vol = 0.18) { notes.forEach((n, i) => { this.tone(n, 0.5, vol, 'sine', null, i * gap); this.tone(n * 2, 0.3, vol * 0.3, 'triangle', null, i * gap); }); }
  shell() { this.chime([1318, 1568, 2093, 2637], 0.07, 0.12); }
  holeDone(diff) {
    if (diff <= -2) this.chime([523, 659, 784, 1046, 1318, 1568], 0.09, 0.2);
    else if (diff === -1) this.chime([659, 784, 1046], 0.1);
    else if (diff === 0) this.chime([784, 1046], 0.12, 0.14);
    else this.chime([440, 392], 0.15, 0.1);
  }
  turn() { this.tone(880, 0.12, 0.1, 'sine'); this.tone(1320, 0.18, 0.08, 'sine', null, 0.08); }
  // ortam sesleri: dalgalar, rüzgâr, ağustos böcekleri (öğlen), martılar
  ambience(preset) {
    if (!this.ctx || this.amb) return; const c = this.ctx;
    const g = c.createGain(); g.gain.value = 0.0; g.connect(this.master); this.amb = g;
    g.gain.setTargetAtTime(1, c.currentTime, 1.5);
    const waves = c.createBufferSource(); waves.buffer = this.brown; waves.loop = true;
    const wf = c.createBiquadFilter(); wf.type = 'lowpass'; wf.frequency.value = 700;
    const wg = c.createGain(); wg.gain.value = 0.18;
    const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 0.11; lg.gain.value = 0.12; lfo.connect(lg); lg.connect(wg.gain); lfo.start();
    const wp = this.out({ x: -45, y: 2, z: -8 }); waves.connect(wf); wf.connect(wg); wg.connect(wp); waves.start();
    const wind = c.createBufferSource(); wind.buffer = this.noise; wind.loop = true;
    const wnf = c.createBiquadFilter(); wnf.type = 'bandpass'; wnf.frequency.value = 450; wnf.Q.value = 0.6;
    const wng = c.createGain(); wng.gain.value = 0.025; wind.connect(wnf); wnf.connect(wng); wng.connect(g); wind.start();
    if (preset === 'noon') {
      const cic = c.createBufferSource(); cic.buffer = this.noise; cic.loop = true;
      const cf = c.createBiquadFilter(); cf.type = 'bandpass'; cf.frequency.value = 5200; cf.Q.value = 6;
      const cg = c.createGain(); cg.gain.value = 0.0;
      const am = c.createOscillator(), ag = c.createGain(); am.frequency.value = 38; ag.gain.value = 0.02; am.connect(ag); ag.connect(cg.gain); am.start();
      cic.connect(cf); cf.connect(cg); cg.connect(this.out({ x: 15, y: 9, z: -6 })); cic.start();
    } else {
      // akşam: cırcır böceği
      this.cricketT = setInterval(() => { for (let i = 0; i < 3; i++) this.tone(4400, 0.025, 0.012, 'sine', { x: 10 + Math.random() * 10, y: 8, z: -20 + Math.random() * 20 }, i * 0.06); }, 900);
    }
    this.gullT = setInterval(() => {
      if (Math.random() < 0.45) { const p = { x: -50 + Math.random() * 30, y: 24, z: -30 + Math.random() * 40 }; this.tone(1400, 0.35, 0.05, 'sawtooth', p, 0, 0.62); this.tone(1300, 0.3, 0.04, 'sawtooth', p, 0.42, 0.6); }
    }, 7000);
  }
}
