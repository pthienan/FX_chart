// Zigzag đỉnh/đáy đã xác nhận. Nến giữa phải nhô hẳn khỏi `wing` nến mỗi bên.
// Điểm chỉ được công nhận ở nến thứ `wing` sau đỉnh hoặc đáy, nên replay không nhìn trước.
// Đường không nối vào đỉnh/đáy phá mức nhưng chưa đủ số nến đóng (tag rỗng).
// Nhánh cuối chỉ kéo tới cực trị khi cú phá đã đủ nến đóng.
(() => {
const UP = '#089981';
const DOWN = '#f23645';
const BADGE_HIGH = '#8f3a3a';
const BADGE_LOW = '#157a56';
const FONT = '-apple-system, "Segoe UI", Roboto, Arial, sans-serif';

function pushLine(pts, s) {
  if (!s || !s.tag) return;
  const prev = pts.length ? pts[pts.length - 1] : null;
  if (prev && prev.kind === s.kind) {
    const take = s.kind === 'H' ? s.price >= prev.price : s.price <= prev.price;
    if (take) pts[pts.length - 1] = s;
  } else pts.push(s);
}

function closesBeyond(bars, from, to, level, up) {
  let n = 0;
  const end = Math.min(bars.length - 1, to);
  for (let i = from + 1; i <= end; i++) {
    if (up ? bars[i].close > level : bars[i].close < level) n++;
  }
  return n;
}

function tagHigh(sw, bars, conf, from, until, need) {
  if (!conf) { sw.tag = 'High'; return; }
  if (sw.price > conf.price) sw.tag = closesBeyond(bars, from, until, conf.price, true) >= need ? 'HH' : '';
  else sw.tag = 'LH';
}

function tagLow(sw, bars, conf, from, until, need) {
  if (!conf) { sw.tag = 'Low'; return; }
  if (sw.price < conf.price) sw.tag = closesBeyond(bars, from, until, conf.price, false) >= need ? 'LL' : '';
  else sw.tag = 'HL';
}

function pill(ctx, text, x, y, bg, above) {
  ctx.font = `bold 11px ${FONT}`;
  const w = Math.ceil(ctx.measureText(text).width) + 10;
  const bh = 16;
  const left = Math.round(x - w / 2);
  const top = above ? Math.round(y - 10 - bh) : Math.round(y + 10);
  ctx.fillStyle = bg;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(left, top, w, bh, 3);
  else ctx.rect(left, top, w, bh);
  ctx.fill();
  ctx.beginPath();
  if (above) {
    ctx.moveTo(x - 4, top + bh);
    ctx.lineTo(x + 4, top + bh);
    ctx.lineTo(x, top + bh + 4);
  } else {
    ctx.moveTo(x - 4, top);
    ctx.lineTo(x + 4, top);
    ctx.lineTo(x, top - 4);
  }
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, top + bh / 2 + 0.5);
}

function mark(ctx, h, s, badge) {
  if (!s.tag) return;
  if (s.i < h.from - 1 || s.i > h.to) return;
  const x = h.x(s.i), y = h.y(s.price);
  if (x == null || y == null) return;
  const above = s.kind === 'H';
  if (badge) pill(ctx, s.tag, x, y, above ? BADGE_HIGH : BADGE_LOW, above);
  else {
    ctx.font = `bold 11px ${FONT}`;
    ctx.fillStyle = above ? UP : DOWN;
    ctx.textAlign = 'center';
    ctx.textBaseline = above ? 'bottom' : 'top';
    ctx.fillText(s.tag, x, above ? y - 5 : y + 5);
  }
}

FX.indicator({
  id: 'swing_hl',
  name: 'Đỉnh đáy',
  description: 'Zigzag đỉnh đáy. HH và LL chỉ tính khi có đủ số nến đóng phá đỉnh hoặc đáy trước.',
  pane: 'main',
  recompute: true,
  params: [
    { id: 'wing', label: 'Số nến mỗi bên', type: 'number', default: 10, min: 1, max: 100, step: 1 },
    { id: 'breaks', label: 'Số nến đóng phá mức', type: 'number', default: 3, min: 1, max: 20, step: 1 },
  ],
  plots: [],
  compute(bars, p) {
    const n = bars.length;
    const wing = Math.max(1, Math.round(p.wing) || 10);
    const raw = [];
    for (let i = wing; i < n; i++) {
      const c = i - wing;
      if (c < wing) continue;
      let top = true, bot = true;
      const hv = bars[c].high, lv = bars[c].low;
      for (let k = c - wing; k <= c + wing; k++) {
        if (k === c) continue;
        if (bars[k].high >= hv) top = false;
        if (bars[k].low <= lv) bot = false;
        if (!top && !bot) break;
      }
      if (top && bot) {
        const prev = raw.length ? raw[raw.length - 1].kind : 'L';
        raw.push(prev === 'H' ? { i: c, price: lv, kind: 'L' } : { i: c, price: hv, kind: 'H' });
      } else if (top) raw.push({ i: c, price: hv, kind: 'H' });
      else if (bot) raw.push({ i: c, price: lv, kind: 'L' });
    }
    const swings = [];
    for (const s of raw) {
      const last = swings[swings.length - 1];
      if (!last || last.kind !== s.kind) swings.push(s);
      else if (s.kind === 'H' ? s.price >= last.price : s.price <= last.price) swings[swings.length - 1] = s;
    }
    const need = Math.max(1, Math.round(p.breaks) || 3);
    let confH = null, confL = null;
    for (let s = 0; s < swings.length; s++) {
      const sw = swings[s];
      const from = s > 0 ? swings[s - 1].i : 0;
      const until = s + 1 < swings.length ? swings[s + 1].i : n - 1;
      if (sw.kind === 'H') tagHigh(sw, bars, confH, from, until, need);
      else tagLow(sw, bars, confL, from, until, need);
      if (sw.kind === 'H' && (sw.tag === 'High' || sw.tag === 'HH' || sw.tag === 'LH')) confH = sw;
      if (sw.kind === 'L' && (sw.tag === 'Low' || sw.tag === 'LL' || sw.tag === 'HL')) confL = sw;
    }
    let live = null;
    const last = swings[swings.length - 1];
    if (last && last.i < n - 1) {
      const kind = last.kind === 'H' ? 'L' : 'H';
      let bestI = -1, bestP = kind === 'L' ? Infinity : -Infinity;
      for (let i = last.i + 1; i < n; i++) {
        const v = kind === 'L' ? bars[i].low : bars[i].high;
        if (kind === 'L' ? v < bestP : v > bestP) { bestP = v; bestI = i; }
      }
      if (bestI >= 0) {
        live = { i: bestI, price: bestP, kind, tag: '', live: true };
        const conf = kind === 'H' ? confH : confL;
        if (!conf) live.tag = kind === 'H' ? 'High' : 'Low';
        else if (kind === 'H' ? bestP > conf.price : bestP < conf.price) {
          if (closesBeyond(bars, last.i, n - 1, conf.price, kind === 'H') >= need) live.tag = kind === 'H' ? 'High' : 'Low';
        }
        if (!live.tag) live = null;
      }
    }
    const drawn = [];
    for (const s of swings) pushLine(drawn, s);
    return { swings: drawn, live };
  },
  drawOver(ctx, h) {
    const swings = (h.res && h.res.swings) || [];
    const live = h.res && h.res.live;
    const pts = [];
    for (const s of swings) pushLine(pts, s);
    if (live && live.tag) pushLine(pts, live);
    if (pts.length >= 2) {
      ctx.lineWidth = 1.5;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      for (let k = 1; k < pts.length; k++) {
        const a = pts[k - 1], b = pts[k];
        if (a.i < h.from - 2 && b.i < h.from - 2) continue;
        if (a.i > h.to + 2 && b.i > h.to + 2) continue;
        const x1 = h.x(a.i), y1 = h.y(a.price), x2 = h.x(b.i), y2 = h.y(b.price);
        if (x1 == null || y1 == null || x2 == null || y2 == null) continue;
        ctx.strokeStyle = b.price >= a.price ? UP : DOWN;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
    }
    let lastH = null, lastL = null;
    for (const s of pts) {
      if (s.kind === 'H') lastH = s;
      else lastL = s;
    }
    for (const s of pts) mark(ctx, h, s, s === lastH || s === lastL);
  },
});
})();
