/* NUCLEAR EYE: meteors. Entry, break-up, burst height and crater after Collins, Melosh & Marcus (2005),
   "Earth Impact Effects Program", Meteoritics & Planetary Science 40, 817-840. The result is an energy and a height,
   which then go through the same blast model as a bomb. No radiation, no fallout. Rough estimates, not predictions. */
(function (root) {
  const D = Math.PI / 180, H = 8000, RHO0 = 1, CD = 2, FP = 7, KT = 4.184e12;
  const KIND = { iron: { name: 'Iron', rho: 7800 }, stone: { name: 'Stone', rho: 3000 }, ice: { name: 'Comet ice', rho: 1000 } };
  // L metres, v km/s, el degrees above the horizon
  function solve({ L, v, el, kind }) {
    const rho = KIND[kind].rho, vi = v * 1000, sn = Math.sin(el * D), mass = Math.PI / 6 * rho * L ** 3, E0 = mass * vi * vi / 2;
    const Y = Math.pow(10, 2.107 + 0.0624 * Math.sqrt(rho)), If = 4.07 * CD * H * Y / (rho * L * vi * vi * sn), intact = (z) => vi * Math.exp((-3 * RHO0 * CD * H * Math.exp(-z / H)) / (4 * rho * L * sn));
    let zStar = 0, zb = 0, vEnd = intact(0), broke = false;
    if (If < 1) {
      zStar = Math.max(0, -H * (Math.log(Y / (RHO0 * vi * vi)) + 1.308 - 0.314 * If - 1.303 * Math.sqrt(1 - If)));
      if (zStar > 0) { // it breaks, spreads like a pancake and brakes harder and harder
        broke = true; const rs = RHO0 * Math.exp(-zStar / H), l = L * sn * Math.sqrt(rho / (CD * rs)), n = 600, dz = zStar / n; let sum = 0, u = intact(zStar);
        for (let i = 0; i < n; i++) { const z = zStar - (i + 0.5) * dz, w2 = 1 + ((2 * H / l) * (Math.exp((zStar - z) / (2 * H)) - 1)) ** 2; if (w2 >= FP * FP) { zb = z; break; } sum += Math.exp((zStar - z) / H) * w2 * dz; }
        vEnd = u * Math.exp((-0.75 * CD * rs * sum) / (rho * L * sn));
      }
    }
    const burst = zb > 0, Es = mass * vEnd * vEnd / 2, E = burst ? E0 : Math.max(Es, E0 * 0.02), W = E / KT;
    let crater = 0; if (!burst && vEnd > 500) { const tc = 1.161 * Math.cbrt(rho / 2500) * L ** 0.78 * vEnd ** 0.44 * 9.81 ** -0.22 * Math.cbrt(sn); crater = tc < 2560 ? 1.25 * tc : 1000 * 1.17 * (tc / 1000) ** 1.13 / 3.2 ** 0.13; }
    const fb = 0.002 * Math.cbrt(E), K = burst ? 0.05 : vEnd < 12000 ? 0.0007 : 0.003; // share of the energy that becomes heat you can feel
    const tm = burst ? Math.max(0.15, L * FP / vi * 6) : Math.max(0.1, fb / Math.max(vEnd, 3000), K * E / (2 * Math.PI * fb * fb * 5.67e-8 * 8.1e13) / 6);
    return { L, v, el, kind, mass, E0, W, hob: burst ? Math.round(zb) : 0, burst, broke, zStar, vEnd, crater, fb, K, tm, quake: crater ? 0.67 * Math.log10(Es) - 5.87 : 0, fall: Math.min(20, Math.max(100000 - zb, 1000) / sn / vi) };
  }
  root.Rock = { solve, KIND };
  if (typeof module !== 'undefined') module.exports = root.Rock;
})(typeof window !== 'undefined' ? window : globalThis);
