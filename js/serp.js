// Google results and the pages behind them. Both go through the SERPdeck helper extension (extension/),
// because a web page may not download other sites, and Bright Data's API is not meant for calls from a page.

export class HelperError extends Error { constructor(m, code, url) { super(m); this.name = 'HelperError'; this.code = code; this.url = url || ''; } }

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
  if (!r.ok) throw new HelperError(r.error, r.code, r.url);
  return r.data;
}

// q: { q, gl, hl, device: 'desktop' | 'mobile', ai }
// web: Google's "Web" tab. Since autumn 2026 Google often swaps the ordinary results it gives to services such
// as Bright Data for wrong ones ("poisoned" results). The Web tab is not affected, so the list of sites comes
// from there, and only the blocks around it (questions, AI overview, maps) from the ordinary page.
export function googleUrl({ q, gl, hl, device, ai }, start = 0, web = false) {
  // Bright Data asks for q to come first.
  const p = new URLSearchParams({ q, gl, hl });
  if (start) p.set('start', start);
  if (web) p.set('udm', 14);
  const shown = `https://www.google.com/search?${p}`;
  p.set('brd_json', 1); p.set('brd_mobile', device === 'mobile' ? 1 : 0);
  if (ai && !web) p.set('brd_ai_overview', 2);
  return { shown, api: `https://www.google.com/search?${p}` };
}
export const searchPage = (key, zone, q, start, web) => call('serp', { key, zone, url: googleUrl(q, start, web).api, country: q.gl });
// Bright Data now and then fails on a request that works a moment later.
export async function retry(one, pause = 1500) {
  for (let n = 1; ; n++) {
    try { return await one(); }
    catch (e) { if (!['http', 'format', 'net', 'timeout'].includes(e.code) || n >= (e.code === 'timeout' ? 2 : 3)) throw e; }
    await new Promise(r => setTimeout(r, pause * n));
  }
}
export const fetchPage = (url, lang) => call('page', { url, lang });

const arr = v => Array.isArray(v) ? v : [];
const str = v => typeof v === 'string' ? v.trim() : '';
const web = u => /^https?:\/\//i.test(u || '') ? u : '';
// Google hides many result addresses behind google.com/goto links, which lead to the page when opened.
export const isGoto = u => /^https?:\/\/(www\.)?google\.[a-z.]+\/goto\?/i.test(u || '');
// The green line above a result: "https://site.ua › path". It names the site even when the link does not.
const crumb = s => /^https?:\/\/[^\s/]+\.[^\s/]+/i.test(str(s)) ? str(s).replace(/^https?:\/\/(www\.)?/i, '') : '';
const answer = x => str(x.answer) || arr(x.answers).map(a => str(a?.value?.text) || arr(a?.value?.items).filter(i => typeof i === 'string').join('; ')).filter(Boolean).join(' ');

// Bright Data's answer for one result page → only what the app uses. Field names differ a little
// between its two JSON formats, so both are read.
export function readSerp(j) {
  const ai = j.ai_overview;
  return {
    organic: arr(j.organic).map(x => ({ url: web(x.link), shown: crumb(x.display_link), title: str(x.title), desc: str(x.description), links: arr(x.extensions).filter(e => e?.type === 'site_link').length })).filter(x => x.url),
    paa: arr(j.people_also_ask).map(x => ({ q: str(x.question), a: answer(x).slice(0, 400), url: web(x.link || x.answer_link), shown: crumb(x.display_link || x.answer_display_link) })).filter(x => x.q),
    related: arr(j.related || j.related_searches).map(x => str(x?.text ?? x)).filter(Boolean),
    ai: ai ? { text: arr(ai.texts).map(x => str(x.snippet)).filter(Boolean).join('\n').slice(0, 2000), refs: arr(ai.references).map(x => ({ url: web(x.href), title: str(x.title) || str(x.source), shown: str(x.source) })).filter(x => x.url) } : null,
    ads: [...arr(j.top_ads), ...arr(j.bottom_ads)].map(x => ({ url: web(x.link), title: str(x.title) })).filter(x => x.title),
    local: arr(j.snack_pack).map(x => ({ name: str(x.name), rating: x.rating ?? null, reviews: x.reviews_cnt ?? null })).filter(x => x.name),
    videos: arr(j.videos).map(x => ({ url: web(x.link), title: str(x.title) })).filter(x => x.url),
  };
}

// Collects 10, 20 or 30 results. Every ten cost one request, and the blocks around them one more.
// Google sometimes gives fewer than ten on a page, so one more page is asked for when the list comes out short.
// getPage(start, web) asks for one page of results.
export async function runSearch(getPage, depth, onRequest = () => {}) {
  const one = async (start, web) => { const r = readSerp(await getPage(start, web)); onRequest(); return r; };
  const blocks = one(0, false).catch(e => ({ ...readSerp({}), noBlocks: e.message }));
  const seen = new Set(), organic = [];
  let cut = '';
  for (let start = 0; start <= depth && organic.length < depth; start += 10) {
    let r;
    try { r = await one(start, true); }
    // The first ten are already paid for: keep them if a later page fails.
    catch (e) { if (!start) { await blocks; throw e; } if (start < depth) cut = e.message; break; }
    const fresh = r.organic.filter(x => { const k = isGoto(x.url) ? x.shown + x.title : x.url.split('#')[0]; return !seen.has(k) && seen.add(k); });
    organic.push(...fresh.map(x => ({ ...x, from: start })));
    if (!fresh.length) break;
  }
  const b = await blocks;
  return { ...b, cut, organic: organic.slice(0, depth).map((x, i) => ({ ...x, pos: i + 1 })) };
}
