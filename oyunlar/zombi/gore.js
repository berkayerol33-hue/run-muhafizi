// Son Mevzi — kan, yara, iz, parça ve uzuv kopması (Ajan 4)
// Tamamen prosedürel. Hepsi sabit boyutlu havuzlar: atış başına bellek ayırma yok.
//  - damlacık + sis: tek InstancedBufferGeometry (1 çizim), hıza göre uzayan çizgi damlalar, yerçekimi/sürüklenme
//  - yer/duvar kan izleri: tek InstancedMesh (1 çizim), 4x4 atlas, kuruma (zamanla koyulaşır, matlaşır)
//  - beden yaraları: zombi başına 1 SkinnedMesh (zombinin iskeletini paylaşır), kapsüle sarılan ızgara, akan izler
//  - et/kemik parçaları: tek InstancedMesh (1 çizim); kopan uzuv: zombinin kendi ağından kesilen parça
import * as THREE from './three.module.js';
import * as T from './tex.js';
import * as ZB from './zombie.js';

const V3 = THREE.Vector3, rand = (a, b) => a + Math.random() * (b - a);
const UP = new V3(0, 1, 0);

export function createGore({ scene, W, ZONE, worldHit, torch = null, flash = null, perf = false, zombies = null }) {
  const G = { time: 0 };
  const uTime = { value: 0 };
  const _a = new V3(), _b = new V3(), _c = new V3(), _d = new V3(), _e = new V3(), _f = new V3(), _g = new V3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _s = new V3();
  const stats = { emitted: 0, landed: 0, decals: 0, updMs: 0 };
  G.stats = stats;

  // ---- zemin yüksekliği: alçak, yassı, geniş zemin ağlarına aşağı ışın; 0.25 m ızgarada önbellek (ilk ziyaretten sonra bellek ayırmaz)
  const groundMeshes = [], _box = new THREE.Box3();
  scene.updateMatrixWorld(true);
  scene.traverse(o => { if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || !o.geometry || !o.visible) return; const g = o.geometry; if (!g.boundingBox) g.computeBoundingBox(); _box.copy(g.boundingBox).applyMatrix4(o.matrixWorld); if (_box.max.y < 0.3 && _box.max.y - _box.min.y < 0.25 && _box.max.x - _box.min.x > 1.5 && _box.max.z - _box.min.z > 1.5) groundMeshes.push(o); });
  const GR = 0.25, GH = 120, GS = GH * 2, gCache = new Float32Array(GS * GS).fill(NaN), gRay = new THREE.Raycaster(); gRay.far = 2;
  const _down = new V3(0, -1, 0), _gro = new V3(), _hits = [];
  function groundY(x, z) {
    const cx = Math.floor(x / GR) + GH, cz = Math.floor(z / GR) + GH;
    if (cx < 0 || cz < 0 || cx >= GS || cz >= GS) return 0;
    const k = cx * GS + cz; let y = gCache[k];
    if (y !== y) { gRay.set(_gro.set((cx - GH + 0.5) * GR, 1.2, (cz - GH + 0.5) * GR), _down); _hits.length = 0; gRay.intersectObjects(groundMeshes, false, _hits); y = _hits.length ? Math.max(0, _hits[0].point.y) : 0; gCache[k] = y; }
    return y;
  }
  G.groundY = groundY;

  // ======================= 1) DAMLACIK + SİS =======================
  const PN = perf ? 1024 : 1536;
  const pPos = new Float32Array(PN * 3), pVel = new Float32Array(PN * 3), pPar = new Float32Array(PN * 4); // boyut, alfa, renk(0 koyu-1 açık kırmızı), tür(0 damla, 1 sis)
  const life = new Float32Array(PN), life0 = new Float32Array(PN), drag = new Float32Array(PN), grav = new Float32Array(PN), size0 = new Float32Array(PN), grow = new Float32Array(PN), alpha0 = new Float32Array(PN), stain = new Uint8Array(PN);
  let pNext = 0, pLive = 0;
  const pGeo = new THREE.InstancedBufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  pGeo.setIndex([0, 1, 2, 0, 2, 3]);
  const aPos = new THREE.InstancedBufferAttribute(pPos, 3).setUsage(THREE.DynamicDrawUsage), aVel = new THREE.InstancedBufferAttribute(pVel, 3).setUsage(THREE.DynamicDrawUsage), aPar = new THREE.InstancedBufferAttribute(pPar, 4).setUsage(THREE.DynamicDrawUsage);
  pGeo.setAttribute('iPos', aPos); pGeo.setAttribute('iVel', aVel); pGeo.setAttribute('iP', aPar);
  pGeo.instanceCount = PN;
  const pUni = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    uMinAng: { value: 0.0028 }, uShutter: { value: 0.012 }, uAmb: { value: new THREE.Color(0.16, 0.15, 0.15) },
    uTPos: { value: new V3() }, uTDir: { value: new V3(0, 0, -1) }, uTCos: { value: 0.93 }, uTI: { value: 0 }, uFPos: { value: new V3() }, uFI: { value: 0 }
  }]);
  const pMat = new THREE.ShaderMaterial({
    uniforms: pUni, transparent: true, depthWrite: false, fog: true, blending: THREE.NormalBlending,
    vertexShader: /* glsl */`
      attribute vec3 iPos; attribute vec3 iVel; attribute vec4 iP;
      uniform float uMinAng, uShutter; uniform vec3 uAmb, uTPos, uTDir, uFPos; uniform float uTCos, uTI, uFI;
      varying vec2 vUv; varying float vA, vShade, vKind, vSize, vLen; varying vec3 vLight;
      #include <fog_pars_vertex>
      void main() {
        if (iP.x <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
        vec4 mvPosition = modelViewMatrix * vec4(iPos, 1.0);
        float depth = max(0.05, -mvPosition.z);
        float size = max(iP.x, depth * uMinAng * (iP.w > 0.5 ? 3.0 : 1.0)); // uzakta da okunsun (VR 2-12 m)
        vec3 vv = (modelViewMatrix * vec4(iVel, 0.0)).xyz;
        vec2 sv = vv.xy - mvPosition.xy * (vv.z / mvPosition.z); // ekran düzlemindeki hız (perspektif doğru)
        float sl = length(sv);
        vec2 ax = sl > 1e-4 ? sv / sl : vec2(0.0, 1.0);
        float L = iP.w > 0.5 ? size : min(size + sl * uShutter, 0.55);
        vec2 px = vec2(ax.y, -ax.x);
        vec2 c = mvPosition.xy - ax * (L - size) * 0.5; // baş damlanın konumunda, kuyruk geride
        mvPosition.xy = c + px * position.x * size * 0.5 + ax * position.y * L * 0.5;
        gl_Position = projectionMatrix * mvPosition;
        vUv = position.xy; vA = iP.y; vShade = iP.z; vKind = iP.w; vSize = size; vLen = L;
        // basit aydınlatma: ortam + el feneri konisi + namlu alevi
        vec3 Lt = iPos - uTPos; float dl = length(Lt) + 1e-3; float cs = dot(Lt / dl, uTDir);
        float spot = smoothstep(uTCos, uTCos + 0.05, cs) * uTI / (1.0 + dl * dl * 0.06);
        vec3 Lf = iPos - uFPos; float fl = uFI / (1.0 + dot(Lf, Lf) * 1.5);
        vLight = uAmb + vec3(1.0, 0.96, 0.9) * spot * 0.028 + vec3(1.0, 0.7, 0.4) * fl * 0.03;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      varying vec2 vUv; varying float vA, vShade, vKind, vSize, vLen; varying vec3 vLight;
      #include <fog_pars_fragment>
      void main() {
        vec3 art = vec3(0.62, 0.018, 0.014), ven = vec3(0.16, 0.004, 0.007);
        vec3 col = mix(ven, art, vShade);
        float a;
        vec3 lit = min(vLight, vec3(1.1));
        if (vKind < 0.5) {
          // yuvarlak baş + incelen kuyruk (hız yönünde uzamış damla)
          vec2 p = vec2(vUv.x * vSize, vUv.y * vLen) * 0.5;
          float hy = (vLen - vSize) * 0.5, ty = -vLen * 0.5 + vSize * 0.12;
          float cy = clamp(p.y, ty, hy);
          float t = (hy - cy) / max(hy - ty, 1e-4);
          float rad = vSize * 0.5 * mix(1.0, 0.22, t);
          float d = length(vec2(p.x, p.y - cy));
          a = 1.0 - smoothstep(rad * 0.55, rad, d);
          a *= mix(1.0, 0.55, t);
          float rim = d / rad;
          col *= (0.65 + 0.35 * (1.0 - rim * rim)) * lit;
          // ıslak parlama: başın üst kenarında küçük beyazımsı nokta
          float hl = 1.0 - smoothstep(0.0, rad * 0.45, length(vec2(p.x + rad * 0.3, p.y - hy - rad * 0.3)));
          col += vec3(1.0, 0.8, 0.75) * hl * 0.35 * clamp(lit.r - 0.1, 0.0, 1.0) * (1.0 - t);
        } else {
          float r2 = dot(vUv, vUv);
          a = exp(-r2 * 3.0) * (1.0 - smoothstep(0.8, 1.0, sqrt(r2)));
          // isabet pufu (tür 2): karanlıkta da okunsun diye en az biraz ışık (VR 2-12 m geri bildirim)
          col *= (vKind > 1.5 ? max(lit, vec3(0.42, 0.36, 0.34)) : lit) * 0.6;
        }
        gl_FragColor = vec4(col, a * vA);
        if (gl_FragColor.a < 0.01) discard;
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`
  });
  const pMesh = new THREE.Mesh(pGeo, pMat); pMesh.frustumCulled = false; pMesh.renderOrder = 3; scene.add(pMesh);
  for (let i = 0; i < PN; i++) pPar[i * 4] = 0;

  // tek parçacık
  function emit1(x, y, z, vx, vy, vz, size, lt, kind, shade, dg, g, st, al = 1, gr = 0) {
    const i = pNext; pNext = (pNext + 1) % PN;
    if (life[i] <= 0) pLive++;
    pPos[i * 3] = x; pPos[i * 3 + 1] = y; pPos[i * 3 + 2] = z; pVel[i * 3] = vx; pVel[i * 3 + 1] = vy; pVel[i * 3 + 2] = vz;
    pPar[i * 4] = size; pPar[i * 4 + 1] = al; pPar[i * 4 + 2] = shade; pPar[i * 4 + 3] = kind;
    life[i] = life0[i] = lt; drag[i] = dg; grav[i] = g; size0[i] = size; grow[i] = gr; alpha0[i] = al; stain[i] = st ? 1 : 0;
    stats.emitted++;
    return i;
  }
  // koni içinde fışkırma: dir yönünde, spread (radyan benzeri), hız aralığı; küçük damlalar hızlı ve çabuk yavaşlar
  const _u = new V3(), _v = new V3();
  function basis(dir) { _u.set(1, 0, 0); if (Math.abs(dir.x) > 0.85) _u.set(0, 1, 0); _u.cross(dir).normalize(); _v.crossVectors(dir, _u); }
  function spurt(p, dir, n, vMin, vMax, spread, sMin, sMax, o = {}) {
    basis(dir);
    const shA = o.shA ?? 0.35, shB = o.shB ?? 1, stainP = o.stain ?? 0.35, lt = o.life ?? 1.6;
    for (let k = 0; k < n; k++) {
      const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * spread, ca = Math.cos(a) * r, sa = Math.sin(a) * r;
      _a.copy(dir).addScaledVector(_u, ca).addScaledVector(_v, sa).normalize();
      const f = Math.random(), size = sMin + (sMax - sMin) * f * f; // çoğu küçük
      const sp = vMin + (vMax - vMin) * Math.random() * (1.15 - f * 0.4);
      const dg = 0.5 + 3.2 * (1 - (size - sMin) / Math.max(1e-4, sMax - sMin)); // ince damla havada çabuk yavaşlar
      emit1(p.x + rand(-0.01, 0.01), p.y + rand(-0.01, 0.01), p.z + rand(-0.01, 0.01), _a.x * sp, _a.y * sp, _a.z * sp, size, lt * rand(0.7, 1.1), 0, rand(shA, shB), dg, -9.8, Math.random() < stainP && size > sMin + (sMax - sMin) * 0.25);
    }
  }
  function puff(p, dir, n, size, sp, lt, al = 0.5, gr = 2.5, shade = 0.3, kind = 1) {
    basis(dir);
    for (let k = 0; k < n; k++) {
      _a.copy(dir).addScaledVector(_u, rand(-0.6, 0.6)).addScaledVector(_v, rand(-0.6, 0.6)).normalize().multiplyScalar(sp * rand(0.4, 1.1));
      emit1(p.x, p.y, p.z, _a.x, _a.y, _a.z, size * rand(0.7, 1.2), lt * rand(0.7, 1.2), kind, shade * rand(0.6, 1.2), 3.5, -0.4, false, al, gr * rand(0.7, 1.3));
    }
  }
  G.spurt = spurt; G.puff = puff;

  // ======================= 2) YER/DUVAR KAN İZLERİ =======================
  const BA = T.bloodAtlas(perf ? 512 : 1024), BT = BA.tiles;
  const DN = perf ? 260 : 380, DSMALL = perf ? 150 : 230; // [0,DSMALL): küçük damla izleri, [DSMALL,DN): büyük sıçrama/gölcük
  let dNextS = 0, dNextB = DSMALL;
  const dGeo = new THREE.PlaneGeometry(1, 1);
  const iUv = new THREE.InstancedBufferAttribute(new Float32Array(DN * 4), 4).setUsage(THREE.DynamicDrawUsage), iBirth = new THREE.InstancedBufferAttribute(new Float32Array(DN), 1).setUsage(THREE.DynamicDrawUsage);
  dGeo.setAttribute('iUv', iUv); dGeo.setAttribute('iBirth', iBirth);
  const dMat = new THREE.MeshStandardMaterial({ map: BA.map, normalMap: BA.normalMap, normalScale: new THREE.Vector2(1.3, 1.3), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, roughness: 0.14, metalness: 0, envMapIntensity: 1.3 });
  dMat.onBeforeCompile = sh => {
    sh.uniforms.uTime = uTime;
    sh.vertexShader = 'attribute vec4 iUv; attribute float iBirth; varying float vAge; uniform float uTime;\n' + sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n vMapUv = uv * iUv.zw + iUv.xy; vNormalMapUv = vMapUv; vAge = uTime - iBirth;');
    sh.fragmentShader = 'varying float vAge;\n' + sh.fragmentShader
      .replace('#include <map_fragment>', '#include <map_fragment>\n float dry = smoothstep(6.0, 70.0, vAge); diffuseColor.rgb *= mix(1.0, 0.5, dry); diffuseColor.a *= smoothstep(0.0, 0.06, vAge);')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, 0.6, dry);');
  };
  dMat.customProgramCacheKey = () => 'gore-decal';
  const dMesh = new THREE.InstancedMesh(dGeo, dMat, DN); dMesh.frustumCulled = false; dMesh.renderOrder = 1; dMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  dMesh.receiveShadow = false; dMesh.castShadow = false;
  { const a = dMesh.instanceMatrix.array; for (let i = 0; i < DN; i++) a.fill(0, i * 16, i * 16 + 16); }
  scene.add(dMesh);
  let dDirty = false;
  const pools = []; // büyüyen gölcükler { i, t, dur, s0, s1, ex, ...}
  const decalRec = new Float32Array(DN * 10); // gölcük büyütme için taban: P(3) X(3) Y(3) yok -> matristen okunur
  // izi yerleştir: n yüzey normali, td teğet yön ipucu (gidiş yönü; boyu sx bu eksende), tile atlas karosu
  function putDecal(big, p, n, td, sx, sy, tile, lift = 0.003) {
    const i = big ? dNextB : dNextS;
    if (big) { dNextB++; if (dNextB >= DN) dNextB = DSMALL; } else { dNextS = (dNextS + 1) % DSMALL; }
    // teğet taban
    _e.copy(td).addScaledVector(n, -td.dot(n));
    if (_e.lengthSq() < 1e-6) { _e.set(1, 0, 0); if (Math.abs(n.x) > 0.8) _e.set(0, 0, 1); _e.addScaledVector(n, -_e.dot(n)).normalize(); const ang = Math.random() * 6.283; _f.crossVectors(n, _e); _e.multiplyScalar(Math.cos(ang)).addScaledVector(_f, Math.sin(ang)); }
    _e.normalize(); _f.crossVectors(n, _e);
    const a = dMesh.instanceMatrix.array, o = i * 16, lf = lift + Math.random() * 0.0015;
    a[o] = _e.x * sx; a[o + 1] = _e.y * sx; a[o + 2] = _e.z * sx; a[o + 3] = 0;
    a[o + 4] = _f.x * sy; a[o + 5] = _f.y * sy; a[o + 6] = _f.z * sy; a[o + 7] = 0;
    a[o + 8] = n.x; a[o + 9] = n.y; a[o + 10] = n.z; a[o + 11] = 0;
    a[o + 12] = p.x + n.x * lf; a[o + 13] = p.y + n.y * lf; a[o + 14] = p.z + n.z * lf; a[o + 15] = 1;
    const col = tile % 4, row = tile / 4 | 0, u = iUv.array;
    u[i * 4] = col / 4; u[i * 4 + 1] = 1 - (row + 1) / 4; u[i * 4 + 2] = 0.25; u[i * 4 + 3] = 0.25;
    iBirth.array[i] = G.time;
    // bu karoyu kullanan büyüyen gölcük varsa bırak
    for (let k = pools.length - 1; k >= 0; k--) if (pools[k].i === i) pools.splice(k, 1);
    dDirty = true; stats.decals++;
    return i;
  }
  function setDecalScale(i, sx, sy) {
    const a = dMesh.instanceMatrix.array, o = i * 16;
    const lx = Math.hypot(a[o], a[o + 1], a[o + 2]) || 1, ly = Math.hypot(a[o + 4], a[o + 5], a[o + 6]) || 1;
    a[o] *= sx / lx; a[o + 1] *= sx / lx; a[o + 2] *= sx / lx; a[o + 4] *= sy / ly; a[o + 5] *= sy / ly; a[o + 6] *= sy / ly; dDirty = true;
  }
  const pick = arr => arr[Math.random() * arr.length | 0];
  G.decalMesh = dMesh;

  // yere/duvara düşen damlanın izi: geliş açısı ve teğet hızla uzar
  let landBudget = 0;
  function landDrop(i, px, py, pz, nx, ny, nz) {
    if (landBudget <= 0) return; landBudget--; stats.landed++;
    const vx = pVel[i * 3], vy = pVel[i * 3 + 1], vz = pVel[i * 3 + 2], sp = Math.hypot(vx, vy, vz) + 1e-4;
    _c.set(nx, ny, nz); const vn = Math.abs(vx * nx + vy * ny + vz * nz) / sp; // 1 = dik
    const el = Math.min(3.2, 1 / Math.max(0.3, vn));
    const s = size0[i] * rand(2.2, 3.6) + 0.012;
    _b.set(px, py, pz); _d.set(vx, vy, vz);
    putDecal(false, _b, _c, _d, s * el, s, el > 1.5 ? BT.drop[1] : BT.drop[0], 0.0025);
  }

  // ======================= 3) PARÇACIK GÜNCELLEME =======================
  const COL = W.colliders, BAGY = W.bagTopY ?? 0.96;
  function bagGap(x, z) { for (const b of W.barricades) { const a = Math.atan2(x, -z); let dd = a - b.ang; while (dd > Math.PI) dd -= 6.2832; while (dd < -Math.PI) dd += 6.2832; if (Math.abs(dd) < 0.21) return true; } return false; }
  function updateParticles(dt) {
    if (pLive <= 0) return;
    landBudget = 10;
    let live = 0;
    for (let i = 0; i < PN; i++) {
      if (life[i] <= 0) continue;
      life[i] -= dt;
      if (life[i] <= 0) { pPar[i * 4] = 0; continue; }
      live++;
      const i3 = i * 3;
      if (pPar[i * 4 + 3] > 0.5) { // sis
        const k = 1 - life[i] / life0[i];
        pPos[i3] += pVel[i3] * dt; pPos[i3 + 1] += pVel[i3 + 1] * dt; pPos[i3 + 2] += pVel[i3 + 2] * dt;
        const dm = Math.exp(-drag[i] * dt); pVel[i3] *= dm; pVel[i3 + 1] = pVel[i3 + 1] * dm + grav[i] * dt; pVel[i3 + 2] *= dm;
        pPar[i * 4] = size0[i] * (1 + grow[i] * (1 - (1 - k) * (1 - k)));
        pPar[i * 4 + 1] = alpha0[i] * (1 - k) * Math.min(1, k * 12 + 0.3);
        continue;
      }
      const ox = pPos[i3], oy = pPos[i3 + 1], oz = pPos[i3 + 2];
      const dm = Math.exp(-drag[i] * dt);
      pVel[i3] *= dm; pVel[i3 + 2] *= dm; pVel[i3 + 1] = pVel[i3 + 1] * dm + grav[i] * dt;
      const x = ox + pVel[i3] * dt, y = oy + pVel[i3 + 1] * dt, z = oz + pVel[i3 + 2] * dt;
      pPos[i3] = x; pPos[i3 + 1] = y; pPos[i3 + 2] = z;
      if (life[i] < 0.2) pPar[i * 4 + 1] = life[i] / 0.2;
      const fy = y < 0.3 ? groundY(x, z) : 0;
      if (y <= fy + 0.002) { // zemin
        if (stain[i]) landDrop(i, x, fy, z, 0, 1, 0);
        life[i] = 0; pPar[i * 4] = 0; continue;
      }
      if (!stain[i]) continue;
      // engeller (eksen hizalı kutular): giriş yüzünü önceki konumdan bul
      let hit = false;
      for (let c = 0; c < COL.length; c++) {
        const b = COL[c];
        if (x < b.min.x || x > b.max.x || y < b.min.y || y > b.max.y || z < b.min.z || z > b.max.z) continue;
        let nx = 0, ny = 0, nz = 0, hx = x, hy = y, hz = z;
        if (oy > b.max.y) { ny = 1; hy = b.max.y; } else if (ox < b.min.x) { nx = -1; hx = b.min.x; } else if (ox > b.max.x) { nx = 1; hx = b.max.x; } else if (oz < b.min.z) { nz = -1; hz = b.min.z; } else if (oz > b.max.z) { nz = 1; hz = b.max.z; } else if (oy < b.min.y) { ny = -1; hy = b.min.y; } else { ny = 1; hy = b.max.y; }
        if (ny >= 0) landDrop(i, hx, hy, hz, nx, ny, nz);
        hit = true; break;
      }
      if (!hit && y < BAGY - 0.03) { // kum torbası halkası
        const r = Math.hypot(x, z);
        if (r > ZONE.r - 0.15 && r < ZONE.r + 0.15 && !bagGap(x, z)) { const s = Math.hypot(ox, oz) < r ? -1 : 1; landDrop(i, x, y, z, x / r * s, 0.25, z / r * s); hit = true; }
      }
      if (hit) { life[i] = 0; pPar[i * 4] = 0; }
    }
    pLive = live;
    aPos.needsUpdate = true; aVel.needsUpdate = true; aPar.needsUpdate = true;
  }
  G.drops = { get n() { return PN; }, life }; // eski test kancaları için (blood/spray)

  // ======================= 4) BEDEN YARALARI (SkinnedMesh) =======================
  const WA = T.woundAtlas(512), WT = WA.tiles;
  const WMAX = 18, GX = 3, GY = 4, WV = GX * GY; // yara başına 3x4 köşe ızgarası (kapsüle sarılır)
  const wMat = new THREE.MeshStandardMaterial({ map: WA.map, normalMap: WA.normalMap, normalScale: new THREE.Vector2(1.0, 1.0), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, roughness: 0.26, metalness: 0 });
  wMat.onBeforeCompile = sh => {
    sh.uniforms.uTime = uTime;
    sh.vertexShader = 'attribute vec3 aW; varying vec3 vW;\n' + sh.vertexShader
      .replace('#include <uv_vertex>', '#include <uv_vertex>\n vW = aW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n mvPosition.xyz += normalize(-mvPosition.xyz) * 0.008; gl_Position = projectionMatrix * mvPosition;');
    sh.fragmentShader = 'varying vec3 vW; uniform float uTime;\n' + sh.fragmentShader
      .replace('#include <map_fragment>', `#include <map_fragment>
        float wAge = uTime - vW.x, wDist = 0.75 - vW.y;
        float wRev = 0.06 + vW.z * (1.0 - exp(-wAge * 0.55));
        diffuseColor.a *= (wDist < 0.1) ? 1.0 : 1.0 - smoothstep(wRev - 0.05, wRev, wDist);
        diffuseColor.a *= smoothstep(0.0, 0.05, wAge);
        diffuseColor.rgb *= mix(1.0, 0.72, smoothstep(4.0, 40.0, wAge));`);
  };
  wMat.customProgramCacheKey = () => 'gore-wound';
  const wIndex = []; for (let w = 0; w < WMAX; w++) { const b = w * WV; for (let y = 0; y < GY - 1; y++) for (let x = 0; x < GX - 1; x++) { const i0 = b + y * GX + x; wIndex.push(i0, i0 + GX, i0 + 1, i0 + 1, i0 + GX, i0 + GX + 1); } }
  const wEntries = []; const WPOOL = 22;
  function newWoundEntry() {
    const n = WMAX * WV, g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aW', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage));
    const sw = new Float32Array(n * 4); for (let i = 0; i < n; i++) sw[i * 4] = 1; g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    g.setIndex(wIndex);
    const mesh = new THREE.SkinnedMesh(g, wMat); mesh.frustumCulled = false; mesh.renderOrder = 2; mesh.castShadow = false; mesh.receiveShadow = false;
    const recs = []; for (let i = 0; i < WMAX; i++) recs.push({ bone: null, p: new V3(), slot: i });
    return { mesh, z: null, next: 0, recs, t: 0 };
  }
  function releaseEntry(e) {
    if (e.z) { if (e.mesh.parent) e.mesh.parent.remove(e.mesh); if (e.z.gore === e) e.z.gore = null; if (e.z.wounds) e.z.wounds.length = 0; }
    e.z = null; e.next = 0; const pa = e.mesh.geometry.attributes.position; pa.array.fill(0); pa.needsUpdate = true;
  }
  function entryFor(z) {
    if (z.gore && z.gore.z === z) return z.gore;
    let e = null;
    for (const x of wEntries) if (!x.z || !x.z.mesh.parent) { e = x; break; }
    if (!e && wEntries.length < WPOOL) { e = newWoundEntry(); wEntries.push(e); }
    if (!e) { let best = -1; for (const x of wEntries) { const sc = x.z.dead ? 1000 + x.z.deadT : -x.t; if (sc > best || !e) { best = sc; e = x; } } }
    releaseEntry(e);
    e.z = z; e.t = G.time; z.gore = e; z.mesh.add(e.mesh);
    e.mesh.bind(z.mesh.skeleton, z.mesh.bindMatrix);
    return e;
  }
  // ---- kemik başına deri yarıçapı tablosu: kapsül ekseni çevresinde (eksen boyu x açı) ağın gerçek yüzeyi.
  // Yara bu yüzeye sarılır; beden şekli değişse de (başka ajanlar) deriye oturur. Geometri başına bir kez hesaplanır.
  const HB = ZB.HITBOX || [];
  const NT = 10, NA = 16, T0 = -0.3, T1 = 1.3;
  const radCache = new WeakMap(); // geometri -> Map(kemik -> tablo); geometri atılınca tablo da gider
  function radTable(z, boneName) {
    const geo = z.mesh.geometry; let gm = radCache.get(geo); if (!gm) { gm = new Map(); radCache.set(geo, gm); }
    let tb = gm.get(boneName); if (tb !== undefined) return tb;
    const key = boneName, radCache_ = gm;
    let hb = null; for (const x of HB) if (x.bone === boneName) { hb = x; break; }
    const sk = z.mesh.skeleton, bone = z.bones[boneName], bi = sk.bones.indexOf(bone);
    if (!hb || bi < 0 || !geo.attributes.skinIndex) { radCache_.set(key, null); return null; }
    const A = new V3(...hb.a), B = new V3(...hb.b), ax = new V3().subVectors(B, A), len = ax.length() || 0.01; ax.multiplyScalar(1 / len);
    const e1 = new V3(0, 0, 1); if (Math.abs(ax.z) > 0.9) e1.set(1, 0, 0); e1.addScaledVector(ax, -e1.dot(ax)).normalize(); const e2 = new V3().crossVectors(ax, e1);
    const r = new Float32Array(NT * NA).fill(-1), M = new THREE.Matrix4().copy(sk.boneInverses[bi]).multiply(z.mesh.bindMatrix);
    const P = geo.attributes.position, si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight, v = new V3(), w = new V3();
    for (let i = 0; i < P.count; i++) {
      let mb = si.getX(i), mw = sw.getX(i); if (sw.getY(i) > mw) { mw = sw.getY(i); mb = si.getY(i); } if (sw.getZ(i) > mw) { mw = sw.getZ(i); mb = si.getZ(i); } if (sw.getW(i) > mw) { mw = sw.getW(i); mb = si.getW(i); }
      if (mb !== bi) continue;
      v.fromBufferAttribute(P, i).applyMatrix4(M).sub(A);
      const t = v.dot(ax) / len; w.copy(v).addScaledVector(ax, -t * len); const rr = w.length(); if (rr < 1e-4) continue;
      const ti = Math.floor((t - T0) / (T1 - T0) * NT), ai = Math.floor((Math.atan2(w.dot(e2), w.dot(e1)) / 6.2832 + 0.5) * NA) % NA;
      if (ti < 0 || ti >= NT) continue; const k = ti * NA + ai; if (rr > r[k]) r[k] = rr;
    }
    // boş hücreleri komşulardan doldur, yoksa kapsül yarıçapı
    for (let pass = 0; pass < 4; pass++) for (let ti = 0; ti < NT; ti++) for (let ai = 0; ai < NA; ai++) { const k = ti * NA + ai; if (r[k] >= 0) continue; let s = 0, n = 0; for (const [dt, da] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) { const t2 = ti + dt; if (t2 < 0 || t2 >= NT) continue; const v2 = r[t2 * NA + (ai + da + NA) % NA]; if (v2 >= 0) { s += v2; n++; } } if (n) r[k] = s / n; }
    for (let k = 0; k < r.length; k++) if (r[k] < 0) r[k] = hb.r * 0.85;
    tb = { r, A, ax, len, e1, e2, bi }; radCache_.set(key, tb); return tb;
  }
  function radAt(tb, t, ang) { // çift doğrusal
    const ft = Math.max(0, Math.min(NT - 1.001, (t - T0) / (T1 - T0) * NT - 0.5)), fa = ((ang / 6.2832 + 0.5) * NA - 0.5 + NA) % NA;
    const t0 = ft | 0, a0 = fa | 0, a1 = (a0 + 1) % NA, wt = ft - t0, wa = fa - a0, R = tb.r;
    const r0 = R[t0 * NA + a0] * (1 - wa) + R[t0 * NA + a1] * wa, r1 = R[(t0 + 1) * NA + a0] * (1 - wa) + R[(t0 + 1) * NA + a1] * wa;
    return r0 * (1 - wt) + r1 * wt;
  }
  const _Li = new THREE.Matrix4(), _lp = new V3(), _ld = new V3(), _lu = new V3(), _R = new V3(), _U = new V3(), _N = new V3(), _w = new V3();
  // yerel noktayı deri yüzeyine taşı (yarıçap tablosu), normal = ışınsal
  function toSkin(tb, p, nOut, lift) {
    _w.copy(p).sub(tb.A); const t = _w.dot(tb.ax) / tb.len; _w.addScaledVector(tb.ax, -t * tb.len);
    const rr = _w.length(); if (rr < 1e-5) { nOut.copy(tb.e1); } else nOut.copy(_w).multiplyScalar(1 / rr);
    const ang = Math.atan2(nOut.dot(tb.e2), nOut.dot(tb.e1)), R = radAt(tb, t, ang) + lift;
    p.copy(tb.A).addScaledVector(tb.ax, t * tb.len).addScaledVector(nOut, R);
  }
  // yarayı vurulan kemiğe yapıştır; tile karosu, w genişlik (boy 2w; delik üstten 1/4'te)
  function addWound(z, h, dir, w, tile, runLen = 0.62) {
    const bone = z.bones[h.bone], sk = z.mesh.skeleton; if (!bone || !sk) return;
    const tb = radTable(z, h.bone), bi = tb ? tb.bi : sk.bones.indexOf(bone); if (bi < 0) return;
    const e = entryFor(z);
    bone.updateWorldMatrix(true, false);
    // her şey kemiğin yerel (dinlenme) uzayında: isabet noktası, yön, dünya yukarısı
    _Li.copy(bone.matrixWorld).invert();
    _lp.copy(h.point).applyMatrix4(_Li); _ld.copy(dir).transformDirection(_Li); _lu.copy(UP).transformDirection(_Li);
    const sc = 1 / (bone.matrixWorld.getMaxScaleOnAxis() || 1);
    if (tb) toSkin(tb, _lp, _N, 0.002); else _N.copy(_ld).negate();
    // teğet taban: U = yukarının yüzeydeki izdüşümü (akıntı aşağı)
    _U.copy(_lu).addScaledVector(_N, -_N.dot(_lu)); if (_U.lengthSq() < 0.02) _U.copy(_ld).addScaledVector(_N, -_N.dot(_ld)); _U.normalize();
    _R.crossVectors(_U, _N).normalize();
    const rot = rand(-0.2, 0.2), cr = Math.cos(rot), sr = Math.sin(rot); _a.copy(_U).multiplyScalar(cr).addScaledVector(_R, sr); _R.multiplyScalar(cr).addScaledVector(_U, -sr); _U.copy(_a);
    // yerel -> bağ uzayı (sabit): inv(bindMatrix) * inv(boneInverse)
    _m.copy(sk.boneInverses[bi]).multiply(e.mesh.bindMatrix); _m2.copy(_m).invert();
    const slot = e.next; e.next = (e.next + 1) % WMAX;
    const ga = e.mesh.geometry.attributes, pos = ga.position.array, nor = ga.normal.array, uv = ga.uv.array, aw = ga.aW.array, si = ga.skinIndex.array;
    const col = tile % WA.cols, row = tile / WA.cols | 0, u0 = col / WA.cols, v0 = 1 - (row + 1) / WA.rows, du = 1 / WA.cols, dv = 1 / WA.rows;
    const ww = w * sc, hgt = ww * 2, birth = G.time;
    for (let gy = 0; gy < GY; gy++) for (let gx = 0; gx < GX; gx++) {
      const vi = slot * WV + gy * GX + gx, lu = gx / (GX - 1), lv = 1 - gy / (GY - 1);
      _a.copy(_lp).addScaledVector(_R, (lu - 0.5) * ww).addScaledVector(_U, (lv - 0.75) * hgt);
      if (tb) toSkin(tb, _a, _cn, 0.003); else _cn.copy(_N);
      _a.applyMatrix4(_m2); _cn.transformDirection(_m2);
      pos[vi * 3] = _a.x; pos[vi * 3 + 1] = _a.y; pos[vi * 3 + 2] = _a.z;
      nor[vi * 3] = _cn.x; nor[vi * 3 + 1] = _cn.y; nor[vi * 3 + 2] = _cn.z;
      uv[vi * 2] = u0 + lu * du; uv[vi * 2 + 1] = v0 + lv * dv;
      aw[vi * 3] = birth; aw[vi * 3 + 1] = lv; aw[vi * 3 + 2] = runLen * rand(0.75, 1.1);
      si[vi * 4] = bi;
    }
    ga.position.needsUpdate = ga.normal.needsUpdate = ga.uv.needsUpdate = ga.aW.needsUpdate = ga.skinIndex.needsUpdate = true;
    // damlama için kayıt (kemik yerel konumu, deri üstü)
    const rec = e.recs[slot]; rec.bone = bone; rec.p.copy(_lp);
    const ws = z.wounds || (z.wounds = []); const k = ws.indexOf(rec); if (k >= 0) ws.splice(k, 1); ws.push(rec); if (ws.length > WMAX) ws.shift();
  }
  const _cn = new V3();
  G.addWound = addWound;

  // ======================= 5) ET / KEMİK PARÇALARI =======================
  const CN = perf ? 32 : 56;
  const cGeo = (() => {
    const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position, n = p.count, col = new Float32Array(n * 3);
    const key = (x, y, z) => `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`, off = new Map(); let s = 91;
    const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    for (let i = 0; i < n; i++) { const k = key(p.getX(i), p.getY(i), p.getZ(i)); if (!off.has(k)) off.set(k, [0.6 + r() * 0.7, r()]); const [f, c] = off.get(k); p.setXYZ(i, p.getX(i) * f, p.getY(i) * f * 0.75, p.getZ(i) * f); const v = 0.55 + c * 0.6; col[i * 3] = v; col[i * 3 + 1] = v * (0.7 + c * 0.3); col[i * 3 + 2] = v * (0.7 + c * 0.3); }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals(); return g;
  })();
  const cMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0 });
  const cMesh = new THREE.InstancedMesh(cGeo, cMat, CN); cMesh.frustumCulled = false; cMesh.castShadow = false; cMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const cCol = new THREE.Color();
  for (let i = 0; i < CN; i++) { cMesh.setColorAt(i, cCol.setRGB(0.3, 0.02, 0.02)); }
  scene.add(cMesh);
  const chunks = []; for (let i = 0; i < CN; i++) chunks.push({ on: false, p: new V3(), v: new V3(), q: new THREE.Quaternion(), w: new V3(), s: new V3(), life: 0, rest: false, smear: 0, drip: 0, kind: 0 });
  let cNext = 0, cLive = 0;
  const CK = [[0.32, 0.025, 0.02], [0.56, 0.4, 0.33], [0.06, 0.045, 0.035], [0.5, 0.06, 0.05]]; // et, kemik, saçlı deri, açık et
  function chunk(p, vel, size, kind) {
    const c = chunks[cNext], i = cNext; cNext = (cNext + 1) % CN;
    if (!c.on) cLive++;
    c.on = true; c.rest = false; c.p.copy(p); c.v.copy(vel); c.life = rand(12, 16); c.smear = kind === 1 ? 0 : 2; c.drip = 0; c.kind = kind;
    c.q.setFromEuler(_eul.set(rand(0, 6), rand(0, 6), rand(0, 6))); c.w.set(rand(-18, 18), rand(-18, 18), rand(-18, 18));
    if (kind === 1) c.s.set(size * rand(1, 1.6), size * rand(0.25, 0.45), size * rand(0.8, 1.3)); // kafatası kabuğu: yassı
    else c.s.set(size * rand(0.7, 1.3), size * rand(0.6, 1.1), size * rand(0.7, 1.3));
    const k = CK[kind]; cMesh.setColorAt(i, cCol.setRGB(k[0] * rand(0.8, 1.2), k[1] * rand(0.8, 1.2), k[2] * rand(0.8, 1.2))); cMesh.instanceColor.needsUpdate = true;
  }
  const _eul = new THREE.Euler(), _wq = new THREE.Quaternion();
  function stepBody(o, dt, rad, onBounce) { // parça ve uzuv için ortak basit fizik
    o.v.y -= 9.8 * dt; const dm = Math.exp(-0.25 * dt); o.v.x *= dm; o.v.z *= dm;
    o.p.addScaledVector(o.v, dt);
    const wl = o.w.length(); if (wl > 1e-3) { _wq.setFromAxisAngle(_a.copy(o.w).multiplyScalar(1 / wl), wl * dt); o.q.premultiply(_wq); }
    let floor = groundY(o.p.x, o.p.z) + rad;
    for (let c = 0; c < COL.length; c++) { const b = COL[c]; if (b.max.y < 0.5 && o.p.x > b.min.x && o.p.x < b.max.x && o.p.z > b.min.z && o.p.z < b.max.z && o.p.y > b.max.y - 0.05) floor = b.max.y + rad; }
    if (o.p.y < floor) {
      o.p.y = floor; const vy = -o.v.y;
      if (vy > 0.5) onBounce(o, vy, floor - rad);
      o.v.y = vy > 0.8 ? vy * 0.28 : 0; o.v.x *= 0.55; o.v.z *= 0.55; o.w.multiplyScalar(0.5);
      if (vy < 0.8 && o.v.x * o.v.x + o.v.z * o.v.z < 0.05) { o.rest = true; o.w.set(0, 0, 0); }
    }
  }
  function chunkBounce(c, vy, fy) {
    const hs = Math.hypot(c.v.x, c.v.z);
    if (c.smear > 0 && c.kind !== 1) {
      c.smear--; _b.set(c.p.x, fy, c.p.z);
      if (hs > 0.6) { _d.set(c.v.x, 0, c.v.z); const L = Math.min(0.7, 0.12 + hs * 0.16); _b.addScaledVector(_d, 0.3 * L / hs); putDecal(true, _b, UP, _d, L, Math.max(0.06, c.s.x * 2.2), pick(BT.smear)); }
      else { const s = c.s.x * rand(3, 5) + 0.05; putDecal(false, _b, UP, _d.set(0, 0, 0), s, s, pick(BT.splat)); }
      if (vy > 1.5) spurt(_b.set(c.p.x, fy + 0.01, c.p.z), _d.set(c.v.x * 0.2, 1, c.v.z * 0.2).normalize(), 3, 0.6, 1.6, 0.7, 0.004, 0.009, { stain: 0.6, shA: 0.2, shB: 0.6 });
    }
  }
  function updateChunks(dt) {
    if (cLive <= 0) return;
    const arr = cMesh.instanceMatrix.array; let live = 0;
    for (let i = 0; i < CN; i++) {
      const c = chunks[i]; if (!c.on) continue;
      c.life -= dt;
      if (c.life <= 0) { c.on = false; arr.fill(0, i * 16, i * 16 + 16); continue; }
      live++;
      if (!c.rest) {
        stepBody(c, dt, c.s.y * 0.6, chunkBounce);
        if (c.kind !== 1 && c.v.lengthSq() > 1) { c.drip -= dt; if (c.drip < 0) { c.drip = 0.035; emit1(c.p.x, c.p.y, c.p.z, c.v.x * 0.3, c.v.y * 0.3, c.v.z * 0.3, rand(0.004, 0.008), 1.2, 0, rand(0.2, 0.5), 1.2, -9.8, Math.random() < 0.3); } }
      }
      const sk = c.life < 1 ? c.life : 1;
      _m.compose(c.p, c.q, _s.copy(c.s).multiplyScalar(sk)); _m.toArray(arr, i * 16);
    }
    cLive = live; cMesh.instanceMatrix.needsUpdate = true;
  }
  { const a = cMesh.instanceMatrix.array; a.fill(0); }

  // ======================= 6) KOPAN UZUV (zombinin kendi ağından) =======================
  const limbCache = new WeakMap(); const limbs = []; const LMAX = 6;
  function boneSet(root) { const s = new Set(); root.traverse(o => { if (o.isBone) s.add(o); }); return s; }
  function limbGeometry(z, rootName) {
    const geo = z.mesh.geometry; let gm = limbCache.get(geo); if (!gm) { gm = new Map(); limbCache.set(geo, gm); }
    const key = rootName, limbCache_ = gm; if (gm.has(key)) return gm.get(key);
    const sk = z.mesh.skeleton, root = z.bones[rootName], set = boneSet(root), ids = new Set();
    sk.bones.forEach((b, i) => { if (set.has(b)) ids.add(i); });
    const si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight, P = geo.attributes.position, N = geo.attributes.normal;
    const dom = v => { let bi = si.getX(v), bw = sw.getX(v); if (sw.getY(v) > bw) { bw = sw.getY(v); bi = si.getY(v); } if (sw.getZ(v) > bw) { bw = sw.getZ(v); bi = si.getZ(v); } if (sw.getW(v) > bw) { bi = si.getW(v); } return ids.has(bi); };
    const idx = geo.index, tri = idx ? idx.count / 3 : P.count / 3, keep = [];
    for (let t = 0; t < tri; t++) { const a = idx ? idx.getX(t * 3) : t * 3, b = idx ? idx.getX(t * 3 + 1) : t * 3 + 1, c = idx ? idx.getX(t * 3 + 2) : t * 3 + 2; if ((dom(a) ? 1 : 0) + (dom(b) ? 1 : 0) + (dom(c) ? 1 : 0) >= 2) keep.push(a, b, c); }
    if (!keep.length) { limbCache_.set(key, null); return null; }
    // bağ uzayı -> kök kemiğin yerel uzayı (dinlenme pozu)
    const ri = sk.bones.indexOf(root); _m.copy(sk.boneInverses[ri]).multiply(z.mesh.bindMatrix);
    const out = new THREE.BufferGeometry(), names = Object.keys(geo.attributes).filter(n => n !== 'skinIndex' && n !== 'skinWeight');
    const cen = new V3();
    for (const n of names) {
      const A = geo.attributes[n], is = A.itemSize, arr = new Float32Array(keep.length * is);
      for (let k = 0; k < keep.length; k++) for (let j = 0; j < is; j++) arr[k * is + j] = A.getComponent(keep[k], j);
      out.setAttribute(n, new THREE.BufferAttribute(arr, is, A.normalized));
    }
    const op = out.attributes.position; for (let k = 0; k < op.count; k++) { _a.fromBufferAttribute(op, k).applyMatrix4(_m); op.setXYZ(k, _a.x, _a.y, _a.z); cen.add(_a); }
    if (out.attributes.normal) { const on = out.attributes.normal; for (let k = 0; k < on.count; k++) { _a.fromBufferAttribute(on, k).transformDirection(_m); on.setXYZ(k, _a.x, _a.y, _a.z); } }
    cen.multiplyScalar(1 / op.count); out.translate(-cen.x, -cen.y, -cen.z); out.computeBoundingSphere();
    const res = { geo: out, cen }; limbCache_.set(key, res); return res;
  }
  function limbBounce(l, vy, fy) {
    if (l.smear > 0) { l.smear--; const hs = Math.hypot(l.v.x, l.v.z); _b.set(l.p.x, fy, l.p.z); _d.set(l.v.x, 0, l.v.z); if (hs > 0.5) putDecal(true, _b, UP, _d, Math.min(0.9, 0.2 + hs * 0.25), 0.13, pick(BT.smear)); else putDecal(true, _b, UP, _d, 0.22, 0.22, pick(BT.splat)); }
  }
  function sever(z, rootName, point, dir) {
    const root = z.bones[rootName]; if (!root) return;
    const lg = limbGeometry(z, rootName); if (!lg) return;
    let l = limbs.find(x => !x.on);
    if (!l) { if (limbs.length < LMAX) { l = { mesh: new THREE.Mesh(lg.geo, z.mesh.material), cap: new THREE.Mesh(stumpGeoL, stumpMat), p: new V3(), v: new V3(), q: new THREE.Quaternion(), w: new V3(), s: new V3(), on: false }; l.mesh.add(l.cap); l.mesh.castShadow = true; limbs.push(l); } else { l = limbs[0]; for (const x of limbs) if (x.life < l.life) l = x; } }
    l.mesh.geometry = lg.geo; l.mesh.material = z.mesh.material;
    root.updateWorldMatrix(true, false); root.matrixWorld.decompose(_a, l.q, l.s);
    l.p.copy(lg.cen).applyMatrix4(root.matrixWorld); l.mesh.scale.copy(l.s);
    l.cap.position.copy(lg.cen).negate(); l.cap.rotation.set(0, 0, 0); l.cap.scale.setScalar(0.9);
    l.v.copy(dir).multiplyScalar(rand(1.4, 2.6)).add(_b.set(rand(-0.6, 0.6), rand(1.2, 2.4), rand(-0.6, 0.6)));
    l.w.set(rand(-9, 9), rand(-4, 4), rand(-9, 9)); l.life = 16; l.on = true; l.rest = false; l.smear = 3; l.leak = 2.6; l.dripT = 0;
    if (!l.mesh.parent) scene.add(l.mesh); l.mesh.visible = true;
    // kesik yerinde patlama
    spurt(point, dir, 40, 1.5, 5.5, 0.55, 0.004, 0.016, { stain: 0.45, shA: 0.4 });
    spurt(point, UP, 18, 1.0, 3.2, 0.8, 0.004, 0.012, { stain: 0.4 });
    puff(point, dir, 3, 0.15, 1.0, 0.55, 0.5, 2.6, 0.35, 2);
    for (let i = 0; i < 4; i++) chunk(point, _b.set(rand(-1.5, 1.5), rand(1, 3), rand(-1.5, 1.5)).addScaledVector(dir, 1.6), rand(0.014, 0.03), i === 0 ? 3 : 0);
    chunk(point, _b.set(rand(-1, 1), rand(1.5, 3), rand(-1, 1)), 0.014, 1);
  }
  function updateLimbs(dt) {
    for (const l of limbs) {
      if (!l.on) continue;
      l.life -= dt; if (l.life <= 0) { l.on = false; l.mesh.visible = false; continue; }
      if (!l.rest) stepBody(l, dt, 0.05 * l.s.y, limbBounce);
      if (l.rest) { // yere yatır: kemik ekseni yataya
        _a.set(0, 1, 0).applyQuaternion(l.q); if (Math.abs(_a.y) > 0.05) { _b.set(_a.x, 0, _a.z); if (_b.lengthSq() < 1e-4) _b.set(1, 0, 0); _q.setFromUnitVectors(_a, _b.normalize()); _wq.identity().slerp(_q, Math.min(1, dt * 6)); l.q.premultiply(_wq); }
      }
      if (l.life < 2) l.p.y -= dt * 0.03;
      l.mesh.position.copy(l.p); l.mesh.quaternion.copy(l.q);
      if (l.leak > 0) { // kesikten sızıntı
        l.leak -= dt; l.dripT -= dt;
        if (l.dripT < 0) { l.dripT = l.rest ? 0.25 : 0.03; l.cap.getWorldPosition(_a); emit1(_a.x, _a.y, _a.z, l.v.x * 0.4 + rand(-0.2, 0.2), l.v.y * 0.4 + rand(0, 0.3), l.v.z * 0.4 + rand(-0.2, 0.2), rand(0.005, 0.01), 1.2, 0, rand(0.3, 0.7), 1, -9.8, true); }
      }
    }
  }

  // ======================= 7) GÜDÜK (yırtık et + kemik ucu) =======================
  function mergeColored(parts) { // [{geo, color:[r,g,b], jitter}]
    let n = 0; const gs = parts.map(p => { const g = p.geo.index ? p.geo.toNonIndexed() : p.geo; n += g.attributes.position.count; return g; });
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3); let o = 0;
    gs.forEach((g, k) => { const P = g.attributes.position, N = g.attributes.normal, c = parts[k].color; for (let i = 0; i < P.count; i++, o++) { pos[o * 3] = P.getX(i); pos[o * 3 + 1] = P.getY(i); pos[o * 3 + 2] = P.getZ(i); nor[o * 3] = N.getX(i); nor[o * 3 + 1] = N.getY(i); nor[o * 3 + 2] = N.getZ(i); const j = 0.75 + Math.random() * 0.5; col[o * 3] = c[0] * j; col[o * 3 + 1] = c[1] * j; col[o * 3 + 2] = c[2] * j; } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); return g;
  }
  function stumpGeometry(r, boneR, h) { // +Y yönünde kesik yüzü
    const flesh = new THREE.CylinderGeometry(r * 0.9, r, h, 12, 2, false); const p = flesh.attributes.position;
    for (let i = 0; i < p.count; i++) { if (p.getY(i) > h * 0.3) { const a = Math.atan2(p.getZ(i), p.getX(i)); p.setY(i, p.getY(i) + Math.sin(a * 5) * h * 0.25 + (Math.random() - 0.5) * h * 0.5); } }
    flesh.computeVertexNormals();
    const inner = new THREE.CircleGeometry(r * 0.78, 10); inner.rotateX(-Math.PI / 2); inner.translate(0, h * 0.42, 0);
    const bone = new THREE.CylinderGeometry(boneR * 0.8, boneR, h * 1.6, 7); bone.translate(r * 0.15, h * 0.75, 0);
    const marrow = new THREE.CircleGeometry(boneR * 0.55, 6); marrow.rotateX(-Math.PI / 2); marrow.translate(r * 0.15, h * 1.56, 0);
    return mergeColored([{ geo: flesh, color: [0.36, 0.03, 0.03] }, { geo: inner, color: [0.22, 0.01, 0.012] }, { geo: bone, color: [0.78, 0.72, 0.62] }, { geo: marrow, color: [0.35, 0.08, 0.06] }]);
  }
  const stumpMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0 });
  const stumpGeoL = stumpGeometry(0.05, 0.014, 0.035), stumpGeoN = stumpGeometry(0.06, 0.016, 0.04);
  // güdüğü kemiğe tak: y<0 ise kesik -Y'ye bakar (kol/bacak ucu), y>0 ise +Y (boyun)
  function stump(z, boneName, y) {
    const neck = boneName === 'neck';
    const s = new THREE.Mesh(neck ? stumpGeoN : stumpGeoL, stumpMat); s.position.y = y; if (y < 0) s.rotation.x = Math.PI; s.rotation.y = Math.random() * 6.28;
    s.castShadow = false; z.bones[boneName].add(s); return s;
  }

  // ======================= 8) DIŞA AÇIK OLAYLAR =======================
  const GUN = { // çıkış püskürmesi ve yara türü
    pistol: { n: 16, v: [3, 7], sp: 0.24, mist: 1, ms: 0.12, back: 5, wound: 'pistol', w: 0.15, behind: 0.8 },
    smg: { n: 11, v: [2.5, 6], sp: 0.26, mist: 1, ms: 0.1, back: 4, wound: 'pistol', w: 0.14, behind: 0.65 },
    rifle: { n: 34, v: [4, 10], sp: 0.2, mist: 2, ms: 0.16, back: 6, wound: 'rifle', w: 0.17, behind: 1.1 },
    shotgun: { n: 6, v: [2.5, 6.5], sp: 0.3, mist: 0, ms: 0.12, back: 2, wound: 'pellet', w: 0.11, behind: 0.6 }
  };
  // mermi zombiye girdi: giriş geri sıçraması, sis, arkadan çıkış püskürmesi, duvara iz, bedende yara
  G.impact = (z, h, d, gunId, wound) => {
    const g = GUN[gunId] || GUN.pistol, head = h.part === 'head', tor = h.part === 'torso', pel = gunId === 'shotgun';
    const k = head ? 1.6 : tor ? 1 : 0.7;
    // giriş: ateş edene doğru az sayıda kalın damla + kısa sis (VR'da uzaktan da okunur)
    _g.copy(d).negate();
    spurt(h.point, _g, Math.round(g.back * k), 0.6, 2.2, 0.7, 0.004, 0.011, { stain: 0.5, shA: 0.5, life: 1.2 });
    puff(h.point, _g, 1, pel ? 0.07 : 0.1, 0.5, 0.3, 0.45, 2.0, 0.5, 2);
    // çıkış: mermi yönünde hızlı ince damlalar (güçlü silahta çok)
    _f.copy(h.point).addScaledVector(d, tor ? 0.22 : head ? 0.16 : 0.1);
    spurt(_f, d, Math.round(g.n * k), g.v[0], g.v[1] * (head ? 1.1 : 1), g.sp, 0.003, head ? 0.014 : 0.012, { stain: 0.38, shA: 0.25, shB: 0.95 });
    if (g.mist) puff(_f, d, g.mist + (head ? 2 : 0), g.ms * (head ? 1.4 : 1), gunId === 'rifle' ? 2.2 : 1.4, 0.5, 0.35, 2.8, 0.35, 2);
    if (!pel || Math.random() < 0.3) G.splatterBehind(h.point, d, g.behind * (head ? 1.3 : tor ? 1 : 0.7));
    // yara: pompalıda her saçmaya küçük delik
    if (wound || pel) {
      const t = WT[head && !pel ? 'rifle' : g.wound];
      addWound(z, h, d, g.w * (head ? 0.85 : 1) * rand(0.9, 1.15), pick(t), pel ? 0.35 : 0.62);
    }
  };
  // mermi arkasındaki duvar/zemin sıçraması: yöne göre uzar
  G.splatterBehind = (p, d, s) => {
    _c.copy(p).addScaledVector(d, 0.25);
    const wh = worldHit(_c, d, 3.2);
    if (wh) {
      _b.copy(_c).addScaledVector(d, wh.t); const n = wh.n, cosI = Math.abs(d.dot(n));
      const el = Math.min(2.6, 1 / Math.max(0.38, cosI)), size = rand(0.35, 0.6) * s;
      const vertical = Math.abs(n.y) < 0.3, flat = Math.abs(d.y) < 0.35;
      const tile = vertical && flat && Math.random() < 0.55 ? pick(BT.run) : cosI > 0.85 ? pick(BT.splat) : pick(BT.spray);
      _e.copy(d).addScaledVector(n, -d.dot(n)); if (_e.lengthSq() > 1e-6) _b.addScaledVector(_e.normalize(), size * el * 0.22);
      putDecal(true, _b, n, BT.run.includes(tile) ? _a.copy(d).setY(0) : d, size * el, size, tile);
      return true;
    }
    if (Math.random() < 0.8) { const k = rand(0.6, 1.9); _b.set(p.x + d.x * k + rand(-0.12, 0.12), 0, p.z + d.z * k + rand(-0.12, 0.12)); _b.y = groundY(_b.x, _b.z); _d.set(d.x, 0, d.z); const sz = rand(0.25, 0.5) * s; putDecal(true, _b, UP, _d, sz * 1.6, sz, pick(BT.spray)); }
    return false;
  };
  // ölü bedenin altında yavaşça büyüyen gölcük (iki üst üste karo, düzensiz kenar)
  G.pool = (x, zz, size, dur = rand(6, 9)) => {
    _b.set(x, groundY(x, zz), zz); const i = putDecal(true, _b, UP, _d.set(0, 0, 0), 0.12, 0.12, pick(BT.pool), 0.0035); pools.push({ i, t: 0, dur, s0: 0.12, s1: size });
    _b.set(x + rand(-0.2, 0.2) * size, 0, zz + rand(-0.2, 0.2) * size); _b.y = groundY(_b.x, _b.z); const j = putDecal(true, _b, UP, _d.set(0, 0, 0), 0.08, 0.08, pick(BT.pool), 0.003); pools.push({ i: j, t: 0, dur: dur * 1.3, s0: 0.08, s1: size * rand(0.55, 0.75), delay: rand(0.5, 1.5) });
  };
  G.pools = pools;
  G.splat = (p, size) => { _b.set(p.x, groundY(p.x, p.z), p.z); putDecal(false, _b, UP, _d.set(0, 0, 0), size, size, pick(BT.splat)); };
  // kafa patlaması: yoğun damla bulutu, sis, kafatası kabukları, saçlı deri, et; boyundan nabızlı fışkırma (z.bleed üzerinden)
  G.headBurst = (z, p, dir, power = 1) => {
    spurt(p, dir, Math.round(48 * power), 2.0, 6.5, 0.34, 0.005, 0.02, { stain: 0.4, shA: 0.3 });
    _a.copy(dir).multiplyScalar(0.8).add(UP).normalize(); spurt(p, _a, 8, 1.0, 2.2, 0.45, 0.006, 0.014, { stain: 0.5, shA: 0.4 });
    puff(p, dir, 4, 0.2, 1.6, 0.7, 0.5, 2.6, 0.4, 2);
    for (let i = 0; i < 10; i++) chunk(p, _b.set(rand(-2, 2), rand(1.2, 3.5), rand(-2, 2)).addScaledVector(dir, rand(1.5, 3.5)), rand(0.016, 0.034), i < 3 ? 1 : i < 6 ? 2 : i < 8 ? 0 : 3);
    G.splatterBehind(p, dir, 1.6);
    _a.copy(dir).addScaledVector(UP, 0.25).normalize(); G.splatterBehind(p, _a, 1.1);
  };
  G.sever = (z, foreBone, point, dir) => sever(z, foreBone, point, dir);
  G.stump = stump;
  // güdükten kalp atışıyla fışkıran atardamar kanı (z.bleed = [{obj, t, k}])
  G.bleedTick = (z, dt) => {
    const bl = z.bleed; if (!bl || !bl.length) return;
    for (let j = bl.length - 1; j >= 0; j--) {
      const b = bl[j]; b.t -= dt; b.k += dt; if (b.t <= 0) { bl.splice(j, 1); continue; }
      const beat = (b.k * 1.55) % 1, pulse = beat < 0.28 ? Math.sin(beat / 0.28 * Math.PI) : 0, str = Math.min(1, b.t / 1.6);
      b.acc = (b.acc || 0) + dt * (5 + 70 * pulse) * str;
      if (b.acc < 1) continue;
      b.obj.getWorldPosition(_a); b.obj.getWorldQuaternion(_q); _c.set(0, 1, 0).applyQuaternion(_q); // güdük +Y dışarı bakar
      _c.addScaledVector(UP, 0.15).normalize();
      const sp = (0.9 + 2.6 * pulse) * (0.4 + 0.6 * str);
      while (b.acc >= 1) { b.acc -= 1; basis(_c); _d.copy(_c).addScaledVector(_u, rand(-0.12, 0.12)).addScaledVector(_v, rand(-0.12, 0.12)).normalize(); const s = sp * rand(0.85, 1.05), sz = rand(0.008, 0.017); emit1(_a.x, _a.y, _a.z, _d.x * s, _d.y * s, _d.z * s, sz, 1.6, 0, rand(0.75, 1.0), 0.6, -9.8, Math.random() < 0.3); }
    }
  };
  // yaralı ve ayakta zombinin yaralarından damla düşer (yere gerçekten düştüğü yerde iz bırakır)
  G.dripTick = (z, dt) => {
    const ws = z.wounds; if (z.dead || !ws || !ws.length) return;
    z.dripT -= dt; if (z.dripT > 0) return;
    z.dripT = rand(0.25, 0.7) / Math.min(4, ws.length);
    const r = ws[Math.random() * ws.length | 0]; if (!r.bone || r.bone.scale.x < 0.01) return;
    r.bone.localToWorld(_a.copy(r.p)); _a.y -= 0.03;
    emit1(_a.x, _a.y, _a.z, rand(-0.05, 0.05), -0.2, rand(-0.05, 0.05), rand(0.006, 0.011), 3, 0, rand(0.2, 0.45), 0.3, -9.8, true);
  };

  // ======================= 9) KARE GÜNCELLEMESİ =======================
  G.update = dt => {
    const t0 = performance.now();
    G.time += dt; uTime.value = G.time;
    for (const e of wEntries) if (e.z && !e.z.mesh.parent) releaseEntry(e);
    if (zombies) warmStep();
    updateParticles(dt); updateChunks(dt); updateLimbs(dt);
    for (let k = pools.length - 1; k >= 0; k--) {
      const g = pools[k]; g.t += dt; const tt = g.t - (g.delay || 0); if (tt < 0) continue;
      const f = Math.min(1, tt / g.dur), e = 1 - Math.pow(1 - f, 3), s = g.s0 + (g.s1 - g.s0) * e; setDecalScale(g.i, s, s);
      if (f >= 1) pools.splice(k, 1);
    }
    if (dDirty) { dMesh.instanceMatrix.needsUpdate = true; iUv.needsUpdate = true; iBirth.needsUpdate = true; dDirty = false; }
    // ışık bilgisi
    if (torch) { pUni.uTPos.value.copy(torch.position); pUni.uTDir.value.subVectors(torch.target.position, torch.position).normalize(); pUni.uTCos.value = Math.cos(torch.angle); pUni.uTI.value = torch.intensity; }
    if (flash) { pUni.uFPos.value.copy(flash.position); pUni.uFI.value = flash.intensity; }
    stats.updMs = performance.now() - t0;
  };
  // ısınma: yeni beden geometrileri için yara yarıçap tablolarını ve kopacak uzuv ağlarını
  // boş karelerde, kare başına bir iş olarak önceden hazırla (ilk isabette takılma olmasın)
  const warmed = new WeakSet(), WARM_LIMB = ['fArmL', 'fArmR', 'shinL', 'shinR'];
  function warmStep() {
    for (const z of zombies) {
      const geo = z.mesh && z.mesh.geometry; if (!geo || warmed.has(geo) || !z.bones) continue;
      const gm = radCache.get(geo), lm = limbCache.get(geo);
      for (const hb of HB) if (z.bones[hb.bone] && !(gm && gm.has(hb.bone))) { radTable(z, hb.bone); return; }
      for (const bn of WARM_LIMB) if (z.bones[bn] && !(lm && lm.has(bn))) { limbGeometry(z, bn); return; }
      warmed.add(geo); return;
    }
  }
  G.liveCount = () => pLive;
  // yeni oyun: tüm kan/parça izlerini sil (havuzlar yeniden kullanılır, ayırma yok)
  G.clear = () => {
    life.fill(0); for (let i = 0; i < PN; i++) pPar[i * 4] = 0; pLive = 0; aPar.needsUpdate = true;
    dMesh.instanceMatrix.array.fill(0); pools.length = 0; dDirty = true; dNextS = 0; dNextB = DSMALL;
    for (const c of chunks) c.on = false; cMesh.instanceMatrix.array.fill(0); cMesh.instanceMatrix.needsUpdate = true; cLive = 0;
    for (const l of limbs) { l.on = false; l.mesh.visible = false; }
    for (const e of wEntries) if (e.z) releaseEntry(e);
  };
  return G;
}
