// Page speed from two public Google APIs, called straight from the browser with an API key:
//   Chrome UX Report (CrUX): what real Chrome users got over the last 28 days (Core Web Vitals).
//   PageSpeed Insights: a Lighthouse test of one page, run on Google's servers.
// Neither takes the Search Console token, and without a key Google allows no requests at all.

const CRUX = 'https://chromeuxreport.googleapis.com/v1/records:queryRecord';
const PSI = 'https://www.googleapis.com/pagespeedonline/v5/runPagespeed';

// The key itself is the problem (wrong, blocked for this address, API not enabled): retrying other pages is pointless.
export class KeyError extends Error { constructor(m) { super(m); this.name = 'KeyError'; } }
export class QuotaError extends Error { constructor(m) { super(m); this.name = 'QuotaError'; } }

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function fail(r) {
  const j = await r.json().catch(() => ({})), m = j.error?.message || `Google API error ${r.status}`;
  if (r.status === 401 || r.status === 403 || (r.status === 400 && /api key/i.test(m))) throw new KeyError(m);
  if (r.status === 429) throw new QuotaError(m);
  throw new Error(m);
}

// CrUX allows 150 requests a minute per Google Cloud project, so requests start at least 420 ms apart.
let nextAt = 0;
async function slot() {
  const at = Math.max(Date.now(), nextAt);
  nextAt = at + 420;
  await sleep(at - Date.now());
}

// target: { url } or { origin }. form: PHONE or DESKTOP.
// Resolves to { lcp, inp, cls, fcp, ttfb } at the 75th percentile, or null when Chrome has too few visits.
export async function crux(key, target, form, tries = 0) {
  await slot();
  const r = await fetch(`${CRUX}?key=${encodeURIComponent(key)}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...target, formFactor: form, metrics: ['largest_contentful_paint', 'interaction_to_next_paint', 'cumulative_layout_shift', 'first_contentful_paint', 'experimental_time_to_first_byte'] }),
  });
  if (r.status === 404) return null;
  if ((r.status === 429 || r.status >= 500) && tries < 3) { await sleep(5000 * 2 ** tries); return crux(key, target, form, tries + 1); }
  if (!r.ok) return fail(r);
  const m = (await r.json()).record?.metrics || {};
  // CLS comes as a string, the rest as numbers.
  const p75 = k => { const v = m[k]?.percentiles?.p75; return v == null ? null : Number(v); };
  return { lcp: p75('largest_contentful_paint'), inp: p75('interaction_to_next_paint'), cls: p75('cumulative_layout_shift'), fcp: p75('first_contentful_paint'), ttfb: p75('experimental_time_to_first_byte') };
}

// One Lighthouse run, usually 10 to 40 seconds.
export async function lighthouse(key, url, form, locale) {
  const q = new URLSearchParams({ url, strategy: form === 'DESKTOP' ? 'desktop' : 'mobile', category: 'performance', locale, key });
  const r = await fetch(`${PSI}?${q}`);
  if (!r.ok) return fail(r);
  return readLighthouse((await r.json()).lighthouseResult);
}

export function readLighthouse(lh) {
  const err = lh?.runtimeError;
  if (err?.code && err.code !== 'NO_ERROR') throw new Error(err.message || err.code);
  const score = lh?.categories?.performance?.score;
  if (score == null) throw new Error('Lighthouse returned no score');
  const a = lh.audits || {}, num = k => a[k]?.numericValue ?? null;
  // Audits estimate their gain per metric. The largest one ranks the audit, because gains overlap.
  const fixes = Object.values(a).map(x => {
    const s = x.metricSavings || {};
    return { title: x.title, ms: Math.round(Math.max(0, x.details?.overallSavingsMs || 0, s.LCP || 0, s.FCP || 0, s.TBT || 0, s.INP || 0)), cls: s.CLS || 0, kb: Math.round((x.details?.overallSavingsBytes || 0) / 1024), ok: x.score == null || x.score >= 0.9 };
  }).filter(x => !x.ok && (x.ms >= 50 || x.cls >= 0.01 || x.kb >= 20))
    .sort((x, y) => (y.ms + y.cls * 5000) - (x.ms + x.cls * 5000) || y.kb - x.kb).slice(0, 6).map(({ ok, ...x }) => x);
  return { score: Math.round(score * 100), fcp: num('first-contentful-paint'), lcp: num('largest-contentful-paint'), tbt: num('total-blocking-time'), cls: num('cumulative-layout-shift'), si: num('speed-index'), fixes, at: Date.now() };
}

// Google's limits: up to the first number is good, above the second is poor.
export const LIMITS = { lcp: [2500, 4000], inp: [200, 500], cls: [0.1, 0.25], fcp: [1800, 3000], ttfb: [800, 1800] };
export const rate = (k, v) => v == null ? '' : v <= LIMITS[k][0] ? 'good' : v <= LIMITS[k][1] ? 'ni' : 'poor';
// Core Web Vitals pass when LCP, INP and CLS are all good. INP may be missing on pages with few interactions.
export function verdict(m) {
  if (!m || m.lcp == null || m.cls == null) return 'none';
  const r = ['lcp', 'inp', 'cls'].map(k => rate(k, m[k]));
  return r.includes('poor') ? 'poor' : r.includes('ni') ? 'ni' : 'good';
}
