/* NUCLEAR EYE: the selfie. Cuts the person out, so that the explosion stands behind them and nothing on them burns,
   and turns their pose at the moment of the flash into a graphic shadow print on a wall, as a stencil and never as an injury.
   Cutout: MediaPipe Selfie Segmentation (Google, Apache 2.0), runs on the phone. */
(function (root) {
  const make = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
  const Seg = { state: 'off', err: '', ms: 0, busy: false };
  let seg, done;
  Seg.start = async () => {
    if (Seg.state !== 'off') return; Seg.state = 'loading';
    try {
      await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'person/selfie_segmentation.js'; s.onload = ok; s.onerror = () => no(new Error('cutout file did not load')); document.head.append(s); });
      seg = new SelfieSegmentation({ locateFile: (f) => 'person/' + f }); seg.setOptions({ modelSelection: 0, selfieMode: false });
      seg.onResults((r) => { const c = make(256, 256), g = c.getContext('2d'); g.drawImage(r.segmentationMask, 0, 0, 256, 256); done?.(c); });
      await seg.initialize(); Seg.state = 'ready';
    } catch (e) { Seg.state = 'failed'; Seg.err = String(e && e.message || e); }
  };
  /* Resolves to a 256 x 256 canvas whose opacity says "person", or null. One picture at a time. */
  Seg.cut = async (src) => {
    if (Seg.state !== 'ready' || Seg.busy) return null;
    Seg.busy = true; const t0 = performance.now(); let out = null; done = (c) => (out = c);
    try { await seg.send({ image: src }); Seg.ms = performance.now() - t0; Seg.fails = 0; } catch (e) { Seg.err = String(e && e.message || e); if ((Seg.fails = (Seg.fails || 0) + 1) > 3) Seg.state = 'failed'; }
    Seg.busy = false; return out;
  };
  const st = (a, b, x) => { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
  function noise(w, h, cell, seed) { // smooth random values, 0..1
    const gw = Math.ceil(w / cell) + 2, gh = Math.ceil(h / cell) + 2, c = make(gw, gh), g = c.getContext('2d'), im = g.createImageData(gw, gh);
    for (let i = 0; i < gw * gh; i++) { seed = (seed * 16807) % 2147483647; im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = (seed / 2147483647) * 255; im.data[i * 4 + 3] = 255; }
    g.putImageData(im, 0, 0); const o = make(w, h), q = o.getContext('2d', { willReadFrequently: true }); q.imageSmoothingEnabled = true; q.imageSmoothingQuality = 'high'; q.drawImage(c, 0, 0, gw * cell, gh * cell);
    const d = q.getImageData(0, 0, w, h).data, r = new Float32Array(w * h); for (let i = 0; i < r.length; i++) r[i] = d[i * 4] / 255; return r;
  }
  function blur(a, w, h, r) { // box blur, twice
    for (let p = 0; p < 2; p++) { const b = new Float32Array(a.length);
      for (let y = 0; y < h; y++) { const o = y * w; let s = 0; for (let k = -r; k <= r; k++) s += a[o + Math.max(0, Math.min(w - 1, k))]; for (let x = 0; x < w; x++) { b[o + x] = s / (2 * r + 1); s += a[o + Math.min(w - 1, x + r + 1)] - a[o + Math.max(0, x - r)]; } }
      const c = new Float32Array(a.length);
      for (let x = 0; x < w; x++) { let s = 0; for (let k = -r; k <= r; k++) s += b[Math.max(0, Math.min(h - 1, k)) * w + x]; for (let y = 0; y < h; y++) { c[y * w + x] = s / (2 * r + 1); s += b[Math.min(h - 1, y + r + 1) * w + x] - b[Math.max(0, y - r) * w + x]; } }
      a = c; }
    return a;
  }
  /* photo: canvas with the pose. person: cutout of the same size and framing. */
  function print(photo, person, caption) {
    const w = photo.width, h = photo.height, n = w * h, read = (c) => c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
    const p = read(photo), m = read(person), lum = new Float32Array(n), a = new Float32Array(n); let sum = 0, cnt = 1e-6;
    for (let i = 0; i < n; i++) { lum[i] = (p[i * 4] * 0.3 + p[i * 4 + 1] * 0.59 + p[i * 4 + 2] * 0.11) / 255; a[i] = m[i * 4 + 3] / 255; sum += lum[i] * a[i]; cnt += a[i]; }
    const mean = sum / cnt, inA = blur(a, w, h, Math.round(w * 0.035)), soft = blur(Float32Array.from(lum, (v, i) => v * a[i]), w, h, Math.round(w * 0.035)), fineL = blur(lum, w, h, Math.max(1, Math.round(w * 0.0022)));
    const halo = blur(a, w, h, Math.round(w * 0.05)), N1 = noise(w, h, w / 3, 7), N2 = noise(w, h, w / 14, 91), N3 = noise(w, h, w / 70, 33), N4 = noise(w, h, 2, 5);
    const out = make(w, h), g = out.getContext('2d'), im = g.createImageData(w, h), d = im.data;
    for (let i = 0; i < n; i++) {
      const grain = (N4[i] - 0.5) * 0.09 + (N3[i] - 0.5) * 0.10, patch = (N1[i] - 0.5) * 0.16 + (N2[i] - 0.5) * 0.12, pit = st(0.86, 0.95, N3[i] * 0.55 + N4[i] * 0.45);
      const yy = (i / w | 0) / h, glow = 0.05 - 0.13 * yy; let wall = 0.80 + grain + patch + glow - pit * 0.3;
      const edge = st(0.02, 0.5, halo[i]) * (1 - a[i]); wall -= edge * 0.13; // scorched rim
      const X = i % w, Y = i / w | 0, seam = Math.min(Math.abs(Y - h * 0.31), Math.abs(X - w * 0.72)) / w; wall -= (1 - st(0.0008, 0.0035, seam)) * 0.17 + (1 - st(0, 0.02, seam)) * 0.03; // cast concrete: joints and tie holes
      const hole = Math.min(Math.hypot(X - w * 0.13, Y - h * 0.22), Math.hypot(X - w * 0.62, Y - h * 0.22), Math.hypot(X - w * 0.86, Y - h * 0.6), Math.hypot(X - w * 0.13, Y - h * 0.88)) / w; wall -= (1 - st(0.011, 0.015, hole)) * 0.33;
      // stencil: dark shadow, the bright parts of the face stay a little lighter so that the expression can be read
      const local = fineL[i] - soft[i] / Math.max(inA[i], 0.05), k = st(-0.05, 0.06, local * 1.25 + (lum[i] - mean) * 0.2);
      const ink = 0.07 + 0.36 * k * (0.85 + 0.3 * N3[i]) + grain * 0.8 + patch * 0.25, s = st(0.42, 0.60, a[i] + (N3[i] - 0.5) * 0.10);
      const v = wall + (ink - wall) * s * (0.97 - pit * 0.35), j = i * 4;
      d[j] = 255 * v * (1.02 + edge * 0.10); d[j + 1] = 255 * v * (0.975 - edge * 0.03); d[j + 2] = 255 * v * (0.90 - edge * 0.12); d[j + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    g.globalCompositeOperation = 'multiply'; g.fillStyle = '#3a322b'; g.font = `600 ${Math.round(w * 0.034)}px "Barlow Condensed",sans-serif`; g.fillText(caption, w * 0.045, w * 0.075); g.globalCompositeOperation = 'source-over';
    return out;
  }
  root.Selfie = { Seg, print, make };
})(window);
