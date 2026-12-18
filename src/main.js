import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { createMapRenderer, createWorld } from './map.js';
import { createCharacterController } from './chara.js';
import { createBuildController } from './create.js';
import { createSea } from './sea.js';
import { getTokyoDate, formatTokyoDateTime } from './core/world-clock.js';
import { getSolarPosition, getLunarPosition, directionFromHorizontal } from './celestial/astronomy.js';
import { createClimate } from './climate/climate.js';
import { WORLD_CONFIG } from './core/world-config.js';
import { createGravityBody, jumpVerticalBody, stepVerticalBody } from './physics/gravity.js';
import './style.css';

// NEXUS WORLD startup diagnostics. Keep logs at initialization boundaries,
// never inside the per-frame render loop.
const bootStartedAt = performance.now();
function logComplete(name, startedAt = performance.now()) {
  console.log(`[NEXUS] ${name} 実行完了 (${(performance.now() - startedAt).toFixed(2)} ms)`);
}
console.info('[NEXUS] main.js 読み込み開始');

const canvas = document.querySelector('#world');
const rendererStartedAt = performance.now();
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.useLegacyLights = false;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
logComplete('WebGL Renderer 初期化', rendererStartedAt);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xb5c5cc, 0.00024);

const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.1, 2400);
camera.rotation.order = 'YXZ';

const requestedSeed = new URLSearchParams(location.search).get('seed');
const worldStartedAt = performance.now();
const { ground, trees, lake, getTerrainHeight, isLand, seed } = createWorld(scene, {
  seed: requestedSeed ?? undefined
});
logComplete('createWorld()', worldStartedAt);

const seaStartedAt = performance.now();
const sea = createSea(scene);
logComplete('createSea()', seaStartedAt);
document.documentElement.dataset.worldSeed = String(seed);

const skyStartedAt = performance.now();
const sky = new Sky();
sky.scale.setScalar(1000);
scene.add(sky);
const skyUniforms = sky.material.uniforms;
skyUniforms.turbidity.value = 7;
skyUniforms.rayleigh.value = 1.25;
skyUniforms.mieCoefficient.value = 0.006;
skyUniforms.mieDirectionalG.value = 0.82;
logComplete('Sky 初期化', skyStartedAt);

const sun = new THREE.Vector3();
const sunlight = new THREE.DirectionalLight(0xfff1d4, 2.7);
const hemisphere = new THREE.HemisphereLight(0xddebf0, 0x3a4a32, 1.35);
scene.add(hemisphere);
const skyDayColor = new THREE.Color(0xb5c5cc);
const skyNightColor = new THREE.Color(0x101b32);
const currentFogColor = new THREE.Color();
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
scene.add(sunlight.target);
scene.add(sunlight);

let px = 320, pz = -210;
let groundY = getTerrainHeight(px, pz);
const gravityStartedAt = performance.now();
const gravityBody = createGravityBody({
  y: groundY,
  gravity: 24,
  terminalVelocity: -48,
  jumpSpeed: 8.2,
  fixedStep: 1 / 120,
  maxStepHeight: 0.65,
  groundSnapDistance: 0.18
});
logComplete('createGravityBody()', gravityStartedAt);
let yaw = Math.PI * 0.18, pitch = -0.08;
const cameraDistance = 5.5;
const keys = {};
let stamina = 100;
let exploredDistance = 0;
let paused = false;
let isLocked = false;
const climateStartedAt = performance.now();
const climate = createClimate(seed);
logComplete('createClimate()', climateStartedAt);
let lastWeatherLabel = '';
const moonMesh = new THREE.Mesh(
  new THREE.SphereGeometry(18, 32, 24),
  new THREE.MeshStandardMaterial({ color: 0xd8dfeb, roughness: 0.92, emissive: 0x252b38 })
);
moonMesh.name = 'ZERO Moon';
scene.add(moonMesh);
const moonlight = new THREE.DirectionalLight(0xa9c8ff, 0.12);
scene.add(moonlight, moonlight.target);
let weatherState = 'clear';
let weatherLastCheck = -1;
const explorationGoal = 1000;

const timeElement = document.querySelector('#time');
const dateElement = document.querySelector('#worldDate');
const weatherElement = document.querySelector('#weather');
const objectiveText = document.querySelector('#objectiveText');
const staminaBar = document.querySelector('#stamina');
const explorationBar = document.querySelector('#exploration');
const pauseOverlay = document.querySelector('#pause');
const resumeButton = document.querySelector('#resume');
const lookHint = document.querySelector('#lookHint');
const touchPad = document.querySelector('#touchPad');
const touchKnob = document.querySelector('#touchKnob');
const touch = { x: 0, y: 0, moveId: null, lookId: null, lastX: 0, lastY: 0 };

camera.position.set(
  px + Math.sin(yaw) * cameraDistance,
  groundY + 1.4 - Math.sin(pitch) * cameraDistance,
  pz + Math.cos(yaw) * cameraDistance
);
camera.lookAt(px, groundY + 1.1, pz);

const characterStartedAt = performance.now();
const character = createCharacterController({
  scene,
  fileInput: document.querySelector('#vrmInput'),
  uploadButton: document.querySelector('#vrmUpload'),
  status: document.querySelector('#vrmStatus')
});
logComplete('createCharacterController()', characterStartedAt);

const buildStartedAt = performance.now();
const buildController = createBuildController({
  scene,
  camera,
  canvas,
  ground,
  panel: document.querySelector('#buildPanel'),
  status: document.querySelector('#buildStatus'),
  getTerrainHeight,
  isLand,
  onModeChange: active => {
    if (active) {
      clearKeys();
      clearTouch();
    }
    lookHint.classList.toggle('visible', !active && !paused && !isLocked);
  }
});
logComplete('createBuildController()', buildStartedAt);

const rainCount = 420;
const rainPositions = new Float32Array(rainCount * 3);
for (let i = 0; i < rainCount; i++) {
  rainPositions[i * 3] = px + (Math.random() - 0.5) * 150;
  rainPositions[i * 3 + 1] = groundY + Math.random() * 75;
  rainPositions[i * 3 + 2] = pz + (Math.random() - 0.5) * 150;
}
const rainGeometry = new THREE.BufferGeometry();
rainGeometry.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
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

const treeGridSize = 32;
const treeGrid = new Map();
const treeCellKey = (x, z) => `${Math.floor(x / treeGridSize)},${Math.floor(z / treeGridSize)}`;
for (const trunk of trees) {
  const key = treeCellKey(trunk.position.x, trunk.position.z);
  if (!treeGrid.has(key)) treeGrid.set(key, []);
  treeGrid.get(key).push(trunk);
}

function clearKeys() {
  for (const code of Object.keys(keys)) keys[code] = false;
}

function clearTouch() {
  touch.x = 0;
  touch.y = 0;
  touch.moveId = null;
  touch.lookId = null;
  touchKnob.style.transform = 'translate(0,0)';
}

function updateWorldClock() {
  const now = new Date();
  const tokyo = getTokyoDate(now.getTime());
  const solar = getSolarPosition(now, WORLD_CONFIG.latitude, WORLD_CONFIG.longitude);
  const lunar = getLunarPosition(now, WORLD_CONFIG.latitude, WORLD_CONFIG.longitude);
  const sunDirection = directionFromHorizontal(solar.azimuth, solar.altitude, sun);
  const moonDirection = directionFromHorizontal(lunar.azimuth, lunar.altitude);
  const daylight = solar.daylight;
  const localClimate = climate.sample(px, pz, groundY, now);

  timeElement.textContent = formatTokyoDateTime(now.getTime()).slice(-8);
  if (dateElement) dateElement.textContent = tokyo.isoDate;
  const weather = localClimate.temperature < 0 && localClimate.precipitation > 0.55
    ? 'snow' : localClimate.precipitation > 0.82 ? 'rain'
      : localClimate.humidity > 0.78 ? 'cloudy' : 'clear';
  weatherState = weather;
  const weatherLabels = { clear: '晴れ', cloudy: 'くもり', rain: '雨', snow: '雪' };
  weatherElement.textContent = weatherLabels[weather];
  rain.visible = weather === 'rain' || weather === 'snow';
  rain.material.color.set(weather === 'snow' ? 0xf0f5ff : 0xc9e0e8);
  rain.material.size = weather === 'snow' ? 2.2 : 1.15;

  skyUniforms.sunPosition.value.copy(sunDirection);
  sunlight.position.set(px + sunDirection.x * 700, groundY + sunDirection.y * 700, pz + sunDirection.z * 700);
  sunlight.target.position.set(px, groundY, pz);
  sunlight.intensity = 0.08 + daylight * (weather === 'clear' ? 2.55 : 1.35);
  sunlight.color.setHSL(0.10 + daylight * 0.035, 0.55, 0.72);
  // Keep night terrain readable; daylight still adds the dominant natural fill.
  hemisphere.intensity = 0.72 + daylight * 0.78;
  moonMesh.position.set(px + moonDirection.x * 620, groundY + moonDirection.y * 620, pz + moonDirection.z * 620);
  moonMesh.visible = lunar.altitude > -0.12;
  moonMesh.scale.setScalar(0.72 + lunar.illumination * 0.28);
  moonlight.position.copy(moonMesh.position);
  moonlight.target.position.set(px, groundY, pz);
  // A stylized moon fill prevents moonlit scenes from collapsing into black.
  moonlight.intensity = moonMesh.visible ? 0.10 + lunar.illumination * 0.22 : 0;
  const night = 1 - daylight;
  currentFogColor.copy(skyNightColor).lerp(skyDayColor, daylight);
  if (weather === 'cloudy' || weather === 'rain' || weather === 'snow') {
    currentFogColor.lerp(new THREE.Color(0x7f8d91), weather === 'cloudy' ? 0.3 : 0.48);
  }
  scene.fog.color.copy(currentFogColor);
  scene.fog.density = weather === 'rain' || weather === 'snow' ? 0.00048 : weather === 'cloudy' ? 0.00034 : 0.00024;
  skyUniforms.turbidity.value = weather === 'clear' ? 7 : 13;
  skyUniforms.rayleigh.value = weather === 'clear' ? 1.25 : 0.82;
  // Stable exposure across the day/night cycle, with a gentle daylight lift.
  renderer.toneMappingExposure = 0.92 + daylight * 0.20;
}

function resolveTreeCollision(previousX, previousZ, nextX, nextZ) {
  const playerRadius = 1.05;

  function collides(x, z) {
    const cellX = Math.floor(x / treeGridSize), cellZ = Math.floor(z / treeGridSize);
    for (let offsetX = -1; offsetX <= 1; offsetX++) {
      for (let offsetZ = -1; offsetZ <= 1; offsetZ++) {
        const candidates = treeGrid.get(`${cellX + offsetX},${cellZ + offsetZ}`);
        if (!candidates) continue;
        for (const trunk of candidates) {
          const dx = x - trunk.position.x, dz = z - trunk.position.z;
          const minimumDistance = playerRadius + 0.8 * trunk.scale.x;
          if (dx * dx + dz * dz < minimumDistance * minimumDistance) return true;
        }
      }
    }
    return false;
  }

  const resolvedX = collides(nextX, previousZ) ? previousX : nextX;
  const resolvedZ = collides(resolvedX, nextZ) ? previousZ : nextZ;
  if (collides(resolvedX, resolvedZ)) return { x: previousX, z: previousZ };
  return { x: resolvedX, z: resolvedZ };
}

function setPaused(value) {
  paused = value;
  pauseOverlay.classList.toggle('hidden', !paused);
  clearKeys();
  clearTouch();
  if (paused && document.pointerLockElement) document.exitPointerLock();
  if (!paused && !buildController.active) canvas.requestPointerLock?.();
  lookHint.classList.toggle('visible', !paused && !buildController.active && !isLocked);
}

resumeButton.addEventListener('click', () => setPaused(false));
musicToggle.addEventListener('click', () => {
  musicEnabled = !musicEnabled;
  updateMusicToggle();
  if (musicEnabled) {
    backgroundMusic.play().catch(error => {
      console.error('Background music playback failed:', error);
    });
  } else {
    backgroundMusic.pause();
  }
});

document.addEventListener('pointerlockchange', () => {
  isLocked = document.pointerLockElement === canvas;
  lookHint.classList.toggle('visible', !paused && !buildController.active && !isLocked);
});
document.addEventListener('mousemove', event => {
  if (!isLocked || paused || buildController.active) return;
  yaw -= event.movementX * 0.0022;
  pitch = THREE.MathUtils.clamp(pitch - event.movementY * 0.0022, -0.75, 0.2);
});
document.addEventListener('keydown', event => {
  if (event.code === 'Escape' && !buildController.active) {
    event.preventDefault();
    setPaused(!paused);
    return;
  }
  if (event.code === 'Space' && !event.repeat && gravityBody.onGround && !paused && !buildController.active) {
    event.preventDefault();
    jumpVerticalBody(gravityBody);
  }
  if (!paused && !buildController.active) keys[event.code] = true;
});
document.addEventListener('keyup', event => { keys[event.code] = false; });
window.addEventListener('blur', clearKeys);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    clearKeys();
    clearTouch();
  }
});
canvas.addEventListener('click', () => {
  if (paused || buildController.active) return;
  if (!isLocked) canvas.requestPointerLock?.();
  if (musicEnabled && backgroundMusic.paused) {
    backgroundMusic.play().catch(error => {
      console.error('Background music playback failed:', error);
    });
  }
});

function moveTouchStick(event) {
  const rect = touchPad.getBoundingClientRect();
  const dx = event.clientX - (rect.left + rect.width / 2);
  const dy = event.clientY - (rect.top + rect.height / 2);
  const length = Math.hypot(dx, dy);
  const limit = rect.width * 0.32;
  const scale = length > limit ? limit / length : 1;
  touch.x = dx * scale / limit;
  touch.y = dy * scale / limit;
  touchKnob.style.transform = `translate(${touch.x * 31}px,${touch.y * 31}px)`;
}

touchPad.addEventListener('pointerdown', event => {
  if (event.pointerType !== 'touch' || paused || buildController.active) return;
  touch.moveId = event.pointerId;
  touchPad.setPointerCapture(event.pointerId);
  moveTouchStick(event);
});
touchPad.addEventListener('pointermove', event => {
  if (event.pointerId === touch.moveId) moveTouchStick(event);
});
function releaseStick(event) {
  if (event.pointerId !== touch.moveId) return;
  touch.moveId = null;
  touch.x = 0;
  touch.y = 0;
  touchKnob.style.transform = 'translate(0,0)';
}
touchPad.addEventListener('pointerup', releaseStick);
touchPad.addEventListener('pointercancel', releaseStick);

canvas.addEventListener('pointerdown', event => {
  if (event.pointerType !== 'touch' || paused || buildController.active || event.clientX < innerWidth * 0.42) return;
  touch.lookId = event.pointerId;
  touch.lastX = event.clientX;
  touch.lastY = event.clientY;
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener('pointermove', event => {
  if (event.pointerId !== touch.lookId || paused || buildController.active) return;
  yaw -= (event.clientX - touch.lastX) * 0.004;
  pitch = THREE.MathUtils.clamp(pitch - (event.clientY - touch.lastY) * 0.004, -0.75, 0.2);
  touch.lastX = event.clientX;
  touch.lastY = event.clientY;
});
function releaseLook(event) {
  if (event.pointerId === touch.lookId) touch.lookId = null;
}
canvas.addEventListener('pointerup', releaseLook);
canvas.addEventListener('pointercancel', releaseLook);

const clock = new THREE.Clock();
const tempForward = new THREE.Vector3();
const tempRight = new THREE.Vector3();
const tempMove = new THREE.Vector3();
const compassTrack = document.querySelector('#compassTrack');
const mapStartedAt = performance.now();
const mapRenderer = createMapRenderer(document.querySelector('#map'), trees, isLand);
logComplete('createMapRenderer()', mapStartedAt);
let lastMapUpdate = 0;

function updateCompass() {
  let degrees = THREE.MathUtils.radToDeg(yaw);
  degrees = ((degrees % 360) + 360) % 360;
  compassTrack.style.transform = `translateX(${-(degrees / 360) * 440}px)`;
}

let firstFrameLogged = false;
function animate() {
  requestAnimationFrame(animate);
  if (!firstFrameLogged) {
    firstFrameLogged = true;
    logComplete('初回 animate() フレーム', bootStartedAt);
  }
  const deltaTime = Math.min(clock.getDelta(), 0.05);

  updateWorldClock();
  if (!paused && !buildController.active) {
    tempForward.set(-Math.sin(yaw), 0, -Math.cos(yaw));
    tempRight.set(Math.cos(yaw), 0, -Math.sin(yaw));
    tempMove.set(0, 0, 0);
    if (keys.KeyW) tempMove.add(tempForward);
    else if (touch.y < -0.12) tempMove.addScaledVector(tempForward, -touch.y);
    if (keys.KeyS) tempMove.sub(tempForward);
    else if (touch.y > 0.12) tempMove.subScaledVector(tempForward, touch.y);
    if (keys.KeyD) tempMove.add(tempRight);
    else if (touch.x > 0.12) tempMove.addScaledVector(tempRight, touch.x);
    if (keys.KeyA) tempMove.sub(tempRight);
    else if (touch.x < -0.12) tempMove.subScaledVector(tempRight, -touch.x);

    const moving = tempMove.lengthSq() > 0;
    if (moving) tempMove.normalize();
    const wantsSprint = keys.ShiftLeft || keys.ShiftRight;
    const sprinting = wantsSprint && stamina > 2 && moving;
    const speed = sprinting ? 20 : 8.5;
    if (sprinting) stamina = Math.max(0, stamina - deltaTime * 14);
    else stamina = Math.min(100, stamina + deltaTime * 9);

    const nextX = THREE.MathUtils.clamp(px + tempMove.x * speed * deltaTime, -860, 860);
    const nextZ = THREE.MathUtils.clamp(pz + tempMove.z * speed * deltaTime, -860, 860);
    let resolved = resolveTreeCollision(px, pz, nextX, nextZ);
    const candidateGroundY = getTerrainHeight(resolved.x, resolved.z);
    if (gravityBody.onGround && candidateGroundY > groundY + gravityBody.maxStepHeight) {
      // Reject a horizontal move that would require an impossible vertical step.
      resolved = { x: px, z: pz };
    }
    exploredDistance += Math.hypot(resolved.x - px, resolved.z - pz);
    px = resolved.x;
    pz = resolved.z;
    objectiveText.textContent = exploredDistance >= explorationGoal
      ? '初期調査完了'
      : `調査距離 ${Math.floor(exploredDistance)} / ${explorationGoal} m`;
    explorationBar.style.width = `${Math.min(100, exploredDistance / explorationGoal * 100)}%`;
  }

  const terrainY = getTerrainHeight(px, pz);
  if (!paused) {
    groundY = stepVerticalBody(gravityBody, terrainY, deltaTime);
  }
  character.update(px, groundY, pz, yaw, paused ? 0 : deltaTime);
  const horizontalDistance = Math.cos(pitch) * cameraDistance;
  camera.position.set(
    px + Math.sin(yaw) * horizontalDistance,
    groundY + 1.4 - Math.sin(pitch) * cameraDistance,
    pz + Math.cos(yaw) * horizontalDistance
  );
  camera.lookAt(px, groundY + 1.1, pz);

  if (!paused) {
    lake.material.opacity = 0.70 + Math.sin(clock.elapsedTime * 0.35) * 0.025;
    sea.material.opacity = 0.72 + Math.sin(clock.elapsedTime * 0.35) * 0.025;
    sea.update(clock.elapsedTime);
  }
  if (rain.visible && !paused) {
    for (let i = 0; i < rainCount; i++) {
      const index = i * 3;
      rainPositions[index + 1] -= deltaTime * 34;
      if (rainPositions[index + 1] < groundY - 2) {
        rainPositions[index] = px + (Math.random() - 0.5) * 150;
        rainPositions[index + 1] = groundY + 55 + Math.random() * 25;
        rainPositions[index + 2] = pz + (Math.random() - 0.5) * 150;
      }
    }
    rain.geometry.attributes.position.needsUpdate = true;
  }

  staminaBar.style.width = `${stamina}%`;
  document.querySelector('#coordinates').textContent =
    `X ${Math.round(px).toString().padStart(3, '0')} / Z ${Math.round(pz).toString().padStart(3, '0')}`;
  sunlight.position.set(px + sun.x * 700, groundY + sun.y * 700 + 180, pz + sun.z * 700);
  sunlight.target.position.set(px, groundY - 20, pz);
  updateCompass();
  if (clock.elapsedTime - lastMapUpdate > 0.125) {
    mapRenderer.update(px, pz, yaw);
    lastMapUpdate = clock.elapsedTime;
  }
  renderer.render(scene, camera);
}

window.addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
});

lookHint.classList.add('visible');
console.info('[NEXUS] 初期化処理完了。メインループを開始します。');
animate();
