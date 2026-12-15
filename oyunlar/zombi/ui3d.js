// Son Mevzi — 3B tuval paneller (mağaza, menü, bilek göstergesi, round yazısı)
import * as THREE from './three.module.js';

export class Panel {
  constructor(w, h, cw, ch, opts = {}) {
    this.cw = cw; this.ch = ch; this.w = w; this.h = h;
    this.canvas = document.createElement('canvas'); this.canvas.width = cw; this.canvas.height = ch;
    this.g = this.canvas.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.canvas); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
    this.mat = new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthWrite: opts.depthWrite ?? true, depthTest: opts.depthTest ?? true, toneMapped: false, fog: false, side: opts.side ?? THREE.FrontSide, opacity: opts.opacity ?? 1 });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), this.mat);
    this.mesh.renderOrder = opts.renderOrder ?? 5;
    this.buttons = []; this.hover = null;
  }
  begin() { this.buttons = []; const g = this.g; g.clearRect(0, 0, this.cw, this.ch); return g; }
  end() { this.tex.needsUpdate = true; }
  button(id, x, y, w, h, label, o = {}) {
    const g = this.g, hov = this.hover === id, en = o.enabled !== false;
    this.buttons.push({ id, x, y, w, h, enabled: en });
    roundRect(g, x, y, w, h, o.r ?? 14);
    g.fillStyle = !en ? 'rgba(60,58,56,0.85)' : hov ? (o.hov || '#f0a43c') : (o.bg || 'rgba(32,30,28,0.92)'); g.fill();
    g.lineWidth = hov ? 4 : 2; g.strokeStyle = en ? (o.border || '#c9882e') : '#555'; g.stroke();
    g.fillStyle = !en ? '#8b8680' : hov ? '#1a1008' : (o.fg || '#f3ead8');
    g.textAlign = o.align || 'center'; g.textBaseline = 'middle'; g.font = o.font || '700 30px Arial, sans-serif';
    const tx = o.align === 'left' ? x + 18 : x + w / 2;
    if (o.sub) { g.fillText(label, tx, y + h * 0.36); g.font = o.subFont || '500 22px Arial, sans-serif'; g.fillStyle = !en ? '#7a756f' : hov ? '#2a1a0a' : (o.subCol || '#d9b98a'); g.fillText(o.sub, tx, y + h * 0.72); }
    else g.fillText(label, tx, y + h / 2 + 1);
  }
  // uv (0..1) → buton
  pick(uv) { if (!uv) return null; const x = uv.x * this.cw, y = (1 - uv.y) * this.ch; for (const b of this.buttons) if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b; return null; }
}
export function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
export function panelBg(g, w, h, title) {
  roundRect(g, 4, 4, w - 8, h - 8, 26);
  const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(26,22,18,0.95)'); gr.addColorStop(1, 'rgba(12,10,9,0.95)'); g.fillStyle = gr; g.fill();
  g.lineWidth = 4; g.strokeStyle = '#8a5a22'; g.stroke();
  if (title) { g.fillStyle = '#ffcf7a'; g.font = '900 46px Arial, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillText(title, 32, 62); }
}
