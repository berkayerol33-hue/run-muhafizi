// Çevre: gökyüzü, güneş, deniz, arazi, bitki örtüsü, köy, deniz feneri, tekneler, martılar.
import * as THREE from './three.module.js';
import { HOLES, holeBounds, PLATEAU_Y, sm } from './courses.js';
import { rng, detailTexture, gravelTexture, grassCardTexture, houseTexture, stoneTextures } from './textures.js';

// ---------- gürültü ----------
function hash(x, z) { let h = x * 374761393 + z * 668265263; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
export function vnoise(x, z) {
  const x0 = Math.floor(x), z0 = Math.floor(z), tx = x - x0, tz = z - z0;
  const sx = tx * tx * (3 - 2 * tx), sz = tz * tz * (3 - 2 * tz);
  const a = hash(x0, z0), b = hash(x0 + 1, z0), c = hash(x0, z0 + 1), d = hash(x0 + 1, z0 + 1);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}
export function fbm(x, z, o = 4) { let s = 0, a = 0.5, f = 1; for (let i = 0; i < o; i++) { s += a * vnoise(x * f, z * f); f *= 2.03; a *= 0.5; } return s / (1 - Math.pow(0.5, o)); }

// ---------- arazi yüksekliği ----------
const PADS = HOLES.map(h => { const b = holeBounds(h); return { x0: b.x0 - 0.6, x1: b.x1 + 0.6, z0: b.z0 - 0.6, z1: b.z1 + 0.6 }; });
for (const h of HOLES) for (const w of (h.water || [])) {
  const c = Math.cos(h.place.yaw), s = Math.sin(h.place.yaw);
  const pts = [[w[0], w[1]], [w[2], w[1]], [w[0], w[3]], [w[2], w[3]]].map(([x, z]) => [h.place.x + c * x + s * z, h.place.z - s * x + c * z]);
  PADS.push({ x0: Math.min(...pts.map(p => p[0])) - 0.4, x1: Math.max(...pts.map(p => p[0])) + 0.4, z0: Math.min(...pts.map(p => p[1])) - 0.4, z1: Math.max(...pts.map(p => p[1])) + 0.4 });
}
const ISLANDS = [[-260, -90, 70, 26], [-330, 140, 95, 34], [-190, 210, 40, 12], [-420, -10, 60, 18]];
export const COAST = z => -34 + 4 * (fbm(z * 0.02 + 3.1, 1.7, 3) - 0.5) * 2 + 2 * Math.sin(z * 0.013);
export function terrainH(x, z) {
  const s = x - COAST(z);
  let land = PLATEAU_Y - 0.15 + 0.45 * (fbm(x * 0.07, z * 0.07, 3) - 0.5);
  land += Math.max(0, x - 14) * 0.16 * (0.7 + 0.5 * fbm(x * 0.012, z * 0.012 + 5, 3));
  land += 46 * sm(50, 220, x) * fbm(x * 0.005 + 2, z * 0.005, 4);
  land += 0.05 * Math.max(0, Math.abs(z + 8) - 34) * (0.6 + fbm(x * 0.02, z * 0.02, 2));
  const cliff = sm(-11, -0.5, s);
  const rock = 1.6 * (fbm(x * 0.25, z * 0.25, 3) - 0.5) * (cliff * (1 - cliff) * 4);
  let y = (-5 - 0.03 * Math.max(0, -s)) * (1 - cliff) + land * cliff + rock;
  for (const [cx, cz, R, H] of ISLANDS) {
    const d2 = ((x - cx) ** 2 + (z - cz) ** 2) / (R * R);
    if (d2 < 1) y = Math.max(y, -6 + (H + 6) * Math.pow(1 - d2, 1.6) * (0.75 + 0.5 * fbm(x * 0.03, z * 0.03, 3)));
  }
  // delik platformları: düz zemin
  let flat = 0;
  for (const p of PADS) {
    const dx = Math.max(p.x0 - x, 0, x - p.x1), dz = Math.max(p.z0 - z, 0, z - p.z1);
    flat = Math.max(flat, 1 - sm(0.0, 1.8, Math.hypot(dx, dz)));
  }
  return y * (1 - flat) + (PLATEAU_Y - 0.06) * flat;
}
function distToPads(x, z) {
  let m = 1e9;
  for (const p of PADS) { const dx = Math.max(p.x0 - x, 0, x - p.x1), dz = Math.max(p.z0 - z, 0, z - p.z1); m = Math.min(m, Math.hypot(dx, dz)); }
  return m;
}

// ---------- ışık ayarları ----------
export const PRESETS = {
  sunset: {
    label: 'Gün batımı', sunElev: 8.5, sunAz: 252, sunColor: [1.0, 0.66, 0.40], sunI: 3.4,
    zenith: [0.16, 0.30, 0.60], horizon: [1.0, 0.63, 0.40], ground: [0.38, 0.30, 0.24], hemiSky: [0.55, 0.62, 0.90], hemiGround: [0.42, 0.32, 0.24], hemiI: 0.95,
    exposure: 0.92, fogD: 0.0021, cloud: [1.0, 0.72, 0.55], water: [0.04, 0.16, 0.22],
  },
  noon: {
    label: 'Öğle', sunElev: 57, sunAz: 215, sunColor: [1.0, 0.97, 0.90], sunI: 3.3,
    zenith: [0.13, 0.36, 0.78], horizon: [0.70, 0.84, 0.96], ground: [0.45, 0.43, 0.38], hemiSky: [0.62, 0.74, 0.95], hemiGround: [0.42, 0.38, 0.30], hemiI: 1.05,
    exposure: 1.0, fogD: 0.0016, cloud: [1.0, 1.0, 1.0], water: [0.02, 0.20, 0.30],
  },
};
export function sunDir(p) {
  const e = p.sunElev * Math.PI / 180, a = p.sunAz * Math.PI / 180;
  // azimut: kuzeyden (−z) saat yönünde; batı = 270 → −x
  return new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)).normalize();
}

// ---------- gökyüzü ----------
const SKY_FN = /* glsl */`
uniform vec3 uZenith, uHorizon, uGround, uSunDir, uSunCol, uCloudCol; uniform float uTime;
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
vec3 skyColor(vec3 d, bool clouds){
  float y = d.y;
  float t = pow(clamp(y,0.0,1.0), 0.45);
  vec3 col = mix(uHorizon, uZenith, t);
  float sd = max(dot(d, uSunDir), 0.0);
  col += uSunCol * (pow(sd, 6.0)*0.35 + pow(sd, 64.0)*0.6);
  col = mix(col, uHorizon*0.95, (1.0 - smoothstep(-0.02, 0.08, y))*0.5);
  col = mix(col, uGround, (1.0 - smoothstep(-0.25, 0.0, y)));
  if (clouds && y > 0.015) {
    vec2 p = d.xz / (y + 0.08) * 1.6 + vec2(uTime*0.004, uTime*0.0015);
    float n = vn(p)*0.55 + vn(p*2.1+3.1)*0.3 + vn(p*4.3+7.7)*0.15;
    float c = smoothstep(0.52, 0.8, n) * smoothstep(0.015, 0.25, y);
    vec3 cc = uCloudCol * (0.75 + 0.6*pow(sd, 3.0)) + uZenith*0.15;
    col = mix(col, cc, c*0.85);
  }
  return col;
}`;
export function makeSky(p) {
  const uniforms = {
    uZenith: { value: new THREE.Color(...p.zenith) }, uHorizon: { value: new THREE.Color(...p.horizon) }, uGround: { value: new THREE.Color(...p.ground) },
    uSunDir: { value: sunDir(p) }, uSunCol: { value: new THREE.Color(...p.sunColor) }, uCloudCol: { value: new THREE.Color(...p.cloud) }, uTime: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize((modelMatrix*vec4(position,1.0)).xyz - cameraPosition); gl_Position = projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.0); }`,
    fragmentShader: SKY_FN + `varying vec3 vDir; void main(){ vec3 d=normalize(vDir); vec3 c=skyColor(d,true);
      float sd=dot(d,uSunDir); c += uSunCol*smoothstep(0.9993,0.9997,sd)*6.0;
      gl_FragColor=vec4(c,1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(2500, 32, 16), mat);
  m.frustumCulled = false; m.renderOrder = -10;
  m.onBeforeRender = (r, s, cam) => { m.position.copy(cam.getWorldPosition(_v)); };
  return m;
}
const _v = new THREE.Vector3();

// ---------- deniz ----------
export function makeSea(p) {
  // derinlik dokusu (kıyı köpüğü ve sığ renk için)
  const N = 256, SPAN = 360, CX = -60, CZ = -8;
  const data = new Uint8Array(N * N * 4);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = CX + (i / (N - 1) - 0.5) * SPAN, z = CZ + (j / (N - 1) - 0.5) * SPAN;
    const depth = Math.max(0, Math.min(1, -terrainH(x, z) / 6));
    const k = (j * N + i) * 4; data[k] = depth * 255; data[k + 3] = 255;
  }
  const dtex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  dtex.magFilter = dtex.minFilter = THREE.LinearFilter; dtex.needsUpdate = true;
  const uniforms = {
    uZenith: { value: new THREE.Color(...p.zenith) }, uHorizon: { value: new THREE.Color(...p.horizon) }, uGround: { value: new THREE.Color(...p.ground) },
    uSunDir: { value: sunDir(p) }, uSunCol: { value: new THREE.Color(...p.sunColor) }, uCloudCol: { value: new THREE.Color(...p.cloud) },
    uTime: { value: 0 }, uDeep: { value: new THREE.Color(...p.water) }, uDepth: { value: dtex },
    uDepthBox: { value: new THREE.Vector4(CX, CZ, SPAN, 0) }, uFog: { value: new THREE.Color(...p.horizon) }, uFogD: { value: p.fogD },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, fog: false,
    vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: SKY_FN + `
    uniform vec3 uDeep, uFog; uniform sampler2D uDepth; uniform vec4 uDepthBox; uniform float uFogD; varying vec3 vW;
    vec2 wave(vec2 p, vec2 dir, float k, float a, float s){ float ph = dot(p,dir)*k + uTime*s; return dir * (cos(ph)*a*k); }
    void main(){
      vec2 p = vW.xz;
      vec2 g = wave(p, normalize(vec2(0.8,0.6)), 0.55, 0.06, 1.3) + wave(p, normalize(vec2(-0.4,0.9)), 1.3, 0.025, 2.1)
             + wave(p, normalize(vec2(0.9,-0.3)), 2.9, 0.010, 3.1) + wave(p, normalize(vec2(-0.7,-0.6)), 6.1, 0.004, 4.3)
             + wave(p, normalize(vec2(0.2,1.0)), 11.0, 0.0018, 6.0);
      vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
      vec3 v = normalize(cameraPosition - vW);
      float dist = length(cameraPosition - vW);
      n = normalize(mix(n, vec3(0,1,0), smoothstep(60.0, 900.0, dist)));
      vec3 r = reflect(-v, n); r.y = abs(r.y);
      float fres = 0.02 + 0.98*pow(1.0 - max(dot(n, v), 0.0), 5.0);
      vec2 uv = (p - uDepthBox.xy) / uDepthBox.z + 0.5;
      float depth = (uv.x>0.0 && uv.x<1.0 && uv.y>0.0 && uv.y<1.0) ? texture2D(uDepth, uv).r : 1.0;
      vec3 shallow = vec3(0.10,0.45,0.42);
      vec3 body = mix(shallow, uDeep, smoothstep(0.0, 0.6, depth)) * (0.35 + 0.65*max(uSunDir.y,0.15)*1.6);
      vec3 col = mix(body, skyColor(r, false), fres);
      float spec = pow(max(dot(r, uSunDir), 0.0), 380.0);
      col += uSunCol * spec * 5.0;
      float foam = (1.0 - smoothstep(0.0, 0.12, depth)) * (0.55 + 0.45*sin(uTime*1.4 - depth*60.0 + p.x*0.3));
      col = mix(col, vec3(0.95,0.95,0.9)*(0.5+0.5*max(uSunDir.y,0.3)), clamp(foam,0.0,1.0)*0.7);
      float f = 1.0 - exp(-pow(uFogD*dist, 2.0));
      col = mix(col, uFog, f);
      gl_FragColor = vec4(col, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000, 1, 1).rotateX(-Math.PI / 2), mat);
  m.position.y = 0; m.receiveShadow = false;
  return m;
}

// ---------- geometri yardımcıları ----------
export function mergeGeos(geos) {
  const list = geos.map(g => g.index ? g.toNonIndexed() : g);
  const attrs = {}; let total = 0;
  for (const g of list) total += g.attributes.position.count;
  for (const name of ['position', 'normal', 'uv', 'color']) {
    if (!list.every(g => g.attributes[name])) continue;
    const size = list[0].attributes[name].itemSize, arr = new Float32Array(total * size); let o = 0;
    for (const g of list) { arr.set(g.attributes[name].array, o); o += g.attributes[name].array.length; }
    attrs[name] = new THREE.BufferAttribute(arr, size);
  }
  const out = new THREE.BufferGeometry();
  for (const k in attrs) out.setAttribute(k, attrs[k]);
  return out;
}
function colorize(g, c) {
  const n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c[0]; a[i * 3 + 1] = c[1]; a[i * 3 + 2] = c[2]; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
}
function lumpy(g, amt, seed, scale = 2.5) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + amt * (fbm(x * scale + seed, z * scale + y * 1.7, 2) - 0.5) * 2;
    p.setXYZ(i, x * k, y * k, z * k);
  }
  g.computeVertexNormals(); return g;
}

// ---------- arazi ağı ----------
export function makeTerrain(quality) {
  const N = quality === 'high' ? 200 : 150, R = 700, a = 0.1, CX = -8, CZ = -8;
  const warp = u => R * (a * u + (1 - a) * u * u * u);
  const pos = [], col = [], uv = [];
  const hs = [];
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    const x = CX + warp(i / N * 2 - 1), z = CZ + warp(j / N * 2 - 1);
    const y = terrainH(x, z); hs.push(y);
    pos.push(x, y, z); uv.push(x / 3, z / 3);
  }
  const idx = [];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const a0 = j * (N + 1) + i, b = a0 + 1, c = a0 + N + 1, d = c + 1;
    idx.push(a0, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  const nrm = g.attributes.normal;
  for (let k = 0; k < hs.length; k++) {
    const x = pos[k * 3], y = hs[k], z = pos[k * 3 + 2], ny = nrm.getY(k);
    const n1 = fbm(x * 0.05, z * 0.05, 3), n2 = vnoise(x * 0.4, z * 0.4);
    let c = [0.30 + 0.06 * n2, 0.42 + 0.05 * n2, 0.17];                       // yeşil çim
    const dry = sm(0.45, 0.75, n1) * 0.85 + sm(10, 30, y) * 0.4;
    c = mixc(c, [0.62, 0.55, 0.30], Math.min(1, dry));                        // kuru altın ot
    if (distToPads(x, z) < 2.2) c = mixc(c, [0.28, 0.40, 0.16], 0.5);
    const rockT = sm(0.86, 0.68, ny);
    c = mixc(c, [0.52 + 0.08 * n2, 0.46 + 0.07 * n2, 0.40], rockT);           // kaya
    c = mixc(c, [0.80, 0.72, 0.56], sm(1.6, 0.3, y) * (1 - rockT * 0.6));     // kum
    c = mixc(c, [0.42, 0.40, 0.34], sm(0.0, -2.5, y));                         // su altı
    col.push(...c);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, map: detailTexture(), roughness: 0.97, metalness: 0 });
  const m = new THREE.Mesh(g, mat);
  m.receiveShadow = true;
  return m;
}
const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// ---------- bitki örtüsü ----------
export function oliveGeos() {
  const r = rng(5), trunkParts = [], leafParts = [];
  // burgulu gövde + 3 dal
  const trunk = new THREE.CylinderGeometry(0.11, 0.2, 1.5, 7, 5); trunk.translate(0, 0.75, 0);
  const p = trunk.attributes.position;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i), a = y * 1.6; const x = p.getX(i), z = p.getZ(i); p.setXYZ(i, x * Math.cos(a) - z * Math.sin(a) + Math.sin(y * 2.1) * 0.12, y, x * Math.sin(a) + z * Math.cos(a)); }
  trunk.computeVertexNormals(); trunkParts.push(colorize(lumpy(trunk, 0.25, 2, 4), [0.36, 0.30, 0.24]));
  for (let k = 0; k < 3; k++) {
    const br = new THREE.CylinderGeometry(0.04, 0.08, 1.1, 5, 2); br.translate(0, 0.55, 0);
    br.rotateZ(0.6 + r() * 0.3); br.rotateY(k * 2.1 + r()); br.translate(0, 1.35, 0);
    trunkParts.push(colorize(br, [0.36, 0.30, 0.24]));
  }
  for (let k = 0; k < 9; k++) {
    const s = 0.55 + r() * 0.45, ico = new THREE.IcosahedronGeometry(s, 1);
    ico.scale(1, 0.62, 1);
    const ang = r() * 6.28, rad = 0.4 + r() * 0.9;
    ico.translate(Math.cos(ang) * rad, 2.0 + r() * 0.9, Math.sin(ang) * rad);
    const shade = 0.85 + r() * 0.25;
    leafParts.push(colorize(lumpy(ico, 0.32, k * 3, 3), [0.42 * shade, 0.50 * shade, 0.36 * shade]));
  }
  return { trunk: mergeGeos(trunkParts), leaves: mergeGeos(leafParts) };
}
function cypressGeo() {
  const pts = [];
  for (let i = 0; i <= 14; i++) { const t = i / 14; pts.push(new THREE.Vector2(Math.max(0.02, 0.55 * Math.sin(Math.PI * Math.pow(t, 0.75)) * (1 - t * 0.35)), t * 7.5)); }
  const g = new THREE.LatheGeometry(pts, 9); g.translate(0, 0.4, 0);
  return colorize(lumpy(g, 0.18, 9, 2), [0.18, 0.28, 0.14]);
}
function pineGeo() {
  const parts = [];
  const tr = new THREE.CylinderGeometry(0.12, 0.22, 4.5, 6); tr.translate(0, 2.25, 0); parts.push(colorize(tr, [0.33, 0.24, 0.18]));
  const r = rng(17);
  for (let k = 0; k < 6; k++) {
    const ico = new THREE.IcosahedronGeometry(1.0 + r() * 0.6, 1); ico.scale(1.3, 0.45, 1.3);
    const a = r() * 6.28, rad = r() * 1.4; ico.translate(Math.cos(a) * rad, 4.6 + r() * 0.8, Math.sin(a) * rad);
    parts.push(colorize(lumpy(ico, 0.3, k, 2), [0.20, 0.32, 0.16]));
  }
  return mergeGeos(parts);
}
function bushGeo(color, seed) {
  const parts = [], r = rng(seed);
  for (let k = 0; k < 4; k++) { const s = 0.25 + r() * 0.25, ico = new THREE.IcosahedronGeometry(s, 1); ico.translate((r() - 0.5) * 0.5, s * 0.6, (r() - 0.5) * 0.5); parts.push(colorize(lumpy(ico, 0.35, k + seed, 4), color)); }
  return mergeGeos(parts);
}
function lavenderGeo() {
  const parts = [], r = rng(33);
  const base = new THREE.IcosahedronGeometry(0.22, 1); base.scale(1, 0.6, 1); base.translate(0, 0.12, 0); parts.push(colorize(lumpy(base, 0.3, 1, 5), [0.36, 0.42, 0.32]));
  for (let k = 0; k < 14; k++) {
    const sp = new THREE.CylinderGeometry(0.012, 0.025, 0.16, 4); const a = r() * 6.28, rad = r() * 0.18;
    sp.rotateZ((r() - 0.5) * 0.5); sp.translate(Math.cos(a) * rad, 0.3 + r() * 0.08, Math.sin(a) * rad);
    parts.push(colorize(sp, [0.48, 0.38, 0.72]));
  }
  return mergeGeos(parts);
}
function rockGeo() { const g = new THREE.DodecahedronGeometry(0.6, 1); g.scale(1, 0.6, 0.85); return colorize(lumpy(g, 0.35, 4, 1.8), [0.62, 0.58, 0.52]); }

function scatter(count, seed, accept) {
  const r = rng(seed), out = []; let tries = 0;
  while (out.length < count && tries < count * 60) {
    tries++;
    const x = -60 + r() * 200, z = -90 + r() * 170;
    const y = terrainH(x, z);
    const s = accept(x, z, y, r);
    if (s) out.push({ x, y, z, s: typeof s === 'number' ? s : 1, rot: r() * 6.28, r: r() });
  }
  return out;
}
function instanced(geo, mat, items, scaleFn, cast = true) {
  const m = new THREE.InstancedMesh(geo, mat, items.length);
  const o = new THREE.Object3D(), c = new THREE.Color();
  items.forEach((it, i) => {
    o.position.set(it.x, it.y, it.z); o.rotation.set(0, it.rot, 0);
    const s = scaleFn ? scaleFn(it) : it.s; o.scale.set(s, s * (0.9 + it.r * 0.25), s); o.updateMatrix();
    m.setMatrixAt(i, o.matrix);
    c.setRGB(0.9 + it.r * 0.2, 0.9 + it.r * 0.15, 0.9 + (1 - it.r) * 0.15); m.setColorAt(i, c);
  });
  m.castShadow = cast; m.receiveShadow = true;
  m.computeBoundingSphere();
  return m;
}

export function makeVegetation(quality, windUniform) {
  const group = new THREE.Group();
  const leafMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: false });
  const barkMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  const hi = quality === 'high';
  const landOk = (x, z, y, minPad = 2.4) => y > 2.2 && distToPads(x, z) > minPad && !nearPath(x, z, 1.2);
  // zeytinler
  const olives = scatter(hi ? 70 : 45, 101, (x, z, y, r) => landOk(x, z, y, 3.0) && y < 30 && (x < 60 || r() < 0.3) ? 0.8 + r() * 0.5 : 0);
  const og = oliveGeos();
  group.add(instanced(og.trunk, barkMat, olives), instanced(og.leaves, leafMat, olives));
  // servi
  const cyps = scatter(hi ? 40 : 26, 202, (x, z, y, r) => landOk(x, z, y, 2.8) && (Math.abs(z + 8) > 30 || x > 14 || x < -26) ? 0.75 + r() * 0.5 : 0);
  group.add(instanced(cypressGeo(), leafMat, cyps));
  // tepelerdeki kızılçamlar
  const pines = scatter(hi ? 120 : 70, 303, (x, z, y, r) => y > 10 && x > 18 ? 0.9 + r() * 0.6 : 0);
  group.add(instanced(pineGeo(), leafMat, pines));
  // maki çalıları
  const bushes = scatter(hi ? 220 : 120, 404, (x, z, y, r) => landOk(x, z, y, 1.6) ? 0.7 + r() * 0.9 : 0);
  group.add(instanced(bushGeo([0.28, 0.36, 0.20], 8), leafMat, bushes));
  // lavanta: yol kenarları
  const lav = scatter(hi ? 160 : 90, 505, (x, z, y, r) => y > 2.2 && distToPads(x, z) > 0.9 && nearPath(x, z, 2.4) && !nearPath(x, z, 1.0) ? 0.9 + r() * 0.5 : 0);
  group.add(instanced(lavenderGeo(), leafMat, lav, null, false));
  // kayalar
  const rocks = scatter(hi ? 90 : 60, 606, (x, z, y, r) => y > -1 && distToPads(x, z) > 2.0 && !nearPath(x, z, 1.0) ? 0.4 + r() * 1.4 : 0);
  group.add(instanced(rockGeo(), barkMat, rocks));
  // çimen kartları
  const gmat = new THREE.MeshStandardMaterial({ map: grassCardTexture(), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.9, color: 0xe8f0d8 });
  gmat.onBeforeCompile = sh => {
    sh.uniforms.uWind = windUniform;
    sh.vertexShader = 'uniform float uWind;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float sway = position.y * position.y * 2.2;
      vec4 ip = instanceMatrix * vec4(0.0,0.0,0.0,1.0);
      transformed.x += sin(uWind*1.7 + ip.x*0.6 + ip.z*0.3) * 0.06 * sway;
      transformed.z += cos(uWind*1.3 + ip.z*0.5) * 0.04 * sway;`);
  };
  const card = new THREE.PlaneGeometry(0.5, 0.42); card.translate(0, 0.21, 0);
  const card2 = card.clone().rotateY(Math.PI / 2), card3 = card.clone().rotateY(Math.PI / 4);
  const tuft = mergeGeos([card, card2, card3]);
  const grass = scatter(hi ? 2600 : 1200, 707, (x, z, y, r) => y > 2.4 && y < 25 && distToPads(x, z) > 0.25 && !nearPath(x, z, 0.8) && Math.hypot(x + 8, z + 8) < 70 ? 0.7 + r() * 0.8 : 0);
  const gm = instanced(tuft, gmat, grass, null, false); gm.castShadow = false;
  group.add(gm);
  // gelincik ve papatyalar
  const fl = new THREE.OctahedronGeometry(0.035, 0); fl.translate(0, 0.28, 0);
  const stem = new THREE.CylinderGeometry(0.004, 0.004, 0.28, 3); stem.translate(0, 0.14, 0);
  const flowers = scatter(hi ? 700 : 350, 808, (x, z, y, r) => y > 2.4 && distToPads(x, z) > 0.3 && !nearPath(x, z, 0.7) && Math.hypot(x + 8, z + 8) < 55 ? 0.8 + r() * 0.5 : 0);
  const fmat = new THREE.MeshStandardMaterial({ roughness: 0.7 });
  const fm = instanced(fl, fmat, flowers, null, false), sm2 = instanced(colorize(stem, [0.3, 0.45, 0.2]), leafMat, flowers, null, false);
  const c = new THREE.Color();
  flowers.forEach((f, i) => { c.set(f.r < 0.45 ? 0xd8281e : f.r < 0.8 ? 0xf6f2e8 : 0xf2c230); fm.setColorAt(i, c); });
  group.add(fm, sm2);
  return group;
}

// ---------- yol ----------
let PATH_PTS = null;
function pathPoints() {
  if (PATH_PTS) return PATH_PTS;
  const pts = [];
  HOLES.forEach((h, i) => {
    const c = Math.cos(h.place.yaw), s = Math.sin(h.place.yaw);
    const side = (lx, lz) => [h.place.x + c * lx + s * lz, h.place.z - s * lx + c * lz];
    const b = holeBounds(h);
    // tee'nin arkasından başla, deliğin yanından geç
    pts.push(side(0, -1.4));
    pts.push(side(h.id === 9 ? -1.4 : Math.min(...h.outer.map(p => p[0])) - 1.2, (Math.max(...h.outer.map(p => p[1]))) * 0.5));
    pts.push(side(h.id === 9 ? -1.4 : Math.min(...h.outer.map(p => p[0])) - 1.2, Math.max(...h.outer.map(p => p[1])) + 1.4));
  });
  const v = pts.map(p => new THREE.Vector3(p[0], 0, p[1]));
  const curve = new THREE.CatmullRomCurve3(v, false, 'centripetal');
  PATH_PTS = curve.getSpacedPoints(400).map(p => [p.x, p.z]);
  return PATH_PTS;
}
function nearPath(x, z, d) { for (const p of pathPoints()) if ((p[0] - x) ** 2 + (p[1] - z) ** 2 < d * d) return true; return false; }

export function makePath() {
  const pts = pathPoints(), W = 0.75, pos = [], uv = [], idx = [];
  let acc = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    let dx = b[0] - a[0], dz = b[1] - a[1]; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
    const nx = -dz, nz = dx, [x, z] = pts[i];
    if (i > 0) acc += Math.hypot(x - pts[i - 1][0], z - pts[i - 1][1]);
    for (const s of [-1, 1]) {
      const px = x + nx * W * s, pz = z + nz * W * s;
      pos.push(px, terrainH(px, pz) + 0.035, pz); uv.push(s * 0.5 + 0.5, acc / 1.5);
    }
    if (i > 0) { const k = i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: gravelTexture(), roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 }));
  m.receiveShadow = true;
  return m;
}

// ---------- köy, fener, tekneler, duvarlar ----------
export function makeScenery() {
  const g = new THREE.Group(), r = rng(909);
  const whiteMat = new THREE.MeshStandardMaterial({ map: houseTexture(), roughness: 0.9 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xf6f3ee, roughness: 0.9 });
  // köy: doğudaki yamaçta badanalı evler
  const houses = [];
  for (let k = 0; k < 34; k++) {
    const x = 48 + r() * 55, z = -46 + r() * 70, y = terrainH(x, z);
    if (y < 9) continue;
    houses.push({ x, y, z, w: 3 + r() * 3, h: 2.6 + r() * 2.5, d: 3 + r() * 3, rot: Math.round(r() * 4) * Math.PI / 2 + (r() - 0.5) * 0.3, r: r() });
  }
  const box = new THREE.BoxGeometry(1, 1, 1); box.translate(0, 0.5, 0);
  const hm = new THREE.InstancedMesh(box, whiteMat, houses.length), o = new THREE.Object3D();
  houses.forEach((h, i) => { o.position.set(h.x, h.y - 0.6, h.z); o.rotation.set(0, h.rot, 0); o.scale.set(h.w, h.h + 0.6, h.d); o.updateMatrix(); hm.setMatrixAt(i, o.matrix); });
  hm.castShadow = hm.receiveShadow = true; g.add(hm);
  // mavi kubbeli küçük şapel
  const chapel = new THREE.Group();
  const cb = new THREE.Mesh(new THREE.BoxGeometry(4, 3.4, 5), roofMat); cb.position.y = 1.7;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1.5, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x2a64b0, roughness: 0.4, metalness: 0.1 }));
  dome.position.y = 3.4; const bell = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.2, 0.5), roofMat); bell.position.set(0, 4.3, 2.2);
  chapel.add(cb, dome, bell); chapel.position.set(36, terrainH(36, -30) - 0.2, -30); chapel.rotation.y = 0.4;
  chapel.traverse(m => { if (m.isMesh) { m.castShadow = m.receiveShadow = true; } }); g.add(chapel);

  // deniz feneri (uçurumda)
  const lh = new THREE.Group();
  const lz = 26, lx = COAST(lz) + 6, ly = terrainH(lx, lz);
  const towerPts = []; for (let i = 0; i <= 10; i++) towerPts.push(new THREE.Vector2(1.6 - i * 0.06, i * 1.1));
  const bands = new THREE.LatheGeometry(towerPts, 24);
  const bandTex = (() => { const c = document.createElement('canvas'); c.width = 8; c.height = 64; const x = c.getContext('2d'); for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#c8352d' : '#f4f1ea'; x.fillRect(0, i * 8, 8, 8); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const tower = new THREE.Mesh(bands, new THREE.MeshStandardMaterial({ map: bandTex, roughness: 0.6 }));
  const gallery = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 0.2, 24), new THREE.MeshStandardMaterial({ color: 0x2c2c2c, metalness: 0.6, roughness: 0.4 })); gallery.position.y = 11.1;
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 1.2, 16), new THREE.MeshStandardMaterial({ color: 0xfff1c0, emissive: 0xffd27a, emissiveIntensity: 2.5, roughness: 0.2 })); lantern.position.y = 11.8;
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.95, 0.9, 16), new THREE.MeshStandardMaterial({ color: 0x8b2a24, roughness: 0.5 })); cap.position.y = 12.85;
  const beam = new THREE.Mesh(new THREE.ConeGeometry(2.2, 40, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0xffe9b0, transparent: true, opacity: 0.12, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  beam.geometry.translate(0, -20, 0); beam.geometry.rotateZ(Math.PI / 2); beam.position.y = 11.8;
  const beamPivot = new THREE.Group(); beamPivot.add(beam); beamPivot.position.y = 0; lh.add(tower, gallery, lantern, cap, beamPivot);
  lh.position.set(lx, ly - 0.3, lz);
  lh.traverse(m => { if (m.isMesh && m !== beam) { m.castShadow = true; m.receiveShadow = true; } });
  g.add(lh);
  g.userData.beam = beamPivot;

  // yelkenliler
  const boats = [];
  for (let k = 0; k < 4; k++) {
    const b = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.CylinderGeometry(0.0, 0.8, 5, 4, 1).rotateZ(Math.PI / 2).scale(1, 0.5, 1), new THREE.MeshStandardMaterial({ color: k % 2 ? 0xf0ece2 : 0x2a4f7a, roughness: 0.6 }));
    hull.position.y = 0.2;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 6), new THREE.MeshStandardMaterial({ color: 0x777777 })); mast.position.y = 3.2;
    const sailGeo = new THREE.BufferGeometry(); sailGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.6, 0, 0, 6.0, 0, -2.6, 0.7, 0], 3)); sailGeo.computeVertexNormals();
    const sail = new THREE.Mesh(sailGeo, new THREE.MeshStandardMaterial({ color: 0xfaf7f0, side: THREE.DoubleSide, roughness: 0.8 }));
    b.add(hull, mast, sail);
    b.position.set(-110 - k * 70 - r() * 40, 0, -120 + k * 80 + r() * 40); b.rotation.y = r() * 6.28;
    b.userData.phase = r() * 6; boats.push(b); g.add(b);
  }
  g.userData.boats = boats;

  // plato kenarında kuru taş duvar
  const st = stoneTextures(false, 13);
  const wallMat = new THREE.MeshStandardMaterial({ map: st.map, normalMap: st.normal, roughness: 0.95 });
  const segs = [];
  for (let z = -40; z < 26; z += 1.6) {
    const x = COAST(z) + 9.5 + Math.sin(z * 0.2) * 0.6, y = terrainH(x, z);
    if (distToPads(x, z) < 1.5 || nearPath(x, z, 1.0)) continue;
    segs.push({ x, y, z, rot: Math.atan2(COAST(z + 1) - COAST(z - 1), 2) });
  }
  const wb = new THREE.BoxGeometry(0.55, 0.7, 1.7); wb.translate(0, 0.25, 0);
  const wm = new THREE.InstancedMesh(wb, wallMat, segs.length);
  segs.forEach((s, i) => { o.position.set(s.x, s.y, s.z); o.rotation.set(0, s.rot, 0); o.scale.set(1, 0.9 + (i % 3) * 0.08, 1); o.updateMatrix(); wm.setMatrixAt(i, o.matrix); });
  wm.castShadow = wm.receiveShadow = true; g.add(wm);

  // fenerli direkler (akşam ışığı) ve banklar
  const postMat = new THREE.MeshStandardMaterial({ color: 0x2b2b2b, metalness: 0.5, roughness: 0.5 });
  const glowMat = new THREE.MeshStandardMaterial({ color: 0xffe2a8, emissive: 0xffb860, emissiveIntensity: 1.0 });
  g.userData.glowMat = glowMat;
  const pp = pathPoints();
  for (let i = 10; i < pp.length; i += 26) {
    const [x, z] = pp[i]; const a = pp[Math.min(pp.length - 1, i + 1)], dx = a[0] - x, dz = a[1] - z, L = Math.hypot(dx, dz) || 1;
    const px = x - dz / L * 1.1, pz = z + dx / L * 1.1, y = terrainH(px, pz);
    if (distToPads(px, pz) < 0.6) continue;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.045, 1.6, 6), postMat); pole.position.set(px, y + 0.8, pz);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.22, 0.16), glowMat); lamp.position.set(px, y + 1.7, pz);
    pole.castShadow = true; g.add(pole, lamp);
  }
  return g;
}

// ---------- martılar ----------
export function makeGulls() {
  const g = new THREE.Group(), list = [];
  const mat = new THREE.MeshStandardMaterial({ color: 0xf2f2f0, side: THREE.DoubleSide, roughness: 0.8 });
  for (let k = 0; k < 6; k++) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.25, 0, 0, -0.3, -0.9, 0, 0, 0, 0, 0.25, 0, 0, -0.3, 0.9, 0, 0], 3));
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat); m.userData = { r: 25 + k * 9, h: 22 + k * 3, sp: 0.12 + k * 0.02, ph: k * 1.3, cx: -45 - k * 6, cz: -10 + k * 7 };
    list.push(m); g.add(m);
  }
  g.userData.list = list;
  return g;
}
export function updateGulls(g, t) {
  for (const m of g.userData.list) {
    const u = m.userData, a = t * u.sp + u.ph;
    m.position.set(u.cx + Math.cos(a) * u.r, u.h + Math.sin(t * 0.7 + u.ph) * 1.5, u.cz + Math.sin(a) * u.r);
    m.rotation.set(0, -a, 0.25);
    const f = Math.sin(t * 6 + u.ph) * 0.35, p = m.geometry.attributes.position;
    p.setY(2, f); p.setY(5, f); p.needsUpdate = true;
  }
}
