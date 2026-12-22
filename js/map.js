// Choropleth world map for the Countries tab. Loaded only when that tab opens.
import { PATHS, W, H } from './world.js?v=202612221354';
import { esc, fmt } from './util.js?v=202612221354';

// rows: [{ key: 'usa', c, i, pc }]; opts: { mode: 'clicks' | 'impressions' | 'change', name: code => label, tr }
export function drawMap(host, rows, opts) {
  if (!host) return () => {};
  const tr = opts.tr || (s => s), by = new Map(rows.map(r => [String(r.key).toLowerCase(), r]));
  const mode = opts.mode;
  const val = r => mode === 'impressions' ? r.i : mode === 'change' ? (r.pc == null ? null : r.c - r.pc) : r.c;
  const vals = rows.map(val).filter(v => v != null);
  const hi = Math.max(1, ...vals.map(Math.abs));
  // Square root keeps small countries visible next to one huge market.
  const color = v => {
    if (v == null || v === 0) return null;
    const k = Math.sqrt(Math.abs(v) / hi);
    const base = mode === 'change' ? (v > 0 ? 'var(--up)' : 'var(--down)') : mode === 'impressions' ? 'var(--impr)' : 'var(--clicks)';
    return `color-mix(in srgb, ${base} ${Math.round(18 + k * 82)}%, var(--panel2))`;
  };
  const shapes = Object.entries(PATHS).map(([k, d]) => {
    const r = by.get(k), c = r ? color(val(r)) : null;
    return `<path d="${d}" data-k="${k}"${c ? ` style="fill:${c}"` : ''}/>`;
  }).join('');
  const legend = mode === 'change'
    ? `<span><i style="background:var(--down)"></i>${esc(tr('Fewer clicks'))}</span><span><i style="background:var(--up)"></i>${esc(tr('More clicks'))}</span>`
    : `<span class="grad" style="--c:${mode === 'impressions' ? 'var(--impr)' : 'var(--clicks)'}"><b>0</b><i></i><b>${fmt.compact(hi)}</b></span>`;
  host.innerHTML = `<div class="map"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(tr('World map'))}">${shapes}</svg><div class="tip" hidden></div></div><div class="mapl">${legend}</div>`;
  const svg = host.querySelector('svg'), tip = host.querySelector('.tip');
  const move = e => {
    const p = e.target.closest('path');
    svg.querySelectorAll('path.hl').forEach(x => x.classList.remove('hl'));
    if (!p) { tip.hidden = true; return; }
    p.classList.add('hl');
    const k = p.dataset.k, r = by.get(k);
    const dc = r && r.pc != null ? r.c - r.pc : null;
    tip.innerHTML = `<b>${esc(opts.name(k))}</b>` + (r ? `<div>${esc(tr('Clicks'))}: <b>${fmt.int(r.c)}</b>${dc != null ? ` <span class="d ${dc > 0 ? 'up' : dc < 0 ? 'down' : 'flat'}">${dc > 0 ? '+' : dc < 0 ? '−' : '±'}${fmt.int(Math.abs(dc))}</span>` : ''}</div><div>${esc(tr('Impressions'))}: ${fmt.int(r.i)}</div><div>${esc(tr('Position'))}: ${fmt.pos(r.p)}</div>` : `<div class="muted">${esc(tr('No data'))}</div>`);
    const box = host.querySelector('.map').getBoundingClientRect();
    tip.hidden = false;
    const x = e.clientX - box.left, y = e.clientY - box.top;
    tip.style.left = Math.min(box.width - tip.offsetWidth - 4, x + 14) + 'px';
    tip.style.top = Math.max(0, y - tip.offsetHeight - 10) + 'px';
  };
  const leave = () => { tip.hidden = true; svg.querySelectorAll('path.hl').forEach(x => x.classList.remove('hl')); };
  svg.addEventListener('pointermove', move); svg.addEventListener('pointerleave', leave);
  return () => { svg.removeEventListener('pointermove', move); svg.removeEventListener('pointerleave', leave); };
}
