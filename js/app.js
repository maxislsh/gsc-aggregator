import { esc, fmt, addDays, today, range, shortDate, longDate, parse, getLocale, siteLabel, slug, hostOf, change, debounce, pool, toCSV, toXLSX, download, hue, matcher, isRegexQ, regexError } from './util.js?v=202612301415';
import { countryName, ALL_COUNTRIES } from './countries.js?v=202612301415';
import { LS, idbGet, idbSet, idbClear } from './store.js?v=202612301415';
import { demoProvider, brandOf } from './demo.js?v=202612301415';
import { gscProvider, signIn, signOut, hasToken, tokenLeft, AuthError } from './gsc.js?v=202612301415';
import { UPDATES } from './updates.js?v=202612301415';
import { setLang, getLang, tr, t, LANGS } from './i18n.js?v=202612301415';
import { spark, drawChart } from './chart.js?v=202612301415';
import { findGaps } from './gaps.js?v=202612301415';
import { DEFAULT_CLIENT_ID } from './config.js?v=202612301415';
import { speedPage } from './speed.js?v=202612301415';
import { serpPage } from './serpview.js?v=202612301415';
import { reportPage } from './report.js?v=202612301415';

const $ = id => document.getElementById(id);
const view = $('view');

const PERIODS = [[1, 'Last day'], [3, 'Last 3 days'], [7, 'Last 7 days'], [14, 'Last 14 days'], [28, 'Last 28 days'], [90, 'Last 3 months'], [180, 'Last 6 months'], [365, 'Last 12 months'], [486, 'Last 16 months']];
const CMPS = [['prev', 'Previous period'], ['yoy', 'Same period last year'], ['custom', 'Custom range'], ['none', 'No comparison']];
const M = [
  { k: 'clicks', label: 'Clicks', short: 'Clicks', f: fmt.compact, color: 'var(--clicks)', kind: 'rel' },
  { k: 'impressions', label: 'Impressions', short: 'Impr.', f: fmt.compact, color: 'var(--impr)', kind: 'rel' },
  { k: 'ctr', label: 'CTR', short: 'CTR', f: fmt.ctr, color: 'var(--ctr)', kind: 'rel' },
  { k: 'position', label: 'Avg. position', short: 'Pos.', f: fmt.pos, color: 'var(--pos)', kind: 'pos', invert: true },
];
const MK = Object.fromEntries(M.map(m => [m.k, m]));
const DIMS = [['query', 'Queries'], ['page', 'Pages'], ['groups', 'Page groups'], ['country', 'Countries'], ['device', 'Devices'], ['ai', 'AI']];
const INS = [['newlost', 'New & lost'], ['opp', 'Almost top 3'], ['lowctr', 'Low CTR'], ['snip', 'Snippets'], ['gaps', 'Content gaps'], ['cannib', 'Cannibalization'], ['decay', 'Decaying pages']];
// Tabs computed from other data (insights and page groups) have a spec in INS_SPEC.
const isIns = d => !!INS_SPEC[d];
const SORTS = [['clicks', 'Clicks'], ['impressions', 'Impressions'], ['ctr', 'CTR'], ['position', 'Position'], ['dclicks', 'Click change'], ['pclicks', 'Click change %'], ['name', 'Name']];
const STAR = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4L2.8 9.5l6.4-.8z"/></svg>';

// ---------- state ----------
const S = {
  mode: LS.get('mode', 'demo'),
  clientId: LS.get('clientId', '') || DEFAULT_CLIENT_ID,
  // range.preset is a number of days ending at the latest day, or 'custom' with start/end.
  range: LS.get('range', { preset: LS.get('period', 28), start: '', end: '' }),
  cmp: LS.get('cmp', { mode: 'prev', start: '', end: '' }),
  filt: { type: 'web', country: '', device: '', page: '', query: '', ...LS.get('filt', {}) },
  showUpd: LS.get('showUpd', true),
  notes: [], brands: {}, groups: [], ai: { key: '', days: new Map(), loading: false, err: '' }, watch: [], wdata: new Map(), wopen: '', wload: false,
  sm: { rows: new Map(), loading: false, at: 0, open: new Set() },
  sites: [], data: new Map(),
  tags: {}, pins: new Set(),
  layout: LS.get('layout', 'cards'),
  sort: LS.get('sort', { key: 'clicks', dir: -1 }),
  tag: '', q: '',
  rule: LS.get('rule', { metric: 'clicks', drop: 30, window: 7, min: 20 }),
  mv: LS.get('mv', { dir: 'down', metric: 'clicks', min: 10 }),
  detail: { dim: 'query', q: '', map: 'clicks', compare: true, sort: { key: 'c', dir: -1 }, on: LS.get('detailOn', { clicks: true, impressions: true, ctr: false, position: false }), rows: null },
  inspect: { text: '', site: '', results: [], running: false, stop: false, show: '', top: 100 },
  syncing: false, prog: [0, 0], needAuth: false, error: '',
};
let P = S.mode === 'gsc' ? gscProvider() : demoProvider();
let cleanups = [], after = [];

function loadPrefs() {
  S.tags = LS.get('tags:' + S.mode, null) || P.defaultTags();
  S.pins = new Set(LS.get('pins:' + S.mode, []));
  S.tag = LS.get('tag:' + S.mode, '');
  S.notes = LS.get('notes:' + S.mode, []);
  S.brands = LS.get('brands:' + S.mode, {});
  S.groups = LS.get('groups:' + S.mode, null) ?? (S.mode === 'demo' ? DEMO_GROUPS : []);
  S.watch = LS.get('watch:' + S.mode, null) ?? [];
  S.wdata.clear();
}
const DEMO_GROUPS = [{ name: 'Home page', rule: '/^\\/$/' }, { name: 'Prices', rule: '/price|cost|cheap/' }, { name: 'Reviews', rule: 'reviews' }, { name: 'Guides', rule: '/how-to|best|top-10/' }];
const saveGroups = () => LS.set('groups:' + S.mode, S.groups);
const saveWatch = () => LS.set('watch:' + S.mode, S.watch);
// Demo sites get their name as brand words until the user types their own.
const brandWords = u => S.brands[u] ?? (S.mode === 'demo' ? brandOf(u) : '');
const saveNotes = () => LS.set('notes:' + S.mode, S.notes);
const saveBrands = () => LS.set('brands:' + S.mode, S.brands);
const saveTags = () => LS.set('tags:' + S.mode, S.tags);
const savePins = () => LS.set('pins:' + S.mode, [...S.pins]);

// ---------- dates & stats ----------
// Search Console data lags about two days; it keeps 16 months of history.
const latest = () => addDays(today(), -2);
const earliest = () => addDays(today(), -486);
const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / 864e5) + 1;
const clampD = (d, lo, hi) => d < lo ? lo : d > hi ? hi : d;
const shiftYear = (d, n) => { const x = parse(d); x.setFullYear(x.getFullYear() + n); return addDays(d, Math.round((x - parse(d)) / 864e5)); };
function span() {
  const L = latest(), E = earliest(), R = S.range, C = S.cmp;
  let start, end;
  if (R.preset !== 'custom') { end = L; start = addDays(end, -(R.preset - 1)); }
  else { end = clampD(R.end || L, E, L); start = clampD(R.start || end, E, end); }
  const n = daysBetween(start, end);
  let pstart = null, pend = null;
  if (C.mode === 'prev') { pend = addDays(start, -1); pstart = addDays(pend, -(n - 1)); }
  else if (C.mode === 'yoy') { pstart = shiftYear(start, -1); pend = shiftYear(end, -1); }
  else if (C.mode === 'custom' && C.start && C.end) { pstart = C.start < C.end ? C.start : C.end; pend = C.start < C.end ? C.end : C.start; }
  if (pstart && pstart < E) pstart = E;
  if (pend && (pend < pstart)) pstart = pend = null;
  const has = !!pstart;
  // One contiguous fetch per site: covers both ranges, the 56 days the alert rule needs,
  // and four weeks before the range, which unusual-day detection compares against.
  const from = [start, pstart || start, addDays(L, -55), [addDays(start, -28), E].sort()[1]].sort()[0];
  return { start, end, n, pstart, pend, has, from, to: L, key: [start, end, pstart, pend, fKey()].join('|') };
}
// Adds the year only for dates outside the current year.
const sd = d => d.slice(0, 4) === today().slice(0, 4) ? shortDate(d) : `${shortDate(d)} ${d.slice(0, 4)}`;
const fmtRange = (a, b) => a === b ? sd(a) : `${sd(a)} – ${sd(b)}`;
function filterText() {
  const f = S.filt, out = [];
  if (f.type !== 'web') out.push(FTYPES.find(t => t[0] === f.type)?.[1] || f.type);
  if (f.country) out.push(cName(f.country));
  if (f.device) out.push(DEVICES.find(d => d[0] === f.device)?.[1]);
  if (f.page) out.push(t('URL', 'URL', 'URL') + ` “${f.page}”`);
  if (f.query) out.push(t('Query', 'Запрос', 'Запит') + ` “${f.query}”`);
  return out.map(x => tr(x)).join(', ');
}
const rangeLabel = () => { const s = span(), ft = filterText(); return fmtRange(s.start, s.end) + (s.has ? t(' vs ', ' против ', ' проти ') + fmtRange(s.pstart, s.pend) : '') + (ft ? ` · ${ft}` : ''); };
const FTYPES = [['web', 'Web'], ['image', 'Image'], ['video', 'Video'], ['news', 'News tab'], ['discover', 'Discover'], ['googleNews', 'Google News']];
const DEVICES = [['', 'All devices'], ['MOBILE', 'Mobile'], ['DESKTOP', 'Desktop'], ['TABLET', 'Tablet']];
const cName = k => countryName(k, getLang());
const fKey = () => { const f = S.filt; return f.type === 'web' && !f.country && !f.device && !f.page && !f.query ? '' : [f.type, f.country, f.device, f.page].join('|') + (f.query ? '|q:' + f.query : ''); };
const fCount = () => { const f = S.filt; return (f.type !== 'web') + !!f.country + !!f.device + !!f.page + !!f.query; };
// An update Google has only announced has no rollout dates yet, so it is not drawn.
const chartEvents = () => S.showUpd ? UPDATES.filter(u => !u.announced) : [];
const vsTxt = (f, v) => span().has ? ` <span class="muted">${t('vs', 'против', 'проти')} ${f(v)}</span>` : '';

function agg(days) {
  let c = 0, i = 0, pw = 0;
  for (const d of days) { c += d.c; i += d.i; pw += d.p * d.i; }
  return { clicks: c, impressions: i, ctr: i ? c / i : 0, position: i ? pw / i : 0 };
}
const statC = new Map();
function st(u) {
  let r = statC.get(u);
  if (r) return r;
  if (!S.data.has(u)) return null;
  const sp = span(), cur = daysOf(u, sp.start, sp.end), prev = sp.has ? daysOf(u, sp.pstart, sp.pend) : [];
  r = { cur: agg(cur), prev: agg(prev), days: cur, prevDays: prev };
  statC.set(u, r);
  return r;
}
function daysOf(u, a, b) {
  const m = S.data.get(u) || {};
  return range(a, b).map(d => { const v = m[d]; return { date: d, c: v?.[0] || 0, i: v?.[1] || 0, p: v?.[2] || 0 }; });
}
const valOf = (d, k) => k === 'clicks' ? d.c : k === 'impressions' ? d.i : k === 'ctr' ? (d.i ? d.c / d.i : 0) : (d.i ? d.p : null);
const seriesOf = (days, k) => days.map(d => valOf(d, k));

function delta(cur, prev, kind) {
  if (!span().has) return '';
  if (kind === 'pos') {
    if (!cur || !prev) return '<span class="d flat">—</span>';
    const d = cur - prev;
    if (Math.abs(d) < 0.05) return '<span class="d flat">±0</span>';
    return `<span class="d ${d < 0 ? 'up' : 'down'}">${d < 0 ? '▲' : '▼'} ${Math.abs(d).toFixed(1)}</span>`;
  }
  const r = change(cur, prev);
  if (r === null) return '<span class="d up">new</span>';
  if (Math.abs(r) < 0.005) return '<span class="d flat">±0%</span>';
  return `<span class="d ${r > 0 ? 'up' : 'down'}">${r > 0 ? '▲' : '▼'} ${Math.abs(r * 100).toFixed(Math.abs(r) < 0.1 ? 1 : 0)}%</span>`;
}

// ---------- sites, tags, sort ----------
const tagsOf = u => S.tags[u] || [];
function allTags() { const s = new Set(); for (const x of S.sites) tagsOf(x.siteUrl).forEach(t => s.add(t)); return [...s].sort(); }
function filtered(useQ) {
  const q = useQ ? S.q.trim() : '', m = matcher(q), neg = q.startsWith('!');
  // "!x" hides sites whose address or tags match x; plain text shows sites where any of them matches.
  return S.sites.filter(s => (!S.tag || tagsOf(s.siteUrl).includes(S.tag)) &&
    (!q || (neg ? m(s.siteUrl) && tagsOf(s.siteUrl).every(t => m(t)) : m(s.siteUrl) || tagsOf(s.siteUrl).some(t => m(t)))));
}
function sortVal(s, key) {
  if (key === 'name') return siteLabel(s.siteUrl);
  const x = st(s.siteUrl);
  if (!x) return null;
  if (key === 'dclicks') return x.cur.clicks - x.prev.clicks;
  if (key === 'pclicks') return change(x.cur.clicks, x.prev.clicks) ?? 1e9;
  if (key === 'position') return x.cur.position || null;
  return x.cur[key];
}
function sorted(list) {
  const { key, dir } = S.sort;
  return [...list].sort((a, b) => {
    const pa = S.pins.has(a.siteUrl), pb = S.pins.has(b.siteUrl);
    if (pa !== pb) return pa ? -1 : 1;
    const va = sortVal(a, key), vb = sortVal(b, key);
    if (va == null || vb == null) return va == null ? (vb == null ? 0 : 1) : -1;
    return key === 'name' ? dir * va.localeCompare(vb) : dir * (va - vb);
  });
}

// ---------- alerts ----------
function alertsList() {
  const r = S.rule, w = r.window, k = r.metric, out = [], L = latest();
  for (const s of S.sites) {
    if (!S.data.has(s.siteUrl)) continue;
    const days = daysOf(s.siteUrl, addDays(L, -(2 * w - 1)), L);
    const cv = agg(days.slice(-w))[k], pv = agg(days.slice(0, w))[k];
    if (pv < r.min) continue;
    const ch = (cv - pv) / pv;
    if (ch <= -r.drop / 100) out.push({ s, cv, pv, ch });
  }
  return out.sort((a, b) => a.ch - b.ch);
}

// ---------- data loading ----------
async function loadSite(u, { force = false, offline = false } = {}) {
  const { from: start, to: end } = span();
  const key = P.id + '|' + u + (fKey() ? '|' + fKey() : '');
  let rec = (await idbGet('series', key)) || null;
  const ranges = [];
  if (!offline) {
    if (!rec || start > rec.to || end < rec.from) {
      rec = { from: null, to: null, days: {}, at: 0 };
      ranges.push([start, end]);
    } else {
      if (start < rec.from) ranges.push([start, addDays(rec.from, -1)]);
      // Search Console revises the last few days, so refetch the tail when stale.
      if (end > rec.to || force || Date.now() - rec.at > 6 * 36e5) {
        const s = addDays(rec.to, -3);
        ranges.push([s < start ? start : s, end]);
      }
    }
  }
  for (const [a, b] of ranges) {
    if (a > b) continue;
    const rows = await P.daily(u, a, b, S.filt);
    for (const r of rows) rec.days[r.date] = [r.c, r.i, r.p];
    if (!rec.from || a < rec.from) rec.from = a;
    if (!rec.to || b > rec.to) rec.to = b;
    rec.at = Date.now();
  }
  if (ranges.length) await idbSet('series', key, rec);
  if (!rec) return;
  S.data.set(u, rec.days);
  statC.delete(u);
}

const progress = () => {
  const [d, t] = S.prog;
  $('prog').firstElementChild.style.width = S.syncing && t ? (d / t * 100) + '%' : '0';
};

async function sync({ force = false, offline = false } = {}) {
  if (S.syncing) return;
  S.syncing = true; S.error = ''; S.prog = [0, 0];
  const lazyRender = debounce(render, 250);
  let authFail = false, errs = 0, lastErr = '';
  try {
    if (offline) S.sites = LS.get('sites:' + P.id, []);
    else { S.sites = await P.listSites(); LS.set('sites:' + P.id, S.sites); }
    statC.clear();
    S.prog = [0, S.sites.length]; progress(); render();
    await pool(S.sites, P.id === 'gsc' ? 4 : 8, s => loadSite(s.siteUrl, { force, offline }),
      (d, t) => { S.prog = [d, t]; progress(); lazyRender(); },
      e => { if (e instanceof AuthError) authFail = true; else { errs++; lastErr = e.message; } });
  } catch (e) {
    if (e instanceof AuthError) authFail = true; else S.error = e.message;
  }
  if (authFail) S.needAuth = true;
  if (errs) S.error = `${errs} site${errs > 1 ? 's' : ''} failed to load: ${lastErr}`;
  S.syncing = false; progress(); render();
}

// ---------- shared HTML ----------
function avatar(u) {
  const host = hostOf(u);
  const img = P.id === 'gsc' ? `<img src="https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64" alt="" loading="lazy" onerror="this.remove()">` : '';
  return `<span class="av" style="--h:${hue(u)}">${esc(host[0]?.toUpperCase() || '?')}${img}</span>`;
}
const tagHtml = t => `<span class="tag" style="--h:${hue(t)}">${esc(t)}</span>`;
function tagChips(list) {
  const tags = allTags();
  if (!tags.length) return '';
  const count = t => list.filter(s => tagsOf(s.siteUrl).includes(t)).length;
  return `<div class="chips"><button class="chip ${!S.tag ? 'on' : ''}" data-a="tag" data-t="">All<span>${S.sites.length}</span></button>${tags.map(t =>
    `<button class="chip ${S.tag === t ? 'on' : ''}" data-a="tag" data-t="${esc(t)}">${esc(t)}<span>${count(t)}</span></button>`).join('')}</div>`;
}
const updToggle = () => `<label class="check" style="font-size:13px"><input type="checkbox" data-c="showUpd" ${S.showUpd ? 'checked' : ''}> Google updates</label>`;
function waiting(title) {
  if (S.needAuth && !S.sites.length) return `<h1>${esc(title)}</h1><div class="empty panel"><p>Connect your Google account to load your Search Console properties.</p><button class="btn" data-a="reauth">Connect Google account</button></div>`;
  if (!S.syncing && !S.sites.length) return `<h1>${esc(title)}</h1><div class="empty panel"><p>No Search Console properties found for this account.</p><a class="ghost" href="#connect">Settings</a></div>`;
  return `<h1>${esc(title)}</h1><div class="empty panel">Syncing ${S.prog[0]} of ${S.prog[1] || '…'} sites…</div>`;
}
const metSel = (id, val) => `<select id="${id}" data-c="${id}">${M.slice(0, id === 'arMetric' ? 2 : 4).map(m => `<option value="${m.k}" ${m.k === val ? 'selected' : ''}>${m.label}</option>`).join('')}</select>`;

// ---------- views ----------
function vDash() {
  const list = filtered(false), sp = span(), n = sp.n, pn = sp.has ? daysBetween(sp.pstart, sp.pend) : 0;
  if (!list.some(s => st(s.siteUrl))) return waiting('Dashboard');
  const z = len => Array.from({ length: len }, () => ({ c: 0, i: 0, pw: 0 }));
  const cur = z(n), prev = z(pn);
  let dates = null, prevDates = null;
  const moves = [];
  for (const s of list) {
    const x = st(s.siteUrl);
    if (!x) continue;
    dates ||= x.days.map(d => d.date); prevDates ||= x.prevDays.map(d => d.date);
    x.days.forEach((d, k) => { cur[k].c += d.c; cur[k].i += d.i; cur[k].pw += d.p * d.i; });
    x.prevDays.forEach((d, k) => { prev[k].c += d.c; prev[k].i += d.i; prev[k].pw += d.p * d.i; });
    moves.push({ s, x, d: x.cur.clicks - x.prev.clicks });
  }
  const toDays = a => a.map(v => ({ c: v.c, i: v.i, p: v.i ? v.pw / v.i : 0 }));
  const cd = toDays(cur), pd = toDays(prev), A = agg(cd), B = agg(pd);
  const ch = change(A.clicks, B.clicks);
  const title = !sp.has ? `${fmt.int(A.clicks)} clicks across ${list.length} site${list.length === 1 ? '' : 's'}` : ch == null || Math.abs(ch) < 0.0005 ? `Clicks flat across ${list.length} site${list.length === 1 ? '' : 's'}` : `Clicks ${ch > 0 ? 'up' : 'down'} ${Math.abs(ch * 100).toFixed(1)}% across ${list.length} site${list.length === 1 ? '' : 's'}`;
  const gains = moves.filter(m => m.d > 0).sort((a, b) => b.d - a.d).slice(0, 6);
  const drops = moves.filter(m => m.d < 0).sort((a, b) => a.d - b.d).slice(0, 6);
  const max = Math.max(1, ...gains.map(m => m.d), ...drops.map(m => -m.d));
  const row = m => `<a class="br" href="#site-${slug(m.s.siteUrl)}"><span class="nm">${avatar(m.s.siteUrl)}<span>${esc(siteLabel(m.s.siteUrl))}</span></span>
    <span class="track"><i style="left:0;width:${Math.abs(m.d) / max * 100}%;background:var(--${m.d > 0 ? 'up' : 'down'})"></i></span>
    <span class="d ${m.d > 0 ? 'up' : 'down'}">${m.d > 0 ? '+' : '−'}${fmt.int(Math.abs(m.d))}</span></a>`;

  const byTag = new Map();
  for (const m of moves) for (const t of (tagsOf(m.s.siteUrl).length ? tagsOf(m.s.siteUrl) : ['Untagged'])) {
    const o = byTag.get(t) || { c: 0, p: 0, n: 0 }; o.c += m.x.cur.clicks; o.p += m.x.prev.clicks; o.n++; byTag.set(t, o);
  }
  const tagRows = [...byTag].sort((a, b) => b[1].c - a[1].c);
  const tmax = Math.max(1, ...tagRows.map(([, o]) => o.c));
  const alerts = alertsList().filter(a => list.includes(a.s));
  const L = latest(), recent = list.flatMap(s => anomaliesOf(s.siteUrl, addDays(L, -13), L).filter(a => a.metric === 'clicks'))
    .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff)).slice(0, 8);

  after.push(() => cleanups.push(drawChart($('dchart'), {
    dates, prevDates: sp.has ? prevDates : null, events: chartEvents(), notes: S.notes.filter(n => n.site === '*'),
    series: [
      { label: 'Clicks', color: 'var(--clicks)', values: cd.map(d => d.c), prev: sp.has ? pd.map(d => d.c) : null, f: fmt.int },
      { label: 'Impressions', color: 'var(--impr)', values: cd.map(d => d.i), prev: sp.has ? pd.map(d => d.i) : null, f: fmt.int },
    ],
  })));

  return `<div class="head"><div><h1>${esc(title)}</h1><p class="sub">${esc(rangeLabel())}${alerts.length ? ` · <a href="#alerts">${alerts.length} site${alerts.length > 1 ? 's' : ''} dropping</a>` : ''}</p></div></div>
  ${tagChips(S.sites)}
  <div class="kpis">${M.map(m => `<div class="kpi" style="--c:${m.color}"><span class="l"><i></i>${m.label}</span><span class="v">${m.f(A[m.k])}</span><span>${delta(A[m.k], B[m.k], m.kind)}${vsTxt(m.f, B[m.k])}</span></div>`).join('')}</div>
  <div class="panel"><div class="row" style="justify-content:space-between;margin-bottom:8px"><h2 style="margin:0">Daily clicks and impressions</h2><div class="row">${noteBtn('*')}${updToggle()}${expMenu('dash')}</div>${sp.has ? `<span class="muted" style="font-size:13px">Dashed: ${esc(fmtRange(sp.pstart, sp.pend))}</span>` : ''}</div><div class="chartbox" id="dchart"></div></div>
  ${recent.length ? `<div class="panel" style="margin-top:16px"><div class="row" style="justify-content:space-between"><h2 style="margin:0">Unusual days, last 2 weeks of data</h2><span class="muted" style="font-size:13px">Compared with the same weekday in the 4 weeks before</span></div>
    <div class="bars" style="margin-top:8px">${recent.map(a => `<button class="br anr" data-a="anomGo" data-u="${esc(a.site)}" data-d="${a.date}"><span class="nm">${avatar(a.site)}<span>${esc(siteLabel(a.site))}</span></span>
      <span class="muted">${esc(a.n > 1 ? anomWhen(a) : longDate(a.date))}${a.fresh ? ' · <span title="Google may still be adding data for this day">data not final</span>' : ''}</span>
      <span class="val"><span class="d ${a.dir}">${a.dir === 'up' ? '▲' : '▼'} ${Math.abs(a.ch * 100).toFixed(0)}%</span> <span class="muted" style="font-size:13px">${fmt.int(a.act)} / ~${fmt.int(a.exp)}</span></span></button>`).join('')}</div></div>` : ''}
  ${sp.has ? `<div class="two">
    <div class="panel"><h2>Biggest gains</h2><div class="bars">${gains.map(row).join('') || '<p class="muted">No site grew this period.</p>'}</div></div>
    <div class="panel"><h2>Biggest drops</h2><div class="bars">${drops.map(row).join('') || '<p class="muted">No site dropped this period.</p>'}</div></div>
  </div>` : ''}
  <div class="panel" style="margin-top:16px"><h2>Clicks by tag</h2><div class="bars">${tagRows.map(([t, o]) => `<button class="br" style="background:none;border-left:0;border-right:0;border-top:0;width:100%;cursor:pointer;text-align:left" data-a="tag" data-t="${t === 'Untagged' ? '' : esc(t)}">
    <span class="nm">${tagHtml(t)}<span class="muted" style="font-weight:600">${o.n} site${o.n === 1 ? '' : 's'}</span></span>
    <span class="track"><i style="left:0;width:${o.c / tmax * 100}%;background:hsl(${hue(t)} 60% 50%)"></i></span>
    <span class="val"><b>${fmt.compact(o.c)}</b> ${delta(o.c, o.p, 'rel')}</span></button>`).join('')}</div></div>`;
}

function card(s, alerted) {
  const u = s.siteUrl, x = st(u), tags = tagsOf(u);
  const met = m => `<div class="met" style="--c:${m.color}"><div class="l"><i></i>${m.short}</div><div class="v">${m.f(x.cur[m.k])}</div>${delta(x.cur[m.k], x.prev[m.k], m.kind)}</div>`;
  return `<article class="card${alerted.has(u) ? ' drop' : ''}">
    <div class="ch">${avatar(u)}<a class="dom" href="#site-${slug(u)}" title="${esc(u)}">${esc(siteLabel(u))}</a>
      <button class="pin${S.pins.has(u) ? ' on' : ''}" data-a="pin" data-u="${esc(u)}" aria-label="Pin to top" title="Pin to top">${STAR}</button></div>
    <div class="tags">${tags.map(tagHtml).join('')}<button class="addtag" data-a="edittags" data-u="${esc(u)}">${tags.length ? 'Edit' : '+ tag'}</button></div>
    ${x ? `<div class="mets">${M.map(met).join('')}</div>
    <a href="#site-${slug(u)}" aria-label="Open ${esc(siteLabel(u))}">${spark([{ values: seriesOf(x.days, 'impressions'), color: 'var(--impr)' }, { values: seriesOf(x.days, 'clicks'), color: 'var(--clicks)', fill: true }])}</a>`
      : '<p class="muted" style="margin:0 0 14px">Loading…</p>'}
  </article>`;
}

function sitesTable(list) {
  const has = span().has;
  const th = (k, l) => `<th data-a="sort" data-k="${k}" class="${S.sort.key === k ? 's' : ''}">${l}${S.sort.key === k ? (S.sort.dir < 0 ? ' ↓' : ' ↑') : ''}</th>`;
  return `<div class="panel scroll" style="padding:4px 8px"><table class="t"><thead><tr>${th('name', 'Site')}<th>Tags</th>${th('clicks', 'Clicks')}${th('pclicks', 'Δ')}${th('impressions', 'Impr.')}<th>Δ</th>${th('ctr', 'CTR')}${th('position', 'Pos.')}<th>Δ</th><th>Trend</th></tr></thead><tbody>${list.map(s => {
    const u = s.siteUrl, x = st(u);
    return `<tr><td><a class="nm" href="#site-${slug(u)}">${avatar(u)}${esc(siteLabel(u))}${S.pins.has(u) ? ' <span style="color:var(--accent)">★</span>' : ''}</a></td>
      <td><div class="tags">${tagsOf(u).map(tagHtml).join('')}<button class="addtag" data-a="edittags" data-u="${esc(u)}">${tagsOf(u).length ? 'Edit' : '+'}</button></div></td>
      ${x ? `<td><b>${fmt.int(x.cur.clicks)}</b></td><td>${delta(x.cur.clicks, x.prev.clicks, 'rel')}</td><td>${fmt.int(x.cur.impressions)}</td><td>${delta(x.cur.impressions, x.prev.impressions, 'rel')}</td>
      <td>${fmt.ctr(x.cur.ctr)}</td><td>${fmt.pos(x.cur.position)}</td><td>${delta(x.cur.position, x.prev.position, 'pos')}</td>
      <td class="sp">${spark([{ values: seriesOf(x.days, 'clicks'), color: 'var(--clicks)', fill: true }], 130, 30)}</td>` : '<td colspan="8" class="muted">Loading…</td>'}</tr>`;
  }).join('')}</tbody></table></div>`;
}

function vSites() {
  if (!S.sites.length) return waiting('Sites');
  const list = sorted(filtered(true)), alerted = new Set(alertsList().map(a => a.s.siteUrl));
  return `<div class="head"><div><h1>Sites</h1><p class="sub">${t(`${list.length} of ${S.sites.length}`, `${list.length} из ${S.sites.length}`, `${list.length} з ${S.sites.length}`)} · ${esc(rangeLabel())}</p></div></div>
  <div class="toolbar">
    <input type="search" id="q" class="search" data-i="q" placeholder="Search domain or tag" value="${esc(S.q)}" aria-label="Search sites">
    <select id="sortSel" data-c="sortSel" aria-label="Sort">${SORTS.map(([k, l]) => `<option value="${k}" ${S.sort.key === k ? 'selected' : ''}>Sort: ${l}</option>`).join('')}</select>
    <div class="seg"><button class="${S.layout === 'cards' ? 'on' : ''}" data-a="layout" data-v="cards">Cards</button><button class="${S.layout === 'table' ? 'on' : ''}" data-a="layout" data-v="table">Table</button></div>
    ${expBtns('sites')}
  </div>
  ${tagChips(S.sites)}
  <div id="list">${!list.length ? '<div class="empty panel">No sites match these filters.</div>' : S.layout === 'cards' ? `<div class="cards">${list.map(s => card(s, alerted)).join('')}</div>` : sitesTable(list)}</div>`;
}

const bdCache = new Map();
// Up to 5,000 rows a period: enough for page groups, new and lost queries and the brand split.
function loadBd(u, dim) {
  const { start, end, pstart, pend, has, key: sk } = span();
  const key = [P.id, u, dim, sk].join('|');
  if (bdCache.has(key)) return bdCache.get(key);
  const lim = dim === 'query' || dim === 'page' ? 5000 : 1000;
  const p = Promise.all([P.breakdown(u, dim, start, end, S.filt, lim), has ? P.breakdown(u, dim, pstart, pend, S.filt, lim) : null]).then(([cur, prev]) => {
    if (!prev) return cur.map(r => ({ ...r, pc: undefined, pp: undefined, pi: undefined }));
    const pm = new Map(prev.map(r => [r.key, r])), seen = new Set();
    const rows = cur.map(r => { seen.add(r.key); const q = pm.get(r.key); return { ...r, pc: q ? q.c : null, pp: q ? q.p : null, pi: q ? q.i : null }; });
    for (const q of prev) if (!seen.has(q.key) && (q.c > 0 || q.i >= 10)) rows.push({ key: q.key, c: 0, i: 0, ctr: 0, p: 0, pc: q.c, pp: q.p, pi: q.i, lost: true });
    return rows;
  });
  bdCache.set(key, p);
  p.catch(() => bdCache.delete(key));
  return p;
}
function bdVisible() {
  const D = S.detail, m = matcher(D.q);
  const name = r => D.dim === 'country' ? cName(r.key) : String(r.key);
  const val = r => D.sort.key === 'dc' ? r.c - (r.pc ?? 0) : D.sort.key === 'dp' ? (r.p && r.pp ? r.p - r.pp : 0) : D.sort.key === 'k' ? name(r) : r[D.sort.key] ?? -1;
  // Hidden rows (lost queries) only show in the tabs that are about them.
  return (D.rows || []).filter(r => (m(name(r)) || (D.dim === 'gaps' && r.qs.some(q => m(q.q)))) && !(r.lost && D.dim !== 'newlost' && D.dim !== 'query' && D.dim !== 'page'))
    .sort((a, b) => { const va = val(a), vb = val(b); return typeof va === 'string' ? D.sort.dir * va.localeCompare(vb) : D.sort.dir * (va - vb); });
}
const watched = (u, q) => S.watch.some(w => w.site === u && w.q === q);
const starBtn = (u, q) => `<button class="star${watched(u, q) ? ' on' : ''}" data-a="watch" data-u="${esc(u)}" data-q="${esc(q)}" title="${watched(u, q) ? 'Stop tracking' : 'Track this query'}" aria-label="${watched(u, q) ? 'Stop tracking' : 'Track this query'}">${STAR}</button>`;
// Redraws the table under the tabs, and the world map on the Countries tab.
let mapCleanup = null;
function paintBd() {
  const el = $('bd'), D = S.detail;
  if (!el) return;
  el.innerHTML = isIns(D.dim) ? insHtml(D.dim) : bdHtml(D.site);
  mapCleanup?.(); mapCleanup = null;
  if (D.dim === 'country' && D.rows && $('mapbox')) {
    const rows = D.rows.filter(r => !r.lost), mode = D.map === 'change' && !span().has ? 'clicks' : D.map;
    import('./map.js?v=202612301415').then(m => { if ($('mapbox') && S.detail.dim === 'country') mapCleanup = m.drawMap($('mapbox'), rows, { mode, name: cName, tr }); })
      .catch(() => { const b = $('mapbox'); if (b) b.innerHTML = '<p class="muted">Map could not load.</p>'; });
  }
}
function bdHtml(u) {
  const D = S.detail;
  if (!D.rows) return '<p class="muted">Loading…</p>';
  const list = bdVisible(), shown = list.slice(0, 300), dimL = DIMS.find(d => d[0] === D.dim)[1];
  const has = span().has;
  const th = (k, l) => `<th data-a="dsort" data-k="${k}" class="${D.sort.key === k ? 's' : ''}">${l}${D.sort.key === k ? (D.sort.dir < 0 ? ' ↓' : ' ↑') : ''}</th>`;
  const keyCell = r => {
    const k = D.dim === 'page' ? `<a href="${esc(r.key)}" target="_blank" rel="noopener">${esc(r.key.replace(/^https?:\/\/[^/]+/, '') || '/')}</a>`
      : D.dim === 'country' ? esc(cName(r.key)) : D.dim === 'device' ? esc(r.key[0] + r.key.slice(1).toLowerCase()) : esc(r.key);
    return (D.dim === 'query' ? starBtn(u, r.key) : '') + k + (r.lost ? '<span class="nb lost">lost</span>' : r.pc === null ? '<span class="nb">new</span>' : '');
  };
  const map = D.dim === 'country' ? `<div class="row" style="justify-content:space-between;margin:2px 0 8px"><div class="seg sm">${[['clicks', 'Clicks'], ['impressions', 'Impressions'], ...(has ? [['change', 'Click change']] : [])].map(([k, l]) => `<button class="${D.map === k ? 'on' : ''}" data-a="mapMode" data-k="${k}">${l}</button>`).join('')}</div><span class="muted" style="font-size:13px">Hover a country for numbers</span></div><div id="mapbox" class="mapbox"></div>` : '';
  return `${map}<div class="scroll"><table class="t"><thead><tr>${th('k', dimL.replace(/s$/, '').replace(/ie$/, 'y'))}${th('c', 'Clicks')}${has ? th('dc', 'Δ clicks') : ''}${th('i', 'Impr.')}${th('ctr', 'CTR')}${th('p', 'Position')}${has ? th('dp', 'Δ pos.') : ''}</tr></thead>
  <tbody>${shown.map(r => {
    const dc = r.c - (r.pc ?? 0);
    return `<tr><td class="k">${keyCell(r)}</td><td><b>${fmt.int(r.c)}</b></td>${!has ? '' : `<td>${r.pc === undefined ? '<span class="d flat">—</span>' : `<span class="d ${dc > 0 ? 'up' : dc < 0 ? 'down' : 'flat'}">${dc > 0 ? '+' : dc < 0 ? '−' : '±'}${fmt.int(Math.abs(dc))}</span>`}</td>`}
      <td>${fmt.int(r.i)}</td><td>${fmt.ctr(r.ctr)}</td><td>${fmt.pos(r.p)}</td>${has ? `<td>${delta(r.p, r.pp, 'pos')}</td>` : ''}</tr>`;
  }).join('') || `<tr><td colspan="${has ? 7 : 5}" class="muted">Nothing matches.</td></tr>`}</tbody></table></div>
  <div class="foot">Showing ${shown.length} of ${list.length} rows${list.length > shown.length ? ' · export for the rest' : ''}</div>`;
}

// ---------- insights ----------
// Typical organic CTR by position (rough industry average). Used only to flag outliers.
const CTR_AT = [0, 0.28, 0.16, 0.11, 0.08, 0.065, 0.05, 0.04, 0.032, 0.027, 0.023];
const expCtr = p => p <= 1 ? CTR_AT[1] : p <= 10 ? CTR_AT[Math.floor(p)] + (CTR_AT[Math.ceil(p)] - CTR_AT[Math.floor(p)]) * (p - Math.floor(p)) : Math.max(0.004, 0.023 * 0.85 ** (p - 10));
const insCache = new Map();
function loadIns(u, kind) {
  const sp = span(), key = [P.id, u, kind, sp.key].join('|');
  if (insCache.has(key)) return insCache.get(key);
  const run = async () => {
    if (kind === 'opp' || kind === 'lowctr') {
      const rows = (await loadBd(u, 'query')).filter(r => !r.lost && r.i > 0);
      const minI = Math.max(20, Math.round(Math.max(...rows.map(r => r.i), 0) * 0.002));
      if (kind === 'opp') return rows.filter(r => r.p >= 4 && r.p <= 20 && r.i >= minI)
        .map(r => ({ key: r.key, p: r.p, i: r.i, c: r.c, ctr: r.ctr, gain: Math.max(0, Math.round(r.i * expCtr(3) - r.c)) }));
      return rows.filter(r => r.p <= 10 && r.i >= minI * 2).map(r => { const e = expCtr(r.p); return { key: r.key, p: r.p, i: r.i, c: r.c, ctr: r.ctr, exp: e, miss: Math.round(r.i * e - r.c) }; })
        .filter(r => r.ctr < r.exp * 0.5 && r.miss > 0);
    }
    if (kind === 'newlost') {
      if (!sp.has) return [];
      const rows = await loadBd(u, 'query');
      return rows.filter(r => r.lost || r.pc === null).map(r => ({ key: r.key, st: r.lost ? 'lost' : 'new', c: r.c, pc: r.pc ?? 0, i: r.i, pi: r.pi ?? 0, p: r.lost ? r.pp : r.p, vol: Math.max(r.i, r.pi ?? 0) }));
    }
    if (kind === 'groups') return groupRows(await loadBd(u, 'page'));
    if (kind === 'ai') {
      if (!aiOk()) return [];
      const a = aiClamp(sp.start), b = sp.end;
      if (b < AI_START) return [];
      const [cur, prev, pages] = await Promise.all([P.aiBreakdown(u, 'page', a, b, S.filt),
        sp.has && sp.pend >= AI_START ? P.aiBreakdown(u, 'page', aiClamp(sp.pstart), sp.pend, S.filt) : null, loadBd(u, 'page')]);
      const pm = new Map((prev || []).map(r => [r.key, r])), all = new Map(pages.map(r => [r.key, r]));
      return cur.map(r => ({ key: r.key, c: r.c, i: r.i, ctr: r.ctr, pc: prev ? (pm.get(r.key)?.c ?? 0) : undefined, pi: prev ? (pm.get(r.key)?.i ?? 0) : undefined,
        sh: all.get(r.key)?.i ? Math.min(1, r.i / all.get(r.key).i) : null }));
    }
    if (kind === 'snip') {
      // Pages in the top 10 whose CTR is well under the usual CTR for their queries' positions.
      const [pages, pairs] = await Promise.all([loadBd(u, 'page'), P.pairs(u, sp.start, sp.end, S.filt)]);
      const byP = new Map();
      for (const x of pairs) { const g = byP.get(x.page) || []; g.push(x); byP.set(x.page, g); }
      const rows = pages.filter(r => !r.lost && r.i > 0 && r.p <= 10);
      const minI = Math.max(20, Math.round(Math.max(0, ...rows.map(r => r.i)) * 0.002));
      return rows.filter(r => r.i >= minI).map(r => {
        const qs = (byP.get(r.key) || []).sort((a, b) => b.i - a.i);
        // Expected clicks from each query's own position; the rest of the page's impressions use the page position.
        const qi = qs.reduce((a, q) => a + q.i, 0), expC = qs.reduce((a, q) => a + q.i * expCtr(q.p), 0) + Math.max(0, r.i - qi) * expCtr(r.p);
        const exp = expC / r.i;
        return { key: r.key, p: r.p, i: r.i, c: r.c, ctr: r.ctr, exp, miss: Math.round(expC - r.c), qs: qs.slice(0, 5) };
      }).filter(r => r.ctr < r.exp * 0.6 && r.miss >= 5);
    }
    if (kind === 'gaps') {
      // Pages are judged on everything they show for, so page and query filters apply only to the result.
      const all = { ...S.filt, page: '', query: '' }, re = brandRe(u);
      const [pairs, qs, pages] = await Promise.all([P.pairs(u, sp.start, sp.end, all, 50000), loadBd(u, 'query'), loadBd(u, 'page')]);
      return findGaps(pairs, { pages: pages.map(r => r.key), totals: new Map(qs.filter(r => !r.lost).map(r => [r.key, r])), isBrand: q => !!re && re.test(q),
        keepQuery: matcher(S.filt.query), keepPage: matcher(S.filt.page), ctr: expCtr, minImpr: 20 });
    }
    if (kind === 'cannib') {
      const pairs = await P.pairs(u, sp.start, sp.end, S.filt), byQ = new Map();
      for (const x of pairs) { const g = byQ.get(x.q) || []; g.push(x); byQ.set(x.q, g); }
      const out = [];
      for (const [q, g] of byQ) {
        const ti = g.reduce((a, x) => a + x.i, 0), tc = g.reduce((a, x) => a + x.c, 0);
        const real = g.filter(x => x.i >= ti * 0.1).sort((a, b) => b.i - a.i);
        if (real.length >= 2 && ti >= 20) out.push({ key: q, n: real.length, c: tc, i: ti, pages: real });
      }
      return out;
    }
    if (kind === 'decay') {
      const L = latest(), wk = k => [addDays(L, -(7 * (4 - k)) + 1), addDays(L, -(7 * (3 - k)))];
      const weeks = await Promise.all([0, 1, 2, 3].map(k => P.breakdown(u, 'page', ...wk(k), S.filt)));
      const maps = weeks.map(w => new Map(w.map(r => [r.key, r.c])));
      const out = [];
      for (const page of maps[0].keys()) {
        const w = maps.map(m => m.get(page) || 0);
        if (w[0] < 10) continue;
        const steady = w[1] <= w[0] * 1.05 && w[2] <= w[1] * 1.05 && w[3] <= w[2] * 1.05;
        if (steady && w[3] <= w[0] * 0.7) out.push({ key: page, w, c1: w[0], c4: w[3], lostc: w[0] - w[3], ch: (w[3] - w[0]) / w[0] });
      }
      return out;
    }
    return [];
  };
  const p = run();
  insCache.set(key, p);
  p.catch(() => insCache.delete(key));
  return p;
}
const dcF = (v, r) => r.pc === undefined ? '<span class="d flat">—</span>' : `<span class="d ${v > 0 ? 'up' : v < 0 ? 'down' : 'flat'}">${v > 0 ? '+' : v < 0 ? '−' : '±'}${fmt.int(Math.abs(v))}</span>`;
const INS_SPEC = {
  newlost: { sort: 'vol', needCmp: true, hint: 'Queries that appear in only one of the two periods, among the top 5,000 Google returns. Rare queries come and go, so look at the ones with real volume.',
    cols: [['k', 'Query'], ['st', 'Status', v => `<span class="nb${v === 'lost' ? ' lost' : ''}">${v}</span>`], ['i', 'Impr.', fmt.int], ['pi', 'Impr. before', fmt.int], ['c', 'Clicks', fmt.int], ['pc', 'Clicks before', fmt.int], ['p', 'Position', fmt.pos]] },
  groups: { sort: 'c', hint: () => S.groups.length ? 'Pages are grouped by your rules, first match wins. Groups apply to every site.' : 'No groups yet, so pages are grouped by their first folder. Add your own rules to group by section.',
    extra: () => '<button class="ghost sm" data-a="groupsEdit">Edit groups</button>',
    cols: [['k', 'Group'], ['n', 'Pages', fmt.int], ['c', 'Clicks', fmt.int], ['dc', 'Δ clicks', dcF], ['share', 'Share of clicks'], ['i', 'Impr.', fmt.int], ['ctr', 'CTR', fmt.ctr], ['p', 'Position', fmt.pos], ['dp', 'Δ pos.', (v, r) => delta(r.p, r.pp, 'pos')], ['act', '']] },
  opp: { sort: 'gain', hint: 'Queries at positions 4–20 with enough impressions. “Extra clicks” is roughly what reaching position 3 would add.',
    cols: [['k', 'Query'], ['p', 'Position', fmt.pos], ['i', 'Impr.', fmt.int], ['c', 'Clicks', fmt.int], ['ctr', 'CTR', fmt.ctr], ['gain', 'Extra clicks', v => '+' + fmt.int(v)]] },
  lowctr: { sort: 'miss', hint: 'Queries in the top 10 whose CTR is under half of what is typical for their position. Often a title or snippet problem.',
    cols: [['k', 'Query'], ['p', 'Position', fmt.pos], ['i', 'Impr.', fmt.int], ['ctr', 'CTR', fmt.ctr], ['exp', 'Typical CTR', fmt.ctr], ['miss', 'Missed clicks', v => '≈' + fmt.int(v)]] },
  ai: { sort: 'i', hint: () => aiOk() ? 'Pages shown in AI Overviews and AI Mode. Google reports these since 18 May 2026, without queries or positions. They are already part of the normal totals; the share is the part of the page’s impressions that came from AI.' : 'Google reports AI data only for the Web and Discover search types. Change the search type in Filters.',
    extra: () => '<a class="ghost sm" href="#ai">All sites</a>',
    cols: [['k', 'Page'], ['c', 'AI clicks', fmt.int], ['dc', 'Δ clicks', dcF], ['i', 'AI impr.', fmt.int], ['di', 'Δ impr.', (v, r) => delta(r.i, r.pi, 'rel')], ['ctr', 'AI CTR', fmt.ctr], ['sh', 'Share of impr.', v => v == null ? '—' : fmt.ctr(v)]] },
  snip: { sort: 'miss', hint: 'Pages in the top 10 that get far fewer clicks than usual for their positions, with the queries they show for. Rewrite the title and description for those queries; check if a rich result or an AI answer takes the clicks.',
    cols: [['k', 'Page'], ['p', 'Position', fmt.pos], ['i', 'Impr.', fmt.int], ['c', 'Clicks', fmt.int], ['ctr', 'CTR', fmt.ctr], ['exp', 'Typical CTR', fmt.ctr], ['miss', 'Missed clicks', v => '≈' + fmt.int(v)]] },
  gaps: { sort: 'gain', hint: 'Topics where the site shows in Google but not on the first page, and no page answers them well. Judged by page URLs and the queries each page shows for, without reading the pages, so check before you write. “Extra clicks” is roughly what position 5 would add.',
    extra: () => brandRe(S.detail.site) ? '' : '<span class="muted hint">Add brand words above to leave brand queries out.</span>',
    cols: [['k', 'Topic'], ['st', 'What to do', v => `<span class="nb gap ${v}">${GAP_DO[v]}</span>`], ['n', 'Queries', fmt.int], ['i', 'Impr.', fmt.int], ['c', 'Clicks', fmt.int], ['p', 'Position', fmt.pos], ['gain', 'Extra clicks', v => '+' + fmt.int(v)]] },
  cannib: { sort: 'i', hint: 'Queries where two or more pages of this site each get at least 10% of the impressions.',
    cols: [['k', 'Query'], ['n', 'Pages', fmt.int], ['i', 'Impr.', fmt.int], ['c', 'Clicks', fmt.int]] },
  decay: { sort: 'lostc', hint: 'Pages whose clicks fell week after week for the last 4 weeks of data, by at least 30%.',
    cols: [['k', 'Page'], ['w', '4 weeks'], ['c1', 'First week', fmt.int], ['c4', 'Last week', fmt.int], ['ch', 'Change', v => `<span class="d down">−${Math.abs(v * 100).toFixed(0)}%</span>`]] },
};
const GAP_DO = { new: 'Create a page', wrong: 'Promote the right page', weak: 'Rework the page' };
function gapSub(r) {
  const a = url => `<a href="${esc(url)}" target="_blank" rel="noopener">${pagePath(url)}</a>`;
  const why = r.st === 'weak' ? `${t('The page is on topic but ranks past 20:', 'Страница по теме есть, но она дальше 20-го места:', 'Сторінка за темою є, але вона далі 20-го місця:')} ${a(r.page)}`
    : r.st === 'wrong' ? `${t('Google shows', 'Google показывает', 'Google показує')} ${a(r.page)}, ${t('but this page fits better:', 'но лучше подходит', 'але краще підходить')} ${a(r.alt)}`
    : r.home ? t('Google shows the home page, no page on this topic was found', 'Google показывает главную, отдельной страницы не нашлось', 'Google показує головну, окремої сторінки не знайшлося')
    : `${t('Google shows a page about something else:', 'Google показывает страницу о другом:', 'Google показує сторінку про інше:')} ${a(r.page)}`;
  const more = r.qs.length - 6;
  return `<div class="gapw muted">${why}</div>${r.qs.length > 1 ? `<div class="pl">${r.qs.slice(1, 6).map(q => `<div><span>${starBtn(S.detail.site, q.q)}${esc(q.q)}</span><span class="muted">${fmt.int(q.i)} ${t('impr.', 'показов', 'показів')} · ${t('pos.', 'поз.', 'поз.')} ${fmt.pos(q.p)}</span></div>`).join('')}${more > 0 ? `<div class="muted">${t(`and ${more} more in the export`, `и ещё ${more} в экспорте`, `і ще ${more} в експорті`)}</div>` : ''}</div>` : ''}`;
}
const pagePath = k => esc(String(k).replace(/^https?:\/\/[^/]+/, '') || '/');
function insHtml(kind) {
  const D = S.detail, spec = INS_SPEC[kind], hint = typeof spec.hint === 'function' ? spec.hint() : spec.hint;
  if (spec.needCmp && !span().has) return `<p class="muted hint">${hint}</p><div class="empty">This tab compares two periods. Pick a comparison in the date menu. <button class="btn" data-a="dp">Choose comparison</button></div>`;
  if (!D.rows) return '<p class="muted">Loading…</p>';
  const list = bdVisible(), shown = list.slice(0, 300);
  const th = (k, l) => `<th data-a="dsort" data-k="${k}" class="${D.sort.key === k ? 's' : ''}">${l}${D.sort.key === k ? (D.sort.dir < 0 ? ' ↓' : ' ↑') : ''}</th>`;
  const cell = (r, [k, , f]) => {
    if (k === 'k') {
      const main = kind === 'decay' || kind === 'snip' || kind === 'ai' ? `<a href="${esc(r.key)}" target="_blank" rel="noopener">${pagePath(r.key)}</a>`
        : kind === 'groups' ? `<b>${esc(r.key)}</b><div class="pl muted">${esc(r.rule || '')}</div>` : (kind === 'cannib' ? '' : starBtn(D.site, r.key)) + esc(r.key);
      const sub = kind === 'gaps' ? gapSub(r) : kind === 'snip' ? `<div class="pl">${r.qs.map(q => `<div><span>${starBtn(D.site, q.q)}${esc(q.q)}</span><span class="muted">${fmt.int(q.i)} ${t('impr.', 'показов', 'показів')} · ${t('pos.', 'поз.', 'поз.')} ${fmt.pos(q.p)} · CTR ${fmt.ctr(q.i ? q.c / q.i : 0)}</span></div>`).join('') || `<div class="muted">${t('Google hides the queries for this page.', 'Google скрывает запросы для этой страницы.', 'Google приховує запити для цієї сторінки.')}</div>`}</div>` : kind === 'cannib' ? `<div class="pl">${r.pages.map(x => `<div><a href="${esc(x.page)}" target="_blank" rel="noopener">${pagePath(x.page)}</a><span class="muted">${fmt.int(x.i)} ${t('impr.', 'показов', 'показів')} · ${t('pos.', 'поз.', 'поз.')} ${fmt.pos(x.p)}</span></div>`).join('')}</div>` : '';
      return `<td class="k">${main}${sub}</td>`;
    }
    if (k === 'w') return `<td class="sp">${spark([{ values: r.w, color: 'var(--down)', fill: true }], 110, 28)}</td>`;
    if (k === 'share') return `<td><span class="track mini"><i style="left:0;width:${(r.share * 100).toFixed(1)}%;background:var(--clicks)"></i></span> <span class="muted">${(r.share * 100).toFixed(0)}%</span></td>`;
    if (k === 'act') return `<td>${r.api ? `<button class="ghost sm" data-a="groupChart" data-n="${esc(r.key)}">Chart</button>` : ''}</td>`;
    if (k === 'dc') return `<td>${f(r.c - (r.pc ?? 0), r)}</td>`;
    return `<td>${f ? f(r[k], r) : esc(r[k])}</td>`;
  };
  const cols = spec.cols.filter(([k]) => span().has || !['dc', 'dp', 'di'].includes(k));
  return `<div class="row hintr"><p class="muted hint">${hint}</p>${spec.extra ? spec.extra() : ''}</div><div class="scroll"><table class="t"><thead><tr>${cols.map(([k, l]) => k === 'w' || k === 'act' || k === 'share' ? `<th>${l}</th>` : th(k, l)).join('')}</tr></thead>
  <tbody>${shown.map(r => `<tr>${cols.map(c => cell(r, c)).join('')}</tr>`).join('') || `<tr><td colspan="${cols.length}" class="muted">${kind === 'groups' || kind === 'newlost' ? 'Nothing found for this period.' : 'Nothing found for this period. That is good news.'}</td></tr>`}</tbody></table></div>
  <div class="foot">Showing ${shown.length} of ${list.length} rows${list.length > shown.length ? ' · export for the rest' : ''}</div>`;
}

// ---------- page groups ----------
const pathOf = url => String(url).replace(/^https?:\/\/[^/]+/, '') || '/';
// A rule is matched against the page path. For the API filter, a regex anchored with ^ gets the host in front.
function apiPageRule(rule) {
  const r = String(rule).trim(), m = /^(!?)\s*\/(.+)\/[a-z]*$/.exec(r);
  if (!m) return r;
  return `${m[1]}/${m[2].startsWith('^') ? '^https?://[^/]+' + m[2].slice(1) : m[2]}/`;
}
function groupRows(rows) {
  const cur = rows.filter(r => !r.lost || r.pc), list = [];
  const auto = !S.groups.length;
  let rules;
  if (auto) {
    const by = new Map();
    for (const r of cur) { const seg = pathOf(r.key).split('/')[1] || ''; by.set(seg, (by.get(seg) || 0) + r.c + (r.pc || 0)); }
    const top = [...by].filter(([k]) => k).sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k]) => k);
    rules = [{ name: '/', rule: '/^\\/$/', m: p => p === '/' }, ...top.map(k => ({ name: `/${k}/`, rule: `/^\\/${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\//`, m: p => p.split('/')[1] === k }))];
  } else rules = S.groups.map(g => ({ ...g, m: matcher(g.rule) }));
  const acc = rules.map(g => ({ key: g.name, rule: g.rule, api: apiPageRule(g.rule), n: 0, c: 0, i: 0, pw: 0, pc: 0, pi: 0, ppw: 0 }));
  const other = { key: tr('Other pages'), rule: '', api: '', n: 0, c: 0, i: 0, pw: 0, pc: 0, pi: 0, ppw: 0 };
  for (const r of cur) {
    const p = pathOf(r.key), k = rules.findIndex(g => g.m(p)), g = k < 0 ? other : acc[k];
    if (!r.lost) g.n++;
    g.c += r.c; g.i += r.i; g.pw += r.p * r.i;
    g.pc += r.pc || 0; g.pi += r.pi || 0; g.ppw += (r.pp || 0) * (r.pi || 0);
  }
  const has = span().has, all = [...acc, other].filter(g => g.n || g.pc), tot = all.reduce((a, g) => a + g.c, 0) || 1;
  for (const g of all) list.push({ key: g.key, rule: g.rule, api: g.api, n: g.n, c: g.c, i: g.i, ctr: g.i ? g.c / g.i : 0, p: g.i ? g.pw / g.i : 0,
    pc: has ? g.pc : undefined, pp: has && g.pi ? g.ppw / g.pi : null, share: g.c / tot });
  return list;
}
function openGroups() { S.dlgGroups = S.groups.length ? S.groups.map(g => ({ ...g })) : [{ name: '', rule: '' }]; drawGroups(); $('dlg').hidden = false; }
function drawGroups() {
  const G = S.dlgGroups;
  $('dlgBody').innerHTML = `<h2>Page groups</h2><p class="muted" style="margin:0 0 12px;font-size:14px">Each rule is matched against the page path, like <code>/blog/post-1/</code>. Plain text matches anywhere in the path, <code>/^\\/blog\\//</code> is a regular expression, and <code>!</code> in front means “does not match”. The first matching group wins.</p>
    <form id="groupForm" class="groupf">${G.map((g, k) => `<div class="row"><input type="text" name="gn" value="${esc(g.name)}" placeholder="Group name, e.g. Blog" aria-label="Group name"><input type="text" name="gr" value="${esc(g.rule)}" placeholder="/blog/ or /^\\/(blog|news)\\//" aria-label="Rule" spellcheck="false"><button type="button" class="ghost icon" data-a="groupDel" data-n="${k}" aria-label="Delete group">×</button></div>`).join('')}
    <div class="row" style="justify-content:space-between;margin-top:12px"><button type="button" class="ghost" data-a="groupAdd">+ Add group</button>
      <span class="row"><button type="button" class="ghost" data-a="groupAuto">Use folders instead</button><button class="btn">Save</button></span></div></form>`;
}
function readGroups() {
  const f = $('groupForm'), n = [...f.querySelectorAll('[name=gn]')].map(x => x.value.trim()), r = [...f.querySelectorAll('[name=gr]')].map(x => x.value.trim());
  S.dlgGroups = n.map((name, k) => ({ name, rule: r[k] }));
}
function saveGroupDlg() {
  readGroups();
  const bad = S.dlgGroups.find(g => g.rule && regexError(g.rule));
  if (bad) return toast(`Rule for “${bad.name || bad.rule}” is not a valid regular expression`);
  S.groups = S.dlgGroups.filter(g => g.name && g.rule).slice(0, 40);
  saveGroups(); $('dlg').hidden = true; insCache.clear(); S.detail.rows = null; render();
}

// ---------- brand split ----------
function brandRe(u) {
  const raw = brandWords(u).trim();
  if (!raw) return null;
  try {
    if (raw.startsWith('/')) return new RegExp(raw.replace(/^\/|\/[a-z]*$/g, ''), 'i');
    return new RegExp(raw.split(',').map(w => w.trim()).filter(Boolean).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'i');
  } catch { return null; }
}
function brandHtml(u, rows) {
  const re = brandRe(u), input = `<input type="text" class="brandin" data-c="brand" data-u="${esc(u)}" value="${esc(brandWords(u))}" placeholder="brand, brand name or /regex/" aria-label="Brand words">`;
  if (!re) return `<div class="row"><b>Brand vs non-brand</b>${input}<span class="muted">Add brand words, separated by commas, to split clicks.</span></div>`;
  if (!rows) return `<div class="row"><b>Brand vs non-brand</b>${input}<span class="muted">Loading…</span></div>`;
  const sum = (f, k) => rows.filter(f).reduce((a, r) => a + (r[k] || 0), 0);
  const isB = r => re.test(String(r.key)), has = span().has;
  const bc = sum(isB, 'c'), nc = sum(r => !isB(r), 'c'), bp = sum(isB, 'pc'), np = sum(r => !isB(r), 'pc'), tot = bc + nc || 1;
  return `<div class="row"><b>Brand vs non-brand</b>${input}</div>
    <div class="split"><i style="width:${bc / tot * 100}%"></i></div>
    <div class="row splitl"><span><span class="dot b"></span>Brand <b>${fmt.int(bc)}</b> (${(bc / tot * 100).toFixed(0)}%) ${has ? delta(bc, bp, 'rel') : ''}</span>
    <span><span class="dot n"></span>Non-brand <b>${fmt.int(nc)}</b> (${(nc / tot * 100).toFixed(0)}%) ${has ? delta(nc, np, 'rel') : ''}</span>
    <span class="muted">From the query table. Google hides rare queries, so totals are lower than in the chart.</span></div>`;
}

// ---------- unusual days ----------
// A day is unusual when it differs from the same weekday in the previous four weeks (median)
// by at least 35% and by much more than those weeks differ among themselves.
const median = a => { const b = [...a].sort((x, y) => x - y), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
function anomaliesOf(u, a, b) {
  const m = S.data.get(u);
  if (!m) return [];
  const out = [], L = latest();
  for (const d of range(a, b)) {
    const v = m[d];
    if (!v) continue;
    for (const [k, idx, minV] of [['clicks', 0, 10], ['impressions', 1, 100]]) {
      const ref = [7, 14, 21, 28].map(n => m[addDays(d, -n)]).filter(Boolean).map(x => x[idx]);
      if (ref.length < 3) continue;
      const exp = median(ref), act = v[idx], mad = median(ref.map(x => Math.abs(x - exp)));
      if (Math.max(exp, act) < minV) continue;
      const diff = act - exp, ch = exp ? diff / exp : 1;
      if (Math.abs(ch) >= 0.35 && Math.abs(diff) >= 3 * mad + minV / 2) { out.push({ site: u, date: d, end: d, n: 1, metric: k, act, exp, diff, ch, dir: diff > 0 ? 'up' : 'down', fresh: d >= addDays(L, -1) }); break; }
    }
  }
  // A lasting shift flags many days in a row; keep it as one episode that starts on its first day.
  const merged = [];
  for (const a of out) {
    const prev = merged[merged.length - 1];
    if (prev && prev.dir === a.dir && a.date <= addDays(prev.end, 3)) { prev.end = a.date; prev.n++; prev.fresh ||= a.fresh; }
    else merged.push(a);
  }
  return merged;
}
const anomWhen = a => a.end !== a.date ? fmtRange(a.date, a.end) : sd(a.date);
const anomText = a => `${tr(a.metric === 'clicks' ? 'Clicks' : 'Impressions')} ${a.diff > 0 ? '+' : '−'}${Math.abs(a.ch * 100).toFixed(0)}% ${t('vs usual for this weekday', 'к обычному для этого дня недели', 'до звичайного для цього дня тижня')}: ${fmt.int(a.act)} ${t('instead of', 'вместо', 'замість')} ~${fmt.int(a.exp)}`;
const anomCache = new Map();
// What changed that day: each query, page and country against its daily average over the 7 days before.
function loadWhy(u, d) {
  const key = [P.id, u, d, fKey()].join('|');
  if (anomCache.has(key)) return anomCache.get(key);
  const ra = addDays(d, -7), rb = addDays(d, -1);
  const p = Promise.all(['query', 'page', 'country'].map(async dim => {
    const [cur, ref] = await Promise.all([P.breakdown(u, dim, d, d, S.filt, 5000), P.breakdown(u, dim, ra, rb, S.filt, 5000)]);
    const rm = new Map(ref.map(r => [r.key, r])), keys = new Set([...cur.map(r => r.key), ...ref.map(r => r.key)]), cm = new Map(cur.map(r => [r.key, r]));
    const rows = [...keys].map(k => { const c = cm.get(k)?.c || 0, e = (rm.get(k)?.c || 0) / 7, i = cm.get(k)?.i || 0, ei = (rm.get(k)?.i || 0) / 7; return { key: k, c, e, d: c - e, i, ei, di: i - ei }; });
    return [dim, rows];
  })).then(Object.fromEntries);
  anomCache.set(key, p);
  p.catch(() => anomCache.delete(key));
  return p;
}
function whyHtml(u, a, data) {
  const head = `<div class="row" style="justify-content:space-between;flex-wrap:nowrap;align-items:flex-start"><h2 style="margin:0">${esc(longDate(a.date))}: ${esc(anomText(a))}${a.n > 1 ? ` <span class="muted" style="font-weight:600">· ${esc(t(`lasted ${a.n} unusual days until ${sd(a.end)}`, `необычных дней: ${a.n}, до ${sd(a.end)}`, `незвичайних днів: ${a.n}, до ${sd(a.end)}`))}</span>` : ''}</h2><button class="ghost icon" data-a="anomClose" aria-label="Close">×</button></div>
    ${a.fresh ? '<p class="muted hint">This is one of the last two days. Google may still be adding data for it, so the numbers can still change.</p>' : ''}`;
  if (!data) return head + '<p class="muted">Looking at queries, pages and countries for that day…</p>';
  if (data.err) return head + `<p class="d down">${esc(data.err)}</p>`;
  const dir = a.dir === 'up' ? 1 : -1, imp = a.metric === 'impressions';
  const tbl = (dim, title) => {
    const rows = data[dim].map(r => imp ? { ...r, c: r.i, e: r.ei, d: r.di } : r).filter(r => r.d * dir > 0.5).sort((x, y) => dir * (y.d - x.d)).slice(0, 10);
    const tot = data[dim].reduce((s, r) => s + (imp ? r.di : r.d), 0);
    const name = r => dim === 'page' ? pagePath(r.key) : dim === 'country' ? esc(cName(r.key)) : esc(r.key);
    return `<div><h3>${title}</h3><table class="t"><thead><tr><th>${title.replace(/s$/, '').replace(/ie$/, 'y')}</th><th>That day</th><th>Usual</th><th>Change</th></tr></thead><tbody>
      ${rows.map(r => `<tr><td class="k">${dim === 'query' ? starBtn(u, r.key) : ''}${name(r)}</td><td>${fmt.int(r.c)}</td><td>${r.e ? r.e.toFixed(r.e < 10 ? 1 : 0) : '0'}</td><td title="${tot && Math.abs(tot) >= 1 ? Math.min(999, Math.round(r.d / tot * 100)) + '%' : ''}"><span class="d ${r.d > 0 ? 'up' : 'down'}">${r.d > 0 ? '+' : '−'}${fmt.int(Math.abs(r.d))}</span></td></tr>`).join('') || '<tr><td colspan="4" class="muted">No single row stands out.</td></tr>'}</tbody></table></div>`;
  };
  return head + `<p class="muted hint">${imp ? 'Impressions' : 'Clicks'} that day compared with the daily average of the 7 days before.</p>
    <div class="whyg">${tbl('query', 'Queries')}${tbl('page', 'Pages')}${tbl('country', 'Countries')}</div>`;
}
function openWhy(u, d) {
  const a = anomaliesOf(u, addDays(d, -60) < earliest() ? earliest() : addDays(d, -60), latest()).find(x => x.date === d) || { site: u, date: d, metric: 'clicks', act: 0, exp: 0, diff: 0, ch: 0, dir: 'down' };
  S.why = { site: u, date: d, a, data: null };
  const paint = () => { const el = $('why'); if (el && S.why?.date === d) { el.hidden = false; el.innerHTML = whyHtml(u, a, S.why.data); } };
  paint(); $('why')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  loadWhy(u, d).then(x => { if (S.why?.date === d) { S.why.data = x; paint(); } }).catch(e => { if (S.why?.date === d) { S.why.data = { err: e.message }; paint(); } });
}

// ---------- notes ----------
const notesFor = u => S.notes.filter(n => n.site === '*' || n.site === u);
function openNotes(u) {
  S.dlgNotes = u; drawNotes(); $('dlg').hidden = false; $('noteText')?.focus();
}
function drawNotes() {
  const u = S.dlgNotes, list = (u === '*' ? S.notes : notesFor(u)).slice().sort((a, b) => b.date.localeCompare(a.date));
  $('dlgBody').innerHTML = `<h2>Notes</h2><p class="muted" style="margin:0 0 12px;font-size:14px">Notes appear as markers on the charts, so you can match changes with your own work.</p>
    <form id="noteForm" class="notef"><input type="date" id="noteDate" value="${latest()}" max="${today()}" aria-label="Date">
      <input type="text" id="noteText" placeholder="What changed, e.g. new titles on category pages" autocomplete="off" aria-label="Note">
      ${u === '*' ? '' : `<select id="noteScope" aria-label="Applies to"><option value="site">This site</option><option value="*">All sites</option></select>`}
      <button class="btn">Add</button></form>
    <div class="notel">${list.map(n => `<div class="row"><span class="muted">${esc(shortDate(n.date))} ${n.date.slice(0, 4)}</span><span style="flex:1">${esc(n.text)}</span>${n.site === '*' ? '<span class="nb">all sites</span>' : u === '*' ? `<span class="nb">${esc(siteLabel(n.site))}</span>` : ''}<button class="ghost icon" data-a="noteDel" data-id="${n.id}" aria-label="Delete note">×</button></div>`).join('') || '<p class="muted">No notes yet.</p>'}</div>
    <div class="row" style="justify-content:flex-end;margin-top:14px"><button class="ghost" data-a="dlgclose">Done</button></div>`;
}
function addNote() {
  const text = $('noteText').value.trim(), date = $('noteDate').value;
  if (!text || !date) return;
  const site = S.dlgNotes === '*' || $('noteScope')?.value === '*' ? '*' : S.dlgNotes;
  S.notes.push({ id: Date.now().toString(36), date, text: text.slice(0, 200), site });
  saveNotes(); drawNotes(); render();
}
// ---------- export ----------
// Every table can go out as CSV or as a real Excel file. Rows are plain objects, columns in order.
const QUICK = [['', 'Quick filter'], ['q', 'Questions'], ['long', 'Long tail, 4+ words'], ['brand', 'Brand only'], ['nobrand', 'Without brand'], ['num', 'With numbers']];
const QUESTION_RE = '/(^|\\s)(how|what|why|where|when|which|who|can|does|is|are|как|что|почему|зачем|где|когда|какой|какая|какие|каких|сколько|чем|можно|ли|як|що|чому|навіщо|де|коли|який|яка|які|скільки|чим|чи|можна)(\\s|$)/';
function quickRe(k, u) {
  const b = brandRe(u);
  return { q: QUESTION_RE, long: '/^\\S+(\\s+\\S+){3,}$/', num: '/\\d/', brand: b ? `/${b.source}/` : '', nobrand: b ? `!/${b.source}/` : '' }[k] ?? '';
}
const quickSel = u => `<select data-c="quick" data-u="${esc(u)}" aria-label="Quick filter">${QUICK.map(([k, l]) => `<option value="${k}" ${k && quickRe(k, u) && quickRe(k, u) === S.detail.q ? 'selected' : ''} ${k && !quickRe(k, u) ? 'disabled' : ''}>${l}</option>`).join('')}</select>`;
const expBtns = (k, copy) => `<span class="row expb">${copy ? `<button class="ghost" data-a="exp" data-k="${k}" data-f="copy">Copy</button>` : ''}<button class="ghost" data-a="exp" data-k="${k}" data-f="csv">CSV</button><button class="ghost" data-a="exp" data-k="${k}" data-f="xlsx">Excel</button></span>`;
const expMenu = k => `<span class="row expb sm"><button class="ghost sm" data-a="exp" data-k="${k}" data-f="xlsx" title="Daily data as Excel">Excel</button><button class="ghost sm" data-a="exp" data-k="${k}" data-f="csv" title="Daily data as CSV">CSV</button></span>`;
const pct = v => (v * 100).toFixed(2);
function dailyRows(days, prevDays) {
  return days.map((d, k) => { const p = prevDays?.[k]; return { date: d.date, clicks: d.c, impressions: d.i, ctr: d.i ? pct(d.c / d.i) : '', position: d.i ? d.p.toFixed(1) : '',
    ...(p ? { prev_date: p.date, prev_clicks: p.c, prev_impressions: p.i, prev_position: p.i ? p.p.toFixed(1) : '' } : {}) }; });
}
function dashDaily() {
  const sp = span(), list = filtered(false), m = new Map(), pm = new Map();
  const add = (map, d) => { const o = map.get(d.date) || { date: d.date, c: 0, i: 0, pw: 0 }; o.c += d.c; o.i += d.i; o.pw += d.p * d.i; map.set(d.date, o); };
  for (const s of list) { const x = st(s.siteUrl); if (!x) continue; x.days.forEach(d => add(m, d)); x.prevDays.forEach(d => add(pm, d)); }
  const fin = v => [...v.values()].map(o => ({ date: o.date, c: o.c, i: o.i, p: o.i ? o.pw / o.i : 0 }));
  return dailyRows(fin(m), sp.has ? fin(pm) : null);
}
const EXPORTS = {
  sites: () => ({ name: `sites-${span().end}`, rows: siteRows() }),
  bd: () => ({ name: `${slug(S.detail.site)}-${S.detail.dim}-${span().end}`, rows: bdRows() }),
  daily: () => { const x = st(S.detail.site); return { name: `${slug(S.detail.site)}-daily-${span().end}`, rows: x ? dailyRows(x.days, span().has ? x.prevDays : null) : [] }; },
  dash: () => ({ name: `all-sites-daily-${span().end}`, rows: dashDaily() }),
  movers: () => ({ name: `movers-${S.mv.metric}-${span().end}`, rows: moverItems().map(i => ({ site: i.s.siteUrl, before: i.pv, now: i.cv, change: i.abs, change_pct: i.rel == null ? '' : (i.rel * 100).toFixed(1) })) }),
  alerts: () => ({ name: `alerts-${latest()}`, rows: alertsList().map(a => ({ site: a.s.siteUrl, metric: S.rule.metric, before: a.pv, now: a.cv, change_pct: (a.ch * 100).toFixed(1) })) }),
  indexing: () => ({ name: `sitemaps-${today()}`, rows: indexRows().flatMap(x => x.list.length ? x.list.map(m => ({ site: x.s.siteUrl, status: x.status, sitemap: m.path, submitted: (m.contents || []).reduce((b, c) => b + Number(c.submitted || 0), 0), errors: m.errors, warnings: m.warnings, last_read: m.lastDownloaded || '' })) : [{ site: x.s.siteUrl, status: x.status, sitemap: '', submitted: '', errors: '', warnings: '', last_read: '' }]) }),
  speed: () => ({ name: `core-web-vitals-${today()}`, rows: Speed.exportRows() }),
  serp: () => ({ name: Serp.exportName(), rows: Serp.exportRows() }),
  inspect: () => ({ name: `url-inspection-${today()}`, rows: inspRows() }),
  ai: () => ({ name: `ai-overviews-${span().end}`, rows: aiRows().filter(r => r.state === 'ok').map(r => ({ site: r.s.siteUrl, ai_clicks: r.cur.c, ai_clicks_prev: r.prev?.c ?? '', ai_impressions: r.cur.i, ai_impressions_prev: r.prev?.i ?? '', ai_ctr: pct(r.cur.i ? r.cur.c / r.cur.i : 0), share_of_impressions: pct(r.sh) })) }),
  watch: () => ({ name: `tracked-queries-${span().end}`, rows: watchRows().map(w => ({ query: w.q, site: w.site, position: w.cur.p ? w.cur.p.toFixed(1) : '', position_prev: w.prev?.p ? w.prev.p.toFixed(1) : '', clicks: w.cur.c, clicks_prev: w.prev?.c ?? '', impressions: w.cur.i, impressions_prev: w.prev?.i ?? '', last_day_position: w.last ? w.last.toFixed(1) : '' })) }),
};
function exportAs(k, f) {
  const { name, rows } = EXPORTS[k]();
  if (!rows.length) return toast('Nothing to export');
  if (f === 'copy') return copyText(toCSV(rows), 'CSV');
  const ok = f === 'xlsx' ? download(name + '.xlsx', toXLSX(rows, name), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') : download(name + '.csv', toCSV(rows));
  if (!ok) copyText(toCSV(rows), 'CSV');
}

const noteBtn = u => `<button class="ghost sm" data-a="notes" data-u="${esc(u)}">+ Note</button>`;

// ---------- settings backup ----------
function exportSettings() {
  const out = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k.startsWith('serpdeck:') && !/^serpdeck:(token|psiKey|bdKey|sites:)/.test(k)) out[k.slice(9)] = JSON.parse(localStorage.getItem(k));
  }
  const text = JSON.stringify({ app: 'serpdeck', version: 1, exported: new Date().toISOString(), settings: out }, null, 2);
  if (!download(`serpdeck-settings-${today()}.json`, text, 'application/json')) copyText(text, 'Settings');
}
async function importSettings(file) {
  try {
    const j = JSON.parse(await file.text());
    if (j.app !== 'serpdeck' || !j.settings) throw new Error('bad');
    for (const [k, v] of Object.entries(j.settings)) if (!/^(token|psiKey|bdKey|sites:)/.test(k)) LS.set(k, v);
    toast('Settings imported'); setTimeout(() => location.reload(), 600);
  } catch { toast('This is not a SERPdeck settings file'); }
}

// Pulsedeck, the Google Analytics 4 sister app in analytics/, runs on this same origin.
// It records which GA4 property belongs to which site, so a site page can show the leads
// that Google visitors bring and link straight to the matching property.
const pdHost = u => u.replace(/^sc-domain:/, '').replace(/^https?:\/\//, '').split('/')[0].replace(/^www\./, '');
function pdProp(u) { try { return JSON.parse(localStorage.getItem('pulsedeck:hostmap') || '{}')[pdHost(u)] || null; } catch { return null; } }
function pdLive() { try { const t = JSON.parse(localStorage.getItem('pulsedeck:token') || 'null'); return !!t && t.exp > Date.now(); } catch { return false; } }
const GA_CACHE = new Map();
async function gaStrip(u, sp) {
  const num = pdProp(u); if (!num || !pdLive()) return;
  const key = `${num}|${sp.key}`;
  try {
    if (!GA_CACHE.has(key)) GA_CACHE.set(key, (async () => {
      const { gaProvider } = await import('../analytics/js/ga.js?v=202612301415');
      const ga = gaProvider(), GO = [{ field: 'sessionSourceMedium', value: 'google / organic' }], prop = `properties/${num}`;
      const [cur, prev] = await Promise.all([ga.total(prop, sp.start, sp.end, {}, GO), sp.has ? ga.total(prop, sp.pstart, sp.pend, {}, GO) : null]);
      return { cur, prev };
    })());
    const { cur, prev } = await GA_CACHE.get(key);
    const el = $('ga'); if (!el || S.detail.site !== u) return;
    const d = (a, b) => prev ? delta(a, b, 'rel') : '';
    const rate = c => c.s ? c.k / c.s : 0;
    el.innerHTML = `<div class="panel gastrip"><span class="muted">${esc(t('Google Analytics, visits from Google:', 'Google Analytics, визиты из Google:', 'Google Analytics, візити з Google:'))}</span>
      <span><b>${fmt.int(cur.s)}</b> ${esc(t('sessions', 'сеансов', 'сеансів'))} ${d(cur.s, prev?.s)}</span>
      <span><b>${fmt.int(cur.k)}</b> ${esc(t('key events', 'ключевых событий', 'ключових подій'))} ${d(cur.k, prev?.k)}</span>
      <span><b>${(rate(cur) * 100).toFixed(2)}%</b> ${esc(t('key event rate', 'конверсия', 'конверсія'))}</span>
      <a href="analytics/#p/${esc(num)}/seo">${esc(t('Pages and queries that bring leads →', 'Страницы и запросы, которые приносят заявки →', 'Сторінки й запити, що приносять заявки →'))}</a></div>`;
  } catch (e) { GA_CACHE.delete(key); console.warn('Pulsedeck', e); }
}

function vSite(r) {
  const s = S.sites.find(x => slug(x.siteUrl) === r.slug);
  if (!s) return S.sites.length && !S.syncing ? '<h1>Site not found</h1><p><a href="#sites">Back to all sites</a></p>' : waiting('Site');
  const u = s.siteUrl, x = st(u), D = S.detail;
  if (!x) return waiting(siteLabel(u));
  const sp = span(), cmpOn = D.compare && sp.has, anoms = anomaliesOf(u, sp.start, sp.end);
  if (S.why && S.why.site !== u) S.why = null;
  if (S.whyPick?.site === u) { const d = S.whyPick.date; S.whyPick = null; after.push(() => openWhy(u, d)); }
  else if (S.why) { const d = S.why.date; after.push(() => openWhy(u, d)); }
  if (D.site !== u || D.span !== sp.key) { D.site = u; D.span = sp.key; D.rows = null; D.q = ''; }
  const want = D.dim;
  after.push(() => {
    cleanups.push(drawChart($('schart'), {
      dates: x.days.map(d => d.date), prevDates: cmpOn ? x.prevDays.map(d => d.date) : null, events: chartEvents(), notes: notesFor(u),
      anoms: anoms.map(a => ({ date: a.date, dir: a.dir, text: anomText(a) })), onPick: d => openWhy(u, d),
      series: M.filter(m => D.on[m.k]).map(m => ({ label: m.label, color: m.color, invert: m.invert, f: v => v == null ? '—' : m.f(v), values: seriesOf(x.days, m.k), prev: cmpOn ? seriesOf(x.prevDays, m.k) : null })),
    }));
    // On phones the tab rows scroll sideways; keep the open tab in sight.
    for (const b of view.querySelectorAll('.toolbar .seg .on')) b.parentElement.scrollLeft = b.offsetLeft - b.parentElement.offsetLeft - 40;
    if (S.mode !== 'demo') gaStrip(u, sp);
    if (brandRe(u)) loadBd(u, 'query').then(rows => { const el = $('brand'); if (el && D.site === u) el.innerHTML = brandHtml(u, rows); }).catch(() => {});
    if (D.rows) paintBd();
    else (isIns(want) ? loadIns(u, want) : loadBd(u, want)).then(rows => {
      if (D.site !== u || D.dim !== want) return;
      D.rows = rows; paintBd();
    }).catch(e => { if (e instanceof AuthError) { S.needAuth = true; updateChrome(); } const el = $('bd'); if (el) el.innerHTML = `<p class="d down">${esc(e.message)}</p>`; });
  });
  const gsc = `https://search.google.com/search-console/performance/search-analytics?resource_id=${encodeURIComponent(u)}`;
  return `<p style="margin:0 0 6px"><a href="#sites" class="muted">← All sites</a></p>
  <div class="head"><div class="row" style="gap:12px">${avatar(u)}<div><h1 style="margin:0">${esc(siteLabel(u))}</h1><p class="sub">${tr(u.startsWith('sc-domain:') ? 'Domain property' : 'URL-prefix property')} · ${esc(rangeLabel())}</p></div></div>
    <div class="row"><div class="tags">${tagsOf(u).map(tagHtml).join('')}<button class="addtag" data-a="edittags" data-u="${esc(u)}">${tagsOf(u).length ? 'Edit tags' : '+ tag'}</button></div>
    <button class="ghost" data-a="pin" data-u="${esc(u)}">${S.pins.has(u) ? 'Unpin' : 'Pin to top'}</button>
    ${pdProp(u) ? `<a class="ghost" href="analytics/#p/${esc(pdProp(u))}/seo">Open in Pulsedeck</a>` : ''}
    <a class="ghost" href="#report-${slug(u)}">${t('Client report', 'Отчёт клиенту', 'Звіт клієнту')}</a>
    <button class="ghost" data-a="spSite" data-u="${esc(u)}">${t('Speed', 'Скорость', 'Швидкість')}</button>
    <a class="ghost" href="${esc(gsc)}" target="_blank" rel="noopener">Open in Search Console ↗</a></div></div>
  <div class="kpis">${M.map(m => `<button class="kpi ${D.on[m.k] ? 'sel' : 'off'}" style="--c:${m.color}" data-a="metric" data-k="${m.k}" aria-pressed="${!!D.on[m.k]}"><span class="l"><i></i>${m.label}</span><span class="v">${m.f(x.cur[m.k])}</span><span>${delta(x.cur[m.k], x.prev[m.k], m.kind)}${vsTxt(m.f, x.prev[m.k])}</span></button>`).join('')}</div>
  <div id="ga"></div>
  <div class="panel"><div class="row" style="justify-content:space-between;margin-bottom:4px"><h2 style="margin:0">Daily performance</h2>
    <div class="row">${noteBtn(u)}${updToggle()}${expMenu('daily')}${sp.has ? `<label class="check"><input type="checkbox" id="cmp" data-c="cmp" ${D.compare ? 'checked' : ''}> Show ${esc(fmtRange(sp.pstart, sp.pend))} dashed</label>` : ''}</div></div>
    <div class="chartbox" id="schart"></div>
    ${anoms.length ? `<div class="anoms"><span class="muted">Unusual days:</span>${anoms.slice(-12).reverse().map(a => `<button class="chip an ${a.dir}" data-a="anomOpen" data-u="${esc(u)}" data-d="${a.date}" title="${esc(anomText(a))}">${a.dir === 'up' ? '▲' : '▼'} ${esc(anomWhen(a))} <span>${a.diff > 0 ? '+' : '−'}${Math.abs(a.ch * 100).toFixed(0)}%</span></button>`).join('')}<span class="muted" style="font-size:13px">Click a day to see what changed.</span></div>` : ''}</div>
  <div class="panel why" id="why" hidden style="margin-top:16px"></div>
  <div class="panel brandp" id="brand" style="margin-top:16px">${brandHtml(u, null)}</div>
  <div class="panel" style="margin-top:16px">
    <div class="toolbar"><div class="seg">${DIMS.map(([k, l]) => `<button class="${D.dim === k ? 'on' : ''}" data-a="dim" data-k="${k}">${l}</button>`).join('')}</div>
      <div class="seg ins">${INS.map(([k, l]) => `<button class="${D.dim === k ? 'on' : ''}" data-a="dim" data-k="${k}">${l}</button>`).join('')}</div>
      <input type="search" id="dq" class="search${regexError(D.q) ? ' bad' : ''}" data-i="dq" placeholder="Filter rows: text, /regex/, !exclude" value="${esc(D.q)}" aria-label="Filter rows">
      ${D.dim === 'query' || INS.some(x => x[0] === D.dim && !['decay', 'snip'].includes(x[0])) ? quickSel(u) : ''}
      ${expBtns('bd', true)}</div>
    <div id="bd">${isIns(D.dim) ? insHtml(D.dim) : bdHtml(u)}</div></div>`;
}

function moverItems() {
  if (!span().has) return [];
  const { dir, metric: k, min } = S.mv;
  return filtered(false).map(s => {
    const x = st(s.siteUrl);
    if (!x) return null;
    const cv = x.cur[k], pv = x.prev[k];
    if (k === 'position' ? (!cv || !pv || x.cur.impressions < min) : Math.max(cv, pv) < min) return null;
    const abs = cv - pv, good = k === 'position' ? abs < 0 : abs > 0;
    const rel = k === 'position' ? abs / pv : change(cv, pv);
    return { s, cv, pv, abs, rel, good };
  }).filter(i => i && i.abs !== 0 && (dir === 'up' ? i.good : !i.good))
    .sort((a, b) => Math.abs(b.abs) - Math.abs(a.abs));
}

function vMovers() {
  if (!S.sites.some(s => st(s.siteUrl))) return waiting('Movers');
  if (!span().has) return `<h1>Movers</h1><div class="empty panel"><p>Movers compare two periods. Pick a comparison in the date menu.</p><button class="btn" data-a="dp">Choose comparison</button></div>`;
  const { dir, metric: k, min } = S.mv, m = MK[k], items = moverItems();
  const label = { clicks: 'clicks', impressions: 'impressions', position: 'average position' }[k];
  const title = `${items.length} site${items.length === 1 ? '' : 's'} ${dir === 'down' ? (k === 'position' ? 'slipped in' : 'lost') : (k === 'position' ? 'improved' : 'gained')} ${label}`;
  const bar = i => {
    const r = Math.min(1, Math.abs(i.rel ?? 1));
    const side = (k === 'position' ? !i.good : i.abs < 0) ? `right:50%` : `left:50%`;
    return `<span class="track div"><i style="${side};width:${r * 50}%;background:var(--${i.good ? 'up' : 'down'})"></i></span>`;
  };
  return `<div class="head"><div><h1>${esc(title)}</h1><p class="sub">${esc(rangeLabel())}</p></div></div>
  <div class="toolbar">
    <div class="seg"><button class="${dir === 'down' ? 'on' : ''}" data-a="mv" data-k="dir" data-v="down">Losers</button><button class="${dir === 'up' ? 'on' : ''}" data-a="mv" data-k="dir" data-v="up">Winners</button></div>
    <div class="seg">${['clicks', 'impressions', 'position'].map(x => `<button class="${k === x ? 'on' : ''}" data-a="mv" data-k="metric" data-v="${x}">${MK[x].label}</button>`).join('')}</div>
    <label class="row" style="gap:8px;font-weight:600">Ignore sites under <input type="number" id="mvMin" data-c="mvMin" min="0" value="${min}" style="width:90px"> ${k === 'position' ? 'impressions' : label}</label>
    ${expBtns('movers')}
  </div>
  ${tagChips(S.sites)}
  <div class="panel scroll" style="padding:4px 8px"><table class="t"><thead><tr><th>Site</th><th>Before</th><th>Now</th><th>Change</th><th style="min-width:180px">Relative</th></tr></thead><tbody>
  ${items.map(i => `<tr><td><a class="nm" href="#site-${slug(i.s.siteUrl)}">${avatar(i.s.siteUrl)}${esc(siteLabel(i.s.siteUrl))}</a></td><td>${m.f(i.pv)}</td><td><b>${m.f(i.cv)}</b></td>
    <td><span class="d ${i.good ? 'up' : 'down'}">${i.abs > 0 ? '+' : '−'}${k === 'position' ? Math.abs(i.abs).toFixed(1) : fmt.int(Math.abs(i.abs))}</span></td>
    <td><div class="row" style="flex-wrap:nowrap;gap:10px">${bar(i)}<span class="d ${i.good ? 'up' : 'down'}" style="min-width:56px">${i.rel == null ? 'new' : (i.rel > 0 ? '+' : '−') + Math.abs(i.rel * 100).toFixed(0) + '%'}</span></div></td></tr>`).join('') || '<tr><td colspan="5" class="muted">Nothing here for this period.</td></tr>'}
  </tbody></table></div>`;
}

function vAlerts() {
  if (!S.sites.some(s => st(s.siteUrl))) return waiting('Alerts');
  const r = S.rule, list = alertsList(), w = r.window, m = MK[r.metric];
  const title = list.length ? `${list.length} site${list.length > 1 ? 's' : ''} dropped more than ${r.drop}%` : `No site dropped more than ${r.drop}%`;
  return `<div class="head"><div><h1>${esc(title)}</h1><p class="sub">${m.label} over the last ${w} days of data against the ${w} days before</p></div></div>
  <div class="panel" style="margin-bottom:16px"><h2>Rule</h2><div class="row" style="align-items:flex-end;gap:14px">
    <label class="f">Metric ${metSel('arMetric', r.metric)}</label>
    <label class="f">Drop of at least, % <input type="number" id="arDrop" data-c="arDrop" min="1" max="100" value="${r.drop}" style="width:110px"></label>
    <label class="f">Window <select id="arWin" data-c="arWin">${[3, 7, 14, 28].map(d => `<option value="${d}" ${d === r.window ? 'selected' : ''}>${d} days</option>`).join('')}</select></label>
    <label class="f">Ignore sites under <input type="number" id="arMin" data-c="arMin" min="0" value="${r.min}" style="width:110px"></label>
  </div><p class="muted" style="margin:12px 0 0;font-size:14px">Checked every time data syncs. Sites that match are outlined in red on the Sites page.</p></div>
  <div class="panel">${list.length ? `<div class="row" style="justify-content:flex-end;margin-bottom:6px">${expBtns('alerts')}</div>` : ''}<div class="bars">${list.map(a => `<a class="br" href="#site-${slug(a.s.siteUrl)}"><span class="nm">${avatar(a.s.siteUrl)}<span>${esc(siteLabel(a.s.siteUrl))}</span></span>
    <span class="track"><i style="left:0;width:${Math.min(100, -a.ch * 100)}%;background:var(--down)"></i></span>
    <span class="val"><span class="d down">−${(-a.ch * 100).toFixed(0)}%</span><br><span class="muted" style="font-size:13px">${m.f(a.pv)} → ${m.f(a.cv)}</span></span></a>`).join('') || '<p class="muted">All quiet. Loosen the rule to see smaller moves.</p>'}</div></div>`;
}

function matchSite(url) {
  let host; try { host = new URL(url).hostname; } catch { return null; }
  let best = null, len = -1;
  for (const { siteUrl: u } of S.sites) {
    if (u.startsWith('sc-domain:')) { const d = u.slice(10); if ((host === d || host.endsWith('.' + d)) && d.length > len) { best = u; len = d.length; } }
    else if (url.startsWith(u) && u.length > len) { best = u; len = u.length; }
  }
  return best;
}

const VERD = { PASS: 'Indexed', NEUTRAL: 'Not indexed', FAIL: 'Error', PARTIAL: 'Partial' };
const inspState = x => x.status === 'err' ? 'Error' : x.status === 'wait' ? '' : x.r?.indexStatusResult?.coverageState || VERD[x.r?.indexStatusResult?.verdict] || '—';
// Google allows 2,000 inspections a day per property; the count is kept per browser.
function quota(site) { const q = LS.get('iq:' + S.mode, {}); return q.date === today() ? (q.n[site] || 0) : 0; }
function bumpQuota(site) { const q = LS.get('iq:' + S.mode, {}); if (q.date !== today()) { q.date = today(); q.n = {}; } q.n[site] = (q.n[site] || 0) + 1; LS.set('iq:' + S.mode, q); }
function inspRows() {
  return S.inspect.results.filter(x => x.status !== 'wait').map(x => {
    const i = x.r?.indexStatusResult || {};
    return { url: x.url, property: x.site || '', verdict: i.verdict || (x.status === 'err' ? 'ERROR' : ''), coverage: i.coverageState || '', indexing: i.indexingState || '', robots_txt: i.robotsTxtState || '',
      page_fetch: i.pageFetchState || '', last_crawl: i.lastCrawlTime || '', crawled_as: i.crawledAs || '', google_canonical: i.googleCanonical || '', user_canonical: i.userCanonical || '',
      canonical_differs: i.googleCanonical && i.googleCanonical !== i.userCanonical ? 'yes' : '', sitemaps: (i.sitemap || []).join(' '), referring_urls: (i.referringUrls || []).slice(0, 5).join(' '),
      mobile: x.r?.mobileUsabilityResult?.verdict || '', rich_results: (x.r?.richResultsResult?.detectedItems || []).map(d => d.richResultType).join(', '), error: x.err || '' };
  });
}
let inspLoaded = false;
async function loadInspSaved() {
  inspLoaded = true;
  const rec = await idbGet('series', 'inspect|' + P.id);
  if (rec?.results?.length && !S.inspect.results.length) { S.inspect.results = rec.results; S.inspect.at = rec.at; if (route().name === 'inspect') render(); }
}
const saveInsp = () => idbSet('series', 'inspect|' + P.id, { at: Date.now(), results: S.inspect.results.filter(x => x.status !== 'wait') });

function vInspect() {
  const I = S.inspect;
  if (!inspLoaded) after.push(loadInspSaved);
  const when = t => t ? new Date(t).toLocaleString(getLocale(), { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
  const states = new Map();
  for (const x of I.results) { const k = inspState(x); if (k) states.set(k, (states.get(k) || 0) + 1); }
  const shownAll = I.results.filter(x => !I.show || inspState(x) === I.show), shown = shownAll.slice(0, 300);
  const res = shown.map(x => {
    if (x.status === 'wait') return `<div class="ir"><summary><span class="vd">${x.started ? 'Checking…' : 'Waiting'}</span><span class="u">${esc(x.url)}</span></summary></div>`;
    if (x.status === 'err') return `<div class="ir"><summary><span class="vd err">Error</span><span class="u">${esc(x.url)}</span><span class="muted" style="flex-basis:100%">${esc(x.err)}</span></summary></div>`;
    const ix = x.r?.indexStatusResult || {}, canonOk = !ix.googleCanonical || ix.googleCanonical === ix.userCanonical;
    const f = [['Property', x.site], ['Coverage', ix.coverageState], ['Indexing allowed', ix.indexingState], ['robots.txt', ix.robotsTxtState], ['Page fetch', ix.pageFetchState],
      ['Last crawl', when(ix.lastCrawlTime)], ['Crawled as', ix.crawledAs], ['User canonical', ix.userCanonical], ['Google canonical', ix.googleCanonical + (canonOk ? '' : '  (differs)')],
      ['Sitemaps', (ix.sitemap || []).join(', ')], ['Referring URLs', (ix.referringUrls || []).slice(0, 5).join(', ')],
      ['Mobile usability', x.r?.mobileUsabilityResult?.verdict], ['Rich results', (x.r?.richResultsResult?.detectedItems || []).map(d => d.richResultType).join(', ')]];
    return `<details class="ir"><summary><span class="vd ${esc(ix.verdict)}">${esc(VERD[ix.verdict] || ix.verdict || '—')}</span>
      <span class="u">${esc(x.url)}</span><span class="muted">${esc(ix.coverageState || '')}</span><span class="muted">Crawled ${esc(when(ix.lastCrawlTime))}</span>${canonOk ? '' : '<span class="d down">Canonical differs</span>'}</summary>
      <dl>${f.filter(([, v]) => v && v !== 'undefined').map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
      ${x.r?.inspectionResultLink ? `<p style="padding:0 14px 12px;margin:0"><a href="${esc(x.r.inspectionResultLink)}" target="_blank" rel="noopener">Open full report in Search Console ↗</a></p>` : ''}</details>`;
  }).join('');
  const done = I.results.filter(x => x.status === 'ok'), errs = I.results.filter(x => x.status === 'err').length;
  const sum = done.length ? ` · ${done.filter(x => x.r?.indexStatusResult?.verdict === 'PASS').length} of ${done.length} indexed` : '';
  const nUrls = [...new Set(I.text.split(/\s+/).filter(u => /^https?:\/\/\S+$/.test(u)))].length;
  const used = I.site ? quota(I.site) : 0;
  return `<div class="head"><div><h1>Inspect URLs</h1><p class="sub">Paste up to 2,000 URLs, one per line, or load the top pages of a property. Google allows 2,000 inspections a day per property.</p></div></div>
  <form class="panel" id="inspForm" style="display:grid;gap:12px">
    <div class="row"><select id="inspSite" data-c="inspSite" aria-label="Property"><option value="">Property: detect from URL</option>${S.sites.map(s => `<option value="${esc(s.siteUrl)}" ${I.site === s.siteUrl ? 'selected' : ''}>${esc(siteLabel(s.siteUrl))}</option>`).join('')}</select>
      <span class="row" style="gap:6px"><button type="button" class="ghost" data-a="inspLoad" ${I.site && !I.running ? '' : 'disabled'} title="${I.site ? '' : 'Choose a property first'}">Load top pages</button>
      <select data-c="inspTop" aria-label="How many pages">${[100, 500, 1000, 2000].map(n => `<option value="${n}" ${I.top === n ? 'selected' : ''}>${fmt.int(n)}</option>`).join('')}</select></span>
      ${I.site ? `<span class="muted">Used today: ${fmt.int(used)} of 2,000</span>` : ''}</div>
    <textarea id="inspText" data-i="inspText" placeholder="https://example.com/page/" aria-label="URLs to inspect">${esc(I.text)}</textarea>
    <div class="row">${I.running ? '<button type="button" class="btn" data-a="inspStop">Stop</button>' : `<button class="btn">Inspect${nUrls > 1 ? ' ' + fmt.int(Math.min(nUrls, 2000)) + ' URLs' : ''}</button>`}
    <span class="muted">${I.results.length ? `${done.length + errs} of ${I.results.length} checked${sum}` : ''}</span>
    ${done.length || errs ? `<span style="margin-left:auto">${expBtns('inspect', true)}</span>` : ''}</div>
    ${I.running && I.results.length ? `<div class="pbar"><i style="width:${(done.length + errs) / I.results.length * 100}%"></i></div>` : ''}
  </form>
  ${states.size > 1 || I.show ? `<div class="chips" style="margin-top:14px"><button class="chip ${!I.show ? 'on' : ''}" data-a="inspShow" data-v="">All<span>${I.results.length}</span></button>${[...states].sort((a, b) => b[1] - a[1]).map(([k, n]) => `<button class="chip ${I.show === k ? 'on' : ''}" data-a="inspShow" data-v="${esc(k)}">${esc(k)}<span>${n}</span></button>`).join('')}</div>` : ''}
  <div style="margin-top:16px">${res}${shownAll.length > shown.length ? `<p class="muted">Showing ${shown.length} of ${shownAll.length} rows · export for the rest</p>` : ''}</div>`;
}

// ---------- AI Overviews and AI Mode ----------
const AI_START = '2026-05-18';
const aiOk = () => ['web', 'discover'].includes(S.filt.type);
const aiClamp = d => d < AI_START ? AI_START : d;
function loadAI() {
  const sp = span(), key = P.id + '|' + sp.key, A = S.ai;
  if (A.key !== key) { A.key = key; A.days = new Map(); A.err = ''; }
  if (A.loading || !aiOk()) return;
  const from = aiClamp(sp.has && sp.pstart < sp.start ? sp.pstart : sp.start);
  if (sp.end < AI_START) return;
  const todo = S.sites.filter(s => !A.days.has(s.siteUrl));
  if (!todo.length) return;
  A.loading = true;
  const redraw = debounce(() => { if (route().name === 'ai') render(); }, 250);
  pool(todo, P.id === 'gsc' ? 4 : 8, async s => {
    try { const rows = await P.aiDaily(s.siteUrl, from, sp.end, S.filt); if (A.key === key) A.days.set(s.siteUrl, Object.fromEntries(rows.map(r => [r.date, r]))); }
    catch (e) { if (e instanceof AuthError) S.needAuth = true; if (A.key === key) { A.days.set(s.siteUrl, null); A.err = e.message; } }
  }, redraw).then(() => { A.loading = false; if (route().name === 'ai') render(); });
}
function aiSum(m, a, b) { let c = 0, i = 0; if (m) for (const d of range(a, b)) { const x = m[d]; if (x) { c += x.c; i += x.i; } } return { c, i }; }
function aiRows() {
  const sp = span();
  return filtered(true).map(s => {
    const m = S.ai.days.get(s.siteUrl), x = st(s.siteUrl);
    if (m === undefined) return { s, state: 'wait' };
    if (m === null) return { s, state: 'err' };
    const cur = aiSum(m, sp.start, sp.end), prev = sp.has ? aiSum(m, sp.pstart, sp.pend) : null;
    return { s, state: 'ok', cur, prev, sh: x?.cur.impressions ? cur.i / x.cur.impressions : 0, psh: prev && x?.prev.impressions ? prev.i / x.prev.impressions : null,
      series: range(sp.start, sp.end).map(d => m[d]?.i ?? 0) };
  });
}
function vAI() {
  if (!S.sites.length) return waiting('AI in Search');
  const sp = span(), head = `<div class="head"><div><h1>AI Overviews and AI Mode</h1><p class="sub">${esc(rangeLabel())}</p></div><div class="row">${expBtns('ai')}</div></div>`;
  const about = `<p class="muted hint">Clicks and impressions from AI Overviews and AI Mode, as Google reports them since 18 May 2026. Google gives no queries and no positions for AI. These numbers are already part of the normal totals; the share shows how much of a site's impressions came from AI.${S.filt.query ? ' The query filter does not apply here.' : ''}</p>`;
  if (!aiOk()) return head + `<div class="empty panel"><p>Google reports AI data only for the Web and Discover search types.</p><button class="btn" data-a="aiWeb">Switch to Web</button></div>`;
  if (sp.end < AI_START) return head + `<div class="empty panel"><p>Google has AI data only from 18 May 2026. Pick a later period.</p><button class="btn" data-a="dp">Change dates</button></div>`;
  after.push(loadAI);
  const rows = aiRows(), ok = rows.filter(r => r.state === 'ok');
  const T = ok.reduce((a, r) => ({ c: a.c + r.cur.c, i: a.i + r.cur.i, pc: a.pc + (r.prev?.c || 0), pi: a.pi + (r.prev?.i || 0) }), { c: 0, i: 0, pc: 0, pi: 0 });
  const allI = ok.reduce((a, r) => a + (st(r.s.siteUrl)?.cur.impressions || 0), 0), allPI = ok.reduce((a, r) => a + (st(r.s.siteUrl)?.prev.impressions || 0), 0);
  const sh = allI ? T.i / allI : 0, psh = allPI ? T.pi / allPI : 0;
  const dates = range(sp.start, sp.end), pdates = sp.has ? range(sp.pstart, sp.pend) : null;
  const sumDay = d => ok.reduce((a, r) => { const x = S.ai.days.get(r.s.siteUrl)?.[d]; return x ? { c: a.c + x.c, i: a.i + x.i } : a; }, { c: 0, i: 0 });
  const cd = dates.map(sumDay), pd = pdates ? pdates.map(sumDay) : null;
  if (ok.length) after.push(() => cleanups.push(drawChart($('aichart'), { dates, prevDates: pdates, events: chartEvents(), notes: S.notes.filter(n => n.site === '*'), series: [
    { label: 'AI clicks', color: 'var(--clicks)', values: cd.map(d => d.c), prev: pd?.map(d => d.c), f: fmt.int },
    { label: 'AI impressions', color: 'var(--impr)', values: cd.map(d => d.i), prev: pd?.map(d => d.i), f: fmt.int }] })));
  const kpi = (l, c, v, d) => `<div class="kpi" style="--c:${c}"><span class="l"><i></i>${l}</span><span class="v">${v}</span><span>${d}</span></div>`;
  const shd = (a, b) => !sp.has || b == null ? '' : `<span class="d ${a >= b ? 'up' : 'down'}">${a >= b ? '▲' : '▼'} ${Math.abs((a - b) * 100).toFixed(1)} ${t('pts', 'п.п.', 'в.п.')}</span>`;
  const list = rows.slice().sort((a, b) => (b.cur?.i ?? -1) - (a.cur?.i ?? -1));
  return head + about + `
  ${tagChips(S.sites)}
  <div class="kpis">${kpi('AI clicks', 'var(--clicks)', fmt.compact(T.c), delta(T.c, T.pc, 'rel'))}${kpi('AI impressions', 'var(--impr)', fmt.compact(T.i), delta(T.i, T.pi, 'rel'))}
    ${kpi('AI CTR', 'var(--ctr)', fmt.ctr(T.i ? T.c / T.i : 0), '')}${kpi('Share of impressions', 'var(--pos)', fmt.ctr(sh), shd(sh, psh))}</div>
  <div class="panel"><div class="row" style="justify-content:space-between;margin-bottom:8px"><h2 style="margin:0">Daily AI clicks and impressions</h2>${S.ai.loading ? `<span class="muted">Loading ${S.ai.days.size} of ${S.sites.length} sites…</span>` : ''}</div><div class="chartbox" id="aichart">${ok.length ? '' : '<p class="muted">Loading…</p>'}</div></div>
  ${S.ai.err ? `<p class="d down" style="margin:12px 0">${esc(S.ai.err)}</p>` : ''}
  <div class="panel scroll" style="padding:4px 8px;margin-top:16px"><table class="t"><thead><tr><th>Site</th><th>AI clicks</th>${sp.has ? '<th>Δ</th>' : ''}<th>AI impr.</th>${sp.has ? '<th>Δ</th>' : ''}<th>AI CTR</th><th>Share of impressions</th><th>Trend</th></tr></thead><tbody>
  ${list.map(r => `<tr><td><a class="nm" href="#site-${slug(r.s.siteUrl)}" data-a="aiSite" data-u="${esc(r.s.siteUrl)}">${avatar(r.s.siteUrl)}${esc(siteLabel(r.s.siteUrl))}</a></td>${r.state !== 'ok' ? `<td colspan="${sp.has ? 7 : 5}" class="muted">${r.state === 'err' ? 'Failed to load' : 'Loading…'}</td>` : `
    <td><b>${fmt.int(r.cur.c)}</b></td>${sp.has ? `<td>${delta(r.cur.c, r.prev.c, 'rel')}</td>` : ''}<td>${fmt.int(r.cur.i)}</td>${sp.has ? `<td>${delta(r.cur.i, r.prev.i, 'rel')}</td>` : ''}
    <td>${fmt.ctr(r.cur.i ? r.cur.c / r.cur.i : 0)}</td><td><span class="track mini"><i style="left:0;width:${Math.min(100, r.sh * 100 * 2).toFixed(1)}%;background:var(--impr)"></i></span> ${fmt.ctr(r.sh)}</td>
    <td class="sp">${r.cur.i ? spark([{ values: r.series, color: 'var(--impr)', fill: true }], 130, 30) : '<span class="muted">No AI impressions</span>'}</td>`}</tr>`).join('')}</tbody></table></div>`;
}

// ---------- tracked queries ----------
const wKey = w => [P.id, w.site, w.q, span().key].join('|');
function toggleWatch(u, q) {
  const k = S.watch.findIndex(w => w.site === u && w.q === q);
  if (k >= 0) S.watch.splice(k, 1); else { S.watch.push({ site: u, q, added: today() }); toast('Query tracked. See it under Tracked.'); }
  saveWatch(); updateChrome();
}
function addWatchForm() {
  const u = $('wSite').value, q = $('wQ').value.trim().toLowerCase();
  if (!u || !q) return toast('Choose a site and type a query');
  if (!watched(u, q)) { S.watch.push({ site: u, q, added: today() }); saveWatch(); }
  render();
}
async function loadWatch() {
  if (S.wload) return;
  const todo = S.watch.filter(w => !S.wdata.has(wKey(w)) && S.sites.some(s => s.siteUrl === w.site));
  if (!todo.length) return;
  S.wload = true;
  const sp = span(), from = sp.has && sp.pstart < sp.start ? sp.pstart : sp.start;
  const redraw = debounce(() => { if (route().name === 'tracked') render(); }, 200);
  await pool(todo, P.id === 'gsc' ? 4 : 8, async w => {
    const key = wKey(w);
    try { const rows = await P.queryDaily(w.site, w.q, from, sp.end, S.filt); S.wdata.set(key, { days: Object.fromEntries(rows.map(r => [r.date, r])) }); }
    catch (e) { if (e instanceof AuthError) S.needAuth = true; S.wdata.set(key, { err: e.message }); }
  }, redraw);
  S.wload = false;
  if (route().name === 'tracked') render();
}
function wAgg(days, a, b) {
  let c = 0, i = 0, pw = 0;
  for (const d of range(a, b)) { const x = days[d]; if (x) { c += x.c; i += x.i; pw += x.p * x.i; } }
  return { c, i, p: i ? pw / i : 0 };
}
function watchRows() {
  const sp = span();
  return S.watch.map(w => {
    const d = S.wdata.get(wKey(w));
    if (!d?.days) return { ...w, state: d?.err ? 'err' : 'wait', err: d?.err, cur: { c: 0, i: 0, p: 0 } };
    const dates = range(sp.start, sp.end), last = [...dates].reverse().find(x => d.days[x]);
    return { ...w, state: 'ok', cur: wAgg(d.days, sp.start, sp.end), prev: sp.has ? wAgg(d.days, sp.pstart, sp.pend) : null,
      pos: dates.map(x => d.days[x]?.p ?? null), clicks: dates.map(x => d.days[x]?.c ?? 0), dates, last: last ? d.days[last].p : null,
      prevPos: sp.has ? range(sp.pstart, sp.pend).map(x => d.days[x]?.p ?? null) : null, prevDates: sp.has ? range(sp.pstart, sp.pend) : null };
  }).sort((a, b) => (a.cur.p || 999) - (b.cur.p || 999));
}
function vWatch() {
  if (!S.sites.length) return waiting('Tracked queries');
  after.push(loadWatch);
  const rows = watchRows(), sp = span();
  const form = `<form id="watchForm" class="row panel" style="margin-bottom:16px"><select id="wSite" aria-label="Site">${S.sites.map(s => `<option value="${esc(s.siteUrl)}">${esc(siteLabel(s.siteUrl))}</option>`).join('')}</select>
    <input type="text" id="wQ" placeholder="Query, exactly as people search it" autocomplete="off" style="flex:1;min-width:200px" aria-label="Query"><button class="btn">Track</button></form>`;
  if (!rows.length) return `<div class="head"><div><h1>Tracked queries</h1><p class="sub">Follow the position of important queries day by day.</p></div></div>${form}
    <div class="empty panel"><p>Nothing tracked yet. Click the star next to a query in any site's Queries tab, or add one above.</p></div>`;
  const avgUp = rows.filter(r => r.prev?.p && r.cur.p && r.cur.p < r.prev.p - 0.05).length, avgDown = rows.filter(r => r.prev?.p && r.cur.p && r.cur.p > r.prev.p + 0.05).length;
  if (S.wopen) after.push(() => {
    const r = rows.find(x => x.site + '|' + x.q === S.wopen);
    if (r?.state === 'ok') cleanups.push(drawChart($('wchart'), { dates: r.dates, prevDates: r.prevDates, events: chartEvents(), notes: notesFor(r.site), series: [
      { label: 'Avg. position', color: 'var(--pos)', invert: true, values: r.pos, prev: r.prevPos, f: v => v == null ? '—' : fmt.pos(v) },
      { label: 'Clicks', color: 'var(--clicks)', values: r.clicks, prev: null, f: fmt.int }] }));
  });
  return `<div class="head"><div><h1>Tracked queries</h1><p class="sub">${esc(rangeLabel())}${sp.has ? ` · <span class="d up">▲ ${avgUp}</span> <span class="d down">▼ ${avgDown}</span>` : ''}</p></div><div class="row">${expBtns('watch')}</div></div>
  ${form}
  <div class="panel scroll" style="padding:4px 8px"><table class="t"><thead><tr><th>Query</th><th>Site</th><th>Position</th>${sp.has ? '<th>Δ pos.</th>' : ''}<th>Position by day</th><th>Last day</th><th>Clicks</th>${sp.has ? '<th>Δ</th>' : ''}<th>Impr.</th><th></th></tr></thead><tbody>
  ${rows.map(r => {
    const id = r.site + '|' + r.q, open = S.wopen === id;
    const main = r.state === 'wait' ? `<td colspan="${sp.has ? 7 : 5}" class="muted">Loading…</td>` : r.state === 'err' ? `<td colspan="${sp.has ? 7 : 5}" class="d down">${esc(r.err)}</td>`
      : `<td><b>${fmt.pos(r.cur.p)}</b></td>${sp.has ? `<td>${delta(r.cur.p, r.prev?.p, 'pos')}</td>` : ''}<td class="sp">${r.pos.some(v => v != null) ? spark([{ values: r.pos, color: 'var(--pos)', invert: true }], 140, 30) : '<span class="muted">No impressions</span>'}</td>
        <td>${fmt.pos(r.last)}</td><td>${fmt.int(r.cur.c)}</td>${sp.has ? `<td>${delta(r.cur.c, r.prev?.c, 'rel')}</td>` : ''}<td>${fmt.int(r.cur.i)}</td>`;
    return `<tr class="wr${open ? ' on' : ''}" data-a="wOpen" data-id="${esc(id)}" style="cursor:pointer"><td class="k"><b>${esc(r.q)}</b></td><td><a class="nm" href="#site-${slug(r.site)}">${avatar(r.site)}${esc(siteLabel(r.site))}</a></td>${main}
      <td><button class="ghost icon" data-a="wDel" data-u="${esc(r.site)}" data-q="${esc(r.q)}" aria-label="Stop tracking" title="Stop tracking">×</button></td></tr>
      ${open && r.state === 'ok' ? `<tr class="sub"><td colspan="${sp.has ? 10 : 8}"><div class="chartbox" id="wchart"></div></td></tr>` : ''}`;
  }).join('')}</tbody></table></div>
  <p class="muted" style="font-size:13px;margin-top:10px">Position is the average for the period, weighted by impressions. Days without impressions are gaps. Click a row for the full chart.</p>`;
}

function vConnect() {
  const live = S.mode === 'gsc';
  const origin = location.origin && location.origin !== 'null' ? location.origin : 'https://YOUR-NAME.github.io';
  return `<div class="head"><div><h1>Connect Search Console</h1><p class="sub">${live ? (S.needAuth ? 'Your Google session ended. Reconnect to sync.' : `Connected · ${S.sites.length} properties`) : 'You are looking at demo data with made-up sites.'}</p></div></div>
  <div class="two" style="margin-top:0">
    <div class="panel"><h2>Your Google account</h2>
      <form id="connForm" style="display:grid;gap:12px">
        <label class="f">OAuth client ID <input type="text" id="clientId" value="${esc(S.clientId)}" placeholder="1234567890-abc.apps.googleusercontent.com" autocomplete="off" spellcheck="false"></label>
        <div class="row"><button class="btn">${live && !S.needAuth ? 'Reconnect' : 'Connect Google account'}</button>
        ${live ? '<button type="button" class="ghost" data-a="signout">Disconnect and use demo</button>' : '<button type="button" class="ghost" data-a="demo">Reload demo data</button>'}</div>
      </form>
      <p class="muted" style="font-size:14px;margin:14px 0 0">Read-only access (<code>webmasters.readonly</code>). Data goes straight from Google to this browser and is cached here in IndexedDB. Nothing is sent anywhere else.</p>
    </div>
    <div class="panel"><h2>One-time setup in Google Cloud</h2><ol class="steps">
      <li>Open <a href="https://console.cloud.google.com/apis/library/searchconsole.googleapis.com" target="_blank" rel="noopener">Google Search Console API</a> and enable it for a project.</li>
      <li>Set up the <a href="https://console.cloud.google.com/apis/credentials/consent" target="_blank" rel="noopener">OAuth consent screen</a>: External, add yourself and teammates as test users.</li>
      <li>Create <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noopener">credentials</a> → OAuth client ID → Web application.</li>
      <li>Under Authorized JavaScript origins add <code>${esc(origin)}</code> (and <code>http://localhost:8080</code> for local work).</li>
      <li>Paste the client ID here and connect.</li></ol></div>
  </div>
  <div class="panel" style="margin-top:16px"><h2>Cache</h2><div class="row"><span class="muted">Daily data for ${S.data.size} sites is stored in this browser. It refreshes every 6 hours or when you press refresh.</span><button class="ghost" data-a="clearcache">Clear cached data</button></div></div>
  <div class="panel" style="margin-top:16px"><h2>Backup settings</h2><div class="row"><span class="muted">Tags, pins, notes, brand words, alert rules, filters and preferences in one file. Your Google sign-in is not included.</span>
    <button class="ghost" data-a="exportSettings">Export settings</button><button class="ghost" data-a="importSettings">Import settings</button>
    <input type="file" id="importFile" data-c="importFile" accept=".json,application/json" hidden></div></div>`;
}

// ---------- routing & render ----------
// ---------- date range picker ----------
let DP = null;
const presetLabel = n => PERIODS.find(p => p[0] === n)?.[1] || `Last ${n} days`;
function periodText() {
  const sp = span(), R = S.range, C = S.cmp;
  const main = R.preset === 'custom' ? fmtRange(sp.start, sp.end) : presetLabel(R.preset);
  const vs = !sp.has ? '' : C.mode === 'prev' ? 'vs previous' : C.mode === 'yoy' ? 'vs last year' : t('vs ', 'против ', 'проти ') + fmtRange(sp.pstart, sp.pend);
  return { main, vs };
}
function updatePeriodBtn() { const t = periodText(); $('period').innerHTML = `<span>${esc(t.main)}</span>${t.vs ? `<small>${esc(t.vs)}</small>` : ''}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10l5 5 5-5" fill="none" stroke="currentColor" stroke-width="2"/></svg>`; }
function openDP() {
  const sp = span();
  DP = { preset: S.range.preset, start: sp.start, end: sp.end, mode: S.cmp.mode, cs: S.cmp.start || sp.pstart || addDays(sp.start, -sp.n), ce: S.cmp.end || sp.pend || addDays(sp.start, -1) };
  drawDP(); $('dp').hidden = false; $('openDP').setAttribute('aria-expanded', 'true');
}
function closeDP() { $('dp').hidden = true; $('openDP')?.setAttribute('aria-expanded', 'false'); DP = null; }
function drawDP() {
  const L = latest(), E = earliest(), d = DP;
  if (d.preset !== 'custom') { d.end = L; d.start = addDays(L, -(d.preset - 1)); }
  const n = daysBetween(d.start, d.end);
  const prevS = addDays(d.start, -n), prevE = addDays(d.start, -1);
  const cmpTxt = { prev: fmtRange(prevS, prevE), yoy: fmtRange(shiftYear(d.start, -1), shiftYear(d.end, -1)), custom: '', none: '' };
  const di = (id, v) => `<input type="date" id="${id}" data-c="${id}" value="${v}" min="${E}" max="${L}">`;
  $('dp').innerHTML = `<div class="dpp">
    <div class="dpl">${PERIODS.map(([k, l]) => `<button type="button" class="${d.preset === k ? 'on' : ''}" data-a="dpPreset" data-k="${k}">${l}</button>`).join('')}
      <button type="button" class="${d.preset === 'custom' ? 'on' : ''}" data-a="dpPreset" data-k="custom">Custom</button></div>
    <div class="dpr">
      <h3>Date range <span class="muted">${n} day${n > 1 ? 's' : ''}</span></h3>
      <div class="dpd">${di('dpS', d.start)}<span>–</span>${di('dpE', d.end)}</div>
      <h3>Compare to</h3>
      <div class="dpc">${CMPS.map(([k, l]) => `<label><input type="radio" name="dpm" data-c="dpMode" value="${k}" ${d.mode === k ? 'checked' : ''}> ${l}${cmpTxt[k] ? ` <span class="muted">${esc(cmpTxt[k])}</span>` : ''}</label>`).join('')}</div>
      ${d.mode === 'custom' ? `<div class="dpd">${di('dpCS', d.cs)}<span>–</span>${di('dpCE', d.ce)}</div>` : ''}
      <p class="muted dpn">Data runs ${shortDate(E)} – ${shortDate(L)}. Google adds each day about two days late.</p>
      <div class="row" style="justify-content:flex-end"><button type="button" class="ghost" data-a="dpCancel">Cancel</button><button type="button" class="btn" data-a="dpApply">Apply</button></div>
    </div></div>`;
}
function applyDP() {
  const d = DP, oldKey = span().key;
  S.range = d.preset === 'custom' ? { preset: 'custom', start: d.start <= d.end ? d.start : d.end, end: d.start <= d.end ? d.end : d.start } : { preset: d.preset, start: '', end: '' };
  S.cmp = { mode: d.mode, start: d.mode === 'custom' ? d.cs : '', end: d.mode === 'custom' ? d.ce : '' };
  LS.set('range', S.range); LS.set('cmp', S.cmp);
  closeDP(); updatePeriodBtn();
  if (span().key === oldKey) return;
  statC.clear(); bdCache.clear(); S.detail.rows = null; S.wdata.clear();
  render(); sync();
}

// ---------- filters ----------
let FP = null;
function updateFiltBtn() { const n = fCount(); $('openFP').innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16l-6 8v5l-4 2v-7z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>Filters${n ? ` <b class="cnt">${n}</b>` : ''}`; $('openFP').classList.toggle('on', !!n); }
function openFP() { closeDP(); FP = { ...S.filt }; drawFP(); $('fp').hidden = false; }
function closeFP() { $('fp').hidden = true; FP = null; }
function drawFP() {
  const f = FP, opt = (list, v) => list.map(([k, l]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${l}</option>`).join('');
  $('fp').innerHTML = `<div class="fpp">
    <label class="f">Search type <select data-c="fpType">${opt(FTYPES, f.type)}</select></label>
    <label class="f">Country <select data-c="fpCountry"><option value="">All countries</option>${opt(ALL_COUNTRIES.map(k => [k, cName(k)]).sort((a, b) => a[1].localeCompare(b[1], getLocale())), f.country)}</select></label>
    <label class="f">Device <select data-c="fpDevice">${opt(DEVICES, f.device)}</select></label>
    <label class="f">Page URL <input type="text" data-c="fpPage" value="${esc(f.page)}" placeholder="blog, /regex/ or !exclude" autocomplete="off" spellcheck="false"></label>
    <label class="f">Query <input type="text" data-c="fpQuery" value="${esc(f.query || '')}" placeholder="price, /цена|price/ or !brand" autocomplete="off" spellcheck="false"></label>
    <p class="muted dpn">Text matches anywhere, <code>/…/</code> is a regular expression, <code>!</code> in front excludes. Filters apply to every site, chart and table. A query filter leaves out the rare queries Google hides, so totals get smaller.</p>
    <div class="row" style="justify-content:space-between"><button type="button" class="ghost" data-a="fpReset">Clear all</button>
      <span class="row"><button type="button" class="ghost" data-a="fpCancel">Cancel</button><button type="button" class="btn" data-a="fpApply">Apply</button></span></div></div>`;
}
function applyFilt(f) {
  const old = fKey();
  const bad = regexError(f.page) || regexError(f.query);
  if (bad) return toast('Not a valid regular expression: ' + bad);
  S.filt = { type: f.type || 'web', country: f.country || '', device: f.device || '', page: (f.page || '').trim(), query: (f.query || '').trim() };
  LS.set('filt', S.filt); closeFP(); updateFiltBtn();
  if (fKey() === old) return;
  resetData(); render(); sync();
}

// ---------- sitemaps and indexing ----------
async function loadSitemaps(force) {
  const M = S.sm;
  if (M.loading || (!force && M.at && Date.now() - M.at < 30 * 6e4)) return;
  M.loading = true; M.rows = new Map(); render();
  const redraw = debounce(() => { if (route().name === 'indexing') render(); }, 200);
  await pool(S.sites, 4, async s => {
    try { M.rows.set(s.siteUrl, { list: await P.sitemaps(s.siteUrl) }); }
    catch (e) { if (e instanceof AuthError) S.needAuth = true; M.rows.set(s.siteUrl, { err: e.message }); }
  }, redraw);
  M.loading = false; M.at = Date.now(); render();
}
function indexRows() {
  const M = S.sm, num = v => Number(v || 0);
  const rows = S.sites.filter(s => filtered(true).includes(s)).map(s => {
    const r = M.rows.get(s.siteUrl), list = r?.list || [];
    const sub = list.reduce((a, m) => a + (m.contents || []).reduce((b, c) => b + num(c.submitted), 0), 0);
    const errs = list.reduce((a, m) => a + num(m.errors), 0), warns = list.reduce((a, m) => a + num(m.warnings), 0);
    const last = list.map(m => m.lastDownloaded).filter(Boolean).sort().pop();
    const stale = last && Date.now() - Date.parse(last) > 14 * 864e5;
    const status = !r ? 'wait' : r.err ? 'err' : !list.length ? 'none' : errs ? 'bad' : stale ? 'stale' : warns ? 'warn' : 'ok';
    return { s, r, list, sub, errs, warns, last, status };
  });
  const order = { err: 0, bad: 1, none: 2, stale: 3, warn: 4, ok: 5, wait: 6 };
  rows.sort((a, b) => order[a.status] - order[b.status] || siteLabel(a.s.siteUrl).localeCompare(siteLabel(b.s.siteUrl)));
  return rows;
}
function vIndexing() {
  if (!S.sites.length) return waiting('Indexing');
  const M = S.sm, rows = indexRows();
  if (!M.at && !M.loading) after.push(() => loadSitemaps());
  const num = v => Number(v || 0);
  const when = t => t ? shortDate(t.slice(0, 10)) + ' ' + t.slice(0, 4) : '—';
  const label = { ok: ['PASS', 'OK'], warn: ['PARTIAL', 'Warnings'], stale: ['PARTIAL', 'Not read 14+ days'], none: ['FAIL', 'No sitemap'], bad: ['FAIL', 'Errors'], err: ['FAIL', 'Failed to load'], wait: ['', 'Loading…'] };
  const cnt = k => rows.filter(x => x.status === k).length;
  const issues = cnt('bad') + cnt('none') + cnt('stale') + cnt('err');
  return `<div class="head"><div><h1>${M.loading ? 'Checking sitemaps…' : issues ? `${issues} site${issues > 1 ? 's' : ''} need attention` : 'All sitemaps look healthy'}</h1>
    <p class="sub">Sitemaps submitted in Search Console. Google's API does not report page indexing counts; use Inspect URL for single pages.</p></div>
    <div class="row"><input type="search" class="search" data-i="q" placeholder="Filter sites" value="${esc(S.q)}" aria-label="Filter sites"><button class="ghost" data-a="smRefresh" ${M.loading ? 'disabled' : ''}>Refresh</button>${M.at ? expBtns('indexing') : ''}</div></div>
  <div class="panel scroll" style="padding:4px 8px"><table class="t"><thead><tr><th>Site</th><th>Status</th><th>Sitemaps</th><th>Submitted URLs</th><th>Errors</th><th>Warnings</th><th>Last read by Google</th></tr></thead><tbody>
  ${rows.map(x => `<tr class="smr" data-a="smToggle" data-u="${esc(x.s.siteUrl)}" style="cursor:pointer"><td><span class="nm">${avatar(x.s.siteUrl)}${esc(siteLabel(x.s.siteUrl))}</span></td>
    <td><span class="vd ${label[x.status][0]}">${label[x.status][1]}</span></td><td>${x.r ? x.list.length : ''}</td><td>${x.r ? fmt.int(x.sub) : ''}</td>
    <td>${x.errs ? `<span class="d down">${x.errs}</span>` : x.r ? '0' : ''}</td><td>${x.warns || (x.r ? '0' : '')}</td><td>${x.r?.err ? `<span class="muted">${esc(x.r.err)}</span>` : when(x.last)}</td></tr>
    ${M.open.has(x.s.siteUrl) && x.list.length ? x.list.map(m => `<tr class="sub"><td colspan="2" style="padding-left:48px"><a href="${esc(m.path)}" target="_blank" rel="noopener">${esc(m.path.replace(/^https?:\/\/[^/]+/, '') || m.path)}</a>${m.isPending ? ' <span class="nb">pending</span>' : ''}${m.isSitemapsIndex ? ' <span class="nb">index</span>' : ''}</td>
      <td></td><td>${fmt.int((m.contents || []).reduce((b, c) => b + num(c.submitted), 0))}</td><td>${num(m.errors) ? `<span class="d down">${m.errors}</span>` : '0'}</td><td>${num(m.warnings)}</td><td>${when(m.lastDownloaded)}</td></tr>`).join('') : ''}`).join('')}
  </tbody></table></div>`;
}

// ---------- keep the Google session alive ----------
// Google gives browser apps a one-hour token and no silent refresh. So when it is about to run out,
// the next click renews it: Google's window opens and closes by itself for an account that already agreed.
let renewing = false, renewAfter = 0;
document.addEventListener('pointerdown', e => {
  if (S.mode !== 'gsc' || renewing || Date.now() < renewAfter || !S.clientId) return;
  if (tokenLeft() > 10 * 6e4) return;
  if (e.target.closest('[data-a=reauth], [data-a=rpGa], #connForm, #inspForm')) return;
  renewing = true;
  const was = S.needAuth;
  signIn(S.clientId).then(() => { S.needAuth = false; S.error = ''; updateChrome(); if (was) sync(); })
    .catch(() => { renewAfter = Date.now() + 5 * 6e4; })
    .finally(() => { renewing = false; });
}, true);

const Speed = speedPage({ S, provider: () => P, sites: () => filtered(true), avatar, waiting, expBtns, render: () => render(), updateChrome: () => updateChrome(), isOpen: () => route().name === 'speed', toast: m => toast(m) });
const Serp = serpPage({ S, provider: () => P, matchSite, expBtns, render: () => render(), updateChrome: () => updateChrome(), isOpen: () => route().name === 'serp', toast: m => toast(m), copyText });
const Report = reportPage({ S, provider: () => P, sites: () => filtered(false), notesFor, brandRe, latest, earliest, updateChrome: () => updateChrome(), toast: m => toast(m) });
function vReport(r) {
  const html = Report.view(r);
  if (!html) return S.sites.length && !S.syncing ? '<h1>Site not found</h1><p><a href="#sites">Back to all sites</a></p>' : waiting('Report');
  after.push(() => Report.mount($('rp')));
  return html;
}
const ROUTES = { dashboard: vDash, sites: vSites, site: vSite, movers: vMovers, alerts: vAlerts, ai: vAI, tracked: vWatch, inspect: vInspect, indexing: vIndexing, speed: Speed.view, serp: Serp.view, report: vReport, connect: vConnect };
function route() {
  const h = decodeURIComponent(location.hash.slice(1));
  if (h.startsWith('site-')) return { name: 'site', slug: h.slice(5) };
  if (h.startsWith('report-')) return { name: 'report', slug: h.slice(7) };
  return { name: ROUTES[h] ? h : 'dashboard' };
}

function updateChrome() {
  const n = S.sites.length ? alertsList().length : 0, b = $('alertN');
  b.hidden = !n; b.textContent = n;
  const w = $('watchN'); if (w) { w.hidden = !S.watch.length; w.textContent = S.watch.length; }
  const acct = $('acct');
  acct.textContent = S.mode === 'gsc' ? (S.needAuth ? 'Reconnect Google' : 'Search Console') : 'Demo data';
  acct.classList.toggle('live', S.mode === 'gsc' && !S.needAuth);
  let html = '';
  if (S.mode === 'demo' && route().name !== 'connect') html = `<div class="banner"><span>Demo data: ${S.sites.length || 34} made-up sites.</span><a class="btn" href="#connect">Connect your Search Console</a></div>`;
  else if (S.needAuth) html = `<div class="banner"><span>Google session ended. Showing cached data.</span><button class="btn" data-a="reauth">Reconnect Google</button></div>`;
  if (S.error) html += `<div class="banner err"><span>${esc(S.error)}</span><button class="ghost" data-a="dismiss">Dismiss</button></div>`;
  $('banner').innerHTML = html;
}

function render() {
  if (route().name === 'report' && Report.keep(route())) { updateChrome(); return; }
  cleanups.forEach(f => f()); cleanups = []; after = [];
  const r = route(), a = document.activeElement;
  const focus = a && a.id && view.contains(a) ? { id: a.id, sel: 'selectionStart' in a ? [a.selectionStart, a.selectionEnd] : null } : null;
  document.querySelectorAll('#nav a').forEach(el => el.classList.toggle('on', el.dataset.r === r.name || (r.name === 'site' && el.dataset.r === 'sites')));
  view.innerHTML = ROUTES[r.name](r);
  after.forEach(f => f());
  if (focus) { const e = $(focus.id); if (e) { e.focus(); try { focus.sel && e.setSelectionRange(...focus.sel); } catch {} } }
  updateChrome();
}

// ---------- actions ----------
let toastT;
function toast(msg) { const t = $('toast'); t.textContent = tr(msg); t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2600); }
async function copyText(text, what) {
  try { await navigator.clipboard.writeText(text); toast(`${what} copied`); } catch { toast('Copy was blocked by the browser'); }
}

function resetData() { Speed.reset(); Serp.reset(); Report.reset(); S.ai.key = ''; S.data.clear(); statC.clear(); bdCache.clear(); insCache.clear(); S.wdata.clear(); S.detail.rows = null; S.detail.site = null; }
function switchMode(mode) {
  S.mode = mode; LS.set('mode', mode);
  P = mode === 'gsc' ? gscProvider() : demoProvider();
  S.sites = []; resetData(); loadPrefs();
  S.sm = { rows: new Map(), loading: false, at: 0, open: new Set() };
}

async function connect(id) {
  id = (id || S.clientId || '').trim();
  if (!/\.apps\.googleusercontent\.com$/.test(id)) return toast('Paste an OAuth client ID ending in .apps.googleusercontent.com');
  S.clientId = id; LS.set('clientId', id);
  try {
    await signIn(id);
    S.needAuth = false; S.error = '';
    if (S.mode !== 'gsc') { switchMode('gsc'); location.hash = '#sites'; }
    render(); sync();
  } catch (e) { S.error = e.message; render(); }
}

const ACT = {
  fpReset: () => { FP = { type: 'web', country: '', device: '', page: '', query: '' }; drawFP(); },
  fpCancel: () => closeFP(),
  fpApply: () => applyFilt(FP),
  smRefresh: () => loadSitemaps(true),
  smToggle: el => { const u = el.dataset.u, o = S.sm.open; o.has(u) ? o.delete(u) : o.add(u); render(); },
  dp: () => openDP(),
  dpPreset: el => { const k = el.dataset.k; DP.preset = k === 'custom' ? 'custom' : +k; drawDP(); },
  dpCancel: () => closeDP(),
  dpApply: () => applyDP(),
  tag: el => { S.tag = S.tag === el.dataset.t ? '' : el.dataset.t; LS.set('tag:' + S.mode, S.tag); render(); },
  layout: el => { S.layout = el.dataset.v; LS.set('layout', S.layout); render(); },
  sort: el => { const k = el.dataset.k; S.sort = S.sort.key === k ? { key: k, dir: -S.sort.dir } : { key: k, dir: k === 'name' || k === 'position' ? 1 : -1 }; LS.set('sort', S.sort); render(); },
  pin: el => { const u = el.dataset.u; S.pins.has(u) ? S.pins.delete(u) : S.pins.add(u); savePins(); render(); },
  edittags: el => openTags(el.dataset.u),
  rmtag: el => { const u = S.dlgSite; S.tags[u] = tagsOf(u).filter(t => t !== el.dataset.t); saveTags(); drawTagDlg(); render(); },
  addtag: el => addTag(el.dataset.t),
  dlgclose: () => { $('dlg').hidden = true; },
  metric: el => { const k = el.dataset.k, on = S.detail.on; on[k] = !on[k]; if (!Object.values(on).some(Boolean)) on[k] = true; LS.set('detailOn', on); render(); },
  dim: el => { const k = el.dataset.k; S.detail.dim = k; S.detail.rows = null; S.detail.sort = { key: isIns(k) ? INS_SPEC[k].sort : 'c', dir: -1 }; render(); },
  notes: el => openNotes(el.dataset.u),
  noteDel: el => { S.notes = S.notes.filter(n => n.id !== el.dataset.id); saveNotes(); drawNotes(); render(); },
  exportSettings: () => exportSettings(),
  importSettings: () => $('importFile').click(),
  dsort: el => { const k = el.dataset.k, D = S.detail; D.sort = D.sort.key === k ? { key: k, dir: -D.sort.dir } : { key: k, dir: k === 'k' || k === 'p' ? 1 : -1 }; paintBd(); },
  mapMode: el => { S.detail.map = el.dataset.k; paintBd(); },
  watch: el => { toggleWatch(el.dataset.u, el.dataset.q); document.querySelectorAll('.star').forEach(b => { if (b.dataset.u === el.dataset.u && b.dataset.q === el.dataset.q) { const on = watched(b.dataset.u, b.dataset.q); b.classList.toggle('on', on); b.title = b.ariaLabel = tr(on ? 'Stop tracking' : 'Track this query'); } }); },
  exp: el => exportAs(el.dataset.k, el.dataset.f),
  aiWeb: () => applyFilt({ ...S.filt, type: 'web' }),
  aiSite: el => { S.detail.dim = 'ai'; S.detail.rows = null; S.detail.sort = { key: 'i', dir: -1 }; location.hash = '#site-' + slug(el.dataset.u); },
  anomOpen: el => openWhy(el.dataset.u, el.dataset.d),
  anomClose: () => { S.why = null; const w = $('why'); if (w) w.hidden = true; },
  anomGo: el => { S.whyPick = { site: el.dataset.u, date: el.dataset.d }; location.hash = '#site-' + slug(el.dataset.u); },
  inspLoad: () => loadTopPages(),
  wOpen: (el, e) => { if (e.target.closest('a,button')) return; S.wopen = S.wopen === el.dataset.id ? '' : el.dataset.id; render(); },
  wDel: el => { toggleWatch(el.dataset.u, el.dataset.q); render(); },
  inspStop: () => { S.inspect.stop = true; },
  inspShow: el => { S.inspect.show = el.dataset.v; render(); },
  groupsEdit: () => openGroups(),
  groupAdd: () => { readGroups(); S.dlgGroups.push({ name: '', rule: '' }); drawGroups(); $('groupForm').querySelectorAll('[name=gn]')[S.dlgGroups.length - 1]?.focus(); },
  groupDel: el => { readGroups(); S.dlgGroups.splice(+el.dataset.n, 1); drawGroups(); },
  groupAuto: () => { S.groups = []; saveGroups(); $('dlg').hidden = true; insCache.clear(); S.detail.rows = null; render(); },
  groupChart: el => { const g = (S.detail.rows || []).find(r => r.key === el.dataset.n); if (g?.api) { applyFilt({ ...S.filt, page: g.api }); toast(`Showing only “${g.key}”. Clear it in Filters.`); window.scrollTo({ top: 0, behavior: 'smooth' }); } },
  mv: el => { S.mv[el.dataset.k] = el.dataset.v; LS.set('mv', S.mv); render(); },
  reauth: () => connect(),
  signout: () => { signOut(); S.needAuth = false; switchMode('demo'); location.hash = '#dashboard'; render(); sync(); },
  demo: () => { switchMode('demo'); render(); sync(); },
  clearcache: async () => { await idbClear('series'); resetData(); toast('Cache cleared'); sync({ force: true }); },
  dismiss: () => { S.error = ''; updateChrome(); },
  palgo: el => goPal(+el.dataset.n),
  ...Speed.act,
  ...Serp.act,
  ...Report.act,
};
const INP = {
  ...Speed.inp,
  ...Serp.inp,
  ...Report.inp,
  q: debounce(el => { S.q = el.value; render(); }, 120),
  dq: debounce(el => { S.detail.q = el.value; el.classList.toggle('bad', !!regexError(el.value)); el.title = regexError(el.value); paintBd(); }, 120),
  inspText: el => { S.inspect.text = el.value; const b = document.querySelector('#inspForm .btn'); if (b && !S.inspect.running) { const n = [...new Set(el.value.split(/\s+/).filter(u => /^https?:\/\/\S+$/.test(u)))].length; b.textContent = tr('Inspect' + (n > 1 ? ' ' + fmt.int(Math.min(n, 2000)) + ' URLs' : '')); } },
};
const CHG = {
  sortSel: el => { const k = el.value; S.sort = { key: k, dir: k === 'name' || k === 'position' ? 1 : -1 }; LS.set('sort', S.sort); render(); },
  cmp: el => { S.detail.compare = el.checked; render(); },
  dpS: el => { if (el.value) { DP.start = el.value; DP.preset = 'custom'; drawDP(); } },
  dpE: el => { if (el.value) { DP.end = el.value; DP.preset = 'custom'; drawDP(); } },
  dpCS: el => { if (el.value) { DP.cs = el.value; drawDP(); } },
  dpCE: el => { if (el.value) { DP.ce = el.value; drawDP(); } },
  dpMode: el => { DP.mode = el.value; drawDP(); },
  quick: el => { const v = quickRe(el.value, el.dataset.u); S.detail.q = v; const q = $('dq'); if (q) q.value = v; paintBd(); },
  brand: el => { S.brands[el.dataset.u] = el.value.trim(); saveBrands(); render(); },
  importFile: el => { if (el.files[0]) importSettings(el.files[0]); el.value = ''; },
  fpType: el => { FP.type = el.value; },
  fpCountry: el => { FP.country = el.value; },
  fpDevice: el => { FP.device = el.value; },
  fpPage: el => { FP.page = el.value; },
  fpQuery: el => { FP.query = el.value; },
  showUpd: el => { S.showUpd = el.checked; LS.set('showUpd', S.showUpd); render(); },
  mvMin: el => { S.mv.min = Math.max(0, +el.value || 0); LS.set('mv', S.mv); render(); },
  arMetric: el => { S.rule.metric = el.value; saveRule(); },
  arDrop: el => { S.rule.drop = Math.min(100, Math.max(1, +el.value || 30)); saveRule(); },
  arWin: el => { S.rule.window = +el.value; saveRule(); },
  arMin: el => { S.rule.min = Math.max(0, +el.value || 0); saveRule(); },
  inspSite: el => { S.inspect.site = el.value; render(); },
  inspTop: el => { S.inspect.top = +el.value; },
  ...Speed.chg,
  ...Serp.chg,
  ...Report.chg,
};
function saveRule() { LS.set('rule', S.rule); render(); }

function bdRows() {
  const k = S.detail.dim;
  const val = (r, c) => c === 'k' ? r.key : c === 'w' ? r.w.join(' ') : c === 'ctr' || c === 'exp' || c === 'share' ? pct(r[c]) : c === 'st' && k === 'gaps' ? tr(GAP_DO[r.st]) : c === 'ch' ? (r[c] * 100).toFixed(0)
    : c === 'dc' ? r.c - (r.pc ?? 0) : c === 'di' ? r.i - (r.pi ?? 0) : c === 'sh' ? (r.sh == null ? '' : pct(r.sh)) : c === 'dp' ? (r.p && r.pp ? (r.p - r.pp).toFixed(1) : '') : c === 'p' ? (r.p ? (+r.p).toFixed(1) : '') : r[c] ?? '';
  if (isIns(k)) return bdVisible().map(r => Object.fromEntries(INS_SPEC[k].cols.filter(([c]) => c !== 'act' && (span().has || !['dc', 'dp', 'di'].includes(c))).map(([c, l]) => [l.replace('Δ', 'change ').toLowerCase().replace(/[^a-z0-9а-яіїєґ]+/gi, '_').replace(/^_|_$/g, '') || c, val(r, c)])
    .concat(k === 'cannib' ? [['pages_list', r.pages.map(x => x.page).join(' ')]] : k === 'gaps' ? [['page_shown', r.page], ['better_page', r.alt], ['all_queries', r.qs.map(q => q.q).join('; ')]] : k === 'snip' ? [['top_queries', r.qs.map(q => q.q).join('; ')]] : k === 'groups' ? [['rule', r.rule]] : [])));
  return bdVisible().map(r => ({ [S.detail.dim]: S.detail.dim === 'country' ? cName(r.key) : r.key, ...(S.detail.dim === 'country' ? { code: r.key } : {}), clicks: r.c, clicks_prev: r.pc ?? '', impressions: r.i, ctr: (r.ctr * 100).toFixed(2), position: r.p ? r.p.toFixed(1) : '', position_prev: r.pp ? r.pp.toFixed(1) : '' })); }
function siteRows() {
  return sorted(filtered(true)).map(s => { const x = st(s.siteUrl); return { site: s.siteUrl, tags: tagsOf(s.siteUrl).join('; '), clicks: x?.cur.clicks ?? '', clicks_prev: x?.prev.clicks ?? '', impressions: x?.cur.impressions ?? '', impressions_prev: x?.prev.impressions ?? '', ctr: x ? (x.cur.ctr * 100).toFixed(2) : '', position: x ? x.cur.position.toFixed(1) : '', position_prev: x ? x.prev.position.toFixed(1) : '' }; });
}

async function runInspect() {
  const I = S.inspect;
  const urls = [...new Set(I.text.split(/\s+/).map(s => s.trim()).filter(u => /^https?:\/\/\S+$/.test(u)))].slice(0, 2000);
  if (!urls.length) return toast('Paste one or more full URLs starting with https://');
  if (S.mode === 'gsc' && !hasToken()) {
    // Called from the Inspect click, so Google may open its sign-in popup here.
    try { await signIn(S.clientId); S.needAuth = false; S.error = ''; updateChrome(); }
    catch (e) { return toast('Reconnect Google to inspect URLs: ' + e.message); }
  }
  I.results = urls.map(url => ({ url, status: 'wait' })); I.running = true; I.stop = false; I.show = ''; render();
  const save = debounce(saveInsp, 2000);
  const redraw = debounce(() => { if (route().name === 'inspect') render(); save(); }, 300);
  let quotaHit = false;
  await pool(urls, 3, async (url, k) => {
    const x = I.results[k];
    if (I.stop || quotaHit) { x.status = 'err'; x.err = quotaHit ? 'Daily quota reached' : 'Stopped'; return; }
    const site = I.site || matchSite(url);
    if (!site) { x.status = 'err'; x.err = 'No matching property in this account'; return; }
    x.started = true;
    try { const r = await P.inspect(site, url); x.status = 'ok'; x.site = site; x.r = r.inspectionResult; bumpQuota(site); }
    catch (e) { if (e instanceof AuthError) S.needAuth = true; if (/quota/i.test(e.message)) quotaHit = true; x.status = 'err'; x.err = e.message; }
  }, redraw);
  I.running = false; render(); saveInsp();
  if (quotaHit) toast('Google’s daily inspection limit was reached. The rest can be checked tomorrow.');
}
async function loadTopPages() {
  const I = S.inspect;
  if (!I.site) return toast('Choose a property first');
  try {
    const sp = span(), rows = await P.breakdown(I.site, 'page', sp.start, sp.end, { type: 'web' }, I.top);
    const urls = rows.sort((a, b) => b.c - a.c || b.i - a.i).slice(0, I.top).map(r => r.key);
    I.text = urls.join('\n'); render();
    toast(`${urls.length} pages loaded, sorted by clicks`);
  } catch (e) { toast(e.message); }
}

// ---------- tag dialog ----------
function openTags(u) { S.dlgSite = u; drawTagDlg(); $('dlg').hidden = false; $('tagIn')?.focus(); }
function drawTagDlg() {
  const u = S.dlgSite, t = tagsOf(u), others = allTags().filter(x => !t.includes(x));
  $('dlgBody').innerHTML = `<h2>Tags for ${esc(siteLabel(u))}</h2>
    <div class="tags">${t.map(x => `<button class="tag" style="--h:${hue(x)}" data-a="rmtag" data-t="${esc(x)}" title="Remove tag">${esc(x)} ×</button>`).join('') || '<span class="muted">No tags yet</span>'}</div>
    <form id="tagForm" class="row" style="margin-top:14px"><input type="text" id="tagIn" placeholder="New tag, e.g. Clinics" autocomplete="off" style="flex:1"><button class="btn">Add</button></form>
    ${others.length ? `<p class="muted" style="margin:14px 0 6px;font-size:14px">Existing tags</p><div class="tags">${others.map(x => `<button class="tag" style="--h:${hue(x)}" data-a="addtag" data-t="${esc(x)}">+ ${esc(x)}</button>`).join('')}</div>` : ''}
    <div class="row" style="justify-content:flex-end;margin-top:18px"><button class="ghost" data-a="dlgclose">Done</button></div>`;
}
function addTag(name) {
  name = String(name || '').trim().slice(0, 40);
  if (!name) return;
  const u = S.dlgSite;
  if (!tagsOf(u).includes(name)) { S.tags[u] = [...tagsOf(u), name]; saveTags(); }
  drawTagDlg(); render(); $('tagIn')?.focus();
}

// ---------- command palette ----------
let palIdx = 0, palItems = [];
function openPal() { $('pal').hidden = false; $('palQ').value = ''; palIdx = 0; palRender(); $('palQ').focus(); }
function closeOverlays() { $('pal').hidden = true; $('dlg').hidden = true; if (DP) closeDP(); if (FP) closeFP(); }
function palRender() {
  const q = $('palQ').value.toLowerCase().trim();
  const pages = [['Dashboard', '#dashboard'], ['Sites', '#sites'], ['Movers', '#movers'], ['Alerts', '#alerts'], ['AI Overviews and AI Mode', '#ai'], ['Tracked queries', '#tracked'], ['Inspect URL', '#inspect'], ['Indexing', '#indexing'], ['Google results', '#serp'], ['Report', '#report'], ['Connect and settings', '#connect']];
  palItems = [
    ...S.sites.filter(s => !q || s.siteUrl.toLowerCase().includes(q)).slice(0, 40).map(s => ({ label: siteLabel(s.siteUrl), href: '#site-' + slug(s.siteUrl), hint: st(s.siteUrl) ? fmt.compact(st(s.siteUrl).cur.clicks) + ' clicks' : '' })),
    ...pages.filter(([l]) => !q || l.toLowerCase().includes(q)).map(([label, href]) => ({ label, href, hint: 'Page' })),
  ];
  palIdx = Math.max(0, Math.min(palIdx, palItems.length - 1));
  $('palList').innerHTML = palItems.map((it, i) => `<li class="${i === palIdx ? 'on' : ''}" data-a="palgo" data-n="${i}">${esc(it.label)}<small>${esc(it.hint)}</small></li>`).join('') || '<li class="muted">Nothing found</li>';
  $('palList').querySelector('.on')?.scrollIntoView({ block: 'nearest' });
}
function goPal(i) { const it = palItems[i]; if (!it) return; closeOverlays(); location.hash = it.href; }

// ---------- events ----------
document.addEventListener('click', e => {
  const el = e.target.closest('[data-a]');
  if (el && ACT[el.dataset.a]) { e.preventDefault(); ACT[el.dataset.a](el, e); return; }
  if (e.target.classList.contains('overlay')) closeOverlays();
});
document.addEventListener('input', e => { const el = e.target; if (el.dataset?.i && INP[el.dataset.i]) INP[el.dataset.i](el); });
document.addEventListener('change', e => { const el = e.target; if (el.dataset?.c && CHG[el.dataset.c]) CHG[el.dataset.c](el); });
document.addEventListener('submit', e => {
  e.preventDefault();
  if (e.target.id === 'tagForm') addTag($('tagIn').value);
  if (e.target.id === 'connForm') connect($('clientId').value);
  if (e.target.id === 'inspForm') runInspect();
  if (e.target.id === 'noteForm') addNote();
  if (e.target.id === 'groupForm') saveGroupDlg();
  if (e.target.id === 'watchForm') addWatchForm();
  if (e.target.id === 'spKeyForm') Speed.saveKey($('spKey').value);
  if (e.target.id === 'seForm') Serp.submit();
  if (e.target.id === 'seKeyForm') Serp.saveKey($('seKey').value, $('seZone').value);
  if (e.target.id === 'seMineForm') Serp.setMine($('seMine').value);
});
document.addEventListener('keydown', e => {
  const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || !!document.activeElement?.isContentEditable;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openPal(); return; }
  if (e.key === '/' && !typing) { e.preventDefault(); openPal(); return; }
  if (e.key === 'Escape') closeOverlays();
});
$('palQ').addEventListener('input', () => { palIdx = 0; palRender(); });
$('palQ').addEventListener('keydown', e => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); palIdx += e.key === 'ArrowDown' ? 1 : -1; palRender(); }
  if (e.key === 'Enter') { e.preventDefault(); goPal(palIdx); }
});
$('openPal').addEventListener('click', openPal);
$('refresh').addEventListener('click', () => { Report.refresh(); S.ai.key = ''; bdCache.clear(); insCache.clear(); S.wdata.clear(); S.detail.rows = null; sync({ force: true }); });
// Theme: follow the system, or force light or dark. Saved per browser.
const THEMES = { auto: ['System theme', '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/>'],
  light: ['Light theme', '<circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'],
  dark: ['Dark theme', '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>'] };
function setTheme(t) {
  if (t === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
  LS.set('theme', t === 'auto' ? null : t);
  const [label, icon] = THEMES[t], b = $('theme');
  b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg>`; b.title = label + ' (click to switch)'; b.setAttribute('aria-label', label + ', click to switch');
  render();
}
$('lang').innerHTML = LANGS.map(([k, l]) => `<option value="${k}">${l}</option>`).join('');
// The page is translated in place, so a reload is the clean way back to the source text.
$('lang').addEventListener('change', e => { LS.set('lang', e.target.value); location.reload(); });
$('theme').addEventListener('click', () => { const order = ['auto', 'light', 'dark'], cur = document.documentElement.dataset.theme || 'auto'; setTheme(order[(order.indexOf(cur) + 1) % 3]); });
$('openDP').addEventListener('click', () => $('dp').hidden ? (closeFP(), openDP()) : closeDP());
$('openFP').addEventListener('click', () => $('fp').hidden ? openFP() : closeFP());
document.addEventListener('pointerdown', e => {
  if (DP && !e.target.closest('#dp, #openDP')) closeDP();
  if (FP && !e.target.closest('#fp, #openFP')) closeFP();
});
$('fp').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { FP[e.target.dataset.c === 'fpQuery' ? 'query' : 'page'] = e.target.value; applyFilt(FP); } });
addEventListener('hashchange', () => { window.scrollTo(0, 0); render(); });
addEventListener('claude:export', e => {
  if (route().name === 'sites') e.detail.setRows('#list', siteRows());
  if (route().name === 'site' && S.detail.rows) e.detail.setRows('#bd', bdRows());
});

// ---------- boot ----------
function boot(saved = {}) {
  const nav = (navigator.language || '').slice(0, 2), lg = LS.get('lang', nav === 'ru' ? 'ru' : nav === 'uk' ? 'uk' : 'en');
  $('lang').value = lg; setLang(lg);
  S.q = saved.q || ''; S.inspect.text = saved.insp || '';
  if (S.range.preset !== 'custom' && !PERIODS.some(p => p[0] === S.range.preset)) S.range = { preset: 28, start: '', end: '' };
  if (!CMPS.some(c => c[0] === S.cmp.mode)) S.cmp = { mode: 'prev', start: '', end: '' };
  updatePeriodBtn(); updateFiltBtn();
  { const t = document.documentElement.dataset.theme || 'auto'; const [label, icon] = THEMES[t]; $('theme').innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg>`; $('theme').title = label + ' (click to switch)'; $('theme').setAttribute('aria-label', label + ', click to switch'); }
  loadPrefs();
  render();
  if (S.mode === 'gsc' && !hasToken()) { S.needAuth = true; sync({ offline: true }); }
  else sync();
}
// Installable app: the service worker keeps the app shell for offline use. Data stays in IndexedDB.
if ('serviceWorker' in navigator && /^https:|^http:\/\/localhost/.test(location.href) && !window.claude) navigator.serviceWorker.register('sw.js').catch(() => {});
window.claude?.hot?.snapshot?.(() => ({ q: S.q, insp: S.inspect.text }));
if (window.claude?.hot?.ready) window.claude.hot.ready(boot); else boot(window.claude?.hot?.data ?? {});
