import * as THREE from 'three';
import houseModel from '../house.json' with { type: 'json' };
import { isJapaneseLand } from './map.js';

const pieces = {
  foundation: {
    label: '床',
    geometry: new THREE.BoxGeometry(4, 0.28, 4),
    material: new THREE.MeshStandardMaterial({ color: 0x806344, roughness: 0.9 }),
    height: 0.28
  },
  wall: {
    label: '壁',
    geometry: new THREE.BoxGeometry(4, 2.8, 0.24),
    material: new THREE.MeshStandardMaterial({ color: 0x73563c, roughness: 0.9 }),
    height: 2.8
  },
  pillar: {
    label: '柱',
    geometry: new THREE.CylinderGeometry(0.18, 0.22, 2.8, 8),
    material: new THREE.MeshStandardMaterial({ color: 0x9a7951, roughness: 0.86 }),
    height: 2.8
  },
  house: { label: '家', height: houseModel.height }
};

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

export function createBuildController({
  scene,
  camera,
  canvas,
  ground,
  panel,
  status,
  getTerrainHeight,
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
    if (!intersection || !isJapaneseLand(intersection.point.x, intersection.point.z)) {
      status.textContent = '陸地の位置をクリックしてください。';
      return;
    }

    const x = Math.round(intersection.point.x / 2) * 2;
    const z = Math.round(intersection.point.z / 2) * 2;
    const piece = pieces[selectedPiece];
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
