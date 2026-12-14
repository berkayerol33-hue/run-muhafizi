// Kristal Nabız — müzik motoru.
// Bütün şarkılar bu dosyada kodla bestelenir ve Web Audio ile sentezlenir (hazır ses dosyası yok).
// Besteler tohumlu rastgele sayılarla üretildiği için her açılışta aynıdır.

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SCALES = {
  minor: [0, 2, 3, 5, 7, 8, 10],
  major: [0, 2, 4, 5, 7, 9, 11],
  hicaz: [0, 1, 4, 5, 7, 8, 10],
};

// Bölümler: [tür, ölçü sayısı, enerji 0..3]
const FORM_A = [['giris', 4, 1], ['kita', 8, 2], ['yukselis', 4, 2], ['doruk', 8, 3], ['ara', 4, 1], ['yukselis', 4, 2], ['doruk', 8, 3], ['cikis', 4, 1]];

export const SONGS = [
  {
    id: 'gece', name: 'Gece Mavisi', style: 'Sakin synthwave', bpm: 96, root: 57, scale: 'minor',
    prog: [0, 5, 2, 6], seed: 11, density: 0.42, leadOct: 12, arp: 8, bass: 'pulse', drums: 'chill', wave: 'triangle',
    form: [['giris', 4, 1], ['kita', 8, 2], ['yukselis', 4, 2], ['doruk', 8, 3], ['ara', 4, 1], ['doruk', 8, 3], ['cikis', 4, 1]],
    color: ['#ff9a4d', '#4fd8ff'],
  },
  {
    id: 'kervan', name: 'Neon Kervan', style: 'Hicaz ezgili elektronik', bpm: 112, root: 50, scale: 'hicaz',
    prog: [0, 0, 6, 0, 3, 6, 0, 0], seed: 23, density: 0.62, leadOct: 12, arp: 0, bass: 'dum', drums: 'darbuka', wave: 'sawtooth',
    form: FORM_A,
    color: ['#ffb347', '#3fe0c5'],
  },
  {
    id: 'kuzey', name: 'Kuzey Işığı', style: 'Yükselen trance', bpm: 124, root: 53, scale: 'major',
    prog: [5, 3, 0, 4], seed: 37, density: 0.5, leadOct: 12, arp: 16, bass: 'offbeat', drums: 'four', wave: 'sawtooth',
    form: [['giris', 4, 1], ['kita', 8, 2], ['yukselis', 4, 2], ['doruk', 8, 3], ['ara', 4, 1], ['yukselis', 4, 2], ['doruk', 12, 3], ['cikis', 4, 1]],
    color: ['#ff8fb1', '#62e6ff'],
  },
  {
    id: 'firtina', name: 'Fırtına Çekirdeği', style: 'Hızlı ve sert elektro', bpm: 140, root: 52, scale: 'minor',
    prog: [0, 5, 6, 4], seed: 59, density: 0.58, leadOct: 12, arp: 16, bass: 'roll', drums: 'hard', wave: 'square',
    form: [['giris', 4, 1], ['kita', 8, 2], ['yukselis', 4, 2], ['doruk', 8, 3], ['ara', 4, 1], ['yukselis', 4, 2], ['doruk', 16, 3], ['cikis', 4, 1]],
    color: ['#ff7a3d', '#46c8ff'],
  },
];

const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

// Besteyi üret: notalar ve olay listesi (oyun haritası için de kullanılır)
export function compose(song) {
  const R = rng(song.seed * 7919);
  const sc = SCALES[song.scale];
  const beat = 60 / song.bpm, bar = beat * 4;
  const deg2midi = (d, oct = 0) => {
    const o = Math.floor(d / 7), k = ((d % 7) + 7) % 7;
    return song.root + oct + o * 12 + sc[k];
  };
  const sections = []; let t = 0, barIdx = 0;
  for (const [type, bars, energy] of song.form) {
    sections.push({ type, t0: t, t1: t + bars * bar, bar0: barIdx, bars, energy });
    t += bars * bar; barIdx += bars;
  }
  const totalBars = barIdx, duration = t + bar * 1.5; // son akorun sönmesi için pay

  // Ezgi motifleri: 2 ölçü = 16 sekizlik
  const makeMotif = (dens) => {
    const notes = []; let deg = 2 + Math.floor(R() * 3);
    for (let s = 0; s < 16; s++) {
      const strong = s % 4 === 0 ? 1 : s % 2 === 0 ? 0.6 : 0.3;
      if (R() < dens * strong * 1.4 || s === 0) {
        const step = [-2, -1, -1, 1, 1, 2, 0, 3, -3][Math.floor(R() * 9)];
        deg = Math.max(-1, Math.min(9, deg + step));
        notes.push({ s, deg, len: 1 });
      }
    }
    for (let i = 0; i < notes.length; i++) notes[i].len = (i + 1 < notes.length ? notes[i + 1].s : 16) - notes[i].s;
    return notes;
  };
  const motA = makeMotif(song.density), motB = makeMotif(song.density * 0.9);
  const motA2 = motA.map(n => ({ ...n }));
  if (motA2.length > 2) { motA2[motA2.length - 1].deg += 2; motA2[motA2.length - 2].deg -= 1; }
  const phrase = [motA, motA2, motB, motA]; // 8 ölçü

  const chordOf = b => song.prog[b % song.prog.length];
  const chordTones = b => { const c = chordOf(b); return [c, c + 2, c + 4]; };
  const snapToChord = (deg, b) => {
    const tones = chordTones(b); let best = deg, bd = 99;
    for (const tn of tones) for (const o of [-7, 0, 7]) { const d = Math.abs(tn + o - deg); if (d < bd) { bd = d; best = tn + o; } }
    return best;
  };

  const ev = { beats: [], kicks: [], snares: [], melody: [], hats: [], sections, beat, bar, duration, totalBars };
  const N = { kick: [], snare: [], clap: [], hat: [], ohat: [], crash: [], dum: [], tek: [], bass: [], pad: [], lead: [], arp: [], riser: [] };

  for (const sec of sections) {
    for (let bi = 0; bi < sec.bars; bi++) {
      const b = sec.bar0 + bi, tb = sec.t0 + bi * bar, e = sec.energy;
      const lastBarOfSec = bi === sec.bars - 1;
      for (let q = 0; q < 4; q++) ev.beats.push(tb + q * beat);
      // Akor dolgusu
      N.pad.push({ t: tb, dur: bar, tones: chordTones(b).map(d => deg2midi(d, 0)), e });
      if (bi === 0 && (sec.type === 'doruk' || sec.type === 'kita')) N.crash.push({ t: tb, v: sec.type === 'doruk' ? 1 : 0.6 });
      if (sec.type === 'yukselis' && bi === 0) N.riser.push({ t: tb, dur: sec.bars * bar });

      // Davul
      const d = song.drums;
      const kickOn = q16 => {
        if (e === 0) return false;
        if (sec.type === 'giris' && bi < 2) return false;
        if (d === 'chill') return q16 === 0 || q16 === 10 || (e >= 3 && q16 === 8);
        if (d === 'darbuka') return e >= 3 && (q16 === 0 || q16 === 8);
        if (sec.type === 'ara') return q16 === 0;
        if (sec.type === 'yukselis' && bi === sec.bars - 1) return q16 % 2 === 0;
        return q16 % 4 === 0;
      };
      for (let q16 = 0; q16 < 16; q16++) {
        const tt = tb + q16 * beat / 4;
        if (kickOn(q16)) { N.kick.push({ t: tt }); ev.kicks.push(tt); }
        const snareBeat = q16 === 4 || q16 === 12;
        if (d !== 'darbuka' && e >= 2 && snareBeat) { (d === 'four' ? N.clap : N.snare).push({ t: tt, v: 1 }); ev.snares.push(tt); }
        if (d === 'hard' && e >= 3 && q16 === 14 && R() < 0.4) N.snare.push({ t: tt, v: 0.5 });
        if (sec.type === 'yukselis' && lastBarOfSec && q16 >= 8 && d !== 'darbuka') N.snare.push({ t: tt, v: 0.35 + q16 / 30 });
        if (sec.type === 'yukselis' && bi === sec.bars - 2 && q16 % 4 === 0) N.snare.push({ t: tt, v: 0.4 });
        if (d === 'darbuka' && e >= 1) {
          const dumAt = [0, 6, 10], tekAt = [4, 12, 14];
          if (dumAt.includes(q16)) { N.dum.push({ t: tt, v: 1 }); if (q16 !== 6) ev.kicks.push(tt); }
          if (tekAt.includes(q16)) { N.tek.push({ t: tt, v: q16 === 14 ? 0.6 : 1 }); if (q16 === 4 || q16 === 12) ev.snares.push(tt); }
          if (e >= 2 && (q16 === 7 || q16 === 15) && R() < 0.7) N.tek.push({ t: tt, v: 0.45 });
        }
        // hihat
        if (e >= 2 || (e === 1 && sec.type !== 'giris')) {
          const step = (d === 'hard' || d === 'four') && e >= 3 ? 1 : 2;
          if (q16 % step === 0) {
            if (d === 'four' && q16 % 4 === 2) N.ohat.push({ t: tt, v: 0.7 });
            else N.hat.push({ t: tt, v: q16 % 4 === 2 ? 0.8 : 0.45 });
            ev.hats.push(tt);
          }
        }
      }

      // Bas
      const root = deg2midi(chordOf(b), -12);
      const bp = song.bass;
      if (e >= 1 && !(sec.type === 'giris' && bi < 2)) {
        for (let q8 = 0; q8 < 8; q8++) {
          const tt = tb + q8 * beat / 2;
          let on = false, len = beat / 2 * 0.85, m = root;
          if (bp === 'pulse') on = true;
          if (bp === 'offbeat') on = q8 % 2 === 1;
          if (bp === 'dum') { on = q8 === 0 || q8 === 3 || q8 === 5; len = beat * 0.9; }
          if (bp === 'roll') { on = true; len = beat / 2 * 0.6; if (q8 === 7) m = root + 12; }
          if (sec.type === 'ara') on = q8 === 0, len = bar * 0.9;
          if (on) N.bass.push({ t: tt, dur: len, m, e });
          if (bp === 'roll' && e >= 3) N.bass.push({ t: tt + beat / 4, dur: beat / 4 * 0.6, m, e });
        }
      }

      // Arpej
      if (song.arp && e >= 2) {
        const steps = song.arp, tones = chordTones(b);
        for (let s = 0; s < steps; s++) {
          if (e === 2 && steps === 16 && s % 2 === 1) continue;
          const tt = tb + s * bar / steps;
          const idx = [0, 1, 2, 1, 0, 2, 1, 2][s % 8];
          N.arp.push({ t: tt, dur: bar / steps * 0.8, m: deg2midi(tones[idx], 12 + (s % 8 >= 4 ? 12 : 0)), v: e === 3 ? 1 : 0.6 });
        }
      }

      // Ezgi
      const playLead = e >= 3 || (e === 2 && sec.type === 'kita') || (song.drums === 'darbuka' && e >= 2);
      if (playLead) {
        const mot = phrase[Math.floor(bi / 2) % 4];
        const half = bi % 2;
        for (const n of mot) {
          if ((n.s < 8) !== (half === 0)) continue;
          if (sec.type === 'kita' && song.drums !== 'darbuka' && n.s % 2 === 1) continue; // kıtada sade
          const tt = tb + (n.s - half * 8) * beat / 2;
          let deg = n.s % 4 === 0 ? snapToChord(n.deg, b) : n.deg;
          if (sec.type === 'kita') deg -= 0;
          const dur = Math.min(n.len, 8 - (n.s - half * 8)) * beat / 2;
          const oct = song.leadOct + (sec.type === 'kita' ? -12 : 0);
          N.lead.push({ t: tt, dur: dur * 0.92, m: deg2midi(deg, oct), e });
          ev.melody.push({ t: tt, deg, dur });
          // süsleme (hicaz)
          if (song.scale === 'hicaz' && dur >= beat && R() < 0.35) N.lead.push({ t: tt - beat / 8, dur: beat / 8, m: deg2midi(deg + 1, oct), e, orn: 1 });
        }
      }
    }
  }
  ev.melody.sort((a, b) => a.t - b.t);
  ev.kicks.sort((a, b) => a - b);
  return { ev, N, duration, song };
}

// ---------- örnek (sample) sentezi ----------
function biquad(type, f, q, sr) {
  const w = 2 * Math.PI * f / sr, c = Math.cos(w), s = Math.sin(w), al = s / (2 * q);
  let b0, b1, b2, a0 = 1 + al, a1 = -2 * c, a2 = 1 - al;
  if (type === 'hp') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = (1 + c) / 2; }
  else if (type === 'bp') { b0 = al; b1 = 0; b2 = -al; }
  else { b0 = (1 - c) / 2; b1 = 1 - c; b2 = (1 - c) / 2; }
  b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return x => { const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; };
}

const sampleCache = new Map();
export function makeSamples(ctx) {
  const sr = ctx.sampleRate;
  if (!sampleCache.has(sr)) sampleCache.set(sr, synthSamples(sr));
  const raw = sampleCache.get(sr), S = {};
  for (const k in raw) {
    const chs = raw[k], b = ctx.createBuffer(chs.length, chs[0].length, sr);
    chs.forEach((d, c) => b.copyToChannel(d, c));
    S[k] = b;
  }
  return S;
}
function synthSamples(sr) {
  const R = rng(4242);
  const mk = (dur, fn, ch = 1) => {
    const n = Math.floor(dur * sr), out = [];
    for (let c = 0; c < ch; c++) { const d = new Float32Array(n); fn(d, n, c); out.push(d); }
    return out;
  };
  const noise = () => R() * 2 - 1;
  const S = {};
  S.kick = mk(0.5, (d, n) => {
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr, f = 44 + 120 * Math.exp(-t * 32);
      ph += 2 * Math.PI * f / sr;
      const env = Math.exp(-t * 6.5) * Math.min(1, t / 0.0015);
      d[i] = Math.tanh(Math.sin(ph) * env * 1.6) * 0.95 + (t < 0.004 ? noise() * 0.25 * (1 - t / 0.004) : 0);
    }
  });
  S.snare = mk(0.35, (d, n) => {
    const hp = biquad('hp', 1200, 0.7, sr), bp = biquad('bp', 3200, 0.8, sr);
    for (let i = 0; i < n; i++) {
      const t = i / sr, nz = noise();
      d[i] = (hp(nz) * 0.55 + bp(nz) * 0.35) * Math.exp(-t * 16) + Math.sin(2 * Math.PI * 185 * t) * Math.exp(-t * 28) * 0.55;
    }
  });
  S.clap = mk(0.4, (d, n) => {
    const bp = biquad('bp', 1500, 1.2, sr);
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      let env = 0;
      for (const o of [0, 0.011, 0.022]) if (t >= o) env = Math.max(env, Math.exp(-(t - o) * (o < 0.02 ? 120 : 11)));
      d[i] = bp(noise()) * env * 2.2;
    }
  });
  S.hat = mk(0.07, (d, n) => {
    const hp = biquad('hp', 7500, 0.8, sr);
    for (let i = 0; i < n; i++) { const t = i / sr; d[i] = hp(noise()) * Math.exp(-t * 70) * 0.6; }
  });
  S.ohat = mk(0.35, (d, n) => {
    const hp = biquad('hp', 6500, 0.8, sr);
    for (let i = 0; i < n; i++) { const t = i / sr; d[i] = hp(noise()) * Math.exp(-t * 11) * 0.45; }
  });
  S.crash = mk(2.4, (d, n, c) => {
    const hp = biquad('hp', 4200, 0.6, sr);
    for (let i = 0; i < n; i++) { const t = i / sr; d[i] = hp(noise()) * Math.exp(-t * 2.1) * 0.42 * Math.min(1, t / 0.003); }
  }, 2);
  S.dum = mk(0.5, (d, n) => {
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr, f = 78 + 50 * Math.exp(-t * 25); ph += 2 * Math.PI * f / sr;
      d[i] = Math.sin(ph) * Math.exp(-t * 8) * 0.95 + (t < 0.01 ? noise() * 0.2 : 0);
    }
  });
  S.tek = mk(0.12, (d, n) => {
    const bp = biquad('bp', 2600, 3, sr);
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      d[i] = (bp(noise()) * 1.6 + Math.sin(2 * Math.PI * 920 * t) * 0.35) * Math.exp(-t * 45);
    }
  });
  S.noise = mk(4, (d, n) => { for (let i = 0; i < n; i++) d[i] = noise(); });
  return S;
}

let irCache = null;
function impulse(ctx, dur = 2.0) {
  const sr = ctx.sampleRate, n = Math.floor(dur * sr), b = ctx.createBuffer(2, n, sr);
  if (irCache && irCache[0].length === n) { b.copyToChannel(irCache[0], 0); b.copyToChannel(irCache[1], 1); return b; }
  const R = rng(99);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c); let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr; lp += (R() * 2 - 1 - lp) * (0.55 - 0.4 * t / dur);
      d[i] = lp * Math.exp(-t * 2.9) * (t < 0.01 ? t / 0.01 : 1);
    }
  }
  irCache = [b.getChannelData(0).slice(), b.getChannelData(1).slice()];
  return b;
}

// Besteyi verilen bağlamda (genelde OfflineAudioContext) çal
export function schedule(ctx, comp, out) {
  const { N, song } = comp;
  const S = makeSamples(ctx);
  const master = ctx.createGain(); master.gain.value = 0.82;
  master.connect(out);
  const rev = ctx.createConvolver(); rev.buffer = impulse(ctx);
  const revOut = ctx.createGain(); revOut.gain.value = 0.32; rev.connect(revOut); revOut.connect(master);
  const delay = ctx.createDelay(2); delay.delayTime.value = (60 / song.bpm) * 0.75;
  const fb = ctx.createGain(); fb.gain.value = 0.32; const dlp = ctx.createBiquadFilter(); dlp.type = 'lowpass'; dlp.frequency.value = 3200;
  delay.connect(dlp); dlp.connect(fb); fb.connect(delay); const dOut = ctx.createGain(); dOut.gain.value = 0.5; dlp.connect(dOut); dOut.connect(master); dOut.connect(rev);

  const drums = ctx.createGain(); drums.gain.value = 0.9; drums.connect(master);
  const drumRev = ctx.createGain(); drumRev.gain.value = 0.12; drums.connect(drumRev); drumRev.connect(rev);
  const duck = ctx.createGain(); duck.connect(master); // pad + arp yan zincir pompası
  const duckRev = ctx.createGain(); duckRev.gain.value = 0.6; duck.connect(duckRev); duckRev.connect(rev);
  for (const k of N.kick) {
    duck.gain.setValueAtTime(1, k.t);
    duck.gain.linearRampToValueAtTime(0.38, k.t + 0.01);
    duck.gain.setTargetAtTime(1, k.t + 0.03, 0.08);
  }

  const play = (buf, t, v, dest, rate = 1, pan = 0) => {
    const s = ctx.createBufferSource(); s.buffer = buf; s.playbackRate.value = rate;
    const g = ctx.createGain(); g.gain.value = v;
    s.connect(g);
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(dest); }
    else g.connect(dest);
    s.start(t);
  };
  for (const k of N.kick) play(S.kick, k.t, 0.95, drums);
  for (const k of N.snare) play(S.snare, k.t, 0.55 * k.v, drums);
  for (const k of N.clap) play(S.clap, k.t, 0.5 * k.v, drums);
  let hp = 0;
  for (const k of N.hat) play(S.hat, k.t, 0.32 * k.v, drums, 1, (hp ^= 1) ? 0.25 : -0.15);
  for (const k of N.ohat) play(S.ohat, k.t, 0.3 * k.v, drums, 1, 0.2);
  for (const k of N.crash) play(S.crash, k.t, 0.5 * k.v, drums);
  for (const k of N.dum) play(S.dum, k.t, 0.8 * k.v, drums);
  for (const k of N.tek) play(S.tek, k.t, 0.45 * k.v, drums, 1, k.v < 0.6 ? -0.3 : 0.15);

  // Yükselen gürültü
  for (const r of N.riser) {
    const s = ctx.createBufferSource(); s.buffer = S.noise; s.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.2;
    f.frequency.setValueAtTime(300, r.t); f.frequency.exponentialRampToValueAtTime(9000, r.t + r.dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, r.t); g.gain.exponentialRampToValueAtTime(0.22, r.t + r.dur * 0.97); g.gain.linearRampToValueAtTime(0, r.t + r.dur);
    s.connect(f); f.connect(g); g.connect(master); g.connect(rev);
    s.start(r.t); s.stop(r.t + r.dur + 0.05);
  }

  // Bas
  const bassBus = ctx.createGain(); bassBus.gain.value = 0.5; bassBus.connect(master);
  for (const n of N.bass) {
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(n.m);
    const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = mtof(n.m);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 6;
    const top = 300 + n.e * 380;
    f.frequency.setValueAtTime(top * 2.2, n.t); f.frequency.exponentialRampToValueAtTime(140, n.t + Math.min(0.25, n.dur));
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, n.t); g.gain.linearRampToValueAtTime(0.5, n.t + 0.006);
    g.gain.setValueAtTime(0.45, n.t + n.dur * 0.8); g.gain.linearRampToValueAtTime(0, n.t + n.dur);
    o.connect(f); o2.connect(g); f.connect(g); g.connect(bassBus);
    o.start(n.t); o2.start(n.t); o.stop(n.t + n.dur + 0.02); o2.stop(n.t + n.dur + 0.02);
  }

  // Akor dolgusu (pad): katlı testere, yavaş açılır
  const padBus = ctx.createGain(); padBus.gain.value = 0.16; padBus.connect(duck);
  for (const p of N.pad) {
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 0.8;
    const lo = 500 + p.e * 600;
    f.frequency.setValueAtTime(lo, p.t); f.frequency.linearRampToValueAtTime(lo * 1.8, p.t + p.dur * 0.6); f.frequency.linearRampToValueAtTime(lo, p.t + p.dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, p.t); g.gain.linearRampToValueAtTime(p.e >= 3 ? 1 : 0.8, p.t + 0.25);
    g.gain.setValueAtTime(p.e >= 3 ? 1 : 0.8, p.t + p.dur - 0.08); g.gain.linearRampToValueAtTime(0, p.t + p.dur + 0.25);
    f.connect(g); g.connect(padBus);
    p.tones.forEach((m, i) => {
      for (const det of (p.e >= 3 ? [-11, 0, 12] : [-7, 7])) {
        const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(m + (i === 0 ? 0 : 0)); o.detune.value = det;
        o.connect(f); o.start(p.t); o.stop(p.t + p.dur + 0.3);
      }
    });
  }

  // Arpej
  const arpBus = ctx.createGain(); arpBus.gain.value = 0.1; arpBus.connect(duck); arpBus.connect(delay);
  for (const a of N.arp) {
    const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = mtof(a.m);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(5200, a.t); f.frequency.exponentialRampToValueAtTime(900, a.t + a.dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, a.t); g.gain.linearRampToValueAtTime(0.9 * a.v, a.t + 0.004); g.gain.exponentialRampToValueAtTime(0.001, a.t + a.dur);
    o.connect(f); f.connect(g); g.connect(arpBus);
    o.start(a.t); o.stop(a.t + a.dur + 0.01);
  }

  // Ezgi
  const leadBus = ctx.createGain(); leadBus.gain.value = 0.16; leadBus.connect(master); leadBus.connect(delay);
  const leadRev = ctx.createGain(); leadRev.gain.value = 0.7; leadBus.connect(leadRev); leadRev.connect(rev);
  const lfo = ctx.createOscillator(); lfo.frequency.value = 5.2; const lfoG = ctx.createGain(); lfoG.gain.value = 9; lfo.connect(lfoG); lfo.start(0);
  for (const n of N.lead) {
    const g = ctx.createGain();
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 2;
    f.frequency.setValueAtTime(1800 + n.e * 900, n.t); f.frequency.exponentialRampToValueAtTime(1200 + n.e * 400, n.t + Math.max(0.05, n.dur));
    const atk = n.orn ? 0.004 : 0.012, v = n.orn ? 0.45 : 0.62;
    g.gain.setValueAtTime(0, n.t); g.gain.linearRampToValueAtTime(v, n.t + atk);
    g.gain.setTargetAtTime(v * 0.7, n.t + atk, 0.12);
    g.gain.setValueAtTime(v * 0.6, n.t + Math.max(atk + 0.01, n.dur)); g.gain.linearRampToValueAtTime(0, n.t + n.dur + 0.09);
    for (const [type, det, vol] of [[song.wave, -6, 1], ['triangle', 5, 0.8], ['sine', -1200, 0.5]]) {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = mtof(n.m); o.detune.value = det;
      if (n.dur > 0.3) lfoG.connect(o.detune);
      const og = ctx.createGain(); og.gain.value = vol; o.connect(og); og.connect(f);
      o.start(n.t); o.stop(n.t + n.dur + 0.12);
    }
    f.connect(g); g.connect(leadBus);
  }
}

// Olayları zaman penceresine göre böl (parça parça işlemek, binlerce düğümlü tek grafikten çok daha hızlı)
function sliceN(N, t0, t1) {
  const out = {}; let maxEnd = 0;
  for (const k in N) {
    out[k] = [];
    for (const e of N[k]) {
      if (e.t >= t0 && e.t < t1) {
        out[k].push({ ...e, t: e.t - t0 });
        maxEnd = Math.max(maxEnd, e.t - t0 + (e.dur || 0.5));
      }
    }
  }
  return { N: out, maxEnd };
}
function limiter(L, R, sr) {
  const rel = Math.exp(-1 / (0.16 * sr)), atk = Math.exp(-1 / (0.002 * sr));
  let env = 0; const th = 0.72;
  for (let i = 0; i < L.length; i++) {
    const a = Math.max(Math.abs(L[i]), Math.abs(R[i]));
    env = a > env ? atk * env + (1 - atk) * a : rel * env + (1 - rel) * a;
    const g = env > th ? th / env : 1;
    L[i] = Math.tanh(L[i] * g * 1.15) * 0.92; R[i] = Math.tanh(R[i] * g * 1.15) * 0.92;
  }
}
// Şarkıyı OfflineAudioContext ile parça parça işleyip tek ses verisine dönüştür
export async function renderSong(comp, sampleRate = 44100, onProgress) {
  const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const sr = sampleRate, total = Math.ceil(comp.duration * sr), TAIL = 2.4;
  const L = new Float32Array(total), R = new Float32Array(total);
  const span = comp.ev.bar * 2, chunks = [];
  for (let t = 0; t < comp.duration - 0.01; t += span) chunks.push([t, t + span]);
  let next = 0, done = 0;
  const worker = async () => {
    while (next < chunks.length) {
      const [t0, t1] = chunks[next++];
      const sub = sliceN(comp.N, t0, t1);
      const len = Math.max(t1 - t0, sub.maxEnd) + TAIL;
      const ctx = new OAC(2, Math.ceil(len * sr), sr);
      schedule(ctx, { ...comp, N: sub.N }, ctx.destination);
      const buf = await ctx.startRendering();
      const off = Math.round(t0 * sr), a = buf.getChannelData(0), b = buf.getChannelData(1);
      const n = Math.min(a.length, total - off);
      for (let i = 0; i < n; i++) { L[off + i] += a[i]; R[off + i] += b[i]; }
      done++; if (onProgress) onProgress(done / chunks.length);
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  limiter(L, R, sr);
  return { L, R, sr, duration: total / sr };
}
