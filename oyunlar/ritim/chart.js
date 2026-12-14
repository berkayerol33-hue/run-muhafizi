// Kristal Nabız — müzikten kristal haritası üretimi.
import { rng } from './music.js';

// Yönler: kesiş yönü (kılıcın gitmesi gereken yön)
export const DIRS = [
  [0, -1], [0, 1], [-1, 0], [1, 0],
  [-Math.SQRT1_2, -Math.SQRT1_2], [Math.SQRT1_2, -Math.SQRT1_2],
  [-Math.SQRT1_2, Math.SQRT1_2], [Math.SQRT1_2, Math.SQRT1_2],
  [0, 0], // nokta: her yön
];
export const D_DOWN = 0, D_UP = 1, D_DL = 4, D_DR = 5, D_UL = 6, D_UR = 7, D_ANY = 8;

export const DIFFS = [
  { name: 'Kolay', speed: 8.5, gapHand: 0.55, gapAny: 0.4, pDouble: 0, pDot: 0.35, pDiag: 0, mines: 0, walls: 0, tol: 85, drain: 0.6 },
  { name: 'Normal', speed: 10.5, gapHand: 0.34, gapAny: 0.19, pDouble: 0.12, pDot: 0.14, pDiag: 0.2, mines: 0.22, walls: 0.22, tol: 72, drain: 1 },
  { name: 'Zor', speed: 13, gapHand: 0.22, gapAny: 0.11, pDouble: 0.22, pDot: 0.05, pDiag: 0.32, mines: 0.4, walls: 0.4, tol: 62, drain: 1.25 },
];

export function makeChart(comp, diffIdx) {
  const D = DIFFS[diffIdx];
  const { ev, song } = comp;
  const R = rng(song.seed * 131 + diffIdx * 17 + 5);
  const beat = ev.beat, bar = ev.bar;
  const secAt = t => ev.sections.find(s => t >= s.t0 && t < s.t1) || ev.sections[ev.sections.length - 1];

  // Aday zamanlar
  const cand = new Map();
  const add = (t, w, pitch) => {
    const k = Math.round(t * 1000);
    const c = cand.get(k);
    if (!c || c.w < w) cand.set(k, { t, w, pitch: pitch ?? (c && c.pitch) });
  };
  for (const b of ev.beats) {
    const s = secAt(b), q = Math.round((b - s.t0) / beat) % 4;
    if (diffIdx === 0) { if ((q === 0 || q === 2) && s.energy >= 1) add(b, 1); if (s.energy >= 3 && (q === 1 || q === 3) && R() < 0.35) add(b, 0.5); }
    else add(b, s.energy >= 2 ? 0.8 : (q % 2 === 0 ? 0.7 : 0.3));
  }
  if (diffIdx >= 1) for (const m of ev.melody) add(m.t, 0.9, m.deg);
  if (diffIdx === 2) for (const h of ev.hats) { const s = secAt(h); if (s.energy >= 3 && R() < 0.35) add(h, 0.5); }
  if (diffIdx >= 1) for (const k of ev.kicks) add(k, 0.85);

  const start = bar * 1, end = ev.sections[ev.sections.length - 1].t1 - beat;
  const times = [...cand.values()].filter(c => c.t >= start && c.t <= end).sort((a, b) => a.t - b.t);

  // Duvarlar (önce belirlenir ki kristaller kaçınabilsin)
  const walls = [];
  if (D.walls > 0) {
    for (const s of ev.sections) {
      if (s.energy < 3) continue;
      for (let bi = 1; bi < s.bars - 1; bi += 2) {
        if (R() < D.walls) {
          const t0 = s.t0 + bi * bar, len = bar * (R() < 0.5 ? 1 : 0.5) + beat;
          const side = R() < 0.5 ? -1 : 1;
          walls.push({ t: t0, dur: len, side });
        }
      }
    }
  }
  const wallAt = t => walls.find(w => t >= w.t - 0.15 && t <= w.t + w.dur + 0.15);

  const notes = [];
  const hand = [{ last: -9, parity: 0, col: 1 }, { last: -9, parity: 0, col: 2 }];
  let lastAny = -9, lastHand = 1;
  const pitchRow = (p, down) => {
    if (p == null) return down ? 1 + (R() < 0.35 ? 1 : 0) : (R() < 0.6 ? 0 : 1);
    if (down) return p >= 5 ? 2 : 1;
    return p <= 2 ? 0 : 1;
  };
  const place = (t, h, pitch, forcedDir) => {
    const H = hand[h];
    const down = H.parity === 0;
    let dir = down ? D_DOWN : D_UP;
    if (forcedDir != null) dir = forcedDir;
    else if (R() < D.pDot) dir = D_ANY;
    else if (R() < D.pDiag) dir = down ? (h === 0 ? D_DL : D_DR) : (h === 0 ? D_UR : D_UL);
    let col = h === 0 ? (R() < 0.62 ? 1 : 0) : (R() < 0.62 ? 2 : 3);
    if (Math.abs(col - H.col) > 1 && R() < 0.7) col = H.col;
    let row = dir === D_ANY ? 1 : pitchRow(pitch, down);
    if (dir === D_UP && row === 2) row = 1;
    const w = wallAt(t);
    if (w) { // duvar tarafını boşalt
      if (w.side < 0) col = h === 0 ? 2 : 3; else col = h === 0 ? 0 : 1;
    }
    notes.push({ t, hand: h, col, row, dir, kind: 'n' });
    H.last = t; H.parity ^= 1; H.col = col;
  };
  for (const c of times) {
    const t = c.t, s = secAt(t);
    if (t - lastAny < D.gapAny) continue;
    if (diffIdx >= 1 && s.energy <= 1 && c.w < 0.7) continue;
    const okL = t - hand[0].last >= D.gapHand, okR = t - hand[1].last >= D.gapHand;
    if (!okL && !okR) continue;
    const isDown = s.t0 === t || Math.abs(((t - s.t0) / bar) % 1) < 0.001;
    const wantDouble = okL && okR && hand[0].parity === hand[1].parity && !wallAt(t) &&
      (R() < D.pDouble * (s.energy >= 3 ? 1.6 : 0.6) || (isDown && s.energy >= 3 && diffIdx >= 1 && R() < 0.6));
    if (wantDouble) {
      place(t, 0, c.pitch); place(t, 1, c.pitch);
      const a = notes[notes.length - 2], b = notes[notes.length - 1];
      if (a.dir === D_ANY || b.dir === D_ANY) { a.dir = b.dir = (a.dir === D_ANY ? b.dir : a.dir); }
      if (a.dir === D_ANY) a.dir = b.dir = D_DOWN;
      b.row = a.row; if (a.col === 1 && b.col === 2 && R() < 0.5) { a.col = 0; b.col = 3; }
      lastAny = t; continue;
    }
    let h = lastHand ^ 1;
    if (h === 0 ? !okL : !okR) h ^= 1;
    if (diffIdx >= 1 && c.pitch != null && okL && okR && R() < 0.25) h = c.pitch >= 4 ? 1 : 0; // yüksek perde sağ el
    place(t, h, c.pitch);
    lastHand = h; lastAny = t;
  }

  // Diken küreleri
  if (D.mines > 0) {
    for (const s of ev.sections) {
      if (s.energy < 2) continue;
      for (let bi = 0; bi < s.bars; bi += 2) {
        if (R() > D.mines) continue;
        const t = s.t0 + bi * bar + beat * (1.5 + Math.floor(R() * 2));
        const near = notes.filter(n => Math.abs(n.t - t) < 0.3);
        let col = Math.floor(R() * 4), row = R() < 0.5 ? 0 : 2;
        let tries = 0;
        while (near.some(n => n.col === col && Math.abs(n.row - row) < 2) && tries++ < 8) { col = Math.floor(R() * 4); row = R() < 0.5 ? 0 : 2; }
        if (tries < 8 && !wallAt(t)) notes.push({ t, col, row, dir: D_ANY, kind: 'm' });
      }
    }
  }
  notes.sort((a, b) => a.t - b.t);
  const count = notes.filter(n => n.kind === 'n').length;
  return { notes, walls, count, diff: D, diffIdx };
}
