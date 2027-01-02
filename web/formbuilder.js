// Create fillable PDF forms: start blank, from a template, or on the PDF that is open, and place real form fields.
const T = window.termite;
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const loaded = {};
const lib = n => loaded[n] ||= new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'lib/' + n + '.js'; s.onload = res; s.onerror = () => { delete loaded[n]; rej(new Error('Could not load ' + n)); }; document.head.append(s); });
const uid = () => Math.random().toString(36).slice(2, 8);
const SIZES = { A4: [595, 842], Letter: [612, 792] };
const TYPES = { label: ['Words', 220, 18], heading: ['Heading', 380, 30], text: ['Text box', 240, 22], area: ['Large text box', 420, 80], check: ['Tick box', 15, 15], radio: ['Choice buttons', 220, 60], list: ['Drop-down list', 200, 22], date: ['Date', 120, 22], sign: ['Signature line', 220, 40] };

const W = 515;
const f = (type, x, y, o = {}) => ({ id: uid(), type, x, y, w: TYPES[type][1], h: TYPES[type][2], label: '', options: '', required: false, size: type === 'heading' ? 22 : 11, ...o });
const pair = (y, label, type = 'text', o = {}) => [f('label', 40, y + 4, { label, w: 150 }), f(type, 195, y, { label, w: 360, ...o })];
export const TEMPLATES = {
  blank: () => [],
  contact: () => [f('heading', 40, 40, { label: 'Contact form', w: W }), ...pair(100, 'Full name', 'text', { required: true }), ...pair(135, 'Email', 'text', { required: true }), ...pair(170, 'Phone'), ...pair(205, 'Address', 'area', { h: 60 }), ...pair(280, 'Message', 'area', { h: 150 }), f('check', 195, 450, { label: 'You may contact me' }), f('label', 218, 451, { label: 'You may contact me', w: 300 }), ...pair(500, 'Signature', 'sign'), ...pair(560, 'Date', 'date', { w: 140 })],
  register: () => [f('heading', 40, 40, { label: 'Registration form', w: W }), ...pair(100, 'Full name', 'text', { required: true }), ...pair(135, 'Date of birth', 'date', { w: 140 }), ...pair(170, 'Email'), ...pair(205, 'Phone'), ...pair(240, 'Country', 'text'), ...pair(280, 'Attending', 'radio', { options: 'In person\nOnline', h: 40 }), ...pair(340, 'Session', 'list', { options: 'Morning\nAfternoon\nFull day', w: 200 }), ...pair(380, 'Special needs', 'area', { h: 80 }), ...pair(490, 'Signature', 'sign'), ...pair(550, 'Date', 'date', { w: 140 })],
  feedback: () => [f('heading', 40, 40, { label: 'Feedback form', w: W }), ...pair(100, 'Your name'), ...pair(140, 'Overall rating', 'radio', { options: 'Excellent\nGood\nFair\nPoor', h: 80 }), ...pair(240, 'What went well?', 'area', { h: 120 }), ...pair(380, 'What could be better?', 'area', { h: 120 })],
};

/** Write the fields into a PDF. base: bytes of an existing PDF, or null for blank pages of `size`. */
export async function buildPdf({ base = null, size = 'A4', pages, title = 'Form', lang = (navigator.language || 'en') }){
  await lib('pdf-lib'); const P = window.PDFLib, { PDFName, PDFHexString, PDFString, PDFBool, rgb } = P, N = s => PDFName.of(s);
  const doc = base ? await P.PDFDocument.load(base, { updateMetadata: false }) : await P.PDFDocument.create({ updateMetadata: false });
  if (!base) for (let i = 0; i < pages.length; i++) doc.addPage(SIZES[size]);
  const form = doc.getForm(), font = await doc.embedFont('Helvetica'), bold = await doc.embedFont('Helvetica-Bold'), used = new Set(form.getFields().map(x => x.getName()));
  const named = s => { let n = (s || 'field').replace(/[.]/g, ' ').trim().slice(0, 60) || 'field', out = n, k = 2; while (used.has(out)) out = n + ' ' + k++; used.add(out); return out; };
  const fits = s => { try { font.encodeText(s); return true; } catch (e) { return false; } };
  // words the built-in font can't write (other scripts, emoji) are drawn as a sharp picture
  async function draw(page, str, x, top, size, isBold, width){
    if (fits(str)) { let line = '', y = top - size; const F = isBold ? bold : font; for (const word of str.split(/(\s+)/)) { if (F.widthOfTextAtSize(line + word, size) > width && line) { page.drawText(line.trimEnd(), { x, y, size, font: F, color: rgb(.1, .1, .12) }); y -= size * 1.25; line = word.trim() ? word : ''; } else line += word; } if (line) page.drawText(line, { x, y, size, font: F, color: rgb(.1, .1, .12) }); return; }
    const c = document.createElement('canvas'), g = c.getContext('2d'), k = 4, fnt = `${isBold ? 700 : 400} ${size * k}px sans-serif`; g.font = fnt; const w = Math.ceil(g.measureText(str).width) + 8; c.width = w; c.height = Math.ceil(size * k * 1.4); g.font = fnt; g.fillStyle = '#1a1a1f'; g.textBaseline = 'alphabetic'; g.fillText(str, 4, size * k); const img = await doc.embedPng(c.toDataURL('image/png')); const dw = Math.min(width, w / k), dh = c.height / k * (dw / (w / k)); page.drawImage(img, { x, y: top - dh, width: dw, height: dh });
  }
  const box = { borderColor: rgb(.45, .5, .56), borderWidth: .8, backgroundColor: rgb(.96, .97, .99) };
  for (let i = 0; i < pages.length; i++) {
    const page = doc.getPage(i), H = page.getHeight();
    for (const q of [...pages[i]].sort((a, b) => a.y - b.y || a.x - b.x)) {
      const y = H - q.y - q.h, opts = q.options.split('\n').map(s => s.trim()).filter(Boolean), at = { x: q.x, y, width: q.w, height: q.h, ...box };
      const finish = (field, label) => { field.acroField.dict.set(N('TU'), PDFHexString.fromText(label || q.label || q.type)); if (q.required) field.enableRequired(); };
      if (q.type === 'label' || q.type === 'heading') { await draw(page, q.label, q.x, H - q.y, q.size, q.type === 'heading', q.w); continue; }
      if (q.type === 'check') { const c = form.createCheckBox(named(q.label || 'Tick box')); c.addToPage(page, at); finish(c); }
      else if (q.type === 'radio') { const g = form.createRadioGroup(named(q.label || 'Choice')); const list = opts.length ? opts : ['Yes', 'No']; const step = q.h / list.length; for (let k = 0; k < list.length; k++) { const ry = H - q.y - step * k - 14; g.addOptionToPage(list[k], page, { x: q.x, y: ry, width: 13, height: 13, ...box }); await draw(page, list[k], q.x + 20, ry + 12.5, 11, false, q.w - 20); } finish(g); }
      else if (q.type === 'list') { const d = form.createDropdown(named(q.label || 'List')); d.addOptions(opts.length ? opts : ['Option 1', 'Option 2']); d.addToPage(page, { ...at, font }); d.setFontSize(11); finish(d); }
      else if (q.type === 'sign') { page.drawLine({ start: { x: q.x, y: y + 2 }, end: { x: q.x + q.w, y: y + 2 }, thickness: .8, color: rgb(.2, .2, .25) }); const t = form.createTextField(named(q.label || 'Signature')); t.addToPage(page, { x: q.x, y: y + 4, width: q.w, height: q.h - 4, borderWidth: 0, font }); t.setFontSize(16); finish(t, (q.label || 'Signature') + ' (type your name, or sign with Fill and sign)'); }
      else { const t = form.createTextField(named(q.label || (q.type === 'date' ? 'Date' : 'Text'))); if (q.type === 'area') t.enableMultiline(); t.addToPage(page, { ...at, font }); t.setFontSize(11); finish(t, q.type === 'date' ? (q.label || 'Date') + ' (day, month and year)' : q.label); }
    }
    page.node.set(N('Tabs'), N('R'));
  }
  form.updateFieldAppearances(font);
  doc.setTitle(title); doc.catalog.set(N('Lang'), PDFString.of(lang)); doc.catalog.set(N('ViewerPreferences'), doc.context.obj({ DisplayDocTitle: PDFBool.True }));
  return doc.save();
}

/* ---------- the designer ---------- */
export async function open(){
  const has = !!T.pdf();
  const start = await new Promise(res => { const d = document.createElement('dialog'); d.className = 'k-dlg'; d.innerHTML = `<h2>Create a fillable form</h2><div class="fb-start">${has ? '<button class="btn primary" data-v="pdf">On the open PDF</button>' : ''}<button class="btn" data-v="blank">Blank page</button><button class="btn" data-v="contact">Contact form</button><button class="btn" data-v="register">Registration</button><button class="btn" data-v="feedback">Feedback</button></div><label class="kf"><span>Paper for a new form</span><select><option>A4</option><option>Letter</option></select></label><div class="acts"><button class="btn" data-v="">Cancel</button></div>`; document.body.append(d); const end = v => { const size = d.querySelector('select').value; d.close(); d.remove(); res(v ? { v, size } : null); }; d.onclick = e => { const b = e.target.closest('[data-v]'); if (b) end(b.dataset.v); }; d.oncancel = () => end(''); d.showModal(); });
  if (!start) return;
  let base = null, backgrounds = [], dims = [SIZES[start.size]], pages = [[]], title = 'Form';
  if (start.v === 'pdf') {
    base = new Uint8Array(await T.pdfBytes()); title = T.pdfName().replace(/\.pdf$/i, ''); const pdf = T.pdf(); dims = []; pages = [];
    for (let n = 1; n <= pdf.numPages; n++) { T.status(`Preparing page ${n}…`, 0); const p = await pdf.getPage(n), v = p.getViewport({ scale: 1 }), vp = p.getViewport({ scale: 1.6 }), c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height; await p.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise; backgrounds.push(c.toDataURL('image/jpeg', .85)); dims.push([v.width, v.height]); pages.push([]); }
    document.getElementById('status')?.classList.add('hide');
  } else { pages = [TEMPLATES[start.v]()]; if (start.v !== 'blank') title = pages[0][0].label; }
  let pi = 0, sel = null, k = 1;
  const o = document.createElement('div'); o.className = 'pt-full fb';
  o.innerHTML = `<div class="pt-fbar"><button class="tb" data-a="close">← Back</button><input class="fb-title" aria-label="Form title" value="${esc(title)}"><span class="sp"></span><button class="tb" data-a="prev" aria-label="Previous page">‹</button><span class="fb-no"></span><button class="tb" data-a="next" aria-label="Next page">›</button>${base ? '' : '<button class="tb" data-a="addpage">Add page</button>'}<button class="tb primary" data-a="done">Make the form</button></div>
  <div class="pt-fbar fb-add">${Object.entries(TYPES).map(([id, [n]]) => `<button class="tb" data-add="${id}">＋ ${n}</button>`).join('')}</div>
  <div class="fb-body"><div class="fb-stage"><div class="fb-page"></div></div><div class="fb-props"></div></div>`;
  document.body.append(o);
  const q = s => o.querySelector(s), pageEl = q('.fb-page'), cur = () => pages[pi].find(x => x.id === sel);
  const text = x => x.type === 'label' || x.type === 'heading' ? x.label || 'Words' : x.type === 'check' ? '' : x.type === 'radio' ? (x.options || 'Yes\nNo').split('\n').map(s => '◯ ' + s).join('\n') : x.type === 'list' ? (x.label || 'List') + ' ▾' : x.label || TYPES[x.type][0];
  function draw(){
    const [w, h] = dims[pi]; k = Math.max(.35, Math.min(1.5, (q('.fb-stage').clientWidth - 24) / w)); Object.assign(pageEl.style, { width: w * k + 'px', height: h * k + 'px', backgroundImage: backgrounds[pi] ? `url(${backgrounds[pi]})` : '' });
    pageEl.innerHTML = pages[pi].map(x => `<div class="fb-f fb-${x.type}${x.id === sel ? ' on' : ''}" data-id="${x.id}" style="left:${x.x * k}px;top:${x.y * k}px;width:${x.w * k}px;height:${x.h * k}px;font-size:${(x.type === 'heading' || x.type === 'label' ? x.size : 10) * k}px">${esc(text(x))}${x.required ? ' *' : ''}<i></i></div>`).join('');
    q('.fb-no').textContent = `${pi + 1} / ${pages.length}`;
  }
  function props(){
    const x = cur(), box = q('.fb-props');
    if (!x) { box.innerHTML = '<p class="muted">Add a field with the ＋ buttons, then drag it into place. Drag its bottom-right corner to resize. Tap a field to name it.</p>'; return; }
    box.innerHTML = `<h4>${TYPES[x.type][0]}</h4><label class="kf"><span>${x.type === 'label' || x.type === 'heading' ? 'Words' : 'Name (read aloud to the person filling it)'}</span><input data-k="label" value="${esc(x.label)}" dir="auto"></label>${x.type === 'label' || x.type === 'heading' ? `<label class="kf"><span>Size</span><input type="number" data-k="size" min="6" max="48" value="${x.size}"></label>` : `<label class="k-check"><input type="checkbox" data-k="required"${x.required ? ' checked' : ''}> <span>Must be filled in</span></label>`}${x.type === 'radio' || x.type === 'list' ? `<label class="kf"><span>Choices, one per line</span><textarea data-k="options" rows="5" dir="auto">${esc(x.options)}</textarea></label>` : ''}<div class="kf-row"><button class="btn" data-a="dup">Duplicate</button><button class="btn" data-a="del">Delete</button></div>`;
  }
  q('.fb-props').oninput = e => { const x = cur(), key = e.target.dataset.k; if (!x || !key) return; x[key] = e.target.type === 'checkbox' ? e.target.checked : key === 'size' ? +e.target.value || 11 : e.target.value; draw(); };
  let drag = null;
  pageEl.onpointerdown = e => { const el = e.target.closest('.fb-f'); const was = sel; sel = el?.dataset.id || null; if (el) { const x = cur(); drag = { x, ox: x.x, oy: x.y, ow: x.w, oh: x.h, px: e.clientX, py: e.clientY, size: e.target.tagName === 'I' }; pageEl.setPointerCapture(e.pointerId); e.preventDefault(); } if (was !== sel) props(); draw(); };
  pageEl.onpointermove = e => { if (!drag) return; const dx = (e.clientX - drag.px) / k, dy = (e.clientY - drag.py) / k, x = drag.x, [w, h] = dims[pi]; if (drag.size) { x.w = Math.max(10, Math.min(w - x.x, drag.ow + dx)); x.h = Math.max(10, Math.min(h - x.y, drag.oh + dy)); } else { x.x = Math.round(Math.max(0, Math.min(w - x.w, drag.ox + dx)) / 2) * 2; x.y = Math.round(Math.max(0, Math.min(h - x.h, drag.oy + dy)) / 2) * 2; } draw(); };
  pageEl.onpointerup = pageEl.onpointercancel = () => drag = null;
  const resize = () => draw(); addEventListener('resize', resize);
  const close = () => { o.remove(); removeEventListener('resize', resize); };
  o.onclick = async e => {
    const add = e.target.closest('[data-add]')?.dataset.add, a = e.target.closest('[data-a]')?.dataset.a;
    if (add) { const [w, h] = dims[pi], last = cur(), st = q('.fb-stage'); let y = last ? last.y + last.h + 10 : pages[pi].length ? Math.max(...pages[pi].map(z => z.y + z.h)) + 10 : st.scrollTop / k + 30; if (y > h - 40) y = 40; const x = f(add, Math.min(last?.x ?? 60, w - TYPES[add][1]), y); if (add === 'label') x.label = 'Question'; if (add === 'heading') x.label = 'Heading'; if (add === 'radio') x.options = 'Yes\nNo'; if (add === 'list') x.options = 'Option 1\nOption 2'; pages[pi].push(x); sel = x.id; props(); draw(); }
    if (!a) return;
    if (a === 'close') { if (!pages.some(p => p.length) || await T.ask('Leave without making the form? The fields you placed will be lost.', 'Leave')) close(); }
    else if (a === 'prev' && pi > 0) { pi--; sel = null; props(); draw(); } else if (a === 'next' && pi < pages.length - 1) { pi++; sel = null; props(); draw(); }
    else if (a === 'addpage') { pages.push([]); dims.push(dims[0]); pi = pages.length - 1; sel = null; props(); draw(); }
    else if (a === 'dup' && cur()) { const c = { ...cur(), id: uid(), y: cur().y + cur().h + 8 }; pages[pi].push(c); sel = c.id; props(); draw(); }
    else if (a === 'del') { pages[pi] = pages[pi].filter(x => x.id !== sel); sel = null; props(); draw(); }
    else if (a === 'done') { if (!pages.some(p => p.length)) { T.status('Add at least one field first.'); return; } try { T.status('Making the form…', 0); const name = q('.fb-title').value.trim() || 'Form'; const out = await buildPdf({ base, size: start.size, pages, title: name }); close(); T.setMode('pdf'); await T.openPdfData(out, name.replace(/[\\/:*?"<>|]+/g, ' ') + (base ? ' (fillable)' : '') + '.pdf'); T.status('Your fillable form is ready. Use Save copy or Share to send it.', 8000); } catch (err) { T.status('Couldn\'t make the form: ' + (err.message || err), 9000); } }
  };
  props(); draw();
}
