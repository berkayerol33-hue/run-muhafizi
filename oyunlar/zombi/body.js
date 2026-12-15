// Son Mevzi — gerçekçi, kesintisiz zombi bedeni (prosedürel). Tek SkinnedMesh, mevcut 17 kemikli iskelet (zombie.js) korunur.
// Beden; profil halkalarından örülen sürekli yüzeylerden (gövde, kol, bacak, el, ayak) ve SDF ile yontulmuş baştan oluşur.
// Ağırlıklar eklemlerde yumuşak harmanlanır (omuz, dirsek, bilek, kalça, diz, ayak bileği, boyun, bel).
import * as THREE from './three.module.js';
import { BI, BIND } from './zombie.js';
import { HEAD, TORSO, SHIRT_TEARS, regionUV } from './zskin.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => { let t = (x - a) / (b - a); t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };
const gauss = (x, w) => Math.exp(-(x * x) / (w * w));
const angd = (a, b) => { let d = a - b; d -= Math.round(d / TAU) * TAU; return d; };
function mul(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
// değer gürültüsü (3B)
function h3(x, y, z, s) { let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(z, 0x9e3779b1) ^ Math.imul(s, 0x85ebca77); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); h ^= h >>> 15; return (h >>> 0) / 4294967296; }
function vn(x, y, z, s) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const a = lerp(h3(xi, yi, zi, s), h3(xi + 1, yi, zi, s), u), b = lerp(h3(xi, yi + 1, zi, s), h3(xi + 1, yi + 1, zi, s), u);
  const c = lerp(h3(xi, yi, zi + 1, s), h3(xi + 1, yi, zi + 1, s), u), d = lerp(h3(xi, yi + 1, zi + 1, s), h3(xi + 1, yi + 1, zi + 1, s), u);
  return lerp(lerp(a, b, v), lerp(c, d, v), w) * 2 - 1;
}
const fbm = (x, y, z, s) => vn(x, y, z, s) * 0.6 + vn(x * 2.1, y * 2.1, z * 2.1, s + 7) * 0.28 + vn(x * 4.3, y * 4.3, z * 4.3, s + 13) * 0.12;

// ---------- SDF yardımcıları ----------
function sdEll(px, py, pz, cx, cy, cz, rx, ry, rz) {
  const x = (px - cx) / rx, y = (py - cy) / ry, z = (pz - cz) / rz, k0 = Math.sqrt(x * x + y * y + z * z);
  const x2 = x / rx, y2 = y / ry, z2 = z / rz, k1 = Math.sqrt(x2 * x2 + y2 * y2 + z2 * z2);
  return k1 > 1e-9 ? k0 * (k0 - 1) / k1 : -Math.min(rx, ry, rz);
}
// konik kapsül (a->b, ra->rb)
function sdCone(px, py, pz, ax, ay, az, bx, by, bz, ra, rb) {
  const bax = bx - ax, bay = by - ay, baz = bz - az, pax = px - ax, pay = py - ay, paz = pz - az;
  const h = clamp((pax * bax + pay * bay + paz * baz) / (bax * bax + bay * bay + baz * baz), 0, 1);
  const dx = pax - bax * h, dy = pay - bay * h, dz = paz - baz * h;
  return Math.sqrt(dx * dx + dy * dy + dz * dz) - lerp(ra, rb, h);
}
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const smax = (a, b, k) => -smin(-a, -b, k);

// ---------- ağ kurucu ----------
class MB {
  constructor() { this.P = []; this.UV = []; this.C = []; this.SI = []; this.SW = []; this.G = []; this.D = []; this.F = []; this.I = []; this.n = 0; this.fix = new Set(); }
  v(p, uv, col, w, grp, dir, flag = 0) {
    this.P.push(p[0], p[1], p[2]); this.UV.push(uv[0], uv[1]); this.C.push(col[0], col[1], col[2]);
    // en büyük 4 ağırlık
    const e = Object.entries(w).filter(a => a[1] > 1e-4).sort((a, b) => b[1] - a[1]).slice(0, 4); let t = 0; for (const a of e) t += a[1];
    for (let k = 0; k < 4; k++) { if (k < e.length) { this.SI.push(BI[e[k][0]]); this.SW.push(e[k][1] / t); } else { this.SI.push(0); this.SW.push(0); } }
    this.G.push(grp); this.D.push(dir ? dir[0] : 0, dir ? dir[1] : 0, dir ? dir[2] : 0); this.F.push(flag);
    return this.n++;
  }
  t(a, b, c) { this.I.push(a, b, c); }
}
// ağırlık sözlüğüne kemik ekle: diğerlerini (1-w) ile ölçekle
function addW(W, b, w) { if (w <= 0) return W; w = Math.min(1, w); for (const k in W) W[k] *= (1 - w); W[b] = (W[b] || 0) + w; return W; }

// Halka örgüsü: rings[i] = {c, X, Z, ...}; konum = c + r(θ) * (sinθ X + cosθ Z)
function loft(mb, o) {
  const R = o.rings, n = R.length, th = o.thetas, m = th.length - 1, base = mb.n, t0 = mb.I.length;
  for (let i = 0; i < n; i++) {
    const g = R[i];
    for (let j = 0; j <= m; j++) {
      const t = th[j], st = Math.sin(t), ct = Math.cos(t);
      const dx = st * g.X[0] + ct * g.Z[0], dy = st * g.X[1] + ct * g.Z[1], dz = st * g.X[2] + ct * g.Z[2];
      const r = o.radius(g, i, t, j);
      const p = [g.c[0] + dx * r, g.c[1] + dy * r, g.c[2] + dz * r];
      if (o.post) o.post(p, g, i, t, j);
      const st2 = o.st(g, i, t, j);
      mb.v(p, regionUV(st2[2] || o.region, st2[0], st2[1]), o.color(p, g, i, j), o.weights(p, g, i, j), o.grp, [dx, dy, dz], o.flag || 0);
    }
  }
  const at = (i, j) => base + i * (m + 1) + j;
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < m; j++) {
    if (o.skip && o.skip(i, j)) continue;
    mb.t(at(i, j), at(i + 1, j), at(i, j + 1)); mb.t(at(i, j + 1), at(i + 1, j), at(i + 1, j + 1));
  }
  const cap = (ci, tip, end) => {
    const g = R[ci], tw = o.weights(tip, g, ci, 0), st2 = o.st(g, ci, 0, 0), dn = g.axis || [0, 0, 0];
    const ti = mb.v(tip, regionUV(st2[2] || o.region, 0.5, st2[1]), o.color(tip, g, ci, 0), tw, o.grp, end ? dn : [-dn[0], -dn[1], -dn[2]], o.flag || 0);
    for (let j = 0; j < m; j++) { if (end) mb.t(at(ci, j), ti, at(ci, j + 1)); else mb.t(ti, at(ci, j), at(ci, j + 1)); }
  };
  if (o.capStart) cap(0, o.capStart, false);
  if (o.capEnd) cap(n - 1, o.capEnd, true);
  // yön düzeltme: dışa bakmalı
  const mi = Math.max(0, Math.min(n - 2, n >> 1));
  let s = 0;
  for (let j = 0; j < m; j += Math.max(1, m >> 3)) {
    const a = at(mi, j), b = at(mi + 1, j), c = at(mi, j + 1), P = mb.P;
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
    const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    s += nx * mb.D[a * 3] + ny * mb.D[a * 3 + 1] + nz * mb.D[a * 3 + 2];
  }
  if ((s < 0) !== !!o.inward) for (let k = t0; k < mb.I.length; k += 3) { const x = mb.I[k + 1]; mb.I[k + 1] = mb.I[k + 2]; mb.I[k + 2] = x; }
  return { base, m, n, at };
}
// Bir örgünün iç yüzünü (çift taraflı etek/paça) ekle: aynı tepe noktaları, ters sargı, ayrı grup
function backfaces(mb, L, grp) {
  const map = new Map();
  const cp = i => { if (map.has(i)) return map.get(i); const k = mb.n; mb.P.push(mb.P[i * 3], mb.P[i * 3 + 1], mb.P[i * 3 + 2]); mb.UV.push(mb.UV[i * 2], mb.UV[i * 2 + 1]); mb.C.push(mb.C[i * 3] * 0.6, mb.C[i * 3 + 1] * 0.6, mb.C[i * 3 + 2] * 0.6); for (let q = 0; q < 4; q++) { mb.SI.push(mb.SI[i * 4 + q]); mb.SW.push(mb.SW[i * 4 + q]); } mb.G.push(grp); mb.D.push(-mb.D[i * 3], -mb.D[i * 3 + 1], -mb.D[i * 3 + 2]); mb.F.push(mb.F[i]); mb.n++; map.set(i, k); return k; };
  const end = mb.I.length;
  for (let k = L.t0; k < L.t1 && k < end; k += 3) mb.t(cp(mb.I[k]), cp(mb.I[k + 2]), cp(mb.I[k + 1]));
}
const thetasU = (m, t0 = 0) => { const a = []; for (let j = 0; j <= m; j++) a.push(t0 + TAU * j / m); return a; };

// Catmull-Rom profil tablosu: rows [key, v1, v2, ...]
function prof(rows) {
  return key => {
    let i = 0; while (i < rows.length - 2 && rows[i + 1][0] < key) i++;
    if (rows[0][0] > rows[rows.length - 1][0]) { i = 0; while (i < rows.length - 2 && rows[i + 1][0] > key) i++; }
    const p0 = rows[Math.max(0, i - 1)], p1 = rows[i], p2 = rows[i + 1], p3 = rows[Math.min(rows.length - 1, i + 2)];
    const t = clamp((key - p1[0]) / (p2[0] - p1[0]), 0, 1), out = [];
    for (let k = 1; k < p1.length; k++) {
      const a = p0[k], b = p1[k], c = p2[k], d = p3[k];
      out.push(0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t));
    }
    return out;
  };
}
// süperelips yarıçapı (ön/arka farklı derinlik)
function seR(st, ct, a, f, bk, p) { const d = ct >= 0 ? f : bk, x = Math.abs(st) / a, z = Math.abs(ct) / d; return Math.pow(Math.pow(x, p) + Math.pow(z, p), -1 / p); }

const col3 = hex => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };

// ================= BEDEN =================
export function buildBody(o) {
  const { shirt = 0x8a8f96, pants = 0x6a7280, skin = 0xffffff, bulk = 1, sleeves = true, shirtless = false, hair = true, seed = 1, brute = false } = o;
  const rnd = mul(seed * 7919 + 17), R = (a, b) => a + rnd() * (b - a), ch = p => rnd() < p;
  const mb = new MB();
  const Wb = bulk;
  // çeşit parametreleri
  const g = brute ? 1.05 : R(0.72, 0.98);               // dolgunluk: düşük = sıska, kemikli
  const emac = brute ? 0.2 : clamp((1 - g) / 0.26, 0, 1); // 0..1 sıskalık
  const SK = col3(skin), SH = col3(shirt), PA = col3(pants);
  const skinC = SK.map((c, k) => c * [0.86, 0.9, 0.88][k]);
  const th0 = R(0, TAU), mirror = ch(0.5);
  const headVar = brute ? 1 : (seed % 2);
  const nseed = seed * 31 + 5;
  // ayakkabı / bacak çeşitliliği
  const foot = { L: brute ? 'boot' : ch(0.2) ? 'bare' : ch(0.4) ? 'boot' : 'shoe', R: 'shoe' };
  foot.R = brute ? 'boot' : ch(0.15) ? 'bare' : (foot.L === 'bare' ? 'shoe' : foot.L);
  const shoeC = [[0.085, 0.055, 0.035], [0.03, 0.028, 0.026], [0.16, 0.15, 0.14], [0.06, 0.045, 0.034]][rnd() * 4 | 0];
  const tornLeg = !brute && ch(0.35) ? (ch(0.5) ? 'L' : 'R') : null;
  const cuffY = { L: R(0.05, 0.075), R: R(0.05, 0.075) };
  if (tornLeg) cuffY[tornLeg] = R(0.34, 0.44);
  const sleeveEnd = { L: 0, R: 0 }; // omuzdan aşağı (m)
  for (const s of ['L', 'R']) sleeveEnd[s] = shirtless ? null : sleeves ? (ch(0.25) ? R(0.22, 0.31) : R(0.46, 0.52)) : R(0.10, 0.16);
  const hemY = R(0.90, 0.95); // gömlek eteği
  const wounds = []; // ten üzerinde oyuklar (kopmuş et parçası)
  const nW = brute ? 2 : 1 + (rnd() * 3 | 0);
  const WSPOT = [
    () => ({ p: [0.205 * (ch(0.5) ? 1 : -1), R(0.95, 1.05), R(0.0, 0.03)], r: 0.035, d: 0.01 }), // ön kol
    () => ({ p: [0.205 * (ch(0.5) ? 1 : -1), R(1.2, 1.3), 0.03], r: 0.03, d: 0.009 }), // üst kol
    () => ({ p: [0.03 * (ch(0.5) ? 1 : -1), 1.47, 0.045], r: 0.022, d: 0.007 }), // boyun ısırığı
    () => ({ p: [0.1 * (ch(0.5) ? 1 : -1), R(0.3, 0.4), 0.05], r: 0.03, d: 0.009 }) // baldır (çıplaksa)
  ];
  for (let i = 0; i < nW; i++) wounds.push(WSPOT[rnd() * WSPOT.length | 0]());

  // ================= GÖVDE =================
  // y, yarı genişlik a, ön derinlik f, arka derinlik bk
  const TP = prof([
    [0.835, 0.112, 0.062, 0.074], [0.86, 0.142, 0.080, 0.094], [0.90, 0.157, 0.090, 0.106], [0.95, 0.161, 0.093, 0.102],
    [1.00, 0.158, 0.094, 0.094], [1.06, 0.144, 0.090, 0.088], [1.12, 0.146, 0.096, 0.090], [1.20, 0.154, 0.106, 0.097],
    [1.28, 0.162, 0.112, 0.103], [1.35, 0.168, 0.108, 0.103], [1.40, 0.170, 0.094, 0.098], [1.435, 0.150, 0.076, 0.088],
    [1.46, 0.116, 0.062, 0.074], [1.48, 0.084, 0.054, 0.063], [1.495, 0.064, 0.050, 0.058]
  ]);
  const torsoShape = (y, st, ct, cloth) => {
    let [a, f, bk] = TP(y);
    const upper = ss(1.0, 1.2, y);
    a *= Wb * lerp(1, 0.9 + 0.1 * g, 1 - upper * 0.3);
    bk *= Wb * (0.92 + 0.08 * g);
    const belly = gauss(y - 1.08, 0.09);
    f *= Wb * (1 - belly * (1 - g) * 0.5);
    if (brute) f += belly * 0.07 + gauss(y - 1.0, 0.06) * 0.02, a += belly * 0.025;
    if (cloth) { // kumaş içbükeylere girmez: göğüsten aşağı dökülür
      const fc = TP(1.28)[1] * Wb * 0.93 - Math.max(0, 1.28 - y) * 0.1; if (y < 1.28 && y > 0.98) f = Math.max(f, fc);
      a += 0.006; f += 0.008; bk += 0.008;
    }
    const p = 2.15 + 0.35 * gauss(y - 1.3, 0.12);
    return seR(st, ct, a, f, bk, p);
  };
  const torsoSculpt = (y, t, cloth) => {
    const at = Math.abs(t);
    let d = 0;
    if (!cloth) {
      d -= 0.008 * gauss(angd(t, Math.PI), 0.16) * ss(0.98, 1.1, y) * (1 - ss(1.42, 1.48, y)); // omurga oluğu
      d += (0.006 + 0.006 * emac) * gauss(Math.abs(angd(t, Math.PI)) - 0.55, 0.22) * gauss(y - 1.33, 0.06); // kürek
      d += 0.007 * gauss(at - 0.45, 0.3) * gauss(y - 1.32, 0.035) * (1 - emac * 0.5); // göğüs
      d += (0.004 + 0.005 * emac) * gauss(at - 0.55, 0.45) * gauss(y - 1.425, 0.012); // köprücük
      d -= (0.004 + 0.006 * emac) * gauss(at - 0.4, 0.22) * gauss(y - 1.405, 0.012); // köprücük altı çukur
      const ribAmp = brute ? 0.0015 : 0.0012 + 0.0045 * emac;
      const ribY = y + 0.055 * (1 - Math.cos(at)) * 0.5 - 0.02 * gauss(at, 0.5);
      const rib = Math.pow(Math.max(0, Math.sin((ribY - 1.08) / 0.027 * Math.PI)), 3);
      d += ribAmp * rib * ss(1.07, 1.12, y) * (1 - ss(1.33, 1.38, y)) * (1 - gauss(at, 0.16)) * (1 - gauss(angd(t, Math.PI), 0.35));
      d -= 0.004 * gauss(at, 0.06) * gauss(y - 1.045, 0.008); // göbek deliği
      d -= 0.003 * gauss(at, 0.05) * gauss(y - 1.32, 0.08); // göğüs kemiği oluğu
      for (const w of TORSO.wounds) d -= w.d * gauss(angd(t, w.th) / w.rt, 1) * gauss((y - w.y) / w.ry, 1) * (w.ribs ? 0.5 : 1);
    } else {
      d += 0.0035 * Math.sin(y * 210 + fbm(t * 1.3, y * 6, 0, nseed) * 6) * gauss(y - 1.06, 0.07);
      d += 0.004 * fbm(Math.cos(t) * 3, y * 9, Math.sin(t) * 3, nseed + 3);
      d -= 0.004 * gauss(at - 1.45, 0.25) * gauss(y - 1.34, 0.05);
    }
    d += 0.0025 * fbm(Math.cos(t) * 4, y * 11, Math.sin(t) * 4, nseed + 9);
    return d;
  };
  const torsoW = p => {
    const [x, y, z] = p, W = { hips: 1 };
    addW(W, 'spine', ss(0.93, 1.06, y)); addW(W, 'chest', ss(1.12, 1.29, y));
    addW(W, 'neck', ss(1.45, 1.51, y) * 0.55 * (1 - ss(0.05, 0.11, Math.abs(x))));
    for (const s of [1, -1]) {
      const dx = x - s * 0.2, dy = y - 1.43, d = Math.sqrt(dx * dx + dy * dy + z * z);
      addW(W, s > 0 ? 'uArmL' : 'uArmR', 0.5 * (1 - ss(0.04, 0.13, d)) * ss(0.07, 0.15, x * s));
      addW(W, s > 0 ? 'thighL' : 'thighR', 0.55 * (1 - ss(0.84, 0.95, y)) * ss(0.03, 0.11, x * s));
    }
    return W;
  };
  const tornShirt = (s, w) => {
    let k = 0; for (const T of SHIRT_TEARS) { const ds = Math.min(Math.abs(s - T.s), 1 - Math.abs(s - T.s)) / T.rs, dw = (w - T.w) / T.rw; k = Math.max(k, 1 - ss(0.6, 1.0, Math.sqrt(ds * ds + dw * dw))); } return k;
  };
  const TY_lo = [0.835, 0.86, 0.90, 0.95, 1.0], TY_hi = [1.0, 1.045, 1.09, 1.135, 1.18, 1.225, 1.27, 1.315, 1.355, 1.39, 1.415, 1.437, 1.458, 1.476, 1.488, 1.497];
  const neckR = (brute ? 0.066 : 0.054) * lerp(0.94, 1.04, g);
  const collarR = (y, st, ct) => { const nr = lerp(neckR * 1.1, neckR, (y - 1.36) / 0.24); return seR(st, ct, nr + 0.004, nr + 0.016, nr + 0.002, 2.2); };
  const ringY = y => ({ c: [0, y, 0], X: [1, 0, 0], Z: [0, 0, 1], axis: [0, 1, 0], y });
  const mT = 28;
  const thT = thetasU(mT, th0), thFront = thetasU(mT, -Math.PI);
  loft(mb, {
    rings: TY_lo.map(ringY), thetas: thT, grp: 1, region: 'pants',
    radius: (gr, i, t) => torsoShape(gr.y, Math.sin(t), Math.cos(t), true) - 0.004 + 0.002 * fbm(Math.cos(t) * 3, gr.y * 8, Math.sin(t) * 3, nseed + 21),
    st: (gr, i, t, j) => [mirror ? 1 - j / mT : j / mT, (1.03 - gr.y) / 0.95 * 0.9],
    color: () => PA, weights: torsoW, capStart: [0, 0.83, -0.005]
  });
  const upperSkin = shirtless;
  loft(mb, {
    rings: TY_hi.map(ringY), thetas: upperSkin ? thFront : thT, grp: 1, region: upperSkin ? 'torso' : 'shirt', flag: upperSkin ? 1 : 2,
    radius: (gr, i, t, j) => {
      let r = torsoShape(gr.y, Math.sin(t), Math.cos(t), !upperSkin) + torsoSculpt(gr.y, angd(t, 0), !upperSkin);
      if (!upperSkin) { const s = mirror ? 1 - j / mT : j / mT, w = (1.5 - gr.y) / 0.5 * 0.86; r -= 0.007 * tornShirt(s, w); }
      if (gr.y < 1.02 && !upperSkin) r += 0.003;
      return r;
    },
    st: (gr, i, t, j) => upperSkin ? [j / mT, (TORSO.yTop - gr.y) / (TORSO.yTop - TORSO.yBot)] : [mirror ? 1 - j / mT : j / mT, (1.5 - gr.y) / 0.5 * 0.86],
    color: () => upperSkin ? skinC : SH, weights: torsoW
  });
  if (!upperSkin) { // yaka: boynu saran yuvarlak kenar (iç yüzüyle)
    const cr = [1.497, 1.503, 1.509].map((y, k) => ({ c: [0, y, -0.012], X: [1, 0, 0], Z: [0, 0, 1], axis: [0, 1, 0], y, k }));
    mb.fix.add(5);
    loft(mb, {
      rings: cr, thetas: thT, grp: 5, region: 'shirt', flag: 2,
      radius: (gr, i, t, j) => { const base = torsoShape(1.497, Math.sin(t), Math.cos(t), true); const c = collarR(gr.y, Math.sin(t), Math.cos(t)); return gr.k === 0 ? Math.hypot(Math.sin(t) * base, Math.cos(t) * base + 0.012) : c + [0, 0.004, 0.001][gr.k]; },
      st: (gr, i, t, j) => [mirror ? 1 - j / mT : j / mT, 0.004 + 0.01 * gr.k],
      color: () => SH, weights: torsoW
    });
  }
  if (!upperSkin) { // gömlek eteği (yırtık, düzensiz)
    const hemLen = []; for (let j = 0; j <= mT; j++) hemLen.push(j === mT ? hemLen[0] : (0.35 + 0.65 * Math.pow(rnd(), 0.7)) * (1.0 - hemY) + 0.012);
    for (let j = 0; j < mT; j += 1) if (ch(0.18)) hemLen[j] *= 0.25;
    hemLen[mT] = hemLen[0];
    const yH = 1.005, rings = [0, 1].map(k => ({ c: [0, 0, 0], X: [1, 0, 0], Z: [0, 0, 1], axis: [0, 1, 0], k }));
    const t0 = mb.I.length;
    loft(mb, {
      rings, thetas: thT, grp: 3, region: 'shirt',
      radius: (gr, i, t, j) => torsoShape(yH, Math.sin(t), Math.cos(t), true) + 0.005 + 0.002 * gr.k + 0.002 * Math.sin(j * 2.3 + seed),
      post: (p, gr, i, t, j) => { p[1] = yH - hemLen[j] * gr.k; },
      st: (gr, i, t, j) => [mirror ? 1 - j / mT : j / mT, 0.86 + 0.13 * gr.k * hemLen[j] / 0.12],
      color: () => SH, weights: torsoW
    });
    backfaces(mb, { t0, t1: mb.I.length }, 4);
  }

  // ================= KOLLAR =================
  const AP = prof([
    [-0.016, 0.016], [-0.011, 0.029], [-0.005, 0.037], [0.0, 0.041], [0.03, 0.045], [0.07, 0.044], [0.11, 0.043],
    [0.16, 0.042], [0.21, 0.039], [0.25, 0.036], [0.28, 0.035], [0.29, 0.035], [0.31, 0.037], [0.34, 0.039], [0.39, 0.036],
    [0.44, 0.031], [0.49, 0.026], [0.53, 0.023], [0.552, 0.022], [0.57, 0.021]
  ]);
  const armDY = [-0.014, -0.008, 0.0, 0.03, 0.08, 0.14, 0.2, 0.245, 0.275, 0.3, 0.33, 0.38, 0.44, 0.5, 0.54, 0.562];
  const armR = (dy, t, s) => {
    let r = AP(dy)[0];
    const musc = lerp(0.8, 1.0, g) * (brute ? 1.18 : 1);
    r *= lerp(1, musc, ss(0.02, 0.1, dy) * (1 - ss(0.5, 0.56, dy))) * Wb;
    if (brute) r = Math.min(r, 0.064);
    const fore = ss(0.28, 0.33, dy), st = Math.sin(t), ct = Math.cos(t);
    const ex = lerp(0.96, 0.84, fore), ez = lerp(1.0, 1.12, fore);
    r = r / Math.sqrt((st * st) / (ex * ex) + (ct * ct) / (ez * ez));
    r += 0.005 * gauss(dy - 0.04, 0.04) * Math.max(0, Math.cos(t - 0.9)); // deltoid
    r += (0.005 + 0.004 * emac) * gauss(dy - 0.285, 0.02) * gauss(angd(t, Math.PI), 0.5); // dirsek
    r -= 0.004 * (1 - g) * gauss(dy - 0.15, 0.06) * gauss(angd(t, 0), 0.6);
    r += 0.003 * gauss(dy - 0.545, 0.012) * gauss(angd(t, Math.PI * 0.6), 0.5); // bilek kemiği
    r += 0.0018 * fbm(st * 3, dy * 12, ct * 3 + s * 5, nseed + 40);
    return r;
  };
  const armW = (s, dy) => {
    const W = { chest: 1 }; addW(W, 'uArm' + s, 1 - 0.6 * (1 - ss(-0.03, 0.05, dy)));
    addW(W, 'fArm' + s, ss(0.255, 0.325, dy)); addW(W, 'hand' + s, ss(0.535, 0.575, dy)); return W;
  };
  const armRing = (s, dy) => { const sx = s === 'L' ? 1 : -1; const top = 1 - ss(-0.005, 0.1, dy); return { c: [sx * (0.198 - 0.01 * gauss(dy + 0.01, 0.03) - 0.02 * top), 1.43 - dy - 0.01 * top, -0.004 + 0.008 * gauss(dy - 0.3, 0.12)], X: [sx, 0, 0], Z: [0, 0, 1], axis: [0, -1, 0], dy, sx }; };
  const mA = 12;
  for (const s of ['L', 'R']) {
    const se = sleeveEnd[s], sx = s === 'L' ? 1 : -1, thA = thetasU(mA, R(0, TAU));
    const startDY = se == null ? -0.014 : Math.max(-0.014, se - 0.05);
    const dys = armDY.filter(d => d >= startDY); if (dys[0] > startDY + 1e-6) dys.unshift(startDY);
    const isDome = startDY <= -0.0139;
    loft(mb, {
      rings: dys.map(d => armRing(s, d)), thetas: thA, grp: 10 + sx, region: 'limb', flag: 1,
      radius: (gr, i, t) => armR(gr.dy, t, sx),
      st: (gr, i, t, j) => [j / mA, (gr.dy + 0.03) / 0.6],
      color: () => skinC, weights: (p, gr) => armW(s, gr.dy),
      capStart: isDome ? [sx * 0.172, 1.43 + 0.008, -0.004] : null
    });
    if (se != null) { // kol yeni (gömlek)
      const sd = armDY.filter(d => d < se - 0.01); sd.push(se);
      const sR = (dy, t) => Math.max(armR(dy, t, sx), armR(Math.min(dy, 0.06), t, sx) * lerp(1, 0.8, ss(0.06, 0.3, dy))) + 0.006;
      loft(mb, {
        rings: sd.map(d => armRing(s, d)), thetas: thA, grp: 20 + sx, region: 'shirt', flag: 2,
        radius: (gr, i, t) => sR(gr.dy, t) + 0.003 * fbm(Math.sin(t) * 2, gr.dy * 14, Math.cos(t) * 2, nseed + sx * 7),
        st: (gr, i, t, j) => [j / mA * 0.33, (gr.dy + 0.05) / 0.6 * 0.9],
        color: () => SH, weights: (p, gr) => armW(s, gr.dy), capStart: [sx * 0.17, 1.43 + 0.013, -0.004]
      });
      const L = []; for (let j = 0; j <= mA; j++) L.push(j === mA ? L[0] : R(0.008, 0.04) * (ch(0.2) ? 0.3 : 1));
      const t1 = mb.I.length;
      loft(mb, {
        rings: [0, 1].map(k => Object.assign(armRing(s, se), { k })), thetas: thA, grp: 30 + sx, region: 'shirt',
        radius: (gr, i, t, j) => sR(se, t) + 0.002 + 0.004 * gr.k,
        post: (p, gr, i, t, j) => { p[1] -= L[j] * gr.k; },
        st: (gr, i, t, j) => [j / mA * 0.33, clamp((se + 0.05) / 0.6 * 0.9 + 0.05 * gr.k, 0, 1)],
        color: () => SH, weights: p => armW(s, 1.43 - p[1])
      });
      backfaces(mb, { t0: t1, t1: mb.I.length }, 40 + sx);
    }
    buildHand(mb, s, rnd, skinC, brute, g);
  }

  // ================= BACAKLAR =================
  const LP = prof([[0.97, 0.078], [0.92, 0.082], [0.86, 0.081], [0.78, 0.077], [0.68, 0.071], [0.58, 0.066], [0.52, 0.062], [0.47, 0.060], [0.42, 0.059], [0.34, 0.058], [0.24, 0.056], [0.14, 0.055], [0.08, 0.056], [0.04, 0.057]]);
  const SKP = prof([[0.55, 0.050], [0.47, 0.046], [0.40, 0.047], [0.33, 0.049], [0.26, 0.043], [0.18, 0.034], [0.12, 0.029], [0.08, 0.028], [0.05, 0.029]]);
  const legYs = [0.97, 0.91, 0.83, 0.73, 0.63, 0.55, 0.505, 0.47, 0.435, 0.39, 0.32, 0.24, 0.16, 0.11, 0.075, 0.05];
  const legW = (s, y) => { const W = { hips: 1 }; addW(W, 'thigh' + s, ss(0.985, 0.87, y)); addW(W, 'shin' + s, ss(0.52, 0.42, y)); addW(W, 'foot' + s, ss(0.105, 0.045, y)); return W; };
  const mL = 12;
  for (const s of ['L', 'R']) {
    const sx = s === 'L' ? 1 : -1, cy = cuffY[s], thL = thetasU(mL, R(0, TAU)), lc = (y) => ({ c: [sx * (0.096 + 0.01 * ss(0.95, 0.5, y) - 0.004 * ss(0.5, 0.1, y)), y, 0.005 * gauss(y - 0.47, 0.1)], X: [sx, 0, 0], Z: [0, 0, 1], axis: [0, -1, 0], y });
    const pantR = (y, t) => {
      let r = LP(y)[0] * lerp(0.9, 1.0, g) * Wb; if (brute) r = Math.min(r, 0.096);
      r *= 1 / Math.sqrt(Math.sin(t) ** 2 / 0.95 + Math.cos(t) ** 2 / 1.0);
      r += 0.004 * Math.sin(y * 90 + Math.sin(t * 2 + seed) * 1.5) * (gauss(y - 0.47, 0.05) + gauss(y - 0.12, 0.06));
      r += 0.004 * fbm(Math.sin(t) * 2.5, y * 7, Math.cos(t) * 2.5, nseed + 50 + sx);
      r += 0.006 * gauss(y - 0.47, 0.025) * gauss(angd(t, 0), 0.7);
      return r;
    };
    const pYs = legYs.filter(y => y > cy + 0.012); pYs.push(cy);
    loft(mb, {
      rings: pYs.map(lc), thetas: thL, grp: 50 + sx, region: 'pants', flag: 2,
      radius: (gr, i, t) => pantR(gr.y, t), st: (gr, i, t, j) => [j / mL, (1.0 - gr.y) / 0.98], color: () => PA, weights: (p, gr) => legW(s, gr.y)
    });
    const L = []; for (let j = 0; j <= mL; j++) L.push(j === mL ? L[0] : R(0.006, cy > 0.2 ? 0.05 : 0.028) * (ch(0.22) ? 0.3 : 1));
    const t1 = mb.I.length;
    loft(mb, {
      rings: [0, 1].map(k => Object.assign(lc(cy), { k })), thetas: thL, grp: 60 + sx, region: 'pants',
      radius: (gr, i, t, j) => pantR(cy, t) + 0.003 * gr.k, post: (p, gr, i, t, j) => { p[1] -= L[j] * gr.k; },
      st: (gr, i, t, j) => [j / mL, clamp((1.0 - cy) / 0.98 + 0.04 * gr.k, 0, 1)], color: () => PA, weights: p => legW(s, p[1])
    });
    backfaces(mb, { t0: t1, t1: mb.I.length }, 70 + sx);
    const bare = foot[s] === 'bare';
    if (cy > 0.2 || bare) {
      const sYs = [cy + 0.04, ...legYs.filter(y => y < cy + 0.03 && y > 0.05)]; if (bare) sYs.push(0.05);
      loft(mb, {
        rings: sYs.map(lc), thetas: thL, grp: 80 + sx, region: 'limb', flag: 1,
        radius: (gr, i, t) => {
          const y = gr.y; let r = SKP(y)[0] * lerp(0.85, 1.0, g) * Wb;
          r += 0.009 * gauss(y - 0.36, 0.07) * gauss(angd(t, Math.PI), 0.9) * g; // baldır
          r += 0.004 * gauss(y - 0.47, 0.03) * gauss(angd(t, 0), 0.6); // diz kapağı
          r += 0.005 * gauss(y - 0.075, 0.015) * gauss(Math.abs(angd(t, 0)) - Math.PI / 2, 0.4); // aşık kemikleri
          r *= 1 / Math.sqrt(Math.sin(t) ** 2 / 0.9 + Math.cos(t) ** 2 / 1.05);
          return r + 0.0015 * fbm(Math.sin(t) * 3, y * 12, Math.cos(t) * 3, nseed + 60);
        },
        st: (gr, i, t, j) => [j / mL, clamp((0.58 - gr.y) / 0.6, 0, 1)], color: () => skinC, weights: (p, gr) => legW(s, gr.y)
      });
    }
    buildFoot(mb, s, foot[s], rnd, skinC, shoeC, brute);
  }

  // ================= BAŞ =================
  buildHead(mb, { rnd, R, ch, seed, skinC, hair, brute, g, emac, headVar, nseed });

  // ================= et kopması: ten tepe noktalarını içeri it, rengi koyulaştır =================
  for (const w of wounds) {
    for (let i = 0; i < mb.n; i++) {
      if (mb.F[i] !== 1) continue;
      const dx = mb.P[i * 3] - w.p[0], dy = mb.P[i * 3 + 1] - w.p[1], dz = mb.P[i * 3 + 2] - w.p[2];
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz) / w.r; if (d > 1.6) continue;
      const n = fbm(mb.P[i * 3] * 60, mb.P[i * 3 + 1] * 60, mb.P[i * 3 + 2] * 60, seed);
      const k = 1 - ss(0.55 + n * 0.25, 1.05 + n * 0.3, d);
      for (let q = 0; q < 3; q++) mb.P[i * 3 + q] -= mb.D[i * 3 + q] * w.d * k;
      const rim = gauss(d - 1.0, 0.25) * 0.5;
      mb.C[i * 3] = lerp(mb.C[i * 3], 0.36, k * 0.9) * (1 - rim * 0.3); mb.C[i * 3 + 1] = lerp(mb.C[i * 3 + 1], 0.045, k * 0.95) * (1 - rim * 0.5); mb.C[i * 3 + 2] = lerp(mb.C[i * 3 + 2], 0.035, k * 0.95) * (1 - rim * 0.5);
    }
  }
  return finish(mb);
}

// ================= EL =================
function buildHand(mb, s, rnd, skinC, brute, g) {
  const sx = s === 'L' ? 1 : -1, W0 = BIND['hand' + s], sc = brute ? 1.15 : 1;
  const hb = 'hand' + s, fb = 'fArm' + s;
  const wH = y => { const W = { [fb]: 1 }; addW(W, hb, ss(0.905, 0.87, y)); return W; };
  const dirty = (c, k) => [c[0] * (1 - k * 0.55), c[1] * (1 - k * 0.6), c[2] * (1 - k * 0.62)];
  const PY = [0.892, 0.872, 0.845, 0.815, 0.797];
  const PW = prof([[0.892, 0.024, 0.019], [0.872, 0.033, 0.0168], [0.845, 0.040, 0.0155], [0.815, 0.041, 0.0145], [0.797, 0.038, 0.012]]);
  const thP = thetasU(10, Math.PI * 0.5);
  loft(mb, {
    rings: PY.map(y => ({ c: [W0.x + sx * 0.002, y, 0.003], X: [sx, 0, 0], Z: [0, 0, 1], axis: [0, -1, 0], y })), thetas: thP, grp: 90 + sx, region: 'hand', flag: 1,
    radius: (gr, i, t) => { const [wz, wx] = PW(gr.y); const st = Math.sin(t), ct = Math.cos(t); let r = seR(st, ct, wx * sc * (st < 0 ? 1.15 : 1), wz * sc, wz * sc, 2.4); r += 0.004 * gauss(gr.y - 0.85, 0.03) * gauss(angd(t, -Math.PI * 0.25), 0.5); r -= (1 - g) * 0.002 * gauss(angd(t, Math.PI / 2), 0.6); return r; },
    st: (gr, i, t, j) => [j / 10 * 0.5, (0.895 - gr.y) / 0.11 * 0.45], color: () => skinC, weights: (p, gr) => wH(gr.y),
    capEnd: [W0.x + sx * 0.001, 0.788, 0.003]
  });
  const F = [
    { z: 0.027, L: [0.042, 0.025, 0.02], r: 0.0088 }, { z: 0.009, L: [0.047, 0.028, 0.022], r: 0.0092 },
    { z: -0.009, L: [0.044, 0.027, 0.021], r: 0.0086 }, { z: -0.025, L: [0.034, 0.021, 0.018], r: 0.0075 }
  ];
  const curl = 0.25 + rnd() * 0.35;
  for (let f = 0; f < 4; f++) {
    const fd = F[f], ang = [curl + rnd() * 0.25, 0.45 + curl * 0.6 + rnd() * 0.3, 0.35 + rnd() * 0.3];
    if (rnd() < 0.12) ang[1] *= -0.3; // kırık parmak
    const pts = [[W0.x + sx * 0.001, 0.81, fd.z * 0.92]]; let dirA = 0;
    const spread = (f - 1.5) * 0.06;
    for (let k = 0; k < 3; k++) {
      dirA += ang[k]; const last = pts[pts.length - 1], Lk = fd.L[k] * sc + (k === 0 ? 0.012 : 0);
      pts.push([last[0] - sx * Math.sin(dirA) * Lk, last[1] - Math.cos(dirA) * Lk, last[2] + Math.sin(spread) * Lk]);
    }
    fingerLoft(mb, pts, fd.r * sc, sx, hb, skinC, dirty, 92 + f * 2 + sx);
  }
  const tb = [W0.x - sx * 0.004, 0.868, 0.03], tp = [tb];
  let dir = [-sx * 0.25, -0.55, 0.8]; const nl = Math.hypot(...dir); dir = dir.map(v => v / nl);
  const tl = [0.03, 0.03, 0.024];
  for (let k = 0; k < 3; k++) {
    const last = tp[tp.length - 1]; const c = 0.35 + rnd() * 0.2;
    dir = [dir[0] * Math.cos(c) - sx * Math.sin(c) * 0.6, dir[1] * Math.cos(c) - Math.sin(c) * 0.5, dir[2] * Math.cos(c)]; const l2 = Math.hypot(...dir); dir = dir.map(v => v / l2);
    tp.push([last[0] + dir[0] * tl[k] * sc, last[1] + dir[1] * tl[k] * sc, last[2] + dir[2] * tl[k] * sc]);
  }
  fingerLoft(mb, tp, 0.0115 * sc, sx, hb, skinC, dirty, 101 + sx, [1.25, 1.0, 0.92, 0.8]);
}
function fingerLoft(mb, pts, r0, sx, bone, skinC, dirty, grp, rs = [1.0, 1.0, 0.92, 0.82]) {
  const rings = [];
  for (let k = 0; k < pts.length - 1; k++) {
    const a = pts[k], b = pts[k + 1];
    for (const t of (k === pts.length - 2 ? [0, 0.85] : k === 0 ? [0, 0.55] : [0])) {
      const c = [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
      let ax = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; const l = Math.hypot(...ax); ax = ax.map(v => v / l);
      let Z = [0, 0, 1]; const d = ax[2]; Z = [-ax[0] * d, -ax[1] * d, 1 - ax[2] * d]; const zl = Math.hypot(...Z); Z = Z.map(v => v / zl);
      const X = [ax[1] * Z[2] - ax[2] * Z[1], ax[2] * Z[0] - ax[0] * Z[2], ax[0] * Z[1] - ax[1] * Z[0]];
      const knuck = t === 0 && k > 0 ? 1.12 : 1.0;
      rings.push({ c, X, Z, axis: ax, rr: lerp(rs[k], rs[k + 1], t) * knuck, tip: (k + t) / (pts.length - 1) });
    }
  }
  const last = pts[pts.length - 1], la = rings[rings.length - 1].axis;
  loft(mb, {
    rings, thetas: thetasU(5, 0.3), grp, region: 'hand', flag: 1,
    radius: (gr, i, t) => r0 * gr.rr * (1 + 0.1 * Math.cos(t * 2)),
    st: (gr, i, t, j) => [0.55 + j / 5 * 0.4, gr.tip * 0.9],
    color: (p, gr) => dirty(skinC, ss(0.7, 1.0, gr.tip)), weights: () => ({ [bone]: 1 }),
    capEnd: [last[0] + la[0] * r0 * 0.4, last[1] + la[1] * r0 * 0.4, last[2] + la[2] * r0 * 0.4]
  });
}

// ================= AYAK =================
function buildFoot(mb, s, kind, rnd, skinC, shoeC, brute) {
  const sx = s === 'L' ? 1 : -1, x0 = sx * 0.1 + sx * 0.004, fb = 'foot' + s, sb = 'shin' + s, sc = brute ? 1.08 : 1;
  const bare = kind === 'bare', boot = kind === 'boot';
  const FP = bare
    ? prof([[-0.065, 0.024, 0.045], [-0.05, 0.032, 0.07], [-0.02, 0.035, 0.085], [0.02, 0.037, 0.07], [0.06, 0.041, 0.052], [0.10, 0.045, 0.038], [0.13, 0.046, 0.03], [0.15, 0.044, 0.025]])
    : prof([[-0.075, 0.03, 0.05], [-0.06, 0.042, boot ? 0.12 : 0.085], [-0.02, 0.046, boot ? 0.13 : 0.09], [0.02, 0.048, boot ? 0.11 : 0.08], [0.06, 0.05, 0.065], [0.10, 0.052, 0.052], [0.14, 0.05, 0.045], [0.17, 0.046, 0.038], [0.19, 0.036, 0.03], [0.2, 0.022, 0.022]]);
  const Zs = bare ? [-0.07, -0.055, -0.03, 0.0, 0.035, 0.07, 0.105, 0.135, 0.152] : [-0.081, -0.07, -0.045, -0.01, 0.03, 0.07, 0.11, 0.145, 0.172, 0.19, 0.198];
  const thF = thetasU(12, Math.PI);
  const wF = p => { const W = { [fb]: 1 }; addW(W, sb, 0.45 * ss(0.075, 0.12, p[1]) * (1 - ss(-0.01, 0.04, p[2]))); return W; };
  const reg = bare ? 'foot' : 'shoe';
  const col = bare ? skinC : shoeC;
  loft(mb, {
    rings: Zs.map(z => ({ c: [x0, 0, z * sc], X: [sx, 0, 0], Z: [0, 1, 0], axis: [0, 0, 1], z })), thetas: thF, grp: 110 + sx, region: reg, flag: bare ? 1 : 0,
    radius: (gr, i, t) => { const [hw, ht] = FP(gr.z); const st = Math.sin(t), ct = Math.cos(t); const up = ct > 0; const h = up ? ht * sc : 0.0015; const a = hw * sc * (st * sx < 0 ? 0.92 : 1.0); return seR(st, ct, a, Math.max(h, 0.002), 0.002, up ? 2.3 : 6); },
    post: (p, gr, i, t, j) => { const ct = Math.cos(t); if (ct <= 0) p[1] = 0.003 + (bare ? 0.004 : 0) * (1 - Math.abs(ct)); else p[1] = Math.max(p[1], 0.003); if (!bare && ct < 0.25 && ct > -0.5) p[1] = Math.min(p[1] + 0.012, 0.024 + (gr.z < -0.03 ? 0.008 : 0)); },
    st: (gr, i, t, j) => [j / 12, clamp((gr.z + 0.085) / 0.29, 0, 1)], color: () => col, weights: wF,
    capStart: [x0, 0.03, -0.084 * sc], capEnd: [x0, bare ? 0.012 : 0.018, (bare ? 0.155 : 0.2) * sc]
  });
  if (bare) {
    const tz = [[0.026, 0.0095, 0.03], [0.011, 0.0075, 0.025], [-0.003, 0.007, 0.022], [-0.016, 0.0065, 0.02], [-0.028, 0.006, 0.017]];
    for (let k = 0; k < 5; k++) {
      const [ox, r, l] = tz[k], pts = [[x0 + sx * ox, 0.014, 0.135], [x0 + sx * ox * 1.05, 0.012, 0.135 + l * 0.6], [x0 + sx * ox * 1.08, 0.008, 0.135 + l]];
      const rings = pts.slice(0, 2).map((c, i) => ({ c, X: [sx, 0, 0], Z: [0, 1, 0], axis: [0, 0, 1], i }));
      loft(mb, { rings, thetas: thetasU(5), grp: 120 + k + sx, region: 'foot', flag: 1, radius: (gr) => r * (gr.i ? 0.9 : 1), st: (gr, i, t, j) => [0.8 + j / 25, 0.9], color: (p, gr) => gr.i ? [skinC[0] * 0.55, skinC[1] * 0.5, skinC[2] * 0.48] : skinC, weights: () => ({ [fb]: 1 }), capEnd: pts[2] });
    }
  }
}

// ================= BAŞ (SDF ile yontulur) =================
function buildHead(mb, P) {
  const { rnd, R, ch, skinC, hair, brute, g, emac, headVar, nseed } = P;
  const H = HEAD, cz = H.cz, E = H.eye;
  const bw = brute ? 1.1 : 1;
  const jawOpen = R(0.002, 0.009), noseRot = !brute && ch(0.35), earTorn = ch(0.4) ? (ch(0.5) ? 1 : -1) : 0;
  const hollow = 0.5 + emac * 0.8, browK = brute ? 1.3 : 1;
  const cheekTear = headVar === 1 && !brute;
  const lidOpen = R(0.0028, 0.0048), eyeZ = 0.066;
  const neckR = (brute ? 0.066 : 0.054) * lerp(0.94, 1.04, g);
  const F = (x, y, z) => {
    const ax = Math.abs(x);
    let d = sdEll(x, y, z, 0, 1.675, -0.014, 0.0735 * bw, 0.099, 0.099); // kafatası
    d = smin(d, sdEll(x, y, z, 0, 1.626, 0.034, 0.052 * bw, 0.05, 0.056), 0.03); // yüz
    d = smin(d, sdEll(x, y, z, 0, 1.574 - jawOpen * 0.5, 0.018, 0.057 * bw, 0.03, 0.064), 0.028); // alt çene
    d = smin(d, sdCone(ax, y, z, 0.056 * bw, 1.594, -0.022, 0.016, 1.548 - jawOpen, 0.07, 0.012, 0.013), 0.02); // çene hattı
    d = smin(d, sdEll(x, y, z, 0, 1.551 - jawOpen, 0.07, 0.022 * bw, 0.016, 0.017), 0.016); // çene ucu
    d = smin(d, sdEll(ax, y, z, 0.053 * bw, 1.648, 0.056, 0.021, 0.012, 0.022), 0.016); // elmacık
    d = smin(d, sdCone(ax, y, z, 0.005, 1.689, 0.081, 0.047, 1.691, 0.066, 0.012 * browK, 0.0095 * browK), 0.02); // kaş kemeri
    d = smin(d, sdCone(x, y, z, 0, 1.36, -0.012, 0, 1.6, -0.03, neckR * 1.1, neckR), 0.035); // boyun
    d = smin(d, sdCone(ax, y, z, 0.047, 1.63, -0.036, 0.014, 1.44, 0.042, 0.0135, 0.0125), 0.022); // boyun kası
    d = smin(d, sdEll(x, y, z, 0, 1.506, 0.042, 0.012, 0.016, 0.011), 0.012); // gırtlak
    if (!noseRot) {
      d = smin(d, sdCone(x, y, z, 0, 1.674, 0.083, 0, 1.628, 0.106, 0.0065, 0.0095), 0.01);
      d = smin(d, sdEll(x, y, z, 0, 1.623, 0.103, 0.011, 0.0095, 0.011), 0.008);
      d = smin(d, sdEll(ax, y, z, 0.012, 1.621, 0.094, 0.0085, 0.0075, 0.009), 0.008);
      d = smax(d, -sdEll(ax, y, z, 0.007, 1.615, 0.1, 0.0035, 0.002, 0.004), 0.002);
    } else d = smax(d, -sdEll(x, y, z, 0, 1.632, 0.1, 0.013, 0.02, 0.022), 0.006);
    d = smax(d, -sdEll(ax, y, z, E.x, E.y, 0.086, 0.0205, 0.0145, 0.019), 0.012); // göz çukuru
    d = smin(d, sdEll(ax, y, z, E.x, E.y + 0.0004, eyeZ, 0.0158, 0.0145, 0.0152), 0.004); // göz kapakları
    d = smax(d, -sdEll(ax, y, z, E.x, E.y + 0.0006, eyeZ + 0.017, 0.0128, lidOpen, 0.0125), 0.0015); // göz yarığı
    d = smax(d, -sdEll(x, y, z, 0, H.mouthY - jawOpen * 0.3, 0.096, H.mouthW, 0.0075 + jawOpen * 0.6, 0.02), 0.006); // ağız
    d = smax(d, -sdEll(ax, y, z, 0.075, 1.683, 0.036, 0.008 * hollow, 0.02, 0.022), 0.012); // şakak
    d = smax(d, -sdEll(ax, y, z, 0.056, 1.603, 0.048, 0.011 * hollow, 0.02, 0.024), 0.014); // yanak çöküğü
    d = smax(d, -sdCone(ax, y, z, 0.03, 1.612, 0.086, 0.04, 1.585, 0.072, 0.0025, 0.002), 0.003); // ağız-burun kıvrımı
    if (cheekTear && x > 0) d = smax(d, -sdEll(x, y, z, 0.031, 1.592, 0.085, 0.012, 0.009, 0.016), 0.004);
    return d;
  };
  const Ys = [1.40, 1.44, 1.475, 1.505, 1.525, 1.537, 1.546, 1.555, 1.565, 1.575, 1.584, 1.592, 1.6, 1.609, 1.618, 1.626, 1.634, 1.642, 1.649, 1.6555, 1.6605, 1.6645, 1.668, 1.6725, 1.678, 1.686, 1.696, 1.708, 1.721, 1.735, 1.748, 1.759, 1.767, 1.772];
  const m = 36, thH = [];
  for (let j = 0; j <= m; j++) { const s = -Math.PI + TAU * j / m; thH.push(s - 0.62 * Math.sin(s)); } // önde sık
  // eksenden dışa en dış yüzey: önceki tahminden başlayan küre izleme
  const march = (y, st, ct, off, r0) => {
    let r = r0;
    for (let k = 0; k < 8 && F(st * r, y, cz + ct * r) - off < 0; k++) r += 0.03;
    for (let k = 0; k < 48; k++) { const d = F(st * r, y, cz + ct * r) - off; if (d < 0.0003) break; r -= Math.max(d * 0.9, 0.0006); if (r < 0.004) { r = 0.004; break; } }
    let lo = Math.max(0.002, r - 0.0015), hi = r + 0.0015;
    for (let k = 0; k < 5; k++) { const mid = (lo + hi) / 2; if (F(st * mid, y, cz + ct * mid) - off < 0) lo = mid; else hi = mid; }
    return (lo + hi) / 2;
  };
  const headW = p => {
    const [, y, z] = p, W = { chest: 1 };
    addW(W, 'neck', ss(1.42, 1.5, y)); let wh = ss(1.505, 1.585, y);
    if (z > 0.015) wh = Math.max(wh, ss(1.515, 1.545, y) * ss(0.015, 0.05, z));
    addW(W, 'head', wh); return W;
  };
  const region = headVar ? 'headB' : 'headA';
  let ytop = 1.8; for (let k = 0; k < 40; k++) { const d = F(0, ytop, cz); if (Math.abs(d) < 0.0002) break; ytop -= d; }
  const prevR = new Float32Array(m + 1).fill(0.1);
  loft(mb, {
    rings: Ys.map(y => ({ c: [0, y, cz], X: [1, 0, 0], Z: [0, 0, 1], axis: [0, 1, 0], y })), thetas: thH, grp: 200, region, flag: 1,
    radius: (gr, i, t, j) => { const r = march(gr.y, Math.sin(t), Math.cos(t), 0, prevR[j] + 0.045); prevR[j] = r; return r + 0.0008 * fbm(Math.sin(t) * 5, gr.y * 30, Math.cos(t) * 5, nseed + 80); },
    st: (gr, i, t) => [(t + Math.PI) / TAU, (H.yTop - gr.y) / (H.yTop - H.yBot)],
    color: () => skinC, weights: headW, capEnd: [0, ytop, cz]
  });
  // gözler: bulanık, ıslak (kapak yarığından görünür)
  for (const s of [1, -1]) {
    const c = [s * E.x, E.y + 0.0003, eyeZ], r = 0.0124, look = [R(-0.2, 0.2) + s * 0.05, R(-0.05, 0.3)];
    mb.fix.add(212 + s); sphere(mb, c, [r, r, r], 8, 6, 'eye', 212 + s, () => [1, 1, 1], () => ({ head: 1 }), look);
  }
  // dişler
  let tn = 0;
  for (const row of [1, -1]) for (let k = 0; k < 8; k++) {
    if (rnd() < (row > 0 ? 0.12 : 0.2)) continue;
    const a = (k - 3.5) * 0.2, rr = 0.036, cx = Math.sin(a) * rr, czz = 0.05 + Math.cos(a) * rr - 0.004;
    const y = row > 0 ? H.mouthY + 0.0055 - jawOpen * 0.3 : H.mouthY - 0.0065 - jawOpen * 0.9, h = (0.0075 + rnd() * 0.0045) * (rnd() < 0.15 ? 0.5 : 1), w = Math.abs(k - 3.5) < 1 ? 0.0058 : 0.0052;
    const gid = 1000 + tn++; mb.fix.add(gid); tooth(mb, [cx + (rnd() - 0.5) * 0.001, y, czz], a + (rnd() - 0.5) * 0.25, w, h * row, gid);
  }
  for (const s of [1, -1]) ear(mb, s, earTorn === s, skinC, rnd);
  // saç: kafa derisine yapışık, kenarda deriyle birleşen seyrek kabuk
  if (hair) {
    const hl = R(0, 0.03), thick = R(0.0022, 0.0038);
    const HL = prof([[0, 1.716 + hl], [0.6, 1.71 + hl], [1.0, 1.69 + hl * 0.6], [1.35, 1.676], [1.75, 1.672], [2.2, 1.632], [3.2, 1.603]]);
    const yh = t => HL(Math.abs(t))[0];
    const HY = [1.60, 1.625, 1.65, 1.675, 1.70, 1.722, 1.742, 1.757, 1.767];
    const hcol = [[0.26, 0.21, 0.17], [0.15, 0.135, 0.12], [0.55, 0.53, 0.5], [0.36, 0.25, 0.16]][rnd() * 4 | 0];
    const mh = 24, thHair = thetasU(mh, R(0, TAU)), pr = new Float32Array(mh + 1).fill(0.1);
    loft(mb, {
      rings: HY.map(y => ({ c: [0, y, cz], X: [1, 0, 0], Z: [0, 0, 1], axis: [0, 1, 0], y })), thetas: thHair, grp: 230, region: 'hair', flag: 3,
      radius: (gr, i, t, j) => {
        const y0 = yh(angd(t, 0)), y = Math.max(gr.y, y0), k = ss(y0, y0 + 0.02, gr.y);
        const r = march(y, Math.sin(t), Math.cos(t), (thick + 0.001 * fbm(Math.sin(t) * 4, y * 40, Math.cos(t) * 4, nseed + 90)) * k - 0.0004, pr[j] + 0.04); pr[j] = r; return r;
      },
      post: (p, gr, i, t) => { p[1] = Math.max(gr.y, yh(angd(t, 0))); },
      st: (gr, i, t, j) => [j / mh, (1.775 - gr.y) / 0.18], color: () => hcol, weights: () => ({ head: 1 }), capEnd: [0, ytop + thick, cz]
    });
  }
}
function sphere(mb, c, r, nu, nv, region, grp, colf, wf, look = [0, 0]) {
  const base = mb.n;
  const cy = Math.cos(look[0]), sy = Math.sin(look[0]), cp = Math.cos(look[1]), sp = Math.sin(look[1]);
  for (let i = 0; i <= nv; i++) {
    const ph = Math.PI * i / nv;
    for (let j = 0; j <= nu; j++) {
      const t = TAU * j / nu;
      let dx = Math.sin(ph) * Math.cos(t), dy = Math.sin(ph) * Math.sin(t), dz = Math.cos(ph);
      const u = 0.5 + dx * 0.5, v = 0.5 - dy * 0.5;
      let y2 = dy * cp - dz * sp, z2 = dy * sp + dz * cp; dy = y2; dz = z2;
      const x2 = dx * cy + dz * sy; z2 = -dx * sy + dz * cy; dx = x2; dz = z2;
      const p = [c[0] + dx * r[0], c[1] + dy * r[1], c[2] + dz * r[2]];
      mb.v(p, regionUV(region, u, v), colf(p), wf(p), grp, [dx, dy, dz], 0);
    }
  }
  for (let i = 0; i < nv; i++) for (let j = 0; j < nu; j++) {
    const a = base + i * (nu + 1) + j, b = a + 1, c2 = a + nu + 1, d = c2 + 1;
    mb.t(a, c2, b); mb.t(b, c2, d);
  }
}
function tooth(mb, c, a, w, h, grp) {
  const ca = Math.cos(a), sa = Math.sin(a), d = 0.0055;
  const X = [ca, 0, -sa], Z = [sa, 0, ca];
  const pt = (u, v, k) => { const ww = w * (k ? 0.75 : 1) * 0.5, dd = d * (k ? 0.7 : 1) * 0.5; return [c[0] + X[0] * u * ww + Z[0] * v * dd, c[1] - h * k, c[2] + X[2] * u * ww + Z[2] * v * dd]; };
  const q = [];
  for (let k = 0; k < 2; k++) for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const p = pt(u, v, k); q.push(mb.v(p, regionUV('teeth', (u + 1) / 2, k ? 0.95 : 0.1), [1, 1, 1], { head: 1 }, grp, [X[0] * u + Z[0] * v, (k ? -Math.sign(h) : 0), X[2] * u + Z[2] * v], 0));
  }
  const f = (a, b, c, d) => { mb.t(q[a], q[b], q[c]); mb.t(q[a], q[c], q[d]); };
  f(0, 1, 5, 4); f(1, 2, 6, 5); f(2, 3, 7, 6); f(3, 0, 4, 7); f(4, 5, 6, 7);
}
function ear(mb, s, torn, skinC, rnd) {
  const c = [s * (HEAD.earX + 0.003), HEAD.earY, -0.01], nu = 10, nv = 6, base = mb.n; mb.fix.add(240 + s);
  const tilt = 0.25, flare = 0.3; // geriye yatık, dışa açık
  for (let i = 0; i <= nv; i++) {
    const ph = Math.PI * i / nv;
    for (let j = 0; j <= nu; j++) {
      const t = TAU * j / nu;
      const ve = Math.cos(ph), vv = Math.sin(ph) * Math.sin(t), vw = Math.sin(ph) * Math.cos(t);
      let rv = 0.029; const rw = 0.018, re = 0.0065;
      if (torn && vv > 0.1) rv *= 0.55;
      let e = ve * re; const v = vv * rv, w = vw * rw;
      if (ve > 0.2) e -= 0.0055 * (1 - (vv * vv + vw * vw)) * ve; // kepçe
      const yv = v * Math.cos(tilt) - w * Math.sin(tilt); let zw = v * Math.sin(tilt) + w * Math.cos(tilt);
      // arka kenar dışa açılır
      e += Math.max(0, -zw) * Math.sin(flare);
      const p = [c[0] + s * e, c[1] + yv, c[2] + zw];
      mb.v(p, regionUV('foot', 0.05 + (vw * 0.5 + 0.5) * 0.25, 0.05 + (0.5 - vv * 0.5) * 0.3), skinC.map(x => x * 0.92), { head: 1 }, 240 + s, [s * ve, vv, vw], 1);
    }
  }
  for (let i = 0; i < nv; i++) for (let j = 0; j < nu; j++) {
    const a = base + i * (nu + 1) + j, b = a + 1, c2 = a + nu + 1, d = c2 + 1;
    mb.t(a, c2, b); mb.t(b, c2, d);
  }
}

// ---------- normaller, dikiş birleştirme, BufferGeometry ----------
function finish(mb) {
  const n = mb.n, P = mb.P, I = mb.I, N = new Float32Array(n * 3);
  // ters sargılı üçgenleri düzelt (küre, diş vb. için): yüz normali tepe "dir" ile ters ise çevir — yalnızca grup > 200
  for (let k = 0; k < I.length; k += 3) {
    const a = I[k], b = I[k + 1], c = I[k + 2];
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
    const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (mb.fix.has(mb.G[a])) {
      const dd = (mb.D[a * 3] + mb.D[b * 3] + mb.D[c * 3]) * nx + (mb.D[a * 3 + 1] + mb.D[b * 3 + 1] + mb.D[c * 3 + 1]) * ny + (mb.D[a * 3 + 2] + mb.D[b * 3 + 2] + mb.D[c * 3 + 2]) * nz;
      if (dd < 0) { I[k + 1] = c; I[k + 2] = b; for (const q of [a, b, c]) { N[q * 3] -= nx; N[q * 3 + 1] -= ny; N[q * 3 + 2] -= nz; } continue; }
    }
    for (const q of [a, b, c]) { N[q * 3] += nx; N[q * 3 + 1] += ny; N[q * 3 + 2] += nz; }
  }
  // aynı konum + aynı grup: normalleri birleştir (dikişler)
  const map = new Map();
  for (let i = 0; i < n; i++) {
    const key = mb.G[i] + ':' + Math.round(P[i * 3] * 2e4) + ',' + Math.round(P[i * 3 + 1] * 2e4) + ',' + Math.round(P[i * 3 + 2] * 2e4);
    const e = map.get(key); if (e) e.push(i); else map.set(key, [i]);
  }
  for (const e of map.values()) if (e.length > 1) {
    let x = 0, y = 0, z = 0; for (const i of e) { x += N[i * 3]; y += N[i * 3 + 1]; z += N[i * 3 + 2]; }
    for (const i of e) { N[i * 3] = x; N[i * 3 + 1] = y; N[i * 3 + 2] = z; }
  }
  for (let i = 0; i < n; i++) { const l = Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) || 1; N[i * 3] /= l; N[i * 3 + 1] /= l; N[i * 3 + 2] /= l; }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(mb.UV), 2));
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(mb.C), 3));
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(mb.SI), 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(new Float32Array(mb.SW), 4));
  geo.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(I) : new Uint16Array(I), 1));
  geo.computeBoundingSphere();
  return geo;
}

// ---------- malzeme ----------
// R kanalı maskesi: tepe rengi yalnızca giysi/ten zeminine uygulanır; kan, kir ve yırtıktaki ten rengini korur.
export function makeZombieMaterial(atlas) {
  const m = new THREE.MeshStandardMaterial({
    map: atlas.map, normalMap: atlas.normalMap, normalScale: new THREE.Vector2(1, 1), roughnessMap: atlas.ormMap,
    vertexColors: true, roughness: 1.0, metalness: 0.0
  });
  m.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>',
      '#ifdef USE_COLOR\n  float zMask = texture2D( roughnessMap, vRoughnessMapUv ).r;\n  diffuseColor.rgb *= mix( vec3( 1.0 ), vColor, zMask );\n#endif');
  };
  m.customProgramCacheKey = () => 'zskin1';
  return m;
}
