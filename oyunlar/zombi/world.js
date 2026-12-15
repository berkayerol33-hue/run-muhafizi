// Son Mevzi — ıslak, sisli gece; terk edilmiş karayolu benzin istasyonu. Her şey kodla kurulur (model/doku dosyası yok).
// Işık planı (fiziksel birimler): ay (soğuk, yönlü) + gökyüzü yarımküresi, sundurmada floresan çalışma ışığı (tek gölgeli ışık,
// bir tüpü arızalı, titrer), yolda sodyum lambalar (gerçek ışık yerine ucuz zemin havuzu + hacim konisi), marketin sıcak iç ışığı.
// Statik geometri malzemeye göre birleştirilir: çizim çağrısı az kalır.
import * as THREE from './three.module.js';
import * as T from './tex.js';

const V3 = THREE.Vector3;
export const ZONE = { r: 3.4, inner: 2.95 };
export const GAPS = [-68, 0, 68].map(d => d * Math.PI / 180); // barikat açıları (ön = -Z)
export const FOG = { color: 0x111720, density: 0.043 };

// ---------- küçük yardımcılar ----------
let _seed = 424242;
function rnd() { _seed |= 0; _seed = _seed + 0x6D2B79F5 | 0; let t = Math.imul(_seed ^ _seed >>> 15, 1 | _seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }
const R = (a, b) => a + rnd() * (b - a);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const sst = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function cnv(w, h = w) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function ctx(c) { return c.getContext('2d', { willReadFrequently: true }); }
function mkTex(c, srgb, rx = 1, ry = 1) {
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
}
// döşenebilir değer gürültüsü (0..1), Float32Array
function vnoise(size, cells, oct = 5, fall = 0.5) {
  const out = new Float32Array(size * size); let amp = 1, tot = 0;
  for (let o = 0; o < oct; o++) {
    const n = cells << o; if (n > size) break;
    const g = new Float32Array(n * n); for (let i = 0; i < g.length; i++) g[i] = rnd();
    const k = n / size;
    for (let y = 0; y < size; y++) {
      const fy = y * k, iy = fy | 0, ty = fy - iy, sy = ty * ty * (3 - 2 * ty), y0 = (iy % n) * n, y1 = ((iy + 1) % n) * n;
      for (let x = 0; x < size; x++) {
        const fx = x * k, ix = fx | 0, tx = fx - ix, sx = tx * tx * (3 - 2 * tx), x0 = ix % n, x1 = (ix + 1) % n;
        const a = g[y0 + x0] + (g[y0 + x1] - g[y0 + x0]) * sx, b = g[y1 + x0] + (g[y1 + x1] - g[y1 + x0]) * sx;
        out[y * size + x] += (a + (b - a) * sy) * amp;
      }
    }
    tot += amp; amp *= fall;
  }
  for (let i = 0; i < out.length; i++) out[i] /= tot;
  return out;
}
function nrmTex(h, w, hh, str, rx = 1, ry = 1) {
  const c = cnv(w, hh), g = ctx(c), id = g.createImageData(w, hh), d = id.data;
  for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
    const dx = (h[y * w + (x - 1 + w) % w] - h[y * w + (x + 1) % w]) * str, dy = (h[((y + 1) % hh) * w + x] - h[((y - 1 + hh) % hh) * w + x]) * str;
    const l = Math.hypot(dx, dy, 1), i = (y * w + x) * 4;
    d[i] = (dx / l * 0.5 + 0.5) * 255; d[i + 1] = (dy / l * 0.5 + 0.5) * 255; d[i + 2] = (1 / l * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  g.putImageData(id, 0, 0); return mkTex(c, false, rx, ry);
}
function grayTex(f, w, h, rx = 1, ry = 1) { const c = cnv(w, h), g = ctx(c), id = g.createImageData(w, h), d = id.data; for (let i = 0; i < w * h; i++) { const v = clamp(f[i], 0, 1) * 255; d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255; } g.putImageData(id, 0, 0); return mkTex(c, false, rx, ry); }

// ---------- prosedürel dokular (bu dosyaya özgü) ----------
// Eski, griye dönmüş kalas atlası: 4 satır (her biri bir kalas), uçlarda çiviler ve aşağı akan pas izi
function plankAtlas() {
  const W = 512, H = 512, c = cnv(W, H), g = ctx(c), id = g.createImageData(W, H), d = id.data, hgt = new Float32Array(W * H);
  const n1 = vnoise(W, 8, 5, 0.55), n2 = vnoise(W, 32, 3, 0.5);
  const bases = [[118, 106, 90], [104, 82, 60], [128, 116, 100], [92, 74, 56]];
  const nails = []; for (let r = 0; r < 4; r++) for (const x of [22 + R(-4, 4), 490 + R(-4, 4)]) for (const yy of [42, 86]) nails.push([x, r * 128 + yy + R(-6, 6)]);
  for (let y = 0; y < H; y++) {
    const r = y >> 7, ly = y & 127, b = bases[r], ph = r * 13.7;
    for (let x = 0; x < W; x++) {
      const i = y * W + x, w = n1[i];
      // yıllık halkalar: kalas boyunca uzayan, gürültüyle bükülen çizgiler
      const ring = (ly * 0.21 + w * 9 + ph + Math.sin(x * 0.011 + r) * 1.4) % 1;
      const grain = sst(0.0, 0.18, ring) * (1 - sst(0.55, 1.0, ring));
      let k = 0.72 + 0.22 * grain + (n2[i] - 0.5) * 0.25;
      const edge = Math.min(ly, 127 - ly), endd = Math.min(x, W - 1 - x);
      k *= 0.72 + 0.28 * sst(0, 9, edge); k *= 0.75 + 0.25 * sst(0, 14, endd); // kirli kenarlar, uç damarı
      let cr = b[0] * k, cg = b[1] * k, cb = b[2] * k, h = grain * 0.5 + n2[i] * 0.3 + sst(0, 6, edge) * 0.4;
      // ince çatlak
      if (Math.abs(((ly + w * 30 + r * 40) % 61) - 30) < 0.6 && n1[(i + 9000) % (W * H)] > 0.55) { cr *= 0.45; cg *= 0.45; cb *= 0.45; h -= 0.4; }
      d[i * 4] = cr; d[i * 4 + 1] = cg; d[i * 4 + 2] = cb; d[i * 4 + 3] = 255; hgt[i] = h;
    }
  }
  // çivi başları ve pas akıntısı
  for (const [nx, ny] of nails) {
    for (let y = Math.floor(ny - 6); y < ny + 46; y++) for (let x = Math.floor(nx - 7); x < nx + 7; x++) {
      if (x < 0 || x >= W || y < 0 || y >= H || (y >> 7) !== (ny >> 7)) continue;
      const i = y * W + x, dd = Math.hypot(x - nx, y - ny);
      if (dd < 4.2) { const s = 0.45 + 0.4 * (1 - dd / 4.2); d[i * 4] = 70 * s + 20; d[i * 4 + 1] = 62 * s + 14; d[i * 4 + 2] = 54 * s + 10; hgt[i] += 0.8 * (1 - dd / 4.2); }
      else if (y > ny + 3) { const a = (1 - (y - ny) / 46) * Math.exp(-Math.pow((x - nx) / (2.2 + (y - ny) * 0.06), 2)) * 0.75; d[i * 4] = d[i * 4] * (1 - a) + 96 * a; d[i * 4 + 1] = d[i * 4 + 1] * (1 - a) + 46 * a; d[i * 4 + 2] = d[i * 4 + 2] * (1 - a) + 22 * a; }
    }
  }
  g.putImageData(id, 0, 0);
  const t = mkTex(c, true); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  const n = nrmTex(hgt, W, H, 3); n.wrapS = n.wrapT = THREE.ClampToEdgeWrapping;
  return { map: t, normalMap: n };
}
// Islak beton: kir, yağ lekesi, ince çatlak; ıslak yerler parlak (düşük pürüzlülük)
function wetConcrete(size = 512, tone = 1) {
  const n = vnoise(size, 4, 6, 0.55), f = vnoise(size, 64, 2, 0.5), wet = vnoise(size, 3, 3, 0.5);
  const c = cnv(size), g = ctx(c), id = g.createImageData(size, size), d = id.data, rough = new Float32Array(size * size), h = new Float32Array(size * size);
  for (let i = 0; i < size * size; i++) {
    const w = sst(0.5, 0.62, wet[i]);
    let v = (78 + n[i] * 60 + (f[i] - 0.5) * 26) * tone * (1 - w * 0.35);
    d[i * 4] = v; d[i * 4 + 1] = v * 0.985; d[i * 4 + 2] = v * 0.95; d[i * 4 + 3] = 255;
    rough[i] = 0.92 - w * 0.6 - (n[i] - 0.5) * 0.1; h[i] = (n[i] * 0.6 + f[i] * 0.4) * (1 - w * 0.85);
  }
  g.putImageData(id, 0, 0);
  g.lineCap = 'round';
  for (let k = 0; k < 10; k++) { // çatlaklar
    let x = R(0, size), y = R(0, size), a = R(0, 6.28); g.beginPath(); g.moveTo(x, y);
    for (let s = 0; s < 30; s++) { a += R(-0.5, 0.5); x += Math.cos(a) * 7; y += Math.sin(a) * 7; g.lineTo(x, y); }
    g.strokeStyle = 'rgba(18,18,18,0.55)'; g.lineWidth = R(0.8, 1.8); g.stroke();
  }
  for (let k = 0; k < 7; k++) { // yağ / kir lekeleri
    const x = R(0, size), y = R(0, size), r = R(20, 70), gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(14,12,10,0.5)'); gr.addColorStop(0.7, 'rgba(14,12,10,0.25)'); gr.addColorStop(1, 'rgba(14,12,10,0)'); g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, r, r * R(0.5, 1), R(0, 3), 0, 7); g.fill();
  }
  return { map: mkTex(c, true), roughnessMap: grayTex(rough, size, size), normalMap: nrmTex(h, size, size, 1.2) };
}
// Yanmış araç sacı: kömürleşmiş siyah, pas, kül, kabarmış boya kalıntısı
function burntMetal(size = 512) {
  const n = vnoise(size, 6, 6, 0.55), r = vnoise(size, 3, 5, 0.6), f = vnoise(size, 64, 2, 0.5);
  const c = cnv(size), g = ctx(c), id = g.createImageData(size, size), d = id.data, rough = new Float32Array(size * size), h = new Float32Array(size * size);
  for (let i = 0; i < size * size; i++) {
    const rust = sst(0.45, 0.7, r[i]), ash = sst(0.62, 0.8, n[i]) * (1 - rust), paint = sst(0.72, 0.78, 1 - r[i]) * 0.8;
    let cr = 22 + f[i] * 14, cg = 20 + f[i] * 12, cb = 19 + f[i] * 10;
    cr += (118 - cr) * rust * (0.6 + n[i] * 0.5); cg += (56 - cg) * rust * (0.6 + n[i] * 0.5); cb += (28 - cb) * rust * (0.6 + n[i] * 0.4);
    cr += (120 - cr) * ash; cg += (116 - cg) * ash; cb += (110 - cb) * ash;
    cr += (96 - cr) * paint; cg += (34 - cg) * paint; cb += (28 - cb) * paint;
    d[i * 4] = cr; d[i * 4 + 1] = cg; d[i * 4 + 2] = cb; d[i * 4 + 3] = 255;
    rough[i] = 0.75 + rust * 0.2 + ash * 0.05 - paint * 0.2; h[i] = rust * 0.5 + f[i] * 0.5;
  }
  g.putImageData(id, 0, 0);
  return { map: mkTex(c, true, 0.6, 0.6), roughnessMap: grayTex(rough, size, size, 0.6, 0.6), normalMap: nrmTex(h, size, size, 3, 0.6, 0.6) };
}
// Galvaniz tel örgü (alfa ile)
function chainLink(size = 256) {
  const c = cnv(size), g = c.getContext('2d'); g.clearRect(0, 0, size, size);
  const step = size / 4; g.lineCap = 'round';
  for (let pass = 0; pass < 2; pass++) {
    g.strokeStyle = pass ? 'rgba(178,180,176,1)' : 'rgba(60,58,52,1)'; g.lineWidth = pass ? 2.2 : 3.6;
    for (let i = -size; i <= size * 2; i += step) {
      g.beginPath(); for (let y = 0; y <= size; y += 4) { const x = i + y + Math.sin(y / step * Math.PI * 2) * 2.2; y ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke();
      g.beginPath(); for (let y = 0; y <= size; y += 4) { const x = i - y + Math.sin(y / step * Math.PI * 2 + 1.6) * 2.2; y ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke();
    }
  }
  // pas lekeleri
  const id = g.getImageData(0, 0, size, size), d = id.data, n = vnoise(size, 4, 3, 0.5);
  for (let i = 0; i < size * size; i++) { const k = sst(0.55, 0.75, n[i]); d[i * 4] = d[i * 4] * (1 - k) + 112 * k; d[i * 4 + 1] = d[i * 4 + 1] * (1 - k) + 70 * k; d[i * 4 + 2] = d[i * 4 + 2] * (1 - k) + 44 * k; }
  g.putImageData(id, 0, 0);
  return mkTex(c, true);
}
// Yerdeki çöp atlası 4x4: buruşuk kâğıt, gazete, karton, kuru yaprak, fiş, naylon
function trashAtlas(size = 512) {
  const c = cnv(size), g = c.getContext('2d'), s = size / 4; g.clearRect(0, 0, size, size);
  for (let k = 0; k < 16; k++) {
    const cx = (k % 4) * s + s / 2, cy = (k >> 2) * s + s / 2, type = k % 6;
    g.save(); g.translate(cx, cy); g.rotate(R(0, 6.28));
    const pts = []; const nP = 9 + (rnd() * 5 | 0), rr = s * (type === 3 ? 0.26 : 0.38);
    for (let i = 0; i < nP; i++) { const a = i / nP * Math.PI * 2, r = rr * R(0.62, 1); pts.push([Math.cos(a) * r * (type === 4 ? 0.45 : 1), Math.sin(a) * r]); }
    g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath();
    const col = [['#b9b4a6', '#8d877a'], ['#a8a295', '#6f6a60'], ['#7b6248', '#5a4632'], ['#5d4a2c', '#3e301c'], ['#c9c4b8', '#9a958a'], ['#6f7a80', '#3f474c']][type];
    const gr = g.createLinearGradient(-rr, -rr, rr, rr); gr.addColorStop(0, col[0]); gr.addColorStop(1, col[1]); g.fillStyle = gr; g.fill();
    g.clip();
    if (type === 1 || type === 4) { g.fillStyle = 'rgba(40,40,40,0.45)'; for (let y = -rr; y < rr; y += 7) g.fillRect(-rr, y, rr * 2 * R(0.5, 1), 2.5); }
    for (let i = 0; i < 5; i++) { g.strokeStyle = `rgba(0,0,0,${R(0.15, 0.35)})`; g.lineWidth = R(1, 2); g.beginPath(); g.moveTo(R(-rr, rr), R(-rr, rr)); g.lineTo(R(-rr, rr), R(-rr, rr)); g.stroke(); } // kırışık
    const dg = g.createRadialGradient(0, 0, 0, 0, 0, rr); dg.addColorStop(0, 'rgba(0,0,0,0)'); dg.addColorStop(1, 'rgba(30,24,16,0.5)'); g.fillStyle = dg; g.fillRect(-rr, -rr, rr * 2, rr * 2); // ıslak, kirli kenar
    g.restore();
  }
  const t = mkTex(c, true); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
}
// Leke atlası 2x1: kurumuş kan sürüntüsü, yağ birikintisi
function stainAtlas() {
  const c = cnv(512, 256), g = c.getContext('2d'); g.clearRect(0, 0, 512, 256);
  // kan sürüntüsü (sürüklenme izi)
  for (let i = 0; i < 90; i++) { const t = i / 90, x = 40 + t * 180 + R(-14, 14), y = 128 + Math.sin(t * 3) * 14 + R(-22, 22), r = (1 - t * 0.6) * R(14, 34);
    const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(34,9,6,${0.32 - t * 0.2})`); gr.addColorStop(0.6, `rgba(34,9,6,${0.18 - t * 0.1})`); gr.addColorStop(1, 'rgba(34,9,6,0)'); g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, r * 1.4, r, 0, 0, 7); g.fill(); }
  for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(30,7,5,${R(0.3, 0.6)})`; g.beginPath(); g.arc(R(20, 240), R(60, 200), R(0.8, 3.5), 0, 7); g.fill(); }
  // yağ birikintisi
  for (let i = 0; i < 12; i++) { const x = 384 + R(-50, 50), y = 128 + R(-45, 45), r = R(25, 60), gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(8,8,10,0.55)'); gr.addColorStop(1, 'rgba(8,8,10,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
  const t = mkTex(c, true); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
}
function glowTex(size = 128) {
  const c = cnv(size), g = c.getContext('2d'), gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.55)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.14)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, size, size); const t = new THREE.CanvasTexture(c); return t;
}
// Sundurma tavanı: oluklu sac, lekeler; ışık panellerinin çevresine yansıyan ışık (emissive) ayrı haritada
function canopyTex(panels) {
  const W = 512, H = 512, n = vnoise(W, 4, 5, 0.55);
  const c = cnv(W, H), g = ctx(c), id = g.createImageData(W, H), d = id.data, h = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, rib = Math.pow(Math.abs(Math.sin(x / W * Math.PI * 48)), 0.6), stain = sst(0.58, 0.75, n[i]);
    const v = (70 + rib * 18 + n[i] * 30) * (1 - stain * 0.45);
    d[i * 4] = v; d[i * 4 + 1] = v * 0.97; d[i * 4 + 2] = v * 0.92; d[i * 4 + 3] = 255; h[i] = rib;
  }
  g.putImageData(id, 0, 0);
  const e = cnv(256), eg = e.getContext('2d'); eg.fillStyle = '#000'; eg.fillRect(0, 0, 256, 256);
  for (const [u, v, k] of panels) { const x = u * 256, y = (1 - v) * 256, r = 70 * k; const gr = eg.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(255,255,255,${0.85 * k})`); gr.addColorStop(0.35, `rgba(255,255,255,${0.32 * k})`); gr.addColorStop(1, 'rgba(255,255,255,0)'); eg.fillStyle = gr; eg.fillRect(0, 0, 256, 256); }
  const et = new THREE.CanvasTexture(e); et.colorSpace = THREE.SRGBColorSpace;
  return { map: mkTex(c, true), normalMap: nrmTex(h, W, H, 2), emissiveMap: et };
}
// Ufuk sisi halkası için yumuşak, dikeyde sönen gürültü
function mistTex() {
  const W = 256, H = 64, n = vnoise(W, 4, 4, 0.55), c = cnv(W, H), g = ctx(c), id = g.createImageData(W, H), d = id.data;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, v = n[(y * 4 % W) * W + x], fy = y / (H - 1); // 0 üst, 1 alt
    const a = sst(0.25, 0.75, v) * sst(0.0, 0.7, fy) * (1 - sst(0.93, 1.0, fy) * 0.3);
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 255; d[i * 4 + 3] = a * 255;
  }
  g.putImageData(id, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping; t.repeat.set(4, 1); return t;
}

// ---------- geometri birleştirici ----------
const _v = new V3(), _nm = new THREE.Matrix3(), _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s3 = new V3();
class Merger {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.i = []; this.nv = 0; this.col = false; }
  add(geo, m, color = null, uvRect = null) {
    const P = geo.attributes.position, N = geo.attributes.normal, U = geo.attributes.uv, C = geo.attributes.color; _nm.getNormalMatrix(m);
    if (color || C) this.col = true;
    for (let k = 0; k < P.count; k++) {
      _v.fromBufferAttribute(P, k).applyMatrix4(m); this.p.push(_v.x, _v.y, _v.z);
      if (N) { _v.fromBufferAttribute(N, k).applyMatrix3(_nm).normalize(); this.n.push(_v.x, _v.y, _v.z); } else this.n.push(0, 1, 0);
      let uu = U ? U.getX(k) : 0, vv = U ? U.getY(k) : 0; if (uvRect) { uu = uvRect[0] + uu * (uvRect[2] - uvRect[0]); vv = uvRect[1] + vv * (uvRect[3] - uvRect[1]); } this.u.push(uu, vv);
      if (C) this.c.push(C.getX(k), C.getY(k), C.getZ(k)); else if (color) this.c.push(color.r, color.g, color.b); else this.c.push(1, 1, 1);
    }
    if (geo.index) for (let k = 0; k < geo.index.count; k++) this.i.push(geo.index.array[k] + this.nv); else for (let k = 0; k < P.count; k++) this.i.push(k + this.nv);
    this.nv += P.count; return this;
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    if (this.col) g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.nv > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1));
    g.computeBoundingSphere(); g.computeBoundingBox(); return g;
  }
}
function mtx(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) { return _m4.compose(_s3.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), new V3(sx, sy, sz)).clone(); }

// Statik sahne parçalarını malzeme + gölge bayrağına göre tek ağ olarak birleştir
function mergeStatic(root) {
  root.updateMatrixWorld(true);
  const groups = new Map(), all = [];
  root.traverse(o => { if (o.isMesh && !o.isInstancedMesh && !o.userData.noMerge && !Array.isArray(o.material)) all.push(o); });
  for (const o of all) { const k = o.material.id + '|' + o.castShadow + '|' + o.receiveShadow + '|' + (o.renderOrder || 0); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(o); }
  let merged = 0;
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const mg = new Merger(); for (const o of list) mg.add(o.geometry, o.matrixWorld);
    const m = new THREE.Mesh(mg.build(), list[0].material); m.castShadow = list[0].castShadow; m.receiveShadow = list[0].receiveShadow; m.renderOrder = list[0].renderOrder;
    for (const o of list) { o.parent.remove(o); o.geometry.dispose(); }
    root.add(m); merged += list.length;
  }
  return merged;
}

// ---------- ortam haritası (yansımalar, ıslak zemin) ----------
export function buildEnv(renderer) {
  const es = new THREE.Scene();
  const sky = new THREE.Mesh(new THREE.SphereGeometry(50, 24, 12), new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: {}, vertexShader: 'varying vec3 v; void main(){ v=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec3 v; void main(){ float h=v.y; vec3 c=mix(vec3(0.045,0.055,0.075),vec3(0.008,0.011,0.022),smoothstep(0.,0.6,h));
      c=mix(c,vec3(0.012,0.011,0.01),smoothstep(0.,-0.25,h));
      vec3 md=normalize(vec3(-0.45,0.42,-0.78)); c+=vec3(0.35,0.4,0.5)*pow(max(dot(v,md),0.),60.)+vec3(2.5)*smoothstep(0.9990,0.9995,dot(v,md));
      gl_FragColor=vec4(c,1.); }` }));
  es.add(sky);
  // sundurma floresanları (tavandan), sodyum lambalar (ön), market vitrini (arka)
  const fl = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 2.8, 3.0) });
  for (let i = 0; i < 6; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.06, 0.35), fl); b.position.set(-4 + (i % 3) * 4, 4.4, i < 3 ? -3.4 : 1.6); es.add(b); }
  const under = new THREE.Mesh(new THREE.PlaneGeometry(15, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.05, 0.05, 0.05) })); under.rotation.x = Math.PI / 2; under.position.set(0, 4.5, -0.6); es.add(under);
  const na = new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 2.6, 0.7) });
  for (const [x, z] of [[-16, -12.1], [16, -12.1], [0, -23.1]]) { const s = new THREE.Mesh(new THREE.SphereGeometry(0.45, 8, 6), na); s.position.set(x, 6.85, z); es.add(s); }
  const pool = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.25, 0.12, 0.04) });
  for (const [x, z] of [[-16, -12.5], [16, -12.5], [0, -22]]) { const p = new THREE.Mesh(new THREE.CircleGeometry(5, 16), pool); p.rotation.x = -Math.PI / 2; p.position.set(x, 0.02, z); es.add(p); }
  const wm = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.3, 0.95, 0.55) });
  const w = new THREE.Mesh(new THREE.BoxGeometry(10, 2, 0.2), wm); w.position.set(0, 1.6, 6.5); es.add(w);
  const pm = new THREE.PMREMGenerator(renderer); const rt = pm.fromScene(es, 0.02); pm.dispose();
  return rt.texture;
}

export function buildWorld(scene, opt = {}) {
  const perf = !!opt.perf, t0 = performance.now();
  const W = { colliders: [], barricades: [], flick: [], lights: {}, updaters: [], stats: {} };
  const addBox = (min, max, mat = 'metal') => W.colliders.push({ min: new V3(...min), max: new V3(...max), mat });
  const st = new THREE.Group(); st.name = 'static'; scene.add(st); // birleştirilecek statik kök
  const add = (...o) => { st.add(...o); return o[0]; };
  const std = o => new THREE.MeshStandardMaterial(o);
  const mesh = (geo, mat, x = 0, y = 0, z = 0, cast = true, recv = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = recv; return m; };
  const uvScale = (g, sx, sy) => { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * sx, uv.getY(i) * sy); return g; };
  const rep = (t, x, y) => { const c = t.clone(); c.repeat.set(x, y); c.needsUpdate = true; return c; };
  const repSet = (set, x, y) => { const o = {}; for (const k in set) o[k] = rep(set[k], x, y); return o; };

  // ---- sis: uzak kenarı yutar; gökyüzünün ufku sis rengiyle aynı ----
  scene.fog = new THREE.FogExp2(FOG.color, perf ? FOG.density * 1.1 : FOG.density);
  scene.background = new THREE.Color(FOG.color);
  const fogLin = scene.fog.color; // doğrusal renk (three dönüştürür)

  // ---- dokular ----
  const asp = T.asphalt(1024), conc = T.concrete(512), concD = T.concrete(512, 0.75), wd = T.wood(512, 0.8), drt = T.dirt(512), rd = T.road(512), bur = T.burlap(256);
  const rustR = T.rustMetal(512, [118, 28, 22]), rustB = T.rustMetal(512, [40, 66, 90]), rustW = T.rustMetal(512, [190, 186, 176]), rustG = T.rustMetal(512, [70, 78, 60]);
  const tP = performance.now();
  const plank = plankAtlas(), wetC = wetConcrete(512, 1), burnt = burntMetal(512), link = chainLink(256), trashT = trashAtlas(512), stainT = stainAtlas(), glow = glowTex(128), mist = mistTex();
  W.stats.ownTexMs = +(performance.now() - tP).toFixed(1);

  // ortak malzemeler (az malzeme = az çizim çağrısı)
  const housM = std({ color: 0x343537, roughness: 0.5, metalness: 0.7 });
  const tireM = std({ color: 0x121212, roughness: 0.9 });
  const pumpRed = std({ ...rustR, roughness: 0.55, metalness: 0.3 });
  // ---- gökyüzü: bulutlu ay, ufukta sis rengine eriyen, tonemap'li ----
  const skyMat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { t: { value: 0 }, fogC: { value: fogLin } },
    vertexShader: 'varying vec3 v; void main(){ v=normalize(position); vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position=p.xyww; }',
    fragmentShader: `varying vec3 v; uniform float t; uniform vec3 fogC;
      float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
      float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*n(p); p*=2.03; a*=.5; } return s; }
      void main(){
        float y=v.y; vec3 top=vec3(0.0015,0.0022,0.0050);
        vec3 c=mix(fogC*1.9,top,smoothstep(0.03,0.42,y));
        vec2 sp=v.xz/(y+0.22)*2.2;
        float cl=fbm(sp*0.55+vec2(t*0.006,t*0.002));
        vec3 md=normalize(vec3(-0.45,0.42,-0.78)); float m=max(dot(v,md),0.);
        float glow=pow(m,90.)*0.6+pow(m,12.)*0.06;
        vec3 cloudC=vec3(0.010,0.012,0.017)+vec3(0.09,0.10,0.12)*glow*3.;
        float cov=smoothstep(0.42,0.78,cl)*smoothstep(0.0,0.2,y);
        float st=step(0.9975,h(floor(v.xz*vec2(420.)/(y+0.4))))*smoothstep(0.15,0.5,y)*(1.-cov);
        c+=vec3(st*0.25);
        c+=vec3(0.75,0.8,0.9)*smoothstep(0.99935,0.9996,m)*(0.8+0.2*n(v.xy*90.))*(1.-cov*0.85);
        c+=vec3(0.06,0.07,0.1)*glow*(1.-cov*0.5);
        c=mix(c,cloudC,cov*0.85);
        c=mix(c,fogC,smoothstep(0.045,0.0,y));
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
  const skyM = new THREE.Mesh(new THREE.SphereGeometry(180, 32, 16), skyMat); skyM.frustumCulled = false; skyM.renderOrder = -1; skyM.userData.noMerge = true; scene.add(skyM);
  W.updaters.push(dt => { skyMat.uniforms.t.value += dt; });

  // ---- zemin ----
  const dirtM = std({ ...repSet(drt, 60, 60), roughness: 0.97, color: 0x6f675a });
  const ground = mesh(new THREE.PlaneGeometry(400, 400), dirtM, 0, -0.02, 0, false, true); ground.rotation.x = -Math.PI / 2; add(ground);
  const padM = std({ ...repSet(asp, 6, 5), roughness: 1, color: 0xb8b8b8, envMapIntensity: 1.6 });
  const pad = mesh(new THREE.PlaneGeometry(40, 30), padM, 0, 0, 1, false, true); pad.rotation.x = -Math.PI / 2; add(pad);
  const roadM = std({ ...repSet(rd, 25, 1), roughness: 1, color: 0xb0b0b0, envMapIntensity: 1.6 });
  const roadG = new THREE.PlaneGeometry(300, 10); const ruv = roadG.attributes.uv; for (let i = 0; i < ruv.count; i++) ruv.setXY(i, ruv.getY(i), ruv.getX(i));
  for (const k of ['map', 'normalMap', 'roughnessMap']) roadM[k].repeat.set(1, 30);
  const road = mesh(roadG, roadM, 0, 0.004, -19, false, true); road.rotation.x = -Math.PI / 2; add(road);
  // kaldırım bordürü (yol kenarı)
  const concM = std({ ...conc, color: 0x9e9a92, roughness: 0.9 });
  for (const z of [-13.85, -24.15]) add(mesh(uvScale(new THREE.BoxGeometry(300, 0.14, 0.3), 30, 0.3), concM, 0, 0.07, z, false, true));
  // mevzinin ıslak beton zemini
  const slabM = std({ ...repSet(wetC, 2.5, 2.5), roughness: 1, color: 0x7e7a74, envMapIntensity: 1.0 });
  const slab = mesh(new THREE.CylinderGeometry(ZONE.r + 0.25, ZONE.r + 0.32, 0.06, 48), slabM, 0, 0.01, 0, false, true); add(slab);

  // ---- su birikintileri: koyu, aynalı, hafif dalgacıklı (ortam haritasını yansıtır) ----
  const ripN = vnoise(128, 16, 3, 0.5), ripT = nrmTex(ripN, 128, 128, 0.8, 3, 3);
  const pudM = std({ color: 0x0d0f11, roughness: 0.07, metalness: 0.0, envMapIntensity: 2.4, normalMap: ripT, normalScale: new THREE.Vector2(0.07, 0.07), transparent: true, opacity: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  { const mg = new Merger();
    const spots = [[-1.8, -6.5, 1.3], [2.6, -8.8, 1.7], [-4.2, -10.5, 2.1], [6.5, -5.0, 1.2], [-7.5, -1.5, 1.4], [0.8, -15.5, 2.4], [-6, -17.8, 1.8], [8.5, -20.2, 2.2], [-12.5, -9, 1.6], [3.2, 6.2, 1.2], [-1.9, 1.6, 0.5], [11, 1, 1.5], [-3, -21.5, 1.4]];
    for (const [x, z, r] of spots) {
      const shp = new THREE.Shape(), nP = 22, ph = R(0, 6), ax = R(0.6, 1.0);
      for (let i = 0; i < nP; i++) { const a = i / nP * Math.PI * 2, rr = r * (0.75 + 0.18 * Math.sin(a * 3 + ph) + 0.1 * Math.sin(a * 5 + ph * 2)); const px = Math.cos(a) * rr, py = Math.sin(a) * rr * ax; i ? shp.lineTo(px, py) : shp.moveTo(px, py); }
      const g = new THREE.ShapeGeometry(shp); const uv = g.attributes.uv, P = g.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, P.getX(i) * 0.5, P.getY(i) * 0.5);
      mg.add(g, mtx(x, Math.hypot(x, z) < ZONE.r + 0.3 ? 0.042 : 0.008, z, -Math.PI / 2, 0, R(0, 6)));
    }
    const pm = new THREE.Mesh(mg.build(), pudM); pm.receiveShadow = true; pm.renderOrder = 1; pm.userData.noMerge = true; scene.add(pm); }

  // ---- lekeler: kurumuş kan sürüntüsü (barikatların içinde), yağ ----
  { const mg = new Merger(), sM = std({ map: stainT, transparent: true, depthWrite: false, roughness: 0.45, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    const q = new THREE.PlaneGeometry(1, 0.5);
    GAPS.forEach(a => { const r = ZONE.r - 0.9; mg.add(q, mtx(Math.sin(a) * r, 0.045, -Math.cos(a) * r, -Math.PI / 2, 0, -a + Math.PI / 2 + R(-0.3, 0.3), R(1.1, 1.6)), null, [0, 0, 0.5, 1]); });
    for (const [x, z, s] of [[-5.6, 1.6, 2.2], [5.4, -2.8, 1.8], [-2.5, -12, 2.6], [9, -16, 3], [-14, -19, 2.5]]) mg.add(q, mtx(x, 0.009, z, -Math.PI / 2, 0, R(0, 6), s), null, [0.5, 0, 1, 1]);
    const sm = new THREE.Mesh(mg.build(), sM); sm.receiveShadow = true; sm.renderOrder = 1; sm.userData.noMerge = true; scene.add(sm); }

  // ---- kum torbası mevzi halkası (tek çizim; torba başına renk farkı) ----
  // yastık biçimli torba: kenarları incelen, ortası şişkin, uçları büzülmüş
  const bagGeo = new THREE.BoxGeometry(0.54, 0.17, 0.3, 7, 1, 4);
  { const P = bagGeo.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), u = x / 0.27, w = z / 0.15;
      const f = Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(u), 4))) * Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(w), 3)));
      P.setY(i, y * (0.18 + 0.82 * f) + (y < 0 ? 0.012 * f : 0) - 0.01); P.setZ(i, z * (1 - 0.22 * Math.pow(Math.abs(u), 3)) * (1 + 0.06 * f)); P.setX(i, x * (1 - 0.06 * w * w)); }
    bagGeo.computeVertexNormals(); }
  const bagMat = std({ ...repSet(bur, 1, 1), roughness: 1, color: 0x8c8370 });
  const bags = []; const gapHalf = 0.62 / ZONE.r + 0.02;
  for (let layer = 0; layer < 6; layer++) {
    const n = Math.round(2 * Math.PI * ZONE.r / 0.5), off = layer % 2 ? 0.5 / n * Math.PI : 0;
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2 + off - Math.PI; let skip = false;
      for (const g of GAPS) { let d = a - g; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; if (Math.abs(d) < gapHalf + 0.05) skip = true; }
      if (skip) continue;
      const r = ZONE.r + (layer % 2) * 0.03 - layer * 0.025;
      bags.push([Math.sin(a) * r, 0.085 + layer * 0.155, -Math.cos(a) * r, a, layer]);
    }
  }
  const bagI = new THREE.InstancedMesh(bagGeo, bagMat, bags.length); const dm = new THREE.Object3D(), bc = new THREE.Color();
  bags.forEach((b, i) => {
    dm.position.set(b[0], b[1], b[2]); dm.rotation.set(R(-0.06, 0.06), -b[3] + R(-0.08, 0.08), R(-0.04, 0.04)); const s = R(0.93, 1.07); dm.scale.set(s, R(0.95, 1.05), s); dm.updateMatrix(); bagI.setMatrixAt(i, dm.matrix);
    const wet = b[4] === 0 ? R(0.7, 0.82) : 1, v = R(0.8, 1.08) * wet; bc.setRGB(v * R(0.97, 1.03), v, v * R(0.92, 1.0)); bagI.setColorAt(i, bc);
  });
  bagI.castShadow = false; bagI.receiveShadow = true; scene.add(bagI);
  W.bagTopY = 0.09 + 5 * 0.155 + 0.1;

  // ---- barikatlar (kalas atlası: kalas başına farklı satır, çiviler dokuda) ----
  const plankMat = std({ ...plank, roughness: 0.9, color: 0xa69d90 });
  const postMat = std({ ...repSet(wd, 0.3, 1), roughness: 0.92, color: 0x7d6a56 });
  const debris = new Merger();
  GAPS.forEach((ang, gi) => {
    const dir = new V3(Math.sin(ang), 0, -Math.cos(ang)), c = dir.clone().multiplyScalar(ZONE.r);
    const grp = new THREE.Group(); grp.position.copy(c); grp.rotation.y = -ang; scene.add(grp);
    for (const s of [-1, 1]) { const p = mesh(new THREE.BoxGeometry(0.12, 1.55, 0.12), postMat, 0, 0.775, 0); p.position.copy(c).addScaledVector(new V3(Math.cos(ang), 0, Math.sin(ang)), s * 0.72); p.position.y = 0.775; p.rotation.y = -ang + R(-0.05, 0.05); add(p); }
    const planks = [];
    for (let k = 0; k < 6; k++) {
      const geo = new THREE.BoxGeometry(1.55, 0.15, 0.035), row = (gi * 6 + k) % 4, uv = geo.attributes.uv, u0 = R(0, 0.06);
      for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * 0.94, (row + 0.04 + uv.getY(i) * 0.92) / 4);
      const pm = mesh(geo, plankMat, 0, 0, 0, false, true);
      const rest = { y: 0.28 + k * 0.2, rz: (k % 2 ? 1 : -1) * (0.06 + Math.random() * 0.1), z: -0.08 - (k % 2) * 0.02 };
      pm.position.set(0, rest.y, rest.z); pm.rotation.z = rest.rz;
      grp.add(pm); planks.push({ mesh: pm, rest, on: true, fly: null });
    }
    grp.updateMatrixWorld(true);
    W.barricades.push({ i: gi, ang, dir, center: c, group: grp, planks, outside: c.clone().addScaledVector(dir, 0.75), inside: c.clone().addScaledVector(dir, -0.7), queue: [] });
    // dışarıda kırık kalas parçaları, kıymıklar
    for (let k = 0; k < 5; k++) {
      const len = R(0.15, 0.6), g = new THREE.BoxGeometry(len, 0.03, R(0.06, 0.14)), row = rnd() * 4 | 0, u0 = R(0, 0.6);
      const d = R(0.8, 2.2), lat = R(-0.9, 0.9), x = c.x + dir.x * d - dir.z * lat, z = c.z + dir.z * d + dir.x * lat;
      debris.add(g, mtx(x, 0.02, z, R(-0.1, 0.1), R(0, 6), R(-0.08, 0.08)), null, [u0, row / 4, u0 + len / 1.6, (row + 1) / 4]);
    }
  });
  { const dmsh = new THREE.Mesh(debris.build(), plankMat); dmsh.receiveShadow = true; dmsh.castShadow = true; add(dmsh); }

  // ---- sundurma (kanopi) ----
  const roofM = std({ ...repSet(rustW, 4, 3), roughness: 0.7, metalness: 0.4, color: 0xc8c8c4 });
  add(mesh(new THREE.BoxGeometry(15, 0.55, 12), roofM, 0, 4.75, -0.6, false, true));
  const PAN = []; for (let i = 0; i < 6; i++) PAN.push([-4 + (i % 3) * 4, i < 3 ? -3.4 : 1.6]);
  const cTex = canopyTex(PAN.map(([x, z], i) => [(x + 7.3) / 14.6, (z + 0.6 + 5.8) / 11.6, i === 4 ? 0.6 : 1]));
  const underM = std({ map: cTex.map, normalMap: cTex.normalMap, emissive: 0xdde6f0, emissiveMap: cTex.emissiveMap, emissiveIntensity: 0.55, roughness: 0.75, metalness: 0.3 });
  const under = mesh(new THREE.PlaneGeometry(14.6, 11.6), underM, 0, 4.47, -0.6, false, false); under.rotation.x = Math.PI / 2; add(under);
  // tavan kirişleri
  for (const x of [-5.6, 0, 5.6]) add(mesh(new THREE.BoxGeometry(0.18, 0.28, 11.6), housM, x, 4.33, -0.6, false, false));
  addBox([-7.5, 4.45, -6.6], [7.5, 5.1, 5.4], 'metal');
  // kenar şeridi + tabela
  const bandT = T.signTex(2048, 128, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#a4241b'); gr.addColorStop(1, '#6c140f'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = '#e3ddd2'; g.fillRect(0, h * 0.78, w, h * 0.08);
    g.font = '900 78px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#efe6da';
    g.fillText('YOLCU  PETROL', w * 0.5, h * 0.42);
    g.fillStyle = 'rgba(0,0,0,0.4)'; for (let i = 0; i < 60; i++) g.fillRect(Math.random() * w, Math.random() * h, 20 + Math.random() * 80, 2 + Math.random() * 6);
    for (let i = 0; i < 30; i++) { const x = Math.random() * w, gg = g.createLinearGradient(x, 0, x, h); gg.addColorStop(0, 'rgba(30,20,10,0)'); gg.addColorStop(1, 'rgba(30,20,10,0.5)'); g.fillStyle = gg; g.fillRect(x, 0, 3 + Math.random() * 8, h); }
  });
  const bandM = std({ map: bandT, emissive: 0xffffff, emissiveMap: bandT, emissiveIntensity: 0.12, roughness: 0.6 });
  const band = mesh(new THREE.BoxGeometry(15.05, 0.6, 0.02), bandM, 0, 4.75, -6.61, false, false); add(band);
  const band2 = band.clone(); band2.position.z = 5.41; band2.rotation.y = Math.PI; add(band2);
  // floresan armatürleri: gövde + difüzör; biri arızalı (ayrı malzeme, titrer)
  const panelM = std({ color: 0x111111, emissive: 0xe9f1ff, emissiveIntensity: 2.4 });
  const badM = panelM.clone();
  PAN.forEach(([x, z], i) => { add(mesh(new THREE.BoxGeometry(1.7, 0.08, 0.42), housM, x, 4.49, z, false, false)); add(mesh(new THREE.BoxGeometry(1.6, 0.03, 0.34), i === 4 ? badM : panelM, x, 4.44, z, false, false)); });
  W.panelM = panelM;
  // kolonlar
  const colM = std({ ...repSet(rustW, 1.5, 5), roughness: 0.6, metalness: 0.5, color: 0xb6b7b6 });
  for (const x of [-5.6, 5.6]) for (const z of [-4.6, 2.6]) {
    add(mesh(new THREE.BoxGeometry(0.42, 4.5, 0.42), colM, x, 2.25, z));
    add(mesh(new THREE.BoxGeometry(0.44, 0.8, 0.44), pumpRed, x, 0.4, z));
    addBox([x - 0.21, 0, z - 0.21], [x + 0.21, 4.5, z + 0.21]);
  }
  // pompa adaları
  const pumpBody = std({ ...repSet(rustW, 1.6, 1.6), color: 0xc4c3be, roughness: 0.55, metalness: 0.3 });
  const screenT = T.signTex(128, 64, (g, w, h) => { g.fillStyle = '#071209'; g.fillRect(0, 0, w, h); g.fillStyle = '#2c5'; g.font = '700 22px monospace'; g.fillText('0.000', 10, 28); g.fillStyle = '#163'; g.fillText('--,--', 10, 54); });
  const screenM = std({ color: 0x000000, emissive: 0xffffff, emissiveMap: screenT, emissiveIntensity: 0.45, roughness: 0.15 });
  for (const x of [-5.6, 5.6]) {
    add(mesh(uvScale(new THREE.BoxGeometry(1.1, 0.22, 6.4), 1, 2), concM, x, 0.11, -1.0));
    addBox([x - 0.55, 0, -4.2], [x + 0.55, 0.22, 2.2], 'conc');
    for (const z of [-2.4, 0.4]) {
      const p = new THREE.Group(); p.position.set(x, 0.22, z); add(p);
      p.add(mesh(new THREE.BoxGeometry(0.6, 1.6, 0.9), pumpBody, 0, 0.8, 0)); p.add(mesh(new THREE.BoxGeometry(0.64, 0.35, 0.94), pumpRed, 0, 1.75, 0));
      p.add(mesh(new THREE.BoxGeometry(0.66, 0.08, 0.96), housM, 0, 0.04, 0));
      for (const s of [-1, 1]) { const sc = mesh(new THREE.PlaneGeometry(0.4, 0.22), screenM, s * 0.305, 1.3, 0, false, false); sc.rotation.y = s * Math.PI / 2; p.add(sc);
        const nz = mesh(new THREE.BoxGeometry(0.06, 0.22, 0.08), housM, s * 0.33, 0.95, 0.3); p.add(nz); }
      const hose = mesh(new THREE.TorusGeometry(0.3, 0.018, 6, 16, Math.PI * 1.2), tireM, (x > 0 ? -1 : 1) * 0.33, 0.6, 0.2); hose.rotation.y = Math.PI / 2; p.add(hose);
      addBox([x - 0.32, 0.2, z - 0.47], [x + 0.32, 2.1, z + 0.47]);
    }
  }

  // ---- market binası (arka) ----
  const wallM = std({ ...repSet(concD, 4, 1.5), roughness: 0.92, color: 0x99938a });
  const shop = new THREE.Group(); shop.position.set(0, 0, 9.5); add(shop);
  shop.add(mesh(new THREE.BoxGeometry(16, 3.8, 6), wallM, 0, 1.9, 0));
  shop.add(mesh(new THREE.BoxGeometry(16.3, 0.25, 6.3), housM, 0, 3.9, 0));
  shop.add(mesh(new THREE.BoxGeometry(16.05, 0.55, 6.05), std({ ...repSet(concD, 4, 0.2), color: 0x5a5650, roughness: 0.95 }), 0, 0.27, 0));
  addBox([-8, 0, 6.5], [8, 3.8, 12.5], 'conc');
  const winT = T.signTex(512, 256, (g, w, h) => { // içi loş market rafları
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#5a4a2c'); gr.addColorStop(1, '#2a2116'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 5; i++) { const x = 30 + i * 100; g.fillStyle = '#1c160e'; g.fillRect(x, 60, 70, 190); for (let s = 0; s < 5; s++) { g.fillStyle = '#3b2f1c'; g.fillRect(x, 80 + s * 34, 70, 4); for (let k = 0; k < 6; k++) { if (Math.random() < 0.35) continue; g.fillStyle = `hsl(${Math.random() * 360},25%,${16 + Math.random() * 18}%)`; g.fillRect(x + 3 + k * 11, 62 + s * 34 + Math.random() * 4, 9, 16); } } }
    g.fillStyle = 'rgba(255,240,200,0.10)'; g.fillRect(0, 0, w, 30);
    g.fillStyle = 'rgba(60,50,40,0.35)'; for (let i = 0; i < 40; i++) g.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 3, 20 + Math.random() * 60); // kir akıntısı
    g.strokeStyle = 'rgba(255,255,255,0.22)'; g.lineWidth = 1.5; for (let i = 0; i < 5; i++) { const x = Math.random() * w, y = Math.random() * h; for (let k = 0; k < 7; k++) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + (Math.random() - 0.5) * 220, y + (Math.random() - 0.5) * 160); g.stroke(); } } // çatlak cam
  });
  const winM = std({ map: winT, emissive: 0xffffff, emissiveMap: winT, emissiveIntensity: 0.5, roughness: 0.08, metalness: 0.1, envMapIntensity: 1.5 });
  for (const x of [-5, 5]) { const wnd = mesh(new THREE.PlaneGeometry(4.5, 2.1), winM, x, 1.55, -3.02, false, false); wnd.rotation.y = Math.PI; shop.add(wnd); shop.add(mesh(new THREE.BoxGeometry(4.7, 0.1, 0.12), housM, x, 0.45, -3.02)); shop.add(mesh(new THREE.BoxGeometry(4.7, 0.1, 0.12), housM, x, 2.62, -3.02)); }
  // sağ vitrinin yarısına inmiş kepenk
  const shutT = T.signTex(256, 256, (g, w, h) => { for (let y = 0; y < h; y += 8) { const v = 120 + Math.random() * 20; g.fillStyle = `rgb(${v},${v},${v - 6})`; g.fillRect(0, y, w, 6); g.fillStyle = 'rgb(60,60,58)'; g.fillRect(0, y + 6, w, 2); } g.fillStyle = 'rgba(90,50,30,0.35)'; for (let i = 0; i < 50; i++) g.fillRect(Math.random() * w, Math.random() * h, 3 + Math.random() * 20, 2 + Math.random() * 30); });
  const shut = mesh(new THREE.PlaneGeometry(4.6, 1.15), std({ map: shutT, roughness: 0.55, metalness: 0.6, color: 0xb0b0b0 }), 5, 2.04, -3.06, false, false); shut.rotation.y = Math.PI; shop.add(shut);
  shop.add(mesh(new THREE.BoxGeometry(4.8, 0.28, 0.3), housM, 5, 2.75, -3.1));
  shop.add(mesh(new THREE.BoxGeometry(1.8, 2.4, 0.1), housM, 0, 1.2, -3.01));
  shop.add(mesh(new THREE.BoxGeometry(1.2, 0.7, 0.6), pumpBody, -6.5, 4.4, 1)); // klima
  const mT = T.signTex(1024, 192, (g, w, h) => { g.fillStyle = '#101418'; g.fillRect(0, 0, w, h); g.font = '900 120px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const s = 'MARKET 24'; let x = w / 2 - g.measureText(s).width / 2; g.textAlign = 'left';
    for (const ch of s) { g.fillStyle = ch === 'K' || ch === '4' ? '#3a2a20' : '#ffcf7a'; g.fillText(ch, x, h / 2 + 6); x += g.measureText(ch).width; } });
  const mM = std({ map: mT, emissive: 0xffffff, emissiveMap: mT, emissiveIntensity: 0.9 });
  const ms = mesh(new THREE.PlaneGeometry(6, 1.1), mM, 0, 3.25, -3.04, false, false); ms.rotation.y = Math.PI; shop.add(ms);
  W.flick.push({ m: mM, base: 0.9 }, { m: winM, base: 0.5 });
  // çöp konteyneri
  const dumpM = std({ ...repSet(rustG, 1, 1), roughness: 0.7, metalness: 0.4 });
  add(mesh(new THREE.BoxGeometry(1.9, 1.15, 1.1), dumpM, -9.6, 0.62, 7.2)); { const lid = mesh(new THREE.BoxGeometry(1.95, 0.06, 1.2), dumpM, -9.6, 1.32, 7.0); lid.rotation.x = -0.35; add(lid); }
  addBox([-10.55, 0, 6.65], [-8.65, 1.3, 7.75]);
  // palet yığını ve sandıklar (kalas atlasından)
  { const pal = (x, z, ry, n) => { for (let k = 0; k < n; k++) { const y = 0.075 + k * 0.145; for (let s = -2; s <= 2; s++) { const g = new THREE.BoxGeometry(1.2, 0.02, 0.1); add(mesh(g, plankMat, x + Math.sin(ry) * s * 0.24, y + 0.06, z + Math.cos(ry) * s * 0.24)).rotation.y = ry; } for (const s of [-1, 0, 1]) { const g = new THREE.BoxGeometry(0.1, 0.1, 1.0); const m = add(mesh(g, postMat, x + Math.cos(ry) * s * 0.5, y, z - Math.sin(ry) * s * 0.5)); m.rotation.y = ry; } } };
    pal(7.4, 5.6, 0.2, 4); pal(8.2, 4.4, 1.3, 2); pal(-7.2, -8.2, 0.7, 1);
    addBox([6.7, 0, 4.9], [8.1, 0.65, 6.3], 'wood');
    const crateM = std({ ...repSet(wd, 1, 1), color: 0x8a7658, roughness: 0.85 });
    for (const [x, z, s, ry] of [[-7.4, 4.8, 0.7, 0.3], [-7.0, 5.55, 0.55, -0.2], [7.0, -6.2, 0.6, 0.6]]) { add(mesh(new THREE.BoxGeometry(s, s, s), crateM, x, s / 2, z)).rotation.y = ry; addBox([x - s / 2, 0, z - s / 2], [x + s / 2, s, z + s / 2], 'wood'); }
  }

  // ---- tezgâh ----
  const bench = new THREE.Group(); bench.position.set(0, 0, 2.45); add(bench);
  const topM = std({ ...repSet(wd, 1, 0.5), roughness: 0.75, color: 0xa08a6e });
  bench.add(mesh(new THREE.BoxGeometry(1.5, 0.06, 0.62), topM, 0, 0.9, 0));
  for (const x of [-0.7, 0.7]) for (const z of [-0.26, 0.26]) bench.add(mesh(new THREE.BoxGeometry(0.06, 0.9, 0.06), postMat, x, 0.45, z));
  const crate = std({ color: 0x4a5236, roughness: 0.8 });
  bench.add(mesh(new THREE.BoxGeometry(0.38, 0.2, 0.25), crate, -0.48, 1.03, 0.05)); bench.add(mesh(new THREE.BoxGeometry(0.3, 0.16, 0.22), crate, 0.5, 1.01, 0.08));
  bench.add(mesh(new THREE.BoxGeometry(0.06, 1.0, 0.06), postMat, -0.66, 1.4, 0.27)); bench.add(mesh(new THREE.BoxGeometry(0.06, 1.0, 0.06), postMat, 0.66, 1.4, 0.27));
  W.bench = { group: bench, panelPos: new V3(0, 1.62, 2.72) };
  addBox([-0.75, 0, 2.14], [0.75, 0.93, 2.76], 'wood');

  // ---- arabalar: yan profilden çekilmiş gövde (kaput, cam eğimi, tekerlek yuvaları) ----
  const bodyShape = new THREE.Shape(); {
    const s = bodyShape; s.moveTo(-2.15, 0.3); s.lineTo(-1.73, 0.3); s.absarc(-1.35, 0.33, 0.38, Math.PI, 0, true); s.lineTo(0.97, 0.3); s.absarc(1.35, 0.33, 0.38, Math.PI, 0, true);
    s.lineTo(2.15, 0.3); s.lineTo(2.18, 0.62); s.lineTo(2.1, 0.8); s.lineTo(1.25, 0.93); s.lineTo(0.55, 1.4); s.lineTo(-0.85, 1.42); s.lineTo(-1.45, 0.98); s.lineTo(-2.1, 0.92); s.lineTo(-2.2, 0.62); s.lineTo(-2.15, 0.3);
  }
  const ext = (shape, w, bev) => { const g = new THREE.ExtrudeGeometry(shape, { depth: w, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 2, curveSegments: 6 }); g.translate(0, 0, -w / 2); g.rotateY(Math.PI / 2); return g; };
  const bodyG = ext(bodyShape, 1.66, 0.06);
  const glassShape = new THREE.Shape(); glassShape.moveTo(1.22, 0.95); glassShape.lineTo(0.53, 1.37); glassShape.lineTo(-0.83, 1.39); glassShape.lineTo(-1.42, 0.98); glassShape.lineTo(1.22, 0.95);
  const glassG = ext(glassShape, 1.7, 0.075); glassG.translate(0, 0.012, 0);
  const tireG = new THREE.CylinderGeometry(0.33, 0.33, 0.22, 16); tireG.rotateZ(Math.PI / 2);
  const rimG = new THREE.CylinderGeometry(0.2, 0.2, 0.235, 10); rimG.rotateZ(Math.PI / 2);
  const glassM = std({ color: 0x07090b, roughness: 0.05, metalness: 0.2, envMapIntensity: 1.8 });
  const darkM = std({ color: 0x050505, roughness: 1 });
  const lmOn = std({ color: 0x332211, emissive: 0xffd7a0, emissiveIntensity: 1.5 }), lmOff = std({ color: 0x2a1e14, roughness: 0.3 });
  function car(x, z, ry, mat, opts = {}) {
    const c = new THREE.Group(); c.position.set(x, opts.burnt ? -0.12 : 0, z); c.rotation.y = ry; if (opts.tilt) c.rotation.z = opts.tilt; add(c);
    const b = mesh(bodyG, mat, 0, 0, 0); c.add(b);
    c.add(mesh(glassG, opts.burnt ? darkM : glassM, 0, 0, 0, false));
    for (const sx of [-0.8, 0.8]) for (const sz of [-1.35, 1.35]) { if (!opts.burnt) c.add(mesh(tireG, tireM, sx, 0.33, sz)); c.add(mesh(rimG, opts.burnt ? mat : housM, sx * (opts.burnt ? 1 : 1.0), opts.burnt ? 0.25 : 0.33, sz)); }
    const lm = opts.light ? lmOn : lmOff;
    if (!opts.burnt) for (const sx of [-0.6, 0.6]) c.add(mesh(new THREE.BoxGeometry(0.32, 0.12, 0.04), lm, sx, 0.72, -2.2, false));
    if (opts.door) { const d = mesh(new THREE.BoxGeometry(0.05, 0.62, 1.05), mat, 1.25, 0.66, -0.2); d.rotation.y = -0.9; c.add(d); }
    c.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(b); W.colliders.push({ min: bb.min.clone(), max: bb.max.clone(), mat: 'metal' });
    return c;
  }
  const carR = std({ ...repSet(rustR, 0.5, 0.5), roughness: 0.45, metalness: 0.55 });
  const carB = std({ ...repSet(rustB, 0.5, 0.5), roughness: 0.45, metalness: 0.55 });
  const carG = std({ ...repSet(rustG, 0.5, 0.5), roughness: 0.55, metalness: 0.45 });
  const burntM = std({ ...burnt, roughness: 1, metalness: 0.35 });
  car(-9.5, -16.5, 1.2, carR, { light: true });
  car(10.5, -7.5, -0.35, carB, { door: true });
  car(-10, 3.5, 0.15, carG, { door: true });
  car(14, -19.5, Math.PI / 2 + 0.05, carG);
  car(5.2, -11.6, 0.42, burntM, { burnt: true, tilt: 0.03 });
  // yanık arabanın altında kurum lekesi
  { const soot = mesh(new THREE.CircleGeometry(2.6, 20), std({ color: 0x000000, transparent: true, opacity: 0.55, depthWrite: false, alphaMap: glow, roughness: 1 }), 5.2, 0.012, -11.6, false, true); soot.rotation.x = -Math.PI / 2; soot.scale.set(0.8, 1.3, 1); soot.userData.noMerge = true; soot.renderOrder = 1; scene.add(soot); }

  // ---- beton bariyerler (New Jersey profili) ----
  { const js = new THREE.Shape(); js.moveTo(-0.3, 0); js.lineTo(0.3, 0); js.lineTo(0.3, 0.08); js.lineTo(0.2, 0.25); js.lineTo(0.09, 0.8); js.lineTo(-0.09, 0.8); js.lineTo(-0.2, 0.25); js.lineTo(-0.3, 0.08); js.lineTo(-0.3, 0);
    const jg = new THREE.ExtrudeGeometry(js, { depth: 2.4, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 1 }); jg.translate(0, 0, -1.2);
    { const uv = jg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.4, uv.getY(i) * 0.4); }
    for (const [x, z, ry] of [[-7.4, -10.6, 0.08], [-7.1, -13.1, -0.12], [12.2, -12.4, 1.45], [-13.6, -12.6, 1.5]]) {
      const m = add(mesh(jg, concM, x, 0, z)); m.rotation.y = ry; m.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(m); W.colliders.push({ min: bb.min.clone(), max: bb.max.clone(), mat: 'conc' });
    }
  }

  // ---- varil, lastik, koni ----
  const barM = std({ ...repSet(rustB, 1, 1), roughness: 0.6, metalness: 0.5 });
  const barM2 = std({ ...repSet(rustR, 1, 1), roughness: 0.6, metalness: 0.5 });
  const drumG = new THREE.CylinderGeometry(0.3, 0.3, 0.9, 16); { const P = drumG.attributes.position; for (let i = 0; i < P.count; i++) { const y = P.getY(i); const k = 1 + 0.025 * (Math.abs(Math.abs(y) - 0.15) < 0.03 ? 1 : 0); P.setX(i, P.getX(i) * k); P.setZ(i, P.getZ(i) * k); } drumG.computeVertexNormals(); }
  [[4.2, 3.6], [4.7, 4.0], [-4.4, 4.4], [7.2, -3.2], [-7.6, -5.4]].forEach(([x, z], i) => { add(mesh(drumG, i % 2 ? barM : barM2, x, 0.45, z)).rotation.y = R(0, 6); addBox([x - 0.3, 0, z - 0.3], [x + 0.3, 0.9, z + 0.3]); });
  { const fd = add(mesh(drumG, barM2, -3.2, 0.3, -8.4)); fd.rotation.set(Math.PI / 2, 0, 0.7); } // devrilmiş varil
  [[-4.6, 3.6, 0.1], [-4.65, 3.65, 0.3], [6.4, 4.4, 0], [-11.5, -7.5, 0]].forEach(([x, z, y]) => { const t = mesh(new THREE.TorusGeometry(0.32, 0.12, 8, 16), tireM, x, 0.12 + y, z); t.rotation.x = Math.PI / 2; add(t); });
  const coneM = std({ color: 0xd04a16, roughness: 0.6 });
  const coneG = new THREE.ConeGeometry(0.16, 0.5, 12); const coneBase = new THREE.BoxGeometry(0.36, 0.03, 0.36);
  [[-2.5, -8.5], [1.2, -9.4], [3.5, -8.2]].forEach(([x, z], i) => { const cn = mesh(coneG, coneM, x, 0.28, z); if (i === 1) { cn.rotation.z = Math.PI / 2; cn.position.y = 0.16; } else add(mesh(coneBase, tireM, x, 0.015, z)); add(cn); });

  // ---- sokak lambaları (sodyum): direk + kol + kafa; ışığı ucuz zemin havuzu ve hacim konisiyle ----
  const lampM = std({ color: 0x222222, emissive: 0xff9a3c, emissiveIntensity: 4 });
  const deadM = lampM.clone(); deadM.emissiveIntensity = 0.1; W.deadLamp = deadM;
  const SODIUM = new THREE.Color(1.0, 0.52, 0.16);
  const LAMPS = [[-16, -13.5, -1], [16, -13.5, -1], [0, -24.5, 1]];
  const poolGeo = new Merger(), coneGeo = new Merger();
  const coneG2 = new THREE.CylinderGeometry(0.15, 2.6, 6.7, 16, 1, true); coneG2.translate(0, -3.35, 0);
  { const uv = coneG2.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5, 0.5 + 0.5 * (1 - uv.getY(i)) * 0.98); }
  LAMPS.forEach(([x, z, s], i) => {
    add(mesh(new THREE.CylinderGeometry(0.07, 0.11, 7, 8), housM, x, 3.5, z));
    const arm = mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.7, 6), housM, x, 6.92, z + s * 0.75); arm.rotation.x = Math.PI / 2 - s * 0.12; add(arm);
    const lz = z + s * 1.45, head = mesh(new THREE.BoxGeometry(0.34, 0.14, 0.62), housM, x, 6.98, lz); add(head);
    add(mesh(new THREE.BoxGeometry(0.26, 0.04, 0.46), i === 1 ? deadM : lampM, x, 6.9, lz, false, false));
    if (i === 1) return;
    const d = Math.hypot(x, lz), fogK = Math.exp(-Math.pow(d * FOG.density, 2)) * 0.9 + 0.1;
    const col = SODIUM.clone().multiplyScalar(fogK);
    poolGeo.add(new THREE.PlaneGeometry(1, 1), mtx(x, 0.03, lz, -Math.PI / 2, 0, 0, 11, 11), col);
    coneGeo.add(coneG2, mtx(x, 6.85, lz), col.clone().multiplyScalar(0.6));
  });
  const poolM = new THREE.MeshBasicMaterial({ map: glow, vertexColors: true, color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const pools = new THREE.Mesh(poolGeo.build(), poolM); pools.userData.noMerge = true; pools.renderOrder = 2; scene.add(pools);
  // hacim konisi: kenara doğru (bakış açısına göre) ve aşağı doğru sönen ek ışık
  const coneM2 = new THREE.ShaderMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, vertexColors: true, uniforms: { k: { value: 0.55 } },
    vertexShader: 'varying vec3 vC; varying float vF; varying vec2 vU; void main(){ vC=color; vU=uv; vec4 mv=modelViewMatrix*vec4(position,1.); vec3 n=normalize(normalMatrix*normal); vF=abs(dot(n,normalize(-mv.xyz))); gl_Position=projectionMatrix*mv; }',
    fragmentShader: 'uniform float k; varying vec3 vC; varying float vF; varying vec2 vU; void main(){ float d=(vU.y-0.5)*2.; float a=pow(vF,2.2)*(1.-d)*(1.-d)*smoothstep(0.,0.08,d); gl_FragColor=vec4(vC*a*k,1.); }' });
  const cones = new THREE.Mesh(coneGeo.build(), coneM2); cones.userData.noMerge = true; cones.renderOrder = 3; if (!perf) scene.add(cones);

  // ---- elektrik direkleri ve sarkık teller (yolun karşısı, sisin içine kaybolur) ----
  { const wpM = std({ ...repSet(wd, 0.2, 2), color: 0x4a3c30, roughness: 0.95 }); const pts = []; const xs = []; for (let x = -54; x <= 54; x += 13.5) xs.push(x + R(-1, 1));
    xs.forEach(x => { const z = -27.2 + R(-0.3, 0.3); const p = add(mesh(new THREE.CylinderGeometry(0.11, 0.15, 9, 7), wpM, x, 4.5, z)); p.rotation.z = R(-0.04, 0.04); add(mesh(new THREE.BoxGeometry(0.12, 0.12, 2.0), wpM, x, 8.4, z)); });
    for (let k = 0; k < xs.length - 1; k++) for (const o of [-0.85, 0, 0.85]) { const a = new V3(xs[k], 8.5, -27.2 + o), b = new V3(xs[k + 1], 8.5, -27.2 + o); for (let s = 0; s < 10; s++) { const t0 = s / 10, t1 = (s + 1) / 10; const sag = t => -1.1 * 4 * t * (1 - t); pts.push(new V3().lerpVectors(a, b, t0).setY(8.5 + sag(t0)), new V3().lerpVectors(a, b, t1).setY(8.5 + sag(t1))); } }
    const wires = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x0c0c0c })); scene.add(wires); }

  // ---- tel çit: yanlarda, üst borulu; ön solda yere yığılmış bir panel ----
  const fenceM = std({ map: link, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.7, color: 0xbcbcbc });
  fenceM.alphaToCoverage = true;
  { const fM = fenceM.clone(); fM.map = link.clone(); fM.map.repeat.set(16, 1.4); fM.map.needsUpdate = true; fM.alphaToCoverage = true;
    for (const s of [-1, 1]) {
      const f = mesh(new THREE.PlaneGeometry(24, 2.1), fM, s * 17, 1.05, 0, false, false); f.rotation.y = Math.PI / 2; add(f);
      const rail = mesh(new THREE.CylinderGeometry(0.025, 0.025, 24, 6), housM, s * 17, 2.1, 0, false, false); rail.rotation.x = Math.PI / 2; add(rail);
      for (let k = 0; k < 7; k++) add(mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.2, 6), housM, s * 17, 1.1, -12 + k * 4, false, false));
    }
    const fallen = mesh(new THREE.PlaneGeometry(3.2, 2), fM.clone(), -11.5, 0.3, -11, false, false); fallen.material.map = link.clone(); fallen.material.map.repeat.set(2.2, 1.4); fallen.material.map.needsUpdate = true; fallen.material.alphaToCoverage = true;
    fallen.rotation.set(-Math.PI / 2 + 0.25, 0, 0.5); add(fallen);
  }

  // ---- yerdeki çöp, kâğıt, yaprak (tek birleştirilmiş ağ, atlas UV) ----
  { const mg = new Merger(), q = new THREE.PlaneGeometry(1, 1, 2, 2); const P = q.attributes.position; for (let i = 0; i < P.count; i++) P.setZ(i, (Math.abs(P.getX(i)) + Math.abs(P.getY(i))) > 0.4 ? R(0.0, 0.05) : R(-0.02, 0.06));
    q.computeVertexNormals();
    const nT = perf ? 140 : 300; let n = 0;
    while (n < nT) {
      const x = R(-19, 19), z = R(-24, 14); const r = Math.hypot(x, z);
      if (r < ZONE.r + 0.5 && rnd() > 0.15) continue; if (z > 6.3 && Math.abs(x) < 8.2) continue;
      if (rnd() < 0.5 && r > 9) continue; // mevziye yakın daha yoğun (rüzgâr savurup kum torbalarına yığmış)
      const k = rnd() * 16 | 0, s = R(0.12, 0.34) * (k % 6 === 3 ? 0.7 : 1), cu = (k % 4) / 4, cv = 1 - ((k >> 2) + 1) / 4;
      mg.add(q, mtx(x, r < ZONE.r + 0.4 ? 0.045 : 0.012, z, -Math.PI / 2, 0, R(0, 6.28), s, s, 1), null, [cu, cv, cu + 0.25, cv + 0.25]); n++;
    }
    const trM = std({ map: trashT, alphaTest: 0.45, roughness: 0.9, side: THREE.DoubleSide }); trM.alphaToCoverage = true;
    const tm = new THREE.Mesh(mg.build(), trM); tm.receiveShadow = true; add(tm); }
  // kutular, şişeler, moloz (vertex renkli, tek ağ)
  { const mg = new Merger(), can = new THREE.CylinderGeometry(0.033, 0.033, 0.12, 8), bottle = new THREE.CylinderGeometry(0.035, 0.035, 0.24, 7), rub = new THREE.DodecahedronGeometry(0.1, 0); const cc = new THREE.Color();
    for (let i = 0; i < (perf ? 30 : 60); i++) { const x = R(-16, 16), z = R(-22, 12); if (Math.hypot(x, z) < ZONE.r + 0.4 || (z > 6.3 && Math.abs(x) < 8.2)) continue; const k = rnd();
      if (k < 0.45) mg.add(can, mtx(x, 0.033, z, Math.PI / 2, R(0, 6), 0), cc.setHSL(rnd(), 0.4, 0.3)); else if (k < 0.65) mg.add(bottle, mtx(x, 0.035, z, Math.PI / 2, R(0, 6), 0), cc.setRGB(0.05, 0.12, 0.06));
      else mg.add(rub, mtx(x, 0.04, z, R(0, 6), R(0, 6), R(0, 6), R(0.5, 1.8), R(0.4, 0.9), R(0.5, 1.8)), cc.setRGB(0.32, 0.31, 0.29)); }
    const pm = new THREE.Mesh(mg.build(), std({ vertexColors: true, roughness: 0.5, metalness: 0.3 })); pm.receiveShadow = true; add(pm); }

  // ---- kuru otlar (tek instanced çizim) ----
  const gT = T.grassCard();
  const gM = new THREE.MeshStandardMaterial({ map: gT, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 1, color: 0x7a7258 }); gM.alphaToCoverage = true;
  const gG = new THREE.PlaneGeometry(1.2, 0.7); gG.translate(0, 0.35, 0);
  const gN = perf ? 600 : 1400, grass = new THREE.InstancedMesh(gG, gM, gN); let gi = 0;
  while (gi < gN) {
    const x = (Math.random() - 0.5) * 110, z = (Math.random() - 0.5) * 110;
    if (Math.abs(x) < 21 && z > -14 && z < 16) continue; if (z > -24.5 && z < -13.5) continue;
    dm.position.set(x, 0, z); dm.rotation.set(0, Math.random() * Math.PI, 0); const s = 0.6 + Math.random() * 0.9; dm.scale.set(s, s * (0.7 + Math.random() * 0.6), s); dm.updateMatrix();
    grass.setMatrixAt(gi++, dm.matrix);
  }
  scene.add(grass);

  // ---- ölü ağaç silüetleri (sisin içinde katman katman) ----
  const tParts = [];
  const trunk = new THREE.CylinderGeometry(0.12, 0.3, 7, 6); trunk.translate(0, 3.5, 0); tParts.push(trunk);
  for (let i = 0; i < 7; i++) { const br = new THREE.CylinderGeometry(0.025, 0.09, 2.6, 4); br.translate(0, 1.3, 0); br.rotateZ(0.5 + Math.random() * 0.6); br.rotateY(i * 1.1); br.translate(0, 2.6 + i * 0.6, 0); tParts.push(br); }
  const treeG = mergeSimple(tParts);
  const treeM = std({ color: 0x15120f, roughness: 1 });
  const trees = new THREE.InstancedMesh(treeG, treeM, 46);
  for (let i = 0; i < 46; i++) { let a, d; do { a = Math.random() * Math.PI * 2; d = 27 + Math.random() * 40; } while (Math.abs(Math.sin(a) * d) < 22 && Math.cos(a) * d > -6 && Math.cos(a) * d < 16); dm.position.set(Math.sin(a) * d, 0, -Math.cos(a) * d); dm.rotation.set(0, Math.random() * 6, (Math.random() - 0.5) * 0.15); const s = 0.8 + Math.random() * 0.8; dm.scale.set(s, s, s); dm.updateMatrix(); trees.setMatrixAt(i, dm.matrix); }
  scene.add(trees);

  // ---- ufukta yerde sürünen sis halkası (tek çizim, yavaş kayar) ----
  const mistM = new THREE.MeshBasicMaterial({ map: mist, color: new THREE.Color().copy(fogLin).multiplyScalar(1.5), transparent: true, opacity: 0.55, depthWrite: false, fog: false, side: THREE.BackSide });
  const mistRing = new THREE.Mesh(new THREE.CylinderGeometry(21, 21, 3.2, 40, 1, true), mistM); mistRing.position.y = 1.5; mistRing.renderOrder = 4; mistRing.userData.noMerge = true;
  if (!perf) { scene.add(mistRing); W.updaters.push(dt => { mist.offset.x += dt * 0.004; }); }

  // ---- ışıklar ----
  const hemi = new THREE.HemisphereLight(0x35466a, 0x1c1610, 0.8); scene.add(hemi);
  const moon = new THREE.DirectionalLight(0x9fb4e8, 0.95); moon.position.set(-25, 30, -40); scene.add(moon);
  const spot = new THREE.SpotLight(0xe4ecff, 60, 22, 1.12, 0.7, 1.4); spot.position.set(0, 4.35, -0.6); spot.target.position.set(0, 0, -1.2);
  scene.add(spot, spot.target);
  if (!perf) { spot.castShadow = true; spot.shadow.mapSize.set(1024, 1024); spot.shadow.camera.near = 0.5; spot.shadow.camera.far = 14; spot.shadow.bias = -0.0008; spot.shadow.normalBias = 0.02; }
  const shopL = new THREE.PointLight(0xffa850, perf ? 0 : 7, 11, 1.5); shopL.position.set(0, 2.0, 5.6); if (!perf) scene.add(shopL);
  W.lights = { hemi, moon, spot, shopL };
  W.spotBase = 60;

  // titreme: bir tüp arızalı (sık, düzensiz), arada tüm sundurmada kısa voltaj düşmesi; market tabelası ara sıra kekeler
  // W.onFlicker(tube 0..1, k 0..1) varsa her karede çağrılır (ses için)
  W.light = { tube: 1, k: 1 };
  let ft = 4 + Math.random() * 6, fseq = 0, tubeT = 0.5, tubeOn = 1, strobe = 0, signT = 3, signK = 1, lastTube = 1;
  W.updaters.push(dt => {
    ft -= dt; tubeT -= dt;
    if (ft < 0 && fseq <= 0) { fseq = 0.3 + Math.random() * 0.9; ft = 9 + Math.random() * 16; }
    let k = 1;
    if (fseq > 0) { fseq -= dt; k = Math.random() < 0.45 ? 0.2 : 1; }
    if (tubeT < 0) {
      if (strobe > 0) { strobe--; tubeOn = tubeOn ? 0 : 1; tubeT = 0.03 + Math.random() * 0.06; }
      else if (Math.random() < 0.25) { strobe = 4 + (Math.random() * 8 | 0); tubeT = 0.04; }
      else { tubeOn = Math.random() < 0.8 ? 1 : 0; tubeT = tubeOn ? 0.6 + Math.random() * 3.5 : 0.08 + Math.random() * 0.5; }
    }
    signT -= dt; if (signT < 0) { signK = signK > 0.5 ? (Math.random() < 0.5 ? 0.15 : 1) : 1; signT = signK < 0.5 ? 0.05 + Math.random() * 0.2 : 2 + Math.random() * 7; }
    spot.intensity = W.spotBase * k * (0.84 + 0.16 * tubeOn); panelM.emissiveIntensity = 2.4 * k; badM.emissiveIntensity = 2.4 * k * (tubeOn ? 1 : 0.04);
    underM.emissiveIntensity = 0.55 * k * (0.85 + 0.15 * tubeOn);
    mM.emissiveIntensity = 0.9 * signK;
    deadM.emissiveIntensity = Math.random() < 0.03 ? 2.5 : 0.08;
    W.light.tube = tubeOn; W.light.k = k;
    if (W.onFlicker) W.onFlicker(tubeOn, k, tubeOn !== lastTube);
    lastTube = tubeOn;
  });

  // Işıktan yüksek nesneler gölge haritasında ters izdüşümle zemine kama gibi düşer: onlar gölge vermesin
  scene.updateMatrixWorld(true); const _bb = new THREE.Box3();
  // gölge kamerasının (sundurma lambası, uzak 14 m) dışında kalanlar da gölge geçişine girmesin
  const _c = new V3();
  scene.traverse(o => { if (o.isMesh && o.castShadow && !o.isInstancedMesh && !o.isSkinnedMesh) { _bb.setFromObject(o); _bb.getCenter(_c); if (_bb.max.y > 3.9 || Math.hypot(_c.x, _c.z + 0.6) > 10.5) o.castShadow = false; } });
  // statikleri birleştir
  W.stats.merged = mergeStatic(st);
  W.stats.buildMs = +(performance.now() - t0).toFixed(1);
  return W;
}

function mergeSimple(geos) {
  let nv = 0, ni = 0; for (const g of geos) { nv += g.attributes.position.count; ni += g.index.count; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), idx = new Uint32Array(ni); let vo = 0, io = 0;
  for (const g of geos) { pos.set(g.attributes.position.array, vo * 3); nor.set(g.attributes.normal.array, vo * 3); for (let i = 0; i < g.index.count; i++) idx[io + i] = g.index.array[i] + vo; vo += g.attributes.position.count; io += g.index.count; }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); out.setIndex(new THREE.BufferAttribute(idx, 1)); return out;
}
