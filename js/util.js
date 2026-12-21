// Small helpers shared by every module.

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const nf = new Intl.NumberFormat('en-US');
const cf = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });

export const fmt = {
  int: n => nf.format(Math.round(n || 0)),
  compact: n => Math.abs(n) >= 100000 ? cf.format(n) : nf.format(Math.round(n || 0)),
  ctr: n => (n * 100).toFixed(n < 0.1 ? 2 : 1) + '%',
  pos: n => (n ? n.toFixed(1) : '—'),
};

// Dates are local ISO strings (YYYY-MM-DD); they compare correctly as strings.
export function iso(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function parse(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
export function addDays(s, n) { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); }
export const today = () => iso(new Date());
export function range(a, b) { const out = []; for (let d = a; d <= b; d = addDays(d, 1)) out.push(d); return out; }
let LOC = 'en-GB';
export const setLocale = l => { LOC = l; };
export const getLocale = () => LOC;
export function shortDate(s) { return parse(s).toLocaleDateString(LOC, { day: 'numeric', month: 'short' }); }
export function longDate(s) { return parse(s).toLocaleDateString(LOC, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }); }

export const siteLabel = u => u.replace(/^sc-domain:/, '').replace(/^https?:\/\//, '').replace(/\/$/, '');
export const slug = u => siteLabel(u).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const hostOf = u => siteLabel(u).split('/')[0];

// Relative change; null means "new" (nothing before).
export function change(cur, prev) { if (!prev) return cur ? null : 0; return (cur - prev) / prev; }

export function debounce(fn, ms = 150) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

// Run fn over items with at most n in flight. Errors are passed to onError.
export async function pool(items, n, fn, onStep, onError) {
  let i = 0, done = 0;
  const run = async () => {
    while (i < items.length) {
      const k = i++;
      try { await fn(items[k], k); } catch (e) { onError ? onError(e, items[k]) : console.warn(e); }
      onStep?.(++done, items.length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, run));
}

export function toCSV(rows) {
  if (!rows.length) return '';
  const cols = Object.keys(rows[0]);
  const q = v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  return [cols.join(','), ...rows.map(r => cols.map(c => q(r[c])).join(','))].join('\n');
}

export function download(name, text) {
  try {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
    a.download = name; document.body.append(a); a.click(); a.remove();
    return true;
  } catch { return false; }
}

export function hue(str) { let h = 0; for (const c of String(str)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; }
