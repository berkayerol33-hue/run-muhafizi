// Delik görselleri: çim yüzey, ahşap kenarlar, taş etek, delik, bayrak, tabela, değirmen, kayan taşlar, gölet, deniz kabuğu.
import * as THREE from './three.module.js';
import { PLATEAU_Y, PAD_TOP } from './courses.js';
import { BALL_R, CUP_R, buildCollision, pointInPoly, moverState } from './physics.js';
import { turfTextures, woodTextures, stoneTextures, flagTexture, signTexture, waterNormal } from './textures.js';
import { oliveGeos } from './world.js';

const BEAM_W = 0.075, BEAM_H = 0.085, BOTTOM = -PAD_TOP - 0.3;

let M = null;
export function sharedMaterials() {
  if (M) return M;
  const turf = turfTextures(), wood = woodTextures(), stone = stoneTextures(true, 5), stoneN = stoneTextures(false, 8);
  turf.map.repeat.set(1, 1); turf.normal.repeat.set(1, 1);
  const wn = waterNormal();
  M = {
    turf: new THREE.MeshStandardMaterial({ map: turf.map, normalMap: turf.normal, normalScale: new THREE.Vector2(0.6, 0.6), vertexColors: true, roughness: 0.92, envMapIntensity: 0.5 }),
    wood: new THREE.MeshStandardMaterial({ map: wood.map, normalMap: wood.normal, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.55, envMapIntensity: 0.8 }),
    stone: new THREE.MeshStandardMaterial({ map: stone.map, normalMap: stone.normal, roughness: 0.9 }),
    stoneN: new THREE.MeshStandardMaterial({ map: stoneN.map, normalMap: stoneN.normal, roughness: 0.92 }),
    cup: new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.BackSide, roughness: 0.6 }),
    cupBottom: new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.9 }),
    pole: new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.35 }),
    mat: new THREE.MeshStandardMaterial({ color: 0x1f3d22, roughness: 0.95 }),
    white: new THREE.MeshStandardMaterial({ color: 0xf5f2ea, roughness: 0.6 }),
    sailCloth: new THREE.MeshStandardMaterial({ color: 0xf4eee0, roughness: 0.85, side: THREE.DoubleSide }),
    darkWood: new THREE.MeshStandardMaterial({ color: 0x5a3a22, roughness: 0.7 }),
    roof: new THREE.MeshStandardMaterial({ color: 0x7b5a3a, roughness: 0.85 }),
    water: new THREE.MeshPhysicalMaterial({ color: 0x2a7f86, roughness: 0.06, metalness: 0, normalMap: wn, normalScale: new THREE.Vector2(0.35, 0.35), transparent: true, opacity: 0.88, envMapIntensity: 1.2 }),
    soil: new THREE.MeshStandardMaterial({ color: 0x5a4632, roughness: 1 }),
    shell: new THREE.MeshPhysicalMaterial({ color: 0xf2bfa0, roughness: 0.3, sheen: 0.5, side: THREE.DoubleSide, clearcoat: 0.6 }),
    bark: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }),
    leaf: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }),
  };
  M.waterTex = wn; wn.repeat.set(2, 2);
  return M;
}

// Üçgeni kenarları maxL'den kısa olana dek böl
function subdivide(tris, maxL) {
  const out = [];
  const stack = tris.slice();
  while (stack.length) {
    const [a, b, c] = stack.pop();
    const ab = Math.hypot(a[0] - b[0], a[1] - b[1]), bc = Math.hypot(b[0] - c[0], b[1] - c[1]), ca = Math.hypot(c[0] - a[0], c[1] - a[1]);
    const m = Math.max(ab, bc, ca);
    if (m <= maxL) { out.push([a, b, c]); continue; }
    if (m === ab) { const p = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; stack.push([a, p, c], [p, b, c]); }
    else if (m === bc) { const p = [(b[0] + c[0]) / 2, (b[1] + c[1]) / 2]; stack.push([a, b, p], [a, p, c]); }
    else { const p = [(c[0] + a[0]) / 2, (c[1] + a[1]) / 2]; stack.push([a, b, p], [p, b, c]); }
  }
  return out;
}

function surfaceGeometry(hole, col) {
  const V = (p) => new THREE.Vector2(p[0], p[1]);
  let contour = hole.outer.map(V);
  if (!THREE.ShapeUtils.isClockWise(contour)) contour.reverse();
  const holes = [];
  const cupC = []; for (let i = 0; i < 28; i++) { const a = i / 28 * Math.PI * 2; cupC.push(new THREE.Vector2(hole.cup[0] + Math.cos(a) * CUP_R, hole.cup[1] + Math.sin(a) * CUP_R)); }
  holes.push(cupC);
  for (const isl of hole.islands) holes.push(isl.map(V));
  for (const h of holes) if (THREE.ShapeUtils.isClockWise(h)) h.reverse();
  const faces = THREE.ShapeUtils.triangulateShape(contour, holes);
  const all = contour.concat(...holes);
  const tris = faces.map(f => f.map(i => [all[i].x, all[i].y]));
  const fine = subdivide(tris, 0.16);
  const pos = [], nrm = [], uv = [], colr = [];
  const segs = col.segs;
  const wallDist = (x, z) => {
    let m = 1;
    for (const s of segs) {
      const dx = s.bx - s.ax, dz = s.bz - s.az, L2 = dx * dx + dz * dz;
      let u = ((x - s.ax) * dx + (z - s.az) * dz) / L2; u = Math.max(0, Math.min(1, u));
      m = Math.min(m, Math.hypot(x - s.ax - dx * u, z - s.az - dz * u));
    }
    for (const p of hole.posts) m = Math.min(m, Math.max(0, Math.hypot(x - p[0], z - p[1]) - p[2]));
    return m;
  };
  const e = 0.01;
  for (const t of fine) {
    // yukarı bakan sarım
    const cr = (t[1][0] - t[0][0]) * (t[2][1] - t[0][1]) - (t[1][1] - t[0][1]) * (t[2][0] - t[0][0]);
    const tri = cr > 0 ? [t[0], t[2], t[1]] : t;
    for (const [x, z] of tri) {
      const y = hole.h(x, z);
      pos.push(x, y, z);
      const gx = (hole.h(x + e, z) - hole.h(x - e, z)) / (2 * e), gz = (hole.h(x, z + e) - hole.h(x, z - e)) / (2 * e);
      const L = Math.hypot(gx, 1, gz); nrm.push(-gx / L, 1 / L, -gz / L);
      uv.push(x / 1.1, z / 1.1);
      const stripe = 0.5 + 0.5 * Math.sin(z * Math.PI / 0.55);
      let k = 0.95 + 0.1 * Math.pow(stripe, 3);
      const wd = wallDist(x, z); if (wd < 0.16) k *= 0.72 + 0.28 * (wd / 0.16);
      const dc = Math.hypot(x - hole.cup[0], z - hole.cup[1]); if (dc < 0.09) k *= 0.88;
      colr.push(k, k, k);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
  return g;
}

// Bir kenar boyunca dikey/üst yüzler üreten şerit
function edgeStrip(hole, a, b, away, opts) {
  const { w, topH, bottom, ext, innerFace, topFace, outerFace } = opts;
  const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz), tx = dx / L, tz = dz / L;
  const [ax, az] = away;
  const n = Math.max(2, Math.ceil((L + 2 * ext) / 0.2) + 1);
  const pos = [], nrm = [], uv = [];
  const quad = (p0, p1, p2, p3, nn, u0, u1, v0, v1) => {
    // sarımı istenen normale göre kendiliğinden düzelt
    const ax_ = p1[0] - p0[0], ay_ = p1[1] - p0[1], az_ = p1[2] - p0[2], bx_ = p2[0] - p0[0], by_ = p2[1] - p0[1], bz_ = p2[2] - p0[2];
    const cx_ = ay_ * bz_ - az_ * by_, cy_ = az_ * bx_ - ax_ * bz_, cz_ = ax_ * by_ - ay_ * bx_;
    if (cx_ * nn[0] + cy_ * nn[1] + cz_ * nn[2] < 0) {
      pos.push(...p0, ...p2, ...p1, ...p0, ...p3, ...p2);
      uv.push(u0, v0, u1, v1, u1, v0, u0, v0, u0, v1, u1, v1);
    } else {
      pos.push(...p0, ...p1, ...p2, ...p0, ...p2, ...p3);
      uv.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
    }
    for (let i = 0; i < 6; i++) nrm.push(...nn);
  };
  for (let i = 0; i < n - 1; i++) {
    const s0 = -ext + (L + 2 * ext) * i / (n - 1), s1 = -ext + (L + 2 * ext) * (i + 1) / (n - 1);
    const P = (s, off) => [a[0] + tx * s + ax * off, a[1] + tz * s + az * off];
    const H = (s) => { const c = Math.max(0, Math.min(L, s)); return hole.h(a[0] + tx * c, a[1] + tz * c); };
    const h0 = H(s0), h1 = H(s1);
    const i0 = P(s0, 0), i1 = P(s1, 0), o0 = P(s0, w), o1 = P(s1, w);
    // iç yüz (oyun alanına bakar): normal = -away
    const nIn = [-ax, 0, -az], nOut = [ax, 0, az];
    if (innerFace) {
      const p = [[i0[0], h0 - 0.02, i0[1]], [i1[0], h1 - 0.02, i1[1]], [i1[0], h1 + topH, i1[1]], [i0[0], h0 + topH, i0[1]]];
      quad(p[0], p[1], p[2], p[3], nIn, s0 / 0.6, s1 / 0.6, 0, 0.15);
    }
    if (topFace) {
      const p = [[i0[0], h0 + topH, i0[1]], [i1[0], h1 + topH, i1[1]], [o1[0], h1 + topH, o1[1]], [o0[0], h0 + topH, o0[1]]];
      quad(p[0], p[1], p[2], p[3], [0, 1, 0], s0 / 0.6, s1 / 0.6, 0.15, 0.25);
    }
    if (outerFace) {
      const ob = bottom;
      const p = [[o0[0], ob, o0[1]], [o1[0], ob, o1[1]], [o1[0], h1 + topH, o1[1]], [o0[0], h0 + topH, o0[1]]];
      quad(p[0], p[1], p[2], p[3], nOut, s0 / 0.6, s1 / 0.6, 0.25, 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}
function mergeSimple(geos) {
  const list = geos.filter(Boolean).map(g => g.index ? g.toNonIndexed() : g);
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv']) {
    const size = list[0].attributes[name].itemSize; let tot = 0; for (const g of list) tot += g.attributes[name].array.length;
    const arr = new Float32Array(tot); let o = 0; for (const g of list) { arr.set(g.attributes[name].array, o); o += g.attributes[name].array.length; }
    out.setAttribute(name, new THREE.BufferAttribute(arr, size));
  }
  return out;
}
function awayNormal(poly, a, b, wantInside) {
  const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
  let nx = -dz / L, nz = dx / L;
  const mx = (a[0] + b[0]) / 2 + nx * 0.01, mz = (a[1] + b[1]) / 2 + nz * 0.01;
  const inside = pointInPoly(mx, mz, poly);
  if (inside !== wantInside) { nx = -nx; nz = -nz; }
  return [nx, nz];
}

function shellGeometry() {
  const pos = [], idx = [], R = 0.034, NA = 18, NR = 6;
  for (let i = 0; i <= NA; i++) for (let j = 0; j <= NR; j++) {
    const a = -1.25 + 2.5 * i / NA, r = R * j / NR;
    const ridge = 0.0025 * Math.abs(Math.sin(a * 6.5)) * (j / NR);
    const y = 0.008 * (1 - (j / NR) ** 2) + ridge;
    pos.push(Math.sin(a) * r, y, -Math.cos(a) * r + R * 0.45);
  }
  for (let i = 0; i < NA; i++) for (let j = 0; j < NR; j++) { const k = i * (NR + 1) + j; idx.push(k, k + 1, k + NR + 1, k + 1, k + NR + 2, k + NR + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

export function buildHole(hole) {
  const mats = sharedMaterials();
  const col = buildCollision(hole);
  const grp = new THREE.Group();
  grp.position.set(hole.place.x, PLATEAU_Y + PAD_TOP, hole.place.z);
  grp.rotation.y = hole.place.yaw;
  grp.userData.hole = hole;

  // çim
  const surf = new THREE.Mesh(surfaceGeometry(hole, col), mats.turf);
  surf.receiveShadow = true; grp.add(surf);

  // kenarlar
  const woodG = [], stoneG = [], islandTop = [];
  const n = hole.outer.length;
  for (let i = 0; i < n; i++) {
    const a = hole.outer[i], b = hole.outer[(i + 1) % n];
    const away = awayNormal(hole.outer, a, b, false);
    if (hole.open.includes(i)) {
      stoneG.push(edgeStrip(hole, a, b, away, { w: 0.0, topH: -0.004, bottom: BOTTOM, ext: 0, innerFace: false, topFace: false, outerFace: true }));
    } else {
      woodG.push(edgeStrip(hole, a, b, away, { w: BEAM_W, topH: BEAM_H, bottom: BOTTOM, ext: BEAM_W, innerFace: true, topFace: true, outerFace: true }));
    }
  }
  for (const isl of hole.islands) {
    for (let i = 0; i < isl.length; i++) {
      const a = isl[i], b = isl[(i + 1) % isl.length];
      woodG.push(edgeStrip(hole, a, b, awayNormal(isl, a, b, true), { w: BEAM_W, topH: BEAM_H, bottom: 0, ext: 0, innerFace: true, topFace: false, outerFace: false }));
    }
    // ada üstü (taş)
    const sh = new THREE.Shape(isl.map(p => new THREE.Vector2(p[0], -p[1])));
    const tg = new THREE.ShapeGeometry(sh); tg.rotateX(-Math.PI / 2);
    const p = tg.attributes.position; let maxH = -1;
    for (let k = 0; k < p.count; k++) maxH = Math.max(maxH, hole.h(p.getX(k), p.getZ(k)));
    tg.translate(0, maxH + BEAM_H, 0); islandTop.push(tg);
  }
  const woodMesh = new THREE.Mesh(mergeSimple(woodG), mats.wood); woodMesh.castShadow = woodMesh.receiveShadow = true; grp.add(woodMesh);
  if (stoneG.length) { const sm = new THREE.Mesh(mergeSimple(stoneG), mats.stoneN); sm.receiveShadow = true; grp.add(sm); }
  for (const tg of islandTop) { const m = new THREE.Mesh(tg, mats.stone); m.receiveShadow = true; grp.add(m); }

  // direkler / saksı
  for (const [x, z, r] of hole.posts) {
    const y = hole.h(x, z);
    if (r > 0.3) {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(r, r + 0.03, 0.34, 32, 1, true), mats.stone); pot.position.set(x, y + 0.13, z);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(r - 0.02, 0.045, 8, 32), mats.stone); rim.rotation.x = Math.PI / 2; rim.position.set(x, y + 0.3, z);
      const soil = new THREE.Mesh(new THREE.CircleGeometry(r - 0.02, 32), mats.soil); soil.rotation.x = -Math.PI / 2; soil.position.set(x, y + 0.27, z);
      const og = oliveGeos();
      const tree = new THREE.Group(); tree.add(new THREE.Mesh(og.trunk, mats.bark), new THREE.Mesh(og.leaves, mats.leaf));
      tree.scale.setScalar(0.62); tree.position.set(x, y + 0.24, z); tree.rotation.y = 0.8;
      for (const m of [pot, rim, ...tree.children]) { m.castShadow = true; m.receiveShadow = true; }
      grp.add(pot, rim, soil, tree);
    } else {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.17, 20), mats.stone); b.position.set(x, y + 0.075, z);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), mats.white); cap.position.set(x, y + 0.16, z);
      b.castShadow = cap.castShadow = true; grp.add(b, cap);
    }
  }

  // delik
  const cy = hole.h(hole.cup[0], hole.cup[1]);
  const cupGeo = new THREE.CylinderGeometry(CUP_R, CUP_R, 0.1, 28, 4, true);
  const cc = []; const cp = cupGeo.attributes.position;
  for (let k = 0; k < cp.count; k++) { const yy = cp.getY(k); const w = yy > 0.03 ? 0.95 : 0.25; cc.push(w, w, w); }
  cupGeo.setAttribute('color', new THREE.Float32BufferAttribute(cc, 3));
  const cup = new THREE.Mesh(cupGeo, mats.cup); cup.position.set(hole.cup[0], cy - 0.05 + 0.004, hole.cup[1]); grp.add(cup);
  const bottomD = new THREE.Mesh(new THREE.CircleGeometry(CUP_R, 28), mats.cupBottom); bottomD.rotation.x = -Math.PI / 2; bottomD.position.set(hole.cup[0], cy - 0.095, hole.cup[1]); grp.add(bottomD);
  // bayrak
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.0065, 0.0065, 1.35, 8), mats.pole); pole.position.set(hole.cup[0], cy - 0.1 + 0.675, hole.cup[1]); pole.castShadow = true; grp.add(pole);
  const clothGeo = new THREE.PlaneGeometry(0.4, 0.25, 12, 5); clothGeo.translate(0.2, 0, 0);
  const cloth = new THREE.Mesh(clothGeo, new THREE.MeshStandardMaterial({ map: flagTexture(hole.id, hole.flag), side: THREE.DoubleSide, roughness: 0.8 }));
  cloth.position.set(hole.cup[0], cy - 0.1 + 1.2, hole.cup[1]); cloth.castShadow = true; grp.add(cloth);
  cloth.userData.base = Float32Array.from(clothGeo.attributes.position.array);

  // tee matı
  const tee = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.012, 0.3), mats.mat);
  tee.position.set(hole.tee[0], hole.h(hole.tee[0], hole.tee[1]) + 0.004, hole.tee[1]); tee.receiveShadow = true; grp.add(tee);
  const dot = new THREE.Mesh(new THREE.CircleGeometry(0.012, 16), mats.white); dot.rotation.x = -Math.PI / 2; dot.position.set(hole.tee[0], tee.position.y + 0.0065, hole.tee[1]); grp.add(dot);

  // tabela
  const minX = Math.min(...hole.outer.map(p => p[0]));
  const sign = new THREE.Group();
  const board = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.31), new THREE.MeshStandardMaterial({ map: signTexture(hole), roughness: 0.7 }));
  board.position.y = 0.95; board.rotation.y = Math.PI;
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.37, 0.03), mats.darkWood); back.position.set(0, 0.95, 0.018);
  const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.95, 0.05), mats.darkWood); leg.position.y = 0.47;
  sign.add(board, back, leg); sign.position.set(minX - 0.5, BOTTOM + 0.06, 0.15);
  sign.traverse(m => { if (m.isMesh) m.castShadow = true; }); grp.add(sign);

  // gölet / dere
  for (const w of (hole.water || [])) {
    const [x0, z0, x1, z1] = w;
    const wm = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2), mats.water);
    wm.position.set((x0 + x1) / 2, -0.14, (z0 + z1) / 2); grp.add(wm);
    // taş kenar
    const curb = (cx, cz, sx, sz) => { const c = new THREE.Mesh(new THREE.BoxGeometry(sx, 0.16, sz), mats.stoneN); c.position.set(cx, -0.17, cz); c.receiveShadow = true; grp.add(c); };
    curb(x0 - 0.06, (z0 + z1) / 2, 0.12, z1 - z0 + 0.24); curb(x1 + 0.06, (z0 + z1) / 2, 0.12, z1 - z0 + 0.24);
    curb((x0 + x1) / 2, z0 - 0.06, x1 - x0, 0.12); curb((x0 + x1) / 2, z1 + 0.06, x1 - x0, 0.12);
    // nilüferler
    for (let k = 0; k < 5; k++) {
      const lp = new THREE.Mesh(new THREE.CircleGeometry(0.07 + (k % 3) * 0.02, 12, 0.3, Math.PI * 1.8), new THREE.MeshStandardMaterial({ color: 0x3f7a35, roughness: 0.7 }));
      lp.rotation.x = -Math.PI / 2; lp.position.set(x0 + 0.2 + ((k * 0.37) % 1) * (x1 - x0 - 0.4), -0.135, z0 + 0.15 + ((k * 0.61) % 1) * (z1 - z0 - 0.3));
      if (!pointInPoly(lp.position.x, lp.position.z, hole.outer)) grp.add(lp);
    }
  }

  // hareketli engeller
  const movers = [];
  for (const m of (hole.movers || [])) {
    if (m.type === 'block') {
      const b = new THREE.Mesh(new THREE.BoxGeometry(m.hw * 2, 0.16, m.hd * 2), mats.stone);
      b.castShadow = b.receiveShadow = true; grp.add(b);
      movers.push({ def: m, mesh: b });
      // ray
      const rail = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.004, 0.06), mats.darkWood); rail.position.set(m.c[0], hole.h(m.c[0], m.c[1]) + 0.002, m.c[1]); grp.add(rail);
    } else if (m.type === 'gate') {
      const mill = buildWindmill(mats);
      const zc = m.a[1];
      mill.group.position.set(0, hole.h(0, zc + 0.3), zc + 0.02);
      grp.add(mill.group);
      movers.push({ def: m, sails: mill.sails, qc: (m.open + 1) / 2 });
    }
  }

  // deniz kabuğu
  let shell = null;
  if (hole.shell) {
    shell = new THREE.Mesh(shellGeometry(), mats.shell);
    shell.position.set(hole.shell[0], hole.h(hole.shell[0], hole.shell[1]) + 0.002, hole.shell[1]);
    shell.rotation.y = hole.id * 1.7; shell.castShadow = true; grp.add(shell);
  }

  grp.userData = { hole, col, cloth, movers, shell, cupY: cy };
  return grp;
}

function buildWindmill(mats) {
  const g = new THREE.Group();
  // taban: tünelli badanalı taş gövde (z yönünde 0.7 derin)
  const D = 0.66;
  const pl = new THREE.Mesh(new THREE.BoxGeometry(0.62, 1.5, D), mats.stone); pl.position.set(-0.5, 0.75, D / 2);
  const pr = pl.clone(); pr.position.x = 0.5;
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.26, D), mats.stone); lintel.position.set(0, 0.24 + 0.63, D / 2);
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.66, 1.1, 24), mats.stone); tower.position.set(0, 2.05, D / 2);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(0.66, 0.6, 24), mats.roof); roof.position.set(0, 2.9, D / 2);
  const door = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.5), new THREE.MeshStandardMaterial({ color: 0x2b6cb3, roughness: 0.7 })); door.position.set(0.5, 0.55, D + 0.002);
  for (const m of [pl, pr, lintel, tower, roof]) { m.castShadow = m.receiveShadow = true; g.add(m); }
  g.add(door);
  // kanatlar: üçgen yelken bezli 4 kol
  const sails = new THREE.Group(); sails.position.set(0, 1.18, -0.06);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.16, 12).rotateX(Math.PI / 2), mats.darkWood); sails.add(hub);
  for (let k = 0; k < 4; k++) {
    const arm = new THREE.Group(); arm.rotation.z = k * Math.PI / 2;
    const spar = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.03, 0.03), mats.darkWood); spar.position.x = 0.55;
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.Float32BufferAttribute([0.12, 0, 0, 1.06, 0, 0, 0.95, 0.24, -0.01], 3)); tri.computeVertexNormals();
    const cloth = new THREE.Mesh(tri, mats.sailCloth);
    spar.castShadow = cloth.castShadow = true;
    arm.add(spar, cloth); sails.add(arm);
  }
  g.add(sails);
  return { group: g, sails };
}

// Kare başına görsel güncelleme
export function animateHole(grp, t) {
  const u = grp.userData;
  // bayrak dalgası
  const p = u.cloth.geometry.attributes.position, b = u.cloth.userData.base;
  for (let i = 0; i < p.count; i++) {
    const x = b[i * 3], y = b[i * 3 + 1];
    p.setZ(i, Math.sin(x * 14 - t * 5.5 + y * 3) * 0.025 * (x / 0.4) + Math.sin(t * 2.3 + x * 5) * 0.012 * x / 0.4);
    p.setY(i, y - x * x * 0.08);
  }
  p.needsUpdate = true; u.cloth.geometry.computeVertexNormals();
  for (const m of u.movers) {
    const s = moverState(m.def, t);
    if (m.mesh) m.mesh.position.set(s.cx, grp.userData.hole.h(s.cx, s.cz) + 0.08, s.cz);
    if (m.sails) m.sails.rotation.z = -s.angle + m.qc * Math.PI / 2;
  }
  if (u.shell && u.shell.visible) u.shell.material.emissive?.setScalar(0.08 + 0.08 * Math.max(0, Math.sin(t * 2.2)) ** 8);
}
