// Live co-authoring for Word documents.
// People who have the invite code meet on a message relay (MQTT over secure WebSocket). Everything is encrypted
// with AES-256-GCM using a key that is only in the code, so the relay sees scrambled data. A team can run its own
// relay and put its address in the settings.
//
// How edits stay in step: the document is a list of blocks (paragraphs, headings, lists, tables). The relay delivers
// messages to everyone in the same order, and each person applies them in that order with a three-way merge,
// so all copies end up the same even when two people type in one paragraph.
const T = window.termite;
export const DEFAULT_RELAY = 'wss://broker.emqx.io:8084/mqtt';
const enc = new TextEncoder(), dec = new TextDecoder();
const uid = () => [...crypto.getRandomValues(new Uint8Array(6))].map(b => b.toString(16).padStart(2, '0')).join('');
const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

/* ---------- merging ---------- */
const tokens = s => s.match(/<[^>]*>|&[#\w]+;|\s+|[\p{L}\p{N}]+|[^]/gu) || [];
/** Changes that turn a into b, as [start, end, replacement] over a's tokens. */
function changes(a, b){
  let s = 0; while (s < a.length && s < b.length && a[s] === b[s]) s++;
  let e = 0; while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
  const x = a.slice(s, a.length - e), y = b.slice(s, b.length - e);
  if (!x.length && !y.length) return [];
  if (x.length * y.length > 4e6) return [[s, a.length - e, y]];
  const n = x.length, m = y.length, L = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = x[i] === y[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = []; let i = 0, j = 0, cur = null;
  while (i < n || j < m) { if (i < n && j < m && x[i] === y[j]) { if (cur) out.push(cur); cur = null; i++; j++; } else { cur ||= [s + i, s + i, []]; if (j >= m || (i < n && L[i + 1][j] >= L[i][j + 1])) { i++; cur[1] = s + i; } else cur[2].push(y[j++]); } }
  if (cur) out.push(cur); return out;
}
/** Apply both sets of changes made to `base`. Where they overlap, both insertions are kept. */
export function merge3(base, ours, theirs){
  if (ours === base) return theirs; if (theirs === base || theirs === ours) return ours;
  const B = tokens(base), A = changes(B, tokens(ours)), C = changes(B, tokens(theirs));
  const all = [...A.map(h => [...h, 0]), ...C.map(h => [...h, 1])].sort((p, q) => p[0] - q[0] || p[3] - q[3]);
  const out = []; let at = 0, lastEnd = -1, lastText = '';
  for (const [s, e, rep] of all) {
    if (s < at) { if (rep.join('') !== lastText) out.push(...rep.filter(t => t[0] !== '<')); at = Math.max(at, e); continue; }
    out.push(...B.slice(at, s), ...rep); at = e; lastEnd = e; lastText = rep.join('');
  }
  out.push(...B.slice(at)); return out.join('');
}
/** The shared document: ordered blocks. Every participant applies the same messages in the same order. */
export function applyOp(doc, op){
  const i = doc.findIndex(b => b.id === op.id);
  if (op.t === 'ins') { if (i >= 0) return; const k = op.after ? doc.findIndex(b => b.id === op.after) : -1; doc.splice(op.after && k < 0 ? doc.length : k + 1, 0, { id: op.id, html: op.html }); }
  else if (op.t === 'del') { if (i >= 0) doc.splice(i, 1); }
  else if (op.t === 'edit') { if (i >= 0) doc[i].html = merge3(op.base, doc[i].html, op.html); }
}

/* ---------- a tiny MQTT 3.1.1 client ---------- */
export function mqtt(url, topic, onData, onState){
  let ws, ping, closed = false, buf = new Uint8Array(0), tries = 0;
  const str = s => { const u = enc.encode(s); return [u.length >> 8, u.length & 255, ...u]; };
  const packet = (head, body) => { const len = []; let n = body.length; do { let d = n % 128; n = Math.floor(n / 128); len.push(n ? d | 128 : d); } while (n); const o = new Uint8Array(1 + len.length + body.length); o[0] = head; o.set(len, 1); o.set(body, 1 + len.length); return o; };
  function connect(){
    ws = new WebSocket(url, 'mqtt'); ws.binaryType = 'arraybuffer';
    ws.onopen = () => ws.send(packet(0x10, new Uint8Array([...str('MQTT'), 4, 2, 0, 60, ...str('termite-' + uid())])));
    ws.onmessage = e => { const u = new Uint8Array(e.data), n = new Uint8Array(buf.length + u.length); n.set(buf); n.set(u, buf.length); buf = n; read(); };
    ws.onclose = () => { clearInterval(ping); buf = new Uint8Array(0); if (closed) return; onState('lost'); if (tries++ < 20) setTimeout(connect, Math.min(15000, 1000 * tries)); else onState('dead'); };
    ws.onerror = () => {};
  }
  function read(){
    for (;;) {
      let len = 0, mul = 1, i = 1; if (buf.length < 2) return;
      for (;;) { if (i >= buf.length) return; const d = buf[i++]; len += (d & 127) * mul; mul *= 128; if (!(d & 128)) break; }
      if (buf.length < i + len) return; const type = buf[0] >> 4, body = buf.slice(i, i + len); buf = buf.slice(i + len);
      if (type === 2) { if (body[1] !== 0) { onState('refused'); continue; } ws.send(packet(0x82, new Uint8Array([0, 1, ...str(topic), 0]))); ping = setInterval(() => ws.readyState === 1 && ws.send(new Uint8Array([0xc0, 0])), 30000); }
      else if (type === 9) { tries = 0; onState('ready'); }
      else if (type === 3) { const tl = (body[0] << 8) | body[1]; onData(body.slice(2 + tl)); }
    }
  }
  connect();
  return {
    send(data){ if (ws.readyState !== 1) return false; const head = enc.encode(topic), body = new Uint8Array(2 + head.length + data.length); body[0] = head.length >> 8; body[1] = head.length & 255; body.set(head, 2); body.set(data, 2 + head.length); ws.send(packet(0x30, body)); return true; },
    close(){ closed = true; clearInterval(ping); try { ws.send(new Uint8Array([0xe0, 0])); ws.close(); } catch (e) {} },
  };
}

/* ---------- invite codes ---------- */
export const makeCode = relay => 'TERMITE-LIVE-' + b64(enc.encode(JSON.stringify({ r: relay === DEFAULT_RELAY ? undefined : relay, k: b64(crypto.getRandomValues(new Uint8Array(32))), t: uid() + uid() })));
export function readCode(s){ const m = /TERMITE-LIVE-([A-Za-z0-9_-]+)/.exec(String(s).replace(/\s+/g, '')); if (!m) return null; try { const o = JSON.parse(dec.decode(unb64(m[1]))); const relay = o.r || DEFAULT_RELAY; if (!/^wss?:\/\//.test(relay) || !o.k || !/^\w{6,64}$/.test(o.t)) return null; return { relay, key: o.k, topic: 'termite/co/' + o.t }; } catch (e) { return null; } }

/* ---------- session ---------- */
let S = null;
const editor = () => document.getElementById('doc');
const SAFE = /^(P|H[1-6]|UL|OL|TABLE|BLOCKQUOTE|PRE|HR|DIV|FIGURE|IMG|BR|SPAN|A|B|I|U|S|EM|STRONG|SUB|SUP|FONT|MARK|SMALL|BIG|INS|DEL|STRIKE|CODE|LABEL|ABBR|CITE|Q|KBD|TIME|LI|TR|TD|TH|TBODY|THEAD|TFOOT|COLGROUP|COL|CAPTION)$/;
/** Others' content is rebuilt from a list of harmless tags and attributes before it touches the page. */
export function safeHtml(html){
  const t = document.createElement('template'); t.innerHTML = html;
  for (const el of [...t.content.querySelectorAll('*')]) {
    if (!SAFE.test(el.tagName)) { el.remove(); continue; }
    for (const a of [...el.attributes]) { const n = a.name.toLowerCase(), v = a.value.trim();
      const ok = n === 'class' || n === 'alt' || n === 'title' || n === 'dir' || n === 'lang' || n === 'id' || n.startsWith('data-') || n === 'width' || n === 'height' || n === 'colspan' || n === 'rowspan' || n === 'color' || n === 'face' || n === 'size' || n === 'type' || n === 'start'
        || (n === 'style' && !/url\s*\(|expression|@import/i.test(v)) || (n === 'href' && /^(https?:|mailto:|tel:|#)/i.test(v)) || (n === 'src' && /^data:image\/(png|jpe?g|gif|webp);base64,/i.test(v));
      if (!ok) el.removeAttribute(a.name); }
  }
  return t.innerHTML;
}
const ids = new WeakMap();
/** The page as blocks, giving each one a lasting id. */
function local(){
  const ed = editor(), out = [], used = new Set();
  for (const n of [...ed.childNodes]) { if (n.nodeType === 3) { if (!n.data.trim()) continue; const p = document.createElement('p'); n.replaceWith(p); p.append(n); } }
  for (const el of ed.children) { let id = ids.get(el); if (!id || used.has(id)) { id = uid(); ids.set(el, id); } used.add(id); out.push({ id, html: el.outerHTML, el }); }
  return out;
}
const caretIn = el => { const s = getSelection(); if (!s.rangeCount || !el.contains(s.anchorNode)) return null; const r = document.createRange(); r.selectNodeContents(el); r.setEnd(s.anchorNode, s.anchorOffset); return r.toString().length; };
function putCaret(el, off){ const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n, left = off, last = null; while ((n = w.nextNode())) { if (left <= n.length) { getSelection().collapse(n, left); return; } left -= n.length; last = n; } if (last) getSelection().collapse(last, last.length); else getSelection().collapse(el, 0); }
const elem = html => { const t = document.createElement('template'); t.innerHTML = safeHtml(html); return t.content.firstElementChild; };

/** Bring the page into line with the shared document, keeping anything typed here but not yet sent. */
function render(){
  const ed = editor(), mine = local(), byId = new Map(mine.map(b => [b.id, b]));
  const shared = new Map(S.shared.map(b => [b.id, b]));
  // blocks someone else deleted (unless they are new here and not yet sent)
  for (const b of mine) if (!shared.has(b.id) && S.sent.has(b.id)) { b.el.remove(); byId.delete(b.id); }
  let prev = null;
  for (const s of S.shared) {
    let b = byId.get(s.id), base = S.sent.get(s.id);
    if (!b) { if (base !== undefined) continue; /* deleted here, waiting to be sent */ const el = elem(s.html); if (!el) continue; ids.set(el, s.id); if (prev) prev.after(el); else ed.prepend(el); S.sent.set(s.id, s.html); prev = el; continue; }
    if (base !== s.html) {
      const merged = base === undefined ? s.html : merge3(base, b.html, s.html);
      if (merged !== b.html) { const caret = caretIn(b.el), el = elem(merged); if (el) { ids.set(el, s.id); b.el.replaceWith(el); b.el = el; if (caret != null) putCaret(el, caret + (caret > 0 ? Math.max(0, shift(b.html, merged, caret)) : 0)); } }
      S.sent.set(s.id, s.html);
    }
    prev = b.el;
  }
  for (const id of [...S.sent.keys()]) if (!shared.has(id)) S.sent.delete(id);
  ed.classList.toggle('blank', !ed.textContent.trim() && !ed.querySelector('img,table'));
}
/** How far text before the caret moved because of someone else's change. */
function shift(before, after, caret){ const t = h => { const d = document.createElement('div'); d.innerHTML = safeHtml(h); return d.textContent; }; const a = t(before), b = t(after); let s = 0; while (s < a.length && a[s] === b[s]) s++; return s < caret ? b.length - a.length : 0; }

async function post(msg){
  const s = S; if (!s) return; const json = enc.encode(JSON.stringify({ ...msg, from: s.me })), iv = crypto.getRandomValues(new Uint8Array(12));
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, s.key, json)), id = crypto.getRandomValues(new Uint8Array(8)), CHUNK = 48000, total = Math.max(1, Math.ceil(body.length / CHUNK));
  if (total > 400) { T.status('That change is too large to share (probably a very big picture).', 8000); return; }
  for (let i = 0; i < total; i++) { const part = body.subarray(i * CHUNK, (i + 1) * CHUNK), out = new Uint8Array(24 + part.length); out.set(id); out.set(iv, 8); out[20] = i >> 8; out[21] = i & 255; out[22] = total >> 8; out[23] = total & 255; out.set(part, 24); s.link.send(out); }
}
async function receive(data){
  if (data.length < 24) return; const id = b64(data.subarray(0, 8)), iv = data.slice(8, 20), i = (data[20] << 8) | data[21], total = (data[22] << 8) | data[23];
  if (!total || total > 400 || i >= total || S.parts.size > 100) return;
  let p = S.parts.get(id); if (!p) S.parts.set(id, p = { got: 0, list: [] }); if (!p.list[i]) { p.list[i] = data.slice(24); p.got++; } if (p.got < total) return; S.parts.delete(id);
  const all = new Uint8Array(p.list.reduce((n, x) => n + x.length, 0)); let at = 0; for (const x of p.list) { all.set(x, at); at += x.length; }
  // decrypt in arrival order, so everyone applies messages in the relay's order
  S.queue = S.queue.then(async () => { if (!S) return; let msg; try { msg = JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, S.key, all))); } catch (e) { return; } handle(msg); }).catch(e => console.warn(e));
}
function handle(m){
  const mine = m.from === S.me;
  if (m.name && !mine) S.people.set(m.from, { name: String(m.name).slice(0, 40), at: Date.now() });
  if (m.t === 'hello') {
    if (mine) { S.helloSeen = true; S.waiting = []; }
    else { if (S.synced && S.leader()) post({ t: 'snapshot', for: m.from, doc: S.shared, name: S.name }); else post({ t: 'here', name: S.name, synced: S.synced }); }
  }
  else if (m.t === 'here') { if (!mine && m.synced) S.someone = true; }
  else if (m.t === 'bye') { S.people.delete(m.from); }
  else if (m.t === 'snapshot') { if (m.for === S.me && !S.synced && S.helloSeen) { S.shared = m.doc.map(b => ({ id: String(b.id), html: String(b.html) })); for (const op of S.waiting) applyOp(S.shared, op); S.waiting = []; S.synced = true; clearTimeout(S.giveUp); editor().innerHTML = ''; S.sent = new Map(); render(); editor().contentEditable = 'true'; T.status('Joined. You are now editing together.', 5000); } }
  else if (m.t === 'ops' && Array.isArray(m.ops)) { for (const op of m.ops) { if (S.synced) applyOp(S.shared, op); else if (S.helloSeen) S.waiting.push(op); } if (S.synced) render(); }
  paint();
}
/** Send what changed here since the last time. */
function flush(){
  if (!S?.synced || !S.online) return;
  const mine = local(), have = new Set(mine.map(b => b.id)), ops = []; let after = null;
  for (const b of mine) { const base = S.sent.get(b.id); if (base === undefined) ops.push({ t: 'ins', id: b.id, after, html: b.html }); else if (base !== b.html) ops.push({ t: 'edit', id: b.id, base, html: b.html }); else { after = b.id; continue; } S.sent.set(b.id, b.html); after = b.id; }
  for (const id of [...S.sent.keys()]) if (!have.has(id)) { ops.push({ t: 'del', id }); S.sent.delete(id); }
  if (ops.length) post({ t: 'ops', ops, name: S.name });
}

/** Start (code omitted) or join a session. Resolves with the invite code. */
export async function start({ code, relay = DEFAULT_RELAY, name = 'Guest' } = {}){
  stop();
  const host = !code; code ||= makeCode(relay); const c = readCode(code); if (!c) throw new Error('That isn\'t a Termite invite code.');
  const key = await crypto.subtle.importKey('raw', unb64(c.key), 'AES-GCM', false, ['encrypt', 'decrypt']);
  const me = uid(), ed = editor();
  S = { code, key, me, name, synced: false, online: false, helloSeen: false, shared: [], sent: new Map(), parts: new Map(), queue: Promise.resolve(), waiting: [], people: new Map(), host };
  S.leader = () => { const now = Date.now(); const others = [...S.people].filter(([, p]) => now - p.at < 45000).map(([id]) => id); return S.host || others.every(id => S.me < id); };
  if (host) { S.shared = local().map(b => ({ id: b.id, html: b.html })); S.sent = new Map(S.shared.map(b => [b.id, b.html])); S.synced = true; }
  else { ed.contentEditable = 'false'; S.giveUp = setTimeout(() => { if (S && !S.synced) { T.status('Nobody answered. Check the code, and that the person who invited you still has the document open.', 10000); stop(); } }, 20000); }
  await new Promise((res, rej) => {
    const timer = setTimeout(() => { stop(); rej(new Error('Couldn\'t reach the relay. Check your internet connection.')); }, 15000);
    S.link = mqtt(c.relay, c.topic, receive, state => {
      if (!S) return;
      if (state === 'ready') { S.online = true; clearTimeout(timer); if (!S.synced) post({ t: 'hello', name }); else post({ t: 'here', name, synced: true }); paint(); res(); }
      else if (state === 'lost') { S.online = false; paint(); }
      else if (state === 'dead' || state === 'refused') { clearTimeout(timer); T.status('Live editing stopped: the relay connection was lost.', 10000); stop(); rej(new Error('The relay refused the connection.')); }
    });
  });
  S.tick = setInterval(flush, 400); S.beat = setInterval(() => { for (const [id, p] of S.people) if (Date.now() - p.at > 60000) S.people.delete(id); post({ t: 'here', name: S.name, synced: S.synced }); paint(); }, 20000);
  paint(); return code;
}
export function stop(){
  if (!S) return; const s = S; if (s.online) { flush(); post({ t: 'bye' }); }
  clearInterval(s.tick); clearInterval(s.beat); clearTimeout(s.giveUp); const ed = editor(); if (ed && !s.synced) ed.contentEditable = 'true';
  S = null; setTimeout(() => s.link?.close(), 600); document.getElementById('co-bar')?.remove();
}
addEventListener('termite-doc-replaced', () => { if (S) { stop(); T.status('You left the live session because a different document was opened.', 7000); } });
export const session = () => S && { code: S.code, synced: S.synced, online: S.online, people: [...S.people.values()].map(p => p.name) };

function paint(){
  if (!S) return; let bar = document.getElementById('co-bar');
  if (!bar) { bar = document.createElement('div'); bar.id = 'co-bar'; bar.innerHTML = '<span></span><button data-c="invite">Invite</button><button data-c="stop">Leave</button>'; document.body.append(bar); bar.onclick = e => { const a = e.target.closest('[data-c]')?.dataset.c; if (a === 'invite') invite(); else if (a === 'stop') { stop(); T.status('You left the live session. Your copy stays here.', 6000); } }; }
  const names = [...S.people.values()].map(p => p.name);
  bar.querySelector('span').textContent = !S.online ? 'Reconnecting…' : !S.synced ? 'Joining…' : names.length ? `Live with ${names.join(', ')}` : 'Live. Waiting for others to join';
}
async function invite(){
  if (!S) return; const text = `Edit this document with me in Termite: open Word › Review › Co-author › Join, and paste this code.\n\n${S.code}`;
  const d = document.createElement('dialog'); d.className = 'k-dlg'; d.innerHTML = `<h2>Invite people</h2><p class="muted">Anyone with this code can read and change the document while you are in the session. Send it only to people you trust.</p><textarea rows="5" readonly style="width:100%"></textarea><div class="acts"><button class="btn" data-x="">Close</button><button class="btn" data-x="copy">Copy code</button><button class="btn" data-x="email">Email</button><button class="btn primary" data-x="wa">WhatsApp</button></div>`;
  d.querySelector('textarea').value = S.code; document.body.append(d);
  d.onclick = async e => { const b = e.target.closest('[data-x]'); if (!b) return; const a = b.dataset.x;
    if (a === 'copy') { try { await navigator.clipboard.writeText(S.code); T.status('Code copied.'); } catch (err) { d.querySelector('textarea').select(); document.execCommand('copy'); } return; }
    d.close(); d.remove();
    if (a === 'wa') window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank');
    if (a === 'email') location.href = 'mailto:?subject=' + encodeURIComponent('Edit a document with me') + '&body=' + encodeURIComponent(text);
  };
  d.oncancel = () => d.remove(); d.showModal();
}
/** The Co-author button. */
export async function open(){
  if (S) return invite();
  if (window.claude) { T.status('Live co-authoring can\'t connect from inside Claude. It works in the Termite apps for Windows, Linux and Android.', 9000); return; }
  let name = '', relay = ''; try { name = localStorage.getItem('termite.author') || ''; relay = localStorage.getItem('termite.relay') || ''; } catch (e) {}
  const r = await new Promise(res => { const d = document.createElement('dialog'); d.className = 'k-dlg'; d.innerHTML = `<h2>Co-author this document</h2><p class="muted">Work on a document together over the internet. Changes are encrypted on your device and passed through a free public relay, which can't read them. The relay comes with no guarantee of uptime.</p><label class="kf"><span>Your name</span><input name="n" value="${(name || '').replace(/"/g, '&quot;')}"></label><label class="kf"><span>Invite code (to join someone)</span><input name="c" placeholder="TERMITE-LIVE-…"></label><details><summary>Use our own relay</summary><label class="kf"><span>Relay address (wss://…)</span><input name="r" value="${relay.replace(/"/g, '&quot;')}" placeholder="${DEFAULT_RELAY}"></label></details><div class="acts"><button class="btn" data-x="">Cancel</button><button class="btn" data-x="join">Join</button><button class="btn primary" data-x="start">Start and invite</button></div>`;
    document.body.append(d); d.onclick = e => { const b = e.target.closest('[data-x]'); if (!b) return; const v = { a: b.dataset.x, n: d.querySelector('[name=n]').value.trim(), c: d.querySelector('[name=c]').value.trim(), r: d.querySelector('[name=r]').value.trim() }; d.close(); d.remove(); res(v.a ? v : null); }; d.oncancel = () => { d.remove(); res(null); }; d.showModal(); });
  if (!r) return; try { localStorage.setItem('termite.author', r.n); localStorage.setItem('termite.relay', r.r); } catch (e) {}
  if (r.a === 'join') { if (!readCode(r.c)) { T.status('Paste the invite code you were sent.', 6000); return; } const ed = editor(); if (ed.innerText.trim().length > 200 && !(await T.ask('Joining replaces the document on your screen with the shared one. Save yours first if you need it.', 'Join'))) return; }
  if (r.r && !/^wss:\/\//.test(r.r) && r.a === 'start') { T.status('The relay address must start with wss://', 6000); return; }
  try { T.status('Connecting…', 0); await start({ code: r.a === 'join' ? r.c : undefined, relay: r.r || DEFAULT_RELAY, name: r.n || 'Guest' }); document.getElementById('status')?.classList.add('hide'); if (r.a === 'start') invite(); }
  catch (e) { T.status(e.message || String(e), 9000); }
}
