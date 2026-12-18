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

const requestedSeed = new URLSearchParams(location.search).get('seed');
const { ground, trees, lake, getTerrainHeight, isLand, seed } = createWorld(scene, {
  seed: requestedSeed ?? undefined
});
const sea = createSea(scene);
document.documentElement.dataset.worldSeed = String(seed);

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
let characterVelocityY = 0;
let characterOnGround = true;
const gravity = 24;
const jumpSpeed = 7.5;
let yaw = Math.PI * 0.18, pitch = -0.08;
const cameraDistance = 5.5;
const keys = {};
let stamina = 100;
let exploredDistance = 0;
let paused = false;
let isLocked = false;
const climate = createClimate(seed);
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

const character = createCharacterController({
  scene,
  fileInput: document.querySelector('#vrmInput'),
  uploadButton: document.querySelector('#vrmUpload'),
  status: document.querySelector('#vrmStatus')
});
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
  hemisphere.intensity = 0.22 + daylight * 1.08;
  moonMesh.position.set(px + moonDirection.x * 620, groundY + moonDirection.y * 620, pz + moonDirection.z * 620);
  moonMesh.visible = lunar.altitude > -0.12;
  moonMesh.scale.setScalar(0.72 + lunar.illumination * 0.28);
  moonlight.position.copy(moonMesh.position);
  moonlight.target.position.set(px, groundY, pz);
  moonlight.intensity = moonMesh.visible ? 0.025 + lunar.illumination * 0.16 : 0;
  const night = 1 - daylight;
  currentFogColor.copy(skyNightColor).lerp(skyDayColor, daylight);
  if (weather === 'cloudy' || weather === 'rain' || weather === 'snow') {
    currentFogColor.lerp(new THREE.Color(0x7f8d91), weather === 'cloudy' ? 0.3 : 0.48);
  }
  scene.fog.color.copy(currentFogColor);
  scene.fog.density = weather === 'rain' || weather === 'snow' ? 0.00048 : weather === 'cloudy' ? 0.00034 : 0.00024;
  skyUniforms.turbidity.value = weather === 'clear' ? 7 : 13;
  skyUniforms.rayleigh.value = weather === 'clear' ? 1.25 : 0.82;
  renderer.toneMappingExposure = 0.68 + daylight * 0.48;
}
