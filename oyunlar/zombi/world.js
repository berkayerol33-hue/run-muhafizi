// Son Mevzi — sisli gece, terk edilmiş karayolu benzin istasyonu. Tümü kodla kurulur.
import * as THREE from './three.module.js';
import * as T from './tex.js';

const V3 = THREE.Vector3;
export const ZONE = { r: 3.4, inner: 2.95 };
export const GAPS = [-68, 0, 68].map(d => d * Math.PI / 180); // barikat açıları (ön = -Z)

function std(o) { return new THREE.MeshStandardMaterial(o); }
function mesh(geo, mat, x = 0, y = 0, z = 0, cast = true, recv = true) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = recv; return m; }
function rep(t, x, y) { const c = t.clone(); c.repeat.set(x, y); c.needsUpdate = true; return c; }
function repSet(set, x, y) { const o = {}; for (const k in set) o[k] = rep(set[k], x, y); return o; }

export function buildEnv(renderer) {
  // yansımalar için küçük, karanlık bir ortam sahnesi
  const es = new THREE.Scene();
  const sky = new THREE.Mesh(new THREE.SphereGeometry(50, 16, 8), new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: {}, vertexShader: 'varying vec3 v; void main(){ v=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'varying vec3 v; void main(){ float h=v.y; vec3 c=mix(vec3(0.05,0.06,0.08),vec3(0.015,0.02,0.04),clamp(h,0.,1.)); c=mix(c,vec3(0.02,0.018,0.015),clamp(-h*3.,0.,1.)); gl_FragColor=vec4(c,1.); }' }));
  es.add(sky);
  const lm = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.8, 2.5) });
  for (let i = 0; i < 6; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.1, 0.4), lm); b.position.set(-3 + (i % 3) * 3, 4.4, i < 3 ? -2 : 1.5); es.add(b); }
  const wm = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 1.0, 0.55) });
  const w = new THREE.Mesh(new THREE.BoxGeometry(10, 2, 0.2), wm); w.position.set(0, 1.6, 7); es.add(w);
  const pm = new THREE.PMREMGenerator(renderer); const rt = pm.fromScene(es, 0.03); pm.dispose();
  return rt.texture;
}

export function buildWorld(scene, opt = {}) {
  const perf = !!opt.perf;
  const W = { colliders: [], barricades: [], flick: [], lights: {}, updaters: [] };
  const addBox = (min, max, mat = 'metal') => W.colliders.push({ min: new V3(...min), max: new V3(...max), mat });
  // ---- dokular ----
  const asp = T.asphalt(1024), conc = T.concrete(512), concD = T.concrete(512, 0.75), wd = T.wood(512), wdD = T.wood(512, 0.7), bur = T.burlap(256), drt = T.dirt(512), rd = T.road(512);
  const rustR = T.rustMetal(512, [118, 28, 22]), rustB = T.rustMetal(512, [40, 66, 90]), rustW = T.rustMetal(512, [190, 186, 176]), rustG = T.rustMetal(512, [70, 78, 60]);

  // ---- gökyüzü (ay, yıldız, bulut) ----
  const skyMat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { t: { value: 0 } },
    vertexShader: 'varying vec3 v; void main(){ v=normalize(position); vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position=p.xyww; }',
    fragmentShader: `varying vec3 v; uniform float t;
      float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
      float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*n(p); p*=2.03; a*=.5; } return s; }
      void main(){
        float y=v.y; vec3 hor=vec3(0.075,0.085,0.1), top=vec3(0.008,0.012,0.028);
        vec3 c=mix(hor,top,smoothstep(0.,0.55,y));
        vec2 sp=v.xz/(y+0.25)*2.5;
        float cl=fbm(sp*0.6+vec2(t*0.004,0.)); c=mix(c,vec3(0.06,0.065,0.075),smoothstep(0.45,0.8,cl)*smoothstep(0.02,0.25,y)*0.8);
        float st=step(0.9975,h(floor(v.xz*vec2(420.)/(y+0.4))))*smoothstep(0.15,0.5,y)*(1.-smoothstep(0.4,0.7,cl));
        c+=vec3(st*0.7);
        vec3 md=normalize(vec3(-0.45,0.42,-0.78)); float m=dot(v,md);
        c+=vec3(0.85,0.88,0.95)*smoothstep(0.9993,0.9996,m)*(0.75+0.25*n(v.xy*90.));
        c+=vec3(0.12,0.14,0.2)*pow(max(m,0.),180.)*0.8;
        c=mix(c,vec3(0.05,0.055,0.065),smoothstep(0.08,-0.05,y));
        gl_FragColor=vec4(c,1.);
      }` });
  const skyM = new THREE.Mesh(new THREE.SphereGeometry(180, 32, 16), skyMat); skyM.frustumCulled = false; skyM.renderOrder = -1; scene.add(skyM);
  W.updaters.push(dt => { skyMat.uniforms.t.value += dt; });

  // ---- zemin ----
  const dirtM = std({ ...repSet(drt, 60, 60), roughness: 0.95, color: 0x8a8070 });
  const ground = mesh(new THREE.PlaneGeometry(400, 400), dirtM, 0, -0.02, 0, false, true); ground.rotation.x = -Math.PI / 2; scene.add(ground);
  const padM = std({ ...repSet(asp, 6, 5), roughness: 1, color: 0xffffff, envMapIntensity: 1.2 });
  const pad = mesh(new THREE.PlaneGeometry(40, 30), padM, 0, 0, 1, false, true); pad.rotation.x = -Math.PI / 2; scene.add(pad);
  const roadM = std({ ...repSet(rd, 25, 1), roughness: 1, color: 0xdddddd });
  const roadG = new THREE.PlaneGeometry(300, 10); const ruv = roadG.attributes.uv; for (let i = 0; i < ruv.count; i++) ruv.setXY(i, ruv.getY(i), ruv.getX(i)); // çizgiler yol boyunca
  const road = mesh(roadG, roadM, 0, 0.004, -19, false, true); road.rotation.x = -Math.PI / 2; road.material.map.repeat.set(1, 30); road.material.normalMap.repeat.set(1, 30); road.material.roughnessMap.repeat.set(1, 30); scene.add(road);
  // mevzinin beton zemini
  const slab = mesh(new THREE.CylinderGeometry(ZONE.r + 0.25, ZONE.r + 0.3, 0.06, 40), std({ ...repSet(conc, 3, 3), roughness: 0.9, color: 0x7a7770 }), 0, 0.01, 0, false, true); scene.add(slab);

  // ---- kum torbası mevzi halkası (tek çizim çağrısı) ----
  const bagGeo = new THREE.CapsuleGeometry(0.13, 0.28, 3, 8); bagGeo.rotateZ(Math.PI / 2); bagGeo.scale(1, 0.62, 1.05);
  const bagMat = std({ ...repSet(bur, 1, 1), roughness: 0.97, color: 0xb8aa88 });
  const bags = []; const gapHalf = 0.62 / ZONE.r + 0.02;
  for (let layer = 0; layer < 6; layer++) {
    const n = Math.round(2 * Math.PI * ZONE.r / 0.5), off = layer % 2 ? 0.5 / n * Math.PI : 0;
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2 + off - Math.PI; let skip = false;
      for (const g of GAPS) { let d = a - g; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; if (Math.abs(d) < gapHalf + 0.05) skip = true; }
      if (skip) continue;
      const r = ZONE.r + (layer % 2) * 0.03 - layer * 0.025;
      bags.push([Math.sin(a) * r, 0.09 + layer * 0.155, -Math.cos(a) * r, a]);
    }
  }
  const bagI = new THREE.InstancedMesh(bagGeo, bagMat, bags.length); const dm = new THREE.Object3D();
  bags.forEach((b, i) => { dm.position.set(b[0], b[1], b[2]); dm.rotation.set((Math.random() - 0.5) * 0.12, -b[3] + (Math.random() - 0.5) * 0.15, (Math.random() - 0.5) * 0.08); const s = 0.93 + Math.random() * 0.14; dm.scale.set(s, 1, s); dm.updateMatrix(); bagI.setMatrixAt(i, dm.matrix); });
  bagI.castShadow = false; bagI.receiveShadow = true; scene.add(bagI);
  W.bagTopY = 0.09 + 5 * 0.155 + 0.1;

  // ---- barikatlar ----
  const plankMat = std({ ...repSet(wdD, 1, 0.25), roughness: 0.85, color: 0xc8b8a0 });
  const postMat = std({ ...repSet(wd, 0.3, 1), roughness: 0.9, color: 0x9a8064 });
  GAPS.forEach((ang, gi) => {
    const dir = new V3(Math.sin(ang), 0, -Math.cos(ang)), c = dir.clone().multiplyScalar(ZONE.r);
    const grp = new THREE.Group(); grp.position.copy(c); grp.rotation.y = -ang; scene.add(grp);
    for (const s of [-1, 1]) { const p = mesh(new THREE.BoxGeometry(0.12, 1.55, 0.12), postMat, s * 0.72, 0.775, 0); grp.add(p); }
    const planks = [];
    for (let k = 0; k < 6; k++) {
      const pm = mesh(new THREE.BoxGeometry(1.55, 0.15, 0.035), plankMat, 0, 0, 0, false, true);
      const rest = { y: 0.28 + k * 0.2, rz: (k % 2 ? 1 : -1) * (0.06 + Math.random() * 0.1), z: -0.08 - (k % 2) * 0.02 };
      pm.position.set(0, rest.y, rest.z); pm.rotation.z = rest.rz;
      // çiviler
      for (const s of [-1, 1]) { const nl = mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.01, 6), std({ color: 0x555555, metalness: 0.9, roughness: 0.4 }), s * 0.7, 0, -0.02, false, false); nl.rotation.x = Math.PI / 2; pm.add(nl); }
      grp.add(pm); planks.push({ mesh: pm, rest, on: true, fly: null });
    }
    const world = grp.matrixWorld; grp.updateMatrixWorld(true);
    W.barricades.push({ i: gi, ang, dir, center: c, group: grp, planks, outside: c.clone().addScaledVector(dir, 0.75), inside: c.clone().addScaledVector(dir, -0.7), queue: [] });
  });

  // ---- sundurma (kanopi) ----
  const roofM = std({ ...repSet(rustW, 4, 3), roughness: 0.7, metalness: 0.4, color: 0xd8d8d4 });
  const roof = mesh(new THREE.BoxGeometry(15, 0.55, 12), roofM, 0, 4.75, -0.6, false, true); scene.add(roof);
  const under = mesh(new THREE.PlaneGeometry(14.6, 11.6), std({ color: 0x3a3a38, roughness: 0.9 }), 0, 4.47, -0.6, false, false); under.rotation.x = Math.PI / 2; scene.add(under);
  addBox([-7.5, 4.45, -6.6], [7.5, 5.1, 5.4], 'metal');
  // kenar şeridi + tabela
  const bandT = T.signTex(2048, 128, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#b3271d'); gr.addColorStop(1, '#7c1610'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = '#f3ede2'; g.fillRect(0, h * 0.78, w, h * 0.08);
    g.font = '900 78px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff6ea';
    g.fillText('YOLCU  PETROL', w * 0.5, h * 0.42);
    g.fillStyle = 'rgba(0,0,0,0.35)'; for (let i = 0; i < 40; i++) g.fillRect(Math.random() * w, Math.random() * h, 20 + Math.random() * 80, 2 + Math.random() * 6);
  });
  const bandM = std({ map: bandT, emissive: 0xffffff, emissiveMap: bandT, emissiveIntensity: 0.25, roughness: 0.6 });
  const band = mesh(new THREE.BoxGeometry(15.05, 0.6, 0.02), bandM, 0, 4.75, -6.61, false, false); scene.add(band); W.flick.push({ m: bandM, base: 0.25 });
  const band2 = band.clone(); band2.position.z = 5.41; band2.rotation.y = Math.PI; scene.add(band2);
  // ışık panelleri
  const panelM = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xfff1dc, emissiveIntensity: 2.2 });
  for (let i = 0; i < 6; i++) { const p = mesh(new THREE.BoxGeometry(1.6, 0.04, 0.35), panelM, -4 + (i % 3) * 4, 4.45, i < 3 ? -3.4 : 1.6, false, false); scene.add(p); }
  W.panelM = panelM;
  // kolonlar
  const colM = std({ ...repSet(rustW, 1, 3), roughness: 0.6, metalness: 0.5, color: 0xdedcd6 });
  for (const x of [-5.6, 5.6]) for (const z of [-4.6, 2.6]) {
    scene.add(mesh(new THREE.BoxGeometry(0.42, 4.5, 0.42), colM, x, 2.25, z));
    scene.add(mesh(new THREE.BoxGeometry(0.44, 0.8, 0.44), std({ color: 0xb3271d, roughness: 0.6 }), x, 0.4, z));
    addBox([x - 0.21, 0, z - 0.21], [x + 0.21, 4.5, z + 0.21]);
  }
  // pompa adaları
  const islM = std({ ...repSet(conc, 1, 2), color: 0xc8c4bc, roughness: 0.9 });
  const pumpBody = std({ ...repSet(rustW, 1, 1), color: 0xe9e6df, roughness: 0.55, metalness: 0.3 });
  const pumpRed = std({ ...repSet(rustR, 1, 1), roughness: 0.55, metalness: 0.3 });
  const screenT = T.signTex(128, 64, (g, w, h) => { g.fillStyle = '#0a1a10'; g.fillRect(0, 0, w, h); g.fillStyle = '#3f6'; g.font = '700 22px monospace'; g.fillText('0.000', 10, 28); g.fillStyle = '#1a3'; g.fillText('--,--', 10, 54); });
  const screenM = std({ color: 0x000000, emissive: 0xffffff, emissiveMap: screenT, emissiveIntensity: 0.7 });
  const hoseM = std({ color: 0x111111, roughness: 0.6 });
  for (const x of [-5.6, 5.6]) {
    scene.add(mesh(new THREE.BoxGeometry(1.1, 0.22, 6.4), islM, x, 0.11, -1.0));
    addBox([x - 0.55, 0, -4.2], [x + 0.55, 0.22, 2.2], 'conc');
    for (const z of [-2.4, 0.4]) {
      const p = new THREE.Group(); p.position.set(x, 0.22, z); scene.add(p);
      p.add(mesh(new THREE.BoxGeometry(0.6, 1.6, 0.9), pumpBody, 0, 0.8, 0)); p.add(mesh(new THREE.BoxGeometry(0.64, 0.35, 0.94), pumpRed, 0, 1.75, 0));
      for (const s of [-1, 1]) { const sc = mesh(new THREE.PlaneGeometry(0.4, 0.22), screenM, s * 0.305, 1.3, 0, false, false); sc.rotation.y = s * Math.PI / 2; p.add(sc); }
      const hose = mesh(new THREE.TorusGeometry(0.3, 0.018, 6, 16, Math.PI * 1.2), hoseM, (x > 0 ? -1 : 1) * 0.33, 0.6, 0.2); hose.rotation.y = Math.PI / 2; p.add(hose);
      addBox([x - 0.32, 0.2, z - 0.47], [x + 0.32, 2.1, z + 0.47]);
    }
  }

  // ---- market binası (arka) ----
  const wallM = std({ ...repSet(concD, 4, 1.5), roughness: 0.92, color: 0xaaa49a });
  const shop = new THREE.Group(); shop.position.set(0, 0, 9.5); scene.add(shop);
  shop.add(mesh(new THREE.BoxGeometry(16, 3.8, 6), wallM, 0, 1.9, 0));
  addBox([-8, 0, 6.5], [8, 3.8, 12.5], 'conc');
  const winT = T.signTex(512, 256, (g, w, h) => { // içi loş market rafları
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#5a4a2c'); gr.addColorStop(1, '#2a2116'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 5; i++) { const x = 30 + i * 100; g.fillStyle = '#1c160e'; g.fillRect(x, 60, 70, 190); for (let s = 0; s < 5; s++) { g.fillStyle = '#3b2f1c'; g.fillRect(x, 80 + s * 34, 70, 4); for (let k = 0; k < 6; k++) { g.fillStyle = `hsl(${Math.random() * 360},35%,${20 + Math.random() * 20}%)`; g.fillRect(x + 3 + k * 11, 62 + s * 34, 9, 16); } } }
    g.fillStyle = 'rgba(255,240,200,0.12)'; g.fillRect(0, 0, w, 30);
    g.strokeStyle = 'rgba(255,255,255,0.25)'; g.lineWidth = 2; for (let i = 0; i < 6; i++) { g.beginPath(); const x = Math.random() * w, y = Math.random() * h; g.moveTo(x, y); for (let k = 0; k < 5; k++) g.lineTo(x + (Math.random() - 0.5) * 120, y + (Math.random() - 0.5) * 90); g.stroke(); } // çatlak cam
  });
  const winM = std({ map: winT, emissive: 0xffffff, emissiveMap: winT, emissiveIntensity: 0.55, roughness: 0.15, metalness: 0.2 });
  for (const x of [-5, 5]) { const wnd = mesh(new THREE.PlaneGeometry(4.5, 2.1), winM, x, 1.55, -3.02, false, false); wnd.rotation.y = Math.PI; shop.add(wnd); shop.add(mesh(new THREE.BoxGeometry(4.7, 0.1, 0.12), std({ color: 0x333333 }), x, 0.45, -3.02)); }
  W.flick.push({ m: winM, base: 0.55 });
  shop.add(mesh(new THREE.BoxGeometry(1.8, 2.4, 0.1), std({ color: 0x1b1d20, roughness: 0.3, metalness: 0.6 }), 0, 1.2, -3.01));
  const mT = T.signTex(1024, 192, (g, w, h) => { g.fillStyle = '#101418'; g.fillRect(0, 0, w, h); g.font = '900 120px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const s = 'MARKET 24'; let x = w / 2 - g.measureText(s).width / 2; g.textAlign = 'left';
    for (const ch of s) { g.fillStyle = ch === 'K' || ch === '4' ? '#3a2a20' : '#ffcf7a'; g.fillText(ch, x, h / 2 + 6); x += g.measureText(ch).width; } });
  const mM = std({ map: mT, emissive: 0xffffff, emissiveMap: mT, emissiveIntensity: 0.9 });
  const ms = mesh(new THREE.PlaneGeometry(6, 1.1), mM, 0, 3.25, -3.04, false, false); ms.rotation.y = Math.PI; shop.add(ms); W.flick.push({ m: mM, base: 0.9 });

  // ---- tezgâh (mağaza) ----
  const bench = new THREE.Group(); bench.position.set(0, 0, 2.45); scene.add(bench);
  const topM = std({ ...repSet(wd, 1, 0.5), roughness: 0.75, color: 0xb59a7a });
  bench.add(mesh(new THREE.BoxGeometry(1.5, 0.06, 0.62), topM, 0, 0.9, 0));
  for (const x of [-0.7, 0.7]) for (const z of [-0.26, 0.26]) bench.add(mesh(new THREE.BoxGeometry(0.06, 0.9, 0.06), postMat, x, 0.45, z));
  const crate = std({ color: 0x4a5236, roughness: 0.8 });
  bench.add(mesh(new THREE.BoxGeometry(0.38, 0.2, 0.25), crate, -0.48, 1.03, 0.05)); bench.add(mesh(new THREE.BoxGeometry(0.3, 0.16, 0.22), crate, 0.5, 1.01, 0.08));
  bench.add(mesh(new THREE.BoxGeometry(0.06, 1.0, 0.06), postMat, -0.66, 1.4, 0.27)); bench.add(mesh(new THREE.BoxGeometry(0.06, 1.0, 0.06), postMat, 0.66, 1.4, 0.27));
  W.bench = { group: bench, panelPos: new V3(0, 1.62, 2.72) };
  addBox([-0.75, 0, 2.14], [0.75, 0.93, 2.76], 'wood');

  // ---- arabalar ----
  function car(x, z, ry, mat, opts = {}) {
    const c = new THREE.Group(); c.position.set(x, 0, z); c.rotation.y = ry; if (opts.tilt) c.rotation.z = opts.tilt; scene.add(c);
    const b = mesh(new THREE.BoxGeometry(1.8, 0.62, 4.3), mat, 0, 0.62, 0); c.add(b);
    const cab = mesh(new THREE.BoxGeometry(1.6, 0.52, 2.1), mat, 0, 1.18, 0.2); c.add(cab);
    const gl = std({ color: 0x0b0d10, roughness: 0.05, metalness: 0.9 }); c.add(mesh(new THREE.BoxGeometry(1.62, 0.42, 1.6), gl, 0, 1.2, 0.2));
    c.add(mesh(new THREE.BoxGeometry(1.4, 0.4, 0.04), gl, 0, 1.15, -0.86, false));
    const tire = std({ color: 0x151515, roughness: 0.9 });
    for (const sx of [-0.85, 0.85]) for (const sz of [-1.35, 1.35]) { const w = mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.24, 14), tire, sx, 0.33, sz); w.rotation.z = Math.PI / 2; c.add(w); }
    const lm = std({ color: 0x332211, emissive: opts.light ? 0xffd7a0 : 0x000000, emissiveIntensity: 1.5 });
    for (const sx of [-0.62, 0.62]) c.add(mesh(new THREE.BoxGeometry(0.3, 0.12, 0.03), lm, sx, 0.75, -2.16, false));
    if (opts.door) { const d = mesh(new THREE.BoxGeometry(0.06, 0.75, 1.1), mat, 1.3, 0.85, -0.05); d.rotation.y = -0.9; c.add(d); }
    c.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(b); bb.expandByObject(cab); W.colliders.push({ min: bb.min.clone(), max: bb.max.clone(), mat: 'metal' });
    return c;
  }
  const carR = std({ ...repSet(rustR, 2, 2), roughness: 0.5, metalness: 0.5 });
  const carB = std({ ...repSet(rustB, 2, 2), roughness: 0.5, metalness: 0.5 });
  const carG = std({ ...repSet(rustG, 2, 2), roughness: 0.6, metalness: 0.4 });
  car(-9.5, -16.5, 1.2, carR, { light: true });
  car(10.5, -7.5, -0.35, carB, { door: true });
  car(-10, 3.5, 0.15, carG, { door: true });
  car(14, -19.5, Math.PI / 2 + 0.05, carG);

  // ---- varil, lastik, koni ----
  const barM = std({ ...repSet(rustB, 1, 1), roughness: 0.6, metalness: 0.5 });
  const barM2 = std({ ...repSet(rustR, 1, 1), roughness: 0.6, metalness: 0.5 });
  [[4.2, 3.6], [4.7, 4.0], [-4.4, 4.4], [7.2, -3.2], [-7.6, -5.4]].forEach(([x, z], i) => { scene.add(mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.9, 14), i % 2 ? barM : barM2, x, 0.45, z)); addBox([x - 0.3, 0, z - 0.3], [x + 0.3, 0.9, z + 0.3]); });
  const tireM = std({ color: 0x141414, roughness: 0.9 });
  [[-4.6, 3.6, 0.1], [-4.65, 3.65, 0.3], [6.4, 4.4, 0]].forEach(([x, z, y]) => { const t = mesh(new THREE.TorusGeometry(0.32, 0.12, 8, 16), tireM, x, 0.12 + y, z); t.rotation.x = Math.PI / 2; scene.add(t); });
  const coneM = std({ color: 0xff5a1a, roughness: 0.6 });
  [[-2.5, -8.5], [1.2, -9.4], [3.5, -8.2]].forEach(([x, z], i) => { const cn = mesh(new THREE.ConeGeometry(0.16, 0.5, 12), coneM, x, 0.25, z); if (i === 1) { cn.rotation.z = Math.PI / 2; cn.position.y = 0.16; } scene.add(cn); });

  // ---- sokak lambaları ----
  const poleM = std({ color: 0x5a5c60, roughness: 0.5, metalness: 0.7 });
  const lampM = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xffc98a, emissiveIntensity: 3 });
  [[-16, -13.5], [16, -13.5], [0, -24.5]].forEach(([x, z], i) => {
    scene.add(mesh(new THREE.CylinderGeometry(0.07, 0.1, 7, 8), poleM, x, 3.5, z));
    scene.add(mesh(new THREE.BoxGeometry(0.1, 0.1, 1.6), poleM, x, 6.95, z - (i === 2 ? -0.7 : 0.7)));
    const lamp = mesh(new THREE.BoxGeometry(0.3, 0.1, 0.5), i === 1 ? lampM.clone() : lampM, x, 6.88, z - (i === 2 ? -1.4 : 1.4), false, false); scene.add(lamp);
    if (i === 1) { lamp.material.emissiveIntensity = 0.1; W.deadLamp = lamp.material; }
  });

  // ---- tel çit ----
  const fenceT = T.signTex(256, 256, (g, w, h) => { g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(150,150,145,0.9)'; g.lineWidth = 3; for (let i = -h; i < w + h; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.stroke(); g.beginPath(); g.moveTo(i + h, 0); g.lineTo(i, h); g.stroke(); } });
  fenceT.wrapS = fenceT.wrapT = THREE.RepeatWrapping;
  const fenceM = std({ map: fenceT, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.6, metalness: 0.6, transparent: false });
  for (const s of [-1, 1]) {
    const f = mesh(new THREE.PlaneGeometry(24, 2), fenceM, s * 17, 1, 0, false, false); f.rotation.y = Math.PI / 2; f.material = fenceM.clone(); f.material.map = fenceT.clone(); f.material.map.repeat.set(12, 1); f.material.map.needsUpdate = true; scene.add(f);
    for (let k = 0; k < 7; k++) scene.add(mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.1, 6), poleM, s * 17, 1.05, -12 + k * 4));
  }

  // ---- kuru otlar (tek instanced çizim) ----
  const gT = T.grassCard();
  const gM = new THREE.MeshStandardMaterial({ map: gT, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 1, color: 0x9a9070 });
  const gG = new THREE.PlaneGeometry(1.2, 0.7); gG.translate(0, 0.35, 0);
  const gN = perf ? 600 : 1500, grass = new THREE.InstancedMesh(gG, gM, gN); let gi = 0;
  while (gi < gN) {
    const x = (Math.random() - 0.5) * 120, z = (Math.random() - 0.5) * 120;
    if (Math.abs(x) < 21 && z > -14 && z < 16) continue; if (z > -24.5 && z < -13.5) continue;
    dm.position.set(x, 0, z); dm.rotation.set(0, Math.random() * Math.PI, 0); const s = 0.6 + Math.random() * 0.9; dm.scale.set(s, s * (0.7 + Math.random() * 0.6), s); dm.updateMatrix();
    grass.setMatrixAt(gi++, dm.matrix);
  }
  scene.add(grass);

  // ---- ölü ağaç silüetleri ----
  const tParts = [];
  const trunk = new THREE.CylinderGeometry(0.12, 0.3, 7, 6); trunk.translate(0, 3.5, 0); tParts.push(trunk);
  for (let i = 0; i < 6; i++) { const br = new THREE.CylinderGeometry(0.03, 0.09, 2.6, 4); br.translate(0, 1.3, 0); br.rotateZ(0.6 + Math.random() * 0.5); br.rotateY(i * 1.1); br.translate(0, 3 + i * 0.6, 0); tParts.push(br); }
  const treeG = mergeSimple(tParts);
  const treeM = std({ color: 0x1a1612, roughness: 1 });
  const trees = new THREE.InstancedMesh(treeG, treeM, 46);
  for (let i = 0; i < 46; i++) { const a = Math.random() * Math.PI * 2, d = 38 + Math.random() * 40; dm.position.set(Math.cos(a) * d, 0, Math.sin(a) * d); dm.rotation.set(0, Math.random() * 6, (Math.random() - 0.5) * 0.15); const s = 0.8 + Math.random() * 0.8; dm.scale.set(s, s, s); dm.updateMatrix(); trees.setMatrixAt(i, dm.matrix); }
  scene.add(trees);

  // ---- ışıklar ----
  const hemi = new THREE.HemisphereLight(0x3c4a66, 0x1c160e, 0.9); scene.add(hemi);
  const moon = new THREE.DirectionalLight(0x9db0e0, 0.55); moon.position.set(-25, 30, -40); scene.add(moon);
  const spot = new THREE.SpotLight(0xffe7c4, 70, 22, 1.1, 0.65, 1.2); spot.position.set(0, 4.35, -0.6); spot.target.position.set(0, 0, -1.2);
  scene.add(spot, spot.target);
  if (!perf) { spot.castShadow = true; spot.shadow.mapSize.set(1024, 1024); spot.shadow.camera.near = 0.5; spot.shadow.camera.far = 14; spot.shadow.bias = -0.0008; spot.shadow.normalBias = 0.02; }
  const shopL = new THREE.PointLight(0xffb866, perf ? 0 : 6, 10, 1.4); shopL.position.set(0, 2.0, 5.6); if (!perf) scene.add(shopL);
  W.lights = { hemi, moon, spot, shopL };
  W.spotBase = 70;

  // titreme
  let ft = 4 + Math.random() * 6, fseq = 0;
  W.updaters.push(dt => {
    ft -= dt;
    if (ft < 0 && fseq <= 0) { fseq = 0.4 + Math.random() * 1.2; ft = 7 + Math.random() * 14; }
    let k = 1;
    if (fseq > 0) { fseq -= dt; k = Math.random() < 0.45 ? 0.15 : 1; }
    spot.intensity = W.spotBase * k; panelM.emissiveIntensity = 2.2 * k;
    if (W.deadLamp) W.deadLamp.emissiveIntensity = Math.random() < 0.03 ? 2.5 : 0.08;
  });
  // Işıktan yüksek nesneler gölge haritasında ters izdüşümle zemine kama gibi düşer: onlar gölge vermesin
  scene.updateMatrixWorld(true); const _bb = new THREE.Box3();
  scene.traverse(o => { if (o.isMesh && o.castShadow && !o.isInstancedMesh && !o.isSkinnedMesh) { _bb.setFromObject(o); if (_bb.max.y > 3.9) o.castShadow = false; } });
  return W;
}

function mergeSimple(geos) {
  let nv = 0, ni = 0; const gs = geos.map(g => g.index ? g : g); for (const g of gs) { nv += g.attributes.position.count; ni += g.index.count; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), idx = new Uint32Array(ni); let vo = 0, io = 0;
  for (const g of gs) { pos.set(g.attributes.position.array, vo * 3); nor.set(g.attributes.normal.array, vo * 3); for (let i = 0; i < g.index.count; i++) idx[io + i] = g.index.array[i] + vo; vo += g.attributes.position.count; io += g.index.count; }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); out.setIndex(new THREE.BufferAttribute(idx, 1)); return out;
}
