// The SERP page: Google results for any query, country and language, the pages behind them taken apart,
// a comparison with the user's page and a brief for the writer. app.js passes in what is shared.
import { esc, fmt, addDays, today, siteLabel, hostOf, debounce, pool, download } from './util.js?v=202612301415';
import { LS, idbGet, idbSet, idbDel } from './store.js?v=202612301415';
import { t, getLang } from './i18n.js?v=202612301415';
import { AuthError } from './gsc.js?v=202612301415';
import { ALL_COUNTRIES, alpha2, countryName } from './countries.js?v=202612301415';
import { helper, ping, searchPage, fetchPage, runSearch, retry, googleUrl, isGoto } from './serp.js?v=202612301415';
import { parsePage, compare } from './pageparse.js?v=202612301415';
import { demoSerp } from './serpdemo.js?v=202612301415';
import { demoProvider } from './demo.js?v=202612301415';

const KEEP = 60, MAX_Q = 50, FREE = 5000;
const LANGS = ['en', 'uk', 'ru', 'pl', 'de', 'fr', 'it', 'es', 'pt', 'pt-BR', 'nl', 'cs', 'sk', 'ro', 'hu', 'bg', 'el', 'tr', 'ar', 'iw', 'hi', 'id', 'vi', 'th', 'ja', 'ko', 'zh-CN', 'zh-TW', 'sv', 'da', 'no', 'fi', 'et', 'lv', 'lt', 'hr', 'sr', 'sl', 'ka', 'hy', 'az', 'kk'];
const HOME = { UA: 'uk', RU: 'ru', US: 'en', GB: 'en', CA: 'en', AU: 'en', IE: 'en', PL: 'pl', DE: 'de', AT: 'de', CH: 'de', FR: 'fr', BE: 'nl', NL: 'nl', IT: 'it', ES: 'es', MX: 'es', AR: 'es', PT: 'pt', BR: 'pt-BR', CZ: 'cs', SK: 'sk', RO: 'ro', HU: 'hu', BG: 'bg', GR: 'el', TR: 'tr', IL: 'iw', KZ: 'ru', GE: 'ka', JP: 'ja', KR: 'ko', SE: 'sv', DK: 'da', NO: 'no', FI: 'fi', EE: 'et', LV: 'lv', LT: 'lt', HR: 'hr', RS: 'sr', SI: 'sl' };
const langName = l => { try { return new Intl.DisplayNames([getLang()], { type: 'language' }).of(l === 'iw' ? 'he' : l); } catch { return l; } };
const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };
const path = u => { try { const x = new URL(u); return decodeURI(x.pathname + x.search); } catch { return u; } };
const same = (a, b) => { const n = u => String(u).replace(/#.*$/, '').replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, ''); return n(a) === n(b); };
// Until a google.com/goto link is opened, the site is known only from the line Google shows.
const hostOfRow = o => isGoto(o.url) ? (o.shown || '').split(/[\s›/]/)[0] || 'google.com' : host(o.url);
const pathOfRow = o => isGoto(o.url) ? (o.shown || '').replace(/^[^\s›/]+\s*/, '') : path(o.url);
const sleep = ms => new Promise(r => setTimeout(r, ms));
// Google lets a few of these links from one page of results through at once and then makes the visitor wait,
// so they are opened one by one with a pause.
const GOTO_PAUSE = 4500, GOTO_WAIT = 25000;
const A = (u, s, c = '') => `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer"${c}>${s}</a>`;
const md = s => String(s).replace(/\s+/g, ' ').replace(/\|/g, '/');

const Yes = () => t('Yes', 'Да', 'Так'), No = () => t('No', 'Нет', 'Ні');
const BLOCK = () => ({ toc: t('Table of contents', 'Оглавление', 'Зміст'), faq: t('Questions and answers', 'Вопросы и ответы', 'Запитання та відповіді'), table: t('Tables', 'Таблицы', 'Таблиці'), list: t('Lists', 'Списки', 'Списки'), video: t('Video', 'Видео', 'Відео'),
  form: t('Form', 'Форма', 'Форма'), phone: t('Phone or messenger link', 'Ссылка на телефон или мессенджер', 'Посилання на телефон чи месенджер'), author: t('Author', 'Автор', 'Автор'), date: t('Date', 'Дата', 'Дата'), schema: t('Schema.org markup', 'Микроразметка Schema.org', 'Мікророзмітка Schema.org') });
const NUM = () => ({ words: t('Words in the text', 'Слов в тексте', 'Слів у тексті'), h2: 'H2', h3: 'H3', imgs: t('Images', 'Картинки', 'Зображення'), lists: t('Lists', 'Списки', 'Списки'), tables: t('Tables', 'Таблицы', 'Таблиці'), inner: t('Internal links in the text', 'Внутренние ссылки в тексте', 'Внутрішні посилання в тексті'), titleLen: t('Title, characters', 'Title, символов', 'Title, символів'), descLen: t('Description, characters', 'Description, символов', 'Description, символів') });

export function serpPage({ S, provider, matchSite, expBtns, render, updateChrome, isOpen, toast, copyText }) {
  const X = { text: '', gl: LS.get('seGl', ''), hl: LS.get('seHl', ''), device: LS.get('seDev', 'mobile'), depth: LS.get('seDepth', 10), ai: LS.get('seAi', false), site: '',
    sample: false, demoSites: [], rec: null, recId: '', loading: false, cur: null, tab: 'results', openPage: '', busy: false, run: 0, err: '', setup: false, helper: null, mineBusy: false, draftKey: null, draftZone: null, draftMine: null, loadingQ: false, live: new Map() };
  const demo = () => S.mode === 'demo' || X.sample;
  let demoSource = null;
  const demoSrc = () => demoSource ||= demoSerp();
  const prov = () => X.sample ? demoProvider() : provider();
  const sites = () => X.sample ? X.demoSites : S.sites;
  const site = () => sites().some(s => s.siteUrl === X.site) ? X.site : S.mode === 'demo' || X.sample ? sites()[0]?.siteUrl || '' : '';
  const key = () => LS.get('bdKey', ''), zone = () => LS.get('bdZone', '') || 'serp_api1';
  const ready = () => demo() || (!!key() && !!X.helper);
  const redraw = debounce(() => { if (isOpen()) render(); }, 200);
  const id = () => 'serp|' + (X.sample ? 'demo' : provider().id);
  const used = () => { const u = LS.get('bdUsed', {}); return u.m === today().slice(0, 7) ? u.n : 0; };
  const spend = () => { if (!demo()) LS.set('bdUsed', { m: today().slice(0, 7), n: used() + 1 }); };
  const queries = () => [...new Set(X.text.split('\n').map(s => s.trim().replace(/\s+/g, ' ')).filter(Boolean))].slice(0, MAX_Q);

  // The list of searches is one record; each search with its pages is a record of its own.
  const meta = r => ({ id: r.id, at: r.at, q: r.q, n: r.serp.organic.length });
  function load() {
    const k = id();
    if (X.loading === k) return;
    X.loading = k;
    idbGet('series', k).then(async list => {
      if (k !== id()) return;
      X.rec = list || []; X.recId = k; X.loading = false;
      if (X.rec.length && !X.cur) await open(X.rec[0].id);
      else if (isOpen()) render();
      // Demo mode shows a finished example at once.
      if (!X.rec.length && demo() && !X.busy && isOpen()) { X.text ||= 'dental implants cost'; start(); }
    });
  }
  const checkHelper = () => ping().then(ok => { const v = ok && helper.version; if (X.helper !== v) { X.helper = v; if (isOpen()) render(); } });
  const saveList = () => idbSet('series', X.recId, X.rec);
  const saveRun = (r, k = X.recId) => idbSet('series', k + '|' + r.id, r);
  async function open(rid) {
    const k = id(), r = X.live.get(rid) || await idbGet('series', k + '|' + rid);
    if (k !== id()) return;
    X.openPage = ''; X.draftMine = null;
    if (r) X.cur = r; else { X.rec = X.rec.filter(x => x.id !== rid); saveList(); }
    if (isOpen()) render();
  }

  async function getPage(url, hl) {
    const r = demo() ? await demoSrc().page(url) : await fetchPage(url, hl);
    return parsePage(r.html, r);
  }
  const why = e => ({ bad: t('this address cannot be opened', 'этот адрес открыть нельзя', 'цю адресу відкрити не можна'), timeout: t('no answer in 28 seconds', 'нет ответа за 28 секунд', 'немає відповіді за 28 секунд'), net: t('the site refused the connection', 'сайт не принял соединение', 'сайт не прийняв з’єднання'), type: t('not a web page', 'это не веб-страница', 'це не вебсторінка') }[e.code] || e.message);

  // Opens the page behind a result. A goto link is replaced with the real address once it is known.
  async function loadRow(r, o) {
    const from = o.url, settle = url => { if (isGoto(from) && url && !isGoto(url)) { o.url = url; delete r.pages[from]; if (X.openPage === from) X.openPage = url; } };
    try {
      const p = await getPage(from, r.q.hl);
      if (isGoto(p.url)) { r.pages[from] = { err: t('Google has not given the address yet', 'Google пока не отдал адрес страницы', 'Google поки не віддав адресу сторінки'), hold: true }; return; }
      settle(p.url); r.pages[o.url] = p;
    } catch (e) {
      if (e.code === 'silent' || e.code === 'gone') X.helper = false;
      settle(e.url); r.pages[o.url] = { err: why(e) };
    }
  }
  // Every page is saved as soon as it is read, so closing the tab halfway loses nothing.
  async function loadPages(r, rows, alive, k) {
    const direct = rows.filter(o => !isGoto(o.url)), chains = [...new Set(rows.map(o => o.from))].map(f => rows.filter(o => isGoto(o.url) && o.from === f));
    const step = async o => { if (alive()) { await loadRow(r, o); if (alive()) { saveRun(r, k); redraw(); } } };
    const chain = async list => {
      // The user's own page goes first: the comparison needs it.
      list = [...list].sort((a, b) => isOwn(r, b) - isOwn(r, a));
      for (let round = 0; list.length && round < 3 && alive(); round++) {
        if (round) await sleep(GOTO_WAIT);
        for (const [i, o] of list.entries()) {
          if (i) await sleep(GOTO_PAUSE);
          if (!alive()) return;
          await step(o);
          if (r.pages[o.url]?.hold) break;
        }
        list = list.filter(o => isGoto(o.url) && (!r.pages[o.url] || r.pages[o.url].hold));
      }
    };
    await Promise.all([pool(direct, 4, step), ...chains.map(chain)]);
  }

  async function start() {
    const qs = queries();
    if (!qs.length) return toast(t('Type at least one query', 'Введите хотя бы один запрос', 'Введіть хоча б один запит'));
    if (X.busy) return;
    if (!ready()) { X.setup = true; return render(); }
    const run = ++X.run, alive = () => X.run === run, opt = { gl: X.gl.toLowerCase(), hl: X.hl, device: X.device, ai: X.ai }, depth = X.depth, st = site(), k = X.recId, src = demo() ? demoSrc() : null;
    Object.assign(X, { busy: true, err: '', setup: false, done: 0, total: qs.length });
    let halt = false, shown = false;
    render();
    // Opening goto links takes most of the time, and its limit is per search, so three searches go side by side.
    await pool(qs, 3, async q => {
      if (!alive() || halt) return;
      const query = { q, ...opt };
      let serp;
      try {
        serp = await runSearch((from, web) => src ? src.search(query, from, st) : retry(() => searchPage(key(), zone(), query, from, web)), depth, spend);
      } catch (e) {
        if (!alive()) return;
        X.done++;
        if (!halt) X.err = `${q}: ${errText(e)}`;
        if (['key', 'silent', 'gone'].includes(e.code)) { X.setup = true; if (e.code !== 'key') X.helper = false; }
        if (['key', 'quota', 'silent', 'gone'].includes(e.code)) halt = true;
        return;
      }
      if (!alive()) return;
      const r = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), at: Date.now(), q: query, depth, site: st, serp, pages: {}, mineUrl: '', mine: null };
      if (!shown) { shown = true; X.cur = r; X.openPage = ''; X.draftMine = null; }
      X.live.set(r.id, r);
      // The same search done again replaces the old one.
      const old = X.rec.filter(x => JSON.stringify(x.q) === JSON.stringify(query)), rest = X.rec.filter(x => !old.includes(x));
      X.rec = [meta(r), ...rest].slice(0, KEEP);
      [...old, ...rest.slice(KEEP - 1)].forEach(x => idbDel('series', k + '|' + x.id));
      saveList(); saveRun(r, k);
      if (isOpen()) render();
      await loadPages(r, serp.organic, alive, k);
      if (X.rec?.some(x => x.id === r.id)) saveRun(r, k);
      X.live.delete(r.id);
      if (alive()) X.done++;
    }, () => { if (alive()) redraw(); });
    if (alive()) { X.busy = false; if (isOpen()) render(); }
  }
  function errText(e) {
    if (e.code === 'key') return t('Bright Data did not accept the key or the zone name', 'Bright Data не принял ключ или имя зоны', 'Bright Data не прийняв ключ або назву зони') + ` (${e.message})`;
    if (e.code === 'quota') return t('Bright Data has no requests left for now', 'У Bright Data закончились запросы', 'У Bright Data закінчилися запити') + ` (${e.message})`;
    if (e.code === 'silent' || e.code === 'gone') return t('The Chrome extension does not answer. Reload the page.', 'Расширение Chrome не отвечает. Обновите страницу.', 'Розширення Chrome не відповідає. Оновіть сторінку.');
    if (e.code === 'timeout') return t('Bright Data did not answer in 28 seconds. Try again.', 'Bright Data не ответил за 28 секунд. Попробуйте ещё раз.', 'Bright Data не відповів за 28 секунд. Спробуйте ще раз.');
    return e.message;
  }

  async function fromConsole() {
    const u = site();
    if (!u) return toast(t('Choose your site first', 'Сначала выберите свой сайт', 'Спершу оберіть свій сайт'));
    X.loadingQ = true; render();
    try {
      const end = addDays(today(), -2), rows = await prov().breakdown(u, 'query', addDays(end, -27), end, { type: 'web' }, 1000);
      // Positions 4 to 20: Google already shows the site, and a better page can move it up.
      const best = rows.filter(r => r.p > 3.5 && r.p <= 20).sort((a, b) => b.i - a.i).slice(0, 20).map(r => r.key);
      if (best.length) X.text = best.join('\n'); else toast(t('No queries at positions 4–20', 'Нет запросов на позициях 4–20', 'Немає запитів на позиціях 4–20'));
    } catch (e) { if (e instanceof AuthError) { S.needAuth = true; updateChrome(); } toast(e.message); }
    X.loadingQ = false; if (isOpen()) render();
  }

  // ---- the user's page among the results, or any address they typed ----
  function mineOf(r) {
    const o = r.mineUrl ? r.serp.organic.find(x => same(x.url, r.mineUrl)) : r.serp.organic.find(x => isOwn(r, x));
    if (r.mineUrl && !o) return { url: r.mineUrl, page: r.mine, pos: 0 };
    return o ? { url: o.url, page: r.pages[o.url], pos: o.pos } : { url: '', page: null, pos: 0 };
  }
  function isOwn(r, o) {
    const url = isGoto(o.url) ? `https://${hostOfRow(o)}/` : o.url;
    if (r.site) { const s = r.site.startsWith('sc-domain:') ? r.site.slice(10) : ''; return s ? host(url) === s || host(url).endsWith('.' + s) : host(url) === host(r.site); }
    return !X.sample && !!matchSite(url);
  }
  async function setMine(v) {
    const r = X.cur, k = X.recId; v = v.trim();
    if (v && !/^https?:\/\//i.test(v)) v = 'https://' + v;
    r.mineUrl = v; r.mine = null; X.draftMine = null;
    if (v && !r.serp.organic.some(x => same(x.url, v))) {
      X.mineBusy = true; render();
      try { r.mine = await getPage(v, r.q.hl); } catch (e) { r.mine = { err: why(e) }; }
      X.mineBusy = false;
    }
    saveRun(r, k); if (isOpen()) render();
  }
  function comparison(r) {
    const mine = mineOf(r), good = r.serp.organic.filter(o => !same(o.url, mine.url) && r.pages[o.url]?.title != null).slice(0, 10).map(o => ({ ...r.pages[o.url], pos: o.pos }));
    return { mine, C: compare(good, mine.page && !mine.page.err ? mine.page : null, r.q.q) };
  }

  // ---------- views ----------
  function setupPanel() {
    const st = ok => `<span class="vd ${ok ? 'PASS' : ''}">${ok ? t('Done', 'Готово', 'Готово') : t('To do', 'Нужно сделать', 'Потрібно зробити')}</span>`;
    return `<div class="panel" style="margin-bottom:16px"><h2>${t('Connect real Google results', 'Подключить настоящую выдачу Google', 'Підключити справжню видачу Google')}</h2>
      <div class="two" style="margin-top:0"><div><h3 class="seh">1. ${t('Bright Data key', 'Ключ Bright Data', 'Ключ Bright Data')} ${st(!!key())}</h3>
        <p class="muted">${t('Bright Data collects the results. According to its site, a new account gets 5,000 free requests a month without a card, and an account without money simply stops at zero.', 'Выдачу собирает Bright Data. По данным его сайта, новый аккаунт получает 5000 бесплатных запросов в месяц без карты, а аккаунт без денег просто останавливается на нуле.', 'Видачу збирає Bright Data. За даними його сайту, новий акаунт отримує 5000 безкоштовних запитів на місяць без картки, а акаунт без грошей просто зупиняється на нулі.')}</p>
        <ol class="steps"><li>${t('Sign up at', 'Зарегистрируйтесь на', 'Зареєструйтеся на')} ${A('https://brightdata.com/cp/start', 'brightdata.com')}.</li>
          <li>${t('Create a SERP API zone and copy its name.', 'Создайте зону SERP API и скопируйте её имя.', 'Створіть зону SERP API і скопіюйте її назву.')}</li><li>${t('Copy the API key from the account settings.', 'Скопируйте API-ключ из настроек аккаунта.', 'Скопіюйте API-ключ з налаштувань акаунта.')}</li></ol>
        <form id="seKeyForm" style="display:grid;gap:8px"><label class="f">${t('API key', 'API-ключ', 'API-ключ')}<input type="text" id="seKey" data-i="seKey" value="${esc(X.draftKey ?? key())}" autocomplete="off" spellcheck="false"></label>
          <label class="f">${t('Zone name', 'Имя зоны', 'Назва зони')}<input type="text" id="seZone" data-i="seZone" value="${esc(X.draftZone ?? zone())}" autocomplete="off" spellcheck="false"></label><div><button class="btn">${t('Save', 'Сохранить', 'Зберегти')}</button></div></form>
        <p class="foot">${t('The key stays in this browser and is left out of the settings export.', 'Ключ хранится только в этом браузере и не попадает в экспорт настроек.', 'Ключ зберігається лише в цьому браузері й не потрапляє в експорт налаштувань.')}</p></div>
      <div><h3 class="seh">2. ${t('Chrome extension', 'Расширение для Chrome', 'Розширення для Chrome')} ${st(!!X.helper)}</h3>
        <p class="muted">${t('A web page may not download other sites, so a small extension does it from your computer. It works only on this SERPdeck address and opens pages without your cookies.', 'Веб-страница не может скачивать чужие сайты, поэтому это делает небольшое расширение на вашем компьютере. Оно работает только на адресе SERPdeck и открывает страницы без ваших cookies.', 'Вебсторінка не може завантажувати чужі сайти, тому це робить невелике розширення на вашому комп’ютері. Воно працює лише на адресі SERPdeck і відкриває сторінки без ваших cookies.')}</p>
        <ol class="steps"><li><a href="serpdeck-extension.zip" download>${t('Download the extension', 'Скачайте расширение', 'Завантажте розширення')}</a> ${t('and unpack it to a folder you will keep.', 'и распакуйте в папку, которую не будете удалять.', 'і розпакуйте в теку, яку не видалятимете.')}</li>
          <li>${t('Open', 'Откройте', 'Відкрийте')} <code>chrome://extensions</code> ${t('and turn on Developer mode.', 'и включите «Режим разработчика».', 'і ввімкніть «Режим розробника».')}</li>
          <li>${t('Press “Load unpacked” and choose the folder.', 'Нажмите «Загрузить распакованное расширение» и выберите папку.', 'Натисніть «Завантажити розпаковане розширення» і виберіть теку.')}</li><li>${t('Reload this page.', 'Обновите эту страницу.', 'Оновіть цю сторінку.')}</li></ol></div></div>
      ${S.mode === 'gsc' ? `<p style="margin:12px 0 0"><button class="ghost" data-a="seSample">${t('First see it on sample data', 'Сначала посмотреть на примере', 'Спершу подивитися на прикладі')}</button></p>` : ''}</div>`;
  }

  function form() {
    const lang = getLang(), cs = ALL_COUNTRIES.map(c => [alpha2(c), countryName(c, lang)]).sort((a, b) => a[1].localeCompare(b[1], lang)), n = queries().length, cost = n * perQuery();
    const opt = (v, l, on) => `<option value="${esc(v)}" ${on ? 'selected' : ''}>${esc(l)}</option>`;
    return `<form id="seForm" class="panel seform"><label class="f seq">${t('Queries, one per line', 'Запросы, по одному в строке', 'Запити, по одному в рядку')}<textarea id="seText" data-i="seText" rows="5" spellcheck="false" placeholder="${t('dental implants cost', 'имплантация зубов цена', 'імплантація зубів ціна')}">${esc(X.text)}</textarea></label>
      <div class="seopts"><label class="f">${t('Country', 'Страна', 'Країна')}<select id="seGl" data-c="seGl">${cs.map(([v, l]) => opt(v, l, v === X.gl)).join('')}</select></label>
        <label class="f">${t('Language', 'Язык', 'Мова')}<select id="seHl" data-c="seHl">${LANGS.map(l => [l, langName(l)]).map(([v, l]) => opt(v, l, v === X.hl)).join('')}</select></label>
        <label class="f">${t('Device', 'Устройство', 'Пристрій')}<select id="seDev" data-c="seDev">${opt('mobile', t('Phone', 'Телефон', 'Телефон'), X.device === 'mobile')}${opt('desktop', t('Desktop', 'Компьютер', 'Комп’ютер'), X.device === 'desktop')}</select></label>
        <label class="f">${t('Results', 'Глубина', 'Глибина')}<select id="seDepth" data-c="seDepth">${[10, 20, 30].map(d => opt(d, t(`Top ${d}`, `Топ-${d}`, `Топ-${d}`), d === X.depth)).join('')}</select></label>
        <label class="f sewide">${t('My site', 'Мой сайт', 'Мій сайт')}<select id="seSite" data-c="seSite">${demo() ? '' : opt('', t('Any of my sites', 'Любой из моих', 'Будь-який з моїх'), !site())}${sites().map(s => opt(s.siteUrl, siteLabel(s.siteUrl), s.siteUrl === site())).join('')}</select></label></div>
      <div class="row seact"><button class="btn" ${X.busy || (!demo() && X.helper === null) ? 'disabled' : ''}>${t('Get results', 'Собрать выдачу', 'Зібрати видачу')}</button>
        <button type="button" class="ghost" data-a="seConsole" ${X.loadingQ || !sites().length ? 'disabled' : ''} title="${t('Queries at positions 4–20 with the most impressions', 'Запросы на позициях 4–20 с наибольшими показами', 'Запити на позиціях 4–20 з найбільшими показами')}">${X.loadingQ ? t('Loading…', 'Загружаю…', 'Завантажую…') : t('Take from Search Console', 'Взять из Search Console', 'Взяти із Search Console')}</button>
        <label class="check"><input type="checkbox" data-c="seAi" ${X.ai ? 'checked' : ''}> ${t('Ask for the AI overview (slower)', 'Запрашивать AI-обзор (медленнее)', 'Запитувати AI-огляд (повільніше)')}</label>
        <span class="muted" id="seCost">${costText(cost)}</span></div></form>`;
  }
  const perQuery = () => X.depth / 10 + 1;
  const costText = n => demo() ? t('Sample data, no requests are spent', 'Демо-данные, запросы не тратятся', 'Демо-дані, запити не витрачаються')
    : `${n ? t(`Requests: ${n}. `, `Запросов: ${n}. `, `Запитів: ${n}. `) : ''}${t(`Used from this browser this month: ${fmt.int(used())} of ${fmt.int(FREE)}`, `Потрачено из этого браузера за месяц: ${fmt.int(used())} из ${fmt.int(FREE)}`, `Витрачено з цього браузера за місяць: ${fmt.int(used())} з ${fmt.int(FREE)}`)}`;

  const where = q => `${countryName(ALL_COUNTRIES.find(c => alpha2(c) === q.gl.toUpperCase()), getLang())}, ${langName(q.hl)}, ${q.device === 'mobile' ? t('phone', 'телефон', 'телефон') : t('desktop', 'компьютер', 'комп’ютер')}`;
  const day = at => new Date(at).toLocaleString(getLang() === 'en' ? 'en-GB' : getLang(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const state = p => !p ? `<span class="muted">${X.busy ? t('Loading…', 'Загружаю…', 'Завантажую…') : '—'}</span>` : p.hold ? `<span class="muted">${t('No address yet', 'Нет адреса', 'Немає адреси')}</span>` : p.err ? `<span class="d down" title="${esc(p.err)}">${t('Closed', 'Не открылась', 'Не відкрилася')}</span>` : p.js ? `<span class="vd ni" title="${t('Scripts draw this page, so its HTML has almost no text', 'Страницу рисуют скрипты, в её HTML почти нет текста', 'Сторінку малюють скрипти, у її HTML майже немає тексту')}">${t('Scripts', 'Скрипты', 'Скрипти')}</span>` : '';
  // One table row per result; cells(p) gives the columns of a page that was read.
  function table(r, heads, cells) {
    return `<div class="panel scroll" style="padding:4px 8px"><table class="t"><thead><tr><th>#</th><th style="text-align:left">${t('Page', 'Страница', 'Сторінка')}</th>${heads.map(x => `<th>${x}</th>`).join('')}</tr></thead><tbody>${r.serp.organic.map(o => {
      const p = r.pages[o.url], on = X.openPage === o.url, own = same(mineOf(r).url, o.url);
      return `<tr class="spr${own ? ' seown' : ''}" data-a="sePage" data-u="${esc(o.url)}"><td>${o.pos}</td><td class="k" style="text-align:left"><b>${esc(hostOfRow(o))}</b>${own ? ` <span class="nb">${t('my page', 'моя страница', 'моя сторінка')}</span>` : ''}<br>${A(o.url, esc(pathOfRow(o)) || '↗', ' class="muted"')}</td>
        ${p && !p.err ? cells(p, o) : `<td colspan="${heads.length}" class="muted">${state(p)}${p?.err ? ` ${esc(p.err)}` : ''}</td>`}</tr>${on && p && !p.err ? `<tr class="sub"><td></td><td colspan="${heads.length + 1}" class="lab" style="padding-left:10px">${details(p)}</td></tr>` : ''}`; }).join('')}</tbody></table></div>
      <p class="foot">${t('Click a row to see the headings and all tags of the page.', 'Нажмите на строку, чтобы увидеть заголовки и все теги страницы.', 'Натисніть на рядок, щоб побачити заголовки й усі теги сторінки.')}</p>`;
  }
  function details(p) {
    const row = (k, v) => v ? `<dt>${k}</dt><dd>${v}</dd>` : '';
    return `<div class="sedet"><div><b>${t('Headings', 'Заголовки', 'Заголовки')}</b><ul class="seout">${p.heads.map(([l, s]) => `<li style="margin-left:${(l - 1) * 14}px"><small>H${l}</small> ${esc(s)}</li>`).join('') || '<li>—</li>'}</ul></div>
      <dl>${row('Title', esc(p.title))}${row('Description', esc(p.desc))}${row('Canonical', esc(p.canonical))}${row('Robots', esc(p.robots))}${row('Hreflang', esc(p.hreflang.join(', ')))}${row('Open Graph', esc([p.og.type, p.og.title, p.og.desc].filter(Boolean).join(' · ')))}
      ${row('Schema.org', esc(p.schema.join(', ')))}${row(t('Author', 'Автор', 'Автор'), esc(p.author))}${row(t('Published', 'Опубликована', 'Опубліковано'), esc(p.date.slice(0, 10)))}${row(t('Updated', 'Обновлена', 'Оновлено'), esc(p.mod.slice(0, 10)))}${row(t('Address after redirects', 'Адрес после редиректов', 'Адреса після редиректів'), esc(p.url))}</dl></div>`;
  }

  const TABS = {
    results(r) {
      const s = r.serp, box = (h, inner) => `<div class="panel"><h2>${h}</h2>${inner}</div>`, blocks = [];
      if (s.ai) blocks.push(box(t('AI overview', 'AI-обзор', 'AI-огляд'), `<p style="white-space:pre-line;margin-top:0">${esc(s.ai.text)}</p>${s.ai.refs.length ? `<p class="muted" style="margin:0 0 4px">${t('Sources', 'Источники', 'Джерела')}</p><ul class="seul">${s.ai.refs.map(x => `<li>${A(x.url, esc(x.title || host(x.url)))} <span class="muted">${esc(isGoto(x.url) ? x.shown : host(x.url))}</span></li>`).join('')}</ul>` : ''}`));
      if (s.paa.length) blocks.push(box(t('People also ask', 'Люди также спрашивают', 'Люди також запитують'), s.paa.map(x => `<details class="seqa"><summary>${esc(x.q)}</summary><p>${esc(x.a)}${x.url ? ` ${A(x.url, esc(x.shown || host(x.url)), ' class="muted"')}` : ''}</p></details>`).join('')));
      if (s.related.length) blocks.push(box(t('Related searches', 'Похожие запросы', 'Схожі запити'), `<div class="chips" style="margin:0">${s.related.map(x => `<button class="chip" data-a="seAdd" data-q="${esc(x)}" title="${t('Add to the queries', 'Добавить к запросам', 'Додати до запитів')}">+ ${esc(x)}</button>`).join('')}</div>`));
      if (s.local.length) blocks.push(box(t('Map results', 'Карты', 'Карти'), `<ul class="seul">${s.local.map(x => `<li>${esc(x.name)} <span class="muted">${x.rating ? `★ ${esc(x.rating)}` : ''}${x.reviews != null ? ` (${esc(x.reviews)})` : ''}</span></li>`).join('')}</ul>`));
      if (s.ads.length || s.videos.length) blocks.push(box(t('Ads and videos', 'Реклама и видео', 'Реклама та відео'), `<ul class="seul">${s.ads.map(x => `<li><span class="vd">${t('Ad', 'Реклама', 'Реклама')}</span> ${x.url ? A(x.url, esc(x.title)) : esc(x.title)}</li>`).join('')}${s.videos.map(x => `<li><span class="vd">${t('Video', 'Видео', 'Відео')}</span> ${A(x.url, esc(x.title || host(x.url)))}</li>`).join('')}</ul>`));
      return `<div class="panel">${s.organic.map(o => `<div class="seres${same(mineOf(r).url, o.url) ? ' seown' : ''}"><b>${o.pos}</b><div>${A(o.url, esc(o.title || o.url), ' class="set"')}<div class="muted seu">${esc(isGoto(o.url) ? o.shown || 'google.com' : host(o.url) + path(o.url))}</div><p>${esc(o.desc)}</p></div><span>${state(r.pages[o.url])}</span></div>`).join('') || `<p class="muted">${t('Google returned no ordinary results.', 'Обычных результатов в выдаче нет.', 'Звичайних результатів у видачі немає.')}</p>`}</div>${blocks.length ? `<div class="two">${blocks.join('')}</div>` : ''}`;
    },
    meta: r => table(r, ['Title', 'Description', 'Canonical', 'Robots', t('Language', 'Язык', 'Мова'), 'Hreflang', 'Open Graph'], p => {
      const long = (s, max) => s ? `<td class="k sel">${esc(s)} <span class="${s.length > max ? 'd down' : 'muted'}">${s.length}</span></td>` : `<td><span class="d down">${No()}</span></td>`;
      return `${long(p.title, 65)}${long(p.desc, 165)}<td>${!p.canonical ? `<span class="d down">${No()}</span>` : same(p.canonical, p.url) ? t('Itself', 'На себя', 'На себе') : `<span title="${esc(p.canonical)}">${t('Other page', 'Другая', 'Інша')}</span>`}</td><td>${esc(p.robots) || '—'}</td><td>${esc(p.lang) || '—'}</td><td>${p.hreflang.length || '—'}</td><td>${p.og.title || p.og.image ? Yes() : No()}</td>`; }),
    structure: r => table(r, [t('Words', 'Слов', 'Слів'), 'H1', 'H2', 'H3', t('Images', 'Картинки', 'Зображення'), t('No alt', 'Без alt', 'Без alt'), t('Lists', 'Списки', 'Списки'), t('Tables', 'Таблицы', 'Таблиці'), t('Video', 'Видео', 'Відео'), 'FAQ', t('Links in / out', 'Ссылки внутр. / внеш.', 'Посилання внутр. / зовн.'), 'Schema.org'], p => {
      const h = n => p.heads.filter(x => x[0] === n).length;
      return `<td>${p.js ? state(p) : fmt.int(p.words)}</td><td>${h(1) === 1 ? 1 : `<span class="d down">${h(1)}</span>`}</td><td>${h(2)}</td><td>${h(3)}</td><td>${p.imgs}</td><td>${p.noalt}</td><td>${p.lists}</td><td>${p.tables}</td><td>${p.videos}</td><td>${p.faq ? Yes() : '—'}</td><td>${p.inner} / ${p.outer}</td><td class="k sel">${esc(p.schema.slice(0, 5).join(', ')) || '—'}${p.schema.length > 5 ? ` +${p.schema.length - 5}` : ''}</td>`; }),
    compare(r) {
      const { mine, C } = comparison(r), has = !!mine.page && !mine.page.err, B = BLOCK(), N = NUM(), n0 = v => v == null ? '—' : fmt.int(v);
      const tick = v => v == null ? '—' : v ? `<span class="d up">${Yes()}</span>` : `<span class="d down">${No()}</span>`, bar = n => `<span class="track mini"><i style="left:0;width:${n / C.N * 100}%;background:var(--clicks)"></i></span> ${n} / ${C.N}`;
      const my = has ? `<th>${t('Mine', 'У меня', 'У мене')}</th>` : '', head = `<form id="seMineForm" class="toolbar"><input type="text" id="seMine" data-i="seMine" class="search" value="${esc(X.draftMine ?? (isGoto(mine.url) ? '' : mine.url))}" placeholder="https://…" aria-label="${t('Address of my page', 'Адрес моей страницы', 'Адреса моєї сторінки')}"><button class="ghost" ${X.mineBusy ? 'disabled' : ''}>${X.mineBusy ? t('Loading…', 'Загружаю…', 'Завантажую…') : t('Compare my page', 'Сравнить мою страницу', 'Порівняти мою сторінку')}</button></form>
        ${mine.url ? `<p class="hint">${mine.page?.err ? `<span class="d down">${t('Your page did not open:', 'Ваша страница не открылась:', 'Ваша сторінка не відкрилася:')} ${esc(mine.page.err)}</span>` : mine.page?.js ? t('Scripts draw your page, so its numbers are too low.', 'Вашу страницу рисуют скрипты, поэтому её цифры занижены.', 'Вашу сторінку малюють скрипти, тому її цифри занижені.') : mine.pos ? t(`Your page is number ${mine.pos} in these results.`, `Ваша страница на ${mine.pos} месте в этой выдаче.`, `Ваша сторінка на ${mine.pos} місці в цій видачі.`) : t('Your page is not in these results.', 'Вашей страницы в этой выдаче нет.', 'Вашої сторінки в цій видачі немає.')}</p>` : `<p class="hint">${t('Your site is not in these results. Paste the address of your page to compare it.', 'Вашего сайта в этой выдаче нет. Вставьте адрес своей страницы, чтобы сравнить.', 'Вашого сайту в цій видачі немає. Вставте адресу своєї сторінки, щоб порівняти.')}</p>`}`;
      if (C.N < 2) return head + `<div class="panel empty">${X.busy ? t('Pages are loading…', 'Страницы загружаются…', 'Сторінки завантажуються…') : t('Too few pages opened to compare.', 'Открылось слишком мало страниц, сравнивать не с чем.', 'Відкрилося замало сторінок, порівнювати немає з чим.')}</div>`;
      const miss = C.topics.filter(x => x.mine === false).length;
      return `${head}<div class="two"><div class="panel scroll"><h2>${t('Size and structure', 'Объём и структура', 'Обсяг і структура')}</h2><table class="t"><thead><tr><th></th>${my}<th>${t('Median', 'Медиана', 'Медіана')}</th><th>${t('Usual range', 'Обычно', 'Зазвичай')}</th></tr></thead><tbody>
        ${Object.entries(C.nums).map(([k, v]) => `<tr><td>${N[k]}</td>${has ? `<td><b class="${v.mine < v.lo ? 'd down' : ''}">${n0(v.mine)}</b></td>` : ''}<td>${n0(v.med)}</td><td>${v.lo === v.hi ? n0(v.lo) : `${n0(v.lo)}–${n0(v.hi)}`}</td></tr>`).join('')}</tbody></table></div>
        <div class="panel scroll"><h2>${t('Blocks and markup', 'Блоки и микроразметка', 'Блоки та мікророзмітка')}</h2><table class="t"><thead><tr><th></th>${my}<th>${t('In the top', 'В топе', 'У топі')}</th></tr></thead><tbody>
        ${[...Object.entries(C.blocks).filter(([k, v]) => v.n && k !== 'schema').map(([k, v]) => [B[k], v]), ...C.types.map(x => [`Schema: ${esc(x.type)}`, x])].map(([l, v]) => `<tr><td>${l}</td>${has ? `<td>${tick(v.mine)}</td>` : ''}<td style="text-align:left">${bar(v.n)}</td></tr>`).join('')}</tbody></table></div></div>
        <div class="two"><div class="panel scroll"><h2>${has && miss ? t(`Subtopics: ${miss} missing on my page`, `Подтемы: на моей странице не хватает ${miss}`, `Підтеми: на моїй сторінці бракує ${miss}`) : t('Subtopics in the headings', 'Подтемы в заголовках', 'Підтеми в заголовках')}</h2>${C.topics.length ? `<table class="t"><thead><tr><th>${t('Heading', 'Заголовок', 'Заголовок')}</th>${my}<th>${t('In the top', 'В топе', 'У топі')}</th></tr></thead><tbody>
        ${C.topics.map(x => `<tr><td class="k" title="${esc(x.also.join('\n'))}">${esc(x.name)}</td>${has ? `<td>${tick(x.mine)}</td>` : ''}<td style="text-align:left">${bar(x.n)}</td></tr>`).join('')}</tbody></table>` : `<p class="muted">${t('The pages have no headings in common.', 'Общих заголовков у страниц нет.', 'Спільних заголовків у сторінок немає.')}</p>`}</div>
        <div class="panel"><h2>${t('Words most of the top uses', 'Слова, которые есть у большинства в топе', 'Слова, які є в більшості в топі')}</h2><div class="chips" style="margin:0">${C.terms.map(x => `<span class="chip seterm ${x.mine === 0 ? 'no' : ''}" title="${x.n} / ${C.N}">${esc(x.term)}<span>${has ? `${x.mine} / ` : ''}${x.uses}</span></span>`).join('') || '—'}</div>
        <p class="foot">${has ? t('First number: times on my page. Second: median in the top. Words missing on my page have a red outline.', 'Первое число — сколько раз на моей странице, второе — медиана в топе. Красным обведены слова, которых у меня нет.', 'Перше число — скільки разів на моїй сторінці, друге — медіана в топі. Червоним обведені слова, яких у мене немає.') : t('The number is the median count in the top.', 'Число — медиана употреблений в топе.', 'Число — медіана вживань у топі.')}</p></div></div>`;
    },
    brief(r) {
      if (comparison(r).C.N < 2) return `<div class="panel empty">${X.busy ? t('Pages are loading…', 'Страницы загружаются…', 'Сторінки завантажуються…') : t('Too few pages opened for a brief.', 'Открылось слишком мало страниц для ТЗ.', 'Відкрилося замало сторінок для ТЗ.')}</div>`;
      return `<div class="panel"><div class="row" style="justify-content:space-between;margin-bottom:10px"><h2 style="margin:0">${t('Brief for the writer', 'ТЗ для копирайтера', 'ТЗ для копірайтера')}</h2><span class="row"><button class="ghost" data-a="seCopy">${t('Copy', 'Копировать', 'Копіювати')}</button><button class="ghost" data-a="seSave">${t('Download .md', 'Скачать .md', 'Завантажити .md')}</button></span></div><textarea id="seBrief" class="sebrief" spellcheck="false" readonly>${esc(brief(r))}</textarea>
        <p class="foot">${t('Built by rules from the pages in the top. Check the subtopics before sending it to the writer.', 'Собрано по правилам из страниц в топе. Проверьте подтемы, прежде чем отправлять копирайтеру.', 'Зібрано за правилами зі сторінок у топі. Перевірте підтеми, перш ніж надсилати копірайтеру.')}</p></div>`;
    },
  };

  function brief(r) {
    const { mine, C } = comparison(r), has = !!mine.page && !mine.page.err, n = C.nums, B = BLOCK(), s = r.serp, out = [], sec = (h, list) => { if (list.length) out.push('', '## ' + h, ...list); };
    const rng = v => v.lo === v.hi ? fmt.int(v.lo) : `${fmt.int(v.lo)}–${fmt.int(v.hi)}`, of = x => t(`${x} of ${C.N}`, `${x} из ${C.N}`, `${x} з ${C.N}`), mark = x => has ? (x.mine ? '' : ` **${t('missing on our page', 'нет на нашей странице', 'немає на нашій сторінці')}**`) : '';
    out.push(`# ${t('Brief', 'ТЗ', 'ТЗ')}: ${r.q.q}`, '', `Google: ${where(r.q)}. ${day(r.at)}.`, has ? `${t('Our page', 'Наша страница', 'Наша сторінка')}: ${host(mine.url)}${path(mine.url)} (${mine.pos ? t(`position ${mine.pos}`, `позиция ${mine.pos}`, `позиція ${mine.pos}`) : t('not in the results', 'нет в выдаче', 'немає у видачі')})` : '');
    if (demo()) out.push('', t('_Sample data, not real results._', '_Демо-данные, это не настоящая выдача._', '_Демо-дані, це не справжня видача._'));
    sec(t('Size', 'Объём', 'Обсяг'), ['words', 'h2', 'h3', 'imgs', 'lists', 'tables'].filter(k => n[k].hi).map(k => `- ${NUM()[k]}: ${rng(n[k])}${has ? ` (${t('ours', 'у нас', 'у нас')}: ${fmt.int(n[k].mine)})` : ''}`));
    sec('Title, description', [`- Title: ${t('up to 60–65 characters, the query near the beginning', 'до 60–65 символов, запрос ближе к началу', 'до 60–65 символів, запит ближче до початку')}`, `- Description: ${t('up to 150–160 characters', 'до 150–160 символов', 'до 150–160 символів')}`, `- ${t('Titles in the top', 'Title в топе', 'Title у топі')}:`, ...s.organic.filter(o => !same(o.url, mine.url)).slice(0, 5).map(o => `  - ${md(r.pages[o.url]?.title || o.title)}`)]);
    sec(t('Subtopics, in the usual order', 'Подтемы в обычном порядке', 'Підтеми у звичайному порядку'), [...C.topics].sort((a, b) => a.at - b.at).map(x => `${x.lvl === 3 ? '  ' : ''}- H${x.lvl}: ${md(x.name)} (${of(x.n)})${mark(x)}`));
    sec(t('Questions to answer', 'Вопросы, на которые нужно ответить', 'Запитання, на які треба відповісти'), s.paa.map(x => `- ${md(x.q)}`));
    sec(t('Words to use', 'Слова, которые стоит использовать', 'Слова, які варто використати'), C.terms.length ? [C.terms.map(x => md(x.term) + (x.mine === 0 ? '*' : '')).join(', '), ...(has && C.terms.some(x => x.mine === 0) ? ['', `\\* ${t('not on our page yet', 'пока нет на нашей странице', 'поки немає на нашій сторінці')}`] : [])] : []);
    sec(t('Blocks', 'Блоки', 'Блоки'), Object.entries(C.blocks).filter(([k, v]) => v.n >= C.half && k !== 'schema').map(([k, v]) => `- ${B[k]} (${of(v.n)})${mark(v)}`));
    sec(t('Schema.org markup', 'Микроразметка Schema.org', 'Мікророзмітка Schema.org'), C.types.map(x => `- ${md(x.type)} (${of(x.n)})${mark(x)}`));
    sec(t('Related searches', 'Похожие запросы', 'Схожі запити'), s.related.map(x => `- ${md(x)}`));
    sec(t('Pages in the top', 'Страницы в топе', 'Сторінки в топі'), s.organic.slice(0, 10).map(o => `${o.pos}. ${isGoto(o.url) ? o.shown : host(o.url) + path(o.url)}`));
    return out.join('\n').replace(/\n{3,}/g, '\n\n') + '\n';
  }

  function runView(r) {
    const tabs = [['results', t('Results', 'Выдача', 'Видача')], ['meta', t('Meta tags', 'Мета-теги', 'Мета-теги')], ['structure', t('Structure', 'Структура', 'Структура')], ['compare', t('Comparison', 'Сравнение', 'Порівняння')], ['brief', t('Brief', 'ТЗ', 'ТЗ')]];
    const urls = r.serp.organic.map(o => o.url), read = urls.filter(u => r.pages[u] && !r.pages[u].err).length, bad = urls.filter(u => !r.pages[u] || r.pages[u].err).length;
    return `<div class="head" style="margin:22px 0 12px"><div><h2 class="seq1">${esc(r.q.q)}</h2><p class="sub">${esc(where(r.q))} · ${day(r.at)} · ${t(`pages read: ${read} of ${urls.length}`, `страниц разобрано: ${read} из ${urls.length}`, `сторінок розібрано: ${read} з ${urls.length}`)}${demo() ? '' : ` · ${A(googleUrl(r.q).shown, 'Google ↗')}`}</p>${r.serp.cut ? `<p class="d down" style="white-space:normal">${t('Only a part of the results came:', 'Пришла только часть выдачи:', 'Надійшла лише частина видачі:')} ${esc(r.serp.cut)}</p>` : ''}${r.serp.noBlocks ? `<p class="muted" style="white-space:normal">${t('The list of sites is complete, but questions, related searches and other blocks did not load. Run the search again to get them.', 'Список сайтов полный, но вопросы, похожие запросы и другие блоки не загрузились. Чтобы получить их, соберите выдачу ещё раз.', 'Список сайтів повний, але запитання, схожі запити та інші блоки не завантажилися. Щоб отримати їх, зберіть видачу ще раз.')}</p>` : ''}</div>
      <div class="row">${bad && !X.busy ? `<button class="ghost" data-a="seRetry">${t('Open the rest again', 'Открыть остальные ещё раз', 'Відкрити решту ще раз')} (${bad})</button>` : ''}${expBtns('serp')}<button class="ghost" data-a="seDel">${t('Delete', 'Удалить', 'Видалити')}</button></div></div>
      <div class="toolbar"><div class="seg ins">${tabs.map(([k, l]) => `<button class="${X.tab === k ? 'on' : ''}" data-a="seTab" data-v="${k}">${l}</button>`).join('')}</div></div>${TABS[X.tab](r)}`;
  }

  function view() {
    // The interface language is known only by now.
    X.gl ||= getLang() === 'en' ? 'US' : 'UA'; X.hl ||= HOME[X.gl] || 'en';
    if (X.recId !== id()) { X.rec = null; X.cur = null; load(); }
    if (!demo() && X.helper === null) checkHelper();
    // Demo rows need the site list to place the user's page.
    const r = X.cur;
    return `<div data-raw><div class="head"><div><h1>${t('Google results', 'Выдача Google', 'Видача Google')}</h1><p class="sub">${t('Results for any country and language, the pages behind them taken apart, and a brief for the writer.', 'Выдача для любой страны и языка, разбор страниц из топа и ТЗ для копирайтера.', 'Видача для будь-якої країни та мови, розбір сторінок з топу і ТЗ для копірайтера.')}</p></div>
      <div class="row">${X.sample ? `<button class="ghost" data-a="seSample">${t('Close the sample', 'Закрыть пример', 'Закрити приклад')}</button>` : S.mode === 'gsc' ? `<button class="ghost" data-a="seSetup">${t('Key and extension', 'Ключ и расширение', 'Ключ і розширення')}</button>` : ''}</div></div>
      ${X.sample ? `<div class="panel" style="margin-bottom:16px">${t('This is a sample: the sites, pages and results are made up.', 'Это пример: сайты, страницы и выдача выдуманы.', 'Це приклад: сайти, сторінки й видача вигадані.')}</div>` : ''}
      ${X.err ? `<div class="panel d down" style="margin-bottom:16px;white-space:normal">${esc(X.err)}</div>` : ''}
      ${!demo() && (X.setup || (X.helper !== null && !ready())) ? setupPanel() : ''}${form()}
      ${X.busy ? `<div class="row" style="margin-top:14px"><span class="muted">${t(`Queries done: ${X.done} of ${X.total}. Google gives some addresses slowly, so pages open one by one.`, `Готово запросов: ${X.done} из ${X.total}. Часть адресов Google отдаёт медленно, поэтому страницы открываются по одной.`, `Готово запитів: ${X.done} з ${X.total}. Частину адрес Google віддає повільно, тому сторінки відкриваються по одній.`)}</span><button class="ghost sm" data-a="seStop">${t('Stop', 'Остановить', 'Зупинити')}</button></div><div class="pbar" style="margin-top:8px"><i style="width:${(X.done + 0.3) / X.total * 100}%"></i></div>` : ''}
      ${X.rec?.length > 1 ? `<div class="chips" style="margin:16px 0 0">${X.rec.slice(0, X.all ? KEEP : 12).map(x => `<button class="chip ${r?.id === x.id ? 'on' : ''}" data-a="seOpen" data-id="${x.id}" title="${esc(where(x.q))}, ${day(x.at)}">${esc(x.q.q)}<span>${esc(x.q.gl.toUpperCase())}</span></button>`).join('')}${X.rec.length > 12 && !X.all ? `<button class="chip" data-a="seAll">+${X.rec.length - 12}</button>` : ''}</div>` : ''}
      ${r ? runView(r) : ''}</div>`;
  }

  const stop = () => { X.run++; X.busy = false; };
  const clear = () => { stop(); Object.assign(X, { rec: null, recId: '', cur: null, loading: false, err: '', openPage: '', draftMine: null, mineBusy: false, all: false }); };
  return {
    view,
    reset() { clear(); X.sample = false; X.site = ''; },
    submit: start,
    saveKey(k, z) {
      LS.set('bdKey', k.trim()); LS.set('bdZone', z.trim()); X.draftKey = X.draftZone = null; X.err = '';
      toast(k.trim() ? t('Key saved', 'Ключ сохранён', 'Ключ збережено') : t('Key removed', 'Ключ удалён', 'Ключ видалено')); X.setup = !ready(); render();
    },
    setMine,
    act: {
      seTab: el => { X.tab = el.dataset.v; X.openPage = ''; render(); },
      sePage: (el, e) => { const a = e.target.closest('a'); if (a) { window.open(a.href, '_blank', 'noopener'); return; } X.openPage = X.openPage === el.dataset.u ? '' : el.dataset.u; render(); },
      seOpen: el => open(el.dataset.id),
      seAll: () => { X.all = true; render(); },
      seAdd: el => { X.text = [...queries(), el.dataset.q].join('\n'); render(); toast(t('Added to the queries', 'Добавлено к запросам', 'Додано до запитів')); },
      seStop: () => { const r = X.cur; stop(); if (r) saveRun(r); render(); },
      seRetry: async () => {
        const r = X.cur, k = X.recId, run = ++X.run, alive = () => X.run === run;
        Object.assign(X, { busy: true, done: 0, total: 1 });
        const todo = r.serp.organic.filter(o => !r.pages[o.url] || r.pages[o.url].err);
        todo.forEach(o => delete r.pages[o.url]); render();
        await loadPages(r, todo, alive, k); saveRun(r, k);
        if (alive()) { X.busy = false; if (isOpen()) render(); }
      },
      seDel: () => { const r = X.cur; stop(); X.rec = X.rec.filter(x => x.id !== r.id); idbDel('series', X.recId + '|' + r.id); saveList(); X.cur = null; if (X.rec.length) open(X.rec[0].id); else render(); },
      seConsole: fromConsole,
      seSetup: () => { X.setup = !X.setup; render(); },
      seSample: async () => { const on = !X.sample; if (on && !X.demoSites.length) X.demoSites = await demoProvider().listSites(); clear(); X.sample = on; X.site = ''; X.text = ''; X.setup = false; render(); },
      seCopy: () => copyText(brief(X.cur), t('Brief', 'ТЗ', 'ТЗ')),
      seSave: () => download(`${t('brief', 'tz', 'tz')}-${X.cur.q.q.replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 60)}.md`, brief(X.cur), 'text/markdown;charset=utf-8'),
    },
    inp: {
      seText: el => { X.text = el.value; const c = document.getElementById('seCost'); if (c) c.textContent = costText(queries().length * perQuery()); },
      seKey: el => { X.draftKey = el.value; }, seZone: el => { X.draftZone = el.value; }, seMine: el => { X.draftMine = el.value; },
    },
    chg: {
      seGl: el => { X.gl = el.value; LS.set('seGl', X.gl); if (HOME[X.gl]) { X.hl = HOME[X.gl]; LS.set('seHl', X.hl); } render(); },
      seHl: el => { X.hl = el.value; LS.set('seHl', X.hl); }, seDev: el => { X.device = el.value; LS.set('seDev', X.device); },
      seDepth: el => { X.depth = +el.value; LS.set('seDepth', X.depth); render(); }, seAi: el => { X.ai = el.checked; LS.set('seAi', X.ai); }, seSite: el => { X.site = el.value; },
    },
    // On the comparison tab: words and subtopics. Everywhere else: one row per result with everything read from the page.
    exportRows() {
      const r = X.cur; if (!r) return [];
      if (X.tab === 'compare') { const { C } = comparison(r), my = v => v == null ? '' : v === true ? 'yes' : v === false ? 'no' : v; return [...C.topics.map(x => ({ type: 'subtopic', text: x.name, pages: x.n, of: C.N, median_uses: '', my_page: my(x.mine) })), ...C.terms.map(x => ({ type: 'term', text: x.term, pages: x.n, of: C.N, median_uses: x.uses, my_page: my(x.mine) }))]; }
      return r.serp.organic.map(o => {
        const p = r.pages[o.url], ok = p && !p.err, h = n => ok ? p.heads.filter(x => x[0] === n).length : '';
        const v = f => ok ? f(p) : '';
        return { query: r.q.q, country: r.q.gl, language: r.q.hl, device: r.q.device, position: o.pos, url: o.url, serp_title: o.title, serp_description: o.desc, site: hostOfRow(o), page_status: ok ? p.status : p?.err || '', title: v(p => p.title), description: v(p => p.desc), canonical: v(p => p.canonical), robots: v(p => p.robots), lang: v(p => p.lang), hreflang: v(p => p.hreflang.join(' ')), og_title: v(p => p.og.title), og_description: v(p => p.og.desc), og_image: v(p => p.og.image),
          words: v(p => p.words), h1: v(p => p.heads.filter(x => x[0] === 1).map(x => x[1]).join(' | ')), h2_count: h(2), h3_count: h(3), headings: v(p => p.heads.map(x => `H${x[0]}: ${x[1]}`).join(' | ').slice(0, 8000)), images: v(p => p.imgs), images_no_alt: v(p => p.noalt), lists: v(p => p.lists), tables: v(p => p.tables), videos: v(p => p.videos), faq: v(p => p.faq ? 'yes' : 'no'), internal_links: v(p => p.inner), external_links: v(p => p.outer), schema: v(p => p.schema.join(', ')), author: v(p => p.author), published: v(p => p.date), updated: v(p => p.mod), drawn_by_scripts: v(p => p.js ? 'yes' : 'no') };
      });
    },
    exportName: () => `serp-${(X.cur?.q.q || '').replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 50)}-${X.cur?.q.gl || ''}-${today()}`,
  };
}
