import * as ort from './ort.wasm.min.mjs';
import { identify } from './scoring.js';

ort.env.wasm.numThreads = 1;
ort.env.wasm.proxy = false;
ort.env.wasm.wasmPaths = new URL('.', import.meta.url).href;

let ready;
function load() {
  return ready ??= Promise.all([
    ort.InferenceSession.create(new URL('vision.onnx', import.meta.url).href, { executionProviders: ['wasm'] }),
    fetch(new URL('embeddings.json', import.meta.url)).then((response) => {
      if (!response.ok) throw new Error('Could not load recognition labels.');
      return response.json();
    }),
  ]).catch((error) => {
    ready = null;
    throw error;
  });
}

self.onmessage = async ({ data }) => {
  try {
    const [session, labels] = await load();
    const { image_embeds } = await session.run({ pixel_values: new ort.Tensor('float32', data.pixels, [1, 3, 224, 224]) });
    const result = identify(image_embeds.data, labels, data.category);
    self.postMessage({ id: data.id, result });
  } catch (error) {
    console.error("Local photo check failed", error.message);
    self.postMessage({ id: data.id, error: true });
  }
};
