/* NUCLEAR EYE: finds the sky in the camera picture, on the phone itself. Nothing is sent anywhere.
   Model: small U2-Net sky model by xiongzhu666 (MIT), converted from ncnn to ONNX. */
importScripts('ort.wasm.min.js');
ort.env.wasm.wasmPaths = new URL('./', self.location.href).href; ort.env.wasm.numThreads = 1; ort.env.wasm.proxy = false;
let session, size = 256, cv, slow = 0;
const ready = ort.InferenceSession.create(new URL('sky.onnx', self.location.href).href, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' })
  .then((s) => { session = s; postMessage({ ready: true }); }).catch((e) => postMessage({ error: String(e && e.message || e) }));
onmessage = async ({ data }) => {
  await ready; if (!session) return;
  try {
    const t0 = performance.now(), S = size, n = S * S;
    if (!cv || cv.width !== S) cv = new OffscreenCanvas(S, S);
    const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(data.bitmap, 0, 0, S, S); data.bitmap.close();
    const p = g.getImageData(0, 0, S, S).data; let mx = 1;
    for (let i = 0; i < n * 4; i += 4) mx = Math.max(mx, p[i], p[i + 1], p[i + 2]);
    const x = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { x[i] = (p[i * 4] / mx - 0.485) / 0.229; x[n + i] = (p[i * 4 + 1] / mx - 0.456) / 0.224; x[2 * n + i] = (p[i * 4 + 2] / mx - 0.406) / 0.225; }
    const out = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, S, S]) }), y = out[session.outputNames[0]].data;
    const mask = new Uint8Array(n); for (let i = 0; i < n; i++) mask[i] = y[i] * 255;
    const ms = performance.now() - t0;
    if (S === 256 && ms > 650 && ++slow >= 2) size = 192; // weaker phone: smaller picture, faster answer
    postMessage({ mask, S, ms, id: data.id }, [mask.buffer]);
  } catch (e) { postMessage({ error: String(e && e.message || e), id: data.id }); }
};
