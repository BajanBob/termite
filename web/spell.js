// Termite spelling and grammar: a Word-style "Editor" pane for Word mode.
// Works offline everywhere: built-in English (US and UK) dictionaries, any Hunspell dictionary you add (LibreOffice ones work),
// or, in the desktop app, your computer's own spell checker and languages. Quick grammar checks run offline too.
const T = window.termite, W = T.wp, $ = s => document.querySelector(s), ed = $('#doc');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const status = (m, ms) => T.status(m, ms);
const BUILT = { en_US: 'English (US)', en_GB: 'English (UK)' };
const SYS = !!window.termiteSpell;
const get = (k, d) => { try { return localStorage.getItem(k) ?? d; } catch (e) { return d; } };
const put = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };

/* ---------- personal dictionary and ignore lists ---------- */
export const personal = () => { try { return new Set(JSON.parse(get('termite.dict', '[]'))); } catch (e) { return new Set(); } };
const savePersonal = s => put('termite.dict', JSON.stringify([...s].sort((a, b) => a.localeCompare(b))));
function addWord(w){ const s = personal(); s.add(w); savePersonal(s); try { window.termiteSpell?.add(w); } catch (e) {} }
const ignoreAll = new Set();

/* ---------- added dictionaries (IndexedDB, they can be several MB) ---------- */
const idb = () => new Promise((res, rej) => { const r = indexedDB.open('termite-dicts', 1); r.onupgradeneeded = () => r.result.createObjectStore('d'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const tx = async (mode, fn) => { const db = await idb(); return new Promise((res, rej) => { const t = db.transaction('d', mode), st = t.objectStore('d'), q = fn(st); t.oncomplete = () => res(q?.result); t.onerror = () => rej(t.error); }); };
const idbGet = k => tx('readonly', s => s.get(k));
const idbPut = (k, v) => tx('readwrite', s => s.put(v, k));
const idbDel = k => tx('readwrite', s => s.delete(k));
export const added = () => { try { return JSON.parse(get('termite.dicts', '{}')); } catch (e) { return {}; } };

/* ---------- language and engine ---------- */
export function defaultLang(){ if (SYS) return 'system'; const n = (navigator.language || 'en-US'); return /^en-US/i.test(n) ? 'en_US' : /^en/i.test(n) ? 'en_GB' : 'en_US'; }
export const lang = () => get('termite.spelllang', '') || defaultLang();
export const langName = k => k === 'system' ? 'Your computer\'s languages' : BUILT[k] || added()[k] || k;
const loadScript = src => new Promise((res, rej) => { if (window.Typo) return res(); const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load the spell checker')); document.head.append(s); });
let engine = null, engineKey = null;
async function getEngine(k = lang()){
  if (engine && engineKey === k) return engine;
  if (k === 'system' && SYS) { const S = window.termiteSpell; engine = { check: w => !S.misspelled(w), suggest: w => (S.suggest(w) || []).slice(0, 6), en: /^en/i.test(navigator.language || 'en') }; }
  else { await loadScript('lib/typo.js'); let aff, dic;
    if (BUILT[k]) [aff, dic] = await Promise.all(['aff', 'dic'].map(x => fetch(`lib/dict/${k}.${x}`).then(r => { if (!r.ok) throw new Error('Dictionary missing'); return r.text(); })));
    else { const rec = await idbGet(k); if (!rec) { put('termite.spelllang', ''); return getEngine(defaultLang()); } ({ aff, dic } = rec); }
    const ty = new window.Typo(k, aff, dic), alpha = ((aff.match(/^TRY\s+(\S+)/m) || [])[1] || 'abcdefghijklmnopqrstuvwxyz').toLowerCase().replace(/(.)(?=.*\1)/g, '');
    engine = { check: w => ty.check(w), suggest: w => suggest(ty, w, alpha), en: /^en/i.test(k) }; }
  engineKey = k; return engine; }
export async function setLang(k){ put('termite.spelllang', k); engine = null; ed.lang = k === 'system' ? (navigator.language || 'en') : k.replace('_', '-'); }

// Suggestions: words one edit away (swapped, changed, missing or extra letter), then two edits away, ranked; case kept.
function suggest(ty, w, alpha){
  const t0 = performance.now(), lower = w.toLowerCase(), found = new Map(), chars = [...new Set(alpha + lower.replace(/[^\p{L}']/gu, ''))];
  const ok = c => { if (!c || found.has(c)) return false; if (ty.check(c)) return true; return false; };
  const edits = (s, cb) => { for (let i = 0; i <= s.length; i++) { const a = s.slice(0, i), b = s.slice(i);
      if (b.length > 1) cb(a + b[1] + b[0] + b.slice(2), 0); if (b) { cb(a + b.slice(1), 2); for (const c of chars) if (c !== b[0]) cb(a + c + b.slice(1), 1); } for (const c of chars) cb(a + c + b, 2); } };
  const all1 = []; edits(lower, (c, sc) => { all1.push(c); if (ok(c)) found.set(c, sc + (c[0] === lower[0] ? 0 : .5)); });
  for (let i = 1; i < lower.length; i++) { const a = lower.slice(0, i), b = lower.slice(i); if (a.length > 1 && b.length > 1 && ty.check(a) && ty.check(b)) found.set(a + ' ' + b, 2.6); }
  if (found.size < 3 && lower.length > 3 && lower.length < 16) { for (const e of all1) { if (performance.now() - t0 > 350) break; edits(e, (c, sc) => { if (!found.has(c) && ty.check(c)) found.set(c, 3 + sc / 2 + (c[0] === lower[0] ? 0 : .5) + Math.abs(c.length - lower.length) * .2); }); } }
  const cap = w[0] !== w[0].toLowerCase(), up = w.length > 1 && w === w.toUpperCase();
  return [...found.entries()].sort((a, b) => a[1] - b[1] || Math.abs(a[0].length - lower.length) - Math.abs(b[0].length - lower.length)).slice(0, 6)
    .map(([c]) => up ? c.toUpperCase() : cap ? c[0].toUpperCase() + c.slice(1) : c); }

/* ---------- quiet auto-correction (meeting transcripts) ---------- */
const lev = (a, b) => { const d = Array.from({ length: a.length + 1 }, (_, i) => [i]); for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[a.length][b.length]; };
/** Fixes clear misspellings only: lower-case words with exactly one close dictionary match. Names and capitalised words are left alone. */
export async function autocorrect(text, k){ let E; try { E = await getEngine(k || lang()); } catch (e) { return { text, n: 0 }; } const P = personal(); let n = 0;
  const out = String(text).replace(/[\p{L}\p{M}](?:[\p{L}\p{M}'’-]*[\p{L}\p{M}])?/gu, w => {
    if (w.length < 4 || w !== w.toLowerCase() || /[-’']/.test(w) || P.has(w) || E.check(w)) return w;
    const s = (E.suggest(w) || []).filter(c => !c.includes(' ') && lev(c.toLowerCase(), w) === 1); if (s.length !== 1 && !(s.length > 1 && s[0][0] === w[0] && s[1][0] !== w[0])) return w;
    n++; return s[0]; });
  return { text: out, n }; }

/* ---------- finding issues ---------- */
const SKIP = '.toc,.fnlist,.biblio,.tof,span.mf,span.cite,del.tc,pre,code,a,.eq,[contenteditable="false"]';
const WORD = /[\p{L}\p{M}](?:[\p{L}\p{M}'’-]*[\p{L}\p{M}])?/gu;
function textNodes(){ const out = [], tw = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT, { acceptNode: n => n.data.trim() && !n.parentElement.closest(SKIP) ? 1 : 2 }); let n; while ((n = tw.nextNode())) out.push(n); return out; }
function issuesIn(node, E){
  const s = node.data, out = [], P = personal();
  for (const m of s.matchAll(WORD)) { let w = m[0]; const st = m.index;
    let a = st, b = st + w.length; while (a > 0 && !/\s/.test(s[a - 1])) a--; while (b < s.length && !/\s/.test(s[b])) b++; const chunk = s.slice(a, b).replace(/[.,;:!?)\]"'”’]+$/, '');
    if (/@|:\/\/|^www\.|^[\w-]+(\.[\w-]+)+(\/|$)|[\\\/_#=]|\d/.test(chunk) && chunk !== w) continue;
    if (w.length < 2 || (w.length > 1 && w === w.toUpperCase() && /\p{Lu}/u.test(w))) continue;
    const norm = w.replace(/’/g, "'"); if (P.has(norm) || P.has(norm.toLowerCase()) || ignoreAll.has(norm)) continue;
    if (E.check(norm)) continue; if (norm.includes('-') && norm.split('-').every(p => !p || E.check(p))) continue; if (/'s$/i.test(norm) && E.check(norm.slice(0, -2))) continue;
    out.push({ kind: 'spell', start: st, len: w.length, text: w, msg: 'Spelling' }); }
  const g = (re, kind, msg, fix) => { for (const m of s.matchAll(re)) { const off = m.index + (m[1] ? m[1].length : 0), t = m[0].slice(m[1] ? m[1].length : 0); if (ignoreAll.has(kind + ':' + t.toLowerCase())) continue; out.push({ kind, start: off, len: t.length, text: t, msg, fix: fix(t) }); } };
  g(/(^|[^\p{L}])(\p{L}+)\s+\2(?![\p{L}])/giu, 'repeat', 'Repeated word', t => [t.split(/\s+/)[0]]);
  g(/(\S)( {2,})(?=\S)/g, 'space', 'Extra spaces', () => [' ']);
  if (E.en) { g(/(^|\s)i(?=[\s,.!?;:]|$)/g, 'cap-i', 'Capitalise "I"', () => ['I']);
    g(/(\p{L})( +)(?=[,.;:!?])/gu, 'punct', 'Space before punctuation', () => ['']);
    g(/([.!?]["”’)]?\s+)\p{Ll}/gu, 'cap', 'Capital letter to start a sentence', t => [t.toUpperCase()]);
    g(/(^|[^\p{L}])(a)(?=\s+[aeiou]\p{L}+)/giu, 'a-an', '"a" before a vowel sound', t => [t === 'A' ? 'An' : 'an']); }
  return out.sort((a, b) => a.start - b.start); }
export async function countIssues(){ const E = await getEngine(); let n = 0; for (const t of textNodes()) n += issuesIn(t, E).length; return n; }

/* ---------- the pane ---------- */
let pane = null, cur = null, issue = null, E = null, changes = 0;
const once = new WeakMap();
function build(){ pane = document.createElement('aside'); pane.className = 'wr-nav wr-spell'; pane.setAttribute('aria-label', 'Spelling and grammar');
  pane.innerHTML = `<div class="pt-dh"><b>Spelling and grammar</b><button class="tb" data-x aria-label="Close">✕</button></div><div class="sp-body" aria-live="polite"></div>
    <div class="sp-foot"><label class="kf"><span>Language</span><select class="sp-lang" aria-label="Spelling language"></select></label><button class="tb" data-ai title="Ask AI to fix spelling and grammar in this paragraph">✨ Fix paragraph with AI</button></div>`;
  $('#wstage').append(pane);
  pane.addEventListener('mousedown', e => { if (e.target.closest('button')) e.preventDefault(); });
  pane.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.x != null) return close(); if (b.dataset.s != null) return change(b.dataset.s, false); if (b.dataset.a) return ({ change: () => change(pane.querySelector('.sp-sug .on')?.dataset.s ?? issue?.fix?.[0], false), all: () => change(pane.querySelector('.sp-sug .on')?.dataset.s ?? issue?.fix?.[0], true), ignore: ignore1, ignoreall: ignoreA, add, next: () => step(), restart: () => { cur = null; step(); } })[b.dataset.a]?.();
    if (b.dataset.ai != null) { selectIssue(); const blk = (issue ? issueNode().parentElement : getSelection().anchorNode?.parentElement)?.closest('p,li,td,h1,h2,h3,h4,blockquote'); if (blk) { const r = document.createRange(); r.selectNodeContents(blk); W.setSaved(r); } W.act('ai:fix'); } });
  pane.querySelector('.sp-lang').addEventListener('change', async e => { const v = e.target.value; if (v === '+') { e.target.value = lang(); await addLanguage(); fillLangs(); return; } if (v === 'sys-langs') { e.target.value = lang(); await systemLanguages(); return; } await setLang(v); E = await getEngine(); cur = null; step(); }); }
function fillLangs(){ const s = pane.querySelector('.sp-lang'), a = added(); s.innerHTML = (SYS ? `<option value="system">Your computer's languages</option>` : '') + Object.entries(BUILT).map(([k, n]) => `<option value="${k}">${n}</option>`).join('') + Object.entries(a).map(([k, n]) => `<option value="${esc(k)}">${esc(n)}</option>`).join('') + (SYS ? '<option value="sys-langs">Choose computer languages…</option>' : '') + '<option value="+">Add a language…</option>'; s.value = lang(); }
const issueNode = () => cur?.node;
function selectIssue(){ if (!issue || !cur?.node?.isConnected) return; const r = document.createRange(); r.setStart(cur.node, issue.start); r.setEnd(cur.node, issue.start + issue.len); const s = getSelection(); s.removeAllRanges(); s.addRange(r); W.setSaved(r.cloneRange());
  const el = cur.node.parentElement; const rc = r.getBoundingClientRect(), st = $('#wstage').getBoundingClientRect(); if (rc.top < st.top + 60 || rc.bottom > st.bottom - 60) el.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
async function step(){
  const nodes = textNodes(); let i = cur?.node ? nodes.indexOf(cur.node) : 0, off = cur?.node ? cur.off : 0; if (i < 0) { i = 0; off = 0; }
  issue = null;
  for (; i < nodes.length; i++, off = 0) { const n = nodes[i], ign = once.get(n) || new Set(); const hit = issuesIn(n, E).find(x => x.start >= off && !ign.has(x.start + ':' + x.text)); if (hit) { cur = { node: n, off: hit.start }; issue = hit; break; } }
  render(); }
function render(){ const body = pane.querySelector('.sp-body');
  if (!issue) { body.innerHTML = `<p class="sp-done">✓ Spelling and grammar check complete.</p><p class="muted">${changes ? `${changes} change${changes > 1 ? 's' : ''} made. ` : ''}Language: ${esc(langName(lang()))}.</p><button class="btn" data-a="restart">Check again from the top</button>`; cur = null; return; }
  const ctx = cur.node.data, a = Math.max(0, issue.start - 50), b = Math.min(ctx.length, issue.start + issue.len + 50);
  const sug = issue.kind === 'spell' ? E.suggest(issue.text.replace(/’/g, "'")) : issue.fix || [];
  body.innerHTML = `<p class="sp-kind ${issue.kind === 'spell' ? 'sp-red' : 'sp-blue'}">${esc(issue.msg)}</p>
    <p class="sp-ctx">${a ? '…' : ''}${esc(ctx.slice(a, issue.start))}<mark>${esc(issue.text) || '&nbsp;'}</mark>${esc(ctx.slice(issue.start + issue.len, b))}${b < ctx.length ? '…' : ''}</p>
    <div class="sp-sug">${sug.length ? sug.map((s, k) => `<button class="tb${k ? '' : ' on'}" data-s="${esc(s)}">${s === '' ? '(remove)' : s === ' ' ? '(one space)' : esc(s)}</button>`).join('') : '<span class="muted">No suggestions. Type the fix in the document, then press Next.</span>'}</div>
    <div class="sp-acts">${sug.length ? `<button class="btn primary" data-a="change">Change</button><button class="btn" data-a="all">Change all</button>` : ''}<button class="btn" data-a="ignore">Ignore once</button><button class="btn" data-a="ignoreall">Ignore all</button>${issue.kind === 'spell' ? '<button class="btn" data-a="add">Add to dictionary</button>' : ''}<button class="btn" data-a="next">Next ▶</button></div>`;
  selectIssue(); }
function replaceIn(node, start, len, s){ node.data = node.data.slice(0, start) + s + node.data.slice(start + len); }
function change(s, all){ if (!issue || s == null) return; const old = issue.text;
  if (all && issue.kind === 'spell') { const re = new RegExp(`(^|[^\\p{L}\\p{M}'’])(${old.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})(?![\\p{L}\\p{M}])`, 'gu'); let k = 0;
    for (const n of textNodes()) { const d = n.data.replace(re, (m, p) => { k++; return p + s; }); if (d !== n.data) n.data = d; } changes += k; status(`Changed ${k} × "${old}" to "${s}".`); cur = { node: cur.node, off: 0 }; }
  else { replaceIn(cur.node, issue.start, issue.len, s); changes++; cur = { node: cur.node, off: issue.start + s.length }; if (all) ignoreAll.add(issue.kind + ':' + old.toLowerCase()); }
  W.changed(); step(); }
function ignore1(){ if (!issue) return; const s = once.get(cur.node) || new Set(); s.add(issue.start + ':' + issue.text); once.set(cur.node, s); cur = { node: cur.node, off: issue.start }; step(); }
function ignoreA(){ if (!issue) return; ignoreAll.add(issue.kind === 'spell' ? issue.text.replace(/’/g, "'") : issue.kind + ':' + issue.text.toLowerCase()); step(); }
function add(){ if (!issue) return; addWord(issue.text.replace(/’/g, "'")); status(`"${issue.text}" added to your dictionary.`); step(); }
export function close(){ if (pane) pane.hidden = true; document.querySelectorAll('[data-a="spelling"],[data-a="spelling2"]').forEach(b => b.setAttribute('aria-pressed', 'false')); }
export async function open(){
  if (!pane) build(); fillLangs(); pane.hidden = false; if (innerWidth > 760) pane.style.top = Math.round($('#wbar').getBoundingClientRect().bottom + 8) + 'px'; changes = 0; document.querySelectorAll('[data-a="spelling"],[data-a="spelling2"]').forEach(b => b.setAttribute('aria-pressed', 'true'));
  pane.querySelector('.sp-body').innerHTML = '<p class="muted">Checking…</p>';
  try { E = await getEngine(); } catch (e) { pane.querySelector('.sp-body').innerHTML = `<p>${esc(e.message)}</p>`; return; }
  cur = null; await step(); }
export const isOpen = () => !!pane && !pane.hidden;

/* ---------- languages ---------- */
async function addLanguage(){
  const r = await W.modal('Add a spelling language', `<p class="muted">Use any Hunspell dictionary: a pair of files ending in <b>.aff</b> and <b>.dic</b>. Free ones for over 100 languages come with LibreOffice and its extensions (look for the language's "dictionaries" .oxt file, which is a zip with both files inside). They're kept on this device.</p>${W.fld('name', 'Language name', '')}<label class="kf"><span>.aff file</span><input type="file" name="aff" accept=".aff"></label><label class="kf"><span>.dic file</span><input type="file" name="dic" accept=".dic"></label><label class="kf"><span>…or a LibreOffice .oxt dictionary</span><input type="file" name="oxt" accept=".oxt,.zip"></label>`, [['cancel', 'Cancel'], ['ok', 'Add language']], true); if (!r) return;
  const files = { aff: r.form?.querySelector('[name=aff]')?.files[0], dic: r.form?.querySelector('[name=dic]')?.files[0], oxt: r.form?.querySelector('[name=oxt]')?.files[0] };
  let aff, dic, name = r.name.trim();
  try {
    if (files.oxt) { await new Promise((res, rej) => { if (window.JSZip) return res(); const s = document.createElement('script'); s.src = 'lib/jszip.js'; s.onload = res; s.onerror = rej; document.head.append(s); });
      const z = await JSZip.loadAsync(files.oxt), list = Object.keys(z.files), af = list.find(n => /\.aff$/i.test(n)), df = af && list.find(n => n.replace(/\.dic$/i, '') === af.replace(/\.aff$/i, '')) || list.find(n => /\.dic$/i.test(n));
      if (!af || !df) throw new Error('No .aff and .dic files were found inside that file.'); aff = await z.file(af).async('string'); dic = await z.file(df).async('string'); name ||= af.split('/').pop().replace(/\.aff$/i, ''); }
    else if (files.aff && files.dic) { aff = await files.aff.text(); dic = await files.dic.text(); name ||= files.aff.name.replace(/\.aff$/i, ''); }
    else throw new Error('Choose both the .aff and .dic files, or one .oxt file.');
    if (/^SET\s+(ISO8859|KOI8|cp125|microsoft)/im.test(aff)) status('This dictionary uses an older text encoding; if words come out wrong, try a UTF-8 version.', 8000);
    const key = 'u_' + name.replace(/[^\w]+/g, '_').slice(0, 30) + '_' + Date.now().toString(36); await idbPut(key, { aff, dic }); const a = added(); a[key] = name; put('termite.dicts', JSON.stringify(a)); await setLang(key); E = await getEngine(); status(`${name} added and chosen for spell check.`);
    if (isOpen()) { cur = null; step(); }
  } catch (e) { status(e.message || String(e), 8000); } }
async function systemLanguages(){ const S = window.termiteSpell; if (!S) return; const { available = [], current = [] } = await S.languages() || {};
  if (!available.length) { status('Your computer chooses the spelling languages itself (Windows: Settings › Time & language › Language). Termite uses them all.', 9000); return; }
  const r = await W.modal('Computer spelling languages', `<p class="muted">Tick the languages to check. Dictionaries download the first time.</p><div class="sp-langs">${available.map(c => `<label class="k-check"><input type="checkbox" name="l_${esc(c)}" ${current.includes(c) ? 'checked' : ''}> <span>${esc(new Intl.DisplayNames([navigator.language || 'en'], { type: 'language' }).of(c) || c)} (${esc(c)})</span></label>`).join('')}</div>`, [['cancel', 'Cancel'], ['ok', 'Use these']], true); if (!r) return;
  const pick = available.filter(c => r['l_' + c]); if (!pick.length) return; await S.setLanguages(pick); put('termite.syslangs', JSON.stringify(pick)); await setLang('system'); E = await getEngine(); status('Spelling languages: ' + pick.join(', ') + '.'); }
export async function chooseLanguage(){
  const a = added(), opts = [...(SYS ? [['system', 'Your computer\'s languages']] : []), ...Object.entries(BUILT), ...Object.entries(a)];
  const r = await W.modal('Spelling language', W.sel('lang', 'Check spelling in', opts, lang()) + `<p class="muted">Built in: English (US) and English (UK). Add any other language from a free Hunspell dictionary.${SYS ? ' In this desktop app you can also use your computer\'s own spell checker in any language it supports.' : ''}</p>`, [...(Object.keys(a).length ? [['remove', 'Remove added language']] : []), ['add', 'Add a language…'], ...(SYS ? [['sys', 'Computer languages…']] : []), ['cancel', 'Cancel'], ['ok', 'Use']], true); if (!r) return;
  if (r.button === 'add') return addLanguage(); if (r.button === 'sys') return systemLanguages();
  if (r.button === 'remove') { if (!a[r.lang]) { status('Choose an added language first.'); return; } await idbDel(r.lang); delete a[r.lang]; put('termite.dicts', JSON.stringify(a)); if (lang() === r.lang) await setLang(defaultLang()); status('Language removed.'); return; }
  await setLang(r.lang); status('Spelling language: ' + langName(r.lang) + '.'); if (isOpen()) { E = await getEngine(); cur = null; step(); } }
export async function editDictionary(){ const words = [...personal()];
  const r = await W.modal('Your dictionary', `<p class="muted">Words you added. One per line; delete a line to remove a word.</p><label class="kf"><textarea name="w" rows="10">${esc(words.join('\n'))}</textarea></label>`, [['cancel', 'Cancel'], ['ok', 'Save']]); if (!r) return;
  savePersonal(new Set(r.w.split(/\n/).map(s => s.trim()).filter(Boolean))); status('Dictionary saved.'); }

// start: apply the chosen language to the page's own as-you-type underlines, and the computer languages in the desktop app
(async () => { const k = lang(); ed.lang = k === 'system' ? (navigator.language || 'en') : k.replace('_', '-'); if (SYS) { try { const l = JSON.parse(get('termite.syslangs', 'null')); if (l?.length) await window.termiteSpell.setLanguages(l); } catch (e) {} } })();
document.addEventListener('keydown', e => { if (e.key === 'F7' && !e.ctrlKey && !e.altKey && !$('#wstage').classList.contains('hide')) { e.preventDefault(); isOpen() ? close() : open(); } });
