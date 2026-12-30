// Two jobs, both only when the SERPdeck page asks:
//   serp   one Google search through the Bright Data API, with the key the page sends
//   page   download the HTML of one public web page, without cookies
// Nothing is stored here and nothing is sent anywhere else.
const MAX_BYTES = 4e6;
// Chrome stops a service worker when a response takes over 30 seconds, so give up a little earlier.
const TIMEOUT = 28000;

const fail = (code, error, extra) => ({ ok: false, code, error, ...extra });

// Addresses inside the user's own network are never opened.
function isPublic(url) {
  let u; try { u = new URL(url); } catch { return false; }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password) return false;
  const h = u.hostname.replace(/\.$/, '');
  if (h.startsWith('[') || !h.includes('.') || /\.(local|localhost|internal|lan|home|corp|intranet)$/i.test(h)) return false;
  const ip = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(h);
  if (!ip) return true;
  const a = +ip[1], b = +ip[2];
  return !(a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b < 128));
}

async function serp({ key, zone, url, country }) {
  if (!/^https:\/\/www\.google\.com\/search\?/.test(url || '')) return fail('bad', 'Not a Google search address');
  const r = await fetch('https://api.brightdata.com/request', {
    method: 'POST', credentials: 'omit', signal: AbortSignal.timeout(TIMEOUT),
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({ zone, url, format: 'raw', ...(country ? { country } : {}) }),
  });
  const text = await r.text();
  // Bright Data explains some failures only in headers.
  const why = r.headers.get('x-brd-error') || r.headers.get('x-brd-err-msg') || r.headers.get('x-luminati-error') || '';
  if (!r.ok) return fail(r.status === 401 || r.status === 403 ? 'key' : r.status === 402 || r.status === 429 ? 'quota' : 'http', why || text.slice(0, 300) || `Bright Data error ${r.status}`, { status: r.status });
  try { return { ok: true, data: JSON.parse(text) }; }
  catch { return fail('format', why || text.trim().slice(0, 300) || 'Bright Data returned an empty answer'); }
}

async function body(r) {
  const parts = [], reader = r.body?.getReader();
  let n = 0;
  if (reader) for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value); n += value.length;
    if (n > MAX_BYTES) { reader.cancel().catch(() => {}); break; }
  }
  return { bytes: new Uint8Array(await new Blob(parts).arrayBuffer()), cut: n > MAX_BYTES };
}
// Older sites still use windows-1251 and say so in the header or in a meta tag.
function decode(bytes, type) {
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 4096));
  const cs = /charset=["']?\s*([\w-]+)/i.exec(type)?.[1] || /<meta[^>]+charset=["']?\s*([\w-]+)/i.exec(head)?.[1] || 'utf-8';
  try { return new TextDecoder(cs).decode(bytes); } catch { return new TextDecoder().decode(bytes); }
}

async function page({ url, lang }) {
  if (!isPublic(url)) return fail('bad', 'This address cannot be opened');
  const t0 = Date.now();
  const r = await fetch(url, {
    credentials: 'omit', redirect: 'follow', signal: AbortSignal.timeout(TIMEOUT),
    headers: { Accept: 'text/html,application/xhtml+xml', ...(lang ? { 'Accept-Language': lang } : {}) },
  });
  if (!isPublic(r.url)) return fail('bad', 'The page redirects to an address that cannot be opened');
  const type = r.headers.get('content-type') || '', info = { status: r.status, url: r.url };
  if (!r.ok) { r.body?.cancel().catch(() => {}); return fail('http', `HTTP ${r.status}`, info); }
  if (type && !/html|xml/i.test(type)) { r.body?.cancel().catch(() => {}); return fail('type', type.split(';')[0], info); }
  const { bytes, cut } = await body(r);
  return { ok: true, data: { ...info, html: decode(bytes, type), bytes: bytes.length, cut, robots: r.headers.get('x-robots-tag') || '', ms: Date.now() - t0 } };
}

const OPS = { serp, page };
chrome.runtime.onMessage.addListener((m, sender, reply) => {
  const op = Object.hasOwn(OPS, m?.op) && OPS[m.op];
  if (sender.id !== chrome.runtime.id || !op) return;
  op(m.args || {}).catch(e => fail(e.name === 'TimeoutError' ? 'timeout' : 'net', e.name === 'TimeoutError' ? 'No answer in 28 seconds' : String(e.message || e))).then(reply);
  return true;
});
