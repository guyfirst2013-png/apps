/* NUCLEAR EYE: camera, sensors, map, timeline and interface. */
{
  const $ = (id) => document.getElementById(id), P = window.Phys, clamp = P.clamp, D = Math.PI / 180;
  // Timeline from 0.1 ms to 14 days. Half of its length belongs to 1 s - 10 min, where the cloud is.
  const TL = [[0, 1e-4], [0.08, 0.01], [0.18, 0.2], [0.28, 1], [0.5, 15], [0.66, 60], [0.82, 600], [0.9, 7200], [1, 14 * 86400]];
  const tAt = (x) => { let i = 0; while (i < TL.length - 2 && x > TL[i + 1][0]) i++; const [a, p] = TL[i], [b, q] = TL[i + 1]; return p * Math.pow(q / p, (x - a) / (b - a)); };
  const xAt = (t) => { if (t <= TL[0][1]) return 0; let i = 0; while (i < TL.length - 2 && t > TL[i + 1][1]) i++; const [a, p] = TL[i], [b, q] = TL[i + 1]; return Math.min(1, a + ((b - a) * Math.log(t / p)) / Math.log(q / p)); };
  const S = Object.assign({
    W: 300, hob: 800, gz: { lat: 32.09, lon: 34.664 }, me: { lat: 32.0809, lon: 34.7806 }, eye: 24, place: 'open',
    vis: 20, wind: 40, from: 270, fov: 67, yaw: 0, pit: 0, roto: 1, labels: true, snd: true, count: 0, eyeMode: 'auto', lag: 40, world: 1, selfD: 6000, full: false, mic: true, words: true, kind: 'nuke', nuke: null, fut: { ...Future.START }, rock: { L: 60, v: 17, el: 40, from: 60, kind: 'stone' },
  }, load());
  S.yaw = 0; // a direction fix belongs to one session only
  S.roto = S.roto ? 1 : 0; // older versions also had a map mask here
  // bg: demo | camera | photo. alt: ground height above sea, when known
  const V = { t: 0, playing: false, started: false, bg: 'demo', az: 0, el: 6, basis: null, sensor: false, list: [], listFor: null, altMe: 0, altGz: 0, tap: 'gz', dirty: true, uiAt: -1e9, errs: [] };
  addEventListener('error', (e) => V.errs.push(`${e.message} (${(e.filename || '').split('/').pop()}:${e.lineno})`)); addEventListener('unhandledrejection', (e) => V.errs.push(String(e.reason)));
  function load() { try { return JSON.parse(localStorage.getItem('nuclear-eye') || '{}'); } catch { return {}; } }
  function save() { try { localStorage.setItem('nuclear-eye', JSON.stringify(S)); } catch { /* private mode */ } }

  /* ---------- geography ---------- */
  function offset(a, b) { // metres east, north from a to b
    return [(b.lon - a.lon) * 111320 * Math.cos(((a.lat + b.lat) / 2) * D), (b.lat - a.lat) * 110574];
  }
  const move = (a, az, d) => ({ lat: a.lat + (d * Math.cos(az * D)) / 110574, lon: a.lon + (d * Math.sin(az * D)) / (111320 * Math.cos(a.lat * D)) });
  const norm = (a) => ((a % 360) + 540) % 360 - 180;
  const km = (m) => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(m < 20000 ? 1 : 0)} km`);
  const compass = (a) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round((((a % 360) + 360) % 360) / 45) % 8];
  let R; // solved scenario
  function solve() {
    V.rock = S.kind === 'rock' ? Rock.solve({ ...S.rock }) : null; V.fut = S.kind === 'fut' ? Future.solve(S.fut = { ...Future.START, ...S.fut }) : null;
    if (V.fut) { V.rock = V.fut.rock || null; S.W = V.fut.W; S.hob = V.fut.hob; } else if (V.rock) { S.W = V.rock.W; S.hob = V.rock.hob; }
    V.fly = V.fut ? V.fut.fly : V.rock ? { v: V.rock.v, el: V.rock.el, from: S.rock.from, size: clamp(Math.cbrt(V.rock.L / 20) * 1.6, 0.35, 40), tint: 0, fall: V.rock.fall, smoke: 1, count: 1 } : null; V.moon = !!V.fut?.moon;
    P.setRock(V.rock, V.fut?.clean || 0);
    const me = V.self && V.bg === 'camera', [e, n] = me ? [-S.selfD, 0] : offset(S.gz, S.me), rise = me ? 0 : V.altMe - V.altGz; // a selfie needs no map: only yield, height and distance
    R = Status.solve({ land: me ? null : ground3(), eye: S.eye, W: S.W, h: S.hob, east: e, north: n, up: S.eye + rise, vis: S.vis, windKmh: S.wind, windFrom: S.from, place: S.place });
    R.az = (Math.atan2(-e, -n) / D + 360) % 360; // direction from me to ground zero
    const drop = (R.d * R.d) / (2 * 7.43e6); // earth curvature with normal refraction
    R.cam = [e / 1000, n / 1000, (Math.max(1.6, S.eye + 1.6) + rise - drop) / 1000];
    Buildings.prepare(V.list, R);
    V.solves = (V.solves || 0) + 1; V.dirty = false; V.uiDirty = true; save(); marks(); drawMap();
  }
  const change = () => { V.dirty = true; };
  /* The real ground between the bomb and you: heights and sea depths load once per pair of places. */
  let lineKey = '', lineJob = 0;
  function ground3() {
    const dist = Math.hypot(...offset(S.gz, S.me)), key = [S.gz.lat, S.gz.lon, S.me.lat, S.me.lon].map((x) => x.toFixed(3)).join();
    if (key !== lineKey && !V.moon) { lineKey = key; V.line = null; const j = ++lineJob; if (dist > 200 && dist < 3e6) World.profile(S.gz, S.me, dist).then((l) => { if (j === lineJob) settle(() => { V.line = l; V.lineErr = ''; change(); }); }).catch((e) => { V.lineErr = String(e.message || e); }); }
    const rocks = V.rock && V.rock.kind ? World.debris(V.rock, dist) : null, land = V.line ? World.solve(V.line, { beach: S.beach === S.me.lat.toFixed(5) + S.me.lon.toFixed(5), W: S.W, hob: S.hob, eye: S.eye, rock: V.rock && V.rock.kind ? V.rock : V.rock ? { burst: true, moon: V.moon } : null, fb: P.fireballMax(S.W, S.hob) }) : {};
    if (land.sea && land.sea.deep > 40 && rocks) land.rocks = null; else land.rocks = rocks; // a hit in deep water throws up water, not boulders
    V.stones = land.rocks ? World.shower(V.rock, dist, (Math.atan2(S.me.lon - S.gz.lon, (S.me.lat - S.gz.lat) / Math.cos(S.me.lat * D)) / D + 360) % 360) : []; return land;
  }
  const meters = (m) => (m < 1000 ? `${m < 10 ? m.toFixed(1) : Math.round(m)} m` : `${(m / 1000).toFixed(m < 1e4 ? 1 : 0)} km`);
  function groundText() {
    const o = [], { sea: w, rocks: k, shield: h } = { sea: R.sea, rocks: R.rocks, shield: R.land?.shield };
    if (w) o.push(w.run < 1 ? `It hits ${w.name} (${meters(w.deep)} deep here). The wave that reaches the shore is only ${meters(w.run)} high.` : `It hits ${w.name}, ${meters(w.deep)} deep here. A ${meters(w.run)} wave reaches the shore after ${Status.time(w.coastTime)} and could run ${meters(w.reach)} inland where the land stays flat. ${w.depth > 0 ? `Where you stand: ${meters(w.depth)} of water after ${Status.time(w.arrive)}.` : `It does not reach you: you stand ${meters(w.coast)} from the shore and ${metersUp()} m above the sea.`}`);
    else if (V.line?.[0]?.w) o.push(`It goes off over ${V.line[0].w.name}, too high to make a wave.`);
    if (h) o.push(`A ridge ${Math.round(h.ridge)} m high stands ${meters(h.away)} from you. It blocks ${Math.round((1 - h.heat) * 100)}% of the heat and ${Math.round((1 - h.blast) * 100)}% of the blast.`);
    if (k && k.thick > 0.0005) o.push(`Rocks from the crater reach you after ${Status.time(k.arrive)}: ${k.size < 0.01 ? 'dust and sand' : `mostly ${k.size < 1 ? Math.round(k.size * 100) + ' cm' : meters(k.size)}, the biggest about ${meters(k.big)}`}. The layer is ${k.thick < 0.01 ? (k.thick * 1000).toFixed(1) + ' mm' : k.thick < 1 ? Math.round(k.thick * 100) + ' cm' : meters(k.thick)} thick.`);
    return o.join(' ');
  }
  function stones(t) { // where every rock and its smoke trail is now
    if (!V.stones?.length || t <= 0) return null; const o = [], g = 9.81; for (const k of V.stones) {
      const age = t - (k.late || 0), T = k.T, land = age - T, put = (q, size, smoke, k2, up = 0) => { const x = k.r0 + k.v * q; o.push(k.dx * x / 1000, k.dy * x / 1000, (Math.max(0, k.v * q - (g * q * q) / 2) + up) / 1000, size, smoke, k2); }; if (age <= 0 || land > 8 && !k.stay) continue;
      if (land < 5) for (let i = 16; i > 0; i--) { const q = Math.min(age, T + 0.01) - (land > 0 ? -land : 0) - i * 0.16; if (q > 0 && q < T) put(q, k.size * (1.6 + i * 0.22) + i * 0.5, 1, (1 - i / 17) * clamp(1 - land / 5, 0, 1)); }
      if (land > 0 && land < 8) for (let i = 0; i < 4; i++) put(T, k.size * (3 + 5 * Math.sqrt(land)), 1, 0.9 * (1 - land / 8), k.size * i * Math.sqrt(land)); // dust where it hits
      if (land < 0 || k.stay) put(Math.min(age, T), k.size, 0, land > 0 ? 0 : k.hot * Math.exp(-age / 25), land > 0 ? k.size * 0.3 : 0);
    } return o.length ? new Float32Array(o) : null;
  }
  /* ---------- the wave on a small map: where it is now and what it floods ---------- */
  const Wave = { key: '', d: null, at: 0, base: null };
  const metersUp = () => Math.round((V.line?.at(-1)?.e ?? 0) - (R.sea?.level || 0) + S.eye);
  function waveMap(t, now) {
    const box = $('wave'), w = front() ? null : R.sea, big = w && w.run > 1, c = $('waveCv');
    if (big) { const key = [S.gz.lat, S.gz.lon, S.me.lat, S.me.lon, w.Dtc].map((x) => x.toFixed(3)).join(); if (key !== Wave.key) { Wave.key = key; Wave.d = null; World.spread(S.gz, S.me, R.d, w).then((d) => { if (key === Wave.key) { Wave.d = d; Wave.base = null; Wave.at = 0; } }).catch((e) => { V.lineErr = String(e.message || e); }); } }
    const hide = !big || !Wave.d || t <= 0 || t > Math.max(w.arrive, w.coastTime) * 8 + 3600 || !$('sheet').hidden; if (box.hidden !== hide) box.hidden = hide;
    if (big && V.playing && t > w.coastTime && V.waveSaid !== Wave.key && V.waveT <= w.coastTime) { V.waveSaid = Wave.key; if (w.depth <= 0) toast(`The wave just hit the beach, ${meters(w.run)} high. You stand ${meters(w.coast)} from the sea and ${metersUp()} m above it, so it does not reach you.`, 9000); else if (w.coast > 300) toast(`The wave just hit the beach, ${meters(w.run)} high. It is ${meters(w.coast)} away from you.`, 6000); } V.waveT = t; if (t <= 0) V.waveSaid = '';
    if (hide || now - Wave.at < 120) return; Wave.at = now; const d = Wave.d, n = d.n, g = c.getContext('2d'); if (c.width !== n * 2) c.width = c.height = n * 2;
    if (!Wave.base) { const im = (Wave.base = new Uint8ClampedArray(n * n * 4)); for (let i = 0; i < n * n; i++) { const o = i * 4, sl = clamp(0.5 + (d.e[i] - d.e[Math.max(0, i - n - 1)]) * 9 / d.cell, 0, 1), k = d.wet[i] ? clamp(Math.sqrt(d.depth[i] / 2500), 0, 1) : 0, a = d.wet[i] ? [44 - 30 * k, 92 - 54 * k, 120 - 50 * k] : [120 + 70 * sl, 112 + 66 * sl, 88 + 54 * sl]; im[o] = a[0]; im[o + 1] = a[1]; im[o + 2] = a[2]; im[o + 3] = 255; } Wave.cv = Selfie.make(n, n); }
    const im = new ImageData(new Uint8ClampedArray(Wave.base), n, n), p = im.data, wid = Math.max(w.coastTime / 14, d.cell / 40);
    for (let i = 0; i < n * n; i++) { const s = t - d.T[i]; if (!(s >= 0)) continue; const o = i * 4; if (d.wet[i]) { const q = s / wid, a = Math.exp(-q * 0.55) * (0.5 + 0.5 * Math.cos(q * 5)); p[o] += (235 - p[o]) * a; p[o + 1] += (245 - p[o + 1]) * a; p[o + 2] += (250 - p[o + 2]) * a; } else { const a = s < wid * 0.5 ? 1 : 0.82; p[o] += ((s < wid * 0.5 ? 255 : 20) - p[o]) * a; p[o + 1] += ((s < wid * 0.5 ? 255 : 150) - p[o + 1]) * a; p[o + 2] += ((s < wid * 0.5 ? 255 : 215) - p[o + 2]) * a; } }
    Wave.cv.getContext('2d').putImageData(im, 0, 0); g.imageSmoothingEnabled = true; g.drawImage(Wave.cv, 0, 0, n * 2, n * 2);
    for (const [i, col] of [[d.gz, '#ff5a1f'], [d.me, '#0b0b0b']]) if (i >= 0) { g.beginPath(); g.arc((i % n + 0.5) * 2, ((i / n | 0) + 0.5) * 2, 8, 0, 7); g.fillStyle = col; g.fill(); g.lineWidth = 3; g.strokeStyle = '#fff'; g.stroke(); }
    set('waveText', t < w.coastTime ? `Wave: ${Status.time(w.coastTime - t)} to the shore` : w.depth > 0 && t < w.arrive ? `${Status.time(w.arrive - t)} until it reaches you` : w.depth > 0 ? 'The wave is here' : 'It flooded the blue part, not you');
  }
  $('wave').onclick = () => $('wave').classList.toggle('big');
  $('beach').onclick = () => { // move to the shore that the wave hits first
    const w = R.sea; if (w?.shore == null) return; const k = Math.min(0.995, w.shore + 120 / R.d); if (S.eye > 6) S.eye = 2; S.me = { lat: S.gz.lat + (S.me.lat - S.gz.lat) * k, lon: S.gz.lon + (S.me.lon - S.gz.lon) * k }; S.beach = S.me.lat.toFixed(5) + S.me.lon.toFixed(5); V.toShore = true; if (city) city.water = null; V.manual = true; V.tap = 'gz'; V.t = 0; V.playing = false; moved(); solve(); sync(); shut(); toast('You now stand on the beach. Turn to the hit and press the big button. To come back: Map > Use my GPS position.', 9000);
  };
  function surge(t, day) { // the wave on its way through the streets
    const w = R.sea; if (!w || w.depth <= 0 || t < w.arrive - 240 || t > w.arrive + 5400) return null; const f = (w.arrive - t) * Math.max(3, 0.7 * Math.sqrt(9.81 * Math.max(w.run, 1))); if (f > Math.max(w.coast * 1.02, 400)) return null;
    const k = clamp(f / Math.max(w.coast, 1), 0, 1), dep = f > 0 ? P.lerp(w.depth, Math.max(w.run - w.ground * 0.5, w.depth), k) : w.depth * clamp(1 - (t - w.arrive - 900) / 4500, 0, 1), a = R.az * D, n = Sha.view && V.bg !== 'demo' ? { ...(V.sensor && V.bg === 'camera' ? turnZ(Sha.view, (V.rot || 0) - Sha.view.rot) : view()), t: lens(true), cv: Sha.near } : cityOn() ? { ...view(), t: lens(), cv: maskC, ch: 2 } : null;
    return { g: [Math.sin(a), Math.cos(a)], w: [f < 0 ? Math.min(-1, f) : f, dep, S.eye + 1.6, performance.now() / 1000], near: n && n.cv ? n : null, scale: clamp(S.eye * 0.5, 2.5, 10), light: 0.08 + 0.92 * day, glow: [0.10 * (1 - day), 0.05 * (1 - day), 0.02 * (1 - day)] };
  }

  /* ---------- where the phone is looking ---------- */
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };
  function fromAngles(az, el) {
    const z = [Math.sin(az * D) * Math.cos(el * D), Math.cos(az * D) * Math.cos(el * D), Math.sin(el * D)];
    const x = [Math.cos(az * D), -Math.sin(az * D), 0];
    return { x, y: cross(x, z), z };
  }
  /* Two signals: "absolute" knows north but is shaky near metal. "relative" is smooth but starts from a random direction.
     The app follows the relative one and slowly learns the angle between the two. North never comes from the relative one alone. */
  let north = null, lastEvent = 0;
  const F = {}; const fuseReset = () => Object.assign(F, { rel: null, relAt: 0, absAt: 0, off: null, n: 0, dev: 0, lock: false, raw: null, since: performance.now() }); fuseReset();
  const turnZ = (v, deg) => { const c = Math.cos(deg * D), s = Math.sin(deg * D), r = (p) => [p[0] * c - p[1] * s, p[0] * s + p[1] * c, p[2]]; return { ...v, x: r(v.x), y: r(v.y), z: r(v.z) }; };
  function axes(alpha, beta, gamma) { // screen right, screen up and viewing direction in east-north-up
    const a = alpha * D, b = (beta + S.pit) * D, g = gamma * D, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cg = Math.cos(g), sg = Math.sin(g);
    const dx = [ca * cg - sa * sb * sg, sa * cg + ca * sb * sg, -cb * sg], dy = [-sa * cb, ca * cb, sb], dz = [ca * sg + sa * sb * cg, sa * sg - ca * sb * cg, cb * cg];
    const th = (screen.orientation?.angle ?? window.orientation ?? 0) * D, c = Math.cos(th), s = Math.sin(th), mix = (p, q, u, v) => p.map((k, i) => k * u + q[i] * v);
    return { x: mix(dx, dy, c, -s), y: mix(dx, dy, s, c), z: dz.map((k) => -k) };
  }
  const yawFrom = (A, B) => { let c = 0, s = 0; for (const k of ['x', 'y', 'z']) { c += A[k][0] * B[k][0] + A[k][1] * B[k][1]; s += A[k][0] * B[k][1] - A[k][1] * B[k][0]; } return Math.atan2(s, c) / D; };
  function onOrient(ev) {
    if (ev.alpha == null || ev.beta == null) return;
    const now = performance.now(), ios = ev.webkitCompassHeading != null && ev.webkitCompassHeading >= 0;
    const abs = ios || ev.type === 'deviceorientationabsolute' || ev.absolute === true;
    let alpha = ev.alpha;
    if (ios) { // iPhone: tie the random start to the compass while the phone is not upright
      const off = norm(360 - ev.webkitCompassHeading - alpha), flat = Math.abs(ev.beta) < 65 && Math.abs(ev.gamma) < 45;
      if (north === null) north = off; else if (flat && !F.lock) north += norm(off - north) * 0.06;
      alpha += north; V.ios = true;
    }
    lastEvent = now; const v = axes(alpha, ev.beta, ev.gamma);
    if (abs) {
      F.absAt = now; V.absolute = true;
      if (F.rel && now - F.relAt < 100) {
        const o = yawFrom(F.rel, v);
        if (F.off === null) F.off = o;
        const d = norm(o - F.off); F.dev += (Math.abs(d) - F.dev) * 0.02;
        if (F.still && (F.n < 40 || !(F.lock || locked()))) { F.n++; F.off += d * Math.max(0.003, 1 / Math.min(F.n, 300)); }
        return; // the relative signal draws
      }
      if (F.rel && (locked() || now - F.relAt < 3000)) return; // the smooth signal is only late. The raw compass can be tens of degrees off, so it must not step in
      point(v, true); return;
    }
    F.still = !F.rel || dot(F.rel.z, v.z) > 0.99998; F.rel = v; F.relAt = now;
    if (F.off !== null) point(turnZ(v, F.off), true);
    else if (now - F.since > 2500 && !F.absAt) point(v, false); // no compass at all: the person has to set the direction
  }
  function point(v, known) {
    V.sensor = true; V.north = known || F.lock;
    if (F.raw) { const k = F.off !== null ? 0.75 : locked() ? 0.15 : 0.35, m = (p, q) => p.map((e, i) => e * (1 - k) + q[i] * k), z = unit(m(F.raw.z, v.z)), x = unit(cross(z, m(F.raw.y, v.y))); F.raw = { x, y: cross(x, z), z }; } else F.raw = v;
    aim();
  }
  /* The camera picture reaches the screen later than the motion signal. The explosion is drawn with the direction the phone
     had when the visible picture was taken, otherwise it swims against the background while you move. */
  const hist = [];
  function remember() { const now = performance.now(); hist.push({ t: now, b: V.basis }); while (hist.length > 60) hist.shift();
    const o = hist.find((h) => h.t > now - 120); V.speed = o && now > o.t ? (Math.acos(clamp(dot(o.b.z, V.basis.z), -1, 1)) / D) / ((now - o.t) / 1000) : 0; }
  function basisAt(t) {
    if (!hist.length) return V.basis; let i = hist.length - 1; while (i > 0 && hist[i].t > t) i--;
    const p = hist[i], q = hist[i + 1]; if (!q || p.t > t) return p.b;
    const k = clamp((t - p.t) / (q.t - p.t), 0, 1), m = (u, v) => u.map((e, j) => e + (v[j] - e) * k), z = unit(m(p.b.z, q.b.z)), x = unit(cross(z, m(p.b.y, q.b.y)));
    return { x, y: cross(x, z), z };
  }
  function pictureClock() { // when was the picture on screen taken?
    if (!video.requestVideoFrameCallback || pictureClock.on) return; pictureClock.on = true;
    const tick = (now, m) => { const c = m.captureTime ?? m.expectedDisplayTime - 50; V.shot = clamp(now - c, 0, 250) < 250 ? c : now - 90; V.shotAt = performance.now(); video.requestVideoFrameCallback(tick); };
    video.requestVideoFrameCallback(tick);
  }
  const pictureTime = () => { const now = performance.now(); return (V.shotAt && now - V.shotAt < 200 ? V.shot : now - 90) - S.lag; };
  /* Position lock: from detonation on, nothing recalibrates. The phone's own motion sensor carries the direction alone. */
  const locked = () => (V.lockBy ?? V.t !== 0);
  function aim() { V.rot = -((V.ios ? 0 : declination()) + S.yaw); if (F.raw) { V.basis = turnZ(F.raw, V.rot); remember(); } } // iPhone already gives true north
  let decl = null, declFor = '';
  function declination() { // magnetic north against true north
    const key = S.me.lat.toFixed(1) + S.me.lon.toFixed(1);
    if (key !== declFor) { declFor = key; try { decl = geomagnetism.model(new Date(), { allowOutOfBoundsModel: true }).point([S.me.lat, S.me.lon]).decl; } catch { decl = 0; } }
    return decl;
  }
  const front = () => V.self && V.bg === 'camera'; // selfie: the front camera looks the other way and the screen shows it mirrored
  const neg = (p) => p.map((k) => -k), flip = (c) => (front() ? { ...c, x: neg(c.x) } : c); // directions of the picture as the camera delivers it
  /* From detonation on, the camera picture itself holds the direction: see track.js */
  const Eye = Track.remote('js/trackworker.js?v=31');
  const tracking = () => V.bg === 'camera' && !V.self && V.sensor && !!V.basis && locked();
  function follow(now) {
    if (!tracking() || !video.videoWidth) { if (Eye.keys.length || Eye.fix) { Eye.reset(true); burn?.forget(); } V.held = null; return; }
    const at = V.rot + '|' + S.fov; if (Eye.at !== at || V.t === 0 && Eye.t > 0) { Eye.at = at; Eye.reset(true); burn?.forget(); V.held = null; } Eye.t = V.t;
    const n = Eye.resets; V.held = Eye.step(video, video.videoWidth, video.videoHeight, basisAt(pictureTime()), lens(true), V.speed || 0, now, pictureTime());
    if (Eye.resets !== n) burn?.forget();
  }
  const view = () => { if (!(V.sensor && V.bg === 'camera' && V.basis)) return fromAngles(V.az, V.el); if (V.held) return V.held; const b = basisAt(pictureTime()); return V.self ? { x: b.x, y: b.y, z: neg(b.z) } : b; };
  const lookAz = () => { const z = view().z; return (Math.atan2(z[0], z[1]) / D + 360) % 360; };
  function lens(full) { // tangent of half the visible angle, allowing for the picture being cropped to the screen
    const bw = stage.clientWidth, bh = stage.clientHeight, src = V.bg === 'camera' ? video : V.bg === 'photo' ? V.photo : null;
    const vw = src?.videoWidth || src?.width || bw, vh = src?.videoHeight || src?.height || bh;
    const f = Math.max(vw, vh) / 2 / Math.tan((S.fov / 2) * D), k = Math.max(bw / vw, bh / vh);
    return full ? [vw / 2 / f, vh / 2 / f] : [bw / 2 / (f * k), bh / 2 / (f * k)];
  }
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  function sunPos() { // approximate sun direction, for lighting the cloud
    const now = new Date(), n = now / 86400000 - 10957.5, L = 280.46 + 0.9856474 * n, g = (357.528 + 0.9856003 * n) * D;
    const lam = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * D, ep = 23.439 * D, dec = Math.asin(Math.sin(ep) * Math.sin(lam)), ra = Math.atan2(Math.cos(ep) * Math.sin(lam), Math.cos(lam));
    const H = ((18.697374558 + 24.06570982441908 * n) * 15 + S.me.lon) * D - ra, la = S.me.lat * D;
    const el = Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(H));
    const az = Math.atan2(-Math.sin(H), Math.tan(dec) * Math.cos(la) - Math.sin(la) * Math.cos(H));
    return { dir: [Math.sin(az) * Math.cos(el), Math.cos(az) * Math.cos(el), Math.sin(el)], el: el / D };
  }
  let sun = { dir: [0.5, -0.5, 0.7], el: 40 }, sunAt = -1e9;

  /* ---------- background picture and roto ---------- */
  const stage = $('stage'), video = $('video'), scene = $('scene'), sc = scene.getContext('2d');
  const maskC = document.createElement('canvas'), mc = maskC.getContext('2d', { willReadFrequently: true });
  const project = (cam, tn, w, h) => (p) => { // p: metres from the viewer's eye
    const z = dot(p, cam.z); return [w / 2 + (dot(p, cam.x) / z / tn[0]) * w / 2, h / 2 - (dot(p, cam.y) / z / tn[1]) * h / 2, z];
  };
  function walls(b, cam, pr, hgt) { // visible wall quads, near-clipped
    const base = -(S.eye + 1.6), out = [];
    for (let i = 0; i < b.poly.length; i++) {
      let a = b.poly[i], c = b.poly[(i + 1) % b.poly.length];
      const za = a[0] * cam.z[0] + a[1] * cam.z[1], zc = c[0] * cam.z[0] + c[1] * cam.z[1];
      if (za < 2 && zc < 2) continue;
      if (za < 2 || zc < 2) { const k = (2 - za) / (zc - za), m = [a[0] + (c[0] - a[0]) * k, a[1] + (c[1] - a[1]) * k]; if (za < 2) a = m; else c = m; }
      const q = [pr([...a, base]), pr([...c, base]), pr([...c, base + hgt]), pr([...a, base + hgt])];
      if (q.some((p) => p[2] < 0.5)) continue;
      out.push({ q, d: Math.hypot((a[0] + c[0]) / 2, (a[1] + c[1]) / 2), n: Math.atan2(c[0] - a[0], c[1] - a[1]) });
    }
    return out.sort((p, q) => q.d - p.d);
  }
  function roof(b, pr, hgt) { // seen only from above
    const z = hgt - S.eye - 1.6; if (z > -0.3) return null;
    const q = b.poly.map((p) => pr([...p, z])); return q.some((p) => p[2] < 1) ? null : q;
  }
  const path = (g, q) => { g.beginPath(); q.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath(); };
  const inView = (b, z) => b.x * z[0] + b.y * z[1] > -20;
  /* The test space: a 3D scene of the real place on the map (js/city.js). drawDemo below is only the stand-in for devices without 3D. */
  let city = null, cityErr = ''; const cityCv = $('city'); try { city = City.create(cityCv); } catch (e) { cityErr = String(e); console.error(e); }
  const cityOn = () => !!city && V.bg === 'demo' && !city.lost(); let cityAt = 1500, cityFate = 0;
  document.querySelectorAll('[data-from]').forEach((b) => (b.onclick = () => { // where to look from
    const roof = Math.max(12, ...((city?.list || []).filter((h) => h.d < 75).map((h) => h.h + 2))); S.eye = b.dataset.from === 'street' ? 2 : b.dataset.from === 'roof' ? Math.round(Math.min(roof, 90)) : Math.round(Math.max(140, roof + 40)); V.follow = false; if (V.t === 0) { V.az = R.az; V.el = b.dataset.from === 'drone' ? -9 : b.dataset.from === 'roof' ? -2 : 5; } document.querySelectorAll('[data-from]').forEach((x) => x.setAttribute('aria-pressed', x === b)); solve(); sync(); }));
  function drawCity(cam, tn, t, flash, now, dt, c) {
    if (city.water && V.toShore && V.t === 0) { // "Stand on the beach": the detailed map knows the waterline best
      V.toShore = false; const [e, n] = offset(S.gz, S.me), l = Math.hypot(e, n), u = [e / l, n / l]; let best = null; for (let s = -700; s < 700; s += 3) if (city.water(u[0] * (s - 4), u[1] * (s - 4)) && [0, 6, 12, 18, 24].every((k) => !city.water(u[0] * (s + k), u[1] * (s + k))) && (best === null || Math.abs(s) < Math.abs(best))) best = s;
      if (best !== null && Math.abs(best + 16) > 8) { S.me = { lat: S.me.lat + (u[1] * (best + 16)) / 110574, lon: S.me.lon + (u[0] * (best + 16)) / (111320 * Math.cos(S.me.lat * D)) }; S.beach = S.me.lat.toFixed(5) + S.me.lon.toFixed(5); cityAt = 0; solve(); moved(); }
    }
    if (now > cityAt) { cityAt = now + 1000; if (city.state === 'no map' || city.state === 'partly') cityAt = now + 25000;
      city.load({ ...S.me }, { sunDir: sun.dir, fallback: () => { const [e, n] = offset(S.me, S.gz); return Buildings.sample((Math.atan2(e, n) / D + 360) % 360); }, onList: (l, made) => { if (V.bg !== 'demo') return; V.list = l.filter((b) => b.d < 900).slice(0, 320); V.cityList = l; V.dirty = true; set('bldNote', made ? 'The map could not be loaded, so this is an invented city. It tries again by itself.' : `${l.length} real buildings around the place on the map, from OpenStreetMap contributors. Heights that the map does not know are guessed.`); } }).catch((e) => { city.err = String(e.message || e); V.errs.push('city: ' + city.err); }); }
    if (V.cityFor !== V.cityList || V.citySolved !== R) { V.cityFor = V.cityList; V.citySolved = R; Buildings.prepare(city.list, R); cityFate = -1; }
    if (now - cityFate > 120 || cityFate < 0) { cityFate = now; const hf = t > 0 ? P.heatFraction(S.W, t) : 0; city.fates((b) => { const s = Buildings.at(b, t, S.W); s.soot = clamp((b.heat * hf - 8) / 22, 0, 1); if (s.level === 5) s.fall = 1; return s; }, t + '|' + V.solves); }
    const bs = S.world && t > 0 ? Burn.strength(P, R, t, S.world === 2) : null, k1 = bs?.k1 || [0, 0, 0, 0], k2 = bs?.k2 || [0, 0, 0, 0], g = unit([-R.cam[0], -R.cam[1], Math.max(c.z, 1) / 1000 - R.cam[2]]), heat = clamp(k1[3] * 1.3 + flash * 5, 0, 7);
    city.draw({ X: cam.x, Y: cam.y, Z: cam.z, tn, eye: S.eye + 1.6, sun: unit(sun.dir), day: clamp((sun.el + 6) / 16, 0, 1), low: clamp(1 - sun.el / 18, 0, 1) * clamp((sun.el + 6) / 8, 0, 1), clock: (now / 1000) % 5000, fogd: clamp(S.vis, 3, 60) * 800, glowDir: g, glow: [1, 0.80, 0.55, heat], fate: [k1[0], k1[1], k1[2], k2[0]], far: [Math.max(R.d - Math.max(c.R, c.stemR), R.d * 0.45), R.d, clamp(S.eye * 0.5, 2.5, 10)] }, maskC, dt);
  }
  function drawDemo(cam, tn, t, flash) {
    const w = (scene.width = Math.round(stage.clientWidth * Math.min(devicePixelRatio, 2) * 0.75)), h = (scene.height = Math.round(stage.clientHeight * Math.min(devicePixelRatio, 2) * 0.75));
    const pr = project(cam, tn, w, h), day = clamp((sun.el + 6) / 16, 0, 1), low = clamp(1 - sun.el / 18, 0, 1) * day;
    const c = (a, b) => a.map((x, i) => Math.round(P.lerp(x, b[i], day)));
    const top = c([6, 9, 20], [86, 142, 200]), bot = c([20, 24, 40], [206 + 40 * low, 218 - 40 * low, 226 - 90 * low]);
    const hz = pr([cam.z[0] * 1e5, cam.z[1] * 1e5, 0])[1];
    const g = sc.createLinearGradient(0, hz - h * 1.1, 0, hz); g.addColorStop(0, `rgb(${top})`); g.addColorStop(1, `rgb(${bot})`);
    sc.fillStyle = g; sc.fillRect(0, 0, w, h);
    const gr = c([12, 14, 18], [96, 98, 92]), sea = c([8, 14, 26], [58, 104, 128]), toSea = Math.abs(norm(lookAz() - 280)) < 70;
    const g2 = sc.createLinearGradient(0, hz, 0, hz + h * 0.5); g2.addColorStop(0, `rgb(${toSea ? sea : gr})`); g2.addColorStop(toSea ? 0.13 : 0.02, `rgb(${toSea ? sea : gr})`); g2.addColorStop(toSea ? 0.14 : 0.03, `rgb(${gr})`); g2.addColorStop(1, `rgb(${gr})`);
    sc.fillStyle = g2; sc.fillRect(0, hz, w, h);
    for (const b of [...V.list].filter((b) => inView(b, cam.z)).sort((p, q) => q.d - p.d)) {
      const s = Buildings.at(b, t, S.W), hgt = Math.max(1.5, b.h * (1 - 0.93 * s.fall)), tone = 0.72 + 0.38 * b.seed, haze = clamp(b.d / 2600, 0, 0.6);
      for (const wl of walls(b, cam, pr, hgt)) {
        const lit = 0.62 + 0.38 * Math.max(0, Math.sin(wl.n) * sun.dir[1] - Math.cos(wl.n) * sun.dir[0]);
        let k = c([26, 27, 34], [206, 198, 184]).map((x) => x * tone * lit);
        if (s.level > 1 || b.heat * P.heatFraction(S.W, t) > 25) k = k.map((x) => x * 0.42);
        k = k.map((x, i) => Math.round(P.lerp(x, bot[i], haze) + flash * 60));
        sc.fillStyle = sc.strokeStyle = `rgb(${k})`; path(sc, wl.q); sc.fill(); sc.stroke();
        const [a, d, e, f] = wl.q, px = Math.abs(d[0] - a[0]), rows = Math.min(b.levels, 24);
        if (px > 10 && b.d < 700 && s.fall < 0.4) { // rows of windows
          sc.fillStyle = s.burning ? '#ff7a1f' : s.level ? '#07070a' : day < 0.4 ? (b.seed > 0.4 ? '#c9a55c' : '#1b1d26') : '#3d4a58';
          const cols = clamp(Math.round(px / 16), 2, 9), L = (p, q, u) => [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u];
          sc.beginPath();
          for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
            const u0 = (j + 0.25) / cols, u1 = (j + 0.75) / cols, v0 = (i + 0.35) / rows, v1 = (i + 0.78) / rows;
            const q = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]].map(([u, v]) => L(L(a, d, u), L(f, e, u), v));
            q.forEach((p, n) => (n ? sc.lineTo(...p) : sc.moveTo(...p))); sc.closePath();
          }
          sc.fill();
        }
      }
      const top2 = roof(b, pr, hgt);
      if (top2) { const k = c([22, 23, 30], [168, 162, 152]).map((x, i) => Math.round(P.lerp(x * tone * (s.level > 1 ? 0.45 : 1), bot[i], haze) + flash * 60)); sc.fillStyle = `rgb(${k})`; path(sc, top2); sc.fill(); }
    }
  }
  function drawPhoto() {
    const w = (scene.width = stage.clientWidth), h = (scene.height = stage.clientHeight), im = V.photo, k = Math.max(w / im.width, h / im.height);
    sc.drawImage(im, (w - im.width * k) / 2, (h - im.height * k) / 2, im.width * k, im.height * k);
  }
  let maskAt = 0;
  function makeMask(cam, tn, t) { // white: sky, the explosion may show. black: foreground
    const w = 160, h = Math.max(20, Math.round((w * stage.clientHeight) / stage.clientWidth));
    if (maskC.width !== w || maskC.height !== h) { maskC.width = w; maskC.height = h; }
    mc.fillStyle = '#fff'; mc.fillRect(0, 0, w, h);
    const pic = V.bg !== 'demo' && S.roto >= 1;
    if (pic) {
      const src = V.bg === 'camera' ? video : V.photo, sw = src.videoWidth || src.width, sh = src.videoHeight || src.height;
      if (!sw) return maskC;
      const k = Math.max(w / sw, h / sh); if (front()) mc.setTransform(-1, 0, 0, 1, w, 0); mc.drawImage(src, (w - sw * k) / 2, (h - sh * k) / 2, sw * k, sh * k); mc.setTransform(1, 0, 0, 1, 0, 0);
      const im = mc.getImageData(0, 0, w, h), d = im.data, sky = new Uint8Array(w * h), q = [];
      const elev = (x, y) => { const u = ((x + 0.5) / w * 2 - 1) * tn[0], v = (1 - (y + 0.5) / h * 2) * tn[1]; return cam.z[2] + cam.x[2] * u + cam.y[2] * v; };
      // seeds: the smoothest, brightest pixels high above the horizon
      let mean = [0, 0, 0], n = 0;
      const lum = (i) => d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
      let best = 0; for (let x = 0; x < w; x++) if (elev(x, 0) > 0.02) best = Math.max(best, lum(x * 4));
      for (let x = 0; x < w; x++) { const i = x * 4; if (elev(x, 0) > 0.02 && lum(i) > best * 0.6) { q.push(x); sky[x] = 1; mean[0] += d[i]; mean[1] += d[i + 1]; mean[2] += d[i + 2]; n++; } }
      mean = mean.map((m) => m / Math.max(1, n));
      while (q.length) { // grow through soft changes only: roofs, trees and cables have hard edges
        const p = q.pop(), x = p % w, y = (p / w) | 0, i = p * 4;
        for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const r = ny * w + nx, j = r * 4; if (sky[r] || elev(nx, ny) < -0.05) continue;
          const step = Math.abs(d[i] - d[j]) + Math.abs(d[i + 1] - d[j + 1]) + Math.abs(d[i + 2] - d[j + 2]);
          const far = Math.abs(d[j] - mean[0]) + Math.abs(d[j + 1] - mean[1]) + Math.abs(d[j + 2] - mean[2]);
          if (step < 30 && far < 260 && lum(j) > best * 0.32) { sky[r] = 1; q.push(r); }
        }
      }
      // sky seen through leaves and gaps: same colour as the open sky on that row
      let rm = mean;
      for (let y = 0; y < h; y++) {
        let a = 0, b2 = 0, c2 = 0, m = 0; for (let x = 0; x < w; x++) { const r = y * w + x; if (sky[r]) { a += d[r * 4]; b2 += d[r * 4 + 1]; c2 += d[r * 4 + 2]; m++; } }
        if (m > w * 0.08) rm = [a / m, b2 / m, c2 / m];
        for (let x = 0; x < w; x++) { const r = y * w + x, j = r * 4; if (!sky[r] && elev(x, y) > -0.05 && Math.abs(d[j] - rm[0]) + Math.abs(d[j + 1] - rm[1]) + Math.abs(d[j + 2] - rm[2]) < 48) sky[r] = 1; }
      }
      for (let i = 0; i < sky.length; i++) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = sky[i] * 255; d[i * 4 + 3] = 255; }
      mc.putImageData(im, 0, 0);
    }
    if (V.bg === 'demo') {
      const pr = project(cam, tn, w, h); mc.fillStyle = '#000';
      for (const b of V.list) { if (!inView(b, cam.z) || b.d > R.d) continue; const s = Buildings.at(b, t, S.W); for (const wl of walls(b, cam, pr, Math.max(1.5, b.h * (1 - 0.93 * s.fall)))) { path(mc, wl.q); mc.fill(); } }
    }
    return maskC;
  }

  /* ---------- sky model: runs in the background, the shader turns its last mask with the phone ---------- */
  /* Night: a single picture is mostly noise, so the last ones are laid over each other, turned to fit, like the night mode of a phone camera. */
  const Night = { cv: document.createElement('canvas'), tmp: document.createElement('canvas'), n: 0, view: null, dark: false, at: 0, seen: 0, GAIN: 2 };
  Night.cv.width = Night.cv.height = Night.tmp.width = Night.tmp.height = 256;
  function layOver(g, old, a, b, alpha) { // draws the square picture old, seen in direction a, where it belongs in direction b
    const S2 = g.canvas.width, tr = turnZ(a, (V.rot || 0) - a.rot), at = (u, v) => { const d = [0, 1, 2].map((i) => tr.z[i] + tr.x[i] * u * a.t[0] + tr.y[i] * v * a.t[1]), f = Math.max(dot(d, b.z), 0.1); return [(dot(d, b.x) / f / b.t[0] * 0.5 + 0.5) * S2, (0.5 - dot(d, b.y) / f / b.t[1] * 0.5) * S2]; };
    const f0 = Math.max(dot(tr.z, b.z), 0.1), cu = clamp(dot(b.z, tr.x) / f0 / a.t[0] / 2, -0.8, 0.8), cv0 = clamp(dot(b.z, tr.y) / f0 / a.t[1] / 2, -0.8, 0.8); // fits best halfway between both directions
    const o = at(cu, cv0), x = at(cu + 0.25, cv0), y = at(cu, cv0 - 0.25), q = S2 / 8, px = (cu * 0.5 + 0.5) * S2, py = (0.5 - cv0 * 0.5) * S2, m = [(x[0] - o[0]) / q, (x[1] - o[1]) / q, (y[0] - o[0]) / q, (y[1] - o[1]) / q];
    g.save(); g.globalAlpha = alpha; g.setTransform(...m, o[0] - m[0] * px - m[2] * py, o[1] - m[1] * px - m[3] * py); g.drawImage(old, 0, 0, S2, S2); g.restore();
  }
  function nightWatch(cam, now) {
    if (V.bg !== 'camera' || !video.videoWidth) { Night.dark = false; Night.n = 0; Night.view = null; return; }
    if (now - Night.seen > 900) { Night.seen = now; const c = (Night.eye ??= Selfie.make(24, 24)), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(video, 0, 0, 24, 24); const d = g.getImageData(0, 0, 24, 24).data, l = []; for (let i = 0; i < d.length; i += 4) l.push(Math.max(d[i], d[i + 1], d[i + 2])); l.sort((a, b) => a - b); Night.med = l[l.length >> 1];
      const was = Night.dark; Night.dark = Night.med < (was ? 62 : 48); if (Night.late !== lateNow()) { Night.late = lateNow(); calmLens(); } }
    if (!Night.dark || front() || !V.sensor) { Night.n = 0; Night.view = null; return; }
    if (now - Night.at < 80 || (V.speed || 0) > 14) return; Night.at = now;
    const w = video.videoWidth, h = video.videoHeight, f = Math.max(w, h) / 2 / Math.tan((S.fov / 2) * D), v = { rot: V.rot || 0, x: cam.x, y: cam.y, z: cam.z, t: [w / 2 / f, h / 2 / f] }, g = Night.tmp.getContext('2d');
    if (Night.view && dot(Night.view.z, v.z) < 0.9) Night.n = 0; if (Night.epoch !== Eye.resets) { Night.epoch = Eye.resets; Night.n = 0; }
    g.imageSmoothingQuality = 'high'; g.globalAlpha = 1; g.filter = `brightness(${Night.GAIN})`; g.drawImage(video, 0, 0, 256, 256); g.filter = 'none';
    if (Night.n) layOver(g, Night.cv, Night.view, v, 1 - 1 / Math.min(Night.n + 1, 9));
    [Night.cv, Night.tmp] = [Night.tmp, Night.cv]; Night.view = v; Night.n++;
  }
  /* Lamps make the lens hunt for focus, and every hunt changes the size of the picture. At night it stays on far away. */
  async function calmLens() {
    try {
      const tr = video.srcObject?.getVideoTracks()[0], c = tr?.getCapabilities?.(); if (!c || V.self) return; const a = {}, dark = lateNow();
      if (c.focusMode?.includes('manual') && c.focusDistance) Object.assign(a, dark ? { focusMode: 'manual', focusDistance: c.focusDistance.max } : { focusMode: c.focusMode.includes('continuous') ? 'continuous' : c.focusMode[0] });
      if (Object.keys(a).length) { await tr.applyConstraints({ advanced: [a] }); Night.lens = Object.entries(a).map((e) => e.join(' ')).join(', '); }
    } catch (e) { Night.lens = String(e.name || e); }
  }
  const Sky = { keys: [], state: 'off', cv: document.createElement('canvas'), view: null, busy: false, ms: 0, id: 0 };
  function skyStart() {
    if (Sky.state !== 'off') return;
    Sky.state = 'loading';
    try {
      Sky.w = new Worker('sky/worker.js?v=31');
      Sky.w.onerror = (e) => { Sky.state = 'failed'; Sky.err = e.message || 'worker'; };
      Sky.w.onmessage = ({ data: d }) => {
        if (d.ready) { Sky.state = 'ready'; return; }
        Sky.busy = false;
        if (d.error) { Sky.err = d.error; Sky.fails = (Sky.fails || 0) + 1; if (!Sky.view || Sky.fails > 3) Sky.state = 'failed'; return; }
        if (d.id !== Sky.id || !Sky.sent) return; // the picture changed meanwhile
        putSky(d, Sky.sent);
      };
    } catch (e) { Sky.state = 'failed'; Sky.err = String(e); }
  }
  const lateNow = () => sun.el < -3 || Night.dark; // evening and night: the sky comes from the distance model
  function putSky(d, sent) {
    { {
        const im = new ImageData(d.S, d.S); for (let i = 0; i < d.mask.length; i++) { im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = d.mask[i]; im.data[i * 4 + 3] = 255; }
        const c = Sky.spare && Sky.spare.width === d.S ? Sky.spare : Selfie.make(d.S, d.S), g = c.getContext('2d', { willReadFrequently: true }); g.putImageData(im, 0, 0);
        const pinned = V.sensor && V.bg === 'camera', sp = Eye.resets + '|' + S.fov; if (Sky.place !== sp || !pinned) { Sky.keys = []; Sky.place = sp; }
        const near = Sky.view && Sky.epoch === Eye.resets && (V.bg === 'photo' ? 0 : dot(turnZ(Sky.view, (V.rot || 0) - Sky.view.rot).z, sent.z)); // the last answers count too, turned to fit
        if (near > 0.95) layOver(g, Sky.cv, Sky.view, sent, d.far ? 0.3 : 0.45);
        if (pinned) { const rot = V.rot || 0, twin = Sky.keys.findIndex((k) => dot(turnZ(k.view, rot - k.view.rot).z, sent.z) > 0.9962); if (twin >= 0) Sky.keys.splice(twin, 1); Sky.keys.push({ cv: c, view: { ...sent }, at: performance.now() }); if (Sky.keys.length > 24) Sky.keys.shift(); Sky.spare = null; } else Sky.spare = Sky.cv;
        Sky.cv = c; Sky.epoch = Eye.resets; Sky.view = { ...sent, n: 9 }; Sky.from = d.far ? 'distance' : 'sky model'; Sky.ms = d.ms; Sky.fails = 0; Sky.stamp = (Sky.stamp || 0) + 1;
    } }
  }
  // looked this way often enough: the memory holds it, and the phone can rest
  const settled = (cam, W) => { if (W.epoch !== Eye.at + '|' + Eye.resets) { W.epoch = Eye.at + '|' + Eye.resets; W.seen = []; } const c = W.seen.find((k) => dot(k.z, cam.z) > 0.997); if (c) return c.n++ > 2; W.seen.push({ z: cam.z, n: 0 }); return false; };
  const Mix = { cv: Selfie.make(256, 256) };
  /* The scene, frozen and pinned in space: the sky of every direction looked at so far, turned to where the phone looks now, and the people on top. */
  function pinned(c) {
    const g = Mix.cv.getContext('2d'), f = { rot: V.rot || 0, x: c.x, y: c.y, z: c.z, t: lens(true) }, L = Sky.keys.map((k) => [dot(turnZ(k.view, f.rot - k.view.rot).z, f.z), k]).filter((k) => k[0] > 0.72).sort((a, b) => b[0] - a[0]).slice(0, 4).reverse();
    g.globalCompositeOperation = 'source-over'; g.fillStyle = front() && Me.open === false ? '#ff0' : '#000'; g.fillRect(0, 0, 256, 256); if (!(front() && Me.open === false)) { if (!L.length) layOver(g, Sky.cv, Sky.view, f, 1); for (const [, k] of L) layOver(g, k.cv, k.view, f, 1); }
    return { cv: Mix.cv, view: f, g };
  }
  // does this direction need another look? Known ones are only checked now and then, in case a tram drives in
  function wanted(cam, now) {
    if (!(V.sensor && V.bg === 'camera')) return true; const rot = V.rot || 0; let best = 0, k0 = null; for (const k of Sky.keys) { const d = dot(turnZ(k.view, rot - k.view.rot).z, cam.z); if (d > best) { best = d; k0 = k; } }
    return !k0 || best < 0.9945 || now - k0.at > (Film.on || V.t !== 0 ? 4000 : 2000);
  }
  const skyReset = () => { Sky.keys = []; Me.open = undefined; shaReset(); Sky.view = Sky.sent = null; Sky.id++; Sky.busy = false; Sky.photoDone = false; };
  function skyFeed(cam, now) {
    if (lateNow() && Sha.state !== 'failed') return; // night: see shaFeed
    if (Sky.state !== 'ready' || Sky.busy || now - (Sky.last || 0) < Math.max(150, Sky.ms * 0.5) || !wanted(cam, now)) return;
    const src = V.bg === 'camera' ? video : V.photo, w = src?.videoWidth || src?.width, h = src?.videoHeight || src?.height;
    if (!w || (V.bg === 'photo' && Sky.photoDone)) return;
    if (V.bg === 'camera' && V.sensor && V.speed > 25 && Sky.view && now - Sky.last < 1500) return; // smeared picture: keep turning the last good mask
    const f = Math.max(w, h) / 2 / Math.tan((S.fov / 2) * D); // the whole picture, also what the screen crops away
    const pile = Night.n > 1 && Night.view, sent = pile ? { ...Night.view, n: Night.n } : { rot: V.rot || 0, x: cam.x, y: cam.y, z: cam.z, t: [w / 2 / f, h / 2 / f], n: 1 }, id = Sky.id;
    Sky.busy = true; Sky.last = now; Sky.photoDone = V.bg === 'photo';
    (pile ? createImageBitmap(Night.cv) : createImageBitmap(src, { resizeWidth: 256, resizeHeight: 256, resizeQuality: 'medium' })).then((b) => { Sky.sent = sent; Sky.w.postMessage({ bitmap: b, id, gain: pile ? Night.GAIN : 1 }, [b]); }).catch(() => { Sky.busy = false; Sky.photoDone = false; });
  }

  /* ---------- shadows printed by the flash: distances are worked out in the background, from the bomb's real direction ---------- */
  const Sha = { state: 'off', cv: document.createElement('canvas'), view: null, busy: false, ms: 0, id: 0, stamp: 0 };
  function shaStart() {
    if (Sha.state !== 'off') return;
    Sha.state = 'loading';
    try {
      Sha.w = new Worker('sky/shadow.js?v=31');
      Sha.w.onerror = (e) => { Sha.state = 'failed'; Sha.err = e.message || 'worker'; };
      Sha.w.onmessage = ({ data: d }) => {
        if (d.ready) { Sha.state = 'ready'; return; }
        Sha.busy = false;
        if (d.error) { Sha.err = d.error; Sha.fails = (Sha.fails || 0) + 1; if (!Sha.sent || Sha.fails > 3) Sha.state = 'failed'; else Sha.photoDone = false; return; }
        if (d.id !== Sha.id || !Sha.sent) return;
        const g = Sha.cv.getContext('2d', { willReadFrequently: true }), keep = Sha.view && dot(Sha.view.z, Sha.sent.z) > 0.9999 && Sha.view.key === Sha.sent.key;
        if (Sha.cv.width !== d.S) Sha.cv.width = Sha.cv.height = d.S;
        const old = keep ? g.getImageData(0, 0, d.S, d.S).data : null, m = d.map;
        if (old) for (let i = 0; i < m.length; i++) m[i] = m[i] * 0.35 + old[i] * 0.65; // a still phone gets a calm shadow
        g.putImageData(new ImageData(m, d.S, d.S), 0, 0); Sha.view = Sha.sent; Sha.ms = d.ms; Sha.fails = 0; Sha.stamp++;
        { const c = Sha.near ??= Selfie.make(d.S, d.S), im = new ImageData(d.S, d.S); for (let i = 0; i < d.near.length; i++) { im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = d.near[i]; im.data[i * 4 + 3] = 255; } c.getContext('2d').putImageData(im, 0, 0); }
        if (lateNow() && S.roto > 0) putSky({ mask: d.sky, S: d.S, ms: d.ms, far: true }, Sha.sent);
      };
    } catch (e) { Sha.state = 'failed'; Sha.err = String(e); }
  }
  const shaReset = () => { Sha.view = Sha.sent = null; Sha.id++; Sha.photoDone = false; };
  function shaFeed(cam, now) {
    const key = [S.W, S.hob, Math.round(R.az * 4), Math.round(R.d / 50)].join();
    if (Sha.key !== key) { Sha.key = key; Sha.photoDone = false; }
    if (Sha.state !== 'ready' || Sha.busy || now - (Sha.last || 0) < Math.max((V.held || front()) && settled(cam, Sha) ? 5000 : 350, Sha.ms * 1.5)) return;
    const src = V.bg === 'camera' ? video : V.photo, w = src?.videoWidth || src?.width, h = src?.videoHeight || src?.height;
    if (!w || (V.bg === 'photo' && Sha.photoDone && dot(cam.z, Sha.sent?.z || cam.z) > 0.9999)) return;
    if (V.bg === 'camera' && V.sensor && V.speed > 25 && Sha.view && now - Sha.last < 2500) return;
    const f = Math.max(w, h) / 2 / Math.tan((S.fov / 2) * D), el = Math.max(Math.atan2(S.hob - R.cam[2] * 1000, R.d), 24 * D), az = R.az * D;
    // a far bomb stands low and its shadows would run out of the picture, so they are drawn as if it stood at least 24 degrees high
    const L = [Math.sin(az) * Math.cos(el), Math.cos(az) * Math.cos(el), Math.sin(el)], pile = Night.n > 1 && Night.view, sent = pile ? { ...Night.view, key } : { key, rot: V.rot || 0, x: cam.x, y: cam.y, z: cam.z, t: [w / 2 / f, h / 2 / f] }, id = Sha.id;
    Sha.busy = true; Sha.last = now; Sha.photoDone = V.bg === 'photo';
    (pile ? createImageBitmap(Night.cv) : createImageBitmap(src, { resizeWidth: 256, resizeHeight: 256, resizeQuality: 'medium' })).then((b) => { Sha.sent = sent; Sha.w.postMessage({ bitmap: b, id, t: sent.t, light: { dir: [dot(L, sent.x), dot(L, sent.y), dot(L, sent.z)], up: [sent.x[2], sent.y[2], sent.z[2]] } }, [b]); }).catch(() => { Sha.busy = false; Sha.photoDone = false; });
  }

  /* ---------- selfie: bomb behind you, and your pose printed on the wall by the flash ---------- */
  const Seg = Selfie.Seg, Me = { view: null, last: 0, phase: 0 };
  function selfMask(now, c) { // adds the people to the pinned scene, in pure green
    Seg.start(); const m = pinned(c), self = front();
    if (self && Sky.stamp !== Me.sky) { Me.sky = Sky.stamp; const q = (Me.small ??= Selfie.make(16, 16)).getContext('2d', { willReadFrequently: true }); q.drawImage(Sky.cv, 0, 0, 16, 16); const d = q.getImageData(0, 0, 16, 16).data; let n = 0; for (let i = 0; i < 1024; i += 4) n += d[i]; Me.open = n / 65280 > 0.04; } // indoors, without any sky, the explosion simply replaces the room
    if (Seg.state === 'ready' && !Seg.busy && now - Me.last > (self ? Math.max(90, Seg.ms * 1.6) : Me.alone > 3 ? 2500 : Math.max(250, Seg.ms * 5))) {
      Me.last = now; const who = V.self, at = m.view;
      Seg.cut(video).then((p) => { if (!p || V.self !== who || V.bg !== 'camera') return; Me.alone = Seg.share > 0.015 ? 0 : (Me.alone || 0) + 1; Me.view = Me.alone && !self ? null : at; Me.cut = p; });
    }
    // whoever holds the phone moves with it, other people stay in their place
    if (Me.view && Me.cut) { if (self) m.g.drawImage(Me.cut, 0, 0, 256, 256); else layOver(m.g, Me.cut, Me.view, m.view, 1); }
    return m;
  }
  const behindMe = () => { const off = norm(R.az - 13 - lookAz()); if (V.sensor) { S.yaw = norm(S.yaw + off); F.lock = true; hist.length = 0; aim(); } else { V.az = norm(V.az + off); V.el = 4; V.follow = false; } };
  function selfieStep(now) {
    const n = $('count3'), left = V.self && V.playing && V.t < 0 ? Math.ceil(-V.t) : 0; if (n.hidden === !!left) n.hidden = !left; if (left) set('count3', left > 99 ? '' : left);
    if (!front()) { Me.phase = 0; return; }
    if (V.t <= 0) { Me.phase = V.playing ? 1 : 0; return; }
    if (Me.phase === 2 && now - Me.at > 7600) Me.phase = 3;
    if (Me.phase === 1) { // the flash: the bomb takes its place behind the person
      Me.phase = 2; Me.at = now; behindMe();
    }
  }

  /* ---------- drawing one frame ---------- */
  let gpu = null, gpuErr = '';
  try { gpu = Render.create($('gl')); } catch (e) { gpuErr = String(e); console.error(e); }
  let burn = null, burnErr = '';
  try { burn = Burn.create($('burn')); } catch (e) { burnErr = String(e); console.error(e); }
  let last = performance.now(), wasHit = false;
  // The loop always goes on: a failed frame is noted and the next one is drawn. Opened from its icon, the app can run before the window has a size.
  function frame(now) {
    requestAnimationFrame(frame);
    if (!stage.clientWidth || !stage.clientHeight) { last = now; return; }
    if (V.bg === 'camera') { if (V.shotAt && now - V.shotAt < 300 && V.shotAt === V.drawn && now - last < 48 || now - last < 26) return; V.drawn = V.shotAt; } else if (now - last < 15) return; // one drawing for each camera picture, not for each blink of a 120 Hz screen
    const js = performance.now();
    try { drawFrame(now); const ms = performance.now() - js; V.js = V.js ? V.js * 0.95 + ms * 0.05 : ms; if (V.playing && V.t > 0) { const m = (V.meter ??= { n: 0, s: 0, worst: 0 }); if (V.t < V.meterT) Object.assign(m, { n: 0, s: 0, worst: 0 }); else if (V.gap < 2) { m.n++; m.s += V.gap; m.worst = Math.max(m.worst, V.gap); } V.meterT = V.t; } } catch (e) { const m = String(e); if (V.errs[V.errs.length - 1] !== m) { V.errs.push(m); console.error(e); } }
  }
  function drawFrame(now) {
    const real = V.gap = (now - last) / 1000, dt = Math.min(0.25, real); last = now; // real: true time passed, however slow the phone draws
    V.dtAvg = V.dtAvg ? V.dtAvg * 0.95 + dt * 0.05 : dt;
    if (V.dirty) { solve(); if (!$('sheet').hidden) sync(document.activeElement?.id); }
    if (now - sunAt > 20000) { sun = sunPos(); sunAt = now; }
    if (V.playing) {
      const v = $('speed').value;
      if (V.t < 0 && V.fly && V.t > -V.fly.fall && +v < 1) V.t = V.t + real * +v >= 0 ? 1e-4 : V.t + real * +v; // slow motion shows the fall too
      else if (V.t <= 0) V.t = V.t + real >= 0 ? 1e-4 : V.t + real; // the countdown always runs in real time
      else if (v === 'sweep' && R.sea?.depth > 0 && V.t > R.sea.arrive - 40 && V.t < R.sea.arrive + 15) V.t += real * 4; // the moment itself, slow enough to see
      else if (v === 'sweep') V.t = tAt(Math.min(1, xAt(V.t) + dt / (R.sea?.run > 1 && V.t > R.sea.coastTime * 0.25 && V.t < R.sea.arrive * 1.6 ? 130 : 40))); // slower while the wave is on its way
      else V.t += real * +v * (+v === 1 && Me.phase === 2 && now - Me.at > 1800 ? 5 : 1); // nobody holds a face for half a minute: the selfie gets its mushroom sooner
      if (V.t >= 14 * 86400) { V.t = 14 * 86400; V.playing = false; }
      V.uiDirty = true;
    }
    selfieStep(now); follow(now); nightWatch(view(), now);
    const tn = lens(), t = V.t, live = t > 0, c = P.cloud(S.W, Math.max(t, 0), S.hob);
    if (V.follow && V.bg === 'demo') { // tilt up with the cloud until the person drags
      const topEl = Math.atan2(c.topNow / 1000 - R.cam[2], Math.hypot(R.d, c.R * 0.5) / 1000) / D, half = Math.atan(tn[1]) / D;
      V.el = clamp(live ? topEl - half * 0.72 : 7, 7, 50);
    }
    const cam = view(), st = Status.at(R, t);
    const rate = live ? P.heatRate(S.W, t, R.total) / 0.0239 : 0;
    const pulse = live ? Math.exp(-Math.pow(t / (0.0025 * Math.sqrt(S.W)), 2)) * clamp(R.total * 6 / S.W * 8, 0.12, 1) : 0;
    // In real time you see what an eye sees: a white-out that fades as the eye adapts. Slowed down, paused or scrubbing: filmed through a dark filter.
    const slow = !V.playing || +$('speed').value < 1 || $('speed').value === 'sweep', want = S.eyeMode === 'auto' ? +slow : +(S.eyeMode === 'film');
    // real time starts with bare eyes at once, no fade out of the filter
    V.film = V.film === undefined || !want || t <= 0 ? want : V.film + (want - V.film) * Math.min(1, dt * 5);
    const fall = V.fly && t < 0 && t > -V.fly.fall ? V.fly : null; // still on its way down, already lighting up the place
    const pre = V.moon ? (t < 0 ? clamp((t + 1.5) / 1.5, 0, 1) * 0.6 : Math.exp(-t / 4)) * (t !== 0) : V.fly && !V.fut?.clean && t < 3 ? clamp(Math.log10(1 + S.W / Math.max((R.slant / 1000) ** 2, 1)) * 0.3, 0, 0.85) * Math.exp(-Math.abs(t) / (t < 0 ? 1.3 : 0.9)) * (t < 0 && !fall ? 0 : 1) * (t === 0 ? 0 : 1) : 0;
    const raw = clamp(Math.max(Math.log2(1 + rate / 2) / 7.5, pulse, pre), 0, 1), flash = raw * P.lerp(1 / (1 + (t / 3) ** 2), 1, V.film);
    { const on = cityOn(), e = $('eyes'); if (cityCv.hidden === on) cityCv.hidden = !on; if (e.hidden === on) e.hidden = !on; if (on) set('cityLoad', city.state === 'loading' || city.state === 'heights' ? 'Building the place from the map' : city.state === 'no map' ? 'No map right now, invented city' : ''); }
    if (cityOn()) { if (scene.width) scene.width = 0; drawCity(cam, tn, t, flash * (1 - V.film), now, dt, c); } else if (V.bg === 'demo') drawDemo(cam, tn, t, flash * (1 - V.film)); else if (V.bg === 'photo') drawPhoto(); else if (scene.width) scene.width = 0;
    const need = S.roto > 0; let mv = { x: cam.x, y: cam.y, z: cam.z, t: tn }, mask = maskC;
    if (need && V.bg !== 'demo') { skyStart(); skyFeed(flip(cam), now); }
    if (need && V.bg !== 'demo' && Sky.view) {
      mask = Sky.cv; const live2 = V.sensor && V.bg === 'camera'; // without sensors the picture and the mask stay together
      const f = lens(true); mv = live2 ? { ...turnZ(Sky.view, (V.rot || 0) - Sky.view.rot), t: f } : { x: cam.x, y: cam.y, z: cam.z, t: f };
      if (live2 || front()) { const c = front() || S.world && t !== 0 ? selfMask(now, flip(cam)) : pinned(flip(cam)); mask = c.cv; mv = c.view; } // people close to the camera stay unharmed
      else if (!live2) mv = { ...flip(cam), t: f };
    } else if (need && !cityOn() && now - maskAt > (V.bg === 'camera' ? 110 : 0)) { makeMask(cam, tn, t); maskAt = now; }
    // scorched surroundings
    const sp = $('speed').value; V.anim = (V.anim || 0) + (V.playing ? dt * Math.min(1, sp === 'sweep' ? 1 : +sp) : 0);
    if (burn && burn.lost()) { burn = null; burnErr = 'graphics were reset'; }
    let shadow = null;
    if ((burn && S.world && !front() || need && lateNow()) && V.bg !== 'demo' && (V.bg !== 'camera' || video.videoWidth)) {
      if (Sky.state !== 'loading' || t > 0 || lateNow()) shaStart(); // after the roto, so that the two do not fight over the line
      if (lateNow() || t > -3 && (t !== 0 || V.bg === 'photo')) shaFeed(flip(cam), now);
      if (Sha.view) { const live2 = V.sensor && V.bg === 'camera', q = live2 ? turnZ(Sha.view, (V.rot || 0) - Sha.view.rot) : flip(cam); shadow = { x: q.x, y: q.y, z: q.z, t: lens(true), cv: Sha.cv, stamp: Sha.stamp }; }
    }
    const bs0 = burn && S.world && !cityOn() && Burn.strength(P, R, t, S.world === 2), bs = bs0 && Math.max(...bs0.k1, ...bs0.k2) > 0.015 ? bs0 : null, bc = $('burn');
    if (bs && (V.bg !== 'camera' || video.videoWidth)) {
      const f = lens(true), camera = V.bg === 'camera';
      V.burnW = clamp((V.burnW || 900) * (V.dtAvg > 0.046 ? 0.985 : V.dtAvg < 0.036 ? 1.004 : 1), 420, 1080); // lighter picture on weaker phones
      burn.draw({ src: camera ? video : scene, uvk: camera ? [(front() ? -1 : 1) * tn[0] / f[0], tn[1] / f[1]] : [1, 1], tn, X: cam.x, Y: cam.y, Z: cam.z, mX: mv.x, mY: mv.y, mZ: mv.z, mT: mv.t, mask: need ? mask : null, time: V.anim, night: V.held && Night.dark && Night.view ? Night : null, map: !!V.held, steady: Eye.on && (V.speed || 0) < 20 && (!Night.dark || Night.n > 6), skyStamp: Sky.view && (mask === Sky.cv || mask === Mix.cv) ? Sky.stamp || 0 : 0, maxW: Math.round(V.burnW / 30) * 30, shadow, ...bs });
      if (bc.hidden) bc.hidden = false;
    } else if (!bc.hidden) bc.hidden = true;
    if (gpu) {
      const heat = live ? 1.35 * Math.exp((-1.7 * t) / c.cool) : 0, cl = Math.exp(-Math.pow(t / (c.tau * 0.25), 2) * 0.2);
      const shockR = P.shockRadius(S.W, Math.max(t, 0)) / 1000, engulf = clamp((Math.max(c.R, c.stemR * 3.5) / Math.max(R.d, 1) - 0.8) * 4, 0, 1);
      const dust = Math.max(c.stemR * (1.2 + 2.6 * c.k), 1) / 1000;
      let fly = {}; if (V.fly && !V.moon) { const a = V.fly.from * D, e = V.fly.el * D; fly = { mb: [0, 0, S.hob / 1000], md: [Math.sin(a) * Math.cos(e), Math.cos(a) * Math.cos(e), Math.sin(e)], mt: [t < 0 ? -t * V.fly.v : 0, V.fly.v, t > 1200 || (!live && !fall) ? 0 : V.fly.size, Math.max(t, 0)], mk: [V.fly.tint, V.fly.smoke, V.fly.count, now / 1000] }; }
      if (V.moon && t < 25) { const m = Future.moon(t < 0 ? 1 + t / 60 : 1), a = R.az * D, e = P.lerp(38, 55, clamp(1 + t / 60, 0, 1)) * D; fly = { mo: [Math.sin(a) * Math.cos(e), Math.cos(a) * Math.cos(e), Math.sin(e), Math.min(m.a, 1.57)], mc: [m.crack, clamp((sun.el + 6) / 16, 0, 1), t > 0 ? 0 : 1, now / 1000], sharp: t <= 0 }; }
      const dayNow = clamp((sun.el + 6) / 16, 0, 1), water = live && !front() ? surge(t, dayNow) : null, rocksNow = live ? stones(t) : null;
      gpu.draw((live && c.fade > 0.01) || fall || water || V.moon && t <= 0 ? {
        sea: water, rocks: rocksNow, plates: t > 1.2 && !V.moon && c.fade > 0.01, still: !V.playing, key: V.playing ? 0 : [t, S.W, S.hob, R.d, V.film > 0.5].join(),
        ...fly,
        cam: R.cam, X: cam.x, Y: cam.y, Z: cam.z, tn,
        cap: [Math.max(c.R, 1) / 1000, Math.max(c.H, 1) / 1000, c.z / 1000], stem: [c.stemR / 1000, c.stemTop / 1000, c.k > 0.004 ? c.stemStrength : 0, dust],
        st: [c.morph, heat, 1.6 * Math.log(1 + (Math.max(t, 0) / c.tau) * 9), live ? c.fade : 0], fx: [flash, clamp(heat, 0, 1.2) * 0.85 * cl, shockR, live && shockR > (c.fb / 1000) * 1.1 ? 0.3 * Math.exp(-shockR / (0.9 * Math.cbrt(S.W))) : 0],
        sun: unit([sun.dir[0], sun.dir[1], Math.max(sun.dir[2], 0.4)]), day: [clamp((sun.el + 6) / 16, 0, 1), clamp(1 - sun.el / 20, 0, 1)],
        film: fall ? 1 : V.film, floorZ: need && V.bg !== 'demo' ? (-R.d / 1000) * 0.14 : 0 /* 8 degrees: a tilt sensor can be off by a few */, mX: mv.x, mY: mv.y, mZ: mv.z, mT: mv.t, mask: need ? mask : null, roto: 1 - engulf,
      } : null, dt);
    }
    waveMap(t, now); filmFrame(now, st);
    if (st.hit && !wasHit && V.playing && R.psi > 0.08) boom();
    wasHit = st.hit;
    if (V.rock?.quake > 3 && live) { const at = R.d / 5000, felt = V.rock.quake - (R.d < 60000 ? 0.0238 * R.d / 1000 : 0.0048 * R.d / 1000 + 1.1644); if (t > at && !V.shook && V.playing) { V.shook = true; if (felt > 3 && S.snd) { V.shakes = (V.shakes || 0) + 1; stage.classList.remove('shake'); void stage.offsetWidth; stage.classList.add('shake'); navigator.vibrate?.([80, 40, 80, 40, 200]); toast(`Earthquake, magnitude ${V.rock.quake.toFixed(1)}. The ground was faster than the air.`, 5000); } } } if (R.rocks?.big > 0.2 && V.playing && t > R.rocks.arrive && t < R.rocks.arrive + 5 && !V.hail) { V.hail = true; if (S.snd) { V.shakes = (V.shakes || 0) + 1; stage.classList.remove('shake'); void stage.offsetWidth; stage.classList.add('shake'); navigator.vibrate?.([200, 80, 120, 60, 300, 90, 150]); } } if (t <= 0) V.hail = false; if (t <= 0) V.shook = false;
    if (V.uiDirty && now - V.uiAt > (V.playing && (front() || !S.labels) ? 110 : 30) || now - V.uiAt > 160) { ui(st, cam, tn); V.uiAt = now; V.uiDirty = false; }
  }
  let audio;
  /* ---------- full screen and recording ---------- */
  const sound = () => { audio ??= new AudioContext(); audio.resume(); return audio; };
  function layout() { document.body.classList.toggle('full', front() || S.full && V.bg !== 'demo' || Film.on || !!V.filming); document.body.classList.toggle('selfie', !!front()); }
  function filmFrame(now, st) {
    const b = $('rec'), run = Film.on ? Math.floor((now - Film.at) / 1000) : 0; if (b.dataset.on !== String(Film.on)) { b.dataset.on = Film.on; b.setAttribute('aria-label', Film.on ? 'Stop recording' : 'Record video'); } set('recTime', Film.on ? `${Math.floor(run / 60)}:${String(run % 60).padStart(2, '0')}` : '');
    if (!Film.on) return; if (run >= 180) { filmStop(); return; }
    const camera = V.bg === 'camera';
    if (stage.classList.contains('shake') && V.shakeEl !== V.shakes) { V.shakeEl = V.shakes; V.shakeEnd = now + 1260; }
    Film.frame({ base: (g, w, h) => {
        if (camera && $('burn').hidden) { const vw = video.videoWidth, vh = video.videoHeight; if (!vw) return; const k = Math.max(w / vw, h / vh); g.save(); if (front()) { g.translate(w, 0); g.scale(-1, 1); } g.drawImage(video, (w - vw * k) / 2, (h - vh * k) / 2, vw * k, vh * k); g.restore(); }
        else if (!camera && $('burn').hidden && cityOn()) g.drawImage(cityCv, 0, 0, w, h); else if (!camera && $('burn').hidden && scene.width) g.drawImage(scene, 0, 0, w, h);
      }, inset: $('wave').hidden ? null : { cv: $('waveCv'), x: $('wave').offsetLeft / stage.clientWidth, y: $('wave').offsetTop / stage.clientHeight, s: $('wave').offsetWidth / stage.clientWidth }, layers: [...($('burn').hidden || !$('burn').width ? [] : [$('burn')]), ...(gpu && !gpu.empty ? [$('gl')] : [])], shake: now < (V.shakeEnd || 0), count: !$('count3').hidden && $('count3').textContent,
      head: S.words && V.t !== 0 && !(V.t < 0 && !V.fly) && $('head').textContent, sub: $('sub').textContent, level: st.level });
  }
  async function filmStart() {
    if (!Film.able()) { toast('This browser cannot record video.'); return; }
    V.filming = true; layout(); const a = sound(); if (S.mic) toast('Your phone may ask for the microphone. Say no and you get the video with the explosion sound only.', 4000);
    await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
    const ok = await Film.start(stage.clientWidth, stage.clientHeight, a, S.mic); V.filming = false; layout();
    if (!ok) toast(`Recording did not start. ${Film.err}`, 9000); else { $('toast').hidden = true; if (S.mic && Film.mic !== 'on') toast('No microphone, so only the explosion is recorded.', 3000); try { V.awake = await navigator.wakeLock?.request('screen'); } catch { /* the screen may switch off */ } }
  }
  async function filmStop() {
    const blob = await Film.stop(); V.awake?.release?.(); V.awake = null; layout(); if (!blob) { toast(`Nothing was recorded. ${Film.err}`, 8000); return; }
    const v = $('printVid'); if (v.src) URL.revokeObjectURL(v.src); v.src = URL.createObjectURL(blob); v.hidden = false; $('print').hidden = false; v.play().catch(() => {}); V.playing = false;
  }
  function boom() {
    if (!S.snd) return;
    const p = clamp(R.psi / 3, 0.05, 1);
    if (R.psi > 0.3) { V.shakes = (V.shakes || 0) + 1; stage.classList.remove('shake'); void stage.offsetWidth; stage.classList.add('shake'); navigator.vibrate?.([300, 60, 500]); }
    try {
      audio ??= new AudioContext(); const n = audio.sampleRate * 7, b = audio.createBuffer(1, n, audio.sampleRate), d = b.getChannelData(0); let l = 0;
      for (let i = 0; i < n; i++) { l = l * 0.985 + (Math.random() * 2 - 1) * 0.15; d[i] = l * Math.exp((-3.4 * i) / n) * (i < 200 ? i / 200 : 1); }
      const s = audio.createBufferSource(), g = audio.createGain(); s.buffer = b; g.gain.value = 0.25 + p; s.connect(g).connect(audio.destination); if (Film.out) g.connect(Film.out); s.start();
    } catch { /* no sound available */ }
  }

  /* ---------- status panel, labels, building list ---------- */
  const set = (id, v) => { const e = $(id); if (e.textContent !== v) e.textContent = v; };
  const num = (x) => (x >= 1000 ? Math.round(x).toLocaleString('en') : x >= 100 ? x.toFixed(0) : x >= 10 ? x.toFixed(0) : x >= 0.1 ? x.toFixed(1) : x > 0.0005 ? x.toFixed(3) : '0');
  function clock(t) { return t < 0 ? `-${(-t).toFixed(3)} s` : t === 0 ? '0 ms' : t < 1 ? `${(t * 1000).toFixed(t < 0.1 ? 1 : 0)} ms` : t < 60 ? `${t.toFixed(3)} s` : t < 3600 ? `${(t / 60).toFixed(1)} min` : t < 86400 ? `${(t / 3600).toFixed(1)} h` : `${(t / 86400).toFixed(1)} d`; }
  function parseTime(s) { // "250" or "250 ms", "3 s", "2 min", "5 h", "14 d"
    const m = /^\s*(-?[\d.]+)\s*(ms|min|m|s|h|d)?/i.exec(s.replace(',', '.')); if (!m) return null;
    return +m[1] * { ms: 0.001, s: 1, min: 60, m: 60, h: 3600, d: 86400 }[(m[2] || 'ms').toLowerCase()];
  }
  function inFrame(cam, tn) { // nearest building in each direction, biggest first
    const half = Math.atan(tn[0]) / D, az = lookAz(), slots = {};
    for (const b of V.list) {
      const a = norm(Math.atan2(b.x, b.y) / D - az); if (Math.abs(a) > half || b.d < 12) continue;
      const k = Math.round(a / 4); if (!slots[k] || b.h / b.d > slots[k].h / slots[k].d) slots[k] = b;
    }
    return Object.values(slots).sort((p, q) => q.h / q.d - p.h / p.d);
  }
  const size = (m) => (m < 1000 ? `${+m.toPrecision(2)} m` : `${+(m / 1000).toPrecision(2)} km`), force = (w) => (w >= 1e9 ? `${Math.round(w / 1e9).toLocaleString('en')} million megatons` : w >= 1e6 ? `${(+(w / 1000).toPrecision(2)).toLocaleString('en')} megatons` : w >= 1000 ? `${+(w / 1000).toPrecision(2)} megatons` : w < 1 ? `${+(w * 1000).toPrecision(2)} tons` : `${+w.toPrecision(2)} kilotons`);
  const NAMES = ['no burns', '1st-degree burns', '2nd-degree burns', '3rd-degree burns'];
  function ui(st, cam, tn) {
    document.body.dataset.level = st.level;
    let head = st.head, sub = st.sub;
    if (V.fut) { const w = `the ${Future.LIST[V.fut.type].part}`; head = head.replace(/the (bomb|meteor)/, w); sub = sub.replace(/the (bomb|meteor)/, w); }
    if (V.t <= 0 && V.moon) { const m = Future.moon(V.t < 0 ? 1 + V.t / 60 : 0); if (V.t < 0) { head = m.head; sub = m.sub; document.body.dataset.level = m.d < 18470 ? 3 : m.d < 60000 ? 2 : m.d < 330000 ? 1 : 0; } }
    else if (V.t === 0 && V.fut) { sub = { torpedo: 'Set the load and press Fire.', anti: 'Keep the bottle cold. Or press Let go.', rod: 'Pick a rod and press Drop.', slug: 'Pick a mass and a speed.' }[V.fut.type]; }
    else if (V.t < 0 && V.fut) { head = V.fut.wait; sub = V.fut.sub; }
    else if (V.t < 0 && V.rock) { sub = `${V.rock.burst ? 'It bursts' : 'It hits'} in ${(-V.t).toFixed(-V.t < 10 ? 1 : 0)} s. ${size(V.rock.L)} of ${Rock.KIND[S.rock.kind].name.toLowerCase()} at ${Math.round(V.rock.v * 3600).toLocaleString('en')} km/h.`; }
    else if (V.t < 0) { head = `Detonation in ${(-V.t).toFixed(V.t > -10 ? 3 : 0)} s.`; sub = 'Point the phone at it. Or do not.'; }
    set('head', head); set('sub', sub);
    set('nHeat', `${num(st.heat)} cal`); set('nHeat2', V.t > 0 && st.suns > 1 ? `per cm², ${num(st.suns)} suns now` : `per cm², ${NAMES[st.burn]}`);
    set('nBlast', st.hit ? `${num(st.psi)} psi` : R.arrive - V.t < 3600 && V.t > 0 ? `in ${Status.time(st.left)}` : '0 psi');
    set('nBlast2', st.hit ? `${num(R.wind)} km/h wind` : `${num(R.psi)} psi on the way`);
    if (V.rock) { set('nRad', V.rock.quake > 0 ? V.rock.quake.toFixed(1) : 'none'); set('nRad2', V.rock.quake > 0 ? 'magnitude' : 'it never lands'); } else { set('nRad', st.dose >= 0.1 ? `${num(st.dose)} Gy` : st.dose < 1e-5 ? '0 mGy' : `${num(st.dose * 1000)} mGy`);
    set('nRad2', st.xrays >= 1 ? `${num(st.xrays)} X-rays` : st.falloutIn > 0 && V.t > 0 ? `fallout in ${Status.time(st.falloutIn)}` : 'nothing yet'); } set('radName', V.rock ? 'Earthquake' : 'Radiation');
    if (document.activeElement !== $('tIn')) $('tIn').value = clock(V.t);
    if (!V.scrubbing) $('scrub').value = V.t <= 0 ? 0 : Math.round(xAt(V.t) * 4000);
    set('play', V.playing ? 'Pause' : V.t === 0 ? (V.fut ? { torpedo: 'Fire', anti: 'Let go', rod: 'Drop', slug: 'Fire', moon: 'Let it fall' }[V.fut.type] : V.rock ? 'Let it fall' : 'Detonate') : V.t >= 14 * 86400 ? 'Again' : 'Play');
    const lk = $('lock'); lk.hidden = !(V.bg === 'camera' && V.sensor); if (!lk.hidden) { set('lock', locked() ? 'Locked' : 'Lock'); lk.setAttribute('aria-pressed', locked()); }
    if (!locked() && V.later) { const l = V.later; V.later = null; l.forEach((fn) => fn()); }
    if (V.t === 0 && V.lockBy === false) V.lockBy = null;
    const off = norm(R.az - lookAz()), half = Math.atan(tn[0]) / D;
    set('bearing', `${V.fut ? V.fut.label : V.rock ? size(V.rock.L) + ' ' + (S.rock.kind === 'ice' ? 'comet' : 'meteor') : S.W >= 1000 ? +(S.W / 1000).toFixed(2) + ' Mt' : +S.W.toFixed(1) + ' kt'}, ${V.moon ? 'overhead' : front() ? `${km(R.d)} behind you` : `${km(R.d)} ${compass(R.az)}`}${!front() && V.sensor && V.bg === 'camera' ? (V.north ? `\nYou face ${compass(lookAz())} ${Math.round(lookAz())}°` : '\nNo compass. Fix direction') : ''}`);
    if (!$('sheet').hidden && V.page === 'map') cone(tn);
    if (V.bg === 'camera' && V.sensor && F.dev > 14 && !locked() && !F.lock && F.n > 200 && !V.warned) { V.warned = true; toast('The compass is unsteady. Move the phone in a figure 8, away from metal and magnets, or use Map > Fix direction.', 9000); }
    const tr = $('turn'); tr.hidden = Math.abs(off) < half * 0.95;
    if (!tr.hidden) { set('turn', off < 0 ? `◀ Turn ${Math.round(-off)}° left` : `Turn ${Math.round(off)}° right ▶`); tr.style.cssText = off < 0 ? 'left:10px' : 'right:10px'; }
    const vis = inFrame(cam, tn), tags = $('tags'), list = S.labels ? vis.slice(0, 40) : [], w = stage.clientWidth, h = stage.clientHeight, pr = project(cam, tn, w, h);
    const used = []; tags.textContent = '';
    for (const b of list) {
      if (used.length >= 4) break;
      const p = pr([b.x, b.y, b.h * 0.8 - S.eye]); if (p[1] < 76 || p[1] > h - 20 || p[0] < 78 || p[0] > w - 78 || used.some((u) => Math.abs(u[0] - p[0]) < 155 && Math.abs(u[1] - p[1]) < 60)) continue;
      const s = Buildings.at(b, V.t, S.W); if (s.level === 0 && !s.burning) continue;
      const e = document.createElement('span'); e.textContent = s.text; e.dataset.l = s.level; e.style.cssText = `left:${p[0]}px;top:${p[1]}px`; tags.append(e); used.push(p);
    }
    if (!$('sheet').hidden && V.page === 'blds') buildingPage(vis);
    if (V.sensor && performance.now() - lastEvent > 2500) V.sensor = false;
  }
  function buildingPage(vis) {
    const sts = vis.map((b) => Buildings.at(b, V.t, S.W)), n = (f) => sts.filter(f).length;
    set('bldSum', vis.length ? `In this frame at ${clock(V.t)}: ${n((s) => s.level >= 4)} flattened, ${n((s) => s.level === 3)} gutted, ${n((s) => s.level === 1 || s.level === 2)} damaged, ${n((s) => s.level === 0)} standing.` : 'No known buildings in this direction.');
    const ul = $('bldList'); ul.textContent = '';
    for (const b of vis.slice(0, 14)) {
      const s = Buildings.at(b, V.t, S.W), li = document.createElement('li'), mk = (t, x) => { const e = document.createElement(t); e.textContent = x; li.append(e); };
      const fate = Buildings.at(b, b.arrive + 60, S.W);
      mk('b', b.name); mk('b', s.text); mk('small', `${Buildings.KINDS[b.kind][0]}, ${b.known ? '' : 'about '}${b.levels} floors${b.year ? `, built ${b.year}` : ''}, ${km(b.d)} away.${V.t < b.arrive ? ` At ${clock(b.arrive)}: ${fate.text.toLowerCase()}.` : ` Took ${num(b.psi)} psi.`}`); ul.append(li);
    }
  }
  function marks() {
    const x = (t) => xAt(t) * 100, box = $('marks'); box.textContent = '';
    const ev = [[P.tMax(S.W), 'Heat'], [R.arrive, 'Blast'], ...(R.fo.rate > 1e-3 ? [[R.fo.arrive, 'Fallout']] : []), ...(R.sea?.run > 1 ? [[R.sea.depth > 0 ? R.sea.arrive : R.sea.coastTime, 'Wave']] : []), ...(R.rocks?.size > 0.01 ? [[R.rocks.arrive, 'Rocks']] : [])].filter((e) => e[0] < 14 * 86400).sort((a, b) => a[0] - b[0]);
    const left = []; for (let i = ev.length - 1; i >= 0; i--) { const gap = i + 1 < ev.length ? x(ev[i + 1][0]) - x(ev[i][0]) : 99, before = i ? x(ev[i][0]) - x(ev[i - 1][0]) : 99; left[i] = i === 0 || before > 14 && (gap < 14 || left[i + 1] && gap < 27); } // labels on the side where there is room
    ev.forEach(([t, n], i) => { const s = document.createElement('span'); s.textContent = n; s.style.left = x(t) + '%'; if (left[i]) s.className = 'r'; box.append(s); });
  }

  /* ---------- controls ---------- */
  const toast = (m, ms = 5000) => { const e = $('toast'); e.textContent = m; e.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(() => (e.hidden = true), ms); };
  $('play').onclick = () => {
    if (V.playing) V.playing = false;
    else { if (V.t === 0 || V.t >= 14 * 86400) { V.t = -Math.max((front() ? Math.max(S.count, 5000) : S.count) / 1000, V.fly ? V.fly.fall : 0); if (V.t === 0) V.t = 1e-4; wasHit = false; if (front()) { behindMe(); $('toast').hidden = true; } else if (!V.sensor && Math.abs(norm(R.az - lookAz())) > 30) lookAtBomb(); } V.playing = true; try { audio ??= new AudioContext(); audio.resume(); } catch { /* none */ } }
    V.uiDirty = true;
  };
  const scrub = $('scrub');
  scrub.oninput = () => { V.playing = false; const v = +scrub.value; V.t = v === 0 ? 0 : tAt(v / 4000); V.uiDirty = true; };
  scrub.onpointerdown = () => (V.scrubbing = true); addEventListener('pointerup', () => (V.scrubbing = false));
  $('tIn').onfocus = (e) => { V.playing = false; e.target.select(); };
  $('tIn').onchange = (e) => { const t = parseTime(e.target.value); if (t !== null) V.t = clamp(t, 0, 14 * 86400); else toast('Write a time such as 250 ms, 3 s or 2 min.'); e.target.blur(); V.uiDirty = true; };
  $('tIn').onkeydown = (e) => { if (e.key === 'Enter') e.target.blur(); };

  const TITLES = { bomb: 'The bomb', map: 'Where', me: 'Where I am standing', blds: 'Buildings in frame', look: 'View' };
  function open(page) {
    V.page = page; $('sheet').hidden = false; $('sheet').scrollTop = 0; set('sheetTitle', TITLES[page]);
    document.querySelectorAll('[data-page]').forEach((e) => (e.hidden = e.dataset.page !== page));
    if (page === 'map') { initMap(); map.invalidateSize(); fit(); } sync(); V.uiDirty = true;
  }
  const shut = () => { $('sheet').hidden = true; };
  document.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => open(b.dataset.tab)));
  $('close').onclick = shut; $('bearing').onclick = () => open(front() ? 'bomb' : 'map'); addEventListener('keydown', (e) => { if (e.key === 'Escape') shut(); });
  const lookAtBomb = () => { V.az = R.az; V.el = 7; V.follow = true; };
  $('lock').onclick = () => { V.lockBy = !locked(); V.told = false; V.uiDirty = true; toast(V.lockBy ? 'Locked. Nothing recalibrates until you unlock.' : 'Unlocked. The compass corrects the direction again.', 3500); };
  $('turn').onclick = () => { if (V.sensor && V.bg === 'camera') toast('Turn the phone that way.'); else lookAtBomb(); };

  // Yield slider: 0.02 kt to 50 Mt, logarithmic
  const Y0 = Math.log10(0.02), Y1 = Math.log10(50000);
  const yieldText = (w) => (w >= 1000 ? `${+(w / 1000).toPrecision(3)} megatons` : w < 1 ? `${Math.round(w * 1000)} tons` : `${+w.toPrecision(3)} kilotons`);
  const PRE = [['Davy Crockett, 20 t', 0.02, 0], ['Hiroshima, 15 kt', 15, 580], ['Nagasaki, 21 kt', 21, 500], ['Modern warhead, 100 kt', 100, 1000], ['Minuteman, 300 kt', 300, 1500], ['1 megaton', 1000, 2400], ['Castle Bravo, 15 Mt', 15000, 0], ['Tsar Bomba, 50 Mt', 50000, 4000]];
  for (const [n, w, h] of PRE) { const b = document.createElement('button'); b.type = 'button'; b.textContent = n; b.onclick = () => { S.W = w; S.hob = h; change(); solve(); sync(); }; $('presets').append(b); }
  const bind = (id, fn) => ($(id).oninput = (e) => { fn(+e.target.value); solve(); sync(id); });
  bind('yield', (v) => { const w = Math.pow(10, Y0 + (v / 1000) * (Y1 - Y0)); S.W = +w.toPrecision(2); });
  bind('selfD', (v) => { S.selfD = Math.round(500 * Math.pow(80, v / 1000) / 100) * 100; }); bind('hob', (v) => (S.hob = v)); bind('eye', (v) => (S.eye = v)); bind('vis', (v) => (S.vis = v)); bind('wind', (v) => (S.wind = v)); bind('from', (v) => (S.from = v));
  bind('fov', (v) => (S.fov = v)); bind('lag', (v) => (S.lag = v)); bind('yaw', (v) => { if (!(V.sensor && V.bg === 'camera')) V.az += v - S.yaw; S.yaw = v; F.lock = true; hist.length = 0; aim(); }); bind('pit', (v) => { if (!(V.sensor && V.bg === 'camera')) V.el += v - S.pit; S.pit = v; });
  const ROCKS = [['Shooting star, 1 m', 1, 25, 40, 'stone'], ['Chelyabinsk 2013', 19, 19, 18, 'stone'], ['Tunguska 1908', 60, 15, 35, 'stone'], ['Arizona crater', 50, 13, 80, 'iron'], ['City killer, 90 m', 90, 17, 45, 'stone'], ['Size of Apophis', 340, 13, 45, 'stone'], ['Comet, 1 km', 1000, 50, 45, 'ice'], ['Dinosaur killer', 12000, 20, 60, 'stone']];
  for (const [n, L, v, el, kind] of ROCKS) { const b = document.createElement('button'); b.type = 'button'; b.textContent = n; b.onclick = () => { Object.assign(S.rock, { L, v, el, kind }); rewind(); }; $('rocks').append(b); }
  for (const [k, w] of Object.entries(Future.LIST)) { const b = document.createElement('button'); b.type = 'button'; b.textContent = w.name; b.dataset.fut = k; b.onclick = () => { S.fut.type = k; rewind(); }; $('futs').append(b); }
  const log = (a, b) => ({ to: (v) => +(a * Math.pow(b / a, v / 1000)).toPrecision(2), from: (x) => Math.log(x / a) / Math.log(b / a) * 1000 }), FUT = {
    load: { ...log(1, 1500), out: (x) => Future.mass(x / 1000) }, tH: { out: (x) => (x ? `${x} m` : 'on the ground') }, gram: { ...log(0.001, 10000), out: (x) => Future.mass(x / 1000) }, aH: { out: (x) => (x ? `${x} m` : 'on the ground') },
    rods: { out: (x) => `${x}` }, rodL: { out: (x) => `${x} m` }, rodV: { out: (x) => `${x} km/s` }, kg: { ...log(0.001, 1000), out: (x) => Future.mass(x) }, c: { ...log(0.1, 99), out: (x) => `${x}% of light speed` }, sEl: { out: (x) => `${x}°` } };
  for (const [k, o] of Object.entries(FUT)) $('f_' + k).oninput = (e) => { S.fut[k] = o.to ? o.to(+e.target.value) : +e.target.value; solve(); sync('f_' + k); };
  document.querySelectorAll('[data-near]').forEach((b) => (b.onclick = () => { const d = +b.dataset.near; if (front()) S.selfD = Math.max(d, 200); else S.gz = move(S.me, lookAz(), d); ground(); rewind(); toast(front() ? `${km(S.selfD)} behind you.` : `${km(d)} away, in the direction you are facing.`, 3000); }));
  function rewind() { V.t = 0; V.playing = false; V.uiDirty = true; solve(); sync(); }
  bind('rL', (v) => { S.rock.L = +Math.pow(15000, v / 1000).toPrecision(2); }); bind('rV', (v) => (S.rock.v = v)); bind('rFrom', (v) => (S.rock.from = v)); bind('rEl', (v) => (S.rock.el = v));
  document.querySelectorAll('[data-mat]').forEach((b) => (b.onclick = () => { S.rock.kind = b.dataset.mat; rewind(); }));
  document.querySelectorAll('[data-kind]').forEach((b) => (b.onclick = () => { if (b.dataset.kind === S.kind) return; if (S.kind === 'nuke') S.nuke = { W: S.W, hob: S.hob }; S.kind = b.dataset.kind; if (S.kind === 'nuke') Object.assign(S, S.nuke || { W: 300, hob: 800 }); rewind(); }));
  $('rHead').onclick = () => { S.rock.from = Math.round(((R.az + 180) % 360) / 5) * 5 % 360; rewind(); toast('It comes from behind you, passes over your head and goes down in front of you.'); };
  $('rMe').onclick = () => { S.gz = { ...S.me }; ground(); rewind(); toast('Bold.'); };
  $('classic').onclick = () => { S.hob = Math.round((62 * Math.pow(S.W, 0.4)) / 20) * 20; solve(); sync(); };
  document.querySelectorAll('[data-eye]').forEach((b) => (b.onclick = () => { S.eyeMode = b.dataset.eye; save(); sync(); }));
  $('count').onchange = (e) => { S.count = clamp(+e.target.value || 0, 0, 600000); save(); };
  $('labels').onchange = (e) => { S.labels = e.target.checked; save(); V.uiDirty = true; }; $('snd').onchange = (e) => { S.snd = e.target.checked; save(); };
  for (const [k, p] of Object.entries(Status.PLACES)) { const b = document.createElement('button'); b.type = 'button'; b.textContent = p.name; b.dataset.k = k; b.onclick = () => { S.place = k; solve(); sync(); }; $('places').append(b); }
  document.querySelectorAll('[data-world]').forEach((b) => (b.onclick = () => { S.world = +b.dataset.world; save(); sync(); }));
  document.querySelectorAll('[data-roto]').forEach((b) => (b.onclick = () => { S.roto = +b.dataset.roto; save(); sync(); }));
  document.querySelectorAll('[data-bg]').forEach((b) => (b.onclick = () => (b.dataset.bg === 'camera' ? startCamera(false) : b.dataset.bg === 'selfie' ? startCamera(true) : b.dataset.bg === 'photo' ? $('photo').click() : setBg('demo'))));

  const EFFECTS = () => effects0().filter((e) => e && !(V.rock && /radiation/.test(e[0]))).concat(V.rock?.crater ? [['Crater', '#7a4a21', V.rock.crater / 2]] : []);
  const effects0 = () => {
    const sl = (d) => Math.hypot(d, S.hob), lim = P.burnLimits(S.W);
    return [['Fireball', '#ff5a1f', Math.sqrt(Math.max(0, P.fireballMax(S.W, S.hob) ** 2 - S.hob ** 2))],
      ['Everything flattened, 20 psi', '#0b0b0b', P.reach((d) => P.overpressure(S.W, d, S.hob), 20)], ['Most buildings collapse, 5 psi', '#6b625a', P.reach((d) => P.overpressure(S.W, d, S.hob), 5)],
      ['Third-degree burns', '#c91a14', P.reach((d) => P.heatTotal(S.W, sl(d), S.hob, S.vis), lim[2])], ['Lethal radiation, 5 Gy', '#1f9d55', P.reach((d) => P.promptDose(S.W, sl(d)), 5)],
      ['Windows break, 1 psi', '#c79a00', P.reach((d) => P.overpressure(S.W, d, S.hob), 1)]];
  };
  function sync(skip) {
    const val = { selfD: Math.round(Math.log(S.selfD / 500) / Math.log(80) * 1000), yield: Math.round(((Math.log10(S.W) - Y0) / (Y1 - Y0)) * 1000), hob: S.hob, eye: S.eye, vis: S.vis, wind: S.wind, from: S.from, fov: S.fov, lag: S.lag, yaw: S.yaw, pit: S.pit, count: S.count };
    for (const k in val) if (k !== skip) $(k).value = val[k];
    $('labels').checked = S.labels; $('full').checked = S.full; $('mic').checked = S.mic; $('words').checked = S.words; layout(); $('snd').checked = S.snd;
    set('yieldOut', yieldText(S.W)); set('selfDOut', km(S.selfD)); set('hobOut', S.hob ? `${S.hob} m` : 'on the ground');
    document.querySelectorAll('[data-for]').forEach((e) => (e.hidden = e.dataset.for !== S.kind)); document.querySelectorAll('[data-kind]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.kind === S.kind)); document.querySelectorAll('[data-mat]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.mat === S.rock.kind));
    const k = V.fut ? null : V.rock;
    if (V.fut) { document.querySelectorAll('[data-part]').forEach((e) => (e.hidden = e.dataset.part !== V.fut.type)); document.querySelectorAll('[data-fut]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.fut === V.fut.type)); $('nearBox').hidden = V.moon; set('futNote', V.fut.note);
      for (const [n, o] of Object.entries(FUT)) { if (skip !== 'f_' + n) $('f_' + n).value = o.from ? o.from(S.fut[n]) : S.fut[n]; set('o_' + n, o.out(S.fut[n])); } }
    document.querySelector('[data-tab=bomb]').textContent = V.fut ? 'Sci-fi' : k ? 'Meteor' : 'Bomb'; set('setGz', k ? 'Tap places the hit' : 'Tap places the bomb'); if (!$('sheet').hidden && V.page === 'bomb') set('sheetTitle', V.fut ? 'Science fiction' : k ? 'The meteor' : 'The bomb');
    if (k) { const q = S.rock; for (const [id, x] of [['rL', Math.log(q.L) / Math.log(15000) * 1000], ['rV', q.v], ['rFrom', q.from], ['rEl', q.el]]) if (id !== skip) $(id).value = x;
      set('rLOut', size(q.L)); set('rVOut', `${q.v} km/s`); set('rFromOut', `${q.from}° ${compass(q.from)}`); set('rElOut', `${q.el}°${q.el > 80 ? ', straight down' : q.el < 15 ? ', grazing' : ''}`); $('rHead').hidden = $('rMe').hidden = false; $('rMe').hidden = front();
      set('rockNote', `${force(k.E0 / 4.184e12)}, about ${(+(k.E0 / 4.184e12 / 15).toPrecision(2)).toLocaleString('en')} Hiroshimas. ${k.burst ? `It breaks up ${size(k.zStar)} up and bursts ${size(k.hob)} above the ground. No crater.` : `${k.broke ? 'It breaks up on the way but still hits' : 'It stays in one piece and hits'} at ${+(k.vEnd / 1000).toPrecision(2)} km/s.${k.crater ? ` Crater ${size(k.crater)} wide, earthquake of magnitude ${k.quake.toFixed(1)}.` : ''}`} Rough estimate.`); }
    set('hobNote', P.isGround(S.W, S.hob) ? 'The fireball touches the ground. It sucks up soil, which makes a thick stem and comes down as radioactive fallout.'
      : P.cloud(S.W, 60, S.hob).joins ? 'The fireball stays clear of the ground, so there is almost no local fallout. The dust stem rises late and then joins the cloud.'
      : 'This burst is so high that the dust never reaches the cloud. You get a floating cloud with a thin ribbon of dust under it. For the classic mushroom, lower it.');
    $('classic').hidden = !!V.rock || !!V.fut || P.cloud(S.W, 60, S.hob).joins;
    document.querySelectorAll('[data-eye]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.eye === S.eyeMode));
    set('eyeOut', `${S.eye} m`); set('visOut', `${S.vis} km`); set('windOut', `${S.wind} km/h`); set('fromOut', `${S.from}° ${compass(S.from)}`);
    set('fovOut', `${S.fov}°`); set('lagOut', `${S.lag} ms`); set('yawOut', `${S.yaw.toFixed(1)}°`); set('pitOut', `${S.pit.toFixed(1)}°`);
    document.querySelectorAll('#places button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.k === S.place));
    document.querySelectorAll('[data-world]').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.world === S.world));
    document.querySelectorAll('[data-roto]').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.roto === S.roto));
    document.querySelectorAll('[data-bg]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.bg === (front() ? 'selfie' : V.bg)));
    const tb = $('ranges').tBodies[0]; tb.textContent = '';
    for (const [n, c, d] of EFFECTS()) { const r = tb.insertRow(), a = r.insertCell(), i = document.createElement('i'); i.style.background = c; a.append(i, n); r.insertCell().textContent = d ? km(d) : 'not on the ground'; }
    { const g = groundText(); $('landNote').hidden = !g; set('landNote', g); $('beach').hidden = !(R.sea?.run > 1 && R.sea.shore != null && R.sea.coast > 400) || front(); }
    const best = Object.entries(Status.PLACES).map(([k, p]) => { const s = Status.solve({ ...R, place: k }), a = Status.at(s, 14 * 86400); return `${p.name}: ${a.level === 4 ? `dead at ${clock(s.deathBy[1])}` : a.level === 3 ? 'alive in bad shape' : a.level === 2 ? 'injured' : 'fine'}`; });
    set('future', `Two weeks later. ${best.join('. ')}.`);
  }

  /* ---------- phone check: a short text a person can copy and send ---------- */
  const inApp = /; wv\)|FBAN|FBAV|Instagram|Line\/|MicroMessenger/.test(navigator.userAgent);
  async function phoneCheck() {
    const perm = async (n) => { try { return (await navigator.permissions.query({ name: n })).state; } catch { return 'unknown'; } };
    let g = gpuErr ? `failed: ${gpuErr.slice(0, 300)}` : gpu ? 'ok' : 'WebGL2 is missing';
    try { const x = document.createElement('canvas').getContext('webgl'), d = x.getExtension('WEBGL_debug_renderer_info'); g += `, ${x.getParameter(d ? d.UNMASKED_RENDERER_WEBGL : x.RENDERER)}`; } catch { /* no name */ }
    const lines = ['Nuclear Eye phone check, version 31', navigator.userAgent, `Inside another app: ${inApp ? 'yes' : 'no'}. Secure address: ${isSecureContext ? 'yes' : 'no'}`,
      `Camera: ${V.bg === 'camera' ? `running, ${video.videoWidth}x${video.videoHeight}` : 'off'}, permission ${await perm('camera')}${V.camErr ? `, last error ${V.camErr}` : ''}`,
      `Compass: ${V.sensor ? `working, facing ${Math.round(lookAz())}°` : 'no signal'}${V.absolute ? ', knows north' : ', no north signal'}${F.off !== null ? `, both signals, unsteady by ${Math.round(F.dev)}°` : ''}${locked() ? ', locked' : ''}, picture delay ${Math.round(performance.now() - pictureTime())} ms${S.yaw ? `, moved by hand ${Math.round(S.yaw)}°` : ''}, permission ${V.motionState || 'not asked'}`,
      `Location: permission ${await perm('geolocation')}`, `3D cloud: ${g}${V.lost ? ', graphics were reset' : ''}, ${gpu ? `${gpu.plates.made} plates, ${Math.round(gpu.plates.px / 1000)}k in ${gpu.plates.parts} parts, ` : ''}speed ${Math.round(1 / Math.max(V.dtAvg || 1, 0.001))} pictures a second, ${(V.js || 0).toFixed(1)} ms each${V.meter?.n ? `. Last explosion: ${(V.meter.n / V.meter.s).toFixed(1)} pictures a second, longest wait ${Math.round(V.meter.worst * 1000)} ms` : ''}`,
      `Roto: ${Sky.state}${Sky.view ? `, ${Math.round(Sky.ms)} ms, ${Sky.cv.width} px, ${Sky.keys.length} directions pinned` : ''}${Sky.err ? `, ${Sky.err}` : ''}`,
      ...(Seg.state === 'off' ? [] : [`Selfie: ${Seg.state}, ${Math.round(Seg.ms)} ms${Seg.err ? `, ${Seg.err}` : ''}`]),
      `Night: ${lateNow() ? 'yes' : 'no'}${Night.dark ? `, dark, ${Night.n} pictures laid over each other` : ''}, brightness ${Night.med ?? '?'}, sky from the ${Sky.from || 'nothing yet'}, lens ${Night.lens || 'left alone'}`,
      `Holding on to the picture: ${V.held ? `${Eye.on ? 'yes' : 'searching'}, match ${Math.round(Eye.score * 100)}%, ${Eye.keys.length} places, ${Eye.ms.toFixed(1)} ms, ${Eye.mode}${Eye.wait ? `, answer after ${Math.round(Eye.wait)} ms` : ''}, started over ${Eye.resets} times` : 'off (starts with the explosion)'}`,
      `Recording: ${Film.able() ? `possible, ${['video/mp4', 'video/webm'].filter((t) => MediaRecorder.isTypeSupported(t)).join(' and ')}${Film.type ? `, last one ${Film.type}, microphone ${Film.mic}, ${Film.info || 'not finished'}` : ''}` : 'not possible'}${Film.err ? `, ${Film.err}` : ''}`,
      `Test space: ${cityErr ? `failed: ${cityErr.slice(0, 300)}` : city ? `${city.state}, ${city.list.length} buildings, ${city.trees} trees${city.err ? `, ${city.err}` : ''}` : 'flat drawing only'}`,
      `Ground: ${V.line ? `${V.line.length} heights, ${V.line[0].w ? 'water' : 'land'} at the bomb` : 'no heights'}${V.lineErr ? `, ${V.lineErr}` : ''}`,
      `Shadows: ${Sha.state}${Sha.view ? `, ${Math.round(Sha.ms)} ms` : ''}${Sha.err ? `, ${Sha.err}` : ''}`,
      `Burning: ${burnErr ? `failed: ${burnErr.slice(0, 200)}` : burn ? `ok, ${$('burn').width} px` : 'missing'}`,
      `Errors: ${V.errs.slice(-3).join(' | ') || 'none'}`];
    $('checkOut').textContent = lines.join('\n'); $('checkOut').hidden = $('checkCopy').hidden = false;
  }
  $('check').onclick = phoneCheck;
  $('checkCopy').onclick = async (e) => { try { await navigator.clipboard.writeText($('checkOut').textContent); e.target.textContent = 'Copied'; } catch { e.target.textContent = 'Select the text and copy it'; } };
  $('gl').addEventListener('webglcontextlost', (e) => { e.preventDefault(); V.lost = true; });
  $('gl').addEventListener('webglcontextrestored', () => { try { gpu = Render.create($('gl')); } catch (e) { gpu = null; gpuErr = String(e); } });

  /* ---------- camera, photo, sensors ---------- */
  function setBg(bg) {
    if (bg !== 'camera' && video.srcObject) { video.srcObject.getTracks().forEach((t) => t.stop()); video.srcObject = null; }
    skyReset(); V.bg = bg; V.dirty = true; $('selfDist').hidden = !front(); document.querySelectorAll('[data-tab=map],[data-tab=blds]').forEach((b) => (b.hidden = front())); set('camBtn', bg === 'camera' ? 'Stop' : 'Camera'); set('selfBtn', front() ? 'Flip' : 'Selfie'); if (bg !== 'camera') { V.self = false; stage.classList.remove('mirror'); } layout();
    if (bg !== 'demo' && V.sampleOn) { V.sampleOn = false; V.list = []; } if (bg === 'demo') demoCity();
    if (bg === 'camera' && S.eye === 24) S.eye = 2; // 24 m is only the sample city's rooftop
    V.dirty = true; sync();
  }
  async function startCamera(self = false) {
    // iPhone only allows the motion question straight from a tap, so it goes first
    let motion = Promise.resolve('granted');
    try { if (window.DeviceOrientationEvent?.requestPermission) motion = DeviceOrientationEvent.requestPermission(true); } catch (e) { motion = Promise.reject(e); }
    motion = motion.catch(() => 'denied');
    if (window.claude?.use) try { const pm = await Promise.race([claude.use('permissions'), new Promise((r) => setTimeout(r, 3000, null))]); await pm?.request(['camera', 'motion']); } catch { /* the calls below report it */ }
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('none');
      await Promise.race([motion, new Promise((r) => setTimeout(r, 15000))]); // one question at a time
      let s; if (video.srcObject) video.srcObject.getTracks().forEach((t) => t.stop()); // most phones open one camera at a time
      try { s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: self ? 'user' : 'environment', width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30, max: 30 } } }); }
      catch (e) { // some phones refuse the size or the lens: ask again for any camera
        if (e.name === 'NotAllowedError' || e.name === 'NotFoundError') throw e;
        s = await navigator.mediaDevices.getUserMedia({ audio: false, video: true });
      }
      video.srcObject?.getTracks().forEach((t) => { if (!s.getTracks().includes(t)) t.stop(); });
      V.self = self; Me.view = null; Me.phase = 0; stage.classList.toggle('mirror', self); if (self) { Seg.start(); if (V.t !== 0) { V.t = 0; V.playing = false; } }
      video.srcObject = s; await video.play().catch(() => {}); north = null; V.basis = null; V.sensor = false; V.warned = false; V.told = false; V.lockBy = null; S.yaw = 0; hist.length = 0; fuseReset(); pictureClock(); setBg('camera'); shut();
    } catch (e) {
      V.camErr = `${e.name}: ${e.message}`;
      toast(window.claude?.use ? 'The camera is not available here. Open this page in Safari or Chrome on your phone and allow the camera, or load a photo in View.'
        : inApp ? 'This page is open inside another app, which blocks the camera. Open the link in Chrome itself.'
        : e.name === 'NotAllowedError' ? 'The camera is blocked. In Chrome, tap the icon left of the address, then Permissions, and allow Camera. Also check that Android allows Chrome to use the camera.'
        : e.name === 'NotFoundError' ? 'No camera found on this device. Load a photo in View instead.'
        : e.name === 'NotReadableError' ? 'Another app is using the camera. Close it and press Start camera again.'
        : `The camera did not start (${e.name}). Run the phone check in View and send the result.`, 14000); return;
    }
    addEventListener('deviceorientationabsolute', onOrient); addEventListener('deviceorientation', onOrient);
    const m = await motion; V.motionState = m; lastEvent = 0;
    setTimeout(() => toast(V.self ? 'Press Detonate, make your face and hold it. The bomb goes off behind you after 5 seconds.' : lastEvent ? (V.north ? 'Top left shows where the app thinks you are facing. If it is wrong, use Map > Fix direction.' : 'This phone gives no compass. Use Map > Fix direction to set it.') : m === 'granted' ? 'No motion sensor here. Drag to aim the explosion.' : 'Motion access was refused. Drag to aim the explosion.', 6000), 1500);
    if (!V.manual) locate(true); // unless the person placed themselves by hand
  }
  $('selfBtn').onclick = () => startCamera(!front());
  $('printBack').onclick = () => { $('print').hidden = true; $('printVid').pause(); };
  const picture = async () => new File([Film.blob], `nuclear-eye.${Film.ext}`, { type: Film.blob.type });
  const keep = (f) => { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); };
  $('printSave').onclick = async () => { keep(await picture()); toast('Saved to your downloads.', 3000); };
  $('printShare').hidden = !navigator.canShare;
  $('printShare').onclick = async () => { const f = await picture(); try { if (!navigator.canShare({ files: [f] })) throw new Error('type'); await navigator.share({ files: [f] }); } catch (e) { if (e.name !== 'AbortError') { keep(f); toast('This phone cannot share it from here, so it was saved to your downloads.', 6000); } } };
  $('rec').onclick = () => (Film.on ? filmStop() : filmStart());
  for (const k of ['full', 'mic', 'words']) $(k).onchange = (e) => { S[k] = e.target.checked; save(); layout(); };
  $('camBtn').onclick = () => (V.bg === 'camera' ? setBg('demo') : startCamera());
  $('photo').onchange = async (e) => { const f = e.target.files[0]; if (!f) return; try { V.photo = await createImageBitmap(f); setBg('photo'); lookAtBomb(); shut(); toast('Drag the picture to place the explosion. Set the lens width in View if the size looks wrong.', 8000); } catch { toast('This picture could not be opened. Try a JPEG or PNG.'); } e.target.value = ''; };
  let drag = null;
  stage.onpointerdown = (e) => { if (e.target.closest('button')) return; drag = [e.clientX, e.clientY]; stage.setPointerCapture(e.pointerId); };
  stage.onpointermove = (e) => {
    if (!drag) return; const k = (2 * Math.atan(lens()[0])) / D / stage.clientWidth, dx = (e.clientX - drag[0]) * k, dy = (e.clientY - drag[1]) * k; drag = [e.clientX, e.clientY];
    if (V.sensor && V.bg === 'camera') { if (locked()) { if (!V.told) { V.told = true; toast('Position is locked. Tap Locked to move the explosion.'); } return; } S.yaw = norm(S.yaw - dx); F.lock = true; hist.length = 0; aim(); } else { V.follow = false; V.az = (V.az - dx + 360) % 360; V.el = clamp(V.el + dy, -40, 70); } V.uiDirty = true;
  };
  stage.onpointerup = stage.onpointercancel = () => { if (drag) { drag = null; save(); } };

  /* ---------- map and place search ---------- */
  let map, layers, tiles;
  const TOWNS = [['Tel Aviv', 32.0853, 34.7818], ['Jaffa', 32.0535, 34.7525], ['Herzliya', 32.1663, 34.8436], ['Bat Yam', 32.0171, 34.7454], ['Petah Tikva', 32.0871, 34.8875], ['Rishon LeZion', 31.973, 34.7925], ['Netanya', 32.3215, 34.8532], ['Jerusalem', 31.7683, 35.2137], ['Haifa', 32.794, 34.9896], ['Ashdod', 31.8014, 34.6435], ['Beersheba', 31.2518, 34.7913]];
  function initMap() {
    if (map) return;
    map = L.map('map', { zoomControl: true }).setView([S.me.lat, S.me.lon], 11);
    tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
    let ok = false; tiles.on('tileload', () => { ok = true; });
    tiles.on('tileerror', () => { if (ok || V.noTiles) return; V.noTiles = true; set('mapNote', 'Map pictures are blocked on this page, so you see a plain chart. Paste coordinates or a full Google Maps link to set an exact place.'); for (const [n, a, b] of TOWNS) L.marker([a, b], { interactive: false, icon: L.divIcon({ className: 'town', html: n, iconSize: null }) }).addTo(map); });
    layers = L.layerGroup().addTo(map);
    map.on('click', (e) => { if (V.tap === 'mark') { markPicked(e.latlng); return; } if (V.tap === 'me') V.manual = true; S[V.tap] = { lat: e.latlng.lat, lon: ((e.latlng.lng + 540) % 360) - 180 }; if (V.tap === 'me') moved(); else ground(); solve(); sync(); });
    drawMap();
  }
  function drawMap() {
    if (!map) return; layers.clearLayers();
    const g = [S.gz.lat, S.gz.lon];
    for (const [, c, d] of EFFECTS().sort((a, b) => b[2] - a[2])) if (d) L.circle(g, { radius: d, color: c, weight: 2, fillOpacity: 0.07, interactive: false }).addTo(layers);
    for (const f of P.falloutContours(S.W, S.hob, S.wind)) if (f.rate >= 5 && f.rate < 1500) {
      const pts = []; for (let i = 0; i < 48; i++) { const a = (i / 48) * 2 * Math.PI, x = f.len / 2 * (1 + Math.cos(a)), y = (f.wid / 2) * Math.sin(a); const p = move(move(S.gz, S.from + 180, x), S.from + 270, y); pts.push([p.lat, p.lon]); }
      L.polygon(pts, { color: '#1f9d55', weight: 1, fillOpacity: 0.1, interactive: false }).addTo(layers);
    }
    const pin = (k, t) => L.marker([S[k].lat, S[k].lon], { draggable: true, icon: L.divIcon({ className: '', html: `<div class="pin ${k}" style="width:34px;height:34px">${t}</div>`, iconSize: [34, 34], iconAnchor: [17, 17] }) }).on('dragend', (e) => { const p = e.target.getLatLng(); S[k] = { lat: p.lat, lon: p.lng }; if (k === 'me') V.manual = true, moved(); else ground(); solve(); sync(); }).addTo(layers);
    pin('gz', 'B'); pin('me', 'Me');
  }
  const fit = () => map.fitBounds(L.latLngBounds([[S.gz.lat, S.gz.lon], [S.me.lat, S.me.lon]]).pad(0.6), { maxZoom: 14, animate: false });
  const tap = (k) => { V.tap = k; $('setGz').setAttribute('aria-pressed', k === 'gz'); $('setMe').setAttribute('aria-pressed', k === 'me'); };
  $('setGz').onclick = () => tap('gz'); $('setMe').onclick = () => tap('me');
  function coords(s) { // plain coordinates or a full Google Maps link
    const m = /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/.exec(s) || /[?&](?:q|ll|query|destination)=(-?\d+\.\d+)(?:,|%2C)\s*(-?\d+\.\d+)/i.exec(s) || /@(-?\d+\.\d+),(-?\d+\.\d+)/.exec(s) || /^\s*\(?(-?\d+(?:\.\d+)?)[,\s]+(-?\d+(?:\.\d+)?)\)?\s*$/.exec(s);
    return m && Math.abs(+m[1]) <= 85 && Math.abs(+m[2]) <= 180 ? { lat: +m[1], lon: +m[2] } : null;
  }
  $('find').onsubmit = async (e) => {
    e.preventDefault(); const s = $('q').value.trim(); if (!s) return;
    let p = coords(s);
    if (!p && /goo\.gl/.test(s)) { set('mapNote', 'Short Google links hide the position. Open the link, then copy the coordinates or the full address-bar link.'); return; }
    if (!p) {
      const town = TOWNS.find((t) => t[0].toLowerCase() === s.toLowerCase()); if (town) p = { lat: town[1], lon: town[2] };
      else try { const r = await (await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(s)}`)).json(); if (!r.length) { set('mapNote', `No place found for "${s}".`); return; } p = { lat: +r[0].lat, lon: +r[0].lon }; } catch { set('mapNote', 'Address search is not available on this page. Paste coordinates or a full Google Maps link.'); return; }
    }
    if (V.tap === 'mark') { markPicked({ lat: p.lat, lng: p.lon }); return; }
    if (V.tap === 'me') V.manual = true;
    S[V.tap] = p; if (V.tap === 'me') moved(); else ground(); solve(); sync(); fit(); set('mapNote', V.tap === 'gz' ? 'Bomb placed.' : 'Your position is set.');
  };
  function locate(quiet) {
    if (!navigator.geolocation) { if (!quiet) set('mapNote', 'GPS is not available here. Place yourself on the map.'); return; }
    navigator.geolocation.getCurrentPosition((g) => settle(() => { S.me = { lat: g.coords.latitude, lon: g.coords.longitude }; V.placed = true; V.manual = false; moved(); solve(); sync(); if (map) fit(); toast(`GPS found you, accurate to ${Math.round(g.coords.accuracy)} m.`); }),
      () => { const m = 'GPS is not available here. Place yourself on the map, or paste your coordinates.'; set('mapNote', m); if (quiet) toast(m, 7000); }, { enableHighAccuracy: true, timeout: 12000 });
  }
  /* ---------- fixing the direction: point at something whose place is known ---------- */
  let fixAz = null;
  const needCam = () => { if (V.bg === 'camera' && V.sensor) return true; set('mapNote', 'Start the camera first, then fix the direction.'); return false; };
  $('fixMark').onclick = () => { if (!needCam()) return; V.tap = 'mark'; $('setGz').setAttribute('aria-pressed', false); $('setMe').setAttribute('aria-pressed', false); set('mapNote', 'Tap something on the map that you can see from here: a tower, a junction, the end of the street. Farther is better.'); };
  $('fixSun').onclick = () => { if (!needCam()) return; sun = sunPos(); if (sun.el < 3) { set('mapNote', 'The sun is down. Use a landmark.'); return; } startFix((Math.atan2(sun.dir[0], sun.dir[1]) / D + 360) % 360, 'Put the cross on the sun, left to right. Look at the screen, not at the sun.'); };
  function markPicked(p) {
    const [e, n] = offset(S.me, { lat: p.lat, lon: p.lng }), d = Math.hypot(e, n); if (d < 60) { set('mapNote', 'That is too close to you for a good fix. Pick something farther away.'); return; }
    tap('gz'); startFix((Math.atan2(e, n) / D + 360) % 360, `Put the cross on the place you tapped, ${km(d)} away.`);
  }
  function startFix(az, text) { fixAz = az; shut(); set('fixText', text); $('fix').hidden = false; }
  $('fixOk').onclick = () => { S.yaw = norm(S.yaw + norm(fixAz - lookAz())); F.lock = true; V.north = true; hist.length = 0; aim(); $('fix').hidden = true; V.uiDirty = true; sync(); toast('Direction fixed. It holds until you leave the app.'); };
  $('fixNo').onclick = () => { $('fix').hidden = true; };
  let coneL;
  function cone(tn) { // on the map: what the camera sees now
    if (!map) return; const on = V.bg === 'camera' && V.sensor; if (!on) { coneL?.remove(); coneL = null; return; }
    const az = lookAz(), h = Math.atan(tn[0]) / D, far = clamp(R.d * 0.6, 300, 8000), pts = [[S.me.lat, S.me.lon]];
    for (let i = -4; i <= 4; i++) { const p = move(S.me, az + (h * i) / 4, far); pts.push([p.lat, p.lon]); }
    if (coneL) coneL.setLatLngs(pts); else coneL = L.polygon(pts, { color: '#0b0b0b', weight: 2, fillColor: '#ffd400', fillOpacity: 0.45, interactive: false }).addTo(map);
  }

  $('gps').onclick = () => locate(false);
  $('ahead').onclick = () => { S.gz = move(S.me, lookAz(), clamp(R.d, 500, 60000)); ground(); solve(); sync(); fit(); };

  /* ---------- live data: ground height, weather, buildings ---------- */
  function moved() { V.placed = true; ground(); if (V.bg !== 'demo') loadBuildings(true); }
  const settle = (fn) => { if (V.bg === 'camera' && locked()) (V.later ??= []).push(fn); else fn(); };
  let gJob = 0;
  async function ground() {
    const j = ++gJob; V.altMe = V.altGz = 0;
    try { const r = await (await fetch(`https://api.open-meteo.com/v1/elevation?latitude=${S.me.lat.toFixed(4)},${S.gz.lat.toFixed(4)}&longitude=${S.me.lon.toFixed(4)},${S.gz.lon.toFixed(4)}`)).json(); if (j === gJob && r.elevation?.length === 2) settle(() => { [V.altMe, V.altGz] = r.elevation.map((x) => +x || 0); change(); }); } catch { /* flat ground */ }
  }
  $('weather').onclick = async (e) => {
    e.target.textContent = 'Loading weather';
    try {
      const r = await (await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${S.gz.lat.toFixed(2)}&longitude=${S.gz.lon.toFixed(2)}&hourly=wind_speed_500hPa,wind_direction_500hPa,visibility&forecast_days=1&timezone=UTC`)).json(), h = new Date().getUTCHours();
      S.wind = clamp(Math.round(r.hourly.wind_speed_500hPa[h]), 3, 120); S.from = (Math.round(r.hourly.wind_direction_500hPa[h] / 5) * 5) % 360; if (r.hourly.visibility?.[h]) S.vis = clamp(Math.round(r.hourly.visibility[h] / 1000), 2, 60);
      solve(); sync(); e.target.textContent = 'Live weather loaded';
    } catch { e.target.textContent = 'Live weather is not available on this page'; }
  };
  function demoCity() { V.sampleOn = true; if (city) { city.from = ''; cityAt = performance.now() + 400; } const [e, n] = offset(S.me, S.gz); V.list = Buildings.sample((Math.atan2(e, n) / D + 360) % 360); set('bldNote', 'This is an invented sample city. Real buildings load by themselves when the camera is on, or with the button above.'); }
  async function loadBuildings(quiet) {
    const key = S.me.lat.toFixed(3) + S.me.lon.toFixed(3); if (quiet && V.listFor === key) return;
    set('bldNote', 'Loading buildings.');
    try { const l = await Buildings.fetchOSM(S.me.lat, S.me.lon, 700, /buildings=tiles/.test(location.search)); if (V.bg === 'demo' && quiet) return; V.list = l; V.sampleOn = false; V.listFor = key; V.dirty = true; set('bldNote', `${l.length} buildings within 700 m, from OpenStreetMap contributors. Where the type or year is missing, the app guesses from size and country.`); }
    catch { set('bldNote', 'Real buildings could not be loaded right now. Check the connection and try again. Everything else keeps working.'); }
  }
  $('loadB').onclick = () => loadBuildings(false);

  /* ---------- go ---------- */
  document.addEventListener('visibilitychange', () => { if (document.hidden && Film.on) filmStop(); if (document.hidden) V.playing = false; else if (V.bg === 'camera') { S.yaw = 0; north = null; hist.length = 0; fuseReset(); V.sensor = false; } });
  demoCity(); solve(); lookAtBomb(); sync(); if (stage.clientWidth && stage.clientHeight) ui(Status.at(R, 0), view(), lens());
  if (!gpu) toast('This browser cannot draw the 3D cloud. The numbers still work.', 9000);
  window.NE = { city, get gpu() { return gpu; }, locked, pictureTime, F, lookAz, Sky, Night, Sha, Me, Seg, stones, surge, change, Eye, view, S, V, solve, sync, coords, get R() { return R; }, makeMask, maskC, gpuErr }; // for testing
  requestAnimationFrame(frame);
}
