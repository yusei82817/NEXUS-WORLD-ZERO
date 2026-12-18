import * as THREE from 'three';
import { createTerrain, LAKE, SEA_LEVEL, WORLD_SIZE } from './terrain.js';
import { createTerrainMaterial } from './shaders/terrain-material.js';

export { SEA_LEVEL, WORLD_SIZE };

export function createWorld(scene, { seed } = {}) {
  const terrain = createTerrain(seed);
  const segments = 320;
  const heights = new Float32Array((segments + 1) * (segments + 1));
  const geometry = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, segments, segments);
  geometry.rotateX(-Math.PI / 2);

  const position = geometry.attributes.position;
  const colors = new Float32Array(position.count * 3);
  const color = new THREE.Color();
  const beach = new THREE.Color(0xd0b784);
  const biomeGrass = new THREE.Color(0x71a879);
  const biomeForest = new THREE.Color(0x4e896b);
  const biomeHighland = new THREE.Color(0x687d69);
  const biomeMountain = new THREE.Color(0xaaa99b);
  for (let index = 0; index < position.count; index++) {
    const x = position.getX(index), z = position.getZ(index);
    const height = terrain.getHeight(x, z);
    position.setY(index, height);
    heights[index] = height;

    if (height < SEA_LEVEL + 2.5) color.copy(beach);
    else if (height < 18) color.copy(beach).lerp(biomeGrass, THREE.MathUtils.smoothstep(height, SEA_LEVEL + 2.5, 18));
    else if (height < 55) color.copy(biomeGrass).lerp(biomeForest, THREE.MathUtils.smoothstep(height, 18, 55));
    else if (height < 100) color.copy(biomeForest).lerp(biomeHighland, THREE.MathUtils.smoothstep(height, 55, 100));
    else color.copy(biomeHighland).lerp(biomeMountain, THREE.MathUtils.smoothstep(height, 100, 155));
    const neighborHeight = terrain.getHeight(x + 6, z - 4);
    const shade = 0.9 + THREE.MathUtils.clamp((neighborHeight - height) * 0.008, -0.06, 0.06);
    color.multiplyScalar(shade);
    colors[index * 3] = color.r;
    colors[index * 3 + 1] = color.g;
    colors[index * 3 + 2] = color.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();

  const ground = new THREE.Mesh(geometry, createTerrainMaterial());
  ground.receiveShadow = true;
  scene.add(ground);

  function getTerrainHeight(x, z) {
    const gx = THREE.MathUtils.clamp((x / WORLD_SIZE + 0.5) * segments, 0, segments);
    const gz = THREE.MathUtils.clamp((0.5 - z / WORLD_SIZE) * segments, 0, segments);
    const ix = Math.min(Math.floor(gx), segments - 1);
    const iz = Math.min(Math.floor(gz), segments - 1);
    const tx = gx - ix, tz = gz - iz;
    const stride = segments + 1;
    const index = iz * stride + ix;
    const a = heights[index], b = heights[index + 1];
    const c = heights[index + stride], d = heights[index + stride + 1];
    const top = THREE.MathUtils.lerp(a, b, tx);
    const bottom = THREE.MathUtils.lerp(c, d, tx);
    return THREE.MathUtils.lerp(top, bottom, tz);
  }

  const lakeGeometry = new THREE.CircleGeometry(1, 192);
  lakeGeometry.rotateX(-Math.PI / 2);
  const lake = new THREE.Mesh(lakeGeometry, new THREE.MeshPhysicalMaterial({
    color: 0x3f8f9b, transparent: true, opacity: 0.78,
    roughness: 0.12, metalness: 0.08, clearcoat: 0.7,
    clearcoatRoughness: 0.12, depthWrite: false
  }));
  lake.scale.set(LAKE.radiusX, 1, LAKE.radiusZ);
  lake.position.set(LAKE.x, LAKE.level, LAKE.z);
  lake.receiveShadow = true;
  scene.add(lake);

  const trunkGeometry = new THREE.CylinderGeometry(0.25, 0.38, 3.4, 7);
  trunkGeometry.translate(0, 1.7, 0);
  const trunkMaterial = new THREE.MeshStandardMaterial({ color: 0x604735, roughness: 1 });
  const crownGeometry = new THREE.ConeGeometry(2.0, 5.4, 8);
  crownGeometry.translate(0, 5.0, 0);
  const crownMaterial = new THREE.MeshStandardMaterial({ color: 0x3f7552, roughness: 0.95 });
  const treeCapacity = 700;
  const trunks = new THREE.InstancedMesh(trunkGeometry, trunkMaterial, treeCapacity);
  const crowns = new THREE.InstancedMesh(crownGeometry, crownMaterial, treeCapacity);
  trunks.castShadow = true;
  crowns.castShadow = true;
  const trees = [];
  const random = createRandom(terrain.seed ^ 0x61c88647);
  const instance = new THREE.Object3D();

  for (let attempt = 0; attempt < 1600 && trees.length < treeCapacity; attempt++) {
    const x = (random() - 0.5) * (WORLD_SIZE - 80);
    const z = (random() - 0.5) * (WORLD_SIZE - 80);
    if (!terrain.isLand(x, z) || random() < 0.25) continue;
    const y = getTerrainHeight(x, z);
    if (y < SEA_LEVEL + 5 || y > 115) continue;

    const scale = 0.55 + random() * 1.15;
    instance.position.set(x, y, z);
    instance.rotation.set(0, random() * Math.PI, 0);
    instance.scale.setScalar(scale);
    instance.updateMatrix();
    trunks.setMatrixAt(trees.length, instance.matrix);
    instance.rotation.y = random() * Math.PI;
    instance.updateMatrix();
    crowns.setMatrixAt(trees.length, instance.matrix);
    trees.push({ position: { x, y, z }, scale: { x: scale } });
  }
  trunks.count = trees.length;
  crowns.count = trees.length;
  trunks.instanceMatrix.needsUpdate = true;
  crowns.instanceMatrix.needsUpdate = true;
  scene.add(trunks, crowns);

  const rockCapacity = 180;
  const rockGeometry = new THREE.DodecahedronGeometry(1, 0);
  const rockMaterial = new THREE.MeshStandardMaterial({ color: 0x8c8d7e, roughness: 0.9, flatShading: true });
  const rocks = new THREE.InstancedMesh(rockGeometry, rockMaterial, rockCapacity);
  rocks.castShadow = true;
  rocks.receiveShadow = true;
  let rockCount = 0;
  for (let attempt = 0; attempt < 900 && rockCount < rockCapacity; attempt++) {
    const x = (random() - 0.5) * (WORLD_SIZE - 80);
    const z = (random() - 0.5) * (WORLD_SIZE - 80);
    if (!terrain.isLand(x, z)) continue;
    const y = getTerrainHeight(x, z);
    if (y < SEA_LEVEL + 15) continue;

    const scale = 0.5 + random() * 2.8;
    const verticalScale = scale * (0.5 + random() * 0.7);
    instance.position.set(x, y + verticalScale * 0.92, z);
    instance.scale.set(scale * 1.3, verticalScale, scale);
    instance.rotation.set(random(), random() * Math.PI, random());
    instance.updateMatrix();
    rocks.setMatrixAt(rockCount++, instance.matrix);
  }
  rocks.count = rockCount;
  rocks.instanceMatrix.needsUpdate = true;
  scene.add(rocks);

  const grassGeometry = new THREE.ConeGeometry(0.16, 0.9, 3);
  grassGeometry.translate(0, 0.45, 0);
  const grassMaterial = new THREE.MeshStandardMaterial({
    color: 0x83a965, roughness: 1, side: THREE.DoubleSide
  });
  const grassCapacity = 2200;
  const grass = new THREE.InstancedMesh(grassGeometry, grassMaterial, grassCapacity);
  let grassCount = 0;
  for (let attempt = 0; attempt < 7000 && grassCount < grassCapacity; attempt++) {
    const x = (random() - 0.5) * (WORLD_SIZE - 120);
    const z = (random() - 0.5) * (WORLD_SIZE - 120);
    if (!terrain.isLand(x, z) || random() < 0.5) continue;
    const y = getTerrainHeight(x, z);
    if (y < SEA_LEVEL + 4 || y > 68) continue;

    const scale = 0.45 + random() * 0.75;
    instance.position.set(x, y, z);
    instance.rotation.set((random() - 0.5) * 0.12, random() * Math.PI, (random() - 0.5) * 0.12);
    instance.scale.set(1, scale, 1);
    instance.updateMatrix();
    grass.setMatrixAt(grassCount++, instance.matrix);
  }
  grass.count = grassCount;
  grass.instanceMatrix.needsUpdate = true;
  grass.receiveShadow = true;
  scene.add(grass);

  return {
    ground,
    trees,
    lake,
    getTerrainHeight,
    isLand: terrain.isLand,
    seed: terrain.seed
  };
}

export function createMapRenderer(canvas, trees, isLand) {
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Unable to initialize the minimap canvas.');

  function update(x, z, yaw) {
    const width = canvas.width, height = canvas.height;
    const centerX = width / 2, centerY = height / 2;
    const mapScale = 0.105;
    const cosine = Math.cos(yaw), sine = Math.sin(yaw);
    context.clearRect(0, 0, width, height);
    context.fillStyle = 'rgba(27,65,73,.92)';
    context.beginPath();
    context.arc(centerX, centerY, Math.min(width, height) / 2 - 2, 0, Math.PI * 2);
    context.fill();

    for (let screenY = 1; screenY < height; screenY += 2) {
      for (let screenX = 1; screenX < width; screenX += 2) {
        const dx = screenX + 1 - centerX, dz = screenY + 1 - centerY;
        if (dx * dx + dz * dz > (Math.min(width, height) / 2 - 3) ** 2) continue;
        const worldX = x + (cosine * dx - sine * dz) / mapScale;
        const worldZ = z + (sine * dx + cosine * dz) / mapScale;
        if (isLand(worldX, worldZ)) {
          context.fillStyle = 'rgba(139,174,124,.96)';
          context.fillRect(screenX, screenY, 2, 2);
        }
      }
    }

    context.save();
    context.strokeStyle = 'rgba(205,228,218,.22)';
    context.lineWidth = 1;
    context.translate(centerX, centerY);
    for (let radius = 35; radius < Math.min(width, height) / 2; radius += 35) {
      context.beginPath();
      context.arc(0, 0, radius, 0, Math.PI * 2);
      context.stroke();
    }
    for (const tree of trees) {
      const worldX = tree.position.x - x, worldZ = tree.position.z - z;
      const dx = mapScale * (cosine * worldX + sine * worldZ);
      const dz = mapScale * (-sine * worldX + cosine * worldZ);
      if (Math.abs(dx) < centerX && Math.abs(dz) < centerY) {
        context.fillStyle = 'rgba(28,66,43,.82)';
        context.beginPath();
        context.arc(dx, dz, 1.3, 0, Math.PI * 2);
        context.fill();
      }
    }

    context.rotate(-yaw);
    context.fillStyle = '#fff4d5';
    context.beginPath();
    context.moveTo(0, 8);
    context.lineTo(-5, -6);
    context.lineTo(0, -3);
    context.lineTo(5, -6);
    context.closePath();
    context.fill();
    context.restore();

    context.strokeStyle = 'rgba(206,240,226,.52)';
    context.lineWidth = 1;
    context.beginPath();
    context.arc(centerX, centerY, Math.min(width, height) / 2 - 2, 0, Math.PI * 2);
    context.stroke();
  }

  return { update };
}

function createRandom(seed) {
  let state = seed >>> 0 || 1;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}
