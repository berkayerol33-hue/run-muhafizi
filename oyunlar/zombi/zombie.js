// Son Mevzi — kodla kurulan, iskeletli (tek çizim çağrılı) zombi bedenleri, yürüyüş/saldırı/ölüm pozları ve isabet kapsülleri.
import * as THREE from './three.module.js';
import { ATLAS } from './tex.js';

const V3 = THREE.Vector3;
export const BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'uArmL', 'fArmL', 'handL', 'uArmR', 'fArmR', 'handR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR'];
export const PARENT = { hips: null, spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck', uArmL: 'chest', fArmL: 'uArmL', handL: 'fArmL', uArmR: 'chest', fArmR: 'uArmR', handR: 'fArmR', thighL: 'hips', shinL: 'thighL', footL: 'shinL', thighR: 'hips', shinR: 'thighR', footR: 'shinR' };
// bağıl konumlar (bağlama pozu, metre). Zombi +Z'ye bakar; L = +X.
export const OFF = {
  hips: [0, 0.95, 0], spine: [0, 0.1, 0], chest: [0, 0.22, 0], neck: [0, 0.2, 0], head: [0, 0.08, 0],
  uArmL: [0.2, 0.16, 0], fArmL: [0, -0.29, 0], handL: [0, -0.26, 0], uArmR: [-0.2, 0.16, 0], fArmR: [0, -0.29, 0], handR: [0, -0.26, 0],
  thighL: [0.1, -0.05, 0], shinL: [0, -0.43, 0], footL: [0, -0.42, 0], thighR: [-0.1, -0.05, 0], shinR: [0, -0.43, 0], footR: [0, -0.42, 0]
};
export const BI = Object.fromEntries(BONES.map((b, i) => [b, i]));

function worldBind(b) { const o = OFF[b]; const p = new V3(...o); let q = PARENT[b]; while (q) { p.add(new V3(...OFF[q])); q = PARENT[q]; } return p; }
export const BIND = Object.fromEntries(BONES.map(b => [b, worldBind(b)]));

function remapUV(geo, region, rep = [1, 1]) {
  const uv = geo.attributes.uv; const [x0, y0, x1, y1] = region;
  for (let i = 0; i < uv.count; i++) {
    let u = uv.getX(i) * rep[0], v = uv.getY(i) * rep[1]; u = u - Math.floor(u * 0.9999); v = v - Math.floor(v * 0.9999);
    uv.setXY(i, x0 + u * (x1 - x0) * 0.98 + 0.002, (1 - y1) + v * (y1 - y0) * 0.98 + 0.002);
  }
}
// Bir parça: geometri, kemik, doku bölgesi, renk
function part(geo, bone, region, color, mat4) {
  if (mat4) geo.applyMatrix4(mat4);
  if (!geo.index) { const idx = []; for (let i = 0; i < geo.attributes.position.count; i++) idx.push(i); geo.setIndex(idx); }
  remapUV(geo, region);
  const n = geo.attributes.position.count, col = new Float32Array(n * 3), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  const c = new THREE.Color(color);
  for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; si[i * 4] = BI[bone]; sw[i * 4] = 1; }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  return geo;
}
function mergeParts(parts) {
  let nv = 0, ni = 0; for (const g of parts) { nv += g.attributes.position.count; ni += g.index.count; }
  const out = new THREE.BufferGeometry();
  const A = { position: [3, Float32Array], normal: [3, Float32Array], uv: [2, Float32Array], color: [3, Float32Array], skinIndex: [4, Uint16Array], skinWeight: [4, Float32Array] };
  const bufs = {}; for (const k in A) bufs[k] = new A[k][1](nv * A[k][0]);
  const idx = new Uint32Array(ni); let vo = 0, io = 0;
  for (const g of parts) {
    for (const k in A) bufs[k].set(g.attributes[k].array, vo * A[k][0]);
    for (let i = 0; i < g.index.count; i++) idx[io + i] = g.index.array[i] + vo;
    vo += g.attributes.position.count; io += g.index.count;
  }
  for (const k in A) out.setAttribute(k, new THREE.BufferAttribute(bufs[k], A[k][0]));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}
const M = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) =>
  new THREE.Matrix4().compose(new V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new V3(sx, sy, sz));
// iki nokta arası kapsül
function limb(r, a, b, rs = [1, 1], seg = 8) {
  const len = a.distanceTo(b), g = new THREE.CapsuleGeometry(r, Math.max(0.01, len), 3, seg);
  const mid = a.clone().add(b).multiplyScalar(0.5), dir = b.clone().sub(a).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), dir);
  g.applyMatrix4(new THREE.Matrix4().compose(mid, q, new V3(rs[0], 1, rs[1])));
  return g;
}
// basit "biçim bozma": organik görünüm için tepe noktalarını gürültüyle oynat
function wobble(g, amt, seed) {
  const p = g.attributes.position; for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = Math.sin(x * 37 + seed) * Math.cos(y * 29 + seed * 1.7) * Math.sin(z * 41 + seed * 0.3);
    p.setXYZ(i, x + n * amt, y + n * amt * 0.5, z + n * amt);
  }
  g.computeVertexNormals();
}

// Bir beden çeşidi üret
export function buildBody(o) {
  const { shirt = 0x8a8f96, pants = 0x6a7280, skin = 0xffffff, bulk = 1, sleeves = true, shirtless = false, hair = true, seed = 1, brute = false } = o;
  const P = [], B = BIND, W = bulk;
  const skinR = ATLAS.skin, shirtR = shirtless ? ATLAS.skin : ATLAS.shirt, pantsR = ATLAS.pants, misc = ATLAS.misc;
  const sc = shirtless ? skin : shirt;
  // gövde
  P.push(part(new THREE.CapsuleGeometry(0.15, 0.12, 3, 10), 'hips', pantsR, pants, M(0, B.hips.y + 0.02, 0, 0, 0, Math.PI / 2, 1.0 * W, 1.12, 0.85 * W)));
  const abd = new THREE.CylinderGeometry(0.155 * W, 0.15 * W, 0.26, 12, 2); wobble(abd, 0.008, seed);
  P.push(part(abd, 'spine', shirtR, sc, M(0, B.spine.y + 0.08, 0, 0, 0, 0, 1.08, 1, 0.78)));
  const ch = new THREE.CapsuleGeometry(0.16 * W, 0.16, 4, 12); wobble(ch, 0.01, seed + 2);
  P.push(part(ch, 'chest', shirtR, sc, M(0, B.chest.y + 0.12, 0.0, 0, 0, 0, 1.3, 1, 0.78)));
  if (brute) P.push(part(new THREE.SphereGeometry(0.17, 10, 8), 'spine', skinR, skin, M(0, B.spine.y + 0.06, 0.08, 0, 0, 0, 1.25 * W, 1, 0.9))); // göbek
  // boyun ve baş
  P.push(part(new THREE.CylinderGeometry(0.048 * W, 0.058 * W, 0.16, 8), 'neck', skinR, skin, M(0, B.neck.y + 0.05, 0.005)));
  const hy = B.head.y + 0.1;
  const head = new THREE.SphereGeometry(0.105, 16, 12); wobble(head, 0.006, seed + 5);
  P.push(part(head, 'head', skinR, skin, M(0, hy, 0.005, 0, 0, 0, 0.9, 1.1, 1.0)));
  P.push(part(new THREE.BoxGeometry(0.1, 0.05, 0.09), 'head', skinR, skin, M(0, hy - 0.095, 0.035, 0.25))); // çene (açık)
  P.push(part(new THREE.BoxGeometry(0.07, 0.022, 0.02), 'head', [misc[0] + 0.25, misc[1] + 0.25, misc[0] + 0.37, misc[3]], 0xd8d0b0, M(0, hy - 0.055, 0.09))); // üst dişler
  P.push(part(new THREE.BoxGeometry(0.06, 0.02, 0.02), 'head', [misc[0] + 0.25, misc[1] + 0.25, misc[0] + 0.37, misc[3]], 0xc8c0a0, M(0, hy - 0.1, 0.075, 0.25))); // alt dişler
  P.push(part(new THREE.BoxGeometry(0.022, 0.045, 0.03), 'head', skinR, skin, M(0, hy - 0.01, 0.1, -0.3))); // burun
  for (const s of [-1, 1]) {
    P.push(part(new THREE.SphereGeometry(0.018, 8, 6), 'head', [misc[0] + 0.375, misc[1] + 0.25, misc[2], misc[3]], 0xffffff, M(s * 0.036, hy + 0.018, 0.085))); // göz
    P.push(part(new THREE.SphereGeometry(0.02, 6, 4), 'head', skinR, skin, M(s * 0.075, hy, 0.0, 0, 0, 0, 0.5, 1, 0.8))); // kulak
  }
  if (hair) { const hg = new THREE.SphereGeometry(0.112, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.42); wobble(hg, 0.01, seed + 9); P.push(part(hg, 'head', [misc[0], misc[1], misc[0] + 0.25, misc[3]], 0xffffff, M(0, hy + 0.012, -0.012, -0.25, 0, 0, 0.94, 1.08, 1.05))); }
  // kollar
  for (const s of ['L', 'R']) {
    const sh = B['uArm' + s], el = B['fArm' + s], wr = B['hand' + s], sx = s === 'L' ? 1 : -1;
    P.push(part(new THREE.SphereGeometry(0.07 * W, 8, 6), 'chest', shirtR, sc, M(sh.x, sh.y - 0.02, 0, 0, 0, 0, 1, 0.9, 0.85)));
    P.push(part(limb(0.052 * W, new V3(sh.x, sh.y - 0.02, 0), new V3(el.x, el.y + 0.02, 0)), 'uArm' + s, sleeves ? shirtR : skinR, sleeves ? sc : skin));
    P.push(part(limb(0.041 * W, new V3(el.x, el.y, 0), new V3(wr.x, wr.y + 0.03, 0)), 'fArm' + s, skinR, skin));
    P.push(part(new THREE.BoxGeometry(0.035, 0.09, 0.08), 'hand' + s, skinR, skin, M(wr.x, wr.y - 0.05, 0.005, 0, 0, 0)));
    for (let f = 0; f < 4; f++) P.push(part(new THREE.BoxGeometry(0.016, 0.07, 0.016), 'hand' + s, skinR, skin, M(wr.x + sx * 0.002, wr.y - 0.125, -0.028 + f * 0.019, 0.25 - f * 0.05, 0, sx * 0.2)));
    P.push(part(new THREE.BoxGeometry(0.016, 0.05, 0.016), 'hand' + s, skinR, skin, M(wr.x - sx * 0.01, wr.y - 0.07, 0.045, 0.6)));
  }
  // bacaklar
  for (const s of ['L', 'R']) {
    const hp = B['thigh' + s], kn = B['shin' + s], an = B['foot' + s];
    P.push(part(limb(0.08 * W, new V3(hp.x, hp.y, 0), new V3(kn.x, kn.y, 0), [1, 0.95]), 'thigh' + s, pantsR, pants));
    P.push(part(limb(0.058 * W, new V3(kn.x, kn.y, 0), new V3(an.x, an.y + 0.04, 0)), 'shin' + s, pantsR, pants));
    P.push(part(new THREE.BoxGeometry(0.1, 0.075, 0.25), 'foot' + s, [misc[0] + 0.25, misc[1], misc[2], misc[1] + 0.25], 0xffffff, M(an.x, 0.04, 0.05)));
  }
  const g = mergeParts(P);
  g.computeBoundingSphere();
  return g;
}

let boneInv = null;
function makeBones() {
  const bones = {}; const list = [];
  for (const b of BONES) { const bn = new THREE.Bone(); bn.name = b; bn.position.set(...OFF[b]); bones[b] = bn; list.push(bn); if (PARENT[b]) bones[PARENT[b]].add(bn); }
  return { bones, list };
}
export function makeMaterial(atlas) {
  return new THREE.MeshStandardMaterial({ map: atlas.map, normalMap: atlas.normalMap, normalScale: new THREE.Vector2(0.7, 0.7), vertexColors: true, roughness: 0.82, metalness: 0.0 });
}
export function makeZombieMesh(geo, mat) {
  const { bones, list } = makeBones();
  const mesh = new THREE.SkinnedMesh(geo, mat);
  mesh.add(bones.hips);
  mesh.updateMatrixWorld(true);
  if (!boneInv) { const s = new THREE.Skeleton(list); boneInv = s.boneInverses.map(m => m.clone()); mesh.bind(s); }
  else mesh.bind(new THREE.Skeleton(list, boneInv.map(m => m.clone())));
  mesh.castShadow = true; mesh.receiveShadow = false;
  mesh.boundingSphere = new THREE.Sphere(new V3(0, 0.9, 0), 1.6);
  for (const b of list) b.userData.rest = b.position.clone();
  return { mesh, bones };
}

// İsabet kapsülleri: kemik yerel uzayında iki uç + yarıçap
export const HITBOX = [
  { bone: 'head', a: [0, 0.03, 0.01], b: [0, 0.2, 0.0], r: 0.1, part: 'head' },
  { bone: 'neck', a: [0, 0, 0], b: [0, 0.1, 0], r: 0.06, part: 'head' },
  { bone: 'chest', a: [0, 0.0, 0], b: [0, 0.1, 0], r: 0.18, part: 'torso' },
  { bone: 'spine', a: [0, -0.02, 0], b: [0, 0.2, 0], r: 0.17, part: 'torso' },
  { bone: 'hips', a: [-0.08, 0, 0], b: [0.08, 0, 0], r: 0.15, part: 'torso' },
  { bone: 'uArmL', a: [0, 0, 0], b: [0, -0.28, 0], r: 0.065, part: 'arm', limb: 'L' },
  { bone: 'fArmL', a: [0, 0, 0], b: [0, -0.32, 0], r: 0.06, part: 'arm', limb: 'L', fore: true },
  { bone: 'uArmR', a: [0, 0, 0], b: [0, -0.28, 0], r: 0.065, part: 'arm', limb: 'R' },
  { bone: 'fArmR', a: [0, 0, 0], b: [0, -0.32, 0], r: 0.06, part: 'arm', limb: 'R', fore: true },
  { bone: 'thighL', a: [0, 0, 0], b: [0, -0.42, 0], r: 0.09, part: 'leg', limb: 'L' },
  { bone: 'shinL', a: [0, 0, 0], b: [0, -0.44, 0.03], r: 0.075, part: 'leg', limb: 'L', fore: true },
  { bone: 'thighR', a: [0, 0, 0], b: [0, -0.42, 0], r: 0.09, part: 'leg', limb: 'R' },
  { bone: 'shinR', a: [0, 0, 0], b: [0, -0.44, 0.03], r: 0.075, part: 'leg', limb: 'R', fore: true },
  // eller ve ayaklar da vurulabilir
  { bone: 'handL', a: [0, 0, 0], b: [0, -0.13, 0.01], r: 0.05, part: 'arm', limb: 'L', fore: true, extremity: true },
  { bone: 'handR', a: [0, 0, 0], b: [0, -0.13, 0.01], r: 0.05, part: 'arm', limb: 'R', fore: true, extremity: true },
  { bone: 'footL', a: [0, -0.02, -0.03], b: [0, -0.04, 0.14], r: 0.055, part: 'leg', limb: 'L', fore: true, extremity: true },
  { bone: 'footR', a: [0, -0.02, -0.03], b: [0, -0.04, 0.14], r: 0.055, part: 'leg', limb: 'R', fore: true, extremity: true }
];

// Işın ile kapsül: en yakın nokta yaklaşımı
const _a = new V3(), _b = new V3(), _c1 = new V3(), _c2 = new V3();
function segSeg(p1, q1, p2, q2, c1, c2) {
  const d1 = _t1.subVectors(q1, p1), d2 = _t2.subVectors(q2, p2), r = _t3.subVectors(p1, p2);
  const a = d1.dot(d1), e = d2.dot(d2), f = d2.dot(r);
  let s, t;
  if (a <= 1e-9 && e <= 1e-9) { s = t = 0; }
  else if (a <= 1e-9) { s = 0; t = Math.min(1, Math.max(0, f / e)); }
  else {
    const c = d1.dot(r);
    if (e <= 1e-9) { t = 0; s = Math.min(1, Math.max(0, -c / a)); }
    else {
      const b = d1.dot(d2), den = a * e - b * b;
      s = den !== 0 ? Math.min(1, Math.max(0, (b * f - c * e) / den)) : 0;
      t = (b * s + f) / e;
      if (t < 0) { t = 0; s = Math.min(1, Math.max(0, -c / a)); } else if (t > 1) { t = 1; s = Math.min(1, Math.max(0, (b - c) / a)); }
    }
  }
  c1.copy(p1).addScaledVector(d1, s); c2.copy(p2).addScaledVector(d2, t);
  return { s, d2: c1.distanceToSquared(c2) };
}
const _t1 = new V3(), _t2 = new V3(), _t3 = new V3(), _re = new V3();
export function rayHit(z, ro, rd, maxT) {
  if (!z.mesh.visible) return null;
  // kaba ön eleme: gövde merkezine uzaklık
  _a.copy(z.mesh.position); _a.y += z.crawl || z.dead ? 0.2 : 1.0;
  const tc = _b.subVectors(_a, ro).dot(rd); if (tc < -1 || tc > maxT + 1.5) return null;
  if (_b.copy(ro).addScaledVector(rd, tc).distanceToSquared(_a) > 1.8 * 1.8) return null;
  _re.copy(ro).addScaledVector(rd, maxT);
  let best = null;
  for (const h of HITBOX) {
    const bone = z.bones[h.bone];
    if (h.part === 'head' && z.lost.head) continue;
    if (h.part === 'arm' && z.lost['arm' + h.limb] && h.fore) continue;
    if (h.part === 'leg' && z.lost['leg' + h.limb] && h.fore) continue;
    _a.set(...h.a).applyMatrix4(bone.matrixWorld); _b.set(...h.b).applyMatrix4(bone.matrixWorld);
    const sc = z.scale || 1, r = h.r * sc;
    const res = segSeg(ro, _re, _a, _b, _c1, _c2);
    if (res.d2 < r * r) {
      // ışın üzerinde giriş noktasına geri çek
      const t = res.s * maxT - Math.sqrt(Math.max(0, r * r - res.d2));
      if (!best || t < best.t) best = { t: Math.max(0, t), part: h.part, limb: h.limb, fore: !!h.fore, extremity: !!h.extremity, bone: h.bone, point: ro.clone().addScaledVector(rd, Math.max(0, t)) };
    }
  }
  return best;
}

// ---------- Animasyon ----------
// Tamamen prosedürel: ayaklar yere basıp topuktan parmağa yuvarlanan IK yürüyüşü, yaylı (gecikmeli) üst gövde,
// kanal tabanlı vuruş tepkileri ve düşme + yerde yerleşme yapan ucuz "ragdoll benzeri" ölümler.
// Kare başına bellek ayrılmaz: her zombinin durumu ilk pozda bir kez kurulur (z.an).
const NB = BONES.length, TAU = Math.PI * 2, HALF_PI = Math.PI / 2;
const L1 = -OFF.shinL[1], L2 = -OFF.footL[1], LMAX = (L1 + L2) * 0.997;     // uyluk / baldır boyu
const HJX = OFF.thighL[0], HJY = OFF.thighL[1];                            // kalça eklemi (hips yerel)
const REST_HY = OFF.hips[1];
const ANK = BIND.footL.y - 0.003, HEEL = -0.075, TOE = 0.175;              // ayak bileği yüksekliği, topuk/parmak ucu (bilekten)
const iHips = BI.hips, iSpine = BI.spine, iChest = BI.chest, iNeck = BI.neck, iHead = BI.head;
const iUA = [BI.uArmL, BI.uArmR], iFA = [BI.fArmL, BI.fArmR], iHA = [BI.handL, BI.handR];
const iTH = [BI.thighL, BI.thighR], iSH = [BI.shinL, BI.shinR], iFT = [BI.footL, BI.footR], LEGI = [iTH, iSH, iFT];
const rnd = (a, b) => a + Math.random() * (b - a);
const cl = (x, a, b) => x < a ? a : x > b ? b : x;
const cl01 = x => x < 0 ? 0 : x > 1 ? 1 : x;
const smooth = t => { t = cl01(t); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
// tepki kanalları (ikinci dereceden sönümlü: darbe → hızlı yükselip yayılan tepki)
const R_HEAD = 0, R_GUT = 1, R_TWIST = 2, R_LEGL = 3, R_LEGR = 4, R_ARML = 5, R_ARMR = 6, R_PUSH = 7, R_SIDE = 8, NR = 9;
// canlı yay sertlikleri (kemik başına): gövde sert, baş ve kollar gevşek → ikincil gecikme
const KA = new Float32Array(NB), ZA = new Float32Array(NB), KD = new Float32Array(NB), ZD = new Float32Array(NB);
for (const [b, k, zt, kd, zd] of [
  ['hips', 300, 0.9, 60, 0.7], ['spine', 260, 0.75, 70, 0.6], ['chest', 210, 0.65, 60, 0.55], ['neck', 150, 0.55, 30, 0.4], ['head', 115, 0.5, 26, 0.35],
  ['uArmL', 120, 0.55, 28, 0.32], ['fArmL', 140, 0.55, 30, 0.32], ['handL', 90, 0.5, 20, 0.3], ['uArmR', 120, 0.55, 28, 0.32], ['fArmR', 140, 0.55, 30, 0.32], ['handR', 90, 0.5, 20, 0.3],
  ['thighL', 400, 1, 45, 0.45], ['shinL', 400, 1, 45, 0.4], ['footL', 400, 1, 28, 0.35], ['thighR', 400, 1, 45, 0.45], ['shinR', 400, 1, 45, 0.4], ['footR', 400, 1, 28, 0.35]]) {
  const i = BI[b]; KA[i] = k; ZA[i] = 2 * Math.sqrt(k) * zt; KD[i] = kd; ZD[i] = 2 * Math.sqrt(kd) * zd;
}
// vuruş yayları (hr) için kemik başına sertlik/sönüm
const HRK = { head: [120, 9], neck: [140, 10], chest: [190, 13], spine: [230, 15], hips: [260, 17], uArmL: [110, 8], uArmR: [110, 8], fArmL: [120, 8], fArmR: [120, 8], handL: [90, 6], handR: [90, 6] };
const HRD = [170, 13];
// yere değme noktaları: kemik, yerel nokta, yarıçap, grup (0 alt gövde, 1 üst gövde, 2 kol)
const CPTS = [
  ['hips', 0, 0.02, 0, 0.14, 0], ['spine', 0, 0.1, 0, 0.135, 1], ['chest', 0, 0.12, 0, 0.145, 1], ['chest', 0.19, 0.15, 0, 0.065, 1], ['chest', -0.19, 0.15, 0, 0.065, 1],
  ['head', 0, 0.1, 0.01, 0.1, 1], ['shinL', 0, 0, 0, 0.065, 0], ['shinR', 0, 0, 0, 0.065, 0],
  ['footL', 0, -0.035, 0.165, 0.018, 0], ['footL', 0, -0.03, -0.065, 0.025, 0], ['footR', 0, -0.035, 0.165, 0.018, 0], ['footR', 0, -0.03, -0.065, 0.025, 0],
  ['fArmL', 0, 0, 0, 0.05, 2], ['fArmR', 0, 0, 0, 0.05, 2], ['handL', 0, -0.08, 0, 0.04, 2], ['handR', 0, -0.08, 0, 0.04, 2]
].map(([b, x, y, z, r, g]) => ({ i: BI[b], x, y, z, r, g, head: b === 'head', leg: b.startsWith('shin') || b.startsWith('foot') ? b.slice(-1) : null }));

// Euler XYZ dönüşü (three.js: R = Rx·Ry·Rz) ve tersi — sonuç _x,_y,_z
let _x = 0, _y = 0, _z = 0;
function rotXYZ(x, y, z, ax, ay, az) {
  let c = Math.cos(az), s = Math.sin(az); const x1 = x * c - y * s, y1 = x * s + y * c;
  c = Math.cos(ay); s = Math.sin(ay); const x2 = x1 * c + z * s, z2 = -x1 * s + z * c;
  c = Math.cos(ax); s = Math.sin(ax); _x = x2; _y = y1 * c - z2 * s; _z = y1 * s + z2 * c;
}
function invXYZ(x, y, z, ax, ay, az) {
  let c = Math.cos(ax), s = Math.sin(ax); const y1 = y * c + z * s, z1 = -y * s + z * c;
  c = Math.cos(ay); s = Math.sin(ay); const x2 = x * c - z1 * s, z2 = x * s + z1 * c;
  c = Math.cos(az); s = Math.sin(az); _x = x2 * c + y1 * s; _y = -x2 * s + y1 * c; _z = z2;
}

function initAnim(z) {
  const kind = z.kind, runner = kind === 'runner', brute = kind === 'brute', v = z.var || (z.var = { lean: 0, arm: 0, tilt: 0, headYaw: 0, headTilt: 0, limp: 0, oneArm: false });
  const A = {
    bl: BONES.map(b => z.bones[b]),
    T: new Float32Array(NB * 3), C: new Float32Array(NB * 3), V: new Float32Array(NB * 3), km: new Float32Array(NB).fill(1),
    rx: new Float32Array(NR), rv: new Float32Array(NR),
    ft: new Float32Array(8), fs: new Float32Array(8), lu: new Float32Array(2), hp: new Float32Array(6), hpInit: false,
    gp: Math.random(), mv: 0, dip: 0, dipV: 0, br: rnd(0, 6), twT: rnd(0.5, 3), stiffK: 1,
    atkV: 0, atkSide: 1, atkLast: 2, tearLast: 0, stagSide: 0, stagLast: 0, wTear: 0, wAtk: 0,
    cyc: 1, duty: 0.6, lift: 0.05, wide: 0.1, zc: 0, heelP: 0, toeP: 0, crouch: 0, bob: 0, sway: 0, drop: 0, yaw: 0, hunch: 0, armMode: 0, twR: 1, loll: 1, toeOut: 0,
    asym: 0, drag: -1, stiff: -1, reach: 0.2, elb: -0.3, wrist: 0.4, hlag: 1, cycMul: 1, slide: 0, buck: 0, armV: 0, armS: 0, legV: 0, headS: 1, twN: 0, twNext: 0,
    dragLimp: -1, kneeT: -1, lastYaw: 0, turn: 0, th: 0, om: 0, phi: 0, psi: 0, land: false, landT: 0, tadj: 0, dType: 0, down: true, noBlend: false,
    limpDef: Math.random() < 0.5 ? 0 : 1, idleZ: [rnd(-0.02, 0.1), rnd(-0.12, 0.0)],
    // ölüm
    d0: false, qh: new THREE.Quaternion(), qa: new THREE.Quaternion(), qy: new THREE.Quaternion(), hq0: new THREE.Quaternion(), hp0: new V3(), ax: new V3(), ay: new V3(0, 1, 0)
  };
  // yürüyüş kişiliği
  if (runner) Object.assign(A, { cyc: rnd(1.9, 2.2), duty: rnd(0.34, 0.4), lift: rnd(0.18, 0.26), wide: rnd(0.05, 0.08), zc: rnd(-0.08, -0.02), heelP: -rnd(0.05, 0.2), toeP: rnd(0.55, 0.8), crouch: rnd(0.03, 0.05), bob: 0.035, sway: 0.02, drop: 0.06, yaw: 0.28, hunch: rnd(0.38, 0.55), armMode: 5, twR: rnd(0.5, 1.2), loll: rnd(0.3, 0.7), toeOut: rnd(0, 0.15) });
  else if (brute) Object.assign(A, { cyc: rnd(1.15, 1.3), duty: rnd(0.64, 0.68), lift: rnd(0.11, 0.15), wide: rnd(0.14, 0.17), zc: -0.05, heelP: -rnd(0.0, 0.12), toeP: rnd(0.2, 0.35), crouch: rnd(0.02, 0.04), bob: 0.02, sway: rnd(0.05, 0.07), drop: rnd(0.07, 0.1), yaw: 0.3, hunch: rnd(0.3, 0.45), armMode: 6, twR: rnd(0.2, 0.5), loll: rnd(0.2, 0.4), toeOut: rnd(0.15, 0.3) });
  else {
    const r = Math.random();
    Object.assign(A, { cyc: rnd(0.9, 1.15), duty: rnd(0.6, 0.67), lift: rnd(0.035, 0.09), wide: rnd(0.06, 0.15), zc: rnd(-0.09, -0.03), heelP: -rnd(0.0, 0.28), toeP: rnd(0.2, 0.55), crouch: rnd(0.0, 0.03), bob: 0.015, sway: rnd(0.025, 0.065), drop: rnd(0.05, 0.13), yaw: rnd(0.15, 0.32), hunch: rnd(0.25, 0.65) + v.lean, twR: rnd(0.3, 1.3), loll: rnd(0.4, 1), toeOut: rnd(0, 0.25),
      armMode: v.oneArm ? 2 : r < 0.42 ? 0 : r < 0.62 ? 1 : r < 0.74 ? 3 : r < 0.86 ? 4 : 2 });
  }
  A.asym = runner ? rnd(-0.02, 0.02) : rnd(-0.06, 0.06);
  A.drag = !runner && Math.random() < 0.35 ? (Math.random() < 0.5 ? 0 : 1) : -1;
  A.stiff = !runner && !brute && Math.random() < 0.22 ? (A.drag === 0 ? 1 : 0) : -1;
  A.reach = rnd(0.15, 0.3); A.elb = rnd(-0.55, -0.2); A.wrist = rnd(0.3, 0.65); A.hlag = rnd(0.8, 1.2);
  A.cycMul = 1; A.lastYaw = z.yaw || 0;
  // eldeki pozdan başla (geçişte sıçrama olmasın)
  for (let i = 0; i < NB; i++) { const r = A.bl[i].rotation; A.C[i * 3] = r.x; A.C[i * 3 + 1] = r.y; A.C[i * 3 + 2] = r.z; }
  z.bones.thighL.rotation.order = 'ZXY'; z.bones.thighR.rotation.order = 'ZXY';
  z.an = A; return A;
}

// ---------- Vuruş tepkisi ----------
// Mermi, vurduğu kemiğe ve üstündeki zincire açısal itki verir (tork = kol × kuvvet, kemiğin kendi ekseninde).
// Ayrıca vurulan yere göre tüm bedene yayılan tepki kanallarını tetikler (kafa geri, karın katlanır, omuz döner, bacak bükülür).
const _bp = new V3(), _br = new V3(), _bt = new V3(), _bq = new THREE.Quaternion();
function spin(z, b, x, y, zz) { const h = z.hr || (z.hr = {}); const e = h[b] || (h[b] = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 }); e.vx += x; e.vy += y; e.vz += zz; const m = 16; e.vx = Math.max(-m, Math.min(m, e.vx)); e.vy = Math.max(-m, Math.min(m, e.vy)); e.vz = Math.max(-m, Math.min(m, e.vz)); }
export function hitImpulse(z, bone, point, dir, power) {
  let b = bone, k = 1;
  while (b && k > 0.08) {
    const bn = z.bones[b]; bn.getWorldPosition(_bp); bn.getWorldQuaternion(_bq).invert();
    _br.subVectors(point, _bp); if (_br.length() < 0.06) _br.setLength(0.06);
    _bt.crossVectors(_br, dir).multiplyScalar(power * k * 0.8).applyQuaternion(_bq);
    spin(z, b, _bt.x, _bt.y, _bt.z);
    b = PARENT[b]; k *= b === 'hips' ? 0.25 : 0.5;
  }
  // beden yerel uzayında yön ve vuruş yeri
  const A = z.an || initAnim(z), yaw = z.mesh.rotation.y, cy = Math.cos(yaw), sy = Math.sin(yaw), sc = z.scale || 1;
  const lx = dir.x * cy - dir.z * sy, lz = dir.x * sy + dir.z * cy;
  const ox = point.x - z.mesh.position.x, oz = point.z - z.mesh.position.z;
  const px = (ox * cy - oz * sy) / sc, py = (point.y - z.mesh.position.y) / sc;
  const s = Math.min(2.2, power / 34), rv = A.rv;
  rv[R_PUSH] += -lz * s * 5; rv[R_SIDE] += lx * s * 4;
  if (bone === 'head' || bone === 'neck') { rv[R_HEAD] += 15 * s; rv[R_TWIST] += -px * lz * s * 70; }
  else if (bone === 'chest') { if (Math.abs(px) > 0.08) rv[R_TWIST] += -px * lz * s * 95; else { rv[R_PUSH] += -lz * s * 6; rv[R_HEAD] += 4 * s; } }
  else if (bone === 'spine' || bone === 'hips') { rv[R_GUT] += (py < 0.9 ? 17 : 14) * s; rv[R_TWIST] += -px * lz * s * 40; }
  else if (bone[0] === 'u' || bone[0] === 'f' || bone[0] === 'h') { const L = bone.endsWith('L'); rv[L ? R_ARML : R_ARMR] += 14 * s; rv[R_TWIST] += (L ? 1 : -1) * 0.2 * -lz * s * 9; }
  else { const L = bone.endsWith('L'); rv[L ? R_LEGL : R_LEGR] += 16 * s; }
  for (let i = 0; i < NR; i++) rv[i] = cl(rv[i], -30, 30);
}
function applySprings(z, dt) {
  const h = z.hr; if (!h) return;
  const n = dt > 0.02 ? 2 : 1, d = dt / n;
  for (const b in h) {
    const e = h[b], kk = HRK[b] || HRD, K = kk[0], D = kk[1];
    for (let i = 0; i < n; i++) {
      e.vx += (-K * e.x - D * e.vx) * d; e.vy += (-K * e.y - D * e.vy) * d; e.vz += (-K * e.z - D * e.vz) * d;
      e.x += e.vx * d; e.y += e.vy * d; e.z += e.vz * d;
    }
    const L = 1.1; e.x = Math.max(-L, Math.min(L, e.x)); e.y = Math.max(-L, Math.min(L, e.y)); e.z = Math.max(-L, Math.min(L, e.z));
    const r = z.bones[b].rotation; r.x += e.x; r.y += e.y; r.z += e.z;
  }
}

// ---------- yardımcılar ----------
function stepReact(A, dt) {
  const x = A.rx, v = A.rv, n = dt > 0.02 ? 2 : 1, d = dt / n;
  for (let k = 0; k < n; k++) for (let i = 0; i < NR; i++) { v[i] += (-60 * x[i] - 12.5 * v[i]) * d; x[i] += v[i] * d; }
}
// yaylı takip: C → T (kemik başına sertlik, km çarpanı)
function stepSprings(A, dt, i0, i1, K, Z, mul) {
  const T = A.T, C = A.C, V = A.V, km = A.km, n = dt > 0.018 ? Math.ceil(dt / 0.018) : 1, d = dt / n;
  for (let i = i0; i < i1; i++) {
    const k = K[i] * km[i] * mul, c = Z[i] * Math.sqrt(km[i] * mul);
    for (let a = i * 3, e = a + 3; a < e; a++) {
      let x = C[a], vv = V[a]; const t = T[a];
      for (let s = 0; s < n; s++) { vv += (k * (t - x) - c * vv) * d; x += vv * d; }
      C[a] = x; V[a] = vv;
    }
  }
}
const setT = (A, i, x, y, z) => { const T = A.T; T[i * 3] = x; T[i * 3 + 1] = y; T[i * 3 + 2] = z; };
const addT = (A, i, x, y, z) => { const T = A.T; T[i * 3] += x; T[i * 3 + 1] += y; T[i * 3 + 2] += z; };
const blendT = (A, i, x, y, z, w) => { const T = A.T, a = i * 3; T[a] += (x - T[a]) * w; T[a + 1] += (y - T[a + 1]) * w; T[a + 2] += (z - T[a + 2]) * w; };

// Bir ayağın yürüyüş hedefi: duruşta zemine basan nokta gövdeye göre geriye kayar (dünyada sabit),
// topuk vuruşu → düz taban → parmak ucundan kalkış; salınımda kaldırma, sürüme, kaskat bacakta dışa savurma.
function gaitFoot(A, side, u, duty, out) {
  const sx = side === 0 ? 1 : -1, S = A.cyc * A.cycMul * duty, drag = A.drag === side, stiff = A.stiff === side;
  let x = sx * A.wide, y, z, p;
  const hp = A.heelP * (drag ? 0.3 : 1), tp = A.toeP * (stiff ? 0.5 : 1);
  if (u < duty) {
    const s = u / duty, G = A.zc + S * (0.5 - s);
    p = s < 0.14 ? hp * (1 - s / 0.14) : s < 0.55 ? 0 : tp * Math.pow((s - 0.55) / 0.45, 1.5);
    const sp = Math.sin(p), cp = Math.cos(p);
    if (p <= 0) { y = ANK * cp + HEEL * sp; z = G + ANK * sp - HEEL * cp; }
    else { y = ANK * cp + TOE * sp; z = G + TOE - HEEL + ANK * sp - TOE * cp; }
  } else {
    const s = (u - duty) / (1 - duty);
    let sp = Math.sin(tp), cp = Math.cos(tp); const G0 = A.zc - S * 0.5, y0 = ANK * cp + TOE * sp, z0 = G0 + TOE - HEEL + ANK * sp - TOE * cp;
    sp = Math.sin(hp); cp = Math.cos(hp); const G1 = A.zc + S * 0.5, y1 = ANK * cp + HEEL * sp, z1 = G1 + ANK * sp - HEEL * cp;
    let w = smooth(s); if (A.armMode === 5) w = smooth(Math.pow(s, 1.25));
    z = z0 + (z1 - z0) * w; y = y0 + (y1 - y0) * w;
    const lift = drag ? 0.012 : stiff ? A.lift * 0.45 : A.lift;
    if (A.armMode === 5) { y += lift * Math.sin(Math.PI * Math.pow(s, 0.65)); z -= 0.12 * Math.sin(Math.PI * s) * (1 - s); } // koşucu: topuk kalçaya
    else y += lift * Math.pow(Math.sin(Math.PI * s), 0.8);
    p = tp + (hp - tp) * smooth(s * 1.15);
    if (drag) p = Math.max(p, 0.45 * Math.sin(Math.PI * Math.min(1, s * 1.1))); // parmak ucu yerde sürünür
    if (stiff) x += sx * 0.085 * Math.sin(Math.PI * s);                           // kaskat bacak dıştan dolanır
    const sp2 = Math.sin(p), cp2 = Math.cos(p), ymin = ANK * cp2 + Math.max(TOE * sp2, HEEL * sp2);
    if (y < ymin) y = ymin;
  }
  out[0] = x; out[1] = y; out[2] = z; out[3] = p;
}
const _fg = new Float32Array(4);

// İki kemikli analitik IK (uyluk ZXY, baldır X, ayak bileği)
function legIK(A, side, hx, hy, hz, rx, ry, rz, ax, ay, az, p) {
  const sx = side === 0 ? 1 : -1;
  invXYZ(ax - hx, ay - hy, az - hz, rx, ry, rz);
  const dx = _x - sx * HJX, dy = _y - HJY, dz = _z;
  const D = Math.max(0.2, Math.sqrt(dx * dx + dy * dy + dz * dz)), Dc = Math.min(D, LMAX);
  const b = Math.atan2(dx, -dy), a = -Math.asin(cl(dz / D, -1, 1));
  const kn = Math.PI - Math.acos(cl((L1 * L1 + L2 * L2 - Dc * Dc) / (2 * L1 * L2), -1, 1));
  const al = Math.acos(cl((L1 * L1 + Dc * Dc - L2 * L2) / (2 * L1 * Dc), -1, 1));
  const tx = a - al;
  setT(A, iTH[side], tx, sx * A.toeOut, b);
  setT(A, iSH[side], kn, 0, 0);
  setT(A, iFT[side], p - (rx + tx + kn), -sx * A.toeOut * 0.5, -(b + rz) * 0.8);
}
// kalça yüksekliği üst sınırı: bacak ayağa yetişebilsin
function reachLim(side, hx, hz, rx, ry, rz, ax, ay, az) {
  const sx = side === 0 ? 1 : -1; rotXYZ(sx * HJX, HJY, 0, rx, ry, rz);
  const ddx = ax - (hx + _x), ddz = az - (hz + _z), h2 = LMAX * LMAX - ddx * ddx - ddz * ddz;
  return ay - _y + (h2 > 0 ? Math.sqrt(h2) : 0);
}

// ---------- Pozlama ----------
export function pose(z, dt) {
  const A = z.an || initAnim(z);
  dt = Math.min(dt || 0, 0.05);
  if (z.dead) { poseDead(z, A, dt); return; }
  if (A.d0) { A.d0 = false; }
  poseAlive(z, A, dt);
}

function poseAlive(z, A, dt) {
  const B = z.bones, v = z.var, T = A.T, t = z.t || 0, runner = z.kind === 'runner', brute = z.kind === 'brute';
  stepReact(A, dt);
  const R = A.rx, ms = z.moveSpeed || 0, moving = ms > 0.05, sc = z.scale || 1;
  A.mv += ((moving ? 1 : 0) - A.mv) * Math.min(1, dt * (moving ? 7 : 4));
  const mv = A.mv;
  // topallama: hasar alan bacak (ya da doğuştan aksak taraf)
  const limp = Math.min(0.85, v.limp || 0), lside = z.limpSide === 'R' ? 1 : z.limpSide === 'L' ? 0 : limp > 0 ? A.limpDef : -1;
  if (lside >= 0 && limp > 0.25 && A.drag < 0) A.dragLimp = lside; else A.dragLimp = -1;
  const dragSave = A.drag; if (A.dragLimp >= 0) A.drag = A.dragLimp;
  A.cycMul = 1 - limp * 0.25;
  if (moving) A.gp = (A.gp + dt * ms / (sc * A.cyc * A.cycMul)) % 1;
  const gp = A.gp;
  // ---- ayak hedefleri (yürüyüş ↔ duruş) ----
  for (let side = 0; side < 2; side++) {
    const u = (gp + side * (0.5 + A.asym)) % 1;
    const duty = cl(A.duty + (side === lside ? -limp * 0.14 : lside >= 0 ? limp * 0.05 : 0), 0.3, 0.8);
    gaitFoot(A, side, u, duty, _fg);
    // topuk vuruşu: ağırlık iner (dizler esner)
    if (u < A.lu[side] && moving) A.dipV -= (brute ? 0.75 : runner ? 0.35 : 0.3) * (side === lside ? 1 + limp * 1.5 : 1);
    A.lu[side] = u;
    const o = side * 4, sx = side === 0 ? 1 : -1;
    const ix = sx * (A.wide + 0.02), iz = A.idleZ[side];
    A.ft[o] = lerp(ix, _fg[0], mv); A.ft[o + 1] = lerp(ANK, _fg[1], mv); A.ft[o + 2] = lerp(iz, _fg[2], mv); A.ft[o + 3] = _fg[3] * mv;
  }
  A.drag = dragSave;
  A.dipV += (-90 * A.dip - 14 * A.dipV) * dt; A.dip += A.dipV * dt;
  // ---- kalça ----
  const ph = TAU * (gp - A.duty * 0.5);
  const cph = Math.cos(ph), sph = Math.sin(ph);
  let hx = A.sway * cph * mv + (1 - mv) * 0.03 * Math.sin(t * 0.55 + A.br), hz = -0.025 - (runner ? 0.03 : 0.07) * A.hunch;
  let hrz = A.drop * cph * mv + v.tilt * 0.25, hry = -A.yaw * (A.ft[2] - A.ft[6]) * mv, hrx = 0.04 + 0.12 * A.hunch + (runner ? 0.1 : 0) * mv;
  let hyDes = REST_HY - A.crouch - (1 - mv) * 0.01 + A.bob * Math.cos(2 * ph) * mv * (runner ? -1 : 1) + A.dip;
  if (lside >= 0 && limp > 0.1) { // aksak bacağa basınca çöküş ve yalpalama
    const inj = Math.max(0, (lside === 0 ? cph : -cph)) * mv, sgn = lside === 0 ? 1 : -1;
    hyDes -= inj * limp * 0.07; hrz -= sgn * inj * limp * 0.16; hx += sgn * inj * limp * 0.03;
  }
  if (A.stiff >= 0) { const sw = Math.max(0, A.stiff === 0 ? -cph : cph) * mv; hrz += (A.stiff === 0 ? 1 : -1) * sw * 0.07; } // kaskat bacak salınırken kalça kalkar
  // dönüşe yatma: baş önden döner, gövde içe yatar
  { let dy = (z.yaw || 0) - A.lastYaw; A.lastYaw = z.yaw || 0; while (dy > Math.PI) dy -= TAU; while (dy < -Math.PI) dy += TAU; A.turn += (cl(dy / Math.max(dt, 1e-3), -3, 3) - A.turn) * Math.min(1, dt * 6); }
  hrz -= A.turn * 0.05 * mv; hry += A.turn * 0.06;
  // ---- gövde, baş ----
  const hunch = A.hunch + (runner ? 0.05 * mv : 0);
  A.br += dt * (runner ? 1.5 + 2.5 * mv : brute ? 1.1 : 1.4);
  const brth = Math.sin(A.br);
  const nod = Math.cos(2 * ph) * mv;
  setT(A, iSpine, hunch * 0.55 + 0.03 * nod - 0.01 * brth, -hry * 0.45, -hrz * 0.7 + v.tilt * 0.3);
  setT(A, iChest, hunch * 0.45 + 0.025 * brth + 0.02 * nod, -hry * 0.85 + (brute ? 0.16 * sph * mv : 0), -hrz * 0.3 + (brute ? 0.09 * sph * mv : 0.03 * sph * mv));
  const look = -(hunch + hrx);
  setT(A, iNeck, look * 0.55 + 0.1 + 0.04 * nod * A.loll, v.headYaw * 0.45 + A.turn * 0.12, v.headTilt * 0.4 - hrz * 0.3);
  setT(A, iHead, look * 0.42 + Math.sin(t * 1.7) * 0.04 * A.loll - 0.02 * brth, v.headYaw * 0.5 + Math.sin(t * 0.9 + A.br) * 0.12 * A.loll, v.headTilt * 0.7 + Math.sin(t * 1.3) * 0.06 * A.loll + 0.06 * sph * mv * A.loll);
  // ---- kollar ----
  const sw = Math.cos(TAU * gp) * mv; // + → sol kol geride (sol bacak önde)
  for (let side = 0; side < 2; side++) {
    const sx = side === 0 ? 1 : -1, s = side === 0 ? sw : -sw;
    let mode = A.armMode;
    if (mode === 2) mode = side === 0 ? 0 : 1; else if (mode === 3) mode = side === 0 ? 1 : 0;
    const dead = (z.deadArm && z.deadArm[side === 0 ? 'L' : 'R']) || (v.oneArm && side === 1);
    A.km[iUA[side]] = A.km[iFA[side]] = A.km[iHA[side]] = dead ? 0.22 : 1;
    if (dead) { setT(A, iUA[side], 0.04 + s * 0.28 + hunch * 0.3, 0, sx * 0.06); setT(A, iFA[side], -0.08, 0, 0); setT(A, iHA[side], 0.08, 0, 0); continue; }
    if (mode === 0 || mode === 4) { // öne uzanan kollar
      const base = (mode === 4 ? -0.75 : -1.25) + v.arm * 0.7 + hunch * 0.35;
      setT(A, iUA[side], base + s * 0.13 + Math.sin(t * 2.1 + side) * 0.05, -sx * 0.08, sx * (A.reach + 0.02 * brth));
      setT(A, iFA[side], A.elb - 0.1 * Math.max(0, -s), 0, 0); setT(A, iHA[side], A.wrist + 0.05 * Math.sin(t * 3 + side), 0, sx * 0.1);
    } else if (mode === 1) { // gevşek sallanan
      setT(A, iUA[side], 0.08 + hunch * 0.5 + s * 0.34, 0, sx * (0.09 + 0.01 * brth));
      setT(A, iFA[side], -0.22 - 0.25 * Math.max(0, -s), 0, 0); setT(A, iHA[side], 0.18, 0, 0);
    } else if (mode === 5) { // koşucu: pençeleyerek pompalar
      setT(A, iUA[side], -1.5 + s * 0.6, -sx * 0.15, sx * (0.22 + 0.1 * Math.max(0, s)));
      setT(A, iFA[side], -0.35 - 0.9 * Math.max(0, s), 0, 0); setT(A, iHA[side], 0.45 - 0.5 * Math.max(0, -s), 0, sx * 0.15);
    } else { // iri: geniş, ağır sallanış
      setT(A, iUA[side], -0.18 + hunch * 0.35 + s * 0.38, 0, sx * (0.32 + 0.03 * brth));
      setT(A, iFA[side], -0.5 - 0.2 * Math.max(0, -s), 0, 0); setT(A, iHA[side], 0.3, 0, 0);
    }
  }
  // ---- seğirme / ısırma hamlesi (rastgele dürtü baş yayına) ----
  A.twT -= dt;
  if (A.twT < 0) {
    A.twT = rnd(0.7, 4) / A.twR;
    const r = Math.random(), V = A.V;
    if (r < 0.5) { V[iHead * 3] += rnd(-5, 5); V[iHead * 3 + 1] += rnd(-7, 7); V[iHead * 3 + 2] += rnd(-6, 6); V[iNeck * 3 + 2] += rnd(-3, 3); }
    else if (r < 0.75) { V[iHead * 3] -= rnd(5, 9); V[iNeck * 3] += rnd(2, 4); } // çene şaklatır gibi kafa hamlesi
    else { const sd = Math.random() < 0.5 ? 0 : 1; V[iUA[sd] * 3] += rnd(-5, 3); V[iUA[sd] * 3 + 2] += rnd(-3, 3); V[iChest * 3 + 1] += rnd(-2, 2); }
  }
  // ---- durum katmanları ----
  let legW = 0, hyDirect = 0; // legW: bacak açıları doğrudan (IK yerine)
  const st = z.state;
  // söküş: tahtayı kavra, gövde ağırlığıyla çek, sars; tahta kopunca geri sendele
  A.wTear += ((st === 'tear' ? 1 : 0) - A.wTear) * Math.min(1, dt * 6);
  if (A.wTear > 0.01) {
    const w = A.wTear, P = cl01((z.tearC || 0) / (z.tearT || 1.5));
    if (P < A.tearLast - 0.4) { A.rv[R_PUSH] += 9; A.V[iUA[0] * 3] += 6; A.V[iUA[1] * 3] += 6; }
    A.tearLast = P;
    const n = 3, q = (P * n) % 1, k = Math.floor(P * n), amp = 0.75 + 0.18 * k;
    const grab = q < 0.3 ? smooth(q / 0.3) : q < 0.45 ? 1 : 1 - smooth((q - 0.45) / 0.55);
    const pull = q < 0.3 ? 0 : q < 0.55 ? smooth((q - 0.3) / 0.25) : 1 - smooth((q - 0.55) / 0.45);
    const jerk = Math.sin(t * 19) * pull * 0.06 * amp;
    hz = lerp(hz, 0.05 * grab - 0.15 * pull * amp, w); hyDes -= w * (0.03 + 0.07 * pull * amp); hrx = lerp(hrx, 0.1 - 0.15 * pull, w);
    blendT(A, iSpine, 0.45 * grab + 0.25 - 0.4 * pull * amp, jerk * 2, 0, w);
    blendT(A, iChest, 0.2 - 0.2 * pull * amp, jerk * 3 + 0.08 * Math.sin(P * 17), 0, w);
    blendT(A, iNeck, -0.25 + 0.15 * pull, 0, 0.1 * pull, w); blendT(A, iHead, -0.15 + jerk * 2, Math.sin(t * 11) * 0.12 * pull, 0, w);
    for (let side = 0; side < 2; side++) {
      const sx = side === 0 ? 1 : -1, alt = Math.sin(t * 5 + side * 2.2) * 0.12 * (1 - pull);
      blendT(A, iUA[side], -1.5 + 0.3 * pull * amp + alt, -sx * 0.1, sx * 0.14, w);
      blendT(A, iFA[side], -0.2 - 1.05 * pull * amp, 0, 0, w);
      blendT(A, iHA[side], 0.25 + 0.2 * pull, 0, 0, w);
      const o = side * 4; A.ft[o] = lerp(A.ft[o], sx * 0.13, w); A.ft[o + 2] = lerp(A.ft[o + 2], side === 0 ? 0.14 : -0.2, w);
    }
  }
  // saldırı: hazırlık → hamle/vuruş (0.62'de hasar) → tutuş → toparlanma
  if (st === 'attack' || st === 'atkRecover') {
    const p = z.atkP || 0;
    if (p < A.atkLast - 0.3 || A.wAtk < 0.05) {
      A.atkSide = Math.random() < 0.5 ? 0 : 1;
      A.atkV = brute ? 3 : runner ? 4 : z.atkFrom === 'tear' ? 5 : (Math.random() * 3) | 0;
      if (z.crawl) A.atkV = 6;
    }
    const prevP = A.atkLast; A.atkLast = p; A.wAtk = Math.min(1, A.wAtk + dt * 8);
    const e1 = smooth(p / 0.38), e2 = p < 0.38 ? 0 : Math.pow(smooth((p - 0.38) / 0.24), 0.7), e3 = smooth((p - 0.72) / 0.28);
    const wd = e1 * (1 - e2), sk = e2 * (1 - e3), w = A.wAtk;
    for (let i = 1; i < 11; i++) A.km[i] = (A.km[i] < 0.5 ? A.km[i] : 1) * (1 + 2.2 * sk * (1 - e2 * 0.5));
    const V = A.atkV, ws = w * wd, ss = w * sk;
    const S = A.atkSide, sxS = S === 0 ? 1 : -1, sg = S === 0 ? -1 : 1;
    let hzW = -0.06, hzS = 0.18, hyW = -0.03, hyS = -0.07, lead = 0.2;
    if (V === 0) { // iki elle pençe: kollar yukarı-geri, sonra aşağı-öne savrulur
      for (let side = 0; side < 2; side++) { const sx = side === 0 ? 1 : -1;
        blendT(A, iUA[side], -2.55, -sx * 0.2, sx * 0.4, ws); blendT(A, iFA[side], -1.3, 0, 0, ws); blendT(A, iHA[side], -0.3, 0, 0, ws);
        const ft = smooth((p - 0.62) / 0.13); blendT(A, iUA[side], -1.15 + 0.55 * ft, sx * 0.1, sx * (0.12 - 0.08 * ft), ss); blendT(A, iFA[side], -0.3, 0, 0, ss); blendT(A, iHA[side], 0.5, 0, 0, ss); }
      blendT(A, iSpine, -0.12, 0, 0, ws); blendT(A, iChest, -0.12, 0, 0, ws); blendT(A, iHead, -0.25, 0, 0, ws);
      blendT(A, iSpine, 0.45, 0, 0, ss); blendT(A, iChest, 0.25, 0, 0, ss); blendT(A, iNeck, -0.2, 0, 0, ss); blendT(A, iHead, 0.1, 0, 0, ss);
    } else if (V === 1 || V === 4 || V === 5) { // kavra ve ısır (koşucu: sıçrayarak, söküşten: pencereden uzanarak)
      const big = V === 4 ? 1.6 : V === 5 ? 0.35 : 1;
      for (let side = 0; side < 2; side++) { const sx = side === 0 ? 1 : -1;
        blendT(A, iUA[side], V === 5 ? -1.65 : -1.45, -sx * 0.15, sx * 0.5, ws); blendT(A, iFA[side], -0.15, 0, 0, ws); blendT(A, iHA[side], -0.2, 0, 0, ws);
        blendT(A, iUA[side], -1.35, sx * 0.15, -sx * 0.06, ss); blendT(A, iFA[side], -1.3, 0, 0, ss); blendT(A, iHA[side], 0.2, 0, 0, ss); }
      blendT(A, iSpine, 0.15, 0, 0, ws); blendT(A, iNeck, -0.3, 0, 0, ws); blendT(A, iHead, -0.3, 0, 0, ws);
      const chomp = p > 0.55 && p < 0.78 ? Math.sin((p - 0.55) * 55) * 0.22 : 0;
      blendT(A, iSpine, 0.45, 0, 0, ss); blendT(A, iChest, 0.2, 0, 0, ss); blendT(A, iNeck, 0.35, 0, 0, ss); blendT(A, iHead, 0.25 + chomp, 0, 0, ss);
      hzS = 0.22 * big; hyW = -0.06; hyS = V === 4 ? -0.02 : -0.06; lead = V === 5 ? 0.05 : 0.22 * Math.min(1.3, big);
      if (V === 4) hyDes += 0.06 * Math.sin(Math.PI * cl01((p - 0.3) / 0.35)) * w; // küçük sıçrama
    } else if (V === 2) { // tek kolla savurma
      blendT(A, iUA[S], -2.0, sxS * 0.3, sxS * 1.0, ws); blendT(A, iFA[S], -1.1, 0, 0, ws);
      blendT(A, iUA[1 - S], -1.15, 0, -sxS * 0.2, ws);
      blendT(A, iChest, -0.05, -0.5 * sg, 0, ws); blendT(A, iSpine, 0.1, -0.2 * sg, 0, ws);
      blendT(A, iUA[S], -1.15, -sxS * 0.3, -sxS * 0.45, ss); blendT(A, iFA[S], -0.35, 0, 0, ss); blendT(A, iHA[S], 0.4, 0, -sxS * 0.3, ss);
      blendT(A, iUA[1 - S], -0.6, 0, -sxS * 0.3, ss);
      blendT(A, iChest, 0.25, 0.6 * sg, 0, ss); blendT(A, iSpine, 0.35, 0.3 * sg, 0.1 * sg, ss); blendT(A, iHead, 0.1, -0.3 * sg, 0, ss);
      hzS = 0.12; lead = 0.16; hry += (-0.25 * sg * wd + 0.3 * sg * sk) * w;
    } else if (V === 3) { // iri: iki yumrukla balyoz
      for (let side = 0; side < 2; side++) { const sx = side === 0 ? 1 : -1;
        blendT(A, iUA[side], -2.85, -sx * 0.3, sx * 0.1, ws); blendT(A, iFA[side], -0.7, 0, 0, ws); blendT(A, iHA[side], 0, 0, 0, ws);
        blendT(A, iUA[side], -0.45, 0, sx * 0.05, ss); blendT(A, iFA[side], -0.25, 0, 0, ss); blendT(A, iHA[side], 0.2, 0, 0, ss); }
      blendT(A, iSpine, -0.2, 0, 0, ws); blendT(A, iChest, -0.15, 0, 0, ws); blendT(A, iHead, -0.2, 0, 0, ws);
      blendT(A, iSpine, 0.75, 0, 0, ss); blendT(A, iChest, 0.35, 0, 0, ss); blendT(A, iNeck, -0.3, 0, 0, ss);
      hzS = 0.15; hyW = 0.02; hyS = -0.13; lead = 0.25;
      if (p > 0.6 && prevP < 0.6) A.dipV -= 1.2;
    } else { // sürünürken: kolla yakala çek
      blendT(A, iUA[S], -3.0, 0, sxS * 0.25, ws); blendT(A, iFA[S], -0.2, 0, 0, ws);
      blendT(A, iUA[S], -1.7, 0, sxS * 0.1, ss); blendT(A, iFA[S], -1.2, 0, 0, ss); blendT(A, iNeck, -0.4, 0, 0, ss);
    }
    hz += (hzW * wd + hzS * sk) * w; hyDes += (hyW * wd + hyS * sk) * w;
    // öndeki ayak hamleyle ileri adım atar
    const o = 0; A.ft[o + 2] += lead * smooth((p - 0.3) / 0.25) * (1 - e3 * 0.6) * w;
  } else { A.wAtk = Math.max(0, A.wAtk - dt * 5); A.atkLast = 2; for (let i = 1; i < 11; i++) if (A.km[i] > 1) A.km[i] = 1; }
  // tırmanma (barikat penceresinden geçiş)
  if (st === 'climb') {
    const k = cl01(z.climbP || 0), sK = Math.sin(Math.PI * k), k1 = Math.sin(Math.PI * cl01(k * 1.7)), k2 = Math.sin(Math.PI * cl01((k - 0.38) / 0.62));
    legW = 1; hyDirect = REST_HY - 0.05 + sK * 0.42;
    setT(A, iTH[0], -1.55 * k1 - 0.1, 0.1, 0.12 * k1); setT(A, iSH[0], 1.7 * k1 + 0.1, 0, 0); setT(A, iFT[0], 0.3 * k1, 0, 0);
    setT(A, iTH[1], -1.3 * k2 + 0.25 * k1, -0.1, -0.2 * k2); setT(A, iSH[1], 1.5 * k2 + 0.2, 0, 0); setT(A, iFT[1], 0.4 * k2, 0, 0);
    blendT(A, iSpine, 0.65 * sK + 0.15, 0, 0, 1); blendT(A, iChest, 0.25 * sK, 0, 0, 1); blendT(A, iNeck, -0.45 * sK, 0, 0, 1);
    for (let side = 0; side < 2; side++) { const sx = side === 0 ? 1 : -1; blendT(A, iUA[side], -1.25 + 0.6 * sK, 0, sx * 0.3, 1); blendT(A, iFA[side], -0.5 + 0.3 * sK, 0, 0, 1); blendT(A, iHA[side], -0.6, 0, 0, 1); }
    hrx = 0.15 + 0.2 * sK;
  }
  // sürünme: kollar sırayla öne uzanıp toprağa tutunur ve gövdeyi çeker, bacaklar sürüklenir
  if (z.crawl) {
    legW = 1; hyDirect = REST_HY; hx = 0; hz = 0; hrz = 0; hry = 0; hrx = 0;
    const cp = A.gp * TAU * 2 + (moving ? 0 : t * 1.5), k = Math.sin(cp), kc = Math.cos(cp);
    setT(A, iSpine, -0.08, 0.12 * k, 0.08 * k); setT(A, iChest, -0.12, 0.18 * k, 0.05 * k); setT(A, iNeck, -0.75, -0.1 * k, 0); setT(A, iHead, -0.35, Math.sin(t) * 0.2, 0);
    for (let side = 0; side < 2; side++) {
      const sx = side === 0 ? 1 : -1, ph2 = side === 0 ? k : -k, reachF = side === 0 ? kc : -kc;
      // ph2>0: kol önde, avuç yerde; çekişte dirsek bükülür
      setT(A, iUA[side], -2.25 - 0.6 * ph2, sx * 0.2, sx * (0.35 + 0.1 * Math.max(0, reachF)));
      setT(A, iFA[side], -0.35 - 0.9 * Math.max(0, -ph2) * (reachF < 0 ? 1 : 0.5), 0, 0); setT(A, iHA[side], 0.5, 0, 0);
      setT(A, iTH[side], 0.05 + 0.04 * ph2, sx * 0.15, sx * 0.12); setT(A, iSH[side], 0.2 + 0.1 * Math.max(0, ph2), 0, 0); setT(A, iFT[side], 0.9, 0, 0);
    }
  }
  // dizüstü çökme (bacaktan sert vuruş): bir diz yerde, sonra kalkar
  let kw = 0;
  if (!z.crawl && z.kneel > 0) {
    const k = Math.min(1, (z.kneelMax - z.kneel) / 0.16, z.kneel / 0.45); kw = k * k * (3 - 2 * k);
    const dn = z.kneelSide === 'R' ? 1 : 0, up = 1 - dn, sxd = dn === 0 ? 1 : -1;
    const sway = Math.sin(t * 2.3) * 0.05;
    hyDirect = REST_HY - 0.45; legW = kw;
    setT(A, iTH[dn], 0.1, 0, sxd * 0.06); setT(A, iSH[dn], 1.6, 0, 0); setT(A, iFT[dn], 0.65, 0, 0);
    setT(A, iTH[up], -1.35, -sxd * 0.15, -sxd * 0.1); setT(A, iSH[up], 1.45, 0, 0); setT(A, iFT[up], -0.05, 0, 0);
    blendT(A, iSpine, 0.45 + sway, 0, sxd * 0.12, kw); blendT(A, iChest, 0.25, 0.1 * sxd, 0, kw);
    blendT(A, iUA[dn], -0.35, 0, sxd * 0.25, kw); blendT(A, iFA[dn], -0.25, 0, 0, kw); blendT(A, iHA[dn], -0.9, 0, 0, kw); // destek eli yere
    hrz = lerp(hrz, sxd * 0.12, kw); hrx = lerp(hrx, 0.1, kw);
  }
  // sendeleme: üst gövde geri savrulur, kollar çarkar, bir ayak geri adım atar
  if (z.stagger > 0) {
    const sm = z.staggerMax || 0.45;
    if (z.stagger > A.stagLast + 0.05) A.stagSide = Math.random() < 0.5 ? 0 : 1;
    const prog = 1 - z.stagger / sm, k = Math.min(1, z.stagger / 0.2) * Math.min(1, prog / 0.15 + 0.2);
    addT(A, iSpine, -0.45 * k, 0, 0); addT(A, iChest, -0.3 * k, 0, 0); addT(A, iNeck, 0.25 * k, 0, 0);
    for (let side = 0; side < 2; side++) { const sx = side === 0 ? 1 : -1; addT(A, iUA[side], -0.5 * k + 0.4 * Math.sin(prog * 9 + side), 0, sx * 0.7 * k); addT(A, iFA[side], 0.2 * k, 0, 0); }
    hz -= 0.12 * k; A.ft[A.stagSide * 4 + 2] -= 0.3 * smooth((prog - 0.05) / 0.35);
  }
  A.stagLast = z.stagger || 0;
  // ---- vuruş tepki kanalları ----
  {
    const hd = R[R_HEAD], gut = R[R_GUT], tw = R[R_TWIST], lgL = R[R_LEGL], lgR = R[R_LEGR], amL = R[R_ARML], amR = R[R_ARMR], pu = R[R_PUSH], sd = R[R_SIDE], fl = z.flinch || 0;
    addT(A, iNeck, -0.45 * hd + 0.2 * pu - 0.3 * gut, -0.25 * tw, 0); addT(A, iHead, -0.55 * hd - 0.1 * gut - 0.2 * fl, -0.15 * tw, 0.15 * sd);
    addT(A, iSpine, -0.12 * hd + 0.55 * gut - 0.3 * pu - 0.2 * fl + 0.25 * (lgL + lgR), 0.25 * tw, 0.25 * sd);
    addT(A, iChest, 0.35 * gut - 0.22 * pu, 0.75 * tw + 0.25 * (amL - amR), 0.1 * sd);
    for (let side = 0; side < 2; side++) {
      const sx = side === 0 ? 1 : -1, am = side === 0 ? amL : amR;
      addT(A, iUA[side], -0.25 * hd - 0.5 * gut + 0.85 * am - 0.3 * pu + sx * 0.5 * tw * (tw * sx > 0 ? 1 : 0.4), 0, -sx * 0.3 * gut + sx * 0.4 * am + sx * 0.35 * (lgL + lgR));
      addT(A, iFA[side], -1.1 * gut + 0.3 * am, 0, 0);
    }
    hz += -0.08 * gut - 0.05 * pu; hyDes -= 0.07 * gut + 0.13 * (lgL + lgR); hrz += -0.2 * lgL + 0.2 * lgR; hrx -= 0.08 * gut;
    A.ft[2] -= 0.05 * lgL; A.ft[6] -= 0.05 * lgR;
  }
  // ---- kalça hedefini yumuşat, ayakları süz, IK ----
  const hp = A.hp, f = Math.min(1, dt * 14);
  if (!A.hpInit) { A.hpInit = true; hp[0] = hx; hp[1] = hyDes; hp[2] = hz; hp[3] = hrx; hp[4] = hry; hp[5] = hrz; for (let i = 0; i < 8; i++) A.fs[i] = A.ft[i]; }
  const fh = mv > 0.6 && st !== 'attack' ? Math.min(1, dt * 40) : f;
  hp[0] += (hx - hp[0]) * fh; hp[2] += (hz - hp[2]) * fh; hp[3] += (hrx - hp[3]) * f; hp[4] += (hry - hp[4]) * fh; hp[5] += (hrz - hp[5]) * fh;
  hp[1] += (hyDes - hp[1]) * Math.min(1, dt * 25);
  const fr = Math.min(1, dt * (12 + 250 * mv * (st === 'attack' ? 0 : 1)));
  for (let side = 0; side < 2; side++) {
    const o = side * 4, dx = A.ft[o] - A.fs[o], dz = A.ft[o + 2] - A.fs[o + 2], d = Math.sqrt(dx * dx + dz * dz);
    A.fs[o] += dx * fr; A.fs[o + 2] += dz * fr; A.fs[o + 3] += (A.ft[o + 3] - A.fs[o + 3]) * fr;
    A.fs[o + 1] = A.ft[o + 1] + Math.min(0.1, d * (1 - fr) * 0.8); // yeniden konumlanırken ayak kalkar
  }
  let hy = hp[1];
  for (let side = 0; side < 2; side++) { const o = side * 4; hy = Math.min(hy, reachLim(side, hp[0], hp[2], hp[3], hp[4], hp[5], A.fs[o], A.fs[o + 1], A.fs[o + 2])); }
  if (legW > 0) hy = lerp(hy, hyDirect, legW);
  if (legW < 1) {
    // doğrudan bacak açılarını sakla, IK'yı hesapla, karıştır
    const S = _legSave; for (let side = 0; side < 2; side++) for (let j = 0; j < 3; j++) { const a = LEGI[j][side] * 3; S[side * 9 + j * 3] = T[a]; S[side * 9 + j * 3 + 1] = T[a + 1]; S[side * 9 + j * 3 + 2] = T[a + 2]; }
    for (let side = 0; side < 2; side++) { const o = side * 4; legIK(A, side, hp[0], hy, hp[2], hp[3], hp[4], hp[5], A.fs[o], A.fs[o + 1], A.fs[o + 2], A.fs[o + 3]); }
    if (legW > 0) for (let side = 0; side < 2; side++) for (let j = 0; j < 3; j++) { const a = LEGI[j][side] * 3; T[a] = lerp(T[a], S[side * 9 + j * 3], legW); T[a + 1] = lerp(T[a + 1], S[side * 9 + j * 3 + 1], legW); T[a + 2] = lerp(T[a + 2], S[side * 9 + j * 3 + 2], legW); }
  }
  // ---- yazma ----
  const hb = B.hips; hb.position.set(hp[0], hy, hp[2]); hb.rotation.set(hp[3], hp[4], hp[5]);
  stepSprings(A, dt, 1, 11, KA, ZA, 1);
  const C = A.C;
  for (let i = 11; i < NB; i++) { const a = i * 3; C[a] = T[a]; C[a + 1] = T[a + 1]; C[a + 2] = T[a + 2]; A.V[a] = A.V[a + 1] = A.V[a + 2] = 0; }
  C[0] = hp[3]; C[1] = hp[4]; C[2] = hp[5];
  for (let i = 1; i < NB; i++) A.bl[i].rotation.set(C[i * 3], C[i * 3 + 1], C[i * 3 + 2]);
  applySprings(z, dt);
}
const _legSave = new Float32Array(18);

// ---------- Ölüm ----------
// Gövde, ayak (ya da çöken dizler) etrafında yerçekimiyle devrilen bir sarkaç gibi düşer; eklemler yumuşak yaylarla
// hedef pozlara sallanır; yere çarpınca sekme ve uzuvlara darbe; yer teması her karede kemik noktalarıyla düzeltilir.
function deadInit(z, A) {
  A.d0 = true; A.km.fill(1);
  const h = z.bones.hips; A.hq0.copy(h.quaternion); A.hp0.copy(h.position);
  const type = z.crawl ? 3 : z.deathType === 'crumple' ? 1 : z.deathType === 'blown' ? 2 : 0;
  A.dType = type; A.noBlend = type === 3;
  const sgn = Math.random() < 0.5 ? -1 : 1, push = A.rx[R_PUSH] + A.rv[R_PUSH] * 0.12;
  let phi = 0, om = 1;
  if (type === 0) {
    const fwd = A.mv > 0.5 ? Math.random() < 0.75 : z.fallDir > 0 ? true : Math.random() < 0.5;
    phi = fwd ? sgn * rnd(0.1, 0.95) : Math.PI + sgn * rnd(0.35, 1.05);
    om = rnd(0.75, 1.1) + (fwd ? (z.kind === 'runner' ? 1.2 : 0.25 * A.mv) : Math.max(0, push) * 0.15);
    A.th = 0.03;
  } else if (type === 2) { phi = (z.fallDir > 0 ? 0 : Math.PI) + rnd(-0.3, 0.3); om = rnd(2.7, 3.3); A.th = 0.08; }
  else if (type === 1) { phi = Math.random() < 0.65 ? rnd(-0.45, 0.45) : sgn * rnd(0.85, 1.3); om = 0; A.th = 0; }
  else { phi = 0; om = 0.4; A.th = z.mesh.rotation.x || 1.41; }
  // en az bükülmeyle yüzüstü (psi=phi) ya da sırtüstü (psi=phi+pi)
  let pd = phi, pu = phi + Math.PI; while (pd > Math.PI) pd -= TAU; while (pd < -Math.PI) pd += TAU; while (pu > Math.PI) pu -= TAU; while (pu < -Math.PI) pu += TAU;
  let psi = Math.abs(pd) < Math.abs(pu) ? pd : pu;
  if (type === 1 || type === 3) psi = pd; // çöken / sürünen: yüzüstü
  A.phi = phi; A.psi = psi; A.om = om; A.land = false; A.landT = 0; A.tadj = 0; A.kneeT = -1;
  A.down = Math.cos(psi - phi) > 0; // yüzüstü mü
  A.buck = Math.random() < 0.5 ? 0 : 1; A.armV = (Math.random() * 3) | 0; A.armS = Math.random() < 0.5 ? 0 : 1;
  A.legV = Math.random(); A.headS = Math.random() < 0.5 ? -1 : 1;
  A.twN = 0; A.twNext = rnd(1.0, 1.8);
  A.ax.set(Math.cos(phi), 0, -Math.sin(phi));
  z.fallDir = Math.cos(phi); // kan gölü gövdenin düştüğü yöne
  A.slide = (type === 0 || type === 1) ? (z.moveSpeed > 0.05 ? z.moveSpeed : A.mv * 0.5) * (z.kind === 'runner' ? 0.9 : 0.6) : 0;
  z.landed = false;
}
const TWB = [iHA[0], iHA[1], iFT[0], iFT[1], iFA[0], iFA[1], iHead, iSH[0]]; // seğirme kemikleri
function poseDead(z, A, dt) {
  if (!A.d0) deadInit(z, A);
  const B = z.bones, t = z.deadT || 0, sc = z.scale || 1, type = A.dType, T = A.T, down = A.down;
  stepReact(A, dt);
  z.mesh.rotation.x = 0; z.mesh.rotation.z = 0;
  z.mesh.position.y = t > 9 ? -(t - 9) * 0.12 : 0;
  if (A.slide > 0.01) { const y = z.mesh.rotation.y, d = A.slide * dt / (z.scale || 1) * (z.scale || 1); z.mesh.position.x += Math.sin(y) * d; z.mesh.position.z += Math.cos(y) * d; A.slide *= Math.exp(-dt * (A.land ? 6 : 1.5)); }
  // uyku: yerleşmiş, seğirmesi bitmiş ve hareketsiz beden her kare yeniden çözülmez (vurulursa uyanır)
  if (A.land && A.slide <= 0.01 && t - A.landT > 3.5 && (A.twN >= 5 || t - A.landT > 8)) {
    let e = 0; const V = A.V, rx = A.rx, rv = A.rv;
    for (let i = 0; i < NB * 3; i++) e += Math.abs(V[i]);
    for (let i = 0; i < NR; i++) e += Math.abs(rv[i]) + Math.abs(rx[i]);
    if (e < 0.05) return;
  }
  // ---- gövde devrilmesi ----
  let pivotH = REST_HY, b = 0; // b: diz çökme oranı (crumple)
  if (type === 1) {
    b = cl01((t - 0.04) / 0.4); b = b * b;
    if (t < 0.44) { A.th = 0.1 * b; A.om = 0; }
    else if (A.kneeT < 0) { A.kneeT = t; A.om = rnd(0.5, 0.9); z.landedKnees = true; }
    pivotH = 0.46;
  }
  const G = (type === 1 ? 15 : type === 3 ? 6 : 8.4) / sc, thEnd = HALF_PI + A.tadj;
  if (!A.land && (type !== 1 || A.kneeT >= 0)) {
    const n = 2, d = dt / n;
    for (let i = 0; i < n; i++) { A.om += G * Math.sin(Math.max(0.02, A.th)) * d; A.th += A.om * d; }
    if (A.th >= thEnd - 0.04) { // çarpma
      A.land = true; A.landT = t; A.th = thEnd - 0.04; A.om = -A.om * 0.16; z.landed = true;
      const V = A.V; for (let i = 1; i < NB; i++) { const m = i >= 5 ? 3.5 : 1.5; V[i * 3] += rnd(-m, m); V[i * 3 + 1] += rnd(-m, m) * 0.5; V[i * 3 + 2] += rnd(-m, m); }
      V[iHead * 3] += (down ? 4 : -4);
    }
  } else if (A.land) { A.om += (-45 * (A.th - thEnd) - 8 * A.om) * dt; A.th += A.om * dt; }
  const th = A.th, fallK = cl01(th / HALF_PI), airK = A.land ? Math.max(0, 1 - (t - A.landT) * 3) : 1;
  const psi = A.psi * smooth(fallK * 1.15) ;
  A.qa.setFromAxisAngle(A.ax, th); A.qy.setFromAxisAngle(A.ay, psi); A.qh.multiplyQuaternions(A.qa, A.qy);
  const hb = B.hips, bl0 = A.noBlend ? 1 : smooth(t / 0.14);
  if (bl0 < 1) hb.quaternion.slerpQuaternions(A.hq0, A.qh, bl0); else hb.quaternion.copy(A.qh);
  const sT = Math.sin(th), cT = Math.cos(th), sp = Math.sin(A.phi), cp = Math.cos(A.phi);
  const ph = type === 1 ? 0.08 * b + 0.1 : 0;
  hb.position.set(lerp(A.hp0.x, sp * (sT * pivotH + ph), bl0), cT * pivotH + (type === 1 ? 0.05 : 0), lerp(A.hp0.z, cp * (sT * pivotH + ph), bl0));
  // ---- eklem hedefleri ----
  const lieK = smooth(fallK * 1.3 - 0.3); // yere yaklaştıkça yatış pozuna
  const ld = down ? 1 : -1; // yüzüstü: yerel +Z yere bakar
  // gövde
  setT(A, iSpine, (type === 2 ? 0.25 * airK : 0.1) * (1 - lieK) + 0.04 * ld * lieK, 0.08 * A.headS * lieK, 0.1 * A.headS * lieK);
  setT(A, iChest, (type === 2 ? 0.2 * airK : 0.08) * (1 - lieK), 0.05 * A.headS * lieK, 0.06 * A.headS * lieK);
  setT(A, iNeck, lerp(type === 1 ? 0.55 : type === 2 ? 0.45 : 0.25, down ? 0.05 : -0.25, lieK), 0.3 * A.headS * lieK, 0.15 * A.headS * lieK);
  setT(A, iHead, lerp(0.2, down ? 0.1 : -0.15, lieK), (down ? 1.1 : 0.55) * A.headS * lieK, 0.25 * A.headS * lieK);
  // kollar: havada geride kalır (savrulur), yerde düzlem içinde yayılır
  for (let side = 0; side < 2; side++) {
    const sx = side === 0 ? 1 : -1, hi = side === A.armS;
    let ax = 0, az = 0, fx = -0.2, fz = 0, hx = 0.1;
    // havada
    if (type === 2) { ax = -1.6 - 0.3 * side; az = sx * 0.6; fx = -0.4; }
    else if (type === 1) { ax = -0.9 * fallK; az = sx * 0.12; fx = -0.15; }
    else { ax = -0.55 - 0.4 * fallK * (hi ? 1 : 0.4); az = sx * 0.45; fx = -0.3; }
    // yatış
    let lx, lz, lfx, lfz;
    if (down) {
      if (A.armV === 0) { lx = -0.12; lz = sx * (hi ? 0.35 : 0.2); lfx = -0.1; lfz = -sx * 0.2; }
      else if (A.armV === 1) { lx = -0.15; lz = sx * (hi ? 2.5 : 0.25); lfx = -0.05; lfz = hi ? sx * 0.6 : 0; }
      else { lx = -0.15; lz = sx * (hi ? 1.25 : 0.4); lfx = -0.05; lfz = hi ? sx * 1.0 : -sx * 0.3; }
    } else {
      if (A.armV === 0) { lx = 0.15; lz = sx * (hi ? 1.2 : 0.9); lfx = -0.25; lfz = 0.25 * sx; }
      else if (A.armV === 1) { lx = 0.12; lz = sx * (hi ? 2.6 : 0.35); lfx = -0.15; lfz = hi ? sx * 0.4 : 0; }
      else { lx = 0.15; lz = sx * (hi ? 0.45 : 1.4); lfx = -0.1; lfz = hi ? sx * 1.3 : sx * 0.3; }
    }
    setT(A, iUA[side], lerp(ax, lx, lieK), 0, lerp(az, lz, lieK));
    setT(A, iFA[side], lerp(fx, lfx, lieK), 0, lerp(fz, lfz, lieK));
    setT(A, iHA[side], lerp(hx, down ? 0.2 : -0.2, lieK), 0, 0);
  }
  // bacaklar
  for (let side = 0; side < 2; side++) {
    const sx = side === 0 ? 1 : -1, bk = side === A.buck;
    let tx, tz, kx, fx, ty = 0;
    if (type === 1) { // dizler çöker, sonra katlanır
      const fold = cl01((th - 0.1) / 1.3);
      const sq = Math.sin(Math.PI * b) * (bk ? 0.62 : 0.55); // önce dizler öne kırılır (çömelir), sonra yere değer
      tx = lerp(-0.15 * b - sq, -0.6 + (bk ? 0.2 : 0), fold); kx = 1.65 * b + sq * 1.05; if (A.kneeT >= 0) kx = Math.max(0.15, 1.62 - th - tx);
      fx = lerp(0, 1.4, smooth((b - 0.45) / 0.55)) - (th + tx + kx) * (1 - fold); tz = sx * (0.06 + 0.1 * fold);
      if (A.land) { const r = smooth((t - A.landT - 0.1) / 1.0); tx = lerp(tx, bk ? 0 : -0.1, r); kx = lerp(kx, bk ? 1.0 : 0.2, r); tz = lerp(tz, sx * (bk ? 0.55 : 0.12), r); ty = sx * (bk ? 1.4 : 0.1) * r; fx = lerp(fx, 1.45, r); }
    } else if (type === 2) { // savrulma: bacaklar havaya kalkar, sonra yere düşer
      tx = -0.75 * airK - (A.land ? 0.1 : 0); kx = 0.45 * airK + 0.2; fx = 0.25; tz = sx * 0.15;
    } else { // devrilme: bir diz önce bükülür, sonra açılır
      const buck = Math.sin(Math.PI * cl01(fallK * 1.4)) * (A.land ? 0 : 1);
      tx = bk ? -0.55 * buck : 0.08 * fallK; kx = bk ? 1.15 * buck + 0.1 : 0.1; fx = 0.2; tz = sx * (0.05 + 0.08 * fallK);
    }
    if (A.land && type !== 1) { // yerde gevşek bacaklar
      const r = smooth((t - A.landT) / 0.6);
      const frog = bk && A.legV > 0.45;
      tx = lerp(tx, frog ? 0 : down ? -0.06 : 0.08, r); kx = lerp(kx, frog ? 1.0 : 0.15, r); tz = lerp(tz, sx * (frog ? 0.55 : down ? 0.1 : 0.16), r);
      ty = sx * (frog ? 1.4 : down ? 0.1 : 0.55) * r; fx = lerp(fx, down ? 1.45 : 0.35, r);
    }
    setT(A, iTH[side], tx, ty, tz); setT(A, iSH[side], kx, 0, 0); setT(A, iFT[side], fx, 0, 0);
  }
  // ölüm sonrası seğirmeler
  if (t > A.twNext && A.twN < 5 && A.land) {
    const V = A.V, pickB = TWB[(Math.random() * 8) | 0], m = rnd(3, 7) * (1 - A.twN * 0.15);
    V[pickB * 3 + ((Math.random() * 3) | 0)] += Math.random() < 0.5 ? -m : m; if (Math.random() < 0.4) { V[iChest * 3] += rnd(-1.5, 1.5); }
    A.twN++; A.twNext = t + rnd(0.35, 1.6);
  }
  // ---- yaylar (gevşek) ----
  const lk = !A.land ? (type === 1 && A.kneeT < 0 ? 8 : 2.5) : 1.5;
  for (let s = 0; s < 2; s++) A.km[iTH[s]] = A.km[iSH[s]] = A.km[iFT[s]] = lk;
  const mul = A.land ? 1 : 0.7;
  stepSprings(A, dt, 1, NB, KD, ZD, mul);
  const C = A.C;
  for (let i = 1; i < NB; i++) A.bl[i].rotation.set(C[i * 3], C[i * 3 + 1], C[i * 3 + 2]);
  applySprings(z, dt);
  groundClamp(z, A, dt);
}
// yere temas: en alçak beden noktası yere oturur; gövde iki ucu da yere değene dek döner (yerleşme)
function groundClamp(z, A, dt) {
  const mesh = z.mesh; mesh.updateMatrixWorld(true);
  const sc = z.scale || 1, base = mesh.position.y, bl = A.bl, lost = z.lost || {};
  let mL = 1e9, mU = 1e9, mA = 1e9;
  for (let k = 0; k < CPTS.length; k++) {
    const P = CPTS[k];
    if (P.head && lost.head) continue; if (P.leg && lost['leg' + P.leg]) continue;
    const e = bl[P.i].matrixWorld.elements, y = e[1] * P.x + e[5] * P.y + e[9] * P.z + e[13] - P.r * sc - base;
    if (P.g === 0) { if (y < mL) mL = y; } else if (P.g === 1) { if (y < mU) mU = y; } else if (y < mA) mA = y;
  }
  const m = Math.min(mL, mU);
  z.bones.hips.position.y -= m / sc;
  if (A.land) { // gövdeyi iki ucu da yere değecek şekilde çevir
    const gU = mU - m, gL = mL - m;
    const dth = cl((gU - gL) / (0.9 * sc) * Math.min(1, dt * 10), -0.03, 0.03), na = cl(A.tadj + dth, -0.35, 0.3);
    A.th += na - A.tadj; A.tadj = na;
  }
  // kol yere girdiyse yayı yukarı it (kaba temas)
  if (mA - m < -0.02 && A.land) { const V = A.V; for (let s = 0; s < 2; s++) { V[iUA[s] * 3] += (A.down ? 1 : -1) * dt * 8; } }
}
