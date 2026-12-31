/* NUCLEAR EYE: browsers record MP4 as a stream of short pieces without a total length, and many phone galleries play only the first piece.
   This rewrites such a file as an ordinary MP4: one index with every frame in it, then the same picture and sound data, untouched. */
(function (root) {
  const u32 = (d, o) => d.getUint32(o), type = (d, o) => String.fromCharCode(d.getUint8(o), d.getUint8(o + 1), d.getUint8(o + 2), d.getUint8(o + 3));
  const u64 = (d, o) => u32(d, o) * 4294967296 + u32(d, o + 4), view = (u) => new DataView(u.buffer, u.byteOffset, u.byteLength);
  function kids(u, from = 0) { // the boxes inside a box: {t, b: whole box, p: its content}
    const d = view(u), o = []; for (let i = from; i + 8 <= u.length;) { let n = u32(d, i), h = 8; if (n === 1) { n = u64(d, i + 8); h = 16; } else if (n === 0) n = u.length - i; if (n < h || i + n > u.length) break; o.push({ t: type(d, i + 4), b: u.subarray(i, i + n), p: u.subarray(i + h, i + n) }); i += n; } return o;
  }
  const join = (...a) => { const l = a.flat(), o = new Uint8Array(l.reduce((s, x) => s + x.length, 0)); let i = 0; for (const x of l) { o.set(x, i); i += x.length; } return o; };
  const nums = (a) => { const o = new Uint8Array(a.length * 4), d = view(o); a.forEach((x, i) => d.setUint32(i * 4, x >>> 0)); return o; };
  const box = (t, ...a) => { const c = join(...a), h = nums([c.length + 8, 0]); for (let i = 0; i < 4; i++) h[4 + i] = t.charCodeAt(i); return join(h, c); };
  const find = (l, t) => l.find((x) => x.t === t);
  // writes a length into mvhd, tkhd or mdhd
  function timed(b, len, tk) { const o = b.slice(), d = view(o), v = d.getUint8(8), at = 12 + (v ? 16 : 8) + (tk ? 8 : 4); if (v) { d.setUint32(at, Math.floor(len / 4294967296)); d.setUint32(at + 4, len >>> 0); } else d.setUint32(at, Math.min(len, 4294967295)); return o; }
  const scale = (b) => { const d = view(b); return u32(d, 12 + (d.getUint8(8) ? 16 : 8)); };

  async function whole(blob) {
    const read = async (a, n) => new Uint8Array(await blob.slice(a, a + n).arrayBuffer()); let ftyp, moov; const data = [], moofs = []; let total = 0;
    for (let i = 0; i + 8 <= blob.size;) {
      const h = view(await read(i, 16)); let n = u32(h, 0), k = 8; const t = type(h, 4); if (n === 1) { n = u64(h, 8); k = 16; } else if (n === 0) n = blob.size - i; if (n < k) break; n = Math.min(n, blob.size - i);
      if (t === 'ftyp') ftyp = await read(i, n); else if (t === 'moov') moov = (await read(i, n)).subarray(k); else if (t === 'moof') moofs.push({ at: i, p: (await read(i, n)).subarray(k) }); else if (t === 'mdat') { data.push({ at: i + k, n: n - k, to: total }); total += n - k; } i += n;
    }
    if (!ftyp || !moov || !moofs.length) return { blob, secs: 0 }; // already an ordinary file
    const top = kids(moov), mvhd = find(top, 'mvhd'), T = {};
    for (const x of kids(find(top, 'mvex')?.p || new Uint8Array(0))) if (x.t === 'trex') { const d = view(x.p); T[u32(d, 4)] = { sdi: u32(d, 8), dur: u32(d, 12), size: u32(d, 16), flags: u32(d, 20) }; }
    const S = {}, moved = (a) => { const m = data.find((x) => a >= x.at && a < x.at + x.n); if (!m) throw new Error('data outside'); return m.to + a - m.at; };
    for (const m of moofs) for (const tr of kids(m.p)) if (tr.t === 'traf') {
      const L = kids(tr.p), th = view(find(L, 'tfhd').p), f = u32(th, 0), id = u32(th, 4), q = { ...(T[id] || { sdi: 1, dur: 0, size: 0, flags: 0 }) }; let i = 8, base = m.at;
      if (f & 1) { base = u64(th, i); i += 8; } if (f & 2) { q.sdi = u32(th, i); i += 4; } if (f & 8) { q.dur = u32(th, i); i += 4; } if (f & 16) { q.size = u32(th, i); i += 4; } if (f & 32) q.flags = u32(th, i);
      const s = S[id] ??= { list: [], chunks: [], next: 0 }, td = find(L, 'tfdt'); let time = s.next, pos = base; if (td) { const d = view(td.p); time = d.getUint8(0) ? u64(d, 4) : u32(d, 4); }
      for (const r of L) if (r.t === 'trun') {
        const d = view(r.p), g = u32(d, 0), n = u32(d, 4); let j = 8, first = null; if (g & 1) { pos = base + d.getInt32(j); j += 4; } if (g & 4) { first = u32(d, j); j += 4; } if (n) s.chunks.push({ at: moved(pos), n, sdi: q.sdi });
        for (let k = 0; k < n; k++) { let dur = q.dur, size = q.size, fl = k === 0 && first !== null ? first : q.flags, cts = 0; if (g & 0x100) { dur = u32(d, j); j += 4; } if (g & 0x200) { size = u32(d, j); j += 4; } if (g & 0x400) { fl = u32(d, j); j += 4; } if (g & 0x800) { cts = d.getInt32(j); j += 4; } s.list.push({ time, dur, size, key: !(fl & 0x10000), cts }); time += dur; pos += size; }
      }
      s.next = time;
    }
    const ms = scale(mvhd.b), traks = top.filter((x) => x.t === 'trak').map((x) => { const L = kids(x.p), mdia = kids(find(L, 'mdia').p), id = (() => { const d = view(find(L, 'tkhd').p); return u32(d, d.getUint8(0) ? 20 : 12); })(); return { L, mdia, s: S[id], ts: scale(find(mdia, 'mdhd').b) }; }).filter((x) => x.s?.list.length);
    if (!traks.length) throw new Error('no frames'); const t0 = Math.min(...traks.map((k) => k.s.list[0].time / k.ts)); let long = 0;
    const build = (off) => { long = 0; const out = traks.map(({ L, mdia, s, ts }) => {
      const l = s.list, durs = l.map((x, i) => (i + 1 < l.length ? Math.max(0, l[i + 1].time - x.time) : x.dur || (i ? l[i].time - l[i - 1].time : 0))), len = durs.reduce((a, b) => a + b, 0), gap = Math.round((l[0].time / ts - t0) * ms), secs = Math.round((len / ts) * ms); long = Math.max(long, gap + secs);
      const pack = (a) => { const o = []; for (const x of a) if (o.length && o[o.length - 1] === x) o[o.length - 2]++; else o.push(1, x); return o; }, stts = pack(durs), ctts = l.some((x) => x.cts) ? pack(l.map((x) => x.cts)) : null, keys = l.flatMap((x, i) => (x.key ? [i + 1] : [])), stsc = [];
      s.chunks.forEach((c, i) => { const n = stsc.length; if (!n || stsc[n - 2] !== c.n || stsc[n - 1] !== c.sdi) stsc.push(i + 1, c.n, c.sdi); });
      const minf = kids(find(mdia, 'minf').p), stsd = find(kids(find(minf, 'stbl').p), 'stsd').b;
      const stbl = box('stbl', stsd, box('stts', nums([0, stts.length / 2, ...stts])), ...(ctts ? [box('ctts', nums([0x1000000, ctts.length / 2, ...ctts]))] : []), ...(keys.length < l.length ? [box('stss', nums([0, keys.length, ...keys]))] : []), box('stsc', nums([0, stsc.length / 3, ...stsc])), box('stsz', nums([0, 0, l.length, ...l.map((x) => x.size)])), box('stco', nums([0, s.chunks.length, ...s.chunks.map((c) => c.at + off)])));
      return box('trak', timed(find(L, 'tkhd').b, gap + secs, true), ...(gap > 0 ? [box('edts', box('elst', nums([0, 2, gap, -1, 0x10000, secs, 0, 0x10000])))] : []), box('mdia', ...mdia.map((x) => (x.t === 'mdhd' ? timed(x.b, len) : x.t === 'minf' ? box('minf', ...minf.map((y) => (y.t === 'stbl' ? stbl : y.b))) : x.b))));
    }); return box('moov', timed(mvhd.b, long), ...out, ...top.filter((x) => !['mvhd', 'trak', 'mvex'].includes(x.t)).map((x) => x.b)); };
    const size = build(0).length, head = join(ftyp, build(ftyp.length + size + 8), nums([total + 8, 0x6d646174]));
    return { blob: new Blob([head, ...data.map((x) => blob.slice(x.at, x.at + x.n))], { type: 'video/mp4' }), secs: long / ms };
  }
  root.Mp4 = { whole };
})(typeof window !== 'undefined' ? window : globalThis);
