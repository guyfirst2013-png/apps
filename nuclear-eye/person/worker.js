/* NUCLEAR EYE: finds the people in the picture, in the background, so that the screen never waits for it. Nothing is sent anywhere.
   Model: MediaPipe Selfie Segmentation (Google, Apache 2.0), converted from TFLite to ONNX. */
importScripts('../sky/ort.wasm.min.js');
ort.env.wasm.wasmPaths = new URL('../sky/', self.location.href).href; ort.env.wasm.numThreads = 1; ort.env.wasm.proxy = false;
const S = 256, n = S * S, x = new Float32Array(n * 3), cv = new OffscreenCanvas(S, S), g = cv.getContext('2d', { willReadFrequently: true }); let session, old = null, oldAt = 0;
const ready = ort.InferenceSession.create(new URL('person.onnx', self.location.href).href, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' })
  .then((s) => { session = s; postMessage({ ready: true }); }).catch((e) => postMessage({ error: String(e && e.message || e), dead: true }));
onmessage = async ({ data }) => {
  await ready; if (!session) return;
  try {
    const t0 = performance.now(); g.drawImage(data.bitmap, 0, 0, S, S); data.bitmap.close(); const p = g.getImageData(0, 0, S, S).data;
    for (let i = 0; i < n; i++) { x[i] = p[i * 4] / 255; x[n + i] = p[i * 4 + 1] / 255; x[2 * n + i] = p[i * 4 + 2] / 255; }
    const out = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, S, S]) }), y = out[session.outputNames[0]].data, m = new Uint8ClampedArray(n * 4), k = old && t0 - oldAt < 700 ? 0.3 : 0; let sum = 0;
    if (!old) old = new Float32Array(n);
    for (let i = 0; i < n; i++) { const v = y[i] * (1 - k) + old[i] * k; old[i] = v; m[i * 4 + 1] = 255; m[i * 4 + 3] = v * 255; sum += v; } oldAt = t0; // pure green, as strong as "person"
    postMessage({ mask: m, share: sum / n, ms: performance.now() - t0 }, [m.buffer]);
  } catch (e) { postMessage({ error: String(e && e.message || e) }); }
};
