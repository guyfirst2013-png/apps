/* NUCLEAR EYE: science fiction that keeps to the physics. Each weapon is turned into an energy and a height, which then
   go through the same blast model as a bomb. The numbers in brackets say where they come from. */
(function (root) {
  const C = 299792.458, KT = 4.184e12, KG = 21480.764, D = Math.PI / 180; // KG: kilotons in one kilogram of anything, E = mc2
  const pre = (x, n = 2) => (+x.toPrecision(n)).toLocaleString('en', { maximumFractionDigits: 6 });
  const mass = (kg) => (kg < 1e-3 ? `${pre(kg * 1e6)} mg` : kg < 1 ? `${pre(kg * 1000)} g` : kg < 1000 ? `${pre(kg)} kg` : `${pre(kg / 1000)} t`);
  const tons = (w) => (w < 1 ? `${pre(w * 1000)} tons of TNT` : w < 1000 ? `${pre(w)} kilotons` : w < 1e6 ? `${pre(w / 1000)} megatons` : `${pre(w / 1000)} megatons`);
  const LIST = {
    torpedo: { name: 'Photon torpedo', part: 'torpedo' }, anti: { name: 'Antimatter', part: 'antimatter' }, rod: { name: 'Rods from God', part: 'tungsten rods' },
    slug: { name: 'Light-speed slug', part: 'slug' }, moon: { name: 'Moon crash', part: 'Moon' },
  };
  const START = { type: 'torpedo', load: 1500, tH: 3000, gram: 1, aH: 600, rods: 1, rodL: 6.1, rodV: 3.4, kg: 20, c: 1.3, sEl: 60, from: 60 };
  function solve(f) {
    const n = LIST[f.type].name, fly = (v, el, size, tint, fall, smoke = 0, count = 1) => ({ v, el, from: f.from, size, tint, fall, smoke, count });
    if (f.type === 'torpedo' || f.type === 'anti') { // annihilation: the antimatter takes the same mass of ordinary matter with it
      const t = f.type === 'torpedo', g = t ? f.load : f.gram, W = 2 * (g / 1000) * KG;
      return { type: f.type, W, hob: t ? f.tH : f.aH, clean: 1, fly: t ? fly(22, 55, 3, 1, 5) : null, label: t ? 'Photon torpedo' : `${mass(g / 1000)} antimatter`, wait: t ? 'Torpedo away.' : 'Containment is failing.', sub: t ? 'If you can see it, the shields are already down.' : 'The magnets are the only thing keeping it from touching the bottle.',
        note: `${mass(g / 1000)} of antimatter and the same of ordinary matter turn into pure energy: at most ${tons(W)}, about ${pre(W / 15)} Hiroshimas. ${t ? 'A full load is 1.5 kg, as in the Star Trek technical manual. ' : ''}No fission, so no fallout, but a nasty dose of gamma rays.` };
    }
    if (f.type === 'rod') { // 6.1 x 0.3 m of tungsten at Mach 10 is 11.5 tons of TNT (US Air Force, 2003)
      const m = Math.PI / 4 * (f.rodL / 20) ** 2 * f.rodL * 19250, E1 = m * (f.rodV * 1000) ** 2 / 2, W1 = E1 / KT, W = W1 * f.rods, E = W * KT, crater = 12 * Math.cbrt(W1 * 1000) * (f.rods > 1 ? 1 + 0.35 * Math.sqrt(f.rods) : 1);
      const rock = { L: f.rodL, v: f.rodV, el: 85, W, hob: 0, burst: false, crater, fb: 0.002 * Math.cbrt(E) * 1.4, K: 0.003, tm: 0.05, quake: 0.67 * Math.log10(E) - 5.87, vEnd: f.rodV * 1000, E0: E };
      return { type: 'rod', W, hob: 0, rock, fly: fly(f.rodV, 85, 0.022 * f.rodL / 6.1, 2, 9, 0.35, Math.min(f.rods, 6)), label: `${f.rods > 1 ? f.rods + ' tungsten rods' : 'Tungsten rod'}`, wait: 'Something let go of it in orbit.', sub: 'No engine, no warhead, no radiation. Only weight.',
        note: `${f.rods > 1 ? `${f.rods} rods, each` : 'A rod of'} ${mass(m)}, ${pre(f.rodL)} m long. Together ${tons(W)} without any explosive. Crater about ${pre(crater)} m wide, no radiation. This is a small one: put it close, or you will see nothing.` };
    }
    if (f.type === 'slug') { // a tungsten dart, ten times as long as it is thick. The air stops it once it has pushed away its own weight in air
      const b = f.c / 100, g = 1 / Math.sqrt(1 - b * b), W = (g - 1) * f.kg * KG, d = Math.cbrt((4 * f.kg) / (10 * Math.PI * 19250)), col = f.kg / (Math.PI / 4 * d * d), z = Math.max(0, 8000 * Math.log(10330 / Math.sin(f.sEl * D) / col)), hob = Math.round(z < 60 ? 0 : z);
      return { type: 'slug', W, hob, clean: b > 0.1 ? 1 : 0.02, fly: fly(C * b, f.sEl, clampN(Math.cbrt(W / 40), 0.5, 6), 3, 0.25, 1.4), label: `${mass(f.kg)} slug`, wait: 'You will not see it coming.', sub: `It covers the last 100 km in ${pre(100 / Math.sin(f.sEl * D) / (C * b) * 1000)} ms.`,
        note: `${mass(f.kg)} of tungsten at ${pre(C * b)} km/s: ${tons(W)}, about ${pre(W / 15)} Hiroshimas, from speed alone. ${hob ? `The air stops it ${pre(hob / 1000)} km up, and there it goes off.` : 'It is heavy enough to reach the ground.'}${b > 0.1 ? ' That fast, the air in front of it turns into radiation.' : ''}` };
    }
    const E = 3.6e30, rock = { L: 3474000, v: 10, el: 60, W: 1.3e11, hob: 0, burst: false, crater: 6000000, fb: 170000, K: 0.003, tm: 30, quake: 0, vEnd: 10000, E0: E, moon: true };
    return { type: 'moon', W: 1.3e11, hob: 0, rock, moon: true, fly: { v: 10, el: 38, from: 0, size: 0, tint: 0, fall: 60, smoke: 0, count: 1 }, label: 'The Moon', wait: '', sub: '',
      note: `The Moon stops in its orbit and falls. In reality that takes almost five days and here it takes one minute, but its size in the sky is right at every distance. It hits at about 10 km/s with some ${pre(E / KT / 1000 / 1e12, 1)} trillion megatons. There is nothing to survive.` };
  }
  const clampN = (x, a, b) => Math.min(b, Math.max(a, x));
  /* The Moon as seen from the ground, k = 0 (tonight) to 1 (contact). Distances from the middle of the Earth in km. */
  function moon(k) {
    const a = 0.2597 * Math.pow(90 / 0.2597, Math.pow(clampN(k, 0, 1), 1.15)) * D, d = 6371 + 1737.4 / Math.sin(Math.min(a, Math.PI / 2)), tide = (384400 / d) ** 3, hours = Math.max(0, (Math.pow(d, 1.5) - 7.3e5) / 897.5 / 3600);
    const say = d > 330000 ? ['The Moon looks nice tonight.', 'Wait for it.'] : d > 150000 ? ['Is it me, or is the Moon getting bigger?', `Tides are ${pre(tide)} times stronger than usual.`] : d > 60000 ? ['The sea just left the beach. It is coming back.', `Tides are ${pre(tide)} times stronger than usual. Tel Aviv is a reef now.`]
      : d > 18470 ? ['The ground is rising and falling under you.', `Even solid rock has tides now, ${pre(tide)} times the usual pull.`] : d > 9500 ? ['The Moon is cracking.', 'It passed the Roche limit. Earth pulls harder on its near side than it can hold itself together.'] : ['That is not the sky. That is the Moon.', 'You can make out single mountains. Pick one.'];
    return { a, d, hours, crack: clampN((19500 - d) / 9500, 0, 1), head: say[0], sub: `${say[1]} ${pre(d - 8108, 3)} km to go.` };
  }
  root.Future = { solve, moon, LIST, START, mass };
  if (typeof module !== 'undefined') module.exports = root.Future;
})(typeof window !== 'undefined' ? window : globalThis);
