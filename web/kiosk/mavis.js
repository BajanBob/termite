// Kiosk · Mavis Scribe: snap or choose a picture, and Mavis looks at it, then writes a descriptive essay, a story,
// a film or video script (or a poem, post, report…) in any language, and makes a cinematic picture to go with it.
// Send the lot by WhatsApp or email, or keep it as a Word or PDF document.
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const STORE = 'termite.mavis.v1';
const KINDS = {
  essay:  ['Descriptive essay', 'a vivid descriptive essay with a title, an engaging opening, body paragraphs rich in sensory detail (sight, sound, smell, touch, feeling) and a reflective conclusion'],
  story:  ['Short story', 'an original short story inspired by the picture, with a title, characters, a setting, a turning point and a satisfying ending'],
  film:   ['Film script (screenplay)', 'a short film scene in standard screenplay format: a title line, scene headings (INT./EXT. PLACE - TIME), action lines in present tense, CHARACTER NAMES in capitals on their own line before dialogue, and (parentheticals) where useful'],
  video:  ['Video / voice-over script', 'a video script in two parts per beat: SHOT (what we see, drawn from the picture) and VOICE-OVER (what is said), with timings, ending with a call to action'],
  social: ['Social media post', 'an engaging social media post with a hook, 3 short paragraphs, a call to action and 5 relevant hashtags'],
  poem:   ['Poem', 'an original poem with a title'],
  report: ['News report', 'a neutral news-style report with a headline, a standfirst and short paragraphs (who, what, where, when, why); say clearly where details are not known instead of inventing them'],
  product:['Product / listing description', 'a persuasive product or property listing description with a headline, key features as bullet points and a closing line'],
  caption:['Caption & alt text', 'a one-line caption, a longer caption, and accessible alt text for people who use screen readers'] };
const LENGTHS = { short: ['Short (about 150 words)', 150], medium: ['Medium (about 400 words)', 400], long: ['Long (about 900 words)', 900] };
const TONES = ['Warm', 'Dramatic', 'Inspirational', 'Nostalgic', 'Humorous', 'Suspenseful', 'Formal', 'Romantic', 'Mysterious', 'Child-friendly'];
const STYLES = {
  teal:   { name: 'Blockbuster (teal & orange)', ai: 'cinematic blockbuster film still, anamorphic lens, teal and orange colour grade, shallow depth of field, volumetric light' },
  golden: { name: 'Golden hour epic', ai: 'epic cinematic wide shot at golden hour, warm sunlight, lens flare, rich contrast, film grain' },
  noir:   { name: 'Film noir (black & white)', ai: 'film noir still, high-contrast black and white, hard shadows, venetian-blind light, 1940s mood' },
  vintage:{ name: 'Vintage film', ai: '1970s 35mm film still, faded colours, warm cast, soft grain, nostalgic' },
  neon:   { name: 'Neon night (sci-fi)', ai: 'neon-lit cinematic night scene, cyan and magenta light, rain reflections, futuristic, moody' },
  poster: { name: 'Movie poster', ai: 'dramatic theatrical movie poster key art, bold composition, cinematic lighting, space for a title at the bottom' } };
const LANGS = ['Same as my device', 'Afrikaans', 'Amharic', 'Arabic', 'Bengali', 'Chinese (Simplified)', 'Chinese (Traditional)', 'Czech', 'Danish', 'Dutch', 'English', 'Filipino', 'Finnish', 'French', 'German', 'Greek', 'Gujarati', 'Haitian Creole', 'Hausa', 'Hebrew', 'Hindi', 'Hungarian', 'Igbo', 'Indonesian', 'Italian', 'Jamaican Patois', 'Japanese', 'Kannada', 'Korean', 'Malay', 'Malayalam', 'Marathi', 'Nepali', 'Norwegian', 'Papiamento', 'Persian', 'Polish', 'Portuguese', 'Punjabi', 'Romanian', 'Russian', 'Serbian', 'Sinhala', 'Somali', 'Spanish', 'Swahili', 'Swedish', 'Tagalog', 'Tamil', 'Telugu', 'Thai', 'Turkish', 'Ukrainian', 'Urdu', 'Vietnamese', 'Yoruba', 'Zulu'];

export function mavis(root, K){
  const $ = s => root.querySelector(s);
  let st = { kind: 'essay', len: 'medium', tone: 'Warm', lang: LANGS[0], style: 'teal', how: 'grade', titleOn: true, send: 'pdf' };
  try { st = { ...st, ...JSON.parse(localStorage.getItem(STORE) || '{}') }; } catch (e) {}
  const keep = () => { try { localStorage.setItem(STORE, JSON.stringify(st)); } catch (e) {} };
  let photo = null, photoUrl = '', seen = '', written = { title: '', text: '' }, cine = null, tagline = '';   // photo: ImageBitmap/HTMLImageElement; cine: canvas

  root.innerHTML = `<div class="k-head"><div><h2>Mavis Scribe</h2><p>Snap or choose a picture. Mavis looks at it, writes a descriptive essay, a story or a film script from it in any language, and makes a cinematic picture to match. Send it all by WhatsApp or email.</p></div></div>
  <div class="ms-need" id="ms-need" hidden><b>Mavis needs an AI to write.</b> The quickest free one is Google Gemini: it writes and can see pictures. Get a free key at <b>aistudio.google.com/apikey</b> (sign in with Google, press Create API key, copy it), then paste it in AI settings and switch Gemini on. Groq (console.groq.com/keys) and OpenRouter are free too.<br><button class="kb primary" id="ms-setup" type="button">Open AI settings</button></div>
  <div class="k-split ms">
    <div class="k-form">
      <div class="k-card"><h4>1 · Picture</h4>
        <div class="kf-row"><label class="kb primary">📷 Take a photo<input type="file" id="ms-cam" accept="image/*" capture="environment" hidden></label><button class="kb" id="ms-webcam" type="button" hidden>📷 Use the camera</button><label class="kb">🖼 Choose a picture<input type="file" id="ms-file" accept="image/*" hidden></label></div>
        <div class="ms-drop" id="ms-drop"><span class="muted">…or drop or paste a picture here</span></div>
        <label class="kf"><span>Anything Mavis should know? (who or what it is, the place, the occasion)</span><textarea id="ms-ctx" rows="2" placeholder="e.g. My grandmother's garden in St. Lucy, the morning after the rain"></textarea></label>
        <details class="ms-seen" id="ms-seenbox" hidden><summary><b>What Mavis sees</b> <span class="muted">(you can correct it)</span></summary><textarea id="ms-seen" rows="5"></textarea></details>
      </div>
      <div class="k-card"><h4>2 · Write</h4>
        <label class="kf"><span>What to write</span><select id="ms-kind">${Object.entries(KINDS).map(([k, [n]]) => `<option value="${k}"${k === st.kind ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
        <div class="kf-row"><label class="kf"><span>Length</span><select id="ms-len">${Object.entries(LENGTHS).map(([k, [n]]) => `<option value="${k}"${k === st.len ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
          <label class="kf"><span>Tone</span><select id="ms-tone">${TONES.map(t => `<option${t === st.tone ? ' selected' : ''}>${t}</option>`).join('')}</select></label></div>
        <div class="kf-row"><label class="kf"><span>Language</span><select id="ms-lang">${LANGS.map(t => `<option${t === st.lang ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
          <label class="kf"><span>For (optional)</span><input id="ms-aud" placeholder="e.g. Grade 6 class, Instagram, a film festival"></label></div>
        <button class="kb primary" id="ms-write" type="button">✍ Write it</button>
      </div>
      <div class="k-card"><h4>3 · Cinematic picture</h4>
        <label class="kf"><span>Look</span><select id="ms-style">${Object.entries(STYLES).map(([k, v]) => `<option value="${k}"${k === st.style ? ' selected' : ''}>${v.name}</option>`).join('')}</select></label>
        <label class="kf"><span>How</span><select id="ms-how"><option value="grade"${st.how === 'grade' ? ' selected' : ''}>Film-grade my photo (on this device, free)</option><option value="remix"${st.how === 'remix' ? ' selected' : ''}>Reimagine my photo with AI (Google Gemini key)</option><option value="new"${st.how === 'new' ? ' selected' : ''}>New AI scene from the picture (Venice AI or Gemini key)</option></select></label>
        <label class="ms-chk"><input type="checkbox" id="ms-titleon"${st.titleOn ? ' checked' : ''}> Put the title on the picture</label>
        <button class="kb primary" id="ms-cine" type="button">🎬 Make it cinematic</button>
      </div>
    </div>
    <div class="k-out">
      <div class="k-card ms-pics"><div class="ms-pic" id="ms-orig"><div class="k-empty">Your picture appears here.</div></div><div class="ms-pic" id="ms-cineout" hidden></div></div>
      <div class="k-card"><input id="ms-title" class="ms-titlein" placeholder="Title" aria-label="Title"><div id="ms-text" class="ms-text" contenteditable="true" spellcheck="true" data-ph="Mavis's writing appears here. You can edit it."></div><div class="muted" id="ms-count"></div></div>
      <div class="k-card"><h4>Send or keep</h4>
        <label class="kf"><span>Send as</span><select id="ms-send"><option value="pdf"${st.send === 'pdf' ? ' selected' : ''}>PDF document (picture + writing)</option><option value="docx"${st.send === 'docx' ? ' selected' : ''}>Word document (picture + writing)</option><option value="pic"${st.send === 'pic' ? ' selected' : ''}>Cinematic picture, writing in the message</option></select></label>
        <div class="kf-row ms-send"><button class="kb ms-wa" id="ms-wa" type="button">WhatsApp</button><button class="kb" id="ms-mail" type="button">✉ Email</button><button class="kb" id="ms-share" type="button">Share…</button></div>
        <div class="kf-row"><button class="kb" id="ms-savepic" type="button">Save picture</button><button class="kb" id="ms-savepdf" type="button">Save PDF</button><button class="kb" id="ms-savedoc" type="button">Save Word</button><button class="kb" id="ms-word" type="button">Open in Word</button><button class="kb" id="ms-copy" type="button">Copy text</button></div>
      </div>
    </div></div>`;

  const checkAI = async () => { try { $('#ms-need').hidden = (await K.ai.usable()).length > 0; } catch (e) {} };
  checkAI(); $('#ms-setup').onclick = () => K.go('ai'); root.addEventListener('focusin', () => { if (!$('#ms-need').hidden) checkAI(); });

  /* ---------- picture in ---------- */
  const isPhone = !!window.TermiteAndroid || /Android|iPhone|iPad/i.test(navigator.userAgent);
  if (!isPhone && navigator.mediaDevices?.getUserMedia) { $('#ms-webcam').hidden = false; $('#ms-cam').parentElement.style.display = 'none'; }
  async function usePicture(blob, name = 'picture'){
    if (!blob || !/^image\//.test(blob.type || 'image/')) { K.status('That isn\'t a picture.'); return; }
    try { const url = URL.createObjectURL(blob), im = new Image(); im.src = url; await im.decode();
      if (photoUrl) URL.revokeObjectURL(photoUrl); photo = im; photoUrl = url; seen = ''; cine = null;
      $('#ms-orig').innerHTML = `<img src="${url}" alt="Your picture">`; $('#ms-cineout').hidden = true; $('#ms-seenbox').hidden = true; $('#ms-seen').value = '';
      K.status('Got it. Now press Write it, or Make it cinematic.', 4000); }
    catch (e) { K.status('Couldn\'t open that picture (' + (e.message || e) + '). Try a JPG or PNG.', 8000); } }
  for (const id of ['#ms-cam', '#ms-file']) $(id).onchange = e => { usePicture(e.target.files[0]); e.target.value = ''; };
  const drop = $('#ms-drop');
  drop.ondragover = e => { e.preventDefault(); drop.classList.add('on'); }; drop.ondragleave = () => drop.classList.remove('on');
  drop.ondrop = e => { e.preventDefault(); drop.classList.remove('on'); const f = [...e.dataTransfer.files].find(f => f.type.startsWith('image/')); if (f) usePicture(f); };
  root.addEventListener('paste', e => { const f = [...(e.clipboardData?.files || [])].find(f => f.type.startsWith('image/')); if (f) { e.preventDefault(); usePicture(f); } });
  $('#ms-webcam').style.display = $('#ms-webcam').hidden ? 'none' : '';
  $('#ms-webcam').onclick = async () => {
    let stream; try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } } }); }
    catch (e) { K.status('No camera is available, or it was blocked. Choose a picture instead.', 7000); return; }
    const d = document.createElement('dialog'); d.className = 'ms-camdlg'; d.innerHTML = `<video autoplay playsinline muted></video><div class="kf-row"><button class="kb" data-x type="button">Cancel</button><button class="kb primary" data-snap type="button">📷 Take photo</button></div>`;
    document.body.append(d); const v = d.querySelector('video'); v.srcObject = stream; d.showModal();
    const end = () => { stream.getTracks().forEach(t => t.stop()); d.close(); d.remove(); };
    d.querySelector('[data-x]').onclick = end; d.oncancel = end;
    d.querySelector('[data-snap]').onclick = () => { const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d').drawImage(v, 0, 0); c.toBlob(b => { end(); usePicture(b, 'photo.jpg'); }, 'image/jpeg', .92); };
  };

  /* ---------- settings ---------- */
  for (const [id, k] of [['#ms-kind', 'kind'], ['#ms-len', 'len'], ['#ms-tone', 'tone'], ['#ms-lang', 'lang'], ['#ms-style', 'style'], ['#ms-how', 'how'], ['#ms-send', 'send']]) $(id).onchange = e => { st[k] = e.target.value; keep(); };
  $('#ms-titleon').onchange = e => { st.titleOn = e.target.checked; keep(); if (cine) makeCinematic(); };
  const lang = () => st.lang === LANGS[0] ? (new Intl.DisplayNames(['en'], { type: 'language' }).of((navigator.language || 'en').split('-')[0]) || 'English') : st.lang;

  /* ---------- seeing the picture (vision AI) ---------- */
  const scaled = (max, q = .85) => { const k = Math.min(1, max / Math.max(photo.naturalWidth, photo.naturalHeight)), c = document.createElement('canvas'); c.width = Math.round(photo.naturalWidth * k); c.height = Math.round(photo.naturalHeight * k); c.getContext('2d').drawImage(photo, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', q); };
  const VISION = { openai: 'gpt-6.2-sol', venice: 'mistral-31-24b', groq: 'meta-llama/llama-4-scout-17b-16e-instruct', gemini: 'gemini-2.5-flash' };
  async function see(){
    if (seen) return seen; if (!photo) throw new Error('Take or choose a picture first.');
    const ask = `Describe this picture in rich, accurate detail for a writer who cannot see it: the setting, people (appearance, clothing, expressions; don't guess identities), objects, colours, light, time of day, weather, mood, any visible text, and small telling details. Then list 5 sensory impressions it suggests. Only describe what is really there.${$('#ms-ctx').value.trim() ? `\nThe owner says: ${$('#ms-ctx').value.trim()}` : ''}`;
    const data = scaled(1280), b64 = data.split(',')[1], A = K.ai, S = A.settings(), errs = [];
    for (const id of await A.usable()) {
      try {
        if (id === 'here') { const s = await A.claudeHere(); if (!(await s.limits?.())?.images) continue; const blob = await (await fetch(data)).blob(); seen = (await s(ask, { images: [blob], modelTier: 'default', cache: false })).text; }
        else if (id === 'claude') { const r = await A.http('https://api.anthropic.com/v1/messages', { headers: { 'content-type': 'application/json', 'x-api-key': S.p.claude.key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
            body: JSON.stringify({ model: S.p.claude.model || 'claude-sonnet-5-5', max_tokens: 1200, messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: b64 } }, { type: 'text', text: ask }] }] }) });
          const j = JSON.parse(r.text); if (r.status >= 400) throw new Error(j.error?.message || r.status); seen = (j.content || []).filter(x => x.type === 'text').map(x => x.text).join(''); }
        else if (VISION[id] || id === 'openrouter') { const base = A.PROVIDERS[id].base.replace(/\/$/, ''), model = id === 'gemini' ? (/gemini/.test(S.p.gemini.model) ? S.p.gemini.model : VISION.gemini) : id === 'openrouter' ? 'google/gemma-3-27b-it:free' : id === 'openai' ? (S.p.openai.model || VISION.openai) : VISION[id];
          const msgs = [{ role: 'user', content: [{ type: 'text', text: ask }, { type: 'image_url', image_url: { url: data } }] }];
          const r = await A.http(base + '/chat/completions', { headers: { 'content-type': 'application/json', authorization: 'Bearer ' + S.p[id].key }, body: JSON.stringify(id === 'openai' ? A.chatBody(id, model, msgs, 1200) : { model, max_tokens: 1200, messages: msgs }) });
          const j = JSON.parse(r.text); if (r.status >= 400 || j.error) throw new Error(j.error?.message || r.status); seen = j.choices?.[0]?.message?.content || ''; }
        else continue;
        if (seen.trim()) { seen = seen.trim(); $('#ms-seen').value = seen; $('#ms-seenbox').hidden = false; return seen; }
      } catch (e) { errs.push(A.nameOf(id) + ': ' + (e.message || e)); }
    }
    // No AI service that can see pictures: describe it on this device (free, private), plus the owner's words and what the device can measure.
    const own = $('#ms-ctx').value.trim(); let cap = '';
    try { cap = await caption(scaled(512, .9)); } catch (e) { errs.push('On this device: ' + (e.message || e)); }
    if (!own && !cap) throw new Error('Mavis couldn\'t see the picture' + (errs.length ? ` (${errs.at(-1)})` : '') + '. Write a sentence about it in "Anything Mavis should know?", or add a free Google Gemini key in AI settings.');
    seen = [cap && `The picture shows ${cap.replace(/\s+\.?$/, '')}.`, own, `(Measured from the photo: ${measure()})`].filter(Boolean).join('\n'); $('#ms-seen').value = seen; $('#ms-seenbox').hidden = false; return seen; }
  let vw = null, vseq = 0; const vwait = {};
  function caption(dataUrl){ return new Promise((res, rej) => {
    if (!vw) { vw = new Worker(new URL('../vision-worker.js', import.meta.url), { type: 'module' });
      vw.onmessage = ({ data: d }) => { if (d.type === 'progress') { if (d.all) K.status(`Mavis is learning to see, on this device (once): ${Math.round(d.got / d.all * 100)}% of ${Math.round(d.all / 1048576)} MB…`, 0); return; } const w = vwait[d.id]; if (!w) return; delete vwait[d.id]; d.type === 'error' ? w.rej(new Error(d.error)) : w.res(d.text); };
      vw.onerror = e => { for (const k in vwait) { vwait[k].rej(new Error(e.message || 'The picture describer couldn\'t start')); delete vwait[k]; } vw = null; }; }
    const id = ++vseq; vwait[id] = { res, rej }; K.status('Mavis is looking at the picture on this device…', 0); vw.postMessage({ id, image: dataUrl, local: window.__termiteModels || '' }); }); }
  function measure(){ const c = document.createElement('canvas'); c.width = 48; c.height = 48; const g = c.getContext('2d'); g.drawImage(photo, 0, 0, 48, 48); const d = g.getImageData(0, 0, 48, 48).data; let r = 0, gg = 0, b = 0, L = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; L += .2126 * d[i] + .7152 * d[i + 1] + .0722 * d[i + 2]; } const n = d.length / 4; r /= n; gg /= n; b /= n; L /= n;
    const hue = b > r && b > gg ? 'cool blue tones' : gg > r && gg > b ? 'green tones' : r > b + 20 ? 'warm tones' : 'neutral tones';
    return `${L < 70 ? 'dark, low-light' : L > 180 ? 'bright, airy' : 'balanced light'}, mostly ${hue}, ${photo.naturalWidth > photo.naturalHeight ? 'landscape' : 'portrait'} framing`; }
  $('#ms-seen').oninput = e => { seen = e.target.value; };

  /* ---------- writing ---------- */
  const textEl = $('#ms-text'), titleEl = $('#ms-title');
  const count = () => { const w = (textEl.innerText.match(/\S+/g) || []).length; $('#ms-count').textContent = w ? `${w} words` : ''; };
  textEl.oninput = () => { written.text = textEl.innerText; count(); }; titleEl.oninput = () => { written.title = titleEl.value; if (cine && st.titleOn) clearTimeout(titleEl._t), titleEl._t = setTimeout(makeCinematic, 600); };
  function showText(){ titleEl.value = written.title; textEl.innerHTML = fmtHtml(written.text, true); count(); }
  $('#ms-write').onclick = () => K.busy('Mavis is looking at the picture…', async () => {
    if (!(await K.ai.usable()).length) { $('#ms-need').hidden = false; $('#ms-need').scrollIntoView({ behavior: 'smooth', block: 'start' }); throw new Error('Mavis needs an AI to write. Add a free Google Gemini key in AI settings (see the note at the top).'); }
    const desc = await see(); K.status('Mavis is writing…', 0);
    const [, brief] = KINDS[st.kind], words = LENGTHS[st.len][1], aud = $('#ms-aud').value.trim(), ctx = $('#ms-ctx').value.trim();
    const r = await K.ai.ask(`You are Mavis, a gifted writer. Using the picture described below, write ${brief}.
Language: ${lang()} (write everything, including the title, in this language).
Tone: ${st.tone}. Length: about ${words} words.${aud ? `\nAudience: ${aud}.` : ''}${ctx ? `\nWhat the owner says about it: ${ctx}` : ''}
Stay true to what is in the picture; don't name real people unless the owner did.
Reply in this exact form:
TITLE: <title>
TAGLINE: <a short cinematic tagline, max 8 words>
---
<the writing>

PICTURE:
${desc}`, { maxTokens: Math.max(1500, words * 3) });
    const t = r.text.trim(), cut = t.indexOf('\n---');
    const head = cut > 0 ? t.slice(0, cut) : '', body = cut > 0 ? t.slice(cut + 4).trim() : t;
    written = { title: (head.match(/TITLE:\s*(.+)/i) || [, ''])[1].replace(/^[*#"\s]+|[*"\s]+$/g, '') || KINDS[st.kind][0], text: body.replace(/^\s*-{3,}\s*/, '') };
    tagline = (head.match(/TAGLINE:\s*(.+)/i) || [, ''])[1].replace(/^[*"\s]+|[*"\s]+$/g, '');
    showText(); K.status(`Written with ${r.by}. Edit anything you like.`, 6000);
    if (cine && st.titleOn) makeCinematic();
  });

  /* ---------- cinematic picture ---------- */
  function cover(g, img, W, H){ const s = Math.max(W / img.width, H / img.height), w = img.width * s, h = img.height * s; g.drawImage(img, (W - w) / 2, (H - h) / 2, w, h); }
  function grade(c, style){ const g = c.getContext('2d', { willReadFrequently: true }), W = c.width, H = c.height, im = g.getImageData(0, 0, W, H), d = im.data;
    const cl = v => v < 0 ? 0 : v > 255 ? 255 : v, sm = x => x * x * (3 - 2 * x);
    for (let i = 0; i < d.length; i += 4) { let r = d[i], gg = d[i + 1], b = d[i + 2]; const L = (.2126 * r + .7152 * gg + .0722 * b) / 255, sh = 1 - sm(Math.min(1, L * 1.6)), hi = sm(Math.max(0, (L - .45) / .55));
      if (style === 'noir') { let y = L * 255; y = cl((y - 128) * 1.45 + 128); r = gg = b = y; }
      else if (style === 'teal' || style === 'poster') { r = r - 28 * sh + 26 * hi; gg = gg + 6 * sh + 10 * hi; b = b + 30 * sh - 22 * hi; const y = L * 255; r = y + (r - y) * 1.15; gg = y + (gg - y) * 1.1; b = y + (b - y) * 1.15; r = (r - 128) * 1.12 + 128; gg = (gg - 128) * 1.12 + 128; b = (b - 128) * 1.12 + 128; }
      else if (style === 'golden') { r = r + 34 * hi + 10; gg = gg + 16 * hi + 2; b = b - 22 * hi - 10 * sh; r = (r - 128) * 1.08 + 128; gg = (gg - 128) * 1.06 + 128; b = (b - 128) * 1.04 + 128; }
      else if (style === 'vintage') { const y = L * 255; r = y + (r - y) * .7 + 18; gg = y + (gg - y) * .7 + 8; b = y + (b - y) * .6 - 8; r = 28 + r * .86; gg = 24 + gg * .86; b = 30 + b * .8; }
      else if (style === 'neon') { r = r + 40 * hi - 18 * sh; gg = gg - 10 * hi - 4 * sh; b = b + 46 * sh + 20 * hi; const y = L * 255; r = y + (r - y) * 1.35; gg = y + (gg - y) * 1.2; b = y + (b - y) * 1.35; r = (r - 128) * 1.15 + 120; gg = (gg - 128) * 1.15 + 116; b = (b - 128) * 1.15 + 128; }
      d[i] = cl(r); d[i + 1] = cl(gg); d[i + 2] = cl(b); }
    g.putImageData(im, 0, 0);
    // bloom: a soft glow from the highlights
    const s = document.createElement('canvas'); s.width = Math.max(1, W >> 2); s.height = Math.max(1, H >> 2); const sg = s.getContext('2d'); sg.filter = 'brightness(1.3) contrast(1.6) blur(6px)'; sg.drawImage(c, 0, 0, s.width, s.height);
    g.save(); g.globalCompositeOperation = 'screen'; g.globalAlpha = style === 'noir' ? .18 : .28; g.drawImage(s, 0, 0, W, H); g.restore();
    // vignette
    const v = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .35, W / 2, H / 2, Math.hypot(W, H) * .58); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, `rgba(0,0,0,${style === 'vintage' ? .45 : .6})`); g.fillStyle = v; g.fillRect(0, 0, W, H);
    // film grain
    const n = document.createElement('canvas'); n.width = 256; n.height = 256; const ng = n.getContext('2d'), nd = ng.createImageData(256, 256); for (let i = 0; i < nd.data.length; i += 4) { const x = Math.random() * 255; nd.data[i] = nd.data[i + 1] = nd.data[i + 2] = x; nd.data[i + 3] = style === 'vintage' ? 34 : 20; } ng.putImageData(nd, 0, 0);
    g.save(); g.globalCompositeOperation = 'overlay'; g.fillStyle = g.createPattern(n, 'repeat'); g.fillRect(0, 0, W, H); g.restore(); }
  function titles(c, poster){ if (!st.titleOn) return; const g = c.getContext('2d'), W = c.width, H = c.height, title = (titleEl.value || written.title || '').toUpperCase(), tag = tagline; if (!title) return;
    g.save(); g.textAlign = 'center'; g.fillStyle = '#f5f1e8'; g.shadowColor = 'rgba(0,0,0,.7)'; g.shadowBlur = W / 120;
    if (poster) { let fs = W / 9; g.font = `700 ${fs}px "Bebas Neue", "Oswald", Impact, "Arial Narrow", sans-serif`; while (g.measureText(title).width > W * .86 && fs > 12) { fs *= .92; g.font = `700 ${fs}px "Bebas Neue", "Oswald", Impact, "Arial Narrow", sans-serif`; }
      const grd = g.createLinearGradient(0, H * .55, 0, H); grd.addColorStop(0, 'rgba(0,0,0,0)'); grd.addColorStop(1, 'rgba(0,0,0,.85)'); g.shadowBlur = 0; g.fillStyle = grd; g.fillRect(0, H * .55, W, H * .45); g.fillStyle = '#f5f1e8'; g.shadowBlur = W / 120;
      g.fillText(title, W / 2, H * .87); if (tag) { g.font = `italic 400 ${fs * .34}px Georgia, "Times New Roman", serif`; g.fillText(tag, W / 2, H * .87 - fs * 1.1); } }
    else { const bar = H * .12; let fs = bar * .42; g.font = `600 ${fs}px Georgia, "Times New Roman", serif`; if ('letterSpacing' in g) g.letterSpacing = `${fs * .25}px`; while (g.measureText(title).width > W * .9 && fs > 10) { fs *= .92; g.font = `600 ${fs}px Georgia, "Times New Roman", serif`; }
      g.fillText(title, W / 2, H - bar * .45); if (tag) { if ('letterSpacing' in g) g.letterSpacing = '1px'; g.font = `italic 400 ${fs * .5}px Georgia, serif`; g.fillText(tag, W / 2, bar * .6); } }
    g.restore(); }
  function frame(img, style){ const poster = style === 'poster'; const W = poster ? 1200 : 1920, H = poster ? 1800 : 1080, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    if (poster) { cover(g, img, W, H); grade(c, style); }
    else { const bar = Math.round(H * .12), inner = document.createElement('canvas'); inner.width = W; inner.height = H - bar * 2; cover(inner.getContext('2d'), img, inner.width, inner.height); grade(inner, style); g.drawImage(inner, 0, bar); }   // 2.39:1 inside 16:9, with black bars
    titles(c, poster); return c; }
  async function aiImage(){ const A = K.ai, S = A.settings(), errs = [], STY = STYLES[st.style];
    const desc = await see().catch(() => $('#ms-ctx').value.trim());
    const pr = (await A.ask(`Write one image-generation prompt (max 90 words, English) for a ${STY.ai}. ${st.how === 'remix' ? 'Keep the same subject, people, composition and setting as the photo, and restyle it.' : 'Base the scene, subject and setting on this picture:'}\n${desc}\n${written.title ? 'Story title: ' + written.title : ''}\nNo text, letters or logos in the image. Reply with the prompt only.`, { maxTokens: 400 }).catch(() => ({ text: `${STY.ai}. ${desc}` }))).text.trim();
    const gem = S.p.gemini?.key, ven = S.p.venice?.key;
    const tryGemini = async withPhoto => { const parts = [{ text: (withPhoto ? 'Restyle this photo as: ' : '') + pr + (st.style === 'poster' ? ' Portrait 2:3 composition.' : ' Wide 16:9 cinematic composition.') }]; if (withPhoto) parts.push({ inline_data: { mime_type: 'image/jpeg', data: scaled(1280).split(',')[1] } });
      const r = await A.http('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent', { headers: { 'content-type': 'application/json', 'x-goog-api-key': gem }, body: JSON.stringify({ contents: [{ parts }], generationConfig: { responseModalities: ['IMAGE', 'TEXT'] } }) });
      const j = JSON.parse(r.text); if (r.status >= 400 || j.error) throw new Error(j.error?.message || r.status); const p = (j.candidates?.[0]?.content?.parts || []).find(x => x.inlineData || x.inline_data); if (!p) throw new Error('No picture came back (it may have been declined)');
      const id = p.inlineData || p.inline_data; return `data:${id.mimeType || id.mime_type || 'image/png'};base64,${id.data}`; };
    const tryVenice = async () => { for (const model of ['hidream', 'flux-dev', 'venice-sd35']) { const r = await A.http('https://api.venice.ai/api/v1/image/generate', { headers: { 'content-type': 'application/json', authorization: 'Bearer ' + ven }, body: JSON.stringify({ model, prompt: pr, width: st.style === 'poster' ? 832 : 1280, height: st.style === 'poster' ? 1248 : 720, format: 'png', safe_mode: true, return_binary: false, hide_watermark: true }) });
        let j = {}; try { j = JSON.parse(r.text); } catch (e) {} if (r.status < 400 && j.images?.[0]) return 'data:image/png;base64,' + j.images[0]; errs.push('Venice ' + model + ': ' + (j.error || r.status)); if (r.status === 401 || r.status === 402) break; } throw new Error(errs.at(-1)); };
    const order = st.how === 'remix' ? [gem && (() => tryGemini(true))] : [ven && tryVenice, gem && (() => tryGemini(false))];
    for (const f of order.filter(Boolean)) { try { return await f(); } catch (e) { errs.push(e.message || String(e)); } }
    throw new Error(order.filter(Boolean).length ? errs.join(' · ') : st.how === 'remix' ? 'Reimagining a photo needs a Google Gemini key in AI settings.' : 'New AI scenes need a Venice AI or Google Gemini key in AI settings.'); }
  async function makeCinematic(){ if (!photo) { K.status('Take or choose a picture first.'); return; }
    let src = photo;
    if (st.how !== 'grade') { K.status('Creating a new cinematic image…', 0);
      try { const url = await aiImage(); const im = new Image(); im.src = url; await im.decode(); src = im; src._ai = true; }
      catch (e) { K.status('AI image failed (' + (e.message || e) + '), so your photo was film-graded on this device instead.', 10000); src = photo; } }
    cine = frame(src, st.style); cine._ai = !!src._ai; $('#ms-cineout').hidden = false; $('#ms-cineout').innerHTML = ''; cine.className = 'ms-canvas'; $('#ms-cineout').append(cine);
    if (st.how === 'grade' || src._ai) K.status('Your cinematic picture is ready.', 4000); }
  $('#ms-cine').onclick = () => K.busy('Making it cinematic…', makeCinematic);

  /* ---------- the document ---------- */
  function fmtHtml(text, live){ const lines = String(text || '').replace(/\r/g, '').split('\n'), out = []; let para = [];
    const flush = () => { if (para.length) { out.push(`<p>${para.map(esc).join('<br>')}</p>`); para = []; } };
    const film = st.kind === 'film';
    for (const raw of lines) { const l = raw.trim(); if (!l) { flush(); continue; }
      const md = l.replace(/^\*\*(.+)\*\*$/, '$1');
      if (/^#{1,3}\s/.test(l)) { flush(); out.push(`<h3>${esc(l.replace(/^#+\s*/, ''))}</h3>`); continue; }
      if (film && /^(INT\.|EXT\.|INT\/EXT|I\/E)/i.test(md)) { flush(); out.push(`<p class="sc"><b>${esc(md.toUpperCase())}</b></p>`); continue; }
      if (film && md === md.toUpperCase() && /\p{Lu}/u.test(md) && md.length < 40 && !/[.!?]$/.test(md)) { flush(); out.push(`<p style="text-align:center;margin:12px 0 0"><b>${esc(md)}</b></p>`); continue; }
      if (film && /^\(.*\)$/.test(md)) { flush(); out.push(`<p style="text-align:center;margin:0"><i>${esc(md)}</i></p>`); continue; }
      if (/^[-•*]\s+/.test(l)) { flush(); out.push(`<ul><li>${esc(l.replace(/^[-•*]\s+/, ''))}</li></ul>`); continue; }
      para.push(md.replace(/\*\*/g, '')); }
    flush(); return out.join('').replace(/<\/ul><ul>/g, ''); }
  const picUrl = () => cine ? cine.toDataURL('image/jpeg', .9) : photo ? scaled(1600, .9) : '';
  const docName = () => (titleEl.value || written.title || 'Mavis Scribe').replace(/[^\p{L}\p{N} _.-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Mavis Scribe';
  const docHtml = () => `<h1>${esc(titleEl.value || written.title || 'Untitled')}</h1>${tagline ? `<p><i>${esc(tagline)}</i></p>` : ''}${picUrl() ? `<p style="text-align:center"><img src="${picUrl()}" alt="${esc(titleEl.value || 'Picture')}" style="max-width:100%"></p>` : ''}${fmtHtml(textEl.innerText)}<p style="color:#888;font-size:9pt">${esc(KINDS[st.kind][0])} written with Mavis Scribe in Termite</p>`;
  async function build(kind){ if (!textEl.innerText.trim() && !photo) throw new Error('Take a picture and write something first.');
    if (kind === 'pic') { if (!cine && !photo) throw new Error('No picture yet.'); const c = cine || (() => { const x = document.createElement('canvas'); x.width = photo.naturalWidth; x.height = photo.naturalHeight; x.getContext('2d').drawImage(photo, 0, 0); return x; })(); const b = await new Promise(r => c.toBlob(r, 'image/jpeg', .92)); return { blob: b, filename: docName() + '.jpg' }; }
    const T = window.termite, ed = document.querySelector('#doc'), keepHtml = ed.innerHTML, nameEl = document.querySelector('#w-name'), keepName = nameEl?.value;
    T.writer.load(docHtml(), docName() + '.docx');
    try { let blob = kind === 'pdf' ? await T.writer.pdfBlob() : await T.writer.docxBlob(); try { blob = await (await import('../privacy.js')).cleanBlob(blob, docName()); } catch (e) {} return { blob, filename: docName() + (kind === 'pdf' ? '.pdf' : '.docx') }; }
    finally { ed.innerHTML = keepHtml; if (nameEl && keepName != null) { nameEl.value = keepName; nameEl.dispatchEvent(new Event('change')); } } }
  const message = full => { const t = titleEl.value || written.title, body = textEl.innerText.trim(); return full ? `*${t}*\n\n${body}` : `${t}${tagline ? ' — ' + tagline : ''}\n\n${body.split(/\n\s*\n/)[0].slice(0, 400)}${body.length > 400 ? '…' : ''}`; };
  const send = to => K.busy('Preparing…', async () => { const S = await import('../sendto.js'); const { blob, filename } = await build(st.send);
    const full = st.send === 'pic';   // the picture travels alone, so the writing goes in the message
    if (to === 'wa') await S.whatsapp(blob, filename, message(full)); else await S.email(blob, filename, titleEl.value || written.title || 'From Mavis Scribe', message(full).replace(/^\*(.+)\*$/m, '$1')); });
  $('#ms-wa').onclick = () => send('wa'); $('#ms-mail').onclick = () => send('mail');
  $('#ms-share').onclick = () => K.share({ name: docName(), text: message(true).replace(/^\*(.+)\*$/m, '$1'), make: { pdf: { label: 'PDF', build: () => build('pdf') }, docx: { label: 'Word', build: () => build('docx') }, pic: { label: 'Picture', build: () => build('pic') } } });
  const saveAs = k => K.busy('Preparing…', async () => { const { blob, filename } = await build(k); await K.save(blob, filename); });
  $('#ms-savepic').onclick = () => saveAs('pic'); $('#ms-savepdf').onclick = () => saveAs('pdf'); $('#ms-savedoc').onclick = () => saveAs('docx');
  $('#ms-word').onclick = () => { if (!textEl.innerText.trim()) { K.status('Write something first.'); return; } K.openInWord(docHtml(), docName()); };
  $('#ms-copy').onclick = async () => { try { await navigator.clipboard.writeText(message(true).replace(/^\*(.+)\*$/m, '$1')); K.status('Copied.'); } catch (e) { K.status('Copying was blocked here.'); } };

  return { usePicture, get state(){ return { seen, written, tagline, cine: !!cine }; }, frame, makeCinematic, build };
}
