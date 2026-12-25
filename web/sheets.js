// Termite Spreadsheet (under Word): an Excel-style workbook editor.
// Formulas (150+ functions), formatting, number formats in any currency and locale, merge, borders, fill series,
// sort, filter, conditional formatting, drop-down lists, freeze panes, charts, find and replace, several sheets,
// and Excel (.xlsx), CSV, OpenDocument (.ods) and PDF in and out. Kept on this device and saved as you go.
import { parse, evaluate, shiftFormula, literal, isErr, colName, colIndex, addr, parseAddr, parseRange, fromSerial, toSerial, FUNCTIONS } from './kiosk/formula.js';

const T = window.termite, $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const status = (m, ms) => T.status(m, ms);
const loaded = {};
const lib = n => loaded[n] ||= new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'lib/' + n + '.js'; s.onload = res; s.onerror = () => rej(new Error('Could not load ' + n)); document.head.append(s); });
const LOCALE = navigator.language || 'en-US';
const DEC = (1.5).toLocaleString(LOCALE).includes(',') ? ',' : '.';
const REGION_CUR = { US: 'USD', CA: 'CAD', MX: 'MXN', BR: 'BRL', AR: 'ARS', CL: 'CLP', CO: 'COP', PE: 'PEN', GB: 'GBP', IE: 'EUR', FR: 'EUR', DE: 'EUR', ES: 'EUR', IT: 'EUR', PT: 'EUR', NL: 'EUR', BE: 'EUR', AT: 'EUR', FI: 'EUR', GR: 'EUR', CH: 'CHF', SE: 'SEK', NO: 'NOK', DK: 'DKK', PL: 'PLN', CZ: 'CZK', HU: 'HUF', RO: 'RON', TR: 'TRY', RU: 'RUB', UA: 'UAH', IL: 'ILS', SA: 'SAR', AE: 'AED', EG: 'EGP', NG: 'NGN', GH: 'GHS', KE: 'KES', ZA: 'ZAR', TZ: 'TZS', UG: 'UGX', ET: 'ETB', MA: 'MAD', IN: 'INR', PK: 'PKR', BD: 'BDT', LK: 'LKR', NP: 'NPR', CN: 'CNY', HK: 'HKD', TW: 'TWD', JP: 'JPY', KR: 'KRW', SG: 'SGD', MY: 'MYR', ID: 'IDR', TH: 'THB', VN: 'VND', PH: 'PHP', AU: 'AUD', NZ: 'NZD', FJ: 'FJD', BB: 'BBD', JM: 'JMD', TT: 'TTD', BS: 'BSD', BZ: 'BZD', GY: 'GYD', HT: 'HTG', DO: 'DOP', LC: 'XCD', VC: 'XCD', GD: 'XCD', AG: 'XCD', DM: 'XCD', KN: 'XCD', SR: 'SRD', CW: 'ANG', AW: 'AWG', KY: 'KYD', BM: 'BMD' };
const DEFAULT_CUR = REGION_CUR[(LOCALE.split('-')[1] || '').toUpperCase()] || 'USD';
const CURRENCIES = (() => { try { return Intl.supportedValuesOf('currency'); } catch (e) { return [...new Set(Object.values(REGION_CUR))].sort(); } })();
const DW = 96, DH = 24, HW = 46;
const SYM = { '$': 'USD', 'US$': 'USD', '€': 'EUR', '£': 'GBP', '¥': 'JPY', '₹': 'INR', '₦': 'NGN', '₱': 'PHP', '₩': 'KRW', '₫': 'VND', '₺': 'TRY', '₽': 'RUB', '₴': 'UAH', '₪': 'ILS', '฿': 'THB', '₵': 'GHS', 'R': 'ZAR', 'R$': 'BRL', 'C$': 'CAD', 'CA$': 'CAD', 'A$': 'AUD', 'AU$': 'AUD', 'NZ$': 'NZD', 'HK$': 'HKD', 'S$': 'SGD', 'Bds$': 'BBD', 'BDS$': 'BBD', 'BB$': 'BBD', 'J$': 'JMD', 'TT$': 'TTD', 'EC$': 'XCD', 'KSh': 'KES', 'Rp': 'IDR', 'RM': 'MYR', 'zł': 'PLN', 'Kč': 'CZK', 'kr': 'SEK', 'Fr': 'CHF', 'CHF': 'CHF', 'Ksh': 'KES' };
const curFrom = t => { const m = /([A-Z]{3})\b/.exec(t); if (m && CURRENCIES.includes(m[1])) return m[1]; const sym = (t.replace(/[\d.,\s()+-]/g, '').trim()); if (!sym) return DEFAULT_CUR; try { if (new Intl.NumberFormat('en', { style: 'currency', currency: DEFAULT_CUR, currencyDisplay: 'narrowSymbol' }).formatToParts(1).find(p => p.type === 'currency').value === sym) return DEFAULT_CUR; } catch (e) {} return SYM[sym] || DEFAULT_CUR; };

/* ---------- workbook ---------- */
const blankSheet = name => ({ name, cells: {}, colW: {}, rowH: {}, merges: [], freeze: { r: 0, c: 0 }, cf: [], dv: {}, charts: [], filter: null, tab: '' });
let wb = { name: 'Book1', sheets: [blankSheet('Sheet1')], cur: 0 };
const S = () => wb.sheets[wb.cur];
let sel = { r0: 0, c0: 0, r1: 0, c1: 0 }, act = { r: 0, c: 0 }, undo = [], redo = [], clip = null, showF = false, grid = true, zoom = 1, painter = null;

/* ---------- storage (crash-safe autosave) ---------- */
const idb = () => new Promise((res, rej) => { const r = indexedDB.open('termite-sheets', 1); r.onupgradeneeded = () => r.result.createObjectStore('b'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const dbSet = async (k, v) => { const db = await idb(); return new Promise((res, rej) => { const t = db.transaction('b', 'readwrite'); t.objectStore('b').put(v, k); t.oncomplete = res; t.onerror = () => rej(t.error); }); };
const dbGet = async k => { const db = await idb(); return new Promise((res, rej) => { const q = db.transaction('b').objectStore('b').get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); };
let saveT = 0; const autosave = () => { clearTimeout(saveT); saveT = setTimeout(() => dbSet('current', JSON.stringify(wb)).catch(() => {}), 800); };

/* ---------- evaluation ---------- */
const astCache = new Map(); let vcache = new Map(); const stack = new Set();
const sheetIdx = n => n == null ? -1 : wb.sheets.findIndex(s => s.name.toLowerCase() === n.toLowerCase());
function valueAt(si, r, c){ const sh = wb.sheets[si]; if (!sh) return { err: '#REF!' }; const key = si + ':' + r + ':' + c; if (vcache.has(key)) return vcache.get(key);
  const cell = sh.cells[addr(r, c)]; let v = '';
  if (cell) { const raw = cell.v;
    if (typeof raw === 'string' && raw[0] === '=' && raw.length > 1) { if (stack.has(key)) return { err: '#CIRC!' }; stack.add(key);
      try { let ast = astCache.get(raw); if (!ast) { try { ast = parse(raw.slice(1)); } catch (e) { ast = { k: 'errlit', v: '#NAME?' }; } astCache.set(raw, ast); }
        v = evaluate(ast, { get: (sn, rr, cc) => { const i = sn == null ? si : sheetIdx(sn); return i < 0 ? { err: '#REF!' } : valueAt(i, rr, cc); } });
        if (Array.isArray(v)) v = v[0]?.[0] ?? ''; if (v === undefined || v === null) v = 0; } finally { stack.delete(key); } }
    else v = raw ?? ''; }
  vcache.set(key, v); return v; }
const value = (r, c, si = wb.cur) => valueAt(si, r, c);
const recalc = () => { vcache = new Map(); };

/* ---------- number formats (any currency, the device's locale) ---------- */
const nfCache = new Map();
const NF = (k, o) => { const key = k + JSON.stringify(o); if (!nfCache.has(key)) { try { nfCache.set(key, new Intl.NumberFormat(LOCALE, o)); } catch (e) { nfCache.set(key, new Intl.NumberFormat('en-US', { ...o, currency: o.currency && 'USD' })); } } return nfCache.get(key); };
function show(v, f){
  if (isErr(v)) return v.err; if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE'; if (v === '' || v == null) return '';
  if (typeof v !== 'number') return String(v);
  const t = f?.t || 'general', d = f?.d ?? 2;
  if (t === 'number') return NF('n', { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: f?.g !== false }).format(v);
  if (t === 'currency' || t === 'accounting') return NF('c', { style: 'currency', currency: f?.c || DEFAULT_CUR, minimumFractionDigits: d, maximumFractionDigits: d, currencySign: t === 'accounting' ? 'accounting' : 'standard' }).format(v);
  if (t === 'percent') return NF('p', { style: 'percent', minimumFractionDigits: d, maximumFractionDigits: d }).format(v);
  if (t === 'sci') return v.toExponential(d).replace('e+', 'E+').replace('e-', 'E-');
  if (t === 'date' || t === 'datetime' || t === 'time') { const dt = fromSerial(v); if (isNaN(dt)) return String(v); const o = { timeZone: 'UTC' };
    if (t !== 'time') Object.assign(o, f?.s === 'long' ? { year: 'numeric', month: 'long', day: 'numeric' } : f?.s === 'iso' ? {} : { year: 'numeric', month: '2-digit', day: '2-digit' });
    if (t !== 'date') Object.assign(o, { hour: '2-digit', minute: '2-digit' });
    return f?.s === 'iso' && t === 'date' ? dt.toISOString().slice(0, 10) : new Intl.DateTimeFormat(LOCALE, o).format(dt); }
  if (t === 'text') return String(v);
  return Math.abs(v) >= 1e11 || (Math.abs(v) < 1e-6 && v !== 0) ? v.toExponential(4).replace('e+', 'E+').replace('e-', 'E-') : NF('g', { maximumFractionDigits: 10, useGrouping: false }).format(+v.toPrecision(11)); }
/** What someone typed → a stored value, in their own locale (1.234,56 · 25% · €9,99 · 31/12/2026). */
function typed(s, cell){
  if (cell?.s?.nf?.t === 'text') return s;
  const t = String(s).trim(); if (t === '') return '';
  if (t[0] === '=') return DEC === ',' ? '=' + t.slice(1).replace(/"[^"]*"|(\d),(\d)/g, (m, a, b) => a !== undefined ? a + '.' + b : m).replace(/"[^"]*"|;/g, m => m === ';' ? ',' : m) : t;
  if (t[0] === "'") return t.slice(1);
  let n = /[/:]/.test(t) && !/^[A-Z]{0,3}\$/.test(t) || /\d[-.]\d{1,2}[-.]\d/.test(t) ? '' : t.replace(/\s|\u00a0|\u202f/g, ''); const pct = /%$/.test(n), cur = /^-?\(?[^\d\-+.,(]{1,4}|[^\d.,)%]{1,4}\)?$/.test(n) && /\d/.test(n);
  n = n.replace(/[^\d.,\-+eE()%]/g, '').replace('%', ''); const neg = /^\(.*\)$/.test(n); n = n.replace(/[()]/g, '');
  if (DEC === ',') n = n.replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'); else n = n.replace(/,(?=\d{3}(\D|$))/g, '');
  if (/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(n) && /\d/.test(t) && !/[a-df-z]/i.test(t.replace(/[A-Z]{3}|[^\w]/g, m => m.length === 3 ? '' : m).replace(/e[-+]?\d+$/i, ''))) {
    let x = parseFloat(n) * (neg ? -1 : 1); if (pct) x /= 100;
    if (cell && !cell.s?.nf) { cell.s = { ...(cell.s || {}) }; if (pct) cell.s.nf = { t: 'percent', d: (n.split('.')[1] || '').length }; else if (cur) cell.s.nf = { t: 'currency', d: 2, c: curFrom(t) }; }
    return x; }
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?$/.exec(t);
  const dmy = !/^en-(US|PH)|^(ja|zh|ko)/.test(LOCALE);
  if (!m) { const k = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})(?:\s+(\d{1,2}):(\d{2}))?$/.exec(t); if (k) { const y = +k[3] < 100 ? 2000 + +k[3] : +k[3]; m = dmy ? [, y, k[2], k[1], k[4], k[5]] : [, y, k[1], k[2], k[4], k[5]]; } }
  if (m && +m[2] <= 12 && +m[3] <= 31) { const sv = (Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)) - Date.UTC(1899, 11, 30)) / 864e5; if (cell && !cell.s?.nf) cell.s = { ...(cell.s || {}), nf: { t: m[4] ? 'datetime' : 'date' } }; return sv; }
  const tm = /^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?$/i.exec(t); if (tm) { let h = +tm[1] % (tm[4] ? 12 : 24); if (/pm/i.test(tm[4] || '')) h += 12; if (cell && !cell.s?.nf) cell.s = { ...(cell.s || {}), nf: { t: 'time' } }; return (h * 3600 + +tm[2] * 60 + +(tm[3] || 0)) / 86400; }
  if (/^(true|false)$/i.test(t)) return t.toUpperCase() === 'TRUE';
  return s; }
const display = (r, c) => { const cell = S().cells[addr(r, c)]; if (!cell) return ''; if (showF && typeof cell.v === 'string' && cell.v[0] === '=') return cell.v; return show(value(r, c), cell.s?.nf); };
const editText = cell => { if (!cell) return ''; const v = cell.v; if (typeof v === 'number' && cell.s?.nf && /date|time/.test(cell.s.nf.t)) return show(v, { ...cell.s.nf, s: 'iso' }).replace(/[^\d:\-/ .,APMapm]/g, ''); if (typeof v === 'number' && cell.s?.nf?.t === 'percent') return +(v * 100).toPrecision(12) + '%'; if (typeof v === 'number') return String(+v.toPrecision(15)).replace('.', DEC); if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE'; return String(v ?? ''); };

/* ---------- interface ---------- */
let host, bar, gridEl, fx, nameBox, foot, built = false, on = false;
const icon = p => `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const B = (id, label, title, svg = '') => `<button class="tb" data-x="${id}" title="${esc(title || label)}" aria-label="${esc(title || label)}">${svg ? icon(svg) : ''}${label ? `<span>${esc(label)}</span>` : ''}</button>`;
const D = (id, label, title, svg = '') => `<button class="tb" data-m="${id}" aria-haspopup="true" title="${esc(title || label)}">${svg ? icon(svg) : ''}<span>${esc(label)}</span> ▾</button>`;
const G = (tab, label, ...items) => `<div class="wg" data-tab="${tab}" role="group" aria-label="${esc(label)}"><div class="wgb">${items.join('')}</div><small>${esc(label)}</small></div>`;
const TABS = ['Home', 'Insert', 'Formulas', 'Data', 'View'];
const I = { cut: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4L8.1 15.9M14.5 14.5L20 20M8.1 8.1L12 12"/>', copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>', paste: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/>', brush: '<path d="M18 2l4 4-9 9-4-4zM9 11l-5 5c-1 1-1 4-1 5 1 0 4 0 5-1l5-5"/>',
  al: '<path d="M3 6h18M3 12h12M3 18h16"/>', ac: '<path d="M3 6h18M6 12h12M4 18h16"/>', ar: '<path d="M3 6h18M9 12h12M5 18h16"/>', wrap: '<path d="M3 6h18M3 12h15a3 3 0 0 1 0 6h-4M3 18h7"/><path d="M16 16l-2 2 2 2"/>', merge: '<rect x="3" y="5" width="18" height="14" rx="1"/><path d="M8 12h8M8 12l2-2M8 12l2 2M16 12l-2-2M16 12l-2 2"/>', border: '<rect x="3" y="3" width="18" height="18"/><path d="M3 12h18M12 3v18" stroke-dasharray="2 2"/>',
  sum: '<path d="M18 4H6l6 8-6 8h12"/>', sortA: '<path d="M3 6h7M3 12h5M3 18h3M17 4v16M13 16l4 4 4-4"/>', sortZ: '<path d="M3 6h3M3 12h5M3 18h7M17 20V4M13 8l4-4 4 4"/>', filter: '<path d="M3 4h18l-7 8v6l-4 2v-8z"/>', chart: '<path d="M3 3v18h18"/><rect x="7" y="12" width="3" height="6"/><rect x="12" y="8" width="3" height="10"/><rect x="17" y="5" width="3" height="13"/>', fx: '<path d="M10 4H8a2 2 0 0 0-2 2v14M3 11h7M14 10l6 8M20 10l-6 8"/>', freeze: '<rect x="3" y="3" width="18" height="18" rx="1"/><path d="M3 9h18M9 3v18"/>', find: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-5-5"/>',
  rowp: '<rect x="3" y="4" width="18" height="16" rx="1"/><path d="M3 12h18M12 8v8M8 12h8"/>', table: '<rect x="3" y="4" width="18" height="16" rx="1"/><path d="M3 10h18M3 15h18M9 4v16M15 4v16"/>', word: '<path d="M4 4h16v16H4z"/><path d="M7 8l2 8 3-6 3 6 2-8"/>', doc: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h6"/>', ai: '<path d="M12 3l1.8 4.7L18 9l-4.2 1.3L12 15l-1.8-4.7L6 9l4.2-1.3z"/><path d="M19 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/>', cf: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M7 15h3v3H7zM12 10h3v8h-3zM17 6h-.01"/>', dv: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M15 11l2 2 2-2"/>', note: '<path d="M4 4h16v12H8l-4 4z"/>' };

function buildUI(){
  host = document.createElement('main'); host.id = 'sstage'; host.className = 'ss hide'; host.setAttribute('aria-label', 'Spreadsheet');
  const curOpts = CURRENCIES.map(c => `<option value="${c}"${c === DEFAULT_CUR ? ' selected' : ''}>${c}</option>`).join('');
  host.innerHTML = `<div class="ribbon tabbed ss-bar" role="toolbar" aria-label="Spreadsheet toolbar">
    <div class="wtop"><button class="tb ss-doc" data-x="toDoc" title="Back to the Word document">${icon(I.doc)}<span>Document</span></button><input id="ss-name" class="wname" aria-label="Workbook name" value="Book1">
      <button class="tb wfile ss-file" data-m="file">File ▾</button><button class="tb" data-m="edit">Edit ▾</button>
      <div class="grp"><button class="tb" data-x="saveX" title="Save as Excel (.xlsx)">${icon('<path d="M5 3h11l3 3v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M7 3v6h8V3M7 21v-7h10v7"/>')}<span>Save</span></button><button class="tb" data-x="undo" title="Undo (Ctrl+Z)">↶</button><button class="tb" data-x="redo" title="Redo (Ctrl+Y)">↷</button><button class="tb" data-x="share" title="Share, WhatsApp or email">Share</button></div>
      <div class="wtabs" role="tablist">${TABS.map((t, i) => `<button role="tab" data-tab="${t}" aria-selected="${i === 0}">${t}</button>`).join('')}</div></div>
    <div class="wpanel" role="tabpanel">
      ${G('Home', 'Clipboard', B('cut', '', 'Cut (Ctrl+X)', I.cut), B('copy', '', 'Copy (Ctrl+C)', I.copy), B('paste', 'Paste', 'Paste (Ctrl+V)', I.paste), D('pastes', 'Special', 'Paste values only, formats only or transposed'), B('painter', '', 'Format painter: copy formatting, then click the cells to apply it', I.brush))}
      ${G('Home', 'Font', `<select data-v="fs" title="Font size" aria-label="Font size">${[8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 36].map(n => `<option${n === 11 ? ' selected' : ''}>${n}</option>`).join('')}</select>`, B('b', 'B', 'Bold (Ctrl+B)'), B('i', 'I', 'Italic (Ctrl+I)'), B('u', 'U', 'Underline (Ctrl+U)'), B('st', 'S', 'Strikethrough'), `<label class="tb ss-col" title="Text colour">A<input type="color" data-v="fc" value="#c00000"></label>`, `<label class="tb ss-col ss-fill" title="Fill colour">▉<input type="color" data-v="bg" value="#fff2cc"></label>`, B('nofill', '', 'No fill', '<path d="M4 20L20 4M5 5h14v14H5z"/>'))}
      ${G('Home', 'Alignment', B('al', '', 'Align left', I.al), B('ac', '', 'Centre', I.ac), B('ar', '', 'Align right', I.ar), D('valign', 'Vertical', 'Top, middle or bottom'), B('wrap', '', 'Wrap text', I.wrap), B('merge', 'Merge', 'Merge and centre (again to unmerge)', I.merge), D('borders', 'Borders', 'Borders', I.border))}
      ${G('Home', 'Number', `<select data-v="nf" title="Number format" aria-label="Number format"><option value="general">General</option><option value="number">Number</option><option value="currency">Currency</option><option value="accounting">Accounting</option><option value="percent">Percent</option><option value="date">Date</option><option value="datelong">Long date</option><option value="time">Time</option><option value="datetime">Date and time</option><option value="sci">Scientific</option><option value="text">Text</option></select>`, `<select data-v="cur" title="Currency (every world currency)" aria-label="Currency">${curOpts}</select>`, B('dec+', '.0+', 'More decimal places'), B('dec-', '.0−', 'Fewer decimal places'), B('comma', ',', 'Thousands separator'))}
      ${G('Home', 'Cells', D('insert', 'Insert', 'Insert rows, columns or cells', I.rowp), D('delete', 'Delete', 'Delete rows, columns or cells'), D('format', 'Format', 'Row height, column width, autofit'), B('clearf', 'Clear', 'Clear formatting'))}
      ${G('Home', 'Editing', B('autosum', 'AutoSum', 'Sum the cells above or to the left (Alt+=)', I.sum), D('fill', 'Fill', 'Fill down, right or a series'), B('sortAZ', '', 'Sort A to Z', I.sortA), B('sortZA', '', 'Sort Z to A', I.sortZ), B('filter', 'Filter', 'Filter (Ctrl+Shift+L)', I.filter), B('find', 'Find', 'Find and replace (Ctrl+F)', I.find))}
      ${G('Insert', 'Charts', B('chart:bar', 'Column', 'Column chart from the selection', I.chart), B('chart:line', 'Line', 'Line chart'), B('chart:pie', 'Pie', 'Pie chart'), B('chart:hbar', 'Bar', 'Bar chart'), B('chart:doughnut', 'Doughnut', 'Doughnut chart'), B('chart:scatter', 'Scatter', 'Scatter chart'), B('chart:area', 'Area', 'Area chart'))}
      ${G('Insert', 'Insert', B('table', 'Table', 'Format the selection as a table with a header row and banded rows', I.table), B('note', 'Note', 'Add a note to this cell', I.note), B('link', 'Link', 'Turn this cell into a link'), B('today', 'Date', "Today's date (Ctrl+;)"), B('toWord', 'Into Word', 'Put the selection into your Word document as a table', I.word))}
      ${G('Formulas', 'Function library', B('fxdlg', 'Insert function', 'Find and insert a function', I.fx), D('autosum2', 'AutoSum', 'Sum, average, count, max, min', I.sum), D('fcat', 'By type', 'Functions by category'), B('aifx', 'Formula helper', 'Describe what you want and get the formula (uses your AI from Kiosk › AI settings)', I.ai))}
      ${G('Formulas', 'Calculation', B('showf', 'Show formulas', 'Show formulas instead of results (Ctrl+`)'), B('trace', 'Check errors', 'Find cells with formula errors'))}
      ${G('Data', 'Sort and filter', B('sortAZ', 'A→Z', 'Sort A to Z', I.sortA), B('sortZA', 'Z→A', 'Sort Z to A', I.sortZ), B('sortdlg', 'Sort…', 'Sort by a column you choose'), B('filter', 'Filter', 'Filter', I.filter), B('clearflt', 'Clear filter', 'Show all rows'))}
      ${G('Data', 'Data tools', B('dedupe', 'Remove duplicates', 'Remove duplicate rows'), B('split', 'Text to columns', 'Split text into columns by a separator'), B('validation', 'Drop-down list', 'Allow only values from a list, with a drop-down', I.dv), B('cfdlg', 'Conditional formatting', 'Highlight cells by rules, data bars or colour scales', I.cf), B('clearcf', 'Clear rules', 'Remove conditional formatting from the selection'))}
      ${G('View', 'Freeze', B('freezeTop', 'Top row', 'Freeze the top row', I.freeze), B('freezeCol', 'First column', 'Freeze the first column'), B('freezeSel', 'At selection', 'Freeze rows above and columns left of the selection'), B('unfreeze', 'Unfreeze', 'Unfreeze panes'))}
      ${G('View', 'Show', B('gridlines', 'Gridlines', 'Show or hide gridlines'), B('showf', 'Formulas', 'Show formulas'), B('zoom+', '+', 'Zoom in'), B('zoom-', '−', 'Zoom out'), B('zoom1', '100%', 'Reset zoom'))}
    </div></div>
  <div class="ss-fx"><input id="ss-addr" aria-label="Cell address (type one to go there)" title="Type a cell like B12 or a range like A1:D20, then Enter"><button class="tb" data-x="fxdlg" title="Insert function">fx</button><input id="ss-bar" aria-label="Cell contents" placeholder="Type a value, or a formula like =SUM(B2:B10)" list="ss-fns" autocomplete="off" spellcheck="false"><datalist id="ss-fns">${FUNCTIONS.map(f => `<option value="=${f}(">`).join('')}</datalist></div>
  <div class="ss-grid" id="ss-grid" tabindex="0" aria-label="Cells. Use the arrow keys to move and start typing to edit."><div class="ss-space" id="ss-space"></div><table class="ss-tab" id="ss-tab"></table><div class="ss-layer" id="ss-layer"></div><textarea class="ss-in" id="ss-in" hidden spellcheck="true" aria-label="Edit cell"></textarea></div>
  <div class="ss-foot"><button class="tb" data-x="addSheet" title="New sheet">＋</button><div class="ss-tabs" id="ss-tabs" role="tablist" aria-label="Sheets"></div><span class="sp"></span><span id="ss-stat" class="ss-stat" aria-live="polite"></span></div>
  <div class="wr-menu ss-menu" id="ss-menu" hidden role="menu"></div>`;
  document.querySelector('#wstage').after(host);
  bar = host.querySelector('.ss-bar'); gridEl = host.querySelector('#ss-grid'); fx = host.querySelector('#ss-bar'); nameBox = host.querySelector('#ss-addr'); foot = host.querySelector('#ss-tabs');
  const tabBtns = bar.querySelectorAll('[data-tab]'), groups = bar.querySelectorAll('.wg');
  const showTab = t => { tabBtns.forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === t))); groups.forEach(g => g.hidden = g.dataset.tab !== t); };
  tabBtns.forEach(b => b.onclick = () => showTab(b.dataset.tab)); showTab('Home');
  bar.addEventListener('mousedown', e => { if (e.target.closest('button') && !e.target.closest('input,select')) e.preventDefault(); });
  host.addEventListener('click', e => { const b = e.target.closest('[data-x]'); if (b) { closeMenu(); run(b.dataset.x); return; } const m = e.target.closest('[data-m]'); if (m) { e.stopPropagation(); openMenu(m.dataset.m, m); } });
  bar.querySelectorAll('[data-v]').forEach(el => el.addEventListener(el.type === 'color' ? 'input' : 'change', () => setStyleProp(el.dataset.v, el.value)));
  host.querySelector('#ss-name').onchange = e => { wb.name = e.target.value.trim() || 'Book1'; autosave(); };
  addEventListener('click', e => { if (!e.target.closest('.ss-menu')) closeMenu(); });
  wireGrid(); built = true; }

/* ---------- drawing the grid (only the rows on screen) ---------- */
const cw = c => S().colW[c] ?? DW, rh = r => S().rowH[r] ?? DH;
let nRows = 200, nCols = 30, rowsShown = [], rowTop = [], colLeft = [];
function extent(){ let mr = 0, mc = 0; for (const a in S().cells) { const p = parseAddr(a); if (p) { if (p.r > mr) mr = p.r; if (p.c > mc) mc = p.c; } }
  nRows = Math.max(200, mr + 100, act.r + 50); nCols = Math.max(26, mc + 8, act.c + 6);
  const f = S().filter, hidden = f ? filterHidden(f) : null; rowsShown = []; rowTop = []; let y = 0;
  for (let r = 0; r < nRows; r++) { if (hidden?.has(r)) continue; rowsShown.push(r); rowTop.push(y); y += rh(r); } rowTop.push(y);
  colLeft = [0]; for (let c = 0; c < nCols; c++) colLeft.push(colLeft[c] + cw(c)); }
const mergeAt = (r, c) => { for (const m of S().merges) { const R = parseRange(m); if (r >= R.r0 && r <= R.r1 && c >= R.c0 && c <= R.c1) return R; } return null; };
let cfCache = null;
function cfStyle(r, c, v){ const rules = S().cf; if (!rules.length) return null; let out = null;
  for (const [i, rule] of rules.entries()) { const R = parseRange(rule.range); if (!R || r < R.r0 || r > R.r1 || c < R.c0 || c > R.c1) continue;
    const n = typeof v === 'number' ? v : NaN, a = +rule.a, b = +rule.b;
    if (rule.t === 'bar' || rule.t === 'scale') { cfCache ||= {}; if (!cfCache[i]) { let lo = Infinity, hi = -Infinity; for (let rr = R.r0; rr <= R.r1; rr++) for (let cc = R.c0; cc <= R.c1; cc++) { const x = value(rr, cc); if (typeof x === 'number') { lo = Math.min(lo, x); hi = Math.max(hi, x); } } cfCache[i] = [lo, hi]; }
      if (isNaN(n)) continue; const [lo, hi] = cfCache[i], k = hi > lo ? (n - lo) / (hi - lo) : 1;
      if (rule.t === 'bar') out = { ...out, bar: k, barC: rule.color || '#5b9bd5' };
      else { const mix = (x, y) => Math.round(x + (y - x) * k), A = [248, 105, 107], Bc = [255, 235, 132], Cc = [99, 190, 123], from = k < .5 ? A : Bc, to = k < .5 ? Bc : Cc, kk = k < .5 ? k * 2 : (k - .5) * 2; out = { ...out, bg: `rgb(${from.map((x, j) => Math.round(x + (to[j] - x) * kk)).join(',')})` }; } continue; }
    let hit = false; const sv = String(v ?? '').toLowerCase();
    if (rule.t === 'gt') hit = n > a; else if (rule.t === 'lt') hit = n < a; else if (rule.t === 'between') hit = n >= Math.min(a, b) && n <= Math.max(a, b); else if (rule.t === 'eq') hit = typeof v === 'number' ? n === a : sv === String(rule.a).toLowerCase();
    else if (rule.t === 'text') hit = sv.includes(String(rule.a).toLowerCase()); else if (rule.t === 'blank') hit = v === '' || v == null; else if (rule.t === 'err') hit = isErr(v);
    else if (rule.t === 'dup') { if (v === '' || v == null) continue; cfCache ||= {}; if (!cfCache[i]) { const cnt = new Map(); for (let rr = R.r0; rr <= R.r1; rr++) for (let cc = R.c0; cc <= R.c1; cc++) { const x = String(value(rr, cc)).toLowerCase(); if (x) cnt.set(x, (cnt.get(x) || 0) + 1); } cfCache[i] = cnt; } hit = cfCache[i].get(sv) > 1; }
    else if (rule.t === 'top' || rule.t === 'bottom') { cfCache ||= {}; if (!cfCache[i]) { const xs = []; for (let rr = R.r0; rr <= R.r1; rr++) for (let cc = R.c0; cc <= R.c1; cc++) { const x = value(rr, cc); if (typeof x === 'number') xs.push(x); } xs.sort((p, q) => rule.t === 'top' ? q - p : p - q); cfCache[i] = xs[Math.min(xs.length, a || 10) - 1]; } hit = !isNaN(n) && (rule.t === 'top' ? n >= cfCache[i] : n <= cfCache[i]); }
    if (hit) out = { ...out, bg: rule.bg || '#ffc7ce', fc: rule.fc || '#9c0006' }; }
  return out; }
function cellCss(s, extra){ let css = ''; if (!s && !extra) return css; s ||= {};
  if (s.b) css += 'font-weight:700;'; if (s.i) css += 'font-style:italic;'; if (s.u || s.st) css += `text-decoration:${s.u ? 'underline ' : ''}${s.st ? 'line-through' : ''};`;
  if (s.fs && s.fs !== 11) css += `font-size:${s.fs}pt;`; const fc = extra?.fc || s.fc; if (fc) css += `color:${fc};`; const bg = extra?.bg || s.bg; if (bg) css += `background:${bg};`;
  if (s.al) css += `text-align:${{ l: 'left', c: 'center', r: 'right' }[s.al]};`; if (s.va) css += `vertical-align:${{ t: 'top', m: 'middle', b: 'bottom' }[s.va]};`; if (s.wrap) css += 'white-space:pre-wrap;word-break:break-word;';
  if (s.bd) for (const [k, side] of [['t', 'top'], ['r', 'right'], ['b', 'bottom'], ['l', 'left']]) if (s.bd[k]) css += `border-${side}:${s.bd[k] === 2 ? '2px' : '1px'} solid ${s.bdc || '#000'};`;
  if (extra?.bar != null) css += `background-image:linear-gradient(90deg,${extra.barC}99 ${Math.max(2, extra.bar * 100)}%,transparent ${Math.max(2, extra.bar * 100)}%);`;
  return css; }
let drawQ = 0;
function draw(){ cancelAnimationFrame(drawQ); drawQ = requestAnimationFrame(drawNow); }
function drawNow(){
  if (!on) return; extent(); cfCache = null; const sh = S(), fz = sh.freeze, tab = host.querySelector('#ss-tab');
  const vh = gridEl.clientHeight / zoom, st = gridEl.scrollTop / zoom; let i0 = 0; while (i0 < rowsShown.length - 1 && rowTop[i0 + 1] < st) i0++;
  let i1 = i0; while (i1 < rowsShown.length - 1 && rowTop[i1] < st + vh + 80) i1++; i0 = Math.max(0, i0 - 8); i1 = Math.min(rowsShown.length - 1, i1 + 8);
  const frozen = rowsShown.filter(r => r < fz.r), body = rowsShown.slice(i0, i1 + 1).filter(r => r >= fz.r);
  host.querySelector('#ss-space').style.cssText = `height:${(rowTop.at(-1) + DH + 20) * zoom}px;width:${(colLeft.at(-1) + HW + 40) * zoom}px`;
  let h = `<colgroup><col style="width:${HW}px">${Array.from({ length: nCols }, (_, c) => `<col style="width:${cw(c)}px">`).join('')}</colgroup><thead><tr style="height:${DH}px"><th class="ss-corner" data-all title="Select all"></th>`;
  const fzLeft = c => c < fz.c ? `position:sticky;left:${HW + colLeft[c]}px;z-index:2;` : '';
  for (let c = 0; c < nCols; c++) h += `<th class="ss-ch${c >= sel.c0 && c <= sel.c1 ? ' on' : ''}" data-col="${c}" style="${c < fz.c ? `position:sticky;left:${HW + colLeft[c]}px;z-index:5;` : ''}">${colName(c)}${sh.filter && parseRange(sh.filter.range) && c >= parseRange(sh.filter.range).c0 && c <= parseRange(sh.filter.range).c1 ? '' : ''}<i class="ss-rz" data-rz="${c}"></i></th>`;
  h += '</tr>';
  const rowHtml = (r, sticky) => { let x = `<tr data-row="${r}" style="height:${rh(r)}px"><th class="ss-rh${r >= sel.r0 && r <= sel.r1 ? ' on' : ''}" data-rowh="${r}">${r + 1}<i class="ss-rzr" data-rzr="${r}"></i></th>`;
    for (let c = 0; c < nCols; c++) { const m = mergeAt(r, c); if (m && (m.r0 !== r || m.c0 !== c)) { if (m.r0 < r && rowsShown.indexOf(m.r0) < i0 && r === body[0] && c === m.c0) { /* merge starts above the window */ } else continue; }
      const a = addr(r, c), cell = sh.cells[a], v = cell ? value(r, c) : '', s = cell?.s, cf = cell || sh.cf.length ? cfStyle(r, c, v) : null;
      let cls = typeof v === 'number' && !showF ? 'n' : isErr(v) ? 'n err' : typeof v === 'boolean' ? 'c' : '';
      const span = m && m.r0 === r && m.c0 === c ? ` colspan="${m.c1 - m.c0 + 1}" rowspan="${rowsShown.filter(x => x >= m.r0 && x <= m.r1).length}"` : '';
      const flt = sh.filter && (fr => fr && r === fr.r0 && c >= fr.c0 && c <= fr.c1)(parseRange(sh.filter.range)) ? `<button class="ss-flt${sh.filter.crit?.[c] ? ' on' : ''}" data-flt="${c}" title="Filter this column" aria-label="Filter column ${colName(c)}">▾</button>` : '';
      const dv = sh.dv[a] ? `<button class="ss-dv" data-dv="${a}" aria-label="Choose from the list">▾</button>` : '', nt = cell?.note ? '<i class="ss-nt" aria-hidden="true"></i>' : '';
      const link = cell?.link ? ` data-link="${esc(cell.link)}"` : '';
      x += `<td data-r="${r}" data-c="${c}"${span}${link} class="${cls}${cell?.link ? ' ss-a' : ''}" style="${fzLeft(c)}${cellCss(s, cf)}"${cell?.note ? ` title="${esc(cell.note)}"` : ''}>${esc(display(r, c))}${flt}${dv}${nt}</td>`; }
    return x + '</tr>'; };
  for (const r of frozen) h += rowHtml(r, true);
  h += '</thead><tbody>';
  const topPad = body.length ? rowTop[rowsShown.indexOf(body[0])] - rowTop[rowsShown.indexOf(frozen.at(-1) ?? -1) + 1 || 0] - (frozen.length ? 0 : 0) : 0;
  if (topPad > 0) h += `<tr style="height:${topPad}px" aria-hidden="true"><td colspan="${nCols + 1}" class="ss-pad"></td></tr>`;
  for (const r of body) h += rowHtml(r, false);
  tab.innerHTML = h + '</tbody>'; tab.style.zoom = zoom; tab.classList.toggle('nogrid', !grid);
  drawSel(); drawCharts(); drawTabs(); drawStatus(); }
function cellBox(r, c){ const i = rowsShown.indexOf(r); if (i < 0) return null; const m = mergeAt(r, c); const R = m || { r0: r, c0: c, r1: r, c1: c };
  const i1 = rowsShown.indexOf(R.r1) >= 0 ? rowsShown.indexOf(R.r1) : i; return { x: HW + colLeft[R.c0], y: DH + rowTop[rowsShown.indexOf(R.r0) >= 0 ? rowsShown.indexOf(R.r0) : i], w: colLeft[R.c1 + 1] - colLeft[R.c0], h: rowTop[i1 + 1] - rowTop[rowsShown.indexOf(R.r0) >= 0 ? rowsShown.indexOf(R.r0) : i] }; }
function drawSel(){ const L = host.querySelector('#ss-layer'); const a = cellBox(sel.r0, sel.c0), b = cellBox(sel.r1, sel.c1), k = cellBox(act.r, act.c);
  if (!a || !b) { L.innerHTML = ''; return; } const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y), w = Math.max(a.x + a.w, b.x + b.w) - x, hh = Math.max(a.y + a.h, b.y + b.h) - y;
  L.style.zoom = zoom; L.innerHTML = `<div class="ss-sel" style="left:${x}px;top:${y}px;width:${w}px;height:${hh}px"></div>${k ? `<div class="ss-act" style="left:${k.x}px;top:${k.y}px;width:${k.w}px;height:${k.h}px"></div>` : ''}<div class="ss-fill" data-fillh style="left:${x + w - 4}px;top:${y + hh - 4}px" title="Drag to fill"></div>`;
  nameBox.value = sel.r0 === sel.r1 && sel.c0 === sel.c1 ? addr(act.r, act.c) : addr(sel.r0, sel.c0) + ':' + addr(sel.r1, sel.c1);
  const cell = S().cells[addr(act.r, act.c)]; if (document.activeElement !== fx) fx.value = cell ? (typeof cell.v === 'string' && cell.v[0] === '=' ? cell.v : editText(cell)) : '';
  const s = cell?.s || {}; bar.querySelector('[data-v=nf]').value = s.nf ? (s.nf.t === 'date' && s.nf.s === 'long' ? 'datelong' : s.nf.t) : 'general'; bar.querySelector('[data-v=fs]').value = String(s.fs || 11); if (s.nf?.c) bar.querySelector('[data-v=cur]').value = s.nf.c;
  for (const k2 of ['b', 'i', 'u', 'st', 'wrap']) bar.querySelector(`[data-x="${k2}"]`)?.setAttribute('aria-pressed', String(!!s[k2]));
  host.querySelectorAll('.ss-ch.on,.ss-rh.on').forEach(e => e.classList.remove('on')); for (let c = sel.c0; c <= sel.c1; c++) host.querySelector(`[data-col="${c}"]`)?.classList.add('on'); for (let r = sel.r0; r <= sel.r1; r++) host.querySelector(`[data-rowh="${r}"]`)?.classList.add('on');
  drawStatus(); }
function drawStatus(){ const ns = []; let cnt = 0; const R = sel; if ((R.r1 - R.r0 + 1) * (R.c1 - R.c0 + 1) <= 200000) for (let r = R.r0; r <= R.r1; r++) for (let c = R.c0; c <= R.c1; c++) { if (!S().cells[addr(r, c)]) continue; const v = value(r, c); cnt++; if (typeof v === 'number') ns.push(v); }
  const f = x => show(x, { t: 'number', d: Math.abs(x) < 100 && x % 1 ? 2 : 0 }); const el = host.querySelector('#ss-stat');
  el.textContent = cnt > 1 ? (ns.length ? `Average ${f(ns.reduce((a, b) => a + b, 0) / ns.length)}   Count ${cnt}   Min ${f(Math.min(...ns))}   Max ${f(Math.max(...ns))}   Sum ${f(ns.reduce((a, b) => a + b, 0))}` : `Count ${cnt}`) : ''; }
function drawTabs(){ foot.innerHTML = wb.sheets.map((s, i) => `<button role="tab" class="ss-st${i === wb.cur ? ' on' : ''}" data-sheet="${i}" aria-selected="${i === wb.cur}" style="${s.tab ? `border-bottom:3px solid ${s.tab}` : ''}" title="Double-click to rename. Right-click for more.">${esc(s.name)}</button>`).join(''); }
const ensureVisible = () => { const b = cellBox(act.r, act.c); if (!b) return; const g = gridEl, z = zoom, fzH = DH + (S().freeze.r ? rowTop[rowsShown.indexOf(S().freeze.r - 1) + 1] || 0 : 0), fzW = HW + colLeft[S().freeze.c];
  if (b.y * z < g.scrollTop + fzH * z) g.scrollTop = b.y * z - fzH * z; else if ((b.y + b.h) * z > g.scrollTop + g.clientHeight - 16) g.scrollTop = (b.y + b.h) * z - g.clientHeight + 16;
  if (act.c >= S().freeze.c) { if (b.x * z < g.scrollLeft + fzW * z) g.scrollLeft = b.x * z - fzW * z; else if ((b.x + b.w) * z > g.scrollLeft + g.clientWidth - 16) g.scrollLeft = (b.x + b.w) * z - g.clientWidth + 16; } };

/* ---------- changing cells ---------- */
const snap = () => { undo.push(JSON.stringify({ wb, sel })); if (undo.length > 60) undo.shift(); redo = []; };
function setCell(r, c, input, sh = S()){ const a = addr(r, c); let cell = sh.cells[a] ? { ...sh.cells[a] } : {};
  const v = typeof input === 'string' ? typed(input, cell) : input;
  if ((v === '' || v == null) && !cell.s && !cell.note && !cell.link) { delete sh.cells[a]; return; } cell.v = v === '' ? undefined : v; if (cell.v === undefined) delete cell.v; sh.cells[a] = cell; }
function commit(){ recalc(); draw(); autosave(); T.wp?.changed?.(); }
const forSel = fn => { for (let r = sel.r0; r <= sel.r1; r++) for (let c = sel.c0; c <= sel.c1; c++) fn(r, c, addr(r, c)); };
function styleSel(fn){ snap(); forSel((r, c, a) => { const cell = S().cells[a] ? { ...S().cells[a] } : {}; cell.s = { ...(cell.s || {}) }; fn(cell.s, r, c); if (!Object.keys(cell.s).length) delete cell.s; S().cells[a] = cell; if (cell.v === undefined && !cell.s && !cell.note) delete S().cells[a]; }); commit(); }
function setStyleProp(k, v){ const first = S().cells[addr(act.r, act.c)]?.s || {};
  if (k === 'fs') styleSel(s => { +v === 11 ? delete s.fs : s.fs = +v; });
  else if (k === 'fc') styleSel(s => { s.fc = v; }); else if (k === 'bg') styleSel(s => { s.bg = v; });
  else if (k === 'nf') styleSel(s => { const d = s.nf?.d ?? 2; if (v === 'general') delete s.nf; else if (v === 'datelong') s.nf = { t: 'date', s: 'long' }; else s.nf = { t: v, d: v === 'percent' ? (s.nf?.t === 'percent' ? d : 0) : d, ...(v === 'currency' || v === 'accounting' ? { c: s.nf?.c || bar.querySelector('[data-v=cur]').value || DEFAULT_CUR } : {}) }; });
  else if (k === 'cur') styleSel(s => { s.nf = { t: s.nf?.t === 'accounting' ? 'accounting' : 'currency', d: s.nf?.d ?? 2, c: v }; }); }

/* ---------- references move when rows or columns are inserted or deleted ---------- */
const REFX = /(?:(?:'[^']+'|[A-Za-z_][\w.]*)!)?\$?[A-Za-z]{1,3}\$?\d+(?::\$?[A-Za-z]{1,3}\$?\d+)?/y;
function moveRefs(raw, sheetName, axis, at, n, thisSheet){
  if (typeof raw !== 'string' || raw[0] !== '=') return raw; let out = '=', i = 1;
  while (i < raw.length) { if (raw[i] === '"') { const j = raw.indexOf('"', i + 1); const e = j < 0 ? raw.length : j + 1; out += raw.slice(i, e); i = e; continue; }
    REFX.lastIndex = i; const m = REFX.exec(raw);
    if (m && !/[\w.$]/.test(raw[i - 1] || '') && !/^[\w.(]/.test(raw.slice(i + m[0].length))) { const t = m[0], bang = t.lastIndexOf('!'), pre = bang >= 0 ? t.slice(0, bang + 1) : '', sn = pre ? pre.slice(0, -1).replace(/^'|'$/g, '') : thisSheet;
      if (sn.toLowerCase() !== sheetName.toLowerCase()) { out += t; i += t.length; continue; }
      const parts = t.slice(pre.length).split(':').map(p => /(\$?)([A-Za-z]{1,3})(\$?)(\d+)/.exec(p)); let bad = false;
      const ix = parts.map(p => axis === 'r' ? +p[4] - 1 : colIndex(p[2]));
      const moved = ix.map((x, k) => { if (n > 0) return x >= at ? x + n : x; if (x >= at && x < at - n) { if (parts.length === 1) bad = true; return k === 0 ? at : at - 1; } return x >= at - n ? x + n : x; });
      if (parts.length === 2 && moved[1] < moved[0]) bad = true;
      if (bad) { out += '#REF!'; i += t.length; continue; }
      out += pre + parts.map((p, k) => axis === 'r' ? p[1] + p[2] + p[3] + (moved[k] + 1) : p[1] + colName(moved[k]) + p[3] + p[4]).join(':'); i += t.length; continue; }
    out += raw[i++]; }
  return out; }
function insertAt(axis, at, n){ snap(); const sh = S(), name = sh.name, cells = {};
  for (const [a, cell] of Object.entries(sh.cells)) { const p = parseAddr(a); let { r, c } = p; if (axis === 'r') { if (n < 0 && r >= at && r < at - n) continue; if (r >= at) r += n; } else { if (n < 0 && c >= at && c < at - n) continue; if (c >= at) c += n; } cells[addr(r, c)] = cell; }
  sh.cells = cells;
  for (const s of wb.sheets) for (const cell of Object.values(s.cells)) if (typeof cell.v === 'string' && cell.v[0] === '=') cell.v = moveRefs(cell.v, name, axis, at, n, s.name);
  const key = axis === 'r' ? 'rowH' : 'colW', sizes = {}; for (const [k, v] of Object.entries(sh[key])) { let x = +k; if (n < 0 && x >= at && x < at - n) continue; if (x >= at) x += n; sizes[x] = v; } sh[key] = sizes;
  const mv = rg => { const t = moveRefs('=' + rg, name, axis, at, n, name).slice(1); return t.includes('#REF!') ? null : t; };
  sh.merges = sh.merges.map(mv).filter(Boolean); sh.cf = sh.cf.map(x => ({ ...x, range: mv(x.range) })).filter(x => x.range); if (sh.filter) { sh.filter.range = mv(sh.filter.range); if (!sh.filter.range) sh.filter = null; }
  const dv = {}; for (const [a, v] of Object.entries(sh.dv)) { const t = mv(a); if (t) dv[t] = v; } sh.dv = dv; sh.charts.forEach(ch => { ch.range = mv(ch.range) || ch.range; });
  commit(); }

/* ---------- keyboard, mouse and typing ---------- */
let editing = null, dragMode = null, ptr = null;
const inp = () => host.querySelector('#ss-in');
function startEdit(seed, fromBar){ const a = addr(act.r, act.c), cell = S().cells[a]; if (S().dv[a] && seed === undefined && !fromBar) { openList(a); return; }
  const b = cellBox(act.r, act.c); if (!b) return; ensureVisible(); const box = inp(); editing = { r: act.r, c: act.c };
  box.hidden = false; const s = cell?.s || {}; Object.assign(box.style, { left: b.x * zoom + 'px', top: b.y * zoom + 'px', minWidth: b.w * zoom + 'px', minHeight: b.h * zoom + 'px', fontSize: (s.fs || 11) * zoom + 'pt', fontWeight: s.b ? 700 : 400, fontStyle: s.i ? 'italic' : 'normal', textAlign: { l: 'left', c: 'center', r: 'right' }[s.al] || 'left' });
  box.value = seed !== undefined ? seed : cell ? (typeof cell.v === 'string' && cell.v[0] === '=' ? cell.v : editText(cell)) : ''; fx.value = box.value;
  if (!fromBar) { box.focus(); box.setSelectionRange(box.value.length, box.value.length); } }
function endEdit(save, move){ if (!editing) return; const box = inp(), val = document.activeElement === fx ? fx.value : box.value, { r, c } = editing; editing = null; box.hidden = true;
  if (save) { const cur = S().cells[addr(r, c)]; const before = cur ? (typeof cur.v === 'string' && cur.v[0] === '=' ? cur.v : editText(cur)) : ''; if (val !== before) { snap(); setCell(r, c, val); autoComplete(r, c); commit(); } }
  if (move) moveAct(move[0], move[1], false); gridEl.focus({ preventScroll: true }); draw(); }
function autoComplete(){ /* reserved for column auto-complete */ }
function moveAct(dr, dc, extend, jump){ let r = act.r, c = act.c;
  if (jump) { const has = (rr, cc) => !!S().cells[addr(rr, cc)]; if (dr) { const filled = has(r + dr, c); do r += dr; while (r > 0 && r < nRows - 1 && has(r + dr, c) === filled && (filled || !has(r, c))); }
    if (dc) { const filled = has(r, c + dc); do c += dc; while (c > 0 && c < nCols - 1 && has(r, c + dc) === filled && (filled || !has(r, c))); } }
  else { r += dr; c += dc; const m = mergeAt(act.r, act.c); if (m && dr > 0) r = m.r1 + 1; if (m && dc > 0) c = m.c1 + 1; }
  r = Math.max(0, r); c = Math.max(0, c);
  if (dr && S().filter) { while (filterHidden(S().filter).has(r) && r > 0 && r < nRows) r += Math.sign(dr); }
  if (extend) { const anchor = ptr?.anchor || { r: act.r === sel.r0 ? sel.r1 : sel.r0, c: act.c === sel.c0 ? sel.c1 : sel.c0 }; ptr = { anchor }; act = { r, c }; sel = { r0: Math.min(anchor.r, r), r1: Math.max(anchor.r, r), c0: Math.min(anchor.c, c), c1: Math.max(anchor.c, c) }; act = { r, c }; }
  else { ptr = null; act = { r, c }; sel = { r0: r, r1: r, c0: c, c1: c }; }
  if (r >= nRows - 20 || c >= nCols - 3) draw(); else drawSel(); ensureVisible(); }
function hit(e){ const t = e.target.closest('td[data-r]'); if (t) return { r: +t.dataset.r, c: +t.dataset.c };
  const rect = host.querySelector('#ss-tab').getBoundingClientRect(), x = (e.clientX - rect.left) / zoom - HW, y = (e.clientY - rect.top) / zoom - DH; let c = colLeft.findIndex(l => l > x) - 1, i = rowTop.findIndex(t2 => t2 > y) - 1;
  if (c < 0) c = x < 0 ? 0 : nCols - 1; if (i < 0) i = y < 0 ? 0 : rowsShown.length - 1; return { r: rowsShown[Math.max(0, i)], c: Math.max(0, c) }; }
function wireGrid(){
  gridEl.addEventListener('scroll', () => draw(), { passive: true }); new ResizeObserver(() => on && draw()).observe(gridEl);
  gridEl.addEventListener('pointerdown', e => {
    if (e.button === 2) return; const flt = e.target.closest('[data-flt]'); if (flt) { e.preventDefault(); filterMenu(+flt.dataset.flt, flt); return; } const dvb = e.target.closest('[data-dv]'); if (dvb) { e.preventDefault(); openList(dvb.dataset.dv); return; }
    if (e.target.closest('.ss-chart')) return; if (editing && e.target === inp()) return;
    if (editing) { const v = inp().value; if (v.startsWith('=') && /[(,+\-*/^&=<>:]$/.test(v.trim())) { e.preventDefault(); const p = hit(e); ptr = { formula: true, start: p, base: v }; insRef(p, p); return; } endEdit(true); }
    const rz = e.target.closest('[data-rz]'), rzr = e.target.closest('[data-rzr]');
    if (rz || rzr) { e.preventDefault(); const k = rz ? +rz.dataset.rz : +rzr.dataset.rzr, x0 = e.clientX, y0 = e.clientY, w0 = rz ? cw(k) : rh(k); snap();
      const mv = ev => { if (rz) S().colW[k] = Math.max(16, Math.round(w0 + (ev.clientX - x0) / zoom)); else S().rowH[k] = Math.max(12, Math.round(w0 + (ev.clientY - y0) / zoom)); draw(); };
      const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); autosave(); }; addEventListener('pointermove', mv); addEventListener('pointerup', up); return; }
    if (e.target.closest('[data-fillh]')) { e.preventDefault(); dragMode = 'fill'; ptr = { fill: { ...sel } }; gridEl.setPointerCapture(e.pointerId); return; }
    const ch = e.target.closest('[data-col]'), rh2 = e.target.closest('[data-rowh]'), all = e.target.closest('[data-all]');
    if (all) { sel = { r0: 0, c0: 0, r1: nRows - 1, c1: nCols - 1 }; drawSel(); return; }
    if (ch) { const c = +ch.dataset.col; if (e.shiftKey) { sel.c0 = Math.min(act.c, c); sel.c1 = Math.max(act.c, c); } else { act = { r: 0, c }; sel = { r0: 0, r1: nRows - 1, c0: c, c1: c }; } dragMode = 'cols'; ptr = { anchor: { c: act.c } }; gridEl.setPointerCapture(e.pointerId); drawSel(); return; }
    if (rh2) { const r = +rh2.dataset.rowh; if (e.shiftKey) { sel.r0 = Math.min(act.r, r); sel.r1 = Math.max(act.r, r); } else { act = { r, c: 0 }; sel = { r0: r, r1: r, c0: 0, c1: nCols - 1 }; } dragMode = 'rows'; ptr = { anchor: { r: act.r } }; gridEl.setPointerCapture(e.pointerId); drawSel(); return; }
    const p = hit(e); if (!e.target.closest('td[data-r]') && !e.target.closest('#ss-tab')) return;
    const link = e.target.closest('[data-link]'); if (link && (e.ctrlKey || e.metaKey)) { open(link.dataset.link, '_blank', 'noopener'); return; }
    if (painter) { applyPainter(p); return; }
    if (e.shiftKey) { const anchor = ptr?.anchor || { ...act }; sel = { r0: Math.min(anchor.r, p.r), r1: Math.max(anchor.r, p.r), c0: Math.min(anchor.c, p.c), c1: Math.max(anchor.c, p.c) }; ptr = { anchor }; }
    else { act = p; sel = { r0: p.r, r1: p.r, c0: p.c, c1: p.c }; const m = mergeAt(p.r, p.c); if (m) sel = { ...m }; ptr = { anchor: { ...p } }; }
    dragMode = 'cells'; gridEl.setPointerCapture(e.pointerId); gridEl.focus({ preventScroll: true }); drawSel(); });
  gridEl.addEventListener('pointermove', e => { if (!dragMode && !ptr?.formula) return; if (!(e.buttons & 1)) return; const p = hit(e);
    if (ptr?.formula) { insRef(ptr.start, p); return; }
    if (dragMode === 'cells') { const a = ptr.anchor; sel = { r0: Math.min(a.r, p.r), r1: Math.max(a.r, p.r), c0: Math.min(a.c, p.c), c1: Math.max(a.c, p.c) }; drawSel(); }
    else if (dragMode === 'cols') { sel = { r0: 0, r1: nRows - 1, c0: Math.min(ptr.anchor.c, p.c), c1: Math.max(ptr.anchor.c, p.c) }; drawSel(); }
    else if (dragMode === 'rows') { sel = { r0: Math.min(ptr.anchor.r, p.r), r1: Math.max(ptr.anchor.r, p.r), c0: 0, c1: nCols - 1 }; drawSel(); }
    else if (dragMode === 'fill') { const f = ptr.fill, down = Math.abs(p.r - f.r1) >= Math.abs(p.c - f.c1); sel = down ? { ...f, r0: Math.min(f.r0, p.r), r1: Math.max(f.r1, p.r) } : { ...f, c0: Math.min(f.c0, p.c), c1: Math.max(f.c1, p.c) }; drawSel(); } });
  gridEl.addEventListener('pointerup', () => { if (ptr?.formula) { ptr = null; inp().focus(); return; } if (dragMode === 'fill') { const f = ptr.fill; dragMode = null; if (sel.r1 !== f.r1 || sel.c1 !== f.c1 || sel.r0 !== f.r0 || sel.c0 !== f.c0) fillSeries(f, { ...sel }); } dragMode = null; });
  gridEl.addEventListener('dblclick', e => { const l = e.target.closest('[data-link]'); if (e.target.closest('td[data-r]')) startEdit(); else if (e.target.closest('[data-rz]')) autofit(+e.target.closest('[data-rz]').dataset.rz); });
  gridEl.addEventListener('contextmenu', e => { if (!e.target.closest('td[data-r],[data-col],[data-rowh]')) return; e.preventDefault(); const p = hit(e); if (p.r < sel.r0 || p.r > sel.r1 || p.c < sel.c0 || p.c > sel.c1) { act = p; sel = { r0: p.r, r1: p.r, c0: p.c, c1: p.c }; drawSel(); } openMenu('context', { getBoundingClientRect: () => ({ left: e.clientX, bottom: e.clientY, top: e.clientY, right: e.clientX }) }); });
  gridEl.addEventListener('keydown', onKey);
  const box = inp(); box.addEventListener('input', () => { fx.value = box.value; grow(box); }); ['copy', 'cut', 'paste'].forEach(t => box.addEventListener(t, e => e.stopPropagation()));
  box.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter' && !e.altKey) { e.preventDefault(); endEdit(true, [e.shiftKey ? -1 : 1, 0]); } else if (e.key === 'Enter' && e.altKey) { e.preventDefault(); const p = box.selectionStart; box.setRangeText('\n', p, box.selectionEnd, 'end'); grow(box); } else if (e.key === 'Tab') { e.preventDefault(); endEdit(true, [0, e.shiftKey ? -1 : 1]); } else if (e.key === 'Escape') { e.preventDefault(); endEdit(false); } else if (e.key === 'F4') { e.preventDefault(); cycleAbs(box); } });
  fx.addEventListener('focus', () => { if (!editing) { editing = { r: act.r, c: act.c }; } });
  fx.addEventListener('input', () => { if (!inp().hidden) inp().value = fx.value; });
  fx.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); endEdit(true, [1, 0]); } else if (e.key === 'Escape') { e.preventDefault(); endEdit(false); fx.blur(); } else if (e.key === 'Tab') { e.preventDefault(); endEdit(true, [0, 1]); } });
  nameBox.addEventListener('keydown', e => { if (e.key !== 'Enter') return; e.preventDefault(); const t = nameBox.value.trim().toUpperCase(), R = parseRange(t); if (!R) { status('Type a cell like B12 or a range like A1:D20.'); return; } act = { r: R.r0, c: R.c0 }; sel = { ...R }; draw(); ensureVisible(); gridEl.focus(); });
  foot.addEventListener('click', e => { const b = e.target.closest('[data-sheet]'); if (b) switchSheet(+b.dataset.sheet); });
  foot.addEventListener('dblclick', e => { const b = e.target.closest('[data-sheet]'); if (b) renameSheet(+b.dataset.sheet); });
  foot.addEventListener('contextmenu', e => { const b = e.target.closest('[data-sheet]'); if (!b) return; e.preventDefault(); switchSheet(+b.dataset.sheet); openMenu('sheet', b); });
  gridEl.addEventListener('copy', e => { if (editing) return; e.preventDefault(); doCopy(e.clipboardData, false); });
  gridEl.addEventListener('cut', e => { if (editing) return; e.preventDefault(); doCopy(e.clipboardData, true); });
  gridEl.addEventListener('paste', e => { if (editing) return; e.preventDefault(); doPaste(e.clipboardData.getData('text/plain'), e.clipboardData.getData('text/html')); });
  host.querySelector('#ss-layer').addEventListener('pointerdown', e => { if (e.target.closest('[data-fillh]')) { e.preventDefault(); e.stopPropagation(); dragMode = 'fill'; ptr = { fill: { ...sel } }; gridEl.setPointerCapture(e.pointerId); } });
  gridEl.addEventListener('click', e => { const l = e.target.closest('[data-link]'); if (l && !editing && e.detail === 1 && !(e.ctrlKey || e.metaKey)) status('Ctrl+click (or long-press) to open the link.', 2500); });
}
const grow = box => { box.style.height = 'auto'; box.style.height = box.scrollHeight + 'px'; };
function insRef(a, b){ const t = a.r === b.r && a.c === b.c ? addr(a.r, a.c) : addr(Math.min(a.r, b.r), Math.min(a.c, b.c)) + ':' + addr(Math.max(a.r, b.r), Math.max(a.c, b.c)); inp().value = ptr.base + t; fx.value = inp().value; }
function cycleAbs(box){ const v = box.value, p = box.selectionStart; const re = /\$?[A-Z]{1,3}\$?\d+/gi; let m; while ((m = re.exec(v))) { if (p >= m.index && p <= m.index + m[0].length) { const x = /(\$?)([A-Z]{1,3})(\$?)(\d+)/i.exec(m[0]); const st = (x[1] ? 2 : 0) + (x[3] ? 1 : 0), nx = [3, 2, 1, 0][st] ?? 3; const t = (nx & 2 ? '$' : '') + x[2] + (nx & 1 ? '$' : '') + x[4]; box.value = v.slice(0, m.index) + t + v.slice(m.index + m[0].length); box.setSelectionRange(m.index + t.length, m.index + t.length); fx.value = box.value; return; } } }
function onKey(e){ if (editing) return; const k = e.key, ctrl = e.ctrlKey || e.metaKey;
  if (ctrl && !e.altKey) { const kk = k.toLowerCase();
    if (kk === 'z') { e.preventDefault(); run(e.shiftKey ? 'redo' : 'undo'); return; } if (kk === 'y') { e.preventDefault(); run('redo'); return; }
    if (kk === 'b' || kk === 'i' || kk === 'u') { e.preventDefault(); run(kk); return; } if (kk === 'f' || kk === 'h') { e.preventDefault(); run('find'); return; }
    if (kk === 'a') { e.preventDefault(); sel = { r0: 0, c0: 0, r1: nRows - 1, c1: nCols - 1 }; drawSel(); return; } if (kk === 's') { e.preventDefault(); run('saveX'); return; }
    if (kk === ';') { e.preventDefault(); run('today'); return; } if (kk === '`') { e.preventDefault(); run('showf'); return; } if (kk === 'd') { e.preventDefault(); fillDir('down'); return; } if (kk === 'r') { e.preventDefault(); fillDir('right'); return; }
    if (kk === 'l' && e.shiftKey) { e.preventDefault(); run('filter'); return; } if (kk === 'home') { e.preventDefault(); act = { r: 0, c: 0 }; moveAct(0, 0); return; }
    if (k.startsWith('Arrow')) { e.preventDefault(); moveAct(k === 'ArrowUp' ? -1 : k === 'ArrowDown' ? 1 : 0, k === 'ArrowLeft' ? -1 : k === 'ArrowRight' ? 1 : 0, e.shiftKey, true); return; }
    return; }
  if (e.altKey && k === '=') { e.preventDefault(); autosum('SUM'); return; }
  if (k.startsWith('Arrow')) { e.preventDefault(); moveAct(k === 'ArrowUp' ? -1 : k === 'ArrowDown' ? 1 : 0, k === 'ArrowLeft' ? -1 : k === 'ArrowRight' ? 1 : 0, e.shiftKey); return; }
  if (k === 'Tab') { e.preventDefault(); moveAct(0, e.shiftKey ? -1 : 1); return; } if (k === 'Enter') { e.preventDefault(); moveAct(e.shiftKey ? -1 : 1, 0); return; }
  if (k === 'PageDown' || k === 'PageUp') { e.preventDefault(); moveAct((k === 'PageDown' ? 1 : -1) * Math.floor(gridEl.clientHeight / DH / zoom), 0, e.shiftKey); return; }
  if (k === 'Home') { e.preventDefault(); act.c = 0; moveAct(0, 0, e.shiftKey); return; }
  if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); snap(); forSel((r, c, a) => { const cell = S().cells[a]; if (!cell) return; delete cell.v; if (!cell.s && !cell.note && !cell.link) delete S().cells[a]; }); commit(); return; }
  if (k === 'F2') { e.preventDefault(); startEdit(); return; } if (k === 'Escape') { painter = null; host.classList.remove('ss-painting'); return; }
  if (k.length === 1 && !e.altKey) { e.preventDefault(); startEdit(k); } }

/* ---------- clipboard (works with Excel, Google Sheets, LibreOffice and web tables) ---------- */
function selHtml(R = sel){ let h = '<table>'; for (let r = R.r0; r <= R.r1; r++) { h += '<tr>'; for (let c = R.c0; c <= R.c1; c++) { const cell = S().cells[addr(r, c)]; h += `<td style="${cellCss(cell?.s)}">${esc(display(r, c))}</td>`; } h += '</tr>'; } return h + '</table>'; }
function selTsv(R = sel){ const rows = []; for (let r = R.r0; r <= R.r1; r++) { const row = []; for (let c = R.c0; c <= R.c1; c++) { const t = display(r, c); row.push(/[\t\n"]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t); } rows.push(row.join('\t')); } return rows.join('\n'); }
const used = () => { let r1 = -1, c1 = -1; for (const a in S().cells) { const p = parseAddr(a); if (S().cells[a].v !== undefined) { r1 = Math.max(r1, p.r); c1 = Math.max(c1, p.c); } } return r1 < 0 ? null : { r0: 0, c0: 0, r1, c1 }; };
const clampSel = () => { const u = used(); if (!u) return { ...sel }; return { r0: sel.r0, c0: sel.c0, r1: Math.min(sel.r1, Math.max(u.r1, sel.r0)), c1: Math.min(sel.c1, Math.max(u.c1, sel.c0)) }; };
function doCopy(dt, cut){ const R = clampSel(), cells = [];
  for (let r = R.r0; r <= R.r1; r++) { const row = []; for (let c = R.c0; c <= R.c1; c++) row.push(S().cells[addr(r, c)] ? JSON.parse(JSON.stringify(S().cells[addr(r, c)])) : null); cells.push(row); }
  clip = { R, cells, cut, sheet: wb.cur, tsv: selTsv(R) }; dt?.setData('text/plain', clip.tsv); dt?.setData('text/html', selHtml(R));
  if (!dt) navigator.clipboard?.writeText(clip.tsv).catch(() => {}); host.querySelector('#ss-layer .ss-sel')?.classList.add('ss-ants'); status(cut ? 'Cut. Paste where you want it.' : 'Copied.', 2000); }
function doPaste(text, html, mode){ snap();
  if (clip && (text == null || text.replace(/\r/g, '') === clip.tsv.replace(/\r/g, ''))) { const { R, cells } = clip, h = cells.length, w = cells[0].length;
    const reps = Math.max(1, Math.floor((sel.r1 - sel.r0 + 1) / h)) * h === sel.r1 - sel.r0 + 1 ? (sel.r1 - sel.r0 + 1) / h : 1;
    for (let rep = 0; rep < reps; rep++) for (let i = 0; i < h; i++) for (let j = 0; j < w; j++) { const src = cells[i][j], r = mode === 'transpose' ? sel.r0 + j : sel.r0 + rep * h + i, c = mode === 'transpose' ? sel.c0 + i : sel.c0 + j, a = addr(r, c);
      if (!src) { if (mode !== 'formats') delete S().cells[a]; continue; } const cur = S().cells[a] || {};
      if (mode === 'values') { const v = valueAt(clip.sheet, R.r0 + i, R.c0 + j); S().cells[a] = { ...cur, v: isErr(v) ? v.err : v, ...(src.s?.nf ? { s: { ...(cur.s || {}), nf: src.s.nf } } : {}) }; }
      else if (mode === 'formats') S().cells[a] = { ...cur, s: src.s }; else S().cells[a] = { ...src, v: clip.cut ? src.v : shiftFormula(src.v, r - (R.r0 + i), c - (R.c0 + j)) }; }
    if (clip.cut) { const src = wb.sheets[clip.sheet]; for (let r = R.r0; r <= R.r1; r++) for (let c = R.c0; c <= R.c1; c++) { const inside = wb.cur === clip.sheet && r >= sel.r0 && r < sel.r0 + h && c >= sel.c0 && c < sel.c0 + w; if (!inside) delete src.cells[addr(r, c)]; } clip = null; }
    sel = { r0: sel.r0, c0: sel.c0, r1: sel.r0 + (mode === 'transpose' ? w : h * reps) - 1, c1: sel.c0 + (mode === 'transpose' ? h : w) - 1 }; commit(); return; }
  let rows = null;
  if (html && /<table/i.test(html)) { const d = new DOMParser().parseFromString(html, 'text/html'); rows = [...d.querySelectorAll('tr')].map(tr => [...tr.children].map(td => ({ t: td.innerText ?? td.textContent, s: htmlStyle(td) }))); }
  if (!rows) rows = parseDelimited(text || '', (text || '').includes('\t') ? '\t' : null).map(r => r.map(t => ({ t })));
  rows.forEach((row, i) => row.forEach((x, j) => { if (mode === 'transpose') [i, j] = [j, i]; const r = sel.r0 + i, c = sel.c0 + j; setCell(r, c, String(x.t ?? '').replace(/\u00a0/g, ' ').trim()); if (x.s && Object.keys(x.s).length && mode !== 'values') { const cell = S().cells[addr(r, c)] || {}; cell.s = { ...(cell.s || {}), ...x.s }; S().cells[addr(r, c)] = cell; } }));
  sel = { r0: sel.r0, c0: sel.c0, r1: sel.r0 + rows.length - 1, c1: sel.c0 + Math.max(1, ...rows.map(r => r.length)) - 1 }; commit(); }
function htmlStyle(td){ const s = {}, st = td.style, fw = st.fontWeight; if (fw === 'bold' || +fw >= 600 || td.querySelector('b,strong') || td.tagName === 'TH') s.b = true; if (st.fontStyle === 'italic' || td.querySelector('i,em')) s.i = true;
  const bg = st.backgroundColor || td.getAttribute('bgcolor'); if (bg && !/transparent|rgba\(0, 0, 0, 0\)|^(#fff(fff)?|white|rgb\(255, 255, 255\))$/i.test(bg)) s.bg = toHex(bg); const fc = st.color; if (fc && !/^(#000(000)?|black|rgb\(0, 0, 0\))$/i.test(fc)) s.fc = toHex(fc);
  const al = st.textAlign || td.getAttribute('align'); if (/center/.test(al)) s.al = 'c'; else if (/right/.test(al)) s.al = 'r'; return s; }
function toHex(c){ const x = document.createElement('canvas').getContext('2d'); x.fillStyle = c; return x.fillStyle; }
function parseDelimited(text, sep){ text = text.replace(/\r\n?/g, '\n').replace(/\n$/, ''); if (!sep) { const first = text.split('\n')[0] || ''; sep = [',', ';', '\t', '|'].map(s => [s, first.split(s).length]).sort((a, b) => b[1] - a[1])[0][1] > 1 ? [',', ';', '\t', '|'].map(s => [s, first.split(s).length]).sort((a, b) => b[1] - a[1])[0][0] : ','; }
  const rows = [[]]; let cur = '', q = false;
  for (let i = 0; i < text.length; i++) { const ch = text[i]; if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; continue; }
    if (ch === '"' && cur === '') q = true; else if (ch === sep) { rows.at(-1).push(cur); cur = ''; } else if (ch === '\n') { rows.at(-1).push(cur); cur = ''; rows.push([]); } else cur += ch; }
  rows.at(-1).push(cur); return rows; }

/* ---------- fill and series ---------- */
const MONTHS = (style) => Array.from({ length: 12 }, (_, i) => new Intl.DateTimeFormat(LOCALE, { month: style, timeZone: 'UTC' }).format(new Date(Date.UTC(2026, i, 1))));
const DAYS = (style) => Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat(LOCALE, { weekday: style, timeZone: 'UTC' }).format(new Date(Date.UTC(2026, 0, 5 + i))));
const LISTS = () => [MONTHS('long'), MONTHS('short'), DAYS('long'), DAYS('short'), ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'], ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'], ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], ['Q1', 'Q2', 'Q3', 'Q4']];
function fillSeries(src, dst){ snap(); const down = dst.r1 !== src.r1 || dst.r0 !== src.r0;
  const lines = down ? Array.from({ length: src.c1 - src.c0 + 1 }, (_, j) => ({ cells: Array.from({ length: src.r1 - src.r0 + 1 }, (_, i) => [src.r0 + i, src.c0 + j]), out: Array.from({ length: dst.r1 - dst.r0 + 1 }, (_, i) => [dst.r0 + i, src.c0 + j]).filter(([r]) => r < src.r0 || r > src.r1) }))
    : Array.from({ length: src.r1 - src.r0 + 1 }, (_, i) => ({ cells: Array.from({ length: src.c1 - src.c0 + 1 }, (_, j) => [src.r0 + i, src.c0 + j]), out: Array.from({ length: dst.c1 - dst.c0 + 1 }, (_, j) => [src.r0 + i, dst.c0 + j]).filter(([, c]) => c < src.c0 || c > src.c1) }));
  for (const L of lines) { const seed = L.cells.map(([r, c]) => S().cells[addr(r, c)]), n = seed.length, vals = seed.map(x => x?.v);
    const nums = vals.every(v => typeof v === 'number'), step = nums && n > 1 ? (vals[n - 1] - vals[0]) / (n - 1) : null;
    const isDate = nums && /date/.test(seed[0]?.s?.nf?.t || ''); const lst = typeof vals[0] === 'string' && LISTS().find(l => l.some(x => x.toLowerCase() === vals[0].toLowerCase()));
    const tail = typeof vals[0] === 'string' && vals[0][0] !== '=' && /^(.*?)(\d+)$/.exec(vals[0]);
    for (const [k, [r, c]] of L.out.entries()) { const back = (down ? r < src.r0 : c < src.c0), idx = back ? -(L.out.filter(([rr, cc]) => (down ? rr : cc) < (down ? src.r0 : src.c0)).length - k) : k + 1;
      const si = ((idx - 1) % n + n) % n, s0 = seed[back ? ((idx % n) + n) % n : si], step2 = back ? idx : idx + n - 1 - (n - 1);
      let v;
      if (nums && (n > 1 || isDate)) v = (back ? vals[0] : vals[n - 1]) + (step ?? 1) * (back ? idx : k + 1);
      else if (lst) { const i0 = lst.findIndex(x => x.toLowerCase() === vals[0].toLowerCase()); v = lst[((i0 + (back ? idx : n - 1 + k + 1)) % lst.length + lst.length) % lst.length]; }
      else if (tail && n === 1 && vals[0][0] !== '=') v = tail[1] + (+tail[2] + (back ? idx : k + 1));
      else { const sc = seed[si]; v = sc ? shiftFormula(sc.v, down ? r - L.cells[si][0] : 0, down ? 0 : c - L.cells[si][1]) : undefined; }
      const base = s0 || seed[si]; const cell = { ...(base ? { s: base.s } : {}) }; if (v !== undefined) cell.v = v; if (cell.v === undefined && !cell.s) delete S().cells[addr(r, c)]; else S().cells[addr(r, c)] = cell; } }
  sel = dst; commit(); }
function fillDir(d){ const R = { ...sel }; if (d === 'down' && R.r1 > R.r0) { fillSeriesCopy({ ...R, r1: R.r0 }, R, 'down'); } else if (d === 'right' && R.c1 > R.c0) fillSeriesCopy({ ...R, c1: R.c0 }, R, 'right'); else status('Select the cells to fill, with the source cells at the top or left.'); }
function fillSeriesCopy(src, dst, d){ snap(); for (let r = dst.r0; r <= dst.r1; r++) for (let c = dst.c0; c <= dst.c1; c++) { const sr = d === 'down' ? src.r0 : r, sc = d === 'right' ? src.c0 : c; if (r === sr && c === sc) continue; const s = S().cells[addr(sr, sc)]; if (!s) { delete S().cells[addr(r, c)]; continue; } S().cells[addr(r, c)] = { ...s, v: shiftFormula(s.v, r - sr, c - sc) }; } commit(); }

/* ---------- formulas ---------- */
function autosum(fn){ const R = { ...sel }; snap();
  if (R.r0 === R.r1 && R.c0 === R.c1) { const r = act.r, c = act.c; let r0 = r - 1; while (r0 >= 0 && typeof value(r0, c) === 'number') r0--; let src;
    if (r0 < r - 1) src = addr(r0 + 1, c) + ':' + addr(r - 1, c); else { let c0 = c - 1; while (c0 >= 0 && typeof value(r, c0) === 'number') c0--; if (c0 < c - 1) src = addr(r, c0 + 1) + ':' + addr(r, c - 1); }
    if (!src) { startEdit(`=${fn}()`); const b = inp(); b.setSelectionRange(b.value.length - 1, b.value.length - 1); undo.pop(); return; }
    setCell(r, c, `=${fn}(${src})`); commit(); return; }
  const rowsMode = R.r1 > R.r0; for (let c = R.c0; c <= R.c1; c++) { if (rowsMode) { const tr = R.r1 + (S().cells[addr(R.r1, c)] ? 1 : 0); setCell(tr, c, `=${fn}(${addr(R.r0, c)}:${addr(tr - 1, c)})`); } else { const tc = R.c1 + 1; setCell(R.r0, tc, `=${fn}(${addr(R.r0, R.c0)}:${addr(R.r0, R.c1)})`); break; } } commit(); }
const CATS = { 'Maths': 'SUM SUMIF SUMIFS SUMPRODUCT PRODUCT ROUND ROUNDUP ROUNDDOWN INT ABS SQRT POWER EXP LN LOG LOG10 MOD PI RAND RANDBETWEEN CEILING FLOOR TRUNC SIGN', 'Statistics': 'AVERAGE AVERAGEIF AVERAGEIFS MEDIAN MODE MIN MAX COUNT COUNTA COUNTBLANK COUNTIF COUNTIFS STDEV VAR LARGE SMALL RANK PERCENTILE QUARTILE CORREL SLOPE INTERCEPT FORECAST TREND GROWTH', 'Logic': 'IF IFS IFERROR IFNA AND OR NOT XOR SWITCH CHOOSE TRUE FALSE ISBLANK ISNUMBER ISTEXT ISERROR', 'Text': 'CONCAT CONCATENATE TEXTJOIN LEFT RIGHT MID LEN UPPER LOWER PROPER TRIM SUBSTITUTE REPLACE FIND SEARCH TEXT VALUE REPT EXACT', 'Lookup': 'VLOOKUP HLOOKUP XLOOKUP INDEX MATCH CHOOSE ROWS COLUMNS', 'Date and time': 'TODAY NOW DATE YEAR MONTH DAY WEEKDAY WEEKNUM EOMONTH EDATE DAYS NETWORKDAYS WORKDAY DATEDIF HOUR MINUTE', 'Finance': 'PMT IPMT PPMT FV PV NPER RATE NPV XNPV IRR XIRR MIRR SLN DDB DB EFFECT NOMINAL' };
const HINT = { SUM: 'SUM(number1, [number2], …) adds numbers', AVERAGE: 'AVERAGE(numbers) the mean', IF: 'IF(test, value_if_true, value_if_false)', VLOOKUP: 'VLOOKUP(look_for, table, column_number, [FALSE for exact])', XLOOKUP: 'XLOOKUP(look_for, look_in, return_from, [if_not_found])', SUMIF: 'SUMIF(range, criteria, [sum_range])', COUNTIF: 'COUNTIF(range, criteria)', PMT: 'PMT(rate_per_period, number_of_periods, loan_amount) the repayment', INDEX: 'INDEX(range, row, [column])', MATCH: 'MATCH(look_for, range, [0 for exact])', ROUND: 'ROUND(number, digits)', TEXTJOIN: 'TEXTJOIN(separator, ignore_empty, text1, …)', IFERROR: 'IFERROR(value, value_if_error)', NPV: 'NPV(rate, values…)', IRR: 'IRR(values)', DATE: 'DATE(year, month, day)', TODAY: 'TODAY() the date today', CONCAT: 'CONCAT(text1, text2, …)', LEFT: 'LEFT(text, count)', COUNTIFS: 'COUNTIFS(range1, criteria1, …)', SUMIFS: 'SUMIFS(sum_range, range1, criteria1, …)', EOMONTH: 'EOMONTH(start_date, months) last day of the month' };
async function fxDialog(cat){ const list = cat ? CATS[cat].split(' ').filter(f => FUNCTIONS.includes(f)) : FUNCTIONS;
  const pr = T.wp.modal(cat ? cat + ' functions' : 'Insert a function', `<label class="kf"><span>Search</span><input name="q" autocomplete="off" placeholder="e.g. lookup, average, loan"></label><select name="f" size="12" class="ss-fnlist" required>${list.map(f => `<option value="${f}">${f}${HINT[f] ? ' — ' + esc(HINT[f].replace(/^[A-Z.]+\([^)]*\)\s*/, '')) : ''}</option>`).join('')}</select><p class="muted ss-hint" data-h></p>`, [['cancel', 'Cancel'], ['ok', 'Insert', true]]); setTimeout(() => { const d = document.querySelector('dialog[open]'); if (!d) return;
    const q = d.querySelector('[name=q]'), f = d.querySelector('[name=f]'), h = d.querySelector('[data-h]'); q.oninput = () => { const t = q.value.toLowerCase(); [...f.options].forEach(o => o.hidden = !o.textContent.toLowerCase().includes(t)); }; f.onchange = () => h.textContent = HINT[f.value] || f.value + '(…)'; f.ondblclick = () => d.querySelector('[value=ok]')?.click(); }, 30);
  const r = await pr; if (!r?.f) return; startEdit(`=${r.f}(`); }
async function aiFormula(){ let A; try { A = await import('./kiosk/ai.js'); if (!(await A.usable()).length) throw new Error(); } catch (e) { status('The formula helper uses AI. Set it up in Kiosk › AI settings (Gemini, Groq and OpenRouter have free keys).', 9000); return; }
  const r = await T.wp.modal('Formula helper', `<label class="kf"><span>What should the formula do?</span><textarea name="q" rows="3" placeholder="e.g. total of column C where column B is 'Rent'"></textarea></label>`, [['cancel', 'Cancel'], ['ok', 'Write it', true]]); if (!r?.q) return;
  const u = used(), heads = u ? Array.from({ length: Math.min(u.c1 + 1, 26) }, (_, c) => `${colName(c)}1=${display(0, c)}`).join('; ') : '';
  status('Writing the formula…', 0);
  try { const t = (await A.ask(`Write one spreadsheet formula (Excel syntax, English function names, comma separators) for: ${r.q}\nThe formula goes in cell ${addr(act.r, act.c)} of sheet "${S().name}". Used range: ${u ? addr(0, 0) + ':' + addr(u.r1, u.c1) : 'empty'}. Headers: ${heads}. Only these functions exist: ${FUNCTIONS.join(', ')}. Reply with the formula only, starting with =.`, { maxTokens: 300 })).text.trim().match(/=[^\n`]+/)?.[0];
    if (!t) throw new Error('No formula came back'); status('Check the formula, then press Enter.', 6000); startEdit(t.trim()); } catch (e) { status('The formula helper failed: ' + (e.message || e), 8000); } }

/* ---------- data: sort, filter, duplicates, split, lists, rules ---------- */
function region(){ if (sel.r1 > sel.r0 || sel.c1 > sel.c0) return { ...sel, r1: Math.min(sel.r1, used()?.r1 ?? sel.r1), c1: Math.min(sel.c1, used()?.c1 ?? sel.c1) };
  let { r: r0, c: c0 } = act, r1 = r0, c1 = c0; const has = (r, c) => r >= 0 && c >= 0 && S().cells[addr(r, c)]?.v !== undefined; let grew = true;
  while (grew) { grew = false; for (let c = c0 - 1; c <= c1 + 1; c++) { if (has(r0 - 1, c)) { r0--; grew = true; break; } } for (let c = c0 - 1; c <= c1 + 1; c++) { if (has(r1 + 1, c)) { r1++; grew = true; break; } } for (let r = r0; r <= r1; r++) { if (has(r, c0 - 1)) { c0--; grew = true; break; } } for (let r = r0; r <= r1; r++) { if (has(r, c1 + 1)) { c1++; grew = true; break; } } }
  return { r0, c0, r1, c1 }; }
const looksHeader = R => { if (R.r1 <= R.r0) return false; let txt = 0, numBelow = 0; for (let c = R.c0; c <= R.c1; c++) { if (typeof value(R.r0, c) === 'string' && value(R.r0, c)) txt++; if (typeof value(R.r0 + 1, c) === 'number') numBelow++; } return txt === R.c1 - R.c0 + 1 || (txt > 0 && numBelow > 0) || !!S().cells[addr(R.r0, R.c0)]?.s?.b; };
function sortBy(col, desc, R = region(), header = looksHeader(R)){ snap(); const r0 = R.r0 + (header ? 1 : 0), rows = [];
  for (let r = r0; r <= R.r1; r++) rows.push({ r, v: value(r, col), cells: Array.from({ length: R.c1 - R.c0 + 1 }, (_, j) => S().cells[addr(r, R.c0 + j)]) });
  const coll = new Intl.Collator(LOCALE, { numeric: true, sensitivity: 'base' }), rank = v => v === '' || v == null ? 3 : typeof v === 'number' ? 0 : typeof v === 'string' ? 1 : 2;
  rows.sort((a, b) => { const ra = rank(a.v), rb = rank(b.v); if (ra !== rb) return ra === 3 ? 1 : rb === 3 ? -1 : (desc ? rb - ra : ra - rb); const d = ra === 0 ? a.v - b.v : ra === 1 ? coll.compare(a.v, b.v) : 0; return desc ? -d : d; });
  rows.forEach((row, i) => { const r = r0 + i; row.cells.forEach((cell, j) => { const a = addr(r, R.c0 + j); if (!cell) delete S().cells[a]; else S().cells[a] = { ...cell, v: shiftFormula(cell.v, r - row.r, 0) }; }); });
  sel = R; act = { r: R.r0, c: col }; commit(); status(`Sorted ${rows.length} rows${header ? ' (kept the header row)' : ''}.`, 3000); }
async function sortDialog(){ const R = region(), header = looksHeader(R), opts = Array.from({ length: R.c1 - R.c0 + 1 }, (_, j) => { const c = R.c0 + j; return `<option value="${c}"${c === act.c ? ' selected' : ''}>${header ? esc(display(R.r0, c)) + ' (' + colName(c) + ')' : 'Column ' + colName(c)}</option>`; }).join('');
  const r = await T.wp.modal('Sort', `<p class="muted">Sorting ${addr(R.r0, R.c0)}:${addr(R.r1, R.c1)}</p><label class="kf"><span>Sort by</span><select name="col">${opts}</select></label><label class="kf"><span>Order</span><select name="o"><option value="a">Smallest to largest / A to Z</option><option value="d">Largest to smallest / Z to A</option></select></label><label><input type="checkbox" name="h"${header ? ' checked' : ''}> My data has a header row</label>`, [['cancel', 'Cancel'], ['ok', 'Sort', true]]);
  if (r) sortBy(+r.col, r.o === 'd', R, !!r.h); }
function filterHidden(f){ const R = parseRange(f.range), hid = new Set(); if (!R || !f.crit) return hid;
  for (let r = R.r0 + 1; r <= R.r1; r++) for (const [c, cr] of Object.entries(f.crit)) { const v = display(r, +c); if (cr.ex?.length && cr.ex.includes(v)) { hid.add(r); break; } if (cr.q && !v.toLowerCase().includes(cr.q.toLowerCase())) { hid.add(r); break; } } return hid; }
function toggleFilter(){ snap(); if (S().filter) { S().filter = null; commit(); status('Filter off.'); return; } const R = region(); if (R.r1 <= R.r0) { status('Select a table with a header row first.'); undo.pop(); return; } S().filter = { range: addr(R.r0, R.c0) + ':' + addr(R.r1, R.c1), crit: {} }; commit(); status('Filter on. Use the ▾ buttons in the header row.', 4000); }
function filterMenu(c, btn){ const f = S().filter, R = parseRange(f.range), seen = new Map(); for (let r = R.r0 + 1; r <= R.r1; r++) { const v = display(r, c); seen.set(v, (seen.get(v) || 0) + 1); }
  const vals = [...seen.keys()].sort(new Intl.Collator(LOCALE, { numeric: true }).compare), ex = new Set(f.crit[c]?.ex || []), m = host.querySelector('#ss-menu');
  m.innerHTML = `<button class="mi" data-fs="a">Sort A to Z</button><button class="mi" data-fs="d">Sort Z to A</button><hr><input class="wr-filter" data-fq placeholder="Search" value="${esc(f.crit[c]?.q || '')}"><div class="ss-fvals"><label><input type="checkbox" data-fall${ex.size ? '' : ' checked'}> (Select all)</label>${vals.map(v => `<label><input type="checkbox" data-fv="${esc(v)}"${ex.has(v) ? '' : ' checked'}> ${esc(v || '(Blanks)')} <span class="muted">${seen.get(v)}</span></label>`).join('')}</div><div class="kf-row"><button class="tb" data-fclr>Clear</button><button class="tb primary" data-fok>OK</button></div>`;
  placeMenu(m, btn); m.onclick = e => { e.stopPropagation(); const t = e.target;
    if (t.dataset.fs) { closeMenu(); sortBy(c, t.dataset.fs === 'd', { ...R, r0: R.r0 }, true); }
    else if (t.dataset.fall !== undefined) m.querySelectorAll('[data-fv]').forEach(x => x.checked = t.checked);
    else if (t.dataset.fclr !== undefined) { snap(); delete f.crit[c]; closeMenu(); commit(); }
    else if (t.dataset.fok !== undefined) { snap(); const exl = [...m.querySelectorAll('[data-fv]')].filter(x => !x.checked).map(x => x.dataset.fv), q = m.querySelector('[data-fq]').value.trim(); if (exl.length || q) f.crit[c] = { ex: exl, q }; else delete f.crit[c]; closeMenu(); commit(); } };
  m.querySelector('[data-fq]').oninput = e => { const q = e.target.value.toLowerCase(); m.querySelectorAll('[data-fv]').forEach(x => x.closest('label').hidden = !x.dataset.fv.toLowerCase().includes(q)); }; }
function dedupe(){ const R = region(), header = looksHeader(R), seen = new Set(), keep = []; snap();
  for (let r = R.r0 + (header ? 1 : 0); r <= R.r1; r++) { const k = Array.from({ length: R.c1 - R.c0 + 1 }, (_, j) => display(r, R.c0 + j).toLowerCase()).join('\u0001'); if (seen.has(k)) continue; seen.add(k); keep.push(Array.from({ length: R.c1 - R.c0 + 1 }, (_, j) => S().cells[addr(r, R.c0 + j)])); }
  const r0 = R.r0 + (header ? 1 : 0), removed = R.r1 - r0 + 1 - keep.length;
  for (let r = r0; r <= R.r1; r++) for (let j = 0; j <= R.c1 - R.c0; j++) { const a = addr(r, R.c0 + j), cell = keep[r - r0]?.[j]; if (cell) S().cells[a] = cell; else delete S().cells[a]; }
  commit(); status(removed ? `Removed ${removed} duplicate row${removed > 1 ? 's' : ''}; ${keep.length} left.` : 'No duplicates found.', 5000); }
async function splitCols(){ const r = await T.wp.modal('Text to columns', `<label class="kf"><span>Split at</span><select name="s"><option value=",">Comma ,</option><option value=";">Semicolon ;</option><option value="\t">Tab</option><option value=" ">Space</option><option value="|">Bar |</option><option value="-">Dash -</option><option value="/">Slash /</option><option value="other">Other…</option></select></label><label class="kf"><span>Other</span><input name="o" maxlength="5"></label>`, [['cancel', 'Cancel'], ['ok', 'Split', true]]);
  if (!r) return; const sp = r.s === 'other' ? r.o : r.s; if (!sp) return; snap(); for (let rr = sel.r0; rr <= sel.r1; rr++) { const t = display(rr, sel.c0); if (!t.includes(sp)) continue; t.split(sp).forEach((p, j) => setCell(rr, sel.c0 + j, p.trim())); } commit(); }
async function validation(){ const a0 = addr(sel.r0, sel.c0), cur = S().dv[a0];
  const r = await T.wp.modal('Drop-down list', `<p class="muted">People pick from this list in the selected cells.</p><label class="kf"><span>Choices (separate with commas), or a range like =F1:F10</span><input name="l" value="${esc(cur?.list || '')}" placeholder="Yes, No, Maybe"></label><label><input type="checkbox" name="strict" ${cur?.strict !== false ? 'checked' : ''}> Only allow values from the list</label>`, [['clear', 'Remove'], ['cancel', 'Cancel'], ['ok', 'Save', true]]);
  if (!r) return; snap(); forSel((rr, c, a) => { if (r.button === 'clear' || !r.l) delete S().dv[a]; else S().dv[a] = { list: r.l, strict: !!r.strict }; }); commit(); }
function listItems(a){ const d = S().dv[a]; if (!d) return []; if (d.list.startsWith('=')) { const R = parseRange(d.list.slice(1).replace(/\$/g, '')); if (!R) return []; const o = []; for (let r = R.r0; r <= R.r1; r++) for (let c = R.c0; c <= R.c1; c++) { const v = display(r, c); if (v) o.push(v); } return o; } return d.list.split(/[,;]/).map(s => s.trim()).filter(Boolean); }
function openList(a){ const p = parseAddr(a), items = listItems(a), m = host.querySelector('#ss-menu'), td = host.querySelector(`td[data-r="${p.r}"][data-c="${p.c}"]`); act = p; sel = { r0: p.r, r1: p.r, c0: p.c, c1: p.c }; drawSel();
  m.innerHTML = items.map(v => `<button class="mi" data-pick="${esc(v)}">${esc(v)}</button>`).join('') + '<button class="mi muted" data-pick="">(Clear)</button>'; placeMenu(m, td || gridEl);
  m.onclick = e => { const b = e.target.closest('[data-pick]'); if (!b) return; e.stopPropagation(); closeMenu(); snap(); setCell(p.r, p.c, b.dataset.pick); commit(); gridEl.focus(); }; }
async function cfDialog(){ const R = { ...sel };
  const r = await T.wp.modal('Conditional formatting', `<p class="muted">For ${addr(R.r0, R.c0)}:${addr(R.r1, R.c1)}</p><label class="kf"><span>Rule</span><select name="t"><option value="gt">Greater than</option><option value="lt">Less than</option><option value="between">Between</option><option value="eq">Equal to</option><option value="text">Text that contains</option><option value="dup">Duplicate values</option><option value="top">Top N</option><option value="bottom">Bottom N</option><option value="blank">Blank cells</option><option value="err">Errors</option><option value="bar">Data bars</option><option value="scale">Colour scale (red–yellow–green)</option></select></label>
    <div class="kf-row"><label class="kf"><span>Value</span><input name="a"></label><label class="kf"><span>And (for Between)</span><input name="b"></label></div><div class="kf-row"><label class="kf"><span>Fill</span><input type="color" name="bg" value="#ffc7ce"></label><label class="kf"><span>Text</span><input type="color" name="fc" value="#9c0006"></label><label class="kf"><span>Bar colour</span><input type="color" name="color" value="#5b9bd5"></label></div>`, [['cancel', 'Cancel'], ['ok', 'Add rule', true]]);
  if (!r) return; snap(); S().cf.push({ range: addr(R.r0, R.c0) + ':' + addr(R.r1, R.c1), t: r.t, a: r.a, b: r.b, bg: r.bg, fc: r.fc, color: r.color }); commit(); }
function clearCf(){ snap(); S().cf = S().cf.filter(x => { const R = parseRange(x.range); return R.r1 < sel.r0 || R.r0 > sel.r1 || R.c1 < sel.c0 || R.c0 > sel.c1; }); commit(); }

/* ---------- find and replace ---------- */
async function findDlg(){ const r = await T.wp.modal('Find and replace', `<label class="kf"><span>Find</span><input name="f" autofocus></label><label class="kf"><span>Replace with</span><input name="r"></label><label><input type="checkbox" name="case"> Match case</label> <label><input type="checkbox" name="whole"> Whole cell only</label> <label><input type="checkbox" name="all"> All sheets</label>`, [['cancel', 'Close'], ['repl', 'Replace all'], ['ok', 'Find next', true]]);
  if (!r?.f) return; const flags = r.case ? 'g' : 'gi', rx = new RegExp(r.whole ? '^' + r.f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$' : r.f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), flags);
  const sheets = r.all ? wb.sheets.map((_, i) => i) : [wb.cur];
  if (r.button === 'repl') { snap(); let n = 0; for (const si of sheets) for (const cell of Object.values(wb.sheets[si].cells)) { if (typeof cell.v !== 'string') continue; const t = cell.v.replace(rx, () => { n++; return r.r; }); if (t !== cell.v) cell.v = cell.v[0] === '=' ? t : typed(t, cell); } commit(); status(`Replaced ${n}.`, 4000); return; }
  const hits = []; for (const si of sheets) for (const [a, cell] of Object.entries(wb.sheets[si].cells)) { const t = String(si === wb.cur ? display(parseAddr(a).r, parseAddr(a).c) : show(valueAt(si, parseAddr(a).r, parseAddr(a).c), cell.s?.nf)); rx.lastIndex = 0; if (rx.test(t) || (rx.lastIndex = 0, rx.test(String(cell.v ?? '')))) hits.push({ si, ...parseAddr(a) }); }
  hits.sort((x, y) => x.si - y.si || x.r - y.r || x.c - y.c); if (!hits.length) { status('Nothing found.'); return; }
  const nx = hits.find(h => h.si > wb.cur || (h.si === wb.cur && (h.r > act.r || (h.r === act.r && h.c > act.c)))) || hits[0]; if (nx.si !== wb.cur) switchSheet(nx.si);
  act = { r: nx.r, c: nx.c }; sel = { r0: nx.r, r1: nx.r, c0: nx.c, c1: nx.c }; draw(); setTimeout(ensureVisible, 30); status(`Found ${hits.length} match${hits.length > 1 ? 'es' : ''}. Ctrl+F again for the next one.`, 4000); }

/* ---------- sheets ---------- */
function switchSheet(i){ if (editing) endEdit(true); wb.cur = i; act = { r: 0, c: 0 }; sel = { r0: 0, c0: 0, r1: 0, c1: 0 }; gridEl.scrollTo(0, 0); recalc(); draw(); autosave(); }
function addSheet(){ snap(); let n = wb.sheets.length + 1; while (wb.sheets.some(s => s.name === 'Sheet' + n)) n++; wb.sheets.push(blankSheet('Sheet' + n)); switchSheet(wb.sheets.length - 1); }
async function renameSheet(i){ const old = wb.sheets[i].name, r = await T.wp.modal('Rename sheet', `<label class="kf"><span>Name</span><input name="n" value="${esc(old)}" maxlength="31"></label>`, [['cancel', 'Cancel'], ['ok', 'Rename', true]]);
  const n = r?.n?.trim().replace(/[\\/?*[\]:]/g, ''); if (!n || n === old) return; if (wb.sheets.some((s, j) => j !== i && s.name.toLowerCase() === n.toLowerCase())) { status('Another sheet already has that name.'); return; } snap();
  const q = x => /^[A-Za-z_][\w.]*$/.test(x) ? x : `'${x}'`, rx = new RegExp(`(^|[^\\w.'])(${old.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}|'${old.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}')!`, 'gi');
  for (const s of wb.sheets) for (const cell of Object.values(s.cells)) if (typeof cell.v === 'string' && cell.v[0] === '=') cell.v = cell.v.replace(rx, (m, p) => p + q(n) + '!');
  wb.sheets[i].name = n; commit(); }
async function deleteSheet(i){ if (wb.sheets.length < 2) { status('A workbook needs at least one sheet.'); return; } if (!(await T.ask(`Delete the sheet "${wb.sheets[i].name}"? You can undo this.`, 'Delete'))) return; snap(); wb.sheets.splice(i, 1); wb.cur = Math.min(wb.cur, wb.sheets.length - 1); recalc(); draw(); autosave(); }
function dupSheet(i){ snap(); const c = JSON.parse(JSON.stringify(wb.sheets[i])); let n = 2; while (wb.sheets.some(s => s.name === `${c.name} (${n})`)) n++; c.name = `${c.name} (${n})`; wb.sheets.splice(i + 1, 0, c); switchSheet(i + 1); }

/* ---------- charts (Chart.js; saved into Excel files as pictures) ---------- */
const PAL = ['#4472c4', '#ed7d31', '#a5a5a5', '#ffc000', '#5b9bd5', '#70ad47', '#264478', '#9e480e', '#636363', '#997300'];
function chartData(range){ const R = parseRange(range); if (!R) return null; const head = typeof value(R.r0, R.c0 + 1) === 'string' || (typeof value(R.r0, R.c0) === 'string' && R.c0 === R.c1), labelsCol = R.c1 > R.c0 && typeof value(R.r0 + (head ? 1 : 0), R.c0) !== 'number';
  const r0 = R.r0 + (head ? 1 : 0), cs = []; for (let c = R.c0 + (labelsCol ? 1 : 0); c <= R.c1; c++) cs.push(c);
  const labels = []; for (let r = r0; r <= R.r1; r++) labels.push(labelsCol ? display(r, R.c0) : String(r - r0 + 1));
  return { labels, sets: cs.map(c => ({ label: head ? display(R.r0, c) : 'Series ' + colName(c), data: Array.from({ length: R.r1 - r0 + 1 }, (_, i) => { const v = value(r0 + i, c); return typeof v === 'number' ? v : null; }) })) }; }
function makeChart(canvas, ch){ const d = chartData(ch.range); if (!d) return null; const pie = ch.type === 'pie' || ch.type === 'doughnut', type = ch.type === 'hbar' ? 'bar' : ch.type === 'area' ? 'line' : ch.type;
  return new Chart(canvas, { type, data: { labels: d.labels, datasets: d.sets.slice(0, pie ? 1 : 10).map((s, j) => ({ label: s.label, data: ch.type === 'scatter' ? s.data.map((y, i) => ({ x: +d.labels[i] || i + 1, y })) : s.data, backgroundColor: pie ? d.labels.map((_, k) => PAL[k % PAL.length]) : PAL[j % PAL.length] + (ch.type === 'area' ? '66' : ''), borderColor: pie ? '#fff' : PAL[j % PAL.length], fill: ch.type === 'area', tension: .25, borderWidth: 2 })) },
    options: { responsive: false, animation: false, indexAxis: ch.type === 'hbar' ? 'y' : 'x', plugins: { title: { display: !!ch.title, text: ch.title }, legend: { display: pie || d.sets.length > 1 } } } }); }
const live = new Map();
function drawCharts(){ const L = host.querySelector('#ss-layer'); for (const [id, x] of live) { if (!S().charts.find(c => c.id === id)) { x.chart.destroy(); x.el.remove(); live.delete(id); } }
  for (const ch of S().charts) { let x = live.get(ch.id);
    if (!x) { const el = document.createElement('div'); el.className = 'ss-chart'; el.innerHTML = `<div class="ss-chh"><span>${esc(ch.title || 'Chart')}</span><button class="tb" data-ce title="Edit chart">✎</button><button class="tb" data-cd title="Delete chart">✕</button></div><canvas></canvas><i class="ss-chrz" title="Resize"></i>`; gridEl.append(el); x = { el, chart: null }; live.set(ch.id, x); wireChart(el, ch); }
    const key = JSON.stringify([ch.type, ch.title, ch.w, ch.h, chartData(ch.range)]); Object.assign(x.el.style, { left: ch.x * zoom + 'px', top: ch.y * zoom + 'px', width: ch.w * zoom + 'px', height: ch.h * zoom + 'px' });
    if (x.key !== key) { x.chart?.destroy(); const cv = x.el.querySelector('canvas'); cv.width = ch.w; cv.height = ch.h - 30; x.el.querySelector('.ss-chh span').textContent = ch.title || 'Chart'; x.chart = window.Chart ? makeChart(cv, ch) : null; x.key = key; } } }
function wireChart(el, ch){ el.addEventListener('pointerdown', e => { if (e.target.closest('button')) return; e.preventDefault(); e.stopPropagation(); const rz = e.target.classList.contains('ss-chrz'), x0 = e.clientX, y0 = e.clientY, o = { x: ch.x, y: ch.y, w: ch.w, h: ch.h }; snap();
    const mv = ev => { const dx = (ev.clientX - x0) / zoom, dy = (ev.clientY - y0) / zoom; if (rz) { ch.w = Math.max(200, o.w + dx); ch.h = Math.max(150, o.h + dy); } else { ch.x = Math.max(HW, o.x + dx); ch.y = Math.max(DH, o.y + dy); } drawCharts(); };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); autosave(); }; addEventListener('pointermove', mv); addEventListener('pointerup', up); });
  el.querySelector('[data-cd]').onclick = () => { snap(); S().charts = S().charts.filter(c => c !== ch); drawCharts(); autosave(); };
  el.querySelector('[data-ce]').onclick = async () => { const r = await T.wp.modal('Edit chart', `<label class="kf"><span>Title</span><input name="t" value="${esc(ch.title || '')}"></label><label class="kf"><span>Type</span><select name="ty">${['bar', 'hbar', 'line', 'area', 'pie', 'doughnut', 'scatter'].map(t => `<option value="${t}"${t === ch.type ? ' selected' : ''}>${{ bar: 'Column', hbar: 'Bar', line: 'Line', area: 'Area', pie: 'Pie', doughnut: 'Doughnut', scatter: 'Scatter' }[t]}</option>`).join('')}</select></label><label class="kf"><span>Data range</span><input name="rg" value="${esc(ch.range)}"></label>`, [['cancel', 'Cancel'], ['ok', 'Save', true]]);
    if (!r) return; snap(); ch.title = r.t; ch.type = r.ty; if (parseRange(r.rg)) ch.range = r.rg.toUpperCase(); drawCharts(); autosave(); }; }
async function insertChart(type){ const R = region(); if (R.r0 === R.r1 && R.c0 === R.c1) { status('Select the numbers to chart (with their headings) first.'); return; } await lib('chart'); snap();
  const b = cellBox(R.r0, R.c1 + 1) || { x: 400, y: 60 }; S().charts.push({ id: 'c' + Date.now().toString(36), type, range: addr(R.r0, R.c0) + ':' + addr(R.r1, R.c1), x: b.x + 20, y: b.y, w: 480, h: 300, title: typeof value(R.r0, R.c0) === 'string' && R.c1 === R.c0 + 1 ? display(R.r0, R.c0 + 1) : '' }); drawCharts(); autosave(); }

/* ---------- menus ---------- */
function placeMenu(m, anchor){ m.hidden = false; const r = anchor.getBoundingClientRect(); m.style.left = Math.max(6, Math.min(innerWidth - m.offsetWidth - 6, r.left)) + 'px'; m.style.top = Math.max(6, Math.min(innerHeight - m.offsetHeight - 6, r.bottom + 2)) + 'px'; }
function closeMenu(){ const m = host?.querySelector('#ss-menu'); if (m) { m.hidden = true; m.onclick = null; } }
const MENUS = {
  file: () => [['New workbook', 'new'], ['New from template…', 'tpl'], ['Open (Excel, CSV, OpenDocument)…', 'open'], '-', ['Save as Excel (.xlsx)', 'saveX'], ['Save this sheet as CSV', 'saveC'], ['Save as PDF', 'saveP'], ['Print or preview (as PDF)', 'print'], '-', ['Share…', 'share'], ['Send by WhatsApp', 'wa'], ['Send by email', 'mail'], '-', ['Put the selection into Word', 'toWord'], ['Back to the Word document', 'toDoc']],
  edit: () => [['Undo  Ctrl+Z', 'undo'], ['Redo  Ctrl+Y', 'redo'], '-', ['Cut  Ctrl+X', 'cut'], ['Copy  Ctrl+C', 'copy'], ['Paste  Ctrl+V', 'paste'], ['Paste values only', 'pasteV'], ['Paste formats only', 'pasteF'], ['Paste transposed', 'pasteT'], '-', ['Fill down  Ctrl+D', 'fillD'], ['Fill right  Ctrl+R', 'fillR'], ['Clear contents', 'clearc'], ['Clear formatting', 'clearf'], ['Clear all', 'cleara'], '-', ['Find and replace  Ctrl+F', 'find'], ['Select all  Ctrl+A', 'selall']],
  pastes: () => [['Paste values only', 'pasteV'], ['Paste formats only', 'pasteF'], ['Paste transposed', 'pasteT']],
  valign: () => [['Top', 'vt'], ['Middle', 'vm'], ['Bottom', 'vb']],
  borders: () => [['All borders', 'bdAll'], ['Outside borders', 'bdOut'], ['Thick outside', 'bdThick'], ['Bottom border', 'bdB'], ['Top border', 'bdT'], ['Left border', 'bdL'], ['Right border', 'bdR'], ['No border', 'bdNone']],
  insert: () => [['Insert rows above', 'insR'], ['Insert columns left', 'insC'], ['Insert sheet', 'addSheet']], delete: () => [['Delete rows', 'delR'], ['Delete columns', 'delC'], ['Delete sheet', 'delSheet']],
  format: () => [['Row height…', 'rowH'], ['Column width…', 'colW'], ['Autofit column width', 'autofit'], ['Hide rows (filter them out)', 'hideR'], '-', ['Sheet tab colour…', 'tabColor'], ['Rename sheet', 'renSheet']],
  fill: () => [['Down  Ctrl+D', 'fillD'], ['Right  Ctrl+R', 'fillR'], ['Series…', 'series']],
  autosum2: () => [['Sum', 'as:SUM'], ['Average', 'as:AVERAGE'], ['Count numbers', 'as:COUNT'], ['Max', 'as:MAX'], ['Min', 'as:MIN']],
  fcat: () => Object.keys(CATS).map(k => [k, 'cat:' + k]),
  sheet: () => [['Rename', 'renSheet'], ['Duplicate', 'dupSheet'], ['Tab colour…', 'tabColor'], ['Delete', 'delSheet']],
  context: () => [['Cut', 'cut'], ['Copy', 'copy'], ['Paste', 'paste'], ['Paste values only', 'pasteV'], '-', ['Insert rows above', 'insR'], ['Insert columns left', 'insC'], ['Delete rows', 'delR'], ['Delete columns', 'delC'], '-', ['Clear contents', 'clearc'], ['Sort A to Z', 'sortAZ'], ['Sort Z to A', 'sortZA'], ['Filter', 'filter'], '-', ['Insert note', 'note'], ['Drop-down list…', 'validation'], ['Conditional formatting…', 'cfdlg'], ['Put into Word', 'toWord']] };
function openMenu(id, anchor){ const items = MENUS[id]?.(); if (!items) return; const m = host.querySelector('#ss-menu');
  m.innerHTML = items.map(x => x === '-' ? '<hr>' : `<button class="mi" role="menuitem" data-run="${x[1]}">${esc(x[0])}</button>`).join(''); placeMenu(m, anchor);
  m.onclick = e => { const b = e.target.closest('[data-run]'); if (!b) return; e.stopPropagation(); closeMenu(); run(b.dataset.run); }; }

/* ---------- commands ---------- */
const bd = (fn) => styleSel((s, r, c) => { s.bd = { ...(s.bd || {}) }; fn(s.bd, r, c); if (!Object.values(s.bd).some(Boolean)) delete s.bd; });
async function run(x){ if (editing && !['undo', 'redo'].includes(x)) endEdit(true);
  const first = () => S().cells[addr(act.r, act.c)]?.s || {};
  switch (x) {
    case 'toDoc': return setOn(false);
    case 'undo': case 'redo': { const from = x === 'undo' ? undo : redo, to = x === 'undo' ? redo : undo; if (!from.length) return; to.push(JSON.stringify({ wb, sel })); const st = JSON.parse(from.pop()); wb = st.wb; sel = st.sel; act = { r: sel.r0, c: sel.c0 }; recalc(); draw(); autosave(); return; }
    case 'b': case 'i': case 'u': case 'st': case 'wrap': { const v = !first()[x]; return styleSel(s => { v ? s[x] = true : delete s[x]; }); }
    case 'al': case 'ac': case 'ar': { const k = x[1]; return styleSel(s => { s.al === k ? delete s.al : s.al = k; }); }
    case 'vt': case 'vm': case 'vb': return styleSel(s => { s.va = x[1]; });
    case 'nofill': return styleSel(s => { delete s.bg; });
    case 'dec+': case 'dec-': return styleSel((s, r, c) => { const v = value(r, c); if (typeof v !== 'number') return; const nf = s.nf || { t: 'number', d: (String(v).split('.')[1] || '').length }; nf.d = Math.max(0, Math.min(10, (nf.d ?? 2) + (x === 'dec+' ? 1 : -1))); if (nf.t === 'general') nf.t = 'number'; s.nf = { ...nf }; });
    case 'comma': return styleSel(s => { s.nf = { t: 'number', d: s.nf?.d ?? 2 }; });
    case 'merge': { const R = { ...sel }, rg = addr(R.r0, R.c0) + ':' + addr(R.r1, R.c1), ex = S().merges.findIndex(m => { const M = parseRange(m); return M.r0 <= R.r1 && M.r1 >= R.r0 && M.c0 <= R.c1 && M.c1 >= R.c0; }); snap();
      if (ex >= 0) { S().merges.splice(ex, 1); commit(); status('Unmerged.'); return; } if (R.r0 === R.r1 && R.c0 === R.c1) { undo.pop(); status('Select two or more cells to merge.'); return; }
      let kept = false; forSel((r, c, a) => { if (r === R.r0 && c === R.c0) return; if (S().cells[a]?.v !== undefined) kept = true; delete S().cells[a]; }); S().merges.push(rg); const c0 = S().cells[addr(R.r0, R.c0)] || {}; c0.s = { ...(c0.s || {}), al: 'c', va: 'm' }; S().cells[addr(R.r0, R.c0)] = c0; commit(); if (kept) status('Merged. Only the top-left value was kept.', 4000); return; }
    case 'bdAll': return bd(b => { b.t = b.r = b.b = b.l = 1; }); case 'bdNone': return bd(b => { delete b.t; delete b.r; delete b.b; delete b.l; });
    case 'bdOut': case 'bdThick': { const w = x === 'bdThick' ? 2 : 1, R = { ...sel }; return bd((b, r, c) => { if (r === R.r0) b.t = w; if (r === R.r1) b.b = w; if (c === R.c0) b.l = w; if (c === R.c1) b.r = w; }); }
    case 'bdB': return bd((b, r) => { if (r === sel.r1) b.b = 1; }); case 'bdT': return bd((b, r) => { if (r === sel.r0) b.t = 1; }); case 'bdL': return bd((b, r, c) => { if (c === sel.c0) b.l = 1; }); case 'bdR': return bd((b, r, c) => { if (c === sel.c1) b.r = 1; });
    case 'cut': case 'copy': { doCopy(null, x === 'cut'); try { const R = clampSel(); await navigator.clipboard.write([new ClipboardItem({ 'text/plain': new Blob([selTsv(R)], { type: 'text/plain' }), 'text/html': new Blob([selHtml(R)], { type: 'text/html' }) })]); } catch (e) {} return; }
    case 'paste': case 'pasteV': case 'pasteF': case 'pasteT': { let t = null, h = null; try { const items = await navigator.clipboard.read(); for (const it of items) { if (it.types.includes('text/html')) h = await (await it.getType('text/html')).text(); if (it.types.includes('text/plain')) t = await (await it.getType('text/plain')).text(); } } catch (e) { try { t = await navigator.clipboard.readText(); } catch (e2) { t = clip ? clip.tsv : null; } }
      if (t == null && !clip) { status('Nothing to paste. Use Ctrl+V if the clipboard is blocked.'); return; } return doPaste(t ?? clip?.tsv, h, { pasteV: 'values', pasteF: 'formats', pasteT: 'transpose' }[x]); }
    case 'painter': painter = JSON.parse(JSON.stringify(first())); host.classList.add('ss-painting'); status('Click or drag over the cells to paint the formatting. Esc to stop.', 5000); return;
    case 'clearc': snap(); forSel((r, c, a) => { const cell = S().cells[a]; if (cell) { delete cell.v; if (!cell.s && !cell.note) delete S().cells[a]; } }); return commit();
    case 'clearf': return styleSel(s => { for (const k in s) delete s[k]; });
    case 'cleara': snap(); forSel((r, c, a) => { delete S().cells[a]; delete S().dv[a]; }); return commit();
    case 'insR': return insertAt('r', sel.r0, sel.r1 - sel.r0 + 1); case 'insC': return insertAt('c', sel.c0, sel.c1 - sel.c0 + 1);
    case 'delR': return insertAt('r', sel.r0, -(Math.min(sel.r1, nRows) - sel.r0 + 1)); case 'delC': return insertAt('c', sel.c0, -(Math.min(sel.c1, nCols) - sel.c0 + 1));
    case 'rowH': case 'colW': { const isR = x === 'rowH', r = await T.wp.modal(isR ? 'Row height' : 'Column width', `<label class="kf"><span>${isR ? 'Height in pixels' : 'Width in pixels'}</span><input name="v" type="number" min="8" max="800" value="${isR ? rh(act.r) : cw(act.c)}"></label>`, [['cancel', 'Cancel'], ['ok', 'OK', true]]); if (!r?.v) return; snap(); if (isR) for (let rr = sel.r0; rr <= Math.min(sel.r1, nRows); rr++) S().rowH[rr] = +r.v; else for (let c = sel.c0; c <= Math.min(sel.c1, nCols); c++) S().colW[c] = +r.v; return commit(); }
    case 'autofit': snap(); for (let c = sel.c0; c <= Math.min(sel.c1, nCols - 1); c++) autofit(c, true); return commit();
    case 'hideR': { snap(); const R = { ...sel }; S().filter = { range: addr(Math.max(0, R.r0 - 1), 0) + ':' + addr(Math.max(R.r1, used()?.r1 ?? R.r1), nCols - 1), crit: {}, manual: true }; status('Use Filter on a header row to hide rows by value.', 5000); undo.pop(); S().filter = null; return; }
    case 'autosum': return autosum('SUM'); case 'today': snap(); setCell(act.r, act.c, new Date().toISOString().slice(0, 10)); return commit();
    case 'fillD': return fillDir('down'); case 'fillR': return fillDir('right');
    case 'series': { const r = await T.wp.modal('Fill a series', `<div class="kf-row"><label class="kf"><span>Start</span><input name="a" value="1"></label><label class="kf"><span>Step</span><input name="s" value="1"></label><label class="kf"><span>Count</span><input name="n" type="number" value="10" min="1" max="100000"></label></div><label class="kf"><span>Direction</span><select name="d"><option value="down">Down</option><option value="right">Right</option></select></label>`, [['cancel', 'Cancel'], ['ok', 'Fill', true]]); if (!r) return; snap(); const a = typed(r.a), s = +String(r.s).replace(',', '.') || 1;
      for (let i = 0; i < +r.n; i++) { const rr = r.d === 'down' ? act.r + i : act.r, cc = r.d === 'down' ? act.c : act.c + i; setCell(rr, cc, typeof a === 'number' ? a + s * i : r.a); if (typeof a === 'number' && i && S().cells[addr(act.r, act.c)]?.s) S().cells[addr(rr, cc)].s = S().cells[addr(act.r, act.c)].s; } return commit(); }
    case 'sortAZ': return sortBy(act.c, false); case 'sortZA': return sortBy(act.c, true); case 'sortdlg': return sortDialog();
    case 'filter': return toggleFilter(); case 'clearflt': if (S().filter) { snap(); S().filter.crit = {}; commit(); } return;
    case 'dedupe': return dedupe(); case 'split': return splitCols(); case 'validation': return validation(); case 'cfdlg': return cfDialog(); case 'clearcf': return clearCf();
    case 'find': return findDlg(); case 'selall': sel = { r0: 0, c0: 0, r1: nRows - 1, c1: nCols - 1 }; return drawSel();
    case 'fxdlg': return fxDialog(); case 'aifx': return aiFormula();
    case 'showf': showF = !showF; bar.querySelectorAll('[data-x=showf]').forEach(b => b.setAttribute('aria-pressed', String(showF))); return draw();
    case 'trace': { const errs = []; for (const a of Object.keys(S().cells)) { const p = parseAddr(a); if (isErr(value(p.r, p.c))) errs.push(a); } if (!errs.length) { status('No formula errors on this sheet. ✓', 4000); return; } const p = parseAddr(errs.sort((x, y) => parseAddr(x).r - parseAddr(y).r)[0]); act = p; sel = { r0: p.r, r1: p.r, c0: p.c, c1: p.c }; draw(); ensureVisible(); status(`${errs.length} cell${errs.length > 1 ? 's have' : ' has'} an error: ${errs.slice(0, 8).join(', ')}${errs.length > 8 ? '…' : ''}`, 9000); return; }
    case 'freezeTop': snap(); S().freeze = { r: 1, c: S().freeze.c }; return commit(); case 'freezeCol': snap(); S().freeze = { r: S().freeze.r, c: 1 }; return commit();
    case 'freezeSel': snap(); S().freeze = { r: act.r, c: act.c }; return commit(); case 'unfreeze': snap(); S().freeze = { r: 0, c: 0 }; return commit();
    case 'gridlines': grid = !grid; return draw(); case 'zoom+': zoom = Math.min(2, +(zoom + .1).toFixed(1)); return draw(); case 'zoom-': zoom = Math.max(.5, +(zoom - .1).toFixed(1)); return draw(); case 'zoom1': zoom = 1; return draw();
    case 'table': { const R = region(); snap(); for (let r = R.r0; r <= R.r1; r++) for (let c = R.c0; c <= R.c1; c++) { const a = addr(r, c), cell = S().cells[a] || {}; cell.s = { ...(cell.s || {}) }; if (r === R.r0) Object.assign(cell.s, { b: true, bg: '#4472c4', fc: '#ffffff' }); else if ((r - R.r0) % 2 === 0) cell.s.bg = '#d9e1f2'; else delete cell.s.bg; cell.s.bd = { t: 1, r: 1, b: 1, l: 1 }; cell.s.bdc = '#8ea9db'; S().cells[a] = cell; } S().filter = { range: addr(R.r0, R.c0) + ':' + addr(R.r1, R.c1), crit: {} }; return commit(); }
    case 'note': { const a = addr(act.r, act.c), cur = S().cells[a]?.note || ''; const r = await T.wp.modal('Note', `<label class="kf"><span>Note on ${a}</span><textarea name="n" rows="4">${esc(cur)}</textarea></label>`, [['cancel', 'Cancel'], ['ok', 'Save', true]]); if (!r) return; snap(); const cell = S().cells[a] || {}; if (r.n?.trim()) cell.note = r.n.trim(); else delete cell.note; S().cells[a] = cell; return commit(); }
    case 'link': { const a = addr(act.r, act.c), cur = S().cells[a]; const r = await T.wp.modal('Link', `<label class="kf"><span>Web address or email</span><input name="u" value="${esc(cur?.link || '')}" placeholder="https://…"></label><label class="kf"><span>Text to show</span><input name="t" value="${esc(cur ? display(act.r, act.c) : '')}"></label>`, [['cancel', 'Cancel'], ['ok', 'Save', true]]); if (!r) return; snap(); const cell = S().cells[a] || {}; if (r.u) { cell.link = /^(https?:|mailto:)/i.test(r.u) ? r.u : (r.u.includes('@') ? 'mailto:' : 'https://') + r.u; cell.v = r.t || r.u; cell.s = { ...(cell.s || {}), fc: '#0563c1', u: true }; } else delete cell.link; S().cells[a] = cell; return commit(); }
    case 'toWord': { const R = clampSel(); const html = selHtml(R).replace('<table>', '<table style="border-collapse:collapse">').replace(/<td style="/g, '<td style="border:1px solid #999;padding:2px 6px;'); setOn(false); setTimeout(() => { const ed = document.querySelector('#doc'); ed.focus(); try { T.wp?.restore?.(); } catch (e) {} if (!document.execCommand('insertHTML', false, html + '<p><br></p>')) ed.insertAdjacentHTML('beforeend', html); T.wp?.changed?.(); status('The table is in your document.', 4000); }, 80); return; }
    case 'addSheet': return addSheet(); case 'renSheet': return renameSheet(wb.cur); case 'dupSheet': return dupSheet(wb.cur); case 'delSheet': return deleteSheet(wb.cur);
    case 'tabColor': { const r = await T.wp.modal('Tab colour', `<input type="color" name="c" value="${S().tab || '#4472c4'}"> <label><input type="checkbox" name="none"> No colour</label>`, [['cancel', 'Cancel'], ['ok', 'OK', true]]); if (!r) return; snap(); S().tab = r.none ? '' : r.c; return commit(); }
    case 'new': if (!(await T.ask('Start a new, empty workbook? Save this one first if you need it.', 'New workbook'))) return; snap(); wb = { name: 'Book1', sheets: [blankSheet('Sheet1')], cur: 0 }; host.querySelector('#ss-name').value = 'Book1'; act = { r: 0, c: 0 }; sel = { r0: 0, c0: 0, r1: 0, c1: 0 }; return commit();
    case 'tpl': return templates();
    case 'open': { const i = Object.assign(document.createElement('input'), { type: 'file', accept: '.xlsx,.xlsm,.csv,.tsv,.txt,.ods,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv' }); i.onchange = () => i.files[0] && openFile(i.files[0]); i.click(); return; }
    case 'saveX': return busy('Saving…', async () => { const b = await xlsxBlob(); await T.save(b, fname('.xlsx')); });
    case 'saveC': return T.save(new Blob(['\ufeff' + csvText()], { type: 'text/csv' }), fname('.csv', S().name));
    case 'saveP': return busy('Making the PDF…', async () => T.save(await pdfBlob(), fname('.pdf')));
    case 'print': return busy('Preparing to print…', async () => { const b = new Uint8Array(await (await pdfBlob()).arrayBuffer()); setOn(false); T.setMode('pdf'); await T.openPdfData(b, fname('.pdf')); status('Here is how it will print. Use Print in the PDF toolbar.', 7000); });
    case 'share': return T.share({ name: wb.name, text: wb.name, make: { xlsx: { label: 'Excel (.xlsx)', build: async () => ({ blob: await xlsxBlob(), filename: fname('.xlsx') }) }, pdf: { label: 'PDF', build: async () => ({ blob: await pdfBlob(), filename: fname('.pdf') }) }, csv: { label: 'CSV (this sheet)', build: async () => ({ blob: new Blob(['\ufeff' + csvText()], { type: 'text/csv' }), filename: fname('.csv', S().name) }) } } });
    case 'wa': case 'mail': return busy('Preparing…', async () => { const s = await import('./sendto.js'), b = await xlsxBlob(); x === 'wa' ? await s.whatsapp(b, fname('.xlsx'), wb.name) : await s.email(b, fname('.xlsx'), wb.name, `Please find attached ${wb.name}.`); });
    default: if (x.startsWith('chart:')) return insertChart(x.slice(6)); if (x.startsWith('as:')) return autosum(x.slice(3)); if (x.startsWith('cat:')) return fxDialog(x.slice(4));
  } }
const busy = async (m, fn) => { status(m, 0); try { await fn(); status(''); } catch (e) { console.error(e); status(e.message || String(e), 9000); } };
const fname = (ext, part) => (wb.name || 'Book1').replace(/[^\p{L}\p{N} _.-]+/gu, ' ').trim() + (part ? ' - ' + part.replace(/[^\p{L}\p{N} _.-]+/gu, ' ') : '') + ext;
function autofit(c, noSnap){ const g = document.createElement('canvas').getContext('2d'); let w = 40; for (const [a, cell] of Object.entries(S().cells)) { const p = parseAddr(a); if (p.c !== c) continue; g.font = `${cell.s?.b ? 700 : 400} ${(cell.s?.fs || 11) * 1.333}px system-ui, sans-serif`; w = Math.max(w, g.measureText(display(p.r, p.c)).width + 16); } if (!noSnap) snap(); S().colW[c] = Math.min(600, Math.ceil(w)); if (!noSnap) commit(); }
function applyPainter(p){ snap(); const R = dragMode ? sel : { r0: p.r, r1: p.r, c0: p.c, c1: p.c }; for (let r = R.r0; r <= R.r1; r++) for (let c = R.c0; c <= R.c1; c++) { const a = addr(r, c), cell = S().cells[a] || {}; cell.s = JSON.parse(JSON.stringify(painter)); if (!Object.keys(cell.s).length) delete cell.s; S().cells[a] = cell; } painter = null; host.classList.remove('ss-painting'); act = p; sel = R; commit(); }

/* ---------- templates ---------- */
const TPL = {
  budget: ['Monthly budget', s => { const rows = [['Monthly budget', ''], ['', ''], ['Income', 'Amount'], ['Salary', 3000], ['Other income', 200], ['Total income', '=SUM(B4:B5)'], ['', ''], ['Expenses', 'Amount'], ['Rent or mortgage', 1100], ['Utilities', 180], ['Groceries', 450], ['Transport', 220], ['Phone and internet', 90], ['Insurance', 150], ['Savings', 300], ['Other', 120], ['Total expenses', '=SUM(B9:B16)'], ['', ''], ['Left over', '=B6-B17']];
    rows.forEach((r, i) => r.forEach((v, j) => put(s, i, j, v))); bold(s, ['A1', 'A3', 'B3', 'A6', 'B6', 'A8', 'B8', 'A17', 'B17', 'A19', 'B19']); cur(s, 'B4:B19'); s.colW = { 0: 200, 1: 130 }; s.cells.A1.s.fs = 16; s.cf.push({ range: 'B19', t: 'lt', a: 0, bg: '#ffc7ce', fc: '#9c0006' }); }],
  invoice: ['Invoice', s => { const rows = [['INVOICE', '', '', ''], ['Your business name', '', 'Invoice no.', 'INV-001'], ['Address, phone, email', '', 'Date', new Date().toISOString().slice(0, 10)], ['', '', 'Due', '=D3+30'], ['Bill to:', '', '', ''], ['Customer name', '', '', ''], ['', '', '', ''], ['Description', 'Qty', 'Unit price', 'Amount'], ['Service or item', 1, 100, '=B9*C9'], ['', '', '', '=B10*C10'], ['', '', '', '=B11*C11'], ['', '', '', '=B12*C12'], ['', '', 'Subtotal', '=SUM(D9:D12)'], ['', '', 'Tax rate', 0.15], ['', '', 'Tax', '=D13*D14'], ['', '', 'Total', '=D13+D15']];
    rows.forEach((r, i) => r.forEach((v, j) => put(s, i, j, v))); bold(s, ['A1', 'A5', 'A8', 'B8', 'C8', 'D8', 'C16', 'D16']); s.cells.A1.s.fs = 20; cur(s, 'C9:D13'); cur(s, 'D15:D16'); s.cells.D14.s = { nf: { t: 'percent', d: 0 } }; for (const a of ['D3', 'D4']) s.cells[a].s = { nf: { t: 'date' } }; s.colW = { 0: 260, 1: 70, 2: 110, 3: 120 }; for (const a of ['A8', 'B8', 'C8', 'D8']) s.cells[a].s.bg = '#d9e1f2'; }],
  loan: ['Loan calculator', s => { const rows = [['Loan calculator', ''], ['Loan amount', 25000], ['Yearly interest rate', 0.07], ['Years', 5], ['Payments per year', 12], ['', ''], ['Payment', '=PMT(B3/B5,B4*B5,-B2)'], ['Total paid', '=B7*B4*B5'], ['Total interest', '=B8-B2'], ['', ''], ['No.', 'Payment', 'Interest', 'Principal', 'Balance']];
    rows.forEach((r, i) => r.forEach((v, j) => put(s, i, j, v))); for (let k = 1; k <= 60; k++) { const r = 11 + k - 1, R = r + 1; put(s, r, 0, k); put(s, r, 1, `=IF(A${R}<=$B$4*$B$5,$B$7,0)`); put(s, r, 2, k === 1 ? `=B2*$B$3/$B$5` : `=E${R - 1}*$B$3/$B$5`); put(s, r, 3, `=B${R}-C${R}`); put(s, r, 4, k === 1 ? `=$B$2-D${R}` : `=E${R - 1}-D${R}`); }
    bold(s, ['A1', 'A7', 'B7', 'A11', 'B11', 'C11', 'D11', 'E11']); s.cells.A1.s.fs = 16; cur(s, 'B2'); cur(s, 'B7:B9'); cur(s, 'B12:E71'); s.cells.B3.s = { nf: { t: 'percent', d: 2 } }; s.colW = { 0: 180, 1: 120, 2: 120, 3: 120, 4: 130 }; s.freeze = { r: 11, c: 0 }; }],
  timesheet: ['Timesheet', s => { put(s, 0, 0, 'Timesheet'); ['Date', 'Start', 'End', 'Break (min)', 'Hours'].forEach((h, j) => put(s, 2, j, h)); for (let i = 0; i < 7; i++) { const R = 4 + i; put(s, 3 + i, 0, `=TODAY()-WEEKDAY(TODAY(),3)+${i}`); put(s, 3 + i, 4, `=IF(C${R}="","",ROUND((C${R}-B${R})*24-D${R}/60,2))`); s.cells[addr(3 + i, 0)].s = { nf: { t: 'date', s: 'long' } }; }
    put(s, 10, 3, 'Total'); put(s, 10, 4, '=SUM(E4:E10)'); bold(s, ['A1', 'A3', 'B3', 'C3', 'D3', 'E3', 'D11', 'E11']); s.cells.A1.s.fs = 16; s.colW = { 0: 220, 1: 90, 2: 90, 3: 100, 4: 90 }; }],
  tracker: ['To-do tracker', s => { ['Task', 'Owner', 'Due', 'Status', 'Notes'].forEach((h, j) => put(s, 0, j, h)); bold(s, ['A1', 'B1', 'C1', 'D1', 'E1']); for (let r = 1; r < 30; r++) s.dv[addr(r, 3)] = { list: 'Not started, In progress, Done, Blocked', strict: true }; s.cf.push({ range: 'D2:D30', t: 'eq', a: 'Done', bg: '#c6efce', fc: '#006100' }, { range: 'D2:D30', t: 'eq', a: 'Blocked', bg: '#ffc7ce', fc: '#9c0006' }); s.colW = { 0: 260, 1: 120, 2: 110, 3: 120, 4: 260 }; s.freeze = { r: 1, c: 0 }; s.filter = { range: 'A1:E30', crit: {} }; }] };
function put(s, r, c, v){ if (v === '' || v == null) return; s.cells[addr(r, c)] = { v: typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) ? typed(v) : v, s: {} }; }
const bold = (s, as) => as.forEach(a => { s.cells[a] ||= {}; s.cells[a].s = { ...(s.cells[a].s || {}), b: true }; });
const cur = (s, rg) => { const R = parseRange(rg); for (let r = R.r0; r <= R.r1; r++) for (let c = R.c0; c <= R.c1; c++) { const a = addr(r, c); s.cells[a] ||= {}; s.cells[a].s = { ...(s.cells[a].s || {}), nf: { t: 'currency', d: 2, c: DEFAULT_CUR } }; } };
async function templates(){ const r = await T.wp.modal('New from a template', `<label class="kf"><span>Template</span><select name="t">${Object.entries(TPL).map(([k, [n]]) => `<option value="${k}">${n}</option>`).join('')}</select></label><p class="muted">Money is shown in ${DEFAULT_CUR}; change it with Home › Number › Currency.</p>`, [['cancel', 'Cancel'], ['ok', 'Create', true]]);
  if (!r?.t) return; snap(); const [name, fn] = TPL[r.t], s = blankSheet(name); fn(s); for (const cell of Object.values(s.cells)) if (cell.s && !Object.keys(cell.s).length) delete cell.s; wb.sheets.push(s); switchSheet(wb.sheets.length - 1); status(`${name} added as a new sheet.`, 4000); }

/* ---------- Excel, CSV and OpenDocument files ---------- */
const argb = h => 'FF' + String(h || '#000000').replace('#', '').toUpperCase().padStart(6, '0').slice(-6);
const hexOf = c => c?.argb ? '#' + c.argb.slice(-6).toLowerCase() : c?.theme != null ? null : null;
function numFmt(nf){ if (!nf) return undefined; const d = nf.d ?? 2, z = d ? '.' + '0'.repeat(d) : '';
  if (nf.t === 'number') return (nf.g === false ? '0' : '#,##0') + z; if (nf.t === 'percent') return '0' + z + '%'; if (nf.t === 'sci') return '0' + z + 'E+00'; if (nf.t === 'text') return '@';
  if (nf.t === 'currency' || nf.t === 'accounting') { let sym = nf.c || DEFAULT_CUR; try { sym = new Intl.NumberFormat(LOCALE, { style: 'currency', currency: nf.c || DEFAULT_CUR, currencyDisplay: 'narrowSymbol' }).formatToParts(1).find(p => p.type === 'currency')?.value || sym; } catch (e) {} const q = `"${sym}"`; return nf.t === 'accounting' ? `${q}#,##0${z};(${q}#,##0${z})` : `${q}#,##0${z};-${q}#,##0${z}`; }
  if (nf.t === 'date') return nf.s === 'long' ? 'd mmmm yyyy' : nf.s === 'iso' ? 'yyyy-mm-dd' : /^en-US/.test(LOCALE) ? 'mm/dd/yyyy' : 'dd/mm/yyyy'; if (nf.t === 'time') return 'hh:mm'; if (nf.t === 'datetime') return (/^en-US/.test(LOCALE) ? 'mm/dd/yyyy' : 'dd/mm/yyyy') + ' hh:mm'; }
function fromNumFmt(f){ if (!f || f === 'General') return undefined; const d = (f.match(/\.(0+)/) || [, ''])[1].length;
  if (/%/.test(f)) return { t: 'percent', d }; if (/E\+/i.test(f)) return { t: 'sci', d }; if (f === '@') return { t: 'text' };
  if (/[dy]/i.test(f.replace(/"[^"]*"/g, '')) && !/#|0\.0/.test(f)) return { t: /h/i.test(f) ? 'datetime' : 'date', s: /mmmm/.test(f) ? 'long' : undefined }; if (/^\[?h+\]?:mm/i.test(f)) return { t: 'time' };
  const sym = (f.match(/"([^"0#]+)"|\[\$([^\]-]+)/) || [])[1] || (f.match(/[$€£¥₹₦₱₩₫₺₽₴₪฿]/) || [])[0];
  if (sym) { const symOf = c => { try { return new Intl.NumberFormat('en', { style: 'currency', currency: c, currencyDisplay: 'narrowSymbol' }).formatToParts(1).find(p => p.type === 'currency').value; } catch (e) { return ''; } };
    const code = (symOf(DEFAULT_CUR) === sym.trim() ? DEFAULT_CUR : SYM[sym.trim()]) || CURRENCIES.find(c => { try { return new Intl.NumberFormat('en', { style: 'currency', currency: c, currencyDisplay: 'narrowSymbol' }).formatToParts(1).find(p => p.type === 'currency').value === sym.trim(); } catch (e) { return false; } }) || (sym.trim().length === 3 ? sym.trim().toUpperCase() : DEFAULT_CUR); return { t: /\(/.test(f) ? 'accounting' : 'currency', d, c: CURRENCIES.includes(code) ? code : DEFAULT_CUR }; }
  if (/[#0]/.test(f)) return { t: 'number', d, g: /,/.test(f) }; return undefined; }
async function xlsxBlob(){ await lib('exceljs'); const x = new ExcelJS.Workbook(); x.creator = 'Termite'; x.created = new Date();
  try { const P = await import('./privacy.js'); if (P.always()) { x.creator = ''; x.lastModifiedBy = ''; } } catch (e) {}
  for (const [si, sh] of wb.sheets.entries()) { const ws = x.addWorksheet(sh.name.slice(0, 31), { views: [sh.freeze.r || sh.freeze.c ? { state: 'frozen', xSplit: sh.freeze.c, ySplit: sh.freeze.r } : {}], properties: sh.tab ? { tabColor: { argb: argb(sh.tab) } } : {} });
    for (const [c, w] of Object.entries(sh.colW)) ws.getColumn(+c + 1).width = Math.round(w / 7 * 100) / 100; for (const [r, h] of Object.entries(sh.rowH)) ws.getRow(+r + 1).height = h * .75;
    for (const [a, cell] of Object.entries(sh.cells)) { const xc = ws.getCell(a), p = parseAddr(a), s = cell.s || {};
      if (typeof cell.v === 'string' && cell.v[0] === '=') { const v = valueAt(si, p.r, p.c); xc.value = { formula: cell.v.slice(1), result: isErr(v) ? { error: v.err } : v }; }
      else if (typeof cell.v === 'number' && /date/.test(s.nf?.t || '')) xc.value = fromSerial(cell.v);
      else if (cell.link) xc.value = { text: String(cell.v ?? cell.link), hyperlink: cell.link }; else if (cell.v !== undefined) xc.value = cell.v;
      if (s.b || s.i || s.u || s.st || s.fs || s.fc) xc.font = { bold: !!s.b, italic: !!s.i, underline: !!s.u, strike: !!s.st, size: s.fs || 11, ...(s.fc ? { color: { argb: argb(s.fc) } } : {}) };
      if (s.bg) xc.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(s.bg) } };
      if (s.al || s.va || s.wrap) xc.alignment = { horizontal: { l: 'left', c: 'center', r: 'right' }[s.al], vertical: { t: 'top', m: 'middle', b: 'bottom' }[s.va], wrapText: !!s.wrap };
      if (s.bd) { const b = {}; for (const [k, n] of [['t', 'top'], ['r', 'right'], ['b', 'bottom'], ['l', 'left']]) if (s.bd[k]) b[n] = { style: s.bd[k] === 2 ? 'medium' : 'thin', color: { argb: argb(s.bdc || '#000000') } }; xc.border = b; }
      const nf = numFmt(s.nf); if (nf) xc.numFmt = nf; if (cell.note) xc.note = cell.note; }
    for (const m of sh.merges) try { ws.mergeCells(m); } catch (e) {}
    if (sh.filter) ws.autoFilter = sh.filter.range;
    for (const [a, d] of Object.entries(sh.dv)) ws.getCell(a).dataValidation = { type: 'list', allowBlank: true, showErrorMessage: d.strict, formulae: [d.list.startsWith('=') ? d.list.slice(1) : `"${d.list.split(/[,;]/).map(s => s.trim()).join(',')}"`] };
    for (const r of sh.cf) { const st = { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: argb(r.bg) } }, font: { color: { argb: argb(r.fc) } } };
      const rule = r.t === 'bar' ? { type: 'dataBar', cfvo: [{ type: 'min' }, { type: 'max' }], color: { argb: argb(r.color) } } : r.t === 'scale' ? { type: 'colorScale', cfvo: [{ type: 'min' }, { type: 'percentile', value: 50 }, { type: 'max' }], color: [{ argb: 'FFF8696B' }, { argb: 'FFFFEB84' }, { argb: 'FF63BE7B' }] }
        : r.t === 'dup' ? { type: 'duplicateValues', style: st } : r.t === 'text' ? { type: 'containsText', operator: 'containsText', text: String(r.a), style: st } : r.t === 'top' || r.t === 'bottom' ? { type: 'top10', rank: +r.a || 10, bottom: r.t === 'bottom', style: st }
        : r.t === 'blank' ? { type: 'expression', formulae: [`LEN(TRIM(${r.range.split(':')[0]}))=0`], style: st } : r.t === 'err' ? { type: 'expression', formulae: [`ISERROR(${r.range.split(':')[0]})`], style: st }
        : { type: 'cellIs', operator: { gt: 'greaterThan', lt: 'lessThan', between: 'between', eq: 'equal' }[r.t], formulae: r.t === 'between' ? [+r.a, +r.b] : [isNaN(+r.a) ? `"${r.a}"` : +r.a], style: st };
      try { ws.addConditionalFormatting({ ref: r.range, rules: [{ priority: 1, ...rule }] }); } catch (e) {} }
    if (sh.charts.length) { await lib('chart'); for (const ch of sh.charts) { const cv = document.createElement('canvas'); cv.width = ch.w * 2; cv.height = (ch.h - 30) * 2; const c = makeChart(cv, { ...ch, title: ch.title || 'Chart' }); if (!c) continue; c.options.devicePixelRatio = 1; c.update(); const data = cv.toDataURL('image/png'); c.destroy();
        const id = x.addImage({ base64: data, extension: 'png' }); const col = colLeft.findIndex(l => l > ch.x - HW) - 1, row = Math.max(0, Math.round((ch.y - DH) / DH)); ws.addImage(id, { tl: { col: Math.max(0, col), row }, ext: { width: ch.w, height: ch.h - 30 } }); } } }
  return new Blob([await x.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }); }
async function readXlsx(buf){ await lib('exceljs'); const x = new ExcelJS.Workbook(); await x.xlsx.load(buf); const out = { name: 'Book1', sheets: [], cur: 0 };
  x.eachSheet(ws => { const sh = blankSheet(ws.name); const v0 = ws.views?.[0]; if (v0?.state === 'frozen') sh.freeze = { r: v0.ySplit || 0, c: v0.xSplit || 0 }; if (ws.properties?.tabColor?.argb) sh.tab = '#' + ws.properties.tabColor.argb.slice(-6);
    ws.columns?.forEach((col, i) => { if (col?.width && Math.abs(col.width - 8.43) > .2) sh.colW[i] = Math.round(col.width * 7); });
    ws.eachRow({ includeEmpty: false }, (row, rn) => { if (row.height && Math.abs(row.height - 15) > 1) sh.rowH[rn - 1] = Math.round(row.height / .75);
      row.eachCell({ includeEmpty: false }, (xc, cn) => { const a = addr(rn - 1, cn - 1), cell = {}, raw = xc.value; let v;
        if (raw && typeof raw === 'object') { if ('formula' in raw || 'sharedFormula' in raw) v = raw.formula ? '=' + raw.formula : (raw.result ?? ''); else if (raw instanceof Date) v = toSerial(raw); else if ('richText' in raw) v = raw.richText.map(t => t.text).join(''); else if ('hyperlink' in raw) { v = raw.text?.richText ? raw.text.richText.map(t => t.text).join('') : raw.text; cell.link = raw.hyperlink; } else if ('error' in raw) v = raw.error; else v = raw.result ?? ''; }
        else v = raw; if (xc.formula && !(typeof v === 'string' && v[0] === '=')) v = '=' + xc.formula;
        if (v !== '' && v != null) cell.v = v; const s = {}, f = xc.font || {}, al = xc.alignment || {}, fill = xc.fill, bd2 = xc.border || {};
        if (f.bold) s.b = true; if (f.italic) s.i = true; if (f.underline) s.u = true; if (f.strike) s.st = true; if (f.size && f.size !== 11) s.fs = f.size; const fc = hexOf(f.color); if (fc && fc !== '#000000') s.fc = fc;
        if (fill?.type === 'pattern' && fill.pattern === 'solid') { const bg = hexOf(fill.fgColor); if (bg && bg !== '#ffffff') s.bg = bg; }
        if (al.horizontal) s.al = { left: 'l', center: 'c', centerContinuous: 'c', right: 'r' }[al.horizontal]; if (al.vertical) s.va = { top: 't', middle: 'm', center: 'm', bottom: 'b' }[al.vertical]; if (al.wrapText) s.wrap = true;
        const b = {}; for (const [k, n] of [['t', 'top'], ['r', 'right'], ['b', 'bottom'], ['l', 'left']]) if (bd2[n]?.style) b[k] = /medium|thick|double/.test(bd2[n].style) ? 2 : 1; if (Object.keys(b).length) s.bd = b;
        const nf = fromNumFmt(xc.numFmt); if (nf) s.nf = nf; else if (raw instanceof Date) s.nf = { t: 'date' };
        for (const k of Object.keys(s)) if (s[k] === undefined) delete s[k]; if (Object.keys(s).length) cell.s = s; if (xc.note) cell.note = typeof xc.note === 'string' ? xc.note : xc.note.texts?.map(t => t.text).join('') || '';
        if (xc.dataValidation?.type === 'list') { const fm = xc.dataValidation.formulae?.[0] || ''; sh.dv[a] = { list: /^"/.test(fm) ? fm.replace(/^"|"$/g, '') : '=' + fm, strict: xc.dataValidation.showErrorMessage !== false }; }
        if (Object.keys(cell).length) sh.cells[a] = cell; }); });
    for (const m of Object.keys(ws._merges || {})) { const mm = ws._merges[m]; const rg = mm?.model ? addr(mm.model.top - 1, mm.model.left - 1) + ':' + addr(mm.model.bottom - 1, mm.model.right - 1) : null; if (rg) sh.merges.push(rg); }
    if (ws.autoFilter) sh.filter = { range: typeof ws.autoFilter === 'string' ? ws.autoFilter : `${ws.autoFilter.from}:${ws.autoFilter.to}`, crit: {} };
    out.sheets.push(sh); });
  if (!out.sheets.length) out.sheets.push(blankSheet('Sheet1')); return out; }
async function readOds(buf){ await lib('jszip'); const z = await JSZip.loadAsync(buf), xml = new DOMParser().parseFromString(await z.file('content.xml').async('string'), 'application/xml'), NS = 'urn:oasis:names:tc:opendocument:xmlns:table:1.0', OF = 'urn:oasis:names:tc:opendocument:xmlns:office:1.0';
  const out = { name: 'Book1', sheets: [], cur: 0 };
  for (const t of xml.getElementsByTagNameNS(NS, 'table')) { const sh = blankSheet(t.getAttributeNS(NS, 'name') || 'Sheet' + (out.sheets.length + 1)); let r = 0;
    for (const row of [...t.getElementsByTagNameNS(NS, 'table-row')]) { const rep = Math.min(+row.getAttributeNS(NS, 'number-rows-repeated') || 1, 5000); let c = 0, any = false; const cells = [];
      for (const cel of row.children) { if (cel.localName !== 'table-cell' && cel.localName !== 'covered-table-cell') continue; const n = Math.min(+cel.getAttributeNS(NS, 'number-columns-repeated') || 1, 1024), type = cel.getAttributeNS(OF, 'value-type'), fm = cel.getAttributeNS(NS, 'formula');
        let v = fm ? '=' + fm.replace(/^of:=/, '').replace(/\[\.?([A-Z]+\d+)(?::\.?([A-Z]+\d+))?\]/g, (m, a, b) => b ? a + ':' + b : a).replace(/\[\$?'?([^'.\]]+)'?\.([A-Z]+\d+)\]/g, "'$1'!$2").replace(/;/g, ',') : type === 'float' || type === 'currency' || type === 'percentage' ? +cel.getAttributeNS(OF, 'value') : type === 'date' ? toSerial(new Date(cel.getAttributeNS(OF, 'date-value'))) : type === 'boolean' ? cel.getAttributeNS(OF, 'boolean-value') === 'true' : [...cel.getElementsByTagName('text:p')].map(p => p.textContent).join('\n') || [...cel.children].filter(x => x.localName === 'p').map(p => p.textContent).join('\n');
        const s = type === 'percentage' ? { nf: { t: 'percent', d: 0 } } : type === 'currency' ? { nf: { t: 'currency', d: 2, c: cel.getAttributeNS(OF, 'currency') || DEFAULT_CUR } } : type === 'date' ? { nf: { t: 'date' } } : null;
        const cs = +cel.getAttributeNS(NS, 'number-columns-spanned') || 1, rs = +cel.getAttributeNS(NS, 'number-rows-spanned') || 1; if (cs > 1 || rs > 1) sh.merges.push(addr(r, c) + ':' + addr(r + rs - 1, c + cs - 1));
        for (let k = 0; k < n; k++) { if (v !== '' && v != null) { cells.push([c, { v, ...(s ? { s } : {}) }]); any = true; } c++; } }
      if (any) for (let k = 0; k < rep; k++) for (const [cc, cell] of cells) sh.cells[addr(r + k, cc)] = JSON.parse(JSON.stringify(cell)); r += rep; if (r > 100000) break; }
    out.sheets.push(sh); }
  if (!out.sheets.length) out.sheets.push(blankSheet('Sheet1')); return out; }
function csvText(){ const u = used(); if (!u) return ''; const sep = DEC === ',' ? ';' : ','; const rows = []; for (let r = 0; r <= u.r1; r++) { const row = []; for (let c = 0; c <= u.c1; c++) { const t = display(r, c); row.push(new RegExp(`[${sep}"\\n]`).test(t) ? '"' + t.replace(/"/g, '""') + '"' : t); } rows.push(row.join(sep)); } return rows.join('\r\n'); }
function sheetHtml(si){ const keep = wb.cur; wb.cur = si; const u = used(); if (!u) { wb.cur = keep; return ''; } const sh = S(); let h = `<h3>${esc(sh.name)}</h3><table style="border-collapse:collapse;font-size:9pt">`;
  for (let r = 0; r <= u.r1; r++) { h += '<tr>'; for (let c = 0; c <= u.c1; c++) { const m = mergeAt(r, c); if (m && (m.r0 !== r || m.c0 !== c)) continue; const cell = sh.cells[addr(r, c)], v = cell ? value(r, c) : '';
      h += `<td${m ? ` colspan="${m.c1 - m.c0 + 1}" rowspan="${m.r1 - m.r0 + 1}"` : ''} style="border:1px solid #d0d7de;padding:2px 5px;${typeof v === 'number' ? 'text-align:right;' : ''}${cellCss(cell?.s, cfStyle(r, c, v))}">${esc(display(r, c))}</td>`; } h += '</tr>'; }
  wb.cur = keep; return h + '</table>'; }
async function pdfBlob(){ const html = wb.sheets.map((_, i) => sheetHtml(i)).filter(Boolean).join('<p style="page-break-after:always"></p>') || '<p>(Empty workbook)</p>', ed = document.querySelector('#doc'), keep = ed.innerHTML, nameEl = document.querySelector('#w-name'), keepName = nameEl?.value;
  T.writer.load(`<h1 style="font-size:14pt">${esc(wb.name)}</h1>` + html, fname('.docx')); try { return await T.writer.pdfBlob(); } finally { ed.innerHTML = keep; if (nameEl && keepName != null) { nameEl.value = keepName; nameEl.dispatchEvent(new Event('change')); } } }

/** Open a spreadsheet file (.xlsx, .xlsm, .csv, .tsv, .txt, .ods). */
export async function openFile(f){ if (!built) buildUI(); setOn(true); status('Opening ' + f.name + '…', 0);
  try { const name = f.name.replace(/\.[^.]+$/, ''), buf = await f.arrayBuffer();
    if (/\.(xlsx|xlsm)$/i.test(f.name)) wb = await readXlsx(buf); else if (/\.ods$/i.test(f.name)) wb = await readOds(buf);
    else if (/\.xls$/i.test(f.name)) { status('That is the old Excel 97–2003 (.xls) format. In Excel or LibreOffice, save it as .xlsx, then open it here.', 10000); return; }
    else { let text = new TextDecoder('utf-8').decode(buf); if (text.includes('\ufffd')) text = new TextDecoder('windows-1252').decode(buf); text = text.replace(/^\ufeff/, ''); const rows = parseDelimited(text, /\.tsv$/i.test(f.name) ? '\t' : null);
      const sh = blankSheet(name.slice(0, 31) || 'Sheet1'); rows.forEach((row, r) => row.forEach((t, c) => { if (t === '') return; const cell = {}; const v = typed(t, cell); if (v !== '') sh.cells[addr(r, c)] = { ...cell, v }; })); if (rows.length > 1) { sh.freeze = { r: 1, c: 0 }; for (let c = 0; c < (rows[0] || []).length; c++) { const a = addr(0, c); if (sh.cells[a]) sh.cells[a].s = { ...(sh.cells[a].s || {}), b: true }; } } wb = { name, sheets: [sh], cur: 0 }; }
    wb.name = name; host.querySelector('#ss-name').value = name; undo = []; redo = []; act = { r: 0, c: 0 }; sel = { r0: 0, c0: 0, r1: 0, c1: 0 }; gridEl.scrollTo(0, 0); recalc(); if (wb.sheets.some(s => s.charts?.length)) await lib('chart'); draw(); autosave();
    const n = wb.sheets.reduce((a, s) => a + Object.keys(s.cells).length, 0); status(`Opened ${f.name}: ${wb.sheets.length} sheet${wb.sheets.length > 1 ? 's' : ''}, ${n.toLocaleString(LOCALE)} cells.`, 5000); }
  catch (e) { console.error(e); status('Couldn\'t open that spreadsheet: ' + (e.message || e), 9000); } }

/** Show or hide the spreadsheet (it lives in Word mode). */
export async function setOn(v){ if (v && !built) buildUI(); on = !!v; try { localStorage.setItem('termite.sheetOn', on ? '1' : ''); } catch (e) {}
  document.body.classList.toggle('ss-on', on); const w = !$('#wstage').classList.contains('hide') || !host.classList.contains('hide');
  host.classList.toggle('hide', !on || !w); $('#wbar').classList.toggle('hide', on || !w); $('#wstage').classList.toggle('hide', on || !w);
  if (on) { if (!restored) { restored = true; try { const s = await dbGet('current'); if (s) { wb = JSON.parse(s); host.querySelector('#ss-name').value = wb.name || 'Book1'; } } catch (e) {} }
    if (wb.sheets.some(s => s.charts?.length)) await lib('chart').catch(() => {}); draw(); setTimeout(() => gridEl.focus({ preventScroll: true }), 30); document.title = (wb.name || 'Book1') + ' · Spreadsheet · Termite'; } }
let restored = false;
export const isOn = () => on;
/** Called when Termite switches modes, so the sheet only shows in Word mode. */
export function mode(m){ if (!built) return; host.classList.toggle('hide', m !== 'write' || !on); if (m === 'write' && on) { $('#wbar').classList.add('hide'); $('#wstage').classList.add('hide'); draw(); } }
export const api = { get wb(){ return wb; }, set wb(v){ wb = v; recalc(); draw(); }, value, display, run, setCell: (a, v) => { const p = parseAddr(a); setCell(p.r, p.c, v); commit(); }, xlsxBlob, readXlsx, readOds, csvText, typed, show, moveRefs, select: (rg) => { const R = parseRange(rg); sel = R; act = { r: R.r0, c: R.c0 }; drawSel(); }, sortBy, fillSeries, doPaste, get sel(){ return sel; } };
