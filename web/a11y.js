// Accessibility checks for PDFs and Word documents, with one-press fixes where it is safe to make them.
const T = window.termite;
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const loaded = {};
const lib = n => loaded[n] ||= new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'lib/' + n + '.js'; s.onload = res; s.onerror = () => { delete loaded[n]; rej(new Error('Could not load ' + n)); }; document.head.append(s); });

/** A dialog listing issues. Each may carry fix() (run on "Fix") and go() (run on "Show"). */
export function report(title, intro, issues, extra = []){
  return new Promise(res => {
    const d = document.createElement('dialog'); d.className = 'k-dlg pt-dlg wide';
    const rows = issues.map((q, i) => `<div class="a11y-row ${q.level || 'warn'}"><div><b>${q.level === 'error' ? 'Problem' : q.level === 'info' ? 'Note' : 'Check'}</b> ${esc(q.text)}${q.help ? `<small>${esc(q.help)}</small>` : ''}</div><span>${q.go ? `<button class="btn" data-go="${i}">Show</button>` : ''}${q.fix ? `<button class="btn" data-fix="${i}">Fix</button>` : ''}</span></div>`).join('');
    d.innerHTML = `<h2>${esc(title)}</h2><p class="muted">${esc(intro)}</p><div class="a11y-list">${rows || '<p>Nothing to fix was found.</p>'}</div><div class="acts"><button class="btn" data-x="">Close</button>${extra.map(([v, l]) => `<button class="btn primary" data-x="${v}">${esc(l)}</button>`).join('')}</div>`;
    document.body.append(d); const end = v => { d.close(); d.remove(); res(v); };
    d.oncancel = () => end('');
    d.onclick = async e => { const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.x !== undefined) return end(b.dataset.x);
      if (b.dataset.go !== undefined) { end(''); issues[+b.dataset.go].go(); return; }
      b.disabled = true; try { if (await issues[+b.dataset.fix].fix() === false) { b.disabled = false; return; } b.textContent = 'Fixed ✓'; } catch (err) { b.disabled = false; T.status(err.message || String(err), 8000); } };
    d.showModal();
  });
}
const ask = (label, value = '') => new Promise(res => { const d = document.createElement('dialog'); d.className = 'k-dlg'; d.innerHTML = `<form method="dialog"><h2>${esc(label)}</h2><label class="kf"><input name="v" value="${esc(value)}" dir="auto"></label><div class="acts"><button type="button" class="btn" data-x>Cancel</button><button class="btn primary">OK</button></div></form>`; document.body.append(d); const end = v => { d.close(); d.remove(); res(v); }; d.querySelector('form').onsubmit = e => { e.preventDefault(); end(d.querySelector('input').value.trim()); }; d.querySelector('[data-x]').onclick = () => end(null); d.oncancel = () => end(null); d.showModal(); d.querySelector('input').select(); });

/* ---------- PDF ---------- */
export async function checkPdf(){
  await lib('pdf-lib'); const P = window.PDFLib, { PDFName, PDFDict, PDFHexString, PDFBool } = P, N = s => PDFName.of(s);
  const pdf = T.pdf(), bytes = new Uint8Array(await T.pdfBytes()); T.status('Checking accessibility…', 0);
  const doc = await P.PDFDocument.load(bytes, { updateMetadata: false }), ctx = doc.context, cat = doc.catalog;
  const get = (d, k) => d instanceof PDFDict ? ctx.lookup(d.get(N(k))) : undefined;
  const issues = []; let dirty = false;
  const save = () => { dirty = true; };
  const title = doc.getTitle(), lang = get(cat, 'Lang')?.decodeText?.();
  if (!get(cat, 'StructTreeRoot')) issues.push({ level: 'error', text: 'The PDF is not tagged, so screen readers have to guess the reading order, headings and tables.', help: 'Termite can\'t add tags to a finished PDF. Make the document in Word with headings and picture descriptions, and export a tagged PDF from an editor that supports it.' });
  if (!title) issues.push({ level: 'error', text: 'The document has no title.', fix: async () => { const v = await ask('Document title', T.pdfName().replace(/\.pdf$/i, '')); if (!v) return false; doc.setTitle(v); let prefs = get(cat, 'ViewerPreferences'); if (!prefs) { prefs = ctx.obj({}); cat.set(N('ViewerPreferences'), prefs); } prefs.set(N('DisplayDocTitle'), PDFBool.True); save(); } });
  else if (get(get(cat, 'ViewerPreferences'), 'DisplayDocTitle') !== PDFBool.True) issues.push({ text: 'Readers show the file name instead of the title.', fix: () => { let prefs = get(cat, 'ViewerPreferences'); if (!prefs) { prefs = ctx.obj({}); cat.set(N('ViewerPreferences'), prefs); } prefs.set(N('DisplayDocTitle'), PDFBool.True); save(); } });
  if (!lang) issues.push({ level: 'error', text: 'No language is set, so a screen reader may use the wrong voice.', fix: async () => { const v = await ask('Language code (for example en, fr, es, ar, zh)', (navigator.language || 'en')); if (!v) return false; cat.set(N('Lang'), P.PDFString.of(v)); save(); } });
  const blank = [];
  for (let p = 1; p <= pdf.numPages; p++) { const tc = await (await pdf.getPage(p)).getTextContent(); if (!tc.items.some(i => i.str?.trim())) blank.push(p); }
  if (blank.length) issues.push({ level: 'error', text: `Page${blank.length > 1 ? 's' : ''} ${blank.slice(0, 12).join(', ')}${blank.length > 12 ? '…' : ''} ${blank.length > 1 ? 'have' : 'has'} no readable text (blank, or a picture of text).`, help: 'Close this, then use All tools › Scan to text (OCR).' });
  let unnamed = [], links = 0;
  try { for (const f of doc.getForm().getFields()) if (!get(f.acroField.dict, 'TU')) unnamed.push(f); } catch (e) {}
  if (unnamed.length) issues.push({ level: 'error', text: `${unnamed.length} form field${unnamed.length > 1 ? 's have' : ' has'} no spoken label.`, help: 'Fix uses each field\'s name as its label.', fix: () => { for (const f of unnamed) f.acroField.dict.set(N('TU'), PDFHexString.fromText(f.getName().replace(/[_.]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2'))); save(); } });
  for (const pg of doc.getPages()) { const an = pg.node.Annots(); if (!an) continue; for (let i = 0; i < an.size(); i++) { const a = ctx.lookup(an.get(i)); if (get(a, 'Subtype') === N('Link') && !get(a, 'Contents')) links++; } }
  if (links) issues.push({ text: `${links} link${links > 1 ? 's have' : ' has'} no description.`, help: 'Fix uses the web or email address as the description.', fix: () => { for (const pg of doc.getPages()) { const an = pg.node.Annots(); if (!an) continue; for (let i = 0; i < an.size(); i++) { const a = ctx.lookup(an.get(i)); if (get(a, 'Subtype') === N('Link') && !get(a, 'Contents')) { const uri = get(get(a, 'A'), 'URI'); a.set(N('Contents'), PDFHexString.fromText(uri?.decodeText?.() || 'Link within this document')); } } } save(); } });
  if (doc.getPages().some(pg => pg.node.Annots()?.size() && pg.node.get(N('Tabs')) !== N('S'))) issues.push({ text: 'The Tab key order through links and fields isn\'t set to follow the page.', fix: () => { for (const pg of doc.getPages()) if (pg.node.Annots()) pg.node.set(N('Tabs'), N('S')); save(); } });
  if (pdf.numPages > 9 && !(await pdf.getOutline())?.length) issues.push({ text: 'A long document with no bookmarks.', help: 'Add them with All tools › Bookmarks.' });
  issues.push({ level: 'info', text: 'Also check by eye: colour contrast, and that pictures carrying information are explained in the text.' });
  document.getElementById('status')?.classList.add('hide');
  await report('Accessibility check (PDF)', 'These are the common problems a program can find. Passing is not a certificate of WCAG or PDF/UA conformance.', issues);
  if (dirty) { await T.openPdfData(await doc.save({ updateFieldAppearances: false }), T.pdfName()); T.status('Fixes applied. Use Save copy to keep them.', 7000); }
}

/* ---------- Word ---------- */
const lum = c => { const m = /rgba?\((\d+), *(\d+), *(\d+)(?:, *([\d.]+))?/.exec(c); if (!m || m[4] === '0') return null; const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(+m[1]) + .7152 * f(+m[2]) + .0722 * f(+m[3]); };
export async function checkWord(){
  const ed = document.getElementById('doc'); if (!ed) return;
  const issues = [], changed = () => ed.dispatchEvent(new InputEvent('input', { bubbles: true }));
  const show = el => () => { el.scrollIntoView({ block: 'center' }); const r = document.createRange(); r.selectNodeContents(el); if (el.tagName === 'IMG') r.selectNode(el); const s = getSelection(); s.removeAllRanges(); s.addRange(r); };
  const PG = T.page?.get?.() || {};
  if (!PG.props?.title && !ed.querySelector('p.title')) issues.push({ text: 'The document has no title.', help: 'Set one in File › Document properties, or give the first line the Title style.' });
  ed.querySelectorAll('img').forEach((im, i) => { const alt = (im.getAttribute('alt') || '').trim(); if (!alt || /^(image|picture|img)?[\s_\-]*\d*(\.\w+)?$/i.test(alt)) issues.push({ level: 'error', text: `Picture ${i + 1} has no description (alt text).`, go: show(im), fix: async () => { const v = await ask(`Describe picture ${i + 1}`, ''); if (!v) return false; im.setAttribute('alt', v); changed(); } }); });
  const heads = [...ed.querySelectorAll('h1,h2,h3,h4,h5,h6')];
  let last = 0; for (const h of heads) { const n = +h.tagName[1]; if (!h.textContent.trim()) issues.push({ text: 'There is an empty heading.', go: show(h), fix: () => { h.remove(); changed(); } }); else if (last && n > last + 1) issues.push({ text: `Heading levels jump from ${last} to ${n} at “${h.textContent.trim().slice(0, 50)}”.`, go: show(h) }); last = n; }
  if (!heads.length && (ed.innerText.match(/\S+/g) || []).length > 250) issues.push({ text: 'A long document with no headings, so readers can\'t jump between parts.', help: 'Apply Heading 1 and Heading 2 from Home › Styles.' });
  ed.querySelectorAll('table:not(.nob)').forEach((t, i) => { if (t.querySelector('th') || !t.rows.length || t.rows.length < 2) return; issues.push({ text: `Table ${i + 1} has no header row marked.`, go: show(t), fix: () => { for (const c of [...t.rows[0].cells]) { const th = document.createElement('th'); th.innerHTML = c.innerHTML; for (const a of c.attributes) th.setAttribute(a.name, a.value); c.replaceWith(th); } changed(); } }); });
  ed.querySelectorAll('a[href]').forEach(a => { const t = a.textContent.trim(); if (/^(click here|here|link|read more|more|this)$/i.test(t) || /^https?:\/\/\S{30,}$/.test(t)) issues.push({ text: `Link text “${t.slice(0, 50)}” doesn't say where it goes.`, go: show(a), fix: async () => { const v = await ask('Link text that says where it goes', ''); if (!v) return false; a.textContent = v; changed(); } }); });
  const page = lum(getComputedStyle(ed).backgroundColor) ?? 1; let faint = 0;
  const walker = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT); let n; const seen = new Set();
  while ((n = walker.nextNode()) && faint < 6) { const el = n.parentElement; if (!n.data.trim() || seen.has(el)) continue; seen.add(el); const cs = getComputedStyle(el); let bg = null; for (let a = el; a && a !== ed && bg == null; a = a.parentElement) bg = lum(getComputedStyle(a).backgroundColor); const fg = lum(cs.color); if (fg == null) continue; const b = bg ?? page, ratio = (Math.max(fg, b) + .05) / (Math.min(fg, b) + .05); const large = parseFloat(cs.fontSize) >= 24 || (parseFloat(cs.fontSize) >= 18.6 && +cs.fontWeight >= 700);
    if (ratio < (large ? 3 : 4.5)) { faint++; issues.push({ text: `Hard-to-read colour (contrast ${ratio.toFixed(1)}:1): “${n.data.trim().slice(0, 40)}”.`, go: show(el), fix: () => { el.style.color = b > .4 ? '#1a1a1a' : '#ffffff'; changed(); } }); } }
  await report('Accessibility check (Word)', 'These are the common problems a program can find. Passing is not a certificate of WCAG conformance.', issues);
}
