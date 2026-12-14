// Spin Salonu — salon, masa, raket ve robot modelleri (özgün, kodla üretildi)
import * as THREE from './three.module.js';
import { T, R } from './physics.js';

const V3 = THREE.Vector3;
const rnd = (a, b) => a + Math.random() * (b - a);

// ---------- kanvas dokuları ----------
export function canvas(w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}
function tex(c, rep, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); }
  t.anisotropy = 8;
  return t;
}
function speckle(g, w, h, n, alpha, light = true) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = (light ? 'rgba(255,255,255,' : 'rgba(0,0,0,') + (Math.random() * alpha) + ')';
    g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
}

function woodFloorTex() {
  const [c, g] = canvas(1024, 1024);
  const rows = 16, rh = 1024 / rows;
  for (let r = 0; r < rows; r++) {
    let x = -Math.random() * 400;
    while (x < 1024) {
      const len = rnd(260, 520);
      const base = [rnd(176, 204), rnd(128, 150), rnd(82, 100)];
      g.fillStyle = `rgb(${base[0] | 0},${base[1] | 0},${base[2] | 0})`;
      g.fillRect(x, r * rh, len, rh);
      // damar
      for (let k = 0; k < 14; k++) {
        g.strokeStyle = `rgba(${90 + Math.random() * 40},${55 + Math.random() * 25},${30},${rnd(0.05, 0.16)})`;
        g.lineWidth = rnd(0.6, 2.2);
        g.beginPath();
        const y0 = r * rh + rnd(2, rh - 2), ph = rnd(0, 6), amp = rnd(0.5, 3);
        for (let xx = 0; xx <= len; xx += 16) g.lineTo(x + xx, y0 + Math.sin(xx * 0.02 + ph) * amp);
        g.stroke();
      }
      g.fillStyle = 'rgba(40,22,10,0.55)'; g.fillRect(x, r * rh, 2, rh);
      x += len;
    }
    g.fillStyle = 'rgba(40,22,10,0.5)'; g.fillRect(0, r * rh, 1024, 1.5);
  }
  speckle(g, 1024, 1024, 5000, 0.06);
  return tex(c, [6, 6]);
}

function courtFloorTex() {
  const [c, g] = canvas(512, 512);
  g.fillStyle = '#8a2e2a'; g.fillRect(0, 0, 512, 512);
  // spor zemini: ince kabartı
  for (let i = 0; i < 9000; i++) {
    const v = Math.random();
    g.fillStyle = v > 0.5 ? `rgba(255,190,170,${Math.random() * 0.07})` : `rgba(30,0,0,${Math.random() * 0.12})`;
    g.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }
  return tex(c, [5, 8]);
}

function tableTopTex() {
  const W = 2048, H = Math.round(2048 * (2 * T.halfW) / (2 * T.halfL));
  const [c, g] = canvas(H, W); // x boyunca H, z boyunca W
  const grd = g.createLinearGradient(0, 0, H, W);
  grd.addColorStop(0, '#1b4f8e'); grd.addColorStop(1, '#174782');
  g.fillStyle = grd; g.fillRect(0, 0, H, W);
  for (let i = 0; i < 26000; i++) {
    g.fillStyle = Math.random() > 0.5 ? `rgba(120,170,230,${Math.random() * 0.06})` : `rgba(0,10,40,${Math.random() * 0.08})`;
    g.fillRect(Math.random() * H, Math.random() * W, 2, 2);
  }
  const px = W / (2 * T.halfL); // piksel / metre
  const lw = 0.02 * px;
  g.fillStyle = '#f4f6f8';
  g.fillRect(0, 0, H, lw); g.fillRect(0, W - lw, H, lw);
  g.fillRect(0, 0, lw, W); g.fillRect(H - lw, 0, lw, W);
  g.fillRect(H / 2 - 0.0015 * px, 0, Math.max(2, 0.003 * px), W);
  return tex(c);
}

function rubberTex(color) {
  const [c, g] = canvas(256, 256);
  g.fillStyle = color; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 5000; i++) {
    g.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.06)';
    g.fillRect(Math.random() * 256, Math.random() * 256, 1.5, 1.5);
  }
  return tex(c);
}

function bladeWoodTex() {
  const [c, g] = canvas(256, 256);
  g.fillStyle = '#d7b07a'; g.fillRect(0, 0, 256, 256);
  for (let k = 0; k < 40; k++) {
    g.strokeStyle = `rgba(120,70,30,${rnd(0.08, 0.25)})`; g.lineWidth = rnd(0.5, 2);
    g.beginPath(); const x0 = rnd(0, 256), ph = rnd(0, 6);
    for (let y = 0; y <= 256; y += 8) g.lineTo(x0 + Math.sin(y * 0.03 + ph) * 4, y);
    g.stroke();
  }
  return tex(c);
}

function wallTex() {
  const [c, g] = canvas(512, 512);
  g.fillStyle = '#20283a'; g.fillRect(0, 0, 512, 512);
  // akustik panel kareleri
  for (let y = 0; y < 512; y += 128) for (let x = 0; x < 512; x += 128) {
    g.fillStyle = `rgb(${34 + rnd(-3, 3)},${44 + rnd(-3, 3)},${62 + rnd(-3, 3)})`;
    g.fillRect(x + 4, y + 4, 120, 120);
    for (let i = 0; i < 400; i++) { g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(x + 8 + Math.random() * 112, y + 8 + Math.random() * 112, 2, 2); }
  }
  return tex(c, [10, 3]);
}

function barrierTex() {
  const [c, g] = canvas(1024, 128);
  const grd = g.createLinearGradient(0, 0, 0, 128);
  grd.addColorStop(0, '#13336a'); grd.addColorStop(1, '#0b2147');
  g.fillStyle = grd; g.fillRect(0, 0, 1024, 128);
  g.fillStyle = '#ffffff'; g.font = '800 58px system-ui, sans-serif'; g.textBaseline = 'middle';
  g.fillText('SPİN', 60, 66);
  g.fillStyle = '#ff6a3d'; g.fillText('SALONU', 228, 66);
  g.fillStyle = 'rgba(255,255,255,0.55)'; g.font = '600 30px system-ui, sans-serif';
  g.fillText('MASA TENİSİ KULÜBÜ', 560, 66);
  g.fillStyle = '#ff6a3d'; g.fillRect(0, 120, 1024, 8);
  return tex(c);
}

function blobTex() {
  const [c, g] = canvas(128, 128);
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(0,0,0,0.85)'); grd.addColorStop(0.45, 'rgba(0,0,0,0.45)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  return tex(c, null, false);
}

function netTex() {
  const [c, g] = canvas(512, 64);
  g.clearRect(0, 0, 512, 64);
  g.strokeStyle = 'rgba(25,30,40,0.92)'; g.lineWidth = 1.4;
  for (let x = 0; x <= 512; x += 6) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 64); g.stroke(); }
  for (let y = 0; y <= 64; y += 6) { g.beginPath(); g.moveTo(0, y); g.lineTo(512, y); g.stroke(); }
  g.fillStyle = '#f2f2f2'; g.fillRect(0, 0, 512, 7);
  const t = tex(c); return t;
}

// ---------- geometri birleştirme (az çizim çağrısı için) ----------
function mergeGeos(list) {
  const parts = list.map(g => {
    const n = g.index ? g.toNonIndexed() : g;
    if (!n.attributes.uv) n.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n.attributes.position.count * 2), 2));
    if (!n.attributes.normal) n.computeVertexNormals();
    return n;
  });
  let cnt = 0; for (const p of parts) cnt += p.attributes.position.count;
  const pos = new Float32Array(cnt * 3), nor = new Float32Array(cnt * 3), uv = new Float32Array(cnt * 2);
  let o = 0;
  for (const p of parts) {
    pos.set(p.attributes.position.array, o * 3); nor.set(p.attributes.normal.array, o * 3); uv.set(p.attributes.uv.array, o * 2);
    o += p.attributes.position.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.computeBoundingSphere();
  return g;
}
const MX = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) =>
  new THREE.Matrix4().compose(new V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new V3(sx, sy, sz));
const G = (geo, m) => { const g = geo.clone(); g.applyMatrix4(m); return g; };

// ---------- yansıma ortamı (PMREM) ----------
function buildEnv(renderer) {
  const es = new THREE.Scene();
  const room = new THREE.Mesh(new THREE.BoxGeometry(20, 8, 22), new THREE.MeshBasicMaterial({ color: 0x2a3142, side: THREE.BackSide }));
  room.position.y = 3; es.add(room);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 22), new THREE.MeshBasicMaterial({ color: 0x6b4a33 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -0.95; es.add(floor);
  const lamp = new THREE.MeshBasicMaterial({ color: 0xffffff });
  lamp.color.setScalar(9);
  for (let x = -6; x <= 6; x += 3) for (let z = -8; z <= 8; z += 4) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.5), lamp); m.rotation.x = Math.PI / 2; m.position.set(x, 6.1, z); es.add(m);
  }
  const win = new THREE.MeshBasicMaterial({ color: 0xb8d4ff }); win.color.multiplyScalar(3.5);
  for (let z = -8; z <= 8; z += 3.2) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.6), win); m.rotation.y = -Math.PI / 2; m.position.set(9.9, 3.2, z); es.add(m);
  }
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(es, 0.03);
  pm.dispose();
  return rt.texture;
}

// ================= Salon =================
export function buildHall(scene, renderer) {
  const HX = 10, HZ = 12, HY = 7;
  let env = null;
  try { env = buildEnv(renderer); } catch (e) { env = null; }
  if (env) { scene.environment = env; scene.environmentIntensity = 0.9; }
  scene.background = new THREE.Color(0x141a26);

  const hemi = new THREE.HemisphereLight(0xdfe8ff, 0x5a4030, 0.7); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff3e2, 1.6); sun.position.set(2.5, 8, 3); scene.add(sun);
  const fill = new THREE.DirectionalLight(0xbcd2ff, 0.5); fill.position.set(-6, 5, -4); scene.add(fill);

  // zemin
  const wood = new THREE.Mesh(new THREE.PlaneGeometry(HX * 2, HZ * 2), new THREE.MeshStandardMaterial({ map: woodFloorTex(), roughness: 0.42, metalness: 0 }));
  wood.rotation.x = -Math.PI / 2; scene.add(wood);
  const court = new THREE.Mesh(new THREE.PlaneGeometry(6, 11), new THREE.MeshStandardMaterial({ map: courtFloorTex(), roughness: 0.75 }));
  court.rotation.x = -Math.PI / 2; court.position.y = 0.002; scene.add(court);

  // masa altı yumuşak gölge (fırınlanmış)
  const blob = blobTex();
  const under = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 2.4), new THREE.MeshBasicMaterial({ map: blob, transparent: true, opacity: 0.75, depthWrite: false }));
  under.rotation.x = -Math.PI / 2; under.rotation.z = Math.PI / 2; under.position.y = 0.004; scene.add(under);

  // duvarlar + tavan
  const wmat = new THREE.MeshStandardMaterial({ map: wallTex(), roughness: 0.9 });
  const walls = [];
  walls.push(G(new THREE.PlaneGeometry(HX * 2, HY), MX(0, HY / 2, -HZ)));
  walls.push(G(new THREE.PlaneGeometry(HX * 2, HY), MX(0, HY / 2, HZ, 0, Math.PI)));
  walls.push(G(new THREE.PlaneGeometry(HZ * 2, HY), MX(-HX, HY / 2, 0, 0, Math.PI / 2)));
  scene.add(new THREE.Mesh(mergeGeos(walls), wmat));
  // pencere duvarı (+x): alt duvar + pencereler + kolonlar
  const winWall = [];
  winWall.push(G(new THREE.PlaneGeometry(HZ * 2, 1.4), MX(HX, 0.7, 0, 0, -Math.PI / 2)));
  winWall.push(G(new THREE.PlaneGeometry(HZ * 2, 1.2), MX(HX, HY - 0.6, 0, 0, -Math.PI / 2)));
  scene.add(new THREE.Mesh(mergeGeos(winWall), wmat));
  const glass = new THREE.MeshBasicMaterial({ color: 0xa9c8f0 }); glass.color.multiplyScalar(1.25);
  scene.add(new THREE.Mesh(G(new THREE.PlaneGeometry(HZ * 2, HY - 2.6), MX(HX + 0.02, 1.4 + (HY - 2.6) / 2, 0, 0, -Math.PI / 2)), glass));
  const frames = [];
  for (let z = -HZ; z <= HZ; z += 2.4) frames.push(G(new THREE.BoxGeometry(0.14, HY - 2.6, 0.12), MX(HX - 0.06, 1.4 + (HY - 2.6) / 2, z)));
  frames.push(G(new THREE.BoxGeometry(0.16, 0.12, HZ * 2), MX(HX - 0.06, 1.4, 0)));
  frames.push(G(new THREE.BoxGeometry(0.16, 0.12, HZ * 2), MX(HX - 0.06, HY - 1.2, 0)));
  frames.push(G(new THREE.BoxGeometry(0.16, 0.08, HZ * 2), MX(HX - 0.06, 3.6, 0)));
  const metal = new THREE.MeshStandardMaterial({ color: 0x3b4252, roughness: 0.45, metalness: 0.7 });
  scene.add(new THREE.Mesh(mergeGeos(frames), metal));

  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(HX * 2, HZ * 2), new THREE.MeshStandardMaterial({ color: 0x1a1f2b, roughness: 0.95 }));
  ceil.rotation.x = Math.PI / 2; ceil.position.y = HY; scene.add(ceil);
  // çelik kirişler
  const truss = [];
  for (let z = -HZ + 2; z < HZ; z += 4) {
    truss.push(G(new THREE.BoxGeometry(HX * 2, 0.35, 0.18), MX(0, HY - 0.5, z)));
    truss.push(G(new THREE.BoxGeometry(HX * 2, 0.06, 0.3), MX(0, HY - 0.32, z)));
    truss.push(G(new THREE.BoxGeometry(HX * 2, 0.06, 0.3), MX(0, HY - 0.68, z)));
  }
  scene.add(new THREE.Mesh(mergeGeos(truss), metal));
  // LED tavan lambaları
  const lamps = [];
  for (let x = -7.5; x <= 7.5; x += 2.5) for (let z = -10; z <= 10; z += 4) lamps.push(G(new THREE.BoxGeometry(1.4, 0.06, 0.42), MX(x, HY - 0.85, z)));
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  scene.add(new THREE.Mesh(mergeGeos(lamps), lampMat));

  // saha bariyerleri (ana masa)
  const bmat = new THREE.MeshStandardMaterial({ map: barrierTex(), roughness: 0.6 });
  const bar = [];
  const bw = 1.4, bh = 0.72;
  const addBarrier = (x, z, ry) => { bar.push(G(new THREE.BoxGeometry(bw, bh, 0.04), MX(x, bh / 2, z, 0, ry))); };
  for (let i = 0; i < 4; i++) { addBarrier(-2.1 + i * bw, -5.5, 0); addBarrier(-2.1 + i * bw, 5.5, Math.PI); }
  for (let i = 0; i < 7; i++) { addBarrier(-3, -4.2 + i * bw, Math.PI / 2); addBarrier(3, -4.2 + i * bw, -Math.PI / 2); }
  scene.add(new THREE.Mesh(mergeGeos(bar), bmat));

  // arka planda diğer masalar
  const sideTables = buildTable(true);
  for (const x of [-6.6, 6.6]) for (const z of [-4, 4]) {
    const t = sideTables.clone(); t.position.set(x, 0, z); t.rotation.y = Math.PI / 2; scene.add(t);
  }

  // tribün (arka duvar önünde)
  const seatsGeo = [], stepGeo = [];
  for (let r = 0; r < 4; r++) {
    stepGeo.push(G(new THREE.BoxGeometry(14, 0.45, 0.9), MX(0, 0.225 + r * 0.45, -HZ + 0.45 + (3 - r) * 0.9)));
    stepGeo.push(G(new THREE.BoxGeometry(14, 0.45 * (r + 1), 0.9), MX(0, 0.225 * (r + 1), -HZ + 0.45 + (3 - r) * 0.9)));
  }
  scene.add(new THREE.Mesh(mergeGeos(stepGeo), new THREE.MeshStandardMaterial({ color: 0x5a606e, roughness: 0.8 })));
  const seat = mergeGeos([G(new THREE.BoxGeometry(0.42, 0.08, 0.4), MX(0, 0.05, 0)), G(new THREE.BoxGeometry(0.42, 0.42, 0.06), MX(0, 0.25, -0.18, -0.15))]);
  const seatCount = 4 * 26;
  const seats = new THREE.InstancedMesh(seat, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 }), seatCount);
  let si = 0; const sc = new THREE.Color();
  for (let r = 0; r < 4; r++) for (let k = 0; k < 26; k++) {
    seats.setMatrixAt(si, MX(-6.5 + k * 0.52, 0.45 * (r + 1), -HZ + 0.45 + (3 - r) * 0.9 + 0.1));
    sc.set(k % 9 === 4 ? 0xff6a3d : 0x2f6fd6); seats.setColorAt(si, sc); si++;
  }
  scene.add(seats);

  // büyük asılı afiş
  const [bc, bg] = canvas(1024, 256);
  bg.fillStyle = '#0d1a33'; bg.fillRect(0, 0, 1024, 256);
  bg.fillStyle = '#ff6a3d'; bg.fillRect(0, 0, 1024, 10); bg.fillRect(0, 246, 1024, 10);
  bg.fillStyle = '#fff'; bg.font = '900 110px system-ui, sans-serif'; bg.textAlign = 'center'; bg.textBaseline = 'middle';
  bg.fillText('SPİN SALONU', 512, 118);
  bg.fillStyle = 'rgba(255,255,255,0.6)'; bg.font = '600 34px system-ui, sans-serif'; bg.fillText('kuruluş 1987 · masa tenisi kulübü', 512, 205);
  const banner = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.5), new THREE.MeshStandardMaterial({ map: tex(bc), roughness: 0.8 }));
  banner.position.set(0, 4.6, -HZ + 0.05); scene.add(banner);

  // hakem masası
  const ref = new THREE.Group();
  const refMat = new THREE.MeshStandardMaterial({ color: 0x173d78, roughness: 0.6 });
  const refDesk = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.74, 1.1), refMat); refDesk.position.y = 0.37; ref.add(refDesk);
  ref.position.set(2.15, 0, 0); scene.add(ref);

  return { env };
}

// ================= Masa =================
let _tableMats = null;
export function buildTable(simple = false) {
  if (!_tableMats) _tableMats = {
    top: new THREE.MeshStandardMaterial({ map: tableTopTex(), roughness: 0.38, metalness: 0 }),
    edge: new THREE.MeshStandardMaterial({ color: 0x163f72, roughness: 0.5 }),
    leg: new THREE.MeshStandardMaterial({ color: 0x23262d, roughness: 0.35, metalness: 0.8 }),
    wheel: new THREE.MeshStandardMaterial({ color: 0x101114, roughness: 0.7 })
  };
  const m = _tableMats, g = new THREE.Group();
  const top = new THREE.Mesh(new THREE.BoxGeometry(2 * T.halfW, T.thick, 2 * T.halfL), [m.edge, m.edge, m.top, m.edge, m.edge, m.edge]);
  top.position.y = T.top - T.thick / 2; g.add(top);
  // ayaklar ve gövde
  const legs = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    legs.push(G(new THREE.BoxGeometry(0.05, T.top - 0.11, 0.05), MX(sx * 0.62, (T.top - 0.11) / 2 + 0.06, sz * 1.05)));
    legs.push(G(new THREE.CylinderGeometry(0.03, 0.03, 0.04, 12), MX(sx * 0.62, 0.03, sz * 1.05, 0, 0, Math.PI / 2)));
  }
  legs.push(G(new THREE.BoxGeometry(1.3, 0.05, 0.05), MX(0, 0.3, 1.05)));
  legs.push(G(new THREE.BoxGeometry(1.3, 0.05, 0.05), MX(0, 0.3, -1.05)));
  legs.push(G(new THREE.BoxGeometry(0.05, 0.05, 2.1), MX(0, 0.3, 0)));
  legs.push(G(new THREE.BoxGeometry(1.4, 0.06, 2.4), MX(0, T.top - T.thick - 0.04, 0)));
  g.add(new THREE.Mesh(mergeGeos(legs), m.leg));
  // file
  const netGroup = new THREE.Group();
  const netMesh = new THREE.Mesh(new THREE.PlaneGeometry(2 * T.netHalfW, T.netH), new THREE.MeshStandardMaterial({ map: netTex(), transparent: true, alphaTest: 0.25, side: THREE.DoubleSide, roughness: 0.8 }));
  netMesh.position.y = T.top + T.netH / 2; netGroup.add(netMesh);
  const posts = [];
  for (const s of [-1, 1]) {
    posts.push(G(new THREE.CylinderGeometry(0.011, 0.011, T.netH + 0.02, 10), MX(s * (T.netHalfW + 0.01), T.top + (T.netH + 0.02) / 2, 0)));
    posts.push(G(new THREE.BoxGeometry(0.05, 0.03, 0.07), MX(s * (T.halfW + 0.04), T.top - 0.005, 0)));
    posts.push(G(new THREE.BoxGeometry(0.17, 0.02, 0.02), MX(s * (T.halfW + 0.07), T.top + 0.02, 0)));
  }
  netGroup.add(new THREE.Mesh(mergeGeos(posts), m.leg));
  g.add(netGroup);
  return g;
}

// ================= Raket =================
let _padMats = null;
export function buildPaddle() {
  if (!_padMats) _padMats = {
    red: new THREE.MeshStandardMaterial({ map: rubberTex('#b3121b'), roughness: 0.55 }),
    black: new THREE.MeshStandardMaterial({ map: rubberTex('#141414'), roughness: 0.55 }),
    wood: new THREE.MeshStandardMaterial({ map: bladeWoodTex(), roughness: 0.6 }),
    handle: new THREE.MeshStandardMaterial({ color: 0xc89a5e, roughness: 0.55 }),
    accent: new THREE.MeshStandardMaterial({ color: 0x1d2f55, roughness: 0.4, metalness: 0.3 })
  };
  const m = _padMats;
  const ax = 0.0755, ay = 0.0795;
  const shape = new THREE.Shape();
  shape.absellipse(0, 0, ax, ay, 0, Math.PI * 2, false, 0);
  const core = new THREE.ExtrudeGeometry(shape, { depth: 0.0058, bevelEnabled: false, curveSegments: 40 });
  core.translate(0, 0, -0.0029);
  const rubber = new THREE.ShapeGeometry(shape, 40);
  // UV'leri 0..1 aralığına çek
  const uvs = rubber.attributes.uv, ps = rubber.attributes.position;
  for (let i = 0; i < uvs.count; i++) uvs.setXY(i, ps.getX(i) / (2 * ax) + 0.5, ps.getY(i) / (2 * ay) + 0.5);
  const sponge = new THREE.ExtrudeGeometry(shape, { depth: 0.0022, bevelEnabled: false, curveSegments: 40 });
  const g = new THREE.Group();
  g.add(new THREE.Mesh(core, m.wood));
  const rs1 = new THREE.Mesh(sponge, m.red); rs1.position.z = 0.0029; g.add(rs1);
  const rf1 = new THREE.Mesh(rubber, m.red); rf1.position.z = 0.0029 + 0.00221; g.add(rf1);
  const rs2 = new THREE.Mesh(sponge, m.black); rs2.position.z = -0.0029 - 0.0022; g.add(rs2);
  const rf2 = new THREE.Mesh(rubber, m.black); rf2.position.z = -0.0029 - 0.00221; rf2.rotation.y = Math.PI; g.add(rf2);
  // sap: hafif genişleyen (flared) form
  const hs = new THREE.Shape();
  hs.moveTo(-0.0125, -0.068); hs.quadraticCurveTo(-0.011, -0.12, -0.0155, -0.172);
  hs.quadraticCurveTo(0, -0.18, 0.0155, -0.172); hs.quadraticCurveTo(0.011, -0.12, 0.0125, -0.068); hs.lineTo(-0.0125, -0.068);
  const hg = new THREE.ExtrudeGeometry(hs, { depth: 0.024, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 2, curveSegments: 10 });
  hg.translate(0, 0, -0.012);
  g.add(new THREE.Mesh(hg, m.handle));
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.03, 0.0285), m.accent); plate.position.set(0, -0.098, 0); g.add(plate);
  g.userData = { ax, ay, half: 0.0072 };
  return g;
}

// ================= Top =================
export function buildBall() {
  const mat = new THREE.MeshStandardMaterial({ color: 0xfff6ea, roughness: 0.35, emissive: 0x332a20, emissiveIntensity: 0.25 });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(R, 24, 16), mat);
  // topun dönüşü görünsün diye ince bir çizgi (logo)
  const seam = new THREE.Mesh(new THREE.TorusGeometry(R * 0.995, R * 0.07, 6, 32, Math.PI * 0.55), new THREE.MeshStandardMaterial({ color: 0xff7a3a, roughness: 0.5 }));
  ball.add(seam);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: blobTex(), transparent: true, depthWrite: false, opacity: 0.8 }));
  shadow.rotation.x = -Math.PI / 2;
  return { ball, shadow };
}

// ================= Robot rakip TOPAÇ =================
export function buildRobot() {
  const shell = new THREE.MeshStandardMaterial({ color: 0xf2f4f7, roughness: 0.28, metalness: 0.05 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2a2f38, roughness: 0.4, metalness: 0.7 });
  const accent = new THREE.MeshStandardMaterial({ color: 0xff6a3d, roughness: 0.4 });
  const visorMat = new THREE.MeshStandardMaterial({ color: 0x0b1220, roughness: 0.1, metalness: 0.4, emissive: 0x39d0ff, emissiveIntensity: 0.0 });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x6fe3ff });
  const root = new THREE.Group();
  const hips = new THREE.Group(); hips.position.y = 0.92; root.add(hips);
  const pelvis = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.12, 6, 14), dark); pelvis.rotation.z = Math.PI / 2; hips.add(pelvis);
  const torso = new THREE.Group(); torso.position.y = 0.1; hips.add(torso);
  const chest = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.3, 8, 18), shell); chest.position.y = 0.3; chest.scale.set(1.15, 1, 0.8); torso.add(chest);
  const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.012, 8, 32), accent); stripe.position.y = 0.26; stripe.rotation.x = Math.PI / 2; stripe.scale.set(1.12, 0.78, 1); torso.add(stripe);
  const core = new THREE.Mesh(new THREE.CircleGeometry(0.045, 24), eyeMat); core.position.set(0, 0.38, 0.137); torso.add(core);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.1, 12), dark); neck.position.y = 0.58; torso.add(neck);
  const head = new THREE.Group(); head.position.y = 0.72; torso.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.14, 24, 18), shell); skull.scale.set(1, 1.05, 1.02); head.add(skull);
  const visor = new THREE.Mesh(new THREE.SphereGeometry(0.142, 24, 12, -Math.PI * 0.35, Math.PI * 0.7, Math.PI * 0.32, Math.PI * 0.3), visorMat);
  visor.scale.set(1.02, 1.06, 1.05); head.add(visor);
  const eyes = [];
  for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.CircleGeometry(0.018, 16), eyeMat); e.position.set(s * 0.045, 0.01, 0.146); head.add(e); eyes.push(e); }
  const ear = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.3, 16), accent); ear.rotation.z = Math.PI / 2; head.add(ear);
  // kollar (iki kemikli IK)
  function arm(side) {
    const sh = new THREE.Group(); sh.position.set(side * 0.24, 0.46, 0); torso.add(sh);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.07, 16, 12), dark); sh.add(ball);
    const upper = new THREE.Group(); sh.add(upper);
    const um = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.2, 6, 12), shell); um.position.y = -0.14; upper.add(um);
    const elbow = new THREE.Group(); elbow.position.y = -0.28; upper.add(elbow);
    const em = new THREE.Mesh(new THREE.SphereGeometry(0.048, 12, 10), dark); elbow.add(em);
    const fm = new THREE.Mesh(new THREE.CapsuleGeometry(0.043, 0.2, 6, 12), shell); fm.position.y = -0.13; elbow.add(fm);
    const hand = new THREE.Group(); hand.position.y = -0.27; elbow.add(hand);
    const hm = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 10), dark); hm.scale.set(1, 1.2, 0.8); hand.add(hm);
    return { sh, upper, elbow, hand, len1: 0.28, len2: 0.27 };
  }
  const armR = arm(1), armL = arm(-1);
  // bacaklar
  const legs = [];
  for (const s of [-1, 1]) {
    const hip = new THREE.Group(); hip.position.set(s * 0.11, -0.04, 0); hips.add(hip);
    const th = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.3, 6, 12), shell); th.position.y = -0.2; hip.add(th);
    const knee = new THREE.Group(); knee.position.y = -0.42; hip.add(knee);
    knee.add(new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 10), dark));
    const sh = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.3, 6, 12), shell); sh.position.y = -0.2; knee.add(sh);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.06, 0.22), dark); foot.position.set(0, -0.43, 0.04); knee.add(foot);
    legs.push({ hip, knee });
  }
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.8), new THREE.MeshBasicMaterial({ map: blobTex(), transparent: true, depthWrite: false, opacity: 0.6 }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.006;
  root.add(shadow);
  return { root, hips, torso, head, armR, armL, legs, visorMat, eyes };
}

// İki kemikli kol IK: omuzdan (dünya) hedefe uzan. pole: omuz yerel uzayında dirseğin bakacağı yön
const _a = new V3(), _e = new V3(), _p = new V3(), _f = new V3(), _m = new THREE.Matrix4(), _dn = new V3(0, -1, 0), _qi = new THREE.Quaternion();
export function solveArm(arm, targetWorld, pole) {
  const sh = arm.sh;
  sh.updateWorldMatrix(true, false);
  const t = _a.copy(targetWorld).applyMatrix4(_m.copy(sh.matrixWorld).invert());
  const l1 = arm.len1, l2 = arm.len2;
  const d = Math.max(0.05, Math.min(t.length(), l1 + l2 - 0.002));
  const dir = t.clone().normalize();
  const cosA = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d);
  const A = Math.acos(Math.max(-1, Math.min(1, cosA)));
  _p.copy(pole).addScaledVector(dir, -pole.dot(dir));
  if (_p.lengthSq() < 1e-6) _p.set(1, 0, 0);
  _p.normalize();
  _e.copy(dir).multiplyScalar(l1 * Math.cos(A)).addScaledVector(_p, l1 * Math.sin(A));
  arm.upper.quaternion.setFromUnitVectors(_dn, _e.clone().normalize());
  _f.copy(dir).multiplyScalar(d).sub(_e).normalize().applyQuaternion(_qi.copy(arm.upper.quaternion).invert());
  arm.elbow.quaternion.setFromUnitVectors(_dn, _f);
}
