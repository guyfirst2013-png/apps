# Nuclear Eye

AR nuclear explosion viewer. Plain HTML and JavaScript, no build step, no API keys.

## Put it on the phone
Phones only allow camera, GPS and compass on an https address.
1. Host it on GitHub Pages, in the `apps` repository: https://guyfirst2013-png.github.io/apps/nuclear-eye/.
2. Open that address on the phone in Safari or Chrome, press Start camera, and allow camera, motion and location.
3. Optional: Share > Add to Home Screen.

On a computer, double-click index.html to run the sample city or load a photo.

## Files
- js/physics.js: heat, blast, prompt radiation, fallout, fireball and cloud size over time
- js/status.js: all the "what is happening to me" lines, and the limits that trigger them
- js/buildings.js: building types, damage limits, OpenStreetMap loading
- js/render.js: the 3D cloud (WebGL2 shader)
- js/burn.js: scorching, fire, smoke and dust on the camera picture (WebGL2 shader)
- sky/shadow.js, sky/depth.onnx: distances in the picture (Depth Anything V2 Small, Apache 2.0), the sky at night and the shadows the flash prints
- js/selfie.js, person/: cuts out the people near the camera (MediaPipe model, Apache 2.0), in the background
- js/track.js: holds the effects on the real camera picture from detonation on. At night it steers by lamps, like stars
- js/rock.js: meteors (Collins, Melosh & Marcus 2005)
- js/future.js: science-fiction weapons with real numbers
- js/film.js: video recording
- js/world.js: the real ground between bomb and person: mountains, waves, flying rocks
- js/mp4.js: turns the browser's recording into an ordinary MP4 that phone galleries play in full
- js/city.js: the test space, a 3D scene of the real place on the map
- js/app.js: camera, compass, roto, map, timeline, interface
- sky/: the roto. Small sky model by xiongzhu666 (MIT, github.com/xiongzhu666/Sky-Segmentation-and-Post-processing) and ONNX Runtime Web (MIT). Also raise ?v= in js/app.js when sky/worker.js changes
- vendor/: Leaflet 1.9.4 (map), geomagnetism 0.2.0 (magnetic north correction), Mapbox vector-tile and pbf (reads OpenFreeMap building tiles)

## Online services (free, no key, fair-use limits)
OpenStreetMap tiles, Nominatim (address search), Overpass with OpenFreeMap as backup (buildings, saved on the phone per place), Open-Meteo (ground height, wind, visibility).
If one stops working, only that part of the app is lost.

## Accuracy
Estimates for flat open ground, after Glasstone & Dolan, "The Effects of Nuclear Weapons" (1977).
Not for emergency planning. Building damage is a guess from type, floors, year and distance.

## After every change
Raise the ?v= number in index.html, so phones load the new files instead of saved old ones.
