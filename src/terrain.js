export const WORLD_SIZE = 1800;
export const SEA_LEVEL = 1.5;
export const LAKE = Object.freeze({ x: -115, z: 90, radiusX: 44, radiusZ: 68, level: 20 });

const DEFAULT_SEED = 20261215;

export function normalizeSeed(seed = DEFAULT_SEED) {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    return Math.trunc(seed) >>> 0 || 1;
  }

  let hash = 2166136261;
  for (const character of String(seed)) {
    hash = Math.imul(hash ^ character.charCodeAt(0), 16777619) >>> 0;
  }
  return hash || 1;
}

function createRandom(seed) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function smoothstep(edge0, edge1, value) {
  const t = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function createTerrain(seed = DEFAULT_SEED) {
  const normalizedSeed = normalizeSeed(seed);
  const random = createRandom(normalizedSeed);
  const permutation = Uint8Array.from({ length: 256 }, (_, index) => index);
  for (let index = permutation.length - 1; index > 0; index--) {
    const swap = Math.floor(random() * (index + 1));
    [permutation[index], permutation[swap]] = [permutation[swap], permutation[index]];
  }

  const hash = (x, z) => permutation[(permutation[x & 255] + (z & 255)) & 255] / 255;
  const fade = value => value * value * (3 - 2 * value);
  const lerp = (a, b, t) => a + (b - a) * t;

  function noise(x, z) {
    const ix = Math.floor(x), iz = Math.floor(z);
    const fx = fade(x - ix), fz = fade(z - iz);
    return lerp(
      lerp(hash(ix, iz), hash(ix + 1, iz), fx),
      lerp(hash(ix, iz + 1), hash(ix + 1, iz + 1), fx),
      fz
    );
  }

  function fbm(x, z) {
    let value = 0, amplitude = 0.5, frequency = 1;
    for (let octave = 0; octave < 5; octave++) {
      value += noise(x * frequency, z * frequency) * amplitude;
      amplitude *= 0.5;
      frequency *= 2.03;
    }
    return value;
  }

  const islands = [
    { x: 0, z: 0, rx: 540, rz: 390, rotation: -0.12, coast: 0.17 },
    { x: -555, z: 300, rx: 230, rz: 310, rotation: 0.24, coast: 0.2 },
    { x: 535, z: -410, rx: 290, rz: 225, rotation: -0.38, coast: 0.19 },
    { x: 420, z: 455, rx: 205, rz: 175, rotation: 0.2, coast: 0.16 }
  ];

  for (let index = 0; index < 9; index++) {
    const angle = random() * Math.PI * 2;
    const distance = 570 + random() * 230;
    islands.push({
      x: Math.cos(angle) * distance,
      z: Math.sin(angle) * distance,
      rx: 55 + random() * 85,
      rz: 55 + random() * 100,
      rotation: random() * Math.PI,
      coast: 0.2
    });
  }

  function landMask(x, z) {
    let mask = -Infinity;
    for (let index = 0; index < islands.length; index++) {
      const island = islands[index];
      const dx = x - island.x, dz = z - island.z;
      const cosine = Math.cos(island.rotation), sine = Math.sin(island.rotation);
      const localX = dx * cosine + dz * sine;
      const localZ = -dx * sine + dz * cosine;
      const distance = Math.hypot(localX / island.rx, localZ / island.rz);
      let candidate = 1 - distance;
      if (distance < 1.3) {
        const coastNoise = fbm(x * 0.008 + index * 13.7, z * 0.008 - index * 9.1);
        const detailNoise = fbm(x * 0.025 - index * 4.3, z * 0.025 + index * 6.9);
        candidate += (coastNoise - 0.5) * island.coast
          + (detailNoise - 0.5) * 0.045;
      }
      mask = Math.max(mask, candidate);
    }
    return mask;
  }

  const peaks = [];
  for (let attempt = 0; attempt < 120 && peaks.length < 14; attempt++) {
    const x = (random() - 0.5) * 1450;
    const z = (random() - 0.5) * 1450;
    const lakeDistance = Math.hypot((x - LAKE.x) / LAKE.radiusX, (z - LAKE.z) / LAKE.radiusZ);
    if (landMask(x, z) > 0.22 && lakeDistance > 1.4) {
      peaks.push({
        x,
        z,
        radius: 65 + random() * 105,
        height: 55 + random() * 135
      });
    }
  }

  function isLand(x, z) {
    if (Math.abs(x) > WORLD_SIZE / 2 || Math.abs(z) > WORLD_SIZE / 2) return false;
    const lakeDistance = Math.hypot((x - LAKE.x) / LAKE.radiusX, (z - LAKE.z) / LAKE.radiusZ);
    return landMask(x, z) > 0.025 && lakeDistance > 1;
  }

  function getHeight(x, z) {
    const mask = landMask(x, z);
    const inland = smoothstep(0, 0.25, mask);
    const continental = fbm(x * 0.0025 + 21, z * 0.0025 - 17);
    const ridges = 1 - Math.abs(2 * fbm(x * 0.006 + 41, z * 0.006 + 11) - 1);
    const detail = fbm(x * 0.027 - 8, z * 0.027 + 29) - 0.5;
    let height = SEA_LEVEL + mask * 44
      + inland * (5 + continental * 24 + ridges * 24 + detail * 7);

    for (const peak of peaks) {
      const dx = (x - peak.x) / peak.radius;
      const dz = (z - peak.z) / peak.radius;
      height += Math.exp(-(dx * dx + dz * dz)) * peak.height * inland;
    }

    const lakeDistance = Math.hypot((x - LAKE.x) / 58, (z - LAKE.z) / 83);
    if (mask > 0 && lakeDistance < 1.2) {
      const lakeBed = LAKE.level - 15 + lakeDistance * 16;
      height = Math.min(height, lakeBed);
    }

    return Math.max(-40, Math.min(520, height));
  }

  return { seed: normalizedSeed, isLand, getHeight };
}
