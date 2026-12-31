/* NUCLEAR EYE: weapon-effects model.
   Units: yield W in kilotons, distances in metres, time in seconds, overpressure in psi,
   heat in cal/cm2, radiation in gray (Gy).
   Main reference: Glasstone & Dolan, "The Effects of Nuclear Weapons" (1977).
   Educational estimate for flat open ground. Real cities differ. */
(function (root) {
  const KFT = 304.8, C0 = 340.3, P0 = 14.7;
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const lerp = (a, b, k) => a + (b - a) * k;

  let clean = 0; // antimatter and slugs: no fission products. The number scales the prompt radiation
  let rock = null; // set while a meteor and not a bomb is falling: see rock.js

  // Log-log interpolation in a [[x, y], ...] table, extrapolating at both ends
  function table(tab, x) {
    let i = 0;
    while (i < tab.length - 2 && x > tab[i + 1][0]) i++;
    const [x0, y0] = tab[i], [x1, y1] = tab[i + 1];
    return y0 * Math.pow(y1 / y0, Math.log(x / x0) / Math.log(x1 / x0));
  }

  /* ---- BLAST ---- */
  // Speicher-Brode fit: peak overpressure (psi) at ground range d for burst height h
  function overpressure(W, d, h) {
    const s = Math.cbrt(W) * KFT;
    const x = Math.max(d / s, 1e-4), y = Math.max(h / s, 0);
    const r = Math.max(Math.hypot(x, y), 0.02);
    const z = Math.min(y / x, 100), p = Math.pow;
    const z18 = p(z, 18), z17 = p(z, 17);
    const a = 1.22 - (3.908 * z * z) / (1 + 810.2 * p(z, 5));
    const b = 2.321 + (6.195 * z18) / (1 + 1.113 * z18) - (0.03831 * z17) / (1 + 0.02415 * z17) + 0.6692 / (1 + 4164 * p(z, 8));
    const c = 4.153 - (1.149 * z18) / (1 + 1.641 * z18) - 1.1 / (1 + 2.771 * p(z, 2.5));
    const dd = -4.166 + (25.76 * p(z, 1.75)) / (1 + 1.382 * z18) + (8.257 * z) / (1 + 3.219 * z);
    const e = 1 - (0.004642 * z18) / (1 + 0.003886 * z18);
    const f = 0.6096 + (2.879 * p(z, 9.25)) / (1 + 2.359 * p(z, 14.5)) - (17.15 * z * z) / (1 + 71.66 * p(z, 3));
    const g = 1.83 + (5.361 * z * z) / (1 + 0.3139 * p(z, 6));
    const hh = (8.808 * p(z, 1.5)) / (1 + 154.5 * p(z, 3.5)) - (0.2905 + 64.67 * p(z, 5)) / (1 + 441.5 * p(z, 5))
      - (1.389 * z) / (1 + 49.03 * p(z, 5)) + (1.094 * r * r) / ((781.2 - 123.4 * r + 37.98 * p(r, 1.5) + r * r) * (1 + 2 * y));
    return Math.max(10.47 / p(r, a) + b / p(r, c) + (dd * e) / (1 + f * p(r, g)) + hh, 0.0001);
  }
  // Undisturbed air: a ground burst behaves like twice the yield
  const freeAir = (W, r) => overpressure(W / 2, r, 0);

  // Shock front travel, integrated once per yield (scaled to 1 kt)
  let arr = null;
  function buildArrival() {
    arr = [[1, 0]];
    let t = 0, r = 1;
    while (r < 60000) {
      const r2 = r * 1.02, m = (r + r2) / 2;
      const U = C0 * Math.sqrt(1 + (6 * freeAir(1, m)) / (7 * P0));
      t += (r2 - r) / U; r = r2; arr.push([r, t]);
    }
  }
  function lookup(v, from, to) {
    if (!arr) buildArrival();
    let lo = 0, hi = arr.length - 1;
    if (v >= arr[hi][from]) return from === 0 ? arr[hi][1] + (v - arr[hi][0]) / C0 : arr[hi][0] + (v - arr[hi][1]) * C0;
    if (v <= arr[0][from]) return arr[0][to];
    while (hi - lo > 1) { const m = (lo + hi) >> 1; arr[m][from] > v ? (hi = m) : (lo = m); }
    return lerp(arr[lo][to], arr[hi][to], (v - arr[lo][from]) / (arr[hi][from] - arr[lo][from]));
  }
  const arrival = (W, slant) => Math.cbrt(W) * lookup(slant / Math.cbrt(W), 0, 1);
  const shockRadius = (W, t) => (t <= 0 ? 0 : Math.cbrt(W) * lookup(t / Math.cbrt(W), 1, 0));
  // Peak wind behind the front, km/h
  const wind = (P) => 3.6 * ((5 * P) / (7 * P0)) * (C0 / Math.sqrt(1 + (6 * P) / (7 * P0)));

  /* ---- HEAT ---- */
  const isGround = (W, h) => h < 54.9 * Math.pow(W, 0.4); // fireball touches the ground: local fallout
  const transmit = (R, vis) => (1 + (1.9 * R) / vis) * Math.exp((-2.9 * R) / vis);
  function heatTotal(W, slant, h, visKm) {
    const R = Math.max(slant, 10) / 1000;
    if (rock) { const air = Math.max(0.12, 1 - h / 40000), up = Math.max(1, slant - Math.max(0, h - 8000)) / 1000, over = Math.sqrt(Math.max(0, R * R * 1e6 - h * h)) / 1000, dip = over > 40 ? (over * over) / 12.74 : 0; return dip > rock.fb + h ? 0 : (rock.K * W * 4.184e12) / (2 * Math.PI * R * R * 1e6) / 41840 * transmit(Math.min(up, R, 25) * air, visKm); }
    const f = lerp(0.18, 0.35, clamp(h / (54.9 * Math.pow(W, 0.4)), 0, 1));
    return (7.96 * f * W * transmit(R, visKm)) / (R * R);
  }
  const tMax = (W) => rock ? rock.tm : 0.0417 * Math.pow(W, 0.44); // second thermal peak
  const heatFraction = (W, t) => { if (t <= 0) return 0; const x = Math.pow(t / tMax(W), 1.204); return x / (4 + x); };
  function heatRate(W, t, total) { // cal/cm2/s
    if (t <= 0) return 0;
    const a = t * 0.98, b = t * 1.02;
    return (total * (heatFraction(W, b) - heatFraction(W, a))) / (b - a);
  }
  // Heat needed for bare-skin burns rises slowly with yield (longer pulse)
  const burnLimits = (W) => { const l = Math.max(0, Math.log10(W)); return [2 + 0.35 * l, 4 + 0.7 * l, 6 + l]; };

  /* ---- PROMPT RADIATION: fitted to Hiroshima survivor dosimetry, with high-yield gamma boost ---- */
  function promptDose(W, slant) {
    if (rock) return 0; if (clean) return clean * W * 30 * Math.exp(-Math.max(slant, 30) / 380) / (Math.max(slant, 30) / 1000) ** 2;
    const R = Math.max(slant, 30) / 1000;
    const boost = W > 20 ? Math.pow(W / 20, 0.46) : 1;
    return (W * (13 * boost * Math.exp(-R / 0.33) + 17 * Math.exp(-R / 0.175))) / (R * R);
  }
  const promptFraction = (t) => (t <= 0 ? 0 : 0.3 + 0.7 * (1 - Math.exp(-t / 1.5)));

  /* ---- FALLOUT: idealised contours, Glasstone & Dolan table 9.93 (dose rate at H+1, rad/h) ---- */
  const CONT = [[3000, 0.95, 0.45, 0.0076, 0.86], [1000, 1.8, 0.45, 0.036, 0.76], [300, 4.5, 0.45, 0.13, 0.66], [100, 8.9, 0.45, 0.38, 0.6],
    [30, 16, 0.45, 0.76, 0.56], [10, 24, 0.45, 1.4, 0.53], [3, 30, 0.45, 2.2, 0.5], [1, 40, 0.45, 3.3, 0.48]];
  function falloutContours(W, h, windKmh) {
    const lim = 54.9 * Math.pow(W, 0.4);
    if (h >= lim || rock || clean) return [];
    const v = clamp(windKmh / 1.609, 3, 45);
    const F = v > 15 ? 1 + (v - 15) / 60 : 1 + (v - 15) / 30;
    const k = (1 - h / lim) * (W > 100 ? 0.5 : 1); // burst height, fission share
    return CONT.map(([rate, a, b, c, d]) => ({ rate: rate * k, len: 1609 * a * Math.pow(W, b) * F, wid: 1609 * c * Math.pow(W, d) }));
  }
  // east/north: observer relative to ground zero. windFrom: degrees the wind blows from.
  function falloutAt(W, h, windKmh, windFrom, east, north) {
    const cs = falloutContours(W, h, windKmh);
    if (!cs.length) return { rate: 0, arrive: Infinity };
    const to = ((windFrom + 180) * Math.PI) / 180;
    const x = east * Math.sin(to) + north * Math.cos(to), y = Math.abs(east * Math.cos(to) - north * Math.sin(to));
    const e = cs.map((c) => Math.hypot((x - c.len / 2) / (c.len / 2), y / (c.wid / 2)));
    let rate = 0;
    for (let i = 0; i < cs.length; i++) if (e[i] <= 1) {
      rate = cs[i].rate;
      if (i > 0) rate *= Math.pow(cs[i - 1].rate / cs[i].rate, clamp((1 - e[i]) / Math.max(1e-6, e[i - 1] - e[i]), 0, 1));
      break;
    }
    return { rate: rate / 100, arrive: Math.max(600, (Math.max(x, 0) / 1000 / Math.max(windKmh, 3)) * 3600) };
  }
  // Accumulated dose (Gy) by time t: Way-Wigner t^-1.2 decay
  function falloutDose(fo, t) {
    if (!fo.rate || t <= fo.arrive) return 0;
    return 5 * fo.rate * (Math.pow(fo.arrive / 3600, -0.2) - Math.pow(t / 3600, -0.2));
  }

  /* ---- FIREBALL AND CLOUD GEOMETRY ---- */
  const fireballMax = (W, h) => rock ? rock.fb : lerp(70, 55, clamp(h / (54.9 * Math.pow(W, 0.4)), 0, 1)) * Math.pow(W, 0.4);
  function fireball(W, t, h) {
    if (t <= 0) return 0;
    const sedov = Math.pow((4.184e12 * W) / 1.225, 0.2) * Math.pow(t, 0.4), m = fireballMax(W, h);
    return Math.pow(Math.pow(sedov, -3) + Math.pow(m, -3), -1 / 3);
  }
  const TOP = [[1, 4500], [10, 8500], [20, 10500], [100, 14500], [1000, 21000], [10000, 32000], [50000, 42000]];
  const RAD = [[1, 1100], [10, 2600], [20, 3300], [100, 6500], [1000, 13000], [10000, 28000], [50000, 45000]];
  function cloud(W, t, h) {
    const tau = 160 * Math.pow(W / 1000, 0.07), fb = fireball(W, t, h);
    const k = t <= 0 ? 0 : 1 - Math.exp(-t / tau);
    const high = rock && h > 5000 ? clamp((h - 5000) / 12000, 0, 1) : 0; // a meteor that bursts high leaves a hot puff that rises a little, not a mushroom
    const top = lerp(table(TOP, W) + h * 0.5, (h * 1.12 + 1200) / 0.78, high), rc = table(RAD, W) * (rock ? lerp(0.8, 0.22, high) : 1);
    const s = clamp(k * 3.2, 0, 1), morph = s * s * (3 - 2 * s);
    const R = Math.max(fb, fb + (rc - fb) * Math.pow(k, 1.25));
    const H = lerp(fb, Math.min(R * 0.72, high ? R * 0.5 : top * 0.24), morph);
    const z = h + (top * 0.78 - h) * k;
    // Dust stem: a ground burst is joined from the start, a low air burst catches up, a high one stays a short thin ribbon
    const sc = h / Math.cbrt(W), sm = (a, b) => { const x = clamp((sc - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
    const reach = lerp(1.08, 0.42, sm(260, 700)), lag = lerp(0.4, 9, sm(20, 500)) * Math.cbrt(W) / 3;
    const joined = h < 54.9 * Math.pow(W, 0.4) ? 1.08 : reach * (t <= 0 ? 0 : 1 - Math.exp(-t / lag));
    return { k, tau, fb, morph, R, H, z, topNow: z + H, topFinal: top, rFinal: rc,
      stemTop: z * Math.min(1, joined), joins: reach > 0.95, stemR: (R * 0.12 + fb * 0.3) * lerp(1, 0.55, sm(260, 700)),
      stemStrength: (1 - high) * clamp(1 - (sc - 260) / 520, 0.22, 1),
      cool: 60 * Math.pow(W / 1000, 0.4), fade: Math.exp(-Math.max(0, t - 1500) / 1500) };
  }

  // Largest ground range at which fn(d) still reaches the limit
  function reach(fn, limit) {
    let last = 0;
    for (let d = 20; d < 400000; d *= 1.03) if (fn(d) >= limit) last = d;
    if (!last) return 0;
    let a = last, b = last * 1.03;
    for (let i = 0; i < 20; i++) { const m = (a + b) / 2; fn(m) >= limit ? (a = m) : (b = m); }
    return a;
  }
  const api = { clamp, lerp, overpressure, arrival, shockRadius, wind, isGround, transmit, heatTotal, tMax, heatFraction, heatRate, burnLimits,
    promptDose, promptFraction, falloutContours, falloutAt, falloutDose, fireballMax, fireball, cloud, reach, setRock: (m, c = 0) => { rock = m; clean = c; }, getRock: () => rock };
  root.Phys = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
