import * as THREE from 'three';
import { createCharacterAnimator } from './animation.js';

export function createCharacterController({ scene, fileInput, uploadButton, status }) {
  const characterRoot = new THREE.Group();
  const placeholder = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.3, 0.75, 4, 8),
    new THREE.MeshStandardMaterial({ color: 0x38545a, roughness: 0.82 })
  );
  body.position.y = 0.75;
  body.castShadow = true;
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.24, 16, 12),
    new THREE.MeshStandardMaterial({ color: 0xc99c77, roughness: 0.9 })
  );
  head.position.y = 1.48;
  head.castShadow = true;
  placeholder.add(body, head);
  characterRoot.add(placeholder);
  scene.add(characterRoot);

  let currentVrm = null;
  let currentAnimator = null;
  let loadId = 0;
  let previousX = null;
  let previousZ = null;

  uploadButton.addEventListener('click', () => fileInput.click());
  document.addEventListener('keydown', event => {
    if (event.code === 'KeyU' && !event.repeat) fileInput.click();
  });
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    if (!file) return;

    const currentLoadId = ++loadId;
    const objectUrl = URL.createObjectURL(file);
    status.textContent = `${file.name} を読み込み中...`;

    try {
      const [{ GLTFLoader }, { VRMLoaderPlugin, VRMUtils }] = await Promise.all([
        import('three/addons/loaders/GLTFLoader.js'),
        import('@pixiv/three-vrm')
      ]);
      const loader = new GLTFLoader();
      loader.register(parser => new VRMLoaderPlugin(parser));
      const gltf = await loader.loadAsync(objectUrl);
      const vrm = gltf.userData.vrm;
      if (!vrm) throw new Error('VRMモデルを読み取れませんでした。');
      if (!vrm.humanoid) throw new Error('Humanoidボーンを含むVRMモデルを選択してください。');
      const animator = createCharacterAnimator(vrm);

      if (vrm.meta.metaVersion === '0') VRMUtils.rotateVRM0(vrm);
      const bounds = new THREE.Box3().setFromObject(vrm.scene);
      const height = bounds.getSize(new THREE.Vector3()).y;
      if (!Number.isFinite(height) || height <= 0) {
        VRMUtils.deepDispose(vrm.scene);
        throw new Error('VRMモデルのサイズを読み取れませんでした。');
      }

      vrm.scene.scale.setScalar(1.7 / height);
      bounds.setFromObject(vrm.scene);
      vrm.scene.position.x -= (bounds.min.x + bounds.max.x) / 2;
      vrm.scene.position.z -= (bounds.min.z + bounds.max.z) / 2;
      vrm.scene.position.y -= bounds.min.y;
      vrm.scene.traverse(object => {
        if (object.isMesh) {
          object.castShadow = true;
          object.receiveShadow = true;
        }
      });

      if (currentLoadId !== loadId) {
        VRMUtils.deepDispose(vrm.scene);
        return;
      }

      if (currentVrm) {
        characterRoot.remove(currentVrm.scene);
        VRMUtils.deepDispose(currentVrm.scene);
      } else {
        characterRoot.remove(placeholder);
        placeholder.traverse(object => {
          if (object.isMesh) {
            object.geometry.dispose();
            object.material.dispose();
          }
        });
      }
      currentVrm = vrm;
      currentAnimator = animator;
      characterRoot.add(vrm.scene);
      status.textContent = `${file.name} を読み込みました`;
    } catch (error) {
      if (currentLoadId === loadId) {
        status.textContent = 'VRMの読み込みに失敗しました。VRM 形式のファイルを選択してください。';
        console.error('VRM loading failed:', error);
      }
    } finally {
      URL.revokeObjectURL(objectUrl);
      if (currentLoadId === loadId) fileInput.value = '';
    }
  });

  function update(x, groundY, z, yaw, deltaTime) {
    const speed = previousX === null || deltaTime <= 0
      ? 0
      : Math.hypot(x - previousX, z - previousZ) / deltaTime;
    previousX = x;
    previousZ = z;
    characterRoot.position.set(x, groundY, z);
    characterRoot.rotation.y = yaw;
    currentVrm?.update(deltaTime);
    currentAnimator?.update(deltaTime, speed);
  }

  return { update };
}
