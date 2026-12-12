// Kiosk Meetings: record Zoom, Teams, Google Meet, Webex or any call, then get a transcript and AI notes.
// On Windows, Termite records "this computer's sound" (what every meeting app plays) plus your microphone,
// as two separate tracks, so the transcript can tell "You" from "Others". Transcription uses Groq's free Whisper.
// Recording is always visible (a red bar stays on screen) and starts only after you confirm people know.
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const RATE = 16000, CHUNK_SEC = 120, IMPORT_CHUNK_SEC = 600;
const desk = !!window.termiteNet?.meetingsRunning, platform = window.termiteNet?.platform || '', android = !!window.TermiteAndroid;
const winDesk = desk && platform === 'win32';
const fmt = s => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
const LANGS = [['', 'Detect automatically'], ['en', 'English'], ['es', 'Spanish'], ['fr', 'French'], ['pt', 'Portuguese'], ['de', 'German'], ['nl', 'Dutch'], ['it', 'Italian'], ['hi', 'Hindi'], ['zh', 'Chinese'], ['ar', 'Arabic']];
const NOTICE = 'Heads up: I\'m recording this meeting and making a transcript with Termite, for my notes. Let me know if you\'d rather I didn\'t.';
const PREFS = 'termite.meetings.v1';

/* ---------- storage: meetings stay on this device ---------- */
const db = (() => {
  let p; const open = () => p ||= new Promise((res, rej) => { const r = indexedDB.open('termite-meetings', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('m', { keyPath: 'id' }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const tx = async (mode, fn) => { const d = await open(); return new Promise((res, rej) => { const t = d.transaction('m', mode); const q = fn(t.objectStore('m')); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); }); };
  return { put: m => tx('readwrite', s => s.put(m)), del: id => tx('readwrite', s => s.delete(id)), get: id => tx('readonly', s => s.get(id)), all: () => tx('readonly', s => s.getAll()) };
})();

/* ---------- audio helpers ---------- */
function wav(samples){
  const b = new ArrayBuffer(44 + samples.length * 2), v = new DataView(b), w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, samples.length * 2, true);
  for (let i = 0, o = 44; i < samples.length; i++, o += 2) { const x = Math.max(-1, Math.min(1, samples[i])); v.setInt16(o, x < 0 ? x * 0x8000 : x * 0x7fff, true); }
  return new Uint8Array(b);
}
const concat = parts => { const n = parts.reduce((a, p) => a + p.length, 0), out = new Float32Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
/** How much of a chunk is speech-loud: 0..1. Silent chunks are skipped (Whisper invents words on silence). */
function voiced(s){ const win = 1600; let loud = 0, n = 0; for (let i = 0; i + win <= s.length; i += win) { let e = 0; for (let j = i; j < i + win; j++) e += s[j] * s[j]; if (Math.sqrt(e / win) > 0.012) loud++; n++; } return n ? loud / n : 0; }
const toB64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const words = t => new Set(String(t).toLowerCase().match(/[\p{L}\p{N}']+/gu) || []);
function similar(a, b){ const A = words(a), B = words(b); if (!A.size || !B.size) return 0; let n = 0; for (const x of A) if (B.has(x)) n++; return n / Math.min(A.size, B.size); }

export function meetings(root, K){
  const T = window.termite, ai = K.ai, $ = s => root.querySelector(s);
  let prefs = { lang: '', vocab: '', watch: true, src: winDesk ? 'system' : 'mic' };
  try { prefs = { ...prefs, ...JSON.parse(localStorage.getItem(PREFS) || '{}') }; } catch (e) {}
  const keepPrefs = () => { try { localStorage.setItem(PREFS, JSON.stringify(prefs)); } catch (e) {} };
  const groqKey = () => ai.settings().p.groq?.key || '';
  let rec = null, cur = null, queue = Promise.resolve(), pending = 0;

  const srcOpts = [
    winDesk && ['system', 'This computer\'s sound + my microphone', 'Records Zoom, Teams, Meet, Webex, WhatsApp or any app, whatever this PC plays. Best with headphones.'],
    desk && !winDesk && ['device', 'A sound device + my microphone', 'Pick "Monitor of …" as the meeting sound to record what this computer plays.'],
    !desk && !android && navigator.mediaDevices?.getDisplayMedia && ['tab', 'A browser tab + my microphone', 'For meetings in the browser (Google Meet, Teams or Zoom on the web): pick the tab and tick "Share tab audio".'],
    ['mic', 'Microphone only', android ? 'Records the room. Android doesn\'t let apps record other apps\' calls, so for a phone meeting put it on speaker or use another device.' : 'For an in-person meeting, or a call on speaker.']
  ].filter(Boolean);
  if (!srcOpts.some(o => o[0] === prefs.src)) prefs.src = srcOpts[0][0];

  root.innerHTML = `<div class="k-head"><div><h2>Meetings</h2><p>Record Zoom, Microsoft Teams, Google Meet, Webex or any call. Termite writes the transcript, then your AI writes the notes: summary, decisions, action items and a follow-up email.</p></div></div>
    <div class="k-card mt-new" id="mt-new">
      <div class="mt-detect" id="mt-detect" hidden></div>
      <h4>New recording</h4>
      <div class="mt-srcs">${srcOpts.map(([v, l, h]) => `<label class="mt-src"><input type="radio" name="mt-src" value="${v}"${v === prefs.src ? ' checked' : ''}><span><b>${l}</b><small>${h}</small></span></label>`).join('')}</div>
      <div class="mt-row">
        <label class="kf"><span>Meeting name</span><input id="mt-title" placeholder="e.g. Weekly team call"></label>
        <label class="kf"><span>Language</span><select id="mt-lang">${LANGS.map(([v, l]) => `<option value="${v}"${v === prefs.lang ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
      </div>
      <div class="mt-row">
        <label class="kf"><span>Microphone</span><select id="mt-mic"><option value="">Default microphone</option></select></label>
        <label class="kf" id="mt-dev-l" hidden><span>Meeting sound</span><select id="mt-dev"></select></label>
        <label class="kf"><span>Names and words to spell right (optional)</span><input id="mt-vocab" value="${esc(prefs.vocab)}" placeholder="e.g. Kammie Holder, Bridgetown, Termite"></label>
      </div>
      ${desk ? '<label class="k-check"><input type="checkbox" id="mt-screen"> <span>Record the screen too (saved as a video file when you stop)</span></label>' : ''}
      <div class="mt-consent">
        <label class="k-check"><input type="checkbox" id="mt-ok"> <span><b>Everyone in the meeting knows I'm recording.</b> In many places it's the law to tell people, and some need everyone's agreement.</span></label>
        <button type="button" class="kb" id="mt-notice">Copy a notice to paste in the meeting chat</button>
      </div>
      <div class="mt-acts"><button class="kb primary" id="mt-start" disabled>● Start recording</button>
        <label class="kb mt-imp">Transcribe a recording…<input type="file" id="mt-file" accept="audio/*,video/*,.m4a,.mp4,.mp3,.wav,.webm,.ogg" hidden></label>
        ${desk ? `<label class="k-check mt-watch"><input type="checkbox" id="mt-watch"${prefs.watch ? ' checked' : ''}> <span>Tell me when a meeting starts</span></label>` : ''}</div>
      <p class="mt-key" id="mt-key" hidden></p>
    </div>
    <div class="k-card mt-live" id="mt-live" hidden>
      <div class="mt-livehead"><span class="mt-dot"></span><b id="mt-ltitle">Recording</b><span class="mt-time" id="mt-time">0:00</span><span class="spacer"></span>
        <button class="kb" id="mt-pause">Pause</button><button class="kb primary" id="mt-stop">■ Stop</button></div>
      <div class="mt-meters"><div><span>You</span><i><b id="mt-lv-you"></b></i></div><div id="mt-lvo"><span>Others</span><i><b id="mt-lv-oth"></b></i></div></div>
      <p class="muted mt-small" id="mt-lnote">The transcript appears here every couple of minutes while you record.</p>
    </div>
    <div id="mt-view"></div>
    <div class="k-card"><h4>Past meetings</h4><div id="mt-list" class="mt-list"></div><p class="muted mt-small">Recordings, transcripts and notes are kept only on this device.</p></div>`;

  const title$ = $('#mt-title'), ok$ = $('#mt-ok'), start$ = $('#mt-start');
  const srcVal = () => root.querySelector('[name=mt-src]:checked')?.value || 'mic';
  const sync = () => {
    prefs.src = srcVal(); keepPrefs();
    $('#mt-dev-l').hidden = prefs.src !== 'device';
    start$.disabled = !ok$.checked || !!rec;
    const k = $('#mt-key'); k.hidden = !!groqKey();
    k.innerHTML = groqKey() ? '' : `<b>One step for transcripts:</b> add a free Groq key in AI settings (Groq's free tier includes Whisper speech-to-text). You can record without it and transcribe later. <button class="kb" id="mt-goai">Open AI settings</button>`;
    k.querySelector('#mt-goai')?.addEventListener('click', () => K.go('ai'));
  };
  root.querySelectorAll('[name=mt-src]').forEach(r => r.onchange = sync);
  ok$.onchange = sync;
  $('#mt-lang').onchange = e => { prefs.lang = e.target.value; keepPrefs(); };
  $('#mt-vocab').onchange = e => { prefs.vocab = e.target.value.trim(); keepPrefs(); };
  $('#mt-watch')?.addEventListener('change', e => { prefs.watch = e.target.checked; keepPrefs(); T.meetingWatch?.(prefs.watch); });
  $('#mt-notice').onclick = async () => { try { await navigator.clipboard.writeText(NOTICE); $('#mt-notice').textContent = '✓ Copied: paste it in the meeting chat'; } catch (e) { K.note('Notice to paste', NOTICE); } };

  async function listDevices(){
    try {
      const ds = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audioinput');
      $('#mt-mic').innerHTML = '<option value="">Default microphone</option>' + ds.filter(d => d.deviceId !== 'default').map(d => `<option value="${esc(d.deviceId)}">${esc(d.label || 'Microphone')}</option>`).join('');
      const mon = ds.filter(d => /monitor|stereo mix|loopback|cable|blackhole/i.test(d.label));
      $('#mt-dev').innerHTML = (mon.length ? mon : ds).map(d => `<option value="${esc(d.deviceId)}">${esc(d.label || 'Sound device')}</option>`).join('') || '<option value="">No sound devices found</option>';
    } catch (e) {}
  }
  listDevices();

  /* ---------- meeting detected (desktop) ---------- */
  function detected(app){
    const d = $('#mt-detect'); if (!app || rec) { d.hidden = true; return; }
    d.hidden = false; d.innerHTML = `<b>${esc(app)}</b> meeting is on. Tick the box below once people know, then press Start.`;
    if (!title$.value) title$.value = `${app} meeting`;
  }
  detected(T.meetingHint); T.meetingHint = null;
  window.addEventListener('termite-meeting', e => detected(e.detail));

  /* ---------- transcription (Groq Whisper, free tier) ---------- */
  async function transcribe(samples, attempt = 0){
    const key = groqKey(); if (!key) throw new Error('Add a free Groq key in AI settings to make transcripts.');
    const b = '----termite' + Math.random().toString(36).slice(2), enc = new TextEncoder();
    const field = (n, v) => enc.encode(`--${b}\r\nContent-Disposition: form-data; name="${n}"\r\n\r\n${v}\r\n`);
    const parts = [field('model', 'whisper-large-v3-turbo'), field('response_format', 'verbose_json'), field('temperature', '0')];
    if (cur?.lang) parts.push(field('language', cur.lang));
    if (cur?.vocab) parts.push(field('prompt', cur.vocab.slice(0, 400)));
    parts.push(enc.encode(`--${b}\r\nContent-Disposition: form-data; name="file"; filename="audio.wav"\r\nContent-Type: audio/wav\r\n\r\n`), wav(samples), enc.encode(`\r\n--${b}--\r\n`));
    const body = new Uint8Array(parts.reduce((a, p) => a + p.length, 0)); let o = 0; for (const p of parts) { body.set(p, o); o += p.length; }
    const r = await ai.http('https://api.groq.com/openai/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'multipart/form-data; boundary=' + b, 'X-Termite-Body-B64': '1' }, body: toB64(body) });
    if (r.status === 429 && attempt < 6) { const m = /try again in ([\d.]+)(m?)s/i.exec(r.text || ''); await new Promise(res => setTimeout(res, Math.min(120, m ? +m[1] * (m[2] ? 60 : 1) + 1 : 20) * 1000)); return transcribe(samples, attempt + 1); }
    let j; try { j = JSON.parse(r.text || '{}'); } catch (e) { j = {}; }
    if (r.status >= 400 || r.status === 0) throw new Error(j.error?.message || `Groq replied ${r.status}`);
    return (j.segments || [{ start: 0, text: j.text || '' }]).filter(s => (s.no_speech_prob ?? 0) < 0.6 && (s.avg_logprob ?? 0) > -1.3 && String(s.text).trim());
  }
  /** Queue a piece of audio; it's transcribed in the background, in order. */
  function enqueue(m, who, start, samples, onDone){
    pending++; drawProgress(m);
    queue = queue.then(async () => {
      try {
        const segs = await transcribe(samples);
        for (const s of segs) m.segs.push({ t: start + (s.start || 0), who, text: String(s.text).trim() });
        m.segs.sort((a, b) => a.t - b.t); dedupe(m);
      } catch (e) { m.failed = (m.failed || 0) + 1; m.lastError = e.message || String(e); m.missing = m.missing || []; if (samples.length < RATE * 900) m.missing.push({ who, start, samples }); }
      pending--; onDone?.(); drawProgress(m); if (m === shown) drawTranscript(m);
    });
  }
  /** Without headphones your microphone hears the others too: drop "You" lines that repeat what "Others" said. */
  function dedupe(m){
    const oth = m.segs.filter(s => s.who === 'Others');
    m.segs = m.segs.filter(s => s.who !== 'You' || !oth.some(o => Math.abs(o.t - s.t) < 8 && similar(o.text, s.text) > 0.6));
  }

  /* ---------- recording ---------- */
  async function start(){
    if (!navigator.mediaDevices?.getUserMedia) return K.status('Recording isn\'t available here. Use the Termite app for Windows, Linux or Android, or transcribe a recording file.', 8000);
    const src = srcVal(), streams = [];
    const stopAll = () => streams.forEach(s => s.getTracks().forEach(t => t.stop()));
    try {
      const micId = $('#mt-mic').value;
      const mic = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: micId ? { exact: micId } : undefined, echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); streams.push(mic);
      let others = null, video = null;
      if (src === 'system' || src === 'tab') {
        const wantScreen = !!$('#mt-screen')?.checked;
        const d = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: wantScreen ? 10 : 1 } }, audio: true }); streams.push(d);
        if (!d.getAudioTracks().length) { stopAll(); throw new Error(src === 'tab' ? 'No tab sound was shared. Try again and tick "Share tab audio".' : 'Windows didn\'t share the computer\'s sound. Check Settings › Privacy › Microphone, then try again.'); }
        others = new MediaStream(d.getAudioTracks());
        if (wantScreen) video = d.getVideoTracks()[0]; else d.getVideoTracks().forEach(t => t.stop());
      } else if (src === 'device') {
        const id = $('#mt-dev').value; if (!id) throw new Error('Pick the meeting sound device first.');
        others = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: id }, echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); streams.push(others);
      }
      listDevices();
      const ctx = new AudioContext({ sampleRate: RATE }), sink = ctx.createGain(), dest = ctx.createMediaStreamDestination(); sink.gain.value = 0; sink.connect(ctx.destination);
      const m = { id: 'm' + Date.now().toString(36), title: title$.value.trim() || `Meeting ${new Date().toLocaleDateString()}`, started: Date.now(), dur: 0, src, lang: prefs.lang, vocab: prefs.vocab, segs: [] };
      cur = m; tab = 'tx';
      const track = { You: { buf: [], pos: 0, lv: 0 } }; if (others) track.Others = { buf: [], pos: 0, lv: 0 };
      if (!others) track.You.label = src === 'mic' ? 'Room' : 'You';
      const tap = (stream, who) => { const s = ctx.createMediaStreamSource(stream), p = ctx.createScriptProcessor(4096, 1, 1); s.connect(p); p.connect(sink); s.connect(dest);
        p.onaudioprocess = e => { if (rec?.paused) return; const d = e.inputBuffer.getChannelData(0); track[who].buf.push(new Float32Array(d)); track[who].pos += d.length;
          let pk = 0; for (let i = 0; i < d.length; i += 8) pk = Math.max(pk, Math.abs(d[i])); track[who].lv = Math.max(pk, track[who].lv * 0.85); }; return p; };
      const nodes = [tap(mic, 'You')]; if (others) nodes.push(tap(others, 'Others'));
      const out = video ? new MediaStream([...dest.stream.getAudioTracks(), video]) : dest.stream;
      const mime = ['video/webm;codecs=vp8,opus', 'video/webm', 'audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', ''].find(t => !t || (MediaRecorder.isTypeSupported(t) && (!!video === t.startsWith('video'))));
      const mr = new MediaRecorder(out, { mimeType: mime || undefined, audioBitsPerSecond: 32000, videoBitsPerSecond: video ? 900000 : undefined }), parts = [];
      mr.ondataavailable = e => { if (e.data.size) parts.push(e.data); }; mr.start(1000);
      const flush = () => { for (const [who, t] of Object.entries(track)) { if (!t.buf.length) continue; const s = concat(t.buf); t.buf = []; const at = (t.pos - s.length) / RATE;
        if (voiced(s) > 0.04) enqueue(m, t.label || who, at, s); } };
      rec = { m, ctx, mr, parts, streams, nodes, track, video: !!video, paused: false, t0: Date.now(), acc: 0, flushT: setInterval(flush, CHUNK_SEC * 1000), flush,
        tick: setInterval(() => { const sec = (rec.acc + (rec.paused ? 0 : Date.now() - rec.t0)) / 1000; m.dur = sec; $('#mt-time').textContent = fmt(sec); pill(sec);
          $('#mt-lv-you').style.width = Math.min(100, track.You.lv * 140) + '%'; if (track.Others) $('#mt-lv-oth').style.width = Math.min(100, track.Others.lv * 140) + '%'; }, 250) };
      streams.forEach(s => s.getTracks().forEach(t => t.onended = () => { if (rec && t.kind === 'audio') { K.status('The shared sound stopped, so Termite stopped recording.', 8000); stop(); } }));
      T.meetingRecording = true; $('#mt-detect').hidden = true;
      $('#mt-new').hidden = true; $('#mt-live').hidden = false; $('#mt-ltitle').textContent = m.title; $('#mt-lvo').hidden = !others;
      if (!others && src !== 'mic') $('#mt-lnote').textContent = 'Only your microphone is being recorded.';
      show(m);
    } catch (e) {
      stopAll();
      K.status(e.name === 'NotAllowedError' ? 'Recording was blocked. Allow the microphone (and screen sharing) for Termite, then try again.' : (e.message || String(e)), 9000);
    }
  }
  async function stop(){
    if (!rec) return; const r = rec; rec = null;
    clearInterval(r.flushT); clearInterval(r.tick); r.flush();
    await new Promise(res => { r.mr.onstop = res; try { r.mr.stop(); } catch (e) { res(); } });
    r.streams.forEach(s => s.getTracks().forEach(t => t.stop())); r.nodes.forEach(n => n.disconnect()); r.ctx.close();
    const blob = new Blob(r.parts, { type: r.mr.mimeType || 'audio/webm' });
    const m = r.m; m.dur = (r.acc + (r.paused ? 0 : Date.now() - r.t0)) / 1000;
    if (r.video) { m.video = true; lastVideo = { blob, name: m.title }; m.audio = null; } else m.audio = blob;
    T.meetingRecording = false; pill(null);
    $('#mt-live').hidden = true; $('#mt-new').hidden = false; ok$.checked = false; title$.value = ''; sync();
    await db.put(strip(m)); list();
    afterTranscripts(m);
  }
  let lastVideo = null;
  const strip = m => { const { missing, ...rest } = m; return rest; };
  $('#mt-start').onclick = start;
  $('#mt-stop').onclick = stop;
  $('#mt-pause').onclick = () => { if (!rec) return; if (rec.paused) { rec.paused = false; rec.t0 = Date.now(); rec.mr.resume(); $('#mt-pause').textContent = 'Pause'; } else { rec.paused = true; rec.acc += Date.now() - rec.t0; rec.mr.pause(); $('#mt-pause').textContent = 'Resume'; } pill(rec.m.dur); };

  /** Once every piece is transcribed, write the notes. */
  function afterTranscripts(m){
    queue.then(async () => { m.done = true; await db.put(strip(m)); if (m === shown) show(m);
      if (m.segs.length && !m.notes) notes(m); });
  }

  /* ---------- the red bar that stays on screen while recording ---------- */
  let pill$ = null;
  function pill(sec){
    if (sec == null) { pill$?.remove(); pill$ = null; return; }
    if (!pill$) { pill$ = document.createElement('div'); pill$.className = 'mt-pill'; pill$.setAttribute('role', 'status');
      pill$.innerHTML = `<button class="mt-pill-go" title="Open Meetings"><span class="mt-dot"></span> Recording <b></b></button><button class="mt-pill-stop">Stop</button>`;
      pill$.querySelector('.mt-pill-go').onclick = () => { T.setMode('kiosk'); K.go('meetings'); };
      pill$.querySelector('.mt-pill-stop').onclick = () => stop();
      document.body.append(pill$); }
    pill$.classList.toggle('paused', !!rec?.paused); pill$.querySelector('b').textContent = (rec?.paused ? 'paused · ' : '') + fmt(sec);
  }

  /* ---------- importing a recording (Zoom/Teams downloads, phone memos, videos) ---------- */
  $('#mt-file').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    if (!groqKey()) { sync(); return K.status('Add a free Groq key in AI settings first, then transcribe the file.', 8000); }
    if (f.size > 1.5e9) return K.status('That file is too big to open here. Save the audio only (most meeting apps offer an audio file) and try that.', 9000);
    K.status('Reading the recording…', 0);
    try {
      const ctx = new AudioContext({ sampleRate: RATE }); const buf = await ctx.decodeAudioData(await f.arrayBuffer()); ctx.close();
      let s = buf.getChannelData(0);
      if (buf.numberOfChannels > 1) { const mix = new Float32Array(s.length); for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i++) mix[i] += d[i] / buf.numberOfChannels; } s = mix; }
      const m = { id: 'm' + Date.now().toString(36), title: f.name.replace(/\.[^.]+$/, ''), started: f.lastModified || Date.now(), dur: s.length / RATE, src: 'import', lang: prefs.lang, vocab: prefs.vocab, segs: [], file: f.name };
      cur = m;
      for (let i = 0; i < s.length; i += RATE * IMPORT_CHUNK_SEC) { const piece = s.slice(i, i + RATE * IMPORT_CHUNK_SEC); if (voiced(piece) > 0.02) enqueue(m, 'Speaker', i / RATE, piece); }
      T.status(`Transcribing ${fmt(m.dur)} of audio…`, 6000);
      await db.put(strip(m)); list(); show(m); afterTranscripts(m);
    } catch (err) { K.status('Couldn\'t read that file: ' + (err.message || 'unsupported format') + '. Try an audio file (m4a, mp3, wav).', 9000); }
  };

  /* ---------- AI notes ---------- */
  const line = s => `[${fmt(s.t)}] ${s.who}: ${s.text}`;
  async function notes(m){
    m.notesBusy = true; if (m === shown) show(m);
    try {
      let text = m.segs.map(line).join('\n');
      if (text.length > 40000) {   // long meeting: note each part, then combine
        const pieces = []; for (let i = 0; i < text.length; i += 36000) pieces.push(text.slice(i, i + 36000));
        const part = []; for (const [i, p] of pieces.entries()) { if (m === shown) $('#mt-nstat') && ($('#mt-nstat').textContent = `Reading part ${i + 1} of ${pieces.length}…`);
          part.push((await ai.ask(`Write detailed notes (who said what, decisions, tasks with owners and dates, numbers) on this part of a meeting transcript:\n"""\n${p}\n"""`, { maxTokens: 1500 })).text); }
        text = part.map((p, i) => `Notes on part ${i + 1}:\n${p}`).join('\n\n');
      }
      const who = m.src === 'import' ? '' : `"You" is the person who recorded it${m.segs.some(s => s.who === 'Others') ? '; "Others" are the other people in the call (their names may come up in what they say)' : ''}.`;
      const { data, by } = await ai.askJSON(`Here is a meeting transcript${m.title ? ` ("${m.title}")` : ''}. ${who}
"""
${text}
"""
Write meeting notes. Use only what is in the transcript; don't invent names, dates or numbers. Where a speaker's name is clear from the conversation, use it.
Return JSON: {"title": "a short meeting title", "summary": "3-6 sentences", "decisions": ["…"], "actions": [{"who": "person or 'You' or 'Unassigned'", "what": "the task", "when": "deadline if said, else ''"}], "questions": ["open questions or things to follow up"], "email": "a short follow-up email to the attendees with the summary and action items, signed off simply"}`, { maxTokens: 3000 });
      m.notes = { ...data, by }; if (m === shown) tab = 'notes'; if (data.title && /^Meeting \d|^Zoom meeting$|^Microsoft Teams meeting$/i.test(m.title)) m.title = data.title;
    } catch (e) { m.notesError = e.message || String(e); }
    m.notesBusy = false; await db.put(strip(m)); list(); if (m === shown) show(m);
  }
  const notesHtml = n => !n ? '' : `<h2>Summary</h2><p>${esc(n.summary)}</p>
    ${n.decisions?.length ? `<h2>Decisions</h2><ul>${n.decisions.map(d => `<li>${esc(d)}</li>`).join('')}</ul>` : ''}
    ${n.actions?.length ? `<h2>Action items</h2><table><thead><tr><th>Who</th><th>What</th><th>When</th></tr></thead><tbody>${n.actions.map(a => `<tr><td>${esc(a.who)}</td><td>${esc(a.what)}</td><td>${esc(a.when || '')}</td></tr>`).join('')}</tbody></table>` : ''}
    ${n.questions?.length ? `<h2>Open questions</h2><ul>${n.questions.map(d => `<li>${esc(d)}</li>`).join('')}</ul>` : ''}`;
  const transcriptHtml = m => m.segs.map(s => `<p><span class="mt-ts">${fmt(s.t)}</span> <b class="mt-who mt-${esc(s.who.toLowerCase())}">${esc(s.who)}</b> ${esc(s.text)}</p>`).join('');

  /* ---------- showing a meeting ---------- */
  let shown = null, tab = 'notes';
  function drawProgress(m){ if (m !== shown) return; const p = $('#mt-prog'); if (p) p.textContent = pending ? `Transcribing… ${pending} part${pending > 1 ? 's' : ''} to go` : m.failed ? `${m.failed} part${m.failed > 1 ? 's' : ''} couldn't be transcribed: ${m.lastError}` : ''; const r = $('#mt-retry'); if (r) r.hidden = !(m.missing?.length && !pending); }
  function drawTranscript(m){ const t = $('#mt-tx'); if (t) { const atEnd = t.scrollTop + t.clientHeight >= t.scrollHeight - 30; t.innerHTML = transcriptHtml(m) || `<p class="muted">${pending || rec ? 'Listening… the first lines appear after a couple of minutes.' : 'Nothing was said, or it couldn\'t be transcribed.'}</p>`; if (atEnd) t.scrollTop = t.scrollHeight; } }
  function show(m){
    shown = m; const v = $('#mt-view'); if (!m) { v.innerHTML = ''; return; }
    const live = rec?.m === m, n = m.notes;
    v.innerHTML = `<div class="k-card mt-meet"><div class="mt-mhead"><div><h3>${esc(m.title)}</h3><small class="muted">${new Date(m.started).toLocaleString()} · ${fmt(m.dur)}${m.src === 'import' ? ' · from ' + esc(m.file || 'a file') : ''}</small></div>
      <span class="spacer"></span>${live ? '' : `<button class="kb" id="mt-rename">Rename</button><button class="kb" id="mt-close">Close</button>`}</div>
      <p class="muted mt-small" id="mt-prog"></p><button class="kb" id="mt-retry" hidden>Try the missing parts again</button>
      <div class="mt-tabs" role="tablist">${[['notes', 'Notes'], ['tx', 'Transcript'], ['ask', 'Ask about it']].map(([k, l]) => `<button role="tab" data-t="${k}" aria-selected="${tab === k}">${l}</button>`).join('')}</div>
      <div class="mt-pane" data-p="notes" ${tab === 'notes' ? '' : 'hidden'}>${live ? '<p class="muted">Notes are written when you stop recording.</p>'
        : m.notesBusy ? '<p class="mt-think" id="mt-nstat">Writing the notes…</p>'
        : n ? `<div class="mt-notes">${notesHtml(n)}${n.email ? `<h2>Follow-up email</h2><pre class="mt-email">${esc(n.email)}</pre>` : ''}<small class="muted">Written by ${esc(n.by || 'your AI')} from the transcript. Check it before sending.</small></div>`
        : m.notesError ? `<p class="mt-err">Couldn't write the notes: ${esc(m.notesError)}</p>`
        : `<p class="muted">${pending ? 'Notes come once the transcript is finished.' : m.segs.length ? '' : 'No transcript yet.'}</p>`}
        ${!live && m.segs.length && !m.notesBusy ? `<button class="kb" id="mt-renote">${n ? 'Write the notes again' : 'Write the notes'}</button>` : ''}</div>
      <div class="mt-pane" data-p="tx" ${tab === 'tx' ? '' : 'hidden'}><div class="mt-tx" id="mt-tx"></div></div>
      <div class="mt-pane" data-p="ask" ${tab === 'ask' ? '' : 'hidden'}><form id="mt-askf" class="mt-askf"><input id="mt-q" placeholder="e.g. What did we agree about the budget? Who's doing what by Friday?"><button class="kb primary">Ask</button></form><div id="mt-ans" class="mt-notes"></div></div>
      ${live ? '' : `<div class="mt-acts">
        <button class="kb primary" id="mt-word"${m.segs.length ? '' : ' disabled'}>Open in Word</button>
        ${n?.email ? '<button class="kb" id="mt-cemail">Copy follow-up email</button>' : ''}
        <button class="kb" id="mt-stx"${m.segs.length ? '' : ' disabled'}>Save transcript (.txt)</button>
        ${m.audio ? '<button class="kb" id="mt-saud">Save recording</button>' : ''}${m.video && lastVideo && shown === m ? '<button class="kb" id="mt-svid">Save screen recording</button>' : ''}
        ${!m.segs.length && m.audio && !pending ? '<button class="kb" id="mt-again">Transcribe the recording</button>' : ''}
        <span class="spacer"></span><button class="kb" id="mt-del">Delete</button></div>`}</div>`;
    v.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { tab = b.dataset.t; show(m); });
    drawTranscript(m); drawProgress(m);
    $('#mt-close') && ($('#mt-close').onclick = () => show(null));
    $('#mt-rename') && ($('#mt-rename').onclick = async () => { const t = await K.prompt('Meeting name', m.title); if (t) { m.title = t; await db.put(strip(m)); list(); show(m); } });
    $('#mt-renote') && ($('#mt-renote').onclick = () => { m.notesError = null; notes(m); });
    $('#mt-retry').onclick = () => { const miss = m.missing || []; m.missing = []; m.failed = 0; miss.forEach(x => enqueue(m, x.who, x.start, x.samples)); afterTranscripts(m); };
    $('#mt-askf').onsubmit = async e => { e.preventDefault(); const q = $('#mt-q').value.trim(); if (!q || !m.segs.length) return; const a = $('#mt-ans'); a.innerHTML = '<p class="mt-think">Thinking…</p>';
      try { const r = await ai.ask(`Meeting transcript:\n"""\n${m.segs.map(line).join('\n').slice(-60000)}\n"""\n\nAnswer this question using only the transcript, and give the time stamps you used: ${q}`, { maxTokens: 1200 });
        a.innerHTML = `<p><b>${esc(q)}</b></p>${esc(r.text).split(/\n{2,}/).map(p => `<p>${p.replace(/\n/g, '<br>')}</p>`).join('')}<small class="muted">${esc(r.by)}</small>`; }
      catch (err) { a.innerHTML = `<p class="mt-err">${esc(err.message || err)}</p>`; } };
    if (live) return;
    $('#mt-word').onclick = () => K.openInWord(`<h1>${esc(m.title)}</h1><p><i>${esc(new Date(m.started).toLocaleString())} · ${fmt(m.dur)}</i></p>${notesHtml(n)}${n?.email ? `<h2>Follow-up email</h2>${esc(n.email).split(/\n{2,}/).map(p => `<p>${p.replace(/\n/g, '<br>')}</p>`).join('')}` : ''}<h2>Transcript</h2>${m.segs.map(s => `<p><b>${fmt(s.t)} ${esc(s.who)}:</b> ${esc(s.text)}</p>`).join('')}`, m.title);
    $('#mt-cemail') && ($('#mt-cemail').onclick = async () => { try { await navigator.clipboard.writeText(n.email); $('#mt-cemail').textContent = '✓ Copied'; } catch (e) { K.note('Follow-up email', n.email); } });
    $('#mt-stx').onclick = () => K.save(new Blob([`${m.title}\n${new Date(m.started).toLocaleString()}\n\n` + m.segs.map(line).join('\n')], { type: 'text/plain' }), m.title + ' - transcript.txt');
    $('#mt-saud') && ($('#mt-saud').onclick = () => K.save(m.audio, `${m.title}.${/mp4/.test(m.audio.type) ? 'm4a' : 'webm'}`));
    $('#mt-svid') && ($('#mt-svid').onclick = () => K.save(lastVideo.blob, `${m.title} - screen.webm`));
    $('#mt-again') && ($('#mt-again').onclick = async () => {
      if (!groqKey()) return sync();
      try { const ctx = new AudioContext({ sampleRate: RATE }), buf = await ctx.decodeAudioData(await m.audio.arrayBuffer()); ctx.close(); const s = buf.getChannelData(0); cur = m;
        for (let i = 0; i < s.length; i += RATE * IMPORT_CHUNK_SEC) { const piece = s.slice(i, i + RATE * IMPORT_CHUNK_SEC); if (voiced(piece) > 0.02) enqueue(m, m.src === 'mic' ? 'Room' : 'Speaker', i / RATE, piece); }
        afterTranscripts(m); show(m); } catch (e) { K.status('Couldn\'t read the recording: ' + (e.message || e), 8000); } });
    $('#mt-del').onclick = async () => { if (!(await K.confirm(`Delete "${m.title}" and its recording?`, 'Delete'))) return; await db.del(m.id); show(null); list(); };
  }

  async function list(){
    let all = []; try { all = (await db.all()).sort((a, b) => b.started - a.started); } catch (e) {}
    const l = $('#mt-list');
    l.innerHTML = all.length ? all.map(m => `<button class="mt-item" data-id="${m.id}"><b>${esc(m.title)}</b><span class="muted">${new Date(m.started).toLocaleDateString()} · ${fmt(m.dur)}${m.notes ? ' · notes' : m.segs?.length ? ' · transcript' : ''}</span></button>`).join('') : '<p class="muted">No meetings yet.</p>';
    l.querySelectorAll('.mt-item').forEach(b => b.onclick = async () => { const m = await db.get(b.dataset.id); if (m) { tab = m.notes ? 'notes' : 'tx'; show(m); $('#mt-view').scrollIntoView({ behavior: 'smooth', block: 'start' }); } });
  }
  list(); sync();
  window.addEventListener('beforeunload', e => { if (rec) { e.preventDefault(); e.returnValue = ''; } });
  return { refresh: () => { sync(); listDevices(); detected(T.meetingHint); T.meetingHint = null; } };
}
