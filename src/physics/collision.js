/**
 * Swept-circle collision against static world obstacles.
 * Resolves continuous horizontal movement and slides along trunks instead
 * of allowing fast movement to tunnel through them.
 */
export function createWorldCollision(obstacles, {
  playerRadius = 1.05,
  cellSize = 32,
  obstacleRadius = obstacle => 0.8 * (obstacle.scale?.x ?? 1)
} = {}) {
  const grid = new Map();
  const key = (x, z) => `${Math.floor(x / cellSize)},${Math.floor(z / cellSize)}`;

  for (const obstacle of obstacles) {
    const k = key(obstacle.position.x, obstacle.position.z);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push({
      x: obstacle.position.x,
      z: obstacle.position.z,
      radius: playerRadius + obstacleRadius(obstacle)
    });
  }

  function candidates(x, z, dx, dz) {
    const minX = Math.floor((Math.min(x, x + dx) - playerRadius) / cellSize);
    const maxX = Math.floor((Math.max(x, x + dx) + playerRadius) / cellSize);
    const minZ = Math.floor((Math.min(z, z + dz) - playerRadius) / cellSize);
    const maxZ = Math.floor((Math.max(z, z + dz) + playerRadius) / cellSize);
    const result = [];
    for (let gx = minX; gx <= maxX; gx++) {
      for (let gz = minZ; gz <= maxZ; gz++) {
        const bucket = grid.get(`${gx},${gz}`);
        if (bucket) result.push(...bucket);
      }
    }
    return result;
  }

  function move(x, z, deltaX, deltaZ) {
    let px = x, pz = z;
    let remainingX = deltaX, remainingZ = deltaZ;

    // A few iterations are enough for a character-sized circle and allow
    // sliding around corners formed by nearby obstacles.
    for (let iteration = 0; iteration < 4; iteration++) {
      if (remainingX * remainingX + remainingZ * remainingZ < 1e-10) break;
      let hitTime = 1;
      let hitNormalX = 0, hitNormalZ = 0;

      for (const obstacle of candidates(px, pz, remainingX, remainingZ)) {
        const ox = px - obstacle.x;
        const oz = pz - obstacle.z;
        const radius = obstacle.radius;
        const c = ox * ox + oz * oz - radius * radius;

        // Recover gracefully if the player starts slightly inside a collider.
        if (c < 0) {
          const distance = Math.hypot(ox, oz) || 1;
          const nx = ox / distance, nz = oz / distance;
          px = obstacle.x + nx * (radius + 0.002);
          pz = obstacle.z + nz * (radius + 0.002);
          continue;
        }

        const a = remainingX * remainingX + remainingZ * remainingZ;
        const b = 2 * (ox * remainingX + oz * remainingZ);
        if (b >= 0) continue;
        const discriminant = b * b - 4 * a * c;
        if (discriminant < 0) continue;
        const t = (-b - Math.sqrt(discriminant)) / (2 * a);
        if (t < 0 || t > hitTime) continue;

        const hx = ox + remainingX * t;
        const hz = oz + remainingZ * t;
        const length = Math.hypot(hx, hz) || 1;
        hitTime = t;
        hitNormalX = hx / length;
        hitNormalZ = hz / length;
      }

      if (hitTime >= 1) {
        px += remainingX;
        pz += remainingZ;
        break;
      }

      const safeTime = Math.max(0, hitTime - 0.001);
      px += remainingX * safeTime;
      pz += remainingZ * safeTime;
      let leftoverX = remainingX * (1 - safeTime);
      let leftoverZ = remainingZ * (1 - safeTime);
      const intoSurface = leftoverX * hitNormalX + leftoverZ * hitNormalZ;
      if (intoSurface < 0) {
        leftoverX -= hitNormalX * intoSurface;
        leftoverZ -= hitNormalZ * intoSurface;
      }
      remainingX = leftoverX;
      remainingZ = leftoverZ;
    }

    return { x: px, z: pz };
  }

  return { move };
}
