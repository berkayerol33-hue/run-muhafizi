// Zeytin Koyu Mini Golf — oyun döngüsü, VR girişi, sopa, sıra düzeni, ekran modu.
import * as THREE from './three.module.js';
import { HOLES, PLATEAU_Y, PAD_TOP, toWorld, toLocalDir } from './courses.js';
import * as P from './physics.js';
import * as W from './world.js';
import { buildHole, animateHole, sharedMaterials } from './holes3d.js';
import { Sound } from './audio.js';
import { Panel, drawWrist, drawCard, drawToast } from './ui3d.js';
import { blobTexture } from './textures.js';

export const PLAYER_COLORS = ['#e8463a', '#2f7fe0', '#f2c230', '#3cbf6a'];
const MAX_STROKES = 7;
const HEAD = { heel: new THREE.Vector3(0, -0.012, 0), toe: new THREE.Vector3(0, 0.098, 0), r: 0.017 };
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* yok */ } },
};

function ballTexture(color) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d');
  x.fillStyle = color; x.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 380; i++) { x.fillStyle = 'rgba(0,0,0,0.07)'; x.beginPath(); x.arc(Math.random() * 256, Math.random() * 128, 2.2, 0, 7); x.fill(); }
  x.fillStyle = 'rgba(255,255,255,0.92)'; x.fillRect(0, 60, 256, 8);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export class Game {
  constructor(opts) {
    this.o = Object.assign({ quality: 'high', preset: 'sunset', lefty: false, players: [{ name: 'Oyuncu 1', color: PLAYER_COLORS[0] }] }, opts);
    this.ui = opts.ui || null;
    this.sound = new Sound();
    this.t = 0; this.gameT = 0; this.last = 0;
    this.mode = 'flat';
    this.shells = new Set(store.get('zkmg_shells', []));
    this.putterLen = store.get('zkmg_putter', 0.86);
    this.btnPrev = {}; this.snapReady = true;
    this.toastT = 0; this.cardOpen = false; this.cardAuto = 0;
    this.headHist = [];
    this.cool = 0;
    this.fade = 0; this.fadeTarget = 0; this.fadeCb = null;
    this.flat = { yaw: 0, pitch: 0.42, dist: 2.1, charging: false, power: 0, chargeT: 0, drag: null, over: false, swing: 0, target: new THREE.Vector3(), camPos: new THREE.Vector3(), keys: {} };
  }

  // ---------- kurulum ----------
  init(container) {
    const o = this.o, hi = o.quality === 'high';
    const r = this.renderer = o.renderer || new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    if (!o.renderer) {
      r.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, hi ? 2 : 1.25));
      r.setSize(container.clientWidth, container.clientHeight);
      container.appendChild(r.domElement);
    }
    const preset = this.preset = W.PRESETS[o.preset] || W.PRESETS.sunset;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = preset.exposure;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.xr.enabled = true;
    r.xr.setReferenceSpaceType('local-floor');
    if (r.xr.setFramebufferScaleFactor) r.xr.setFramebufferScaleFactor(hi ? 1.1 : 0.9);
    if (r.xr.setFoveation) r.xr.setFoveation(hi ? 0.35 : 0.6);

    const scene = this.scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(new THREE.Color(...preset.horizon), preset.fogD);
    const cam = this.camera = new THREE.PerspectiveCamera(70, container ? container.clientWidth / container.clientHeight : 1.6, 0.03, 3000);
    const rig = this.rig = new THREE.Group(); rig.add(cam); scene.add(rig);

    // ışıklar
    const sd = this.sunDir = W.sunDir(preset);
    const sun = this.sun = new THREE.DirectionalLight(new THREE.Color(...preset.sunColor), preset.sunI);
    sun.castShadow = true; sun.shadow.mapSize.set(hi ? 2048 : 1024, hi ? 2048 : 1024);
    const sc = sun.shadow.camera; sc.left = -11; sc.right = 11; sc.top = 11; sc.bottom = -11; sc.near = 1; sc.far = 120;
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02; sun.shadow.radius = 3;
    scene.add(sun, sun.target);
    scene.add(new THREE.HemisphereLight(new THREE.Color(...preset.hemiSky), new THREE.Color(...preset.hemiGround), preset.hemiI));

    // çevre
    this.sky = W.makeSky(preset); scene.add(this.sky);
    this.sea = W.makeSea(preset); scene.add(this.sea);
    scene.add(W.makeTerrain(o.quality));
    this.wind = { value: 0 };
    scene.add(W.makeVegetation(o.quality, this.wind));
    scene.add(W.makePath());
    this.scenery = W.makeScenery(); scene.add(this.scenery);
    if (o.preset === 'noon') this.scenery.userData.glowMat.emissiveIntensity = 0.0;
    else this.scenery.userData.glowMat.emissiveIntensity = 1.6;
    this.gulls = W.makeGulls(); scene.add(this.gulls);

    // ortam yansıması (gökyüzünden)
    if (!o.renderer || o.renderer.isReal) {
      try {
        const pm = new THREE.PMREMGenerator(r);
        const es = new THREE.Scene(); const sky2 = W.makeSky(preset); sky2.onBeforeRender = () => {}; es.add(sky2);
        scene.environment = pm.fromScene(es, 0, 0.1, 3000).texture;
        scene.environmentIntensity = 0.75;
        pm.dispose();
      } catch (e) { console.warn('ortam haritası yok', e); }
    }

    // delikler
    sharedMaterials();
    this.holes = HOLES.map(h => { const g = buildHole(h); scene.add(g); if (this.shells.has(h.id) && g.userData.shell) g.userData.shell.visible = false; return g; });

    // toplar
    const blob = blobTexture();
    this.ballGeo = new THREE.SphereGeometry(P.BALL_R, 28, 18);
    this.blobMat = new THREE.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });

    this.buildPutter();
    this.buildXRControls();

    // VR panelleri
    this.wrist = new Panel(0.16, 0.1, 3200);
    this.cardPanel = new Panel(1.2, 0.62, 1024); this.cardPanel.mesh.visible = false; scene.add(this.cardPanel.mesh);
    this.toastPanel = new Panel(0.9, 0.26, 1024); this.toastPanel.mesh.visible = false; scene.add(this.toastPanel.mesh);
    // karartma küresi
    this.fadeMesh = new THREE.Mesh(new THREE.SphereGeometry(0.25, 16, 8), new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.BackSide, transparent: true, opacity: 0, depthTest: false, depthWrite: false }));
    this.fadeMesh.renderOrder = 100; this.fadeMesh.visible = false; cam.add(this.fadeMesh);

    // nişan çizgisi (ekran modu)
    const ag = new THREE.BufferGeometry(); ag.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(24 * 3), 3));
    this.aimLine = new THREE.Line(ag, new THREE.LineDashedMaterial({ color: 0xffffff, dashSize: 0.05, gapSize: 0.04, transparent: true, opacity: 0.75 }));
    this.aimLine.frustumCulled = false;

    r.xr.addEventListener('sessionstart', () => this.onXRStart());
    r.xr.addEventListener('sessionend', () => this.onXREnd());
    if (container && !o.renderer) {
      globalThis.addEventListener('resize', () => this.resize(container));
      this.bindFlatInput(r.domElement);
    }
    this.newGame();
    r.setAnimationLoop((t, f) => this.frame(t, f));
  }

  resize(container) {
    if (this.renderer.xr.isPresenting) return;
    this.camera.aspect = container.clientWidth / container.clientHeight; this.camera.updateProjectionMatrix();
    this.renderer.setSize(container.clientWidth, container.clientHeight);
  }

  buildPutter() {
    const g = new THREE.Group(); // kumanda tutuş uzayında
    const root = this.putterRoot = new THREE.Group(); root.rotation.x = -0.72; g.add(root);
    const metal = new THREE.MeshStandardMaterial({ color: 0xd8dde2, metalness: 1, roughness: 0.28 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.75 });
    this.putterMats = [metal, dark];
    const shaft = this.shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0045, 1, 10).rotateX(Math.PI / 2).translate(0, 0, -0.5), metal);
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.011, 0.24, 12).rotateX(Math.PI / 2).translate(0, 0, 0.02), dark);
    const head = this.head = new THREE.Group();
    const hb = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.112, 0.026), metal); hb.position.set(0, 0.043, 0);
    const face1 = new THREE.Mesh(new THREE.BoxGeometry(0.002, 0.07, 0.016), new THREE.MeshStandardMaterial({ color: 0x1c3f6e, metalness: 0.4, roughness: 0.4 }));
    face1.position.set(0.0175, 0.043, 0); const face2 = face1.clone(); face2.position.x = -0.0175;
    const line = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.002, 0.001), new THREE.MeshBasicMaterial({ color: 0xffffff })); line.position.set(0, 0.043, 0.0132); line.rotation.z = Math.PI / 2;
    const hosel = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.03).rotateX(Math.PI / 2), metal); hosel.position.set(0, 0, 0.012);
    head.add(hb, face1, face2, line, hosel);
    root.add(shaft, grip, head);
    for (const m of [shaft, grip, hb]) m.castShadow = true;
    this.putter = g;
    this.setPutterLen(this.putterLen);
    // vuruş noktaları (root uzayında, baş grubunun içinde)
    this.heelObj = new THREE.Object3D(); this.heelObj.position.copy(HEAD.heel); head.add(this.heelObj);
    this.toeObj = new THREE.Object3D(); this.toeObj.position.copy(HEAD.toe); head.add(this.toeObj);
  }
  setPutterLen(L) {
    this.putterLen = Math.max(0.55, Math.min(1.35, L));
    this.shaft.scale.set(1, 1, this.putterLen);
    this.head.position.set(0, 0, -this.putterLen);
    // baş yere paralel dursun: root dönüşünü telafi et
    this.head.rotation.x = 0.0;
  }

  buildXRControls() {
    const r = this.renderer;
    this.grips = [r.xr.getControllerGrip(0), r.xr.getControllerGrip(1)];
    this.ctrls = [r.xr.getController(0), r.xr.getController(1)];
    this.handOf = ['', ''];
    const offMat = new THREE.MeshStandardMaterial({ color: 0x2a2f36, roughness: 0.5 });
    this.offModel = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.06, 4, 12).rotateX(Math.PI / 2), offMat); body.position.z = 0.02;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.006, 8, 24), offMat); ring.position.set(0, 0.02, -0.03); ring.rotation.x = 0.6;
    this.offModel.add(body, ring);
    this.grips.forEach((g, i) => {
      this.rig.add(g); this.rig.add(this.ctrls[i]);
      g.addEventListener('connected', e => { this.handOf[i] = e.data.handedness; this.src = null; this.attachHands(); });
      g.addEventListener('disconnected', () => { this.handOf[i] = ''; this.attachHands(); });
    });
  }
  attachHands() {
    const ph = this.o.lefty ? 'left' : 'right';
    const pi = this.handOf.indexOf(ph), oi = this.handOf.indexOf(ph === 'right' ? 'left' : 'right');
    if (pi >= 0) this.grips[pi].add(this.putter); else this.putter.removeFromParent();
    if (oi >= 0) { this.grips[oi].add(this.offModel); this.grips[oi].add(this.wrist.mesh); this.wrist.mesh.position.set(0, 0.07, 0.03); this.wrist.mesh.rotation.set(-1.0, 0, 0); }
    this.putterIdx = pi; this.offIdx = oi;
  }

  // ---------- oyun akışı ----------
  newGame() {
    for (const p of (this.players || [])) { p.mesh.removeFromParent(); p.blob.removeFromParent(); }
    this.players = this.o.players.map((p, i) => {
      const mat = new THREE.MeshPhysicalMaterial({ map: ballTexture(p.color), roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.25, transparent: true });
      const mesh = new THREE.Mesh(this.ballGeo, mat); mesh.castShadow = true;
      const blob = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.07).rotateX(-Math.PI / 2), this.blobMat);
      return { name: p.name, color: p.color, strokes: new Array(HOLES.length).fill(0), ball: null, done: false, mesh, blob };
    });
    if (this.endShown) this.ui?.card(false);
    this.endShown = false;
    this.startHole(0);
  }
  get hole() { return HOLES[this.holeIdx]; }
  get hg() { return this.holes[this.holeIdx]; }
  get curP() { return this.players[this.cur]; }

  startHole(i) {
    this.holeIdx = i; this.phase = 'aim'; this.cur = 0;
    const hole = this.hole, hg = this.hg;
    for (const p of this.players) {
      p.ball = P.newBall(hole); p.done = false; p.strokes[i] = 0;
      hg.add(p.mesh); hg.add(p.blob);
    }
    this.layoutBalls();
    // gölge kamerası bu deliğe
    const c = this.holeCenterWorld();
    this.sun.target.position.copy(c); this.sun.position.copy(c).addScaledVector(this.sunDir, 60);
    this.placeAtBall(true);
    this.toast(`${hole.id}. Delik · ${hole.name}`, `Par ${hole.par} · ${hole.tip}`, 4.5);
    this.closeCard();
    this.refreshHud();
  }
  // Teede birden çok top: yan yana dizilmesin diye yalnız sıradaki gösterilir
  layoutBalls() {
    for (const [k, p] of this.players.entries()) {
      const vis = k === this.cur || (p.ball.state !== 'rest' || p.strokes[this.holeIdx] > 0) && !p.done;
      p.mesh.visible = p.blob.visible = vis && !(p.done && p.ball.state === 'in');
      p.mesh.material.opacity = k === this.cur ? 1 : 0.5;
      p.mesh.material.depthWrite = k === this.cur;
    }
  }
  holeCenterWorld() {
    const h = this.hole; let x = 0, z = 0; for (const p of h.outer) { x += p[0]; z += p[1]; } x /= h.outer.length; z /= h.outer.length;
    const [wx, wz] = toWorld(h, x, z); return new THREE.Vector3(wx, PLATEAU_Y + PAD_TOP, wz);
  }
  ballWorld(p, out = new THREE.Vector3()) {
    const b = p.ball, h = this.hole; const [wx, wz] = toWorld(h, b.x, b.z);
    return out.set(wx, PLATEAU_Y + PAD_TOP + h.h(b.x, b.z) + P.BALL_R, wz);
  }

  strike(vx, vz) {
    const p = this.curP;
    P.strike(p.ball, vx, vz);
    p.strokes[this.holeIdx]++;
    this.phase = 'rolling';
    this.sound.putt(Math.hypot(vx, vz), this.ballWorld(p));
    this.refreshHud();
  }

  handleEvents(p) {
    const evs = p.ball.events; if (!evs.length) return;
    const pos = this.ballWorld(p);
    for (const e of evs) {
      if (e.type === 'wall' || e.type === 'post' || e.type === 'gate') this.sound.wall(e.speed, pos);
      else if (e.type === 'stone') this.sound.stone(e.speed, pos);
      else if (e.type === 'lip') this.sound.lip(pos);
      else if (e.type === 'cup') { this.sound.cup(pos); this.pulse(this.offIdx, 0.4, 60); }
      else if (e.type === 'out') this.onOut(p);
      else if (e.type === 'rest') this.endStroke(false);
    }
    evs.length = 0;
  }
  onOut(p) {
    this.sound.splash(this.ballWorld(p));
    p.strokes[this.holeIdx]++;
    this.toast('Top düştü!', '+1 ceza vuruşu. Top son yerine döndü.', 2.4);
    this.phase = 'wait';
    setTimeoutSafe(() => {
      p.ball.x = p.ball.lastX; p.ball.z = p.ball.lastZ; p.ball.vx = p.ball.vz = 0; p.ball.state = 'rest'; p.ball.outT = 0;
      this.endStroke(false);
    }, 1100);
  }
  endStroke(holed) {
    const p = this.curP, n = p.strokes[this.holeIdx], par = this.hole.par;
    if (holed) {
      p.done = true;
      const d = n - par;
      const name = n === 1 ? 'Tek vuruşta!' : d <= -2 ? 'Eagle!' : d === -1 ? 'Birdie!' : d === 0 ? 'Par' : d === 1 ? 'Bogey' : `+${d}`;
      this.toast(name, `${p.name}: ${n} vuruş`, 2.6);
      this.sound.holeDone(n === 1 ? -3 : d);
      if (n === 1) this.celebrate();
    } else if (n >= MAX_STROKES) {
      p.done = true; p.strokes[this.holeIdx] = MAX_STROKES;
      this.toast('Vuruş sınırı', `${p.name} bu delikte ${MAX_STROKES} yazdı.`, 2.4);
    }
    this.refreshHud();
    this.nextTurn();
  }
  nextTurn() {
    const n = this.players.length;
    if (this.players.every(p => p.done)) {
      this.phase = 'between';
      setTimeoutSafe(() => this.finishHole(), 1600);
      return;
    }
    let k = this.cur;
    for (let i = 1; i <= n; i++) { const j = (this.cur + i) % n; if (!this.players[j].done) { k = j; break; } }
    const changed = k !== this.cur;
    this.cur = k; this.phase = 'aim'; this.cool = 0.6;
    this.layoutBalls();
    if (changed) {
      setTimeoutSafe(() => { this.toast(`Sıra: ${this.curP.name}`, 'Kaskı ona verin.', 2.2); this.sound.turn(); this.placeAtBall(false); }, 700);
    } else if (this.mode === 'flat') this.aimAtCup();
    this.refreshHud();
  }
  finishHole() {
    const last = this.holeIdx >= HOLES.length - 1;
    if (last) return this.endGame();
    this.openCard(`${this.hole.id}. delik bitti`, 'Sonraki deliğe geçiliyor…');
    this.cardAuto = 4.5;
    this.phase = 'between';
  }
  endGame() {
    this.phase = 'end';
    const tot = this.players.map(p => p.strokes.reduce((a, b) => a + b, 0));
    const min = Math.min(...tot); const win = this.players.filter((p, i) => tot[i] === min).map(p => p.name).join(', ');
    const parT = HOLES.reduce((a, h) => a + h.par, 0);
    let foot = this.players.length > 1 ? `Kazanan: ${win} (${min} vuruş)` : `Toplam ${min} vuruş, par ${parT} (${min - parT >= 0 ? '+' : ''}${min - parT})`;
    if (this.players.length === 1) {
      const best = store.get('zkmg_best', null);
      if (best == null || min < best) { store.set('zkmg_best', min); foot += ' · Yeni rekor!'; }
    }
    this.endShown = true;
    this.openCard('Oyun bitti', foot + (this.mode === 'vr' ? ' · Yeni oyun: A ya da X' : ''), true);
    this.sound.chime([523, 659, 784, 1046], 0.14, 0.18);
  }
  aimAtCup() {
    const p = this.curP, h = this.hole; const [bx, bz] = toWorld(h, p.ball.x, p.ball.z), [cx, cz] = toWorld(h, h.cup[0], h.cup[1]);
    this.flat.yaw = Math.atan2(-(cx - bx), -(cz - bz));
  }

  // Oyuncuyu topun yanına koy (sağ elliler için hedef sol tarafta)
  placeAtBall(instant) {
    const go = () => {
      const p = this.curP, h = this.hole;
      this.prevHead = null; this.headHist.length = 0; this.cool = Math.max(this.cool, 0.6);
      if (this.mode === 'flat') { this.aimAtCup(); this.flat.target.copy(this.ballWorld(p)); return; }
      const [bx, bz] = toWorld(h, p.ball.x, p.ball.z), [cx, cz] = toWorld(h, h.cup[0], h.cup[1]);
      let dx = cx - bx, dz = cz - bz; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
      const f = this.o.lefty ? [dz, -dx] : [-dz, dx];
      const px = bx - f[0] * 0.42, pz = bz - f[1] * 0.42;
      const yaw = Math.atan2(-f[0], -f[1]);
      const cam = this.camera;
      const camYaw = Math.atan2(-(new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion)).x, -(new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion)).z);
      const rigYaw = yaw - camYaw;
      this.rig.rotation.set(0, rigYaw, 0);
      const off = new THREE.Vector3(cam.position.x, 0, cam.position.z).applyAxisAngle(new THREE.Vector3(0, 1, 0), rigYaw);
      this.rig.position.set(px - off.x, PLATEAU_Y + PAD_TOP + h.h(p.ball.x, p.ball.z), pz - off.z);
    };
    if (instant || this.mode === 'flat') go(); else this.fadeTo(go);
  }
  fadeTo(cb) { this.fadeTarget = 1; this.fadeCb = cb; }

  celebrate() {
    // konfeti
    if (!this.confetti) {
      const n = 160, g = new THREE.PlaneGeometry(0.025, 0.04);
      const m = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), n);
      const c = new THREE.Color(); for (let i = 0; i < n; i++) { c.setHSL(Math.random(), 0.8, 0.6); m.setColorAt(i, c); }
      m.frustumCulled = false; this.confetti = { mesh: m, parts: Array.from({ length: n }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Euler() })) };
      this.scene.add(m);
    }
    const cw = this.ballWorld(this.curP);
    for (const q of this.confetti.parts) { q.p.copy(cw); q.v.set((Math.random() - 0.5) * 2.5, 2.5 + Math.random() * 2.5, (Math.random() - 0.5) * 2.5); q.r.set(Math.random() * 6, Math.random() * 6, 0); }
    this.confetti.t = 3.5; this.confetti.mesh.visible = true;
  }

  collectShell(hole) {
    if (this.shells.has(hole.id)) return;
    this.shells.add(hole.id); store.set('zkmg_shells', [...this.shells]);
    this.hg.userData.shell.visible = false;
    this.sound.shell();
    this.toast('Deniz kabuğu buldun!', `${this.shells.size}/9 kabuk`, 2.6);
    this.refreshHud();
  }

  // ---------- arayüz ----------
  toast(title, sub, dur = 2.5) {
    this.toastT = dur;
    this.ui?.toast(title, sub, dur);
    if (this.mode === 'vr') { drawToast(this.toastPanel, title, sub); this.toastPanel.mesh.visible = true; this.placeInFront(this.toastPanel.mesh, 1.5, -0.05); }
  }
  hudState() {
    const p = this.curP, h = this.hole;
    const total = this.players.length ? p.strokes.reduce((a, s, i) => a + (s ? s - HOLES[i].par : 0), 0) : 0;
    return { holeNo: h.id, holeName: h.name, par: h.par, player: p.name, color: p.color, strokes: p.strokes[this.holeIdx], total, shells: this.shells.size, players: this.players.length };
  }
  refreshHud() {
    const s = this.hudState();
    this.ui?.hud(s);
    if (this.wrist) drawWrist(this.wrist, s);
  }
  cardState(title, footer) { return { title, footer, holes: HOLES, current: this.holeIdx, players: this.players.map(p => ({ name: p.name, color: p.color, strokes: p.strokes })) }; }
  openCard(title, footer, sticky) {
    this.cardOpen = true;
    const st = this.cardState(title, footer);
    this.ui?.card(true, st, sticky);
    if (this.mode === 'vr') { drawCard(this.cardPanel, st); this.cardPanel.mesh.visible = true; this.placeInFront(this.cardPanel.mesh, 1.7, -0.15); }
  }
  closeCard() { this.cardOpen = false; this.cardAuto = 0; this.cardPanel && (this.cardPanel.mesh.visible = false); this.ui?.card(false); }
  toggleCard() { if (this.cardOpen) { if (this.phase !== 'end' && this.phase !== 'between') this.closeCard(); } else this.openCard('Skor kartı', `${this.hole.id}. delik · Par ${this.hole.par}`); }
  placeInFront(mesh, dist, dy) {
    const cp = new THREE.Vector3(), q = new THREE.Quaternion();
    this.camera.getWorldPosition(cp); this.camera.getWorldQuaternion(q);
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(q); f.y = 0; f.normalize();
    mesh.position.copy(cp).addScaledVector(f, dist); mesh.position.y += dy;
    mesh.lookAt(cp.x, mesh.position.y, cp.z);
  }

  // ---------- XR ----------
  async enterVR() {
    this.sound.init();
    const s = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor'] });
    await this.renderer.xr.setSession(s);
  }
  onXRStart() {
    this.mode = 'vr'; this.ui?.mode('vr');
    this.sound.init(); this.sound.ambience(this.o.preset);
    this.aimLine.removeFromParent();
    if (this.flatPutter) { this.flatPutter = false; this.putter.removeFromParent(); }
    this.putter.position.set(0, 0, 0); this.putter.quaternion.identity(); this.putter.visible = true;
    this.putterRoot.rotation.set(-0.72, 0, 0); this.setPutterLen(this.putterLen);
    this.attachHands();
    this.needPlace = 4;
    this.refreshHud();
  }
  onXREnd() {
    this.mode = 'flat'; this.ui?.mode('flat');
    this.rig.position.set(0, 0, 0); this.rig.rotation.set(0, 0, 0);
    this.camera.position.set(0, 0, 0); this.camera.quaternion.identity();
    this.toastPanel.mesh.visible = false; this.cardPanel.mesh.visible = false;
    this.placeAtBall(true);
  }
  pulse(idx, intensity, ms) {
    const src = this.inputs?.[idx];
    const h = src?.gamepad?.hapticActuators?.[0];
    try { if (h?.pulse) h.pulse(intensity, ms); else src?.gamepad?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: intensity, weakMagnitude: intensity }); } catch { /* yok */ }
  }

  readXRInput(dt) {
    const session = this.renderer.xr.getSession(); if (!session) return;
    this.inputs = [null, null];
    const ph = this.o.lefty ? 'left' : 'right';
    for (const src of session.inputSources) {
      if (!src.gamepad) continue;
      const isPutter = src.handedness === ph;
      const idx = this.handOf.indexOf(src.handedness);
      if (idx >= 0) this.inputs[idx] = src;
      const gp = src.gamepad, b = gp.buttons, ax = gp.axes;
      const key = src.handedness;
      const prev = this.btnPrev[key] || [];
      const pressed = i => b[i] && b[i].pressed && !prev[i];
      const sx = ax[2] || 0, sy = ax[3] || 0;
      if (isPutter) {
        this.ghost = !!(b[0] && b[0].pressed);
        // dönüş
        if (Math.abs(sx) > 0.7 && this.snapReady) { this.snapTurn(sx > 0 ? -Math.PI / 6 : Math.PI / 6); this.snapReady = false; }
        if (Math.abs(sx) < 0.3) this.snapReady = true;
        if (Math.abs(sy) > 0.4 && Math.abs(sx) < 0.4) { this.setPutterLen(this.putterLen - sy * 0.35 * dt); this.putterDirty = 1; }
      } else {
        // yürüme
        if (Math.hypot(sx, sy) > 0.15) {
          const q = new THREE.Quaternion(); this.camera.getWorldQuaternion(q);
          const f = new THREE.Vector3(0, 0, -1).applyQuaternion(q); f.y = 0; f.normalize();
          const rgt = new THREE.Vector3(-f.z, 0, f.x);
          this.rig.position.addScaledVector(f, -sy * 1.6 * dt).addScaledVector(rgt, sx * 1.6 * dt);
        }
      }
      if (pressed(4)) { if (this.phase === 'end') this.newGame(); else this.placeAtBall(false); }
      if (pressed(5)) this.toggleCard();
      this.btnPrev[key] = b.map(x => x.pressed);
    }
    if (this.putterDirty && Math.abs(this.putterDirtyT = (this.putterDirtyT || 0) + dt) > 1) { store.set('zkmg_putter', this.putterLen); this.putterDirty = 0; this.putterDirtyT = 0; }
    for (const m of this.putterMats) { m.transparent = this.ghost; m.opacity = this.ghost ? 0.35 : 1; }
  }
  snapTurn(a) {
    this.prevHead = null; this.headHist.length = 0;
    const cp = new THREE.Vector3(); this.camera.getWorldPosition(cp);
    this.rig.position.sub(cp).applyAxisAngle(new THREE.Vector3(0, 1, 0), a).add(cp);
    this.rig.rotation.y += a;
  }

  // Sopa ile top teması (VR)
  putterPhysics(dt) {
    if (!this.putter.parent || this.putterIdx < 0) { this.headHist.length = 0; return; }
    const hg = this.hg; hg.updateMatrixWorld(); this.putter.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(hg.matrixWorld).invert();
    const heel = this.heelObj.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv);
    const toe = this.toeObj.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv);
    const ctr = heel.clone().add(toe).multiplyScalar(0.5);
    // yüz normali: root X ekseni
    const q = new THREE.Quaternion(); this.putterRoot.getWorldQuaternion(q);
    const hq = new THREE.Quaternion(); hg.getWorldQuaternion(hq);
    const faceN = new THREE.Vector3(1, 0, 0).applyQuaternion(q).applyQuaternion(hq.invert());
    const prev = this.prevHead;
    this.prevHead = { heel, toe, ctr };
    this.headHist.push({ ctr, dt }); if (this.headHist.length > 4) this.headHist.shift();
    if (!prev || this.cool > 0) return;
    // kabuğa dokunma
    const h = this.hole;
    if (h.shell && !this.shells.has(h.id) && Math.hypot(ctr.x - h.shell[0], ctr.z - h.shell[1]) < 0.07 && Math.abs(ctr.y - h.h(h.shell[0], h.shell[1])) < 0.08) this.collectShell(h);
    if (this.phase !== 'aim' || this.ghost || this.fade > 0.05) return;
    const p = this.curP; if (p.ball.state !== 'rest') return;
    const b3 = [p.ball.x, h.h(p.ball.x, p.ball.z) + P.BALL_R, p.ball.z];
    const f = P.putterContact(b3, prev.heel.toArray(), prev.toe.toArray(), heel.toArray(), toe.toArray(), HEAD.r);
    if (f < 0) return;
    // ortalama baş hızı
    const H = this.headHist; const a = H[0], z = H[H.length - 1];
    let T = 0; for (let i = 1; i < H.length; i++) T += H[i].dt;
    if (T <= 0) return;
    const v = z.ctr.clone().sub(a.ctr).divideScalar(T);
    const inst = ctr.clone().sub(prev.ctr).divideScalar(Math.max(dt, 1e-3));
    v.lerp(inst, 0.5);
    const toBall = new THREE.Vector3(b3[0] - ctr.x, 0, b3[2] - ctr.z);
    if (Math.hypot(v.x, v.z) < 0.12 || toBall.dot(new THREE.Vector3(v.x, 0, v.z)) < -0.001) return;
    const [vx, vz] = P.putterImpulse([v.x, v.y, v.z], [faceN.x, faceN.y, faceN.z]);
    this.cool = 0.5;
    this.strike(vx, vz);
    this.pulse(this.putterIdx, Math.min(1, 0.25 + Math.hypot(vx, vz) / 4), 45);
  }

  // ---------- ekran modu ----------
  bindFlatInput(el) {
    const F = this.flat;
    const down = () => { if (this.mode !== 'flat' || this.cardOpen) return; this.sound.init(); this.sound.ambience(this.o.preset); if (this.phase === 'aim' && this.curP.ball.state === 'rest') { F.charging = true; F.chargeT = 0; } };
    const up = () => { if (!F.charging) return; F.charging = false; this.flatShoot(); };
    el.addEventListener('pointerdown', e => {
      if (e.button === 2) { F.drag = e.clientX; el.setPointerCapture?.(e.pointerId); return; }
      if (e.button === 0) down();
    });
    el.addEventListener('pointermove', e => { if (F.drag != null) { this.flat.yaw -= (e.clientX - F.drag) * 0.006; F.drag = e.clientX; } });
    el.addEventListener('pointerup', e => { if (e.button === 2) { F.drag = null; return; } up(); });
    el.addEventListener('contextmenu', e => e.preventDefault());
    el.addEventListener('wheel', e => { F.dist = Math.max(0.8, Math.min(6, F.dist * (1 + Math.sign(e.deltaY) * 0.1))); e.preventDefault(); }, { passive: false });
    globalThis.addEventListener('keydown', e => {
      if (this.mode !== 'flat') return;
      if (e.code === 'Space') { if (!e.repeat) down(); e.preventDefault(); }
      else if (e.code === 'Tab') { this.toggleCard(); e.preventDefault(); }
      else if (e.code === 'KeyC') F.over = !F.over;
      else F.keys[e.code] = true;
    });
    globalThis.addEventListener('keyup', e => { if (e.code === 'Space') up(); F.keys[e.code] = false; });
    this.flatDown = down; this.flatUp = up;
  }
  flatShoot() {
    const F = this.flat, p = F.power;
    const speed = 0.25 + 5.0 * Math.pow(p, 1.6);
    const fx = -Math.sin(F.yaw), fz = -Math.cos(F.yaw);
    const [lx, lz] = toLocalDir(this.hole, fx, fz);
    F.swing = 0.12; F.pending = [lx * speed, lz * speed];
  }
  flatUpdate(dt) {
    const F = this.flat, k = F.keys;
    if (k.KeyA || k.ArrowLeft || F.leftHeld) F.yaw += 1.2 * dt;
    if (k.KeyD || k.ArrowRight || F.rightHeld) F.yaw -= 1.2 * dt;
    if (k.KeyW || k.ArrowUp) F.pitch = Math.min(1.3, F.pitch + dt);
    if (k.KeyS || k.ArrowDown) F.pitch = Math.max(0.12, F.pitch - dt);
    if (F.charging) { F.chargeT += dt; const c = (F.chargeT / 1.3) % 2; F.power = c < 1 ? c : 2 - c; }
    this.ui?.power(F.charging || F.swing > 0 ? F.power : 0);
    const p = this.curP, bw = this.ballWorld(p);
    F.target.lerp(bw, this.phase === 'rolling' ? 0.12 : 0.25);
    const fx = -Math.sin(F.yaw), fz = -Math.cos(F.yaw);
    let cpos;
    if (F.over) { const c = this.holeCenterWorld(); cpos = new THREE.Vector3(c.x - fx * 2, c.y + 9, c.z - fz * 2); this.camera.position.lerp(cpos, 0.08); this.camera.lookAt(c); }
    else {
      const d = F.dist;
      cpos = new THREE.Vector3(F.target.x - fx * d * Math.cos(F.pitch), F.target.y + d * Math.sin(F.pitch) + 0.15, F.target.z - fz * d * Math.cos(F.pitch));
      this.camera.position.lerp(cpos, 0.2);
      this.camera.lookAt(F.target.x + fx * 0.6, F.target.y + 0.05, F.target.z + fz * 0.6);
    }
    // ekranda sopa: topun arkasında sallanır
    const aiming = this.phase === 'aim' && p.ball.state === 'rest' && !F.over;
    if (aiming || F.swing > 0) {
      if (!this.flatPutter) { this.scene.add(this.putter); this.flatPutter = true; }
      const back = F.swing > 0 ? (F.swing / 0.12) * (0.05 + F.power * 0.3) : (F.charging ? 0.05 + F.power * 0.3 : 0.05);
      // sopa başı top arkasında, yüz normali nişan yönünde
      const right = new THREE.Vector3(-fz, 0, fx);
      const headPos = bw.clone().addScaledVector(new THREE.Vector3(fx, 0, fz), -(back + P.BALL_R + 0.018));
      headPos.y = bw.y - P.BALL_R + 0.014;
      const hand = headPos.clone().addScaledVector(right, -0.25).add(new THREE.Vector3(0, 0.82, 0));
      // putter grubunu el konumuna koy ve sapı başa yönelt
      this.putter.position.copy(hand);
      const shaftDir = headPos.clone().sub(hand).normalize();
      const m = new THREE.Matrix4();
      const zAxis = shaftDir.clone().negate(); // root -Z = sap yönü
      const xAxis = new THREE.Vector3(fx, 0, fz); // yüz normali
      const yAxis = new THREE.Vector3().crossVectors(zAxis, xAxis).normalize();
      xAxis.crossVectors(yAxis, zAxis).normalize();
      m.makeBasis(xAxis, yAxis, zAxis);
      this.putter.quaternion.setFromRotationMatrix(m);
      this.putterRoot.rotation.set(0, 0, 0);
      this.shaft.scale.z = hand.distanceTo(headPos); this.head.position.set(0, -0.043, -hand.distanceTo(headPos));
      this.putter.visible = true;
    } else if (this.flatPutter) this.putter.visible = false;
    if (F.swing > 0) {
      F.swing -= dt;
      if (F.swing <= 0) { F.swing = 0; if (F.pending) { this.strike(...F.pending); F.pending = null; } }
    }
    // nişan çizgisi
    if (aiming) {
      if (!this.aimLine.parent) this.scene.add(this.aimLine);
      const pa = this.aimLine.geometry.attributes.position, h = this.hole;
      const [lx, lz] = toLocalDir(h, fx, fz);
      for (let i = 0; i < 24; i++) {
        const s = 0.05 + i * 0.045, x = p.ball.x + lx * s, z = p.ball.z + lz * s;
        const [wx, wz] = toWorld(h, x, z); pa.setXYZ(i, wx, PLATEAU_Y + PAD_TOP + h.h(x, z) + 0.004, wz);
      }
      pa.needsUpdate = true; this.aimLine.computeLineDistances(); this.aimLine.visible = true;
    } else this.aimLine.visible = false;
  }

  // ---------- kare ----------
  frame(time, xrFrame) {
    const dt = Math.min(1 / 30, Math.max(0, (time - (this.last || time)) / 1000)); this.last = time;
    this.t += dt; this.gameT += dt;
    const t = this.t;
    this.sky.material.uniforms.uTime.value = t; this.sea.material.uniforms.uTime.value = t; this.wind.value = t;
    W.updateGulls(this.gulls, t);
    const sc = this.scenery.userData; sc.beam.rotation.y = t * 0.6;
    for (const b of sc.boats) { b.position.y = Math.sin(t * 0.8 + b.userData.phase) * 0.15; b.rotation.z = Math.sin(t * 0.6 + b.userData.phase) * 0.05; }
    const mats = sharedMaterials(); mats.waterTex.offset.set(t * 0.02, t * 0.013);
    for (const g of this.holes) animateHole(g, this.gameT);
    this.cool = Math.max(0, this.cool - dt);

    if (this.mode === 'vr') {
      if (this.needPlace > 0 && --this.needPlace === 0) this.placeAtBall(true);
      this.readXRInput(dt); this.putterPhysics(dt);
    }
    else this.flatUpdate(dt);

    // fizik: sıradaki oyuncunun topu (diğer toplar da hareketli bloklara karşı)
    const hole = this.hole, col = this.hg.userData.col;
    {
      const p = this.curP;
      P.stepBall(hole, col, p.ball, dt, this.gameT);
      if (p.ball.state === 'sink') {
        p.ball.sinkT += dt;
        if (p.ball.sinkT > 0.3) { p.ball.state = 'in'; p.mesh.visible = p.blob.visible = false; setTimeoutSafe(() => this.endStroke(true), 450); }
      }
      if (hole.shell && !this.shells.has(hole.id) && Math.hypot(p.ball.x - hole.shell[0], p.ball.z - hole.shell[1]) < 0.055) this.collectShell(hole);
      this.handleEvents(p);
    }
    // top görselleri
    for (const p of this.players) {
      const b = p.ball; if (!b) continue;
      let y = hole.h(b.x, b.z) + P.BALL_R;
      if (b.state === 'out') { b.outT = (b.outT || 0) + dt; y -= Math.min(0.5, 3 * b.outT * b.outT); }
      if (b.state === 'sink') { const cdx = hole.cup[0] - b.x, cdz = hole.cup[1] - b.z; b.x += cdx * Math.min(1, dt * 10); b.z += cdz * Math.min(1, dt * 10); y -= Math.min(0.075, b.sinkT * 0.3); }
      const pm = p.mesh;
      const dx = b.x - pm.position.x, dz = b.z - pm.position.z, d = Math.hypot(dx, dz);
      if (d > 1e-5 && d < 0.5) { const axis = new THREE.Vector3(dz, 0, -dx).normalize(); pm.rotateOnWorldAxis(axis, d / P.BALL_R); }
      pm.position.set(b.x, y, b.z);
      p.blob.position.set(b.x, hole.h(b.x, b.z) + 0.002, b.z);
      p.blob.visible = pm.visible && b.state !== 'sink';
    }
    // konfeti
    if (this.confetti && this.confetti.t > 0) {
      const C = this.confetti; C.t -= dt; const o = new THREE.Object3D();
      C.parts.forEach((q, i) => { q.v.y -= 4 * dt; q.v.multiplyScalar(0.985); q.p.addScaledVector(q.v, dt); q.r.x += dt * 8; q.r.y += dt * 5; o.position.copy(q.p); o.rotation.copy(q.r); o.updateMatrix(); C.mesh.setMatrixAt(i, o.matrix); });
      C.mesh.instanceMatrix.needsUpdate = true; if (C.t <= 0) C.mesh.visible = false;
    }
    // karartma
    if (this.fadeTarget > 0 || this.fade > 0) {
      const sp = 6 * dt;
      if (this.fadeTarget === 1) { this.fade = Math.min(1, this.fade + sp); if (this.fade >= 1) { this.fadeCb?.(); this.fadeCb = null; this.fadeTarget = 0; } }
      else this.fade = Math.max(0, this.fade - sp);
      this.fadeMesh.visible = this.fade > 0.001; this.fadeMesh.material.opacity = this.fade;
    }
    // mesaj ve skor kartı süreleri
    if (this.toastT > 0) { this.toastT -= dt; if (this.toastT <= 0) { this.toastPanel.mesh.visible = false; } }
    if (this.cardAuto > 0) {
      this.cardAuto -= dt;
      if (this.cardAuto <= 0 && this.phase === 'between') {
        this.closeCard();
        if (this.mode === 'vr') { this.phase = 'moving'; this.fadeTo(() => this.startHole(this.holeIdx + 1)); } else this.startHole(this.holeIdx + 1);
      }
    }

    // ses dinleyicisi
    if (this.sound.ctx) {
      const cp = new THREE.Vector3(), q = new THREE.Quaternion(); this.camera.getWorldPosition(cp); this.camera.getWorldQuaternion(q);
      this.sound.listener(cp, new THREE.Vector3(0, 0, -1).applyQuaternion(q), new THREE.Vector3(0, 1, 0).applyQuaternion(q));
    }
    // uzak delikleri gizle (çizim çağrısı tasarrufu)
    const cpw = new THREE.Vector3(); this.camera.getWorldPosition(cpw);
    for (const g of this.holes) g.visible = g === this.hg || Math.hypot(g.position.x - cpw.x, g.position.z - cpw.z) < 38;
    this.renderer.render(this.scene, this.camera);
  }
}

// Test ortamında da güvenli zamanlayıcı
function setTimeoutSafe(fn, ms) { return setTimeout(() => { try { fn(); } catch (e) { console.error(e); } }, ms); }
