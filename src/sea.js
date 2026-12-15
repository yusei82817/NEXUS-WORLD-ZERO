import * as THREE from 'three';
import { SEA_LEVEL, WORLD_SIZE } from './terrain.js';

export function createSea(scene) {
  const geometry = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, 1, 1);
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
  return sea;
}
