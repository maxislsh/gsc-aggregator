// Demo data: made-up properties with believable GA4 numbers, so the app works before
// anyone signs in. Same shape as ga.js returns. Seeded, so numbers stay put between loads.
import { range, parse } from './util.js?v=202612221349';

const PROPS = [
  ['northwind-dental.com', 'Northwind Clinics', 2600, 0.045, 160, 'USD'],
  ['lumen-furniture.ua', 'Lumen Retail', 5400, 0.021, 2300, 'UAH'],
  ['kyivtravel.guide', 'Kyiv Travel', 3900, 0.012, 0, 'UAH'],
  ['brightlaw.co.uk', 'Bright Law', 820, 0.061, 0, 'GBP'],
  ['petstore-online.pl', 'Lumen Retail', 7100, 0.028, 95, 'PLN'],
  ['coffeelab.shop', 'Coffee Lab', 1450, 0.034, 31, 'EUR'],
  ['saas-metrics.io', 'Metrics SaaS', 2100, 0.052, 0, 'USD'],
  ['autoparts-24.de', 'Auto 24', 4600, 0.019, 74, 'EUR'],
];

function rng(seed) { let s = 0; for (const c of seed) s = (s * 31 + c.charCodeAt(0)) >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; }; }
const id = i => 'properties/' + (310000000 + i * 7919);
const meta = p => PROPS[Number(p.replace(/\D/g, '') - 310000000) / 7919];

const CHANNELS = [['Organic Search', 0.46], ['Direct', 0.2], ['Paid Search', 0.12], ['Organic Social', 0.07], ['Referral', 0.06], ['Email', 0.04], ['Paid Social', 0.03], ['Unassigned', 0.02]];
const DEVICES = [['mobile', 0.62], ['desktop', 0.34], ['tablet', 0.04]];
const COUNTRIES = [['UA', 0.38], ['PL', 0.14], ['DE', 0.1], ['US', 0.09], ['GB', 0.06], ['CZ', 0.04], ['RO', 0.03], ['NL', 0.03], ['CA', 0.02], ['FR', 0.02]];
const share = (list, v) => (list.find(x => x[0] === v) || [0, 0])[1];

// How much of the traffic the current filters keep.
function fshare(f = {}) {
  let k = 1;
  if (f.channel) k *= share(CHANNELS, f.channel);
  if (f.device) k *= share(DEVICES, f.device);
  if (f.country) k *= share(COUNTRIES, f.country.toUpperCase());
  return k;
}
// Organic and email visitors convert better; it makes the channel table say something.
const cvrBoost = ch => ({ 'Organic Search': 1.25, Email: 1.6, 'Paid Search': 1.1, Direct: 1, Referral: 0.9, 'Organic Social': 0.5, 'Paid Social': 0.45, Unassigned: 0.3 }[ch] ?? 1);

function day(p, d, f) {
  const m = meta(p), r = rng(p + d + JSON.stringify(f || {}));
  const t = parse(d), wd = t.getDay(), age = (Date.now() - t) / 864e5;
  const trend = 1 + (m[0].length % 3 - 1) * 0.0011 * (400 - age);
  const week = wd === 0 || wd === 6 ? 0.78 : 1.04;
  const season = 1 + 0.12 * Math.sin((t.getMonth() + 1) / 12 * Math.PI * 2);
  const g = rng(d + p); g(); g(); const odd = g(), shock = odd < 0.025 ? 0.45 : odd > 0.98 ? 1.7 : 1; // a rare outage or viral day
  const s = Math.round(m[2] * trend * week * season * shock * (0.9 + r() * 0.2) * fshare(f));
  const cv = m[3] * (f?.channel ? cvrBoost(f.channel) : 1) * (0.85 + r() * 0.3);
  const k = Math.round(s * cv);
  return { date: d, s, u: Math.round(s * (0.78 + r() * 0.06)), k, r: Math.round(k * m[4] * (0.7 + r() * 0.6)), e: Math.round(s * (0.55 + r() * 0.1)) };
}

const PAGES = ['/', '/services/', '/prices/', '/blog/how-to-choose/', '/contacts/', '/blog/top-10-tips/', '/catalog/', '/catalog/new/', '/about/', '/blog/guide-2026/', '/faq/', '/reviews/', '/catalog/sale/', '/blog/checklist/', '/cart/', '/checkout/', '/thank-you/', '/blog/comparison/', '/delivery/', '/careers/'];
const SOURCES = [['google / organic', 0.42], ['(direct) / (none)', 0.2], ['google / cpc', 0.12], ['bing / organic', 0.03], ['instagram.com / referral', 0.04], ['facebook.com / referral', 0.03], ['newsletter / email', 0.04], ['chatgpt.com / referral', 0.02], ['duckduckgo / organic', 0.01], ['partner-site.com / referral', 0.03], ['meta / paid_social', 0.03]];
const AI = [['chatgpt.com', 0.62], ['perplexity.ai', 0.17], ['gemini.google.com', 0.1], ['copilot.microsoft.com', 0.06], ['claude.ai', 0.05]];
const QUERIES = ['dentist near me', 'teeth whitening price', 'best clinic kyiv', 'dental implants cost', 'emergency dentist', 'braces for adults', 'how to choose a dentist', 'clinic reviews', 'veneers', 'free consultation'];
const EVENTS = [['page_view', 2.6, false], ['session_start', 1, false], ['user_engagement', 1.4, false], ['scroll', 0.9, false], ['first_visit', 0.6, false], ['click', 0.3, false], ['form_start', 0.08, false], ['generate_lead', 0.03, true], ['purchase', 0.012, true], ['phone_click', 0.02, true], ['file_download', 0.01, false]];

export function demoProvider() {
  return {
    id: 'demo',
    async listProps() { return PROPS.map((m, i) => ({ id: id(i), name: m[0], account: m[1] })); },
    async daily(p, start, end, f) {
      const rows = range(start, end).map(d => day(p, d, f));
      const tot = rows.reduce((a, x) => ({ s: a.s + x.s, u: a.u + x.u, k: a.k + x.k, r: a.r + x.r, e: a.e + x.e }), { s: 0, u: 0, k: 0, r: 0, e: 0 });
      tot.u = Math.round(tot.u * (rows.length > 1 ? 0.82 : 1));
      return { rows, tot, cur: meta(p)[5] };
    },
    async breakdown(p, dim, start, end, f, limit, extra = []) {
      const ai = extra.some(x => x.regex), google = extra.some(x => x.value === 'google / organic');
      const base = await this.daily(p, start, end, f), k = ai ? 0.012 : google ? 0.42 : 1;
      const tot = Object.fromEntries(Object.entries(base.tot).map(([a, v]) => [a, Math.round(v * k)]));
      if (ai && dim === 'sessionSource') { const r = rng(p + 'ai' + start); return AI.map(([key, w]) => { const s = Math.round(tot.s * w * (0.8 + r() * 0.4)); return { key, s, u: Math.round(s * 0.85), k: Math.round(s * 0.05), r: 0, e: Math.round(s * 0.7) }; }); }
      const r = rng(p + dim + start + end + JSON.stringify(f || {}));
      const split = (list, boost = () => 1) => list.map(([key, w]) => {
        const one = list.length === 1, s = one ? tot.s : Math.round(tot.s * w * (0.85 + r() * 0.3)), b = boost(key);
        const k = one ? tot.k : Math.round(tot.k / tot.s * s * b * (0.8 + r() * 0.4) || 0);
        return { key, s, u: Math.round(s * 0.8), k, r: Math.round(tot.r / (tot.k || 1) * k), e: Math.round(s * (0.5 + r() * 0.2)) };
      }).filter(x => x.s > 0).sort((a, b) => b.s - a.s);
      if (dim === 'sessionDefaultChannelGroup') return split(f?.channel ? CHANNELS.filter(c => c[0] === f.channel).map(c => [c[0], 1]) : CHANNELS, cvrBoost);
      if (dim === 'sessionSourceMedium') return split(SOURCES, k => k.includes('organic') ? 1.25 : k.includes('email') ? 1.6 : 1);
      if (dim === 'deviceCategory') return split(f?.device ? [[f.device, 1]] : DEVICES, k => k === 'desktop' ? 1.5 : 0.8);
      if (dim === 'countryId') return split(f?.country ? [[f.country.toUpperCase(), 1]] : COUNTRIES);
      if (dim === 'landingPage') return split(PAGES.map((pg, i) => [pg, 0.3 / (i + 1) ** 0.9]), k => k.startsWith('/blog') ? 0.4 : k.includes('price') || k.includes('services') ? 2 : 1);
      if (dim === 'pagePath') return split(PAGES.map((pg, i) => [pg, 0.6 / (i + 1) ** 0.8])).map(x => ({ ...x, t: Math.round(x.s * (20 + r() * 70)) }));
      if (dim === 'eventName') return EVENTS.map(([key, w, ke]) => { const s = Math.round(tot.s * w * (0.9 + r() * 0.2)); return { key, s, u: Math.round(s * 0.6), k: ke ? s : 0, r: 0 }; }).sort((a, b) => b.s - a.s);
      return [];
    },
    async total(p, start, end, f, extra = []) {
      const { tot } = await this.daily(p, start, end, f);
      const ai = extra.some(x => x.regex), k = ai ? 0.012 : 1;
      return Object.fromEntries(Object.entries(tot).map(([a, v]) => [a, Math.round(v * k * (ai && a === 'k' ? 1.8 : 1))]));
    },
    async monthly(p, start, end, f) {
      const out = new Map();
      for (const x of (await this.daily(p, start, end, f)).rows) {
        const ym = x.date.slice(0, 7).replace('-', ''), o = out.get(ym) || { ym, s: 0, u: 0, k: 0, r: 0, e: 0 };
        for (const m of ['s', 'u', 'k', 'r', 'e']) o[m] += x[m];
        out.set(ym, o);
      }
      return [...out.values()];
    },
    async streams(p) { return ['https://' + meta(p)[0] + '/']; },
    async gscSites() { return PROPS.map(m => 'sc-domain:' + m[0]); },
    async gsc(site, dims, start, end) {
      const host = site.replace('sc-domain:', ''), r = rng(site + dims + start + end);
      const days = range(start, end).length, base = (PROPS.find(m => m[0] === host) || PROPS[0])[2] * days * 0.4;
      const page = (pg, i) => ({ url: 'https://' + host + pg, c: Math.round(base * 0.3 / (i + 1) ** 0.9 * (0.85 + r() * 0.3)), pos: +(1.5 + i * 0.9 + r() * 3).toFixed(1) });
      const pages = PAGES.map(page).filter(x => !/cart|checkout|thank/.test(x.url));
      if (dims.length === 1) return pages.map(x => ({ keys: [x.url], c: x.c, i: Math.round(x.c * (12 + r() * 30)), p: x.pos }));
      const out = [];
      for (const x of pages) QUERIES.forEach((q, j) => { if (r() < 0.35) { const c = Math.round(x.c * 0.4 / (j + 1) * (0.5 + r())); out.push({ keys: [q, x.url], c, i: Math.round(c * (10 + r() * 40)), p: +(x.pos + r() * 4).toFixed(1) }); } });
      return out;
    },
    async realtime(p) { return Math.round(meta(p)[2] / 70 * (0.6 + Math.random() * 0.8)); },
  };
}
