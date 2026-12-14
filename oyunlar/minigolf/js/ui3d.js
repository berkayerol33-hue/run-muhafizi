// VR içi paneller: el kartı (durum), skor kartı, ortada beliren mesajlar. Canvas dokulu düzlemler.
import * as THREE from './three.module.js';

export class Panel {
  constructor(w, h, pxPerM = 1024) {
    this.c = document.createElement('canvas'); this.c.width = Math.round(w * pxPerM); this.c.height = Math.round(h * pxPerM);
    this.ctx = this.c.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.c); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthWrite: false, toneMapped: false }));
    this.mesh.renderOrder = 20;
  }
  update() { this.tex.needsUpdate = true; }
}

function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

// Elin üstündeki küçük kart
export function drawWrist(p, s) {
  const { ctx, c } = p; const W = c.width, H = c.height;
  ctx.clearRect(0, 0, W, H);
  rr(ctx, 4, 4, W - 8, H - 8, 26); ctx.fillStyle = 'rgba(14,32,44,0.86)'; ctx.fill();
  ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(255,214,150,0.55)'; ctx.stroke();
  ctx.fillStyle = '#ffd696'; ctx.font = `700 34px ${FONT}`; ctx.textBaseline = 'top';
  ctx.fillText(`${s.holeNo}. delik · ${s.holeName}`, 26, 22);
  ctx.fillStyle = '#cfe6ee'; ctx.font = `500 28px ${FONT}`;
  ctx.fillText(`Par ${s.par}`, 26, 66);
  ctx.fillStyle = s.color; ctx.beginPath(); ctx.arc(40, 132, 14, 0, 7); ctx.fill();
  ctx.fillStyle = '#ffffff'; ctx.font = `700 34px ${FONT}`;
  ctx.fillText(`${s.player}`, 64, 113);
  ctx.fillStyle = '#cfe6ee'; ctx.font = `500 30px ${FONT}`;
  ctx.fillText(`Vuruş: ${s.strokes}`, 26, 162);
  ctx.textAlign = 'right'; ctx.fillStyle = '#9fc4cf'; ctx.font = `500 24px ${FONT}`;
  ctx.fillText(`Toplam ${s.total >= 0 ? '+' : ''}${s.total}`, W - 26, 70);
  ctx.fillText(`Kabuk ${s.shells}/9`, W - 26, 166);
  ctx.textAlign = 'left';
  p.update();
}

// Skor kartı
export function drawCard(p, st) {
  const { ctx, c } = p; const W = c.width, H = c.height;
  ctx.clearRect(0, 0, W, H);
  rr(ctx, 6, 6, W - 12, H - 12, 34);
  const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, 'rgba(250,244,230,0.97)'); g.addColorStop(1, 'rgba(236,224,198,0.97)');
  ctx.fillStyle = g; ctx.fill(); ctx.lineWidth = 8; ctx.strokeStyle = '#1f4f86'; ctx.stroke();
  ctx.fillStyle = '#1f4f86'; ctx.font = `700 54px Georgia, serif`; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
  ctx.fillText(st.title, W / 2, 62);
  const holes = st.holes, n = holes.length;
  const x0 = 210, cw = (W - x0 - 150) / n, y0 = 120, rh = 62;
  ctx.font = `600 30px ${FONT}`; ctx.fillStyle = '#5a4630';
  ctx.textAlign = 'left'; ctx.fillText('Delik', 30, y0 + rh / 2); ctx.fillText('Par', 30, y0 + rh * 1.5);
  ctx.textAlign = 'center';
  holes.forEach((h, i) => {
    const x = x0 + cw * i + cw / 2;
    if (i === st.current) { ctx.fillStyle = 'rgba(31,79,134,0.12)'; ctx.fillRect(x0 + cw * i, y0, cw, rh * (2 + st.players.length)); }
    ctx.fillStyle = '#1f4f86'; ctx.fillText(String(h.id), x, y0 + rh / 2);
    ctx.fillStyle = '#5a4630'; ctx.fillText(String(h.par), x, y0 + rh * 1.5);
  });
  ctx.fillStyle = '#1f4f86'; ctx.fillText('Top.', W - 75, y0 + rh / 2);
  ctx.fillStyle = '#5a4630'; ctx.fillText(String(holes.reduce((a, h) => a + h.par, 0)), W - 75, y0 + rh * 1.5);
  ctx.strokeStyle = 'rgba(90,70,48,0.35)'; ctx.lineWidth = 2;
  for (let r = 1; r <= 2 + st.players.length; r++) { ctx.beginPath(); ctx.moveTo(24, y0 + rh * r); ctx.lineTo(W - 24, y0 + rh * r); ctx.stroke(); }
  st.players.forEach((pl, k) => {
    const y = y0 + rh * (2.5 + k);
    ctx.textAlign = 'left'; ctx.fillStyle = pl.color; ctx.beginPath(); ctx.arc(42, y, 12, 0, 7); ctx.fill();
    ctx.fillStyle = '#2a2a2a'; ctx.font = `700 30px ${FONT}`; ctx.fillText(pl.name.slice(0, 9), 62, y);
    ctx.textAlign = 'center'; ctx.font = `600 32px ${FONT}`;
    let tot = 0;
    pl.strokes.forEach((s, i) => {
      if (!s) return; tot += s; const x = x0 + cw * i + cw / 2, d = s - holes[i].par;
      if (d < 0) { ctx.strokeStyle = '#c0392b'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, 22, 0, 7); ctx.stroke(); }
      if (d > 0) { ctx.strokeStyle = '#555'; ctx.lineWidth = 2; ctx.strokeRect(x - 21, y - 21, 42, 42); }
      ctx.fillStyle = s === 1 ? '#c0392b' : '#2a2a2a'; ctx.fillText(String(s), x, y);
    });
    ctx.fillStyle = '#1f4f86'; ctx.font = `700 34px ${FONT}`; ctx.fillText(tot ? String(tot) : '–', W - 75, y);
  });
  if (st.footer) { ctx.fillStyle = '#7a4a1e'; ctx.font = `600 30px ${FONT}`; ctx.fillText(st.footer, W / 2, H - 46); }
  p.update();
}

// Ortada beliren kısa mesaj
export function drawToast(p, title, sub) {
  const { ctx, c } = p; const W = c.width, H = c.height;
  ctx.clearRect(0, 0, W, H);
  rr(ctx, 6, 6, W - 12, H - 12, 40); ctx.fillStyle = 'rgba(10,26,36,0.78)'; ctx.fill();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffd696'; ctx.font = `700 64px Georgia, serif`; ctx.fillText(title, W / 2, sub ? H * 0.4 : H / 2);
  if (sub) { ctx.fillStyle = '#e6f2f5'; ctx.font = `500 34px ${FONT}`; ctx.fillText(sub, W / 2, H * 0.72); }
  p.update();
}
