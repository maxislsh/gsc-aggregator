// Google results and the pages behind them. Both go through the SERPdeck helper extension (extension/),
// because a web page may not download other sites, and Bright Data's API is not meant for calls from a page.

export class HelperError extends Error { constructor(m, code) { super(m); this.name = 'HelperError'; this.code = code; } }

let seq = 0;
const waiting = new Map();
export const helper = { version: '' };
if (typeof window !== 'undefined') window.addEventListener('message', e => {
  const m = e.data;
  if (e.source !== window || m?.serpdeckHelper !== 'answer') return;
  helper.version = m.version || '';
  const w = waiting.get(m.id);
  if (w) { waiting.delete(m.id); clearTimeout(w.timer); w.res(m); }
});
function ask(op, args, ms = 40000) {
  return new Promise(res => {
    const id = 'sd' + ++seq;
    waiting.set(id, { res, timer: setTimeout(() => { waiting.delete(id); res({ ok: false, code: 'silent', error: 'The extension does not answer' }); }, ms) });
    window.postMessage({ serpdeckHelper: 'ask', id, op, args }, location.origin);
  });
}
// The extension answers at once; silence means it is not installed (or the page was open before it was).
export const ping = async () => (await ask('ping', null, 400)).ok;
async function call(op, args) {
  const r = await ask(op, args);
  if (!r.ok) throw new HelperError(r.error, r.code);
  return r.data;
}

// q: { q, gl, hl, device: 'desktop' | 'mobile', ai }
export function googleUrl({ q, gl, hl, device, ai }, start = 0) {
  // Bright Data asks for q to come first.
  const p = new URLSearchParams({ q, gl, hl });
  if (start) p.set('start', start);
  const shown = `https://www.google.com/search?${p}`;
  p.set('brd_json', 1); p.set('brd_mobile', device === 'mobile' ? 1 : 0);
  if (ai && !start) p.set('brd_ai_overview', 2);
  return { shown, api: `https://www.google.com/search?${p}` };
}
export const searchPage = (key, zone, q, start) => call('serp', { key, zone, url: googleUrl(q, start).api, country: q.gl });
export const fetchPage = (url, lang) => call('page', { url, lang });

const arr = v => Array.isArray(v) ? v : [];
const str = v => typeof v === 'string' ? v.trim() : '';
const web = u => /^https?:\/\//i.test(u || '') ? u : '';
const answer = x => str(x.answer) || arr(x.answers).map(a => str(a?.value?.text) || arr(a?.value?.items).filter(i => typeof i === 'string').join('; ')).filter(Boolean).join(' ');

// Bright Data's answer for one result page → only what the app uses. Field names differ a little
// between its two JSON formats, so both are read.
export function readSerp(j) {
  const ai = j.ai_overview;
  return {
    organic: arr(j.organic).map(x => ({ url: web(x.link), title: str(x.title), desc: str(x.description), links: arr(x.extensions).filter(e => e?.type === 'site_link').length })).filter(x => x.url),
    paa: arr(j.people_also_ask).map(x => ({ q: str(x.question), a: answer(x).slice(0, 400), url: web(x.link || x.answer_link) })).filter(x => x.q),
    related: arr(j.related || j.related_searches).map(x => str(x?.text ?? x)).filter(Boolean),
    ai: ai ? { text: arr(ai.texts).map(x => str(x.snippet)).filter(Boolean).join('\n').slice(0, 2000), refs: arr(ai.references).map(x => ({ url: web(x.href), title: str(x.title) || str(x.source) })).filter(x => x.url) } : null,
    ads: [...arr(j.top_ads), ...arr(j.bottom_ads)].map(x => ({ url: web(x.link), title: str(x.title) })).filter(x => x.title),
    local: arr(j.snack_pack).map(x => ({ name: str(x.name), rating: x.rating ?? null, reviews: x.reviews_cnt ?? null })).filter(x => x.name),
    videos: arr(j.videos).map(x => ({ url: web(x.link), title: str(x.title) })).filter(x => x.url),
  };
}

// Collects 10, 20 or 30 results. Every ten cost one request.
export async function runSearch(getPage, depth, onRequest = () => {}) {
  let out = null, asked = 0;
  const seen = new Set(), organic = [];
  for (let start = 0; start < depth; start += 10) {
    let r;
    try { r = readSerp(await getPage(start)); }
    // The first ten are already paid for: keep them if a later page fails.
    catch (e) { if (!out) throw e; out.cut = e.message; break; }
    onRequest(); asked++;
    out ||= r;
    const fresh = r.organic.filter(x => { const k = x.url.split('#')[0]; return !seen.has(k) && seen.add(k); });
    organic.push(...fresh);
    if (!fresh.length) break;
  }
  return { ...out, organic: organic.slice(0, depth).map((x, i) => ({ ...x, pos: i + 1 })), asked };
}
