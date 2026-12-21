// Pulsedeck: Google Analytics 4 for many properties at once, in the browser.
// Views are plain template strings; English is the source text and i18n.js translates it.
import { esc, fmt, iso, addDays, today, range, shortDate, change, pool, toCSV, download, hue, matcher, toXLSX, debounce, getLocale } from './util.js?v=202612211347';
import { spark, drawChart } from './chart.js?v=202612211347';
import { LS, idbGet, idbSet, idbClear } from './store.js?v=202612211347';
import { gaProvider, signIn, signOut, hasToken, AuthError } from './ga.js?v=202612211347';
import { demoProvider } from './demo.js?v=202612211347';
import { DEFAULT_CLIENT_ID, SERPDECK_URL } from './config.js?v=202612211347';
import { LANGS, setLang, getLang, tr, t } from './i18n.js?v=202612211347';

const $ = s => document.querySelector(s);
const view = $('#view');

const M = {
  s: { label: 'Sessions', color: 'var(--clicks)', f: v => fmt.compact(v) },
  u: { label: 'Users', color: 'var(--impr)', f: v => fmt.compact(v) },
  k: { label: 'Key events', color: 'var(--accent)', f: v => fmt.compact(v) },
  kr: { label: 'Key event rate', color: 'var(--ctr)', f: v => pct(v), rate: true },
  r: { label: 'Revenue', color: 'var(--pos)', f: v => fmt.compact(v) },
  er: { label: 'Engagement rate', color: 'var(--mute)', f: v => pct(v), rate: true },
};
const pct = v => v == null || !isFinite(v) ? '—' : (v * 100).toFixed(v < 0.1 ? 2 : 1) + '%';
const derive = x => ({ ...x, kr: x.s ? x.k / x.s : 0, er: x.s ? x.e / x.s : 0 });

const S = {
  provider: null,
  props: [],
  data: new Map(),      // property id -> { cur, prev }
  rt: new Map(),        // property id -> active users now
  range: LS.get('range', { preset: '28d', cmp: 'prev' }),
  f: LS.get('filters', {}),
  pins: new Set(LS.get('pins', [])),
  sel: LS.get('sel', ['s', 'k']),
  sort: LS.get('sort', { k: 's', dir: -1 }),
  layout: LS.get('layout', 'cards'),
  q: '',
  loading: false,
  stale: false,
};
const save = () => { LS.set('range', S.range); LS.set('filters', S.f); LS.set('pins', [...S.pins]); LS.set('sel', S.sel); LS.set('sort', S.sort); LS.set('layout', S.layout); };

// ---------- dates ----------
const PRESETS = [['7d', 'Last 7 days', 7], ['28d', 'Last 28 days', 28], ['90d', 'Last 90 days', 90], ['6m', 'Last 6 months', 182], ['12m', 'Last 12 months', 364], ['custom', 'Custom dates', 0]];
function period() {
  const end = addDays(today(), -1);
  let a, b;
  if (S.range.preset === 'custom' && S.range.start && S.range.end) { a = S.range.start; b = S.range.end; }
  else { const n = (PRESETS.find(p => p[0] === S.range.preset) || PRESETS[1])[2] || 28; b = end; a = addDays(end, -(n - 1)); }
  const len = range(a, b).length;
  let prev = null;
  if (S.range.cmp === 'prev') prev = [addDays(a, -len), addDays(a, -1)];
  if (S.range.cmp === 'yoy') prev = [addDays(a, -364), addDays(b, -364)];
  return { start: a, end: b, len, prev };
}
const periodText = () => { const p = period(); return `${shortDate(p.start)} – ${shortDate(p.end)}`; };

// ---------- cache ----------
// Days older than three days are final in GA4, so those reports keep for a week; fresher ones for an hour.
async function cached(key, end, fn) {
  const full = S.provider.id + '|' + key;
  const hit = await idbGet('rep', full);
  const ttl = end < addDays(today(), -3) ? 7 * 864e5 : 36e5;
  if (hit && Date.now() - hit.at < ttl && !S.force) return hit.v;
  const v = await fn();
  if (S.provider.id !== 'demo') idbSet('rep', full, { at: Date.now(), v });
  return v;
}
const fkey = () => JSON.stringify(S.f);
const getDaily = (id, a, b) => cached(`d|${id}|${a}|${b}|${fkey()}`, b, () => S.provider.daily(id, a, b, S.f));
const getBreak = (id, dim, a, b) => cached(`b|${id}|${dim}|${a}|${b}|${fkey()}`, b, () => S.provider.breakdown(id, dim, a, b, S.f));

// Fill days with no data with zeros so every chart has the same dates.
function fill(rows, a, b) {
  const m = new Map(rows.map(r => [r.date, r]));
  return range(a, b).map(d => m.get(d) || { date: d, s: 0, u: 0, k: 0, r: 0, e: 0 });
}

// ---------- loading ----------
const prog = $('#prog i');
let loadId = 0;
async function loadAll() {
  const my = ++loadId, p = period();
  S.loading = true; S.data = new Map();
  render();
  await pool(S.props, 4, async pr => {
    const [cur, prev] = await Promise.all([getDaily(pr.id, p.start, p.end), p.prev ? getDaily(pr.id, p.prev[0], p.prev[1]) : null]);
    if (my !== loadId) return;
    S.data.set(pr.id, { cur: { ...cur, rows: fill(cur.rows, p.start, p.end) }, prev: prev && { ...prev, rows: fill(prev.rows, p.prev[0], p.prev[1]) } });
  }, (n, all) => {
    if (my !== loadId) return;
    prog.style.width = (n / all * 100) + '%';
    if (n % 4 === 0 || n === all) renderSoft();
  }, onErr);
  if (my !== loadId) return;
  S.loading = false; S.force = false;
  setTimeout(() => { prog.style.width = '0'; }, 400);
  render();
}
function onErr(e, pr) {
  if (e instanceof AuthError) { S.stale = true; banner(); return; }
  console.warn(pr?.name, e);
  toast((pr ? pr.name + ': ' : '') + tr(e.message));
}
async function loadRealtime() {
  await pool(S.props.slice(0, 60), 4, async pr => { S.rt.set(pr.id, await S.provider.realtime(pr.id)); }, null, onErr);
  if (location.hash.startsWith('#dashboard') || !location.hash) renderSoft();
}

// ---------- shared bits ----------
const totals = ids => {
  const sum = key => { const o = { s: 0, u: 0, k: 0, r: 0, e: 0 }, rev = {}; for (const id of ids) { const d = S.data.get(id)?.[key]; if (!d) continue; for (const m in o) o[m] += d.tot[m] || 0; if (d.tot.r) rev[d.cur || '?'] = (rev[d.cur || '?'] || 0) + d.tot.r; } return { ...derive(o), rev }; };
  return { cur: sum('cur'), prev: sum('prev') };
};
const money = (v, cur) => { try { return new Intl.NumberFormat(getLocale(), { style: 'currency', currency: cur, notation: v >= 100000 ? 'compact' : 'standard', maximumFractionDigits: v >= 100000 ? 1 : 0 }).format(v); } catch { return fmt.compact(v) + (cur ? ' ' + cur : ''); } };
// Revenue in several currencies is not added up: the biggest one is shown and the rest are counted.
const revHTML = rev => { const e = Object.entries(rev).sort((a, b) => b[1] - a[1]); if (!e.length) return '—'; return esc(money(e[0][1], e[0][0])) + (e.length > 1 ? ` <small class="muted" title="${esc(e.slice(1).map(([c, v]) => money(v, c)).join(' · '))}">+${e.length - 1} ${esc(t('more', 'ещё', 'ще'))}</small>` : ''); };

function delta(cur, prev, rate) {
  if (prev == null) return '';
  if (rate) { const d = (cur - prev) * 100; if (!isFinite(d)) return ''; if (Math.abs(d) < 0.05) return `<span class="d flat">0 ${t('pp', 'п.п.', 'в.п.')}</span>`; return `<span class="d ${d > 0 ? 'up' : 'down'}">${d > 0 ? '+' : ''}${d.toFixed(1)} ${t('pp', 'п.п.', 'в.п.')}</span>`; }
  const c = change(cur, prev);
  if (c === null) return `<span class="d up">${t('new', 'новое', 'нове')}</span>`;
  if (Math.abs(c) < 0.005) return '<span class="d flat">0%</span>';
  return `<span class="d ${c > 0 ? 'up' : 'down'}">${c > 0 ? '+' : ''}${(c * 100).toFixed(Math.abs(c) < 0.1 ? 1 : 0)}%</span>`;
}

function kpis(cur, prev, revV, noRevDelta) {
  return `<div class="kpis">${Object.entries(M).map(([k, m]) => {
    const on = S.sel.includes(k);
    const v = k === 'r' && revV != null ? revV : esc(m.f(cur[k]));
    return `<button class="kpi ${on ? 'sel' : 'off'}" data-kpi="${k}" style="--c:${m.color}" aria-pressed="${on}" type="button">
      <span class="l"><i></i>${esc(m.label)}</span><span class="v">${v}</span>${prev && !(k === 'r' && noRevDelta) ? delta(cur[k], prev[k], m.rate) : ''}</button>`;
  }).join('')}</div>`;
}

function chartCfg(rows, prevRows) {
  const dates = rows.map(r => r.date), dr = rows.map(derive), pr = prevRows?.map(derive);
  return {
    dates, prevDates: prevRows?.map(r => r.date),
    series: S.sel.map(k => ({ label: tr(M[k].label), color: getComputedStyle(document.documentElement).getPropertyValue(M[k].color.slice(4, -1)).trim() || '#888', values: dr.map(x => x[k]), prev: pr?.map(x => x[k]), f: M[k].rate ? pct : v => fmt.int(v) })),
  };
}
function sumRows(ids, key) {
  const p = period(), dates = key === 'prev' ? (p.prev ? range(p.prev[0], p.prev[1]) : null) : range(p.start, p.end);
  if (!dates) return null;
  const out = dates.map(d => ({ date: d, s: 0, u: 0, k: 0, r: 0, e: 0 }));
  for (const id of ids) { const d = S.data.get(id)?.[key]; if (!d) continue; d.rows.forEach((r, i) => { if (out[i]) for (const m of ['s', 'u', 'k', 'r', 'e']) out[i][m] += r[m]; }); }
  return out;
}

const avatar = name => `<span class="av" style="--h:${hue(name)}">${esc((name.replace(/^www\./, '')[0] || '?').toUpperCase())}</span>`;
const pnum = id => id.replace('properties/', '');
const gaLink = id => `https://analytics.google.com/analytics/web/#/p${pnum(id)}/reports/intelligenthome`;

let cleanup = [];
function mountChart(host, cfg) { cleanup.push(drawChart(host, cfg)); }

// ---------- views ----------
function dashboard() {
  const ids = S.props.map(p => p.id);
  const { cur, prev } = totals(ids), p = period();
  const hasPrev = !!p.prev;
  const rows = S.props.map(pr => { const d = S.data.get(pr.id); return d && { pr, cur: d.cur.tot.s, prev: d.prev?.tot.s ?? 0 }; }).filter(Boolean);
  const moves = rows.map(r => ({ ...r, d: r.cur - r.prev })).sort((a, b) => b.d - a.d);
  const max = Math.max(1, ...moves.map(m => Math.abs(m.d)));
  const bar = m => `<a class="br" href="#p/${pnum(m.pr.id)}"><span class="nm">${avatar(m.pr.name)}<span>${esc(m.pr.name)}</span></span>
    <span class="track"><i style="left:0;width:${Math.abs(m.d) / max * 100}%;background:${m.d >= 0 ? 'var(--up)' : 'var(--down)'}"></i></span><span class="val">${m.d > 0 ? '+' : ''}${fmt.compact(m.d)} ${delta(m.cur, m.prev)}</span></a>`;
  const rt = [...S.rt.entries()].map(([id, n]) => ({ pr: S.props.find(x => x.id === id), n })).filter(x => x.pr && x.n > 0).sort((a, b) => b.n - a.n);
  const rtMax = Math.max(1, ...rt.map(x => x.n));
  view.innerHTML = `
    <div class="head"><div><h1>All properties</h1><p class="sub">${esc(t(`${S.props.length} properties · ${periodText()}`, `Ресурсов: ${S.props.length} · ${periodText()}`, `Ресурсів: ${S.props.length} · ${periodText()}`))}${filterNote()}</p></div></div>
    ${kpis(cur, hasPrev ? prev : null, revHTML(cur.rev), Object.keys(cur.rev).length > 1 || Object.keys(prev.rev).length > 1)}
    <div class="panel"><h2>Daily performance</h2><div class="chartbox" id="ch"></div></div>
    <div class="two">
      ${hasPrev ? `<div class="panel"><h2>Biggest gains</h2><div class="bars">${moves.filter(m => m.d > 0).slice(0, 8).map(bar).join('') || '<p class="muted">No property grew this period.</p>'}</div></div>
      <div class="panel"><h2>Biggest drops</h2><div class="bars">${moves.filter(m => m.d < 0).reverse().slice(0, 8).map(bar).join('') || '<p class="muted">No property dropped this period.</p>'}</div></div>` : ''}
      <div class="panel"><h2>On the sites right now</h2><p class="hint muted">Users active in the last 30 minutes.</p><div class="bars">${rt.slice(0, 10).map(x => `<a class="br" href="#p/${pnum(x.pr.id)}"><span class="nm">${avatar(x.pr.name)}<span>${esc(x.pr.name)}</span></span><span class="track"><i style="left:0;width:${x.n / rtMax * 100}%;background:var(--accent)"></i></span><span class="val">${fmt.int(x.n)}</span></a>`).join('') || `<p class="muted">${S.rt.size ? 'Nobody online at the moment.' : 'Loading…'}</p>`}</div></div>
      <div class="panel"><h2>Key events by property</h2><div class="bars">${keBars()}</div></div>
    </div>`;
  if (rows.length) mountChart($('#ch'), chartCfg(sumRows(ids, 'cur'), hasPrev ? sumRows(ids, 'prev') : null));
  else $('#ch').innerHTML = `<p class="empty">${S.loading ? 'Loading…' : 'No data for this period.'}</p>`;
}
function keBars() {
  const list = S.props.map(pr => ({ pr, d: S.data.get(pr.id)?.cur.tot })).filter(x => x.d?.k).sort((a, b) => b.d.k - a.d.k).slice(0, 8);
  const max = Math.max(1, ...list.map(x => x.d.k));
  return list.map(x => `<a class="br" href="#p/${pnum(x.pr.id)}"><span class="nm">${avatar(x.pr.name)}<span>${esc(x.pr.name)}</span></span><span class="track"><i style="left:0;width:${x.d.k / max * 100}%;background:var(--accent)"></i></span><span class="val">${fmt.compact(x.d.k)} <span class="muted">${pct(x.d.k / x.d.s)}</span></span></a>`).join('') || '<p class="muted">No key events yet. Mark events as key events in GA4 Admin.</p>';
}
function filterNote() {
  const parts = [S.f.channel, S.f.device && tr(cap(S.f.device)), S.f.country && countryName(S.f.country)].filter(Boolean);
  return parts.length ? ` · <b>${esc(parts.join(', '))}</b>` : '';
}
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
let dn;
const countryName = c => { try { dn = dn?.loc === getLocale() ? dn : Object.assign(new Intl.DisplayNames([getLocale()], { type: 'region' }), { loc: getLocale() }); return dn.of(c.toUpperCase()) || c; } catch { return c; } };

const SORTS = [['s', 'Sort: Sessions'], ['u', 'Sort: Users'], ['k', 'Sort: Key events'], ['kr', 'Sort: Key event rate'], ['ds', 'Sort: Session change %'], ['name', 'Sort: Name']];
function propRows() {
  const m = matcher(S.q);
  return S.props.filter(p => m(p.name + ' ' + p.account)).map(pr => {
    const d = S.data.get(pr.id), c = d ? derive(d.cur.tot) : null, pv = d?.prev ? derive(d.prev.tot) : null;
    return { pr, d, c, pv, ds: c && pv ? change(c.s, pv.s) ?? 9e9 : 0 };
  }).sort((a, b) => {
    const pa = S.pins.has(a.pr.id), pb = S.pins.has(b.pr.id);
    if (pa !== pb) return pa ? -1 : 1;
    if (S.sort.k === 'name') return a.pr.name.localeCompare(b.pr.name) * -S.sort.dir;
    const va = S.sort.k === 'ds' ? a.ds : a.c?.[S.sort.k] ?? -1, vb = S.sort.k === 'ds' ? b.ds : b.c?.[S.sort.k] ?? -1;
    return (va - vb) * S.sort.dir;
  });
}
const PIN = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l2.9 6.6 7.1.6-5.4 4.7 1.6 7.1L12 17.3 5.8 21l1.6-7.1L2 9.2l7.1-.6z"/></svg>';
function properties() {
  const rows = propRows();
  const card = r => {
    const c = r.c;
    return `<div class="card"><div class="ch">${avatar(r.pr.name)}<a class="dom" href="#p/${pnum(r.pr.id)}">${esc(r.pr.name)}</a><button class="pin ${S.pins.has(r.pr.id) ? 'on' : ''}" data-pin="${esc(r.pr.id)}" type="button" title="${S.pins.has(r.pr.id) ? 'Unpin' : 'Pin to top'}">${PIN}</button></div>
      <div class="muted acc">${esc(r.pr.account)}</div>
      ${c ? `<div class="mets">${['s', 'u', 'k', 'kr'].map(k => `<div class="met" style="--c:${M[k].color}"><div class="l"><i></i>${esc(M[k].label)}</div><div class="v">${esc(M[k].f(c[k]))}</div>${r.pv ? delta(c[k], r.pv[k], M[k].rate) : ''}</div>`).join('')}</div>
      ${spark([{ values: r.d.cur.rows.map(x => x.s), color: 'var(--clicks)', fill: true }, { values: r.d.cur.rows.map(x => x.k), color: 'var(--accent)' }])}` : `<p class="muted">${S.loading ? 'Loading…' : 'No data'}</p>`}</div>`;
  };
  const th = (k, l) => `<th data-a="${k}" class="${S.sort.k === k ? 's' : ''}">${esc(l)}${S.sort.k === k ? `<span aria-hidden="true">${S.sort.dir < 0 ? ' ↓' : ' ↑'}</span>` : ''}</th>`;
  const table = `<div class="panel scroll"><table class="t"><thead><tr>${th('name', 'Property')}<th>Trend</th>${th('s', 'Sessions')}${th('ds', 'Change')}${th('u', 'Users')}${th('k', 'Key events')}${th('kr', 'Key event rate')}<th>Revenue</th>${th('er', 'Engagement rate')}</tr></thead><tbody>${rows.map(r => `<tr><td><a class="nm" href="#p/${pnum(r.pr.id)}">${avatar(r.pr.name)}${esc(r.pr.name)}</a></td>
      <td class="sp">${r.d ? spark([{ values: r.d.cur.rows.map(x => x.s), color: 'var(--clicks)', fill: true }], 130, 30) : ''}</td>
      <td>${r.c ? fmt.int(r.c.s) : '…'}</td><td>${r.c && r.pv ? delta(r.c.s, r.pv.s) : ''}</td><td>${r.c ? fmt.int(r.c.u) : ''}</td><td>${r.c ? fmt.int(r.c.k) : ''}</td><td>${r.c ? pct(r.c.kr) : ''}</td><td>${r.c?.r ? esc(money(r.c.r, r.d.cur.cur)) : '—'}</td><td>${r.c ? pct(r.c.er) : ''}</td></tr>`).join('')}</tbody></table></div>`;
  view.innerHTML = `<div class="head"><div><h1>Properties</h1><p class="sub">${esc(periodText())}${filterNote()}</p></div></div>
    <div class="toolbar"><input class="search" id="q" type="search" placeholder="Search properties or accounts" value="${esc(S.q)}">
      <select id="sort" aria-label="Sort">${SORTS.map(([k, l]) => `<option value="${k}" ${S.sort.k === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
      <div class="seg"><button data-layout="cards" class="${S.layout === 'cards' ? 'on' : ''}" type="button">Cards</button><button data-layout="table" class="${S.layout === 'table' ? 'on' : ''}" type="button">Table</button></div>
      <button class="ghost" id="exp" type="button">Export CSV</button><button class="ghost" id="expx" type="button">Excel</button></div>
    ${rows.length ? (S.layout === 'table' ? table : `<div class="cards">${rows.map(card).join('')}</div>`) : '<p class="empty">No properties match.</p>'}`;
  const q = $('#q');
  q.addEventListener('input', debounce(() => { S.q = q.value; const pos = q.selectionStart; properties(); const n = $('#q'); n.focus(); n.setSelectionRange(pos, pos); }, 200));
  $('#sort').onchange = e => { S.sort = { k: e.target.value, dir: e.target.value === 'name' ? 1 : -1 }; save(); properties(); };
  view.querySelectorAll('[data-layout]').forEach(b => b.onclick = () => { S.layout = b.dataset.layout; save(); properties(); });
  view.querySelectorAll('th[data-a]').forEach(h => h.onclick = () => { const k = h.dataset.a; S.sort = { k, dir: S.sort.k === k ? -S.sort.dir : k === 'name' ? 1 : -1 }; save(); properties(); });
  const flat = () => rows.map(r => ({ property: r.pr.name, account: r.pr.account, id: pnum(r.pr.id), sessions: r.c?.s ?? '', sessions_before: r.pv?.s ?? '', users: r.c?.u ?? '', key_events: r.c?.k ?? '', key_event_rate: r.c ? +(r.c.kr * 100).toFixed(2) : '', revenue: r.c?.r ?? '', currency: r.d?.cur.cur ?? '', engagement_rate: r.c ? +(r.c.er * 100).toFixed(2) : '' }));
  $('#exp').onclick = () => download(`pulsedeck-properties-${period().start}.csv`, toCSV(flat()));
  $('#expx').onclick = () => download(`pulsedeck-properties-${period().start}.xlsx`, toXLSX(flat(), 'Properties'), '');
}

const TABS = [
  ['channels', 'Channels', 'sessionDefaultChannelGroup'], ['source', 'Source / medium', 'sessionSourceMedium'], ['landing', 'Landing pages', 'landingPage'],
  ['pages', 'Pages', 'pagePath'], ['countries', 'Countries', 'countryId'], ['devices', 'Devices', 'deviceCategory'], ['events', 'Events', 'eventName'],
];
const tabState = { q: '', sort: null };
async function property(num, tab) {
  const pr = S.props.find(p => pnum(p.id) === num);
  if (!pr) { view.innerHTML = `<p class="empty">${S.props.length ? 'This property is not in your account.' : 'Loading…'}</p>`; return; }
  tab = TABS.find(x => x[0] === tab) ? tab : 'channels';
  const d = S.data.get(pr.id), p = period();
  const c = d && derive(d.cur.tot), pv = d?.prev && derive(d.prev.tot);
  view.innerHTML = `<div class="head"><div><h1>${avatar(pr.name)} <span class="pname">${esc(pr.name)}</span></h1><p class="sub"><span class="acc">${esc(pr.account)}</span> · ${esc(periodText())}${filterNote()}</p></div>
      <div class="row"><a class="ghost" href="${gaLink(pr.id)}" target="_blank" rel="noopener">Open in Google Analytics ↗</a></div></div>
    ${c ? kpis(c, pv, c.r ? esc(money(c.r, d.cur.cur)) : '—') : '<p class="muted">Loading…</p>'}
    <div class="panel"><h2>Daily performance</h2><div class="chartbox" id="ch"></div></div>
    <div class="panel" style="margin-top:16px">
      <div class="toolbar"><div class="seg tabs">${TABS.map(([k, l]) => `<button data-tab="${k}" class="${k === tab ? 'on' : ''}" type="button">${esc(l)}</button>`).join('')}</div></div>
      ${!S.f.channel && ['landing', 'pages', 'source'].includes(tab) ? `<p class="hint muted">Tip: pick Organic Search in the channel filter to see which pages bring leads and sales from Google.</p>` : ''}
      <div id="tab"><p class="muted">Loading…</p></div></div>`;
  if (d) mountChart($('#ch'), chartCfg(d.cur.rows, d.prev?.rows));
  view.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { tabState.q = ''; tabState.sort = null; location.hash = `#p/${num}/${b.dataset.tab}`; });
  const dim = TABS.find(x => x[0] === tab)[2];
  try {
    const [cur, prev] = await Promise.all([getBreak(pr.id, dim, p.start, p.end), p.prev ? getBreak(pr.id, dim, p.prev[0], p.prev[1]) : null]);
    if (location.hash.split('/')[1] !== num || (location.hash.split('/')[2] || 'channels') !== tab) return;
    renderTab(tab, cur, prev, d?.cur.cur || '', pr);
  } catch (e) { onErr(e); const el = $('#tab'); if (el) el.innerHTML = `<p class="muted">${esc(tr(e.message))}</p>`; }
}

function renderTab(tab, cur, prev, currency, pr) {
  const host = $('#tab');
  if (!host) return;
  const pm = new Map((prev || []).map(r => [r.key, r]));
  const ev = tab === 'events', pg = tab === 'pages';
  const label = k => tab === 'countries' ? countryName(k) : tab === 'devices' ? tr(cap(k)) : k === '(not set)' ? k : k;
  const rows = cur.map(r => { const x = derive(r); const b = pm.get(r.key); return { ...x, key: r.key, name: label(r.key), ps: b ? b.s : prev ? 0 : null, at: pg && r.u ? r.t / r.u : null }; });
  const total = rows.reduce((a, r) => a + r.s, 0) || 1;
  const cols = ev
    ? [['s', 'Event count', v => fmt.int(v)], ['ds', 'Change'], ['u', 'Users', v => fmt.int(v)], ['k', 'Key events', v => v ? fmt.int(v) : '—']]
    : pg
      ? [['s', 'Views', v => fmt.int(v)], ['ds', 'Change'], ['u', 'Users', v => fmt.int(v)], ['k', 'Key events', v => fmt.int(v)], ['r', 'Revenue', v => v ? money(v, currency) : '—'], ['at', 'Avg. engagement time', v => v == null ? '—' : dur(v)]]
      : [['s', 'Sessions', v => fmt.int(v)], ['sh', 'Share'], ['ds', 'Change'], ['u', 'Users', v => fmt.int(v)], ['k', 'Key events', v => fmt.int(v)], ['kr', 'Key event rate', pct], ['r', 'Revenue', v => v ? money(v, currency) : '—'], ['er', 'Engagement rate', pct]];
  const draw = () => {
    const m = matcher(tabState.q), st = tabState.sort || { k: 's', dir: -1 };
    const list = rows.filter(r => m(r.name + ' ' + r.key)).sort((a, b) => {
      const g = r => st.k === 'key' ? r.name : st.k === 'ds' ? (r.ps == null ? 0 : change(r.s, r.ps) ?? 9e9) : st.k === 'sh' ? r.s : r[st.k] ?? -1;
      const va = g(a), vb = g(b);
      return (typeof va === 'string' ? va.localeCompare(vb) : va - vb) * st.dir;
    });
    const th = (k, l) => `<th data-a="${k}" class="${st.k === k ? 's' : ''}">${esc(l)}${st.k === k ? `<span aria-hidden="true">${st.dir < 0 ? ' ↓' : ' ↑'}</span>` : ''}</th>`;
    const first = { channels: 'Channel', source: 'Source / medium', landing: 'Landing page', pages: 'Page', countries: 'Country', devices: 'Device', events: 'Event' }[tab];
    host.innerHTML = `<div class="toolbar"><input class="search" id="tq" type="search" placeholder="Search" value="${esc(tabState.q)}"><button class="ghost" id="texp" type="button">Export CSV</button><button class="ghost" id="texpx" type="button">Excel</button></div>
      <div class="scroll"><table class="t"><thead><tr>${th('key', first)}${cols.map(([k, l]) => th(k, l)).join('')}</tr></thead><tbody>
      ${list.slice(0, 500).map(r => `<tr><td class="k">${ev && r.k ? '<span class="ke" title="Key event">★</span> ' : ''}${esc(r.name)}</td>${cols.map(([k, , f]) =>
        k === 'ds' ? `<td>${r.ps == null ? '' : delta(r.s, r.ps)}</td>` : k === 'sh' ? `<td><span class="track mini"><i style="left:0;width:${r.s / total * 100}%;background:var(--clicks)"></i></span> ${pct(r.s / total)}</td>` : `<td>${esc(f(r[k]))}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${cols.length + 1}" class="muted">Nothing here for this period.</td></tr>`}
      </tbody></table></div><p class="foot">${esc(t(`${fmt.int(list.length)} rows`, `Строк: ${fmt.int(list.length)}`, `Рядків: ${fmt.int(list.length)}`))}${list.length > 500 ? esc(t(', first 500 shown; export for all', ', показаны первые 500, полный список в экспорте', ', показано перші 500, повний список в експорті')) : ''}</p>`;
    const q = $('#tq');
    q.addEventListener('input', debounce(() => { tabState.q = q.value; const pos = q.selectionStart; draw(); const n = $('#tq'); n.focus(); n.setSelectionRange(pos, pos); }, 200));
    host.querySelectorAll('th[data-a]').forEach(h => h.onclick = () => { const k = h.dataset.a; tabState.sort = { k, dir: st.k === k ? -st.dir : k === 'key' ? 1 : -1 }; draw(); });
    const flat = () => list.map(r => ({ [first]: r.name, ...Object.fromEntries(cols.filter(c => !['ds', 'sh'].includes(c[0])).map(([k, l]) => [l, k === 'kr' || k === 'er' ? +(r[k] * 100).toFixed(2) : k === 'at' ? (r.at == null ? '' : Math.round(r.at)) : r[k]])), ...(r.ps != null ? { [`${cols[0][1]} before`]: r.ps } : {}) }));
    const name = `pulsedeck-${pr.name.replace(/[^\w.-]+/g, '-')}-${tab}-${period().start}`;
    $('#texp').onclick = () => download(name + '.csv', toCSV(flat()));
    $('#texpx').onclick = () => download(name + '.xlsx', toXLSX(flat(), tab), '');
  };
  draw();
}
const dur = s => { s = Math.round(s); const m = Math.floor(s / 60); return m ? `${m}${t('m', 'м', 'хв')} ${String(s % 60).padStart(2, '0')}${t('s', 'с', 'с')}` : `${s}${t('s', 'с', 'с')}`; };


const L = (u, x) => `<a href="${u}" target="_blank" rel="noopener">${x}</a>`;
const STEPS = () => [
  t(`Create a project in ${L('https://console.cloud.google.com/projectcreate', 'Google Cloud')}.`, `Создайте проект в ${L('https://console.cloud.google.com/projectcreate', 'Google Cloud')}.`, `Створіть проєкт у ${L('https://console.cloud.google.com/projectcreate', 'Google Cloud')}.`),
  t('Enable', 'Включите', 'Увімкніть') + ` ${L('https://console.cloud.google.com/apis/library/analyticsadmin.googleapis.com', 'Google Analytics Admin API')} ${t('and', 'и', 'і')} ${L('https://console.cloud.google.com/apis/library/analyticsdata.googleapis.com', 'Google Analytics Data API')}.`,
  t(`In ${L('https://console.cloud.google.com/auth/overview', 'Google Auth Platform')}, set up the consent screen (External) and add the scope <code>analytics.readonly</code>.`,
    `В ${L('https://console.cloud.google.com/auth/overview', 'Google Auth Platform')} настройте экран согласия (External) и добавьте scope <code>analytics.readonly</code>.`,
    `У ${L('https://console.cloud.google.com/auth/overview', 'Google Auth Platform')} налаштуйте екран згоди (External) і додайте scope <code>analytics.readonly</code>.`),
  t('Under Audience, add the Google accounts that will use it as test users (up to 100).', 'В разделе Audience добавьте аккаунты Google, которые будут им пользоваться, как тестовых пользователей (до 100).', 'У розділі Audience додайте акаунти Google, які ним користуватимуться, як тестових користувачів (до 100).'),
  t('Create an OAuth client of type Web application. Add', 'Создайте OAuth client типа Web application. Добавьте', 'Створіть OAuth client типу Web application. Додайте') + ` <code>${esc(location.origin)}</code> ` + t('to Authorized JavaScript origins.', 'в Authorized JavaScript origins.', 'в Authorized JavaScript origins.'),
  t('Paste the client ID here, or put it in <code>js/config.js</code>.', 'Вставьте client ID сюда или пропишите его в <code>js/config.js</code>.', 'Вставте client ID сюди або пропишіть його в <code>js/config.js</code>.'),
];
function connect() {
  const demo = S.provider.id === 'demo';
  const cid = LS.get('clientId', '') || DEFAULT_CLIENT_ID;
  view.innerHTML = `<div class="head"><div><h1>Connect Google Analytics</h1><p class="sub">${demo ? 'You are looking at demo data with made-up properties.' : (S.stale ? 'Your Google session ended. Reconnect to sync.' : esc(t(`Connected: ${S.props.length} properties`, `Подключено ресурсов: ${S.props.length}`, `Підключено ресурсів: ${S.props.length}`)))}</p></div></div>
    <div class="two" style="margin-top:0">
      <div class="panel"><h2>Your Google account</h2>
        <p>${t('Read-only access (<code>analytics.readonly</code>). Data goes straight from Google to this browser and is cached here in IndexedDB. Nothing is sent anywhere else.', 'Доступ только на чтение (<code>analytics.readonly</code>). Данные идут напрямую из Google в этот браузер и кэшируются здесь в IndexedDB. Больше никуда ничего не отправляется.', 'Доступ лише на читання (<code>analytics.readonly</code>). Дані йдуть напряму з Google у цей браузер і кешуються тут в IndexedDB. Більше нікуди нічого не надсилається.')}</p>
        ${DEFAULT_CLIENT_ID ? '' : `<label class="f">OAuth client ID<input type="text" id="cid" value="${esc(cid)}" placeholder="1234-abc.apps.googleusercontent.com"></label>`}
        <div class="row" style="margin-top:14px"><button class="btn" id="go" type="button">${demo ? 'Connect Google account' : 'Reconnect'}</button>
          ${demo ? '' : '<button class="ghost" id="out" type="button">Disconnect and use demo</button>'}</div>
        <p class="hint muted" style="margin-top:14px">Until Google verifies Pulsedeck, only accounts added as test users can sign in. Google shows a warning screen first: choose Continue.</p></div>
      <div class="panel"><h2>One-time setup in Google Cloud</h2><ol class="steps">${STEPS().map(x => `<li>${x}</li>`).join('')}</ol></div></div>`;
  $('#go').onclick = async () => {
    const id = (DEFAULT_CLIENT_ID || $('#cid').value).trim();
    if (!id) { toast(tr('Paste the OAuth client ID first')); return; }
    LS.set('clientId', id);
    try { await signIn(id); LS.set('mode', 'ga'); S.stale = false; await start(); location.hash = '#dashboard'; }
    catch (e) { toast(tr(e.message)); }
  };
  const out = $('#out');
  if (out) out.onclick = async () => { signOut(); LS.set('mode', 'demo'); await idbClear('rep'); await start(); location.hash = '#dashboard'; };
}

// ---------- shell ----------
function render() {
  cleanup.forEach(f => f()); cleanup = [];
  const h = location.hash.slice(1) || 'dashboard', [r, a, b] = h.split('/');
  document.querySelectorAll('#nav a').forEach(x => x.classList.toggle('on', x.dataset.r === (r === 'p' ? 'properties' : r)));
  $('#period').textContent = periodText();
  if (r === 'properties') properties();
  else if (r === 'p') property(a, b);
  else if (r === 'connect') connect();
  else dashboard();
  bindKpis();
}
// Re-render while data streams in, but leave the page alone while someone is typing in it.
const renderSoft = debounce(() => { const a = document.activeElement; if (a && view.contains(a) && a.matches('input,select,textarea')) return; const y = scrollY; render(); scrollTo(0, y); }, 120);
function bindKpis() {
  view.querySelectorAll('[data-kpi]').forEach(b => b.onclick = () => {
    const k = b.dataset.kpi;
    S.sel = S.sel.includes(k) ? (S.sel.length > 1 ? S.sel.filter(x => x !== k) : S.sel) : [...S.sel, k];
    save(); renderSoft();
  });
  view.querySelectorAll('[data-pin]').forEach(b => b.onclick = () => { const id = b.dataset.pin; S.pins.has(id) ? S.pins.delete(id) : S.pins.add(id); save(); render(); });
}

function banner() {
  const el = $('#banner');
  el.innerHTML = S.stale ? `<div class="banner err"><span>Google session ended. Showing cached data.</span><button class="btn" id="rc" type="button">Reconnect Google</button></div>` : '';
  const b = $('#rc');
  if (b) b.onclick = async () => { try { await signIn(LS.get('clientId', '') || DEFAULT_CLIENT_ID); S.stale = false; banner(); loadAll(); loadRealtime(); } catch (e) { toast(tr(e.message)); } };
  const acct = $('#acct');
  acct.textContent = tr(S.provider?.id === 'ga' ? 'Google Analytics' : 'Demo data');
  acct.classList.toggle('live', S.provider?.id === 'ga' && !S.stale);
}

let tt;
function toast(msg) { const el = $('#toast'); el.textContent = msg; el.classList.add('show'); clearTimeout(tt); tt = setTimeout(() => el.classList.remove('show'), 4000); }

const CHANNEL_LIST = ['Organic Search', 'Direct', 'Paid Search', 'Organic Social', 'Paid Social', 'Referral', 'Email', 'Organic Video', 'Display', 'Affiliates', 'Organic Shopping', 'Paid Shopping', 'Cross-network', 'Unassigned'];
function controls() {
  const ps = $('#preset'), cmp = $('#cmp'), ch = $('#channel'), dv = $('#device');
  ps.innerHTML = PRESETS.map(([k, l]) => `<option value="${k}">${esc(tr(l))}</option>`).join('');
  ps.value = S.range.preset;
  cmp.innerHTML = [['prev', 'vs previous period'], ['yoy', 'vs last year'], ['none', 'No comparison']].map(([k, l]) => `<option value="${k}">${esc(tr(l))}</option>`).join('');
  cmp.value = S.range.cmp || 'prev';
  ch.innerHTML = `<option value="">${esc(tr('All channels'))}</option>` + CHANNEL_LIST.map(c => `<option>${esc(c)}</option>`).join('');
  ch.value = S.f.channel || '';
  dv.innerHTML = [['', 'All devices'], ['mobile', 'Mobile'], ['desktop', 'Desktop'], ['tablet', 'Tablet']].map(([k, l]) => `<option value="${k}">${esc(tr(l))}</option>`).join('');
  dv.value = S.f.device || '';
  ps.onchange = () => {
    if (ps.value === 'custom') return customDates();
    S.range.preset = ps.value; save(); loadAll();
  };
  cmp.onchange = () => { S.range.cmp = cmp.value; save(); loadAll(); };
  ch.onchange = () => { S.f.channel = ch.value || undefined; save(); loadAll(); };
  dv.onchange = () => { S.f.device = dv.value || undefined; save(); loadAll(); };
  ch.classList.toggle('on', !!S.f.channel); dv.classList.toggle('on', !!S.f.device);
}
function customDates() {
  const p = period(), dlg = $('#dlg'), body = $('#dlgBody'), max = addDays(today(), -1);
  body.innerHTML = `<h2>Custom dates</h2><div class="row"><label class="f">From<input type="date" id="ds" value="${p.start}" max="${max}" min="2015-08-14"></label><label class="f">To<input type="date" id="de" value="${p.end}" max="${today()}"></label></div>
    <div class="row" style="margin-top:16px;justify-content:flex-end"><button class="ghost" id="dc" type="button">Cancel</button><button class="btn" id="dok" type="button">Apply</button></div>`;
  dlg.hidden = false;
  const close = () => { dlg.hidden = true; controls(); };
  $('#dc').onclick = close;
  dlg.onclick = e => { if (e.target === dlg) close(); };
  $('#dok').onclick = () => {
    let a = $('#ds').value, b = $('#de').value;
    if (!a || !b) return;
    if (a > b) [a, b] = [b, a];
    S.range = { ...S.range, preset: 'custom', start: a, end: b }; save(); dlg.hidden = true; controls(); loadAll();
  };
}

const THEMES = ['system', 'light', 'dark'];
function themeBtn() {
  const cur = LS.get('theme', 'system'), b = $('#theme');
  b.innerHTML = { system: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/></svg>', light: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>', dark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/></svg>' }[cur];
  b.title = tr({ system: 'Theme: system', light: 'Theme: light', dark: 'Theme: dark' }[cur]);
  b.setAttribute('aria-label', b.title);
  b.onclick = () => {
    const n = THEMES[(THEMES.indexOf(cur) + 1) % 3];
    LS.set('theme', n);
    if (n === 'system') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = n;
    themeBtn(); renderSoft();
  };
}

async function start() {
  const mode = LS.get('mode', 'demo');
  S.provider = mode === 'ga' && (hasToken() || LS.get('clientId', '') || DEFAULT_CLIENT_ID) ? gaProvider() : demoProvider();
  S.stale = S.provider.id === 'ga' && !hasToken();
  S.data = new Map(); S.rt = new Map();
  banner();
  try {
    S.props = S.provider.id === 'ga' && !hasToken() ? (LS.get('props', [])) : await S.provider.listProps();
    if (S.provider.id === 'ga') LS.set('props', S.props);
  } catch (e) {
    onErr(e);
    S.props = LS.get('props', []);
  }
  if (S.provider.id === 'ga' && !S.props.length && !S.stale) toast(tr('No GA4 properties in this Google account.'));
  loadAll();
  if (!S.stale) loadRealtime();
}

function init() {
  const ls = $('#lang');
  ls.innerHTML = LANGS.map(([k, l]) => `<option value="${k}">${l}</option>`).join('');
  const saved = LS.get('lang', null) || ((navigator.language || '').startsWith('uk') ? 'uk' : (navigator.language || '').startsWith('ru') ? 'ru' : 'en');
  ls.value = saved; setLang(saved);
  ls.onchange = () => { LS.set('lang', ls.value); setLang(ls.value); controls(); themeBtn(); banner(); render(); };
  $('#serp').href = SERPDECK_URL;
  $('#refresh').onclick = () => { S.force = true; loadAll(); if (!S.stale) loadRealtime(); };
  addEventListener('hashchange', () => { scrollTo(0, 0); render(); });
  controls(); themeBtn();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  start();
}
init();
