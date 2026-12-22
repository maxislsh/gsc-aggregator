// Hand-rolled SVG charts: a sparkline and an interactive line chart.
// Each series gets its own scale (as in Search Console); the tooltip shows real values.
import { esc, shortDate, longDate } from './util.js?v=202612221349';
import { tr } from './i18n.js?v=202612221349';

const clean = v => v.filter(x => x != null && isFinite(x));

function pathOf(vals, x, y) {
  let d = '', pen = false;
  vals.forEach((v, i) => {
    if (v == null || !isFinite(v)) { pen = false; return; }
    d += (pen ? 'L' : 'M') + x(i).toFixed(1) + ',' + y(v).toFixed(1);
    pen = true;
  });
  return d;
}

// series: [{ values, color, fill }]
export function spark(series, w = 300, h = 56) {
  const body = series.map(s => {
    const n = s.values.length;
    if (n < 2) return '';
    const vals = clean(s.values), hi = Math.max(...vals, 1), lo = Math.min(...vals);
    // invert: lower is better (position), so it is drawn at the top.
    const x = i => (i / (n - 1)) * w, y = s.invert ? v => 4 + ((v - lo) / (hi - lo || 1)) * (h - 8) : v => h - 2 - (v / hi) * (h - 8);
    const d = pathOf(s.values, x, y);
    return (s.fill ? `<path class="area" d="${d}L${w},${h}L0,${h}Z" fill="${s.color}"/>` : '') +
      `<path d="${d}" stroke="${s.color}"/>`;
  }).join('');
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">${body}</svg>`;
}

// cfg: { dates, prevDates?, notes?: [{ date, text }], events?: [{ name, kind, start, end }], series: [{ label, color, values, prev?, f, invert }] }
// Returns a cleanup function.
export function drawChart(host, cfg) {
  if (!host) return () => {};
  host.innerHTML = '<svg class="chart" role="img" aria-label="Daily chart"></svg><div class="tip" hidden></div>';
  const svg = host.querySelector('svg'), tip = host.querySelector('.tip');
  const n = cfg.dates.length;
  let geo = null;
  const evs = (cfg.events || []).map(ev => {
    const a = cfg.dates.findIndex(d => d >= ev.start);
    let b = -1;
    for (let i = n - 1; i >= 0; i--) if (!ev.end || cfg.dates[i] <= ev.end) { b = i; break; }
    return a < 0 || b < a ? null : { ...ev, a, b };
  }).filter(Boolean).sort((p, q) => p.a - q.a);

  const draw = () => {
    const W = host.clientWidth || 600, H = host.clientHeight || 300, pl = 4, pr = 4, pt = 10, pb = 26;
    const x = i => n < 2 ? W / 2 : pl + (i / (n - 1)) * (W - pl - pr);
    let out = '';
    for (let g = 0; g <= 3; g++) { const y = pt + g * (H - pt - pb) / 3; out += `<line class="gl" x1="${pl}" x2="${W - pr}" y1="${y}" y2="${y}"/>`; }
    const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(W / 80))));
    for (let i = 0; i < n; i += every) {
      const anchor = n === 1 ? 'middle' : i === 0 ? 'start' : x(i) > W - 40 ? 'end' : 'middle';
      out += `<text class="ax" x="${x(i)}" y="${H - 6}" text-anchor="${anchor}">${esc(shortDate(cfg.dates[i]))}</text>`;
    }
    // Shaded bands for Google updates that overlap the visible dates.
    const half = n < 2 ? 12 : (W - pl - pr) / (n - 1) / 2;
    // Labels go in rows so overlapping rollouts stay readable; a label that fits nowhere is left to the tooltip.
    const rows = [];
    for (const ev of evs) {
      const a = Math.max(0, x(ev.a) - half), b = Math.min(W - pr, x(ev.b) + half);
      out += `<rect class="ev ${ev.kind}" x="${a}" y="${pt}" width="${Math.max(2, b - a)}" height="${H - pt - pb}"><title>${esc(tr(ev.name))}</title></rect>`;
      if (ev.a > 0 || ev.start >= cfg.dates[0]) out += `<line class="evb ${ev.kind}" x1="${a}" x2="${a}" y1="${pt}" y2="${H - pb}"/>`;
      const label = tr(ev.name.replace(/ update$/, '')), lw = label.length * 6.6 + 10;
      const r = rows.findIndex(end => end <= Math.min(a, W - pr - lw));
      const row = r < 0 ? rows.length : r;
      const lx = Math.min(a, W - pr - lw);
      if (row < 3 && (r < 0 || rows[row] <= lx)) { rows[row] = lx + lw; out += `<text class="evl" x="${lx + 4}" y="${pt + 12 + row * 14}">${esc(label)}</text>`; }
    }
    // Your own notes: a solid line with a dot at the top.
    for (const nt of cfg.notes || []) {
      const i = cfg.dates.indexOf(nt.date);
      if (i < 0) continue;
      out += `<line class="nt" x1="${x(i)}" x2="${x(i)}" y1="${pt}" y2="${H - pb}"/><circle class="ntd" cx="${x(i)}" cy="${pt + 3}" r="4"><title>${esc(nt.text)}</title></circle>`;
    }
    // Unusual days: a triangle on the axis, up or down. Click the day for the reasons.
    for (const an of cfg.anoms || []) {
      const i = cfg.dates.indexOf(an.date);
      if (i < 0) continue;
      const cx = x(i), by = H - pb;
      out += `<line class="anl ${an.dir}" x1="${cx}" x2="${cx}" y1="${pt}" y2="${by}"/>`;
      out += an.dir === 'up' ? `<path class="an up" d="M${cx - 6},${by - 1}L${cx + 6},${by - 1}L${cx},${by - 11}Z"/>` : `<path class="an down" d="M${cx - 6},${by - 11}L${cx + 6},${by - 11}L${cx},${by - 1}Z"/>`;
    }
    for (const s of cfg.series) {
      const all = clean([...s.values, ...(s.prev || [])]);
      let lo = 0, hi = Math.max(...all, 0) || 1;
      if (s.invert) { lo = Math.max(0, Math.min(...all) - 0.5); hi = Math.max(...all) + 0.5; }
      const span = (hi - lo) || 1;
      const y = v => s.invert ? pt + ((v - lo) / span) * (H - pt - pb) : H - pb - ((v - lo) / span) * (H - pt - pb);
      const pv = s.prev ? s.prev.slice(0, n) : null;
      if (n === 1) {
        // A single day has no line to draw, so mark it with dots.
        if (pv && pv[0] != null) out += `<circle cx="${x(0)}" cy="${y(pv[0])}" r="5" fill="none" stroke="${s.color}" stroke-dasharray="2 2"/>`;
        if (s.values[0] != null) out += `<circle cx="${x(0)}" cy="${y(s.values[0])}" r="6" fill="${s.color}"/>`;
        continue;
      }
      if (pv) out += `<path class="ln pv" d="${pathOf(pv, x, y)}" stroke="${s.color}"/>`;
      out += `<path class="ln" d="${pathOf(s.values, x, y)}" stroke="${s.color}"/>`;
    }
    out += `<line class="cur" x1="-9" x2="-9" y1="${pt}" y2="${H - pb}"/>`;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.setAttribute('width', W); svg.setAttribute('height', H);
    svg.innerHTML = out;
    geo = { W, pl, pr, x };
  };

  const move = e => {
    if (!geo || n < 1) return;
    const rect = svg.getBoundingClientRect();
    const i = n < 2 ? 0 : Math.max(0, Math.min(n - 1, Math.round(((e.clientX - rect.left - geo.pl) / (geo.W - geo.pl - geo.pr)) * (n - 1))));
    const cx = geo.x(i), cur = svg.querySelector('.cur');
    cur.setAttribute('x1', cx); cur.setAttribute('x2', cx);
    tip.innerHTML = `<b>${esc(longDate(cfg.dates[i]))}</b>` + cfg.series.map(s =>
      `<div style="--c:${s.color}"><span><i></i>${esc(s.label)}</span><span>${esc(s.f(s.values[i]))}${s.prev && i < s.prev.length ? ` <em>/ ${esc(s.f(s.prev[i]))}</em>` : ''}</span></div>`).join('') +
      (cfg.notes || []).filter(nt => nt.date === cfg.dates[i]).map(nt => `<div class="ntt">✎ ${esc(nt.text)}</div>`).join('') +
      (cfg.anoms || []).filter(an => an.date === cfg.dates[i]).map(an => `<div class="ant ${an.dir}">⚠ ${esc(an.text)}</div>`).join('') +
      evs.filter(ev => i >= ev.a && i <= ev.b).map(ev => `<div class="evt ${ev.kind}">${esc(tr(ev.name))}</div>`).join('') +
      (cfg.prevDates?.[i] ? `<div><em>vs ${esc(shortDate(cfg.prevDates[i]))}</em></div>` : '');
    tip.hidden = false;
    const tw = tip.offsetWidth;
    tip.style.left = (cx + 14 + tw > geo.W ? Math.max(0, cx - 14 - tw) : cx + 14) + 'px';
  };
  const leave = () => { tip.hidden = true; const cur = svg.querySelector('.cur'); cur?.setAttribute('x1', -9); cur?.setAttribute('x2', -9); };
  svg.addEventListener('pointermove', move);
  svg.addEventListener('pointerleave', leave);
  const pick = e => {
    if (!geo || !cfg.onPick || n < 2) return;
    const rect = svg.getBoundingClientRect();
    const i = Math.max(0, Math.min(n - 1, Math.round(((e.clientX - rect.left - geo.pl) / (geo.W - geo.pl - geo.pr)) * (n - 1))));
    if ((cfg.anoms || []).some(an => an.date === cfg.dates[i])) cfg.onPick(cfg.dates[i]);
  };
  svg.addEventListener('click', pick);

  const chartObserver = new ResizeObserver(draw);
  chartObserver.observe(host);
  draw();
  return () => chartObserver.disconnect();
}
