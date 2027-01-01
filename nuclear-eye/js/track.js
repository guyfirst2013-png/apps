/* NUCLEAR EYE: holds everything on the real picture. The motion sensor says roughly where the phone points; this compares the
   camera picture with earlier pictures of the same place and takes out what is left. Works from detonation on, on the phone itself. */
(function (root) {
  const D = Math.PI / 180, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((k) => k / l); }, angle = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot(a, b)))) / D;
  const square = (b) => { const z = unit(b.z), x = unit(cross(z, b.y)); return { x, y: cross(x, z), z }; }; // same handedness as the sensor directions
  const turn = (b, w) => { const m = (p, i, q, j, e, k) => [0, 1, 2].map((n) => p[n] * i + q[n] * j + e[n] * k); return square({ x: b.x, y: m(b.y, 1, b.x, -w[2], b.z, w[0]), z: m(b.z, 1, b.x, w[1], b.y, -w[0]) }); }; // w: small turn in the picture's own right, up and forward
  function level(g, w, h, calm = 24) { // brightness against its surroundings, so that changing exposure does not matter
    const r = 6, W = w + 1, S = new Float64Array(W * (h + 1)), o = new Float32Array(w * h); let q = 0;
    for (let y = 0; y < h; y++) { let s = 0; for (let x = 0; x < w; x++) { s += g[y * w + x]; S[(y + 1) * W + x + 1] = S[y * W + x + 1] + s; } }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = Math.max(0, x - r), b = Math.min(w, x + r + 1), c = Math.max(0, y - r), d = Math.min(h, y + r + 1), m = (S[d * W + b] - S[c * W + b] - S[d * W + a] + S[c * W + a]) / ((b - a) * (d - c)), v = Math.max(-0.5, Math.min(0.5, (g[y * w + x] - m) / (m + calm))); o[y * w + x] = v; q += v * v; }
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
  /* Night: lamps as fixed stars. Every bright point gets a place in the world. The direction in which most of them agree is the
     true one, and reflections in the lens, which move the other way, find no company. */
  function points(g, w, h) {
    const o = [], N = w * h; let q = 0; for (let i = 0; i < N; i += 5) q += g[i]; const mean = q / Math.ceil(N / 5);
    for (let y = 3; y < h - 3; y++) for (let x = 3; x < w - 3; x++) {
      const i = y * w + x, v = g[i]; if (v < mean + 12 || v < g[i - 1] || v <= g[i + 1] || v < g[i - w] || v <= g[i + w] || v < g[i - w - 1] || v <= g[i + w + 1] || v < g[i - w + 1] || v <= g[i + w - 1]) continue;
      const ring = (g[i - 3] + g[i + 3] + g[i - 3 * w] + g[i + 3 * w] + g[i - 2 - 2 * w] + g[i + 2 - 2 * w] + g[i - 2 + 2 * w] + g[i + 2 + 2 * w]) / 8, up = v - ring; if (up < 9 || up < 0.22 * v) continue;
      let sx = 0, sy = 0, sw = 0; for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const m = Math.max(0, g[i + b * w + a] - ring - up * 0.15); sx += m * a; sy += m * b; sw += m; }
      o.push({ x: x + sx / sw, y: y + sy / sw, up });
    }
    o.sort((a, b) => b.up - a.up); const cx = (w - 1) / 2, cy = (h - 1) / 2; // a weaker point straight across the middle from a lamp is its reflection in the lens
    return o.filter((p, i) => !(Math.hypot(p.x - cx, p.y - cy) > 5 && o.some((q, j) => j < i && Math.hypot(p.x - cx + q.x - cx, p.y - cy + q.y - cy) < 3.2))).slice(0, 36);
  }
  function stars(map, spots, b, T, w, h, range) {
    const see = spots.map((s) => [((s.x + 0.5) / w * 2 - 1) * T[0], (1 - (s.y + 0.5) / h * 2) * T[1]]), old = [], pairs = [], R = Math.tan(range * D), tol = 0.0105;
    for (const m of map) { const z = dot(m.d, b.z); if (z < 0.3) continue; const u = dot(m.d, b.x) / z, v = dot(m.d, b.y) / z; if (Math.abs(u) < T[0] + R && Math.abs(v) < T[1] + R) old.push([u, v, Math.min(m.n, 6)]); }
    old.forEach((o, i) => see.forEach((c, j) => { const du = o[0] - c[0], dv = o[1] - c[1]; if (Math.hypot(du, dv) < R) pairs.push([du, dv, i, j, o[2]]); }));
    let best = null; for (const p of pairs) { const seen = new Map(); for (const q of pairs) if (Math.abs(q[0] - p[0]) < tol && Math.abs(q[1] - p[1]) < tol) { const k = seen.get(q[3]); if (!k || k[4] < q[4]) seen.set(q[3], q); } const l = [...new Map([...seen.values()].map((q) => [q[2], q])).values()], v = l.reduce((a, q) => a + 0.5 + q[4] / 6, 0) - Math.hypot(p[0], p[1]) * 90; if (!best || v > best.v) best = { v, l }; }
    if (!best || best.l.length < 2) return null;
    // least squares for the small turn: right, up, and roll when there are enough lamps
    let n = 0, a = 0, c = 0, sx = 0, sy = 0, sr = 0, sq = 0; for (const [du, dv, , j, k] of best.l) { const [x, y] = see[j]; n += k; a += du * k; c += dv * k; sx += x * k; sy += y * k; } a /= n; c /= n; sx /= n; sy /= n;
    for (const [du, dv, , j, k] of best.l) { const [x, y] = see[j], X = x - sx, Y = y - sy; sr += k * (X * (dv - c) - Y * (du - a)); sq += k * (X * X + Y * Y); }
    const roll = best.l.length > 3 ? Math.max(-0.03, Math.min(0.03, sr / (sq + 0.02 * n))) : 0; // du = w2 - roll y, dv = roll x - w1
    return { b: turn(b, [-(c - roll * sx), a + roll * sy, roll]), votes: best.l.length, off: Math.hypot(a, c) / D };
  }
  function create() {
    const T = { keys: [], map: [], votes: 0, fix: null, on: false, ms: 0, score: 0, lost: 0, resets: 0, moved: 0 };
    // the correction, kept as the way from the sensor's view to the true one
    const rel = (a, b) => [a.x, a.y, a.z].map((p) => [dot(p, b.x), dot(p, b.y), dot(p, b.z)]), put = (m, b) => { const f = (r) => [0, 1, 2].map((i) => r[0] * b.x[i] + r[1] * b.y[i] + r[2] * b.z[i]); return square({ x: f(m[0]), y: f(m[1]), z: f(m[2]) }); };
    T.reset = (all) => { T.keys = []; T.map = []; T.out = null; T.lost = 0; if (all) { T.fix = null; T.slow = null; } T.on = false; };
    T.apply = (b, fix = T.fix) => (fix ? put(fix, b) : b);
    /* g0: brightness of the camera picture, w x h. s: the sensor's view of it, tan: half width and height. Returns the true view. */
    T.see = (g0, w, h, s, tan, speed, now) => {
      const t0 = performance.now(); if (T.w !== w || T.h !== h) { T.w = w; T.h = h; T.reset(true); }
      let same = T.last?.length === g0.length && !!T.out; for (let i = 0; same && i < g0.length; i += 7) same = T.last[i] === g0[i]; T.same = same; if (same) return T.out; T.last = g0; // the camera has no new picture yet
      const g1 = half(g0, w, h), g2 = half(g1, w >> 1, h >> 1), md = Float32Array.from({ length: 400 }, (_, i) => g0[(i * 7919) % g0.length]).sort()[200], dark = (T.dark = md < (T.dark ? 50 : 40)), calm = dark ? 60 : 24, I = { lv: [level(g0, w, h, calm), level(g1, w >> 1, h >> 1, calm), level(g2, w >> 2, h >> 2, calm)] }, guess = T.apply(s);
      const key = (b) => { T.keys.push({ lv: I.lv, b, at: now }); if (T.keys.length > 48) T.keys.splice(1, 1); };
      const lampsAt = (out) => { // keep the map of lamps up to date
        const spots = points(g0, w, h);
        const hit = new Set(); for (const p of spots) { const c = [((p.x + 0.5) / w * 2 - 1) * tan[0], (1 - (p.y + 0.5) / h * 2) * tan[1]], d = unit([0, 1, 2].map((j) => out.z[j] + out.x[j] * c[0] + out.y[j] * c[1])); let bst = null, ba = 0.6; for (const m of T.map) { const a = angle(m.d, d); if (a < ba && !hit.has(m)) { ba = a; bst = m; } }
            if (bst) { hit.add(bst); const k = Math.max(0.04, 1 / (bst.n + 1)); bst.d = unit(bst.d.map((e, j) => e + (d[j] - e) * k)); bst.n++; } else if (T.map.length < 160) { const m = { d, n: 1 }; T.map.push(m); hit.add(m); } }
          T.map = T.map.filter((m) => { if (hit.has(m)) return true; const z = dot(m.d, out.z), u = dot(m.d, out.x) / z / tan[0], v = dot(m.d, out.y) / z / tan[1]; if (z > 0.3 && Math.abs(u) < 0.92 && Math.abs(v) < 0.92) m.n -= m.n > 8 ? 0.25 : 0.5; return m.n > 0; });
      };
      let out = guess; T.tex = I.lv[1].tex; T.on = false;
      // Two starting points: what the sensor says, and where the picture was a moment ago. If the sensor hiccups, the second one still fits.
      const near = T.keys.map((k) => [angle(k.b.z, guess.z), k]).sort((a, b) => a[0] - b[0]); let best = null;
      if (near.length && T.tex > 0.02) {
        const good = (r) => r && r.score > 0.62 && r.seen > 0.3, tries = [[near[0][1], guess, false]]; if (T.out) { const n2 = T.keys.map((k) => [angle(k.b.z, T.out.z), k]).sort((a, b) => a[0] - b[0])[0]; if (angle(T.out.z, guess.z) > 0.25) tries.push([n2[1], T.out, false]); }
        for (const [k, b, st2] of tries) { if (good(best) && best.score > 0.85) break; const r = fit(k, I, b, tan, st2); r.k = k; r.far = angle(r.b.z, b.z); r.stay = b === T.out && r.far < 1.6 && r.score > 0.4; if (r.seen > 0.3 && r.far < 4 && (!best || r.score > best.score)) best = r; }
        if (!good(best) && !best?.stay) best = null;
      }
      if (best) {
        const jump = T.out ? angle(best.b.z, T.out.z) : 0; out = best.b; T.fix = rel(out, s); T.on = true; T.lost = 0; T.good = now; T.score = best.score; T.jump = jump;
        if (angle(best.k.b.z, out.z) > 9 && speed < 45 && T.keys.every((k) => angle(k.b.z, out.z) > 7)) key(out);
        if (dark) lampsAt(out);
      }
      else if (dark) {
        const spots = points(g0, w, h), first = !T.map.length; let r = first ? null : stars(T.map, spots, guess, tan, w, h, T.lost > 6 ? 11 : 6); if (r && (r.votes < 3 && r.off > 1.2 || r.votes < 4 && r.off > 3.5)) r = null;
        T.votes = r ? r.votes : 0; T.score = r ? Math.min(1, 0.4 + r.votes * 0.08) : 0; if (!T.good) T.good = now;
        if (r) { const r2 = stars(T.map, spots, r.b, tan, w, h, 1.2); if (r2 && r2.votes >= r.votes) r = r2; const k = r.votes > 3 ? 1 : 0.5, m = (p, q) => p.map((e, j) => e + (q[j] - e) * k); out = square({ x: guess.x, y: m(guess.y, r.b.y), z: m(guess.z, r.b.z) }); T.fix = rel(out, s); T.lost = 0; T.good = now; }
        else if (!first) { // few lamps: the motion sensor leads and the dark picture may only nudge it
          T.lost++; const n1 = near[0], q = n1 && n1[0] < 25 && fit(n1[1], I, guess, tan, false); if (q && q.score > 0.5 && q.seen > 0.35 && angle(q.b.z, guess.z) < 1.2) { const k = Math.min(0.5, (q.score - 0.45) * 1.5), m = (p, e) => p.map((v, j) => v + (e[j] - v) * k); out = square({ x: guess.x, y: m(guess.y, q.b.y), z: m(guess.z, q.b.z) }); T.fix = rel(out, s); T.score = q.score; } }
        { // safety: the sensor drifts slowly. A correction that runs away means that the wrong points were followed
          const f = rel(out, s); T.slow = T.slow ? T.slow.map((q, j) => q.map((e, i2) => e + (f[j][i2] - e) * 0.006)) : f; const calmView = put(T.slow, s);
          T.away = angle(calmView.z, out.z) > 3 ? (T.away || 0) + 1 : 0; if (T.away > 25) { out = calmView; T.fix = rel(out, s); T.map = []; T.away = 0; T.resets++; }
        }
        T.on = true;
        if (first || r || T.lost > 20) lampsAt(out);
        if (speed < 25 && (!T.keys.length || T.keys.every((k) => angle(k.b.z, out.z) > 9))) key(out);
        if (T.lost > 60 && speed < 12 && spots.length > 5 && now - T.good > 6000) { T.reset(false); T.resets++; T.good = now; }
      } else if (!T.keys.length) { if (speed < 20 && T.tex > 0.02) { key(guess); T.on = true; T.score = 1; T.lost = 0; T.good = now; } }
      else if (T.tex > 0.02) {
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
  const size = (sw, sh) => { const w = sw < sh ? 96 : 168; return [w, Math.round(w * sh / sw / 4) * 4]; };
  /* Gets a tiny picture out of the camera without making the graphics chip stop and wait: it is ordered now and collected a moment later. */
  function eyelet() {
    const c = document.createElement('canvas'); c.width = c.height = 1; const gl = c.getContext('webgl2', { antialias: false, depth: false, powerPreference: 'high-performance' }); if (!gl) return null;
    const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); return x; }, q = gl.createProgram();
    gl.attachShader(q, sh(gl.VERTEX_SHADER, '#version 300 es\nin vec2 a; out vec2 v; void main(){ v=a*.5+.5; gl_Position=vec4(a,0.,1.); }'));
    gl.attachShader(q, sh(gl.FRAGMENT_SHADER, '#version 300 es\nprecision highp float; in vec2 v; out vec4 o; uniform sampler2D P; uniform vec2 s; void main(){ vec3 c=vec3(0.); for(int y=0;y<6;y++) for(int x=0;x<6;x++) c+=texture(P,v+(vec2(x,y)-2.5)/6.*s).rgb; float l=dot(c/36.,vec3(.3,.59,.11)); o=vec4(l,fract(l*255.),0.,1.); }'));
    gl.linkProgram(q); if (!gl.getProgramParameter(q, gl.LINK_STATUS)) return null; gl.useProgram(q); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); const a = gl.getAttribLocation(q, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    const tex = () => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [['MIN_FILTER', 'LINEAR'], ['MAG_FILTER', 'LINEAR'], ['WRAP_S', 'CLAMP_TO_EDGE'], ['WRAP_T', 'CLAMP_TO_EDGE']]) gl.texParameteri(gl.TEXTURE_2D, gl['TEXTURE_' + k], gl[v]); return t; }, pic = tex(), small = tex(), fb = gl.createFramebuffer(), pb = gl.createBuffer(), us = gl.getUniformLocation(q, 's'); let W = 0, H = 0, fence = null, note = null, asked = 0;
    return {
      get busy() { return !!fence; },
      ask(src, w, h, n, wait) { // the picture stands on its head on purpose: reading starts at the bottom
        if (W !== w || H !== h) { W = w; H = h; gl.bindTexture(gl.TEXTURE_2D, small); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, small, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pb); gl.bufferData(gl.PIXEL_PACK_BUFFER, w * h * 4, gl.STREAM_READ); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); }
        gl.bindTexture(gl.TEXTURE_2D, pic); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, src); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, w, h); gl.uniform2f(us, 1 / w, 1 / h); gl.drawArrays(gl.TRIANGLES, 0, 3);
        if (wait) { const d = new Uint8Array(w * h * 4), g = new Float32Array(w * h); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, d); for (let i = 0; i < g.length; i++) g[i] = d[i * 4]; return g; }
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pb); gl.bufferData(gl.PIXEL_PACK_BUFFER, w * h * 4, gl.STREAM_READ); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); note = n; asked = performance.now();
      },
      get() { // null while it is still on its way
        if (!fence) return null; const s = gl.clientWaitSync(fence, 0, 0); if (s === gl.TIMEOUT_EXPIRED && performance.now() - asked < 400) return null; gl.deleteSync(fence); fence = null; if (s === gl.WAIT_FAILED || s === gl.TIMEOUT_EXPIRED) return null;
        const d = new Uint8Array(W * H * 4); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pb); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, d); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); const g = new Float32Array(W * H); for (let i = 0; i < g.length; i++) g[i] = d[i * 4]; return { g, w: W, h: H, note };
      },
      drop() { if (fence) gl.deleteSync(fence); fence = null; },
    };
  }
  /* Two ways to run it. Exact: every picture is measured before the effect is drawn on it. Background: for phones where that takes too long,
     the screen never waits and uses the newest correction on top of the motion sensor. Starts exact and changes by itself. */
  function remote(url) {
    const T = { keys: { length: 0 }, fix: null, on: false, ms: 0, score: 0, resets: 0, dark: false, mode: 'exact', wait: 0, cost: 0 }, own = create(); let w = null, eye = null, job = 0, last = 0; const sent = []; // sent: when the pictures went out that have no answer yet
    try { w = new Worker(url); eye = eyelet(); w.onerror = () => { w = null; T.mode = 'exact'; }; } catch { w = null; } 
    const take = (d) => { Object.assign(T, { fix: d.fix, on: d.on, score: d.score, resets: d.resets, dark: d.dark, ms: d.ms }); T.keys.length = d.keys; }, cv = eye ? null : document.createElement('canvas');
    if (w) w.onmessage = ({ data: d }) => { if (d.job !== job) return; T.wait = T.wait * 0.9 + (performance.now() - sent.shift()) * 0.1; if (!d.same) take(d, d.shot); };
    T.apply = own.apply; T.reset = (all) => { job++; sent.length = 0; eye?.drop(); T.keys.length = 0; T.on = false; if (all) T.fix = null; own.reset(all); w?.postMessage({ reset: true, all }); };
    T.step = (src, sw, sh, s, tan, speed, now, shot = now) => { // shot: when this picture was taken
      const [W, H] = size(sw, sh), b = (v) => ({ x: v.x, y: v.y, z: v.z }); let got = null; if (T.w !== W) { if (T.w) T.reset(true); T.w = W; }
      if (T.mode === 'exact' && eye) {
        const t0 = performance.now(), g = eye.ask(src, W, H, null, true); own.see(g, W, H, b(s), [...tan], speed, now); take({ ...own, keys: own.keys.length }, shot); const ms = performance.now() - t0; T.cost = T.cost ? T.cost * 0.93 + ms * 0.07 : ms; T.ms = T.cost; T.seen = (T.seen || 0) + 1;
        if (w && T.seen > 25 && T.cost > 32) { T.mode = 'background'; w.postMessage({ start: own.fix }); } return own.out;
      }
      if (eye) got = eye.get(); else if (!sent.length && now - last > 30) { cv.width = W; cv.height = H; const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(src, 0, 0, W, H); const p = g.getImageData(0, 0, W, H).data, l = new Float32Array(W * H); for (let i = 0; i < l.length; i++) l[i] = p[i * 4] * 0.3 + p[i * 4 + 1] * 0.59 + p[i * 4 + 2] * 0.11; got = { g: l, w: W, h: H, note: { s: b(s), tan, speed, now, shot } }; last = now; }
      if (got) { const n = got.note; if (w) { sent.push(performance.now()); w.postMessage({ job, g: got.g, w: got.w, h: got.h, ...n }, [got.g.buffer]); } else { own.see(got.g, got.w, got.h, n.s, n.tan, n.speed, n.now); take({ ...own, keys: own.keys.length }, n.shot); } }
      if (sent.length && performance.now() - sent[0] > 1500) { sent.length = 0; job++; }
      if (eye && !eye.busy && sent.length < 2) { eye.ask(src, W, H, { s: b(s), tan: [...tan], speed, now, shot }); }
      return own.apply(s, T.fix);
    };
    return T;
  }
  root.Track = { create, fit, angle, size, remote };
})(globalThis);
