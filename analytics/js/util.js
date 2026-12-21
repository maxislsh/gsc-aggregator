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

// The byte order mark lets Excel read Cyrillic in CSV correctly.
export function download(name, data, type = 'text/csv;charset=utf-8') {
  try {
    const a = document.createElement('a');
    const body = typeof data === 'string' && type.startsWith('text/csv') ? '\ufeff' + data : data;
    a.href = URL.createObjectURL(new Blob([body], { type }));
    a.download = name; document.body.append(a); a.click(); a.remove();
    return true;
  } catch { return false; }
}

export function hue(str) { let h = 0; for (const c of String(str)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; }

// Text matcher used by every search box and by the demo data:
//   plain text   contains, case-insensitive
//   /regex/      regular expression, case-insensitive
//   !text, !/re/ the opposite
export function matcher(q) {
  q = String(q || '').trim();
  if (!q) return () => true;
  const neg = q[0] === '!';
  if (neg) q = q.slice(1).trim();
  let test;
  const m = /^\/(.+)\/[a-z]*$/.exec(q);
  if (m) { try { const re = new RegExp(m[1], 'i'); test = s => re.test(s); } catch { test = () => false; } }
  else { const low = q.toLowerCase(); test = s => s.toLowerCase().includes(low); }
  return neg ? s => !test(String(s)) : s => test(String(s));
}
export const isRegexQ = q => /^!?\s*\/.+\/[a-z]*$/.test(String(q || '').trim());
export function regexError(q) {
  const m = /^!?\s*\/(.+)\/[a-z]*$/.exec(String(q || '').trim());
  if (!m) return '';
  try { new RegExp(m[1]); return ''; } catch (e) { return e.message; }
}

// ---------- Excel (.xlsx) without a library ----------
// A workbook is a zip of a few XML files. Stored without compression, which Excel accepts.
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b) { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function zip(files) {
  const enc = new TextEncoder(), parts = [], dir = [];
  let off = 0;
  for (const [name, text] of files) {
    const nm = enc.encode(name), data = enc.encode(text), crc = crc32(data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true);
    h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, nm.length, true);
    parts.push(new Uint8Array(h.buffer), nm, data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true);
    c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, nm.length, true); c.setUint32(42, off, true);
    dir.push(new Uint8Array(c.buffer), nm);
    off += 30 + nm.length + data.length;
  }
  const size = dir.reduce((a, b) => a + b.length, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...dir, new Uint8Array(e.buffer)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
const xe = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
const colName = i => { let s = ''; for (i++; i; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };
export function toXLSX(rows, sheet = 'Data') {
  const cols = rows.length ? Object.keys(rows[0]) : [];
  const cell = (v, r, c, head) => {
    const ref = colName(c) + (r + 1);
    if (!head && v !== '' && v != null && typeof v !== 'boolean' && /^-?\d+(\.\d+)?$/.test(String(v)) && String(v).length < 16) return `<c r="${ref}"><v>${v}</v></c>`;
    return `<c r="${ref}" t="inlineStr"${head ? ' s="1"' : ''}><is><t xml:space="preserve">${xe(v ?? '')}</t></is></c>`;
  };
  const data = [cols, ...rows.map(r => cols.map(c => r[c]))].map((row, r) => `<row r="${r + 1}">${row.map((v, c) => cell(v, r, c, r === 0)).join('')}</row>`).join('');
  const widths = cols.map((c, i) => Math.min(60, Math.max(8, c.length, ...rows.slice(0, 200).map(r => String(r[c] ?? '').length)) + 2));
  const name = xe(String(sheet).replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'Data');
  return zip([
    ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${name}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'],
    ['xl/styles.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'],
    ['xl/worksheets/sheet1.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>${cols.length ? `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` : ''}<sheetData>${data}</sheetData>${rows.length ? `<autoFilter ref="A1:${colName(cols.length - 1)}${rows.length + 1}"/>` : ''}</worksheet>`],
  ]);
}
