// Termite Design: one layered canvas behind three office tools.
//  Slides  – build, open (.pptx), present and save presentations.
//  Flyers  – posters, cards, menus and certificates from templates.
//  Photo   – layers, crop, adjust, background removal, erase, draw and text.
// Everything happens on this device.
import * as TPL from './design-templates.js';

const T = window.termite;
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const status = (m, ms) => T.status(m, ms);
const loaded = {};
const lib = n => loaded[n] ||= new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'lib/' + n + '.js'; s.onload = res; s.onerror = () => { delete loaded[n]; rej(new Error('Could not load ' + n)); }; document.head.append(s); });
const uid = () => Math.random().toString(36).slice(2, 9);
const clone = o => JSON.parse(JSON.stringify(o));
const NAMES = { slides: 'Slides', flyer: 'Flyers', photo: 'Photo editor' };
const FONTS = ['Segoe UI', 'Arial', 'Calibri', 'Verdana', 'Tahoma', 'Trebuchet MS', 'Georgia', 'Times New Roman', 'Cambria', 'Courier New', 'Impact', 'Comic Sans MS', 'Brush Script MT'];
const $ = s => root.querySelector(s);

let root = null, doc = null, pi = 0, selId = null, tool = 'select', undo = [], redo = [], zoom = 1, view = { s: 1, w: 0, h: 0 }, drag = null, guides = [], cropBox = null, editing = null, pen = { color: '#d62828', size: 6, tol: 32 };
const page = () => doc.pages[pi];
const sel = () => page().els.find(e => e.id === selId) || null;

/* ---------- storage ---------- */
const idb = () => new Promise((res, rej) => { const r = indexedDB.open('termite-design', 1); r.onupgradeneeded = () => r.result.createObjectStore('d'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const dbSet = async (k, v) => { const db = await idb(); await new Promise((res, rej) => { const t = db.transaction('d', 'readwrite'); t.objectStore('d').put(v, k); t.oncomplete = res; t.onerror = () => rej(t.error); }); db.close(); };
const dbGet = async k => { const db = await idb(); const v = await new Promise((res, rej) => { const q = db.transaction('d').objectStore('d').get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); db.close(); return v; };
let saveT = 0, dirty = false;
const usedAssets = d => { const a = {}; d.pages.forEach(p => { if (p.bgImg) a[p.bgImg] = d.assets[p.bgImg]; p.els.forEach(e => { if (e.asset) a[e.asset] = d.assets[e.asset]; }); }); return a; };
const serial = () => JSON.stringify({ ...doc, assets: usedAssets(doc) });
const autosave = () => { clearTimeout(saveT); const d = doc; saveT = setTimeout(() => dbSet(d.kind, JSON.stringify({ ...d, assets: usedAssets(d) })).catch(() => {}), 700); };

/* ---------- history ---------- */
const snap = () => JSON.stringify({ w: doc.w, h: doc.h, pages: doc.pages, pi });
function mark(){ dirty = true; undo.push(snap()); if (undo.length > 60) undo.shift(); redo = []; }
function restore(from, to){ if (!from.length) return; endText(false); to.push(snap()); const s = JSON.parse(from.pop()); doc.w = s.w; doc.h = s.h; doc.pages = s.pages; pi = Math.min(s.pi, doc.pages.length - 1); if (!sel()) selId = null; changed(); }
function changed(full = true){ render(); if (full) { panel(); thumbs(); } autosave(); }

/* ---------- pictures ---------- */
const imgs = new Map();
function image(id){ let im = imgs.get(id); if (!im) { im = new Image(); im.onload = () => { render(); thumbs(); }; im.src = doc.assets[id]; imgs.set(id, im); } return im; }
const ready = d => Promise.all(Object.keys(usedAssets(d)).map(id => { let im = imgs.get(id); if (!im) { im = new Image(); im.src = d.assets[id]; imgs.set(id, im); } return im.decode().catch(() => {}); }));
const addAsset = url => { const id = 'a' + uid() + uid(); doc.assets[id] = url; return id; };
function readImage(file, max = 2600){ return new Promise((res, rej) => { const url = URL.createObjectURL(file), im = new Image(); im.onload = () => { const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight)); const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k)); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url); const alpha = /png|webp|gif|svg/i.test(file.type); res({ url: c.toDataURL(alpha ? 'image/png' : 'image/jpeg', .93), w: c.width, h: c.height }); }; im.onerror = () => { URL.revokeObjectURL(url); rej(new Error('That picture format can\'t be opened on this device.')); }; im.src = url; }); }
const pick = (accept, multiple = false, camera = false) => new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.multiple = multiple; if (camera) i.capture = 'environment'; i.onchange = () => res([...i.files]); i.oncancel = () => res([]); i.click(); });

/* ---------- drawing ---------- */
const seg = window.Intl?.Segmenter ? new Intl.Segmenter(undefined, { granularity: 'word' }) : null;
const pieces = s => seg ? [...seg.segment(s)].map(x => x.segment) : s.split(/(\s+)/);
const rtl = s => /^[^A-Za-z\u00C0-\u024F]*?[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFC]/.test(s);
const fontOf = e => `${e.italic ? 'italic ' : ''}${e.bold ? '700' : '400'} ${e.size}px "${e.font || 'Segoe UI'}", sans-serif`;
function wrap(g, text, width){ const out = []; for (const para of String(text).split('\n')) { let line = ''; for (const w of pieces(para)) { if (g.measureText(line + w).width <= width || !line) line += w; else { out.push(line.trimEnd()); line = /^\s+$/.test(w) ? '' : w; }
      while (g.measureText(line).width > width && [...line].length > 1) { const ch = [...line]; let n = ch.length - 1; while (n > 1 && g.measureText(ch.slice(0, n).join('')).width > width) n--; out.push(ch.slice(0, n).join('')); line = ch.slice(n).join(''); } } out.push(line.trimEnd()); } return out; }
const filterOf = f => !f ? 'none' : [f.bri != null && f.bri !== 100 && `brightness(${f.bri}%)`, f.con != null && f.con !== 100 && `contrast(${f.con}%)`, f.sat != null && f.sat !== 100 && `saturate(${f.sat}%)`, f.gray && `grayscale(${f.gray}%)`, f.sepia && `sepia(${f.sepia}%)`, f.hue && `hue-rotate(${f.hue}deg)`, f.blur && `blur(${f.blur}px)`].filter(Boolean).join(' ') || 'none';
function shapePath(g, e, w, h){
  g.beginPath(); const x = -w / 2, y = -h / 2;
  if (e.type === 'ellipse') g.ellipse(0, 0, Math.abs(w / 2), Math.abs(h / 2), 0, 0, Math.PI * 2);
  else if (e.type === 'triangle') { g.moveTo(0, y); g.lineTo(w / 2, h / 2); g.lineTo(x, h / 2); g.closePath(); }
  else if (e.type === 'star') { for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, k = i % 2 ? .42 : 1; g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * w / 2 * k, Math.sin(a) * h / 2 * k); } g.closePath(); }
  else if (e.radius && g.roundRect) g.roundRect(x, y, w, h, Math.min(e.radius, w / 2, h / 2));
  else g.rect(x, y, w, h);
}
function drawEl(g, e, scale){
  if (e.hidden) return;
  g.save(); g.translate(e.x + e.w / 2, e.y + e.h / 2); g.rotate((e.rot || 0) * Math.PI / 180); g.globalAlpha = e.op ?? 1;
  if (e.shadow) { g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 10 * scale; g.shadowOffsetX = 3 * scale; g.shadowOffsetY = 4 * scale; }
  const w = e.w, h = e.h;
  if (e.type === 'image') { const im = image(e.asset); if (im.complete && im.naturalWidth) { if (e.flipH || e.flipV) g.scale(e.flipH ? -1 : 1, e.flipV ? -1 : 1); const f = filterOf(e.filters); if (f !== 'none') g.filter = f; g.drawImage(im, -w / 2, -h / 2, w, h); } }
  else if (e.type === 'path') { g.strokeStyle = e.stroke; g.lineWidth = e.sw; g.lineCap = g.lineJoin = 'round'; g.beginPath(); const kx = w / (e.bw || 1), ky = h / (e.bh || 1); e.pts.forEach(([px, py], i) => g[i ? 'lineTo' : 'moveTo'](px * kx - w / 2, py * ky - h / 2)); if (e.pts.length === 1) g.lineTo(e.pts[0][0] * kx - w / 2 + .01, e.pts[0][1] * ky - h / 2); g.stroke(); }
  else if (e.type === 'line' || e.type === 'arrow') { g.strokeStyle = g.fillStyle = e.stroke || '#222'; g.lineWidth = e.sw || 3; g.lineCap = 'round'; const head = e.type === 'arrow' ? Math.max(10, g.lineWidth * 4) : 0; g.beginPath(); g.moveTo(-w / 2, 0); g.lineTo(w / 2 - head * .8, 0); g.stroke(); if (head) { g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2 - head, -head / 2); g.lineTo(w / 2 - head, head / 2); g.closePath(); g.fill(); } }
  else {
    if (e.type !== 'text' || e.fill || e.stroke) { shapePath(g, e.type === 'text' ? { ...e, type: 'rect' } : e, w, h); if (e.fill) { g.fillStyle = e.fill; g.fill(); } if (e.stroke && e.sw) { g.shadowColor = 'transparent'; g.strokeStyle = e.stroke; g.lineWidth = e.sw; g.stroke(); } }
    if (e.text && !(editing && editing.id === e.id)) {
      const pad = Math.min(8, w * .05); g.font = fontOf(e); g.fillStyle = e.color || '#111'; g.textBaseline = 'alphabetic';
      const right = rtl(e.text); g.direction = right ? 'rtl' : 'ltr'; const lines = wrap(g, e.text, Math.max(4, w - pad * 2)), lh = e.size * (e.lh || 1.2), total = lines.length * lh;
      const al = e.align || (right ? 'right' : 'left'); g.textAlign = al; const tx = al === 'center' ? 0 : al === 'right' ? w / 2 - pad : -w / 2 + pad;
      let y = e.valign === 'middle' ? -total / 2 : e.valign === 'bottom' ? h / 2 - total - pad : -h / 2 + pad;
      for (const ln of lines) { const by = y + lh / 2 + e.size * .34; g.fillText(ln, tx, by); if (e.underline && ln) { const m = g.measureText(ln).width, ux = al === 'center' ? tx - m / 2 : al === 'right' ? tx - m : tx; g.fillRect(ux, by + e.size * .1, m, Math.max(1, e.size / 16)); } y += lh; }
    }
  }
  g.restore();
}
function paint(g, d, p, scale, checker){
  if (p.bg && p.bg !== 'none') { g.fillStyle = p.bg; g.fillRect(0, 0, d.w, d.h); }
  else if (checker) { const n = 12 / scale; for (let y = 0; y < d.h; y += n) for (let x = 0; x < d.w; x += n) { g.fillStyle = ((x / n + y / n) & 1) ? '#d9d9d9' : '#fff'; g.fillRect(x, y, Math.min(n, d.w - x), Math.min(n, d.h - y)); } }
  if (p.bgImg) { const im = image(p.bgImg); if (im.complete && im.naturalWidth) g.drawImage(im, 0, 0, d.w, d.h); }
  for (const e of p.els) drawEl(g, e, scale);
}
async function pageCanvas(d, i, scale, white = false){ await ready(d); const c = document.createElement('canvas'); c.width = Math.round(d.w * scale); c.height = Math.round(d.h * scale); const g = c.getContext('2d'); if (white) { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); } g.scale(scale, scale); const keep = editing; editing = null; const cur = doc; doc = d; try { paint(g, d, d.pages[i], scale); } finally { doc = cur; editing = keep; } return c; }
const exportScale = () => doc.kind === 'photo' ? 1 : doc.kind === 'slides' ? 1920 / doc.w : Math.min(3.5, 4200 / Math.max(doc.w, doc.h));

/* ---------- the stage ---------- */
const handles = e => { const w = e.w / 2, h = e.h / 2, thin = e.type === 'line' || e.type === 'arrow'; return (thin ? [['w', -w, 0], ['e', w, 0]] : [['nw', -w, -h], ['n', 0, -h], ['ne', w, -h], ['e', w, 0], ['se', w, h], ['s', 0, h], ['sw', -w, h], ['w', -w, 0]]).concat([['rot', 0, -h - 30 / view.s]]); };
const toLocal = (e, x, y) => { const a = -(e.rot || 0) * Math.PI / 180, dx = x - (e.x + e.w / 2), dy = y - (e.y + e.h / 2); return [dx * Math.cos(a) - dy * Math.sin(a), dx * Math.sin(a) + dy * Math.cos(a)]; };
const fromLocal = (e, lx, ly) => { const a = (e.rot || 0) * Math.PI / 180; return [e.x + e.w / 2 + lx * Math.cos(a) - ly * Math.sin(a), e.y + e.h / 2 + lx * Math.sin(a) + ly * Math.cos(a)]; };
function fit(){ const st = $('.dz-stage'); const aw = st.clientWidth - 28, ah = st.clientHeight - 28; if (aw <= 0 || ah <= 0) return; view.s = Math.min(aw / doc.w, ah / doc.h) * zoom; view.w = doc.w * view.s; view.h = doc.h * view.s; }
let raf = 0;
function render(){ if (!root || root.hidden || !doc) return; cancelAnimationFrame(raf); raf = requestAnimationFrame(draw); }
function draw(){
  fit(); const cv = $('#dz-cv'), dpr = window.devicePixelRatio || 1, m = 22; if (!view.w) return;
  cv.width = Math.round((view.w + m * 2) * dpr); cv.height = Math.round((view.h + m * 2) * dpr); cv.style.width = view.w + m * 2 + 'px'; cv.style.height = view.h + m * 2 + 'px';
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, m * dpr, m * dpr);
  g.save(); g.shadowColor = 'rgba(0,0,0,.25)'; g.shadowBlur = 10; g.fillStyle = '#fff'; g.fillRect(0, 0, view.w, view.h); g.restore();
  g.save(); g.beginPath(); g.rect(0, 0, view.w, view.h); g.clip(); g.scale(view.s, view.s); paint(g, doc, page(), view.s * dpr, true); g.restore();
  g.strokeStyle = '#e0218a'; g.lineWidth = 1; for (const q of guides) { g.beginPath(); if (q.x != null) { g.moveTo(q.x * view.s, 0); g.lineTo(q.x * view.s, view.h); } else { g.moveTo(0, q.y * view.s); g.lineTo(view.w, q.y * view.s); } g.stroke(); }
  const e = sel();
  if (e && !e.hidden && !editing && tool === 'select') { g.save(); g.translate((e.x + e.w / 2) * view.s, (e.y + e.h / 2) * view.s); g.rotate((e.rot || 0) * Math.PI / 180); g.strokeStyle = '#1769e0'; g.lineWidth = 1.5; g.strokeRect(-e.w * view.s / 2, -e.h * view.s / 2, e.w * view.s, e.h * view.s);
    if (!e.locked) for (const [k, hx, hy] of handles(e)) { g.beginPath(); if (k === 'rot') g.arc(hx * view.s, hy * view.s, 6, 0, Math.PI * 2); else g.rect(hx * view.s - 5, hy * view.s - 5, 10, 10); g.fillStyle = '#fff'; g.fill(); g.stroke(); } g.restore(); }
  if (cropBox) { g.strokeStyle = '#e0218a'; g.setLineDash([6, 4]); g.lineWidth = 2; g.strokeRect(cropBox.x * view.s, cropBox.y * view.s, cropBox.w * view.s, cropBox.h * view.s); g.setLineDash([]); }
}
const pointer = ev => { const r = $('#dz-cv').getBoundingClientRect(); return [(ev.clientX - r.left - 22) / view.s, (ev.clientY - r.top - 22) / view.s]; };
const hit = (x, y) => [...page().els].reverse().find(e => { if (e.hidden || e.locked) return false; const [lx, ly] = toLocal(e, x, y), pad = 6 / view.s; return Math.abs(lx) <= e.w / 2 + pad && Math.abs(ly) <= Math.max(e.h / 2, 8 / view.s) + pad; });
let lastTap = { t: 0, id: null };
function down(ev){
  if (editing) { endText(true); return; }
  const [x, y] = pointer(ev); $('#dz-cv').setPointerCapture?.(ev.pointerId); ev.preventDefault();
  if (tool === 'draw') { mark(); const p = { id: uid(), type: 'path', stroke: pen.color, sw: pen.size * doc.w / 900, pts: [[x, y]], x: 0, y: 0, w: doc.w, h: doc.h, bw: doc.w, bh: doc.h }; page().els.push(p); drag = { kind: 'draw', p }; render(); return; }
  if (tool === 'erase' || tool === 'wand') { const e = sel(); if (!e || e.type !== 'image') { status('Tap a picture layer first (choose Select), then use this tool.', 5000); return; } if (tool === 'wand') { wand(e, x, y); return; } startErase(e, x, y); return; }
  if (tool === 'crop') { drag = { kind: 'crop', x, y }; cropBox = { x, y, w: 0, h: 0 }; return; }
  const e = sel();
  if (e && !e.locked && !e.hidden) { const [lx, ly] = toLocal(e, x, y), r = 14 / view.s; const h = handles(e).find(([, hx, hy]) => Math.abs(lx - hx) <= r && Math.abs(ly - hy) <= r);
    if (h) { drag = { kind: h[0] === 'rot' ? 'rot' : 'size', h: h[0], o: clone(e), e, moved: false, before: snap() }; return; } }
  const t = hit(x, y), now = Date.now();
  if (t && t.id === lastTap.id && now - lastTap.t < 400 && canType(t)) { selId = t.id; lastTap = { t: 0, id: null }; startText(t); return; }
  lastTap = { t: now, id: t?.id || null };
  const was = selId; selId = t?.id || null; if (t) drag = { kind: 'move', e: t, o: clone(t), x, y, moved: false, before: snap() };
  render(); if (was !== selId) panel();
}
const canType = e => ['text', 'rect', 'ellipse', 'triangle', 'star'].includes(e.type);
function move(ev){
  if (!drag) return; const [x, y] = pointer(ev); const e = drag.e;
  if (drag.kind === 'draw') { const l = drag.p.pts[drag.p.pts.length - 1]; if (Math.hypot(x - l[0], y - l[1]) > 1 / view.s) drag.p.pts.push([x, y]); render(); return; }
  if (drag.kind === 'erase') { eraseTo(x, y); return; }
  if (drag.kind === 'crop') { cropBox = { x: Math.min(x, drag.x), y: Math.min(y, drag.y), w: Math.abs(x - drag.x), h: Math.abs(y - drag.y) }; render(); return; }
  if (drag.kind === 'move') { let nx = drag.o.x + x - drag.x, ny = drag.o.y + y - drag.y; if (!drag.moved && Math.hypot(x - drag.x, y - drag.y) * view.s < 4) return; guides = []; const tol = 7 / view.s;
    for (const [off] of [[0], [e.w / 2], [e.w]]) for (const gx of [0, doc.w / 2, doc.w]) if (!guides.some(q => q.x != null) && Math.abs(nx + off - gx) < tol) { nx = gx - off; guides.push({ x: gx }); }
    for (const [off] of [[0], [e.h / 2], [e.h]]) for (const gy of [0, doc.h / 2, doc.h]) if (!guides.some(q => q.y != null) && Math.abs(ny + off - gy) < tol) { ny = gy - off; guides.push({ y: gy }); }
    e.x = nx; e.y = ny; }
  else if (drag.kind === 'rot') { let a = Math.atan2(y - (e.y + e.h / 2), x - (e.x + e.w / 2)) * 180 / Math.PI + 90; const near = Math.round(a / 45) * 45; if (Math.abs(a - near) < 4) a = near; e.rot = Math.round((a + 360) % 360); }
  else { const o = drag.o, [lx, ly] = toLocal(o, x, y), h = drag.h; let l = -o.w / 2, r = o.w / 2, t = -o.h / 2, b = o.h / 2; const min = 8;
    if (h.includes('w')) l = Math.min(lx, r - min); if (h.includes('e')) r = Math.max(lx, l + min); if (h.includes('n')) t = Math.min(ly, b - min); if (h.includes('s')) b = Math.max(ly, t + min);
    let w = r - l, ht = b - t;
    if (h.length === 2 && (o.type === 'image' || o.type === 'path') && !ev.shiftKey) { const k = Math.max(w / o.w, ht / o.h); w = o.w * k; ht = o.h * k; if (h.includes('w')) l = r - w; else r = l + w; if (h.includes('n')) t = b - ht; else b = t + ht; }
    const [cx, cy] = fromLocal(o, (l + r) / 2, (t + b) / 2); e.w = w; e.h = ht; e.x = cx - w / 2; e.y = cy - ht / 2; }
  drag.moved = true; render();
}
function up(){
  if (!drag) return; const d = drag; drag = null; guides = [];
  if (d.kind === 'draw') { const p = d.p, xs = p.pts.map(q => q[0]), ys = p.pts.map(q => q[1]), pad = p.sw / 2 + 1, x0 = Math.min(...xs) - pad, y0 = Math.min(...ys) - pad; p.x = x0; p.y = y0; p.w = p.bw = Math.max(...xs) + pad - x0; p.h = p.bh = Math.max(...ys) + pad - y0; p.pts = p.pts.map(([a, b]) => [+(a - x0).toFixed(1), +(b - y0).toFixed(1)]); changed(); return; }
  if (d.kind === 'erase') { endErase(); return; }
  if (d.kind === 'crop') { if (cropBox && cropBox.w > 5 && cropBox.h > 5) status('Press “Apply crop” to keep the selected area.', 4000); else cropBox = null; panel(); render(); return; }
  if (d.moved) { undo.push(d.before); redo = []; changed(); } else render();
}

/* ---------- typing on the page ---------- */
function startText(e){
  if (editing) endText(true);
  const ta = document.createElement('textarea'); ta.className = 'dz-type'; ta.value = e.text || ''; ta.dir = 'auto'; editing = { id: e.id, ta, before: snap() };
  const cv = $('#dz-cv'); const s = view.s;
  Object.assign(ta.style, { left: cv.offsetLeft + 22 + e.x * s + 'px', top: cv.offsetTop + 22 + e.y * s + 'px', width: Math.max(80, e.w * s) + 'px', height: Math.max(36, e.h * s) + 'px', font: fontOf({ ...e, size: Math.max(12, (e.size || 20) * s) }), color: e.color || '#111', textAlign: e.align || 'left', transform: `rotate(${e.rot || 0}deg)`, lineHeight: e.lh || 1.2, background: lum(e.color || '#111') > .6 ? 'rgba(20,20,20,.75)' : 'rgba(255,255,255,.88)' });
  if (!e.size) Object.assign(e, { size: Math.round(doc.w / 30), color: e.color || '#111', align: 'center', valign: 'middle' });
  ta.addEventListener('keydown', ev => { ev.stopPropagation(); if (ev.key === 'Escape') endText(true); });
  ta.addEventListener('blur', () => endText(true));
  $('.dz-stage').append(ta); ta.focus(); ta.select(); render();
}
const lum = c => { const m = /^#?(..)(..)(..)/.exec(c); return m ? (0.299 * parseInt(m[1], 16) + 0.587 * parseInt(m[2], 16) + 0.114 * parseInt(m[3], 16)) / 255 : 0; };
function endText(keep){ if (!editing) return; const { id, ta, before } = editing; editing = null; const e = page().els.find(x => x.id === id); const v = ta.value; ta.remove(); if (keep && e && v !== (e.text || '')) { undo.push(before); redo = []; e.text = v; } changed(); }

/* ---------- picture surgery: erase, magic wand, background removal, crop ---------- */
async function pixels(e){ const im = image(e.asset); await im.decode(); const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; c.getContext('2d', { willReadFrequently: true }).drawImage(im, 0, 0); return c; }
const toPixel = (e, c, x, y) => { let [lx, ly] = toLocal(e, x, y); if (e.flipH) lx = -lx; if (e.flipV) ly = -ly; return [(lx / e.w + .5) * c.width, (ly / e.h + .5) * c.height]; };
async function swap(e, canvas){ const id = addAsset(canvas.toDataURL('image/png')); await image(id).decode(); e.asset = id; changed(); }
async function startErase(e, x, y){ const d = drag = { kind: 'erase', last: [x, y], e, queue: [[x, y]], before: snap() }; const c = await pixels(e); const id = 'live' + uid(); d.c = c; d.id = id; imgs.set(id, Object.assign(c, { complete: true, naturalWidth: c.width, naturalHeight: c.height })); e.asset = id; const q = d.queue; d.queue = null; q.forEach(([a, b]) => eraseTo(a, b)); if (d.done) endErase(d); }
function eraseTo(x, y){ const d = drag; if (!d) return; if (d.queue) { d.queue.push([x, y]); return; } const g = d.c.getContext('2d'), [ax, ay] = toPixel(d.e, d.c, ...d.last), [bx, by] = toPixel(d.e, d.c, x, y); g.save(); g.globalCompositeOperation = 'destination-out'; g.lineCap = 'round'; g.lineWidth = pen.size * 4 * d.c.width / d.e.w * (doc.w / 900); g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx + .01, by); g.stroke(); g.restore(); d.last = [x, y]; render(); }
async function endErase(d = drag){ drag = null; const dd = d || lastErase; if (!dd?.c) { if (dd) dd.done = true; return; } undo.push(dd.before); redo = []; const id = addAsset(dd.c.toDataURL('image/png')); await image(id).decode(); dd.e.asset = id; imgs.delete(dd.id); changed(); }
let lastErase = null;
/** Make connected pixels of a similar colour transparent, starting from the given seed points. */
export function clearColour(data, W, H, seeds, tol){
  const seen = new Uint8Array(W * H), limit = tol * tol * 3; let cleared = 0;
  for (const [sx, sy] of seeds) {
    const s = sy * W + sx; if (sx < 0 || sy < 0 || sx >= W || sy >= H || seen[s] || data[s * 4 + 3] === 0) continue;
    const r = data[s * 4], gg = data[s * 4 + 1], b = data[s * 4 + 2], stack = [s]; seen[s] = 1;
    while (stack.length) { const p = stack.pop(), i = p * 4; data[i + 3] = 0; cleared++; const x = p % W, y = (p / W) | 0;
      for (const q of [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, y > 0 ? p - W : -1, y < H - 1 ? p + W : -1]) { if (q < 0 || seen[q]) continue; const j = q * 4, dr = data[j] - r, dg = data[j + 1] - gg, db = data[j + 2] - b; if (data[j + 3] && dr * dr + dg * dg + db * db <= limit) { seen[q] = 1; stack.push(q); } } }
  }
  // soften the cut edge
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const p = y * W + x; if (data[p * 4 + 3] && (!data[(p - 1) * 4 + 3] || !data[(p + 1) * 4 + 3] || !data[(p - W) * 4 + 3] || !data[(p + W) * 4 + 3])) data[p * 4 + 3] = Math.min(data[p * 4 + 3], 150); }
  return cleared;
}
async function wand(e, x, y){ const c = await pixels(e), g = c.getContext('2d'), [px, py] = toPixel(e, c, x, y).map(Math.floor); const d = g.getImageData(0, 0, c.width, c.height); if (!clearColour(d.data, c.width, c.height, [[px, py]], pen.tol)) return; mark(); g.putImageData(d, 0, 0); await swap(e, c); }
async function removeBg(e){ status('Removing the background…', 0); const c = await pixels(e), g = c.getContext('2d'), W = c.width, H = c.height, d = g.getImageData(0, 0, W, H);
  const seeds = []; for (let i = 0; i < 24; i++) { const x = Math.round(i * (W - 1) / 23), y = Math.round(i * (H - 1) / 23); seeds.push([x, 0], [x, H - 1], [0, y], [W - 1, y]); }
  const n = clearColour(d.data, W, H, seeds, pen.tol); mark(); g.putImageData(d, 0, 0); await swap(e, c);
  status(n > W * H * .97 ? 'Nearly everything was removed. Press Undo and lower the tolerance.' : 'Background removed. Tidy up with Magic wand or Eraser; raise the tolerance if some is left.', 7000); }
async function applyCrop(){
  const b = cropBox; if (!b || b.w < 5) { status('Drag over the part you want to keep first.'); return; }
  const x0 = Math.max(0, b.x), y0 = Math.max(0, b.y), w = Math.min(doc.w, b.x + b.w) - x0, h = Math.min(doc.h, b.y + b.h) - y0; if (w < 5 || h < 5) return; mark();
  const e = sel();
  if (doc.kind !== 'photo' && e?.type === 'image' && !e.rot) { const c = await pixels(e); const ix = Math.max(x0, e.x), iy = Math.max(y0, e.y), iw = Math.min(x0 + w, e.x + e.w) - ix, ih = Math.min(y0 + h, e.y + e.h) - iy;
    if (iw > 2 && ih > 2) { const kx = c.width / e.w, ky = c.height / e.h, o = document.createElement('canvas'); o.width = Math.round(iw * kx); o.height = Math.round(ih * ky); o.getContext('2d').drawImage(c, (e.flipH ? e.x + e.w - ix - iw : ix - e.x) * kx, (e.flipV ? e.y + e.h - iy - ih : iy - e.y) * ky, o.width, o.height, 0, 0, o.width, o.height); Object.assign(e, { x: ix, y: iy, w: iw, h: ih }); cropBox = null; tool = 'select'; await swap(e, o); return; } }
  if (doc.kind === 'photo') { for (const p of doc.pages) for (const q of p.els) { q.x -= x0; q.y -= y0; } doc.w = Math.round(w); doc.h = Math.round(h); } else status('Select an unrotated picture to crop it.');
  cropBox = null; tool = 'select'; changed(); tools();
}

/* ---------- adding things ---------- */
function add(e){ mark(); e.id = uid(); page().els.push(e); selId = e.id; tool = 'select'; tools(); changed(); return e; }
const centred = (w, h) => ({ x: (doc.w - w) / 2, y: (doc.h - h) / 2, w, h });
function addText(kind){ const k = doc.w / 960, big = kind === 'h'; const size = Math.round((big ? 54 : 26) * k * (doc.kind === 'flyer' ? 1.4 : 1)); const e = add({ type: 'text', ...centred(doc.w * .7, size * (big ? 1.6 : 2.8)), text: big ? 'Heading' : 'Your text', size, bold: big, color: lum(page().bg || '#fff') > .5 ? '#1c2430' : '#ffffff', align: 'center', valign: 'middle', font: 'Segoe UI' }); startText(e); }
function addShape(type){ const s = Math.min(doc.w, doc.h) * .25; if (type === 'line' || type === 'arrow') add({ type, ...centred(s * 1.8, 20), stroke: '#1c2430', sw: Math.max(3, doc.w / 250) }); else add({ type: type === 'round' ? 'rect' : type, ...centred(s * 1.3, s), fill: '#2a7de1', stroke: '', sw: 0, radius: type === 'round' ? s * .18 : 0 }); }
async function addPictures(camera){ const files = await pick('image/*', !camera, camera); for (const f of files) { try { const im = await readImage(f); const k = Math.min(doc.w * .7 / im.w, doc.h * .7 / im.h, doc.kind === 'photo' ? 1 : 10); add({ type: 'image', asset: addAsset(im.url), ...centred(im.w * k, im.h * k), name: f.name }); } catch (e) { status(e.message, 7000); } } }

/* ---------- panels ---------- */
function thumbs(){
  const box = $('.dz-pages'); if (!box) return; box.hidden = doc.kind === 'photo'; if (box.hidden) return;
  clearTimeout(thumbs.t); thumbs.t = setTimeout(() => {
    box.innerHTML = '';
    doc.pages.forEach((p, i) => { const b = document.createElement('button'); b.className = 'dz-th'; b.setAttribute('aria-current', String(i === pi)); b.setAttribute('aria-label', (doc.kind === 'slides' ? 'Slide ' : 'Page ') + (i + 1));
      const c = document.createElement('canvas'); const k = Math.min(108 / doc.w, 100 / doc.h); c.width = doc.w * k; c.height = doc.h * k; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.scale(k, k); const keep = editing; editing = null; paint(g, doc, p, k); editing = keep;
      b.append(c, Object.assign(document.createElement('span'), { textContent: i + 1 })); b.onclick = () => { endText(true); pi = i; selId = null; changed(); }; box.append(b); });
    const acts = document.createElement('div'); acts.className = 'dz-pact';
    acts.innerHTML = `<button data-p="new" title="New">＋</button><button data-p="dup" title="Duplicate">⧉</button><button data-p="up" title="Move earlier">↑</button><button data-p="down" title="Move later">↓</button><button data-p="del" title="Delete">🗑</button>`;
    acts.onclick = ev => { const a = ev.target.closest('[data-p]')?.dataset.p; if (a) pageAct(a); }; box.append(acts);
  }, 120);
}
function pageAct(a){ endText(true); mark(); const P = doc.pages;
  if (a === 'new') { P.splice(pi + 1, 0, doc.kind === 'slides' ? TPL.slideLayout('content', doc, page()) : { bg: '#ffffff', els: [], notes: '' }); pi++; }
  else if (a === 'dup') { const c = clone(page()); c.els.forEach(e => e.id = uid()); P.splice(pi + 1, 0, c); pi++; }
  else if (a === 'del') { if (P.length === 1) { P[0] = { bg: '#ffffff', els: [], notes: '' }; } else { P.splice(pi, 1); pi = Math.min(pi, P.length - 1); } }
  else { const j = a === 'up' ? pi - 1 : pi + 1; if (j < 0 || j >= P.length) return; [P[pi], P[j]] = [P[j], P[pi]]; pi = j; }
  selId = null; changed();
}
const row = (label, html) => `<label class="dz-row"><span>${label}</span>${html}</label>`;
const range = (k, label, min, max, v, step = 1) => row(label, `<input type="range" data-k="${k}" min="${min}" max="${max}" step="${step}" value="${v}">`);
const colour = (k, label, v, none) => row(label, `<span class="dz-col"><input type="color" data-k="${k}" value="${/^#[0-9a-f]{6}$/i.test(v) ? v : '#ffffff'}">${none ? `<button class="dz-b" data-none="${k}" aria-pressed="${!v || v === 'none'}">None</button>` : ''}</span>`);
const btn = (a, label, on) => `<button class="dz-b" data-a="${a}"${on != null ? ` aria-pressed="${!!on}"` : ''}>${label}</button>`;
const LOOKS = { None: {}, Vivid: { sat: 145, con: 112 }, Bright: { bri: 118, con: 105 }, 'B & W': { gray: 100, con: 115 }, Sepia: { sepia: 90 }, Vintage: { sepia: 40, con: 88, sat: 80 }, Cool: { hue: 15, sat: 90 }, Soft: { blur: 1, bri: 108 }, Drama: { con: 140, sat: 85, bri: 92 } };
function panel(){
  const box = $('.dz-panel'); if (!box) return; const e = sel(); let h = '';
  if (tool === 'draw' || tool === 'erase' || tool === 'wand') h += `<h4>${tool === 'draw' ? 'Brush' : tool === 'erase' ? 'Eraser' : 'Magic wand'}</h4>${tool === 'draw' ? row('Colour', `<input type="color" data-pen="color" value="${pen.color}">`) : ''}${tool === 'wand' ? row('Tolerance', `<input type="range" data-pen="tol" min="4" max="110" value="${pen.tol}">`) : row('Size', `<input type="range" data-pen="size" min="1" max="40" value="${pen.size}">`)}<p class="dz-hint">${tool === 'wand' ? 'Tap a colour in the picture to make that area see-through.' : tool === 'erase' ? 'Drag over the selected picture to rub parts out.' : 'Drag on the page to draw.'}</p>`;
  else if (tool === 'crop') h += `<h4>Crop</h4><p class="dz-hint">Drag over the part to keep.</p><div class="dz-btns">${btn('applycrop', 'Apply crop')}${btn('cancelcrop', 'Cancel')}</div>`;
  if (e) {
    h += `<h4>${esc(e.type === 'image' ? 'Picture' : e.type === 'text' ? 'Text' : e.type === 'path' ? 'Drawing' : 'Shape')}</h4>`;
    if (canType(e)) h += `<div class="dz-btns">${btn('type', 'Edit words')}</div>`;
    if (e.type === 'text' || e.text) h += row('Font', `<select data-k="font">${[...new Set([e.font || 'Segoe UI', ...FONTS])].map(f => `<option${f === (e.font || 'Segoe UI') ? ' selected' : ''}>${esc(f)}</option>`).join('')}</select>`) + row('Size', `<input type="number" data-k="size" min="4" max="900" value="${Math.round(e.size || 20)}">`) + colour('color', 'Text colour', e.color || '#111111') + `<div class="dz-btns">${btn('bold', '<b>B</b>', e.bold)}${btn('italic', '<i>I</i>', e.italic)}${btn('underline', '<u>U</u>', e.underline)}${btn('al-left', '⇤', e.align === 'left')}${btn('al-center', '↔', e.align === 'center')}${btn('al-right', '⇥', e.align === 'right')}${btn('va-top', 'Top', (e.valign || 'top') === 'top')}${btn('va-middle', 'Mid', e.valign === 'middle')}${btn('va-bottom', 'Low', e.valign === 'bottom')}</div>`;
    if (['rect', 'ellipse', 'triangle', 'star', 'text'].includes(e.type)) h += colour('fill', 'Fill', e.fill, true) + colour('stroke', 'Outline', e.stroke, true) + range('sw', 'Outline width', 0, 30, e.sw || 0) + (e.type === 'rect' ? range('radius', 'Round corners', 0, Math.round(Math.min(e.w, e.h) / 2), e.radius || 0) : '');
    if (['line', 'arrow', 'path'].includes(e.type)) h += colour('stroke', 'Colour', e.stroke) + range('sw', 'Thickness', 1, 60, e.sw || 3);
    if (e.type === 'image') { const f = e.filters || {}; h += `<div class="dz-btns">${btn('removebg', 'Remove background')}${btn('crop', 'Crop')}${btn('flipH', 'Flip ↔')}${btn('flipV', 'Flip ↕')}${btn('fillpage', 'Fill page')}</div>` + row('Tolerance', `<input type="range" data-pen="tol" min="4" max="110" value="${pen.tol}">`) + range('filters.bri', 'Brightness', 20, 200, f.bri ?? 100) + range('filters.con', 'Contrast', 20, 200, f.con ?? 100) + range('filters.sat', 'Saturation', 0, 250, f.sat ?? 100) + range('filters.hue', 'Hue', -180, 180, f.hue || 0) + range('filters.blur', 'Blur', 0, 20, f.blur || 0, .5) + `<div class="dz-btns">${Object.keys(LOOKS).map(n => btn('look:' + n, n)).join('')}</div>`; }
    h += range('op', 'Opacity', .05, 1, e.op ?? 1, .05) + `<div class="dz-btns">${btn('shadow', 'Shadow', e.shadow)}${btn('front', 'Bring forward')}${btn('back', 'Send back')}${btn('centre', 'Centre')}${btn('dup', 'Duplicate')}${btn('lock', e.locked ? 'Unlock' : 'Lock', e.locked)}${btn('del', 'Delete')}</div>`;
  } else {
    h += `<h4>${doc.kind === 'photo' ? 'Canvas' : doc.kind === 'slides' ? 'Slide' : 'Page'}</h4>` + colour('page.bg', 'Background', page().bg, true);
    if (doc.kind === 'slides') h += row('Layout', `<select data-k="layout"><option value="">Add a layout…</option><option value="title">Title</option><option value="content">Title and points</option><option value="two">Two columns</option><option value="section">Section</option><option value="blank">Blank</option></select>`) + row('Theme', `<select data-k="theme"><option value="">Change theme…</option>${Object.keys(TPL.THEMES).map(n => `<option>${n}</option>`).join('')}</select>`) + `<label class="dz-notes">Speaker notes<textarea data-k="notes" rows="4" dir="auto">${esc(page().notes)}</textarea></label>`;
    else h += row('Width', `<input type="number" data-k="doc.w" min="50" max="6000" value="${Math.round(doc.w)}">`) + row('Height', `<input type="number" data-k="doc.h" min="50" max="6000" value="${Math.round(doc.h)}">`);
  }
  if (page().els.length) h += `<h4>Layers</h4><div class="dz-layers">${[...page().els].reverse().map(q => `<div class="dz-layer" aria-current="${q.id === selId}"><button data-sel="${q.id}">${esc(q.type === 'text' ? (q.text || 'Text').slice(0, 24) : q.name || q.type)}</button><button data-eye="${q.id}" title="Show or hide">${q.hidden ? '◌' : '👁'}</button>${q.locked ? `<button data-unlock="${q.id}" title="Unlock">🔒</button>` : ''}</div>`).join('')}</div>`;
  const top = box.scrollTop; box.innerHTML = h; box.scrollTop = top;
}
function setKey(k, v, e){
  if (k.startsWith('filters.')) { e.filters = { ...(e.filters || {}), [k.slice(8)]: +v }; return; }
  if (['size', 'sw', 'radius', 'op'].includes(k)) v = +v; e[k] = v; if (k === 'stroke' && v && !e.sw) e.sw = 3;
}
let sliding = false;
function onInput(ev){
  const t = ev.target; if (t.dataset.pen) { pen[t.dataset.pen] = t.type === 'color' ? t.value : +t.value; return; }
  const k = t.dataset.k; if (!k || t.tagName === 'SELECT' || k.startsWith('doc.')) return;
  if (!sliding) { mark(); sliding = true; }
  if (k === 'notes') page().notes = t.value; else if (k === 'page.bg') page().bg = t.value; else { const e = sel(); if (e) setKey(k, t.value, e); }
  render(); autosave();
}
function onChange(ev){
  const t = ev.target, k = t.dataset.k; if (!k) return;
  if (k === 'layout') { if (!t.value) return; mark(); const made = TPL.slideLayout(t.value, doc, page()); page().els.push(...made.els); changed(); return; }
  if (k === 'theme') { if (!t.value) return; mark(); TPL.applyTheme(doc, t.value); changed(); return; }
  if (k.startsWith('doc.')) { const v = Math.max(50, Math.min(6000, +t.value || 0)); mark(); doc[k.slice(4)] = v; changed(); return; }
  if (t.tagName === 'SELECT') { const e = sel(); if (e) { mark(); e[k] = t.value; } }
  sliding = false; changed();
}
function onPanelClick(ev){
  const b = ev.target.closest('button'); if (!b) return; const d = b.dataset, e = sel();
  if (d.sel) { selId = d.sel; tool = 'select'; tools(); changed(); return; }
  if (d.eye || d.unlock) { const q = page().els.find(x => x.id === (d.eye || d.unlock)); mark(); if (d.eye) q.hidden = !q.hidden; else q.locked = false; selId = q.id; changed(); return; }
  if (d.none) { mark(); if (d.none === 'page.bg') page().bg = 'none'; else if (e) e[d.none] = ''; changed(); return; }
  act(d.a);
}
function act(a){
  if (!a) return; const e = sel(), els = page().els;
  if (a === 'applycrop') return void applyCrop(); if (a === 'cancelcrop') { cropBox = null; tool = 'select'; tools(); changed(); return; }
  if (!e) return; if (a === 'type') return startText(e); if (a === 'removebg') return void removeBg(e); if (a === 'crop') { tool = 'crop'; cropBox = null; tools(); panel(); render(); return; }
  mark(); const i = els.indexOf(e);
  if (['bold', 'italic', 'underline', 'shadow', 'flipH', 'flipV'].includes(a)) e[a] = !e[a];
  else if (a.startsWith('al-')) e.align = a.slice(3); else if (a.startsWith('va-')) e.valign = a.slice(3);
  else if (a.startsWith('look:')) e.filters = { ...LOOKS[a.slice(5)] };
  else if (a === 'front' && i < els.length - 1) [els[i], els[i + 1]] = [els[i + 1], els[i]];
  else if (a === 'back' && i > 0) [els[i], els[i - 1]] = [els[i - 1], els[i]];
  else if (a === 'centre') { e.x = (doc.w - e.w) / 2; e.y = (doc.h - e.h) / 2; }
  else if (a === 'fillpage') { const k = Math.max(doc.w / e.w, doc.h / e.h); e.w *= k; e.h *= k; e.x = (doc.w - e.w) / 2; e.y = (doc.h - e.h) / 2; e.rot = 0; els.splice(i, 1); els.unshift(e); }
  else if (a === 'dup') { const c = clone(e); c.id = uid(); c.x += doc.w * .02; c.y += doc.w * .02; els.push(c); selId = c.id; }
  else if (a === 'lock') e.locked = !e.locked;
  else if (a === 'del') { els.splice(i, 1); selId = null; }
  changed();
}

/* ---------- files out ---------- */
const safeName = () => (doc.name || NAMES[doc.kind]).replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Design';
const blobOf = (c, type, q) => new Promise(r => c.toBlob(r, type, q));
export async function build(fmt){
  endText(true); const n = safeName();
  if (fmt === 'png' || fmt === 'jpg') { const c = await pageCanvas(doc, pi, exportScale(), fmt === 'jpg'); return { blob: await blobOf(c, fmt === 'png' ? 'image/png' : 'image/jpeg', .92), name: n + (doc.pages.length > 1 ? ` ${pi + 1}` : '') + '.' + fmt }; }
  if (fmt === 'pdf') { await lib('jspdf'); const k = doc.kind === 'photo' ? .75 : 1, W = doc.w * k, H = doc.h * k; const pdf = new window.jspdf.jsPDF({ unit: 'pt', format: [W, H], orientation: W > H ? 'landscape' : 'portrait', compress: true });
    for (let i = 0; i < doc.pages.length; i++) { if (i) pdf.addPage([W, H], W > H ? 'landscape' : 'portrait'); const c = await pageCanvas(doc, i, exportScale(), true); pdf.addImage(c.toDataURL('image/jpeg', .92), 'JPEG', 0, 0, W, H); }
    return { blob: pdf.output('blob'), name: n + '.pdf' }; }
  if (fmt === 'pptx') { await lib('pptxgen'); await ready(doc); return { blob: await pptx(), name: n + '.pptx' }; }
  return { blob: new Blob([serial()], { type: 'application/json' }), name: n + '.tmdesign' };
}
async function pptx(){
  const P = new window.PptxGenJS(); const W = doc.w / 72, H = doc.h / 72; P.defineLayout({ name: 'TERMITE', width: W, height: H }); P.layout = 'TERMITE'; P.author = ' '; P.company = ' '; P.title = safeName();
  const hx = c => String(c || '#000000').replace('#', '').slice(0, 6).toUpperCase();
  const raster = async e => { const pad = (e.sw || 0) + (e.shadow ? 20 : 0), c = document.createElement('canvas'), k = Math.min(3, 2400 / Math.max(e.w, e.h)); c.width = Math.ceil((e.w + pad * 2) * k); c.height = Math.ceil((e.h + pad * 2) * k); const g = c.getContext('2d'); g.scale(k, k); g.translate(pad - e.x, pad - e.y); drawEl(g, { ...e, rot: 0, op: 1 }, k); return { data: c.toDataURL('image/png'), x: (e.x - pad) / 72, y: (e.y - pad) / 72, w: (e.w + pad * 2) / 72, h: (e.h + pad * 2) / 72 }; };
  for (const p of doc.pages) {
    const s = P.addSlide(); if (p.bgImg) s.background = { data: doc.assets[p.bgImg] }; else if (p.bg && p.bg !== 'none') s.background = { color: hx(p.bg) };
    for (const e of p.els) { if (e.hidden) continue; const at = { x: e.x / 72, y: e.y / 72, w: Math.max(.01, e.w / 72), h: Math.max(.01, e.h / 72), rotate: Math.round(((e.rot || 0) % 360 + 360) % 360) }, see = Math.round((1 - (e.op ?? 1)) * 100);
      if (e.type === 'text') s.addText(e.text || ' ', { ...at, fontSize: +(e.size).toFixed(1), fontFace: e.font || 'Segoe UI', color: hx(e.color), bold: !!e.bold, italic: !!e.italic, underline: e.underline ? { style: 'sng' } : undefined, align: e.align || 'left', valign: e.valign || 'top', margin: 2, rtlMode: rtl(e.text || ''), transparency: see, fill: e.fill ? { color: hx(e.fill), transparency: see } : undefined, line: e.stroke && e.sw ? { color: hx(e.stroke), width: e.sw } : undefined });
      else if (e.type === 'image') s.addImage({ ...(e.filters || e.flipH || e.flipV || e.shadow ? await raster(e) : { data: doc.assets[e.asset], ...at }), rotate: at.rotate, transparency: see });
      else if (e.type === 'path') s.addImage({ ...(await raster(e)), rotate: at.rotate, transparency: see });
      else if (e.type === 'line' || e.type === 'arrow') s.addShape(P.ShapeType.line, { ...at, y: (e.y + e.h / 2) / 72, h: 0, line: { color: hx(e.stroke), width: e.sw || 3, transparency: see, endArrowType: e.type === 'arrow' ? 'triangle' : 'none' } });
      else { const type = e.type === 'ellipse' ? P.ShapeType.ellipse : e.type === 'triangle' ? P.ShapeType.triangle : e.type === 'star' ? P.ShapeType.star5 : e.radius ? P.ShapeType.roundRect : P.ShapeType.rect;
        const o = { ...at, fill: e.fill ? { color: hx(e.fill), transparency: see } : { color: 'FFFFFF', transparency: 100 }, line: e.stroke && e.sw ? { color: hx(e.stroke), width: e.sw } : { color: 'FFFFFF', transparency: 100 }, rectRadius: e.radius ? Math.min(e.radius, e.w / 2, e.h / 2) / 72 : undefined };
        if (e.text) s.addText(e.text, { ...o, shape: type, fontSize: +(e.size || 20).toFixed(1), fontFace: e.font || 'Segoe UI', color: hx(e.color || '#111111'), bold: !!e.bold, italic: !!e.italic, align: e.align || 'center', valign: e.valign || 'middle', margin: 2 }); else s.addShape(type, o); } }
    if (p.notes) s.addNotes(p.notes);
  }
  return P.write({ outputType: 'blob' });
}

/* ---------- dialogs ---------- */
function dialog(title, body, wire){ const d = document.createElement('dialog'); d.className = 'k-dlg dz-dlg'; d.innerHTML = `<h2>${esc(title)}</h2>${body}<div class="acts"><button class="btn" data-x>Close</button></div>`; document.body.append(d); const close = () => { d.close(); d.remove(); }; d.querySelector('[data-x]').onclick = close; d.oncancel = () => d.remove(); wire(d, close); d.showModal(); return d; }
function exportDialog(){
  const formats = [...(doc.kind === 'slides' ? [['pptx', 'PowerPoint (.pptx)']] : []), ['pdf', 'PDF'], ['png', doc.kind === 'photo' ? 'PNG (keeps see-through areas)' : 'Picture (PNG)'], ['jpg', 'Picture (JPG)'], ...(doc.kind === 'flyer' ? [['pptx', 'PowerPoint (.pptx)']] : []), ['project', 'Termite project (edit later)']];
  dialog('Save or send', `<label class="kf"><span>Format</span><select id="dz-fmt">${formats.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></label><div class="dz-btns big"><button class="btn primary" data-go="save">Save</button><button class="btn" data-go="whatsapp">WhatsApp</button><button class="btn" data-go="email">Email</button></div>`, (d, close) => {
    d.querySelectorAll('[data-go]').forEach(b => b.onclick = async () => { const fmt = d.querySelector('#dz-fmt').value, how = b.dataset.go; close(); status('Preparing the file…', 0);
      try { const f = await build(fmt); dirty = false; document.getElementById('status')?.classList.add('hide'); if (how === 'save') await T.save(f.blob, f.name); else { const S = await import('./sendto.js'); if (how === 'whatsapp') await S.whatsapp(f.blob, f.name, safeName()); else await S.email(f.blob, f.name, safeName(), 'Please see the attached file.'); } }
      catch (e) { status('Couldn\'t make the file: ' + (e.message || e), 8000); } }); });
}
function chooser(kind){
  dialog('New ' + (kind === 'slides' ? 'presentation' : kind === 'flyer' ? 'design' : 'picture'), `<div class="dz-tpls">${TPL.list(kind).map(([id, name, note]) => `<button class="dz-tpl" data-t="${id}"><b>${esc(name)}</b><span>${esc(note)}</span></button>`).join('')}</div>`, (d, close) => {
    d.querySelectorAll('[data-t]').forEach(b => b.onclick = async () => { const id = b.dataset.t; close();
      if (kind === 'photo' && (id === 'open' || id === 'camera')) { const [f] = await pick('image/*', false, id === 'camera'); if (f) await openPicture(f); return; }
      use(TPL.make(kind, id)); }); });
}
const hasWork = () => doc && doc.pages.some(p => p.els.length);
async function use(d){ if (dirty && doc?.kind === d.kind && hasWork() && !(await T.ask('Replace what is on the canvas now? Save it first if you want to keep it.', 'Replace'))) return false; dirty = false; const prev = doc?.kind === d.kind ? serial() : null; endText(false); doc = d; pi = 0; selId = null; undo = []; redo = []; tool = 'select'; cropBox = null; zoom = 1; imgs.clear(); head(); tools(); changed(); if (prev) dbSet(d.kind + ':previous', prev).catch(() => {}); return true; }
async function openPicture(file){ // returns once the picture is on the canvas
  const im = await readImage(file, 4096); const d = { kind: 'photo', name: file.name.replace(/\.[^.]+$/, ''), w: im.w, h: im.h, assets: {}, pages: [{ bg: 'none', notes: '', els: [] }] }; d.assets.a0 = im.url; d.pages[0].els.push({ id: uid(), type: 'image', asset: 'a0', x: 0, y: 0, w: im.w, h: im.h, name: 'Background' }); if (!(await use(d))) return; selId = d.pages[0].els[0].id; changed(); }
export async function openFile(file){
  try {
    if (/\.pptx$/i.test(file.name)) { await lib('jszip'); status('Opening ' + file.name + '…', 0); const { readPptx } = await import('./pptx-read.js'); const d = await readPptx(file); show(); if (await use(d)) status('Opened. Animations and some special effects in the original aren\'t carried over.', 7000); }
    else if (/\.tmdesign$/i.test(file.name)) { const d = JSON.parse(await file.text()); if (!NAMES[d.kind] || !Array.isArray(d.pages) || !d.pages.length) throw new Error('This isn\'t a Termite design file.'); show(); await use(d); }
    else { show(); await openPicture(file); }
  } catch (e) { status('Couldn\'t open that file: ' + (e.message || e), 8000); }
}
/** Open a ready-made document (used by the PDF converters). */
export function load(d){ show(); return use(d); }

/* ---------- presenting ---------- */
async function present(){
  endText(true); await ready(doc); let i = pi; const o = document.createElement('div'); o.className = 'dz-show'; o.tabIndex = 0;
  o.innerHTML = `<canvas></canvas><div class="dz-sbar"><button data-s="prev" aria-label="Previous">‹</button><span></span><button data-s="next" aria-label="Next">›</button><button data-s="notes">Notes</button><button data-s="end" aria-label="End show">✕</button></div><div class="dz-snotes" hidden></div>`;
  document.body.append(o);
  const paintSlide = async () => { const k = Math.min(innerWidth / doc.w, innerHeight / doc.h), dpr = window.devicePixelRatio || 1; const c = await pageCanvas(doc, i, k * dpr, true), cv = o.querySelector('canvas'); cv.width = c.width; cv.height = c.height; cv.style.width = doc.w * k + 'px'; cv.style.height = doc.h * k + 'px'; cv.getContext('2d').drawImage(c, 0, 0); cv.classList.remove('in'); void cv.offsetWidth; cv.classList.add('in'); o.querySelector('.dz-sbar span').textContent = `${i + 1} / ${doc.pages.length}`; o.querySelector('.dz-snotes').textContent = doc.pages[i].notes || 'No notes for this slide.'; };
  const end = () => { o.remove(); removeEventListener('resize', paintSlide); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); pi = i; selId = null; changed(); };
  const go = n => { const j = Math.max(0, Math.min(doc.pages.length - 1, i + n)); if (j !== i) { i = j; paintSlide(); } };
  let x0 = null; o.onpointerdown = e => { if (!e.target.closest('.dz-sbar,.dz-snotes')) x0 = e.clientX; };
  o.onpointerup = e => { if (x0 == null) return; const dx = e.clientX - x0; x0 = null; if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1); else go(e.clientX < innerWidth / 3 ? -1 : 1); };
  o.querySelector('.dz-sbar').onclick = e => { const s = e.target.closest('[data-s]')?.dataset.s; if (s === 'prev') go(-1); else if (s === 'next') go(1); else if (s === 'end') end(); else if (s === 'notes') { const n = o.querySelector('.dz-snotes'); n.hidden = !n.hidden; } };
  o.onkeydown = e => { e.stopPropagation(); if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(e.key)) go(1); else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(e.key)) go(-1); else if (e.key === 'Escape') end(); else if (e.key === 'Home') go(-1e6); else if (e.key === 'End') go(1e6); else return; e.preventDefault(); };
  addEventListener('resize', paintSlide); o.focus(); o.requestFullscreen?.().catch(() => {}); await paintSlide();
}

/* ---------- shell ---------- */
function head(){ $('.dz-title').textContent = NAMES[doc.kind]; $('#dz-name').value = doc.name || ''; $('[data-m=present]').hidden = doc.kind !== 'slides'; root.dataset.kind = doc.kind; }
function tools(){
  const b = (t, l) => `<button class="dz-b" data-t="${t}" aria-pressed="${tool === t}">${l}</button>`, i = (a, l) => `<button class="dz-b" data-add="${a}">${l}</button>`;
  $('.dz-tools').innerHTML = `<button class="dz-b" data-m="undo" title="Undo">↶</button><button class="dz-b" data-m="redo" title="Redo">↷</button><i></i>${b('select', 'Select')}${i('h', 'Heading')}${i('p', 'Text')}${i('img', 'Picture')}${i('cam', 'Camera')}<select class="dz-b" data-shape aria-label="Add a shape"><option value="">Shape…</option><option value="rect">Rectangle</option><option value="round">Rounded box</option><option value="ellipse">Oval</option><option value="triangle">Triangle</option><option value="star">Star</option><option value="line">Line</option><option value="arrow">Arrow</option></select><i></i>${b('draw', 'Draw')}${b('erase', 'Eraser')}${b('wand', 'Magic wand')}${b('crop', 'Crop')}<i></i><button class="dz-b" data-m="zout" title="Zoom out">−</button><button class="dz-b" data-m="zfit" title="Fit">Fit</button><button class="dz-b" data-m="zin" title="Zoom in">＋</button>`;
}
function onTool(ev){
  const b = ev.target.closest('button'); if (!b) return; const d = b.dataset; endText(true);
  if (d.t) { tool = d.t; cropBox = null; if (tool === 'draw') selId = null; if ((tool === 'erase' || tool === 'wand') && sel()?.type !== 'image') selId = [...page().els].reverse().find(e => e.type === 'image' && !e.hidden && !e.locked)?.id || null; tools(); panel(); render(); }
  else if (d.add === 'h' || d.add === 'p') addText(d.add); else if (d.add) addPictures(d.add === 'cam');
  else if (d.m === 'undo') restore(undo, redo); else if (d.m === 'redo') restore(redo, undo);
  else if (d.m) { zoom = d.m === 'zfit' ? 1 : Math.max(.25, Math.min(6, zoom * (d.m === 'zin' ? 1.25 : .8))); render(); }
}
function onKey(ev){
  if (!root || root.hidden || document.querySelector('dialog[open], .dz-show') || /INPUT|TEXTAREA|SELECT/.test(ev.target.tagName)) return;
  const e = sel(), mod = ev.ctrlKey || ev.metaKey, k = ev.key.toLowerCase();
  if (mod && k === 'z') restore(ev.shiftKey ? redo : undo, ev.shiftKey ? undo : redo); else if (mod && k === 'y') restore(redo, undo);
  else if (mod && k === 'd' && e) act('dup'); else if (mod && k === 's') exportDialog(); else if (mod && k === 'c' && e) onKey.clip = clone(e);
  else if (mod && k === 'v' && onKey.clip) { mark(); const c = clone(onKey.clip); c.id = uid(); c.x += 12; c.y += 12; page().els.push(c); selId = c.id; changed(); }
  else if ((k === 'delete' || k === 'backspace') && e) act('del'); else if (k === 'escape') { selId = null; tool = 'select'; tools(); changed(); }
  else if (k.startsWith('arrow') && e && !e.locked) { mark(); const n = ev.shiftKey ? 10 : 1; if (k === 'arrowleft') e.x -= n; if (k === 'arrowright') e.x += n; if (k === 'arrowup') e.y -= n; if (k === 'arrowdown') e.y += n; changed(); }
  else if (!mod && k === 'pagedown' && pi < doc.pages.length - 1) { pi++; selId = null; changed(); } else if (!mod && k === 'pageup' && pi > 0) { pi--; selId = null; changed(); }
  else return; ev.preventDefault(); ev.stopImmediatePropagation();
}
function shell(){
  if (root) return;
  if (!document.querySelector('link[data-dz]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'design.css'; l.dataset.dz = '1'; l.onload = () => render(); document.head.append(l); }
  root = document.createElement('div'); root.className = 'dz'; root.hidden = true; root.setAttribute('role', 'region'); root.setAttribute('aria-label', 'Design editor');
  root.innerHTML = `<div class="dz-top"><button class="dz-b" data-m="close">← Back</button><b class="dz-title"></b><input id="dz-name" aria-label="File name" placeholder="Name"><span class="dz-sp"></span><button class="dz-b" data-m="new">New</button><button class="dz-b" data-m="open">Open</button><button class="dz-b" data-m="present">▶ Present</button><button class="dz-b primary" data-m="export">Save / Send</button></div><div class="dz-tools" role="toolbar" aria-label="Insert and edit"></div><div class="dz-body"><div class="dz-pages"></div><div class="dz-stage"><canvas id="dz-cv"></canvas></div><div class="dz-panel"></div></div>`;
  document.body.append(root);
  $('.dz-top').onclick = async ev => { const m = ev.target.closest('button')?.dataset.m; if (!m) return; endText(true);
    if (m === 'close') { root.hidden = true; } else if (m === 'new') chooser(doc.kind); else if (m === 'present') present(); else if (m === 'export') exportDialog();
    else if (m === 'open') { const [f] = await pick(doc.kind === 'photo' ? 'image/*,.tmdesign' : '.pptx,.tmdesign,image/*'); if (!f) return; if (doc.kind !== 'photo' && f.type.startsWith('image/')) { const im = await readImage(f); add({ type: 'image', asset: addAsset(im.url), ...centred(im.w * Math.min(doc.w * .7 / im.w, doc.h * .7 / im.h), im.h * Math.min(doc.w * .7 / im.w, doc.h * .7 / im.h)), name: f.name }); } else openFile(f); } };
  $('#dz-name').oninput = ev => { doc.name = ev.target.value; autosave(); };
  $('.dz-tools').onclick = onTool; $('.dz-tools').onchange = ev => { if (ev.target.dataset.shape != null && ev.target.value) { addShape(ev.target.value); ev.target.value = ''; } };
  const pn = $('.dz-panel'); pn.oninput = onInput; pn.onchange = onChange; pn.onclick = onPanelClick;
  const cv = $('#dz-cv'); cv.onpointerdown = down; cv.onpointermove = move; cv.onpointerup = cv.onpointercancel = () => { lastErase = drag?.kind === 'erase' ? drag : null; up(); };
  addEventListener('resize', () => render()); addEventListener('keydown', onKey, true);
  for (const t of ['dragover', 'drop']) root.addEventListener(t, ev => { ev.preventDefault(); ev.stopPropagation(); if (t === 'drop') { const f = ev.dataTransfer.files[0]; if (!f) return; if (doc.kind !== 'photo' && f.type.startsWith('image/')) readImage(f).then(im => { const k = Math.min(doc.w * .7 / im.w, doc.h * .7 / im.h); add({ type: 'image', asset: addAsset(im.url), ...centred(im.w * k, im.h * k), name: f.name }); }); else openFile(f); } });
}
function show(){ shell(); root.hidden = false; }
/** Open one of the three tools, picking up where it was left. */
export async function open(kind){
  shell(); endText(true); let saved = null; try { saved = await dbGet(kind); } catch (e) {}
  root.hidden = false;
  if (doc?.kind !== kind) { undo = []; redo = []; selId = null; pi = 0; tool = 'select'; cropBox = null; zoom = 1; imgs.clear(); doc = saved ? JSON.parse(saved) : TPL.make(kind, 'blank'); head(); tools(); }
  changed(); if (!saved) chooser(kind); else dirty = hasWork();
}
export const api = { get doc(){ return doc; }, get page(){ return pi; }, select: id => { selId = id; changed(); }, add, addShape, act, use, removeBg: () => removeBg(sel()), build, view: () => view };
