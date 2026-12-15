// Son Mevzi — özgün WebXR zombi dalga oyunu (three.js r170, MIT). Meta Quest 3 tarayıcısı için.
import * as THREE from './three.module.js';
import * as T from './tex.js';
import { Sound } from './audio.js';
import { buildWorld, buildEnv, ZONE } from './world.js';
import { buildBody, makeMaterial, makeZombieMesh, rayHit, pose } from './zombie.js';
import { GUNS, UPG, DEG, gunMats, buildGun, looseMag, buildGlove, poseGlove } from './guns.js';
import { Panel, panelBg, roundRect } from './ui3d.js';

const V3 = THREE.Vector3, Q = THREE.Quaternion, UP = new V3(0, 1, 0);
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const rand = (a, b) => a + Math.random() * (b - a);
const lerp = (a, b, t) => a + (b - a) * t;
const pick = a => a[Math.random() * a.length | 0];
const store = { get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };
const cfg = Object.assign({ perf: false, sound: true, lefty: false, easy: false }, store.get('sm_cfg', {}));
const saveCfg = () => store.set('sm_cfg', cfg);
let best = store.get('sm_best', { round: 0, kills: 0 });

// ================= çizici, sahne =================
const renderer = window.__mkRenderer ? window.__mkRenderer(THREE) : new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
renderer.shadowMap.enabled = !cfg.perf; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.xr.enabled = true; renderer.xr.setReferenceSpaceType('local-floor');
if (renderer.xr.setFoveation) renderer.xr.setFoveation(1);
if (renderer.xr.setFramebufferScaleFactor) renderer.xr.setFramebufferScaleFactor(cfg.perf ? 0.8 : 1.0);
$('stage').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x05070a);
scene.fog = new THREE.FogExp2(0x10141a, 0.052);
try { if (!window.__noEnv) { scene.environment = buildEnv(renderer); scene.environmentIntensity = 0.7; } } catch (e) { console.warn('env', e); }
const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.02, 220);
camera.position.set(0, 1.65, 0);
const rig = new THREE.Group(); rig.add(camera); scene.add(rig);
const W = buildWorld(scene, { perf: cfg.perf });
const sfx = new Sound(); sfx.on = cfg.sound;

// ================= zombi kaynakları =================
const atlas = T.zombieAtlas(1024), zMat = makeMaterial(atlas);
const VARS = [
  { shirt: 0x7f8f9e, pants: 0x4b5566, skin: 0xe9efe2, sleeves: true, seed: 1 },
  { shirt: 0xa6503c, pants: 0x3d3b38, skin: 0xf0eadc, sleeves: false, seed: 2 },
  { shirt: 0x5a6a48, pants: 0x5f564a, skin: 0xdfe6d6, sleeves: true, seed: 3, bulk: 1.08 },
  { shirt: 0xd2ccbd, pants: 0x2f3542, skin: 0xf2ece4, sleeves: false, seed: 4, hair: false },
  { shirt: 0x2e3a55, pants: 0x6a6458, skin: 0xe2e2d8, sleeves: true, seed: 5, bulk: 0.92 },
  { shirt: 0x8a7a52, pants: 0x40463c, skin: 0xe6eadb, sleeves: true, seed: 6 }
];
const VGEO = VARS.map(buildBody);
const BGEO = buildBody({ shirtless: true, pants: 0x3a3a34, skin: 0xd8e0cc, bulk: 1.32, hair: false, brute: true, seed: 9 });
const stumpMat = new THREE.MeshStandardMaterial({ color: 0x5a0806, roughness: 0.35 });
const stumpGeo = new THREE.CylinderGeometry(0.05, 0.055, 0.04, 8);

// ================= silah kaynakları =================
const GM = gunMats(T.gunmetal());
const gloveMat = new THREE.MeshStandardMaterial({ color: 0x2b2a27, roughness: 0.8, metalness: 0.05 });
const muzzleTex = T.muzzleTex(), dotTex = T.softDot(64), holeTex = T.bulletHole(), bloodTex = T.bloodSplat();

// ================= oyun durumu =================
const S = {
  state: 'menu', paused: false, round: 0, points: 0, kills: 0, heads: 0, shots: 0, hits: 0,
  hp: 100, maxHp: 100, regenT: 0, breakT: 0, toSpawn: 0, spawnT: 0, roundKinds: [], repairs: 0, time: 0, overT: 0, hurtFx: 0, vest: false
};
let weapons = [], cur = 0; // weapons[0] tabanca, weapons[1] uzun silah
const zombies = [];

function makeWeapon(id) {
  const spec = GUNS[id], model = buildGun(id, GM);
  model.group.visible = false; scene.add(model.group);
  const w = { id, spec, model, lv: { dmg: 0, mag: 0, rec: 0 }, mag: spec.mag, magIn: true, chamber: true, reserve: spec.reserve, needsPump: false, lastShot: -1,
    rk: { p: 0, y: 0, b: 0, vp: 0, vy: 0, vb: 0 }, slideBack: 0, pumpOff: 0, counter: null };
  if (id === 'shotgun') w.mag = spec.mag;
  // cephane sayacı (silahın arkasında)
  const cp = new Panel(0.06, 0.03, 128, 64, { renderOrder: 3 }); cp.mesh.position.copy(model.pts.counter); cp.mesh.rotation.x = -0.35; cp.mesh.rotation.y = Math.PI * 0; model.group.add(cp.mesh);
  cp.mesh.rotation.set(-0.5, Math.PI, 0); cp.mesh.position.z += 0.0; w.counter = cp;
  drawCounter(w);
  return w;
}
const cap = w => Math.round(w.spec.mag * UPG.mag.mult[w.lv.mag]);
const curW = () => weapons[cur];
function drawCounter(w) {
  const p = w.counter, g = p.begin(), n = w.mag + (w.chamber ? 1 : 0) - (w.id === 'shotgun' ? 0 : 0), low = n <= Math.max(2, cap(w) * 0.25);
  g.fillStyle = 'rgba(5,8,6,0.85)'; roundRect(g, 2, 2, 124, 60, 10); g.fill();
  g.font = '800 34px monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = low ? '#ff5a3a' : '#7dff9a';
  g.fillText(String(w.id === 'shotgun' ? w.mag + (w.chamber ? 1 : 0) : (w.magIn ? w.mag : 0) + (w.chamber ? 1 : 0)), 40, 34);
  g.font = '700 22px monospace'; g.fillStyle = '#cfe8d4'; g.fillText(w.reserve === Infinity ? '∞' : String(w.reserve), 96, 34);
  p.end();
}

// ================= XR kumandaları =================
const ctrls = [0, 1].map(i => {
  const c = { i, ray: renderer.xr.getController(i), grip: renderer.xr.getControllerGrip(i), src: null, btn: [], laser: null, pos: new V3(), quat: new Q(), prevPos: new V3(), vel: new V3() };
  rig.add(c.ray, c.grip);
  for (const o of [c.ray, c.grip]) { o.addEventListener('connected', e => { c.src = e.data; }); o.addEventListener('disconnected', () => { c.src = null; }); }
  const lg = new THREE.BufferGeometry().setFromPoints([new V3(0, 0, 0), new V3(0, 0, -1)]);
  c.laser = new THREE.Line(lg, new THREE.LineBasicMaterial({ color: 0xffc070, transparent: true, opacity: 0.85 })); c.laser.visible = false; c.ray.add(c.laser);
  c.dot = new THREE.Mesh(new THREE.SphereGeometry(0.008, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffd090 })); c.dot.visible = false; scene.add(c.dot);
  return c;
});
const isXR = () => renderer.xr.isPresenting;
function handCtrl(side) { const h = side === 'R' ? 'right' : 'left'; for (const c of ctrls) if (c.src && c.src.handedness === h) return c; return null; }
const wSide = () => cfg.lefty ? 'L' : 'R', oSide = () => cfg.lefty ? 'R' : 'L';
function buzz(side, v, ms) { const c = handCtrl(side); if (!c || !c.src || !c.src.gamepad) return; try { const h = c.src.gamepad.hapticActuators && c.src.gamepad.hapticActuators[0]; if (h && h.pulse) h.pulse(clamp(v, 0, 1), ms); } catch (e) {} }
const gloves = { L: buildGlove('L', gloveMat), R: buildGlove('R', gloveMat) };
scene.add(gloves.L, gloves.R); gloves.L.visible = gloves.R.visible = false;
const held = { kind: null, rounds: 0, mesh: null }; // öbür eldeki şarjör/kovan
let twoHand = false, rackHold = null, pumpHold = null, repairHold = null;

// kemer (şarjör kesesi) ve bel kılıfı
const belt = new THREE.Group(); scene.add(belt); belt.visible = false;
const pouchM = new THREE.MeshStandardMaterial({ color: 0x3e4230, roughness: 0.9 });
{ const tor = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.018, 6, 24), new THREE.MeshStandardMaterial({ color: 0x24221e, roughness: 0.8 })); tor.rotation.x = Math.PI / 2; belt.add(tor); }
for (let i = 0; i < 3; i++) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.1, 0.04), pouchM); const a = -1.0 + i * 0.32; p.position.set(Math.sin(a) * 0.18, -0.02, -Math.cos(a) * 0.18); p.rotation.y = -a; belt.add(p); }
const holster = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.15, 0.08), new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.7 })); holster.position.set(0.2, -0.06, 0.02); belt.add(holster);

// ================= baş çerçevesi =================
const _head = new V3(), _hf = new V3(), _hr = new V3(), _hq = new Q(), _t = new V3(), _t2 = new V3(), _t3 = new V3(), _q = new Q(), _m = new THREE.Matrix4(), _e = new THREE.Euler();
function headFrame() {
  if (isXR()) { const xc = renderer.xr.getCamera(); xc.matrixWorld.decompose(_head, _hq, _t); } else { camera.getWorldPosition(_head); camera.getWorldQuaternion(_hq); }
  _hf.set(0, 0, -1).applyQuaternion(_hq); _hf.y = 0; if (_hf.lengthSq() < 1e-5) _hf.set(0, 0, -1); _hf.normalize(); _hr.crossVectors(_hf, UP).normalize();
}

// ================= efektler =================
class Particles {
  constructor(n, size, blending, color, opacity = 1) {
    this.n = n; this.p = new Float32Array(n * 3); this.v = new Float32Array(n * 3); this.life = new Float32Array(n); this.g = new Float32Array(n); this.next = 0;
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); this.geo = geo;
    for (let i = 0; i < n; i++) this.p[i * 3 + 1] = -100;
    this.pts = new THREE.Points(geo, new THREE.PointsMaterial({ size, map: dotTex, color, transparent: true, opacity, depthWrite: false, blending, sizeAttenuation: true }));
    this.pts.frustumCulled = false; scene.add(this.pts);
  }
  emit(pos, dir, n, speed, spread, life, grav = -9.8) {
    for (let k = 0; k < n; k++) {
      const i = this.next; this.next = (this.next + 1) % this.n;
      this.p[i * 3] = pos.x; this.p[i * 3 + 1] = pos.y; this.p[i * 3 + 2] = pos.z;
      const s = speed * rand(0.4, 1.1);
      this.v[i * 3] = (dir.x + rand(-spread, spread)) * s; this.v[i * 3 + 1] = (dir.y + rand(-spread, spread)) * s; this.v[i * 3 + 2] = (dir.z + rand(-spread, spread)) * s;
      this.life[i] = life * rand(0.6, 1.2); this.g[i] = grav;
    }
  }
  update(dt) {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue; this.life[i] -= dt;
      if (this.life[i] <= 0) { this.p[i * 3 + 1] = -100; continue; }
      this.v[i * 3 + 1] += this.g[i] * dt; const d = Math.exp(-2.2 * dt); this.v[i * 3] *= d; this.v[i * 3 + 2] *= d;
      this.p[i * 3] += this.v[i * 3] * dt; this.p[i * 3 + 1] += this.v[i * 3 + 1] * dt; this.p[i * 3 + 2] += this.v[i * 3 + 2] * dt;
      if (this.p[i * 3 + 1] < 0.01) { this.p[i * 3 + 1] = 0.01; this.v[i * 3 + 1] = 0; this.v[i * 3] *= 0.5; this.v[i * 3 + 2] *= 0.5; }
    }
    this.geo.attributes.position.needsUpdate = true;
  }
}
const blood = new Particles(400, 0.06, THREE.NormalBlending, 0x6e0a06, 0.95);
const mist = new Particles(160, 0.22, THREE.NormalBlending, 0x4a0805, 0.45);
const sparks = new Particles(200, 0.03, THREE.AdditiveBlending, 0xffb060, 1);
const dust = new Particles(200, 0.16, THREE.NormalBlending, 0x7a7266, 0.5);
const smoke = new Particles(120, 0.12, THREE.NormalBlending, 0x9a9890, 0.18);

// kalıcı izler (yerde kan, mermi deliği)
const decals = []; let decalI = 0;
const decalGeo = new THREE.PlaneGeometry(1, 1);
const holeMat = new THREE.MeshBasicMaterial({ map: holeTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, fog: true });
const bloodMat = new THREE.MeshStandardMaterial({ map: bloodTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, roughness: 0.25, metalness: 0 });
for (let i = 0; i < 60; i++) { const m = new THREE.Mesh(decalGeo, holeMat); m.visible = false; m.renderOrder = 1; scene.add(m); decals.push(m); }
function decal(pos, normal, size, mat) {
  const m = decals[decalI]; decalI = (decalI + 1) % decals.length;
  m.material = mat; m.visible = true; m.scale.set(size, size, 1);
  m.position.copy(pos).addScaledVector(normal, 0.004);
  m.lookAt(_t.copy(m.position).add(normal)); m.rotateZ(Math.random() * 6.28);
}
// izli mermi
const tracers = []; let tracerI = 0;
const trMat = new THREE.MeshBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
const trGeo = new THREE.BoxGeometry(0.006, 0.006, 1); trGeo.translate(0, 0, -0.5);
for (let i = 0; i < 12; i++) { const m = new THREE.Mesh(trGeo, trMat); m.visible = false; scene.add(m); tracers.push({ m, life: 0 }); }
function tracer(a, b) { if (Math.random() < 0.35) return; const t = tracers[tracerI]; tracerI = (tracerI + 1) % tracers.length; t.m.visible = true; t.life = 0.04; t.m.position.copy(a); t.m.lookAt(b); t.m.scale.z = a.distanceTo(b); }
// namlu alevi
const flashMat = new THREE.MeshBasicMaterial({ map: muzzleTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide });
const flash = new THREE.Group(); const fq = new THREE.PlaneGeometry(0.16, 0.16);
const f1 = new THREE.Mesh(fq, flashMat); const f2 = new THREE.Mesh(fq, flashMat); f2.rotation.y = Math.PI / 2; const f3 = new THREE.Mesh(fq, flashMat); f3.rotation.x = Math.PI / 2;
f1.scale.set(0.6, 1.6, 1); f2.scale.set(0.6, 1.6, 1); f1.rotation.x = Math.PI / 2; f2.rotation.set(Math.PI / 2, 0, Math.PI / 2);
flash.add(f1, f2, f3); flash.visible = false; scene.add(flash);
const mLight = new THREE.PointLight(0xffb060, 0, 7, 1.6); scene.add(mLight);
let flashT = 0;
// fener (silahın altında)
const torch = new THREE.SpotLight(0xfff2dc, 0, 28, 0.36, 0.55, 1.3); scene.add(torch, torch.target);
let torchOn = true;
// kovanlar, düşen şarjörler, gövde parçaları
const debris = [];
const casingGeo = new THREE.CylinderGeometry(0.0045, 0.0045, 0.02, 6), shellGeo = new THREE.CylinderGeometry(0.0095, 0.0095, 0.065, 8);
const chunkGeo = new THREE.IcosahedronGeometry(0.035, 0), chunkMat = new THREE.MeshStandardMaterial({ color: 0x5c0a08, roughness: 0.5 });
function spawnDebris(mesh, pos, vel, life, opts = {}) {
  if (debris.length > 60) { const d = debris.shift(); scene.remove(d.mesh); }
  mesh.position.copy(pos); scene.add(mesh);
  debris.push({ mesh, vel: vel.clone(), spin: new V3(rand(-15, 15), rand(-15, 15), rand(-15, 15)), life, bounced: false, ...opts });
}
function updateDebris(dt) {
  for (let i = debris.length - 1; i >= 0; i--) {
    const d = debris[i]; d.life -= dt;
    if (d.life <= 0) { scene.remove(d.mesh); debris.splice(i, 1); continue; }
    if (d.rest) continue;
    d.vel.y -= 9.8 * dt; d.mesh.position.addScaledVector(d.vel, dt);
    d.mesh.rotation.x += d.spin.x * dt; d.mesh.rotation.y += d.spin.y * dt; d.mesh.rotation.z += d.spin.z * dt;
    const floor = d.floor || 0.012;
    if (d.mesh.position.y < floor) {
      d.mesh.position.y = floor;
      if (!d.bounced && d.sound) { d.sound(d.mesh.position); }
      d.bounced = true;
      if (Math.abs(d.vel.y) < 0.6) { d.rest = true; d.mesh.rotation.x = Math.PI / 2; d.mesh.rotation.z = rand(0, 6); }
      d.vel.y *= -0.35; d.vel.x *= 0.5; d.vel.z *= 0.5; d.spin.multiplyScalar(0.5);
      if (d.splat && !d.splatted) { d.splatted = true; decal(_t.set(d.mesh.position.x, 0.005, d.mesh.position.z), UP, rand(0.15, 0.3), bloodMat); }
    }
  }
}

// ================= paneller =================
const shop = new Panel(1.15, 0.8, 1024, 712);
shop.mesh.position.copy(W.bench.panelPos); shop.mesh.rotation.y = Math.PI; scene.add(shop.mesh);
const menu3d = new Panel(1.2, 0.8, 1024, 682, { depthTest: false, renderOrder: 20 }); menu3d.mesh.visible = false; scene.add(menu3d.mesh);
const banner = new Panel(2.6, 0.75, 1024, 296, { depthTest: false, renderOrder: 19, depthWrite: false }); banner.mesh.visible = false; scene.add(banner.mesh);
const wrist = new Panel(0.11, 0.06, 256, 140, { renderOrder: 4 }); scene.add(wrist.mesh); wrist.mesh.visible = false;
let bannerT = 0, menuMode = null, shopDirty = true;

function drawShop() {
  shopDirty = false;
  const g = shop.begin(), w = curW();
  panelBg(g, shop.cw, shop.ch, 'TEZGÂH');
  g.textAlign = 'right'; g.font = '900 44px Arial'; g.fillStyle = '#ffe2a8'; g.fillText(S.points + ' puan', shop.cw - 34, 62);
  g.font = '500 24px Arial'; g.fillStyle = '#bfae94'; g.textAlign = 'left'; g.fillText('Lazerle seç, tetiğe bas. Uzun silah sırt yuvasına geçer.', 34, 100);
  g.font = '800 26px Arial'; g.fillStyle = '#e6b25e'; g.fillText('SİLAHLAR', 34, 148); g.fillText('ELİNDEKİ: ' + (w ? w.spec.name.toUpperCase() : ''), 540, 148);
  let y = 166;
  for (const id of ['smg', 'shotgun', 'rifle']) {
    const sp = GUNS[id], own = weapons[1] && weapons[1].id === id;
    shop.button('buy_' + id, 34, y, 470, 92, `${sp.name} · ${sp.desc}`, { align: 'left', sub: own ? 'Elinde var' : `${sp.price} puan`, enabled: !own && S.points >= sp.price && S.state !== 'over' });
    y += 104;
  }
  const lw = weapons[1];
  shop.button('ammo', 34, y, 470, 92, 'Cephane doldur', { align: 'left', sub: lw ? `${lw.spec.name} · ${lw.spec.ammoPrice} puan` : 'Önce uzun silah al', enabled: !!lw && lw.reserve < lw.spec.reserve && S.points >= lw.spec.ammoPrice });
  y += 104;
  shop.button('vest', 34, y, 470, 80, 'Çelik yelek (+50 can)', { align: 'left', sub: S.vest ? 'Giyiyorsun' : '1500 puan', enabled: !S.vest && S.points >= 1500 });
  // yükseltmeler
  y = 166;
  for (const k of ['dmg', 'mag', 'rec']) {
    const u = UPG[k], lv = w ? w.lv[k] : 0, max = u.cost.length, c = u.cost[lv];
    const stars = '■'.repeat(lv) + '□'.repeat(max - lv);
    const label = { dmg: 'Hasar', mag: 'Şarjör kapasitesi', rec: 'Sekme kontrolü' }[k];
    shop.button('up_' + k, 540, y, 450, 92, `${label}  ${stars}`, { align: 'left', sub: lv >= max ? 'Tam' : `${c} puan`, enabled: !!w && lv < max && S.points >= c });
    y += 104;
  }
  g.font = '500 22px Arial'; g.fillStyle = '#9c8f7c'; g.textAlign = 'left';
  g.fillText('Tüm yükseltmeler tamamlanınca silah ', 540, y + 24); g.fillStyle = '#ff9a3c'; g.fillText('köz rengi', 912, y + 24);
  g.fillStyle = '#9c8f7c'; g.fillText('parlar.', 540, y + 52);
  if (S.state === 'break') shop.button('ready', 540, 590, 450, 92, 'Hazırım', { sub: `Round ${S.round + 1} · ${Math.ceil(S.breakT)} sn`, bg: 'rgba(60,24,16,0.95)', border: '#ff6a3a' });
  else if (S.state === 'round') { g.fillStyle = '#ff8a6a'; g.font = '800 30px Arial'; g.textAlign = 'center'; g.fillText(`ROUND ${S.round} · kalan ${zombiesLeft()}`, 765, 640); }
  shop.end();
}
function drawWrist() {
  const g = wrist.begin(); g.fillStyle = 'rgba(8,8,8,0.82)'; roundRect(g, 2, 2, 252, 136, 16); g.fill();
  g.fillStyle = '#ff6a4a'; g.font = '900 34px Arial'; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillText('R' + S.round, 14, 42);
  g.fillStyle = '#ffe2a8'; g.textAlign = 'right'; g.fillText(S.points, 242, 42);
  const hpk = S.hp / S.maxHp; g.fillStyle = '#2a1a18'; g.fillRect(14, 60, 228, 18); g.fillStyle = hpk > 0.5 ? '#6fd36a' : hpk > 0.25 ? '#f0b040' : '#ff4a3a'; g.fillRect(14, 60, 228 * hpk, 18);
  g.fillStyle = '#ddd'; g.font = '600 24px Arial'; g.textAlign = 'left';
  const txt = S.state === 'break' ? `Sonraki round ${Math.ceil(S.breakT)} sn` : S.state === 'round' ? `Kalan zombi ${zombiesLeft()}` : '';
  g.fillText(txt, 14, 116);
  wrist.end();
}
function showBanner(t1, t2, dur = 3.2, col = '#d8261a') {
  const g = banner.begin();
  const gr = g.createLinearGradient(0, 0, banner.cw, 0); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.2, 'rgba(0,0,0,0.65)'); gr.addColorStop(0.8, 'rgba(0,0,0,0.65)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 30, banner.cw, banner.ch - 60);
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '900 120px Georgia, serif'; g.fillStyle = col; g.shadowColor = '#000'; g.shadowBlur = 18; g.fillText(t1, banner.cw / 2, 118);
  g.shadowBlur = 0; g.font = '600 40px Arial'; g.fillStyle = '#f0e6d2'; g.fillText(t2 || '', banner.cw / 2, 222);
  banner.end();
  headFrame(); banner.mesh.position.copy(_head).addScaledVector(_hf, 4).setY(_head.y + 0.6); banner.mesh.lookAt(_head.x, banner.mesh.position.y, _head.z);
  banner.mesh.visible = isXR(); banner.mat.opacity = 0; bannerT = dur;
  if (!isXR()) { const b = $('banner'); b.innerHTML = `<b style="color:${col}">${t1}</b><span>${t2 || ''}</span>`; b.classList.add('show'); clearTimeout(showBanner.h); showBanner.h = setTimeout(() => b.classList.remove('show'), dur * 1000); }
}
function drawMenu3d(mode) {
  menuMode = mode; const g = menu3d.begin();
  panelBg(g, menu3d.cw, menu3d.ch, mode === 'over' ? 'MEVZİ DÜŞTÜ' : mode === 'pause' ? 'DURAKLATILDI' : 'SON MEVZİ');
  g.textAlign = 'left'; g.font = '500 26px Arial'; g.fillStyle = '#d6c8b0';
  if (mode === 'over') {
    const acc = S.shots ? Math.round(S.hits / S.shots * 100) : 0;
    [`Ulaştığın round: ${S.round}`, `Öldürülen: ${S.kills} · kafadan: ${S.heads}`, `İsabet: %${acc}`, `En iyi: round ${best.round}`].forEach((l, i) => g.fillText(l, 40, 120 + i * 40));
    menu3d.button('restart', 40, 300, 440, 100, 'Tekrar oyna', { bg: 'rgba(70,26,14,0.95)', border: '#ff6a3a' });
    menu3d.button('exit', 544, 300, 440, 100, 'VR\'dan çık');
  } else {
    const lines = mode === 'pause' ? ['Oyun durdu. Zombiler bekliyor.'] : ['Gece. Sis. Ses yok. Sonra iniltiler.', 'Mevziyi tut, round round hayatta kal.'];
    lines.forEach((l, i) => g.fillText(l, 40, 112 + i * 36));
    menu3d.button(mode === 'pause' ? 'resume' : 'start', 40, 200, 440, 100, mode === 'pause' ? 'Devam' : 'Başla', { bg: 'rgba(70,26,14,0.95)', border: '#ff6a3a' });
    menu3d.button('exit', 544, 200, 440, 100, mode === 'pause' ? 'Menüye dön' : 'VR\'dan çık');
    menu3d.button('easy', 40, 330, 440, 84, 'Kolay dolum: ' + (cfg.easy ? 'AÇIK' : 'KAPALI'), { sub: cfg.easy ? 'A tuşu her şeyi yapar' : 'Şarjörü elle tak (gerçekçi)' });
    menu3d.button('sound', 544, 330, 440, 84, 'Ses: ' + (cfg.sound ? 'AÇIK' : 'KAPALI'));
    g.font = '500 21px Arial'; g.fillStyle = '#a9997f';
    ['Tetik: ateş · A/X: şarjörü çıkar · B/Y: sürgü bırak / pompala', 'Öbür el yan tuş: kemerden şarjör al, silahın ağzına götür', 'Öbür el ön kabzayı tutarsa iki elle nişan · Sol çubuk yürü, sağ çubuk dön', 'Silah elinde yan tuş: belde tabanca, omuzda uzun silah · Çubuğa bas: değiştir']
      .forEach((l, i) => g.fillText(l, 40, 462 + i * 34));
  }
  menu3d.end();
}
function placeMenu3d(show) {
  menu3d.mesh.visible = show;
  if (show) { headFrame(); menu3d.mesh.position.copy(_head).addScaledVector(_hf, 1.15); menu3d.mesh.position.y = _head.y - 0.1; menu3d.mesh.lookAt(_head.x, menu3d.mesh.position.y, _head.z); }
}

// ================= oyuncu, silah pozları =================
const gunPos = new V3(), gunQuat = new Q(), muzzleW = new V3(), dirW = new V3();
const desk = { keys: {}, yaw: 0, pitch: 0, ads: 0, fire: false, reloadT: 0, reloadStep: null, kickP: 0, bob: 0, locked: false };
function ctrlPose(c) {
  c.ray.getWorldQuaternion(c.quat); c.grip.getWorldPosition(c.pos);
  if (c.grip.matrixWorld.elements[15] === 0 || (c.pos.x === 0 && c.pos.y === 0 && c.pos.z === 0)) c.ray.getWorldPosition(c.pos);
}
function updateHands(dt) {
  const w = curW(); if (!w) return;
  for (const ww of weapons) ww.model.group.visible = ww === w && S.state !== 'menu';
  const rk = w.rk;
  if (isXR()) {
    const wc = handCtrl(wSide()), oc = handCtrl(oSide());
    gloves.L.visible = gloves.R.visible = true; belt.visible = true;
    if (wc) { ctrlPose(wc); }
    if (oc) { ctrlPose(oc); }
    if (!wc) { w.model.group.visible = false; return; }
    gunPos.copy(wc.pos); gunQuat.copy(wc.quat);
    // iki elle tutuş: namlu öbür ele bakar
    if (twoHand && oc && w.spec.twoHand) {
      _t.copy(UP).applyQuaternion(wc.quat);
      const fo = _t2.copy(w.model.pts.fore); fo.applyQuaternion(wc.quat).add(gunPos); // tahmini ön kabza
      const dist = oc.pos.distanceTo(gunPos);
      if (dist > 0.12) { _m.lookAt(gunPos, oc.pos, _t); gunQuat.setFromRotationMatrix(_m); }
    }
    // eldiven: el sıkışma pozu
    const gw = gloves[wSide()], go = gloves[oSide()], sW = wSide() === 'R' ? -1 : 1;
    gw.position.copy(wc.pos); gw.quaternion.copy(gunQuat); gw.rotateZ(sW * Math.PI / 2); gw.translateY(-0.03 * sW * 0); gw.translateX(0); poseGlove(gw, 0.85, wc.src && wc.src.gamepad ? 0.3 + wc.src.gamepad.buttons[0].value * 0.7 : 0.5);
    if (oc) {
      if (twoHand) { _t.copy(w.model.pts.fore).applyQuaternion(gunQuat).add(gunPos); go.position.copy(_t); go.quaternion.copy(gunQuat); go.rotateZ(-sW * Math.PI / 2); poseGlove(go, 0.9); }
      else { go.position.copy(oc.pos); go.quaternion.copy(oc.quat); go.rotateZ(-sW * Math.PI / 2); poseGlove(go, held.kind ? 0.55 : (oc.src && oc.src.gamepad ? oc.src.gamepad.buttons[1].value : 0) * 0.9); }
      if (held.mesh) { held.mesh.position.copy(go.position); held.mesh.quaternion.copy(go.quaternion); held.mesh.rotateZ(sW * Math.PI / 2); held.mesh.translateY(0.01); }
      // bilek göstergesi
      wrist.mesh.visible = true; wrist.mesh.position.copy(oc.pos); wrist.mesh.quaternion.copy(oc.quat); wrist.mesh.rotateX(-1.1); wrist.mesh.rotateZ(sW * 0.4); wrist.mesh.translateY(0.02); wrist.mesh.translateZ(0.09);
    }
    // kemer bel hizasında, gövde yönünde
    headFrame(); belt.position.set(_head.x, Math.max(0.6, _head.y * 0.6), _head.z); belt.rotation.y = Math.atan2(-_hf.x, -_hf.z);
  } else {
    gloves.L.visible = gloves.R.visible = false; belt.visible = false; wrist.mesh.visible = false;
    camera.getWorldPosition(_t); camera.getWorldQuaternion(_q);
    const ads = desk.ads, sy = w.id === 'pistol' ? 0.083 : w.id === 'shotgun' ? 0.083 : 0.123;
    const bob = Math.sin(desk.bob) * 0.008 * (1 - ads);
    const off = _t2.set(lerp(0.17, 0, ads), lerp(-0.2, -sy, ads) + bob, lerp(-0.36, -0.3, ads));
    if (desk.reloadT > 0) { off.y -= 0.08 * Math.sin(Math.min(1, desk.reloadT) * Math.PI); }
    gunPos.copy(off.applyQuaternion(_q).add(_t)); gunQuat.copy(_q);
    if (desk.reloadT > 0) { _q.setFromAxisAngle(_t3.set(0, 0, 1), -0.5 * Math.sin(Math.min(1, desk.reloadT) * Math.PI)); gunQuat.multiply(_q); }
  }
  // sekme yayı
  const recM = UPG.rec.mult[w.lv.rec] * (twoHand ? 0.55 : (w.spec.twoHand && isXR() ? 1.5 : 1));
  rk.vp += (-rk.p * 140 - rk.vp * 18) * dt; rk.p += rk.vp * dt;
  rk.vy += (-rk.y * 140 - rk.vy * 18) * dt; rk.y += rk.vy * dt;
  rk.vb += (-rk.b * 260 - rk.vb * 24) * dt; rk.b += rk.vb * dt;
  _e.set(rk.p, rk.y, 0); _q.setFromEuler(_e); gunQuat.multiply(_q);
  const G = w.model.group; G.position.copy(gunPos); G.quaternion.copy(gunQuat); G.translateZ(rk.b);
  // hareketli parçalar
  const P = w.model.parts;
  if (P.slide) { const back = (!w.chamber && w.spec.reload === 'mag') ? 1 : w.slideBack; P.slide.position.z = (w.id === 'pistol' ? -0.045 : w.id === 'rifle' ? 0.075 : 0.0) + back * (w.id === 'pistol' ? 0.035 : 0.04); w.slideBack = Math.max(0, w.slideBack - dt * 18); }
  if (P.mag) P.mag.visible = w.magIn;
  if (P.pump) P.pump.position.z = -0.38 + w.pumpOff;
  G.updateMatrixWorld(true);
  muzzleW.copy(w.model.pts.muzzle).applyMatrix4(G.matrixWorld);
  dirW.set(0, 0, -1).applyQuaternion(G.quaternion);
  // fener
  torch.intensity = torchOn && S.state !== 'menu' ? 26 : 0;
  torch.position.copy(w.model.pts.flash).applyMatrix4(G.matrixWorld); torch.target.position.copy(torch.position).addScaledVector(dirW, 5);
  // yükseltme parıltısı
  const tot = w.lv.dmg + w.lv.mag + w.lv.rec, max = 7;
  for (const gl of w.model.glow) { gl.material.emissiveIntensity = tot >= max ? 2.2 + Math.sin(S.time * 4) * 0.6 : tot * 0.12; gl.visible = tot > 0; }
}

// ================= ateş =================
const rc = new THREE.Raycaster();
function rayBox(o, d, b, maxT) {
  let tmin = 0, tmax = maxT, nAxis = -1, nSign = 0;
  for (let a = 0; a < 3; a++) {
    const oa = a === 0 ? o.x : a === 1 ? o.y : o.z, da = a === 0 ? d.x : a === 1 ? d.y : d.z, mn = a === 0 ? b.min.x : a === 1 ? b.min.y : b.min.z, mx = a === 0 ? b.max.x : a === 1 ? b.max.y : b.max.z;
    if (Math.abs(da) < 1e-8) { if (oa < mn || oa > mx) return null; continue; }
    let t1 = (mn - oa) / da, t2 = (mx - oa) / da, s = -1; if (t1 > t2) { const k = t1; t1 = t2; t2 = k; s = 1; }
    if (t1 > tmin) { tmin = t1; nAxis = a; nSign = s; } if (t2 < tmax) tmax = t2; if (tmin > tmax) return null;
  }
  if (nAxis < 0) return null;
  const n = new V3(); n.setComponent(nAxis, nSign); return { t: tmin, n };
}
function worldHit(o, d, maxT) {
  let best = null;
  if (d.y < -1e-4) { const t = -o.y / d.y; if (t > 0 && t < maxT) best = { t, n: new V3(0, 1, 0), mat: 'ground' }; }
  for (const b of W.colliders) { const h = rayBox(o, d, b, best ? best.t : maxT); if (h && (!best || h.t < best.t)) best = { ...h, mat: b.mat }; }
  // kum torbaları: halka bandı
  const step = 0.08; // kaba yürüyüş
  for (let t = 0.05; t < Math.min(best ? best.t : maxT, 9); t += step) {
    const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t, r = Math.hypot(x, z);
    if (y < W.bagTopY - 0.05 && r > ZONE.r - 0.16 && r < ZONE.r + 0.16) {
      let gap = false; for (const b of W.barricades) { const a = Math.atan2(x, -z); let dd = a - b.ang; while (dd > Math.PI) dd -= 2 * Math.PI; while (dd < -Math.PI) dd += 2 * Math.PI; if (Math.abs(dd) < 0.21) gap = true; }
      if (!gap) { best = { t, n: new V3(-x, 0, -z).normalize().multiplyScalar(Math.sign(o.x * x + o.z * z - r * r) || 1), mat: 'bag' }; break; }
    }
  }
  return best;
}
const _ro = new V3(), _rd = new V3();
function fire(w) {
  const sp = w.spec;
  if (S.state === 'menu' || S.state === 'over' || S.paused) return;
  if (!w.chamber || (w.id === 'shotgun' && w.needsPump)) { sfx.dry(muzzleW); buzz(wSide(), 0.15, 15); return; }
  const now = S.time; if (now - w.lastShot < 60 / sp.rpm) return; w.lastShot = now;
  // mermi sayımı
  if (w.id === 'shotgun') { w.chamber = false; w.needsPump = true; }
  else { if (w.magIn && w.mag > 0) { w.mag--; } else w.chamber = false; w.slideBack = 1; }
  drawCounter(w); S.shots++;
  // ışın kaynağı
  if (isXR()) { _ro.copy(muzzleW); _rd.copy(dirW); } else { camera.getWorldPosition(_ro); camera.getWorldDirection(_rd); _ro.addScaledVector(_rd, 0.3); }
  const dmgM = UPG.dmg.mult[w.lv.dmg];
  let spread = sp.spread * DEG * (twoHand ? 0.7 : (sp.twoHand && isXR() ? 1.6 : 1)) * (!isXR() ? (desk.ads > 0.5 ? 0.5 : 1.3) : 1);
  let anyHit = false; const hitZ = new Map();
  for (let k = 0; k < sp.pellets; k++) {
    const d = _t.copy(_rd);
    if (spread > 0) { const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * spread; _t2.set(1, 0, 0); if (Math.abs(d.x) > 0.9) _t2.set(0, 1, 0); const u = _t3.crossVectors(d, _t2).normalize(), v = _t2.crossVectors(d, u); d.addScaledVector(u, Math.cos(a) * Math.tan(r)).addScaledVector(v, Math.sin(a) * Math.tan(r)).normalize(); }
    const maxT = 80; const wh = worldHit(_ro, d, maxT);
    let zb = null, zh = null;
    for (const z of zombies) { if (z.dead) continue; const h = rayHit(z, _ro, d, wh ? wh.t : maxT); if (h && (!zh || h.t < zh.t)) { zh = h; zb = z; } }
    const end = new V3();
    if (zb) {
      end.copy(zh.point); anyHit = true;
      const fall = zh.t > sp.range ? Math.max(0.5, 1 - (zh.t - sp.range) / sp.range) : 1;
      const pm = zh.part === 'head' ? (zb.kind === 'brute' ? 2.0 : 3.0) : zh.part === 'torso' ? 1 : zh.part === 'arm' ? 0.75 : 0.8;
      const e = hitZ.get(zb) || { dmg: 0, head: false, hits: [] }; e.dmg += sp.dmg * dmgM * pm * fall; e.head = e.head || zh.part === 'head'; e.hits.push(zh); e.dir = d.clone(); hitZ.set(zb, e);
      blood.emit(zh.point, _t2.copy(d).multiplyScalar(-0.4), zh.part === 'head' ? 14 : 7, 2.4, 0.6, 0.6);
      blood.emit(zh.point, d, 6, 3.2, 0.35, 0.5); mist.emit(zh.point, d, 2, 0.4, 0.3, 0.35, -0.5);
    } else if (wh) {
      end.copy(_ro).addScaledVector(d, wh.t);
      if (wh.mat === 'metal') { sparks.emit(end, wh.n, 8, 3, 0.8, 0.25, -6); if (Math.random() < 0.5) sfx.ricochet(end); }
      else { dust.emit(end, wh.n, 5, 1.0, 0.6, 0.6, -1.5); if (wh.mat === 'wood' || wh.mat === 'bag') sfx.wood(end); }
      if (wh.mat !== 'bag') decal(end, wh.n, sp.pellets > 1 ? 0.03 : 0.045, holeMat);
    } else end.copy(_ro).addScaledVector(d, 60);
    if (k < 3) tracer(muzzleW, end);
  }
  if (anyHit) S.hits++;
  for (const [z, e] of hitZ) damageZombie(z, e.dmg, e.hits[0], e.dir, w);
  // görsel / ses / titreşim
  flash.visible = true; flashT = 0.045; flash.position.copy(muzzleW); flash.quaternion.copy(w.model.group.quaternion); flash.rotateZ(Math.random() * 6.28);
  flash.scale.setScalar(sp.pellets > 1 ? 1.6 : w.id === 'rifle' ? 1.3 : 1);
  mLight.position.copy(muzzleW); mLight.intensity = 9;
  smoke.emit(muzzleW, dirW, 3, 0.5, 0.4, 0.9, 0.4);
  sfx.shot(sp.shot, isXR() ? muzzleW : null);
  buzz(wSide(), sp.hap[0], sp.hap[1]); if (twoHand) buzz(oSide(), sp.hap[0] * 0.6, sp.hap[1]);
  const recM = UPG.rec.mult[w.lv.rec] * (twoHand ? 0.55 : (sp.twoHand && isXR() ? 1.5 : 1));
  w.rk.vp += sp.recoil.pitch * 28 * recM; w.rk.vy += (Math.random() - 0.5) * sp.recoil.yaw * 40 * recM; w.rk.vb += sp.recoil.back * 30 * recM;
  if (!isXR()) { desk.kickP += sp.recoil.pitch * 0.12 * recM * (desk.ads > 0.5 ? 0.6 : 1); }
  // kovan fırlat (pompalıda pompalarken)
  if (w.id !== 'shotgun') ejectCasing(w, false);
  if (w.id === 'shotgun' && (!isXR() || cfg.easy)) w.pumpT = 0.38;
  if (!w.chamber && w.id !== 'shotgun') { sfx.clack(muzzleW, 1.4, 0.3); }
  shopDirty = true;
}
const casM = GM.brass;
function ejectCasing(w, shell) {
  const G = w.model.group; _t.copy(w.model.pts.eject).applyMatrix4(G.matrixWorld);
  const v = new V3(rand(1.5, 2.4), rand(1.2, 2.2), rand(0.2, 0.8)).applyQuaternion(G.quaternion);
  const m = new THREE.Mesh(shell ? shellGeo : casingGeo, shell ? GM.red : casM); m.castShadow = false;
  spawnDebris(m, _t, v, 6, { sound: p => sfx.casing(p, shell), floor: shell ? 0.01 : 0.005 });
}

// ================= dolum mekaniği =================
function ejectMag(w) {
  if (w.spec.reload !== 'mag' || !w.magIn) return;
  w.magIn = false; if (w.reserve !== Infinity) w.reserve += w.mag; w.mag = 0;
  const G = w.model.group; _t.copy(w.model.pts.magRest || w.model.pts.magwell).applyMatrix4(G.matrixWorld);
  const m = looseMag(w.id, GM); m.quaternion.copy(G.quaternion);
  spawnDebris(m, _t, new V3(0, -1, 0).applyQuaternion(G.quaternion).multiplyScalar(1.2), 5, { sound: p => sfx.clack(p, 0.6, 0.4), floor: 0.02 });
  sfx.magOut(_t); buzz(wSide(), 0.25, 30); drawCounter(w); shopDirty = true;
}
function insertMag(w, rounds) {
  w.magIn = true; w.mag = rounds; sfx.magIn(muzzleW); buzz(wSide(), 0.5, 40); buzz(oSide(), 0.5, 40); drawCounter(w);
  if (!w.chamber && cfg.easy) rackSlide(w);
}
function rackSlide(w) {
  if (w.spec.reload !== 'mag') return;
  if (w.chamber && w.magIn && w.mag > 0) { w.mag--; ejectCasing(w, false); } // dolu yatağı boşalt
  else if (w.chamber) ejectCasing(w, false);
  w.chamber = false;
  if (w.magIn && w.mag > 0) { w.mag--; w.chamber = true; }
  w.slideBack = 1; sfx.rack(muzzleW); buzz(wSide(), 0.45, 35); drawCounter(w);
}
function slideRelease(w) { // B tuşu: sürgü kilitliyse bırak
  if (w.spec.reload === 'mag') { if (!w.chamber && w.magIn && w.mag > 0) { w.mag--; w.chamber = true; w.slideBack = 1; sfx.rack(muzzleW); buzz(wSide(), 0.4, 30); drawCounter(w); } }
  else doPump(w);
}
function doPump(w) {
  if (w.id !== 'shotgun') return;
  if (w.chamber && !w.needsPump) { /* dolu fişeği at */ ejectCasing(w, true); w.chamber = false; }
  else if (w.needsPump) ejectCasing(w, true);
  w.needsPump = false; w.chamber = false;
  if (w.mag > 0) { w.mag--; w.chamber = true; }
  sfx.pump(muzzleW, true); setTimeout(() => sfx.pump(muzzleW, false), 140); buzz(wSide(), 0.35, 30); buzz(oSide(), 0.35, 30); drawCounter(w);
}
function insertShell(w) { if (w.mag >= cap(w)) return false; w.mag++; sfx.shellIn(muzzleW); buzz(oSide(), 0.35, 25); drawCounter(w); return true; }
function takeFromBelt(w) {
  if (held.kind) return;
  if (w.spec.reload === 'mag') {
    if (w.reserve <= 0) { sfx.ui(false); return; }
    const n = Math.min(cap(w), w.reserve); if (w.reserve !== Infinity) w.reserve -= n;
    held.kind = 'mag'; held.rounds = n; held.wid = w.id; held.mesh = looseMag(w.id, GM); scene.add(held.mesh);
  } else {
    if (w.reserve <= 0) { sfx.ui(false); return; }
    w.reserve--; held.kind = 'shell'; held.rounds = 1; held.wid = w.id; held.mesh = looseMag('shell', GM); scene.add(held.mesh);
  }
  sfx.clack(gloves[oSide()].position, 0.7, 0.35); buzz(oSide(), 0.3, 25); drawCounter(w);
}
function dropHeld(fall = true) {
  if (!held.kind) return;
  const w = weapons.find(x => x.id === held.wid);
  if (w && w.reserve !== Infinity) w.reserve += held.rounds;
  if (fall) spawnDebris(held.mesh, held.mesh.position.clone(), new V3(0, -0.5, 0), 4, { floor: 0.02 });
  else scene.remove(held.mesh);
  held.kind = null; held.mesh = null; held.rounds = 0; if (w) drawCounter(w);
}
// kolay dolum / masaüstü: zamanlı otomatik dolum
function autoReload(w) {
  if (desk.reloadStep) return;
  if (w.spec.reload === 'mag') {
    if (w.reserve <= 0 && w.reserve !== Infinity) { sfx.dry(muzzleW); return; }
    if (w.magIn && w.mag >= cap(w)) return;
    desk.reloadStep = 'mag'; desk.reloadT = 1.0; ejectMag(w);
  } else {
    if (w.mag >= cap(w) || w.reserve <= 0) return;
    desk.reloadStep = 'shell'; desk.reloadT = 0.55;
  }
}
function updateAutoReload(dt) {
  for (const w of weapons) if (w.pumpT > 0) { w.pumpT -= dt; if (w.pumpT <= 0) doPump(w); }
  if (!desk.reloadStep) return; const w = curW(); desk.reloadT -= dt / (desk.reloadStep === 'mag' ? 1.6 : 0.55);
  if (desk.reloadT <= 0) {
    if (desk.reloadStep === 'mag') {
      const n = Math.min(cap(w), w.reserve); if (w.reserve !== Infinity) w.reserve -= n; insertMag(w, n); if (!w.chamber) rackSlide(w); desk.reloadStep = null; desk.reloadT = 0;
    } else {
      if (w.reserve > 0 && w.mag < cap(w)) { w.reserve--; insertShell(w); }
      if (w.mag < cap(w) && w.reserve > 0 && !desk.fire) desk.reloadT = 1; else { desk.reloadStep = null; desk.reloadT = 0; if (!w.chamber) doPump(w); }
    }
    shopDirty = true;
  }
}

// ================= zombiler =================
function zombiesLeft() { return S.toSpawn + zombies.filter(z => !z.dead).length; }
function spawnZombie(kind) {
  const brute = kind === 'brute';
  const geo = brute ? BGEO : pick(VGEO);
  const { mesh, bones } = makeZombieMesh(geo, zMat);
  const sc = brute ? 1.22 : rand(0.94, 1.06); mesh.scale.setScalar(sc); mesh.rotation.order = 'YXZ';
  // ön yarım daire, sisin içinden
  let a = 0, d = 0, ok = false;
  for (let tries = 0; tries < 20 && !ok; tries++) {
    a = rand(-2.0, 2.0); d = rand(24, 34); const x = Math.sin(a) * d, z = -Math.cos(a) * d; ok = true;
    for (const b of W.colliders) if (x > b.min.x - 0.6 && x < b.max.x + 0.6 && z > b.min.z - 0.6 && z < b.max.z + 0.6) ok = false;
  }
  mesh.position.set(Math.sin(a) * d, 0, -Math.cos(a) * d);
  scene.add(mesh);
  const hpMul = 1 + (S.round - 1) * 0.15;
  const base = brute ? 520 : kind === 'runner' ? 85 : 100;
  // en yakın barikat (açıya göre) + biraz rastgelelik
  let bar = W.barricades[0], bd = 1e9;
  for (const b of W.barricades) { let dd = Math.abs(a - b.ang) + rand(0, 0.5); if (dd < bd) { bd = dd; bar = b; } }
  const z = {
    mesh, bones, kind, scale: sc, hp: base * hpMul, maxHp: base * hpMul, dead: false, deadT: 0, state: 'approach', bar, t: rand(0, 10), phase: rand(0, 6), moveSpeed: 0,
    speed: brute ? 0.75 : kind === 'runner' ? rand(3.0, 3.6) + Math.min(0.6, S.round * 0.03) : rand(0.65, 0.95) + Math.min(0.5, S.round * 0.035),
    dmg: brute ? 50 : kind === 'runner' ? 22 : 30, tearT: brute ? 0.8 : kind === 'runner' ? 1.2 : 1.7, tearC: 0, flinch: 0, flinchSide: 1, atkP: 0, climbP: 0, groanT: rand(1, 4),
    lost: { head: false, armL: false, armR: false, legL: false, legR: false }, limb: { armL: 0, armR: 0, legL: 0, legR: 0 }, crawl: false, fallDir: 1, slot: null,
    var: { lean: rand(-0.08, 0.12), arm: rand(-0.25, 0.25), tilt: rand(-0.12, 0.12), headYaw: rand(-0.3, 0.3), headTilt: rand(-0.35, 0.35), limp: Math.random() < 0.3 ? rand(0.3, 0.6) : 0, oneArm: Math.random() < 0.15 },
    yaw: Math.atan2(-mesh.position.x, -mesh.position.z), stuck: 0
  };
  mesh.rotation.y = z.yaw;
  zombies.push(z);
  return z;
}
function removeZombie(z) { scene.remove(z.mesh); z.mesh.skeleton.dispose(); const i = zombies.indexOf(z); if (i >= 0) zombies.splice(i, 1); }
function addStump(z, bone, y) { const s = new THREE.Mesh(stumpGeo, stumpMat); s.position.y = y; z.bones[bone].add(s); }
function damageZombie(z, dmg, hit, dir, w) {
  if (z.dead) return;
  z.hp -= dmg; z.flinch = Math.min(1, z.flinch + (z.kind === 'brute' ? 0.25 : 0.7)); z.flinchSide = Math.random() < 0.5 ? -1 : 1;
  S.points += 10; shopDirty = true;
  sfx.flesh(hit.point, hit.part === 'head');
  // uzuv koparma
  if (hit.limb && hit.fore) {
    const key = (hit.part === 'arm' ? 'arm' : 'leg') + hit.limb; z.limb[key] += dmg;
    if (!z.lost[key] && z.limb[key] > z.maxHp * 0.45 && z.hp > 0) {
      z.lost[key] = true; const bone = (hit.part === 'arm' ? 'fArm' : 'shin') + hit.limb;
      z.bones[bone].scale.setScalar(0.001); addStump(z, hit.part === 'arm' ? 'uArm' + hit.limb : 'thigh' + hit.limb, hit.part === 'arm' ? -0.27 : -0.41);
      for (let i = 0; i < 3; i++) { const c = new THREE.Mesh(chunkGeo, chunkMat); spawnDebris(c, hit.point, new V3(rand(-1.5, 1.5), rand(1, 3), rand(-1.5, 1.5)).addScaledVector(dir, 2), 5, { splat: true, floor: 0.02 }); }
      blood.emit(hit.point, UP, 20, 2.5, 0.8, 0.8);
      if (hit.part === 'leg') { z.crawl = true; z.speed = 0.4; if (z.state === 'attack') z.state = 'chase'; }
    }
  }
  if (z.hp <= 0) killZombie(z, hit, dir, w);
}
function killZombie(z, hit, dir, w) {
  z.dead = true; z.deadT = 0; z.state = 'dead';
  const head = hit.part === 'head';
  S.kills++; S.points += z.kind === 'brute' ? 250 : 60; if (head) { S.heads++; S.points += 40; }
  // kafa patlaması
  if (head && (w.id === 'shotgun' || w.id === 'rifle' || Math.random() < 0.55)) {
    z.lost.head = true; z.bones.head.scale.setScalar(0.001); addStump(z, 'neck', 0.1);
    blood.emit(hit.point, UP, 40, 3.2, 0.9, 0.9); mist.emit(hit.point, dir, 10, 1.2, 0.6, 0.6, -0.6);
    for (let i = 0; i < 5; i++) { const c = new THREE.Mesh(chunkGeo, chunkMat); c.scale.setScalar(rand(0.5, 1.2)); spawnDebris(c, hit.point, new V3(rand(-2, 2), rand(1.5, 3.5), rand(-2, 2)).addScaledVector(dir, 2.5), 6, { splat: true, floor: 0.02 }); }
    sfx.flesh(hit.point, true);
  }
  // vurulduğu yöne göre devril
  _t.set(Math.sin(z.yaw), 0, Math.cos(z.yaw)); z.fallDir = _t.dot(dir) > 0 ? 1 : -1;
  if (z.crawl) z.fallDir = 1;
  z.startRotX = z.mesh.rotation.x; z.startY = z.mesh.position.y;
  if (z.slot) { z.slot.busy = null; z.slot = null; }
  shopDirty = true; drawWrist();
  setTimeout(() => { decal(_t.set(z.mesh.position.x + Math.sin(z.yaw) * z.fallDir * 0.8, 0.006, z.mesh.position.z + Math.cos(z.yaw) * z.fallDir * 0.8), UP, rand(0.8, 1.4), bloodMat); }, 700);
}
// Engellerden ve birbirinden kaçın
function steer(z, tx, tz, dt, speed) {
  const p = z.mesh.position; let dx = tx - p.x, dz = tz - p.z; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
  let ax = 0, az = 0;
  for (const b of W.colliders) {
    if (b.min.y > 1.5) continue;
    const cx = clamp(p.x, b.min.x, b.max.x), cz = clamp(p.z, b.min.z, b.max.z); const ox = p.x - cx, oz = p.z - cz, od = Math.hypot(ox, oz);
    if (od < 1.0) { const k = (1.0 - od) * 2.5 / (od || 0.01); ax += ox * k; az += oz * k; if (od < 0.3) { p.x = cx + ox / (od || 1) * 0.3; p.z = cz + oz / (od || 1) * 0.3; } }
  }
  for (const o of zombies) { if (o === z || o.dead) continue; const ox = p.x - o.mesh.position.x, oz = p.z - o.mesh.position.z, od = Math.hypot(ox, oz); if (od < 0.62 && od > 1e-3) { const k = (0.62 - od) * 3 / od; ax += ox * k; az += oz * k; } }
  let vx = dx + ax * 0.5, vz = dz + az * 0.5; const vl = Math.hypot(vx, vz) || 1; vx /= vl; vz /= vl;
  const step = Math.min(d, speed * dt);
  p.x += vx * step; p.z += vz * step;
  const ty = Math.atan2(vx, vz); let dy = ty - z.yaw; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI; z.yaw += dy * Math.min(1, dt * 5);
  z.mesh.rotation.y = z.yaw; z.moveSpeed = speed; return d;
}
function faceTo(z, x, zz, dt) { const ty = Math.atan2(x - z.mesh.position.x, zz - z.mesh.position.z); let dy = ty - z.yaw; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI; z.yaw += dy * Math.min(1, dt * 6); z.mesh.rotation.y = z.yaw; }
function plankCount(b) { return b.planks.filter(p => p.on).length; }
function updateZombies(dt) {
  headFrame(); const px = _head.x, pz = _head.z;
  for (let i = zombies.length - 1; i >= 0; i--) {
    const z = zombies[i]; z.t += dt; z.flinch = Math.max(0, z.flinch - dt * 3.5); z.moveSpeed = 0;
    if (z.dead) {
      z.deadT += dt; const k = Math.min(1, z.deadT / 0.75), e = k * k;
      z.mesh.rotation.x = lerp(z.startRotX, z.fallDir * Math.PI / 2 * 0.97, e); z.mesh.position.y = lerp(z.startY, 0.1 * z.scale, e);
      if (z.deadT > 9) z.mesh.position.y -= (z.deadT - 9) * 0.12;
      if (z.deadT > 11) { removeZombie(z); continue; }
      pose(z, dt); continue;
    }
    const sp = z.speed * (1 - z.flinch * 0.6);
    const pos = z.mesh.position; const b = z.bar;
    // inilti
    z.groanT -= dt; if (z.groanT < 0) { z.groanT = z.kind === 'runner' ? rand(1.2, 3) : rand(2.5, 6); sfx.groan(_t.set(pos.x, 1.6 * z.scale, pos.z), z.kind); }
    if (z.crawl) { z.mesh.rotation.x = Math.PI / 2 * 0.9; pos.y = 0.13 * z.scale; }
    if (z.state === 'approach') {
      if (plankCount(b) > 0) {
        // sökme yeri: barikat başına 2 yuva, dolunsa bekleme
        if (!z.slot) { const slots = b.slots || (b.slots = [{ off: -0.35, busy: null }, { off: 0.35, busy: null }]); const free = slots.find(s => !s.busy); if (free) { free.busy = z; z.slot = free; } }
        const tan = _t2.set(-b.dir.z, 0, b.dir.x);
        const tgt = _t3.copy(b.outside); if (z.slot) tgt.addScaledVector(tan, z.slot.off); else tgt.addScaledVector(b.dir, 1.2).addScaledVector(tan, Math.sin(z.t * 0.3 + i) * 0.9);
        const d = steer(z, tgt.x, tgt.z, dt, sp);
        if (d < 0.25 && z.slot) { z.state = 'tear'; z.tearC = 0; }
        else if (d < 0.4) { z.moveSpeed = 0; faceTo(z, b.center.x, b.center.z, dt); }
      } else {
        const d = steer(z, b.outside.x, b.outside.z, dt, sp);
        if (d < 0.35) { z.state = 'climb'; z.climbP = 0; z.climbFrom = pos.clone(); if (z.slot) { z.slot.busy = null; z.slot = null; } }
      }
    } else if (z.state === 'tear') {
      faceTo(z, b.center.x, b.center.z, dt);
      // pencereden uzanıp oyuncuya vurabilir
      const dp = Math.hypot(px - pos.x, pz - pos.z);
      if (dp < 1.35 && z.atkP === 0 && Math.random() < dt * 0.8) { z.state = 'attack'; z.atkP = 0; z.atkFrom = 'tear'; continue; }
      if (plankCount(b) === 0) { z.state = 'approach'; if (z.slot) { z.slot.busy = null; z.slot = null; } continue; }
      z.tearC += dt; if (z.tearC > z.tearT) { z.tearC = 0; tearPlank(b, z); }
    } else if (z.state === 'climb') {
      z.climbP += dt / (z.crawl ? 1.8 : z.kind === 'runner' ? 0.7 : 1.1);
      const k = Math.min(1, z.climbP); pos.x = lerp(z.climbFrom.x, b.inside.x, k); pos.z = lerp(z.climbFrom.z, b.inside.z, k);
      faceTo(z, b.inside.x, b.inside.z, dt); if (k >= 1) z.state = 'chase';
    } else if (z.state === 'chase') {
      const d = steer(z, px, pz, dt, sp);
      const r = Math.hypot(pos.x, pos.z); if (r > ZONE.inner) { pos.x *= ZONE.inner / r; pos.z *= ZONE.inner / r; }
      if (d < (z.crawl ? 0.7 : z.kind === 'brute' ? 1.0 : 0.85)) { z.state = 'attack'; z.atkP = 0; z.atkFrom = 'chase'; }
    } else if (z.state === 'attack') {
      faceTo(z, px, pz, dt);
      const prev = z.atkP; z.atkP += dt / (z.kind === 'runner' ? 0.75 : z.kind === 'brute' ? 1.3 : 1.05);
      if (prev < 0.62 && z.atkP >= 0.62) {
        sfx.swipe(_t.set(pos.x, 1.3, pos.z));
        const dp = Math.hypot(px - pos.x, pz - pos.z);
        if (dp < (z.atkFrom === 'tear' ? 1.5 : 1.2) * (z.kind === 'brute' ? 1.2 : 1)) hurt(z.dmg * (z.lost.armL || z.lost.armR ? 0.7 : 1), pos);
      }
      if (z.atkP >= 1) { z.atkP = 0; z.state = z.atkFrom === 'tear' && plankCount(b) > 0 ? 'tear' : z.atkFrom === 'tear' ? 'approach' : 'chase'; }
    }
    if (z.moveSpeed > 0) z.phase += dt * z.moveSpeed * (z.kind === 'runner' ? 2.4 : 3.4) / z.scale;
    pose(z, dt);
  }
}
function tearPlank(b, z) {
  for (let k = b.planks.length - 1; k >= 0; k--) {
    const p = b.planks[k]; if (!p.on) continue;
    p.on = false; p.fly = { t: 0, v: new V3(b.dir.x * rand(1.5, 2.5), rand(1.5, 2.5), b.dir.z * rand(1.5, 2.5)), spin: rand(-6, 6) };
    _t.copy(b.center); _t.y = p.rest.y; sfx.plankBreak(_t); dust.emit(_t, b.dir, 6, 1.2, 0.8, 0.8, -1);
    break;
  }
}
function updatePlanks(dt) {
  for (const b of W.barricades) for (const p of b.planks) {
    if (p.fly) {
      p.fly.t += dt; const m = p.mesh; p.fly.v.y -= 9.8 * dt;
      // grup uzayına çevir: grup -ang döndürülmüş; dünya hızını yerel eksene dönüştür
      const lv = _t.copy(p.fly.v).applyAxisAngle(UP, b.ang);
      m.position.addScaledVector(lv, dt); m.rotation.z += p.fly.spin * dt; m.rotation.x += p.fly.spin * 0.5 * dt;
      if (m.position.y < 0.03) { m.position.y = 0.03; p.fly.v.multiplyScalar(0.3); p.fly.v.y = Math.abs(p.fly.v.y) * 0.2; p.fly.spin *= 0.3; }
      if (p.fly.t > 2.2 && p.on === false) { m.visible = false; }
    }
    if (p.snap > 0) { p.snap -= dt * 4; p.mesh.position.z = p.rest.z - Math.max(0, p.snap) * 0.25; }
  }
}
function repairPlank(b) {
  const p = b.planks.find(x => !x.on); if (!p) return false;
  p.on = true; p.fly = null; p.mesh.visible = true; p.mesh.position.set(0, p.rest.y, p.rest.z - 0.25); p.mesh.rotation.set(0, 0, p.rest.rz); p.snap = 1;
  _t.copy(b.center); _t.y = p.rest.y; sfx.hammer(_t); buzz(oSide(), 0.4, 40); buzz(wSide(), 0.2, 30);
  if (S.repairs < 30) { S.points += 10; S.repairs++; } shopDirty = true; return true;
}
function resetPlanks() { for (const b of W.barricades) { b.slots = null; for (const p of b.planks) { p.on = true; p.fly = null; p.mesh.visible = true; p.mesh.position.set(0, p.rest.y, p.rest.z); p.mesh.rotation.set(0, 0, p.rest.rz); } } }

// ================= oyuncu hasarı =================
function hurt(dmg, from) {
  if (S.state !== 'round') return;
  S.hp -= dmg; S.regenT = 4.5; S.hurtFx = Math.min(1, S.hurtFx + dmg / 45);
  sfx.hurt(); buzz('L', 0.9, 120); buzz('R', 0.9, 120);
  if (!isXR()) { desk.kickP += 0.05; desk.yaw += (Math.random() - 0.5) * 0.08; }
  if (S.hp <= 0) gameOver();
  drawWrist();
}
const vign = new THREE.Mesh(new THREE.SphereGeometry(0.35, 16, 12), new THREE.ShaderMaterial({ side: THREE.BackSide, transparent: true, depthTest: false, depthWrite: false, uniforms: { a: { value: 0 }, low: { value: 0 } },
  vertexShader: 'varying vec3 v; void main(){ v=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: 'varying vec3 v; uniform float a, low; void main(){ vec3 n=normalize(v); float edge=smoothstep(-0.7,-0.25,n.z)*0.9+0.1; float k=clamp(a+low*0.5,0.,1.)*edge; gl_FragColor=vec4(0.45,0.0,0.0,k*0.85); }' }));
vign.renderOrder = 30; vign.frustumCulled = false; camera.add(vign);

// ================= round akışı =================
function startGame() {
  for (const z of [...zombies]) removeZombie(z);
  for (const d of debris) scene.remove(d.mesh); debris.length = 0; for (const m of decals) m.visible = false;
  for (const w of weapons) scene.remove(w.model.group);
  dropHeld(false); twoHand = false;
  weapons = [makeWeapon('pistol')]; cur = 0;
  Object.assign(S, { state: 'break', paused: false, round: 0, points: 500, kills: 0, heads: 0, shots: 0, hits: 0, hp: 100, maxHp: 100, regenT: 0, breakT: 10, toSpawn: 0, repairs: 0, overT: 0, hurtFx: 0, vest: false });
  resetPlanks(); placeMenu3d(false);
  rig.position.set(0, 0, 0);
  showBanner('SON MEVZİ', 'Tezgâhtan silah alabilirsin. İlk dalga geliyor.', 4, '#e8d6b0');
  shopDirty = true; drawWrist();
}
function nextRound() {
  S.round++; S.state = 'round'; S.repairs = 0;
  const r = S.round, n = Math.min(6 + r * 3, 64);
  const kinds = [];
  const runners = r < 3 ? 0 : Math.round(n * Math.min(0.45, (r - 2) * 0.08));
  const brutes = r < 5 ? 0 : Math.floor((r - 3) / 2);
  for (let i = 0; i < n; i++) kinds.push(i < runners ? 'runner' : 'walker');
  for (let i = 0; i < brutes; i++) kinds.splice(Math.floor(rand(n * 0.3, kinds.length)), 0, 'brute');
  for (let i = kinds.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [kinds[i], kinds[j]] = [kinds[j], kinds[i]]; }
  S.roundKinds = kinds; S.toSpawn = kinds.length; S.spawnT = 2.5;
  showBanner('ROUND ' + r, r === 1 ? 'Barikatları tut. Kafaya nişan al.' : brutes && r % 2 === 1 ? 'İri olanlar da geliyor.' : runners && r === 3 ? 'Bu gece koşanlar var.' : 'Geliyorlar.');
  sfx.roundStart(); shopDirty = true; drawWrist();
}
function endRound() {
  S.state = 'break'; S.breakT = 22; const bonus = 50 * S.round; S.points += bonus;
  showBanner('ROUND ' + S.round + ' TEMİZ', `+${bonus} puan · tezgâha uğra`, 3.4, '#e8c070');
  sfx.roundEnd(); shopDirty = true;
  if (S.round > best.round) { best = { round: S.round, kills: S.kills }; store.set('sm_best', best); }
}
function gameOver() {
  S.state = 'over'; S.hp = 0; S.overT = 0; sfx.gameOver(); dropHeld(); twoHand = false;
  if (S.round > best.round || (S.round === best.round && S.kills > best.kills)) { best = { round: S.round, kills: S.kills }; store.set('sm_best', best); }
  showBanner('ÖLDÜN', `Round ${S.round} · ${S.kills} zombi`, 4, '#c01810');
}
function updateRound(dt) {
  if (S.state === 'break') {
    S.breakT -= dt; if (S.breakT <= 0) nextRound();
    if ((S.breakT * 4 | 0) !== ((S.breakT + dt) * 4 | 0)) { shopDirty = true; }
  } else if (S.state === 'round') {
    const alive = zombies.filter(z => !z.dead).length, maxA = cfg.perf ? 10 : 14;
    S.spawnT -= dt;
    if (S.toSpawn > 0 && S.spawnT <= 0 && alive < maxA) { spawnZombie(S.roundKinds[S.roundKinds.length - S.toSpawn]); S.toSpawn--; S.spawnT = Math.max(0.5, rand(1.2, 2.6) - S.round * 0.06); shopDirty = true; }
    if (S.toSpawn === 0 && alive === 0) endRound();
    // can yenilenmesi
    S.regenT -= dt; if (S.regenT <= 0 && S.hp < S.maxHp) { S.hp = Math.min(S.maxHp, S.hp + 18 * dt); if ((S.time * 2 | 0) !== ((S.time - dt) * 2 | 0)) drawWrist(); }
  } else if (S.state === 'over') {
    S.overT += dt;
    if (S.overT > 3 && !menu3d.mesh.visible && isXR()) { drawMenu3d('over'); placeMenu3d(true); }
    if (S.overT > 3 && !isXR() && $('menu').classList.contains('hide')) showHtmlMenu();
  }
  // düşük can kalp atışı
  if (S.state === 'round' && S.hp < S.maxHp * 0.35) { S.hbT = (S.hbT || 0) - dt; if (S.hbT < 0) { S.hbT = 0.9; sfx.heartbeat(); } }
}

// ================= mağaza =================
function shopAction(id) {
  if (!id) return;
  if (id === 'ready') { if (S.state === 'break') { S.breakT = 0.01; sfx.ui(true); } return; }
  const pay = c => { if (S.points < c) { sfx.ui(false); return false; } S.points -= c; return true; };
  if (id.startsWith('buy_')) {
    const gid = id.slice(4), sp = GUNS[gid]; if (weapons[1] && weapons[1].id === gid) return;
    if (!pay(sp.price)) return;
    if (weapons[1]) { scene.remove(weapons[1].model.group); }
    if (held.kind) dropHeld(false);
    weapons[1] = makeWeapon(gid); cur = 1; twoHand = false; sfx.buy(); showBanner(sp.name, 'Elinde. Uzun silahı omzuna götürüp yan tuşla geri alırsın.', 2.6, '#e8c070');
  } else if (id === 'ammo') { const w = weapons[1]; if (!w || !pay(w.spec.ammoPrice)) return; w.reserve = w.spec.reserve; drawCounter(w); sfx.buy(); }
  else if (id === 'vest') { if (S.vest || !pay(1500)) return; S.vest = true; S.maxHp = 150; S.hp = Math.min(150, S.hp + 50); sfx.buy(); }
  else if (id.startsWith('up_')) {
    const k = id.slice(3), w = curW(), u = UPG[k]; if (!w || w.lv[k] >= u.cost.length) return;
    if (!pay(u.cost[w.lv[k]])) return; w.lv[k]++; sfx.upgrade(); drawCounter(w);
    buzz(wSide(), 0.6, 200);
  }
  shopDirty = true; drawWrist();
}
function menuAction(id) {
  if (!id) return; sfx.ui(true);
  if (id === 'start' || id === 'restart') startGame();
  else if (id === 'resume') { S.paused = false; placeMenu3d(false); }
  else if (id === 'exit') { if (menuMode === 'pause') { S.paused = false; S.state = 'menu'; drawMenu3d('lobby'); placeMenu3d(true); } else { try { renderer.xr.getSession().end(); } catch (e) {} } }
  else if (id === 'easy') { cfg.easy = !cfg.easy; saveCfg(); drawMenu3d(menuMode); syncHtml(); }
  else if (id === 'sound') { cfg.sound = !cfg.sound; sfx.setOn(cfg.sound); saveCfg(); drawMenu3d(menuMode); syncHtml(); }
}
function switchWeapon(i) {
  if (i === cur || !weapons[i]) return; if (held.kind) dropHeld(false);
  cur = i; twoHand = false; desk.reloadStep = null; desk.reloadT = 0; sfx.clack(muzzleW, 0.6, 0.4); buzz(wSide(), 0.3, 40); shopDirty = true;
}

// ================= VR girdi =================
const rayer = new THREE.Raycaster();
function panelUnderRay(c) {
  const targets = [];
  if (menu3d.mesh.visible) targets.push(menu3d); else if (S.state !== 'menu') targets.push(shop);
  c.ray.getWorldPosition(_t); _t2.set(0, 0, -1).applyQuaternion(c.quat);
  rayer.set(_t, _t2); rayer.far = 4.5;
  for (const p of targets) { const h = rayer.intersectObject(p.mesh, false)[0]; if (h) return { panel: p, hit: h, btn: p.pick(h.uv) }; }
  return null;
}
function pressed(c, i) { const gp = c.src && c.src.gamepad; return !!(gp && gp.buttons[i] && gp.buttons[i].pressed); }
function handleXRInput(dt) {
  const w = curW(); const wc = handCtrl(wSide()), oc = handCtrl(oSide());
  headFrame();
  let shopHover = null, menuHover = null;
  for (const c of ctrls) {
    if (!c.src || !c.src.gamepad) { c.laser.visible = false; c.dot.visible = false; continue; }
    ctrlPose(c);
    const now = c.src.gamepad.buttons.map(b => b.pressed);
    const down = i => now[i] && !c.btn[i], up = i => !now[i] && c.btn[i];
    const isW = c === wc;
    const ph = (c === oc || !twoHand) ? panelUnderRay(c) : null;
    // lazer: menü her zaman; mağaza yalnızca nişanlanınca ve silah elinde değilse öbür el, ya da silah eli yakındaysa
    const showLaser = ph && (ph.panel === menu3d || (ph.hit.distance < 3.2));
    c.laser.visible = !!showLaser; c.dot.visible = !!showLaser;
    if (showLaser) { c.laser.scale.z = ph.hit.distance; c.dot.position.copy(ph.hit.point); if (ph.panel === shop) shopHover = ph.btn ? ph.btn.id : shopHover; else menuHover = ph.btn ? ph.btn.id : menuHover; }
    if (down(0)) {
      if (showLaser && ph.btn && ph.btn.enabled) { (ph.panel === shop ? shopAction : menuAction)(ph.btn.id); buzz(c.src.handedness === 'left' ? 'L' : 'R', 0.3, 20); }
      else if (isW && S.state !== 'menu' && !S.paused && !menu3d.mesh.visible) { fire(w); c.autoHeld = true; }
    }
    if (isW && now[0] && w && w.spec.auto && !showLaser && S.state !== 'menu' && !S.paused && c.autoHeld) fire(w);
    if (up(0)) c.autoHeld = false;
    if (S.state === 'menu' || S.state === 'over' || S.paused || menu3d.mesh.visible) { c.btn = now; continue; }
    if (isW && w) {
      // A/X: şarjör çıkar (kolay dolumda otomatik doldur)
      if (down(4)) { if (cfg.easy) autoReload(w); else if (w.spec.reload === 'mag') ejectMag(w); }
      // B/Y: sürgü bırak / pompala
      if (down(5)) slideRelease(w);
      // çubuğa bas: silah değiştir
      if (down(3) && weapons.length > 1) switchWeapon(cur === 0 ? 1 : 0);
      // yan tuş: belde tabanca, omuz arkasında uzun silah
      if (down(1)) {
        const rel = _t.copy(c.pos).sub(_head), fwd = rel.dot(_hf), hor = Math.hypot(rel.x, rel.z);
        if (rel.y < -0.45 && hor < 0.5 && cur !== 0) switchWeapon(0);
        else if (rel.y > -0.25 && fwd < 0.05 && hor < 0.4 && weapons[1] && cur !== 1) switchWeapon(1);
      }
    }
    if (c === oc && w) {
      const gripDown = down(1), gripUp = up(1), gripNow = now[1];
      const G = w.model.group;
      if (gripDown) {
        const fore = _t.copy(w.model.pts.fore).applyMatrix4(G.matrixWorld), rack = _t2.copy(w.model.pts.rack).applyMatrix4(G.matrixWorld);
        const rel = _t3.copy(c.pos).sub(_head), hor = Math.hypot(rel.x, rel.z);
        let nearBar = null; for (const b of W.barricades) { _q.set(0, 0, 0, 1); const bc = new V3(b.center.x, 0.75, b.center.z); if (c.pos.distanceTo(bc) < 0.85 && plankCount(b) < b.planks.length) nearBar = b; }
        if (w.id !== 'shotgun' && c.pos.distanceTo(rack) < 0.08 && w.spec.reload === 'mag') { rackHold = { start: c.pos.clone(), done: false }; }
        else if (c.pos.distanceTo(fore) < (w.id === 'pistol' ? 0.12 : 0.16)) { twoHand = true; if (w.id === 'shotgun') pumpHold = { last: 0, back: false }; buzz(oSide(), 0.25, 20); }
        else if (rel.y < -0.32 && hor < 0.5 && !held.kind) takeFromBelt(w);
        else if (nearBar) repairHold = { b: nearBar, t: 0 };
      }
      if (gripNow && rackHold && !rackHold.done) {
        const back = _t.copy(c.pos).sub(rackHold.start).dot(_t2.set(0, 0, 1).applyQuaternion(G.quaternion));
        w.slideBack = clamp(back / 0.05, 0, 1);
        if (back > 0.045) { rackHold.done = true; rackSlide(w); }
      }
      if (gripNow && pumpHold && twoHand && w.id === 'shotgun') {
        // pompa: el silah ekseni boyunca geri-ileri
        const fore0 = _t.copy(w.model.pts.fore); fore0.z = -0.38; fore0.applyMatrix4(G.matrixWorld);
        const along = _t2.copy(c.pos).sub(fore0).dot(_t3.set(0, 0, 1).applyQuaternion(G.quaternion));
        w.pumpOff = clamp(along, 0, 0.085);
        if (along > 0.065 && !pumpHold.back) { pumpHold.back = true; sfx.pump(muzzleW, true); buzz(oSide(), 0.3, 20); if (w.chamber || w.needsPump) { ejectCasing(w, true); w.chamber = false; w.needsPump = false; w.pumpEjected = true; } }
        if (along < 0.02 && pumpHold.back) { pumpHold.back = false; sfx.pump(muzzleW, false); buzz(oSide(), 0.3, 20); if (!w.chamber && w.mag > 0) { w.mag--; w.chamber = true; } drawCounter(w); }
      }
      if (gripNow && repairHold) {
        repairHold.t += dt; if ((repairHold.t * 10 | 0) % 3 === 0) buzz(oSide(), 0.08, 10);
        const bc = new V3(repairHold.b.center.x, 0.75, repairHold.b.center.z);
        if (c.pos.distanceTo(bc) > 1.0) repairHold = null;
        else if (repairHold.t > 0.85) { repairHold.t = 0; if (!repairPlank(repairHold.b)) repairHold = null; }
      }
      if (gripUp) {
        if (rackHold) { rackHold = null; }
        if (twoHand) { twoHand = false; pumpHold = null; w.pumpOff = 0; }
        repairHold = null;
        if (held.kind) dropHeld(true);
      }
      // takma: eldeki şarjör/kovan silahın ağzına yaklaşınca
      if (held.kind && held.mesh) {
        const port = _t.copy(w.model.pts.magwell).applyMatrix4(G.matrixWorld);
        if (held.mesh.position.distanceTo(port) < 0.1 && held.wid === w.id) {
          if (held.kind === 'mag' && !w.magIn) { insertMag(w, held.rounds); scene.remove(held.mesh); held.kind = null; held.mesh = null; held.rounds = 0; }
          else if (held.kind === 'shell' && w.mag < cap(w)) { insertShell(w); scene.remove(held.mesh); held.kind = null; held.mesh = null; held.rounds = 0; }
        }
      }
      // X: fener, Y: duraklat
      if (down(4)) { torchOn = !torchOn; sfx.clack(c.pos, 1.6, 0.25); }
      if (down(5)) { S.paused = true; drawMenu3d('pause'); placeMenu3d(true); }
    }
    c.btn = now;
  }
  // hareket: öbür el çubuğu yürü, silah eli çubuğu dön
  if (oc && oc.src.gamepad && !S.paused && S.state !== 'over') {
    const ax = oc.src.gamepad.axes, mx = ax[2] || 0, my = ax[3] || 0;
    if (Math.hypot(mx, my) > 0.2) { const sp = 1.6 * dt; rig.position.addScaledVector(_hf, -my * sp).addScaledVector(_hr, mx * sp); }
  }
  if (wc && wc.src.gamepad) {
    const ax = wc.src.gamepad.axes, tx = ax[2] || 0;
    if (Math.abs(tx) > 0.7 && !wc.turned) { wc.turned = true; snapTurn(tx > 0 ? -Math.PI / 6 : Math.PI / 6); }
    if (Math.abs(tx) < 0.3) wc.turned = false;
  }
  // yakın ipucu: tezgâh/menü fareyle değil lazerle
  if (shop.hover !== shopHover) { shop.hover = shopHover; shopDirty = true; }
  if (menu3d.hover !== menuHover) { menu3d.hover = menuHover; if (menuMode) drawMenu3d(menuMode); }
}
function snapTurn(a) { headFrame(); const hx = _head.x, hz = _head.z; rig.rotateY(a); rig.updateMatrixWorld(true); headFrame(); rig.position.x += hx - _head.x; rig.position.z += hz - _head.z; }
function confinePlayer() {
  headFrame(); const r = Math.hypot(_head.x, _head.z), lim = ZONE.inner - 0.2;
  if (r > lim) { const k = (r - lim) / r; rig.position.x -= _head.x * k; rig.position.z -= _head.z * k; }
  // tezgâhın içinden geçme
  if (_head.z > 1.95 && Math.abs(_head.x) < 0.9) rig.position.z -= _head.z - 1.95;
}

// ================= masaüstü girdi =================
addEventListener('keydown', e => {
  desk.keys[e.code] = true; if (isXR()) return;
  if (S.state === 'menu') return; const w = curW();
  if (e.code === 'KeyR' && w) autoReload(w);
  if (e.code === 'Digit1') switchWeapon(0); if (e.code === 'Digit2') switchWeapon(1);
  if (e.code === 'KeyQ' && weapons.length > 1) switchWeapon(cur === 0 ? 1 : 0);
  if (e.code === 'KeyT') torchOn = !torchOn;
  if (e.code === 'KeyE') { const h = deskPanelHit(); if (h && h.btn && h.btn.enabled) shopAction(h.btn.id); }
  if (e.code === 'Enter' && S.state === 'break') shopAction('ready');
  if (e.code === 'KeyP' && desk.noLock && S.state !== 'over') { S.paused = true; showHtmlMenu(); }
});
addEventListener('keyup', e => { desk.keys[e.code] = false; });
const cvs = renderer.domElement;
cvs.addEventListener('mousedown', e => {
  if (isXR() || S.state === 'menu') return;
  if (!desk.locked && !desk.noLock) { try { const r = cvs.requestPointerLock(); if (r && r.catch) r.catch(() => { desk.noLock = true; }); } catch (er) { desk.noLock = true; } return; }
  if (e.button === 0) { const h = deskPanelHit(); if (h && h.btn) { if (h.btn.enabled) shopAction(h.btn.id); return; } desk.fire = true; if (curW()) { if (desk.reloadStep === 'shell') { desk.reloadStep = null; desk.reloadT = 0; if (!curW().chamber) doPump(curW()); } fire(curW()); } }
  if (e.button === 2) desk.adsHeld = true;
});
addEventListener('mouseup', e => { if (e.button === 0) desk.fire = false; if (e.button === 2) desk.adsHeld = false; });
cvs.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('pointerlockerror', () => { desk.noLock = true; });
addEventListener('mousemove', e => { if ((!desk.locked && !(desk.noLock && S.state !== 'menu' && !S.paused)) || isXR()) return; desk.yaw -= e.movementX * 0.0022; desk.pitch = clamp(desk.pitch - e.movementY * 0.0022, -1.35, 1.35); });
document.addEventListener('pointerlockchange', () => {
  desk.locked = document.pointerLockElement === cvs;
  if (!desk.locked && !isXR() && S.state !== 'menu' && S.state !== 'over' && !window.__noPause) { S.paused = true; showHtmlMenu(); }
});
function deskPanelHit() {
  rayer.setFromCamera(new THREE.Vector2(0, 0), camera); rayer.far = 3.6;
  const h = rayer.intersectObject(shop.mesh, false)[0]; if (!h) return null; return { hit: h, btn: shop.pick(h.uv) };
}
function updateDesktop(dt) {
  const w = curW();
  desk.ads = lerp(desk.ads, desk.adsHeld ? 1 : 0, Math.min(1, dt * 12));
  camera.fov = lerp(75, 58, desk.ads); camera.updateProjectionMatrix();
  // sekme toparlanması
  const kick = desk.kickP; desk.kickP = lerp(desk.kickP, 0, Math.min(1, dt * 9)); desk.pitch = clamp(desk.pitch + (kick - desk.kickP) * 0 + kick * dt * 22 * 0, -1.35, 1.35);
  camera.rotation.set(desk.pitch + desk.kickP, desk.yaw, 0, 'YXZ');
  if (!S.paused && S.state !== 'over') {
    const f = (desk.keys.KeyW ? 1 : 0) - (desk.keys.KeyS ? 1 : 0), s = (desk.keys.KeyD ? 1 : 0) - (desk.keys.KeyA ? 1 : 0);
    if (f || s) { const sp = (desk.keys.ShiftLeft ? 2.6 : 1.7) * dt; rig.position.x += (-Math.sin(desk.yaw) * f + Math.cos(desk.yaw) * s) * sp; rig.position.z += (-Math.cos(desk.yaw) * f - Math.sin(desk.yaw) * s) * sp; desk.bob += dt * 9; }
    if (desk.fire && w && w.spec.auto) fire(w);
    // tamir: F basılı, barikata yakın
    if (desk.keys.KeyF) {
      headFrame(); let nb = null; for (const b of W.barricades) if (Math.hypot(_head.x - b.center.x, _head.z - b.center.z) < 1.7 && plankCount(b) < b.planks.length) nb = b;
      if (nb) { desk.repT = (desk.repT || 0) + dt; if (desk.repT > 0.9) { desk.repT = 0; repairPlank(nb); } } else desk.repT = 0;
    } else desk.repT = 0;
  }
  // ipucu
  const h = deskPanelHit();
  const id = h && h.btn ? h.btn.id : null; if (shop.hover !== id) { shop.hover = id; shopDirty = true; }
}

// ================= HTML göstergesi (masaüstü) =================
function updateHud() {
  const hud = $('hud'); if (isXR() || S.state === 'menu') { hud.hidden = true; return; } hud.hidden = false;
  const w = curW(); if (!w) return;
  const ammo = w.id === 'shotgun' ? w.mag + (w.chamber ? 1 : 0) : (w.magIn ? w.mag : 0) + (w.chamber ? 1 : 0);
  $('hRound').textContent = S.round || '–';
  $('hPts').textContent = S.points;
  $('hHp').style.width = (S.hp / S.maxHp * 100).toFixed(1) + '%';
  $('hHp').style.background = S.hp / S.maxHp > 0.5 ? '#6fd36a' : S.hp / S.maxHp > 0.25 ? '#f0b040' : '#ff4a3a';
  $('hGun').textContent = w.spec.name;
  $('hAmmo').textContent = ammo + ' / ' + (w.reserve === Infinity ? '∞' : w.reserve);
  $('hAmmo').className = ammo <= Math.max(2, cap(w) * 0.25) ? 'low' : '';
  let tip = '';
  if (desk.reloadStep) tip = 'Dolduruluyor…';
  else if (!w.chamber && (w.id !== 'shotgun' ? (!w.magIn || w.mag === 0) : w.mag === 0)) tip = (w.reserve > 0 ? 'R: doldur' : 'Cephane bitti · tezgâhtan al ya da 1: tabanca');
  const sh = deskPanelHit(); if (sh) tip = sh.btn ? (sh.btn.enabled ? 'Tıkla ya da E: ' + (sh.btn.id.startsWith('up_') ? 'yükselt' : sh.btn.id === 'ready' ? 'round\'u başlat' : 'satın al') : 'Yetersiz puan') : 'Tezgâh';
  headFrame(); for (const b of W.barricades) if (Math.hypot(_head.x - b.center.x, _head.z - b.center.z) < 1.7 && plankCount(b) < b.planks.length) tip = 'F basılı tut: barikatı onar';
  if (S.state === 'break') tip = tip || `Round ${S.round + 1}: ${Math.ceil(S.breakT)} sn · Enter: hemen başlat`;
  $('hTip').textContent = tip;
  $('hLeft').textContent = S.state === 'round' ? 'Kalan: ' + zombiesLeft() : '';
  $('cross').style.opacity = desk.ads > 0.6 ? 0 : 1;
}

// ================= ana döngü =================
const clock = new THREE.Clock(); let last = 0;
const _lp = new V3(), _lf = new V3(), _lu = new V3();
function frame(tms, xrFrame) {
  let dt = Math.min(0.05, clock.getDelta()); if (window.__fixedDt) dt = window.__fixedDt;
  if (window.__hold) return;
  update(dt);
  renderer.render(scene, camera);
}
function update(dt) {
  S.time += dt;
  const xr = isXR();
  if (!S.paused) {
    if (xr) handleXRInput(dt); else updateDesktop(dt);
    if (S.state !== 'menu' && S.state !== 'over') confinePlayer();
    updateHands(dt);
    updateAutoReload(dt);
    if (S.state === 'round' || S.state === 'break' || S.state === 'over') { updateRound(dt); updateZombies(dt); }
    updatePlanks(dt); updateDebris(dt);
    blood.update(dt); mist.update(dt); sparks.update(dt); dust.update(dt); smoke.update(dt);
    for (const t of tracers) if (t.life > 0) { t.life -= dt; if (t.life <= 0) t.m.visible = false; }
  } else if (xr) handleXRInput(dt);
  for (const u of W.updaters) u(dt);
  if (flashT > 0) { flashT -= dt; if (flashT <= 0) flash.visible = false; }
  mLight.intensity *= Math.exp(-dt * 60);
  // afiş
  if (bannerT > 0) { bannerT -= dt; banner.mat.opacity = Math.min(1, Math.min(bannerT, 0.5) * 2, (3.4 - bannerT) * 3); if (bannerT <= 0) banner.mesh.visible = false; }
  // hasar perdesi
  S.hurtFx = Math.max(0, S.hurtFx - dt * 0.9); vign.material.uniforms.a.value = S.hurtFx; vign.material.uniforms.low.value = S.state === 'round' ? clamp(1 - S.hp / (S.maxHp * 0.4), 0, 1) : S.state === 'over' ? 1.4 : 0;
  if (shopDirty) drawShop();
  if ((S.time * 4 | 0) !== ((S.time - dt) * 4 | 0)) drawWrist();
  // ses dinleyicisi
  headFrame(); _lu.set(0, 1, 0).applyQuaternion(_hq); _lf.set(0, 0, -1).applyQuaternion(_hq); sfx.listen(_head, _lf, _lu); sfx.tick(dt);
  updateHud();
  // menüde sahne yavaşça dönsün
  if (!xr && S.state === 'menu') { desk.yaw += dt * 0.05; camera.rotation.set(-0.05, desk.yaw, 0, 'YXZ'); }
}
function sim(sec, step = 1 / 30) { for (let t = 0; t < sec; t += step) { update(step); scene.updateMatrixWorld(); } }
renderer.setAnimationLoop(frame);
addEventListener('resize', () => { if (isXR()) return; camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

// ================= HTML menü =================
function syncHtml() { $('optEasy').checked = cfg.easy; $('optSound').checked = cfg.sound; $('optLefty').checked = cfg.lefty; $('optPerf').checked = cfg.perf; $('best').textContent = best.round ? `En iyi: round ${best.round} · ${best.kills} zombi` : ''; }
function readHtml() { cfg.easy = $('optEasy').checked; cfg.sound = $('optSound').checked; cfg.lefty = $('optLefty').checked; const perf = $('optPerf').checked; if (perf !== cfg.perf) { cfg.perf = perf; saveCfg(); location.reload(); return; } sfx.setOn(cfg.sound); saveCfg(); }
document.querySelectorAll('#menu input').forEach(el => el.addEventListener('change', readHtml));
function showHtmlMenu() {
  $('menu').classList.remove('hide'); $('deskhelp').hidden = true;
  const over = S.state === 'over', paused = S.paused && S.state !== 'menu';
  $('flat').textContent = paused ? 'Devam et' : over ? 'Tekrar oyna' : 'Ekranda oyna';
  $('status').textContent = over ? `Mevzi düştü. Round ${S.round}, ${S.kills} zombi, ${S.heads} kafadan vuruş.` : paused ? 'Duraklatıldı.' : '';
  syncHtml();
}
$('flat').addEventListener('click', () => {
  readHtml(); sfx.init();
  $('menu').classList.add('hide'); $('deskhelp').hidden = false;
  if (S.paused && S.state !== 'menu' && S.state !== 'over') S.paused = false; else startGame();
  try { const r = cvs.requestPointerLock(); if (r && r.catch) r.catch(() => { desk.noLock = true; }); } catch (e) { desk.noLock = true; }
});
async function checkXR() {
  const info = $('xrinfo'), btn = $('vr');
  let inFrame = false; try { inFrame = window.self !== window.top; } catch (e) { inFrame = true; }
  const fp = document.featurePolicy || document.permissionsPolicy; let policyOk = true;
  try { if (fp && fp.allowsFeature) policyOk = fp.allowsFeature('xr-spatial-tracking'); } catch (e) {}
  const showNewTab = () => { const a = $('newtab'); try { a.href = window.location.href; a.hidden = false; } catch (e) {} };
  if (!window.isSecureContext) { info.textContent = 'VR için sayfa güvenli (https) bağlantıda açılmalı.'; info.className = 'bad'; return; }
  if (!navigator.xr) { info.textContent = 'Bu tarayıcıda WebXR yok. Quest 3 tarayıcısında aç ya da burada fare ve klavyeyle dene.'; info.className = 'bad'; return; }
  if (!policyOk) { info.textContent = 'VR bu pencerede engelli (sayfa bir çerçevenin içinde). "Yeni sekmede aç" ile dene.'; info.className = 'bad'; showNewTab(); return; }
  let ok = false;
  try { ok = await navigator.xr.isSessionSupported('immersive-vr'); } catch (e) { info.textContent = 'VR izni bu pencerede verilmedi. "Yeni sekmede aç" ile dene.'; info.className = 'bad'; showNewTab(); return; }
  if (ok) { btn.disabled = false; info.textContent = 'VR hazır. Gözlükteyken "VR\'da oyna"ya bas.'; info.className = ''; }
  else { info.textContent = 'Bu cihazda VR gözlük bulunamadı. Quest 3 tarayıcısında aç ya da burada dene.'; info.className = 'bad'; if (inFrame) showNewTab(); }
}
$('vr').addEventListener('click', async () => {
  readHtml(); sfx.init();
  try {
    const session = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor'] });
    await renderer.xr.setSession(session);
    session.addEventListener('end', () => {
      camera.position.set(0, 1.65, 0); camera.rotation.set(0, 0, 0); rig.rotation.set(0, 0, 0);
      camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
      S.state = 'menu'; S.paused = false; placeMenu3d(false); dropHeld(false);
      for (const z of [...zombies]) removeZombie(z); showHtmlMenu();
    });
    $('menu').classList.add('hide'); $('deskhelp').hidden = true;
    S.state = 'menu'; rig.position.set(0, 0, 0);
    setTimeout(() => { drawMenu3d('lobby'); placeMenu3d(true); }, 400);
  } catch (e) { $('xrinfo').textContent = 'VR başlatılamadı: ' + (e && e.message ? e.message : e); $('xrinfo').className = 'bad'; }
});
// başlangıç: menünün arkasında tek bir tabanca görünsün diye hazırlık
weapons = [makeWeapon('pistol')];
syncHtml(); checkXR(); drawShop(); drawWrist();
window.__zb = {
  S, cfg, get weapons() { return weapons; }, get cur() { return cur; }, zombies, W, scene, camera, renderer, rig, ctrls, desk, held,
  startGame, nextRound, spawnZombie, fire, shopAction, menuAction, damageZombie, hurt, switchWeapon, autoReload, ejectMag, insertMag, rackSlide, doPump, takeFromBelt,
  drawMenu3d, placeMenu3d, menu3d, shop, frame, update, sim, killZombie, worldHit, get twoHand() { return twoHand; }, set twoHand(v) { twoHand = v; }, repairPlank, tearPlank, plankCount, muzzleW, dirW, gunPos
};
