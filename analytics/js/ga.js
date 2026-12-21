// Google Analytics 4 client. Runs in the browser with an OAuth access token from
// Google Identity Services; nothing goes through a server of ours.
// Admin API lists accounts and properties, Data API runs reports.

const SCOPE = 'https://www.googleapis.com/auth/analytics.readonly';
const ADMIN = 'https://analyticsadmin.googleapis.com/v1beta';
const DATA = 'https://analyticsdata.googleapis.com/v1beta';
const TK = 'pulsedeck:token';

export class AuthError extends Error { constructor(m = 'Google sign-in needed') { super(m); this.name = 'AuthError'; } }

let token = null, exp = 0;
try { const t = JSON.parse(localStorage.getItem(TK) || 'null'); if (t && t.exp > Date.now()) ({ token, exp } = { token: t.t, exp: t.exp }); } catch {}

export const hasToken = () => !!token && Date.now() < exp;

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
export async function signIn(clientId) {
  await loadGIS();
  return new Promise((res, rej) => {
    const client = google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPE,
      callback: r => {
        if (r.error) return rej(new Error(r.error_description || r.error));
        if (!google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE)) return rej(new Error('Analytics access was not granted. Tick the box on the Google screen.'));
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
  if ((r.status === 429 || r.status >= 500) && tries < 4) { await sleep(1000 * 2 ** tries + Math.random() * 500); return api(url, body, tries + 1); }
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

// f: { channel, device, country } from the filter bar. Empty fields mean no filter.
function filterOf(f = {}) {
  const ex = [];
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
    async breakdown(prop, dim, start, end, f, limit = 1000) {
      const ev = dim === 'eventName';
      const names = ev ? ['eventCount', 'totalUsers', 'keyEvents', 'eventValue'] : dim === 'pagePath' ? ['screenPageViews', 'totalUsers', 'keyEvents', 'totalRevenue', 'userEngagementDuration'] : METRICS;
      const j = await report(prop, {
        dateRanges: [{ startDate: start, endDate: end }], dimensions: [{ name: dim }],
        metrics: names.map(name => ({ name })), orderBys: [{ metric: { metricName: names[0] }, desc: true }], limit, ...filterOf(f),
      });
      const keys = ev ? ['s', 'u', 'k', 'r'] : dim === 'pagePath' ? ['s', 'u', 'k', 'r', 't'] : KEYS;
      return (j.rows || []).map(r => ({ key: r.dimensionValues[0].value, ...row(r.metricValues, keys) }));
    },
    // Users active in the last 30 minutes.
    async realtime(prop) {
      const j = await api(`${DATA}/${prop}:runRealtimeReport`, { metrics: [{ name: 'activeUsers' }] });
      return Number(j.rows?.[0]?.metricValues?.[0]?.value || 0);
    },
  };
}
