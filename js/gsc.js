// Google Search Console API client. The access token (about 1 h) is kept in
// localStorage so it survives reloads and new tabs.
// Runs in the browser with an OAuth access
// token from Google Identity Services; nothing goes through a server of ours.

const SCOPE = 'https://www.googleapis.com/auth/webmasters.readonly';
const WM = 'https://www.googleapis.com/webmasters/v3';
const INSPECT = 'https://searchconsole.googleapis.com/v1/urlInspection/index:inspect';
const TK = 'serpdeck:token';

export class AuthError extends Error { constructor(m = 'Google sign-in needed') { super(m); this.name = 'AuthError'; } }

let token = null, exp = 0;
try { const t = JSON.parse(localStorage.getItem(TK) || 'null'); if (t && t.exp > Date.now()) ({ token, exp } = { token: t.t, exp: t.exp }); } catch {}

export const hasToken = () => !!token && Date.now() < exp;
export const tokenLeft = () => token ? exp - Date.now() : -1;

function loadGIS() {
  return new Promise((res, rej) => {
    if (window.google?.accounts?.oauth2) return res();
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => res();
    s.onerror = () => rej(new Error('Could not load Google sign-in. Open SERPdeck from its own address (GitHub Pages or localhost).'));
    document.head.append(s);
  });
}

// Must be called from a click: Google opens a popup.
export async function signIn(clientId) {
  await loadGIS();
  return new Promise((res, rej) => {
    const client = google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPE,
      callback: r => {
        if (r.error) return rej(new Error(r.error_description || r.error));
        token = r.access_token;
        exp = Date.now() + (Number(r.expires_in || 3600) - 60) * 1000;
        try { localStorage.setItem(TK, JSON.stringify({ t: token, exp })); } catch {}
        res();
      },
      error_callback: e => rej(new Error(e?.type === 'popup_closed' ? 'Sign-in window was closed' : (e?.message || 'Google sign-in failed'))),
    });
    client.requestAccessToken({ prompt: '' });
  });
}

export function signOut() {
  try { if (token && window.google?.accounts?.oauth2) google.accounts.oauth2.revoke(token, () => {}); } catch {}
  token = null; exp = 0;
  try { localStorage.removeItem(TK); } catch {}
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function api(url, body, tries = 0) {
  if (!hasToken()) throw new AuthError();
  const r = await fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer ' + token, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (r.status === 401) { token = null; throw new AuthError('Google session expired'); }
  if ((r.status === 429 || r.status >= 500) && tries < 4) { await sleep(800 * 2 ** tries + Math.random() * 400); return api(url, body, tries + 1); }
  if (!r.ok) {
    const j = await r.json().catch(() => ({}));
    throw new Error(j.error?.message || `Search Console API error ${r.status}`);
  }
  return r.json();
}

// Text filters accept the same syntax as the search boxes: text, /regex/, and ! to exclude.
// Search Console regex is RE2 and case-sensitive, so (?i) is added.
export function textFilter(dimension, v) {
  v = String(v || '').trim();
  const neg = v[0] === '!';
  if (neg) v = v.slice(1).trim();
  const m = /^\/(.+)\/[a-z]*$/.exec(v);
  if (m) return { dimension, operator: neg ? 'excludingRegex' : 'includingRegex', expression: '(?i)' + m[1] };
  return { dimension, operator: neg ? 'notContains' : 'contains', expression: v };
}
// f: { type, country, device, page, query } from the filter bar. Empty fields mean no filter.
function withFilter(body, f = {}, extra = []) {
  const filters = [...extra];
  if (f.country) filters.push({ dimension: 'country', operator: 'equals', expression: f.country.toLowerCase() });
  if (f.device) filters.push({ dimension: 'device', operator: 'equals', expression: f.device });
  if (f.page) filters.push(textFilter('page', f.page));
  if (f.query) filters.push(textFilter('query', f.query));
  return { ...body, type: f.type || 'web', ...(filters.length ? { dimensionFilterGroups: [{ groupType: 'and', filters }] } : {}) };
}
const sa = (site, body) => api(`${WM}/sites/${encodeURIComponent(site)}/searchAnalytics/query`, body).then(j => j.rows || []);

export function gscProvider() {
  return {
    id: 'gsc',
    defaultTags: () => ({}),
    async listSites() {
      const j = await api(`${WM}/sites`);
      return (j.siteEntry || []).filter(s => s.permissionLevel !== 'siteUnverifiedUser')
        .sort((a, b) => a.siteUrl.localeCompare(b.siteUrl));
    },
    async daily(site, start, end, f) {
      const rows = await sa(site, withFilter({ startDate: start, endDate: end, dimensions: ['date'], rowLimit: 25000 }, f));
      return rows.map(r => ({ date: r.keys[0], c: r.clicks, i: r.impressions, p: r.position }));
    },
    async breakdown(site, dim, start, end, f, limit = 1000) {
      const rows = await sa(site, withFilter({ startDate: start, endDate: end, dimensions: [dim], rowLimit: limit }, f));
      return rows.map(r => ({ key: r.keys[0], c: r.clicks, i: r.impressions, ctr: r.ctr, p: r.position }));
    },
    // One query, day by day: for tracked queries.
    async queryDaily(site, q, start, end, f) {
      const rows = await sa(site, withFilter({ startDate: start, endDate: end, dimensions: ['date'], rowLimit: 1000 }, f, [{ dimension: 'query', operator: 'equals', expression: q }]));
      return rows.map(r => ({ date: r.keys[0], c: r.clicks, i: r.impressions, p: r.position }));
    },
    // Query and page together: for cannibalization, snippets and content gaps. Google sorts by clicks and
    // returns up to 25,000 rows a request, so queries without clicks come last and need a higher limit.
    async pairs(site, start, end, f, limit = 5000) {
      const rows = [], step = Math.min(limit, 25000);
      while (rows.length < limit) {
        const part = await sa(site, withFilter({ startDate: start, endDate: end, dimensions: ['query', 'page'], rowLimit: step, startRow: rows.length }, f));
        rows.push(...part);
        if (part.length < step) break;
      }
      return rows.map(r => ({ q: r.keys[0], page: r.keys[1], c: r.clicks, i: r.impressions, p: r.position }));
    },
    // AI Overviews and AI Mode (Google added this on 9 Dec 2026). No queries and no position here,
    // and a query filter is not allowed, so it is dropped.
    async aiDaily(site, start, end, f) {
      const rows = await sa(site, { ...withFilter({ startDate: start, endDate: end, dimensions: ['date'], rowLimit: 25000 }, { ...f, query: '' }), scope: 'generativeAi' });
      return rows.map(r => ({ date: r.keys[0], c: r.clicks, i: r.impressions }));
    },
    async aiBreakdown(site, dim, start, end, f, limit = 5000) {
      const rows = await sa(site, { ...withFilter({ startDate: start, endDate: end, dimensions: [dim], rowLimit: limit }, { ...f, query: '' }), scope: 'generativeAi' });
      return rows.map(r => ({ key: r.keys[0], c: r.clicks, i: r.impressions, ctr: r.ctr }));
    },
    sitemaps: site => api(`${WM}/sites/${encodeURIComponent(site)}/sitemaps`).then(j => j.sitemap || []),
    inspect: (site, url) => api(INSPECT, { inspectionUrl: url, siteUrl: site, languageCode: 'en-US' }),
  };
}
