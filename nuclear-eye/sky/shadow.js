/* NUCLEAR EYE: how far everything in the picture is, and from that the shadows that the flash prints on walls and ground.
   Runs on the phone itself, nothing is sent anywhere. Model: Depth Anything V2 Small (Apache 2.0), weights stored in 8 bits.
   It also finds the sky, which is infinitely far: by day and, unlike the small sky model, at night. */
importScripts('ort.wasm.min.js');
ort.env.wasm.wasmPaths = new URL('./', self.location.href).href; ort.env.wasm.numThreads = 1; ort.env.wasm.proxy = false;
const S = 224, n = S * S; let session, cv;
const ready = ort.InferenceSession.create(new URL('depth.onnx', self.location.href).href, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' })
  .then((s) => { session = s; postMessage({ ready: true }); }).catch((e) => postMessage({ error: String(e && e.message || e) }));
const st = (a, b, x) => { x = Math.max(0, Math.min(1, (x - a) / (b - a))); // also falls when a > b
  return x * x * (3 - 2 * x); };
/* raw: nearness from the model. T: half-width and half-height of the picture as tangents. L: direction to the bomb, seen from the camera (right, up, forward).
   Returns per pixel: r = shadow of something standing in the way, g = how much this surface faces the bomb. Real sizes are not needed: shadows keep their shape at any scale. */
function shadows(raw, T, L) {
  const so = Float32Array.from(raw).sort(), far = Math.min(so[n * 0.02 | 0], so[n * 0.9 | 0] * 0.1), top = so[n * 0.98 | 0] - far || 1;
  const z = new Float32Array(n), px = new Float32Array(n), py = new Float32Array(n);
  for (let i = 0; i < n; i++) { const u = ((i % S) + 0.5) / S * 2 - 1, v = 1 - ((i / S | 0) + 0.5) / S * 2; z[i] = 1 / Math.max((raw[i] - far) / top, 0.004); px[i] = u * T[0] * z[i]; py[i] = v * T[1] * z[i]; }
  const up = L.up, out = new Uint8ClampedArray(n * 4), [lx, ly, lz] = L.dir;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x, zi = z[i], o = i * 4; out[o + 3] = 255; if (zi > 200) continue;
    // surface direction, from the neighbour on the same object
    const pick = (a, b) => (Math.abs(z[a] - zi) < Math.abs(z[b] - zi) ? [a, 1] : [b, -1]);
    const [a, sa] = pick(y * S + Math.min(S - 1, x + 3), y * S + Math.max(0, x - 3)), [b, sb] = pick(Math.max(0, y - 3) * S + x, Math.min(S - 1, y + 3) * S + x);
    const ax = (px[a] - px[i]) * sa, ay = (py[a] - py[i]) * sa, az = (z[a] - zi) * sa, bx = (px[b] - px[i]) * sb, by = (py[b] - py[i]) * sb, bz = (z[b] - zi) * sb;
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const m = Math.hypot(nx, ny, nz) || 1; nx /= m; ny /= m; nz /= m;
    if (nx * px[i] + ny * py[i] + nz * zi > 0) { nx = -nx; ny = -ny; nz = -nz; }
    const level = st(0.55, 0.8, nx * up[0] + ny * up[1] + nz * up[2]); // ground: trust that it is level, its slope is noisy
    const face = nx * lx + ny * ly + nz * lz, faceUp = up[0] * lx + up[1] * ly + up[2] * lz;
    const lit = st(-0.02, 0.12, face * (1 - level) + Math.max(faceUp, 0.12) * level); out[o + 1] = lit * 255; out[o + 2] = st(5, 2.2, zi) * 255; if (lit < 0.02) continue; // blue: near enough for the distances to be trusted
    // walk over the picture towards the bomb and look for something in between
    const du = (lx * zi - px[i] * lz) / T[0], dv = -(ly * zi - py[i] * lz) / T[1], big = Math.max(Math.abs(du), Math.abs(dv)); if (big < 1e-6) continue;
    const ux = du / big, uy = dv / big, horiz = Math.abs(du) >= Math.abs(dv), tt = horiz ? T[0] : T[1], l0 = horiz ? lx : ly, p0 = horiz ? px[i] : py[i]; let sh = 0;
    for (let k = 2; k < 230; k += k < 40 ? 1 : 2) {
      const X = x + ux * k, Y = y + uy * k; if (X < 0 || Y < 0 || X >= S || Y >= S) break;
      const c = (horiz ? (X + 0.5) / S * 2 - 1 : 1 - (Y + 0.5) / S * 2) * tt, den = l0 - c * lz; if (Math.abs(den) < 1e-6) break;
      const s = (c * zi - p0) / den; if (s <= 0) break;
      const q = zi + lz * s; if (q < 0.05 || s > zi * 2.2) break;
      const gap = (q - z[(Y | 0) * S + (X | 0)]) / q; if (gap > 0.035 && gap < 0.24) sh = Math.max(sh, st(0.035, 0.07, gap) * (1 - st(0.17, 0.24, gap)) * (1 - st(0.9, 2.2, s / zi)));
      if (sh > 0.97) break;
    }
    out[o] = sh * 255;
  }
  // soften single stray pixels
  const r = new Uint8ClampedArray(n), g = new Uint8ClampedArray(n), h = new Uint8ClampedArray(n);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { let a = 0, b = 0, c = 0, e = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const Y = y + j, X = x + i; if (Y < 0 || X < 0 || Y >= S || X >= S) continue; const w = i || j ? 1 : 2, q = (Y * S + X) * 4; a += out[q] * w; b += out[q + 1] * w; e += out[q + 2] * w; c += w; } r[y * S + x] = a / c; g[y * S + x] = b / c; h[y * S + x] = e / c; }
  for (let i = 0; i < n; i++) { out[i * 4] = r[i]; out[i * 4 + 1] = g[i]; out[i * 4 + 2] = h[i]; }
  return out;
}
onmessage = async ({ data }) => {
  await ready; if (!session) return;
  try {
    const t0 = performance.now(); cv ??= new OffscreenCanvas(S, S);
    const c = cv.getContext('2d', { willReadFrequently: true }); c.drawImage(data.bitmap, 0, 0, S, S); data.bitmap.close();
    const p = c.getImageData(0, 0, S, S).data, x = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { x[i] = (p[i * 4] / 255 - 0.485) / 0.229; x[n + i] = (p[i * 4 + 1] / 255 - 0.456) / 0.224; x[2 * n + i] = (p[i * 4 + 2] / 255 - 0.406) / 0.225; }
    const y = (await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, S, S]) }))[session.outputNames[0]].data;
    const hi = Float32Array.from(y).sort()[n * 0.97 | 0] || 1, sky = new Uint8Array(n), near = new Uint8Array(n); for (let i = 0; i < n; i++) { sky[i] = 255 * st(0.03, 0.008, y[i] / hi); near[i] = 255 * Math.sqrt(Math.max(0, Math.min(1, y[i] / hi))); } // near: for water that comes in from far away
    const map = shadows(y, data.t, data.light), ms = performance.now() - t0;
    postMessage({ map, near, sky, S, ms, id: data.id }, [map.buffer, near.buffer, sky.buffer]);
  } catch (e) { postMessage({ error: String(e && e.message || e), id: data.id }); }
};
