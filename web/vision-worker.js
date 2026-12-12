// Termite picture describer on this device: a small image-captioning model run privately with transformers.js.
// Downloaded once from Hugging Face, then kept on the device, so it also works offline.
import { pipeline, env } from './lib/transformers.min.js';
env.backends.onnx.wasm.wasmPaths = new URL('./lib/ort/', import.meta.url).href;
env.useBrowserCache = true;
let cap = null;
onmessage = async ({ data: m }) => {
  try {
    if (m.local) { env.allowRemoteModels = false; env.allowLocalModels = true; env.localModelPath = m.local; } else { env.allowRemoteModels = true; env.allowLocalModels = false; }
    if (!cap) { const files = {};
      cap = await pipeline('image-to-text', m.model || 'Xenova/vit-gpt2-image-captioning', { dtype: 'q8', device: 'wasm',
        progress_callback: p => { if (p.status === 'progress' && p.file) { files[p.file] = [p.loaded || 0, p.total || 0]; const v = Object.values(files); postMessage({ type: 'progress', got: v.reduce((a, b) => a + b[0], 0), all: v.reduce((a, b) => a + b[1], 0) }); } } }); }
    const out = await cap(m.image, { max_new_tokens: 40, num_beams: 3 });
    postMessage({ type: 'done', id: m.id, text: (Array.isArray(out) ? out[0]?.generated_text : out?.generated_text) || '' });
  } catch (e) { postMessage({ type: 'error', id: m.id, error: String(e?.message || e) }); }
};
