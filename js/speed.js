// The Speed page: Core Web Vitals for every site and its top pages, with Lighthouse on request.
// app.js passes in what the view shares with the rest of the app.
import { esc, fmt, addDays, today, siteLabel, slug, debounce, pool } from './util.js?v=202612221349';
import { LS, idbGet, idbSet } from './store.js?v=202612221349';
import { t, getLang } from './i18n.js?v=202612221349';
import { AuthError } from './gsc.js?v=202612221349';
import { crux, lighthouse, verdict, rate, KeyError, QuotaError } from './psi.js?v=202612221349';
import { DEFAULT_PSI_KEY } from './config.js?v=202612221349';

const DAY = 864e5;
const ORDER = { poor: 0, ni: 1, good: 2, none: 3, err: 4, wait: 5 };
const sec = v => v == null ? '—' : (v / 1000).toFixed(1) + t(' s', ' с', ' с');
const ms = v => v == null ? '—' : fmt.int(v) + t(' ms', ' мс', ' мс');
const F = { lcp: sec, inp: ms, cls: v => v == null ? '—' : v.toFixed(2) };
const VD = { good: 'PASS', ni: 'ni', poor: 'FAIL', none: '', err: 'err', wait: '' };
const word = k => ({ good: t('Good', 'Хорошо', 'Добре'), ni: t('Needs work', 'Нужно улучшить', 'Потрібно покращити'), poor: t('Poor', 'Плохо', 'Погано'),
  none: t('No data', 'Нет данных', 'Немає даних'), err: t('Error', 'Ошибка', 'Помилка'), wait: t('Waiting', 'В очереди', 'У черзі') }[k]);
const badge = k => `<span class="vd ${VD[k]}">${word(k)}</span>`;
const cell = (m, k) => `<td><span class="cw ${rate(k, m?.[k])}">${F[k](m?.[k])}</span></td>`;
const scoreOf = l => l.score >= 90 ? 'good' : l.score >= 50 ? 'ni' : 'poor';
const path = u => u.replace(/^https?:\/\/[^/]+/, '') || '/';

export function speedPage({ S, provider, sites, avatar, waiting, expBtns, render, updateChrome, isOpen, toast }) {
  const X = { form: LS.get('spForm', 'PHONE'), top: LS.get('spTop', 10), show: '', open: new Set(), openLab: '', keyForm: false, err: '', run: 0, busy: false, left: 0, total: 0, labBusy: new Set(), tried: new Set(), paused: false, draft: null, rec: null, loading: null };
  const key = () => LS.get('psiKey', '') || DEFAULT_PSI_KEY;
  const ready = () => S.mode === 'demo' || !!key();
  const redraw = debounce(() => { if (isOpen()) render(); }, 250);
  const recKey = () => 'speed|' + provider().id;
  const save = debounce(() => { if (X.rec) idbSet('series', X.recKey, X.rec); }, 800);

  // rec.sites: "FORM|property" → { at, top, origin, m, pages: [{ url, c, i, m }] }. rec.lab: "FORM|url" → Lighthouse result.
  function load() {
    const k = recKey();
    X.loading ||= idbGet('series', k).then(r => { if (k !== recKey()) return; X.recKey = k; X.rec = r || { sites: {}, lab: {} }; X.loading = null; if (isOpen()) render(); });
  }
  const siteRec = u => X.rec?.sites[X.form + '|' + u];
  const labKey = url => X.form + '|' + url;
  const fresh = r => r && !r.err && r.pages.length && r.top >= X.top && Date.now() - r.at < DAY;

  const triedKey = u => [X.form, X.top, u].join('|');
  const isDue = s => !fresh(siteRec(s.siteUrl)) && !X.tried.has(triedKey(s.siteUrl));

  const askField = (target, form) => { const P = provider(); return P.crux ? P.crux(target, form) : crux(key(), target, form); };
  const askLab = (url, form) => { const P = provider(); return P.lighthouse ? P.lighthouse(url, form) : lighthouse(key(), url, form, getLang()); };

  async function checkSite(u, form, top, alive) {
    const end = addDays(today(), -2);
    // Some rows differ only by #fragment, which is the same page for speed.
    const rows = await provider().breakdown(u, 'page', addDays(end, -27), end, { type: 'web' }, 1000), m = new Map();
    for (const r of rows) { const url = r.key.split('#')[0], o = m.get(url) || { url, c: 0, i: 0 }; o.c += r.c; o.i += r.i; m.set(url, o); }
    const pages = [...m.values()].sort((a, b) => b.c - a.c || b.i - a.i).slice(0, top);
    // A site without clicks or impressions still has a home page to test.
    if (!pages.length) pages.push({ url: u.startsWith('sc-domain:') ? `https://${u.slice(10)}/` : u, c: 0, i: 0 });
    // A domain property can span subdomains: take the one its most visited page is on.
    const origin = new URL(pages[0].url).origin;
    const site = await askField({ origin }, form);
    for (const p of pages) { if (!alive()) return null; p.m = await askField({ url: p.url }, form); }
    return { at: Date.now(), top, origin, m: site, pages };
  }

  async function check(todo) {
    if (!todo.length || X.busy) return;
    todo.forEach(s => X.tried.add(triedKey(s.siteUrl)));
    const id = ++X.run, form = X.form, top = X.top, alive = () => X.run === id, rec = X.rec;
    Object.assign(X, { busy: true, err: '', left: todo.length, total: todo.length });
    render();
    await pool(todo, 3, async s => {
      if (!alive()) return;
      try { const r = await checkSite(s.siteUrl, form, top, alive); if (r && alive()) rec.sites[form + '|' + s.siteUrl] = r; }
      catch (e) {
        if (!alive()) return;
        if (e instanceof AuthError || e instanceof KeyError || e instanceof QuotaError) { X.run++; X.busy = false; stopOn(e); return; }
        // Keep the last good numbers if there are any.
        rec.sites[form + '|' + s.siteUrl] ||= { at: Date.now(), top, err: e.message, pages: [] };
      }
    }, () => { if (alive()) { X.left--; save(); redraw(); } });
    if (alive()) { X.busy = false; save(); if (isOpen()) render(); }
  }
  function stopOn(e) {
    if (e instanceof AuthError) { S.needAuth = true; X.tried.clear(); updateChrome(); }
    else { X.err = e.message; X.keyForm = e instanceof KeyError; }
    if (isOpen()) render();
  }

  async function runLab(urls) {
    const form = X.form, rec = X.rec, todo = urls.filter(u => !X.labBusy.has(form + '|' + u));
    todo.forEach(u => X.labBusy.add(form + '|' + u));
    X.err = ''; render();
    let stop = false;
    await pool(todo, 3, async url => {
      const k = form + '|' + url;
      try { if (!stop) rec.lab[k] = await askLab(url, form); }
      catch (e) { if (e instanceof KeyError || e instanceof QuotaError) { if (!stop) { stop = true; stopOn(e); } } else rec.lab[k] = { err: e.message, at: Date.now() }; }
      X.labBusy.delete(k);
    }, () => { if (X.rec === rec) save(); redraw(); });
  }

  // Average of the tested pages: the only number for sites Chrome has too little data on.
  function siteLab(pages) {
    const done = pages.map(p => X.rec.lab[labKey(p.url)]).filter(l => l?.score != null);
    return { n: done.length, busy: pages.some(p => X.labBusy.has(labKey(p.url))), score: done.length ? Math.round(done.reduce((a, l) => a + l.score, 0) / done.length) : null };
  }
  function siteLabCell(x) {
    if (!x.pages.length) return '—';
    if (x.lab.busy) return `<span class="muted">${t('Testing…', 'Проверяю…', 'Перевіряю…')} ${x.lab.n} / ${x.pages.length}</span>`;
    if (x.lab.n) return `<span class="cw ${scoreOf(x.lab)}">${x.lab.score}</span> <span class="muted">${t('pages', 'страниц', 'сторінок')}: ${x.lab.n}</span>`;
    return `<button class="ghost sm" data-a="spLabAll" data-u="${esc(x.s.siteUrl)}">${t('Test', 'Проверить', 'Перевірити')} (${x.pages.length})</button>`;
  }

  const status = r => !r ? 'wait' : r.err ? 'err' : verdict(r.m);
  function rows() {
    return sites().map(s => {
      const r = siteRec(s.siteUrl), pages = (r?.pages || []).slice(0, X.top), known = pages.filter(p => verdict(p.m) !== 'none'), bad = known.filter(p => verdict(p.m) !== 'good');
      const c = pages.reduce((a, p) => a + p.c, 0);
      return { s, r, pages, known, bad, status: status(r), lab: siteLab(pages), c, badC: bad.reduce((a, p) => a + p.c, 0) };
    }).sort((a, b) => ORDER[a.status] - ORDER[b.status] || b.badC - a.badC || b.c - a.c);
  }

  function labCell(url) {
    const k = labKey(url), l = X.rec.lab[k];
    if (X.labBusy.has(k)) return `<span class="muted">${t('Testing…', 'Проверяю…', 'Перевіряю…')}</span>`;
    const again = `<button class="ghost sm" data-a="spLab" data-u="${esc(url)}">${l ? t('Again', 'Ещё раз', 'Ще раз') : t('Test', 'Проверить', 'Перевірити')}</button>`;
    if (!l) return again;
    if (l.err) return `<span class="d down" title="${esc(l.err)}">${word('err')}</span> ${again}`;
    return `<button class="ghost sm cw ${scoreOf(l)}" data-a="spFix" data-u="${esc(url)}" aria-expanded="${X.openLab === k}">${l.score} ${X.openLab === k ? '▴' : '▾'}</button> ${again}`;
  }
  function labRow(url) {
    const k = labKey(url), l = X.rec.lab[k];
    if (!l || (!l.err && X.openLab !== k)) return '';
    if (l.err) return `<tr><td colspan="7" class="lab d down">${esc(l.err)}</td></tr>`;
    const gain = f => [f.ms >= 50 && `−${sec(f.ms)}`, f.cls >= 0.01 && `CLS −${f.cls.toFixed(2)}`, f.kb >= 20 && `−${fmt.int(f.kb)} ${t('KB', 'КБ', 'КБ')}`].filter(Boolean).join(' · ');
    return `<tr><td colspan="7" class="lab"><p class="muted">Lighthouse, ${new Date(l.at).toLocaleDateString(getLang() === 'en' ? 'en-GB' : getLang(), { day: 'numeric', month: 'short' })}: FCP ${sec(l.fcp)} · LCP ${sec(l.lcp)} · TBT ${ms(l.tbt)} · CLS ${F.cls(l.cls)} · Speed Index ${sec(l.si)}</p>
      ${l.fixes.length ? `<b>${t('What to fix first', 'Что исправить в первую очередь', 'Що виправити насамперед')}</b><ul>${l.fixes.map(f => `<li>${esc(f.title)} <span class="muted">${gain(f)}</span></li>`).join('')}</ul>` : `<p>${t('Lighthouse found nothing big to fix.', 'Lighthouse не нашёл ничего существенного.', 'Lighthouse не знайшов нічого суттєвого.')}</p>`}
      <a href="https://pagespeed.web.dev/analysis?url=${encodeURIComponent(url)}&form_factor=${X.form === 'DESKTOP' ? 'desktop' : 'mobile'}" target="_blank" rel="noopener">${t('Full report in PageSpeed Insights ↗', 'Полный отчёт в PageSpeed Insights ↗', 'Повний звіт у PageSpeed Insights ↗')}</a></td></tr>`;
  }
  function details(x) {
    const u = x.s.siteUrl;
    if (!x.r) return '';
    if (x.r.err) return `<tr class="sub"><td colspan="8" class="d down">${esc(x.r.err)}</td></tr>`;
    return `<tr class="sub"><td colspan="8"><div class="row" style="justify-content:space-between;margin:4px 0 8px"><span class="muted">${t('Site numbers are for', 'Цифры сайта — по', 'Цифри сайту — по')} ${esc(x.r.origin)}. ${t('Pages are sorted by clicks.', 'Страницы — по убыванию кликов.', 'Сторінки — за спаданням кліків.')}</span>
      <span class="row"><button class="ghost sm" data-a="spLabAll" data-u="${esc(u)}" ${x.pages.length ? '' : 'disabled'}>${t('Test all with Lighthouse', 'Проверить все в Lighthouse', 'Перевірити всі в Lighthouse')} (${x.pages.length})</button><a class="ghost sm" href="#site-${slug(u)}">${t('Site page', 'Страница сайта', 'Сторінка сайту')}</a></span></div>
      <table class="t"><thead><tr><th>${t('Page', 'Страница', 'Сторінка')}</th><th>${t('Clicks', 'Клики', 'Кліки')}</th><th>Core Web Vitals</th><th>LCP</th><th>INP</th><th>CLS</th><th>Lighthouse</th></tr></thead><tbody>
      ${x.pages.map(p => `<tr><td class="k"><a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.url.startsWith(x.r.origin + '/') ? path(p.url) : p.url)}</a></td><td>${fmt.int(p.c)}</td><td>${badge(verdict(p.m))}</td>${cell(p.m, 'lcp')}${cell(p.m, 'inp')}${cell(p.m, 'cls')}<td>${labCell(p.url)}</td></tr>${labRow(p.url)}`).join('')}</tbody></table></td></tr>`;
  }

  function keyPanel() {
    const origin = /^https?:/.test(location.origin) ? location.origin : 'https://YOUR-NAME.github.io', link = (h, l) => `<a href="${h}" target="_blank" rel="noopener">${l}</a>`;
    const lib = 'https://console.cloud.google.com/apis/library/';
    return `<div class="panel" style="margin-bottom:16px"><h2>${t('Google API key', 'API-ключ Google', 'API-ключ Google')}</h2>
      <p class="muted" style="margin-top:0">${t('Speed data comes from two free Google APIs that need a key. Search Console sign-in does not cover them.', 'Данные о скорости берутся из двух бесплатных API Google, которым нужен ключ. Вход в Search Console их не открывает.', 'Дані про швидкість беруться з двох безкоштовних API Google, яким потрібен ключ. Вхід у Search Console їх не відкриває.')}</p>
      <ol class="steps">
        <li>${t('Enable', 'Включите', 'Увімкніть')} ${link(lib + 'chromeuxreport.googleapis.com', 'Chrome UX Report API')} ${t('and', 'и', 'та')} ${link(lib + 'pagespeedonline.googleapis.com', 'PageSpeed Insights API')} ${t('in one project.', 'в одном проекте.', 'в одному проєкті.')}</li>
        <li>${t('Create an API key under', 'Создайте API-ключ в разделе', 'Створіть API-ключ у розділі')} ${link('https://console.cloud.google.com/apis/credentials', 'Credentials')}.</li>
        <li>${t('Restrict it to these two APIs and to the website', 'Ограничьте его этими двумя API и сайтом', 'Обмежте його цими двома API та сайтом')} <code>${esc(origin)}/*</code>.</li></ol>
      <form id="spKeyForm" class="row"><input type="text" id="spKey" data-i="spKey" value="${esc(X.draft ?? LS.get('psiKey', ''))}" placeholder="AIza…" aria-label="API key" autocomplete="off" spellcheck="false" style="flex:1 1 280px"><button class="btn">${t('Save key', 'Сохранить ключ', 'Зберегти ключ')}</button></form>
      <p class="muted" style="font-size:14px;margin-bottom:0">${t('The key stays in this browser and is left out of the settings export.', 'Ключ хранится только в этом браузере и не попадает в экспорт настроек.', 'Ключ зберігається лише в цьому браузері й не потрапляє в експорт налаштувань.')}</p></div>`;
  }

  function view() {
    if (!S.sites.length) return waiting(t('Speed', 'Скорость', 'Швидкість'));
    const can = ready();
    if (!X.rec) load();
    // Each site is checked by itself once per visit; more follow when the filter changes.
    else if (can && !X.busy && !X.err && !X.paused && !S.needAuth && sites().some(isDue)) setTimeout(() => check(sites().filter(isDue)), 0);
    const all = X.rec ? rows() : [], n = k => all.filter(x => x.status === k).length, list = all.filter(x => !X.show || x.status === X.show);
    const done = X.total - X.left, bad = n('poor') + n('ni');
    const title = X.busy ? t(`Checking speed: ${done} of ${X.total} sites…`, `Проверяю скорость: ${done} из ${X.total}…`, `Перевіряю швидкість: ${done} з ${X.total}…`)
      : !can || (!bad && n('wait')) ? t('Site speed', 'Скорость сайтов', 'Швидкість сайтів')
      : bad ? t(`Core Web Vitals not passed: ${bad} of ${all.length} sites`, `Не проходят Core Web Vitals: ${bad} из ${all.length}`, `Не проходять Core Web Vitals: ${bad} з ${all.length}`)
      : !n('good') ? t('Too few Chrome visits for Core Web Vitals', 'Мало визитов для Core Web Vitals', 'Замало візитів для Core Web Vitals')
      : t('No site fails Core Web Vitals', 'Проваленных Core Web Vitals нет', 'Провалених Core Web Vitals немає');
    const seg = (v, l) => `<button class="${X.form === v ? 'on' : ''}" data-a="spForm" data-v="${v}">${l}</button>`;
    return `<div class="head"><div><h1>${title}</h1><p class="sub">${t('What real Chrome users got over the last 28 days, 75th percentile, for each site and its top pages by clicks.', 'Что видели реальные пользователи Chrome за последние 28 дней (75-й процентиль): по сайту и его топ-страницам по кликам.', 'Що бачили реальні користувачі Chrome за останні 28 днів (75-й процентиль): за сайтом і його топ-сторінками за кліками.')}</p></div>
      <div class="row"><div class="seg">${seg('PHONE', t('Phone', 'Телефон', 'Телефон'))}${seg('DESKTOP', t('Desktop', 'Компьютер', 'Комп’ютер'))}</div>
        <select data-c="spTop" aria-label="${t('Pages per site', 'Страниц на сайт', 'Сторінок на сайт')}">${[5, 10, 25].map(k => `<option value="${k}" ${X.top === k ? 'selected' : ''}>${t(`Top ${k} pages`, `Топ-${k} страниц`, `Топ-${k} сторінок`)}</option>`).join('')}</select>
        ${X.busy ? `<button class="ghost" data-a="spStop">${t('Stop', 'Остановить', 'Зупинити')}</button>` : `<button class="ghost" data-a="spCheck" ${can && X.rec ? '' : 'disabled'}>${t('Check again', 'Проверить заново', 'Перевірити знову')}</button>`}
        ${S.mode === 'gsc' ? `<button class="ghost" data-a="spKeyForm">${t('API key', 'API-ключ', 'API-ключ')}</button>` : ''}${can ? expBtns('speed') : ''}</div></div>
    ${X.err ? `<div class="panel d down" style="margin-bottom:16px;white-space:normal">${esc(X.err)}</div>` : ''}
    ${!can || X.keyForm ? keyPanel() : ''}
    ${!can ? '' : `${X.busy ? `<div class="pbar" style="margin-bottom:14px"><i style="width:${done / X.total * 100}%"></i></div>` : ''}
    <div class="toolbar"><div class="chips" style="margin:0"><button class="chip ${X.show ? '' : 'on'}" data-a="spShow" data-v="">${t('All', 'Все', 'Усі')}<span>${all.length}</span></button>${['poor', 'ni', 'good', 'none', 'err'].filter(k => n(k) || X.show === k).map(k => `<button class="chip ${X.show === k ? 'on' : ''}" data-a="spShow" data-v="${k}">${word(k)}<span>${n(k)}</span></button>`).join('')}</div>
      <input type="search" id="spq" class="search" data-i="q" placeholder="${t('Filter sites', 'Фильтр сайтов', 'Фільтр сайтів')}" value="${esc(S.q)}" aria-label="${t('Filter sites', 'Фильтр сайтов', 'Фільтр сайтів')}"></div>
    <div class="panel scroll" style="padding:4px 8px"><table class="t"><thead><tr><th>${t('Site', 'Сайт', 'Сайт')}</th><th>Core Web Vitals</th><th title="Largest Contentful Paint">LCP</th><th title="Interaction to Next Paint">INP</th><th title="Cumulative Layout Shift">CLS</th><th>${t('Top pages passed', 'Топ-страниц прошло', 'Топ-сторінок пройшло')}</th><th>${t('Clicks on failing pages', 'Клики на непрошедших', 'Кліки на тих, що не пройшли')}</th><th title="${t('Average score of the tested top pages', 'Средняя оценка проверенных топ-страниц', 'Середня оцінка перевірених топ-сторінок')}">Lighthouse</th></tr></thead><tbody>
    ${list.map(x => { const u = x.s.siteUrl, on = X.open.has(u); return `<tr class="spr" data-a="spOpen" data-u="${esc(u)}"><td><button class="nm" aria-expanded="${on}">${avatar(u)}${esc(siteLabel(u))} <span class="muted">${on ? '▴' : '▾'}</span></button></td><td>${badge(x.status)}</td>${cell(x.r?.m, 'lcp')}${cell(x.r?.m, 'inp')}${cell(x.r?.m, 'cls')}
      <td>${x.known.length ? `${x.known.length - x.bad.length} / ${x.known.length}` : '—'}</td><td>${x.badC ? fmt.int(x.badC) : x.known.length ? '0' : '—'}</td><td>${siteLabCell(x)}</td></tr>${on ? details(x) : ''}`; }).join('') || `<tr><td colspan="8" class="muted">${X.rec ? t('Nothing matches.', 'Ничего не найдено.', 'Нічого не знайдено.') : 'Loading…'}</td></tr>`}</tbody></table></div>
    <p class="foot">${t('Good: LCP up to 2.5 s, INP up to 200 ms, CLS up to 0.1. “No data” means too few Chrome visits for Google to report; Lighthouse still works for such pages. Checked once a day.', 'Хорошо: LCP до 2,5 с, INP до 200 мс, CLS до 0,1. «Нет данных» — у страницы слишком мало визитов из Chrome, чтобы Google показал цифры; Lighthouse для неё всё равно работает. Обновляется раз в день.', 'Добре: LCP до 2,5 с, INP до 200 мс, CLS до 0,1. «Немає даних» — у сторінки замало візитів із Chrome, щоб Google показав цифри; Lighthouse для неї все одно працює. Оновлюється раз на день.')}</p>`}`;
  }

  // A running check belongs to the old form factor, page count or account.
  const cancel = () => { X.run++; X.busy = false; X.paused = false; X.tried.clear(); };
  const toggle = u => X.open.has(u) ? X.open.delete(u) : X.open.add(u);
  return {
    view,
    reset() { cancel(); Object.assign(X, { rec: null, loading: null, err: '', openLab: '', show: '' }); X.open.clear(); X.labBusy.clear(); },
    saveKey(v) {
      v = v.trim(); X.draft = null; LS.set('psiKey', v); X.err = ''; X.keyForm = false; cancel();
      toast(v ? t('Key saved', 'Ключ сохранён', 'Ключ збережено') : t('Key removed', 'Ключ удалён', 'Ключ видалено')); render();
    },
    act: {
      spForm: el => { cancel(); X.form = el.dataset.v; LS.set('spForm', X.form); render(); },
      spShow: el => { X.show = el.dataset.v; render(); },
      spOpen: el => { toggle(el.dataset.u || el.closest('tr').dataset.u); render(); },
      spSite: el => { X.paused = false; X.open.clear(); X.open.add(el.dataset.u); X.show = ''; S.q = siteLabel(el.dataset.u); location.hash = '#speed'; },
      spCheck: () => { X.paused = false; X.err = ''; check(sites()); },
      spStop: () => { cancel(); X.paused = true; render(); },
      spKeyForm: () => { X.keyForm = !X.keyForm; render(); },
      spLab: el => runLab([el.dataset.u]),
      spLabAll: el => runLab(siteRec(el.dataset.u).pages.slice(0, X.top).map(p => p.url)),
      spFix: el => { const k = labKey(el.dataset.u); X.openLab = X.openLab === k ? '' : k; render(); },
    },
    // Kept while typing, because a background refresh redraws the form.
    inp: { spKey: el => { X.draft = el.value; } },
    chg: { spTop: el => { cancel(); X.top = +el.value; LS.set('spTop', X.top); render(); } },
    exportRows: () => !X.rec ? [] : rows().flatMap(x => !x.r || x.r.err ? [] : [{ url: x.r.origin, c: '', m: x.r.m, level: 'site' }, ...x.pages.map(p => ({ ...p, level: 'page' }))].map(p => {
      const l = X.rec.lab[labKey(p.url)], v = k => p.m?.[k] ?? '';
      return { site: x.s.siteUrl, level: p.level, url: p.url, device: X.form.toLowerCase(), clicks: p.c, core_web_vitals: verdict(p.m).replace('ni', 'needs work').replace('none', 'no data'), lcp_ms: v('lcp'), inp_ms: v('inp'), cls: v('cls'), fcp_ms: v('fcp'), ttfb_ms: v('ttfb'), lighthouse: l?.score ?? '', to_fix: (l?.fixes || []).map(f => f.title).join('; ') };
    })),
  };
}
