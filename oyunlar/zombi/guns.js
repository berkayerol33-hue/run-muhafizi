// Son Mevzi — silah verileri, yükseltmeler ve kodla kurulan silah/eldiven modelleri.
import * as THREE from './three.module.js';

const V3 = THREE.Vector3;
export const DEG = Math.PI / 180;

export const GUNS = {
  pistol: { id: 'pistol', name: 'Kurt-9', desc: 'Tabanca', slot: 0, price: 0, ammoPrice: 0, dmg: 34, rpm: 420, auto: false, mag: 12, reserve: Infinity, pellets: 1, spread: 0.35, range: 40,
    recoil: { pitch: 0.16, back: 0.03, yaw: 0.04 }, reload: 'mag', shot: 'pistol', hap: [0.55, 45], twoHand: false },
  smg: { id: 'smg', name: 'Şimşek', desc: 'Hafif makineli', slot: 1, price: 900, ammoPrice: 250, dmg: 23, rpm: 800, auto: true, mag: 30, reserve: 150, pellets: 1, spread: 1.0, range: 30,
    recoil: { pitch: 0.06, back: 0.018, yaw: 0.035 }, reload: 'mag', shot: 'smg', hap: [0.4, 30], twoHand: true },
  shotgun: { id: 'shotgun', name: 'Çoban-12', desc: 'Pompalı', slot: 1, price: 1400, ammoPrice: 300, dmg: 22, rpm: 90, auto: false, mag: 6, reserve: 30, pellets: 8, spread: 3.0, range: 18,
    recoil: { pitch: 0.42, back: 0.07, yaw: 0.06 }, reload: 'shell', pump: true, shot: 'shotgun', hap: [1.0, 110], twoHand: true },
  rifle: { id: 'rifle', name: 'Kartal', desc: 'Piyade tüfeği', slot: 1, price: 2200, ammoPrice: 400, dmg: 50, rpm: 620, auto: true, mag: 30, reserve: 150, pellets: 1, spread: 0.4, range: 60,
    recoil: { pitch: 0.09, back: 0.025, yaw: 0.03 }, reload: 'mag', shot: 'rifle', hap: [0.7, 45], twoHand: true }
};
export const UPG = {
  dmg: { name: 'Hasar', mult: [1, 1.35, 1.8, 2.4], cost: [450, 950, 1900] },
  mag: { name: 'Şarjör', mult: [1, 1.34, 1.67], cost: [500, 1100] },
  rec: { name: 'Sekme', mult: [1, 0.68, 0.45], cost: [400, 850] }
};

// ---------- malzemeler ----------
export function gunMats(gm) {
  return {
    metal: new THREE.MeshStandardMaterial({ color: 0xffffff, map: gm.map, roughnessMap: gm.roughnessMap, roughness: 0.45, metalness: 0.85 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x1a1b1d, roughness: 0.72, metalness: 0.1 }),
    poly: new THREE.MeshStandardMaterial({ color: 0x25272a, roughness: 0.85, metalness: 0.05 }),
    tan: new THREE.MeshStandardMaterial({ color: 0x6b5d45, roughness: 0.8, metalness: 0.05 }),
    wood: new THREE.MeshStandardMaterial({ color: 0x6e4528, roughness: 0.55, metalness: 0.0 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xc9a45a, roughness: 0.3, metalness: 1.0 }),
    red: new THREE.MeshStandardMaterial({ color: 0x8a1510, roughness: 0.5, metalness: 0.2 }),
    lens: new THREE.MeshStandardMaterial({ color: 0x223a30, roughness: 0.05, metalness: 0.5, transparent: true, opacity: 0.35 }),
    dot: new THREE.MeshBasicMaterial({ color: 0xff2a1a }),
    glass: new THREE.MeshBasicMaterial({ color: 0xfff6dc }),
    glow: new THREE.MeshStandardMaterial({ color: 0x331100, emissive: 0xff7a1a, emissiveIntensity: 0, roughness: 0.4, metalness: 0.5 })
  };
}
function box(w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; return m; }
function cyl(r, len, mat, x, y, z, rx = Math.PI / 2, seg = 12, r2 = r) { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r2, len, seg), mat); m.position.set(x, y, z); m.rotation.x = rx; m.castShadow = true; return m; }

// Her silah: grup + hareketli parçalar + önemli noktalar (silah uzayında, -Z ileri, kabza başlangıç noktası)
export function buildGun(kind, M) {
  const g = new THREE.Group(), P = {}, pts = {};
  const glow = []; // yükseltme parlamaları
  if (kind === 'pistol') {
    const slide = new THREE.Group(); slide.add(box(0.03, 0.033, 0.19, M.metal, 0, 0, 0));
    for (let i = 0; i < 6; i++) slide.add(box(0.031, 0.026, 0.003, M.dark, 0, 0, 0.06 + i * 0.006)); // tırtıklar
    slide.add(box(0.006, 0.008, 0.008, M.dark, 0, 0.02, -0.088)); slide.add(box(0.016, 0.008, 0.006, M.dark, 0, 0.02, 0.088)); // nişangâhlar
    slide.add(box(0.004, 0.003, 0.003, M.glass, 0, 0.024, -0.088));
    const port = box(0.002, 0.014, 0.03, M.dark, 0.0155, 0.004, -0.01); slide.add(port);
    slide.position.set(0, 0.062, -0.045); g.add(slide); P.slide = slide;
    g.add(box(0.028, 0.024, 0.17, M.poly, 0, 0.034, -0.05));
    g.add(cyl(0.008, 0.02, M.dark, 0, 0.062, -0.145)); // namlu ucu
    const grip = box(0.028, 0.11, 0.046, M.poly, 0, -0.012, 0.02, 0.22); g.add(grip);
    for (let i = 0; i < 5; i++) g.add(box(0.029, 0.004, 0.044, M.dark, 0, -0.045 + i * 0.018, 0.022 + i * 0.004, 0.22));
    g.add(box(0.006, 0.026, 0.004, M.dark, 0, 0.012, -0.034, 0.3)); // tetik
    const tg = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.003, 6, 14, Math.PI), M.poly); tg.rotation.set(0, Math.PI / 2, Math.PI); tg.position.set(0, 0.022, -0.035); g.add(tg);
    g.add(cyl(0.011, 0.035, M.poly, 0, 0.02, -0.11)); g.add(cyl(0.009, 0.002, M.glass, 0, 0.02, -0.128)); // fener
    const mag = new THREE.Group(); mag.add(box(0.022, 0.1, 0.036, M.dark, 0, 0.0, 0)); mag.add(box(0.03, 0.012, 0.05, M.poly, 0, -0.055, 0.004));
    mag.add(box(0.012, 0.008, 0.012, M.brass, 0, 0.052, -0.006));
    mag.position.set(0, -0.012, 0.022); mag.rotation.x = 0.22; g.add(mag); P.mag = mag;
    const gl = box(0.031, 0.004, 0.15, M.glow, 0, 0.074, -0.045); g.add(gl); glow.push(gl);
    pts.muzzle = new V3(0, 0.062, -0.16); pts.magwell = new V3(0, -0.075, 0.035); pts.eject = new V3(0.02, 0.07, -0.05);
    pts.rack = new V3(0, 0.07, 0.05); pts.fore = new V3(0, -0.03, -0.01); pts.flash = new V3(0, 0.02, -0.13); pts.counter = new V3(0, 0.088, 0.05);
    pts.magRest = mag.position.clone(); pts.magRot = 0.22;
  } else if (kind === 'smg') {
    g.add(box(0.044, 0.06, 0.3, M.metal, 0, 0.055, -0.06));
    g.add(box(0.044, 0.022, 0.26, M.poly, 0, 0.015, -0.08));
    g.add(cyl(0.011, 0.12, M.dark, 0, 0.055, -0.26)); g.add(cyl(0.016, 0.05, M.dark, 0, 0.055, -0.33));
    g.add(box(0.03, 0.11, 0.046, M.poly, 0, -0.04, 0.03, 0.18));
    g.add(box(0.03, 0.09, 0.03, M.poly, 0, -0.03, -0.2, -0.1)); // ön kabza
    g.add(box(0.016, 0.016, 0.26, M.dark, 0, 0.055, 0.2)); g.add(box(0.016, 0.08, 0.02, M.dark, 0, 0.02, 0.33)); // tel dipçik
    g.add(box(0.03, 0.03, 0.05, M.dark, 0, 0.1, -0.05)); g.add(box(0.034, 0.03, 0.004, M.lens, 0, 0.12, -0.03)); // nokta nişangâh
    const d = new THREE.Mesh(new THREE.SphereGeometry(0.0016, 6, 4), M.dot); d.position.set(0, 0.123, -0.032); g.add(d);
    const bolt = new THREE.Group(); bolt.add(box(0.012, 0.012, 0.03, M.dark, 0.026, 0, 0)); bolt.position.set(0, 0.07, 0.0); g.add(bolt); P.slide = bolt;
    g.add(box(0.006, 0.024, 0.004, M.dark, 0, -0.005, -0.03, 0.3));
    const mag = new THREE.Group(); mag.add(box(0.024, 0.17, 0.034, M.dark, 0, -0.06, 0)); mag.add(box(0.028, 0.012, 0.04, M.poly, 0, -0.15, 0));
    mag.position.set(0, 0.0, -0.085); g.add(mag); P.mag = mag;
    g.add(cyl(0.012, 0.04, M.poly, 0.03, 0.02, -0.18)); g.add(cyl(0.01, 0.002, M.glass, 0.03, 0.02, -0.2));
    const gl = box(0.045, 0.004, 0.22, M.glow, 0, 0.087, -0.08); g.add(gl); glow.push(gl);
    pts.muzzle = new V3(0, 0.055, -0.36); pts.magwell = new V3(0, -0.02, -0.085); pts.eject = new V3(0.025, 0.07, -0.02);
    pts.rack = new V3(0.03, 0.07, 0.0); pts.fore = new V3(0, -0.04, -0.2); pts.flash = new V3(0.03, 0.02, -0.2); pts.counter = new V3(0, 0.1, 0.09);
    pts.magRest = mag.position.clone(); pts.magRot = 0;
  } else if (kind === 'shotgun') {
    g.add(box(0.05, 0.065, 0.24, M.metal, 0, 0.045, -0.06));
    g.add(cyl(0.0145, 0.48, M.metal, 0, 0.065, -0.42)); g.add(cyl(0.012, 0.4, M.dark, 0, 0.033, -0.38));
    g.add(box(0.004, 0.008, 0.006, M.glass, 0, 0.083, -0.65));
    const pump = new THREE.Group(); const pm = cyl(0.025, 0.18, M.wood, 0, 0, 0); pump.add(pm);
    for (let i = 0; i < 8; i++) pump.add(cyl(0.0255, 0.006, M.dark, 0, 0, -0.07 + i * 0.02));
    pump.position.set(0, 0.035, -0.38); g.add(pump); P.pump = pump;
    const stock = box(0.042, 0.075, 0.32, M.wood, 0, 0.0, 0.2, 0.16); g.add(stock); g.add(box(0.045, 0.085, 0.02, M.dark, 0, -0.03, 0.36, 0.16));
    g.add(box(0.032, 0.1, 0.045, M.wood, 0, -0.03, 0.04, 0.4));
    g.add(box(0.006, 0.024, 0.004, M.dark, 0, -0.0, -0.02, 0.3));
    const tg = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.003, 6, 14, Math.PI), M.metal); tg.rotation.set(0, Math.PI / 2, Math.PI); tg.position.set(0, 0.012, -0.02); g.add(tg);
    g.add(cyl(0.012, 0.04, M.poly, 0.028, 0.06, -0.5)); g.add(cyl(0.01, 0.002, M.glass, 0.028, 0.06, -0.52));
    const shells = new THREE.Group(); for (let i = 0; i < 4; i++) shells.add(cyl(0.0095, 0.06, M.red, -0.03, 0.03, -0.02 - i * 0.022, 0)); g.add(shells); P.sideShells = shells;
    const gl = box(0.051, 0.004, 0.2, M.glow, 0, 0.079, -0.06); g.add(gl); glow.push(gl);
    pts.muzzle = new V3(0, 0.065, -0.67); pts.magwell = new V3(0, 0.005, -0.1); pts.eject = new V3(0.028, 0.06, -0.06);
    pts.rack = new V3(0, 0.035, -0.38); pts.fore = new V3(0, 0.035, -0.38); pts.flash = new V3(0.028, 0.06, -0.52); pts.counter = new V3(0, 0.09, 0.04);
  } else { // rifle
    g.add(box(0.046, 0.065, 0.3, M.metal, 0, 0.055, -0.07));
    g.add(box(0.05, 0.06, 0.26, M.tan, 0, 0.055, -0.34)); // el koruması
    for (let i = 0; i < 6; i++) g.add(box(0.052, 0.012, 0.02, M.dark, 0, 0.055, -0.24 - i * 0.04));
    g.add(cyl(0.011, 0.18, M.dark, 0, 0.06, -0.55)); g.add(cyl(0.017, 0.06, M.dark, 0, 0.06, -0.66));
    g.add(box(0.032, 0.11, 0.044, M.tan, 0, -0.035, 0.04, 0.25));
    g.add(box(0.044, 0.06, 0.25, M.tan, 0, 0.035, 0.24, 0.05)); g.add(box(0.046, 0.09, 0.02, M.dark, 0, 0.03, 0.37)); // dipçik
    g.add(box(0.026, 0.008, 0.3, M.dark, 0, 0.092, -0.1)); // ray
    g.add(box(0.034, 0.04, 0.06, M.dark, 0, 0.115, -0.06)); g.add(box(0.03, 0.03, 0.004, M.lens, 0, 0.127, -0.03));
    const d = new THREE.Mesh(new THREE.SphereGeometry(0.0016, 6, 4), M.dot); d.position.set(0, 0.127, -0.032); g.add(d);
    const ch = new THREE.Group(); ch.add(box(0.03, 0.01, 0.025, M.dark, 0, 0, 0)); ch.position.set(0, 0.093, 0.075); g.add(ch); P.slide = ch;
    g.add(box(0.006, 0.024, 0.004, M.dark, 0, -0.0, -0.01, 0.3));
    const mag = new THREE.Group(); const mg = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.18, 0.06), M.dark);
    mg.position.y = -0.075; mg.rotation.x = -0.25; mg.castShadow = true; mag.add(mg); mag.position.set(0, 0.02, -0.12); g.add(mag); P.mag = mag;
    g.add(box(0.03, 0.08, 0.03, M.poly, 0, 0.0, -0.36)); // ön kabza
    g.add(cyl(0.012, 0.04, M.poly, 0.032, 0.055, -0.42)); g.add(cyl(0.01, 0.002, M.glass, 0.032, 0.055, -0.44));
    const gl = box(0.052, 0.004, 0.22, M.glow, 0, 0.088, -0.34); g.add(gl); glow.push(gl);
    pts.muzzle = new V3(0, 0.06, -0.7); pts.magwell = new V3(0, -0.01, -0.12); pts.eject = new V3(0.025, 0.07, -0.04);
    pts.rack = new V3(0, 0.093, 0.075); pts.fore = new V3(0, -0.01, -0.36); pts.flash = new V3(0.032, 0.055, -0.44); pts.counter = new V3(0, 0.12, 0.02);
    pts.magRest = mag.position.clone(); pts.magRot = 0;
  }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return { group: g, parts: P, pts, glow, kind };
}

// Elde tutulan/düşen şarjör veya kovan kopyası
export function looseMag(kind, M) {
  const grp = new THREE.Group();
  if (kind === 'pistol') { grp.add(box(0.022, 0.1, 0.036, M.dark, 0, 0, 0)); grp.add(box(0.03, 0.012, 0.05, M.poly, 0, -0.055, 0.004)); grp.add(box(0.012, 0.008, 0.012, M.brass, 0, 0.052, -0.006)); }
  else if (kind === 'smg') { grp.add(box(0.024, 0.17, 0.034, M.dark, 0, -0.06, 0)); grp.add(box(0.028, 0.012, 0.04, M.poly, 0, -0.15, 0)); }
  else if (kind === 'rifle') { const m = box(0.026, 0.18, 0.06, M.dark, 0, -0.075, 0, -0.25); grp.add(m); }
  else { grp.add(cyl(0.0095, 0.065, M.red, 0, 0, 0, 0)); grp.add(cyl(0.0098, 0.016, M.brass, 0, -0.03, 0, 0)); }
  return grp;
}

// ---------- eldiven ----------
export function buildGlove(side, mat) {
  const s = side === 'L' ? -1 : 1, g = new THREE.Group();
  const palm = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.03, 0.085), mat); palm.position.set(0, 0, 0.01); palm.castShadow = true; g.add(palm);
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.042, 0.05, 10), mat); cuff.rotation.x = Math.PI / 2; cuff.position.set(0, 0, 0.075); g.add(cuff);
  const fingers = [];
  for (let i = 0; i < 4; i++) {
    const base = new THREE.Group(); base.position.set(s * (-0.027 + i * 0.018), 0, -0.03); g.add(base);
    const len = [0.035, 0.04, 0.037, 0.03][i];
    const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.017, len), mat); p1.position.z = -len / 2; base.add(p1);
    const j = new THREE.Group(); j.position.z = -len; base.add(j);
    const p2 = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.015, len * 0.8), mat); p2.position.z = -len * 0.4; j.add(p2);
    fingers.push({ base, j });
  }
  const tb = new THREE.Group(); tb.position.set(s * -0.04, -0.005, 0.0); tb.rotation.set(0, s * 0.7, 0); g.add(tb);
  const t1 = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.017, 0.04), mat); t1.position.z = -0.02; tb.add(t1);
  g.userData = { fingers, thumb: tb };
  return g;
}
// curl 0..1, trigger 0..1 (işaret parmağı)
export function poseGlove(g, curl, trig = curl) {
  const { fingers, thumb } = g.userData;
  fingers.forEach((f, i) => { const c = i === 0 ? trig : curl; f.base.rotation.x = -c * 1.4; f.j.rotation.x = -c * 1.5; });
  thumb.rotation.x = -curl * 0.6;
}
