// What a web page is made of, read from its HTML, and how one page compares with the pages that rank.
// No interface here. DOMParser never runs scripts or loads images, so foreign HTML is safe to parse.
import { split, isWord, norm, sameWord, topicWords } from './gaps.js?v=202612301343';

const clean = s => String(s || '').replace(/\s+/g, ' ').trim();
const MAX_TERMS = 400;

// Text nodes joined with spaces, so that neighbouring blocks don't run together.
function textOf(el) {
  const w = el.ownerDocument.createTreeWalker(el, 4), out = [];
  while (w.nextNode()) out.push(w.currentNode.data);
  return clean(out.join(' '));
}
function ldTypes(doc) {
  const types = new Set(), found = { date: '', mod: '', author: '', faq: 0, bad: 0 };
  const name = a => clean(typeof a === 'string' ? a : Array.isArray(a) ? name(a[0]) : a?.name);
  const visit = (x, depth) => {
    if (!x || typeof x !== 'object' || depth > 12) return;
    if (Array.isArray(x)) { x.forEach(y => visit(y, depth + 1)); return; }
    const ts = [].concat(x['@type'] || []).filter(t => typeof t === 'string').map(t => t.replace(/^https?:\/\/schema\.org\//, ''));
    ts.forEach(t => types.add(t));
    if (ts.includes('FAQPage')) found.faq += [].concat(x.mainEntity || []).length;
    if (typeof x.datePublished === 'string') found.date ||= x.datePublished;
    if (typeof x.dateModified === 'string') found.mod ||= x.dateModified;
    if (x.author) found.author ||= name(x.author);
    for (const k in x) visit(x[k], depth + 1);
  };
  for (const s of doc.querySelectorAll('script[type="application/ld+json" i]')) {
    try { visit(JSON.parse(s.textContent.replace(/^\s*(\/\/)?\s*<!\[CDATA\[|(\/\/)?\s*\]\]>\s*$/g, '')), 0); } catch { found.bad++; }
  }
  for (const e of doc.querySelectorAll('[itemtype]')) { const t = /schema\.org\/(\w+)/.exec(e.getAttribute('itemtype')); if (t) types.add(t[1]); }
  return { types: [...types].slice(0, 40), ...found };
}
// Words and pairs of words in the text: [key, how it is written, count].
function termsOf(text) {
  const m = new Map(), add = (k, shown) => { const e = m.get(k); if (e) { e.n++; e.as.set(shown, (e.as.get(shown) || 0) + 1); } else m.set(k, { n: 1, as: new Map([[shown, 1]]) }); };
  for (const part of text.split(/[.!?;:()«»"“”|•\n]+/)) {
    let prev = null;
    for (const w of split(part)) {
      // "2026", "and" and the like break a pair, except that one short word may stand between two.
      if (!isWord(w) || w.length < 3) { prev = prev && !prev.gap && w.length < 4 ? { ...prev, w: prev.w + ' ' + w, gap: true } : null; continue; }
      const k = key(w);
      add(k, w);
      if (prev && prev.k !== k) add(prev.k + ' ' + k, prev.w + ' ' + w);
      prev = { k, w };
    }
  }
  return [...m].filter(([k, e]) => e.n > 1 || !k.includes(' ')).sort((a, b) => b[1].n - a[1].n).slice(0, MAX_TERMS)
    .map(([k, e]) => [k, [...e.as].sort((a, b) => b[1] - a[1])[0][0], e.n]);
}
const key = w => { const k = norm(w); return k.length > 4 ? k.replace(/s$/, '') : k; };

export function parsePage(html, { url, status = 200, robots = '', bytes = 0, ms = 0, cut = false } = {}) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const abs = u => { try { return new URL(u, base).href; } catch { return ''; } };
  let base = url; { const b = doc.querySelector('base[href]')?.getAttribute('href'); if (b) base = abs(b) || url; }
  const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
  const meta = n => clean([...doc.querySelectorAll('meta')].find(m => (m.getAttribute('name') || m.getAttribute('property') || '').toLowerCase() === n && m.getAttribute('content'))?.getAttribute('content'));
  const ld = ldTypes(doc);
  const out = {
    url, status, bytes, ms, cut, at: Date.now(),
    title: clean(doc.querySelector('head title, title')?.textContent), desc: meta('description'),
    canonical: abs(doc.querySelector('link[rel~="canonical" i]')?.getAttribute('href') || '') , robots: [...new Set([meta('robots'), clean(robots)].filter(Boolean))].join(', '),
    lang: clean(doc.documentElement.getAttribute('lang')), viewport: !!meta('viewport'),
    hreflang: [...new Set([...doc.querySelectorAll('link[rel~="alternate" i][hreflang]')].map(l => l.getAttribute('hreflang').toLowerCase()))].slice(0, 60),
    og: { title: meta('og:title'), desc: meta('og:description'), image: meta('og:image'), type: meta('og:type') }, twitter: meta('twitter:card'),
    schema: ld.types, schemaBad: ld.bad,
    date: ld.date || meta('article:published_time'), mod: ld.mod || meta('article:modified_time'), author: ld.author || meta('author'),
  };
  if (!doc.querySelector('link[rel~="canonical" i][href]')) out.canonical = '';

  // The page itself, without menus, footers and side blocks.
  doc.querySelectorAll('script,style,noscript,template,svg,iframe[width="1"],[hidden]').forEach(e => e.remove());
  const body = doc.body || doc.documentElement;
  const full = split(textOf(body)).length;
  const links = [...body.querySelectorAll('a[href]')].map(a => a.getAttribute('href')).filter(h => !/^(javascript|data):/i.test(h));
  out.phone = links.some(h => /^(tel:|https?:\/\/(wa\.me|api\.whatsapp|t\.me))/i.test(h));
  body.querySelectorAll('nav,footer,aside,[role=navigation],[role=contentinfo],[role=dialog]').forEach(e => e.remove());
  // A header holds the menu, unless the main heading is in it.
  body.querySelectorAll('header,[role=banner]').forEach(e => { if (!e.querySelector('h1')) e.remove(); });
  // <main> is taken when it really holds the text; some themes put only a part of it there.
  const main = [...body.querySelectorAll('main,[role=main]')].map(e => [e, textOf(e).length]).sort((a, b) => b[1] - a[1])[0];
  const root = main && main[1] > textOf(body).length * 0.5 ? main[0] : body;
  const q = s => root.querySelectorAll(s);
  const text = textOf(root), own = host(url);
  out.words = split(text).length;
  // Almost no text in the HTML usually means that scripts draw the page.
  out.js = full < 80;
  out.heads = [...q('h1,h2,h3,h4,h5,h6')].map(h => [+h.tagName[1], textOf(h).slice(0, 200)]).filter(h => h[1]).slice(0, 200);
  const imgs = [...q('img')];
  out.imgs = imgs.length; out.noalt = imgs.filter(i => !clean(i.getAttribute('alt'))).length;
  out.videos = q('video').length + [...q('iframe')].filter(f => /youtube|youtu\.be|vimeo|wistia/i.test(f.getAttribute('src') || f.getAttribute('data-src') || '')).length;
  out.lists = [...q('ul,ol')].filter(l => l.children.length > 2).length; out.tables = [...q('table')].filter(t => t.querySelectorAll('tr').length > 1).length;
  out.paras = [...q('p')].filter(p => split(p.textContent).length > 5).length; out.forms = q('form').length;
  const inText = [...q('a[href]')].map(a => a.getAttribute('href')), jumps = inText.filter(h => h.length > 1 && h[0] === '#').length;
  const outer = inText.map(abs).filter(u => /^https?:/.test(u));
  out.inner = outer.filter(u => host(u) === own).length; out.outer = outer.length - out.inner;
  out.toc = jumps >= 3;
  const qs = out.heads.filter(h => h[0] > 1 && /\?\s*$/.test(h[1])).length + [...q('details summary')].filter(s => /\?/.test(s.textContent)).length;
  out.faq = ld.faq > 0 || out.schema.includes('FAQPage') || qs >= 3; out.questions = Math.max(qs, ld.faq);
  out.terms = termsOf(text);
  return out;
}

export const median = a => { a = a.filter(x => x != null).sort((x, y) => x - y); const n = a.length; return n ? (n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2) : null; };
const near = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))))] : null; };

// Things that a page either has or lacks.
export const BLOCKS = { toc: p => p.toc, faq: p => p.faq, table: p => p.tables > 0, list: p => p.lists > 0, video: p => p.videos > 0, form: p => p.forms > 0, phone: p => p.phone, author: p => !!p.author, date: p => !!(p.date || p.mod), schema: p => p.schema.length > 0 };
export const NUMS = { words: p => p.words, h2: p => p.heads.filter(h => h[0] === 2).length, h3: p => p.heads.filter(h => h[0] === 3).length, imgs: p => p.imgs, lists: p => p.lists, tables: p => p.tables, inner: p => p.inner, titleLen: p => p.title.length, descLen: p => p.desc.length };

const PRICE = /цен[аыіу]|стоимост|стоит|вартіст|кошту|cost|pric|prezz|quanto costa|preis|kosten|precio|cena|ceny|kosztuje|prix/i;
// Markup that only wraps or fills in other types.
const INNER = new Set(['Question', 'Answer', 'Person', 'ImageObject', 'ListItem', 'PostalAddress', 'ContactPoint', 'SearchAction', 'EntryPoint', 'ReadAction', 'PropertyValueSpecification', 'WebPage', 'WebSite', 'GeoCoordinates', 'OpeningHoursSpecification', 'Rating', 'SiteNavigationElement', 'WPHeader', 'WPFooter', 'WPSideBar']);
// Common words that say nothing about the subject of a text.
const FILLER = new Set(`about after all also any because been before both but can could does each even every few first from get give has have her here his into its just like made make many may more most much must need not off one only other our out over same see she should since some such take than that their them then there these they this those through under until use used using very want was way well were will within without would yes your
  без более больше будет будут был была были быть вам вас ваш ваша ваши ведь весь все всё всего всех всегда где даже для его если есть еще ещё или именно иногда каждый каждого когда которая которого которое которой которые который которых лишь между меня много может можете могут над надо него нее ней нет несколько нужно она они оно однако очень перед под после потом почти при про просто раз сам самый сейчас свой свои своей себя так также такая такие такой там тем теперь того тоже той только том тот уже хотя через чем чего что чтобы этой этого этом этот эта эти этих
  або адже але багато без буде будуть був була були бути вам вас ваш ваша ваші весь вже він вона вони всі все всього далі для дуже його її їх кожен кожного коли крім лише між може можуть можна має мають менше навіть над нас наш наша наші немає ніж однак після потрібно при про просто саме свій свої себе також така такий такі там тим тільки того той тому треба хоча через цей цього цьому ця це ці цих чого щоб якщо який якої яких`.split(/\s+/));
const MENU = /^(share|related|comments?|leave a|subscribe|contacts?|read (more|also)|поделит|похож|комментар|оставить|подпис|контакт|читайте|смотрите|поділит|схож|коментар|залиш|підпис|читайте|дивіться)/i;

// pages: parsed pages of the results, each with pos. mine: the user's parsed page or null. query: the search.
export function compare(pages, mine, query = '') {
  // Pages drawn by scripts have no text to compare with.
  const top = pages.filter(p => !p.js), N = top.length, half = Math.max(2, Math.ceil(N / 2));
  const nums = Object.fromEntries(Object.entries(NUMS).map(([k, f]) => { const v = top.map(f); return [k, { med: median(v), lo: near(v, 0.25), hi: near(v, 0.75), mine: mine ? f(mine) : null }]; }));
  const blocks = Object.fromEntries(Object.entries(BLOCKS).map(([k, f]) => [k, { n: top.filter(f).length, mine: mine ? !!f(mine) : null }]));
  const count = (list, get) => { const m = new Map(); for (const p of list) for (const x of new Set(get(p))) m.set(x, (m.get(x) || 0) + 1); return [...m].sort((a, b) => b[1] - a[1]); };
  const types = count(top, p => p.schema).filter(([k, n]) => n >= 2 && !INNER.has(k)).slice(0, 12).map(([type, n]) => ({ type, n, mine: mine ? mine.schema.includes(type) : null }));

  // ---- subtopics: headings of different pages that share most of their words ----
  const qw = new Set(topicWords(query)), isQ = w => [...qw].some(x => sameWord(x, w));
  const groups = [];
  // "How much does it cost" has no topic words of its own, yet it is one of the main subtopics.
  const topic = s => { const all = topicWords(s), own = all.filter(w => !isQ(w)); return own.length ? own : PRICE.test(s) ? ['$price'] : all.length ? all : split(s).map(norm).filter(w => w.length > 2); };
  const alike = (a, b) => { const s = a.filter(x => b.some(y => sameWord(x, y))).length; return s / Math.max(a.length, b.length); };
  for (const p of top) p.heads.forEach(([lvl, s], i) => {
    if (lvl < 2 || lvl > 3 || s.length > 140 || MENU.test(s)) return;
    const ws = topic(s); if (!ws.length) return;
    const at = i / p.heads.length;
    let best = null, bs = 0;
    for (const g of groups) { const x = alike(ws, g.ws); if (x >= 0.5 && x > bs) { best = g; bs = x; } }
    if (best) best.items.push({ s, lvl, at, p }); else groups.push({ ws, items: [{ s, lvl, at, p }] });
  });
  const mineHeads = mine ? mine.heads.map(h => topic(h[1])) : [];
  const topics = groups.map(g => ({ name: [...g.items].sort((a, b) => a.s.length - b.s.length)[Math.floor((g.items.length - 1) / 2)].s, n: new Set(g.items.map(x => x.p)).size, at: median(g.items.map(x => x.at)), lvl: median(g.items.map(x => x.lvl)) > 2.5 ? 3 : 2,
    also: [...new Set(g.items.map(x => x.s))].slice(0, 6), mine: mine ? mineHeads.some(h => h.length && alike(g.ws, h) >= 0.5) : null }))
    .filter(t => t.n >= 2).sort((a, b) => b.n - a.n || a.at - b.at).slice(0, 25);

  // ---- words that most ranking pages use ----
  const m = new Map();
  for (const p of top) for (const [k, shown, n] of p.terms) { const e = m.get(k) || { k, as: new Map(), n: 0, uses: [] }; e.n++; e.uses.push(n); e.as.set(shown, (e.as.get(shown) || 0) + n); m.set(k, e); }
  const filler = e => [...e.as.keys()][0].split(' ').some(w => FILLER.has(w));
  const own = new Map((mine?.terms || []).map(([k, , n]) => [k, n]));
  let terms = [...m.values()].filter(e => e.n >= half && !filler(e) && e.uses.reduce((a, b) => a + b, 0) / e.n >= 1.5)
    .map(e => ({ k: e.k, term: [...e.as].sort((a, b) => b[1] - a[1])[0][0], n: e.n, uses: Math.round(median(e.uses)), mine: mine ? own.get(e.k) || 0 : null }))
    .sort((a, b) => b.n * Math.sqrt(b.uses) - a.n * Math.sqrt(a.uses));
  // A pair says more than its words alone: drop a word that is met about as often as a pair with it.
  const pairs = terms.filter(t => t.k.includes(' '));
  terms = terms.filter(t => t.k.includes(' ') || !pairs.some(x => x.n >= t.n && x.uses >= t.uses * 0.7 && x.k.split(' ').includes(t.k))).slice(0, 40);
  return { N, half, nums, blocks, types, topics, terms };
}
