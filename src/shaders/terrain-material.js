import * as THREE from 'three';

export function createTerrainMaterial() {
  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff, vertexColors: true, roughness: 0.92, metalness: 0
  });
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      '#include <common>\nvarying vec3 vZeroWorldPosition;'
    ).replace(
      '#include <worldpos_vertex>',
      '#include <worldpos_vertex>\nvZeroWorldPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;'
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      '#include <common>\nvarying vec3 vZeroWorldPosition;'
    ).replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      float zeroDetail = sin(vZeroWorldPosition.x * 0.035) * sin(vZeroWorldPosition.z * 0.031);
      float zeroSlope = 1.0 - clamp(normalize(vNormal).y, 0.0, 1.0);
      vec3 rockTint = vec3(0.43, 0.44, 0.42);
      float rockMix = smoothstep(0.24, 0.62, zeroSlope);
      diffuseColor.rgb *= mix(vec3(0.96 + zeroDetail * 0.035), rockTint, rockMix);`
    );
  };
  material.customProgramCacheKey = () => 'nexus-zero-terrain-v1';
  return material;
}
