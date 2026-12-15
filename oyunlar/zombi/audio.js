// Son Mevzi — Web Audio ile kodla üretilen, uzamsal (HRTF) sesler. Dış ses dosyası, örnek kayıt yok.
// Zombi sesleri kaynak–süzgeç modeliyle (gırtlak darbesi + formantlar + ıslak hırıltı) örnek örnek hesaplanıp
// tamponlara yazılır (banka); her zombinin kendi ses rengi (perde, tını) vardır. Ayak sesi, tahta kırılması, ceset düşmesi,
// şarjör/sürgü mekanizmaları da modal (sönümlü titreşim) sentezle önceden hesaplanır. Ortam: rüzgâr, uzak siren ve köpekler,
// tabela gıcırtısı, cırcır böcekleri, floresan vızıltısı (arızalı tüple eşzamanlı).
const R = (a, b) => a + Math.random() * (b - a);
const pickR = a => a[Math.random() * a.length | 0];
// Bütün sentez kodu tek, kendine yeterli bir fonksiyonda: aynı kod Web Worker içinde de çalışır (ana iş parçacığı takılmaz)
function dspLib() {
const R = (a, b) => a + Math.random() * (b - a);
const TAU = Math.PI * 2;
const pickR = a => a[Math.random() * a.length | 0];
const sst = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerpA = (arr, u) => { if (arr.length === 1) return arr[0]; const p = Math.min(0.9999, Math.max(0, u)) * (arr.length - 1), k = p | 0, f = p - k, s = f * f * (3 - 2 * f); return arr[k] + (arr[k + 1] - arr[k]) * s; };

// formantlar (F1..F4, Hz)
const VOW = { uh: [640, 1190, 2390, 3300], aa: [730, 1090, 2440, 3400], oo: [330, 870, 2240, 3200], oh: [560, 860, 2410, 3300], er: [490, 1350, 1690, 3200], ae: [660, 1720, 2410, 3400], ih: [420, 1900, 2550, 3500] };

// ---------- çevrimdışı DSP (Float32Array üretir) ----------
function finish(d, peak = 0.9, fadeIn = 0.002, fadeOut = 0.03, sr = 22050) {
  let hp = 0, prev = 0; for (let i = 0; i < d.length; i++) { const x = d[i]; hp = 0.995 * (hp + x - prev); prev = x; d[i] = hp; } // DC sil
  let mx = 0; for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > mx) mx = a; }
  const k = mx > 1e-6 ? peak / mx : 0, fi = Math.floor(sr * fadeIn), fo = Math.floor(sr * fadeOut);
  for (let i = 0; i < d.length; i++) { let g = k; if (i < fi) g *= i / fi; const r = d.length - 1 - i; if (r < fo) g *= r / fo; d[i] *= g; }
  return d;
}
// Kaynak–süzgeç ses: o = { dur, f0:[..], vow:[..], fs, fry, rough, rattle, breath, voiced, gurgle, drive, jit, shimmer, vib, att, rel, bw }
function voice(sr, o) {
  const n = Math.floor(sr * o.dur), d = new Float32Array(n), VW = o.vow.map(v => VOW[v]), fs = o.fs || 1, bwk = o.bw || 1;
  const a1 = new Float64Array(4), a2 = new Float64Array(4), gg = new Float64Array(4), y1 = new Float64Array(4), y2 = new Float64Array(4), AMP = [1, 0.62, 0.34, 0.18];
  let ph = 0, phS = 0, jit = 0, amp = 1, prevGl = 0, tilt = 0, sw = 0, swT = 0, swV = 0;
  const voiced = o.voiced == null ? 1 : o.voiced, rf = R(22, 38), phase0 = R(0, 6);
  for (let i = 0; i < n; i++) {
    const t = i / sr, u = t / o.dur;
    if ((i & 31) === 0) {
      const p = Math.min(0.9999, u) * (VW.length - 1), k = Math.min(VW.length - 2, p | 0), f = VW.length > 1 ? p - k : 0, s = f * f * (3 - 2 * f);
      for (let j = 0; j < 4; j++) {
        const A = VW[k][j], B = VW.length > 1 ? VW[k + 1][j] : A, F = (A + (B - A) * s) * fs * (1 + 0.025 * Math.sin(t * (2 + j) + phase0 + j));
        const bw = (55 + F * 0.07) * bwk, r = Math.exp(-Math.PI * bw / sr); a1[j] = 2 * r * Math.cos(TAU * F / sr); a2[j] = -r * r; gg[j] = (1 - r);
      }
    }
    jit += (Math.random() - 0.5) * 0.006 * (o.jit || 1); jit *= 0.997;
    const f0 = Math.max(20, lerpA(o.f0, u) * (1 + jit + (o.vib || 0) * Math.sin(TAU * 5.3 * t + phase0)));
    ph += f0 / sr; phS += f0 / sr * 0.5;
    if (ph >= 1) { ph -= 1; amp = 1 - (o.shimmer || 0.15) * Math.random(); if (o.fry && Math.random() < o.fry * 0.45) amp *= R(0.05, 0.35); }
    const op = 0.62, gl = ph < op ? 0.5 * (1 - Math.cos(Math.PI * ph / op)) : Math.cos(Math.PI * (ph - op) / (2 * (1 - op)));
    let src = (gl - prevGl) * sr / (f0 * 4) * amp; prevGl = gl;
    tilt += 0.55 * (src - tilt); src = tilt; // spektral eğim
    src *= 1 + (o.rough || 0) * Math.sin(TAU * phS) + (o.rattle || 0) * Math.sin(TAU * rf * t);
    const wn = Math.random() * 2 - 1;
    const exc = src * voiced + wn * (o.breath || 0) * (0.35 + 0.65 * gl);
    let v = 0;
    for (let j = 0; j < 4; j++) { const y = gg[j] * exc + a1[j] * y1[j] + a2[j] * y2[j]; y2[j] = y1[j]; y1[j] = y; v += y * AMP[j]; }
    // zarf + rastgele kabarma
    swT -= 1; if (swT <= 0) { swT = sr * R(0.08, 0.25); swV = R(-0.25, 0.15); } sw += (swV - sw) * 0.0008;
    const env = sst(0, o.att || 0.12, u) * (1 - sst(1 - (o.rel || 0.3), 1, u)) * (1 + sw);
    d[i] = v * env;
  }
  finish(d, 0.8, 0.003, 0.02, sr);
  if (o.gurgle) { // ıslak hırıltı: düzensiz kesilme + kabarcık cıvıltıları
    let lpn = 0, bT = 1, bF = 0, bA = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr, u = t / o.dur; lpn += 0.015 * ((Math.random() * 2 - 1) - lpn);
      d[i] *= 1 - o.gurgle * 0.55 * Math.min(1, Math.max(0, lpn * 8));
      if (Math.random() < o.gurgle * 45 / sr) { bT = 0; bF = R(180, 650); bA = R(0.15, 0.55) * o.gurgle; }
      if (bT < 0.03) { d[i] += bA * Math.sin(TAU * bF * bT * (1 + bT * 35)) * Math.exp(-bT / 0.008) * sst(0, 0.1, u) * (1 - sst(0.85, 1, u)); bT += 1 / sr; }
    }
  }
  if (o.drive) { const dk = Math.tanh(o.drive); for (let i = 0; i < n; i++) d[i] = Math.tanh(d[i] * o.drive) / dk; }
  return finish(d, 0.9, 0.003, 0.03, sr);
}
// Sönümlü kipler (modal) + sürtünme gürültüsü: mekanik tıkırtılar, tahta, metal
// ev: { t, a, m:[[f,decay],...], nz, nd }  fr: { t0, t1, a, f, q }
function modal(sr, dur, ev = [], fr = []) {
  const n = Math.floor(sr * dur), d = new Float32Array(n);
  for (const e of ev) {
    const s0 = Math.floor(e.t * sr);
    for (const [f, dec, ga = 1] of e.m) { const w = TAU * f * R(0.985, 1.015) / sr, ph = R(0, 6), L = Math.min(n - s0, Math.floor(dec * 7 * sr)); for (let i = 0; i < L; i++) d[s0 + i] += e.a * ga * Math.sin(w * i + ph) * Math.exp(-i / (dec * sr)) * Math.min(1, i / 6); }
    if (e.nz) { const L = Math.min(n - s0, Math.floor((e.nd || 0.004) * 6 * sr)); let hp = 0, pv = 0; for (let i = 0; i < L; i++) { const w = Math.random() * 2 - 1; hp = 0.7 * (hp + w - pv); pv = w; d[s0 + i] += e.a * e.nz * hp * Math.exp(-i / ((e.nd || 0.004) * sr)); } }
  }
  for (const f of fr) { // sürtünme: bant geçiren gürültü, pürüzlü
    const s0 = Math.floor(f.t0 * sr), s1 = Math.min(n, Math.floor(f.t1 * sr)); let lo = 0, bd = 0; const ff = 2 * Math.sin(Math.PI * f.f / sr), q = 1 / (f.q || 2);
    for (let i = s0; i < s1; i++) { const u = (i - s0) / (s1 - s0), w = Math.random() * 2 - 1, hi = w - lo - q * bd; bd += ff * hi; lo += ff * bd; const grain = Math.random() < 0.08 ? 2.2 : 1; d[i] += bd * f.a * Math.sin(Math.PI * u) * grain * (f.rise ? u : 1); }
  }
  return d;
}
// rezonatör grubu (tahta, metal gövde) uygulanmış uyarım
function resonate(sr, x, modes, mix = 1) {
  const out = new Float32Array(x.length);
  for (const [f, q, g] of modes) { const r = Math.exp(-Math.PI * (f / q) / sr), a1 = 2 * r * Math.cos(TAU * f / sr), a2 = -r * r; let y1 = 0, y2 = 0; for (let i = 0; i < x.length; i++) { const y = (1 - r) * x[i] + a1 * y1 + a2 * y2; y2 = y1; y1 = y; out[i] += y * g; } }
  for (let i = 0; i < x.length; i++) out[i] = out[i] * mix + x[i] * (1 - mix);
  return out;
}
function svfBP(x, f, q, sr) { const out = new Float32Array(x.length), ff = 2 * Math.sin(Math.PI * Math.min(f, sr * 0.22) / sr), qq = 1 / q; let lo = 0, bd = 0; for (let i = 0; i < x.length; i++) { const hi = x[i] - lo - qq * bd; bd += ff * hi; lo += ff * bd; out[i] = bd; } return out; }

// ayak sesi: topuk vuruşu + sürtme (sürüyerek yürüme) + çakıl çıtırtısı. k: asphalt | concrete | heavy | run | drag
function stepSyn(sr, k) {
  const dur = k === 'drag' ? 0.6 : 0.34, n = Math.floor(sr * dur), x = new Float32Array(n);
  const heavy = k === 'heavy', run = k === 'run', grit = k === 'asphalt' || k === 'drag' ? 1 : k === 'heavy' ? 0.7 : 0.35;
  const sAt = k === 'drag' ? 0.05 : run ? 0.004 : R(0.06, 0.13), drag = run ? 0.15 : k === 'drag' ? 1 : R(0.5, 1);
  let lo = 0, bd = 0, hp = 0, pv = 0; const ff = 2 * Math.sin(Math.PI * R(1500, 2600) / sr);
  for (let i = 0; i < n; i++) {
    const t = i / sr, ts = t - sAt, wn = Math.random() * 2 - 1;
    hp = 0.85 * (hp + wn - pv); pv = wn;
    const hi = wn - lo - 0.9 * bd; bd += ff * hi; lo += ff * bd;
    let v = 0;
    // sürtme: vuruştan önce ayak sürünür, sonra kısa kayar
    const sc = k === 'drag' ? Math.sin(Math.PI * Math.min(1, t / (dur * 0.9))) : sst(0, sAt, t) * (1 - sst(sAt, sAt + 0.02, t)) + (ts > 0 ? 0.7 * Math.exp(-ts / 0.07) * sst(0, 0.02, ts) : 0);
    v += bd * sc * drag * 0.55 * (1 + (Math.random() < 0.03 * grit ? 3 : 0));
    if (ts >= 0) {
      const lf = heavy ? 48 : run ? 95 : 72;
      v += Math.sin(TAU * lf * ts * (1 - ts * 3)) * Math.exp(-ts / (heavy ? 0.06 : 0.028)) * (heavy ? 1.3 : run ? 0.9 : 0.75);
      v += hp * Math.exp(-ts / 0.0035) * (run ? 0.9 : 0.5); // vuruş tıkırtısı
      if (Math.random() < grit * 0.09 * Math.exp(-ts / 0.05)) v += (Math.random() * 2 - 1) * 1.4; // çakıl
    }
    x[i] = v;
  }
  const y = resonate(sr, x, [[180, 3, 0.8], [620, 4, 0.5], [2400, 3, 0.4]], 0.35);
  return finish(y, 0.9, 0.001, 0.03, sr);
}
// tahta sökülmesi: gıcırtı (yapış-kay), çivi çığlığı, ana çatırtı, kıymıklar, yere düşen kalasın takırtısı
function woodSyn(sr) {
  const dur = 1.05, n = Math.floor(sr * dur), x = new Float32Array(n), cAt = R(0.18, 0.26);
  let next = 0;
  for (let i = 0; i < Math.floor(cAt * sr); i++) { const u = i / (cAt * sr); if (i >= next) { x[i] += R(0.3, 0.8) * (0.4 + u); next = i + Math.floor(sr / (25 + 150 * u * u) * R(0.8, 1.2)); } x[i] += (Math.random() * 2 - 1) * 0.04 * u; }
  const s0 = Math.floor(cAt * sr); for (let i = 0; i < sr * 0.004; i++) x[s0 + i] += (Math.random() * 2 - 1) * 2.4 * (1 - i / (sr * 0.004));
  for (let k = 0; k < 40; k++) { const p = s0 + Math.floor(Math.pow(Math.random(), 1.6) * sr * 0.22); if (p < n) x[p] += R(-1, 1) * 1.2; }
  const land = Math.floor(R(0.5, 0.66) * sr); for (const [o, a] of [[0, 1], [Math.floor(R(0.07, 0.11) * sr), 0.45], [Math.floor(R(0.15, 0.2) * sr), 0.18]]) { const p = land + o; for (let i = 0; i < 60 && p + i < n; i++) x[p + i] += (Math.random() * 2 - 1) * a * 0.9 * (1 - i / 60); }
  let y = resonate(sr, x, [[R(170, 210), 18, 1], [R(400, 460), 16, 0.8], [R(820, 920), 14, 0.6], [R(1550, 1750), 12, 0.45], [R(2700, 3100), 10, 0.35]], 0.9);
  if (Math.random() < 0.6) { const f0 = R(1400, 2300), t0 = R(0.04, 0.1), t1 = cAt; for (let i = Math.floor(t0 * sr); i < t1 * sr; i++) { const u = (i / sr - t0) / (t1 - t0); y[i] += 0.12 * Math.sin(TAU * f0 * (1 + 0.08 * u) * i / sr + 0.4 * Math.sin(TAU * 31 * i / sr)) * Math.sin(Math.PI * u); } }
  for (let i = 0; i < n; i++) y[i] = Math.tanh(y[i] * 1.6);
  return finish(y, 0.92, 0.001, 0.05, sr);
}
// ceset yere düşüşü: gövde gümbürtüsü + et şaplaması + kemik tıkırtısı + kumaş hışırtısı, ikinci (kol/baş) çarpma
function fallSyn(sr, big) {
  const dur = big ? 1.1 : 0.85, n = Math.floor(sr * dur), d = new Float32Array(n), t2 = R(0.1, 0.2), sl = svfBP(Float32Array.from({ length: n }, () => Math.random() * 2 - 1), R(380, 700), 1.4, sr), cl = svfBP(Float32Array.from({ length: n }, () => Math.random() * 2 - 1), 3200, 1.2, sr);
  const lf = big ? R(38, 46) : R(50, 62);
  for (let i = 0; i < n; i++) {
    const t = i / sr; let v = 0;
    for (const [at, a] of [[0, 1], [t2, 0.45]]) { const ts = t - at; if (ts < 0) continue;
      v += a * Math.sin(TAU * lf * ts * (1 - ts * 1.5)) * Math.exp(-ts / (big ? 0.13 : 0.09)) * Math.min(1, ts / 0.003) * 1.2;
      v += a * sl[i] * Math.exp(-ts / 0.03) * 2.2; }
    v += cl[i] * 0.35 * Math.exp(-t / 0.25) * sst(0, 0.02, t);
    d[i] = v;
  }
  const knock = modal(sr, dur, [{ t: t2 + 0.005, a: 0.25, m: [[R(500, 700), 0.02], [R(1200, 1500), 0.012]] }]); for (let i = 0; i < n; i++) d[i] = Math.tanh((d[i] + knock[i]) * 1.4);
  return finish(d, 0.92, 0.001, 0.08, sr);
}
// metal tabela/menteşe gıcırtısı
function creakSyn(sr) {
  const dur = R(0.7, 1.3), n = Math.floor(sr * dur), x = new Float32Array(n); let next = 0; const r0 = R(6, 12), r1 = R(14, 30);
  for (let i = 0; i < n; i++) { const u = i / n; if (i >= next) { x[i] = R(0.5, 1) * Math.sin(Math.PI * u); next = i + Math.floor(sr / (r0 + (r1 - r0) * Math.sin(Math.PI * u)) * R(0.85, 1.15)); } }
  return finish(resonate(sr, x, [[R(320, 380), 45, 1], [R(880, 950), 40, 0.7], [R(1500, 1620), 38, 0.5], [R(2300, 2450), 30, 0.35], [R(3300, 3500), 25, 0.25]], 1), 0.8, 0.01, 0.1, sr);
}
function buzzSyn(sr) { // floresan yanarken: 100 Hz sert vızıltı + tık
  const n = Math.floor(sr * 0.22), d = new Float32Array(n);
  for (let i = 0; i < n; i++) { const t = i / sr, p = (t * 100) % 1; d[i] = (p < 0.18 ? 1 : -0.22) * Math.exp(-t / 0.08) * (0.6 + 0.4 * Math.random()) + (i < 40 ? (Math.random() * 2 - 1) * 1.5 : 0); }
  return finish(svfBP(d, 900, 0.7, sr), 0.85, 0.0005, 0.03, sr);
}

// ---------- tarifler ----------
const VOX = {
  groan: { walker: () => ({ dur: R(1.0, 1.9), f0: [R(90, 115), R(95, 130), R(70, 95)], vow: [pickR(['uh', 'oh', 'er']), pickR(['aa', 'oh', 'uh']), pickR(['oo', 'uh', 'er'])], fs: R(0.88, 1.0), fry: R(0.2, 0.5), rough: R(0.1, 0.35), breath: R(0.15, 0.3), gurgle: Math.random() < 0.35 ? R(0.2, 0.5) : 0, drive: R(1.3, 2.0), att: 0.2, rel: 0.35, vib: 0.015 }),
    runner: () => ({ dur: R(0.6, 1.1), f0: [R(150, 200), R(190, 260), R(140, 180)], vow: [pickR(['ae', 'aa']), pickR(['aa', 'uh']), 'uh'], fs: R(1.05, 1.15), fry: 0.15, rough: R(0.3, 0.5), breath: R(0.35, 0.55), drive: R(2, 3), att: 0.1, rel: 0.3, vib: 0.02 }),
    brute: () => ({ dur: R(1.3, 2.2), f0: [R(55, 68), R(62, 78), R(45, 58)], vow: [pickR(['oo', 'uh']), pickR(['oh', 'aa']), 'uh'], fs: R(0.74, 0.82), fry: R(0.4, 0.6), rough: R(0.4, 0.6), rattle: 0.2, breath: 0.2, gurgle: R(0, 0.3), drive: R(2, 2.8), att: 0.25, rel: 0.3, bw: 1.2 }) },
  gurgle: () => ({ dur: R(0.7, 1.3), f0: [R(62, 80), R(55, 70)], vow: ['oh', pickR(['uh', 'oo'])], fs: R(0.85, 0.95), voiced: 0.6, fry: 0.75, rough: 0.3, breath: 0.25, gurgle: R(0.8, 1), drive: 1.6, att: 0.1, rel: 0.3 }),
  snarl: { walker: () => ({ dur: R(0.45, 0.75), f0: [R(150, 180), R(200, 240), R(120, 150)], vow: ['er', 'aa', 'ae'], fs: R(0.95, 1.05), rough: R(0.6, 0.8), rattle: 0.5, breath: 0.5, drive: R(3, 4), att: 0.06, rel: 0.25 }),
    runner: () => ({ dur: R(0.4, 0.6), f0: [R(230, 280), R(300, 360), R(200, 240)], vow: ['ae', 'aa', 'aa'], fs: R(1.08, 1.18), rough: 0.6, rattle: 0.4, breath: 0.55, drive: 3.5, att: 0.05, rel: 0.25 }),
    brute: () => ({ dur: R(0.6, 0.9), f0: [R(80, 95), R(105, 125), R(70, 85)], vow: ['oo', 'aa', 'uh'], fs: R(0.75, 0.82), rough: 0.8, rattle: 0.6, breath: 0.45, drive: 4, att: 0.08, rel: 0.25, bw: 1.2 }) },
  scream: () => ({ dur: R(0.7, 1.1), f0: [R(380, 450), R(560, 680), R(600, 720), R(430, 520)], vow: ['ae', 'aa', 'aa', 'uh'], fs: R(1.08, 1.18), rough: R(0.35, 0.5), breath: 0.35, shimmer: 0.3, jit: 2, drive: R(2.5, 3.5), att: 0.08, rel: 0.3 }),
  inhale: () => ({ dur: R(0.45, 0.65), f0: [70, 75], vow: ['oo', 'uh'], fs: 1.25, voiced: 0.08, breath: 1, att: 0.3, rel: 0.4, bw: 2.2 }),
  exhale: () => ({ dur: R(0.55, 0.85), f0: [62, 50], vow: ['uh', 'oh'], fs: 0.8, voiced: 0.35, fry: 0.7, breath: 1, rough: 0.4, gurgle: 0.25, att: 0.08, rel: 0.5, bw: 1.6 }),
  death: { walker: () => ({ dur: R(1.0, 1.5), f0: [R(130, 160), R(100, 120), R(70, 85), R(42, 55)], vow: ['aa', 'uh', 'oh', 'uh'], fs: R(0.9, 1.0), fry: R(0.4, 0.6), rough: 0.35, breath: 0.35, gurgle: R(0.5, 0.8), drive: 2, att: 0.04, rel: 0.45 }),
    brute: () => ({ dur: R(1.4, 1.9), f0: [R(85, 100), R(70, 80), R(50, 58), R(34, 40)], vow: ['aa', 'oh', 'uh', 'uh'], fs: 0.76, fry: 0.6, rough: 0.6, breath: 0.35, gurgle: 0.6, drive: 2.6, att: 0.04, rel: 0.45, bw: 1.2 }) },
  bark: () => ({ dur: R(0.13, 0.2), f0: [R(560, 680), R(420, 480), R(300, 350)], vow: ['aa', 'uh'], fs: R(1.3, 1.45), rough: 0.5, breath: 0.45, drive: 4, att: 0.06, rel: 0.45 }),
  howl: () => ({ dur: R(1.5, 2.2), f0: [R(480, 540), R(650, 720), R(700, 760), R(540, 600)], vow: ['oo', 'aa', 'oo', 'oo'], fs: 1.35, breath: 0.12, vib: 0.02, drive: 1.3, att: 0.25, rel: 0.35 })
};

function shotData(kind, sr) {
  const P = {
    pistol: { len: 0.55, crack: 0.9, crackMs: 1.6, body: 1.0, bodyTau: 0.05, f0: 7000, f1: 380, sweep: 0.09, boom: 0.9, bf0: 150, bf1: 48, boomTau: 0.075, mech: 0.32, mechAt: 0.028, drive: 2.2 },
    smg: { len: 0.4, crack: 0.8, crackMs: 1.2, body: 0.9, bodyTau: 0.035, f0: 7500, f1: 500, sweep: 0.06, boom: 0.7, bf0: 170, bf1: 60, boomTau: 0.05, mech: 0.28, mechAt: 0.02, drive: 2.0 },
    rifle: { len: 0.7, crack: 1.0, crackMs: 1.1, body: 1.0, bodyTau: 0.06, f0: 9000, f1: 420, sweep: 0.11, boom: 1.0, bf0: 135, bf1: 42, boomTau: 0.09, mech: 0.3, mechAt: 0.024, drive: 2.6 },
    shotgun: { len: 0.95, crack: 0.9, crackMs: 2.4, body: 1.2, bodyTau: 0.11, f0: 5200, f1: 220, sweep: 0.2, boom: 1.25, bf0: 105, bf1: 34, boomTau: 0.16, mech: 0, mechAt: 0, drive: 2.8 }
  }[kind];
  const n = Math.floor(sr * P.len), b = [new Float32Array(n), new Float32Array(n)];
  const jit = R(0.93, 1.07);
  for (let ch = 0; ch < 2; ch++) {
    const d = b[ch];
    let lp = 0, lp2 = 0, ph = 0, prevN = 0, hp = 0;
    const crackN = Math.floor(sr * P.crackMs / 1000);
    for (let i = 0; i < n; i++) {
      const t = i / sr; const wn = Math.random() * 2 - 1;
      let v = 0;
      // 1) N dalgası + yüksek frekanslı çatırtı
      if (i < crackN) { const x = i / crackN; v += P.crack * (x < 0.5 ? 1 - x * 2.6 : -0.3 * (1 - x)) * 1.1; }
      hp = 0.6 * (hp + wn - prevN); prevN = wn;
      v += P.crack * 0.55 * hp * Math.exp(-t / 0.004);
      // 2) gaz yanması: kesim frekansı hızla düşen gürültü
      const fc = P.f1 + (P.f0 - P.f1) * Math.exp(-t / (P.sweep * 0.35));
      const a = 1 - Math.exp(-2 * Math.PI * fc / sr);
      lp += a * (wn - lp); lp2 += a * (lp - lp2);
      v += P.body * lp2 * 2.2 * Math.exp(-t / P.bodyTau) * (t < 0.0015 ? t / 0.0015 : 1);
      // 3) gövde gümbürtüsü (göğüste hissedilen)
      const bf = P.bf1 + (P.bf0 - P.bf1) * Math.exp(-t / 0.03) * jit; ph += 2 * Math.PI * bf / sr;
      v += P.boom * Math.sin(ph) * Math.exp(-t / P.boomTau) * Math.min(1, t / 0.002);
      // 4) mekanizma: sürgünün geri gelip kapanması
      if (P.mech) {
        const tm = t - P.mechAt; if (tm > 0 && tm < 0.012) v += P.mech * wn * Math.exp(-tm / 0.0025) * Math.sin(tm * 2 * Math.PI * 3800);
        const tm2 = t - P.mechAt - 0.035; if (tm2 > 0 && tm2 < 0.01) v += P.mech * 0.8 * wn * Math.exp(-tm2 / 0.002);
      }
      // 5) kısa erken yansıma (yakın duvarlar) — kanala göre farklı gecikme
      d[i] = v;
    }
    const dl = Math.floor(sr * (ch ? 0.019 : 0.023));
    for (let i = n - 1; i >= dl; i--) d[i] += d[i - dl] * 0.22;
    // doyum ve normalleme
    let mx = 0; for (let i = 0; i < n; i++) { d[i] = Math.tanh(d[i] * P.drive); mx = Math.max(mx, Math.abs(d[i])); }
    const k = 0.95 / (mx || 1); for (let i = 0; i < n; i++) d[i] *= k;
    const fade = Math.floor(sr * 0.03); for (let i = 0; i < fade; i++) d[n - 1 - i] *= i / fade;
  }
  return b;
}
function fleshData(part, sr) {
  const len = part === 'head' ? 0.32 : 0.22, n = Math.floor(sr * len), d = new Float32Array(n);
  let lp = 0, bp1 = 0, bp2 = 0, ph = 0;
  const thud = part === 'torso' ? 95 : part === 'head' ? 130 : 160;
  for (let i = 0; i < n; i++) {
    const t = i / sr, wn = Math.random() * 2 - 1;
    // ıslak gürültü: kesimi titreyen bant geçiren
    const fc = 600 + 900 * Math.exp(-t / 0.02) + 250 * Math.sin(t * 2 * Math.PI * 38);
    const a = 2 * Math.sin(Math.PI * fc / sr); bp1 += a * (wn - bp1 - 0.35 * bp2); bp2 += a * bp1;
    let v = bp2 * 1.6 * Math.exp(-t / (part === 'head' ? 0.06 : 0.045));
    ph += 2 * Math.PI * thud * (1 - t * 1.5) / sr; v += Math.sin(ph) * Math.exp(-t / 0.05) * (part === 'torso' ? 1.0 : 0.7);
    if (part === 'head') { // kemik çatırtısı
      for (const k of [0.004, 0.011, 0.019, 0.03]) { const tk = t - k; if (tk > 0 && tk < 0.006) v += wn * 0.9 * Math.exp(-tk / 0.0012); }
    }
    // damlaların yere düşüşü
    const td = t - 0.12; if (td > 0) { lp += 0.25 * (wn - lp); v += lp * 0.4 * Math.exp(-td / 0.03) * (Math.sin(td * 140) > 0.6 ? 1 : 0.2); }
    d[i] = Math.tanh(v * 1.8);
  }
  return [d];
}
  // mekanik tampon tarifleri (sönümlü kipler + sürtünme)
function mechData(key, sr) {
    const mk = (dur, ev, fr) => [finish(modal(sr, dur, ev, fr), 0.9, 0.0003, 0.01, sr)];
    const latch = a => ({ t: 0, a, m: [[R(1100, 1200), 0.03], [R(2300, 2450), 0.024], [R(3800, 4000), 0.016], [R(5500, 5800), 0.01], [R(300, 340), 0.04, 0.6]], nz: 0.6, nd: 0.003 });
    const M = {
      magOut: () => mk(0.2, [{ t: 0, a: 0.7, m: [[R(2800, 3000), 0.01], [R(4600, 4900), 0.008], [R(6000, 6300), 0.006]], nz: 0.4, nd: 0.002 }, { t: R(0.08, 0.1), a: 0.35, m: [[R(1400, 1600), 0.02], [R(3200, 3400), 0.014]] }], [{ t0: 0.005, t1: 0.09, a: 0.35, f: 1800, q: 1.5 }]),
      magIn: () => mk(0.22, [{ ...latch(1), t: R(0.065, 0.08) }], [{ t0: 0, t1: 0.075, a: 0.4, f: 1400, q: 1.4, rise: 1 }]),
      rack: () => mk(0.28, [{ t: 0.075, a: 0.5, m: [[R(2500, 2700), 0.015], [R(4000, 4200), 0.01]] }, { ...latch(1), t: R(0.125, 0.14) }], [{ t0: 0, t1: 0.075, a: 0.35, f: 2200, q: 1.5 }, { t0: 0.085, t1: 0.125, a: 0.15, f: 3200, q: 3 }]),
      pumpB: () => mk(0.2, [{ t: 0.085, a: 0.8, m: [[R(680, 720), 0.04], [R(1550, 1650), 0.03], [R(3000, 3200), 0.02]], nz: 0.4, nd: 0.003 }], [{ t0: 0, t1: 0.085, a: 0.5, f: 900, q: 1.2 }]),
      pumpF: () => mk(0.2, [{ t: 0.075, a: 1, m: [[R(880, 920), 0.04], [R(2050, 2150), 0.03], [R(3700, 3900), 0.02], [R(240, 260), 0.05, 0.7]], nz: 0.5, nd: 0.003 }], [{ t0: 0, t1: 0.075, a: 0.45, f: 1100, q: 1.2 }]),
      shell: () => mk(0.14, [{ t: 0.045, a: 0.6, m: [[R(1700, 1900), 0.02], [R(3500, 3700), 0.012]] }, { t: 0.05, a: 0.3, m: [[R(480, 520), 0.03]] }], [{ t0: 0, t1: 0.045, a: 0.35, f: 1500, q: 1.5 }]),
      dry: () => mk(0.08, [{ t: 0, a: 0.8, m: [[R(3100, 3300), 0.008], [R(5100, 5300), 0.006], [R(1650, 1750), 0.012]], nz: 0.3, nd: 0.0015 }]),
      clack: () => mk(0.16, [{ t: 0, a: 1, m: [[R(1650, 1750), 0.03], [R(2850, 2950), 0.02], [R(4200, 4400), 0.015], [R(580, 620), 0.03, 0.6]], nz: 0.4, nd: 0.002 }]),
      brass: () => mk(0.5, [0, R(0.08, 0.11), R(0.15, 0.19), R(0.21, 0.25)].map((t, i) => ({ t, a: [0.6, 0.35, 0.2, 0.1][i], m: [[R(3900, 4300), 0.09], [R(6500, 6900), 0.06], [R(9500, 10200), 0.04]] }))),
      hull: () => mk(0.3, [0, R(0.06, 0.09), R(0.13, 0.16)].map((t, i) => ({ t, a: [0.7, 0.35, 0.15][i], m: [[R(850, 950), 0.02], [R(1850, 1950), 0.015]], nz: 0.5, nd: 0.002 })))
    };
  return M[key]();
}
function breathData(sr) { const a = voice(sr, VOX.inhale()), b = voice(sr, VOX.exhale()), gap = Math.floor(sr * R(0.05, 0.15)), d = new Float32Array(a.length + gap + b.length); for (let i = 0; i < a.length; i++) d[i] = a[i] * 0.55; d.set(b, a.length + gap); return d; }
// iş tanımı -> kanal dizileri (ana iş parçacığında ya da Worker içinde çalışır)
function run(j) {
  const sr = j.sr;
  switch (j.t) {
    case 'voice': { const p = j.r.split('.'), f = p.length > 1 ? VOX[p[0]][p[1]] : VOX[p[0]]; return [voice(sr, f())]; }
    case 'breath': return [breathData(sr)];
    case 'step': return [stepSyn(sr, j.k)];
    case 'wood': return [woodSyn(sr)];
    case 'fall': return [fallSyn(sr, j.big)];
    case 'creak': return [creakSyn(sr)];
    case 'buzz': return [buzzSyn(sr)];
    case 'mech': return mechData(j.k, sr);
    case 'shot': return shotData(j.k, sr);
    case 'flesh': return fleshData(j.k, sr);
  }
  return [new Float32Array(1)];
}
return { run, shotData, fleshData };
}
const LIB = dspLib();
const VSR = 22050, LSR = 16000, SSR = 32000;
const MAXV = 9, MAXSTEP = 8; // aynı anda en çok zombi sesi / ayak sesi
export class Sound {
  constructor() { this.ctx = null; this.on = true; this.vol = 0.9; this.lowHp = 0; this.lp = { x: 0, y: 1.6, z: 0 }; this.act = { vox: 0, step: 0 }; this.ends = { vox: [], step: [] }; this.banks = null; this.bankDone = false; this.last = new Map(); }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const t0 = performance.now();
    const c = this.ctx = new AC(); this.ctxMs = +(performance.now() - t0).toFixed(1);
    this.master = c.createGain(); this.master.gain.value = this.on ? this.vol : 0;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.2;
    this.master.connect(comp); comp.connect(c.destination);
    // yankı: gürültüden üretilmiş dürtü yanıtı + açık hava yansıması
    this.verb = c.createConvolver(); this.verb.buffer = this.impulse(2.2, 2.6);
    this.verbIn = c.createGain(); this.verbIn.gain.value = 0.32; this.verbIn.connect(this.verb); this.verb.connect(this.master);
    const echo = c.createDelay(1); echo.delayTime.value = 0.32; const fb = c.createGain(); fb.gain.value = 0.28; const elp = c.createBiquadFilter(); elp.type = 'lowpass'; elp.frequency.value = 1400;
    this.echoIn = c.createGain(); this.echoIn.gain.value = 0.22; this.echoIn.connect(echo); echo.connect(elp); elp.connect(fb); fb.connect(echo); elp.connect(this.master);
    this.noiseBuf = this.makeNoise(2);
    this.shotBufs = { pistol: [], smg: [], rifle: [], shotgun: [] }; this.fleshBufs = { head: [], torso: [], limb: [] };
    const MK = ['magOut', 'magIn', 'rack', 'pumpB', 'pumpF', 'shell', 'dry', 'clack', 'brass', 'hull'];
    this.banks = { groan: { walker: [], runner: [], brute: [] }, gurgle: [], snarl: { walker: [], runner: [], brute: [] }, scream: [], breath: [], death: { walker: [], brute: [] },
      step: { asphalt: [], concrete: [], heavy: [], run: [], drag: [] }, wood: [], fall: { small: [], big: [] }, mech: {}, dog: { bark: [], howl: [] }, creak: [], buzz: [] };
    const B = this.banks, sr = c.sampleRate, Q = [];
    for (const k of MK) B.mech[k] = [];
    const job = (arr, n, spec) => { for (let i = 0; i < n; i++) Q.push({ arr, spec }); };
    // açılışta yalnızca tabancanın atışı ve mekanizma sesleri (oyuncu hemen ateş/şarjör değiştirebilir); gerisi Worker'da
    job(this.shotBufs.pistol, 1, { t: 'shot', k: 'pistol', sr }); for (const k of ['dry', 'clack', 'magOut', 'magIn', 'rack']) job(B.mech[k], 1, { t: 'mech', k, sr });
    this.jobMs = []; for (const q of Q.splice(0)) { const tj = performance.now(); q.arr.push(this.mkBuf(LIB.run(q.spec), q.spec.sr)); this.jobMs.push(+(performance.now() - tj).toFixed(1)); }
    // ertelenenler: önce oyunda ilk gerekenler
    for (const k of ['pistol', 'smg', 'rifle', 'shotgun']) job(this.shotBufs[k], k === 'pistol' ? 2 : 3, { t: 'shot', k, sr });
    for (const k of ['head', 'torso', 'limb']) job(this.fleshBufs[k], 2, { t: 'flesh', k, sr });
    for (const k of MK) job(B.mech[k], ['dry', 'clack', 'magOut', 'magIn', 'rack'].includes(k) ? 1 : 2, { t: 'mech', k, sr });
    for (const k of ['walker', 'runner', 'brute']) job(B.groan[k], 1, { t: 'voice', r: 'groan.' + k, sr: LSR });
    for (const k of ['asphalt', 'concrete', 'heavy', 'run', 'drag']) job(B.step[k], 1, { t: 'step', k, sr: SSR });
    job(B.wood, 1, { t: 'wood', sr: SSR }); job(B.fall.small, 1, { t: 'fall', big: false, sr: 24000 }); job(B.fall.big, 1, { t: 'fall', big: true, sr: 24000 });
    for (const k of ['walker', 'runner', 'brute']) job(B.snarl[k], 1, { t: 'voice', r: 'snarl.' + k, sr: VSR });
    job(B.death.walker, 1, { t: 'voice', r: 'death.walker', sr: LSR }); job(B.gurgle, 1, { t: 'voice', r: 'gurgle', sr: LSR }); job(B.buzz, 1, { t: 'buzz', sr: VSR });
    for (const k of ['walker', 'runner', 'brute']) { job(B.snarl[k], 2, { t: 'voice', r: 'snarl.' + k, sr: VSR }); job(B.groan[k], k === 'walker' ? 6 : 4, { t: 'voice', r: 'groan.' + k, sr: LSR }); }
    job(B.gurgle, 3, { t: 'voice', r: 'gurgle', sr: LSR }); job(B.scream, 4, { t: 'voice', r: 'scream', sr: VSR }); job(B.breath, 4, { t: 'breath', sr: LSR });
    job(B.death.walker, 3, { t: 'voice', r: 'death.walker', sr: LSR }); job(B.death.brute, 2, { t: 'voice', r: 'death.brute', sr: LSR });
    job(B.wood, 3, { t: 'wood', sr: SSR }); job(B.fall.small, 2, { t: 'fall', big: false, sr: 24000 }); job(B.fall.big, 1, { t: 'fall', big: true, sr: 24000 });
    for (const k of ['asphalt', 'concrete', 'heavy', 'run', 'drag']) job(B.step[k], k === 'drag' ? 1 : 3, { t: 'step', k, sr: SSR });
    job(B.dog.bark, 3, { t: 'voice', r: 'bark', sr: VSR }); job(B.dog.howl, 1, { t: 'voice', r: 'howl', sr: VSR }); job(B.creak, 3, { t: 'creak', sr: VSR });
    this.initMs = +(performance.now() - t0).toFixed(1); this.initJobs = this.jobMs.length; this.bankJobs = Q.length;
    this.runJobs(Q, t0);
    this.ambience();
  }
  mkBuf(chs, sr) { const b = this.ctx.createBuffer(chs.length, chs[0].length, sr); chs.forEach((d, i) => b.getChannelData(i).set(d)); return b; }
  // ağır sentez: Web Worker'da (Quest'te ana iş parçacığı ve kare hızı etkilenmez); Worker yoksa küçük dilimlerle boşta
  runJobs(Q, t0) {
    const done = new Uint8Array(Q.length); let left = Q.length, w = null;
    const fin = () => { this.bankDone = true; this.bankMs = +(performance.now() - t0).toFixed(1); if (w) { w.terminate(); w = null; } };
    const take = (id, chs) => { if (done[id]) return; done[id] = 1; const q = Q[id]; q.arr.push(this.mkBuf(chs, q.spec.sr)); if (--left === 0) fin(); };
    const slices = () => { let id = 0; const step = () => { const te = performance.now(); while (id < Q.length && performance.now() - te < 4) { if (!done[id]) take(id, LIB.run(Q[id].spec)); id++; } if (id < Q.length) setTimeout(step, 20); }; setTimeout(step, 30); };
    if (!Q.length) { fin(); return; }
    try {
      const src = 'const LIB = (' + dspLib.toString() + ')(); onmessage = e => { const r = LIB.run(e.data.spec); postMessage({ id: e.data.id, chs: r }, r.map(a => a.buffer)); };';
      const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' })); w = new Worker(url); URL.revokeObjectURL(url);
      w.onmessage = e => take(e.data.id, e.data.chs);
      w.onerror = e => { e.preventDefault && e.preventDefault(); if (w) { w.terminate(); w = null; } this.worker = false; slices(); };
      Q.forEach((q, id) => w.postMessage({ id, spec: q.spec }));
      this.worker = true;
    } catch (e) { w = null; this.worker = false; slices(); }
  }
  setOn(v) { this.on = v; if (this.master) this.master.gain.setTargetAtTime(v ? this.vol : 0, this.ctx.currentTime, 0.05); }
  makeNoise(sec) { const c = this.ctx, b = c.createBuffer(1, c.sampleRate * sec, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; }
  impulse(sec, decay) {
    const c = this.ctx, n = c.sampleRate * sec, b = c.createBuffer(2, n, c.sampleRate);
    const ek = Math.exp(-1 / (c.sampleRate * 0.25)); for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let lp = 0, e = 1; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1, k = 0.15 + 0.8 * e; e *= ek; lp += k * (w - lp); d[i] = lp * Math.pow(1 - i / n, decay); } } // zamanla kararan kuyruk (havada yüksekler önce söner)
    return b;
  }
  listen(p, f, u) {
    if (!this.ctx) return; const L = this.ctx.listener, t = this.ctx.currentTime;
    this.lp.x = p.x; this.lp.y = p.y; this.lp.z = p.z;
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
  // Uzamsal tek atımlık tampon: mesafeye göre hava soğurması (alçak geçiren), yakında HRTF, uzakta ucuz panner, yankı payı mesafeyle artar
  spat(buf, pos, o = {}) {
    const c = this.ctx, t = c.currentTime + (o.delay || 0), dx = pos.x - this.lp.x, dy = pos.y - this.lp.y, dz = pos.z - this.lp.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const s = c.createBufferSource(); s.buffer = buf; s.playbackRate.value = o.rate || 1;
    let node = s;
    if (o.eq) { const e = c.createBiquadFilter(); e.type = 'peaking'; e.frequency.value = o.eq[0]; e.gain.value = o.eq[1]; e.Q.value = 1.2; node.connect(e); node = e; }
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = Math.min(o.lp || 18000, 15000 * Math.exp(-d / (o.air || 22)) + 700); lp.Q.value = 0.5; node.connect(lp);
    const g = c.createGain(); g.gain.value = o.gain == null ? 1 : o.gain; lp.connect(g);
    const p = c.createPanner(); p.panningModel = d < (o.hrtfD || 12) ? 'HRTF' : 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = o.ref || 1.6; p.rolloffFactor = o.roll || 1.1; p.maxDistance = 120;
    if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; } else p.setPosition(pos.x, pos.y, pos.z);
    g.connect(p); p.connect(this.master);
    const wet = (o.wet == null ? 0.12 : o.wet) * (0.5 + Math.min(1.5, d / 10));
    if (wet > 0.01) { const w = c.createGain(); w.gain.value = wet; p.connect(w); w.connect(this.verbIn); }
    if (o.cat) { this.ends[o.cat].push(t + buf.duration / (o.rate || 1)); this.act[o.cat]++; }
    s.start(t); return s;
  }
  // aynı tamponu art arda çalmamak için bankadan seç
  pick(arr, key) { if (!arr || !arr.length) return null; if (arr.length === 1) return arr[0]; const l = this.last.get(key); let b; do { b = arr[Math.random() * arr.length | 0]; } while (b === l); this.last.set(key, b); return b; }
  // çalan ses sayısı: onended yerine bitiş zamanları (bağlam askıdayken de doğru kalır)
  live(cat) { const e = this.ends[cat], now = this.ctx.currentTime; let j = 0; for (let i = 0; i < e.length; i++) if (e[i] > now) e[j++] = e[i]; e.length = j; this.act[cat] = j; return j; }
  dist(pos) { return Math.hypot(pos.x - this.lp.x, pos.z - this.lp.z); }
  // her zombinin kendi ses rengi: perde, formant kayması, tını süzgeci
  vx(z, kind) {
    if (z && z.__vx) return z.__vx;
    const v = { rate: kind === 'brute' ? R(0.9, 1.04) : kind === 'runner' ? R(0.95, 1.12) : R(0.86, 1.12), eq: [R(600, 2200), R(-7, 6)], lp: R(2600, 6500), gain: R(0.85, 1.15), wet: Math.random() < 0.4 };
    if (z) z.__vx = v; return v;
  }
  vox(buf, pos, kind, z, gain, force = false) {
    if (!buf) return;
    const d = this.dist(pos);
    const n = this.live('vox'); if ((n >= MAXV + (force ? 3 : 0) && d > 4) || n >= MAXV + (force ? 6 : 4)) return; // ses sınırı: yakındakine yer aç, mutlak tavan
    const v = this.vx(z, kind);
    this.spat(buf, pos, { rate: v.rate * R(0.97, 1.03), eq: v.eq, lp: v.lp, gain: gain * v.gain, ref: kind === 'brute' ? 2.4 : 1.8, wet: 0.16, cat: 'vox', hrtfD: 14 });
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
  // Atış sesi örnek örnek hesaplanır: keskin patlama (N dalgası), gaz yanması (süpürülen alçak geçiren gürültü),
  // gövde gümbürtüsü (düşen sinüs), sürgü/mekanizma tıkırtısı ve hafif doyum. Kanallar arası küçük fark = genişlik.
  shotBuffer(kind) { const sr = this.ctx.sampleRate; return this.mkBuf(LIB.shotData(kind, sr), sr); }
  play(buf, dst, rate = 1) { const s = this.ctx.createBufferSource(); s.buffer = buf; s.playbackRate.value = rate; s.connect(dst); s.start(); return s; }
  shot(kind, pos, near = true) {
    if (!this.ctx || !this.on) return; const t = this.ctx.currentTime;
    const bufs = this.shotBufs[kind] && this.shotBufs[kind].length ? this.shotBufs[kind] : this.shotBufs.pistol, buf = bufs[Math.random() * bufs.length | 0]; if (!buf) return;
    const vol = kind === 'shotgun' ? 1.25 : kind === 'rifle' ? 1.15 : kind === 'smg' ? 0.9 : 1.0;
    // yakın katman: kulağın dibinde, panner'sız (elindeki silah)
    const dry = this.out(near ? null : pos, 0, vol);
    this.play(buf, dry, R(0.96, 1.04));
    // uzak katman: yankı ve açık hava dönüşü (HRTF ile namlu yönünden)
    const wet = this.out(pos, kind === 'shotgun' ? 1.5 : 1.15, 0.35);
    this.play(buf, wet, R(0.9, 0.97));
    // açık havada geri gelen uzak yankı
    const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700;
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(kind === 'shotgun' ? 0.5 : 0.32, t + 0.09); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
    lp.connect(g); g.connect(this.master); this.nz(lp, t + 0.06, 1.2, 'lowpass', 500, 120, 0.7, 0.6, 0.05);
  }
  // ----- mekanizma (önceden hesaplanmış modal tamponlar; imzalar aynı) -----
  mech(key, pos, gain, rate = 1, wet = 0.04) { if (!this.ctx || !this.on) return; const b = this.pick(this.banks.mech[key], key); if (!b) return; if (pos) this.spat(b, pos, { gain, rate: rate * R(0.97, 1.03), wet, ref: 0.6, roll: 1, hrtfD: 3 }); else { const g = this.out(null, wet, gain); const s = this.ctx.createBufferSource(); s.buffer = b; s.playbackRate.value = rate; s.connect(g); s.start(); } }
  dry(pos) { this.mech('dry', pos, 0.6); }
  clack(pos, pitch = 1, vol = 0.7) { this.mech('clack', pos, vol, pitch * 0.85); } // metal çarpma (şarjör takma, sürgü)
  magOut(pos) { this.mech('magOut', pos, 0.6); }
  magIn(pos) { this.mech('magIn', pos, 0.85); }
  rack(pos) { this.mech('rack', pos, 0.85); }
  pump(pos, back) { this.mech(back ? 'pumpB' : 'pumpF', pos, 0.9); }
  shellIn(pos) { this.mech('shell', pos, 0.7); }
  casing(pos, shell) { if (!this.ctx || !this.on) return; const b = this.pick(this.banks.mech[shell ? 'hull' : 'brass'], 'cas'); if (b && pos) this.spat(b, pos, { gain: shell ? 0.35 : 0.22, rate: R(0.92, 1.1), wet: 0.05, ref: 0.8 }); } // yere düşen kovan
  // ----- vuruşlar -----
  // Ete giren mermi: ıslak "şlap", kemik çıtırtısı (kafada), alçak tok darbe
  fleshBuffer(part) { const sr = this.ctx.sampleRate; return this.mkBuf(LIB.fleshData(part, sr), sr); }
  flesh(pos, head, part) {
    if (!this.ctx || !this.on) return;
    const k = head ? 'head' : part === 'torso' ? 'torso' : part ? 'limb' : 'torso';
    const bufs = this.fleshBufs[k]; if (!bufs.length) return; const o = this.out(pos, 0.05, head ? 1.25 : k === 'torso' ? 1.0 : 0.8, 2.5);
    this.play(bufs[Math.random() * bufs.length | 0], o, R(0.9, 1.12));
  }
  // ceset yere düşüşü (imza aynı)
  thud(pos, big) {
    if (!this.ctx || !this.on) return; const b = this.pick(this.banks.fall[big ? 'big' : 'small'], big ? 'fb' : 'fs');
    if (b) this.spat(b, pos, { gain: big ? 1.3 : 1.0, rate: R(0.92, 1.06), ref: 2.2, wet: 0.14 });
  }
  hitTick(head) { if (!this.ctx || !this.on) return; const t = this.ctx.currentTime, o = this.out(null, 0, head ? 0.32 : 0.18); this.tn(o, t, 'triangle', head ? 2400 : 1700, head ? 1800 : 1300, 0.035, 0.6); }
  splat(pos) { if (!this.ctx || !this.on) return; const t = this.ctx.currentTime, o = this.out(pos, 0, 0.4); this.nz(o, t, 0.08, 'bandpass', 700, 300, 1.4, 0.8); }
  ricochet(pos) { if (!this.ctx || !this.on) return; const t = this.ctx.currentTime, o = this.out(pos, 0.1, 0.35); this.nz(o, t, 0.05, 'bandpass', 3000, 0, 2, 0.8); if (Math.random() < 0.3) this.tn(o, t, 'sine', R(2500, 4000), R(900, 1600), 0.25, 0.25); }
  wood(pos) { if (!this.ctx || !this.on) return; const b = this.pick(this.banks.wood, 'wd'); if (b) { const s = this.spat(b, pos, { gain: 0.45, rate: R(1.5, 1.9), ref: 1.2, wet: 0.08 }); s.stop(this.ctx.currentTime + 0.12); } } // kurşun tahtaya
  // ----- zombiler -----
  // groan(pos, kind, z?) — z verilirse o zombinin kendi ses rengi kullanılır. Türüne göre inilti, hırıltı, çığlık, solunum seçer.
  groan(pos, kind = 'walker', z = null) {
    if (!this.ctx || !this.on || !this.banks) return; const B = this.banks, d = this.dist(pos), r = Math.random(); let buf, g = 0.85, key = kind;
    if (kind === 'runner') { if (r < 0.3 && B.scream.length) { buf = this.pick(B.scream, 'sc'); g = 0.9; } else if (r < 0.5 && d < 9) buf = this.pick(B.snarl.runner, 'snr'); else buf = this.pick(B.groan.runner, 'gr'); }
    else if (kind === 'brute') { if (r < 0.45 && B.breath.length) { buf = this.pick(B.breath, 'br'); g = d < 6 ? 1.2 : 0.8; } else if (r < 0.55 && B.gurgle.length) buf = this.pick(B.gurgle, 'gu'); else { buf = this.pick(B.groan.brute, 'gb'); g = 1.15; } }
    else { if (r < 0.28 && B.gurgle.length) buf = this.pick(B.gurgle, 'gu'); else if (r < 0.36 && d < 5 && B.snarl.walker.length) buf = this.pick(B.snarl.walker, 'snw'); else buf = this.pick(B.groan.walker, 'gw'); }
    this.vox(buf, pos, kind, z, g);
  }
  // saldırı hırlaması (yeni): game.js saldırı başlarken çağırır
  snarl(pos, kind = 'walker', z = null) { if (!this.ctx || !this.on || !this.banks) return; const a = this.banks.snarl[kind] && this.banks.snarl[kind].length ? this.banks.snarl[kind] : this.banks.snarl.walker; this.vox(this.pick(a, 'sn' + kind), pos, kind, z, kind === 'brute' ? 1.3 : 1.1); }
  // ölüm sesi (yeni)
  death(pos, kind = 'walker', z = null) { if (!this.ctx || !this.on || !this.banks) return; const a = kind === 'brute' && this.banks.death.brute.length ? this.banks.death.brute : this.banks.death.walker; if (!a.length) return; const p = this._dp || (this._dp = { x: 0, y: 0, z: 0 }); p.x = pos.x; p.y = (pos.y || 0) + (pos.y > 0.8 ? 0 : 1.3); p.z = pos.z; this.vox(this.pick(a, 'de'), p, kind, z, kind === 'brute' ? 1.2 : 0.95, true); }
  // zombi ayak sesi (yeni): sürüyerek yürüme; mevzinin betonunda farklı. z.crawl ise sürünme.
  zstep(pos, kind = 'walker', z = null) {
    if (!this.ctx || !this.on || !this.banks) return; const d = this.dist(pos); const n = this.live('step'); if (d > 22 || (n >= MAXSTEP && d > 3) || n >= MAXSTEP + 4) return;
    const onSlab = Math.hypot(pos.x, pos.z) < 3.7, k = z && z.crawl ? 'drag' : kind === 'brute' ? 'heavy' : kind === 'runner' ? 'run' : onSlab ? 'concrete' : 'asphalt';
    const b = this.pick(this.banks.step[k], 'st' + k); if (!b) return; const v = this.vx(z, kind);
    const sp = this._sp || (this._sp = { x: 0, y: 0.05, z: 0 }); sp.x = pos.x; sp.z = pos.z; this.spat(b, sp, { gain: (kind === 'brute' ? 0.75 : kind === 'runner' ? 0.55 : 0.4) * R(0.75, 1.1), rate: R(0.9, 1.1) * (kind === 'brute' ? 0.85 : 1) * (0.9 + 0.1 * v.rate), ref: 1.2, roll: 1.3, wet: 0.05, cat: 'step', hrtfD: 6, air: 14 });
  }
  swipe(pos) { if (!this.ctx || !this.on) return; const t = this.ctx.currentTime, o = this.out(pos, 0, 0.7); this.nz(o, t, 0.2, 'bandpass', 600, 1800, 1.2, 0.8, 0.05); }
  // kalas sökülmesi: gıcırtı, çivi, çatırtı, kıymık, düşen kalas (imza aynı)
  plankBreak(pos) {
    if (!this.ctx || !this.on) return; const b = this.pick(this.banks.wood, 'pb'); if (b) this.spat(b, pos, { gain: 1.15, rate: R(0.9, 1.08), ref: 2.2, wet: 0.15 });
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
    // rüzgâr: iki katman (gövde + ıslık), yavaş, düzensiz esinti
    const mkWind = (f, q, gain, l1, l2, pan) => {
      const w = c.createBufferSource(); w.buffer = this.noiseBuf; w.loop = true; w.loopStart = 0; w.loopEnd = 2;
      const wf = c.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = f; wf.Q.value = q;
      const wg = c.createGain(); wg.gain.value = gain;
      const lfo = c.createOscillator(); lfo.frequency.value = l1; const lg = c.createGain(); lg.gain.value = f * 0.55; lfo.connect(lg); lg.connect(wf.frequency);
      const lfo2 = c.createOscillator(); lfo2.frequency.value = l2; const lg2 = c.createGain(); lg2.gain.value = gain * 0.6; lfo2.connect(lg2); lg2.connect(wg.gain);
      const p = c.createStereoPanner ? c.createStereoPanner() : null; if (p) p.pan.value = pan;
      w.connect(wf); wf.connect(wg); if (p) { wg.connect(p); p.connect(this.master); } else wg.connect(this.master); w.start(t, Math.random()); lfo.start(t); lfo2.start(t);
      return wg;
    };
    this.windG = mkWind(380, 0.6, 0.06, 0.07, 0.11, -0.3); mkWind(1300, 2.5, 0.012, 0.05, 0.17, 0.4);
    // floresan vızıltısı (sundurmadan)
    const hum = c.createOscillator(); hum.type = 'sawtooth'; hum.frequency.value = 100; const hf = c.createBiquadFilter(); hf.type = 'bandpass'; hf.frequency.value = 200; hf.Q.value = 3;
    const hg = this.out({ x: 0, y: 4.3, z: 0 }, 0, 0.018, 1); hum.connect(hf); hf.connect(hg); hum.start(t);
    this.humGain = hg;
    this.cricketT = 0; this.dogT = R(8, 20); this.sirenT = R(25, 60); this.creakT = R(5, 12); this.farT = R(15, 30);
  }
  // arızalı floresan: game.js W.onFlicker ile bağlar (yeni). on: tüp yanıyor mu, k: genel voltaj, changed: durum değişti mi
  flicker(on, k = 1, changed = false) {
    if (!this.ctx || !this.on || !this.humGain) return; const t = this.ctx.currentTime, v = 0.018 * k * (on ? 1 : 0.35);
    if (Math.abs(v - (this.humV || 0)) > 0.0006) { this.humV = v; this.humGain.gain.setTargetAtTime(v, t, 0.01); }
    if (changed && on && this.banks && this.banks.buzz.length && Math.random() < 0.7) this.spat(this.banks.buzz[0], { x: 0, y: 4.4, z: 1.6 }, { gain: R(0.08, 0.16), rate: R(0.9, 1.1), ref: 1.5, wet: 0.05 });
  }
  siren() { // uzakta, yükselip alçalan sireni sisin içinden
    const c = this.ctx, t = c.currentTime, dur = R(9, 14);
    const o1 = c.createOscillator(), o2 = c.createOscillator(); o1.type = 'sawtooth'; o2.type = 'square'; const base = R(700, 820);
    o1.frequency.value = base; o2.frequency.value = base * 1.5;
    const lfo = c.createOscillator(); lfo.frequency.value = R(0.16, 0.22); const lg = c.createGain(); lg.gain.value = base * 0.42; lfo.connect(lg); lg.connect(o1.frequency); const lg2 = c.createGain(); lg2.gain.value = base * 0.63; lfo.connect(lg2); lg2.connect(o2.frequency);
    const mix = c.createGain(); mix.gain.value = 0.5; o1.connect(mix); o2.connect(mix);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1300; const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 0.8;
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.03, t + 3.5); g.gain.setValueAtTime(0.03, t + dur - 4); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const p = c.createStereoPanner ? c.createStereoPanner() : null;
    mix.connect(lp); lp.connect(bp); bp.connect(g); if (p) { p.pan.value = R(-0.8, 0.8); g.connect(p); p.connect(this.master); p.connect(this.verbIn); } else { g.connect(this.master); g.connect(this.verbIn); }
    for (const o of [o1, o2, lfo]) { o.start(t); o.stop(t + dur + 0.1); }
  }
  tick(dt) {
    if (!this.ctx || !this.on) return;
    const L = this.lp, far = (a, d, y = 0.5) => ({ x: L.x + Math.cos(a) * d, y, z: L.z + Math.sin(a) * d });
    this.cricketT -= dt;
    if (this.cricketT < 0) { // cırcır: 4.5 kHz civarı, 3–5 vuruşluk ötüş
      this.cricketT = R(0.8, 2.6); const t = this.ctx.currentTime, a = Math.random() * 6.28, d = R(15, 30);
      const o = this.out({ x: Math.cos(a) * d, y: 0.2, z: Math.sin(a) * d }, 0, 0.09, 4);
      const n = 3 + (Math.random() * 3 | 0), f = R(4300, 4700); for (let i = 0; i < n; i++) this.tn(o, t + i * 0.055, 'sine', f, 0, 0.03, 0.3);
    }
    if (!this.banks) return; const B = this.banks;
    this.dogT -= dt; if (this.dogT < 0) { // uzak köpek havlaması (bazen uluma)
      this.dogT = R(18, 45); const p = far(Math.random() * 6.28, R(45, 80), 1);
      if (Math.random() < 0.2 && B.dog.howl.length) this.spat(B.dog.howl[0], p, { gain: 0.5, ref: 8, roll: 1, wet: 0.5, lp: 1800, hrtfD: 0, rate: R(0.92, 1.05) });
      else if (B.dog.bark.length) { const n = 2 + (Math.random() * 4 | 0); let tt = 0; for (let i = 0; i < n; i++) { this.spat(this.pick(B.dog.bark, 'dog'), p, { gain: 0.55, ref: 8, roll: 1, wet: 0.5, lp: 2000, hrtfD: 0, delay: tt, rate: R(0.95, 1.05) }); tt += R(0.25, 0.6); } }
    }
    this.sirenT -= dt; if (this.sirenT < 0) { this.sirenT = R(70, 140); this.siren(); }
    this.creakT -= dt; if (this.creakT < 0) { // rüzgârda sallanan tabela / menteşe
      this.creakT = R(9, 22); if (B.creak.length) this.spat(this.pick(B.creak, 'cr'), { x: Math.random() < 0.5 ? -7.3 : 7.3, y: 4.7, z: R(-6, 5) }, { gain: 0.16, rate: R(0.85, 1.15), ref: 2, wet: 0.2 });
    }
    this.farT -= dt; if (this.farT < 0) { // sisin içinden gelen uzak inilti
      this.farT = R(12, 30); const a = R(-2.4, -0.7); if (B.groan.walker.length && this.live('vox') < MAXV - 2) this.spat(this.pick(B.groan.walker, 'far'), far(a, R(30, 50), 1.5), { gain: 0.6, rate: R(0.8, 1.0), ref: 5, wet: 0.6, lp: 1500, hrtfD: 0 });
    }
  }
}
