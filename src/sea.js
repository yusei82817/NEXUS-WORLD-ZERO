import * as THREE from 'three';
import { SEA_LEVEL, WORLD_SIZE } from './terrain.js';

export function createSea(scene) {
  const geometry = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, 120, 120);
  geometry.rotateX(-Math.PI / 2);

  const sea = new THREE.Mesh(geometry, new THREE.MeshPhysicalMaterial({
    color: 0x3f737b,
    transparent: true,
    opacity: 0.74,
    roughness: 0.14,
    metalness: 0.06,
    clearcoat: 0.5,
    clearcoatRoughness: 0.18,
    depthWrite: false
  }));
  sea.name = 'Sea surface';
  sea.position.y = SEA_LEVEL;
  sea.receiveShadow = true;
  scene.add(sea);

  let lastNormalUpdate = -1;
  function update(elapsedTime) {
    const position = geometry.attributes.position;
    for (let index = 0; index < position.count; index++) {
      const x = position.getX(index);
      const z = position.getZ(index);
      const wave =
        Math.sin(x * 0.025 + elapsedTime * 0.34) * 0.16 +
        Math.cos(z * 0.018 - elapsedTime * 0.28) * 0.11 +
        Math.sin((x + z) * 0.012 + elapsedTime * 0.22) * 0.08;
      position.setY(index, wave);
    }
    position.needsUpdate = true;

    if (elapsedTime - lastNormalUpdate >= 0.1) {
      geometry.computeVertexNormals();
      lastNormalUpdate = elapsedTime;
    }
  }

  return Object.assign(sea, { update });
}
