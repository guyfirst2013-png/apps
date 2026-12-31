/* NUCLEAR EYE: records the view with the explosion in it, straight to a video file on the phone. No screen recording, nothing is uploaded. */
(function (root) {
  const TYPES = ['video/mp4;codecs=avc1.4D0028,mp4a.40.2', 'video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/mp4;codecs=avc1,opus', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  const F = { on: false, err: '', type: '', blob: null };
  F.able = () => !!(root.MediaRecorder && HTMLCanvasElement.prototype.captureStream);
  let rec, parts, mic, cv, g, out, stopWait;
  /* w, h: size on screen. audio: the app's sound. wantMic: record the person too. */
  F.start = async (w, h, audio, wantMic) => {
    if (F.on || F.busy) return false; F.busy = true; F.err = ''; F.blob = null; parts = [];
    try {
      const k = Math.min(1080 / Math.min(w, h), 1920 / Math.max(w, h), 720 / Math.min(w, h)), even = (x) => Math.round(x * k / 2) * 2;
      cv = Object.assign(document.createElement('canvas'), { width: even(w), height: even(h) }); g = cv.getContext('2d', { alpha: false }); g.fillRect(0, 0, cv.width, cv.height);
      const st = cv.captureStream(30); out = audio.createMediaStreamDestination(); F.out = out; mic = null; F.mic = 'off';
      if (wantMic) try { mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: true } }); audio.createMediaStreamSource(mic).connect(out); F.mic = 'on'; } catch (e) { F.mic = e.name; }
      const still = audio.createConstantSource(), q = audio.createGain(); q.gain.value = 0; still.connect(q).connect(out); still.start(); F.still = still; // keeps the sound track running while nothing sounds
      out.stream.getAudioTracks().forEach((t) => st.addTrack(t));
      const list = TYPES.filter((t) => MediaRecorder.isTypeSupported(t)); rec = null;
      for (const t of [...list, '']) try { rec = new MediaRecorder(st, { ...(t ? { mimeType: t } : {}), videoBitsPerSecond: 9e6, audioBitsPerSecond: 128000 }); rec.start(1000); break; } catch (e) { F.err = String(e); rec = null; }
      if (!rec) throw new Error(F.err || 'no recorder');
      rec.ondataavailable = (e) => e.data.size && parts.push(e.data); rec.onerror = (e) => { F.err = String(e.error || e); F.stop(); };
      F.err = ''; F.type = rec.mimeType || 'video/mp4'; F.at = performance.now(); F.on = true;
    } catch (e) { F.err = String(e && e.message || e); clean(); }
    F.busy = false; return F.on;
  };
  function clean() { mic?.getTracks().forEach((t) => t.stop()); mic = null; try { F.still?.stop(); } catch { /* was not running */ } F.out = null; }
  F.stop = () => (stopWait ??= new Promise((ok) => {
    if (!F.on) { ok(null); return; } F.on = false;
    const ran = (performance.now() - F.at) / 1000, end = async () => { clean(); F.ext = /mp4/.test(F.type) ? 'mp4' : 'webm'; F.blob = parts.length ? new Blob(parts, { type: F.type.split(';')[0] }) : null; F.info = `${ran.toFixed(1)} s, ${parts.length} parts`;
      if (F.blob && F.ext === 'mp4') try { const r = await root.Mp4.whole(F.blob); F.blob = r.blob; F.info += r.secs ? `, file ${r.secs.toFixed(1)} s` : ', file left as it was'; } catch (e) { F.info += `, not rebuilt: ${e.message || e}`; }
      ok(F.blob); };
    rec.onstop = end; try { rec.stop(); } catch { end(); }
  }).finally(() => { stopWait = null; }));
  /* layers: pictures over each other, in screen order. text: status line. */
  F.frame = ({ base, layers, shake, count, print, head, sub, level }) => {
    if (!F.on) return; const w = cv.width, h = cv.height, sx = shake ? (Math.random() - 0.5) * w * 0.035 : 0, sy = shake ? (Math.random() - 0.5) * w * 0.035 : 0, z = shake ? 1.05 : 1;
    g.setTransform(z, 0, 0, z, (1 - z) * w / 2 + sx, (1 - z) * h / 2 + sy);
    if (print) { const k = Math.max(w / print.cv.width, h / print.cv.height); g.drawImage(print.cv, (w - print.cv.width * k) / 2, (h - print.cv.height * k) / 2, print.cv.width * k, print.cv.height * k); if (print.white > 0) { g.globalAlpha = print.white; g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.globalAlpha = 1; } return; }
    base(g, w, h); for (const l of layers) g.drawImage(l, 0, 0, w, h);
    g.setTransform(1, 0, 0, 1, 0, 0);
    if (count) { g.font = `700 ${Math.round(w * 0.5)}px "Barlow Condensed",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.shadowColor = '#000a'; g.shadowBlur = 30; g.fillText(count, w / 2, h / 2); g.shadowBlur = 0; g.textAlign = 'start'; g.textBaseline = 'alphabetic'; }
    if (head) {
      const s = Math.round(Math.min(w, h * 0.7) * 0.066), wrap = (t, font, max) => { g.font = font; const o = ['']; for (const x of t.split(' ')) { const n = o[o.length - 1]; if (n && g.measureText(n + ' ' + x).width > max) o.push(x); else o[o.length - 1] = n ? n + ' ' + x : x; } return o; };
      const f1 = `700 ${s}px "Barlow Condensed",sans-serif`, f2 = `500 ${Math.round(s * 0.56)}px Barlow,sans-serif`, m = w * 0.05, a = wrap(head, f1, w - m * 3), b = sub ? wrap(sub, f2, w - m * 3) : [], H = a.length * s * 1.05 + b.length * s * 0.74 + s * 0.9, y0 = h - m - H;
      g.fillStyle = ['#0b0b0bb8', '#ffd400e0', '#ff8f1fe6', '#c91a14e6', '#0b0b0be0'][level] || '#0b0b0bb8'; g.beginPath(); g.roundRect ? g.roundRect(m, y0, w - 2 * m, H, 12) : g.rect(m, y0, w - 2 * m, H); g.fill();
      g.fillStyle = level === 1 || level === 2 ? '#0b0b0b' : '#fff'; let y = y0 + s * 1.2; g.font = f1; for (const t of a) { g.fillText(t, m * 1.5, y); y += s * 1.05; } g.font = f2; y -= s * 0.22; for (const t of b) { g.fillText(t, m * 1.5, y); y += s * 0.74; }
    }
  };
  root.Film = F;
})(window);
