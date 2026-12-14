import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import './style.css';

const canvas = document.querySelector('#world');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.useLegacyLights = false;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xb5c5cc, 0.00024);

const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.1, 2400);
camera.rotation.order = 'YXZ';

const worldSize = 1800;
const segments = 220;
const heights = new Float32Array((segments + 1) * (segments + 1));

// Stylized Japan coastline. Coordinates are world-space x/z points; north is negative z.
const japanPolygons = {
  hokkaido: [
    [-290,-760],[ -220,-790],[ -130,-780],[ -55,-735],[ 20,-700],
    [75,-640],[55,-575],[95,-535],[50,-485],[-35,-470],[-115,-500],
    [-175,-545],[-225,-610],[-270,-680]
  ],
  honshu: [
    [-700,590],[-610,650],[-520,620],[-450,555],[-390,480],[-330,410],
    [-270,350],[-220,280],[-210,210],[-170,150],[-130,80],[-105,20],
    [-55,-55],[20,-115],[75,-180],[120,-250],[175,-310],[225,-365],
    [295,-430],[350,-500],[420,-535],[490,-510],[535,-455],[520,-390],
    [465,-335],[410,-290],[350,-245],[310,-190],[285,-125],[255,-70],
    [215,-20],[160,25],[105,75],[55,120],[10,175],[-35,225],[-85,270],
    [-145,330],[-205,390],[-260,450],[-330,510],[-420,560],[-540,600]
  ],
  shikoku: [
    [-430,330],[-360,300],[-280,315],[-220,350],[-180,390],[-220,430],
    [-300,445],[-380,410],[-440,370]
  ],
  kyushu: [
    [-720,610],[-650,700],[-540,730],[-470,690],[-450,620],[-490,550],
    [-560,520],[-630,540]
  ]
};

function pointInPolygon(x, z, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, zi] = polygon[i];
    const [xj, zj] = polygon[j];
    if (((zi > z) !== (zj > z)) &&
        (x < (xj - xi) * (z - zi) / (zj - zi + 0.000001) + xi)) inside = !inside;
  }
  return inside;
}

function isJapaneseLand(x, z) {
  return Object.values(japanPolygons).some(polygon => pointInPolygon(x, z, polygon));
}

function gaussian(x, z, cx, cz, sx, sz) {
  const dx = (x - cx) / sx;
  const dz = (z - cz) / sz;
  return Math.exp(-(dx * dx + dz * dz));
}

// Smooth layered value noise, seeded so the world is stable across visits.
const rand = (() => {
  let seed = 918273;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
})();
const hashTable = new Uint8Array(256);
for (let i = 0; i < 256; i++) hashTable[i] = i;
for (let i = 255; i > 0; i--) {
  const j = Math.floor(rand() * (i + 1));
  [hashTable[i], hashTable[j]] = [hashTable[j], hashTable[i]];
}
function fade(t) { return t * t * (3 - 2 * t); }
function lerp(a, b, t) { return a + (b - a) * t; }
function hash(ix, iz) {
  const h = hashTable[(ix & 255) + hashTable[iz & 255] & 255];
  return h / 255;
}
function noise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = fade(x - ix), fz = fade(z - iz);
  return lerp(lerp(hash(ix, iz), hash(ix + 1, iz), fx),
              lerp(hash(ix, iz + 1), hash(ix + 1, iz + 1), fx), fz);
}
function fbm(x, z) {
  let value = 0, amplitude = 0.5, frequency = 1;
  for (let i = 0; i < 5; i++) {
    value += noise(x * frequency, z * frequency) * amplitude;
    amplitude *= 0.5;
    frequency *= 2.03;
  }
  return value;
}

function terrainHeight(x, z) {
  if (!isJapaneseLand(x, z)) return -18 + fbm(x * 0.012 + 5, z * 0.012 - 5) * 2.5;

  const nx = x / worldSize, nz = z / worldSize;
  const radial = Math.sqrt(nx * nx + nz * nz);
  const continental = fbm(nx * 2.7 + 20, nz * 2.7 - 12);
  const ridges = 1 - Math.abs(2 * fbm(nx * 5.5 + 40, nz * 5.5 + 8) - 1);
  const detail = fbm(nx * 16 + 9, nz * 16 - 31) - 0.5;
  let h = 12 + (continental - 0.48) * 26 + ridges * 18 + detail * 5;

  // Hokkaido and the Tohoku/Hida mountain chains follow the island's long axis.
  h += gaussian(x, z, -40, -620, 110, 320) * 210;
  h += gaussian(x, z, 130, -260, 150, 210) * 150;
  h += gaussian(x, z, -10, 0, 85, 180) * 190;
  h += gaussian(x, z, 160, 260, 240, 170) * 115;
  h += gaussian(x, z, -350, 400, 150, 120) * 110;
  h += gaussian(x, z, -560, 580, 180, 120) * 100;
  h += gaussian(x, z, -310, 360, 130, 95) * 72;

  // Sharper individual peaks: Mt. Fuji and Mt. Ontake/Daisetsu-style summits.
  h += gaussian(x, z, 160, -210, 42, 42) * 145;
  h += gaussian(x, z, -20, -10, 34, 34) * 112;
  h += gaussian(x, z, -80, -590, 52, 52) * 122;

  // Major plains: Kanto, Echigo, Nobi, Osaka, Nobi and Setouchi lowlands.
  h -= gaussian(x, z, 320, -210, 150, 115) * 38;
  h -= gaussian(x, z, 170, 90, 130, 80) * 32;
  h -= gaussian(x, z, -220, 220, 100, 60) * 28;
  h -= gaussian(x, z, -520, 500, 130, 75) * 24;

  // Lake Biwa: a clear inland basin in central Honshu.
  const lake = gaussian(x, z, -95, 120, 25, 78);
  if (lake > 0.32) h -= lake * 18;

  h += detail * 4;
  // Synthetic coastline shelf: reduce the abrupt height transition at polygon edges.
  if (isJapaneseLand(x, z)) {
    const edge = 9;
    if (!isJapaneseLand(x+edge,z) || !isJapaneseLand(x-edge,z) ||
        !isJapaneseLand(x,z+edge) || !isJapaneseLand(x,z-edge)) h = Math.min(h,5.5);
  } else h = -18;
  h = THREE.MathUtils.clamp(h, 2, 520);
  return h;
}

const geometry = new THREE.PlaneGeometry(worldSize, worldSize, segments, segments);
geometry.rotateX(-Math.PI / 2);
const pos = geometry.attributes.position;
const colors = new Float32Array(pos.count * 3);
const color = new THREE.Color();
for (let i = 0; i < pos.count; i++) {
  const x = pos.getX(i), z = pos.getZ(i);
  const h = terrainHeight(x, z);
  pos.setY(i, h);
  heights[i] = h;

  if (h < 1.5) color.set(0xb3a977);
  else if (h < 11) color.set(0x687b58);
  else if (h < 36) color.set(0x5f7550);
  else if (h < 68) color.set(0x71805d);
  else if (h < 100) color.set(0x7f8173);
  else color.set(0xa7a99e);
  const shade = 0.92 + fbm(x * 0.02, z * 0.02) * 0.16;
  color.multiplyScalar(shade);
  colors[i * 3] = color.r;
  colors[i * 3 + 1] = color.g;
  colors[i * 3 + 2] = color.b;
}
geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
geometry.computeVertexNormals();
const ground = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
  vertexColors: true, roughness: 0.88, metalness: 0
}));
ground.receiveShadow = true;
scene.add(ground);

function getTerrainHeight(x, z) {
  const gx = THREE.MathUtils.clamp((x / worldSize + 0.5) * segments, 0, segments);
  const gz = THREE.MathUtils.clamp((z / worldSize + 0.5) * segments, 0, segments);
  const ix = Math.floor(gx), iz = Math.floor(gz);
  const tx = gx - ix, tz = gz - iz;
  const i = iz * (segments + 1) + ix;
  const i2 = Math.min(i + 1, heights.length - 1);
  const i3 = Math.min(i + segments + 1, heights.length - 1);
  const i4 = Math.min(i + segments + 2, heights.length - 1);
  return lerp(lerp(heights[i] || 0, heights[i2] || 0, tx),
              lerp(heights[i3] || 0, heights[i4] || 0, tx), tz);
}

// Lake Biwa only. A world-sized water plane used to cover low-elevation land.
const waterGeometry = new THREE.CircleGeometry(1, 72);
waterGeometry.rotateX(-Math.PI / 2);
const water = new THREE.Mesh(waterGeometry, new THREE.MeshPhysicalMaterial({
  color: 0x3f737b, transparent: true, opacity: 0.76,
  roughness: 0.14, metalness: 0.06, clearcoat: 0.5,
  clearcoatRoughness: 0.18, depthWrite: false
}));
water.scale.set(27, 79, 1);
water.position.set(-95, 3.0, 120);
water.receiveShadow = true;
scene.add(water);

// Instanced vegetation for performance.
const trunkGeometry = new THREE.CylinderGeometry(0.25, 0.38, 3.4, 7);
trunkGeometry.translate(0, 1.7, 0);
const trunkMaterial = new THREE.MeshStandardMaterial({ color: 0x4a3d2c, roughness: 1 });
const crownGeometry = new THREE.ConeGeometry(2.0, 5.4, 8);
crownGeometry.translate(0, 5.0, 0);
const crownMaterial = new THREE.MeshStandardMaterial({ color: 0x3f6242, roughness: 0.95 });

const trees = [];
for (let i = 0; i < 1100; i++) {
  const x = (rand() - 0.5) * 1700;
  const z = (rand() - 0.5) * 1700;
  if (!isJapaneseLand(x, z)) continue;
  const y = getTerrainHeight(x, z);
  if (y < 5 || y > 72) continue;
  const n = noise(x * 0.015 + 100, z * 0.015 - 40);
  if (n > 0.57) continue;
  const scale = 0.55 + rand() * 1.15;
  const trunk = new THREE.Mesh(trunkGeometry, trunkMaterial);
  const crown = new THREE.Mesh(crownGeometry, crownMaterial);
  trunk.position.set(x, y, z);
  crown.position.set(x, y, z);
  trunk.scale.setScalar(scale);
  crown.scale.setScalar(scale);
  trunk.rotation.y = rand() * Math.PI;
  crown.rotation.y = rand() * Math.PI;
  trunk.castShadow = true; crown.castShadow = true;
  scene.add(trunk, crown);
  trees.push(trunk);
  if (trees.length >= 700) break;
}

// Rock clusters.
const rockGeometry = new THREE.DodecahedronGeometry(1, 0);
const rockMaterial = new THREE.MeshStandardMaterial({ color: 0x77786d, roughness: 0.9, flatShading: true });
for (let i = 0; i < 180; i++) {
  const x = (rand() - 0.5) * 1650;
  const z = (rand() - 0.5) * 1650;
  if (!isJapaneseLand(x, z)) continue;
  const y = getTerrainHeight(x, z);
  if (y < 18) continue;
  const rock = new THREE.Mesh(rockGeometry, rockMaterial);
  const s = 0.5 + rand() * 2.8;
  rock.position.set(x, y + s * 0.25, z);
  rock.scale.set(s * 1.3, s * (0.5 + rand() * 0.7), s);
  rock.rotation.set(rand(), rand() * Math.PI, rand());
  rock.castShadow = true;
  rock.receiveShadow = true;
  scene.add(rock);
}

// Lightweight meadow detail that remains visible around the player.
const grassGeometry = new THREE.ConeGeometry(0.16, 0.9, 3);
grassGeometry.translate(0, 0.45, 0);
const grassMaterial = new THREE.MeshStandardMaterial({
  color: 0x73835a, roughness: 1, side: THREE.DoubleSide
});
const grassCount = 2200;
const grass = new THREE.InstancedMesh(grassGeometry, grassMaterial, grassCount);
const grassMatrix = new THREE.Object3D();
let grassPlaced = 0;
for (let i = 0; i < 4200 && grassPlaced < grassCount; i++) {
  const x = (rand() - 0.5) * 1350;
  const z = (rand() - 0.5) * 1350;
  if (!isJapaneseLand(x, z)) continue;
  const y = getTerrainHeight(x, z);
  if (y < 4 || y > 48) continue;
  const n = noise(x * 0.025 + 70, z * 0.025 - 20);
  if (n < 0.38) continue;
  const scale = 0.45 + rand() * 0.75;
  grassMatrix.position.set(x, y, z);
  grassMatrix.rotation.set((rand() - 0.5) * 0.12, rand() * Math.PI, (rand() - 0.5) * 0.12);
  grassMatrix.scale.set(1, scale, 1);
  grassMatrix.updateMatrix();
  grass.setMatrixAt(grassPlaced++, grassMatrix.matrix);
}
grass.count = grassPlaced;
grass.receiveShadow = true;
scene.add(grass);

// Atmospheric sky and sun.
const sky = new Sky();
sky.scale.setScalar(1000);
scene.add(sky);
const skyUniforms = sky.material.uniforms;
skyUniforms.turbidity.value = 7;
skyUniforms.rayleigh.value = 1.25;
skyUniforms.mieCoefficient.value = 0.006;
skyUniforms.mieDirectionalG.value = 0.82;

const sun = new THREE.Vector3();
const sunlight = new THREE.DirectionalLight(0xfff1d4, 2.7);
const hemisphere = new THREE.HemisphereLight(0xddebf0, 0x3a4a32, 1.35);
scene.add(hemisphere);
const skyDayColor = new THREE.Color(0xb5c5cc);
const skyNightColor = new THREE.Color(0x101b32);
const currentFogColor = new THREE.Color();
sunlight.position.copy(sun).multiplyScalar(700);
sunlight.castShadow = true;
sunlight.shadow.mapSize.set(4096, 4096);
sunlight.shadow.camera.left = -220;
sunlight.shadow.camera.right = 220;
sunlight.shadow.camera.top = 220;
sunlight.shadow.camera.bottom = -220;
sunlight.shadow.camera.near = 1;
sunlight.shadow.camera.far = 1400;
sunlight.shadow.bias = -0.00018;
sunlight.shadow.normalBias = 0.035;
sunlight.target.position.set(0, 0, 0);
scene.add(sunlight.target);
scene.add(sunlight);

// Player start and controls.
let px = 160, pz = 260;
let py = getTerrainHeight(px, pz) + 1.75;
camera.position.set(px, py, pz);
let yaw = Math.PI * 0.18, pitch = -0.08;
const keys = {};
let stamina = 100;
let started = false;
let isLocked = false;
let paused = false;
let gameSeconds = 8 * 3600;
let exploredDistance = 0;
const explorationGoal = 1000;
let weatherState = "clear";
let weatherLastCheck = -1;
const timeElement = document.querySelector("#time");
const weatherElement = document.querySelector("#weather");
const objectiveText = document.querySelector("#objectiveText");
const explorationBar = document.querySelector("#exploration");
const pauseOverlay = document.querySelector("#pause");
const resumeButton = document.querySelector("#resume");
const lookHint = document.querySelector("#lookHint");

// Local rain field with a fixed buffer to avoid per-frame allocations.
const rainCount = 420;
const rainPositions = new Float32Array(rainCount * 3);
for (let i = 0; i < rainCount; i++) {
  rainPositions[i*3] = px + (Math.random() - 0.5) * 150;
  rainPositions[i*3+1] = py + Math.random() * 75;
  rainPositions[i*3+2] = pz + (Math.random() - 0.5) * 150;
}
const rainGeometry = new THREE.BufferGeometry();
rainGeometry.setAttribute("position", new THREE.BufferAttribute(rainPositions, 3));
const rain = new THREE.Points(rainGeometry, new THREE.PointsMaterial({
  color: 0xc9e0e8, size: 1.15, transparent: true, opacity: 0.48,
  depthWrite: false, sizeAttenuation: true
}));
rain.visible = false;
scene.add(rain);

const backgroundMusic = document.querySelector('#backgroundMusic');
const musicToggle = document.querySelector('#musicToggle');
const musicState = document.querySelector('#musicState');
let musicEnabled = true;
backgroundMusic.volume = 0.34;

function updateMusicToggle() {
  musicToggle.setAttribute('aria-pressed', String(musicEnabled));
  musicToggle.setAttribute('aria-label', musicEnabled ? 'BGMを消音' : 'BGMを再生');
  musicState.textContent = musicEnabled ? 'BGM ON' : 'BGM OFF';
}

const TREE_GRID_SIZE = 32;
const treeGrid = new Map();
const treeCellKey = (x, z) => `${Math.floor(x / TREE_GRID_SIZE)},${Math.floor(z / TREE_GRID_SIZE)}`;
for (const trunk of trees) {
  const key = treeCellKey(trunk.position.x, trunk.position.z);
  if (!treeGrid.has(key)) treeGrid.set(key, []);
  treeGrid.get(key).push(trunk);
}
function updateWorldClock(dt) {
  gameSeconds = (gameSeconds + dt * 36) % 86400;
  const hour = Math.floor(gameSeconds / 3600);
  const minute = Math.floor((gameSeconds % 3600) / 60);
  timeElement.textContent = `${String(hour).padStart(2,"0")}:${String(minute).padStart(2,"0")}`;
  const dayPhase = gameSeconds / 86400 * Math.PI * 2 - Math.PI / 2;
  const daylight = THREE.MathUtils.clamp((Math.sin(dayPhase) + 0.12) * 1.15, 0, 1);
  sun.setFromSphericalCoords(1, THREE.MathUtils.clamp(Math.PI / 2 - Math.sin(dayPhase) * 0.9, 0.15, 2.95), THREE.MathUtils.degToRad(205));
  skyUniforms.sunPosition.value.copy(sun);
  sunlight.position.set(px + sun.x * 700, py + sun.y * 700 + 180, pz + sun.z * 700);
  sunlight.target.position.set(px, py - 20, pz);
  sunlight.intensity = 0.16 + daylight * (weatherState === "clear" ? 2.55 : 1.25);
  sunlight.color.setHSL(0.10 + daylight * 0.035, 0.55, 0.72);
  hemisphere.intensity = 0.28 + daylight * 1.08;
  currentFogColor.copy(skyNightColor).lerp(skyDayColor, daylight);
  if (weatherState === "cloudy") currentFogColor.lerp(new THREE.Color(0x7f8d91), 0.34);
  scene.fog.color.copy(currentFogColor);
  renderer.toneMappingExposure = 0.72 + daylight * 0.42;
  const period = Math.floor(gameSeconds / 14400);
  if (period !== weatherLastCheck) {
    weatherLastCheck = period;
    weatherState = ["clear","cloudy","clear","rain"][(period + 1) % 4];
    weatherElement.textContent = weatherState === "clear" ? "晴れ" : weatherState === "cloudy" ? "くもり" : "雨";
    skyUniforms.turbidity.value = weatherState === "clear" ? 7 : weatherState === "cloudy" ? 13 : 18;
    skyUniforms.rayleigh.value = weatherState === "clear" ? 1.25 : 0.72;
    scene.fog.density = weatherState === "rain" ? 0.00062 : weatherState === "cloudy" ? 0.00036 : 0.00024;
    rain.visible = weatherState === "rain";
  }
}

function resolveTreeCollision(previousX, previousZ, nextX, nextZ) {
  const playerRadius = 1.05;
  function collides(x, z) {
    const cx = Math.floor(x / TREE_GRID_SIZE), cz = Math.floor(z / TREE_GRID_SIZE);
    for (let ox = -1; ox <= 1; ox++) for (let oz = -1; oz <= 1; oz++) {
      const candidates = treeGrid.get(`${cx + ox},${cz + oz}`);
      if (!candidates) continue;
      for (const trunk of candidates) {
        const dx = x - trunk.position.x, dz = z - trunk.position.z;
        const minimumDistance = playerRadius + 0.8 * trunk.scale.x;
        if (dx * dx + dz * dz < minimumDistance * minimumDistance) return true;
      }
    }
    return false;
  }
  let resolvedX = collides(nextX, previousZ) ? previousX : nextX;
  let resolvedZ = collides(resolvedX, nextZ) ? previousZ : nextZ;
  if (collides(resolvedX, resolvedZ)) { resolvedX = previousX; resolvedZ = previousZ; }
  return { x: resolvedX, z: resolvedZ };
}

function setPaused(value) {
  paused = value;
  pauseOverlay.classList.toggle("hidden", !paused);
  if (paused && document.pointerLockElement) document.exitPointerLock();
  if (!paused && started) canvas.requestPointerLock?.();
  lookHint.classList.toggle("visible", started && !paused && !isLocked);
}
document.querySelector("#enter").addEventListener("click", () => {
  started = true;
  document.querySelector("#start").classList.add("hidden");
  if (musicEnabled) backgroundMusic.play().catch(error => console.error("BGM playback failed:", error));
  canvas.requestPointerLock?.();
  lookHint.classList.add("visible");
});
resumeButton.addEventListener("click", () => setPaused(false));
musicToggle.addEventListener('click', () => {
  musicEnabled = !musicEnabled;
  updateMusicToggle();
  if (!started) return;
  if (musicEnabled) {
    backgroundMusic.play().catch(error => {
      console.error('Background music playback failed:', error);
    });
  } else {
    backgroundMusic.pause();
  }
});
document.addEventListener("pointerlockchange", () => {
  isLocked = document.pointerLockElement === canvas;
  lookHint.classList.toggle("visible", started && !paused && !isLocked);
});
document.addEventListener("mousemove", event => {
  if (!isLocked || paused) return;
  yaw -= event.movementX * 0.0022;
  pitch = THREE.MathUtils.clamp(pitch - event.movementY * 0.0022, -1.45, 1.45);
});
function clearKeys() { for (const code of Object.keys(keys)) keys[code] = false; }
document.addEventListener("keydown", event => {
  if (event.code === "Escape" && started) { event.preventDefault(); setPaused(!paused); return; }
  keys[event.code] = true;
});
document.addEventListener("keyup", event => { keys[event.code] = false; });
window.addEventListener("blur", clearKeys);
document.addEventListener("visibilitychange", () => { if (document.hidden) clearKeys(); });
canvas.addEventListener("click", () => { if (started && !paused && !isLocked) canvas.requestPointerLock?.(); });

const touchPad = document.querySelector("#touchPad"), touchKnob = document.querySelector("#touchKnob");
const touch = { x:0, y:0, moveId:null, lookId:null, lastX:0, lastY:0 };
function moveTouchStick(event) {
  const r = touchPad.getBoundingClientRect(), dx = event.clientX - (r.left+r.width/2), dy = event.clientY - (r.top+r.height/2);
  const len = Math.hypot(dx,dy), limit = r.width*0.32, scale = len>limit ? limit/len : 1;
  touch.x = dx*scale/limit; touch.y = dy*scale/limit;
  touchKnob.style.transform = `translate(${touch.x*31}px,${touch.y*31}px)`;
}
touchPad.addEventListener("pointerdown",e=>{if(e.pointerType!=="touch")return;touch.moveId=e.pointerId;touchPad.setPointerCapture(e.pointerId);moveTouchStick(e);});
touchPad.addEventListener("pointermove",e=>{if(e.pointerId===touch.moveId)moveTouchStick(e);});
function releaseStick(e){if(e.pointerId!==touch.moveId)return;touch.moveId=null;touch.x=touch.y=0;touchKnob.style.transform="translate(0,0)";}
touchPad.addEventListener("pointerup",releaseStick); touchPad.addEventListener("pointercancel",releaseStick);
canvas.addEventListener("pointerdown",e=>{if(e.pointerType!=="touch"||!started||paused||e.clientX<innerWidth*.42)return;touch.lookId=e.pointerId;touch.lastX=e.clientX;touch.lastY=e.clientY;canvas.setPointerCapture(e.pointerId);});
canvas.addEventListener("pointermove",e=>{if(e.pointerId!==touch.lookId)return;yaw-=(e.clientX-touch.lastX)*.004;pitch=THREE.MathUtils.clamp(pitch-(e.clientY-touch.lastY)*.004,-1.45,1.45);touch.lastX=e.clientX;touch.lastY=e.clientY;});
function releaseLook(e){if(e.pointerId===touch.lookId)touch.lookId=null;}
canvas.addEventListener("pointerup",releaseLook);canvas.addEventListener("pointercancel",releaseLook);

const clock = new THREE.Clock();
const tempForward = new THREE.Vector3();
const tempRight = new THREE.Vector3();
const tempMove = new THREE.Vector3();

let lastMapUpdate = 0;
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  if (started && !paused) {
    updateWorldClock(dt);
    tempForward.set(-Math.sin(yaw), 0, -Math.cos(yaw));
    tempRight.set(Math.cos(yaw), 0, -Math.sin(yaw));
    tempMove.set(0, 0, 0);
    if (keys.KeyW) tempMove.add(tempForward); else if (touch.y < -0.12) tempMove.addScaledVector(tempForward,-touch.y);
    if (keys.KeyS) tempMove.sub(tempForward); else if (touch.y > 0.12) tempMove.subScaledVector(tempForward,touch.y);
    if (keys.KeyD) tempMove.add(tempRight); else if (touch.x > 0.12) tempMove.addScaledVector(tempRight,touch.x);
    if (keys.KeyA) tempMove.sub(tempRight); else if (touch.x < -0.12) tempMove.subScaledVector(tempRight,-touch.x);

    const moving = tempMove.lengthSq() > 0;
    if (moving) tempMove.normalize();
    const wantsSprint = keys.ShiftLeft || keys.ShiftRight;
    const sprinting = wantsSprint && stamina > 2 && moving;
    const speed = sprinting ? 20 : 8.5;
    if (sprinting) stamina = Math.max(0, stamina - dt * 14);
    else stamina = Math.min(100, stamina + dt * 9);

    const newX = THREE.MathUtils.clamp(px + tempMove.x * speed * dt, -860, 860);
    const newZ = THREE.MathUtils.clamp(pz + tempMove.z * speed * dt, -860, 860);
    const resolved = resolveTreeCollision(px, pz, newX, newZ);
    exploredDistance += Math.hypot(resolved.x-px,resolved.z-pz);
    px = resolved.x; pz = resolved.z;
    objectiveText.textContent = exploredDistance >= explorationGoal ? "初期調査完了" : `調査距離 ${Math.floor(exploredDistance)} / ${explorationGoal} m`;
    explorationBar.style.width = `${Math.min(100,exploredDistance/explorationGoal*100)}%`;
    const targetY = getTerrainHeight(px, pz) + 1.75;
    py = THREE.MathUtils.lerp(py, targetY, 1 - Math.exp(-10 * dt));
  }

  camera.position.set(px, py, pz);
  camera.rotation.set(pitch, yaw, 0);
  water.material.opacity = 0.70 + Math.sin(clock.elapsedTime * 0.35) * 0.025;
  if (rain.visible && started && !paused) {
    for (let i = 0; i < rainCount; i++) {
      const index = i * 3;
      rainPositions[index+1] -= dt * 34;
      if (rainPositions[index+1] < py - 2) {
        rainPositions[index] = px + (Math.random() - 0.5) * 150;
        rainPositions[index+1] = py + 55 + Math.random() * 25;
        rainPositions[index+2] = pz + (Math.random() - 0.5) * 150;
      }
    }
    rain.geometry.attributes.position.needsUpdate = true;
  }
  document.querySelector("#stamina").style.width = `${stamina}%`;
  document.querySelector('#coordinates').textContent =
    `X ${Math.round(px).toString().padStart(3,'0')} / Z ${Math.round(pz).toString().padStart(3,'0')}`;

  updateCompass();
  if (clock.elapsedTime-lastMapUpdate > 0.125) { updateMap(); lastMapUpdate=clock.elapsedTime; }
  renderer.render(scene, camera);
}

const compassTrack = document.querySelector('#compassTrack');
function updateCompass() {
  let deg = THREE.MathUtils.radToDeg(yaw);
  deg = ((deg % 360) + 360) % 360;
  compassTrack.style.transform = `translateX(${-(deg / 360) * 440}px)`;
}

const mapCanvas = document.querySelector('#map');
const mapCtx = mapCanvas.getContext('2d');
function updateMap() {
  const w = mapCanvas.width, h = mapCanvas.height;
  mapCtx.clearRect(0, 0, w, h);
  mapCtx.save();
  mapCtx.translate(w / 2, h / 2);
  mapCtx.fillStyle = 'rgba(55,78,82,.78)';
  mapCtx.beginPath(); mapCtx.arc(0, 0, w / 2 - 2, 0, Math.PI * 2); mapCtx.fill();

  mapCtx.strokeStyle = 'rgba(205,218,198,.18)';
  mapCtx.lineWidth = 1;
  for (let r = 35; r < w / 2; r += 35) {
    mapCtx.beginPath(); mapCtx.arc(0, 0, r, 0, Math.PI * 2); mapCtx.stroke();
  }

  mapCtx.rotate(-yaw);
  mapCtx.scale(0.105, 0.105);
  mapCtx.translate(-px, -pz);
  mapCtx.fillStyle = 'rgba(137,150,116,.92)';
  mapCtx.strokeStyle = 'rgba(215,220,190,.38)';
  mapCtx.lineWidth = 7;
  for (const polygon of Object.values(japanPolygons)) {
    mapCtx.beginPath();
    polygon.forEach(([x, z], index) => {
      if (index === 0) mapCtx.moveTo(x, z);
      else mapCtx.lineTo(x, z);
    });
    mapCtx.closePath();
    mapCtx.fill();
    mapCtx.stroke();
  }
  mapCtx.restore();

  mapCtx.save();
  mapCtx.translate(w / 2, h / 2);

  // Draw nearby vegetation and elevation hints.
  for (let i = 0; i < trees.length; i += 7) {
    const t = trees[i];
    const dx = (t.position.x - px) * 0.075;
    const dz = (t.position.z - pz) * 0.075;
    if (Math.abs(dx) < 105 && Math.abs(dz) < 105) {
      mapCtx.fillStyle = 'rgba(35,65,43,.75)';
      mapCtx.beginPath(); mapCtx.arc(dx, dz, 1.3, 0, Math.PI * 2); mapCtx.fill();
    }
  }

  mapCtx.rotate(-yaw);
  mapCtx.fillStyle = '#f5f5df';
  mapCtx.beginPath();
  mapCtx.moveTo(0, 8); mapCtx.lineTo(-5, -6); mapCtx.lineTo(0, -3); mapCtx.lineTo(5, -6); mapCtx.closePath();
  mapCtx.fill();
  mapCtx.restore();

  mapCtx.strokeStyle = 'rgba(255,255,255,.18)';
  mapCtx.beginPath();
  mapCtx.arc(w / 2, h / 2, w / 2 - 2, 0, Math.PI * 2);
  mapCtx.stroke();
}

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
});

animate();
