// Termite Meeting Minutes: record a meeting (or import a recording), transcribe it in any of 99 languages,
// auto-correct the transcript, then turn it into proper minutes (summary, decisions, action items) as a Word/PDF
// document you can save, share or send straight to WhatsApp.
// Speech-to-text: Whisper on this device (private, offline after a one-time download), or cloud engines for the
// highest accuracy (Groq Whisper large-v3, free key; OpenAI; Deepgram Nova-3 with automatic speaker detection).
const T = window.termite, $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const status = (m, ms) => T.status(m, ms);
const android = !!window.TermiteAndroid, desktop = !!window.termiteNet?.shareFile;
const SR = 16000;
const fmt = t => { t = Math.max(0, Math.floor(t || 0)); const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = t % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0'); };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const toB64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const ai = () => import('./kiosk/ai.js');

/* ---------- languages Whisper understands (all of them; minutes can be written in any) ---------- */
const LANGS = { af: 'Afrikaans', sq: 'Albanian', am: 'Amharic', ar: 'Arabic', hy: 'Armenian', as: 'Assamese', az: 'Azerbaijani', ba: 'Bashkir', eu: 'Basque', be: 'Belarusian', bn: 'Bengali', bs: 'Bosnian', br: 'Breton', bg: 'Bulgarian', my: 'Burmese', ca: 'Catalan', zh: 'Chinese', hr: 'Croatian', cs: 'Czech', da: 'Danish', nl: 'Dutch', en: 'English', et: 'Estonian', fo: 'Faroese', fi: 'Finnish', fr: 'French', gl: 'Galician', ka: 'Georgian', de: 'German', el: 'Greek', gu: 'Gujarati', ht: 'Haitian Creole', ha: 'Hausa', haw: 'Hawaiian', he: 'Hebrew', hi: 'Hindi', hu: 'Hungarian', is: 'Icelandic', id: 'Indonesian', it: 'Italian', ja: 'Japanese', jw: 'Javanese', kn: 'Kannada', kk: 'Kazakh', km: 'Khmer', ko: 'Korean', lo: 'Lao', la: 'Latin', lv: 'Latvian', ln: 'Lingala', lt: 'Lithuanian', lb: 'Luxembourgish', mk: 'Macedonian', mg: 'Malagasy', ms: 'Malay', ml: 'Malayalam', mt: 'Maltese', mi: 'Maori', mr: 'Marathi', mn: 'Mongolian', ne: 'Nepali', no: 'Norwegian', nn: 'Norwegian Nynorsk', oc: 'Occitan', ps: 'Pashto', fa: 'Persian', pl: 'Polish', pt: 'Portuguese', pa: 'Punjabi', ro: 'Romanian', ru: 'Russian', sa: 'Sanskrit', sr: 'Serbian', sn: 'Shona', sd: 'Sindhi', si: 'Sinhala', sk: 'Slovak', sl: 'Slovenian', so: 'Somali', es: 'Spanish', su: 'Sundanese', sw: 'Swahili', sv: 'Swedish', tl: 'Tagalog', tg: 'Tajik', ta: 'Tamil', tt: 'Tatar', te: 'Telugu', th: 'Thai', bo: 'Tibetan', tr: 'Turkish', tk: 'Turkmen', uk: 'Ukrainian', ur: 'Urdu', uz: 'Uzbek', vi: 'Vietnamese', cy: 'Welsh', yi: 'Yiddish', yo: 'Yoruba' };
const langOpts = (v, auto) => (auto ? `<option value="">${auto}</option>` : '') + Object.entries(LANGS).sort((a, b) => a[1].localeCompare(b[1])).map(([k, n]) => `<option value="${k}"${k === v ? ' selected' : ''}>${n}</option>`).join('');

const ENGINES = {
  'local-base':  { name: 'On this device · balanced (Whisper base, ~80 MB once)', model: 'Xenova/whisper-base' },
  'local-tiny':  { name: 'On this device · fastest (Whisper tiny, ~40 MB once)', model: 'Xenova/whisper-tiny' },
  'local-small': { name: 'On this device · most accurate (Whisper small, ~250 MB once)', model: 'Xenova/whisper-small' },
  groq:     { name: 'Cloud · Whisper large-v3 via Groq (best accuracy, free key)', key: 'groq' },
  openai:   { name: 'Cloud · OpenAI GPT-4o Transcribe (key)', key: 'openai' },
  deepgram: { name: 'Cloud · Deepgram Nova-3 (key; finds speakers automatically)', key: 'deepgram' } };

/* ---------- settings ---------- */
const SKEY = 'termite.minutes.v1';
let S = { engine: 'local-base', lang: '', outLang: '', keys: { groq: '', openai: '', deepgram: '' }, fix: { fillers: true, repeats: true, punct: true, spelling: true, glossary: true }, transcript: true, glossary: '' };
try { const s = JSON.parse(localStorage.getItem(SKEY) || 'null'); if (s) S = { ...S, ...s, keys: { ...S.keys, ...s.keys }, fix: { ...S.fix, ...s.fix } }; } catch (e) {}
const keepS = () => { try { localStorage.setItem(SKEY, JSON.stringify(S)); } catch (e) {} };
async function keyFor(id){ if (S.keys[id]) return S.keys[id]; if (id === 'groq' || id === 'openai') { try { const A = await ai(); return A.settings().p[id]?.key || ''; } catch (e) {} } return ''; }

/* ---------- storage: every meeting is kept on this device (crash-safe while recording) ---------- */
const idb = () => new Promise((res, rej) => { const r = indexedDB.open('termite-minutes', 1); r.onupgradeneeded = () => { r.result.createObjectStore('m'); r.result.createObjectStore('a'); }; r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const tx = async (st, mode, fn) => { const db = await idb(); return new Promise((res, rej) => { const t = db.transaction(st, mode), q = fn(t.objectStore(st)); t.oncomplete = () => res(q?.result); t.onerror = () => rej(t.error); }); };
const dbPut = (st, k, v) => tx(st, 'readwrite', s => s.put(v, k)), dbGet = (st, k) => tx(st, 'readonly', s => s.get(k)), dbDel = (st, k) => tx(st, 'readwrite', s => s.delete(k));
const dbAll = () => tx('m', 'readonly', s => s.getAll());

const blank = () => ({ id: uid(), title: '', date: new Date().toISOString().slice(0, 10), time: new Date().toTimeString().slice(0, 5), place: '', chair: '', taker: '', attendees: '', apologies: '', agenda: '', glossary: S.glossary || '', lang: S.lang, segs: [], marks: [], dur: 0, state: 'new', minutes: null, created: Date.now() });
let M = blank(), audioBlob = null, saveTimer = 0;
function save(now){ clearTimeout(saveTimer); const go = () => dbPut('m', M.id, JSON.parse(JSON.stringify(M))).catch(e => console.warn('minutes save', e)); if (now) return go(); saveTimer = setTimeout(go, 1500); }

/* ---------- auto-correction ---------- */
const FILLERS = { en: ['um+', 'uh+m*', 'erm+', 'er+', 'ah+', 'hm+', 'mm+', 'uh-huh'], fr: ['euh+', 'heu+', 'bah', 'ben'], de: ['äh+m*', 'öh+m*', 'hm+'], es: ['eh+', 'em+', 'mmm+'], pt: ['é+h', 'hã+', 'ã+h*', 'hum+'], it: ['ehm+', 'eh+', 'mmm+'], nl: ['eh+', 'uh+m*', 'ehm+'], pl: ['yyy+', 'eee+', 'hmm+'], ru: ['э+', 'мм+', 'ну-у'], tr: ['ı+h', 'şey'], sv: ['öh+', 'eh+'], id: ['eh+', 'emm+'], ja: ['えーと', 'えー', 'あのー'], zh: ['嗯+', '呃+', '那个'], ko: ['어+', '음+'], ar: ['اممم'], hi: ['अं+'], sw: ['ee+h'] };
const HALLU = /^\s*([\[(（【].{0,40}[\])）】]|♪+|\.+|(thanks?( you)? (so much )?for watching|please subscribe|subtitles by.*|amara\.org.*|transcribed by.*|sous-titres.*|untertitel.*)[.!]?)\s*$/i;
function wordFixes(t, lang){
  // runaway repeats (a Whisper habit on silence): the same phrase three or more times in a row
  t = t.replace(/(\b[^.!?]{3,60}?[.!?,]?\s+)\1{2,}/giu, '$1');
  if (S.fix.repeats) t = t.replace(/\b([\p{L}\p{N}']+)(?:[\s,]+\1\b)+/giu, '$1').replace(/\b(\p{L}+ \p{L}+)(?:,? \1\b)+/giu, '$1');
  if (S.fix.fillers) { const set = [...(FILLERS[lang] || []), ...(lang !== 'en' ? [] : []), ...FILLERS.en.slice(0, 5)];
    const rx = new RegExp(`(^|[\\s,.;])(?:${set.join('|')})(?=[\\s,.;!?]|$)[,.]?`, 'giu'); t = t.replace(rx, '$1');
    if (lang === 'en' || !lang) t = t.replace(/\b(you know|I mean|sort of|kind of),\s/gi, (m, w, off, all) => /[.!?]\s*$/.test(all.slice(0, off)) || off === 0 ? '' : m); }
  if (S.fix.punct) { t = t.replace(/\s+([,.;:!?%)])/g, '$1').replace(/([(])\s+/g, '$1').replace(/,{2,}/g, ',').replace(/([.!?])[,.]+/g, '$1').replace(/\s{2,}/g, ' ').trim();
    t = t.replace(/(^|[.!?]\s+)(\p{Ll})/gu, (m, a, b) => a + b.toUpperCase());
    if (lang === 'en' || !lang) t = t.replace(/\bi\b(?!\.)/g, 'I').replace(/\bi'(m|ll|ve|d)\b/gi, "I'$1").replace(/(\d)\s?per ?cent\b/gi, '$1%');
    if (t && /[\p{L}\p{N}]$/u.test(t) && !/^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(t)) t += '.'; }
  return t.trim();
}
const norm = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N} ]/gu, '');
const lev = (a, b) => { if (Math.abs(a.length - b.length) > 3) return 99; const d = Array.from({ length: a.length + 1 }, (_, i) => [i]); for (let j = 1; j <= b.length; j++) d[0][j] = j; for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[a.length][b.length]; };
const skel = s => s.replace(/[aeiouyh]/g, '').replace(/(.)\1+/g, '$1').replace(/ph/g, 'f').replace(/ck|q/g, 'k');
function terms(){ const names = [M.chair, M.taker, ...M.attendees.split(/[\n,;]+/), ...M.apologies.split(/[\n,;]+/)].map(s => s.trim()).filter(Boolean);
  return [...new Set([...names, ...names.flatMap(n => n.split(/\s+/).filter(w => w.length > 2)), ...M.glossary.split(/[\n,;]+/).map(s => s.trim()).filter(Boolean)])]; }
function glossaryFix(t){ const list = terms().map(g => ({ g, n: norm(g), k: g.split(/\s+/).length })).filter(x => x.n.length > 2).sort((a, b) => b.k - a.k); if (!list.length) return t;
  for (const { g, n, k } of list) { const rx = new RegExp(`(?<![\\p{L}\\p{N}])((?:[\\p{L}\\p{N}'’-]+[\\s-]+){${k - 1}}[\\p{L}\\p{N}'’-]+)(?![\\p{L}\\p{N}])`, 'gu');
    t = t.replace(rx, w => { const m = norm(w); if (m === n) return g; if (n.length < 5) return w; const lim = n.length < 7 ? 1 : n.length < 10 ? 2 : 3; if (m[0] !== n[0] && skel(m) !== skel(n)) return w;
      return (lev(m, n) <= lim && Math.abs(m.length - n.length) <= lim) || (skel(m) === skel(n) && skel(n).length > 2) ? g : w; }); }
  return t; }
async function correct(text, lang){ if (HALLU.test(text)) return ''; let t = wordFixes(text, lang); if (S.fix.glossary) t = glossaryFix(t);
  if (S.fix.spelling && (lang === 'en' || (!lang && /^[\x00-\x7f]*$/.test(t)))) { try { const sp = await import('./spell.js'); t = (await sp.autocorrect(t)).text; } catch (e) {} }
  return t; }
async function recorrect(){ for (const s of M.segs) if (!s.edited) s.text = await correct(s.raw, M.lang); M.segs = M.segs.filter(s => s.text || s.edited); drawSegs(); save(); }

/* ---------- speech-to-text engines ---------- */
let worker = null, wseq = 0; const wwait = {};
function getWorker(){ if (worker) return worker; worker = new Worker(new URL('./asr-worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data: d }) => { if (d.type === 'progress') { const p = d.all ? Math.round(d.got / d.all * 100) : 0; setNote(`Downloading the speech model (once): ${p}% of ${Math.round(d.all / 1048576)} MB…`); return; }
    const w = wwait[d.id]; if (!w) return; delete wwait[d.id]; d.type === 'error' ? w.rej(new Error(d.error)) : w.res(d); };
  worker.onerror = e => { for (const k in wwait) { wwait[k].rej(new Error(e.message || 'Speech engine failed to start')); delete wwait[k]; } worker = null; };
  return worker; }
const wcall = (msg, transfer) => new Promise((res, rej) => { const id = ++wseq; wwait[id] = { res, rej }; getWorker().postMessage({ ...msg, id }, transfer || []); });

function wav(pcm){ const b = new ArrayBuffer(44 + pcm.length * 2), v = new DataView(b), w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + pcm.length * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, SR, true); v.setUint32(28, SR * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 0x7fff, true); return new Uint8Array(b); }
function multipart(fields, file, name, type){ const bd = '----termite' + uid(), enc = new TextEncoder(), parts = [];
  for (const [k, v] of Object.entries(fields)) if (v != null && v !== '') parts.push(enc.encode(`--${bd}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
  parts.push(enc.encode(`--${bd}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: ${type}\r\n\r\n`), file, enc.encode(`\r\n--${bd}--\r\n`));
  const all = new Uint8Array(parts.reduce((a, p) => a + p.length, 0)); let o = 0; for (const p of parts) { all.set(p, o); o += p.length; } return { body: all, type: 'multipart/form-data; boundary=' + bd }; }
async function post(url, headers, bytes){ const A = await ai(); const r = await A.http(url, { headers: { ...headers, 'x-termite-b64': '1' }, body: toB64(bytes) });
  let j = null; try { j = JSON.parse(r.text || 'null'); } catch (e) {}
  if (!r.status || r.status >= 400) throw new Error(j?.error?.message || j?.err_msg || j?.message || `The service answered ${r.status || 'nothing'}`); return j; }
const prompt = () => terms().slice(0, 60).join(', ');
const splitSentences = (text, t0, t1) => { const ps = text.match(/[^.!?。！？]+[.!?。！？]*\s*/g) || [text]; const tot = ps.reduce((a, p) => a + p.length, 0) || 1; let t = t0;
  return ps.map(p => { const d = (t1 - t0) * p.length / tot, s = { t0: t, t1: t + d, text: p.trim() }; t += d; return s; }).filter(s => s.text); };

async function transcribe(pcm, t0){ const e = S.engine, lang = M.lang || '', len = pcm.length / SR;
  if (ENGINES[e].model) { const r = await wcall({ type: 'run', model: ENGINES[e].model, local: window.__termiteModels || '', audio: pcm, language: lang ? (LANGS[lang] || lang).toLowerCase() : null }, [pcm.buffer]);
    const ch = r.chunks.length ? r.chunks : [{ t0: 0, t1: len, text: r.text }]; return ch.map(c => ({ t0: t0 + (c.t0 || 0), t1: t0 + (c.t1 ?? len), text: c.text })); }
  const key = await keyFor(ENGINES[e].key); if (!key) throw new Error(`Add your ${e === 'groq' ? 'Groq' : e === 'openai' ? 'OpenAI' : 'Deepgram'} key in Settings first.`);
  if (e === 'deepgram') { const q = new URLSearchParams({ model: 'nova-3', smart_format: 'true', punctuate: 'true', paragraphs: 'true', utterances: 'true', ...(lang ? { language: lang } : { detect_language: 'true' }) }); if (lang === 'en' || !lang) terms().slice(0, 50).forEach(k => q.append('keyterm', k));
    const j = await post('https://api.deepgram.com/v1/listen?' + q, { authorization: 'Token ' + key, 'content-type': 'audio/wav' }, wav(pcm));
    const u = j?.results?.utterances; if (u?.length) return u.map(x => ({ t0: t0 + x.start, t1: t0 + x.end, text: x.transcript }));
    return splitSentences(j?.results?.channels?.[0]?.alternatives?.[0]?.transcript || '', t0, t0 + len); }
  const mp = multipart(e === 'groq' ? { model: 'whisper-large-v3', response_format: 'verbose_json', language: lang, prompt: prompt(), temperature: 0 } : { model: 'gpt-4o-transcribe', response_format: 'json', language: lang, prompt: prompt() }, wav(pcm), 'audio.wav', 'audio/wav');
  const j = await post(e === 'groq' ? 'https://api.groq.com/openai/v1/audio/transcriptions' : 'https://api.openai.com/v1/audio/transcriptions', { authorization: 'Bearer ' + key, 'content-type': mp.type }, mp.body);
  if (j?.segments?.length) return j.segments.filter(s => !(s.no_speech_prob > .8 && s.avg_logprob < -1)).map(s => ({ t0: t0 + s.start, t1: t0 + s.end, text: s.text }));
  return splitSentences(j?.text || '', t0, t0 + len); }

/* ---------- speakers ---------- */
const people = () => [...new Set([M.chair, ...M.attendees.split(/[\n,;]+/)].map(s => s.trim()).filter(Boolean))];
let curSpeaker = '';
const speakerAt = t => { let s = ''; for (const m of M.marks) if (m.kind === 'speaker' && m.t <= t + .3) s = m.text; return s; };

/* ---------- the transcription queue ---------- */
const queue = []; let pumping = false;
function enqueue(pcm, t0){ if (pcm.length < SR * .6) return; queue.push({ pcm, t0 }); pump(); drawQueue(); }
async function pump(){ if (pumping) return; pumping = true;
  try { while (queue.length) { const job = queue[0]; drawQueue();
      try { const segs = await transcribe(job.pcm, job.t0);
        for (const s of segs) { const raw = (s.text || '').trim(); if (!raw) continue; const text = await correct(raw, M.lang); if (!text) continue;
          M.segs.push({ id: uid(), t0: s.t0, t1: s.t1, speaker: s.speaker || speakerAt((s.t0 + s.t1) / 2), raw, text }); }
        M.segs.sort((a, b) => a.t0 - b.t0); queue.shift(); drawSegs(true); save(); setNote(''); }
      catch (e) { queue.shift(); M.failed = (M.failed || 0) + 1; setNote(`A part couldn't be transcribed: ${e.message || e}`); console.error(e); } } }
  finally { pumping = false; drawQueue(); } }

/* ---------- recording ---------- */
let rec = null;   // { stream, ctx, node, mr, parts, buf: [], bufLen, t0, paused, lock, levelEl }
const WORKLET = `class P extends AudioWorkletProcessor{process(i){const c=i[0];if(c&&c[0])this.port.postMessage(c[0].slice(0));return true}}registerProcessor('termite-tap',P)`;
function quietCut(pcm, from, to){ const win = 1600; let best = to, bv = Infinity; for (let i = Math.max(0, from); i + win <= Math.min(pcm.length, to); i += 800) { let e = 0; for (let k = i; k < i + win; k += 4) e += pcm[k] * pcm[k]; if (e < bv) { bv = e; best = i + win / 2; } } return Math.round(best); }
const concat = (list, n) => { const o = new Float32Array(n); let p = 0; for (const a of list) { o.set(a, p); p += a.length; } return o; };
function flush(force){ if (!rec || !rec.bufLen) return; const n = rec.bufLen;
  if (!force && n < SR * 28) return; const pcm = concat(rec.buf, n); const cut = force ? n : quietCut(pcm, SR * 16, SR * 28);
  enqueue(pcm.slice(0, cut), rec.t0); const rest = pcm.slice(cut); rec.buf = rest.length ? [rest] : []; rec.bufLen = rest.length; rec.t0 += cut / SR; }
async function start(){
  if (!navigator.mediaDevices?.getUserMedia) { status('Recording isn\'t available here. Use the Termite app for Windows, Linux or Android, or import a recording.', 8000); return; }
  if (ENGINES[S.engine].key && !(await keyFor(ENGINES[S.engine].key))) { status('Add your key in Settings first, or pick an "On this device" engine.', 7000); openSettings(); return; }
  let stream; try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } }); }
  catch (e) { status('Termite needs the microphone to record. Allow it, then try again.', 8000); return; }
  const ctx = new AudioContext(); await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' })));
  const src = ctx.createMediaStreamSource(stream), node = new AudioWorkletNode(ctx, 'termite-tap'), ratio = ctx.sampleRate / SR;
  const mime = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4', 'audio/webm'].find(t => window.MediaRecorder?.isTypeSupported?.(t)) || '';
  const mr = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 48000 } : {}), parts = [];
  rec = { stream, ctx, node, mr, parts, buf: [], bufLen: 0, t0: M.dur || 0, paused: false, pos: 0, lvl: 0 };
  let carry = 0;
  node.port.onmessage = ({ data: x }) => { if (!rec || rec.paused) return; const out = new Float32Array(Math.floor((x.length - carry) / ratio) + 1); let n = 0, pk = 0;
    for (let p = carry; p < x.length; p += ratio) { const i = Math.floor(p), f = p - i, v = x[i] * (1 - f) + (x[i + 1] ?? x[i]) * f; out[n++] = v; pk = Math.max(pk, Math.abs(v)); }
    carry = (carry + n * ratio) - x.length; const o = out.subarray(0, n); rec.buf.push(o); rec.bufLen += n; M.dur += n / SR; rec.lvl = Math.max(pk, rec.lvl * .9); flush(false); };
  src.connect(node); mr.ondataavailable = e => { if (e.data.size) { parts.push(e.data); dbPut('a', M.id, new Blob(parts, { type: mr.mimeType })).catch(() => {}); } };
  mr.start(10000); M.state = 'recording'; if (!M.title) M.title = $('#mt-title').value || 'Meeting'; save(true);
  try { rec.lock = await navigator.wakeLock?.request('screen'); } catch (e) {}
  if (!curSpeaker && people().length === 1) setSpeaker(people()[0]);
  tick(); drawRec(); }
function pause(){ if (!rec) return; rec.paused = !rec.paused; rec.paused ? rec.mr.pause() : rec.mr.resume(); if (rec.paused) flush(true); drawRec(); }
async function stop(){ if (!rec) return; const r = rec; flush(true); r.mr.onstop = async () => { const prev = audioBlob && M.state !== 'new' ? [audioBlob] : []; audioBlob = new Blob([...prev.filter(Boolean), ...r.parts], { type: r.mr.mimeType || 'audio/webm' }); await dbPut('a', M.id, audioBlob); drawAudio(); };
  r.mr.stop(); r.stream.getTracks().forEach(t => t.stop()); try { r.node.disconnect(); await r.ctx.close(); } catch (e) {} try { await r.lock?.release(); } catch (e) {}
  rec = null; M.state = 'stopped'; save(true); drawRec(); setNote(queue.length ? 'Finishing the transcript…' : ''); }
function tick(){ if (!rec) return; const t = $('#mt-clock'); if (t) t.textContent = fmt(M.dur); const l = $('#mt-level'); if (l) l.style.setProperty('--lv', Math.min(1, rec.lvl * 2.2).toFixed(3)); rec.lvl *= .92; requestAnimationFrame(tick); }
function setSpeaker(name){ curSpeaker = name; const t = M.dur;
  if (rec && !rec.paused && rec.bufLen > SR * 1.5) flush(true);
  M.marks.push({ t, kind: 'speaker', text: name }); save(); drawSpeakers(); }
function mark(kind){ const box = $('#mt-marktext'), text = box.value.trim(); M.marks.push({ t: M.dur, kind, text, who: curSpeaker }); box.value = ''; save(); drawMarks(); status(kind === 'decision' ? 'Decision marked.' : kind === 'action' ? 'Action item marked.' : 'Highlight marked.', 2500); }

/* ---------- importing a recording ---------- */
async function importFile(f){
  if (!f) return; if (rec) await stop();
  if (ENGINES[S.engine].key && !(await keyFor(ENGINES[S.engine].key))) { status('Add your key in Settings first, or pick an "On this device" engine.', 7000); openSettings(); return; }
  setNote('Reading the recording…');
  try { const buf = await f.arrayBuffer(); const tmp = new AudioContext(); const dec = await tmp.decodeAudioData(buf.slice(0)); tmp.close();
    const off = new OfflineAudioContext(1, Math.ceil(dec.duration * SR), SR), s = off.createBufferSource(); s.buffer = dec; s.connect(off.destination); s.start(); const pcm = (await off.startRendering()).getChannelData(0);
    if (!M.title) { M.title = f.name.replace(/\.[^.]+$/, ''); $('#mt-title').value = M.title; }
    audioBlob = f; await dbPut('a', M.id, f); const base = M.dur || 0; M.dur = base + pcm.length / SR; M.state = 'stopped'; save(true); drawAudio(); drawRec();
    let p = 0; while (p < pcm.length) { const end = pcm.length - p <= SR * 30 ? pcm.length : p + quietCut(pcm.subarray(p, p + SR * 28), SR * 16, SR * 28); enqueue(pcm.slice(p, end), base + p / SR); p = end; }
    setNote(`Transcribing ${fmt(pcm.length / SR)} of audio…`); }
  catch (e) { setNote(''); status('Couldn\'t read that recording: ' + (e.message || e) + '. Try MP3, M4A, WAV, OGG, WEBM or a video file.', 9000); } }

/* ---------- automatic speakers (Deepgram, whole recording at once so speakers stay consistent) ---------- */
async function autoSpeakers(){
  const key = await keyFor('deepgram'); if (!key) { status('Automatic speakers use Deepgram. Add a Deepgram key in Settings (new accounts get free credit).', 9000); openSettings(); return; }
  if (!audioBlob) { status('Record or import the meeting first.'); return; }
  setNote('Finding who spoke when (Deepgram)…');
  try { const q = new URLSearchParams({ model: 'nova-3', smart_format: 'true', punctuate: 'true', diarize: 'true', utterances: 'true', ...(M.lang ? { language: M.lang } : { detect_language: 'true' }) }); if (M.lang === 'en' || !M.lang) terms().slice(0, 50).forEach(k => q.append('keyterm', k));
    const j = await post('https://api.deepgram.com/v1/listen?' + q, { authorization: 'Token ' + key, 'content-type': audioBlob.type || 'audio/webm' }, new Uint8Array(await audioBlob.arrayBuffer()));
    const u = j?.results?.utterances || []; if (!u.length) throw new Error('No speech was found');
    const segs = []; for (const x of u) { const text = await correct(x.transcript, M.lang); if (text) segs.push({ id: uid(), t0: x.start, t1: x.end, speaker: 'Speaker ' + (x.speaker + 1), raw: x.transcript, text }); }
    M.segs = segs; save(); drawSegs(); setNote('');
    status(`Found ${new Set(segs.map(s => s.speaker)).size} speakers. Use "Rename speakers" to put names to them.`, 8000); renameSpeakers(); }
  catch (e) { setNote(''); status('Couldn\'t detect speakers: ' + (e.message || e), 9000); } }
async function renameSpeakers(){ const names = [...new Set(M.segs.map(s => s.speaker).filter(Boolean))]; if (!names.length) { status('No speakers yet.'); return; }
  const opts = people(); const html = names.map((n, i) => `<label class="kf"><span>${esc(n)} <small class="muted">“${esc((M.segs.find(s => s.speaker === n)?.text || '').slice(0, 70))}…”</small></span><input name="s${i}" value="${esc(n)}" list="mt-people"></label>`).join('') + `<datalist id="mt-people">${opts.map(p => `<option value="${esc(p)}">`).join('')}</datalist>`;
  const r = await simpleModal('Rename speakers', html); if (r === 'cancel') return;
  const map = Object.fromEntries(names.map((n, i) => [n, String(r['s' + i] || n).trim() || n])); M.segs.forEach(s => { if (map[s.speaker]) s.speaker = map[s.speaker]; }); save(); drawSegs(); }
function simpleModal(title, html){ return new Promise(res => { const d = document.createElement('dialog'); d.className = 'mt-dlg'; d.innerHTML = `<form method="dialog"><h3>${esc(title)}</h3>${html}<div class="acts"><button class="tb" value="cancel">Cancel</button><button class="tb primary" value="ok">OK</button></div></form>`; document.body.append(d);
  d.querySelector('form').onsubmit = e => { const b = e.submitter?.value; const fd = new FormData(e.target); d.close(); d.remove(); res(b === 'ok' ? Object.fromEntries(fd) : 'cancel'); }; d.showModal(); }); }

/* ---------- AI: polish the transcript and write the minutes ---------- */
const outLangName = () => S.outLang ? LANGS[S.outLang] : M.lang ? LANGS[M.lang] : 'the same language as the meeting';
function transcriptText(withTimes = true){ return M.segs.map(s => `${withTimes ? '[' + fmt(s.t0) + '] ' : ''}${s.speaker ? s.speaker + ': ' : ''}${s.text}`).join('\n'); }
async function polish(){ if (!M.segs.length) { status('There\'s no transcript yet.'); return; } const A = await ai();
  setNote('Polishing the transcript with AI…');
  try { const sys = `You correct speech-to-text transcripts of meetings. Fix mis-heard words, names, numbers, punctuation and capitals. Never summarise, add or remove content, never translate. Keep each line's language. Names and terms that matter: ${terms().join(', ') || 'none given'}.`;
    let done = 0; for (let i = 0; i < M.segs.length; i += 50) { const part = M.segs.slice(i, i + 50);
      const r = (await A.askJSON(`Correct each line. Reply with JSON only: an array of {"i": number, "text": string}, same i values.\n\n${JSON.stringify(part.map((s, k) => ({ i: k, text: s.text })))}`, { system: sys, maxTokens: 6000, onStatus: m => setNote(m) })).data;
      const arr = Array.isArray(r) ? r : r?.lines || r?.items || []; for (const x of arr) { const s = part[x.i]; if (s && typeof x.text === 'string' && x.text.trim() && !s.edited) s.text = x.text.trim(); }
      done += part.length; setNote(`Polished ${done} of ${M.segs.length} lines…`); }
    save(); drawSegs(); setNote(''); status('Transcript polished.', 4000); }
  catch (e) { setNote(''); status(String(e.message || e).includes('No AI') ? 'Polishing needs AI. Open Kiosk › AI settings (Groq, Gemini and OpenRouter have free keys).' : 'Polishing failed: ' + (e.message || e), 9000); } }

const DEC = /\b(we (have )?(agreed|decided|resolved|approved)|it was (agreed|decided|resolved|approved|moved)|(motion|resolution) (was )?(carried|passed|approved|adopted)|resolved that|consensus (was|is) (that|to)|(acordamos|decidimos|se (acordó|decidió|aprobó))|(nous avons décidé|il a été (décidé|convenu)|adopté)|(decidimos|foi (decidido|aprovado))|(beschlossen|vereinbart)|(besloten|afgesproken)|((è stato )?(deciso|approvato)))\b/iu;
const ACT = /\b((I|we|you|he|she|they|\p{Lu}\p{Ll}+) (will|'ll|is going to|are going to|needs? to|has to|have to|must)|to follow up|follow-up|action( item)?:|todo|by (monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|next week|the end of|end of|\d{1,2}(st|nd|rd|th)?\b))/iu;
const DUE = /\b(by|before|until|on)\s+((next\s+)?(monday|tuesday|wednesday|thursday|friday|saturday|sunday|week|month)|tomorrow|the end of (the )?(day|week|month|year|\w+)|end of (the )?\w+|\d{1,2}(st|nd|rd|th)?( of)? \w+|\w+ \d{1,2}(st|nd|rd|th)?|\d{1,2}[/.-]\d{1,2}([/.-]\d{2,4})?)/i;
function offlineMinutes(){ const marks = M.marks.filter(m => m.kind !== 'speaker'), near = t => M.segs.filter(s => s.t1 >= t - 25 && s.t0 <= t + 3).map(s => s.text).join(' ');
  const decisions = [...marks.filter(m => m.kind === 'decision').map(m => m.text || near(m.t)), ...M.segs.filter(s => DEC.test(s.text)).map(s => s.text)];
  const actions = [...marks.filter(m => m.kind === 'action').map(m => ({ task: m.text || near(m.t), owner: m.who || '', due: ((m.text || near(m.t)).match(DUE) || [''])[0] })),
    ...M.segs.filter(s => ACT.test(s.text) && !DEC.test(s.text)).map(s => { const who = (s.text.match(/^(\p{Lu}\p{Ll}+) (will|is going to|needs to|has to)/u) || [])[1]; return { task: s.text, owner: who && !/^(We|I|You|They|He|She|It)$/.test(who) ? who : /^(I|I'll)\b/.test(s.text) ? s.speaker : s.speaker || '', due: (s.text.match(DUE) || [''])[0] }; })];
  const uniq = a => [...new Map(a.map(x => [norm(typeof x === 'string' ? x : x.task).slice(0, 60), x])).values()];
  const ag = M.agenda.split('\n').map(s => s.replace(/^\s*\d+[.)]\s*/, '').trim()).filter(Boolean);
  const items = ag.map(a => { const k = norm(a).split(' ').filter(w => w.length > 3); return { topic: a, points: M.segs.filter(s => k.some(w => norm(s.text).includes(w))).slice(0, 6).map(s => (s.speaker ? s.speaker + ': ' : '') + s.text) }; });
  const hl = marks.filter(m => m.kind === 'note').map(m => m.text || near(m.t));
  if (hl.length) items.push({ topic: 'Highlights', points: hl });
  const nx = M.segs.find(s => /\b(next meeting|next session|we('ll| will) meet again|reunión|prochaine réunion|próxima reunião|nächste sitzung|volgende vergadering|prossima riunione)\b/iu.test(s.text));
  return { summary: '', items, decisions: uniq(decisions).slice(0, 30), actions: uniq(actions).slice(0, 40), next: nx ? nx.text : '', ai: false }; }
async function writeMinutes(){ if (!M.segs.length) { status('There\'s no transcript yet. Record or import the meeting first.'); return; }
  let A = null, usable = []; try { A = await ai(); usable = await A.usable(); } catch (e) {}
  if (!usable.length) { M.minutes = offlineMinutes(); save(); drawMinutes(); status('Minutes drafted on this device. For a proper written summary, add AI in Kiosk › AI settings (Groq, Gemini and OpenRouter have free keys).', 10000); return; }
  setNote('Writing the minutes…'); const marks = M.marks.filter(m => m.kind !== 'speaker').map(m => `[${fmt(m.t)}] ${m.kind.toUpperCase()}${m.who ? ' (' + m.who + ')' : ''}: ${m.text || '(see transcript around this time)'}`).join('\n');
  const head = `Meeting: ${M.title}\nDate: ${M.date} ${M.time}\nPlace: ${M.place}\nChair: ${M.chair}\nPresent: ${M.attendees}\nApologies: ${M.apologies}\nAgenda:\n${M.agenda || '(none given)'}\nMoments marked during the meeting:\n${marks || '(none)'}\n`;
  try { let tx = transcriptText(); if (tx.length > 60000) { const parts = []; for (let i = 0; i < tx.length; i += 50000) parts.push(tx.slice(i, i + 50000)); const notes = [];
      for (const [k, p] of parts.entries()) { setNote(`Reading part ${k + 1} of ${parts.length}…`); notes.push((await A.ask(`Make detailed factual notes of this part of a meeting transcript: topics, who said what that matters, numbers, decisions, actions with owners and dates. Keep names exact.\n\n${p}`, { maxTokens: 3000 })).text); }
      tx = 'NOTES FROM EACH PART OF THE MEETING:\n' + notes.join('\n\n'); }
    const r = (await A.askJSON(`${head}\nTRANSCRIPT:\n${tx}\n\nWrite formal meeting minutes in ${outLangName()}. Be accurate: use only what was said; don't invent owners or dates. Group discussion by agenda item when there is an agenda. Reply with JSON only:
{"summary": "3-6 sentence overview", "items": [{"topic": "agenda item or topic", "points": ["concise discussion point", "..."]}], "decisions": ["decision"], "actions": [{"task": "what", "owner": "who or empty", "due": "when or empty"}], "next": "next meeting date/time/place if mentioned, else empty"}`, { system: 'You are an experienced company secretary who writes clear, neutral, accurate minutes.', maxTokens: 6000, onStatus: m => setNote(m) })).data;
    M.minutes = { summary: r.summary || '', items: r.items || [], decisions: r.decisions || [], actions: (r.actions || []).map(a => typeof a === 'string' ? { task: a, owner: '', due: '' } : a), next: r.next || '', ai: true };
    save(); drawMinutes(); setNote(''); status('Minutes written. Check them, then make the document.', 6000); }
  catch (e) { setNote(''); M.minutes = offlineMinutes(); save(); drawMinutes(); status('AI couldn\'t write them (' + (e.message || e) + '), so a draft was made on this device.', 10000); } }

/* ---------- the document ---------- */
const L = { title: 'Minutes', date: 'Date', time: 'Time', place: 'Place', chair: 'Chair', taker: 'Minutes taken by', present: 'Present', apologies: 'Apologies', agenda: 'Agenda', summary: 'Summary', discussion: 'Discussion', decisions: 'Decisions', actions: 'Action items', action: 'Action', owner: 'Owner', due: 'Due', next: 'Next meeting', approval: 'Approval', approved: 'Approved by the chair', signature: 'Signature', transcript: 'Transcript' };
function docHtml(){ const m = M.minutes || offlineMinutes(), li = a => a.map(x => `<li>${esc(x)}</li>`).join(''), d = new Date(M.date + 'T' + (M.time || '00:00'));
  const when = isNaN(d) ? M.date : d.toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  const row = (k, v) => v ? `<tr><td><b>${esc(k)}</b></td><td>${esc(v)}</td></tr>` : '';
  const ag = M.agenda.split('\n').map(s => s.replace(/^\s*\d+[.)]\s*/, '').trim()).filter(Boolean);
  return `<h1>${esc(L.title)}: ${esc(M.title || 'Meeting')}</h1>
<table>${row(L.date, when)}${row(L.time, M.time)}${row(L.place, M.place)}${row(L.chair, M.chair)}${row(L.taker, M.taker)}${row(L.present, M.attendees.split(/[\n,;]+/).map(s => s.trim()).filter(Boolean).join(', '))}${row(L.apologies, M.apologies.split(/[\n,;]+/).map(s => s.trim()).filter(Boolean).join(', '))}</table>
${ag.length ? `<h2>${L.agenda}</h2><ol>${li(ag)}</ol>` : ''}
${m.summary ? `<h2>${L.summary}</h2>${m.summary.split(/\n+/).map(p => `<p>${esc(p)}</p>`).join('')}` : ''}
${m.items?.some(i => i.points?.length) ? `<h2>${L.discussion}</h2>` + m.items.filter(i => i.points?.length).map((it, i) => `<h3>${i + 1}. ${esc(it.topic)}</h3><ul>${li(it.points)}</ul>`).join('') : ''}
<h2>${L.decisions}</h2>${m.decisions?.length ? `<ol>${li(m.decisions)}</ol>` : '<p>None recorded.</p>'}
<h2>${L.actions}</h2>${m.actions?.length ? `<table><tr><th>#</th><th>${L.action}</th><th>${L.owner}</th><th>${L.due}</th></tr>${m.actions.map((a, i) => `<tr><td>${i + 1}</td><td>${esc(a.task)}</td><td>${esc(a.owner)}</td><td>${esc(a.due)}</td></tr>`).join('')}</table>` : '<p>None recorded.</p>'}
${m.next ? `<h2>${L.next}</h2><p>${esc(m.next)}</p>` : ''}
<h2>${L.approval}</h2><p>${L.approved}: ______________________________ &nbsp; ${L.date}: ______________</p>
${S.transcript && M.segs.length ? `<h2>${L.transcript}</h2>` + M.segs.map(s => `<p><span style="color:#667085">[${fmt(s.t0)}]</span> ${s.speaker ? `<b>${esc(s.speaker)}:</b> ` : ''}${esc(s.text)}</p>`).join('') : ''}`; }
function waText(){ const m = M.minutes || offlineMinutes(); const out = [`*${L.title}: ${M.title || 'Meeting'}*`, `_${M.date}${M.time ? ' ' + M.time : ''}${M.place ? ' · ' + M.place : ''}_`];
  if (m.summary) out.push('', m.summary); if (m.decisions?.length) out.push('', `*${L.decisions}*`, ...m.decisions.map((d, i) => `${i + 1}. ${d}`));
  if (m.actions?.length) out.push('', `*${L.actions}*`, ...m.actions.map(a => `• ${a.task}${a.owner ? ' — ' + a.owner : ''}${a.due ? ' (' + a.due + ')' : ''}`)); if (m.next) out.push('', `*${L.next}:* ${m.next}`);
  return out.join('\n'); }
const docName = () => `${(M.title || 'Meeting').replace(/[^\p{L}\p{N} _.-]+/gu, ' ').trim()} minutes ${M.date}`.replace(/\s+/g, ' ');
async function toWord(){ syncDetails(); if (!M.minutes) await writeMinutes(); if (!M.minutes) return false; close(); T.setMode('write'); await new Promise(r => setTimeout(r, 60)); T.writer.load(docHtml(), docName() + '.docx'); status('Your minutes are open in Word. Save, share, or make a PDF from here.', 7000); return true; }
async function build(kind){ syncDetails(); if (!M.minutes) await writeMinutes(); const keep = $('#doc').innerHTML, keepName = $('#w-name')?.value;
  T.writer.load(docHtml(), docName() + '.docx'); try { const blob = kind === 'pdf' ? await T.writer.pdfBlob() : await T.writer.docxBlob(); let b = blob; try { b = await (await import('./privacy.js')).cleanBlob(blob, docName()); } catch (e) {} return { blob: b, filename: docName() + (kind === 'pdf' ? '.pdf' : '.docx') }; }
  finally { if ($('#mt').hidden === false) { $('#doc').innerHTML = keep; if (keepName != null && $('#w-name')) { $('#w-name').value = keepName; $('#w-name').dispatchEvent(new Event('change')); } } } }
async function saveDoc(kind){ try { setNote('Making the document…'); const { blob, filename } = await build(kind); setNote(''); await T.save(blob, filename); } catch (e) { setNote(''); status('Couldn\'t make the document: ' + (e.message || e), 9000); } }
async function whatsapp(){ const kind = $('#mt-wafmt').value; const text = waText();
  try { setNote('Preparing for WhatsApp…');
    if (kind === 'text') { setNote(''); if (android && TermiteAndroid.shareText) { TermiteAndroid.shareText(text, 'com.whatsapp'); return; } if (desktop) { await window.termiteNet.openApp('whatsapp', { text }); return; } open('https://wa.me/?text=' + encodeURIComponent(text), '_blank'); return; }
    const { blob, filename } = await build(kind); setNote('');
    if (android && TermiteAndroid.shareToChat) { const b64 = toB64(new Uint8Array(await blob.arrayBuffer())), mime = blob.type || 'application/octet-stream';
      let r = TermiteAndroid.shareToChat(b64, filename, mime, 'com.whatsapp', '', text); if (r === 'missing') r = TermiteAndroid.shareToChat(b64, filename, mime, 'com.whatsapp.w4b', '', text);
      if (r === 'missing') { TermiteAndroid.share(b64, filename, mime); status('WhatsApp isn\'t installed, so the share menu opened instead.', 6000); } else status('Pick the chat or group in WhatsApp. The minutes are attached with a summary.', 7000); return; }
    if (desktop) { const r = await window.termiteNet.shareFile(new Uint8Array(await blob.arrayBuffer()), filename, 'whatsapp', { text }); status(r?.copied ? 'WhatsApp is opening with the summary. The file is copied: open the chat and press Ctrl+V to attach it.' : 'Saved to Downloads › Termite. Drag it into the WhatsApp chat.', 10000); return; }
    const file = new File([blob], filename, { type: blob.type });
    if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], text, title: filename }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    await T.save(blob, filename); open('https://wa.me/?text=' + encodeURIComponent(text), '_blank'); status('Saved the file. In WhatsApp, the summary is ready: attach the saved file with the paperclip › Document.', 10000); }
  catch (e) { setNote(''); status('Couldn\'t prepare it: ' + (e.message || e), 9000); } }
async function shareAny(){ syncDetails(); if (!M.minutes) await writeMinutes(); T.share({ name: docName(), text: waText(), make: { docx: { label: 'Word (.docx)', build: () => build('docx') }, pdf: { label: 'PDF', build: () => build('pdf') }, txt: { label: 'Text summary', build: async () => ({ blob: new Blob([waText().replace(/[*_]/g, '')], { type: 'text/plain' }), filename: docName() + '.txt' }) } } }); }
async function saveAudio(){ if (!audioBlob) { status('There\'s no recording yet.'); return; } const ext = /mp4/.test(audioBlob.type) ? 'm4a' : /ogg/.test(audioBlob.type) ? 'ogg' : /wav/.test(audioBlob.type) ? 'wav' : /mpeg/.test(audioBlob.type) ? 'mp3' : 'webm'; await T.save(audioBlob, docName().replace(/ minutes /, ' recording ') + '.' + ext); }

/* ---------- interface ---------- */
let host = null, noteEl = null;
const setNote = m => { if (noteEl) { noteEl.textContent = m; noteEl.hidden = !m; } };
function syncDetails(){ if (!host) return; for (const k of ['title', 'date', 'time', 'place', 'chair', 'taker', 'attendees', 'apologies', 'agenda', 'glossary']) { const el = $('#mt-' + k); if (el) M[k] = el.value; } M.lang = $('#mt-lang').value; }
function build_(){
  host = document.createElement('div'); host.id = 'mt'; host.className = 'mt'; host.hidden = true; host.setAttribute('role', 'dialog'); host.setAttribute('aria-label', 'Meeting minutes');
  host.innerHTML = `<header class="mt-top"><b class="mt-h">🎙 Meeting minutes</b><input id="mt-title" class="mt-name" placeholder="Meeting name, e.g. Board meeting" aria-label="Meeting name"><span class="sp"></span>
    <button class="tb" id="mt-lib" title="Your recorded meetings">Meetings</button><button class="tb" id="mt-new" title="Start a new meeting">New</button><button class="tb" id="mt-set" title="Speech engine, keys and correction">Settings</button><button class="tb" id="mt-x" aria-label="Close">✕</button></header>
  <div class="mt-note" id="mt-note" hidden></div>
  <div class="mt-body">
    <section class="mt-col">
      <details class="mt-card" id="mt-details" open><summary><b>Details</b> <span class="muted">who, when, agenda</span></summary>
        <div class="mt-grid"><label class="kf"><span>Date</span><input type="date" id="mt-date"></label><label class="kf"><span>Time</span><input type="time" id="mt-time"></label>
        <label class="kf"><span>Place or link</span><input id="mt-place" placeholder="Room, address or video link"></label><label class="kf"><span>Chair</span><input id="mt-chair"></label>
        <label class="kf"><span>Present (one per line or commas)</span><textarea id="mt-attendees" rows="3" placeholder="Ann Smith, Kofi Mensah, Priya Shah"></textarea></label><label class="kf"><span>Apologies</span><textarea id="mt-apologies" rows="3"></textarea></label>
        <label class="kf"><span>Minutes taken by</span><input id="mt-taker"></label><label class="kf"><span>Spoken language</span><select id="mt-lang">${langOpts(S.lang, 'Detect automatically')}</select></label></div>
        <label class="kf"><span>Agenda (one item per line)</span><textarea id="mt-agenda" rows="4" placeholder="1. Welcome and apologies\n2. Minutes of the last meeting\n3. Finance report\n4. Any other business"></textarea></label>
        <label class="kf"><span>Words to get right (names, products, places, jargon), so the transcript spells them correctly</span><textarea id="mt-glossary" rows="2" placeholder="e.g. Termite, KYN Passport, Bridgetown, EBITDA"></textarea></label></details>
      <div class="mt-card mt-rec">
        <div class="mt-recrow"><button class="tb mt-big" id="mt-rec" title="Start recording">● Record</button><button class="tb" id="mt-pause" hidden>Pause</button><button class="tb" id="mt-stop" hidden>■ Stop</button>
          <span class="mt-clock" id="mt-clock">0:00</span><span class="mt-level" id="mt-level" aria-hidden="true"><i></i></span></div>
        <div class="mt-recrow"><label class="tb mt-file" title="Transcribe an existing recording or video">Import recording<input type="file" id="mt-file" accept="audio/*,video/*,.mp3,.m4a,.wav,.ogg,.opus,.webm,.mp4,.aac,.flac,.amr,.3gp" hidden></label>
          <select id="mt-engine" aria-label="Speech engine">${Object.entries(ENGINES).map(([k, e]) => `<option value="${k}"${k === S.engine ? ' selected' : ''}>${e.name}</option>`).join('')}</select></div>
        <div class="mt-sub">Who's speaking? <span class="muted">Tap a name when someone starts talking.</span></div><div class="mt-chips" id="mt-speakers"></div>
        <div class="mt-sub">Mark this moment</div>
        <div class="mt-recrow"><input id="mt-marktext" placeholder="Optional: what was decided or who does what"><button class="tb" data-mk="decision">✓ Decision</button><button class="tb" data-mk="action">☐ Action</button><button class="tb" data-mk="note">★ Highlight</button></div>
        <div class="mt-marks" id="mt-marks"></div>
        <div class="mt-queue muted" id="mt-queue"></div>
        <audio id="mt-audio" controls hidden></audio></div>
    </section>
    <section class="mt-col">
      <div class="mt-card"><div class="mt-recrow"><b>Transcript</b><span class="sp"></span><input id="mt-find" placeholder="Find" aria-label="Find in transcript"><input id="mt-repl" placeholder="Replace with" aria-label="Replace with"><button class="tb" id="mt-replgo">Replace all</button></div>
        <div class="mt-recrow mt-fix"><span class="muted">Auto-correct:</span>${[['fillers', 'Fillers (um, uh)'], ['repeats', 'Repeats'], ['punct', 'Punctuation & capitals'], ['spelling', 'Spelling'], ['glossary', 'Names & your words']].map(([k, n]) => `<label><input type="checkbox" data-fix="${k}"${S.fix[k] ? ' checked' : ''}> ${n}</label>`).join('')}
          <button class="tb" id="mt-polish" title="Fix mis-heard words with AI">✨ Polish with AI</button><button class="tb" id="mt-auto" title="Detect who spoke when, automatically (Deepgram)">👥 Find speakers</button><button class="tb" id="mt-rename">Rename speakers</button></div>
        <div class="mt-segs" id="mt-segs"><p class="muted">Press Record, or import a recording. The transcript appears here as the meeting goes, already corrected. Click any line to fix it, and click a time to hear that moment.</p></div></div>
      <div class="mt-card"><div class="mt-recrow"><b>Minutes</b><span class="sp"></span><label class="muted">Write in <select id="mt-out">${langOpts(S.outLang, 'Same language as the meeting')}</select></label><button class="tb primary" id="mt-write">Write the minutes</button></div>
        <div id="mt-min" class="mt-min"></div>
        <div class="mt-recrow mt-out"><label><input type="checkbox" id="mt-tx"${S.transcript ? ' checked' : ''}> Add the full transcript at the end</label></div>
        <div class="mt-recrow mt-out"><button class="tb primary" id="mt-word">Open in Word</button><button class="tb" id="mt-sdocx">Save Word</button><button class="tb" id="mt-spdf">Save PDF</button>
          <span class="mt-wa"><button class="tb mt-wab" id="mt-wa">WhatsApp</button><select id="mt-wafmt" aria-label="What to send to WhatsApp"><option value="pdf">PDF + summary</option><option value="docx">Word + summary</option><option value="text">Summary text only</option></select></span>
          <button class="tb" id="mt-share">Share…</button><button class="tb" id="mt-copy">Copy summary</button><button class="tb" id="mt-saudio">Save recording</button></div></div>
    </section></div>`;
  document.body.append(host); noteEl = $('#mt-note');
  $('#mt-x').onclick = close; $('#mt-new').onclick = newMeeting; $('#mt-lib').onclick = library; $('#mt-set').onclick = openSettings;
  $('#mt-rec').onclick = () => rec ? null : start(); $('#mt-pause').onclick = pause; $('#mt-stop').onclick = stop;
  $('#mt-file').onchange = e => { importFile(e.target.files[0]); e.target.value = ''; };
  $('#mt-engine').onchange = e => { S.engine = e.target.value; keepS(); if (ENGINES[S.engine].key) keyFor(ENGINES[S.engine].key).then(k => { if (!k) openSettings(); }); };
  host.querySelectorAll('[data-mk]').forEach(b => b.onclick = () => mark(b.dataset.mk));
  $('#mt-marktext').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); mark('note'); } };
  host.querySelectorAll('[data-fix]').forEach(c => c.onchange = () => { S.fix[c.dataset.fix] = c.checked; keepS(); recorrect(); });
  $('#mt-polish').onclick = polish; $('#mt-auto').onclick = autoSpeakers; $('#mt-rename').onclick = renameSpeakers;
  $('#mt-replgo').onclick = () => { const f = $('#mt-find').value; if (!f) return; const rx = new RegExp(f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'); let n = 0; M.segs.forEach(s => { const t = s.text.replace(rx, () => { n++; return $('#mt-repl').value; }); if (t !== s.text) { s.text = t; s.edited = true; } }); save(); drawSegs(); status(`Replaced ${n}.`); };
  $('#mt-find').oninput = () => drawSegs();
  $('#mt-out').onchange = e => { S.outLang = e.target.value; keepS(); };
  $('#mt-tx').onchange = e => { S.transcript = e.target.checked; keepS(); };
  $('#mt-write').onclick = () => { syncDetails(); writeMinutes(); };
  $('#mt-word').onclick = toWord; $('#mt-sdocx').onclick = () => saveDoc('docx'); $('#mt-spdf').onclick = () => saveDoc('pdf'); $('#mt-wa').onclick = whatsapp; $('#mt-share').onclick = shareAny; $('#mt-saudio').onclick = saveAudio;
  $('#mt-copy').onclick = async () => { syncDetails(); try { await navigator.clipboard.writeText(waText()); status('Summary copied. Paste it into WhatsApp, email or anywhere.', 5000); } catch (e) { status('Copying was blocked here.'); } };
  host.addEventListener('input', e => { const id = e.target.id; if (/^mt-(title|date|time|place|chair|taker|attendees|apologies|agenda|glossary|lang)$/.test(id)) { syncDetails(); if (id === 'mt-glossary') { S.glossary = M.glossary; keepS(); } if (id === 'mt-attendees' || id === 'mt-chair') drawSpeakers(); save(); } });
  $('#mt-lang').onchange = () => { syncDetails(); S.lang = M.lang; keepS(); save(); };
  $('#mt-segs').addEventListener('click', e => { const t = e.target.closest('[data-t]'); if (t) { play(+t.dataset.t); return; } const x = e.target.closest('[data-del]'); if (x) { M.segs = M.segs.filter(s => s.id !== x.dataset.del); save(); drawSegs(); } });
  $('#mt-segs').addEventListener('input', e => { const el = e.target.closest('[data-seg]'); if (!el) return; const s = M.segs.find(x => x.id === el.dataset.seg); if (s) { s.text = el.innerText.trim(); s.edited = true; save(); } });
  $('#mt-segs').addEventListener('change', e => { const el = e.target.closest('[data-spk]'); if (!el) return; const s = M.segs.find(x => x.id === el.dataset.spk); if (!s) return; let v = el.value; if (v === '+') { v = prompt('Speaker name') || ''; } s.speaker = v; save(); drawSegs(); });
  $('#mt-min').addEventListener('input', e => { const el = e.target; if (!M.minutes || !el.dataset.k) return; const [k, i, f] = el.dataset.k.split('.'); const v = el.innerText.trim();
    if (k === 'summary' || k === 'next') M.minutes[k] = v; else if (k === 'decisions') M.minutes.decisions[+i] = v; else if (k === 'actions') M.minutes.actions[+i][f] = v; else if (k === 'points') { const [a, b] = i.split('-').map(Number); M.minutes.items[a].points[b] = v; } save(); });
  $('#mt-min').addEventListener('click', e => { const b = e.target.closest('[data-add],[data-rm]'); if (!b || !M.minutes) return; const m = M.minutes;
    if (b.dataset.add === 'decisions') m.decisions.push(''); if (b.dataset.add === 'actions') m.actions.push({ task: '', owner: '', due: '' }); if (b.dataset.rm) { const [k, i] = b.dataset.rm.split('.'); m[k].splice(+i, 1); } save(); drawMinutes(); });
}
function play(t){ const a = $('#mt-audio'); if (!audioBlob) return; a.hidden = false; try { a.currentTime = t; } catch (e) {} a.play().catch(() => {}); }
function drawAudio(){ const a = $('#mt-audio'); if (!a) return; if (a.src) URL.revokeObjectURL(a.src); a.hidden = !audioBlob; if (audioBlob) a.src = URL.createObjectURL(audioBlob); }
function drawRec(){ const on = !!rec; $('#mt-rec').hidden = on; $('#mt-pause').hidden = !on; $('#mt-stop').hidden = !on; $('#mt-pause').textContent = rec?.paused ? '▶ Resume' : '❚❚ Pause';
  $('#mt-rec').textContent = M.dur ? '● Continue recording' : '● Record'; host.classList.toggle('mt-live', on && !rec?.paused); $('#mt-clock').textContent = fmt(M.dur); $('#mt-engine').disabled = on; }
function drawSpeakers(){ const el = $('#mt-speakers'); if (!el) return; const ps = people(); el.innerHTML = (ps.length ? ps : []).map(p => `<button class="tb chip" aria-pressed="${p === curSpeaker}">${esc(p)}</button>`).join('') + `<button class="tb chip" data-other aria-pressed="${!!curSpeaker && !ps.includes(curSpeaker)}">${curSpeaker && !ps.includes(curSpeaker) ? esc(curSpeaker) : '+ Someone else'}</button>` + (ps.length ? '' : '<span class="muted"> Add names under Details › Present.</span>');
  el.querySelectorAll('button').forEach(b => b.onclick = () => { if (b.dataset.other !== undefined) { const n = prompt('Who is speaking?', ''); if (n) setSpeaker(n.trim()); } else setSpeaker(b.textContent); }); }
function drawMarks(){ const el = $('#mt-marks'); if (!el) return; const ms = M.marks.filter(m => m.kind !== 'speaker'); el.innerHTML = ms.map(m => `<span class="mt-mark mt-${m.kind}">${m.kind === 'decision' ? '✓' : m.kind === 'action' ? '☐' : '★'} ${fmt(m.t)} ${esc(m.text || '')}</span>`).join(''); }
function drawQueue(){ const el = $('#mt-queue'); if (!el) return; el.textContent = queue.length ? `Transcribing… ${queue.length} part${queue.length > 1 ? 's' : ''} to go.${M.failed ? ` ${M.failed} couldn't be done.` : ''}` : M.failed ? `${M.failed} part${M.failed > 1 ? 's' : ''} couldn't be transcribed.` : ''; }
function drawSegs(follow){ const el = $('#mt-segs'); if (!el) return; if (!M.segs.length) return; const f = ($('#mt-find')?.value || '').toLowerCase(), ps = [...new Set([...people(), ...M.segs.map(s => s.speaker).filter(Boolean)])];
  const near = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  el.innerHTML = M.segs.filter(s => !f || s.text.toLowerCase().includes(f) || (s.speaker || '').toLowerCase().includes(f)).map(s => `<div class="mt-seg"><button class="mt-t" data-t="${s.t0}" title="Play from here">${fmt(s.t0)}</button>
    <select data-spk="${s.id}" aria-label="Speaker"><option value="">—</option>${ps.map(p => `<option${p === s.speaker ? ' selected' : ''}>${esc(p)}</option>`).join('')}<option value="+">New name…</option></select>
    <div class="mt-tx" contenteditable="true" spellcheck="true" data-seg="${s.id}" lang="${esc(M.lang || '')}">${esc(s.text)}</div><button class="mt-del" data-del="${s.id}" title="Delete this line" aria-label="Delete line">✕</button></div>`).join('');
  if (follow && near) el.scrollTop = el.scrollHeight; }
function drawMinutes(){ const el = $('#mt-min'); if (!el) return; const m = M.minutes; if (!m) { el.innerHTML = '<p class="muted">When the meeting is over, press <b>Write the minutes</b>. With AI set up (Kiosk › AI settings; free keys work), you get a written summary, discussion by agenda item, decisions and action items with owners and dates. Without AI, Termite drafts them on this device from the transcript and the moments you marked.</p>'; return; }
  const ce = (k, v) => `<div class="mt-ce" contenteditable="true" data-k="${k}">${esc(v)}</div>`;
  el.innerHTML = `${m.ai ? '' : '<p class="mt-hint">Drafted on this device without AI: decisions and action items were picked out of the transcript and the moments you marked. Check them and type a summary. For a fully written version, set up AI in Kiosk › AI settings (free keys work) and press Write the minutes again.</p>'}<h4>Summary</h4>${ce('summary', m.summary)}
    ${m.items?.length ? '<h4>Discussion</h4>' + m.items.map((it, a) => `<p><b>${esc(it.topic)}</b></p><ul>${(it.points || []).map((p, b) => `<li>${ce(`points.${a}-${b}`, p)}</li>`).join('')}</ul>`).join('') : ''}
    <h4>Decisions <button class="tb mini" data-add="decisions">+ Add</button></h4><ol>${m.decisions.map((d, i) => `<li>${ce('decisions.' + i, d)}<button class="mt-del" data-rm="decisions.${i}" aria-label="Remove">✕</button></li>`).join('')}</ol>
    <h4>Action items <button class="tb mini" data-add="actions">+ Add</button></h4><table class="mt-act"><tr><th>Action</th><th>Owner</th><th>Due</th><th></th></tr>${m.actions.map((a, i) => `<tr><td>${ce(`actions.${i}.task`, a.task)}</td><td>${ce(`actions.${i}.owner`, a.owner)}</td><td>${ce(`actions.${i}.due`, a.due)}</td><td><button class="mt-del" data-rm="actions.${i}" aria-label="Remove">✕</button></td></tr>`).join('')}</table>
    <h4>Next meeting</h4>${ce('next', m.next)}`; }
function fill(){ for (const k of ['title', 'date', 'time', 'place', 'chair', 'taker', 'attendees', 'apologies', 'agenda', 'glossary']) { const el = $('#mt-' + k); if (el) el.value = M[k] || ''; } $('#mt-lang').value = M.lang || '';
  curSpeaker = ''; drawSpeakers(); drawMarks(); drawQueue(); drawRec(); drawMinutes(); if (M.segs.length) drawSegs(); else $('#mt-segs').innerHTML = '<p class="muted">Press Record, or import a recording. The transcript appears here as the meeting goes, already corrected. Click any line to fix it, and click a time to hear that moment.</p>'; drawAudio(); }
async function load(id){ const m = await dbGet('m', id); if (!m) return; M = m; audioBlob = (await dbGet('a', id)) || null; if (M.state === 'recording') { M.state = 'stopped'; status('This meeting was interrupted. The recording and transcript up to that point were kept.', 8000); } fill(); }
async function newMeeting(){ if (rec) { status('Stop the recording first.'); return; } M = blank(); audioBlob = null; M.failed = 0; fill(); $('#mt-details').open = true; $('#mt-title').focus(); }
async function library(){ const all = (await dbAll()).sort((a, b) => b.created - a.created); const d = document.createElement('dialog'); d.className = 'mt-dlg';
  d.innerHTML = `<h3>Your meetings</h3><p class="muted">Kept on this device only.</p><div class="mt-libl">${all.length ? all.map(m => `<div class="mt-li"><button class="tb" data-open="${m.id}"><b>${esc(m.title || 'Untitled')}</b> <span class="muted">${esc(m.date)} · ${fmt(m.dur)} · ${m.segs.length} lines${m.minutes ? ' · minutes' : ''}</span></button><button class="tb" data-rmm="${m.id}" aria-label="Delete">🗑</button></div>`).join('') : '<p>No meetings yet.</p>'}</div><div class="acts"><button class="tb" data-close>Close</button></div>`;
  document.body.append(d); d.showModal(); d.onclick = async e => { const o = e.target.closest('[data-open]'), r = e.target.closest('[data-rmm]');
    if (o) { if (rec) { status('Stop the recording first.'); return; } d.close(); d.remove(); await load(o.dataset.open); }
    else if (r) { if (!confirm('Delete this meeting and its recording?')) return; await dbDel('m', r.dataset.rmm); await dbDel('a', r.dataset.rmm); r.closest('.mt-li').remove(); if (r.dataset.rmm === M.id) newMeeting(); }
    else if (e.target.closest('[data-close]')) { d.close(); d.remove(); } }; }
async function openSettings(){ const g = await keyFor('groq'), o = await keyFor('openai'); const d = document.createElement('dialog'); d.className = 'mt-dlg';
  d.innerHTML = `<form method="dialog"><h3>Meeting minutes settings</h3>
    <p class="muted">"On this device" engines are private and free: the speech model downloads once, then works offline. Cloud engines are the most accurate and send the audio to that service. Keys stay on this device.</p>
    <label class="kf"><span>Groq key (free: console.groq.com/keys)${g && !S.keys.groq ? ' — using the one from Kiosk AI settings' : ''}</span><input name="groq" value="${esc(S.keys.groq)}" autocomplete="off"></label>
    <label class="kf"><span>OpenAI key (platform.openai.com/api-keys)${o && !S.keys.openai ? ' — using the one from Kiosk AI settings' : ''}</span><input name="openai" value="${esc(S.keys.openai)}" autocomplete="off"></label>
    <label class="kf"><span>Deepgram key (console.deepgram.com; automatic speakers)</span><input name="deepgram" value="${esc(S.keys.deepgram)}" autocomplete="off"></label>
    <p class="muted">Polishing and writing the minutes use the AI set up in Kiosk › AI settings (Claude, OpenAI, Venice, DeepSeek, or free Groq, Gemini and OpenRouter keys).</p>
    <div class="acts"><button class="tb" value="cancel">Cancel</button><button class="tb primary" value="ok">Save</button></div></form>`;
  document.body.append(d); d.showModal(); d.querySelector('form').onsubmit = e => { if (e.submitter?.value === 'ok') { const f = new FormData(e.target); for (const k of ['groq', 'openai', 'deepgram']) S.keys[k] = String(f.get(k) || '').trim(); keepS(); status('Saved.'); } setTimeout(() => d.remove()); }; }

export async function open(){ if (!host) { build_(); const all = await dbAll().catch(() => []); const last = all.sort((a, b) => b.created - a.created)[0]; if (last && (last.state === 'recording' || (!last.minutes && last.segs.length))) await load(last.id); else fill(); }
  host.hidden = false; document.body.classList.add('mt-open'); }
export function close(){ if (!host) return; syncDetails(); save(true); host.hidden = true; document.body.classList.remove('mt-open'); if (rec) status('Still recording in the background. Open Meeting minutes to stop.', 6000); }
export const api = { get M(){ return M; }, correct, transcribe, enqueue, writeMinutes, docHtml, waText, build, offlineMinutes, glossaryFix, importFile };
