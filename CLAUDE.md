# apps — home-screen wrappers for Claude-built apps

Served by GitHub Pages at https://guyfirst2013-png.github.io/apps/<app>/

Each app gets its own folder with:
- index.html — shows the icon and an "Open" button; when launched from the installed icon (display-mode standalone or ?app=1) it redirects straight to the app URL
- manifest.json — relative paths only (start_url "./?app=1", scope "./", id "./"), display standalone, icons 192/512
- icon-512.png, icon-192.png, icon-180.png

Install on Android via Chrome ⋮ → Install app.

## gym/ — standalone Hit me (no Claude needed)

The full Hit me app, served directly from GitHub Pages and installable on any phone.
- Built from the Claude artifact's index.html: `python3 tools/build_hitme_app.py /path/to/index.html`
  (adds manifest/icon/service-worker tags, strips the artifact thumbnail, bumps the sw.js cache version).
- The page detects github.io (`SOLO`): data stays on the phone (localStorage, persistent-storage requested),
  defaults have controlled training and knee support OFF, Settings shows Backup save/restore.
- After changing the artifact, rebuild and push so the standalone copy gets the same features.

## knee/ — Hit me · Knee (ACL rehab version)

Same app built with `window.HITME_CFG={rehab:true,key:"hitme.knee.v1"}`:
`python3 tools/build_hitme_app.py /path/to/index.html knee '{"rehab":true,"key":"hitme.knee.v1"}'`
- Calisthenics by default (Gym toggle still there), own storage key so it never mixes with gym/ on the same phone.
- Knee plan: injury/surgery date, graft, prior exercise → stage 1–5. A stage unlocks only when time allows AND 6 knee workouts were done in the current stage.
- Knee vs rest-of-body slider; "knee sore today" drops one stage for that workout. Hamstring/unknown graft: hamstring curls/RDL wait until week 8.
- Rebuild both gym/ and knee/ after changing the artifact.

## nuclear-eye/ — Nuclear Eye (plain web app, no build step)

See nuclear-eye/README.md. After a change raise every `?v=` in index.html. Shared as https://guyfirst.com/nuke, a forwarding page (nuke.html) in the guyfirst.com repo.

This repo is public: keep names, devices and health details of real people out of it.
