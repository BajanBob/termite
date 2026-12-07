// Termite Edit PDF: click any line of text on a page and change it in place, like Acrobat's Edit PDF.
// The original letters are taken out of the page's content (not just covered), the new text is drawn in a matching
// standard font, size and colour, and any language the fonts can't draw is drawn as a sharp picture instead.
const T = window.termite, $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const status = (m, ms) => T.status(m, ms);
const PL = () => new Promise((res, rej) => { if (window.PDFLib) return res(window.PDFLib); const s = document.createElement('script'); s.src = 'lib/pdf-lib.js'; s.onload = () => res(window.PDFLib); s.onerror = () => rej(new Error('Could not load PDF tools')); document.head.append(s); });

let on = false, bar = null, armedAdd = false, active = null;
const lines = new Map();   // page -> [{ id, x1, x2, y1, y2, base, size, text, font }]
const edits = new Map();   // id -> { page, line, text, deleted, size, bold, italic, color, bg, family }
const added = [];          // { id, page, x, base, size, text, bold, italic, color, family }
let seq = 0;

/* ---------- reading the lines of text on a page ---------- */
async function pageLines(n){
  if (lines.has(n)) return lines.get(n);
  const page = await T.pdf().getPage(n), tc = await page.getTextContent(), out = [];
  for (const it of tc.items) { const s = it.str || ''; if (!s.trim() && !out.length) continue; const [a, b, c, d, e, f] = it.transform, size = Math.hypot(c, d) || Math.hypot(a, b) || 10;
    if (Math.abs(b) > .01 || Math.abs(c) > .01 || a <= 0) continue; // horizontal text only
    const last = out[out.length - 1], st = tc.styles[it.fontName] || {};
    if (last && Math.abs(last.base - f) < size * .3 && Math.abs(last.size - size) < size * .25 && e - last.x2 < size * 1.2 && e - last.x2 > -size * .5) {
      const gap = e - last.x2; last.text += (gap > size * .15 && !/\s$/.test(last.text) && !/^\s/.test(s) ? ' ' : '') + s; last.x2 = Math.max(last.x2, e + it.width); continue; }
    if (!s.trim()) continue;
    let name = ''; try { if (page.commonObjs.has(it.fontName)) name = page.commonObjs.get(it.fontName)?.name || ''; } catch (e2) {}
    out.push({ id: `${n}:${out.length}`, page: n, x1: e, x2: e + it.width, base: f, size, text: s, font: { name, family: /mono/i.test(st.fontFamily) || /courier|mono/i.test(name) ? 'mono' : /serif/i.test(st.fontFamily) && !/sans/i.test(st.fontFamily) || /times|georgia|garamond|cambria|book|serif/i.test(name) && !/sans/i.test(name) ? 'serif' : 'sans', bold: /bold|black|heavy|semibold|demi/i.test(name), italic: /italic|oblique/i.test(name) || !!st.italic } }); }
  out.forEach(l => { l.text = l.text.replace(/\s+$/, ''); l.y1 = l.base - l.size * .28; l.y2 = l.base + l.size * .92; });
  lines.set(n, out); return out; }
const CSSF = { sans: 'Helvetica, Arial, "Liberation Sans", sans-serif', serif: '"Times New Roman", Times, "Liberation Serif", serif', mono: '"Courier New", Courier, "Liberation Mono", monospace' };

/* ---------- colours from the rendered page ---------- */
function sample(pv, l){ const cv = pv.canvas || pv.div.querySelector('canvas'); if (!cv) return { color: '#000000', bg: '#ffffff' };
  const k = cv.width / pv.viewport.width, [a, b, c, d] = pv.viewport.convertToViewportRectangle([l.x1, l.y1, l.x2, l.y2]);
  const x = Math.max(0, Math.floor(Math.min(a, c) * k)), y = Math.max(0, Math.floor(Math.min(b, d) * k)), w = Math.max(1, Math.min(cv.width - x, Math.ceil(Math.abs(c - a) * k))), h = Math.max(1, Math.min(cv.height - y, Math.ceil(Math.abs(d - b) * k)));
  let px; try { px = cv.getContext('2d', { willReadFrequently: true }).getImageData(x, y, w, h).data; } catch (e) { return { color: '#000000', bg: '#ffffff' }; }
  const counts = new Map(); for (let i = 0; i < px.length; i += 16) { const key = (px[i] >> 4) << 8 | (px[i + 1] >> 4) << 4 | (px[i + 2] >> 4); counts.set(key, (counts.get(key) || 0) + 1); }
  const bk = [...counts.entries()].sort((p, q) => q[1] - p[1])[0]?.[0] ?? 0xfff, bg = [(bk >> 8 & 15) * 17, (bk >> 4 & 15) * 17, (bk & 15) * 17];
  let best = null, bd = 0; for (let i = 0; i < px.length; i += 4) { const dd = Math.abs(px[i] - bg[0]) + Math.abs(px[i + 1] - bg[1]) + Math.abs(px[i + 2] - bg[2]); if (dd > bd) { bd = dd; best = [px[i], px[i + 1], px[i + 2]]; } }
  const hx = v => '#' + v.map(n => n.toString(16).padStart(2, '0')).join('');
  if (best && Math.max(...best) - Math.min(...best) < 24 && Math.max(...best) < 120) best = [0, 0, 0];
  return { color: best && bd > 60 ? hx(best) : '#000000', bg: hx(bg) }; }

/* ---------- the edit layer on each page ---------- */
const pv = n => T.viewer().getPageView(n - 1);
function layerFor(n){ const v = pv(n); if (!v?.div) return null; let L = v.div.querySelector(':scope > .pe-layer'); if (!L) { L = document.createElement('div'); L.className = 'pe-layer'; L.dataset.page = n; v.div.append(L); } return L; }
const vrect = (n, x1, y1, x2, y2) => { const [a, b, c, d] = pv(n).viewport.convertToViewportRectangle([x1, y1, x2, y2]); return { left: Math.min(a, c), top: Math.min(b, d), width: Math.abs(c - a), height: Math.abs(d - b) }; };
async function draw(n){ if (!on) return; const L = layerFor(n); if (!L) return; const ls = await pageLines(n), scale = pv(n).viewport.scale; L.innerHTML = '';
  for (const l of ls) { const e = edits.get(l.id), r = vrect(n, l.x1, l.y1, l.x2, l.y2);
    if (e) L.append(editorEl(e, r, scale)); else { const d = document.createElement('div'); d.className = 'pe-line'; d.dataset.id = l.id; d.title = 'Click to edit'; Object.assign(d.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' }); L.append(d); } }
  for (const a of added.filter(x => x.page === n)) { const r = vrect(n, a.x, a.base - a.size * .28, a.x + a.size * 6, a.base + a.size * .92); L.append(editorEl(a, r, scale)); } }
function editorEl(e, r, scale){ const d = document.createElement('div'); d.className = 'pe-ed' + (e.deleted ? ' pe-del' : ''); d.dataset.id = e.id; d.contentEditable = 'plaintext-only'; if (d.contentEditable !== 'plaintext-only') d.contentEditable = 'true'; d.spellcheck = true;
  Object.assign(d.style, { left: r.left + 'px', top: r.top + 'px', minWidth: (e.line ? r.width : 40) + 'px', minHeight: r.height + 'px', fontSize: e.size * scale + 'px', lineHeight: 1.2, fontFamily: CSSF[e.family], fontWeight: e.bold ? 700 : 400, fontStyle: e.italic ? 'italic' : 'normal', color: e.color, background: e.bg || 'transparent', paddingTop: (e.size * .02 * scale) + 'px' });
  d.innerText = e.text; return d; }
async function startEdit(id){ const [n] = id.split(':').map(Number), l = (await pageLines(n)).find(x => x.id === id); if (!l) return;
  if (!edits.has(id)) { const c = sample(pv(n), l); edits.set(id, { id, page: n, line: l, text: l.text, deleted: false, size: +l.size.toFixed(2), bold: l.font.bold, italic: l.font.italic, family: l.font.family, color: c.color, bg: c.bg }); }
  await draw(n); focusEd(id); }
function focusEd(id){ const el = document.querySelector(`.pe-ed[data-id="${CSS.escape(id)}"]`); if (!el) return; el.focus(); const r = document.createRange(); r.selectNodeContents(el); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); setActive(el); }
function rec(id){ return edits.get(id) || added.find(a => a.id === id); }

/* ---------- the small toolbar over the line being edited ---------- */
const mini = document.createElement('div'); mini.className = 'pe-mini'; mini.hidden = true;
mini.innerHTML = `<button class="tb" data-m="smaller" title="Smaller">A−</button><button class="tb" data-m="bigger" title="Bigger">A+</button><button class="tb" data-m="bold" title="Bold"><b>B</b></button><button class="tb" data-m="italic" title="Italic"><i>I</i></button><select data-m="family" aria-label="Font"><option value="sans">Sans</option><option value="serif">Serif</option><option value="mono">Mono</option></select><label class="pe-col" title="Colour"><input type="color" data-m="color" aria-label="Text colour"></label><button class="tb" data-m="delete" title="Delete this text">🗑</button><button class="tb" data-m="revert" title="Undo changes to this line">↺</button>`;
mini.addEventListener('mousedown', e => { if (e.target.closest('button')) e.preventDefault(); });
function setActive(el){ active = el; const e = rec(el.dataset.id); if (!e) return; mini.hidden = false; if (bar && mini.parentElement !== bar) bar.prepend(mini);
  mini.querySelector('[data-m=bold]').setAttribute('aria-pressed', String(!!e.bold)); mini.querySelector('[data-m=italic]').setAttribute('aria-pressed', String(!!e.italic)); mini.querySelector('[data-m=family]').value = e.family; mini.querySelector('[data-m=color]').value = e.color;
  mini.querySelector('[data-m=revert]').hidden = !e.line; }
async function miniAct(m, v){ if (!active) return; const id = active.dataset.id, e = rec(id); if (!e) return; save(active);
  if (m === 'bigger') e.size = +(e.size * 1.1).toFixed(2); if (m === 'smaller') e.size = Math.max(3, +(e.size / 1.1).toFixed(2)); if (m === 'bold') e.bold = !e.bold; if (m === 'italic') e.italic = !e.italic; if (m === 'family') e.family = v; if (m === 'color') e.color = v;
  if (m === 'delete') { if (e.line) { e.deleted = !e.deleted; } else { added.splice(added.indexOf(e), 1); mini.hidden = true; await draw(e.page); count(); return; } }
  if (m === 'revert') { edits.delete(id); mini.hidden = true; await draw(e.page); count(); return; }
  await draw(e.page); count(); if (!e.deleted) focusEd(id); else { const el = document.querySelector(`.pe-ed[data-id="${CSS.escape(id)}"]`); if (el) setActive(el); } }
mini.addEventListener('click', e => { const b = e.target.closest('button[data-m]'); if (b) miniAct(b.dataset.m); });
mini.addEventListener('change', e => { const m = e.target.dataset.m; if (m === 'family' || m === 'color') miniAct(m, e.target.value); });
function save(el){ const e = rec(el.dataset.id); if (e) e.text = el.innerText.replace(/\n+$/, ''); }
const changedEdits = () => [...edits.values()].filter(e => e.deleted || e.text !== e.line.text || e.size !== +e.line.size.toFixed(2) || e.bold !== e.line.font.bold || e.italic !== e.line.font.italic || e.family !== e.line.font.family || e.colorChanged);
function count(){ if (!bar) return; const n = changedEdits().length + added.filter(a => a.text.trim()).length; bar.querySelector('[data-c]').textContent = n ? `${n} change${n > 1 ? 's' : ''}` : 'Click any text to change it.'; }

/* ---------- events ---------- */
function onDown(e){ if (!on) return; const L = e.target.closest('.pe-layer'); if (!L) return;
  const line = e.target.closest('.pe-line'); if (line) { e.preventDefault(); e.stopPropagation(); for (const el of document.querySelectorAll('.pe-ed')) save(el); startEdit(line.dataset.id); return; }
  const ed = e.target.closest('.pe-ed'); if (ed) { e.stopPropagation(); setTimeout(() => setActive(ed)); return; }
  if (e.target.closest('.pe-mini')) return;
  if (armedAdd) { e.preventDefault(); armedAdd = false; bar.querySelector('[data-b=add]').setAttribute('aria-pressed', 'false'); const n = +L.dataset.page, r = L.getBoundingClientRect(), [x, y] = pv(n).viewport.convertToPdfPoint(e.clientX - r.left, e.clientY - r.top);
    const a = { id: 'a' + (++seq), page: n, x, base: y - 9, size: 12, text: '', bold: false, italic: false, family: 'sans', color: '#000000' }; added.push(a); draw(n).then(() => focusEd(a.id)); return; }
  if (active) { save(active); active = null; mini.hidden = true; count(); } }
function onInput(e){ const ed = e.target.closest?.('.pe-ed'); if (ed) { save(ed); count(); if (ed === active) setActive(ed); } }
function onKey(e){ if (!on) return; if (e.key === 'Escape' && active) { save(active); active.blur(); active = null; mini.hidden = true; e.stopPropagation(); } }
function onRendered(ev){ const n = ev.pageNumber; if (on) draw(n); }

/* ---------- turning edit mode on and off ---------- */
export const isOn = () => on;
export async function start(){
  if (on) return; if (!T.pdf()) return; on = true; lines.clear(); edits.clear(); added.length = 0; active = null; armedAdd = false;
  document.body.classList.add('pe-on'); $('#t-edit')?.setAttribute('aria-pressed', 'true');
  bar = document.createElement('div'); bar.className = 'pt-place pe-bar'; bar.innerHTML = `<span><b>Edit PDF</b> · <span data-c>Click any text to change it.</span></span><button class="tb" data-b="add" aria-pressed="false" title="Click this, then click on the page where the new text should go">＋ Add text</button><button class="tb" data-b="cancel">Cancel</button><button class="tb primary" data-b="apply">Save changes</button>`; document.body.append(bar);
  bar.addEventListener('click', e => { const b = e.target.closest('[data-b]')?.dataset.b; if (b === 'cancel') stop(); if (b === 'apply') apply(); if (b === 'add') { armedAdd = !armedAdd; e.target.closest('[data-b]').setAttribute('aria-pressed', String(armedAdd)); if (armedAdd) status('Click on the page where the new text should go.', 4000); } });
  const host = $('#viewerContainer'); host.addEventListener('pointerdown', onDown, true); host.addEventListener('input', onInput, true); addEventListener('keydown', onKey, true);
  T.viewer().eventBus?.on('pagerendered', onRendered);
  const v = T.viewer(); for (let n = 1; n <= T.pdf().numPages; n++) if (v.getPageView(n - 1)?.renderingState === 3 || v.getPageView(n - 1)?.canvas) await draw(n);
  status('Click any line of text to edit it. Save changes when you\'re done.', 6000); }
export function stop(){ if (!on) return; on = false; document.body.classList.remove('pe-on'); $('#t-edit')?.setAttribute('aria-pressed', 'false'); bar?.remove(); bar = null; mini.hidden = true; mini.remove();
  document.querySelectorAll('.pe-layer').forEach(l => l.remove()); const host = $('#viewerContainer'); host.removeEventListener('pointerdown', onDown, true); host.removeEventListener('input', onInput, true); removeEventListener('keydown', onKey, true);
  try { T.viewer().eventBus?.off('pagerendered', onRendered); } catch (e) {} }
export const toggle = () => on ? stop() : start();

/* ---------- content stream: read, find the letters, take them out ---------- */
const WS = new Set([0, 9, 10, 12, 13, 32]), DELIM = new Set([...'()<>[]{}/%'].map(c => c.charCodeAt(0)));
function lex(s){ let i = 0; const n = s.length, out = []; let args = [], st = -1;
  const skip = () => { for (;;) { while (i < n && WS.has(s.charCodeAt(i))) i++; if (s[i] === '%') { while (i < n && s[i] !== '\n' && s[i] !== '\r') i++; } else break; } };
  const obj = () => { skip(); if (i >= n) return null; const c = s[i], from = i;
    if (c === '(') { let d = 0; for (; i < n; i++) { const ch = s[i]; if (ch === '\\') { i++; continue; } if (ch === '(') d++; else if (ch === ')' && --d === 0) { i++; break; } } return { t: 'str', raw: s.slice(from, i) }; }
    if (c === '<' && s[i + 1] === '<') { i += 2; for (;;) { skip(); if (s[i] === '>' && s[i + 1] === '>') { i += 2; break; } if (i >= n || !obj()) break; } return { t: 'dict', raw: s.slice(from, i) }; }
    if (c === '<') { const e = s.indexOf('>', i); i = e < 0 ? n : e + 1; return { t: 'hex', raw: s.slice(from, i) }; }
    if (c === '[') { i++; const items = []; for (;;) { skip(); if (s[i] === ']') { i++; break; } if (i >= n) break; const o = obj(); if (!o) break; items.push(o); } return { t: 'arr', items, raw: s.slice(from, i) }; }
    if (c === '/') { i++; while (i < n && !WS.has(s.charCodeAt(i)) && !DELIM.has(s.charCodeAt(i))) i++; return { t: 'name', raw: s.slice(from, i) }; }
    if (c === ']' || c === '>' || c === ')' || c === '{' || c === '}') { i++; return { t: 'junk', raw: c }; }
    while (i < n && !WS.has(s.charCodeAt(i)) && !DELIM.has(s.charCodeAt(i))) i++; const w = s.slice(from, i);
    return /^[+-]?(\d+\.?\d*|\.\d+)$/.test(w) ? { t: 'num', v: parseFloat(w), raw: w } : { t: 'op', v: w, raw: w }; };
  for (;;) { skip(); if (i >= n) break; const from = i, o = obj(); if (!o) break;
    if (o.t !== 'op') { if (st < 0) st = from; args.push(o); continue; }
    if (o.v === 'BI') { const m = /\sID[\s]/g; m.lastIndex = i; const idm = m.exec(s); let e = idm ? idm.index + 4 : n; const em = /\sEI(?=[\s]|$)/g; em.lastIndex = e; const ei = em.exec(s); i = ei ? ei.index + 3 : n; out.push({ op: 'BI', args: [], s: st < 0 ? from : st, e: i }); args = []; st = -1; continue; }
    out.push({ op: o.v, args, s: st < 0 ? from : st, e: i }); args = []; st = -1; }
  return out; }
function strBytes(tok){ if (tok.t === 'hex') { const h = tok.raw.slice(1, -1).replace(/[^0-9a-f]/gi, ''); const a = []; for (let k = 0; k < h.length; k += 2) a.push(parseInt((h[k] + (h[k + 1] || '0')), 16)); return a; }
  const r = tok.raw.slice(1, -1), a = []; for (let k = 0; k < r.length; k++) { let c = r[k]; if (c !== '\\') { a.push(r.charCodeAt(k) & 255); continue; } c = r[++k];
    const map = { n: 10, r: 13, t: 9, b: 8, f: 12, '(': 40, ')': 41, '\\': 92 }; if (c in map) a.push(map[c]); else if (/[0-7]/.test(c)) { let o = c; while (o.length < 3 && /[0-7]/.test(r[k + 1])) o += r[++k]; a.push(parseInt(o, 8) & 255); } else if (c === '\r') { if (r[k + 1] === '\n') k++; } else if (c === '\n') {} else if (c !== undefined) a.push(c.charCodeAt(0) & 255); }
  return a; }
const hexOf = bytes => '<' + bytes.map(b => b.toString(16).padStart(2, '0')).join('') + '>';
const mul = (a, b) => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]];
const I = [1, 0, 0, 1, 0, 0];

async function fontTable(PL_, d, fonts, name, cache){
  if (cache.has(name)) return cache.get(name); const { PDFName, PDFDict, PDFArray, PDFNumber } = PL_; let info = null;
  try { const fd = fonts?.lookup(PDFName.of(name.replace(/^\//, ''))); if (fd instanceof PDFDict) {
      const num = o => o instanceof PDFNumber ? o.asNumber() : null, sub = String(fd.get(PDFName.of('Subtype')) || '');
      if (sub === '/Type0') { const enc = String(fd.get(PDFName.of('Encoding')) || ''), desc = fd.lookup(PDFName.of('DescendantFonts'), PDFArray)?.lookup(0, PDFDict);
        const dw = num(desc?.lookup(PDFName.of('DW'))) ?? 1000, W = desc?.lookup(PDFName.of('W')), map = new Map();
        if (W instanceof PDFArray) { for (let k = 0; k < W.size();) { const a = num(W.lookup(k)), nx = W.lookup(k + 1); if (nx instanceof PDFArray) { for (let j = 0; j < nx.size(); j++) map.set(a + j, num(nx.lookup(j))); k += 2; } else { const b = num(nx), w = num(W.lookup(k + 2)); for (let c = a; c <= b && c - a < 70000; c++) map.set(c, w); k += 3; } } }
        info = /Identity-[HV]/.test(enc) ? { bytes: 2, w: c => (map.get(c) ?? dw) / 1000 } : { bytes: 2, w: null }; }
      else { const fc = num(fd.lookup(PDFName.of('FirstChar'))) ?? 0, Ws = fd.lookup(PDFName.of('Widths')), desc = fd.lookup(PDFName.of('FontDescriptor')), miss = desc instanceof PDFDict ? num(desc.lookup(PDFName.of('MissingWidth'))) : null;
        const fm = sub === '/Type3' ? (num(fd.lookup(PDFName.of('FontMatrix'), PDFArray)?.lookup(0)) ?? .001) * 1000 : 1;
        if (Ws instanceof PDFArray) { const arr = Ws.asArray().map(num); info = { bytes: 1, w: c => { const v = arr[c - fc]; return v != null ? v * fm / 1000 : miss != null ? miss * fm / 1000 : null; } }; }
        else { const base = String(fd.get(PDFName.of('BaseFont')) || '').replace(/^\/([A-Z]{6}\+)?/, ''); const std = stdName(base, PL_.StandardFonts);
          if (std) { const sd = await PL_.PDFDocument.create(), f = await sd.embedFont(std); info = { bytes: 1, w: c => c >= 32 && c < 127 ? f.widthOfTextAtSize(String.fromCharCode(c), 1000) / 1000 : null }; } else info = { bytes: 1, w: null }; } } } }
  catch (e) { console.warn('font', name, e); }
  info ||= { bytes: 1, w: null }; cache.set(name, info); return info; }
function stdName(base, SF){ const b = base.toLowerCase(), bold = /bold|black|heavy/.test(b), it = /italic|oblique/.test(b);
  if (/courier|mono/.test(b)) return bold && it ? SF.CourierBoldOblique : bold ? SF.CourierBold : it ? SF.CourierOblique : SF.Courier;
  if (/times|roman|serif/.test(b) && !/sans/.test(b)) return bold && it ? SF.TimesRomanBoldItalic : bold ? SF.TimesRomanBold : it ? SF.TimesRomanItalic : SF.TimesRoman;
  if (/helvetica|arial|sans/.test(b)) return bold && it ? SF.HelveticaBoldOblique : bold ? SF.HelveticaBold : it ? SF.HelveticaOblique : SF.Helvetica; return null; }

// rects: [{ x1, y1, x2, y2, hits }]. Returns the new content (latin1 string) or null if nothing changed.
async function removeText(PL_, d, page, src, rects){
  page.node.normalize?.(); const { PDFName, PDFDict } = PL_; const res = page.node.Resources(), fonts = res?.lookup(PDFName.of('Font'), PDFDict), cache = new Map();
  const ins = lex(src); let ctm = I, stack = [], Tm = I, Tlm = I, Tfs = 0, Tc = 0, Tw = 0, Th = 1, TL = 0, Ts = 0, Tr = 0, font = null, sure = true; const repl = [];
  const inside = (x, y) => rects.find(r => x >= r.x1 - .6 && x <= r.x2 + .6 && y >= r.y1 && y <= r.y2);
  const num = o => o?.t === 'num' ? o.v : 0;
  for (const ins1 of ins) { const { op, args } = ins1;
    switch (op) {
      case 'q': stack.push(ctm); break; case 'Q': ctm = stack.pop() || I; break; case 'cm': ctm = mul(args.map(num), ctm); break;
      case 'BT': Tm = Tlm = I; sure = true; break; case 'Tf': font = args[0]?.raw; Tfs = num(args[1]); break;
      case 'Tc': Tc = num(args[0]); break; case 'Tw': Tw = num(args[0]); break; case 'Tz': Th = num(args[0]) / 100; break; case 'TL': TL = num(args[0]); break; case 'Ts': Ts = num(args[0]); break; case 'Tr': Tr = num(args[0]); break;
      case 'Td': Tlm = Tm = mul([1, 0, 0, 1, num(args[0]), num(args[1])], Tlm); sure = true; break;
      case 'TD': TL = -num(args[1]); Tlm = Tm = mul([1, 0, 0, 1, num(args[0]), num(args[1])], Tlm); sure = true; break;
      case 'Tm': Tlm = Tm = args.map(num); sure = true; break; case 'T*': Tlm = Tm = mul([1, 0, 0, 1, 0, -TL], Tlm); sure = true; break;
      case 'Tj': case 'TJ': case "'": case '"': {
        let pre = ''; if (op === "'" || op === '"') { if (op === '"') { Tw = num(args[0]); Tc = num(args[1]); pre = `${args[0].raw} Tw ${args[1].raw} Tc `; } Tlm = Tm = mul([1, 0, 0, 1, 0, -TL], Tlm); sure = true; pre += 'T* '; }
        const strTok = op === '"' ? args[2] : args[0]; const elems = op === 'TJ' ? (strTok?.items || []) : [strTok];
        const F = font ? await fontTable(PL_, d, fonts, font, cache) : { bytes: 1, w: null }; const known = !!F.w && Tfs * Th !== 0;
        if (!known) { if (sure) { const o = mul([Tfs * Th, 0, 0, Tfs, 0, Ts], mul(Tm, ctm)); const hit = inside(o[4], o[5]); if (hit) { hit.hits++; repl.push({ s: ins1.s, e: ins1.e, text: `3 Tr ${pre ? '' : ''}${src.slice(ins1.s, ins1.e)} ${Tr} Tr` }); } } sure = false; break; }
        const outEl = []; let removed = false, pendingNum = 0, chunk = [];
        const flush = () => { if (chunk.length) { if (pendingNum) { outEl.push(String(+pendingNum.toFixed(3))); pendingNum = 0; } outEl.push(hexOf(chunk)); chunk = []; } };
        for (const el of elems) { if (!el) continue;
          if (el.t === 'num') { flush(); pendingNum += el.v; Tm = mul([1, 0, 0, 1, -el.v / 1000 * Tfs * Th, 0], Tm); continue; }
          if (el.t !== 'str' && el.t !== 'hex') continue; const b = strBytes(el);
          for (let k = 0; k < b.length; k += F.bytes) { const code = F.bytes === 2 ? (b[k] << 8 | (b[k + 1] ?? 0)) : b[k], w0 = F.w(code) ?? 0, tx = (w0 * Tfs + Tc + (F.bytes === 1 && code === 32 ? Tw : 0)) * Th;
            const o = mul([Tfs * Th, 0, 0, Tfs, 0, Ts], mul(Tm, ctm)), m = mul([1, 0, 0, 1, (w0 * Tfs * Th) / 2 / (Tfs * Th || 1), 0], mul([Tfs * Th, 0, 0, Tfs, 0, Ts], mul(Tm, ctm)));
            const hit = inside(m[4], o[5]); if (hit) { hit.hits++; removed = true; flush(); pendingNum -= tx * 1000 / (Tfs * Th); }
            else { if (pendingNum) { outEl.push(String(+pendingNum.toFixed(3))); pendingNum = 0; } chunk.push(...b.slice(k, k + F.bytes)); }
            Tm = mul([1, 0, 0, 1, tx, 0], Tm); } }
        flush(); if (pendingNum) outEl.push(String(+pendingNum.toFixed(3)));
        if (removed) repl.push({ s: ins1.s, e: ins1.e, text: `${pre}[${outEl.join(' ')}] TJ` });
        break; }
    } }
  if (!repl.length) return null;
  let out = '', last = 0; for (const r of repl.sort((a, b) => a.s - b.s)) { out += src.slice(last, r.s) + r.text; last = r.e; } return out + src.slice(last); }
async function pageContent(PL_, d, page){ const { PDFName, PDFArray, PDFRawStream, decodePDFRawStream } = PL_; const c = page.node.get(PDFName.of('Contents')); const refs = c instanceof PDFArray ? c.asArray() : c ? [c] : []; let s = '';
  for (const r of refs) { const st = d.context.lookup(r); let u8; if (st instanceof PDFRawStream) u8 = decodePDFRawStream(st).decode(); else if (st?.getUnencodedContents) u8 = st.getUnencodedContents(); else if (st?.getContents) u8 = st.getContents(); else continue;
    for (let k = 0; k < u8.length; k += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(k, k + 0x8000)); s += '\n'; }
  return s; }

/* ---------- applying the edits ---------- */
async function apply(){
  for (const el of document.querySelectorAll('.pe-ed')) save(el);
  const ch = changedEdits(), adds = added.filter(a => a.text.trim()); if (!ch.length && !adds.length) { status('Nothing has changed yet. Click any text to edit it.'); return; }
  const P = await PL(), { rgb, StandardFonts: SF, PDFName } = P; T.status('Saving your changes…', 0);
  try {
    const d = await P.PDFDocument.load(new Uint8Array(await T.pdfBytes()), { updateMetadata: false }); let covered = 0, asPic = 0; const fontCache = {};
    const fontFor = async e => { const k = e.family + (e.bold ? 'B' : '') + (e.italic ? 'I' : ''); if (!fontCache[k]) { const name = e.family === 'mono' ? (e.bold && e.italic ? SF.CourierBoldOblique : e.bold ? SF.CourierBold : e.italic ? SF.CourierOblique : SF.Courier) : e.family === 'serif' ? (e.bold && e.italic ? SF.TimesRomanBoldItalic : e.bold ? SF.TimesRomanBold : e.italic ? SF.TimesRomanItalic : SF.TimesRoman) : (e.bold && e.italic ? SF.HelveticaBoldOblique : e.bold ? SF.HelveticaBold : e.italic ? SF.HelveticaOblique : SF.Helvetica); fontCache[k] = await d.embedFont(name); } return fontCache[k]; };
    const col = h => { const n = parseInt(h.slice(1), 16); return rgb((n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255); };
    const pages = new Set([...ch.map(e => e.page), ...adds.map(a => a.page)]);
    for (const n of pages) { const page = d.getPage(n - 1), mine = ch.filter(e => e.page === n);
      const rects = mine.map(e => ({ e, x1: e.line.x1, x2: e.line.x2, y1: e.line.base - e.line.size * .3, y2: e.line.base + e.line.size * .75, hits: 0 }));
      if (rects.length) { const src = await pageContent(P, d, page); const out = await removeText(P, d, page, src, rects);
        if (out != null) { const u8 = Uint8Array.from('q\n' + out + '\nQ\n', c => c.charCodeAt(0) & 255); page.node.set(PDFName.of('Contents'), d.context.obj([d.context.register(d.context.flateStream(u8))])); } }
      for (const r of rects) if (!r.hits) { covered++; page.drawRectangle({ x: r.x1 - 1, y: r.e.line.base - r.e.line.size * .3, width: r.x2 - r.x1 + 2, height: r.e.line.size * 1.22, color: col(r.e.bg || '#ffffff') }); }
      for (const e of [...mine.filter(x => !x.deleted), ...adds.filter(a => a.page === n)]) { const x = e.line ? e.line.x1 : e.x, base = e.line ? e.line.base : e.base, text = e.text.replace(/\t/g, '    '), ls = text.split('\n');
        const f = await fontFor(e), cs = f.__cs ||= new Set(f.getCharacterSet()); const ok = [...ls.join('')].every(ch => cs.has(ch.codePointAt(0)));
        if (ok) ls.forEach((l, k) => { if (l) page.drawText(l, { x, y: base - k * e.size * 1.2, size: e.size, font: f, color: col(e.color) }); });
        else { asPic++; const img = await textImage(ls, e); const emb = await d.embedPng(img.png); page.drawImage(emb, { x, y: base - (ls.length - 1) * e.size * 1.2 - e.size * .3, width: img.w, height: img.h }); } } }
    const u8 = await d.save(); const name = T.pdfName(); stop(); await T.openPdfData(u8, name);
    status(`Saved ${ch.length + adds.length} change${ch.length + adds.length > 1 ? 's' : ''}.${covered ? ` ${covered} line${covered > 1 ? 's were' : ' was'} covered over because the original letters couldn't be taken out.` : ''}${asPic ? ` ${asPic} used letters the standard fonts can't draw, so they were added as sharp pictures.` : ''} Use Save copy to keep it.`, 10000);
  } catch (e) { console.error(e); status('Couldn\'t save the edits: ' + (e.message || e), 9000); } }
async function textImage(ls, e){ const k = 4, c = document.createElement('canvas'), g = c.getContext('2d'), font = `${e.italic ? 'italic ' : ''}${e.bold ? '700 ' : '400 '}${e.size * k}px ${CSSF[e.family]}`; g.font = font;
  const w = Math.ceil(Math.max(...ls.map(l => g.measureText(l).width), 1)) + 4, h = Math.ceil(e.size * k * (1.2 * (ls.length - 1) + 1.25)); c.width = w; c.height = h; g.font = font; g.fillStyle = e.color; g.textBaseline = 'alphabetic';
  ls.forEach((l, i) => g.fillText(l, 0, e.size * k * (0.95 + i * 1.2))); const b = await new Promise(r => c.toBlob(r, 'image/png')); return { png: new Uint8Array(await b.arrayBuffer()), w: w / k, h: h / k }; }
