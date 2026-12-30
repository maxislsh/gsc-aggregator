// Content gaps: topics people search for where the site shows up but has no page that answers them well.
// Works only from Search Console rows (query + page), so "what a page is about" is inferred from
// its URL and from the queries it already shows for. No page is downloaded. Pure functions, no DOM.

const CYR = { а: 'a', б: 'b', в: 'v', г: 'g', ґ: 'g', д: 'd', е: 'e', ё: 'e', є: 'ie', ж: 'zh', з: 'z', и: 'i', і: 'i', ї: 'i', й: 'i', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r',
  с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'ch', ш: 'sh', щ: 'sh', ъ: '', ы: 'i', ь: '', э: 'e', ю: 'iu', я: 'ia' };
// Words that say how people search, not what about. They never make a topic on their own.
const STOP = new Set(`a an the of for in on to at by with and or is are do does how what where when why which who can i you my your me it vs near best top cheap cost costs price prices pricing buy order review reviews online free new open now choose
  и в во на с со к ко от до из за по о об у для при без или не как что где когда почему какой какая какие какое сколько чем это ли можно лучший лучшая лучшие лучше топ дешево недорого цена цены стоимость стоит купить заказать отзывы отзыв рядом онлайн бесплатно
  і й та в у на з із зі до від для при без або не як що де коли чому який яка які яке скільки чи можна найкращий найкраща найкращі краще дешево недорого ціна ціни вартість коштує купити замовити відгуки відгук поруч поряд безкоштовно
  il lo la le gli di da del della per con come cosa dove quanto costa prezzo prezzi migliore migliori recensioni vicino
  der die das und oder für mit von zu im am wie was wo kosten preis preise kaufen beste besten
  de el los las un una y o en para con como que donde precio precios mejor mejores comprar opiniones
  do na w z i jak co gdzie ile cena ceny kosztuje kupić najlepszy najlepsze opinie`.split(/\s+/));
const URL_JUNK = new Set(['html', 'htm', 'php', 'aspx', 'index', 'www', 'page', 'pages', 'category', 'tag', 'blog', 'news', 'product', 'products', 'catalog', 'services', 'service', 'uslugi', 'poslugi']);
// Common Russian and Ukrainian endings, cut so that forms of one word look alike.
const ENDING = /(иями|ями|ами|ией|иям|ием|иях|ого|его|ому|ему|ыми|ими|ою|ею|ій|ої|ую|юю|ая|яя|ое|ее|ые|ие|ий|ый|ой|ей|ом|ем|ем|ам|ям|ах|ях|ов|ев|ів|їв|ия|ию|ии|ія|ію|ії|а|я|о|е|є|у|ю|ы|и|і|ї|ь|й)$/;

const wordCache = new Map();
// One spelling for Cyrillic words and their Latin forms in URLs: "импланты" and "implanty" both start with "implant".
export function norm(w) {
  let s = wordCache.get(w);
  if (s !== undefined) return s;
  s = w;
  if (/[а-яёіїєґ]/.test(s)) { const cut = s.replace(ENDING, ''); if (cut.length >= 3) s = cut; }
  s = s.replace(/[а-яёіїєґ]/g, c => CYR[c]).normalize('NFD').replace(/\p{M}/gu, '')
    .replace(/shch|sch/g, 'sh').replace(/kh/g, 'h').replace(/ph/g, 'f').replace(/t[sz]/g, 'c').replace(/[yj]/g, 'i').replace(/w/g, 'v')
    .replace(/(^|[^scz])h/g, '$1g').replace(/(.)\1+/g, '$1');
  wordCache.set(w, s);
  return s;
}
export const split = s => s.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) || [];
export const isWord = w => w.length > 1 && !/^\d+$/.test(w) && !STOP.has(w);
export const topicWords = q => [...new Set(split(q).filter(isWord).map(norm))].filter(w => w.length > 1);

// Two forms of one word share a long enough start.
export function sameWord(a, b) {
  if (a === b) return true;
  const s = Math.min(a.length, b.length), l = Math.max(a.length, b.length);
  let n = 0;
  while (n < s && a[n] === b[n]) n++;
  if (s === 3) return n === 3 && l <= 5;
  return n >= Math.max(4, Math.ceil(s * 0.7)) && n > l / 2;
}
const bucket = w => w.slice(0, 3);
const put = (map, k, v) => { const g = map.get(k); if (g) g.push(v); else map.set(k, [v]); };

export function pathOf(url) {
  const p = String(url).replace(/^https?:\/\/[^/]+/, '').replace(/[?#].*$/, '') || '/';
  try { return decodeURIComponent(p); } catch { return p; }
}
// "/", and language versions of it such as "/ru/" or "/en-us/".
export const isHome = url => /^\/([a-z]{2}(-[a-z]{2})?\/?)?(index\.\w+)?$/i.test(pathOf(url));

const FIRST_PAGE = 10, WEAK_FROM = 20, MIN_COVER = 0.6;

// pairs: [{ q, page, c, i, p }]. Options:
//   pages     all known page URLs, so a page that never shows for the query can still be suggested
//   totals    Map query -> { i, c, p }, used instead of summing pages (sums count one search twice)
//   isBrand   query => boolean
//   keepQuery, keepPage   filters from the interface, applied after pages are understood
//   ctr       expected CTR by position
//   minImpr   the least impressions a topic needs
export function findGaps(pairs, { pages = [], totals = new Map(), isBrand = () => false, keepQuery = () => true, keepPage = () => true, ctr, minImpr = 20 }) {
  // ---- what each page is about ----
  const info = new Map();
  const pageOf = url => {
    let x = info.get(url);
    if (!x) {
      x = { url, home: isHome(url), i: 0, words: new Map() };
      info.set(url, x);
      if (!x.home) for (const w of split(pathOf(url))) if (isWord(w) && !URL_JUNK.has(w)) word(x, norm(w)).slug = true;
    }
    return x;
  };
  const word = (x, w) => {
    const g = x.words.get(bucket(w)) || [];
    let e = g.find(y => y.w === w);
    if (!e) { e = { w, i: 0, slug: false, good: false }; g.push(e); x.words.set(bucket(w), g); }
    return e;
  };
  pages.forEach(pageOf);
  const byQ = new Map(), wordsOf = new Map(), df = new Map();
  for (const r of pairs) {
    if (!byQ.has(r.q)) { const ws = topicWords(r.q); wordsOf.set(r.q, ws); for (const w of ws) df.set(w, (df.get(w) || 0) + 1); }
    put(byQ, r.q, r);
    const x = pageOf(r.page);
    x.i += r.i;
    for (const w of wordsOf.get(r.q)) { const e = word(x, w); e.i += r.i; if (r.p <= FIRST_PAGE && r.c > 0) e.good = true; }
  }
  // Rare words carry the topic; a word in half of the queries (a city, "clinic") says little.
  const N = byQ.size, weight = w => 0.1 + Math.log((N + 1) / (df.get(w) || 1));
  const sum = ws => ws.reduce((a, w) => a + weight(w), 0);
  // The home page shows for a bit of everything, so it needs a bigger share of impressions to count.
  function has(x, w, strict) {
    let i = 0;
    for (const e of x.words.get(bucket(w)) || []) {
      if (!sameWord(e.w, w)) continue;
      if (e.slug || (e.good && !strict)) return true;
      i += e.i;
    }
    return i > 0 && i >= x.i * (x.home || strict ? 0.3 : 0.15);
  }
  const cover = (x, ws, strict) => sum(ws.filter(w => has(x, w, strict))) / sum(ws);
  const index = new Map();
  for (const x of info.values()) if (!x.home) for (const k of x.words.keys()) put(index, k, x);
  // Pages clearly about a word, worked out once per word.
  const about = new Map();
  const pagesAbout = w => {
    let g = about.get(w);
    if (!g) about.set(w, g = (index.get(bucket(w)) || []).filter(x => has(x, w, true)));
    return g;
  };
  // A page on this topic that Google does not show for the query.
  function otherPage(ws, shown) {
    const score = new Map(), need = sum(ws) * 0.8;
    for (const w of ws) for (const x of pagesAbout(w)) score.set(x, (score.get(x) || 0) + weight(w));
    let best = null, bs = 0;
    for (const [x, s] of score) if (s >= need && !shown.has(x.url) && (s > bs || (s === bs && x.i > best.i))) { best = x; bs = s; }
    return best;
  }

  // ---- queries without a good page ----
  const found = [];
  for (const [q, rows] of byQ) {
    const ws = wordsOf.get(q);
    if (!ws.length || isBrand(q) || !keepQuery(q) || /^(site|inurl|intitle|cache|related):/i.test(q)) continue;
    const ti = rows.reduce((a, r) => a + r.i, 0);
    if (!ti) continue;
    const real = rows.filter(r => r.i >= ti * 0.1).sort((a, b) => b.i - a.i);
    if (Math.min(...real.map(r => r.p)) <= FIRST_PAGE) continue;
    const top = real[0], tot = totals.get(q);
    if (!real.some(r => keepPage(r.page))) continue;
    const row = { q, ws, i: tot ? tot.i : ti, c: tot ? tot.c : rows.reduce((a, r) => a + r.c, 0), p: tot?.p || rows.reduce((a, r) => a + r.p * r.i, 0) / ti, page: top.page, alt: '' };
    // Up to position 20 a page on the topic is close enough: that is the "Almost top 3" tab. Further down,
    // the home page is no longer a fair answer even if much of its traffic is about this.
    const far = Math.min(...real.map(r => r.p)) > WEAK_FROM;
    const own = real.find(r => !(far && info.get(r.page).home) && cover(info.get(r.page), ws) >= MIN_COVER);
    if (own) {
      if (far) found.push({ ...row, st: 'weak', page: own.page });
      continue;
    }
    const alt = otherPage(ws, new Set(real.map(r => r.page)));
    found.push(alt ? { ...row, st: 'wrong', alt: alt.url } : { ...row, st: 'new' });
  }

  // ---- group queries into topics: one page answers a topic, not a single query ----
  found.sort((a, b) => b.i - a.i);
  const topics = [], heads = new Map();
  for (const r of found) {
    const shared = new Map(), b = sum(r.ws);
    for (const w of r.ws) for (const h of heads.get(bucket(w)) || []) if (h.T.st === r.st && h.T.alt === r.alt && sameWord(h.w, w)) shared.set(h.T, (shared.get(h.T) || 0) + weight(h.w));
    let best = null, bs = 0;
    for (const [T, x] of shared) {
      const s = x / Math.max(T.sum, b);
      if (x / Math.min(T.sum, b) >= 0.6 && s >= 0.3 && s > bs) { best = T; bs = s; }
    }
    if (best) { best.qs.push(r); continue; }
    const T = { sum: b, st: r.st, alt: r.alt, qs: [r] };
    topics.push(T);
    for (const w of r.ws) put(heads, bucket(w), { T, w });
  }
  return topics.map(T => {
    const i = T.qs.reduce((a, r) => a + r.i, 0), c = T.qs.reduce((a, r) => a + r.c, 0), head = T.qs[0];
    return { key: head.q, st: T.st, home: isHome(head.page), page: head.page, alt: T.alt, n: T.qs.length, i, c, ctr: i ? c / i : 0,
      p: T.qs.reduce((a, r) => a + r.p * r.i, 0) / (i || 1), gain: Math.round(i * ctr(5) - c), qs: T.qs.map(({ q, i, c, p }) => ({ q, i, c, p })) };
  }).filter(r => r.i >= minImpr && r.gain > 0);
}
