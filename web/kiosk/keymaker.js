// Kiosk · Key Maker: strong passwords, passphrases in 10 languages, AES-128/192/256 keys, RSA key pairs, and
// text locked with AES-256-GCM. Everything comes from the device's cryptographic random generator (Web Crypto)
// and is made on this device: nothing is stored or sent anywhere.
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const STORE = 'termite.keymaker.v1';
const C = globalThis.crypto;
/** A uniform random whole number 0 ≤ n < max (rejection sampling, so there's no bias). */
export function rand(max){ if (max <= 0) return 0; const lim = Math.floor(0x100000000 / max) * max, b = new Uint32Array(1); for (;;) { C.getRandomValues(b); if (b[0] < lim) return b[0] % max; } }
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = rand(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const hex = u8 => [...u8].map(b => b.toString(16).padStart(2, '0')).join('');
const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/').replace(/\s+/g, '')), c => c.charCodeAt(0));
const b64url = u8 => b64(u8).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const pem = (label, u8) => `-----BEGIN ${label}-----\n${b64(u8).match(/.{1,64}/g).join('\n')}\n-----END ${label}-----\n`;

/* ---------- passwords ---------- */
const SETS = { lower: 'abcdefghijklmnopqrstuvwxyz', upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', digits: '0123456789', symbols: '!@#$%^&*()-_=+[]{};:,.?/~' };
const LOOKALIKE = /[Il1O0oS5Z2B8|`'"]/g;
export function password({ length = 20, lower = true, upper = true, digits = true, symbols = true, plain = false, custom = '' } = {}){
  const pools = Object.entries({ lower, upper, digits, symbols }).filter(([, on]) => on).map(([k]) => (k === 'symbols' && custom ? custom : SETS[k]).replace(plain ? LOOKALIKE : /$^/, ''));
  if (!pools.length) pools.push(SETS.lower);
  const all = [...new Set(pools.join(''))].join(''), out = pools.map(p => p[rand(p.length)]);   // at least one from every chosen set
  while (out.length < length) out.push(all[rand(all.length)]);
  return { value: shuffle(out.slice(0, Math.max(length, pools.length))).join(''), bits: Math.max(length, pools.length) * Math.log2(all.length) }; }

/* ---------- passphrases ---------- */
export const LISTS = { 'en-eff': ['English (EFF, 7,776 words)', 'en-eff.txt'], english: ['English (2,048 words)', 'bip39-english.txt'], spanish: ['Español', 'bip39-spanish.txt'], french: ['Français', 'bip39-french.txt'], portuguese: ['Português', 'bip39-portuguese.txt'], italian: ['Italiano', 'bip39-italian.txt'], czech: ['Čeština', 'bip39-czech.txt'], japanese: ['日本語', 'bip39-japanese.txt'], korean: ['한국어', 'bip39-korean.txt'], 'simplified-chinese': ['简体中文', 'bip39-simplified-chinese.txt'], 'traditional-chinese': ['繁體中文', 'bip39-traditional-chinese.txt'] };
const words = {};
export async function wordlist(id){ if (words[id]) return words[id]; const r = await fetch(new URL('../lib/words/' + LISTS[id][1], import.meta.url)); if (!r.ok) throw new Error('The word list couldn\'t load'); return (words[id] = (await r.text()).split(/\r?\n/).map(w => w.trim()).filter(Boolean)); }
export async function passphrase({ list = 'en-eff', count = 6, sep = '-', caps = true, number = true } = {}){
  const W = await wordlist(list), cjk = /chinese|japanese|korean/.test(list), picked = Array.from({ length: count }, () => W[rand(W.length)]);
  const ws = picked.map(w => caps && !cjk ? w[0].toLocaleUpperCase() + w.slice(1) : w); let bits = count * Math.log2(W.length);
  if (number) { const i = rand(ws.length); ws[i] += rand(10); bits += Math.log2(10 * ws.length); }
  return { value: ws.join(sep), bits }; }

/* ---------- keys ---------- */
export async function aesKey(size = 256){ const k = await C.subtle.generateKey({ name: 'AES-GCM', length: size }, true, ['encrypt', 'decrypt']); return new Uint8Array(await C.subtle.exportKey('raw', k)); }
export async function rsaPair(bits = 3072, use = 'encrypt'){
  const alg = use === 'sign' ? { name: 'RSA-PSS', modulusLength: bits, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' } : { name: 'RSA-OAEP', modulusLength: bits, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' };
  const kp = await C.subtle.generateKey(alg, true, use === 'sign' ? ['sign', 'verify'] : ['encrypt', 'decrypt']);
  const spki = new Uint8Array(await C.subtle.exportKey('spki', kp.publicKey)), pkcs8 = new Uint8Array(await C.subtle.exportKey('pkcs8', kp.privateKey)), jwk = await C.subtle.exportKey('jwk', kp.publicKey);
  const ssh = sshRsa(unb64(jwk.e), unb64(jwk.n)), fp = 'SHA256:' + b64(new Uint8Array(await C.subtle.digest('SHA-256', ssh))).replace(/=+$/, '');
  return { pub: pem('PUBLIC KEY', spki), priv: pem('PRIVATE KEY', pkcs8), ssh: 'ssh-rsa ' + b64(ssh) + ' termite-' + new Date().toISOString().slice(0, 10), fp, bits, use }; }
function sshRsa(e, n){ const str = u8 => { const o = new Uint8Array(4 + u8.length); new DataView(o.buffer).setUint32(0, u8.length); o.set(u8, 4); return o; }, mp = u8 => str(u8[0] & 0x80 ? Uint8Array.from([0, ...u8]) : u8);
  const parts = [str(new TextEncoder().encode('ssh-rsa')), mp(e), mp(n)], all = new Uint8Array(parts.reduce((a, p) => a + p.length, 0)); let o = 0; for (const p of parts) { all.set(p, o); o += p.length; } return all; }
export async function deriveKey(pass, salt, iterations = 600000, size = 256){ const base = await C.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveBits']); return new Uint8Array(await C.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, size)); }

/* ---------- lock and unlock text (AES-256-GCM, key from a password with PBKDF2-SHA-256, 600,000 rounds) ---------- */
const ITER = 600000;
export async function lock(text, pass){ const salt = C.getRandomValues(new Uint8Array(16)), iv = C.getRandomValues(new Uint8Array(12));
  const key = await C.subtle.importKey('raw', await deriveKey(pass, salt, ITER), 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await C.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(text)));
  return `TERMITE-AES256GCM.v1.${ITER}.${b64url(salt)}.${b64url(iv)}.${b64url(ct)}`; }
export async function unlock(box, pass){ const m = String(box).trim().match(/^TERMITE-AES256GCM\.v1\.(\d+)\.([\w-]+)\.([\w-]+)\.([\w-]+)$/); if (!m) throw new Error('That isn\'t text locked by Termite.');
  const key = await C.subtle.importKey('raw', await deriveKey(pass, unb64(m[2]), +m[1]), 'AES-GCM', false, ['decrypt']);
  try { return new TextDecoder().decode(await C.subtle.decrypt({ name: 'AES-GCM', iv: unb64(m[3]) }, key, unb64(m[4]))); } catch (e) { throw new Error('Wrong password, or the text was changed.'); } }

/* ---------- how strong ---------- */
export function strength(bits){ const guesses = 2 ** bits / 2, rate = 1e11;   // a fast offline attack: 100 billion guesses a second
  const s = guesses / rate, yr = 31557600; const t = s < 1 ? 'instantly' : s < 3600 ? `${Math.ceil(s / 60)} minutes` : s < 86400 ? `${Math.ceil(s / 3600)} hours` : s < yr ? `${Math.ceil(s / 86400)} days` : s < yr * 1e3 ? `${Math.round(s / yr)} years` : s < yr * 1e9 ? `${(s / yr / 1e6).toFixed(s / yr < 1e7 ? 1 : 0)} million years` : 'longer than the age of the universe';
  const label = bits < 40 ? ['Weak', 'weak'] : bits < 60 ? ['Fair', 'fair'] : bits < 80 ? ['Strong', 'good'] : bits < 128 ? ['Very strong', 'great'] : ['Extremely strong', 'great'];
  return { label: label[0], cls: label[1], crack: t, bits: Math.round(bits) }; }

export function keymaker(root, K){
  const $ = s => root.querySelector(s);
  let st = { tab: 'pw', length: 20, lower: true, upper: true, digits: true, symbols: true, plain: false, list: 'en-eff', count: 6, sep: '-', caps: true, number: true, aes: 256, aesFmt: 'hex', rsa: 3072, rsaUse: 'encrypt' };
  try { st = { ...st, ...JSON.parse(localStorage.getItem(STORE) || '{}') }; } catch (e) {}
  const keep = () => { try { localStorage.setItem(STORE, JSON.stringify(st)); } catch (e) {} };
  const nav = (navigator.language || 'en').toLowerCase(); if (!localStorage.getItem(STORE)) st.list = { es: 'spanish', fr: 'french', pt: 'portuguese', it: 'italian', cs: 'czech', ja: 'japanese', ko: 'korean', zh: /tw|hk|hant/.test(nav) ? 'traditional-chinese' : 'simplified-chinese' }[nav.slice(0, 2)] || 'en-eff';

  root.innerHTML = `<div class="k-head"><div><h2>Key Maker</h2><p>Strong passwords, easy-to-remember passphrases, AES encryption keys and RSA key pairs, made with your device's secure random generator. Nothing is saved or sent anywhere.</p></div></div>
  <div class="sc-tabs" role="tablist">${[['pw', 'Password'], ['pp', 'Passphrase'], ['aes', 'AES key'], ['rsa', 'RSA key pair'], ['lock', 'Lock text']].map(([k, n]) => `<button class="kb" role="tab" data-tab="${k}" aria-selected="${st.tab === k}">${n}</button>`).join('')}</div>
  <section class="k-card km" data-pane="pw">
    <label class="kf"><span>Length: <b id="pw-n">${st.length}</b> characters</span><input type="range" id="pw-len" min="8" max="128" value="${st.length}"></label>
    <div class="kf-row km-chk">${[['upper', 'A–Z'], ['lower', 'a–z'], ['digits', '0–9'], ['symbols', '!@#$'], ['plain', 'Avoid look-alikes (l 1 I O 0)']].map(([k, n]) => `<label><input type="checkbox" data-o="${k}"${st[k] ? ' checked' : ''}> ${n}</label>`).join('')}</div>
    <div class="km-out"><output id="pw-out" class="km-val" aria-live="polite"></output><div class="km-meter" id="pw-meter"></div></div>
    <div class="kf-row"><button class="kb primary" data-gen="pw" type="button">↻ New password</button><button class="kb" data-copy="pw" type="button">Copy</button><button class="kb" data-qr="pw" type="button">Show as QR</button><button class="kb" data-five="pw" type="button">Make 10</button></div><div class="km-list" id="pw-list"></div></section>
  <section class="k-card km" data-pane="pp">
    <div class="kf-row"><label class="kf"><span>Language</span><select id="pp-list">${Object.entries(LISTS).map(([k, [n]]) => `<option value="${k}"${k === st.list ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
      <label class="kf"><span>Words: <b id="pp-n">${st.count}</b></span><input type="range" id="pp-count" min="3" max="12" value="${st.count}"></label></div>
    <div class="kf-row km-chk"><label>Between words <select id="pp-sep">${[['-', 'dash -'], [' ', 'space'], ['.', 'dot .'], ['_', 'underscore _'], ['', 'nothing']].map(([v, n]) => `<option value="${v}"${v === st.sep ? ' selected' : ''}>${n}</option>`).join('')}</select></label><label><input type="checkbox" data-o="caps"${st.caps ? ' checked' : ''}> Capital letters</label><label><input type="checkbox" data-o="number"${st.number ? ' checked' : ''}> Add a number</label></div>
    <div class="km-out"><output id="pp-out" class="km-val km-pp" aria-live="polite"></output><div class="km-meter" id="pp-meter"></div></div>
    <div class="kf-row"><button class="kb primary" data-gen="pp" type="button">↻ New passphrase</button><button class="kb" data-copy="pp" type="button">Copy</button><button class="kb" data-qr="pp" type="button">Show as QR</button><button class="kb" data-five="pp" type="button">Make 10</button></div><div class="km-list" id="pp-list2"></div>
    <p class="muted">Passphrases are easier to remember and type than random characters. Six words is a good default; use seven or more for anything that protects other secrets, such as a password manager or a disk.</p></section>
  <section class="k-card km" data-pane="aes">
    <div class="kf-row"><label class="kf"><span>Key size</span><select id="aes-size">${[128, 192, 256].map(n => `<option value="${n}"${n === st.aes ? ' selected' : ''}>AES-${n}${n === 256 ? ' (recommended)' : ''}</option>`).join('')}</select></label>
      <label class="kf"><span>Shown as</span><select id="aes-fmt">${[['hex', 'Hex'], ['b64', 'Base64'], ['b64url', 'Base64url']].map(([v, n]) => `<option value="${v}"${v === st.aesFmt ? ' selected' : ''}>${n}</option>`).join('')}</select></label></div>
    <div class="km-out"><output id="aes-out" class="km-val km-mono"></output><div class="muted" id="aes-info"></div></div>
    <div class="kf-row"><button class="kb primary" data-gen="aes" type="button">↻ New key</button><button class="kb" data-copy="aes" type="button">Copy</button><button class="kb" data-qr="aes" type="button">Show as QR</button><button class="kb" id="aes-save" type="button">Save as file</button></div>
    <details class="km-derive"><summary><b>Make a key from a password</b> <span class="muted">(PBKDF2-SHA-256, 600,000 rounds)</span></summary>
      <div class="kf-row"><label class="kf"><span>Password</span><input id="dk-pass" type="password" autocomplete="off"></label><label class="kf"><span>Salt (hex; leave empty for a new random one)</span><input id="dk-salt" class="km-mono"></label></div>
      <div class="kf-row"><button class="kb" id="dk-go" type="button">Make the key</button></div><output id="dk-out" class="km-val km-mono"></output></details></section>
  <section class="k-card km" data-pane="rsa">
    <div class="kf-row"><label class="kf"><span>Key size</span><select id="rsa-bits">${[2048, 3072, 4096].map(n => `<option value="${n}"${n === st.rsa ? ' selected' : ''}>RSA-${n}${n === 3072 ? ' (recommended)' : n === 2048 ? ' (minimum today)' : ' (slowest)'}</option>`).join('')}</select></label>
      <label class="kf"><span>For</span><select id="rsa-use"><option value="encrypt"${st.rsaUse === 'encrypt' ? ' selected' : ''}>Encrypting (RSA-OAEP, SHA-256)</option><option value="sign"${st.rsaUse === 'sign' ? ' selected' : ''}>Signing (RSA-PSS, SHA-256)</option></select></label></div>
    <div class="kf-row"><button class="kb primary" id="rsa-go" type="button">Make a key pair</button></div>
    <div id="rsa-out" hidden><p class="km-fp" id="rsa-fp"></p>
      <label class="kf"><span>Public key (share this)</span><textarea id="rsa-pub" rows="6" readonly class="km-mono"></textarea></label><div class="kf-row"><button class="kb" data-copyf="rsa-pub" type="button">Copy</button><button class="kb" id="rsa-savepub" type="button">Save public key (.pem)</button></div>
      <label class="kf"><span>SSH public key</span><textarea id="rsa-ssh" rows="3" readonly class="km-mono"></textarea></label><div class="kf-row"><button class="kb" data-copyf="rsa-ssh" type="button">Copy</button></div>
      <label class="kf"><span>Private key (keep this secret)</span><textarea id="rsa-priv" rows="6" readonly class="km-mono km-secret"></textarea></label><div class="kf-row"><button class="kb" id="rsa-reveal" type="button">Show</button><button class="kb" data-copyf="rsa-priv" type="button">Copy</button><button class="kb" id="rsa-savepriv" type="button">Save private key (.pem)</button></div>
      <p class="muted">The private key is not protected by a password in the file. Keep it somewhere safe, such as a password manager or an encrypted drive.</p></div></section>
  <section class="k-card km" data-pane="lock">
    <p class="muted">Lock a message with a password so only someone who knows it can read it. Uses AES-256-GCM; the password is stretched with PBKDF2-SHA-256 (600,000 rounds). Send the password a different way from the message.</p>
    <label class="kf"><span>Message, or locked text to open</span><textarea id="lk-text" rows="6"></textarea></label>
    <div class="kf-row"><label class="kf"><span>Password</span><input id="lk-pass" type="password" autocomplete="off"></label><button class="kb" id="lk-make" type="button" title="Make a strong passphrase for this">Suggest one</button></div>
    <div class="kf-row"><button class="kb primary" id="lk-lock" type="button">🔒 Lock</button><button class="kb" id="lk-open" type="button">🔓 Open</button><button class="kb" id="lk-copy" type="button">Copy result</button><button class="kb" id="lk-wa" type="button">Send by WhatsApp</button><button class="kb" id="lk-mail" type="button">Send by email</button></div>
    <textarea id="lk-out" rows="5" readonly class="km-mono" placeholder="The result appears here."></textarea></section>
  <p class="muted km-note">Termite clears what you copy from the clipboard after 60 seconds, when it can. Never paste a key into a website or chat you don't trust.</p>`;

  const tabs = () => { root.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === st.tab))); root.querySelectorAll('[data-pane]').forEach(p => p.hidden = p.dataset.pane !== st.tab); };
  root.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { st.tab = b.dataset.tab; keep(); tabs(); }); tabs();

  const cur = { pw: '', pp: '', aes: '' };
  const meter = (el, bits) => { const s = strength(bits); el.innerHTML = `<span class="km-bar km-${s.cls}"><i style="width:${Math.min(100, bits / 128 * 100)}%"></i></span><span><b>${s.label}</b> · ${s.bits} bits · a fast computer would need ${s.crack} to guess it</span>`; };
  function genPw(){ const r = password(st); cur.pw = r.value; $('#pw-out').textContent = r.value; meter($('#pw-meter'), r.bits); }
  async function genPp(){ try { const r = await passphrase(st); cur.pp = r.value; $('#pp-out').textContent = r.value; meter($('#pp-meter'), r.bits); } catch (e) { K.status(e.message); } }
  async function genAes(){ const k = await aesKey(st.aes); cur.aesRaw = k; cur.aes = st.aesFmt === 'hex' ? hex(k) : st.aesFmt === 'b64' ? b64(k) : b64url(k); $('#aes-out').textContent = cur.aes; $('#aes-info').textContent = `AES-${st.aes}: ${k.length} random bytes (${st.aes} bits). Use it with AES-GCM.`; }
  $('#pw-len').oninput = e => { st.length = +e.target.value; $('#pw-n').textContent = st.length; keep(); genPw(); };
  root.querySelectorAll('[data-o]').forEach(c => c.onchange = () => { st[c.dataset.o] = c.checked; keep(); c.closest('[data-pane]').dataset.pane === 'pw' ? genPw() : genPp(); });
  $('#pp-list').onchange = e => { st.list = e.target.value; keep(); genPp(); }; $('#pp-count').oninput = e => { st.count = +e.target.value; $('#pp-n').textContent = st.count; keep(); genPp(); }; $('#pp-sep').onchange = e => { st.sep = e.target.value; keep(); genPp(); };
  $('#aes-size').onchange = e => { st.aes = +e.target.value; keep(); genAes(); }; $('#aes-fmt').onchange = e => { st.aesFmt = e.target.value; keep(); if (cur.aesRaw) { const k = cur.aesRaw; cur.aes = st.aesFmt === 'hex' ? hex(k) : st.aesFmt === 'b64' ? b64(k) : b64url(k); $('#aes-out').textContent = cur.aes; } };
  root.querySelectorAll('[data-gen]').forEach(b => b.onclick = () => ({ pw: genPw, pp: genPp, aes: genAes })[b.dataset.gen]());
  root.querySelectorAll('[data-five]').forEach(b => b.onclick = async () => { const k = b.dataset.five, out = []; for (let i = 0; i < 10; i++) out.push(k === 'pw' ? password(st).value : (await passphrase(st)).value);
    const el = k === 'pw' ? $('#pw-list') : $('#pp-list2'); el.innerHTML = out.map(v => `<div class="km-li"><code>${esc(v)}</code><button class="kb mini" data-cv="${esc(v)}" type="button">Copy</button></div>`).join(''); });
  root.addEventListener('click', e => { const b = e.target.closest('[data-cv]'); if (b) copy(b.dataset.cv); });

  let clearT = 0;
  async function copy(v){ if (!v) return; try { await navigator.clipboard.writeText(v); K.status('Copied. It will be cleared from the clipboard in 60 seconds.', 4000);
      clearTimeout(clearT); clearT = setTimeout(async () => { try { if (!navigator.clipboard.readText || (await navigator.clipboard.readText().catch(() => v)) === v) await navigator.clipboard.writeText(''); } catch (e) {} }, 60000); }
    catch (e) { K.status('Copying was blocked here. Select the text and copy it yourself.'); } }
  root.querySelectorAll('[data-copy]').forEach(b => b.onclick = () => copy(cur[b.dataset.copy]));
  root.querySelectorAll('[data-copyf]').forEach(b => b.onclick = () => copy($('#' + b.dataset.copyf).value));
  root.querySelectorAll('[data-qr]').forEach(b => b.onclick = () => K.busy('Making the QR code…', async () => { const v = cur[b.dataset.qr]; if (!v) return;
    const z = await (await import('./scanner.js')).zxing(), w = await z.writeBarcode(v, { format: 'QRCode', scale: 8, options: 'ecLevel=M' });
    const d = document.createElement('dialog'); d.className = 'km-qr'; d.innerHTML = `<div class="km-qrsvg">${w.svg}</div><p>Scan it with your other device. Only show it where no one can see your screen.</p><div class="kf-row"><button class="kb primary" type="button">Close</button></div>`;
    document.body.append(d); d.showModal(); d.querySelector('button').onclick = () => { d.close(); d.remove(); }; d.oncancel = () => d.remove(); }));
  $('#aes-save').onclick = () => cur.aes && K.save(new Blob([cur.aes + '\n'], { type: 'text/plain' }), `aes-${st.aes}-key.txt`);
  $('#dk-go').onclick = () => K.busy('Stretching the password…', async () => { const p = $('#dk-pass').value; if (!p) { K.status('Type a password first.'); return; }
    let s = $('#dk-salt').value.trim(); const salt = s ? Uint8Array.from(s.match(/../g) || [], h => parseInt(h, 16)) : C.getRandomValues(new Uint8Array(16)); if (!s) $('#dk-salt').value = hex(salt);
    const k = await deriveKey(p, salt, 600000, st.aes); $('#dk-out').textContent = hex(k); K.status(`AES-${st.aes} key made from the password. Keep the salt: you need it, with the password, to make the same key again.`, 8000); });

  /* RSA */
  let pair = null;
  $('#rsa-bits').onchange = e => { st.rsa = +e.target.value; keep(); }; $('#rsa-use').onchange = e => { st.rsaUse = e.target.value; keep(); };
  $('#rsa-go').onclick = () => K.busy(`Making an RSA-${st.rsa} key pair… (this can take a few seconds)`, async () => { pair = await rsaPair(st.rsa, st.rsaUse);
    $('#rsa-out').hidden = false; $('#rsa-pub').value = pair.pub; $('#rsa-ssh').value = pair.ssh; $('#rsa-priv').value = pair.priv; $('#rsa-priv').classList.add('km-secret'); $('#rsa-reveal').textContent = 'Show';
    $('#rsa-fp').innerHTML = `RSA-${pair.bits} · ${pair.use === 'sign' ? 'signing' : 'encryption'} · fingerprint <code>${esc(pair.fp)}</code>`; K.status('Key pair ready.', 4000); });
  $('#rsa-reveal').onclick = e => { const on = $('#rsa-priv').classList.toggle('km-secret'); e.currentTarget.textContent = on ? 'Show' : 'Hide'; };
  $('#rsa-savepub').onclick = () => pair && K.save(new Blob([pair.pub], { type: 'application/x-pem-file' }), `rsa-${pair.bits}-public.pem`);
  $('#rsa-savepriv').onclick = async () => { if (pair && await K.confirm('Save the private key? Anyone with this file can read messages sent to you or sign as you.', 'Save it')) K.save(new Blob([pair.priv], { type: 'application/x-pem-file' }), `rsa-${pair.bits}-private.pem`); };

  /* lock text */
  $('#lk-make').onclick = async () => { const r = await passphrase({ ...st, count: 6 }); $('#lk-pass').type = 'text'; $('#lk-pass').value = r.value; };
  $('#lk-lock').onclick = () => K.busy('Locking…', async () => { const t = $('#lk-text').value, p = $('#lk-pass').value; if (!t || !p) { K.status('Type the message and a password.'); return; } if (p.length < 10) K.status('That password is short. Use "Suggest one" for a strong one.', 6000);
    $('#lk-out').value = await lock(t, p); K.status('Locked. Only someone with the password can open it.', 5000); });
  $('#lk-open').onclick = () => K.busy('Opening…', async () => { const t = $('#lk-text').value.trim() || $('#lk-out').value.trim(); $('#lk-out').value = await unlock(t, $('#lk-pass').value); K.status('Opened.', 3000); });
  $('#lk-copy').onclick = () => copy($('#lk-out').value);
  const sendLocked = async to => { const v = $('#lk-out').value; if (!v.startsWith('TERMITE-')) { K.status('Lock a message first.'); return; } const S = await import('../sendto.js'), blob = new Blob([v], { type: 'text/plain' }), note = 'This message is locked. Open it in Termite › Kiosk › Key Maker › Lock text, with the password I\'ll send you separately.\n\n' + v;
    to === 'wa' ? S.whatsapp(blob, 'locked-message.txt', note) : S.email(blob, 'locked-message.txt', 'A locked message', note); };
  $('#lk-wa').onclick = () => sendLocked('wa'); $('#lk-mail').onclick = () => sendLocked('mail');

  genPw(); genPp(); genAes();
  return { password, passphrase, lock, unlock, strength, rsaPair, aesKey };
}
