// Çelik Eldiven — eski tersane binasında boks salonu: ring, tribünler, seyirci, ışıklar
import * as THREE from './three.module.js';
import { mergeGeos, M } from './boksor.js';
import * as D from './dokular.js';

export const RING = { half: 2.72, post: 2.86, apron: 3.15, ropes: [0.42, 0.76, 1.1, 1.42], floorY: -1.0 };

function scaleUV(g, su, sv) {
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  return g;
}
function mesh(geo, mat, opt = {}) {
  const m = new THREE.Mesh(geo, mat);
  if (opt.cast) m.castShadow = true;
  if (opt.recv) m.receiveShadow = true;
  m.matrixAutoUpdate = false;
  if (opt.m) { m.matrix.copy(opt.m); }
  m.updateMatrix && opt.m == null && m.updateMatrix();
  return m;
}

export function buildEnvMap(renderer) {
  const s = new THREE.Scene();
  const room = new THREE.Mesh(new THREE.BoxGeometry(24, 10, 24), new THREE.MeshBasicMaterial({ color: 0x1a1714, side: THREE.BackSide }));
  room.position.y = 4; s.add(room);
  const lamp = (x, y, z, w, h, c, rx = -Math.PI / 2) => {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide }));
    p.position.set(x, y, z); p.rotation.x = rx; s.add(p);
  };
  // ring üstündeki ışık çerçevesi
  for (const [x, z] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6], [0, -2.2], [0, 2.2], [-2.2, 0], [2.2, 0]]) lamp(x, 5.2, z, 0.9, 0.9, 0xfff1d8);
  // yüksek pencereler (soğuk)
  for (let i = -2; i <= 2; i++) { lamp(i * 4, 6, -11.8, 2.2, 1.4, 0x2a3c5c, 0); lamp(i * 4, 6, 11.8, 2.2, 1.4, 0x2a3c5c, 0); }
  // sıcak duvar lambaları
  for (let i = -2; i <= 2; i++) { lamp(-11.8, 3, i * 4, 1, 0.5, 0x6b4a28, 0); s.children[s.children.length - 1].rotation.y = Math.PI / 2; lamp(11.8, 3, i * 4, 1, 0.5, 0x6b4a28, 0); s.children[s.children.length - 1].rotation.y = Math.PI / 2; }
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(s, 0.035);
  pm.dispose();
  return rt.texture;
}

export function buildArena(scene, opt) {
  const perf = opt.perf;
  const T = {
    brick: D.brick([1, 1]), concrete: D.concrete([10, 10]), canvas: D.canvasMat(), apron: D.apron(),
    leather: opt.tex.leather, wood: D.wood([1, 1])
  };
  const out = { update: null };
  const group = new THREE.Group(); scene.add(group);

  // ---------- ışıklar ----------
  scene.add(new THREE.HemisphereLight(0x7d8aa8, 0x2a1d12, 0.55));
  const key = new THREE.DirectionalLight(0xfff0dc, 2.6);
  key.position.set(1.2, 7, 1.8); key.target.position.set(0, 0, 0);
  scene.add(key, key.target);
  if (!perf) {
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    const sc = key.shadow.camera; sc.left = -3.4; sc.right = 3.4; sc.top = 3.4; sc.bottom = -3.4; sc.near = 2; sc.far = 11;
    key.shadow.bias = -0.0006; key.shadow.normalBias = 0.025; key.shadow.radius = 2;
  }
  out.key = key;
  const rim1 = new THREE.SpotLight(0x8fb4ff, 70, 16, 0.55, 0.7, 2); rim1.position.set(-4.5, 5.5, -4.5); rim1.target.position.set(0, 1, 0);
  const rim2 = new THREE.SpotLight(0xffb27a, 55, 16, 0.55, 0.7, 2); rim2.position.set(4.5, 5.5, 4.5); rim2.target.position.set(0, 1, 0);
  scene.add(rim1, rim1.target, rim2, rim2.target);

  // ---------- zemin, duvarlar, tavan ----------
  const concreteMat = new THREE.MeshStandardMaterial({ map: T.concrete.map, roughnessMap: T.concrete.roughnessMap, normalMap: T.concrete.normalMap, roughness: 1, metalness: 0 });
  const floor = new THREE.Mesh(scaleUV(new THREE.PlaneGeometry(24, 24), 1, 1), concreteMat);
  floor.rotation.x = -Math.PI / 2; floor.position.y = RING.floorY; floor.receiveShadow = !perf; group.add(floor);

  const brickMat = new THREE.MeshStandardMaterial({ map: T.brick.map, normalMap: T.brick.normalMap, roughness: 0.92, normalScale: new THREE.Vector2(1.2, 1.2) });
  const wallH = 9.5, walls = [];
  for (let k = 0; k < 4; k++) {
    const g = scaleUV(new THREE.PlaneGeometry(24, wallH), 24 / 2.2, wallH / 2.2);
    walls.push({ g, m: M(Math.sin(k * Math.PI / 2) * -12, RING.floorY + wallH / 2, Math.cos(k * Math.PI / 2) * -12, 0, k * Math.PI / 2, 0) });
  }
  group.add(new THREE.Mesh(mergeGeos(walls), brickMat));

  // tavan ve çelik makaslar
  const steel = new THREE.MeshStandardMaterial({ color: 0x2c2f33, roughness: 0.55, metalness: 0.75 });
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), new THREE.MeshStandardMaterial({ color: 0x111214, roughness: 1 }));
  ceil.rotation.x = Math.PI / 2; ceil.position.y = RING.floorY + wallH; group.add(ceil);
  const beams = [];
  for (let i = -2; i <= 2; i++) {
    beams.push({ g: new THREE.BoxGeometry(24, 0.35, 0.18), m: M(0, 7.6, i * 4.6) });
    beams.push({ g: new THREE.BoxGeometry(0.12, 0.12, 24), m: M(i * 4.6, 7.35, 0) });
    for (let j = -5; j <= 5; j++) beams.push({ g: new THREE.BoxGeometry(0.06, 0.9, 0.06), m: M(j * 2.2, 7.15, i * 4.6, 0, 0, j % 2 ? 0.6 : -0.6) });
  }
  // duvar dikmeleri
  for (let i = -2; i <= 2; i++) {
    beams.push({ g: new THREE.BoxGeometry(0.3, wallH, 0.3), m: M(i * 5, RING.floorY + wallH / 2, -11.8) });
    beams.push({ g: new THREE.BoxGeometry(0.3, wallH, 0.3), m: M(i * 5, RING.floorY + wallH / 2, 11.8) });
    beams.push({ g: new THREE.BoxGeometry(0.3, wallH, 0.3), m: M(-11.8, RING.floorY + wallH / 2, i * 5) });
    beams.push({ g: new THREE.BoxGeometry(0.3, wallH, 0.3), m: M(11.8, RING.floorY + wallH / 2, i * 5) });
  }
  // ring üstü ışık iskelesi
  const tr = 2.4, trY = 5.0;
  for (const s of [-1, 1]) {
    beams.push({ g: new THREE.BoxGeometry(tr * 2 + 0.3, 0.25, 0.25), m: M(0, trY, s * tr) });
    beams.push({ g: new THREE.BoxGeometry(0.25, 0.25, tr * 2 + 0.3), m: M(s * tr, trY, 0) });
  }
  for (const [x, z] of [[-tr, -tr], [tr, -tr], [-tr, tr], [tr, tr]]) beams.push({ g: new THREE.CylinderGeometry(0.015, 0.015, 7.6 - trY), m: M(x, (7.6 + trY) / 2, z) });
  group.add(new THREE.Mesh(mergeGeos(beams), steel));

  // projektörler: gövde + parlayan yüz
  const cans = [], faces = [], lampPos = [];
  for (const s of [-1, 1]) for (const t of [-1.2, 0, 1.2]) { lampPos.push([t, s * tr]); lampPos.push([s * tr, t]); }
  const _q = new THREE.Quaternion(), _e = new THREE.Euler();
  for (const [x, z] of lampPos) {
    const dir = new THREE.Vector3(-x, -trY + 1, -z).normalize();
    _q.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);
    const e = _e.setFromQuaternion(_q);
    cans.push({ g: new THREE.CylinderGeometry(0.16, 0.2, 0.34, 14), m: M(x, trY - 0.22, z, e.x, e.y, e.z) });
    const fp = new THREE.Vector3(0, -0.175, 0).applyQuaternion(_q);
    faces.push({ g: new THREE.CircleGeometry(0.17, 18), m: M(x + fp.x, trY - 0.22 + fp.y, z + fp.z, e.x, e.y, e.z).multiply(M(0, 0, 0, Math.PI / 2, 0, 0)) });
  }
  group.add(new THREE.Mesh(mergeGeos(cans), new THREE.MeshStandardMaterial({ color: 0x18191b, roughness: 0.4, metalness: 0.8 })));
  group.add(new THREE.Mesh(mergeGeos(faces), new THREE.MeshBasicMaterial({ color: 0xfff3dc, side: THREE.DoubleSide })));

  // ışık hüzmeleri (sisli salon hissi)
  if (!perf) {
    const bt = D.beam();
    const beamMat = new THREE.MeshBasicMaterial({ map: bt, transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const bg = [];
    for (const [x, z] of lampPos) {
      const top = new THREE.Vector3(x, trY - 0.3, z), bot = new THREE.Vector3(x * 0.15, 0, z * 0.15);
      const mid = top.clone().add(bot).multiplyScalar(0.5), len = top.distanceTo(bot);
      const dir = bot.clone().sub(top).normalize();
      _q.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);
      for (let k = 0; k < 2; k++) {
        const pg = new THREE.PlaneGeometry(1.3, len);
        const m4 = new THREE.Matrix4().compose(mid, _q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), k * Math.PI / 2)), new THREE.Vector3(1, 1, 1));
        bg.push({ g: pg, m: m4 });
      }
    }
    const beamMesh = new THREE.Mesh(mergeGeos(bg), beamMat); beamMesh.renderOrder = 5; group.add(beamMesh);
  }

  // ---------- ring ----------
  const canvasMat = new THREE.MeshStandardMaterial({ map: T.canvas.map, roughness: 0.88, metalness: 0 });
  const cv = new THREE.Mesh(new THREE.PlaneGeometry(RING.apron * 2, RING.apron * 2), canvasMat);
  cv.rotation.x = -Math.PI / 2; cv.position.y = 0; cv.receiveShadow = !perf; group.add(cv);
  const apronMat = new THREE.MeshStandardMaterial({ map: T.apron.map, roughness: 0.75 });
  T.apron.map.repeat.set(2, 1);
  const sk = [];
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2;
    sk.push({ g: new THREE.PlaneGeometry(RING.apron * 2, 1.0), m: M(Math.sin(a) * RING.apron, -0.5, Math.cos(a) * RING.apron, 0, a, 0) });
  }
  group.add(new THREE.Mesh(mergeGeos(sk), apronMat));
  // basamaklar
  const stepMat = new THREE.MeshStandardMaterial({ color: 0x3a3d42, roughness: 0.6, metalness: 0.5 });
  const steps = [];
  for (let i = 0; i < 3; i++) steps.push({ g: new THREE.BoxGeometry(1.0, 0.08, 0.36), m: M(2.4, -0.28 - i * 0.3, RING.apron + 0.2 + i * 0.36, 0, 0, 0) });
  for (const s of [-1, 1]) steps.push({ g: new THREE.BoxGeometry(0.04, 1.0, 1.1), m: M(2.4 + s * 0.5, -0.5, RING.apron + 0.55) });
  group.add(new THREE.Mesh(mergeGeos(steps), stepMat));

  // köşe direkleri ve minderler
  const postMat = new THREE.MeshStandardMaterial({ color: 0xb9bcc2, roughness: 0.28, metalness: 0.95 });
  const posts = [], pads = [[], []];
  const corners = [[-1, -1, 0], [1, 1, 1], [1, -1, 2], [-1, 1, 2]];
  for (const [sx, sz, col] of corners) {
    const x = sx * RING.post, z = sz * RING.post;
    posts.push({ g: new THREE.CylinderGeometry(0.05, 0.06, 1.6, 12), m: M(x, 0.8, z) });
    const padC = col === 0 ? [0.77, 0.35, 0.12] : col === 1 ? [0.12, 0.44, 0.55] : [0.9, 0.88, 0.84];
    pads[0].push({ g: new THREE.BoxGeometry(0.2, 1.22, 0.2), m: M(x - sx * 0.06, 0.92, z - sz * 0.06, 0, Math.PI / 4, 0), c: padC });
  }
  group.add(new THREE.Mesh(mergeGeos(posts), postMat));
  const padMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.4, normalMap: T.leather.normalMap, normalScale: new THREE.Vector2(0.6, 0.6) });
  const padMesh = new THREE.Mesh(mergeGeos(pads[0]), padMat); padMesh.castShadow = !perf; group.add(padMesh);

  // halatlar
  const ropes = [];
  const ropeLen = RING.post * 2;
  RING.ropes.forEach((y, ri) => {
    const c = ri === 3 ? [0.75, 0.28, 0.1] : [0.86, 0.85, 0.82];
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2;
      ropes.push({ g: new THREE.CylinderGeometry(0.021, 0.021, ropeLen, 10, 1, true), m: M(Math.sin(a) * RING.post, y, Math.cos(a) * RING.post, 0, a, Math.PI / 2), c });
    }
  });
  // halat bağları
  for (let k = 0; k < 4; k++) for (const t of [-0.9, 0.9]) {
    const a = k * Math.PI / 2, px = Math.sin(a) * RING.post + Math.cos(a) * t, pz = Math.cos(a) * RING.post - Math.sin(a) * t;
    ropes.push({ g: new THREE.BoxGeometry(0.035, 1.0, 0.035), m: M(px, 0.92, pz), c: [0.86, 0.85, 0.82] });
  }
  const ropeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.45, metalness: 0.0 });
  const ropeMesh = new THREE.Mesh(mergeGeos(ropes), ropeMat); ropeMesh.castShadow = !perf; group.add(ropeMesh);

  // ---------- tribünler ve seyirci ----------
  const woodMat = new THREE.MeshStandardMaterial({ map: T.wood.map, roughness: 0.8 });
  const stands = [], seats = [];
  const tiers = 5;
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2, cs = Math.cos(a), sn = Math.sin(a);
    for (let t = 0; t < tiers; t++) {
      const d = 5.4 + t * 0.95, h = RING.floorY + 0.25 + t * 0.45, len = 2 * d - 1.2;
      const g = scaleUV(new THREE.BoxGeometry(len, 0.45 + t * 0.45, 0.95), len / 2, 1);
      stands.push({ g, m: M(sn * d, RING.floorY + (0.45 + t * 0.45) / 2, cs * d, 0, a, 0) });
      const n = Math.floor(len / 0.62);
      for (let s = 0; s < n; s++) {
        if (Math.random() < 0.18) continue;
        const u = -len / 2 + 0.31 + s * 0.62 + (Math.random() - 0.5) * 0.12;
        if (k === 0 && t < 2 && Math.abs(u - 2.4) < 0.8) continue; // basamak önü boş
        seats.push({ x: sn * (d - 0.1) + cs * u, y: h + 0.43 + t * 0.0, z: cs * (d - 0.1) - sn * u, yaw: a + Math.PI, ph: Math.random() * 6.28 });
      }
    }
  }
  group.add(new THREE.Mesh(mergeGeos(stands), woodMat));

  const fanGeo = mergeGeos([
    { g: new THREE.CapsuleGeometry(0.17, 0.32, 2, 7), m: M(0, 0.28, 0, 0, 0, 0, 1.15, 1, 0.75) },
    { g: new THREE.SphereGeometry(0.105, 8, 6), m: M(0, 0.72, 0.01), c: [0.62, 0.48, 0.38] },
    { g: new THREE.CapsuleGeometry(0.075, 0.3, 1, 5), m: M(0.0, 0.05, 0.18, 1.35, 0, 0, 1.6, 1, 1) }
  ]);
  const fanMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.9 });
  const crowd = new THREE.InstancedMesh(fanGeo, fanMat, seats.length);
  const pal = [0x2b2b30, 0x3a2f2a, 0x1e2a3a, 0x4a1f1f, 0x2f3a2a, 0x55524a, 0x1a1a1a, 0x6b5a3a, 0x203040, 0x5a2a3a];
  const col = new THREE.Color(), mtx = new THREE.Matrix4(), qq = new THREE.Quaternion(), pp = new THREE.Vector3(), ss = new THREE.Vector3(1, 1, 1);
  seats.forEach((s, i) => {
    col.setHex(pal[i % pal.length]).multiplyScalar(0.7 + Math.random() * 0.6);
    crowd.setColorAt(i, col);
    s.sc = 0.9 + Math.random() * 0.2;
  });
  crowd.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  crowd.frustumCulled = false;
  group.add(crowd);
  // telefon flaşları
  const flashN = 24, fg = new THREE.BufferGeometry(), fpos = new Float32Array(flashN * 3), fcol = new Float32Array(flashN * 3);
  fg.setAttribute('position', new THREE.BufferAttribute(fpos, 3)); fg.setAttribute('color', new THREE.BufferAttribute(fcol, 3));
  const flashes = new THREE.Points(fg, new THREE.PointsMaterial({ size: 0.09, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true }));
  flashes.frustumCulled = false; group.add(flashes);
  const flashT = new Float32Array(flashN).fill(0);

  // ---------- salon ayrıntıları ----------
  // kum torbaları
  const bagMat = new THREE.MeshStandardMaterial({ color: 0x5a1a14, roughness: 0.42, normalMap: T.leather.normalMap });
  const bags = [];
  for (const [x, z] of [[-10, -9.6], [-8.4, -9.6], [10, 8.6], [10, 6.8]]) {
    bags.push({ g: new THREE.CapsuleGeometry(0.2, 0.85, 6, 14), m: M(x, RING.floorY + 1.45, z) });
    bags.push({ g: new THREE.CylinderGeometry(0.008, 0.008, 5.2), m: M(x, RING.floorY + 4.6, z), c: [0.2, 0.2, 0.2] });
  }
  group.add(new THREE.Mesh(mergeGeos(bags), bagMat));
  // hakem masası ve gong
  const tableMat = new THREE.MeshStandardMaterial({ color: 0x23262b, roughness: 0.6 });
  const tb = [{ g: new THREE.BoxGeometry(2.2, 0.06, 0.7), m: M(0, RING.floorY + 0.76, 4.25) }, { g: new THREE.BoxGeometry(2.2, 0.7, 0.04), m: M(0, RING.floorY + 0.38, 4.58) }];
  group.add(new THREE.Mesh(mergeGeos(tb), tableMat));
  const gong = new THREE.Mesh(new THREE.SphereGeometry(0.11, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xc9a043, metalness: 1, roughness: 0.25 }));
  gong.position.set(0.6, RING.floorY + 0.79, 4.2); group.add(gong);
  // afişler
  const bnr = [
    ['TERSANE BOKS KULÜBÜ', 'KURULUŞ 1974', '#7a1d12', '#f1e6d0'],
    ['DİSİPLİN EMEK SABIR', 'HER GÜN|BİR RAUNT DAHA', '#14233a', '#e8dcc0'],
    ['NEFES AL GARDINI AL', 'ÇENE AŞAĞI|GÖZ RAKİPTE', '#1c1c1c', '#c4581f'],
    ['ŞAMPİYONLAR BURADA TERLER', 'ÇELİK ELDİVEN|SALONU', '#2d3a1f', '#efe6cf']
  ];
  bnr.forEach((b, i) => {
    const t = D.banner(b[0], b[1], b[2], b[3]);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 3.2), new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 }));
    const a = i * Math.PI / 2 + Math.PI / 4;
    const k = Math.floor(((a + Math.PI / 4) % (Math.PI * 2)) / (Math.PI / 2));
    const side = [[0, -11.85, 0], [-11.85, 0, Math.PI / 2], [0, 11.85, Math.PI], [11.85, 0, -Math.PI / 2]][i];
    m.position.set(side[0] + (i % 2 ? 0 : 3.5), 4.3, side[1] + (i % 2 ? 3.5 : 0));
    m.rotation.y = side[2];
    group.add(m);
  });
  // yüksek pencereler ve çıkış tabelaları
  const win = [], exits = [];
  for (let i = -2; i <= 2; i++) {
    win.push({ g: new THREE.PlaneGeometry(2.2, 1.4), m: M(i * 4.6, 6.0, -11.9) });
    win.push({ g: new THREE.PlaneGeometry(2.2, 1.4), m: M(i * 4.6, 6.0, 11.9, 0, Math.PI, 0) });
  }
  group.add(new THREE.Mesh(mergeGeos(win), new THREE.MeshBasicMaterial({ color: 0x2f4468, vertexColors: true, fog: false })));
  const exitTex = (() => { const c = D.mkCanvas(256, 96), x = c.getContext('2d'); x.fillStyle = '#0d5f2b'; x.fillRect(0, 0, 256, 96); x.fillStyle = '#e8fff0'; x.font = 'bold 54px Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('ÇIKIŞ', 128, 50); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  for (const [x, z, r] of [[-11.85, 7, Math.PI / 2], [11.85, -7, -Math.PI / 2]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.3), new THREE.MeshBasicMaterial({ map: exitTex }));
    m.position.set(x, 2.4, z); m.rotation.y = r; group.add(m);
  }
  // duvar lambaları (yalnız parlayan yüzey)
  const wl = [];
  for (let i = -2; i <= 2; i++) for (const [x, z, r] of [[-11.8, i * 4.6 + 2.3, Math.PI / 2], [11.8, i * 4.6 + 2.3, -Math.PI / 2]]) wl.push({ g: new THREE.SphereGeometry(0.12, 10, 8), m: M(x, 3.2, z) });
  group.add(new THREE.Mesh(mergeGeos(wl), new THREE.MeshBasicMaterial({ color: 0xffc27a, vertexColors: true })));

  // ---------- canlandırma ----------
  let excite = 0;
  out.excite = v => { excite = Math.min(1.5, excite + v); };
  out.update = (dt, t) => {
    excite = Math.max(0, excite - dt * 0.35);
    for (let i = 0; i < seats.length; i++) {
      const s = seats[i];
      const lift = Math.max(0, Math.sin(t * 7 + s.ph * 3)) * 0.04 * excite + Math.sin(t * 1.3 + s.ph) * 0.012;
      const stand = excite > 0.8 && (i % 3 === 0) ? 0.22 * (excite - 0.8) : 0;
      pp.set(s.x, s.y + lift + stand, s.z);
      qq.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, s.yaw + Math.sin(t * 0.4 + s.ph) * 0.15);
      ss.setScalar(s.sc);
      mtx.compose(pp, qq, ss);
      crowd.setMatrixAt(i, mtx);
    }
    crowd.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < flashN; i++) {
      flashT[i] -= dt;
      if (flashT[i] <= 0 && Math.random() < dt * (0.2 + excite * 3)) {
        const s = seats[(Math.random() * seats.length) | 0];
        fpos[i * 3] = s.x; fpos[i * 3 + 1] = s.y + 0.75; fpos[i * 3 + 2] = s.z; flashT[i] = 0.12;
      }
      const v = flashT[i] > 0 ? 1 : 0;
      fcol[i * 3] = fcol[i * 3 + 1] = fcol[i * 3 + 2] = v;
    }
    fg.attributes.position.needsUpdate = true; fg.attributes.color.needsUpdate = true;
  };
  out.update(0, 0);
  out.cornerPos = [new THREE.Vector3(-2.1, 0, -2.1), new THREE.Vector3(2.1, 0, 2.1), new THREE.Vector3(2.1, 0, -2.1)];
  return out;
}
