'use strict';
// UI wiring, keyboard shortcuts, plugin loading and startup.

const ALL_TF = ['M5', 'M15', 'M30', 'H1', 'H4', 'D1', 'W1'];
const DEFAULT_TF_PINS = ['M15', 'H1', 'H4', 'D1'];
function tfPins() {
  try {
    const list = JSON.parse(localStorage.getItem('fxlab_tf_pins') || 'null');
    if (Array.isArray(list)) return ALL_TF.filter((tf) => list.includes(tf));
  } catch (e) { /* dùng mặc định */ }
  return DEFAULT_TF_PINS.slice();
}
function renderTfs() {
  const pins = tfPins();
  const shown = pins.slice();
  if (S.tf && ALL_TF.includes(S.tf) && !shown.includes(S.tf)) shown.push(S.tf);
  $('tf-pins').innerHTML = shown.map((tf) => `<button data-tf="${tf}" class="${tf === S.tf ? 'active' : ''}">${tf}</button>`).join('');
  $('tf-menu').innerHTML = ALL_TF.map((tf) => {
    const on = pins.includes(tf);
    return `<button type="button" data-tf="${tf}" class="${tf === S.tf ? 'active' : ''}">${tf}</button>` +
      `<button type="button" class="tf-star${on ? ' on' : ''}" data-pin="${tf}" title="${on ? 'Bỏ khỏi thanh' : 'Hiện trên thanh'}">${on ? '★' : '☆'}</button>`;
  }).join('');
}
window.renderTfs = renderTfs;
$('tfs').addEventListener('click', (e) => {
  const pin = e.target.closest('[data-pin]');
  if (pin) {
    const cur = tfPins();
    const tf = pin.dataset.pin;
    const next = cur.includes(tf) ? cur.filter((x) => x !== tf) : ALL_TF.filter((x) => cur.includes(x) || x === tf);
    localStorage.setItem('fxlab_tf_pins', JSON.stringify(next));
    if (window.Account) Account.touch();
    renderTfs();
    return;
  }
  if (e.target.closest('#btn-tf')) { $('tf-menu').classList.toggle('hidden'); return; }
  const btn = e.target.closest('#tfs [data-tf]');
  if (!btn) return;
  $('tf-menu').classList.add('hidden');
  changeTF(btn.dataset.tf);
});
document.addEventListener('mousedown', (e) => { if (!e.target.closest('#tfs')) $('tf-menu').classList.add('hidden'); });
document.querySelectorAll('[data-tool]').forEach((b) => b.addEventListener('click', () => Draw.setTool(b.dataset.tool)));
$('btn-indicators').addEventListener('click', () => Ind.openPicker());
$('undo-draw').addEventListener('click', () => Draw.undo());
$('redo-draw').addEventListener('click', () => Draw.redo());
$('clear-draw').addEventListener('click', () => { if (S.drawings.length && confirm('Xóa tất cả hình vẽ?')) Draw.clear(); });

const HIDE_KEY = 'fxlab_layers';
function readLayers() {
  try {
    const o = JSON.parse(localStorage.getItem(HIDE_KEY) || '{}');
    return { draw: !!o.draw, ind: !!o.ind, pos: !!o.pos };
  } catch (e) { return { draw: false, ind: false, pos: false }; }
}
function placeEyeMenu() {
  const menu = $('eye-menu');
  const r = $('btn-eye').getBoundingClientRect();
  const top = Math.max(8, Math.round(r.bottom - menu.offsetHeight));
  menu.style.left = Math.round(r.right + 6) + 'px';
  menu.style.top = top + 'px';
}
function applyLayers(st) {
  document.body.classList.toggle('hide-drawings', st.draw);
  document.body.classList.toggle('hide-indicators', st.ind);
  document.body.classList.toggle('hide-positions', st.pos);
  if (window.Ind && Ind.setChartsHidden) Ind.setChartsHidden(st.ind);
  if (window.Draw && Draw.dirty) Draw.dirty();
  if (typeof refreshTradeVisuals === 'function') refreshTradeVisuals();
  $('btn-eye').classList.toggle('active', st.draw || st.ind || st.pos);
  for (const key of ['draw', 'ind', 'pos']) {
    const b = $('eye-menu').querySelector(`[data-hide="${key}"]`);
    if (b) b.classList.toggle('on', st[key]);
  }
}
function saveLayers(st) {
  localStorage.setItem(HIDE_KEY, JSON.stringify(st));
  if (window.Account) Account.touch();
  applyLayers(st);
}
applyLayers(readLayers());
$('btn-eye').addEventListener('click', (e) => {
  e.stopPropagation();
  const menu = $('eye-menu');
  const willOpen = menu.classList.contains('hidden');
  menu.classList.toggle('hidden');
  if (willOpen) placeEyeMenu();
});
$('eye-menu').addEventListener('click', (e) => {
  const b = e.target.closest('[data-hide]');
  if (!b) return;
  e.stopPropagation();
  const st = readLayers();
  if (b.dataset.hide === 'all') {
    const on = !(st.draw && st.ind && st.pos);
    st.draw = st.ind = st.pos = on;
  } else st[b.dataset.hide] = !st[b.dataset.hide];
  saveLayers(st);
});
document.addEventListener('mousedown', (e) => { if (!e.target.closest('#eye-wrap')) $('eye-menu').classList.add('hidden'); });
$('btn-goto').addEventListener('click', gotoDate);
$('btn-back').addEventListener('click', stepBack);
$('btn-next').addEventListener('click', stepForward);
$('btn-play').addEventListener('click', togglePlay);
$('btn-exit-replay').addEventListener('click', exitReplay);
$('speed').addEventListener('change', () => { if (S.timer) { stopPlay(); togglePlay(); } });
$('btn-update').addEventListener('click', updateData);
const narrowSide = window.matchMedia('(max-width: 900px)');
function sideHiddenNow() {
  // A phone or iPad keeps the order panel closed until this visit opens it, so the chart stays full width.
  if (narrowSide.matches) return sessionStorage.getItem('fxlab_side_narrow') !== 'open';
  return localStorage.getItem('fxlab_side_hidden') === '1';
}
function setSideHidden(hidden) {
  document.body.classList.toggle('side-hidden', hidden);
  $('btn-side').classList.toggle('active', !hidden);
  if (narrowSide.matches) sessionStorage.setItem('fxlab_side_narrow', hidden ? '' : 'open');
  else localStorage.setItem('fxlab_side_hidden', hidden ? '1' : '');
  if (window.Account) Account.touch();
  Draw.dirty();
}
setSideHidden(sideHiddenNow());
narrowSide.addEventListener('change', () => setSideHidden(sideHiddenNow()));
$('btn-side').addEventListener('click', () => setSideHidden(!document.body.classList.contains('side-hidden')));
$('btn-buy').addEventListener('click', () => placeOrder('buy'));
$('btn-sell').addEventListener('click', () => placeOrder('sell'));
$('btn-export').addEventListener('click', exportCsv);
$('btn-reset').addEventListener('click', resetSession);
$('symbol').addEventListener('change', (e) => { save(); openSymbol(e.target.value); });
$('tz').addEventListener('change', async (e) => {
  const cursor = S.replay ? cursorUtc() : null;
  S.tz = +e.target.value;
  localStorage.setItem('fxlab_tz', S.tz);
  if (window.Account) Account.touch();
  await loadData(S.tf, cursor);
});
for (const id of [...Object.values(SETTING_INPUTS), 's-otype']) {
  $(id).addEventListener('change', () => {
    readSettings();
    $('oprice-row').classList.toggle('hidden', S.settings.otype === 'market');
    if (S.settings.otype !== 'market' && !$('oprice').value && S.end) $('oprice').value = fmtPrice(curBar().close);
    S.statSig = '';
    updateUI(); save(); Draw.dirty();
  });
}
$('oprice').addEventListener('input', updateLotPreview);
$('positions').addEventListener('change', (e) => {
  const el = e.target;
  if (el.dataset.f) editLevel(+el.dataset.id, el.dataset.f, el.value);
});
$('positions').addEventListener('click', (e) => {
  const el = e.target.closest('button');
  if (!el) return;
  if (el.dataset.act === 'close') closeManual(+el.dataset.id);
  else if (el.dataset.act === 'be') moveBE(+el.dataset.id);
});
document.addEventListener('click', (e) => { if (e.target.tagName === 'BUTTON') e.target.blur(); });

document.addEventListener('keydown', (e) => {
  const typing = e.target.tagName === 'TEXTAREA' || (e.target.tagName === 'INPUT' && !['color', 'checkbox', 'button'].includes(e.target.type));
  if (typing || (e.target.tagName === 'SELECT' && e.key !== 'Delete' && e.key !== 'Escape')) return;
  if (!$('modal').classList.contains('hidden')) { if (e.key === 'Escape') closeModal(); return; }
  if (e.key === 'ArrowRight') { e.preventDefault(); stepForward(); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); stepBack(); }
  else if (e.key === ' ') { e.preventDefault(); togglePlay(); }
  else if (e.key === 'Escape') Draw.escape();
  else if (e.key === 'Delete' || e.key === 'Backspace') { if (Draw.removeSelected()) e.preventDefault(); }
  else if (e.shiftKey && e.key.toUpperCase() === 'B') placeOrder('buy');
  else if (e.shiftKey && e.key.toUpperCase() === 'S') placeOrder('sell');
  else if (e.ctrlKey && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); Draw.undo(); }
  else if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'h') { e.preventDefault(); Draw.hlineAtCursor(); }
  else if (e.ctrlKey && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) { e.preventDefault(); Draw.redo(); }
  else if (!e.ctrlKey && !e.altKey && !e.metaKey && e.key.toLowerCase() === 'p') setSideHidden(!document.body.classList.contains('side-hidden'));
});
window.addEventListener('beforeunload', () => { save(); if (window.Account) Account.flush(); });

function loadScript(src) {
  return new Promise((resolve) => {
    const el = document.createElement('script');
    el.src = src;
    el.onload = () => resolve(true);
    el.onerror = () => resolve(false);
    document.head.appendChild(el);
  });
}

async function loadIndicatorPlugins() {
  let files = [];
  try { files = await (await fetch(STATIC_SITE ? '/api/indicators.json' : '/api/indicators')).json(); } catch (e) { files = []; }
  const failed = [];
  let current = null;
  const onErr = (ev) => { if (current && ev.filename && ev.filename.includes(current)) failed.push(`${current}: ${ev.message}`); };
  window.addEventListener('error', onErr);
  for (const f of files) {
    current = f;
    if (!(await loadScript(`/static/indicators/${f}?v=${Date.now()}`))) failed.push(`${f}: không tải được`);
  }
  window.removeEventListener('error', onErr);
  if (failed.length) setStatus('Lỗi indicator: ' + failed.join(' | '), true);
}

(async function init() {
  await Account.prepare();
  S.tz = +(localStorage.getItem('fxlab_tz') ?? 7);
  $('tz').value = String(S.tz);
  await loadIndicatorPlugins();
  FX.loadUserScripts();
  Ind.init();
  let syms = ['EURUSD'];
  try { syms = await (await fetch(STATIC_SITE ? '/api/symbols.json' : '/api/symbols')).json(); } catch (e) { setStatus('Không kết nối được server.', true); }
  if (STATIC_SITE) {
    $('btn-update').textContent = '⟳ Tải lại dữ liệu';
    $('btn-update').title = 'Dữ liệu trên web được GitHub Actions cập nhật tự động mỗi giờ';
  }
  $('symbol').innerHTML = syms.map((s) => `<option>${s}</option>`).join('');
  const sym = localStorage.getItem('fxlab_symbol');
  const start = syms.includes(sym) ? sym : syms[0];
  $('symbol').value = start;
  await openSymbol(start);
})();
