/* ============================================================
   Happy New Year 2027 — 3D scene with drop-in .glb model loading
   ------------------------------------------------------------
   Put your own high-quality models here and refresh:
       models/castle.glb      -> the main castle / building
       models/character.glb   -> a wizard / person (cloned into a crowd)
   Anything you drop in is auto-scaled, centered, and grounded.
   Until the files exist, simple placeholder shapes are shown.
   ============================================================ */
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import * as SkeletonUtils from "three/addons/utils/SkeletonUtils.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { SMAAPass } from "three/addons/postprocessing/SMAAPass.js";

/* ---------------- helpers ---------------- */
function rand(a, b) { return Math.random() * (b - a) + a; }
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function lerp(a, b, t) { return a + (b - a) * t; }

let usedFallback = false;
function flagFallback() { usedFallback = true; }

/* ---------------- GLB loader (with draco + meshopt support) ---------------- */
const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath("https://unpkg.com/three@0.160.0/examples/jsm/libs/draco/");
const gltfLoader = new GLTFLoader();
gltfLoader.setDRACOLoader(dracoLoader);
gltfLoader.setMeshoptDecoder(MeshoptDecoder);

function loadGLB(url) {
  return new Promise((resolve) => {
    gltfLoader.load(url, (gltf) => resolve(gltf), undefined, () => resolve(null));
  });
}

/* scale a model to a target size and sit it on the ground (y = 0) */
function placeModel(obj, { maxSize = null, height = null } = {}) {
  obj.updateMatrixWorld(true);
  let box = new THREE.Box3().setFromObject(obj);
  const size = box.getSize(new THREE.Vector3());
  let s = 1;
  if (height) s = height / (size.y || 1);
  else if (maxSize) s = maxSize / (Math.max(size.x, size.y, size.z) || 1);
  obj.scale.multiplyScalar(s);
  obj.updateMatrixWorld(true);
  box = new THREE.Box3().setFromObject(obj);
  const c = box.getCenter(new THREE.Vector3());
  obj.position.x -= c.x;
  obj.position.z -= c.z;
  obj.position.y -= box.min.y;
  obj.traverse((n) => { if (n.isMesh) { n.castShadow = true; n.receiveShadow = true; } });
  return obj;
}

/* ---------------- model cache (load + fit once, clone per scene) ---------------- */
const MODEL_FILES = {
  castle:    { url: "models/castle.glb",            fit: { maxSize: 230 }, tint: 0x9aa4b6 }, // realistic castle on a crag (hero), cooled
  cottage:   { url: "models/village-cottage.glb",   fit: { height: 30 } },
  church:    { url: "models/village-church.glb",    fit: { height: 52 } },
  tower:     { url: "models/desert-watchtower.glb", fit: { height: 60 } },
  hut:       { url: "models/hut.glb",               fit: { height: 20 } },
  tree:      { url: "models/tree.glb",              fit: { height: 30 } },
  train:     { url: "models/train.glb",             fit: { maxSize: 46 } },
  character: { url: "models/character.glb",         fit: { height: 7 } },
};
let modelCache = null;
async function getModels() {
  if (modelCache) return modelCache;
  const tintColor = new THREE.Color();
  const entries = await Promise.all(Object.entries(MODEL_FILES).map(async ([k, v]) => {
    const g = await loadGLB(v.url);
    if (g) {
      placeModel(g.scene, v.fit);
      if (v.tint) {
        tintColor.set(v.tint);
        g.scene.traverse((n) => {
          if (!n.isMesh) return;
          const mats = Array.isArray(n.material) ? n.material : [n.material];
          mats.forEach((m) => { if (m && m.color) { m.color.multiply(tintColor); m.roughness = 1; m.metalness = 0; } });
        });
      }
      return [k, g.scene];
    }
    flagFallback();
    return [k, null];
  }));
  modelCache = Object.fromEntries(entries);
  return modelCache;
}

/* drop a grounded clone of a cached model into `parent` at (x,z) */
function placeClone(parent, src, x, z, { scale = 1, rotY = 0 } = {}) {
  if (!src) return null;
  const holder = new THREE.Group();
  holder.add(SkeletonUtils.clone(src));
  holder.scale.setScalar(scale);
  holder.position.set(x, 0, z);
  holder.rotation.y = rotY;
  parent.add(holder);
  return holder;
}

/* the named locations that make up the world (shared by intro + home)
   — the castle sits on the near shore of the Great Lake (in front, +z),
     so establishing shots across the water catch its reflection */
const WORLD = {
  // compass: +z = south (lake/front), -z = north (entrance), +x = east (forest), -x = west (pitch)
  castle:    { x: 0,    z: 0 },      // hero, on the lake's near shore
  lake:      { x: 0,    z: 380 },    // the Great Lake, to the south / front of the castle
  boathouse: { x: -180, z: 300 },    // boathouse at the lake shore
  courtyard: { x: 0,    z: 140 },    // celebration crowd in the front courtyard (castle→lake)
  willow:    { x: -250, z: -130 },   // Whomping Willow on the west lawn
  quidditch: { x: -600, z: -60 },    // Quidditch pitch, to the WEST
  clocktower:{ x: 0,    z: -250 },   // Clock Tower, north of castle (joined by the viaduct)
  viaductA:  { x: 0,    z: -115 },   // stone viaduct: castle end
  viaductB:  { x: 0,    z: -238 },   // stone viaduct: clock-tower end
  gatehouse: { x: 300,  z: -430 },   // gatehouse/tower at the far end of the covered bridge
  bridgeA:   { x: 35,   z: -275 },   // covered bridge: clock-tower end
  bridgeB:   { x: 270,  z: -415 },   // covered bridge: gatehouse end
  hagrid:    { x: 480,  z: -470 },   // Hagrid's hut on the forest edge, to the EAST
  forest:    { x: 820,  z: -620 },   // the Forbidden Forest, east
  station:   { x: 170,  z: -660 },   // Hogsmeade Station
  express:   { x: 0,    z: -660 },   // Express viaduct (north, by the station)
  hogsmeade: { x: -60,  z: -900 },   // Hogsmeade village, reached via the train (north)
  towerA:    { x: 300,  z: -430 },   // watchtower = the gatehouse
  towerB:    { x: -540, z: 360 },    // watchtower by the lake (west)
  alley:     { x: 1000, z: 180 },    // Diagon Alley — a separate London location, far east
};

/* procedural Quidditch pitch: oval field, tiered spectator towers, goal hoops, flags */
function buildQuidditch(cx, cz) {
  const g = new THREE.Group();
  g.position.set(cx, 0, cz);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x6e5b3a, roughness: 0.8 });
  const ringMat = new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.35, metalness: 0.7, emissive: 0x4a3810, emissiveIntensity: 0.5 });
  const fieldMat = new THREE.MeshStandardMaterial({ color: 0x2e4428, roughness: 1 });
  const standMat = new THREE.MeshStandardMaterial({ color: 0x5a4632, roughness: 0.9 });
  const standRoofMat = new THREE.MeshStandardMaterial({ color: 0x3a2a44, roughness: 0.8 });

  // oval grass field
  const field = new THREE.Mesh(new THREE.CircleGeometry(95, 48), fieldMat);
  field.rotation.x = -Math.PI / 2; field.position.y = 0.2; field.scale.set(1, 0.62, 1);
  field.receiveShadow = true;
  g.add(field);

  // goal hoops at each end
  const makeGoal = (gz, flip) => {
    const heights = [44, 58, 38];
    heights.forEach((h, i) => {
      const off = (i - 1) * 15;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.2, h, 10), poleMat);
      pole.position.set(off * (flip ? -1 : 1), h / 2, gz); g.add(pole);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(6.5, 0.8, 10, 24), ringMat);
      ring.position.set(off * (flip ? -1 : 1), h + 5.5, gz); ring.rotation.x = Math.PI / 2; g.add(ring);
    });
  };
  makeGoal(-52, false); makeGoal(52, true);

  // tiered spectator towers ringing the pitch, with pennants
  const houseFlags = [0x7a0f14, 0x0e5030, 0x123a7a, 0xb08900];
  const towers = 8;
  for (let i = 0; i < towers; i++) {
    const a = (i / towers) * Math.PI * 2;
    const tx = Math.cos(a) * 125, tz = Math.sin(a) * 78;
    const base = new THREE.Mesh(new THREE.BoxGeometry(22, 34, 14), standMat);
    base.position.set(tx, 17, tz); base.lookAt(0, 17, 0); g.add(base);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(15, 12, 4), standRoofMat);
    roof.position.set(tx, 40, tz); roof.rotation.y = Math.PI / 4; g.add(roof);
    // pennant
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 20, 6), poleMat);
    pole.position.set(tx, 56, tz); g.add(pole);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(9, 5), new THREE.MeshStandardMaterial({ color: houseFlags[i % 4], side: THREE.DoubleSide, roughness: 0.8 }));
    flag.position.set(tx + 5, 62, tz); flag.userData.isFlag = true; g.add(flag);
  }
  return g;
}

/* procedural stone viaduct + the Hogwarts Express riding across it */
function buildExpress(models, cx, cz) {
  const g = new THREE.Group();
  g.position.set(cx, 0, cz);
  const stone = new THREE.MeshStandardMaterial({ color: 0x5a5166, roughness: 0.9 });
  const deckLen = 420, deckTop = 48;
  const deck = new THREE.Mesh(new THREE.BoxGeometry(deckLen, 5, 16), stone);
  deck.position.set(0, deckTop - 2.5, 0);
  g.add(deck);
  for (let x = -deckLen / 2 + 20; x <= deckLen / 2 - 20; x += 40) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(10, deckTop - 5, 12), stone);
    pier.position.set(x, (deckTop - 5) / 2, 0);
    g.add(pier);
    const arch = new THREE.Mesh(new THREE.CylinderGeometry(15, 15, 12, 16, 1, false, 0, Math.PI), stone);
    arch.rotation.z = Math.PI; arch.rotation.y = Math.PI / 2;
    arch.position.set(x + 20, deckTop - 5, 0);
    g.add(arch);
  }
  const trainHolder = new THREE.Group();
  trainHolder.position.set(0, deckTop, 0);
  // locomotive (scaled up so it doesn't read as a toy)
  if (models.train) {
    const loco = SkeletonUtils.clone(models.train);
    loco.scale.multiplyScalar(1.7);
    loco.rotation.y = Math.PI / 2;
    trainHolder.add(loco);
  }
  // scarlet carriages with warm lit windows, coupled behind
  const carMat = new THREE.MeshStandardMaterial({ color: 0x7a1510, roughness: 0.6, metalness: 0.15 });
  const carRoofMat = new THREE.MeshStandardMaterial({ color: 0x2a0d0a, roughness: 0.7 });
  for (let c = 1; c <= 3; c++) {
    const car = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(34, 14, 12), carMat); body.position.y = 9; car.add(body);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(35, 3, 13), carRoofMat); roof.position.y = 17; car.add(roof);
    for (let w = -1; w <= 1; w++) {
      const win = makeGlowSprite(0xffcf87, 7, 0.95); win.position.set(w * 10, 10, 6.4); car.add(win);
      const win2 = makeGlowSprite(0xffcf87, 7, 0.95); win2.position.set(w * 10, 10, -6.4); car.add(win2);
    }
    car.position.set(-34 * c - 8, 0, 0);
    trainHolder.add(car);
  }
  // headlight glow
  const head = makeGlowSprite(0xfff3c0, 10, 1); head.position.set(22, 9, 0); trainHolder.add(head);
  g.add(trainHolder);

  g.userData = { trainHolder, x0: -deckLen / 2 + 30, x1: deckLen / 2 - 30, deckTop };
  return g;
}

/* glowing hanging shop sign with readable text (for Diagon Alley) */
function makeLabelTexture(text) {
  const w = 256, h = 72;
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const x = c.getContext("2d");
  x.fillStyle = "#1a120a"; x.fillRect(0, 0, w, h);
  x.strokeStyle = "#caa24a"; x.lineWidth = 5; x.strokeRect(4, 4, w - 8, h - 8);
  x.fillStyle = "#f4dd9a"; x.font = "bold 30px Georgia, serif";
  x.textAlign = "center"; x.textBaseline = "middle";
  x.fillText(text, w / 2, h / 2 + 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function buildShopSign(text) {
  const g = new THREE.Group();
  const board = new THREE.Mesh(
    new THREE.PlaneGeometry(18, 5),
    new THREE.MeshStandardMaterial({ map: makeLabelTexture(text), emissive: 0x2a1c08, emissiveIntensity: 0.6, side: THREE.DoubleSide, roughness: 0.8 })
  );
  board.position.y = -3; g.add(board);
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 14, 6), new THREE.MeshStandardMaterial({ color: 0x20160c }));
  bar.rotation.z = Math.PI / 2; bar.position.y = 0.5; g.add(bar);
  g.add(makeGlowSprite(0xffca78, 7, 0.5)); // warm halo
  return g;
}

/* procedural clock tower (Hogwarts-style) */
function buildClockTower(cx, cz) {
  const g = new THREE.Group();
  g.position.set(cx, 0, cz);
  const stone = new THREE.MeshStandardMaterial({ color: 0x6d7585, roughness: 0.92 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x2b3042, roughness: 0.8 });
  const H = 120;
  const body = new THREE.Mesh(new THREE.BoxGeometry(26, H, 26), stone);
  body.position.y = H / 2; body.castShadow = true; g.add(body);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(22, 34, 4), roofMat);
  roof.position.y = H + 17; roof.rotation.y = Math.PI / 4; g.add(roof);
  // clock faces on all 4 sides
  for (let s = 0; s < 4; s++) {
    const a = (s / 4) * Math.PI * 2;
    const face = new THREE.Mesh(new THREE.CircleGeometry(8, 28),
      new THREE.MeshStandardMaterial({ color: 0xf2ead2, emissive: 0xffcf87, emissiveIntensity: 0.7, roughness: 0.6 }));
    face.position.set(Math.sin(a) * 13.2, H - 20, Math.cos(a) * 13.2);
    face.rotation.y = a; g.add(face);
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.8, 6, 0.4), new THREE.MeshStandardMaterial({ color: 0x1a1a1a }));
    hand.position.copy(face.position); hand.position.y += 1.5; hand.rotation.y = a; g.add(hand);
    const hand2 = new THREE.Mesh(new THREE.BoxGeometry(0.8, 4, 0.4), new THREE.MeshStandardMaterial({ color: 0x1a1a1a }));
    hand2.position.copy(face.position); hand2.rotation.y = a; hand2.rotation.z = Math.PI / 2.6; g.add(hand2);
  }
  // warm lit windows up the shaft
  for (let y = 20; y < H - 30; y += 22) {
    [-1, 1].forEach((sx) => { const w = makeGlowSprite(0xffc878, 5, 0.9); w.position.set(sx * 13.3, y, 0); g.add(w); });
  }
  return g;
}

/* grand stone arched viaduct connecting two buildings (castle <-> clock tower) */
function buildStoneViaduct(ax, az, bx, bz, deckY) {
  const g = new THREE.Group();
  const dx = bx - ax, dz = bz - az;
  const len = Math.sqrt(dx * dx + dz * dz);
  g.position.set((ax + bx) / 2, 0, (az + bz) / 2);
  g.rotation.y = -Math.atan2(dz, dx);
  const stone = new THREE.MeshStandardMaterial({ color: 0x6d7585, roughness: 0.92 });
  const deck = new THREE.Mesh(new THREE.BoxGeometry(len, 6, 20), stone);
  deck.position.y = deckY; g.add(deck);
  // crenellated parapets
  for (const z of [-9.5, 9.5]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(len, 5, 2), stone);
    wall.position.set(0, deckY + 5, z); g.add(wall);
  }
  // arched piers down to the ground
  for (let x = -len / 2 + 14; x < len / 2; x += 30) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(9, deckY, 16), stone);
    pier.position.set(x, deckY / 2, 0); g.add(pier);
    const arch = new THREE.Mesh(new THREE.CylinderGeometry(13, 13, 16, 16, 1, false, 0, Math.PI), stone);
    arch.rotation.z = Math.PI; arch.rotation.y = Math.PI / 2;
    arch.position.set(x + 15, deckY - 3, 0); g.add(arch);
  }
  // lanterns along it
  for (let x = -len / 2 + 16; x < len / 2; x += 32) {
    const l = makeGlowSprite(0xffcf87, 5, 0.8); l.position.set(x, deckY + 8, 0); g.add(l);
  }
  return g;
}

/* a simple stone/snow path strip connecting two points across the grounds */
function buildPath(ax, az, bx, bz, width) {
  const dx = bx - ax, dz = bz - az;
  const len = Math.sqrt(dx * dx + dz * dz);
  const path = new THREE.Mesh(
    new THREE.PlaneGeometry(len, width || 16),
    new THREE.MeshStandardMaterial({ color: 0x6a7082, roughness: 1 })
  );
  path.rotation.x = -Math.PI / 2;
  path.rotation.z = Math.atan2(dz, dx);
  path.position.set((ax + bx) / 2, 0.05, (az + bz) / 2);
  path.receiveShadow = true;
  return path;
}

/* the famous Hogwarts covered wooden bridge spanning a ravine */
function buildCoveredBridge(ax, az, bx, bz, deckY) {
  const g = new THREE.Group();
  const dx = bx - ax, dz = bz - az;
  const len = Math.sqrt(dx * dx + dz * dz);
  const mid = { x: (ax + bx) / 2, z: (az + bz) / 2 };
  g.position.set(mid.x, 0, mid.z);
  g.rotation.y = -Math.atan2(dz, dx);
  const wood = new THREE.MeshStandardMaterial({ color: 0x3c2c1c, roughness: 0.9 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x241a12, roughness: 0.85 });
  // walkway deck
  const deck = new THREE.Mesh(new THREE.BoxGeometry(len, 2, 12), wood);
  deck.position.y = deckY; g.add(deck);
  // posts + railings + peaked roof along the span
  const seg = 14;
  for (let x = -len / 2; x <= len / 2; x += seg) {
    [-5.5, 5.5].forEach((z) => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(1.4, 12, 1.4), wood);
      post.position.set(x, deckY + 6, z); g.add(post);
    });
  }
  // continuous peaked roof (two slanted planes)
  const roofGeo = new THREE.PlaneGeometry(len, 9);
  for (const side of [-1, 1]) {
    const r = new THREE.Mesh(roofGeo, roofMat);
    r.position.set(0, deckY + 14, side * 4);
    r.rotation.x = side * 0.5; r.rotation.y = 0;
    g.add(r);
  }
  // support trusses beneath
  for (let x = -len / 2 + 10; x < len / 2; x += 40) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(2, deckY, 2), wood);
    leg.position.set(x, deckY / 2, 0); g.add(leg);
  }
  // warm lanterns along the bridge
  for (let x = -len / 2 + 14; x < len / 2; x += 28) {
    const lamp = makeGlowSprite(0xffcf87, 5, 0.85); lamp.position.set(x, deckY + 9, 0); g.add(lamp);
  }
  return g;
}

/* simple cloaked broom-rider (for flyers circling the grounds) */
function buildBroomRider(houseColor) {
  const g = new THREE.Group();
  const cloak = new THREE.MeshStandardMaterial({ color: houseColor || 0x14121c, roughness: 0.85 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x3b2a1a, roughness: 0.9 });
  const body = new THREE.Mesh(new THREE.ConeGeometry(1.1, 4.2, 10), cloak); body.rotation.x = Math.PI / 2.3; g.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.8, 12, 12), new THREE.MeshStandardMaterial({ color: 0xe0b48c })); head.position.set(0, 1, 1.2); g.add(head);
  const broom = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 6.5, 6), wood); broom.rotation.x = Math.PI / 2; broom.position.set(0, -0.5, -1); g.add(broom);
  const twig = new THREE.Mesh(new THREE.ConeGeometry(0.9, 2, 8), wood); twig.rotation.x = -Math.PI / 2; twig.position.set(0, -0.5, -4.5); g.add(twig);
  g.add(makeGlowSprite(0xffdd99, 2.2, 0.7));
  return g;
}
function buildFlyers(center, count, radius, baseY, houseColors) {
  const group = new THREE.Group();
  group.position.set(center.x, 0, center.z);
  const members = [];
  for (let i = 0; i < count; i++) {
    const r = buildBroomRider(houseColors ? houseColors[i % houseColors.length] : 0x14121c);
    group.add(r);
    members.push({ r, phase: rand(0, Math.PI * 2), radius: radius + rand(-14, 14), baseY: baseY + rand(-12, 16), speed: rand(0.5, 0.9) * (Math.random() > 0.5 ? 1 : -1), bob: rand(0.6, 1.2) });
  }
  group.userData = { members };
  return group;
}

/* scatter warm lit-window glows around a placed building (glow sprites only — no
   per-building point lights; many dynamic lights tank the framerate) */
function addWarmWindows(world, x, z, radius, topY, count) {
  for (let i = 0; i < count; i++) {
    const a = rand(0, Math.PI * 2);
    const gl = makeGlowSprite(0xffc070, rand(3.5, 5.5), 0.9);
    gl.position.set(x + Math.cos(a) * radius, rand(topY * 0.25, topY * 0.8), z + Math.sin(a) * radius);
    world.add(gl);
  }
}

/* fill the empty grounds with scattered scenery so it doesn't read as a bare plain */
function fillGrounds(world, models) {
  const inLake = (x, z) => {
    const dx = (x - WORLD.lake.x) / 430, dz = (z - WORLD.lake.z) / 310;
    return dx * dx + dz * dz < 1.1;
  };
  const nearCore = (x, z) => Math.hypot(x, z) < 150;
  const ok = (x, z) => !inLake(x, z) && !nearCore(x, z);

  // shared low-poly geometries (cloned meshes share these → cheap)
  const rockGeo = new THREE.IcosahedronGeometry(1, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x5b6474, roughness: 1, flatShading: true });
  const driftGeo = new THREE.SphereGeometry(1, 8, 6);
  const driftMat = new THREE.MeshStandardMaterial({ color: 0xcdd7ea, roughness: 1, flatShading: true });
  const bushGeo = new THREE.IcosahedronGeometry(1, 0);
  const bushMat = new THREE.MeshStandardMaterial({ color: 0x20321f, roughness: 1, flatShading: true });
  const postMat = new THREE.MeshStandardMaterial({ color: 0x1f1a14, roughness: 0.9 });

  // scattered pines across the whole grounds (the main "fill")
  for (let i = 0; i < 38; i++) {
    const x = rand(-950, 950), z = rand(-950, 560);
    if (!ok(x, z)) continue;
    placeClone(world, models.tree, x, z, { scale: rand(0.8, 1.8), rotY: rand(0, 6.28) });
  }
  // boulders / rocks
  for (let i = 0; i < 55; i++) {
    const x = rand(-950, 950), z = rand(-950, 560);
    if (!ok(x, z)) continue;
    const r = new THREE.Mesh(rockGeo, rockMat);
    r.position.set(x, rand(1, 4), z);
    r.scale.set(rand(3, 11), rand(2, 6), rand(3, 11));
    r.rotation.set(rand(0, 6), rand(0, 6), rand(0, 6));
    world.add(r);
  }
  // snow drifts / mounds
  for (let i = 0; i < 50; i++) {
    const x = rand(-950, 950), z = rand(-950, 560);
    if (!ok(x, z)) continue;
    const d = new THREE.Mesh(driftGeo, driftMat);
    d.position.set(x, rand(-1, 1.5), z);
    d.scale.set(rand(8, 22), rand(2.5, 6), rand(8, 22));
    world.add(d);
  }
  // low bushes / shrubs
  for (let i = 0; i < 60; i++) {
    const x = rand(-900, 900), z = rand(-900, 520);
    if (!ok(x, z)) continue;
    const b = new THREE.Mesh(bushGeo, bushMat);
    b.position.set(x, rand(1.5, 3.5), z);
    b.scale.set(rand(3, 7), rand(2.5, 5), rand(3, 7));
    world.add(b);
  }
  // lamp posts with warm glow along the main path routes
  const routes = [
    [WORLD.castle, WORLD.clocktower], [WORLD.clocktower, WORLD.gatehouse],
    [WORLD.gatehouse, WORLD.hagrid], [WORLD.castle, WORLD.quidditch],
    [WORLD.clocktower, WORLD.station], [WORLD.station, WORLD.hogsmeade],
    [WORLD.castle, WORLD.boathouse],
  ];
  let lightBudget = 8;
  for (const [a, b] of routes) {
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const n = Math.max(2, Math.floor(len / 95));
    for (let i = 1; i < n; i++) {
      const t = i / n;
      const lx = a.x + (b.x - a.x) * t + 11, lz = a.z + (b.z - a.z) * t + 11;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.6, 16, 6), postMat);
      pole.position.set(lx, 8, lz); world.add(pole);
      const glow = makeGlowSprite(0xffcf87, 7, 0.9); glow.position.set(lx, 17, lz); world.add(glow); // glow only — no dynamic light

    }
  }
}

function buildWorld(models) {
  const world = new THREE.Group();
  const flyerGroups = [];

  const W = WORLD;
  // ---- stone paths linking the grounds (drawn first, under everything) ----
  world.add(buildPath(W.castle.x, W.castle.z, W.clocktower.x, W.clocktower.z, 22));      // castle → clock tower
  world.add(buildPath(W.clocktower.x, W.clocktower.z, W.gatehouse.x, W.gatehouse.z, 16)); // clock tower → gatehouse
  world.add(buildPath(W.gatehouse.x, W.gatehouse.z, W.hagrid.x, W.hagrid.z, 14));         // gatehouse → Hagrid's
  world.add(buildPath(W.hagrid.x, W.hagrid.z, W.forest.x, W.forest.z, 14));               // Hagrid's → forest
  world.add(buildPath(W.castle.x, W.castle.z, W.quidditch.x, W.quidditch.z, 16));         // castle → Quidditch
  world.add(buildPath(W.clocktower.x, W.clocktower.z, W.station.x, W.station.z, 16));      // clock tower → station
  world.add(buildPath(W.station.x, W.station.z, W.hogsmeade.x, W.hogsmeade.z, 16));        // station → Hogsmeade
  world.add(buildPath(W.castle.x, W.castle.z, W.boathouse.x, W.boathouse.z, 14));         // castle → boathouse

  // ---- the castle (hero) on its crag, with warm-lit windows ----
  let castleObj = placeClone(world, models.castle, W.castle.x, W.castle.z, { rotY: 0 });
  if (!castleObj) { castleObj = buildFallbackCastle(); world.add(castleObj); }
  addWarmWindows(world, W.castle.x, W.castle.z, 95, 130, 12);
  // the ONLY dynamic lights in the scene (2) — warm glow on the hero castle
  const cl1 = new THREE.PointLight(0xffb060, 3, 260, 2); cl1.position.set(W.castle.x, 60, W.castle.z + 40); world.add(cl1);
  const cl2 = new THREE.PointLight(0xffb060, 2.4, 240, 2); cl2.position.set(W.castle.x, 90, W.castle.z - 40); world.add(cl2);

  // ---- Clock Tower, JOINED to the castle by a grand stone viaduct ----
  world.add(buildClockTower(W.clocktower.x, W.clocktower.z));
  world.add(buildStoneViaduct(W.viaductA.x, W.viaductA.z, W.viaductB.x, W.viaductB.z, 34));

  // ---- Gatehouse tower + the covered wooden bridge JOINING clock tower ↔ gatehouse ----
  placeClone(world, models.tower, W.gatehouse.x, W.gatehouse.z, { scale: 1.1 });
  addWarmWindows(world, W.gatehouse.x, W.gatehouse.z, 12, 60, 2, true);
  world.add(buildCoveredBridge(W.bridgeA.x, W.bridgeA.z, W.bridgeB.x, W.bridgeB.z, 52));

  // ---- Hogsmeade Station + the Hogwarts Express viaduct beside it ----
  placeClone(world, models.church, W.station.x, W.station.z, { scale: 0.7, rotY: Math.PI * 0.5 });
  addWarmWindows(world, W.station.x, W.station.z, 16, 34, 3, true);

  // Hogsmeade village: a church + a spread of warmly-lit cottages
  placeClone(world, models.church, WORLD.hogsmeade.x, WORLD.hogsmeade.z, { scale: 1 });
  addWarmWindows(world, WORLD.hogsmeade.x, WORLD.hogsmeade.z, 20, 50, 5, true);
  for (let i = 0; i < 9; i++) {
    const cx = WORLD.hogsmeade.x + rand(-150, 150), cz = WORLD.hogsmeade.z + rand(-130, 140);
    placeClone(world, models.cottage, cx, cz, { scale: rand(0.85, 1.25), rotY: rand(0, Math.PI * 2) });
    addWarmWindows(world, cx, cz, 14, 28, 2, false);
  }

  // Diagon Alley: a longer winding street of varied shops with glowing name signs
  const SHOPS = ["Ollivanders", "Weasleys' Wheezes", "Eeylops Owls", "Flourish & Blotts",
    "Gringotts", "The Leaky Cauldron", "Quality Quidditch", "Honeydukes", "Madam Malkin's", "Zonko's"];
  const alleyModels = [models.cottage, models.church, models.hut];
  let curve = 0;
  for (let i = 0; i < 10; i++) {
    const z = WORLD.alley.z - 230 + i * 48;
    curve += rand(-10, 10);
    const side = i % 2 === 0 ? -1 : 1;
    const bx = WORLD.alley.x + curve + side * 34;
    const m = alleyModels[i % alleyModels.length];
    const sc = m === models.church ? 0.7 : (m === models.hut ? 1.0 : rand(0.8, 1.05));
    placeClone(world, m, bx, z, { scale: sc, rotY: (side < 0 ? Math.PI * 0.5 : -Math.PI * 0.5) + rand(-0.1, 0.1) });
    addWarmWindows(world, bx, z, 12, 26, 3, i % 3 === 0);
    // hanging glowing shop sign facing the street
    const sign = buildShopSign(SHOPS[i % SHOPS.length]);
    sign.position.set(WORLD.alley.x + curve + side * 16, 20, z);
    world.add(sign);
  }
  // lakeside watchtower + boathouse by the shore
  placeClone(world, models.tower, WORLD.towerB.x, WORLD.towerB.z, { scale: 1.1 });
  addWarmWindows(world, WORLD.towerB.x, WORLD.towerB.z, 10, 66, 2, false);
  placeClone(world, models.hut, WORLD.boathouse.x, WORLD.boathouse.z, { scale: 0.9, rotY: Math.PI });
  addWarmWindows(world, WORLD.boathouse.x, WORLD.boathouse.z, 12, 16, 2, true);

  // Hagrid's hut (dome) with a warm window + smoking chimney feel
  placeClone(world, models.hut, WORLD.hagrid.x, WORLD.hagrid.z, { scale: 1.1, rotY: rand(0, Math.PI * 2) });
  addWarmWindows(world, WORLD.hagrid.x, WORLD.hagrid.z, 12, 18, 3, true);

  // The Forbidden Forest: a DENSE, dark patch of pines over a shadowed ground
  const forestGround = new THREE.Mesh(new THREE.CircleGeometry(300, 36),
    new THREE.MeshStandardMaterial({ color: 0x0e1410, roughness: 1 }));
  forestGround.rotation.x = -Math.PI / 2; forestGround.position.set(WORLD.forest.x, -0.2, WORLD.forest.z);
  forestGround.scale.set(1, 0.8, 1); forestGround.receiveShadow = true; world.add(forestGround);
  for (let i = 0; i < 34; i++) {
    placeClone(world, models.tree,
      WORLD.forest.x + rand(-260, 260), WORLD.forest.z + rand(-210, 210),
      { scale: rand(1.2, 2.2), rotY: rand(0, Math.PI * 2) });
  }
  for (let i = 0; i < 8; i++) {
    placeClone(world, models.tree, WORLD.hagrid.x + rand(-120, 120), WORLD.hagrid.z + rand(-100, 100), { scale: rand(0.9, 1.5), rotY: rand(0, 6.28) });
  }

  // The Whomping Willow: one great lone tree
  placeClone(world, models.tree, WORLD.willow.x, WORLD.willow.z, { scale: 2.8, rotY: rand(0, 6.28) });

  // Quidditch pitch + players flying over it
  world.add(buildQuidditch(WORLD.quidditch.x, WORLD.quidditch.z));
  const quidFlyers = buildFlyers(new THREE.Vector3(WORLD.quidditch.x, 0, WORLD.quidditch.z), 7, 55, 40,
    [0x7a0f14, 0x0e5030, 0x123a7a, 0xb08900]);
  world.add(quidFlyers); flyerGroups.push(quidFlyers);

  // flyers circling the castle too
  const castleFlyers = buildFlyers(new THREE.Vector3(WORLD.castle.x, 0, WORLD.castle.z), 4, 130, 110);
  world.add(castleFlyers); flyerGroups.push(castleFlyers);

  // Hogwarts Express
  const express = buildExpress(models, WORLD.express.x, WORLD.express.z);
  world.add(express);

  // fill the grounds with scattered scenery (trees, rocks, drifts, bushes, lamp posts)
  fillGrounds(world, models);

  world.userData.castleTop = new THREE.Box3().setFromObject(castleObj).max.y;
  world.userData.express = express;
  world.userData.flyerGroups = flyerGroups;
  return world;
}

/* animate the moving parts of the world (Express + flyers) */
function updateWorld(world, t) {
  const ex = world.userData && world.userData.express;
  if (ex && ex.userData.trainHolder) {
    const { x0, x1, trainHolder } = ex.userData;
    const span = x1 - x0;
    trainHolder.position.x = x0 + ((t * 26) % span);
  }
  const groups = (world.userData && world.userData.flyerGroups) || [];
  for (const grp of groups) {
    for (const m of grp.userData.members) {
      const ang = t * m.speed + m.phase;
      const x = Math.cos(ang) * m.radius;
      const z = Math.sin(ang) * m.radius;
      const y = m.baseY + Math.sin(t * m.bob + m.phase) * 6;
      m.r.position.set(x, y, z);
      m.r.rotation.y = -ang + Math.PI / 2;
      m.r.rotation.z = Math.sin(t * 0.8 + m.phase) * 0.3;
    }
  }
}

/* ---------------- glow sprite helper ---------------- */
let sharedGlowTex = null;
function glowTex() {
  if (sharedGlowTex) return sharedGlowTex;
  const size = 128;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.4, "rgba(255,255,255,0.65)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  sharedGlowTex = new THREE.CanvasTexture(c);
  return sharedGlowTex;
}
function makeGlowSprite(hexColor, size, opacity = 1) {
  const mat = new THREE.SpriteMaterial({ map: glowTex(), color: hexColor, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity });
  const s = new THREE.Sprite(mat);
  s.scale.set(size, size, 1);
  return s;
}

/* ---------------- sky / stars / moon ---------------- */
function createStarField(count = 1000, radius = 700) {
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const r = radius * rand(0.55, 1);
    const theta = rand(0, Math.PI * 2);
    const phi = Math.acos(rand(-0.1, 0.95));
    positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = Math.abs(r * Math.cos(phi)) + 30;
    positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({ color: 0xffffff, size: 1.8, map: glowTex(), transparent: true, depthWrite: false, opacity: 0.85, sizeAttenuation: false });
  return new THREE.Points(geo, mat);
}

function buildSkyDome() {
  const geo = new THREE.SphereGeometry(1400, 24, 16);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const top = new THREE.Color(0x060b18);
  const mid = new THREE.Color(0x0f1b33);
  const horizon = new THREE.Color(0x2b3a54);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const ny = clamp(pos.getY(i) / 1400, -1, 1);
    tmp.copy(ny > 0.05 ? mid.clone().lerp(top, clamp(ny * 1.1, 0, 1)) : horizon.clone().lerp(mid, clamp((ny + 0.3) / 0.35, 0, 1)));
    colors[i * 3] = tmp.r; colors[i * 3 + 1] = tmp.g; colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false });
  return new THREE.Mesh(geo, mat);
}

function buildSkyRig() {
  const rig = new THREE.Group();
  rig.add(buildSkyDome());
  rig.add(createStarField());
  const moonCore = new THREE.Mesh(new THREE.SphereGeometry(9, 20, 20), new THREE.MeshBasicMaterial({ color: 0xeaf1ff }));
  moonCore.position.set(260, 190, -420);
  rig.add(moonCore);
  const moonGlow = makeGlowSprite(0xcfe0ff, 150, 0.95); moonGlow.position.copy(moonCore.position); rig.add(moonGlow);
  const moonHalo = makeGlowSprite(0x6f8cc4, 300, 0.5); moonHalo.position.copy(moonCore.position); rig.add(moonHalo);
  const moonRay = makeGlowSprite(0x4a63a0, 520, 0.3); moonRay.position.copy(moonCore.position); rig.add(moonRay);
  return rig;
}

/* ---------------- snow + sparkle particle rigs ---------------- */
function createSnowRig(count = 420, half = 80, topY = 75, bottomY = -5) {
  const rig = new THREE.Group();
  const positions = new Float32Array(count * 3);
  const speeds = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    positions[i * 3] = rand(-half, half);
    positions[i * 3 + 1] = rand(bottomY, topY);
    positions[i * 3 + 2] = rand(-half, half);
    speeds[i] = rand(4, 11);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({ color: 0xffffff, size: 0.55, map: glowTex(), transparent: true, depthWrite: false, opacity: 0.95, sizeAttenuation: true });
  const points = new THREE.Points(geo, mat);
  rig.add(points);
  rig.userData = { points, speeds, half, topY, bottomY };
  return rig;
}
function updateSnowRig(rig, dt) {
  const { points, speeds, half, topY, bottomY } = rig.userData;
  const pos = points.geometry.attributes.position;
  for (let i = 0; i < speeds.length; i++) {
    let y = pos.getY(i) - speeds[i] * dt;
    let x = pos.getX(i) + Math.sin((y + i) * 0.08) * 0.03;
    if (y < bottomY) { y = topY; x = rand(-half, half); pos.setZ(i, rand(-half, half)); }
    pos.setY(i, y); pos.setX(i, x);
  }
  pos.needsUpdate = true;
}

function createSparkleRig(count = 150, half = 65, topY = 48, bottomY = -2) {
  const rig = new THREE.Group();
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const speeds = new Float32Array(count);
  const palette = [new THREE.Color(0xffd98a), new THREE.Color(0xc79bff), new THREE.Color(0x9fd9ff)];
  for (let i = 0; i < count; i++) {
    positions[i * 3] = rand(-half, half);
    positions[i * 3 + 1] = rand(bottomY, topY);
    positions[i * 3 + 2] = rand(-half, half);
    speeds[i] = rand(1.5, 4);
    const c = palette[Math.floor(rand(0, palette.length))];
    colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const mat = new THREE.PointsMaterial({ size: 1.5, map: glowTex(), transparent: true, depthWrite: false, vertexColors: true, blending: THREE.AdditiveBlending, opacity: 0.85, sizeAttenuation: true });
  const points = new THREE.Points(geo, mat);
  rig.add(points);
  rig.userData = { points, speeds, half, topY, bottomY };
  return rig;
}
function updateSparkleRig(rig, dt, t) {
  const { points, speeds, half, topY, bottomY } = rig.userData;
  const pos = points.geometry.attributes.position;
  for (let i = 0; i < speeds.length; i++) {
    let y = pos.getY(i) + speeds[i] * dt * 0.6;
    let x = pos.getX(i) + Math.sin(t * 0.7 + i) * 0.03;
    if (y > topY) { y = bottomY; x = rand(-half, half); pos.setZ(i, rand(-half, half)); }
    pos.setY(i, y); pos.setX(i, x);
  }
  pos.needsUpdate = true;
  points.material.opacity = 0.65 + Math.sin(t * 2) * 0.2;
}

/* ---------------- drifting ground mist (big soft sprites near the ground) ---------------- */
function createMistRig(count = 6, half = 180) {
  const rig = new THREE.Group();
  const puffs = [];
  for (let i = 0; i < count; i++) {
    const s = makeGlowSprite(0xaebdd8, rand(90, 170), rand(0.05, 0.14));
    s.position.set(rand(-half, half), rand(3, 16), rand(-half, half));
    rig.add(s);
    puffs.push({ s, sp: rand(2, 6) * (Math.random() > 0.5 ? 1 : -1), half, baseOp: s.material.opacity, phase: rand(0, 6.28) });
  }
  rig.userData = { puffs };
  return rig;
}
function updateMistRig(rig, dt, t) {
  for (const p of rig.userData.puffs) {
    p.s.position.x += p.sp * dt;
    if (p.s.position.x > p.half) p.s.position.x = -p.half;
    if (p.s.position.x < -p.half) p.s.position.x = p.half;
    p.s.material.opacity = p.baseOp * (0.6 + Math.sin(t * 0.4 + p.phase) * 0.4);
  }
}

/* ---------------- procedural fallback textures + materials ---------------- */
function makeStoneTexture() {
  const W = 256, H = 256;
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#2a2f4a"; ctx.fillRect(0, 0, W, H);
  const rows = 9, bh = H / rows;
  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * 32, bw = 64;
    for (let x = -bw; x < W + bw; x += bw) {
      ctx.fillStyle = `rgb(${60 + Math.floor(rand(-14, 20))},${66 + Math.floor(rand(-14, 22))},${96 + Math.floor(rand(-16, 26))})`;
      ctx.fillRect(x + offset + 1.5, r * bh + 1.5, bw - 3, bh - 3);
      ctx.fillStyle = "rgba(150,160,200,0.10)";
      ctx.fillRect(x + offset + 1.5, r * bh + 1.5, bw - 3, 2);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace; tex.repeat.set(3, 4);
  return tex;
}
const _stoneTex = makeStoneTexture();
const fbStoneMat = new THREE.MeshStandardMaterial({ map: _stoneTex, color: 0x9098b8, roughness: 0.85, metalness: 0.08, emissive: 0x0e0f2a, emissiveIntensity: 0.2 });
const fbRoofMat = new THREE.MeshStandardMaterial({ color: 0x3a3f66, roughness: 0.7, emissive: 0x0a0b22, emissiveIntensity: 0.18 });
const woodMat = new THREE.MeshStandardMaterial({ color: 0x4a3622, roughness: 0.9 });

/* ---------------- fallback castle (simple placeholder) ---------------- */
function buildFallbackCastle() {
  const group = new THREE.Group();
  const specs = [
    { x: -60, z: 10, r: 9, h: 58, roof: "cone" },
    { x: -32, z: -5, r: 13, h: 92, roof: "cren" },
    { x: 0, z: 14, r: 16, h: 124, roof: "cone", flag: true },
    { x: 34, z: -6, r: 11, h: 78, roof: "cren" },
    { x: 64, z: 8, r: 8, h: 52, roof: "cone" },
  ];
  for (const s of specs) {
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(s.r, s.r * 1.1, s.h, 16), fbStoneMat);
    tower.position.set(s.x, s.h / 2, s.z); group.add(tower);
    if (s.roof === "cone") {
      const roof = new THREE.Mesh(new THREE.ConeGeometry(s.r * 1.25, s.r * 1.6, 16), fbRoofMat);
      roof.position.set(s.x, s.h + s.r * 0.8, s.z); group.add(roof);
    } else {
      const teeth = Math.max(6, Math.floor((2 * Math.PI * s.r) / 4));
      for (let i = 0; i < teeth; i++) {
        const a = (i / teeth) * Math.PI * 2;
        const m = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.6, 2.2), fbStoneMat);
        m.position.set(s.x + Math.cos(a) * s.r, s.h + 1.3, s.z + Math.sin(a) * s.r);
        m.rotation.y = -a; group.add(m);
      }
    }
    const winRows = Math.floor(s.h / 14);
    for (let r = 1; r < winRows; r++) {
      if (Math.random() > 0.5) continue;
      const a = rand(-1.1, 1.1);
      const glow = makeGlowSprite(0xffb347, 5, 1);
      glow.position.set(s.x + Math.sin(a) * s.r * 1.03, r * 14, s.z - Math.cos(a) * s.r * 1.03);
      group.add(glow);
    }
  }
  return group;
}

/* ---------------- fallback character ---------------- */
const HOUSE_COLORS = [0x6d0f14, 0x0e4d2b, 0x13265e, 0x8a5a00, 0x4a2a6b, 0x6b1a3a];
function buildFallbackCharacter(houseColor) {
  const g = new THREE.Group();
  const cloakMat = new THREE.MeshStandardMaterial({ color: houseColor, roughness: 0.85 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xe0b48c, roughness: 0.6 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x15121f, roughness: 0.85 });
  const robe = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 2.0, 5, 12), cloakMat); robe.position.y = 2.5; g.add(robe);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.85, 14, 14), skinMat); head.position.y = 5.6; g.add(head);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 0.2, 14), darkMat); brim.position.y = 6.25; g.add(brim);
  const cone = new THREE.Mesh(new THREE.ConeGeometry(1.1, 2.4, 14), darkMat); cone.position.y = 7.5; g.add(cone);
  const arm = new THREE.Group(); arm.position.set(1.4, 4.4, 0.2);
  const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 2.6, 8), cloakMat); upper.position.y = 1.0; arm.add(upper);
  const wand = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.16, 2.6, 6), woodMat); wand.position.y = 3.3; arm.add(wand);
  const tip = makeGlowSprite(0xfff1c0, 4.5, 1); tip.position.y = 4.7; arm.add(tip);
  arm.rotation.z = -0.5; g.add(arm);
  g.userData = { arm, tip };
  return g;
}

/* ---------------- crowd (uses model if provided, else fallback figures) ---------------- */
function buildCrowd(center, charModelScene, count = 16, arcRadius = 32) {
  const group = new THREE.Group();
  group.position.copy(center);
  const members = [];
  let lightBudget = 4;
  for (let i = 0; i < count; i++) {
    const spread = (i / (count - 1) - 0.5);
    const ang = spread * Math.PI * 0.9;
    const r = arcRadius + rand(-5, 5);
    const x = Math.sin(ang) * r;
    const z = Math.cos(ang) * r * 0.5 + rand(-4, 4);

    // figure keeps its own grounding transform; holder handles placement/scale/bob
    let figure, tip = null, arm = null;
    if (charModelScene) {
      figure = SkeletonUtils.clone(charModelScene);   // correct clone for rigged models
    } else {
      figure = buildFallbackCharacter(HOUSE_COLORS[i % HOUSE_COLORS.length]);
      arm = figure.userData.arm; tip = figure.userData.tip;
    }
    const holder = new THREE.Group();
    holder.add(figure);
    holder.scale.setScalar(rand(0.9, 1.12));
    holder.position.set(x, 0, z);
    holder.rotation.y = -ang + Math.PI + rand(-0.2, 0.2);
    group.add(holder);

    // floating wand-light above each figure (subtle)
    const wandLight = makeGlowSprite(0xfff1c0, 2.6, 0.85);
    wandLight.position.set(x + 1.2, 8, z);
    group.add(wandLight);

    if (lightBudget > 0 && i % 6 === 0) {
      const light = new THREE.PointLight(0xffdca0, 2.4, 30, 2);
      light.position.set(x, 9, z); group.add(light); lightBudget--;
    }
    members.push({ holder, arm, tip, wandLight, phase: rand(0, Math.PI * 2), bob: rand(1.4, 2.4), armPhase: rand(0, Math.PI * 2) });
  }
  group.userData = { members };
  return group;
}
function updateCrowd(crowd, t) {
  if (!crowd) return;
  for (const mem of crowd.userData.members) {
    mem.holder.position.y = Math.abs(Math.sin(t * mem.bob + mem.phase)) * 0.8;
    if (mem.arm) mem.arm.rotation.z = -0.5 + Math.sin(t * mem.bob * 1.3 + mem.armPhase) * 0.45;
    const pulse = 0.55 + Math.sin(t * 5 + mem.phase) * 0.25;
    if (mem.tip) { mem.tip.material.opacity = pulse; const s = 3 + pulse * 1.5; mem.tip.scale.set(s, s, 1); }
    mem.wandLight.material.opacity = pulse;
    const ws = 2.4 + pulse * 1.4; mem.wandLight.scale.set(ws, ws, 1);
  }
}

/* ---------------- ground ---------------- */
function buildGround() {
  const group = new THREE.Group();
  const snowMat = new THREE.MeshStandardMaterial({ color: 0xaeb9d6, roughness: 1 });
  // rolling snowy terrain — flat near the castle grounds, hills farther out
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000, 140, 140), snowMat);
  const pos = ground.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i); // plane local (becomes world x,z after rotation)
    const dist = Math.sqrt(x * x + y * y);
    const flat = Math.max(0, Math.min(1, (dist - 1100) / 700)); // flat over the grounds, hills only far away
    const h = (Math.sin(x * 0.0042) * Math.cos(y * 0.0037) * 40 +
               Math.sin(x * 0.0015 + 2) * Math.cos(y * 0.0019) * 90) * flat;
    pos.setZ(i, h);
  }
  ground.geometry.computeVertexNormals();
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.4; ground.receiveShadow = true;
  group.add(ground);
  // The Great Lake — a real planar reflection so the castle mirrors in the water
  // natural, irregular lake outline (not a square) using a Catmull-Rom shape
  const lakePts = [];
  const N = 16;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    const r = 300 * (1 + Math.sin(a * 3 + 1) * 0.12 + Math.cos(a * 2) * 0.1);
    lakePts.push(new THREE.Vector2(Math.cos(a) * r * 1.35, Math.sin(a) * r * 0.9));
  }
  const lakeShape = new THREE.Shape(lakePts);
  lakeShape.autoClose = true;
  const lakeGeo = new THREE.ShapeGeometry(lakeShape, 48);
  // cheap reflective water (uses the scene environment map, not a live re-render)
  const lake = new THREE.Mesh(lakeGeo, new THREE.MeshStandardMaterial({
    color: 0x0c1a2c, metalness: 0.85, roughness: 0.14, envMapIntensity: 1.1,
  }));
  lake.rotation.x = -Math.PI / 2;
  lake.position.set(WORLD.lake.x, 0.05, WORLD.lake.z);
  group.add(lake);
  // soft dark shoreline ring to blend lake into the snow
  const shore = new THREE.Mesh(new THREE.CircleGeometry(430, 48),
    new THREE.MeshStandardMaterial({ color: 0x152232, roughness: 1 }));
  shore.rotation.x = -Math.PI / 2; shore.position.set(WORLD.lake.x, -0.15, WORLD.lake.z);
  shore.scale.set(1.35, 0.92, 1); group.add(shore);
  return group;
}

/* ---------------- renderer / composer ---------------- */
function makeRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.25));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.98; // moodier, film-like
  renderer.shadowMap.enabled = false; // shadows off for smooth fps
  return renderer;
}
function makeComposer(renderer, scene, camera) {
  const W = window.innerWidth, H = window.innerHeight;
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(W, H), 0.38, 0.5, 0.85));
  composer.addPass(new SMAAPass(W * renderer.getPixelRatio(), H * renderer.getPixelRatio())); // cheap anti-aliasing
  composer.addPass(new OutputPass());
  return composer;
}
function setEnvironment(renderer, scene) {
  // image-based lighting so imported PBR (.glb) materials render properly
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
}
function baseLights(scene) {
  // cold, moonlit palette
  scene.add(new THREE.AmbientLight(0x2e3a58, 0.6));
  scene.add(new THREE.HemisphereLight(0x8fa6d8, 0x10182c, 0.6));
  const moonLight = new THREE.DirectionalLight(0xbcd0ff, 1.45);
  moonLight.position.set(180, 260, 120);
  scene.add(moonLight);
}

/* ============================================================
   INTRO — camera flythrough
   ============================================================ */
const introState = { running: true };

function initIntroScene() {
  const canvas = document.getElementById("intro-canvas");
  const renderer = makeRenderer(canvas);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b1322);
  scene.fog = new THREE.FogExp2(0x16243c, 0.00075); // cold mist over the grounds

  const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.5, 4000);
  const composer = makeComposer(renderer, scene, camera);

  setEnvironment(renderer, scene);
  baseLights(scene);
  scene.add(buildGround());

  const skyRig = buildSkyRig(); scene.add(skyRig);
  const snowRig = createSnowRig(); scene.add(snowRig);
  const sparkleRig = createSparkleRig(); scene.add(sparkleRig);
  const mistRig = createMistRig(); scene.add(mistRig);

  let crowd = null, world = null;
  let tourClock = null;
  let estab = null, povCurve = null, povEnd = null, finaleCam = null, finaleLook = null, povPlaces = null;
  let onReady = null;
  const captionEl = document.getElementById("intro-caption");

  // cinematic phases (seconds): slow establishing -> POV fly-through -> finale
  const P1 = 11, P2 = 17, P3 = 6;
  const totalMs = (P1 + P2 + P3) * 1000;
  const finaleAt = (P1 + P2) * 1000;

  getModels().then((models) => {
    world = buildWorld(models);
    scene.add(world);
    const top = world.userData.castleTop || 110;

    crowd = buildCrowd(new THREE.Vector3(WORLD.courtyard.x, 0, WORLD.courtyard.z), models.character, 18, 34);
    scene.add(crowd);

    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    const W = WORLD;

    // PHASE 1 — establishing shots (video 1): wide over the lake, crane up, side sweep
    estab = [
      { cam: V(0, 50, W.lake.z + 440),      look: V(0, top * 0.4, 0) },
      { cam: V(20, top * 1.05, 450),        look: V(0, top * 0.58, 0) },
      { cam: V(-440, top * 0.8, 380),       look: V(0, top * 0.5, 0) },
    ];

    // PHASE 2 — POV fly-through: a coherent swoop over the connected grounds
    const povPts = [
      V(-440, top * 0.8, 380),                 // from establishing (SW, over the lake)
      V(-200, 110, 300),                        // approach castle from the lake
      V(90, top * 0.6, 170),                    // sweep low over the front courtyard
      V(40, top * 1.05, -10),                   // rise up and over the castle
      V(-20, 150, -190),                        // descend north over the viaduct + clock tower
      V(170, 95, -340),                         // follow the covered bridge to the gatehouse
      V(W.hagrid.x + 60, 72, W.hagrid.z + 120), // down to Hagrid's hut (east)
      V(W.forest.x - 130, 100, W.forest.z + 120), // over the Forbidden Forest
      V(250, 140, -230),                        // rise and bank back west over the grounds
      V(W.quidditch.x + 150, 95, W.quidditch.z + 140), // the Quidditch pitch (west)
      V(-240, 120, 130),                        // swing back toward the castle & lake
      V(40, 165, W.lake.z + 300),               // rise over the lake for the finale
    ];
    povCurve = new THREE.CatmullRomCurve3(povPts, false, "catmullrom", 0.5);
    povEnd = povPts[povPts.length - 1];

    // PHASE 3 — finale: pull back across the lake, fireworks over the castle
    finaleCam = V(40, top * 0.85 + 30, W.lake.z + 440);
    finaleLook = V(0, top * 0.5, 0);

    // named places for POV captions (nearest one to the camera is shown)
    povPlaces = [
      { x: W.clocktower.x, z: W.clocktower.z, name: "The Clock Tower" },
      { x: (W.bridgeA.x + W.bridgeB.x) / 2, z: (W.bridgeA.z + W.bridgeB.z) / 2, name: "The Covered Bridge" },
      { x: W.gatehouse.x, z: W.gatehouse.z, name: "The Gatehouse" },
      { x: W.hagrid.x, z: W.hagrid.z, name: "Hagrid's Hut" },
      { x: W.forest.x, z: W.forest.z, name: "The Forbidden Forest" },
      { x: W.quidditch.x, z: W.quidditch.z, name: "The Quidditch Pitch" },
      { x: W.willow.x, z: W.willow.z, name: "The Whomping Willow" },
    ];

    tourClock = new THREE.Clock();
    window.__ready = true; // debug hooks for automated verification
    window.__seek = (sec) => { tourClock.getElapsedTime(); tourClock.elapsedTime = sec; tourClock.oldTime = performance.now(); };
    if (onReady) onReady({ finaleAt, totalMs });
    document.getElementById("loading-note").classList.add("hide");
  });

  function resize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    composer.setSize(window.innerWidth, window.innerHeight);
  }
  resize();
  window.addEventListener("resize", resize);

  const clock = new THREE.Clock();
  const lookPos = new THREE.Vector3();
  const aheadA = new THREE.Vector3(), aheadB = new THREE.Vector3();
  const tan1 = new THREE.Vector3(), tan2 = new THREE.Vector3();
  let curCaption = "";

  function setCaption(text) {
    if (text) {
      if (text !== curCaption) { captionEl.textContent = text; curCaption = text; }
      captionEl.classList.add("show");
    } else {
      captionEl.classList.remove("show");
    }
  }
  function nearestPlace(pos) {
    let best = null, bd = 320 * 320;
    for (const p of povPlaces) {
      const dx = pos.x - p.x, dz = pos.z - p.z, d = dx * dx + dz * dz;
      if (d < bd) { bd = d; best = p.name; }
    }
    return best || "";
  }

  function frame() {
    if (!introState.running) return;
    requestAnimationFrame(frame);
    const dt = Math.min(clock.getDelta(), 0.05);
    const elapsed = clock.elapsedTime;

    if (!tourClock) {
      camera.position.set(Math.cos(elapsed * 0.12) * 360, 150, Math.sin(elapsed * 0.12) * 360);
      camera.lookAt(0, 60, 0);
    } else {
      const te = tourClock.getElapsedTime();
      if (te < P1) {
        // establishing: slow lerp through the wide keyframes
        const s = (te / P1) * (estab.length - 1);
        const i = Math.min(Math.floor(s), estab.length - 2);
        const f = s - i, e = f * f * (3 - 2 * f);
        camera.position.lerpVectors(estab[i].cam, estab[i + 1].cam, e);
        camera.position.y += Math.sin(elapsed * 0.6) * 0.4;
        lookPos.lerpVectors(estab[i].look, estab[i + 1].look, e);
        camera.lookAt(lookPos);
        setCaption(te < 5.4 ? "Hogwarts Castle" : (te >= 5.8 ? "Hogwarts School of Witchcraft and Wizardry" : ""));
      } else if (te < P1 + P2) {
        // POV fly-through: look along the path and bank into turns
        const u = clamp((te - P1) / P2, 0, 1);
        camera.position.copy(povCurve.getPointAt(u));
        aheadA.copy(povCurve.getPointAt(clamp(u + 0.02, 0, 1)));
        aheadB.copy(povCurve.getPointAt(clamp(u + 0.05, 0, 1)));
        lookPos.copy(aheadA);
        camera.lookAt(lookPos);
        tan1.copy(aheadA).sub(camera.position);
        tan2.copy(aheadB).sub(aheadA);
        const turn = tan1.x * tan2.z - tan1.z * tan2.x;
        camera.rotateZ(clamp(-turn * 0.0006, -0.32, 0.32));
        setCaption(nearestPlace(camera.position));
      } else {
        // finale: ease back across the lake
        const m = clamp((te - P1 - P2) / P3, 0, 1), e = m * m * (3 - 2 * m);
        camera.position.lerpVectors(povEnd, finaleCam, e);
        camera.lookAt(finaleLook);
        setCaption("");
      }
    }

    skyRig.position.set(camera.position.x, 0, camera.position.z);
    snowRig.position.set(camera.position.x, 0, camera.position.z);
    sparkleRig.position.set(camera.position.x, 0, camera.position.z);
    mistRig.position.set(camera.position.x, 0, camera.position.z);
    updateSnowRig(snowRig, dt);
    updateSparkleRig(sparkleRig, dt, elapsed);
    updateMistRig(mistRig, dt, elapsed);
    updateCrowd(crowd, elapsed);
    if (world) updateWorld(world, elapsed);

    composer.render();
  }
  requestAnimationFrame(frame);

  return {
    renderer,
    onReady: (cb) => { onReady = cb; },
  };
}

/* finale fireworks overlay (2D) on top of the intro WebGL canvas */
function initIntroFireworks(fireAt, duration) {
  const canvas = document.getElementById("intro-fx-canvas");
  const ctx = canvas.getContext("2d");
  let W, H, parts = [];
  function resize() { W = canvas.width = window.innerWidth; H = canvas.height = window.innerHeight; }
  resize();
  window.addEventListener("resize", resize);
  function burst() {
    const colors = ["#ffd369", "#ff8f6b", "#8fc7ff", "#c79bff", "#ffffff"];
    const color = colors[Math.floor(rand(0, colors.length))];
    const cx = rand(W * 0.2, W * 0.8), cy = rand(H * 0.16, H * 0.5);
    for (let i = 0; i < 44; i++) {
      const a = (Math.PI * 2 * i) / 44, sp = rand(1.5, 4.4);
      parts.push({ x: cx, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1, color });
    }
  }
  let burstTimer = null;
  setTimeout(() => {
    burstTimer = setInterval(() => { if (Math.random() < 0.8) burst(); }, 520);
    setTimeout(() => clearInterval(burstTimer), duration);
  }, fireAt);
  function loop() {
    ctx.clearRect(0, 0, W, H);
    parts.forEach((p) => {
      p.x += p.vx; p.y += p.vy; p.vy += 0.025; p.life -= 0.012;
      ctx.globalAlpha = Math.max(p.life, 0); ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, 2.3, 0, Math.PI * 2); ctx.fill();
    });
    ctx.globalAlpha = 1;
    parts = parts.filter((p) => p.life > 0);
    if (introState.running || parts.length) requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
}

/* ============================================================
   CAPTIONS + TRANSITION
   ============================================================ */
(function runIntro() {
  const introScreen = document.getElementById("intro-screen");
  const homePage = document.getElementById("home-page");
  const skipBtn = document.getElementById("skip-btn");
  const captionEl = document.getElementById("intro-caption");
  const finaleEl = document.getElementById("intro-finale");
  const timers = [];

  const intro = initIntroScene();
  const introRenderer = intro.renderer;

  function showCaption(text, showAt, hideAt) {
    timers.push(setTimeout(() => { captionEl.textContent = text; captionEl.classList.add("show"); }, showAt));
    timers.push(setTimeout(() => { captionEl.classList.remove("show"); }, hideAt));
  }

  // captions are driven by the camera inside the scene; here we just time the finale + exit
  intro.onReady(({ finaleAt, totalMs }) => {
    timers.push(setTimeout(() => finaleEl.classList.add("show"), finaleAt + 700));
    timers.push(setTimeout(() => { if (window.__audioFinale) window.__audioFinale(); }, finaleAt));
    initIntroFireworks(finaleAt, 6000);
    timers.push(setTimeout(goHome, totalMs + 2000));
  });

  function goHome() {
    if (!introState.running) return;
    introState.running = false;
    timers.forEach(clearTimeout);
    introScreen.classList.add("fade-out");
    homePage.classList.add("visible");
    initHomeScene();
    maybeShowModelNote();
    setTimeout(() => { introScreen.style.display = "none"; introRenderer.dispose(); }, 1800);
  }
  skipBtn.addEventListener("click", goHome);

  // safety: if models never load, still advance after a while
  timers.push(setTimeout(goHome, 40000));
})();

function maybeShowModelNote() {
  if (!usedFallback) return;
  const note = document.getElementById("model-note");
  note.classList.add("show");
  document.getElementById("model-note-close").addEventListener("click", () => note.classList.remove("show"));
}

/* ============================================================
   HOME PAGE — continuous orbiting 3D background
   ============================================================ */
let homeInitialized = false;
function initHomeScene() {
  if (homeInitialized) return;
  homeInitialized = true;

  const canvas = document.getElementById("bg-canvas");
  const renderer = makeRenderer(canvas);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b1322);
  scene.fog = new THREE.FogExp2(0x16243c, 0.0016);

  const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.5, 2000);
  const composer = makeComposer(renderer, scene, camera);

  setEnvironment(renderer, scene);
  baseLights(scene);
  scene.add(buildGround());

  const skyRig = buildSkyRig(); scene.add(skyRig);
  const snowRig = createSnowRig(520, 55, 55, -5); scene.add(snowRig);
  const sparkleRig = createSparkleRig(110, 55, 48, -2); scene.add(sparkleRig);
  const mistRig = createMistRig(); scene.add(mistRig);

  let crowd = null, world = null;
  let castleTop = 110;
  getModels().then((models) => {
    world = buildWorld(models);
    scene.add(world);
    castleTop = world.userData.castleTop || 110;
    crowd = buildCrowd(new THREE.Vector3(WORLD.courtyard.x, 0, WORLD.courtyard.z), models.character, 18, 34);
    scene.add(crowd);
    if (usedFallback) maybeShowModelNote();
  });

  function resize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    composer.setSize(window.innerWidth, window.innerHeight);
  }
  resize();
  window.addEventListener("resize", resize);

  const clock = new THREE.Clock();
  function frame() {
    requestAnimationFrame(frame);
    const dt = Math.min(clock.getDelta(), 0.05);
    const t = clock.elapsedTime;
    const angle = t * 0.05;
    const lookY = castleTop * 0.5 + 6;
    // wider orbit so the castle + surrounding village/towers are all in view
    camera.position.set(Math.cos(angle) * 230, lookY + 55 + Math.sin(t * 0.15) * 4, Math.sin(angle) * 230);
    camera.lookAt(0, lookY * 0.8, 0);

    skyRig.position.set(camera.position.x, 0, camera.position.z);
    snowRig.position.set(camera.position.x, 0, camera.position.z);
    sparkleRig.position.set(camera.position.x, 0, camera.position.z);
    mistRig.position.set(camera.position.x, 0, camera.position.z);
    updateSnowRig(snowRig, dt);
    updateSparkleRig(sparkleRig, dt, t);
    updateMistRig(mistRig, dt, t);
    updateCrowd(crowd, t);
    if (world) updateWorld(world, t);

    composer.render();
  }
  requestAnimationFrame(frame);
}

/* ============================================================
   HOME PAGE — 2D fireworks overlay + UI
   ============================================================ */
(function initHomeUI() {
  const fxCanvas = document.getElementById("fx-canvas");
  const fx = fxCanvas.getContext("2d");
  let W, H, fireworks = [];
  function resize() { W = fxCanvas.width = window.innerWidth; H = fxCanvas.height = window.innerHeight; }
  resize();
  window.addEventListener("resize", resize);

  function spawnFirework(x, y) {
    const colors = ["#ffd369", "#ff6b6b", "#6bc5ff", "#b98bff", "#7bffb0", "#ffffff"];
    const color = colors[Math.floor(rand(0, colors.length))];
    for (let i = 0; i < 46; i++) {
      const a = (Math.PI * 2 * i) / 46, sp = rand(1.6, 4.6);
      fireworks.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1, color });
    }
  }
  function fxFrame() {
    fx.clearRect(0, 0, W, H);
    fireworks.forEach((p) => {
      p.x += p.vx; p.y += p.vy; p.vy += 0.03; p.life -= 0.012;
      fx.globalAlpha = Math.max(p.life, 0); fx.fillStyle = p.color;
      fx.beginPath(); fx.arc(p.x, p.y, 2.4, 0, Math.PI * 2); fx.fill();
    });
    fx.globalAlpha = 1;
    fireworks = fireworks.filter((p) => p.life > 0);
    requestAnimationFrame(fxFrame);
  }
  requestAnimationFrame(fxFrame);

  function randomFirework() {
    spawnFirework(rand(W * 0.15, W * 0.85), rand(H * 0.12, H * 0.45));
    setTimeout(randomFirework, rand(2200, 4200));
  }
  setTimeout(randomFirework, 2500);

  document.getElementById("celebrate-btn").addEventListener("click", () => {
    for (let i = 0; i < 4; i++) setTimeout(() => spawnFirework(rand(W * 0.2, W * 0.8), rand(H * 0.15, H * 0.5)), i * 220);
    if (window.__audioFinale) window.__audioFinale();
  });

  const wishes = [
    "“Mischief Managed on 2026 — here's to new spells, new adventures, and new beginnings.”",
    "“May this year bring you courage like Gryffindor, wisdom like Ravenclaw, loyalty like Hufflepuff, and ambition like Slytherin.”",
    "“Here's to a year as bright as a Patronus and as magical as the Great Hall at midnight.”",
    "“Wishing you twelve months of wonder, wrapped in starlight and falling snow.”",
  ];
  let wi = 0;
  const wishEl = document.getElementById("wish-text");
  setInterval(() => {
    wishEl.style.opacity = 0;
    setTimeout(() => { wi = (wi + 1) % wishes.length; wishEl.textContent = wishes[wi]; wishEl.style.opacity = 1; }, 400);
  }, 5000);
})();

/* ============================================================
   AMBIENT AUDIO — synthesized (no files): wind + magical pad + finale chime
   ============================================================ */
(function initAudio() {
  const btn = document.getElementById("sound-toggle");
  let ctx = null, master = null, started = false, on = false;

  function build() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);

    // wind: looping white noise through a slow-moving low-pass filter
    const dur = 4;
    const buf = ctx.createBuffer(1, ctx.sampleRate * dur, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource(); noise.buffer = buf; noise.loop = true;
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 480; lp.Q.value = 0.7;
    const windGain = ctx.createGain(); windGain.gain.value = 0.16;
    noise.connect(lp); lp.connect(windGain); windGain.connect(master); noise.start();
    // gently sweep the wind filter
    setInterval(() => { if (ctx) lp.frequency.setTargetAtTime(300 + Math.random() * 500, ctx.currentTime, 2); }, 2500);

    // soft magical pad: a quiet sustained minor chord (detuned sines)
    const chord = [130.81, 196.0, 246.94, 329.63]; // C3 G3 B3 E4
    chord.forEach((f, i) => {
      const o = ctx.createOscillator(); o.type = "sine"; o.frequency.value = f; o.detune.value = (i - 1.5) * 4;
      const g = ctx.createGain(); g.gain.value = 0.03;
      const trem = ctx.createOscillator(); trem.type = "sine"; trem.frequency.value = 0.08 + i * 0.03;
      const tg = ctx.createGain(); tg.gain.value = 0.015;
      trem.connect(tg); tg.connect(g.gain); trem.start();
      o.connect(g); g.connect(master); o.start();
    });
  }

  function setOn(v) {
    on = v;
    if (on && !started) { build(); started = true; }
    if (ctx && ctx.state === "suspended") ctx.resume();
    if (master) master.gain.setTargetAtTime(on ? 0.9 : 0, ctx.currentTime, 0.6);
    btn.textContent = on ? "🔊" : "🔈";
  }

  btn.addEventListener("click", () => setOn(!on));

  // finale: a shimmering bell chime
  window.__audioFinale = function () {
    if (!on || !ctx) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      const o = ctx.createOscillator(); o.type = "triangle"; o.frequency.value = f;
      const g = ctx.createGain(); g.gain.value = 0;
      o.connect(g); g.connect(master);
      const t0 = ctx.currentTime + i * 0.18;
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(0.22, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 2.2);
      o.start(t0); o.stop(t0 + 2.4);
    });
  };
})();
