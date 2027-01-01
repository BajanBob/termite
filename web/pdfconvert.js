// Acrobat-style extras: turn a PDF into Word, Excel or PowerPoint, and scan paper with the camera.
const T = window.termite;
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const status = (m, ms) => T.status(m, ms);
const loaded = {};
const lib = n => loaded[n] ||= new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'lib/' + n + '.js'; s.onload = res; s.onerror = () => { delete loaded[n]; rej(new Error('Could not load ' + n)); }; document.head.append(s); });
const base = () => T.pdfName().replace(/\.pdf$/i, '');
const NOTEXT = 'No text found. This looks like a scan: use All tools › Scan to text (OCR) first.';

/** Each page as rows of text runs: [{ y, size, parts:[{ x, w, s }] }], top to bottom. */
async function rowsOf(pdf, n){
  const page = await pdf.getPage(n), vp = page.getViewport({ scale: 1 }), tc = await page.getTextContent();
  const items = tc.items.filter(i => i.str && i.str.trim()).map(i => { const m = window.pdfjsLib.Util.transform(vp.transform, i.transform); return { x: m[4], y: m[5], w: i.width, s: i.str, size: Math.hypot(m[2], m[3]) || 10 }; });
  items.sort((a, b) => a.y - b.y || a.x - b.x);
  const rows = [];
  for (const it of items) { const r = rows[rows.length - 1]; if (r && Math.abs(it.y - r.y) < Math.max(2, it.size * .45)) { r.parts.push(it); r.size = Math.max(r.size, it.size); } else rows.push({ y: it.y, size: it.size, parts: [it] }); }
  for (const r of rows) { r.parts.sort((a, b) => a.x - b.x); const out = []; for (const p of r.parts) { const q = out[out.length - 1], gap = q ? p.x - (q.x + q.w) : 0; if (q && gap < r.size * .9) { q.s += (gap > r.size * .18 && !/\s$/.test(q.s) && !/^\s/.test(p.s) ? ' ' : '') + p.s; q.w = p.x + p.w - q.x; } else out.push({ ...p }); } r.parts = out; }
  return { rows, width: vp.width, height: vp.height };
}
async function readPages(){ const pdf = T.pdf(), out = []; for (let p = 1; p <= pdf.numPages; p++) { status(`Reading page ${p} of ${pdf.numPages}…`, 0); out.push(await rowsOf(pdf, p)); } if (!out.some(p => p.rows.length)) throw new Error(NOTEXT); return out; }
const hideStatus = () => document.getElementById('status')?.classList.add('hide');

export async function toWord(){
  const pages = await readPages();
  const sizes = pages.flatMap(p => p.rows.map(r => Math.round(r.size))).sort((a, b) => a - b), body = sizes[sizes.length >> 1] || 11;
  const html = pages.map(({ rows }) => {
    let h = '', para = '', last = null;
    const flush = () => { if (para) h += `<p>${esc(para)}</p>`; para = ''; };
    for (const r of rows) {
      const t = r.parts.map(p => p.s.trim()).join(r.parts.length > 1 ? '    ' : '');
      if (r.size >= body * 1.25) { flush(); h += `<h${r.size >= body * 1.7 ? 1 : 2}>${esc(t)}</h${r.size >= body * 1.7 ? 1 : 2}>`; last = null; continue; }
      const bullet = /^\s*([•▪◦‣–-]|\d{1,3}[.)])\s+/.test(t);
      if (bullet || r.parts.length > 2 || (last && (r.y - last.y > last.size * 1.75 || /[.!?:。！？]\s*$/.test(para) && r.parts[0].x > last.parts[0].x + body))) flush();
      para += (para ? (/[-‐]$/.test(para) ? '' : ' ') : '') + t; if (/[-‐]$/.test(para) === false && r.parts.length > 2) flush(); last = r;
    }
    flush(); return h;
  }).join('<hr class="pb">');
  if (localStorage.getItem('termite.sheetOn') === '1') await T.sheets(false); T.writer.load(html, base() + '.docx'); T.setMode('write'); status('Opened in Word. Check the layout, then use Save for a .docx. Pictures aren\'t carried over.', 8000);
}

export async function toExcel(){
  const pages = await readPages(); await lib('exceljs'); const wb = new window.ExcelJS.Workbook();
  pages.forEach(({ rows }, i) => {
    const ws = wb.addWorksheet('Page ' + (i + 1));
    // column positions: cluster the left (or right, for figures) edges of text runs
    const cols = [];
    for (const r of rows.filter(r => r.parts.length > 1)) for (const p of r.parts) { const c = cols.find(c => p.x <= c.r + 4 && p.x + p.w >= c.l - 4); if (c) { c.l = Math.min(c.l, p.x); c.r = Math.max(c.r, p.x + p.w); } else cols.push({ l: p.x, r: p.x + p.w }); }
    cols.sort((a, b) => a.l - b.l);
    rows.forEach((r, ri) => { const row = ws.getRow(ri + 1); let prev = -1; for (const p of r.parts) { let ci = 0, best = Infinity; cols.forEach((c, k) => { const over = Math.min(c.r, p.x + p.w) - Math.max(c.l, p.x), d = over > 0 ? -over : -over + 1000; if (d < best) { best = d; ci = k; } }); if (r.parts.length === 1 && p.x < (cols[0]?.l ?? p.x) + 8) ci = 0; ci = Math.max(ci, prev + 1); prev = ci;
        const s = p.s.trim(), n = /^-?\(?\d{1,3}([, ]?\d{3})*(\.\d+)?\)?$|^-?\d+(\.\d+)?$/.test(s) && !/^0\d/.test(s) ? Number(s.replace(/[, ()]/g, '')) * (/^\(.*\)$/.test(s) ? -1 : 1) : null; row.getCell(ci + 1).value = n != null && Number.isFinite(n) && s.replace(/\D/g, '').length < 16 ? n : s; } });
    cols.forEach((c, k) => ws.getColumn(k + 1).width = Math.max(8, Math.min(60, (c.r - c.l) / 5.5)));
    if (!cols.length) ws.getColumn(1).width = 90;
  });
  const buf = await wb.xlsx.writeBuffer(); const S = await T.sheets(true); T.setMode('write'); await S.openFile(new File([buf], base() + '.xlsx')); hideStatus(); status('Opened as a spreadsheet. Check the columns against the PDF before relying on the figures.', 8000);
}

export async function toSlides(editable){
  const pdf = T.pdf(), first = (await pdf.getPage(1)).getViewport({ scale: 1 });
  const doc = { kind: 'slides', name: base(), w: first.width, h: first.height, assets: {}, pages: [] };
  for (let n = 1; n <= Math.min(pdf.numPages, 100); n++) {
    status(`Converting page ${n} of ${pdf.numPages}…`, 0); const page = await pdf.getPage(n), vp = page.getViewport({ scale: 1 });
    const k = Math.min(doc.w / vp.width, doc.h / vp.height), ox = (doc.w - vp.width * k) / 2, oy = (doc.h - vp.height * k) / 2, slide = { bg: '#ffffff', notes: '', els: [] };
    if (editable) { const { rows } = await rowsOf(pdf, n); for (const r of rows) for (const p of r.parts) slide.els.push({ id: 't' + n + '-' + slide.els.length, type: 'text', x: ox + (p.x - 3) * k, y: oy + (r.y - p.size * 1.05) * k, w: (p.w * 1.12 + 12) * k, h: p.size * 1.45 * k, text: p.s, size: p.size * k, color: '#111111', font: 'Calibri', align: 'left', valign: 'top' }); }
    else { const s = page.getViewport({ scale: 2 }), c = document.createElement('canvas'); c.width = Math.ceil(s.width); c.height = Math.ceil(s.height); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); await page.render({ canvasContext: g, viewport: s, annotationMode: 1 }).promise; doc.assets['p' + n] = c.toDataURL('image/jpeg', .9); slide.els.push({ id: 'p' + n, type: 'image', asset: 'p' + n, x: ox, y: oy, w: vp.width * k, h: vp.height * k, locked: true, name: 'Page ' + n }); }
    doc.pages.push(slide);
  }
  if (editable && !doc.pages.some(p => p.els.length)) throw new Error(NOTEXT);
  (await import('./design.js')).load(doc); hideStatus(); status(editable ? 'Each line is now an editable text box. Pictures aren\'t carried over.' : 'Each page is a slide. Add text or shapes on top, then Present or save as PowerPoint.', 7000);
}

/* ---------- scan with the camera ---------- */
const pick = camera => new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; if (camera) i.capture = 'environment'; else i.multiple = true; i.onchange = () => res([...i.files]); i.oncancel = () => res([]); i.click(); });
const readCanvas = file => new Promise((res, rej) => { const url = URL.createObjectURL(file), im = new Image(); im.onload = () => { const k = Math.min(1, 2200 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url); res(c); }; im.onerror = () => { URL.revokeObjectURL(url); rej(new Error('That picture can\'t be opened.')); }; im.src = url; });

/** Perspective-correct the four corners (top-left, top-right, bottom-right, bottom-left) into a flat page. */
export function flatten(src, q){
  const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const W = Math.max(32, Math.round(Math.max(d(q[0], q[1]), d(q[3], q[2])))), H = Math.max(32, Math.round(Math.max(d(q[0], q[3]), d(q[1], q[2]))));
  const [p0, p1, p2, p3] = q, dx1 = p1[0] - p2[0], dx2 = p3[0] - p2[0], dx3 = p0[0] - p1[0] + p2[0] - p3[0], dy1 = p1[1] - p2[1], dy2 = p3[1] - p2[1], dy3 = p0[1] - p1[1] + p2[1] - p3[1];
  const den = dx1 * dy2 - dx2 * dy1 || 1e-9, g = (dx3 * dy2 - dx2 * dy3) / den, h = (dx1 * dy3 - dx3 * dy1) / den;
  const a = p1[0] - p0[0] + g * p1[0], b = p3[0] - p0[0] + h * p3[0], c = p0[0], dd = p1[1] - p0[1] + g * p1[1], e = p3[1] - p0[1] + h * p3[1], f = p0[1];
  const sw = src.width, sh = src.height, s = src.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, sw, sh).data;
  const out = document.createElement('canvas'); out.width = W; out.height = H; const og = out.getContext('2d'), im = og.createImageData(W, H), o = im.data;
  for (let y = 0; y < H; y++) { const v = y / (H - 1); for (let x = 0; x < W; x++) { const u = x / (W - 1), w = g * u + h * v + 1; const sx = Math.max(0, Math.min(sw - 1.001, (a * u + b * v + c) / w)), sy = Math.max(0, Math.min(sh - 1.001, (dd * u + e * v + f) / w)); const x0 = sx | 0, y0 = sy | 0, fx = sx - x0, fy = sy - y0, i = (y0 * sw + x0) * 4, j = (y * W + x) * 4;
        for (let k = 0; k < 3; k++) o[j + k] = (s[i + k] * (1 - fx) + s[i + 4 + k] * fx) * (1 - fy) + (s[i + sw * 4 + k] * (1 - fx) + s[i + sw * 4 + 4 + k] * fx) * fy; o[j + 3] = 255; } }
  og.putImageData(im, 0, 0); return out;
}
/** Even out shadows: divide by the local paper brightness; "bw" then thresholds. */
export function enhance(c, mode){
  if (mode === 'photo') return c;
  const W = c.width, H = c.height, g = c.getContext('2d', { willReadFrequently: true }), im = g.getImageData(0, 0, W, H), d = im.data;
  const n = 24, bw = Math.ceil(W / n), bh = Math.ceil(H / n), paper = new Float32Array(n * n);
  for (let by = 0; by < n; by++) for (let bx = 0; bx < n; bx++) { const hist = new Uint32Array(256); let count = 0; for (let y = by * bh; y < Math.min(H, (by + 1) * bh); y += 2) for (let x = bx * bw; x < Math.min(W, (bx + 1) * bw); x += 2) { const i = (y * W + x) * 4; hist[(d[i] * 3 + d[i + 1] * 6 + d[i + 2]) / 10 | 0]++; count++; } let top = 255, a = 0; while (top > 0 && a + hist[top] < count * .15) a += hist[top--]; paper[by * n + bx] = Math.max(60, top); }
  const at = (x, y) => { const fx = Math.max(0, Math.min(n - 1.001, x / bw - .5)), fy = Math.max(0, Math.min(n - 1.001, y / bh - .5)), x0 = fx | 0, y0 = fy | 0, tx = fx - x0, ty = fy - y0; return (paper[y0 * n + x0] * (1 - tx) + paper[y0 * n + x0 + 1] * tx) * (1 - ty) + (paper[(y0 + 1) * n + x0] * (1 - tx) + paper[(y0 + 1) * n + x0 + 1] * tx) * ty; };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4, k = 255 / at(x, y); let r = d[i] * k, gg = d[i + 1] * k, b = d[i + 2] * k;
    if (mode === 'bw') { const v = (r * 3 + gg * 6 + b) / 10; r = gg = b = v > 190 ? 255 : v < 120 ? 0 : (v - 120) * 255 / 70; } else { r = (r - 128) * 1.18 + 128; gg = (gg - 128) * 1.18 + 128; b = (b - 128) * 1.18 + 128; if (mode === 'grey') r = gg = b = (r * 3 + gg * 6 + b) / 10; }
    d[i] = r; d[i + 1] = gg; d[i + 2] = b; }
  g.putImageData(im, 0, 0); return c;
}
/** Let the person drag the four corners of one picture. Resolves to { canvas, mode, more } or null. */
function adjust(src, number, mode){
  return new Promise(res => {
    const o = document.createElement('div'); o.className = 'pt-full sc-adj';
    o.innerHTML = `<div class="pt-fbar"><b>Page ${number}</b><span class="sp"></span><select aria-label="Look"><option value="colour">Clean colour</option><option value="bw">Black and white</option><option value="grey">Greyscale</option><option value="photo">Original photo</option></select><button class="tb" data-a="rot">Rotate</button><button class="tb" data-a="cancel">Cancel</button><button class="tb" data-a="more">Keep + next page</button><button class="tb primary" data-a="done">Keep + finish</button></div><p class="muted pt-hint">Drag the four dots to the corners of the paper.</p><div style="flex:1;min-height:0;display:flex;align-items:center;justify-content:center;padding:18px"><canvas style="touch-action:none;max-width:100%;max-height:100%"></canvas></div>`;
    document.body.append(o); const cv = o.querySelector('canvas'), sel = o.querySelector('select'); sel.value = mode; let pts, drag = -1;
    const reset = () => { const mx = src.width * .06, my = src.height * .06; pts = [[mx, my], [src.width - mx, my], [src.width - mx, src.height - my], [mx, src.height - my]]; };
    const draw = () => { cv.width = src.width; cv.height = src.height; const g = cv.getContext('2d'); g.drawImage(src, 0, 0); const r = src.width / (cv.getBoundingClientRect().width || 400); g.strokeStyle = '#ff9f1c'; g.lineWidth = 2.5 * r; g.beginPath(); pts.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](...p)); g.closePath(); g.stroke(); for (const p of pts) { g.beginPath(); g.arc(p[0], p[1], 11 * r, 0, 7); g.fillStyle = 'rgba(255,159,28,.55)'; g.fill(); g.stroke(); } };
    const pos = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * cv.width, (e.clientY - r.top) / r.height * cv.height]; };
    cv.onpointerdown = e => { const [x, y] = pos(e); let best = 0; pts.forEach((p, i) => { if (Math.hypot(p[0] - x, p[1] - y) < Math.hypot(pts[best][0] - x, pts[best][1] - y)) best = i; }); drag = best; cv.setPointerCapture(e.pointerId); cv.onpointermove(e); };
    cv.onpointermove = e => { if (drag < 0) return; const [x, y] = pos(e); pts[drag] = [Math.max(0, Math.min(src.width, x)), Math.max(0, Math.min(src.height, y))]; draw(); };
    cv.onpointerup = cv.onpointercancel = () => drag = -1;
    o.onclick = e => { const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
      if (a === 'rot') { const c = document.createElement('canvas'); c.width = src.height; c.height = src.width; const g = c.getContext('2d'); g.translate(c.width, 0); g.rotate(Math.PI / 2); g.drawImage(src, 0, 0); src = c; reset(); draw(); return; }
      if (a === 'cancel') { o.remove(); res(null); return; }
      o.querySelectorAll('button').forEach(b => b.disabled = true); status('Straightening the page…', 0);
      setTimeout(() => { const canvas = enhance(flatten(src, pts), sel.value); o.remove(); hideStatus(); res({ canvas, mode: sel.value, more: a === 'more' }); }, 30); };
    reset(); draw(); requestAnimationFrame(draw);
  });
}
export async function scan(){
  const how = await new Promise(res => { const d = document.createElement('dialog'); d.className = 'k-dlg'; d.innerHTML = '<h2>Scan paper to PDF</h2><p>Photograph each page, then drag the corners to straighten it. Everything stays on this device.</p><div class="acts"><button class="btn" data-v="">Cancel</button><button class="btn" data-v="files">Choose pictures</button><button class="btn primary" data-v="camera">Use camera</button></div>'; document.body.append(d); d.onclick = e => { const b = e.target.closest('[data-v]'); if (b) { d.close(); d.remove(); res(b.dataset.v); } }; d.oncancel = () => { d.remove(); res(''); }; d.showModal(); });
  if (!how) return;
  const done = []; let mode = 'colour', queue = await pick(how === 'camera');
  while (queue.length) {
    const r = await adjust(await readCanvas(queue.shift()), done.length + 1, mode); if (!r) break;
    mode = r.mode; done.push(r.canvas);
    if (!r.more) break;
    if (!queue.length) queue = await pick(how === 'camera');
  }
  if (!done.length) return;
  status('Making the PDF…', 0); await lib('pdf-lib'); const pdf = await window.PDFLib.PDFDocument.create();
  for (const c of done) { const url = c.toDataURL(mode === 'bw' ? 'image/png' : 'image/jpeg', .85); const img = mode === 'bw' ? await pdf.embedPng(url) : await pdf.embedJpg(url); const W = 595, H = W * c.height / c.width; pdf.addPage([W, H]).drawImage(img, { x: 0, y: 0, width: W, height: H }); }
  pdf.setProducer(''); pdf.setCreator(''); T.setMode('pdf'); await T.openPdfData(await pdf.save(), 'Scan.pdf'); hideStatus(); status(`Scanned ${done.length} page${done.length > 1 ? 's' : ''}. Use Save copy to keep it, or All tools › Scan to text to make it searchable.`, 9000);
}
