// Son Mevzi — özgün WebXR zombi dalga oyunu (three.js r170, MIT). Meta Quest 3 tarayıcısı için.
import * as THREE from './three.module.js';
import * as T from './tex.js';
import { Sound } from './audio.js';
import { buildWorld, buildEnv, ZONE } from './world.js';
import { buildBody, makeMaterial, makeZombieMesh, rayHit, pose, hitImpulse } from './zombie.js';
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
const muzzleTex = T.muzzleTex(), dotTex = T.softDot(64), holeTex = T.bulletHole(), bloodTex = T.bloodSplat(), woundTex = T.woundTex(), sprayTex = T.sprayTex();

// ================= oyun durumu =================
const S = {
  state: 'menu', paused: false, round: 0, points: 0, kills: 0, heads: 0, shots: 0, hits: 0,
  hp: 100, maxHp: 100, regenT: 0, breakT: 0, toSpawn: 0, spawnT: 0, roundKinds: [], repairs: 0, time: 0, overT: 0, hurtFx: 0, vest: false
};
// Çift tabanca: her elde ayrı bir Kurt-9 (yükseltmeleri ortak). Uzun silah sırtta durur, bir ele alınır.
const pistolLv = { dmg: 0, mag: 0, rec: 0 };
let pistols = { L: null, R: null }, longW = null;
const hand = { L: { item: 'pistol' }, R: { item: 'pistol' } }; // 'pistol' | 'long' | null (boş el)
const SIDES = ['L', 'R'], otherSide = s => s === 'L' ? 'R' : 'L';
const handW = s => hand[s].item === 'pistol' ? pistols[s] : hand[s].item === 'long' ? longW : null;
const allW = () => [pistols.L, pistols.R, longW].filter(Boolean);
let shopSel = 'pistol';
const zombies = [];

function makeWeapon(id, side = null, lv = null) {
  const spec = GUNS[id], model = buildGun(id, GM);
  model.group.visible = false; scene.add(model.group);
  const w = { id, side, spec, model, lv: lv || { dmg: 0, mag: 0, rec: 0 }, mag: spec.mag, magIn: true, chamber: true, reserve: spec.reserve, needsPump: false, lastShot: -1,
    rk: { p: 0, y: 0, b: 0, r: 0, c: 0, vp: 0, vy: 0, vb: 0, vr: 0 }, heat: 0, smokeT: 0, slideBack: 0, pumpOff: 0, counter: null,
    muzzle: new V3(), dir: new V3(0, 0, -1), hand: null, reloadStep: null, reloadT: 0, hipT: 0, pumpT: 0 };
  if (id === 'shotgun') w.mag = spec.mag;
  // cephane sayacı (silahın arkasında)
  const cp = new Panel(0.06, 0.03, 128, 64, { renderOrder: 3 }); cp.mesh.position.copy(model.pts.counter); cp.mesh.rotation.x = -0.35; cp.mesh.rotation.y = Math.PI * 0; model.group.add(cp.mesh);
  cp.mesh.rotation.set(-0.5, Math.PI, 0); cp.mesh.position.z += 0.0; w.counter = cp;
  drawCounter(w);
  return w;
}
const cap = w => Math.round(w.spec.mag * UPG.mag.mult[w.lv.mag]);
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
  const c = { i, ray: renderer.xr.getController(i), grip: renderer.xr.getControllerGrip(i), src: null, btn: [], holdB: -1, laser: null, pos: new V3(), quat: new Q(), prevPos: new V3(), vel: new V3() };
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
// titreşim dizisi: gerçek atış iki aşamalı hissedilir (sert vuruş + sönen titreşim)
let hapClock = 0; const hapQ = { L: [], R: [] };
function buzzSeq(side, seq, k = 1) { for (const [at, v, ms] of seq) { if (at <= 0) buzz(side, v * k, ms); else hapQ[side].push({ at: hapClock + at / 1000, v: v * k, ms }); } }
function updateHaptics(dt) { hapClock += dt; for (const s of SIDES) { const q = hapQ[s]; for (let i = q.length - 1; i >= 0; i--) if (q[i].at <= hapClock) { buzz(s, q[i].v, q[i].ms); q.splice(i, 1); } } }
function buzz(side, v, ms) { const c = handCtrl(side); if (!c || !c.src || !c.src.gamepad) return; try { const h = c.src.gamepad.hapticActuators && c.src.gamepad.hapticActuators[0]; if (h && h.pulse) h.pulse(clamp(v, 0, 1), ms); } catch (e) {} }
const gloves = { L: buildGlove('L', gloveMat), R: buildGlove('R', gloveMat) };
scene.add(gloves.L, gloves.R); gloves.L.visible = gloves.R.visible = false;
const held = { L: { kind: null, rounds: 0, mesh: null }, R: { kind: null, rounds: 0, mesh: null } }; // boş eldeki şarjör/kovan
let sup = null; // boş elin öbür eldeki silaha desteği: { side, gunSide, kind: 'fore'|'rack', start, done, back }
const repairHold = { L: null, R: null };
const isSupported = w => !!(sup && sup.kind === 'fore' && handW(sup.gunSide) === w);

// kemer (şarjör kesesi) ve bel kılıfı
const belt = new THREE.Group(); scene.add(belt); belt.visible = false;
const pouchM = new THREE.MeshStandardMaterial({ color: 0x3e4230, roughness: 0.9 });
{ const tor = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.018, 6, 24), new THREE.MeshStandardMaterial({ color: 0x24221e, roughness: 0.8 })); tor.rotation.x = Math.PI / 2; belt.add(tor); }
for (let i = 0; i < 3; i++) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.1, 0.04), pouchM); const a = -1.0 + i * 0.32; p.position.set(Math.sin(a) * 0.18, -0.02, -Math.cos(a) * 0.18); p.rotation.y = -a; belt.add(p); }
const holsterM = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.7 });
const holsters = {};
for (const s of ['L', 'R']) { const h = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.15, 0.08), holsterM); h.position.set(s === 'R' ? 0.2 : -0.2, -0.06, 0.02); belt.add(h); holsters[s] = h; }
const HOLSTER_Q = new Q().setFromAxisAngle(new V3(1, 0, 0), -Math.PI / 2);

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
const blood = new Particles(500, 0.075, THREE.NormalBlending, 0x8a0b07, 0.95);
const spray = new Particles(800, 0.06, THREE.NormalBlending, 0x7a0806, 1.0); // çıkış deliğinden püsküren ince damlalar
const mist = new Particles(200, 0.3, THREE.NormalBlending, 0x5a0906, 0.5);
const sparks = new Particles(200, 0.03, THREE.AdditiveBlending, 0xffb060, 1);
const dust = new Particles(200, 0.16, THREE.NormalBlending, 0x7a7266, 0.5);
const smoke = new Particles(120, 0.12, THREE.NormalBlending, 0x9a9890, 0.18);

// kalıcı izler (yerde kan, mermi deliği)
const decals = []; let decalI = 0;
const decalGeo = new THREE.PlaneGeometry(1, 1);
const holeMat = new THREE.MeshBasicMaterial({ map: holeTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, fog: true });
const bloodMat = new THREE.MeshStandardMaterial({ map: bloodTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, roughness: 0.25, metalness: 0 });
const sprayMat = new THREE.MeshStandardMaterial({ map: sprayTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, roughness: 0.2, metalness: 0 });
for (let i = 0; i < 150; i++) { const m = new THREE.Mesh(decalGeo, holeMat); m.visible = false; m.renderOrder = 1; scene.add(m); decals.push(m); }
const growing = []; // büyüyen kan gölleri
// zombinin bedenine yapışan kurşun yaraları
const woundMat = new THREE.MeshStandardMaterial({ map: woundTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, roughness: 0.3, metalness: 0 });
const woundGeo = new THREE.PlaneGeometry(1, 1);
function decal(pos, normal, size, mat) {
  const m = decals[decalI]; decalI = (decalI + 1) % decals.length;
  m.material = mat; m.visible = true; m.scale.set(size, size, 1);
  m.position.copy(pos).addScaledVector(normal, 0.004);
  m.lookAt(_t.copy(m.position).add(normal)); m.rotateZ(Math.random() * 6.28);
  return m;
}
// izli mermi
const tracers = []; let tracerI = 0;
const trMat = new THREE.MeshBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
const trGeo = new THREE.BoxGeometry(0.006, 0.006, 1); trGeo.translate(0, 0, -0.5);
for (let i = 0; i < 12; i++) { const m = new THREE.Mesh(trGeo, trMat); m.visible = false; scene.add(m); tracers.push({ m, life: 0 }); }
function tracer(a, b) { if (Math.random() < 0.35) return; const t = tracers[tracerI]; tracerI = (tracerI + 1) % tracers.length; t.m.visible = true; t.life = 0.04; t.m.position.copy(a); t.m.lookAt(b); t.m.scale.z = a.distanceTo(b); }
// namlu alevi
const flashMat = new THREE.MeshBasicMaterial({ map: muzzleTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide });
const fq = new THREE.PlaneGeometry(0.16, 0.16);
function makeFlash() {
  const fl = new THREE.Group();
  const f1 = new THREE.Mesh(fq, flashMat); const f2 = new THREE.Mesh(fq, flashMat); const f3 = new THREE.Mesh(fq, flashMat); f3.rotation.x = Math.PI / 2;
  f1.scale.set(0.6, 1.6, 1); f2.scale.set(0.6, 1.6, 1); f1.rotation.x = Math.PI / 2; f2.rotation.set(Math.PI / 2, 0, Math.PI / 2);
  fl.add(f1, f2, f3); fl.visible = false; scene.add(fl); return { g: fl, t: 0 };
}
const flashes = { L: makeFlash(), R: makeFlash() };
const mLight = new THREE.PointLight(0xffb060, 0, 7, 1.6); scene.add(mLight);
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
  const g = shop.begin();
  panelBg(g, shop.cw, shop.ch, 'TEZGÂH');
  g.textAlign = 'right'; g.font = '900 44px Arial'; g.fillStyle = '#ffe2a8'; g.fillText(S.points + ' puan', shop.cw - 34, 62);
  g.font = '500 24px Arial'; g.fillStyle = '#bfae94'; g.textAlign = 'left'; g.fillText('Lazerle seç, tetiğe bas. Uzun silah sırtına asılır.', 34, 100);
  g.font = '800 26px Arial'; g.fillStyle = '#e6b25e'; g.fillText('UZUN SİLAH', 34, 148); g.fillText('YÜKSELT', 540, 148);
  let y = 166;
  for (const id of ['smg', 'shotgun', 'rifle']) {
    const sp = GUNS[id], own = longW && longW.id === id;
    shop.button('buy_' + id, 34, y, 470, 92, `${sp.name} · ${sp.desc}`, { align: 'left', sub: own ? 'Sırtında var' : `${sp.price} puan`, enabled: !own && S.points >= sp.price && S.state !== 'over' });
    y += 104;
  }
  shop.button('ammo', 34, y, 470, 92, 'Cephane doldur', { align: 'left', sub: longW ? `${longW.spec.name} · ${longW.spec.ammoPrice} puan` : 'Önce uzun silah al', enabled: !!longW && longW.reserve < longW.spec.reserve && S.points >= longW.spec.ammoPrice });
  y += 104;
  shop.button('vest', 34, y, 470, 80, 'Çelik yelek (+50 can)', { align: 'left', sub: S.vest ? 'Giyiyorsun' : '1500 puan', enabled: !S.vest && S.points >= 1500 });
  // yükseltme hedefi: iki tabanca birlikte ya da uzun silah
  if (shopSel === 'long' && !longW) shopSel = 'pistol';
  const selOn = { bg: 'rgba(80,44,14,0.95)', border: '#ffb04a' };
  shop.button('sel_pistol', 540, 162, 218, 62, 'Kurt-9 ×2', shopSel === 'pistol' ? selOn : {});
  shop.button('sel_long', 772, 162, 218, 62, longW ? longW.spec.name : 'Uzun silah yok', { enabled: !!longW, ...(shopSel === 'long' ? selOn : {}) });
  const tw = shopSel === 'long' ? longW : pistols.R;
  y = 238;
  for (const k of ['dmg', 'mag', 'rec']) {
    const u = UPG[k], lv = tw ? tw.lv[k] : 0, max = u.cost.length, base = u.cost[lv];
    const c = base == null ? 0 : shopSel === 'pistol' ? Math.round(base * 1.4 / 50) * 50 : base;
    const stars = '■'.repeat(lv) + '□'.repeat(max - lv);
    const label = { dmg: 'Hasar', mag: 'Şarjör kapasitesi', rec: 'Sekme kontrolü' }[k];
    shop.button('up_' + k, 540, y, 450, 86, `${label}  ${stars}`, { align: 'left', sub: lv >= max ? 'Tam' : `${c} puan`, enabled: !!tw && lv < max && S.points >= c });
    y += 96;
  }
  g.font = '500 20px Arial'; g.fillStyle = '#9c8f7c'; g.textAlign = 'left';
  g.fillText('Hepsi dolunca silah köz rengi parlar. Tabancalar birlikte yükselir.', 540, 548);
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
    ['İki elde birer tabanca: her tetik kendi silahını ateşler · A/X: şarjörü çıkar', 'Silahı beline indir: yeni şarjör takılır · B/Y: sürgüyü bırak / pompala', 'Belde yan tuş: tabancayı kılıfa koy, boş elle şarjör al ya da tabancayı geri çek', 'Omuzda yan tuş ya da çubuğa bas: uzun silah · boş elle ön kabzayı tut: iki elle nişan', 'Sol çubuk yürü, sağ çubuk dön · Y basılı: duraklat · B basılı: fener']
      .forEach((l, i) => g.fillText(l, 40, 450 + i * 32));
  }
  menu3d.end();
}
function placeMenu3d(show) {
  menu3d.mesh.visible = show;
  if (show) { headFrame(); menu3d.mesh.position.copy(_head).addScaledVector(_hf, 1.15); menu3d.mesh.position.y = _head.y - 0.1; menu3d.mesh.lookAt(_head.x, menu3d.mesh.position.y, _head.z); }
}

// ================= oyuncu, silah pozları =================
const muzzleW = new V3(), dirW = new V3(0, 0, -1);
const desk = { keys: {}, yaw: 0, pitch: 0, ads: 0, fire: false, fireL: false, kickP: 0, bob: 0, locked: false, shake: 0, fovKick: 0 };
const _gp = new V3(), _gq = new Q(), _cp = new V3(), _cq = new Q(), _rq = new Q();
function ctrlPose(c) {
  c.ray.getWorldQuaternion(c.quat); c.grip.getWorldPosition(c.pos);
  if (c.grip.matrixWorld.elements[15] === 0 || (c.pos.x === 0 && c.pos.y === 0 && c.pos.z === 0)) c.ray.getWorldPosition(c.pos);
}
// silahı verilen poza koy; live: sekme yayı ve hareketli parçalar çalışır
function poseWeapon(w, pos, quat, dt, live) {
  const rk = w.rk, G = w.model.group;
  G.visible = true; G.position.copy(pos); G.quaternion.copy(quat);
  if (live) {
    // sekme yayları: hızlı tepme + hafif sekip oturma; tırmanma (seri atışta namlu kalkışı) daha yavaş iner
    const n = dt > 0.02 ? 3 : 2, d = dt / n;
    for (let i = 0; i < n; i++) {
      rk.vp += (-rk.p * 300 - rk.vp * 24) * d; rk.p += rk.vp * d;
      rk.vy += (-rk.y * 260 - rk.vy * 24) * d; rk.y += rk.vy * d;
      rk.vb += (-rk.b * 520 - rk.vb * 38) * d; rk.b += rk.vb * d;
      rk.vr += (-rk.r * 240 - rk.vr * 22) * d; rk.r += rk.vr * d;
    }
    rk.c *= Math.exp(-dt * (S.time - w.lastShot > 0.12 ? 5 : 0.8));
    // bileğin etrafında dön: tutamağın altında ve arkasında bir mil
    const py = 0.07, pz = 0.05;
    G.translateY(-py); G.translateZ(pz);
    _e.set(rk.p + rk.c, rk.y, rk.r); _rq.setFromEuler(_e); G.quaternion.multiply(_rq);
    G.translateZ(-pz); G.translateY(py); G.translateZ(rk.b);
    w.heat = Math.max(0, w.heat - dt * 1.3);
    // sıcak namludan duman tüter
    if (w.heat > 2.5) { w.smokeT -= dt; if (w.smokeT < 0) { w.smokeT = 0.07; G.updateMatrixWorld(true); _t3.copy(w.model.pts.muzzle).applyMatrix4(G.matrixWorld); smoke.emit(_t3, UP, 1, 0.25, 0.15, 1.4, 0.35); } }
  }
  const P = w.model.parts;
  if (P.slide) { const back = (!w.chamber && w.spec.reload === 'mag') ? 1 : w.slideBack; P.slide.position.z = (w.id === 'pistol' ? -0.045 : w.id === 'rifle' ? 0.075 : 0.0) + back * (w.id === 'pistol' ? 0.035 : 0.04); w.slideBack = Math.max(0, w.slideBack - dt * 18); }
  if (P.mag) P.mag.visible = w.magIn;
  if (P.pump) P.pump.position.z = -0.38 + w.pumpOff;
  G.updateMatrixWorld(true);
  w.muzzle.copy(w.model.pts.muzzle).applyMatrix4(G.matrixWorld);
  w.dir.set(0, 0, -1).applyQuaternion(G.quaternion);
  const tot = w.lv.dmg + w.lv.mag + w.lv.rec, max = 7;
  for (const gl of w.model.glow) { gl.material.emissiveIntensity = tot >= max ? 2.2 + Math.sin(S.time * 4) * 0.6 : tot * 0.12; gl.visible = tot > 0; }
}
const gloveRot = s => s === 'R' ? -Math.PI / 2 : Math.PI / 2;
function updateHands(dt) {
  const playing = S.state !== 'menu';
  for (const w of allW()) { w.hand = null; w.model.group.visible = false; }
  if (isXR()) {
    gloves.L.visible = gloves.R.visible = true; belt.visible = playing;
    headFrame(); belt.position.set(_head.x, Math.max(0.6, _head.y * 0.6), _head.z); belt.rotation.y = Math.atan2(-_hf.x, -_hf.z); belt.updateMatrixWorld(true);
    const cs = { L: handCtrl('L'), R: handCtrl('R') };
    for (const s of SIDES) if (cs[s]) ctrlPose(cs[s]);
    // 1) silah tutan eller
    for (const s of SIDES) {
      const c = cs[s], w = handW(s), gl = gloves[s];
      if (!c) { gl.visible = false; continue; }
      if (!w) continue;
      w.hand = s; _gp.copy(c.pos); _gq.copy(c.quat);
      // iki elle tutuş: namlu destek eline bakar
      const sc = sup && sup.kind === 'fore' && sup.gunSide === s ? cs[sup.side] : null;
      if (sc && w.spec.twoHand && sc.pos.distanceTo(_gp) > 0.12) { _t.copy(UP).applyQuaternion(c.quat); _m.lookAt(_gp, sc.pos, _t); _gq.setFromRotationMatrix(_m); }
      if (playing) { poseWeapon(w, _gp, _gq, dt, true); gl.position.copy(w.model.group.position); gl.quaternion.copy(w.model.group.quaternion); } // el, silahla birlikte teper
      else { gl.position.copy(_gp); gl.quaternion.copy(_gq); }
      gl.rotateZ(gloveRot(s));
      poseGlove(gl, 0.85, c.src && c.src.gamepad ? 0.3 + c.src.gamepad.buttons[0].value * 0.7 : 0.5);
    }
    // 2) boş eller
    for (const s of SIDES) {
      const c = cs[s]; if (!c || handW(s)) continue;
      const gl = gloves[s], h = held[s];
      const sw = sup && sup.side === s && sup.kind === 'fore' ? handW(sup.gunSide) : null;
      if (sw && sw.hand) { _t.copy(sw.model.pts.fore).applyMatrix4(sw.model.group.matrixWorld); gl.position.copy(_t); gl.quaternion.copy(sw.model.group.quaternion); gl.rotateZ(gloveRot(s)); poseGlove(gl, 0.9); }
      else { gl.position.copy(c.pos); gl.quaternion.copy(c.quat); gl.rotateZ(gloveRot(s)); poseGlove(gl, h.kind ? 0.55 : (c.src && c.src.gamepad ? c.src.gamepad.buttons[1].value : 0) * 0.9); }
      if (h.mesh) { h.mesh.position.copy(gl.position); h.mesh.quaternion.copy(gl.quaternion); h.mesh.rotateZ(-gloveRot(s)); h.mesh.translateY(0.01); }
    }
    // kılıftaki tabancalar belde görünür
    if (playing) for (const s of SIDES) {
      const p = pistols[s]; if (!p || p.hand) continue;
      holsters[s].getWorldPosition(_cp); _cp.y += 0.075; belt.getWorldQuaternion(_cq); _cq.multiply(HOLSTER_Q);
      poseWeapon(p, _cp, _cq, dt, false);
    }
    // bilek göstergesi: öbür elin bileğinde
    const ws = oSide(), wc = cs[ws];
    if (wc) { wrist.mesh.visible = true; wrist.mesh.position.copy(wc.pos); wrist.mesh.quaternion.copy(wc.quat); wrist.mesh.rotateX(-1.1); wrist.mesh.rotateZ(ws === 'L' ? -0.4 : 0.4); wrist.mesh.translateY(0.01); wrist.mesh.translateZ(0.125); }
    else wrist.mesh.visible = false;
  } else {
    gloves.L.visible = gloves.R.visible = false; belt.visible = false; wrist.mesh.visible = false;
    camera.getWorldPosition(_cp); camera.getWorldQuaternion(_cq);
    const dual = !!(handW('L') && handW('R'));
    for (const s of SIDES) {
      const w = handW(s); if (!w || !playing) continue;
      w.hand = s;
      const sx = s === 'R' ? 1 : -1, ads = dual ? 0 : desk.ads, sy = w.id === 'rifle' || w.id === 'smg' ? 0.123 : 0.083;
      const bob = Math.sin(desk.bob + (s === 'L' ? 1.6 : 0)) * 0.008 * (1 - ads);
      const off = _t2.set(lerp(0.17 * sx, 0, ads), lerp(dual ? -0.19 : -0.2, -sy, ads) + bob, lerp(-0.36, -0.3, ads));
      const rp = w.reloadT > 0 ? Math.sin(Math.min(1, w.reloadT) * Math.PI) : 0;
      off.y -= 0.08 * rp;
      _gp.copy(off.applyQuaternion(_cq).add(_cp)); _gq.copy(_cq);
      if (dual) { _q.setFromAxisAngle(UP, sx * 0.035); _gq.multiply(_q); }
      if (rp) { _q.setFromAxisAngle(_t3.set(0, 0, 1), -0.5 * sx * rp); _gq.multiply(_q); }
      poseWeapon(w, _gp, _gq, dt, true);
    }
  }
  // fener: baskın eldeki silahın altında
  const tw = handW(wSide()) || handW(oSide());
  torch.intensity = torchOn && playing && tw && tw.hand ? 26 : 0;
  if (tw && tw.hand) { muzzleW.copy(tw.muzzle); dirW.copy(tw.dir); torch.position.copy(tw.model.pts.flash).applyMatrix4(tw.model.group.matrixWorld); torch.target.position.copy(torch.position).addScaledVector(tw.dir, 5); }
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
function fire(w, side = w.hand || wSide()) {
  const sp = w.spec;
  if (!w || S.state === 'menu' || S.state === 'over' || S.paused) return;
  if (!w.chamber || (w.id === 'shotgun' && w.needsPump)) { if (S.time - (w.dryT || -1) > 0.15) { w.dryT = S.time; sfx.dry(w.muzzle); buzz(side, 0.15, 15); } return; }
  const now = S.time; if (now - w.lastShot < 60 / sp.rpm) return; w.lastShot = now;
  // mermi sayımı
  if (w.id === 'shotgun') { w.chamber = false; w.needsPump = true; }
  else { if (w.magIn && w.mag > 0) { w.mag--; } else w.chamber = false; w.slideBack = 1; }
  drawCounter(w); S.shots++;
  // ışın kaynağı
  if (isXR()) { _ro.copy(w.muzzle); _rd.copy(w.dir); } else { camera.getWorldPosition(_ro); camera.getWorldDirection(_rd); _ro.addScaledVector(_rd, 0.3); }
  const dmgM = UPG.dmg.mult[w.lv.dmg], braced = isSupported(w), dual = !!(handW('L') && handW('R'));
  let spread = sp.spread * DEG * (braced ? 0.7 : (sp.twoHand && isXR() ? 1.6 : 1)) * (!isXR() ? (dual ? 1.15 : desk.ads > 0.5 ? 0.5 : 1.3) : 1);
  let anyHit = false, anyHead = false; const hitZ = new Map(); let wounds = 0;
  for (let k = 0; k < sp.pellets; k++) {
    const d = _t.copy(_rd);
    if (spread > 0) { const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * spread; _t2.set(1, 0, 0); if (Math.abs(d.x) > 0.9) _t2.set(0, 1, 0); const u = _t3.crossVectors(d, _t2).normalize(), v = _t2.crossVectors(d, u); d.addScaledVector(u, Math.cos(a) * Math.tan(r)).addScaledVector(v, Math.sin(a) * Math.tan(r)).normalize(); }
    const maxT = 80; const wh = worldHit(_ro, d, maxT);
    let zb = null, zh = null;
    for (const z of zombies) { if (z.dead) continue; const h = rayHit(z, _ro, d, wh ? wh.t : maxT); if (h && (!zh || h.t < zh.t)) { zh = h; zb = z; } }
    const end = new V3();
    if (zb) {
      end.copy(zh.point); anyHit = true; if (zh.part === 'head') anyHead = true;
      const fall = zh.t > sp.range ? Math.max(0.5, 1 - (zh.t - sp.range) / sp.range) : 1;
      const pm = PART_MUL[zh.part] * (zh.part === 'head' && zb.kind === 'brute' ? 0.67 : 1) * (zh.extremity ? 0.7 : 1);
      const dir = d.clone();
      const e = hitZ.get(zb) || { dmg: 0, head: false, hits: [], parts: {} }; const dd = sp.dmg * dmgM * pm * fall;
      e.dmg += dd; e.head = e.head || zh.part === 'head'; e.hits.push(zh); e.dir = dir; e.dist = zh.t; e.parts[zh.part] = (e.parts[zh.part] || 0) + dd; hitZ.set(zb, e);
      bulletImpact(zb, zh, dir, w, wounds < 2); wounds++;
    } else if (wh) {
      end.copy(_ro).addScaledVector(d, wh.t);
      if (wh.mat === 'metal') { sparks.emit(end, wh.n, 10, 3.4, 0.8, 0.25, -6); if (Math.random() < 0.5) sfx.ricochet(end); }
      else { dust.emit(end, wh.n, 7, 1.2, 0.6, 0.7, -1.5); smoke.emit(end, wh.n, 1, 0.3, 0.3, 0.8, 0.2); if (wh.mat === 'wood' || wh.mat === 'bag') sfx.wood(end); }
      if (wh.mat !== 'bag') decal(end, wh.n, sp.pellets > 1 ? 0.03 : 0.045, holeMat);
    } else end.copy(_ro).addScaledVector(d, 60);
    if (k < 3) tracer(w.muzzle, end);
  }
  if (anyHit) S.hits++;
  for (const [z, e] of hitZ) damageZombie(z, e.dmg, e.hits[0], e.dir, w, e);
  // ---- görsel / ses / titreşim ----
  const K = KICK[w.id], fl = flashes[side] || flashes.R;
  fl.g.visible = true; fl.t = w.id === 'shotgun' ? 0.06 : 0.04; fl.g.position.copy(w.muzzle); fl.g.quaternion.copy(w.model.group.quaternion); fl.g.rotateZ(Math.random() * 6.28);
  const fs = (sp.pellets > 1 ? 1.7 : w.id === 'rifle' ? 1.35 : 1.05) * rand(0.8, 1.25); fl.g.scale.set(fs, fs, fs * rand(0.8, 1.5));
  fl.g.children[2].visible = Math.random() < 0.7;
  mLight.position.copy(w.muzzle); mLight.intensity = w.id === 'shotgun' ? 22 : 15;
  smoke.emit(w.muzzle, w.dir, w.id === 'shotgun' ? 6 : 3, 0.7, 0.35, 1.0, 0.4);
  sparks.emit(w.muzzle, w.dir, w.id === 'shotgun' ? 6 : 2, 6, 0.15, 0.06, 0);
  sfx.shot(sp.shot, isXR() ? w.muzzle : null);
  const recM = UPG.rec.mult[w.lv.rec] * (braced ? 0.55 : (sp.twoHand && isXR() ? 1.35 : 1)) * (dual && isXR() ? 1.1 : 1);
  buzzSeq(side, HAP[w.id], Math.min(1, 0.75 + recM * 0.25)); if (braced) buzzSeq(sup.side, HAP[w.id], 0.6);
  // sekme: anlık tepme (konum + hız), sağa sola rastgele, seri atışta tırmanma
  const rk = w.rk, sgn = Math.random() < 0.5 ? -1 : 1;
  rk.p += K.p * 0.45 * recM; rk.vp += K.p * 22 * recM;
  rk.b += K.b * 0.5 * recM; rk.vb += K.b * 34 * recM;
  rk.vy += sgn * K.y * rand(0.5, 1.2) * 20 * recM; rk.vr += sgn * K.r * 22 * recM;
  rk.c = Math.min(0.32, rk.c + K.c * recM);
  w.heat += w.id === 'shotgun' ? 1.6 : w.spec.auto ? 0.45 : 0.7;
  if (!isXR()) { desk.kickP += sp.recoil.pitch * 0.12 * recM * (dual ? 0.7 : desk.ads > 0.5 ? 0.6 : 1); desk.shake = Math.min(0.03, desk.shake + K.p * 0.05 * recM); desk.fovKick = Math.min(4, desk.fovKick + (w.id === 'shotgun' ? 3 : 1.2)); }
  if (w.id !== 'shotgun') ejectCasing(w, false);
  if (w.id === 'shotgun' && (!isXR() || cfg.easy)) w.pumpT = 0.38;
  if (!w.chamber && w.id !== 'shotgun') { sfx.clack(w.muzzle, 1.4, 0.3); }
  // vurduğunu hisset: kısa tık (titreşim + ses), ateşin hemen ardından
  if (anyHit) { buzzSeq(side, [[anyHead ? 95 : 85, anyHead ? 0.45 : 0.25, anyHead ? 22 : 14]]); setTimeout(() => sfx.hitTick(anyHead), 70); }
  shopDirty = true;
}
// silah başına sekme (radyan / metre), titreşim dizisi [ms gecikme, güç, süre] ve mermi itkisi
const KICK = {
  pistol: { p: 0.3, b: 0.05, y: 0.05, r: 0.07, c: 0 },
  smg: { p: 0.085, b: 0.024, y: 0.05, r: 0.03, c: 0.022 },
  rifle: { p: 0.12, b: 0.036, y: 0.045, r: 0.03, c: 0.028 },
  shotgun: { p: 0.5, b: 0.095, y: 0.06, r: 0.1, c: 0 }
};
const HAP = {
  pistol: [[0, 1.0, 28], [30, 0.45, 55]],
  smg: [[0, 0.8, 22], [24, 0.3, 25]],
  rifle: [[0, 1.0, 26], [28, 0.55, 40]],
  shotgun: [[0, 1.0, 70], [72, 0.75, 90], [165, 0.35, 90]]
};
const POWER = { pistol: 34, smg: 26, rifle: 46, shotgun: 20 }; // tane başına (pompalıda 8 saçma)
const PART_MUL = { head: 3.0, torso: 1.0, arm: 0.7, leg: 0.75 };
// mermi bir zombiye girdi: giriş/çıkış kanı, arkadaki duvara sıçrama, bedende yara izi, vurulan yerin savrulması
function bulletImpact(z, h, d, w, wound) {
  const head = h.part === 'head', tor = h.part === 'torso', pel = w.id === 'shotgun';
  blood.emit(h.point, _t2.copy(d).multiplyScalar(-0.5), head ? 10 : pel ? 2 : 5, 1.6, 0.6, 0.5);
  spray.emit(h.point, d, head ? 30 : tor ? (pel ? 6 : 18) : (pel ? 4 : 10), head ? 4.8 : 3.8, 0.26, 0.6);
  mist.emit(h.point, d, head ? 6 : pel ? 1 : 3, 0.9, 0.35, 0.45, -0.6);
  if (!pel || Math.random() < 0.3) splatterBehind(h.point, d, head ? 1.1 : tor ? 0.85 : 0.6);
  if (wound) addWound(z, h, d, pel ? 0.06 : head ? 0.075 : 0.095);
  hitImpulse(z, h.bone, h.point, d, POWER[w.id] * (head ? 1.15 : 1) / (z.kind === 'brute' ? 2.2 : 1));
  if (wound) sfx.flesh(h.point, head, h.part);
}
// mermi çıktıktan sonra arkadaki duvara, torbaya ya da yere kan sıçrar
function splatterBehind(p, d, s) {
  _t3.copy(p).addScaledVector(d, 0.25);
  const wh = worldHit(_t3, d, 3.2);
  if (wh) { _t.copy(_t3).addScaledVector(d, wh.t); const m = decal(_t, wh.n, rand(0.35, 0.7) * s, sprayMat); m.rotateZ(Math.atan2(d.y, Math.hypot(d.x, d.z)) * 0 + rand(-0.4, 0.4)); return; }
  if (Math.random() < 0.75) { const k = rand(0.5, 1.9); _t.set(p.x + d.x * k + rand(-0.15, 0.15), 0.006, p.z + d.z * k + rand(-0.15, 0.15)); decal(_t, UP, rand(0.2, 0.45) * s, Math.random() < 0.5 ? sprayMat : bloodMat); }
}
// yarayı vurulan kemiğe yapıştır
const _wq = new Q(), _zero = new V3();
const WOUND_IN = { chest: 0.03, spine: 0.04, hips: 0.02, head: -0.002, neck: 0.01, uArmL: 0.008, uArmR: 0.008, thighL: 0.012, thighR: 0.012, shinL: 0.02, shinR: 0.02 };
function addWound(z, h, d, size) {
  const bone = z.bones[h.bone]; if (!bone) return;
  const ws = z.wounds || (z.wounds = []);
  if (ws.length >= 14) { const o = ws.shift(); o.parent && o.parent.remove(o); }
  // isabet kapsülü deriden biraz dışarıda: yarayı kemiğe göre içeri it (ağ ışını Quest'te pahalı)
  _t.copy(h.point).addScaledVector(d, WOUND_IN[h.bone] ?? 0.01);
  const m = new THREE.Mesh(woundGeo, woundMat); m.renderOrder = 2;
  _m.lookAt(_zero, d, UP); _wq.setFromRotationMatrix(_m); // +Z ateş edene bakar, doku aşağı akar
  bone.updateWorldMatrix(true, false);
  const bq = bone.getWorldQuaternion(_q).invert(), bs = bone.getWorldScale(_t2);
  bone.worldToLocal(m.position.copy(_t));
  m.quaternion.copy(bq).multiply(_wq); m.rotateZ(rand(-0.25, 0.25));
  const sz = size * rand(0.85, 1.2) / (bs.x || 1); m.scale.set(sz, sz * 1.5, 1);
  bone.add(m); ws.push(m);
}
const casM = GM.brass;
function ejectCasing(w, shell) {
  const G = w.model.group; _t.copy(w.model.pts.eject).applyMatrix4(G.matrixWorld);
  const v = new V3(rand(1.5, 2.4), rand(1.2, 2.2), rand(0.2, 0.8)).applyQuaternion(G.quaternion);
  const m = new THREE.Mesh(shell ? shellGeo : casingGeo, shell ? GM.red : casM); m.castShadow = false;
  spawnDebris(m, _t, v, 6, { sound: p => sfx.casing(p, shell), floor: shell ? 0.01 : 0.005 });
}

// ================= dolum mekaniği =================
const hSide = w => w.hand || wSide();
function ejectMag(w) {
  if (w.spec.reload !== 'mag' || !w.magIn) return;
  w.magIn = false; if (w.reserve !== Infinity) w.reserve += w.mag; w.mag = 0;
  const G = w.model.group; _t.copy(w.model.pts.magRest || w.model.pts.magwell).applyMatrix4(G.matrixWorld);
  const m = looseMag(w.id, GM); m.quaternion.copy(G.quaternion);
  spawnDebris(m, _t, new V3(0, -1, 0).applyQuaternion(G.quaternion).multiplyScalar(1.2), 5, { sound: p => sfx.clack(p, 0.6, 0.4), floor: 0.02 });
  sfx.magOut(_t); buzz(hSide(w), 0.25, 30); drawCounter(w); shopDirty = true;
}
function insertMag(w, rounds) {
  w.magIn = true; w.mag = rounds; sfx.magIn(w.muzzle); buzz(hSide(w), 0.5, 40); drawCounter(w);
  if (!w.chamber && cfg.easy) rackSlide(w);
}
function rackSlide(w) {
  if (w.spec.reload !== 'mag') return;
  if (w.chamber && w.magIn && w.mag > 0) { w.mag--; ejectCasing(w, false); } // dolu yatağı boşalt
  else if (w.chamber) ejectCasing(w, false);
  w.chamber = false;
  if (w.magIn && w.mag > 0) { w.mag--; w.chamber = true; }
  w.slideBack = 1; sfx.rack(w.muzzle); buzz(hSide(w), 0.45, 35); drawCounter(w);
}
function slideRelease(w) { // B/Y: sürgü kilitliyse bırak, pompalıda pompala
  if (w.spec.reload === 'mag') { if (!w.chamber && w.magIn && w.mag > 0) { w.mag--; w.chamber = true; w.slideBack = 1; sfx.rack(w.muzzle); buzz(hSide(w), 0.4, 30); drawCounter(w); } }
  else doPump(w);
}
function doPump(w) {
  if (w.id !== 'shotgun') return;
  if (w.chamber && !w.needsPump) { ejectCasing(w, true); w.chamber = false; }
  else if (w.needsPump) ejectCasing(w, true);
  w.needsPump = false; w.chamber = false;
  if (w.mag > 0) { w.mag--; w.chamber = true; }
  const mp = w.muzzle.clone(); sfx.pump(mp, true); setTimeout(() => sfx.pump(mp, false), 140); buzz(hSide(w), 0.35, 30); drawCounter(w);
}
function insertShell(w) { if (w.mag >= cap(w)) return false; w.mag++; sfx.shellIn(w.muzzle); buzz(hSide(w), 0.35, 25); drawCounter(w); return true; }
const needsAmmo = w => w.spec.reload === 'mag' ? !w.magIn : w.mag < cap(w);
function takeFromBelt(w, side) {
  const h = held[side]; if (h.kind) return;
  if (w.reserve <= 0) { sfx.ui(false); return; }
  if (w.spec.reload === 'mag') {
    const n = Math.min(cap(w), w.reserve); if (w.reserve !== Infinity) w.reserve -= n;
    h.kind = 'mag'; h.rounds = n; h.w = w; h.mesh = looseMag(w.id, GM); scene.add(h.mesh);
  } else {
    w.reserve--; h.kind = 'shell'; h.rounds = 1; h.w = w; h.mesh = looseMag('shell', GM); scene.add(h.mesh);
  }
  sfx.clack(gloves[side].position, 0.7, 0.35); buzz(side, 0.3, 25); drawCounter(w);
}
function dropHeld(side, fall = true) {
  const h = held[side]; if (!h.kind) return;
  const w = h.w;
  if (w && w.reserve !== Infinity) w.reserve += h.rounds;
  if (fall) spawnDebris(h.mesh, h.mesh.position.clone(), new V3(0, -0.5, 0), 4, { floor: 0.02 });
  else scene.remove(h.mesh);
  h.kind = null; h.mesh = null; h.rounds = 0; h.w = null; if (w) drawCounter(w);
}
const dropAllHeld = (fall = true) => { dropHeld('L', fall); dropHeld('R', fall); };
// bel dolumu: şarjörü boşalmış silahı beline indir, yeni şarjör takılır (pompalıda fişek fişek)
function hipReload(w, dt) {
  w.hipT = Math.max(0, w.hipT - dt);
  if (w.hipT > 0 || w.reloadStep || !needsAmmo(w) || w.reserve <= 0) return;
  // silahın ağzı kemer hizasına (belin hemen üstüne) inmeli; nişan alırken tetiklenmez
  _t.copy(w.model.pts.magwell).applyMatrix4(w.model.group.matrixWorld);
  if (_t.y > belt.position.y + 0.16 || Math.hypot(_t.x - _head.x, _t.z - _head.z) > 0.55) return;
  if (w.spec.reload === 'mag') { const n = Math.min(cap(w), w.reserve); if (w.reserve !== Infinity) w.reserve -= n; insertMag(w, n); w.hipT = 0.4; }
  else { w.reserve--; insertShell(w); w.hipT = 0.45; }
  shopDirty = true;
}
// kolay dolum / masaüstü: zamanlı otomatik dolum (her silahın kendi sayacı)
function autoReload(w) {
  if (!w || w.reloadStep) return;
  if (w.spec.reload === 'mag') {
    if (w.reserve <= 0 && w.reserve !== Infinity) { sfx.dry(w.muzzle); return; }
    if (w.magIn && w.mag >= cap(w)) return;
    w.reloadStep = 'mag'; w.reloadT = 1.0; ejectMag(w);
  } else {
    if (w.mag >= cap(w) || w.reserve <= 0) return;
    w.reloadStep = 'shell'; w.reloadT = 0.55;
  }
}
function updateAutoReload(dt) {
  for (const w of allW()) {
    if (w.pumpT > 0) { w.pumpT -= dt; if (w.pumpT <= 0) doPump(w); }
    if (!w.reloadStep) continue;
    w.reloadT -= dt / (w.reloadStep === 'mag' ? 1.6 : 0.55);
    if (w.reloadT > 0) continue;
    if (w.reloadStep === 'mag') {
      const n = Math.min(cap(w), w.reserve); if (w.reserve !== Infinity) w.reserve -= n; insertMag(w, n); if (!w.chamber) rackSlide(w); w.reloadStep = null; w.reloadT = 0;
    } else {
      if (w.reserve > 0 && w.mag < cap(w)) { w.reserve--; insertShell(w); }
      if (w.mag < cap(w) && w.reserve > 0 && !desk.fire) w.reloadT = 1; else { w.reloadStep = null; w.reloadT = 0; if (!w.chamber) doPump(w); }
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
    kb: new V3(), stagger: 0, staggerMax: 0, kneel: 0, kneelMax: 0, kneelSide: 'L', knelt: false, limpSide: null, legDmg: { L: 0, R: 0 }, armDmg: { L: 0, R: 0 }, deadArm: { L: false, R: false }, bleed: [], wounds: [], dripT: 1, deathType: 'fall', poolT: 0,
    var: { lean: rand(-0.08, 0.12), arm: rand(-0.25, 0.25), tilt: rand(-0.12, 0.12), headYaw: rand(-0.3, 0.3), headTilt: rand(-0.35, 0.35), limp: Math.random() < 0.3 ? rand(0.3, 0.6) : 0, oneArm: Math.random() < 0.15 },
    yaw: Math.atan2(-mesh.position.x, -mesh.position.z), stuck: 0
  };
  mesh.rotation.y = z.yaw;
  zombies.push(z);
  return z;
}
function removeZombie(z) { scene.remove(z.mesh); z.mesh.skeleton.dispose(); const i = zombies.indexOf(z); if (i >= 0) zombies.splice(i, 1); }
function addStump(z, bone, y) { const s = new THREE.Mesh(stumpGeo, stumpMat); s.position.y = y; z.bones[bone].add(s); return s; }
function damageZombie(z, dmg, hit, dir, w, e = null) {
  if (z.dead) return;
  const brute = z.kind === 'brute', frac = dmg / z.maxHp, parts = e ? e.parts : { [hit.part]: dmg };
  z.hp -= dmg; z.flinch = Math.min(1, z.flinch + (brute ? 0.2 : 0.55)); z.flinchSide = Math.random() < 0.5 ? -1 : 1;
  S.points += 10; shopDirty = true;
  // geri itilme: gövdeye gelen kuvvet, kütleye göre (iri zombi zor kımıldar)
  const push = (w.id === 'shotgun' ? 3.2 : w.id === 'rifle' ? 1.1 : w.id === 'smg' ? 0.5 : 0.8) * Math.min(1.4, dmg / 45) * ((parts.torso ? 1 : 0) + (parts.head ? 0.5 : 0) + (parts.arm || parts.leg ? 0.25 : 0)) / (brute ? 3.5 : 1);
  if (e && e.dist < 4 && w.id === 'shotgun') z.kb.addScaledVector(_t2.set(dir.x, 0, dir.z).normalize(), push * 1.4); else z.kb.addScaledVector(_t2.set(dir.x, 0, dir.z).normalize(), push);
  if (z.kb.length() > 3) z.kb.setLength(3);
  // sendeleme: sert gövde vuruşu saldırıyı keser
  if ((parts.torso || parts.head) && z.state !== 'climb' && (frac > (brute ? 0.22 : 0.3) || (w.id === 'shotgun' && !brute) || (parts.head && !brute))) {
    z.stagger = z.staggerMax = brute ? 0.35 : w.id === 'shotgun' ? 0.7 : 0.45;
    if (z.state === 'attack' && z.atkP < 0.62) { z.atkP = 0; z.state = z.atkFrom === 'tear' ? 'tear' : 'chase'; }
  }
  // bacak: topallama kalıcı, sert vuruşta dizüstü çöker
  if (parts.leg && hit.limb) {
    const L = hit.limb; z.legDmg[L] += parts.leg;
    if (!z.limpSide || z.legDmg[L] >= z.legDmg[z.limpSide === 'L' ? 'L' : 'R']) z.limpSide = L;
    z.var.limp = Math.min(0.8, z.var.limp + parts.leg / z.maxHp * 1.1);
    if (!brute && !z.crawl && z.state !== 'climb' && z.kneel <= 0 && (parts.leg / z.maxHp > 0.25 || (z.legDmg[L] > z.maxHp * 0.45 && !z.knelt))) {
      z.kneel = z.kneelMax = rand(1.0, 1.4); z.kneelSide = L; z.knelt = true;
      if (z.state === 'attack') { z.atkP = 0; z.state = z.atkFrom === 'tear' ? 'tear' : 'chase'; }
    }
  }
  // kol: ağır hasarda kol sarkar
  if (parts.arm && hit.limb) { z.armDmg[hit.limb] += parts.arm; if (z.armDmg[hit.limb] > z.maxHp * 0.35) z.deadArm[hit.limb] = true; }
  // uzuv koparma (dirsek/diz altı, el, ayak)
  for (const hh of (e ? e.hits : [hit])) {
    if (!(hh.limb && hh.fore)) continue;
    const key = (hh.part === 'arm' ? 'arm' : 'leg') + hh.limb; z.limb[key] += dmg / (e ? e.hits.length : 1);
    if (!z.lost[key] && z.limb[key] > z.maxHp * 0.45 && z.hp > 0) {
      z.lost[key] = true; const bone = (hh.part === 'arm' ? 'fArm' : 'shin') + hh.limb;
      z.bones[bone].scale.setScalar(0.001); const st = addStump(z, hh.part === 'arm' ? 'uArm' + hh.limb : 'thigh' + hh.limb, hh.part === 'arm' ? -0.27 : -0.41);
      for (let i = 0; i < 4; i++) { const c = new THREE.Mesh(chunkGeo, chunkMat); c.scale.setScalar(rand(0.6, 1.3)); spawnDebris(c, hh.point, new V3(rand(-1.5, 1.5), rand(1, 3), rand(-1.5, 1.5)).addScaledVector(dir, 2), 5, { splat: true, floor: 0.02 }); }
      blood.emit(hh.point, UP, 24, 2.5, 0.8, 0.8); spray.emit(hh.point, dir, 20, 3, 0.5, 0.6);
      z.bleed.push({ obj: st, t: 3.0, k: 0 });
      if (hh.part === 'leg') { z.crawl = true; z.speed = 0.4; z.kneel = 0; if (z.state === 'attack') z.state = 'chase'; }
      break;
    }
  }
  if (z.hp <= 0) killZombie(z, hit, dir, w, e);
}
function killZombie(z, hit, dir, w, e = null) {
  z.dead = true; z.deadT = 0; z.state = 'dead';
  const head = hit.part === 'head' || !!(e && e.head);
  S.kills++; S.points += z.kind === 'brute' ? 250 : 60; if (head) { S.heads++; S.points += 40; }
  // kafa patlaması
  if (head && (w.id === 'shotgun' || w.id === 'rifle' || Math.random() < 0.55)) {
    const hp = (e && e.hits.find(h => h.part === 'head')) || hit;
    z.lost.head = true; z.bones.head.scale.setScalar(0.001); const st = addStump(z, 'neck', 0.1);
    blood.emit(hp.point, UP, 40, 3.2, 0.9, 0.9); spray.emit(hp.point, dir, 50, 5, 0.4, 0.7); mist.emit(hp.point, dir, 12, 1.2, 0.6, 0.7, -0.6);
    for (let i = 0; i < 6; i++) { const c = new THREE.Mesh(chunkGeo, chunkMat); c.scale.setScalar(rand(0.5, 1.2)); spawnDebris(c, hp.point, new V3(rand(-2, 2), rand(1.5, 3.5), rand(-2, 2)).addScaledVector(dir, 2.5), 6, { splat: true, floor: 0.02 }); }
    splatterBehind(hp.point, dir, 1.6);
    z.bleed.push({ obj: st, t: 2.5, k: 0 });
  }
  // ölüş biçimi: kafadan vurulan dizleri kırılıp çöker, yakın pompalı savurur, diğerleri devrilir
  const close = e && e.dist < 4.5;
  z.deathType = head && !z.crawl ? 'crumple' : (w.id === 'shotgun' && close) ? 'blown' : 'fall';
  _t.set(Math.sin(z.yaw), 0, Math.cos(z.yaw)); z.fallDir = z.deathType === 'crumple' ? 1 : _t.dot(dir) > 0 ? 1 : -1;
  if (z.crawl) z.fallDir = 1;
  if (z.deathType === 'blown') z.kb.addScaledVector(_t2.set(dir.x, 0, dir.z).normalize(), 2.2);
  z.startRotX = z.mesh.rotation.x; z.startY = z.mesh.position.y;
  if (z.slot) { z.slot.busy = null; z.slot = null; }
  shopDirty = true; drawWrist();
  z.poolT = z.deathType === 'crumple' ? 1.0 : 0.75;
}
// yere yayılan kan gölü
function updatePools(dt) {
  for (let i = growing.length - 1; i >= 0; i--) { const g = growing[i]; g.t += dt; const k = Math.min(1, g.t / g.dur); const s = g.s0 + (g.s1 - g.s0) * (1 - Math.pow(1 - k, 2)); g.m.scale.set(s, s, 1); if (k >= 1 || !g.m.visible) growing.splice(i, 1); }
}
function bloodPool(x, zz, size) { const m = decal(_t.set(x, 0.006, zz), UP, 0.15, bloodMat); growing.push({ m, t: 0, dur: rand(2.5, 4), s0: 0.15, s1: size }); }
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
    z.stagger = Math.max(0, z.stagger - dt); z.kneel = Math.max(0, z.kneel - dt);
    // geri itilme (ölüyken de kayar)
    if (z.kb.lengthSq() > 1e-4) { z.mesh.position.addScaledVector(z.kb, dt); z.kb.multiplyScalar(Math.exp(-dt * (z.dead ? 4 : 7))); if (!z.dead && z.state === 'chase') { const r = Math.hypot(z.mesh.position.x, z.mesh.position.z); if (r > ZONE.inner) { z.mesh.position.x *= ZONE.inner / r; z.mesh.position.z *= ZONE.inner / r; } } }
    // güdükten fışkıran kan (kalp atışıyla)
    for (let j = z.bleed.length - 1; j >= 0; j--) { const bl = z.bleed[j]; bl.t -= dt; bl.k += dt; if (bl.t <= 0) { z.bleed.splice(j, 1); continue; } if (Math.sin(bl.k * 9) > 0.2) { bl.obj.getWorldPosition(_t3); bl.obj.getWorldQuaternion(_q); _t2.set(0, -1, 0).applyQuaternion(_q); spray.emit(_t3, _t2, 2, 1.6 * Math.min(1, bl.t), 0.3, 0.5); } }
    // yaralı zombi yere kan damlatır
    if (!z.dead && z.wounds.length) { z.dripT -= dt; if (z.dripT < 0) { z.dripT = rand(0.5, 1.2) / Math.min(3, z.wounds.length); decal(_t.set(z.mesh.position.x + rand(-0.15, 0.15), 0.006, z.mesh.position.z + rand(-0.15, 0.15)), UP, rand(0.05, 0.12), bloodMat); } }
    if (z.dead) {
      z.deadT += dt;
      const delay = z.deathType === 'crumple' ? 0.36 : 0, dur = z.deathType === 'blown' ? 0.5 : z.deathType === 'crumple' ? 0.55 : 0.75;
      const k = clamp((z.deadT - delay) / dur, 0, 1), e = k * k;
      z.mesh.rotation.x = lerp(z.startRotX, z.fallDir * Math.PI / 2 * 0.97, e); z.mesh.position.y = lerp(z.startY, 0.1 * z.scale, e);
      if (!z.thudded && k >= 1) { z.thudded = true; sfx.thud(z.mesh.position, z.kind === 'brute'); dust.emit(_t.set(z.mesh.position.x, 0.1, z.mesh.position.z), UP, 6, 0.8, 0.9, 0.7, -1); }
      if (z.poolT > 0) { z.poolT -= dt; if (z.poolT <= 0) { const fd = z.deathType === 'crumple' ? 0.55 : 0.8; bloodPool(z.mesh.position.x + Math.sin(z.yaw) * z.fallDir * fd, z.mesh.position.z + Math.cos(z.yaw) * z.fallDir * fd, rand(0.9, 1.5) * (z.kind === 'brute' ? 1.3 : 1)); } }
      if (z.deadT > 9) z.mesh.position.y -= (z.deadT - 9) * 0.12;
      if (z.deadT > 11) { removeZombie(z); continue; }
      pose(z, dt); continue;
    }
    const stop = z.stagger > 0 || z.kneel > 0;
    const sp = stop ? 0 : z.speed * (1 - z.flinch * 0.6) * (1 - Math.min(0.8, z.var.limp) * 0.45);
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
      if (!stop) z.tearC += dt; if (z.tearC > z.tearT) { z.tearC = 0; tearPlank(b, z); }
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
      if (stop) { pose(z, dt); continue; }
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
  _t.copy(b.center); _t.y = p.rest.y; sfx.hammer(_t); buzz('L', 0.4, 40); buzz('R', 0.4, 40);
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
  for (const d of debris) scene.remove(d.mesh); debris.length = 0; for (const m of decals) m.visible = false; growing.length = 0; hapQ.L.length = hapQ.R.length = 0;
  for (const w of allW()) scene.remove(w.model.group);
  dropAllHeld(false); sup = null; repairHold.L = repairHold.R = null;
  Object.assign(pistolLv, { dmg: 0, mag: 0, rec: 0 });
  pistols = { L: makeWeapon('pistol', 'L', pistolLv), R: makeWeapon('pistol', 'R', pistolLv) }; longW = null;
  hand.L.item = hand.R.item = 'pistol'; shopSel = 'pistol';
  Object.assign(S, { state: 'break', paused: false, round: 0, points: 500, kills: 0, heads: 0, shots: 0, hits: 0, hp: 100, maxHp: 100, regenT: 0, breakT: 10, toSpawn: 0, repairs: 0, overT: 0, hurtFx: 0, vest: false });
  resetPlanks(); placeMenu3d(false);
  rig.position.set(0, 0, 0);
  showBanner('SON MEVZİ', 'İki elinde birer tabanca. Tezgâhtan uzun silah alabilirsin.', 4, '#e8d6b0');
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
  S.state = 'over'; S.hp = 0; S.overT = 0; sfx.gameOver(); dropAllHeld(); sup = null;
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
  if (id === 'sel_pistol' || id === 'sel_long') { shopSel = id.slice(4); sfx.ui(true); shopDirty = true; return; }
  const pay = c => { if (S.points < c) { sfx.ui(false); return false; } S.points -= c; return true; };
  if (id.startsWith('buy_')) {
    const gid = id.slice(4), sp = GUNS[gid]; if (longW && longW.id === gid) return;
    if (!pay(sp.price)) return;
    if (longW) scene.remove(longW.model.group);
    dropAllHeld(false); sup = null;
    for (const s of SIDES) if (hand[s].item === 'long') hand[s].item = 'pistol';
    longW = makeWeapon(gid);
    if (isXR()) hand[wSide()].item = 'long'; else { hand.R.item = 'long'; hand.L.item = null; }
    shopSel = 'long'; sfx.buy();
    showBanner(sp.name, isXR() ? 'Elinde. Omzuna götürüp yan tuşa basarsan sırtına asarsın.' : 'Elinde. 1: çift tabanca, 2: uzun silah.', 2.6, '#e8c070');
  } else if (id === 'ammo') { const w = longW; if (!w || !pay(w.spec.ammoPrice)) return; w.reserve = w.spec.reserve; drawCounter(w); sfx.buy(); }
  else if (id === 'vest') { if (S.vest || !pay(1500)) return; S.vest = true; S.maxHp = 150; S.hp = Math.min(150, S.hp + 50); sfx.buy(); }
  else if (id.startsWith('up_')) {
    const k = id.slice(3), u = UPG[k], targets = shopSel === 'long' ? [longW] : [pistols.L, pistols.R];
    const w = targets[0]; if (!w || w.lv[k] >= u.cost.length) return;
    const c = shopSel === 'pistol' ? Math.round(u.cost[w.lv[k]] * 1.4 / 50) * 50 : u.cost[w.lv[k]];
    if (!pay(c)) return; w.lv[k]++; // tabancalar aynı yükseltme kaydını paylaşır
    sfx.upgrade(); for (const t of targets) drawCounter(t);
    buzz('L', 0.6, 200); buzz('R', 0.6, 200);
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
// elde ne var: tabanca ↔ uzun silah (uzun silah aynı anda tek elde olabilir)
function setHand(side, item) {
  if (item === 'long' && (!longW || hand[otherSide(side)].item === 'long')) return false;
  if (hand[side].item === item) return false;
  if (sup && (sup.side === side || sup.gunSide === side)) sup = null;
  if (item) dropHeld(side, false);
  hand[side].item = item; repairHold[side] = null;
  sfx.clack(gloves[side].position, item ? 0.6 : 0.8, 0.4); buzz(side, 0.3, 40); shopDirty = true;
  return true;
}
function cycleHand(side) {
  const it = hand[side].item;
  if (it === 'pistol' && longW && hand[otherSide(side)].item !== 'long') setHand(side, 'long');
  else setHand(side, 'pistol');
}
function setDeskMode(m) {
  if (m === 'long' && !longW) return;
  for (const w of allW()) { w.reloadStep = null; w.reloadT = 0; }
  if (m === 'long') { hand.R.item = 'long'; hand.L.item = null; } else { hand.R.item = 'pistol'; hand.L.item = 'pistol'; }
  sfx.clack(camera.position, 0.6, 0.4); shopDirty = true;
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
function nearBrokenBar(pos) { let nb = null; for (const b of W.barricades) { _t3.set(b.center.x, 0.75, b.center.z); if (pos.distanceTo(_t3) < 0.85 && plankCount(b) < b.planks.length) nb = b; } return nb; }
// yan tuş (squeeze): bağlama göre kılıf, şarjör, destek, uzun silah, barikat
function squeezeDown(side, c) {
  const w = handW(side), os = otherSide(side), ow = handW(os);
  const rel = _t.copy(c.pos).sub(_head), fwd = rel.dot(_hf), hor = Math.hypot(rel.x, rel.z);
  const low = rel.y < -0.32 && hor < 0.55, shoulder = rel.y > -0.25 && fwd < 0.05 && hor < 0.4;
  const bar = nearBrokenBar(c.pos);
  if (w) {
    if (low) setHand(side, null); // silahı kılıfa / sırta koy, el boşalır
    else if (shoulder && hand[side].item === 'pistol' && longW && hand[os].item !== 'long') setHand(side, 'long');
    else if (shoulder && hand[side].item === 'long') setHand(side, 'pistol');
    else if (bar) repairHold[side] = { b: bar, t: 0 };
    return;
  }
  // boş el
  if (ow && ow.hand) {
    const G = ow.model.group;
    const fore = _t2.copy(ow.model.pts.fore).applyMatrix4(G.matrixWorld), rack = _t3.copy(ow.model.pts.rack).applyMatrix4(G.matrixWorld);
    if (ow.spec.reload === 'mag' && c.pos.distanceTo(rack) < 0.08) { sup = { side, gunSide: os, kind: 'rack', start: c.pos.clone(), done: false }; return; }
    if (c.pos.distanceTo(fore) < (ow.id === 'pistol' ? 0.12 : 0.16)) { sup = { side, gunSide: os, kind: 'fore', back: false }; buzz(side, 0.25, 20); return; }
    if (low && needsAmmo(ow) && !held[side].kind && ow.reserve > 0) { takeFromBelt(ow, side); return; }
  }
  if (low) setHand(side, 'pistol');
  else if (shoulder && longW && hand[os].item !== 'long') setHand(side, 'long');
  else if (bar) repairHold[side] = { b: bar, t: 0 };
}
function squeezeHold(side, c, dt) {
  if (sup && sup.side === side) {
    const w = handW(sup.gunSide);
    if (!w || !w.hand) { sup = null; return; }
    const G = w.model.group;
    if (sup.kind === 'rack' && !sup.done) {
      const back = _t.copy(c.pos).sub(sup.start).dot(_t2.set(0, 0, 1).applyQuaternion(G.quaternion));
      w.slideBack = clamp(back / 0.05, 0, 1);
      if (back > 0.045) { sup.done = true; rackSlide(w); }
    }
    if (sup.kind === 'fore' && w.id === 'shotgun') {
      // pompa: destek eli silah ekseni boyunca geri-ileri
      const fore0 = _t.copy(w.model.pts.fore); fore0.z = -0.38; fore0.applyMatrix4(G.matrixWorld);
      const along = _t2.copy(c.pos).sub(fore0).dot(_t3.set(0, 0, 1).applyQuaternion(G.quaternion));
      w.pumpOff = clamp(along, 0, 0.085);
      if (along > 0.065 && !sup.back) { sup.back = true; sfx.pump(w.muzzle, true); buzz(side, 0.3, 20); if (w.chamber || w.needsPump) { ejectCasing(w, true); w.chamber = false; w.needsPump = false; } }
      if (along < 0.02 && sup.back) { sup.back = false; sfx.pump(w.muzzle, false); buzz(side, 0.3, 20); if (!w.chamber && w.mag > 0) { w.mag--; w.chamber = true; } drawCounter(w); }
    }
  }
  const rh = repairHold[side];
  if (rh) {
    rh.t += dt; if ((rh.t * 10 | 0) % 3 === 0) buzz(side, 0.08, 10);
    _t.set(rh.b.center.x, 0.75, rh.b.center.z);
    if (c.pos.distanceTo(_t) > 1.0) repairHold[side] = null;
    else if (rh.t > 0.85) { rh.t = 0; if (!repairPlank(rh.b)) repairHold[side] = null; }
  }
}
function squeezeUp(side) {
  if (sup && sup.side === side) { const w = handW(sup.gunSide); if (w) w.pumpOff = 0; sup = null; }
  repairHold[side] = null;
  if (held[side].kind) dropHeld(side, true);
}
function handleXRInput(dt) {
  headFrame();
  let shopHover = null, menuHover = null;
  const menuUp = S.state === 'menu' || S.state === 'over' || S.paused || menu3d.mesh.visible;
  for (const c of ctrls) {
    if (!c.src || !c.src.gamepad) { c.laser.visible = false; c.dot.visible = false; continue; }
    ctrlPose(c);
    const side = c.src.handedness === 'left' ? 'L' : 'R', w = handW(side), os = otherSide(side);
    const now = c.src.gamepad.buttons.map(b => b.pressed);
    const down = i => now[i] && !c.btn[i], up = i => !now[i] && c.btn[i];
    const supporting = sup && sup.side === side;
    const ph = supporting ? null : panelUnderRay(c);
    const showLaser = ph && (ph.panel === menu3d || ph.hit.distance < 3.2);
    c.laser.visible = !!showLaser; c.dot.visible = !!showLaser;
    if (showLaser) { c.laser.scale.z = ph.hit.distance; c.dot.position.copy(ph.hit.point); if (ph.panel === shop) shopHover = ph.btn ? ph.btn.id : shopHover; else menuHover = ph.btn ? ph.btn.id : menuHover; }
    // tetik: her el kendi silahını ateşler
    if (down(0)) {
      if (showLaser && ph.btn && ph.btn.enabled) { (ph.panel === shop ? shopAction : menuAction)(ph.btn.id); buzz(side, 0.3, 20); }
      else if (w && !menuUp) { fire(w, side); c.autoHeld = true; }
    }
    if (w && now[0] && w.spec.auto && !showLaser && !menuUp && c.autoHeld) fire(w, side);
    if (up(0)) c.autoHeld = false;
    // B/Y basılı tut: sağda fener, solda duraklat
    if (down(5)) c.holdB = 0;
    if (now[5] && c.holdB >= 0) { c.holdB += dt; if (c.holdB > 0.6) { c.holdB = -1; if (side === 'L') { if (!menuUp) { S.paused = true; drawMenu3d('pause'); placeMenu3d(true); } } else { torchOn = !torchOn; sfx.clack(c.pos, 1.6, 0.25); } } }
    if (!now[5]) c.holdB = -1;
    if (menuUp) { c.btn = now; continue; }
    if (w) {
      if (down(4)) { if (cfg.easy) autoReload(w); else ejectMag(w); } // A/X: şarjörü çıkar
      if (down(5)) slideRelease(w); // B/Y: sürgüyü bırak / pompala
      hipReload(w, dt);
    }
    if (down(3)) cycleHand(side); // çubuğa bas: tabanca ↔ uzun silah
    if (down(1)) squeezeDown(side, c);
    if (now[1]) squeezeHold(side, c, dt);
    if (up(1)) squeezeUp(side);
    // boş eldeki şarjör/kovanı öbür silahın ağzına götür
    const h = held[side], ow = handW(os);
    if (h.kind && h.mesh && ow && h.w === ow && ow.hand) {
      const port = _t.copy(ow.model.pts.magwell).applyMatrix4(ow.model.group.matrixWorld);
      if (h.mesh.position.distanceTo(port) < 0.1) {
        let ok = false;
        if (h.kind === 'mag' && !ow.magIn) { insertMag(ow, h.rounds); ok = true; }
        else if (h.kind === 'shell' && ow.mag < cap(ow)) { insertShell(ow); ok = true; }
        if (ok) { scene.remove(h.mesh); h.kind = null; h.mesh = null; h.rounds = 0; h.w = null; buzz(side, 0.4, 30); }
      }
    }
    c.btn = now;
  }
  // hareket: öbür el çubuğu yürü, baskın el çubuğu dön
  const oc = handCtrl(oSide()), wc = handCtrl(wSide());
  if (oc && oc.src.gamepad && !S.paused && S.state !== 'over') {
    const ax = oc.src.gamepad.axes, mx = ax[2] || 0, my = ax[3] || 0;
    if (Math.hypot(mx, my) > 0.2) { const sp = 1.6 * dt; rig.position.addScaledVector(_hf, -my * sp).addScaledVector(_hr, mx * sp); }
  }
  if (wc && wc.src.gamepad) {
    const ax = wc.src.gamepad.axes, tx = ax[2] || 0;
    if (Math.abs(tx) > 0.7 && !wc.turned) { wc.turned = true; snapTurn(tx > 0 ? -Math.PI / 6 : Math.PI / 6); }
    if (Math.abs(tx) < 0.3) wc.turned = false;
  }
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
  if (S.state === 'menu') return;
  if (e.code === 'KeyR') for (const s of SIDES) { const w = handW(s); if (w) autoReload(w); }
  if (e.code === 'Digit1') setDeskMode('dual'); if (e.code === 'Digit2') setDeskMode('long');
  if (e.code === 'KeyQ') setDeskMode(hand.R.item === 'long' ? 'dual' : 'long');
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
  if (e.button === 0) { const h = deskPanelHit(); if (h && h.btn) { if (h.btn.enabled) shopAction(h.btn.id); return; } desk.fire = true; deskFire('R'); }
  if (e.button === 2) { if (handW('L')) { desk.fireL = true; deskFire('L'); } else desk.adsHeld = true; }
});
addEventListener('mouseup', e => { if (e.button === 0) desk.fire = false; if (e.button === 2) { desk.adsHeld = false; desk.fireL = false; } });
// sol tık sağ eldeki, sağ tık sol eldeki silah
function deskFire(s) {
  const w = handW(s); if (!w) return;
  if (w.reloadStep === 'shell') { w.reloadStep = null; w.reloadT = 0; if (!w.chamber) doPump(w); }
  if (w.reloadStep) return;
  fire(w, s);
}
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
  const w = handW('R');
  desk.ads = lerp(desk.ads, desk.adsHeld && !handW('L') ? 1 : 0, Math.min(1, dt * 12));
  desk.fovKick *= Math.exp(-dt * 14); camera.fov = lerp(75, 58, desk.ads) + desk.fovKick; camera.updateProjectionMatrix();
  // sekme toparlanması
  const kick = desk.kickP; desk.kickP = lerp(desk.kickP, 0, Math.min(1, dt * 9)); desk.pitch = clamp(desk.pitch + (kick - desk.kickP) * 0 + kick * dt * 22 * 0, -1.35, 1.35);
  desk.shake *= Math.exp(-dt * 22); const sh = desk.shake;
  camera.rotation.set(desk.pitch + desk.kickP + rand(-sh, sh), desk.yaw + rand(-sh, sh), rand(-sh, sh) * 1.5, 'YXZ');
  if (!S.paused && S.state !== 'over') {
    const f = (desk.keys.KeyW ? 1 : 0) - (desk.keys.KeyS ? 1 : 0), s = (desk.keys.KeyD ? 1 : 0) - (desk.keys.KeyA ? 1 : 0);
    if (f || s) { const sp = (desk.keys.ShiftLeft ? 2.6 : 1.7) * dt; rig.position.x += (-Math.sin(desk.yaw) * f + Math.cos(desk.yaw) * s) * sp; rig.position.z += (-Math.cos(desk.yaw) * f - Math.sin(desk.yaw) * s) * sp; desk.bob += dt * 9; }
    if (desk.fire && w && w.spec.auto && !w.reloadStep) fire(w, 'R');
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
const ammoOf = w => w.id === 'shotgun' ? w.mag + (w.chamber ? 1 : 0) : (w.magIn ? w.mag : 0) + (w.chamber ? 1 : 0);
const lowAmmo = w => ammoOf(w) <= Math.max(2, cap(w) * 0.25);
function updateHud() {
  const hud = $('hud'); if (isXR() || S.state === 'menu') { hud.hidden = true; return; } hud.hidden = false;
  const wl = handW('L'), wr = handW('R'), ws = [wl, wr].filter(Boolean); if (!ws.length) return;
  $('hRound').textContent = S.round || '–';
  $('hPts').textContent = S.points;
  $('hHp').style.width = (S.hp / S.maxHp * 100).toFixed(1) + '%';
  $('hHp').style.background = S.hp / S.maxHp > 0.5 ? '#6fd36a' : S.hp / S.maxHp > 0.25 ? '#f0b040' : '#ff4a3a';
  const res = w => w.reserve === Infinity ? '∞' : w.reserve;
  if (wl && wr) { $('hGun').textContent = wl.id === wr.id ? `${wr.spec.name} ×2` : `${wl.spec.name} + ${wr.spec.name}`; $('hAmmo').textContent = `${ammoOf(wl)} | ${ammoOf(wr)} / ${res(wr)}`; }
  else { $('hGun').textContent = ws[0].spec.name; $('hAmmo').textContent = ammoOf(ws[0]) + ' / ' + res(ws[0]); }
  $('hAmmo').className = ws.some(lowAmmo) ? 'low' : '';
  let tip = '';
  if (ws.some(w => w.reloadStep)) tip = 'Dolduruluyor…';
  else if (ws.some(w => !w.chamber && (w.id !== 'shotgun' ? (!w.magIn || w.mag === 0) : w.mag === 0))) tip = ws.some(w => w.reserve > 0) ? 'R: doldur' : 'Cephane bitti · tezgâhtan al ya da 1: tabancalar';
  const sh = deskPanelHit(); if (sh) tip = sh.btn ? (sh.btn.enabled ? 'Tıkla ya da E: ' + (sh.btn.id.startsWith('up_') ? 'yükselt' : sh.btn.id.startsWith('sel_') ? 'seç' : sh.btn.id === 'ready' ? 'round\'u başlat' : 'satın al') : 'Yetersiz puan') : 'Tezgâh';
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
  S.time += dt; updateHaptics(dt);
  const xr = isXR();
  if (!S.paused) {
    if (xr) handleXRInput(dt); else updateDesktop(dt);
    if (S.state !== 'menu' && S.state !== 'over') confinePlayer();
    updateHands(dt);
    updateAutoReload(dt);
    if (S.state === 'round' || S.state === 'break' || S.state === 'over') { updateRound(dt); updateZombies(dt); }
    updatePlanks(dt); updateDebris(dt);
    blood.update(dt); spray.update(dt); mist.update(dt); updatePools(dt); sparks.update(dt); dust.update(dt); smoke.update(dt);
    for (const t of tracers) if (t.life > 0) { t.life -= dt; if (t.life <= 0) t.m.visible = false; }
  } else if (xr) handleXRInput(dt);
  for (const u of W.updaters) u(dt);
  for (const s of SIDES) { const f = flashes[s]; if (f.t > 0) { f.t -= dt; if (f.t <= 0) f.g.visible = false; } }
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
      S.state = 'menu'; S.paused = false; placeMenu3d(false); dropAllHeld(false); sup = null;
      for (const z of [...zombies]) removeZombie(z); showHtmlMenu();
    });
    $('menu').classList.add('hide'); $('deskhelp').hidden = true;
    S.state = 'menu'; rig.position.set(0, 0, 0);
    setTimeout(() => { drawMenu3d('lobby'); placeMenu3d(true); }, 400);
  } catch (e) { $('xrinfo').textContent = 'VR başlatılamadı: ' + (e && e.message ? e.message : e); $('xrinfo').className = 'bad'; }
});
// başlangıç: menünün arkasında tek bir tabanca görünsün diye hazırlık
pistols = { L: makeWeapon('pistol', 'L', pistolLv), R: makeWeapon('pistol', 'R', pistolLv) };
syncHtml(); checkXR(); drawShop(); drawWrist();
window.__zb = {
  S, cfg, get weapons() { return allW(); }, get pistols() { return pistols; }, get longW() { return longW; }, hand, handW, zombies, W, scene, camera, renderer, rig, ctrls, desk, held,
  startGame, nextRound, spawnZombie, fire, shopAction, menuAction, damageZombie, hurt, setHand, cycleHand, setDeskMode, autoReload, ejectMag, insertMag, rackSlide, doPump, takeFromBelt, hipReload,
  drawMenu3d, placeMenu3d, menu3d, shop, frame, update, sim, killZombie, worldHit, blood, spray, decals, hapQ, growing, get sup() { return sup; }, set sup(v) { sup = v; }, repairPlank, tearPlank, plankCount, muzzleW, dirW, gloves, belt
};
