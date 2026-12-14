// Top fiziği: yerde yuvarlanan küre, eğim, sürtünme, duvar/direk/hareketli engel çarpışması, delik yakalama.
// Saf modül (DOM ve three.js kullanmaz), node'da test edilebilir.

export const BALL_R = 0.0215;
export const CUP_R = 0.054;
const G = 9.81;
const ROLL_K = G * 5 / 7;     // dolu küre yuvarlanma ivme katsayısı
const MU = 0.52;              // yuvarlanma direnci (m/s²) — halı çim
const DAMP = 0.16;            // hıza bağlı sönüm (1/s)
const E_WALL = 0.72, E_POST = 0.6, E_MOVER = 0.65;
const MAX_STROKE_TIME = 25;

function pointInPoly(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
export { pointInPoly };

export function buildCollision(hole) {
  const segs = [];
  const add = (a, b) => segs.push({ ax: a[0], az: a[1], bx: b[0], bz: b[1] });
  const n = hole.outer.length;
  for (let i = 0; i < n; i++) if (!hole.open.includes(i)) add(hole.outer[i], hole.outer[(i + 1) % n]);
  for (const isl of hole.islands) for (let i = 0; i < isl.length; i++) add(isl[i], isl[(i + 1) % isl.length]);
  return { segs, posts: hole.posts || [] };
}

export function inPlay(hole, x, z) {
  if (!pointInPoly(x, z, hole.outer)) return false;
  for (const isl of hole.islands) if (pointInPoly(x, z, isl)) return false;
  return true;
}

// Hareketli engellerin t anındaki durumu
export function moverState(m, t) {
  if (m.type === 'block') {
    const w = 2 * Math.PI / m.period;
    const k = Math.sin(w * t + m.phase), dk = Math.cos(w * t + m.phase) * w;
    return { type: 'block', cx: m.c[0] + m.axis[0] * m.amp * k, cz: m.c[1] + m.axis[1] * m.amp * k,
      vx: m.axis[0] * m.amp * dk, vz: m.axis[1] * m.amp * dk, hw: m.hw, hd: m.hd };
  }
  if (m.type === 'gate') {
    // kapı: kanat aşağıdayken kapalı. Dönüşün 'open' kesri kadar açık kalır.
    const ph = ((t / m.period) % 1 + 1) % 1;
    const bladeAngle = ph * Math.PI * 2; // görsel için 4 kanat => her çeyrekte bir kanat aşağı
    const q = (ph * 4) % 1;
    const closed = q > m.open;
    return { type: 'gate', closed, angle: bladeAngle, ax: m.a[0], az: m.a[1], bx: m.b[0], bz: m.b[1] };
  }
  return null;
}

export function heightGrad(hole, x, z) {
  const e = 0.01;
  return [(hole.h(x + e, z) - hole.h(x - e, z)) / (2 * e), (hole.h(x, z + e) - hole.h(x, z - e)) / (2 * e)];
}

export function newBall(hole) {
  return { x: hole.tee[0], z: hole.tee[1], vx: 0, vz: 0, state: 'rest', t: 0, lastX: hole.tee[0], lastZ: hole.tee[1], lipped: 0, events: [] };
}

export function strike(ball, vx, vz) {
  const s = Math.hypot(vx, vz), max = 7.0;
  const k = s > max ? max / s : 1;
  ball.lastX = ball.x; ball.lastZ = ball.z;
  ball.vx = vx * k; ball.vz = vz * k; ball.state = 'roll'; ball.t = 0; ball.lipped = 0;
}

function collideSeg(ball, s, e, events, kind) {
  const dx = s.bx - s.ax, dz = s.bz - s.az;
  const L2 = dx * dx + dz * dz;
  let u = ((ball.x - s.ax) * dx + (ball.z - s.az) * dz) / L2;
  u = Math.max(0, Math.min(1, u));
  const qx = s.ax + dx * u, qz = s.az + dz * u;
  let nx = ball.x - qx, nz = ball.z - qz;
  const d = Math.hypot(nx, nz);
  if (d >= BALL_R || d < 1e-9) return false;
  nx /= d; nz /= d;
  ball.x = qx + nx * (BALL_R + 1e-4); ball.z = qz + nz * (BALL_R + 1e-4);
  const vn = ball.vx * nx + ball.vz * nz;
  if (vn < 0) {
    const tx = -nz, tz = nx, vt = ball.vx * tx + ball.vz * tz;
    const nvn = -vn * e, nvt = vt * 0.97;
    ball.vx = nx * nvn + tx * nvt; ball.vz = nz * nvn + tz * nvt;
    if (-vn > 0.15) events.push({ type: kind, speed: -vn });
  }
  return true;
}

function collidePost(ball, p, events) {
  let nx = ball.x - p[0], nz = ball.z - p[1];
  const d = Math.hypot(nx, nz), R = p[2] + BALL_R;
  if (d >= R || d < 1e-9) return;
  nx /= d; nz /= d;
  ball.x = p[0] + nx * (R + 1e-4); ball.z = p[1] + nz * (R + 1e-4);
  const vn = ball.vx * nx + ball.vz * nz;
  if (vn < 0) {
    ball.vx -= (1 + E_POST) * vn * nx; ball.vz -= (1 + E_POST) * vn * nz;
    if (-vn > 0.15) events.push({ type: 'post', speed: -vn });
  }
}

function collideBlock(ball, b, events) {
  const qx = Math.max(b.cx - b.hw, Math.min(b.cx + b.hw, ball.x));
  const qz = Math.max(b.cz - b.hd, Math.min(b.cz + b.hd, ball.z));
  let nx = ball.x - qx, nz = ball.z - qz, d = Math.hypot(nx, nz);
  if (d >= BALL_R) return;
  if (d < 1e-9) { // merkez kutunun içinde: en kısa eksenden dışarı it
    const ox = b.hw - Math.abs(ball.x - b.cx), oz = b.hd - Math.abs(ball.z - b.cz);
    if (ox < oz) { nx = Math.sign(ball.x - b.cx) || 1; nz = 0; ball.x = b.cx + nx * (b.hw + BALL_R + 1e-4); }
    else { nz = Math.sign(ball.z - b.cz) || 1; nx = 0; ball.z = b.cz + nz * (b.hd + BALL_R + 1e-4); }
  } else {
    nx /= d; nz /= d;
    ball.x = qx + nx * (BALL_R + 1e-4); ball.z = qz + nz * (BALL_R + 1e-4);
  }
  const rvx = ball.vx - b.vx, rvz = ball.vz - b.vz, vn = rvx * nx + rvz * nz;
  if (vn < 0) {
    ball.vx -= (1 + E_MOVER) * vn * nx; ball.vz -= (1 + E_MOVER) * vn * nz;
    if (-vn > 0.1) events.push({ type: 'stone', speed: -vn });
  }
  if (ball.state === 'rest' && Math.hypot(b.vx, b.vz) > 0) ball.state = 'roll';
}

// Bir kare ilerlet. t: oyun zamanı (hareketli engeller için). Olayları ball.events'e ekler.
export function stepBall(hole, col, ball, dt, t) {
  const events = ball.events;
  const movers = (hole.movers || []).map(m => moverState(m, t));
  // durmakta olan top: hareketli blok çarparsa ittirilir
  if (ball.state === 'rest') {
    for (const m of movers) if (m.type === 'block') collideBlock(ball, m, events);
    return;
  }
  if (ball.state !== 'roll') return;
  ball.t += dt;
  const speed0 = Math.hypot(ball.vx, ball.vz);
  const n = Math.max(1, Math.ceil(speed0 * dt / 0.006));
  const h = dt / n;
  for (let i = 0; i < n; i++) {
    const [gx, gz] = heightGrad(hole, ball.x, ball.z);
    const k = ROLL_K / Math.sqrt(1 + gx * gx + gz * gz);
    let ax = -k * gx, az = -k * gz;
    // delik ağzına hafif çekim
    const cdx = hole.cup[0] - ball.x, cdz = hole.cup[1] - ball.z, cd = Math.hypot(cdx, cdz);
    if (cd < CUP_R + BALL_R && cd > 1e-6) { ax += cdx / cd * 1.1; az += cdz / cd * 1.1; }
    ball.vx += ax * h; ball.vz += az * h;
    let s = Math.hypot(ball.vx, ball.vz);
    if (s > 0) {
      const dec = (MU + DAMP * s) * h;
      const ns = Math.max(0, s - dec);
      ball.vx *= ns / s; ball.vz *= ns / s; s = ns;
    }
    ball.x += ball.vx * h; ball.z += ball.vz * h;
    for (const sg of col.segs) collideSeg(ball, sg, E_WALL, events, 'wall');
    for (const p of col.posts) collidePost(ball, p, events);
    for (const m of movers) {
      if (m.type === 'block') collideBlock(ball, m, events);
      else if (m.type === 'gate' && m.closed) collideSeg(ball, { ax: m.ax, az: m.az, bx: m.bx, bz: m.bz }, 0.5, events, 'gate');
    }
    // delik
    const dx = ball.x - hole.cup[0], dz = ball.z - hole.cup[1], d = Math.hypot(dx, dz);
    if (d < CUP_R) {
      if (s < 1.3 || (d < CUP_R * 0.45 && s < 2.0)) {
        ball.state = 'sink'; ball.sinkT = 0; ball.vx *= 0.3; ball.vz *= 0.3;
        events.push({ type: 'cup', speed: s });
        return;
      } else if (ball.lipped < 1) {
        ball.lipped++;
        const side = Math.sign(dx * ball.vz - dz * ball.vx) || 1, a = 0.35 * side;
        const c = Math.cos(a), sn = Math.sin(a);
        const vx = ball.vx * c - ball.vz * sn, vz = ball.vx * sn + ball.vz * c;
        ball.vx = vx * 0.82; ball.vz = vz * 0.82;
        events.push({ type: 'lip', speed: s });
      }
    } else if (d > CUP_R * 2.5) ball.lipped = 0;
    // saha dışı
    if (!pointInPoly(ball.x, ball.z, hole.outer)) {
      ball.state = 'out'; events.push({ type: 'out' });
      return;
    }
  }
  const s = Math.hypot(ball.vx, ball.vz);
  const [gx, gz] = heightGrad(hole, ball.x, ball.z);
  const slopeA = ROLL_K * Math.hypot(gx, gz);
  if ((s < 0.03 && slopeA < MU * 0.95) || ball.t > MAX_STROKE_TIME) {
    ball.vx = ball.vz = 0; ball.state = 'rest';
    events.push({ type: 'rest' });
  }
}

// Sopa başı ile topun temasını bul. Tüm noktalar yerel 3B koordinatta [x,y,z].
// heel/toe: sopa başının iki ucu (önceki ve şimdiki kare). Döner: kesir (0..1) ya da -1.
export function putterContact(ball3, heel0, toe0, heel1, toe1, headR) {
  const N = 10, R = headR + BALL_R;
  for (let i = 1; i <= N; i++) {
    const f = i / N;
    const hx = heel0[0] + (heel1[0] - heel0[0]) * f, hy = heel0[1] + (heel1[1] - heel0[1]) * f, hz = heel0[2] + (heel1[2] - heel0[2]) * f;
    const tx = toe0[0] + (toe1[0] - toe0[0]) * f, ty = toe0[1] + (toe1[1] - toe0[1]) * f, tz = toe0[2] + (toe1[2] - toe0[2]) * f;
    const dx = tx - hx, dy = ty - hy, dz = tz - hz, L2 = dx * dx + dy * dy + dz * dz;
    let u = ((ball3[0] - hx) * dx + (ball3[1] - hy) * dy + (ball3[2] - hz) * dz) / (L2 || 1);
    u = Math.max(0, Math.min(1, u));
    const qx = hx + dx * u - ball3[0], qy = hy + dy * u - ball3[1], qz = hz + dz * u - ball3[2];
    if (qx * qx + qy * qy + qz * qz < R * R) return f;
  }
  return -1;
}

// Sopa vuruşu: baş hızı (yerel) ve yüz normali (yerel) -> top hızı
export function putterImpulse(headVel, faceN) {
  let nx = faceN[0], nz = faceN[2];
  const nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl;
  const vn = headVel[0] * nx + headVel[2] * nz;
  const sign = vn >= 0 ? 1 : -1;
  const sp = Math.abs(vn) * 1.3;
  const hv = Math.hypot(headVel[0], headVel[2]) || 1;
  let dx = nx * sign * 0.8 + headVel[0] / hv * 0.2, dz = nz * sign * 0.8 + headVel[2] / hv * 0.2;
  const dl = Math.hypot(dx, dz) || 1;
  return [dx / dl * sp, dz / dl * sp];
}
