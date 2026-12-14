// Çelik Eldiven — kodla kurulan insan modeli (boksör / antrenör), eldiven ve pens geometrileri
import * as THREE from './three.module.js';

const V3 = THREE.Vector3;
const UP = new V3(0, 1, 0);

export function M(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  return new THREE.Matrix4().compose(new V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new V3(sx, sy, sz));
}

// Birden çok geometriyi tek çizime birleştir (renk köşe rengi olarak taşınır)
export function mergeGeos(list) {
  const pos = [], nor = [], uv = [], col = [];
  for (const e of list) {
    let g = e.g.index ? e.g.toNonIndexed() : e.g.clone();
    if (e.m) g.applyMatrix4(e.m);
    const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
    const c = e.c || [1, 1, 1];
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      if (n) nor.push(n.getX(i), n.getY(i), n.getZ(i)); else nor.push(0, 1, 0);
      if (u) uv.push(u.getX(i), u.getY(i)); else uv.push(0, 0);
      if (e.cf) { const cc = e.cf(p.getX(i), p.getY(i), p.getZ(i)); col.push(cc[0], cc[1], cc[2]); }
      else col.push(c[0], c[1], c[2]);
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.computeBoundingSphere();
  return out;
}

function lathe(profile, seg = 14, sx = 1, sz = 1) {
  const pts = profile.map(([r, y]) => new THREE.Vector2(Math.max(0.0005, r), y));
  const g = new THREE.LatheGeometry(pts, seg);
  g.scale(sx, 1, sz);
  g.computeVertexNormals();
  return g;
}

// Ön yüzü +Z, sırtı +Y. thumb: başparmağın X yönü (+1 / -1)
export function makeGloveGeo(thumb = 1) {
  const S = (r, w, h) => new THREE.SphereGeometry(1, r, w);
  const parts = [
    { g: S(22, 16), m: M(0, 0, 0.01, 0, 0, 0, 0.068, 0.072, 0.092) },
    { g: S(20, 14), m: M(0, 0.006, 0.05, 0, 0, 0, 0.066, 0.064, 0.058) },
    { g: new THREE.CapsuleGeometry(0.022, 0.05, 6, 10), m: M(thumb * 0.056, -0.018, 0.02, Math.PI / 2 - 0.25, 0, thumb * 0.25) },
    { g: new THREE.CylinderGeometry(0.052, 0.058, 0.11, 18, 1, true), m: M(0, -0.004, -0.095, Math.PI / 2, 0, 0) },
    { g: new THREE.CylinderGeometry(0.0605, 0.0605, 0.034, 18), m: M(0, -0.004, -0.085, Math.PI / 2, 0, 0), c: [1.6, 1.6, 1.6] },
    { g: new THREE.CircleGeometry(0.052, 18), m: M(0, -0.004, -0.15, Math.PI, 0, 0), c: [0.25, 0.25, 0.25] }
  ];
  return mergeGeos(parts);
}

// Antrenör pensi: düz yastık, ön yüzü +Z
export function makeMittGeo() {
  return mergeGeos([
    { g: new THREE.CylinderGeometry(0.105, 0.11, 0.05, 28), m: M(0, 0, 0.02, Math.PI / 2, 0, 0) },
    { g: new THREE.CylinderGeometry(0.07, 0.07, 0.006, 28), m: M(0, 0, 0.046, Math.PI / 2, 0, 0), c: [1.7, 1.7, 1.7] },
    { g: new THREE.CylinderGeometry(0.035, 0.035, 0.007, 20), m: M(0, 0, 0.048, Math.PI / 2, 0, 0), c: [0.35, 0.35, 0.35] },
    { g: new THREE.SphereGeometry(1, 16, 12), m: M(0, 0, -0.03, 0, 0, 0, 0.06, 0.07, 0.05), c: [0.4, 0.4, 0.4] }
  ]);
}

function headGeo(sk) {
  const S = () => new THREE.SphereGeometry(1, 24, 18);
  const lip = [0.72, 0.45, 0.42], brow = [0.32, 0.24, 0.2];
  return mergeGeos([
    { g: S(), m: M(0, 0.01, 0, 0, 0, 0, 0.093, 0.112, 0.103) },
    { g: S(), m: M(0, -0.055, 0.028, 0.25, 0, 0, 0.073, 0.05, 0.07) },
    { g: S(), m: M(0, -0.012, 0.098, -0.35, 0, 0, 0.016, 0.03, 0.022) },
    { g: S(), m: M(0, -0.028, 0.094, 0, 0, 0, 0.022, 0.012, 0.016) },
    { g: S(), m: M(0.092, 0.0, 0.0, 0, 0, 0, 0.016, 0.03, 0.022) },
    { g: S(), m: M(-0.092, 0.0, 0.0, 0, 0, 0, 0.016, 0.03, 0.022) },
    { g: S(), m: M(0, 0.036, 0.083, 0, 0, 0, 0.078, 0.017, 0.03) },
    { g: S(), m: M(0.034, 0.047, 0.094, 0, 0, 0.12, 0.024, 0.006, 0.01), c: brow },
    { g: S(), m: M(-0.034, 0.047, 0.094, 0, 0, -0.12, 0.024, 0.006, 0.01), c: brow },
    { g: S(), m: M(0, -0.058, 0.09, 0, 0, 0, 0.028, 0.009, 0.014), c: lip },
    { g: S(), m: M(0.05, -0.01, 0.07, 0, 0, 0, 0.03, 0.025, 0.03) },
    { g: S(), m: M(-0.05, -0.01, 0.07, 0, 0, 0, 0.03, 0.025, 0.03) }
  ]);
}

function eyesGeo() {
  const iris = [0.18, 0.11, 0.07], white = [0.92, 0.9, 0.86];
  const cf = (x, y, z) => {
    // göz bebeği: ön yüzün ortası
    const lx = x - (x > 0 ? 0.034 : -0.034), ly = y - 0.024, lz = z - 0.078;
    const r = Math.hypot(lx, ly);
    return (lz > 0.008 && r < 0.008) ? (r < 0.0035 ? [0.02, 0.02, 0.02] : iris) : white;
  };
  return mergeGeos([
    { g: new THREE.SphereGeometry(0.0135, 16, 12), m: M(0.034, 0.024, 0.078), cf },
    { g: new THREE.SphereGeometry(0.0135, 16, 12), m: M(-0.034, 0.024, 0.078), cf }
  ]);
}

// Açık yüzlü koruyucu kask
function headgearGeo() {
  const g = new THREE.SphereGeometry(1, 30, 22).toNonIndexed();
  g.scale(0.108, 0.128, 0.118); g.translate(0, 0.012, -0.004);
  const p = g.attributes.position, keep = [];
  for (let i = 0; i < p.count; i += 3) {
    let cx = 0, cy = 0, cz = 0;
    for (let k = 0; k < 3; k++) { cx += p.getX(i + k); cy += p.getY(i + k); cz += p.getZ(i + k); }
    cx /= 3 * 0.108; cy /= 3 * 0.128; cz /= 3 * 0.118;
    const face = cz > 0.38 && cy < 0.62 && cy > -0.95 && Math.abs(cx) < 0.62;
    const bottom = cy < -0.55 && cz < 0.2;
    if (!face && !bottom) keep.push(i);
  }
  const pos = [];
  for (const i of keep) for (let k = 0; k < 3; k++) pos.push(p.getX(i + k), p.getY(i + k), p.getZ(i + k));
  const og = new THREE.BufferGeometry();
  og.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  og.computeVertexNormals();
  const uv = new Float32Array((pos.length / 3) * 2);
  for (let i = 0; i < pos.length / 3; i++) { uv[i * 2] = Math.atan2(pos[i * 3], pos[i * 3 + 2]) * 0.6; uv[i * 2 + 1] = pos[i * 3 + 1] * 6; }
  og.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return og;
}

function hairGeo() {
  const g = new THREE.SphereGeometry(1, 24, 16).toNonIndexed();
  g.scale(0.098, 0.118, 0.108); g.translate(0, 0.016, -0.004);
  const p = g.attributes.position, pos = [];
  for (let i = 0; i < p.count; i += 3) {
    let cy = 0, cz = 0;
    for (let k = 0; k < 3; k++) { cy += p.getY(i + k); cz += p.getZ(i + k); }
    cy /= 3 * 0.118; cz /= 3 * 0.108;
    if (cy > 0.25 || (cy > -0.35 && cz < -0.1)) for (let k = 0; k < 3; k++) pos.push(p.getX(i + k), p.getY(i + k), p.getZ(i + k));
  }
  const og = new THREE.BufferGeometry();
  og.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  og.computeVertexNormals();
  return og;
}

function bootGeo() {
  return mergeGeos([
    { g: new THREE.CylinderGeometry(0.047, 0.05, 0.16, 16), m: M(0, 0.03, 0) },
    { g: new THREE.SphereGeometry(1, 18, 12), m: M(0, -0.035, 0.045, 0, 0, 0, 0.048, 0.04, 0.115) },
    { g: new THREE.CylinderGeometry(0.0485, 0.0485, 0.012, 16), m: M(0, 0.1, 0), c: [1.8, 1.8, 1.8] },
    { g: new THREE.BoxGeometry(0.09, 0.012, 0.22), m: M(0, -0.07, 0.04), c: [0.5, 0.5, 0.5] }
  ]);
}

// Kemik zinciri için analitik iki kemik IK
const _d = new V3(), _b = new V3();
export function ik2(a, t, l1, l2, pole, outMid, outEnd) {
  _d.subVectors(t, a);
  let dist = _d.length();
  if (dist < 1e-5) { _d.set(0, -1, 0); dist = 1e-5; } else _d.divideScalar(dist);
  dist = Math.min(Math.max(dist, Math.abs(l1 - l2) + 0.01), l1 + l2 - 0.002);
  const cosA = (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  _b.copy(pole).addScaledVector(_d, -pole.dot(_d));
  if (_b.lengthSq() < 1e-8) _b.set(0, -1, 0).addScaledVector(_d, -_d.y);
  _b.normalize();
  outMid.copy(a).addScaledVector(_d, cosA * l1).addScaledVector(_b, sinA * l1);
  outEnd.copy(a).addScaledVector(_d, dist);
}

const _zero = new V3(), _pl = new V3();
function ensureColor(g) {
  if (g.attributes.color) return;
  const n = g.attributes.position.count, a = new Float32Array(n * 3).fill(1);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
}
const _v = new V3(), _v2 = new V3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _e = new THREE.Euler();
function placeSeg(mesh, a, b) {
  _v.subVectors(b, a);
  const len = _v.length() || 1e-4;
  mesh.position.copy(a);
  mesh.scale.set(1, len, 1);
  mesh.quaternion.setFromUnitVectors(UP, _v.divideScalar(len));
}

export class Boxer {
  constructor(o) {
    this.o = o;
    const sc = o.scale || 1, bw = o.build || 1;
    this.sc = sc;
    const g = this.group = new THREE.Group();
    g.scale.setScalar(sc);
    this.skinMat = new THREE.MeshStandardMaterial({ color: o.skin, roughness: 0.52, metalness: 0, vertexColors: true, normalMap: o.tex.skin.normalMap, normalScale: new THREE.Vector2(0.35, 0.35), map: o.tex.skin.map });
    this.skinMat.onBeforeCompile = sh => {
      // ince kenar ışığı: deri altı saçılımı hissi
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\nfloat rimF = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 3.0);\ntotalEmissiveRadiance += vec3(0.32, 0.09, 0.05) * rimF * 0.35;');
    };
    const skinPlain = new THREE.MeshStandardMaterial({ color: o.skin, vertexColors: true, roughness: 0.55, normalMap: o.tex.skin.normalMap, normalScale: new THREE.Vector2(0.3, 0.3), map: o.tex.skin.map });
    skinPlain.onBeforeCompile = this.skinMat.onBeforeCompile;
    this.skinPlain = skinPlain;
    const trunks = new THREE.MeshStandardMaterial({ color: o.trunks, roughness: 0.38, metalness: 0.05, vertexColors: true, normalMap: o.tex.fabric.normalMap, normalScale: new THREE.Vector2(0.4, 0.4) });
    const gloveMat = this.gloveMat = new THREE.MeshStandardMaterial({ color: o.gloveColor, roughness: 0.32, metalness: 0.02, vertexColors: true, normalMap: o.tex.leather.normalMap, normalScale: new THREE.Vector2(0.5, 0.5), emissive: 0x000000 });
    const bootMat = new THREE.MeshStandardMaterial({ color: o.boots || 0x1b1b1f, roughness: 0.45, vertexColors: true, normalMap: o.tex.leather.normalMap });
    const shirtMat = o.shirt ? new THREE.MeshStandardMaterial({ color: o.shirt, vertexColors: true, roughness: 0.85, normalMap: o.tex.fabric.normalMap }) : null;
    const add = (geo, mat) => { ensureColor(geo); const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.frustumCulled = false; g.add(m); return m; };

    // gövde
    const torsoMat = shirtMat || skinPlain;
    this.abdomen = add(lathe([[0.125, 0], [0.13, 0.15], [0.128, 0.26], [0.135, 0.3]], 18, 1.12 * bw, 0.8), torsoMat);
    this.chest = add(lathe([[0.13, 0], [0.145, 0.08], [0.168, 0.15], [0.178, 0.2], [0.17, 0.25], [0.12, 0.29], [0.055, 0.31]], 20, 1.28 * bw, 0.74), torsoMat);
    // göğüs kasları ve sırt (yalnız tişörtsüz)
    if (!shirtMat) {
      this.pecs = add(mergeGeos([
        { g: new THREE.SphereGeometry(1, 16, 12), m: M(0.065 * bw, 0.17, 0.09, 0.2, 0, 0, 0.085 * bw, 0.06, 0.04) },
        { g: new THREE.SphereGeometry(1, 16, 12), m: M(-0.065 * bw, 0.17, 0.09, 0.2, 0, 0, 0.085 * bw, 0.06, 0.04) },
        { g: new THREE.SphereGeometry(1, 14, 10), m: M(0.04, 0.035, 0.085, 0, 0, 0, 0.05, 0.1, 0.03) },
        { g: new THREE.SphereGeometry(1, 14, 10), m: M(-0.04, 0.035, 0.085, 0, 0, 0, 0.05, 0.1, 0.03) },
        { g: new THREE.SphereGeometry(1, 16, 12), m: M(0, 0.24, -0.02, 0, 0, 0, 0.16 * bw, 0.06, 0.09) }
      ]), this.skinMat);
    }
    // şort
    this.shorts = add(mergeGeos([
      { g: lathe([[0.155, -0.16], [0.16, -0.04], [0.145, 0.06], [0.14, 0.11]], 22, 1.15 * bw, 0.92) },
      { g: lathe([[0.143, 0.07], [0.146, 0.09], [0.146, 0.13], [0.141, 0.14]], 22, 1.16 * bw, 0.93), c: o.trimC || [2.2, 2.2, 2.2] }
    ]), trunks);
    this.thigh = [0, 1].map(() => add(lathe([[0.088, 0], [0.09, 0.15], [0.08, 0.32], [0.072, 0.4], [0.07, 0.42]], 14), trunks));
    this.knee = [0, 1].map(() => add(new THREE.SphereGeometry(0.052, 14, 10), skinPlain));
    this.calf = [0, 1].map(() => add(lathe([[0.046, 0], [0.056, 0.12], [0.052, 0.22], [0.04, 0.34], [0.034, 0.44]], 12), skinPlain));
    this.boot = [0, 1].map(() => add(bootGeo(), bootMat));
    // kollar
    this.delt = [0, 1].map(() => add(new THREE.SphereGeometry(0.064 * bw, 16, 12), shirtMat || skinPlain));
    this.upper = [0, 1].map(() => add(lathe([[0.052, 0], [0.056, 0.06], [0.06 * bw, 0.13], [0.052, 0.22], [0.044, 0.28], [0.04, 0.3]], 14), shirtMat ? skinPlain : skinPlain));
    this.elbow = [0, 1].map(() => add(new THREE.SphereGeometry(0.041, 12, 10), skinPlain));
    this.fore = [0, 1].map(() => add(lathe([[0.042, 0], [0.049 * bw, 0.06], [0.045, 0.14], [0.036, 0.24], [0.034, 0.27]], 12), skinPlain));
    // eldiven veya pens
    if (o.mitts) {
      const mitt = makeMittGeo();
      this.hand = [0, 1].map(() => add(mitt, gloveMat));
    } else {
      this.hand = [add(makeGloveGeo(-1), gloveMat), add(makeGloveGeo(1), gloveMat)];
    }
    // boyun ve baş
    this.neck = add(lathe([[0.058 * bw, 0], [0.054, 0.06], [0.05, 0.12]], 14), skinPlain);
    this.head = new THREE.Group(); g.add(this.head);
    const hm = new THREE.Mesh(headGeo(), this.skinMat); hm.castShadow = true; hm.frustumCulled = false; this.head.add(hm);
    const em = new THREE.Mesh(eyesGeo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.15 })); em.frustumCulled = false; this.head.add(em);
    if (o.headgear) {
      const hg = new THREE.Mesh(headgearGeo(), new THREE.MeshStandardMaterial({ color: o.headgear, roughness: 0.4, side: THREE.DoubleSide, normalMap: o.tex.leather.normalMap }));
      hg.castShadow = true; hg.frustumCulled = false; this.head.add(hg);
    } else if (o.hair) {
      const hr = new THREE.Mesh(hairGeo(), new THREE.MeshStandardMaterial({ color: o.hair, roughness: 0.9 }));
      hr.castShadow = true; hr.frustumCulled = false; this.head.add(hr);
    }
    // boyutlar
    this.L = { upper: 0.3, fore: 0.27, thigh: 0.45, shin: 0.44, shoulder: 0.2 * bw, hip: 0.095 };
    // poz girdileri
    this.pos = new V3(); this.yaw = 0;
    this.lean = 0; this.side = 0; this.twist = 0; this.crouch = 0; this.bob = 0;
    this.headOff = new V3(); this.headTilt = new V3();
    this.lookAt = new V3(0, 1.6, 0);
    this.handT = [new V3(), new V3()];
    this.handFace = [null, null];
    this.pole = [new V3(0.5, -1, -0.3), new V3(-0.5, -1, -0.3)];
    this.down = 0; // 0..1 yere çökme
    // çıktılar (dünya)
    this.headW = new V3(); this.chestW = new V3(); this.pelvisW = new V3(); this.handW = [new V3(), new V3()];
    this.fwdW = new V3(0, 0, 1);
    // ayak izi
    this.feet = [new V3(0.14, 0, 0.16), new V3(-0.16, 0, -0.17)];
    this.footFrom = [new V3(), new V3()]; this.footTo = [new V3(), new V3()];
    this.stepT = [-1, -1];
    this.planted = false;
    this._P = new V3(); this._C = new V3(); this._N = new V3(); this._H = new V3();
    this._sh = [new V3(), new V3()]; this._el = [new V3(), new V3()]; this._wr = [new V3(), new V3()];
    this._hip = [new V3(), new V3()]; this._kn = [new V3(), new V3()]; this._an = [new V3(), new V3()];
    this._qp = new THREE.Quaternion(); this._qc = new THREE.Quaternion();
    this._l = new V3(); this._u = new V3(); this._f = new V3();
  }

  // Dünya noktasını yerel boksör uzayına çevir
  toLocal(w, out) {
    out.copy(w).sub(this.group.position);
    out.applyAxisAngle(UP, -this.yaw).divideScalar(this.sc);
    return out;
  }
  toWorld(l, out) {
    out.copy(l).multiplyScalar(this.sc).applyAxisAngle(UP, this.yaw).add(this.group.position);
    return out;
  }
  chestPoint(x, y, z, out) {
    // göğüs çerçevesinde bir nokta (yerel) → dünya
    out.set(x, y, z).applyQuaternion(this._qc).add(this._C);
    return this.toWorld(out, out);
  }

  snapFeet() {
    this.group.position.copy(this.pos); this.group.rotation.y = this.yaw;
    const ideal = [[0.14, 0.16], [-0.16, -0.17]];
    for (let i = 0; i < 2; i++) { this.toWorld(_v.set(ideal[i][0], 0, ideal[i][1]), this.feet[i]); this.stepT[i] = -1; }
    this.planted = true;
  }

  update(dt, t) {
    const g = this.group, L = this.L;
    g.position.copy(this.pos); g.rotation.y = this.yaw;
    if (!this.planted) this.snapFeet();
    // --- ayak hareketi ---
    const ideal = [[0.14, 0.16], [-0.16, -0.17]];
    for (let i = 0; i < 2; i++) {
      if (this.stepT[i] >= 0) {
        this.stepT[i] += dt / 0.17;
        if (this.stepT[i] >= 1) { this.stepT[i] = -1; this.feet[i].copy(this.footTo[i]); }
      }
    }
    if (this.stepT[0] < 0 && this.stepT[1] < 0 && this.down < 0.3) {
      let worst = -1, wd = 0.11 * this.sc;
      for (let i = 0; i < 2; i++) {
        this.toWorld(_v.set(ideal[i][0], 0, ideal[i][1]), _v2);
        const d = _v2.distanceTo(this.feet[i]);
        if (d > wd) { wd = d; worst = i; }
      }
      if (worst >= 0) {
        const i = worst;
        this.footFrom[i].copy(this.feet[i]);
        this.toWorld(_v.set(ideal[i][0], 0, ideal[i][1]), this.footTo[i]);
        this.stepT[i] = 0;
      }
    }
    const footW = [new V3(), new V3()], lift = [0, 0];
    for (let i = 0; i < 2; i++) {
      if (this.stepT[i] >= 0) {
        const s = this.stepT[i], e = s * s * (3 - 2 * s);
        footW[i].lerpVectors(this.footFrom[i], this.footTo[i], e);
        lift[i] = Math.sin(Math.PI * s) * 0.045;
      } else footW[i].copy(this.feet[i]);
    }
    // --- gövde ---
    const down = this.down;
    const hipH = 0.9 - 0.045 * this.crouch - 0.42 * down + this.bob;
    const P = this._P.set(-this.side * 0.05, hipH, this.lean * 0.12 - down * 0.05);
    const qp = this._qp.setFromEuler(_e.set(this.lean * 0.35 + down * 0.5, 0, -this.side * 0.25));
    const qc = this._qc.copy(qp).multiply(_q.setFromEuler(_e.set(this.lean * 0.25 + this.crouch * 0.15 + down * 0.35, this.twist, -this.side * 0.12)));
    const pu = _v.set(0, 1, 0).applyQuaternion(qp);
    const M0 = _v2.copy(P).addScaledVector(pu, 0.25);
    const cu = this._u.set(0, 1, 0).applyQuaternion(qc), cl = this._l.set(1, 0, 0).applyQuaternion(qc), cf = this._f.set(0, 0, 1).applyQuaternion(qc);
    const C = this._C.copy(M0).addScaledVector(cu, 0.27);
    // gövde parçaları
    this.abdomen.position.copy(P); this.abdomen.quaternion.copy(qp);
    this.shorts.position.copy(P).addScaledVector(pu, -0.02); this.shorts.quaternion.copy(qp);
    this.chest.position.copy(M0); this.chest.quaternion.copy(qc);
    if (this.pecs) { this.pecs.position.copy(M0); this.pecs.quaternion.copy(qc); }
    // boyun, baş
    const N = this._N.copy(C).addScaledVector(cu, 0.03);
    const H = this._H.copy(N).addScaledVector(cu, 0.11).add(this.headOff);
    placeSeg(this.neck, N, _v.copy(H).addScaledVector(cu, -0.02));
    this.head.position.copy(H);
    // bakış
    const la = this.toLocal(this.lookAt, _v).sub(H);
    let hy = Math.atan2(la.x, la.z), hp = -Math.atan2(la.y, Math.hypot(la.x, la.z));
    hy = Math.max(-0.9, Math.min(0.9, hy)); hp = Math.max(-0.5, Math.min(0.6, hp)) + down * 0.6;
    this.head.quaternion.setFromEuler(_e.set(hp + this.headTilt.x, hy + this.headTilt.y, this.headTilt.z, 'YXZ'));
    // kollar
    for (let i = 0; i < 2; i++) {
      const s = i === 0 ? 1 : -1;
      const sh = this._sh[i].copy(C).addScaledVector(cl, s * L.shoulder).addScaledVector(cu, -0.035);
      this.delt[i].position.copy(sh);
      const tgt = this.toLocal(this.handT[i], _v);
      // bilek, eldiven merkezinin biraz gerisinde
      const dirSh = _v2.subVectors(tgt, sh); const dl = dirSh.length() || 1; dirSh.divideScalar(dl);
      const wr = _v.addScaledVector(dirSh, -0.06);
      const pl = _pl.copy(this.pole[i]).applyQuaternion(qc);
      ik2(sh, wr, L.upper, L.fore, pl, this._el[i], this._wr[i]);
      placeSeg(this.upper[i], sh, this._el[i]);
      this.elbow[i].position.copy(this._el[i]);
      placeSeg(this.fore[i], this._el[i], this._wr[i]);
      const hand = this.hand[i];
      _v2.subVectors(this._wr[i], this._el[i]).normalize();
      hand.position.copy(this._wr[i]).addScaledVector(_v2, 0.055);
      if (this.handFace[i]) {
        const f = _v.copy(this.handFace[i]).applyAxisAngle(UP, -this.yaw);
        _m.lookAt(_zero, f, cu); hand.quaternion.setFromRotationMatrix(_m);
        // lookAt matrisi -Z'yi hedefe çevirir; ön yüz +Z olsun diye döndür
        hand.quaternion.multiply(_q.setFromAxisAngle(UP, Math.PI));
      } else {
        _m.lookAt(_zero, _v2, cu); hand.quaternion.setFromRotationMatrix(_m);
        hand.quaternion.multiply(_q.setFromAxisAngle(UP, Math.PI));
      }
      this.toWorld(hand.position, this.handW[i]);
    }
    // bacaklar
    for (let i = 0; i < 2; i++) {
      const s = i === 0 ? 1 : -1;
      const hip = this._hip[i].copy(P).addScaledVector(_v.set(1, 0, 0).applyQuaternion(qp), s * L.hip).addScaledVector(pu, -0.06);
      const an = this.toLocal(footW[i], this._an[i]); an.y = 0.085 + lift[i];
      const pole = _v2.set(s * 0.25, 0, 1);
      if (down > 0.5 && i === 1) pole.set(0, 0, 1);
      ik2(hip, an, L.thigh, L.shin, pole, this._kn[i], an);
      placeSeg(this.thigh[i], hip, this._kn[i]);
      this.knee[i].position.copy(this._kn[i]);
      placeSeg(this.calf[i], this._kn[i], an);
      this.boot[i].position.copy(an);
      this.boot[i].rotation.set(0, s * 0.25, 0);
    }
    // çıktılar
    this.toWorld(H, this.headW);
    this.toWorld(C, this.chestW);
    this.toWorld(P, this.pelvisW);
    this.fwdW.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
  }
}
