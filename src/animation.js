export function createCharacterAnimator(vrm) {
  const humanoid = vrm.humanoid;
  if (!humanoid) throw new Error('VRM humanoid bones are required for character animation.');

  function getBone(name) {
    const node = humanoid.getNormalizedBoneNode(name);
    return node ? { node, base: node.rotation.clone() } : null;
  }

  const bones = {
    hips: getBone('hips'),
    spine: getBone('spine'),
    chest: getBone('chest'),
    head: getBone('head'),
    leftUpperArm: getBone('leftUpperArm'),
    rightUpperArm: getBone('rightUpperArm'),
    leftLowerArm: getBone('leftLowerArm'),
    rightLowerArm: getBone('rightLowerArm'),
    leftUpperLeg: getBone('leftUpperLeg'),
    rightUpperLeg: getBone('rightUpperLeg'),
    leftLowerLeg: getBone('leftLowerLeg'),
    rightLowerLeg: getBone('rightLowerLeg')
  };
  let elapsedTime = 0;
  let gaitPhase = 0;

  function setRotation(bone, x = 0, y = 0, z = 0) {
    if (!bone) return;
    bone.node.rotation.set(
      bone.base.x + x,
      bone.base.y + y,
      bone.base.z + z
    );
  }

  function update(deltaTime, speed) {
    elapsedTime += deltaTime;
    const intensity = Math.min(Math.max(speed / 8.5, 0), 1.25);
    if (intensity > 0) gaitPhase += deltaTime * (6 + Math.min(speed, 12) * 0.28);

    const stride = Math.sin(gaitPhase) * intensity;
    const lift = Math.max(0, Math.cos(gaitPhase)) * intensity;
    const breathing = Math.sin(elapsedTime * 1.7) * 0.018;

    setRotation(bones.hips, 0, 0, -stride * 0.035);
    setRotation(bones.spine, -intensity * 0.045 + breathing, 0, stride * 0.025);
    setRotation(bones.chest, breathing * 0.55, 0, -stride * 0.035);
    setRotation(bones.head, 0, -stride * 0.025, 0);

    setRotation(bones.leftUpperLeg, stride * 0.48);
    setRotation(bones.rightUpperLeg, -stride * 0.48);
    setRotation(bones.leftLowerLeg, Math.max(0, -stride) * intensity * 0.48);
    setRotation(bones.rightLowerLeg, Math.max(0, stride) * intensity * 0.48);
    setRotation(bones.leftUpperArm, -stride * 0.34);
    setRotation(bones.rightUpperArm, stride * 0.34);
    setRotation(bones.leftLowerArm, -lift * 0.12);
    setRotation(bones.rightLowerArm, -lift * 0.12);
  }

  return { update };
}
