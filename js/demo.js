// Made-up data with the same shape as the Search Console API, so the whole UI
// can be tried without a Google account. Deterministic: same site, same numbers.
import { addDays, today, parse, matcher } from './util.js?v=202612221354';

function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function hash(s) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
const sleep = ms => new Promise(r => setTimeout(r, ms));

const SITES = [
  ['https://brightsmile-dental.com/', 'Clinics'], ['sc-domain:vitaclinic-demo.com.ua', 'Clinics'], ['https://physiolab-roma.it/', 'Clinics'],
  ['https://dermacare-demo.com/', 'Clinics'], ['https://orthopoint-clinic.com/', 'Clinics'],
  ['https://tilemasters-ca.com/', 'Tile installers'], ['https://rivergate-tile.com/', 'Tile installers'], ['sc-domain:stonecraft-floors.com', 'Tile installers'],
  ['https://oakridge-tiling.com/', 'Tile installers'], ['https://sunset-tile-pros.com/', 'Tile installers'], ['https://granitebay-tile.com/', 'Tile installers'],
  ['sc-domain:urbanbike-store.com', 'E-commerce'], ['https://kavashop-demo.com.ua/', 'E-commerce'], ['https://petpantry-demo.co.uk/', 'E-commerce'],
  ['https://lumenlamps-demo.de/', 'E-commerce'], ['https://outdoorgear-hub.com/', 'E-commerce'], ['https://handmade-ceramics.shop/', 'E-commerce'],
  ['https://hotel-mareblu-demo.it/', 'Hotels'], ['https://villa-aurora-ischia.it/', 'Hotels'], ['https://carpathian-lodge-demo.com.ua/', 'Hotels'],
  ['sc-domain:bustickets-demo.com', 'Travel'], ['https://ferry-routes-demo.com/', 'Travel'],
  ['https://econ-academy-demo.org/', 'Education'], ['https://codecamp-school-demo.com/', 'Education'], ['https://lingua-online-demo.com/', 'Education'],
  ['https://plumbing-rescue-demo.com/', 'Local services'], ['https://fastmovers-la-demo.com/', 'Local services'], ['https://solar-install-pro-demo.com/', 'Local services'],
  ['https://rescue-training-hub.com/', 'Local services'],
  ['https://gadget-notes-demo.com/', 'Media'], ['https://kitchen-stories-demo.com/', 'Media'], ['https://trailrunner-mag-demo.com/', 'Media'],
  ['https://boardgame-corner-demo.com/', 'Media'], ['https://fintech-weekly-demo.com/', 'Media'],
];

const WORDS = {
  'Clinics': ['dentist', 'teeth whitening', 'dental implants', 'braces', 'physiotherapy', 'back pain treatment', 'dermatologist', 'acne treatment', 'orthodontist', 'root canal'],
  'Tile installers': ['tile installation', 'bathroom tile', 'kitchen backsplash', 'floor tile', 'tile contractor', 'shower remodel', 'porcelain tile', 'grout repair', 'tile installer'],
  'E-commerce': ['buy bike', 'coffee beans', 'dog food', 'pendant lamp', 'hiking boots', 'ceramic mug', 'gift set', 'e-bike', 'tent'],
  'Hotels': ['hotel ischia', 'sea view hotel', 'spa hotel', 'mountain lodge', 'family hotel', 'hotel with pool', 'romantic weekend'],
  'Travel': ['bus tickets', 'ferry schedule', 'bus to warsaw', 'night bus', 'ferry to capri', 'cheap tickets'],
  'Education': ['economics course', 'python bootcamp', 'learn english online', 'mba program', 'data science course', 'online school'],
  'Local services': ['emergency plumber', 'movers', 'solar panels install', 'first aid training', 'water heater repair', 'moving company'],
  'Media': ['best laptop', 'easy dinner recipes', 'trail running shoes', 'board game reviews', 'budget app', 'smartphone review'],
};
// Topics people search for that the made-up sites have no page about, for the Content gaps tab.
const GAPS = {
  'Clinics': ['porcelain veneers', 'porcelain veneers cost', 'how long do veneers last', 'invisible aligners', 'invisible aligners for adults', 'sports massage'],
  'Tile installers': ['heated floor installation', 'heated floor installation cost', 'electric heated floor', 'pool mosaic', 'pool mosaic designs', 'marble polishing'],
  'E-commerce': ['wool blanket', 'wool blanket king size', 'merino wool blanket', 'camping stove', 'camping stove for two', 'rain jacket'],
  'Hotels': ['wedding venue', 'wedding venue by the sea', 'small wedding venue', 'conference room rental', 'dog friendly stay', 'cooking class'],
  'Travel': ['airport transfer', 'airport transfer to city center', 'private airport transfer', 'lost luggage', 'student discount', 'minibus rental'],
  'Education': ['corporate training', 'corporate training for teams', 'corporate training programs', 'scholarship', 'career advice', 'exam preparation'],
  'Local services': ['drain cleaning', 'drain cleaning service', 'kitchen drain cleaning', 'piano transport', 'piano transport cost', 'ev charger setup'],
  'Media': ['air fryer', 'air fryer temperature chart', 'air fryer vs oven', 'standing desk', 'standing desk height', 'noise cancelling headphones'],
};
const MODS = ['', 'near me', 'cost', 'price', 'best', 'reviews', 'how to choose', '2026', 'cheap', 'open now', 'online', 'top 10'];
const COUNTRIES = ['usa', 'ukr', 'ita', 'gbr', 'deu', 'pol', 'can', 'fra', 'esp', 'nld', 'aus', 'ind'];

const DAYS = 500;
const AI_START = '2026-05-18';

function genSeries(site, end) {
  const r = rng(hash(site));
  const base = Math.exp(r() * 5.6 + 1.1);
  const ctr0 = 0.006 + r() * 0.07;
  const pos0 = 2.5 + r() * 22;
  const trend = (r() - 0.42) * 1.3;
  const evDay = r() < 0.45 ? DAYS - 6 - Math.floor(r() * 45) : Math.floor(r() * DAYS);
  const evMag = (r() - 0.5) * 1.4, spike = r() < 0.35;
  const start = addDays(end, -(DAYS - 1));
  const out = [];
  let d = start;
  for (let k = 0; k < DAYS; k++) {
    const dow = parse(d).getDay(), t = k / DAYS;
    let lvl = base * Math.max(0.05, 1 + trend * t) * (1 + 0.12 * Math.sin(t * 12.5));
    if (spike ? Math.abs(k - evDay) < 5 : k >= evDay) lvl *= Math.max(0.15, 1 + evMag);
    const c = Math.max(0, Math.round(lvl * (dow === 0 || dow === 6 ? 0.8 : 1.05) * (0.78 + r() * 0.44)));
    const i = Math.max(c, Math.round(c / (ctr0 * (0.85 + r() * 0.3)) + r() * base * 2));
    const p = Math.max(1, pos0 * (1 - trend * t * 0.25) * (0.92 + r() * 0.16));
    out.push({ date: d, c, i, p: +p.toFixed(2) });
    d = addDays(d, 1);
  }
  return out;
}

function keysFor(site, tag, dim) {
  const r = rng(hash(site + dim));
  if (dim === 'device') return ['MOBILE', 'DESKTOP', 'TABLET'];
  if (dim === 'country') return [...COUNTRIES].sort(() => r() - 0.5);
  const words = WORDS[tag] || WORDS.Media, host = site.replace(/^sc-domain:/, 'https://').replace(/\/$/, '');
  const set = new Set();
  const want = Math.min(80, words.length * MODS.length);
  while (set.size < want) {
    const w = words[Math.floor(r() * words.length)], m = MODS[Math.floor(r() * MODS.length)];
    set.add(dim === 'page' ? `${host}/${w.replace(/\s+/g, '-')}${m ? '/' + m.replace(/\s+/g, '-') : ''}/` : `${w} ${m}`.trim());
  }
  const keys = [...set];
  if (dim === 'page') keys.unshift(host + '/');
  // A few branded queries, so the brand split has something to show.
  if (dim === 'query') { const b = brandOf(site); keys.splice(2, 0, b, b + ' reviews'); keys.splice(9, 0, b + ' contact'); keys.push(...(GAPS[tag] || [])); }
  return keys;
}

// Filters shrink the made-up numbers by a stable share, so the UI reacts the way it would on real data.
function share(site, f = {}) {
  let k = 1;
  if (f.type && f.type !== 'web') k *= { image: 0.12, video: 0.05, news: 0.08, discover: 0.2, googleNews: 0.04 }[f.type] ?? 0.1;
  if (f.device) k *= { MOBILE: 0.62, DESKTOP: 0.34, TABLET: 0.04 }[f.device] ?? 0.3;
  if (f.country) k *= 0.15 + rng(hash(site + f.country))() * 0.5;
  if (f.page) k *= 0.05 + rng(hash(site + f.page))() * 0.3;
  if (f.query) k *= 0.03 + rng(hash(site + f.query))() * 0.25;
  return k;
}

export const brandOf = site => site.replace(/^sc-domain:/, '').replace(/^https?:\/\//, '').split(/[.\/]/)[0].replace(/-demo$/, '').replace(/-/g, ' ');

export function demoProvider() {
  const end = addDays(today(), -2);
  const series = new Map(), tagOf = new Map(SITES);
  const get = s => { if (!series.has(s)) series.set(s, genSeries(s, end)); return series.get(s); };
  const self = {
    id: 'demo',
    defaultTags: () => Object.fromEntries(SITES.map(([u, t]) => [u, [t]])),
    async listSites() { await sleep(150); return SITES.map(([u]) => ({ siteUrl: u, permissionLevel: 'siteOwner' })); },
    async daily(site, a, b, f) {
      await sleep(15 + Math.random() * 50);
      const k = share(site, f);
      return get(site).filter(x => x.date >= a && x.date <= b).map(x => k === 1 ? x : { ...x, c: Math.round(x.c * k), i: Math.round(x.i * k) });
    },
    async breakdown(site, dim, a, b, f) {
      await sleep(250);
      const k = share(site, f);
      const days = get(site).filter(x => x.date >= a && x.date <= b).map(x => ({ ...x, c: Math.round(x.c * k) }));
      const total = days.reduce((s, x) => s + x.c, 0);
      // Some keys skip a period, so new and lost queries show up between periods.
      const pass = dim === 'query' ? matcher(f?.query) : dim === 'page' ? matcher(f?.page) : () => true;
      const keys = keysFor(site, tagOf.get(site), dim), r = rng(hash(site + dim + a));
      const fixed = rng(hash(site + dim + 'fixed'));
      const gap = new Set(dim === 'query' ? GAPS[tagOf.get(site)] : []);
      const meta = keys.map(key => { const x = fixed(), y = fixed(); return gap.has(key) ? { ctr: 0.002 + x * 0.004, pos: 16 + y * 25 } : { ctr: 0.01 + x * 0.12, pos: 1 + y * 30 }; });
      const w = keys.map((_, j) => (1 / (j + 1) ** 0.9) * (0.6 + r() * 0.8) * (r() < 0.06 ? 0 : 1));
      const sw = w.reduce((s, x) => s + x, 0) || 1;
      return keys.map((key, j) => {
        const c = Math.round(total * w[j] / sw);
        const i = Math.round(c / (meta[j].ctr * (0.8 + r() * 0.4)) + r() * 40);
        const gone = j > 3 && (dim === 'query' || dim === 'page') && rng(hash(site + key + a))() < 0.08;
        return { key, c, i: gone ? 0 : i, ctr: i ? c / i : 0, p: +(meta[j].pos * (0.85 + r() * 0.3)).toFixed(1) };
      }).filter(x => x.i > 0 && pass(x.key));
    },
    async queryDaily(site, q, a, b, f) {
      await sleep(60 + Math.random() * 120);
      const r = rng(hash(site + q)), k = share(site, f) * (0.02 + r() * 0.12), pos0 = 1.5 + r() * 18, drift = (r() - 0.5) * 6;
      const all = get(site), n = all.length;
      return all.map((x, j) => {
        if (x.date < a || x.date > b) return null;
        const t = j / n, rr = rng(hash(q + x.date))();
        const i = Math.round(x.i * k * (0.7 + rr * 0.6));
        if (!i) return null;
        const p = Math.max(1, pos0 + drift * t + (rr - 0.5) * 2.2);
        return { date: x.date, c: Math.min(i, Math.round(i * 0.3 / p * (0.7 + rr * 0.6))), i, p: +p.toFixed(1) };
      }).filter(Boolean);
    },
    async aiDaily(site, a, b, f) {
      await sleep(30 + Math.random() * 60);
      const r = rng(hash(site + 'ai')), aiShare = 0.04 + r() * 0.22, ctr = 0.004 + r() * 0.03, k = share(site, f);
      return get(site).filter(x => x.date >= a && x.date <= b && x.date >= AI_START).map(x => {
        const rr = rng(hash(site + x.date + 'ai'))(), grow = 1 + (parse(x.date) - parse(AI_START)) / 864e5 / 300;
        const i = Math.round(x.i * k * aiShare * grow * (0.8 + rr * 0.4));
        return { date: x.date, c: Math.round(i * ctr * (0.7 + rr * 0.6)), i };
      });
    },
    async aiBreakdown(site, dim, a, b, f) {
      const days = await this.aiDaily(site, a, b, f), keys = keysFor(site, tagOf.get(site), dim), r = rng(hash(site + dim + 'ai' + a));
      const ti = days.reduce((s, x) => s + x.i, 0), tc = days.reduce((s, x) => s + x.c, 0);
      const w = keys.map((_, j) => (1 / (j + 1) ** 1.1) * (r() < 0.3 ? 0 : 0.5 + r()));
      const sw = w.reduce((s, x) => s + x, 0) || 1;
      return keys.map((key, j) => { const i = Math.round(ti * w[j] / sw), c = Math.round(tc * w[j] / sw * (0.5 + r())); return { key, c, i, ctr: i ? c / i : 0 }; }).filter(x => x.i > 0);
    },
    async pairs(site, a, b, f) {
      const q = await this.breakdown(site, 'query', a, b, f), pages = keysFor(site, tagOf.get(site), 'page');
      const r = rng(hash(site + 'pairs')), out = [], words = WORDS[tagOf.get(site)] || WORDS.Media, home = pages[0];
      // A query goes to its own page, then to other pages on the same subject; with none, Google shows the home page.
      const pagesFor = q => {
        const w = words.find(x => q === x || q.startsWith(x + ' '));
        if (!w) return [home];
        const base = home + w.replace(/\s+/g, '-') + '/', own = base + (q.length > w.length ? q.slice(w.length + 1).replace(/\s+/g, '-') + '/' : '');
        const same = pages.filter(x => x.startsWith(base));
        return same.length ? [...same].sort((x, y) => (y === own) - (x === own) || x.length - y.length) : [home];
      };
      q.forEach(row => {
        const to = pagesFor(row.key), n = Math.min(to.length, r() < 0.18 ? 2 + Math.floor(r() * 2) : 1);
        let left = 1;
        for (let k = 0; k < n; k++) {
          const share = k === n - 1 ? left : left * (0.35 + r() * 0.4); left -= share;
          out.push({ q: row.key, page: to[k], c: Math.round(row.c * share), i: Math.round(row.i * share), p: +(row.p + k * (1 + r() * 4)).toFixed(1) });
        }
      });
      return out;
    },
    // Google Analytics for the client report: the calls it makes to analytics/js/ga.js, in the same
    // shape, with sessions that follow this site's clicks.
    ga(site) {
      const r0 = rng(hash(site + 'ga')), cr = 0.012 + r0() * 0.03;
      const EV = [['generate_lead', 0.6], ['phone_click', 0.3], ['form_submit', 0.1]];
      const CH = [['Organic Search', 0.5, 1], ['Direct', 0.2, 0.9], ['Paid Search', 0.13, 1.2], ['Organic Social', 0.07, 0.4], ['Referral', 0.06, 0.8], ['Email', 0.04, 1.5]];
      // How much of all traffic and of all key events the asked filters keep.
      const google = extra => extra.some(x => x.value === 'google / organic');
      const evShare = extra => { const x = extra.find(e => e.regex); return x ? EV.filter(([n]) => new RegExp(x.regex, 'i').test(n)).reduce((s, [, w]) => s + w, 0) : 1; };
      const base = (a, b) => { const r = rng(hash(site + a + 'ga')); const s = get(site).filter(x => x.date >= a && x.date <= b).reduce((n, x) => n + x.c, 0) * 0.93; return { s, k: s * cr * (0.8 + r() * 0.4) }; };
      const month = (a, b, extra) => { const o = base(a, b), all = google(extra) ? 1 : 2; return { s: Math.round(o.s * all), k: Math.round(o.k * all * evShare(extra)) }; };
      return {
        async total(_, a, b, f, extra = []) { await sleep(80); return month(a, b, extra); },
        async breakdown(_, dim, a, b, f, limit, extra = []) {
          await sleep(120);
          const o = base(a, b), share = evShare(extra);
          if (dim === 'eventName') return [{ key: 'page_view', s: Math.round(o.s * 5), k: 0 }, ...EV.map(([key, w]) => ({ key, s: Math.round(o.k * 2 * w), k: Math.round(o.k * 2 * w) }))];
          if (dim === 'sessionDefaultChannelGroup') return CH.map(([key, w, boost]) => ({ key, s: Math.round(o.s * 2 * w), k: Math.round(o.k * 2 * w * boost * share) }));
          const pages = await self.breakdown(site, 'page', a, b, f), sum = pages.reduce((n, x) => n + x.c, 0) || 1;
          return pages.map(x => ({ key: x.key.replace(/^https?:\/\/[^/]+/, ''), s: x.c, k: Math.round(o.k * share * x.c / sum) }));
        },
        async monthly(_, a, b, f, extra = []) {
          await sleep(80);
          const ms = [...new Set(get(site).filter(x => x.date >= a && x.date <= b).map(x => x.date.slice(0, 7)))];
          return ms.map(m => ({ ym: m.replace('-', ''), ...month(m + '-01', m + '-31', extra) }));
        },
      };
    },
    // Same shape as psi.js returns. Pages of one site are about as fast as each other.
    async crux(target, form) {
      await sleep(10 + Math.random() * 30);
      const url = target.url || target.origin, site = rng(hash(new URL(url).host + form)), page = rng(hash(url + form)), slow = (form === 'DESKTOP' ? 0.7 : 1) * (0.6 + site() * 1.6);
      if (target.url ? page() < 0.3 : site() < 0.08) return null;
      const lcp = Math.round(1900 * slow * (0.8 + page() * 0.5));
      return { lcp, inp: page() < 0.1 ? null : Math.round(130 * slow * (0.6 + page())), cls: +(0.16 * site() * (0.3 + page())).toFixed(2), fcp: Math.round(lcp * 0.65), ttfb: Math.round(lcp * 0.3) };
    },
    async lighthouse(url, form) {
      await sleep(900 + Math.random() * 1500);
      const r = rng(hash(url + form + 'lab')), score = Math.round((form === 'DESKTOP' ? 60 : 32) + r() * 40), k = (110 - score) / 50;
      const all = ['Reduce unused JavaScript', 'Improve image delivery', 'Render-blocking requests', 'Use efficient cache lifetimes', 'Layout shift culprits', 'Reduce initial server response time'];
      return { score, fcp: 1400 * k, lcp: 2600 * k, tbt: 260 * k, cls: +(r() * 0.2).toFixed(2), si: 3000 * k, at: Date.now(),
        fixes: all.filter(() => r() < 0.6).map(title => title.startsWith('Layout') ? { title, ms: 0, cls: 0.08, kb: 0 } : { title, ms: Math.round(100 + r() * 1400), cls: 0, kb: title.startsWith('Reduce i') ? 0 : Math.round(30 + r() * 600) }).sort((a, b) => b.ms - a.ms) };
    },
    async sitemaps(site) {
      await sleep(120 + Math.random() * 200);
      const r = rng(hash(site + 'sm')), host = site.replace(/^sc-domain:/, 'https://').replace(/\/?$/, '/');
      const ago = d => new Date(Date.now() - d * 864e5).toISOString();
      const n = 1 + Math.floor(r() * 3), out = [];
      for (let j = 0; j < n; j++) {
        const urls = Math.round(20 + r() * 3000), bad = r() < 0.05;
        out.push({ path: host + (j ? `sitemap-${['posts', 'pages', 'products'][j - 1]}.xml` : 'sitemap.xml'), lastSubmitted: ago(30 + r() * 300), lastDownloaded: ago(r() * (bad ? 40 : 6)),
          isPending: r() < 0.05, isSitemapsIndex: false, type: 'sitemap', warnings: String(r() < 0.2 ? Math.ceil(r() * 12) : 0), errors: String(bad ? Math.ceil(r() * 5) : 0),
          contents: [{ type: 'web', submitted: String(urls), indexed: '0' }] });
      }
      return r() < 0.06 ? [] : out;
    },
    async inspect(site, url) {
      await sleep(400 + Math.random() * 500);
      const r = rng(hash(url)), x = r();
      const verdict = x < 0.72 ? 'PASS' : x < 0.9 ? 'NEUTRAL' : 'FAIL';
      const crawl = new Date(Date.now() - r() * 30 * 864e5).toISOString();
      return { inspectionResult: {
        inspectionResultLink: 'https://search.google.com/search-console',
        indexStatusResult: {
          verdict,
          coverageState: verdict === 'PASS' ? 'Submitted and indexed' : verdict === 'NEUTRAL' ? 'Crawled - currently not indexed' : 'Not found (404)',
          robotsTxtState: 'ALLOWED', indexingState: 'INDEXING_ALLOWED',
          pageFetchState: verdict === 'FAIL' ? 'NOT_FOUND' : 'SUCCESSFUL',
          lastCrawlTime: crawl, crawledAs: 'MOBILE',
          googleCanonical: verdict === 'PASS' ? url : undefined, userCanonical: url,
          sitemap: [site.replace(/^sc-domain:/, 'https://').replace(/\/?$/, '/') + 'sitemap.xml'],
        },
        mobileUsabilityResult: { verdict: verdict === 'FAIL' ? 'VERDICT_UNSPECIFIED' : 'PASS' },
        richResultsResult: verdict === 'PASS' ? { verdict: 'PASS', detectedItems: [{ richResultType: 'Breadcrumbs' }, { richResultType: 'FAQ' }] } : undefined,
      } };
    },
  };
  return self;
}
