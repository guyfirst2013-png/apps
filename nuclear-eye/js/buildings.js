/* NUCLEAR EYE: what happens to the buildings around you.
   Building data comes from OpenStreetMap (shape, type, floors, sometimes year and material). */
(function (root) {
  const P = root.Phys || require('./physics.js');
  // [overpressure that wrecks it, overpressure that flattens it] in psi, for a ~20 kt pulse
  const KINDS = {
    light: ['Light shed', 1, 2.2], wood: ['Wood-frame house', 2, 4], house: ['Masonry house', 3, 5.5],
    old: ['Old masonry block', 3.5, 6.5], block: ['Concrete frame, block walls', 5.5, 10.5],
    modern: ['Reinforced concrete', 7.5, 14], tower: ['Glass and concrete tower', 5, 12], hall: ['Steel hall', 2, 3.8],
  };
  function kindOf(t, levels, year, lat, lon) {
    const b = t.building || 'yes', mat = (t['building:material'] || '').toLowerCase();
    const israel = lat > 29.4 && lat < 33.4 && lon > 34.2 && lon < 35.9;
    if (/shed|garage|hut|cabin|carport|greenhouse|tent|kiosk|roof/.test(b)) return 'light';
    if (/wood|timber/.test(mat)) return 'wood';
    if (/industrial|warehouse|hangar|supermarket|factory/.test(b) || /steel|metal/.test(mat)) return 'hall';
    if (levels >= 13) return 'tower';
    if (year >= 1992) return 'modern'; // in Israel: safe-room rules, seismic code already in force
    if (/house|detached|terrace|bungalow/.test(b)) return israel || /brick|stone|concrete/.test(mat) ? 'house' : year ? 'house' : 'wood';
    if ((year && year < 1945) || /brick|stone/.test(mat)) return 'old';
    return 'block';
  }
  function make(tags, poly, lat, lon, id) { // poly: [[east, north], ...] metres from the viewer
    const levels = parseFloat(tags['building:levels']) || 0;
    const h = parseFloat(tags.height) || (levels ? levels * 3.1 + 1 : 11);
    const year = parseInt((/\d{4}/.exec(tags.start_date || tags['building:start_date'] || '') || [])[0], 10) || 0;
    const x = poly.reduce((a, p) => a + p[0], 0) / poly.length, y = poly.reduce((a, p) => a + p[1], 0) / poly.length;
    const addr = tags['addr:street'] ? `${tags['addr:street']} ${tags['addr:housenumber'] || ''}`.trim() : '';
    return { id, name: tags['name:en'] || tags.name || addr || 'Building', poly, x, y, d: Math.hypot(x, y), h, levels: levels || Math.round(h / 3.1), known: !!(tags['building:levels'] || tags.height), year,
      kind: kindOf(tags, levels || h / 3.1, year, lat, lon), seed: Math.abs(Math.sin(id * 12.9898) * 43758.5453) % 1 };
  }
  // s: result of Status.solve, for the bomb parameters and the viewer's place relative to ground zero
  function prepare(list, s) {
    const pulse = P.clamp(Math.pow(s.W / 20, -0.07), 0.75, 1.2); // long pulses are harder on buildings
    for (const b of list) {
      const d = Math.hypot(s.east + b.x, s.north + b.y), sl = Math.hypot(d, s.h);
      const [, bad, down] = KINDS[b.kind], v = pulse * (0.85 + 0.3 * b.seed); // no two are the same
      b.psi = P.overpressure(s.W, d, s.h); b.arrive = P.arrival(s.W, sl);
      b.heat = P.heatTotal(s.W, sl, s.h, s.vis); b.gone = sl < P.fireballMax(s.W, s.h);
      b.end = b.gone ? 5 : b.psi >= down * v ? 4 : b.psi >= bad * v ? 3 : b.psi >= 1.2 ? 2 : b.psi >= 0.4 ? 1 : 0;
      b.fire = b.heat > 15;
    }
  }
  const WORDS = ['Standing', 'Windows blown out', 'Cracked, insides wrecked', 'Gutted, near collapse', 'Flattened', 'Vaporised'];
  function at(b, t, W) {
    const hit = t >= b.arrive, level = hit ? b.end : 0;
    const burning = b.fire && b.heat * P.heatFraction(W, t) > 15;
    let text = WORDS[level];
    if (!hit && burning) text = 'Standing, on fire';
    else if (burning && level > 0 && level < 4) text += ', on fire';
    return { level, burning, text, fall: hit && b.end >= 4 ? P.clamp((t - b.arrive) / 4, 0, 1) : 0 };
  }
  // Three free sources, tried in order. Each place is kept on the phone, so it is asked for only once.
  const SERVERS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
  const wait = (ms) => (AbortSignal.timeout ? { signal: AbortSignal.timeout(ms) } : {});
  async function fetchOSM(lat, lon, radius, tilesOnly) {
    const key = `ne-b2:${lat.toFixed(3)},${lon.toFixed(3)}`;
    try { const c = JSON.parse(localStorage.getItem(key)); if (c) return fromOSM(c, lat, lon); } catch { /* not saved */ }
    const q = `[out:json][timeout:20];way["building"](around:${radius},${lat.toFixed(5)},${lon.toFixed(5)});out tags geom 2500;`;
    let json = null;
    if (!tilesOnly) for (const host of SERVERS) {
      try {
        const r = await fetch(host, { method: 'POST', body: new URLSearchParams({ data: q }), ...wait(15000) });
        const j = r.ok ? await r.json() : null;
        if (j && j.elements && j.elements.length) { json = { elements: j.elements.map(slim) }; break; }
      } catch { /* next source */ }
    }
    json = json || (await fromTiles(lat, lon, radius));
    try {
      const old = Object.keys(localStorage).filter((k) => k.startsWith('ne-b2:')); if (old.length >= 5) localStorage.removeItem(old[0]);
      localStorage.setItem(key, JSON.stringify(json));
    } catch { /* storage full or off */ }
    return fromOSM(json, lat, lon);
  }
  const KEEP = ['building', 'building:levels', 'building:material', 'height', 'start_date', 'building:start_date', 'name', 'name:en', 'addr:street', 'addr:housenumber'];
  const slim = (e) => ({ id: e.id, tags: Object.fromEntries(KEEP.filter((k) => e.tags && e.tags[k]).map((k) => [k, e.tags[k]])),
    geometry: (e.geometry || []).map((g) => ({ lat: +g.lat.toFixed(6), lon: +g.lon.toFixed(6) })) });
  // OpenFreeMap map tiles: shapes and heights, without type or year
  async function fromTiles(lat, lon, radius) {
    const info = await (await fetch('https://tiles.openfreemap.org/planet', wait(15000))).json(), n = 2 ** 14;
    const tx = (lo) => Math.floor(((lo + 180) / 360) * n), ty = (la) => Math.floor(((1 - Math.asinh(Math.tan((la * Math.PI) / 180)) / Math.PI) / 2) * n);
    const dy = radius / 110574, dx = radius / (111320 * Math.cos((lat * Math.PI) / 180)), jobs = [];
    for (let x = tx(lon - dx); x <= tx(lon + dx); x++) for (let y = ty(lat + dy); y <= ty(lat - dy); y++) jobs.push((async () => {
      const r = await fetch(info.tiles[0].replace('{z}', 14).replace('{x}', x).replace('{y}', y), wait(15000)); if (!r.ok) return [];
      const layer = root.readTile(await r.arrayBuffer()).layers.building, out = [];
      for (let i = 0; layer && i < layer.length; i++) {
        const f = layer.feature(i).toGeoJSON(x, y, 14), h = f.properties.render_height;
        for (const poly of f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : [f.geometry.coordinates]) {
          const c = poly[0][0]; if (Math.hypot((c[0] - lon) / dx, (c[1] - lat) / dy) > 1) continue;
          out.push({ id: Math.round((c[0] * 1e5 + c[1] * 1e6) % 1e7), tags: h && h !== 5 ? { building: 'yes', height: String(h) } : { building: 'yes' }, geometry: poly[0].map((p) => ({ lat: +p[1].toFixed(6), lon: +p[0].toFixed(6) })) });
        }
      }
      return out;
    })());
    const elements = (await Promise.all(jobs)).flat();
    if (!elements.length) throw new Error('no buildings');
    return { elements };
  }
  function fromOSM(json, lat, lon) {
    const kx = 111320 * Math.cos((lat * Math.PI) / 180), ky = 110574;
    return json.elements.filter((e) => e.geometry && e.geometry.length > 3).map((e) =>
      make(e.tags || {}, e.geometry.slice(0, -1).map((g) => [(g.lon - lon) * kx, (g.lat - lat) * ky]), lat, lon, e.id));
  }
  // Invented street for the simulator
  function sample(clearAz) {
    let n = 7; const rnd = () => ((n = (n * 16807) % 2147483647) / 2147483647), out = [];
    const types = [['apartments', 4, '1936'], ['apartments', 5, ''], ['apartments', 8, '1998'], ['house', 2, '1955'], ['office', 24, '2015'], ['warehouse', 3, '1974'], ['apartments', 3, '1931'], ['residential', 17, '2008'], ['garage', 1, '']];
    for (let i = 0; i < 900 && out.length < 170; i++) {
      const az = rnd() * 360, d = 55 + Math.pow(rnd(), 0.8) * 800, off = Math.abs(((az - clearAz + 540) % 360) - 180);
      const [b, lv, yr] = types[(rnd() * types.length) | 0];
      if (off < 17 && (d < 130 || lv > 8)) continue;
      const a = (az * Math.PI) / 180, x = d * Math.sin(a), y = d * Math.cos(a), w = 9 + rnd() * 9, l = 9 + rnd() * 13;
      if (out.some((o) => Math.hypot(o.x - x, o.y - y) < 34)) continue;
      const q = make({ building: b, 'building:levels': String(lv), start_date: yr }, [[x - w, y - l], [x + w, y - l], [x + w, y + l], [x - w, y + l]], 32.08, 34.78, i + 1);
      q.name = { apartments: 'Apartment block', house: 'Small house', office: 'Office tower', warehouse: 'Warehouse', residential: 'Residential tower', garage: 'Garage' }[b];
      out.push(q);
    }
    return out;
  }
  const api = { KINDS, make, prepare, at, fetchOSM, fromOSM, sample };
  root.Buildings = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
