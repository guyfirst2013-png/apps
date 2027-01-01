/* NUCLEAR EYE: runs js/track.js in the background. */
importScripts('track.js' + self.location.search); const T = Track.create();
onmessage = ({ data: d }) => { if (d.start !== undefined) { T.fix = d.start; return; } if (d.reset) { T.reset(d.all); return; } T.see(d.g, d.w, d.h, d.s, d.tan, d.speed, d.now); postMessage({ job: d.job, same: T.same, shot: d.shot, fix: T.fix, on: T.on, score: T.score, resets: T.resets, dark: T.dark, ms: T.ms, keys: T.keys.length }); };
