// Son Mevzi — kodla üretilen dokular (canvas). Hiçbir dış görsel kullanılmaz.
import * as THREE from './three.module.js';

let seed = 1337;
export function rng() { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }
const R = (a, b) => a + rng() * (b - a);

export function cv(w, h = w) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

// Çok oktavlı değer gürültüsü: küçük rastgele tuvalleri büyütüp üst üste bindirir.
export function noise(size, base = 4, oct = 5, falloff = 0.55) {
  const c = cv(size), g = c.getContext('2d');
  g.fillStyle = '#808080'; g.fillRect(0, 0, size, size);
  let amp = 0.5;
  for (let o = 0; o < oct; o++) {
    const n = base << o, s = cv(n), sg = s.getContext('2d'), id = sg.createImageData(n, n);
    for (let i = 0; i < n * n; i++) { const v = rng() * 255; id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = v; id.data[i * 4 + 3] = 255; }
    sg.putImageData(id, 0, 0);
    g.globalAlpha = amp; g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    // kenarları sarmak için 3x3 döşe
    const cell = size;
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) g.drawImage(s, x * cell, y * cell, cell, cell);
    amp *= falloff;
  }
  g.globalAlpha = 1;
  return c;
}

// Yükseklik tuvalinden normal haritası
export function normalFrom(hc, strength = 2) {
  const w = hc.width, h = hc.height, src = hc.getContext('2d').getImageData(0, 0, w, h).data;
  const out = cv(w, h), og = out.getContext('2d'), id = og.createImageData(w, h), d = id.data;
  const H = (x, y) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (H(x - 1, y) - H(x + 1, y)) * strength, dy = (H(x, y - 1) - H(x, y + 1)) * strength;
    const l = Math.hypot(dx, dy, 1), i = (y * w + x) * 4;
    d[i] = (dx / l * 0.5 + 0.5) * 255; d[i + 1] = (dy / l * 0.5 + 0.5) * 255; d[i + 2] = (1 / l * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  og.putImageData(id, 0, 0);
  return out;
}

function tex(c, srgb, rep = 1) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep);
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Renk tuvalini gürültüyle boya: renk = lerp(a, b, noise)
function tint(nc, a, b, contrast = 1) {
  const w = nc.width, ctx = nc.getContext('2d'), src = ctx.getImageData(0, 0, w, w).data;
  const out = cv(w), og = out.getContext('2d'), id = og.createImageData(w, w), d = id.data;
  for (let i = 0; i < w * w; i++) {
    let t = (src[i * 4] / 255 - 0.5) * contrast + 0.5; t = t < 0 ? 0 : t > 1 ? 1 : t;
    d[i * 4] = a[0] + (b[0] - a[0]) * t; d[i * 4 + 1] = a[1] + (b[1] - a[1]) * t; d[i * 4 + 2] = a[2] + (b[2] - a[2]) * t; d[i * 4 + 3] = 255;
  }
  og.putImageData(id, 0, 0);
  return out;
}

export function asphalt(size = 1024) {
  const n = noise(size, 8, 6, 0.6), col = tint(n, [38, 38, 40], [74, 72, 70], 1.6);
  const g = col.getContext('2d');
  const hc = cv(size), hg = hc.getContext('2d'); hg.drawImage(n, 0, 0);
  // çakıl taneleri
  for (let i = 0; i < size * 18; i++) {
    const x = rng() * size, y = rng() * size, r = R(0.4, 1.6), v = R(60, 140);
    g.fillStyle = `rgba(${v},${v},${v - 4},${R(0.25, 0.6)})`; g.fillRect(x, y, r, r);
    hg.fillStyle = `rgba(255,255,255,0.5)`; hg.fillRect(x, y, r, r);
  }
  // çatlaklar
  g.lineCap = 'round';
  for (let k = 0; k < 14; k++) {
    let x = rng() * size, y = rng() * size, a = rng() * 6.28;
    g.beginPath(); g.moveTo(x, y); hg.beginPath(); hg.moveTo(x, y);
    for (let s = 0; s < 40; s++) { a += R(-0.6, 0.6); x += Math.cos(a) * 6; y += Math.sin(a) * 6; g.lineTo(x, y); hg.lineTo(x, y); }
    g.strokeStyle = 'rgba(12,12,12,0.7)'; g.lineWidth = R(1, 2.4); g.stroke();
    hg.strokeStyle = 'rgba(0,0,0,0.9)'; hg.lineWidth = 2; hg.stroke();
  }
  // yağ lekeleri
  for (let i = 0; i < 9; i++) {
    const x = rng() * size, y = rng() * size, r = R(30, 110), gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(10,10,14,0.55)'); gr.addColorStop(1, 'rgba(10,10,14,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  }
  // pürüzlülük: su birikintileri parlak (düşük değer)
  const rough = cv(size), rg = rough.getContext('2d');
  rg.fillStyle = 'rgb(225,225,225)'; rg.fillRect(0, 0, size, size);
  const pn = noise(size, 3, 3, 0.5), pd = pn.getContext('2d').getImageData(0, 0, size, size).data;
  const rid = rg.getImageData(0, 0, size, size);
  for (let i = 0; i < size * size; i++) {
    const v = pd[i * 4] / 255; const wet = v > 0.6 ? Math.min(1, (v - 0.6) * 8) : 0;
    const r = 225 - wet * 190; rid.data[i * 4] = rid.data[i * 4 + 1] = rid.data[i * 4 + 2] = r;
  }
  rg.putImageData(rid, 0, 0);
  // birikinti olan yerler biraz koyulsun
  const cid = g.getImageData(0, 0, size, size);
  for (let i = 0; i < size * size; i++) { const v = pd[i * 4] / 255; if (v > 0.6) { const k = 1 - Math.min(0.45, (v - 0.6) * 3); cid.data[i * 4] *= k; cid.data[i * 4 + 1] *= k; cid.data[i * 4 + 2] *= k; } }
  g.putImageData(cid, 0, 0);
  return { map: tex(col, true), normalMap: tex(normalFrom(hc, 3)), roughnessMap: tex(rough) };
}

export function concrete(size = 512, light = 1) {
  const n = noise(size, 4, 6, 0.6), L = v => Math.round(v * light);
  const col = tint(n, [L(92), L(90), L(86)], [L(150), L(146), L(138)], 1.3), g = col.getContext('2d');
  for (let i = 0; i < 26; i++) { // kir lekeleri, akıntılar
    const x = rng() * size, h = R(40, size * 0.6);
    const gr = g.createLinearGradient(x, 0, x, h); gr.addColorStop(0, 'rgba(40,36,30,0.35)'); gr.addColorStop(1, 'rgba(40,36,30,0)');
    g.fillStyle = gr; g.fillRect(x, 0, R(3, 14), h);
  }
  for (let i = 0; i < size * 4; i++) { const v = R(40, 90); g.fillStyle = `rgba(${v},${v},${v},0.5)`; g.fillRect(rng() * size, rng() * size, 1.5, 1.5); }
  return { map: tex(col, true), normalMap: tex(normalFrom(n, 1.5)) };
}

export function rustMetal(size = 512, paint = [120, 30, 26]) {
  const n = noise(size, 4, 6, 0.6), rn = noise(size, 6, 5, 0.6);
  const col = cv(size), g = col.getContext('2d'), id = g.createImageData(size, size), d = id.data;
  const nd = n.getContext('2d').getImageData(0, 0, size, size).data, rd = rn.getContext('2d').getImageData(0, 0, size, size).data;
  const rough = cv(size), rgc = rough.getContext('2d'), rid = rgc.createImageData(size, size), r = rid.data;
  for (let i = 0; i < size * size; i++) {
    const v = nd[i * 4] / 255, rust = Math.max(0, Math.min(1, (rd[i * 4] / 255 - 0.48) * 4));
    const p = [paint[0] * (0.8 + v * 0.4), paint[1] * (0.8 + v * 0.4), paint[2] * (0.8 + v * 0.4)];
    const rc = [110 + v * 60, 58 + v * 30, 30 + v * 12];
    d[i * 4] = p[0] + (rc[0] - p[0]) * rust; d[i * 4 + 1] = p[1] + (rc[1] - p[1]) * rust; d[i * 4 + 2] = p[2] + (rc[2] - p[2]) * rust; d[i * 4 + 3] = 255;
    r[i * 4] = r[i * 4 + 1] = r[i * 4 + 2] = 120 + rust * 120; r[i * 4 + 3] = 255;
  }
  g.putImageData(id, 0, 0); rgc.putImageData(rid, 0, 0);
  return { map: tex(col, true), roughnessMap: tex(rough), normalMap: tex(normalFrom(rn, 1.2)) };
}

export function wood(size = 512, dark = 1) {
  const c = cv(size), g = c.getContext('2d');
  const base = [118 * dark, 86 * dark, 58 * dark];
  g.fillStyle = `rgb(${base})`; g.fillRect(0, 0, size, size);
  const hc = cv(size), hg = hc.getContext('2d'); hg.fillStyle = '#888'; hg.fillRect(0, 0, size, size);
  for (let i = 0; i < 220; i++) { // damarlar (yatay)
    const y = rng() * size, a = R(0.05, 0.22), w = R(0.6, 2.5);
    g.strokeStyle = `rgba(${40 * dark},${26 * dark},${14 * dark},${a})`; g.lineWidth = w;
    hg.strokeStyle = `rgba(0,0,0,${a * 2})`; hg.lineWidth = w;
    g.beginPath(); hg.beginPath(); g.moveTo(0, y); hg.moveTo(0, y);
    let yy = y; for (let x = 0; x <= size; x += 16) { yy += R(-1.5, 1.5); g.lineTo(x, yy); hg.lineTo(x, yy); }
    g.stroke(); hg.stroke();
  }
  for (let i = 0; i < 5; i++) { // budak
    const x = rng() * size, y = rng() * size, r = R(5, 12);
    g.fillStyle = `rgba(${50 * dark},${30 * dark},${16 * dark},0.8)`; g.beginPath(); g.ellipse(x, y, r * 1.8, r, 0, 0, 7); g.fill();
  }
  const n = noise(size, 4, 4); g.globalAlpha = 0.25; g.globalCompositeOperation = 'multiply'; g.drawImage(n, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  return { map: tex(c, true), normalMap: tex(normalFrom(hc, 2)) };
}

export function burlap(size = 256) {
  const c = cv(size), g = c.getContext('2d');
  g.fillStyle = 'rgb(122,106,78)'; g.fillRect(0, 0, size, size);
  const hc = cv(size), hg = hc.getContext('2d'); hg.fillStyle = '#000'; hg.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 4) for (let x = 0; x < size; x += 4) {
    const v = R(-18, 18), on = ((x + y) / 4) % 2;
    g.fillStyle = `rgb(${130 + v},${112 + v},${82 + v})`; g.fillRect(x, y, on ? 4 : 3, on ? 3 : 4);
    hg.fillStyle = `rgb(${on ? 200 : 140},0,0)`; hg.fillRect(x, y, on ? 4 : 3, on ? 3 : 4);
  }
  const n = noise(size, 3, 4); g.globalAlpha = 0.45; g.globalCompositeOperation = 'multiply'; g.drawImage(n, 0, 0);
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  return { map: tex(c, true), normalMap: tex(normalFrom(hc, 1.5)) };
}

export function dirt(size = 512) {
  const n = noise(size, 6, 6, 0.6), col = tint(n, [40, 36, 26], [84, 74, 52], 1.5), g = col.getContext('2d');
  for (let i = 0; i < 3000; i++) { // kuru ot sapları
    const x = rng() * size, y = rng() * size, a = rng() * 6.28, l = R(3, 10);
    g.strokeStyle = `rgba(${R(90, 140)},${R(84, 120)},${R(40, 60)},0.5)`; g.lineWidth = 1;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  return { map: tex(col, true), normalMap: tex(normalFrom(n, 2)) };
}

export function grassCard(w = 128, h = 128) {
  const c = cv(w, h), g = c.getContext('2d');
  for (let i = 0; i < 26; i++) {
    const x = R(8, w - 8), hh = R(h * 0.45, h * 0.98), bend = R(-18, 18), v = R(0.6, 1.1);
    g.strokeStyle = `rgb(${110 * v},${102 * v},${58 * v})`; g.lineWidth = R(1.5, 3.5);
    g.beginPath(); g.moveTo(x, h); g.quadraticCurveTo(x + bend * 0.3, h - hh * 0.6, x + bend, h - hh); g.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// Yol çizgili asfalt şeridi
export function road(size = 512) {
  const a = asphalt(size);
  const c = a.map.image, g = c.getContext('2d');
  g.fillStyle = 'rgba(210,200,170,0.55)';
  for (let y = 0; y < size; y += 128) g.fillRect(size / 2 - 5, y + 10, 10, 64); // kesik orta çizgi (dikey doğrultuda)
  g.fillRect(14, 0, 8, size); g.fillRect(size - 22, 0, 8, size);
  a.map.needsUpdate = true;
  return a;
}

// Zombi atlası 1024²: sol üst deri, sağ üst gömlek, sol alt pantolon, sağ alt saç/ayakkabı/yara
export const ATLAS = { skin: [0, 0, 0.5, 0.5], shirt: [0.5, 0, 1, 0.5], pants: [0, 0.5, 0.5, 1], misc: [0.5, 0.5, 1, 1] };
export function zombieAtlas(size = 1024) {
  const H = size / 2, c = cv(size), g = c.getContext('2d');
  const hc = cv(size), hg = hc.getContext('2d'); hg.fillStyle = '#808080'; hg.fillRect(0, 0, size, size);
  const n = noise(H, 6, 6, 0.6);
  // DERİ: soluk, morumsu yeşil, damarlar, morluklar, kan
  const skin = tint(n, [104, 112, 96], [168, 164, 140], 1.6);
  g.drawImage(skin, 0, 0);
  for (let i = 0; i < 40; i++) { // morluk/çürük
    const x = rng() * H, y = rng() * H, r = R(10, 46), gr = g.createRadialGradient(x, y, 0, x, y, r);
    const col = rng() < 0.5 ? '70,50,80' : '90,80,40';
    gr.addColorStop(0, `rgba(${col},0.55)`); gr.addColorStop(1, `rgba(${col},0)`);
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  }
  for (let k = 0; k < 60; k++) { // damarlar
    let x = rng() * H, y = rng() * H, a = rng() * 6.28;
    g.strokeStyle = `rgba(60,58,90,${R(0.25, 0.5)})`; g.lineWidth = R(0.8, 1.8); g.beginPath(); g.moveTo(x, y);
    for (let s = 0; s < 14; s++) { a += R(-0.7, 0.7); x += Math.cos(a) * 5; y += Math.sin(a) * 5; g.lineTo(x, y); }
    g.stroke();
  }
  for (let i = 0; i < 26; i++) { // yaralar ve kurumuş kan
    const x = rng() * H, y = rng() * H, r = R(4, 18);
    g.fillStyle = `rgba(${R(70, 110)},10,8,${R(0.6, 0.9)})`; g.beginPath(); g.ellipse(x, y, r, r * R(0.3, 0.8), rng() * 3, 0, 7); g.fill();
    hg.fillStyle = 'rgba(20,20,20,0.9)'; hg.beginPath(); hg.ellipse(x, y, r * 0.7, r * 0.3, 0, 0, 7); hg.fill();
    for (let d = 0; d < 4; d++) { g.fillStyle = 'rgba(80,12,10,0.5)'; g.fillRect(x + R(-r, r), y, R(1, 3), R(8, 30)); }
  }
  hg.globalAlpha = 0.5; hg.drawImage(n, 0, 0); hg.globalAlpha = 1;
  // GÖMLEK: açık gri (vertex rengiyle boyanır), yırtıklar, kan
  const sn = noise(H, 8, 5, 0.6);
  g.drawImage(tint(sn, [150, 148, 140], [215, 210, 198], 1.2), H, 0);
  for (let y = 0; y < H; y += 3) { g.fillStyle = 'rgba(0,0,0,0.05)'; g.fillRect(H, y, H, 1); }
  for (let i = 0; i < 40; i++) {
    const x = H + rng() * H, y = rng() * H, r = R(6, 40);
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    const blood = rng() < 0.55;
    gr.addColorStop(0, blood ? 'rgba(90,10,8,0.85)' : 'rgba(60,50,30,0.5)'); gr.addColorStop(1, 'rgba(60,20,10,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  }
  for (let i = 0; i < 14; i++) { // yırtık: deri rengi delikler
    const x = H + rng() * (H - 40) + 20, y = rng() * (H - 40) + 20;
    g.save(); g.beginPath(); g.moveTo(x, y);
    for (let s = 0; s < 8; s++) g.lineTo(x + R(-22, 22), y + R(-16, 16));
    g.closePath(); g.clip(); g.drawImage(skin, x - 30, y - 30, 60, 60, x - 30, y - 30, 60, 60);
    g.fillStyle = 'rgba(90,10,10,0.35)'; g.fillRect(x - 30, y - 30, 60, 60); g.restore();
  }
  // PANTOLON: kot benzeri
  const pn = noise(H, 8, 5, 0.6);
  g.drawImage(tint(pn, [70, 78, 92], [120, 128, 140], 1.3), 0, H);
  for (let x = 0; x < H; x += 2) { g.fillStyle = `rgba(255,255,255,${R(0, 0.05)})`; g.fillRect(x, H, 1, H); }
  for (let i = 0; i < 30; i++) {
    const x = rng() * H, y = H + rng() * H, r = R(8, 36), gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, rng() < 0.5 ? 'rgba(70,10,8,0.7)' : 'rgba(50,40,24,0.6)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  }
  // MISC: saç (sol yarı), ayakkabı (sağ üst), dişler/göz (sağ alt)
  const hn = noise(H / 2, 16, 4, 0.6);
  g.drawImage(tint(hn, [20, 18, 16], [60, 52, 44], 1.4), H, H, H / 2, H);
  for (let i = 0; i < 900; i++) { g.strokeStyle = `rgba(${R(10, 80)},${R(8, 60)},${R(6, 40)},0.6)`; g.beginPath(); const x = H + rng() * H / 2, y = H + rng() * H; g.moveTo(x, y); g.lineTo(x + R(-3, 3), y + R(6, 16)); g.stroke(); }
  g.drawImage(tint(noise(H / 2, 8, 4), [28, 24, 22], [62, 54, 48], 1.3), H + H / 2, H, H / 2, H / 2);
  g.fillStyle = 'rgb(200,190,150)'; g.fillRect(H + H / 2, H + H / 2, H / 4, H / 2); // diş
  for (let y = 0; y < H / 2; y += 10) { g.fillStyle = 'rgba(60,40,20,0.6)'; g.fillRect(H + H / 2, H + H / 2 + y, H / 4, 2); }
  const ex = H + H * 0.75, ey = H + H * 0.5; // göz: bulanık sarımsı
  const eg = g.createRadialGradient(ex + H / 8, ey + H / 4, 0, ex + H / 8, ey + H / 4, H / 8);
  eg.addColorStop(0, 'rgb(230,226,170)'); eg.addColorStop(0.6, 'rgb(190,180,120)'); eg.addColorStop(1, 'rgb(90,40,30)');
  g.fillStyle = eg; g.fillRect(ex, ey, H / 4, H / 2);
  return { map: tex(c, true), normalMap: tex(normalFrom(hc, 2.5)) };
}

// Silah dokusu: hafif çizikli mat metal
export function gunmetal(size = 256) {
  const n = noise(size, 16, 4, 0.6), c = tint(n, [40, 42, 46], [62, 64, 68], 1), g = c.getContext('2d');
  for (let i = 0; i < 160; i++) { const x = rng() * size, y = rng() * size; g.strokeStyle = `rgba(160,160,165,${R(0.05, 0.25)})`; g.lineWidth = 0.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + R(-14, 14), y + R(-4, 4)); g.stroke(); }
  const rough = tint(n, [90, 90, 90], [150, 150, 150], 1);
  return { map: tex(c, true), roughnessMap: tex(rough) };
}

// Benzin istasyonu tabelası, market tabelası gibi yazılı paneller
export function signTex(w, h, draw) {
  const c = cv(w, h), g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

export function softDot(size = 64, inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)') {
  const c = cv(size), g = c.getContext('2d'), gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gr.addColorStop(0, inner); gr.addColorStop(1, outer); g.fillStyle = gr; g.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(c);
}

// Kan lekesi (yer çıkartması)
export function bloodSplat(size = 256) {
  const c = cv(size), g = c.getContext('2d'), m = size / 2;
  for (let i = 0; i < 18; i++) {
    const a = rng() * 6.28, d = R(0, m * 0.55), r = R(m * 0.12, m * 0.35);
    g.fillStyle = `rgba(${R(70, 110)},6,6,${R(0.6, 0.95)})`; g.beginPath(); g.arc(m + Math.cos(a) * d, m + Math.sin(a) * d, r, 0, 7); g.fill();
  }
  for (let i = 0; i < 40; i++) { const a = rng() * 6.28, d = R(m * 0.4, m * 0.95), r = R(2, 7); g.fillStyle = 'rgba(90,6,6,0.85)'; g.beginPath(); g.arc(m + Math.cos(a) * d, m + Math.sin(a) * d, r, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// Mermi deliği / kurum izi
export function bulletHole(size = 64) {
  const c = cv(size), g = c.getContext('2d'), m = size / 2;
  const gr = g.createRadialGradient(m, m, 0, m, m, m); gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.18, 'rgba(10,10,10,0.95)'); gr.addColorStop(0.3, 'rgba(30,28,26,0.6)'); gr.addColorStop(1, 'rgba(30,28,26,0)');
  g.fillStyle = gr; g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function muzzleTex(size = 128) {
  const c = cv(size), g = c.getContext('2d'), m = size / 2;
  g.translate(m, m);
  for (let i = 0; i < 7; i++) {
    g.rotate(Math.PI * 2 / 7 + R(-0.2, 0.2));
    const l = R(m * 0.6, m * 0.98), gr = g.createLinearGradient(0, 0, l, 0);
    gr.addColorStop(0, 'rgba(255,240,200,1)'); gr.addColorStop(0.4, 'rgba(255,170,60,0.9)'); gr.addColorStop(1, 'rgba(255,90,20,0)');
    g.fillStyle = gr; g.beginPath(); g.moveTo(0, -m * 0.12); g.lineTo(l, 0); g.lineTo(0, m * 0.12); g.fill();
  }
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, m * 0.45); gr.addColorStop(0, 'rgba(255,255,230,1)'); gr.addColorStop(1, 'rgba(255,160,50,0)');
  g.fillStyle = gr; g.beginPath(); g.arc(0, 0, m * 0.45, 0, 7); g.fill();
  return new THREE.CanvasTexture(c);
}

// Kurşun yarası (zombinin bedenine yapışır): koyu delik, kırmızı halka, aşağı süzülen kan
export function woundTex(size = 128) {
  const c = cv(size), g = c.getContext('2d'), m = size / 2;
  // aşağı akan izler (doku +Y yukarı; v ekseni aşağı akar)
  for (let i = 0; i < 4; i++) {
    const x = m + R(-m * 0.22, m * 0.22), w = R(3, 7), l = R(m * 0.35, m * 0.95);
    const gr = g.createLinearGradient(0, m, 0, m + l); gr.addColorStop(0, 'rgba(95,6,6,0.95)'); gr.addColorStop(1, 'rgba(70,4,4,0)');
    g.fillStyle = gr; g.beginPath(); g.moveTo(x - w / 2, m); g.lineTo(x + w / 2, m); g.lineTo(x + w * 0.2, m + l); g.lineTo(x - w * 0.2, m + l); g.fill();
    g.fillStyle = 'rgba(80,5,5,0.8)'; g.beginPath(); g.arc(x, m + l * 0.85, w * 0.55, 0, 7); g.fill();
  }
  const gr = g.createRadialGradient(m, m, 0, m, m, m * 0.45);
  gr.addColorStop(0, 'rgba(8,0,0,1)'); gr.addColorStop(0.22, 'rgba(25,2,2,1)'); gr.addColorStop(0.4, 'rgba(120,10,8,0.95)'); gr.addColorStop(0.75, 'rgba(90,6,6,0.55)'); gr.addColorStop(1, 'rgba(70,4,4,0)');
  g.fillStyle = gr; g.beginPath(); g.arc(m, m, m * 0.45, 0, 7); g.fill();
  for (let i = 0; i < 14; i++) { const a = rng() * 6.28, d = R(m * 0.25, m * 0.6), r = R(1.5, 4); g.fillStyle = 'rgba(100,8,6,0.85)'; g.beginPath(); g.arc(m + Math.cos(a) * d, m + Math.sin(a) * d, r, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
// Duvara sıçrayan kan: yöne doğru uzayan damlalar
export function sprayTex(size = 256) {
  const c = cv(size), g = c.getContext('2d'), m = size / 2;
  for (let i = 0; i < 60; i++) {
    const a = R(-0.7, 0.7), d = Math.pow(rng(), 0.7) * m * 0.95, r = R(1.5, 9) * (1 - d / m * 0.6);
    const x = m * 0.35 + Math.cos(a) * d, y = m + Math.sin(a) * d * 0.8;
    g.fillStyle = `rgba(${R(80, 120) | 0},6,6,${R(0.65, 0.95)})`; g.beginPath(); g.ellipse(x, y, r * R(1.2, 2.6), r, a, 0, 7); g.fill();
  }
  const gr = g.createRadialGradient(m * 0.35, m, 0, m * 0.35, m, m * 0.35); gr.addColorStop(0, 'rgba(100,8,6,0.9)'); gr.addColorStop(1, 'rgba(90,6,6,0)');
  g.fillStyle = gr; g.beginPath(); g.arc(m * 0.35, m, m * 0.35, 0, 7); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ======================= KAN ATLASLARI (Ajan 4) =======================
// Kendi tohumlu üreteçleri: küresel rng() dizisini bozmasın (diğer dokular aynı kalsın).
function prng(s) { return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// kalınlık tuvalinden (beyaz = kalın kan) renk + alfa + yükseklik üret
function bloodFromThickness(th, opt = {}) {
  const w = th.width, h = th.height, src = th.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
  const out = cv(w, h), og = out.getContext('2d'), id = og.createImageData(w, h), d = id.data;
  const hc = cv(w, h), hg = hc.getContext('2d', { willReadFrequently: true }), hd = hg.createImageData(w, h), hh = hd.data;
  const r = prng(opt.seed || 7);
  const lo = opt.lo ?? 0.035, hi = opt.hi ?? 0.11;
  for (let i = 0; i < w * h; i++) {
    const t = src[i * 4] / 255, a = sstep(lo, hi, t), k = sstep(0.06, 0.42, t), n = (r() - 0.5) * 0.08;
    // ince kenar: canlı koyu kırmızı; kalın orta: neredeyse siyah bordo (ıslak kan böyle görünür)
    const R = 112 * (1 - k) + 30 * k, G = 7 * (1 - k) + 1 * k, B = 7 * (1 - k) + 3 * k;
    d[i * 4] = Math.max(0, R * (1 + n)); d[i * 4 + 1] = G; d[i * 4 + 2] = B; d[i * 4 + 3] = a * 255;
    const hv = Math.min(1, a * 0.45 + Math.sqrt(t) * 0.55) * 255; hh[i * 4] = hh[i * 4 + 1] = hh[i * 4 + 2] = hv; hh[i * 4 + 3] = 255;
  }
  og.putImageData(id, 0, 0); hg.putImageData(hd, 0, 0);
  return { color: out, height: hc };
}
let _blobSpr = null; // tek bir yumuşak leke sprite'ı; her lekede yeni gradyan kurmaktan çok daha hızlı
function thBlob(g, x, y, rx, ry, rot, a) { // yumuşak kenarlı kalınlık lekesi ('lighter' ile toplanır)
  if (!_blobSpr) { _blobSpr = cv(64); const sg = _blobSpr.getContext('2d', { willReadFrequently: true }), gr = sg.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.55, 'rgba(255,255,255,0.75)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); sg.fillStyle = gr; sg.fillRect(0, 0, 64, 64); }
  g.save(); g.globalAlpha = Math.min(1, a); g.translate(x, y); g.rotate(rot); g.drawImage(_blobSpr, -rx, -ry, rx * 2, ry * 2); g.restore();
}
// damla: yuvarlak baş + gidiş yönünde incelen kuyruk (ünlem biçimi)
function thDrop(g, x, y, r, ang, tail, a) {
  thBlob(g, x, y, r, r * 0.9, ang, a);
  const n = Math.max(2, tail / (r * 0.6) | 0);
  for (let i = 1; i <= n; i++) { const f = i / n, rr = r * (1 - f * 0.85) * 0.8; thBlob(g, x + Math.cos(ang) * tail * f, y + Math.sin(ang) * tail * f, rr * 1.4, rr, ang, a * (1 - f * 0.4)); }
  if (tail > r * 3) thBlob(g, x + Math.cos(ang) * tail * 1.05, y + Math.sin(ang) * tail * 1.05, r * 0.35, r * 0.3, ang, a * 0.9);
}
export const BLOOD_TILES = { splat: [0, 1, 2, 3], spray: [4, 5, 6, 7], drop: [8, 9], smear: [10, 11], pool: [12, 13], run: [14, 15] };
// 4x4 karo kan atlası (1024): sıçrama, yönlü püskürme (+X gidiş yönü), damla, sürtünme izi, gölcük, duvardan akan
export function bloodAtlas(size = 1024) {
  const T4 = size / 4, th = cv(size), g = th.getContext('2d', { willReadFrequently: true }), r = prng(4242), Rn = (a, b) => a + r() * (b - a);
  g.fillStyle = '#000'; g.fillRect(0, 0, size, size); g.globalCompositeOperation = 'lighter';
  const tile = (i, fn) => { const cx = (i % 4) * T4, cy = (i / 4 | 0) * T4; g.save(); g.beginPath(); g.rect(cx + 6, cy + 6, T4 - 12, T4 - 12); g.clip(); g.translate(cx, cy); fn(T4 / 2); g.restore(); };
  // 0-3 sıçrama: düzensiz merkez, taç damlaları, ışınsal dikenler
  for (let i = 0; i < 4; i++) tile(i, m => {
    const R0 = m * Rn(0.22, 0.34);
    for (let k = 0; k < 16; k++) { const a = r() * 6.28, d = Rn(0, R0 * 0.7); thBlob(g, m + Math.cos(a) * d, m + Math.sin(a) * d, R0 * Rn(0.35, 0.7), R0 * Rn(0.3, 0.6), r() * 3, 0.55); }
    const sp = 6 + (r() * 8 | 0);
    for (let k = 0; k < sp; k++) { const a = r() * 6.28, L = R0 * Rn(0.95, 1.8), rr = Rn(2.5, 6); thDrop(g, m + Math.cos(a) * R0 * 0.55, m + Math.sin(a) * R0 * 0.55, rr, a, L - R0 * 0.55, 0.55); }
    for (let k = 0; k < 40; k++) { const a = r() * 6.28, d = R0 * Rn(1.1, 3.0); if (d > m * 0.92) continue; thBlob(g, m + Math.cos(a) * d, m + Math.sin(a) * d, Rn(1, 3.2), Rn(1, 3), 0, 0.8); }
  });
  // 4-7 yönlü püskürme: sol taraftan sağa gider; uzaklaştıkça damlalar küçülür ve uzar
  for (let i = 4; i < 8; i++) tile(i, m => {
    const ox = m * 0.3, oy = m, cone = Rn(0.35, 0.6);
    thBlob(g, ox, oy, m * 0.16, m * 0.12, 0, 0.7);
    for (let k = 0; k < 10; k++) thBlob(g, ox + Rn(0, m * 0.35), oy + Rn(-m * 0.12, m * 0.12), Rn(5, 14), Rn(4, 10), Rn(-0.3, 0.3), 0.5);
    for (let k = 0; k < 70; k++) {
      const a = Rn(-cone, cone) * (r() < 0.8 ? 0.6 : 1), dd = Math.pow(r(), 0.75) * m * 1.45, rr = Math.max(1.2, 7.5 * (1 - dd / (m * 1.6)) * Rn(0.4, 1.1));
      const x = ox + Math.cos(a) * dd, y = oy + Math.sin(a) * dd; if (x > m * 1.9 || y < 8 || y > m * 2 - 8) continue;
      thDrop(g, x, y, rr, a, rr * Rn(1.5, 3 + dd / m * 4), 0.65);
    }
    for (let k = 0; k < 90; k++) { const a = Rn(-cone, cone) * 1.3, dd = r() * m * 1.5; thBlob(g, ox + Math.cos(a) * dd, oy + Math.sin(a) * dd, Rn(0.8, 2), Rn(0.8, 1.8), 0, 0.7); }
  });
  // 8-9 damla: biri dikey düşmüş (yuvarlak, taçlı), biri eğik (kuyruklu)
  tile(8, m => { thBlob(g, m, m, m * 0.36, m * 0.33, 0, 0.9); for (let k = 0; k < 12; k++) { const a = r() * 6.28; thDrop(g, m + Math.cos(a) * m * 0.3, m + Math.sin(a) * m * 0.3, Rn(3, 7), a, Rn(8, 22), 0.6); } for (let k = 0; k < 14; k++) { const a = r() * 6.28, d = m * Rn(0.55, 0.9); thBlob(g, m + Math.cos(a) * d, m + Math.sin(a) * d, Rn(2, 4), Rn(2, 4), 0, 0.8); } });
  tile(9, m => { thDrop(g, m * 0.55, m, m * 0.3, 0, m * 1.0, 0.9); for (let k = 0; k < 8; k++) { const a = Rn(-0.5, 0.5); thBlob(g, m * 0.55 + Math.cos(a) * m * Rn(0.5, 1.3), m + Math.sin(a) * m * Rn(0.3, 0.8), Rn(2, 5), Rn(2, 4), a, 0.8); } });
  // 10-11 sürtünme: parça kayarken bırakılan, paralel çizgili iz
  for (let i = 10; i < 12; i++) tile(i, m => {
    const L = m * 1.6, x0 = m * 0.2; thBlob(g, x0, m, m * 0.18, m * 0.2, 0, 0.8);
    for (let s = 0; s < 9; s++) { const y = m + Rn(-m * 0.16, m * 0.16), w = Rn(1.5, 6), l = L * Rn(0.4, 1); for (let x = 0; x < l; x += 3) { const f = x / l; thBlob(g, x0 + x, y + Math.sin(x * 0.05 + s) * 2, w * (1 - f * 0.7) + 1, w * (1 - f * 0.7) * 0.8 + 0.8, 0, 0.35 * (1 - f * 0.6)); } }
    thBlob(g, x0 + L * 0.95, m + Rn(-6, 6), Rn(6, 10), Rn(5, 8), 0, 0.8);
  });
  // 12-13 gölcük: büyük, loblu, kalın ve pürüzsüz (parlak); kenarda birkaç kol
  for (let i = 12; i < 14; i++) tile(i, m => {
    for (let k = 0; k < 26; k++) { const a = r() * 6.28, d = Rn(0, m * 0.42), rr = m * Rn(0.2, 0.42); thBlob(g, m + Math.cos(a) * d, m + Math.sin(a) * d, rr, rr * Rn(0.7, 1), r() * 3, 0.55); }
    for (let k = 0; k < 5; k++) { const a = r() * 6.28, d = m * Rn(0.42, 0.6), rr = m * Rn(0.12, 0.22); thBlob(g, m + Math.cos(a) * d, m + Math.sin(a) * d, rr * Rn(1, 1.6), rr, a, 0.6); }
    for (let k = 0; k < 10; k++) { const a = r() * 6.28, d = m * Rn(0.62, 0.85); thBlob(g, m + Math.cos(a) * d, m + Math.sin(a) * d, Rn(3, 8), Rn(3, 7), 0, 0.8); }
  });
  // 14-15 duvar: yönlü sıçrama + aşağı akan izler (doku -Y = aşağı)
  for (let i = 14; i < 16; i++) tile(i, m => {
    const ox = m * 0.45, oy = m * 0.7; thBlob(g, ox, oy, m * 0.2, m * 0.15, 0, 0.75);
    for (let k = 0; k < 40; k++) { const a = Rn(-0.5, 0.5), dd = Math.pow(r(), 0.8) * m * 1.2, rr = Math.max(1.3, 6 * (1 - dd / (m * 1.3)) * Rn(0.5, 1.1)); thDrop(g, ox + Math.cos(a) * dd, oy + Math.sin(a) * dd, rr, a, rr * Rn(1.5, 4), 0.65); }
    for (let k = 0; k < 6; k++) { let x = ox + Rn(-m * 0.15, m * 0.6), y = oy + Rn(0, m * 0.1), w = Rn(2.5, 5), L = Rn(m * 0.4, m * 1.2); for (let s = 0; s < L; s += 2.5) { x += Rn(-0.6, 0.6); thBlob(g, x, y + s, w, w * 1.2, 0, 0.45); } thBlob(g, x, y + L + 2, w * 1.5, w * 1.8, 0, 0.8); }
  });
  g.globalCompositeOperation = 'source-over';
  const { color, height } = bloodFromThickness(th, { seed: 99 });
  // yükseklikten normal (yarım çözünürlükte, yumuşatılmış): ıslak kenar ve kabarık damlalar ışığı yakalasın
  const hs = cv(size / 2), hsg = hs.getContext('2d', { willReadFrequently: true }); hsg.imageSmoothingQuality = 'high'; hsg.drawImage(height, 0, 0, size / 2, size / 2);
  const map = new THREE.CanvasTexture(color); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const normalMap = new THREE.CanvasTexture(normalFrom(hs, 3.5));
  return { map, normalMap, tiles: BLOOD_TILES, grid: 4 };
}

// Beden yaraları atlası 512²: 4x2 karo, her karo 128x256 (delik üstte v=0.75, altında aşağı akan izler)
// 0-1 tabanca girişi, 2-3 tüfek, 4-5 pompalı (yırtık krater), 6 saçma deliği, 7 büyük yırtık
export const WOUND_TILES = { pistol: [0, 1], rifle: [2, 3], shotgun: [4, 5], pellet: [6], gore: [7] };
export function woundAtlas(size = 512) {
  const TW = size / 4, TH = size / 2, c = cv(size), g = c.getContext('2d'), hc = cv(size), hg = hc.getContext('2d', { willReadFrequently: true }), r = prng(777), Rn = (a, b) => a + r() * (b - a);
  hg.fillStyle = '#000'; hg.fillRect(0, 0, size, size);
  // düzensiz kenar: düşük frekanslı sinüs toplamı + küçük pürüz (yıldız değil)
  const edge = (ctx, x, y, rad, rough, fill, sq = 0.92) => {
    const ph = [r() * 6.28, r() * 6.28, r() * 6.28, r() * 6.28], am = [Rn(0.05, 0.14), Rn(0.04, 0.1), Rn(0.02, 0.07), Rn(0.02, 0.05)];
    ctx.fillStyle = fill; ctx.beginPath();
    for (let k = 0; k <= 48; k++) { const a = k / 48 * 6.283; let f = 1 + (am[0] * Math.sin(2 * a + ph[0]) + am[1] * Math.sin(3 * a + ph[1]) + am[2] * Math.sin(5 * a + ph[2]) + am[3] * Math.sin(7 * a + ph[3])) * rough * 2 + (r() - 0.5) * rough * 0.35; ctx.lineTo(x + Math.cos(a) * rad * f, y + Math.sin(a) * rad * f * sq); }
    ctx.fill();
  };
  const soft = (ctx, x, y, rx, ry, col, a0) => { ctx.save(); ctx.translate(x, y); ctx.scale(1, ry / rx); const gr = ctx.createRadialGradient(0, 0, 0, 0, 0, rx); gr.addColorStop(0, `rgba(${col},${a0})`); gr.addColorStop(0.55, `rgba(${col},${a0 * 0.7})`); gr.addColorStop(1, `rgba(${col},0)`); ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, 0, rx, 0, 7); ctx.fill(); ctx.restore(); };
  // akıntı: delikten geniş başlar, ince kollara ayrılır, sonda boncuk
  const run = (x, y, w0, L, dark) => {
    let w = w0;
    for (let s = 0; s < L; s += 1.2) {
      x += Math.sin(s * 0.09 + y) * 0.18 + Rn(-0.25, 0.25); w = Math.max(1.1, w * 0.992 + Rn(-0.05, 0.05));
      const f = s / L; g.fillStyle = `rgba(${(72 - f * 22) * dark | 0},${3},${4},0.88)`; g.beginPath(); g.ellipse(x, y + s, w, 1.4, 0, 0, 7); g.fill();
      hg.fillStyle = 'rgba(190,190,190,0.9)'; hg.beginPath(); hg.ellipse(x, y + s, w * 0.75, 1.2, 0, 0, 7); hg.fill();
    }
    g.fillStyle = `rgba(${60 * dark | 0},2,3,0.95)`; g.beginPath(); g.ellipse(x, y + L, w * 1.5, w * 1.9, 0, 0, 7); g.fill();
    hg.fillStyle = '#fff'; hg.beginPath(); hg.ellipse(x, y + L, w * 1.2, w * 1.6, 0, 0, 7); hg.fill();
  };
  for (let i = 0; i < 8; i++) {
    const kind = i < 2 ? 0 : i < 4 ? 1 : i < 6 ? 2 : i === 6 ? 3 : 4, big = kind === 2 || kind === 4;
    const ox = (i % 4) * TW, oy = (i / 4 | 0) * TH, cx = ox + TW / 2, cy = oy + TH * 0.25;
    for (const ctx of [g, hg]) { ctx.save(); ctx.beginPath(); ctx.rect(ox + 2, oy + 2, TW - 4, TH - 4); ctx.clip(); }
    const hole = [8, 10, 15, 4.5, 19][kind] * Rn(0.85, 1.15), stain = [40, 46, 54, 20, 60][kind] * Rn(0.9, 1.1);
    // 1) kana bulanmış, ıslak leke (kumaşa/deriye emilmiş): koyu bordo, aşağı doğru sarkık
    for (let k = 0; k < 10; k++) { const a = r() * 6.28, d = Rn(0, stain * 0.4); soft(g, cx + Math.cos(a) * d, cy + Math.sin(a) * d * 0.8 + stain * 0.2, stain * Rn(0.4, 0.7), stain * Rn(0.5, 0.85), '48,2,4', 0.5); soft(hg, cx + Math.cos(a) * d, cy + Math.sin(a) * d, stain * 0.55, stain * 0.55, '60,60,60', 0.22); }
    // 2) akıntılar: önce delik altından geniş bir film, sonra 2-4 ince kol
    const nr = kind === 3 ? 1 : 2 + (r() * 3 | 0), sheet = hole * (big ? 1.2 : 0.9);
    g.fillStyle = 'rgba(70,3,4,0.85)'; g.beginPath(); g.ellipse(cx, cy + hole * 1.2, sheet, hole * 1.4, 0, 0, 7); g.fill();
    for (let k = 0; k < nr; k++) run(cx + Rn(-sheet, sheet) * 0.8, cy + hole * 1.5, Rn(1.6, 3.2) * (kind === 3 ? 0.7 : 1), Rn(TH * 0.22, TH * 0.66) * (kind === 3 ? 0.35 : 1), Rn(0.85, 1.1));
    // 3) sıyrık/ezik halkası (kontüzyon): ince koyu kahve-kırmızı
    soft(g, cx, cy, hole * 2.5, hole * 2.3, '58,10,14', 0.65);
    // 4) yırtık doku: koyu kırmızıdan pembe-kırmızıya, kas lifleri, sarımsı yağ kırıntıları
    const torn = hole * (big ? 1.85 : 1.45);
    edge(g, cx, cy, torn, big ? 0.6 : 0.5, 'rgba(92,9,10,0.97)'); edge(hg, cx, cy, torn, 0.6, 'rgba(225,225,225,1)');
    if (big || kind === 1) { g.save(); g.beginPath(); g.arc(cx, cy, torn, 0, 7); g.clip(); for (let k = 0; k < 14; k++) { const a = r() * 6.28; g.strokeStyle = `rgba(${Rn(120, 160) | 0},${Rn(14, 28) | 0},${Rn(16, 26) | 0},0.55)`; g.lineWidth = Rn(0.8, 1.6); g.beginPath(); g.moveTo(cx + Math.cos(a) * hole, cy + Math.sin(a) * hole); g.lineTo(cx + Math.cos(a + Rn(-0.3, 0.3)) * torn, cy + Math.sin(a + Rn(-0.3, 0.3)) * torn); g.stroke(); } g.restore(); }
    for (let k = 0; k < (big ? 18 : 7); k++) { const a = r() * 6.28, d = torn * Rn(0.6, 1.0); g.fillStyle = r() < 0.3 ? 'rgba(150,118,80,0.7)' : `rgba(${Rn(110, 150) | 0},${Rn(12, 26) | 0},${Rn(12, 20) | 0},0.85)`; g.beginPath(); g.ellipse(cx + Math.cos(a) * d, cy + Math.sin(a) * d, Rn(0.8, 2.2), Rn(0.7, 1.6), a, 0, 7); g.fill(); }
    // 5) delik: kenarda koyu kan halkası, içi kapkara ve çökük
    edge(g, cx, cy, hole * 1.2, 0.4, 'rgba(52,2,4,1)');
    edge(g, cx, cy, hole, 0.35, 'rgba(8,0,1,1)'); edge(hg, cx, cy, hole, 0.35, 'rgba(0,0,0,1)');
    if (kind === 3) { for (let k = 0; k < 3; k++) { const x = cx + Rn(-15, 15), y = cy + Rn(-12, 14), h = Rn(2.5, 4); soft(g, x, y, h * 3.2, h * 3.2, '55,6,9', 0.55); edge(g, x, y, h * 1.4, 0.5, 'rgba(92,9,10,0.95)'); edge(g, x, y, h * 0.85, 0.3, 'rgba(8,0,1,1)'); edge(hg, x, y, h, 0.3, 'rgba(0,0,0,1)'); } }
    for (const ctx of [g, hg]) ctx.restore();
  }
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const hb = cv(size / 2), hbg = hb.getContext('2d', { willReadFrequently: true }); hbg.drawImage(hc, 0, 0, size / 2, size / 2);
  const normalMap = new THREE.CanvasTexture(normalFrom(hb, 3));
  return { map, normalMap, tiles: WOUND_TILES, cols: 4, rows: 2 };
}
