// Kodla üretilen dokular (dosya indirmeden). Hepsi canvas tabanlı.
import * as THREE from './three.module.js';

export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

// Döşenebilir değer gürültüsü (piksel dizisi üretir)
function tileNoise(w, h, cells, seed) {
  const r = rng(seed), g = [];
  for (let i = 0; i < cells * cells; i++) g.push(r());
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const fx = x / w * cells, fy = y / h * cells;
    const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const a = g[(y0 % cells) * cells + (x0 % cells)], b = g[(y0 % cells) * cells + ((x0 + 1) % cells)];
    const c = g[((y0 + 1) % cells) * cells + (x0 % cells)], d = g[((y0 + 1) % cells) * cells + ((x0 + 1) % cells)];
    out[y * w + x] = (a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy;
  }
  return out;
}
function fbmTile(w, h, seed, base = 4, oct = 4) {
  const out = new Float32Array(w * h); let amp = 1, tot = 0;
  for (let o = 0; o < oct; o++) {
    const n = tileNoise(w, h, base << o, seed + o * 101);
    for (let i = 0; i < out.length; i++) out[i] += n[i] * amp;
    tot += amp; amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= tot;
  return out;
}

function toTex(c, srgb = true, repeat = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = 8;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

// Yükseklik dizisinden normal haritası
function normalMap(hgt, w, h, strength) {
  const c = canvas(w, h), ctx = c.getContext('2d'), img = ctx.createImageData(w, h), d = img.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const l = hgt[y * w + ((x - 1 + w) % w)], r = hgt[y * w + ((x + 1) % w)];
    const u = hgt[((y - 1 + h) % h) * w + x], dn = hgt[((y + 1) % h) * w + x];
    let nx = (l - r) * strength, ny = (u - dn) * strength, nz = 1;
    const L = Math.hypot(nx, ny, nz); nx /= L; ny /= L; nz /= L;
    const i = (y * w + x) * 4;
    d[i] = (nx * 0.5 + 0.5) * 255; d[i + 1] = (ny * 0.5 + 0.5) * 255; d[i + 2] = (nz * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return toTex(c, false);
}

// Halı çim (mini golf yeşili): ince lif dokusu
export function turfTextures() {
  const S = 512, r = rng(7);
  const low = fbmTile(S, S, 11, 4, 4);
  const hgt = new Float32Array(S * S);
  const c = canvas(S, S), ctx = c.getContext('2d'), img = ctx.createImageData(S, S), d = img.data;
  for (let i = 0; i < S * S; i++) {
    const f = r(), n = low[i];
    hgt[i] = f * 0.7 + n * 0.3;
    const v = 0.78 + 0.22 * f + (n - 0.5) * 0.18;
    d[i * 4] = 52 * v; d[i * 4 + 1] = 128 * v + 10 * f; d[i * 4 + 2] = 44 * v; d[i * 4 + 3] = 255;
  }
  // tek tük açık lifler
  for (let k = 0; k < 9000; k++) {
    const x = (r() * S) | 0, y = (r() * S) | 0, i = (y * S + x) * 4;
    d[i] = Math.min(255, d[i] + 30); d[i + 1] = Math.min(255, d[i + 1] + 45); d[i + 2] = Math.min(255, d[i + 2] + 20);
    hgt[y * S + x] = 1;
  }
  ctx.putImageData(img, 0, 0);
  return { map: toTex(c), normal: normalMap(hgt, S, S, 2.2) };
}

// Boyalı ahşap kiriş
export function woodTextures() {
  const W = 512, H = 128, r = rng(21);
  const c = canvas(W, H), ctx = c.getContext('2d'), img = ctx.createImageData(W, H), d = img.data;
  const hgt = new Float32Array(W * H);
  const n = fbmTile(W, H, 5, 2, 3);
  const phase = []; for (let y = 0; y < H; y++) phase.push(r());
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    const grain = Math.sin((y * 0.9 + n[i] * 26 + Math.sin(x * 0.02 + phase[y >> 3] * 6) * 3) * 1.3) * 0.5 + 0.5;
    const v = 0.72 + grain * 0.2 + (n[i] - 0.5) * 0.25;
    hgt[i] = grain;
    d[i * 4] = 176 * v; d[i * 4 + 1] = 112 * v; d[i * 4 + 2] = 64 * v; d[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return { map: toTex(c), normal: normalMap(hgt, W, H, 1.2) };
}

// Kuru taş duvar (kireç badanalı ya da doğal)
export function stoneTextures(white = false, seed = 3) {
  const S = 512, r = rng(seed);
  const c = canvas(S, S), ctx = c.getContext('2d');
  const hgt = new Float32Array(S * S);
  const n = fbmTile(S, S, seed + 9, 8, 4);
  // taş blokları: sıralar halinde düzensiz dikdörtgenler
  const base = white ? [236, 232, 222] : [170, 150, 122];
  const img = ctx.createImageData(S, S), d = img.data;
  const id = new Int32Array(S * S).fill(-1); const cols = [];
  let y = 0, row = 0;
  while (y < S) {
    const rh = 40 + (r() * 30) | 0; let x = -((r() * 60) | 0); const y1 = Math.min(S, y + rh);
    while (x < S) {
      const rw = 50 + (r() * 70) | 0; const k = cols.length; cols.push(0.8 + r() * 0.35);
      for (let yy = y; yy < y1; yy++) for (let xx = Math.max(0, x); xx < Math.min(S, x + rw); xx++) {
        const ex = Math.min(xx - x, x + rw - 1 - xx), ey = Math.min(yy - y, y1 - 1 - yy), e = Math.min(ex, ey);
        if (e > 2) { id[yy * S + xx] = k; hgt[yy * S + xx] = Math.min(1, e / 10) * 0.7 + n[yy * S + xx] * 0.3; }
      }
      x += rw;
    }
    y = y1; row++;
  }
  for (let i = 0; i < S * S; i++) {
    const k = id[i], m = n[i];
    let v = k < 0 ? (white ? 0.78 : 0.55) : cols[k] * (0.85 + m * 0.3);
    d[i * 4] = base[0] * v; d[i * 4 + 1] = base[1] * v; d[i * 4 + 2] = base[2] * v * (white ? 1 : 0.97); d[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return { map: toTex(c), normal: normalMap(hgt, S, S, 3.5) };
}

// Arazi için gri ayrıntı dokusu (çarpımsal)
export function detailTexture() {
  const S = 256, r = rng(31), n = fbmTile(S, S, 41, 8, 4);
  const c = canvas(S, S), ctx = c.getContext('2d'), img = ctx.createImageData(S, S), d = img.data;
  for (let i = 0; i < S * S; i++) { const v = 200 + (n[i] - 0.5) * 90 + (r() - 0.5) * 40; d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = Math.max(0, Math.min(255, v)); d[i * 4 + 3] = 255; }
  ctx.putImageData(img, 0, 0);
  return toTex(c, false);
}

// Çakıl yol
export function gravelTexture() {
  const S = 256, r = rng(51);
  const c = canvas(S, S), ctx = c.getContext('2d');
  ctx.fillStyle = '#a89878'; ctx.fillRect(0, 0, S, S);
  for (let k = 0; k < 2600; k++) {
    const x = r() * S, y = r() * S, rad = 1 + r() * 3.2, v = 120 + r() * 110;
    ctx.fillStyle = `rgb(${v},${v * 0.92},${v * 0.8})`;
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) { ctx.beginPath(); ctx.ellipse(x + ox, y + oy, rad, rad * (0.6 + r() * 0.4), r() * 3, 0, 6.3); ctx.fill(); }
  }
  return toTex(c);
}

// Çimen kartı (alfa kesmeli ince yapraklar)
export function grassCardTexture() {
  const W = 128, H = 128, r = rng(61);
  const c = canvas(W, H), ctx = c.getContext('2d');
  ctx.clearRect(0, 0, W, H);
  for (let k = 0; k < 34; k++) {
    const x = 8 + r() * (W - 16), h = 50 + r() * 75, lean = (r() - 0.5) * 30, w = 2 + r() * 3;
    const g = ctx.createLinearGradient(0, H, 0, H - h);
    const dry = r() < 0.4;
    g.addColorStop(0, dry ? '#6b6630' : '#2f5a1c'); g.addColorStop(1, dry ? '#d9c77a' : '#9dc25a');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(x - w, H); ctx.quadraticCurveTo(x + lean * 0.3, H - h * 0.6, x + lean, H - h); ctx.quadraticCurveTo(x + lean * 0.3 + w * 0.5, H - h * 0.6, x + w, H); ctx.fill();
  }
  const t = toTex(c, true, false); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
}

// Bayrak kumaşı: renk + delik numarası
export function flagTexture(num, color) {
  const c = canvas(256, 160), ctx = c.getContext('2d');
  ctx.fillStyle = color; ctx.fillRect(0, 0, 256, 160);
  ctx.fillStyle = 'rgba(0,0,0,.08)'; for (let i = 0; i < 160; i += 6) ctx.fillRect(0, i, 256, 2);
  const dark = color === '#ffffff' || color === '#e8d23a';
  ctx.fillStyle = dark ? '#1d3c66' : '#ffffff';
  ctx.font = 'bold 110px Georgia, serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(num), 128, 86);
  return toTex(c, true, false);
}

// Delik tabelası
export function signTexture(hole) {
  const c = canvas(512, 256), ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, '#f6efe0'); g.addColorStop(1, '#e4d6b8');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 512, 256);
  ctx.strokeStyle = '#1f4f86'; ctx.lineWidth = 14; ctx.strokeRect(10, 10, 492, 236);
  ctx.fillStyle = '#1f4f86'; ctx.font = 'bold 92px Georgia, serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(String(hole.id), 40, 92);
  ctx.font = 'bold 50px Georgia, serif'; ctx.fillText(hole.name, 120, 96);
  ctx.fillStyle = '#7a4a1e'; ctx.font = '600 40px system-ui, sans-serif';
  ctx.fillText('Par ' + hole.par, 40, 190);
  return toTex(c, true, false);
}

// Badanalı ev cephesi: pencere + mavi kepenk
export function houseTexture() {
  const c = canvas(256, 256), ctx = c.getContext('2d');
  ctx.fillStyle = '#f3f0ea'; ctx.fillRect(0, 0, 256, 256);
  const r = rng(77);
  for (let k = 0; k < 400; k++) { ctx.fillStyle = `rgba(150,140,120,${r() * 0.06})`; ctx.fillRect(r() * 256, r() * 256, 6 + r() * 20, 3 + r() * 10); }
  ctx.fillStyle = '#2b6cb3';
  ctx.fillRect(40, 70, 56, 70); ctx.fillRect(160, 70, 56, 70);
  ctx.fillStyle = '#1b3f6a'; ctx.fillRect(48, 78, 40, 54); ctx.fillRect(168, 78, 40, 54);
  ctx.fillStyle = '#2b6cb3'; ctx.fillRect(104, 160, 48, 96);
  return toTex(c, true, false);
}

// Akarsu/gölet için normal haritası
export function waterNormal() {
  const S = 256, n = fbmTile(S, S, 91, 6, 4);
  return normalMap(n, S, S, 6);
}
// Topun altındaki yumuşak temas gölgesi
export function blobTexture() {
  const c = canvas(64, 64), ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
  g.addColorStop(0, 'rgba(0,0,0,0.55)'); g.addColorStop(0.5, 'rgba(0,0,0,0.25)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); return t;
}
