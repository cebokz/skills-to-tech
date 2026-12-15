/**
 * Free "meaning codes" (text embeddings) on our own server - no API, no fee.
 * all-MiniLM-L6-v2 (384 numbers per text, quantised), via transformers.js.
 * Used by the recruiter shortlist funnel (candidate-index.js): "BI dashboards"
 * lands near "Power BI reporting" even with no shared words.
 *
 *   embed(texts[]) -> Float32Array[] (unit length, so dot product = similarity)
 *   dot(a, b)      -> similarity, -1..1
 *
 * The model (~23 MB) SHIPS WITH THE SERVER in server/models/ - never downloaded
 * at runtime: Hugging Face rate-limits (HTTP 429) the shared Google Cloud
 * addresses, which broke the first live search (2026-12-13). Only if the
 * bundled copy is missing does it fall back to downloading. Loading takes a
 * few seconds per server start; embedding ~10 ms/text.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const MODEL = 'Xenova/all-MiniLM-L6-v2';
let pipe;
async function load() {
  if (!pipe) {
    pipe = (async () => {
      const { pipeline, env } = await import('@huggingface/transformers');
      const bundled = path.join(path.dirname(require.resolve('./embed')), '..', 'models');
      if (fs.existsSync(path.join(bundled, MODEL, 'onnx', 'model_quantized.onnx'))) {
        env.localModelPath = bundled;
        env.allowRemoteModels = false; // never touch the network for the model
      } else {
        env.cacheDir = process.env.S2T_MODEL_DIR || path.join(os.tmpdir(), 's2t-models');
      }
      return pipeline('feature-extraction', MODEL, { dtype: 'q8' });
    })();
    pipe.catch(() => (pipe = null)); // let a later call retry after a failed download
  }
  return pipe;
}

async function embed(texts) {
  if (!texts.length) return [];
  const p = await load();
  const out = [];
  for (let i = 0; i < texts.length; i += 32) {
    const t = await p(texts.slice(i, i + 32).map((s) => String(s).slice(0, 2000)), { pooling: 'mean', normalize: true });
    const dims = t.dims[1];
    for (let r = 0; r < t.dims[0]; r++) out.push(Float32Array.from(t.data.subarray(r * dims, (r + 1) * dims)));
  }
  return out;
}

function dot(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

module.exports = { embed, dot, MODEL, warm: load };
