// Member letters: browse a set of mail-merged letters by group (e.g. parish), tap a name, and send
// that person's own one-page letter by WhatsApp, email, or both.
// The letters come from a "letters pack": a .zip holding index.json plus one PDF per group, one page
// per person in index order. Import it once (it stays on this device), or ship it beside this file
// in letters/ (the Claude page does this). No member data is kept in this repository.
const T = window.termite;
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const android = !!window.TermiteAndroid, inClaude = !!window.claude;
const BASE = new URL('./letters/', import.meta.url);
const KEY = 'termite.letters.v1';
const toB64 = async blob => { const u8 = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
let book = {}; try { book = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) {}
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(book)); } catch (e) {} };

let data = null, pdfLib = null;
const parishCache = {};
const loadLib = () => pdfLib ||= new Promise((res, rej) => { if (window.PDFLib) return res(window.PDFLib); const s = document.createElement('script'); s.src = 'lib/pdf-lib.js'; s.onload = () => res(window.PDFLib); s.onerror = () => rej(new Error('Could not load the PDF tools')); document.head.append(s); });
const idb = (mode, fn) => new Promise((res, rej) => { const o = indexedDB.open('termite-letters', 1); o.onupgradeneeded = () => o.result.createObjectStore('kv');
  o.onerror = () => rej(o.error); o.onsuccess = () => { const tx = o.result.transaction('kv', mode), st = tx.objectStore('kv'), r = fn(st); tx.oncomplete = () => res(r && r.result); tx.onerror = () => rej(tx.error); }; });
const packGet = () => idb('readonly', st => st.get('pack')).catch(() => null);
const packPut = blob => idb('readwrite', st => st.put(blob, 'pack'));
const loadZip = () => new Promise((res, rej) => { if (window.JSZip) return res(window.JSZip); const s = document.createElement('script'); s.src = 'lib/jszip.js'; s.onload = () => res(window.JSZip); s.onerror = () => rej(new Error('Could not load the zip tools')); document.head.append(s); });
async function openPack(blob){
  const zip = await (await loadZip()).loadAsync(blob);
  const idx = Object.values(zip.files).find(f => /(^|\/)index\.json$/i.test(f.name));
  if (!idx) throw new Error('That zip is not a letters pack (no index.json inside).');
  const dir = idx.name.replace(/index\.json$/i, ''), d = JSON.parse(await idx.async('string'));
  for (const p of d.parishes) { const f = zip.file(dir + p.file); if (!f) throw new Error('The pack is missing ' + p.file); parishCache[p.file] = f.async('arraybuffer'); }
  return d;
}
async function loadData(){
  if (data) return data;
  try { const r = await fetch(new URL('index.json', BASE)); if (r.ok) return data = await r.json(); } catch (e) {}
  const pack = await packGet(); if (pack) return data = await openPack(pack);
  return null;
}
const loadParish = f => parishCache[f] ||= fetch(new URL(f, BASE)).then(r => { if (!r.ok) throw new Error('Could not load ' + f); return r.arrayBuffer(); });
function showImport(){
  view = { at: 'import' }; back.hidden = true; q.hidden = true; head.textContent = 'Member letters';
  body.innerHTML = `<div class="lt-card"><p class="lt-help" style="margin-top:4px">Import your letters pack (a .zip with index.json and one PDF per parish). Termite keeps it on this device, so you only do this once.</p>
    <button class="btn primary" id="lt-imp" style="width:100%;min-height:46px;margin-top:12px">Import letters pack (.zip)</button><p class="lt-help" id="lt-help"></p></div>`;
  body.querySelector('#lt-imp').onclick = () => { const i = document.createElement('input'); i.type = 'file'; i.accept = '.zip,application/zip';
    i.onchange = async () => { const f = i.files[0]; if (!f) return; const h = body.querySelector('#lt-help'); h.textContent = 'Opening the pack…';
      try { data = await openPack(f); await packPut(f).catch(() => {}); showParishes(); } catch (e) { data = null; h.textContent = e.message || String(e); } };
    i.click(); };
}

/* ---------- styles ---------- */
document.head.insertAdjacentHTML('beforeend', `<style>
#dlg-letters{width:min(560px,96vw);max-width:none;height:min(760px,92vh);padding:0;display:none;flex-direction:column}
#dlg-letters[open]{display:flex}
#dlg-letters .lt-head{display:flex;align-items:center;gap:8px;padding:14px 16px 10px;border-bottom:1px solid var(--line)}
#dlg-letters .lt-head h2{margin:0;font-size:20px;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#dlg-letters .lt-search{margin:10px 16px 4px;height:40px;border:1px solid var(--line);border-radius:8px;background:var(--desk);padding:0 12px;width:auto}
#dlg-letters .lt-body{flex:1;overflow-y:auto;padding:6px 10px 16px}
#dlg-letters .lt-item{display:flex;align-items:center;gap:10px;width:100%;text-align:left;background:none;border:0;border-bottom:1px solid var(--line);padding:12px 8px;min-height:52px}
#dlg-letters .lt-item:hover{background:var(--amber-soft)}
#dlg-letters .lt-item b{font-weight:600}
#dlg-letters .lt-item small{display:block;color:var(--muted);font-size:12px;margin-top:2px}
#dlg-letters .lt-item .n{margin-left:auto;color:var(--muted);font-variant-numeric:tabular-nums;flex:none}
#dlg-letters .lt-item .sent{margin-left:auto;font-size:12px;color:var(--amber);flex:none}
#dlg-letters .lt-card{padding:6px 8px}
#dlg-letters .lt-card .who{font-size:18px;font-weight:600;margin:4px 0 2px}
#dlg-letters .lt-card .addr{color:var(--muted);margin:0 0 14px;line-height:1.4}
#dlg-letters .lt-card label{display:block;margin:12px 0 4px;color:var(--muted);font-size:13px}
#dlg-letters .lt-card input{display:block;width:100%;height:42px;border:1px solid var(--line);border-radius:8px;background:var(--desk);padding:0 10px;font-size:16px}
#dlg-letters .lt-row{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}
#dlg-letters .lt-row .btn{flex:1;min-height:44px;font-weight:600}
#dlg-letters .lt-help{color:var(--muted);line-height:1.5;margin:14px 0 0;min-height:1.5em}
#dlg-letters .lt-steps{margin:10px 0 0;padding:10px 12px;border:1px solid var(--line);border-radius:8px;background:var(--desk)}
#dlg-letters .lt-steps .btn{width:100%;margin-top:8px;min-height:44px}
#dlg-letters .lt-steps a.btn{display:flex;align-items:center;justify-content:center;text-decoration:none}
</style>`);

/* ---------- dialog ---------- */
const dlg = document.createElement('dialog'); dlg.id = 'dlg-letters'; dlg.setAttribute('aria-labelledby', 'lt-h');
dlg.innerHTML = `<div class="lt-head"><button class="tb" id="lt-back" aria-label="Back" hidden><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg></button><h2 id="lt-h">Member letters</h2><button class="tb" id="lt-close" aria-label="Close"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg></button></div>
<input class="lt-search" id="lt-q" type="search" placeholder="Search a name" aria-label="Search a name" hidden>
<div class="lt-body" id="lt-body"></div>`;
document.body.append(dlg);
const body = dlg.querySelector('#lt-body'), q = dlg.querySelector('#lt-q'), back = dlg.querySelector('#lt-back'), head = dlg.querySelector('#lt-h');
let view = { at: 'parishes' };
dlg.querySelector('#lt-close').onclick = () => dlg.close();
back.onclick = () => { if (view.at === 'member') showParish(view.p); else { q.value = ''; showParishes(); } };
q.oninput = () => { if (view.at === 'parishes' || view.at === 'search') q.value.trim() ? showSearch(q.value) : showParishes(); else showParish(view.p); };

const keyOf = (p, i) => `${p}:${i}`;
const label = m => `${m.last}, ${m.first}`;
function memberRow(p, i){ const m = data.parishes[p].members[i], rec = book[keyOf(data.parishes[p].file, i)] || {};
  const sent = [rec.wa && 'WhatsApp', rec.mail && 'Email'].filter(Boolean).join(' + ');
  return `<button class="lt-item" data-p="${p}" data-i="${i}"><span><b>${esc(label(m))}</b><small>${esc(m.addr)}</small></span>${sent ? `<span class="sent">✓ ${sent}</span>` : ''}</button>`; }
function wireRows(){ body.querySelectorAll('.lt-item[data-i]').forEach(b => b.onclick = () => showMember(+b.dataset.p, +b.dataset.i)); }

function showParishes(){
  view = { at: 'parishes' }; back.hidden = true; q.hidden = false; head.textContent = 'Member letters';
  body.innerHTML = data.parishes.map((p, k) => `<button class="lt-item" data-k="${k}"><span><b>${esc(p.name)}</b></span><span class="n">${p.members.length}</span></button>`).join('');
  body.querySelectorAll('.lt-item[data-k]').forEach(b => b.onclick = () => { q.value = ''; showParish(+b.dataset.k); });
}
function showSearch(s){
  view = { at: 'search' }; back.hidden = false; head.textContent = 'Search';
  const t = s.trim().toLowerCase(), hits = [];
  data.parishes.forEach((p, k) => p.members.forEach((m, i) => { if (`${m.first} ${m.last} ${m.last} ${m.first}`.toLowerCase().includes(t)) hits.push([k, i]); }));
  body.innerHTML = hits.length ? hits.slice(0, 200).map(([k, i]) => memberRow(k, i)).join('') : '<p class="lt-help">No member by that name.</p>';
  wireRows();
}
function showParish(k){
  view = { at: 'parish', p: k }; back.hidden = false; q.hidden = false; head.textContent = data.parishes[k].name;
  const t = q.value.trim().toLowerCase();
  body.innerHTML = data.parishes[k].members.map((m, i) => (!t || `${m.first} ${m.last}`.toLowerCase().includes(t)) ? memberRow(k, i) : '').join('');
  wireRows(); body.scrollTop = 0;
}

/* ---------- one member ---------- */
function waNumber(s){ let d = String(s || '').replace(/[^\d+]/g, ''); if (!d) return '';
  if (d.startsWith('+')) d = d.slice(1); else if (d.startsWith('00')) d = d.slice(2);
  if (d.length === 7) d = '1246' + d; else if (d.length === 10 && d.startsWith('246')) d = '1' + d;
  return d.length >= 8 ? d : ''; }
const okEmail = s => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(s || '').trim());

async function letterBlob(k, i){
  const p = data.parishes[k], m = p.members[i];
  const [{ PDFDocument }, buf] = await Promise.all([loadLib(), loadParish(p.file)]);
  const src = await PDFDocument.load(buf), out = await PDFDocument.create();
  const [pg] = await out.copyPages(src, [i]); out.addPage(pg);
  out.setTitle(`${data.filePrefix || 'Letter'} - ${m.first} ${m.last}`);
  const filename = `${data.filePrefix || 'Letter'} - ${m.first} ${m.last}.pdf`.replace(/[\\/:*?"<>|]/g, '');
  return { blob: new Blob([await out.save()], { type: 'application/pdf' }), filename };
}

function showMember(k, i){
  view = { at: 'member', p: k, i }; back.hidden = false; q.hidden = true;
  const p = data.parishes[k], m = p.members[i], key = keyOf(p.file, i), rec = book[key] ||= {};
  head.textContent = `${m.first} ${m.last}`;
  body.innerHTML = `<div class="lt-card">
    <p class="who">${esc(m.first)} ${esc(m.last)}</p><p class="addr">${esc(m.addr)}<br>${esc(p.name)}</p>
    <button class="btn" id="lt-view" style="width:100%;min-height:42px">View letter</button>
    <label for="lt-wa">WhatsApp number</label><input id="lt-wa" type="tel" inputmode="tel" autocomplete="off" placeholder="e.g. 246 555 1234" value="${esc(rec.phone || '')}">
    <label for="lt-mail">Email address</label><input id="lt-mail" type="email" inputmode="email" autocomplete="off" placeholder="name@example.com" value="${esc(rec.email || '')}">
    <label for="lt-note">Note to send with the letter (you can edit it)</label><textarea id="lt-note" rows="4" style="display:block;width:100%;border:1px solid var(--line);border-radius:8px;background:var(--desk);padding:8px 10px;font-size:15px;line-height:1.4;resize:vertical"></textarea>
    <div style="display:flex;gap:8px;margin-top:6px"><button class="btn" id="lt-tpl" type="button" style="flex:1">Use this note for everyone</button><button class="btn" id="lt-reset" type="button">Reset</button></div>
    <div class="lt-row"><button class="btn primary" id="lt-swa">WhatsApp</button><button class="btn primary" id="lt-smail">Email</button><button class="btn primary" id="lt-both">Both</button></div>
    <div id="lt-steps"></div><p class="lt-help" id="lt-help"></p></div>`;
  const help = t => { body.querySelector('#lt-help').textContent = t; };
  const steps = body.querySelector('#lt-steps');
  const remember = () => { rec.phone = body.querySelector('#lt-wa').value.trim(); rec.email = body.querySelector('#lt-mail').value.trim(); keep(); };
  const DEFAULT_NOTE = data.note || 'Good day {first}, please find attached your letter.';
  const fill = t => t.replace(/\{first\}/g, m.first).replace(/\{last\}/g, m.last);
  const noteEl = body.querySelector('#lt-note');
  noteEl.value = rec.note || fill(book._template || DEFAULT_NOTE);
  noteEl.onchange = () => { rec.note = noteEl.value; keep(); };
  body.querySelector('#lt-tpl').onclick = () => { book._template = noteEl.value.split(m.first).join('{first}').split(m.last).join('{last}'); delete rec.note; keep(); help('Saved. Every member\'s note will start from this wording, with their own name.'); };
  body.querySelector('#lt-reset').onclick = () => { delete rec.note; delete book._template; keep(); noteEl.value = fill(DEFAULT_NOTE); help('Note reset to the original wording.'); };
  const greeting = () => noteEl.value.trim();
  const subject = data.subject || 'Your letter';
  const mailBody = () => greeting() + (data.signoff ? '\n\n' + data.signoff : '');

  body.querySelector('#lt-view').onclick = async () => { try { const { blob, filename } = await letterBlob(k, i); dlg.close(); T.setMode('pdf'); await T.openPdfData(new Uint8Array(await blob.arrayBuffer()), filename); } catch (e) { help('Couldn\'t open the letter: ' + (e.message || e)); } };

  async function sendFile(pkg, text){   // hand the letter to one app (Android) or the share menu
    const { blob, filename } = await letterBlob(k, i), file = new File([blob], filename, { type: 'application/pdf' });
    if (android && window.TermiteAndroid.shareTo) { let r = TermiteAndroid.shareTo(await toB64(blob), filename, 'application/pdf', pkg);
      if (r === 'missing' && pkg === 'com.whatsapp') r = TermiteAndroid.shareTo(await toB64(blob), filename, 'application/pdf', 'com.whatsapp.w4b');
      if (r === 'missing') TermiteAndroid.share(await toB64(blob), filename, 'application/pdf'); return 'app'; }
    if (android) { TermiteAndroid.share(await toB64(blob), filename, 'application/pdf'); return 'app'; }
    if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: filename, text }); return 'menu'; } catch (e) { if (e.name === 'AbortError') return 'cancel'; } }
    return (await T.save(blob, filename)) ? 'saved' : 'fail';
  }
  const copy = async s => { try { await navigator.clipboard.writeText(s); return true; } catch (e) { return false; } };

  async function whatsapp(then){
    remember(); const n = waNumber(rec.phone);
    if (!n) { help('Type the member\'s WhatsApp number first (a Barbados number like 246 555 1234 is fine).'); body.querySelector('#lt-wa').focus(); return; }
    const fname = `${data.filePrefix || 'Letter'} - ${m.first} ${m.last}.pdf`.replace(/[\\/:*?"<>|]/g, '');
    const waLink = () => `https://wa.me/${n}?text=${encodeURIComponent(greeting())}`;
    const setLink = () => { const a = steps.querySelector('#lt-wa1'); if (a) a.href = waLink(); };
    noteEl.oninput = setLink;
    if (android && window.TermiteAndroid.shareToChat) {   // Termite phone app: one tap, letter and note go straight into this person's chat
      steps.innerHTML = `<div class="lt-steps"><b>WhatsApp to +${esc(n)}</b><button class="btn primary" id="lt-wa2">Send ${esc(m.first)}'s letter</button>${then ? '<button class="btn" id="lt-next">Now send the email</button>' : ''}</div>`;
      help('WhatsApp opens on this person\'s chat with the letter and your note attached. Just press send.');
      steps.querySelector('#lt-wa2').onclick = async () => { help('Preparing the letter…');
        try { const { blob } = await letterBlob(k, i), b64 = await toB64(blob);
          let r = TermiteAndroid.shareToChat(b64, fname, 'application/pdf', 'com.whatsapp', n, greeting());
          if (r === 'missing') r = TermiteAndroid.shareToChat(b64, fname, 'application/pdf', 'com.whatsapp.w4b', n, greeting());
          if (r === 'missing') { TermiteAndroid.share(b64, fname, 'application/pdf'); help('WhatsApp isn\'t installed, so the share menu opened instead.'); return; }
          if (r !== 'ok') { help('Couldn\'t open WhatsApp: ' + r.replace(/^error:/, '')); return; }
          rec.wa = new Date().toISOString(); keep(); help(`Sent to WhatsApp for +${n}. Press send there.`);
        } catch (e) { help('Couldn\'t prepare the letter: ' + (e.message || e)); } };
    } else if (android) {   // older Termite phone app: the letter goes into WhatsApp, you pick the chat
      steps.innerHTML = `<div class="lt-steps"><b>WhatsApp to +${esc(n)}</b>
        <a class="btn" id="lt-wa1" target="_blank" rel="noopener">1. Open the chat and send the note</a>
        <button class="btn primary" id="lt-wa2">2. Attach ${esc(m.first)}'s letter</button>${then ? '<button class="btn" id="lt-next">3. Now send the email</button>' : ''}</div>`;
      setLink();
      help('Step 1 opens a chat with this number. Come back to Termite, then step 2 sends the letter: pick the same chat (it will be at the top of the list).');
      steps.querySelector('#lt-wa2').onclick = async () => { help('Preparing the letter…');
        try { const r = await sendFile('com.whatsapp', greeting()); if (r === 'cancel') { help('Sending cancelled.'); return; }
          help(`Pick the chat with +${n} in WhatsApp and send.`); rec.wa = new Date().toISOString(); keep(); } catch (e) { help('Couldn\'t prepare the letter: ' + (e.message || e)); } };
    } else {         // inside Claude or a browser: save the letter first, then attach it in the chat
      steps.innerHTML = `<div class="lt-steps"><b>WhatsApp to +${esc(n)}</b>
        <button class="btn primary" id="lt-wa2">1. Save ${esc(m.first)}'s letter to Downloads</button>
        <a class="btn" id="lt-wa1" target="_blank" rel="noopener">2. Open the chat with the note</a>${then ? '<button class="btn" id="lt-next">3. Now send the email</button>' : ''}
        <p class="lt-help" style="margin-top:10px">3. In the chat, tap 📎 (the paperclip) › <b>Document</b> › Downloads, pick <b>${esc(fname)}</b> and send.</p></div>`;
      help('WhatsApp can\'t receive a file straight from this view, so the letter is saved first and you attach it in the chat.');
      const probe = new File([new Uint8Array([37])], 'x.pdf', { type: 'application/pdf' });
      if (navigator.canShare?.({ files: [probe] })) {   // e.g. Chrome on Android: one tap hands the PDF to WhatsApp
        steps.querySelector('b').insertAdjacentHTML('afterend', `<button class="btn primary" id="lt-wa3">Send ${esc(m.first)}'s letter to WhatsApp</button><p class="lt-help" style="margin:8px 0 0">Pick WhatsApp, then the chat with +${esc(n)}. If it doesn't work, use the steps below.</p>`);
        help('');
        steps.querySelector('#lt-wa3').onclick = async () => {
          try { const { blob } = await letterBlob(k, i), file = new File([blob], fname, { type: 'application/pdf' });
            await navigator.share({ files: [file], text: greeting() }); rec.wa = new Date().toISOString(); keep(); help('Sent to the share menu.'); }
          catch (e) { help(e.name === 'AbortError' ? 'Sending cancelled.' : 'This view won\'t pass the file on (' + (e.name || e.message) + '). Use steps 1 to 3 below.'); } };
      }
      setLink(); steps.querySelector('#lt-wa1').addEventListener('click', () => { rec.wa = new Date().toISOString(); keep(); });
      steps.querySelector('#lt-wa2').onclick = async () => { help('Preparing the letter…');
        try { const { blob } = await letterBlob(k, i); if (await T.save(blob, fname)) { steps.querySelector('#lt-wa2').textContent = '✓ Saved ' + fname; help('Saved. Now tap step 2 to open the chat.'); } else help('The letter wasn\'t saved.'); }
        catch (e) { help('Couldn\'t prepare the letter: ' + (e.message || e)); } };
    }
    if (then) steps.querySelector('#lt-next').onclick = () => email(false);
  }
  async function email(){
    remember(); const to = rec.email;
    if (!okEmail(to)) { help('Type a valid email address first.'); body.querySelector('#lt-mail').focus(); return; }
    help('Preparing the letter…');
    if (android && window.TermiteAndroid.email) {   // Termite phone app: address, subject, note and letter all filled in
      try { const { blob, filename } = await letterBlob(k, i), r = TermiteAndroid.email(await toB64(blob), filename, 'application/pdf', to, subject, mailBody());
        if (r !== 'ok') { help('Couldn\'t open email: ' + r.replace(/^error:/, '')); return; }
        rec.mail = new Date().toISOString(); keep(); help(`Pick your email app. Everything is filled in for ${to}; just press send.`);
      } catch (e) { help('Couldn\'t prepare the letter: ' + (e.message || e)); }
      return;
    }
    try {
      const copied = await copy(to), r = await sendFile('com.google.android.gm', mailBody());
      if (r === 'cancel') { help('Sending cancelled.'); return; }
      if (r === 'saved' || r === 'fail') {
        steps.innerHTML = `<div class="lt-steps"><b>Email to ${esc(to)}</b><a class="btn primary" href="mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(mailBody())}">Open the email</a></div>`;
        help(r === 'saved' ? 'The letter is saved to Downloads. Open the email, then attach the saved letter before you send.' : 'Couldn\'t save the letter here. Open Termite from its own page or app to attach files.');
      } else help(`The letter is attached. Put ${to} in the "To" box${copied ? ' (it\'s copied, so just paste it)' : ''}. Subject: "${subject}".`);
      if (r !== 'fail') { rec.mail = new Date().toISOString(); keep(); }
    } catch (e) { help('Couldn\'t prepare the letter: ' + (e.message || e)); }
  }
  body.querySelector('#lt-swa').onclick = () => whatsapp(false);
  body.querySelector('#lt-smail').onclick = () => email();
  body.querySelector('#lt-both').onclick = () => { remember(); if (!okEmail(rec.email)) { help('For Both, type the WhatsApp number and the email address.'); body.querySelector('#lt-mail').focus(); return; } whatsapp(true); };
  body.querySelector('#lt-wa').onchange = remember; body.querySelector('#lt-mail').onchange = remember;
}

export async function open(){
  try { T.status('Loading the member letters…', 0); await loadData(); $('#status').classList.add('hide'); }
  catch (e) { T.status('Couldn\'t load the member letters: ' + (e.message || e), 8000); return; }
  q.value = ''; if (data) showParishes(); else showImport(); dlg.showModal();
}

/* ---------- toolbar button ---------- */
const btn = document.createElement('button'); btn.className = 'tb'; btn.id = 'b-letters'; btn.title = 'Member letters: send each person their own letter by WhatsApp or email';
btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg><span class="lbl">Letters</span>';
btn.onclick = open;
$('#b-share')?.after(btn);
const wbtn = btn.cloneNode(true); wbtn.id = 'w-letters'; wbtn.onclick = open; $('#w-share')?.after(wbtn);
if (location.hash === '#letters') open();
