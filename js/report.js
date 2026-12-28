// Monthly client report: one site, one calendar month, on A4 pages. The browser's own
// "Save as PDF" makes the file, so text stays selectable and links keep working.
// Search Console numbers come from the app's provider; leads come from Google Analytics 4
// through Pulsedeck's client and its own Google sign-in (see analytics/js/ga.js).
import { esc, addDays, iso, parse, siteLabel, slug, range } from './util.js?v=202612280656';
import { LS } from './store.js?v=202612280656';
import { t, getLang, LANGS } from './i18n.js?v=202612280656';
import { AuthError } from './gsc.js?v=202612280656';
import { UPDATES } from './updates.js?v=202612280656';

const LOCALE = { en: 'en-GB', ru: 'ru-RU', uk: 'uk-UA' };
const GOOGLE = [{ field: 'sessionSourceMedium', value: 'google / organic' }];
// Key events that Google or a hasty setup marks by default, and that are not leads.
const PASSIVE = new Set(['page_view', 'session_start', 'first_visit', 'user_engagement', 'scroll', 'view_item', 'view_item_list', 'view_search_results']);
const CHANNEL = {
  'Organic Search': ['Поиск (SEO)', 'Пошук (SEO)'], Direct: ['Прямые заходы', 'Прямі заходи'], 'Paid Search': ['Реклама в поиске', 'Реклама в пошуку'],
  'Organic Social': ['Соцсети', 'Соцмережі'], 'Paid Social': ['Реклама в соцсетях', 'Реклама в соцмережах'], Referral: ['Ссылки с сайтов', 'Посилання з сайтів'],
  Email: ['Почта', 'Пошта'], 'Cross-network': ['Performance Max и кросс-сети', 'Performance Max і крос-мережі'], Display: ['Медийная реклама', 'Медійна реклама'],
  'Organic Video': ['Видео', 'Відео'], 'Paid Video': ['Реклама в видео', 'Реклама у відео'], 'Organic Shopping': ['Товары Google', 'Товари Google'], 'Paid Shopping': ['Реклама товаров', 'Реклама товарів'],
  Unassigned: ['Не определён', 'Не визначено'],
};

const monthOf = d => d.slice(0, 7);
const addMonths = (m, n) => { const [y, k] = m.split('-').map(Number); return monthOf(iso(new Date(y, k - 1 + n, 1))); };
const first = m => m + '-01';
const last = m => addDays(first(addMonths(m, 1)), -1);
const nDays = m => Number(last(m).slice(8));
const pathOf = url => { const p = String(url).replace(/^https?:\/\/[^/]+/, '') || '/'; try { return decodeURI(p); } catch { return p; } };
const noQuery = p => p.split(/[?#]/)[0];
const sum = days => {
  let c = 0, i = 0, w = 0;
  for (const d of days) { c += d.c; i += d.i; w += d.p * d.i; }
  return { c, i, ctr: i ? c / i : 0, p: i ? w / i : 0 };
};
const hostKey = u => siteLabel(u).split('/')[0].replace(/^www\./, '');

export function reportPage({ S, provider, sites, notesFor, brandRe, latest, earliest, updateChrome, toast }) {
  const X = { host: null, u: '', month: '', run: 0, sc: null, err: '', auth: false, ga: null, cache: new Map(), props: null };

  // ---------- saved settings ----------
  const store = () => LS.get('reports:' + S.mode, {});
  const cfg = () => store()[X.u] || {};
  function setCfg(patch) { const all = store(); all[X.u] = { ...all[X.u], ...patch }; LS.set('reports:' + S.mode, all); }
  const cmpMode = () => LS.get('rpCmp', 'prev');
  const lang = () => cfg().lang || getLang();
  // Text on the sheet follows the report's language, which may differ from the interface.
  const T = (en, ru, uk) => ({ en, ru, uk })[lang()];
  const num = (v, d = 0) => new Intl.NumberFormat(LOCALE[lang()], { minimumFractionDigits: d, maximumFractionDigits: d }).format(v || 0);
  const pct = v => num(v * 100, Math.abs(v) < 0.0995 ? 1 : 0) + '%';
  const pos = v => v ? num(v, 1) : '—';
  const monthName = m => { const s = parse(first(m)).toLocaleDateString(LOCALE[lang()], { month: 'long' }) + ' ' + m.slice(0, 4); return s[0].toUpperCase() + s.slice(1); };
  const day = d => parse(d).toLocaleDateString(LOCALE[lang()], { day: 'numeric', month: 'short' });

  // Whole months only: a month that is still running can't be compared fairly.
  function months() {
    const out = [];
    let m = monthOf(latest());
    if (last(m) > latest()) m = addMonths(m, -1);
    for (; first(m) >= earliest(); m = addMonths(m, -1)) out.push(m);
    return out;
  }
  function before() {
    const m = addMonths(X.month, cmpMode() === 'yoy' ? -12 : -1);
    return first(m) >= earliest() ? m : null;
  }

  // ---------- data ----------
  function cached(key, fn) {
    if (!X.cache.has(key)) { const p = fn(); X.cache.set(key, p); p.catch(() => X.cache.delete(key)); }
    return X.cache.get(key);
  }
  async function loadSearch(P, u, m, pm) {
    const F = { type: 'web' };
    const all = months(), from = first(all.includes(addMonths(m, -12)) ? addMonths(m, -12) : all[all.length - 1]);
    const bd = (dim, k) => k ? cached([P.id, u, dim, k].join('|'), () => P.breakdown(u, dim, first(k), last(k), F, 5000)) : null;
    const [daily, q, qp, pg, pgp] = await Promise.all([
      cached([P.id, u, 'daily', from, m].join('|'), () => P.daily(u, from, last(m), F)),
      bd('query', m), bd('query', pm), bd('page', m), bd('page', pm)]);
    const map = new Map(daily.map(d => [d.date, d]));
    const days = k => range(first(k), last(k)).map(date => map.get(date) || { date, c: 0, i: 0, p: 0 });
    const join = (cur, prev) => {
      const old = new Map((prev || []).map(r => [r.key, r])), seen = new Set(cur.map(r => r.key));
      return [...cur.map(r => ({ ...r, was: old.get(r.key) || null })), ...(prev || []).filter(r => !seen.has(r.key)).map(r => ({ key: r.key, c: 0, i: 0, p: 0, was: r }))];
    };
    let trend = [];
    for (let k = monthOf(from); k <= m; k = addMonths(k, 1)) trend.push({ m: k, v: sum(days(k)).c });
    while (trend.length && !trend[0].v) trend.shift();
    return { m, pm, days: days(m), prevDays: pm ? days(pm) : null, cur: sum(days(m)), prev: pm ? sum(days(pm)) : null, queries: join(q, qp), pages: join(pg, pgp), trend, from };
  }

  const gaModule = () => import('../analytics/js/ga.js?v=202612280656');
  function mappedProp(u) { try { return JSON.parse(localStorage.getItem('pulsedeck:hostmap') || '{}')[hostKey(u)] || ''; } catch { return ''; } }
  async function loadLeads(P, u, m, pm) {
    let ga, prop = 'demo', props = null;
    if (P.ga) ga = P.ga(u);
    else {
      const mod = await gaModule();
      if (!mod.hasToken()) return { st: 'connect' };
      ga = mod.gaProvider();
      props = await (X.props ||= ga.listProps().catch(e => { X.props = null; throw e; }));
      const named = props.filter(p => p.name.toLowerCase().includes(hostKey(u)));
      const saved = cfg().prop;
      prop = saved ?? (mappedProp(u) ? 'properties/' + mappedProp(u) : named.length === 1 ? named[0].id : '');
      if (!prop || !props.some(p => p.id === prop)) return { st: 'pick', props };
    }
    const ask = (name, k, extra, dim) => {
      if (!k) return null;
      const key = ['ga', u, prop, name, dim, k, JSON.stringify(extra)].join('|');
      return cached(key, () => name === 'total' ? ga.total(prop, first(k), last(k), {}, extra) : ga.breakdown(prop, dim, first(k), last(k), {}, 5000, extra));
    };
    const [ev, evp] = await Promise.all([ask('bd', m, [], 'eventName'), ask('bd', pm, [], 'eventName')]);
    const found = new Map();
    for (const r of [...ev, ...(evp || [])]) if (r.k > 0) found.set(r.key, (found.get(r.key) || 0) + r.k);
    const events = [...found.keys()].sort((a, b) => found.get(b) - found.get(a));
    if (!events.length) return { st: 'none', props, prop };
    const active = events.filter(e => !PASSIVE.has(e));
    const sel = cfg().events ? events.filter(e => cfg().events.includes(e)) : active;
    if (!sel.length) return { st: 'noevents', props, prop, events, sel };
    const EV = [{ field: 'eventName', regex: '^(' + sel.map(e => e.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')$' }];
    const from = first(addMonths(m, -12));
    const [chS, chL, chLp, g, gp, gs, gsp, land, mon] = await Promise.all([
      ask('bd', m, [], 'sessionDefaultChannelGroup'), ask('bd', m, EV, 'sessionDefaultChannelGroup'), ask('bd', pm, EV, 'sessionDefaultChannelGroup'),
      ask('total', m, [...GOOGLE, ...EV]), ask('total', pm, [...GOOGLE, ...EV]), ask('total', m, GOOGLE), ask('total', pm, GOOGLE),
      ask('bd', m, [...GOOGLE, ...EV], 'landingPage'),
      cached(['ga', u, prop, 'monthly', m, EV[0].regex].join('|'), () => ga.monthly(prop, from, last(m), {}, [...GOOGLE, ...EV]))]);
    const L = new Map(chL.map(r => [r.key, r.k])), Lp = new Map((chLp || []).map(r => [r.key, r.k]));
    const names = new Set([...chS.map(r => r.key), ...L.keys()]);
    const channels = [...names].map(key => ({ key, s: chS.find(r => r.key === key)?.s || 0, k: L.get(key) || 0, was: pm ? Lp.get(key) || 0 : null })).sort((a, b) => b.k - a.k || b.s - a.s);
    const add = a => a.reduce((x, y) => x + y, 0), mm = new Map(mon.map(r => [r.ym.slice(0, 4) + '-' + r.ym.slice(4), r.k]));
    let trend = [];
    for (let k = monthOf(from); k <= m; k = addMonths(k, 1)) trend.push({ m: k, v: mm.get(k) || 0 });
    while (trend.length && !trend[0].v) trend.shift();
    const pages = new Map();
    for (const r of land) { const k = noQuery(pathOf(r.key)).replace(/\/$/, ''); pages.set(k, (pages.get(k) || 0) + r.k); }
    return { st: 'ok', props, prop, events, sel, channels, all: { cur: add([...L.values()]), prev: pm ? add([...Lp.values()]) : null },
      g: { cur: g.k, prev: gp ? gp.k : null }, s: { cur: gs.s, prev: gsp ? gsp.s : null }, pages, trend };
  }

  async function load(only) {
    const run = ++X.run, P = provider(), u = X.u, m = X.month, pm = before(), stale = () => run !== X.run;
    X.err = ''; X.auth = false; X.ga = { ...(only ? X.ga : {}), st: 'loading' };
    if (!only) X.sc = null;
    draw();
    const leads = loadLeads(P, u, m, pm).catch(e => {
      if (e.name === 'AuthError') return { st: 'connect' };
      console.warn('Report, Analytics', e);
      return { st: 'err', msg: e.message, props: X.ga?.props };
    });
    if (!only) {
      try {
        const sc = await loadSearch(P, u, m, pm);
        if (stale()) return;
        X.sc = sc; draw();
      } catch (e) {
        if (stale()) return;
        X.err = e.message; X.auth = e instanceof AuthError;
        if (X.auth) { S.needAuth = true; updateChrome(); }
      }
    }
    const ga = await leads;
    if (stale()) return;
    X.ga = ga; draw();
  }

  // ---------- conclusions ----------
  // Short months are compared per day, so February doesn't look like a drop.
  function moved(cur, prev, sc) {
    if (prev == null) return '';
    const was = ` (${T('was', 'было', 'було')} ${num(prev)})`;
    if (prev < 10) return was;
    const r = cur / prev - 1, d = (cur / nDays(sc.m)) / (prev / nDays(sc.pm)) - 1;
    if (Math.abs(d) < 0.03 || (Math.abs(r) < 0.03 && Math.abs(r - d) <= 0.05)) return `, ${Math.abs(r) < 0.03 ? T('almost unchanged', 'почти без изменений', 'майже без змін') : T('almost unchanged given the length of the months', 'почти без изменений с учётом длины месяцев', 'майже без змін з урахуванням довжини місяців')}${was}`;
    const perDay = r * d < 0 || Math.abs(r - d) > 0.05, v = pct(Math.abs(perDay ? d : r));
    return `, ${d > 0 ? T(`up ${v}`, `рост на ${v}`, `зростання на ${v}`) : T(`down ${v}`, `снижение на ${v}`, `зниження на ${v}`)}${perDay ? T(' per day on average', ' в среднем за день', ' у середньому за день') : ''}${was}`;
  }
  const perDayChange = (cur, prev, sc) => prev >= 10 ? (cur / nDays(sc.m)) / (prev / nDays(sc.pm)) - 1 : 0;
  function movers(sc) {
    if (!sc.pm) return { up: [], down: [] };
    const min = Math.max(3, sc.cur.c * 0.002), rows = sc.pages.map(r => ({ ...r, d: r.c - (r.was?.c || 0) }));
    return { up: rows.filter(r => r.d >= min).sort((a, b) => b.d - a.d).slice(0, 5), down: rows.filter(r => r.d <= -min).sort((a, b) => a.d - b.d).slice(0, 5) };
  }
  function conclusions() {
    const { sc, ga } = X, { cur, prev } = sc, out = [], re = brandRe(X.u);
    out.push(T('Clicks from Google Search', 'Клики из поиска Google', 'Кліки з пошуку Google') + `: ${num(cur.c)}${moved(cur.c, prev?.c, sc)}.`);
    const ch = prev ? perDayChange(cur.c, prev.c, sc) : 0;
    if (Math.abs(ch) >= 0.05 && cur.c && cur.i && prev.i) {
      // Clicks = impressions × CTR, so the logs of both changes add up to the change in clicks.
      const li = Math.log((cur.i / nDays(sc.m)) / (prev.i / nDays(sc.pm))) * Math.sign(ch), lc = Math.log(cur.ctr / prev.ctr) * Math.sign(ch);
      out.push(li >= lc
        ? T('Most of the change came from impressions', 'Изменение дали в основном показы', 'Зміну дали переважно покази') + `: ${num(cur.i)}${moved(cur.i, prev.i, sc)}.`
        : T('Most of the change came from CTR', 'Изменение дал в основном CTR', 'Зміну дав переважно CTR') + `: ${pct(cur.ctr)} (${T('was', 'был', 'був')} ${pct(prev.ctr)}).`);
    }
    if (prev?.p && Math.abs(cur.p - prev.p) >= 0.3) {
      const better = cur.p < prev.p;
      out.push(`${T('Average position', 'Средняя позиция', 'Середня позиція')}: ${pos(cur.p)} (${T('was', 'была', 'була')} ${pos(prev.p)}), ${better ? T('higher in results', 'сайт стал выше', 'сайт піднявся') : T('lower in results', 'сайт стал ниже', 'сайт опустився')}.`);
    }
    if (re) {
      const nb = sc.queries.filter(r => !re.test(r.key)), a = nb.reduce((s, r) => s + r.c, 0), b = sc.pm ? nb.reduce((s, r) => s + (r.was?.c || 0), 0) : null;
      if (a || b) out.push(T('Clicks without brand queries', 'Клики без брендовых запросов', 'Кліки без брендових запитів') + `: ${num(a)}${moved(a, b, sc)}.`);
    }
    if (ga?.st === 'ok') {
      out.push(T('Leads from Google Search', 'Заявки из поиска Google', 'Заявки з пошуку Google') + `: ${num(ga.g.cur)}${moved(ga.g.cur, ga.g.prev, sc)}.`
        + (ga.all.cur ? ' ' + T(`That is ${pct(ga.g.cur / ga.all.cur)} of all leads on the site (${num(ga.all.cur)}).`, `Это ${pct(ga.g.cur / ga.all.cur)} всех заявок на сайте (${num(ga.all.cur)}).`, `Це ${pct(ga.g.cur / ga.all.cur)} усіх заявок на сайті (${num(ga.all.cur)}).`) : ''));
    }
    const mv = movers(sc);
    if (mv.up[0]) out.push(T('The page that gained the most clicks', 'Больше всего кликов прибавила страница', 'Найбільше кліків додала сторінка') + ` ${pathOf(mv.up[0].key)}: +${num(mv.up[0].d)}.`);
    if (mv.down[0]) out.push(T('The page that lost the most clicks', 'Больше всего кликов потеряла страница', 'Найбільше кліків втратила сторінка') + ` ${pathOf(mv.down[0].key)}: −${num(-mv.down[0].d)}.`);
    const upd = UPDATES.filter(x => !x.announced && x.start <= last(sc.m) && (!x.end || x.end >= first(sc.m)));
    if (upd.length) out.push(T('Google updates during the month', 'Апдейты Google в этом месяце', 'Апдейти Google цього місяця') + ': ' + upd.map(x =>
      `${{ core: T('core', 'основной', 'основний'), spam: T('spam', 'спам-апдейт', 'спам-апдейт') }[x.kind] || x.kind} (${x.end === x.start ? day(x.start) : `${T('from', 'с', 'з')} ${day(x.start)}${x.end ? ` ${T('to', 'по', 'до')} ${day(x.end)}` : ''}`})`).join(', ') + '.');
    const near = sc.queries.filter(r => r.p >= 4 && r.p <= 10 && r.i >= 50 && !re?.test(r.key)).sort((a, b) => b.i - a.i).slice(0, 3);
    if (near.length) out.push(T('Closest growth: queries already on the first page but below the top 3', 'Ближайший рост: запросы, которые уже на первой странице, но ниже топ-3', 'Найближче зростання: запити, які вже на першій сторінці, але нижче топ-3') + ': '
      + near.map(r => `${T(`“${r.key}”`, `«${r.key}»`, `«${r.key}»`)} (${T('position', 'позиция', 'позиція')} ${pos(r.p)}, ${T('impressions', 'показов', 'показів')}: ${num(r.i)})`).join(', ') + '.');
    return out.map(s => '• ' + s).join('\n');
  }
  // Blocks the person can edit right on the page. Only text that differs from the draft is saved.
  const textKey = k => [k, X.month, k === 'sum' ? cmpMode() : '', lang()].join('|');
  function draft(k) {
    if (k === 'sum') return conclusions();
    if (k === 'done') return notesFor(X.u).filter(n => monthOf(n.date) === X.month).sort((a, b) => a.date.localeCompare(b.date)).map(n => `• ${day(n.date)}: ${n.text}`).join('\n');
    return '';
  }
  function block(k, title, hint) {
    const saved = cfg().text?.[textKey(k)], text = saved ?? draft(k);
    return `<section class="rpb${text.trim() ? '' : ' none'}" data-b="${k}"><h2>${title}</h2>
      <div class="rpe" contenteditable="plaintext-only" role="textbox" aria-multiline="true" aria-label="${esc(title)}" spellcheck="false" data-i="rpText" data-k="${k}" data-ph="${esc(hint)}">${esc(text)}</div>
      <button class="ghost sm rpr" data-a="rpReset" data-k="${k}" ${saved == null ? 'hidden' : ''}>${t('Restore the automatic text', 'Вернуть автоматический текст', 'Повернути автоматичний текст')}</button></section>`;
  }

  // ---------- charts: static, because they are printed ----------
  function ticks(max) {
    const raw = Math.max(1, max) / 3, mag = 10 ** Math.floor(Math.log10(raw)), step = Math.max(1, [1, 2, 2.5, 5, 10].map(k => k * mag).find(k => k >= raw && Number.isInteger(k)) || Math.ceil(raw));
    const out = []; for (let v = 0; ; v += step) { out.push(v); if (v >= max) break; } return out;
  }
  function lineChart(sc) {
    const W = 700, H = 190, r = 8, top = 8, bot = 22, n = Math.max(sc.days.length, sc.prevDays?.length || 0);
    const tk = ticks(Math.max(...sc.days.map(d => d.c), ...(sc.prevDays || []).map(d => d.c), 1)), hi = tk[tk.length - 1], l = 12 + num(hi).length * 6.5;
    const x = i => l + i / (n - 1) * (W - l - r), y = v => H - bot - v / hi * (H - top - bot);
    const line = a => a.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(d.c).toFixed(1)}`).join('');
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(T('Clicks by day', 'Клики по дням', 'Кліки по днях'))}">
      ${tk.map(v => `<line class="g" x1="${l}" x2="${W - r}" y1="${y(v)}" y2="${y(v)}"/><text x="${l - 6}" y="${y(v) + 4}" text-anchor="end">${num(v)}</text>`).join('')}
      ${range(first(sc.m), last(sc.m)).map((d, i) => i % 5 && i !== 0 ? '' : `<text x="${x(i)}" y="${H - 5}" text-anchor="middle">${i + 1}</text>`).join('')}
      ${sc.prevDays ? `<path class="p" d="${line(sc.prevDays)}"/>` : ''}<path class="c" d="${line(sc.days)}"/></svg>`;
  }
  function barChart(rows, label, cls) {
    const W = 340, H = 140, top = 18, bot = 20, slot = W / rows.length, w = Math.min(24, slot - 4), hi = Math.max(...rows.map(r => r.v), 1), best = rows.findIndex(r => r.v === hi);
    const y = v => H - bot - v / hi * (H - top - bot);
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${rows.map((r, i) => {
      const cx = slot * (i + .5), h = H - bot - y(r.v), k = Math.min(3, h), end = i === rows.length - 1;
      const say = end || (i === best && i < rows.length - 2);
      return `<path class="b ${cls}${end ? ' on' : ''}" d="M${cx - w / 2},${H - bot}v${-(h - k)}q0,${-k} ${k},${-k}h${w - 2 * k}q${k},0 ${k},${k}v${h - k}z"><title>${esc(monthName(r.m))}: ${num(r.v)}</title></path>
        ${say ? `<text class="v" x="${Math.min(W - 2, cx + (end ? w / 2 : 0))}" y="${y(r.v) - 5}" text-anchor="${end ? 'end' : 'middle'}">${num(r.v)}</text>` : ''}
        <text x="${cx}" y="${H - 6}" text-anchor="middle">${esc(parse(first(r.m)).toLocaleDateString(LOCALE[lang()], { month: 'short' }).replace('.', '').slice(0, 3))}</text>`;
    }).join('')}<line class="g" x1="0" x2="${W}" y1="${H - bot}" y2="${H - bot}"/></svg>`;
  }

  // ---------- the sheet ----------
  function delta(cur, prev) {
    if (prev == null) return '';
    if (!prev) return cur ? `<span class="d flat">${T('was 0', 'было 0', 'було 0')}</span>` : '<span class="d flat">—</span>';
    const r = cur / prev - 1;
    return Math.abs(r) < 0.005 ? '<span class="d flat">0%</span>' : `<span class="d ${r > 0 ? 'up' : 'down'}">${r > 0 ? '▲' : '▼'} ${pct(Math.abs(r))}</span>`;
  }
  function posDelta(cur, prev) {
    if (!cur || !prev) return '';
    const d = cur - prev;
    return Math.abs(d) < 0.05 ? '<span class="d flat">0</span>' : `<span class="d ${d < 0 ? 'up' : 'down'}">${d < 0 ? '▲' : '▼'} ${num(Math.abs(d), 1)}</span>`;
  }
  const kpi = (label, value, d, was) => `<div class="rpk"><span>${label}</span><b>${value}</b><span>${d || ''}${was != null ? ` <em>${T('was', 'было', 'було')} ${was}</em>` : ''}</span></div>`;
  const link = url => `<a href="${esc(url)}">${esc(pathOf(url))}</a>`;
  function sheet() {
    const { sc, ga } = X, { cur, prev, pm } = sc, ok = ga?.st === 'ok', name = cfg().name || siteLabel(X.u), by = LS.get('rpBy', '');
    const cr = (k, s) => s ? k / s : 0, mv = movers(sc);
    const qs = sc.queries.filter(r => r.c > 0).sort((a, b) => b.c - a.c).slice(0, 10), ps = sc.pages.filter(r => r.c > 0).sort((a, b) => b.c - a.c).slice(0, 10);
    const chg = r => !pm ? '' : `<td>${r.was ? delta(r.c, r.was.c) : `<span class="d flat">${T('new', 'новый', 'новий')}</span>`}</td>`;
    const chgPage = r => !pm ? '' : `<td>${r.was ? delta(r.c, r.was.c) : `<span class="d flat">${T('new', 'новая', 'нова')}</span>`}</td>`;
    const H = { c: T('Clicks', 'Клики', 'Кліки'), i: T('Impressions', 'Показы', 'Покази'), p: T('Position', 'Позиция', 'Позиція'), d: T('Change', 'Изменение', 'Зміна'), k: T('Leads', 'Заявки', 'Заявки') };
    const mvT = (rows, title) => `<div><h3>${title}</h3>${rows.length ? `<table><tbody>${rows.map(r => `<tr><td>${link(r.key)}</td><td>${num(r.was?.c || 0)} → ${num(r.c)}</td><td><span class="d ${r.d > 0 ? 'up' : 'down'}">${r.d > 0 ? '+' : '−'}${num(Math.abs(r.d))}</span></td></tr>`).join('')}</tbody></table>` : `<p>${T('No noticeable changes.', 'Заметных изменений нет.', 'Помітних змін немає.')}</p>`}</div>`;
    const chans = ok ? ga.channels.filter(r => r.s || r.k).slice(0, 8) : [];
    return `<article class="rp" lang="${lang()}" data-raw>
      <header class="rph"><div><h1>${esc(name)}</h1><p>${T('SEO report', 'SEO-отчёт', 'SEO-звіт')}${name !== siteLabel(X.u) ? ' · ' + esc(siteLabel(X.u)) : ''}</p></div>
        <div><b>${esc(monthName(sc.m))}</b><p>${pm ? `${T('compared with', 'сравнение:', 'порівняння:')} ${esc(monthName(pm).toLowerCase())}` : ''}</p></div></header>
      ${block('sum', T('Conclusions', 'Выводы', 'Висновки'), t('Write the conclusions', 'Напишите выводы', 'Напишіть висновки'))}
      <section><h2>${T('Google Search', 'Поиск Google', 'Пошук Google')}</h2><div class="rpks">
        ${kpi(H.c, num(cur.c), delta(cur.c, prev?.c), prev && num(prev.c))}${kpi(H.i, num(cur.i), delta(cur.i, prev?.i), prev && num(prev.i))}
        ${kpi('CTR', num(cur.ctr * 100, 2) + '%', delta(cur.ctr, prev?.ctr), prev && num(prev.ctr * 100, 2) + '%')}${kpi(T('Avg. position', 'Ср. позиция', 'Сер. позиція'), pos(cur.p), posDelta(cur.p, prev?.p), prev && pos(prev.p))}</div>
        ${ok ? `<h2>${T('Leads', 'Заявки', 'Заявки')}</h2><div class="rpks">
        ${kpi(T('Leads from Google', 'Заявки из Google', 'Заявки з Google'), num(ga.g.cur), delta(ga.g.cur, ga.g.prev), ga.g.prev != null ? num(ga.g.prev) : null)}
        ${kpi(T('Sessions from Google', 'Сеансы из Google', 'Сеанси з Google'), num(ga.s.cur), delta(ga.s.cur, ga.s.prev), ga.s.prev != null ? num(ga.s.prev) : null)}
        ${kpi(T('Leads per session', 'Заявок на сеанс', 'Заявок на сеанс'), num(cr(ga.g.cur, ga.s.cur) * 100, 2) + '%', pm ? delta(cr(ga.g.cur, ga.s.cur), cr(ga.g.prev, ga.s.prev)) : '', pm ? num(cr(ga.g.prev, ga.s.prev) * 100, 2) + '%' : null)}
        ${kpi(T('Leads, all channels', 'Заявки, все каналы', 'Заявки, усі канали'), num(ga.all.cur), delta(ga.all.cur, ga.all.prev), ga.all.prev != null ? num(ga.all.prev) : null)}</div>` : ''}</section>
      <section><h2>${T('Clicks by day', 'Клики по дням', 'Кліки по днях')}</h2><p class="rpl"><span><i class="c"></i>${esc(monthName(sc.m))}</span>${pm ? `<span><i class="p"></i>${esc(monthName(pm))}</span>` : ''}</p>${lineChart(sc)}</section>
      ${sc.trend.length > 2 ? `<section><div class="rp2"><div><h3>${T('Clicks from Google by month', 'Клики из Google по месяцам', 'Кліки з Google по місяцях')}</h3>${barChart(sc.trend, T('Clicks from Google by month', 'Клики из Google по месяцам', 'Кліки з Google по місяцях'), '')}</div>
        ${ok && ga.trend.length > 2 ? `<div><h3>${T('Leads from Google by month', 'Заявки из Google по месяцам', 'Заявки з Google по місяцях')}</h3>${barChart(ga.trend, T('Leads from Google by month', 'Заявки из Google по месяцам', 'Заявки з Google по місяцях'), 'k')}</div>` : ''}</div></section>` : ''}
      ${ps.length ? `<section><h2>${T('Top pages', 'Главные страницы', 'Головні сторінки')}</h2><table><thead><tr><th>${T('Page', 'Страница', 'Сторінка')}</th><th>${H.c}</th>${pm ? `<th>${H.d}</th>` : ''}<th>${H.p}</th>${ok ? `<th>${T('Leads from Google', 'Заявки из Google', 'Заявки з Google')}</th>` : ''}</tr></thead><tbody>
        ${ps.map(r => `<tr><td>${link(r.key)}</td><td>${num(r.c)}</td>${chgPage(r)}<td>${pos(r.p)}</td>${ok ? `<td>${num(ga.pages.get(noQuery(pathOf(r.key)).replace(/\/$/, '')) || 0)}</td>` : ''}</tr>`).join('')}</tbody></table></section>` : ''}
      ${qs.length ? `<section><h2>${T('Top queries', 'Главные запросы', 'Головні запити')}</h2><table><thead><tr><th>${T('Query', 'Запрос', 'Запит')}</th><th>${H.c}</th>${pm ? `<th>${H.d}</th>` : ''}<th>${H.i}</th><th>${H.p}</th>${pm ? `<th>${T('Position was', 'Позиция была', 'Позиція була')}</th>` : ''}</tr></thead><tbody>
        ${qs.map(r => `<tr><td>${esc(r.key)}</td><td>${num(r.c)}</td>${chg(r)}<td>${num(r.i)}</td><td>${pos(r.p)}</td>${pm ? `<td>${r.was ? pos(r.was.p) : '—'}</td>` : ''}</tr>`).join('')}</tbody></table></section>` : ''}
      ${pm ? `<section><h2>${T('Pages with the biggest change in clicks', 'Страницы, где клики изменились сильнее всего', 'Сторінки, де кліки змінилися найбільше')}</h2><div class="rp2">${mvT(mv.up, T('Growth', 'Рост', 'Зростання'))}${mvT(mv.down, T('Decline', 'Снижение', 'Зниження'))}</div></section>` : ''}
      ${chans.length ? `<section><h2>${T('Leads by channel', 'Заявки по каналам', 'Заявки за каналами')}</h2><table><thead><tr><th>${T('Channel', 'Канал', 'Канал')}</th><th>${T('Sessions', 'Сеансы', 'Сеанси')}</th><th>${H.k}</th>${pm ? `<th>${H.d}</th>` : ''}<th>${T('Leads per session', 'Заявок на сеанс', 'Заявок на сеанс')}</th></tr></thead><tbody>
        ${chans.map(r => `<tr><td>${esc(T(r.key, ...(CHANNEL[r.key] || [r.key, r.key])))}</td><td>${num(r.s)}</td><td>${num(r.k)}</td>${pm ? `<td>${delta(r.k, r.was)}</td>` : ''}<td>${r.s ? num(cr(r.k, r.s) * 100, 2) + '%' : '—'}</td></tr>`).join('')}</tbody></table></section>` : ''}
      ${block('done', T('Done this month', 'Что сделали за месяц', 'Що зробили за місяць'), t('Add what was done. Leave empty to keep this section out of the PDF.', 'Впишите, что сделали. Пустой раздел не попадёт в PDF.', 'Впишіть, що зробили. Порожній розділ не потрапить у PDF.'))}
      ${block('plan', T('Plan for next month', 'План на следующий месяц', 'План на наступний місяць'), t('Add the plan. Leave empty to keep this section out of the PDF.', 'Впишите план. Пустой раздел не попадёт в PDF.', 'Впишіть план. Порожній розділ не потрапить у PDF.'))}
      <footer>${by ? `<p><b>${T('Prepared by', 'Подготовил(а)', 'Підготував(ла)')}: ${esc(by)}</b></p>` : ''}<p>${T('Source: Google Search Console, web search, all countries and devices.', 'Источник: Google Search Console, веб-поиск, все страны и устройства.', 'Джерело: Google Search Console, вебпошук, усі країни й пристрої.')}${ok ? ' ' + T('Leads are Google Analytics 4 key events', 'Заявки: ключевые события Google Analytics 4', 'Заявки: ключові події Google Analytics 4') + ': ' + esc(ga.sel.join(', ')) + '.' : ''}</p></footer></article>`;
  }

  // ---------- controls ----------
  function gaPanel() {
    const ga = X.ga || {}, opts = ga.props ? `<select data-c="rpProp" aria-label="${t('GA4 property', 'Ресурс GA4', 'Ресурс GA4')}"><option value="">${t('Without leads', 'Без заявок', 'Без заявок')}</option>${ga.props.map(p => `<option value="${esc(p.id)}" ${p.id === ga.prop ? 'selected' : ''}>${esc(p.name)} · ${esc(p.account)}</option>`).join('')}</select>` : '';
    const say = {
      loading: t('Loading Google Analytics…', 'Загружаю Google Analytics…', 'Завантажую Google Analytics…'),
      connect: t('Connect Google Analytics to add leads. The report works without it too.', 'Подключите Google Analytics, чтобы добавить заявки. Без него отчёт тоже работает.', 'Підключіть Google Analytics, щоб додати заявки. Без нього звіт теж працює.'),
      pick: t('Pick this site’s GA4 property to add leads:', 'Выберите ресурс GA4 этого сайта, чтобы добавить заявки:', 'Оберіть ресурс GA4 цього сайту, щоб додати заявки:'),
      none: t('This property has no key events for these months, so leads are left out.', 'В этом ресурсе нет ключевых событий за эти месяцы, поэтому заявок в отчёте нет.', 'У цьому ресурсі немає ключових подій за ці місяці, тому заявок у звіті немає.'),
      noevents: t('Tick the key events that count as leads:', 'Отметьте ключевые события, которые считать заявками:', 'Позначте ключові події, які рахувати заявками:'),
      ok: t('Count as leads:', 'Считать заявками:', 'Рахувати заявками:'), err: ga.msg,
    }[ga.st] || '';
    return `<div class="row rpg"><b>${t('Leads', 'Заявки', 'Заявки')}</b>${opts}<span class="${ga.st === 'err' ? 'd down' : 'muted'}">${esc(say)}</span>
      ${ga.st === 'connect' ? `<button class="ghost" data-a="rpGa">${t('Connect Google Analytics', 'Подключить Google Analytics', 'Підключити Google Analytics')}</button>` : ''}
      ${['ok', 'noevents'].includes(ga.st) ? ga.events.map(e => `<label class="check"><input type="checkbox" data-c="rpEvent" value="${esc(e)}" ${ga.sel.includes(e) ? 'checked' : ''}> <code>${esc(e)}</code></label>`).join('') : ''}</div>`;
  }
  function controls() {
    const f = (label, html) => `<label class="f">${label}${html}</label>`, sel = (c, list, val) => `<select data-c="${c}">${list.map(([k, l]) => `<option value="${esc(k)}" ${k === val ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
    const ui = m => { const s = parse(first(m)).toLocaleDateString(LOCALE[getLang()], { month: 'long' }); return s[0].toUpperCase() + s.slice(1) + ' ' + m.slice(0, 4); };
    const list = [...new Set([X.u, ...sites().map(s => s.siteUrl)])].sort((a, b) => siteLabel(a).localeCompare(siteLabel(b)));
    const ready = X.sc && X.ga?.st !== 'loading';
    return `<div class="rpc"><div class="head"><div><h1>${t('Client report', 'Отчёт клиенту', 'Звіт клієнту')}</h1><p class="sub">${t('One month on A4 pages. Click the conclusions to edit them. The dates and filters at the top don’t apply here.', 'Один месяц на страницах A4. Нажмите на выводы, чтобы их изменить. Даты и фильтры из верхней панели здесь не действуют.', 'Один місяць на сторінках A4. Натисніть на висновки, щоб їх змінити. Дати й фільтри з верхньої панелі тут не діють.')}</p></div>
      <button class="btn" data-a="rpPrint" ${ready ? '' : 'disabled'}>${t('Save as PDF', 'Сохранить PDF', 'Зберегти PDF')}</button></div>
      <div class="panel" data-raw><div class="rpf">${f(t('Site', 'Сайт', 'Сайт'), sel('rpSite', list.map(u => [u, siteLabel(u)]), X.u))}${f(t('Month', 'Месяц', 'Місяць'), sel('rpMonth', months().map(m => [m, ui(m)]), X.month))}
        ${f(t('Compare with', 'Сравнить с', 'Порівняти з'), sel('rpCmp', [['prev', t('Previous month', 'Предыдущий месяц', 'Попередній місяць')], ['yoy', t('Same month last year', 'Тот же месяц год назад', 'Той самий місяць рік тому')]], cmpMode()))}
        ${f(t('Report language', 'Язык отчёта', 'Мова звіту'), sel('rpLang', LANGS.map(([k]) => [k, { en: 'English', uk: 'Українська', ru: 'Русский' }[k]]), lang()))}
        ${f(t('Client name', 'Название клиента', 'Назва клієнта'), `<input type="text" data-c="rpName" value="${esc(cfg().name || '')}" placeholder="${esc(siteLabel(X.u))}">`)}
        ${f(t('Prepared by', 'Кто подготовил', 'Хто підготував'), `<input type="text" data-c="rpBy" value="${esc(LS.get('rpBy', ''))}" placeholder="${t('Agency or name', 'Агентство или имя', 'Агенція або ім’я')}">`)}</div>
        ${before() ? '' : `<p class="muted hint" style="margin:10px 0 0">${t('Search Console keeps 16 months, so there is nothing to compare this month with.', 'Search Console хранит 16 месяцев, поэтому сравнить этот месяц не с чем.', 'Search Console зберігає 16 місяців, тому порівняти цей місяць немає з чим.')}</p>`}${gaPanel()}</div></div>`;
  }
  function draw() {
    if (!X.host?.isConnected) return;
    const body = X.err ? `<div class="panel empty"><p class="d down">${esc(X.err)}</p>${X.auth ? '<button class="btn" data-a="reauth">Reconnect Google</button>' : `<button class="ghost" data-a="rpRetry">${t('Try again', 'Повторить', 'Повторити')}</button>`}</div>`
      : X.sc ? sheet() : `<div class="panel empty">${t('Collecting the month…', 'Собираю данные за месяц…', 'Збираю дані за місяць…')}</div>`;
    X.host.innerHTML = controls() + body;
  }

  // The file name in the save dialog comes from the page title.
  let title = '';
  const named = () => { if (!title && X.sc && X.host?.isConnected) { title = document.title; document.title = `SEO ${hostKey(X.u)} ${X.month}`; } };
  addEventListener('beforeprint', named);
  addEventListener('afterprint', () => { if (title) { document.title = title; title = ''; } });

  const pick = u => { LS.set('rpSite', u); location.hash = '#report-' + slug(u); };
  return {
    // The app redraws the page while sites sync. An open report stays as it is, so typing isn't lost.
    keep: r => !!X.host?.isConnected && slug(X.u) === (r.slug || slug(X.u)) && !(X.auth && !S.needAuth),
    view(r) {
      const list = S.sites.map(s => s.siteUrl), u = r.slug ? list.find(x => slug(x) === r.slug) : [LS.get('rpSite', ''), sites()[0]?.siteUrl, list[0]].find(x => list.includes(x));
      if (!u) return null;
      X.u = u; X.host = null; LS.set('rpSite', u);
      if (!months().includes(X.month)) X.month = months()[0];
      return '<div id="rp"></div>';
    },
    mount(host) { X.host = host; if (S.mode === 'gsc') gaModule().catch(() => {}); load(); },
    reset() { X.host = null; X.cache.clear(); X.props = null; X.run++; X.sc = null; X.ga = null; },
    refresh() { X.cache.clear(); X.props = null; if (X.host?.isConnected) load(); },
    act: {
      rpPrint: () => { document.activeElement?.blur?.(); named(); print(); },
      rpRetry: () => load(),
      rpReset: el => { const text = { ...cfg().text }; delete text[textKey(el.dataset.k)]; setCfg({ text }); draw(); },
      rpGa: async () => {
        try {
          const [mod, conf] = await Promise.all([gaModule(), import('../analytics/js/config.js?v=202612280656')]);
          let id = ''; try { id = JSON.parse(localStorage.getItem('pulsedeck:clientId') || '""'); } catch {}
          await mod.signIn(id || conf.DEFAULT_CLIENT_ID);
          load(true);
        } catch (e) { toast(e.message); }
      },
    },
    inp: {
      rpText: el => {
        const k = el.dataset.k, v = el.innerText.replace(/\n+$/, ''), text = { ...cfg().text }, same = v.trim() === draft(k).trim();
        if (same) delete text[textKey(k)]; else text[textKey(k)] = v;
        setCfg({ text });
        const s = el.closest('.rpb'); s.classList.toggle('none', !v.trim()); s.querySelector('.rpr').hidden = same;
        if (!v.trim()) el.textContent = '';
      },
    },
    chg: {
      rpSite: el => pick(el.value),
      rpMonth: el => { X.month = el.value; load(); },
      rpCmp: el => { LS.set('rpCmp', el.value); load(); },
      rpLang: el => { setCfg({ lang: el.value }); draw(); },
      rpName: el => { setCfg({ name: el.value.trim() }); draw(); },
      rpBy: el => { LS.set('rpBy', el.value.trim()); draw(); },
      rpProp: el => { setCfg({ prop: el.value, events: undefined }); load(true); },
      rpEvent: () => { setCfg({ events: [...X.host.querySelectorAll('[data-c=rpEvent]:checked')].map(x => x.value) }); load(true); },
    },
  };
}
