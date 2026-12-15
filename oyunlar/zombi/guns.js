// Son Mevzi — silah verileri, yükseltmeler ve kodla kurulan silah/eldiven modelleri.
// Modeller tamamen prosedürel: profil ekstrüzyonu + kesit "loft" (namlu, sürgü, ray, kabza), açıya göre yumuşatılmış normaller,
// tepe rengiyle aşınmış kenarlar, dünya ölçekli kutu-UV ile canvas dokular. Her silah malzeme başına tek mesh'e birleştirilir.
import * as THREE from './three.module.js';

const V3 = THREE.Vector3, V2 = THREE.Vector2;
export const DEG = Math.PI / 180;

export const GUNS = {
  pistol: { id: 'pistol', name: 'Kurt-9', desc: 'Tabanca', slot: 0, price: 0, ammoPrice: 0, dmg: 34, rpm: 420, auto: false, mag: 12, reserve: Infinity, pellets: 1, spread: 0.35, range: 40,
    recoil: { pitch: 0.16, back: 0.03, yaw: 0.04 }, reload: 'mag', shot: 'pistol', hap: [0.55, 45], twoHand: false },
  smg: { id: 'smg', name: 'Şimşek', desc: 'Hafif makineli', slot: 1, price: 900, ammoPrice: 250, dmg: 23, rpm: 800, auto: true, mag: 30, reserve: 150, pellets: 1, spread: 1.0, range: 30,
    recoil: { pitch: 0.06, back: 0.018, yaw: 0.035 }, reload: 'mag', shot: 'smg', hap: [0.4, 30], twoHand: true },
  shotgun: { id: 'shotgun', name: 'Çoban-12', desc: 'Pompalı', slot: 1, price: 1400, ammoPrice: 300, dmg: 22, rpm: 90, auto: false, mag: 6, reserve: 30, pellets: 8, spread: 3.0, range: 18,
    recoil: { pitch: 0.42, back: 0.07, yaw: 0.06 }, reload: 'shell', pump: true, shot: 'shotgun', hap: [1.0, 110], twoHand: true },
  rifle: { id: 'rifle', name: 'Kartal', desc: 'Piyade tüfeği', slot: 1, price: 2200, ammoPrice: 400, dmg: 50, rpm: 620, auto: true, mag: 30, reserve: 150, pellets: 1, spread: 0.4, range: 60,
    recoil: { pitch: 0.09, back: 0.025, yaw: 0.03 }, reload: 'mag', shot: 'rifle', hap: [0.7, 45], twoHand: true }
};
export const UPG = {
  dmg: { name: 'Hasar', mult: [1, 1.35, 1.8, 2.4], cost: [450, 950, 1900] },
  mag: { name: 'Şarjör', mult: [1, 1.34, 1.67], cost: [500, 1100] },
  rec: { name: 'Sekme', mult: [1, 0.68, 0.45], cost: [400, 850] }
};

// =====================================================================
// Prosedürel dokular (yerel tohumlu RNG: tex.js'in dizisini bozmaz)
// =====================================================================
function mkRng(s) { return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function canvas(n) { const c = document.createElement('canvas'); c.width = c.height = n; return c; }
// döşenebilir değer gürültüsü (0..1)
function vnoise(n, p, oct, rnd, fall = 0.5) {
  const out = new Float32Array(n * n); let amp = 1, tot = 0;
  for (let o = 0; o < oct; o++, p *= 2, amp *= fall) {
    const g = new Float32Array(p * p); for (let i = 0; i < g.length; i++) g[i] = rnd();
    for (let y = 0; y < n; y++) {
      const fy = y / n * p, y0 = fy | 0, ty = fy - y0, sy = ty * ty * (3 - 2 * ty), y1 = (y0 + 1) % p;
      for (let x = 0; x < n; x++) {
        const fx = x / n * p, x0 = fx | 0, tx = fx - x0, sx = tx * tx * (3 - 2 * tx), x1 = (x0 + 1) % p;
        const a = g[y0 * p + x0] + (g[y0 * p + x1] - g[y0 * p + x0]) * sx, b = g[y1 * p + x0] + (g[y1 * p + x1] - g[y1 * p + x0]) * sx;
        out[y * n + x] += (a + (b - a) * sy) * amp;
      }
    }
    tot += amp;
  }
  for (let i = 0; i < out.length; i++) out[i] /= tot;
  return out;
}
const _px = [0, 0, 0];
function paintCanvas(n, fn) {
  const c = canvas(n), g = c.getContext('2d'), id = g.createImageData(n, n), d = id.data;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { fn(x, y, _px); const i = (y * n + x) * 4; d[i] = _px[0]; d[i + 1] = _px[1]; d[i + 2] = _px[2]; d[i + 3] = 255; }
  g.putImageData(id, 0, 0); return c;
}
function normalCanvas(h, n, k) {
  const H = (x, y) => h[((y + n) % n) * n + ((x + n) % n)];
  return paintCanvas(n, (x, y, o) => {
    const dx = (H(x - 1, y) - H(x + 1, y)) * k, dy = (H(x, y + 1) - H(x, y - 1)) * k, l = Math.hypot(dx, dy, 1);
    o[0] = (dx / l * 0.5 + 0.5) * 255; o[1] = (dy / l * 0.5 + 0.5) * 255; o[2] = (1 / l * 0.5 + 0.5) * 255;
  });
}
function toTex(c, srgb, tile) { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / tile, 1 / tile); t.anisotropy = 4; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; }
const clamp255 = v => v < 0 ? 0 : v > 255 ? 255 : v;

function gunTextures() {
  const N = 256, rnd = mkRng(7331);
  // --- çelik: ince benek + boyuna fırça izi + birkaç çizik (renk: açık gri, tepe rengiyle boyanır) ---
  const h = vnoise(N, 8, 4, rnd), fine = vnoise(N, 64, 2, rnd);
  const row = new Float32Array(N); for (let y = 0; y < N; y++) row[y] = rnd();
  const brush = (x, y) => (row[y] * 0.6 + row[(y + 1) % N] * 0.4) * (0.6 + 0.8 * h[((y >> 3) * N + x) % (N * N)]);
  const scratch = new Float32Array(N * N);
  for (let i = 0; i < 70; i++) { // ince çizikler
    let x = rnd() * N, y = rnd() * N; const a = (rnd() - 0.5) * 0.5, len = 10 + rnd() * 50, s = 0.3 + rnd() * 0.7;
    for (let t = 0; t < len; t++) { const xi = ((x | 0) % N + N) % N, yi = ((y | 0) % N + N) % N; scratch[yi * N + xi] = Math.max(scratch[yi * N + xi], s); x += Math.cos(a); y += Math.sin(a); }
  }
  const steelMap = paintCanvas(N, (x, y, o) => {
    const i = y * N + x, v = 208 + (h[i] - 0.5) * 50 + (fine[i] - 0.5) * 18 + (brush(x, y) - 0.5) * 22 + scratch[i] * 40;
    o[0] = clamp255(v - 2); o[1] = clamp255(v); o[2] = clamp255(v + 4);
  });
  const steelRough = paintCanvas(N, (x, y, o) => { const i = y * N + x, v = 150 + (h[i] - 0.5) * 120 + (fine[i] - 0.5) * 30 - scratch[i] * 60; o[0] = o[1] = o[2] = clamp255(v); });
  // --- polimer: döküm yüzeyi (portakal kabuğu) ---
  const ph = vnoise(N, 48, 2, rnd), pm = vnoise(N, 6, 3, rnd);
  const polyN = normalCanvas(ph, N, 2.2);
  const polyMap = paintCanvas(N, (x, y, o) => { const i = y * N + x, v = 222 + (pm[i] - 0.5) * 40 + (ph[i] - 0.5) * 14; o[0] = o[1] = o[2] = clamp255(v); });
  // --- kabza tırtığı (stippling): sık, rastgele kabarcıklar ---
  const sh = new Float32Array(N * N);
  for (let i = 0; i < 2600; i++) {
    const cx = rnd() * N, cy = rnd() * N, r = 1.6 + rnd() * 1.8, r2 = r * r;
    for (let yy = -4; yy <= 4; yy++) for (let xx = -4; xx <= 4; xx++) { const d2 = xx * xx + yy * yy; if (d2 > r2) continue; const xi = ((cx + xx | 0) % N + N) % N, yi = ((cy + yy | 0) % N + N) % N; const v = Math.sqrt(1 - d2 / r2); if (v > sh[yi * N + xi]) sh[yi * N + xi] = v; }
  }
  const stipN = normalCanvas(sh, N, 3.2);
  // --- ceviz ağaç: boyuna damar (u yönü silah boyu) ---
  const wn = vnoise(N, 4, 4, rnd), wf = vnoise(N, 32, 2, rnd);
  const woodMap = paintCanvas(N, (x, y, o) => {
    const i = y * N + x, g = (y / N * 18 + wn[i] * 4.0 + (wf[i] - 0.5) * 0.3) % 1, line = Math.pow(Math.abs(Math.sin(g * Math.PI)), 5);
    const t = 0.5 + (wn[i] - 0.5) * 0.5 - line * 0.28 + (wf[i] - 0.5) * 0.1;
    o[0] = clamp255(52 + t * 70); o[1] = clamp255(30 + t * 42); o[2] = clamp255(18 + t * 24);
  });
  // fener merceği: reflektör halkaları + LED
  const lc = canvas(128), lg = lc.getContext('2d');
  const rg = lg.createRadialGradient(64, 64, 2, 64, 64, 64); rg.addColorStop(0, '#fffbe8'); rg.addColorStop(0.12, '#d8d2c0'); rg.addColorStop(0.5, '#8c8a84'); rg.addColorStop(0.85, '#5a5956'); rg.addColorStop(1, '#2a2a2a');
  lg.fillStyle = rg; lg.fillRect(0, 0, 128, 128);
  for (let r = 14; r < 64; r += 5) { lg.strokeStyle = `rgba(255,255,255,${0.10 + 0.06 * Math.sin(r)})`; lg.lineWidth = 1.2; lg.beginPath(); lg.arc(64, 64, r, 0, 7); lg.stroke(); }
  lg.fillStyle = '#ffffff'; lg.beginPath(); lg.arc(64, 64, 7, 0, 7); lg.fill();
  const lampTex = new THREE.CanvasTexture(lc); lampTex.colorSpace = THREE.SRGBColorSpace;
  return {
    lampTex,
    steelMap: toTex(steelMap, true, 0.05), steelRough: toTex(steelRough, false, 0.05),
    polyMap: toTex(polyMap, true, 0.08), polyN: toTex(polyN, false, 0.02), stipN: toTex(stipN, false, 0.026), woodMap: toTex(woodMap, true, 0.32)
  };
}

// ---------- malzemeler ----------
// Ana malzemeler tepe rengi (vertex color) kullanır: aynı malzeme ile mavileştirilmiş çelik, siyah parçalar, pirinç, aşınmış kenar.
export function gunMats(gm) {
  const T = gunTextures();
  const S = o => new THREE.MeshStandardMaterial(o);
  return {
    steel: S({ color: 0xffffff, vertexColors: true, map: T.steelMap, roughnessMap: T.steelRough, roughness: 0.8, metalness: 0.88 }),
    anod: S({ color: 0xffffff, vertexColors: true, map: T.polyMap, roughnessMap: T.steelRough, normalMap: T.polyN, normalScale: new V2(0.2, 0.2), roughness: 0.8, metalness: 0.55 }),
    poly: S({ color: 0xffffff, vertexColors: true, map: T.polyMap, normalMap: T.polyN, normalScale: new V2(0.45, 0.45), roughness: 0.74, metalness: 0.02 }),
    stip: S({ color: 0xffffff, vertexColors: true, normalMap: T.stipN, normalScale: new V2(1.1, 1.1), roughness: 0.9, metalness: 0.0 }),
    wood: S({ color: 0xffffff, vertexColors: true, map: T.woodMap, roughness: 0.46, metalness: 0.0 }),
    bore: new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true }),
    // tepe rengi kullanmayanlar (game.js kovanlar için brass/red kullanır)
    brass: S({ color: 0xc9a45a, roughness: 0.3, metalness: 1.0 }),
    red: S({ color: 0x8a1510, roughness: 0.5, metalness: 0.2 }),
    lens: S({ color: 0x2a4a40, roughness: 0.05, metalness: 0.6, transparent: true, opacity: 0.32, depthWrite: false }),
    dot: new THREE.MeshBasicMaterial({ color: 0xff2a1a }),
    glass: new THREE.MeshBasicMaterial({ color: 0xe8ffd0 }),
    lamp: S({ color: 0xffffff, map: T.lampTex, emissive: 0xfff1d8, emissiveMap: T.lampTex, emissiveIntensity: 0.35, roughness: 0.12, metalness: 0.7 }),
    laserLens: new THREE.MeshBasicMaterial({ color: 0xff3020 }),
    glow: S({ color: 0x331100, emissive: 0xff7a1a, emissiveIntensity: 0, roughness: 0.4, metalness: 0.5 })
  };
}

// =====================================================================
// Geometri araçları
// =====================================================================
const _c = new THREE.Color(), _m4 = new THREE.Matrix4(), _qq = new THREE.Quaternion(), _ee = new THREE.Euler(), _vp = new V3(), _vs = new V3();
const lin = hex => { _c.set(hex); return [_c.r, _c.g, _c.b]; };

// açıya göre yumuşatılmış normaller (dizinsiz geometri): keskin köşeler keskin, eğriler pürüzsüz
function creaseNormals(g, deg) {
  const p = g.attributes.position.array, nT = p.length / 9 | 0, fn = new Float32Array(nT * 3), fa = new Float32Array(nT * 3);
  const map = new Map(), key = i => `${Math.round(p[i] * 4e4)}|${Math.round(p[i + 1] * 4e4)}|${Math.round(p[i + 2] * 4e4)}`;
  for (let t = 0; t < nT; t++) {
    const a = t * 9, e1x = p[a + 3] - p[a], e1y = p[a + 4] - p[a + 1], e1z = p[a + 5] - p[a + 2], e2x = p[a + 6] - p[a], e2y = p[a + 7] - p[a + 1], e2z = p[a + 8] - p[a + 2];
    const cx = e1y * e2z - e1z * e2y, cy = e1z * e2x - e1x * e2z, cz = e1x * e2y - e1y * e2x, l = Math.hypot(cx, cy, cz);
    fa[t * 3] = cx; fa[t * 3 + 1] = cy; fa[t * 3 + 2] = cz;
    if (l > 1e-14) { fn[t * 3] = cx / l; fn[t * 3 + 1] = cy / l; fn[t * 3 + 2] = cz / l; }
    for (let k = 0; k < 3; k++) { const kk = key(a + k * 3); let L = map.get(kk); if (!L) map.set(kk, L = []); L.push(t); }
  }
  const cosT = Math.cos(deg * DEG), N = new Float32Array(p.length);
  for (let t = 0; t < nT; t++) for (let k = 0; k < 3; k++) {
    const i = t * 9 + k * 3, L = map.get(key(i)); let x = 0, y = 0, z = 0;
    for (const u of L) if (fn[t * 3] * fn[u * 3] + fn[t * 3 + 1] * fn[u * 3 + 1] + fn[t * 3 + 2] * fn[u * 3 + 2] >= cosT) { x += fa[u * 3]; y += fa[u * 3 + 1]; z += fa[u * 3 + 2]; }
    const l = Math.hypot(x, y, z) || 1; N[i] = x / l; N[i + 1] = y / l; N[i + 2] = z / l;
    if (x === 0 && y === 0 && z === 0) { N[i] = fn[t * 3]; N[i + 1] = fn[t * 3 + 1]; N[i + 2] = fn[t * 3 + 2]; }
  }
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
}
// tepe rengi: taban renk + yuvarlak kenarlarda aşınma (normalin eksenlerden sapması) + isteğe bağlı fonksiyon
function paint(g, hex, wear, whex, fn) {
  const p = g.attributes.position.array, n = g.attributes.normal.array, C = new Float32Array(p.length), b = lin(hex), w = lin(whex == null ? 0x8c8f94 : whex);
  for (let i = 0; i < p.length; i += 3) {
    let f = 0;
    if (wear) { const m = 1 - Math.max(Math.abs(n[i]), Math.abs(n[i + 1]), Math.abs(n[i + 2])); f = Math.min(1, Math.max(0, (m - 0.1) / 0.16)) * wear; }
    C[i] = b[0] + (w[0] - b[0]) * f; C[i + 1] = b[1] + (w[1] - b[1]) * f; C[i + 2] = b[2] + (w[2] - b[2]) * f;
    if (fn) fn(p[i], p[i + 1], p[i + 2], C, i);
  }
  g.setAttribute('color', new THREE.BufferAttribute(C, 3));
}
function merge(gs) {
  let n = 0; for (const g of gs) n += g.attributes.position.count;
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3); let o = 0;
  for (const g of gs) { P.set(g.attributes.position.array, o); N.set(g.attributes.normal.array, o); C.set(g.attributes.color.array, o); o += g.attributes.position.count * 3; }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(P, 3)); out.setAttribute('normal', new THREE.BufferAttribute(N, 3)); out.setAttribute('color', new THREE.BufferAttribute(C, 3));
  boxUV(out); out.computeBoundingSphere(); return out;
}
// dünya ölçekli kutu izdüşümü UV (üçgen başına baskın eksen): doku her parçada aynı ölçekte
function boxUV(g) {
  const p = g.attributes.position.array, uv = new Float32Array(p.length / 3 * 2);
  for (let a = 0; a < p.length; a += 9) {
    const e1x = p[a + 3] - p[a], e1y = p[a + 4] - p[a + 1], e1z = p[a + 5] - p[a + 2], e2x = p[a + 6] - p[a], e2y = p[a + 7] - p[a + 1], e2z = p[a + 8] - p[a + 2];
    const nx = Math.abs(e1y * e2z - e1z * e2y), ny = Math.abs(e1z * e2x - e1x * e2z), nz = Math.abs(e1x * e2y - e1y * e2x);
    for (let k = 0; k < 3; k++) {
      const i = a + k * 3, j = (a / 3 + k) * 2;
      if (nx >= ny && nx >= nz) { uv[j] = p[i + 2]; uv[j + 1] = p[i + 1]; }
      else if (ny >= nz) { uv[j] = p[i + 2]; uv[j + 1] = p[i]; }
      else { uv[j] = p[i]; uv[j + 1] = p[i + 1]; }
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

// Kesit loft'u: sec = [[x,y]...] kesit, st = [{z, s|sx|sy, x, y}] istasyonlar. Aynı z'de ölçek değişimi keskin basamak (tırtık, kron) üretir.
// İstasyonlar kapalı döngü oluşturabilir (et kalınlıklı halka/tüp). inside: iç yüzey (namlu deliği).
function loft(sec, st, capA = true, capB = true, inside = false) {
  let area = 0; for (let j = 0; j < sec.length; j++) { const a = sec[j], b = sec[(j + 1) % sec.length]; area += a[0] * b[1] - b[0] * a[1]; }
  if (area < 0) sec = sec.slice().reverse();
  const n = sec.length, pos = [];
  const P = (i, j) => { const s = st[i], q = sec[j]; const sx = s.sx ?? s.s ?? 1, sy = s.sy ?? s.s ?? 1; return [(s.x || 0) + q[0] * sx, (s.y || 0) + q[1] * sy, s.z]; };
  let dz0 = 0; for (let i = 1; i < st.length && !dz0; i++) dz0 = st[i].z - st[i - 1].z;
  const flip = (dz0 < 0) !== inside;
  for (let i = 0; i < st.length - 1; i++) for (let j = 0; j < n; j++) {
    const j1 = (j + 1) % n, a = P(i, j), b = P(i, j1), c = P(i + 1, j1), d = P(i + 1, j);
    if (flip) pos.push(...a, ...c, ...b, ...a, ...d, ...c); else pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  }
  const cap = (i, want) => {
    const tris = THREE.ShapeUtils.triangulateShape(sec.map(q => new V2(q[0], q[1])), []);
    for (const t of tris) {
      const A = P(i, t[0]), B = P(i, t[1]), C = P(i, t[2]);
      const nz = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
      if ((nz > 0) === (want > 0)) pos.push(...A, ...B, ...C); else pos.push(...A, ...C, ...B);
    }
  };
  const L = st.length - 1;
  if (capA) { let k = 1; while (k < L && st[k].z === st[0].z) k++; cap(0, (st[0].z - st[k].z) * (inside ? -1 : 1)); }
  if (capB) { let k = L - 1; while (k > 0 && st[k].z === st[L].z) k--; cap(L, (st[L].z - st[k].z) * (inside ? -1 : 1)); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); return g;
}
const circ = (n = 16, a0 = 0) => { const o = []; for (let i = 0; i < n; i++) { const a = a0 + i / n * Math.PI * 2; o.push([Math.cos(a), Math.sin(a)]); } return o; };
// yuvarlatılmış dikdörtgen kesit (merkezli), sağ alt köşeden saat yönü tersine
function rrect(w, h, r, k = 3) {
  const o = [], x = w / 2 - r, y = h / 2 - r, C = [[x, -y, -90], [x, y, 0], [-x, y, 90], [-x, -y, 180]];
  for (const [cx, cy, a0] of C) for (let i = 0; i <= k; i++) { const a = (a0 + i / k * 90) * DEG; o.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
  return o;
}
// sağ duvarında pencere (atım yuvası) olan yuvarlatılmış dikdörtgen: y0..y1 arası, x=xd derinliğe kadar
function rrectPortR(w, h, r, y0, y1, xd, k = 3) {
  const o = rrect(w, h, r, k), i = k + 1; // sağ kenar: o[k] (alt sağ, üst köşe başı) -> o[k+1]
  return [...o.slice(0, i), [w / 2, y0], [xd, y0], [xd, y1], [w / 2, y1], ...o.slice(i)];
}
// profil ekstrüzyonu: pts (z,y) yolu; [z,y] düz, ['q',cz,cy,z,y] eğri; genişlik w (x), pah b
function prof(pts, w, b = 0.001, holes = [], seg = 6, bs = 2) {
  const path = (P, arr) => { P.moveTo(arr[0][0], arr[0][1]); for (let i = 1; i < arr.length; i++) { const q = arr[i]; if (q[0] === 'q') P.quadraticCurveTo(q[1], q[2], q[3], q[4]); else P.lineTo(q[0], q[1]); } return P; };
  const sh = path(new THREE.Shape(), pts); for (const h of holes) sh.holes.push(path(new THREE.Path(), h));
  const d = Math.max(1e-4, w - 2 * b);
  let g = new THREE.ExtrudeGeometry(sh, b > 0 ? { depth: d, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: bs, curveSegments: seg } : { depth: w, bevelEnabled: false, curveSegments: seg });
  g.deleteAttribute('uv'); g.deleteAttribute('normal'); if (g.index) g = g.toNonIndexed();
  g.rotateY(-Math.PI / 2); g.computeBoundingBox(); g.translate(-(g.boundingBox.min.x + g.boundingBox.max.x) / 2, 0, 0);
  return g;
}
const boxG = (w, h, d) => { const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(); g.deleteAttribute('uv'); g.deleteAttribute('normal'); return g; };
const cylZ = (r, len, n = 16, z0 = 0) => loft(circ(n), [{ z: z0 + len / 2, s: r }, { z: z0 - len / 2, s: r }]);
// et kalınlıklı halka/tüp (z0 arka -> z1 ön)
const tube = (ro, ri, z0, z1, n = 20) => loft(circ(n), [{ z: z0, s: ro }, { z: z1, s: ro }, { z: z1, s: ri }, { z: z0, s: ri }, { z: z0, s: ro }], false, false);
const sphereG = (r, ws = 10, hs = 7) => { const g = new THREE.SphereGeometry(r, ws, hs).toNonIndexed(); g.deleteAttribute('uv'); return g; };

// parça toplayıcı: malzeme+grup başına birleştirir
class Kit {
  constructor() { this.L = []; }
  add(group, mat, geo, o = {}) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (o.crease !== false) creaseNormals(g, o.crease || 34); else if (!g.attributes.normal) g.computeVertexNormals();
    paint(g, o.c == null ? 0xffffff : o.c, o.round ? 0 : (o.wear || 0), o.wc, o.fn);
    if (o.p || o.r || o.s) {
      _vp.set(...(o.p || [0, 0, 0])); _qq.setFromEuler(_ee.set(...(o.r || [0, 0, 0]))); const s = o.s || 1; _vs.set(s, s, s);
      if (Array.isArray(s)) _vs.set(...s);
      g.applyMatrix4(_m4.compose(_vp, _qq, _vs));
    }
    this.L.push({ group, mat, g }); return g;
  }
  build(M, shadow = true) {
    const by = new Map();
    for (const e of this.L) { const k = e.group.uuid + '|' + e.mat; let B = by.get(k); if (!B) by.set(k, B = { group: e.group, mat: e.mat, gs: [] }); B.gs.push(e.g); }
    const out = [];
    for (const B of by.values()) { const m = new THREE.Mesh(merge(B.gs), M[B.mat]); m.castShadow = shadow && B.mat !== 'bore' && !M[B.mat].transparent; B.group.add(m); out.push(m); }
    return out;
  }
}

// ---------- renk paleti (sRGB) ----------
const BLUED = 0x232528, BLUED_W = 0x7d8085, BLK = 0x16171a, HOOD = 0x4a4c50, POLY = 0x1c1d1f, TAN = 0x7a6748, ANOD = 0x202124, ANOD_W = 0x62656a, BRASS = 0xc9a050, RUBBER = 0x111111;
// namlu deliği rengi: ağza yakın koyu gri, içeri doğru siyah
const boreFn = (zMouth, depth) => (x, y, z, C, i) => { const t = Math.min(1, Math.abs(z - zMouth) / depth), v = 0.05 * (1 - t) * (1 - t); C[i] = v; C[i + 1] = v; C[i + 2] = v * 1.05; };

// ---------- ortak alt parçalar ----------
// namlu ağzı: dış gövde + kron pahı + görünür delik (içi koyu, dibi kapalı)
function muzzleBore(K, g, y, zFace, rOut, rBore, depth, opt = {}) {
  const n = opt.n || 20, x = opt.x || 0;
  K.add(g, 'steel', loft(circ(n), [{ z: zFace + (opt.len || 0.02), s: rOut, x, y }, { z: zFace + 0.0012, s: rOut, x, y }, { z: zFace, s: rOut - 0.0007, x, y }, { z: zFace, s: rBore + 0.0006, x, y }, { z: zFace + 0.0005, s: rBore, x, y }], false, false), { c: opt.c || BLUED, crease: 40, fn: (px, py, pz, C, i) => { if (pz < zFace + 0.0011) { C[i] = C[i] * 0.4 + 0.12; C[i + 1] = C[i + 1] * 0.4 + 0.12; C[i + 2] = C[i + 2] * 0.4 + 0.125; } } }); // kron aşınmış
  K.add(g, 'bore', loft(circ(n), [{ z: zFace + 0.0005, s: rBore, x, y }, { z: zFace + depth, s: rBore, x, y }], false, true, true), { fn: boreFn(zFace, depth), crease: 60 });
}
// Picatinny ray: kesit tabanı y0'da, z0 -> z1 (z1 < z0), diş aralığı 10 mm
function picRail(K, g, mat, x, y0, z0, z1, rot = 0, col = ANOD) {
  const sec = [[0.0105, 0], [0.0105, 0.0018], [0.0078, 0.004], [0.0078, 0.0056], [-0.0078, 0.0056], [-0.0078, 0.004], [-0.0105, 0.0018], [-0.0105, 0]];
  const st = [{ z: z0, s: 1 }]; let z = z0 - 0.004;
  while (z - 0.0053 > z1 + 0.002) { st.push({ z, s: 1 }, { z, sx: 1, sy: 0.6 }, { z: z - 0.0053, sx: 1, sy: 0.6 }, { z: z - 0.0053, s: 1 }); z -= 0.0101; }
  st.push({ z: z1, s: 1 });
  K.add(g, mat, loft(sec, st), { c: col, wear: 0.7, wc: ANOD_W, p: [x, y0, 0], r: [0, 0, rot], crease: 30 });
}
// tüp tipi nokta nişangâh: yuva + lens + kırmızı nokta, raya bağlı
function redDot(K, g, y0, zc, len = 0.06) {
  const r = 0.0145, yc = y0 + 0.0215, z0 = zc + len / 2, z1 = zc - len / 2;
  K.add(g, 'anod', loft(circ(22), [{ z: z0, s: r, y: yc }, { z: z1 + 0.012, s: r, y: yc }, { z: z1 + 0.011, s: r + 0.0012, y: yc }, { z: z1, s: r + 0.0012, y: yc }, { z: z1, s: r - 0.0012, y: yc }, { z: z0, s: r - 0.0016, y: yc }, { z: z0, s: r, y: yc }], false, false), { round: true, c: ANOD, wear: 0.8, wc: ANOD_W, crease: 40 });
  K.add(g, 'anod', cylZ(0.0062, 0.012, 14), { round: true, c: ANOD, wear: 0.6, wc: ANOD_W, r: [-Math.PI / 2, 0, 0], p: [0, yc + r + 0.003, zc + 0.004] }); // yükseklik ayar kulesi
  K.add(g, 'anod', cylZ(0.0062, 0.012, 14), { round: true, c: ANOD, wear: 0.6, wc: ANOD_W, r: [0, Math.PI / 2, 0], p: [r + 0.003, yc, zc + 0.004] });
  K.add(g, 'anod', boxG(0.021, 0.012, len * 0.55), { c: ANOD, wear: 0.5, wc: ANOD_W, p: [0, y0 + 0.006, zc] }); // ray kelepçesi
  K.add(g, 'steel', boxG(0.026, 0.004, 0.008), { c: BLK, p: [0.002, y0 + 0.004, zc + 0.008] }); // kelepçe cıvatası
  const lens = new THREE.Mesh(new THREE.CircleGeometry(r - 0.0015, 20), null); lens.position.set(0, yc, zc - 0.006); lens.userData.mat = 'lens';
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.0011, 6, 4), null); dot.position.set(0, yc, zc - 0.0065); dot.userData.mat = 'dot';
  return [lens, dot];
}
// fener + lazer gövdesi. side: 0 altta (tabanca), 1 sağ yanda (ray). Döndürülen noktalar: flash (fener merceği), laser (yayıcı)
function lightLaser(K, g, extra, cx, cy, zf, len) {
  const zb = zf + len, rl = 0.0105;
  // fener tüpü
  K.add(g, 'anod', loft(circ(20), [{ z: zb, s: rl * 0.8, x: cx, y: cy }, { z: zb - 0.004, s: rl, x: cx, y: cy }, { z: zf + 0.012, s: rl, x: cx, y: cy }, { z: zf + 0.010, s: rl + 0.0015, x: cx, y: cy }, { z: zf, s: rl + 0.0015, x: cx, y: cy }, { z: zf, s: rl - 0.0006, x: cx, y: cy }, { z: zf + 0.002, s: rl - 0.0008, x: cx, y: cy }], true, false), { round: true, c: ANOD, wear: 0.8, wc: ANOD_W, crease: 40 });
  for (let i = 0; i < 4; i++) K.add(g, 'anod', loft(circ(20), [{ z: zb - 0.008 - i * 0.004, s: rl, x: cx, y: cy }, { z: zb - 0.008 - i * 0.004, s: rl + 0.0006, x: cx, y: cy }, { z: zb - 0.010 - i * 0.004, s: rl + 0.0006, x: cx, y: cy }, { z: zb - 0.010 - i * 0.004, s: rl, x: cx, y: cy }], false, false), { round: true, c: ANOD, crease: 40 }); // soğutma halkaları
  const lamp = new THREE.Mesh(new THREE.CircleGeometry(rl - 0.0008, 20), null); lamp.position.set(cx, cy, zf + 0.0015); lamp.rotation.y = Math.PI; lamp.userData.mat = 'lamp'; extra.push(lamp);
  // lazer modülü (fenerin altında)
  const ly = cy - rl - 0.0042;
  K.add(g, 'anod', loft(rrect(0.012, 0.0085, 0.0025), [{ z: zb - 0.006, s: 1, x: cx, y: ly }, { z: zf + 0.004, s: 1, x: cx, y: ly }, { z: zf + 0.001, sx: 0.85, sy: 0.8, x: cx, y: ly }]), { c: ANOD, wear: 0.8, wc: ANOD_W });
  K.add(g, 'steel', tube(0.0024, 0.0016, zf + 0.002, zf + 0.0004, 14), { round: true, c: BLK, p: [cx, ly, 0], crease: 40 });
  const ll = new THREE.Mesh(new THREE.CircleGeometry(0.0016, 12), null); ll.position.set(cx, ly, zf + 0.0012); ll.rotation.y = Math.PI; ll.userData.mat = 'laserLens'; extra.push(ll);
  return { flash: new V3(cx, cy, zf - 0.002), laser: new V3(cx, ly, zf) };
}
// küçük yuvarlak pim başları (iki yan)
function pins(K, g, list, w, col = BLK) { for (const [z, y, r] of list) K.add(g, 'steel', cylZ(r || 0.0015, w, 10), { round: true, c: col, r: [0, Math.PI / 2, 0], p: [0, y, z] }); }

// =====================================================================
// Şarjörler (silahta ve elde/yerde aynı geometri)
// =====================================================================
const MAG_ROT = { pistol: -0.15, smg: 0, rifle: 0 };
function buildMagInto(K, grp, kind) {
  if (kind === 'pistol') {
    K.add(grp, 'steel', loft(rrect(0.021, 0.031, 0.006, 3), [{ z: 0.050, s: 1 }, { z: -0.044, s: 1 }]).rotateX(-Math.PI / 2), { c: 0x26282b, wear: 0.9, wc: BLUED_W });
    K.add(grp, 'steel', boxG(0.0012, 0.004, 0.004), { c: 0x050505, p: [0.0, -0.01, 0.0156] }); // tanık deliği
    K.add(grp, 'poly', prof([[-0.0172, -0.043], [0.0175, -0.043], [0.0185, -0.050], [0.0165, -0.0535], [-0.0185, -0.0535], [-0.0195, -0.048]], 0.0245, 0.0015), { c: POLY });
    K.add(grp, 'steel', loft(circ(12), [{ z: 0.0095, s: 0.0046 }, { z: -0.004, s: 0.0046 }, { z: -0.008, s: 0.0035 }, { z: -0.0102, s: 0.0012 }]), { round: true, c: BRASS, p: [0, 0.0475, -0.003], crease: 50 });
  } else if (kind === 'smg') {
    const body = [[-0.0165, 0.02], ['q', -0.0185, -0.07, -0.033, -0.148], [0.0035, -0.150], ['q', 0.013, -0.075, 0.0165, 0.02]];
    K.add(grp, 'steel', prof(body, 0.0215, 0.0018, [], 10), { c: 0x232427, wear: 0.9, wc: BLUED_W });
    for (const s of [-1, 1]) K.add(grp, 'steel', prof([[-0.008, 0.0], ['q', -0.011, -0.06, -0.022, -0.125], [-0.018, -0.125], ['q', -0.007, -0.06, -0.004, 0.0]], 0.0006, 0, [], 8), { c: 0x2c2e31, p: [s * 0.0109, 0, 0] }); // yan nervür
    K.add(grp, 'poly', prof([[-0.0355, -0.1455], [0.0055, -0.1485], [0.0050, -0.1585], [-0.0375, -0.1555]], 0.0255, 0.0016), { c: POLY });
    K.add(grp, 'steel', loft(circ(12), [{ z: 0.0095, s: 0.0046 }, { z: -0.004, s: 0.0046 }, { z: -0.008, s: 0.0035 }, { z: -0.0102, s: 0.0012 }]), { round: true, c: BRASS, p: [0, 0.0205, 0.002], crease: 50 });
  } else if (kind === 'rifle') {
    const body = [[-0.031, 0.021], [-0.032, -0.03], ['q', -0.036, -0.11, -0.066, -0.162], [-0.004, -0.170], ['q', 0.021, -0.11, 0.028, -0.03], [0.029, 0.021]];
    K.add(grp, 'anod', prof(body, 0.0222, 0.0016, [], 10), { c: 0x3a3b3a, wear: 0.9, wc: 0x8a8c8e });
    for (const s of [-1, 1]) K.add(grp, 'anod', prof([[-0.012, 0.004], [-0.013, -0.03], ['q', -0.017, -0.10, -0.040, -0.145], [-0.033, -0.148], ['q', -0.010, -0.10, -0.006, -0.03], [-0.006, 0.004]], 0.0006, 0, [], 8), { c: 0x434443, p: [s * 0.0113, 0, 0] });
    K.add(grp, 'poly', prof([[-0.069, -0.1595], [-0.002, -0.1675], [-0.0005, -0.1765], [-0.071, -0.1685]], 0.026, 0.0016), { c: POLY });
    K.add(grp, 'steel', loft(circ(12), [{ z: 0.012, s: 0.0029 }, { z: -0.008, s: 0.0029 }, { z: -0.015, s: 0.0019 }, { z: -0.019, s: 0.0007 }]), { round: true, c: BRASS, p: [0, 0.0235, 0.004], crease: 50 });
  } else { // av fişeği
    K.add(grp, 'red', cylZ(0.0095, 0.05, 16, 0.006).rotateX(Math.PI / 2), { crease: 40 });
    K.add(grp, 'brass', loft(circ(16), [{ z: 0.0, s: 0.0098 }, { z: -0.016, s: 0.0098 }, { z: -0.016, s: 0.0103 }, { z: -0.0175, s: 0.0103 }]).rotateX(-Math.PI / 2), { p: [0, -0.019, 0], crease: 40 });
  }
}

// =====================================================================
// Silahlar. Silah uzayı: -Z ileri, kabza kökeni (kumanda tutamağı) orijinde.
// parts: slide (geri giden sürgü/kilit), mag, pump, sideShells. pts: muzzle, magwell, eject, rack, fore, flash, counter, laser, magRest, magRot
// =====================================================================
// Model kurulumu pahalı (loft + kırışık normalleri, ~150-300 ms); her (malzeme seti, tür) için bir kez kurulur,
// sonraki çağrılar geometri ve malzemeyi paylaşan kopya döndürür (satın alma anında takılma olmaz).
// İlk çağrıdan sonra diğer türler zamanlayıcıyla, birer birer arka planda hazırlanır.
const _gunCache = new WeakMap(), GUN_KINDS = ['pistol', 'smg', 'rifle', 'shotgun'];
function gunProto(kind, M) {
  let C = _gunCache.get(M);
  if (!C) {
    _gunCache.set(M, C = {});
    let i = 0; const next = () => { while (i < GUN_KINDS.length && C[GUN_KINDS[i]]) i++; if (i < GUN_KINDS.length) { gunProto(GUN_KINDS[i], M); setTimeout(next, 60); } };
    if (typeof setTimeout === 'function') setTimeout(next, 60);
  }
  if (!C[kind]) {
    const m = buildGunRaw(kind, M);
    for (const k in m.parts) m.parts[k].name = '__part_' + k;
    if (m.glow[0]) m.glow[0].name = '__glow';
    C[kind] = m;
  }
  return C[kind];
}
export function buildGun(kind, M) {
  const src = gunProto(kind, M), g = src.group.clone(true), parts = {}, pts = {}, glow = [];
  g.traverse(o => {
    if (o.name.startsWith('__part_')) parts[o.name.slice(7)] = o;
    else if (o.name === '__glow') { o.material = o.material.clone(); glow.push(o); }
  });
  for (const k in src.pts) pts[k] = src.pts[k] && src.pts[k].clone ? src.pts[k].clone() : src.pts[k];
  return { group: g, parts, pts, glow, kind };
}
function buildGunRaw(kind, M) {
  const g = new THREE.Group(), P = {}, pts = {}, glow = [], extra = [], K = new Kit();
  const glowGeo = [];
  if (kind === 'pistol') {
    const Y = 0.062;
    // ---- sürgü (hareketli): sabit kesit loft; ön/arka tırtıklar gerçek oyuk, atım yuvası kesik kesit ----
    const slide = new THREE.Group(); slide.position.set(0, Y, -0.045); g.add(slide); P.slide = slide;
    const SZ = 0.045, sec = [[0.01275, -0.0145], [0.01275, 0.0105], [0.0122, 0.0135], [0.0104, 0.0158], [0.0074, 0.0172], [0.0035, 0.0176], [-0.0035, 0.0176], [-0.0074, 0.0172], [-0.0104, 0.0158], [-0.0122, 0.0135], [-0.01275, 0.0105], [-0.01275, -0.0145]];
    const port = [[0.01275, -0.0145], [0.01275, 0.0045], [-0.0045, 0.0045], [-0.0045, 0.0176], [-0.0074, 0.0172], [-0.0104, 0.0158], [-0.0122, 0.0135], [-0.01275, 0.0105], [-0.01275, -0.0145]];
    const grooves = (st, z0, z1, w, pitch) => { for (let z = z0; z + w <= z1 + 1e-6; z += pitch) st.push({ z: z + SZ, s: 1 }, { z: z + SZ, sx: 0.925 }, { z: z + w + SZ, sx: 0.925 }, { z: z + w + SZ, s: 1 }); };
    const F = -0.140, PF = -0.052, PR = -0.014, R = 0.048;
    const stF = [{ z: F + SZ, sx: 0.88, sy: 0.86 }, { z: F + 0.0028 + SZ, s: 1 }]; grooves(stF, -0.127, -0.104, 0.0016, 0.0047); stF.push({ z: PF + SZ, s: 1 });
    const stR = [{ z: PR + SZ, s: 1 }]; grooves(stR, 0.0165, 0.0445, 0.0019, 0.0040); stR.push({ z: R - 0.0025 + SZ, s: 1 }, { z: R + SZ, sx: 0.93, sy: 0.9 });
    const SL = { c: BLUED, wear: 0.95, wc: BLUED_W, crease: 30 };
    K.add(slide, 'steel', loft(sec, stF), SL);
    K.add(slide, 'steel', loft(port, [{ z: PF + SZ }, { z: PR + SZ }], false, false), SL);
    K.add(slide, 'steel', loft(sec, stR), SL);
    // namlu kapağı (yuvada görünür) + yatak boşluğu
    K.add(slide, 'steel', boxG(0.0164, 0.0118, 0.026), { c: HOOD, wear: 0.5, wc: 0x9a9da2, p: [0.0037, 0.0105, -0.039 + SZ] });
    K.add(slide, 'bore', boxG(0.0168, 0.0016, 0.0115), { p: [0.0037, 0.0052, -0.0198 + SZ], fn: (x, y, z, C, i) => { C[i] = C[i + 1] = C[i + 2] = 0.012; } });
    K.add(slide, 'steel', boxG(0.0008, 0.0036, 0.013), { c: BLK, p: [0.0129, 0.0022, -0.0065 + SZ] }); // tırnak (extractor)
    K.add(slide, 'poly', boxG(0.0105, 0.0135, 0.0006), { c: 0x0e0e0f, p: [0, 0.0012, R + 0.0001 + SZ] }); // arka kapak
    // gez ve arpacık (beyaz noktalı)
    const rs = [[0.0085, 0], [0.0085, 0.0052], [0.0017, 0.0052], [0.0017, 0.0021], [-0.0017, 0.0021], [-0.0017, 0.0052], [-0.0085, 0.0052], [-0.0085, 0]];
    K.add(slide, 'steel', loft(rs, [{ z: 0.0335 + SZ, sx: 1, sy: 0.35, y: 0.0172 }, { z: 0.0372 + SZ, s: 1, y: 0.0172 }, { z: 0.0425 + SZ, s: 1, y: 0.0172 }]), { c: BLK, wear: 0.5, crease: 30 });
    K.add(slide, 'steel', loft([[0.0016, 0], [0.0016, 0.0049], [0.0009, 0.0058], [-0.0009, 0.0058], [-0.0016, 0.0049], [-0.0016, 0]], [{ z: -0.1325 + SZ, sx: 1, sy: 0.45, y: 0.0172 }, { z: -0.1290 + SZ, s: 1, y: 0.0172 }, { z: -0.1250 + SZ, s: 1, y: 0.0172 }]), { c: BLK, crease: 30 });
    for (const x of [-0.0047, 0.0047]) K.add(slide, 'glass', cylZ(0.0009, 0.0006, 10), { p: [x, 0.0172 + 0.0034, 0.0428 + SZ], crease: false });
    K.add(slide, 'glass', cylZ(0.0009, 0.0006, 10), { p: [0, 0.0172 + 0.0037, -0.1247 + SZ], crease: false });
    // ön yüz: namlu boşluğu halkası, kılavuz yay deliği
    K.add(slide, 'bore', new THREE.CircleGeometry(0.0079, 20).rotateY(Math.PI), { p: [0, 0, F - 0.00015 + SZ], fn: (x, y, z, C, i) => { C[i] = C[i + 1] = C[i + 2] = 0.01; }, crease: false });
    K.add(slide, 'bore', new THREE.CircleGeometry(0.0033, 14).rotateY(Math.PI), { p: [0, -0.0097, F - 0.00015 + SZ], fn: (x, y, z, C, i) => { C[i] = C[i + 1] = C[i + 2] = 0.01; }, crease: false });
    // ---- namlu (sabit: sürgü geri kilitlenince açıkta kalır) ----
    K.add(g, 'steel', cylZ(0.0068, 0.05, 20, -0.122), { round: true, c: HOOD, wear: 0.4, wc: 0x9a9da2, p: [0, Y, 0], crease: 40 });
    muzzleBore(K, g, Y, -0.1492, 0.0068, 0.0046, 0.03, { c: HOOD, len: 0.002 });
    K.add(g, 'steel', cylZ(0.0022, 0.04, 10, -0.118), { round: true, c: 0x55585c, p: [0, Y - 0.0097, 0], crease: 40 }); // kılavuz çubuğu
    // ---- gövde (polimer) ----
    K.add(g, 'poly', prof([[-0.1325, 0.0466], [-0.1325, 0.0345], [-0.130, 0.0315], [0.028, 0.0315], ['q', 0.040, 0.0318, 0.0472, 0.0405], [0.0472, 0.0466]], 0.0215, 0.0012), { c: POLY, wear: 0.25, wc: 0x3a3b3d });
    K.add(g, 'poly', prof([[-0.0582, 0.032], [-0.0618, 0.010], ['q', -0.0626, -0.0025, -0.052, -0.0028], [-0.013, -0.0028], [-0.006, 0.032]], 0.0118, 0.0022, [[[-0.0540, 0.0285], [-0.0565, 0.0105], ['q', -0.0569, 0.0036, -0.0505, 0.0036], [-0.0138, 0.0036], [-0.0108, 0.0285]]]), { c: POLY, wear: 0.25, wc: 0x3a3b3d });
    const grip = [[-0.011, 0.033], [-0.0078, 0.004], ['q', -0.0052, -0.012, -0.0028, -0.022], ['q', -0.0005, -0.030, 0.0012, -0.040], ['q', 0.0032, -0.054, 0.0068, -0.0615], [0.0085, -0.0645], [0.0485, -0.0615], ['q', 0.0452, -0.030, 0.0405, 0.004], ['q', 0.0418, 0.020, 0.0462, 0.031], ['q', 0.0420, 0.041, 0.030, 0.041], [-0.006, 0.041]];
    K.add(g, 'poly', prof(grip, 0.0292, 0.0062, [], 10, 3), { c: POLY, wear: 0.3, wc: 0x3a3b3d });
    K.add(g, 'stip', prof([[-0.0040, 0.019], [-0.0020, -0.006], ['q', 0.0010, -0.030, 0.0050, -0.046], ['q', 0.0075, -0.0545, 0.0115, -0.0555], [0.0425, -0.0535], ['q', 0.0385, -0.026, 0.0352, 0.004], [0.0355, 0.019]], 0.0298, 0.0035, [], 8, 3), { c: 0x202123 });
    // kabza tabanı açık şarjör yuvası (koyu)
    K.add(g, 'bore', boxG(0.019, 0.0008, 0.031), { p: [0, -0.0628, 0.0282], r: [-0.07, 0, 0], fn: (x, y, z, C, i) => { C[i] = C[i + 1] = C[i + 2] = 0.006; } });
    // tetik, pimler, kilit kolları, şarjör düğmesi, ray
    K.add(g, 'poly', prof([[-0.0312, 0.0305], [-0.0336, 0.023], ['q', -0.0374, 0.0125, -0.0362, 0.0068], [-0.0338, 0.0058], ['q', -0.0322, 0.013, -0.0288, 0.023], [-0.0276, 0.0305]], 0.0058, 0.0012), { c: 0x141414 });
    K.add(g, 'poly', boxG(0.0012, 0.008, 0.0014), { c: 0x2a2a2a, p: [0, 0.0145, -0.0365], r: [0.25, 0, 0] }); // tetik emniyeti
    pins(K, g, [[-0.022, 0.0358], [0.012, 0.0385], [-0.005, 0.0255]], 0.0222);
    K.add(g, 'steel', boxG(0.0012, 0.0034, 0.016), { c: BLK, wear: 0.6, p: [-0.0113, 0.0425, -0.030] }); // sürgü kilidi
    for (const s of [-1, 1]) K.add(g, 'steel', boxG(0.0012, 0.0026, 0.0065), { c: BLK, p: [s * 0.0112, 0.0388, -0.050] }); // söküm kolu
    K.add(g, 'poly', loft(rrect(0.0065, 0.0075, 0.002), [{ z: 0, s: 1 }, { z: -0.0022, s: 0.9 }]).rotateY(Math.PI / 2), { c: 0x232425, p: [-0.0146, 0.020, -0.0035] });
    // fener + lazer ünitesi (ray kelepçesiyle)
    K.add(g, 'anod', boxG(0.021, 0.004, 0.034), { c: ANOD, p: [0, 0.0300, -0.108] });
    const ll = lightLaser(K, g, extra, 0, 0.0185, -0.1355, 0.046);
    K.add(g, 'anod', loft(rrect(0.0215, 0.020, 0.005), [{ z: -0.093, s: 1, y: 0.0205 }, { z: -0.122, s: 1, y: 0.0205 }]), { c: ANOD, wear: 0.8, wc: ANOD_W });
    for (const s of [-1, 1]) K.add(g, 'anod', boxG(0.003, 0.0085, 0.0065), { c: ANOD, wear: 0.6, wc: ANOD_W, p: [s * 0.0095, 0.0135, -0.0875], r: [0.4, 0, 0] }); // basma pedalları
    glowGeo.push([0.0006, 0.0012, 0.066, 0.0109, 0.0405, -0.090], [0.0006, 0.0012, 0.066, -0.0109, 0.0405, -0.090]);
    // ---- şarjör ----
    const mag = new THREE.Group(); mag.position.set(0, -0.0145, 0.0212); mag.rotation.x = MAG_ROT.pistol; g.add(mag); P.mag = mag;
    buildMagInto(K, mag, 'pistol');
    pts.muzzle = new V3(0, Y, -0.150); pts.magwell = new V3(0, -0.072, 0.031); pts.eject = new V3(0.017, 0.073, -0.033);
    pts.rack = new V3(0, 0.07, 0.032); pts.fore = new V3(0, -0.03, -0.01); pts.flash = ll.flash; pts.laser = ll.laser; pts.counter = new V3(0, 0.094, 0.066);
    pts.magRest = mag.position.clone(); pts.magRot = mag.rotation.x;
  } else if (kind === 'smg') {
    const Y = 0.055;
    // ---- gövde (preslenmiş çelik), sağda atım yuvası ----
    const RS = rrect(0.040, 0.050, 0.010, 3), RP = rrectPortR(0.040, 0.050, 0.010, -0.009, 0.010, 0.0075, 3);
    const RC = { c: 0x26272a, wear: 0.9, wc: BLUED_W, crease: 30 };
    K.add(g, 'steel', loft(RS, [{ z: 0.086, sx: 0.94, sy: 0.94, y: Y }, { z: 0.083, s: 1, y: Y }, { z: -0.004, s: 1, y: Y }]), RC);
    K.add(g, 'steel', loft(RP, [{ z: -0.004, s: 1, y: Y }, { z: -0.050, s: 1, y: Y }], false, false), RC);
    K.add(g, 'steel', loft(RS, [{ z: -0.050, s: 1, y: Y }, { z: -0.165, s: 1, y: Y }]), RC);
    K.add(g, 'bore', boxG(0.0008, 0.019, 0.046), { p: [0.0076, Y + 0.0005, -0.027], fn: (x, y, z, C, i) => { C[i] = C[i + 1] = C[i + 2] = 0.01; } });
    // kurma tüpü (sol üst) + kurma kolu
    K.add(g, 'steel', loft(circ(14), [{ z: -0.03, s: 0.0068, x: -0.014, y: Y + 0.022 }, { z: -0.168, s: 0.0068, x: -0.014, y: Y + 0.022 }, { z: -0.172, s: 0.0055, x: -0.014, y: Y + 0.022 }]), { round: true, c: 0x26272a, wear: 0.8, wc: BLUED_W, crease: 40 });
    K.add(g, 'steel', loft(rrect(0.006, 0.012, 0.0025), [{ z: 0, s: 1 }, { z: -0.022, s: 1 }]).rotateY(Math.PI / 2), { c: BLK, wear: 0.6, p: [-0.0135, Y + 0.022, -0.075] });
    K.add(g, 'poly', loft(circ(12), [{ z: 0, s: 0.0055 }, { z: -0.012, s: 0.0055 }, { z: -0.014, s: 0.004 }]).rotateY(Math.PI / 2), { round: true, c: POLY, p: [-0.035, Y + 0.022, -0.075] });
    // arka kapak + menteşe
    K.add(g, 'steel', loft(rrect(0.042, 0.052, 0.011), [{ z: 0.095, sx: 0.9, sy: 0.9, y: Y }, { z: 0.092, s: 1, y: Y }, { z: 0.084, s: 1, y: Y }]), { c: BLK, wear: 0.7, wc: BLUED_W });
    picRail(K, g, 'anod', 0, Y + 0.0245, 0.078, -0.160);
    const rd = redDot(K, g, Y + 0.0301, -0.050, 0.058); extra.push(...rd);
    // ---- kilit (hareketli): yuvada görünen sürgü yüzü ----
    const bolt = new THREE.Group(); bolt.position.set(0, 0.07, 0.0); g.add(bolt); P.slide = bolt;
    K.add(bolt, 'steel', boxG(0.010, 0.0175, 0.085), { c: 0x3c3e42, wear: 0.6, wc: 0x9a9da2, p: [0.0125, Y + 0.0005 - 0.07, 0.0] });
    K.add(bolt, 'bore', boxG(0.0006, 0.0025, 0.03), { p: [0.0176, Y + 0.004 - 0.07, -0.022], fn: (x, y, z, C, i) => { C[i] = C[i + 1] = C[i + 2] = 0.02; } });
    // ---- alt gövde + tetik korkuluğu + kabza (polimer) ----
    K.add(g, 'poly', prof([[0.076, 0.033], [0.076, 0.021], [0.060, 0.0175], [-0.058, 0.0175], [-0.062, -0.006], [-0.108, -0.006], ['q', -0.113, 0.006, -0.112, 0.033]], 0.035, 0.0022), { c: POLY, wear: 0.3, wc: 0x3a3b3d });
    K.add(g, 'poly', prof([[-0.0565, 0.019], [-0.0555, 0.002], ['q', -0.054, -0.012, -0.040, -0.0122], [0.006, -0.0122], [0.012, 0.019]], 0.011, 0.0016, [[[-0.0515, 0.0165], [-0.0505, 0.0035], ['q', -0.0495, -0.0075, -0.0405, -0.0077], [0.0035, -0.0077], [0.0075, 0.0165]]]), { c: POLY, wear: 0.3, wc: 0x3a3b3d });
    const sgrip = [[0.0095, 0.021], ['q', 0.012, -0.03, 0.020, -0.086], [0.0215, -0.0895], [0.062, -0.0855], ['q', 0.0565, -0.035, 0.0525, 0.010], [0.055, 0.021]];
    K.add(g, 'poly', prof(sgrip, 0.0295, 0.0046, [], 8, 3), { c: POLY, wear: 0.3, wc: 0x3a3b3d });
    K.add(g, 'stip', prof([[0.0145, 0.012], ['q', 0.0165, -0.03, 0.0235, -0.076], [0.0555, -0.0745], ['q', 0.0505, -0.035, 0.047, 0.012]], 0.0302, 0.0005, [], 6), { c: 0x202123 });
    K.add(g, 'poly', prof([[-0.0262, 0.019], [-0.0285, 0.012], ['q', -0.0322, 0.002, -0.031, -0.0035], [-0.0285, -0.0042], ['q', -0.0268, 0.003, -0.0235, 0.012], [-0.0225, 0.019]], 0.0058, 0.0012), { c: 0x141414 });
    K.add(g, 'steel', boxG(0.0014, 0.0035, 0.016), { c: BLK, wear: 0.7, p: [-0.0183, 0.0255, 0.032], r: [0.5, 0, 0] }); // atış seçici
    pins(K, g, [[0.040, 0.026], [-0.040, 0.026], [0.066, 0.025]], 0.0352);
    // ---- el koruması + ön kabza ----
    K.add(g, 'poly', loft(rrect(0.037, 0.040, 0.013, 3), [{ z: -0.160, s: 1, y: Y - 0.002 }, { z: -0.262, s: 1, y: Y - 0.002 }, { z: -0.268, sx: 0.9, sy: 0.9, y: Y - 0.002 }]), { c: POLY, wear: 0.3, wc: 0x3a3b3d });
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) K.add(g, 'bore', boxG(0.0006, 0.0048, 0.014), { p: [s * 0.0186, Y + 0.008, -0.175 - i * 0.021], fn: (x, y, z, C, i) => { C[i] = C[i + 1] = C[i + 2] = 0.012; } });
    picRail(K, g, 'anod', 0.0185, Y - 0.002, -0.172, -0.255, -Math.PI / 2);
    K.add(g, 'poly', loft(circ(18), [{ z: 0, s: 0.0105 }, { z: -0.006, s: 0.0125 }, { z: -0.016, s: 0.0125 }, { z: -0.016, s: 0.0118 }, { z: -0.019, s: 0.0118 }, { z: -0.019, s: 0.0125 }, { z: -0.031, s: 0.0125 }, { z: -0.031, s: 0.0118 }, { z: -0.034, s: 0.0118 }, { z: -0.034, s: 0.0125 }, { z: -0.046, s: 0.0125 }, { z: -0.046, s: 0.0118 }, { z: -0.049, s: 0.0118 }, { z: -0.049, s: 0.0125 }, { z: -0.084, s: 0.0128 }, { z: -0.090, s: 0.0105 }, { z: -0.092, s: 0.006 }]).rotateX(-Math.PI / 2), { round: true, c: POLY, wear: 0.3, wc: 0x3a3b3d, p: [0, 0.035, -0.205], crease: 40 });
    // ---- namlu, diş, kompansatör ----
    K.add(g, 'steel', cylZ(0.0072, 0.03, 18, -0.279), { round: true, c: BLUED, wear: 0.5, wc: BLUED_W, p: [0, Y, 0], crease: 40 });
    const th = [{ z: -0.292, s: 0.0066, y: Y }]; for (let z = -0.293; z > -0.301; z -= 0.0012) th.push({ z, s: 0.0066, y: Y }, { z, s: 0.0060, y: Y }, { z: z - 0.0006, s: 0.0060, y: Y }, { z: z - 0.0006, s: 0.0066, y: Y });
    K.add(g, 'steel', loft(circ(16), th, false, false), { round: true, c: BLUED, crease: 40 });
    K.add(g, 'steel', loft(circ(20), [{ z: -0.300, s: 0.0095, y: Y }, { z: -0.302, s: 0.0108, y: Y }, { z: -0.336, s: 0.0108, y: Y }], true, false), { round: true, c: BLK, wear: 0.8, wc: BLUED_W, crease: 40 });
    muzzleBore(K, g, Y, -0.3378, 0.0108, 0.0058, 0.03, { c: BLK, len: 0.002 });
    for (let i = 0; i < 3; i++) for (const a of [-0.55, 0, 0.55]) K.add(g, 'bore', boxG(0.004, 0.0024, 0.0045), { p: [Math.sin(a) * 0.0098, Y + Math.cos(a) * 0.0098, -0.309 - i * 0.0085], r: [0, 0, -a], fn: (x, y, z, C, i) => { C[i] = C[i + 1] = C[i + 2] = 0.008; } });
    // ---- tel dipçik ----
    for (const [yy, xx] of [[Y + 0.016, 0.0135], [Y + 0.016, -0.0135], [Y - 0.014, 0.0135], [Y - 0.014, -0.0135]]) K.add(g, 'steel', cylZ(0.0034, 0.215, 12, 0.200), { round: true, c: 0x26272a, wear: 0.6, wc: BLUED_W, p: [xx, yy, 0], crease: 40 });
    K.add(g, 'poly', prof([[0.300, 0.083], ['q', 0.312, 0.082, 0.314, 0.074], [0.316, -0.012], ['q', 0.316, -0.022, 0.305, -0.022], [0.300, -0.022], ['q', 0.296, 0.03, 0.300, 0.083]], 0.034, 0.003, [], 8), { c: POLY, wear: 0.3, wc: 0x3a3b3d });
    K.add(g, 'poly', prof([[0.3135, 0.078], [0.322, 0.078], [0.3225, -0.018], [0.3150, -0.018]], 0.035, 0.0025), { c: RUBBER });
    // ---- fener + lazer (sağ ray) ----
    const ll = lightLaser(K, g, extra, 0.0185 + 0.0056 + 0.0115, Y - 0.002, -0.266, 0.058);
    K.add(g, 'anod', boxG(0.008, 0.012, 0.024), { c: ANOD, p: [0.0185 + 0.004, Y - 0.002, -0.235] });
    glowGeo.push([0.0006, 0.0012, 0.09, 0.0187, Y - 0.012, -0.212], [0.0006, 0.0012, 0.09, -0.0187, Y - 0.012, -0.212]);
    // ---- şarjör ----
    const mag = new THREE.Group(); mag.position.set(0, 0.0, -0.085); g.add(mag); P.mag = mag;
    buildMagInto(K, mag, 'smg');
    pts.muzzle = new V3(0, Y, -0.339); pts.magwell = new V3(0, -0.02, -0.085); pts.eject = new V3(0.025, 0.07, -0.027);
    pts.rack = new V3(-0.03, Y + 0.022, -0.075); pts.fore = new V3(0, -0.04, -0.205); pts.flash = ll.flash; pts.laser = ll.laser; pts.counter = new V3(0, 0.1, 0.09);
    pts.magRest = mag.position.clone(); pts.magRot = 0;
  } else if (kind === 'shotgun') {
    const Y = 0.065;
    // ---- gövde (mavileştirilmiş çelik) ----
    const RC = { c: BLUED, wear: 0.95, wc: BLUED_W };
    K.add(g, 'steel', prof([[0.045, 0.0775], [0.047, 0.030], [0.042, 0.016], [-0.176, 0.016], [-0.180, 0.026], [-0.180, 0.0745], [-0.172, 0.0805], [0.034, 0.0805], ['q', 0.043, 0.0805, 0.045, 0.0775]], 0.040, 0.0032, [], 6, 3), RC);
    K.add(g, 'bore', boxG(0.0006, 0.026, 0.068), { p: [0.0201, 0.054, -0.090], fn: (x, y, z, C, i) => { C[i] = C[i + 1] = C[i + 2] = 0.01; } }); // atım yuvası
    K.add(g, 'steel', boxG(0.0008, 0.017, 0.030), { c: 0x6a6d72, wear: 0.3, p: [0.0206, 0.053, -0.071] }); // içerideki kilit
    K.add(g, 'bore', boxG(0.025, 0.0006, 0.085), { p: [0, 0.0157, -0.105], fn: (x, y, z, C, i) => { C[i] = C[i + 1] = C[i + 2] = 0.01; } }); // doldurma ağzı
    K.add(g, 'steel', prof([[-0.042, 0.017], [-0.044, 0.002], ['q', -0.043, -0.0125, -0.029, -0.0125], [0.016, -0.0125], ['q', 0.030, -0.012, 0.032, 0.017]], 0.012, 0.0016, [[[-0.0385, 0.016], [-0.0395, 0.004], ['q', -0.0388, -0.0078, -0.029, -0.0078], [0.014, -0.0078], ['q', 0.026, -0.0075, 0.0275, 0.016]]]), { c: 0x1b1c1e, wear: 0.8, wc: 0x6a6d72 });
    K.add(g, 'steel', prof([[-0.0172, 0.0165], [-0.019, 0.010], ['q', -0.022, 0.0, -0.0205, -0.0045], [-0.018, -0.005], ['q', -0.0165, 0.002, -0.0135, 0.010], [-0.0125, 0.0165]], 0.0058, 0.0012), { c: BLK, wear: 0.6 });
    K.add(g, 'steel', cylZ(0.0028, 0.044, 12, 0).rotateY(Math.PI / 2), { round: true, c: BLK, p: [0, 0.023, 0.020], crease: 40 }); // emniyet
    K.add(g, 'steel', boxG(0.0012, 0.006, 0.010), { c: BLK, p: [-0.0118, 0.012, -0.040] }); // pompa kilidi
    pins(K, g, [[-0.155, 0.024], [-0.010, 0.024]], 0.0405, 0x3a3c40);
    // ---- namlu + havalandırmalı ray + arpacık ----
    K.add(g, 'steel', cylZ(0.0118, 0.472, 24, -0.413), { round: true, c: BLUED, wear: 0.4, wc: BLUED_W, p: [0, Y, 0], crease: 40 });
    muzzleBore(K, g, Y, -0.6505, 0.0118, 0.0093, 0.045, { n: 24, len: 0.002 });
    K.add(g, 'steel', boxG(0.0068, 0.0016, 0.455), { c: BLK, wear: 0.6, wc: BLUED_W, p: [0, Y + 0.0158, -0.415] });
    for (let z = -0.19; z > -0.645; z -= 0.045) K.add(g, 'steel', boxG(0.0034, 0.0042, 0.006), { c: BLK, p: [0, Y + 0.0128, z] });
    K.add(g, 'brass', sphereG(0.0019), { p: [0, Y + 0.0185, -0.640], crease: false });
    K.add(g, 'glass', sphereG(0.0011, 8, 6), { p: [0, Y + 0.0175, -0.42], crease: false });
    // ---- şarjör tüpü + kapak + kelepçe ----
    const TY = 0.036;
    K.add(g, 'steel', cylZ(0.0105, 0.42, 20, -0.388), { round: true, c: BLUED, wear: 0.4, wc: BLUED_W, p: [0, TY, 0], crease: 40 });
    const cap = [{ z: -0.598, s: 0.0123, y: TY }]; for (let z = -0.600; z > -0.612; z -= 0.0018) cap.push({ z, s: 0.0123, y: TY }, { z, s: 0.0117, y: TY }, { z: z - 0.0009, s: 0.0117, y: TY }, { z: z - 0.0009, s: 0.0123, y: TY });
    cap.push({ z: -0.616, s: 0.0118, y: TY }, { z: -0.619, s: 0.008, y: TY }, { z: -0.6195, s: 0.003, y: TY });
    K.add(g, 'steel', loft(circ(20), cap), { round: true, c: BLK, wear: 0.7, wc: BLUED_W, crease: 40 });
    K.add(g, 'steel', loft(rrect(0.027, 0.0525, 0.0125, 4), [{ z: -0.570, s: 1, y: 0.0505 }, { z: -0.584, s: 1, y: 0.0505 }]), { c: BLK, wear: 0.7, wc: BLUED_W });
    // ---- pompa (ahşap, oluklu) + kol çubukları ----
    const pump = new THREE.Group(); pump.position.set(0, 0.035, -0.38); g.add(pump); P.pump = pump;
    const pst = [{ z: 0.086, sx: 0.84, sy: 0.84 }, { z: 0.080, s: 1 }];
    for (let i = 0; i < 9; i++) { const z = 0.060 - i * 0.0125; pst.push({ z, s: 1 }, { z: z - 0.002, sx: 0.93, sy: 0.95 }, { z: z - 0.006, sx: 0.93, sy: 0.95 }, { z: z - 0.008, s: 1 }); }
    pst.push({ z: -0.080, s: 1 }, { z: -0.087, sx: 0.84, sy: 0.84 });
    K.add(pump, 'wood', loft(rrect(0.046, 0.044, 0.019, 5), pst), { c: 0xc8b8a4, crease: 36, p: [0, 0.006, 0] });
    for (const s of [-1, 1]) K.add(pump, 'steel', boxG(0.002, 0.005, 0.12), { c: 0x3a3c40, wear: 0.5, p: [s * 0.0125, 0.002, 0.146] });
    K.add(pump, 'steel', loft(circ(18), [{ z: 0.094, s: 0.0122 }, { z: 0.086, s: 0.0122 }], true, true), { round: true, c: BLK, crease: 40 });
    // ---- dipçik (ceviz) + yarı tabanca kabza + dama + taban lastiği ----
    const stock = [[0.0445, 0.0775], ['q', 0.15, 0.0745, 0.24, 0.0695], [0.352, 0.0645], ['q', 0.357, 0.0, 0.358, -0.0715], ['q', 0.25, -0.050, 0.15, -0.024], ['q', 0.112, -0.014, 0.104, -0.036], ['q', 0.099, -0.052, 0.096, -0.068], [0.060, -0.071], ['q', 0.044, -0.040, 0.040, -0.006], ['q', 0.0405, 0.010, 0.0445, 0.0165]];
    K.add(g, 'wood', prof(stock, 0.0405, 0.0125, [], 12, 4), { c: 0xc8b8a4 });
    K.add(g, 'stip', prof([[0.054, 0.000], [0.092, -0.018], ['q', 0.089, -0.04, 0.086, -0.058], [0.066, -0.060], ['q', 0.054, -0.03, 0.054, 0.000]], 0.0378, 0.006, [], 8, 3), { c: 0x3a2414 });
    K.add(g, 'poly', prof([[0.0585, -0.0705], [0.0965, -0.0675], [0.0965, -0.0715], [0.0585, -0.0745]], 0.032, 0.003), { c: POLY });
    K.add(g, 'poly', prof([[0.350, 0.0665], [0.370, 0.0675], ['q', 0.374, 0.0, 0.376, -0.0735], [0.356, -0.0735], ['q', 0.356, 0.0, 0.350, 0.0665]], 0.043, 0.008, [], 8, 3), { c: RUBBER });
    // ---- yan fişeklik (sol) ----
    const shells = new THREE.Group(); g.add(shells); P.sideShells = shells;
    K.add(shells, 'anod', boxG(0.003, 0.034, 0.098), { c: ANOD, wear: 0.6, wc: ANOD_W, p: [-0.0215, 0.045, -0.100] });
    for (let i = 0; i < 4; i++) {
      const z = -0.067 - i * 0.022;
      K.add(shells, 'red', cylZ(0.0094, 0.048, 14).rotateX(Math.PI / 2), { p: [-0.0325, 0.049, z], crease: 40 });
      K.add(shells, 'brass', loft(circ(14), [{ z: 0, s: 0.0097 }, { z: -0.015, s: 0.0097 }, { z: -0.015, s: 0.0102 }, { z: -0.0165, s: 0.0102 }]).rotateX(-Math.PI / 2), { p: [-0.0325, 0.025, z], crease: 40 });
    }
    // ---- fener + lazer (namlu kelepçesinde, sağ) ----
    const ll = lightLaser(K, g, extra, 0.0305, 0.051, -0.560, 0.05);
    K.add(g, 'steel', boxG(0.012, 0.016, 0.014), { c: BLK, p: [0.016, 0.050, -0.577] });
    glowGeo.push([0.0006, 0.0012, 0.15, 0.0202, 0.070, -0.10], [0.0006, 0.0012, 0.15, -0.0202, 0.070, -0.10]);
    pts.muzzle = new V3(0, Y, -0.652); pts.magwell = new V3(0, 0.005, -0.1); pts.eject = new V3(0.028, 0.058, -0.088);
    pts.rack = new V3(0, 0.035, -0.38); pts.fore = new V3(0, 0.035, -0.38); pts.flash = ll.flash; pts.laser = ll.laser; pts.counter = new V3(0, 0.097, 0.04);
  } else { // rifle
    const Y = 0.06;
    // ---- üst gövde (eloksal), sağda atım yuvası; düz üst + ray ----
    const US = rrect(0.029, 0.036, 0.006, 3), UP_ = rrectPortR(0.029, 0.036, 0.006, -0.0105, 0.0075, 0.0035, 3), UY = 0.064;
    const UC = { c: ANOD, wear: 0.9, wc: ANOD_W, crease: 30 };
    K.add(g, 'anod', loft(US, [{ z: 0.076, sx: 0.94, sy: 0.94, y: UY }, { z: 0.073, s: 1, y: UY }, { z: -0.035, s: 1, y: UY }]), UC);
    K.add(g, 'anod', loft(UP_, [{ z: -0.035, s: 1, y: UY }, { z: -0.094, s: 1, y: UY }], false, false), UC);
    K.add(g, 'anod', loft(US, [{ z: -0.094, s: 1, y: UY }, { z: -0.118, s: 1, y: UY }]), UC);
    picRail(K, g, 'anod', 0, UY + 0.018, 0.072, -0.116);
    K.add(g, 'anod', loft(circ(14), [{ z: 0.0, s: 0.0058 }, { z: -0.022, s: 0.0058 }]).rotateY(-0.12), { round: true, c: ANOD, wear: 0.7, wc: ANOD_W, p: [0.0165, 0.075, 0.024], crease: 40 }); // ileri itici
    K.add(g, 'steel', cylZ(0.0046, 0.004, 14, 0.026), { round: true, c: BLK, p: [0.0165, 0.075, 0], crease: 40 });
    K.add(g, 'anod', boxG(0.006, 0.010, 0.012), { c: ANOD, p: [0.0165, 0.071, -0.028] }); // kovan saptırıcı
    K.add(g, 'steel', boxG(0.0012, 0.0085, 0.056), { c: BLK, wear: 0.5, p: [0.0170, 0.0425, -0.064], r: [0, 0, 0.35] }); // açık toz kapağı
    // kurma kolu (T)
    K.add(g, 'anod', boxG(0.032, 0.0055, 0.009), { c: ANOD, wear: 0.8, wc: ANOD_W, p: [0, 0.0765, 0.081] });
    K.add(g, 'anod', boxG(0.008, 0.005, 0.012), { c: ANOD, p: [0, 0.0765, 0.072] });
    // ---- kilit taşıyıcı (hareketli), yuvada görünür ----
    const bc = new THREE.Group(); bc.position.set(0, 0.093, 0.075); g.add(bc); P.slide = bc;
    K.add(bc, 'steel', loft(circ(16), [{ z: 0.06, s: 0.0105 }, { z: -0.08, s: 0.0105 }]), { round: true, c: 0x34363a, wear: 0.4, wc: 0x9a9da2, p: [0.002, 0.061 - 0.093, -0.075 - 0.02], crease: 40 });
    K.add(bc, 'bore', boxG(0.0006, 0.0035, 0.0035), { p: [0.0127, 0.061 - 0.093, -0.06 - 0.075], fn: (x, y, z, C, i) => { C[i] = C[i + 1] = C[i + 2] = 0.01; } });
    // ---- alt gövde, şarjör yuvası, korkuluk ----
    K.add(g, 'anod', prof([[0.0765, 0.0465], [0.0775, 0.028], [0.062, 0.020], [-0.058, 0.020], [-0.082, 0.016], [-0.090, -0.002], [-0.157, -0.002], [-0.160, 0.012], [-0.119, 0.040], [-0.119, 0.0465]], 0.0262, 0.0016), { c: ANOD, wear: 0.9, wc: ANOD_W });
    K.add(g, 'anod', prof([[-0.087, 0.026], [-0.091, -0.010], [-0.1585, -0.010], [-0.161, 0.026]], 0.0305, 0.0022), { c: ANOD, wear: 0.9, wc: ANOD_W });
    K.add(g, 'bore', boxG(0.023, 0.0006, 0.064), { p: [0, -0.0106, -0.124], fn: (x, y, z, C, i) => { C[i] = C[i + 1] = C[i + 2] = 0.006; } });
    K.add(g, 'anod', prof([[-0.072, 0.021], [-0.070, 0.0], ['q', -0.068, -0.0105, -0.056, -0.0105], [0.006, -0.0105], [0.013, 0.021]], 0.0105, 0.0016, [[[-0.067, 0.019], [-0.0655, 0.0035], ['q', -0.0645, -0.0065, -0.056, -0.0065], [0.0035, -0.0065], [0.0085, 0.019]]]), { c: ANOD, wear: 0.8, wc: ANOD_W });
    K.add(g, 'steel', prof([[-0.0302, 0.0205], [-0.0322, 0.012], ['q', -0.036, 0.002, -0.0345, -0.003], [-0.032, -0.0035], ['q', -0.0302, 0.003, -0.0272, 0.012], [-0.026, 0.0205]], 0.0058, 0.0012), { c: BLK, wear: 0.6 });
    pins(K, g, [[0.066, 0.040, 0.0022], [-0.107, 0.040, 0.0022], [-0.012, 0.031], [-0.040, 0.031]], 0.0266);
    K.add(g, 'steel', boxG(0.0015, 0.004, 0.014), { c: BLK, wear: 0.7, p: [-0.0141, 0.0345, 0.03], r: [-0.6, 0, 0] }); // emniyet kolu
    K.add(g, 'steel', cylZ(0.0035, 0.003, 12).rotateY(Math.PI / 2), { round: true, c: BLK, p: [0.0152, 0.030, -0.082], crease: 40 }); // şarjör düğmesi
    K.add(g, 'anod', boxG(0.002, 0.012, 0.007), { c: ANOD, p: [-0.0145, 0.030, -0.082] }); // kilit tutucu
    // kabza (FDE polimer)
    const rgrip = [[0.012, 0.021], ['q', 0.018, -0.03, 0.033, -0.083], [0.035, -0.0865], [0.071, -0.081], ['q', 0.0615, -0.035, 0.056, 0.010], [0.060, 0.022], [0.040, 0.0225]];
    K.add(g, 'poly', prof(rgrip, 0.029, 0.0045, [], 8, 3), { c: TAN, wear: 0.25, wc: 0x9a8a6a });
    K.add(g, 'stip', prof([[0.0185, 0.010], ['q', 0.023, -0.03, 0.035, -0.073], [0.0645, -0.069], ['q', 0.055, -0.035, 0.0515, 0.010]], 0.0296, 0.0005, [], 6), { c: TAN });
    // ---- tampon borusu + dipçik ----
    K.add(g, 'anod', cylZ(0.0145, 0.20, 20, 0.176), { round: true, c: ANOD, wear: 0.4, wc: ANOD_W, p: [0, 0.058, 0], crease: 40 });
    const nut = [{ z: 0.078, s: 0.0165, y: 0.058 }]; for (let i = 0; i < 1; i++) nut.push({ z: 0.087, s: 0.0165, y: 0.058 }, { z: 0.087, s: 0.0145, y: 0.058 });
    K.add(g, 'steel', loft(circ(10), nut), { round: true, c: BLK, crease: 30 });
    const stk = [[0.168, 0.0745], [0.296, 0.0745], ['q', 0.300, 0.074, 0.300, 0.068], [0.302, -0.019], [0.288, -0.019], ['q', 0.240, 0.012, 0.192, 0.038], [0.168, 0.042]];
    K.add(g, 'poly', prof(stk, 0.037, 0.0045, [], 8, 3), { c: TAN, wear: 0.25, wc: 0x9a8a6a });
    K.add(g, 'poly', prof([[0.300, 0.077], [0.314, 0.077], [0.3155, -0.021], [0.3015, -0.021]], 0.039, 0.003), { c: RUBBER });
    K.add(g, 'bore', boxG(0.0006, 0.012, 0.08), { p: [0.0186, 0.052, 0.236], fn: (x, y, z, C, i) => { C[i] = C[i + 1] = C[i + 2] = 0.02; } });
    K.add(g, 'bore', boxG(0.0006, 0.012, 0.08), { p: [-0.0186, 0.052, 0.236], fn: (x, y, z, C, i) => { C[i] = C[i + 1] = C[i + 2] = 0.02; } });
    // ---- el koruması (M-LOK tipi yuvalar) ----
    K.add(g, 'anod', loft(rrect(0.044, 0.046, 0.013, 3), [{ z: -0.117, s: 1, y: Y + 0.0005 }, { z: -0.418, s: 1, y: Y + 0.0005 }, { z: -0.423, sx: 0.93, sy: 0.93, y: Y + 0.0005 }]), { c: ANOD, wear: 0.9, wc: ANOD_W });
    for (const s of [-1, 1]) for (let i = 0; i < 6; i++) K.add(g, 'bore', boxG(0.0006, 0.0072, 0.030), { p: [s * 0.0221, Y - 0.002, -0.140 - i * 0.045], fn: (x, y, z, C, i) => { C[i] = C[i + 1] = C[i + 2] = 0.012; } });
    for (let i = 0; i < 6; i++) K.add(g, 'bore', boxG(0.0072, 0.0006, 0.030), { p: [0, Y - 0.0227, -0.140 - i * 0.045], fn: (x, y, z, C, i) => { C[i] = C[i + 1] = C[i + 2] = 0.012; } });
    picRail(K, g, 'anod', 0, Y + 0.0235, -0.120, -0.418);
    picRail(K, g, 'anod', 0.0222, Y, -0.355, -0.415, -Math.PI / 2);
    K.add(g, 'anod', boxG(0.008, 0.01, 0.014), { c: ANOD, p: [0, Y + 0.034, -0.405] }); // katlanmış ön gez
    K.add(g, 'anod', boxG(0.012, 0.008, 0.014), { c: ANOD, p: [0, UY + 0.027, 0.058] }); // katlanmış arka gez
    // ---- namlu + kuş kafesi alev gizleyici ----
    K.add(g, 'steel', loft(circ(20), [{ z: -0.418, s: 0.0090, y: Y }, { z: -0.585, s: 0.0082, y: Y }]), { round: true, c: BLUED, wear: 0.4, wc: BLUED_W, crease: 40 });
    K.add(g, 'steel', loft(circ(22), [{ z: -0.583, s: 0.0086, y: Y }, { z: -0.587, s: 0.0110, y: Y }, { z: -0.632, s: 0.0110, y: Y }], true, false), { round: true, c: BLK, wear: 0.8, wc: BLUED_W, crease: 40 });
    muzzleBore(K, g, Y, -0.634, 0.0110, 0.0072, 0.03, { c: BLK, n: 22, len: 0.002 });
    for (const a of [-1.2, -0.6, 0, 0.6, 1.2]) K.add(g, 'bore', boxG(0.0034, 0.0024, 0.027), { p: [Math.sin(a) * 0.0100, Y + Math.cos(a) * 0.0100, -0.6155], r: [0, 0, -a], fn: (x, y, z, C, i) => { C[i] = C[i + 1] = C[i + 2] = 0.008; } });
    // ---- ön kabza ----
    K.add(g, 'poly', loft(circ(18), [{ z: 0, s: 0.0115 }, { z: -0.008, s: 0.0132 }, { z: -0.020, s: 0.0132 }, { z: -0.020, s: 0.0124 }, { z: -0.023, s: 0.0124 }, { z: -0.023, s: 0.0132 }, { z: -0.035, s: 0.0132 }, { z: -0.035, s: 0.0124 }, { z: -0.038, s: 0.0124 }, { z: -0.038, s: 0.0132 }, { z: -0.078, s: 0.0136 }, { z: -0.084, s: 0.011 }, { z: -0.086, s: 0.006 }]).rotateX(-Math.PI / 2), { round: true, c: TAN, wear: 0.3, wc: 0x9a8a6a, p: [0, 0.0375, -0.335], crease: 40 });
    const rd = redDot(K, g, UY + 0.0236, -0.045, 0.062); extra.push(...rd);
    // ---- fener + lazer (sağ ray) ----
    const ll = lightLaser(K, g, extra, 0.0222 + 0.0056 + 0.0118, Y, -0.416, 0.056);
    K.add(g, 'anod', boxG(0.008, 0.012, 0.024), { c: ANOD, p: [0.0222 + 0.004, Y, -0.385] });
    glowGeo.push([0.0006, 0.0012, 0.26, 0.0221, Y + 0.012, -0.27], [0.0006, 0.0012, 0.26, -0.0221, Y + 0.012, -0.27]);
    // ---- şarjör ----
    const mag = new THREE.Group(); mag.position.set(0, 0.02, -0.124); g.add(mag); P.mag = mag;
    buildMagInto(K, mag, 'rifle');
    pts.muzzle = new V3(0, Y, -0.635); pts.magwell = new V3(0, -0.01, -0.124); pts.eject = new V3(0.022, 0.064, -0.062);
    pts.rack = new V3(0, 0.077, 0.082); pts.fore = new V3(0, -0.01, -0.36); pts.flash = ll.flash; pts.laser = ll.laser; pts.counter = new V3(0, 0.125, 0.045);
    pts.magRest = mag.position.clone(); pts.magRot = 0;
  }
  K.build(M);
  for (const e of extra) { e.material = M[e.userData.mat]; g.add(e); }
  // yükseltme parlaması: silah başına ayrı malzeme (tabancalar ve uzun silah birbirini ezmesin)
  if (glowGeo.length) {
    const gk = new Kit(), gm = M.glow.clone();
    for (const [w, h, d, x, y, z] of glowGeo) gk.add(g, 'glow', boxG(w, h, d), { p: [x, y, z] });
    const [gl] = gk.build({ glow: gm }, false); glow.push(gl);
  }
  return { group: g, parts: P, pts, glow, kind };
}

// Elde tutulan/düşen şarjör veya fişek kopyası (geometri bir kez kurulur, paylaşılır)
const _looseCache = new WeakMap();
export function looseMag(kind, M) {
  let C = _looseCache.get(M); if (!C) _looseCache.set(M, C = {});
  const k = kind === 'pistol' || kind === 'smg' || kind === 'rifle' ? kind : 'shell';
  if (!C[k]) {
    const proto = new THREE.Group(), inner = new THREE.Group(); inner.rotation.x = MAG_ROT[k] || 0; proto.add(inner);
    const K = new Kit(); buildMagInto(K, inner, k); K.build(M); C[k] = proto;
  }
  const src = C[k], grp = new THREE.Group(), inner = new THREE.Group(); inner.rotation.copy(src.children[0].rotation); grp.add(inner);
  for (const m of src.children[0].children) { const c = new THREE.Mesh(m.geometry, m.material); c.castShadow = m.castShadow; inner.add(c); }
  return grp;
}

// ---------- eldiven ----------
export function buildGlove(side, mat) {
  const s = side === 'L' ? -1 : 1, g = new THREE.Group();
  const palm = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.03, 0.085), mat); palm.position.set(0, 0, 0.01); palm.castShadow = true; g.add(palm);
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.042, 0.05, 10), mat); cuff.rotation.x = Math.PI / 2; cuff.position.set(0, 0, 0.075); g.add(cuff);
  const fingers = [];
  for (let i = 0; i < 4; i++) {
    const base = new THREE.Group(); base.position.set(s * (-0.027 + i * 0.018), 0, -0.03); g.add(base);
    const len = [0.035, 0.04, 0.037, 0.03][i];
    const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.017, len), mat); p1.position.z = -len / 2; base.add(p1);
    const j = new THREE.Group(); j.position.z = -len; base.add(j);
    const p2 = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.015, len * 0.8), mat); p2.position.z = -len * 0.4; j.add(p2);
    fingers.push({ base, j });
  }
  const tb = new THREE.Group(); tb.position.set(s * -0.04, -0.005, 0.0); tb.rotation.set(0, s * 0.7, 0); g.add(tb);
  const t1 = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.017, 0.04), mat); t1.position.z = -0.02; tb.add(t1);
  g.userData = { fingers, thumb: tb };
  return g;
}
// curl 0..1, trigger 0..1 (işaret parmağı)
export function poseGlove(g, curl, trig = curl) {
  const { fingers, thumb } = g.userData;
  fingers.forEach((f, i) => { const c = i === 0 ? trig : curl; f.base.rotation.x = -c * 1.4; f.j.rotation.x = -c * 1.5; });
  thumb.rotation.x = -curl * 0.6;
}
