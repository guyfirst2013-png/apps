/* NUCLEAR EYE: the ground between the bomb and you. Mountains that stand in the way, waves when it hits water, rocks thrown out of a crater.
   Heights and sea depths: Terrain Tiles on AWS Open Data (Mapzen/Tilezen, from SRTM, ETOPO1 and others).
   Wave height in deep water: min(0.14 Dtc, h) Dtc / 2D (Wuennemann, Collins, Weiss 2010). Run-up A^4/5 h^1/5 (Ward & Asphaug 2000).
   How far it runs inland: 0.06 R^4/3 / n^2 (Hills & Mader 1997). Debris: Collins, Melosh & Marcus 2005. Rough estimates. */
(function (root) {
  const G = 9.81, D = Math.PI / 180, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  // lakes below or away from sea level: outline box, surface and usual depth in metres. And dry land below sea level.
  const LAKES = [[31.05, 31.78, 35.36, 35.6, -438, 200, 'the Dead Sea'], [32.7, 32.9, 35.5, 35.66, -212, 25, 'the Sea of Galilee', 1.6], [36.5, 47.2, 46.6, 54.2, -28, 200, 'the Caspian Sea']];
  const DRY = [[29.4, 33.3, 35, 36], [28.5, 30.6, 25.8, 29], [35.4, 37, -117.4, -116.3], [32.5, 34, -116.6, -115], [11, 15, 39.6, 42], [42, 43.5, 87, 90.5], [51, 53.7, 3.9, 7.3], [36, 48, 46, 55]];
  const inBox = (b, p) => p.lat > b[0] && p.lat < b[1] && p.lon > b[2] && p.lon < b[3];
  function wet(p, e) { // null on land, otherwise the water here
    const l = LAKES.find((b) => inBox(b, p) && e < b[4] + (b[7] || 7)); if (l) return { depth: l[5], level: l[4], name: l[6] };
    return e < -0.5 && !DRY.some((b) => inBox(b, p)) ? { depth: Math.max(1, -e), level: 0, name: 'the sea' } : null;
  }
  const tiles = new Map();
  function tile(z, x, y) {
    const k = z + '/' + x + '/' + y; if (tiles.has(k)) return tiles.get(k);
    const t = new Promise((ok, no) => { const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => { try { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0); ok(g.getImageData(0, 0, 256, 256).data); } catch (e) { no(e); } }; im.onerror = () => no(new Error('no height map')); im.src = `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${k}.png`; });
    tiles.set(k, t); t.catch(() => tiles.delete(k)); if (tiles.size > 120) tiles.delete(tiles.keys().next().value); return t;
  }
  async function height(p, z) {
    const n = 2 ** z, X = ((p.lon + 180) / 360) * n, r = p.lat * D, Y = ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n, d = await tile(z, ((Math.floor(X) % n) + n) % n, clamp(Math.floor(Y), 0, n - 1)), i = (Math.min(255, (Y % 1) * 256 | 0) * 256 + Math.min(255, (X % 1) * 256 | 0)) * 4;
    return d[i] * 256 + d[i + 1] + d[i + 2] / 256 - 32768;
  }
  /* Heights of a square around a place, softened a little: gives a function (metres east, metres north) -> height. Water lies at its own level. */
  async function grid(me, half, n, z) {
    const cs = Math.cos(me.lat * D), step = (half * 2) / (n - 1), raw = await Promise.all(Array.from({ length: n * n }, async (_, i) => { const p = { lat: me.lat + (half - ((i / n) | 0) * step) / 110574, lon: me.lon + ((i % n) * step - half) / (111320 * cs) }, h = await height(p, z), w = wet(p, h); return w ? w.level : h; }));
    let a = Float32Array.from(raw); for (let pass = 0; pass < (z > 11 ? 2 : 1); pass++) { const b = a.slice(); for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) { const i = y * n + x; b[i] = a[i] * 0.4 + (a[i - 1] + a[i + 1] + a[i - n] + a[i + n]) * 0.15; } a = b; }
    return (x, y) => { const u = clamp((x + half) / step, 0, n - 1.001), v = clamp((half - y) / step, 0, n - 1.001), i = u | 0, j = v | 0, f = u - i, g = v - j, k = j * n + i; return (a[k] * (1 - f) + a[k + 1] * f) * (1 - g) + (a[k + n] * (1 - f) + a[k + n + 1] * f) * g; };
  }
  /* The line from the bomb to the person, as {d, e, w}: metres from the bomb, height, water. */
  async function profile(gz, me, dist) {
    const n = 160, z = clamp(Math.floor(Math.log2((156543 * Math.cos(me.lat * D)) / Math.max(dist / 500, 40))), 3, 11), at = [];
    for (let i = 0; i <= n; i++) at.push({ lat: gz.lat + ((me.lat - gz.lat) * i) / n, lon: gz.lon + ((me.lon - gz.lon) * i) / n });
    const e = await Promise.all(at.map(async (p) => { const h = await height(p, z); if (z < 10 || Math.abs(h) > 0.5) return h; const deep = await height(p, 9); return deep < -0.5 ? deep : Math.abs(h) < 0.02 ? -2 : h; })); // the detailed maps show the sea near a coast as flat zero, level 9 has the real depth
    const L = at.map((p, i) => { const w = wet(p, e[i]); return { d: (dist * i) / n, e: w ? w.level : e[i], w }; });
    for (let i = 1; i < n - 1; i++) if (!L[i].w && L[i].e < 3 && L[i - 1].w && (L[i + 1].w || L[i + 2].w)) L[i] = { ...L[i - 1], d: L[i].d }; // stray dots in open water
    return L;
  }
  /* o: {W, hob, eye, rock, fb}. line: see profile. Returns what the ground changes. */
  function solve(line, o) {
    const last = line[line.length - 1], dist = last.d, g0 = line[0], me = last.e + o.eye + 1.6, out = { gz: g0, line, shield: null, sea: null };
    // mountains: does anything stand between the fireball and the eye?
    const drop = (d) => (d * (dist - d)) / (2 * 7.43e6), src = g0.e + o.hob; let over = -1e9, top = null;
    for (const p of line.slice(2, -2)) { const sight = src + ((me - src) * p.d) / dist, up = p.e + drop(p.d) - sight, a = up / Math.max(dist - p.d, 50) * dist; if (a > over && p.d > dist * 0.02 && dist - p.d > 150) { over = a; top = { ...p, up }; } }
    if (top) { // over: how high above the burst point the line of sight over the ridge passes
      const low = Math.min(o.fb, o.hob), hidden = clamp((over + low) / (o.fb + low), 0, 1), bump = top.up - drop(top.d); let blast = 1; // a burst on the ground is only half a ball
      if (bump > 0) { const a = Math.hypot(top.d, bump), b = Math.hypot(dist - top.d, bump), wave = 343 * 0.7 * Math.cbrt(o.W), N = (2 * (a + b - dist)) / wave; blast = 1 / Math.sqrt(1 + 20 * N); } // sound over a barrier (Maekawa). The long shock of a big bomb bends around a hill
      if ((hidden > 0.03 || blast < 0.97) && top.e - Math.min(g0.e, last.e) > 15) out.shield = { heat: 1 - hidden, blast, ridge: top.e, away: dist - top.d };
    }
    // waves
    if (g0.w && !(o.rock && o.rock.moon)) {
      const h = g0.w.depth; let Dtc = 0;
      if (o.rock && !o.rock.burst && o.rock.L && o.rock.kind) { const k = o.rock; Dtc = 1.365 * Math.cbrt({ iron: 7800, stone: 3000, ice: 1000 }[k.kind] / 1000) * k.L ** 0.78 * k.vEnd ** 0.44 * G ** -0.22 * Math.cbrt(Math.sin(k.el * D)); }
      else { const touch = clamp(1 - o.hob / Math.max(o.fb, 1), 0, 1); Dtc = 2 * Math.pow((0.02 * touch * o.W * 4.184e12) / (1025 * G * Math.PI * 0.052), 0.25); } // about 2 percent of an explosion at the surface goes into waves (Van Dorn 1961)
      let i = 0; while (i < line.length && line[i].w && line[i].w.level === g0.w.level) i++; const coast = line[Math.min(i, line.length - 1)], wetAll = i >= line.length, x = o.beach ? 20 : dist - coast.d;
      const from = Math.max(coast.d, Dtc / 2, 100), A = (Math.min(0.14 * Dtc, h) * Dtc) / 2 / from; let time = 0; for (let k = 1; k <= Math.min(i, line.length - 1); k++) time += (line[k].d - line[k - 1].d) / Math.sqrt(G * Math.max(line[k - 1].w.depth, 3));
      const run = Math.min(Math.max(A ** 0.8 * h ** 0.2, A), 1500), reach = 0.06 * run ** (4 / 3) / 0.035 ** 2, ground = o.beach ? Math.min(2, last.e - g0.w.level) : last.e - g0.w.level; // on a beach the height map often measures the hotels behind it
      const depth = wetAll ? run : run * Math.max(0, 1 - x / Math.max(reach, 1)) - ground;
      if (run > 0.15) out.sea = { shore: wetAll ? null : coast.d / dist, name: g0.w.name, deep: h, Dtc, A, run, reach, coast: x, coastTime: time, arrive: time + x / Math.max(3, 0.7 * Math.sqrt(G * Math.max(run, 1))), depth, ground, level: g0.w.level };
    }
    return out;
  }
  /* The same wave on a map: it spreads from the hit through every strait and round every island, as fast as the depth allows, and runs up the coasts until the land is too high.
     Returns an n x n grid, north on top: e height, wet, T seconds until the wave is there (Infinity: never), and the box it covers. */
  async function spread(gz, me, dist, sea) {
    const n = 144, half = Math.max(dist * 0.72, 12000), mid = { lat: (gz.lat + me.lat) / 2, lon: (gz.lon + me.lon) / 2 }, cs = Math.cos(mid.lat * D), cell = (half * 2) / n, z = clamp(Math.round(Math.log2((156543 * cs) / cell)), 3, 9), N = n * n;
    const at = (i) => ({ lat: mid.lat + (half - ((i / n | 0) + 0.5) * cell) / 110574, lon: mid.lon + (((i % n) + 0.5) * cell - half) / (111320 * cs) }), cellOf = (p) => { const x = Math.floor(((p.lon - mid.lon) * 111320 * cs + half) / cell), y = Math.floor((half - (p.lat - mid.lat) * 110574) / cell); return x >= 0 && y >= 0 && x < n && y < n ? y * n + x : -1; };
    const e = new Float32Array(N), wetC = new Uint8Array(N), T = new Float64Array(N).fill(Infinity), raw = await Promise.all(Array.from({ length: N }, (_, i) => height(at(i), z))), depth = new Float32Array(N);
    for (let i = 0; i < N; i++) { const w = wet(at(i), raw[i]); e[i] = w ? w.level : raw[i]; if (w && w.level === sea.level) { wetC[i] = 1; depth[i] = w.depth; } }
    const s = cellOf(gz); if (s < 0) return null; wetC[s] = 1; depth[s] ||= sea.deep; T[s] = 0;
    const len = new Float32Array(N), run = new Float32Array(N), dry = new Float32Array(N), heap = [[0, s]];
    const push = (a) => { let i = heap.push(a) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= a[0]) break; heap[i] = heap[p]; i = p; } heap[i] = a; }, pop = () => { const r = heap[0], a = heap.pop(); if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= a[0]) break; heap[i] = heap[c]; i = c; } heap[i] = a; } return r; };
    while (heap.length) {
      const [t, i] = pop(); if (t > T[i]) continue; const x = i % n, y = (i / n) | 0;
      for (let dy = -2; dy < 3; dy++) for (let dx = -2; dx < 3; dx++) { // 16 directions, so that the rings come out round
        if (Math.max(Math.abs(dx), Math.abs(dy)) === 2 && (dx * dy === 0 || Math.abs(dx * dy) === 4)) continue;
        const X = x + dx, Y = y + dy, j = Y * n + X; if (!dx && !dy || X < 0 || Y < 0 || X >= n || Y >= n) continue; if (Math.abs(dx * dy) === 2 && !(wetC[i] && wetC[j] && wetC[(y + Math.trunc(dy / 2)) * n + x + Math.trunc(dx / 2)])) continue; const step = cell * Math.hypot(dx, dy); let R = 0, w = 0, v;
        if (wetC[j]) { if (!wetC[i]) continue; v = Math.sqrt(G * Math.max(depth[j], 3)); }
        else { R = wetC[i] ? runUp(sea.Dtc, sea.deep, len[i]) : run[i]; w = dry[i] + step * (wetC[i] ? 0.5 : 1); if (R < 0.3 || R * (1 - w / reachOf(R)) <= e[j] - sea.level) continue; v = Math.max(3, 0.7 * Math.sqrt(G * R)); }
        const q = t + step / v; if (q < T[j]) { T[j] = q; len[j] = len[i] + step; run[j] = R; dry[j] = w; push([q, j]); }
      }
    }
    return { n, e, wet: wetC, depth, T, cell, gz: s, me: cellOf(me) };
  }
  // height of the wave on a coast at this distance from the hit, and how far it runs inland over built-up ground
  const runUp = (Dtc, h, d) => { const A = (Math.min(0.14 * Dtc, h) * Dtc) / 2 / Math.max(d, Dtc / 2, 100); return Math.min(Math.max(A ** 0.8 * h ** 0.2, A), 1500); }, reachOf = (r) => Math.max(1, (0.06 * r ** (4 / 3)) / 0.035 ** 2);
  /* Rocks from a crater: how thick they lie where you stand, how big, and when. Dtc from the final crater D. */
  function debris(rock, dist) {
    if (!rock || !rock.crater || rock.moon || !(rock.crater > 60)) return null;
    const fin = rock.crater, Dtc = fin < 3200 ? fin / 1.25 : 1000 * Math.pow((fin / 1000) * 3.2 ** 0.13 / 1.17, 1 / 1.13), r = Math.max(dist, fin / 2), thick = Dtc ** 4 / (112 * r ** 3), rim = Math.min(2400 * Math.pow(fin / 2000, -1.62), fin * 0.03), size = rim * Math.pow(fin / (2 * r), 2.65);
    return { thick, size, big: Math.min(size * 8, fin * 0.03), arrive: Math.sqrt((2 * r) / G), rim, fin };
  }
  /* Single rocks to look at: every one flies its own ballistic path, 45 degrees up. x east, y north, in metres from the hit. */
  function shower(rock, dist, az) {
    const j = debris(rock, dist); if (!j) return []; let seed = 77; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, L = [];
    for (let i = 0; i < 90; i++) { const near = i < 34, r = near ? dist * (0.35 + rnd() * 0.95) : j.fin * 0.55 * Math.pow(12, rnd()), a = near ? az + (rnd() - 0.5) * 60 : rnd() * 360, v = Math.sqrt(r * G), size = Math.min(j.rim * Math.pow(j.fin / (2 * Math.max(r, j.fin / 2)), 2.65) * (1 + 9 * rnd() ** 3), j.fin * 0.03); if (size < 0.02) continue; L.push({ dx: Math.sin(a * D), dy: Math.cos(a * D), v: v * Math.SQRT1_2, T: Math.sqrt((2 * r) / G), r0: j.fin * 0.3, size, hot: rnd() }); }
    for (let i = 0; i < 14 && j.size > 0.02; i++) { // the ones that land in your own street
      const off = 14 + 130 * rnd() ** 1.6, side = (rnd() - 0.5) * (14 + off * 0.8), r = dist - off - j.fin * 0.3; if (r < 50) break; L.push({ dx: Math.sin(az * D + Math.atan2(side, dist)), dy: Math.cos(az * D + Math.atan2(side, dist)), v: Math.sqrt(r * G) * Math.SQRT1_2, T: Math.sqrt((2 * r) / G), r0: j.fin * 0.3, size: Math.min(j.size * (0.5 + 2.5 * rnd() ** 2), j.big, off * 0.45), hot: rnd(), stay: true, late: rnd() * 6 });
    }
    return L;
  }
  root.World = { grid, spread, profile, solve, debris, shower, wet, height };
  if (typeof module !== 'undefined') module.exports = root.World;
})(typeof window !== 'undefined' ? window : globalThis);
