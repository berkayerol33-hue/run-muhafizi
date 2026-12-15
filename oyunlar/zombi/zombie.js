// Son Mevzi — kodla kurulan, iskeletli (tek çizim çağrılı) zombi bedenleri, yürüyüş/saldırı/ölüm pozları ve isabet kapsülleri.
import * as THREE from './three.module.js';
import { ATLAS } from './tex.js';

const V3 = THREE.Vector3;
const BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'uArmL', 'fArmL', 'handL', 'uArmR', 'fArmR', 'handR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR'];
const PARENT = { hips: null, spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck', uArmL: 'chest', fArmL: 'uArmL', handL: 'fArmL', uArmR: 'chest', fArmR: 'uArmR', handR: 'fArmR', thighL: 'hips', shinL: 'thighL', footL: 'shinL', thighR: 'hips', shinR: 'thighR', footR: 'shinR' };
// bağıl konumlar (bağlama pozu, metre). Zombi +Z'ye bakar; L = +X.
const OFF = {
  hips: [0, 0.95, 0], spine: [0, 0.1, 0], chest: [0, 0.22, 0], neck: [0, 0.2, 0], head: [0, 0.08, 0],
  uArmL: [0.2, 0.16, 0], fArmL: [0, -0.29, 0], handL: [0, -0.26, 0], uArmR: [-0.2, 0.16, 0], fArmR: [0, -0.29, 0], handR: [0, -0.26, 0],
  thighL: [0.1, -0.05, 0], shinL: [0, -0.43, 0], footL: [0, -0.42, 0], thighR: [-0.1, -0.05, 0], shinR: [0, -0.43, 0], footR: [0, -0.42, 0]
};
const BI = Object.fromEntries(BONES.map((b, i) => [b, i]));

function worldBind(b) { const o = OFF[b]; const p = new V3(...o); let q = PARENT[b]; while (q) { p.add(new V3(...OFF[q])); q = PARENT[q]; } return p; }
const BIND = Object.fromEntries(BONES.map(b => [b, worldBind(b)]));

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

// ---------- Vuruş tepkisi ----------
// Mermi, vurduğu kemiğe ve üstündeki zincire açısal itki verir (tork = kol × kuvvet, kemiğin kendi ekseninde).
// Yay-sönüm ile geri gelir: kafa geriye savrulur, omuz döner, bacak geri teper.
const _bp = new V3(), _br = new V3(), _bt = new V3(), _bq = new THREE.Quaternion();
function spin(z, b, x, y, zz) { const h = z.hr || (z.hr = {}); const e = h[b] || (h[b] = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 }); e.vx += x; e.vy += y; e.vz += zz; const m = 16; e.vx = Math.max(-m, Math.min(m, e.vx)); e.vy = Math.max(-m, Math.min(m, e.vy)); e.vz = Math.max(-m, Math.min(m, e.vz)); }
export function hitImpulse(z, bone, point, dir, power) {
  let b = bone, k = 1;
  while (b && k > 0.08) {
    const bn = z.bones[b]; bn.getWorldPosition(_bp); bn.getWorldQuaternion(_bq).invert();
    _br.subVectors(point, _bp); if (_br.length() < 0.06) _br.setLength(0.06);
    _bt.crossVectors(_br, dir).multiplyScalar(power * k).applyQuaternion(_bq);
    spin(z, b, _bt.x, _bt.y, _bt.z);
    b = PARENT[b]; k *= b === 'hips' ? 0.25 : 0.5;
  }
}
function applySprings(z, dt) {
  const h = z.hr; if (!h) return;
  const n = dt > 0.02 ? 2 : 1, d = dt / n;
  for (const b in h) {
    const e = h[b];
    for (let i = 0; i < n; i++) {
      e.vx += (-170 * e.x - 13 * e.vx) * d; e.vy += (-170 * e.y - 13 * e.vy) * d; e.vz += (-170 * e.z - 13 * e.vz) * d;
      e.x += e.vx * d; e.y += e.vy * d; e.z += e.vz * d;
    }
    const L = 1.1; e.x = Math.max(-L, Math.min(L, e.x)); e.y = Math.max(-L, Math.min(L, e.y)); e.z = Math.max(-L, Math.min(L, e.z));
    const r = z.bones[b].rotation; r.x += e.x; r.y += e.y; r.z += e.z;
  }
}

// ---------- Pozlama ----------
const lerp = (a, b, t) => a + (b - a) * t;
function setR(b, x, y, z) { b.rotation.set(x, y, z); }
export function pose(z, dt) {
  const B = z.bones, ph = z.phase, s = Math.sin(ph), c = Math.cos(ph), v = z.var;
  const fl = z.flinch; // vurulma sarsıntısı
  // varsayılan: yürüyüş
  let lean = 0.18 + v.lean, armUp = -1.25 + v.arm, armSpread = 0.15, stepAmp = 0.45, bob = 0.03;
  if (z.kind === 'runner') { lean = 0.45; stepAmp = 0.75; bob = 0.06; }
  if (z.kind === 'brute') { lean = 0.25; armUp = -0.5; armSpread = 0.35; stepAmp = 0.35; bob = 0.05; }
  const moving = z.moveSpeed > 0.05 ? 1 : 0;
  const amp = stepAmp * moving;
  B.hips.position.y = B.hips.userData.rest.y + Math.abs(c) * bob * moving - (z.kind === 'brute' ? 0.02 : 0);
  setR(B.hips, 0, s * 0.12 * moving, c * 0.05 * moving + v.tilt * 0.3);
  setR(B.spine, lean * 0.5 - fl * 0.5, -s * 0.1 * moving, -v.tilt * 0.4 + fl * 0.2 * z.flinchSide);
  setR(B.chest, lean * 0.5 - fl * 0.4, -s * 0.12 * moving, 0);
  setR(B.neck, -lean * 0.4 + 0.1, v.headYaw * 0.5, v.headTilt * 0.5);
  setR(B.head, -lean * 0.3 + Math.sin(z.t * 1.7) * 0.06 - fl * 0.5, v.headYaw * 0.5 + Math.sin(z.t * 0.9) * 0.15, v.headTilt + Math.sin(z.t * 1.3) * 0.08);
  // bacaklar (aksak bacak: limpSide; vurulan bacak sonradan topallar)
  const lim = Math.min(0.85, v.limp), lL = z.limpSide === 'R' ? 0 : lim, lR = z.limpSide === 'R' ? lim : 0;
  setR(B.thighL, -s * amp * (1 - lL), 0, 0.05); setR(B.shinL, Math.max(0, s) * amp * 1.4 * (1 - lL) + 0.08, 0, 0); setR(B.footL, -Math.max(0, s) * amp * 0.4, 0, 0);
  setR(B.thighR, s * amp * (1 - lR), 0, -0.05); setR(B.shinR, Math.max(0, -s) * amp * 1.4 * (1 - lR) + 0.08, 0, 0); setR(B.footR, -Math.max(0, -s) * amp * 0.4, 0, 0);
  if (lim > 0.2 && moving) { // topallarken kalça yana yatar, gövde sarsılır
    const side = z.limpSide === 'R' ? -1 : 1, st = Math.max(0, side * s);
    B.hips.position.y -= st * lim * 0.07; B.hips.rotation.z += side * st * lim * 0.18; B.spine.rotation.z -= side * st * lim * 0.12;
  }
  // kollar
  let aL = armUp + s * 0.15 * moving + Math.sin(z.t * 2.1) * 0.08, aR = armUp - s * 0.15 * moving + Math.sin(z.t * 2.3 + 1) * 0.08;
  let eL = -0.35, eR = -0.35;
  if (z.kind === 'runner') { aL = -0.9 + s * 0.9 * moving; aR = -0.9 - s * 0.9 * moving; eL = -1.2; eR = -1.2; }
  if (z.kind === 'brute') { aL = -0.3 + s * 0.3 * moving; aR = -0.3 - s * 0.3 * moving; eL = -0.5; eR = -0.5; }
  if (v.oneArm || (z.deadArm && z.deadArm.R)) { aR = -0.2 + s * 0.2 * moving; eR = -0.1; } // sarkık kol
  if (z.deadArm && z.deadArm.L) { aL = -0.15 - s * 0.2 * moving; eL = -0.1; }
  if (z.state === 'tear') { // tahtayı sökme
    const k = Math.sin(z.t * 7); aL = -1.5 + k * 0.45; aR = -1.5 - k * 0.45; eL = -0.6 - Math.max(0, k) * 0.8; eR = -0.6 - Math.max(0, -k) * 0.8; lean = 0.3;
    setR(B.spine, 0.25 + k * 0.05, k * 0.15, 0);
  }
  if (z.state === 'attack' || z.state === 'atkRecover') {
    const p = z.atkP; // 0..1: kaldır (0-0.6), indir (0.6-0.8), toparla
    const up = p < 0.6 ? p / 0.6 : p < 0.8 ? 1 - (p - 0.6) / 0.2 * 1.4 : -0.4 + (p - 0.8) / 0.2 * 0.4;
    aL = lerp(-1.2, -2.6, up); aR = lerp(-1.2, -2.6, up); eL = eR = lerp(-0.4, -0.9, Math.max(0, up));
    setR(B.spine, 0.2 - up * 0.25 + (p > 0.6 && p < 0.85 ? 0.35 : 0), 0, 0); setR(B.chest, 0.15 - up * 0.2, 0, 0);
  }
  if (z.state === 'climb') { const k = z.climbP; B.hips.position.y += Math.sin(k * Math.PI) * 0.45; setR(B.thighL, -1.2 * Math.sin(k * Math.PI), 0, 0); setR(B.shinL, 1.4 * Math.sin(k * Math.PI), 0, 0); aL = aR = -1.0; setR(B.spine, 0.5 * Math.sin(k * Math.PI), 0, 0); }
  setR(B.uArmL, aL - fl * 0.4, 0, armSpread); setR(B.fArmL, eL, 0, 0); setR(B.handL, 0.3, 0, 0);
  setR(B.uArmR, aR - fl * 0.4, 0, -armSpread); setR(B.fArmR, eR, 0, 0); setR(B.handR, 0.3, 0, 0);
  // sürünme
  if (z.crawl) {
    const k = Math.sin(z.t * 3.2);
    B.hips.position.y = B.hips.userData.rest.y;
    setR(B.spine, -0.1, 0, 0); setR(B.chest, -0.15, 0, 0); setR(B.neck, -0.7, 0, 0); setR(B.head, -0.4, Math.sin(z.t) * 0.2, 0);
    setR(B.uArmL, -2.7 + k * 0.5, 0, 0.3); setR(B.fArmL, -0.4 - Math.max(0, k) * 0.6, 0, 0);
    setR(B.uArmR, -2.7 - k * 0.5, 0, -0.3); setR(B.fArmR, -0.4 - Math.max(0, -k) * 0.6, 0, 0);
    setR(B.thighL, 0.1 + k * 0.1, 0, 0.1); setR(B.thighR, 0.1 - k * 0.1, 0, -0.1); setR(B.shinL, 0.3, 0, 0); setR(B.shinR, 0.3, 0, 0);
  }
  // ölüm: tüm beden devrilir
  if (z.dead) {
    const k = Math.min(1, z.deadT / 0.75), e = k * k * (3 - 2 * k);
    setR(B.spine, 0.2 * e * z.fallDir, 0, 0); setR(B.neck, 0.3 * e, 0, 0.3); setR(B.head, 0, 0.6 * e, 0.4 * e);
    setR(B.uArmL, lerp(aL, -0.6 - 2.0 * (z.fallDir < 0 ? 1 : 0), e), 0, 0.5 * e); setR(B.uArmR, lerp(aR, -0.3 - 2.0 * (z.fallDir < 0 ? 1 : 0), e), 0, -0.7 * e);
    setR(B.thighL, -0.3 * e, 0, 0.1); setR(B.thighR, 0.2 * e, 0, -0.15); setR(B.shinL, 0.5 * e, 0, 0); setR(B.shinR, 0.2 * e, 0, 0);
    // kafadan vurulup çöken: önce dizler kırılır, sonra devrilir
    if (z.deathType === 'crumple') {
      const kb = Math.min(1, z.deadT / 0.42), eb = 1 - Math.pow(1 - kb, 3);
      B.hips.position.y = B.hips.userData.rest.y - 0.42 * eb;
      setR(B.thighL, -1.1 * eb, 0, 0.15); setR(B.thighR, -0.9 * eb, 0, -0.15); setR(B.shinL, 1.9 * eb, 0, 0); setR(B.shinR, 1.7 * eb, 0, 0);
      setR(B.spine, 0.45 * eb, 0, 0.1); setR(B.chest, 0.3 * eb, 0, 0); setR(B.neck, 0.6 * eb, 0, 0.3); setR(B.head, 0.3, 0.4, 0.5 * eb);
      setR(B.uArmL, lerp(aL, -0.2, eb), 0, 0.3); setR(B.uArmR, lerp(aR, -0.1, eb), 0, -0.3); setR(B.fArmL, -0.2, 0, 0); setR(B.fArmR, -0.3, 0, 0);
    }
  }
  // dizüstü çökme (bacaktan sert vuruş): bir diz yerde, sonra kalkar
  if (!z.dead && !z.crawl && z.kneel > 0) {
    const k = Math.min(1, (z.kneelMax - z.kneel) / 0.14, z.kneel / 0.4), e = k * k * (3 - 2 * k);
    const dn = z.kneelSide === 'R' ? 'R' : 'L', up = dn === 'R' ? 'L' : 'R';
    B.hips.position.y = lerp(B.hips.position.y, B.hips.userData.rest.y - 0.44, e);
    const bl = (b, x, y, zz) => { const r = B[b].rotation; r.set(lerp(r.x, x, e), lerp(r.y, y, e), lerp(r.z, zz, e)); };
    bl('thigh' + dn, 0.15, 0, 0); bl('shin' + dn, 1.55, 0, 0); bl('foot' + dn, 0.6, 0, 0);
    bl('thigh' + up, -1.4, 0, 0); bl('shin' + up, 1.4, 0, 0); bl('foot' + up, 0, 0, 0);
    bl('spine', 0.35, 0, 0); bl('chest', 0.2, 0, 0);
    bl('uArm' + dn, -0.4, 0, dn === 'L' ? 0.25 : -0.25); bl('fArm' + dn, -0.6, 0, 0);
  }
  // sendeleme (ağır gövde vuruşu): üst gövde geri savrulur, kollar açılır
  if (!z.dead && z.stagger > 0) {
    const k = Math.min(1, z.stagger / 0.2) * Math.min(1, (z.staggerMax - z.stagger) / 0.06 + 0.2);
    B.spine.rotation.x -= 0.45 * k; B.chest.rotation.x -= 0.35 * k; B.neck.rotation.x -= 0.3 * k;
    B.uArmL.rotation.z += 0.6 * k; B.uArmR.rotation.z -= 0.6 * k; B.uArmL.rotation.x += 0.5 * k; B.uArmR.rotation.x += 0.5 * k;
  }
  applySprings(z, dt);
}
