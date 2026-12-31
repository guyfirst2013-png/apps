/* NUCLEAR EYE: turns the physics into "what is happening to me right now". */
(function (root) {
  const P = root.Phys || require('./physics.js');
  // Share of heat, prompt radiation and fallout that reaches you; blast limits in psi
  const PLACES = {
    open: { name: 'Outside', heat: 1, gamma: 1, fall: 1, hurt: 2, bad: 5, dead: 15 },
    window: { name: 'Behind a window', heat: 0.75, gamma: 0.9, fall: 0.3, hurt: 0.5, bad: 2, dead: 7 },
    inside: { name: 'Inner room', heat: 0.02, gamma: 0.4, fall: 0.1, hurt: 2, bad: 5, dead: 9 },
    shelter: { name: 'Concrete shelter', heat: 0, gamma: 0.1, fall: 0.025, hurt: 12, bad: 20, dead: 35 },
  };
  const time = (s) => {
    if (s < 1) return `${Math.max(0, s * 1000).toFixed(s < 0.01 ? 1 : 0)} ms`;
    if (s < 90) return `${s.toFixed(s < 10 ? 1 : 0)} s`;
    if (s < 5400) return `${Math.round(s / 60)} min`;
    if (s < 172800) return `${Math.round(s / 3600)} h`;
    return `${Math.round(s / 86400)} days`;
  };

  // Everything that does not depend on the moment
  function solve(o) { // {W, h, east, north, up, vis, windKmh, windFrom, place}: position of the observer relative to ground zero
    const d = Math.hypot(o.east, o.north), slant = Math.hypot(d, o.h - o.up);
    const pl = PLACES[o.place], lim = P.burnLimits(o.W);
    const land = o.land || {}, sh = land.shield || { heat: 1, blast: 1 };
    const total = P.heatTotal(o.W, slant, o.h, o.vis) * sh.heat, heat = total * pl.heat;
    const psi = P.overpressure(o.W, d, o.h) * sh.blast, arrive = P.arrival(o.W, slant);
    const prompt = P.promptDose(o.W, slant) * pl.gamma * (sh.heat < 0.5 ? 0.1 : 1);
    const fo = P.falloutAt(o.W, o.h, o.windKmh, o.windFrom, o.east, o.north);
    fo.rate *= pl.fall;
    // When do these reach the point of no return?
    const when = (limit) => { // moment the accumulated heat passes a limit
      if (heat <= limit) return Infinity;
      let a = 1e-5, b = 1e4;
      for (let i = 0; i < 60; i++) { const m = Math.sqrt(a * b); heat * P.heatFraction(o.W, m) > limit ? (b = m) : (a = m); }
      return b;
    };
    let swallowed = Infinity;
    if (slant < P.fireballMax(o.W, o.h) * 0.98) {
      let a = 1e-7, b = 60;
      for (let i = 0; i < 60; i++) { const m = Math.sqrt(a * b); P.fireball(o.W, m, o.h) > slant ? (b = m) : (a = m); }
      swallowed = b;
    }
    const doseEnd = prompt + P.falloutDose(fo, 14 * 86400);
    const s = { ...o, d, slant, pl, lim, total, heat, psi, arrive, prompt, fo, swallowed, doseEnd,
      tBurn: lim.map(when), tChar: when(30), wind: P.wind(psi) };
    s.radDeath = doseEnd > 50 ? 86400 : doseEnd > 30 ? 2 * 86400 : doseEnd > 10 ? 7 * 86400 : doseEnd > 6 ? 14 * 86400 : Infinity;
    s.sea = land.sea || null; s.rocks = land.rocks || null; const floor = o.eye || 0, w = s.sea, k = s.rocks;
    const drown = w && (o.place === 'shelter' ? w.depth > 0.5 : w.depth > floor + 1.2) ? w.arrive : Infinity, buried = k && (k.thick > 0.8 || k.big > 4 && k.thick > 0.15) && o.place !== 'shelter' ? k.arrive : Infinity;
    s.deathBy = [['fireball', swallowed], ['heat', s.tChar], ['blast', psi >= pl.dead ? arrive : Infinity], ['radiation', s.radDeath], ['wave', drown], ['rocks', buried]]
      .sort((a, b) => a[1] - b[1])[0];
    return s;
  }

  const XRAY = 0.0001; // Gy, one chest X-ray
  const count = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} million` : n >= 1000 ? `${Math.round(n / 100) * 100}` : Math.round(n)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');

  const deep = (m) => (m < 10 ? `${m.toFixed(1)} m` : `${Math.round(m)} m`);
  function ground(s, t, o) { // what mountains, water and flying rocks change
    const w = s.sea, k = s.rocks, sh = s.land?.shield, [cause, td] = s.deathBy, dead = t >= td; if (t <= 0) return o;
    if (dead && cause === 'wave') return { ...o, level: 4, head: t - td < 20 ? 'The sea just came to visit.' : `You are under ${deep(w.depth)} of water.`, sub: `The wave reached you ${time(w.arrive)} after the hit. You watched it come.` };
    if (dead && cause === 'rocks') return { ...o, level: 4, head: k.big > 1 ? `A ${deep(k.big)} boulder landed on you.` : 'You were buried by falling rocks.', sub: `They were in the air for ${time(k.arrive)}. ${deep(k.thick)} of rubble lies here now.` };
    if (dead || o.level === 4) return o;
    if (k && t < k.arrive && k.arrive - t < 60 && k.size > 0.01) return { ...o, level: 3, head: 'Look up. It is raining rocks.', sub: `They land in ${time(k.arrive - t)}, up to ${deep(k.big)} across.` };
    if (k && t >= k.arrive && t < k.arrive + 30 && k.size > 0.005) return { ...o, level: Math.max(o.level, k.big > 0.3 ? 3 : 2), head: k.big > 0.3 ? 'Rocks are smashing into the street.' : 'Hot gravel is falling from the sky.', sub: `The biggest ones are ${deep(k.big)} across.` };
    if (sh && o.level < 2 && t > 0.5 && t < s.arrive + 60 && (sh.heat < 0.4 || sh.blast < 0.75)) return { ...o, head: sh.heat < 0.4 ? 'A mountain just saved your skin.' : 'The hills took part of that for you.', sub: `The ${Math.round(sh.ridge)} m high ridge ${Math.round(sh.away / 1000)} km from you ${sh.heat < 0.4 ? 'blocks the heat' : 'is in the way'}${sh.blast < 0.97 ? ` and ${Math.round((1 - sh.blast) * 100)}% of the blast` : ''}.` };
    if (w && w.run > 1) {
      const left = w.arrive - t; if (w.depth > 0) {
        if (t >= w.arrive) return { ...o, level: Math.max(o.level, 3), head: w.depth > 2 ? 'The ground floors are gone. You live on an island now.' : 'The sea is in the street.', sub: `${deep(w.depth)} of water, moving like a truck. Do not go down.` };
        if (left < 900 && t > s.arrive) return { ...o, level: Math.max(o.level, 3), head: left < 40 ? 'Here it comes.' : left < 240 ? 'The sea just pulled back. Do not go and look.' : 'Now go up. High up.', sub: `A ${deep(w.run)} wave reaches you in ${time(left)}. ${s.eye > w.depth ? 'You are high enough, stay there.' : `You need to be ${deep(w.depth + 3)} above the street.`}` };
      } else if (t > Math.max(w.coastTime, s.arrive + 60) && t < w.arrive + 600 && w.coast < 20000 && o.level < 2) return { ...o, level: Math.max(o.level, 1), head: 'The beach is gone. You are not.', sub: `A ${deep(w.run)} wave hit the shore and stopped before it reached you.` };
    }
    return o;
  }
  // The same fate in other words when it was a meteor
  const SWAP = [['Pick a place, pick a yield, press Detonate.', 'Pick a rock, aim it, let it fall.'], ['That flash was the bomb. Look away.', 'That was not a shooting star. Look away.'], ['You survived the bomb.', 'You survived the meteor.'], ['at ground zero', 'under it'], ['You are part of the mushroom cloud.', 'You are part of the dust that will ruin the weather.']];
  function at(s, t) {
    let o = at0(s, t); const k = P.getRock(); if (s.deathBy[0] === 'wave' || s.deathBy[0] === 'rocks' || o.level !== 4) o = ground(s, t, o); if (!k || o.level === 4 && (s.deathBy[0] === 'wave' || s.deathBy[0] === 'rocks')) return o;
    if (k.moon) return t > 0 ? { ...o, level: 4, head: t < 5 ? 'Contact.' : t < 120 ? 'There is no you. There is no city. There is no sea.' : t < 86400 ? 'The Earth is a ball of lava with a new ocean of rock.' : 'Give it a few million years and there will be a new Moon.', sub: t < 5 ? '10 km/s. It takes six minutes to finish.' : 'Nobody is left to read this line.' } : { ...o, level: 0, head: 'The Moon looks nice tonight.', sub: 'Enjoy it.' };
    if (t <= 0 && t > -1e9 && t !== 0) return { ...o, head: k.L > 1000 ? 'Say goodbye. To everyone, not only to me.' : k.L > 100 ? 'That is not a plane.' : 'Something is falling out of the sky.', sub: '' };
    if (t > 0 && k.crater && s.d < k.crater / 2) return { ...o, level: 4, head: t < 60 ? 'You are where the crater is going to be.' : 'You are a crater.', sub: `${size(k.crater)} wide. The dinosaurs send their regards.` };
    if (t > 0 && s.psi < 0.02 && s.heat < 0.5 && !(s.sea && s.sea.run > 1) && !s.rocks) return { ...o, level: 0, head: 'You are fine. Make a wish.', sub: k.burst ? `It burst ${size(s.h)} above the ground. For you it was a shooting star.` : 'Too far to feel anything but envy.' };
    let { head, sub } = o; for (const [a, b] of SWAP) { head = head.replace(a, b); sub = sub.replace(a, b); }
    return { ...o, head, sub };
  }
  const size = (m) => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(m < 1e4 ? 1 : 0)} km`);
  function at0(s, t) {
    const frac = P.heatFraction(s.W, t), heat = s.heat * frac;
    const rate = P.heatRate(s.W, t, s.heat), suns = rate / 0.0239;
    const hit = t >= s.arrive, dose = s.prompt * P.promptFraction(t) + P.falloutDose(s.fo, t);
    const burn = heat >= s.lim[2] ? 3 : heat >= s.lim[1] ? 2 : heat >= s.lim[0] ? 1 : 0;
    const left = s.arrive - t;
    const m = { t, heat, suns, burn, hit, psi: hit ? s.psi : 0, dose, xrays: dose / XRAY, left, falloutIn: s.fo.rate > 1e-4 ? s.fo.arrive - t : null };
    const say = (level, head, sub) => ({ level, head, sub, ...m });
    if (t <= 0) return say(0, 'You are fine. Nothing has happened yet.', 'Pick a place, pick a yield, press Detonate.');

    /* dead */
    const [cause, td] = s.deathBy;
    if (t >= td && cause !== 'wave' && cause !== 'rocks') {
      const ago = t - td, before = `You lasted ${time(td)}.`;
      if (cause === 'fireball') return say(4, ago < 0.05 ? 'You are inside the fireball.' : ago < 60 ? 'You are plasma.' : 'You are part of the mushroom cloud.', before + (td < 0.1 ? ' That is faster than pain reaches your brain.' : ''));
      if (cause === 'heat') {
        if (!hit) return say(4, 'You are a frozen charcicle of charred flesh.', `Still standing in the pose the flash caught you in. The shock wave gets here in ${time(left)}.`);
        if (s.psi > 8) return say(4, t - s.arrive < 5 ? 'The shock wave just scattered you.' : 'Your ashes are kilometers away.', `Charred at ${time(td)}, then hit by ${Math.round(s.wind)} km/h wind at ${time(s.arrive)}.`);
        return say(4, 'You are charcoal, and the blast knocked you over.', `${before} ${heat.toFixed(0)} cal/cm² of heat landed on you.`);
      }
      if (cause === 'blast') return say(4, s.place === 'open' ? 'The shock wave killed you.' : s.place === 'shelter' ? 'The shelter caved in on you.' : 'The building came down on you.', `${s.psi.toFixed(0)} psi and ${Math.round(s.wind)} km/h wind hit at ${time(s.arrive)}.`);
      return say(4, 'The radiation finished the job.', `${s.doseEnd.toFixed(1)} Gy in total. ${s.doseEnd > 30 ? 'Your nervous system went first.' : 'Your bone marrow stopped working.'}`);
    }

    /* alive */
    if (!hit && left < 60 && s.psi > 0.3) {
      if (burn === 3) return say(3, 'Your skin is gone and the blast is still coming.', `Shock wave in ${time(left)}. Third-degree burns on every exposed part.`);
      if (burn === 2) return say(3, 'You are blistering. Get down now.', `Shock wave in ${time(left)}.`);
      if (dose > 6) return say(3, 'You already have a lethal dose. The blast is next.', `Shock wave in ${time(left)}.`);
      if (frac < 0.5) return say(2, 'That flash was the bomb. Look away.', `${s.pl.heat < 0.5 ? 'The walls stop the heat. ' : ''}${s.pl.heat < 0.5 ? '' : `${suns > 1 ? `It is ${suns.toFixed(0)} times brighter than the sun on your skin. ` : ''}`}Shock wave in ${time(left)}.`);
      return say(2, s.place === 'window' ? 'Get away from the window.' : s.place !== 'open' ? 'Cover your head. The shock wave is coming.' : 'Hit the ground. The shock wave is coming.', `${time(left)} left. It will arrive with ${s.psi.toFixed(1)} psi.`);
    }
    if (hit && t - s.arrive < 4 && s.psi > 0.3) return say(s.psi >= s.pl.bad ? 3 : 2, s.place === 'shelter' ? 'The whole shelter just jumped.' : s.psi > 2 ? (s.place === 'open' ? 'You are flying through the air.' : 'The building is shaking apart around you.') : 'There goes every window around you.', `${s.psi.toFixed(1)} psi, ${Math.round(s.wind)} km/h wind.`);
    if (dose > 4 && t > 5 * 86400) return say(3, 'Your hair is falling out and your blood is failing.', `${dose.toFixed(1)} Gy so far. ${s.doseEnd > 6 ? 'You will not recover from this.' : 'About half of people die at this dose.'}`);
    if (dose > 2 && t > 7200) return say(3, 'You cannot stop vomiting.', `${dose.toFixed(1)} Gy so far. This is radiation sickness.`);
    if (hit && s.psi >= s.pl.bad) return say(3, s.place === 'open' ? 'Broken bones and burst eardrums, but breathing.' : 'You are alive under the rubble.', `You took ${s.psi.toFixed(1)} psi.${burn > 1 ? ' You are also badly burned.' : ''}`);
    if (burn === 3) return say(3, 'You have third-degree burns.', 'It hurts less than you expect, because the nerves are gone.');
    if (s.doseEnd > 4) return say(3, `You are fine now, but ${s.radDeath < 1e5 ? 'by tomorrow' : s.radDeath < 2e5 ? '2 days from now' : s.radDeath < 7e5 ? 'a week from now' : '2 weeks from now'} you will wish you had been at ground zero.`, dose > 4 ? `${dose.toFixed(1)} Gy is already in you.` : m.falloutIn > 0 ? `Fallout reaches you in ${time(m.falloutIn)}. Leave sideways to the wind, or get underground.` : `Fallout is landing on you. ${dose.toFixed(1)} Gy so far. Get underground.`);
    if (burn === 2) return say(3, 'Your skin is blistering.', 'Second-degree burns wherever the flash touched you.');
    if (hit && s.psi >= s.pl.hurt) return say(2, s.place === 'window' ? 'You are full of glass.' : 'Bruised, cut and deaf, but alive.', `You took ${s.psi.toFixed(1)} psi.`);
    if (dose > 1) return say(2, 'You feel sick, and it is not nerves.', `${dose.toFixed(1)} Gy, mild radiation sickness.`);
    if (m.falloutIn !== null && m.falloutIn > 0 && s.fo.rate > 0.01) return say(1, 'You are fine, but the ash is coming your way.', `Fallout in ${time(m.falloutIn)}. Get indoors before it lands.`);
    if (hit && s.place === 'open' && s.psi > 0.5) return t - s.arrive < 600 ? say(2, 'You survived the bomb. Now survive the falling glass.', `${s.psi.toFixed(1)} psi just broke the windows above you. Get away from the walls and cover your head.`)
      : say(1, 'You are fine, if the falling glass missed you.', `The blast passed you with ${s.psi.toFixed(1)} psi.`);
    if (dose > 0.1) return say(1, 'You just surpassed your X-ray lifetime limit.', `That was about ${count(m.xrays)} chest X-rays in one go.`);
    if (burn === 1) return say(1, 'You have the worst sunburn of your life.', 'First-degree burns. You will peel, and you will live.');
    if (!hit && s.psi > 0.05) return say(1, 'You are fine. Enjoy the silence.', `You can see it, but the sound needs ${time(left)} to get here.`);
    if (dose > 0.001) return say(1, 'You are fine. Tell your dentist to skip the X-ray.', `You got about ${count(m.xrays)} chest X-rays.`);
    return say(hit && s.psi > 0.5 ? 1 : 0, hit && s.psi > 0.5 ? 'You are fine. Your windows are not.' : 'You are fine. You have a great view.', hit ? `The blast passed you with ${s.psi.toFixed(2)} psi.` : 'Too far for the blast to matter.');
  }

  const api = { PLACES, solve, at, time };
  root.Status = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
