// Termite speech-to-text on this device: OpenAI's Whisper, run privately with transformers.js (99 languages, no account).
// The model is downloaded once from Hugging Face and then kept on the device, so later meetings work offline.
import { pipeline, env } from './lib/transformers.min.js';

env.backends.onnx.wasm.wasmPaths = new URL('./lib/ort/', import.meta.url).href;
env.useBrowserCache = true;
let asr = null, loaded = '';

async function load(model, local){
  if (asr && loaded === model) return;
  if (local) { env.allowRemoteModels = false; env.allowLocalModels = true; env.localModelPath = local; } else { env.allowRemoteModels = true; env.allowLocalModels = false; }
  const files = {};
  asr = await pipeline('automatic-speech-recognition', model, { dtype: 'q8', device: 'wasm',
    progress_callback: p => { if (p.status === 'progress' && p.file) { files[p.file] = [p.loaded || 0, p.total || 0]; const v = Object.values(files), got = v.reduce((a, b) => a + b[0], 0), all = v.reduce((a, b) => a + b[1], 0); postMessage({ type: 'progress', got, all }); } } });
  loaded = model;
}

onmessage = async ({ data: m }) => {
  try {
    if (m.type === 'load') { await load(m.model, m.local); postMessage({ type: 'ready', id: m.id }); return; }
    if (m.type === 'run') {
      await load(m.model, m.local);
      const out = await asr(m.audio, { language: m.language || null, task: m.task || 'transcribe', return_timestamps: true, chunk_length_s: 30, stride_length_s: 5 });
      postMessage({ type: 'done', id: m.id, text: out.text, chunks: (out.chunks || []).map(c => ({ t0: c.timestamp?.[0] ?? 0, t1: c.timestamp?.[1] ?? null, text: c.text })) });
    }
  } catch (e) { postMessage({ type: 'error', id: m.id, error: String(e?.message || e) }); }
};
