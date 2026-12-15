// Son Mevzi — silah lazeri: yayıcıdan isabet noktasına ince kırmızı ışın + yüzeyde parlak nokta.
// Kare başına bellek ayırma yok. Işın: 1 mesh (34 tepe, görüş uzayında kalınlık; uzakta piksel altına inmez, enerjisi korunur),
// nokta: 1 sprite. İkisi de additive, derinlik yazmaz, ışın atma (raycast) dışında.
import * as THREE from './three.module.js';

const SEG = 16;
let beamGeo = null, dotTex = null;
// tüm lazerlerin paylaştığı ekran yüksekliği (piksel): masaüstünde tuval, VR'de göz görüntü alanı yüksekliği
const SHARED = { uVH: { value: 1080 } };
export function setLaserScreen(heightPx) { if (heightPx > 0) SHARED.uVH.value = heightPx; }

function makeBeamGeo() {
  // seg.x: 0..1 boy boyunca, seg.y: -1/1 yan
  const n = SEG + 1, seg = new Float32Array(n * 2 * 2), pos = new Float32Array(n * 2 * 3), idx = [];
  for (let i = 0; i < n; i++) { const t = i / SEG; seg.set([t, -1, t, 1], i * 4); }
  for (let i = 0; i < SEG; i++) { const a = i * 2, b = a + 1, c = a + 2, d = a + 3; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); // kullanılmaz (konum gölgelendiricide)
  g.setAttribute('seg', new THREE.BufferAttribute(seg, 2));
  g.setIndex(idx);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
  return g;
}
function makeDotTex() {
  const s = 64, c = document.createElement('canvas'); c.width = c.height = s; const g = c.getContext('2d'), m = s / 2;
  const gr = g.createRadialGradient(m, m, 0, m, m, m);
  gr.addColorStop(0, 'rgba(255,250,245,1)'); gr.addColorStop(0.07, 'rgba(255,190,170,1)'); gr.addColorStop(0.16, 'rgba(255,40,20,1)'); gr.addColorStop(0.3, 'rgba(255,16,8,0.55)');
  gr.addColorStop(0.55, 'rgba(255,8,4,0.16)'); gr.addColorStop(1, 'rgba(255,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, s, s);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

const VS = `
uniform vec3 uA; uniform vec3 uB; uniform float uW; uniform float uVH;
attribute vec2 seg;
varying float vAlong; varying float vSide; varying float vFade;
void main() {
  vec4 va = viewMatrix * vec4(uA, 1.0), vb = viewMatrix * vec4(uB, 1.0);
  vec3 vp = mix(va.xyz, vb.xyz, seg.x);
  vec3 ax = vb.xyz - va.xyz; ax = length(ax) > 1e-6 ? normalize(ax) : vec3(0.0, 0.0, -1.0);
  vec3 sd = cross(ax, vp); float l = length(sd); sd = l > 1e-7 ? sd / l : normalize(cross(ax, vec3(0.0, 1.0, 0.0)));
  float px = 2.0 * max(-vp.z, 0.01) / (projectionMatrix[1][1] * uVH); // bu derinlikte bir pikselin boyu
  float w = max(uW, px * 1.7);       // en az ~1.7 piksel: kenar yumuşatmasız VR'de kesik kesik titremesin
  vFade = pow(uW / w, 0.6);          // genişleyen ışın sönükleşir (yaklaşık enerji korunumu)
  vp += sd * seg.y * w * 0.5;
  vAlong = seg.x; vSide = seg.y;
  gl_Position = projectionMatrix * vec4(vp, 1.0);
}`;
const FS = `
uniform vec3 uColor; uniform float uI; uniform float uLen;
varying float vAlong; varying float vSide; varying float vFade;
void main() {
  float across = 1.0 - abs(vSide); across *= across;
  float d = vAlong * uLen;
  // yayıcıya yakın daha parlak (pus saçılması), boyunca hafif sönüm; ilk 1 cm yumuşak başlangıç
  float k = (0.28 + 0.72 * exp(-d * 0.35)) * smoothstep(0.0, 0.012, d);
  gl_FragColor = vec4(uColor * (uI * across * k * vFade), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// parent varsayılanı silah grubu: silah sahneden kalkınca/gizlenince lazer de gider. Işın gölgelendiricisi dünya uzayında çalışır.
export function createLaser(model, parent = model.group, opts = {}) {
  if (!beamGeo) beamGeo = makeBeamGeo();
  if (!dotTex) dotTex = makeDotTex();
  const col = new THREE.Color(opts.color ?? 0xff1a0a);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uA: { value: new THREE.Vector3() }, uB: { value: new THREE.Vector3(0, 0, -1) }, uW: { value: opts.width ?? 0.0012 }, uVH: SHARED.uVH, uColor: { value: col }, uI: { value: opts.intensity ?? 1.15 }, uLen: { value: 1 } },
    vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false
  });
  const beam = new THREE.Mesh(beamGeo, mat); beam.frustumCulled = false; beam.renderOrder = 4; beam.raycast = () => {}; beam.visible = false;
  const dm = new THREE.SpriteMaterial({ map: dotTex, color: new THREE.Color(opts.dotColor ?? 0xff3018).multiplyScalar(opts.dotIntensity ?? 1.6), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false, toneMapped: false });
  const dot = new THREE.Sprite(dm); dot.raycast = () => {}; dot.visible = false; dot.renderOrder = 5;
  parent.add(beam, dot);
  return { model, beam, dot, mat, emit: new THREE.Vector3(), end: new THREE.Vector3(), _t: new THREE.Vector3(), maxLen: opts.maxLen ?? 40, dotMin: opts.dotMin ?? 0.014, dotAng: opts.dotAng ?? 0.024, on: true };
}

export function setLaserVisible(L, v) { L.on = v; if (!v) { L.beam.visible = false; L.dot.visible = false; } }

// origin/dir: mermi ışını (fire() ile aynı), hitDist: isabet uzaklığı (yoksa null/Infinity), hitPoint/hitNormal isteğe bağlı,
// eye: göz (başlık) konumu — noktanın boyu ve yüzeyden göze doğru kaydırma için.
export function updateLaser(L, origin, dir, hitDist, hitPoint, hitNormal, eye) {
  if (!L.on || !L.model.group.visible) { L.beam.visible = false; L.dot.visible = false; return; }
  const pts = L.model.pts;
  L.emit.copy(pts.laser || pts.muzzle).applyMatrix4(L.model.group.matrixWorld);
  const hit = hitDist != null && isFinite(hitDist);
  if (hit) { if (hitPoint) L.end.copy(hitPoint); else L.end.copy(origin).addScaledVector(dir, hitDist); }
  else L.end.copy(origin).addScaledVector(dir, L.maxLen);
  const u = L.mat.uniforms;
  u.uA.value.copy(L.emit); u.uB.value.copy(L.end); u.uLen.value = L.emit.distanceTo(L.end);
  L.beam.visible = true;
  if (!hit) { L.dot.visible = false; return; }
  // nokta: yüzeyin hemen önünde, göze doğru biraz çekik (yüzeye gömülmesin)
  const t = L._t, de = eye ? L.end.distanceTo(eye) : u.uLen.value;
  const s = Math.max(L.dotMin, de * L.dotAng);
  L.dot.position.copy(L.end);
  if (hitNormal) L.dot.position.addScaledVector(hitNormal, 0.003);
  if (eye) { t.subVectors(eye, L.end).normalize(); L.dot.position.addScaledVector(t, s * 0.45); }
  else L.dot.position.addScaledVector(dir, -s * 0.45);
  if (L.dot.parent && L.dot.parent.isScene !== true) L.dot.parent.worldToLocal(L.dot.position);
  L.dot.scale.set(s, s, 1);
  L.dot.visible = true;
}
