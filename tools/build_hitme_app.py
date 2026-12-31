"""Build a standalone Hit me (no Claude needed) from the artifact's index.html.
Usage:
  python3 tools/build_hitme_app.py /path/to/index.html                 -> gym/  (standard version)
  python3 tools/build_hitme_app.py /path/to/index.html knee '{"rehab":true,"key":"hitme.knee.v1"}'
Adds manifest/icon/service-worker tags (+ optional window.HITME_CFG), strips the artifact thumbnail, bumps sw.js cache."""
import sys, re, pathlib, time
src = pathlib.Path(sys.argv[1]).read_text()
folder = sys.argv[2] if len(sys.argv) > 2 else 'gym'
cfg = sys.argv[3] if len(sys.argv) > 3 else ''
src = re.sub(r'<link rel="artifact-thumbnail"[^>]*>', '', src)
head = ('<link rel="manifest" href="manifest.json"><link rel="icon" href="icon-192.png">'
        '<link rel="apple-touch-icon" href="icon-180.png"><meta name="theme-color" content="#d63a2f">'
        '<meta name="mobile-web-app-capable" content="yes">')
if cfg: head += '<script>window.HITME_CFG=' + cfg + '</script>'
assert src.count('<title>Hit me</title>') == 1
src = src.replace('<title>Hit me</title>', '<title>Hit me</title>' + head)
sw = "<script>if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js')</script>"
i = src.rindex('</body>'); src = src[:i] + sw + src[i:]
out = pathlib.Path(__file__).resolve().parent.parent / folder
(out / 'index.html').write_text(src)
sw_js = (out / 'sw.js').read_text()
(out / 'sw.js').write_text(re.sub(r"const V='[^']*'", f"const V='{folder}-{int(time.time())}'", sw_js))
print('built', out / 'index.html', len(src))
