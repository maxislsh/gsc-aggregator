// Pulsedeck: Google Analytics 4 for many properties at once, in the browser.
// Views are plain template strings; English is the source text and i18n.js translates it.
import { esc, fmt, iso, addDays, today, range, shortDate, longDate, parse, change, pool, toCSV, download, hue, matcher, toXLSX, debounce, getLocale, slug } from './util.js?v=202612211421';
import { spark, drawChart } from './chart.js?v=202612211421';
import { LS, idbGet, idbSet, idbClear } from './store.js?v=202612211421';
import { gaProvider, signIn, signOut, hasToken, hasScope, hasGSC, AuthError, GscAuthError, AI_RE, GSC_SCOPE } from './ga.js?v=202612211421';
import { demoProvider } from './demo.js?v=202612211421';
import { DEFAULT_CLIENT_ID, SERPDECK_URL } from './config.js?v=202612211421';
import { LANGS, setLang, getLang, tr, t } from './i18n.js?v=202612211421';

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
  tags: LS.get('tags', {}),          // property id -> clients; the GA account is the client until set
  tag: LS.get('tag', ''),
  rule: LS.get('rule', { m: 's', drop: 20, min: 100 }),
  groups: LS.get('groups', {}),      // property id -> [{ name, re }]
  funnel: LS.get('funnel', {}),      // property id -> [event names]
  ai: new Map(),                     // property id -> { cur, prev } totals from AI assistants
};
const save = () => { LS.set('range', S.range); LS.set('filters', S.f); LS.set('pins', [...S.pins]); LS.set('sel', S.sel); LS.set('sort', S.sort); LS.set('layout', S.layout); LS.set('tags', S.tags); LS.set('tag', S.tag); LS.set('rule', S.rule); LS.set('groups', S.groups); LS.set('funnel', S.funnel); };

// ---------- clients ----------
const clientsOf = pr => S.tags[pr.id]?.length ? S.tags[pr.id] : [pr.account];
const vis = () => S.props.filter(p => !S.tag || clientsOf(p).includes(S.tag));
function clientChips() {
  const all = new Map();
  for (const p of S.props) for (const c of clientsOf(p)) all.set(c, (all.get(c) || 0) + 1);
  if (all.size < 2) return '';
  return `<div class="chips"><button class="chip ${!S.tag ? 'on' : ''}" data-client="" type="button">All<span>${S.props.length}</span></button>${[...all].sort((a, b) => a[0].localeCompare(b[0])).map(([c, n]) =>
    `<button class="chip ${S.tag === c ? 'on' : ''}" data-client="${esc(c)}" type="button"><span class="cn">${esc(c)}</span><span>${n}</span></button>`).join('')}</div>`;
}
function editClients(pr) {
  const dlg = $('#dlg'), body = $('#dlgBody');
  body.innerHTML = `<h2>Client</h2><p class="hint muted">Group properties by client. Several clients: separate with commas. Empty: use the Google Analytics account name.</p>
    <input type="text" id="cl" style="width:100%" value="${esc((S.tags[pr.id] || []).join(', '))}" placeholder="${esc(pr.account)}">
    <div class="row" style="margin-top:16px;justify-content:flex-end"><button class="ghost" id="dc" type="button">Cancel</button><button class="btn" id="dok" type="button">Save</button></div>`;
  dlg.hidden = false; $('#cl').focus();
  const close = () => { dlg.hidden = true; };
  $('#dc').onclick = close; dlg.onclick = e => { if (e.target === dlg) close(); };
  const ok = () => { const v = $('#cl').value.split(',').map(x => x.trim()).filter(Boolean); if (v.length) S.tags[pr.id] = [...new Set(v)]; else delete S.tags[pr.id]; save(); close(); render(); };
  $('#dok').onclick = ok; $('#cl').onkeydown = e => { if (e.key === 'Enter') ok(); };
}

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
  alertBadge();
  render();
  loadAI(my);
}
const AIF = [{ field: 'sessionSource', regex: AI_RE }];
const getTotal = (id, a, b, extra, tag) => cached(`t|${tag}|${id}|${a}|${b}|${fkey()}`, b, () => S.provider.total(id, a, b, S.f, extra));
async function loadAI(my) {
  const p = period();
  S.ai = new Map();
  await pool(S.props, 3, async pr => {
    const [cur, prev] = await Promise.all([getTotal(pr.id, p.start, p.end, AIF, 'ai'), p.prev ? getTotal(pr.id, p.prev[0], p.prev[1], AIF, 'ai') : null]);
    if (my === loadId) S.ai.set(pr.id, { cur, prev });
  }, null, onErr);
  if (my === loadId && (location.hash.startsWith('#dashboard') || !location.hash)) renderSoft();
}
function onErr(e, pr) {
  if (e instanceof AuthError) { S.stale = true; banner(); return; }
  if (e instanceof GscAuthError) { toast(tr('Search Console is not connected')); return; }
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
      <span class="l"><i></i>${esc(m.label)}</span><span class="v${v.replace(/<[^>]*>/g, '').length > 10 ? ' long' : ''}">${v}</span>${prev && !(k === 'r' && noRevDelta) ? delta(cur[k], prev[k], m.rate) : ''}</button>`;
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
  const V = vis(), ids = V.map(p => p.id);
  const { cur, prev } = totals(ids), p = period();
  const hasPrev = !!p.prev;
  const rows = V.map(pr => { const d = S.data.get(pr.id); return d && { pr, cur: d.cur.tot.s, prev: d.prev?.tot.s ?? 0 }; }).filter(Boolean);
  const moves = rows.map(r => ({ ...r, d: r.cur - r.prev })).sort((a, b) => b.d - a.d);
  const max = Math.max(1, ...moves.map(m => Math.abs(m.d)));
  const bar = m => `<a class="br" href="#p/${pnum(m.pr.id)}"><span class="nm">${avatar(m.pr.name)}<span>${esc(m.pr.name)}</span></span>
    <span class="track"><i style="left:0;width:${Math.abs(m.d) / max * 100}%;background:${m.d >= 0 ? 'var(--up)' : 'var(--down)'}"></i></span><span class="val">${m.d > 0 ? '+' : ''}${fmt.compact(m.d)} ${delta(m.cur, m.prev)}</span></a>`;
  const rt = [...S.rt.entries()].map(([id, n]) => ({ pr: V.find(x => x.id === id), n })).filter(x => x.pr && x.n > 0).sort((a, b) => b.n - a.n);
  const rtMax = Math.max(1, ...rt.map(x => x.n));
  view.innerHTML = `
    <div class="head"><div><h1>${S.tag ? `<span class="pname">${esc(S.tag)}</span>` : 'All properties'}</h1><p class="sub">${esc(t(`${V.length} properties · ${periodText()}`, `Ресурсов: ${V.length} · ${periodText()}`, `Ресурсів: ${V.length} · ${periodText()}`))}${filterNote()}</p></div></div>
    ${clientChips()}${alertStrip(V)}
    ${kpis(cur, hasPrev ? prev : null, revHTML(cur.rev), Object.keys(cur.rev).length > 1 || Object.keys(prev.rev).length > 1)}
    <div class="panel"><h2>Daily performance</h2><div class="chartbox" id="ch"></div></div>
    <div class="two">
      ${hasPrev ? `<div class="panel"><h2>Biggest gains</h2><div class="bars">${moves.filter(m => m.d > 0).slice(0, 8).map(bar).join('') || '<p class="muted">No property grew this period.</p>'}</div></div>
      <div class="panel"><h2>Biggest drops</h2><div class="bars">${moves.filter(m => m.d < 0).reverse().slice(0, 8).map(bar).join('') || '<p class="muted">No property dropped this period.</p>'}</div></div>` : ''}
      <div class="panel"><h2>On the sites right now</h2><p class="hint muted">Users active in the last 30 minutes.</p><div class="bars">${rt.slice(0, 10).map(x => `<a class="br" href="#p/${pnum(x.pr.id)}"><span class="nm">${avatar(x.pr.name)}<span>${esc(x.pr.name)}</span></span><span class="track"><i style="left:0;width:${x.n / rtMax * 100}%;background:var(--accent)"></i></span><span class="val">${fmt.int(x.n)}</span></a>`).join('') || `<p class="muted">${S.rt.size ? 'Nobody online at the moment.' : 'Loading…'}</p>`}</div></div>
      <div class="panel"><h2>Key events by property</h2><div class="bars">${keBars(V)}</div></div>
      <div class="panel"><h2>Traffic from AI assistants</h2><p class="hint muted">ChatGPT, Perplexity, Gemini, Copilot, Claude, DeepSeek and others, by session source.</p>${aiPanel(V)}</div>
    </div>`;
  if (rows.length) mountChart($('#ch'), chartCfg(sumRows(ids, 'cur'), hasPrev ? sumRows(ids, 'prev') : null));
  else $('#ch').innerHTML = `<p class="empty">${S.loading ? 'Loading…' : 'No data for this period.'}</p>`;
}
function keBars(V) {
  const list = V.map(pr => ({ pr, d: S.data.get(pr.id)?.cur.tot })).filter(x => x.d?.k).sort((a, b) => b.d.k - a.d.k).slice(0, 8);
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
  return vis().filter(p => m(p.name + ' ' + clientsOf(p).join(' '))).map(pr => {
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
      <div class="acc"><button class="addtag cl" data-edit="${esc(r.pr.id)}" type="button" title="Client"><span class="cn">${esc(clientsOf(r.pr).join(', '))}</span> ✎</button></div>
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
    ${clientChips()}
    ${rows.length ? (S.layout === 'table' ? table : `<div class="cards">${rows.map(card).join('')}</div>`) : '<p class="empty">No properties match.</p>'}`;
  const q = $('#q');
  q.addEventListener('input', debounce(() => { S.q = q.value; const pos = q.selectionStart; properties(); const n = $('#q'); n.focus(); n.setSelectionRange(pos, pos); }, 200));
  $('#sort').onchange = e => { S.sort = { k: e.target.value, dir: e.target.value === 'name' ? 1 : -1 }; save(); properties(); };
  view.querySelectorAll('[data-layout]').forEach(b => b.onclick = () => { S.layout = b.dataset.layout; save(); properties(); });
  view.querySelectorAll('th[data-a]').forEach(h => h.onclick = () => { const k = h.dataset.a; S.sort = { k, dir: S.sort.k === k ? -S.sort.dir : k === 'name' ? 1 : -1 }; save(); properties(); });
  view.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => editClients(S.props.find(p => p.id === b.dataset.edit)));
  const flat = () => rows.map(r => ({ property: r.pr.name, client: clientsOf(r.pr).join('; '), account: r.pr.account, id: pnum(r.pr.id), sessions: r.c?.s ?? '', sessions_before: r.pv?.s ?? '', users: r.c?.u ?? '', key_events: r.c?.k ?? '', key_event_rate: r.c ? +(r.c.kr * 100).toFixed(2) : '', revenue: r.c?.r ?? '', currency: r.d?.cur.cur ?? '', engagement_rate: r.c ? +(r.c.er * 100).toFixed(2) : '' }));
  $('#exp').onclick = () => download(`pulsedeck-properties-${period().start}.csv`, toCSV(flat()));
  $('#expx').onclick = () => download(`pulsedeck-properties-${period().start}.xlsx`, toXLSX(flat(), 'Properties'), '');
}

const TABS = [
  ['channels', 'Channels', 'sessionDefaultChannelGroup'], ['source', 'Source / medium', 'sessionSourceMedium'], ['landing', 'Landing pages', 'landingPage'],
  ['pages', 'Pages', 'pagePath'], ['groups', 'Page groups', 'landingPage'], ['countries', 'Countries', 'countryId'], ['devices', 'Devices', 'deviceCategory'], ['events', 'Events', 'eventName'],
  ['funnel', 'Funnel', 'eventName'], ['ai', 'AI assistants', 'sessionSource'], ['seo', 'SEO → leads', null],
];
const tabState = { q: '', sort: null };
async function property(num, tab) {
  const pr = S.props.find(p => pnum(p.id) === num);
  if (!pr) { view.innerHTML = `<p class="empty">${S.props.length ? 'This property is not in your account.' : 'Loading…'}</p>`; return; }
  tab = TABS.find(x => x[0] === tab) ? tab : 'channels';
  const d = S.data.get(pr.id), p = period();
  const c = d && derive(d.cur.tot), pv = d?.prev && derive(d.prev.tot);
  view.innerHTML = `<div class="head"><div><h1>${avatar(pr.name)} <span class="pname">${esc(pr.name)}</span></h1><p class="sub"><span class="acc">${esc(pr.account)}</span> · ${esc(periodText())}${filterNote()}</p></div>
      <div class="row"><span id="serpLink"></span><a class="ghost" href="${gaLink(pr.id)}" target="_blank" rel="noopener">Open in Google Analytics ↗</a></div></div>
    ${c ? kpis(c, pv, c.r ? esc(money(c.r, d.cur.cur)) : '—') : '<p class="muted">Loading…</p>'}
    <div class="panel"><h2>Daily performance</h2><div class="chartbox" id="ch"></div><div id="anoms"></div></div>
    <div class="two"><div class="panel"><h2>Forecast for this month</h2><div id="fc"><p class="muted">Loading…</p></div></div>
      <div class="panel"><div class="row" style="justify-content:space-between;margin-bottom:6px"><h2 style="margin:0">Seasonality</h2><div class="seg sm" id="seasM">${['s', 'k'].map(k => `<button data-sm="${k}" class="${(S.seasM || 's') === k ? 'on' : ''}" type="button">${esc(M[k].label)}</button>`).join('')}</div></div><div id="seas"><p class="muted">Loading…</p></div></div></div>
    <div class="panel" style="margin-top:16px">
      <div class="toolbar"><div class="seg tabs">${TABS.map(([k, l]) => `<button data-tab="${k}" class="${k === tab ? 'on' : ''}" type="button">${esc(l)}</button>`).join('')}</div></div>
      ${!S.f.channel && ['landing', 'pages', 'source'].includes(tab) ? `<p class="hint muted">Tip: pick Organic Search in the channel filter to see which pages bring leads and sales from Google.</p>` : ''}
      <div id="tab"><p class="muted">Loading…</p></div></div>`;
  view.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { tabState.q = ''; tabState.sort = null; location.hash = `#p/${num}/${b.dataset.tab}`; });
  view.querySelectorAll('[data-sm]').forEach(b => b.onclick = () => { S.seasM = b.dataset.sm; view.querySelectorAll('[data-sm]').forEach(x => x.classList.toggle('on', x === b)); seasonality(pr); });
  const here = () => { const [, n, t0] = location.hash.split('/'); return n === num && (TABS.some(x => x[0] === t0) ? t0 : 'channels') === tab; };
  if (d) chartWithAnoms(pr, d, here);
  forecast(pr, d, here); seasonality(pr); serpLink(pr);
  const dim = TABS.find(x => x[0] === tab)[2];
  try {
    if (tab === 'seo') return await seoTab(pr, d, here);
    const extra = tab === 'ai' ? AIF : [];
    const get = (a, b) => cached(`b|${pr.id}|${dim}|${a}|${b}|${fkey()}|${tab}`, b, () => S.provider.breakdown(pr.id, dim, a, b, S.f, 1000, extra));
    const [cur, prev] = await Promise.all([get(p.start, p.end), p.prev ? get(p.prev[0], p.prev[1]) : null]);
    if (!here()) return;
    if (tab === 'groups') return groupsTab(pr, cur, prev, d?.cur.cur || '');
    if (tab === 'funnel') return funnelTab(pr, cur, prev);
    if (tab === 'ai') {
      const lp = await cached(`b|${pr.id}|landingPage|${p.start}|${p.end}|${fkey()}|ai`, p.end, () => S.provider.breakdown(pr.id, 'landingPage', p.start, p.end, S.f, 500, AIF));
      if (!here()) return;
      renderTab(tab, cur, prev, d?.cur.cur || '', pr);
      $('#tab').insertAdjacentHTML('beforeend', `<h2 style="margin-top:22px">Landing pages from AI assistants</h2>${miniTable(lp, 'Landing page', d?.cur.cur || '')}`);
      return;
    }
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
    const first = { channels: 'Channel', source: 'Source / medium', landing: 'Landing page', pages: 'Page', countries: 'Country', devices: 'Device', events: 'Event', ai: 'Source' }[tab];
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


// ---------- alerts ----------
function alerts(list) {
  const r = S.rule, out = [];
  for (const pr of list) {
    const d = S.data.get(pr.id);
    if (!d?.prev) continue;
    const a = d.prev.tot[r.m] || 0, b = d.cur.tot[r.m] || 0;
    if (a < (r.min || 0) || !a) continue;
    const c = (b - a) / a;
    if (c <= -(r.drop || 0) / 100) out.push({ pr, a, b, c });
  }
  return out.sort((x, y) => x.c - y.c);
}
function alertBadge() {
  const n = alerts(S.props).length, b = $('#alertN');
  if (b) { b.hidden = !n; b.textContent = n; }
}
function alertStrip(V) {
  const list = alerts(V);
  if (!list.length) return '';
  return `<a class="banner err alertb" href="#alerts"><span>${esc(t(`${list.length} properties dropped`, `Ресурсов с падением: ${list.length}`, `Ресурсів із падінням: ${list.length}`))}: ${list.slice(0, 4).map(x => `<b class="cn">${esc(x.pr.name)}</b> ${delta(x.b, x.a)}`).join(', ')}${list.length > 4 ? ' …' : ''}</span></a>`;
}
function alertsPage() {
  const p = period(), list = alerts(vis()), r = S.rule;
  view.innerHTML = `<div class="head"><div><h1>Alerts</h1><p class="sub">${esc(periodText())}${filterNote()}</p></div></div>
    ${clientChips()}
    <div class="panel"><div class="row">
      <label class="f">Metric<select id="am">${[['s', 'Sessions'], ['k', 'Key events'], ['u', 'Users'], ['r', 'Revenue']].map(([k, l]) => `<option value="${k}" ${r.m === k ? 'selected' : ''}>${esc(tr(l))}</option>`).join('')}</select></label>
      <label class="f">Drop of at least, %<input type="number" id="ad" min="1" max="100" value="${r.drop}"></label>
      <label class="f">Ignore properties under<input type="number" id="amin" min="0" value="${r.min}"></label></div>
      <p class="hint muted" style="margin-top:10px">Compares the period with the one before. A property is flagged when the metric fell by at least this much; properties with less than the minimum before are left out. Unusual days are marked on each property's chart.</p></div>
    <div class="panel" style="margin-top:16px">${!p.prev ? '<p class="muted">Alerts compare two periods. Pick a comparison in the header.</p>' : list.length ? `<div class="scroll"><table class="t"><thead><tr><th>Property</th><th>Before</th><th>Now</th><th>Change</th></tr></thead><tbody>${list.map(x =>
      `<tr><td><a class="nm" href="#p/${pnum(x.pr.id)}">${avatar(x.pr.name)}${esc(x.pr.name)}</a></td><td>${fmt.int(x.a)}</td><td>${fmt.int(x.b)}</td><td>${delta(x.b, x.a)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">All quiet. Loosen the rule to see smaller moves.</p>'}</div>`;
  const upd = () => { S.rule = { m: $('#am').value, drop: Math.max(1, +$('#ad').value || 20), min: Math.max(0, +$('#amin').value || 0) }; save(); alertBadge(); alertsPage(); bindKpis(); };
  $('#am').onchange = upd; $('#ad').onchange = upd; $('#amin').onchange = upd;
}

// ---------- AI assistants ----------
function aiPanel(V) {
  if (!S.ai.size) return '<p class="muted">Loading…</p>';
  const list = V.map(pr => ({ pr, x: S.ai.get(pr.id) })).filter(o => o.x?.cur.s > 0).sort((a, b) => b.x.cur.s - a.x.cur.s);
  if (!list.length) return '<p class="muted">No visits from AI assistants this period.</p>';
  const tot = list.reduce((a, o) => ({ s: a.s + o.x.cur.s, k: a.k + o.x.cur.k, ps: a.ps + (o.x.prev?.s || 0) }), { s: 0, k: 0, ps: 0 });
  const all = V.reduce((a, pr) => a + (S.data.get(pr.id)?.cur.tot.s || 0), 0);
  const max = Math.max(1, ...list.map(o => o.x.cur.s));
  return `<p class="aitot"><b>${fmt.int(tot.s)}</b> ${esc(t('sessions', 'сеансов', 'сеансів'))} ${period().prev ? delta(tot.s, tot.ps) : ''} · <b>${fmt.int(tot.k)}</b> ${esc(t('key events', 'ключевых событий', 'ключових подій'))} · ${pct(all ? tot.s / all : 0)} ${esc(t('of all traffic', 'всего трафика', 'усього трафіку'))}</p>
    <div class="bars">${list.slice(0, 8).map(o => `<a class="br" href="#p/${pnum(o.pr.id)}/ai"><span class="nm">${avatar(o.pr.name)}<span>${esc(o.pr.name)}</span></span><span class="track"><i style="left:0;width:${o.x.cur.s / max * 100}%;background:var(--impr)"></i></span><span class="val">${fmt.int(o.x.cur.s)} ${o.x.prev ? delta(o.x.cur.s, o.x.prev.s) : ''}</span></a>`).join('')}</div>`;
}
function miniTable(rows, first, currency) {
  if (!rows.length) return '<p class="muted">Nothing here for this period.</p>';
  return `<div class="scroll"><table class="t"><thead><tr><th>${esc(first)}</th><th>Sessions</th><th>Key events</th><th>Key event rate</th><th>Revenue</th></tr></thead><tbody>${rows.slice(0, 100).map(r =>
    `<tr><td class="k">${esc(r.key)}</td><td>${fmt.int(r.s)}</td><td>${fmt.int(r.k)}</td><td>${pct(r.s ? r.k / r.s : 0)}</td><td>${r.r ? esc(money(r.r, currency)) : '—'}</td></tr>`).join('')}</tbody></table></div>`;
}

// ---------- unusual days ----------
// A day is unusual when it is at least 35% away from the median of the same weekday in the four weeks before.
function anomalies(hist, from) {
  const m = new Map(hist.map(r => [r.date, r.s])), out = [];
  for (const r of hist) {
    if (r.date < from) continue;
    const base = [7, 14, 21, 28].map(k => m.get(addDays(r.date, -k))).filter(v => v != null).sort((a, b) => a - b);
    if (base.length < 3) continue;
    const med = base[Math.floor(base.length / 2)];
    if (med < 20) continue;
    const c = (r.s - med) / med;
    if (Math.abs(c) >= 0.35) out.push({ date: r.date, dir: c > 0 ? 'up' : 'down', v: r.s, med, c });
  }
  return out;
}
async function chartWithAnoms(pr, d, here) {
  const host = $('#ch');
  let stop = drawChart(host, chartCfg(d.cur.rows, d.prev?.rows));
  cleanup.push(() => stop());
  const p = period();
  try {
    const h = await getDaily(pr.id, addDays(p.start, -28), p.end);
    if (!here()) return;
    const an = anomalies(fill(h.rows, addDays(p.start, -28), p.end), p.start);
    if (!an.length) return;
    const txt = a => `${tr('Sessions')} ${fmt.int(a.v)} ${t('vs usual', 'при обычных', 'при звичайних')} ${fmt.int(a.med)} (${a.c > 0 ? '+' : ''}${Math.round(a.c * 100)}%)`;
    stop(); stop = drawChart(host, { ...chartCfg(d.cur.rows, d.prev?.rows), anoms: an.map(a => ({ date: a.date, dir: a.dir, text: txt(a) })) });
    $('#anoms').innerHTML = `<div class="anoms"><span class="muted">${esc(t('Unusual days:', 'Необычные дни:', 'Незвичайні дні:'))}</span>${an.slice(-12).map(a => `<span class="chip an ${a.dir}" title="${esc(txt(a))}">${a.dir === 'up' ? '▲' : '▼'} ${esc(shortDate(a.date))} <span>${a.c > 0 ? '+' : ''}${Math.round(a.c * 100)}%</span></span>`).join('')}</div>`;
  } catch (e) { if (!(e instanceof AuthError)) console.warn(e); }
}

// ---------- forecast and seasonality ----------
const ymOf = s => s.slice(0, 7);
async function forecast(pr, d, here) {
  const el = () => $('#fc');
  try {
    const y = addDays(today(), -1), ms = today().slice(0, 8) + '01';
    const me = iso(new Date(+today().slice(0, 4), +today().slice(5, 7), 0));
    const lyS = addDays(ms, -364), lyE = addDays(me, -364);
    const [mtd, last, ly] = await Promise.all([
      ms <= y ? getTotal(pr.id, ms, y, [], 'mtd') : { s: 0, k: 0, r: 0 },
      getDaily(pr.id, addDays(y, -27), y),
      getTotal(pr.id, lyS, lyE, [], 'lym'),
    ]);
    if (!here() || !el()) return;
    const rows = fill(last.rows, addDays(y, -27), y);
    const wd = [0, 1, 2, 3, 4, 5, 6].map(w => { const xs = rows.filter(r => parse(r.date).getDay() === w); const n = xs.length || 1; return { s: xs.reduce((a, r) => a + r.s, 0) / n, k: xs.reduce((a, r) => a + r.k, 0) / n, r: xs.reduce((a, r) => a + r.r, 0) / n }; });
    const rest = range(today(), me).map(x => wd[parse(x).getDay()]);
    const fc = m => Math.round((mtd[m] || 0) + rest.reduce((a, o) => a + o[m], 0));
    const done = range(ms, me).length - rest.length, all = range(ms, me).length;
    const line = (m, f) => `<div class="fcr"><span class="l">${esc(M[m].label)}</span><span class="v">${esc(f(fc(m)))}</span><span class="muted">${esc(t('so far', 'уже', 'вже'))} ${esc(f(mtd[m] || 0))}</span><span>${ly[m] ? `${delta(fc(m), ly[m])} <span class="muted">${esc(t('vs last year', 'к прошлому году', 'до минулого року'))}</span>` : ''}</span></div>`;
    el().innerHTML = `<div class="pbar" title="${done}/${all}"><i style="width:${done / all * 100}%"></i></div>
      <p class="hint muted" style="margin:8px 0">${esc(t(`${done} of ${all} days done. The rest is projected from the last four weeks, weekday by weekday.`, `Прошло ${done} из ${all} дней. Остаток оценён по последним четырём неделям с учётом дня недели.`, `Минуло ${done} з ${all} днів. Решту оцінено за останніми чотирма тижнями з урахуванням дня тижня.`))}</p>
      ${line('s', v => fmt.int(v))}${line('k', v => fmt.int(v))}${(mtd.r || ly.r) ? line('r', v => money(v, d?.cur.cur || '')) : ''}`;
  } catch (e) { if (el()) el().innerHTML = `<p class="muted">${esc(tr(e.message))}</p>`; }
}
async function seasonality(pr) {
  const el = () => $('#seas'), m = S.seasM || 's';
  try {
    const y = addDays(today(), -1), first = iso(new Date(+today().slice(0, 4) - 2, +today().slice(5, 7), 1));
    const rows = await cached(`m|${pr.id}|${first}|${y}|${fkey()}`, y, () => S.provider.monthly(pr.id, first, y, S.f));
    if (!el()) return;
    const by = new Map(rows.map(r => [r.ym, r]));
    const months = [];
    for (let i = 11; i >= 0; i--) { const dt = new Date(+today().slice(0, 4), +today().slice(5, 7) - 1 - i, 1); months.push(dt); }
    const key = dt => `${dt.getFullYear()}${String(dt.getMonth() + 1).padStart(2, '0')}`;
    const data = months.map(dt => ({ dt, cur: by.get(key(dt))?.[m] || 0, ly: by.get(key(new Date(dt.getFullYear() - 1, dt.getMonth(), 1)))?.[m] || 0 }));
    const max = Math.max(1, ...data.flatMap(x => [x.cur, x.ly]));
    const W = 600, H = 190, bw = W / 12;
    const mon = dt => dt.toLocaleDateString(getLocale(), { month: 'short' });
    el().innerHTML = `<svg class="seas" viewBox="0 0 ${W} ${H + 22}" role="img" aria-label="Seasonality">${data.map((x, i) => {
      const h1 = x.ly / max * H, h2 = x.cur / max * H, x0 = i * bw + bw * 0.14, w = bw * 0.34, last = i === 11;
      return `<g><title>${esc(mon(x.dt))} ${x.dt.getFullYear()}: ${fmt.int(x.cur)}${last ? ' (' + esc(t('so far', 'пока', 'поки')) + ')' : ''} · ${x.dt.getFullYear() - 1}: ${fmt.int(x.ly)}</title>
        <rect x="${x0}" y="${H - h1}" width="${w}" height="${h1}" rx="2" class="ly"/><rect x="${x0 + w + 2}" y="${H - h2}" width="${w}" height="${h2}" rx="2" class="cy${last ? ' part' : ''}"/>
        <text x="${i * bw + bw / 2}" y="${H + 16}" text-anchor="middle" class="ax">${esc(mon(x.dt))}</text></g>`;
    }).join('')}</svg><div class="mapl"><span><i style="background:var(--line)"></i>${esc(t('Year before', 'Год назад', 'Рік тому'))}</span><span><i style="background:var(--clicks)"></i>${esc(t('Last 12 months', 'Последние 12 месяцев', 'Останні 12 місяців'))}</span></div>`;
  } catch (e) { if (el()) el().innerHTML = `<p class="muted">${esc(tr(e.message))}</p>`; }
}

// ---------- page groups ----------
// Rules: "Name: /prefix/" or "Name: regex". Pages that match no rule fall into their first folder.
function groupRules(pr) { return S.groups[pr.id] || []; }
function groupOf(rules, path) {
  for (const r of rules) {
    try { if (/[\\^$*+?()[\]{}|]/.test(r.re) ? new RegExp(r.re, 'i').test(path) : path.startsWith(r.re)) return r.name; } catch {}
  }
  const f = (path.split('?')[0].match(/^\/[^/]+\//) || [path === '/' ? '/' : '(other)'])[0];
  return f;
}
function groupsTab(pr, cur, prev, currency) {
  const rules = groupRules(pr), agg = (rows) => { const m = new Map(); for (const r of rows || []) { const g = groupOf(rules, r.key), o = m.get(g) || { key: g, s: 0, u: 0, k: 0, r: 0, e: 0, n: 0 }; for (const k of ['s', 'u', 'k', 'r', 'e']) o[k] += r[k] || 0; o.n++; m.set(g, o); } return m; };
  const a = agg(cur), b = prev ? agg(prev) : null, total = [...a.values()].reduce((x, o) => x + o.s, 0) || 1;
  const list = [...a.values()].sort((x, y) => y.s - x.s);
  $('#tab').innerHTML = `<div class="hintr row"><p class="hint muted">Landing pages grouped by your rules; pages that match none go by first folder.</p><button class="ghost sm" id="gedit" type="button">Edit groups</button></div>
    <div class="scroll"><table class="t"><thead><tr><th>Group</th><th>Pages</th><th>Sessions</th><th>Share</th><th>Change</th><th>Key events</th><th>Key event rate</th><th>Revenue</th></tr></thead><tbody>${list.map(o =>
      `<tr><td class="k"><b>${esc(o.key)}</b></td><td>${fmt.int(o.n)}</td><td>${fmt.int(o.s)}</td><td><span class="track mini"><i style="left:0;width:${o.s / total * 100}%;background:var(--clicks)"></i></span> ${pct(o.s / total)}</td><td>${b ? delta(o.s, b.get(o.key)?.s || 0) : ''}</td><td>${fmt.int(o.k)}</td><td>${pct(o.s ? o.k / o.s : 0)}</td><td>${o.r ? esc(money(o.r, currency)) : '—'}</td></tr>`).join('') || '<tr><td colspan="8" class="muted">Nothing here for this period.</td></tr>'}</tbody></table></div>`;
  $('#gedit').onclick = () => {
    const dlg = $('#dlg'), body = $('#dlgBody');
    body.innerHTML = `<h2>Page groups</h2><p class="hint muted">One group per line: name, colon, then a path prefix such as /blog/ or a regular expression such as ^/(services|prices)/. The first matching line wins.</p>
      <textarea id="gtx" spellcheck="false" placeholder="Blog: /blog/&#10;Services: ^/(services|prices)/">${esc(rules.map(r => `${r.name}: ${r.re}`).join('\n'))}</textarea>
      <div class="row" style="margin-top:16px;justify-content:flex-end"><button class="ghost" id="dc" type="button">Cancel</button><button class="btn" id="dok" type="button">Save</button></div>`;
    dlg.hidden = false;
    const close = () => { dlg.hidden = true; };
    $('#dc').onclick = close; dlg.onclick = e => { if (e.target === dlg) close(); };
    $('#dok').onclick = () => {
      const rs = $('#gtx').value.split('\n').map(l => { const i = l.indexOf(':'); return i > 0 ? { name: l.slice(0, i).trim(), re: l.slice(i + 1).trim() } : null; }).filter(r => r && r.name && r.re);
      if (rs.length) S.groups[pr.id] = rs; else delete S.groups[pr.id];
      save(); close(); groupsTab(pr, cur, prev, currency);
    };
  };
}

// ---------- funnel ----------
function defaultSteps(rows) {
  const has = n => rows.some(r => r.key === n);
  const st = ['session_start'].filter(has);
  for (const n of ['view_item', 'add_to_cart', 'begin_checkout', 'form_start']) if (has(n) && st.length < 3) st.push(n);
  for (const r of rows.filter(r => r.k > 0).sort((a, b) => b.s - a.s)) if (!st.includes(r.key) && st.length < 5) st.push(r.key);
  return st;
}
function funnelTab(pr, cur, prev) {
  const steps = S.funnel[pr.id] || defaultSteps(cur);
  const by = new Map(cur.map(r => [r.key, r])), pby = new Map((prev || []).map(r => [r.key, r]));
  const vals = steps.map(n => ({ n, u: by.get(n)?.u || 0, pu: pby.get(n)?.u, key: by.get(n)?.k > 0 }));
  const first = vals[0]?.u || 1;
  $('#tab').innerHTML = `<p class="hint muted">Users who triggered each event in the period. It is not a strict sequence: GA4 counts every step on its own.</p>
    <div class="row fsteps">${steps.map((n, i) => `<span class="chip on">${i + 1}. <span class="cn">${esc(n)}</span> <button class="x" data-rm="${i}" type="button" aria-label="Remove">×</button></span>`).join('')}
      <select id="fadd" aria-label="Add step"><option value="">${esc(tr('+ Add step'))}</option>${cur.filter(r => !steps.includes(r.key)).map(r => `<option>${esc(r.key)}</option>`).join('')}</select>
      ${S.funnel[pr.id] ? `<button class="ghost sm" id="freset" type="button">Reset</button>` : ''}</div>
    <div class="funnel">${vals.map((v, i) => {
      const prevU = i ? vals[i - 1].u : v.u, drop = i && prevU ? 1 - v.u / prevU : 0;
      return `<div class="fs"><div class="fl"><b class="cn">${esc(v.n)}</b>${v.key ? ' <span class="ke" title="Key event">★</span>' : ''}</div>
        <div class="fb"><i style="width:${Math.max(0.5, v.u / first * 100)}%"></i></div>
        <div class="fv"><b>${fmt.int(v.u)}</b> <span class="muted">${pct(v.u / first)}</span> ${v.pu != null ? delta(v.u, v.pu) : ''}${i ? `<div class="d down">−${pct(drop)} ${esc(t('lost at this step', 'потеряно на шаге', 'втрачено на кроці'))}</div>` : ''}</div></div>`;
    }).join('') || '<p class="muted">Nothing here for this period.</p>'}</div>`;
  const set = st => { S.funnel[pr.id] = st; save(); funnelTab(pr, cur, prev); };
  $('#tab').querySelectorAll('[data-rm]').forEach(b => b.onclick = () => set(steps.filter((_, i) => i !== +b.dataset.rm)));
  $('#fadd').onchange = e => { if (e.target.value) set([...steps, e.target.value]); };
  const rs = $('#freset'); if (rs) rs.onclick = () => { delete S.funnel[pr.id]; save(); funnelTab(pr, cur, prev); };
}

// ---------- SERPdeck link and SEO → leads ----------
const hostOf = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
const siteHost = u => u.replace(/^sc-domain:/, '').replace(/^https?:\/\//, '').split('/')[0].replace(/^www\./, '');
async function hostFor(pr) {
  const map = LS.get('hosts', {});
  if (map[pnum(pr.id)] != null) return map[pnum(pr.id)];
  const h = hostOf((await S.provider.streams(pr.id))[0] || '');
  map[pnum(pr.id)] = h; LS.set('hosts', map);
  // SERPdeck reads this to link a site to its Analytics property.
  const back = LS.get('hostmap', {}); if (h) { back[h] = pnum(pr.id); LS.set('hostmap', back); }
  return h;
}
function serpSites() { try { return (JSON.parse(localStorage.getItem('serpdeck:sites:gsc') || 'null') || []).map(s => s.siteUrl || s); } catch { return []; } }
async function serpLink(pr) {
  try {
    const h = await hostFor(pr), el = $('#serpLink');
    if (!el || !h) return;
    const site = serpSites().find(u => siteHost(u) === h);
    el.innerHTML = `<a class="ghost" href="${SERPDECK_URL}${site ? '#site-' + slug(site) : '#sites'}">${esc(tr('Open in SERPdeck'))}</a>`;
  } catch {}
}
async function buildHostmap() {
  if (S.provider.id !== 'ga') return;
  await pool(S.props, 3, async pr => { await hostFor(pr); }, null, () => {});
}
const pathOf = u => { try { const x = new URL(u); return decodeURI(x.pathname); } catch { return u.split('?')[0]; } };
async function seoTab(pr, d, here) {
  const host = $('#tab'), p = period(), currency = d?.cur.cur || '';
  if (S.provider.id === 'ga' && !hasGSC()) {
    host.innerHTML = `<div class="empty"><p>This tab puts Search Console clicks and positions next to the leads and sales that Google visitors bring.</p>
      <p>${esc(t('Connect Search Console here, or connect it in SERPdeck: Pulsedeck uses that connection too.', 'Подключите Search Console здесь или в SERPdeck: Pulsedeck использует и то подключение.', 'Підключіть Search Console тут або в SERPdeck: Pulsedeck використовує й те підключення.'))}</p>
      <div class="row" style="justify-content:center"><button class="btn" id="gscgo" type="button">Connect Search Console</button><a class="ghost" href="${SERPDECK_URL}#connect">SERPdeck</a></div></div>`;
    $('#gscgo').onclick = async () => { try { await signIn(LS.get('clientId', '') || DEFAULT_CLIENT_ID, [GSC_SCOPE]); render(); } catch (e) { toast(tr(e.message)); } };
    return;
  }
  host.innerHTML = '<p class="muted">Loading…</p>';
  const h = await hostFor(pr).catch(() => '');
  let sites = LS.get('gscSites:' + S.provider.id, null);
  if (!sites) { sites = await S.provider.gscSites(); LS.set('gscSites:' + S.provider.id, sites); }
  const chosen = LS.get('seoSite', {});
  const site = chosen[pr.id] && sites.includes(chosen[pr.id]) ? chosen[pr.id] : sites.find(u => siteHost(u) === h) || '';
  const pick = `<label class="row" style="gap:8px">${esc(t('Search Console site:', 'Сайт в Search Console:', 'Сайт у Search Console:'))}<select id="seoSite"><option value="">—</option>${sites.map(u => `<option ${u === site ? 'selected' : ''}>${esc(u)}</option>`).join('')}</select></label>`;
  const bind = () => { const s = $('#seoSite'); if (s) s.onchange = () => { chosen[pr.id] = s.value; LS.set('seoSite', chosen); seoTab(pr, d, here); }; };
  if (!site) { host.innerHTML = `${pick}<p class="muted" style="margin-top:12px">${esc(t('No Search Console site matches this property. Pick one above.', 'Нет сайта в Search Console для этого ресурса. Выберите его выше.', 'Немає сайту в Search Console для цього ресурсу. Оберіть його вище.'))}</p>`; bind(); return; }
  const GO = [{ field: 'sessionSourceMedium', value: 'google / organic' }];
  const [pages, pairs, ga] = await Promise.all([
    cached(`g|${site}|page|${p.start}|${p.end}`, p.end, () => S.provider.gsc(site, ['page'], p.start, p.end, 5000)),
    cached(`g|${site}|qp|${p.start}|${p.end}`, p.end, () => S.provider.gsc(site, ['query', 'page'], p.start, p.end, 10000)),
    cached(`b|${pr.id}|landingPage|${p.start}|${p.end}|${fkey()}|google`, p.end, () => S.provider.breakdown(pr.id, 'landingPage', p.start, p.end, { ...S.f, channel: undefined }, 2000, GO)),
  ]);
  if (!here()) return;
  const gm = new Map(ga.map(r => [r.key, r]));
  const rows = pages.map(x => { const path = pathOf(x.keys[0]), g = gm.get(path) || gm.get(path.replace(/\/$/, '')) || gm.get(path + '/'); return { url: x.keys[0], path, c: x.c, i: x.i, p: x.p, s: g?.s || 0, k: g?.k || 0, r: g?.r || 0 }; });
  const byUrl = new Map(rows.map(r => [r.url, r]));
  const q = new Map();
  for (const x of pairs) {
    const pg = byUrl.get(x.keys[1]); if (!pg) continue;
    const share = pg.c ? x.c / pg.c : 0, o = q.get(x.keys[0]) || { q: x.keys[0], c: 0, i: 0, pw: 0, k: 0, r: 0 };
    o.c += x.c; o.i += x.i; o.pw += x.p * x.i; o.k += pg.k * share; o.r += pg.r * share; q.set(x.keys[0], o);
  }
  const ql = [...q.values()].sort((a, b) => b.k - a.k || b.c - a.c);
  const T = rows.reduce((a, r) => ({ c: a.c + r.c, s: a.s + r.s, k: a.k + r.k, r: a.r + r.r }), { c: 0, s: 0, k: 0, r: 0 });
  const tab = tabState.seo || 'pages';
  host.innerHTML = `<div class="row" style="justify-content:space-between">${pick}<a class="ghost sm" href="${SERPDECK_URL}#site-${slug(site)}">${esc(tr('Open in SERPdeck'))}</a></div>
    <div class="kpis" style="margin-top:12px"><div class="kpi"><span class="l">${esc(t('Clicks from Google', 'Клики из Google', 'Кліки з Google'))}</span><span class="v">${fmt.compact(T.c)}</span></div>
      <div class="kpi"><span class="l">${esc(t('Sessions from Google', 'Сеансы из Google', 'Сеанси з Google'))}</span><span class="v">${fmt.compact(T.s)}</span></div>
      <div class="kpi"><span class="l">${esc(t('Key events from Google', 'Ключевые события из Google', 'Ключові події з Google'))}</span><span class="v">${fmt.compact(T.k)}</span><span class="d flat">${pct(T.s ? T.k / T.s : 0)}</span></div>
      <div class="kpi"><span class="l">${esc(t('Revenue from Google', 'Доход из Google', 'Дохід з Google'))}</span><span class="v">${T.r ? esc(money(T.r, currency)) : '—'}</span>${T.r && T.c ? `<span class="d flat">${esc(money(T.r / T.c, currency))} / ${esc(t('click', 'клик', 'клік'))}</span>` : ''}</div></div>
    <div class="seg sm"><button data-st="pages" class="${tab === 'pages' ? 'on' : ''}" type="button">Pages</button><button data-st="queries" class="${tab === 'queries' ? 'on' : ''}" type="button">Queries</button></div>
    <button class="ghost sm" id="seoexp" type="button">Excel</button>
    ${tab === 'pages' ? `<div class="scroll" style="margin-top:10px"><table class="t"><thead><tr><th>Page</th><th>Clicks</th><th>Impr.</th><th>Pos.</th><th>Sessions</th><th>Key events</th><th>Key event rate</th><th>Revenue</th></tr></thead><tbody>${rows.sort((a, b) => b.k - a.k || b.c - a.c).slice(0, 300).map(r =>
      `<tr><td class="k">${esc(r.path)}</td><td>${fmt.int(r.c)}</td><td>${fmt.int(r.i)}</td><td>${r.p.toFixed(1)}</td><td>${fmt.int(r.s)}</td><td>${fmt.int(r.k)}</td><td>${pct(r.s ? r.k / r.s : 0)}</td><td>${r.r ? esc(money(r.r, currency)) : '—'}</td></tr>`).join('')}</tbody></table></div>`
    : `<p class="hint muted" style="margin-top:10px">Key events and revenue per query are estimated: each page's results are split between its queries by their share of clicks.</p><div class="scroll"><table class="t"><thead><tr><th>Query</th><th>Clicks</th><th>Impr.</th><th>Pos.</th><th>Key events ≈</th><th>Revenue ≈</th></tr></thead><tbody>${ql.slice(0, 300).map(o =>
      `<tr><td class="k">${esc(o.q)}</td><td>${fmt.int(o.c)}</td><td>${fmt.int(o.i)}</td><td>${(o.i ? o.pw / o.i : 0).toFixed(1)}</td><td>${o.k ? o.k.toFixed(o.k < 10 ? 1 : 0) : '—'}</td><td>${o.r ? esc(money(o.r, currency)) : '—'}</td></tr>`).join('')}</tbody></table></div>`}`;
  bind();
  host.querySelectorAll('[data-st]').forEach(b => b.onclick = () => { tabState.seo = b.dataset.st; seoTab(pr, d, here); });
  $('#seoexp').onclick = () => download(`pulsedeck-seo-${pr.name.replace(/[^\w.-]+/g, '-')}-${tab}-${p.start}.xlsx`, toXLSX(tab === 'pages'
    ? rows.map(r => ({ page: r.path, clicks: r.c, impressions: r.i, position: +r.p.toFixed(1), sessions_google: r.s, key_events: r.k, revenue: r.r }))
    : ql.map(o => ({ query: o.q, clicks: o.c, impressions: o.i, position: +(o.i ? o.pw / o.i : 0).toFixed(1), key_events_est: +o.k.toFixed(2), revenue_est: +o.r.toFixed(2) })), 'SEO'), '');
}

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
        <p class="hint muted" style="margin-top:14px">Until Google verifies Pulsedeck, it shows a warning screen first: choose Advanced, then Go to Pulsedeck.</p></div>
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
  else if (r === 'alerts') alertsPage();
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
  view.querySelectorAll('[data-client]').forEach(b => b.onclick = () => { S.tag = S.tag === b.dataset.client ? '' : b.dataset.client; save(); render(); });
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
  if (!S.stale) { loadRealtime(); buildHostmap(); }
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
