// Google Analytics 4 client. Runs in the browser with an OAuth access token from
// Google Identity Services; nothing goes through a server of ours.
// Admin API lists accounts and properties, Data API runs reports.

const SCOPE = 'https://www.googleapis.com/auth/analytics.readonly';
// Search Console is asked for only when someone opens the SEO tab.
export const GSC_SCOPE = 'https://www.googleapis.com/auth/webmasters.readonly';
const WM = 'https://www.googleapis.com/webmasters/v3';
const ADMIN = 'https://analyticsadmin.googleapis.com/v1beta';
const DATA = 'https://analyticsdata.googleapis.com/v1beta';
const TK = 'pulsedeck:token';

export class AuthError extends Error { constructor(m = 'Google sign-in needed') { super(m); this.name = 'AuthError'; } }

let token = null, exp = 0, scopes = '';
// Also picks up a sign-in made in another tab: SERPdeck's site page and report use this module too.
function readToken() {
  try { const t = JSON.parse(localStorage.getItem(TK) || 'null'); if (t && t.exp > Date.now()) ({ token, exp, scopes } = { token: t.t, exp: t.exp, scopes: t.s || '' }); } catch {}
}
readToken();
// Google refused this token: forget the stored copy as well, unless another tab has renewed it.
function dropToken() {
  try { if (JSON.parse(localStorage.getItem(TK) || 'null')?.t === token) localStorage.removeItem(TK); } catch {}
  token = null;
}

export const hasToken = () => { if (!token || Date.now() >= exp) readToken(); return !!token && Date.now() < exp; };
export const hasScope = sc => hasToken() && scopes.split(' ').includes(sc);

function loadGIS() {
  return new Promise((res, rej) => {
    if (window.google?.accounts?.oauth2) return res();
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => res();
    s.onerror = () => rej(new Error('Could not load Google sign-in. Open Pulsedeck from its own address (GitHub Pages or localhost).'));
    document.head.append(s);
  });
}

// Must be called from a click: Google opens a popup.
export async function signIn(clientId, extra = []) {
  await loadGIS();
  const want = [SCOPE, ...extra];
  return new Promise((res, rej) => {
    const client = google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: want.join(' '),
      include_granted_scopes: true,
      callback: r => {
        if (r.error) return rej(new Error(r.error_description || r.error));
        if (!google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE)) return rej(new Error('Analytics access was not granted. Tick the box on the Google screen.'));
        if (extra.length && !google.accounts.oauth2.hasGrantedAllScopes(r, ...extra)) return rej(new Error('Search Console access was not granted. Tick the box on the Google screen.'));
        token = r.access_token;
        exp = Date.now() + (Number(r.expires_in || 3600) - 60) * 1000;
        scopes = r.scope || want.join(' ');
        try { localStorage.setItem(TK, JSON.stringify({ t: token, exp, s: scopes })); } catch {}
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

// Search Console: Pulsedeck's own token if it has the scope, otherwise SERPdeck's,
// which lives in the same browser storage when both apps run on one site.
function gscTok() {
  if (hasScope(GSC_SCOPE)) return token;
  try { const t = JSON.parse(localStorage.getItem('serpdeck:token') || 'null'); if (t && t.exp > Date.now()) return t.t; } catch {}
  return null;
}
export const hasGSC = () => !!gscTok();
export class GscAuthError extends Error { constructor() { super('Search Console is not connected'); this.name = 'GscAuthError'; } }

async function api(url, body, tries = 0, gsc = false) {
  const tok = gsc ? gscTok() : (hasToken() ? token : null);
  if (!tok) throw gsc ? new GscAuthError() : new AuthError();
  const r = await fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer ' + tok, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (r.status === 401) { if (gsc) throw new GscAuthError(); if (tok === token) dropToken(); throw new AuthError('Google session expired'); }
  if ((r.status === 429 || r.status >= 500) && tries < 4) { await sleep(1000 * 2 ** tries + Math.random() * 500); return api(url, body, tries + 1, gsc); }
  if (!r.ok) {
    const j = await r.json().catch(() => ({}));
    throw new Error(j.error?.message || `Google Analytics API error ${r.status}`);
  }
  return r.json();
}

// Metrics every report asks for, in this order. engagedSessions gives the engagement rate.
export const METRICS = ['sessions', 'totalUsers', 'keyEvents', 'totalRevenue', 'engagedSessions'];
const KEYS = ['s', 'u', 'k', 'r', 'e'];
const row = (mv, keys = KEYS) => Object.fromEntries(keys.map((k, i) => [k, Number(mv?.[i]?.value || 0)]));

// Traffic from AI assistants, by session source.
export const AI_RE = '(chatgpt|openai|perplexity|gemini\\.google|bard\\.google|copilot|claude\\.ai|deepseek|you\\.com|phind|meta\\.ai|grok|mistral|poe\\.com)';

// f: { channel, device, country } from the filter bar. Empty fields mean no filter.
// extra: more conditions, [{ field, regex }] or [{ field, value }].
function filterOf(f = {}, extra = []) {
  const ex = [];
  for (const x of extra) ex.push({ filter: { fieldName: x.field, stringFilter: x.regex ? { value: x.regex, matchType: 'PARTIAL_REGEXP', caseSensitive: false } : { value: x.value, matchType: 'EXACT' } } });
  const eq = (fieldName, value) => ex.push({ filter: { fieldName, stringFilter: { value, matchType: 'EXACT' } } });
  if (f.channel) eq('sessionDefaultChannelGroup', f.channel);
  if (f.device) eq('deviceCategory', f.device);
  if (f.country) eq('countryId', f.country.toUpperCase());
  return ex.length ? { dimensionFilter: { andGroup: { expressions: ex } } } : {};
}
const ymd = s => `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
const report = (prop, body) => api(`${DATA}/${prop}:runReport`, body);

export function gaProvider() {
  return {
    id: 'ga',
    async listProps() {
      const out = [];
      let page = '';
      do {
        const j = await api(`${ADMIN}/accountSummaries?pageSize=200${page ? '&pageToken=' + encodeURIComponent(page) : ''}`);
        for (const a of j.accountSummaries || []) for (const p of a.propertySummaries || [])
          out.push({ id: p.property, name: p.displayName, account: a.displayName });
        page = j.nextPageToken || '';
      } while (page);
      return out.sort((a, b) => a.name.localeCompare(b.name));
    },
    // Daily rows plus period totals (totals count each user once, which a sum of days does not).
    async daily(prop, start, end, f) {
      const j = await report(prop, {
        dateRanges: [{ startDate: start, endDate: end }], dimensions: [{ name: 'date' }],
        metrics: METRICS.map(name => ({ name })), metricAggregations: ['TOTAL'], limit: 100000, keepEmptyRows: true, ...filterOf(f),
      });
      return {
        rows: (j.rows || []).map(r => ({ date: ymd(r.dimensionValues[0].value), ...row(r.metricValues) })),
        tot: row(j.totals?.[0]?.metricValues),
        cur: j.metadata?.currencyCode || '',
      };
    },
    async breakdown(prop, dim, start, end, f, limit = 1000, extra = []) {
      const ev = dim === 'eventName';
      const names = ev ? ['eventCount', 'totalUsers', 'keyEvents', 'eventValue'] : dim === 'pagePath' ? ['screenPageViews', 'totalUsers', 'keyEvents', 'totalRevenue', 'userEngagementDuration'] : METRICS;
      const j = await report(prop, {
        dateRanges: [{ startDate: start, endDate: end }], dimensions: [{ name: dim }],
        metrics: names.map(name => ({ name })), orderBys: [{ metric: { metricName: names[0] }, desc: true }], limit, ...filterOf(f, extra),
      });
      const keys = ev ? ['s', 'u', 'k', 'r'] : dim === 'pagePath' ? ['s', 'u', 'k', 'r', 't'] : KEYS;
      return (j.rows || []).map(r => ({ key: r.dimensionValues[0].value, ...row(r.metricValues, keys) }));
    },
    // Totals only, for one slice of traffic (AI assistants, month to date).
    async total(prop, start, end, f, extra = []) {
      const j = await report(prop, { dateRanges: [{ startDate: start, endDate: end }], metrics: METRICS.map(name => ({ name })), ...filterOf(f, extra) });
      return row(j.rows?.[0]?.metricValues);
    },
    // Months, for seasonality.
    async monthly(prop, start, end, f, extra = []) {
      const j = await report(prop, { dateRanges: [{ startDate: start, endDate: end }], dimensions: [{ name: 'yearMonth' }], metrics: METRICS.map(name => ({ name })), limit: 100, ...filterOf(f, extra) });
      return (j.rows || []).map(r => ({ ym: r.dimensionValues[0].value, ...row(r.metricValues) }));
    },
    // The website address of the property, from its web data streams.
    async streams(prop) {
      const j = await api(`${ADMIN}/${prop}/dataStreams?pageSize=50`);
      return (j.dataStreams || []).map(d => d.webStreamData?.defaultUri).filter(Boolean);
    },
    // Search Console, for the SEO tab.
    async gscSites() {
      const j = await api(`${WM}/sites`, null, 0, true);
      return (j.siteEntry || []).filter(x => x.permissionLevel !== 'siteUnverifiedUser').map(x => x.siteUrl);
    },
    async gsc(site, dims, start, end, limit = 5000) {
      const j = await api(`${WM}/sites/${encodeURIComponent(site)}/searchAnalytics/query`, { startDate: start, endDate: end, dimensions: dims, rowLimit: limit, type: 'web' }, 0, true);
      return (j.rows || []).map(r => ({ keys: r.keys, c: r.clicks, i: r.impressions, p: r.position }));
    },
    // Users active in the last 30 minutes.
    async realtime(prop) {
      const j = await api(`${DATA}/${prop}:runRealtimeReport`, { metrics: [{ name: 'activeUsers' }] });
      return Number(j.rows?.[0]?.metricValues?.[0]?.value || 0);
    },
  };
}
