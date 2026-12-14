// Çelik Eldiven — kodla üretilen dokular (fotoğraf yok, hepsi tuvalde çiziliyor)
import * as THREE from './three.module.js';

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function mkCanvas(w, h) {
  if (typeof document !== 'undefined' && document.createElement) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; return c;
  }
  return new OffscreenCanvas(w, h);
}

// Döşenebilir değer gürültüsü
function noiseGrid(n, seed) {
  const r = rng(seed), g = new Float32Array(n * n);
  for (let i = 0; i < g.length; i++) g[i] = r();
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    let xf = x - xi, yf = y - yi;
    xf = xf * xf * (3 - 2 * xf); yf = yf * yf * (3 - 2 * yf);
    const x0 = ((xi % n) + n) % n, y0 = ((yi % n) + n) % n, x1 = (x0 + 1) % n, y1 = (y0 + 1) % n;
    const a = g[y0 * n + x0], b = g[y0 * n + x1], c = g[y1 * n + x0], d = g[y1 * n + x1];
    return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
  };
}
export function fbm(w, h, cells, oct, seed) {
  const out = new Float32Array(w * h);
  const fns = []; for (let o = 0; o < oct; o++) fns.push(noiseGrid(cells << o, seed + o * 101));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let v = 0, amp = 0.5, tot = 0;
    for (let o = 0; o < oct; o++) {
      const c = cells << o;
      v += fns[o](x / w * c, y / h * c) * amp; tot += amp; amp *= 0.5;
    }
    out[y * w + x] = v / tot;
  }
  return out;
}

function tex(canvas, srgb, rep) {
  const t = new THREE.CanvasTexture(canvas);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (rep) t.repeat.set(rep[0], rep[1]);
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

// Yükseklik dizisinden normal haritası
function normalFrom(hgt, w, h, strength, rep) {
  const c = mkCanvas(w, h), ctx = c.getContext('2d'), img = ctx.createImageData(w, h), d = img.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const l = hgt[y * w + ((x - 1 + w) % w)], r = hgt[y * w + ((x + 1) % w)];
    const u = hgt[((y - 1 + h) % h) * w + x], b = hgt[((y + 1) % h) * w + x];
    let nx = (l - r) * strength, ny = (u - b) * strength, nz = 1;
    const il = 1 / Math.hypot(nx, ny, nz); nx *= il; ny *= il; nz *= il;
    const i = (y * w + x) * 4;
    d[i] = (nx * 0.5 + 0.5) * 255; d[i + 1] = (ny * 0.5 + 0.5) * 255; d[i + 2] = (nz * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return tex(c, false, rep);
}

function pixels(w, h, fn) {
  const c = mkCanvas(w, h), ctx = c.getContext('2d'), img = ctx.createImageData(w, h), d = img.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, col = fn(x, y);
    d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2]; d[i + 3] = col[3] == null ? 255 : col[3];
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

// ---------------- Tuğla duvar ----------------
export function brick(rep) {
  const W = 512, H = 512, rows = 8, cols = 4, mortar = 5;
  const n = fbm(W, H, 8, 4, 11), n2 = fbm(W, H, 32, 2, 12), r = rng(7);
  const tint = []; for (let i = 0; i < rows * cols * 2; i++) tint.push([0.75 + r() * 0.35, r()]);
  const hgt = new Float32Array(W * H);
  const alb = pixels(W, H, (x, y) => {
    const rh = H / rows, row = Math.floor(y / rh), off = (row % 2) * 0.5;
    const bw = W / cols, colf = x / bw + off, col = Math.floor(colf) % cols;
    const lx = (colf - Math.floor(colf)) * bw, ly = y - row * rh;
    const edge = Math.min(lx, bw - lx, ly, rh - ly);
    const i = y * W + x, nv = n[i], fine = n2[i];
    let hv;
    if (edge < mortar) {
      hv = 0.15 + fine * 0.15;
      hgt[i] = hv;
      const g = 120 + nv * 60;
      return [g, g * 0.95, g * 0.9];
    }
    const t = tint[(row * cols + col) % tint.length];
    hv = 0.7 + Math.min(1, (edge - mortar) / 4) * 0.2 + fine * 0.25;
    hgt[i] = hv;
    const k = t[0] * (0.7 + nv * 0.5) * (0.85 + fine * 0.3);
    const soot = t[1] > 0.8 ? 0.6 : 1;
    return [150 * k * soot, 70 * k * soot, 50 * k * soot];
  });
  return { map: tex(alb, true, rep), normalMap: normalFrom(hgt, W, H, 3.0, rep) };
}

// ---------------- Beton zemin ----------------
export function concrete(rep) {
  const W = 512, n = fbm(W, W, 4, 5, 21), n2 = fbm(W, W, 64, 2, 22);
  const alb = pixels(W, W, (x, y) => {
    const i = y * W + x, v = 70 + n[i] * 55 + n2[i] * 18 - (n[i] > 0.62 ? 25 : 0);
    return [v, v * 0.98, v * 0.95];
  });
  const rough = pixels(W, W, (x, y) => { const v = 150 + n[y * W + x] * 90 - (n[y * W + x] > 0.62 ? 70 : 0); return [v, v, v]; });
  const hgt = new Float32Array(W * W); for (let i = 0; i < hgt.length; i++) hgt[i] = n2[i] * 0.5 + n[i] * 0.3;
  return { map: tex(alb, true, rep), roughnessMap: tex(rough, false, rep), normalMap: normalFrom(hgt, W, W, 1.6, rep) };
}

// ---------------- Deri (eldiven, kask, köşe minderleri) ----------------
export function leather() {
  const W = 256, n = fbm(W, W, 16, 3, 31), n2 = fbm(W, W, 48, 2, 32);
  const hgt = new Float32Array(W * W);
  for (let i = 0; i < hgt.length; i++) { const v = n[i] * 0.6 + n2[i] * 0.4; hgt[i] = v * v; }
  const rough = pixels(W, W, (x, y) => { const v = 70 + n2[y * W + x] * 80; return [v, v, v]; });
  return { normalMap: normalFrom(hgt, W, W, 2.2, [3, 3]), roughnessMap: tex(rough, false, [3, 3]) };
}

// ---------------- Cilt gözenekleri ----------------
export function skin() {
  const W = 256, n = fbm(W, W, 64, 2, 41), n3 = fbm(W, W, 8, 3, 42);
  const hgt = new Float32Array(W * W); for (let i = 0; i < hgt.length; i++) hgt[i] = n[i];
  const alb = pixels(W, W, (x, y) => { const v = 0.92 + n3[y * W + x] * 0.16; return [255 * v, 255 * v * 0.97, 255 * v * 0.95]; });
  return { normalMap: normalFrom(hgt, W, W, 0.9, [4, 4]), map: tex(alb, true, [2, 2]) };
}

// ---------------- Kumaş (şort, tişört) ----------------
export function fabric() {
  const W = 128, hgt = new Float32Array(W * W);
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) hgt[y * W + x] = (Math.sin(x * Math.PI / 2) * 0.5 + 0.5) * (Math.sin(y * Math.PI / 2 + 1) * 0.5 + 0.5);
  return { normalMap: normalFrom(hgt, W, W, 0.8, [8, 8]) };
}

// ---------------- Ahşap tribün ----------------
export function wood(rep) {
  const W = 256, n = fbm(W, W, 4, 4, 51);
  const alb = pixels(W, W, (x, y) => {
    const plank = Math.floor(y / 32), grain = Math.sin((x * 0.05 + n[y * W + x] * 6 + plank * 3)) * 0.5 + 0.5;
    const gap = (y % 32) < 2 ? 0.35 : 1;
    const k = (0.6 + grain * 0.25 + (plank * 37 % 7) / 30) * gap;
    return [120 * k, 82 * k, 52 * k];
  });
  return { map: tex(alb, true, rep) };
}

// ---------------- Ring brandası ----------------
export function canvasMat() {
  const S = 1024, c = mkCanvas(S, S), ctx = c.getContext('2d');
  ctx.fillStyle = '#d9d3c6'; ctx.fillRect(0, 0, S, S);
  const n = fbm(256, 256, 8, 4, 61);
  const tile = pixels(256, 256, (x, y) => { const v = n[y * 256 + x]; return [90, 80, 70, Math.max(0, (v - 0.45)) * 120]; });
  for (let y = 0; y < S; y += 256) for (let x = 0; x < S; x += 256) ctx.drawImage(tile, x, y);
  const r = rng(62);
  // ayak izleri ve sürtünme lekeleri
  for (let i = 0; i < 260; i++) {
    const x = S * (0.15 + r() * 0.7), y = S * (0.15 + r() * 0.7);
    ctx.fillStyle = `rgba(70,60,50,${0.02 + r() * 0.05})`;
    ctx.beginPath(); ctx.ellipse(x, y, 6 + r() * 26, 4 + r() * 10, r() * 3.14, 0, Math.PI * 2); ctx.fill();
  }
  // köşe renkleri
  const corners = [['#c4581f', 0, 0], ['#1f6f8b', S, S], ['#ece6da', S, 0], ['#ece6da', 0, S]];
  for (const [col, x, y] of corners) {
    ctx.fillStyle = col; ctx.globalAlpha = 0.85;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (x ? -150 : 150), y); ctx.lineTo(x, y + (y ? -150 : 150)); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // orta logo
  ctx.save(); ctx.translate(S / 2, S / 2);
  ctx.strokeStyle = 'rgba(150,42,20,0.75)'; ctx.lineWidth = 14;
  ctx.beginPath(); ctx.arc(0, 0, 230, 0, Math.PI * 2); ctx.stroke();
  ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, 0, 205, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = 'rgba(150,42,20,0.8)';
  ctx.font = 'bold 86px Arial, Helvetica, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('ÇELİK', 0, -48); ctx.fillText('ELDİVEN', 0, 44);
  ctx.font = 'bold 26px Arial, sans-serif'; ctx.fillStyle = 'rgba(40,40,40,0.65)';
  ctx.fillText('TERSANE BOKS KULÜBÜ', 0, 130);
  ctx.restore();
  // brandanın kenar şeridi
  ctx.strokeStyle = 'rgba(40,40,40,0.25)'; ctx.lineWidth = 10; ctx.strokeRect(40, 40, S - 80, S - 80);
  const t = tex(c, true); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = 8;
  return { map: t };
}

// ---------------- Ring etek bezi ----------------
export function apron() {
  const W = 1024, H = 128, c = mkCanvas(W, H), ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#1d2a44'); g.addColorStop(1, '#0d1424');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#c4581f'; ctx.fillRect(0, 6, W, 6); ctx.fillRect(0, H - 12, W, 6);
  ctx.font = 'bold 54px Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#eae3d2'; ctx.fillText('ÇELİK ELDİVEN', W * 0.28, H / 2 + 2);
  ctx.fillStyle = '#7f8da8'; ctx.font = 'bold 34px Arial, sans-serif'; ctx.fillText('TERSANE • 1974', W * 0.74, H / 2 + 2);
  const t = tex(c, true); t.wrapT = THREE.ClampToEdgeWrapping;
  return { map: t };
}

// ---------------- Duvar afişleri ----------------
export function banner(line1, line2, bg, fg) {
  const W = 512, H = 1024, c = mkCanvas(W, H), ctx = c.getContext('2d');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = fg; ctx.lineWidth = 10; ctx.strokeRect(24, 24, W - 48, H - 48);
  ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = 'bold 72px Arial, sans-serif';
  const words = line1.split(' ');
  words.forEach((w, i) => ctx.fillText(w, W / 2, 220 + i * 90));
  ctx.font = 'bold 38px Arial, sans-serif'; ctx.globalAlpha = 0.85;
  line2.split('|').forEach((w, i) => ctx.fillText(w, W / 2, 700 + i * 54));
  ctx.globalAlpha = 1;
  // eldiven silueti
  ctx.beginPath(); ctx.arc(W / 2, 520, 70, 0, Math.PI * 2); ctx.fill();
  ctx.fillRect(W / 2 - 50, 560, 100, 70);
  const t = tex(c, true); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

// ---------------- Yumuşak gölge ve parıltı ----------------
export function radial(inner, outer, col = '0,0,0') {
  const S = 128, c = mkCanvas(S, S), ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, `rgba(${col},${inner})`); g.addColorStop(1, `rgba(${col},${outer})`);
  ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// Kenarları kızaran ekran (darbe yiyince)
export function vignette() {
  const S = 256, c = mkCanvas(S, S), ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(S / 2, S / 2, S * 0.18, S / 2, S / 2, S * 0.55);
  g.addColorStop(0, 'rgba(160,0,0,0)'); g.addColorStop(1, 'rgba(160,0,0,1)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// Işık hüzmesi (sis içindeki spot konisi)
export function beam() {
  const W = 64, H = 256, c = mkCanvas(W, H), ctx = c.getContext('2d');
  const img = ctx.createImageData(W, H), d = img.data;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = Math.abs(x / (W - 1) - 0.5) * 2, v = y / (H - 1);
    const a = Math.pow(1 - u, 2.2) * Math.pow(1 - v, 0.6) * 0.9;
    const i = (y * W + x) * 4; d[i] = 255; d[i + 1] = 244; d[i + 2] = 225; d[i + 3] = a * 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export { mkCanvas };
