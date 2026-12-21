// Kiosk · Scanner: read QR codes and barcodes with the camera, from pictures or from the open PDF, and make your own.
// Reads QR, Micro QR, Data Matrix, Aztec, PDF417, MaxiCode, EAN/UPC, Code 128/39/93, ITF, Codabar, DataBar.
// Everything is decoded on this device (ZXing-C++ in WebAssembly); nothing is uploaded.
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const HKEY = 'termite.scans.v1';
let zx = null;
export async function zxing(){
  if (zx) return zx;
  if (!window.ZXingWASM) await new Promise((res, rej) => { const s = document.createElement('script'); s.src = new URL('../lib/zxing/zxing.js', import.meta.url).href; s.onload = res; s.onerror = () => rej(new Error('The scanner couldn\'t load')); document.head.append(s); });
  const wasm = new URL('../lib/zxing/zxing_full.wasm', import.meta.url).href;
  window.ZXingWASM.prepareZXingModule({ overrides: { locateFile: (p, pre) => p.endsWith('.wasm') ? wasm : pre + p }, fireImmediately: true });
  return (zx = window.ZXingWASM);
}

/* ---------- what a code means ---------- */
const SHORT = /^(bit\.ly|tinyurl\.com|t\.co|goo\.gl|ow\.ly|is\.gd|buff\.ly|rebrand\.ly|cutt\.ly|shorturl\.at|rb\.gy|tiny\.cc|s\.id|t\.ly|qrco\.de|qr\.io|bitly\.com)$/i;
const GS1 = [[0, 19, 'United States and Canada'], [30, 39, 'United States (drugs)'], [60, 139, 'United States and Canada'], [300, 379, 'France and Monaco'], [380, 380, 'Bulgaria'], [383, 383, 'Slovenia'], [385, 385, 'Croatia'], [387, 387, 'Bosnia and Herzegovina'], [389, 389, 'Montenegro'], [400, 440, 'Germany'], [450, 459, 'Japan'], [460, 469, 'Russia'], [470, 470, 'Kyrgyzstan'], [471, 471, 'Taiwan'], [474, 474, 'Estonia'], [475, 475, 'Latvia'], [476, 476, 'Azerbaijan'], [477, 477, 'Lithuania'], [478, 478, 'Uzbekistan'], [479, 479, 'Sri Lanka'], [480, 480, 'Philippines'], [481, 481, 'Belarus'], [482, 482, 'Ukraine'], [484, 484, 'Moldova'], [485, 485, 'Armenia'], [486, 486, 'Georgia'], [487, 487, 'Kazakhstan'], [489, 489, 'Hong Kong'], [490, 499, 'Japan'], [500, 509, 'United Kingdom'], [520, 521, 'Greece'], [528, 528, 'Lebanon'], [529, 529, 'Cyprus'], [530, 530, 'Albania'], [531, 531, 'North Macedonia'], [535, 535, 'Malta'], [539, 539, 'Ireland'], [540, 549, 'Belgium and Luxembourg'], [560, 560, 'Portugal'], [569, 569, 'Iceland'], [570, 579, 'Denmark'], [590, 590, 'Poland'], [594, 594, 'Romania'], [599, 599, 'Hungary'], [600, 601, 'South Africa'], [603, 603, 'Ghana'], [604, 604, 'Senegal'], [608, 608, 'Bahrain'], [609, 609, 'Mauritius'], [611, 611, 'Morocco'], [613, 613, 'Algeria'], [615, 615, 'Nigeria'], [616, 616, 'Kenya'], [618, 618, 'Côte d\'Ivoire'], [619, 619, 'Tunisia'], [620, 620, 'Tanzania'], [621, 621, 'Syria'], [622, 622, 'Egypt'], [624, 624, 'Libya'], [625, 625, 'Jordan'], [626, 626, 'Iran'], [627, 627, 'Kuwait'], [628, 628, 'Saudi Arabia'], [629, 629, 'United Arab Emirates'], [640, 649, 'Finland'], [690, 699, 'China'], [700, 709, 'Norway'], [729, 729, 'Israel'], [730, 739, 'Sweden'], [740, 740, 'Guatemala'], [741, 741, 'El Salvador'], [742, 742, 'Honduras'], [743, 743, 'Nicaragua'], [744, 744, 'Costa Rica'], [745, 745, 'Panama'], [746, 746, 'Dominican Republic'], [750, 750, 'Mexico'], [754, 755, 'Canada'], [759, 759, 'Venezuela'], [760, 769, 'Switzerland and Liechtenstein'], [770, 771, 'Colombia'], [773, 773, 'Uruguay'], [775, 775, 'Peru'], [777, 777, 'Bolivia'], [778, 779, 'Argentina'], [780, 780, 'Chile'], [784, 784, 'Paraguay'], [786, 786, 'Ecuador'], [789, 790, 'Brazil'], [800, 839, 'Italy, San Marino and Vatican City'], [840, 849, 'Spain and Andorra'], [850, 850, 'Cuba'], [858, 858, 'Slovakia'], [859, 859, 'Czechia'], [860, 860, 'Serbia'], [865, 865, 'Mongolia'], [867, 867, 'North Korea'], [868, 869, 'Türkiye'], [870, 879, 'Netherlands'], [880, 881, 'South Korea'], [883, 883, 'Myanmar'], [884, 884, 'Cambodia'], [885, 885, 'Thailand'], [888, 888, 'Singapore'], [890, 890, 'India'], [893, 893, 'Vietnam'], [896, 896, 'Pakistan'], [899, 899, 'Indonesia'], [900, 919, 'Austria'], [930, 939, 'Australia'], [940, 949, 'New Zealand'], [955, 955, 'Malaysia'], [958, 958, 'Macau']];
const gs1 = code => { const p = +code.slice(0, 3); const r = GS1.find(([a, b]) => p >= a && p <= b); return r ? r[2] : ''; };
const unesc = s => s.replace(/\\([\\;,:"])/g, '$1');
const field = (src, key) => { const m = src.match(new RegExp(`(?:^|;)${key}:((?:\\\\.|[^;])*)`, 'i')); return m ? unesc(m[1]) : ''; };
export function classify(text, format){
  const t = String(text || '').trim(), lo = t.toLowerCase();
  if (/^(EAN|UPC|ISBN)/i.test(format) && /^\d{8,14}$/.test(t)) { const book = /^97[89]/.test(t) && t.length === 13;
    return { kind: book ? 'book' : 'product', title: book ? 'Book (ISBN)' : 'Product barcode', rows: [[book ? 'ISBN' : 'Code', t], ...(book ? [] : [['Registered in', gs1(t.padStart(13, '0')) || 'not listed (company or store code)']])],
      acts: book ? [['Look up the book', 'https://openlibrary.org/isbn/' + t], ['Search the web', 'https://duckduckgo.com/?q=ISBN+' + t]] : [['Look up the product', 'https://world.openfoodfacts.org/product/' + t], ['Search the web', 'https://duckduckgo.com/?q=' + t]] }; }
  if (/^wifi:/i.test(t)) { const b = t.slice(5); const ssid = field(b, 'S'), pass = field(b, 'P'), type = field(b, 'T') || 'open';
    return { kind: 'wifi', title: 'Wi-Fi network', rows: [['Network', ssid], ['Security', type.toUpperCase() === 'NOPASS' ? 'Open' : type.toUpperCase()], ['Password', pass], ...(field(b, 'H') === 'true' ? [['Hidden', 'Yes']] : [])], copy: pass, copyLabel: 'Copy password',
      note: 'Join it from your Wi-Fi settings and paste the password.' }; }
  if (/^begin:vcard/i.test(t) || /^mecard:/i.test(t)) { let rows = [];
    if (/^mecard:/i.test(t)) { const b = t.slice(7); rows = [['Name', field(b, 'N').split(',').reverse().join(' ').trim()], ['Phone', field(b, 'TEL')], ['Email', field(b, 'EMAIL')], ['Address', field(b, 'ADR')], ['Website', field(b, 'URL')], ['Note', field(b, 'NOTE')]]; }
    else { const g = k => (t.match(new RegExp(`^${k}[^:\\n]*:(.*)$`, 'gim')) || []).map(l => l.replace(/^[^:]*:/, '').replace(/;/g, ' ').trim()).filter(Boolean).join(', ');
      rows = [['Name', g('FN') || g('N')], ['Organisation', g('ORG')], ['Title', g('TITLE')], ['Phone', g('TEL')], ['Email', g('EMAIL')], ['Address', g('ADR')], ['Website', g('URL')]]; }
    return { kind: 'contact', title: 'Contact card', rows: rows.filter(r => r[1]), file: ['contact.vcf', 'text/vcard', /^mecard/i.test(t) ? mecardToVcard(t) : t], fileLabel: 'Save contact' }; }
  if (/^begin:(vcalendar|vevent)/i.test(t)) { const g = k => ((t.match(new RegExp(`^${k}[^:\\n]*:(.*)$`, 'im')) || [])[1] || '').trim(), d = v => v.replace(/^(\d{4})(\d\d)(\d\d)(T(\d\d)(\d\d))?.*/, (m, y, mo, da, x, h, mi) => `${y}-${mo}-${da}${h ? ' ' + h + ':' + mi : ''}`);
    return { kind: 'event', title: 'Calendar event', rows: [['What', g('SUMMARY')], ['Starts', d(g('DTSTART'))], ['Ends', d(g('DTEND'))], ['Where', g('LOCATION')], ['Details', g('DESCRIPTION')]].filter(r => r[1]), file: ['event.ics', 'text/calendar', /^begin:vcalendar/i.test(t) ? t : `BEGIN:VCALENDAR\r\nVERSION:2.0\r\n${t}\r\nEND:VCALENDAR`], fileLabel: 'Add to calendar' }; }
  if (/^(mailto:|matmsg:)/i.test(t)) { let to, sub = '', body = ''; if (/^matmsg:/i.test(t)) { const b = t.slice(7); to = field(b, 'TO'); sub = field(b, 'SUB'); body = field(b, 'BODY'); } else { const u = new URL(t); to = decodeURIComponent(u.pathname); sub = u.searchParams.get('subject') || ''; body = u.searchParams.get('body') || ''; }
    return { kind: 'email', title: 'Email', rows: [['To', to], ['Subject', sub], ['Message', body]].filter(r => r[1]), acts: [['Write the email', `mailto:${to}?subject=${encodeURIComponent(sub)}&body=${encodeURIComponent(body)}`]] }; }
  if (/^tel:/i.test(t)) return { kind: 'phone', title: 'Phone number', rows: [['Number', t.slice(4)]], acts: [['Call', t]], copy: t.slice(4) };
  if (/^(smsto?:|sms:)/i.test(t)) { const [, num, msg = ''] = t.match(/^smsto?:([^:?]*)[:?](?:body=)?(.*)$/i) || [, t.replace(/^smsto?:/i, '')];
    return { kind: 'sms', title: 'Text message', rows: [['To', num], ['Message', decodeURIComponent(msg)]].filter(r => r[1]), acts: [['Write the text', `sms:${num}?body=${encodeURIComponent(decodeURIComponent(msg))}`]] }; }
  if (/^geo:/i.test(t)) { const [lat, lon] = t.slice(4).split(/[,;?]/).map(Number);
    return { kind: 'place', title: 'Place on a map', rows: [['Latitude', lat], ['Longitude', lon]], acts: [['Open the map', `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=16/${lat}/${lon}`], ['Open in Google Maps', `https://www.google.com/maps/search/?api=1&query=${lat},${lon}`]] }; }
  if (/^(upi:\/\/pay|bitcoin:|ethereum:|lightning:)/i.test(t) || /^BCD\n00[12]\n/.test(t)) {
    const rows = /^BCD/.test(t) ? (l => [['Pay to', l[5]], ['IBAN', l[6]], ['Amount', l[7]], ['Reference', l[9] || l[10]]])(t.split('\n')) : [...new URL(t.replace(/^(bitcoin|ethereum|lightning):/i, 'x://$1/')).searchParams].map(([k, v]) => [k, v]);
    return { kind: 'payment', title: 'Payment request', rows: [...rows.filter(r => r[1]), ['Full code', t]], copy: t, note: 'Check who you are paying before you send any money. Payment codes are a common trick.' }; }
  if (/^(https?:\/\/|www\.)/i.test(t)) { let u; try { u = new URL(/^www\./i.test(t) ? 'https://' + t : t); } catch (e) { u = null; }
    if (u) { const host = u.hostname, warn = [];
      if (u.protocol === 'http:') warn.push('Not secure (http): anything you type there can be read by others.');
      if (/(^|\.)xn--/.test(host)) warn.push('The address uses look-alike letters (punycode). It may imitate another site.');
      if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':')) warn.push('It goes to a bare number address, not a named website.');
      if (SHORT.test(host)) warn.push('A link shortener hides where it really goes.');
      if (u.username || /@/.test(u.href.split('?')[0].replace(/^https?:\/\//, ''))) warn.push('The address contains "@": the real site is the part after it.');
      if (/\.(apk|exe|msi|bat|scr|dmg|js|vbs)(\?|$)/i.test(u.pathname)) warn.push('It downloads a program. Only install apps from sources you trust.');
      const wa = /(^|\.)wa\.me$|whatsapp\.com$/i.test(host);
      return { kind: 'link', title: wa ? 'WhatsApp link' : 'Web link', rows: [['Website', host], ['Full address', u.href]], warn, acts: [[wa ? 'Open WhatsApp' : 'Open the link', u.href]], copy: u.href }; } }
  return { kind: 'text', title: format === 'QRCode' ? 'Text' : 'Code', rows: [['Text', t]], copy: t, acts: [['Search the web', 'https://duckduckgo.com/?q=' + encodeURIComponent(t.slice(0, 300))]] };
}
function mecardToVcard(t){ const b = t.slice(7), n = field(b, 'N').split(','); return ['BEGIN:VCARD', 'VERSION:3.0', `N:${n[0] || ''};${n[1] || ''}`, `FN:${(n[1] ? n[1] + ' ' : '') + (n[0] || '')}`, field(b, 'TEL') && `TEL:${field(b, 'TEL')}`, field(b, 'EMAIL') && `EMAIL:${field(b, 'EMAIL')}`, field(b, 'ADR') && `ADR:;;${field(b, 'ADR')}`, field(b, 'URL') && `URL:${field(b, 'URL')}`, field(b, 'NOTE') && `NOTE:${field(b, 'NOTE')}`, 'END:VCARD'].filter(Boolean).join('\r\n'); }
const FMT = f => ({ QRCode: 'QR code', MicroQRCode: 'Micro QR', rMQRCode: 'rMQR', DataMatrix: 'Data Matrix', Aztec: 'Aztec', PDF417: 'PDF417', MaxiCode: 'MaxiCode', EAN13: 'EAN-13', EAN8: 'EAN-8', UPCA: 'UPC-A', UPCE: 'UPC-E', ISBN: 'ISBN', ITF14: 'ITF-14', DataBarExp: 'DataBar Expanded', DataBarLtd: 'DataBar Limited', DataBarOmni: 'DataBar', Code39Std: 'Code 39', Code39Ext: 'Code 39 (extended)', CompactPDF417: 'Compact PDF417', Telepen: 'Telepen', PZN: 'PZN', Code32: 'Code 32', Code128: 'Code 128', Code39: 'Code 39', Code93: 'Code 93', ITF: 'ITF', Codabar: 'Codabar', DataBar: 'DataBar', DataBarExpanded: 'DataBar Expanded', DataBarLimited: 'DataBar Limited', DXFilmEdge: 'DX Film Edge' }[f] || f);

export function scanner(root, K){
  const $ = s => root.querySelector(s);
  let hist = []; try { hist = JSON.parse(localStorage.getItem(HKEY) || '[]'); } catch (e) {}
  const keepH = () => { try { localStorage.setItem(HKEY, JSON.stringify(hist.slice(0, 300))); } catch (e) {} };
  let stream = null, track = null, timer = 0, busy = false, last = '', lastAt = 0, devices = [], devIdx = -1, paused = false;

  root.innerHTML = `<div class="k-head"><div><h2>Scanner</h2><p>Scan QR codes and barcodes with the camera, from a picture or from the PDF you have open. Termite tells you what's inside and warns you about risky links. It all happens on this device.</p></div></div>
  <div class="sc-tabs" role="tablist"><button class="kb" role="tab" data-tab="scan" aria-selected="true">Scan</button><button class="kb" role="tab" data-tab="make" aria-selected="false">Make a code</button><button class="kb" role="tab" data-tab="hist" aria-selected="false">History</button></div>
  <section data-pane="scan" class="k-split sc">
    <div class="k-card sc-cam"><div class="sc-view" id="sc-view"><video id="sc-video" playsinline muted></video><canvas id="sc-overlay"></canvas><div class="sc-aim" aria-hidden="true"></div><div class="sc-idle" id="sc-idle">Press <b>Start camera</b>, or scan a picture.</div></div>
      <div class="kf-row"><button class="kb primary" id="sc-start" type="button">📷 Start camera</button><button class="kb" id="sc-stop" type="button" hidden>Stop</button><button class="kb" id="sc-torch" type="button" hidden aria-pressed="false">🔦 Light</button><button class="kb" id="sc-flip" type="button" hidden>↺ Switch camera</button></div>
      <div class="kf-row"><label class="kb">🖼 Scan a picture<input type="file" id="sc-file" accept="image/*" multiple hidden></label><button class="kb" id="sc-pdf" type="button">Scan the open PDF page</button><label class="sc-chk"><input type="checkbox" id="sc-beep" checked> Beep</label></div>
      <div class="sc-drop" id="sc-drop">…or drop or paste a picture here</div></div>
    <div class="k-out" id="sc-results"><div class="k-card"><div class="k-empty">What you scan shows up here.</div></div></div>
  </section>
  <section data-pane="make" class="k-split sc" hidden>
    <div class="k-form"><div class="k-card">
      <label class="kf"><span>What to put in it</span><select id="mk-kind"><option value="text">Text or link</option><option value="wifi">Wi-Fi network</option><option value="contact">Contact card</option><option value="email">Email</option><option value="phone">Phone number</option><option value="whatsapp">WhatsApp chat</option><option value="place">Place (map)</option></select></label>
      <div id="mk-fields"></div>
      <div class="kf-row"><label class="kf"><span>Type</span><select id="mk-fmt"><option value="QRCode">QR code</option><option value="DataMatrix">Data Matrix</option><option value="Aztec">Aztec</option><option value="PDF417">PDF417</option><option value="Code128">Barcode (Code 128)</option><option value="EAN13">EAN-13 (12–13 digits)</option><option value="UPCA">UPC-A (11–12 digits)</option><option value="Code39">Code 39</option><option value="ITF">ITF (even digits)</option></select></label>
        <label class="kf"><span>Error correction (QR)</span><select id="mk-ec"><option value="L">Low (7%)</option><option value="M" selected>Medium (15%)</option><option value="Q">High (25%)</option><option value="H">Highest (30%)</option></select></label></div>
      <div class="kf-row"><label class="kf"><span>Colour</span><input type="color" id="mk-fg" value="#000000"></label><label class="kf"><span>Background</span><input type="color" id="mk-bg" value="#ffffff"></label><label class="kf"><span>Caption under it</span><input id="mk-cap" placeholder="e.g. Scan for our menu"></label></div>
    </div></div>
    <div class="k-out"><div class="k-card sc-made"><div id="mk-out" class="sc-code"><div class="k-empty">Your code appears here.</div></div><p class="muted" id="mk-info"></p>
      <div class="kf-row"><button class="kb primary" id="mk-png" type="button">Save picture (PNG)</button><button class="kb" id="mk-svg" type="button">Save SVG</button><button class="kb" id="mk-share" type="button">Share…</button><button class="kb" id="mk-word" type="button">Put in Word</button><button class="kb" id="mk-test" type="button">Check it scans</button></div></div></div>
  </section>
  <section data-pane="hist" hidden><div class="k-card"><div class="kf-row"><input id="hs-find" placeholder="Search your scans" aria-label="Search your scans"><button class="kb" id="hs-csv" type="button">Export (CSV)</button><button class="kb" id="hs-clear" type="button">Clear</button></div><div id="hs-list" class="sc-hist"></div></div></section>`;

  root.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { root.querySelectorAll('[data-tab]').forEach(x => x.setAttribute('aria-selected', String(x === b))); root.querySelectorAll('[data-pane]').forEach(p => p.hidden = p.dataset.pane !== b.dataset.tab); if (b.dataset.tab !== 'scan') stop(); if (b.dataset.tab === 'hist') drawHist(); if (b.dataset.tab === 'make') make(); });

  /* ---------- results ---------- */
  function beep(){ if (!$('#sc-beep').checked) return; try { navigator.vibrate?.(60); const a = new (window.AudioContext || window.webkitAudioContext)(), o = a.createOscillator(), g = a.createGain(); o.frequency.value = 1760; g.gain.value = .08; o.connect(g); g.connect(a.destination); o.start(); o.stop(a.currentTime + .09); o.onended = () => a.close(); } catch (e) {} }
  function card(r, where){ const c = classify(r.text, r.format), id = 'r' + Math.random().toString(36).slice(2, 8);
    const el = document.createElement('div'); el.className = 'k-card sc-res';
    el.innerHTML = `<div class="sc-rh"><b>${esc(c.title)}</b><span class="muted">${esc(FMT(r.format))}${where ? ' · ' + esc(where) : ''}</span></div>
      ${(c.warn || []).map(w => `<div class="sc-warn">⚠ ${esc(w)}</div>`).join('')}
      <table class="sc-rows">${c.rows.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</table>
      ${c.note ? `<p class="muted">${esc(c.note)}</p>` : ''}
      <div class="kf-row">${(c.acts || []).map(([n, u], i) => `<button class="kb${i ? '' : ' primary'}" data-open="${esc(u)}" type="button">${esc(n)}</button>`).join('')}
        ${c.file ? `<button class="kb primary" data-file type="button">${esc(c.fileLabel)}</button>` : ''}
        <button class="kb" data-copy type="button">${esc(c.copyLabel || 'Copy')}</button><button class="kb" data-share type="button">Share</button><button class="kb" data-word type="button">Put in Word</button></div>`;
    el.onclick = async e => { const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.open) { if ((c.warn || []).length && !(await K.confirm(`Open this link?\n\n${b.dataset.open}\n\n${c.warn.join('\n')}`, 'Open anyway'))) return; window.open(b.dataset.open, '_blank', 'noopener'); }
      else if (b.dataset.file !== undefined) { const [n, type, body] = c.file; await K.save(new Blob([body], { type }), n); }
      else if (b.dataset.copy !== undefined) { try { await navigator.clipboard.writeText(c.copy ?? r.text); K.status('Copied.'); } catch (x) { K.status('Copying was blocked here.'); } }
      else if (b.dataset.share !== undefined) { const blob = new Blob([r.text], { type: 'text/plain' }); K.share({ name: 'Scanned code', text: r.text, make: { txt: { label: 'Text', build: async () => ({ blob, filename: 'scanned-code.txt' }) } } }); }
      else if (b.dataset.word !== undefined) K.openInWord(`<h2>${esc(c.title)}</h2><table>${c.rows.map(([k, v]) => `<tr><td><b>${esc(k)}</b></td><td>${esc(v)}</td></tr>`).join('')}</table><p style="color:#888">Scanned ${new Date().toLocaleString()} (${esc(FMT(r.format))})</p>`, c.title); };
    return el; }
  function show(list, where){ const out = $('#sc-results'); if (!list.length) return; if (out.querySelector('.k-empty')) out.innerHTML = '';
    for (const r of list.slice().reverse()) { out.prepend(card(r, where)); hist.unshift({ t: Date.now(), text: r.text, format: r.format, where: where || 'camera' }); }
    while (out.children.length > 12) out.lastElementChild.remove(); keepH(); }

  /* ---------- camera ---------- */
  const video = $('#sc-video'), ov = $('#sc-overlay');
  async function start(){
    if (!navigator.mediaDevices?.getUserMedia) { K.status('The camera isn\'t available here. Scan a picture instead.', 7000); return; }
    stop(); paused = false;
    try { const dev = devices[devIdx]?.deviceId; stream = await navigator.mediaDevices.getUserMedia({ video: dev ? { deviceId: { exact: dev }, width: { ideal: 1280 }, height: { ideal: 720 } } : { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }); }
    catch (e) { K.status(e.name === 'NotAllowedError' ? 'Termite needs the camera to scan. Allow it, then try again, or scan a picture.' : 'No camera found. Scan a picture instead.', 8000); return; }
    video.srcObject = stream; await video.play().catch(() => {}); track = stream.getVideoTracks()[0];
    try { devices = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput'); if (devIdx < 0) devIdx = Math.max(0, devices.findIndex(d => d.deviceId === track.getSettings().deviceId)); } catch (e) {}
    $('#sc-flip').hidden = devices.length < 2; $('#sc-torch').hidden = !track.getCapabilities?.().torch; $('#sc-start').hidden = true; $('#sc-stop').hidden = false; $('#sc-idle').hidden = true; root.querySelector('.sc-view').classList.add('on');
    await zxing(); loop(); }
  function stop(){ clearTimeout(timer); timer = 0; if (stream) stream.getTracks().forEach(t => t.stop()); stream = track = null; video.srcObject = null;
    if ($('#sc-start')) { $('#sc-start').hidden = false; $('#sc-stop').hidden = true; $('#sc-torch').hidden = true; $('#sc-flip').hidden = true; $('#sc-idle').hidden = false; root.querySelector('.sc-view').classList.remove('on'); ov.getContext('2d').clearRect(0, 0, ov.width, ov.height); } }
  const grab = document.createElement('canvas');
  async function loop(){ if (!stream || !root.isConnected || root.offsetParent === null) { stop(); return; } if (busy || paused || video.readyState < 2) { timer = setTimeout(loop, 120); return; }
    busy = true; try { const w = video.videoWidth, h = video.videoHeight, k = Math.min(1, 1280 / Math.max(w, h)); grab.width = Math.round(w * k); grab.height = Math.round(h * k);
      const g = grab.getContext('2d', { willReadFrequently: true }); g.drawImage(video, 0, 0, grab.width, grab.height);
      const res = (await zx.readBarcodes(g.getImageData(0, 0, grab.width, grab.height), { tryHarder: true, maxNumberOfSymbols: 4, formats: [] })).filter(r => r.isValid && r.text);
      drawBoxes(res, k);
      if (res.length) { const key = res.map(r => r.text).join('\n'); if (key !== last || Date.now() - lastAt > 4000) { last = key; beep(); show(res); } lastAt = Date.now(); } }
    catch (e) { console.warn('scan', e); } finally { busy = false; } timer = setTimeout(loop, 140); }
  function drawBoxes(res, k){ ov.width = video.clientWidth; ov.height = video.clientHeight; const g = ov.getContext('2d'); g.clearRect(0, 0, ov.width, ov.height); if (!res.length) return;
    const vw = video.videoWidth * k, vh = video.videoHeight * k, s = Math.max(ov.width / vw, ov.height / vh), dx = (ov.width - vw * s) / 2, dy = (ov.height - vh * s) / 2;
    g.lineWidth = 4; g.strokeStyle = '#22c55e'; g.fillStyle = 'rgba(34,197,94,.18)';
    for (const r of res) { const p = r.position, pts = [p.topLeft, p.topRight, p.bottomRight, p.bottomLeft]; g.beginPath(); pts.forEach((q, i) => g[i ? 'lineTo' : 'moveTo'](q.x * s + dx, q.y * s + dy)); g.closePath(); g.fill(); g.stroke(); } }
  $('#sc-start').onclick = start; $('#sc-stop').onclick = stop;
  $('#sc-flip').onclick = () => { devIdx = (devIdx + 1) % devices.length; start(); };
  $('#sc-torch').onclick = async e => { const on = e.currentTarget.getAttribute('aria-pressed') !== 'true'; try { await track.applyConstraints({ advanced: [{ torch: on }] }); e.currentTarget.setAttribute('aria-pressed', String(on)); } catch (x) { K.status('The light can\'t be switched on here.'); } };
  document.addEventListener('visibilitychange', () => { if (document.hidden && stream) stop(); });

  /* ---------- pictures and PDF pages ---------- */
  async function scanBlob(blob, name){ const z = await zxing(); const res = (await z.readBarcodes(blob, { tryHarder: true, maxNumberOfSymbols: 16, formats: [] })).filter(r => r.isValid && r.text);
    if (!res.length) { K.status(`No code found in ${name || 'that picture'}. Try a sharper, closer picture.`, 6000); return 0; } beep(); show(res, name); return res.length; }
  $('#sc-file').onchange = async e => { const fs = [...e.target.files]; e.target.value = ''; let n = 0; for (const f of fs) n += await scanBlob(f, f.name); if (n) K.status(`Found ${n} code${n > 1 ? 's' : ''}.`); };
  const drop = $('#sc-drop'); drop.ondragover = e => { e.preventDefault(); drop.classList.add('on'); }; drop.ondragleave = () => drop.classList.remove('on');
  drop.ondrop = e => { e.preventDefault(); drop.classList.remove('on'); [...e.dataTransfer.files].filter(f => f.type.startsWith('image/')).forEach(f => scanBlob(f, f.name)); };
  root.addEventListener('paste', e => { const f = [...(e.clipboardData?.files || [])].find(f => f.type.startsWith('image/')); if (f) { e.preventDefault(); scanBlob(f, 'pasted picture'); } });
  $('#sc-pdf').onclick = () => K.busy('Scanning the PDF…', async () => { const T = window.termite, pdf = T.pdf?.(); if (!pdf) { K.status('Open a PDF in the PDF tab first.'); return; }
    const v = T.viewer(), n = v.currentPageNumber || 1, page = await pdf.getPage(n), vp = page.getViewport({ scale: 2.5 }), c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
    await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise; const b = await new Promise(r => c.toBlob(r, 'image/png')); const k = await scanBlob(b, `PDF page ${n}`); if (k) K.status(`Found ${k} code${k > 1 ? 's' : ''} on page ${n}.`); });

  /* ---------- history ---------- */
  function drawHist(){ const f = ($('#hs-find').value || '').toLowerCase(), list = hist.filter(h => !f || h.text.toLowerCase().includes(f));
    $('#hs-list').innerHTML = list.length ? list.map((h, i) => `<div class="sc-hi"><div><b>${esc(classify(h.text, h.format).title)}</b> <span class="muted">${esc(FMT(h.format))} · ${new Date(h.t).toLocaleString()}</span><div class="sc-ht">${esc(h.text.slice(0, 300))}</div></div><button class="kb" data-h="${hist.indexOf(h)}" type="button">Open</button></div>`).join('') : '<p class="muted">Nothing scanned yet. Scans stay on this device.</p>'; }
  $('#hs-find').oninput = drawHist;
  $('#hs-list').onclick = e => { const b = e.target.closest('[data-h]'); if (!b) return; const h = hist[+b.dataset.h]; root.querySelector('[data-tab=scan]').click(); const out = $('#sc-results'); if (out.querySelector('.k-empty')) out.innerHTML = ''; out.prepend(card(h, 'history')); };
  $('#hs-csv').onclick = () => { const q = s => '"' + String(s).replace(/"/g, '""') + '"'; K.save(new Blob(['\ufeffWhen,Type,Format,Content\r\n' + hist.map(h => [new Date(h.t).toISOString(), classify(h.text, h.format).title, FMT(h.format), h.text].map(q).join(',')).join('\r\n')], { type: 'text/csv' }), 'scans.csv'); };
  $('#hs-clear').onclick = async () => { if (await K.confirm('Clear your scan history?', 'Clear')) { hist = []; keepH(); drawHist(); } };

  /* ---------- make a code ---------- */
  const F = { text: [['v', 'Text or link', 'https://example.com']], wifi: [['s', 'Network name'], ['p', 'Password'], ['t', 'Security', '', ['WPA', 'WEP', 'nopass']], ['h', 'Hidden network', '', ['false', 'true']]],
    contact: [['n', 'Full name'], ['o', 'Organisation'], ['tel', 'Phone (with country code)', '+1 246 555 0100'], ['em', 'Email'], ['url', 'Website'], ['adr', 'Address']],
    email: [['to', 'To'], ['sub', 'Subject'], ['body', 'Message']], phone: [['tel', 'Phone (with country code)', '+44 20 7946 0000']], whatsapp: [['tel', 'WhatsApp number (with country code)', '+234 803 000 0000'], ['msg', 'Message (optional)']], place: [['lat', 'Latitude', '13.0975'], ['lon', 'Longitude', '-59.6167']] };
  function fields(){ const k = $('#mk-kind').value; $('#mk-fields').innerHTML = F[k].map(([id, label, ph = '', opts]) => opts ? `<label class="kf"><span>${label}</span><select data-f="${id}">${opts.map(o => `<option>${o}</option>`).join('')}</select></label>` : `<label class="kf"><span>${label}</span>${id === 'v' || id === 'body' || id === 'adr' ? `<textarea data-f="${id}" rows="3" placeholder="${esc(ph)}"></textarea>` : `<input data-f="${id}" placeholder="${esc(ph)}">`}</label>`).join(''); }
  const val = id => ($('#mk-fields').querySelector(`[data-f="${id}"]`)?.value || '').trim(), qe = s => s.replace(/([\\;,:"])/g, '\\$1');
  function payload(){ const k = $('#mk-kind').value;
    if (k === 'text') return val('v');
    if (k === 'wifi') return val('s') ? `WIFI:T:${val('t')};S:${qe(val('s'))};P:${qe(val('p'))};H:${val('h')};;` : '';
    if (k === 'contact') return val('n') ? ['BEGIN:VCARD', 'VERSION:3.0', `FN:${val('n')}`, `N:${val('n').split(' ').slice(-1)[0]};${val('n').split(' ').slice(0, -1).join(' ')}`, val('o') && `ORG:${val('o')}`, val('tel') && `TEL:${val('tel')}`, val('em') && `EMAIL:${val('em')}`, val('url') && `URL:${val('url')}`, val('adr') && `ADR:;;${val('adr').replace(/\n/g, ', ')}`, 'END:VCARD'].filter(Boolean).join('\n') : '';
    if (k === 'email') return val('to') ? `mailto:${val('to')}?subject=${encodeURIComponent(val('sub'))}&body=${encodeURIComponent(val('body'))}` : '';
    if (k === 'phone') return val('tel') ? 'tel:' + val('tel').replace(/[^\d+]/g, '') : '';
    if (k === 'whatsapp') return val('tel') ? `https://wa.me/${val('tel').replace(/\D/g, '')}${val('msg') ? '?text=' + encodeURIComponent(val('msg')) : ''}` : '';
    if (k === 'place') return val('lat') && val('lon') ? `geo:${val('lat')},${val('lon')}` : ''; return ''; }
  let made = null, mt = 0;
  async function make(){ clearTimeout(mt); mt = setTimeout(async () => { const text = payload(), fmt = $('#mk-fmt').value; if (!text) { $('#mk-out').innerHTML = '<div class="k-empty">Fill in the details to make a code.</div>'; made = null; $('#mk-info').textContent = ''; return; }
    try { const z = await zxing(); const w = await z.writeBarcode(text, { format: fmt, scale: 8, options: fmt === 'QRCode' ? 'ecLevel=' + $('#mk-ec').value : '', addHRT: /^(EAN|UPC|Code|ITF)/.test(fmt) });
      if (w.error) throw new Error(w.error); made = { svg: colour(w.svg), text, fmt }; $('#mk-out').innerHTML = made.svg + ($('#mk-cap').value ? `<div class="sc-cap">${esc($('#mk-cap').value)}</div>` : '');
      $('#mk-info').textContent = `${FMT(fmt)} · ${text.length} characters`; }
    catch (e) { made = null; $('#mk-out').innerHTML = `<div class="sc-warn">⚠ ${esc(/EAN|UPC|ITF/.test(fmt) ? 'That type only takes digits of the right length.' : String(e.message || e))}</div>`; } }, 200); }
  const colour = svg => svg.replace(/fill="#?(000000|black|#000)"/gi, `fill="${$('#mk-fg').value}"`).replace(/<svg([^>]*)>/, `<svg$1 style="background:${$('#mk-bg').value}"><rect width="100%" height="100%" fill="${$('#mk-bg').value}"/>`);
  async function png(){ if (!made) throw new Error('Make a code first.'); const img = new Image(), url = URL.createObjectURL(new Blob([made.svg], { type: 'image/svg+xml' })); img.src = url; await img.decode();
    const cap = $('#mk-cap').value, scale = Math.max(1, Math.round(1200 / Math.max(img.naturalWidth, img.naturalHeight))), c = document.createElement('canvas'); c.width = img.naturalWidth * scale; c.height = img.naturalHeight * scale + (cap ? 90 : 0);
    const g = c.getContext('2d'); g.fillStyle = $('#mk-bg').value; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingEnabled = false; g.drawImage(img, 0, 0, c.width, img.naturalHeight * scale); URL.revokeObjectURL(url);
    if (cap) { g.fillStyle = $('#mk-fg').value; g.font = '600 44px system-ui, sans-serif'; g.textAlign = 'center'; g.fillText(cap, c.width / 2, c.height - 32, c.width - 40); }
    return new Promise(r => c.toBlob(r, 'image/png')); }
  $('#mk-kind').onchange = () => { fields(); make(); }; fields();
  for (const id of ['#mk-fmt', '#mk-ec', '#mk-fg', '#mk-bg', '#mk-cap']) $(id).oninput = make; $('#mk-fields').oninput = make;
  const name = () => (made?.text.replace(/^https?:\/\//, '').replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 30) || 'code').replace(/-+$/, '');
  $('#mk-png').onclick = () => K.busy('Saving…', async () => K.save(await png(), `qr-${name()}.png`));
  $('#mk-svg').onclick = () => { if (made) K.save(new Blob([made.svg], { type: 'image/svg+xml' }), `qr-${name()}.svg`); };
  $('#mk-share').onclick = () => made && K.share({ name: 'Code', text: made.text, make: { png: { label: 'Picture (PNG)', build: async () => ({ blob: await png(), filename: `qr-${name()}.png` }) } } });
  $('#mk-word').onclick = () => K.busy('Preparing…', async () => { const b = await png(), url = await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); }); K.openInWord(`<p style="text-align:center"><img src="${url}" style="width:6cm"></p>`, 'Code'); });
  $('#mk-test').onclick = () => K.busy('Checking…', async () => { const z = await zxing(), r = (await z.readBarcodes(await png(), { tryHarder: true })).filter(x => x.isValid); K.status(r.length && (r[0].text === made.text || (/^(EAN|UPC|ITF)/.test(made.fmt) && r[0].text.startsWith(made.text))) ? '✓ It scans correctly.' : '⚠ It didn\'t scan back. Use more contrast between the colours.', 6000); });

  return { stop, scanBlob, classify, make, get history(){ return hist; } };
}
