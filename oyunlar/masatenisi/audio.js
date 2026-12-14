// Spin Salonu — Web Audio ile üretilen sesler (kayıt yok, hepsi kodla sentezlenir)
let ctx = null, master = null, reverbIn = null, ambGain = null;
const bufs = {};

function noiseBuf(len, fn) {
  const b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * len), ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = fn(i / ctx.sampleRate, i);
  return b;
}
// kısa, tok vuruş: rezonanslı darbe + gürültü
function knock(len, freqs, decay, noise, click = 0.4) {
  return noiseBuf(len, (t) => {
    let s = 0;
    for (const [f, a] of freqs) s += Math.sin(2 * Math.PI * f * t) * a;
    const env = Math.exp(-t * decay);
    const n = (Math.random() * 2 - 1) * noise * Math.exp(-t * decay * 2.5);
    const c = t < 0.0015 ? click * (1 - t / 0.0015) : 0;
    return (s * env + n + c) * 0.9;
  });
}

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
  // salon yankısı: üretilmiş dürtü yanıtı
  const conv = ctx.createConvolver();
  const len = 1.6, ir = ctx.createBuffer(2, Math.floor(ctx.sampleRate * len), ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    for (let i = 0; i < d.length; i++) { const t = i / ctx.sampleRate; d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t / len, 2.6) * (t < 0.012 ? 0 : 1); }
  }
  conv.buffer = ir;
  const rg = ctx.createGain(); rg.gain.value = 0.22;
  reverbIn = ctx.createGain(); reverbIn.connect(conv); conv.connect(rg); rg.connect(master);

  bufs.table = knock(0.09, [[2650, 0.5], [4100, 0.3], [1250, 0.25]], 70, 0.35, 0.6);
  bufs.paddle = knock(0.11, [[1150, 0.45], [1900, 0.35], [3300, 0.15]], 55, 0.45, 0.5);
  bufs.paddleSoft = knock(0.1, [[820, 0.5], [1450, 0.3]], 60, 0.25, 0.2);
  bufs.net = noiseBuf(0.14, (t) => (Math.random() * 2 - 1) * Math.exp(-t * 35) * 0.5 + Math.sin(2 * Math.PI * 310 * t) * Math.exp(-t * 40) * 0.4);
  bufs.floor = knock(0.12, [[1700, 0.4], [3000, 0.2], [600, 0.3]], 45, 0.25, 0.3);
  bufs.edge = knock(0.08, [[900, 0.5], [2200, 0.3]], 80, 0.3, 0.5);
  bufs.ui = noiseBuf(0.08, (t) => Math.sin(2 * Math.PI * (880 + 600 * t) * t) * Math.exp(-t * 40) * 0.35);

  // ortam: havalandırma uğultusu + uzak salon mırıltısı
  const amb = noiseBuf(4, () => Math.random() * 2 - 1);
  const src = ctx.createBufferSource(); src.buffer = amb; src.loop = true;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380;
  ambGain = ctx.createGain(); ambGain.gain.value = 0.05;
  src.connect(lp); lp.connect(ambGain); ambGain.connect(master); ambGain.connect(reverbIn);
  src.start();
}

export function setListener(pos, fwd, up) {
  if (!ctx) return;
  const l = ctx.listener, t = ctx.currentTime;
  if (l.positionX) {
    l.positionX.setValueAtTime(pos.x, t); l.positionY.setValueAtTime(pos.y, t); l.positionZ.setValueAtTime(pos.z, t);
    l.forwardX.setValueAtTime(fwd.x, t); l.forwardY.setValueAtTime(fwd.y, t); l.forwardZ.setValueAtTime(fwd.z, t);
    l.upX.setValueAtTime(up.x, t); l.upY.setValueAtTime(up.y, t); l.upZ.setValueAtTime(up.z, t);
  } else if (l.setPosition) { l.setPosition(pos.x, pos.y, pos.z); l.setOrientation(fwd.x, fwd.y, fwd.z, up.x, up.y, up.z); }
}

// 3B konumlu ses
export function play(name, pos, vol = 1, rate = 1) {
  if (!ctx || !bufs[name] || ctx.state !== 'running') return;
  const s = ctx.createBufferSource(); s.buffer = bufs[name];
  s.playbackRate.value = rate * (0.96 + Math.random() * 0.08);
  const g = ctx.createGain(); g.gain.value = Math.min(1.4, vol);
  s.connect(g);
  if (pos) {
    const p = ctx.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 0.6; p.rolloffFactor = 1.1;
    if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; } else p.setPosition(pos.x, pos.y, pos.z);
    g.connect(p); p.connect(master);
  } else g.connect(master);
  g.connect(reverbIn);
  s.start();
}

// kalabalık alkışı (oyun/maç sonu) ve hafif "ooh"
export function cheer(strength = 1) {
  if (!ctx || ctx.state !== 'running') return;
  const len = 1.8 + strength;
  const b = noiseBuf(len, (t, i) => {
    const clap = Math.random() < 0.02 * strength ? 1 : 0;
    return ((Math.random() * 2 - 1) * 0.25 + clap * (Math.random() * 2 - 1)) * Math.min(1, t * 4) * Math.max(0, 1 - t / len);
  });
  const s = ctx.createBufferSource(); s.buffer = b;
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1800; bp.Q.value = 0.6;
  const g = ctx.createGain(); g.gain.value = 0.35 * strength;
  s.connect(bp); bp.connect(g); g.connect(master); g.connect(reverbIn);
  s.start();
}

export function chime(up = true) {
  if (!ctx || ctx.state !== 'running') return;
  const t0 = ctx.currentTime;
  const notes = up ? [659, 988] : [523, 392];
  notes.forEach((f, i) => {
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t0 + i * 0.12); g.gain.linearRampToValueAtTime(0.12, t0 + i * 0.12 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0008, t0 + i * 0.12 + 0.5);
    o.connect(g); g.connect(master); g.connect(reverbIn); o.start(t0 + i * 0.12); o.stop(t0 + i * 0.12 + 0.55);
  });
}
