// Spin Salonu — özgün WebXR masa tenisi (three.js r170, MIT)
import * as THREE from './three.module.js';
import * as P from './physics.js';
import { buildHall, buildTable, buildPaddle, buildBall, buildRobot, solveArm, canvas } from './world.js';
import * as SND from './audio.js';

const V3 = THREE.Vector3, Q = THREE.Quaternion;
const $ = id => document.getElementById(id);
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const TOP = P.T.top;
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
};

// ================= Ayarlar =================
const LEVELS = [
  { name: 'Çaylak', react: 0.30, vmax: 2.8, speed: 6.5, spin: 35, err: 0.2, aim: 0.35, miss: 0.16, depth: [0.5, 0.95] },
  { name: 'Kulüp', react: 0.2, vmax: 3.8, speed: 8.5, spin: 75, err: 0.12, aim: 0.55, miss: 0.09, depth: [0.55, 1.1] },
  { name: 'Usta', react: 0.13, vmax: 5.0, speed: 10.5, spin: 115, err: 0.07, aim: 0.75, miss: 0.05, depth: [0.7, 1.18] },
  { name: 'Şampiyon', react: 0.07, vmax: 6.8, speed: 13, spin: 150, err: 0.04, aim: 0.9, miss: 0.025, depth: [0.85, 1.22] }
];
const MODES = { match: 'Maç', serve: 'Servis antrenmanı', drill: 'Top makinesi' };
const settings = Object.assign({ mode: 'match', lvl: 1, len: 3, angle: 0, lefty: false }, store.get('spin.settings', {}));
const best = Object.assign({ drill: 0, serve: 0, wins: [0, 0, 0, 0] }, store.get('spin.best', {}));
const saveSettings = () => store.set('spin.settings', settings);
let gsRef = () => 'menu';
const curMode = () => gsRef() === 'play' ? settings.mode : 'match';

// ================= Çizici / sahne =================
const renderer = window.__mkRenderer ? window.__mkRenderer(THREE)
  : new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
if (renderer.xr.setFoveation) renderer.xr.setFoveation(0.6);
$('stage').appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.03, 60);
const rig = new THREE.Group();
rig.add(camera); scene.add(rig);

buildHall(scene, renderer);
const table = buildTable(); scene.add(table);
const { ball: ballMesh, shadow: ballShadow } = buildBall();
scene.add(ballMesh); scene.add(ballShadow);
const robot = buildRobot(); robot.root.position.set(0, 0, -2.0); scene.add(robot.root);
const aiPaddle = buildPaddle(); scene.add(aiPaddle);
const myPaddle = buildPaddle(); scene.add(myPaddle);

// ================= Top durumu =================
const ball = { p: [0, TOP + 0.3, 1.5], v: [0, 0, 0], w: [0, 0, 0], nc: 0, live: false, held: 'none' };
const ballQ = new Q();
function setBall(p, v = [0, 0, 0], w = [0, 0, 0]) {
  ball.p[0] = p[0]; ball.p[1] = p[1]; ball.p[2] = p[2];
  ball.v[0] = v[0]; ball.v[1] = v[1]; ball.v[2] = v[2];
  ball.w[0] = w[0]; ball.w[1] = w[1]; ball.w[2] = w[2]; ball.nc = 0;
}

// ================= Durum =================
let gs = 'menu';          // menu | play
gsRef = () => gs;
let paused = false;
let xrMode = false;
let simT = 0;
const pt = { phase: 'idle', server: 0, lastHit: -1, b: [0, 0], srvOwn: false, net: false, overAt: 0, winner: -1, hits: 0 };
const score = { p: [0, 0], g: [0, 0], first: 0, done: false };
const practice = { serveScore: 0, serveCount: 0, streak: 0, target: [0.3, -0.8] };
let lastShot = null;      // {speed, spin, type}

// ================= Yazı panelleri (VR ve masaüstü) =================
function makePanel(w, h, cw, ch) {
  const [c, g] = canvas(cw, ch);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false }));
  return { c, g, t, mesh, w, h };
}
function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }

// skor tabelası (hakem masası)
const board = makePanel(0.62, 0.34, 620, 340);
board.mesh.position.set(2.12, 1.06, 0.1); board.mesh.rotation.y = -0.85; scene.add(board.mesh);
const boardBack = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.38, 0.04), new THREE.MeshStandardMaterial({ color: 0x15181f, roughness: 0.4, metalness: 0.5 }));
boardBack.position.copy(board.mesh.position); boardBack.rotation.copy(board.mesh.rotation); boardBack.translateZ(-0.025); scene.add(boardBack);
function drawBoard() {
  const g = board.g, W = 620, H = 340;
  g.clearRect(0, 0, W, H);
  g.fillStyle = '#0b0e14'; g.fillRect(0, 0, W, H);
  g.font = '700 30px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (gs === 'play' && settings.mode === 'match') {
    const names = ['SEN', 'TOPAÇ'];
    for (let i = 0; i < 2; i++) {
      const x = i === 0 ? 160 : 460;
      g.fillStyle = '#9fb0cc'; g.fillText(names[i], x, 38);
      g.fillStyle = '#1a2130'; rr(g, x - 115, 64, 230, 190, 16); g.fill();
      g.fillStyle = i === 0 ? '#ffffff' : '#ffb08f'; g.font = '800 150px system-ui,sans-serif';
      g.fillText(String(score.p[i]), x, 166);
      g.font = '700 30px system-ui,sans-serif';
      g.fillStyle = '#ffd28a'; g.fillText('Oyun ' + score.g[i], x, 292);
      if (pt.server === i && pt.phase !== 'over') { g.fillStyle = '#ff6a3d'; g.beginPath(); g.arc(x + (i === 0 ? 100 : -100), 38, 10, 0, 7); g.fill(); }
    }
  } else if (gs === 'play' && settings.mode === 'serve') {
    g.fillStyle = '#9fb0cc'; g.fillText('SERVİS ANTRENMANI', 310, 40);
    g.fillStyle = '#fff'; g.font = '800 120px system-ui,sans-serif'; g.fillText(String(practice.serveScore), 310, 160);
    g.font = '600 30px system-ui,sans-serif'; g.fillStyle = '#ffd28a';
    g.fillText(practice.serveCount + ' servis · en iyi ' + best.serve, 310, 285);
  } else if (gs === 'play' && settings.mode === 'drill') {
    g.fillStyle = '#9fb0cc'; g.fillText('TOP MAKİNESİ', 310, 40);
    g.fillStyle = '#fff'; g.font = '800 120px system-ui,sans-serif'; g.fillText(String(practice.streak), 310, 160);
    g.font = '600 30px system-ui,sans-serif'; g.fillStyle = '#ffd28a';
    g.fillText('üst üste dönüş · en iyi ' + best.drill, 310, 285);
  } else {
    g.fillStyle = '#ffffff'; g.font = '800 64px system-ui,sans-serif'; g.fillText('SPİN', 310, 140);
    g.fillStyle = '#ff6a3d'; g.fillText('SALONU', 310, 210);
  }
  board.t.needsUpdate = true;
}

// mesaj bandı (rakibin arkasında, göz hizasının üstünde)
const banner = makePanel(1.9, 0.48, 1140, 288);
banner.mesh.position.set(0, 2.45, -3.2); scene.add(banner.mesh);
let bannerUntil = 0;
function showBanner(title, sub = '', dur = 2.4) {
  const g = banner.g, W = 1140, H = 288;
  g.clearRect(0, 0, W, H);
  if (title) {
    g.fillStyle = 'rgba(9,14,26,0.78)'; rr(g, 6, 6, W - 12, H - 12, 34); g.fill();
    g.strokeStyle = 'rgba(255,106,61,0.9)'; g.lineWidth = 4; g.stroke();
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#fff'; g.font = '800 92px system-ui,sans-serif'; g.fillText(title, W / 2, sub ? 112 : 144);
    if (sub) { g.fillStyle = '#b9c7e0'; g.font = '600 48px system-ui,sans-serif'; g.fillText(sub, W / 2, 210); }
  }
  banner.t.needsUpdate = true;
  banner.mesh.visible = !!title;
  bannerUntil = dur ? performance.now() + dur * 1000 : 0;
  const hud = $('hud');
  if (title && !xrMode) { hud.textContent = title + (sub ? ' · ' + sub : ''); }
}

// vuruş istatistiği (masanın yanında küçük tabela)
const statP = makePanel(0.5, 0.16, 500, 160);
statP.mesh.position.set(-1.15, 1.25, 0.6); statP.mesh.rotation.y = 0.55; scene.add(statP.mesh);
function drawStat() {
  const g = statP.g; g.clearRect(0, 0, 500, 160);
  if (!lastShot) { statP.t.needsUpdate = true; statP.mesh.visible = false; return; }
  statP.mesh.visible = gs === 'play';
  g.fillStyle = 'rgba(9,14,26,0.75)'; rr(g, 4, 4, 492, 152, 22); g.fill();
  g.textAlign = 'left'; g.textBaseline = 'middle';
  g.fillStyle = '#9fb0cc'; g.font = '600 26px system-ui,sans-serif'; g.fillText('SON VURUŞUN', 24, 34);
  g.fillStyle = '#fff'; g.font = '800 48px system-ui,sans-serif';
  g.fillText(Math.round(lastShot.speed) + ' km/s', 24, 96);
  g.fillStyle = '#ffd28a'; g.font = '700 34px system-ui,sans-serif';
  g.fillText(Math.round(lastShot.spin) + ' dev/sn ' + lastShot.type, 250, 96);
  statP.t.needsUpdate = true;
}
function recordShot() {
  const sp = Math.hypot(ball.v[0], ball.v[1], ball.v[2]) * 3.6;
  const rps = Math.hypot(ball.w[0], ball.w[1], ball.w[2]) / (2 * Math.PI);
  // fals türü: dönme ekseni ile (yukarı x yön) karşılaştır
  const dir = new V3(ball.v[0], 0, ball.v[2]).normalize();
  const top = new V3(0, 1, 0).cross(dir);
  const w = new V3(...ball.w);
  const ts = w.dot(top), ss = w.y;
  let type = 'düz';
  if (rps > 4) type = Math.abs(ss) > Math.abs(ts) ? 'yan fals' : ts > 0 ? 'üst fals' : 'kesme';
  lastShot = { speed: sp, spin: rps, type };
  drawStat();
}

// ================= Rakip yapay zekâ (TOPAÇ) ve test botu =================
class Agent {
  constructor(side, paddle) {
    this.side = side; this.zs = side === 0 ? 1 : -1; this.paddle = paddle;
    this.pos = new V3(0, TOP + 0.25, this.zs * 1.75); this.vel = new V3();
    this.plan = null; this.react = 0; this.swing = 0; this.serveAt = 0; this.servePlan = null;
    this.face = new Q();
  }
  get L() { return LEVELS[this.side === 1 ? settings.lvl : 2]; }
  reset() { this.plan = null; this.react = 0; this.servePlan = null; }
  wantsBall() {
    return ball.live && ball.held === 'none' && pt.lastHit !== this.side && pt.lastHit !== -1 && this.zs * ball.v[2] > 0 && pt.phase !== 'over';
  }
  think(dt) {
    if (this.wantsBall()) {
      if (!this.plan) { this.react += dt; if (this.react >= this.L.react) this.makePlan(); }
    } else if (!this.servePlan) { this.plan = null; this.react = 0; }
  }
  makePlan() {
    const pred = P.predict(ball, 2.4, 1 / 240, 1);
    let ib = -1;
    for (let i = 0; i < pred.length; i++) if (pred[i].ev === 'table') {
      if (this.zs * pred[i].p[2] > 0) { ib = i; break; }
      else if (pt.phase === 'rally' || pt.srvOwn) break; // rakip kendi yarısına düşürdü: oynama
    }
    if (ib < 0) { this.plan = { t: simT + 9, none: true }; return; }
    let bestJ = -1, bs = 1e9;
    for (let j = ib + 1; j < pred.length; j++) {
      const q = pred[j];
      if (q.ev === 'table' || q.ev === 'floor') break;
      const h = q.p[1] - TOP, d = this.zs * q.p[2];
      if (h < 0.05 || Math.abs(q.p[0]) > 1.35 || q.t < 0.1) continue;
      const s = Math.abs(d - 1.55) * 1.0 + Math.abs(h - 0.24) * 1.6 + (d < 0.9 ? 1 : 0);
      if (s < bs) { bs = s; bestJ = j; }
    }
    if (bestJ < 0) { this.plan = { t: simT + 9, none: true }; return; }
    const q = pred[bestJ];
    this.plan = { t: simT + q.t, p: new V3(q.p[0], q.p[1], q.p[2]), v: new V3(q.v[0], q.v[1], q.v[2]) };
  }
  // hedef: rakip yarısı
  shotFrom(p, incoming) {
    const L = this.L, zs = this.zs;
    const aim = L.aim;
    let tx = (Math.random() * 2 - 1) * 0.62 * aim + (Math.random() * 2 - 1) * 0.12;
    let tz = -zs * rand(L.depth[0], L.depth[1]);
    tx += (Math.random() + Math.random() - 1) * L.err; tz += (Math.random() + Math.random() - 1) * L.err;
    let speed = L.speed * rand(0.85, 1.1);
    const h = p[1] - TOP;
    let kind = 'top';
    if (h < 0.1 || Math.random() < 0.12) kind = 'push';
    let spinMag = L.spin * rand(0.7, 1.1);
    if (kind === 'push') { speed *= 0.62; spinMag *= 0.6; }
    let netMargin = 0.05;
    // baskı: hızlı ve falsolu gelen top hata ihtimalini artırır
    const inSp = Math.hypot(ball.v[0], ball.v[1], ball.v[2]), inRps = Math.hypot(ball.w[0], ball.w[1], ball.w[2]) / 6.283;
    const pMiss = L.miss + 0.3 * Math.max(0, inSp - L.speed * 0.85) / 10 + 0.12 * Math.min(1.5, inRps / 60) * (1 - L.aim * 0.6);
    if (Math.random() < pMiss) { if (Math.random() < 0.5) tz = -zs * 1.6; else netMargin = -0.12; }
    const dir = new V3(tx - p[0], 0, tz - p[2]).normalize();
    const ax = new V3(0, 1, 0).cross(dir).multiplyScalar(kind === 'push' ? -spinMag : spinMag);
    ax.y += (Math.random() * 2 - 1) * spinMag * 0.25;
    const w = [ax.x, ax.y, ax.z];
    const s = P.planShot(p, [clamp(tx, -0.95, 0.95), TOP + P.R, tz], w, speed, netMargin);
    return { v: s.v, w };
  }
  tryHit() {
    const pl = this.plan; this.plan = null;
    const bp = new V3(...ball.p);
    if (bp.distanceTo(this.pos) > 0.16 || this.zs * ball.v[2] <= 0) return false;
    const s = this.shotFrom(ball.p);
    ball.v[0] = s.v[0]; ball.v[1] = s.v[1]; ball.v[2] = s.v[2];
    ball.w[0] = s.w[0]; ball.w[1] = s.w[1]; ball.w[2] = s.w[2]; ball.nc = 0;
    this.swing = 1;
    onHit(this.side, Math.hypot(...s.v));
    return true;
  }
  // servis planı: önce kendi yarısına, sonra rakibe
  planServe(px) {
    const zs = this.zs, L = this.L;
    const p = [px === undefined ? rand(-0.35, 0.35) : px, TOP + 0.2, zs * 1.5];
    let pick = null;
    for (let k = 0; k < 60; k++) {
      const b1 = [rand(-0.45, 0.45), TOP + P.R, zs * rand(0.88, 1.2)];
      const r = Math.random();
      const dir = new V3(b1[0] - p[0], 0, b1[2] - p[2]).normalize();
      const topAx = new V3(0, 1, 0).cross(dir);
      const mag = L.spin * rand(0.4, 1.0) + 15;
      let w;
      if (r < 0.4) w = topAx.multiplyScalar(-mag);           // kesme servis
      else if (r < 0.7) w = topAx.multiplyScalar(mag * 0.8);  // üst falso
      else w = new V3(0, (Math.random() < 0.5 ? -1 : 1) * mag, 0).addScaledVector(topAx, -mag * 0.3); // yan falso
      const wa = [w.x, w.y, w.z];
      const sp = rand(6, 8.5) + (this.side === 1 ? settings.lvl * 0.3 : 0);
      const s = P.planShot(p, b1, wa, sp, 0);
      const pred = P.predict({ p: p.slice(), v: s.v, w: wa.slice() }, 1.8, 1 / 240, 1);
      const evs = pred.filter(q => q.ev);
      if (evs.length >= 2 && evs[0].ev === 'table' && zs * evs[0].p[2] > 0 && evs[1].ev === 'table' && zs * evs[1].p[2] < -0.15 && Math.abs(evs[1].p[0]) < P.T.halfW - 0.05) {
        pick = { p, v: s.v, w: wa }; break;
      }
      pick = pick || { p, v: s.v, w: wa };
    }
    return pick;
  }
  // top makinesi besleme: doğrudan rakip yarısına
  planFeed() {
    const zs = this.zs, L = this.L;
    const p = [rand(-0.3, 0.3), TOP + 0.28, zs * 1.55];
    const tgt = [rand(-0.55, 0.55) * (0.5 + L.aim * 0.5), TOP + P.R, -zs * rand(0.4, 1.0)];
    const dir = new V3(tgt[0] - p[0], 0, tgt[2] - p[2]).normalize();
    const kind = Math.random();
    const mag = L.spin * rand(0.5, 1.0);
    const w = new V3(0, 1, 0).cross(dir).multiplyScalar(kind < 0.6 ? mag : -mag * 0.8);
    const wa = [w.x, w.y, w.z];
    const s = P.planShot(p, tgt, wa, L.speed * rand(0.7, 0.95), 0.08);
    return { p, v: s.v, w: wa };
  }
  // raketi hedefe taşı (sınırlı hız)
  move(dt) {
    const zs = this.zs, L = this.L;
    let tgt;
    if (this.servePlan && ball.held === 'none' && pt.phase === 'toss') {
      tgt = new V3(this.servePlan.p[0] + 0.12, this.servePlan.p[1] + 0.02, this.servePlan.p[2] + zs * 0.1);
    } else if (this.plan && !this.plan.none) {
      const left = this.plan.t - simT;
      const back = clamp(left * 0.5, 0, 0.18);
      tgt = this.plan.p.clone().add(new V3(0, -back * 0.5, zs * back));
    } else {
      tgt = new V3(clamp(ball.p[0] * 0.35, -0.4, 0.4), TOP + 0.26, zs * 1.8);
    }
    const d = tgt.clone().sub(this.pos);
    const dist = d.length();
    const vmax = this.plan ? L.vmax : 1.6;
    const want = d.multiplyScalar(Math.min(1, 12 * dt));
    if (want.length() > vmax * dt) want.setLength(vmax * dt);
    this.vel.copy(want).divideScalar(Math.max(1e-4, dt));
    this.pos.add(want);
    this.swing = Math.max(0, this.swing - dt * 4);
    // raket yönü: yüzü file tarafına, sapı aşağı-yana
    const fore = this.pos.x * zs < 0.05 ? 1 : -1;
    const e = new THREE.Euler(-0.15 * zs - this.swing * 0.6 * zs, this.side === 1 ? 0 : Math.PI, fore * 0.9 * zs, 'YXZ');
    this.face.setFromEuler(e);
    if (this.paddle) {
      this.paddle.position.copy(this.pos);
      this.paddle.quaternion.copy(this.face);
    }
    return dist;
  }
}
const topac = new Agent(1, aiPaddle);
let bot = null; // gösteri ve test için oyuncu tarafı botu

// ================= Kurallar =================
function sideOf(z) { return z > 0 ? 0 : 1; }
function resetRallyFlags() { pt.b[0] = pt.b[1] = 0; pt.srvOwn = false; pt.net = false; }

function onHit(who, speed) {
  if (pt.phase === 'over' || pt.phase === 'idle') return;
  SND.play(speed > 9 ? 'paddle' : 'paddleSoft', new V3(...ball.p), 0.5 + Math.min(0.8, speed / 14));
  if (pt.phase === 'toss') {
    if (who !== pt.server) return;
    pt.phase = 'serve'; pt.lastHit = who; resetRallyFlags(); pt.hits = 1;
    if (who === 0) recordShot();
    return;
  }
  if (who === pt.lastHit) return; // aynı oyuncunun ard arda teması: yok say
  const other = 1 - who;
  if (pt.b[who] === 0) {
    // vole: top kendi yarısına sekmeden vuruldu
    if (P.onTable(ball.p[0], ball.p[2], 0.02)) return endPoint(other, 'Topa masada sekmeden vuruldu');
    return endPoint(who, who === 0 ? 'Top dışarı gidiyordu' : 'Top dışarı gidiyordu');
  }
  pt.phase = 'rally'; pt.lastHit = who; pt.hits++; resetRallyFlags();
  if (who === 0) recordShot();
}

function onTableBounce(speed) {
  const side = sideOf(ball.p[2]);
  SND.play('table', new V3(...ball.p), 0.25 + Math.min(1, speed / 6));
  if (pt.phase === 'toss') {
    if (pt.server === 0 && ball.held === 'none') { tossFailed(); }
    return;
  }
  if (pt.phase === 'over' || pt.phase === 'idle') return;
  const A = pt.lastHit, B = 1 - A;
  if (pt.phase === 'serve') {
    if (!pt.srvOwn) {
      if (side === A) { pt.srvOwn = true; return; }
      return endPoint(B, 'Servis önce kendi yarına sekmeli');
    }
    if (side === A) return endPoint(B, 'Servis iki kez kendi yarına düştü');
    // karşı yarıya düştü
    if (pt.net) return endPoint(-1, 'File! Servis tekrar');
    pt.phase = 'rally'; pt.b[B] = 1;
    if (curMode() === 'serve') serveLanded();
    return;
  }
  // ralli
  if (side === A) return endPoint(B, A === 0 ? 'Top kendi yarına düştü' : 'TOPAÇ kendi yarısına düşürdü');
  pt.b[B]++;
  if (pt.b[B] === 1 && curMode() === 'drill' && A === 0) return drillReturned();
  if (pt.b[B] >= 2) return endPoint(A, B === 0 ? 'Top iki kez sekti' : 'TOPAÇ yetişemedi');
}

function onNet(kind) {
  SND.play('net', new V3(...ball.p), 0.7);
  if (pt.phase === 'serve') pt.net = true;
}

function onOut() {
  if (pt.phase === 'toss') { if (pt.server === 0) tossFailed(); return; }
  if (pt.phase !== 'serve' && pt.phase !== 'rally') return;
  const A = pt.lastHit, B = 1 - A;
  if (pt.phase === 'serve') {
    if (pt.net && pt.srvOwn) return endPoint(B, 'Servis fileye takıldı');
    return endPoint(B, A === 0 ? 'Servis dışarıda' : 'TOPAÇ\'ın servisi dışarıda');
  }
  if (pt.b[B] >= 1) return endPoint(A, B === 0 ? 'Topu karşılayamadın' : 'TOPAÇ karşılayamadı');
  return endPoint(B, A === 0 ? 'Top dışarıda' : 'TOPAÇ\'ın vuruşu dışarıda');
}

function tossFailed() {
  // atış yere/masaya düştü: ceza yok, top ele döner
  showBanner('Topu tekrar at', 'Atıp düşerken vur', 1.6);
  givePlayerBall();
}

function endPoint(winner, why) {
  if (pt.phase === 'over') return;
  pt.phase = 'over'; pt.overAt = simT; pt.winner = winner; pt.why = why;
  const mode = curMode();
  if (mode === 'match') {
    if (winner === -1) { showBanner('File', 'Servis tekrarlanıyor', 1.6); return; }
    showBanner(winner === 0 ? 'Sayı senin' : 'Sayı TOPAÇ\'ın', why, 1.8);
    SND.chime(winner === 0);
    if (winner === 0) haptic(offHand(), 0.4, 60);
  } else if (mode === 'serve') {
    practice.serveCount++;
    if (winner === 0) { /* serveLanded skoru verdi */ }
    else if (winner === -1) { practice.serveCount--; showBanner('File', 'Servis tekrar', 1.4); }
    else showBanner('Hatalı servis', why, 1.6);
    drawBoard();
  } else if (mode === 'drill') {
    if (winner !== 0) {
      if (practice.streak > 0) showBanner('Seri bitti: ' + practice.streak, why, 1.6); else showBanner('Kaçtı', why, 1.4);
      practice.streak = 0; drawBoard();
    }
  }
}

function serveLanded() {
  const tx = practice.target[0], tz = practice.target[1];
  const d = Math.hypot(ball.p[0] - tx, ball.p[2] - tz);
  let pts = 1, msg = 'Geçerli servis';
  if (d < 0.2) { pts = 3; msg = 'Hedefe tam isabet!'; SND.cheer(0.5); }
  else if (d < 0.35) { pts = 2; msg = 'Hedefe yakın'; }
  practice.serveScore += pts;
  if (practice.serveScore > best.serve) { best.serve = practice.serveScore; store.set('spin.best', best); }
  showBanner(msg + ' (+' + pts + ')', lastShot ? Math.round(lastShot.speed) + ' km/s · ' + Math.round(lastShot.spin) + ' dev/sn ' + lastShot.type : '', 1.6);
  SND.chime(true);
  pt.phase = 'over'; pt.overAt = simT; pt.winner = 0; pt.why = msg;
  practice.serveCount++;
  newTarget();
  drawBoard();
}
function drillReturned() {
  practice.streak++;
  if (practice.streak > best.drill) { best.drill = practice.streak; store.set('spin.best', best); }
  showBanner(practice.streak + ' üst üste', lastShot ? Math.round(lastShot.speed) + ' km/s · ' + lastShot.type : '', 1.1);
  pt.phase = 'over'; pt.overAt = simT; pt.winner = 0; pt.why = 'Geri döndü';
  drawBoard();
}

function serverFor() {
  const tot = score.p[0] + score.p[1];
  const k = tot < 20 ? Math.floor(tot / 2) : 10 + (tot - 20);
  return (score.first + k) % 2;
}

function applyPoint() {
  const w = pt.winner;
  if (curMode() !== 'match' || w < 0) return false;
  score.p[w]++;
  const a = score.p[0], b = score.p[1];
  if ((a >= 11 || b >= 11) && Math.abs(a - b) >= 2) {
    const gw = a > b ? 0 : 1;
    score.g[gw]++;
    const need = Math.floor(settings.len / 2) + 1;
    if (score.g[gw] >= need) {
      score.done = true;
      if (gw === 0) { best.wins[settings.lvl]++; store.set('spin.best', best); }
      showBanner(gw === 0 ? 'Maçı kazandın!' : 'Maçı TOPAÇ aldı', 'Oyunlar ' + score.g[0] + '-' + score.g[1] + ' · menü için B/Y', 0);
      SND.cheer(gw === 0 ? 1.2 : 0.4);
      drawBoard();
      return true;
    }
    showBanner(gw === 0 ? 'Oyun senin' : 'Oyun TOPAÇ\'ın', a + '-' + b + ' · oyunlar ' + score.g[0] + '-' + score.g[1], 2.6);
    SND.cheer(0.6);
    score.p[0] = score.p[1] = 0;
    score.first = 1 - score.first;
  }
  return false;
}

function newPoint() {
  resetRallyFlags(); pt.lastHit = -1; pt.hits = 0;
  topac.reset(); if (bot) bot.reset();
  const mode = curMode();
  pt.server = mode === 'match' ? serverFor() : mode === 'serve' ? 0 : 1;
  pt.phase = 'toss';
  if (pt.server === 0 && !bot) givePlayerBall();
  else {
    const ag = pt.server === 0 ? bot : topac;
    ag.servePlan = mode === 'drill' ? ag.planFeed() : ag.planServe();
    ag.serveAt = simT + (mode === 'drill' ? 0.9 : rand(1.0, 1.6));
    ball.held = pt.server === 0 ? 'bot' : 'ai'; ball.live = false;
    const sp = ag.servePlan.p;
    setBall([sp[0] - ag.zs * 0.0 + 0.0, sp[1] - 0.14, sp[2]]);
  }
  if (mode === 'match' && pt.server === 0 && !bot) showBanner(score.p[0] + score.p[1] === 0 && score.g[0] + score.g[1] === 0 ? 'Servis sende' : score.p[0] + ' - ' + score.p[1], xrMode ? 'Boştaki elinin tetiği: topu at' : 'Tıkla ya da Boşluk: servis', 1.8);
  else if (mode === 'match') showBanner(score.p[0] + ' - ' + score.p[1], 'Servis TOPAÇ\'ta', 1.4);
  drawBoard();
}

function givePlayerBall() {
  ball.held = xrMode ? 'hand' : 'desk'; ball.live = false; pt.phase = 'toss';
  resetRallyFlags(); pt.lastHit = -1;
}

function newTarget() {
  const xs = [-0.5, 0, 0.5], zs = [-0.45, -0.85, -1.15];
  practice.target = [xs[Math.floor(Math.random() * 3)], zs[Math.floor(Math.random() * 3)]];
  targetRing.position.set(practice.target[0], TOP + 0.002, practice.target[1]);
}
const targetRing = new THREE.Mesh(new THREE.RingGeometry(0.15, 0.2, 40), new THREE.MeshBasicMaterial({ color: 0xffb03a, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false }));
targetRing.rotation.x = -Math.PI / 2; targetRing.visible = false; scene.add(targetRing);

function startGame() {
  SND.initAudio();
  gs = 'play'; paused = false; score.p = [0, 0]; score.g = [0, 0]; score.done = false; score.first = 0;
  practice.serveScore = 0; practice.serveCount = 0; practice.streak = 0; lastShot = null; drawStat();
  bot = window.__botPlayer ? new Agent(0, myPaddle) : null;
  targetRing.visible = settings.mode === 'serve'; if (settings.mode === 'serve') newTarget();
  menuPanel.mesh.visible = false;
  newPoint();
  showBanner(MODES[settings.mode], settings.mode === 'serve' ? 'Turuncu halkayı hedefle' : 'TOPAÇ · ' + LEVELS[settings.lvl].name, 2.2);
}

// ================= Giriş: VR kumandaları =================
const grips = [0, 1].map(i => renderer.xr.getControllerGrip(i));
const rays = [0, 1].map(i => renderer.xr.getController(i));
const srcs = [null, null];
const handVis = [];
for (let i = 0; i < 2; i++) {
  rig.add(grips[i]); rig.add(rays[i]);
  grips[i].addEventListener('connected', e => { srcs[i] = e.data; layoutHands(); });
  grips[i].addEventListener('disconnected', () => { srcs[i] = null; layoutHands(); });
  rays[i].addEventListener('connected', e => { srcs[i] = srcs[i] || e.data; layoutHands(); });
  rays[i].addEventListener('selectstart', () => onSelect(i, true));
  rays[i].addEventListener('selectend', () => onSelect(i, false));
  // boştaki el için basit eldiven/kumanda görünümü
  const hv = new THREE.Group();
  const palm = new THREE.Mesh(new THREE.CapsuleGeometry(0.028, 0.06, 4, 10), new THREE.MeshStandardMaterial({ color: 0x2b313d, roughness: 0.5, metalness: 0.3 }));
  palm.rotation.x = Math.PI / 2; hv.add(palm);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.006, 8, 24), new THREE.MeshStandardMaterial({ color: 0xdde3ee, roughness: 0.4 }));
  ring.position.set(0, 0.03, -0.05); ring.rotation.x = 0.6; hv.add(ring);
  grips[i].add(hv); handVis.push(hv);
}
// lazer işaretçi (menü için)
const lasers = rays.map(r => {
  const g = new THREE.BufferGeometry().setFromPoints([new V3(0, 0, 0), new V3(0, 0, -1)]);
  const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0x8fd0ff, transparent: true, opacity: 0.8 }));
  l.visible = false; r.add(l); return l;
});
const paddleHolder = new THREE.Group();
function paddleHandIndex() {
  const want = settings.lefty ? 'left' : 'right';
  for (let i = 0; i < 2; i++) if (srcs[i] && srcs[i].handedness === want) return i;
  return settings.lefty ? 0 : 1;
}
function offHand() { return 1 - paddleHandIndex(); }
function layoutHands() {
  const pi = paddleHandIndex();
  if (xrMode) {
    grips[pi].add(paddleHolder);
    if (myPaddle.parent !== paddleHolder) paddleHolder.add(myPaddle);
    myPaddle.position.set(0, 0, 0); myPaddle.quaternion.identity();
  }
  handVis.forEach((h, i) => { h.visible = xrMode && i !== pi; });
  applyGripAngle();
}
// tutuş: raket sapı yumruk doğrultusunda (-Z), yüz avuç doğrultusunda
function applyGripAngle() {
  const m = new THREE.Matrix4().makeBasis(new V3(0, 1, 0), new V3(0, 0, -1), new V3(-1, 0, 0));
  const q = new Q().setFromRotationMatrix(m);
  q.multiply(new Q().setFromAxisAngle(new V3(1, 0, 0), THREE.MathUtils.degToRad(settings.angle)));
  paddleHolder.quaternion.copy(q);
  // bıçak merkezi yumruktan ~10 cm ileride
  paddleHolder.position.set(0, 0, 0);
  myPaddle.position.set(0, 0.1, 0);
}

function gp(i) { return srcs[i] && srcs[i].gamepad; }
function haptic(i, v, ms) {
  try {
    const g = gp(i), h = g && g.hapticActuators && g.hapticActuators[0];
    if (h && h.pulse) h.pulse(v, ms);
    else if (g && g.vibrationActuator && g.vibrationActuator.playEffect) g.vibrationActuator.playEffect('dual-rumble', { duration: ms, strongMagnitude: v, weakMagnitude: v });
  } catch (e) {}
}
const prevBtn = [[], []];
function pressed(i, b) {
  const g = gp(i); if (!g || !g.buttons[b]) return false;
  const now = g.buttons[b].pressed, was = prevBtn[i][b];
  prevBtn[i][b] = now;
  return now && !was;
}

// boştaki el: servis için top
const handPos = [new V3(), new V3()], handHist = [[], []];
function onSelect(i, down) {
  if (menuPanel.mesh.visible) { if (down) clickMenu(i); return; }
  if (gs !== 'play' || paused) return;
  if (i === offHand() && ball.held === 'hand' && !down) releaseToss(i, false);
}
function handVel(i) {
  const h = handHist[i]; if (h.length < 3) return new V3();
  const a = h[0], b = h[h.length - 1], dt = (b.t - a.t) / 1000;
  return dt > 0 ? b.p.clone().sub(a.p).divideScalar(dt) : new V3();
}
function releaseToss(i, auto) {
  const v = auto ? new V3(0, 2.3, 0) : handVel(i);
  if (v.y < 0.9) { v.y = 2.2; v.x *= 0.3; v.z *= 0.3; }
  v.clampLength(0, 4);
  ball.held = 'none'; ball.live = true;
  ball.v[0] = v.x; ball.v[1] = v.y; ball.v[2] = v.z; ball.w[0] = ball.w[1] = ball.w[2] = 0;
  pt.phase = 'toss';
}

// ================= Giriş: masaüstü =================
const mouse = { x: 0, y: 0, vx: 0, vy: 0, lastT: 0, has: false };
const keys = {};
window.addEventListener('pointermove', e => {
  const nx = e.clientX / window.innerWidth * 2 - 1, ny = -(e.clientY / window.innerHeight * 2 - 1);
  const t = performance.now(), dt = Math.max(8, t - mouse.lastT) / 1000;
  mouse.vx = mouse.vx * 0.5 + (nx - mouse.x) / dt * 0.5; mouse.vy = mouse.vy * 0.5 + (ny - mouse.y) / dt * 0.5;
  mouse.x = nx; mouse.y = ny; mouse.lastT = t; mouse.has = true;
});
renderer.domElement.addEventListener('pointerdown', () => { if (!xrMode && gs === 'play' && !paused) deskServe(); });
window.addEventListener('keydown', e => {
  keys[e.code] = true;
  if (e.code === 'Space' && !xrMode && gs === 'play' && !paused) { deskServe(); e.preventDefault(); }
  if (e.code === 'Escape' && !xrMode && gs === 'play') openFlatMenu();
});
window.addEventListener('keyup', e => { keys[e.code] = false; });
let deskToss = null;
function deskServe() {
  if (ball.held !== 'desk' || pt.phase !== 'toss') return;
  SND.initAudio();
  const ag = new Agent(0, null);
  deskToss = { plan: ag.planServe(clamp(myPaddle.position.x + 0.1, -0.6, 0.6)) };
  ball.held = 'none'; ball.live = true;
  setBall([deskToss.plan.p[0], deskToss.plan.p[1] - 0.14, deskToss.plan.p[2]], [0, 2.4, 0]);
}
// masaüstü vuruş yardımı: fareyle nişan, fare hızıyla fals
function deskHit() {
  const s = mouseSpeedFactor();
  let tx = clamp(-myPaddle.position.x * 0.5 + mouse.vx * 0.35 + rand(-0.08, 0.08), -0.62, 0.62);
  // sert vuruş daha riskli: hız arttıkça isabet düşer
  const e = 0.03 + 0.13 * s * s;
  let tz = -clamp(0.75 + mouse.vy * 0.06, 0.45, 1.15) + rand(-e, e) * 1.6;
  tx += rand(-e, e);
  const spin = clamp(mouse.vy * 30, -110, 140);
  const dir = new V3(tx - ball.p[0], 0, tz - ball.p[2]).normalize();
  const w = new V3(0, 1, 0).cross(dir).multiplyScalar(spin);
  w.y += clamp(-mouse.vx * 12, -40, 40);
  const wa = [w.x, w.y, w.z];
  const shot = P.planShot(ball.p, [tx, TOP + P.R, tz], wa, 6.5 + s * 7, 0.05);
  ball.v[0] = shot.v[0]; ball.v[1] = shot.v[1]; ball.v[2] = shot.v[2];
  ball.w[0] = wa[0]; ball.w[1] = wa[1]; ball.w[2] = wa[2]; ball.nc = 0;
  onHit(0, Math.hypot(...shot.v));
}
function mouseSpeedFactor() { return clamp(Math.hypot(mouse.vx, mouse.vy) / 4, 0, 1); }

// ================= Raket fiziği (VR, gerçek çarpışma) =================
const padPrev = { p: new V3(), q: new Q(), ok: false }, padCur = { p: new V3(), q: new Q(), ok: false };
const padVel = new V3(), padAng = new V3();
let padCool = 0;
const _ip = new V3(), _iq = new Q(), _inv = new THREE.Matrix4(), _loc = new V3(), _n = new V3(), _sv = new V3(), _r = new V3();
let prevLocalZ = null;
function capturePaddle(dt) {
  myPaddle.updateWorldMatrix(true, false);
  padPrev.p.copy(padCur.p); padPrev.q.copy(padCur.q); padPrev.ok = padCur.ok;
  myPaddle.matrixWorld.decompose(padCur.p, padCur.q, _r);
  padCur.ok = true;
  if (padPrev.ok && dt > 0) {
    padVel.copy(padCur.p).sub(padPrev.p).divideScalar(dt);
    const dq = padCur.q.clone().multiply(padPrev.q.clone().invert());
    if (dq.w < 0) { dq.x = -dq.x; dq.y = -dq.y; dq.z = -dq.z; dq.w = -dq.w; }
    const ang = 2 * Math.acos(clamp(dq.w, -1, 1)), s = Math.sqrt(Math.max(0, 1 - dq.w * dq.w));
    if (s > 1e-5) padAng.set(dq.x / s, dq.y / s, dq.z / s).multiplyScalar(ang / dt); else padAng.set(0, 0, 0);
  } else { padVel.set(0, 0, 0); padAng.set(0, 0, 0); }
}
function paddleCollide(alpha) {
  if (!padPrev.ok || padCool > 0 || ball.held !== 'none') { prevLocalZ = null; return; }
  _ip.lerpVectors(padPrev.p, padCur.p, alpha);
  _iq.slerpQuaternions(padPrev.q, padCur.q, alpha);
  _inv.compose(_ip, _iq, new V3(1, 1, 1)).invert();
  _loc.set(ball.p[0], ball.p[1], ball.p[2]).applyMatrix4(_inv);
  const u = myPaddle.userData, half = u.half;
  const inEll = (_loc.x / (u.ax + P.R * 0.5)) ** 2 + (_loc.y / (u.ay + P.R * 0.5)) ** 2 <= 1;
  const z = _loc.z;
  let hit = false, sgn = Math.sign(z) || 1;
  if (inEll && Math.abs(z) < P.R + half) hit = true;
  else if (inEll && prevLocalZ !== null && Math.sign(prevLocalZ) !== Math.sign(z) && Math.abs(prevLocalZ) < 0.25) { hit = true; sgn = Math.sign(prevLocalZ) || 1; }
  prevLocalZ = inEll || Math.abs(z) < 0.3 ? z : null;
  if (!hit) return;
  _n.set(0, 0, sgn).applyQuaternion(_iq);
  // temas noktasındaki raket yüzeyi hızı
  const cp = new V3(_loc.x, _loc.y, 0).applyQuaternion(_iq);
  _sv.copy(padVel).add(padAng.clone().cross(cp));
  const s = P.impact(ball, [_n.x, _n.y, _n.z], [_sv.x, _sv.y, _sv.z], P.RUBBER);
  if (s <= 0) return;
  // topu yüzeyin dışına it
  const out = cp.add(_ip).addScaledVector(_n, P.R + half + 0.001);
  ball.p[0] = out.x; ball.p[1] = out.y; ball.p[2] = out.z; ball.nc = 0;
  padCool = 0.09; prevLocalZ = null;
  haptic(paddleHandIndex(), clamp(0.25 + s / 10, 0.25, 1), 18 + Math.min(40, s * 4));
  assistShot();
  if (pt.phase === 'toss' && ball.held === 'none') ball.live = true;
  onHit(0, Math.hypot(...ball.v));
}

// Hafif vuruş yardımı (Çaylak/Kulüp): file veya az farkla taşan topu yumuşakça masaya yönlendirir
const ASSIST = [0.22, 0.12, 0.05, 0];
function assistShot() {
  const k = ASSIST[settings.lvl] || 0;
  if (!k || curMode() === 'serve' || pt.phase === 'toss' || ball.v[2] > -1) return;
  const lands = (v) => {
    const pr = P.predict({ p: ball.p.slice(), v, w: ball.w.slice() }, 1.6, 1 / 240, 1);
    for (const q of pr) if (q.ev) return q.ev === 'table' && q.p[2] < -0.05 && Math.abs(q.p[0]) < P.T.halfW;
    return false;
  };
  if (lands(ball.v.slice())) return;
  let bestV = null, bestC = 1e9;
  for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) {
    const sc = 1 + a * k / 3, dvy = b * k * 2.5 / 3;
    const v = [ball.v[0] * sc, ball.v[1] + dvy, ball.v[2] * sc];
    const c = Math.abs(a) + Math.abs(b);
    if (c < bestC && lands(v)) { bestC = c; bestV = v; }
  }
  if (bestV) { ball.v[0] = bestV[0]; ball.v[1] = bestV[1]; ball.v[2] = bestV[2]; }
}

// ================= Menü (VR içi panel) =================
const menuPanel = makePanel(1.2, 0.8, 1200, 800);
menuPanel.mesh.position.set(0, 1.35, 0.9); scene.add(menuPanel.mesh); menuPanel.mesh.visible = false;
let menuRects = [], menuHover = null;
function drawMenu() {
  const g = menuPanel.g, W = 1200, H = 800;
  g.clearRect(0, 0, W, H);
  g.fillStyle = 'rgba(10,16,30,0.92)'; rr(g, 4, 4, W - 8, H - 8, 40); g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.15)'; g.lineWidth = 3; g.stroke();
  g.textBaseline = 'middle'; g.textAlign = 'left';
  g.fillStyle = '#fff'; g.font = '800 64px system-ui,sans-serif'; g.fillText('Spin', 60, 80);
  g.fillStyle = '#ff6a3d'; g.fillText('Salonu', 215, 80);
  g.fillStyle = '#9fb0cc'; g.font = '500 30px system-ui,sans-serif'; g.fillText('Seçmek için kumandayla nişan al ve tetiğe bas', 60, 136);
  menuRects = [];
  const rows = [
    ['mode', 'Mod', MODES[settings.mode]],
    ['lvl', 'Zorluk', LEVELS[settings.lvl].name],
    ['len', 'Maç uzunluğu', settings.len + ' oyun'],
    ['angle', 'Raket açısı', settings.angle + '°'],
    ['lefty', 'Raket eli', settings.lefty ? 'Sol' : 'Sağ']
  ];
  rows.forEach((r, i) => {
    const y = 190 + i * 84;
    g.fillStyle = '#c9d4e8'; g.font = '600 36px system-ui,sans-serif'; g.textAlign = 'left'; g.fillText(r[1], 70, y + 34);
    const bx = 520, bw = 600;
    const hov = menuHover === r[0];
    g.fillStyle = hov ? '#2c4a80' : '#1b2740'; rr(g, bx, y, bw, 68, 16); g.fill();
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = '700 36px system-ui,sans-serif'; g.fillText(r[2], bx + bw / 2, y + 35);
    g.fillStyle = '#8fd0ff'; g.fillText('◀', bx + 40, y + 35); g.fillText('▶', bx + bw - 40, y + 35);
    menuRects.push({ id: r[0], x: bx, y, w: bw, h: 68 });
  });
  const by = 640;
  const btn = (id, label, x, w, col) => {
    const hov = menuHover === id;
    g.fillStyle = hov ? '#ffffff' : col; rr(g, x, by, w, 96, 22); g.fill();
    g.fillStyle = hov ? '#111' : '#fff'; g.textAlign = 'center'; g.font = '800 42px system-ui,sans-serif'; g.fillText(label, x + w / 2, by + 49);
    menuRects.push({ id, x, y: by, w, h: 96 });
  };
  const canResume = gs === 'play' && paused && !score.done;
  if (canResume) { btn('resume', 'Devam et', 60, 340, '#2f6fd6'); btn('start', 'Baştan başla', 420, 380, '#ff6a3d'); btn('exit', 'VR\'dan çık', 820, 320, '#3a4560'); }
  else { btn('start', 'Başla', 60, 560, '#ff6a3d'); btn('exit', 'VR\'dan çık', 660, 460, '#3a4560'); }
  menuPanel.t.needsUpdate = true;
}
function cycle(id, dir) {
  if (id === 'mode') { const k = Object.keys(MODES); settings.mode = k[(k.indexOf(settings.mode) + dir + k.length) % k.length]; }
  if (id === 'lvl') settings.lvl = (settings.lvl + dir + 4) % 4;
  if (id === 'len') { const k = [1, 3, 5]; settings.len = k[(k.indexOf(settings.len) + dir + 3) % 3]; }
  if (id === 'angle') settings.angle = clamp(settings.angle + dir * 5, -30, 30);
  if (id === 'lefty') { settings.lefty = !settings.lefty; layoutHands(); }
  if (id === 'angle') applyGripAngle();
  saveSettings(); syncFlatMenu();
}
const _rc = new THREE.Raycaster();
function menuHit(i) {
  const r = rays[i]; r.updateWorldMatrix(true, false);
  const o = new V3().setFromMatrixPosition(r.matrixWorld);
  const d = new V3(0, 0, -1).transformDirection(r.matrixWorld);
  _rc.set(o, d);
  const h = _rc.intersectObject(menuPanel.mesh, false)[0];
  if (!h) return null;
  const x = h.uv.x * 1200, y = (1 - h.uv.y) * 800;
  for (const m of menuRects) if (x >= m.x && x <= m.x + m.w && y >= m.y && y <= m.y + m.h) return { id: m.id, x, m, dist: h.distance };
  return { id: null, dist: h.distance };
}
function clickMenu(i) {
  const h = menuHit(i); if (!h || !h.id) return;
  SND.initAudio(); SND.play('ui', null, 0.6); haptic(i, 0.3, 20);
  if (h.id === 'start') { menuPanel.mesh.visible = false; startGame(); return; }
  if (h.id === 'resume') { menuPanel.mesh.visible = false; paused = false; return; }
  if (h.id === 'exit') { const s = renderer.xr.getSession(); if (s) s.end(); return; }
  const dir = h.x < h.m.x + h.m.w / 2 ? -1 : 1;
  cycle(h.id, dir); drawMenu();
}
function openVRMenu() {
  paused = gs === 'play';
  menuPanel.mesh.visible = true;
  // paneli oyuncunun önüne koy
  const hp = new V3(); camera.getWorldPosition(hp);
  const fw = new V3(0, 0, -1).applyQuaternion(camera.getWorldQuaternion(new Q())); fw.y = 0; fw.normalize();
  menuPanel.mesh.position.copy(hp).addScaledVector(fw, 0.95); menuPanel.mesh.position.y = hp.y - 0.15;
  menuPanel.mesh.lookAt(hp.x, menuPanel.mesh.position.y, hp.z);
  drawMenu();
}

// ================= Masaüstü menüsü =================
function syncFlatMenu() {
  const set = (name, val) => { const el = document.querySelector(`input[name=${name}][value="${val}"]`); if (el) el.checked = true; };
  set('mode', settings.mode); set('lvl', settings.lvl); set('len', settings.len);
  $('angle').value = settings.angle; $('angleOut').textContent = settings.angle + '°'; $('lefty').checked = settings.lefty;
  const w = best.wins.reduce((a, b) => a + b, 0);
  $('best').textContent = (w || best.drill || best.serve) ? `Rekorların: ${w} maç galibiyeti · top makinesinde ${best.drill} üst üste · servis puanı ${best.serve}` : '';
}
document.querySelectorAll('input[name=mode],input[name=lvl],input[name=len]').forEach(el => el.addEventListener('change', () => {
  const v = el.value; if (el.name === 'mode') settings.mode = v; else settings[el.name] = Number(v); saveSettings();
}));
$('angle').addEventListener('input', () => { settings.angle = Number($('angle').value); $('angleOut').textContent = settings.angle + '°'; applyGripAngle(); saveSettings(); });
$('lefty').addEventListener('change', () => { settings.lefty = $('lefty').checked; layoutHands(); saveSettings(); });
function openFlatMenu() {
  paused = true; $('menu').classList.remove('hide'); $('hud').classList.remove('show'); $('help').classList.remove('show'); $('back').classList.remove('show');
  $('flat').textContent = 'Yeniden başla';
}
$('back').addEventListener('click', openFlatMenu);
$('flat').addEventListener('click', () => {
  SND.initAudio();
  $('menu').classList.add('hide'); $('hud').classList.add('show'); $('help').classList.add('show'); $('back').classList.add('show');
  xrMode = false;
  scene.add(myPaddle);
  startGame();
});
syncFlatMenu();

// ================= VR oturumu =================
async function checkXR() {
  const info = $('xrinfo'), btn = $('vr');
  let inFrame = false;
  try { inFrame = window.self !== window.top; } catch (e) { inFrame = true; }
  const fp = document.featurePolicy || document.permissionsPolicy;
  let policyOk = true;
  try { if (fp && fp.allowsFeature) policyOk = fp.allowsFeature('xr-spatial-tracking'); } catch (e) {}
  const showNewTab = () => { const a = $('newtab'); try { a.href = window.location.href; a.hidden = false; } catch (e) {} };
  if (!window.isSecureContext) { info.textContent = 'VR için sayfa güvenli (https) bağlantıda açılmalı.'; info.className = 'bad'; return; }
  if (!navigator.xr) { info.textContent = 'Bu tarayıcıda WebXR yok. Quest 3 tarayıcısında aç ya da burada fareyle oyna.'; info.className = 'bad'; return; }
  if (!policyOk) { info.textContent = 'VR bu pencerede engelli (sayfa bir çerçevenin içinde). "Yeni sekmede aç" ile dene, olmazsa fareyle oyna.'; info.className = 'bad'; showNewTab(); return; }
  let ok = false;
  try { ok = await navigator.xr.isSessionSupported('immersive-vr'); }
  catch (e) { info.textContent = 'VR izni bu pencerede verilmedi. "Yeni sekmede aç" ile dene.'; info.className = 'bad'; showNewTab(); return; }
  if (ok) { btn.disabled = false; info.textContent = 'VR hazır. Gözlüğü tak ve "VR\'a Gir"e bas.'; info.className = ''; }
  else { info.textContent = 'Bu cihazda VR gözlük bulunamadı. Quest 3 tarayıcısında aç ya da burada fareyle oyna.'; info.className = 'bad'; if (inFrame) showNewTab(); }
}
function recenter() {
  // oyuncunun başını masanın oyuncu ucunun ~0.6 m gerisine, yüzü masaya hizala
  const xrCam = renderer.xr.getCamera();
  const hp = new V3().setFromMatrixPosition(xrCam.matrixWorld);
  const fw = new V3(0, 0, -1).transformDirection(xrCam.matrixWorld); fw.y = 0;
  if (fw.lengthSq() < 1e-4) return;
  fw.normalize();
  const yaw = Math.atan2(-fw.x, -fw.z);
  rig.rotation.y -= yaw;
  rig.updateMatrixWorld(true);
  const hp2 = new V3().setFromMatrixPosition(xrCam.matrixWorld);
  hp.copy(hp2);
  rig.position.x += 0 - hp.x; rig.position.z += 1.95 - hp.z;
}
$('vr').addEventListener('click', async () => {
  SND.initAudio();
  try {
    const session = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor'] });
    rig.position.set(0, 0, 1.95); rig.rotation.set(0, 0, 0);
    camera.position.set(0, 0, 0); camera.quaternion.identity();
    await renderer.xr.setSession(session);
    xrMode = true; layoutHands();
    session.addEventListener('end', () => {
      xrMode = false; gs = 'menu'; paused = false; menuPanel.mesh.visible = false;
      scene.add(myPaddle); myPaddle.position.set(0, TOP + 0.25, 1.7); myPaddle.quaternion.identity();
      rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0);
      handVis.forEach(h => h.visible = false);
      $('flat').textContent = 'Tarayıcıda Oyna';
      $('menu').classList.remove('hide');
      drawBoard(); if (!window.__noAttract) startAttract();
    });
    $('menu').classList.add('hide'); $('hud').classList.remove('show'); $('help').classList.remove('show'); $('back').classList.remove('show');
    gs = 'menu'; bot = null; pt.phase = 'idle'; ball.live = false; ball.held = 'none'; setTimeout(openVRMenu, 300);
  } catch (e) {
    $('xrinfo').textContent = 'VR başlatılamadı: ' + (e && e.message ? e.message : e); $('xrinfo').className = 'bad';
  }
});

// ================= Robot animasyonu =================
const _hp = new V3(), _ph = new V3(), _pole = new V3();
function animateRobot(dt, t) {
  const r = robot;
  const px = topac.pos.x;
  const tx = clamp(px - 0.32, -1.3, 1.3);
  r.root.position.x += (tx - r.root.position.x) * Math.min(1, dt * 5);
  r.root.position.z = -2.02 + clamp((topac.pos.z + 1.75) * 0.5, -0.25, 0.3);
  const crouch = 0.04 + Math.sin(t * 2.2) * 0.01 + (topac.plan && !topac.plan.none ? 0.04 : 0);
  r.hips.position.y = 0.92 - crouch;
  for (const l of r.legs) { l.hip.rotation.x = -crouch * 3; l.knee.rotation.x = crouch * 6; }
  r.torso.rotation.y = clamp((px - r.root.position.x) * 0.6, -0.5, 0.5) - topac.swing * 0.5;
  r.torso.rotation.x = 0.12 + crouch;
  // baş topu izler
  _hp.set(ball.p[0], ball.p[1], ball.p[2]);
  r.head.lookAt(_hp);
  // sağ kol raketi tutar (raketin sapı)
  _ph.set(0, -0.12, 0).applyQuaternion(aiPaddle.quaternion).add(aiPaddle.position);
  solveArm(r.armR, _ph, _pole.set(1, -0.3, -1));
  // sol kol: serviste topu tutar, yoksa dengede
  if (ball.held === 'ai') solveArm(r.armL, _hp, _pole.set(-1, -0.3, -1));
  else { _hp.set(r.root.position.x - 0.45, 1.05, r.root.position.z + 0.15); solveArm(r.armL, _hp, _pole.set(-1, -0.5, -0.5)); }
  r.visorMat.emissiveIntensity = 0.25 + topac.swing * 1.5;
}

// ================= Ana döngü =================
const H = 1 / 480;
let acc = 0, lastT = 0, staleT = 0;
const clock = { t: 0 };
const _bv = new V3();
function physicsSubsteps(dt, n) {
  for (let k = 1; k <= n; k++) {
    const h = dt / n;
    simT += h;
    if (ball.held === 'none' && (ball.live || pt.phase === 'toss')) {
      P.step(ball, h, (kind, val) => {
        if (kind === 'table') onTableBounce(val);
        else if (kind === 'net') onNet(val);
        else if (kind === 'floor') { SND.play('floor', new V3(...ball.p), Math.min(1, val / 4)); onOut(); }
      });
      if (xrMode) paddleCollide(k / n);
      // yapay zekâ vuruşları
      for (const ag of [topac, bot]) if (ag && ag.plan && !ag.plan.none && simT >= ag.plan.t) ag.tryHit();
      // masaüstü yardımlı vuruş
      if (!xrMode && !bot && gs === 'play' && ball.v[2] > 0) {
        const dz = ball.p[2] - myPaddle.position.z;
        const dx = ball.p[0] - myPaddle.position.x, dy = ball.p[1] - myPaddle.position.y;
        if (Math.abs(dz) < 0.05 && Math.hypot(dx, dy) < 0.21 && (pt.phase === 'rally' || pt.phase === 'serve') && pt.lastHit === 1 && pt.b[0] >= 1) deskHit();
      }
      // sınır dışı
      if (Math.abs(ball.p[2]) > 5 || Math.abs(ball.p[0]) > 4) { onOut(); ball.live = false; }
    }
    padCool = Math.max(0, padCool - h);
  }
}
function updateHeld(dt) {
  if (ball.held === 'hand') {
    const g = grips[offHand()]; g.updateWorldMatrix(true, false);
    const p = new V3(0, 0.035, -0.06).applyMatrix4(g.matrixWorld);
    setBall([p.x, p.y, p.z]);
  } else if (ball.held === 'desk') {
    setBall([myPaddle.position.x + 0.16, TOP + 0.16 + Math.sin(performance.now() / 300) * 0.01, 1.5]);
  } else if (ball.held === 'ai' || ball.held === 'bot') {
    const ag = ball.held === 'ai' ? topac : bot;
    if (ag && ag.servePlan && simT >= ag.serveAt) {
      ball.held = 'none'; ball.live = true; ag.tossAt = simT;
      setBall([ag.servePlan.p[0], ag.servePlan.p[1] - 0.14, ag.servePlan.p[2]], [0, 2.45, 0]);
    }
  }
  // atılan servis topu: düşerken vur (yapay zekâ ve masaüstü)
  if (pt.phase === 'toss' && ball.held === 'none') {
    const ag = pt.server === 1 ? topac : bot;
    if (ag && ag.servePlan && ball.v[1] < 0 && ball.p[1] <= ag.servePlan.p[1]) {
      const sp = ag.servePlan; ag.servePlan = null;
      setBall(sp.p, sp.v, sp.w); ag.swing = 1;
      if (curMode() === 'drill' && ag === topac) {
        // besleme: doğrudan ralli topu
        pt.phase = 'rally'; pt.lastHit = 1; resetRallyFlags(); pt.hits = 1;
        SND.play('paddleSoft', new V3(...ball.p), 0.7);
      } else onHit(pt.server, Math.hypot(...sp.v));
    }
    if (!xrMode && !bot && deskToss && pt.server === 0 && ball.v[1] < 0 && ball.p[1] <= deskToss.plan.p[1]) {
      const sp = deskToss.plan; deskToss = null;
      setBall([ball.p[0], ball.p[1], ball.p[2]], sp.v, sp.w);
      onHit(0, Math.hypot(...sp.v));
    }
  }
}
function updateDeskPaddle(dt) {
  if (xrMode || bot) return;
  const x = clamp(mouse.x * 0.95, -0.95, 0.95);
  const y = TOP + 0.06 + clamp((mouse.y + 0.2) * 0.55, 0, 0.6);
  myPaddle.position.x += (x - myPaddle.position.x) * Math.min(1, dt * 25);
  myPaddle.position.y += (y - myPaddle.position.y) * Math.min(1, dt * 25);
  myPaddle.position.z = 1.62;
  const tilt = clamp(mouse.vy * 0.08, -0.6, 0.6);
  const fore = myPaddle.position.x > -0.05 ? 1 : -1;
  myPaddle.quaternion.setFromEuler(new THREE.Euler(0.25 + tilt, Math.PI, -fore * 0.75, 'YXZ'));
  mouse.vx *= Math.exp(-dt * 6); mouse.vy *= Math.exp(-dt * 6);
}
function updateCamera(dt, t) {
  if (xrMode) return;
  if (gs === 'play') {
    const cx = clamp(myPaddle.position.x * 0.35, -0.35, 0.35);
    camera.position.x += (cx - camera.position.x) * Math.min(1, dt * 3);
    camera.position.y = 1.48; camera.position.z = 2.55;
    camera.lookAt(camera.position.x * 0.4, TOP + 0.05, -0.6);
  } else {
    const a = Math.sin(t * 0.08) * 0.7;
    camera.position.set(Math.sin(a) * 4.2, 2.0, Math.cos(a) * 4.2);
    camera.lookAt(0, TOP, 0);
  }
}
function updateBallVisual(dt) {
  ballMesh.position.set(ball.p[0], ball.p[1], ball.p[2]);
  const w = Math.hypot(ball.w[0], ball.w[1], ball.w[2]);
  if (w > 0.1 && ball.held === 'none') {
    ballQ.setFromAxisAngle(new V3(ball.w[0] / w, ball.w[1] / w, ball.w[2] / w), w * dt);
    ballMesh.quaternion.premultiply(ballQ);
  }
  const over = P.onTable(ball.p[0], ball.p[2], 0) ? TOP : 0;
  const hgt = Math.max(0, ball.p[1] - over);
  ballShadow.position.set(ball.p[0] + hgt * 0.12, over + 0.0015, ball.p[2] + hgt * 0.15);
  const s = 0.05 + hgt * 0.08;
  ballShadow.scale.set(s, s, 1);
  ballShadow.material.opacity = clamp(0.75 - hgt * 0.5, 0.12, 0.75);
  ballMesh.visible = ballShadow.visible = gs === 'play' || ball.live || !!bot;
}
function xrInput(dt) {
  if (!xrMode) return;
  const pi = paddleHandIndex(), oi = 1 - pi;
  // el geçmişi (atış hızı)
  for (let i = 0; i < 2; i++) {
    grips[i].updateWorldMatrix(true, false);
    const p = new V3().setFromMatrixPosition(grips[i].matrixWorld);
    handHist[i].push({ p, t: performance.now() }); if (handHist[i].length > 5) handHist[i].shift();
  }
  // menü tuşları B/Y (4/5) ve A/X
  for (let i = 0; i < 2; i++) {
    if (pressed(i, 5)) { if (menuPanel.mesh.visible && gs === 'play') { menuPanel.mesh.visible = false; paused = false; } else openVRMenu(); }
    if (pressed(i, 4) && i === oi && ball.held === 'hand' && !paused) releaseToss(oi, true);
    if (pressed(i, 3)) recenter();
  }
  // sol çubuk: konum kaydırma
  const g = gp(oi) || gp(0);
  if (g && g.axes && g.axes.length >= 4) {
    const ax = g.axes[2], az = g.axes[3];
    if (Math.abs(ax) > 0.2 || Math.abs(az) > 0.2) {
      const m = new V3(ax, 0, az).multiplyScalar(dt * 0.9).applyAxisAngle(new V3(0, 1, 0), rig.rotation.y);
      rig.position.add(m);
      rig.position.z = clamp(rig.position.z, 0.6, 4.5); rig.position.x = clamp(rig.position.x, -2.5, 2.5);
    }
  }
  // menü lazeri
  for (let i = 0; i < 2; i++) {
    if (menuPanel.mesh.visible) {
      const h = menuHit(i);
      lasers[i].visible = true; lasers[i].scale.z = h ? h.dist : 2;
      if (h && h.id !== menuHover && i === oi) { menuHover = h.id; drawMenu(); }
    } else lasers[i].visible = false;
  }
}

let frameN = 0;
function frame(time) {
  const t = time / 1000;
  let dt = lastT ? (time - lastT) / 1000 : 1 / 72;
  lastT = time;
  dt = clamp(dt, 0, 1 / 20);
  frameN++;
  xrInput(dt);
  if (xrMode) capturePaddle(dt);
  const running = (gs === 'play' && !paused) || (!xrMode && gs === 'menu' && bot);
  if (running) {
    if (curMode() === 'match') topac.think(dt); if (bot) bot.think(dt);
    topac.move(dt); if (bot) bot.move(dt);
    updateDeskPaddle(dt);
    updateHeld(dt);
    const n = Math.max(1, Math.min(14, Math.ceil(dt / H)));
    physicsSubsteps(dt, n);
    // durmuş top
    const sp = Math.hypot(ball.v[0], ball.v[1], ball.v[2]);
    if (ball.held === 'none' && ball.live && sp < 0.25) { staleT += dt; if (staleT > 1.2) { onOut(); ball.live = false; staleT = 0; } } else staleT = 0;
    // sayı sonu → sonraki sayı
    if (pt.phase === 'over' && simT - pt.overAt > (curMode() === 'match' ? 1.7 : 1.1)) {
      ball.live = false;
      const ended = applyPoint();
      if (!ended) newPoint(); else if (gs === 'menu' && bot) startAttract(); else { pt.phase = 'idle'; if (!xrMode && !bot) setTimeout(openFlatMenu, 2500); }
    }
  } else if (xrMode && gs === 'menu') {
    updateHeld(dt);
  }
  animateRobot(dt, t);
  updateCamera(dt, t);
  updateBallVisual(dt);
  if (bannerUntil && performance.now() > bannerUntil) { banner.mesh.visible = false; bannerUntil = 0; }
  if (!xrMode && gs === 'play') {
    const hud = $('hud');
    if (settings.mode === 'match') hud.textContent = `Sen ${score.p[0]} – ${score.p[1]} TOPAÇ · oyunlar ${score.g[0]}-${score.g[1]}` + (pt.phase === 'toss' && pt.server === 0 ? ' · servis için tıkla' : '');
    else if (settings.mode === 'serve') hud.textContent = `Servis puanı ${practice.serveScore} · ${practice.serveCount} servis · tıkla: servis`;
    else hud.textContent = `Üst üste dönüş ${practice.streak} · en iyi ${best.drill}`;
  }
  // ses dinleyicisi
  if ((frameN & 3) === 0) {
    const cam = xrMode ? renderer.xr.getCamera() : camera;
    const p = new V3().setFromMatrixPosition(cam.matrixWorld);
    const f = new V3(0, 0, -1).transformDirection(cam.matrixWorld), u = new V3(0, 1, 0).transformDirection(cam.matrixWorld);
    SND.setListener(p, f, u);
  }
  renderer.render(scene, camera);
}

// gösteri ralli (menü arkasında, masaüstü)
function startAttract() {
  bot = new Agent(0, myPaddle);
  score.p = [0, 0]; score.g = [0, 0]; score.first = 0; score.done = false;
  newPoint();
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

myPaddle.position.set(0.2, TOP + 0.25, 1.7);
aiPaddle.position.copy(topac.pos);
drawBoard(); showBanner('', '', 0); drawStat();
applyGripAngle();
if (!window.__noAttract) startAttract();
renderer.setAnimationLoop(frame);
checkXR();

window.__game = {
  get gs() { return gs; }, get pt() { return pt; }, score, practice, ball, settings, topac, get bot() { return bot; }, set bot(v) { bot = v; },
  startGame, frame, mouse, keys, rig, camera, renderer, myPaddle, srcs, grips, rays, onSelect, deskServe, Agent, P, get simT() { return simT; },
  get lastShot() { return lastShot; }, capturePaddle, padCur, padPrev, padVel, setXR(v) { xrMode = v; layoutHands(); }, newPoint, openVRMenu, menuPanel, clickMenu, menuHit
};
