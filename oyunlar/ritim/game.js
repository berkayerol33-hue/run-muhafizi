// Kristal Nabız — Meta Quest 3 için WebXR ritim oyunu (three.js r170)
import * as THREE from 'three';
import { SONGS, compose, renderSong } from './music.js';
import { makeChart, DIRS, DIFFS, D_ANY } from './chart.js';

const $ = id => document.getElementById(id);
const Q = new URLSearchParams(location.search);
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
};
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;

// ---------------- Sabitler ----------------
const COL = [new THREE.Color('#ffa03a'), new THREE.Color('#33d4ff')]; // sol amber, sağ camgöbeği
const COL_ANY = new THREE.Color('#d8c8ff');
const HITZ = -0.95;          // kristalin zamanında bulunduğu derinlik
const AHEAD = 2.0;           // kaç saniye önceden görünür
const LANE = 0.48, ROWH = 0.44;
const BLADE_LEN = 1.0;
let rowBase = 0.82;
const laneX = c => (c - 1.5) * LANE;
const rowY = r => rowBase + r * ROWH;

// ---------------- Görüntüleyici ----------------
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
try { renderer.xr.setFoveation(0.6); } catch (e) {}
$('stage').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x1a0f3a, 40, 260);
const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.05, 900);
camera.position.set(0, 1.6, 0.25);
camera.rotation.x = -0.1;
scene.add(camera);

// ---------------- Gökyüzü ve deniz ----------------
const SKY_GLSL = `
uniform float uTime; uniform float uBeat; uniform float uEnergy; uniform float uRez; uniform float uStars;
float h31(vec3 p){ p=fract(p*0.3183099+0.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
vec3 skyBase(vec3 d){
  float y = d.y;
  vec3 top = vec3(0.010,0.012,0.055);
  vec3 mid = vec3(0.070,0.030,0.170);
  float toward = pow(max(0.0, -d.z*0.5+0.5), 2.5);
  vec3 hor = mix(vec3(0.20,0.06,0.28), vec3(0.85,0.26,0.34), toward);
  vec3 c = mix(mid, top, smoothstep(0.0, 0.55, max(y,0.0)));
  c = mix(c, hor, exp(-max(y,0.0)*8.0));
  float g = max(0.0, dot(d, normalize(vec3(0.0,0.015,-1.0))));
  c += vec3(1.0,0.5,0.32)*pow(g,60.0)*0.9 + vec3(0.9,0.28,0.45)*pow(g,7.0)*0.18;
  vec3 md = normalize(vec3(-0.42,0.40,-0.81));
  float m = dot(d, md);
  c += vec3(1.0,0.97,0.9)*smoothstep(0.99955,0.99975,m)*2.2 + vec3(0.45,0.55,0.95)*pow(max(m,0.0),250.0)*0.35 + vec3(0.3,0.35,0.7)*pow(max(m,0.0),18.0)*0.05;
  return c;
}
vec3 aurora(vec3 d){
  float y = d.y; if (y < 0.03) return vec3(0.0);
  float az = atan(d.x, -d.z);
  float band = 0.5+0.5*sin(az*3.0 + 2.2*sin(az*1.7 + uTime*0.07) + uTime*0.11);
  float curtain = pow(band, 4.0) * (0.55 + 0.45*sin(az*55.0 + sin(az*9.0+uTime*0.4)*3.0));
  float hgt = smoothstep(0.05, 0.22, y) * smoothstep(0.75, 0.25, y);
  vec3 col = mix(vec3(0.10,0.95,0.70), vec3(0.55,0.25,1.0), smoothstep(0.15, 0.5, y));
  float k = 0.32 + 0.45*uEnergy + 0.35*uBeat*uEnergy + 0.9*uRez;
  return col * curtain * hgt * k;
}`;
const skyMat = new THREE.ShaderMaterial({
  uniforms: { uTime: { value: 0 }, uBeat: { value: 0 }, uEnergy: { value: 0.3 }, uRez: { value: 0 }, uStars: { value: 1 } },
  vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); vec4 p = modelViewMatrix*vec4(position,1.0); gl_Position = projectionMatrix*p; gl_Position.z = gl_Position.w*0.99999; }`,
  fragmentShader: SKY_GLSL + `
varying vec3 vD;
void main(){
  vec3 d = normalize(vD);
  vec3 c = skyBase(d) + aurora(d);
  if (uStars > 0.5 && d.y > 0.02) {
    vec3 p = d*420.0; vec3 cell = floor(p); float r = h31(cell);
    float s = smoothstep(0.9955, 1.0, r);
    float tw = 0.6+0.4*sin(uTime*(1.5+r*4.0)+r*40.0);
    float dd = length(fract(p)-0.5);
    c += vec3(0.85,0.9,1.0) * s * tw * smoothstep(0.5,0.0,dd) * 1.6 * smoothstep(0.02,0.2,d.y);
  }
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  side: THREE.BackSide, depthWrite: false, fog: false,
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(600, 48, 24), skyMat);
sky.frustumCulled = false; sky.renderOrder = -10;
scene.add(sky);

const waterMat = new THREE.ShaderMaterial({
  uniforms: {
    uTime: { value: 0 }, uBeat: { value: 0 }, uEnergy: { value: 0.3 }, uRez: { value: 0 }, uStars: { value: 0 },
    uCam: { value: new THREE.Vector3() }, uL: { value: COL[0].clone() }, uR: { value: COL[1].clone() },
  },
  vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
  fragmentShader: SKY_GLSL + `
varying vec3 vW; uniform vec3 uCam; uniform vec3 uL; uniform vec3 uR;
void main(){
  vec2 p = vW.xz; float t = uTime;
  vec2 g = vec2(0.0);
  g += 0.050*vec2(0.8,0.6)*cos(dot(p,vec2(0.8,0.6))*0.9 + t*1.1);
  g += 0.040*vec2(-0.5,0.85)*cos(dot(p,vec2(-0.5,0.85))*1.4 + t*1.5);
  g += 0.022*vec2(0.95,-0.3)*cos(dot(p,vec2(0.95,-0.3))*3.1 + t*2.3);
  g += 0.014*vec2(0.2,1.0)*cos(dot(p,vec2(0.2,1.0))*5.7 + t*3.1);
  float dist = length(vW - uCam);
  g /= (1.0 + dist*0.02);
  vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
  vec3 v = normalize(vW - uCam);
  vec3 r = reflect(v, n); r.y = abs(r.y) + 0.01;
  vec3 refl = skyBase(normalize(r)) + aurora(normalize(r))*0.8;
  float fres = 0.03 + 0.97*pow(1.0 - max(dot(-v, n), 0.0), 5.0);
  vec3 deep = vec3(0.004,0.008,0.025);
  vec3 c = mix(deep, refl, fres);
  // pist ışıklarının sudaki yansıma izi
  float ax = abs(vW.x);
  float rip = 0.55 + 0.45*sin(vW.z*1.7 + n.x*30.0 + t*2.0);
  float lane = exp(-pow(ax-1.4,2.0)*1.2) * smoothstep(-260.0,-6.0,vW.z) * smoothstep(2.0,-4.0,vW.z);
  vec3 lc = vW.x < 0.0 ? uL : uR;
  c += lc * lane * rip * (0.10 + 0.25*uBeat*uEnergy + 0.25*uRez) * fres * 3.0;
  float fogk = smoothstep(80.0, 420.0, dist);
  vec3 hz = skyBase(normalize(vec3(v.x, 0.0, v.z)));
  c = mix(c, hz, fogk);
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  fog: false,
});
const water = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400, 1, 1), waterMat);
water.rotation.x = -Math.PI / 2; water.position.y = -0.6;
scene.add(water);

// Uzak dağlar
function mountains(radius, hMin, hMax, seed, cBot, cTop, frontLow) {
  const segs = 160, pos = [], col = [];
  let s = seed;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const hs = [];
  for (let i = 0; i <= segs; i++) {
    const a = i / segs * Math.PI * 2;
    let h = 0, amp = 1, f = 1;
    for (let o = 0; o < 4; o++) { h += amp * (0.5 + 0.5 * Math.sin(a * 3 * f + seed * (o + 1) + Math.sin(a * 7 * f + o) * 0.8)); amp *= 0.5; f *= 2.1; }
    h = hMin + (hMax - hMin) * (h / 1.9) * (0.75 + 0.5 * rnd());
    const front = Math.max(0, Math.cos(a)); // a=0 → -z yönü
    h *= 1 - front * frontLow;
    hs.push(h);
  }
  hs[segs] = hs[0];
  const cb = new THREE.Color(cBot), ct = new THREE.Color(cTop);
  for (let i = 0; i < segs; i++) {
    const a0 = i / segs * Math.PI * 2, a1 = (i + 1) / segs * Math.PI * 2;
    const p = (a, y) => [Math.sin(a) * radius, y, -Math.cos(a) * radius];
    const v = [p(a0, -1), p(a1, -1), p(a1, hs[i + 1]), p(a0, -1), p(a1, hs[i + 1]), p(a0, hs[i])];
    const cs = [cb, cb, ct, cb, ct, ct];
    v.forEach((q, k) => { pos.push(...q); col.push(cs[k].r, cs[k].g, cs[k].b); });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide }));
}
scene.add(mountains(420, 18, 70, 7, '#3a1840', '#0c0820', 0.75));
scene.add(mountains(300, 8, 34, 3, '#24103a', '#05040f', 0.9));

// Ortam haritası (yansımalar için gökyüzünden)
const pmrem = new THREE.PMREMGenerator(renderer);
{
  const envScene = new THREE.Scene();
  const envSky = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), skyMat.clone());
  envSky.material.uniforms.uStars.value = 0; envSky.material.uniforms.uEnergy.value = 0.7;
  envScene.add(envSky);
  // pistin renkli şeritleri yansısın diye iki parlak şerit
  const strip = (c, x) => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.3, 80), new THREE.MeshBasicMaterial({ color: c.clone().multiplyScalar(3) })); m.position.set(x, -2, -30); envScene.add(m); };
  strip(COL[0], -8); strip(COL[1], 8);
  scene.environment = pmrem.fromScene(envScene, 0.02, 0.1, 300).texture;
}

// Platform
const platMat = new THREE.MeshStandardMaterial({ color: 0x0c0e1f, metalness: 0.75, roughness: 0.22, envMapIntensity: 1.2 });
const plat = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.45, 0.6, 6), platMat);
plat.position.y = -0.3; plat.rotation.y = Math.PI / 6;
scene.add(plat);
const glowLine = (r, c, op) => {
  const m = new THREE.Mesh(new THREE.TorusGeometry(r, 0.012, 4, 6), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  m.rotation.x = Math.PI / 2; m.rotation.z = Math.PI / 6 + Math.PI / 2; m.position.y = 0.004; scene.add(m); return m;
};
const platEdge = glowLine(1.29, 0xb59cff, 0.9);
const platInner = glowLine(0.55, 0x8f7bff, 0.35);

// Pist çizgileri
const trackMats = [0, 1].map(i => new THREE.MeshBasicMaterial({ color: COL[i].clone(), transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: true }));
for (const i of [0, 1]) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.01, 260), trackMats[i]);
  m.position.set(i ? 1.35 : -1.35, -0.02, -132); scene.add(m);
}
const trackFloor = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 260), new THREE.MeshStandardMaterial({ color: 0x07081a, metalness: 0.9, roughness: 0.3, transparent: true, opacity: 0.55 }));
trackFloor.rotation.x = -Math.PI / 2; trackFloor.position.set(0, -0.03, -132); scene.add(trackFloor);

// Halkalar (kapılar)
const RING_N = 18, RING_GAP = 12;
const ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: true });
const ringGeo = new THREE.TorusGeometry(5.2, 0.05, 3, 8); ringGeo.rotateZ(Math.PI / 8);
const rings = new THREE.InstancedMesh(ringGeo, ringMat, RING_N);
rings.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(RING_N * 3), 3);
rings.frustumCulled = false; scene.add(rings);
const ringZ = Array.from({ length: RING_N }, (_, i) => -10 - i * RING_GAP);

// Lazer ışınları
const lasers = [];
for (let i = 0; i < 6; i++) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 300), new THREE.MeshBasicMaterial({ color: COL[i % 2].clone(), transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }));
  m.geometry.translate(0, 0, -150);
  m.position.set((i % 2 ? 1 : -1) * (14 + i * 6), -0.5, -170);
  scene.add(m); lasers.push(m);
}

// Ay ışıltısı ve toz
function softDot(size = 64, hard = 0.2) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'), gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(hard, 'rgba(255,255,255,0.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const DOT = softDot(64, 0.15);
{
  const N = 1400, pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    pos[i * 3] = (Math.random() - 0.5) * 60; pos[i * 3 + 1] = Math.random() * 18 - 0.3; pos[i * 3 + 2] = -Math.random() * 160 + 8;
    const c = Math.random() < 0.5 ? COL[0] : Math.random() < 0.5 ? COL[1] : new THREE.Color(0xc8b8ff);
    col[i * 3] = c.r * 0.6; col[i * 3 + 1] = c.g * 0.6; col[i * 3 + 2] = c.b * 0.6;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  var dust = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.09, map: DOT, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  dust.frustumCulled = false; scene.add(dust);
}

const hemi = new THREE.HemisphereLight(0x8c7cff, 0x120a24, 0.7); scene.add(hemi);
const moonLight = new THREE.DirectionalLight(0xc9d4ff, 1.2); moonLight.position.set(-4, 5, -8); scene.add(moonLight);
const rimLight = new THREE.DirectionalLight(0xff7a8a, 0.8); rimLight.position.set(0, 1, -10); scene.add(rimLight);

// ---------------- Kristaller ----------------
const A = 0.17, CH = 0.06;
function chamferShape(half) {
  const s = new THREE.Shape();
  if (!half) {
    s.moveTo(-A + CH, -A); s.lineTo(A - CH, -A); s.lineTo(A, -A + CH); s.lineTo(A, A - CH);
    s.lineTo(A - CH, A); s.lineTo(-A + CH, A); s.lineTo(-A, A - CH); s.lineTo(-A, -A + CH); s.closePath();
  } else {
    s.moveTo(0, -A); s.lineTo(A - CH, -A); s.lineTo(A, -A + CH); s.lineTo(A, A - CH); s.lineTo(A - CH, A); s.lineTo(0, A); s.closePath();
  }
  return s;
}
const EXT = { depth: 0.2, bevelEnabled: true, bevelThickness: 0.045, bevelSize: 0.035, bevelSegments: 2, curveSegments: 1 };
const crystalGeo = new THREE.ExtrudeGeometry(chamferShape(false), EXT);
crystalGeo.computeBoundingBox();
const zOff = -(crystalGeo.boundingBox.min.z + crystalGeo.boundingBox.max.z) / 2;
crystalGeo.translate(0, 0, zOff);
const FRONT = crystalGeo.boundingBox.max.z + zOff + 0.003;
const halfGeo = new THREE.ExtrudeGeometry(chamferShape(true), EXT); halfGeo.translate(0, 0, zOff);
const haloGeo = crystalGeo.clone(); haloGeo.scale(1.22, 1.22, 1.15);
const arrowShape = new THREE.Shape();
arrowShape.moveTo(-0.115, 0.035); arrowShape.lineTo(0, -0.075); arrowShape.lineTo(0.115, 0.035); arrowShape.lineTo(0.115, 0.095); arrowShape.lineTo(0, -0.015); arrowShape.lineTo(-0.115, 0.095); arrowShape.closePath();
const arrowGeo = new THREE.ShapeGeometry(arrowShape); arrowGeo.translate(0, -0.01, FRONT);
const dotGeo = new THREE.CircleGeometry(0.055, 20); dotGeo.translate(0, 0, FRONT);

const bodyMat = COL.map(c => new THREE.MeshStandardMaterial({ color: c.clone().multiplyScalar(0.28), emissive: c.clone(), emissiveIntensity: 0.5, metalness: 0.35, roughness: 0.16, envMapIntensity: 1.8 }));
const haloMat = COL.map(c => new THREE.MeshBasicMaterial({ color: c.clone().multiplyScalar(0.55), transparent: true, opacity: 0.5, side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
const glyphMat = COL.map(c => new THREE.MeshBasicMaterial({ color: c.clone().lerp(new THREE.Color(1, 1, 1), 0.75).multiplyScalar(1.6), toneMapped: false }));
const badMat = new THREE.MeshStandardMaterial({ color: 0x2a2a36, metalness: 0.6, roughness: 0.4 });

const MAXN = 64;
const inst = (geo, mat) => { const m = new THREE.InstancedMesh(geo, mat, MAXN); m.count = 0; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); return m; };
const bodyI = [0, 1].map(i => inst(crystalGeo, bodyMat[i]));
const haloI = [0, 1].map(i => inst(haloGeo, haloMat[i]));
const arrowI = [0, 1].map(i => inst(arrowGeo, glyphMat[i]));
const dotI = [0, 1].map(i => inst(dotGeo, glyphMat[i]));

// Diken küresi (yıldız biçimli)
function spikyGeo(r, R2) {
  const ico = new THREE.IcosahedronGeometry(r, 0);
  const p = ico.attributes.position, out = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), m = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    m.copy(a).add(b).add(c).multiplyScalar(1 / 3).normalize().multiplyScalar(R2);
    for (const [u, v] of [[a, b], [b, c], [c, a]]) out.push(u.x, u.y, u.z, v.x, v.y, v.z, m.x, m.y, m.z);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3)); g.computeVertexNormals(); return g;
}
const mineI = inst(spikyGeo(0.13, 0.25), new THREE.MeshStandardMaterial({ color: 0x15121c, metalness: 0.85, roughness: 0.25, flatShading: true, envMapIntensity: 1.4 }));
const mineCoreMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.8, 0.15, 0.35), toneMapped: false });
const mineCoreI = inst(new THREE.IcosahedronGeometry(0.135, 1), mineCoreMat);

// Işık perdeleri (duvar)
const wallMat = new THREE.ShaderMaterial({
  uniforms: { uTime: { value: 0 } },
  vertexShader: `varying vec2 vUv; varying vec3 vN; void main(){ vUv = uv; vN = normal; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: `varying vec2 vUv; varying vec3 vN; uniform float uTime;
  void main(){
    vec2 e = min(vUv, 1.0-vUv); float edge = smoothstep(0.035, 0.0, min(e.x, e.y));
    float stripes = 0.5+0.5*sin((vUv.y*40.0 + vUv.x*6.0) - uTime*6.0);
    vec3 c = vec3(1.0,0.22,0.55);
    float a = 0.10 + 0.10*stripes + edge*0.9;
    gl_FragColor = vec4(c*a*1.6, 1.0);
  }`,
  transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false,
});
const wallGeo = new THREE.BoxGeometry(1, 1, 1); wallGeo.translate(0, 0.5, -0.5);
const wallPool = Array.from({ length: 6 }, () => { const m = new THREE.Mesh(wallGeo, wallMat); m.visible = false; m.frustumCulled = false; scene.add(m); return m; });

// ---------------- Kılıçlar ----------------
const hiltGeo = new THREE.CylinderGeometry(0.019, 0.022, 0.2, 12); hiltGeo.rotateX(Math.PI / 2); hiltGeo.translate(0, 0, 0.07);
const guardGeo = new THREE.TorusGeometry(0.03, 0.007, 6, 16);
const coreGeo = new THREE.CylinderGeometry(0.007, 0.009, BLADE_LEN, 8, 1); coreGeo.rotateX(-Math.PI / 2); coreGeo.translate(0, 0, -BLADE_LEN / 2);
const glowGeo = new THREE.CylinderGeometry(0.03, 0.036, BLADE_LEN, 10, 1, true); glowGeo.rotateX(-Math.PI / 2); glowGeo.translate(0, 0, -BLADE_LEN / 2);
const hiltMat = new THREE.MeshStandardMaterial({ color: 0x9aa0b8, metalness: 1, roughness: 0.25, envMapIntensity: 1.5 });

const TRAIL_N = 22;
function makeTrail(color) {
  const pos = new Float32Array(TRAIL_N * 2 * 3), age = new Float32Array(TRAIL_N * 2), side = new Float32Array(TRAIL_N * 2);
  const idx = [];
  for (let i = 0; i < TRAIL_N - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  for (let i = 0; i < TRAIL_N; i++) { age[i * 2] = age[i * 2 + 1] = i / (TRAIL_N - 1); side[i * 2] = 0; side[i * 2 + 1] = 1; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('aAge', new THREE.BufferAttribute(age, 1)); g.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
  g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { uCol: { value: color.clone() }, uOn: { value: 0 } },
    vertexShader: `attribute float aAge; attribute float aSide; varying float vA; varying float vS; void main(){ vA=aAge; vS=aSide; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
    fragmentShader: `uniform vec3 uCol; uniform float uOn; varying float vA; varying float vS; void main(){ float a = pow(1.0-vA, 2.2) * (0.25 + 0.75*vS) * uOn; gl_FragColor = vec4(uCol*a*1.4, 1.0); }`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  }));
  m.frustumCulled = false; scene.add(m);
  return { mesh: m, pos, hist: [], init: false };
}

const blades = [0, 1].map(i => {
  const grp = new THREE.Group();
  const col = COL[i];
  grp.add(new THREE.Mesh(hiltGeo, hiltMat));
  const guard = new THREE.Mesh(guardGeo, new THREE.MeshBasicMaterial({ color: col.clone().multiplyScalar(1.5), toneMapped: false })); guard.position.z = -0.03; grp.add(guard);
  const coreMat = new THREE.MeshBasicMaterial({ color: col.clone().lerp(new THREE.Color(1, 1, 1), 0.7).multiplyScalar(1.4), toneMapped: false });
  const glowMat = new THREE.MeshBasicMaterial({ color: col.clone(), transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const core = new THREE.Mesh(coreGeo, coreMat); core.position.z = -0.03; grp.add(core);
  const glow = new THREE.Mesh(glowGeo, glowMat); glow.position.z = -0.03; grp.add(glow);
  const tipFlare = new THREE.Sprite(new THREE.SpriteMaterial({ map: DOT, color: col.clone(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false }));
  tipFlare.scale.setScalar(0.09); tipFlare.position.z = -0.03 - BLADE_LEN; grp.add(tipFlare);
  grp.visible = false; scene.add(grp);
  return {
    i, grp, coreMat, glowMat, guard, any: false,
    base: new THREE.Vector3(), tip: new THREE.Vector3(), pBase: new THREE.Vector3(), pTip: new THREE.Vector3(),
    dir: new THREE.Vector3(0, 0, -1), vel: new THREE.Vector3(), active: false, fresh: true, trail: makeTrail(col),
    setColor(c) { coreMat.color.copy(c).lerp(new THREE.Color(1, 1, 1), 0.7).multiplyScalar(1.4); glowMat.color.copy(c); guard.material.color.copy(c).multiplyScalar(1.5); tipFlare.material.color.copy(c); this.trail.mesh.material.uniforms.uCol.value.copy(c); },
  };
});

function updateTrail(b) {
  const tr = b.trail;
  const mid = new THREE.Vector3().copy(b.base).lerp(b.tip, 0.22);
  tr.hist.unshift([mid.x, mid.y, mid.z, b.tip.x, b.tip.y, b.tip.z]);
  if (tr.hist.length > TRAIL_N) tr.hist.length = TRAIL_N;
  while (tr.hist.length < TRAIL_N) tr.hist.push(tr.hist[tr.hist.length - 1]);
  for (let i = 0; i < TRAIL_N; i++) { const h = tr.hist[i]; tr.pos.set(h, i * 6); }
  tr.mesh.geometry.attributes.position.needsUpdate = true;
  tr.mesh.material.uniforms.uOn.value = b.active && b.grp.visible ? 1 : 0;
}

// ---------------- Efektler ----------------
const debris = [];
for (let i = 0; i < 28; i++) {
  const m = new THREE.Mesh(halfGeo, bodyMat[0]); m.visible = false; scene.add(m);
  debris.push({ m, v: new THREE.Vector3(), w: new THREE.Vector3(), life: 0 });
}
let debrisIdx = 0;
const SPK = 600;
const spkPos = new Float32Array(SPK * 3), spkCol = new Float32Array(SPK * 3), spkVel = new Float32Array(SPK * 3), spkLife = new Float32Array(SPK), spkBase = new Float32Array(SPK * 3);
const spkGeo = new THREE.BufferGeometry();
spkGeo.setAttribute('position', new THREE.BufferAttribute(spkPos, 3).setUsage(THREE.DynamicDrawUsage));
spkGeo.setAttribute('color', new THREE.BufferAttribute(spkCol, 3).setUsage(THREE.DynamicDrawUsage));
const sparks = new THREE.Points(spkGeo, new THREE.PointsMaterial({ size: 0.035, map: DOT, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
sparks.frustumCulled = false; scene.add(sparks);
let spkIdx = 0;
for (let i = 0; i < SPK; i++) spkPos[i * 3 + 1] = -99;

const shockGeo = new THREE.RingGeometry(0.16, 0.2, 32);
const shocks = Array.from({ length: 10 }, () => {
  const m = new THREE.Mesh(shockGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
  m.visible = false; scene.add(m); return { m, life: 0 };
});
let shockIdx = 0;

function wordTex(text, color) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const g = c.getContext('2d');
  g.font = '800 70px "Chakra Petch", "Segoe UI", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.shadowColor = color; g.shadowBlur = 22; g.fillStyle = color; g.fillText(text, 256, 66);
  g.shadowBlur = 0; g.fillStyle = 'rgba(255,255,255,0.92)'; g.fillText(text, 256, 66);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const WORDS = {};
const WORD_DEF = { mukemmel: ['MÜKEMMEL', '#ffd75e'], harika: ['HARİKA', '#5ef0ff'], iyi: ['İYİ', '#7dff9a'], zayif: ['ZAYIF', '#b9b4d0'], kacti: ['KAÇTI', '#ff5a6e'], yanlis: ['YANLIŞ', '#ff9a4d'], yavas: ['YAVAŞ', '#ff9a4d'], rez: ['REZONANS!', '#d68cff'] };
function buildWords() { for (const k in WORD_DEF) { if (WORDS[k]) WORDS[k].dispose(); WORDS[k] = wordTex(...WORD_DEF[k]); } }
buildWords();
const judges = Array.from({ length: 12 }, () => {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, depthTest: false, toneMapped: false }));
  s.scale.set(0.56, 0.14, 1); s.visible = false; s.renderOrder = 20; scene.add(s); return { s, life: 0 };
});
let judgeIdx = 0;
const judgeCount = {};
function showJudge(key, pos) {
  judgeCount[key] = (judgeCount[key] || 0) + 1;
  const j = judges[judgeIdx++ % judges.length];
  j.s.material.map = WORDS[key]; j.s.material.needsUpdate = true;
  j.s.position.set(pos.x * 1.1, pos.y + 0.24, Math.min(pos.z, HITZ) - 0.25); j.life = 1; j.s.visible = true;
  if (key === 'rez') j.s.scale.set(1.2, 0.3, 1); else j.s.scale.set(0.56, 0.14, 1);
}

function burst(pos, color, dirx, diry, n = 26, speed = 3) {
  for (let k = 0; k < n; k++) {
    const i = spkIdx++ % SPK;
    spkPos[i * 3] = pos.x; spkPos[i * 3 + 1] = pos.y; spkPos[i * 3 + 2] = pos.z;
    const a = Math.random() * Math.PI * 2, s = speed * (0.3 + Math.random());
    spkVel[i * 3] = Math.cos(a) * s * 0.6 + dirx * speed * 0.8;
    spkVel[i * 3 + 1] = Math.sin(a) * s * 0.6 + diry * speed * 0.8;
    spkVel[i * 3 + 2] = (Math.random() - 0.3) * s * 0.7;
    spkLife[i] = 0.5 + Math.random() * 0.5;
    spkBase[i * 3] = color.r * 1.5; spkBase[i * 3 + 1] = color.g * 1.5; spkBase[i * 3 + 2] = color.b * 1.5;
  }
}
function shock(pos, color) {
  const s = shocks[shockIdx++ % shocks.length];
  s.m.position.copy(pos); s.m.position.z += 0.16; s.m.material.color.copy(color); s.life = 1; s.m.visible = true; s.m.scale.setScalar(1);
}
function spawnDebris(pos, nx, ny, mat, spin, vz) {
  // nx,ny: kesik düzleminin normali (ekran düzleminde)
  const phi = Math.atan2(ny, nx);
  for (const sgn of [1, -1]) {
    const d = debris[debrisIdx++ % debris.length];
    d.m.material = mat; d.m.visible = true; d.life = 1;
    d.m.position.copy(pos); d.m.rotation.set(0, 0, phi + (sgn < 0 ? Math.PI : 0)); d.m.scale.setScalar(1);
    d.v.set(nx * sgn * 1.4 + (Math.random() - 0.5) * 0.3, ny * sgn * 1.4 + 0.6, vz * 0.35 + 0.4);
    d.w.set((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8, sgn * spin);
  }
}

// Kırmızı uyarı perdesi (kafa duvardayken)
const vigC = document.createElement('canvas'); vigC.width = vigC.height = 128;
{ const g = vigC.getContext('2d'), gr = g.createRadialGradient(64, 64, 20, 64, 64, 64); gr.addColorStop(0, 'rgba(255,30,70,0)'); gr.addColorStop(1, 'rgba(255,30,70,0.9)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); }
const vig = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(vigC), transparent: true, opacity: 0, depthTest: false, depthWrite: false, toneMapped: false }));
vig.position.z = -0.12; vig.renderOrder = 99; camera.add(vig);

// ---------------- Dünya içi paneller ----------------
const FONT = '"Chakra Petch", "Segoe UI", system-ui, sans-serif';
const FONT2 = 'Inter, "Segoe UI", system-ui, sans-serif';
function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
class Panel {
  constructor(w, h, pw, ph, drawFn) {
    this.c = document.createElement('canvas'); this.c.width = pw; this.c.height = ph; this.g = this.c.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.c); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, toneMapped: false, depthWrite: false }));
    this.mesh.renderOrder = 10; this.mesh.visible = false; scene.add(this.mesh);
    this.pw = pw; this.ph = ph; this.drawFn = drawFn; this.buttons = []; this.hover = null;
  }
  redraw() { this.buttons = []; this.g.clearRect(0, 0, this.pw, this.ph); this.drawFn(this.g, this); this.tex.needsUpdate = true; }
  btn(id, x, y, w, h) { this.buttons.push({ id, x, y, w, h }); return this.hover === id; }
  pick(uv) { const x = uv.x * this.pw, y = (1 - uv.y) * this.ph; return this.buttons.find(b => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h); }
}
function panelBg(g, w, h, accent = '#8f7bff') {
  rr(g, 6, 6, w - 12, h - 12, 34);
  const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(18,14,48,0.93)'); gr.addColorStop(1, 'rgba(6,6,22,0.93)');
  g.fillStyle = gr; g.fill(); g.lineWidth = 4; g.strokeStyle = accent; g.globalAlpha = 0.7; g.stroke(); g.globalAlpha = 1;
}
function button(g, P, id, x, y, w, h, label, opt = {}) {
  const hov = P.btn(id, x, y, w, h), sel = opt.sel;
  rr(g, x, y, w, h, 18);
  g.fillStyle = opt.fill || (sel ? 'rgba(143,123,255,0.85)' : hov ? 'rgba(143,123,255,0.35)' : 'rgba(255,255,255,0.07)'); g.fill();
  g.lineWidth = 3; g.strokeStyle = hov || sel ? '#e6dcff' : 'rgba(255,255,255,0.18)'; g.stroke();
  g.fillStyle = opt.ink || '#f4f0ff'; g.font = `700 ${opt.size || 34}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(label, x + w / 2, y + h / 2 + 2);
}

let selSong = store.get('kn_song', 0), selDiff = store.get('kn_diff', 1), noFail = store.get('kn_nofail', false);
selSong = clamp(selSong | 0, 0, SONGS.length - 1); selDiff = clamp(selDiff | 0, 0, 2);
const bestKey = (s, d) => `kn_best_${SONGS[s].id}_${d}`;
let loadingMsg = '';

const menuP = new Panel(1.7, 1.2, 1100, 776, (g, P) => {
  panelBg(g, P.pw, P.ph);
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  g.font = `800 64px ${FONT}`; g.fillStyle = '#fff3e4'; g.shadowColor = '#ff9a4d'; g.shadowBlur = 20;
  g.fillText('KRİSTAL NABIZ', 56, 104); g.shadowBlur = 0;
  g.font = `500 26px ${FONT2}`; g.fillStyle = '#b9addb'; g.fillText('Ritme kapıl, kristalleri doğru yönde kes.', 58, 146);
  SONGS.forEach((s, i) => {
    const y = 180 + i * 104, sel = i === selSong;
    const hov = P.btn('song' + i, 50, y, 620, 92);
    rr(g, 50, y, 620, 92, 20);
    g.fillStyle = sel ? 'rgba(143,123,255,0.42)' : hov ? 'rgba(143,123,255,0.2)' : 'rgba(255,255,255,0.05)'; g.fill();
    g.lineWidth = 3; g.strokeStyle = sel ? '#e6dcff' : 'rgba(255,255,255,0.12)'; g.stroke();
    g.fillStyle = s.color[0]; g.fillRect(70, y + 22, 8, 48);
    g.fillStyle = s.color[1]; g.fillRect(82, y + 22, 8, 48);
    g.textAlign = 'left'; g.fillStyle = '#fff'; g.font = `700 34px ${FONT}`; g.fillText(s.name, 110, y + 44);
    g.fillStyle = '#b9addb'; g.font = `500 22px ${FONT2}`; g.fillText(`${s.style} · ${s.bpm} BPM`, 110, y + 76);
    const b = store.get(bestKey(i, selDiff), null);
    g.textAlign = 'right'; g.fillStyle = b ? '#ffd75e' : '#7f74a6'; g.font = `700 24px ${FONT}`;
    g.fillText(b ? `${b.rank}  ${b.score.toLocaleString('tr-TR')}` : 'yeni', 650, y + 56);
  });
  g.textAlign = 'left'; g.fillStyle = '#b9addb'; g.font = `600 24px ${FONT2}`; g.fillText('Zorluk', 712, 200);
  DIFFS.forEach((d, i) => button(g, P, 'diff' + i, 710, 214 + i * 84, 336, 70, d.name, { sel: i === selDiff }));
  button(g, P, 'nofail', 710, 478, 336, 64, (noFail ? '☑ ' : '☐ ') + 'Elenme kapalı', { size: 26, sel: noFail });
  const ready = !loadingMsg;
  button(g, P, 'start', 710, 568, 336, 112, ready ? 'BAŞLA' : 'Hazırlanıyor…', { size: 46, fill: ready ? (P.hover === 'start' ? '#ffb46b' : '#ff9a4d') : 'rgba(255,154,77,0.35)', ink: '#2a1300' });
  g.textAlign = 'left'; g.fillStyle = '#8f86b3'; g.font = `500 22px ${FONT2}`;
  g.fillText('Tetikle seç · B/Y tuşu: duraklat · Kumandalar: kılıçlar', 58, 728);
  if (loadingMsg) { g.textAlign = 'right'; g.fillStyle = '#5ef0ff'; g.fillText(loadingMsg, 1046, 728); }
});
menuP.mesh.position.set(0, 1.45, -1.85);

let lastResult = null;
const resultP = new Panel(1.5, 1.0, 1000, 666, (g, P) => {
  const r = lastResult || {};
  panelBg(g, P.pw, P.ph, r.failed ? '#ff5a6e' : '#ffd75e');
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  g.font = `700 30px ${FONT}`; g.fillStyle = '#b9addb'; g.fillText(`${r.song || ''} · ${r.diff || ''}`, 500, 74);
  g.font = `800 170px ${FONT}`; g.fillStyle = r.failed ? '#ff5a6e' : '#ffd75e'; g.shadowColor = g.fillStyle; g.shadowBlur = 30;
  g.fillText(r.failed ? '✕' : (r.rank || ''), 500, 250); g.shadowBlur = 0;
  g.font = `800 64px ${FONT}`; g.fillStyle = '#fff'; g.fillText((r.score || 0).toLocaleString('tr-TR'), 500, 330);
  g.font = `600 28px ${FONT2}`; g.fillStyle = '#d9d0ff';
  const line = r.failed ? 'Enerji bitti. Bir daha dene!' : `İsabet %${(r.acc || 0).toFixed(1)} · En uzun kombo ${r.maxCombo || 0} · ${r.hits || 0}/${r.total || 0}`;
  g.fillText(line, 500, 384);
  if (r.fc && !r.failed) { g.fillStyle = '#5ef0ff'; g.font = `800 34px ${FONT}`; g.fillText('TAM KOMBO', 500, 432); }
  else if (r.newBest) { g.fillStyle = '#7dff9a'; g.font = `800 34px ${FONT}`; g.fillText('YENİ REKOR', 500, 432); }
  button(g, P, 'again', 160, 486, 320, 100, 'Tekrar', { size: 40, fill: P.hover === 'again' ? '#ffb46b' : '#ff9a4d', ink: '#2a1300' });
  button(g, P, 'menu', 520, 486, 320, 100, 'Şarkılar', { size: 40 });
});
resultP.mesh.position.set(0, 1.45, -1.7);

const pauseP = new Panel(1.2, 0.7, 800, 466, (g, P) => {
  panelBg(g, P.pw, P.ph);
  g.textAlign = 'center'; g.font = `800 60px ${FONT}`; g.fillStyle = '#fff'; g.fillText('Duraklatıldı', 400, 110);
  button(g, P, 'resume', 60, 170, 680, 84, 'Devam et', { size: 38, fill: P.hover === 'resume' ? '#ffb46b' : '#ff9a4d', ink: '#2a1300' });
  button(g, P, 'restart', 60, 272, 330, 80, 'Baştan', { size: 32 });
  button(g, P, 'quit', 410, 272, 330, 80, 'Şarkılar', { size: 32 });
  g.font = `500 22px ${FONT2}`; g.fillStyle = '#8f86b3'; g.fillText('Tetikle seç', 400, 410);
});
pauseP.mesh.position.set(0, 1.45, -1.5);

const hud = { score: 0, combo: 0, mult: 1, energy: 0.5, rez: 0, rezOn: 0, prog: 0, acc: 100 };
const hudL = new Panel(0.7, 0.42, 512, 308, (g, P) => {
  g.textAlign = 'center';
  g.font = `800 120px ${FONT}`; g.fillStyle = '#fff'; g.shadowColor = '#8f7bff'; g.shadowBlur = 18; g.fillText(String(hud.combo), 256, 140); g.shadowBlur = 0;
  g.font = `700 30px ${FONT}`; g.fillStyle = '#b9addb'; g.fillText('KOMBO', 256, 184);
  g.font = `800 52px ${FONT}`; g.fillStyle = hud.rezOn > 0 ? '#d68cff' : '#ffd75e'; g.fillText('x' + (hud.mult * (hud.rezOn > 0 ? 2 : 1)), 256, 248);
  rr(g, 76, 270, 360, 18, 9); g.fillStyle = 'rgba(255,255,255,0.12)'; g.fill();
  rr(g, 76, 270, Math.max(18, 360 * hud.rez), 18, 9); g.fillStyle = hud.rez >= 1 ? '#f0b8ff' : '#b06cff'; g.fill();
});
const hudR = new Panel(0.7, 0.42, 512, 308, (g, P) => {
  g.textAlign = 'center';
  g.font = `800 78px ${FONT}`; g.fillStyle = '#fff'; g.fillText(hud.score.toLocaleString('tr-TR'), 256, 110);
  g.font = `700 32px ${FONT}`; g.fillStyle = '#b9addb'; g.fillText('%' + hud.acc.toFixed(1), 256, 160);
  g.font = `700 24px ${FONT}`; g.fillText('ENERJİ', 256, 214);
  rr(g, 56, 228, 400, 26, 13); g.fillStyle = 'rgba(255,255,255,0.12)'; g.fill();
  rr(g, 56, 228, Math.max(26, 400 * hud.energy), 26, 13); g.fillStyle = hud.energy < 0.25 ? '#ff5a6e' : '#7dff9a'; g.fill();
  rr(g, 56, 272, 400, 8, 4); g.fillStyle = 'rgba(255,255,255,0.1)'; g.fill();
  rr(g, 56, 272, Math.max(8, 400 * hud.prog), 8, 4); g.fillStyle = '#5ef0ff'; g.fill();
});
hudL.mesh.position.set(-1.45, 1.05, -1.9); hudL.mesh.rotation.y = 0.42;
hudR.mesh.position.set(1.45, 1.05, -1.9); hudR.mesh.rotation.y = -0.42;
const rezHint = new Panel(1.1, 0.16, 760, 110, (g) => {
  g.textAlign = 'center'; g.font = `800 52px ${FONT}`; g.fillStyle = '#f0b8ff'; g.shadowColor = '#b06cff'; g.shadowBlur = 20;
  g.fillText(isXR() ? 'REZONANS HAZIR · kılıçları çarpıştır' : 'REZONANS HAZIR · Boşluk', 380, 70);
});
rezHint.mesh.position.set(0, 2.55, -3.2);
const panels = [menuP, resultP, pauseP];

// ---------------- Ses ----------------
let actx = null, master, musicGain, musicFilter, sfxGain, noiseBuf;
function initAudio() {
  if (actx) { if (actx.state === 'suspended' && state !== 'paused') actx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  actx = new AC({ latencyHint: 'interactive' });
  master = actx.createGain(); master.gain.value = 0.95; master.connect(actx.destination);
  musicFilter = actx.createBiquadFilter(); musicFilter.type = 'lowpass'; musicFilter.frequency.value = 20000; musicFilter.connect(master);
  musicGain = actx.createGain(); musicGain.connect(musicFilter);
  sfxGain = actx.createGain(); sfxGain.gain.value = 0.55; sfxGain.connect(master);
  noiseBuf = actx.createBuffer(1, actx.sampleRate * 0.3, actx.sampleRate);
  if (!BOT) prefetchAll();
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
function sfxCut(x, good, comp, t) {
  if (!actx) return;
  const now = actx.currentTime;
  const pan = actx.createStereoPanner ? actx.createStereoPanner() : null;
  const out = actx.createGain(); out.gain.value = good ? 0.5 : 0.35;
  if (pan) { pan.pan.value = clamp(x * 0.8, -1, 1); out.connect(pan); pan.connect(sfxGain); } else out.connect(sfxGain);
  // çıtırtı
  const n = actx.createBufferSource(); n.buffer = noiseBuf;
  const f = actx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = good ? 3800 : 1200; f.Q.value = 0.9;
  const ng = actx.createGain(); ng.gain.setValueAtTime(0.9, now); ng.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
  n.connect(f); f.connect(ng); ng.connect(out); n.start(now); n.stop(now + 0.1);
  if (!good) return;
  // kristal çınlaması (şarkının akorunda)
  const song = comp.song, bar = Math.max(0, Math.floor(t / comp.ev.bar));
  const sc = { minor: [0, 2, 3, 5, 7, 8, 10], major: [0, 2, 4, 5, 7, 9, 11], hicaz: [0, 1, 4, 5, 7, 8, 10] }[song.scale];
  const deg = song.prog[bar % song.prog.length] + [0, 2, 4][Math.floor(Math.random() * 3)];
  const m = song.root + 24 + Math.floor(deg / 7) * 12 + sc[deg % 7];
  for (const [mul, v, dec] of [[1, 0.22, 0.35], [2.76, 0.08, 0.18], [5.4, 0.04, 0.1]]) {
    const o = actx.createOscillator(); o.type = 'sine'; o.frequency.value = mtof(m) * mul;
    const g = actx.createGain(); g.gain.setValueAtTime(v, now); g.gain.exponentialRampToValueAtTime(0.0005, now + dec);
    o.connect(g); g.connect(out); o.start(now); o.stop(now + dec + 0.02);
  }
}
function sfxThud(big) {
  if (!actx) return; const now = actx.currentTime;
  const o = actx.createOscillator(); o.type = big ? 'sawtooth' : 'sine';
  o.frequency.setValueAtTime(big ? 120 : 160, now); o.frequency.exponentialRampToValueAtTime(40, now + 0.25);
  const g = actx.createGain(); g.gain.setValueAtTime(big ? 0.5 : 0.3, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
  const f = actx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900;
  o.connect(f); f.connect(g); g.connect(sfxGain); o.start(now); o.stop(now + 0.32);
}
function sfxRez() {
  if (!actx) return; const now = actx.currentTime;
  for (let i = 0; i < 5; i++) {
    const o = actx.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(220 * Math.pow(1.5, i), now); o.frequency.exponentialRampToValueAtTime(440 * Math.pow(1.5, i), now + 0.6);
    const g = actx.createGain(); g.gain.setValueAtTime(0.0001, now); g.gain.exponentialRampToValueAtTime(0.12 / (i + 1), now + 0.1 + i * 0.05); g.gain.exponentialRampToValueAtTime(0.0001, now + 1.4);
    o.connect(g); g.connect(sfxGain); o.start(now); o.stop(now + 1.5);
  }
}

// Şarkı önbelleği
const comps = SONGS.map(s => compose(s));
const buffers = new Map(), pending = new Map();
function getBuffer(i) {
  if (buffers.has(i)) return Promise.resolve(buffers.get(i));
  if (pending.has(i)) return pending.get(i);
  initAudio();
  const p = renderSong(comps[i], actx.sampleRate, f => {
    if (i === selSong && state === 'loading') { loadingMsg = `Şarkı hazırlanıyor… %${Math.round(f * 100)}`; $('loading').textContent = loadingMsg; if (isXR()) menuP.redraw(); }
  }).then(r => {
    const b = actx.createBuffer(2, r.L.length, r.sr); b.copyToChannel(r.L, 0); b.copyToChannel(r.R, 1);
    buffers.set(i, b); pending.delete(i); return b;
  });
  pending.set(i, p); return p;
}
let preview = null, bgQueued = false;
function prefetchAll() {
  if (bgQueued) return; bgQueued = true;
  let i = 0;
  const step = () => {
    if (i >= SONGS.length) return;
    if (state !== 'menu') { setTimeout(step, 1500); return; }
    getBuffer(i++).then(() => setTimeout(step, 300));
  };
  setTimeout(step, 1200);
}
function stopPreview() { if (preview) { try { preview.g.gain.setTargetAtTime(0, actx.currentTime, 0.15); preview.s.stop(actx.currentTime + 0.6); } catch (e) {} preview = null; } }
function startPreview() {
  if (!actx || state !== 'menu' || Q.has('bot')) return;
  const i = selSong;
  getBuffer(i).then(buf => {
    if (state !== 'menu' || i !== selSong || (preview && preview.i === i)) return;
    stopPreview();
    const c = comps[i], drop = c.ev.sections.find(s => s.type === 'doruk') || c.ev.sections[0];
    const s = actx.createBufferSource(); s.buffer = buf; s.loop = true; s.loopStart = drop.t0; s.loopEnd = Math.min(drop.t1, drop.t0 + c.ev.bar * 8);
    const g = actx.createGain(); g.gain.setValueAtTime(0, actx.currentTime); g.gain.linearRampToValueAtTime(0.32, actx.currentTime + 1.2);
    s.connect(g); g.connect(master); s.start(actx.currentTime, drop.t0);
    preview = { s, g, i };
  });
}

// ---------------- Oyun durumu ----------------
let state = 'menu'; // menu | loading | play | paused | results
let comp = null, chart = null, songSrc = null, songStart = 0, songDur = 0, nextIdx = 0, wallIdx = 0;
let active = [], activeWalls = [];
let score = 0, combo = 0, maxCombo = 0, mult = 1, multProg = 0, hits = 0, misses = 0, cutSum = 0, judged = 0, energy = 0.5;
let rez = 0, rezOn = 0, failed = false, failT = 0, headHitT = 0, pauseT = 0;
let hudDirty = true, hudTimer = 0;
const desktop = { on: false, mx: 0, my: 0, keys: {}, headX: 0 };
const BOT = Q.has('bot');

function songNow() {
  if (!actx) return 0;
  const lat = (actx.outputLatency || actx.baseLatency || 0);
  return actx.currentTime - songStart - lat;
}
function isXR() { return renderer.xr.isPresenting; }

async function startSong() {
  initAudio(); stopPreview();
  store.set('kn_song', selSong); store.set('kn_diff', selDiff); store.set('kn_nofail', noFail);
  state = 'loading'; loadingMsg = 'Şarkı hazırlanıyor…'; $('loading').textContent = loadingMsg; menuP.redraw(); setHtmlLoading(true);
  const buf = await getBuffer(selSong);
  loadingMsg = ''; setHtmlLoading(false);
  if (state !== 'loading') return;
  comp = comps[selSong]; chart = makeChart(comp, selDiff);
  songDur = buf.duration;
  // satır yüksekliğini oyuncunun boyuna göre ayarla
  if (isXR()) { const hp = new THREE.Vector3(); camera.getWorldPosition(hp); rowBase = clamp(hp.y * 0.5, 0.66, 0.98); }
  else rowBase = 0.82;
  for (const n of chart.notes) { n.x = laneX(n.col); n.y = rowY(n.row); n.done = false; n.z = -99; n.pz = -99; n.ang = Math.atan2(DIRS[n.dir][0], -DIRS[n.dir][1]); if (n.dir === D_ANY) n.ang = 0; }
  active = []; activeWalls = []; nextIdx = 0; wallIdx = 0;
  score = 0; combo = 0; maxCombo = 0; mult = 1; multProg = 0; hits = 0; misses = 0; cutSum = 0; judged = 0; energy = 0.5;
  rez = 0; rezOn = 0; failed = false; failT = 0;
  for (const w of wallPool) w.visible = false;
  musicFilter.frequency.cancelScheduledValues(actx.currentTime); musicFilter.frequency.setValueAtTime(20000, actx.currentTime);
  musicGain.gain.cancelScheduledValues(actx.currentTime); musicGain.gain.setValueAtTime(1, actx.currentTime);
  songSrc = actx.createBufferSource(); songSrc.buffer = buf; songSrc.connect(musicGain);
  songStart = actx.currentTime + 1.6;
  songSrc.start(songStart);
  state = 'play'; hudDirty = true;
  for (const P of panels) P.mesh.visible = false;
  showPlayUI(true);
}
function stopSong() { if (songSrc) { try { songSrc.stop(); } catch (e) {} songSrc.disconnect(); songSrc = null; } }
function toMenu() {
  stopSong(); clearField();
  if (actx && actx.state === 'suspended') actx.resume();
  state = 'menu'; showPlayUI(false); hudL.mesh.visible = hudR.mesh.visible = rezHint.mesh.visible = false;
  resultP.mesh.visible = pauseP.mesh.visible = false;
  if (isXR()) { menuP.mesh.visible = true; menuP.redraw(); }
  showHtml('menu'); startPreview();
}
function clearField() {
  active = []; activeWalls = [];
  for (const i of [0, 1]) { bodyI[i].count = haloI[i].count = arrowI[i].count = dotI[i].count = 0; }
  mineI.count = mineCoreI.count = 0;
  for (const w of wallPool) w.visible = false;
}
function pause() {
  if (state !== 'play' || failed) return;
  state = 'paused'; pauseT = performance.now();
  if (actx) actx.suspend();
  if (isXR()) { pauseP.mesh.visible = true; pauseP.redraw(); }
  showHtml('pause');
}
function resume() {
  if (state !== 'paused') return;
  state = 'play'; pauseP.mesh.visible = false; showHtml(null);
  if (actx) actx.resume();
}
function restart() { stopSong(); clearField(); if (actx && actx.state === 'suspended') actx.resume(); pauseP.mesh.visible = resultP.mesh.visible = false; startSong(); }

function finish() {
  stopSong();
  const total = chart.count;
  const acc = judged ? cutSum / (total * 100) * 100 : 0;
  const rank = acc >= 92 ? 'S' : acc >= 82 ? 'A' : acc >= 68 ? 'B' : acc >= 52 ? 'C' : 'D';
  const key = bestKey(selSong, selDiff), prev = store.get(key, null);
  const newBest = !failed && (!prev || score > prev.score);
  if (newBest) store.set(key, { score, rank, acc: +acc.toFixed(1) });
  lastResult = { song: SONGS[selSong].name, diff: DIFFS[selDiff].name, score, rank, acc, maxCombo, hits, total, fc: misses === 0 && hits === total, failed, newBest };
  state = 'results'; clearField();
  hudL.mesh.visible = hudR.mesh.visible = rezHint.mesh.visible = false;
  if (isXR()) { resultP.mesh.visible = true; resultP.redraw(); }
  showResultHtml(lastResult);
  window.__kn.lastResult = lastResult;
}

function addEnergy(d) {
  energy = clamp(energy + d, 0, 1);
  if (energy <= 0 && !noFail && !failed && !BOT) {
    failed = true; failT = 0;
    const t = actx.currentTime;
    songSrc.playbackRate.setValueAtTime(1, t); songSrc.playbackRate.linearRampToValueAtTime(0.25, t + 1.6);
    musicFilter.frequency.setValueAtTime(20000, t); musicFilter.frequency.exponentialRampToValueAtTime(250, t + 1.6);
    musicGain.gain.setValueAtTime(1, t); musicGain.gain.linearRampToValueAtTime(0, t + 1.8);
  }
  hudDirty = true;
}
function registerMiss(n, key, pos) {
  combo = 0; misses++; judged++; mult = Math.max(1, mult - 1); multProg = 0;
  addEnergy(key === 'kacti' ? -0.11 * chart.diff.drain : -0.08 * chart.diff.drain);
  showJudge(key, pos); hudDirty = true;
}
const MULT_STEPS = [0, 6, 14, 26];
function registerHit(n, cs, pos, b) {
  hits++; judged++; combo++; maxCombo = Math.max(maxCombo, combo); cutSum += cs;
  if (mult < 4) { multProg++; if (multProg >= MULT_STEPS[mult]) { mult++; multProg = 0; } }
  score += Math.round(cs * mult * (rezOn > 0 ? 2 : 1));
  addEnergy(0.022);
  if (cs >= 75 && rezOn <= 0) rez = Math.min(1, rez + 0.034);
  const key = cs >= 90 ? 'mukemmel' : cs >= 76 ? 'harika' : cs >= 58 ? 'iyi' : 'zayif';
  if (cs >= 58) showJudge(key, pos); else showJudge('zayif', pos);
  hudDirty = true;
}
function triggerRez() {
  if (rez < 1 || rezOn > 0 || state !== 'play') return;
  rez = 0; rezOn = 8; sfxRez(); showJudge('rez', new THREE.Vector3(0, rowY(2) + 0.25, HITZ - 0.6));
  pulse(0, 0.8, 120); pulse(1, 0.8, 120); hudDirty = true;
}

// ---------------- Girdi ----------------
const inputs = [0, 1].map(i => {
  const ctrl = renderer.xr.getController(i), grip = renderer.xr.getControllerGrip(i), hand = renderer.xr.getHand(i);
  const o = { i, ctrl, grip, hand, src: null, handed: null, btn: [], laser: null, cursor: null };
  scene.add(ctrl); scene.add(grip); scene.add(hand);
  ctrl.addEventListener('connected', e => { o.src = e.data; o.handed = e.data.handedness; });
  ctrl.addEventListener('disconnected', () => { o.src = null; o.handed = null; });
  ctrl.addEventListener('selectstart', () => onSelect(o));
  const lg = new THREE.CylinderGeometry(0.003, 0.003, 1, 6); lg.rotateX(-Math.PI / 2); lg.translate(0, 0, -0.5);
  o.laser = new THREE.Mesh(lg, new THREE.MeshBasicMaterial({ color: 0xe6dcff, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  o.laser.visible = false; ctrl.add(o.laser);
  o.cursor = new THREE.Mesh(new THREE.CircleGeometry(0.014, 16), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, depthTest: false }));
  o.cursor.renderOrder = 30; o.cursor.visible = false; scene.add(o.cursor);
  return o;
});
function pulse(hand, v, ms) {
  for (const o of inputs) {
    if (!o.src || (o.handed === 'left' ? 0 : 1) !== hand) continue;
    try { const h = o.src.gamepad && o.src.gamepad.hapticActuators && o.src.gamepad.hapticActuators[0]; if (h && h.pulse) h.pulse(v, ms); } catch (e) {}
  }
}
const ray = new THREE.Raycaster();
const tmpM = new THREE.Matrix4();
function panelUnder(o) {
  const vis = panels.filter(p => p.mesh.visible);
  if (!vis.length) return null;
  tmpM.identity().extractRotation(o.ctrl.matrixWorld);
  ray.ray.origin.setFromMatrixPosition(o.ctrl.matrixWorld);
  ray.ray.direction.set(0, 0, -1).applyMatrix4(tmpM);
  const hit = ray.intersectObjects(vis.map(p => p.mesh), false)[0];
  if (!hit) return null;
  const P = vis.find(p => p.mesh === hit.object);
  return { P, b: P.pick(hit.uv), point: hit.point, dist: hit.distance };
}
function onSelect(o) {
  initAudio();
  const h = panelUnder(o);
  if (h && h.b) { pulse(o.handed === 'left' ? 0 : 1, 0.4, 30); press(h.b.id); }
}
function press(id) {
  if (id.startsWith('song')) { selSong = +id.slice(4); store.set('kn_song', selSong); menuP.redraw(); syncHtmlMenu(); stopPreview(); startPreview(); }
  else if (id.startsWith('diff')) { selDiff = +id.slice(4); store.set('kn_diff', selDiff); menuP.redraw(); syncHtmlMenu(); }
  else if (id === 'nofail') { noFail = !noFail; store.set('kn_nofail', noFail); menuP.redraw(); syncHtmlMenu(); }
  else if (id === 'start' && state === 'menu') startSong();
  else if (id === 'again') { resultP.mesh.visible = false; startSong(); }
  else if (id === 'menu' || id === 'quit') toMenu();
  else if (id === 'resume') resume();
  else if (id === 'restart') restart();
}

// Masaüstü fare
const mouseNDC = new THREE.Vector2();
const planeHit = new THREE.Vector3();
renderer.domElement.addEventListener('pointermove', e => {
  mouseNDC.set(e.clientX / window.innerWidth * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
});
window.addEventListener('keydown', e => {
  desktop.keys[e.code] = true;
  if (e.code === 'Space' && state === 'play') { triggerRez(); e.preventDefault(); }
  if (e.code === 'Escape' || e.code === 'KeyP') { if (state === 'play') pause(); else if (state === 'paused') resume(); }
});
window.addEventListener('keyup', e => { desktop.keys[e.code] = false; });
window.addEventListener('blur', () => { if (state === 'play' && !isXR() && !BOT) pause(); });

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4();
const _jw = new THREE.Vector3(), _jm = new THREE.Vector3();
function poseBladesXR(dt) {
  for (const b of blades) b.active = false;
  for (const o of inputs) {
    if (!o.src) continue;
    const bi = o.handed === 'left' ? 0 : 1, b = blades[bi];
    if (o.src.hand) {
      const w = o.hand.joints && o.hand.joints['wrist'], m = o.hand.joints && (o.hand.joints['middle-finger-phalanx-proximal'] || o.hand.joints['middle-finger-metacarpal']);
      if (!w || !m || !w.visible) continue;
      w.getWorldPosition(_jw); m.getWorldPosition(_jm);
      _v.subVectors(_jm, _jw).normalize();
      b.base.copy(_jw).addScaledVector(_v, 0.06);
      b.dir.copy(_v);
    } else {
      o.ctrl.matrixWorld.decompose(_v2, _q, _v);
      b.base.copy(_v2);
      b.dir.set(0, 0, -1).applyQuaternion(_q);
    }
    b.tip.copy(b.base).addScaledVector(b.dir, BLADE_LEN + 0.03);
    b.grp.position.copy(b.base);
    b.grp.quaternion.setFromUnitVectors(_v.set(0, 0, -1), b.dir);
    b.active = true; b.any = false;
  }
}
function poseBladesDesktop() {
  for (const b of blades) b.active = false;
  if (BOT) return; // bot kendi yerleştirir
  ray.setFromCamera(mouseNDC, camera);
  const t = (HITZ - ray.ray.origin.z) / ray.ray.direction.z;
  planeHit.copy(ray.ray.origin).addScaledVector(ray.ray.direction, t);
  const b = blades[1];
  b.base.set(planeHit.x + 0.14, planeHit.y - 0.24, HITZ + 0.66);
  b.dir.subVectors(planeHit, b.base).normalize();
  b.tip.copy(b.base).addScaledVector(b.dir, BLADE_LEN + 0.03);
  b.grp.position.copy(b.base); b.grp.quaternion.setFromUnitVectors(_v.set(0, 0, -1), b.dir);
  b.active = true; b.any = true;
}
// Otomatik oyuncu (test için)
const botState = [{ rest: new THREE.Vector3(-0.55, 0.45, HITZ + 0.3) }, { rest: new THREE.Vector3(0.55, 0.45, HITZ + 0.3) }];
function poseBot(now) {
  for (const b of blades) {
    b.active = true; b.any = false;
    const target = active.find(n => n.kind === 'n' && !n.done && n.hand === b.i && n.t - now < 0.03 && n.t - now > -0.15);
    if (target) {
      const d = target.dir === D_ANY ? [0, -1] : DIRS[target.dir];
      b.pBase.set(target.x - d[0] * 0.32, target.y - d[1] * 0.32, target.z + 0.55);
      b.pTip.set(target.x - d[0] * 0.32, target.y - d[1] * 0.32, target.z - 0.45);
      b.base.set(target.x + d[0] * 0.32, target.y + d[1] * 0.32, target.z + 0.55);
      b.tip.set(target.x + d[0] * 0.32, target.y + d[1] * 0.32, target.z - 0.45);
      b.botCut = true;
    } else {
      const r = botState[b.i].rest;
      b.base.copy(r); b.tip.copy(r).add(_v.set(0, 0.1, -1).normalize().multiplyScalar(BLADE_LEN));
      b.pBase.copy(b.base); b.pTip.copy(b.tip); b.botCut = false;
    }
    b.dir.subVectors(b.tip, b.base).normalize();
    b.grp.position.copy(b.base); b.grp.quaternion.setFromUnitVectors(_v.set(0, 0, -1), b.dir);
  }
  // duvardan kaç
  const w = activeWalls.find(w => w.z0 > -6 && w.z1 < 1.5);
  desktop.headX = lerp(desktop.headX, w ? -w.side * 0.45 : 0, 0.2);
}

// ---------------- Kesik denetimi ----------------
const segA = new THREE.Vector3(), segB = new THREE.Vector3(), np = new THREE.Vector3(), closest = new THREE.Vector3();
function segDist(a, b, p, out) {
  _v.subVectors(b, a); const l2 = _v.lengthSq();
  let t = l2 > 0 ? _v2.subVectors(p, a).dot(_v) / l2 : 0; t = clamp(t, 0, 1);
  out.copy(a).addScaledVector(_v, t); return out.distanceTo(p);
}
function checkCuts(b, dt, now) {
  if (!b.active) return;
  const SUB = 6;
  const minSpeed = b.any ? 0.7 : 1.1;
  for (const n of active) {
    if (n.done || n.z < -4 || n.z > 1.2) continue;
    const rad = n.kind === 'm' ? 0.19 : 0.28;
    for (let s = 1; s <= SUB; s++) {
      const f = s / SUB;
      segA.lerpVectors(b.pBase, b.base, f); segB.lerpVectors(b.pTip, b.tip, f);
      np.set(n.x, n.y, lerp(n.pz, n.z, f));
      const d = segDist(segA, segB, np, closest);
      if (d < rad) { resolveHit(n, b, closest, dt, now); break; }
    }
  }
}
function resolveHit(n, b, cp, dt, now) {
  if (b.any && n.kind === 'n' && Math.hypot(b.tip.x - b.pTip.x, b.tip.y - b.pTip.y) / Math.max(dt, 1e-3) < 0.7) return; // masaüstünde duran kılıç kesmez
  n.done = true;
  const pos = new THREE.Vector3(n.x, n.y, n.z);
  if (n.kind === 'm') {
    combo = 0; mult = Math.max(1, mult - 1); multProg = 0; addEnergy(-0.14 * chart.diff.drain);
    burst(pos, new THREE.Color(1, 0.2, 0.3), 0, 0, 40, 4); shock(pos, new THREE.Color(1, 0.2, 0.35));
    sfxThud(true); pulse(b.i, 1.0, 140); showJudge('kacti', pos); hudDirty = true; return;
  }
  const vx = (b.tip.x - b.pTip.x) / Math.max(dt, 1e-3), vy = (b.tip.y - b.pTip.y) / Math.max(dt, 1e-3);
  const sp = Math.hypot(vx, vy);
  const ux = sp > 1e-4 ? vx / sp : 0, uy = sp > 1e-4 ? vy / sp : -1;
  const colorOk = b.any || b.i === n.hand;
  let dirOk = true, ang = 0;
  if (n.dir !== D_ANY) { const r = DIRS[n.dir]; const c = clamp(ux * r[0] + uy * r[1], -1, 1); ang = Math.acos(c) * 180 / Math.PI; dirOk = ang <= chart.diff.tol; }
  const minSpeed = b.any ? 0.7 : 1.1;
  const col = COL[n.hand];
  if (!colorOk || !dirOk || sp < minSpeed) {
    spawnDebris(pos, -uy, ux, badMat, 4, chart.diff.speed);
    burst(pos, new THREE.Color(0.6, 0.6, 0.7), ux, uy, 12, 2);
    sfxCut(n.x, false, comp, n.t); sfxThud(false); pulse(b.i, 0.25, 50);
    registerMiss(n, sp < minSpeed ? 'yavas' : 'yanlis', pos); return;
  }
  const dirPart = n.dir === D_ANY ? 50 : 50 - 26 * (ang / chart.diff.tol);
  const spdPart = 30 * clamp((sp - minSpeed) / 2.6, 0, 1) + (b.any ? 10 : 0);
  const perp = Math.abs((n.x - cp.x) * uy - (n.y - cp.y) * ux);
  const cenPart = 20 * (1 - clamp(perp / 0.2, 0, 1));
  const cs = Math.round(clamp(dirPart + spdPart + cenPart, 10, 100));
  spawnDebris(pos, -uy, ux, bodyMat[n.hand], 6, chart.diff.speed);
  burst(pos, col, ux, uy, 28, 3.2);
  shock(pos, col);
  sfxCut(n.x, true, comp, n.t);
  pulse(b.i, cs >= 90 ? 0.75 : 0.5, cs >= 90 ? 45 : 30);
  registerHit(n, cs, pos, b);
}

// ---------------- Kare güncellemesi ----------------
const dummy = new THREE.Object3D();
const glyphOff = new THREE.Matrix4();
let lastT = performance.now(), elapsed = 0;
const sceneState = { energy: 0.3, beat: 0, rez: 0, colL: COL[0].clone(), colR: COL[1].clone() };

function updateNotes(now, dt) {
  const D = chart.diff, sp = D.speed;
  while (nextIdx < chart.notes.length && chart.notes[nextIdx].t - now < AHEAD) active.push(chart.notes[nextIdx++]);
  while (wallIdx < chart.walls.length && chart.walls[wallIdx].t - now < AHEAD + 0.5) {
    const w = chart.walls[wallIdx++]; w.mesh = wallPool.find(m => !m.visible); if (w.mesh) w.mesh.visible = true; w.hurtT = 0; activeWalls.push(w);
  }
  const cnt = [0, 0], dcnt = [0, 0]; let mc = 0;
  for (const n of active) {
    n.pz = n.z === -99 ? HITZ - (n.t - now + dt) * sp : n.z;
    n.z = HITZ - (n.t - now) * sp;
  }
  for (const b of blades) checkCuts(b, dt, now);
  const keep = [];
  for (const n of active) {
    if (!n.done && n.kind === 'n' && n.z > HITZ + 0.75) {
      n.done = true; registerMiss(n, 'kacti', new THREE.Vector3(n.x, n.y, Math.min(n.z, -0.3))); sfxThud(false);
    }
    if (!n.done && n.kind === 'm' && n.z > HITZ + 0.9) n.done = true;
    if (n.done) continue;
    keep.push(n);
    // ön yolda zıplayarak yerine oturma
    const lifeT = AHEAD - (n.t - now);
    const u = clamp(lifeT / 0.45, 0, 1), e = 1 - Math.pow(1 - u, 3);
    const y = lerp(0.15, n.y, e), x = lerp(n.x * 0.3, n.x, e);
    if (n.kind === 'm') {
      dummy.position.set(x, y, n.z); dummy.rotation.set(now * 1.3, now * 1.7, 0); dummy.scale.setScalar(1); dummy.updateMatrix();
      mineI.setMatrixAt(mc, dummy.matrix); mineCoreI.setMatrixAt(mc, dummy.matrix); mc++; continue;
    }
    const h = n.hand;
    const spin = (1 - e) * Math.PI;
    dummy.position.set(x, y, n.z); dummy.rotation.set(0, 0, n.ang + spin); dummy.scale.setScalar(0.6 + 0.4 * e); dummy.updateMatrix();
    const k = cnt[h]++;
    if (k >= MAXN) continue;
    bodyI[h].setMatrixAt(k, dummy.matrix); haloI[h].setMatrixAt(k, dummy.matrix);
    if (n.dir === D_ANY) dotI[h].setMatrixAt(dcnt[h]++, dummy.matrix);
    else arrowI[h].setMatrixAt(k - dcnt[h], dummy.matrix);
  }
  active = keep;
  for (const h of [0, 1]) {
    const c = Math.min(cnt[h], MAXN);
    bodyI[h].count = haloI[h].count = c; dotI[h].count = dcnt[h]; arrowI[h].count = Math.max(0, c - dcnt[h]);
    bodyI[h].instanceMatrix.needsUpdate = haloI[h].instanceMatrix.needsUpdate = arrowI[h].instanceMatrix.needsUpdate = dotI[h].instanceMatrix.needsUpdate = true;
  }
  mineI.count = mineCoreI.count = mc; mineI.instanceMatrix.needsUpdate = mineCoreI.instanceMatrix.needsUpdate = true;
  mineCoreMat.color.setRGB(1.4 + Math.sin(now * 10) * 0.5, 0.12, 0.3);

  // duvarlar
  const head = new THREE.Vector3(); camera.getWorldPosition(head);
  if (!isXR()) head.x += 0; // masaüstünde kamera zaten kayıyor
  let inWall = false;
  const keepW = [];
  for (const w of activeWalls) {
    w.z0 = -(w.t - now) * sp; w.z1 = w.z0 - w.dur * sp;
    if (w.z1 > 3) { if (w.mesh) w.mesh.visible = false; continue; }
    keepW.push(w);
    if (w.mesh) {
      const x0 = w.side < 0 ? -1.55 : 0.1, x1 = w.side < 0 ? -0.1 : 1.55;
      w.mesh.position.set((x0 + x1) / 2, 0, w.z0); w.mesh.scale.set(x1 - x0, 2.9, Math.max(0.1, w.z0 - w.z1));
    }
    const hx = head.x;
    const overlap = w.z0 > -0.15 && w.z1 < 0.15;
    const inside = w.side < 0 ? hx < 0.0 : hx > 0.0;
    if (overlap && inside) inWall = true;
  }
  activeWalls = keepW;
  if (inWall) { addEnergy(-0.45 * dt * chart.diff.drain); headHitT = 0.3; if (combo) { combo = 0; mult = Math.max(1, mult - 1); } pulse(0, 0.3, 30); pulse(1, 0.3, 30); }
  headHitT = Math.max(0, headHitT - dt);
  vig.material.opacity = Math.min(0.85, headHitT * 3);
}

function updateFX(dt, now) {
  for (const d of debris) {
    if (d.life <= 0) continue;
    d.life -= dt * 1.4;
    d.v.y -= 6 * dt;
    d.m.position.addScaledVector(d.v, dt);
    d.m.rotation.x += d.w.x * dt; d.m.rotation.y += d.w.y * dt; d.m.rotation.z += d.w.z * dt * 0.3;
    d.m.scale.setScalar(Math.max(0.01, d.life));
    if (d.life <= 0) d.m.visible = false;
  }
  for (let i = 0; i < SPK; i++) {
    if (spkLife[i] <= 0) continue;
    spkLife[i] -= dt;
    spkVel[i * 3 + 1] -= 3 * dt;
    spkPos[i * 3] += spkVel[i * 3] * dt; spkPos[i * 3 + 1] += spkVel[i * 3 + 1] * dt; spkPos[i * 3 + 2] += spkVel[i * 3 + 2] * dt;
    const f = Math.max(0, spkLife[i]);
    spkCol[i * 3] = spkBase[i * 3] * f; spkCol[i * 3 + 1] = spkBase[i * 3 + 1] * f; spkCol[i * 3 + 2] = spkBase[i * 3 + 2] * f;
    if (spkLife[i] <= 0) spkPos[i * 3 + 1] = -99;
  }
  spkGeo.attributes.position.needsUpdate = true; spkGeo.attributes.color.needsUpdate = true;
  for (const s of shocks) {
    if (s.life <= 0) continue;
    s.life -= dt * 2.6; s.m.scale.setScalar(1 + (1 - s.life) * 3.5); s.m.material.opacity = Math.max(0, s.life) * 0.9;
    if (s.life <= 0) s.m.visible = false;
  }
  for (const j of judges) {
    if (j.life <= 0) continue;
    j.life -= dt * 1.3; j.s.position.y += dt * 0.25; j.s.material.opacity = Math.min(1, j.life * 2);
    if (j.life <= 0) j.s.visible = false;
  }
}

function updateEnv(dt, now) {
  elapsed += dt;
  let e = 0.35, beat = 0, bpm = 100;
  if ((state === 'play' || state === 'paused') && comp) {
    const sec = comp.ev.sections.find(s => now >= s.t0 && now < s.t1);
    e = sec ? [0.2, 0.35, 0.65, 1][sec.energy] : 0.3;
    bpm = comp.song.bpm;
    const ph = now * bpm / 60; beat = now > 0 ? Math.exp(-(ph - Math.floor(ph)) * 5) : 0;
  } else { const ph = elapsed * 100 / 60; beat = Math.exp(-(ph - Math.floor(ph)) * 5) * 0.35; }
  sceneState.energy = lerp(sceneState.energy, e, 1 - Math.exp(-dt * 1.5));
  sceneState.rez = lerp(sceneState.rez, rezOn > 0 ? 1 : 0, 1 - Math.exp(-dt * 3));
  sceneState.beat = beat;
  for (const m of [skyMat, waterMat]) { const u = m.uniforms; u.uTime.value = elapsed; u.uBeat.value = beat; u.uEnergy.value = sceneState.energy; u.uRez.value = sceneState.rez; }
  waterMat.uniforms.uCam.value.setFromMatrixPosition(camera.matrixWorld);
  wallMat.uniforms.uTime.value = elapsed;
  const E = sceneState.energy, B = beat, R = sceneState.rez;
  for (let i = 0; i < 2; i++) trackMats[i].opacity = 0.35 + 0.45 * E + 0.4 * B * E;
  platEdge.material.opacity = 0.5 + 0.5 * B;
  platInner.material.opacity = 0.15 + 0.4 * B * E + 0.4 * R;
  // halkalar
  const spd = (state === 'play' && chart) ? chart.diff.speed * 0.9 : 3;
  const cA = new THREE.Color();
  for (let i = 0; i < RING_N; i++) {
    ringZ[i] += spd * dt;
    if (ringZ[i] > 2) ringZ[i] -= RING_N * RING_GAP;
    dummy.position.set(0, 1.4, ringZ[i]); dummy.rotation.set(0, 0, elapsed * 0.05 * (i % 2 ? 1 : -1)); dummy.scale.setScalar(1 + B * 0.04 * E); dummy.updateMatrix();
    rings.setMatrixAt(i, dummy.matrix);
    const fade = clamp((-ringZ[i] - 3) / 10, 0, 1);
    cA.copy(i % 2 ? COL[1] : COL[0]).lerp(new THREE.Color(0.85, 0.55, 1), R * 0.7).multiplyScalar(fade * (0.25 + 0.75 * E + B * E * 0.9));
    rings.setColorAt(i, cA);
  }
  rings.instanceMatrix.needsUpdate = true; rings.instanceColor.needsUpdate = true;
  for (let i = 0; i < lasers.length; i++) {
    const L = lasers[i];
    L.rotation.y = Math.sin(elapsed * 0.3 + i) * 0.5 + (i % 2 ? -0.35 : 0.35);
    L.rotation.x = 0.06 + Math.sin(elapsed * 0.5 + i * 1.7) * 0.05 + 0.12;
    L.material.opacity = (0.05 + 0.4 * E * E + 0.25 * B * E) * (i < 2 || E > 0.6 ? 1 : 0.3) + R * 0.3;
  }
  const dp = dust.geometry.attributes.position.array;
  for (let i = 2; i < dp.length; i += 3) { dp[i] += dt * (spd * 0.18); if (dp[i] > 8) dp[i] -= 168; }
  dust.geometry.attributes.position.needsUpdate = true;
  dust.material.size = 0.07 + B * 0.04 * E;
  for (let i = 0; i < 2; i++) {
    bodyMat[i].emissiveIntensity = 0.42 + 0.35 * B * E + 0.3 * R;
    haloMat[i].opacity = 0.32 + 0.3 * B * E + 0.25 * R;
  }
  renderer.toneMappingExposure = 1.0 + 0.12 * R + 0.05 * B * E;
}

function drawHud() {
  hud.score = score; hud.combo = combo; hud.mult = mult; hud.energy = energy; hud.rez = rez; hud.rezOn = rezOn;
  hud.prog = songDur ? clamp(songNow() / songDur, 0, 1) : 0;
  hud.acc = judged ? cutSum / judged : 100;
  if (isXR()) { hudL.redraw(); hudR.redraw(); }
  updateHtmlHud();
}

function updatePointers() {
  const menuish = panels.some(p => p.mesh.visible);
  for (const o of inputs) {
    o.laser.visible = false; o.cursor.visible = false;
    if (!o.src || !menuish) continue;
    const h = panelUnder(o);
    o.laser.visible = true;
    if (h) {
      o.laser.scale.z = h.dist; o.cursor.visible = true; o.cursor.position.copy(h.point); o.cursor.quaternion.copy(h.P.mesh.quaternion); o.cursor.position.z += 0.004;
      const id = h.b ? h.b.id : null;
      if (h.P.hover !== id || h.P.hoverBy !== o.i) { if (h.P.hover !== id) { h.P.hover = id; h.P.redraw(); if (id) pulse(o.handed === 'left' ? 0 : 1, 0.12, 12); } h.P.hoverBy = o.i; }
    } else { o.laser.scale.z = 3; }
  }
}
function pollButtons() {
  for (const o of inputs) {
    const gp = o.src && o.src.gamepad; if (!gp) continue;
    const b5 = gp.buttons[5] && gp.buttons[5].pressed, b4 = gp.buttons[4] && gp.buttons[4].pressed;
    if (b5 && !o.btn[5]) { if (state === 'play') pause(); else if (state === 'paused') resume(); }
    o.btn[5] = b5; o.btn[4] = b4;
  }
  // iki tetik birlikte de rezonansı başlatır
  const trig = inputs.filter(o => o.src && o.src.gamepad && o.src.gamepad.buttons[0] && o.src.gamepad.buttons[0].pressed).length;
  if (trig === 2) triggerRez();
}

function frame(t, xrFrame) {
  const dtRaw = (t - lastT) / 1000; lastT = t;
  const dt = clamp(dtRaw, 0.001, 0.05);
  const xr = isXR();
  const now = songNow();

  if (!xr) {
    desktop.headX = lerp(desktop.headX, (desktop.keys.KeyA || desktop.keys.ArrowLeft ? -0.45 : 0) + (desktop.keys.KeyD || desktop.keys.ArrowRight ? 0.45 : 0), BOT ? 0 : 0.2);
    camera.position.x = desktop.headX;
  }

  for (const b of blades) { b.pBase.copy(b.base); b.pTip.copy(b.tip); }
  if (xr) { poseBladesXR(dt); pollButtons(); }
  else if (BOT && state === 'play') poseBot(now);
  else poseBladesDesktop();
  for (const b of blades) {
    if (b.fresh && b.active) { b.pBase.copy(b.base); b.pTip.copy(b.tip); b.fresh = false; }
    if (!b.active) b.fresh = true;
    b.grp.visible = b.active;
    b.setColor(b.any ? COL_ANY : COL[b.i]);
    updateTrail(b);
  }

  if (state === 'play' && chart) {
    updateNotes(now, dt);
    if (rezOn > 0) { rezOn -= dt; if (rezOn <= 0) { rezOn = 0; hudDirty = true; } }
    // kılıçları çarpıştırma
    if (rez >= 1 && blades[0].active && blades[1].active && !blades[0].any) {
      segDist(blades[0].base, blades[0].tip, _jw.copy(blades[1].base).lerp(blades[1].tip, 0.5), closest);
      if (closest.distanceTo(_jw) < 0.06 || blades[0].base.distanceTo(blades[1].base) < 0.14) triggerRez();
    }
    if (BOT && rez >= 1) triggerRez();
    rezHint.mesh.visible = rez >= 1 && rezOn <= 0;
    if (rezHint.mesh.visible && !rezHint.drawn) { rezHint.redraw(); rezHint.drawn = true; }
    hudL.mesh.visible = hudR.mesh.visible = xr;
    if (failed) { failT += dt; if (failT > 2) finish(); }
    else if (now > songDur - 0.3) finish();
    hudTimer -= dt;
    if (hudDirty && hudTimer <= 0) { drawHud(); hudDirty = false; hudTimer = 0.08; }
    else if (!xr) { hudTimer2 = (hudTimer2 || 0) + dt; if (hudTimer2 > 0.25) { hudTimer2 = 0; updateHtmlHud(true); } }
  }
  if (xr) updatePointers();
  updateFX(dt, now);
  updateEnv(dt, now);
  renderer.render(scene, camera);
  stats.frames++; stats.ms += dtRaw * 1000;
}
let hudTimer2 = 0;
const stats = { frames: 0, ms: 0 };
renderer.setAnimationLoop(frame);

window.addEventListener('resize', () => {
  if (isXR()) return;
  camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ---------------- HTML arayüz ----------------
function songCardsHtml() {
  return SONGS.map((s, i) => {
    const b = store.get(bestKey(i, selDiff), null);
    return `<button class="song${i === selSong ? ' on' : ''}" data-i="${i}" aria-pressed="${i === selSong}">
      <span class="sw" style="--a:${s.color[0]};--b:${s.color[1]}"></span>
      <span class="st"><b>${s.name}</b><small>${s.style} · ${s.bpm} BPM</small></span>
      <span class="sb">${b ? `${b.rank} · ${b.score.toLocaleString('tr-TR')}` : 'yeni'}</span></button>`;
  }).join('');
}
function syncHtmlMenu() {
  $('songs').innerHTML = songCardsHtml();
  document.querySelectorAll('.diff button').forEach((b, i) => { b.classList.toggle('on', i === selDiff); b.setAttribute('aria-pressed', i === selDiff); });
  $('nofail').checked = noFail;
}
$('songs').addEventListener('click', e => { const b = e.target.closest('.song'); if (!b) return; initAudio(); press('song' + b.dataset.i); });
document.querySelectorAll('.diff button').forEach((b, i) => b.addEventListener('click', () => { initAudio(); press('diff' + i); }));
$('nofail').addEventListener('change', () => { noFail = $('nofail').checked; store.set('kn_nofail', noFail); menuP.redraw(); });
$('play').addEventListener('click', () => { initAudio(); desktop.on = true; showHtml(null); startSong(); });
$('again').addEventListener('click', () => { showHtml(null); startSong(); });
$('tomenu').addEventListener('click', () => toMenu());
$('presume').addEventListener('click', () => resume());
$('prestart').addEventListener('click', () => { showHtml(null); restart(); });
$('pquit').addEventListener('click', () => toMenu());
function showHtml(which) {
  if (isXR()) which = null;
  $('menu').classList.toggle('hide', which !== 'menu');
  $('results').classList.toggle('hide', which !== 'results');
  $('pause').classList.toggle('hide', which !== 'pause');
}
function setHtmlLoading(on) { $('loading').classList.toggle('hide', !on || isXR()); }
function showPlayUI(on) { $('hud').classList.toggle('hide', !on || isXR()); }
function updateHtmlHud() {
  $('hScore').textContent = score.toLocaleString('tr-TR');
  $('hCombo').textContent = combo;
  $('hMult').textContent = 'x' + (mult * (rezOn > 0 ? 2 : 1));
  $('hEnergy').style.width = (energy * 100).toFixed(1) + '%';
  $('hEnergy').classList.toggle('low', energy < 0.25);
  $('hRez').style.width = (rez * 100).toFixed(1) + '%';
  $('hRezTxt').textContent = rezOn > 0 ? 'Rezonans açık: puanlar iki katı' : rez >= 1 ? 'Rezonans hazır: Boşluk tuşu' : 'Rezonans';
  $('hProg').style.width = ((songDur ? clamp(songNow() / songDur, 0, 1) : 0) * 100).toFixed(1) + '%';
}
function showResultHtml(r) {
  $('rTitle').textContent = `${r.song} · ${r.diff}`;
  $('rRank').textContent = r.failed ? '✕' : r.rank;
  $('rRank').classList.toggle('fail', r.failed);
  $('rScore').textContent = r.score.toLocaleString('tr-TR');
  $('rLine').textContent = r.failed ? 'Enerji bitti. Bir daha dene!' : `İsabet %${r.acc.toFixed(1)} · En uzun kombo ${r.maxCombo} · ${r.hits}/${r.total} kristal`;
  $('rBadge').textContent = r.failed ? '' : r.fc ? 'TAM KOMBO' : r.newBest ? 'YENİ REKOR' : '';
  showHtml('results'); showPlayUI(false);
}
syncHtmlMenu();
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { buildWords(); menuP.redraw(); resultP.redraw(); });

// ---------------- WebXR ----------------
async function checkXR() {
  const info = $('xrinfo'), btn = $('vr');
  let inFrame = false;
  try { inFrame = window.self !== window.top; } catch (e) { inFrame = true; }
  const fp = document.featurePolicy || document.permissionsPolicy;
  let policyOk = true;
  try { if (fp && fp.allowsFeature) policyOk = fp.allowsFeature('xr-spatial-tracking'); } catch (e) {}
  const showNewTab = () => { const a = $('newtab'); try { a.href = window.location.href; a.hidden = false; } catch (e) {} };
  if (!window.isSecureContext) { info.textContent = 'VR için sayfa güvenli (https) bağlantıda açılmalı.'; info.className = 'bad'; return; }
  if (!navigator.xr) { info.textContent = 'Bu tarayıcıda WebXR yok. Quest 3 tarayıcısında aç ya da burada fareyle dene.'; info.className = 'bad'; return; }
  if (!policyOk) { info.textContent = 'VR bu pencerede kapalı (sayfa bir çerçevenin içinde). "Yeni sekmede aç" ile dene ya da fareyle oyna.'; info.className = 'bad'; showNewTab(); return; }
  let ok = false;
  try { ok = await navigator.xr.isSessionSupported('immersive-vr'); }
  catch (e) { info.textContent = 'VR izni bu pencerede verilmedi. "Yeni sekmede aç" ile dene.'; info.className = 'bad'; showNewTab(); return; }
  if (ok) { btn.disabled = false; info.textContent = 'Gözlük hazır. "VR\'a gir"e bas.'; info.className = 'ok'; }
  else { info.textContent = 'Bu cihazda VR gözlüğü bulunamadı. Quest 3 tarayıcısında aç ya da burada fareyle dene.'; info.className = 'bad'; if (inFrame) showNewTab(); }
}
$('vr').addEventListener('click', async () => {
  initAudio();
  try {
    const session = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'] });
    await renderer.xr.setSession(session);
    camera.position.set(0, 0, 0); camera.rotation.set(0, 0, 0); desktop.headX = 0;
    session.addEventListener('visibilitychange', () => { if (session.visibilityState !== 'visible') pause(); });
    session.addEventListener('end', () => {
      if (state === 'play' || state === 'paused' || state === 'loading') { stopSong(); clearField(); }
      if (actx && actx.state === 'suspended') actx.resume();
      state = 'menu'; for (const P of [...panels, hudL, hudR, rezHint]) P.mesh.visible = false;
      camera.position.set(0, 1.6, 0.25); camera.rotation.set(-0.1, 0, 0);
      camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix();
      showPlayUI(false); showHtml('menu'); syncHtmlMenu();
    });
    showHtml(null); showPlayUI(false);
    if (state !== 'menu') toMenu();
    menuP.mesh.visible = true; menuP.redraw();
    startPreview();
  } catch (e) {
    $('xrinfo').textContent = 'VR başlatılamadı: ' + (e && e.message ? e.message : e); $('xrinfo').className = 'bad';
  }
});
checkXR();

// Test kancaları
window.__kn = {
  get state() { return state; }, get score() { return score; }, get combo() { return combo; }, get energy() { return energy; },
  get hits() { return hits; }, get misses() { return misses; }, get chart() { return chart; }, get now() { return songNow(); },
  get active() { return active; }, stats, desktop, judgeCount, renderer, scene, camera, blades, inputs, press, startSong, comps, getBuffer, initAudio,
  select(s, d) { selSong = s; selDiff = d; menuP.redraw(); syncHtmlMenu(); }, lastResult: null, menuP, panels,
};
