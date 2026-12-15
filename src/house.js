import * as THREE from 'three';
import houseModel from '../house.json' with { type: 'json' };

export { houseModel };

export function createHouseModel() {
  const house = new THREE.Group();
  for (const part of houseModel.parts) {
    if (part.geometry !== 'box') throw new Error(`Unsupported house part geometry: ${part.geometry}`);

    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(...part.size),
      new THREE.MeshStandardMaterial({ color: part.color, roughness: 0.86 })
    );
    mesh.name = part.name;
    mesh.position.fromArray(part.position);
    if (part.rotationDegrees) {
      mesh.rotation.set(...part.rotationDegrees.map(degrees => THREE.MathUtils.degToRad(degrees)));
    }
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    house.add(mesh);
  }
  return house;
}
