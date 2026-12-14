// Spin Salonu — top fiziği (özgün kod)
// Masa: merkez (0,0), uzunluk z boyunca. Oyuncu +z ucunda, rakip -z ucunda.

export const T = {
  top: 0.76, halfL: 1.37, halfW: 0.7625, netH: 0.1525, netHalfW: 0.915, thick: 0.03
};
export const R = 0.02;            // top yarıçapı (40 mm)
export const MASS = 0.0027;
export const G = 9.81;
export const K_DRAG = 0.14;       // 0.5*rho*Cd*A/m  (1/m)
export const K_MAG = 0.0024;      // Magnus katsayısı
export const SPIN_DECAY = 0.12;   // 1/sn
export const TABLE = { e: 0.89, mu: 0.25, et: 0.0 };
export const RUBBER = { e: 0.84, mu: 0.95, et: 0.45 };
export const FLOOR = { e: 0.62, mu: 0.4, et: 0.0 };

// Bir topu h saniye ilerlet (yalnız hava). b = {p:[x,y,z], v:[...], w:[...]}
export function airStep(b, h) {
  const v = b.v, w = b.w;
  const sp = Math.hypot(v[0], v[1], v[2]);
  const kd = K_DRAG * sp;
  // Magnus: w x v
  const mx = w[1] * v[2] - w[2] * v[1];
  const my = w[2] * v[0] - w[0] * v[2];
  const mz = w[0] * v[1] - w[1] * v[0];
  const ax = -kd * v[0] + K_MAG * mx;
  const ay = -G - kd * v[1] + K_MAG * my;
  const az = -kd * v[2] + K_MAG * mz;
  v[0] += ax * h; v[1] += ay * h; v[2] += az * h;
  b.p[0] += v[0] * h; b.p[1] += v[1] * h; b.p[2] += v[2] * h;
  const d = Math.exp(-SPIN_DECAY * h);
  w[0] *= d; w[1] *= d; w[2] *= d;
}

// Genel çarpma: n yüzey normali (topa doğru, birim), sv yüzeyin temas noktasındaki hızı.
// Topun hızı v ve dönmesi w güncellenir. Dönen değer: normal yöndeki çarpma hızı.
export function impact(b, n, sv, mat) {
  const v = b.v, w = b.w;
  // göreli hız
  const rx = v[0] - sv[0], ry = v[1] - sv[1], rz = v[2] - sv[2];
  const vn = rx * n[0] + ry * n[1] + rz * n[2];
  if (vn >= 0) return 0;
  // temas noktası vektörü c = -R n ; temas noktası kayma hızı u = vrel_t + w x c
  const cx = -R * n[0], cy = -R * n[1], cz = -R * n[2];
  const tx = rx - vn * n[0], ty = ry - vn * n[1], tz = rz - vn * n[2];
  const ux = tx + (w[1] * cz - w[2] * cy);
  const uy = ty + (w[2] * cx - w[0] * cz);
  const uz = tz + (w[0] * cy - w[1] * cx);
  // normal itme (birim kütle başına)
  const e = mat.e * (1 - Math.min(0.18, Math.max(0, (-vn - 6) * 0.012)));
  const jn = -(1 + e) * vn;
  v[0] += jn * n[0]; v[1] += jn * n[1]; v[2] += jn * n[2];
  const us = Math.hypot(ux, uy, uz);
  if (us > 1e-6) {
    // içi boş küre: kaymayı durdurmak için gereken itme = 2|u|/5 (birim kütle)
    let jt = (1 + mat.et) * 0.4 * us;
    const jmax = mat.mu * jn;
    if (jt > jmax) jt = jmax;
    const dx = -ux / us * jt, dy = -uy / us * jt, dz = -uz / us * jt;
    v[0] += dx; v[1] += dy; v[2] += dz;
    // dw = (c x J) / I , I = 2/3 m R^2 -> birim kütle: 3/(2R^2)
    const k = 1.5 / (R * R);
    w[0] += k * (cy * dz - cz * dy);
    w[1] += k * (cz * dx - cx * dz);
    w[2] += k * (cx * dy - cy * dx);
  }
  return -vn;
}

export function onTable(x, z, m = 0) {
  return Math.abs(x) <= T.halfW + m && Math.abs(z) <= T.halfL + m;
}

// Fileye çarpma denetimi (adım öncesi z0, sonrası z). Dönen: 0 yok, 1 file gövdesi, 2 file şeridi (üstten sürtünüp geçti)
export function netCheck(b, z0) {
  const z1 = b.p[2];
  if (b.nc) { if (Math.abs(z1) > R * 1.5) b.nc = 0; else return 0; }
  const crossed = (z0 > 0) !== (z1 > 0) || Math.abs(z1) < R;
  if (!crossed || Math.abs(b.p[0]) > T.netHalfW) return 0;
  const hy = b.p[1] - T.top;
  if (hy > T.netH + R || hy < 0) return 0;
  b.nc = 1;
  const dir = Math.sign(b.v[2]) || 1;
  if (hy > T.netH - R * 0.6) {
    // file şeridine sürtündü: yavaşla, biraz sek, rastgele sap
    b.v[2] *= 0.5; b.v[1] = Math.abs(b.v[1]) * 0.4 + 0.45; b.v[0] += (Math.random() - 0.5) * 0.3;
    b.w[0] *= 0.5; b.w[1] *= 0.5; b.w[2] *= 0.5;
    return 2;
  }
  b.p[2] = -dir * (R + 0.002);
  b.v[2] = -b.v[2] * 0.12; b.v[0] *= 0.4; b.v[1] *= 0.4;
  b.w[0] *= 0.2; b.w[1] *= 0.2; b.w[2] *= 0.2;
  return 1;
}

const ZERO = [0, 0, 0], UP = [0, 1, 0];

// Bir fizik adımı: hava + masa + file + zemin. Olaylar cb(tür, değer) ile bildirilir.
export function step(b, h, cb) {
  const z0 = b.p[2];
  airStep(b, h);
  // file
  const nh = netCheck(b, z0);
  if (nh && cb) cb('net', nh);
  // masa
  const y = b.p[1];
  if (y < T.top + R && y > T.top - 0.03 && b.v[1] < 0 && onTable(b.p[0], b.p[2], R * 0.3)) {
    b.p[1] = T.top + R;
    const s = impact(b, UP, ZERO, TABLE);
    if (cb) cb('table', s);
  } else if (y < R && b.v[1] < 0) {
    b.p[1] = R;
    const s = impact(b, UP, ZERO, FLOOR);
    if (cb) cb('floor', s);
  }
}

// Bir topun kopyası
export function clone(b) { return { p: b.p.slice(), v: b.v.slice(), w: b.w.slice(), nc: b.nc || 0 }; }

// Gelecek yörüngeyi kaydet (masa sekmeleri dahil). Dönen: [{t,p,v,ev}] örnekler
export function predict(b0, tmax, h = 1 / 240, stride = 2) {
  const b = clone(b0), out = [];
  let t = 0, i = 0, ev = null;
  const cb = (k) => { ev = k; };
  while (t < tmax) {
    ev = null;
    step(b, h, cb);
    t += h; i++;
    if (ev || i % stride === 0) out.push({ t, p: b.p.slice(), v: b.v.slice(), ev });
    if (b.p[1] < 0.05 || Math.abs(b.p[2]) > 6) break;
  }
  return out;
}

// Serbest uçuşta (masasız) T saniye sonraki konum + file yüksekliği denetimi
function flyFree(p, v, w, Tt, h = 1 / 240) {
  const b = { p: p.slice(), v: v.slice(), w: w.slice() };
  let t = 0, netY = null, z0 = b.p[2];
  const n = Math.max(2, Math.round(Tt / h)), hh = Tt / n;
  for (let i = 0; i < n; i++) {
    airStep(b, hh); t += hh;
    if (netY === null && Math.sign(b.p[2]) !== Math.sign(z0) && Math.abs(z0) > 1e-3) netY = b.p[1];
  }
  return { p: b.p, netY };
}

// İstenen noktaya (masa yüzeyi) Tt saniyede ulaşan başlangıç hızını bul (atış yöntemi)
export function solve(p, target, w, Tt) {
  const v = [(target[0] - p[0]) / Tt, (target[1] - p[1] + 0.5 * G * Tt * Tt) / Tt, (target[2] - p[2]) / Tt];
  let r;
  for (let it = 0; it < 7; it++) {
    r = flyFree(p, v, w, Tt);
    const ex = target[0] - r.p[0], ey = target[1] - r.p[1], ez = target[2] - r.p[2];
    v[0] += ex / Tt * 1.05; v[1] += ey / Tt * 1.05; v[2] += ez / Tt * 1.05;
    if (Math.abs(ex) + Math.abs(ey) + Math.abs(ez) < 0.004) break;
  }
  r = flyFree(p, v, w, Tt);
  return { v, netY: r.netY };
}

// Filenin üstünden güvenli geçen bir vuruş bul. speed: yatay hız hedefi (m/s)
export function planShot(p, target, w, speed, netMargin = 0.06) {
  const dist = Math.hypot(target[0] - p[0], target[2] - p[2]);
  let Tt = Math.max(0.05, dist / speed);
  let best = null;
  for (let k = 0; k < 14; k++) {
    const s = solve(p, target, w, Tt);
    const ok = s.netY === null || s.netY > T.top + T.netH + R + netMargin;
    best = s;
    if (ok) return { v: s.v, T: Tt, ok: true };
    Tt *= 1.1;
  }
  return { v: best.v, T: Tt, ok: false };
}
