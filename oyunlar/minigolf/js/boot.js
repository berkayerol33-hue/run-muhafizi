// Menü ve ekran arayüzü bağlantıları
import { Game, PLAYER_COLORS } from './main.js';
import { HOLES } from './courses.js';

const $ = id => document.getElementById(id);
const state = { n: 1, light: 'sunset', qual: /OculusBrowser|Quest/i.test(navigator.userAgent) ? 'balanced' : 'high' };
let game = null;

function seg(id, key, attr) {
  const el = $(id);
  const set = v => { state[key] = v; for (const b of el.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset[attr] === String(v))); };
  el.addEventListener('click', e => { const b = e.target.closest('button'); if (b) { set(attr === 'n' ? +b.dataset.n : b.dataset[attr]); if (key === 'n') names(); } });
  set(state[key]);
}
const saved = (() => { try { return JSON.parse(localStorage.getItem('zkmg_names') || '[]'); } catch { return []; } })();
function names() {
  const box = $('names'); const old = [...box.querySelectorAll('input')].map(i => i.value);
  box.innerHTML = '';
  for (let i = 0; i < state.n; i++) {
    const l = document.createElement('label');
    l.innerHTML = `<span class="dot" style="background:${PLAYER_COLORS[i]}"></span><input maxlength="12" aria-label="${i + 1}. oyuncunun adı">`;
    l.querySelector('input').value = old[i] || saved[i] || `Oyuncu ${i + 1}`;
    box.appendChild(l);
  }
}
seg('pcount', 'n', 'n'); seg('light', 'light', 'v'); seg('qual', 'qual', 'v'); names();
try { const b = JSON.parse(localStorage.getItem('zkmg_best')); if (b) $('best').textContent = `Tek kişilik rekor: ${b} vuruş`; } catch { /* yok */ }

// VR desteği
const info = $('xrinfo'), vrBtn = $('vr');
(async () => {
  let ok = false;
  try { ok = !!(navigator.xr && await navigator.xr.isSessionSupported('immersive-vr')); } catch { ok = false; }
  if (ok) { vrBtn.disabled = false; info.textContent = 'VR hazır. Kaskı takın ve “VR\'de oyna”ya basın.'; }
  else {
    info.classList.add('bad');
    info.textContent = window.top !== window.self
      ? 'Bu önizleme çerçevesinde VR açılmıyor olabilir. Oyunu Quest tarayıcısında kendi adresinden açınca VR düğmesi çalışır.'
      : 'Bu tarayıcıda VR yok. Ekranda oynayabilirsiniz.';
  }
})();

// Ekran arayüzü
const ui = {
  hud(s) {
    $('hHole').textContent = `${s.holeNo}. delik · ${s.holeName} · Par ${s.par}`;
    $('hDot').style.background = s.color; $('hPlayer').textContent = `${s.player} · ${s.strokes}. vuruş yapıldı`.replace('0. vuruş yapıldı', 'henüz vurmadı');
    $('hInfo').textContent = `Toplam ${s.total >= 0 ? '+' : ''}${s.total} · Kabuk ${s.shells}/9`;
  },
  toast(t, s, dur) {
    $('tTitle').textContent = t; $('tSub').textContent = s || '';
    const el = $('toast'); el.classList.add('on'); clearTimeout(ui._t); ui._t = setTimeout(() => el.classList.remove('on'), dur * 1000);
  },
  card(show, st, sticky) {
    const el = $('score');
    if (!show) { el.classList.remove('on'); return; }
    $('sTitle').textContent = st.title; $('sFoot').textContent = st.footer || '';
    let h = '<table><tr><th>Delik</th>' + st.holes.map(x => `<th>${x.id}</th>`).join('') + '<th>Top.</th></tr>';
    h += '<tr><td>Par</td>' + st.holes.map(x => `<td>${x.par}</td>`).join('') + `<td>${st.holes.reduce((a, x) => a + x.par, 0)}</td></tr>`;
    for (const p of st.players) {
      const tot = p.strokes.reduce((a, b) => a + b, 0);
      h += `<tr><td><span class="dot" style="display:inline-block;background:${p.color};margin-right:6px"></span>${esc(p.name)}</td>` + p.strokes.map((s, i) => `<td class="${s && s < st.holes[i].par ? 'u' : ''}">${s || ''}</td>`).join('') + `<td><b>${tot || ''}</b></td></tr>`;
    }
    $('sTable').innerHTML = h + '</table>';
    $('sBtn').textContent = sticky ? 'Yeni oyun' : 'Kapat';
    $('sBtn').onclick = () => { if (sticky) game.newGame(); else game.closeCard(); };
    el.classList.add('on');
  },
  power(p) { $('meterFill').style.width = (p * 100).toFixed(0) + '%'; },
  mode(m) {
    for (const id of ['hud', 'ctrl', 'keys']) $(id).classList.toggle('on', m === 'flat');
  },
};
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

async function start(vr) {
  const players = [...$('names').querySelectorAll('input')].map((inp, i) => ({ name: (inp.value.trim() || `Oyuncu ${i + 1}`).slice(0, 12), color: PLAYER_COLORS[i] }));
  try { localStorage.setItem('zkmg_names', JSON.stringify(players.map(p => p.name))); } catch { /* yok */ }
  const lefty = $('lefty').checked;
  let xrSession = null;
  // VR oturumu kullanıcı hareketi sırasında istenmeli: önce iste, sonra sahneyi kur
  if (vr) {
    try { xrSession = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor'] }); }
    catch (e) { info.classList.add('bad'); info.textContent = 'VR açılamadı: ' + (e.message || e) + '. Ekranda oynayabilirsiniz.'; return; }
  }
  $('menu').classList.add('hide'); $('loading').classList.add('on');
  await new Promise(r => setTimeout(r, 30));
  if (!game) {
    game = new Game({ quality: state.qual, preset: state.light, lefty, players, ui });
    try { game.init($('stage')); }
    catch (e) { $('loading').textContent = 'Oyun başlatılamadı: ' + (e.message || e); console.error(e); return; }
    globalThis.__game = game;
  } else {
    game.o.players = players; game.o.lefty = lefty; game.newGame();
  }
  $('loading').classList.remove('on');
  game.sound.init(); game.sound.ambience(state.light);
  if (xrSession) await game.renderer.xr.setSession(xrSession);
  else ui.mode('flat');
}
vrBtn.addEventListener('click', () => start(true));
$('flat').addEventListener('click', () => start(false));

// dokunmatik/fare düğmeleri
const hold = (id, on, off) => { const b = $(id); b.addEventListener('pointerdown', e => { e.preventDefault(); on(); }); for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, off); };
hold('left', () => game && (game.flat.leftHeld = true), () => game && (game.flat.leftHeld = false));
hold('right', () => game && (game.flat.rightHeld = true), () => game && (game.flat.rightHeld = false));
hold('hit', () => game?.flatDown(), () => game?.flatUp());
addEventListener('keydown', e => {
  if (e.code === 'Escape' && game && !game.renderer.xr.isPresenting) { $('menu').classList.remove('hide'); ui.mode('none'); }
});
export { HOLES };
