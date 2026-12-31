/* NUCLEAR EYE: holds everything on the real picture. The motion sensor says roughly where the phone points; this compares the
   camera picture with earlier pictures of the same place and takes out what is left. Works from detonation on, on the phone itself. */
(function (root) {
  const D = Math.PI / 180, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((k) => k / l); }, angle = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot(a, b)))) / D;
  const square = (b) => { const z = unit(b.z), x = unit(cross(z, b.y)); return { x, y: cross(x, z), z }; }; // same handedness as the sensor directions
  const turn = (b, w) => { const m = (p, i, q, j, e, k) => [0, 1, 2].map((n) => p[n] * i + q[n] * j + e[n] * k); return square({ x: b.x, y: m(b.y, 1, b.x, -w[2], b.z, w[0]), z: m(b.z, 1, b.x, w[1], b.y, -w[0]) }); }; // w: small turn in the picture's own right, up and forward
  function level(g, w, h) { // brightness against its surroundings, so that changing exposure does not matter
    const r = 6, W = w + 1, S = new Float64Array(W * (h + 1)), o = new Float32Array(w * h); let q = 0;
    for (let y = 0; y < h; y++) { let s = 0; for (let x = 0; x < w; x++) { s += g[y * w + x]; S[(y + 1) * W + x + 1] = S[y * W + x + 1] + s; } }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = Math.max(0, x - r), b = Math.min(w, x + r + 1), c = Math.max(0, y - r), d = Math.min(h, y + r + 1), m = (S[d * W + b] - S[c * W + b] - S[d * W + a] + S[c * W + a]) / ((b - a) * (d - c)), v = Math.max(-0.5, Math.min(0.5, (g[y * w + x] - m) / (m + 24))); o[y * w + x] = v; q += v * v; }
    return { d: o, w, h, tex: Math.sqrt(q / (w * h)) };
  }
  function half(g, w, h) { const W = w >> 1, H = h >> 1, o = new Float32Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = 2 * y * w + 2 * x; o[y * W + x] = (g[i] + g[i + 1] + g[i + w] + g[i + w + 1]) / 4; } return o; }
  /* Finds the small turn that lays picture I, seen in direction b, over the remembered picture K. */
  function fit(K, I, b0, T, start) {
    let b = b0, score = 0, seen = 0;
    for (const [lv, rounds, step] of start === 'look' ? [[2, 0, 1]] : start ? [[2, 6, 1], [1, 6, 1], [0, 3, 2]] : [[1, 5, 1], [0, 3, 2]]) {
      const k = K.lv[lv], c = I.lv[lv], w = c.w, h = c.h;
      for (let it = 0; it <= rounds; it++) {
        const R = [K.b.x, K.b.y, K.b.z].map((a) => [dot(a, b.x), dot(a, b.y), dot(a, b.z)]), A = new Float64Array(6), g = new Float64Array(3); let n = 0, N = 0, sab = 0, saa = 0, sbb = 0;
        for (let y = 2; y < h - 2; y += step) for (let x = 2; x < w - 2; x += step) {
          N++; const cx = ((x + 0.5) / w * 2 - 1) * T[0], cy = (1 - (y + 0.5) / h * 2) * T[1];
          const px = R[0][0] * cx + R[0][1] * cy + R[0][2], py = R[1][0] * cx + R[1][1] * cy + R[1][2], pz = R[2][0] * cx + R[2][1] * cy + R[2][2]; if (pz < 0.2) continue;
          const X = (px / pz / T[0] * 0.5 + 0.5) * k.w - 0.5, Y = (0.5 - py / pz / T[1] * 0.5) * k.h - 0.5, xi = Math.floor(X), yi = Math.floor(Y); if (xi < 1 || yi < 1 || xi >= k.w - 2 || yi >= k.h - 2) continue;
          const fx = X - xi, fy = Y - yi, i = yi * k.w + xi, d = k.d, s = (j) => (d[j] * (1 - fx) + d[j + 1] * fx) * (1 - fy) + (d[j + k.w] * (1 - fx) + d[j + k.w + 1] * fx) * fy;
          const v = s(i), q = c.d[y * w + x], e = v - q; n++; sab += v * q; saa += v * v; sbb += q * q; if (it === rounds) continue;
          const gx = (s(i + 1) - s(i - 1)) * 0.25 * k.w / T[0], gy = -(s(i + k.w) - s(i - k.w)) * 0.25 * k.h / T[1], wt = 1 / (1 + (e / 0.07) ** 2);
          // how the picture point moves for a turn
          const m = (ax, ay, az) => { const ux = R[0][0] * ax + R[0][1] * ay + R[0][2] * az, uy = R[1][0] * ax + R[1][1] * ay + R[1][2] * az, uz = R[2][0] * ax + R[2][1] * ay + R[2][2] * az; return (gx * (ux - px / pz * uz) + gy * (uy - py / pz * uz)) / pz; };
          const j0 = m(0, -1, cy), j1 = m(1, 0, -cx), j2 = m(-cy, cx, 0);
          A[0] += wt * j0 * j0; A[1] += wt * j0 * j1; A[2] += wt * j0 * j2; A[3] += wt * j1 * j1; A[4] += wt * j1 * j2; A[5] += wt * j2 * j2; g[0] -= wt * j0 * e; g[1] -= wt * j1 * e; g[2] -= wt * j2 * e;
        }
        seen = n / N; score = sab / Math.sqrt(saa * sbb + 1e-9); if (it === rounds || seen < 0.2) break;
        const l = 1e-3 * (A[0] + A[3]) + 1e-6, a = A[0] + l, d = A[3] + l, f = A[5] + l, B = A[1], C = A[2], E = A[4], det = a * (d * f - E * E) - B * (B * f - E * C) + C * (B * E - d * C); if (!(Math.abs(det) > 1e-12)) break;
        const r = [((d * f - E * E) * g[0] + (C * E - B * f) * g[1] + (B * E - C * d) * g[2]) / det, ((E * C - B * f) * g[0] + (a * f - C * C) * g[1] + (B * C - a * E) * g[2]) / det, ((B * E - d * C) * g[0] + (B * C - a * E) * g[1] + (a * d - B * B) * g[2]) / det];
        const len = Math.hypot(...r), cap = 3 * D; b = turn(b, len > cap ? r.map((e) => e * cap / len) : r); if (len < 0.004 * D) { it = rounds - 1; }
      }
      if (seen < 0.2) break;
    }
    return { b, score, seen };
  }
  function search(K, I, b, T) { // fast turns: try a grid of directions on the smallest picture, then fit from the best one
    let best = null, at = null; for (let y = -9; y <= 9; y += 1.5) for (let x = -4.5; x <= 4.5; x += 1.5) { const c = turn(b, [x * D, y * D, 0]), q = fit(K, I, c, T, 'look'), v = q.seen > 0.3 ? q.score - Math.hypot(x, y) * 0.004 : -1; if (!best || v > best) { best = v; at = c; } }
    return fit(K, I, at, T, true);
  }
  function create() {
    const cv = document.createElement('canvas'), g = cv.getContext('2d', { willReadFrequently: true });
    const T = { keys: [], fix: null, on: false, ms: 0, score: 0, lost: 0, resets: 0, moved: 0 };
    // the correction, kept as the way from the sensor's view to the true one
    const rel = (a, b) => [a.x, a.y, a.z].map((p) => [dot(p, b.x), dot(p, b.y), dot(p, b.z)]), put = (m, b) => { const f = (r) => [0, 1, 2].map((i) => r[0] * b.x[i] + r[1] * b.y[i] + r[2] * b.z[i]); return square({ x: f(m[0]), y: f(m[1]), z: f(m[2]) }); };
    T.reset = (all) => { T.keys = []; T.out = null; T.lost = 0; if (all) T.fix = null; T.on = false; };
    T.apply = (b) => (T.fix ? put(T.fix, b) : b);
    /* src: camera picture, s: the sensor's view of it, tan: half width and height. Returns the true view. */
    T.step = (src, sw, sh, s, tan, speed, now) => {
      const t0 = performance.now(), w = sw < sh ? 96 : 168, h = Math.round(w * sh / sw / 4) * 4; if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; T.reset(true); }
      g.drawImage(src, 0, 0, w, h); const p = g.getImageData(0, 0, w, h).data, g0 = new Float32Array(w * h); for (let i = 0; i < g0.length; i++) g0[i] = p[i * 4] * 0.3 + p[i * 4 + 1] * 0.59 + p[i * 4 + 2] * 0.11;
      let same = T.last?.length === g0.length && !!T.out; for (let i = 0; same && i < g0.length; i += 7) same = T.last[i] === g0[i]; if (same) return T.out; T.last = g0; // the camera has no new picture yet
      const g1 = half(g0, w, h), g2 = half(g1, w >> 1, h >> 1), I = { lv: [level(g0, w, h), level(g1, w >> 1, h >> 1), level(g2, w >> 2, h >> 2)] }, guess = T.apply(s);
      const key = (b) => { T.keys.push({ lv: I.lv, b, at: now }); if (T.keys.length > 48) T.keys.splice(1, 1); };
      let out = guess; T.tex = I.lv[1].tex; T.on = false;
      if (!T.keys.length) { if (speed < 20 && T.tex > 0.02) { key(guess); T.on = true; T.score = 1; T.lost = 0; T.good = now; } }
      else if (T.tex > 0.02) {
        const near = T.keys.map((k) => [angle(k.b.z, guess.z), k]).sort((a, b) => a[0] - b[0]);
        let r = fit(near[0][1], I, guess, tan, false), kk = near[0]; const poor = () => r.score < 0.62 || r.seen < 0.3 || angle(r.b.z, guess.z) > 4;
        for (const k of near.slice(0, 2)) if (poor() && k[0] < 32 && !(T.lost > 8 && T.lost % 4)) { const q = search(k[1], I, guess, tan); if (q.seen > 0.3 && (q.score > r.score || r.seen < 0.3)) { r = q; kk = k; } }
        const far = angle(r.b.z, guess.z); T.score = r.score;
        if (r.score > 0.5 && r.seen > 0.3 && far < (r.score > 0.7 ? 11 : 4)) {
          out = r.b; T.fix = rel(out, s); T.on = true; T.lost = 0; T.good = now;
          if (angle(kk[1].b.z, out.z) > 9 && r.score > 0.6 && speed < 45) key(out);
        } else { T.lost++; if (speed < 12 && kk[0] < 14 && now - T.good > 2500) { T.reset(false); T.resets++; T.moved++; key(guess); T.good = now; } } // the person walked: this is a new place
      }
      const ms = performance.now() - t0; T.ms = T.ms ? T.ms * 0.9 + ms * 0.1 : ms; return (T.out = out);
    };
    return T;
  }
  root.Track = { create, fit, angle };
})(window);
