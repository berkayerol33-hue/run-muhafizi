// Çelik Eldiven — özgün WebXR boks ve fitness oyunu (three.js r170, MIT)
import * as THREE from './three.module.js';
import * as D from './dokular.js';
import { Boxer, makeGloveGeo } from './boksor.js';
import { buildArena, buildEnvMap, RING } from './arena.js';
import { Ses } from './ses.js';

const V3 = THREE.Vector3, UP = new V3(0, 1, 0);
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const rand = (a, b) => a + Math.random() * (b - a);
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (k, dt) => 1 - Math.exp(-k * dt);
const angLerp = (a, b, t) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * t; };
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
};

// ================= Veriler =================
export const RAKIPLER = [
  { id: 'emre', ad: 'Emre Kaplan', lakap: 'Çaylak', zorluk: 'Kolay', skin: 0xe2b590, trunks: 0x2a63c9, trimC: [2.4, 2.4, 2.4], glove: 0x1f56c4, headgear: 0x1f56c4, build: 1.0, boy: 0.98,
    tele: 0.78, strike: 0.27, block: 0.22, slip: 0.08, react: 0.34, gap: [2.0, 3.4], combo: [1, 2], dmg: 6, hp: 85, minSpeed: 1.3, assist: true },
  { id: 'selim', ad: 'Selim Akın', lakap: 'Rüzgâr', zorluk: 'Orta', skin: 0xc98d62, trunks: 0x16161a, trimC: [6, 4.6, 1.2], glove: 0xb3141c, headgear: 0x8e1118, build: 0.97, boy: 1.0,
    tele: 0.52, strike: 0.21, block: 0.4, slip: 0.25, react: 0.46, gap: [1.3, 2.5], combo: [1, 3], dmg: 9, hp: 105, minSpeed: 1.55 },
  { id: 'bora', ad: 'Bora Demir', lakap: 'Kaya', zorluk: 'Zor', skin: 0x8c5b3d, trunks: 0x7d1111, trimC: [2.2, 2.2, 2.2], glove: 0x1a1a1c, headgear: 0x232326, build: 1.12, boy: 1.04,
    tele: 0.38, strike: 0.185, block: 0.5, slip: 0.2, react: 0.56, gap: [0.9, 2.0], combo: [2, 4], dmg: 12, hp: 125, minSpeed: 1.75 }
];
const ANTRENOR = { ad: 'Nihat Hoca', skin: 0xd5a07a, shirt: 0x30353d, trunks: 0x22262c, glove: 0x1b1b1d, hair: 0x2b2522, build: 1.04, boy: 1.0 };
const PUNCH_TR = { jab: 'DİREKT', cross: 'KROS', straight: 'DÜZ', hook: 'KROŞE', upper: 'APARKAT', body: 'GÖVDE' };
const SAY_TR = ['', 'bir', 'iki', 'üç', 'dört', 'beş', 'altı'];

const ayar = Object.assign({ mod: 'mac', rakip: 1, raunt: 3, sure: 120, kilo: 70, solak: false, perf: false, ses: true }, store.get('ce_ayar', {}));
const saveAyar = () => store.set('ce_ayar', ayar);

// ================= Çizici ve sahne =================
const renderer = window.__mkRenderer ? window.__mkRenderer(THREE)
  : new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = !ayar.perf;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
if (renderer.xr.setFoveation) renderer.xr.setFoveation(1);
if (renderer.xr.setFramebufferScaleFactor) renderer.xr.setFramebufferScaleFactor(ayar.perf ? 0.85 : 1.0);
$('stage').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b0c0f);
scene.fog = new THREE.FogExp2(0x15161b, 0.034);
try { if (!window.__noEnv) { scene.environment = buildEnvMap(renderer); scene.environmentIntensity = 0.55; } } catch (e) { console.warn('env', e); }
const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.03, 70);
camera.position.set(0, 1.65, 0);
const rig = new THREE.Group(); rig.add(camera); scene.add(rig);

const tex = { skin: D.skin(), leather: D.leather(), fabric: D.fabric() };
const arena = buildArena(scene, { perf: ayar.perf, tex });
const sfx = new Ses(); sfx.on = ayar.ses;

// ================= Oyuncu eldivenleri =================
const pGloveMat = new THREE.MeshStandardMaterial({ color: 0xc22a1c, roughness: 0.3, metalness: 0.02, vertexColors: true, normalMap: tex.leather.normalMap, normalScale: new THREE.Vector2(0.5, 0.5) });
const gloves = ['L', 'R'].map((side, i) => {
  const holder = new THREE.Group();
  const m = new THREE.Mesh(makeGloveGeo(i === 0 ? -1 : 1), pGloveMat);
  m.rotation.y = Math.PI; m.position.z = -0.012; m.castShadow = true;
  holder.add(m); scene.add(holder);
  return { side, i, holder, mesh: m, pos: new V3(), prev: new V3(), vel: new V3(), speed: 0, hist: [], cool: 0, armed: true, threat: false, fast: false, ok: false, src: null };
});
const GLOVE_R = 0.062;

// ================= XR kumandaları =================
const ctrls = [0, 1].map(i => {
  const c = { i, ray: renderer.xr.getController(i), grip: renderer.xr.getControllerGrip(i), hand: renderer.xr.getHand(i), src: null, btn: [] };
  rig.add(c.ray, c.grip, c.hand);
  for (const o of [c.ray, c.grip, c.hand]) {
    o.addEventListener('connected', e => { c.src = e.data; });
    o.addEventListener('disconnected', () => { c.src = null; });
  }
  c.ray.addEventListener('selectstart', () => onTrigger(c));
  // menü işaretçisi
  const lg = new THREE.BufferGeometry().setFromPoints([new V3(0, 0, 0), new V3(0, 0, -1)]);
  c.laser = new THREE.Line(lg, new THREE.LineBasicMaterial({ color: 0xffb36b, transparent: true, opacity: 0.8 }));
  c.laser.visible = false; c.ray.add(c.laser);
  return c;
});
const isXR = () => renderer.xr.isPresenting;
function ctrlFor(side) {
  const h = side === 'L' ? 'left' : 'right';
  for (const c of ctrls) if (c.src && c.src.handedness === h) return c;
  return null;
}
function buzz(side, v, ms) {
  const c = ctrlFor(side); if (!c || !c.src || !c.src.gamepad) return;
  try { const h = c.src.gamepad.hapticActuators && c.src.gamepad.hapticActuators[0]; if (h && h.pulse) h.pulse(clamp(v, 0, 1), ms); } catch (e) {}
}

// ================= Baş ve vücut =================
const _head = new V3(), _hf = new V3(), _hr = new V3(), _tmp = new V3(), _tmp2 = new V3(), _tmp3 = new V3(), _q = new THREE.Quaternion(), _m4 = new THREE.Matrix4();
function headPos(out) {
  if (isXR()) return out.setFromMatrixPosition(renderer.xr.getCamera().matrixWorld);
  return camera.getWorldPosition(out);
}
function headQuat(out) {
  if (isXR()) { renderer.xr.getCamera().matrixWorld.decompose(_tmp3, out, _tmp2); return out; }
  return camera.getWorldQuaternion(out);
}
function headFrame() {
  headPos(_head);
  headQuat(_q);
  _hf.set(0, 0, -1).applyQuaternion(_q); _hf.y = 0;
  if (_hf.lengthSq() < 1e-5) _hf.set(0, 0, -1);
  _hf.normalize();
  _hr.crossVectors(_hf, UP).normalize();
}
// başın merkezi gözlerin biraz gerisinde
function headCenter(out) { headFrame(); return out.copy(_head).addScaledVector(_hf, -0.06).addScaledVector(UP, -0.03); }

// ================= Masaüstü denetimi =================
const desk = { keys: {}, mx: 0, my: 0, off: new V3(), anim: [null, null], guard: false, yaw: 0, pitch: 0 };
const deskGuard = [[new V3(-0.17, -0.13, -0.34), new V3(0.15, -0.15, -0.27)], [new V3(-0.075, -0.035, -0.25), new V3(0.075, -0.04, -0.25)]];
function deskPunch(hand, type) {
  if (isXR() || desk.anim[hand]) return;
  if (!['fight', 'train', 'intro'].includes(state) || paused) return;
  const dur = type === 'upper' ? 0.36 : type === 'hook' ? 0.4 : 0.3;
  // hedef: fare doğrultusunda rakibin başına olan uzaklık kadar ileri
  const rc = new THREE.Raycaster(); rc.setFromCamera(new THREE.Vector2(desk.mx, desk.my), camera);
  headPos(_tmp);
  let dist = 0.75;
  let tgt = null;
  if (state === 'train' && tr.cur && tr.cur.kind === 'punch') {
    // pens antrenmanında doğru ele göre pense yönel
    tgt = actor.boxer.handW[tr.cur.mitt].clone();
  } else if (actor && !actor.trainer) {
    const h = actor.boxer.headW;
    dist = clamp(_tmp.distanceTo(h) + 0.05, 0.45, 0.82);
    // fare başa yakınsa hafif nişan yardımı
    if (rc.ray.distanceToPoint(h) < 0.3) tgt = h.clone().addScaledVector(rc.ray.direction, 0.06);
  }
  if (!tgt) tgt = rc.ray.origin.clone().addScaledVector(rc.ray.direction, dist);
  if (type === 'upper') tgt.y -= 0.05;
  desk.anim[hand] = { type, t: 0, dur, tgt, from: gloves[hand].pos.clone() };
}
function deskUpdate(dt) {
  // baş kaçışı
  const k = desk.keys;
  const want = _tmp.set((k.KeyD ? 0.24 : 0) - (k.KeyA ? 0.24 : 0), (k.KeyS || k.ControlLeft) ? -0.3 : 0, 0);
  desk.off.lerp(want, damp(14, dt));
  desk.guard = !!k.Space;
  desk.yaw = lerp(desk.yaw, -desk.mx * 0.38, damp(8, dt));
  desk.pitch = lerp(desk.pitch, desk.my * 0.22, damp(8, dt));
  camera.position.set(desk.off.x, 1.65 + desk.off.y, 0);
  camera.rotation.set(desk.pitch, desk.yaw, -desk.off.x * 0.4, 'YXZ');
  camera.updateMatrixWorld();
  for (let h = 0; h < 2; h++) {
    const g = gloves[h];
    const guard = _tmp2.copy(deskGuard[desk.guard ? 1 : 0][h]).applyMatrix4(camera.matrixWorld);
    const a = desk.anim[h];
    if (a) {
      a.t += dt;
      const s = a.t / a.dur, out = 0.38;
      if (s < out) {
        const e = 1 - Math.pow(1 - s / out, 2);
        const ctl = _tmp3.copy(a.from).lerp(a.tgt, 0.5);
        camera.getWorldDirection(_tmp); const right = _tmp.cross(UP).normalize();
        if (a.type === 'hook') ctl.addScaledVector(right, h === 0 ? -0.38 : 0.38).y += 0.02;
        if (a.type === 'upper') ctl.y -= 0.32;
        bez(a.from, ctl, a.tgt, e, g.pos);
      } else {
        const e = (s - out) / (1 - out);
        g.pos.lerpVectors(a.tgt, guard, e * e * (3 - 2 * e));
      }
      if (s >= 1) desk.anim[h] = null;
    } else g.pos.lerp(guard, damp(16, dt));
    // eldiveni kameraya göre yönlendir
    g.holder.position.copy(g.pos);
    g.holder.quaternion.copy(camera.quaternion).multiply(_q.setFromEuler(new THREE.Euler(0.15, h === 0 ? -0.12 : 0.12, 0)));
  }
}
function bez(a, c, b, t, out) {
  const u = 1 - t;
  return out.set(u * u * a.x + 2 * u * t * c.x + t * t * b.x, u * u * a.y + 2 * u * t * c.y + t * t * b.y, u * u * a.z + 2 * u * t * c.z + t * t * b.z);
}

// ================= Oyuncu durumu =================
const P = { hp: 100, st: 100, kd: 0, kcal: 0, inten: 0, standY: 1.62, combo: 0, comboT: 0, maxCombo: 0, landed: 0, thrown: 0, dmgDealt: 0, dmgTaken: 0, dodges: 0, blocks: 0, getUp: 0, hurtT: 0, rounds: [] };
function resetPlayer() {
  Object.assign(P, { hp: 100, st: 100, kd: 0, kcal: 0, combo: 0, comboT: 0, maxCombo: 0, landed: 0, thrown: 0, dmgDealt: 0, dmgTaken: 0, dodges: 0, blocks: 0, getUp: 0, hurtT: 0, rounds: [] });
}
function curRound() { return P.rounds[round - 1] || (P.rounds[round - 1] = { dealt: 0, taken: 0, kdFor: 0, kdAgainst: 0 }); }

// ================= Görsel geri bildirim =================
// darbe yiyince kızaran kenarlar ve yere düşünce kararan görüntü
const vig = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.7), new THREE.MeshBasicMaterial({ map: D.vignette(), transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false }));
vig.position.z = -0.12; vig.renderOrder = 999; camera.add(vig);
const fade = new THREE.Mesh(new THREE.SphereGeometry(0.25, 16, 12), new THREE.MeshBasicMaterial({ color: 0x050507, side: THREE.BackSide, transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false }));
fade.renderOrder = 1000; camera.add(fade);
let vigA = 0, fadeA = 0, fadeTarget = 0;

// ter damlaları
const DROPS = 48;
const drops = new THREE.InstancedMesh(new THREE.SphereGeometry(0.006, 6, 5), new THREE.MeshStandardMaterial({ color: 0xe8f2ff, roughness: 0.05, transparent: true, opacity: 0.75 }), DROPS);
drops.frustumCulled = false; scene.add(drops);
const dropS = Array.from({ length: DROPS }, () => ({ p: new V3(), v: new V3(), life: 0 }));
let dropI = 0;
function spray(at, dir, n = 8) {
  for (let k = 0; k < n; k++) {
    const d = dropS[dropI++ % DROPS];
    d.p.copy(at); d.v.copy(dir).multiplyScalar(rand(0.6, 1.6)).add(_tmp.set(rand(-0.6, 0.6), rand(0.2, 1.2), rand(-0.6, 0.6)));
    d.life = rand(0.4, 0.8);
  }
}
const _dm = new THREE.Matrix4(), _ds = new V3();
function updateDrops(dt) {
  for (let i = 0; i < DROPS; i++) {
    const d = dropS[i];
    if (d.life > 0) { d.life -= dt; d.v.y -= 9.8 * dt; d.p.addScaledVector(d.v, dt); }
    const s = d.life > 0 ? clamp(d.life * 2, 0.2, 1) : 0;
    _dm.compose(d.p, _q.identity(), _ds.set(s, s * 1.3, s)); drops.setMatrixAt(i, _dm);
  }
  drops.instanceMatrix.needsUpdate = true;
}

// yüzen yazılar
function textCanvas(w, h) { const c = D.mkCanvas(w, h); return { c, x: c.getContext('2d') }; }
const floaters = Array.from({ length: 10 }, () => {
  const { c, x } = textCanvas(256, 80);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false, fog: false }));
  s.scale.set(0.32, 0.1, 1); s.visible = false; s.renderOrder = 900; scene.add(s);
  return { s, c, x, t, life: 0, v: new V3() };
});
let floatI = 0;
function floatText(text, at, color = '#ffffff', size = 1) {
  const f = floaters[floatI++ % floaters.length];
  f.x.clearRect(0, 0, 256, 80);
  f.x.font = 'bold 50px Arial, sans-serif'; f.x.textAlign = 'center'; f.x.textBaseline = 'middle';
  f.x.lineWidth = 8; f.x.strokeStyle = 'rgba(0,0,0,0.75)'; f.x.strokeText(text, 128, 42);
  f.x.fillStyle = color; f.x.fillText(text, 128, 42);
  f.t.needsUpdate = true;
  f.s.position.copy(at); f.s.scale.set(0.32 * size, 0.1 * size, 1); f.s.visible = true; f.s.material.opacity = 1;
  f.life = 1.0; f.v.set(rand(-0.05, 0.05), 0.35, rand(-0.05, 0.05));
}
function updateFloaters(dt) {
  for (const f of floaters) if (f.life > 0) {
    f.life -= dt; f.s.position.addScaledVector(f.v, dt); f.s.material.opacity = clamp(f.life * 2, 0, 1);
    if (f.life <= 0) f.s.visible = false;
  }
}

// büyük orta yazı
const center = (() => {
  const { c, x } = textCanvas(1024, 300);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.38), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthTest: false, depthWrite: false, fog: false }));
  m.renderOrder = 950; m.visible = false; scene.add(m);
  return { c, x, t, m, life: 0, hold: 0 };
})();
function say(text, sub = '', color = '#ffffff', hold = 1.4) {
  const { x } = center;
  x.clearRect(0, 0, 1024, 300);
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = 'bold 150px Arial, sans-serif'; x.lineWidth = 16; x.strokeStyle = 'rgba(0,0,0,0.7)';
  x.strokeText(text, 512, 120); x.fillStyle = color; x.fillText(text, 512, 120);
  if (sub) { x.font = 'bold 54px Arial, sans-serif'; x.lineWidth = 10; x.strokeText(sub, 512, 245); x.fillStyle = '#f3e9d6'; x.fillText(sub, 512, 245); }
  center.t.needsUpdate = true; center.m.visible = true; center.life = hold + 0.4; center.hold = hold;
  placeInFront(center.m, 1.6, 0.18);
}
function placeInFront(obj, dist, dy, yawOnly = true) {
  headFrame();
  obj.position.copy(_head).addScaledVector(_hf, dist); obj.position.y += dy;
  obj.lookAt(_head.x, obj.position.y, _head.z);
}

// ================= Skor tabelası =================
const board = (() => {
  const { c, x } = textCanvas(1024, 400);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.586), new THREE.MeshBasicMaterial({ map: t, transparent: true, fog: false }));
  m.renderOrder = 800; m.visible = false; scene.add(m);
  return { c, x, t, m, yaw: 0, dirty: true, timer: 0 };
})();
function bar(x, px, py, w, h, v, col, label, right) {
  x.fillStyle = 'rgba(255,255,255,0.12)'; x.fillRect(px, py, w, h);
  x.fillStyle = col;
  const vw = w * clamp(v, 0, 1);
  if (right) x.fillRect(px + w - vw, py, vw, h); else x.fillRect(px, py, vw, h);
  if (label) { x.fillStyle = '#fff'; x.font = 'bold 26px Arial, sans-serif'; x.textAlign = right ? 'right' : 'left'; x.fillText(label, right ? px + w : px, py - 18); }
}
function fmtT(s) { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
function drawBoard() {
  const { x } = board;
  x.clearRect(0, 0, 1024, 400);
  x.fillStyle = 'rgba(10,12,16,0.82)'; x.beginPath(); x.roundRect ? x.roundRect(6, 6, 1012, 388, 26) : x.rect(6, 6, 1012, 388); x.fill();
  x.strokeStyle = 'rgba(196,88,31,0.9)'; x.lineWidth = 5; x.stroke();
  x.textBaseline = 'middle';
  if (mode === 'mac') {
    const d = actor && actor.def;
    x.textAlign = 'center'; x.fillStyle = '#c4581f'; x.font = 'bold 34px Arial, sans-serif';
    x.fillText(state === 'rest' ? 'DİNLENME' : 'RAUNT ' + Math.max(1, round) + ' / ' + ayar.raunt, 512, 52);
    x.fillStyle = '#fff'; x.font = 'bold 92px Arial, sans-serif';
    x.fillText(fmtT(state === 'rest' ? restT : roundT), 512, 130);
    bar(x, 40, 110, 360, 34, P.hp / 100, P.hp > 35 ? '#3fbf6f' : '#e0483a', 'SEN', false);
    bar(x, 40, 158, 360, 12, P.st / 100, '#e9c04a', '', false);
    if (actor) {
      bar(x, 624, 110, 360, 34, actor.hp / actor.maxHp, actor.hp / actor.maxHp > 0.35 ? '#3fbf6f' : '#e0483a', d.ad.toUpperCase(), true);
      bar(x, 624, 158, 360, 12, actor.st / 100, '#e9c04a', '', true);
    }
    x.font = 'bold 30px Arial, sans-serif'; x.textAlign = 'left'; x.fillStyle = '#d8d2c6';
    x.fillText('İsabet ' + P.landed + ' / ' + Math.max(P.thrown, P.landed), 40, 222);
    x.fillText('Blok ' + P.blocks + '   Kaçış ' + P.dodges, 40, 262);
    x.textAlign = 'right';
    x.fillText('Yere düşürme ' + (actor ? actor.kd : 0) + ' – ' + P.kd, 984, 222);
    if (P.combo > 1) { x.fillStyle = '#ffb36b'; x.fillText('Seri x' + P.combo, 984, 262); }
  } else {
    x.textAlign = 'center'; x.fillStyle = '#c4581f'; x.font = 'bold 34px Arial, sans-serif';
    x.fillText(state === 'rest' ? 'DİNLENME' : 'PENS • SET ' + Math.max(1, round) + ' / ' + ayar.raunt, 512, 52);
    x.fillStyle = '#fff'; x.font = 'bold 92px Arial, sans-serif';
    x.fillText(fmtT(state === 'rest' ? restT : roundT), 512, 130);
    x.textAlign = 'left'; x.font = 'bold 30px Arial, sans-serif'; x.fillStyle = '#d8d2c6';
    x.fillText('PUAN', 40, 92); x.font = 'bold 64px Arial, sans-serif'; x.fillStyle = '#fff'; x.fillText(String(tr.score), 40, 150);
    x.font = 'bold 30px Arial, sans-serif'; x.fillStyle = '#d8d2c6';
    const tot = tr.hits + tr.miss;
    x.fillText('İsabet %' + (tot ? Math.round(tr.hits / tot * 100) : 0) + '   Mükemmel ' + tr.perfect, 40, 222);
    x.fillText('Eğilme ' + tr.ducks + '/' + tr.duckTot, 40, 262);
    x.textAlign = 'right';
    x.fillText('SERİ', 984, 92); x.font = 'bold 64px Arial, sans-serif'; x.fillStyle = tr.combo > 4 ? '#ffb36b' : '#fff'; x.fillText('x' + tr.combo, 984, 150);
  }
  // kalori şeridi
  x.textAlign = 'center'; x.font = 'bold 34px Arial, sans-serif'; x.fillStyle = '#ffd38a';
  x.fillText('🔥 ' + P.kcal.toFixed(1) + ' kcal  •  yoğunluk ' + intensityLabel(), 512, 340);
  board.t.needsUpdate = true;
}
function intensityLabel() { const v = P.inten; return v < 0.5 ? 'hafif' : v < 1.0 ? 'orta' : v < 1.6 ? 'yüksek' : 'çok yüksek'; }
function updateBoard(dt) {
  if (!board.m.visible) return;
  headFrame();
  const want = Math.atan2(_hf.x, _hf.z);
  board.yaw = angLerp(board.yaw, want, damp(1.2, dt));
  const d = 2.7;
  board.m.position.set(_head.x + Math.sin(board.yaw) * d, P.standY + 0.62, _head.z + Math.cos(board.yaw) * d);
  board.m.lookAt(_head.x, board.m.position.y - 0.25, _head.z);
  board.timer -= dt;
  if (board.timer <= 0) { board.timer = 0.12; drawBoard(); }
}

// ================= Menü paneli (VR içinde) =================
const ui = (() => {
  const W = 1024, H = 720, { c, x } = textCanvas(W, H);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9 * H / W), new THREE.MeshBasicMaterial({ map: t, transparent: true, fog: false, side: THREE.DoubleSide }));
  m.renderOrder = 960; m.visible = false; scene.add(m);
  return { W, H, c, x, t, m, btns: [], hover: [null, null, null], screen: '', title: '', lines: [], cool: 0 };
})();
function rakipLabel() { const d = RAKIPLER[ayar.rakip]; return ayar.mod === 'mac' ? `${d.ad} "${d.lakap}" • ${d.zorluk}` : `Zorluk: ${d.zorluk}`; }
function buildUI(screen) {
  ui.screen = screen; ui.btns = [];
  const B = (id, label, y, h = 74, w = 760, primary = false) => ui.btns.push({ id, label, x: (ui.W - w) / 2, y, w, h, primary });
  if (screen === 'lobby') {
    ui.title = 'ÇELİK ELDİVEN'; ui.lines = ['Etrafında en az 2 × 2 m boş alan olsun, bilek kayışlarını tak.', 'Seçmek için düğmeye yumruk at ya da tetikle işaretle.'];
    B('mod', 'Mod: ' + (ayar.mod === 'mac' ? 'Maç' : 'Pens antrenmanı'), 210);
    B('rakip', (ayar.mod === 'mac' ? 'Rakip: ' : '') + rakipLabel(), 298);
    B('raunt', (ayar.mod === 'mac' ? 'Raunt: ' : 'Set: ') + ayar.raunt + ' × ' + fmtT(ayar.sure), 386);
    B('durus', 'Duruş: ' + (ayar.solak ? 'Solak (sağ önde)' : 'Ortodoks (sol önde)'), 474);
    B('basla', 'BAŞLA', 572, 96, 470, true);
    B('cik', isXR() ? 'VR\'dan çık' : 'Menüye dön', 572, 96, 240);
    ui.btns[4].x = 110; ui.btns[5].x = 110 + 470 + 30;
  } else if (screen === 'pause') {
    ui.title = 'DURAKLATILDI'; ui.lines = ['Kalori sayacı da duruyor.'];
    B('devam', 'Devam et', 250, 96, 600, true); B('yeniden', 'Yeniden başla', 370); B('menu', 'Ana menü', 470);
  } else if (screen === 'end') {
    B('tekrar', 'Tekrar', 590, 96, 360, true); B('menu', 'Ana menü', 590, 96, 360);
    ui.btns[0].x = 132; ui.btns[1].x = 532;
  }
  drawUI();
}
function drawUI() {
  const { x, W, H } = ui;
  x.clearRect(0, 0, W, H);
  x.fillStyle = 'rgba(12,13,17,0.9)'; x.beginPath(); x.roundRect ? x.roundRect(4, 4, W - 8, H - 8, 30) : x.rect(4, 4, W - 8, H - 8); x.fill();
  x.strokeStyle = '#c4581f'; x.lineWidth = 6; x.stroke();
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillStyle = '#fff3de'; x.font = 'bold 66px Arial, sans-serif'; x.fillText(ui.title, W / 2, 74);
  x.font = '28px Arial, sans-serif'; x.fillStyle = '#c9c1b2';
  ui.lines.forEach((l, i) => x.fillText(l, W / 2, 132 + i * 36));
  for (const b of ui.btns) {
    const hov = ui.hover.includes(b);
    x.fillStyle = b.primary ? (hov ? '#ff8a3d' : '#c4581f') : (hov ? '#3a3f4a' : '#23262e');
    x.beginPath(); x.roundRect ? x.roundRect(b.x, b.y, b.w, b.h, 16) : x.rect(b.x, b.y, b.w, b.h); x.fill();
    if (hov) { x.strokeStyle = '#ffd6a8'; x.lineWidth = 4; x.stroke(); }
    x.fillStyle = b.primary ? '#1e0e04' : '#f1ebe0'; x.font = (b.primary ? 'bold 44px' : 'bold 32px') + ' Arial, sans-serif';
    x.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2 + 2);
  }
  ui.t.needsUpdate = true;
}
function showUI(screen, extra) {
  if (extra) { ui.title = extra.title; ui.lines = extra.lines; }
  buildUI(screen);
  if (extra) { ui.title = extra.title; ui.lines = extra.lines; drawUI(); }
  ui.m.visible = true;
  placeInFront(ui.m, 0.75, -0.12);
  ui.m.position.y = Math.max(ui.m.position.y, 1.0);
}
function hideUI() { ui.m.visible = false; for (const c of ctrls) c.laser.visible = false; }
const _rc = new THREE.Raycaster();
function uiHit(origin, dir) {
  _rc.set(origin, dir); _rc.far = 4;
  const h = _rc.intersectObject(ui.m, false)[0];
  if (!h || !h.uv) return null;
  const px = h.uv.x * ui.W, py = (1 - h.uv.y) * ui.H;
  return { b: ui.btns.find(b => px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) || null, dist: h.distance };
}
function uiPress(b) {
  if (!b || ui.cool > 0) return;
  ui.cool = 0.35; sfx.click();
  const n = RAKIPLER.length;
  switch (b.id) {
    case 'mod': ayar.mod = ayar.mod === 'mac' ? 'pens' : 'mac'; saveAyar(); setupActor(); buildUI('lobby'); break;
    case 'rakip': ayar.rakip = (ayar.rakip + 1) % n; saveAyar(); setupActor(); buildUI('lobby'); break;
    case 'raunt': {
      const opts = [[1, 60], [1, 120], [3, 60], [3, 120], [3, 180], [5, 120]];
      let i = opts.findIndex(o => o[0] === ayar.raunt && o[1] === ayar.sure);
      const o = opts[(i + 1) % opts.length]; ayar.raunt = o[0]; ayar.sure = o[1]; saveAyar(); buildUI('lobby'); break;
    }
    case 'durus': ayar.solak = !ayar.solak; saveAyar(); buildUI('lobby'); break;
    case 'basla': case 'tekrar': case 'yeniden': hideUI(); paused = false; startSession(); break;
    case 'devam': hideUI(); paused = false; break;
    case 'cik':
      if (isXR()) { try { renderer.xr.getSession().end(); } catch (e) {} } else backToMenu();
      break;
    case 'menu':
      paused = false;
      if (isXR()) { toLobby(); } else backToMenu();
      break;
  }
}
function updateUI(dt) {
  ui.cool = Math.max(0, ui.cool - dt);
  if (!ui.m.visible) return;
  const prev = ui.hover.slice();
  ui.hover = [null, null, null];
  if (isXR()) {
    ctrls.forEach((c, k) => {
      if (!c.src || c.src.hand) { c.laser.visible = false; return; }
      c.ray.getWorldPosition(_tmp); c.ray.getWorldQuaternion(_q);
      const dir = _tmp2.set(0, 0, -1).applyQuaternion(_q);
      const h = uiHit(_tmp, dir);
      c.laser.visible = true;
      c.laser.scale.z = h ? h.dist : 1.2;
      ui.hover[k] = h ? h.b : null;
    });
    // eldivenle dokun / yumrukla
    _m4.copy(ui.m.matrixWorld).invert();
    for (const g of gloves) {
      const lp = _tmp.copy(g.pos).applyMatrix4(_m4);
      if (Math.abs(lp.z) < 0.06 && Math.abs(lp.x) < 0.45 && Math.abs(lp.y) < 0.32) {
        const px = (lp.x / 0.9 + 0.5) * ui.W, py = (0.5 - lp.y / (0.9 * ui.H / ui.W)) * ui.H;
        const b = ui.btns.find(b => px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h);
        if (b) { ui.hover[2] = b; if (g.speed > 0.5) { uiPress(b); buzz(g.side, 0.5, 40); } }
      }
    }
  } else {
    const h = uiHit(camera.getWorldPosition(_tmp), _tmp2.set(desk.mx, desk.my, 0.5).unproject(camera).sub(_tmp).normalize());
    ui.hover[2] = h ? h.b : null;
  }
  if (ui.hover.some((b, i) => b !== prev[i])) drawUI();
}
function onTrigger(c) {
  sfx.init();
  if (ui.m.visible) {
    const k = ctrls.indexOf(c);
    if (ui.hover[k]) uiPress(ui.hover[k]);
    return;
  }
  if (state === 'pdown') { P.getUp = Math.min(1, P.getUp + 0.12); buzz(c.src && c.src.handedness === 'left' ? 'L' : 'R', 0.3, 30); }
}

// ================= Rakip / antrenör =================
let actor = null; // {def, boxer, ...}
const dbg = { contact: 0, soft: 0, glove: 0, head: 0, body: 0 };
const cornerOpp = new V3(-2.05, 0, -2.05), cornerMe = new V3(2.05, 0, 2.05);
function makeActor(def, trainer) {
  const scale = clamp(P.standY / 1.56, 0.86, 1.2) * (def.boy || 1);
  const b = new Boxer({
    tex, skin: def.skin, trunks: def.trunks, trimC: def.trimC, gloveColor: def.glove, headgear: trainer ? null : def.headgear,
    hair: def.hair, shirt: def.shirt, mitts: trainer, build: def.build, scale
  });
  if (trainer) b.hand.forEach(h => { h.material = b.gloveMat.clone(); });
  scene.add(b.group);
  return {
    def, boxer: b, trainer, sc: scale, hp: def.hp || 100, maxHp: def.hp || 100, st: 100, kd: 0,
    state: 'idle', t: 0, nextAtk: 2, circleDir: 1, circleT: 0, plan: [], pi: 0, ph: '', phT: 0, punch: null,
    def2: null, stunT: 0, want: 0.74, headSp: new V3(), headSv: new V3(), tiltSp: new V3(), tiltSv: new V3(), leanSp: 0, leanSv: 0,
    hand: [new V3(), new V3()], downT: 0, count: 0, getUpAt: 99, bobPh: Math.random() * 6, guardDrop: 0, flash: 0, vel: new V3()
  };
}
function setupActor() {
  if (actor) { scene.remove(actor.boxer.group); actor = null; }
  const trainer = ayar.mod === 'pens';
  const def = trainer ? Object.assign({}, ANTRENOR, { zorluk: RAKIPLER[ayar.rakip].zorluk }) : RAKIPLER[ayar.rakip];
  actor = makeActor(def, trainer);
  const b = actor.boxer;
  b.pos.copy(trainer ? new V3(0, 0, -1.0) : cornerOpp); b.yaw = Math.atan2(-b.pos.x, -b.pos.z);
  b.planted = false;
  b.update(0, 0);
  guardTargets(actor, 1);
}

// gard noktaları (göğüs çerçevesinde)
function guardTargets(a, k) {
  const b = a.boxer, tired = clamp((40 - a.st) / 40, 0, 1) * 0.1 + a.guardDrop;
  const t = clock.elapsedTime + a.bobPh;
  const wob = Math.sin(t * 3.1) * 0.012;
  if (a.trainer) {
    b.chestPoint(0.14, 0.05, 0.26, _tmp); a.hand[0].lerp(_tmp, k);
    b.chestPoint(-0.14, 0.05, 0.26, _tmp); a.hand[1].lerp(_tmp, k);
    return;
  }
  b.chestPoint(0.14, 0.1 - tired + wob, 0.27, _tmp); a.hand[0].lerp(_tmp, k);
  b.chestPoint(-0.14, 0.12 - tired - wob, 0.17, _tmp); a.hand[1].lerp(_tmp, k);
}

const clock = new THREE.Clock();
const timers = [];
function later(sec, fn) { timers.push({ t: sec, fn }); }
function runTimers(dt) { for (let i = timers.length - 1; i >= 0; i--) { const tm = timers[i]; tm.t -= dt; if (tm.t <= 0) { timers.splice(i, 1); tm.fn(); } } }
let state = 'off', mode = 'mac', paused = false, round = 0, roundT = 0, restT = 0, stateT = 0, timeScale = 1, slowT = 0;
const REST = 20;

function startSession() {
  sfx.init();
  mode = ayar.mod;
  headFrame(); P.standY = isXR() ? clamp(_head.y, 1.1, 2.1) : 1.65;
  timers.length = 0;
  resetPlayer(); resetTrainer();
  setupActor();
  round = 1; roundT = ayar.sure; stateT = 0;
  state = 'intro';
  board.m.visible = true; board.yaw = Math.atan2(_hf.x, _hf.z);
  say(mode === 'mac' ? 'RAUNT 1' : 'PENS', mode === 'mac' ? rakipLabel() : 'Nihat Hoca hazır', '#ffffff', 2.2);
  sfx.setCrowd(mode === 'mac' ? 0.06 : 0.025);
  if (mode === 'pens') sfx.startMusic(118 + ayar.rakip * 8); else sfx.stopMusic();
  fadeTarget = 0;
}
function toLobby() {
  timers.length = 0;
  state = 'lobby'; board.m.visible = false; sfx.stopMusic(); fadeTarget = 0;
  setupActor();
  showUI('lobby');
}
function backToMenu() {
  timers.length = 0;
  state = 'off'; hideUI(); board.m.visible = false; sfx.stopMusic(); fadeTarget = 0;
  $('menu').classList.remove('hide'); $('deskhelp').hidden = true;
  refreshMenuStats();
}

// ================= Rakibin yapay zekâsı =================
const RINGLIM = RING.half - 0.35;
function moveActor(a, dt, target, speed) {
  const b = a.boxer;
  _tmp.subVectors(target, b.pos); _tmp.y = 0;
  const d = _tmp.length();
  if (d > 0.01) {
    const v = Math.min(speed, d * 4);
    a.vel.lerp(_tmp.multiplyScalar(v / d), damp(8, dt));
  } else a.vel.multiplyScalar(1 - damp(8, dt));
  b.pos.addScaledVector(a.vel, dt);
  b.pos.x = clamp(b.pos.x, -RINGLIM, RINGLIM); b.pos.z = clamp(b.pos.z, -RINGLIM, RINGLIM);
}
function faceTo(a, p, dt, k = 8) {
  const b = a.boxer;
  b.yaw = angLerp(b.yaw, Math.atan2(p.x - b.pos.x, p.z - b.pos.z), damp(k, dt));
}
function planCombo(a) {
  const d = a.def, n = Math.round(rand(d.combo[0], d.combo[1]));
  const lead = 0, rear = 1;
  const lib = [
    [['jab', lead]], [['cross', rear]], [['jab', lead], ['cross', rear]], [['jab', lead], ['jab', lead], ['cross', rear]],
    [['cross', rear], ['hook', lead]], [['jab', lead], ['cross', rear], ['hook', lead]], [['hook', lead], ['upper', rear]],
    [['jab', lead], ['upper', rear], ['hook', lead]], [['jab', lead], ['cross', rear], ['hook', lead], ['cross', rear]]
  ];
  const fit = lib.filter(c => c.length <= n && c.length >= Math.min(n, d.combo[0]));
  const c = fit[(Math.random() * fit.length) | 0] || lib[0];
  return c.map(([type, hand]) => ({ type, hand }));
}
const _aiTo = new V3(), _aiTan = new V3();
function aiUpdate(a, dt) {
  const b = a.boxer, d = a.def;
  headCenter(_tmp2);
  const playerHead = _tmp2.clone();
  b.lookAt.copy(playerHead);
  a.t += dt;
  a.st = Math.min(100, a.st + dt * (a.state === 'idle' ? 7 : 3));
  const stF = 0.55 + 0.45 * a.st / 100;
  const toP = _aiTo.subVectors(playerHead, b.pos); toP.y = 0;
  const dist = toP.length(); toP.normalize();
  const tang = _aiTan.set(-toP.z, 0, toP.x);
  let lean = 0, twist = 0, side = 0, crouch = 0;
  const handK = damp(14, dt);

  if (a.state === 'intro' || a.state === 'corner') {
    const tgt = a.state === 'corner' ? cornerOpp : _tmp3.copy(playerHead).addScaledVector(toP, -a.want * a.sc);
    tgt.y = 0;
    moveActor(a, dt, tgt, 1.2);
    faceTo(a, playerHead, dt, 5);
    guardTargets(a, handK);
  } else if (a.state === 'down') {
    a.downT += dt;
    b.down = Math.min(1, b.down + dt * 2.2);
    a.vel.set(0, 0, 0);
    b.chestPoint(0.18, -0.25, 0.25, _tmp3); a.hand[0].lerp(_tmp3, damp(5, dt));
    b.chestPoint(-0.18, -0.3, 0.2, _tmp3); a.hand[1].lerp(_tmp3, damp(5, dt));
  } else if (a.state === 'getup') {
    a.downT += dt;
    b.down = Math.max(0, b.down - dt * 0.9);
    guardTargets(a, damp(4, dt));
    if (b.down <= 0) { a.state = 'idle'; a.nextAtk = rand(1.2, 2); }
  } else if (a.state === 'stun') {
    a.stunT -= dt;
    a.guardDrop = 0.12;
    moveActor(a, dt, _tmp3.copy(b.pos).addScaledVector(toP, -0.4), 0.5);
    guardTargets(a, damp(6, dt));
    if (a.stunT <= 0) { a.state = 'idle'; a.guardDrop = 0; }
  } else if (a.state === 'idle') {
    // ayak oyunu: mesafeyi koru, yan adımlarla dön
    a.circleT -= dt;
    if (a.circleT <= 0) { a.circleT = rand(0.8, 2.2); a.circleDir = Math.random() < 0.5 ? -1 : 1; if (Math.random() < 0.3) a.circleDir = 0; }
    const want = a.want * a.sc;
    const tgt = _tmp3.copy(playerHead).addScaledVector(toP, -want).addScaledVector(tang, a.circleDir * 0.35);
    tgt.y = 0;
    // köşeye sıkışınca merkeze doğru kay
    if (Math.abs(b.pos.x) > RINGLIM - 0.3 || Math.abs(b.pos.z) > RINGLIM - 0.3) tgt.addScaledVector(_tmp.set(-b.pos.x, 0, -b.pos.z).normalize(), 0.4);
    moveActor(a, dt, tgt, 1.1);
    faceTo(a, playerHead, dt);
    side = Math.sin(a.t * 1.7 + a.bobPh) * 0.25;
    guardTargets(a, handK);
    a.nextAtk -= dt * (0.6 + 0.4 * stF);
    if (a.nextAtk <= 0 && !a.def2) {
      a.plan = planCombo(a); a.pi = 0; a.state = 'atk'; startPunch(a);
    }
  } else if (a.state === 'atk') {
    const p = a.punch;
    a.phT += dt;
    faceTo(a, playerHead, dt, 10);
    const reachWant = 0.56 * a.sc;
    if (p.ph === 'wind') {
      moveActor(a, dt, _tmp3.copy(playerHead).addScaledVector(toP, -reachWant).setY(0), 1.5);
      guardTargets(a, handK);
      // hazırlık: omuz geri, eldiven hafif geri çekilir
      const k = clamp(a.phT / p.wind, 0, 1);
      const s = p.hand === 0 ? 1 : -1;
      twist = s * 0.25 * k; lean = 0.2 * k;
      b.chestPoint(s * 0.13, 0.1, 0.12, _tmp3);
      a.hand[p.hand].lerp(_tmp3, k * 0.5);
      if (d.assist) a.flash = k;
      if (a.phT >= p.wind) {
        p.ph = 'strike'; a.phT = 0; a.flash = 0;
        p.from.copy(a.hand[p.hand]);
        // hedef: oyuncunun başı (aparkat çeneye)
        p.to.copy(playerHead);
        if (p.type === 'upper') p.to.y -= 0.06;
        p.to.addScaledVector(_tmp3.subVectors(playerHead, b.headW).setY(0).normalize(), 0.08);
        p.res = null;
        sfx.whoosh(p.from);
        a.st -= 3;
      }
    } else if (p.ph === 'strike') {
      const k = clamp(a.phT / (p.strike / stF), 0, 1), e = 1 - (1 - k) * (1 - k);
      const s = p.hand === 0 ? 1 : -1;
      twist = -s * 0.45 * e; lean = 0.55 * e;
      if (p.type === 'upper') { crouch = 1 - e; lean = 0.3; }
      _tmp3.lerpVectors(p.from, p.to, 0.5);
      if (p.type === 'hook') { const l = _tmp.set(Math.cos(b.yaw), 0, -Math.sin(b.yaw)); _tmp3.addScaledVector(l, s * 0.38 * a.sc); _tmp3.y += 0.04; }
      if (p.type === 'upper') _tmp3.y -= 0.35 * a.sc;
      bez(p.from, _tmp3, p.to, e, a.hand[p.hand]);
      b.pole[p.hand].set(s * (p.type === 'hook' ? 1.2 : 0.4), p.type === 'hook' ? 0.3 : -1, -0.2);
      const other = 1 - p.hand; b.chestPoint(other === 0 ? 0.08 : -0.08, 0.17, 0.22, _tmp3); a.hand[other].lerp(_tmp3, handK);
      if (k >= 1) { p.ph = 'rec'; a.phT = 0; if (!p.res) resolveMiss(a, p); }
    } else if (p.ph === 'rec') {
      const k = clamp(a.phT / p.rec, 0, 1);
      const s = p.hand === 0 ? 1 : -1;
      twist = -s * 0.45 * (1 - k); lean = 0.55 * (1 - k);
      guardTargets(a, damp(10, dt));
      if (k >= 1) {
        b.pole[p.hand].set(p.hand === 0 ? 0.5 : -0.5, -1, -0.3);
        a.pi++;
        if (a.pi < a.plan.length && a.state === 'atk') startPunch(a, true);
        else { a.state = 'idle'; a.nextAtk = rand(d.gap[0], d.gap[1]); }
      }
    }
  }
  // savunma katmanı (blok / kafa kaçırma)
  if (a.def2) {
    const df = a.def2; df.t -= dt;
    if (df.type === 'block') {
      const g = gloves[df.g];
      _tmp3.subVectors(g.pos, b.headW); const len = _tmp3.length();
      if (df.low) b.chestPoint(df.hand === 0 ? 0.06 : -0.06, -0.08, 0.2, _tmp);
      else _tmp.copy(b.headW).addScaledVector(_tmp3.divideScalar(len || 1), 0.15 * a.sc);
      a.hand[df.hand].lerp(_tmp, damp(26, dt));
      b.chestPoint(df.hand === 0 ? -0.07 : 0.07, 0.18, 0.2, _tmp3); a.hand[1 - df.hand].lerp(_tmp3, damp(18, dt));
    } else if (df.type === 'slip') {
      side = df.dir * 1.0; crouch = 0.6; lean = 0.15;
    } else if (df.type === 'duck') {
      crouch = 1; lean = 0.5;
    }
    if (df.t <= 0) a.def2 = null;
  }
  // gövde yayları
  b.lean = lerp(b.lean, lean, damp(10, dt)) + a.leanSp;
  b.twist = lerp(b.twist, twist, damp(12, dt));
  b.side = lerp(b.side, side, damp(9, dt));
  b.crouch = lerp(b.crouch, crouch, damp(9, dt));
  b.bob = (a.state === 'idle' || a.state === 'atk') ? Math.abs(Math.sin(a.t * 5.2 + a.bobPh)) * 0.018 : 0;
  // vuruşa tepki yayı
  springStep(a.headSp, a.headSv, dt, 170, 13);
  springStep(a.tiltSp, a.tiltSv, dt, 140, 11);
  a.leanSv += (-120 * a.leanSp - 12 * a.leanSv) * dt; a.leanSp += a.leanSv * dt;
  b.headOff.copy(a.headSp); b.headTilt.copy(a.tiltSp);
  b.handT[0].copy(a.hand[0]); b.handT[1].copy(a.hand[1]);
  // uyarı parıltısı (kolay rakip)
  b.gloveMat.emissive.setRGB(a.flash * 0.6, a.flash * 0.25, 0);
}
function springStep(x, v, dt, k, c) {
  v.addScaledVector(x, -k * dt).multiplyScalar(Math.max(0, 1 - c * dt));
  x.addScaledVector(v, dt);
}
function startPunch(a, chained) {
  const d = a.def, item = a.plan[a.pi];
  a.punch = { type: item.type, hand: item.hand, ph: 'wind', wind: chained ? 0.12 + d.tele * 0.25 : d.tele, strike: d.strike * (item.type === 'hook' ? 1.25 : item.type === 'upper' ? 1.15 : 1), rec: 0.24, from: new V3(), to: new V3(), res: null };
  a.phT = 0;
}
function resolveMiss(a, p) {
  p.res = 'miss';
  headCenter(_tmp);
  if (a.hand[p.hand].distanceTo(_tmp) < 0.42 && (state === 'fight')) {
    P.dodges++; floatText('KAÇTIN!', _tmp3.copy(_tmp).addScaledVector(_hf, 0.4).setY(_tmp.y + 0.15), '#8fe3ff', 0.9);
    sfx.whoosh(a.boxer.handW[p.hand]);
    arena.excite(0.25);
  }
}
// rakibin yumruğu oyuncuya değdi mi?
function checkActorPunch(a) {
  const p = a.punch;
  if (!p || p.ph !== 'strike' || p.res || state !== 'fight') return;
  const fist = a.boxer.handW[p.hand];
  for (const g of gloves) {
    if (g.pos.distanceTo(fist) < GLOVE_R + 0.085 * a.sc) {
      p.res = 'block';
      P.blocks++; P.st = Math.max(0, P.st - 5);
      const dmg = a.def.dmg * 0.12; hurtPlayer(dmg, true);
      sfx.block(fist); buzz(g.side, 0.8, 70);
      floatText('BLOK', _tmp.copy(fist).setY(fist.y + 0.12), '#bfe6ff', 0.8);
      p.ph = 'rec'; a.phT = 0; // yumruk geri döner
      return;
    }
  }
  headCenter(_tmp);
  if (fist.distanceTo(_tmp) < 0.15) {
    p.res = 'hit';
    const mult = p.type === 'jab' ? 0.7 : p.type === 'hook' ? 1.2 : p.type === 'upper' ? 1.25 : 1;
    hurtPlayer(a.def.dmg * mult * (0.6 + 0.4 * a.st / 100), false, fist);
    p.ph = 'rec'; a.phT = 0;
  }
}
function hurtPlayer(dmg, blocked, at) {
  P.hp = Math.max(0, P.hp - dmg); P.dmgTaken += dmg; curRound().taken += dmg;
  if (!blocked) {
    P.hurtT = 0.6; vigA = Math.min(0.85, 0.35 + dmg / 18);
    sfx.hurt(); buzz('L', 1, 140); buzz('R', 1, 140);
    P.combo = 0;
    if (at) spray(at, _tmp2.set(0, 0.5, 0), 4);
    arena.excite(0.4); sfx.cheer(0.4, 1);
    if (!isXR()) desk.off.x += rand(-0.08, 0.08);
  }
  if (P.hp <= 0 && state === 'fight') playerDown();
}

// rakibin savunma kararı
function actorDefend(a, dt) {
  if (a.trainer || state !== 'fight') return;
  if (!['idle', 'atk'].includes(a.state) || a.def2) return;
  if (a.state === 'atk' && a.punch.ph !== 'wind') return;
  const b = a.boxer, d = a.def;
  for (const g of gloves) {
    if (g.speed < 0.8) { g.threat = false; continue; }
    if (g.threat) continue;
    _tmp.subVectors(b.headW, g.pos);
    const dist = _tmp.length();
    const appr = g.vel.dot(_tmp) / (dist || 1);
    if (appr < 1.4 || dist > d.react * a.sc) continue;
    g.threat = true;
    const low = g.pos.y < b.chestW.y - 0.05;
    const stF = 0.5 + 0.5 * a.st / 100;
    const r = Math.random();
    const near = (g.pos.clone().sub(b.chestW).dot(_tmp2.set(Math.cos(b.yaw), 0, -Math.sin(b.yaw))) > 0) ? 0 : 1;
    if (r < d.block * stF) {
      a.def2 = { type: 'block', t: 0.42, hand: near, g: g.i, low };
      if (a.state === 'atk') { a.state = 'idle'; a.nextAtk = rand(0.3, 0.8); a.flash = 0; } // karşı atak için hazırlan
    } else if (!low && r < (d.block + d.slip) * stF) {
      const lat = g.vel.dot(_tmp2.set(Math.cos(b.yaw), 0, -Math.sin(b.yaw)));
      const hook = Math.abs(lat) > g.speed * 0.5;
      a.def2 = hook && Math.random() < 0.6 ? { type: 'duck', t: 0.42 } : { type: 'slip', t: 0.36, dir: lat > 0 ? 1 : -1 };
      if (a.state === 'atk') { a.state = 'idle'; a.nextAtk = rand(0.2, 0.6); a.flash = 0; }
    }
  }
}

// ================= Oyuncunun yumrukları =================
const _seg = new V3(), _cp = new V3(), _lowP = new V3();
function segPointDist(a, b, p, out) {
  _seg.subVectors(b, a);
  const l2 = _seg.lengthSq();
  const t = l2 > 1e-9 ? clamp(_tmp3.subVectors(p, a).dot(_seg) / l2, 0, 1) : 0;
  out.copy(a).addScaledVector(_seg, t);
  return out.distanceTo(p);
}
function classify(v) {
  const sp = v.length() || 1, f = v.dot(_hf), r = v.dot(_hr), u = v.y;
  if (u > 0.5 * sp && u > Math.abs(r) * 0.9) return 'upper';
  if (Math.abs(r) > 0.5 * sp && Math.abs(r) > f * 0.75) return 'hook';
  return 'straight';
}
function gloveTravel(g) {
  // son 0.22 sn içindeki yol: el sallamayı gerçek yumruktan ayırır
  const h = g.hist; if (h.length < 2) return 0;
  const now = h[h.length - 1].t;
  let i = h.length - 1; while (i > 0 && now - h[i].t < 0.22) i--;
  return h[i].p.distanceTo(g.pos);
}
function updateGloves(dt) {
  const now = clock.elapsedTime;
  headFrame();
  for (const g of gloves) {
    if (isXR()) {
      const c = ctrlFor(g.side);
      g.ok = !!c;
      if (c) {
        if (c.src && c.src.hand && c.hand.joints && c.hand.joints.wrist) {
          const w = c.hand.joints.wrist; w.getWorldPosition(g.pos); w.getWorldQuaternion(g.holder.quaternion);
          g.pos.addScaledVector(_tmp.set(0, 0, -0.07).applyQuaternion(g.holder.quaternion), 1);
        } else {
          c.grip.getWorldPosition(g.pos);
          c.ray.getWorldQuaternion(g.holder.quaternion);
        }
        g.holder.position.copy(g.pos);
      }
      g.holder.visible = g.ok;
    } else { g.ok = true; g.holder.visible = true; }
    if (dt > 0) {
      _tmp.subVectors(g.pos, g.prev).divideScalar(dt);
      if (_tmp.length() > 25) _tmp.set(0, 0, 0); // izleme sıçraması
      g.vel.lerp(_tmp, 0.55);
    }
    g.speed = g.vel.length();
    const hs = g.hist.length >= 40 ? g.hist.shift() : { t: 0, p: new V3() }; hs.t = now; hs.p.copy(g.pos); g.hist.push(hs);
    g.cool = Math.max(0, g.cool - dt);
    // atılan yumruk sayacı ve dayanıklılık
    const minS = actor && !actor.trainer ? actor.def.minSpeed : 1.5;
    if (!g.fast && g.speed > minS && gloveTravel(g) > 0.15 && g.vel.dot(_hf) > g.speed * 0.25) {
      g.fast = true;
      if (state === 'fight' || state === 'train') { P.thrown++; P.st = Math.max(0, P.st - (3 + g.speed * 0.8)); }
    } else if (g.fast && g.speed < minS * 0.5) g.fast = false;
    if (g.speed < 0.6) g.armed = true;
  }
  if (state === 'fight') { for (const g of gloves) punchVsActor(g); }
  if (state === 'train') { for (const g of gloves) punchVsMitt(g); }
  for (const g of gloves) g.prev.copy(g.pos);
}
function punchVsActor(g) {
  const a = actor; if (!a || a.trainer || !g.ok) return;
  if (['down', 'getup', 'corner', 'intro'].includes(a.state)) return;
  if (g.cool > 0) return;
  const b = a.boxer, sc = a.sc;
  // hangi hedefe önce değiyor? (yol boyunca örnekle)
  let hit = null;
  for (let s = 1; s <= 6 && !hit; s++) {
    const p = _tmp2.lerpVectors(g.prev, g.pos, s / 6);
    const gr = GLOVE_R + (a.def2 && a.def2.type === 'block' ? 0.095 : 0.05) * sc;
    for (let i = 0; i < 2 && !hit; i++) if (p.distanceTo(b.handW[i]) < gr) hit = { kind: 'glove', at: b.handW[i].clone() };
    if (!hit && p.distanceTo(b.headW) < GLOVE_R + 0.115 * sc) hit = { kind: 'head', at: p.clone() };
    if (!hit) {
      const lowP = _lowP.set(b.pelvisW.x, b.pelvisW.y + 0.12 * sc, b.pelvisW.z);
      if (segPointDist(lowP, b.chestW, p, _cp) < GLOVE_R + 0.16 * sc) hit = { kind: 'body', at: p.clone() };
    }
  }
  if (!hit) return;
  dbg.contact++;
  const minS = a.def.minSpeed;
  const toT = _tmp.subVectors(hit.at, g.prev).normalize();
  const appr = g.vel.dot(toT);
  g.cool = 0.32;
  if (g.speed < minS || appr < minS * 0.55 || gloveTravel(g) < 0.12 || !g.armed) {
    // hafif dokunuş: hasar yok
    dbg.soft++;
    if (hit.kind === 'glove') sfx.block(hit.at);
    buzz(g.side, 0.15, 20);
    return;
  }
  g.armed = false;
  headFrame();
  const type = classify(g.vel);
  const stF = 0.55 + 0.45 * P.st / 100;
  let dmg = clamp((g.speed - minS * 0.8) * 4.6 + 3, 3, 17) * stF;
  const lead = ayar.solak ? 'R' : 'L';
  const name = type === 'straight' ? (g.side === lead ? 'jab' : 'cross') : type;
  if (hit.kind === 'glove') {
    dbg.glove++;
    dmg *= 0.12; sfx.block(hit.at); buzz(g.side, 0.6, 50);
    a.st = Math.max(0, a.st - 2);
    floatText('BLOKLADI', hit.at.clone().setY(hit.at.y + 0.15), '#bfe6ff', 0.7);
    actorTakes(a, dmg, hit, g, name, true);
    return;
  }
  dbg[hit.kind]++;
  const counter = a.state === 'atk' && a.punch && a.punch.ph !== 'rec';
  if (hit.kind === 'head') { if (type !== 'straight') dmg *= 1.15; if (counter) dmg *= 1.3; }
  else { dmg *= 0.62; a.st = Math.max(0, a.st - dmg * 1.4); }
  actorTakes(a, dmg, hit, g, name, false, counter);
}
function actorTakes(a, dmg, hit, g, name, blocked, counter) {
  const b = a.boxer;
  a.hp = Math.max(0, a.hp - dmg); a.st = Math.max(0, a.st - dmg * 0.4);
  P.dmgDealt += dmg; if (round) curRound().dealt += dmg;
  if (blocked) return;
  P.landed++;
  P.combo = P.comboT > 0 ? P.combo + 1 : 1; P.comboT = 1.3; P.maxCombo = Math.max(P.maxCombo, P.combo);
  const power = clamp(dmg / 14, 0.2, 1);
  sfx.hit(hit.at, power, hit.kind === 'body');
  buzz(g.side, 0.5 + power * 0.5, 50 + power * 60);
  // tepki: baş yumruğun yönünde savrulur
  const dir = _tmp.copy(g.vel).normalize();
  const l = _tmp2.copy(dir).applyAxisAngle(UP, -b.yaw).divideScalar(a.sc);
  if (hit.kind === 'head') {
    a.headSv.addScaledVector(l, dmg * 0.055);
    a.tiltSv.x += -l.y * dmg * 0.35 - l.z * dmg * 0.25; a.tiltSv.y += l.x * dmg * 0.35; a.tiltSv.z += -l.x * dmg * 0.25;
    a.leanSv -= dmg * 0.06;
    spray(b.headW, dir, Math.round(4 + power * 8));
  } else {
    a.leanSv += dmg * 0.05;
    spray(hit.at, dir, 3);
  }
  const color = power > 0.75 ? '#ff6a3d' : power > 0.45 ? '#ffc04d' : '#ffffff';
  const label = (counter ? 'KARŞI ' : '') + (hit.kind === 'body' ? 'GÖVDE' : PUNCH_TR[name]) + (P.combo > 2 ? ' x' + P.combo : '');
  floatText(label, hit.at.clone().setY(hit.at.y + 0.18), color, 0.7 + power * 0.5);
  arena.excite(0.15 + power * 0.4);
  if (power > 0.6) sfx.cheer(power * 0.8, 1.2);
  // saldırıyı böl
  if (a.state === 'atk' && dmg > 7) { a.state = 'stun'; a.stunT = 0.25 + power * 0.3; a.flash = 0; }
  else if (hit.kind === 'head' && dmg > 11 && a.state === 'idle') { a.state = 'stun'; a.stunT = 0.5; }
  if (a.hp <= 0) actorDown(a);
}
function actorDown(a) {
  a.state = 'down'; a.downT = 0; a.count = 0; a.kd++;
  a.punch = null; a.def2 = null; a.flash = 0;
  curRound().kdFor++;
  state = 'down'; stateT = 0;
  slowT = 0.9;
  sfx.cheer(1.4, 3); arena.excite(1.5); sfx.thud(a.boxer.pelvisW);
  say('YERDE!', a.def.ad, '#ff8a3d', 1.2);
  const ko = a.kd >= 3 || (a.def.id === 'emre' && a.kd >= 2) || Math.random() < 0.12 * a.kd;
  a.getUpAt = ko ? 99 : Math.round(rand(4, 8));
}
function playerDown() {
  P.kd++; curRound().kdAgainst++;
  state = 'pdown'; stateT = 0; P.getUp = 0;
  fadeTarget = 0.72; sfx.thud(null); sfx.cheer(1.2, 2.5);
  if (actor) { actor.state = 'corner'; actor.punch = null; actor.def2 = null; actor.flash = 0; }
  if (P.kd >= 3) { later(1.5, () => endMatch('tko-lose')); state = 'ending'; say('TEKNİK NAKAVT', 'Üçüncü kez yere düştün', '#ff6a5a', 2); return; }
  say('YERE DÜŞTÜN', isXR() ? 'Kalkmak için tetiklere hızlı hızlı bas' : 'Kalkmak için R tuşuna hızlı hızlı bas', '#ff8a6a', 1.6);
  P.downCount = 0;
}

// ================= Pens antrenmanı =================
const tr = { score: 0, combo: 0, hits: 0, miss: 0, perfect: 0, ducks: 0, duckTot: 0, queue: [], cur: null, gap: 1.2, best: 0 };
function resetTrainer() { Object.assign(tr, { score: 0, combo: 0, hits: 0, miss: 0, perfect: 0, ducks: 0, duckTot: 0, queue: [], cur: null, gap: 1.5 }); }
const COMBOS = [
  ['1'], ['2'], ['1', '2'], ['1', '1', '2'], ['1', '2', '3'], ['2', '3', '2'], ['3', '2'], ['1', '6', '3', '2'], ['5', '2', '3'],
  ['1', '2', 'E'], ['1', '2', 'E', '2', '3'], ['E', '2'], ['4', '3'], ['1', '4'], ['6', '5'], ['1', '2', '3', '2']
];
function nextCombo() {
  const lvl = ayar.rakip; // 0 kolay, 1 orta, 2 zor
  const pool = COMBOS.filter(c => c.length <= [2, 3, 5][lvl] && (lvl > 0 || !c.includes('E') || c.length === 1) && (lvl > 0 || !c.some(n => '456'.includes(n))));
  const c = pool[(Math.random() * pool.length) | 0];
  tr.queue = c.slice();
  say(c.map(n => n === 'E' ? 'EĞİL' : n).join(' - '), c.map(n => n === 'E' ? 'eğil' : numName(n)).join(', '), '#ffd38a', 1.1);
  sfx.say(c.map(n => n === 'E' ? 'eğil' : SAY_TR[+n]).join(' '));
  tr.gap = 0.8;
}
function numName(n) { return { 1: 'direkt', 2: 'kros', 3: 'sol kroşe', 4: 'sağ kroşe', 5: 'sol aparkat', 6: 'sağ aparkat' }[n] || ''; }
function trainerUpdate(dt) {
  const a = actor; if (!a || !a.trainer) return;
  const b = a.boxer;
  headCenter(_tmp2); const ph = _tmp2.clone(); headFrame();
  b.lookAt.copy(ph);
  // antrenör oyuncunun önünde, 0.95 m'de durur
  const toP = _tmp.subVectors(ph, b.pos).setY(0); const dist = toP.length(); toP.normalize();
  if (a.state === 'corner') { moveActor(a, dt, _tmp3.set(0, 0, -1.6), 1); faceTo(a, ph, dt, 4); guardTargets(a, damp(6, dt)); finishActor(a, dt); return; }
  moveActor(a, dt, _tmp3.copy(ph).addScaledVector(toP, -0.95 * a.sc).setY(0), 1.0);
  faceTo(a, ph, dt, 6);
  a.t += dt;
  b.bob = Math.abs(Math.sin(a.t * 4)) * 0.01;
  guardTargets(a, damp(8, dt));
  b.handFace[0] = b.handFace[1] = null;
  if (state === 'train') {
    if (!tr.cur) {
      tr.gap -= dt;
      if (tr.gap <= 0) {
        if (!tr.queue.length) nextCombo();
        else {
          const n = tr.queue.shift();
          const win = [1.6, 1.2, 0.95][ayar.rakip];
          if (n === 'E') { tr.cur = { kind: 'duck', t: 0, dur: 1.25, s: Math.random() < 0.5 ? -1 : 1, done: false }; tr.duckTot++; }
          else {
            const lead = ayar.solak ? 'R' : 'L', rear = lead === 'L' ? 'R' : 'L';
            const num = +n, hand = (num % 2 === 1) ? lead : rear;
            const type = num <= 2 ? 'straight' : num <= 4 ? 'hook' : 'upper';
            tr.cur = { kind: 'punch', num, hand, type, t: 0, win, pos: new V3(), face: new V3(), mitt: hand === 'L' ? 1 : 0, recoil: new V3(), rv: new V3() };
          }
        }
      }
    }
    const c = tr.cur;
    if (c && c.kind === 'punch') {
      c.t += dt;
      const side = c.hand === 'L' ? -1 : 1;
      if (c.type === 'straight') { c.pos.copy(_head).addScaledVector(_hf, 0.46).addScaledVector(_hr, side * 0.09); c.pos.y = _head.y - 0.07; c.face.copy(_hf).negate(); }
      else if (c.type === 'hook') { c.pos.copy(_head).addScaledVector(_hf, 0.36).addScaledVector(_hr, side * 0.12); c.pos.y = _head.y - 0.05; c.face.copy(_hr).multiplyScalar(side * 0.85).addScaledVector(_hf, -0.5).normalize(); }
      else { c.pos.copy(_head).addScaledVector(_hf, 0.36).addScaledVector(_hr, side * 0.07); c.pos.y = _head.y - 0.33; c.face.set(0, -0.85, 0).addScaledVector(_hf, -0.35).normalize(); }
      springStep(c.recoil, c.rv, dt, 160, 12);
      const k = clamp(c.t / 0.22, 0, 1);
      a.hand[c.mitt].lerp(_tmp3.copy(c.pos).add(c.recoil), k < 1 ? damp(18, dt) : 1);
      b.handFace[c.mitt] = c.face;
      const m = b.hand[c.mitt].material;
      const glow = 0.5 + 0.5 * Math.sin(c.t * 14);
      if (c.hand === 'L') m.emissive.setRGB(0.05, 0.25 * glow, 0.6 * glow); else m.emissive.setRGB(0.7 * glow, 0.25 * glow, 0.02);
      if (c.t > c.win + 0.22) {
        tr.miss++; tr.combo = 0; m.emissive.setRGB(0, 0, 0);
        floatText('KAÇIRDIN', c.pos.clone().setY(c.pos.y + 0.15), '#ff9a8a', 0.8);
        tr.cur = null; tr.gap = 0.35; tr.queue = [];
        tr.gap = 0.9;
      }
    } else if (c && c.kind === 'duck') {
      c.t += dt;
      const warn = 0.55, sw = c.dur - warn;
      const mi = c.s > 0 ? 0 : 1;
      const from = _tmp3.copy(_head).addScaledVector(_hf, 0.32).addScaledVector(_hr, c.s * 0.55); from.y = _head.y + 0.02;
      if (c.t < warn) { a.hand[mi].lerp(from, damp(10, dt)); if (!c.warned) { c.warned = true; floatText('EĞİL!', from.clone().setY(from.y + 0.2), '#ffd38a', 1.1); } }
      else {
        const k = clamp((c.t - warn) / sw, 0, 1);
        const to = _tmp.copy(_head).addScaledVector(_hf, 0.3).addScaledVector(_hr, -c.s * 0.55); to.y = P.standY + 0.0;
        from.y = P.standY + 0.0;
        a.hand[mi].lerpVectors(from, to, k);
        b.pole[mi].set(mi === 0 ? 1.2 : -1.2, 0.2, -0.2);
        if (!c.done && k >= 0.5) {
          c.done = true;
          headPos(_tmp2);
          if (_tmp2.y < P.standY - 0.13) { tr.ducks++; tr.combo++; tr.score += 80 * comboMul(); floatText('GÜZEL EĞİLDİN', _tmp2.clone().addScaledVector(_hf, 0.5).setY(_tmp2.y + 0.2), '#9ff0b0', 0.9); sfx.whoosh(a.boxer.handW[mi]); }
          else { tr.combo = 0; tr.miss++; vigA = 0.35; sfx.block(_tmp2); buzz('L', 0.4, 60); buzz('R', 0.4, 60); floatText('EĞİLMEDİN', _tmp2.clone().addScaledVector(_hf, 0.5).setY(_tmp2.y + 0.2), '#ff9a8a', 0.9); }
        }
        if (k >= 1) { b.pole[mi].set(mi === 0 ? 0.5 : -0.5, -1, -0.3); tr.cur = null; tr.gap = tr.queue.length ? 0.3 : 0.9; }
      }
    }
  }
  finishActor(a, dt);
}
function comboMul() { return Math.min(2.5, 1 + tr.combo * 0.1); }
function punchVsMitt(g) {
  const c = tr.cur; if (!c || c.kind !== 'punch' || !g.ok || c.t < 0.12 || g.cool > 0) return;
  const a = actor, mitt = a.boxer.handW[c.mitt];
  const d = segPointDist(g.prev, g.pos, mitt, _cp);
  if (d > GLOVE_R + 0.1) return;
  const minS = [1.2, 1.45, 1.7][ayar.rakip];
  const into = -g.vel.dot(c.face);
  g.cool = 0.3;
  if (g.speed < minS || into < minS * 0.45) { buzz(g.side, 0.15, 20); return; }
  headFrame();
  const m = a.boxer.hand[c.mitt].material; m.emissive.setRGB(0, 0, 0);
  if (g.side !== c.hand) {
    tr.combo = 0; tr.miss++;
    floatText('ÖBÜR EL!', mitt.clone().setY(mitt.y + 0.15), '#ff9a8a', 0.8);
    sfx.block(mitt);
  } else {
    const type = classify(g.vel);
    const perfect = type === c.type && g.speed > minS + 1.0 && c.t < c.win * 0.8;
    tr.hits++; tr.combo++; if (perfect) tr.perfect++;
    const pts = Math.round((50 + Math.min(g.speed, 7) * 15) * (perfect ? 1.5 : 1) * comboMul());
    tr.score += pts; tr.best = Math.max(tr.best, tr.combo);
    sfx.mitt(mitt, perfect); buzz(g.side, perfect ? 1 : 0.6, perfect ? 80 : 45);
    floatText(perfect ? 'MÜKEMMEL +' + pts : '+' + pts, mitt.clone().setY(mitt.y + 0.16), perfect ? '#ffd34d' : '#ffffff', perfect ? 1 : 0.8);
    c.rv.addScaledVector(g.vel, 0.25);
    spray(mitt, g.vel.clone().normalize(), 3);
  }
  // pens geri tepsin ve sıradaki gelsin
  const rec = c; later(0.09, () => { if (tr.cur === rec) { tr.cur = null; actor && actor.trainer && actor.boxer.hand.forEach(h => h.material.emissive.setRGB(0, 0, 0)); } });
  tr.gap = tr.queue.length ? 0.18 : 1.0;
  if (!tr.queue.length) { arena.excite(0.2); }
}
function finishActor(a, dt) {
  const b = a.boxer;
  b.handT[0].copy(a.hand[0]); b.handT[1].copy(a.hand[1]);
  if (a.trainer) b.lean = lerp(b.lean, 0.1, damp(5, dt));
}

// ================= Akış: raunt, dinlenme, sonuç =================
function updateFlow(dt) {
  stateT += dt;
  if (state === 'intro') {
    if (actor && !actor.trainer) actor.state = 'intro';
    if (stateT > 2.4 && !flowFlag.fight) {
      flowFlag.fight = true;
      sfx.bell(1);
      if (mode === 'mac') { say('DÖVÜŞ!', '', '#ff8a3d', 0.9); actor.state = 'idle'; actor.nextAtk = rand(1.5, 2.5); state = 'fight'; }
      else { say('BAŞLA!', 'Sayıları takip et', '#ffd38a', 0.9); state = 'train'; tr.gap = 1.2; tr.queue = []; }
      stateT = 0;
    }
    return;
  }
  flowFlag.fight = false;
  if (state === 'fight' || state === 'train') {
    roundT -= dt;
    if (roundT <= 10 && roundT + dt > 10) { sfx.beep(false); floatText('SON 10 SANİYE', boardTextPos(), '#ffd38a', 1); }
    if (roundT <= 0) endRound();
  } else if (state === 'rest') {
    restT -= dt;
    P.hp = Math.min(100, P.hp + dt * 1.4); P.st = Math.min(100, P.st + dt * 10);
    if (actor) { actor.hp = Math.min(actor.maxHp, actor.hp + dt * actor.maxHp * 0.012); actor.st = Math.min(100, actor.st + dt * 8); }
    if (restT <= 3 && restT + dt > 3) sfx.beep(false);
    if (restT <= 0) {
      round++; roundT = ayar.sure; state = 'intro'; stateT = 0.6;
      say((mode === 'mac' ? 'RAUNT ' : 'SET ') + round, '', '#ffffff', 1.4);
      if (actor) actor.state = actor.trainer ? 'idle' : 'intro';
    }
  } else if (state === 'down') {
    const a = actor;
    if (stateT > 1.0 && a.state === 'down') {
      stateT = 0; a.count++;
      sfx.beep(a.count >= 8);
      say(String(a.count), a.count >= a.getUpAt ? '' : 'Nötr köşene geç', '#ffffff', 0.7);
      if (a.count >= a.getUpAt) {
        a.state = 'getup'; a.hp = a.maxHp * Math.max(0.3, 0.62 - 0.16 * (a.kd - 1)); a.st = 70;
        say('KALKTI', 'Devam!', '#ffd38a', 1);
        sfx.cheer(0.6, 1.5);
      } else if (a.count >= 10) { state = 'ending'; endMatch('ko-win'); }
    }
    if (a.state === 'idle') { state = 'fight'; stateT = 0; }
  } else if (state === 'pdown') {
    P.getUp = Math.max(0, P.getUp - dt * 0.07);
    if (stateT > 1.2) {
      stateT = 0; P.downCount++;
      sfx.beep(P.downCount >= 8);
      say(String(P.downCount), 'Kalk! ' + Math.round(P.getUp * 100) + '%', '#ffffff', 0.8);
      if (P.downCount >= 10) { state = 'ending'; endMatch('ko-lose'); }
    }
    if (P.getUp >= 0.97) {
      P.hp = Math.max(30, 62 - 15 * (P.kd - 1)); P.st = 80;
      fadeTarget = 0; state = 'fight'; stateT = 0;
      say('AYAĞA KALKTIN', 'Gardını al', '#9ff0b0', 1.2);
      if (actor) { actor.state = 'idle'; actor.nextAtk = rand(1.5, 2.5); }
    }
  }
}
const flowFlag = { fight: false };
function boardTextPos() { return board.m.position.clone().setY(board.m.position.y - 0.45); }
function endRound() {
  sfx.bell(3);
  if (round >= ayar.raunt) { state = 'ending'; endMatch(mode === 'mac' ? 'decision' : 'pens'); return; }
  state = 'rest'; restT = REST; stateT = 0;
  if (actor) { actor.state = actor.trainer ? 'corner' : 'corner'; actor.punch = null; actor.def2 = null; actor.flash = 0; }
  tr.cur = null; tr.queue = [];
  if (actor && actor.trainer) actor.boxer.hand.forEach(h => h.material.emissive.setRGB(0, 0, 0));
  say((mode === 'mac' ? 'RAUNT ' : 'SET ') + round + ' BİTTİ', 'Nefeslen • ' + Math.round(P.kcal) + ' kcal', '#ffd38a', 2);
}
function endMatch(kind) {
  sfx.stopMusic();
  later(1.6, () => {
    state = 'end'; fadeTarget = 0;
    let title = '', lines = [];
    const kc = P.kcal.toFixed(1);
    if (kind === 'pens') {
      const tot = tr.hits + tr.miss;
      const best = store.get('ce_pens_rekor', 0);
      const rec = tr.score > best; if (rec) store.set('ce_pens_rekor', tr.score);
      title = rec ? 'YENİ REKOR!' : 'ANTRENMAN BİTTİ';
      lines = [`Puan ${tr.score}   •   İsabet %${tot ? Math.round(tr.hits / tot * 100) : 0}   •   Mükemmel ${tr.perfect}`,
        `Eğilme ${tr.ducks}/${tr.duckTot}   •   En uzun seri ${tr.best}`, `Tahmini yakılan enerji: ${kc} kcal`];
      sfx.cheer(0.6, 2);
    } else {
      let win = false, how = '';
      if (kind === 'ko-win') { win = true; how = 'Nakavtla kazandın!'; }
      else if (kind === 'ko-lose') { how = 'Nakavt oldun.'; }
      else if (kind === 'tko-lose') { how = 'Teknik nakavt.'; }
      else {
        // her raunt 10-9 (yere düşürme 10-8)
        let me = 0, op = 0;
        for (const r of P.rounds) {
          if (!r) continue;
          const mine = r.dealt - r.kdAgainst * 8 + r.kdFor * 8, his = r.taken;
          if (mine >= his) { me += 10; op += 9 - r.kdFor; } else { op += 10; me += 9 - r.kdAgainst; }
        }
        win = me > op; how = (me === op ? 'Berabere' : win ? 'Hakem kararıyla kazandın' : 'Hakem kararıyla kaybettin') + `  (${me}-${op})`;
      }
      title = win ? 'KAZANDIN!' : 'KAYBETTİN';
      lines = [how, `İsabet ${P.landed}/${Math.max(P.thrown, P.landed)}  •  Blok ${P.blocks}  •  Kaçış ${P.dodges}  •  En uzun seri ${P.maxCombo}`, `Tahmini yakılan enerji: ${kc} kcal`];
      if (win) { const w = store.get('ce_galibiyet', {}); w[actor.def.id] = (w[actor.def.id] || 0) + 1; store.set('ce_galibiyet', w); sfx.cheer(1.2, 3); arena.excite(1.5); }
    }
    store.set('ce_toplam_kcal', store.get('ce_toplam_kcal', 0) + P.kcal);
    showUI('end', { title, lines });
  });
}

// ================= Kalori =================
let lastHeadY = 1.6;
function updateCalories(dt) {
  if (!['fight', 'train', 'rest', 'intro', 'down', 'pdown'].includes(state) || paused) return;
  headPos(_tmp);
  const vy = Math.abs(_tmp.y - lastHeadY) / Math.max(dt, 1e-3); lastHeadY = _tmp.y;
  const handS = (Math.min(gloves[0].speed, 8) + Math.min(gloves[1].speed, 8)) / 2;
  const target = handS * 0.85 + Math.min(vy, 2) * 1.2;
  P.inten = lerp(P.inten, target, damp(0.35, dt));
  const met = state === 'rest' ? 1.8 : 2.4 + 5.6 * clamp(P.inten / 1.6, 0, 1.5);
  P.kcal += met * 3.5 * ayar.kilo / 200 / 60 * dt;
}

// ================= Ana döngü =================
let lastPauseBtn = false;
function pollButtons() {
  if (!isXR()) return;
  let pressed = false;
  for (const c of ctrls) {
    const gp = c.src && c.src.gamepad; if (!gp) continue;
    if ((gp.buttons[5] && gp.buttons[5].pressed) || (gp.buttons[4] && gp.buttons[4].pressed && state === 'pdown')) {
      if (gp.buttons[5] && gp.buttons[5].pressed) pressed = true;
    }
  }
  if (pressed && !lastPauseBtn) togglePause();
  lastPauseBtn = pressed;
}
function togglePause() {
  if (!['fight', 'train', 'rest', 'intro', 'down'].includes(state)) return;
  paused = !paused;
  if (paused) showUI('pause'); else hideUI();
}
const _lf = new V3(), _lu = new V3();
function frame() {
  const rdt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;
  if (slowT > 0) { slowT -= rdt; timeScale = 0.35; } else timeScale = lerp(timeScale, 1, damp(6, rdt));
  const dt = paused ? 0 : rdt * timeScale;
  if (!isXR()) deskUpdate(rdt);
  pollButtons();
  updateGloves(paused ? 0 : rdt);
  if (actor) {
    if (actor.trainer) trainerUpdate(dt);
    else { actorDefend(actor, dt); aiUpdate(actor, dt); }
    actor.boxer.update(dt, t);
    checkActorPunch(actor);
  }
  if (!paused) {
    runTimers(rdt);
    updateFlow(rdt);
    P.comboT -= rdt; if (P.comboT <= 0) P.combo = 0;
    if (state === 'fight') { P.st = Math.min(100, P.st + rdt * 9); P.hp = Math.min(100, P.hp + rdt * 0.25); }
  }
  updateCalories(rdt);
  updateDrops(rdt); updateFloaters(rdt);
  if (center.life > 0) { center.life -= rdt; center.m.material.opacity = clamp(center.life / 0.4, 0, 1); if (center.life <= 0) center.m.visible = false; }
  vigA = Math.max(0, vigA - rdt * 1.6); vig.material.opacity = vigA;
  fadeA = lerp(fadeA, fadeTarget, damp(3, rdt)); fade.material.opacity = fadeA; fade.visible = fadeA > 0.01;
  arena.update(rdt, t);
  updateBoard(rdt); updateUI(rdt);
  // ses dinleyicisi başla birlikte
  headPos(_tmp); headQuat(_q);
  sfx.setListener(_tmp, _lf.set(0, 0, -1).applyQuaternion(_q), _lu.set(0, 1, 0).applyQuaternion(_q));
  sfx.tick();
  renderer.render(scene, camera);
}
renderer.setAnimationLoop(frame);

// ================= Masaüstü girdileri =================
const DESK_KEYS = { KeyQ: [0, 'hook'], KeyE: [1, 'hook'], KeyZ: [0, 'upper'], KeyC: [1, 'upper'], Digit1: [0, 'jab'], Digit2: [1, 'cross'], Digit3: [0, 'hook'], Digit4: [1, 'hook'], Digit5: [0, 'upper'], Digit6: [1, 'upper'] };
window.addEventListener('keydown', e => {
  if (state === 'off') return;
  desk.keys[e.code] = true;
  if (DESK_KEYS[e.code] && !e.repeat) { const [h, ty] = DESK_KEYS[e.code]; deskPunch(h, ty); }
  if (e.code === 'KeyR' && state === 'pdown') P.getUp = Math.min(1, P.getUp + 0.12);
  if (e.code === 'Escape' || e.code === 'KeyP') togglePause();
  if (['Space', 'KeyA', 'KeyD', 'KeyS'].includes(e.code)) e.preventDefault();
});
window.addEventListener('keyup', e => { desk.keys[e.code] = false; });
renderer.domElement.addEventListener('pointermove', e => {
  desk.mx = e.clientX / window.innerWidth * 2 - 1; desk.my = -(e.clientY / window.innerHeight * 2 - 1);
});
renderer.domElement.addEventListener('contextmenu', e => e.preventDefault());
renderer.domElement.addEventListener('pointerdown', e => {
  sfx.init();
  desk.mx = e.clientX / window.innerWidth * 2 - 1; desk.my = -(e.clientY / window.innerHeight * 2 - 1);
  if (ui.m.visible) { updateUI(0); if (ui.hover[2]) uiPress(ui.hover[2]); return; }
  if (state === 'pdown') { P.getUp = Math.min(1, P.getUp + 0.12); return; }
  const lead = ayar.solak ? 1 : 0;
  if (e.button === 0) deskPunch(lead, 'jab');
  if (e.button === 2) deskPunch(1 - lead, 'cross');
});
window.addEventListener('resize', () => {
  if (isXR()) return;
  camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ================= HTML menüsü =================
function refreshMenuStats() {
  const k = store.get('ce_toplam_kcal', 0), w = store.get('ce_galibiyet', {}), r = store.get('ce_pens_rekor', 0);
  const wins = Object.values(w).reduce((s, v) => s + v, 0);
  $('stats').textContent = (k > 0 || wins || r) ? `Toplam: ${k.toFixed(0)} kcal • ${wins} galibiyet • pens rekoru ${r}` : '';
}
function syncMenu() {
  document.querySelectorAll('input[name=mod]').forEach(i => { i.checked = i.value === ayar.mod; });
  document.querySelectorAll('input[name=rakip]').forEach(i => { i.checked = +i.value === ayar.rakip; });
  $('raunt').value = String(ayar.raunt); $('sure').value = String(ayar.sure);
  $('kilo').value = String(ayar.kilo); $('solak').checked = ayar.solak; $('perf').checked = ayar.perf; $('ses').checked = ayar.ses;
  $('rakipbaslik').textContent = ayar.mod === 'mac' ? 'Rakip' : 'Zorluk';
}
function readMenu() {
  const m = document.querySelector('input[name=mod]:checked'); if (m) ayar.mod = m.value;
  const r = document.querySelector('input[name=rakip]:checked'); if (r) ayar.rakip = +r.value;
  ayar.raunt = +$('raunt').value; ayar.sure = +$('sure').value;
  ayar.kilo = clamp(+$('kilo').value || 70, 35, 200); ayar.solak = $('solak').checked;
  const perf = $('perf').checked;
  if (perf !== ayar.perf) { ayar.perf = perf; applyPerf(); }
  ayar.ses = $('ses').checked; sfx.on = ayar.ses; if (sfx.ctx) sfx.setCrowd(sfx.crowdLvl);
  saveAyar();
  $('rakipbaslik').textContent = ayar.mod === 'mac' ? 'Rakip' : 'Zorluk';
}
function applyPerf() {
  renderer.shadowMap.enabled = !ayar.perf;
  if (arena.key) arena.key.castShadow = !ayar.perf;
  scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => { m.needsUpdate = true; }); });
}
document.querySelectorAll('#menu input, #menu select').forEach(el => el.addEventListener('change', () => { readMenu(); setupActor(); }));
$('flat').addEventListener('click', () => {
  readMenu(); sfx.init();
  $('menu').classList.add('hide'); $('deskhelp').hidden = false;
  startSession();
});
async function checkXR() {
  const info = $('xrinfo'), btn = $('vr');
  let inFrame = false;
  try { inFrame = window.self !== window.top; } catch (e) { inFrame = true; }
  const fp = document.featurePolicy || document.permissionsPolicy;
  let policyOk = true;
  try { if (fp && fp.allowsFeature) policyOk = fp.allowsFeature('xr-spatial-tracking'); } catch (e) {}
  const showNewTab = () => { const a = $('newtab'); try { a.href = window.location.href; a.hidden = false; } catch (e) {} };
  if (!window.isSecureContext) { info.textContent = 'VR için sayfa güvenli (https) bağlantıda açılmalı.'; info.className = 'bad'; return; }
  if (!navigator.xr) { info.textContent = 'Bu tarayıcı WebXR desteklemiyor. Quest 3 tarayıcısında aç ya da burada fare ve klavyeyle dene.'; info.className = 'bad'; return; }
  if (!policyOk) { info.textContent = 'VR bu pencerede engelli (sayfa bir çerçevenin içinde). "Yeni sekmede aç" ile dene.'; info.className = 'bad'; showNewTab(); return; }
  let ok = false;
  try { ok = await navigator.xr.isSessionSupported('immersive-vr'); }
  catch (e) { info.textContent = 'VR izni bu pencerede verilmedi. "Yeni sekmede aç" ile dene.'; info.className = 'bad'; showNewTab(); return; }
  if (ok) { btn.disabled = false; info.textContent = 'VR hazır. Gözlükteyken "VR\'da Oyna"ya bas.'; info.className = ''; }
  else { info.textContent = 'Bu cihazda VR gözlük bulunamadı. Quest 3 tarayıcısında aç ya da burada dene.'; info.className = 'bad'; if (inFrame) showNewTab(); }
}
$('vr').addEventListener('click', async () => {
  readMenu(); sfx.init();
  try {
    const session = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'] });
    await renderer.xr.setSession(session);
    session.addEventListener('end', () => {
      camera.position.set(0, 1.65, 0); camera.rotation.set(0, 0, 0);
      camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix();
      backToMenu();
    });
    $('menu').classList.add('hide');
    setTimeout(toLobby, 300);
  } catch (e) {
    $('xrinfo').textContent = 'VR başlatılamadı: ' + (e && e.message ? e.message : e); $('xrinfo').className = 'bad';
  }
});
syncMenu(); refreshMenuStats(); checkXR(); setupActor();
// sahne menünün arkasında yavaşça dönsün
window.__boks = {
  dbg, later,
  get state() { return state; }, set state(v) { state = v; }, P, tr, get actor() { return actor; }, gloves, desk, ayar, startSession, deskPunch, frame, ctrls,
  renderer, scene, camera, ui, uiPress, endRound, togglePause, get round() { return round; }, set roundT(v) { roundT = v; }, actorDown, playerDown, hurtPlayer, RAKIPLER
};
