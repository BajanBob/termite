// Termite Word ribbon: Word-style tabs (Home, Insert, Design, Layout, References, Mailings, Review, View) and a File menu.
// Adds clipboard, styles, shapes, charts, cover pages, watermarks, page colour and borders, margins and sizes, citations,
// captions, mail merge (letters, envelopes, labels, email), track changes, compare, read mode, navigation pane and more.
const T = window.termite, W = T.wp;
const $ = s => document.querySelector(s);
import { install as trackFormats, revert as revertFormat } from './trackfmt.js';
const ed = $('#doc'), bar = $('#wbar');
const esc = W.esc, status = (m, ms) => T.status(m, ms);
const ps = () => W.ps();
const restore = () => W.restore();
const changed = () => W.changed();
const loaded = {};
const lib = n => loaded[n] ||= new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'lib/' + n + '.js'; s.onload = res; s.onerror = () => rej(new Error('Could not load ' + n)); document.head.append(s); });
const icon = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const blocks = () => W.blocksInSelection();
const html = h => { restore(); document.execCommand('insertHTML', false, h); changed(); };
const today = (o = { day: 'numeric', month: 'long', year: 'numeric' }) => new Date().toLocaleDateString(undefined, o);
const savePs = () => W.applyPage();
ps().track = false; ps().locked = false;

/* ---------- layout: top row (name, File, quick tools, tabs) and the panel ---------- */
const TABS = ['Home', 'Insert', 'Design', 'Layout', 'References', 'Mailings', 'Review', 'View'];
const top = document.createElement('div'); top.className = 'wtop';
const tabs = document.createElement('div'); tabs.className = 'wtabs'; tabs.setAttribute('role', 'tablist'); tabs.setAttribute('aria-label', 'Word ribbon');
tabs.innerHTML = TABS.map((t, i) => `<button role="tab" data-tab="${t}" aria-selected="${i === 0}">${t}</button>`).join('');
const panel = document.createElement('div'); panel.className = 'wpanel'; panel.setAttribute('role', 'tabpanel');
const keep = [...bar.children]; bar.classList.add('tabbed'); bar.append(top, panel);
const fileBtn = Object.assign(document.createElement('button'), { className: 'tb wfile', textContent: 'File ▾', title: 'File: new, open, save as, print, properties' }); fileBtn.dataset.dd = 'file';
const quick = document.createElement('div'); quick.className = 'grp'; quick.setAttribute('aria-label', 'Quick access');
const editBtn = Object.assign(document.createElement('button'), { className: 'tb wedit', textContent: 'Edit ▾', title: 'Edit: undo, cut, copy, paste, find, spelling' }); editBtn.dataset.dd = 'edit';
const sheetBtn = Object.assign(document.createElement('button'), { className: 'tb wsheet', title: 'Spreadsheet: Excel-style workbooks with formulas, charts, sort and filter' }); sheetBtn.innerHTML = icon('<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18"/>') + '<span>Spreadsheet</span>';
sheetBtn.onclick = () => T.sheets(true);
const designBtns = [['slides', 'Slides', 'Presentations: build, open PowerPoint files and present', '<rect x="3" y="4" width="18" height="12" rx="1"/><path d="M12 16v4M8 20h8"/>'], ['flyer', 'Flyers', 'Posters, cards, menus and certificates from templates', '<path d="M6 3h12v18H6z"/><path d="M9 7h6M9 11h6M9 15h3"/>'], ['photo', 'Photo', 'Photo editor with layers, background removal and filters', '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 17-5-5-9 8"/>']].map(([kind, label, tip, path]) => { const b = Object.assign(document.createElement('button'), { className: 'tb wsheet w' + kind, title: tip }); b.innerHTML = icon(path) + '<span>' + label + '</span>'; b.onclick = () => T.design(kind); return b; });
top.append(sheetBtn, ...designBtns, $('#w-name'), fileBtn, editBtn, quick, tabs);
quick.append($('#w-save'), $('#w-undo'), $('#w-redo'), $('#wp-print'));
const coBtn = Object.assign(document.createElement('button'), { className: 'tb', title: 'Co-author: edit together, live', textContent: 'Co-author' }); coBtn.onclick = async () => (await import('./coauthor.js')).open(); quick.append(coBtn);
$('#w-save').textContent = 'Save'; $('#w-save').classList.remove('primary'); $('#w-save').insertAdjacentHTML('afterbegin', icon('<path d="M5 3h11l3 3v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M7 3v6h8V3M7 21v-7h10v7"/>'));

const groups = [];
function group(tab, label, ...items){ const g = document.createElement('div'); g.className = 'wg'; g.dataset.tab = tab; g.setAttribute('role', 'group'); g.setAttribute('aria-label', label);
  const b = document.createElement('div'); b.className = 'wgb'; for (const it of items) { if (typeof it === 'string') b.insertAdjacentHTML('beforeend', it); else if (it) b.append(it); }
  g.append(b); g.insertAdjacentHTML('beforeend', `<small>${esc(label)}</small>`); panel.append(g); groups.push(g); return g; }
const B = (id, label, title, svg = '') => `<button class="tb" data-a="${id}" title="${esc(title || label)}" aria-label="${esc(title || label)}">${svg ? icon(svg) : ''}${label ? `<span>${esc(label)}</span>` : ''}</button>`;
const D = (id, label, title, svg = '') => `<button class="tb" data-dd="${id}" aria-haspopup="true" title="${esc(title || label)}">${svg ? icon(svg) : ''}<span>${esc(label)}</span> ▾</button>`;
function showTab(t){ tabs.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === t))); groups.forEach(g => g.hidden = g.dataset.tab !== t); panel.scrollLeft = 0; try { localStorage.setItem('termite.wtab', t); } catch (e) {} }
tabs.addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) showTab(b.dataset.tab); });
const old = id => $('#' + id);
const oldGrp = label => keep.find(el => el.getAttribute?.('aria-label') === label);

/* ---------- HOME ---------- */
group('Home', 'Clipboard', B('paste', 'Paste', 'Paste (Ctrl+V)', '<rect x="6" y="4" width="12" height="17" rx="2"/><path d="M9 4V3h6v1M9 9h6M9 13h6M9 17h4"/>'), D('pastesp', '', 'Paste options'),
  B('cut', '', 'Cut (Ctrl+X)', '<circle cx="6" cy="18" r="3"/><circle cx="18" cy="18" r="3"/><path d="M8 16 20 4M16 16 4 4"/>'), B('copy', '', 'Copy (Ctrl+C)', '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>'), old('wp-paint'));
const fontG = group('Home', 'Font', old('w-font'), old('w-size'), B('grow', 'A⁺', 'Grow font (Ctrl+Shift+>)'), B('shrink', 'A⁻', 'Shrink font (Ctrl+Shift+<)'), D('case', 'Aa', 'Change case'));
fontG.querySelector('.wgb').append(oldGrp('Character'));
const paraG = group('Home', 'Paragraph'); paraG.querySelector('.wgb').append(oldGrp('Paragraph'));
paraG.querySelector('.wgb').insertAdjacentHTML('beforeend', D('ls', '', 'Line and paragraph spacing', '<path d="M11 6h10M11 12h10M11 18h10M4 8l2-3 2 3M4 16l2 3 2-3M6 5v14"/>') + D('border', '', 'Borders', '<rect x="3" y="3" width="18" height="18" rx="1" stroke-dasharray="3 3"/><path d="M3 21h18"/>')
  + `<label class="swl" title="Shading" style="--c:#dbe9f6"><span style="border-bottom-color:var(--c)">▦</span><input type="color" data-in="shade" value="#dbe9f6" aria-label="Shading colour"></label>`
  + B('checklist', '', 'Checklist: add or tick a box', '<rect x="3" y="5" width="6" height="6" rx="1"/><path d="m4 8 1.5 1.5L8 6M12 8h9M3 16h6M12 16h9"/>') + D('sort', '', 'Sort', '<path d="M7 4v16M4 17l3 3 3-3M14 6h7M14 12h5M14 18h3"/>') + B('marks', '¶', 'Show or hide formatting marks'));
group('Home', 'Styles', old('w-style'), D('stylesmore', 'More', 'More styles'));
group('Home', 'Editing', old('w-find'), B('fillin', 'Fill in', 'Fill in blanks, [placeholders] and ☐ boxes, with autofill from your details'), B('goto', 'Go to', 'Go to a page, heading, bookmark… (Ctrl+G)'), B('selall', 'Select all', 'Select all (Ctrl+A)'));
group('Home', 'Proofing', B('spelling2', 'Spelling', 'Spelling and grammar check (F7)', '<path d="M4 16 8 6l4 10M5.5 12.5h5M14 14l3 3 5-6"/>'));

/* ---------- INSERT ---------- */
group('Insert', 'Pages', D('cover', 'Cover page', 'Insert a cover page'), B('blankpg', 'Blank page', 'Insert a blank page'), old('w-pb'));
group('Insert', 'Tables', old('w-table'), B('textbox', 'Text box', 'Insert a framed text box', '<rect x="3" y="5" width="18" height="14" rx="1"/><path d="M7 9h10M12 9v7"/>'));
group('Insert', 'Illustrations', old('w-img'), old('w-imgfile'), D('shapes', 'Shapes', 'Insert a shape', '<rect x="3" y="11" width="9" height="9"/><circle cx="16" cy="8" r="5"/>'), D('icons', 'Icons', 'Insert an icon'), B('chart', 'Chart', 'Insert a chart', '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'));
group('Insert', 'Links', old('w-link'), B('bookmark', 'Bookmark', 'Mark a place to link to'), B('xref', 'Cross-reference', 'Link to a heading, bookmark or caption'));
group('Insert', 'Record', B('minutes', 'Meeting minutes', 'Record a meeting, transcribe it and write the minutes', '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>'));
group('Insert', 'Comments', B('comment', 'Comment', 'New comment on the selection (Ctrl+Alt+M)', '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>'));
group('Insert', 'Header & footer', B('hf', 'Header & footer', 'Edit header and footer'), D('pnum', 'Page number', 'Page numbers'));
group('Insert', 'Text', D('wordart', 'WordArt', 'Decorative text'), B('dropcap', 'Drop cap', 'Big first letter for this paragraph'), D('datetime', 'Date & time', 'Insert the date or time'), B('sigline', 'Signature line', 'Insert a signature line'), B('textfile', 'Text from file', 'Insert the text of another Word or text file here'));
group('Insert', 'Symbols', B('equation', 'Equation', 'Insert an equation', '<path d="M4 12h6M7 9v6M14 10h6M14 14h6"/>'), B('symbol', 'Symbol', 'Insert a symbol'), B('hr', 'Line', 'Horizontal line'));

/* ---------- DESIGN ---------- */
group('Design', 'Document formatting', D('theme', 'Themes', 'Style sets: fonts and heading colours'), D('pspace', 'Paragraph spacing', 'Spacing for the whole document'), B('templates', 'Templates', 'Start from a template'));
group('Design', 'Page background', D('watermark', 'Watermark', 'Watermark behind the text'), `<label class="swl" title="Page colour" style="--c:#fff8e7"><span style="border-bottom-color:var(--c)">▭</span><input type="color" data-in="pagecolor" value="#fff8e7" aria-label="Page colour"></label>`, B('nopagecolor', 'No colour', 'Remove page colour'), B('pageborder', 'Page borders', 'Border around each page'));

/* ---------- LAYOUT ---------- */
group('Layout', 'Page setup', D('margins', 'Margins', 'Page margins'), D('orient', 'Orientation', 'Portrait or landscape'), D('size', 'Size', 'Paper size'), D('cols', 'Columns', 'Text columns'), D('breaks', 'Breaks', 'Page, column and section breaks'), B('hyph', 'Hyphenation', 'Hyphenate words at line ends automatically'), B('pagesetup', 'More…', 'Page setup'));
group('Layout', 'Paragraph', `<label class="wn">Left <input type="number" step="0.1" min="0" max="5" data-in="indL" aria-label="Indent left (inches)"></label><label class="wn">Right <input type="number" step="0.1" min="0" max="5" data-in="indR" aria-label="Indent right (inches)"></label><label class="wn">Before <input type="number" step="2" min="0" max="72" data-in="sb" aria-label="Space before (pt)"></label><label class="wn">After <input type="number" step="2" min="0" max="72" data-in="sa" aria-label="Space after (pt)"></label>`, D('special', 'First line', 'First-line or hanging indent'));
group('Layout', 'Arrange', D('wrap', 'Position', 'Picture position and text wrapping (click a picture first)'), B('picsize', 'Picture size', 'Size and alt text of the selected picture'), D('tablemenu', 'Table', 'Table rows and columns'));

/* ---------- REFERENCES ---------- */
group('References', 'Table of contents', B('toc', 'Contents', 'Insert a table of contents'), D('addtext', 'Add text', 'Make this paragraph a heading for the contents'), B('upd', 'Update', 'Update contents, captions, citations and footnotes'));
group('References', 'Footnotes', B('fn', 'Footnote', 'Insert a footnote (Ctrl+Alt+F)'), B('nextfn', 'Next footnote', 'Go to the next footnote'));
group('References', 'Citations & bibliography', B('cite', 'Insert citation', 'Cite a source here'), B('sources', 'Manage sources', 'Edit your sources'), D('citestyle', 'Style', 'Citation style'), B('biblio', 'Bibliography', 'Insert or update the bibliography'));
group('References', 'Captions', B('caption', 'Insert caption', 'Number a figure, table or equation'), B('tof', 'Table of figures', 'List the captions'), B('xref2', 'Cross-reference', 'Link to a heading, bookmark or caption'));

/* ---------- MAILINGS ---------- */
group('Mailings', 'Create', B('envelope', 'Envelopes', 'Make an envelope'), B('labels', 'Labels', 'Make a sheet of labels'));
group('Mailings', 'Start mail merge', D('mmstart', 'Start', 'Start mail merge'), D('recip', 'Recipients', 'Choose who the letters are for'), B('editrecip', 'Edit list', 'Edit the recipient list'));
group('Mailings', 'Write & insert fields', B('hlfields', 'Highlight', 'Highlight merge fields'), B('addrblock', 'Address block', 'Insert an address block'), B('greeting', 'Greeting line', 'Insert a greeting line'), D('field', 'Insert field', 'Insert a merge field'));
group('Mailings', 'Preview results', B('preview', 'Preview', 'Show real data in place of the fields'), B('mmfirst', '⏮', 'First record'), B('mmprev', '◀', 'Previous record'), `<input class="wrec" data-in="rec" type="number" min="1" value="1" aria-label="Record number">`, B('mmnext', '▶', 'Next record'), B('mmlast', '⏭', 'Last record'), B('mmfind', 'Find', 'Find a recipient'));
group('Mailings', 'Finish', D('finish', 'Finish & merge', 'Make the merged letters'));

/* ---------- REVIEW ---------- */
group('Review', 'Proofing', B('spelling', 'Spelling & grammar', 'Check spelling and grammar (F7)', '<path d="M4 16 8 6l4 10M5.5 12.5h5M14 14l3 3 5-6"/>'), B('spell', 'As you type', 'Underline mistakes as you type'), D('spelllang', 'Language', 'Spelling language and dictionaries'), B('thesaurus', 'Thesaurus', 'Other words for the selected word (AI)'), B('wordcount', 'Word count', 'Words, characters, reading time'));
group('Review', 'Speech & language', B('read', 'Read aloud', 'Read the text aloud'), B('translate', 'Translate', 'Translate the selection (AI)'), D('ai', '✨ AI', 'AI writing help'));
group('Review', 'Comments', B('comment2', 'New', 'New comment on the selection'), B('delcmt', 'Delete', 'Delete this comment (or all)'), B('prevcmt', '◀', 'Previous comment'), B('nextcmt', '▶', 'Next comment'), B('showcmts', 'Show', 'Show the comments pane'));
group('Review', 'Tracking', B('track', 'Track changes', 'Record insertions and deletions (Ctrl+Shift+E)', '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>'), D('markup', 'Markup', 'How changes are shown'), B('author', 'Name', 'Your name on changes and comments'));
group('Review', 'Changes', B('accept', 'Accept', 'Accept the change at the cursor or in the selection'), B('reject', 'Reject', 'Reject the change at the cursor or in the selection'), B('acceptall', 'Accept all', 'Accept every change'), B('rejectall', 'Reject all', 'Reject every change'), B('nextchg', 'Next', 'Go to the next change'));
group('Review', 'Share & check', B('coauthor', 'Co-author', 'Edit this document together with others, live'), B('emaildoc', 'Email', 'Email this document as a Word file or PDF'), B('a11y', 'Accessibility', 'Check this document for accessibility problems'), B('pdfa', 'PDF/A', 'Save an archive-standard PDF/A copy'), B('newform', 'Fillable form', 'Create a fillable PDF form'));
group('Review', 'Compare & protect', B('compare', 'Compare', 'Compare with another version and show the differences as tracked changes'), B('restrict', 'Restrict editing', 'Make the document read-only'), B('inspect', 'Remove personal info', 'Remove author, names, dates and picture details'));

/* ---------- VIEW ---------- */
group('View', 'Views', B('vread', 'Read mode', 'Read without the ribbon (Esc to leave)'), B('vprint', 'Print layout', 'Pages as they print'), B('vweb', 'Web layout', 'Full-width, like a web page'), B('voutline', 'Outline', 'Just the headings'), B('vfocus', 'Focus', 'Hide everything but the page (Esc to leave)'));
group('View', 'Show', B('nav', 'Navigation pane', 'Headings list and search'), B('bounds', 'Page boundaries', 'Show where each page ends'), B('grid', 'Gridlines', 'Show gridlines'), B('marks2', 'Formatting marks', 'Show ¶ and other marks'));
group('View', 'Zoom', old('w-zoom'), B('z100', '100%', 'Zoom to 100%'), B('zwidth', 'Page width', 'Fit the page width'), B('zpage', 'One page', 'Fit a whole page'));
group('View', 'Window', B('night', 'Dark page', 'Dark page for night reading'), B('full', 'Full screen', 'Full screen'));

// the old flat groups and the old menu buttons are now in the tabs
keep.forEach(el => { if (el.isConnected && el.parentElement === bar && el !== top && el !== panel) el.classList.add('hide'); });
oldGrp('File')?.classList.add('hide'); document.querySelector('.wp-grp')?.classList.add('hide');
['Insert', 'Undo'].forEach(l => oldGrp(l)?.classList.add('hide'));
const zs = $('#w-zoom'); if (zs && !zs.querySelector('[value="0.5"]')) { zs.insertAdjacentHTML('afterbegin', '<option value="0.5">50%</option>'); zs.insertAdjacentHTML('beforeend', '<option value="2">200%</option>'); }
const st = $('#w-style'); st.insertAdjacentHTML('beforeend', '<option value="subtitle">Subtitle</option><option value="blockquote">Quote</option><option value="h4">Heading 4</option><option value="caption">Caption</option>');
showTab((() => { try { return localStorage.getItem('termite.wtab'); } catch (e) {} })() || 'Home');
if (!TABS.includes(tabs.querySelector('[aria-selected=true]')?.dataset.tab)) showTab('Home');
bar.querySelectorAll('button, label.swl').forEach(b => b.addEventListener('mousedown', e => { if (b.tagName === 'BUTTON') e.preventDefault(); }));

/* ---------- styles select: extra styles ---------- */
const styleChange = st.onchange; st.onchange = e => { const v = e.target.value; restore(); const blk0 = blocks()[0];
  if (v === 'subtitle' || v === 'caption') { document.execCommand('formatBlock', false, 'p'); blocks().forEach(b => { b.classList.remove('title', 'subtitle', 'caption'); b.classList.add(v); }); changed(); return; }
  blocks().forEach(b => b.classList.remove('subtitle', 'caption')); if (blk0 && v !== 'title') blk0.classList.remove('title'); styleChange.call(st, e); };
document.addEventListener('selectionchange', () => { const r = W.saved(); if (!r) return; let n = r.startContainer; while (n && n !== ed && !(n.nodeType === 1 && /^(P|H\d|BLOCKQUOTE|LI|PRE)$/.test(n.tagName))) n = n.parentNode;
  if (!n || n === ed) return; if (n.classList.contains('subtitle')) st.value = 'subtitle'; else if (n.classList.contains('caption')) st.value = 'caption'; else if (n.tagName === 'BLOCKQUOTE') st.value = 'blockquote'; else if (n.tagName === 'H4') st.value = 'h4';
  const cs = getComputedStyle(n); const q = s => panel.querySelector(`[data-in="${s}"]`); if (document.activeElement?.closest?.('.wpanel')) return;
  q('indL').value = +(parseFloat(cs.marginLeft) / 96).toFixed(2); q('indR').value = +(parseFloat(cs.marginRight) / 96).toFixed(2); q('sb').value = Math.round(parseFloat(cs.marginTop) * .75); q('sa').value = Math.round(parseFloat(cs.marginBottom) * .75); });

/* ---------- drop-down menus ---------- */
const menu = document.createElement('div'); menu.className = 'more-menu wp-menu wr-menu'; menu.hidden = true; document.body.append(menu);
menu.addEventListener('mousedown', e => { if (!e.target.closest('input,select,textarea')) e.preventDefault(); });
let menuFns = [];
function openMenu(btn, items){ menuFns = [];
  menu.innerHTML = items.map(i => { if (i === '-') return '<hr>'; if (typeof i === 'string') return `<p class="wr-mh">${esc(i)}</p>`; menuFns.push(i[1]); return `<button class="tb mi${i[2] ? ' on' : ''}" data-i="${menuFns.length - 1}">${i[3] ? `<span class="wr-sw" style="${i[3]}"></span>` : ''}${esc(i[0])}</button>`; }).join('');
  const r = btn.getBoundingClientRect(); menu.style.cssText = `position:fixed;top:${r.bottom + 4}px;left:${Math.max(4, Math.min(r.left, innerWidth - 250))}px`; menu.hidden = false; menu.dataset.for = btn.dataset.dd; }
menu.addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (!b) return; menu.hidden = true; run(menuFns[+b.dataset.i]); });
addEventListener('click', e => { if (!menu.hidden && !menu.contains(e.target) && !e.target.closest('[data-dd]')) menu.hidden = true; });
async function run(fn){ try { await fn(); } catch (e) { if (e?.message !== 'Cancelled.') status(e?.message || String(e), 8000); } }
bar.addEventListener('click', e => { const d = e.target.closest('[data-dd]'); if (d) { if (!menu.hidden && menu.dataset.for === d.dataset.dd) { menu.hidden = true; return; } const items = DD[d.dataset.dd]?.(); if (items) openMenu(d, items); return; }
  const a = e.target.closest('[data-a]'); if (a && A[a.dataset.a]) run(A[a.dataset.a]); });
bar.addEventListener('change', e => { const k = e.target.dataset?.in; if (k && IN[k]) run(() => IN[k](e.target.value)); });
bar.addEventListener('input', e => { const k = e.target.dataset?.in; if (k && (k === 'shade' || k === 'pagecolor')) { e.target.closest('.swl')?.style.setProperty('--c', e.target.value); run(() => IN[k](e.target.value)); } });
const act = a => W.act(a);
const toggleBtn = (id, on) => panel.querySelectorAll(`[data-a="${id}"]`).forEach(b => b.setAttribute('aria-pressed', String(on)));

/* ---------- clipboard ---------- */
async function copySel(cut){ restore(); const s = getSelection(); if (!s.rangeCount || s.isCollapsed) { status('Select something first.'); return; }
  let ok = false; try { ok = document.execCommand(cut ? 'cut' : 'copy'); } catch (e) {}
  if (!ok) { const div = document.createElement('div'); div.append(s.getRangeAt(0).cloneContents());
    try { await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([div.innerHTML], { type: 'text/html' }), 'text/plain': new Blob([s.toString()], { type: 'text/plain' }) })]); ok = true; }
    catch (e) { try { await navigator.clipboard.writeText(s.toString()); ok = true; } catch (e2) {} }
    if (ok && cut) { restore(); document.execCommand('delete'); } }
  changed(); status(ok ? (cut ? 'Cut to the clipboard.' : 'Copied.') : `This view blocks the clipboard. Use Ctrl+${cut ? 'X' : 'C'} instead.`, ok ? 1500 : 6000); }
function cleanPaste(h, merge){ const d = new DOMParser().parseFromString(h, 'text/html');
  d.querySelectorAll('script,style,meta,link,title,iframe,object,embed,form,input,button,o\\:p').forEach(n => n.remove());
  d.querySelectorAll('*').forEach(n => { for (const a of [...n.attributes]) { if (/^on/i.test(a.name) || (/^(href|src)$/i.test(a.name) && /^\s*javascript:/i.test(a.value))) n.removeAttribute(a.name); else if (merge && /^(style|class|face|color|size|bgcolor|id|lang)$/i.test(a.name)) n.removeAttribute(a.name); } });
  if (merge) d.querySelectorAll('font,span').forEach(n => n.replaceWith(...n.childNodes));
  return d.body.innerHTML; }
async function paste(mode = 'keep'){
  let h = '', t = '';
  try { if (navigator.clipboard?.read) { for (const it of await navigator.clipboard.read()) { if (mode !== 'text' && it.types.includes('text/html')) h = await (await it.getType('text/html')).text(); if (it.types.includes('text/plain')) t = await (await it.getType('text/plain')).text();
        if (!h && !t) { const im = it.types.find(x => x.startsWith('image/')); if (im) { const b = await it.getType(im); const url = await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); }); restore(); document.execCommand('insertImage', false, url); changed(); return; } } } }
    else t = await navigator.clipboard.readText(); }
  catch (e) { try { t = await navigator.clipboard.readText(); } catch (e2) { status('This view doesn\'t let Termite read the clipboard. Press Ctrl+V (or touch and hold › Paste) in the page instead.', 7000); return; } }
  restore();
  if (h && mode !== 'text') { if (tracking) insertTracked(new DOMParser().parseFromString(h, 'text/html').body.innerText); else document.execCommand('insertHTML', false, cleanPaste(h, mode === 'merge')); }
  else if (t) { if (tracking) insertTracked(t); else document.execCommand('insertText', false, t); } else status('The clipboard is empty.');
  changed(); }
let pasteDefault = 'keep';
ed.addEventListener('paste', e => { if (pasteDefault === 'keep' || tracking) return; const h = e.clipboardData.getData('text/html'), t = e.clipboardData.getData('text/plain'); if (!h && !t) return; e.preventDefault();
  if (pasteDefault === 'text' || !h) document.execCommand('insertText', false, t); else document.execCommand('insertHTML', false, cleanPaste(h, true)); changed(); });

/* ---------- font size, case, paragraph ---------- */
const SIZES = [8, 9, 10, 10.5, 11, 12, 14, 16, 18, 20, 22, 24, 26, 28, 36, 48, 72];
function bump(dir){ const cur = +$('#w-size').value || 11; const nx = dir > 0 ? SIZES.find(s => s > cur) || cur + 10 : [...SIZES].reverse().find(s => s < cur) || Math.max(1, cur - 1);
  const sz = $('#w-size'); if (![...sz.options].some(o => +o.value === nx)) sz.append(new Option(nx, nx)); sz.value = nx; sz.dispatchEvent(new Event('change')); }
function lineSpacing(v){ const bs = blocks(); if (!bs.length) { status('Click in a paragraph first.'); return; } bs.forEach(b => { b.style.lineHeight = String(+(v * 1.25).toFixed(3)); b.dataset.ls = v; }); changed(); }
function paraSpace(k, pt){ const bs = blocks(); if (!bs.length) { status('Click in a paragraph first.'); return; } bs.forEach(b => { if (k === 'sb') { b.style.marginTop = pt + 'pt'; b.dataset.sb = pt; } else { b.style.marginBottom = pt + 'pt'; b.dataset.sa = pt; } }); changed(); }
function border(kind){ const bs = blocks(); if (!bs.length) { status('Click in a paragraph first.'); return; } const L = '1px solid #333';
  bs.forEach(b => { if (kind === 'none') b.style.border = b.style.padding = ''; else if (kind === 'box') { b.style.border = L; b.style.padding = '4px 6px'; } else b.style['border' + kind] = L; }); changed(); }
function shade(c){ const bs = blocks(); if (!bs.length) { status('Click in a paragraph first.'); return; } bs.forEach(b => b.style.backgroundColor = c || ''); changed(); }
function checklist(){ const bs = blocks(); if (!bs.length) { status('Click in a paragraph first.'); return; }
  bs.forEach(b => { const w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT); const t = w.nextNode();
    if (t && /^[☐☑]/.test(t.data)) t.data = (t.data[0] === '☐' ? '☑' : '☐') + t.data.slice(1); else b.prepend('☐ '); }); changed(); }
ed.addEventListener('click', e => { if (e.detail !== 1) return; const s = getSelection(); if (!s.isCollapsed || !s.anchorNode || s.anchorNode.nodeType !== 3) return; const t = s.anchorNode; if (s.anchorOffset <= 1 && /^[☐☑]/.test(t.data) && t === firstText(t.parentElement.closest('p,li,h1,h2,h3,div'))) { t.data = (t.data[0] === '☐' ? '☑' : '☐') + t.data.slice(1); changed(); } });
const firstText = el => el && document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode();
function sortParas(desc){ const bs = blocks().filter(b => b.parentNode === blocks()[0]?.parentNode); if (bs.length < 2) { status('Select two or more paragraphs or list items to sort.'); return; }
  const parent = bs[0].parentNode, after = bs[bs.length - 1].nextSibling, sorted = [...bs].sort((a, b) => a.textContent.trim().localeCompare(b.textContent.trim(), undefined, { numeric: true, sensitivity: 'base' }) * (desc ? -1 : 1));
  sorted.forEach(b => parent.insertBefore(b, after)); changed(); status(`Sorted ${bs.length} items.`); }
function marks(){ const on = ed.classList.toggle('marks'); toggleBtn('marks', on); toggleBtn('marks2', on); }

/* ---------- go to ---------- */
async function goTo(){
  const hs = headingsList(), bms = [...ed.querySelectorAll('span.bm[id]')], caps = [...ed.querySelectorAll('p.caption')];
  const opts = [['page', 'Page'], ['heading', 'Heading'], ['bookmark', 'Bookmark'], ['caption', 'Caption'], ['comment', 'Comment'], ['footnote', 'Footnote'], ['table', 'Table'], ['picture', 'Picture']];
  const r = await W.modal('Go to', W.sel('what', 'Go to what', opts, 'page') + W.fld('n', 'Page number, or a name / number (+1 for next)', '1') + (hs.length ? `<p class="muted">Headings: ${hs.slice(0, 8).map(h => esc(h.textContent.trim().slice(0, 30))).join(' · ')}${hs.length > 8 ? '…' : ''}</p>` : '') + (bms.length ? `<p class="muted">Bookmarks: ${bms.map(b => esc(b.id)).join(', ')}</p>` : ''), [['cancel', 'Close'], ['ok', 'Go to']]); if (!r) return;
  const n = r.n.trim(); let el = null; const pick = list => { if (/^\+/.test(n)) { const cur = W.saved()?.startContainer; const i = list.findIndex(x => cur && (x.compareDocumentPosition(cur) & Node.DOCUMENT_POSITION_PRECEDING) === 0 && x !== cur && !x.contains(cur)); return list[i >= 0 ? i : 0]; } const k = parseInt(n, 10); return Number.isFinite(k) ? list[k - 1] : list.find(x => (x.id || x.textContent).toLowerCase().includes(n.toLowerCase())); };
  if (r.what === 'page') { const [, h] = T.page.inches(); const y = ((parseInt(n, 10) || 1) - 1) * h * 96 * (+$('#w-zoom').value || 1); $('#wstage').scrollTo({ top: ed.offsetTop + y - 10, behavior: 'smooth' }); return; }
  el = pick({ heading: hs, bookmark: bms, caption: caps, comment: [...ed.querySelectorAll('span.cmt')], footnote: [...ed.querySelectorAll('span.fn')], table: [...ed.querySelectorAll('table')], picture: [...ed.querySelectorAll('img')] }[r.what] || []);
  if (!el) { status('Nothing like that was found.'); return; } jump(el); }
function jump(el){ el.scrollIntoView({ behavior: 'smooth', block: 'center' }); const rg = document.createRange(); rg.selectNodeContents(el); rg.collapse(true); const s = getSelection(); ed.focus({ preventScroll: true }); s.removeAllRanges(); s.addRange(rg); el.classList.add('wr-flash'); setTimeout(() => el.classList.remove('wr-flash'), 1200); }
const headingsList = () => [...ed.querySelectorAll('h1,h2,h3,h4')].filter(h => !h.closest('.toc,.fnlist'));
const ensureId = (el, p = 'h') => el.id ||= p + '-' + Math.random().toString(36).slice(2, 8);

/* ---------- insert ---------- */
const COVERS = {
  simple: ['Simple', () => `<div class="cover cv-simple"><p class="cv-sp"><br></p><h1 class="title">Document title</h1><p class="subtitle">Subtitle or short description</p><p class="cv-sp"><br></p><p><b>Author name</b><br>Organisation<br>${today()}</p></div><hr class="pb"><p><br></p>`],
  band: ['Banded', () => `<div class="cover cv-band"><p class="cv-bar" style="background:#1F3864;color:#fff;padding:28px 22px;font-size:30pt;font-weight:700">Document title</p><p class="subtitle" style="padding:6px 22px">Subtitle or short description</p><p class="cv-sp"><br></p><p style="padding:0 22px">Prepared by <b>Author name</b><br>${today()}</p></div><hr class="pb"><p><br></p>`],
  bold: ['Bold', () => `<div class="cover cv-bold"><p style="font-size:12pt;letter-spacing:4px;color:#a8520a;font-weight:700">REPORT</p><p style="font-size:40pt;font-weight:800;line-height:1.05;margin:0 0 12pt;border-left:10px solid #a8520a;padding-left:14px">Document title</p><p class="subtitle">Subtitle or short description</p><p class="cv-sp"><br></p><p style="border-top:2px solid #a8520a;padding-top:8px">Author name · Organisation · ${today()}</p></div><hr class="pb"><p><br></p>`],
  photo: ['Photo', () => `<div class="cover cv-photo"><p style="background:linear-gradient(135deg,#0f4c5c,#5f9ea0);color:#fff;padding:120px 24px 28px;font-size:32pt;font-weight:700;margin:0">Document title</p><p style="background:#0f4c5c;color:#dff;padding:6px 24px 18px;margin:0 0 20pt">Subtitle or short description</p><p>Author name<br>${today()}</p></div><hr class="pb"><p><br></p>`],
};
function insertCover(k){ const oldC = ed.querySelector(':scope > .cover'); if (oldC) { if (oldC.nextElementSibling?.matches('hr.pb')) oldC.nextElementSibling.remove(); oldC.remove(); }
  ed.insertAdjacentHTML('afterbegin', COVERS[k][1]()); ps().titlePg = true; savePs(); changed(); ed.scrollIntoView({ block: 'start' }); status('Cover page added. The header and footer are left off it.'); }
const SHAPES = {
  rect: ['Rectangle', (w, h) => `<rect x="4" y="4" width="${w - 8}" height="${h - 8}"/>`], round: ['Rounded rectangle', (w, h) => `<rect x="4" y="4" width="${w - 8}" height="${h - 8}" rx="${Math.min(w, h) / 6}"/>`],
  ellipse: ['Oval', (w, h) => `<ellipse cx="${w / 2}" cy="${h / 2}" rx="${w / 2 - 4}" ry="${h / 2 - 4}"/>`], tri: ['Triangle', (w, h) => `<polygon points="${w / 2},4 ${w - 4},${h - 4} 4,${h - 4}"/>`],
  diamond: ['Diamond', (w, h) => `<polygon points="${w / 2},4 ${w - 4},${h / 2} ${w / 2},${h - 4} 4,${h / 2}"/>`], arrow: ['Right arrow', (w, h) => `<polygon points="4,${h * .3} ${w * .65},${h * .3} ${w * .65},4 ${w - 4},${h / 2} ${w * .65},${h - 4} ${w * .65},${h * .7} 4,${h * .7}"/>`],
  star: ['Star', (w, h) => { const p = []; for (let i = 0; i < 10; i++) { const r = i % 2 ? .4 : 1, a = -Math.PI / 2 + i * Math.PI / 5; p.push(`${w / 2 + Math.cos(a) * (w / 2 - 4) * r},${h / 2 + Math.sin(a) * (h / 2 - 4) * r}`); } return `<polygon points="${p.join(' ')}"/>`; }],
  callout: ['Speech bubble', (w, h) => `<path d="M14 4h${w - 28}a10 10 0 0 1 10 10v${h * .62 - 24}a10 10 0 0 1-10 10H${w * .35}l-${w * .12} ${h * .22}l${w * .02}-${h * .22}H14a10 10 0 0 1-10-10V14A10 10 0 0 1 14 4z"/>`],
  line: ['Line', (w, h) => `<line x1="4" y1="${h / 2}" x2="${w - 4}" y2="${h / 2}"/>`], heart: ['Heart', (w, h) => `<path d="M${w / 2} ${h - 6}C${w * .1} ${h * .62} 4 ${h * .4} 4 ${h * .27}A${w * .23} ${h * .23} 0 0 1 ${w / 2} ${h * .2}A${w * .23} ${h * .23} 0 0 1 ${w - 4} ${h * .27}C${w - 4} ${h * .4} ${w * .9} ${h * .62} ${w / 2} ${h - 6}z"/>`],
};
async function svgToPng(svg, w, h, scale = 2){ const im = new Image(); im.src = 'data:image/svg+xml,' + encodeURIComponent(svg); await im.decode(); const c = document.createElement('canvas'); c.width = w * scale; c.height = h * scale; c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); return c.toDataURL('image/png'); }
async function insertShape(k){
  const r = await W.modal('Insert ' + SHAPES[k][0].toLowerCase(), `<div class="kf-row">${W.fld('w', 'Width (px)', k === 'line' ? 300 : 200, 'number', 'min="20" max="700"')}${W.fld('h', 'Height (px)', k === 'line' ? 20 : k === 'arrow' ? 90 : 130, 'number', 'min="10" max="900"')}</div><div class="kf-row">${W.fld('fill', 'Fill', '#4472c4', 'color')}${W.fld('line', 'Outline', '#2f528f', 'color')}${W.fld('lw', 'Outline width', 3, 'number', 'min="0" max="20"')}</div>${k === 'line' ? '' : W.fld('text', 'Text inside (optional)', '') + W.fld('tc', 'Text colour', '#ffffff', 'color')}<label class="k-check"><input type="checkbox" name="nofill" ${k === 'line' ? 'checked' : ''}> <span>No fill</span></label>`, [['cancel', 'Cancel'], ['ok', 'Insert']], true); if (!r) return;
  const w = Math.max(20, +r.w || 200), h = Math.max(10, +r.h || 120);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><g fill="${r.nofill ? 'none' : r.fill}" stroke="${+r.lw ? r.line : 'none'}" stroke-width="${+r.lw || 0}" stroke-linejoin="round">${SHAPES[k][1](w, h)}</g>${r.text ? `<text x="${w / 2}" y="${k === 'callout' ? h * .36 : h / 2}" fill="${r.tc}" font-family="Calibri,Arial,sans-serif" font-size="${Math.min(28, h / 4)}" text-anchor="middle" dominant-baseline="middle">${esc(r.text)}</text>` : ''}</svg>`;
  const spec = { k, w, h, fill: r.fill, line: r.line, lw: +r.lw || 0, nofill: !!r.nofill, text: r.text || '', tc: r.tc }; html(`<img src="${await svgToPng(svg, w, h)}" data-shape="${esc(JSON.stringify(spec)).replace(/"/g, '&quot;')}" alt="${esc(r.text || SHAPES[k][0])}" width="${w}" height="${h}">`); }
const ICONS = { Faces: '😀 😊 😂 😍 🤔 😎 😢 😡 👍 👎 👏 🙏 💪 👋 🤝 ✌️', Business: '📈 📉 📊 💼 📅 📌 📎 ✏️ 📝 📞 📧 💡 🔒 🔑 ⏰ 💰 🏦 🧾 🏢 🚚', Signs: '✅ ❌ ⚠️ ❗ ❓ ⭐ ❤️ 🔥 ✔️ ➡️ ⬅️ ⬆️ ⬇️ ♻️ ⛔ 🔔 ℹ️ 🆕 🆗', Nature: '☀️ 🌙 ⛅ 🌧️ ⚡ ❄️ 🌊 🌴 🌳 🌸 🌍 🐟 🐦 🐢 🦋', Things: '🏠 🚗 ✈️ 🚢 🎓 📚 🎵 🎉 🎁 🍽️ ☕ ⚽ 🏆 🩺 💊 🧪 🖥️ 📱 📷 🛠️' };
async function insertIcon(cat){ const r = saved0(); const pick = await new Promise(res => { W.modal('Icons: ' + cat, `<div class="wp-syms">${ICONS[cat].split(' ').map(s => `<button type="button" class="tb" data-s="${s}">${s}</button>`).join('')}</div>${W.fld('size', 'Size (pt)', 24, 'number', 'min="8" max="200"')}`, [['cancel', 'Close']]).then(() => res(null));
    document.querySelector('dialog.pt-dlg[open] .wp-syms')?.addEventListener('click', e => { const b = e.target.closest('[data-s]'); if (!b) return; const sz = document.querySelector('dialog.pt-dlg[open] [name=size]')?.value || 24; document.querySelector('dialog.pt-dlg[open]').close(); res([b.dataset.s, sz]); }); });
  if (!pick) return; W.setSaved(r); html(`<span style="font-size:${+pick[1]}pt">${pick[0]}</span>&#8203;`); }
const saved0 = () => W.saved()?.cloneRange();
async function insertChart(){ const r0 = saved0();
  const r = await W.modal('Insert chart', W.sel('type', 'Type', [['bar', 'Column'], ['hbar', 'Bar'], ['line', 'Line'], ['pie', 'Pie'], ['doughnut', 'Doughnut']], 'bar') + W.fld('title', 'Title', 'Sales by quarter')
    + `<label class="kf"><span>Data: a header row, then one row per category (comma or tab separated)</span><textarea name="data" rows="7">Quarter, This year, Last year\nQ1, 120, 100\nQ2, 150, 130\nQ3, 170, 160\nQ4, 210, 180</textarea></label>`, [['cancel', 'Cancel'], ['ok', 'Insert chart']], true); if (!r) return;
  const rows = parseTable(r.data); if (rows.length < 2) { status('Add a header row and at least one data row.'); return; }
  await lib('chart'); const head = rows[0], body = rows.slice(1), pal = ['#4472c4', '#ed7d31', '#a5a5a5', '#ffc000', '#5b9bd5', '#70ad47', '#264478', '#9e480e'];
  const c = document.createElement('canvas'); c.width = 900; c.height = 500; c.style.cssText = 'position:fixed;left:-10000px;top:0;width:900px;height:500px'; document.body.append(c);
  const pie = /pie|doughnut/.test(r.type), type = r.type === 'hbar' ? 'bar' : r.type;
  const chart = new Chart(c, { type, data: { labels: body.map(x => x[0]), datasets: head.slice(1).map((h, j) => ({ label: h, data: body.map(x => parseFloat(String(x[j + 1]).replace(/[^\d.\-]/g, '')) || 0), backgroundColor: pie ? body.map((_, k) => pal[k % 8]) : pal[j % 8], borderColor: pie ? '#fff' : pal[j % 8], borderWidth: pie ? 2 : 2, tension: .25 })).slice(0, pie ? 1 : 8) },
    options: { indexAxis: r.type === 'hbar' ? 'y' : 'x', responsive: false, animation: false, devicePixelRatio: 2, plugins: { title: { display: !!r.title, text: r.title, font: { size: 22 }, color: '#222' }, legend: { labels: { color: '#333', font: { size: 14 } } } }, scales: pie ? {} : { x: { ticks: { color: '#444', font: { size: 13 } } }, y: { ticks: { color: '#444', font: { size: 13 } }, beginAtZero: true } } },
    plugins: [{ id: 'bg', beforeDraw: ch => { const g = ch.ctx; g.save(); g.fillStyle = '#fff'; g.fillRect(0, 0, ch.width, ch.height); g.restore(); } }] });
  const spec = { type: r.type, title: r.title || '', labels: body.map(x => x[0]), series: head.slice(1).slice(0, 8).map((h, j) => ({ name: h, data: body.map(x => parseFloat(String(x[j + 1]).replace(/[^\d.\-]/g, '')) || 0) })) };
  const url = c.toDataURL('image/png'); chart.destroy(); c.remove(); W.setSaved(r0); html(`<img src="${url}" data-chart="${esc(JSON.stringify(spec)).replace(/"/g, '&quot;')}" alt="${esc(r.title || 'Chart')}" width="600" height="333"><p><br></p>`); }
function parseTable(t){ const lines = String(t).trim().split(/\r?\n/).filter(l => l.trim()); const d = lines[0]?.includes('\t') ? '\t' : lines[0]?.includes(';') && !lines[0].includes(',') ? ';' : ',';
  return lines.map(l => parseCsvLine(l, d).map(c => c.trim())); }
function parseCsvLine(l, d){ const out = []; let cur = '', q = false; for (let i = 0; i < l.length; i++) { const ch = l[i]; if (q) { if (ch === '"' && l[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; } else if (ch === '"') q = true; else if (ch === d) { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out; }
async function emailDoc(){
  const r = await W.modal('Email this document', W.fld('to', 'To (email address)', '', 'email') + W.fld('subject', 'Subject', ($('#w-name').value || 'Document')) + '<label class="kf"><span>Message</span><textarea name="body" rows="4">Please see the attached document.</textarea></label>' + W.sel('fmt', 'Attach as', [['docx', 'Word (.docx)'], ['pdf', 'PDF']], 'docx'), [['cancel', 'Cancel'], ['ok', 'Send']]); if (!r) return;
  status('Preparing the file…', 0); const blob = r.fmt === 'pdf' ? await T.writer.pdfBlob() : await T.writer.docxBlob(); const S = await import('./sendto.js'); await S.email(blob, ($('#w-name').value || 'Document') + '.' + r.fmt, r.subject, r.body, r.to);
}
async function wordPdfa(){
  status('Making the PDF/A copy…', 0); const pdf = new Uint8Array(await (await T.writer.pdfBlob()).arrayBuffer()); const A = await import('./pdfa.js'); const name = $('#w-name').value || 'Document';
  const out = await A.convert(pdf, { title: name }); await T.save(new Blob([out.bytes], { type: 'application/pdf' }), name + ' (PDF-A).pdf'); status('Saved as PDF/A-2b. Word pages are stored as pictures in this copy, so keep the .docx as well.', 9000);
}
async function bookmark(){ const r0 = saved0(); const name = await W.ask('Bookmark', 'Name (letters, numbers and _ only, starting with a letter)', ''); if (!name) return; const id = name.replace(/[^\w]/g, '_').replace(/^[^A-Za-z]+/, 'B');
  if (document.getElementById(id)) { status('There is already a bookmark called ' + id + '.'); return; } W.setSaved(r0); restore(); const s = getSelection(); if (!s.rangeCount) return; const r = s.getRangeAt(0);
  const sp = document.createElement('span'); sp.className = 'bm'; sp.id = id; sp.title = 'Bookmark: ' + id; try { r.surroundContents(sp); } catch (e) { r.collapse(true); r.insertNode(sp); } changed(); status('Bookmark "' + id + '" added. Link to it with Cross-reference.'); }
async function xref(){ const r0 = saved0(); const hs = headingsList(), bms = [...ed.querySelectorAll('span.bm[id]')], caps = [...ed.querySelectorAll('p.caption')];
  const items = [...hs.map(h => ['h', h, 'Heading: ' + h.textContent.trim()]), ...bms.map(b => ['b', b, 'Bookmark: ' + b.id]), ...caps.map(c => ['c', c, c.textContent.trim()])];
  if (!items.length) { status('Add headings, bookmarks or captions first.'); return; }
  const r = await W.modal('Cross-reference', W.sel('to', 'Refer to', items.map((x, i) => [String(i), x[2].slice(0, 80)]), '0') + W.sel('show', 'Insert', [['text', 'The text'], ['label', 'Just the label and number (captions)'], ['see', '"see …" with the text']], 'text'), [['cancel', 'Cancel'], ['ok', 'Insert']]); if (!r) return;
  const [k, el] = items[+r.to]; const id = ensureId(el, k === 'c' ? 'cap' : 'h'); let t = k === 'b' ? (el.textContent.trim() || el.id) : el.textContent.trim();
  if (r.show === 'label' && k === 'c') t = t.split(':')[0]; if (r.show === 'see') t = 'see ' + t; W.setSaved(r0); html(`<a href="#${esc(id)}">${esc(t)}</a>&nbsp;`); }
ed.addEventListener('click', e => { const a = e.target.closest('a[href^="#"]'); if (!a || !(e.ctrlKey || e.metaKey)) return; e.preventDefault(); const t = document.getElementById(a.getAttribute('href').slice(1)); if (t && ed.contains(t)) jump(t); });
async function wordArt(style){ const r0 = saved0(); const t = await W.ask('WordArt', 'Text', 'Your text here'); if (!t) return; const S = {
    fire: 'color:#d9480f;text-shadow:2px 2px 0 #ffd43b', ocean: 'color:#1864ab;text-shadow:2px 2px 0 #a5d8ff', outline: 'color:#fff;-webkit-text-stroke:1.5px #222;text-shadow:3px 3px 0 #222', gold: 'color:#b8860b;text-shadow:1px 1px 0 #6b4f00,2px 2px 4px rgba(0,0,0,.3)', mono: 'color:#222;letter-spacing:4px;text-transform:uppercase' };
  W.setSaved(r0); html(`<p class="wordart" style="text-align:center;font:800 36pt Georgia,serif;${S[style]}">${esc(t)}</p><p><br></p>`); }
function dropCap(){ const b = blocks()[0]; if (!b || !/^(P|DIV)$/.test(b.tagName)) { status('Click in a paragraph first.'); return; } const ex = b.querySelector('span.dropcap'); if (ex) { ex.replaceWith(...ex.childNodes); b.normalize(); changed(); return; }
  const t = firstText(b); if (!t || !t.data.trim()) { status('The paragraph needs some text.'); return; } const i = t.data.search(/\S/); const rest = t.splitText(i); rest.splitText(1); const sp = document.createElement('span'); sp.className = 'dropcap'; rest.replaceWith(sp); sp.append(rest); changed(); }
async function textFromFile(){ const r0 = saved0(); const f = await pick('.docx,.txt,.md,.html,.htm'); if (!f) return; const h = await fileHtml(f); if (h == null) return; W.setSaved(r0); html(h); status('Inserted the text of ' + f.name + '.'); }
const pick = accept => new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.onchange = () => res(i.files[0] || null); i.oncancel = () => res(null); i.click(); });
async function fileHtml(f){ if (/\.docx$/i.test(f.name)) { await lib('mammoth'); return cleanPaste((await mammoth.convertToHtml({ arrayBuffer: await f.arrayBuffer() }, { styleMap: ['u => u', 'strike => s'] })).value); }
  if (/\.html?$/i.test(f.name)) return cleanPaste(await f.text()); if (/\.(txt|md|csv)$/i.test(f.name)) return (await f.text()).split(/\r?\n\r?\n/).map(p => '<p>' + esc(p).replace(/\r?\n/g, '<br>') + '</p>').join('');
  status('Choose a Word (.docx), text or web page file.'); return null; }
const GREEK = { alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', Delta: 'Δ', epsilon: 'ε', theta: 'θ', lambda: 'λ', mu: 'μ', pi: 'π', rho: 'ρ', sigma: 'σ', Sigma: 'Σ', tau: 'τ', phi: 'φ', omega: 'ω', Omega: 'Ω', infty: '∞', pm: '±', times: '×', div: '÷', cdot: '·', le: '≤', ge: '≥', ne: '≠', approx: '≈', sum: '∑', int: '∫', partial: '∂', to: '→', in: '∈', sqrt: '√', deg: '°' };
function eqHtml(s){ let h = esc(s).replace(/\\([A-Za-z]+)/g, (m, k) => GREEK[k] || m).replace(/sqrt\(([^()]*)\)/g, '√<span style="text-decoration:overline">$1</span>');
  h = h.replace(/\^\{([^}]*)\}|\^(\S)/g, (m, a, b) => `<sup>${a ?? b}</sup>`).replace(/_\{([^}]*)\}|_(\S)/g, (m, a, b) => `<sub>${a ?? b}</sub>`); return h.replace(/\*/g, '·'); }
async function equation(){ const r0 = saved0(); const r = await W.modal('Equation', `<p class="muted">Type it in a line: x^2 for powers, a_1 for subscripts, ^{…} and _{…} for longer ones, sqrt(…), and \\pi, \\alpha, \\sum, \\le, \\pm… for symbols.</p>${W.fld('eq', 'Equation', 'E = mc^2')}<label class="k-check"><input type="checkbox" name="disp" checked> <span>On its own line, centred</span></label>`, [['cancel', 'Cancel'], ['ok', 'Insert']]); if (!r || !r.eq.trim()) return;
  W.setSaved(r0); const e = `<span class="eq">${eqHtml(r.eq.trim())}</span>`; html(r.disp ? `<p style="text-align:center">${e}</p><p><br></p>` : e + '&nbsp;'); }
const DATEF = () => [['date', today()], ['long', new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })], ['short', new Date().toLocaleDateString()], ['iso', new Date().toISOString().slice(0, 10)], ['time', new Date().toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })], ['dt', new Date().toLocaleString()]];

/* ---------- design ---------- */
const THEMES = { office: ['Office', 'Calibri', '#1F3864', null], classic: ['Classic', 'Georgia', '#222222', 'Georgia'], modern: ['Modern', 'Segoe UI', '#0f6cbd', 'Segoe UI'], elegant: ['Elegant', 'Garamond', '#5b2c6f', 'Garamond'], ocean: ['Ocean', 'Verdana', '#0b7285', 'Verdana'], forest: ['Forest', 'Calibri', '#2b8a3e', 'Cambria'], sunset: ['Sunset', 'Calibri', '#c2410c', 'Trebuchet MS'], mono: ['Ink', 'Arial', '#000000', 'Arial Black'] };
function applyTheme(k){ const t = THEMES[k] || THEMES.office; ed.style.setProperty('--hc', t[2]); ed.style.setProperty('--hf', t[3] ? `"${t[3]}"` : 'inherit'); ed.style.fontFamily = `"${t[1]}", Carlito, Arial, sans-serif`; ps().theme = k; savePs(); }
const PSPACE = { compact: ['Compact', 1, 4], tight: ['Tight', 1.15, 6], normal: ['Normal', 1.15, 8], open: ['Open', 1.5, 10], relaxed: ['Relaxed', 1.5, 14], double: ['Double', 2, 8] };
function docSpacing(k){ const [, ls, sa] = PSPACE[k]; ed.querySelectorAll('p,li,h1,h2,h3,h4,blockquote').forEach(b => { if (b.closest('.toc,.fnlist,td,th')) return; b.style.lineHeight = String(+(ls * 1.25).toFixed(3)); b.dataset.ls = ls; b.style.marginBottom = sa + 'pt'; b.dataset.sa = sa; }); changed(); status(PSPACE[k][0] + ' spacing for the whole document.'); }
async function watermark(preset){ const p = ps();
  if (preset === 'none') { delete p.wm; savePs(); return; }
  if (preset !== 'custom') { p.wm = { text: preset, color: '#c0c0c0', op: 45, layout: 'diag' }; savePs(); status('Watermark added. It shows in the Word file and the PDF.'); return; }
  const w = p.wm || {}; const r = await W.modal('Custom watermark', W.fld('text', 'Text', w.text || 'CONFIDENTIAL') + `<div class="kf-row">${W.fld('color', 'Colour', w.color || '#c0c0c0', 'color')}${W.fld('op', 'Strength %', w.op ?? 45, 'number', 'min="5" max="100"')}</div>` + W.sel('layout', 'Layout', [['diag', 'Diagonal'], ['horiz', 'Horizontal']], w.layout || 'diag'), [['cancel', 'Cancel'], ['ok', 'Apply']]); if (!r || !r.text.trim()) return;
  p.wm = { text: r.text.trim().slice(0, 60), color: r.color, op: Math.min(100, Math.max(5, +r.op || 45)), layout: r.layout }; savePs(); }
async function pageBorder(){ const b = ps().border || {}; const r = await W.modal('Page borders', W.sel('style', 'Style', [['none', 'None'], ['solid', 'Single line'], ['double', 'Double line'], ['dashed', 'Dashed'], ['dotted', 'Dotted']], b.style || 'solid') + `<div class="kf-row">${W.fld('color', 'Colour', b.color || '#1F3864', 'color')}${W.fld('w', 'Width (px)', b.w || 2, 'number', 'min="1" max="12"')}</div><p class="muted">The border is drawn about a third of an inch in from the edge of every page.</p>`, [['cancel', 'Cancel'], ['ok', 'Apply']]); if (!r) return;
  ps().border = r.style === 'none' ? null : { style: r.style, color: r.color, w: Math.min(12, Math.max(1, +r.w || 2)) }; savePs(); }

/* ---------- layout ---------- */
const MARGINS = { normal: ['Normal (1")', [1, 1, 1, 1]], narrow: ['Narrow (0.5")', [0.5, 0.5, 0.5, 0.5]], moderate: ['Moderate', [1, 0.75, 1, 0.75]], wide: ['Wide', [1, 2, 1, 2]], cm25: ['2.5 cm all round', [0.98, 0.98, 0.98, 0.98]], cm2: ['2 cm all round', [0.79, 0.79, 0.79, 0.79]] };
function setPage(k, v){ ps()[k] = v; savePs(); }
function pageBreakKind(k){ if (k === 'page' || k === 'section') html('<hr class="pb" title="Page break"><p><br></p>'); else if (k === 'column') { if ((ps().cols || 1) < 2) status('A column break only matters with two or more columns (Layout › Columns).', 6000); html('<hr class="cb" title="Column break"><p><br></p>'); } else if (k === 'wrap') html('<br>'); else if (k === 'pbb') { const b = blocks()[0]; if (b) { b.dataset.pbb = b.dataset.pbb ? '' : '1'; if (!b.dataset.pbb) delete b.dataset.pbb; b.classList.toggle('pbb', !!b.dataset.pbb); changed(); } } }
const IN = {
  shade: v => shade(v), pagecolor: v => { ps().bg = v; savePs(); },
  indL: v => indent('marginLeft', v), indR: v => indent('marginRight', v), sb: v => paraSpace('sb', Math.max(0, +v || 0)), sa: v => paraSpace('sa', Math.max(0, +v || 0)),
  rec: v => { mm.cur = Math.min(Math.max(0, (parseInt(v, 10) || 1) - 1), Math.max(0, active().length - 1)); showRecord(); },
};
function indent(prop, v){ const bs = blocks(); if (!bs.length) { status('Click in a paragraph first.'); return; } bs.forEach(b => b.style[prop] = Math.max(0, +v || 0) + 'in'); changed(); }
function special(k, v = 0.5){ const bs = blocks(); if (!bs.length) { status('Click in a paragraph first.'); return; } bs.forEach(b => { if (k === 'none') { b.style.textIndent = ''; if (b.dataset.hang) { b.style.marginLeft = ''; delete b.dataset.hang; } } else if (k === 'first') b.style.textIndent = v + 'in'; else { b.style.textIndent = -v + 'in'; b.style.marginLeft = v + 'in'; b.dataset.hang = 1; } }); changed(); }
let imgSel = null;
ed.addEventListener('click', e => { ed.querySelectorAll('img.wr-sel').forEach(i => i.classList.remove('wr-sel')); imgSel = e.target.tagName === 'IMG' ? e.target : null; imgSel?.classList.add('wr-sel'); });
const needImg = () => { if (!imgSel || !ed.contains(imgSel)) { status('Click a picture first.'); return null; } return imgSel; };
function wrapImg(k){ const im = needImg(); if (!im) return; im.style.float = k === 'left' || k === 'right' ? k : ''; im.style.margin = k === 'left' ? '4px 12px 6px 0' : k === 'right' ? '4px 0 6px 12px' : ''; im.style.display = k === 'center' ? 'block' : ''; if (k === 'center') im.style.margin = '6px auto'; changed(); }
async function picSize(){ const im = needImg(); if (!im) return; const w = im.width, ratio = (im.naturalHeight || im.height) / (im.naturalWidth || im.width || 1);
  const r = await W.modal('Picture', `<div class="kf-row">${W.fld('w', 'Width (px)', w, 'number', 'min="10" max="2000"')}${W.fld('pct', 'or % of page width', '', 'number', 'min="5" max="100"')}</div>` + W.fld('alt', 'Alt text (describes the picture for screen readers)', im.alt || '') + W.fld('rot', 'Rotate (degrees)', 0, 'number', 'step="90"'), [['reset', 'Original size'], ['cancel', 'Cancel'], ['ok', 'Apply']]); if (!r) return;
  im.alt = r.alt; if (r.button === 'reset') { im.removeAttribute('width'); im.removeAttribute('height'); im.style.width = im.style.height = ''; changed(); return; }
  if (+r.rot % 360) { const c = document.createElement('canvas'), q = ((+r.rot % 360) + 360) % 360, side = q === 90 || q === 270, s = new Image(); s.src = im.src; await s.decode(); c.width = side ? s.naturalHeight : s.naturalWidth; c.height = side ? s.naturalWidth : s.naturalHeight; const g = c.getContext('2d'); g.translate(c.width / 2, c.height / 2); g.rotate(q * Math.PI / 180); g.drawImage(s, -s.naturalWidth / 2, -s.naturalHeight / 2); im.src = c.toDataURL(/png/.test(im.src.slice(0, 30)) ? 'image/png' : 'image/jpeg', .9); }
  let nw = +r.pct ? Math.round((ed.clientWidth - parseFloat(getComputedStyle(ed).paddingLeft) - parseFloat(getComputedStyle(ed).paddingRight)) * +r.pct / 100) : +r.w || w; nw = Math.max(10, nw);
  await im.decode?.().catch(() => {}); const rt = (im.naturalHeight || 1) / (im.naturalWidth || 1) || ratio; im.width = nw; im.height = Math.round(nw * rt); im.style.width = im.style.height = ''; changed(); }

/* ---------- references: citations, bibliography, captions ---------- */
let citeStyle = (() => { try { return localStorage.getItem('termite.citestyle') || 'APA'; } catch (e) { return 'APA'; } })();
const sourcesKey = 'termite.sources';
const getSources = () => { try { return JSON.parse(localStorage.getItem(sourcesKey) || '[]'); } catch (e) { return []; } };
const putSources = l => { try { localStorage.setItem(sourcesKey, JSON.stringify(l)); } catch (e) {} };
const lastName = a => (a || 'Anon.').split(/\s*(?:;| and | & )\s*/)[0].split(',')[0].trim().split(/\s+/).pop();
const authorsShort = a => { const n = (a || '').split(/\s*(?:;| and | & )\s*/).filter(Boolean); return !n.length ? 'Anon.' : n.length === 1 ? lastName(n[0]) : n.length === 2 ? `${lastName(n[0])} & ${lastName(n[1])}` : `${lastName(n[0])} et al.`; };
function citeText(s, page){ const a = authorsShort(s.author), y = s.year || 'n.d.', p = page ? (citeStyle === 'MLA' ? ' ' + page : ', p. ' + page) : '';
  return citeStyle === 'MLA' ? `(${a}${p})` : citeStyle === 'Harvard' ? `(${a} ${y}${p})` : citeStyle === 'Chicago' ? `(${a} ${y}${page ? ', ' + page : ''})` : `(${a}, ${y}${p})`; }
function biblioEntry(s){ const a = s.author || 'Anon.', y = s.year || 'n.d.', t = s.title || 'Untitled', pub = s.publisher || '', u = s.url ? ' ' + s.url : '';
  return citeStyle === 'MLA' ? `${a}. <i>${esc(t)}</i>. ${esc(pub)}${pub ? ', ' : ''}${esc(y)}.${esc(u)}` : citeStyle === 'Chicago' ? `${esc(a)}. ${esc(y)}. <i>${esc(t)}</i>. ${esc(pub)}${pub ? '.' : ''}${esc(u)}` : citeStyle === 'Harvard' ? `${esc(a)} (${esc(y)}) <i>${esc(t)}</i>. ${esc(pub)}${pub ? '.' : ''}${s.url ? ' Available at: ' + esc(s.url) : ''}` : `${esc(a)} (${esc(y)}). <i>${esc(t)}</i>. ${esc(pub)}${pub ? '.' : ''}${esc(u)}`; }
const srcForm = (s = {}) => W.fld('author', 'Author(s): "Last, First" separated by ;', s.author || '') + `<div class="kf-row">${W.fld('year', 'Year', s.year || '')}${W.fld('publisher', 'Publisher, journal or website', s.publisher || '')}</div>` + W.fld('title', 'Title', s.title || '') + W.fld('url', 'Web address (optional)', s.url || '');
async function insertCitation(){ const r0 = saved0(), list = getSources();
  const r = await W.modal('Insert citation', (list.length ? W.sel('pick', 'Source', [['new', '＋ New source…'], ...list.map((s, i) => [String(i), `${authorsShort(s.author)} ${s.year || ''}: ${s.title || ''}`.slice(0, 80)])], list.length ? '0' : 'new') : '<input type="hidden" name="pick" value="new">') + W.fld('page', 'Page (optional)', ''), [['cancel', 'Cancel'], ['ok', 'Next']]); if (!r) return;
  let s; if (r.pick === 'new') { const n = await W.modal('New source', srcForm(), [['cancel', 'Cancel'], ['ok', 'Add source']], true); if (!n) return; s = { id: 's' + Date.now().toString(36), author: n.author.trim(), year: n.year.trim(), title: n.title.trim(), publisher: n.publisher.trim(), url: n.url.trim() }; list.push(s); putSources(list); } else s = list[+r.pick];
  W.setSaved(r0); html(`<span class="cite" contenteditable="false" data-src="${esc(JSON.stringify(s))}" data-page="${esc(r.page)}">${esc(citeText(s, r.page))}</span>&nbsp;`); }
async function manageSources(){ const list = getSources(); if (!list.length) { status('No sources yet. Use Insert citation to add one.'); return; }
  const r = await W.modal('Manage sources', W.sel('i', 'Source', list.map((s, i) => [String(i), `${authorsShort(s.author)} ${s.year || ''}: ${s.title || ''}`.slice(0, 80)]), '0'), [['del', 'Delete'], ['cancel', 'Close'], ['edit', 'Edit…']]); if (!r) return;
  const i = +r.i; if (r.button === 'del') { list.splice(i, 1); putSources(list); status('Source deleted from your list. Citations already in the text stay.'); return; }
  const n = await W.modal('Edit source', srcForm(list[i]), [['cancel', 'Cancel'], ['ok', 'Save']], true); if (!n) return; Object.assign(list[i], { author: n.author.trim(), year: n.year.trim(), title: n.title.trim(), publisher: n.publisher.trim(), url: n.url.trim() }); putSources(list);
  ed.querySelectorAll('span.cite').forEach(c => { try { const s = JSON.parse(c.dataset.src); if (s.id === list[i].id) c.dataset.src = JSON.stringify(list[i]); } catch (e) {} }); updateCitations(); }
function updateCitations(){ const seen = new Map(); ed.querySelectorAll('span.cite').forEach(c => { try { const s = JSON.parse(c.dataset.src); c.textContent = citeText(s, c.dataset.page); seen.set(s.id || s.title, s); } catch (e) {} });
  ed.querySelectorAll('.biblio').forEach(b => { b.innerHTML = `<p class="biblio-h">${citeStyle === 'MLA' ? 'Works Cited' : 'References'}</p>` + ([...seen.values()].sort((a, b) => (a.author || '').localeCompare(b.author || '')).map(s => `<p class="biblio-e">${biblioEntry(s)}</p>`).join('') || '<p class="muted">Cite some sources first.</p>'); }); changed(); return seen.size; }
function bibliography(){ if (!ed.querySelector('.biblio')) { restore(); const at = ed.querySelector('.fnlist'); const d = document.createElement('div'); d.className = 'biblio'; d.contentEditable = 'false'; at ? at.before(d) : ed.append(d); }
  const n = updateCitations(); ed.querySelector('.biblio').scrollIntoView({ behavior: 'smooth', block: 'center' }); status(n ? `Bibliography lists ${n} source${n > 1 ? 's' : ''} (${citeStyle}).` : 'Bibliography added; it fills in as you cite sources.'); }
async function caption(){ const r0 = saved0(); const near = imgSel && ed.contains(imgSel) ? 'Figure' : (W.saved()?.startContainer?.parentElement?.closest?.('table') ? 'Table' : 'Figure');
  const r = await W.modal('Caption', W.sel('label', 'Label', [['Figure', 'Figure'], ['Table', 'Table'], ['Equation', 'Equation'], ['Chart', 'Chart'], ['Photo', 'Photo']], near) + W.fld('text', 'Caption text', '') + W.sel('pos', 'Position', [['below', 'Below the selected item'], ['above', 'Above the selected item']], near === 'Table' ? 'above' : 'below'), [['cancel', 'Cancel'], ['ok', 'Insert']]); if (!r) return;
  const p = document.createElement('p'); p.className = 'caption'; p.dataset.cap = r.label; p.innerHTML = `${esc(r.label)} <span class="capn">0</span>${r.text ? ': ' + esc(r.text) : ''}`;
  let anchor = imgSel && ed.contains(imgSel) ? imgSel : null; W.setSaved(r0); if (!anchor) { const n = W.saved()?.startContainer; anchor = n && (n.nodeType === 1 ? n : n.parentElement).closest('table'); }
  let blk = anchor; while (blk && blk.parentNode !== ed && !blk.closest('td,th')?.contains(blk)) blk = blk.parentNode;
  if (blk && blk.parentNode === ed) blk[r.pos === 'above' ? 'before' : 'after'](p); else { restore(); document.execCommand('insertHTML', false, p.outerHTML); }
  renumberCaptions(); changed(); }
function renumberCaptions(){ const n = {}; ed.querySelectorAll('p.caption').forEach(c => { const k = c.dataset.cap || 'Figure'; n[k] = (n[k] || 0) + 1; const s = c.querySelector('.capn'); if (s) s.textContent = n[k]; ensureId(c, 'cap'); });
  ed.querySelectorAll('.tof').forEach(t => { const caps = [...ed.querySelectorAll('p.caption')]; t.innerHTML = `<p class="toc-h">Table of figures</p>` + (caps.map(c => `<div class="toc-e" data-to="${c.id}">${esc(c.textContent.trim())}</div>`).join('') || '<p class="muted">Add captions first.</p>'); }); }
function tableOfFigures(){ restore(); html('<div class="tof toc" contenteditable="false"></div><p><br></p>'); renumberCaptions(); changed(); }
function updateAll(){ act('upd'); renumberCaptions(); updateCitations(); status('Contents, captions, citations and footnotes are up to date.'); }

/* ---------- mail merge ---------- */
const mm = (() => { try { return { cols: [], rows: [], inc: [], cur: 0, ...JSON.parse(localStorage.getItem('termite.mm') || '{}'), preview: false }; } catch (e) { return { cols: [], rows: [], inc: [], cur: 0, preview: false }; } })();
const saveMm = () => { try { localStorage.setItem('termite.mm', JSON.stringify({ cols: mm.cols, rows: mm.rows, inc: mm.inc, type: mm.type })); } catch (e) { status('The recipient list is too big to keep on this device, but it works for now.'); } };
const active = () => mm.rows.filter((_, i) => mm.inc[i] !== false);
const needList = () => { if (!mm.rows.length) { status('Choose recipients first: Mailings › Recipients.', 6000); return false; } return true; };
async function loadRecipients(f){ let rows;
  if (/\.xlsx$/i.test(f.name)) { await lib('exceljs'); const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await f.arrayBuffer()); const ws = wb.worksheets[0]; rows = [];
    ws.eachRow({ includeEmpty: false }, r => { const v = r.values.slice(1).map(c => c == null ? '' : typeof c === 'object' ? (c.text ?? c.result ?? (c instanceof Date ? c.toLocaleDateString() : c.richText?.map(x => x.text).join('') ?? '')) : String(c)); rows.push(v); }); }
  else if (/\.(csv|txt|tsv)$/i.test(f.name)) rows = parseTable(await f.text());
  else throw new Error('Choose a CSV or Excel (.xlsx) file.');
  setList(rows); }
function setList(rows){ rows = rows.filter(r => r.some(c => String(c).trim())); if (rows.length < 2) throw new Error('The list needs a header row and at least one person.'); const w = Math.max(...rows.map(r => r.length));
  mm.cols = rows[0].map((h, i) => String(h).trim() || 'Column ' + (i + 1)).concat([...Array(Math.max(0, w - rows[0].length))].map((_, i) => 'Column ' + (rows[0].length + i + 1)));
  mm.rows = rows.slice(1).map(r => Object.fromEntries(mm.cols.map((c, i) => [c, String(r[i] ?? '').trim()]))); mm.inc = mm.rows.map(() => true); mm.cur = 0; saveMm(); showRecord();
  status(`${mm.rows.length} recipient${mm.rows.length > 1 ? 's' : ''} loaded with fields: ${mm.cols.slice(0, 6).join(', ')}${mm.cols.length > 6 ? '…' : ''}.`, 7000); }
async function typeList(){ const cur = mm.rows.length ? [mm.cols.join(', '), ...mm.rows.map(r => mm.cols.map(c => /[,"]/.test(r[c]) ? `"${r[c].replace(/"/g, '""')}"` : r[c]).join(', '))].join('\n') : 'Title, First name, Last name, Company, Address line 1, Address line 2, City, Region, Postal code, Country, Email\nMs, Ana, Silva, Acme Ltd, 12 Bay Street, , Springfield, , 10001, , ana@example.com';
  const r = await W.modal('Type a recipient list', `<p class="muted">First row: the field names. Then one person per row, separated by commas or tabs. You can paste straight from a spreadsheet.</p><label class="kf"><textarea name="t" rows="12" class="pt-text">${esc(cur)}</textarea></label>`, [['cancel', 'Cancel'], ['ok', 'Use this list']], true); if (!r) return; setList(parseTable(r.t)); }
async function editList(){ if (!needList()) return;
  const body = `<p class="muted">Untick anyone to leave them out. Click a heading to sort.</p><input type="search" class="wr-filter" placeholder="Filter" aria-label="Filter recipients"><div class="wr-rl"><table><thead><tr><th><input type="checkbox" data-all checked aria-label="All"></th>${mm.cols.map((c, i) => `<th data-sort="${i}">${esc(c)}</th>`).join('')}</tr></thead><tbody>${mm.rows.map((r, i) => `<tr data-i="${i}"><td><input type="checkbox" data-inc="${i}" ${mm.inc[i] !== false ? 'checked' : ''}></td>${mm.cols.map(c => `<td>${esc(r[c])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  const p = W.modal('Recipients', body, [['cancel', 'Cancel'], ['ok', 'OK']], true); const f = document.querySelector('dialog.pt-dlg[open] form'); let dir = 1;
  f.addEventListener('input', e => { if (e.target.matches('.wr-filter')) { const q = e.target.value.toLowerCase(); f.querySelectorAll('tbody tr').forEach(tr => tr.hidden = q && !tr.textContent.toLowerCase().includes(q)); } if (e.target.matches('[data-all]')) f.querySelectorAll('[data-inc]').forEach(c => { if (!c.closest('tr').hidden) c.checked = e.target.checked; }); });
  f.addEventListener('click', e => { const th = e.target.closest('[data-sort]'); if (!th) return; const k = +th.dataset.sort + 1, tb = f.querySelector('tbody'); dir = -dir; [...tb.rows].sort((a, b) => a.cells[k].textContent.localeCompare(b.cells[k].textContent, undefined, { numeric: true }) * dir).forEach(tr => tb.append(tr)); });
  const r = await p; if (!r) return; const order = [...f.querySelectorAll('tbody tr')].map(tr => +tr.dataset.i), inc = {}; f.querySelectorAll('[data-inc]').forEach(c => inc[c.dataset.inc] = c.checked);
  mm.rows = order.map(i => mm.rows[i]); mm.inc = order.map(i => inc[i]); mm.cur = 0; saveMm(); showRecord(); status(`${active().length} of ${mm.rows.length} recipients included.`); }
const mf = c => `<span class="mf" contenteditable="false" data-f="${esc(c)}">«${esc(c)}»</span>`;
const findCol = (...names) => mm.cols.find(c => names.some(n => c.toLowerCase().replace(/[^a-z0-9]/g, '') === n)) || mm.cols.find(c => names.some(n => c.toLowerCase().replace(/[^a-z0-9]/g, '').includes(n)));
function addressHtml(){ const name = [findCol('title', 'salutation', 'prefix'), findCol('firstname', 'givenname', 'forename', 'first'), findCol('lastname', 'surname', 'familyname', 'last')].filter(Boolean);
  if (name.length < 2) { const full = findCol('fullname', 'name', 'contact'); name.length = 0; if (full) name.push(full); }
  const lines = [name, [findCol('company', 'organisation', 'organization', 'business')], [findCol('addressline1', 'address1', 'street', 'address')], [findCol('addressline2', 'address2')], [findCol('city', 'town', 'suburb', 'locality'), findCol('region', 'state', 'province', 'county', 'parish', 'district'), findCol('postalcode', 'postcode', 'zip', 'zipcode', 'pin')], [findCol('country')]].map(l => l.filter(Boolean).filter((c, i, a) => a.indexOf(c) === i)).filter(l => l.length);
  const seen = new Set(); const out = lines.map(l => l.filter(c => !seen.has(c) && seen.add(c))).filter(l => l.length); return out.length ? out.map(l => l.map(mf).join(' ')).join('<br>') : null; }
function addressBlock(){ if (!needList()) return; const h = addressHtml(); if (!h) { status('Couldn\'t tell which fields are the address. Use Insert field instead.'); return; }
  html('<p class="addr">' + h + '</p>'); if (mm.preview) showRecord(); status('Address block added. Blank lines are left out when merging.'); }
async function greeting(){ if (!needList()) return; const r0 = saved0(); const fn = findCol('firstname', 'givenname', 'first'), ln = findCol('lastname', 'surname', 'last'), tt = findCol('title', 'salutation'), full = findCol('fullname', 'name');
  const opts = [fn && ['fn', 'First name'], tt && ln && ['tl', 'Title and last name'], fn && ln && ['fl', 'First and last name'], full && ['full', 'Full name']].filter(Boolean);
  const r = await W.modal('Greeting line', `<div class="kf-row">${W.fld('hello', 'Greeting', 'Dear')}${W.sel('who', 'Name', opts.length ? opts : [['col', mm.cols[0]]], opts[0]?.[0] || 'col')}${W.sel('end', 'End with', [[',', ','], [':', ':'], ['', 'nothing']], ',')}</div>`, [['cancel', 'Cancel'], ['ok', 'Insert']], true); if (!r) return;
  const who = { fn: mf(fn), tl: mf(tt) + ' ' + mf(ln), fl: mf(fn) + ' ' + mf(ln), full: mf(full), col: mf(mm.cols[0]) }[r.who]; W.setSaved(r0); html(`<p>${esc(r.hello)} ${who}${esc(r.end)}</p>`); if (mm.preview) showRecord(); }
function fieldValue(el, row){ return row ? (row[el.dataset.f] ?? '') : '«' + el.dataset.f + '»'; }
function showRecord(){ const list = active(); mm.cur = Math.min(mm.cur, Math.max(0, list.length - 1)); const row = mm.preview ? list[mm.cur] : null;
  ed.querySelectorAll('span.mf').forEach(s => { s.textContent = fieldValue(s, row); s.classList.toggle('pv', !!row); });
  const rec = panel.querySelector('[data-in="rec"]'); if (rec) { rec.value = mm.cur + 1; rec.max = list.length || 1; } toggleBtn('preview', mm.preview); }
function mergedHtml(row, src = ed.innerHTML){ const d = document.createElement('div'); d.innerHTML = src;
  d.querySelectorAll('span.mf').forEach(s => s.replaceWith(document.createTextNode(row[s.dataset.f] ?? '')));
  d.querySelectorAll('.addr').forEach(p => { p.innerHTML = p.innerHTML.split(/<br\s*\/?>/i).map(l => l.replace(/\s{2,}/g, ' ').trim()).filter(l => l.replace(/<[^>]+>|&nbsp;/g, '').trim()).join('<br>'); p.classList.remove('addr'); });
  return d.innerHTML; }
async function finish(kind){ if (!needList()) return; const list = active(); if (!list.length) { status('Everyone is unticked in the recipient list.'); return; } if (!ed.querySelector('span.mf') && kind !== 'email') { if (!(await T.ask('There are no merge fields in this document, so every copy will be the same. Carry on?', 'Carry on'))) return; }
  const tpl = ed.innerHTML, name = $('#w-name').value || 'Letter', wasPv = mm.preview; mm.preview = false; showRecord();
  try {
    if (kind === 'edit') { try { localStorage.setItem('termite.mmtemplate', JSON.stringify({ name, html: ed.innerHTML })); } catch (e) {}
      T.writer.load(list.map(mergedHtml).join('<hr class="pb"><p><br></p>'), name + ' (merged).docx'); W.applyPage(); status(`Merged ${list.length} letters into one document. Your template is kept: Mailings › Start › Back to the template.`, 9000); return; }
    if (kind === 'pdf') { T.status('Merging…', 0); ed.innerHTML = list.map(mergedHtml).join('<hr class="pb"><p><br></p>'); const b = await T.writer.pdfBlob(); ed.innerHTML = tpl; await T.save(b, name + ' (merged).pdf'); return; }
    if (kind === 'docx') { await lib('jszip'); const z = new JSZip(), key = findCol('lastname', 'surname', 'name', 'company') || mm.cols[0];
      for (let i = 0; i < list.length; i++) { T.status(`Making letter ${i + 1} of ${list.length}…`, 0); ed.innerHTML = mergedHtml(list[i]); z.file(`${String(i + 1).padStart(3, '0')} ${String(list[i][key] || 'letter').replace(/[^\w\- ]+/g, '').slice(0, 40) || 'letter'}.docx`, await T.writer.docxBlob()); }
      ed.innerHTML = tpl; await T.save(await z.generateAsync({ type: 'blob', compression: 'DEFLATE' }), name + ' (merged letters).zip'); return; }
    if (kind === 'email') { const em = findCol('email', 'emailaddress', 'mail'); if (!em) { status('Add an Email column to the recipient list first.'); return; }
      const r = await W.modal('Email messages', W.fld('subject', 'Subject', name) + `<p class="muted">Each button opens your email app with that person's message written in. Long letters may be cut short by some email apps; for those, send the merged Word or PDF files instead.</p><div class="wr-mail">${list.map((row, i) => { const d = document.createElement('div'); d.innerHTML = mergedHtml(row); d.style.cssText = 'position:fixed;left:-9999px;width:600px'; document.body.append(d); const t = d.innerText.trim(); d.remove();
        return row[em] ? `<a class="btn" target="_blank" rel="noopener" data-body="${esc(t.slice(0, 1800))}" data-to="${esc(row[em])}">${i + 1}. ${esc(row[em])}</a>` : `<span class="muted">${i + 1}. no email address</span>`; }).join('')}</div>`, [['ok', 'Done']], true);
      return r; }
  } finally { if (ed.innerHTML !== tpl && kind !== 'edit') ed.innerHTML = tpl; mm.preview = wasPv; showRecord(); }
}
document.addEventListener('click', e => { const a = e.target.closest('.wr-mail a[data-to]'); if (!a) return; const subj = a.closest('form')?.querySelector('[name=subject]')?.value || ''; a.href = `mailto:${encodeURIComponent(a.dataset.to)}?subject=${encodeURIComponent(subj)}&body=${encodeURIComponent(a.dataset.body)}`; a.classList.add('done'); }, true);
const ENV = { DL: 'DL (220 × 110 mm)', C5: 'C5 (229 × 162 mm)', No10: 'No. 10 (9.5 × 4.125 in)' };
async function envelope(){ const useList = mm.rows.length > 0;
  const r = await W.modal('Envelope', W.sel('size', 'Envelope size', Object.entries(ENV), ps().size in ENV ? ps().size : 'DL') + `<label class="kf"><span>Delivery address</span><textarea name="to" rows="4" placeholder="Name\nStreet\nTown and postal code\nCountry"></textarea></label>${useList ? '<label class="k-check"><input type="checkbox" name="list" checked> <span>Use the recipient list (address block) instead</span></label>' : ''}<label class="kf"><span>Return address (optional)</span><textarea name="from" rows="3"></textarea></label>`, [['cancel', 'Cancel'], ['ok', 'Make envelope']], true); if (!r) return;
  if (ed.textContent.trim() && !(await T.ask('Replace this document with the envelope? Save it first if you need it.', 'Replace'))) return;
  const P = ps(); P.size = r.size; P.orient = 'landscape'; P.margins = [0.4, 0.4, 0.4, 0.4]; P.cols = 1; P.titlePg = false; P.header = { text: '', align: 'center' }; P.footer = { text: '', align: 'center' };
  const addr = r.list ? addressHtml() : null; if (r.list && !addr) status('Couldn\'t tell which fields are the address; type it instead.');
  T.writer.load(`<p style="font-size:9pt">${esc(r.from).replace(/\n/g, '<br>') || '<br>'}</p><p style="margin-left:45%;margin-top:${r.size === 'C5' ? 1.6 : 0.9}in;font-size:12pt"${addr ? ' class="addr"' : ''}>${addr || esc(r.to).replace(/\n/g, '<br>') || '<br>'}</p>`, 'Envelope.docx'); W.applyPage(); showRecord();
  status(addr ? 'Envelope ready with the address fields. Finish & merge makes one per recipient.' : 'Envelope ready.', 7000); }
const LABELS = { a4_21: ['A4, 21 per sheet (63.5 × 38.1 mm)', 'A4', 3, 7, 2.5, 1.5, [0.6, 0.28, 0.6, 0.28]], a4_14: ['A4, 14 per sheet (99.1 × 38.1 mm)', 'A4', 2, 7, 3.9, 1.5, [0.6, 0.18, 0.6, 0.18]], a4_8: ['A4, 8 per sheet (99.1 × 67.7 mm)', 'A4', 2, 4, 3.9, 2.67, [0.5, 0.18, 0.5, 0.18]], a4_24: ['A4, 24 per sheet (64 × 33.9 mm)', 'A4', 3, 8, 2.52, 1.33, [0.5, 0.25, 0.5, 0.25]], let_30: ['Letter, 30 per sheet (2.63 × 1 in)', 'Letter', 3, 10, 2.63, 1, [0.5, 0.19, 0.5, 0.19]], let_20: ['Letter, 20 per sheet (4 × 1 in)', 'Letter', 2, 10, 4, 1, [0.5, 0.16, 0.5, 0.16]], let_10: ['Letter, 10 per sheet (4 × 2 in)', 'Letter', 2, 5, 4, 2, [0.5, 0.16, 0.5, 0.16]], let_6: ['Letter, 6 per sheet (4 × 3.33 in)', 'Letter', 2, 3, 4, 3.33, [0.5, 0.16, 0.5, 0.16]] };
async function labels(){ const r = await W.modal('Labels', W.sel('kind', 'Label sheet', Object.entries(LABELS).map(([k, v]) => [k, v[0]]), 'a4_21') + W.sel('src', 'What goes on the labels', [['same', 'The same text on every label'], ...(mm.rows.length ? [['list', `One label per recipient (${active().length})`]] : [])], mm.rows.length ? 'list' : 'same') + `<label class="kf"><span>Text (for the same text on every label)</span><textarea name="t" rows="4">Name\nStreet\nTown, postal code</textarea></label>`, [['cancel', 'Cancel'], ['ok', 'Make labels']], true); if (!r) return;
  if (ed.textContent.trim() && !(await T.ask('Replace this document with the label sheet? Save it first if you need it.', 'Replace'))) return;
  const [, size, cols, rows, w, h, mg] = LABELS[r.kind], P = ps(); P.size = size; P.orient = 'portrait'; P.margins = mg; P.cols = 1; P.titlePg = false; P.header = { text: '', align: 'center' }; P.footer = { text: '', align: 'center' };
  let items; if (r.src === 'list') { const a = addressHtml(); if (!a) { status('Couldn\'t tell which fields are the address.'); return; } items = active().map(row => mergedHtml(row, `<span class="addr">${a}</span>`).replace(/^<span>|<\/span>$/g, '')); }
  else { const one = esc(r.t).replace(/\n/g, '<br>'); items = Array(cols * rows).fill(one); }
  let out = '', i = 0; while (i < items.length) { let t = `<table class="labels nob" data-cw="${w}"><tbody>`; for (let y = 0; y < rows && i < items.length; y++) { t += `<tr data-h="${h}" style="height:${h}in">`; for (let x = 0; x < cols; x++) t += `<td style="width:${w}in;height:${h}in">${items[i++] ?? '<br>'}</td>`; t += '</tr>'; } out += t + '</tbody></table>' + (i < items.length ? '<hr class="pb">' : ''); }
  T.writer.load(out + '<p><br></p>', 'Labels.docx'); W.applyPage(); status('Label sheet ready. Print it on the label paper at 100% (actual size).', 7000); }

/* ---------- review: track changes, comments, compare, protect ---------- */
let tracking = false;
const author = () => { try { return localStorage.getItem('termite.author') || 'Author'; } catch (e) { return 'Author'; } };
const mk = tag => { const e = document.createElement(tag); e.className = 'tc'; e.dataset.a = author(); e.dataset.d = new Date().toISOString(); e.title = (tag === 'ins' ? 'Inserted by ' : 'Deleted by ') + author(); return e; };
function setTracking(on){ tracking = on; ps().track = on; savePs(); toggleBtn('track', on); status(on ? 'Track changes is on: what you add or delete is marked.' : 'Track changes is off.'); }
trackFormats(ed, () => tracking, () => author());
function insertTracked(txt){ const s = getSelection(); if (!s.rangeCount) return; let r = s.getRangeAt(0); if (!r.collapsed) { markDeleted(r, false); r = getSelection().getRangeAt(0); }
  const el = r.startContainer.nodeType === 3 ? r.startContainer.parentElement : r.startContainer; const del = el.closest?.('del.tc'); if (del) { r.setStartAfter(del); r.collapse(true); }
  const host = el.closest?.('ins.tc'); const t = document.createTextNode(txt);
  if (host && host.dataset.a === author() && !del) r.insertNode(t); else { const i = mk('ins'); i.append(t); r.insertNode(i); }
  const c = document.createRange(); c.setStart(t, t.length); c.collapse(true); s.removeAllRanges(); s.addRange(c); }
function markDeleted(r, back){ const root = r.commonAncestorContainer.nodeType === 3 ? r.commonAncestorContainer.parentNode : r.commonAncestorContainer; const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); const list = []; let n; while ((n = tw.nextNode())) if (r.intersectsNode(n) && ed.contains(n)) list.push(n);
  const sc = r.startContainer, so = r.startOffset, ec = r.endContainer, eo = r.endOffset; let first = null, last = null;
  for (const t of list) { const a = t === sc ? so : 0, b = t === ec ? eo : t.length; if (b <= a) continue; let mid = t; if (a > 0) mid = t.splitText(a); if (b - a < mid.length) mid.splitText(b - a);
    const ins = mid.parentElement.closest('ins.tc'); if (ins && ins.dataset.a === author()) { const ph = document.createTextNode(''); mid.replaceWith(ph); first ||= ph; last = ph; if (!ins.textContent) { ins.replaceWith(ph); } continue; }
    if (mid.parentElement.closest('del.tc')) { first ||= mid.parentElement.closest('del.tc'); last = first; continue; }
    const prev = mid.previousSibling; let d; if (prev && prev.nodeType === 1 && prev.matches('del.tc') && prev.dataset.a === author()) { d = prev; d.append(mid); } else { d = mk('del'); mid.replaceWith(d); d.append(mid); } first ||= d; last = d; }
  const s = getSelection(), c = document.createRange(); const at = back ? first : last; if (!at) return; if (at.nodeType === 3) c.setStart(at, 0); else if (back) c.setStartBefore(at); else c.setStartAfter(at); c.collapse(true); s.removeAllRanges(); s.addRange(c); }
ed.addEventListener('beforeinput', e => { if (!tracking || ed.isContentEditable === false) return; const t = e.inputType, s = getSelection(); if (!s.rangeCount) return;
  if (t === 'insertText' || t === 'insertReplacementText' || t === 'insertFromPaste' || t === 'insertFromDrop') { const txt = e.data ?? e.dataTransfer?.getData('text/plain') ?? ''; if (!txt) return; e.preventDefault(); insertTracked(txt); changed(); return; }
  if (/^delete/.test(t)) { e.preventDefault(); if (!s.isCollapsed) { markDeleted(s.getRangeAt(0), /Backward/.test(t)); changed(); return; } const back = /Backward/.test(t);
    s.modify('extend', back ? 'backward' : 'forward', /Word/.test(t) ? 'word' : /Line|Soft|Hard/.test(t) ? 'lineboundary' : 'character'); if (s.isCollapsed) return; markDeleted(s.getRangeAt(0), back); changed(); }
  if ((t === 'insertParagraph' || t === 'insertLineBreak') && !s.isCollapsed) { markDeleted(s.getRangeAt(0), false); } });
const changesIn = () => { const r = W.saved(); const all = [...ed.querySelectorAll('ins.tc,del.tc,span.fc')]; if (!r) return []; return all.filter(c => r.intersectsNode(c) || c.contains(r.startContainer)); };
const unwrap = el => { el.replaceWith(...el.childNodes); };
function resolve(list, accept){ list.forEach(c => { if (!c.isConnected) return; if (c.classList.contains('fc')) { if (accept) unwrap(c); else revertFormat(c, ed); return; } const ins = c.tagName === 'INS'; if (ins === accept) unwrap(c); else c.remove(); }); ed.normalize(); changed(); }
function resolveHere(accept){ const l = changesIn(); if (!l.length) { status('Put the cursor in a change, or select some changes.'); return; } resolve(l, accept); nextChange(); }
function nextChange(){ const all = [...ed.querySelectorAll('ins.tc,del.tc,span.fc')]; if (!all.length) { status('No tracked changes left.'); return; } const cur = W.saved()?.endContainer; const nx = all.find(c => cur && (cur.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING) && !c.contains(cur)) || all[0]; jump(nx); }
function markup(k){ ed.classList.remove('mk-simple', 'mk-none', 'mk-original'); if (k !== 'all') ed.classList.add('mk-' + k); status({ all: 'Showing all markup.', simple: 'Simple markup: the text as it will read.', none: 'No markup.', original: 'The original, before the changes.' }[k]); }
const cmts = () => [...ed.querySelectorAll('span.cmt')];
function cmtNav(dir){ const l = cmts(); if (!l.length) { status('There are no comments.'); return; } const cur = W.saved()?.startContainer; let i = l.findIndex(c => cur && c.contains(cur)); if (i < 0) i = dir > 0 ? l.findIndex(c => cur && (cur.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING)) - 1 : l.length;
  const c = l[(i + dir + l.length) % l.length]; jump(c); c.classList.add('flash'); setTimeout(() => c.classList.remove('flash'), 1200); }
async function delComment(){ const cur = W.saved()?.startContainer; const here = cmts().find(c => cur && c.contains(cur));
  if (here) { here.replaceWith(...here.childNodes); changed(); W.drawComments(); status('Comment deleted.'); return; }
  if (!cmts().length) { status('There are no comments.'); return; } if (await T.ask(`Delete all ${cmts().length} comments in the document?`, 'Delete all')) { cmts().forEach(c => c.replaceWith(...c.childNodes)); changed(); W.drawComments(); } }
async function setAuthor(){ const n = await W.ask('Your name', 'Shown on tracked changes and comments', author()); if (n == null) return; try { localStorage.setItem('termite.author', n.trim() || 'Author'); localStorage.setItem('termite.cmt.author', n.trim()); } catch (e) {} status('Changes will show as ' + (n.trim() || 'Author') + '.'); }
let words_ = null;
async function offlineWords(w){
  try { words_ ||= await (await fetch('lib/thesaurus.json')).json(); } catch (e) { return ''; }
  const l = w.toLowerCase(), forms = [l, l.replace(/ies$/, 'y'), l.replace(/es$/, ''), l.replace(/s$/, ''), l.replace(/ed$/, ''), l.replace(/ed$/, 'e'), l.replace(/ing$/, ''), l.replace(/ing$/, 'e'), l.replace(/er$/, ''), l.replace(/ly$/, '')];
  const hit = forms.find(f => Object.hasOwn(words_, f)); return hit ? words_[hit].split('|').join(', ') : '';
}
async function thesaurus(){ const r0 = saved0(); const w = r0?.toString().trim(); if (!w || /\s/.test(w)) { status('Select a single word first.'); return; }
  const m = await import('./kiosk/ai.js'); const online = (await m.usable()).length > 0; let out = await offlineWords(w);
  if (!out && !online) { status('No entry for that word. The built-in thesaurus is English; for other languages connect an AI in Kiosk › AI settings.', 9000); return; }
  status('Finding other words…', 0); if (!out) try { out = (await m.ask(`Give up to 12 synonyms for the word "${w}" as used in this sentence: "${(r0.startContainer.parentElement?.closest('p,li,h1,h2,h3,td')?.textContent || '').slice(0, 400)}". Same language as the word. Reply with the words only, comma separated.`, { maxTokens: 200 })).text; } catch (e) { status(e.message, 8000); return; }
  $('#status').classList.add('hide'); const words = out.split(/[,\n]/).map(s => s.replace(/^[\s\d.\-*]+|["'.]+$/g, '').trim()).filter(Boolean).slice(0, 12); if (!words.length) { status('No suggestions.'); return; }
  const r = await W.modal('Thesaurus: ' + w, `<div class="wr-words">${words.map((x, i) => `<label class="wp-tpl"><input type="radio" name="w" value="${esc(x)}" ${i ? '' : 'checked'}><span>${esc(x)}</span></label>`).join('')}</div>`, [['cancel', 'Cancel'], ['ok', 'Replace']]); if (!r) return;
  W.setSaved(r0); restore(); if (tracking) insertTracked(r.w); else document.execCommand('insertText', false, r.w); changed(); }
function spell(){ const on = ed.spellcheck = !ed.spellcheck; toggleBtn('spell', on); ed.blur(); restore(); status(on ? 'Spelling underlines on. Right-click a word for suggestions. For grammar, try ✨ AI › Fix spelling and grammar.' : 'Spelling underlines off.', 6000); }
function restrict(){ const lock = ed.contentEditable !== 'false'; ed.contentEditable = lock ? 'false' : 'true'; ps().locked = lock; savePs(); toggleBtn('restrict', lock); bar.classList.toggle('locked', lock);
  status(lock ? 'Read-only: editing is off here, and the saved Word file opens read-only too. Click Restrict editing again to edit.' : 'Editing is on again.', 7000); }
function wordsOf(h){ const d = document.createElement('div'); d.innerHTML = h; d.querySelectorAll('br').forEach(b => b.replaceWith('\n')); d.querySelectorAll('p,li,h1,h2,h3,h4,tr,div').forEach(b => b.append('\n')); return (d.textContent.match(/\n|[^\s\n]+|[ \t]+/g) || []); }
async function compare(){ const f = await pick('.docx,.txt,.md,.html,.htm'); if (!f) return; const other = await fileHtml(f); if (other == null) return;
  const r = await W.modal('Compare', `<p class="muted">Which is the newer version?</p>` + W.sel('newer', 'Newer', [['file', f.name + ' (show what it changed)'], ['this', 'This document (show what it changed)']], 'file'), [['cancel', 'Cancel'], ['ok', 'Compare']]); if (!r) return;
  const A0 = wordsOf(r.newer === 'file' ? ed.innerHTML : other), B0 = wordsOf(r.newer === 'file' ? other : ed.innerHTML); let pre = 0; while (pre < A0.length && pre < B0.length && A0[pre] === B0[pre]) pre++;
  let suf = 0; while (suf < A0.length - pre && suf < B0.length - pre && A0[A0.length - 1 - suf] === B0[B0.length - 1 - suf]) suf++;
  const A = A0.slice(pre, A0.length - suf), Bw = B0.slice(pre, B0.length - suf);
  if ((A.length + 1) * (Bw.length + 1) > 12e6) { status('Those documents differ too much to compare here. Try comparing a section at a time.', 7000); return; }
  T.status('Comparing…', 0); await new Promise(res => setTimeout(res, 30));
  const n = A.length, m = Bw.length, L = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1)); for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === Bw[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const now = new Date().toISOString(), who = esc(r.newer === 'file' ? f.name.replace(/\.[^.]+$/, '') : author()), same = t => t === '\n' ? '</p><p>' : esc(t); let out = A0.slice(0, pre).map(same).join(''), i = 0, j = 0, ins = 0, del = 0;
  const wrap = (k, t) => t === '\n' ? '</p><p>' : `<${k} class="tc" data-a="${who}" data-d="${now}">${esc(t)}</${k}>`;
  while (i < n || j < m) { if (i < n && j < m && A[i] === Bw[j]) { out += same(A[i]); i++; j++; } else if (j < m && (i >= n || L[i][j + 1] >= L[i + 1][j])) { out += wrap('ins', Bw[j]); if (Bw[j].trim()) ins++; j++; } else { out += wrap('del', A[i]); if (A[i].trim()) del++; i++; } }
  out += A0.slice(A0.length - suf).map(same).join(''); T.writer.load(('<p>' + out + '</p>').replace(/<p><\/p>/g, ''), 'Comparison.docx'); W.applyPage(); markup('all'); $('#status').classList.add('hide');
  status(`${ins} words added, ${del} removed. Accept or reject them in Review › Changes.`, 9000); }

/* ---------- view ---------- */
const exitBtn = document.createElement('button'); exitBtn.className = 'btn wr-exit'; exitBtn.hidden = true; exitBtn.textContent = 'Exit (Esc)'; document.body.append(exitBtn);
let viewMode = 'print';
function view(k){ const was = viewMode; viewMode = k; document.body.classList.remove('w-read', 'w-focus'); ed.classList.remove('web', 'outline');
  if (k === 'read' || k === 'focus') { document.body.classList.add('w-' + k); exitBtn.hidden = false; if (k === 'read') { ed.dataset.ce = ed.contentEditable; ed.contentEditable = 'false'; } }
  else { exitBtn.hidden = true; if (was === 'read' && ed.dataset.ce) { ed.contentEditable = ed.dataset.ce; delete ed.dataset.ce; } }
  if (k === 'web' || k === 'outline') ed.classList.add(k);
  ['vread', 'vprint', 'vweb', 'voutline', 'vfocus'].forEach(id => toggleBtn(id, id === 'v' + k)); }
exitBtn.onclick = () => view('print');
addEventListener('keydown', e => { if (e.key === 'Escape' && (viewMode === 'read' || viewMode === 'focus')) view('print'); });
const nav = document.createElement('aside'); nav.className = 'wr-nav'; nav.hidden = true; nav.innerHTML = `<div class="pt-dh"><b>Navigation</b><button class="tb" data-x aria-label="Close">✕</button></div><input type="search" placeholder="Search document" aria-label="Search document"><div class="wr-navl"></div>`; $('#wstage').append(nav);
nav.querySelector('[data-x]').onclick = () => { nav.hidden = true; toggleBtn('nav', false); };
function drawNav(){ if (nav.hidden) return; const q = nav.querySelector('input').value.trim().toLowerCase(), box = nav.querySelector('.wr-navl');
  if (q) { const hits = [...ed.querySelectorAll('p,li,h1,h2,h3,h4,td,th,blockquote')].filter(b => !b.querySelector('p,li') && b.textContent.toLowerCase().includes(q)).slice(0, 60);
    box.innerHTML = hits.length ? `<p class="muted">${hits.length}${hits.length === 60 ? '+' : ''} results</p>` + hits.map((b, i) => { const t = b.textContent, k = t.toLowerCase().indexOf(q); return `<button class="wr-hit" data-k="${i}">…${esc(t.slice(Math.max(0, k - 30), k))}<mark>${esc(t.slice(k, k + q.length))}</mark>${esc(t.slice(k + q.length, k + q.length + 40))}…</button>`; }).join('') : '<p class="muted">No results.</p>'; box._hits = hits; return; }
  const hs = headingsList(); box._hits = hs; box.innerHTML = hs.length ? hs.map((h, i) => `<button class="wr-h l${h.tagName[1]}" data-k="${i}">${esc(h.textContent.trim() || '(empty heading)')}</button>`).join('') : '<p class="muted">Use Heading styles (Home › Styles) and they appear here.</p>'; }
nav.addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b) jump(nav.querySelector('.wr-navl')._hits[+b.dataset.k]); });
nav.querySelector('input').addEventListener('input', drawNav);
let nt; ed.addEventListener('input', () => { clearTimeout(nt); nt = setTimeout(drawNav, 500); });
function zoomTo(z){ z = Math.round(Math.min(3, Math.max(.3, z)) * 100) / 100; const s = $('#w-zoom'); if (![...s.options].some(o => +o.value === z)) { s.querySelector('[data-extra]')?.remove(); const o = new Option(Math.round(z * 100) + '%', z); o.dataset.extra = 1; s.append(o); } s.value = String(z); ed.style.zoom = z; }
const stageW = () => $('#wstage').clientWidth - 40;

/* ---------- file menu ---------- */
async function props(){ const p = ps().props || {}; const r = await W.modal('Document properties', W.fld('title', 'Title', p.title || $('#w-name').value) + W.fld('author', 'Author', p.author || author()) + W.fld('subject', 'Subject', p.subject || '') + W.fld('keywords', 'Keywords', p.keywords || ''), [['cancel', 'Cancel'], ['ok', 'Save']]); if (!r) return;
  ps().props = { title: r.title.trim(), author: r.author.trim(), subject: r.subject.trim(), keywords: r.keywords.trim() }; savePs(); status('Saved into the Word file and PDF when you save.'); }
const base = () => ($('#w-name').value || 'Untitled').trim();
async function saveAs(k){
  if (k === 'pdf') { T.status('Making the PDF…', 0); const b = await T.writer.pdfBlob(); await T.save(b, base() + '.pdf'); return; }
  if (k === 'txt') { await T.save(new Blob([ed.innerText.replace(/\n{3,}/g, '\n\n')], { type: 'text/plain' }), base() + '.txt'); return; }
  if (k === 'md') { await T.save(new Blob([toMd(ed)], { type: 'text/markdown' }), base() + '.md'); return; }
  if (k === 'html') { const d = document.createElement('div'); d.innerHTML = ed.innerHTML; d.querySelectorAll('[contenteditable]').forEach(x => x.removeAttribute('contenteditable')); d.querySelectorAll('span.mf').forEach(s => s.textContent = '«' + s.dataset.f + '»');
    await T.save(new Blob([`<!DOCTYPE html><html lang="${document.documentElement.lang || 'en'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(base())}</title><style>body{font:11pt/1.5 Calibri,Arial,sans-serif;max-width:800px;margin:40px auto;padding:0 20px;color:#111}h1,h2,h3{color:${getComputedStyle(ed).getPropertyValue('--hc') || '#1F3864'}}table{border-collapse:collapse}td,th{border:1px solid #888;padding:4px 6px}img{max-width:100%;height:auto}hr.pb{border:0;page-break-after:always}.caption{font-style:italic;color:#44546A;font-size:9pt}del.tc{color:#c0392b}ins.tc{color:#0a7d32}</style></head><body>${d.innerHTML}</body></html>`], { type: 'text/html' }), base() + '.html'); return; }
}
function toMd(root){ const inl = n => [...n.childNodes].map(c => { if (c.nodeType === 3) return c.data.replace(/\s+/g, ' '); if (c.nodeType !== 1) return ''; const t = c.tagName, v = inl(c);
    if (/^(B|STRONG)$/.test(t) || parseInt(getComputedStyle(c).fontWeight) >= 600 && t === 'SPAN') return v.trim() ? `**${v.trim()}** ` : ''; if (/^(I|EM)$/.test(t)) return v.trim() ? `*${v.trim()}* ` : ''; if (t === 'A') return `[${v}](${c.getAttribute('href')})`; if (t === 'BR') return '  \n'; if (t === 'IMG') return `![${c.alt || ''}](image)`; if (t === 'DEL') return ''; if (t === 'CODE') return '`' + v + '`'; return v; }).join('');
  const out = []; const walk = (n, depth = 0) => { for (const c of n.children) { const t = c.tagName;
    if (/^H[1-6]$/.test(t)) out.push('#'.repeat(c.classList.contains('title') ? 1 : +t[1]) + ' ' + inl(c).trim()); else if (t === 'UL' || t === 'OL') [...c.children].forEach((li, i) => out.push('  '.repeat(depth) + (t === 'OL' ? `${i + 1}. ` : '- ') + inl(li).trim()));
    else if (t === 'TABLE') { const rows = [...c.rows].map(r => '| ' + [...r.cells].map(x => inl(x).trim().replace(/\|/g, '\\|')).join(' | ') + ' |'); if (rows.length) { out.push(rows[0], '|' + ' --- |'.repeat(c.rows[0].cells.length), ...rows.slice(1)); } }
    else if (t === 'HR') out.push('---'); else if (t === 'PRE') out.push('```\n' + c.textContent + '\n```'); else if (t === 'BLOCKQUOTE') out.push('> ' + inl(c).trim()); else if (t === 'DIV' && c.querySelector('p,h1,h2,h3,ul,ol,table')) walk(c, depth); else { const v = inl(c).trim(); if (v) out.push(v); } } };
  walk(root); return out.join('\n\n') + '\n'; }

/* ---------- fill in the blanks (forms in Word documents) ---------- */
const BLANK = /_{3,}|\[[^\[\]\n]{0,40}\]|\{\{[^{}\n]{1,40}\}\}|<<[^<>\n]{1,40}>>/g;
function findBlanks(){ const out = []; const tw = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT, { acceptNode: n => n.parentElement.closest('.toc,.fnlist,.biblio,.tof,span.mf,del.tc,span.cite') ? 2 : 1 }); let n;
  while ((n = tw.nextNode())) { BLANK.lastIndex = 0; let m; while ((m = BLANK.exec(n.data))) { const blk = n.parentElement.closest('p,li,td,th,h1,h2,h3,h4,div') || ed; const txt = blk.textContent, at = txt.indexOf(n.data) + m.index;
      const inner = m[0].replace(/^[\[{<]+|[\]}>]+$/g, '').trim(); const before = txt.slice(0, Math.max(0, at)).replace(/_{3,}/g, ' ').replace(/[:\s.*-]+$/, '').trim().split(/\s{2,}|\t/).pop().split(/(?<=[.;!?])\s/).pop().slice(-50);
      out.push({ node: n, start: m.index, len: m[0].length, label: inner && !/^_+$/.test(inner) && !/^\s*$/.test(inner) ? inner : before || 'Blank', text: m[0] }); } }
  ed.querySelectorAll('p,li,td').forEach(b => { const t = firstText(b); if (t && /^\s*[☐☑]/.test(t.data)) out.push({ check: t, label: b.textContent.replace(/^\s*[☐☑]\s*/, '').slice(0, 60) || 'Checkbox', on: t.data.trim()[0] === '☑' }); });
  return out; }
async function fillIn(){ const F = await import('./forms.js'); const list = findBlanks();
  if (!list.length) { status('No blanks found. Termite looks for ____ lines, [placeholders], {{fields}}, <<fields>> and ☐ boxes.', 8000); return; }
  const prof = F.getProfile();
  const rows = list.map((b, i) => `<tr${b.check ? '' : ' data-blank'}><th>${esc(b.label)}</th><td>${b.check ? `<input type="checkbox" name="b${i}" ${b.on ? 'checked' : ''}>` : `<input name="b${i}" value="" placeholder="${esc(b.text.length > 24 ? b.text.slice(0, 24) + '…' : b.text)}">`}</td></tr>`).join('');
  const p = W.modal(`Fill in the blanks (${list.length})`, `<div class="pt-fillbar"><button type="button" class="btn primary" data-af>Autofill from my details</button><span class="muted" data-msg></span></div><div class="pt-fill"><table>${rows}</table></div>
    <details class="pt-me"${Object.keys(prof).length ? '' : ' open'}><summary>My details for autofill (kept on this device only)</summary><div class="pt-grid2">${F.FIELDS.map(([k, l]) => W.fld('p_' + k, l, prof[k] || '')).join('')}</div></details><label class="k-check"><input type="checkbox" name="remember" checked> <span>Remember my details on this device</span></label><label class="k-check"><input type="checkbox" name="keep"> <span>Leave blanks I don't fill in as they are (otherwise they stay as lines)</span></label>`, [['cancel', 'Cancel'], ['ok', 'Fill in']], true);
  const f = document.querySelector('dialog.pt-dlg[open] form'), msg = f.querySelector('[data-msg]');
  const readP = () => Object.fromEntries(F.FIELDS.map(([k]) => [k, f.querySelector(`[name="p_${k}"]`)?.value.trim()]).filter(([, v]) => v));
  f.addEventListener('click', e => { if (!e.target.closest('[data-af]')) return; const pr = readP(); let k = 0; list.forEach((b, i) => { const el = f.querySelector(`[name="b${i}"]`); if (b.check || el.value.trim()) return; const key = F.match(b.label); const v = key && F.value(key, pr); if (v) { el.value = v; k++; } });
    msg.textContent = k ? `Filled ${k}. Check them, then Fill in.` : Object.keys(pr).length ? 'No more blanks match your details.' : 'Add your details below first.'; if (!Object.keys(pr).length) f.querySelector('.pt-me').open = true; });
  const r = await p; if (!r) return;
  if (r.remember) F.setProfile({ ...F.getProfile(), ...Object.fromEntries(F.FIELDS.map(([k]) => [k, (r['p_' + k] || '').trim()]).filter(([, v]) => v)) });
  let n = 0; for (let i = list.length - 1; i >= 0; i--) { const b = list[i], v = r['b' + i];
    if (b.check) { if (!!v !== b.on) { b.check.data = b.check.data.replace(/[☐☑]/, v ? '☑' : '☐'); n++; } continue; }
    if (!String(v || '').trim()) continue; const t = b.node; t.data = t.data.slice(0, b.start) + String(v).trim() + t.data.slice(b.start + b.len); n++; }
  changed(); status(`Filled ${n} blank${n === 1 ? '' : 's'}.`); }
async function myDetails(){ const F = await import('./forms.js'); const p = F.getProfile();
  const r = await W.modal('My details', `<p class="muted">Kept only on this device. Used to fill in blanks in Word documents and PDF forms.</p><div class="pt-grid2">${F.FIELDS.map(([k, l]) => W.fld(k, l, p[k] || '')).join('')}</div>`, [['clear', 'Forget my details'], ['cancel', 'Cancel'], ['ok', 'Save']], true); if (!r) return;
  if (r.button === 'clear') { F.setProfile({}); status('Your details were removed from this device.'); return; }
  F.setProfile(Object.fromEntries(F.FIELDS.map(([k]) => [k, (r[k] || '').trim()]).filter(([, v]) => v))); status('Saved on this device.'); }

/* ---------- privacy: remove personal information ---------- */
async function inspect(){ const P = await import('./privacy.js'); const pr = ps().props || {}, names = new Set([...ed.querySelectorAll('ins.tc,del.tc,span.cmt')].map(x => x.dataset.a).filter(Boolean)), pics = ed.querySelectorAll('img[src^="data:image/jp"], img[src^="data:image/png"]').length;
  const found = [Object.values(pr).some(Boolean) && `properties (${Object.entries(pr).filter(([, v]) => v).map(([k]) => k).join(', ')})`, names.size && `names on comments and changes (${[...names].join(', ')})`, pics && `${pics} picture${pics > 1 ? 's' : ''} that may hold camera or location details`].filter(Boolean);
  const r = await W.modal('Remove personal information', `<p class="muted">${found.length ? 'Found: ' + esc(found.join('; ')) + '.' : 'Nothing personal found in this document.'} When it's saved, the Word file then carries no author, dates, editing time or software name, and pictures lose camera and location details.</p>`
    + `<label class="k-check"><input type="checkbox" name="props" checked> <span>Clear title, author, subject and keywords</span></label><label class="k-check"><input type="checkbox" name="names" checked> <span>Replace names on comments and tracked changes with "Author", and remove their dates</span></label><label class="k-check"><input type="checkbox" name="pics" checked> <span>Remove camera, date and location details from pictures</span></label><label class="k-check"><input type="checkbox" name="always" ${P.always() ? 'checked' : ''}> <span>Always remove metadata when saving or sharing any document</span></label>`, [['cancel', 'Cancel'], ['ok', 'Remove']]); if (!r) return;
  if (r.props) delete ps().props; if (r.names) ed.querySelectorAll('ins.tc,del.tc,span.cmt').forEach(x => { x.dataset.a = 'Author'; delete x.dataset.d; if (x.title) x.title = x.title.replace(/by .*$/, 'by Author'); });
  let k = 0; if (r.pics) ed.querySelectorAll('img').forEach(im => { const c = P.scrubDataUrl(im.getAttribute('src')); if (c !== im.getAttribute('src')) { im.src = c; k++; } });
  P.setAlways(r.always); savePs(); changed(); W.drawComments(); status(`Done${k ? `: cleaned ${k} picture${k > 1 ? 's' : ''}` : ''}. ${r.always ? 'Every file you save or share is now cleaned too.' : 'Save to keep the clean version.'}`, 8000); }
const scrubFiles = async () => { if (!T.pdf()) { status('Open PDF mode once, then try again.'); return; } (await import('./pdftools.js')).run('scrubfiles'); };
const alwaysOn = () => { try { return localStorage.getItem('termite.scrub') === '1'; } catch (e) { return false; } };
async function toggleAlways(){ const P = await import('./privacy.js'); const on = !P.always(); P.setAlways(on); document.querySelector('#b-scrub-always')?.setAttribute('aria-pressed', String(on)); status(on ? 'From now on, metadata is removed from every Word file, PDF and picture you save or share.' : 'Metadata is kept when saving.', 7000); }

/* ---------- actions ---------- */
const A = {
  minutes: () => T.minutes(),
  paste: () => paste(pasteDefault), cut: () => copySel(true), copy: () => copySel(false), grow: () => bump(1), shrink: () => bump(-1), checklist, marks, marks2: marks, goto: goTo,
  selall: () => { ed.focus(); const r = document.createRange(); r.selectNodeContents(ed); const s = getSelection(); s.removeAllRanges(); s.addRange(r); },
  blankpg: () => html('<hr class="pb" title="Page break"><p><br></p><hr class="pb" title="Page break"><p><br></p>'),
  textbox: () => html('<table class="tbox"><tbody><tr><td><p>Type in the text box</p></td></tr></tbody></table><p><br></p>'),
  chart: insertChart, bookmark, xref, xref2: xref, comment: () => act('cmt'), comment2: () => act('cmt'), hf: () => act('hf'), dropcap: dropCap, sigline: () => act('sigline'), textfile: textFromFile, equation, symbol: () => act('sym'), hr: () => act('hr'),
  templates: () => act('tpl'), nopagecolor: () => { delete ps().bg; savePs(); }, pageborder: pageBorder, hyph: () => { ps().hyph = !ps().hyph; savePs(); toggleBtn('hyph', ps().hyph); status(ps().hyph ? 'Automatic hyphenation on.' : 'Hyphenation off.'); }, pagesetup: () => act('page'),
  picsize: picSize, toc: () => act('toc'), upd: updateAll, fn: () => act('fn'), nextfn: () => { const l = [...ed.querySelectorAll('span.fn')]; if (!l.length) { status('No footnotes yet.'); return; } const cur = W.saved()?.startContainer; jump(l.find(f => cur && (cur.compareDocumentPosition(f) & Node.DOCUMENT_POSITION_FOLLOWING)) || l[0]); },
  cite: insertCitation, sources: manageSources, biblio: bibliography, caption, tof: tableOfFigures,
  envelope, labels, editrecip: editList, hlfields: () => toggleBtn('hlfields', ed.classList.toggle('mf-hl')), addrblock: addressBlock, greeting,
  preview: () => { if (!needList()) return; mm.preview = !mm.preview; showRecord(); }, mmfirst: () => { mm.cur = 0; mm.preview = true; showRecord(); }, mmlast: () => { mm.cur = active().length - 1; mm.preview = true; showRecord(); },
  mmprev: () => { mm.cur = Math.max(0, mm.cur - 1); mm.preview = true; showRecord(); }, mmnext: () => { mm.cur = Math.min(active().length - 1, mm.cur + 1); mm.preview = true; showRecord(); },
  mmfind: async () => { if (!needList()) return; const q = await W.ask('Find a recipient', 'Name or any detail'); if (!q) return; const i = active().findIndex(r => Object.values(r).join(' ').toLowerCase().includes(q.toLowerCase())); if (i < 0) { status('No one matches.'); return; } mm.cur = i; mm.preview = true; showRecord(); },
  spell, thesaurus, spelling: () => spellPane(), spelling2: () => spellPane(), wordcount: () => act('stats'), read: () => act('read'), translate: () => act('ai:translate'), delcmt: delComment, prevcmt: () => cmtNav(-1), nextcmt: () => cmtNav(1), showcmts: () => act('cmts'),
  coauthor: async () => (await import('./coauthor.js')).open(), emaildoc: emailDoc, a11y: async () => (await import('./a11y.js')).checkWord(), pdfa: wordPdfa, newform: async () => (await import('./formbuilder.js')).open(),
  track: () => setTracking(!tracking), author: setAuthor, accept: () => resolveHere(true), reject: () => resolveHere(false),
  acceptall: async () => { const l = [...ed.querySelectorAll('ins.tc,del.tc,span.fc')]; if (!l.length) { status('No tracked changes.'); return; } resolve(l, true); status(`Accepted ${l.length} changes.`); },
  rejectall: async () => { const l = [...ed.querySelectorAll('ins.tc,del.tc,span.fc')]; if (!l.length) { status('No tracked changes.'); return; } resolve(l, false); status(`Rejected ${l.length} changes.`); },
  nextchg: nextChange, compare, restrict, inspect, fillin: fillIn,
  vread: () => view('read'), vprint: () => view('print'), vweb: () => view('web'), voutline: () => view('outline'), vfocus: () => view('focus'),
  nav: () => { nav.hidden = !nav.hidden; toggleBtn('nav', !nav.hidden); drawNav(); }, bounds: () => { toggleBtn('bounds', ed.classList.toggle('bounds')); savePs(); }, grid: () => { toggleBtn('grid', ed.classList.toggle('grid')); savePs(); },
  z100: () => zoomTo(1), zwidth: () => zoomTo(stageW() / ed.offsetWidth), zpage: () => zoomTo(Math.min(stageW() / ed.offsetWidth, ($('#wstage').clientHeight - 40) / (T.page.inches()[1] * 96))),
  night: () => toggleBtn('night', ed.classList.toggle('night')), full: () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => status('Full screen isn\'t allowed in this view.')); },
};
const spellMod = () => import('./spell.js');
async function spellPane(){ const m = await spellMod(); m.isOpen() ? m.close() : m.open(); }
const DD = {
  edit: () => [['Undo', () => $('#w-undo').click()], ['Redo', () => $('#w-redo').click()], '-', ['Cut', () => copySel(true)], ['Copy', () => copySel(false)], ['Paste', () => paste(pasteDefault)], ['Paste as plain text', () => paste('text')], ['Paste and merge formatting', () => paste('merge')], ['Select all', A.selall], '-', ['Find…', () => $('#w-find').click()], ['Replace…', () => $('#w-find').click()], ['Go to…', goTo], '-', ['Spelling and grammar…  (F7)', spellPane], ['Check spelling as you type', spell, ed.spellcheck !== false], ['Spelling language…', async () => (await spellMod()).chooseLanguage()], ['Your dictionary…', async () => (await spellMod()).editDictionary()], '-', ['Fill in the blanks…', fillIn], ['Format painter', () => $('#wp-paint')?.click()]],
  spelllang: () => [['Spelling language…', async () => (await spellMod()).chooseLanguage()], ['Your dictionary…', async () => (await spellMod()).editDictionary()]],
  file: () => [['New', () => $('#w-new').click()], ['Open…', () => $('#b-open').click()], ['New from template…', () => act('tpl')], ['New spreadsheet (Excel)', () => T.sheets(true)], ['Meeting minutes (record and transcribe)…', () => T.minutes()], '-', ['Save as Word (.docx)', () => $('#w-save').click()], ['Save as PDF', () => saveAs('pdf')], ['Save as plain text (.txt)', () => saveAs('txt')], ['Save as web page (.html)', () => saveAs('html')], ['Save as Markdown (.md)', () => saveAs('md')], '-', ['Make PDF and open it', () => $('#w-pdf').click()], ['Share…', () => $('#w-share').click()], ['Print', () => $('#wp-print').click()], '-', ['Fill in the blanks…', fillIn], ['My details (for autofill)…', myDetails], '-', ['Remove personal information…', inspect], ['Remove metadata from files…', scrubFiles], ['Always remove metadata when saving', toggleAlways, alwaysOn()], '-', ['Properties…', props], ['Page setup…', () => act('page')]],
  pastesp: () => ['Paste options', ['Keep source formatting', () => paste('keep')], ['Merge formatting', () => paste('merge')], ['Keep text only', () => paste('text')], '-', 'When I press Ctrl+V', ['Keep formatting', () => { pasteDefault = 'keep'; }, pasteDefault === 'keep'], ['Merge formatting', () => { pasteDefault = 'merge'; }, pasteDefault === 'merge'], ['Text only', () => { pasteDefault = 'text'; }, pasteDefault === 'text']],
  case: () => [['Sentence case.', () => act('sent')], ['lowercase', () => act('low')], ['UPPERCASE', () => act('up')], ['Capitalise Each Word', () => act('title')], ['tOGGLE cASE', () => act('tog')]],
  ls: () => [...[1, 1.15, 1.5, 2, 2.5, 3].map(v => [v === 1.15 ? '1.15' : v.toFixed(1), () => lineSpacing(v)]), '-', ['Add space before paragraph', () => paraSpace('sb', 12)], ['Remove space before', () => paraSpace('sb', 0)], ['Add space after paragraph', () => paraSpace('sa', 8)], ['Remove space after', () => paraSpace('sa', 0)]],
  border: () => [['Bottom border', () => border('Bottom')], ['Top border', () => border('Top')], ['Left border', () => border('Left')], ['Right border', () => border('Right')], ['Outside borders (box)', () => border('box')], ['No border', () => border('none')], '-', ['No shading', () => shade('')], ['Horizontal line', () => act('hr')]],
  sort: () => [['Sort A → Z', () => sortParas(false)], ['Sort Z → A', () => sortParas(true)]],
  stylesmore: () => [['Normal', () => setStyle('p')], ['Title', () => setStyle('title')], ['Subtitle', () => setStyle('subtitle')], ['Heading 1', () => setStyle('h1')], ['Heading 2', () => setStyle('h2')], ['Heading 3', () => setStyle('h3')], ['Heading 4', () => setStyle('h4')], ['Quote', () => setStyle('blockquote')], ['Caption', () => setStyle('caption')], ['Code', () => setStyle('pre')], '-', ['Clear formatting', () => W.exec('removeFormat')]],
  cover: () => [...Object.entries(COVERS).map(([k, [n]]) => [n, () => insertCover(k)]), '-', ['Remove cover page', () => { const c = ed.querySelector(':scope > .cover'); if (!c) { status('There is no cover page.'); return; } if (c.nextElementSibling?.matches('hr.pb')) c.nextElementSibling.remove(); c.remove(); ps().titlePg = false; savePs(); changed(); }]],
  shapes: () => Object.entries(SHAPES).map(([k, [n]]) => [n, () => insertShape(k)]),
  icons: () => Object.keys(ICONS).map(k => [k, () => insertIcon(k)]),
  pnum: () => [['Bottom, centre', () => pn('footer', 'center', 'Page {page}')], ['Bottom, right', () => pn('footer', 'right', '{page}')], ['Bottom: Page X of Y', () => pn('footer', 'center', 'Page {page} of {pages}')], ['Top, right', () => pn('header', 'right', '{page}')], '-', ['Remove page numbers', () => { for (const k of ['header', 'footer']) ps()[k].text = ps()[k].text.replace(/(Page )?\{page\}( of \{pages\})?/g, '').trim(); savePs(); }]],
  wordart: () => [['Fire', () => wordArt('fire')], ['Ocean', () => wordArt('ocean')], ['Outline', () => wordArt('outline')], ['Gold', () => wordArt('gold')], ['Spaced capitals', () => wordArt('mono')]],
  datetime: () => DATEF().map(([, v]) => [v, () => html(esc(v) + '&nbsp;')]),
  theme: () => Object.entries(THEMES).map(([k, t]) => [`${t[0]} — ${t[1]}`, () => applyTheme(k), (ps().theme || 'office') === k, `background:${t[2]}`]),
  pspace: () => Object.entries(PSPACE).map(([k, v]) => [`${v[0]} (${v[1]} lines, ${v[2]} pt after)`, () => docSpacing(k)]),
  watermark: () => [...['CONFIDENTIAL', 'DRAFT', 'DO NOT COPY', 'SAMPLE', 'URGENT', 'ORIGINAL', 'COPY'].map(t => [t, () => watermark(t), ps().wm?.text === t]), '-', ['Custom watermark…', () => watermark('custom')], ['Remove watermark', () => watermark('none')]],
  margins: () => [...Object.entries(MARGINS).map(([, [n, m]]) => [n, () => setPage('margins', m), ps().margins.join() === m.join()]), '-', ['Custom margins…', () => act('page')]],
  orient: () => [['Portrait', () => setPage('orient', 'portrait'), ps().orient !== 'landscape'], ['Landscape', () => setPage('orient', 'landscape'), ps().orient === 'landscape']],
  size: () => [...Object.entries({ A4: 'A4 (210 × 297 mm)', A3: 'A3 (297 × 420 mm)', A5: 'A5 (148 × 210 mm)', B5: 'B5 (176 × 250 mm)', Letter: 'Letter (8.5 × 11 in)', Legal: 'Legal (8.5 × 14 in)', Tabloid: 'Tabloid (11 × 17 in)', Executive: 'Executive (7.25 × 10.5 in)', DL: 'DL envelope', C5: 'C5 envelope', No10: 'No. 10 envelope' }).map(([k, n]) => [n, () => setPage('size', k), ps().size === k]), '-', ['Custom size…', async () => { const c = ps().custom || T.page.inches(); const r = await W.modal('Custom paper size', `<div class="kf-row">${W.fld('w', 'Width (cm)', (c[0] * 2.54).toFixed(1), 'number', 'step="0.1" min="5" max="120"')}${W.fld('h', 'Height (cm)', (c[1] * 2.54).toFixed(1), 'number', 'step="0.1" min="5" max="120"')}</div>`); if (!r) return; ps().custom = [Math.max(2, +r.w / 2.54), Math.max(2, +r.h / 2.54)]; setPage('size', 'Custom'); }]],
  cols: () => [['One', () => act('col1'), ps().cols === 1], ['Two', () => act('col2'), ps().cols === 2], ['Three', () => act('col3'), ps().cols === 3]],
  breaks: () => [['Page break', () => pageBreakKind('page')], ['Column break', () => pageBreakKind('column')], ['Text wrapping (line) break', () => pageBreakKind('wrap')], ['Section break: next page', () => pageBreakKind('section')], ['Start this paragraph on a new page', () => pageBreakKind('pbb')]],
  special: () => [['None', () => special('none')], ['First line 0.5"', () => special('first', .5)], ['First line 1 cm', () => special('first', .39)], ['Hanging 0.5"', () => special('hang', .5)]],
  wrap: () => [['In line with text', () => wrapImg('inline')], ['Square, text on the right', () => wrapImg('left')], ['Square, text on the left', () => wrapImg('right')], ['Centred on its own line', () => wrapImg('center')]],
  tablemenu: () => [['Insert table…', () => $('#w-table').click()], '-', ['Insert row above', () => act('rowA')], ['Insert row below', () => act('rowB')], ['Insert column left', () => act('colL')], ['Insert column right', () => act('colR')], '-', ['Delete row', () => act('delRow')], ['Delete column', () => act('delCol')], ['Delete table', () => act('delTab')], ['Shade header row', () => act('hdrRow')]],
  addtext: () => [['Do not show in contents', () => setStyle('p')], ['Level 1', () => setStyle('h1')], ['Level 2', () => setStyle('h2')], ['Level 3', () => setStyle('h3')]],
  citestyle: () => ['APA', 'MLA', 'Harvard', 'Chicago'].map(s => [s, () => { citeStyle = s; try { localStorage.setItem('termite.citestyle', s); } catch (e) {} updateCitations(); status('Citations and bibliography now use ' + s + '.'); }, citeStyle === s]),
  mmstart: () => [['Letters (this document)', () => { mm.type = 'letters'; saveMm(); status('Write your letter, then add recipients and fields.'); }], ['Email messages', () => { mm.type = 'email'; saveMm(); status('Write the message, add recipients with an Email column, then Finish › Email messages.', 7000); }], ['Envelopes…', envelope], ['Labels…', labels], '-', ['Back to the template', () => { try { const t = JSON.parse(localStorage.getItem('termite.mmtemplate') || 'null'); if (!t) { status('There is no saved template yet.'); return; } T.writer.load(t.html, t.name + '.docx'); W.applyPage(); showRecord(); } catch (e) {} }], ['Stop mail merge (keep the fields as text)', () => { ed.querySelectorAll('span.mf').forEach(s => s.replaceWith('«' + s.dataset.f + '»')); mm.preview = false; showRecord(); changed(); }]],
  recip: () => [['Use an existing list (CSV or Excel)…', async () => { const f = await pick('.csv,.xlsx,.txt,.tsv'); if (f) await loadRecipients(f); }], ['Type a new list…', typeList], ...(mm.rows.length ? [['Edit recipient list…', editList], ['Forget the list', () => { mm.cols = []; mm.rows = []; mm.inc = []; mm.preview = false; saveMm(); showRecord(); }]] : [])],
  field: () => mm.cols.length ? mm.cols.map(c => [c, () => { html(mf(c) + '&#8203;'); if (mm.preview) showRecord(); }]) : [['Choose recipients first…', typeList]],
  finish: () => [['Edit individual documents', () => finish('edit')], ['Make one PDF', () => finish('pdf')], ['Separate Word files (.zip)', () => finish('docx')], ['Email messages…', () => finish('email')]],
  ai: () => [['Improve writing', () => act('ai:improve')], ['Fix spelling and grammar', () => act('ai:fix')], ['Make it shorter', () => act('ai:short')], ['Make it longer', () => act('ai:long')], ['More formal', () => act('ai:formal')], ['More friendly', () => act('ai:friendly')], ['Summarise', () => act('ai:summary')], ['Translate…', () => act('ai:translate')], ['Continue writing', () => act('ai:continue')], ['Ask AI to…', () => act('ai:ask')]],
  markup: () => [['All markup', () => markup('all'), !/mk-/.test(ed.className)], ['Simple markup', () => markup('simple'), ed.classList.contains('mk-simple')], ['No markup', () => markup('none'), ed.classList.contains('mk-none')], ['Original', () => markup('original'), ed.classList.contains('mk-original')]],
};
function setStyle(v){ st.value = v; st.dispatchEvent(new Event('change')); }
function pn(where, align, text){ ps()[where] = { text, align }; savePs(); status('Page numbers added. They show in the saved Word file and the PDF.'); }

/* ---------- keyboard shortcuts ---------- */
ed.addEventListener('keydown', e => { const m = e.ctrlKey || e.metaKey; if (!m) return; const k = e.key.toLowerCase(), go = f => { e.preventDefault(); e.stopPropagation(); run(f); };
  if (e.shiftKey && (k === '>' || k === '.')) go(() => bump(1)); else if (e.shiftKey && (k === '<' || k === ',')) go(() => bump(-1));
  else if (e.shiftKey && k === 'e') go(() => setTracking(!tracking)); else if (e.shiftKey && k === 'v') go(() => paste('text'));
  else if (e.altKey && k === 'm') go(() => act('cmt')); else if (e.altKey && k === 'f') go(() => act('fn'));
  else if (!e.shiftKey && !e.altKey && k === 'k') go(() => $('#w-link').click()); else if (!e.shiftKey && k === 'p') go(() => $('#wp-print').click());
  else if (!e.shiftKey && k === 'g') go(goTo); else if (!e.shiftKey && k === 'enter') go(() => pageBreakKind('page'));
  else if (!e.shiftKey && !e.altKey && ({ e: 'justifyCenter', l: 'justifyLeft', r: 'justifyRight', j: 'justifyFull' })[k]) go(() => { W.exec(({ e: 'justifyCenter', l: 'justifyLeft', r: 'justifyRight', j: 'justifyFull' })[k]); });
}, true);

/* ---------- start ---------- */
applyTheme(ps().theme || 'office'); toggleBtn('hyph', !!ps().hyph); toggleBtn('spell', ed.spellcheck !== false); showRecord(); W.applyPage();
T.wr = { A, DD, showTab, mm, setList, finish, mergedHtml, insertTracked, markDeleted, setTracking, compare, view, updateCitations, renumberCaptions, toMd };
