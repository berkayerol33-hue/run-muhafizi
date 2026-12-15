// Son Mevzi — zombi deri/giysi atlası (tamamen kodla, canvas ile üretilir; dış görsel yok).
// Atlas 1024²: renk (map), normal (normalMap) ve "ORM" (R = giysi/ten renk maskesi, G = pürüzlülük, B = ıslaklık).
// R maskesi: 1 olan yerde tepe rengi (vertex color: gömlek/pantolon/ten rengi) uygulanır; kan, kir, yırtıktan görünen ten 0'dır.
import * as THREE from './three.module.js';

// ---------- bölge yerleşimi (piksel, 1024 tabanında) ----------
const PX = {
  headA: [0, 0, 512, 320], headB: [512, 0, 1024, 320],
  shirt: [0, 320, 512, 608], torso: [512, 320, 1024, 608],
  pants: [0, 608, 256, 1024], limb: [256, 608, 512, 1024],
  hair: [512, 608, 768, 800], shoe: [768, 608, 1024, 800],
  hand: [512, 800, 704, 1024], flesh: [704, 800, 832, 928],
  eye: [832, 800, 896, 864], teeth: [896, 800, 960, 864], dark: [960, 800, 1024, 864],
  foot: [832, 864, 1024, 1024], nail: [704, 928, 832, 1024]
};
const GUT = 3; // bölge kenar payı (mip taşmasını azaltır)
// Bölge içi yerel (s, w) -> atlas uv. s soldan sağa, w yukarıdan aşağıya (0..1).
export function regionUV(name, s, w) {
  const r = PX[name]; s = s < 0 ? 0 : s > 1 ? 1 : s; w = w < 0 ? 0 : w > 1 ? 1 : w;
  return [(r[0] + GUT + s * (r[2] - r[0] - 2 * GUT)) / 1024, 1 - (r[1] + GUT + w * (r[3] - r[1] - 2 * GUT)) / 1024];
}

// Baş: bağlama pozunda dünya koordinatı (m). u = (θ+π)/2π, θ = atan2(x, z - cz) (yüz önü θ=0 -> u=0.5); w = (yTop - y)/(yTop - yBot)
export const HEAD = {
  yBot: 1.40, yTop: 1.785, cz: -0.012,
  eye: { x: 0.033, y: 1.664, z: 0.082 }, browY: 1.689, noseY: 1.626, mouthY: 1.590, mouthW: 0.027, chinY: 1.548,
  earY: 1.648, earX: 0.074
};
// Gövde (çıplak gövde / brute) için boyalı yaralar: θ (0 = ön, + = sol/+X), y dünya
export const TORSO = { yTop: 1.50, yBot: 1.00, wounds: [{ th: 1.05, y: 1.13, rt: 0.28, ry: 0.035, d: 0.012 }, { th: -0.95, y: 1.24, rt: 0.32, ry: 0.06, d: 0.008, ribs: true }, { th: 2.6, y: 1.33, rt: 0.2, ry: 0.03, d: 0.006 }] };

// Belirlenimci rastgele
function mul(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
// Gömlekteki yırtıklar (bölge yerel s,w; elips yarıçapları). body.js bunları geometride çukurlaştırır.
export const SHIRT_TEARS = (() => { const r = mul(4242), out = []; for (let i = 0; i < 7; i++) out.push({ s: r(), w: 0.12 + r() * 0.62, rs: 0.025 + r() * 0.035, rw: 0.035 + r() * 0.06 }); return out; })();

export const ZL = { PX, HEAD, TORSO, SHIRT_TEARS, regionUV };

// =====================================================================
// Doku üretimi
// =====================================================================
const cv = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
// CPU tuvali (çok sayıda küçük çizim ve getImageData için hızlı)
const ctx2 = c => c.getContext('2d', { willReadFrequently: true });
// Döşenebilir (x ve y'de periyodik) çok oktavlı değer gürültüsü -> Float32Array [0..1]
function tnoise(w, h, cells, oct, fall, seed, aspect = 1) {
  const out = new Float32Array(w * h), r = mul(seed); let amp = 1, tot = 0;
  for (let o = 0; o < oct; o++) {
    const gx = Math.max(1, Math.round(cells * (1 << o))), gy = Math.max(1, Math.round(cells * (1 << o) * h / w * aspect)), G = new Float32Array(gx * gy);
    for (let i = 0; i < G.length; i++) G[i] = r();
    for (let y = 0; y < h; y++) {
      const fy = y / h * gy, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty), r0 = (y0 % gy) * gx, r1 = ((y0 + 1) % gy) * gx;
      for (let x = 0; x < w; x++) {
        const fx = x / w * gx, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx), c0 = x0 % gx, c1 = (x0 + 1) % gx;
        const a = G[r0 + c0] + (G[r0 + c1] - G[r0 + c0]) * sx, b = G[r1 + c0] + (G[r1 + c1] - G[r1 + c0]) * sx;
        out[y * w + x] += (a + (b - a) * sy) * amp;
      }
    }
    tot += amp; amp *= fall;
  }
  for (let i = 0; i < out.length; i++) out[i] /= tot;
  return out;
}
const sat = v => v < 0 ? 0 : v > 1 ? 1 : v;
const smooth = (a, b, x) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// Bir bölge için üç katman: renk, yükseklik, orm. Hepsi bölgenin iç (kenar paysız) boyutunda.
class Layer {
  constructor(w, h, wrap) {
    this.w = w; this.h = h; this.wrap = wrap;
    this.c = cv(w, h); this.g = ctx2(this.c);
    this.hc = cv(w, h); this.hg = ctx2(this.hc); this.hg.fillStyle = '#808080'; this.hg.fillRect(0, 0, w, h);
    this.oc = cv(w, h); this.og = ctx2(this.oc);
  }
  // her çizimi sarmalı (x yönünde) tekrarla — yalnızca kenara taşan çizimler için
  each(fn, x = null, rad = 1e9) { fn(0); if (!this.wrap) return; if (x == null || x + rad > this.w) fn(-this.w); if (x == null || x - rad < 0) fn(this.w); }
  // piksel düzeyi temel: f(x, y, i) -> [r,g,b, height(0..1), mask, rough]
  base(f) {
    const { w, h } = this, ic = this.g.createImageData(w, h), ih = this.hg.createImageData(w, h), io = this.og.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, v = f(x, y, i), k = i * 4;
      ic.data[k] = v[0]; ic.data[k + 1] = v[1]; ic.data[k + 2] = v[2]; ic.data[k + 3] = 255;
      ih.data[k] = ih.data[k + 1] = ih.data[k + 2] = v[3] * 255; ih.data[k + 3] = 255;
      io.data[k] = v[4] * 255; io.data[k + 1] = v[5] * 255; io.data[k + 2] = 0; io.data[k + 3] = 255;
    }
    this.g.putImageData(ic, 0, 0); this.hg.putImageData(ih, 0, 0); this.og.putImageData(io, 0, 0);
  }
  // leke: renk + (isteğe bağlı) yükseklik + orm
  blob(x, y, rx, ry, rot, col, a, opt = {}) {
    const ext = Math.max(rx, ry);
    this.each(dx => {
      for (const [g, cc, aa] of [[this.g, col, a], opt.h != null ? [this.hg, opt.h, opt.ha ?? a] : null, opt.o ? [this.og, opt.o, opt.oa ?? a] : null].filter(Boolean)) {
        if (!g) continue;
        g.save(); g.translate(x + dx, y); g.rotate(rot); g.scale(1, ry / rx);
        const gr = g.createRadialGradient(0, 0, 0, 0, 0, rx); const s0 = opt.hard ?? 0.0;
        gr.addColorStop(0, `rgba(${cc},${aa})`); gr.addColorStop(Math.max(0.01, s0), `rgba(${cc},${aa})`); gr.addColorStop(1, `rgba(${cc},0)`);
        g.fillStyle = gr; g.beginPath(); g.arc(0, 0, rx, 0, 7); g.fill(); g.restore();
      }
    }, x, ext);
  }
  // dallanan çizgi (damar, çatlak, iplik)
  path(pts, col, lw, a, opt = {}) {
    let x0 = 1e9, x1 = -1e9; for (const p of pts) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; }
    this.each(dx => {
      for (const [g, cc, aa, w2] of [[this.g, col, a, lw], opt.h != null ? [this.hg, opt.h, opt.ha ?? 0.5, opt.hw ?? lw] : null, opt.o ? [this.og, opt.o, opt.oa ?? a, lw] : null].filter(Boolean)) {
        if (!g) continue;
        g.strokeStyle = `rgba(${cc},${aa})`; g.lineWidth = w2; g.lineCap = 'round'; g.lineJoin = 'round';
        if (opt.blur) g.filter = `blur(${opt.blur}px)`;
        g.beginPath(); g.moveTo(pts[0][0] + dx, pts[0][1]); for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0] + dx, pts[i][1]); g.stroke();
        g.filter = 'none';
      }
    }, (x0 + x1) / 2, (x1 - x0) / 2 + lw * 2 + 6);
  }
  poly(pts, col, a, opt = {}) {
    this.each(dx => {
      for (const [g, cc, aa] of [[this.g, col, a], opt.h != null ? [this.hg, opt.h, opt.ha ?? a] : null, opt.o ? [this.og, opt.o, opt.oa ?? a] : null].filter(Boolean)) {
        if (!g) continue;
        if (opt.blur) g.filter = `blur(${opt.blur}px)`;
        g.fillStyle = `rgba(${cc},${aa})`; g.beginPath(); g.moveTo(pts[0][0] + dx, pts[0][1]); for (const p of pts) g.lineTo(p[0] + dx, p[1]); g.closePath(); g.fill();
        g.filter = 'none';
      }
    });
  }
}
// rastgele yürüyüşlü çizgi
function walk(r, x, y, ang, steps, len, turn, grav = 0) { const pts = [[x, y]]; for (let i = 0; i < steps; i++) { ang += (r() - 0.5) * turn; ang += grav * (Math.PI / 2 - ang) * 0.15; x += Math.cos(ang) * len; y += Math.sin(ang) * len; pts.push([x, y]); } return pts; }

// ---------- ortak boyama ögeleri ----------
// Çürüyen ten zemini
function skinBase(L, seed, opt = {}) {
  const { w, h } = L, n1 = tnoise(w, h, opt.cells || 3, 5, 0.55, seed), n2 = tnoise(w, h, (opt.cells || 3) * 4, 4, 0.5, seed + 1), n3 = tnoise(w, h, (opt.cells || 3) * 3, 3, 0.6, seed + 2);
  const pore = tnoise(w, h, Math.round(w / 6), 2, 0.5, seed + 3), pv = opt.purple ?? 0.5, gr = opt.green ?? 0.4;
  L.base((x, y, i) => {
    const a = n1[i], b = n2[i], c = n3[i], p = pore[i];
    // soluk gri-yeşil zemin, morumsu çürük lekeler, sarımsı bölgeler
    const lum = 122 + (a - 0.5) * 58 + (b - 0.5) * 28;
    let r = lum * 0.97, g = lum * 1.0, bl = lum * 0.99;
    const liv = smooth(0.48, 0.78, 1 - c) * pv; // morarma (ölü kan)
    r = r * (1 - liv) + 104 * liv; g = g * (1 - liv) + 86 * liv; bl = bl * (1 - liv) + 106 * liv;
    const grn = smooth(0.55, 0.82, c) * gr; // yeşilimsi çürüme
    r = r * (1 - grn) + 104 * grn; g = g * (1 - grn) + 114 * grn; bl = bl * (1 - grn) + 86 * grn;
    const yel = smooth(0.6, 0.95, b) * 0.22; // sarımsı, mumsu
    r = r * (1 - yel) + 150 * yel; g = g * (1 - yel) + 142 * yel; bl = bl * (1 - yel) + 116 * yel;
    const blot = smooth(0.58, 0.85, a) * 0.32; // koyu lekeler
    r *= 1 - blot * 0.35; g *= 1 - blot * 0.38; bl *= 1 - blot * 0.3;
    const d = (p - 0.5) * 16; r += d; g += d; bl += d;
    return [r, g, bl, 0.5 + (p - 0.5) * 0.35 + (b - 0.5) * 0.25, 1, 0.55 + (p - 0.5) * 0.25 + liv * 0.05];
  });
}
// damar ağı
function veins(L, r, n, col = '52,58,92', a = 0.35, dir = null) {
  for (let k = 0; k < n; k++) {
    const x = r() * L.w, y = r() * L.h, ang = dir != null ? dir + (r() - 0.5) * 0.8 : r() * 6.28;
    const pts = walk(r, x, y, ang, 10 + (r() * 16 | 0), 3 + r() * 4, 0.9);
    const lw = 0.8 + r() * 1.6;
    L.path(pts, col, lw * 2.2, a * 0.35, { blur: 1.5 });
    L.path(pts, col, lw, a, { h: '255,255,255', ha: 0.25, hw: lw + 1 });
    for (let b = 0; b < 3; b++) { const s = pts[(r() * pts.length) | 0]; L.path(walk(r, s[0], s[1], r() * 6.28, 5 + (r() * 6 | 0), 2.5, 1.2), col, lw * 0.6, a * 0.8, { h: '255,255,255', ha: 0.18 }); }
  }
}
// çürük/morluk
function bruises(L, r, n, rmin, rmax) {
  for (let k = 0; k < n; k++) {
    const x = r() * L.w, y = r() * L.h, rad = rmin + r() * (rmax - rmin), rot = r() * 3;
    L.blob(x, y, rad * 1.35, rad * 1.1, rot, '128,124,60', 0.22);
    L.blob(x, y, rad, rad * 0.8, rot, '72,44,78', 0.42);
    L.blob(x + rad * 0.2, y, rad * 0.5, rad * 0.4, rot, '58,30,52', 0.35);
  }
}
// kurumuş kan: leke + aşağı süzülen damlalar
function blood(L, r, x, y, rad, drips, fresh = false) {
  const col = fresh ? '74,10,8' : '46,14,10';
  L.blob(x, y, rad * 1.5, rad * 1.1, r() * 3, '58,34,24', 0.3, { o: '60,120,0', oa: 0.5 });
  L.blob(x, y, rad, rad * (0.5 + r() * 0.4), r() * 3, col, 0.8, { h: '150,150,150', ha: 0.15, o: fresh ? '0,50,0' : '0,110,0', oa: 0.95, hard: 0.45 });
  for (let d = 0; d < drips; d++) {
    const sx = x + (r() - 0.5) * rad * 1.4, len = rad * (0.6 + r() * 2.5), w2 = 0.8 + r() * 1.6;
    const pts = walk(r, sx, y, Math.PI / 2, 8, len / 8, 0.35, 1);
    L.path(pts, col, w2, 0.55 + r() * 0.3, { o: '0,110,0', oa: 0.9, h: '160,160,160', ha: 0.2 });
    const e = pts[pts.length - 1]; L.blob(e[0], e[1], w2 * 0.8, w2 * 1.1, 0, col, 0.7, { hard: 0.6 });
  }
}
// kir/çamur
function grime(L, r, n, col, rmin, rmax, a = 0.3, maskA = 0.15) {
  for (let k = 0; k < n; k++) { const x = r() * L.w, y = r() * L.h, rad = rmin + r() * (rmax - rmin); L.blob(x, y, rad, rad * (0.5 + r() * 0.6), r() * 3, col, a * (0.5 + r() * 0.5), { o: '0,240,0', oa: maskA }); }
}
// yara: kırmızı merkez, sarı irin halkası, koyu kabuk
function sore(L, r, x, y, rad) {
  L.blob(x, y, rad * 1.8, rad * 1.5, r() * 3, '120,60,60', 0.3);
  L.blob(x, y, rad * 1.2, rad, r() * 3, '160,140,70', 0.55, { h: '200,200,200', ha: 0.4 });
  L.blob(x, y, rad * 0.8, rad * 0.65, r() * 3, '110,22,16', 0.9, { h: '70,70,70', ha: 0.7, o: '30,60,0', oa: 0.9, hard: 0.4 });
  L.blob(x + rad * 0.15, y, rad * 0.4, rad * 0.3, 0, '40,8,6', 0.9, { h: '40,40,40', ha: 0.8 });
}
// yırtık et: kas lifleri + kan
function rawFlesh(L, r, x, y, rx, ry, rot = 0) {
  L.blob(x, y, rx * 1.5, ry * 1.5, rot, '60,20,20', 0.5, { o: '0,120,0', oa: 0.7 });
  L.blob(x, y, rx, ry, rot, '92,22,18', 0.95, { h: '60,60,60', ha: 0.7, o: '0,60,0', oa: 1, hard: 0.55 });
  for (let k = 0; k < 10; k++) { const cx = x + (r() - 0.5) * rx * 1.2, cy = y + (r() - 0.5) * ry * 1.2, q = 0.25 + r() * 0.35; L.blob(cx, cy, rx * q, ry * q * (0.6 + r() * 0.8), rot + (r() - 0.5), r() < 0.5 ? '108,34,28' : '44,8,6', 0.55, { h: r() < 0.5 ? '110,110,110' : '30,30,30', ha: 0.5 }); }
  for (let k = 0; k < 8; k++) { const a = r() * 6.28; L.blob(x + Math.cos(a) * rx, y + Math.sin(a) * ry, rx * 0.3, ry * 0.3, a, '62,40,36', 0.45, { h: '170,170,170', ha: 0.4 }); } // kabarık kenar
  L.blob(x, y, rx * 0.4, ry * 0.4, rot, '30,4,4', 0.8, { h: '20,20,20', ha: 0.6 });
}

// ---------- bölgeler ----------
function paintHead(L, variant) {
  const r = mul(variant ? 977 : 311), { w, h } = L, H = HEAD;
  skinBase(L, variant ? 41 : 17, { cells: 4, purple: 0.45 });
  const S = (x, z) => (Math.atan2(x, z - H.cz) + Math.PI) / (Math.PI * 2) * w, Wy = y => (H.yTop - y) / (H.yTop - H.yBot) * h;
  const fx = S(0, 0.1); // yüz merkezi
  const px = (th) => (th + Math.PI) / (Math.PI * 2) * w;
  // kafa derisi (tepede): grimsi, kirli
  for (let k = 0; k < 30; k++) L.blob(r() * w, r() * Wy(1.71), 20 + r() * 30, 12 + r() * 20, r() * 3, '90,86,78', 0.18);
  // boyun: belirgin damarlar, arkada morluk (ölü kan)
  veins(L, r, 18, '48,50,88', 0.38);
  for (let k = 0; k < 6; k++) L.blob(px(Math.PI) + (r() - 0.5) * w * 0.4, Wy(1.47) + (r() - 0.5) * 40, 40 + r() * 30, 25, 0, '80,50,92', 0.28);
  bruises(L, r, 6, 8, 18);
  // göz çukurları: koyu, morumsu, kızarık alt kapak
  for (const s of [1, -1]) {
    const ex = S(s * H.eye.x, 0.088), ey = Wy(H.eye.y);
    L.blob(ex, ey + 2, 34, 26, 0, '70,46,70', 0.55, { h: '60,60,60', ha: 0.3 });
    L.blob(ex, ey + 1, 22, 15, 0, '38,20,30', 0.85, { o: '0,120,0', oa: 0.8 });
    L.blob(ex, ey + 9, 18, 5, 0, '130,40,40', 0.55); // alt kapak
    L.blob(ex, ey, 13, 9, 0, '20,8,10', 0.9, { o: '0,60,0', oa: 1 });
    L.path(walk(r, ex - s * 8, ey - 13, s > 0 ? 0 : Math.PI, 5, 4, 0.5), '60,40,40', 1.5, 0.6, { h: '40,40,40', ha: 0.5 }); // kırışık
  }
  // kaş kemeri gölgesi ve alın kırışıkları
  for (let k = 0; k < 4; k++) { const y = Wy(H.browY + 0.012 + k * 0.009); L.path(walk(r, fx - 40, y, 0, 10, 8, 0.15), '70,60,58', 1.4, 0.45, { h: '60,60,60', ha: 0.6, hw: 2 }); }
  // elmacık parlak, yanak çöküğü koyu
  for (const s of [1, -1]) {
    L.blob(S(s * 0.052, 0.07), Wy(1.648), 22, 10, 0, '190,180,160', 0.25);
    L.blob(S(s * 0.052, 0.055), Wy(1.603), 26, 20, 0, '70,60,70', 0.4);
  }
  // burun: uç kızarık, delikler koyu
  L.blob(fx, Wy(1.628), 14, 18, 0, '120,70,70', 0.35);
  for (const s of [1, -1]) L.blob(S(s * 0.008, 0.1), Wy(1.615), 4, 3, 0, '20,6,6', 0.95, { o: '0,80,0', oa: 1 });
  // ağız: dudaksız, diş eti, karanlık iç
  const my = Wy(H.mouthY), mw = (S(H.mouthW, 0.095) - fx);
  L.blob(fx, my, mw * 1.6, 22, 0, '96,40,36', 0.6, { o: '0,120,0', oa: 0.6 });
  L.blob(fx, my, mw * 1.25, 12, 0, '120,34,32', 0.9, { h: '80,80,80', ha: 0.4, o: '0,60,0', oa: 1, hard: 0.4 });
  L.blob(fx, my, mw * 1.05, 6, 0, '18,4,4', 1, { h: '20,20,20', ha: 0.8, o: '0,50,0', oa: 1, hard: 0.5 });
  // ağızdan akan kan: çene ve boyuna
  for (let k = 0; k < 3; k++) { const x = fx + (r() - 0.5) * mw * 2.0, pts = walk(r, x, my + 4, Math.PI / 2, 10, 2 + r() * 5, 0.5, 1); L.path(pts, '38,14,10', 1 + r() * 1.6, 0.8, { o: '0,100,0', oa: 0.9, h: '160,160,160', ha: 0.2 }); }
  L.blob(fx, Wy(1.553), 26, 14, 0, '56,22,16', 0.45, { o: '0,100,0', oa: 0.7 });
  // çene altı / çene hattı gölgesi
  L.blob(fx, Wy(1.535), 60, 8, 0, '60,50,60', 0.35);
  // ölü deri, yaralar
  for (let k = 0; k < 5; k++) sore(L, r, r() * w, Wy(1.5 + r() * 0.2), 4 + r() * 5);
  if (variant === 0) { // alında yarık + yüzden akan kan
    const gx = fx + 18, gy = Wy(1.718);
    rawFlesh(L, r, gx, gy, 22, 6, -0.4);
    L.blob(gx, gy + 14, 26, 16, 0, '60,34,26', 0.35, { o: '0,120,0', oa: 0.5 });
    for (let k = 0; k < 2; k++) L.path(walk(r, gx + (r() - 0.5) * 24, gy + 4, Math.PI / 2, 10, 2 + r() * 4, 0.5, 1), '38,14,10', 1 + r() * 1.4, 0.8, { o: '0,110,0', oa: 0.9 });
  } else { // sol yanak yırtığı, kopuk kulak çevresi
    rawFlesh(L, r, S(0.03, 0.097), Wy(1.592), 14, 10, 0.2);
    rawFlesh(L, r, px(1.5), Wy(1.63), 14, 18, 1.2);
    for (let k = 0; k < 3; k++) L.path(walk(r, S(0.03, 0.097) + (r() - 0.5) * 16, Wy(1.585), Math.PI / 2, 12, 3 + r() * 5, 0.35, 1), '38,14,10', 1 + r() * 1.4, 0.8, { o: '0,110,0', oa: 0.9 });
  }
  grime(L, r, 14, '70,60,44', 10, 30, 0.25);
}
function paintTorso(L) {
  const r = mul(555), { w, h } = L, T = TORSO;
  skinBase(L, 71, { cells: 3, purple: 0.55, green: 0.55 });
  const S = th => (th + Math.PI) / (Math.PI * 2) * w, Wy = y => (T.yTop - y) / (T.yTop - T.yBot) * h;
  // çürüme "mermerleşmesi": yeşil-kahve dallı damarlar (göğüs, omuz)
  veins(L, r, 26, '60,70,48', 0.45); veins(L, r, 18, '52,50,90', 0.35);
  // kaburga gölgeleri (geometriyle aynı eğri)
  for (let x = 0; x < w; x++) {
    const th = x / w * Math.PI * 2 - Math.PI, at = Math.abs(th);
    if (Math.abs(Math.abs(th) - Math.PI) < 0.35 || at < 0.16) continue;
    for (let k = 0; k < 10; k++) {
      const ribY = 1.08 + (k + 0.5) * 0.027, y = ribY - 0.055 * (1 - Math.cos(at)) * 0.5 + 0.02 * Math.exp(-at * at / 0.25);
      if (y < 1.1 || y > 1.36) continue;
      L.g.fillStyle = 'rgba(60,50,60,0.10)'; L.g.fillRect(x, Wy(y) - 1, 1, 4);
    }
  }
  // köprücük ve göğüs kemiği, meme başı, göbek
  for (const s of [1, -1]) { L.blob(S(s * 0.55), Wy(1.415), 40, 5, 0, '60,50,58', 0.35); L.blob(S(s * 0.47), Wy(1.31), 5, 4, 0, '110,70,70', 0.6); }
  L.blob(S(0), Wy(1.30), 8, 60, 0, '80,70,70', 0.2);
  L.blob(S(0), Wy(1.045), 5, 4, 0, '40,25,25', 0.8, { h: '40,40,40', ha: 0.7 });
  // sırtta ölü kan (livor mortis) ve kürek kemikleri
  for (let k = 0; k < 7; k++) L.blob(S(Math.PI) + (r() - 0.5) * w * 0.45, h * (0.4 + r() * 0.6), 40 + r() * 40, 30, 0, '92,52,98', 0.3);
  // karında yeşil çürüme
  L.blob(S(-0.4), Wy(1.06), 60, 40, 0, '90,110,60', 0.35); L.blob(S(0.5), Wy(1.08), 40, 30, 0, '100,118,70', 0.25);
  bruises(L, r, 8, 12, 30);
  for (let k = 0; k < 7; k++) sore(L, r, r() * w, r() * h, 4 + r() * 6);
  // boyalı yaralar (body.js aynı noktaları çukurlaştırır)
  for (const wd of T.wounds) {
    const x = S(wd.th), y = Wy(wd.y), rx = wd.rt / (Math.PI * 2) * w * 1.25, ry = wd.ry / (T.yTop - T.yBot) * h * 1.15;
    rawFlesh(L, r, x, y, rx, ry, 0.15);
    if (wd.ribs) for (let k = 0; k < 3; k++) L.path([[x - rx * 0.8, y - ry * 0.5 + k * ry * 0.45], [x + rx * 0.8, y - ry * 0.7 + k * ry * 0.45]], '150,132,110', 3, 0.75, { h: '255,255,255', ha: 0.9, hw: 4, o: '0,90,0', oa: 1, blur: 0.6 });
    for (let k = 0; k < 3; k++) L.path(walk(r, x + (r() - 0.5) * rx, y + ry * 0.6, Math.PI / 2, 12, 3 + r() * 5, 0.35, 1), '38,14,10', 1 + r() * 1.4, 0.8, { o: '0,110,0', oa: 0.9 });
  }
  grime(L, r, 24, '72,62,46', 15, 50, 0.3);
}
function paintLimb(L, seed, dirt = 1) {
  const r = mul(seed), { w, h } = L;
  skinBase(L, seed + 3, { cells: 2, purple: 0.5 });
  veins(L, r, 22, '46,52,92', 0.4, Math.PI / 2); // boyuna damarlar
  bruises(L, r, 10, 8, 22);
  for (let k = 0; k < 10; k++) sore(L, r, r() * w, r() * h, 3 + r() * 5);
  // tırmık izleri
  for (let k = 0; k < 6; k++) { const x = r() * w, y = r() * h, a = r() * 6.28; for (let q = 0; q < 3; q++) L.path([[x + q * 5, y], [x + q * 5 + Math.cos(a) * 30, y + Math.sin(a) * 30]], '100,24,20', 1.5, 0.7, { h: '60,60,60', ha: 0.6 }); }
  // ısırık yarası
  rawFlesh(L, r, w * 0.3, h * 0.6, 16, 12, 0.5);
  for (let k = 0; k < 6; k++) blood(L, r, r() * w, r() * h, 5 + r() * 8, 2 + (r() * 3 | 0));
  // aşağıya doğru artan kir
  for (let k = 0; k < 40; k++) { const y = h * Math.pow(r(), 0.5); L.blob(r() * w, y, 10 + r() * 25, 6 + r() * 14, r() * 3, '64,54,40', 0.25 * dirt * (y / h + 0.3)); }
}
function paintHand(L) {
  const r = mul(1201), { w, h } = L;
  skinBase(L, 88, { cells: 2, purple: 0.6 });
  grime(L, r, 40, '50,40,30', 6, 18, 0.45);
  // parmak bölümü (s 0.55..0.95): eklem kırışıkları, kirli uçlar
  for (let k = 0; k < 10; k++) { const y = h * (0.15 + k * 0.08); L.path(walk(r, w * 0.55, y, 0, 12, w * 0.035, 0.2), '70,56,50', 1.2, 0.5, { h: '50,50,50', ha: 0.6 }); }
  L.poly([[w * 0.55, h * 0.72], [w, h * 0.72], [w, h], [w * 0.55, h]], '40,32,24', 0.55, { blur: 4 });
  for (let k = 0; k < 6; k++) blood(L, r, r() * w, r() * h, 4 + r() * 7, 2);
}
function paintFoot(L) { // ayak tabanı/çıplak ayak + kulak
  const r = mul(1301), { w, h } = L;
  skinBase(L, 99, { cells: 2, purple: 0.6 });
  grime(L, r, 60, '44,36,28', 8, 22, 0.55);
  // kulak bölgesi (sol üst): kızarık kıkırdak, kir
  L.blob(w * 0.18, h * 0.2, 30, 26, 0, '130,90,90', 0.25);
  for (let k = 0; k < 4; k++) blood(L, r, r() * w, h * 0.5 + r() * h * 0.5, 5 + r() * 8, 1);
}
function paintCloth(L, seed, kind) {
  const r = mul(seed), { w, h } = L;
  // dokuma zemin (yatay döşenebilir: 3 tekrarlı ince doku)
  const n1 = tnoise(w, h, 4, 5, 0.55, seed), n2 = tnoise(w, h, 24, 3, 0.5, seed + 1), fib = tnoise(w, h, Math.round(w / 3), 2, 0.5, seed + 2);
  const denim = kind === 'pants';
  L.base((x, y, i) => {
    let t;
    if (denim) t = ((x + y) % 3 === 0 ? 0.53 : 0.49) + (fib[i] - 0.5) * 0.3;
    else t = ((x % 2) ^ (y % 2) ? 0.51 : 0.49) + (fib[i] - 0.5) * 0.35;
    const v = 168 + (n1[i] - 0.5) * 64 + (n2[i] - 0.5) * 22 + (t - 0.5) * 22;
    // solmuş/lekeli: yer yer sararma
    const yel = smooth(0.6, 0.85, n2[i]) * 0.25;
    return [v * (1 - yel * 0.05), v * (1 - yel * 0.1), v * (1 - yel * 0.35), 0.5 + (t - 0.5) * 0.25 + (n1[i] - 0.5) * 0.3, 1, 0.9 + (fib[i] - 0.5) * 0.1];
  });
  // kırışık (yükseklikte): yatay-çapraz kıvrımlar
  for (let k = 0; k < 40; k++) { const y = r() * h, x = r() * w; L.path(walk(r, x, y, (denim ? Math.PI / 2 : 0) + (r() - 0.5) * 0.8, 8, 8 + r() * 10, 0.4), '120,120,120', 2, 0.04, { h: r() < 0.5 ? '255,255,255' : '0,0,0', ha: 0.1, hw: 8 + r() * 10, blur: 4 }); }
  // dikişler
  if (!denim) for (const sx of [0.25, 0.75]) L.path([[w * sx, 0], [w * sx, h]], '110,104,96', 1.5, 0.6, { h: '40,40,40', ha: 0.6, hw: 2 });
  else { L.path([[w * 0.5, 0], [w * 0.5, h]], '150,130,80', 1.2, 0.7, { h: '200,200,200', ha: 0.5 }); for (let x = w * 0.5 - 4; x <= w * 0.5 + 4; x += 8) L.path([[x, 0], [x, h]], '90,90,90', 1, 0.3, { h: '60,60,60', ha: 0.5 }); }
  // ter/kir sarılığı, kirlilik (renk maskesini düşürür: kir boyanmaz)
  grime(L, r, denim ? 50 : 40, '96,80,52', 15, 55, 0.35, 0.12);
  grime(L, r, 30, '40,34,28', 8, 30, 0.3, 0.12);
  // kan lekeleri: koyu kenarlı kurumuş halkalar
  for (let k = 0; k < (denim ? 10 : 16); k++) {
    const x = r() * w, y = r() * h * (denim ? 1 : 0.85), rad = 8 + r() * 34, rot = r() * 3;
    for (let q = 0; q < 4; q++) { const ox = (r() - 0.5) * rad, oy = (r() - 0.5) * rad * 0.7, rr = rad * (0.35 + r() * 0.5); L.blob(x + ox, y + oy, rr, rr * (0.5 + r() * 0.5), rot + r(), '40,16,11', 0.85, { o: '0,200,0', oa: 0.7, hard: 0.35 }); }
    L.blob(x, y, rad * 1.3, rad * 0.9, rot, '60,36,28', 0.25);
    for (let d = 0; d < 2; d++) L.path(walk(r, x + (r() - 0.5) * rad, y, Math.PI / 2, 10, rad * 0.12, 0.3, 1), '40,16,11', 1.2 + r() * 2, 0.8, { o: '0,200,0', oa: 0.85 });
  }
  // alt kenar: çamur
  const mud = denim ? 0.75 : 0.85;
  for (let k = 0; k < 60; k++) { const y = h * (mud + r() * (1 - mud)); L.blob(r() * w, y, 10 + r() * 30, 6 + r() * 12, 0, '58,46,32', 0.4, { o: '0,230,0', oa: 0.35 }); }
  // yırtıklar: altında ten görünür (maske 0), kenarlarda püskül
  if (!denim) {
    const skinL = new Layer(64, 64, false); skinBase(skinL, 505, { cells: 2 });
    for (const T of SHIRT_TEARS) {
      const cx = T.s * w, cy = T.w * h, rx = T.rs * w, ry = T.rw * h;
      const pts = []; for (let k = 0; k < 18; k++) { const a = k / 18 * 6.28, rr = 0.55 + r() * 0.55; pts.push([cx + Math.cos(a) * rx * rr, cy + Math.sin(a) * ry * rr]); }
      L.poly(pts, '30,22,18', 0.6, { blur: 3 });
      L.each(dx => { L.g.save(); L.g.beginPath(); L.g.moveTo(pts[0][0] + dx, pts[0][1]); for (const p of pts) L.g.lineTo(p[0] + dx, p[1]); L.g.closePath(); L.g.clip(); L.g.drawImage(skinL.c, cx - rx * 1.2 + dx, cy - ry * 1.2, rx * 2.4, ry * 2.4); L.g.fillStyle = 'rgba(30,22,20,0.4)'; L.g.fillRect(cx - rx * 2 + dx, cy - ry * 2, rx * 4, ry * 4); L.g.restore(); });
      L.poly(pts, '0,0,0', 0, { o: '0,150,0', oa: 1 }); // maske 0: tenin rengi gömlek rengiyle boyanmaz
      L.poly(pts, '60,60,60', 0, { h: '40,40,40', ha: 0.8 });
      for (let k = 0; k < 18; k++) { const p = pts[k], q = [p[0] + (p[0] - cx) * 0.25 + (r() - 0.5) * 4, p[1] + (p[1] - cy) * 0.25 + (r() - 0.5) * 4]; L.path([p, q], '150,146,136', 1, 0.8, { h: '220,220,220', ha: 0.6 }); }
      blood(L, r, cx, cy + ry * 0.3, Math.min(rx, ry) * 0.6, 2);
    }
  }
}
function paintHair(L) {
  const r = mul(4011), { w, h } = L, n = tnoise(w, h, 3, 4, 0.6, 401);
  // kafa derisi (maske 0) + saç telleri (maske 1, açık gri -> tepe rengiyle boyanır)
  L.base((x, y, i) => { const v = n[i]; return [118 + v * 26, 118 + v * 24, 106 + v * 20, 0.45, 0, 0.6]; });
  // kısa, yoğun dip (tepe rengiyle boyanır)
  const dens = tnoise(w, h, 5, 4, 0.55, 403);
  L.og.globalCompositeOperation = 'source-over';
  { const id = L.g.getImageData(0, 0, w, h), od = L.og.getImageData(0, 0, w, h);
    for (let i = 0; i < w * h; i++) { const k = smooth(0.38, 0.55, dens[i]); const v = 120 + (n[i] - 0.5) * 60; id.data[i * 4] = id.data[i * 4] * (1 - k) + v * k; id.data[i * 4 + 1] = id.data[i * 4 + 1] * (1 - k) + v * k; id.data[i * 4 + 2] = id.data[i * 4 + 2] * (1 - k) + v * k; od.data[i * 4] = k * 255; od.data[i * 4 + 1] = 200; }
    L.g.putImageData(id, 0, 0); L.og.putImageData(od, 0, 0); }
  const bald = tnoise(w, h, 4, 4, 0.5, 402);
  for (let k = 0; k < 5200; k++) {
    const x = r() * w, y = r() * h, i = (y | 0) * w + (x | 0); if (bald[i] < 0.42 + r() * 0.08) continue;
    const l = 4 + r() * 10, a = Math.PI / 2 + (r() - 0.5) * 0.7, v = 90 + r() * 120;
    L.path([[x, y], [x + Math.cos(a) * l * 0.5 + (r() - 0.5) * 3, y + Math.sin(a) * l * 0.5], [x + Math.cos(a) * l, y + Math.sin(a) * l]], `${v},${v},${v}`, 0.9 + r() * 0.8, 0.85, { h: '230,230,230', ha: 0.5, o: '255,235,0', oa: 0.9 });
  }
  for (let k = 0; k < 10; k++) blood(L, r, r() * w, r() * h, 4 + r() * 8, 2);
  grime(L, r, 20, '50,40,30', 8, 24, 0.3);
}
function paintShoe(L) {
  const r = mul(6011), { w, h } = L, n = tnoise(w, h, 4, 5, 0.55, 601), n2 = tnoise(w, h, 30, 2, 0.5, 602);
  L.base((x, y, i) => {
    const s = x / w, sole = s < 0.17 || s > 0.83, edge = Math.min(Math.abs(s - 0.17), Math.abs(s - 0.83));
    if (sole) { const v = 40 + n[i] * 22; return [v, v * 0.95, v * 0.9, 0.5 + ((x * 3 + y) % 6 < 3 ? 0.1 : -0.1), 0, 0.85]; }
    const v = 196 + (n[i] - 0.5) * 60 + (n2[i] - 0.5) * 24;
    return [v, v * 0.97, v * 0.93, 0.5 + (n2[i] - 0.5) * 0.3 - (edge < 0.01 ? 0.3 : 0), 1, 0.5 + n2[i] * 0.25];
  });
  // bağcıklar (üstte), çizikler, çamur
  for (let k = 0; k < 7; k++) { const y = h * (0.42 + k * 0.045); L.path([[w * 0.44, y], [w * 0.56, y + 6]], '40,36,32', 3, 0.9, { h: '255,255,255', ha: 0.8, hw: 3 }); L.path([[w * 0.56, y], [w * 0.44, y + 6]], '40,36,32', 3, 0.9, { h: '255,255,255', ha: 0.8, hw: 3 }); }
  for (let k = 0; k < 30; k++) { const x = r() * w, y = r() * h; L.path([[x, y], [x + (r() - 0.5) * 20, y + (r() - 0.5) * 8]], '170,160,150', 1, 0.4, { h: '0,0,0', ha: 0.4 }); }
  grime(L, r, 50, '60,48,34', 8, 26, 0.5, 0.08);
  for (let k = 0; k < 4; k++) blood(L, r, r() * w, r() * h * 0.6, 5 + r() * 8, 1);
}
function paintEye(L) {
  const { w, h } = L, cx = w / 2, cy = h / 2;
  L.base((x, y) => { const d = Math.hypot(x - cx, y - cy) / (w / 2); return [150 - d * 40, 138 - d * 42, 104 - d * 40, 0.5, 0, 0.1]; });
  const r = mul(71); for (let k = 0; k < 14; k++) { const a = r() * 6.28; L.path(walk(r, cx + Math.cos(a) * w * 0.48, cy + Math.sin(a) * h * 0.48, a + Math.PI, 6, 2.5, 0.8), '150,40,40', 0.7, 0.7); }
  L.blob(cx, cy, w * 0.26, h * 0.26, 0, '118,124,120', 0.9); // bulanık iris
  L.blob(cx, cy, w * 0.2, h * 0.2, 0, '150,158,156', 0.7);
  L.blob(cx, cy, w * 0.08, h * 0.08, 0, '86,88,86', 0.6); // silik göz bebeği
  L.blob(cx, cy, w * 0.34, h * 0.34, 0, '190,190,178', 0.3); // süt beyazı perde
}
function paintTeeth(L) {
  const { w, h } = L, n = tnoise(w, h, 4, 3, 0.5, 81);
  L.base((x, y, i) => { const t = y / h, root = smooth(0.35, 0.05, t); const v = 150 + (n[i] - 0.5) * 50 - t * 40; return [lerp3(v, 80, root), lerp3(v * 0.92, 30, root), lerp3(v * 0.76, 26, root), 0.5, 0, 0.35]; });
  L.poly([[0, h * 0.85], [w, h * 0.8], [w, h], [0, h]], '60,40,20', 0.5, { blur: 2 });
}
const lerp3 = (a, b, t) => a + (b - a) * t;
function paintFlat(L, col, rough) { L.base(() => [col[0], col[1], col[2], 0.5, 0, rough]); }

// yükseklikten normal haritası (bölge sınırlarında kenar payı ile)
function normalFromHeight(hc, strength) {
  const w = hc.width, h = hc.height, src = ctx2(hc).getImageData(0, 0, w, h).data, out = cv(w, h), og = ctx2(out), id = og.createImageData(w, h), d = id.data;
  const k = strength / 255;
  for (let y = 0; y < h; y++) {
    const ym = (y > 0 ? y - 1 : 0) * w, yp = (y < h - 1 ? y + 1 : y) * w, yc = y * w;
    for (let x = 0; x < w; x++) {
      const xm = x > 0 ? x - 1 : 0, xp = x < w - 1 ? x + 1 : x;
      const dx = (src[(yc + xm) * 4] - src[(yc + xp) * 4]) * k, dy = (src[(ym + x) * 4] - src[(yp + x) * 4]) * k, il = 127.5 / Math.sqrt(dx * dx + dy * dy + 1), i = (yc + x) * 4;
      d[i] = dx * il + 127.5; d[i + 1] = -dy * il + 127.5; d[i + 2] = il + 127.5; d[i + 3] = 255;
    }
  }
  og.putImageData(id, 0, 0); return out;
}

// Atlas: tüm bölgeleri boya, kenar paylarını sarmalı/kenar uzatmalı doldur
export function zombieAtlas(size = 1024) {
  const t0 = performance.now();
  const K = size / 1024, col = cv(size), hgt = cv(size), orm = cv(size);
  const cg = ctx2(col), hg = ctx2(hgt), og = ctx2(orm);
  cg.fillStyle = '#6a5a50'; cg.fillRect(0, 0, size, size); hg.fillStyle = '#808080'; hg.fillRect(0, 0, size, size); og.fillStyle = 'rgb(0,200,0)'; og.fillRect(0, 0, size, size);
  const jobs = {
    headA: [true, L => paintHead(L, 0)], headB: [true, L => paintHead(L, 1)], shirt: [true, L => paintCloth(L, 2101, 'shirt')], torso: [true, paintTorso],
    pants: [true, L => paintCloth(L, 3101, 'pants')], limb: [true, L => paintLimb(L, 707)], hair: [true, paintHair], shoe: [true, paintShoe],
    hand: [false, paintHand], foot: [false, paintFoot], eye: [false, paintEye], teeth: [false, paintTeeth],
    flesh: [false, L => { paintFlat(L, [110, 30, 26], 0.4); rawFlesh(L, mul(9), L.w / 2, L.h / 2, L.w * 0.4, L.h * 0.4); }], dark: [false, L => paintFlat(L, [16, 8, 8], 0.5)], nail: [false, L => paintFlat(L, [60, 52, 44], 0.6)]
  };
  const times = {};
  for (const name in jobs) {
    const [wrap, fn] = jobs[name], r = PX[name].map(v => Math.round(v * K)), g = Math.max(1, Math.round(GUT * K));
    const iw = r[2] - r[0] - 2 * g, ih = r[3] - r[1] - 2 * g, L = new Layer(iw, ih, wrap);
    const tj = performance.now(); fn(L); times[name] = Math.round(performance.now() - tj);
    for (const [ctx, src] of [[cg, L.c], [hg, L.hc], [og, L.oc]]) {
      ctx.save(); ctx.beginPath(); ctx.rect(r[0], r[1], r[2] - r[0], r[3] - r[1]); ctx.clip();
      // kenar payı: yatayda sarmal (ya da kenar uzatma), dikeyde kenar uzatma
      for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) {
        const x = r[0] + g + dx * iw, y = r[1] + g + dy * ih;
        if (dx !== 0 && !wrap) { ctx.drawImage(src, dx < 0 ? 0 : iw - 1, 0, 1, ih, dx < 0 ? r[0] : r[2] - g, r[1] + g, g, ih); continue; }
        if (dy !== 0) { ctx.drawImage(src, 0, dy < 0 ? 0 : ih - 1, iw, 1, x, dy < 0 ? r[1] : r[3] - g, iw, g); continue; }
        ctx.drawImage(src, x, y);
      }
      ctx.restore();
    }
  }
  const nrm = normalFromHeight(hgt, 3.2 * K);
  const mk = (c, srgb) => { const t = new THREE.CanvasTexture(c); t.anisotropy = 4; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t; };
  const out = { map: mk(col, true), normalMap: mk(nrm, false), ormMap: mk(orm, false), regions: PX, layout: ZL, ms: 0, canvas: { col, hgt, orm, nrm } };
  out.ms = performance.now() - t0; out.times = times;
  return out;
}
