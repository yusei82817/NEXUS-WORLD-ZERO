import * as THREE from 'three';
import { createHouseModel, houseModel } from './house.js';
import { SEA_LEVEL } from './terrain.js';
import { generateVillage } from './village.js';

const MAX_BUILD_RELIEF = 4.5;
const pieces = {
  foundation: {
    label: '床',
    geometry: new THREE.BoxGeometry(4, 0.28, 4),
    material: new THREE.MeshStandardMaterial({ color: 0x806344, roughness: 0.9 }),
    height: 0.28,
    footprint: [4, 4]
  },
  wall: {
    label: '壁',
    geometry: new THREE.BoxGeometry(4, 2.8, 0.24),
    material: new THREE.MeshStandardMaterial({ color: 0x73563c, roughness: 0.9 }),
    height: 2.8,
    footprint: [4, 0.24]
  },
  pillar: {
    label: '柱',
    geometry: new THREE.CylinderGeometry(0.18, 0.22, 2.8, 8),
    material: new THREE.MeshStandardMaterial({ color: 0x9a7951, roughness: 0.86 }),
    height: 2.8,
    footprint: [0.44, 0.44]
  },
  house: { label: '家', height: houseModel.height, footprint: houseModel.footprint },
  village: { label: '村' }
};

function getFootprintHeights(x, z, rotation, footprint, getTerrainHeight, isLand) {
  const [halfWidth, halfDepth] = footprint.map(value => value / 2);
  const cosine = Math.cos(rotation), sine = Math.sin(rotation);
  const samples = [[0, 0]];
  for (const localX of [-halfWidth, halfWidth]) {
    for (const localZ of [-halfDepth, halfDepth]) samples.push([localX, localZ]);
  }

  const heights = [];
  for (const [localX, localZ] of samples) {
    const worldX = x + localX * cosine + localZ * sine;
    const worldZ = z - localX * sine + localZ * cosine;
    if (!isLand(worldX, worldZ)) return null;
    const height = getTerrainHeight(worldX, worldZ);
    if (height <= SEA_LEVEL + 3 || height > 190) return null;
    heights.push(height);
  }
  return Math.max(...heights) - Math.min(...heights) <= MAX_BUILD_RELIEF ? heights : null;
}

export function createBuildController({
  scene,
  camera,
  canvas,
  ground,
  panel,
  status,
  getTerrainHeight,
  isLand,
  onModeChange
}) {
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let selectedPiece = 'foundation';
  let rotation = 0;
  let active = false;

  function setActive(nextActive) {
    active = nextActive;
    panel.hidden = !active;
    canvas.style.cursor = active ? 'crosshair' : '';
    if (active) {
      document.exitPointerLock?.();
      status.textContent = 'パーツを選び、地面をクリックして配置します。';
    } else {
      status.textContent = '建築モードを終了しました。';
    }
    onModeChange(active);
  }

  panel.querySelectorAll('[data-piece]').forEach(button => {
    button.addEventListener('click', () => {
      selectedPiece = button.dataset.piece;
      panel.querySelectorAll('[data-piece]').forEach(option => {
        option.setAttribute('aria-pressed', String(option === button));
      });
      status.textContent = `${pieces[selectedPiece].label}を選択中です。地面をクリックして配置します。`;
    });
  });

  canvas.addEventListener('click', event => {
    if (!active || event.button !== 0) return;

    pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
    pointer.y = -(event.clientY / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const intersection = raycaster.intersectObject(ground, false)[0];
    if (!intersection || !isLand(intersection.point.x, intersection.point.z)) {
      status.textContent = '陸地の位置をクリックしてください。';
      return;
    }

    const x = Math.round(intersection.point.x / 2) * 2;
    const z = Math.round(intersection.point.z / 2) * 2;
    const piece = pieces[selectedPiece];
    if (selectedPiece === 'village') {
      const seed = (Math.imul(Math.round(x), 73856093) ^ Math.imul(Math.round(z), 19349663)) >>> 0;
      const result = generateVillage(scene, { x, z, getTerrainHeight, isLand, seed });
      status.textContent = result.housesPlaced
        ? `村を生成しました（${result.housesPlaced}軒）`
        : 'この場所には村を配置できません。平らな陸地を選んでください。';
      return;
    }

    const footprint = getFootprintHeights(
      x,
      z,
      rotation,
      piece.footprint,
      getTerrainHeight,
      isLand
    );
    if (!footprint) {
      status.textContent = '水辺や急斜面を避け、平らな陸地を選んでください。';
      return;
    }

    const structure = selectedPiece === 'house'
      ? createHouseModel()
      : new THREE.Mesh(piece.geometry, piece.material);
    structure.position.set(
      x,
      getTerrainHeight(x, z) + (selectedPiece === 'house' ? 0 : piece.height / 2),
      z
    );
    structure.rotation.y = rotation;
    structure.castShadow = true;
    structure.receiveShadow = true;
    structure.userData.structurePiece = selectedPiece;
    scene.add(structure);
    status.textContent = `${piece.label}を配置しました。`;
  });

  document.addEventListener('keydown', event => {
    if (event.code === 'KeyB' && !event.repeat) {
      setActive(!active);
      return;
    }
    if (active && event.code === 'KeyR' && !event.repeat) {
      rotation = (rotation + Math.PI / 2) % (Math.PI * 2);
      status.textContent = '配置方向を90°回転しました。';
    }
    if (active && event.code === 'Escape') {
      event.preventDefault();
      event.stopImmediatePropagation();
      setActive(false);
    }
  });

  return {
    get active() {
      return active;
    }
  };
}
