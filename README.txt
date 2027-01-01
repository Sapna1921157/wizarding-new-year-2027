HAPPY NEW YEAR 2027 — Magical 3D Site (with drop-in models)
===========================================================

HOW TO RUN
----------
This site loads 3D code that browsers block when you open the file directly
(file://). It must be served over http. Easiest way:

  1. Open a terminal in this folder (C:\Users\hp\Desktop\HappyNewYear)
  2. Run:   node server.js
  3. Open:  http://localhost:5173

(Node.js is already installed on this machine.)

MAKE IT PHOTOREAL — ADD YOUR OWN MODELS
---------------------------------------
Out of the box the scene uses simple placeholder shapes and shows a reminder
banner. To upgrade to real, high-quality assets:

  -> Drop  castle.glb  and  character.glb  into the  models/  folder
     then refresh the page.

See  models/README.txt  for exactly where to download free .glb models
(Sketchfab, Poly Haven, Quaternius, Kenney) and how naming works. The site
auto-scales and places whatever you drop in — no manual sizing needed.

WHAT'S INSIDE
-------------
  index.html   - page structure (intro + home)
  style.css    - styling, text glow, placeholder-model banner
  script.js    - Three.js scene, GLB loader, camera flythrough, fireworks
  server.js    - tiny local web server (serves .glb, video, etc.)
  models/      - put castle.glb + character.glb here

WHAT YOU GET
------------
  * Cinematic camera flythrough intro toward the castle, then fade to home
  * Continuously orbiting 3D castle background on the home page
  * Twilight sky, moon, falling snow, drifting magic sparkles, glow/bloom
  * A celebrating crowd (your character.glb cloned, or placeholder figures)
  * Fireworks — automatic + on the "Cast a Celebration Spell" button
  * Rotating wizarding New Year wishes

NOTE
----
Real Harry Potter castle/characters are copyrighted and can't be bundled.
Use original or freely-licensed fantasy models to get the look you want.
