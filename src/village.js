import * as THREE from 'three';
import { createHouseModel, houseModel } from './house.js';
import { SEA_LEVEL } from './terrain.js';

const HOUSE_COUNT = 8;
const VILLAGE_RADIUS = 28;
const MAX_SLOPE = 8;
const MIN_HOUSES = 3;
const MAX_ALTITUDE = 190;

function createRandom(seed) {
  let state = seed >>> 0 || 1;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function canPlaceHouse(x, z, rotation, getTerrainHeight, isLand) {
  const halfWidth = houseModel.footprint[0] / 2;
  const halfDepth = houseModel.footprint[1] / 2;
  const cosine = Math.cos(rotation);
  const sine = Math.sin(rotation);
  if (!isLand(x, z)) return false;
  const heights = [getTerrainHeight(x, z)];

  for (const localX of [-halfWidth, halfWidth]) {
    for (const localZ of [-halfDepth, halfDepth]) {
      const worldX = x + localX * cosine + localZ * sine;
      const worldZ = z - localX * sine + localZ * cosine;
      if (!isLand(worldX, worldZ)) return false;
      heights.push(getTerrainHeight(worldX, worldZ));
    }
  }

  const minimum = Math.min(...heights), maximum = Math.max(...heights);
  return minimum > SEA_LEVEL + 3 && maximum <= MAX_ALTITUDE && maximum - minimum <= MAX_SLOPE;
}

export function generateVillage(scene, { x, z, getTerrainHeight, isLand, seed = 1 }) {
  if (!isLand(x, z)) return { housesPlaced: 0 };
  const random = createRandom(seed);
  const startAngle = random() * Math.PI * 2;
  const candidates = [];
  for (let index = 0; index < HOUSE_COUNT; index++) {
    const angle = startAngle + index * Math.PI * 2 / HOUSE_COUNT + (random() - 0.5) * 0.12;
    const radius = VILLAGE_RADIUS + (random() - 0.5) * 4;
    const houseX = x + Math.cos(angle) * radius;
    const houseZ = z + Math.sin(angle) * radius;
    const rotation = Math.PI / 2 - angle + (random() - 0.5) * 0.08;
    if (canPlaceHouse(houseX, houseZ, rotation, getTerrainHeight, isLand)) {
      candidates.push({ x: houseX, z: houseZ, angle, rotation });
    }
  }

  if (candidates.length < MIN_HOUSES) return { housesPlaced: 0 };

  const village = new THREE.Group();
  village.name = 'Generated village';
  village.userData.structurePiece = 'village';
  const centerY = getTerrainHeight(x, z);
  const plaza = new THREE.Mesh(
    new THREE.CircleGeometry(6, 32),
    new THREE.MeshStandardMaterial({ color: 0x9b896d, roughness: 1 })
  );
  plaza.rotation.x = -Math.PI / 2;
  plaza.position.y = 0.04;
  plaza.receiveShadow = true;
  village.add(plaza);

  for (const candidate of candidates) {
    const house = createHouseModel();
    house.position.set(
      candidate.x - x,
      getTerrainHeight(candidate.x, candidate.z) - centerY,
      candidate.z - z
    );
    house.rotation.y = candidate.rotation;
    village.add(house);

    const pathLength = VILLAGE_RADIUS - 7;
    const pathX = Math.cos(candidate.angle) * pathLength / 2;
    const pathZ = Math.sin(candidate.angle) * pathLength / 2;
    const pathY = getTerrainHeight(x + pathX, z + pathZ) - centerY + 0.035;
    const path = new THREE.Mesh(
      new THREE.BoxGeometry(1.4, 0.06, pathLength),
      new THREE.MeshStandardMaterial({ color: 0x9b896d, roughness: 1 })
    );
    path.position.set(pathX, pathY, pathZ);
    path.rotation.y = Math.PI / 2 - candidate.angle;
    path.receiveShadow = true;
    village.add(path);
  }

  village.position.set(x, centerY, z);
  scene.add(village);
  return { village, housesPlaced: candidates.length };
}
