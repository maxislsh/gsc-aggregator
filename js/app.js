import { esc, fmt, addDays, today, range, shortDate, parse, getLocale, siteLabel, slug, hostOf, change, debounce, pool, toCSV, download, hue } from './util.js?v=202612211056';
import { LS, idbGet, idbSet, idbClear } from './store.js?v=202612211056';
import { demoProvider, brandOf } from './demo.js?v=202612211056';
import { gscProvider, signIn, signOut, hasToken, tokenLeft, AuthError } from './gsc.js?v=202612211056';
import { UPDATES } from './updates.js?v=202612211056';
import { setLang, getLang, tr, t, LANGS } from './i18n.js?v=202612211056';
import { spark, drawChart } from './chart.js?v=202612211056';
import { DEFAULT_CLIENT_ID } from './config.js?v=202612211056';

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
const DIMS = [['query', 'Queries'], ['page', 'Pages'], ['country', 'Countries'], ['device', 'Devices']];
const INS = [['opp', 'Almost top 3'], ['lowctr', 'Low CTR'], ['cannib', 'Cannibalization'], ['decay', 'Decaying pages']];
const isIns = d => INS.some(x => x[0] === d);
const SORTS = [['clicks', 'Clicks'], ['impressions', 'Impressions'], ['ctr', 'CTR'], ['position', 'Position'], ['dclicks', 'Click change'], ['pclicks', 'Click change %'], ['name', 'Name']];
const STAR = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4L2.8 9.5l6.4-.8z"/></svg>';

// ---------- state ----------
const S = {
  mode: LS.get('mode', 'demo'),
  clientId: LS.get('clientId', '') || DEFAULT_CLIENT_ID,
  // range.preset is a number of days ending at the latest day, or 'custom' with start/end.
  range: LS.get('range', { preset: LS.get('period', 28), start: '', end: '' }),
  cmp: LS.get('cmp', { mode: 'prev', start: '', end: '' }),
  filt: LS.get('filt', { type: 'web', country: '', device: '', page: '' }),
  showUpd: LS.get('showUpd', true),
  notes: [], brands: {},
  sm: { rows: new Map(), loading: false, at: 0, open: new Set() },
  sites: [], data: new Map(),
  tags: {}, pins: new Set(),
  layout: LS.get('layout', 'cards'),
  sort: LS.get('sort', { key: 'clicks', dir: -1 }),
  tag: '', q: '',
  rule: LS.get('rule', { metric: 'clicks', drop: 30, window: 7, min: 20 }),
  mv: LS.get('mv', { dir: 'down', metric: 'clicks', min: 10 }),
  detail: { dim: 'query', q: '', compare: true, sort: { key: 'c', dir: -1 }, on: LS.get('detailOn', { clicks: true, impressions: true, ctr: false, position: false }), rows: null },
  inspect: { text: '', site: '', results: [], running: false },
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
}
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
  // One contiguous fetch per site: covers both ranges and the 56 days the alert rule needs.
  const from = [start, pstart || start, addDays(L, -55)].sort()[0];
  return { start, end, n, pstart, pend, has, from, to: L, key: [start, end, pstart, pend, fKey()].join('|') };
}
// Adds the year only for dates outside the current year.
const sd = d => d.slice(0, 4) === today().slice(0, 4) ? shortDate(d) : `${shortDate(d)} ${d.slice(0, 4)}`;
const fmtRange = (a, b) => a === b ? sd(a) : `${sd(a)} – ${sd(b)}`;
function filterText() {
  const f = S.filt, out = [];
  if (f.type !== 'web') out.push(FTYPES.find(t => t[0] === f.type)?.[1] || f.type);
  if (f.country) out.push(COUNTRY[f.country] || f.country.toUpperCase());
  if (f.device) out.push(DEVICES.find(d => d[0] === f.device)?.[1]);
  if (f.page) out.push(t('URL contains', 'URL содержит', 'URL містить') + ` “${f.page}”`);
  return out.map(x => tr(x)).join(', ');
}
const rangeLabel = () => { const s = span(), ft = filterText(); return fmtRange(s.start, s.end) + (s.has ? t(' vs ', ' против ', ' проти ') + fmtRange(s.pstart, s.pend) : '') + (ft ? ` · ${ft}` : ''); };
const FTYPES = [['web', 'Web'], ['image', 'Image'], ['video', 'Video'], ['news', 'News tab'], ['discover', 'Discover'], ['googleNews', 'Google News']];
const DEVICES = [['', 'All devices'], ['MOBILE', 'Mobile'], ['DESKTOP', 'Desktop'], ['TABLET', 'Tablet']];
const COUNTRY = { ukr: 'Ukraine', usa: 'United States', gbr: 'United Kingdom', deu: 'Germany', pol: 'Poland', fra: 'France', ita: 'Italy', esp: 'Spain', nld: 'Netherlands', can: 'Canada',
  aus: 'Australia', ind: 'India', tur: 'Turkey', kaz: 'Kazakhstan', mda: 'Moldova', rou: 'Romania', cze: 'Czechia', aut: 'Austria', che: 'Switzerland', bel: 'Belgium', swe: 'Sweden',
  nor: 'Norway', fin: 'Finland', dnk: 'Denmark', prt: 'Portugal', irl: 'Ireland', isr: 'Israel', are: 'UAE', bra: 'Brazil', mex: 'Mexico', jpn: 'Japan', geo: 'Georgia', ltu: 'Lithuania', lva: 'Latvia', est: 'Estonia' };
const fKey = () => { const f = S.filt; return f.type === 'web' && !f.country && !f.device && !f.page ? '' : [f.type, f.country, f.device, f.page].join('|'); };
const fCount = () => { const f = S.filt; return (f.type !== 'web') + !!f.country + !!f.device + !!f.page; };
const chartEvents = () => S.showUpd ? UPDATES : [];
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
  const q = useQ ? S.q.trim().toLowerCase() : '';
  return S.sites.filter(s => (!S.tag || tagsOf(s.siteUrl).includes(S.tag)) &&
    (!q || s.siteUrl.toLowerCase().includes(q) || tagsOf(s.siteUrl).some(t => t.toLowerCase().includes(q))));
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
  <div class="panel"><div class="row" style="justify-content:space-between;margin-bottom:8px"><h2 style="margin:0">Daily clicks and impressions</h2><div class="row">${noteBtn('*')}${updToggle()}</div>${sp.has ? `<span class="muted" style="font-size:13px">Dashed: ${esc(fmtRange(sp.pstart, sp.pend))}</span>` : ''}</div><div class="chartbox" id="dchart"></div></div>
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
    <button class="ghost" data-a="sitescsv">Export CSV</button>
  </div>
  ${tagChips(S.sites)}
  <div id="list">${!list.length ? '<div class="empty panel">No sites match these filters.</div>' : S.layout === 'cards' ? `<div class="cards">${list.map(s => card(s, alerted)).join('')}</div>` : sitesTable(list)}</div>`;
}

const bdCache = new Map();
function loadBd(u, dim) {
  const { start, end, pstart, pend, has, key: sk } = span();
  const key = [P.id, u, dim, sk].join('|');
  if (bdCache.has(key)) return bdCache.get(key);
  const p = Promise.all([P.breakdown(u, dim, start, end, S.filt), has ? P.breakdown(u, dim, pstart, pend, S.filt) : null]).then(([cur, prev]) => {
    if (!prev) return cur.map(r => ({ ...r, pc: undefined, pp: undefined }));
    const pm = new Map(prev.map(r => [r.key, r])), seen = new Set();
    const rows = cur.map(r => { seen.add(r.key); const q = pm.get(r.key); return { ...r, pc: q ? q.c : null, pp: q ? q.p : null }; });
    for (const q of prev) if (!seen.has(q.key) && q.c > 0) rows.push({ key: q.key, c: 0, i: 0, ctr: 0, p: 0, pc: q.c, pp: q.p, lost: true });
    return rows;
  });
  bdCache.set(key, p);
  p.catch(() => bdCache.delete(key));
  return p;
}
function bdVisible() {
  const D = S.detail, q = D.q.trim().toLowerCase();
  const val = r => D.sort.key === 'dc' ? r.c - (r.pc ?? 0) : D.sort.key === 'dp' ? (r.p && r.pp ? r.p - r.pp : 0) : D.sort.key === 'k' ? String(r.key) : r[D.sort.key];
  return (D.rows || []).filter(r => !q || String(r.key).toLowerCase().includes(q))
    .sort((a, b) => { const va = val(a), vb = val(b); return typeof va === 'string' ? D.sort.dir * va.localeCompare(vb) : D.sort.dir * (va - vb); });
}
function bdHtml(u) {
  const D = S.detail;
  if (!D.rows) return '<p class="muted">Loading…</p>';
  const list = bdVisible(), shown = list.slice(0, 300), dimL = DIMS.find(d => d[0] === D.dim)[1];
  const has = span().has;
  const th = (k, l) => `<th data-a="dsort" data-k="${k}" class="${D.sort.key === k ? 's' : ''}">${l}${D.sort.key === k ? (D.sort.dir < 0 ? ' ↓' : ' ↑') : ''}</th>`;
  const keyCell = r => {
    const k = D.dim === 'page' ? `<a href="${esc(r.key)}" target="_blank" rel="noopener">${esc(r.key.replace(/^https?:\/\/[^/]+/, '') || '/')}</a>`
      : D.dim === 'country' ? esc(String(r.key).toUpperCase()) : D.dim === 'device' ? esc(r.key[0] + r.key.slice(1).toLowerCase()) : esc(r.key);
    return k + (r.lost ? '<span class="nb lost">lost</span>' : r.pc === null ? '<span class="nb">new</span>' : '');
  };
  return `<div class="scroll"><table class="t"><thead><tr>${th('k', dimL.replace(/s$/, '').replace(/ie$/, 'y'))}${th('c', 'Clicks')}${has ? th('dc', 'Δ clicks') : ''}${th('i', 'Impr.')}${th('ctr', 'CTR')}${th('p', 'Position')}${has ? th('dp', 'Δ pos.') : ''}</tr></thead>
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
      return rows.filter(r => r.p <= 10 && r.i >= minI * 2).map(r => { const e = expCtr(r.p); return { key: r.key, p: r.p, i: r.i, c: r.c, ctr: r.ctr, exp: e, lost: Math.round(r.i * e - r.c) }; })
        .filter(r => r.ctr < r.exp * 0.5 && r.lost > 0);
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
const INS_SPEC = {
  opp: { sort: 'gain', hint: 'Queries at positions 4–20 with enough impressions. “Extra clicks” is roughly what reaching position 3 would add.',
    cols: [['k', 'Query'], ['p', 'Position', fmt.pos], ['i', 'Impr.', fmt.int], ['c', 'Clicks', fmt.int], ['ctr', 'CTR', fmt.ctr], ['gain', 'Extra clicks', v => '+' + fmt.int(v)]] },
  lowctr: { sort: 'lost', hint: 'Queries in the top 10 whose CTR is under half of what is typical for their position. Often a title or snippet problem.',
    cols: [['k', 'Query'], ['p', 'Position', fmt.pos], ['i', 'Impr.', fmt.int], ['ctr', 'CTR', fmt.ctr], ['exp', 'Typical CTR', fmt.ctr], ['lost', 'Missed clicks', v => '≈' + fmt.int(v)]] },
  cannib: { sort: 'i', hint: 'Queries where two or more pages of this site each get at least 10% of the impressions.',
    cols: [['k', 'Query'], ['n', 'Pages', fmt.int], ['i', 'Impr.', fmt.int], ['c', 'Clicks', fmt.int]] },
  decay: { sort: 'lostc', hint: 'Pages whose clicks fell week after week for the last 4 weeks of data, by at least 30%.',
    cols: [['k', 'Page'], ['w', '4 weeks'], ['c1', 'First week', fmt.int], ['c4', 'Last week', fmt.int], ['ch', 'Change', v => `<span class="d down">−${Math.abs(v * 100).toFixed(0)}%</span>`]] },
};
const pagePath = k => esc(String(k).replace(/^https?:\/\/[^/]+/, '') || '/');
function insHtml(kind) {
  const D = S.detail, spec = INS_SPEC[kind];
  if (!D.rows) return '<p class="muted">Loading…</p>';
  const list = bdVisible(), shown = list.slice(0, 300);
  const th = (k, l) => `<th data-a="dsort" data-k="${k}" class="${D.sort.key === k ? 's' : ''}">${l}${D.sort.key === k ? (D.sort.dir < 0 ? ' ↓' : ' ↑') : ''}</th>`;
  const cell = (r, [k, , f]) => {
    if (k === 'k') {
      const main = kind === 'decay' ? `<a href="${esc(r.key)}" target="_blank" rel="noopener">${pagePath(r.key)}</a>` : esc(r.key);
      const sub = kind === 'cannib' ? `<div class="pl">${r.pages.map(x => `<div><a href="${esc(x.page)}" target="_blank" rel="noopener">${pagePath(x.page)}</a><span class="muted"><span>${fmt.int(x.i)} impr.</span> · <span>pos. ${fmt.pos(x.p)}</span></span></div>`).join('')}</div>` : '';
      return `<td class="k">${main}${sub}</td>`;
    }
    if (k === 'w') return `<td class="sp">${spark([{ values: r.w, color: 'var(--down)', fill: true }], 110, 28)}</td>`;
    return `<td>${f ? f(r[k]) : esc(r[k])}</td>`;
  };
  return `<p class="muted hint">${spec.hint}</p><div class="scroll"><table class="t"><thead><tr>${spec.cols.map(([k, l]) => k === 'w' ? `<th>${l}</th>` : th(k, l)).join('')}</tr></thead>
  <tbody>${shown.map(r => `<tr>${spec.cols.map(c => cell(r, c)).join('')}</tr>`).join('') || `<tr><td colspan="${spec.cols.length}" class="muted">Nothing found for this period. That is good news.</td></tr>`}</tbody></table></div>
  <div class="foot">Showing ${shown.length} of ${list.length} rows${list.length > shown.length ? ' · export for the rest' : ''}</div>`;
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
const noteBtn = u => `<button class="ghost sm" data-a="notes" data-u="${esc(u)}">+ Note</button>`;

// ---------- settings backup ----------
function exportSettings() {
  const out = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k.startsWith('serpdeck:') && !/^serpdeck:(token|sites:)/.test(k)) out[k.slice(9)] = JSON.parse(localStorage.getItem(k));
  }
  const text = JSON.stringify({ app: 'serpdeck', version: 1, exported: new Date().toISOString(), settings: out }, null, 2);
  if (!download(`serpdeck-settings-${today()}.json`, text)) copyText(text, 'Settings');
}
async function importSettings(file) {
  try {
    const j = JSON.parse(await file.text());
    if (j.app !== 'serpdeck' || !j.settings) throw new Error('bad');
    for (const [k, v] of Object.entries(j.settings)) if (!/^(token|sites:)/.test(k)) LS.set(k, v);
    toast('Settings imported'); setTimeout(() => location.reload(), 600);
  } catch { toast('This is not a SERPdeck settings file'); }
}

function vSite(r) {
  const s = S.sites.find(x => slug(x.siteUrl) === r.slug);
  if (!s) return S.sites.length && !S.syncing ? '<h1>Site not found</h1><p><a href="#sites">Back to all sites</a></p>' : waiting('Site');
  const u = s.siteUrl, x = st(u), D = S.detail;
  if (!x) return waiting(siteLabel(u));
  const sp = span(), cmpOn = D.compare && sp.has;
  if (D.site !== u || D.span !== sp.key) { D.site = u; D.span = sp.key; D.rows = null; D.q = ''; }
  const want = D.dim;
  after.push(() => {
    cleanups.push(drawChart($('schart'), {
      dates: x.days.map(d => d.date), prevDates: cmpOn ? x.prevDays.map(d => d.date) : null, events: chartEvents(), notes: notesFor(u),
      series: M.filter(m => D.on[m.k]).map(m => ({ label: m.label, color: m.color, invert: m.invert, f: v => v == null ? '—' : m.f(v), values: seriesOf(x.days, m.k), prev: cmpOn ? seriesOf(x.prevDays, m.k) : null })),
    }));
    if (brandRe(u)) loadBd(u, 'query').then(rows => { const el = $('brand'); if (el && D.site === u) el.innerHTML = brandHtml(u, rows); }).catch(() => {});
    if (!D.rows) (isIns(want) ? loadIns(u, want) : loadBd(u, want)).then(rows => {
      if (D.site !== u || D.dim !== want) return;
      D.rows = rows; const el = $('bd'); if (el) el.innerHTML = isIns(want) ? insHtml(want) : bdHtml(u);
    }).catch(e => { if (e instanceof AuthError) { S.needAuth = true; updateChrome(); } const el = $('bd'); if (el) el.innerHTML = `<p class="d down">${esc(e.message)}</p>`; });
  });
  const gsc = `https://search.google.com/search-console/performance/search-analytics?resource_id=${encodeURIComponent(u)}`;
  return `<p style="margin:0 0 6px"><a href="#sites" class="muted">← All sites</a></p>
  <div class="head"><div class="row" style="gap:12px">${avatar(u)}<div><h1 style="margin:0">${esc(siteLabel(u))}</h1><p class="sub">${tr(u.startsWith('sc-domain:') ? 'Domain property' : 'URL-prefix property')} · ${esc(rangeLabel())}</p></div></div>
    <div class="row"><div class="tags">${tagsOf(u).map(tagHtml).join('')}<button class="addtag" data-a="edittags" data-u="${esc(u)}">${tagsOf(u).length ? 'Edit tags' : '+ tag'}</button></div>
    <button class="ghost" data-a="pin" data-u="${esc(u)}">${S.pins.has(u) ? 'Unpin' : 'Pin to top'}</button>
    <a class="ghost" href="${esc(gsc)}" target="_blank" rel="noopener">Open in Search Console ↗</a></div></div>
  <div class="kpis">${M.map(m => `<button class="kpi ${D.on[m.k] ? 'sel' : 'off'}" style="--c:${m.color}" data-a="metric" data-k="${m.k}" aria-pressed="${!!D.on[m.k]}"><span class="l"><i></i>${m.label}</span><span class="v">${m.f(x.cur[m.k])}</span><span>${delta(x.cur[m.k], x.prev[m.k], m.kind)}${vsTxt(m.f, x.prev[m.k])}</span></button>`).join('')}</div>
  <div class="panel"><div class="row" style="justify-content:space-between;margin-bottom:4px"><h2 style="margin:0">Daily performance</h2>
    <div class="row">${noteBtn(u)}${updToggle()}${sp.has ? `<label class="check"><input type="checkbox" id="cmp" data-c="cmp" ${D.compare ? 'checked' : ''}> Show ${esc(fmtRange(sp.pstart, sp.pend))} dashed</label>` : ''}</div></div>
    <div class="chartbox" id="schart"></div></div>
  <div class="panel brandp" id="brand" style="margin-top:16px">${brandHtml(u, null)}</div>
  <div class="panel" style="margin-top:16px">
    <div class="toolbar"><div class="seg">${DIMS.map(([k, l]) => `<button class="${D.dim === k ? 'on' : ''}" data-a="dim" data-k="${k}">${l}</button>`).join('')}</div>
      <div class="seg ins">${INS.map(([k, l]) => `<button class="${D.dim === k ? 'on' : ''}" data-a="dim" data-k="${k}">${l}</button>`).join('')}</div>
      <input type="search" id="dq" class="search" data-i="dq" placeholder="Filter rows" value="${esc(D.q)}" aria-label="Filter rows">
      <button class="ghost" data-a="bdcopy">Copy CSV</button><button class="ghost" data-a="bdcsv">Download CSV</button></div>
    <div id="bd">${isIns(D.dim) ? insHtml(D.dim) : bdHtml(u)}</div></div>`;
}

function vMovers() {
  if (!S.sites.some(s => st(s.siteUrl))) return waiting('Movers');
  if (!span().has) return `<h1>Movers</h1><div class="empty panel"><p>Movers compare two periods. Pick a comparison in the date menu.</p><button class="btn" data-a="dp">Choose comparison</button></div>`;
  const { dir, metric: k, min } = S.mv, m = MK[k];
  const items = filtered(false).map(s => {
    const x = st(s.siteUrl);
    if (!x) return null;
    const cv = x.cur[k], pv = x.prev[k];
    if (k === 'position' ? (!cv || !pv || x.cur.impressions < min) : Math.max(cv, pv) < min) return null;
    const abs = cv - pv, good = k === 'position' ? abs < 0 : abs > 0;
    const rel = k === 'position' ? abs / pv : change(cv, pv);
    return { s, cv, pv, abs, rel, good };
  }).filter(i => i && i.abs !== 0 && (dir === 'up' ? i.good : !i.good))
    .sort((a, b) => k === 'position' ? Math.abs(b.abs) - Math.abs(a.abs) : Math.abs(b.abs) - Math.abs(a.abs));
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
  <div class="panel"><div class="bars">${list.map(a => `<a class="br" href="#site-${slug(a.s.siteUrl)}"><span class="nm">${avatar(a.s.siteUrl)}<span>${esc(siteLabel(a.s.siteUrl))}</span></span>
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

function vInspect() {
  const I = S.inspect;
  const when = t => t ? new Date(t).toLocaleString(getLocale(), { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
  const res = I.results.map(x => {
    if (x.status === 'wait') return `<div class="ir"><summary><span class="vd">Checking…</span><span class="u">${esc(x.url)}</span></summary></div>`;
    if (x.status === 'err') return `<div class="ir"><summary><span class="vd err">Error</span><span class="u">${esc(x.url)}</span><span class="muted" style="flex-basis:100%">${esc(x.err)}</span></summary></div>`;
    const ix = x.r?.indexStatusResult || {}, canonOk = !ix.googleCanonical || ix.googleCanonical === ix.userCanonical;
    const f = [['Property', x.site], ['Coverage', ix.coverageState], ['Indexing allowed', ix.indexingState], ['robots.txt', ix.robotsTxtState], ['Page fetch', ix.pageFetchState],
      ['Last crawl', when(ix.lastCrawlTime)], ['Crawled as', ix.crawledAs], ['User canonical', ix.userCanonical], ['Google canonical', ix.googleCanonical + (canonOk ? '' : '  (differs)')],
      ['Sitemaps', (ix.sitemap || []).join(', ')], ['Referring URLs', (ix.referringUrls || []).slice(0, 5).join(', ')],
      ['Mobile usability', x.r?.mobileUsabilityResult?.verdict], ['Rich results', (x.r?.richResultsResult?.detectedItems || []).map(d => d.richResultType).join(', ')]];
    return `<details class="ir"><summary><span class="vd ${esc(ix.verdict)}">${esc({ PASS: 'Indexed', NEUTRAL: 'Not indexed', FAIL: 'Error', PARTIAL: 'Partial' }[ix.verdict] || ix.verdict || '—')}</span>
      <span class="u">${esc(x.url)}</span><span class="muted">${esc(ix.coverageState || '')}</span><span class="muted">Crawled ${esc(when(ix.lastCrawlTime))}</span>${canonOk ? '' : '<span class="d down">Canonical differs</span>'}</summary>
      <dl>${f.filter(([, v]) => v && v !== 'undefined').map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
      ${x.r?.inspectionResultLink ? `<p style="padding:0 14px 12px;margin:0"><a href="${esc(x.r.inspectionResultLink)}" target="_blank" rel="noopener">Open full report in Search Console ↗</a></p>` : ''}</details>`;
  }).join('');
  const done = I.results.filter(x => x.status === 'ok');
  const sum = done.length ? ` · ${done.filter(x => x.r?.indexStatusResult?.verdict === 'PASS').length} of ${done.length} indexed` : '';
  return `<div class="head"><div><h1>Inspect URLs</h1><p class="sub">Paste up to 100 URLs, one per line. Google allows 2,000 inspections a day per property.</p></div></div>
  <form class="panel" id="inspForm" style="display:grid;gap:12px">
    <textarea id="inspText" data-i="inspText" placeholder="https://example.com/page/" aria-label="URLs to inspect">${esc(I.text)}</textarea>
    <div class="row"><select id="inspSite" data-c="inspSite" aria-label="Property"><option value="">Property: detect from URL</option>${S.sites.map(s => `<option value="${esc(s.siteUrl)}" ${I.site === s.siteUrl ? 'selected' : ''}>${esc(siteLabel(s.siteUrl))}</option>`).join('')}</select>
    <button class="btn" ${I.running ? 'disabled' : ''}>${I.running ? 'Inspecting…' : 'Inspect'}</button>
    ${done.length ? '<button type="button" class="ghost" data-a="inspcsv">Copy results as CSV</button>' : ''}<span class="muted">${I.results.length ? `${done.length + I.results.filter(x => x.status === 'err').length} of ${I.results.length} checked${sum}` : ''}</span></div>
  </form>
  <div style="margin-top:16px">${res}</div>`;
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
  statC.clear(); bdCache.clear(); S.detail.rows = null;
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
    <label class="f">Country <select data-c="fpCountry"><option value="">All countries</option>${opt(Object.entries(COUNTRY).sort((a, b) => a[1].localeCompare(b[1])), f.country)}</select></label>
    <label class="f">Device <select data-c="fpDevice">${opt(DEVICES, f.device)}</select></label>
    <label class="f">Page URL contains <input type="text" data-c="fpPage" value="${esc(f.page)}" placeholder="/blog/" autocomplete="off"></label>
    <p class="muted dpn">Filters apply to every site, chart and table. Each filter set is cached separately.</p>
    <div class="row" style="justify-content:space-between"><button type="button" class="ghost" data-a="fpReset">Clear all</button>
      <span class="row"><button type="button" class="ghost" data-a="fpCancel">Cancel</button><button type="button" class="btn" data-a="fpApply">Apply</button></span></div></div>`;
}
function applyFilt(f) {
  const old = fKey();
  S.filt = { type: f.type || 'web', country: f.country || '', device: f.device || '', page: (f.page || '').trim() };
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
function vIndexing() {
  if (!S.sites.length) return waiting('Indexing');
  const M = S.sm;
  if (!M.at && !M.loading) after.push(() => loadSitemaps());
  const num = v => Number(v || 0);
  const when = t => t ? shortDate(t.slice(0, 10)) + ' ' + t.slice(0, 4) : '—';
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
  const label = { ok: ['PASS', 'OK'], warn: ['PARTIAL', 'Warnings'], stale: ['PARTIAL', 'Not read 14+ days'], none: ['FAIL', 'No sitemap'], bad: ['FAIL', 'Errors'], err: ['FAIL', 'Failed to load'], wait: ['', 'Loading…'] };
  const cnt = k => rows.filter(x => x.status === k).length;
  const issues = cnt('bad') + cnt('none') + cnt('stale') + cnt('err');
  return `<div class="head"><div><h1>${M.loading ? 'Checking sitemaps…' : issues ? `${issues} site${issues > 1 ? 's' : ''} need attention` : 'All sitemaps look healthy'}</h1>
    <p class="sub">Sitemaps submitted in Search Console. Google's API does not report page indexing counts; use Inspect URL for single pages.</p></div>
    <div class="row"><input type="search" class="search" data-i="q" placeholder="Filter sites" value="${esc(S.q)}" aria-label="Filter sites"><button class="ghost" data-a="smRefresh" ${M.loading ? 'disabled' : ''}>Refresh</button></div></div>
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
  if (e.target.closest('[data-a=reauth], #connForm, #inspForm')) return;
  renewing = true;
  const was = S.needAuth;
  signIn(S.clientId).then(() => { S.needAuth = false; S.error = ''; updateChrome(); if (was) sync(); })
    .catch(() => { renewAfter = Date.now() + 5 * 6e4; })
    .finally(() => { renewing = false; });
}, true);

const ROUTES = { dashboard: vDash, sites: vSites, site: vSite, movers: vMovers, alerts: vAlerts, inspect: vInspect, indexing: vIndexing, connect: vConnect };
function route() {
  const h = decodeURIComponent(location.hash.slice(1));
  if (h.startsWith('site-')) return { name: 'site', slug: h.slice(5) };
  return { name: ROUTES[h] ? h : 'dashboard' };
}

function updateChrome() {
  const n = S.sites.length ? alertsList().length : 0, b = $('alertN');
  b.hidden = !n; b.textContent = n;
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

function resetData() { S.data.clear(); statC.clear(); bdCache.clear(); insCache.clear(); S.detail.rows = null; S.detail.site = null; }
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
  fpReset: () => { FP = { type: 'web', country: '', device: '', page: '' }; drawFP(); },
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
  dsort: el => { const k = el.dataset.k, D = S.detail; D.sort = D.sort.key === k ? { key: k, dir: -D.sort.dir } : { key: k, dir: k === 'k' || k === 'p' ? 1 : -1 }; $('bd').innerHTML = isIns(D.dim) ? insHtml(D.dim) : bdHtml(); },
  bdcopy: () => copyText(toCSV(bdRows()), 'CSV'),
  bdcsv: () => { if (!download(`${slug(S.detail.site)}-${S.detail.dim}-${span().end}.csv`, toCSV(bdRows()))) toast('Download blocked here, use Copy CSV'); },
  sitescsv: () => { const csv = toCSV(siteRows()); if (!download(`sites-${span().end}.csv`, csv)) copyText(csv, 'CSV'); },
  inspcsv: () => copyText(toCSV(S.inspect.results.filter(x => x.status === 'ok').map(x => { const i = x.r.indexStatusResult || {}; return { url: x.url, verdict: i.verdict, coverage: i.coverageState, last_crawl: i.lastCrawlTime, google_canonical: i.googleCanonical, user_canonical: i.userCanonical }; })), 'Results'),
  mv: el => { S.mv[el.dataset.k] = el.dataset.v; LS.set('mv', S.mv); render(); },
  reauth: () => connect(),
  signout: () => { signOut(); S.needAuth = false; switchMode('demo'); location.hash = '#dashboard'; render(); sync(); },
  demo: () => { switchMode('demo'); render(); sync(); },
  clearcache: async () => { await idbClear('series'); resetData(); toast('Cache cleared'); sync({ force: true }); },
  dismiss: () => { S.error = ''; updateChrome(); },
  palgo: el => goPal(+el.dataset.n),
};
const INP = {
  q: debounce(el => { S.q = el.value; render(); }, 120),
  dq: debounce(el => { S.detail.q = el.value; const b = $('bd'); if (b) b.innerHTML = isIns(S.detail.dim) ? insHtml(S.detail.dim) : bdHtml(); }, 120),
  inspText: el => { S.inspect.text = el.value; },
};
const CHG = {
  sortSel: el => { const k = el.value; S.sort = { key: k, dir: k === 'name' || k === 'position' ? 1 : -1 }; LS.set('sort', S.sort); render(); },
  cmp: el => { S.detail.compare = el.checked; render(); },
  dpS: el => { if (el.value) { DP.start = el.value; DP.preset = 'custom'; drawDP(); } },
  dpE: el => { if (el.value) { DP.end = el.value; DP.preset = 'custom'; drawDP(); } },
  dpCS: el => { if (el.value) { DP.cs = el.value; drawDP(); } },
  dpCE: el => { if (el.value) { DP.ce = el.value; drawDP(); } },
  dpMode: el => { DP.mode = el.value; drawDP(); },
  brand: el => { S.brands[el.dataset.u] = el.value.trim(); saveBrands(); render(); },
  importFile: el => { if (el.files[0]) importSettings(el.files[0]); el.value = ''; },
  fpType: el => { FP.type = el.value; },
  fpCountry: el => { FP.country = el.value; },
  fpDevice: el => { FP.device = el.value; },
  fpPage: el => { FP.page = el.value; },
  showUpd: el => { S.showUpd = el.checked; LS.set('showUpd', S.showUpd); render(); },
  mvMin: el => { S.mv.min = Math.max(0, +el.value || 0); LS.set('mv', S.mv); render(); },
  arMetric: el => { S.rule.metric = el.value; saveRule(); },
  arDrop: el => { S.rule.drop = Math.min(100, Math.max(1, +el.value || 30)); saveRule(); },
  arWin: el => { S.rule.window = +el.value; saveRule(); },
  arMin: el => { S.rule.min = Math.max(0, +el.value || 0); saveRule(); },
  inspSite: el => { S.inspect.site = el.value; },
};
function saveRule() { LS.set('rule', S.rule); render(); }

function bdRows() {
  const k = S.detail.dim;
  if (isIns(k)) return bdVisible().map(r => Object.fromEntries(INS_SPEC[k].cols.map(([c, l]) => [l.toLowerCase().replace(/\W+/g, '_'), c === 'k' ? r.key : c === 'w' ? r.w.join(' ') : c === 'ctr' || c === 'exp' ? (r[c] * 100).toFixed(2) : c === 'ch' ? (r[c] * 100).toFixed(0) : r[c]]).concat(k === 'cannib' ? [['pages_list', r.pages.map(x => x.page).join(' ')]] : [])));
  return bdVisible().map(r => ({ [S.detail.dim]: r.key, clicks: r.c, clicks_prev: r.pc ?? '', impressions: r.i, ctr: (r.ctr * 100).toFixed(2), position: r.p ? r.p.toFixed(1) : '', position_prev: r.pp ? r.pp.toFixed(1) : '' })); }
function siteRows() {
  return sorted(filtered(true)).map(s => { const x = st(s.siteUrl); return { site: s.siteUrl, tags: tagsOf(s.siteUrl).join('; '), clicks: x?.cur.clicks ?? '', clicks_prev: x?.prev.clicks ?? '', impressions: x?.cur.impressions ?? '', impressions_prev: x?.prev.impressions ?? '', ctr: x ? (x.cur.ctr * 100).toFixed(2) : '', position: x ? x.cur.position.toFixed(1) : '', position_prev: x ? x.prev.position.toFixed(1) : '' }; });
}

async function runInspect() {
  const I = S.inspect;
  const urls = [...new Set(I.text.split(/\s+/).map(s => s.trim()).filter(u => /^https?:\/\/\S+$/.test(u)))].slice(0, 100);
  if (!urls.length) return toast('Paste one or more full URLs starting with https://');
  if (S.mode === 'gsc' && !hasToken()) {
    // Called from the Inspect click, so Google may open its sign-in popup here.
    try { await signIn(S.clientId); S.needAuth = false; S.error = ''; updateChrome(); }
    catch (e) { return toast('Reconnect Google to inspect URLs: ' + e.message); }
  }
  I.results = urls.map(url => ({ url, status: 'wait' })); I.running = true; render();
  const redraw = debounce(() => { if (route().name === 'inspect') render(); }, 200);
  await pool(urls, 2, async (url, k) => {
    const x = I.results[k], site = I.site || matchSite(url);
    if (!site) { x.status = 'err'; x.err = 'No matching property in this account'; return; }
    try { const r = await P.inspect(site, url); x.status = 'ok'; x.site = site; x.r = r.inspectionResult; }
    catch (e) { if (e instanceof AuthError) S.needAuth = true; x.status = 'err'; x.err = e.message; }
  }, redraw);
  I.running = false; render();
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
  const pages = [['Dashboard', '#dashboard'], ['Sites', '#sites'], ['Movers', '#movers'], ['Alerts', '#alerts'], ['Inspect URL', '#inspect'], ['Connect and settings', '#connect']];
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
});
document.addEventListener('keydown', e => {
  const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName);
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
$('refresh').addEventListener('click', () => { bdCache.clear(); insCache.clear(); S.detail.rows = null; sync({ force: true }); });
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
$('fp').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { FP.page = e.target.value; applyFilt(FP); } });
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
