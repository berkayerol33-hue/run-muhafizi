// Zeytin Koyu Mini Golf — delik tanımları (saf veri + yükseklik fonksiyonları, DOM yok)
// Birim: metre. Yerel koordinat: x sağ, z ileri (tee'den deliğe doğru), y yukarı.

export const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const bump = (x, z, cx, cz, R, H) => {
  const d2 = ((x - cx) ** 2 + (z - cz) ** 2) / (R * R);
  return d2 >= 1 ? 0 : H * (1 - d2) * (1 - d2);
};
const bowl = (x, z, c, R = 0.75, D = 0.04) => -bump(x, z, c[0], c[1], R, D);
const rect = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];

export const HOLES = [
  {
    id: 1, name: 'İlk Adım', par: 2, flag: '#e8463a',
    tip: 'Isınma deliği. Sopayı sakin, düz bir hareketle sallayın.',
    tee: [0, 0.55], cup: [0, 5.75],
    outer: rect(-0.55, 0, 0.55, 6.5), open: [],
    islands: [], posts: [],
    h(x, z) { return 0.025 * Math.sin(z * 0.9) - 0.006 * z + bowl(x, z, this.cup); },
    place: { x: -20, z: -31, yaw: 0 },
    shell: [0.42, 3.1],
  },
  {
    id: 2, name: 'Dirsek', par: 2, flag: '#f2a93b',
    tip: 'Topu köşedeki eğik duvara vurun, sağa döner.',
    tee: [0, 0.55], cup: [3.75, 4.75],
    outer: [[-0.55, 0], [0.55, 0], [0.55, 4.2], [4.5, 4.2], [4.5, 5.3], [0.15, 5.3], [-0.55, 4.6]], open: [],
    islands: [], posts: [],
    h(x, z) { return 0.018 * x - 0.01 * z + bowl(x, z, this.cup, 0.7, 0.04); },
    place: { x: -20.2, z: -19, yaw: 0 },
    shell: [4.2, 4.45],
  },
  {
    id: 3, name: 'Yaşlı Zeytin', par: 3, flag: '#6fbf4a',
    tip: 'Ağacın iki yanından da geçilir, tümseklere dikkat.',
    tee: [0, 0.5], cup: [0.3, 6.2],
    outer: [[-0.6, 0], [0.6, 0], [0.6, 1.2], [1.6, 2.2], [1.6, 6.2], [0.8, 7.0], [-0.8, 7.0], [-1.6, 6.2], [-1.6, 2.2], [-0.6, 1.2]], open: [],
    islands: [], posts: [[0, 3.8, 0.55]],
    h(x, z) {
      return bump(x, z, -0.95, 5.0, 0.75, 0.085) + bump(x, z, 1.0, 2.9, 0.6, 0.07) + bump(x, z, 0, 3.8, 1.2, 0.05)
        + bowl(x, z, this.cup, 0.8, 0.045);
    },
    place: { x: -20, z: -7, yaw: 0 },
    shell: [-1.35, 6.05],
  },
  {
    id: 4, name: 'Yel Değirmeni', par: 3, flag: '#3a8ee8',
    tip: 'Kanat aşağı inince kapı kapanır. Zamanlamayı tutturun.',
    tee: [0, 0.55], cup: [-0.25, 7.7],
    outer: rect(-0.6, 0, 0.6, 8.5), open: [],
    islands: [rect(-0.6, 3.9, -0.19, 4.5), rect(0.19, 3.9, 0.6, 4.5)], posts: [],
    h(x, z) { return -0.07 * sm(4.5, 8.0, z) + 0.01 * x + bowl(x, z, this.cup, 0.7, 0.04); },
    movers: [{ type: 'gate', a: [-0.19, 3.88], b: [0.19, 3.88], period: 4.8, open: 0.62 }],
    place: { x: -8, z: 13, yaw: Math.PI },
    shell: [0.45, 6.0],
  },
  {
    id: 5, name: 'Taş Köprü', par: 3, flag: '#b65ad6',
    tip: 'Köprünün kenarı açık. Fazla sert vurursanız top dereye düşer.',
    tee: [0, 0.55], cup: [0.4, 7.2],
    outer: [[-0.7, 0], [0.7, 0], [0.7, 2.5], [0.27, 2.5], [0.27, 5.0], [1.0, 5.0], [1.0, 8.0], [-1.0, 8.0], [-1.0, 5.0], [-0.27, 5.0], [-0.27, 2.5], [-0.7, 2.5]],
    open: [3, 9],
    islands: [], posts: [],
    h(x, z) {
      const t = (z - 2.5) / 2.5;
      const hump = t > 0 && t < 1 ? 0.1 * Math.sin(Math.PI * t) : 0;
      return hump + 0.012 * z + bowl(x, z, this.cup, 0.7, 0.04);
    },
    water: [[-3.2, 2.52, 3.2, 4.98]],
    place: { x: -8, z: 1, yaw: Math.PI },
    shell: [-0.8, 7.75],
  },
  {
    id: 6, name: 'Teras', par: 3, flag: '#e8d23a',
    tip: 'Rampa topu hızlandırır. Hafif vurun, aşağısı kendiliğinden gelir.',
    tee: [0, 0.5], cup: [2.8, 6.0],
    outer: [[-0.6, 0], [0.6, 0], [0.6, 2.6], [2.9, 2.6], [3.4, 3.1], [3.4, 6.6], [2.2, 6.6], [2.2, 3.8], [-0.1, 3.8], [-0.6, 3.3]], open: [],
    islands: [], posts: [],
    h(x, z) { return -0.32 * sm(0.75, 2.1, x) + bowl(x, z, this.cup, 0.8, 0.045) + 0.01 * z; },
    place: { x: -8, z: -11.5, yaw: Math.PI },
    shell: [3.15, 2.95],
  },
  {
    id: 7, name: 'Dalgalı Yol', par: 3, flag: '#3ad6c4',
    tip: 'Tepe ve çukurlar topu yavaşlatır, biraz daha sert vurun.',
    tee: [0, 0.55], cup: [0, 8.9],
    outer: rect(-0.6, 0, 0.6, 9.5), open: [],
    islands: [], posts: [[-0.25, 3.6, 0.09], [0.28, 6.1, 0.09]],
    h(x, z) {
      const w = sm(1.4, 2.2, z) * (1 - sm(7.6, 8.3, z));
      return w * (0.065 * Math.sin((z - 1.4) * 2.3) + 0.03 * x * Math.cos(z * 1.1)) + bowl(x, z, this.cup, 0.7, 0.04);
    },
    place: { x: 4, z: -25, yaw: 0 },
    shell: [-0.45, 5.0],
  },
  {
    id: 8, name: 'Kayan Taşlar', par: 3, flag: '#e86f9a',
    tip: 'Taşlar sağa sola kayar. Boşluğu kollayın.',
    tee: [0, 0.55], cup: [0.35, 8.2],
    outer: rect(-0.7, 0, 0.7, 9), open: [],
    islands: [], posts: [],
    h(x, z) { return -0.012 * z + bowl(x, z, this.cup, 0.7, 0.04); },
    movers: [
      { type: 'block', c: [0, 3.2], hw: 0.24, hd: 0.15, axis: [1, 0], amp: 0.44, period: 3.4, phase: 0 },
      { type: 'block', c: [0, 5.8], hw: 0.24, hd: 0.15, axis: [1, 0], amp: 0.44, period: 2.7, phase: Math.PI },
    ],
    place: { x: 4, z: -12, yaw: 0 },
    shell: [-0.55, 8.6],
  },
  {
    id: 9, name: 'Deniz Feneri', par: 4, flag: '#ffffff',
    tip: 'Üst kenardaki boşluktan top gölete düşer. Dönüşte yokuş aşağı hızlanır.',
    tee: [0, 0.55], cup: [2.8, 2.0],
    outer: [[-0.6, 0], [0.6, 0], [0.6, 6.0], [2.2, 6.0], [2.2, 1.2], [3.4, 1.2], [3.4, 6.7], [2.9, 7.2], [1.9, 7.2], [0.9, 7.2], [-0.1, 7.2], [-0.6, 6.7]],
    open: [8],
    water: [[0.55, 7.22, 2.25, 8.5]],
    islands: [], posts: [],
    h(x, z) {
      const right = sm(1.0, 2.4, x);
      return 0.05 * (z / 7) * (1 - right) + right * (-0.22 * (1 - sm(1.2, 7.0, z))) + bowl(x, z, this.cup, 0.85, 0.05);
    },
    place: { x: 4, z: 1, yaw: 0 },
    shell: [3.15, 6.6],
  },
];

// Yerel -> dünya dönüşümü (yaw: y ekseni etrafında dönme)
export function toWorld(hole, x, z) {
  const c = Math.cos(hole.place.yaw), s = Math.sin(hole.place.yaw);
  return [hole.place.x + c * x + s * z, hole.place.z - s * x + c * z];
}
export function toLocalDir(hole, dx, dz) {
  const c = Math.cos(hole.place.yaw), s = Math.sin(hole.place.yaw);
  return [c * dx - s * dz, s * dx + c * dz];
}
export function holeBounds(hole) {
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
  for (const [x, z] of hole.outer) {
    const [wx, wz] = toWorld(hole, x, z);
    x0 = Math.min(x0, wx); x1 = Math.max(x1, wx); z0 = Math.min(z0, wz); z1 = Math.max(z1, wz);
  }
  return { x0, z0, x1, z1 };
}
export const PLATEAU_Y = 8.0;
export const PAD_TOP = 0.2; // pist yüzeyi, zeminden yükseklik
