import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { createMapRenderer, createWorld } from './map.js';
import { createCharacterController } from './chara.js';
import { createBuildController } from './create.js';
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

const { ground, trees, water, getTerrainHeight } = createWorld(scene);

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
const sunAngle = THREE.MathUtils.degToRad(24);
sun.setFromSphericalCoords(1, sunAngle, THREE.MathUtils.degToRad(205));
skyUniforms.sunPosition.value.copy(sun);

const sunlight = new THREE.DirectionalLight(0xfff1d4, 2.7);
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
scene.add(new THREE.HemisphereLight(0xddebf0, 0x3a4a32, 1.35));

// Player start and controls.
let px = 320, pz = -210;
let groundY = getTerrainHeight(px, pz);
let yaw = Math.PI * 0.18, pitch = -0.08;
camera.position.set(
  px + Math.sin(yaw) * 5.5,
  groundY + 1.4 - Math.sin(pitch) * 5.5,
  pz + Math.cos(yaw) * 5.5
);
camera.lookAt(px, groundY + 1.1, pz);
const keys = {};
let stamina = 100;
let isLocked = false;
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
  onModeChange: active => {
    if (active) {
      for (const key of Object.keys(keys)) keys[key] = false;
    }
  }
});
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

function resolveTreeCollision(previousX, previousZ, nextX, nextZ) {
  const playerRadius = 1.05;

  function collides(x, z) {
    for (let i = 0; i < trees.length; i++) {
      const trunk = trees[i];
      const dx = x - trunk.position.x;
      const dz = z - trunk.position.z;
      const trunkRadius = 0.8 * trunk.scale.x;
      const minimumDistance = playerRadius + trunkRadius;
      if (dx * dx + dz * dz < minimumDistance * minimumDistance) return true;
    }
    return false;
  }

  let resolvedX = collides(nextX, previousZ) ? previousX : nextX;
  let resolvedZ = collides(resolvedX, nextZ) ? previousZ : nextZ;

  if (collides(resolvedX, resolvedZ)) {
    resolvedX = previousX;
    resolvedZ = previousZ;
  }
  return { x: resolvedX, z: resolvedZ };
}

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
document.addEventListener('pointerlockchange', () => { isLocked = document.pointerLockElement === canvas; });
document.addEventListener('mousemove', (event) => {
  if (!isLocked) return;
  yaw -= event.movementX * 0.0022;
  pitch -= event.movementY * 0.0022;
  pitch = THREE.MathUtils.clamp(pitch, -0.75, 0.2);
});
document.addEventListener('keydown', (event) => {
  if (!buildController.active) keys[event.code] = true;
});
document.addEventListener('keyup', (event) => { keys[event.code] = false; });
canvas.addEventListener('click', () => {
  if (buildController.active) return;
  if (!isLocked) canvas.requestPointerLock?.();
  if (musicEnabled && backgroundMusic.paused) {
    backgroundMusic.play().catch(error => {
      console.error('Background music playback failed:', error);
    });
  }
});

const clock = new THREE.Clock();
const tempForward = new THREE.Vector3();
const tempRight = new THREE.Vector3();
const tempMove = new THREE.Vector3();

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  if (!buildController.active) {
    tempForward.set(-Math.sin(yaw), 0, -Math.cos(yaw));
    tempRight.set(Math.cos(yaw), 0, -Math.sin(yaw));
    tempMove.set(0, 0, 0);
    if (keys.KeyW) tempMove.add(tempForward);
    if (keys.KeyS) tempMove.sub(tempForward);
    if (keys.KeyD) tempMove.add(tempRight);
    if (keys.KeyA) tempMove.sub(tempRight);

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
    px = resolved.x; pz = resolved.z;
  }

  const terrainY = getTerrainHeight(px, pz);
  groundY = THREE.MathUtils.lerp(groundY, terrainY, 1 - Math.exp(-10 * dt));
  character.update(px, groundY, pz, yaw, dt);
  const cameraDistance = 5.5;
  const horizontalDistance = Math.cos(pitch) * cameraDistance;
  camera.position.set(
    px + Math.sin(yaw) * horizontalDistance,
    groundY + 1.4 - Math.sin(pitch) * cameraDistance,
    pz + Math.cos(yaw) * horizontalDistance
  );
  camera.lookAt(px, groundY + 1.1, pz);
  water.material.opacity = 0.72 + Math.sin(clock.elapsedTime * 0.35) * 0.025;
  sunlight.position.set(px + sun.x * 700, groundY + sun.y * 700 + 180, pz + sun.z * 700);
  sunlight.target.position.set(px, groundY - 20, pz);

  document.querySelector('#stamina').style.width = `${stamina}%`;
  document.querySelector('#coordinates').textContent =
    `X ${Math.round(px).toString().padStart(3,'0')} / Z ${Math.round(pz).toString().padStart(3,'0')}`;

  updateCompass();
  mapRenderer.update(px, pz, yaw);
  renderer.render(scene, camera);
}

const compassTrack = document.querySelector('#compassTrack');
function updateCompass() {
  let deg = THREE.MathUtils.radToDeg(yaw);
  deg = ((deg % 360) + 360) % 360;
  compassTrack.style.transform = `translateX(${-(deg / 360) * 440}px)`;
}

const mapRenderer = createMapRenderer(document.querySelector('#map'), trees);

function updateTime() {
  const now = new Date();
  document.querySelector('#time').textContent =
    `${String(6 + (now.getMinutes() >= 30 ? 1 : 0)).padStart(2,'0')}:${String(now.getSeconds() % 60).padStart(2,'0')}`;
}
setInterval(updateTime, 1000);
updateTime();

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
});

animate();
