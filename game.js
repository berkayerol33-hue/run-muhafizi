// Rün Muhafızı — özgün WebXR fantastik dalga savunma oyunu (three.js r170, MIT)
import * as THREE from './three.module.js';

const V3 = THREE.Vector3, Q = THREE.Quaternion;
const $ = id => document.getElementById(id);
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
};

// ================= Renderer / scene =================
const renderer = window.__mkRenderer ? window.__mkRenderer(THREE)
  : new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
if (renderer.xr.setFoveation) renderer.xr.setFoveation(1);
$('stage').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x150f30);
scene.fog = new THREE.Fog(0x241c48, 22, 95);
const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.05, 220);
camera.position.set(0, 1.6, 0);
const rig = new THREE.Group();
rig.add(camera);
scene.add(rig);

scene.add(new THREE.HemisphereLight(0xb8a8ff, 0x2a2030, 2.2));
const moonLight = new THREE.DirectionalLight(0xffdcb8, 2.0);
moonLight.position.set(30, 45, -60);
scene.add(moonLight);

// ================= Geometry helpers =================
function part(geo, color, m) {
  let g = geo.index ? geo.toNonIndexed() : geo;
  if (m) g.applyMatrix4(m);
  if (g.attributes.uv) g.deleteAttribute('uv');
  if (!g.attributes.normal) g.computeVertexNormals();
  const n = g.attributes.position.count, c = new Float32Array(n * 3);
  const col = new THREE.Color(color), tmp = new THREE.Color();
  const jitter = typeof color === 'object' && color.j ? color.j : 0;
  for (let i = 0; i < n; i += 3) {
    tmp.copy(col);
    if (jitter) tmp.multiplyScalar(1 + rand(-jitter, jitter));
    for (let k = 0; k < 3; k++) { c[(i + k) * 3] = tmp.r; c[(i + k) * 3 + 1] = tmp.g; c[(i + k) * 3 + 2] = tmp.b; }
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}
function merge(parts) {
  let n = 0;
  for (const p of parts) n += p.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
  let o = 0;
  for (const p of parts) {
    pos.set(p.attributes.position.array, o * 3);
    nor.set(p.attributes.normal.array, o * 3);
    col.set(p.attributes.color.array, o * 3);
    o += p.attributes.position.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeBoundingSphere();
  return g;
}
const M = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) =>
  new THREE.Matrix4().compose(new V3(x, y, z), new Q().setFromEuler(new THREE.Euler(rx, ry, rz)), new V3(sx, sy, sz));
const J = (hex, j) => { const c = new THREE.Color(hex); c.j = j; return c; };

const matStd = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
const matGlow = new THREE.MeshBasicMaterial({ vertexColors: true });
const matGlowAdd = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
const matFlash = new THREE.MeshBasicMaterial({ color: 0xffffff });
const matEyeRed = new THREE.MeshBasicMaterial({ color: 0xff3030 });

// ================= World =================
(function buildWorld() {
  const stat = [], glow = [];
  // ground: dark heath with color variation
  stat.push(part(new THREE.CircleGeometry(90, 56), J(0x2c2446, 0.18), M(0, -0.03, 0, -Math.PI / 2)));
  // arena platform
  stat.push(part(new THREE.CylinderGeometry(6.4, 6.9, 0.14, 40), J(0x6d6688, 0.06), M(0, -0.07, 0)));
  stat.push(part(new THREE.CylinderGeometry(2.25, 2.25, 0.02, 32), J(0x857ea3, 0.05), M(0, 0.005, 0)));
  // floor slabs between rings
  for (let i = 0; i < 16; i++) {
    const a = i / 16 * Math.PI * 2;
    stat.push(part(new THREE.BoxGeometry(0.06, 0.03, 3.6), 0x4e4766, M(Math.sin(a) * 4.2, 0.0, Math.cos(a) * 4.2, 0, a, 0)));
  }
  // rune rings & glyphs
  glow.push(part(new THREE.RingGeometry(6.05, 6.18, 72), 0x45d8ff, M(0, 0.012, 0, -Math.PI / 2)));
  glow.push(part(new THREE.RingGeometry(2.2, 2.28, 48), 0x45d8ff, M(0, 0.02, 0, -Math.PI / 2)));
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2, r = 5.55;
    glow.push(part(new THREE.BoxGeometry(0.06, 0.01, 0.32), 0x7cf0ff, M(Math.sin(a) * r, 0.015, Math.cos(a) * r, 0, a, 0)));
    glow.push(part(new THREE.BoxGeometry(0.22, 0.01, 0.05), 0x7cf0ff, M(Math.sin(a) * r, 0.015, Math.cos(a) * r, 0, a + 0.6, 0)));
  }
  // pillars with crystals
  for (let i = 0; i < 10; i++) {
    if (i === 3 || i === 7) continue;
    const a = i / 10 * Math.PI * 2 + 0.31, r = 7.7, x = Math.sin(a) * r, z = Math.cos(a) * r, h = rand(2.4, 4.6);
    stat.push(part(new THREE.BoxGeometry(1.0, 0.35, 1.0), J(0x5d5778, 0.1), M(x, 0.17, z, 0, a, 0)));
    stat.push(part(new THREE.CylinderGeometry(0.33, 0.4, h, 8), J(0x7a7296, 0.1), M(x, 0.35 + h / 2, z, 0, a, 0)));
    stat.push(part(new THREE.CylinderGeometry(0.42, 0.33, 0.25, 8), J(0x6a6388, 0.1), M(x, 0.47 + h, z, rand(-0.15, 0.15), a, rand(-0.15, 0.15))));
    glow.push(part(new THREE.OctahedronGeometry(0.26, 0), 0x6ff0ff, M(x, 1.0 + h, z, 0, a, 0, 1, 1.6, 1)));
  }
  // trees
  for (let i = 0; i < 46; i++) {
    const a = rand(0, Math.PI * 2), r = rand(11, 38), x = Math.sin(a) * r, z = Math.cos(a) * r, s = rand(0.8, 1.6);
    stat.push(part(new THREE.CylinderGeometry(0.12 * s, 0.18 * s, 1.2 * s, 5), 0x3a2a24, M(x, 0.6 * s, z)));
    for (let k = 0; k < 3; k++)
      stat.push(part(new THREE.ConeGeometry((1.3 - k * 0.32) * s, 1.6 * s, 7), J(0x1f3b3a, 0.25), M(x, (1.4 + k * 0.85) * s, z, 0, rand(0, 3), 0)));
  }
  // rocks
  for (let i = 0; i < 30; i++) {
    const a = rand(0, Math.PI * 2), r = rand(8.5, 30), s = rand(0.3, 1.1);
    stat.push(part(new THREE.DodecahedronGeometry(s, 0), J(0x4d4763, 0.2), M(Math.sin(a) * r, s * 0.3, Math.cos(a) * r, rand(0, 3), rand(0, 3), 0, 1, rand(0.5, 1), 1)));
  }
  // mountains
  for (let i = 0; i < 30; i++) {
    const a = i / 30 * Math.PI * 2 + rand(-0.1, 0.1), r = rand(55, 75), h = rand(10, 28);
    stat.push(part(new THREE.ConeGeometry(rand(9, 16), h, 6), J(0x2a2148, 0.15), M(Math.sin(a) * r, h / 2 - 1, Math.cos(a) * r, 0, rand(0, 3), 0)));
  }
  const world = new THREE.Mesh(merge(stat), matStd);
  world.matrixAutoUpdate = false;
  scene.add(world);
  const wg = new THREE.Mesh(merge(glow), matGlow);
  wg.matrixAutoUpdate = false;
  scene.add(wg);

  // sky dome with vertex gradient
  const sky = new THREE.SphereGeometry(180, 24, 14);
  const sp = sky.attributes.position, sc = new Float32Array(sp.count * 3);
  const top = new THREE.Color(0x07051a), mid = new THREE.Color(0x2b1f5c), hor = new THREE.Color(0x9a4f7e), c = new THREE.Color();
  for (let i = 0; i < sp.count; i++) {
    const y = sp.getY(i) / 180;
    if (y > 0.25) c.copy(mid).lerp(top, clamp((y - 0.25) / 0.6, 0, 1));
    else c.copy(hor).lerp(mid, clamp((y + 0.05) / 0.3, 0, 1));
    sc[i * 3] = c.r; sc[i * 3 + 1] = c.g; sc[i * 3 + 2] = c.b;
  }
  sky.setAttribute('color', new THREE.BufferAttribute(sc, 3));
  const skyMesh = new THREE.Mesh(sky, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  skyMesh.renderOrder = -10;
  scene.add(skyMesh);
  const moon = new THREE.Mesh(new THREE.CircleGeometry(7, 24), new THREE.MeshBasicMaterial({ color: 0xfff0d6, fog: false }));
  moon.position.set(45, 70, -120); moon.lookAt(0, 0, 0);
  scene.add(moon);
  const halo = new THREE.Mesh(new THREE.CircleGeometry(16, 24), new THREE.MeshBasicMaterial({ color: 0x6a4a9a, fog: false, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
  halo.position.set(45, 70, -121); halo.lookAt(0, 0, 0);
  scene.add(halo);
  const sg = new THREE.BufferGeometry(), spos = [];
  for (let i = 0; i < 500; i++) {
    const u = rand(0.08, 1), th = rand(0, Math.PI * 2), r = 170;
    spos.push(Math.cos(th) * Math.sqrt(1 - u * u) * r, u * r, Math.sin(th) * Math.sqrt(1 - u * u) * r);
  }
  sg.setAttribute('position', new THREE.Float32BufferAttribute(spos, 3));
  scene.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xe8e0ff, size: 2, sizeAttenuation: false, fog: false })));
})();

// ================= Particles =================
const dotTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,0.6)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
})();
const PN = 700;
const P = { pos: new Float32Array(PN * 3), col: new Float32Array(PN * 3), vel: new Float32Array(PN * 3), base: new Float32Array(PN * 3), life: new Float32Array(PN), max: new Float32Array(PN), grav: new Float32Array(PN), next: 0 };
const pGeo = new THREE.BufferGeometry();
pGeo.setAttribute('position', new THREE.BufferAttribute(P.pos, 3));
pGeo.setAttribute('color', new THREE.BufferAttribute(P.col, 3));
for (let i = 0; i < PN; i++) P.pos[i * 3 + 1] = -100;
const points = new THREE.Points(pGeo, new THREE.PointsMaterial({ size: 0.09, map: dotTex, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
points.frustumCulled = false;
scene.add(points);
const _c = new THREE.Color();
function emit(p, n, color, speed = 2, life = 0.6, grav = -3, spread = 1) {
  _c.set(color);
  for (let k = 0; k < n; k++) {
    const i = P.next; P.next = (P.next + 1) % PN;
    P.pos[i * 3] = p.x; P.pos[i * 3 + 1] = p.y; P.pos[i * 3 + 2] = p.z;
    const th = rand(0, Math.PI * 2), u = rand(-1, 1) * spread, s = speed * rand(0.3, 1), r = Math.sqrt(1 - u * u);
    P.vel[i * 3] = Math.cos(th) * r * s; P.vel[i * 3 + 1] = u * s + (spread < 1 ? speed * 0.5 : 0); P.vel[i * 3 + 2] = Math.sin(th) * r * s;
    P.base[i * 3] = _c.r; P.base[i * 3 + 1] = _c.g; P.base[i * 3 + 2] = _c.b;
    P.life[i] = P.max[i] = life * rand(0.6, 1.2); P.grav[i] = grav;
  }
}
function updateParticles(dt) {
  for (let i = 0; i < PN; i++) {
    if (P.life[i] <= 0) continue;
    P.life[i] -= dt;
    const j = i * 3;
    if (P.life[i] <= 0) { P.pos[j + 1] = -100; P.col[j] = P.col[j + 1] = P.col[j + 2] = 0; continue; }
    P.vel[j + 1] += P.grav[i] * dt;
    const d = Math.exp(-2 * dt);
    P.vel[j] *= d; P.vel[j + 2] *= d;
    P.pos[j] += P.vel[j] * dt; P.pos[j + 1] += P.vel[j + 1] * dt; P.pos[j + 2] += P.vel[j + 2] * dt;
    const f = P.life[i] / P.max[i];
    P.col[j] = P.base[j] * f; P.col[j + 1] = P.base[j + 1] * f; P.col[j + 2] = P.base[j + 2] * f;
  }
  pGeo.attributes.position.needsUpdate = true;
  pGeo.attributes.color.needsUpdate = true;
}

// ================= Audio (procedural) =================
let AC = null, master = null, noiseBuf = null;
function initAudio() {
  if (AC) { if (AC.state === 'suspended') AC.resume(); return; }
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    master = AC.createGain(); master.gain.value = 0.55; master.connect(AC.destination);
    noiseBuf = AC.createBuffer(1, AC.sampleRate, AC.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // ambient wind
    const s = AC.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 380;
    const g = AC.createGain(); g.gain.value = 0.05;
    const lfo = AC.createOscillator(); lfo.frequency.value = 0.09;
    const lg = AC.createGain(); lg.gain.value = 160; lfo.connect(lg).connect(f.frequency);
    s.connect(f).connect(g).connect(master); s.start(); lfo.start();
  } catch (e) { AC = null; }
}
function envl(g, t, a, peak, dec) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec);
}
function out(pan) {
  if (pan && AC.createStereoPanner) { const p = AC.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); p.connect(master); return p; }
  return master;
}
function nz(dur, type, freq, q, peak, a = 0.005, pan = 0, f2) {
  if (!AC) return;
  const t = AC.currentTime, s = AC.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
  const f = AC.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
  if (f2) f.frequency.exponentialRampToValueAtTime(f2, t + dur);
  const g = AC.createGain(); envl(g, t, a, peak, dur);
  s.connect(f).connect(g).connect(out(pan)); s.start(t); s.stop(t + a + dur + 0.05);
}
function tn(type, f0, f1, dur, peak, a = 0.005, delay = 0, pan = 0) {
  if (!AC) return;
  const t = AC.currentTime + delay, o = AC.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t + dur);
  const g = AC.createGain(); envl(g, t, a, peak, dur);
  o.connect(g).connect(out(pan)); o.start(t); o.stop(t + a + dur + 0.05);
}
const sfx = {
  whoosh: v => nz(0.16, 'bandpass', 500 + v * 300, 1.4, 0.18 * clamp(v / 4, 0.3, 1), 0.02, 0, 2600),
  hit: () => { tn('square', 240, 60, 0.12, 0.2); nz(0.1, 'highpass', 1800, 0.7, 0.28); },
  kill: () => { tn('sawtooth', 320, 45, 0.35, 0.16); nz(0.35, 'lowpass', 1200, 1, 0.3, 0.005, 0, 200); },
  fire: () => { nz(0.35, 'bandpass', 400, 0.9, 0.35, 0.01, 0, 1400); tn('sine', 160, 420, 0.25, 0.14); },
  boom: () => { nz(0.7, 'lowpass', 900, 0.8, 0.6, 0.008, 0, 80); tn('sine', 95, 30, 0.6, 0.4); },
  hurt: () => { tn('sawtooth', 170, 60, 0.35, 0.3); nz(0.2, 'lowpass', 600, 1, 0.3); },
  block: () => { tn('triangle', 820, 560, 0.25, 0.22); nz(0.12, 'bandpass', 3200, 2, 0.2); },
  clang: () => { tn('triangle', 1250, 1000, 0.35, 0.16); tn('triangle', 1870, 1500, 0.3, 0.1); },
  fizzle: () => nz(0.15, 'highpass', 3000, 1, 0.08),
  cast: pan => tn('sine', 500, 900, 0.5, 0.08, 0.1, 0, pan),
  growl: pan => { tn('sawtooth', 90, 60, 0.6, 0.09, 0.08, 0, pan); nz(0.5, 'lowpass', 300, 2, 0.12, 0.08, pan); },
  heal: () => { tn('sine', 520, 780, 0.3, 0.12); tn('sine', 780, 1040, 0.3, 0.1, 0.005, 0.12); },
  wave: () => [330, 392, 523].forEach((f, i) => tn('triangle', f, f, 0.5, 0.16, 0.02, i * 0.17)),
  start: () => [262, 392, 523, 784].forEach((f, i) => tn('triangle', f, f * 1.01, 0.4, 0.15, 0.01, i * 0.09)),
  over: () => { tn('sine', 330, 80, 1.4, 0.25, 0.05); tn('sine', 247, 60, 1.6, 0.2, 0.05, 0.3); }
};

// ================= Canvas-text panels =================
function makePanel(w, h, cw, ch) {
  const c = document.createElement('canvas'); c.width = cw; c.height = ch;
  const ctx = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, fog: false }));
  mesh.renderOrder = 10;
  return { c, ctx, tex, mesh };
}
const FONT = '"Cinzel", Georgia, serif';
const banner = makePanel(2.6, 0.65, 1024, 256);
banner.mesh.visible = false;
scene.add(banner.mesh);
let bannerT = 0, bannerDur = 0;
function showBanner(title, sub, dur = 3.5) {
  const { ctx, c } = banner;
  ctx.clearRect(0, 0, c.width, c.height);
  const g = ctx.createLinearGradient(0, 0, c.width, 0);
  g.addColorStop(0, 'rgba(20,12,44,0)'); g.addColorStop(0.15, 'rgba(20,12,44,0.82)'); g.addColorStop(0.85, 'rgba(20,12,44,0.82)'); g.addColorStop(1, 'rgba(20,12,44,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 20, c.width, 216);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(255,154,60,0.8)'; ctx.shadowBlur = 18;
  ctx.fillStyle = '#fff3dd'; ctx.font = `800 ${sub ? 86 : 100}px ${FONT}`;
  ctx.fillText(title, 512, sub ? 100 : 128);
  if (sub) { ctx.shadowBlur = 0; ctx.fillStyle = '#c9bdf0'; ctx.font = `600 40px ${FONT}`; ctx.fillText(sub, 512, 182); }
  banner.tex.needsUpdate = true;
  head(_head); headDir(_fwd);
  banner.mesh.position.copy(_head).addScaledVector(_fwd, 3.2);
  banner.mesh.position.y = _head.y + 0.45;
  banner.mesh.lookAt(_head.x, banner.mesh.position.y, _head.z);
  banner.mesh.visible = true;
  banner.mesh.material.opacity = 1;
  bannerT = 0; bannerDur = dur;
}
// wrist HUD on spell hand
const wrist = makePanel(0.15, 0.09, 320, 192);

// ================= Player rig: holders, sword, spell hand =================
const holders = { sword: new THREE.Group(), spell: new THREE.Group() };
rig.add(holders.sword, holders.spell);

// sword
const swordMount = new THREE.Group();
holders.sword.add(swordMount);
const swordGeo = merge([
  part(new THREE.CylinderGeometry(0.018, 0.022, 0.2, 8), 0x3b2418, M(0, 0, -0.0, Math.PI / 2)),
  part(new THREE.SphereGeometry(0.03, 8, 6), 0xd8b25a, M(0, 0, 0.11)),
  part(new THREE.BoxGeometry(0.24, 0.035, 0.035), 0xd8b25a, M(0, 0, -0.11)),
  part(new THREE.BoxGeometry(0.06, 0.008, 1.0), 0xc8cfe0, M(0, 0, -0.62)),
  part(new THREE.ConeGeometry(0.0425, 0.09, 4), 0xc8cfe0, M(0, 0, -1.16, -Math.PI / 2, Math.PI / 4, 0, 1, 1, 0.19))
]);
const swordMesh = new THREE.Mesh(swordGeo, matStd);
swordMount.add(swordMesh);
const swordGlow = new THREE.Mesh(merge([
  part(new THREE.BoxGeometry(0.012, 0.012, 0.9), 0x6ff0ff, M(0, 0.006, -0.6)),
  part(new THREE.SphereGeometry(0.02, 6, 4), 0xff9a3c, M(0, 0, -0.11))
]), matGlow);
swordMount.add(swordGlow);
const lightBlade = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.024, 0.95, 8), new THREE.MeshBasicMaterial({ color: 0x8ff6ff }));
lightBlade.rotation.x = Math.PI / 2; lightBlade.position.z = -0.6; lightBlade.visible = false;
swordMount.add(lightBlade);
const BLADE_BASE = new V3(0, 0, -0.16), BLADE_TIP = new V3(0, 0, -1.15);

// spell hand: gauntlet, orb, shield
const gauntlet = new THREE.Mesh(merge([
  part(new THREE.BoxGeometry(0.075, 0.05, 0.1), 0x4a3a6a, M(0, 0, 0.03)),
  part(new THREE.BoxGeometry(0.08, 0.02, 0.05), 0xd8b25a, M(0, 0.03, 0.04)),
  part(new THREE.CylinderGeometry(0.04, 0.045, 0.08, 7), 0x3a2d55, M(0, 0, 0.11, Math.PI / 2))
]), matStd);
holders.spell.add(gauntlet);
const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.035, 1), new THREE.MeshBasicMaterial({ color: 0xff8a2a }));
orb.position.set(0, 0.0, -0.07);
holders.spell.add(orb);
const shield = new THREE.Mesh(new THREE.CircleGeometry(0.32, 28), new THREE.MeshBasicMaterial({ color: 0x55d8ff, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
const shieldRim = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.33, 28), new THREE.MeshBasicMaterial({ color: 0x9ff4ff, side: THREE.DoubleSide }));
shield.add(shieldRim);
shield.position.set(0, 0, -0.14);
shield.visible = false;
holders.spell.add(shield);
wrist.mesh.position.set(0, 0.055, 0.07);
wrist.mesh.rotation.x = -1.0;
holders.spell.add(wrist.mesh);

// sword trail ribbon
const TRN = 14;
const trail = { base: [], tip: [], spd: new Float32Array(TRN) };
for (let i = 0; i < TRN; i++) { trail.base.push(new V3()); trail.tip.push(new V3()); }
const trGeo = new THREE.BufferGeometry();
const trPos = new Float32Array(TRN * 2 * 3), trCol = new Float32Array(TRN * 2 * 3), trIdx = [];
for (let i = 0; i < TRN - 1; i++) { const a = i * 2; trIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
trGeo.setIndex(trIdx);
trGeo.setAttribute('position', new THREE.BufferAttribute(trPos, 3));
trGeo.setAttribute('color', new THREE.BufferAttribute(trCol, 3));
const trailMesh = new THREE.Mesh(trGeo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
trailMesh.frustumCulled = false;
scene.add(trailMesh);

// damage vignette (sphere around head)
const hurtSphere = new THREE.Mesh(new THREE.SphereGeometry(0.4, 12, 8), new THREE.MeshBasicMaterial({ color: 0xff1a1a, transparent: true, opacity: 0, side: THREE.BackSide, depthTest: false, depthWrite: false, fog: false }));
hurtSphere.renderOrder = 999;
scene.add(hurtSphere);

// start stone (VR)
const stone = new THREE.Group();
stone.add(new THREE.Mesh(merge([part(new THREE.DodecahedronGeometry(0.2, 0), J(0x5a5278, 0.15))]), matStd));
const stoneRune = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.012, 6, 32), new THREE.MeshBasicMaterial({ color: 0x6ff0ff }));
stone.add(stoneRune);
stone.visible = false;
scene.add(stone);

// ================= XR controllers & hands =================
const grips = [0, 1].map(i => renderer.xr.getControllerGrip(i));
const rays = [0, 1].map(i => renderer.xr.getController(i));
const hands = [0, 1].map(i => renderer.xr.getHand(i));
const srcs = [null, null];
for (let i = 0; i < 2; i++) {
  rig.add(grips[i], rays[i], hands[i]);
  for (const o of [grips[i], rays[i], hands[i]]) {
    o.addEventListener('connected', e => { srcs[i] = e.data; });
    o.addEventListener('disconnected', () => { srcs[i] = null; });
  }
  rays[i].addEventListener('selectstart', () => onSelect(i));
  rays[i].addEventListener('squeezestart', () => { if (roleOf(i) === 'spell') input.shieldHeld = true; });
  rays[i].addEventListener('squeezeend', () => { if (roleOf(i) === 'spell') input.shieldHeld = false; });
}
let lefty = store.get('rm_lefty', false);
function roleOf(i) {
  const s = srcs[i]; if (!s) return null;
  const swordSide = lefty ? 'left' : 'right';
  if (s.handedness === swordSide) return 'sword';
  if (s.handedness === 'left' || s.handedness === 'right') return 'spell';
  return null;
}
const input = { fire: false, shieldHeld: false, turnLatch: false, gp: { sword: null, spell: null }, hand: { sword: false, spell: false }, aimIdx: -1 };
function onSelect(i) {
  const role = roleOf(i);
  if (role === 'spell') input.fire = true;
  if (role === 'sword' && state === 'menu' && stoneReady) startGame();
}

// ================= Player =================
const player = { hp: 100, mana: 100, score: 0, combo: 0, comboT: 0, kills: 0, hurtT: 0 };
const _head = new V3(), _fwd = new V3(), _v = new V3(), _v2 = new V3(), _v3 = new V3(), _q = new Q(), _m = new THREE.Matrix4();
function isXR() { return renderer.xr.isPresenting; }
function head(outV) {
  if (isXR()) return outV.setFromMatrixPosition(renderer.xr.getCamera().matrixWorld);
  return camera.getWorldPosition(outV);
}
function headDir(outV) {
  if (isXR()) { outV.set(0, 0, -1).transformDirection(renderer.xr.getCamera().matrixWorld); }
  else camera.getWorldDirection(outV);
  outV.y = 0;
  if (outV.lengthSq() < 1e-6) outV.set(0, 0, -1);
  return outV.normalize();
}
function hurt(dmg, from) {
  if (state !== 'play') return;
  player.hp = Math.max(0, player.hp - dmg);
  player.hurtT = 0.5; player.combo = 0;
  sfx.hurt(); buzz('sword', 0.8, 120); buzz('spell', 0.8, 120);
  hudDirty = true;
  if (player.hp <= 0) gameOver();
}
function buzz(role, v, ms) {
  const gp = input.gp[role];
  try { const h = gp && gp.hapticActuators && gp.hapticActuators[0]; if (h && h.pulse) h.pulse(v, ms); } catch (e) {}
}
function addScore(n) {
  player.combo += 1; player.comboT = 2.6;
  const mult = Math.min(4, 1 + Math.floor(player.combo / 3) * 0.5);
  player.score += Math.round(n * mult);
  hudDirty = true;
}

// ================= Enemies =================
function armGeo(color, claw) {
  return merge([
    part(new THREE.CylinderGeometry(0.075, 0.055, 0.62, 5), color, M(0, -0.31, 0)),
    part(new THREE.ConeGeometry(0.08, 0.2, 4), claw, M(0, -0.7, 0, Math.PI))
  ]);
}
const GEO = {
  shade: {
    body: merge([
      part(new THREE.CylinderGeometry(0.22, 0.46, 1.0, 7), J(0x2a2140, 0.15), M(0, 0.5, 0)),
      part(new THREE.DodecahedronGeometry(0.32, 0), J(0x3b2f5c, 0.12), M(0, 1.1, 0, 0, 0, 0, 1, 0.9, 0.8)),
      part(new THREE.IcosahedronGeometry(0.21, 0), J(0x4a3d72, 0.1), M(0, 1.5, 0.06)),
      part(new THREE.ConeGeometry(0.05, 0.3, 5), 0xd9cbb0, M(0.13, 1.7, 0.0, 0, 0, -0.5)),
      part(new THREE.ConeGeometry(0.05, 0.3, 5), 0xd9cbb0, M(-0.13, 1.7, 0.0, 0, 0, 0.5)),
      part(new THREE.ConeGeometry(0.06, 0.25, 4), 0x2a2140, M(0, 1.25, -0.28, -1.0)),
      part(new THREE.ConeGeometry(0.05, 0.2, 4), 0x2a2140, M(0, 0.98, -0.3, -1.1))
    ]),
    eyes: merge([
      part(new THREE.BoxGeometry(0.07, 0.035, 0.02), 0xffcf40, M(0.08, 1.52, 0.25, 0, 0, -0.2)),
      part(new THREE.BoxGeometry(0.07, 0.035, 0.02), 0xffcf40, M(-0.08, 1.52, 0.25, 0, 0, 0.2))
    ]),
    arm: armGeo(J(0x3b2f5c, 0.1), 0xd9cbb0), shoulder: [0.37, 1.25, 0]
  },
  caster: {
    body: merge([
      part(new THREE.CylinderGeometry(0.2, 0.5, 1.3, 8), J(0x17323d, 0.12), M(0, 0.65, 0)),
      part(new THREE.DodecahedronGeometry(0.3, 0), J(0x1f4652, 0.1), M(0, 1.4, 0, 0, 0, 0, 1, 0.9, 0.85)),
      part(new THREE.ConeGeometry(0.3, 0.6, 7), J(0x12262e, 0.1), M(0, 1.88, -0.02)),
      part(new THREE.SphereGeometry(0.17, 7, 5), 0x05080a, M(0, 1.72, 0.08)),
      part(new THREE.TorusGeometry(0.34, 0.03, 5, 14), 0xd8b25a, M(0, 1.0, 0, Math.PI / 2))
    ]),
    eyes: merge([
      part(new THREE.SphereGeometry(0.03, 6, 4), 0xff4ff0, M(0.065, 1.74, 0.23)),
      part(new THREE.SphereGeometry(0.03, 6, 4), 0xff4ff0, M(-0.065, 1.74, 0.23))
    ]),
    arm: armGeo(J(0x1f4652, 0.1), 0x9ff4ff), shoulder: [0.36, 1.5, 0]
  },
  wisp: {
    body: merge([
      part(new THREE.IcosahedronGeometry(0.26, 0), J(0x2b1a40, 0.2), M(0, 0, 0)),
      ...[0, 1, 2, 3, 4, 5].map(k => part(new THREE.ConeGeometry(0.05, 0.22, 4), 0x3d2660, M(Math.cos(k) * 0.24, Math.sin(k * 2.1) * 0.2, Math.sin(k) * 0.24, k, k * 1.3, k * 0.7)))
    ]),
    eyes: merge([part(new THREE.IcosahedronGeometry(0.15, 1), 0x7dfcff, M(0, 0, 0.12))]),
    arm: null
  },
  golem: {
    body: merge([
      part(new THREE.BoxGeometry(0.42, 1.0, 0.45), J(0x6b6560, 0.12), M(0.3, 0.5, 0)),
      part(new THREE.BoxGeometry(0.42, 1.0, 0.45), J(0x6b6560, 0.12), M(-0.3, 0.5, 0)),
      part(new THREE.BoxGeometry(1.25, 1.1, 0.75), J(0x77706a, 0.1), M(0, 1.6, 0, 0.1)),
      part(new THREE.BoxGeometry(0.55, 0.5, 0.55), J(0x6b6560, 0.1), M(0, 2.42, 0.08)),
      part(new THREE.BoxGeometry(0.6, 0.15, 0.4), 0x3f6a3a, M(0.25, 2.2, -0.15, 0.2, 0.3)),
      part(new THREE.BoxGeometry(0.5, 0.12, 0.5), 0x3f6a3a, M(-0.3, 2.68, 0, 0, 0.5)),
      part(new THREE.DodecahedronGeometry(0.25, 0), 0x57524e, M(0.55, 2.25, -0.2))
    ]),
    eyes: merge([
      part(new THREE.BoxGeometry(0.12, 0.06, 0.02), 0xff7a2a, M(0.12, 2.47, 0.36)),
      part(new THREE.BoxGeometry(0.12, 0.06, 0.02), 0xff7a2a, M(-0.12, 2.47, 0.36)),
      part(new THREE.OctahedronGeometry(0.16, 0), 0xff7a2a, M(0, 1.7, 0.39, 0, 0, 0, 1, 1.4, 0.3))
    ]),
    arm: merge([
      part(new THREE.BoxGeometry(0.4, 1.1, 0.4), J(0x6b6560, 0.12), M(0, -0.55, 0)),
      part(new THREE.BoxGeometry(0.55, 0.5, 0.55), J(0x5d5853, 0.1), M(0, -1.3, 0))
    ]), shoulder: [0.82, 2.0, 0]
  }
};
const TYPES = {
  shade: { name: 'Gölge', hp: 3, speed: 1.35, r: 0.42, h: 1.75, score: 10, dmg: 10, color: 0xb488ff },
  caster: { name: 'Büyücü', hp: 2, speed: 0.95, r: 0.45, h: 2.05, score: 20, dmg: 12, color: 0xff4ff0 },
  wisp: { name: 'Ruh', hp: 1, speed: 2.4, r: 0.32, h: 0, fly: true, score: 15, dmg: 8, color: 0x7dfcff },
  golem: { name: 'Taş Dev', hp: 28, speed: 0.75, r: 0.95, h: 2.75, score: 200, dmg: 25, color: 0xff7a2a, boss: true }
};
const eyeMats = {};
for (const k in GEO) eyeMats[k] = matGlow;
const enemies = [];
function spawnEnemy(type, angle, dist) {
  const T = TYPES[type], G = GEO[type];
  const root = new THREE.Group();
  const body = new THREE.Mesh(G.body, matStd);
  const eyes = new THREE.Mesh(G.eyes, matGlow);
  root.add(body, eyes);
  let armL = null, armR = null;
  if (G.arm) {
    const s = G.shoulder;
    armL = new THREE.Group(); armL.position.set(-s[0], s[1], s[2]); armL.add(new THREE.Mesh(G.arm, matStd));
    armR = new THREE.Group(); armR.position.set(s[0], s[1], s[2]); armR.add(new THREE.Mesh(G.arm, matStd));
    root.add(armL, armR);
  }
  const center = _v.set(rig.position.x, 0, rig.position.z);
  root.position.set(center.x + Math.sin(angle) * dist, 0, center.z + Math.cos(angle) * dist);
  if (T.fly) root.position.y = rand(2.5, 3.5);
  scene.add(root);
  const hpBar = T.boss ? new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.08), new THREE.MeshBasicMaterial({ color: 0xff5a2a, fog: false })) : null;
  if (hpBar) { hpBar.position.set(0, 3.15, 0); root.add(hpBar); }
  const e = { type, T, root, body, eyes, armL, armR, hpBar, hp: T.hp, state: 'walk', t: 0, hitCd: 0, stagger: 0, kx: 0, kz: 0, flash: 0, phase: rand(0, 10), castT: rand(2, 4), dead: false, dieT: 0, strafe: Math.random() < 0.5 ? 1 : -1 };
  enemies.push(e);
  head(_head);
  sfx.growl(clamp(relAngle(root.position) / 1.6, -1, 1));
  emit(root.position.clone().setY(root.position.y + 0.8), 18, T.color, 2.5, 0.8, 1, 1);
  return e;
}
function relAngle(p) { // signed angle (radians) of point p relative to head forward, positive = right
  head(_head); headDir(_fwd);
  const dx = p.x - _head.x, dz = p.z - _head.z;
  const ang = Math.atan2(dx, dz) - Math.atan2(_fwd.x, _fwd.z);
  let a = Math.atan2(Math.sin(ang), Math.cos(ang));
  return -a;
}
function damageEnemy(e, dmg, kx, kz, from) {
  if (e.dead) return;
  e.hp -= dmg;
  e.flash = 0.09;
  if (e.T.boss) { e.stagger = Math.max(e.stagger, 0.12); e.kx = kx * 0.15; e.kz = kz * 0.15; }
  else { e.stagger = 0.4; e.kx = kx; e.kz = kz; }
  if (e.state === 'windup' && !e.T.boss) { e.state = 'walk'; e.t = 0; addScore(5); }
  if (e.hpBar) { e.hpBar.scale.x = Math.max(0.001, e.hp / e.T.hp); }
  if (e.hp <= 0) killEnemy(e);
}
function killEnemy(e) {
  e.dead = true; e.dieT = 0;
  player.kills++;
  addScore(e.T.score);
  sfx.kill();
  const p = _v.copy(e.root.position); p.y += e.T.fly ? 0 : e.T.h * 0.55;
  emit(p, e.T.boss ? 120 : 40, e.T.color, e.T.boss ? 5 : 3, 0.9, -2, 1);
  emit(p, 20, 0xffffff, 2, 0.4, 0, 1);
  if (Math.random() < (e.T.boss ? 1 : 0.12)) spawnHeal(p);
}
function removeEnemy(e) {
  scene.remove(e.root);
  if (e.hpBar) { e.hpBar.geometry.dispose(); e.hpBar.material.dispose(); }
  enemies.splice(enemies.indexOf(e), 1);
}

// ================= Projectiles & pickups =================
const fireballs = [], orbsE = [], heals = [];
const fbGeo = new THREE.IcosahedronGeometry(0.11, 1), fbMat = new THREE.MeshBasicMaterial({ color: 0xffa040 });
const orbGeo = new THREE.IcosahedronGeometry(0.13, 1), orbMat = new THREE.MeshBasicMaterial({ color: 0xd44fff });
const healGeo = new THREE.OctahedronGeometry(0.1, 0), healMat = new THREE.MeshBasicMaterial({ color: 0x6dff9a });
function castFireball(origin, dir) {
  if (player.mana < 30) { sfx.fizzle(); emit(origin, 6, 0x888888, 0.5, 0.3, 0, 1); return; }
  player.mana -= 30; hudDirty = true;
  const m = new THREE.Mesh(fbGeo, fbMat);
  m.position.copy(origin);
  scene.add(m);
  fireballs.push({ m, vel: dir.clone().normalize().multiplyScalar(15), life: 3 });
  sfx.fire(); buzz('spell', 0.4, 50);
}
function castOrb(e) {
  const m = new THREE.Mesh(orbGeo, orbMat);
  m.position.copy(e.root.position); m.position.y += 1.5;
  const fwd = _v.set(Math.sin(e.root.rotation.y), 0, Math.cos(e.root.rotation.y));
  m.position.addScaledVector(fwd, 0.5);
  scene.add(m);
  head(_head);
  const vel = _v2.copy(_head).sub(m.position).normalize().multiplyScalar(3.4).clone();
  orbsE.push({ m, vel, life: 9 });
  sfx.cast(clamp(relAngle(m.position) / 1.6, -1, 1));
}
function spawnHeal(p) {
  const m = new THREE.Mesh(healGeo, healMat);
  m.position.copy(p); m.position.y = Math.max(1.0, Math.min(p.y, 1.5));
  scene.add(m);
  heals.push({ m, life: 14 });
}
function explode(p) {
  sfx.boom();
  emit(p, 70, 0xff8a2a, 5, 0.8, -1, 1);
  emit(p, 30, 0xffe08a, 2.5, 0.5, 1, 1);
  for (const e of enemies) {
    if (e.dead) continue;
    const ep = _v3.copy(e.root.position); if (!e.T.fly) ep.y += Math.min(1.2, e.T.h * 0.5);
    const d = ep.distanceTo(p);
    if (d < 2.4 + e.T.r * 0.5) {
      const dx = e.root.position.x - p.x, dz = e.root.position.z - p.z, l = Math.hypot(dx, dz) || 1;
      damageEnemy(e, Math.max(1, 3.2 * (1 - d / 3)), dx / l * 3, dz / l * 3, 'fire');
    }
  }
  for (const o of orbsE) if (o.life > 0 && o.m.position.distanceTo(p) < 2) { o.life = 0; emit(o.m.position, 12, 0xd44fff, 2, 0.4, 0, 1); }
  for (let i = 0; i < 2; i++) buzz(i ? 'spell' : 'sword', 0.3, 60);
  if (state === 'menu' && stone.visible && stone.position.distanceTo(p) < 1.2 && stoneReady) startGame();
}

// ================= Collision helpers =================
const _d1 = new V3(), _d2 = new V3(), _r = new V3(), _c1 = new V3(), _c2 = new V3();
let segS = 0;
function segSegDist2(p1, q1, p2, q2) {
  _d1.subVectors(q1, p1); _d2.subVectors(q2, p2); _r.subVectors(p1, p2);
  const a = _d1.dot(_d1), e = _d2.dot(_d2), f = _d2.dot(_r);
  let s, t;
  if (a <= 1e-8 && e <= 1e-8) { segS = 0; return _r.dot(_r); }
  if (a <= 1e-8) { s = 0; t = clamp(f / e, 0, 1); }
  else {
    const c = _d1.dot(_r);
    if (e <= 1e-8) { t = 0; s = clamp(-c / a, 0, 1); }
    else {
      const b = _d1.dot(_d2), den = a * e - b * b;
      s = den !== 0 ? clamp((b * f - c * e) / den, 0, 1) : 0;
      t = (b * s + f) / e;
      if (t < 0) { t = 0; s = clamp(-c / a, 0, 1); }
      else if (t > 1) { t = 1; s = clamp((b - c) / a, 0, 1); }
    }
  }
  segS = s;
  _c1.copy(p1).addScaledVector(_d1, s); _c2.copy(p2).addScaledVector(_d2, t);
  return _c1.distanceToSquared(_c2);
}
function pointSegDist2(p, a, b) {
  _d1.subVectors(b, a); const l = _d1.lengthSq();
  const t = l > 0 ? clamp(_r.subVectors(p, a).dot(_d1) / l, 0, 1) : 0;
  segS = t;
  _c1.copy(a).addScaledVector(_d1, t);
  return _c1.distanceToSquared(p);
}

// ================= Game state & waves =================
let state = 'menu', stoneReady = false, overT = 0;
let wave = 0, waveQueue = [], spawnT = 0, waveRest = 0, waveFacing = 0;
let best = store.get('rm_best', { score: 0, wave: 0 });
function updateBest() { $('best').textContent = best.score ? `En iyi skor: ${best.score} (dalga ${best.wave})` : ''; }
updateBest();

function clearField() {
  for (const e of [...enemies]) removeEnemy(e);
  for (const arr of [fireballs, orbsE, heals]) { for (const o of arr) scene.remove(o.m); arr.length = 0; }
}
function startGame() {
  initAudio();
  clearField();
  Object.assign(player, { hp: 100, mana: 100, score: 0, combo: 0, comboT: 0, kills: 0, hurtT: 0 });
  wave = 0; waveQueue = []; waveRest = 1.2;
  state = 'play'; stone.visible = false; stoneReady = false;
  sfx.start();
  hudDirty = true;
  if (!isXR()) { $('menu').classList.add('hide'); $('hud').style.display = 'block'; $('hint').style.display = 'block'; }
}
function nextWave() {
  wave++;
  const n = wave, q = [];
  for (let i = 0; i < 2 + n; i++) q.push('shade');
  if (n >= 2) for (let i = 0; i < Math.floor(n * 0.8); i++) q.push('wisp');
  if (n >= 3) for (let i = 0; i < Math.floor((n - 1) / 2); i++) q.push('caster');
  for (let i = q.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [q[i], q[j]] = [q[j], q[i]]; }
  if (n % 5 === 0) q.unshift('golem');
  waveQueue = q; spawnT = 0.8;
  headDir(_fwd); waveFacing = Math.atan2(_fwd.x, _fwd.z);
  sfx.wave();
  showBanner(`Dalga ${n}`, n % 5 === 0 ? 'Taş Dev uyandı!' : n === 1 ? 'Gölgeler yaklaşıyor' : `${q.length} düşman geliyor`, 3);
  hudDirty = true;
}
function gameOver() {
  state = 'over'; overT = 0;
  sfx.over();
  for (const e of enemies) if (!e.dead) { e.dead = true; e.dieT = 0; emit(_v.copy(e.root.position).setY(1), 25, e.T.color, 3, 0.8, -2, 1); }
  if (player.score > best.score) { best = { score: player.score, wave }; store.set('rm_best', best); }
  updateBest();
  showBanner('Yenildin', `Skor ${player.score} · Dalga ${wave}`, 6);
  if (!isXR()) {
    $('hud').style.display = 'none'; $('hint').style.display = 'none';
    $('menu').classList.remove('hide');
    $('flat').textContent = 'Tekrar Oyna';
    $('xrinfo').textContent = `Yenildin. Skorun ${player.score}, dalga ${wave}.`;
    $('xrinfo').className = '';
  }
}
function showStone() {
  head(_head); headDir(_fwd);
  stone.position.copy(_head).addScaledVector(_fwd, 0.7);
  stone.position.y = Math.max(0.8, _head.y - 0.35);
  stone.visible = true; stoneReady = false;
  setTimeout(() => { stoneReady = true; }, 700);
}

// ================= HUD =================
let hudDirty = true, hudT = 0;
function drawHUD() {
  const { ctx, c } = wrist;
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.fillStyle = 'rgba(18,12,40,0.85)'; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(4, 4, 312, 184, 18) : ctx.rect(4, 4, 312, 184); ctx.fill();
  ctx.strokeStyle = '#6ff0ff'; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = '#fff3dd'; ctx.font = `700 30px ${FONT}`; ctx.textBaseline = 'top';
  ctx.fillText(state === 'play' ? `Dalga ${wave}` : 'Rün Muhafızı', 20, 16);
  ctx.textAlign = 'right'; ctx.fillText(String(player.score), 300, 16); ctx.textAlign = 'left';
  const bar = (y, v, col, label) => {
    ctx.fillStyle = '#3a2f55'; ctx.fillRect(20, y, 280, 22);
    ctx.fillStyle = col; ctx.fillRect(20, y, 280 * clamp(v / 100, 0, 1), 22);
    ctx.fillStyle = '#fff'; ctx.font = '600 18px Inter, sans-serif'; ctx.fillText(label, 26, y + 2);
  };
  bar(66, player.hp, '#ff5a5a', `Can ${Math.ceil(player.hp)}`);
  bar(100, player.mana, '#5fb8ff', `Mana ${Math.floor(player.mana)}`);
  ctx.fillStyle = '#ffb35c'; ctx.font = '600 22px Inter, sans-serif';
  const mult = Math.min(4, 1 + Math.floor(player.combo / 3) * 0.5);
  ctx.fillText(player.combo > 1 ? `Seri x${player.combo}  (çarpan ${mult})` : `Öldürülen ${player.kills}`, 20, 140);
  wrist.tex.needsUpdate = true;
  if (!isXR()) {
    $('hud').innerHTML = `Dalga ${wave} · Skor ${player.score}${player.combo > 1 ? ` · Seri x${player.combo}` : ''}`
      + `<div class="bar"><i style="width:${player.hp}%;background:#ff5a5a"></i></div>`
      + `<div class="bar" style="margin-top:4px"><i style="width:${player.mana}%;background:#5fb8ff"></i></div>`;
  }
}

// ================= Desktop controls =================
const mouse = new THREE.Vector2(0.15, -0.1), keys = {};
const ray = new THREE.Raycaster();
const dom = renderer.domElement;
dom.addEventListener('pointermove', e => { mouse.x = e.clientX / window.innerWidth * 2 - 1; mouse.y = -(e.clientY / window.innerHeight) * 2 + 1; });
dom.addEventListener('pointerdown', e => {
  if (isXR() || state !== 'play') return;
  if (e.button === 0) input.fire = true;
  if (e.button === 2) input.shieldHeld = true;
});
dom.addEventListener('pointerup', e => { if (e.button === 2 && !isXR()) input.shieldHeld = false; });
dom.addEventListener('contextmenu', e => e.preventDefault());
window.addEventListener('keydown', e => {
  keys[e.code] = true;
  if (e.code === 'Space' && state === 'play' && !isXR()) { input.fire = true; e.preventDefault(); }
  if (e.code === 'Escape' && !isXR() && state === 'play') pauseToMenu();
});
window.addEventListener('keyup', e => { keys[e.code] = false; });
function pauseToMenu() {
  state = 'menu';
  clearField();
  $('menu').classList.remove('hide'); $('hud').style.display = 'none'; $('hint').style.display = 'none';
  $('flat').textContent = 'Tarayıcıda Oyna';
}
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

const warnL = $('warnL'), warnR = $('warnR');
const desktopAim = new V3(), _hand = new V3(), _up = new V3(0, 1, 0), _rigQ = new Q();
function poseDesktop() {
  rig.updateMatrixWorld(true);
  holders.sword.visible = holders.spell.visible = true;
  swordMesh.visible = swordGlow.visible = gauntlet.visible = true; lightBlade.visible = false;
  ray.setFromCamera(mouse, camera);
  desktopAim.copy(ray.ray.origin).addScaledVector(ray.ray.direction, 1.45);
  _rigQ.copy(rig.quaternion).invert();
  // sword hand
  _hand.set(0.26, -0.36, -0.32); camera.localToWorld(_hand);
  _m.lookAt(_hand, desktopAim, _up); _q.setFromRotationMatrix(_m);
  holders.sword.position.copy(rig.worldToLocal(_hand.clone()));
  holders.sword.quaternion.copy(_rigQ).multiply(_q);
  // spell hand
  _hand.set(-0.3, -0.34, -0.42); camera.localToWorld(_hand);
  _v.copy(ray.ray.origin).addScaledVector(ray.ray.direction, 6);
  _m.lookAt(_hand, _v, _up); _q.setFromRotationMatrix(_m);
  holders.spell.position.copy(rig.worldToLocal(_hand.clone()));
  holders.spell.quaternion.copy(_rigQ).multiply(_q);
  swordMount.rotation.set(0, 0, 0);
}
function moveDesktop(dt) {
  if (keys.KeyA || keys.ArrowLeft || keys.KeyQ) rig.rotation.y += 1.8 * dt;
  if (keys.KeyD || keys.ArrowRight || keys.KeyE) rig.rotation.y -= 1.8 * dt;
  if (Math.abs(mouse.x) > 0.8) rig.rotation.y -= Math.sign(mouse.x) * (Math.abs(mouse.x) - 0.8) * 8 * dt;
  const f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
  if (f) { headDir(_fwd); rig.position.addScaledVector(_fwd, f * 2.2 * dt); }
}

// ================= XR pose update =================
const aimDir = new V3(), aimOrigin = new V3();
function poseXR(dt) {
  input.gp.sword = input.gp.spell = null;
  let swordPosed = false, spellPosed = false;
  for (let i = 0; i < 2; i++) {
    const role = roleOf(i); if (!role) continue;
    const src = srcs[i], h = holders[role];
    if (src.hand) {
      const j = hands[i].joints;
      const mc = j && j['middle-finger-metacarpal'];
      if (!mc || !mc.visible) continue;
      h.position.copy(mc.position); h.quaternion.copy(mc.quaternion);
      input.hand[role] = true;
    } else {
      if (!grips[i].visible) continue;
      h.position.copy(grips[i].position); h.quaternion.copy(grips[i].quaternion);
      input.hand[role] = false;
      input.gp[role] = src.gamepad || null;
    }
    if (role === 'spell') { spellPosed = true; input.aimIdx = i; } else swordPosed = true;
  }
  holders.sword.visible = swordPosed; holders.spell.visible = spellPosed;
  if (input.hand.sword) { swordMount.rotation.set(0, 0, 0); swordMount.position.set(0, 0, 0.12); }
  else { swordMount.rotation.set(0.3, 0, 0); swordMount.position.set(0, 0, 0); }
  swordMesh.visible = swordGlow.visible = !input.hand.sword;
  lightBlade.visible = input.hand.sword;
  gauntlet.visible = !input.hand.spell;

  // locomotion & snap turn
  const gs = input.gp.spell, gw = input.gp.sword;
  const ax = gp => gp && gp.axes ? (gp.axes.length >= 4 ? [gp.axes[2], gp.axes[3]] : [gp.axes[0] || 0, gp.axes[1] || 0]) : [0, 0];
  const [mx, my] = ax(gs);
  if (Math.hypot(mx, my) > 0.2 && state === 'play') {
    headDir(_fwd);
    const right = _v.set(-_fwd.z, 0, _fwd.x);
    rig.position.addScaledVector(_fwd, -my * 2.0 * dt).addScaledVector(right, mx * 2.0 * dt);
  }
  const [tx] = ax(gw);
  if (Math.abs(tx) > 0.7) { if (!input.turnLatch) { snapTurn(tx > 0 ? -Math.PI / 6 : Math.PI / 6); input.turnLatch = true; } }
  else if (Math.abs(tx) < 0.3) input.turnLatch = false;
}
function snapTurn(a) {
  head(_head);
  const before = _head.clone();
  rig.rotation.y += a;
  rig.updateMatrixWorld(true);
  // rotate rig position around head
  const dx = rig.position.x - before.x, dz = rig.position.z - before.z;
  const c = Math.cos(a), s = Math.sin(a);
  rig.position.x = before.x + dx * c + dz * s;
  rig.position.z = before.z - dx * s + dz * c;
}

// ================= Main loop =================
const clock = new THREE.Clock();
const swordBase = new V3(), swordTip = new V3(), prevTip = new V3(), tipVel = new V3();
let tipSpeed = 0, whooshCd = 0, firstSword = true, gameTime = 0;

function frame() {
  const dt = Math.min(clock.getDelta(), 0.05);
  gameTime += dt;
  if (isXR()) poseXR(dt);
  else { if (state === 'play') moveDesktop(dt); poseDesktop(); }
  // keep player inside arena
  head(_head);
  const hr = Math.hypot(_head.x, _head.z);
  if (hr > 5.6) { rig.position.x -= _head.x * (1 - 5.6 / hr); rig.position.z -= _head.z * (1 - 5.6 / hr); }
  scene.updateMatrixWorld();
  head(_head);

  // sword kinematics
  swordMount.updateMatrixWorld(true);
  swordBase.copy(BLADE_BASE).applyMatrix4(swordMount.matrixWorld);
  swordTip.copy(BLADE_TIP).applyMatrix4(swordMount.matrixWorld);
  if (firstSword) { prevTip.copy(swordTip); firstSword = false; }
  tipVel.subVectors(swordTip, prevTip).divideScalar(Math.max(dt, 1e-3));
  const instSpeed = Math.min(tipVel.length(), 25);
  tipSpeed = tipSpeed * 0.4 + instSpeed * 0.6;
  prevTip.copy(swordTip);
  whooshCd -= dt;
  if (tipSpeed > 4 && whooshCd <= 0 && holders.sword.visible) { sfx.whoosh(tipSpeed); whooshCd = 0.3; }
  updateTrail();

  // spell input
  if (input.fire) {
    input.fire = false;
    if (state === 'play' && !input.shieldHeld) {
      orb.getWorldPosition(aimOrigin);
      if (isXR()) {
        const r = rays[input.aimIdx >= 0 ? input.aimIdx : 0];
        const j = input.hand.spell && hands[input.aimIdx] ? hands[input.aimIdx].joints : null;
        if (j && j['middle-finger-tip'] && j['wrist']) { _v.copy(j['middle-finger-tip'].position).sub(j['wrist'].position).applyQuaternion(rig.quaternion); aimDir.copy(_v).normalize(); }
        else aimDir.set(0, 0, -1).applyQuaternion(r.getWorldQuaternion(_q));
      } else aimDir.copy(ray.ray.direction);
      castFireball(aimOrigin, aimDir);
    }
  }
  shield.visible = input.shieldHeld && state === 'play' && holders.spell.visible;
  if (shield.visible) shield.material.opacity = 0.28 + Math.sin(gameTime * 9) * 0.06;
  orb.scale.setScalar(player.mana >= 30 ? 1 + Math.sin(gameTime * 6) * 0.12 : 0.45);

  if (state === 'play') updatePlay(dt);
  if (state === 'over') { overT += dt; if (overT > 2.5 && isXR() && !stone.visible) { showStone(); showBanner(`Skor ${player.score} · Dalga ${wave}`, 'Yeniden başlamak için taşa kılıçla vur', 0); } }
  wrist.mesh.visible = isXR();
  if (state !== 'play' && stone.visible) {
    stone.rotation.y += dt * 0.8; stoneRune.rotation.x = gameTime; stoneRune.rotation.y = gameTime * 0.7;
    const d2 = pointSegDist2(stone.position, swordBase, swordTip);
    if (stoneReady && d2 < 0.28 * 0.28 && tipSpeed > 1.0) {
      emit(stone.position, 60, 0x6ff0ff, 3, 0.8, 0, 1); buzz('sword', 1, 80);
      startGame();
    }
  }
  updateEnemies(dt);
  updateProjectiles(dt);
  updateParticles(dt);

  // banner fade
  if (banner.mesh.visible) {
    bannerT += dt;
    if (bannerDur > 0 && bannerT > bannerDur) {
      banner.mesh.material.opacity = Math.max(0, 1 - (bannerT - bannerDur) / 0.6);
      if (banner.mesh.material.opacity <= 0) banner.mesh.visible = false;
    }
  }
  // hurt vignette
  player.hurtT = Math.max(0, player.hurtT - dt);
  hurtSphere.position.copy(_head);
  hurtSphere.material.opacity = player.hurtT * 0.7 + (state === 'play' && player.hp < 30 ? 0.08 + Math.sin(gameTime * 4) * 0.04 : 0);
  hurtSphere.visible = hurtSphere.material.opacity > 0.01;

  if (!isXR() && state === 'play') {
    let l = 0, r = 0;
    for (const e of enemies) {
      if (e.dead) continue;
      const d = Math.hypot(e.root.position.x - _head.x, e.root.position.z - _head.z);
      if (d > 7) continue;
      const a = relAngle(e.root.position), w = d < 2.5 ? 1 : 0.5;
      if (a > 0.7) r = Math.max(r, w); else if (a < -0.7) l = Math.max(l, w);
    }
    warnL.style.opacity = l; warnR.style.opacity = r;
  } else warnL.style.opacity = warnR.style.opacity = 0;
  hudT -= dt;
  if (hudDirty && hudT <= 0) { drawHUD(); hudDirty = false; hudT = 0.1; }
  renderer.render(scene, camera);
}

function updateTrail() {
  for (let i = TRN - 1; i > 0; i--) { trail.base[i].copy(trail.base[i - 1]); trail.tip[i].copy(trail.tip[i - 1]); trail.spd[i] = trail.spd[i - 1]; }
  trail.base[0].copy(swordBase).lerp(swordTip, 0.35); trail.tip[0].copy(swordTip); trail.spd[0] = holders.sword.visible ? clamp((tipSpeed - 2.5) / 5, 0, 1) : 0;
  for (let i = 0; i < TRN; i++) {
    const f = (1 - i / TRN) * trail.spd[i];
    trail.base[i].toArray(trPos, i * 6); trail.tip[i].toArray(trPos, i * 6 + 3);
    trCol[i * 6] = 0.1 * f; trCol[i * 6 + 1] = 0.35 * f; trCol[i * 6 + 2] = 0.45 * f;
    trCol[i * 6 + 3] = 0.35 * f; trCol[i * 6 + 4] = 0.85 * f; trCol[i * 6 + 5] = 1.0 * f;
  }
  trGeo.attributes.position.needsUpdate = true; trGeo.attributes.color.needsUpdate = true;
}

function updatePlay(dt) {
  player.mana = Math.min(100, player.mana + 13 * dt);
  if (player.comboT > 0) { player.comboT -= dt; if (player.comboT <= 0) { player.combo = 0; hudDirty = true; } }
  if (Math.floor(gameTime * 4) !== Math.floor((gameTime - dt) * 4)) hudDirty = true;
  const alive = enemies.filter(e => !e.dead).length;
  if (!waveQueue.length && alive === 0) {
    if (waveRest <= 0) { waveRest = wave === 0 ? 0.01 : 3.5; if (wave > 0) { player.hp = Math.min(100, player.hp + 20); sfx.heal(); showBanner(`Dalga ${wave} temizlendi`, '+20 can', 2.6); } }
    waveRest -= dt;
    if (waveRest <= 0) { nextWave(); waveRest = 0; }
  } else if (waveQueue.length) {
    spawnT -= dt;
    const maxAlive = 5 + wave;
    if (spawnT <= 0 && alive < maxAlive) {
      const type = waveQueue.shift();
      const arc = Math.min(Math.PI * 0.85, (0.9 + wave * 0.18));
      spawnEnemy(type, waveFacing + rand(-arc, arc), type === 'golem' ? 15 : rand(15, 19));
      spawnT = Math.max(0.55, 2.2 - wave * 0.13);
    }
  }
}

function updateEnemies(dt) {
  head(_head);
  for (let k = enemies.length - 1; k >= 0; k--) {
    const e = enemies[k], T = e.T, R = e.root;
    if (e.dead) {
      e.dieT += dt;
      const s = Math.max(0.001, 1 - e.dieT * 3);
      R.scale.set(s, s, s); R.position.y += (T.fly ? -1 : 0.5) * dt;
      if (e.dieT > 0.33) removeEnemy(e);
      continue;
    }
    e.t += dt; e.hitCd -= dt; e.phase += dt;
    if (e.flash > 0) { e.flash -= dt; e.body.material = e.flash > 0 ? matFlash : matStd; }
    const dx = _head.x - R.position.x, dz = _head.z - R.position.z, dist = Math.hypot(dx, dz) || 0.001;
    const nx = dx / dist, nz = dz / dist;
    const face = Math.atan2(dx, dz);
    let dr = face - R.rotation.y; dr = Math.atan2(Math.sin(dr), Math.cos(dr));
    R.rotation.y += dr * Math.min(1, dt * (e.state === 'windup' ? 2 : 6));

    if (e.stagger > 0) {
      e.stagger -= dt;
      R.position.x += e.kx * dt; R.position.z += e.kz * dt;
      e.kx *= Math.exp(-6 * dt); e.kz *= Math.exp(-6 * dt);
      if (e.armL) { e.armL.rotation.x = 0.6; e.armR.rotation.x = 0.6; }
      continue;
    }
    if (T.fly) { updateWisp(e, dt, dist, nx, nz); continue; }

    const reach = 0.72 + T.r;
    let speed = T.speed * (state === 'play' ? 1 : 0);
    if (e.type === 'caster') {
      if (dist < 6.5) speed = -T.speed * 0.6;
      else if (dist < 8.5) speed = 0;
      if (dist < 10 && state === 'play') {
        // strafe
        R.position.x += -nz * e.strafe * 0.5 * dt; R.position.z += nx * e.strafe * 0.5 * dt;
        if (e.state === 'walk') { e.castT -= dt; if (e.castT <= 0) { e.state = 'windup'; e.t = 0; } }
      }
      if (e.state === 'windup') {
        speed = 0;
        e.armL.rotation.x = e.armR.rotation.x = -2.4 + Math.sin(e.t * 20) * 0.1;
        if (Math.random() < 0.6) emit(_v.copy(R.position).setY(2.1).addScaledVector(_v2.set(nx, 0, nz), 0.3), 1, 0xff4ff0, 0.5, 0.4, 0.5, 1);
        if (e.t > 0.9) { castOrb(e); e.state = 'walk'; e.t = 0; e.castT = rand(3.2, 5); }
      } else { e.armL.rotation.x = -0.4 + Math.sin(e.phase * 3) * 0.2; e.armR.rotation.x = -0.4 - Math.sin(e.phase * 3) * 0.2; }
    } else {
      if (e.state === 'walk') {
        if (dist < reach && state === 'play') { e.state = 'windup'; e.t = 0; e.eyes.material = matEyeRed; sfx.growl(clamp(relAngle(R.position) / 1.6, -1, 1)); }
        const sw = Math.sin(e.phase * (T.boss ? 3 : 6));
        e.armL.rotation.x = -0.35 + sw * 0.5; e.armR.rotation.x = -0.35 - sw * 0.5;
        e.body.position.y = Math.abs(sw) * 0.04;
      }
      if (e.state === 'windup') {
        speed = 0;
        const wu = T.boss ? 1.3 : 0.85;
        const k = clamp(e.t / wu, 0, 1);
        e.armL.rotation.x = e.armR.rotation.x = -0.35 - k * 2.4;
        if (e.t > wu) {
          // strike
          e.state = 'recover'; e.t = 0; e.eyes.material = matGlow;
          e.armL.rotation.x = e.armR.rotation.x = -0.6;
          if (dist < reach + 0.45) resolveMelee(e, nx, nz);
          if (T.boss) emit(_v.copy(R.position).addScaledVector(_v2.set(nx, 0, nz), 1.4).setY(0.1), 50, 0xc8b8a0, 3, 0.7, -4, 0.6);
        }
      } else if (e.state === 'recover') {
        speed = 0;
        e.armL.rotation.x += (-0.35 - e.armL.rotation.x) * Math.min(1, dt * 4); e.armR.rotation.x = e.armL.rotation.x;
        if (e.t > (T.boss ? 1.0 : 0.75)) { e.state = 'walk'; e.t = 0; }
      }
    }
    if (dist > reach * 0.85 || speed < 0) { R.position.x += nx * speed * dt; R.position.z += nz * speed * dt; }
    if (e.state !== 'windup' && e.eyes.material !== matGlow) e.eyes.material = matGlow;
  }
  // separation
  for (let i = 0; i < enemies.length; i++) for (let j = i + 1; j < enemies.length; j++) {
    const a = enemies[i], b = enemies[j]; if (a.dead || b.dead || a.T.fly || b.T.fly) continue;
    const dx = b.root.position.x - a.root.position.x, dz = b.root.position.z - a.root.position.z, d = Math.hypot(dx, dz), min = a.T.r + b.T.r;
    if (d < min && d > 1e-4) { const push = (min - d) * 0.5, px = dx / d * push, pz = dz / d * push; a.root.position.x -= px; a.root.position.z -= pz; b.root.position.x += px; b.root.position.z += pz; }
  }
  // sword vs enemies
  if (holders.sword.visible && tipSpeed > 1.6) {
    for (const e of enemies) {
      if (e.dead || e.hitCd > 0) continue;
      let d2, rr;
      if (e.T.fly) { d2 = pointSegDist2(e.root.position, swordBase, swordTip); rr = e.T.r + 0.05; }
      else {
        _v.copy(e.root.position).setY(0.15); _v2.copy(e.root.position).setY(e.T.h);
        d2 = segSegDist2(swordBase, swordTip, _v, _v2); rr = e.T.r + 0.04;
      }
      if (d2 < rr * rr) {
        const dmg = clamp(tipSpeed / 3.5, 0.6, 2.6);
        _v3.copy(swordBase).lerp(swordTip, segS);
        const hx = tipVel.x, hz = tipVel.z, hl = Math.hypot(hx, hz) || 1;
        e.hitCd = 0.3;
        sfx.hit(); buzz('sword', clamp(0.35 + dmg * 0.25, 0, 1), 60);
        emit(_v3, 22, e.T.color, 3, 0.5, -4, 1);
        emit(_v3, 8, 0xffffff, 2, 0.25, 0, 1);
        damageEnemy(e, dmg, hx / hl * 2.6, hz / hl * 2.6, 'sword');
      }
    }
  }
}
function updateWisp(e, dt, dist, nx, nz) {
  const R = e.root;
  R.rotation.z += dt * 2;
  if (state !== 'play') return;
  const targetY = dist > 3 ? 2.0 + Math.sin(e.phase * 2) * 0.5 : _head.y;
  const side = Math.sin(e.phase * 1.7) * (dist > 3 ? 1.2 : 0.3);
  const sp = dist > 3 ? e.T.speed : e.T.speed * 0.8;
  R.position.x += (nx * sp + -nz * side) * dt;
  R.position.z += (nz * sp + nx * side) * dt;
  R.position.y += (targetY - R.position.y) * Math.min(1, dt * 2.5);
  if (Math.random() < 0.3) emit(R.position, 1, 0x7dfcff, 0.3, 0.5, 0.3, 1);
  if (R.position.distanceTo(_head) < 0.38) {
    if (blockedByShield(R.position)) { sfx.block(); buzz('spell', 0.7, 60); addScore(5); }
    else hurt(e.T.dmg, e);
    e.dead = true; e.dieT = 0;
    emit(R.position, 30, 0x7dfcff, 3, 0.6, 0, 1);
  }
}
function shieldFacing(dirX, dirZ) { // dir: from head toward threat
  if (!shield.visible) return false;
  shield.getWorldQuaternion(_q);
  const n = _v.set(0, 0, 1).applyQuaternion(_q); // circle normal; DoubleSide so either way
  holders.spell.getWorldQuaternion(_q);
  const f = _v2.set(0, 0, -1).applyQuaternion(_q);
  return (f.x * dirX + f.z * dirZ) > 0.25;
}
function blockedByShield(p) {
  if (!shield.visible) return false;
  const sc = shield.getWorldPosition(_v3);
  if (sc.distanceTo(p) < 0.5) return true;
  const dx = p.x - _head.x, dz = p.z - _head.z, l = Math.hypot(dx, dz) || 1;
  return shieldFacing(dx / l, dz / l) && sc.distanceTo(_head) < 0.9 && sc.distanceTo(p) < 0.9;
}
function resolveMelee(e, nx, nz) {
  if (state !== 'play') return;
  if (shieldFacing(-nx, -nz)) {
    sfx.block(); buzz('spell', 1, 90);
    emit(shield.getWorldPosition(_v3), 30, 0x7cf0ff, 3, 0.5, 0, 1);
    if (!e.T.boss) { e.stagger = 0.9; e.kx = -nx * 3; e.kz = -nz * 3; }
    player.mana = Math.min(100, player.mana + 15);
    addScore(5);
    if (e.T.boss) hurt(Math.round(e.T.dmg * 0.3), e);
  } else hurt(e.T.dmg, e);
}

function updateProjectiles(dt) {
  head(_head);
  for (let i = fireballs.length - 1; i >= 0; i--) {
    const f = fireballs[i];
    f.life -= dt;
    f.m.position.addScaledVector(f.vel, dt);
    f.vel.y -= 1.2 * dt;
    if (Math.random() < 0.9) emit(f.m.position, 2, 0xff7a20, 0.6, 0.35, 1, 1);
    let boom = f.life <= 0 || f.m.position.y < 0.05;
    if (!boom) for (const e of enemies) {
      if (e.dead) continue;
      const p = e.root.position;
      if (e.T.fly) { if (p.distanceTo(f.m.position) < e.T.r + 0.15) { boom = true; break; } }
      else if (Math.hypot(p.x - f.m.position.x, p.z - f.m.position.z) < e.T.r + 0.15 && f.m.position.y < e.T.h + 0.1) { boom = true; break; }
    }
    if (!boom) for (const o of orbsE) if (o.life > 0 && o.m.position.distanceTo(f.m.position) < 0.3) { boom = true; break; }
    if (!boom && stone.visible && stone.position.distanceTo(f.m.position) < 0.35) boom = true;
    if (boom) { explode(f.m.position); scene.remove(f.m); fireballs.splice(i, 1); }
  }
  for (let i = orbsE.length - 1; i >= 0; i--) {
    const o = orbsE[i];
    o.life -= dt;
    if (o.life > 0 && state === 'play') {
      _v.copy(_head).sub(o.m.position).normalize().multiplyScalar(3.4);
      o.vel.lerp(_v, Math.min(1, dt * 0.7));
      o.m.position.addScaledVector(o.vel, dt);
      o.m.rotation.y += dt * 4;
      if (Math.random() < 0.6) emit(o.m.position, 1, 0xd44fff, 0.3, 0.4, 0, 1);
      if (holders.sword.visible && pointSegDist2(o.m.position, swordBase, swordTip) < 0.2 * 0.2) {
        sfx.clang(); buzz('sword', 0.6, 50); addScore(8);
        emit(o.m.position, 25, 0xd44fff, 3, 0.5, -2, 1); o.life = 0;
      } else if (blockedByShield(o.m.position) && shield.getWorldPosition(_v3).distanceTo(o.m.position) < 0.45) {
        sfx.block(); buzz('spell', 0.7, 60); addScore(5);
        emit(o.m.position, 25, 0x7cf0ff, 3, 0.5, -2, 1); o.life = 0;
      } else if (o.m.position.distanceTo(_head) < 0.3) {
        hurt(12); emit(o.m.position, 25, 0xd44fff, 2, 0.5, 0, 1); o.life = 0;
      }
    }
    if (o.life <= 0) { scene.remove(o.m); orbsE.splice(i, 1); }
  }
  for (let i = heals.length - 1; i >= 0; i--) {
    const h = heals[i];
    h.life -= dt;
    h.m.rotation.y += dt * 2; h.m.position.y += Math.sin(gameTime * 3) * 0.002;
    const d = Math.hypot(_head.x - h.m.position.x, _head.z - h.m.position.z);
    if (d > 0.7) { h.m.position.x += (_head.x - h.m.position.x) / d * 0.6 * dt; h.m.position.z += (_head.z - h.m.position.z) / d * 0.6 * dt; }
    if (Math.random() < 0.3) emit(h.m.position, 1, 0x6dff9a, 0.3, 0.5, 0.5, 1);
    const near = q => q.visible && q.getWorldPosition(_v).distanceTo(h.m.position) < 0.25;
    if (state === 'play' && (near(holders.sword) || near(holders.spell) || h.m.position.distanceTo(_head) < 0.35 || (!isXR() && d < 0.9))) {
      player.hp = Math.min(100, player.hp + 15); hudDirty = true; sfx.heal();
      emit(h.m.position, 30, 0x6dff9a, 2, 0.6, 1, 1); h.life = 0;
    }
    if (h.life <= 0) { scene.remove(h.m); heals.splice(i, 1); }
  }
}

renderer.setAnimationLoop(frame);

// ================= Menu / XR entry =================
const lb = $('lefty');
lb.checked = lefty;
lb.addEventListener('change', () => { lefty = lb.checked; store.set('rm_lefty', lefty); });
$('flat').addEventListener('click', () => { initAudio(); rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0); startGame(); });

async function checkXR() {
  const info = $('xrinfo'), btn = $('vr');
  let inFrame = false;
  try { inFrame = window.self !== window.top; } catch (e) { inFrame = true; }
  const fp = document.featurePolicy || document.permissionsPolicy;
  let policyOk = true;
  try { if (fp && fp.allowsFeature) policyOk = fp.allowsFeature('xr-spatial-tracking'); } catch (e) {}
  const showNewTab = () => {
    const a = $('newtab');
    try { a.href = window.location.href; a.hidden = false; } catch (e) {}
  };
  if (!window.isSecureContext) { info.textContent = 'VR için sayfa güvenli (https) bağlantıda açılmalı.'; info.className = 'bad'; return; }
  if (!navigator.xr) { info.textContent = 'Bu tarayıcı WebXR desteklemiyor. Quest 3 tarayıcısında aç ya da burada fareyle oyna.'; info.className = 'bad'; return; }
  if (!policyOk) {
    info.textContent = 'VR bu pencerede engelli (sayfa bir çerçevenin içinde açılıyor). "Yeni sekmede aç" ile dene, olmazsa burada fareyle oyna.';
    info.className = 'bad'; showNewTab(); return;
  }
  let ok = false;
  try { ok = await navigator.xr.isSessionSupported('immersive-vr'); }
  catch (e) {
    info.textContent = 'VR izni bu pencerede verilmedi (' + (e && e.name || 'hata') + '). "Yeni sekmede aç" ile dene.';
    info.className = 'bad'; showNewTab(); return;
  }
  if (ok) { btn.disabled = false; info.textContent = 'VR hazır. Gözlükteyken "VR\'a Gir"e bas.'; info.className = ''; }
  else { info.textContent = 'Bu cihazda VR gözlük bulunamadı. Quest 3 tarayıcısında aç ya da burada fareyle oyna.'; info.className = 'bad'; if (inFrame) showNewTab(); }
}
$('vr').addEventListener('click', async () => {
  initAudio();
  try {
    const session = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'] });
    rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0);
    await renderer.xr.setSession(session);
    session.addEventListener('end', () => {
      state = 'menu'; clearField(); stone.visible = false; banner.mesh.visible = false;
      camera.position.set(0, 1.6, 0); camera.quaternion.identity(); camera.fov = 70; camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix();
      rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0);
      $('flat').textContent = 'Tarayıcıda Oyna';
      $('menu').classList.remove('hide');
    });
    $('menu').classList.add('hide');
    state = 'menu'; clearField();
    setTimeout(() => { showBanner('Rün Muhafızı', 'Başlamak için taşa kılıçla vur', 0); showStone(); }, 400);
  } catch (e) {
    $('xrinfo').textContent = 'VR başlatılamadı: ' + (e && e.message ? e.message : e);
    $('xrinfo').className = 'bad';
  }
});
checkXR();
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { hudDirty = true; });
window.__game = { get state() { return state; }, player, enemies, fireballs, orbsE, heals, startGame, spawnEnemy, get wave() { return wave; }, set mouse(v) { mouse.set(v[0], v[1]); }, keys, input, frame, holders, rig, camera, renderer, srcs, grips, rays, hands, onSelect, get tipSpeed() { return tipSpeed; } };
