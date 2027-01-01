/* NUCLEAR EYE: cuts out the people near the camera, so that the explosion stands behind them and nothing on them burns.
   The work happens in person/worker.js. Here: one picture at a time in, a 256 x 256 stencil out. */
(function (root) {
  const make = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
  const Seg = { state: 'off', err: '', ms: 0, busy: false, share: 0 };
  let w, done, cv;
  Seg.start = () => {
    if (Seg.state !== 'off') return; Seg.state = 'loading';
    try {
      w = new Worker('person/worker.js?v=29'); w.onerror = (e) => { Seg.state = 'failed'; Seg.err = e.message || 'worker'; done?.(null); };
      w.onmessage = ({ data: d }) => {
        if (d.ready) { Seg.state = 'ready'; return; }
        if (d.error) { Seg.err = d.error; if (d.dead || (Seg.fails = (Seg.fails || 0) + 1) > 3) Seg.state = 'failed'; done?.(null); return; }
        Seg.fails = 0; Seg.share = d.share; cv ??= make(256, 256); cv.getContext('2d').putImageData(new ImageData(d.mask, 256, 256), 0, 0); done?.(cv);
      };
    } catch (e) { Seg.state = 'failed'; Seg.err = String(e); }
  };
  /* Resolves to a canvas that is green where a person is and empty elsewhere, or null. */
  Seg.cut = async (src) => {
    if (Seg.state !== 'ready' || Seg.busy) return null;
    Seg.busy = true; const t0 = performance.now();
    try { const b = await createImageBitmap(src, { resizeWidth: 256, resizeHeight: 256, resizeQuality: 'medium' }); return await new Promise((ok) => { done = ok; w.postMessage({ bitmap: b }, [b]); }); }
    catch (e) { Seg.err = String(e && e.message || e); return null; } finally { Seg.ms = performance.now() - t0; Seg.busy = false; done = null; }
  };
  root.Selfie = { Seg, make };
})(window);
